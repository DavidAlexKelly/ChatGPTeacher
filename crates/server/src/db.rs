//! Storage. One SQLite file, one connection, short transactions.

use crate::{
    ai::Role,
    error::{Api, ApiError},
};
use club_core::{Project, Settings, Stage};
use rusqlite::{Connection, OptionalExtension, Row, Transaction, params};
use serde::Serialize;
use std::{
    path::Path,
    sync::{Mutex, PoisonError},
    time::{SystemTime, UNIX_EPOCH},
};

const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS mentors(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, pass_hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS kids(
  id INTEGER PRIMARY KEY, nickname TEXT NOT NULL UNIQUE COLLATE NOCASE, code_hash TEXT NOT NULL,
  code_expires INTEGER NOT NULL, paused INTEGER NOT NULL DEFAULT 0, last_seen INTEGER);
CREATE TABLE IF NOT EXISTS sessions(
  token_hash TEXT PRIMARY KEY, mentor_id INTEGER REFERENCES mentors ON DELETE CASCADE,
  kid_id INTEGER REFERENCES kids ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS projects(
  id INTEGER PRIMARY KEY, kid_id INTEGER NOT NULL REFERENCES kids ON DELETE CASCADE,
  doc TEXT NOT NULL, updated INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS projects_kid ON projects(kid_id);
CREATE TABLE IF NOT EXISTS messages(
  id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects ON DELETE CASCADE,
  stage TEXT NOT NULL, role TEXT NOT NULL, kind TEXT NOT NULL, status TEXT NOT NULL,
  text TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS messages_project ON messages(project_id);
CREATE TABLE IF NOT EXISTS journal(
  id INTEGER PRIMARY KEY, kid_id INTEGER NOT NULL REFERENCES kids ON DELETE CASCADE,
  text TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS cards(
  id INTEGER PRIMARY KEY, kid_id INTEGER NOT NULL REFERENCES kids ON DELETE CASCADE,
  project_id INTEGER REFERENCES projects ON DELETE CASCADE, item_id INTEGER,
  question TEXT NOT NULL, answer TEXT NOT NULL, attempt TEXT, box INTEGER NOT NULL DEFAULT 0,
  due INTEGER NOT NULL, UNIQUE(project_id, item_id));
CREATE TABLE IF NOT EXISTS flags(
  id INTEGER PRIMARY KEY, kid_id INTEGER NOT NULL REFERENCES kids ON DELETE CASCADE,
  reason TEXT NOT NULL, excerpt TEXT NOT NULL, created INTEGER NOT NULL, resolved INTEGER);
CREATE TABLE IF NOT EXISTS log(
  id INTEGER PRIMARY KEY, kid_id INTEGER NOT NULL REFERENCES kids ON DELETE CASCADE,
  mentor TEXT NOT NULL, what TEXT NOT NULL, detail TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY CHECK(id=1), doc TEXT NOT NULL);
";

pub const DAY: i64 = 86_400;

pub fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

pub struct Db(Mutex<Connection>);

impl Db {
    pub fn open(path: &Path) -> rusqlite::Result<Self> {
        Self::init(Connection::open(path)?)
    }

    pub fn memory() -> rusqlite::Result<Self> {
        Self::init(Connection::open_in_memory()?)
    }

    fn init(c: Connection) -> rusqlite::Result<Self> {
        // secure_delete overwrites removed rows, so "delete" really deletes.
        c.execute_batch(
            "PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON; PRAGMA busy_timeout=5000;",
        )?;
        c.execute_batch(SCHEMA)?;
        Ok(Db(Mutex::new(c)))
    }

    /// Runs `f` in a transaction that is rolled back if it fails.
    pub fn tx<T>(&self, f: impl FnOnce(&Transaction) -> Api<T>) -> Api<T> {
        let mut c = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        let t = c.transaction()?;
        let out = f(&t)?;
        t.commit()?;
        Ok(out)
    }

    /// Empties the write-ahead log, which can still hold deleted rows.
    pub fn scrub(&self) -> Api<()> {
        let c = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        Ok(c.query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |_| Ok(()))?)
    }
}

// ---- kids ----

#[derive(Debug, Clone, Serialize)]
pub struct Kid {
    pub id: i64,
    pub nickname: String,
    pub paused: bool,
    pub code_expires: i64,
    pub last_seen: Option<i64>,
}

const KID: &str = "SELECT id, nickname, paused, code_expires, last_seen FROM kids";

fn kid_row(r: &Row) -> rusqlite::Result<Kid> {
    Ok(Kid {
        id: r.get(0)?,
        nickname: r.get(1)?,
        paused: r.get(2)?,
        code_expires: r.get(3)?,
        last_seen: r.get(4)?,
    })
}

pub fn kid(c: &Connection, id: i64) -> Api<Kid> {
    c.query_row(&format!("{KID} WHERE id=?1"), [id], kid_row)
        .optional()?
        .ok_or_else(|| ApiError::missing("kid"))
}

pub fn kids(c: &Connection) -> Api<Vec<Kid>> {
    let mut q = c.prepare(&format!("{KID} ORDER BY nickname"))?;
    Ok(q.query_map([], kid_row)?.collect::<Result<_, _>>()?)
}

pub fn pause(c: &Connection, kid_id: i64, paused: bool) -> Api<()> {
    c.execute(
        "UPDATE kids SET paused=?2 WHERE id=?1",
        params![kid_id, paused],
    )?;
    Ok(())
}

// ---- projects ----

pub fn latest_project(c: &Connection, kid_id: i64) -> Api<Option<(i64, Project)>> {
    let row: Option<(i64, String)> = c
        .query_row(
            "SELECT id, doc FROM projects WHERE kid_id=?1 ORDER BY id DESC LIMIT 1",
            [kid_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    row.map(|(id, doc)| Ok((id, serde_json::from_str(&doc)?)))
        .transpose()
}

pub fn need_project(c: &Connection, kid_id: i64) -> Api<(i64, Project)> {
    latest_project(c, kid_id)?.ok_or_else(|| ApiError::missing("project"))
}

pub fn projects(c: &Connection, kid_id: i64) -> Api<Vec<(i64, Project)>> {
    let mut q = c.prepare("SELECT id, doc FROM projects WHERE kid_id=?1 ORDER BY id")?;
    let rows: Vec<(i64, String)> = q
        .query_map([kid_id], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    rows.into_iter()
        .map(|(id, doc)| Ok((id, serde_json::from_str(&doc)?)))
        .collect()
}

pub fn add_project(c: &Connection, kid_id: i64, p: &Project) -> Api<i64> {
    c.execute(
        "INSERT INTO projects(kid_id, doc, updated) VALUES(?1,?2,?3)",
        params![kid_id, serde_json::to_string(p)?, now()],
    )?;
    Ok(c.last_insert_rowid())
}

pub fn save_project(c: &Connection, id: i64, p: &Project) -> Api<()> {
    c.execute(
        "UPDATE projects SET doc=?2, updated=?3 WHERE id=?1",
        params![id, serde_json::to_string(p)?, now()],
    )?;
    Ok(())
}

// ---- messages ----

#[derive(Debug, Clone, Serialize)]
pub struct Message {
    pub id: i64,
    pub stage: String,
    pub role: String,
    /// `chat` or `attempt`.
    pub kind: String,
    /// `shown`, `fallback` (pre-written), `blocked` or `flagged`.
    pub status: String,
    pub text: String,
    pub reason: String,
    pub created: i64,
}

impl Message {
    pub fn kid_can_see(&self) -> bool {
        matches!(self.status.as_str(), "shown" | "fallback")
    }
    pub fn from_ai(&self) -> bool {
        self.role == "coach" && self.status == "shown"
    }
}

pub struct NewMessage<'a> {
    pub stage: Stage,
    pub role: Role,
    pub kind: &'a str,
    pub status: &'a str,
    pub text: &'a str,
    pub reason: &'a str,
}

pub fn add_message(c: &Connection, project_id: i64, m: NewMessage) -> Api<i64> {
    let role = if m.role == Role::Kid { "kid" } else { "coach" };
    c.execute(
        "INSERT INTO messages(project_id, stage, role, kind, status, text, reason, created) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)",
        params![project_id, m.stage.name(), role, m.kind, m.status, m.text, m.reason, now()],
    )?;
    Ok(c.last_insert_rowid())
}

pub fn messages(c: &Connection, project_id: i64) -> Api<Vec<Message>> {
    let mut q = c.prepare(
        "SELECT id, stage, role, kind, status, text, reason, created FROM messages WHERE project_id=?1 ORDER BY id",
    )?;
    let rows = q.query_map([project_id], |r| {
        Ok(Message {
            id: r.get(0)?,
            stage: r.get(1)?,
            role: r.get(2)?,
            kind: r.get(3)?,
            status: r.get(4)?,
            text: r.get(5)?,
            reason: r.get(6)?,
            created: r.get(7)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn messages_today(c: &Connection, kid_id: i64) -> Api<i64> {
    Ok(c.query_row(
        "SELECT count(*) FROM messages m JOIN projects p ON p.id=m.project_id
         WHERE p.kid_id=?1 AND m.role='kid' AND m.created>?2",
        params![kid_id, now() - DAY],
        |r| r.get(0),
    )?)
}

// ---- journal, flags, log ----

#[derive(Debug, Serialize)]
pub struct Entry {
    pub id: i64,
    pub text: String,
    pub created: i64,
}

pub fn journal(c: &Connection, kid_id: i64) -> Api<Vec<Entry>> {
    let mut q =
        c.prepare("SELECT id, text, created FROM journal WHERE kid_id=?1 ORDER BY id DESC")?;
    let rows = q.query_map([kid_id], |r| {
        Ok(Entry {
            id: r.get(0)?,
            text: r.get(1)?,
            created: r.get(2)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

#[derive(Debug, Serialize)]
pub struct Flag {
    pub id: i64,
    pub reason: String,
    pub excerpt: String,
    pub created: i64,
    pub resolved: Option<i64>,
}

pub fn flags(c: &Connection, kid_id: i64) -> Api<Vec<Flag>> {
    let mut q = c.prepare(
        "SELECT id, reason, excerpt, created, resolved FROM flags WHERE kid_id=?1 ORDER BY id DESC",
    )?;
    let rows = q.query_map([kid_id], |r| {
        Ok(Flag {
            id: r.get(0)?,
            reason: r.get(1)?,
            excerpt: r.get(2)?,
            created: r.get(3)?,
            resolved: r.get(4)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Records a concern and pauses the kid until a mentor has talked to them.
pub fn raise_flag(c: &Connection, kid_id: i64, reason: &str, text: &str) -> Api<()> {
    let excerpt: String = text.chars().take(600).collect();
    c.execute(
        "INSERT INTO flags(kid_id, reason, excerpt, created) VALUES(?1,?2,?3,?4)",
        params![kid_id, reason, excerpt, now()],
    )?;
    pause(c, kid_id, true)
}

#[derive(Debug, Serialize)]
pub struct LogLine {
    pub mentor: String,
    pub what: String,
    pub detail: String,
    pub created: i64,
}

pub fn log(c: &Connection, kid_id: i64, mentor: &str, what: &str, detail: &str) -> Api<()> {
    c.execute(
        "INSERT INTO log(kid_id, mentor, what, detail, created) VALUES(?1,?2,?3,?4,?5)",
        params![kid_id, mentor, what, detail, now()],
    )?;
    Ok(())
}

pub fn log_lines(c: &Connection, kid_id: i64) -> Api<Vec<LogLine>> {
    let mut q = c.prepare(
        "SELECT mentor, what, detail, created FROM log WHERE kid_id=?1 ORDER BY id DESC",
    )?;
    let rows = q.query_map([kid_id], |r| {
        Ok(LogLine {
            mentor: r.get(0)?,
            what: r.get(1)?,
            detail: r.get(2)?,
            created: r.get(3)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

// ---- review cards ----

#[derive(Debug, Serialize)]
pub struct Card {
    pub id: i64,
    pub question: String,
}

pub fn due_cards(c: &Connection, kid_id: i64) -> Api<Vec<Card>> {
    let mut q = c.prepare(
        "SELECT id, question FROM cards WHERE kid_id=?1 AND due<=?2 ORDER BY due, id LIMIT 5",
    )?;
    let rows = q.query_map(params![kid_id, now()], |r| {
        Ok(Card {
            id: r.get(0)?,
            question: r.get(1)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Turns a marked quiz into review cards. Safe to call again.
pub fn add_cards(c: &Connection, kid_id: i64, project_id: i64, p: &Project) -> Api<()> {
    let Some(quiz) = p.quizzes.last().filter(|q| q.is_marked()) else {
        return Ok(());
    };
    for i in &quiz.items {
        c.execute(
            "INSERT OR IGNORE INTO cards(kid_id, project_id, item_id, question, answer, due) VALUES(?1,?2,?3,?4,?5,?6)",
            params![kid_id, project_id, i.id, i.question, i.key, now() + DAY],
        )?;
    }
    Ok(())
}

// ---- settings ----

pub fn settings(c: &Connection) -> Api<Settings> {
    let doc: Option<String> = c
        .query_row("SELECT doc FROM settings WHERE id=1", [], |r| r.get(0))
        .optional()?;
    Ok(doc
        .map(|d| serde_json::from_str(&d))
        .transpose()?
        .unwrap_or_default())
}

pub fn save_settings(c: &Connection, s: &Settings) -> Api<()> {
    c.execute(
        "INSERT OR REPLACE INTO settings(id, doc) VALUES(1, ?1)",
        [serde_json::to_string(s)?],
    )?;
    Ok(())
}
