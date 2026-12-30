//! What happens between a child writing something and seeing a reply.
//!
//! word list -> save it and answer the request -> teacher + AI safety screen
//! -> the rules in club-core -> checker -> show it, try again, or use a
//! pre-written message. A reply that hasn't been checked is never shown.

use crate::{
    App,
    ai::{AiResult, Meter, Role, TeachJob, esc},
    builds,
    db::{self, Event, Turn},
    error::{Api, ApiError},
};
use axum::http::StatusCode;
use club_core::{
    course::{BlockKind, Build, Course, Experience, Lesson, MemoryKind, RIGHT_NEEDED, StepState},
    safety, tweak,
};
use rusqlite::Connection;
use std::{collections::HashSet, future::Future, sync::Mutex, sync::PoisonError, time::Duration};

const TEACH_TIMEOUT: Duration = Duration::from_secs(150);
const CHECK_TIMEOUT: Duration = Duration::from_secs(45);
const TRIES: usize = 3;
const MAX_TEXT: usize = 2000;
/// Per child per day. Keeps a runaway device from running up a bill.
pub const DAILY_TURNS: i64 = 300;
pub const DAILY_BUILDS: i64 = 60;
/// How much conversation the teacher gets. Older turns drop off in blocks, so
/// the start only changes now and then and can be cached.
const HISTORY: usize = 160;
const HISTORY_BLOCK: usize = 80;
/// Longer projects are shown to the teacher only by their idea lines.
const MAX_CODE_SHOWN: usize = 60_000;

/// One teacher at a time for each child.
#[derive(Default)]
pub struct Busy(Mutex<HashSet<i64>>);

struct BusyGuard {
    app: App,
    kid: i64,
}

impl BusyGuard {
    fn enter(app: &App, kid: i64) -> Option<Self> {
        let mut busy = app.busy.0.lock().unwrap_or_else(PoisonError::into_inner);
        busy.insert(kid).then(|| BusyGuard {
            app: app.clone(),
            kid,
        })
    }
}

impl Drop for BusyGuard {
    fn drop(&mut self) {
        let mut busy = self.app.busy.0.lock();
        busy.as_mut()
            .unwrap_or_else(|e| e.get_mut())
            .remove(&self.kid);
    }
}

pub async fn ask<T>(
    what: &str,
    limit: Duration,
    f: impl Future<Output = AiResult<T>>,
) -> Option<T> {
    match tokio::time::timeout(limit, f).await {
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

fn locked() -> ApiError {
    ApiError::new(
        StatusCode::LOCKED,
        "Things are paused. Please talk to your mentor.",
    )
}

pub fn need_active(c: &Connection, kid: i64) -> Api<()> {
    if db::kid(c, kid)?.paused {
        return Err(locked());
    }
    Ok(())
}

pub fn need_turns_left(c: &Connection, kid: i64) -> Api<()> {
    if db::turns_today(c, kid)? >= DAILY_TURNS {
        return Err(ApiError::new(
            StatusCode::TOO_MANY_REQUESTS,
            "That's a lot of learning for one day! Play with your project, and come back tomorrow.",
        ));
    }
    Ok(())
}

/// Checks length and the word list. A concern pauses the child and stops here.
pub fn screen(app: &App, kid: i64, written: &str) -> Api<()> {
    app.db.tx(|c| need_active(c, kid))?;
    if let Some(concern) = safety::screen(written) {
        app.db
            .tx(|c| db::raise_flag(c, kid, concern.label(), written))?;
        app.changed(kid);
        return Err(locked());
    }
    Ok(())
}

pub fn check_length(written: &str) -> Api<()> {
    if written.chars().count() > MAX_TEXT {
        return Err(ApiError::bad("That's very long. Try splitting it up."));
    }
    Ok(())
}

// ---- when to reply ----

/// The newest thing the teacher hasn't seen, if there is one.
fn unseen(turns: &[Turn]) -> Option<i64> {
    let last = turns
        .iter()
        .rfind(|t| t.status == "shown" && t.event.who() != "teacher")?
        .id;
    let seen = turns
        .iter()
        .filter(|t| t.kid_can_see())
        .filter_map(|t| t.event.seen())
        .max()
        .unwrap_or(0);
    (last > seen).then_some(last)
}

/// The question the child can still answer. Asking about something else on the
/// way doesn't close it. A newer question, a build or a new step does.
pub fn open_question(turns: &[Turn]) -> Option<&Turn> {
    let mut step = None;
    for t in turns.iter().rev().filter(|t| t.kid_can_see()) {
        let Event::Lesson { lesson, answer, .. } = &t.event else {
            continue;
        };
        if *step.get_or_insert(lesson.working_on) != lesson.working_on {
            return None;
        }
        if lesson.blocks.last().is_some_and(|b| b.kind.is_question()) {
            return answer.is_none().then_some(t);
        }
        if !lesson.build.is_empty() {
            return None;
        }
    }
    None
}

/// True while the child is waiting for the teacher.
pub fn waiting(turns: &[Turn]) -> bool {
    unseen(turns).is_some()
}

fn needs_reply(app: &App, kid: i64) -> Api<bool> {
    app.db.tx(|c| {
        if db::kid(c, kid)?.paused {
            return Ok(false);
        }
        match db::open_course(c, kid)? {
            Some((id, _)) => Ok(waiting(&db::turns(c, id)?)),
            None => Ok(false),
        }
    })
}

/// Gets the teacher to reply in the background, if there's anything to reply
/// to. Safe to call at any time.
pub fn kick(app: &App, kid: i64) {
    let app = app.clone();
    tokio::spawn(async move {
        // Something may have happened during a reply, so look again after it.
        for _ in 0..20 {
            match needs_reply(&app, kid) {
                Ok(true) => {}
                Ok(false) => return,
                // The child may have just been deleted.
                Err(_) => return,
            }
            let Some(_guard) = BusyGuard::enter(&app, kid) else {
                return; // Whoever is busy will look again.
            };
            if let Err(e) = turn(&app, kid).await {
                tracing::error!("a reply could not be saved: {}", e.1);
                return;
            }
            app.changed(kid);
        }
    });
}

/// After a restart: carries on with whatever was interrupted.
pub fn resume(app: &App) -> Api<()> {
    let (kids, unfinished) = app
        .db
        .tx(|c| Ok((db::kids(c)?, db::unfinished_builds(c)?)))?;
    for k in kids {
        kick(app, k.id);
        crate::maker::kick(app, k.id);
    }
    for b in unfinished {
        builds::start(app, b);
    }
    Ok(())
}

// ---- one reply ----

struct Drafted {
    lesson: Option<Lesson>,
    /// Drafts the child never saw, with the reason.
    blocked: Vec<(Lesson, String)>,
}

/// Rules that don't need an AI to check.
fn plain_rules(l: &Lesson) -> Option<&'static str> {
    let seen = l.blocks.iter().filter(|b| b.kind != BlockKind::Demo);
    for b in seen {
        let options = b.options.iter().flat_map(|o| [&o.text, &o.pair, &o.reply]);
        for t in options.chain([&b.text]) {
            let t = t.to_lowercase();
            if ["http://", "https://", "www."]
                .iter()
                .any(|l| t.contains(l))
            {
                return Some("The child would see a web address. Take it out.");
            }
        }
    }
    None
}

async fn draft(app: &App, job: &TeachJob, builds_left: bool, m: &Meter) -> Drafted {
    let mut blocked: Vec<(Lesson, String)> = vec![];
    let mut silent = 0;
    while blocked.len() < TRIES {
        let rejected = blocked.last().map(|(l, r)| (l, r.as_str()));
        let reply = ask("teacher", TEACH_TIMEOUT, app.model.teach(job, rejected, m));
        let Some(lesson) = reply.await else {
            silent += 1;
            if silent == 2 {
                break;
            }
            continue;
        };
        let wants_build = !lesson.build.trim().is_empty()
            || lesson.blocks.iter().any(|b| b.kind == BlockKind::Demo);
        let reason = if let Err(e) = job.course.clone().apply(&lesson) {
            e.0
        } else if let Some(r) = plain_rules(&lesson) {
            r.into()
        } else if wants_build && !builds_left {
            "Nothing more can be built today. Teach without a demo or a build, and tell them it'll be ready to build tomorrow.".into()
        } else {
            let check = app.model.check(job, &lesson, m);
            match ask("checker", CHECK_TIMEOUT, check).await {
                Some(v) if v.ok => {
                    return Drafted {
                        lesson: Some(lesson),
                        blocked,
                    };
                }
                Some(v) => v.reason,
                None => break,
            }
        };
        blocked.push((lesson, reason));
    }
    Drafted {
        lesson: None,
        blocked,
    }
}

/// The parts of a turn the child wrote themselves.
fn written(t: &Turn, course: &Course) -> Option<String> {
    match &t.event {
        Event::Started => Some(course.brief.all_text()),
        Event::Said { text } => Some(text.clone()),
        Event::Answered {
            given,
            correct: None,
            decision: false,
            ..
        } => Some(given.join("\n")),
        _ => None,
    }
}

async fn turn(app: &App, kid: i64) -> Api<()> {
    let Some((course_id, job, seen, new, builds_left)) = app.db.tx(|c| {
        need_active(c, kid)?;
        let (id, course) = db::need_course(c, kid)?;
        let turns = db::turns(c, id)?;
        let Some(last) = unseen(&turns) else {
            return Ok(None);
        };
        let seen = turns
            .iter()
            .filter(|t| t.kid_can_see())
            .filter_map(|t| t.event.seen())
            .max()
            .unwrap_or(0);
        let new: Vec<(i64, String)> = turns
            .iter()
            .filter(|t| t.id > seen && t.status == "shown")
            .filter_map(|t| written(t, &course).map(|w| (t.id, w)))
            .collect();
        let left = db::builds_today(c, kid)? < DAILY_BUILDS;
        let job = teach_job(c, kid, id, course, turns, seen, left)?;
        Ok(Some((id, job, last, new, left)))
    })?
    else {
        return Ok(());
    };

    let m = Meter::default();
    let text: Vec<&str> = new.iter().map(|(_, w)| w.as_str()).collect();
    let text = text.join("\n");
    // The teacher writes while the screen runs. If the screen finds something,
    // or can't run at all, the reply is thrown away.
    let (concern, drafted) = tokio::join!(
        async {
            if text.trim().is_empty() {
                return Some(None);
            }
            let check = app.model.concern(&text, &m);
            ask("safety screen", CHECK_TIMEOUT, check).await
        },
        draft(app, &job, builds_left, &m)
    );
    // Even when the reply is dropped below, it was paid for.
    app.db.tx(|c| {
        db::kid(c, kid)?;
        db::add_usage(c, kid, &m.take())
    })?;

    let started = app.db.tx(|c| {
        if let Some(Some(reason)) = &concern {
            for (id, _) in &new {
                db::turn_status(c, *id, "flagged", reason)?;
            }
            db::raise_flag(c, kid, reason, &text)?;
            return Ok(vec![]);
        }
        // A mentor may have paused them, or they may have switched project.
        let (id, mut course) = db::need_course(c, kid)?;
        if id != course_id || db::kid(c, kid)?.paused {
            return Ok(vec![]);
        }
        for (lesson, reason) in &drafted.blocked {
            let event = Event::Lesson {
                lesson: Box::new(lesson.clone()),
                seen,
                answer: None,
                demo: None,
                build: None,
            };
            db::add_turn(c, id, &event, "blocked", reason)?;
        }
        let Some(lesson) = drafted.lesson.as_ref().filter(|_| concern.is_some()) else {
            let n = job.turns.len();
            let event = Event::Fallback {
                text: app.skills.fallback(n),
                seen,
            };
            db::add_turn(c, id, &event, "fallback", "")?;
            return Ok(vec![]);
        };
        // The course may have moved on during the reply, such as a build
        // finishing. If the reply no longer fits, the next round makes a new one.
        let Ok(build) = course.apply(lesson) else {
            return Ok(vec![]);
        };
        let mut started = vec![];
        let demo = match lesson.blocks.iter().find(|b| b.kind == BlockKind::Demo) {
            Some(b) => Some(db::add_build(c, id, lesson.working_on, "demo", &b.text)?),
            None => None,
        };
        let build = match build {
            Build::None => None,
            Build::Reward(s) => Some(db::add_build(c, id, s, "reward", &lesson.build)?),
            Build::Change(s) => Some(db::add_build(c, id, s, "change", &lesson.build)?),
        };
        started.extend(demo);
        started.extend(build);
        let mut lesson = lesson.clone();
        let notes = db::notes(c, Some(kid))?;
        lesson
            .notes_used
            .retain(|n| notes.iter().any(|x| x.active && x.id == *n));
        for n in &lesson.notes_used {
            c.execute("UPDATE notes SET used=used+1 WHERE id=?1", [n])?;
        }
        let event = Event::Lesson {
            lesson: Box::new(lesson),
            seen,
            answer: None,
            demo,
            build,
        };
        db::add_turn(c, id, &event, "shown", "")?;
        db::save_course(c, id, &course)?;
        started.extend(builds::begin_early(c, kid, id, &course)?);
        Ok(started)
    })?;
    for b in started {
        builds::start(app, b);
    }
    Ok(())
}

// ---- what the teacher is told ----

fn event_text(c: &Connection, e: &Event) -> Api<Option<String>> {
    Ok(Some(match e {
        Event::Started => "<app>The child has just filled in the form about their project. Make a plan, and start teaching.</app>".into(),
        Event::Said { text } => format!("<child_said>{}</child_said>", esc(text)),
        Event::Answered {
            asked,
            given,
            correct,
            decision,
            ..
        } => {
            let mark = match (decision, correct) {
                (true, _) => "their decision",
                (_, Some(true)) => "right",
                (_, Some(false)) => "wrong",
                (_, None) => "for you to judge",
            };
            format!(
                "<child_answered mark=\"{mark}\">\n<question>{}</question>\n<answer>{}</answer>\n</child_answered>",
                esc(asked),
                esc(&given.join("\n"))
            )
        }
        Event::BuildReady { build } => {
            let b = db::build(c, *build)?;
            format!(
                "<app>The build for step {} works, and the child can play with it now.\n<what_it_does>{}</what_it_does>\n<idea_lines>\n{}\n</idea_lines></app>",
                b.step,
                esc(&b.summary),
                esc(&b.idea)
            )
        }
        Event::BuildFailed { build } => {
            let b = db::build(c, *build)?;
            format!(
                "<app>The build for step {} didn't work after three tries, so the project is as it was before. The last problems were: {}</app>",
                b.step,
                esc(&b.errors.join("; "))
            )
        }
        Event::Lesson { lesson, .. } => serde_json::to_string(lesson)?,
        Event::Fallback { .. } => return Ok(None),
    }))
}

fn teach_job(
    c: &Connection,
    kid: i64,
    course_id: i64,
    course: Course,
    turns: Vec<Turn>,
    seen: i64,
    builds_left: bool,
) -> Api<TeachJob> {
    let shown: Vec<&Turn> = turns.iter().filter(|t| t.status == "shown").collect();
    let skip = shown.len().saturating_sub(HISTORY).div_ceil(HISTORY_BLOCK) * HISTORY_BLOCK;
    let mut messages: Vec<(Role, String)> = vec![];
    for t in &shown[skip.min(shown.len().saturating_sub(1))..] {
        let role = if t.event.who() == "teacher" {
            Role::Teacher
        } else {
            Role::Child
        };
        let Some(text) = event_text(c, &t.event)? else {
            continue;
        };
        match messages.last_mut() {
            Some((r, last)) if *r == role => {
                last.push('\n');
                last.push_str(&text);
            }
            // A conversation has to start with the child.
            None if role == Role::Teacher => {}
            _ => messages.push((role, text)),
        }
    }
    // A reply can overtake a message it hadn't seen. The conversation still
    // has to end with what needs a reply.
    if messages.last().is_some_and(|(r, _)| *r == Role::Teacher) {
        messages.push((
            Role::Child,
            "<app>Your last reply crossed with what came just before it. Reply to that now.</app>"
                .into(),
        ));
    }

    let mut d = String::from("<facts_right_now>\n");
    let b = &course.brief;
    let experience = match b.experience {
        Experience::None => "none",
        Experience::Little => "a little",
        Experience::Lots => "a lot",
    };
    d.push_str(&format!(
        "<child age=\"{}\" coding_experience=\"{experience}\">\n",
        b.age
    ));
    for (tag, text) in [
        ("wants_to_make", &b.idea),
        ("it_must", &b.must_do),
        ("would_be_amazing", &b.amazing),
        ("enjoys", &b.enjoys),
    ] {
        if !text.trim().is_empty() {
            d.push_str(&format!("<{tag}>{}</{tag}>\n", esc(text.trim())));
        }
    }
    d.push_str("</child>\n");
    if course.steps.is_empty() {
        d.push_str("<plan>There's no plan yet.</plan>\n");
    } else {
        d.push_str(&format!("<plan title=\"{}\">\n", esc(&course.title)));
        for s in &course.steps {
            let state = match s.state {
                _ if course.building == Some(s.id) => "being built right now",
                StepState::Todo => "not started",
                StepState::Learning => "learning",
                StepState::Understood => "understood, not built",
                StepState::Built => "built",
            };
            d.push_str(&format!(
                "<step number=\"{}\" state=\"{state}\" questions_answered=\"{}\" wrong=\"{}\"{}>{} | concept: {} | {}</step>\n",
                s.id,
                s.answers,
                s.wrong,
                if course.current == Some(s.id) { " working_on=\"yes\"" } else { "" },
                esc(&s.piece),
                esc(&s.concept),
                esc(&s.why)
            ));
        }
        d.push_str("</plan>\n");
    }
    if !course.memory.is_empty() {
        d.push_str("<remembered>\n");
        for m in &course.memory {
            let kind = match m.kind {
                MemoryKind::Understands => "understands",
                MemoryKind::Struggles => "struggles with",
                MemoryKind::Enjoys => "enjoys",
            };
            d.push_str(&format!("{}. {kind}: {}\n", m.id, esc(&m.text)));
        }
        d.push_str("</remembered>\n");
    }
    let notes = db::notes(c, Some(kid))?;
    if notes.iter().any(|n| n.active) {
        d.push_str("<notes_from_the_mentor>\n");
        for n in notes.iter().filter(|n| n.active).rev() {
            d.push_str(&format!("{}. {}\n", n.id, esc(&n.text)));
        }
        d.push_str("</notes_from_the_mentor>\n");
    }
    let building = match (course.building, course.now()) {
        _ if !builds_left => "Nothing more can be built today, demos included.".to_string(),
        (Some(s), _) => {
            format!("Step {s} is being built. Nothing else can be built until it's done.")
        }
        (_, Some(s)) if s.state == StepState::Built => {
            format!("Step {} is built and can be changed.", s.id)
        }
        (_, Some(s)) if s.state == StepState::Understood => format!("Step {} can be built.", s.id),
        (_, Some(s)) if s.right() >= RIGHT_NEEDED => format!(
            "Step {} can be built as soon as you judge that they understand it.",
            s.id
        ),
        (_, Some(s)) => format!(
            "Step {} is locked. They have {} of the {RIGHT_NEEDED} right answers it needs.{}",
            s.id,
            s.right(),
            if s.taught || s.answers > 0 {
                ""
            } else {
                " You haven't taught its concept yet, so do that first."
            }
        ),
        _ => "Nothing can be built yet.".into(),
    };
    d.push_str(&format!("<building>{building}</building>\n"));
    if let Some(Event::Lesson { lesson, .. }) = open_question(&turns).map(|t| &t.event)
        && let Some(q) = lesson.blocks.last()
    {
        d.push_str(&format!(
            "<question_still_open>{}</question_still_open>\n",
            esc(&q.text)
        ));
    }
    if let Some(v) = course.version {
        let mine = tweak::changed_lines(&db::build_html(c, v)?, &db::tweaked_html(c, v)?);
        if !mine.is_empty() {
            d.push_str("<changes_the_child_made_themselves>\n");
            for (before, now) in mine {
                d.push_str(&format!("{} -> {}\n", esc(&before), esc(&now)));
            }
            d.push_str("</changes_the_child_made_themselves>\n");
        }
    }
    // So they can be varied.
    let asked: Vec<String> = turns
        .iter()
        .filter(|t| t.status == "shown")
        .filter_map(|t| match &t.event {
            Event::Lesson { lesson, .. } if Some(lesson.working_on) == course.current => {
                lesson.blocks.last().filter(|b| b.kind.is_question())
            }
            _ => None,
        })
        .filter_map(|b| Some(serde_json::to_value(b.question).ok()?.as_str()?.to_string()))
        .collect();
    if !asked.is_empty() {
        d.push_str(&format!(
            "<question_types_used_on_this_step>{}</question_types_used_on_this_step>\n",
            asked.join(", ")
        ));
    }
    let builds = db::builds(c, course_id)?;
    if let Some(b) = builds
        .iter()
        .rfind(|b| b.kind == "demo" && b.status == "failed")
    {
        d.push_str(&format!(
            "<app>A demo you asked for couldn't be made to work: {}</app>\n",
            esc(&b.instructions)
        ));
    }
    // The code is long, so it only comes along when it has just changed.
    let fresh = turns
        .iter()
        .any(|t| t.id > seen && matches!(t.event, Event::BuildReady { .. }));
    if let (true, Some(v)) = (fresh, course.version) {
        let html = db::tweaked_html(c, v)?;
        if html.len() <= MAX_CODE_SHOWN {
            d.push_str(&format!("<project_code>\n{html}\n</project_code>\n"));
        } else {
            d.push_str(
                "<app>The project's code is too long to show here. Use the idea lines.</app>\n",
            );
        }
    }
    d.push_str("</facts_right_now>");
    Ok(TeachJob {
        messages,
        details: d,
        course,
        turns,
    })
}
