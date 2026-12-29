use axum::{
    Json,
    http::StatusCode,
    response::{IntoResponse, Response},
};
use club_core::RuleError;
use serde_json::json;

/// Every failure the app can see. `1` is worded for the person reading it.
#[derive(Debug)]
pub struct ApiError(pub StatusCode, pub String);

pub type Api<T> = Result<T, ApiError>;

impl ApiError {
    pub fn new(code: StatusCode, msg: impl Into<String>) -> Self {
        ApiError(code, msg.into())
    }
    pub fn bad(msg: impl Into<String>) -> Self {
        Self::new(StatusCode::BAD_REQUEST, msg)
    }
    pub fn missing(what: &str) -> Self {
        Self::new(StatusCode::NOT_FOUND, format!("That {what} doesn't exist."))
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (self.0, Json(json!({ "error": self.1 }))).into_response()
    }
}

impl From<RuleError> for ApiError {
    fn from(e: RuleError) -> Self {
        ApiError(StatusCode::UNPROCESSABLE_ENTITY, e.0)
    }
}

/// Details go to the server log, never to the app.
fn internal(e: impl std::fmt::Display) -> ApiError {
    tracing::error!("internal error: {e}");
    ApiError(
        StatusCode::INTERNAL_SERVER_ERROR,
        "Something went wrong on our side. Try again.".into(),
    )
}

impl From<rusqlite::Error> for ApiError {
    fn from(e: rusqlite::Error) -> Self {
        internal(e)
    }
}
impl From<serde_json::Error> for ApiError {
    fn from(e: serde_json::Error) -> Self {
        internal(e)
    }
}
