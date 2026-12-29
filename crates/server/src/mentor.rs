//! What a mentor can do: see everything, decide, override, and clean up.

use crate::{
    App,
    ai::esc,
    auth::{self, Mentor},
    db,
    error::{Api, ApiError},
    pipeline,
};
use axum::{
    Json, Router,
    extract::{Path, State},
    http::StatusCode,
    routing::{get, post},
};
use club_core::{
    Project, Settings, Stage,
    project::{Approval, Quiz, TalkScore},
};
use rusqlite::params;
use serde::Deserialize;
use serde_json::{Value, json};

pub fn routes() -> Router<App> {
    Router::new()
        .route("/kids", get(overview).post(add_kid))
        .route("/kids/{id}", get(kid).delete(delete_kid))
        .route("/kids/{id}/code", post(new_code))
        .route("/kids/{id}/pause", post(pause))
        .route("/kids/{id}/decide", post(decide))
        .route("/kids/{id}/mark", post(mark))
        .route("/kids/{id}/score", post(score))
        .route("/kids/{id}/move", post(move_stage))
        .route("/kids/{id}/talk-questions", post(talk_questions))
        .route("/settings", get(settings).put(save_settings))
        .route("/mentors", post(add_mentor))
}

/// Things this kid needs a mentor for.
fn waiting(p: &Project) -> Vec<&'static str> {
    let mut v = vec![];
    if p.finished {
        return v;
    }
    match p.stage {
        Stage::Choose if p.question_approval == Approval::Waiting => v.push("question"),
        Stage::Plan if p.plan.approval == Approval::Waiting => v.push("plan"),
        Stage::Recall
            if p.quizzes
                .last()
                .is_some_and(|q| !q.is_open() && !q.is_marked()) =>
        {
            v.push("quiz")
        }
        Stage::Prove if p.talk.is_none() => v.push("talk"),
        _ => {}
    }
    v
}

async fn overview(State(app): State<App>, _: Mentor) -> Api<Json<Value>> {
    app.db.tx(|c| {
        let s = db::settings(c)?;
        let mut out = vec![];
        for k in db::kids(c)? {
            let latest = db::latest_project(c, k.id)?;
            let project = latest.map(|(_, p)| {
                json!({
                    "number": p.number, "stage": p.stage, "finished": p.finished, "question": p.question,
                    "waiting": waiting(&p),
                    "tries": p.ladder.attempts.len(),
                    "failed_quizzes": p.quizzes.iter().filter_map(Quiz::percent).filter(|x| *x < s.quiz_pass_percent).count(),
                    "todo": p.needs(&s).iter().filter(|n| !n.done).map(|n| n.text.clone()).collect::<Vec<_>>(),
                })
            });
            let flags = db::flags(c, k.id)?.iter().filter(|f| f.resolved.is_none()).count();
            out.push(json!({"kid": k, "project": project, "open_flags": flags}));
        }
        Ok(Json(json!({ "kids": out })))
    })
}

fn detail(app: &App, id: i64) -> Api<Json<Value>> {
    app.db.tx(|c| {
        let s = db::settings(c)?;
        let mut projects = vec![];
        for (pid, p) in db::projects(c, id)? {
            projects.push(json!({
                "id": pid, "work": p, "needs": p.needs(&s), "waiting": waiting(&p),
                "gaps": p.gaps().iter().map(|g| g.question.clone()).collect::<Vec<_>>(),
                "messages": db::messages(c, pid)?,
            }));
        }
        projects.reverse();
        Ok(Json(json!({
            "kid": db::kid(c, id)?, "projects": projects, "journal": db::journal(c, id)?,
            "flags": db::flags(c, id)?, "log": db::log_lines(c, id)?, "pass_percent": s.quiz_pass_percent,
        })))
    })
}

/// Also what "export" saves: everything stored about the kid except login hashes.
async fn kid(State(app): State<App>, _: Mentor, Path(id): Path<i64>) -> Api<Json<Value>> {
    detail(&app, id)
}

#[derive(Deserialize)]
struct NewKid {
    nickname: String,
}

async fn add_kid(State(app): State<App>, _: Mentor, Json(b): Json<NewKid>) -> Api<Json<Value>> {
    let code = auth::new_code();
    let id = app.db.tx(|c| auth::add_kid(c, &b.nickname, &code))?;
    app.changed(id);
    Ok(Json(json!({"id": id, "code": code})))
}

async fn new_code(
    State(app): State<App>,
    Mentor(me): Mentor,
    Path(id): Path<i64>,
) -> Api<Json<Value>> {
    let code = auth::new_code();
    app.db.tx(|c| {
        auth::reset_code(c, id, &code)?;
        db::log(c, id, &me, "Gave a new code", "")
    })?;
    Ok(Json(json!({ "code": code })))
}

async fn delete_kid(State(app): State<App>, _: Mentor, Path(id): Path<i64>) -> Api<StatusCode> {
    app.db.tx(|c| {
        db::kid(c, id)?;
        Ok(c.execute("DELETE FROM kids WHERE id=?1", [id])?)
    })?;
    app.db.scrub()?;
    app.changed(id);
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
struct Pause {
    paused: bool,
    #[serde(default)]
    note: String,
}

/// Resuming also closes open concerns, so it needs a note on what was done.
async fn pause(
    State(app): State<App>,
    Mentor(me): Mentor,
    Path(id): Path<i64>,
    Json(b): Json<Pause>,
) -> Api<Json<Value>> {
    app.db.tx(|c| {
        db::kid(c, id)?;
        let open = db::flags(c, id)?.iter().any(|f| f.resolved.is_none());
        if !b.paused && open {
            if b.note.trim().is_empty() {
                return Err(ApiError::bad(
                    "Write what you did about the concern before resuming.",
                ));
            }
            c.execute(
                "UPDATE flags SET resolved=?2 WHERE kid_id=?1 AND resolved IS NULL",
                params![id, db::now()],
            )?;
        }
        db::pause(c, id, b.paused)?;
        db::log(
            c,
            id,
            &me,
            if b.paused { "Paused" } else { "Resumed" },
            b.note.trim(),
        )
    })?;
    app.changed(id);
    detail(&app, id)
}

/// Loads the kid's current project, changes it, logs who did it, saves it.
fn change(
    app: &App,
    id: i64,
    me: &str,
    what: &str,
    detail_text: &str,
    f: impl FnOnce(&mut Project, &Settings) -> Result<(), club_core::RuleError>,
) -> Api<Json<Value>> {
    app.db.tx(|c| {
        let (pid, mut p) = db::need_project(c, id)?;
        f(&mut p, &db::settings(c)?)?;
        db::add_cards(c, id, pid, &p)?;
        db::save_project(c, pid, &p)?;
        db::log(c, id, me, what, detail_text)
    })?;
    app.changed(id);
    detail(app, id)
}

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
enum What {
    Question,
    Plan,
}

#[derive(Deserialize)]
struct Decision {
    what: What,
    ok: bool,
    #[serde(default)]
    feedback: String,
}

async fn decide(
    State(app): State<App>,
    Mentor(me): Mentor,
    Path(id): Path<i64>,
    Json(b): Json<Decision>,
) -> Api<Json<Value>> {
    let what = match (&b.what, b.ok) {
        (What::Question, true) => "Approved the question",
        (What::Question, false) => "Asked for a different question",
        (What::Plan, true) => "Approved the plan",
        (What::Plan, false) => "Asked for changes to the plan",
    };
    let feedback = b.feedback.clone();
    change(&app, id, &me, what, &b.feedback, |p, _| match b.what {
        What::Question => p.decide_question(b.ok, feedback),
        What::Plan => p.decide_plan(b.ok, feedback),
    })
}

#[derive(Deserialize)]
struct MarkOne {
    item_id: u32,
    mark: u8,
    #[serde(default)]
    feedback: String,
}

async fn mark(
    State(app): State<App>,
    Mentor(me): Mentor,
    Path(id): Path<i64>,
    Json(b): Json<MarkOne>,
) -> Api<Json<Value>> {
    let note = format!("{} out of 2. {}", b.mark, b.feedback);
    change(
        &app,
        id,
        &me,
        "Marked a quiz answer",
        note.trim(),
        |p, s| p.mark(b.item_id, b.mark, b.feedback, true, s),
    )
}

async fn score(
    State(app): State<App>,
    Mentor(me): Mentor,
    Path(id): Path<i64>,
    Json(b): Json<TalkScore>,
) -> Api<Json<Value>> {
    let note = format!(
        "accuracy {}, depth {}, answering {}, knows limits {}. {}",
        b.accuracy, b.depth, b.answering, b.knows_limits, b.comment
    );
    change(&app, id, &me, "Scored the talk", note.trim(), |p, _| {
        p.score_talk(b)
    })
}

#[derive(Deserialize)]
struct Move {
    /// `None` moves on one stage. An earlier stage sends the kid back.
    back_to: Option<Stage>,
    from: Stage,
    reason: String,
}

async fn move_stage(
    State(app): State<App>,
    Mentor(me): Mentor,
    Path(id): Path<i64>,
    Json(b): Json<Move>,
) -> Api<Json<Value>> {
    if b.reason.trim().is_empty() {
        return Err(ApiError::bad("Write a reason. It goes in the log."));
    }
    let what = match b.back_to {
        Some(s) => format!("Sent back to {}", s.name()),
        None => format!("Moved on from {} without finishing it", b.from.name()),
    };
    change(&app, id, &me, &what, b.reason.trim(), |p, _| {
        if p.stage != b.from {
            return Err(club_core::RuleError(
                "They've already moved. Have another look first.".into(),
            ));
        }
        match b.back_to {
            Some(s) => p.send_back(s),
            None => p.force_advance(),
        }
    })
}

async fn talk_questions(
    State(app): State<App>,
    _: Mentor,
    Path(id): Path<i64>,
) -> Api<Json<Value>> {
    let input = app.db.tx(|c| {
        let (_, p) = db::need_project(c, id)?;
        Ok(format!(
            "<main_question>{}</main_question>\n{}",
            esc(&p.question),
            pipeline::details(&p, Stage::Prove)
        ))
    })?;
    let q = app.model.talk_questions(&input).await.map_err(|e| {
        tracing::warn!("AI talk questions failed: {e}");
        ApiError::new(
            StatusCode::BAD_GATEWAY,
            "Couldn't write suggestions just now. Try again, or ask your own.",
        )
    })?;
    Ok(Json(json!({ "questions": q })))
}

async fn settings(State(app): State<App>, _: Mentor) -> Api<Json<Settings>> {
    Ok(Json(app.db.tx(|c| db::settings(c))?))
}

async fn save_settings(
    State(app): State<App>,
    _: Mentor,
    Json(s): Json<Settings>,
) -> Api<Json<Settings>> {
    s.validate().map_err(ApiError::bad)?;
    app.db.tx(|c| db::save_settings(c, &s))?;
    app.changed(0);
    Ok(Json(s))
}

#[derive(Deserialize)]
struct NewMentor {
    name: String,
    password: String,
}

async fn add_mentor(
    State(app): State<App>,
    _: Mentor,
    Json(b): Json<NewMentor>,
) -> Api<StatusCode> {
    app.db.tx(|c| auth::add_mentor(c, &b.name, &b.password))?;
    Ok(StatusCode::CREATED)
}
