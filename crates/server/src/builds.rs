//! Turning the teacher's instructions into something that works.
//!
//! builder writes it -> plain checks -> AI check -> the child's app test-runs
//! it out of sight -> save point. Problems go back to the builder, up to three
//! tries. The server never runs a project itself.

use crate::{
    App,
    ai::{BuildJob, Meter},
    db::{self, Event},
    error::{Api, ApiError},
    teacher::{self, ask},
};
use std::{
    collections::HashMap,
    sync::{Mutex, PoisonError},
    time::Duration,
};

const BUILD_TIMEOUT: Duration = Duration::from_secs(600);
const CHECK_TIMEOUT: Duration = Duration::from_secs(90);
const TRIES: u32 = 3;
const MAX_FILE: usize = 300_000;

/// Code as it's being written, so the child can watch. Also marks which builds
/// are being worked on.
#[derive(Default)]
pub struct Drafts(Mutex<HashMap<i64, String>>);

impl Drafts {
    fn with<T>(&self, f: impl FnOnce(&mut HashMap<i64, String>) -> T) -> T {
        f(&mut self.0.lock().unwrap_or_else(PoisonError::into_inner))
    }
    pub fn text(&self, id: i64) -> Option<String> {
        self.with(|m| m.get(&id).cloned())
    }
}

// ---- reading the builder's reply ----

#[derive(Debug, PartialEq)]
pub struct Built {
    pub summary: String,
    pub idea: String,
    pub html: String,
}

/// What's between the first `<tag>` and the last `</tag>`.
fn section<'a>(text: &'a str, tag: &str) -> Option<&'a str> {
    let open = format!("<{tag}>");
    let start = text.find(&open)? + open.len();
    let end = text.rfind(&format!("</{tag}>"))?;
    (start <= end).then(|| &text[start..end])
}

/// Edits can start and end with a line break that isn't part of the text.
fn unwrap_line(s: &str) -> &str {
    let s = s.strip_prefix('\n').unwrap_or(s);
    s.strip_suffix('\n').unwrap_or(s)
}

/// Reads the builder's sections, or says what's wrong in words it can act on.
/// `current` is the file any edits apply to.
pub fn read_reply(text: &str, current: &str) -> Result<Built, String> {
    let app_at = text.find("<app>").unwrap_or(text.len());
    let edit_at = text.find("<edit>").unwrap_or(text.len());
    let head = &text[..app_at.min(edit_at)];
    let summary = section(head, "summary").unwrap_or_default().trim();
    let idea = section(head, "idea").unwrap_or_default();
    let html = if app_at < edit_at {
        section(text, "app")
            .ok_or("The file was cut off: there's no </app>.")?
            .trim()
            .to_string()
    } else if edit_at < text.len() {
        if current.is_empty() {
            return Err("There's no current file to edit. Send the whole file in <app>.".into());
        }
        let mut html = current.to_string();
        for part in text[edit_at..].split("<edit>").skip(1) {
            let whole = "Send the whole file in <app> instead.";
            let (Some(old), Some(new)) = (section(part, "old"), section(part, "new")) else {
                return Err(format!("An edit was cut off or badly formed. {whole}"));
            };
            let exact = |old: &str| html.matches(old).count() == 1;
            let (old, new) = if !old.is_empty() && exact(old) {
                (old, new)
            } else {
                (unwrap_line(old), unwrap_line(new))
            };
            if old.is_empty() || !exact(old) {
                let start: String = old.chars().take(80).collect();
                return Err(format!(
                    "An edit's <old> text must appear exactly once in the current file, and this one doesn't: {start:?}. {whole}"
                ));
            }
            html = html.replacen(old, new, 1);
        }
        html
    } else {
        return Err("The reply had no <app> and no <edit>.".into());
    };
    check_file(&html)?;
    if summary.is_empty() {
        return Err("The <summary> is missing.".into());
    }
    Ok(Built {
        summary: summary.into(),
        idea: idea.trim_matches('\n').into(),
        html,
    })
}

/// Checks that don't need to run the file.
fn check_file(html: &str) -> Result<(), String> {
    let lower = html.to_lowercase();
    if html.len() > MAX_FILE {
        return Err(format!(
            "The file is {} kB. Keep it under {} kB.",
            html.len() / 1000,
            MAX_FILE / 1000
        ));
    }
    if !lower.contains("<html") && !lower.contains("<body") && !lower.contains("<!doctype") {
        return Err("The file isn't a whole HTML page.".into());
    }
    for scheme in [
        "http://", "https://", "ws://", "wss://", "src=\"//", "src='//", "url(//",
    ] {
        for (at, _) in lower.match_indices(scheme) {
            let rest = &lower[at + scheme.len()..];
            // The names of SVG and other formats look like addresses, but
            // nothing is ever loaded from them.
            if !rest.starts_with("www.w3.org/") {
                let shown: String = lower[at..].chars().take(60).collect();
                return Err(format!(
                    "The file uses a web address, and nothing outside it can be reached: {shown}"
                ));
            }
        }
    }
    Ok(())
}

// ---- making it ----

/// Works on a build in the background. Safe to call twice.
pub fn start(app: &App, id: i64) {
    let app = app.clone();
    tokio::spawn(async move {
        loop {
            let free = app.drafts.with(|m| {
                let free = !m.contains_key(&id);
                if free {
                    m.insert(id, String::new());
                }
                free
            });
            if !free {
                return; // Whoever has it will look again.
            }
            let result = work(&app, id).await;
            app.drafts.with(|m| m.remove(&id));
            match result {
                Ok(kid) => {
                    app.changed(kid);
                    teacher::kick(&app, kid);
                }
                // Most likely the child was deleted meanwhile.
                Err(e) => return tracing::warn!("build {id} stopped: {}", e.1),
            }
            // A test run can fail before this got here.
            let again = app.db.tx(|c| Ok(db::build(c, id)?.status == "writing"));
            if !again.unwrap_or(false) {
                return;
            }
        }
    });
}

/// Tries until there's something to test-run, or it's out of tries.
async fn work(app: &App, id: i64) -> Api<i64> {
    loop {
        let (kid, build, job, base) = app.db.tx(|c| {
            let b = db::build(c, id)?;
            let (kid, course) = db::course(c, b.course_id)?;
            let failed = db::build_html(c, id)?;
            let html = match course.version {
                _ if !failed.is_empty() => failed,
                Some(v) if b.kind != "demo" => db::build_html(c, v)?,
                _ => String::new(),
            };
            let job = BuildJob {
                kind: b.kind.clone(),
                instructions: b.instructions.clone(),
                age: course.brief.age,
                title: course.title,
                html: html.clone(),
                errors: b.errors.clone(),
            };
            Ok((kid, b, job, html))
        })?;
        if build.status != "writing" {
            return Ok(kid);
        }
        app.drafts.with(|m| m.insert(id, String::new()));
        app.changed(kid);

        let m = Meter::default();
        let on_text = |t: &str| {
            app.drafts.with(|m| {
                if let Some(d) = m.get_mut(&id) {
                    d.push_str(t);
                }
            })
        };
        let written = ask(
            "builder",
            BUILD_TIMEOUT,
            app.model.build(&job, &on_text, &m),
        )
        .await;
        let made = match written.as_deref().map(|t| read_reply(t, &base)) {
            None => Err("The last try stopped before it was finished. Keep it simpler.".into()),
            Some(Err(e)) => Err(e),
            Some(Ok(b)) => {
                let check = app.model.check_build(&job, &b.html, &m);
                match ask("build checker", CHECK_TIMEOUT, check).await {
                    Some(v) if v.ok => Ok(b),
                    Some(v) => Err(v.reason),
                    None => Err("The check on the last try couldn't run.".into()),
                }
            }
        };
        app.db.tx(|c| {
            db::kid(c, kid)?;
            db::add_usage(c, kid, &m.take())
        })?;
        match made {
            Ok(b) => {
                app.db.tx(|c| {
                    let mut build = db::build(c, id)?;
                    build.summary = b.summary;
                    build.idea = b.idea;
                    build.status = "checking".into();
                    db::save_build(c, &build, Some(&b.html))
                })?;
                return Ok(kid);
            }
            Err(e) => {
                tracing::info!("build {id} needs another try: {e}");
                if !app.db.tx(|c| problem(c, id, vec![e]))? {
                    return Ok(kid);
                }
            }
        }
    }
}

/// Notes what went wrong. True if there's another try left.
fn problem(c: &rusqlite::Connection, id: i64, errors: Vec<String>) -> Api<bool> {
    let mut b = db::build(c, id)?;
    b.tries += 1;
    b.errors = errors;
    let again = b.tries < TRIES;
    b.status = if again { "writing" } else { "failed" }.into();
    db::save_build(c, &b, None)?;
    if !again && b.kind != "demo" {
        let (_, mut course) = db::course(c, b.course_id)?;
        course.build_failed();
        db::save_course(c, b.course_id, &course)?;
        db::add_turn(
            c,
            b.course_id,
            &Event::BuildFailed { build: id },
            "shown",
            "",
        )?;
    }
    Ok(again)
}

/// The child's app has test-run a build. No errors means it works.
pub fn checked(app: &App, kid: i64, id: i64, errors: Vec<String>) -> Api<()> {
    let errors: Vec<String> = errors
        .into_iter()
        .take(10)
        .map(|e| e.chars().take(500).collect())
        .collect();
    let again = app.db.tx(|c| {
        teacher::need_active(c, kid)?;
        let mut b = db::kids_build(c, kid, id)?;
        if b.status != "checking" {
            // Another of their devices got there first.
            return Ok(false);
        }
        if !errors.is_empty() {
            tracing::info!("build {id} failed its test run: {errors:?}");
            return problem(c, id, errors);
        }
        b.status = "ready".into();
        b.errors = vec![];
        db::save_build(c, &b, None)?;
        if b.kind != "demo" {
            let (_, mut course) = db::course(c, b.course_id)?;
            course.built(b.step, id);
            db::save_course(c, b.course_id, &course)?;
            db::add_turn(
                c,
                b.course_id,
                &Event::BuildReady { build: id },
                "shown",
                "",
            )?;
        }
        Ok(false)
    })?;
    if again {
        start(app, id);
    }
    app.changed(kid);
    teacher::kick(app, kid);
    Ok(())
}

/// Puts an earlier save point back on screen.
pub fn restore(app: &App, kid: i64, id: i64) -> Api<()> {
    app.db.tx(|c| {
        teacher::need_active(c, kid)?;
        let b = db::kids_build(c, kid, id)?;
        let (_, mut course) = db::course(c, b.course_id)?;
        if b.kind == "demo" || b.status != "ready" {
            return Err(ApiError::bad("That isn't a save point."));
        }
        if course.building.is_some() {
            return Err(ApiError::bad(
                "Something is being built right now. Wait until it's done.",
            ));
        }
        course.version = Some(id);
        db::save_course(c, b.course_id, &course)
    })?;
    app.changed(kid);
    Ok(())
}
