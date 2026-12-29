//! The page children's projects run in. The app opens it in a sandboxed frame
//! and sends it a project. It can reach nothing but our own library folder.

use axum::{
    http::{HeaderMap, HeaderValue, header},
    response::{Html, IntoResponse, Response},
    routing::{MethodRouter, get_service},
};
use std::path::Path;
use tower_http::{services::ServeDir, set_header::SetResponseHeader};

const PAGE: &str = include_str!("run.html");

/// The library folder, named by the address the browser used to get here.
fn library(headers: &HeaderMap) -> String {
    let host = headers
        .get(header::HOST)
        .and_then(|h| h.to_str().ok())
        .filter(|h| {
            h.chars()
                .all(|c| c.is_ascii_alphanumeric() || ".-:[]".contains(c))
        })
        .unwrap_or("127.0.0.1");
    // Safari needs the scheme spelled out, and a proxy may add HTTPS.
    format!("http://{host}/lib/ https://{host}/lib/")
}

pub async fn page(headers: HeaderMap) -> Response {
    let lib = library(&headers);
    let policy = format!(
        "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob: data: {lib}; \
         connect-src {lib} data: blob:; style-src 'unsafe-inline' data: blob:; img-src data: blob:; \
         media-src data: blob:; font-src data: blob:; worker-src blob:; frame-src 'none'; \
         form-action 'none'; base-uri 'none'"
    );
    let mut r = Html(PAGE).into_response();
    if let Ok(v) = HeaderValue::from_str(&policy) {
        r.headers_mut().insert(header::CONTENT_SECURITY_POLICY, v);
    }
    r
}

/// Anyone may read these: a sandboxed page has no address of its own to allow.
pub fn libraries(dir: &Path) -> MethodRouter {
    let files = SetResponseHeader::overriding(
        ServeDir::new(dir).append_index_html_on_directories(false),
        header::ACCESS_CONTROL_ALLOW_ORIGIN,
        HeaderValue::from_static("*"),
    );
    get_service(SetResponseHeader::overriding(
        files,
        header::CACHE_CONTROL,
        HeaderValue::from_static("public, max-age=86400"),
    ))
}
