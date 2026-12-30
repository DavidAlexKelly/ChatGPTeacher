pub mod ai;
pub mod auth;
pub mod builds;
pub mod db;
pub mod error;
pub mod kid;
pub mod kits;
pub mod library;
pub mod maker;
pub mod mentor;
pub mod run;
pub mod seed;
pub mod teacher;

use ai::{Model, skills::Skills};
use auth::{Limiter, Who};
use axum::{
    Json, Router,
    extract::{ConnectInfo, DefaultBodyLimit, State},
    http::{HeaderMap, HeaderName, HeaderValue, Method, StatusCode, header},
    response::sse::{Event, KeepAlive, Sse},
    routing::{get, post},
};
use db::Db;
use error::{Api, ApiError};
use futures::{Stream, StreamExt};
use rusqlite::OptionalExtension;
use serde::Deserialize;
use serde_json::{Value, json};
use std::{convert::Infallible, net::SocketAddr, path::PathBuf, sync::Arc};
use tokio::sync::broadcast;
use tokio_stream::wrappers::BroadcastStream;
use tower_http::{
    cors::CorsLayer,
    services::{ServeDir, ServeFile},
    set_header::SetResponseHeaderLayer,
};

pub struct Inner {
    pub db: Db,
    pub model: Arc<dyn Model>,
    pub skills: Skills,
    pub demo: bool,
    /// Needed once, to create the first mentor.
    pub setup_code: String,
    limiter: Limiter,
    busy: teacher::Busy,
    drafts: builds::Drafts,
    maker: maker::Busy,
    events: broadcast::Sender<i64>,
}

#[derive(Clone)]
pub struct App(Arc<Inner>);

impl std::ops::Deref for App {
    type Target = Inner;
    fn deref(&self) -> &Inner {
        &self.0
    }
}

impl App {
    pub fn new(db: Db, model: Arc<dyn Model>, skills: Skills, demo: bool) -> Self {
        App(Arc::new(Inner {
            db,
            model,
            skills,
            demo,
            setup_code: auth::new_code(),
            limiter: Limiter::default(),
            busy: teacher::Busy::default(),
            drafts: builds::Drafts::default(),
            maker: maker::Busy::default(),
            events: broadcast::channel(256).0,
        }))
    }

    /// Tells open screens to refresh. 0 means everybody.
    pub fn changed(&self, kid: i64) {
        let _ = self.events.send(kid);
    }
}

/// Where the Tauri app's pages come from on each platform, plus the dev server.
const APP_ORIGINS: [&str; 4] = [
    "tauri://localhost",
    "http://tauri.localhost",
    "https://tauri.localhost",
    "http://localhost:5173",
];

/// `frame-src` also limits where a running project can take its own frame.
const CSP: &str = "default-src 'self'; frame-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

/// `lib_dir` holds the libraries that children's projects can use.
pub fn router(app: App, web_dir: Option<PathBuf>, lib_dir: Option<PathBuf>) -> Router {
    let api = Router::new()
        .route("/status", get(status))
        .route("/setup", post(setup))
        .route("/login/kid", post(login_kid))
        .route("/login/mentor", post(login_mentor))
        .route("/logout", post(logout))
        .route("/me", get(me))
        .route("/events", get(events))
        .nest("/kid", kid::routes())
        .nest("/kid/maker", maker::routes())
        .nest("/mentor", mentor::routes())
        .fallback(|| async { ApiError::missing("page") })
        .layer(SetResponseHeaderLayer::overriding(
            header::CACHE_CONTROL,
            HeaderValue::from_static("no-store"),
        ))
        .layer(DefaultBodyLimit::max(64 * 1024))
        .layer(
            CorsLayer::new()
                .allow_origin(APP_ORIGINS.map(HeaderValue::from_static))
                .allow_methods([Method::GET, Method::POST, Method::PUT, Method::DELETE])
                .allow_headers([header::AUTHORIZATION, header::CONTENT_TYPE]),
        );
    let mut r = Router::new().nest("/api", api);
    if let Some(dir) = web_dir {
        r = r
            .fallback_service(ServeDir::new(&dir).fallback(ServeFile::new(dir.join("index.html"))));
    }
    let set = |name: HeaderName, v: &'static str| {
        SetResponseHeaderLayer::overriding(name, HeaderValue::from_static(v))
    };
    // These have a policy of their own, so they come after the general one.
    let libs = lib_dir.clone();
    let mut open =
        Router::new().route(
            "/run",
            get(move |headers: HeaderMap| async move {
                run::serve(run::page(libs.as_deref()), &headers)
            }),
        );
    if let Some(dir) = lib_dir {
        open = open.nest_service("/lib", run::libraries(&dir));
    }
    r.layer(set(header::CONTENT_SECURITY_POLICY, CSP))
        // So a new version of the app is noticed at once.
        .layer(SetResponseHeaderLayer::if_not_present(
            header::CACHE_CONTROL,
            HeaderValue::from_static("no-cache"),
        ))
        .merge(open)
        .layer(set(header::X_CONTENT_TYPE_OPTIONS, "nosniff"))
        .layer(set(header::REFERRER_POLICY, "no-referrer"))
        .with_state(app)
}

fn has_mentor(app: &App) -> Api<bool> {
    app.db
        .tx(|c| Ok(c.query_row("SELECT EXISTS(SELECT 1 FROM mentors)", [], |r| r.get(0))?))
}

async fn status(State(app): State<App>) -> Api<Json<Value>> {
    Ok(Json(
        json!({"app": "learning-club", "demo": app.demo, "needs_setup": !has_mentor(&app)?}),
    ))
}

#[derive(Deserialize)]
struct Setup {
    setup_code: String,
    name: String,
    password: String,
}

type Peer = ConnectInfo<SocketAddr>;

async fn setup(
    State(app): State<App>,
    ConnectInfo(from): Peer,
    Json(b): Json<Setup>,
) -> Api<Json<Value>> {
    app.limiter.check(from.ip(), "setup code")?;
    if auth::tidy_code(&b.setup_code) != auth::tidy_code(&app.setup_code) {
        app.limiter.failed(from.ip(), "setup code");
        return Err(ApiError::bad(
            "That isn't the setup code. It's printed where the server was started.",
        ));
    }
    let token = app.db.tx(|c| {
        if c.query_row("SELECT EXISTS(SELECT 1 FROM mentors)", [], |r| r.get(0))? {
            return Err(ApiError::bad("Setup is already done. Log in instead."));
        }
        let id = auth::add_mentor(c, &b.name, &b.password)?;
        auth::start_session(c, Who::Mentor(id))
    })?;
    Ok(Json(json!({"token": token, "role": "mentor"})))
}

/// Checks a secret against a stored hash. Takes just as long for a name that
/// doesn't exist, so it can't be used to find out who is in the club.
async fn secret_ok(secret: String, stored: Option<String>) -> bool {
    static NOBODY: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    tokio::task::spawn_blocking(move || {
        let known = stored.is_some();
        let hash = stored.unwrap_or_else(|| NOBODY.get_or_init(|| auth::hash("nobody")).clone());
        auth::matches(&secret, &hash) && known
    })
    .await
    .unwrap_or(false)
}

#[derive(Deserialize)]
struct KidLogin {
    nickname: String,
    code: String,
}

async fn login_kid(
    State(app): State<App>,
    ConnectInfo(from): Peer,
    Json(b): Json<KidLogin>,
) -> Api<Json<Value>> {
    let key = format!("kid {}", b.nickname);
    app.limiter.check(from.ip(), &key)?;
    let found: Option<(i64, String, i64)> = app.db.tx(|c| {
        Ok(c.query_row(
            "SELECT id, code_hash, code_expires FROM kids WHERE nickname=?1",
            [b.nickname.trim()],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?)
    })?;
    let hash = found.as_ref().map(|f| f.1.clone());
    if !secret_ok(auth::tidy_code(&b.code), hash).await {
        app.limiter.failed(from.ip(), &key);
        return Err(ApiError::new(
            StatusCode::UNAUTHORIZED,
            "That nickname and code don't match. Check the code with your mentor.",
        ));
    }
    let (id, _, expires) = found.ok_or_else(|| ApiError::missing("kid"))?;
    if expires < db::now() {
        return Err(ApiError::new(
            StatusCode::UNAUTHORIZED,
            "Your code has run out. Ask your mentor for a new one.",
        ));
    }
    let token = app.db.tx(|c| auth::start_session(c, Who::Kid(id)))?;
    Ok(Json(json!({"token": token, "role": "kid"})))
}

#[derive(Deserialize)]
struct MentorLogin {
    name: String,
    password: String,
}

async fn login_mentor(
    State(app): State<App>,
    ConnectInfo(from): Peer,
    Json(b): Json<MentorLogin>,
) -> Api<Json<Value>> {
    let key = format!("mentor {}", b.name);
    app.limiter.check(from.ip(), &key)?;
    let found: Option<(i64, String)> = app.db.tx(|c| {
        Ok(c.query_row(
            "SELECT id, pass_hash FROM mentors WHERE name=?1",
            [b.name.trim()],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?)
    })?;
    let hash = found.as_ref().map(|f| f.1.clone());
    if !secret_ok(b.password, hash).await {
        app.limiter.failed(from.ip(), &key);
        return Err(ApiError::new(
            StatusCode::UNAUTHORIZED,
            "That name and password don't match.",
        ));
    }
    let (id, _) = found.ok_or_else(|| ApiError::missing("mentor"))?;
    let token = app.db.tx(|c| auth::start_session(c, Who::Mentor(id)))?;
    Ok(Json(json!({"token": token, "role": "mentor"})))
}

async fn logout(State(app): State<App>, req: axum::extract::Request) -> Api<StatusCode> {
    let (parts, _) = req.into_parts();
    if let Some(t) = auth::bearer(&parts) {
        app.db.tx(|c| auth::end_session(c, t))?;
    }
    Ok(StatusCode::NO_CONTENT)
}

async fn me(who: Who) -> Json<Value> {
    Json(json!({"role": match who { Who::Kid(_) => "kid", Who::Mentor(_) => "mentor" }}))
}

/// A line per change. Kids only hear about themselves.
async fn events(
    State(app): State<App>,
    who: Who,
) -> Sse<impl Stream<Item = Result<Event, Infallible>>> {
    let changes = BroadcastStream::new(app.events.subscribe()).filter_map(move |e| async move {
        // Falling behind is fine: any event means "fetch again".
        let kid = e.unwrap_or(0);
        let mine = kid == 0 || matches!(who, Who::Mentor(_)) || who == Who::Kid(kid);
        mine.then(|| Ok(Event::default().data(kid.to_string())))
    });
    Sse::new(changes).keep_alive(KeepAlive::default())
}
