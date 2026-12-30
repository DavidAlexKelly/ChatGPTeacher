//! What a child's app can see and do. It never gets a right answer before the
//! child has answered.

use crate::{
    App,
    auth::KidId,
    builds,
    db::{self, Event, Turn},
    error::{Api, ApiError},
    maker,
    teacher::{self, check_length, need_active, need_turns_left, screen},
};
use axum::{
    Json, Router,
    extract::{Path, State},
    http::StatusCode,
    routing::{get, post},
};
use club_core::{
    course::{Answer, Block, BlockKind, Brief, Course},
    tweak::Tweak,
};
use serde::Deserialize;
use serde_json::{Value, json};

pub fn routes() -> Router<App> {
    Router::new()
        .route("/state", get(state))
        .route("/build/{id}", get(build))
        .route("/draft/{id}", get(draft))
        .route("/course", post(course))
        .route("/say", post(say))
        .route("/answer", post(answer))
        .route("/checked/{id}", post(checked))
        .route("/tweak/{id}", post(tweak))
        .route("/restore/{id}", post(restore))
        .route("/open/{id}", post(open))
        .route("/retry", post(retry))
}

fn block_view(b: &Block, seed: u64, answer: Option<&Answer>) -> Value {
    let mut v = json!({"kind": b.kind, "text": b.text});
    match b.kind {
        BlockKind::Code => v["lines"] = json!(b.lines),
        // The text is for the builder.
        BlockKind::Demo => v["text"] = json!(""),
        BlockKind::Choose | BlockKind::Order | BlockKind::Match => {
            let shown = b.shown_order(seed);
            v["options"] = json!(
                shown
                    .iter()
                    .map(|i| if b.kind == BlockKind::Match {
                        &b.options[*i].pair
                    } else {
                        &b.options[*i].text
                    })
                    .collect::<Vec<_>>()
            );
            if b.kind == BlockKind::Match {
                v["left"] = json!(b.options.iter().map(|o| &o.text).collect::<Vec<_>>());
            }
            v["decision"] = json!(b.is_decision());
        }
        BlockKind::Say | BlockKind::Write => {}
    }
    if b.kind.is_question() {
        v["question"] = json!(b.question);
        // Not the right answer: the teacher may want to ask again another way.
        v["answer"] = json!(
            answer.map(|a| json!({"given": a.given, "correct": a.correct, "reply": a.reply}))
        );
    }
    v
}

fn turn_view(t: &Turn, builds: &[db::Build], last: bool, question: bool) -> Option<Value> {
    if !t.kid_can_see() {
        return None;
    }
    let find = |id: i64| builds.iter().find(|b| b.id == id);
    let mut v = match &t.event {
        Event::Started => return None,
        Event::Said { text } => json!({"type": "said", "text": text}),
        // The answer shows on the question itself.
        Event::Answered { .. } => return None,
        Event::BuildReady { build } => {
            let b = find(*build)?;
            json!({"type": "ready", "build": b.id, "kind": b.kind, "step": b.step, "summary": b.summary})
        }
        Event::BuildFailed { build } => json!({"type": "failed", "build": build}),
        Event::Lesson {
            lesson,
            answer,
            demo,
            build,
            ..
        } => json!({
            "type": "lesson",
            "blocks": lesson.blocks.iter().map(|b| block_view(b, t.id as u64, answer.as_ref())).collect::<Vec<_>>(),
            "open": question,
            "demo": demo.and_then(find).map(|b| json!({"id": b.id, "status": b.status, "summary": b.summary})),
            "build": build,
        }),
        Event::Fallback { text, .. } => json!({"type": "fallback", "text": text, "open": last}),
    };
    v["id"] = json!(t.id);
    Some(v)
}

fn course_view(c: &rusqlite::Connection, id: i64, p: &Course) -> Api<Value> {
    let turns = db::turns(c, id)?;
    let builds = db::builds(c, id)?;
    let last = turns
        .iter()
        .rfind(|t| t.kid_can_see() && t.event.who() == "teacher")
        .map(|t| t.id);
    let question = teacher::open_question(&turns).map(|t| t.id);
    let steps: Vec<_> = p
        .steps
        .iter()
        .map(|s| json!({"id": s.id, "piece": s.piece, "concept": s.concept, "why": s.why, "state": s.state}))
        .collect();
    let making = match builds
        .iter()
        .find(|b| b.is_piece() && matches!(b.status.as_str(), "writing" | "checking"))
    {
        Some(b) => {
            json!({"id": b.id, "step": b.step, "kind": b.kind, "status": b.status, "tries": b.tries,
            "begun": db::early_behind(c, b.id)?.is_some()})
        }
        None => Value::Null,
    };
    let with = |status: &'static str| builds.iter().filter(move |b| b.status == status);
    Ok(json!({
        "id": id,
        "title": p.title,
        "idea": p.brief.idea,
        "steps": steps,
        "current": p.current,
        "finished": p.finished(),
        "version": p.version,
        "changes": p.version.map(|v| db::tweaks(c, v)).transpose()?.unwrap_or_default(),
        "turns": turns.iter().filter_map(|t| turn_view(t, &builds, Some(t.id) == last, Some(t.id) == question)).collect::<Vec<_>>(),
        "thinking": teacher::waiting(&turns),
        // What's being written or tested for the project itself.
        "making": making,
        // Anything they're waiting for comes before an early build.
        "to_check": with("checking").filter(|b| !b.is_early()).chain(with("checking").filter(|b| b.is_early())).map(|b| json!({"id": b.id, "tries": b.tries})).collect::<Vec<_>>(),
        "saves": with("ready").filter(|b| b.is_piece())
            .map(|b| json!({"id": b.id, "step": b.step, "kind": b.kind, "summary": b.summary, "idea": b.idea, "created": b.created}))
            .collect::<Vec<_>>(),
    }))
}

pub fn view(app: &App, kid: i64) -> Api<Json<Value>> {
    app.db.tx(|c| {
        let k = db::kid(c, kid)?;
        let me = json!({"nickname": k.nickname, "paused": k.paused});
        if k.paused {
            return Ok(Json(
                json!({"kid": me, "course": null, "projects": [], "make": null, "makes": [], "open": null}),
            ));
        }
        let all = db::courses(c, kid)?;
        let projects: Vec<_> = all
            .iter()
            .map(|(id, p)| {
                let name = if p.title.is_empty() {
                    &p.brief.idea
                } else {
                    &p.title
                };
                json!({"id": id, "title": name, "finished": p.finished()})
            })
            .collect();
        let course = match all.first() {
            Some((id, p)) => course_view(c, *id, p)?,
            None => Value::Null,
        };
        let games = maker::makes(c, kid)?;
        let makes: Vec<_> = games
            .iter()
            .map(|(id, _, m)| json!({"id": id, "title": m.title()}))
            .collect();
        let make = match games.first() {
            Some((id, _, m)) => maker::view(c, *id, m)?,
            None => Value::Null,
        };
        Ok(Json(json!({
            "kid": me, "course": course, "projects": projects, "make": make, "makes": makes, "open": maker::opened(c, kid)?,
        })))
    })
}

async fn state(State(app): State<App>, KidId(kid): KidId) -> Api<Json<Value>> {
    view(&app, kid)
}

/// Only what's ready or needs a test run. Never something half made.
async fn build(State(app): State<App>, KidId(kid): KidId, Path(id): Path<i64>) -> Api<Json<Value>> {
    app.db.tx(|c| {
        need_active(c, kid)?;
        let b = db::kids_build(c, kid, id)?;
        // An early one is only for test-running. They haven't earned it yet.
        if b.status != "checking" && (b.status != "ready" || b.is_early()) {
            return Err(ApiError::missing("build"));
        }
        Ok(Json(json!({"html": db::build_html(c, id)?})))
    })
}

/// The code being written right now, to watch.
async fn draft(State(app): State<App>, KidId(kid): KidId, Path(id): Path<i64>) -> Api<Json<Value>> {
    app.db.tx(|c| {
        need_active(c, kid)?;
        if db::kids_build(c, kid, id)?.is_early() {
            return Err(ApiError::missing("build"));
        }
        Ok(())
    })?;
    let text = app.drafts.text(id).unwrap_or_default();
    // Skip the notes to the app at the top, and keep it small.
    let code = ["<app>", "<edit>"]
        .iter()
        .find_map(|t| text.find(t).map(|i| &text[i + t.len()..]))
        .unwrap_or_default();
    let skip = code.chars().count().saturating_sub(3000);
    let tail: String = code.chars().skip(skip).collect();
    let tail = crate::library::hide(&tail);
    Ok(Json(json!({"code": tail, "length": code.len()})))
}

async fn course(
    State(app): State<App>,
    KidId(kid): KidId,
    Json(brief): Json<Brief>,
) -> Api<Json<Value>> {
    brief.check()?;
    screen(&app, kid, &brief.all_text())?;
    app.db.tx(|c| {
        need_turns_left(c, kid)?;
        let id = db::add_course(c, kid, &Course::new(brief))?;
        db::add_turn(c, id, &Event::Started, "shown", "")
    })?;
    teacher::kick(&app, kid);
    view(&app, kid)
}

#[derive(Deserialize)]
struct Say {
    text: String,
}

async fn say(State(app): State<App>, KidId(kid): KidId, Json(b): Json<Say>) -> Api<Json<Value>> {
    let text = b.text.trim().to_string();
    if text.is_empty() {
        return Err(ApiError::bad("Write something first."));
    }
    check_length(&text)?;
    screen(&app, kid, &text)?;
    app.db.tx(|c| {
        need_turns_left(c, kid)?;
        let (id, _) = db::need_course(c, kid)?;
        db::add_turn(c, id, &Event::Said { text }, "shown", "")
    })?;
    teacher::kick(&app, kid);
    view(&app, kid)
}

#[derive(Deserialize)]
struct GiveAnswer {
    turn: i64,
    #[serde(default)]
    picks: Vec<usize>,
    #[serde(default)]
    text: String,
}

async fn answer(
    State(app): State<App>,
    KidId(kid): KidId,
    Json(b): Json<GiveAnswer>,
) -> Api<Json<Value>> {
    check_length(&b.text)?;
    screen(&app, kid, &b.text)?;
    app.db.tx(|c| {
        need_turns_left(c, kid)?;
        let gone = || ApiError::new(StatusCode::CONFLICT, "That question isn't open any more.");
        let (id, mut course) = db::need_course(c, kid)?;
        let mut last = teacher::open_question(&db::turns(c, id)?)
            .filter(|t| t.id == b.turn)
            .cloned()
            .ok_or_else(gone)?;
        let Event::Lesson { lesson, answer, .. } = &mut last.event else {
            return Err(gone());
        };
        let question = lesson.blocks.last().ok_or_else(gone)?;
        let given = question.answer(last.id as u64, &b.picks, &b.text)?;
        course.answered(lesson.working_on, question, given.correct);
        let event = Event::Answered {
            turn: last.id,
            asked: question.text.clone(),
            given: given.given.clone(),
            correct: given.correct,
            decision: question.is_decision(),
        };
        *answer = Some(given);
        db::save_turn(c, last.id, &last.event)?;
        db::save_course(c, id, &course)?;
        db::add_turn(c, id, &event, "shown", "")
    })?;
    teacher::kick(&app, kid);
    view(&app, kid)
}

#[derive(Deserialize)]
struct Checked {
    #[serde(default)]
    errors: Vec<String>,
}

async fn checked(
    State(app): State<App>,
    KidId(kid): KidId,
    Path(id): Path<i64>,
    Json(b): Json<Checked>,
) -> Api<Json<Value>> {
    builds::checked(&app, kid, id, b.errors)?;
    view(&app, kid)
}

#[derive(Deserialize)]
struct Changes {
    changes: Vec<Tweak>,
}

async fn tweak(
    State(app): State<App>,
    KidId(kid): KidId,
    Path(id): Path<i64>,
    Json(b): Json<Changes>,
) -> Api<Json<Value>> {
    // Words a child writes into their project are still words a child wrote.
    let words: Vec<&str> = b.changes.iter().map(|t| t.new.as_str()).collect();
    let words = words.join("\n");
    check_length(&words)?;
    screen(&app, kid, &words)?;
    builds::tweak(&app, kid, id, b.changes)?;
    view(&app, kid)
}

async fn restore(
    State(app): State<App>,
    KidId(kid): KidId,
    Path(id): Path<i64>,
) -> Api<Json<Value>> {
    builds::restore(&app, kid, id)?;
    view(&app, kid)
}

async fn open(State(app): State<App>, KidId(kid): KidId, Path(id): Path<i64>) -> Api<Json<Value>> {
    app.db.tx(|c| {
        need_active(c, kid)?;
        db::touch_course(c, kid, id)
    })?;
    teacher::kick(&app, kid);
    app.changed(kid);
    view(&app, kid)
}

/// Swaps a pre-written message for a real reply.
async fn retry(State(app): State<App>, KidId(kid): KidId) -> Api<Json<Value>> {
    app.db.tx(|c| {
        need_active(c, kid)?;
        need_turns_left(c, kid)?;
        let (id, _) = db::need_course(c, kid)?;
        let turns = db::turns(c, id)?;
        match turns
            .iter()
            .rfind(|t| t.kid_can_see() && t.event.who() == "teacher")
        {
            Some(t) if t.status == "fallback" => db::turn_status(c, t.id, "retried", ""),
            _ => Ok(()),
        }
    })?;
    teacher::kick(&app, kid);
    view(&app, kid)
}
