//! The page children's projects run in. The app opens it in a sandboxed frame
//! and sends it a project. It can reach nothing but our own library folder.

use axum::{
    http::{HeaderMap, HeaderValue, header},
    response::{Html, IntoResponse, Response},
    routing::{MethodRouter, get_service},
};
use std::{path::Path, time::UNIX_EPOCH};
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

/// The page, knowing which name stands for which library. `npm run build`
/// writes that list next to the libraries.
pub fn page(lib_dir: Option<&Path>) -> String {
    let mut names = lib_dir
        .and_then(|d| std::fs::read_to_string(d.join("imports.json")).ok())
        .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
        .unwrap_or_else(|| serde_json::json!({}));
    // Browsers keep a library for a day, so a changed one needs a new address.
    // Otherwise an old engine runs with a new app. Folders can't have this.
    if let (Some(dir), Some(names)) = (lib_dir, names.as_object_mut()) {
        for file in names.values_mut() {
            let Some(name) = file.as_str().filter(|f| !f.ends_with('/')) else {
                continue;
            };
            if let Ok(about) = std::fs::metadata(dir.join(name)) {
                let changed = about
                    .modified()
                    .ok()
                    .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                    .map_or(0, |t| t.as_millis());
                *file = format!("{name}?v={changed:x}-{:x}", about.len()).into();
            }
        }
    }
    PAGE.replace(
        "/*LIBRARIES*/ {}",
        &names.to_string().replace('<', "\\u003c"),
    )
}

pub fn serve(page: String, headers: &HeaderMap) -> Response {
    let lib = library(headers);
    let policy = format!(
        "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob: data: {lib}; \
         connect-src {lib} data: blob:; style-src 'unsafe-inline' data: blob:; img-src data: blob:; \
         media-src data: blob:; font-src data: blob:; worker-src blob:; frame-src 'none'; \
         form-action 'none'; base-uri 'none'"
    );
    let mut r = Html(page).into_response();
    if let Ok(v) = HeaderValue::from_str(&policy) {
        r.headers_mut().insert(header::CONTENT_SECURITY_POLICY, v);
    }
    let fresh = HeaderValue::from_static("no-cache");
    r.headers_mut().insert(header::CACHE_CONTROL, fresh);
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
