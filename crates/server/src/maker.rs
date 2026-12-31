//! Maker: the AI makes the parts, and the child makes the game.
//!
//! idea -> AI suggests parts -> child picks -> each part is written, checked
//! and test-run by itself, and so are a few blocks to start with -> the child
//! joins them up. When they want something more they describe it, and get the
//! small blocks it could be made from, never the finished thing. The helper
//! gives hints, and orders new parts and blocks.
//!
//! Everything waiting for the AI is a row in the database, so nothing is lost
//! when the server stops. `kick` looks for such rows and works on them.

use crate::{
    App,
    ai::{BlocksJob, HelpJob, KitJob, LevelJob, Meter, PartJob, Wanted},
    auth::KidId,
    db,
    error::{Api, ApiError},
    kits,
    teacher::{ask, check_length, need_active, need_turns_left, screen},
};
use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, Path, State},
    http::StatusCode,
    routing::{get, post},
};
use club_core::{
    course::Experience,
    level::{Owned, Plan},
    maker::{self, About, Kit, KitPart, Known, Made, New, Order, Play, Spot, View},
    tools::{Around, FEATURE_TOOLS, MAX_TOOLS, Memo, START_TOOLS, Tool, Toolkit},
};
use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, HashSet},
    sync::{Mutex, PoisonError},
    time::Duration,
};

const KIT_TIMEOUT: Duration = Duration::from_secs(120);
const PART_TIMEOUT: Duration = Duration::from_secs(420);
const HELP_TIMEOUT: Duration = Duration::from_secs(90);
const CHECK_TIMEOUT: Duration = Duration::from_secs(60);
const TRIES: u32 = 3;
const BLOCKS_TIMEOUT: Duration = Duration::from_secs(150);
/// For a small model that saves a large one some work.
const GLANCE_TIMEOUT: Duration = Duration::from_secs(30);
const LEVEL_TIMEOUT: Duration = Duration::from_secs(240);
const DAILY_PARTS: i64 = 40;
const DAILY_LEVELS: i64 = 30;
const DAILY_FEATURES: i64 = 40;
const KEEP_SAVES: i64 = 20;
const TALK_SENT: usize = 12;

pub fn routes() -> Router<App> {
    Router::new()
        .route("/start", post(start))
        .route("/ready", post(ready))
        .route("/think", post(think_again))
        .route("/choose", post(choose))
        .route("/open/{id}", post(open))
        .route("/play/{id}", get(play))
        .route("/save", post(save))
        .route("/blocks", post(more_blocks))
        .route("/tried", post(tried))
        .route("/broken", post(broken))
        .route("/forget/{id}", post(forget))
        .route("/part/{id}", get(part))
        .route("/checked/{id}", post(checked))
        .route("/again/{id}", post(again))
        .route("/change/{id}", post(change))
        .route("/undo/{id}", post(undo))
        .route("/level", post(new_level))
        .route("/remove/{id}", post(remove))
        .route("/say", post(say))
        .route("/keep", post(keep))
        .route("/restore/{id}", post(restore))
        // A big game is a lot of blocks.
        .layer(DefaultBodyLimit::max(1024 * 1024))
}

// ---- what's stored ----

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Stage {
    /// The AI is thinking about which parts it needs.
    Thinking,
    /// That didn't work.
    Stuck,
    /// The child is choosing.
    Choosing,
    Making,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Make {
    pub idea: String,
    pub age: u8,
    pub experience: Experience,
    pub stage: Stage,
    pub kit: Option<Kit>,
}

impl Make {
    fn check(&self) -> Api<()> {
        if !(6..=19).contains(&self.age) {
            return Err(ApiError::bad("Pick an age from 6 to 19."));
        }
        if club_core::text::word_count(&self.idea) < 2 {
            return Err(ApiError::bad("Say a bit more about the game you want."));
        }
        if self.idea.chars().count() > 1000 {
            return Err(ApiError::bad(
                "That's very long. Keep the most important parts.",
            ));
        }
        Ok(())
    }
    pub fn title(&self) -> &str {
        self.kit.as_ref().map_or(&self.idea, |k| &k.title)
    }
    fn experience(&self) -> &'static str {
        match self.experience {
            Experience::None => "never",
            Experience::Little => "a little",
            Experience::Lots => "a lot",
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct Part {
    pub id: i64,
    pub make: i64,
    pub wish: KitPart,
    /// A new move or look on its way. Empty while the part itself is being made.
    pub change: String,
    /// `change` is about how it looks or what counts as touching it.
    pub look: bool,
    /// How it was before its newest look, so that it can be put back.
    #[serde(skip)]
    pub before: String,
    /// The version that brought its newest look. Colours the child picked for
    /// an earlier one don't count any more.
    pub styled: i64,
    /// What the child has now, and what's being tested. In the AI's format.
    #[serde(skip)]
    pub made: String,
    #[serde(skip)]
    pub draft: String,
    /// `writing`, `checking`, `ready` or `failed`.
    pub status: String,
    pub tries: u32,
    pub errors: Vec<String>,
    /// Goes up when there's new code.
    pub version: i64,
}

impl Part {
    pub fn key(&self) -> String {
        format!("p{}", self.id)
    }
    pub fn about(&self) -> Option<About> {
        maker::read_part(&self.made).ok().map(|p| p.0)
    }
}

const PART: &str = "SELECT id, make_id, wish, change, made, draft, status, tries, errors, version, look, before, styled FROM parts";

fn part_row(r: &Row) -> rusqlite::Result<(Part, String)> {
    let errors: String = r.get(8)?;
    Ok((
        Part {
            id: r.get(0)?,
            make: r.get(1)?,
            wish: KitPart {
                name: String::new(),
                icon: String::new(),
                looks: String::new(),
                does: String::new(),
                places: vec![],
            },
            change: r.get(3)?,
            made: r.get(4)?,
            draft: r.get(5)?,
            status: r.get(6)?,
            tries: r.get(7)?,
            errors: serde_json::from_str(&errors).unwrap_or_default(),
            version: r.get(9)?,
            look: r.get(10)?,
            before: r.get(11)?,
            styled: r.get(12)?,
        },
        r.get(2)?,
    ))
}
fn with_wish((mut p, wish): (Part, String)) -> Api<Part> {
    p.wish = serde_json::from_str(&wish)?;
    Ok(p)
}

fn get_part(c: &Connection, id: i64) -> Api<Part> {
    c.query_row(&format!("{PART} WHERE id=?1"), [id], part_row)
        .optional()?
        .map(with_wish)
        .ok_or_else(|| ApiError::missing("part"))?
}

pub fn parts(c: &Connection, make: i64) -> Api<Vec<Part>> {
    let mut q = c.prepare(&format!("{PART} WHERE make_id=?1 ORDER BY id"))?;
    let rows: Vec<_> = q.query_map([make], part_row)?.collect::<Result<_, _>>()?;
    rows.into_iter().map(with_wish).collect()
}

fn save_part(c: &Connection, p: &Part) -> Api<()> {
    c.execute(
        "UPDATE parts SET wish=?2, change=?3, made=?4, draft=?5, status=?6, tries=?7, errors=?8, version=?9, look=?10, before=?11, styled=?12 WHERE id=?1",
        params![p.id, serde_json::to_string(&p.wish)?, p.change, p.made, p.draft, p.status, p.tries, serde_json::to_string(&p.errors)?, p.version, p.look, p.before, p.styled],
    )?;
    Ok(())
}

/// Puts a part on the list. With `made` it's finished already.
fn add_part(c: &Connection, kid: i64, make: i64, wish: &KitPart, made: &str) -> Api<i64> {
    let status = if made.is_empty() { "writing" } else { "ready" };
    if made.is_empty() {
        count_job(c, kid)?;
    }
    c.execute(
        "INSERT INTO parts(make_id, wish, made, status, version, created) VALUES(?1,?2,?3,?4,?5,?6)",
        params![make, serde_json::to_string(wish)?, made, status, i64::from(!made.is_empty()), db::now()],
    )?;
    Ok(c.last_insert_rowid())
}

fn jobs_today(c: &Connection, kid: i64) -> Api<i64> {
    Ok(c.query_row(
        "SELECT count(*) FROM part_jobs WHERE kid_id=?1 AND created>?2",
        params![kid, db::now() - db::DAY],
        |r| r.get(0),
    )?)
}
fn count_job(c: &Connection, kid: i64) -> Api<()> {
    if jobs_today(c, kid)? >= DAILY_PARTS {
        return Err(ApiError::new(
            StatusCode::TOO_MANY_REQUESTS,
            "That's a lot of new parts for one day! See what you can make with these, and ask for more tomorrow.",
        ));
    }
    c.execute(
        "INSERT INTO part_jobs(kid_id, created) VALUES(?1,?2)",
        params![kid, db::now()],
    )?;
    Ok(())
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Said {
    pub text: String,
    #[serde(default)]
    pub example: Vec<String>,
    /// What the helper ordered: a new part's name, or the part getting a block.
    #[serde(default)]
    pub made: String,
    /// How the game was when a child asked, to count asks without a change.
    #[serde(default)]
    pub rev: i64,
    /// What happened when they last played, in words.
    #[serde(default)]
    pub seen: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct Talk {
    pub id: i64,
    /// `child`, `helper` or `app`.
    pub who: String,
    pub said: Said,
    /// `waiting` for a reply, `shown`, `flagged` or `blocked`.
    pub status: String,
    pub reason: String,
    pub created: i64,
}

pub fn talk(c: &Connection, make: i64) -> Api<Vec<Talk>> {
    let mut q = c.prepare(
        "SELECT id, who, doc, status, reason, created FROM talk WHERE make_id=?1 ORDER BY id",
    )?;
    let rows: Vec<(Talk, String)> = q
        .query_map([make], |r| {
            Ok((
                Talk {
                    id: r.get(0)?,
                    who: r.get(1)?,
                    said: Said::default(),
                    status: r.get(3)?,
                    reason: r.get(4)?,
                    created: r.get(5)?,
                },
                r.get(2)?,
            ))
        })?
        .collect::<Result<_, _>>()?;
    rows.into_iter()
        .map(|(mut t, doc)| {
            t.said = serde_json::from_str(&doc)?;
            Ok(t)
        })
        .collect()
}

fn add_talk(
    c: &Connection,
    make: i64,
    who: &str,
    said: &Said,
    status: &str,
    reason: &str,
) -> Api<()> {
    c.execute(
        "INSERT INTO talk(make_id, who, doc, status, reason, created) VALUES(?1,?2,?3,?4,?5,?6)",
        params![
            make,
            who,
            serde_json::to_string(said)?,
            status,
            reason,
            db::now()
        ],
    )?;
    Ok(())
}

fn make_of(c: &Connection, id: i64) -> Api<(i64, Make)> {
    let (kid, doc): (i64, String) = c
        .query_row("SELECT kid_id, doc FROM makes WHERE id=?1", [id], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })
        .optional()?
        .ok_or_else(|| ApiError::missing("game"))?;
    Ok((kid, serde_json::from_str(&doc)?))
}
fn kids_make(c: &Connection, kid: i64, id: i64) -> Api<Make> {
    match make_of(c, id)? {
        (k, m) if k == kid => Ok(m),
        _ => Err(ApiError::missing("game")),
    }
}
fn save_make(c: &Connection, id: i64, m: &Make) -> Api<()> {
    c.execute(
        "UPDATE makes SET doc=?2 WHERE id=?1",
        params![id, serde_json::to_string(m)?],
    )?;
    Ok(())
}

pub fn play_of(c: &Connection, id: i64) -> Api<(Play, i64)> {
    let (play, rev): (String, i64) =
        c.query_row("SELECT play, rev FROM makes WHERE id=?1", [id], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })?;
    Ok((read_play(c, id, &play)?, rev))
}
fn read_play(c: &Connection, id: i64, doc: &str) -> Api<Play> {
    let play: Play = serde_json::from_str(doc)?;
    let parts = parts(c, id)?;
    let abouts: Vec<_> = parts.iter().map(Part::about).collect();
    Ok(play.renew(&known(&parts, &abouts)))
}
fn save_play(c: &Connection, id: i64, play: &Play) -> Api<i64> {
    c.execute(
        "UPDATE makes SET play=?2, rev=rev+1 WHERE id=?1",
        params![id, serde_json::to_string(play)?],
    )?;
    Ok(play_of(c, id)?.1)
}

/// Every game a child has here, newest opened first: number, when, game.
pub fn makes(c: &Connection, kid: i64) -> Api<Vec<(i64, i64, Make)>> {
    let mut q = c.prepare(
        "SELECT id, opened, doc FROM makes WHERE kid_id=?1 ORDER BY opened DESC, id DESC",
    )?;
    let rows: Vec<(i64, i64, String)> = q
        .query_map([kid], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<Result<_, _>>()?;
    rows.into_iter()
        .map(|(id, opened, doc)| Ok((id, opened, serde_json::from_str(&doc)?)))
        .collect()
}

/// Whether a child last opened a lesson or a Maker game.
pub fn opened(c: &Connection, kid: i64) -> Api<Option<&'static str>> {
    let newest = |table: &str| -> Api<Option<i64>> {
        Ok(c.query_row(
            &format!("SELECT max(opened) FROM {table} WHERE kid_id=?1"),
            [kid],
            |r| r.get(0),
        )?)
    };
    Ok(match (newest("courses")?, newest("makes")?) {
        (None, None) => None,
        (l, m) => Some(if m > l { "maker" } else { "lessons" }),
    })
}

fn add_make(c: &Connection, kid: i64, m: &Make) -> Api<i64> {
    c.execute(
        "INSERT INTO makes(kid_id, doc, opened) VALUES(?1,?2,?3)",
        params![kid, serde_json::to_string(m)?, db::next_opened(c, kid)?],
    )?;
    Ok(c.last_insert_rowid())
}

/// The parts as blocks know them. `abouts` keeps what they borrow from.
fn known<'a>(parts: &'a [Part], abouts: &'a [Option<About>]) -> Vec<Known<'a>> {
    parts
        .iter()
        .zip(abouts)
        .map(|(p, a)| Known {
            key: p.key(),
            name: &p.wish.name,
            about: a.as_ref(),
        })
        .collect()
}

/// The child's blocks in words, and the ideas in them.
pub fn in_words(c: &Connection, id: i64) -> Api<(String, Vec<&'static str>)> {
    let parts = parts(c, id)?;
    let abouts: Vec<_> = parts.iter().map(Part::about).collect();
    let play = play_of(c, id)?.0;
    let tools = made(&tools(c, id)?);
    Ok((
        play.tell(&known(&parts, &abouts), &tools),
        play.ideas(&tools),
    ))
}

// ---- the blocks the AI makes ----

/// A block in the child's collection.
#[derive(Debug, Clone)]
pub struct Block {
    id: i64,
    /// The feature it was made for.
    ask: i64,
    tool: Tool,
    /// `ready`, or `broken` when it went wrong while they played.
    status: String,
    error: String,
}
impl Block {
    fn op(&self) -> String {
        format!("t{}", self.id)
    }
}
fn made(all: &[Block]) -> Vec<Made> {
    all.iter()
        .map(|b| Made {
            op: b.op(),
            tool: b.tool.clone(),
        })
        .collect()
}

pub fn tools(c: &Connection, make: i64) -> Api<Vec<Block>> {
    let mut q =
        c.prepare("SELECT id, ask_id, doc, status, error FROM tools WHERE make_id=?1 ORDER BY id")?;
    let rows: Vec<(i64, i64, String, String, String)> = q
        .query_map([make], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
        })?
        .collect::<Result<_, _>>()?;
    rows.into_iter()
        .map(|(id, ask, doc, status, error)| {
            Ok(Block {
                id,
                ask,
                tool: serde_json::from_str(&doc)?,
                status,
                error,
            })
        })
        .collect()
}
fn add_tool(c: &Connection, make: i64, ask: i64, t: &Tool) -> Api<()> {
    c.execute(
        "INSERT INTO tools(make_id, ask_id, doc, created) VALUES(?1,?2,?3,?4)",
        params![make, ask, serde_json::to_string(t)?, db::now()],
    )?;
    Ok(())
}

/// Something the child would like, and the blocks made for it.
#[derive(Debug, Clone, Serialize)]
pub struct Feature {
    pub id: i64,
    /// `start` for the first few, `child`, `helper`, or `mend` for a block that
    /// broke.
    pub who: String,
    pub text: String,
    /// The block being mended.
    #[serde(skip)]
    mend: i64,
    /// `waiting` for the AI, `testing` in the child's app, `done`, `stuck`, or
    /// `flagged` when their mentor should see it.
    pub status: String,
    tries: u32,
    #[serde(skip)]
    draft: Option<Toolkit>,
    /// What went wrong with the draft, by block.
    #[serde(skip)]
    errors: BTreeMap<String, String>,
    pub say: String,
    /// Blocks they had already that suit it.
    pub already: Vec<String>,
    pub created: i64,
}

pub fn features(c: &Connection, make: i64) -> Api<Vec<Feature>> {
    let mut q = c.prepare(
        "SELECT id, who, text, mend, status, tries, draft, errors, say, already, created FROM asks WHERE make_id=?1 ORDER BY id",
    )?;
    let rows: Vec<(Feature, [String; 3])> = q
        .query_map([make], |r| {
            Ok((
                Feature {
                    id: r.get(0)?,
                    who: r.get(1)?,
                    text: r.get(2)?,
                    mend: r.get(3)?,
                    status: r.get(4)?,
                    tries: r.get(5)?,
                    draft: None,
                    errors: BTreeMap::new(),
                    say: r.get(8)?,
                    already: vec![],
                    created: r.get(10)?,
                },
                [r.get(6)?, r.get(7)?, r.get(9)?],
            ))
        })?
        .collect::<Result<_, _>>()?;
    rows.into_iter()
        .map(|(mut f, [draft, errors, already])| {
            f.draft = serde_json::from_str(&draft)?;
            f.errors = serde_json::from_str(&errors)?;
            f.already = serde_json::from_str(&already)?;
            Ok(f)
        })
        .collect()
}
fn save_feature(c: &Connection, f: &Feature) -> Api<()> {
    c.execute(
        "UPDATE asks SET status=?2, tries=?3, draft=?4, errors=?5, say=?6, already=?7 WHERE id=?1",
        params![
            f.id,
            f.status,
            f.tries,
            serde_json::to_string(&f.draft)?,
            serde_json::to_string(&f.errors)?,
            f.say,
            serde_json::to_string(&f.already)?
        ],
    )?;
    Ok(())
}
fn add_feature(c: &Connection, make: i64, who: &str, text: &str, mend: i64) -> Api<i64> {
    c.execute(
        "INSERT INTO asks(make_id, who, text, mend, created) VALUES(?1,?2,?3,?4,?5)",
        params![make, who, text, mend, db::now()],
    )?;
    Ok(c.last_insert_rowid())
}
fn many_features(c: &Connection, kid: i64) -> Api<bool> {
    let n: i64 = c.query_row(
        "SELECT count(*) FROM asks JOIN makes ON makes.id = make_id WHERE kid_id=?1 AND created>?2",
        params![kid, db::now() - db::DAY],
        |r| r.get(0),
    )?;
    Ok(n >= DAILY_FEATURES)
}
fn enough() -> ApiError {
    ApiError::new(
        StatusCode::TOO_MANY_REQUESTS,
        "That's a lot of new blocks for one day! See what you can make with these, and ask for more tomorrow.",
    )
}
fn on_its_way(f: &Feature) -> bool {
    matches!(f.status.as_str(), "waiting" | "testing")
}

fn blank_feature(id: i64) -> Feature {
    Feature {
        id,
        who: "start".into(),
        text: String::new(),
        mend: 0,
        status: "waiting".into(),
        tries: 0,
        draft: None,
        errors: BTreeMap::new(),
        say: String::new(),
        already: vec![],
        created: 0,
    }
}

#[derive(Deserialize)]
struct More {
    make: i64,
    /// Empty for the first few blocks, in a game that has none.
    #[serde(default)]
    text: String,
}

/// The child described something. They get blocks for it, not the thing itself.
async fn more_blocks(
    State(app): State<App>,
    KidId(kid): KidId,
    Json(b): Json<More>,
) -> Api<Json<Value>> {
    let text = b.text.trim();
    if text.chars().count() > 600 {
        return Err(ApiError::bad(
            "That's a lot at once. Describe one thing at a time.",
        ));
    }
    screen(&app, kid, text)?;
    app.db.tx(|c| {
        need_turns_left(c, kid)?;
        let m = kids_make(c, kid, b.make)?;
        if m.stage != Stage::Making {
            return Err(ApiError::bad("Pick your parts first."));
        }
        let all = features(c, b.make)?;
        if all.iter().any(on_its_way) {
            return Err(ApiError::bad("Wait for the last blocks first."));
        }
        let have = tools(c, b.make)?.len();
        if text.is_empty() && have > 0 {
            return Err(ApiError::bad("Describe what should happen first."));
        }
        if have >= MAX_TOOLS {
            return Err(ApiError::bad(
                "You have a lot of blocks! Put away some you don't use first.",
            ));
        }
        if many_features(c, kid)? {
            return Err(enough());
        }
        let who = if text.is_empty() { "start" } else { "child" };
        add_feature(c, b.make, who, text, 0)
    })?;
    answer(&app, kid)
}

#[derive(Deserialize)]
struct Broken {
    make: i64,
    op: String,
    #[serde(default)]
    error: String,
    /// The child would like it mended now.
    #[serde(default)]
    mend: bool,
}

/// A block went wrong while they played.
async fn broken(
    State(app): State<App>,
    KidId(kid): KidId,
    Json(b): Json<Broken>,
) -> Api<Json<Value>> {
    app.db.tx(|c| {
        need_active(c, kid)?;
        kids_make(c, kid, b.make)?;
        let Some(t) = tools(c, b.make)?.into_iter().find(|t| t.op() == b.op) else {
            return Ok(()); // It has been put away.
        };
        if b.mend {
            let all = features(c, b.make)?;
            if t.status == "broken" && !all.iter().any(|f| f.mend == t.id && on_its_way(f)) {
                if many_features(c, kid)? {
                    return Err(enough());
                }
                add_feature(c, b.make, "mend", &t.tool.says, t.id)?;
            }
        } else if t.status == "ready" {
            let error: String = b.error.chars().take(300).collect();
            tracing::info!("block {} went wrong: {error}", t.id);
            c.execute(
                "UPDATE tools SET status='broken', error=?2 WHERE id=?1",
                params![t.id, error],
            )?;
        }
        Ok(())
    })?;
    app.changed(kid);
    answer(&app, kid)
}

/// Puts a block away that they aren't using.
async fn forget(
    State(app): State<App>,
    KidId(kid): KidId,
    Path(id): Path<i64>,
) -> Api<Json<Value>> {
    app.db.tx(|c| {
        need_active(c, kid)?;
        let make: i64 = c
            .query_row("SELECT make_id FROM tools WHERE id=?1", [id], |r| r.get(0))
            .optional()?
            .ok_or_else(|| ApiError::missing("block"))?;
        kids_make(c, kid, make).map_err(|_| ApiError::missing("block"))?;
        let play = play_of(c, make)?.0;
        if play.uses(&format!("t{id}")) {
            return Err(ApiError::bad(
                "You're using that one. Take it out of your blocks first.",
            ));
        }
        // What it keeps goes with it, unless another block keeps the same.
        let (it, rest): (Vec<_>, Vec<_>) = tools(c, make)?.into_iter().partition(|t| t.id == id);
        let kept = |m: &Memo| {
            rest.iter()
                .flat_map(|t| &t.tool.remembers)
                .any(|r| r.name == m.name && (r.of == "game") == (m.of == "game"))
        };
        if let Some(m) = it
            .iter()
            .flat_map(|t| &t.tool.remembers)
            .find(|m| !kept(m) && play.counts_on(m))
        {
            return Err(ApiError::bad(format!(
                "It keeps track of {}, which you're using. Take that out of your blocks and variables first.",
                m.label
            )));
        }
        c.execute("DELETE FROM tools WHERE id=?1", [id])?;
        Ok(())
    })?;
    app.changed(kid);
    answer(&app, kid)
}

#[derive(Deserialize)]
struct Tried {
    feature: i64,
    tries: u32,
    /// What went wrong, by the block's place in the list.
    #[serde(default)]
    errors: BTreeMap<usize, String>,
}

/// The child's app has run the new blocks out of sight.
async fn tried(
    State(app): State<App>,
    KidId(kid): KidId,
    Json(b): Json<Tried>,
) -> Api<Json<Value>> {
    app.db.tx(|c| {
        need_active(c, kid)?;
        let make: i64 = c
            .query_row("SELECT make_id FROM asks WHERE id=?1", [b.feature], |r| {
                r.get(0)
            })
            .optional()?
            .ok_or_else(|| ApiError::missing("feature"))?;
        kids_make(c, kid, make).map_err(|_| ApiError::missing("feature"))?;
        let found = features(c, make)?.into_iter().find(|f| f.id == b.feature);
        let Some(mut f) = found.filter(|f| f.status == "testing" && f.tries == b.tries) else {
            return Ok(()); // Another of their devices got there first.
        };
        let Some(kit) = f.draft.clone() else {
            return Ok(());
        };
        let wrong = |n: usize| b.errors.get(&n).map(|e| e.chars().take(300).collect());
        f.errors = (0..kit.blocks.len())
            .filter_map(|n| Some((kit.blocks[n].id.clone(), wrong(n)?)))
            .collect();
        f.tries += 1;
        if !f.errors.is_empty() {
            tracing::info!("feature {} failed its test run: {:?}", f.id, f.errors);
            if f.tries < TRIES {
                f.status = "waiting".into();
                return save_feature(c, &f);
            }
        }
        finish(c, make, f)
    })?;
    app.changed(kid);
    answer(&app, kid)
}

/// Adds what works to the child's blocks.
fn finish(c: &Connection, make: i64, mut f: Feature) -> Api<()> {
    let kit = f.draft.take().unwrap_or(Toolkit {
        say: String::new(),
        blocks: vec![],
        already: vec![],
    });
    let asked = kit.blocks.len();
    let works: Vec<_> = kit
        .blocks
        .iter()
        .filter(|b| !f.errors.contains_key(&b.id))
        .collect();
    if works.is_empty() && asked > 0 {
        f.status = "stuck".into();
        return save_feature(c, &f);
    }
    for t in &works {
        if f.mend == 0 {
            add_tool(c, make, f.id, t)?;
        } else {
            c.execute(
                "UPDATE tools SET doc=?2, status='ready', error='' WHERE id=?1",
                params![f.mend, serde_json::to_string(t)?],
            )?;
        }
    }
    f.say = kit.say;
    if works.len() < asked {
        f.say
            .push_str(" One of the blocks didn't work, so I left it out.");
    }
    f.already = kit.already;
    f.errors.clear();
    f.status = "done".into();
    save_feature(c, &f)
}

/// One try at the blocks for a feature.
async fn make_blocks(app: &App, kid: i64, id: i64) -> Api<()> {
    let Some((job, f, have, names, taken)) = app.db.tx(|c| {
        let Some(f) = features(c, id)?.into_iter().find(|f| f.status == "waiting") else {
            return Ok(None);
        };
        let (_, make) = make_of(c, id)?;
        let all = parts(c, id)?;
        let names: Vec<String> = all.iter().map(|p| p.wish.name.clone()).collect();
        let abouts: Vec<_> = all.iter().map(Part::about).collect();
        let mine = tools(c, id)?;
        let mending = mine.iter().find(|t| t.id == f.mend);
        if f.mend != 0 && mending.is_none() {
            let gone = Feature {
                status: "done".into(),
                ..f
            };
            save_feature(c, &gone)?;
            return Ok(None);
        }
        // A part's own moves count as blocks they have.
        let moves = all.iter().zip(&abouts).flat_map(|(p, a)| {
            a.iter().flat_map(|a| &a.blocks).map(|b| {
                (
                    format!("{}.{}", p.key(), b.id),
                    format!("{}: {}", p.wish.name, b.says),
                )
            })
        });
        let have: Vec<(String, String)> = mine
            .iter()
            .filter(|t| t.id != f.mend && !t.tool.only_plays())
            .map(|t| (t.op(), t.tool.says.clone()))
            .chain(moves)
            .collect();
        let mut memory = BTreeMap::new();
        for m in mine.iter().flat_map(|t| &t.tool.remembers) {
            let of = if m.of == "game" {
                "the game"
            } else {
                "a thing"
            };
            memory.entry((of, m.name.clone())).or_insert_with(|| {
                format!("{of}: vars.{} ({}), starts at {}", m.name, m.label, m.start)
            });
        }
        let play = play_of(c, id)?.0;
        let part = |key: &str| {
            all.iter()
                .find(|p| p.key() == key)
                .map_or("thing".into(), |p| p.wish.name.clone())
        };
        let mut memory: Vec<String> = memory.into_values().collect();
        memory.extend(play.variables_for_code(&part));
        let job = BlocksJob {
            idea: make.idea.clone(),
            age: make.age,
            view: make.kit.as_ref().map_or(View::Top, |k| k.view),
            parts: names.iter().cloned().zip(abouts).collect(),
            have: have.clone(),
            memory,
            game: in_words(c, id)?.0,
            wanted: match mending {
                Some(t) => Wanted::Mend(t.tool.clone(), t.error.clone()),
                None if f.who == "start" => Wanted::Start,
                None => Wanted::Feature(f.text.clone()),
            },
            failed: f.draft.clone().map(|d| (d, f.errors.clone())),
        };
        Ok(Some((job, f, have, names, play.taken())))
    })?
    else {
        return Ok(());
    };
    app.changed(kid);
    let m = Meter::default();
    let theirs = f.tries == 0 && matches!(f.who.as_str(), "child" | "helper");
    let (fine, kit) = tokio::join!(
        async {
            match theirs {
                true => safe(app, kid, &f.text, &m).await,
                false => Ok(Some(true)),
            }
        },
        async {
            let names: Vec<&str> = names.iter().map(String::as_str).collect();
            let around = Around {
                things: &names,
                have: &have,
                taken: &taken,
            };
            let most = if f.who == "start" {
                START_TOOLS
            } else {
                FEATURE_TOOLS
            };
            let mut why: Option<String> = None;
            for _ in 0..TRIES {
                let asked = app.model.blocks(&job, why.as_deref(), &m);
                let Some(k) = ask("block maker", BLOCKS_TIMEOUT, asked).await else {
                    continue;
                };
                let fits = k.check(&around, most).and_then(|()| match &job.wanted {
                    Wanted::Mend(old, _) => match &k.blocks[..] {
                        [b] => b.fits(old),
                        _ => Err(club_core::RuleError(
                            "Give exactly one block: the mended one.".into(),
                        )),
                    },
                    _ => Ok(()),
                });
                if let Err(e) = fits {
                    tracing::info!("blocks for game {id} need another try: {}", e.0);
                    why = Some(e.0);
                    continue;
                }
                let words = format!(
                    "What they're for: {}\nThe blocks: {}",
                    job.wanted.in_words(),
                    serde_json::to_string(&k).unwrap_or_default()
                );
                match turned_down(app, "blocks for a feature", job.age, &words, &m).await {
                    None => return Some(k),
                    Some(e) => why = Some(e),
                }
            }
            None
        }
    );
    pay(app, kid, &m)?;
    let fine = fine?;
    app.db.tx(|c| {
        let found = features(c, id)?.into_iter().find(|x| x.id == f.id);
        let Some(mut f) = found.filter(|f| f.status == "waiting") else {
            return Ok(());
        };
        if fine == Some(false) {
            f.status = "flagged".into();
            f.draft = None;
            return save_feature(c, &f);
        }
        match kit.filter(|_| fine == Some(true)) {
            Some(k) if k.blocks.is_empty() => {
                // A question, or they have all they need.
                f.draft = Some(k);
                f.errors.clear();
                finish(c, id, f)
            }
            Some(k) => {
                f.draft = Some(k);
                f.errors.clear();
                f.status = "testing".into();
                save_feature(c, &f)
            }
            None => {
                f.status = "stuck".into();
                f.draft = None;
                save_feature(c, &f)
            }
        }
    })
}

/// What a child wrote in their blocks before there were blocks for it, and the
/// code it became. It goes on working.
fn notes(c: &Connection, make: i64) -> Api<Vec<Value>> {
    let mut q = c.prepare(
        "SELECT text, is_check, doc FROM words WHERE make_id=?1 AND status='fine' ORDER BY id",
    )?;
    let rows: Vec<(String, bool, String)> = q
        .query_map([make], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<Result<_, _>>()?;
    rows.into_iter()
        .map(|(text, check, doc)| {
            let d: Value = serde_json::from_str(&doc)?;
            Ok(json!({"text": text, "check": check, "clear": d["clear"], "code": d["code"], "remembers": d["remembers"]}))
        })
        .collect()
}

fn show_tools(all: &[Block]) -> Vec<Value> {
    all.iter()
        .map(|b| {
            let mut v = json!(b.tool);
            v["id"] = json!(b.id);
            v["op"] = json!(b.op());
            v["ask"] = json!(b.ask);
            v["status"] = json!(b.status);
            v
        })
        .collect()
}

// ---- what the child sees ----

pub fn view(c: &Connection, id: i64, m: &Make) -> Api<Value> {
    let all = parts(c, id)?;
    let to_check: Vec<_> = all
        .iter()
        .filter(|p| p.status == "checking")
        .map(|p| json!({"id": p.id, "tries": p.tries}))
        .collect();
    let shown: Vec<_> = all
        .iter()
        .map(|p| {
            json!({
                "id": p.id, "key": p.key(), "name": p.wish.name, "icon": p.wish.icon,
                "looks": p.wish.looks, "places": p.wish.places, "status": p.status,
                "tries": p.tries, "version": p.version, "changing": !p.change.is_empty(),
                "change": if p.look { p.change.as_str() } else { "" }, "styled": p.styled, "undo": !p.before.is_empty(),
                "about": p.about(),
            })
        })
        .collect();
    let rev = play_of(c, id)?.1;
    let asks: Vec<Value> = features(c, id)?
        .iter()
        .map(|f| {
            let mut v = json!(f);
            if f.status == "testing" {
                v["draft"] = json!(f.draft.as_ref().map(|d| &d.blocks));
            }
            v
        })
        .collect();
    let talk = talk(c, id)?;
    let mut q = c.prepare("SELECT id, created FROM make_saves WHERE make_id=?1 ORDER BY id")?;
    let saves: Vec<Value> = q
        .query_map([id], |r| {
            Ok(json!({"id": r.get::<_, i64>(0)?, "created": r.get::<_, i64>(1)?}))
        })?
        .collect::<Result<_, _>>()?;
    Ok(json!({
        "id": id, "title": m.title(), "idea": m.idea, "stage": m.stage, "kit": m.kit,
        "rev": rev, "tools": show_tools(&tools(c, id)?), "asks": asks, "notes": notes(c, id)?, "parts": shown, "to_check": to_check, "saves": saves, "level": level_view(c, id)?,
        "thinking": talk.iter().any(|t| t.status == "waiting"),
        "talk": talk.iter().filter(|t| matches!(t.status.as_str(), "shown" | "waiting"))
            .map(|t| json!({"id": t.id, "who": t.who, "text": t.said.text, "example": t.said.example, "made": t.said.made}))
            .collect::<Vec<_>>(),
    }))
}

fn answer(app: &App, kid: i64) -> Api<Json<Value>> {
    kick(app, kid);
    crate::kid::view(app, kid)
}

// ---- starting ----

#[derive(Deserialize)]
struct Start {
    #[serde(default)]
    idea: String,
    age: u8,
    experience: Experience,
    #[serde(default)]
    kit: String,
}

async fn start(
    State(app): State<App>,
    KidId(kid): KidId,
    Json(b): Json<Start>,
) -> Api<Json<Value>> {
    let m = Make {
        idea: b.idea.trim().into(),
        age: b.age,
        experience: b.experience,
        stage: Stage::Thinking,
        kit: None,
    };
    m.check()?;
    screen(&app, kid, &m.idea)?;
    app.db.tx(|c| {
        need_turns_left(c, kid)?;
        add_make(c, kid, &m)
    })?;
    answer(&app, kid)
}

/// A kit that comes with the app. Nothing to wait for.
async fn ready(
    State(app): State<App>,
    KidId(kid): KidId,
    Json(b): Json<Start>,
) -> Api<Json<Value>> {
    let ready = kits::find(&b.kit).ok_or_else(|| ApiError::missing("kit"))?;
    let kit = ready.kit()?;
    let m = Make {
        idea: format!("{} (ready-made)", kit.title),
        age: b.age,
        experience: b.experience,
        stage: Stage::Making,
        kit: Some(kit.clone()),
    };
    m.check()?;
    app.db.tx(|c| {
        need_active(c, kid)?;
        let id = add_make(c, kid, &m)?;
        for (wish, made) in kit.parts.iter().zip(ready.parts) {
            add_part(c, kid, id, wish, made)?;
        }
        let first = Feature {
            say: "These came with your game. Drag them out and see what they do.".into(),
            status: "done".into(),
            ..blank_feature(add_feature(c, id, "start", "", 0)?)
        };
        save_feature(c, &first)?;
        for t in ready.tools() {
            add_tool(c, id, first.id, t)?;
        }
        Ok(())
    })?;
    answer(&app, kid)
}

#[derive(Deserialize)]
struct Which {
    make: i64,
}

async fn think_again(
    State(app): State<App>,
    KidId(kid): KidId,
    Json(b): Json<Which>,
) -> Api<Json<Value>> {
    app.db.tx(|c| {
        need_active(c, kid)?;
        need_turns_left(c, kid)?;
        let mut m = kids_make(c, kid, b.make)?;
        if m.stage == Stage::Stuck {
            m.stage = Stage::Thinking;
            save_make(c, b.make, &m)?;
        }
        Ok(())
    })?;
    answer(&app, kid)
}

#[derive(Deserialize)]
struct Choice {
    name: String,
    #[serde(default)]
    looks: String,
}
#[derive(Deserialize)]
struct Choose {
    make: i64,
    parts: Vec<Choice>,
}

async fn choose(
    State(app): State<App>,
    KidId(kid): KidId,
    Json(b): Json<Choose>,
) -> Api<Json<Value>> {
    if b.parts.is_empty() || b.parts.len() > 6 {
        return Err(ApiError::bad("Pick 1 to 6 parts to start with."));
    }
    maker::check_names(b.parts.iter().map(|p| p.name.as_str()))?;
    let words: Vec<_> = b
        .parts
        .iter()
        .flat_map(|p| [p.name.as_str(), p.looks.as_str()])
        .collect();
    screen(&app, kid, &words.join("\n"))?;
    app.db.tx(|c| {
        let mut m = kids_make(c, kid, b.make)?;
        if m.stage != Stage::Choosing {
            return Ok(()); // Pressed twice.
        }
        let offered = m.kit.as_ref().map_or(&[][..], |k| &k.parts);
        for (n, p) in b.parts.iter().enumerate() {
            let known = offered
                .iter()
                .find(|o| o.name.trim().eq_ignore_ascii_case(p.name.trim()));
            let looks = match p.looks.trim() {
                "" => format!("a {} that suits the game", p.name.trim()),
                l => l.into(),
            };
            let wish = match known {
                Some(k) => KitPart { looks, ..k.clone() },
                None => KitPart {
                    name: p.name.trim().into(),
                    icon: "✨".into(),
                    looks,
                    does: String::new(),
                    places: vec![Spot {
                        x: 3.0 * (n as f64 - 1.0),
                        y: 3.0,
                        direction: 0.0,
                    }],
                },
            };
            wish.check()?;
            add_part(c, kid, b.make, &wish, "")?;
        }
        m.stage = Stage::Making;
        add_feature(c, b.make, "start", "", 0)?;
        save_make(c, b.make, &m)
    })?;
    answer(&app, kid)
}

async fn open(State(app): State<App>, KidId(kid): KidId, Path(id): Path<i64>) -> Api<Json<Value>> {
    app.db.tx(|c| {
        need_active(c, kid)?;
        kids_make(c, kid, id)?;
        c.execute(
            "UPDATE makes SET opened=?2 WHERE id=?1",
            params![id, db::next_opened(c, kid)?],
        )?;
        Ok(())
    })?;
    app.changed(kid);
    answer(&app, kid)
}

// ---- the game itself ----

async fn play(State(app): State<App>, KidId(kid): KidId, Path(id): Path<i64>) -> Api<Json<Value>> {
    app.db.tx(|c| {
        need_active(c, kid)?;
        kids_make(c, kid, id)?;
        let (play, rev) = play_of(c, id)?;
        Ok(Json(json!({"play": play, "rev": rev})))
    })
}

#[derive(Deserialize)]
struct Save {
    make: i64,
    /// The version this was made from.
    rev: i64,
    play: Play,
}

/// Runs by itself after every change, so it stays small and tells nobody.
async fn save(State(app): State<App>, KidId(kid): KidId, Json(b): Json<Save>) -> Api<Json<Value>> {
    b.play.check()?;
    let old = app.db.tx(|c| {
        need_active(c, kid)?;
        kids_make(c, kid, b.make)?;
        Ok(play_of(c, b.make)?.0.texts())
    })?;
    // Only what's new, or an old worry would come back with every save.
    let new: Vec<String> = b.play.texts().difference(&old).cloned().collect();
    screen(&app, kid, &new.join("\n"))?;
    let rev = app.db.tx(|c| {
        if play_of(c, b.make)?.1 != b.rev {
            return Err(ApiError::new(
                StatusCode::CONFLICT,
                "This game was changed somewhere else, so here's the newest one.",
            ));
        }
        save_play(c, b.make, &b.play)
    })?;
    Ok(Json(json!({ "rev": rev })))
}

/// The code of a part: the one in use, and the one to test if there is one.
pub fn code(p: &Part) -> Api<Value> {
    let read = |s: &str| {
        maker::read_part(s)
            .ok()
            .map(|(about, code)| json!({"about": about, "code": code}))
    };
    Ok(json!({"made": read(&p.made), "draft": read(&p.draft), "version": p.version}))
}

fn kids_part(c: &Connection, kid: i64, id: i64) -> Api<Part> {
    let p = get_part(c, id)?;
    kids_make(c, kid, p.make).map_err(|_| ApiError::missing("part"))?;
    Ok(p)
}

async fn part(State(app): State<App>, KidId(kid): KidId, Path(id): Path<i64>) -> Api<Json<Value>> {
    app.db.tx(|c| {
        need_active(c, kid)?;
        Ok(Json(code(&kids_part(c, kid, id)?)?))
    })
}

#[derive(Deserialize)]
struct Checked {
    #[serde(default)]
    errors: Vec<String>,
}

/// The child's app has tried out a part. No errors means it works.
async fn checked(
    State(app): State<App>,
    KidId(kid): KidId,
    Path(id): Path<i64>,
    Json(b): Json<Checked>,
) -> Api<Json<Value>> {
    let errors: Vec<String> = b
        .errors
        .iter()
        .take(8)
        .map(|e| e.chars().take(300).collect())
        .collect();
    app.db.tx(|c| {
        need_active(c, kid)?;
        let mut p = kids_part(c, kid, id)?;
        if p.status != "checking" {
            return Ok(()); // Another of their devices got there first.
        }
        if !errors.is_empty() {
            tracing::info!("part {id} failed its test run: {errors:?}");
            return problem(c, &mut p, errors);
        }
        // A look can be undone. Once it has learned a move that can't be, or
        // the move would go too.
        p.before = match p.look {
            true => dressed(c, &p)?,
            false => String::new(),
        };
        p.made = std::mem::take(&mut p.draft);
        p.version += 1;
        if p.look {
            p.styled = p.version;
        }
        p.status = "ready".into();
        p.errors.clear();
        if !p.change.is_empty() {
            let change = p.change.trim_end_matches('.');
            let text = match p.look {
                true => format!("I changed {}: {change}.", p.wish.name),
                false => format!(
                    "{} can do something new: {change}. Its block is under Actions.",
                    p.wish.name
                ),
            };
            tell(c, p.make, &text)?;
        }
        p.change.clear();
        p.look = false;
        save_part(c, &p)
    })?;
    app.changed(kid);
    answer(&app, kid)
}

fn tell(c: &Connection, make: i64, text: &str) -> Api<()> {
    let said = Said {
        text: text.into(),
        ..Said::default()
    };
    add_talk(c, make, "app", &said, "shown", "")
}

/// Notes what went wrong with a try. After the last one, a part that was
/// working before is simply left as it was.
fn problem(c: &Connection, p: &mut Part, errors: Vec<String>) -> Api<()> {
    p.tries += 1;
    p.errors = errors;
    if p.tries < TRIES {
        p.status = "writing".into();
    } else if p.made.is_empty() {
        p.status = "failed".into();
    } else {
        p.status = "ready".into();
        p.draft.clear();
        p.change.clear();
        let text = match std::mem::take(&mut p.look) {
            true => format!(
                "I couldn't change {} like that, so it's just as it was.",
                p.wish.name
            ),
            false => format!(
                "I couldn't teach {} that, so it's just as it was.",
                p.wish.name
            ),
        };
        tell(c, p.make, &text)?;
    }
    save_part(c, p)
}

/// A part as it looks in the game now, in the colours the child picked.
fn dressed(c: &Connection, p: &Part) -> Api<String> {
    let play = play_of(c, p.make)?.0;
    let Some(look) = play.looks.get(&p.key()) else {
        return Ok(p.made.clone());
    };
    let Ok((mut about, code)) = maker::read_part(&p.made) else {
        return Ok(p.made.clone());
    };
    if look.style.unwrap_or(0) >= p.styled {
        for (name, colour) in &mut about.colours {
            if let Some(mine) = look.colours.get(name) {
                colour.clone_from(mine);
            }
        }
    }
    Ok(maker::write_part(&about, &code))
}

/// Puts a change to a part that's working on the list.
fn change_part(c: &Connection, kid: i64, mut p: Part, what: &str, look: bool) -> Api<()> {
    count_job(c, kid)?;
    p.status = "writing".into();
    p.change = what.trim().into();
    p.look = look;
    p.tries = 0;
    p.errors.clear();
    p.draft.clear();
    save_part(c, &p)
}

#[derive(Deserialize)]
struct Wish {
    text: String,
}

/// The child described how a part should look, or what should count as touching
/// it.
async fn change(
    State(app): State<App>,
    KidId(kid): KidId,
    Path(id): Path<i64>,
    Json(b): Json<Wish>,
) -> Api<Json<Value>> {
    let text = described(&b.text)?;
    screen(&app, kid, text)?;
    app.db.tx(|c| {
        need_turns_left(c, kid)?;
        let p = kids_part(c, kid, id)?;
        if p.status != "ready" {
            return Err(ApiError::bad("Wait until it's ready first."));
        }
        change_part(c, kid, p, text, true)
    })?;
    app.changed(kid);
    answer(&app, kid)
}

/// What a child wrote about something they'd like.
fn described(text: &str) -> Api<&str> {
    let text = text.trim();
    if text.is_empty() {
        return Err(ApiError::bad("Describe what you'd like first."));
    }
    if text.chars().count() > 600 {
        return Err(ApiError::bad(
            "That's a lot at once. Keep the most important parts.",
        ));
    }
    Ok(text)
}

/// Swaps a part with how it was before its newest look, and back again.
async fn undo(State(app): State<App>, KidId(kid): KidId, Path(id): Path<i64>) -> Api<Json<Value>> {
    app.db.tx(|c| {
        need_active(c, kid)?;
        let mut p = kids_part(c, kid, id)?;
        if p.status != "ready" || p.before.is_empty() {
            return Ok(());
        }
        let now = dressed(c, &p)?;
        p.made = std::mem::replace(&mut p.before, now);
        p.version += 1;
        p.styled = p.version;
        save_part(c, &p)
    })?;
    app.changed(kid);
    answer(&app, kid)
}

// ---- levels ----

/// A level they described: `waiting`, `ready`, `stuck` or `flagged`.
struct Laid {
    id: i64,
    who: String,
    text: String,
    status: String,
    plan: Option<Plan>,
}

fn levels(c: &Connection, make: i64) -> Api<Vec<Laid>> {
    let mut q =
        c.prepare("SELECT id, who, text, status, doc FROM levels WHERE make_id=?1 ORDER BY id")?;
    let rows: Vec<(Laid, String)> = q
        .query_map([make], |r| {
            Ok((
                Laid {
                    id: r.get(0)?,
                    who: r.get(1)?,
                    text: r.get(2)?,
                    status: r.get(3)?,
                    plan: None,
                },
                r.get(4)?,
            ))
        })?
        .collect::<Result<_, _>>()?;
    rows.into_iter()
        .map(|(mut l, doc)| {
            l.plan = serde_json::from_str(&doc)?;
            Ok(l)
        })
        .collect()
}
fn owned<'a>(parts: &'a [Part], play: &Play) -> Vec<Owned<'a>> {
    parts
        .iter()
        .filter(|p| !p.made.is_empty())
        .map(|p| Owned {
            key: p.key(),
            name: &p.wish.name,
            there: play.places.iter().any(|a| a.part == p.key()),
        })
        .collect()
}
/// The newest one, with where their things go. The app puts it in the game.
fn level_view(c: &Connection, make: i64) -> Api<Value> {
    let Some(l) = levels(c, make)?.pop() else {
        return Ok(Value::Null);
    };
    let all = parts(c, make)?;
    let mut v = json!({"id": l.id, "text": l.text, "status": l.status});
    if let Some(p) = l.plan {
        v["say"] = json!(p.say);
        v["places"] = json!(p.places(l.id, &owned(&all, &Play::default())));
        v["left_out"] = all
            .iter()
            .filter(|a| {
                p.left_out
                    .iter()
                    .any(|n| n.trim().eq_ignore_ascii_case(a.wish.name.trim()))
            })
            .map(|a| a.key())
            .collect();
        v["level"] = json!(p.level);
    }
    Ok(v)
}
fn add_level(c: &Connection, kid: i64, make: i64, who: &str, text: &str) -> Api<Result<(), ()>> {
    let today: i64 = c.query_row(
        "SELECT count(*) FROM levels l JOIN makes m ON m.id=l.make_id WHERE m.kid_id=?1 AND l.created>?2",
        params![kid, db::now() - db::DAY],
        |r| r.get(0),
    )?;
    if today >= DAILY_LEVELS {
        return Ok(Err(()));
    }
    c.execute(
        "INSERT INTO levels(make_id, who, text, created) VALUES(?1,?2,?3,?4)",
        params![make, who, text.trim(), db::now()],
    )?;
    Ok(Ok(()))
}

#[derive(Deserialize)]
struct Lay {
    make: i64,
    text: String,
}

/// The child described a level, or a change to the one they have.
async fn new_level(
    State(app): State<App>,
    KidId(kid): KidId,
    Json(b): Json<Lay>,
) -> Api<Json<Value>> {
    let text = described(&b.text)?;
    screen(&app, kid, text)?;
    app.db.tx(|c| {
        need_turns_left(c, kid)?;
        let m = kids_make(c, kid, b.make)?;
        if m.stage != Stage::Making {
            return Err(ApiError::bad("Pick your parts first."));
        }
        if levels(c, b.make)?.iter().any(|l| l.status == "waiting") {
            return Err(ApiError::bad("Wait for the last level first."));
        }
        if !parts(c, b.make)?.iter().any(|p| !p.made.is_empty()) {
            return Err(ApiError::bad("Wait until your things are ready."));
        }
        add_level(c, kid, b.make, "child", text)?.map_err(|()| {
            ApiError::new(
                StatusCode::TOO_MANY_REQUESTS,
                "That's a lot of levels for one day! See what you can make with this one, and ask for more tomorrow.",
            )
        })
    })?;
    app.changed(kid);
    answer(&app, kid)
}

/// Lays out the level that's waiting. The app shows nothing until it's checked.
async fn lay_out(app: &App, kid: i64, id: i64) -> Api<()> {
    let Some((job, laid, names)) = app.db.tx(|c| {
        let (_, make) = make_of(c, id)?;
        let Some(laid) = levels(c, id)?.into_iter().rfind(|l| l.status == "waiting") else {
            return Ok(None);
        };
        let all = parts(c, id)?;
        let play = play_of(c, id)?.0;
        let named = |key: &str| {
            all.iter()
                .find(|p| p.key() == key)
                .map(|p| p.wish.name.clone())
        };
        let job = LevelJob {
            idea: make.idea.clone(),
            age: make.age,
            view: make.kit.as_ref().map_or(View::Top, |k| k.view),
            things: all
                .iter()
                .filter_map(|p| Some((p.wish.name.clone(), p.about()?)))
                .collect(),
            places: play
                .places
                .iter()
                .filter_map(|p| Some((named(&p.part)?, p.clone())))
                .collect(),
            level: play.level.clone(),
            game: in_words(c, id)?.0,
            wanted: laid.text.clone(),
            picks: None,
            tried: None,
        };
        let names: Vec<(String, String, bool)> = owned(&all, &play)
            .into_iter()
            .map(|o| (o.key, o.name.to_string(), o.there))
            .collect();
        Ok(Some((job, laid, names)))
    })?
    else {
        return Ok(());
    };
    let m = Meter::default();
    let (fine, plan) = tokio::join!(safe(app, kid, &laid.text, &m), async {
        let owned: Vec<Owned> = names
            .iter()
            .map(|(key, name, there)| Owned {
                key: key.clone(),
                name,
                there: *there,
            })
            .collect();
        // Whether it's good enough for the child, or what's wrong with it.
        let passes = async |plan: &Plan| -> Result<(), String> {
            plan.check(job.view, &owned).map_err(|e| e.0)?;
            let words = serde_json::to_string(plan).unwrap_or_default();
            let what = format!(
                "a level for a game. The child asked for: {}",
                crate::ai::esc(&laid.text)
            );
            match turned_down(app, &what, job.age, &words, &m).await {
                None => Ok(()),
                Some(e) => Err(e),
            }
        };
        let now = job.now();
        let glance = ask("level glance", GLANCE_TIMEOUT, app.model.glance(&job, &m))
            .await
            .unwrap_or_default();
        // A small change may be done already. When it isn't right, the large
        // model starts from what the child has, as if nothing had happened.
        if let (Some(edits), Some(now)) = (glance.edits, &now)
            && !edits.start_again
            && let Ok(mut plan) = edits.apply(Some(now))
        {
            plan.level.tidy();
            if (&plan.level, &plan.things) != (&now.level, &now.things) {
                match passes(&plan).await {
                    Ok(()) => return Some(plan),
                    Err(e) => tracing::info!("level {} needs the large model: {e}", laid.id),
                }
            }
        }
        let mut asking = LevelJob {
            picks: Some(glance.picks),
            ..job.clone()
        };
        let mut why: Option<String> = None;
        for _ in 0..TRIES {
            let asked = app.model.level(&asking, why.as_deref(), &m);
            let Some(edits) = ask("level", LEVEL_TIMEOUT, asked).await else {
                continue;
            };
            let base = asking.tried.as_ref().or(now.as_ref());
            let mut plan = match edits.apply(base) {
                Ok(plan) => plan,
                Err(e) => {
                    why = Some(e.0);
                    continue;
                }
            };
            plan.level.tidy();
            match passes(&plan).await {
                Ok(()) => return Some(plan),
                Err(e) => {
                    tracing::info!("level {} needs another try: {e}", laid.id);
                    why = Some(e);
                    asking.tried = Some(plan);
                }
            }
        }
        None
    });
    pay(app, kid, &m)?;
    let fine = fine?;
    let plan = plan.filter(|_| fine == Some(true));
    let status = match (fine, &plan) {
        (Some(false), _) => "flagged",
        (_, Some(_)) => "ready",
        _ => "stuck",
    };
    app.db.tx(|c| {
        c.execute(
            "UPDATE levels SET status=?2, doc=?3 WHERE id=?1",
            params![laid.id, status, serde_json::to_string(&plan)?],
        )?;
        Ok(())
    })
}

async fn again(State(app): State<App>, KidId(kid): KidId, Path(id): Path<i64>) -> Api<Json<Value>> {
    app.db.tx(|c| {
        need_active(c, kid)?;
        let mut p = kids_part(c, kid, id)?;
        if p.status != "failed" {
            return Ok(());
        }
        count_job(c, kid)?;
        p.status = "writing".into();
        p.tries = 0;
        p.errors.clear();
        p.draft.clear();
        save_part(c, &p)
    })?;
    answer(&app, kid)
}

/// Takes a part away, with everything the child made for it.
async fn remove(
    State(app): State<App>,
    KidId(kid): KidId,
    Path(id): Path<i64>,
) -> Api<Json<Value>> {
    app.db.tx(|c| {
        need_active(c, kid)?;
        let p = kids_part(c, kid, id)?;
        c.execute("DELETE FROM parts WHERE id=?1", [id])?;
        let mut play = play_of(c, p.make)?.0;
        play.forget(&p.key());
        save_play(c, p.make, &play)?;
        Ok(())
    })?;
    app.changed(kid);
    answer(&app, kid)
}

async fn keep(State(app): State<App>, KidId(kid): KidId, Json(b): Json<Which>) -> Api<Json<Value>> {
    app.db.tx(|c| {
        need_active(c, kid)?;
        kids_make(c, kid, b.make)?;
        c.execute(
            "INSERT INTO make_saves(make_id, play, created) SELECT id, play, ?2 FROM makes WHERE id=?1",
            params![b.make, db::now()],
        )?;
        c.execute(
            "DELETE FROM make_saves WHERE make_id=?1 AND id NOT IN
             (SELECT id FROM make_saves WHERE make_id=?1 ORDER BY id DESC LIMIT ?2)",
            params![b.make, KEEP_SAVES],
        )?;
        Ok(())
    })?;
    crate::kid::view(&app, kid)
}

async fn restore(
    State(app): State<App>,
    KidId(kid): KidId,
    Path(id): Path<i64>,
) -> Api<Json<Value>> {
    app.db.tx(|c| {
        need_active(c, kid)?;
        let (make, saved): (i64, String) = c
            .query_row(
                "SELECT make_id, play FROM make_saves WHERE id=?1",
                [id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?
            .ok_or_else(|| ApiError::missing("save point"))?;
        kids_make(c, kid, make)?;
        let mut play = read_play(c, make, &saved)?;
        // Parts may have been removed since.
        let there: HashSet<String> = parts(c, make)?.iter().map(Part::key).collect();
        let keys: Vec<String> = play
            .places
            .iter()
            .map(|p| p.part.clone())
            .chain(play.placed.iter().cloned())
            .filter(|k| !there.contains(k))
            .collect();
        for k in keys {
            play.forget(&k);
        }
        // So may blocks.
        let have: HashSet<String> = tools(c, make)?.iter().map(Block::op).collect();
        let made = |op: &str| {
            op.strip_prefix('t')
                .is_some_and(|n| n.parse::<i64>().is_ok())
        };
        play.prune(&|op| !made(op) || have.contains(op));
        // A level made since would go straight back in.
        play.levelled = levels(c, make)?
            .iter()
            .filter(|l| l.status != "waiting")
            .map(|l| l.id)
            .max()
            .unwrap_or(0);
        save_play(c, make, &play)
    })?;
    crate::kid::view(&app, kid)
}

// ---- the helper ----

#[derive(Default, Deserialize)]
struct Judged {
    #[serde(default)]
    yes: i64,
    #[serde(default)]
    no: i64,
}
#[derive(Default, Deserialize)]
struct Seen {
    /// How each yes-or-no block came out, by the block's number.
    #[serde(default)]
    judged: BTreeMap<String, Judged>,
    #[serde(default)]
    vars: BTreeMap<String, Value>,
    #[serde(default)]
    trouble: Vec<String>,
}
#[derive(Deserialize)]
struct Say {
    make: i64,
    text: String,
    #[serde(default)]
    seen: Seen,
}

fn seen_in_words(c: &Connection, make: i64, seen: &Seen) -> Api<String> {
    let parts = parts(c, make)?;
    let abouts: Vec<_> = parts.iter().map(Part::about).collect();
    let known = known(&parts, &abouts);
    let play = play_of(c, make)?.0;
    let tools = made(&tools(c, make)?);
    let mut out = String::new();
    for (id, j) in seen.judged.iter().take(40) {
        if let Some(words) = play.say_block(id, &known, &tools) {
            out.push_str(&format!(
                "\"{words}\" was true {} times and false {} times.\n",
                j.yes, j.no
            ));
        }
    }
    for (name, v) in seen.vars.iter().take(30) {
        let v: String = v.to_string().chars().take(40).collect();
        out.push_str(&format!("{name} ended up as {v}.\n"));
    }
    for t in seen.trouble.iter().take(5) {
        let t: String = t.chars().take(200).collect();
        out.push_str(&format!(
            "Something went wrong inside a part or a block: {t}\n"
        ));
    }
    if out.is_empty() {
        out = "They haven't played it since they opened it.\n".into();
    }
    Ok(out.chars().take(6000).collect())
}

async fn say(State(app): State<App>, KidId(kid): KidId, Json(b): Json<Say>) -> Api<Json<Value>> {
    let text = b.text.trim().to_string();
    if text.is_empty() {
        return Err(ApiError::bad("Write something first."));
    }
    check_length(&text)?;
    screen(&app, kid, &text)?;
    app.db.tx(|c| {
        need_turns_left(c, kid)?;
        let m = kids_make(c, kid, b.make)?;
        if m.stage != Stage::Making {
            return Err(ApiError::bad("Pick your parts first."));
        }
        if talk(c, b.make)?.iter().any(|t| t.status == "waiting") {
            return Err(ApiError::bad("Wait for the last answer first."));
        }
        let said = Said {
            text,
            rev: play_of(c, b.make)?.1,
            seen: seen_in_words(c, b.make, &b.seen)?,
            ..Said::default()
        };
        add_talk(c, b.make, "child", &said, "waiting", "")
    })?;
    answer(&app, kid)
}

// ---- working on it ----

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
enum Job {
    Kit(i64),
    Part(i64),
    Help(i64),
    Blocks(i64),
    Level(i64),
}

/// What's being worked on right now.
#[derive(Default)]
pub struct Busy(Mutex<HashSet<Job>>);

struct Guard(App, Job);
impl Drop for Guard {
    fn drop(&mut self) {
        let mut busy = self
            .0
            .maker
            .0
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        busy.remove(&self.1);
    }
}

fn waiting(c: &Connection, kid: i64) -> Api<Vec<Job>> {
    if db::kid(c, kid)?.paused {
        return Ok(vec![]);
    }
    let mut jobs = vec![];
    for (id, _, m) in makes(c, kid)? {
        if m.stage == Stage::Thinking {
            jobs.push(Job::Kit(id));
        }
        for p in parts(c, id)? {
            if p.status == "writing" {
                jobs.push(Job::Part(p.id));
            }
        }
        if talk(c, id)?.iter().any(|t| t.status == "waiting") {
            jobs.push(Job::Help(id));
        }
        if features(c, id)?.iter().any(|f| f.status == "waiting") {
            jobs.push(Job::Blocks(id));
        }
        if levels(c, id)?.iter().any(|l| l.status == "waiting") {
            jobs.push(Job::Level(id));
        }
    }
    Ok(jobs)
}

/// Starts on anything that's waiting for the AI. Safe to call at any time.
pub fn kick(app: &App, kid: i64) {
    let jobs = match app.db.tx(|c| waiting(c, kid)) {
        Ok(j) => j,
        Err(e) => return tracing::warn!("nothing to do for kid {kid}: {}", e.1),
    };
    for job in jobs {
        let free = app
            .maker
            .0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .insert(job);
        if !free {
            continue;
        }
        let app = app.clone();
        tokio::spawn(async move {
            let guard = Guard(app.clone(), job);
            let done = match job {
                Job::Kit(id) => think(&app, kid, id).await,
                Job::Part(id) => write(&app, kid, id).await,
                Job::Help(id) => help(&app, kid, id).await,
                Job::Blocks(id) => make_blocks(&app, kid, id).await,
                Job::Level(id) => lay_out(&app, kid, id).await,
            };
            drop(guard);
            match done {
                Ok(()) => {
                    app.changed(kid);
                    // Something may have come in meanwhile.
                    kick(&app, kid);
                }
                // Most likely the child or the part was deleted meanwhile.
                Err(e) => tracing::warn!("{job:?} stopped: {}", e.1),
            }
        });
    }
}

fn pay(app: &App, kid: i64, m: &Meter) -> Api<()> {
    app.db.tx(|c| {
        db::kid(c, kid)?;
        db::add_usage(c, kid, &m.take())
    })
}

/// `Some(reason)` when the check turned it down or couldn't run.
async fn turned_down(app: &App, what: &str, age: u8, made: &str, m: &Meter) -> Option<String> {
    let check = app.model.check_maker(what, age, made, m);
    match ask("maker checker", CHECK_TIMEOUT, check).await {
        Some(v) if v.ok => None,
        Some(v) => Some(v.reason),
        None => Some("The check couldn't run.".into()),
    }
}

/// True when it's safe to go on. A worry pauses the child.
async fn safe(app: &App, kid: i64, text: &str, m: &Meter) -> Api<Option<bool>> {
    let check = app.model.concern(text, m);
    Ok(match ask("safety screen", CHECK_TIMEOUT, check).await {
        None => None,
        Some(None) => Some(true),
        Some(Some(reason)) => {
            app.db.tx(|c| db::raise_flag(c, kid, &reason, text))?;
            app.changed(kid);
            Some(false)
        }
    })
}

/// Works out which parts a game needs.
async fn think(app: &App, kid: i64, id: i64) -> Api<()> {
    let (_, make) = app.db.tx(|c| make_of(c, id))?;
    let job = KitJob {
        idea: make.idea.clone(),
        age: make.age,
        experience: make.experience().into(),
    };
    let m = Meter::default();
    let (fine, kit) = tokio::join!(safe(app, kid, &make.idea, &m), async {
        let mut why: Option<String> = None;
        for _ in 0..TRIES {
            let asked = app.model.kit(&job, why.as_deref(), &m);
            let Some(kit) = ask("kit", KIT_TIMEOUT, asked).await else {
                continue;
            };
            if let Err(e) = kit.check() {
                why = Some(e.0);
                continue;
            }
            let words = serde_json::to_string(&kit).unwrap_or_default();
            match turned_down(app, "a kit of parts for a game", job.age, &words, &m).await {
                None => return Some(kit),
                Some(e) => why = Some(e),
            }
        }
        None
    });
    pay(app, kid, &m)?;
    let kit = kit.filter(|_| matches!(fine, Ok(Some(true))));
    app.db.tx(|c| {
        let (_, mut now) = make_of(c, id)?;
        if now.stage != Stage::Thinking {
            return Ok(());
        }
        now.stage = if kit.is_some() {
            Stage::Choosing
        } else {
            Stage::Stuck
        };
        now.kit = kit;
        save_make(c, id, &now)
    })
}

/// The whole of a part, when only edits to `current` came back.
fn whole_part(text: String, current: &str) -> Result<String, String> {
    let at = text.find("<edit>").unwrap_or(text.len());
    if at == text.len() || text[..at].contains("<about>") {
        return Ok(text);
    }
    let whole = "Send the whole part instead.";
    if current.is_empty() {
        return Err(format!("There's no part to edit yet. {whole}"));
    }
    crate::builds::edited(&text[at..], current, whole)
}

/// One try at one part. Ends with something to test-run, or a problem noted.
async fn write(app: &App, kid: i64, id: i64) -> Api<()> {
    let (job, now) = app.db.tx(|c| {
        let p = get_part(c, id)?;
        let (_, make) = make_of(c, p.make)?;
        let all = parts(c, p.make)?;
        let job = PartJob {
            idea: make.idea.clone(),
            age: make.age,
            view: make.kit.as_ref().map_or(View::Top, |k| k.view),
            name: p.wish.name.clone(),
            looks: p.wish.looks.clone(),
            does: p.wish.does.clone(),
            others: all
                .iter()
                .filter(|o| o.id != id)
                .map(|o| o.wish.name.clone())
                .collect(),
            current: match p.look {
                true => dressed(c, &p)?,
                false => p.made.clone(),
            },
            change: p.change.clone(),
            look: p.look,
            // What the child wrote may already use any of these.
            used: p
                .about()
                .map(|a| a.blocks.into_iter().map(|b| b.id).collect())
                .unwrap_or_default(),
            failed: p.draft.clone(),
            errors: p.errors.clone(),
        };
        Ok((job, p))
    })?;
    app.changed(kid);
    let m = Meter::default();
    let mine = format!("{}\n{}\n{}", job.name, job.looks, job.change);
    let (fine, made) = tokio::join!(
        // The child may have written these. Once is enough.
        async {
            match now.tries {
                0 => safe(app, kid, &mine, &m).await,
                _ => Ok(Some(true)),
            }
        },
        async {
            // Another colour needs no new code. If that isn't enough, or doesn't
            // work out, the large model has a go.
            let small = match now.tries == 0 && job.look {
                true => ask("part tweaker", GLANCE_TIMEOUT, app.model.tweak(&job, &m)).await,
                false => None,
            };
            let text = match small.flatten().and_then(|t| t.apply(&job.current)) {
                Some(text) => text,
                None => {
                    let asked = app.model.part(&job, &m);
                    let Some(text) = ask("part maker", PART_TIMEOUT, asked).await else {
                        return Err((
                            job.failed.clone(),
                            "The last try stopped before it was finished. Keep it simpler."
                                .to_string(),
                        ));
                    };
                    whole_part(text, job.edits()).map_err(|e| (job.failed.clone(), e))?
                }
            };
            let fits = maker::read_part(&text).and_then(|(about, _)| match now.about() {
                Some(old) if job.look => about.same_moves(&old),
                Some(old) => about.still_has(&old, &job.used.iter().cloned().collect()),
                None => about.starts_small(),
            });
            if let Err(e) = fits {
                return Err((text, e.0));
            }
            let what = format!(
                "a part for a game. It should be: {}, {}. {} {}",
                job.name, job.looks, job.does, job.change
            );
            match turned_down(app, &crate::ai::esc(&what), job.age, &text, &m).await {
                None => Ok(text),
                Some(e) => Err((text, e)),
            }
        }
    );
    pay(app, kid, &m)?;
    let fine = fine?;
    app.db.tx(|c| {
        let mut p = get_part(c, id)?;
        if p.status != "writing" {
            return Ok(());
        }
        if fine == Some(false) {
            // Their mentor will talk to them. It can be asked for again.
            p.tries = TRIES - 1;
            return problem(c, &mut p, vec![]);
        }
        match made {
            Ok(text) if fine == Some(true) => {
                p.draft = text;
                p.status = "checking".into();
                save_part(c, &p)
            }
            Ok(_) => problem(c, &mut p, vec!["The check couldn't run.".into()]),
            Err((text, e)) => {
                tracing::info!("part {id} needs another try: {e}");
                p.draft = text;
                problem(c, &mut p, vec![e])
            }
        }
    })
}

/// How many times in a row they've asked without changing their blocks.
fn asked(talk: &[Talk]) -> usize {
    let mine: Vec<_> = talk
        .iter()
        .filter(|t| t.who == "child" && t.status != "flagged")
        .collect();
    let now = mine.last().map(|t| t.said.rev);
    mine.iter()
        .rev()
        .take_while(|t| Some(t.said.rev) == now)
        .count()
}

async fn help(app: &App, kid: i64, id: i64) -> Api<()> {
    let Some((job, asked_id, text)) = app.db.tx(|c| {
        let (_, make) = make_of(c, id)?;
        let talk = talk(c, id)?;
        let Some(ask) = talk.iter().rfind(|t| t.status == "waiting") else {
            return Ok(None);
        };
        let parts: Vec<_> = parts(c, id)?
            .iter()
            .map(|p| {
                let mut says: Vec<String> = p
                    .about()
                    .map(|a| a.blocks.iter().map(|b| b.says.clone()).collect())
                    .unwrap_or_default();
                if p.status == "writing" || p.status == "checking" {
                    says.push("(it's being made or learning something right now)".into());
                }
                (p.wish.name.clone(), says)
            })
            .collect();
        let sent: Vec<_> = talk
            .iter()
            .filter(|t| matches!(t.status.as_str(), "shown" | "waiting"))
            .map(|t| (t.who == "child", t.said.text.clone()))
            .collect();
        let job = HelpJob {
            idea: make.idea.clone(),
            age: make.age,
            experience: make.experience().into(),
            parts,
            blocks: tools(c, id)?.into_iter().map(|t| t.tool.says).collect(),
            game: in_words(c, id)?.0,
            level: play_of(c, id)?
                .0
                .level
                .map_or_else(|| "flat ground".into(), |l| l.tell()),
            seen: ask.said.seen.clone(),
            asked: asked(&talk),
            talk: sent[sent.len().saturating_sub(TALK_SENT)..].to_vec(),
        };
        Ok(Some((job, ask.id, ask.said.text.clone())))
    })?
    else {
        return Ok(());
    };
    let m = Meter::default();
    let mut blocked = vec![];
    // Names and words in their blocks are theirs too.
    let theirs = format!("{text}\n{}", job.game);
    let (fine, help) = tokio::join!(safe(app, kid, &theirs, &m), async {
        let names: Vec<&str> = job.parts.iter().map(|p| p.0.as_str()).collect();
        let mut why: Option<String> = None;
        for _ in 0..TRIES {
            let asked = app.model.help(&job, why.as_deref(), &m);
            let Some(h) = ask("helper", HELP_TIMEOUT, asked).await else {
                continue;
            };
            let words = serde_json::to_string(&h).unwrap_or_default();
            let bad = match h.check(&names) {
                Err(e) => Some(e.0),
                Ok(()) => {
                    let made = format!(
                        "The child wrote: {text}\nTheir blocks:\n{}\nThe helper's reply: {words}",
                        job.game
                    );
                    turned_down(app, "a reply from the helper", job.age, &made, &m).await
                }
            };
            match bad {
                None => return Some(h),
                Some(e) => {
                    blocked.push((h.say.clone(), e.clone()));
                    why = Some(e);
                }
            }
        }
        None
    });
    pay(app, kid, &m)?;
    let fine = fine?;
    app.db.tx(|c| {
        let set = |status: &str| -> Api<()> {
            c.execute(
                "UPDATE talk SET status=?2 WHERE id=?1",
                params![asked_id, status],
            )?;
            Ok(())
        };
        if fine == Some(false) {
            return set("flagged");
        }
        set("shown")?;
        for (say, reason) in &blocked {
            let said = Said {
                text: say.clone(),
                ..Said::default()
            };
            add_talk(c, id, "helper", &said, "blocked", reason)?;
        }
        let Some(h) = help.filter(|_| fine == Some(true)) else {
            let said = Said {
                text: "Sorry, I lost my train of thought. Ask me again in a moment.".into(),
                ..Said::default()
            };
            return add_talk(c, id, "helper", &said, "shown", "no checked reply");
        };
        let ordered = order(c, kid, id, &h.make)?;
        let mut said = Said {
            text: h.say,
            example: h.example,
            made: ordered.clone().unwrap_or_default(),
            ..Said::default()
        };
        if ordered.is_err() {
            said.text = "I can't make any more new things today. Let's see what you can do with the parts you have. What would you like to try?".into();
        }
        add_talk(c, id, "helper", &said, "shown", "")
    })
}

/// Puts the helper's order on the list. `Err` when there have been too many.
fn order(c: &Connection, kid: i64, make: i64, o: &Order) -> Api<Result<String, ()>> {
    if o.what == New::Nothing {
        return Ok(Ok(String::new()));
    }
    if o.what == New::Blocks {
        let feature = o.does.trim();
        if feature.is_empty() || features(c, make)?.iter().any(on_its_way) {
            return Ok(Ok(String::new()));
        }
        if many_features(c, kid)? || tools(c, make)?.len() >= MAX_TOOLS {
            return Ok(Err(()));
        }
        add_feature(c, make, "helper", feature, 0)?;
        return Ok(Ok("blocks".into()));
    }
    if o.what == New::Level {
        if levels(c, make)?.iter().any(|l| l.status == "waiting") {
            return Ok(Ok(String::new()));
        }
        return Ok(add_level(c, kid, make, "helper", &o.does)?.map(|()| "a level".into()));
    }
    if jobs_today(c, kid)? >= DAILY_PARTS {
        return Ok(Err(()));
    }
    if o.what == New::Part {
        let wish = KitPart {
            name: o.part.trim().into(),
            icon: o.icon.clone(),
            looks: o.looks.clone(),
            does: o.does.clone(),
            places: vec![Spot {
                x: 3.0,
                y: 3.0,
                direction: 0.0,
            }],
        };
        add_part(c, kid, make, &wish, "")?;
        return Ok(Ok(wish.name));
    }
    let all = parts(c, make)?;
    let Some(p) = all
        .into_iter()
        .find(|p| p.wish.name.trim().eq_ignore_ascii_case(o.part.trim()))
    else {
        return Ok(Ok(String::new()));
    };
    let name = p.wish.name.clone();
    if p.status == "ready" {
        change_part(c, kid, p, &o.does, o.what == New::Look)?;
    }
    Ok(Ok(name))
}

// ---- for mentors ----

/// Everything about a child's games. `with_files` adds the parts' code.
pub fn detail(c: &Connection, kid: i64, with_files: bool) -> Api<Vec<Value>> {
    let mut out = vec![];
    for (id, opened, m) in makes(c, kid)? {
        let (words, ideas) = in_words(c, id)?;
        let parts = parts(c, id)?;
        let mut shown = json!(parts);
        for (v, p) in shown.as_array_mut().into_iter().flatten().zip(&parts) {
            v["key"] = json!(p.key());
            v["about"] = json!(p.about());
            if with_files {
                v["file"] = json!(p.made);
            }
        }
        let mut v = json!({
            "id": id, "opened": opened, "title": m.title(), "make": m, "blocks": words, "ideas": ideas,
            "parts": shown, "talk": talk(c, id)?, "asks": features(c, id)?, "tools": show_tools(&tools(c, id)?),
        });
        v["level"] = json!(play_of(c, id)?.0.level.map(|l| l.tell()));
        v["levels"] = levels(c, id)?
            .iter()
            .map(|l| json!({"id": l.id, "who": l.who, "text": l.text, "status": l.status}))
            .collect();
        if with_files {
            v["notes"] = json!(notes(c, id)?);
            v["play"] = json!(play_of(c, id)?.0);
        }
        out.push(v);
    }
    Ok(out)
}

/// What a mentor needs to play a child's game.
pub fn whole(c: &Connection, id: i64) -> Api<Value> {
    let (_, m) = make_of(c, id)?;
    let all = parts(c, id)?;
    let play = play_of(c, id)?.0;
    let parts = all
        .iter()
        .filter(|p| !p.made.is_empty())
        .map(|p| {
            let mut v = code(p)?["made"].clone();
            v["key"] = json!(p.key());
            v["name"] = json!(p.wish.name);
            Ok(v)
        })
        .collect::<Api<Vec<_>>>()?;
    Ok(
        json!({"kit": m.kit, "parts": parts, "tools": show_tools(&tools(c, id)?), "notes": notes(c, id)?, "play": play}),
    )
}
