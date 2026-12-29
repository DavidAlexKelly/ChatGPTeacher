//! What happens to a kid's message between pressing send and seeing a reply.
//!
//! word-list screen -> hint rules -> coach draft + AI screen -> checker ->
//! show it, rewrite once, or use a pre-written question. A reply that hasn't
//! been checked is never shown.

use crate::{
    App,
    ai::{AiResult, Answered, Role, TutorJob, demo::plain_quiz, esc},
    db::{self, NewMessage},
    error::{Api, ApiError},
};
use axum::http::StatusCode;
use club_core::{Project, Stage, hints, project::Quiz, safety, text};
use std::{collections::HashSet, future::Future, sync::Mutex, sync::PoisonError, time::Duration};

const AI_TIMEOUT: Duration = Duration::from_secs(60);
const MAX_TEXT: usize = 2000;
/// Per kid per day. Keeps a runaway device from running up a bill.
const DAILY_MESSAGES: i64 = 200;
const DAILY_QUIZZES: usize = 40;
const HISTORY: usize = 40;

/// One AI request per kid at a time.
#[derive(Default)]
pub struct Busy(Mutex<HashSet<i64>>);

pub struct BusyGuard {
    app: App,
    kid: i64,
}

impl BusyGuard {
    fn enter(app: &App, kid: i64) -> Api<Self> {
        if !app
            .busy
            .0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .insert(kid)
        {
            return Err(ApiError::new(
                StatusCode::CONFLICT,
                "Hang on, still thinking about your last one.",
            ));
        }
        Ok(BusyGuard {
            app: app.clone(),
            kid,
        })
    }
}

impl Drop for BusyGuard {
    fn drop(&mut self) {
        self.app
            .busy
            .0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .remove(&self.kid);
    }
}

async fn ask<T>(what: &str, f: impl Future<Output = AiResult<T>>) -> Option<T> {
    match tokio::time::timeout(AI_TIMEOUT, f).await {
        Ok(Ok(v)) => Some(v),
        Ok(Err(e)) => {
            tracing::warn!("AI {what} failed: {e}");
            None
        }
        Err(_) => {
            tracing::warn!("AI {what} timed out");
            None
        }
    }
}

pub fn need_active(c: &rusqlite::Connection, kid: i64) -> Api<()> {
    if db::kid(c, kid)?.paused {
        return Err(ApiError::new(
            StatusCode::LOCKED,
            "Things are paused. Please talk to your mentor.",
        ));
    }
    Ok(())
}

/// Checks length and the word list. A concern pauses the kid and stops here.
pub fn screen(app: &App, kid: i64, written: &str) -> Api<()> {
    app.db.tx(|c| need_active(c, kid))?;
    if written.chars().count() > MAX_TEXT {
        return Err(ApiError::bad("That's very long. Try splitting it up."));
    }
    if let Some(concern) = safety::screen(written) {
        app.db
            .tx(|c| db::raise_flag(c, kid, concern.label(), written))?;
        app.changed(kid);
        return Err(ApiError::new(
            StatusCode::LOCKED,
            "Things are paused. Please talk to your mentor.",
        ));
    }
    Ok(())
}

/// The slower AI screen for things that aren't chat, such as notes and journals.
pub fn screen_later(app: &App, kid: i64, written: String) {
    if text::word_count(&written) < 4 {
        return;
    }
    let app = app.clone();
    tokio::spawn(async move {
        if let Some(Some(reason)) = ask("safety screen", app.model.concern(&written)).await {
            if let Err(e) = app.db.tx(|c| db::raise_flag(c, kid, &reason, &written)) {
                tracing::error!("could not save a safety flag: {}", e.1);
            }
            app.changed(kid);
        }
    });
}

/// Rules that don't need an AI to check.
fn plain_rules(reply: &str) -> Option<&'static str> {
    let lower = reply.to_lowercase();
    if ["http://", "https://", "www."]
        .iter()
        .any(|l| lower.contains(l))
    {
        Some("It contains a link.")
    } else if text::word_count(reply) > 160 {
        Some("It is too long for a kid to read in one go.")
    } else {
        None
    }
}

struct Reply {
    text: String,
    status: &'static str,
    /// Drafts the kid never saw, with the checker's reason.
    blocked: Vec<(String, String)>,
}

async fn coach_reply(app: &App, job: &TutorJob) -> Reply {
    let mut blocked: Vec<(String, String)> = vec![];
    for _ in 0..2 {
        let rejected = blocked.last().map(|(t, r)| (t.as_str(), r.as_str()));
        let Some(draft) = ask("coach", app.model.tutor(job, rejected)).await else {
            break;
        };
        let reason = match plain_rules(&draft) {
            Some(r) => r.to_string(),
            None => match ask("checker", app.model.check(job, &draft)).await {
                Some(v) if v.ok => {
                    return Reply {
                        text: draft,
                        status: "shown",
                        blocked,
                    };
                }
                Some(v) => v.reason,
                None => break,
            },
        };
        blocked.push((draft, reason));
    }
    let turn = job
        .history
        .iter()
        .filter(|(r, _)| *r == Role::Coach)
        .count();
    Reply {
        text: app.skills.safe_question(job.stage, turn),
        status: "fallback",
        blocked,
    }
}

/// Project details for the AI: only what the stage needs, and never a name.
pub fn details(p: &Project, stage: Stage) -> String {
    let mut out = String::new();
    let mut line = |tag: &str, text: &str| {
        if !text.is_empty() {
            out.push_str(&format!("<{tag}>{}</{tag}>\n", esc(text)));
        }
    };
    let predictions = matches!(stage, Stage::Predict | Stage::Prove | Stage::Reflect);
    if predictions {
        for k in &p.knows {
            line(
                "thinks_they_know",
                &format!("{} (sure: {}/5)", k.text, k.confidence),
            );
        }
        for g in &p.guesses {
            line("guess", &format!("{} (sure: {}/5)", g.text, g.confidence));
        }
    }
    if matches!(stage, Stage::Plan | Stage::Investigate) {
        for s in &p.plan.sources {
            line("source", s);
        }
        line("plan", &p.plan.method);
    }
    if matches!(stage, Stage::Investigate | Stage::Prove) {
        for n in &p.notes {
            line("note", &n.text);
        }
    }
    if stage == Stage::Investigate {
        for a in &p.ladder.attempts {
            line("tried", a);
        }
        for g in p.gaps() {
            line("quiz_gap", &g.question);
        }
    }
    if matches!(stage, Stage::Prove | Stage::Reflect) {
        for q in p.quizzes.iter().filter(|q| q.is_marked()) {
            line(
                "quiz_result",
                &format!(
                    "predicted {}%, got {}%",
                    q.predicted,
                    q.percent().unwrap_or(0)
                ),
            );
            for i in q.items.iter().filter(|i| i.mark < Some(2)) {
                line("weak_answer_to", &i.question);
            }
        }
        line(
            "reflection_so_far",
            &format!(
                "{} {} {}",
                p.reflection.what_worked, p.reflection.what_was_hard, p.reflection.next_time
            )
            .trim()
            .to_string(),
        );
    }
    out
}

pub async fn message(app: App, kid: i64, said: String, is_attempt: bool) -> Api<()> {
    let _guard = BusyGuard::enter(&app, kid)?;
    let said = said.trim().to_string();
    if said.is_empty() {
        return Err(ApiError::bad("Write something first."));
    }
    screen(&app, kid, &said)?;

    // Record the message and work out what help is allowed.
    let (project_id, job, message_id, pending) = app.db.tx(|c| {
        let (id, mut p) = db::need_project(c, kid)?;
        if p.finished || !p.stage.has_chat() {
            return Err(ApiError::new(
                StatusCode::CONFLICT,
                "The coach is switched off in this part.",
            ));
        }
        if db::messages_today(c, kid)? >= DAILY_MESSAGES {
            return Err(ApiError::new(
                StatusCode::TOO_MANY_REQUESTS,
                "That's a lot of chatting for one day! Try your notes, or ask your mentor.",
            ));
        }
        if is_attempt {
            p.attempt(&said)?;
            db::save_project(c, id, &p)?;
        }
        let mut history: Vec<(Role, String)> = db::messages(c, id)?
            .into_iter()
            .filter(|m| m.stage == p.stage.name() && m.kid_can_see())
            .map(|m| {
                (
                    if m.role == "kid" {
                        Role::Kid
                    } else {
                        Role::Coach
                    },
                    m.text,
                )
            })
            .collect();
        history.drain(..history.len().saturating_sub(HISTORY));
        let first_kid = history
            .iter()
            .position(|(r, _)| *r == Role::Kid)
            .unwrap_or(history.len());
        history.drain(..first_kid);

        let kind = if is_attempt { "attempt" } else { "chat" };
        let mid = db::add_message(
            c,
            id,
            NewMessage {
                stage: p.stage,
                role: Role::Kid,
                kind,
                status: "shown",
                text: &said,
                reason: "",
            },
        )?;
        let job = TutorJob {
            stage: p.stage,
            hint_level: if p.stage == Stage::Investigate {
                p.ladder.level.min(hints::max_level(p.number))
            } else {
                0
            },
            question: p.question.clone(),
            project: details(&p, p.stage),
            history,
            kid_says: said.clone(),
        };
        Ok((
            id,
            job,
            mid,
            p.teaching
                .pending
                .clone()
                .filter(|_| p.stage == Stage::Teach),
        ))
    })?;
    app.changed(kid);

    // The coach writes while the screen runs. If the screen finds something,
    // or can't run at all, the draft is thrown away.
    let addresses = async {
        match &pending {
            Some(q) => ask("answer check", app.model.addresses(q, &said))
                .await
                .unwrap_or_else(|| text::has_substance(&said, 8)),
            None => false,
        }
    };
    let (concern, mut reply, answered) = tokio::join!(
        ask("safety screen", app.model.concern(&said)),
        coach_reply(&app, &job),
        addresses
    );
    if concern.is_none() {
        reply.text = app.skills.safe_question(job.stage, job.history.len() / 2);
        reply.status = "fallback";
    }

    let out = app.db.tx(|c| {
        if let Some(Some(reason)) = &concern {
            c.execute(
                "UPDATE messages SET status='flagged', reason=?2 WHERE id=?1",
                rusqlite::params![message_id, reason],
            )?;
            return db::raise_flag(c, kid, reason, &said);
        }
        let (id, mut p) = db::need_project(c, kid)?;
        // A mentor may have paused or moved the kid while the AI was thinking.
        if id != project_id || p.stage != job.stage || p.finished || db::kid(c, kid)?.paused {
            return Ok(());
        }
        for (text, reason) in &reply.blocked {
            db::add_message(
                c,
                id,
                NewMessage {
                    stage: p.stage,
                    role: Role::Coach,
                    kind: "chat",
                    status: "blocked",
                    text,
                    reason,
                },
            )?;
        }
        db::add_message(
            c,
            id,
            NewMessage {
                stage: p.stage,
                role: Role::Coach,
                kind: "chat",
                status: reply.status,
                text: &reply.text,
                reason: "",
            },
        )?;
        if p.stage == Stage::Teach {
            p.teach(&said, answered)?;
            p.student_asks(&reply.text);
            db::save_project(c, id, &p)?;
        }
        Ok(())
    });
    app.changed(kid);
    out
}

pub async fn start_quiz(app: App, kid: i64, predicted: u8) -> Api<()> {
    let _guard = BusyGuard::enter(&app, kid)?;
    let (project_id, question, notes) = app.db.tx(|c| {
        need_active(c, kid)?;
        let (id, p) = db::need_project(c, kid)?;
        p.can_start_quiz()?;
        if p.quizzes.len() >= DAILY_QUIZZES {
            return Err(ApiError::new(
                StatusCode::TOO_MANY_REQUESTS,
                "That's a lot of quizzes. Ask your mentor what to do next.",
            ));
        }
        let gaps: Vec<u32> = p
            .quizzes
            .last()
            .map(|q| q.items.iter().map(|i| i.id).collect())
            .unwrap_or_default();
        // Notes that fix a gap come first, so the retry tests what was missed.
        let (mut first, rest): (Vec<_>, Vec<_>) = p
            .notes
            .iter()
            .filter(|n| !n.copied)
            .cloned()
            .partition(|n| n.gap.is_some_and(|g| gaps.contains(&g)));
        first.extend(rest);
        first.truncate(db::settings(c)?.quiz_questions);
        Ok((id, p.question, first))
    })?;
    if notes.is_empty() {
        return Err(ApiError::bad(
            "There are no notes to make a quiz from. Ask your mentor to send you back a step.",
        ));
    }
    let items = ask("quiz writing", app.model.write_quiz(&question, &notes))
        .await
        .unwrap_or_else(|| plain_quiz(&notes));
    app.db.tx(|c| {
        need_active(c, kid)?;
        let (id, mut p) = db::need_project(c, kid)?;
        if id != project_id {
            return Err(ApiError::missing("project"));
        }
        p.start_quiz(predicted, items)?;
        db::save_project(c, id, &p)
    })?;
    app.changed(kid);
    Ok(())
}

/// Marks the answered quiz. If the AI can't, it stays waiting: the kid can try
/// again, or a mentor can mark it by hand.
pub async fn mark_quiz(app: App, kid: i64) -> Api<()> {
    let _guard = BusyGuard::enter(&app, kid)?;
    let quiz: Quiz = app.db.tx(|c| {
        need_active(c, kid)?;
        let (_, p) = db::need_project(c, kid)?;
        p.quizzes
            .last()
            .filter(|q| p.stage == Stage::Recall && !q.is_open() && !q.is_marked())
            .cloned()
            .ok_or_else(|| ApiError::bad("There's nothing to mark."))
    })?;
    let answers: Vec<Answered> = quiz
        .items
        .iter()
        .map(|i| Answered {
            question: &i.question,
            key: &i.key,
            answer: i.answer.as_deref().unwrap_or_default(),
        })
        .collect();
    let Some(marks) = ask("quiz marking", app.model.mark_quiz(&answers)).await else {
        app.changed(kid);
        return Ok(());
    };
    app.db.tx(|c| {
        let (id, mut p) = db::need_project(c, kid)?;
        let s = db::settings(c)?;
        // If a mentor moved the kid on meanwhile, these questions are gone.
        let same = p.quizzes.last().is_some_and(|q| {
            q.items
                .iter()
                .map(|i| i.id)
                .eq(quiz.items.iter().map(|i| i.id))
        });
        if !same {
            return Ok(());
        }
        for (item, m) in quiz.items.iter().zip(marks) {
            p.mark(item.id, m.mark, m.feedback, false, &s)?;
        }
        db::add_cards(c, kid, id, &p)?;
        db::save_project(c, id, &p)
    })?;
    app.changed(kid);
    Ok(())
}
