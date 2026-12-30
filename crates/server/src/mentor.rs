//! What a mentor can do: follow along, steer the teacher, and keep kids safe.

use crate::{
    App,
    auth::{self, Mentor},
    db,
    error::{Api, ApiError},
    maker, teacher,
};
use axum::{
    Json, Router,
    extract::{Path, State},
    http::StatusCode,
    routing::{get, post},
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
        .route("/kids/{id}/export", get(export))
        .route("/builds/{id}", get(build))
        .route("/makes/{id}", get(make))
        .route("/notes", get(notes).post(add_note))
        .route("/notes/{id}", post(switch_note))
        .route("/mentors", post(add_mentor))
}

async fn overview(State(app): State<App>, _: Mentor) -> Api<Json<Value>> {
    app.db.tx(|c| {
        let mut out = vec![];
        for k in db::kids(c)? {
            let project = db::open_course(c, k.id)?.map(|(_, p)| {
                let now = p.now();
                json!({
                    "title": if p.title.is_empty() { &p.brief.idea } else { &p.title },
                    "steps": p.steps.iter().map(|s| s.state).collect::<Vec<_>>(),
                    "concept": now.map(|s| &s.concept),
                    "piece": now.map(|s| &s.piece),
                    "stuck": p.stuck(),
                    "finished": p.finished(),
                })
            });
            let game = match maker::makes(c, k.id)?.into_iter().next() {
                Some((id, _, m)) if maker::opened(c, k.id)? == Some("maker") => {
                    json!({"title": m.title(), "ideas": maker::in_words(c, id)?.1})
                }
                _ => Value::Null,
            };
            let flags = db::flags(c, k.id)?
                .iter()
                .filter(|f| f.resolved.is_none())
                .count();
            out.push(json!({"kid": k, "project": project, "game": game, "open_flags": flags}));
        }
        Ok(Json(json!({ "kids": out })))
    })
}

/// Everything stored about a kid except login hashes. `with_files` adds the
/// projects themselves.
fn detail(app: &App, id: i64, with_files: bool) -> Api<Json<Value>> {
    app.db.tx(|c| {
        let mut projects = vec![];
        for (pid, p) in db::courses(c, id)? {
            // An early build is an unfinished copy of one that's already listed.
            let mut builds = db::builds(c, pid)?;
            builds.retain(|b| with_files || !b.is_early());
            let mut builds = json!(builds);
            if with_files {
                for b in builds.as_array_mut().into_iter().flatten() {
                    b["html"] = json!(db::tweaked_html(c, b["id"].as_i64().unwrap_or(0))?);
                }
            }
            projects.push(json!({
                "id": pid, "course": p, "stuck": p.stuck(), "finished": p.finished(),
                "turns": db::turns(c, pid)?, "builds": builds,
            }));
        }
        Ok(Json(json!({
            "kid": db::kid(c, id)?, "projects": projects, "makes": maker::detail(c, id, with_files)?, "open": maker::opened(c, id)?, "notes": db::notes(c, Some(id))?,
            "flags": db::flags(c, id)?, "log": db::log_lines(c, id)?, "usage": db::usage(c, id)?,
        })))
    })
}

async fn kid(State(app): State<App>, _: Mentor, Path(id): Path<i64>) -> Api<Json<Value>> {
    detail(&app, id, false)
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
    // Anything they were waiting for when they were paused.
    teacher::kick(&app, id);
    maker::kick(&app, id);
    detail(&app, id, false)
}

async fn export(State(app): State<App>, _: Mentor, Path(id): Path<i64>) -> Api<Json<Value>> {
    detail(&app, id, true)
}

/// A project's file, to run it. Works for failed ones too.
async fn build(State(app): State<App>, _: Mentor, Path(id): Path<i64>) -> Api<Json<Value>> {
    app.db.tx(|c| {
        db::build(c, id)?;
        Ok(Json(json!({"html": db::tweaked_html(c, id)?})))
    })
}

/// One of a child's Maker games, to play it.
async fn make(State(app): State<App>, _: Mentor, Path(id): Path<i64>) -> Api<Json<Value>> {
    app.db.tx(|c| Ok(Json(maker::whole(c, id)?)))
}

async fn notes(State(app): State<App>, _: Mentor) -> Api<Json<Value>> {
    let notes = app.db.tx(|c| db::notes(c, None))?;
    Ok(Json(json!({ "notes": notes })))
}

#[derive(Deserialize)]
struct NewNote {
    /// `None` is for everyone.
    kid_id: Option<i64>,
    text: String,
}

/// The teacher uses it from its next reply.
async fn add_note(
    State(app): State<App>,
    Mentor(me): Mentor,
    Json(b): Json<NewNote>,
) -> Api<Json<Value>> {
    let text = b.text.trim();
    if text.is_empty() {
        return Err(ApiError::bad("Write the note first."));
    }
    if text.chars().count() > 600 {
        return Err(ApiError::bad("Keep a note under 600 characters."));
    }
    let id = app.db.tx(|c| {
        if let Some(k) = b.kid_id {
            db::kid(c, k)?;
        }
        db::add_note(c, b.kid_id, &me, text)
    })?;
    app.changed(b.kid_id.unwrap_or(0));
    Ok(Json(json!({ "id": id })))
}

#[derive(Deserialize)]
struct Switch {
    active: bool,
}

async fn switch_note(
    State(app): State<App>,
    _: Mentor,
    Path(id): Path<i64>,
    Json(b): Json<Switch>,
) -> Api<Json<Value>> {
    let n = app.db.tx(|c| {
        Ok(c.execute(
            "UPDATE notes SET active=?2 WHERE id=?1",
            params![id, b.active],
        )?)
    })?;
    if n == 0 {
        return Err(ApiError::missing("note"));
    }
    app.changed(0);
    Ok(Json(json!({ "id": id })))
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
