//! Turning the teacher's instructions into something that works.
//!
//! builder writes it -> plain checks -> AI check -> the child's app test-runs
//! it out of sight -> save point. Problems go back to the builder, up to three
//! tries. The server never runs a project itself.
//!
//! The next reward is begun early, while the child is still learning, and goes
//! through the same steps out of sight. When they've earned it, only their
//! choices are left to add.

use crate::{
    App,
    ai::{BuildJob, Meter},
    db::{self, Event},
    error::{Api, ApiError},
    library,
    teacher::{self, ask},
};
use axum::http::StatusCode;
use club_core::{
    course::{Course, Step, StepState},
    tweak::{self, Tweak},
};
use std::{
    collections::HashMap,
    sync::{Mutex, PoisonError},
    time::Duration,
};

const BUILD_TIMEOUT: Duration = Duration::from_secs(600);
const CHECK_TIMEOUT: Duration = Duration::from_secs(90);
const PICK_TIMEOUT: Duration = Duration::from_secs(20);
const TRIES: u32 = 3;
/// Early builds for one step. A plan that keeps changing shouldn't keep paying.
const EARLY_TRIES: usize = 2;
const LOOK_AGAIN: Duration = Duration::from_millis(250);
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
    /// A system it had to write because no kit had it.
    pub gap: String,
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

/// `current` with every `<edit>` in `edits` made to it. `whole` says what to
/// send instead of edits that don't work.
pub fn edited(edits: &str, current: &str, whole: &str) -> Result<String, String> {
    let mut file = current.to_string();
    for part in edits.split("<edit>").skip(1) {
        let (Some(old), Some(new)) = (section(part, "old"), section(part, "new")) else {
            return Err(format!("An edit was cut off or badly formed. {whole}"));
        };
        let exact = |old: &str| file.matches(old).count() == 1;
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
        file = file.replacen(old, new, 1);
    }
    Ok(file)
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
        edited(
            &text[edit_at..],
            current,
            "Send the whole file in <app> instead.",
        )?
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
        gap: section(head, "wrote_myself")
            .unwrap_or_default()
            .trim()
            .into(),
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
    library::check(html)
}

// ---- beginning early ----

fn plan_of(s: &Step) -> String {
    format!("{}\n{}", s.piece, s.concept)
}

/// What an early build is made from: the plan and the form. The teacher's own
/// instructions, with the child's choices, come when it's finished.
fn early_instructions(course: &Course, step: &Step) -> String {
    let b = &course.brief;
    let there: Vec<&str> = course
        .steps
        .iter()
        .filter(|s| s.state == StepState::Built)
        .map(|s| s.piece.as_str())
        .collect();
    let later: Vec<&str> = course
        .steps
        .iter()
        .filter(|s| s.id != step.id && s.state != StepState::Built)
        .map(|s| s.piece.as_str())
        .collect();
    [
        (
            "Build this one small piece, and nothing else",
            step.piece.as_str(),
        ),
        ("Already in the game", &there.join("; ")),
        ("The idea its core lines must show", &step.concept),
        ("Why it needs that idea", &step.why),
        (
            "What the whole game will be one day, for its style only",
            b.idea.trim(),
        ),
        ("One day it must", b.must_do.trim()),
        ("One day it would be amazing if", b.amazing.trim()),
        ("The child enjoys", b.enjoys.trim()),
        ("Later pieces, so leave all of this out", &later.join("; ")),
    ]
    .iter()
    .filter(|(_, text)| !text.is_empty())
    .map(|(what, text)| format!("{what}: {text}"))
    .collect::<Vec<_>>()
    .join("\n")
}

fn drop_early(c: &rusqlite::Connection, mut b: db::Build) -> Api<()> {
    b.status = "dropped".into();
    db::save_build(c, &b, Some(""))?;
    if let Some(mut e) = db::early(c, b.id)? {
        e.base.clear();
        db::save_early(c, &e)?;
    }
    Ok(())
}

/// Begins the piece they're learning for, unless that's been done. Drops ones
/// that no longer fit. Gives the build to start.
pub fn begin_early(
    c: &rusqlite::Connection,
    kid: i64,
    course_id: i64,
    course: &Course,
) -> Api<Option<i64>> {
    if course.building.is_some() {
        return Ok(None);
    }
    let mut begun = 0;
    let mut have = false;
    for b in db::builds(c, course_id)? {
        if !b.is_early() {
            continue;
        }
        let Some(e) = db::early(c, b.id)? else {
            continue;
        };
        let plan = course.step(b.step).map(plan_of);
        let fits = e.version == course.version && plan.as_ref() == Some(&e.plan);
        if course.current == Some(b.step) {
            begun += 1;
            have |= fits;
        }
        if !fits && matches!(b.status.as_str(), "writing" | "checking" | "ready") {
            drop_early(c, b)?;
        }
    }
    let Some(step) = course.now().filter(|s| s.state == StepState::Learning) else {
        return Ok(None);
    };
    // Half the day's builds are kept for what they've earned.
    if have || begun >= EARLY_TRIES || db::builds_today(c, kid)? >= teacher::DAILY_BUILDS / 2 {
        return Ok(None);
    }
    let id = db::add_build(
        c,
        course_id,
        step.id,
        "early",
        &early_instructions(course, step),
    )?;
    let base = match course.version {
        Some(v) => db::tweaked_html(c, v)?,
        None => String::new(),
    };
    db::save_early(
        c,
        &db::Early {
            build: id,
            version: course.version,
            plan: plan_of(step),
            base,
            used_by: None,
            keep: vec![],
        },
    )?;
    Ok(Some(id))
}

/// Puts the child's changed lines into a file made from the project as it was.
/// Gives back the ones that don't have one clear place to go.
pub fn carry_over(file: &str, changes: Vec<(String, String)>) -> (String, Vec<(String, String)>) {
    let mut lines: Vec<String> = file.split('\n').map(str::to_string).collect();
    let mut left = vec![];
    // Places are found first, so one change can't be mistaken for another.
    let places: Vec<Option<usize>> = changes
        .iter()
        .map(|(before, _)| {
            let mut at = (0..lines.len()).filter(|i| lines[*i].trim() == before);
            at.next().filter(|_| at.next().is_none())
        })
        .collect();
    for ((before, now), place) in changes.into_iter().zip(places) {
        match place {
            Some(i) => lines[i] = lines[i].replacen(&before, &now, 1),
            None => left.push((before, now)),
        }
    }
    (lines.join("\n"), left)
}

enum HeadStart {
    /// There's nothing to wait for. It may have just been taken.
    Go,
    Wait(i64),
}

/// Gives a reward the early build of its step, if there's one that fits.
fn take_early(c: &rusqlite::Connection, id: i64) -> Api<HeadStart> {
    let mut reward = db::build(c, id)?;
    if reward.kind != "reward" || reward.tries > 0 || !db::build_html(c, id)?.is_empty() {
        return Ok(HeadStart::Go);
    }
    let (_, course) = db::course(c, reward.course_id)?;
    for mut b in db::builds(c, reward.course_id)?.into_iter().rev() {
        if !b.is_early() || b.step != reward.step {
            continue;
        }
        let Some(mut e) = db::early(c, b.id)?.filter(|e| e.version == course.version) else {
            continue;
        };
        match b.status.as_str() {
            "writing" => return Ok(HeadStart::Wait(b.id)),
            "checking" | "ready" => {}
            _ => continue,
        }
        let now = match course.version {
            Some(v) => db::tweaked_html(c, v)?,
            None => String::new(),
        };
        let changes = tweak::changed_lines(&e.base, &now);
        let (html, left) = carry_over(&db::build_html(c, b.id)?, changes.clone());
        reward.idea = carry_over(&b.idea, changes).0;
        db::save_build(c, &reward, Some(&html))?;
        b.status = "used".into();
        db::save_build(c, &b, Some(""))?;
        e.base.clear();
        e.used_by = Some(id);
        e.keep = left;
        db::save_early(c, &e)?;
        break;
    }
    Ok(HeadStart::Go)
}

/// Waits for an early build that's nearly there, showing it being written.
async fn head_start(app: &App, id: i64) -> Api<()> {
    let give_up = tokio::time::Instant::now() + BUILD_TIMEOUT;
    let mut waiting = 0;
    while let HeadStart::Wait(early) = app.db.tx(|c| take_early(c, id))? {
        if tokio::time::Instant::now() > give_up {
            return app.db.tx(|c| {
                let b = db::build(c, early)?;
                drop_early(c, b)
            });
        }
        if waiting != early {
            waiting = early;
            start(app, early); // In case nobody is working on it.
        }
        let text = app.drafts.text(early).unwrap_or_default();
        app.drafts.with(|m| m.insert(id, text));
        tokio::time::sleep(LOOK_AGAIN).await;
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
    let kid = app
        .db
        .tx(|c| Ok(db::course(c, db::build(c, id)?.course_id)?.0))?;
    app.changed(kid);
    head_start(app, id).await?;
    // Chosen once, and kept for every try.
    let mut picked: Option<Vec<String>> = None;
    loop {
        let (kid, build, mut job, base) = app.db.tx(|c| {
            let b = db::build(c, id)?;
            let (kid, course) = db::course(c, b.course_id)?;
            let failed = db::build_html(c, id)?;
            let html = match course.version {
                _ if !failed.is_empty() => failed,
                Some(v) if b.kind != "demo" => db::tweaked_html(c, v)?,
                _ => String::new(),
            };
            let begun = db::early_behind(c, id)?;
            let core = match course.version {
                _ if begun.is_some() => b.idea.clone(),
                Some(v) if b.kind != "demo" => db::build(c, v)?.idea,
                _ => String::new(),
            };
            let job = BuildJob {
                core,
                kind: b.kind.clone(),
                instructions: b.instructions.clone(),
                age: course.brief.age,
                title: course.title,
                html: html.clone(),
                errors: b.errors.clone(),
                begun: begun.is_some(),
                keep: begun.map(|e| e.keep).unwrap_or_default(),
                kits: vec![],
            };
            Ok((kid, b, job, html))
        })?;
        if build.status != "writing" {
            return Ok(kid);
        }
        app.drafts.with(|m| m.insert(id, String::new()));
        app.changed(kid);

        let m = Meter::default();
        let picked = match &mut picked {
            Some(p) => p,
            // Finishing touches change what's there already.
            none if job.begun => none.insert(vec![]),
            none => {
                let pick = app.model.pick_kits(&job, &m);
                let mut names = ask("kit picker", PICK_TIMEOUT, pick)
                    .await
                    .unwrap_or_default();
                names.truncate(library::MOST_PICKED);
                none.insert(names)
            }
        };
        // It also needs the guides for what the file uses now.
        let all = library::used_in(&job.html)
            .into_iter()
            .chain(picked.clone());
        job.kits = app.skills.library().known(all);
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
                    if build.status != "writing" {
                        return Ok(()); // Dropped meanwhile.
                    }
                    build.summary = b.summary;
                    build.idea = if b.idea.is_empty() { job.core } else { b.idea };
                    build.status = "checking".into();
                    let had = library::used_in(&base);
                    let mut new = library::used_in(&b.html);
                    new.retain(|k| !had.contains(k));
                    library::note(c, &new, &b.gap)?;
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
    if !matches!(b.status.as_str(), "writing" | "checking") {
        return Ok(false); // Dropped meanwhile.
    }
    b.tries += 1;
    b.errors = errors;
    let again = b.tries < TRIES;
    b.status = if again { "writing" } else { "failed" }.into();
    db::save_build(c, &b, None)?;
    if !again && b.is_piece() {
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
        if b.is_piece() {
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

/// Keeps the changes a child has made to their project. Always the whole list,
/// so an empty one puts everything back.
pub fn tweak(app: &App, kid: i64, id: i64, tweaks: Vec<Tweak>) -> Api<()> {
    app.db.tx(|c| {
        teacher::need_active(c, kid)?;
        let b = db::kids_build(c, kid, id)?;
        let (_, course) = db::course(c, b.course_id)?;
        if course.building.is_some() || course.version != Some(id) {
            return Err(ApiError::new(
                StatusCode::CONFLICT,
                "Your project is changing right now. Try again when it's ready.",
            ));
        }
        let html = tweak::apply(&db::build_html(c, id)?, &tweaks)?;
        check_file(&html).map_err(|_| ApiError::bad("Web addresses don't work in here."))?;
        db::save_tweaks(c, id, &tweaks)
    })?;
    app.changed(kid);
    Ok(())
}

/// Puts an earlier save point back on screen.
pub fn restore(app: &App, kid: i64, id: i64) -> Api<()> {
    app.db.tx(|c| {
        teacher::need_active(c, kid)?;
        let b = db::kids_build(c, kid, id)?;
        let (_, mut course) = db::course(c, b.course_id)?;
        if !b.is_piece() || b.status != "ready" {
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
