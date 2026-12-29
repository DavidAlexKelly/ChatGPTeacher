//! What a kid's device can do. Every reply is the kid's whole current state,
//! so the screen never has to guess what changed.

use crate::{
    App,
    auth::KidId,
    db::{self, DAY, now},
    error::{Api, ApiError},
    pipeline,
};
use axum::{
    Json, Router,
    extract::State,
    routing::{get, post},
};
use club_core::{Action, Project, Stage, hints, review};
use rusqlite::{OptionalExtension, params};
use serde::Deserialize;
use serde_json::{Value, json};

pub fn routes() -> Router<App> {
    Router::new()
        .route(
            "/state",
            get(|State(app): State<App>, KidId(kid): KidId| async move { state(&app, kid) }),
        )
        .route("/project", post(new_project))
        .route("/action", post(action))
        .route("/message", post(message))
        .route("/quiz/start", post(quiz_start))
        .route("/quiz/submit", post(quiz_submit))
        .route("/quiz/mark", post(quiz_mark))
        .route("/advance", post(advance))
        .route("/journal", post(journal))
        .route("/review/answer", post(review_answer))
        .route("/review/mark", post(review_mark))
}

/// Everything the kid may see right now. While a quiz is open, that excludes
/// their notes, journal and old chats, whatever the device asks for.
pub fn state(app: &App, kid_id: i64) -> Api<Json<Value>> {
    app.db.tx(|c| {
        let kid = db::kid(c, kid_id)?;
        let s = db::settings(c)?;
        let all = db::projects(c, kid_id)?;
        let closed_notes = all.last().is_some_and(|(_, p)| p.open_quiz().is_some());
        let history: Vec<Value> = all
            .iter()
            .flat_map(|(_, p)| p.quizzes.iter().map(move |q| (p.number, q)))
            .filter_map(|(n, q)| q.percent().map(|got| json!({"project": n, "predicted": q.predicted, "got": got})))
            .collect();
        let finished: Vec<Value> = all
            .iter()
            .filter(|(_, p)| p.finished)
            .map(|(_, p)| json!({"number": p.number, "question": p.question, "next_time": p.reflection.next_time}))
            .collect();
        let project = match all.last() {
            None => Value::Null,
            Some((id, p)) => {
                let messages: Vec<Value> = db::messages(c, *id)?
                    .into_iter()
                    .filter(|m| !closed_notes && m.stage == p.stage.name() && m.kid_can_see())
                    .map(|m| {
                        json!({"id": m.id, "role": m.role, "kind": m.kind, "text": m.text, "checkable": m.from_ai()})
                    })
                    .collect();
                project_view(p, *id, closed_notes, messages, p.needs(&s))?
            }
        };
        Ok(Json(json!({
            "kid": {"nickname": kid.nickname, "paused": kid.paused},
            "project": project,
            "journal": if closed_notes { json!([]) } else { json!(db::journal(c, kid_id)?) },
            "cards": if closed_notes || kid.paused { json!([]) } else { json!(db::due_cards(c, kid_id)?) },
            "quiz_history": history,
            "finished": finished,
            "pass_percent": s.quiz_pass_percent,
        })))
    })
}

fn project_view(
    p: &Project,
    id: i64,
    closed_notes: bool,
    messages: Vec<Value>,
    needs: Vec<club_core::Need>,
) -> Api<Value> {
    let mut v = serde_json::to_value(p)?;
    v["id"] = json!(id);
    v["next_id"].take();
    for q in v["quizzes"].as_array_mut().into_iter().flatten() {
        for i in q["items"].as_array_mut().into_iter().flatten() {
            // The key never leaves the server on a kid's login.
            if let Some(o) = i.as_object_mut() {
                o.remove("key");
            }
        }
    }
    if closed_notes {
        v["notes"] = json!([]);
        v["claims"] = json!([]);
        v["teaching"] = json!({"said": [], "pending": null, "answered": []});
    }
    v["notes_hidden"] = json!(closed_notes);
    v["messages"] = json!(messages);
    v["ready"] = json!(!p.finished && needs.iter().all(|n| n.done));
    v["needs"] = json!(needs);
    v["chat_open"] = json!(!p.finished && p.stage.has_chat());
    v["hint_level"] = json!(p.ladder.level);
    v["hint_max"] = json!(hints::max_level(p.number));
    v["gaps"] = json!(
        p.gaps()
            .iter()
            .map(|g| json!({"id": g.id, "question": g.question, "feedback": g.feedback}))
            .collect::<Vec<_>>()
    );
    Ok(v)
}

async fn new_project(State(app): State<App>, KidId(kid): KidId) -> Api<Json<Value>> {
    app.db.tx(|c| {
        pipeline::need_active(c, kid)?;
        let number = match db::latest_project(c, kid)? {
            Some((_, p)) if !p.finished => {
                return Err(ApiError::bad("Finish the project you're on first."));
            }
            Some((_, p)) => p.number + 1,
            None => 1,
        };
        db::add_project(c, kid, &Project::new(number))
    })?;
    app.changed(kid);
    state(&app, kid)
}

async fn action(
    State(app): State<App>,
    KidId(kid): KidId,
    Json(a): Json<Action>,
) -> Api<Json<Value>> {
    let written = a.free_text();
    pipeline::screen(&app, kid, &written)?;
    app.db.tx(|c| {
        let (id, mut p) = db::need_project(c, kid)?;
        let ai_said: Vec<(i64, String)> = db::messages(c, id)?
            .into_iter()
            .filter(|m| m.from_ai())
            .map(|m| (m.id, m.text))
            .collect();
        p.apply(a, &ai_said)?;
        db::save_project(c, id, &p)
    })?;
    pipeline::screen_later(&app, kid, written);
    app.changed(kid);
    state(&app, kid)
}

/// Runs AI work to the end even if the tablet's Wi-Fi drops halfway.
async fn finish(work: impl Future<Output = Api<()>> + Send + 'static) -> Api<()> {
    tokio::spawn(work).await.unwrap_or_else(|e| {
        tracing::error!("task failed: {e}");
        Err(ApiError::new(
            axum::http::StatusCode::INTERNAL_SERVER_ERROR,
            "Something went wrong on our side. Try again.",
        ))
    })
}

#[derive(Deserialize)]
struct Say {
    text: String,
    #[serde(default)]
    attempt: bool,
}

async fn message(
    State(app): State<App>,
    KidId(kid): KidId,
    Json(m): Json<Say>,
) -> Api<Json<Value>> {
    finish(pipeline::message(app.clone(), kid, m.text, m.attempt)).await?;
    state(&app, kid)
}

#[derive(Deserialize)]
struct Start {
    predicted: u8,
}

async fn quiz_start(
    State(app): State<App>,
    KidId(kid): KidId,
    Json(b): Json<Start>,
) -> Api<Json<Value>> {
    finish(pipeline::start_quiz(app.clone(), kid, b.predicted)).await?;
    state(&app, kid)
}

#[derive(Deserialize)]
struct Answers {
    answers: Vec<String>,
}

async fn quiz_submit(
    State(app): State<App>,
    KidId(kid): KidId,
    Json(b): Json<Answers>,
) -> Api<Json<Value>> {
    for a in &b.answers {
        pipeline::screen(&app, kid, a)?;
    }
    let all = b.answers.join("\n");
    app.db.tx(|c| {
        let (id, mut p) = db::need_project(c, kid)?;
        p.answer_quiz(b.answers)?;
        db::save_project(c, id, &p)
    })?;
    pipeline::screen_later(&app, kid, all);
    finish(pipeline::mark_quiz(app.clone(), kid)).await?;
    state(&app, kid)
}

async fn quiz_mark(State(app): State<App>, KidId(kid): KidId) -> Api<Json<Value>> {
    finish(pipeline::mark_quiz(app.clone(), kid)).await?;
    state(&app, kid)
}

#[derive(Deserialize)]
struct From {
    from: Stage,
}

/// `from` makes a double tap harmless: the second one no longer matches.
async fn advance(
    State(app): State<App>,
    KidId(kid): KidId,
    Json(b): Json<From>,
) -> Api<Json<Value>> {
    app.db.tx(|c| {
        pipeline::need_active(c, kid)?;
        let (id, mut p) = db::need_project(c, kid)?;
        if p.stage == b.from {
            p.advance(&db::settings(c)?)?;
            db::save_project(c, id, &p)?;
        }
        Ok(())
    })?;
    app.changed(kid);
    state(&app, kid)
}

#[derive(Deserialize)]
struct Text {
    text: String,
}

async fn journal(
    State(app): State<App>,
    KidId(kid): KidId,
    Json(b): Json<Text>,
) -> Api<Json<Value>> {
    let text = b.text.trim().to_string();
    if text.is_empty() {
        return Err(ApiError::bad("Write something first."));
    }
    pipeline::screen(&app, kid, &text)?;
    app.db.tx(|c| {
        Ok(c.execute(
            "INSERT INTO journal(kid_id, text, created) VALUES(?1,?2,?3)",
            params![kid, text, now()],
        )?)
    })?;
    pipeline::screen_later(&app, kid, text);
    app.changed(kid);
    state(&app, kid)
}

#[derive(Deserialize)]
struct CardAnswer {
    card_id: i64,
    answer: String,
}

/// The kid has to try before the old note is shown.
async fn review_answer(
    State(app): State<App>,
    KidId(kid): KidId,
    Json(b): Json<CardAnswer>,
) -> Api<Json<Value>> {
    if b.answer.trim().is_empty() {
        return Err(ApiError::bad("Have a go first, even if you're not sure."));
    }
    pipeline::screen(&app, kid, &b.answer)?;
    let key: String = app.db.tx(|c| {
        let open = db::latest_project(c, kid)?.is_some_and(|(_, p)| p.open_quiz().is_some());
        if open {
            return Err(ApiError::bad("Finish your quiz first."));
        }
        c.query_row(
            "UPDATE cards SET attempt=?3 WHERE id=?1 AND kid_id=?2 AND due<=?4 RETURNING answer",
            params![b.card_id, kid, b.answer.trim(), now()],
            |r| r.get(0),
        )
        .optional()?
        .ok_or_else(|| ApiError::missing("card"))
    })?;
    Ok(Json(json!({ "key": key })))
}

#[derive(Deserialize)]
struct CardMark {
    card_id: i64,
    remembered: bool,
}

async fn review_mark(
    State(app): State<App>,
    KidId(kid): KidId,
    Json(b): Json<CardMark>,
) -> Api<Json<Value>> {
    app.db.tx(|c| {
        pipeline::need_active(c, kid)?;
        let box_no: u8 = c
            .query_row(
                "SELECT box FROM cards WHERE id=?1 AND kid_id=?2 AND attempt IS NOT NULL",
                params![b.card_id, kid],
                |r| r.get(0),
            )
            .optional()?
            .ok_or_else(|| ApiError::bad("Try to answer it first."))?;
        let (box_no, days) = review::next(box_no, b.remembered);
        c.execute(
            "UPDATE cards SET box=?2, due=?3, attempt=NULL WHERE id=?1",
            params![b.card_id, box_no, now() + days * DAY],
        )?;
        Ok(())
    })?;
    state(&app, kid)
}
