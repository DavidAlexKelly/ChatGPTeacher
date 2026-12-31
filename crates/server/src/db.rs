//! Storage. One SQLite file, one connection, short transactions.

use crate::{
    ai::Used,
    error::{Api, ApiError},
};
use club_core::{
    course::{Answer, Course, Lesson},
    tweak::{self, Tweak},
};
use rusqlite::{Connection, OptionalExtension, Row, Transaction, params};
use serde::{Deserialize, Serialize};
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
CREATE TABLE IF NOT EXISTS courses(
  id INTEGER PRIMARY KEY, kid_id INTEGER NOT NULL REFERENCES kids ON DELETE CASCADE,
  doc TEXT NOT NULL, opened INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS courses_kid ON courses(kid_id);
CREATE TABLE IF NOT EXISTS turns(
  id INTEGER PRIMARY KEY, course_id INTEGER NOT NULL REFERENCES courses ON DELETE CASCADE,
  who TEXT NOT NULL, doc TEXT NOT NULL, status TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '',
  created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS turns_course ON turns(course_id);
CREATE TABLE IF NOT EXISTS builds(
  id INTEGER PRIMARY KEY, course_id INTEGER NOT NULL REFERENCES courses ON DELETE CASCADE,
  step INTEGER NOT NULL, kind TEXT NOT NULL, instructions TEXT NOT NULL, html TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '', idea TEXT NOT NULL DEFAULT '', status TEXT NOT NULL,
  tries INTEGER NOT NULL DEFAULT 0, errors TEXT NOT NULL DEFAULT '[]', created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS builds_course ON builds(course_id);
CREATE TABLE IF NOT EXISTS tweaks(
  build_id INTEGER PRIMARY KEY REFERENCES builds ON DELETE CASCADE, changes TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS early(
  build_id INTEGER PRIMARY KEY REFERENCES builds ON DELETE CASCADE, version INTEGER, plan TEXT NOT NULL,
  base TEXT NOT NULL, used_by INTEGER, keep TEXT NOT NULL DEFAULT '[]');
CREATE TABLE IF NOT EXISTS makes(
  id INTEGER PRIMARY KEY, kid_id INTEGER NOT NULL REFERENCES kids ON DELETE CASCADE,
  doc TEXT NOT NULL, play TEXT NOT NULL DEFAULT '{}', rev INTEGER NOT NULL DEFAULT 0, opened INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS makes_kid ON makes(kid_id);
CREATE TABLE IF NOT EXISTS parts(
  id INTEGER PRIMARY KEY, make_id INTEGER NOT NULL REFERENCES makes ON DELETE CASCADE,
  wish TEXT NOT NULL, change TEXT NOT NULL DEFAULT '', made TEXT NOT NULL DEFAULT '', draft TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, errors TEXT NOT NULL DEFAULT '[]',
  version INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS parts_make ON parts(make_id);
CREATE TABLE IF NOT EXISTS make_saves(
  id INTEGER PRIMARY KEY, make_id INTEGER NOT NULL REFERENCES makes ON DELETE CASCADE,
  play TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS talk(
  id INTEGER PRIMARY KEY, make_id INTEGER NOT NULL REFERENCES makes ON DELETE CASCADE,
  who TEXT NOT NULL, doc TEXT NOT NULL, status TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS talk_make ON talk(make_id);
CREATE TABLE IF NOT EXISTS part_jobs(
  id INTEGER PRIMARY KEY, kid_id INTEGER NOT NULL REFERENCES kids ON DELETE CASCADE, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS notes(
  id INTEGER PRIMARY KEY, kid_id INTEGER REFERENCES kids ON DELETE CASCADE, mentor TEXT NOT NULL,
  text TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, used INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS usage(
  kid_id INTEGER NOT NULL REFERENCES kids ON DELETE CASCADE, day INTEGER NOT NULL, model TEXT NOT NULL,
  calls INTEGER NOT NULL, input INTEGER NOT NULL, cached INTEGER NOT NULL, output INTEGER NOT NULL,
  PRIMARY KEY(kid_id, day, model));
-- Which kits builds use, and which are missing. Not linked to a child.
CREATE TABLE IF NOT EXISTS library(
  day INTEGER NOT NULL, what TEXT NOT NULL, name TEXT NOT NULL, times INTEGER NOT NULL,
  PRIMARY KEY(day, what, name));
CREATE TABLE IF NOT EXISTS flags(
  id INTEGER PRIMARY KEY, kid_id INTEGER NOT NULL REFERENCES kids ON DELETE CASCADE,
  reason TEXT NOT NULL, excerpt TEXT NOT NULL, created INTEGER NOT NULL, resolved INTEGER);
CREATE TABLE IF NOT EXISTS log(
  id INTEGER PRIMARY KEY, kid_id INTEGER NOT NULL REFERENCES kids ON DELETE CASCADE,
  mentor TEXT NOT NULL, what TEXT NOT NULL, detail TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS asks(
  id INTEGER PRIMARY KEY, make_id INTEGER NOT NULL REFERENCES makes ON DELETE CASCADE,
  who TEXT NOT NULL, text TEXT NOT NULL, mend INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'waiting', tries INTEGER NOT NULL DEFAULT 0,
  draft TEXT NOT NULL DEFAULT 'null', errors TEXT NOT NULL DEFAULT '{}',
  say TEXT NOT NULL DEFAULT '', already TEXT NOT NULL DEFAULT '[]', created INTEGER NOT NULL);
-- Levels they described, and what came back.
CREATE TABLE IF NOT EXISTS levels(
  id INTEGER PRIMARY KEY, make_id INTEGER NOT NULL REFERENCES makes ON DELETE CASCADE,
  who TEXT NOT NULL, text TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'waiting',
  doc TEXT NOT NULL DEFAULT 'null', created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS levels_make ON levels(make_id);
CREATE TABLE IF NOT EXISTS tools(
  id INTEGER PRIMARY KEY, make_id INTEGER NOT NULL REFERENCES makes ON DELETE CASCADE,
  ask_id INTEGER NOT NULL, doc TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'ready',
  error TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL);
-- What children wrote in blocks before the AI made blocks. Nothing new goes in.
CREATE TABLE IF NOT EXISTS words(
  id INTEGER PRIMARY KEY, make_id INTEGER NOT NULL REFERENCES makes ON DELETE CASCADE,
  print TEXT NOT NULL, is_check INTEGER NOT NULL, text TEXT NOT NULL,
  doc TEXT NOT NULL DEFAULT 'null', status TEXT NOT NULL DEFAULT 'waiting',
  tries INTEGER NOT NULL DEFAULT 0, error TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL,
  UNIQUE(make_id, print));
";

/// Columns that tables made by an earlier version haven't got.
const ADDED: &[(&str, &str, &str)] = &[
    // Whether `change` is about looks, how it was before one, and which version
    // the newest look came with.
    ("parts", "look", "INTEGER NOT NULL DEFAULT 0"),
    ("parts", "before", "TEXT NOT NULL DEFAULT ''"),
    ("parts", "styled", "INTEGER NOT NULL DEFAULT 0"),
];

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
        for (table, column, kind) in ADDED {
            let there = c
                .prepare("SELECT 1 FROM pragma_table_info(?1) WHERE name=?2")?
                .exists([table, column])?;
            if !there {
                c.execute_batch(&format!("ALTER TABLE {table} ADD COLUMN {column} {kind}"))?;
            }
        }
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

// ---- courses ----

fn course_row(r: &Row) -> rusqlite::Result<(i64, String)> {
    Ok((r.get(0)?, r.get(1)?))
}

/// The project the child has open: the one opened last.
pub fn open_course(c: &Connection, kid_id: i64) -> Api<Option<(i64, Course)>> {
    c.query_row(
        "SELECT id, doc FROM courses WHERE kid_id=?1 ORDER BY opened DESC, id DESC LIMIT 1",
        [kid_id],
        course_row,
    )
    .optional()?
    .map(|(id, doc)| Ok((id, serde_json::from_str(&doc)?)))
    .transpose()
}

pub fn need_course(c: &Connection, kid_id: i64) -> Api<(i64, Course)> {
    open_course(c, kid_id)?.ok_or_else(|| ApiError::missing("project"))
}

/// Newest opened first.
pub fn courses(c: &Connection, kid_id: i64) -> Api<Vec<(i64, Course)>> {
    let mut q =
        c.prepare("SELECT id, doc FROM courses WHERE kid_id=?1 ORDER BY opened DESC, id DESC")?;
    let rows: Vec<_> = q
        .query_map([kid_id], course_row)?
        .collect::<Result<_, _>>()?;
    rows.into_iter()
        .map(|(id, doc)| Ok((id, serde_json::from_str(&doc)?)))
        .collect()
}

pub fn course(c: &Connection, id: i64) -> Api<(i64, Course)> {
    let (kid, doc): (i64, String) = c
        .query_row("SELECT kid_id, doc FROM courses WHERE id=?1", [id], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })
        .optional()?
        .ok_or_else(|| ApiError::missing("project"))?;
    Ok((kid, serde_json::from_str(&doc)?))
}

pub fn add_course(c: &Connection, kid_id: i64, course: &Course) -> Api<i64> {
    c.execute(
        "INSERT INTO courses(kid_id, doc, opened) VALUES(?1,?2,0)",
        params![kid_id, serde_json::to_string(course)?],
    )?;
    let id = c.last_insert_rowid();
    touch_course(c, kid_id, id)?;
    Ok(id)
}

pub fn save_course(c: &Connection, id: i64, course: &Course) -> Api<()> {
    c.execute(
        "UPDATE courses SET doc=?2 WHERE id=?1",
        params![id, serde_json::to_string(course)?],
    )?;
    Ok(())
}

/// Later than everything this child has opened, in lessons or in Maker.
pub fn next_opened(c: &Connection, kid_id: i64) -> Api<i64> {
    Ok(c.query_row(
        "SELECT max(?2, 1+coalesce((SELECT max(opened) FROM courses WHERE kid_id=?1),0),
                        1+coalesce((SELECT max(opened) FROM makes WHERE kid_id=?1),0))",
        params![kid_id, now()],
        |r| r.get(0),
    )?)
}

/// Makes this the open one, even when two are opened in the same second.
pub fn touch_course(c: &Connection, kid_id: i64, id: i64) -> Api<()> {
    let n = c.execute(
        "UPDATE courses SET opened=?3 WHERE id=?2 AND kid_id=?1",
        params![kid_id, id, next_opened(c, kid_id)?],
    )?;
    if n == 0 {
        return Err(ApiError::missing("project"));
    }
    Ok(())
}

// ---- turns ----

/// One thing that happened in a lesson.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Event {
    // From the app.
    Started,
    BuildReady {
        build: i64,
    },
    BuildFailed {
        build: i64,
    },
    // From the child.
    Said {
        text: String,
    },
    Answered {
        /// The teacher's turn that asked.
        turn: i64,
        asked: String,
        given: Vec<String>,
        correct: Option<bool>,
        /// A choice that was theirs to make.
        decision: bool,
    },
    // From the teacher.
    Lesson {
        lesson: Box<Lesson>,
        /// The last turn the teacher had seen when it wrote this.
        seen: i64,
        answer: Option<Answer>,
        demo: Option<i64>,
        build: Option<i64>,
    },
    /// Pre-written, because no checked reply was available.
    Fallback {
        text: String,
        seen: i64,
    },
}

impl Event {
    pub fn who(&self) -> &'static str {
        match self {
            Event::Started | Event::BuildReady { .. } | Event::BuildFailed { .. } => "app",
            Event::Said { .. } | Event::Answered { .. } => "child",
            Event::Lesson { .. } | Event::Fallback { .. } => "teacher",
        }
    }
    pub fn seen(&self) -> Option<i64> {
        match self {
            Event::Lesson { seen, .. } | Event::Fallback { seen, .. } => Some(*seen),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct Turn {
    pub id: i64,
    pub event: Event,
    /// `shown`, `fallback` (pre-written), `retried` (a pre-written one the
    /// child asked to replace), `blocked` or `flagged`.
    pub status: String,
    pub reason: String,
    pub created: i64,
}

impl Turn {
    pub fn kid_can_see(&self) -> bool {
        matches!(self.status.as_str(), "shown" | "fallback")
    }
}

pub fn add_turn(
    c: &Connection,
    course_id: i64,
    event: &Event,
    status: &str,
    reason: &str,
) -> Api<i64> {
    c.execute(
        "INSERT INTO turns(course_id, who, doc, status, reason, created) VALUES(?1,?2,?3,?4,?5,?6)",
        params![
            course_id,
            event.who(),
            serde_json::to_string(event)?,
            status,
            reason,
            now()
        ],
    )?;
    Ok(c.last_insert_rowid())
}

pub fn save_turn(c: &Connection, id: i64, event: &Event) -> Api<()> {
    c.execute(
        "UPDATE turns SET doc=?2 WHERE id=?1",
        params![id, serde_json::to_string(event)?],
    )?;
    Ok(())
}

pub fn turn_status(c: &Connection, id: i64, status: &str, reason: &str) -> Api<()> {
    c.execute(
        "UPDATE turns SET status=?2, reason=?3 WHERE id=?1",
        params![id, status, reason],
    )?;
    Ok(())
}

pub fn turns(c: &Connection, course_id: i64) -> Api<Vec<Turn>> {
    let mut q = c.prepare(
        "SELECT id, doc, status, reason, created FROM turns WHERE course_id=?1 ORDER BY id",
    )?;
    let rows: Vec<(i64, String, String, String, i64)> = q
        .query_map([course_id], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
        })?
        .collect::<Result<_, _>>()?;
    rows.into_iter()
        .map(|(id, doc, status, reason, created)| {
            Ok(Turn {
                id,
                event: serde_json::from_str(&doc)?,
                status,
                reason,
                created,
            })
        })
        .collect()
}

/// Everything that asked the teacher for a reply in the last day.
pub fn turns_today(c: &Connection, kid_id: i64) -> Api<i64> {
    Ok(c.query_row(
        "SELECT (SELECT count(*) FROM turns t JOIN courses p ON p.id=t.course_id
         WHERE p.kid_id=?1 AND (t.who='child' OR t.status='retried' OR t.doc LIKE '{\"type\":\"started\"%')
           AND t.created>?2)
         + (SELECT count(*) FROM talk t JOIN makes k ON k.id=t.make_id
         WHERE k.kid_id=?1 AND t.who='child' AND t.created>?2)",
        params![kid_id, now() - DAY],
        |r| r.get(0),
    )?)
}

// ---- builds ----

#[derive(Debug, Clone, Serialize)]
pub struct Build {
    pub id: i64,
    pub course_id: i64,
    pub step: u32,
    /// `demo`, `reward`, `change`, or `early`: a reward begun while they learn.
    pub kind: String,
    pub instructions: String,
    pub summary: String,
    pub idea: String,
    /// `writing`, `checking`, `ready` or `failed`. An early one also ends up
    /// `used` or `dropped`.
    pub status: String,
    pub tries: u32,
    pub errors: Vec<String>,
    pub created: i64,
}

impl Build {
    /// True for what the child gets as part of their project.
    pub fn is_piece(&self) -> bool {
        matches!(self.kind.as_str(), "reward" | "change")
    }
    pub fn is_early(&self) -> bool {
        self.kind == "early"
    }
}

const BUILD: &str = "SELECT id, course_id, step, kind, instructions, summary, idea, status, tries, errors, created FROM builds";

fn build_row(r: &Row) -> rusqlite::Result<Build> {
    let errors: String = r.get(9)?;
    Ok(Build {
        id: r.get(0)?,
        course_id: r.get(1)?,
        step: r.get(2)?,
        kind: r.get(3)?,
        instructions: r.get(4)?,
        summary: r.get(5)?,
        idea: r.get(6)?,
        status: r.get(7)?,
        tries: r.get(8)?,
        errors: serde_json::from_str(&errors).unwrap_or_default(),
        created: r.get(10)?,
    })
}

pub fn add_build(
    c: &Connection,
    course_id: i64,
    step: u32,
    kind: &str,
    instructions: &str,
) -> Api<i64> {
    c.execute(
        "INSERT INTO builds(course_id, step, kind, instructions, status, created) VALUES(?1,?2,?3,?4,'writing',?5)",
        params![course_id, step, kind, instructions, now()],
    )?;
    Ok(c.last_insert_rowid())
}

pub fn build(c: &Connection, id: i64) -> Api<Build> {
    c.query_row(&format!("{BUILD} WHERE id=?1"), [id], build_row)
        .optional()?
        .ok_or_else(|| ApiError::missing("build"))
}

/// A build, but only if it belongs to this child.
pub fn kids_build(c: &Connection, kid_id: i64, id: i64) -> Api<Build> {
    let b = build(c, id)?;
    if course(c, b.course_id)?.0 != kid_id {
        return Err(ApiError::missing("build"));
    }
    Ok(b)
}

pub fn builds(c: &Connection, course_id: i64) -> Api<Vec<Build>> {
    let mut q = c.prepare(&format!("{BUILD} WHERE course_id=?1 ORDER BY id"))?;
    Ok(q.query_map([course_id], build_row)?
        .collect::<Result<_, _>>()?)
}

pub fn build_html(c: &Connection, id: i64) -> Api<String> {
    Ok(c.query_row("SELECT html FROM builds WHERE id=?1", [id], |r| r.get(0))?)
}

pub fn save_build(c: &Connection, b: &Build, html: Option<&str>) -> Api<()> {
    c.execute(
        "UPDATE builds SET summary=?2, idea=?3, status=?4, tries=?5, errors=?6, html=coalesce(?7, html) WHERE id=?1",
        params![b.id, b.summary, b.idea, b.status, b.tries, serde_json::to_string(&b.errors)?, html],
    )?;
    Ok(())
}

/// What the child has changed in a build themselves.
pub fn tweaks(c: &Connection, build: i64) -> Api<Vec<Tweak>> {
    let doc: Option<String> = c
        .query_row(
            "SELECT changes FROM tweaks WHERE build_id=?1",
            [build],
            |r| r.get(0),
        )
        .optional()?;
    Ok(match doc {
        Some(d) => serde_json::from_str(&d)?,
        None => vec![],
    })
}

pub fn save_tweaks(c: &Connection, build: i64, tweaks: &[Tweak]) -> Api<()> {
    c.execute(
        "INSERT OR REPLACE INTO tweaks(build_id, changes) VALUES(?1,?2)",
        params![build, serde_json::to_string(tweaks)?],
    )?;
    Ok(())
}

/// A build with the child's own changes in it.
pub fn tweaked_html(c: &Connection, build: i64) -> Api<String> {
    Ok(tweak::apply(&build_html(c, build)?, &tweaks(c, build)?)?)
}

/// What an early build was started from, to tell whether it still fits.
#[derive(Debug, Clone)]
pub struct Early {
    pub build: i64,
    /// The save point it adds to.
    pub version: Option<i64>,
    /// The piece and the idea as they were planned.
    pub plan: String,
    /// The project as it was, with the child's own changes.
    pub base: String,
    /// The reward it became.
    pub used_by: Option<i64>,
    /// Changes the child made meanwhile that the builder has to put in.
    pub keep: Vec<(String, String)>,
}

fn early_where(c: &Connection, column: &str, id: i64) -> Api<Option<Early>> {
    let row = c
        .query_row(
            &format!(
                "SELECT build_id, version, plan, base, used_by, keep FROM early WHERE {column}=?1"
            ),
            [id],
            |r| {
                let keep: String = r.get(5)?;
                Ok(Early {
                    build: r.get(0)?,
                    version: r.get(1)?,
                    plan: r.get(2)?,
                    base: r.get(3)?,
                    used_by: r.get(4)?,
                    keep: serde_json::from_str(&keep).unwrap_or_default(),
                })
            },
        )
        .optional()?;
    Ok(row)
}

pub fn early(c: &Connection, build: i64) -> Api<Option<Early>> {
    early_where(c, "build_id", build)
}

/// The early build that this reward was made from.
pub fn early_behind(c: &Connection, reward: i64) -> Api<Option<Early>> {
    early_where(c, "used_by", reward)
}

pub fn save_early(c: &Connection, e: &Early) -> Api<()> {
    c.execute(
        "INSERT OR REPLACE INTO early(build_id, version, plan, base, used_by, keep) VALUES(?1,?2,?3,?4,?5,?6)",
        params![e.build, e.version, e.plan, e.base, e.used_by, serde_json::to_string(&e.keep)?],
    )?;
    Ok(())
}

pub fn builds_today(c: &Connection, kid_id: i64) -> Api<i64> {
    Ok(c.query_row(
        "SELECT count(*) FROM builds b JOIN courses p ON p.id=b.course_id WHERE p.kid_id=?1 AND b.created>?2",
        params![kid_id, now() - DAY],
        |r| r.get(0),
    )?)
}

pub fn unfinished_builds(c: &Connection) -> Api<Vec<i64>> {
    let mut q = c.prepare("SELECT id FROM builds WHERE status='writing'")?;
    Ok(q.query_map([], |r| r.get(0))?.collect::<Result<_, _>>()?)
}

// ---- mentor's notes to the teacher ----

#[derive(Debug, Clone, Serialize)]
pub struct Note {
    pub id: i64,
    /// `None` means everyone.
    pub kid_id: Option<i64>,
    pub mentor: String,
    pub text: String,
    pub active: bool,
    pub used: i64,
    pub created: i64,
}

/// Notes for this child, including the ones for everyone. `None` lists only
/// the ones for everyone.
pub fn notes(c: &Connection, kid_id: Option<i64>) -> Api<Vec<Note>> {
    let mut q = c.prepare(
        "SELECT id, kid_id, mentor, text, active, used, created FROM notes
         WHERE kid_id IS NULL OR kid_id=?1 ORDER BY id DESC",
    )?;
    let rows = q.query_map([kid_id], |r| {
        Ok(Note {
            id: r.get(0)?,
            kid_id: r.get(1)?,
            mentor: r.get(2)?,
            text: r.get(3)?,
            active: r.get(4)?,
            used: r.get(5)?,
            created: r.get(6)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn add_note(c: &Connection, kid_id: Option<i64>, mentor: &str, text: &str) -> Api<i64> {
    c.execute(
        "INSERT INTO notes(kid_id, mentor, text, created) VALUES(?1,?2,?3,?4)",
        params![kid_id, mentor, text, now()],
    )?;
    Ok(c.last_insert_rowid())
}

// ---- usage ----

pub fn add_usage(c: &Connection, kid_id: i64, used: &[Used]) -> Api<()> {
    for u in used {
        c.execute(
            "INSERT INTO usage(kid_id, day, model, calls, input, cached, output) VALUES(?1,?2,?3,1,?4,?5,?6)
             ON CONFLICT DO UPDATE SET calls=calls+1, input=input+?4, cached=cached+?5, output=output+?6",
            params![kid_id, now() / DAY, u.model, u.input, u.cached, u.output],
        )?;
    }
    Ok(())
}

#[derive(Debug, Serialize)]
pub struct Usage {
    /// Unix time the day started.
    pub day: i64,
    pub model: String,
    pub calls: i64,
    pub input: i64,
    pub cached: i64,
    pub output: i64,
}

pub fn usage(c: &Connection, kid_id: i64) -> Api<Vec<Usage>> {
    let mut q = c.prepare(
        "SELECT day, model, calls, input, cached, output FROM usage WHERE kid_id=?1 ORDER BY day DESC, model",
    )?;
    let rows = q.query_map([kid_id], |r| {
        Ok(Usage {
            day: r.get::<_, i64>(0)? * DAY,
            model: r.get(1)?,
            calls: r.get(2)?,
            input: r.get(3)?,
            cached: r.get(4)?,
            output: r.get(5)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

// ---- flags, log ----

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
