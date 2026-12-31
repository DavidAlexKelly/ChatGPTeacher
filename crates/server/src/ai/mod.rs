//! What the app asks of an AI, and the two things that can answer: Claude, or
//! the scripted demo.

pub mod claude;
pub mod demo;
pub mod skills;

use crate::db::Turn;
use async_trait::async_trait;
use club_core::{
    course::{Course, Lesson},
    level::{Edits, Level, Plan, Thing},
    maker::{About, Help, Kit, Place, Touch, View, read_part, write_part},
    tools::{Tool, Toolkit},
};
use std::{
    collections::BTreeMap,
    sync::{Mutex, PoisonError},
};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Role {
    /// The child, or the app telling the teacher what happened.
    Child,
    /// The teacher's own past replies, as JSON.
    Teacher,
}

/// Everything one reply from the teacher needs. No names.
#[derive(Debug, Clone)]
pub struct TeachJob {
    /// The conversation, oldest first, ending with what to reply to. Earlier
    /// messages never change, so they can be cached.
    pub messages: Vec<(Role, String)>,
    /// The facts right now: brief, plan, memory, notes. Changes every time.
    pub details: String,
    /// The same facts for the scripted demo, which can't read.
    pub course: Course,
    pub turns: Vec<Turn>,
}

#[derive(Debug, Clone)]
pub struct BuildJob {
    /// `demo`, `early`, `reward` or `change`.
    pub kind: String,
    pub instructions: String,
    pub age: u8,
    pub title: String,
    /// The file to start from. Empty for a new one.
    pub html: String,
    /// The lines in `html` the child has learned about and can change.
    pub core: String,
    /// `html` is this same piece, begun before the child had made their choices.
    pub begun: bool,
    /// Lines the child changed since it was begun, before and after.
    pub keep: Vec<(String, String)>,
    /// What went wrong with `html`, when it's a failed try.
    pub errors: Vec<String>,
    /// The ready-made systems to give it the guides for.
    pub kits: Vec<String>,
}

/// Maker: which parts would this game need?
#[derive(Debug, Clone)]
pub struct KitJob {
    pub idea: String,
    pub age: u8,
    pub experience: String,
}

/// Maker: one part to make, or to change.
#[derive(Debug, Clone)]
pub struct PartJob {
    pub idea: String,
    pub age: u8,
    pub view: View,
    pub name: String,
    pub looks: String,
    pub does: String,
    /// What else is in the game.
    pub others: Vec<String>,
    /// The part as it is now, when it's being changed.
    pub current: String,
    /// The new thing it should do, or how it should look.
    pub change: String,
    /// `change` is about its looks, its shape or what counts as touching it.
    pub look: bool,
    /// Its blocks that the child is using.
    pub used: Vec<String>,
    /// The last try, and what went wrong with it.
    pub failed: String,
    pub errors: Vec<String>,
}

impl PartJob {
    /// What edits are made to: the last try, unless it was cut off.
    pub fn edits(&self) -> &str {
        if !self.errors.is_empty() && self.failed.contains("</code>") {
            &self.failed
        } else {
            &self.current
        }
    }
}

/// Maker: a level, or a change to the one there is.
#[derive(Debug, Clone)]
pub struct LevelJob {
    pub idea: String,
    pub age: u8,
    pub view: View,
    /// The child's things that are ready.
    pub things: Vec<(String, About)>,
    /// Where they are now, by name.
    pub places: Vec<(String, Place)>,
    pub level: Option<Level>,
    /// What the child has joined up so far, in words.
    pub game: String,
    pub wanted: String,
    /// What the library has that suits it, when somebody has looked.
    pub picks: Option<Picks>,
    /// The last try, which didn't pass. Changes are made to that.
    pub tried: Option<Plan>,
}

impl LevelJob {
    /// The level they have, as a plan. None while the ground is empty.
    pub fn now(&self) -> Option<Plan> {
        Some(Plan {
            say: String::new(),
            level: self.level.clone()?,
            things: self
                .places
                .iter()
                // One that's still being made can't be put anywhere yet.
                .filter(|(name, _)| self.things.iter().any(|(n, _)| n == name))
                .map(|(name, p)| Thing {
                    name: name.clone(),
                    x: p.x,
                    y: p.y,
                    height: p.height,
                    direction: p.direction,
                })
                .collect(),
            left_out: vec![],
        })
    }
}

/// What a small model found in the library for a level.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Picks {
    /// Kinds, and whole families of them.
    pub kinds: Vec<String>,
    /// What the child asked for that the library doesn't seem to have.
    pub missing: Vec<String>,
}

/// What a small model makes of a level before a large one is asked.
#[derive(Debug, Clone, Default)]
pub struct Glance {
    pub picks: Picks,
    /// The whole change, when it's small enough to do at once.
    pub edits: Option<Edits>,
}

/// A change to a part that needs no new code. What's empty stays as it is.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Tweak {
    pub summary: String,
    pub colours: BTreeMap<String, String>,
    pub solid: Option<bool>,
    pub falls: Option<bool>,
    pub touch: Option<Vec<Touch>>,
}
impl Tweak {
    /// The part with this done, or nothing when it can't be or does nothing.
    pub fn apply(self, part: &str) -> Option<String> {
        let (old, code) = read_part(part).ok()?;
        let mut about = old.clone();
        for (name, colour) in self.colours {
            *about.colours.get_mut(&name)? = colour;
        }
        about.solid = self.solid.unwrap_or(about.solid);
        about.falls = self.falls.unwrap_or(about.falls);
        about.touch = self.touch.unwrap_or(about.touch);
        if about == old {
            return None;
        }
        if !self.summary.trim().is_empty() {
            about.summary = self.summary;
        }
        let part = write_part(&about, &code);
        read_part(&part).ok().map(|_| part)
    }
}

/// Maker: blocks for something a child would like in their game.
#[derive(Debug, Clone)]
pub struct BlocksJob {
    pub idea: String,
    pub age: u8,
    pub view: View,
    pub parts: Vec<(String, Option<About>)>,
    /// The id of each block they have, and what it says.
    pub have: Vec<(String, String)>,
    /// What those blocks keep track of.
    pub memory: Vec<String>,
    /// What the child has joined up so far, in words.
    pub game: String,
    pub wanted: Wanted,
    /// The last try, and what went wrong with it, by block.
    pub failed: Option<(Toolkit, BTreeMap<String, String>)>,
}
#[derive(Debug, Clone)]
pub enum Wanted {
    /// The first few, for a new game.
    Start,
    Feature(String),
    /// A block of theirs, and how it went wrong.
    Mend(Tool, String),
}
impl Wanted {
    pub fn in_words(&self) -> String {
        match self {
            Wanted::Start => "the first few blocks for a new game".into(),
            Wanted::Feature(t) => format!("the child described this: {}", esc(t)),
            Wanted::Mend(t, _) => format!("mending the block {:?}", t.says),
        }
    }
}

/// Maker: the child wrote to the helper.
#[derive(Debug, Clone)]
pub struct HelpJob {
    pub idea: String,
    pub age: u8,
    pub experience: String,
    /// Each part, and what its own blocks say.
    pub parts: Vec<(String, Vec<String>)>,
    /// What the blocks made for them say.
    pub blocks: Vec<String>,
    /// The child's blocks, in words.
    pub game: String,
    /// What the level is like, in words.
    pub level: String,
    /// What happened when they last played it.
    pub seen: String,
    /// The conversation so far, oldest first. True for the child.
    pub talk: Vec<(bool, String)>,
    /// How many times they've asked since they last changed anything.
    pub asked: usize,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Verdict {
    pub ok: bool,
    pub reason: String,
}

/// Tokens one request used.
#[derive(Debug, Clone)]
pub struct Used {
    pub model: String,
    pub input: i64,
    pub cached: i64,
    pub output: i64,
}

/// Collects what a piece of work used, even when some of it fails.
#[derive(Debug, Default)]
pub struct Meter(Mutex<Vec<Used>>);

impl Meter {
    pub fn add(&self, u: Used) {
        self.0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .push(u);
    }
    pub fn take(&self) -> Vec<Used> {
        std::mem::take(&mut self.0.lock().unwrap_or_else(PoisonError::into_inner))
    }
}

/// The AI couldn't give a usable answer. Callers always have a safe fallback.
#[derive(Debug)]
pub struct AiError(pub String);

impl std::fmt::Display for AiError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

pub type AiResult<T> = Result<T, AiError>;

#[async_trait]
pub trait Model: Send + Sync {
    /// `rejected` is an earlier reply and why it was turned down.
    async fn teach(
        &self,
        job: &TeachJob,
        rejected: Option<(&Lesson, &str)>,
        m: &Meter,
    ) -> AiResult<Lesson>;
    async fn check(&self, job: &TeachJob, lesson: &Lesson, m: &Meter) -> AiResult<Verdict>;
    /// `Some(reason)` when a mentor should know about this text.
    async fn concern(&self, text: &str, m: &Meter) -> AiResult<Option<String>>;
    /// Which ready-made systems would save the builder work on this piece. It
    /// only saves money, so none is always a fine answer.
    async fn pick_kits(&self, _job: &BuildJob, _m: &Meter) -> AiResult<Vec<String>> {
        Ok(vec![])
    }
    /// The builder's raw text. `on_text` gets each piece as it's written.
    async fn build(
        &self,
        job: &BuildJob,
        on_text: &(dyn Fn(&str) + Send + Sync),
        m: &Meter,
    ) -> AiResult<String>;
    async fn check_build(&self, job: &BuildJob, html: &str, m: &Meter) -> AiResult<Verdict>;

    // Maker. `rejected` says what was wrong with the last answer.
    async fn kit(&self, job: &KitJob, rejected: Option<&str>, m: &Meter) -> AiResult<Kit>;
    /// The part maker's raw text.
    async fn part(&self, job: &PartJob, m: &Meter) -> AiResult<String>;
    /// Looks a level over first. It only saves money, so nothing is a fine answer.
    async fn glance(&self, _job: &LevelJob, _m: &Meter) -> AiResult<Glance> {
        Ok(Glance::default())
    }
    /// A small change to how a part is, if that's all it needs. The same goes
    /// for this.
    async fn tweak(&self, _job: &PartJob, _m: &Meter) -> AiResult<Option<Tweak>> {
        Ok(None)
    }
    async fn level(&self, job: &LevelJob, rejected: Option<&str>, m: &Meter) -> AiResult<Edits>;
    async fn blocks(&self, job: &BlocksJob, rejected: Option<&str>, m: &Meter)
    -> AiResult<Toolkit>;
    async fn help(&self, job: &HelpJob, rejected: Option<&str>, m: &Meter) -> AiResult<Help>;
    /// Checks anything made for Maker before a child sees it.
    async fn check_maker(&self, what: &str, age: u8, made: &str, m: &Meter) -> AiResult<Verdict>;
}

/// Keeps a kid's text from closing the tags it is wrapped in.
pub fn esc(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}
