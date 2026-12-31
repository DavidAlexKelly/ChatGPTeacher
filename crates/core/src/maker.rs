//! Maker: the AI makes the things in a game and blocks for what they can do, and
//! the child joins the blocks up. This decides what a proper part and a proper
//! set of blocks look like, and tells the helper and the mentor what the child
//! has built. `tools.rs` has the rules for the blocks the AI makes.

use crate::{
    RuleError,
    level::{Before, Level},
    text::word_count,
    tools::{Takes, Tool},
    variables::Variable,
};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, BTreeSet},
    sync::OnceLock,
};

pub(crate) type Rule<T = ()> = Result<T, RuleError>;
pub(crate) fn no<T>(why: impl Into<String>) -> Rule<T> {
    Err(RuleError(why.into()))
}

pub const MAX_PARTS: usize = 12;
/// What a kit starts with. More than this is as bad as a blank page.
const KIT_PARTS: usize = 5;
const PART_BLOCKS: usize = 4;
/// After the child has asked for more.
const GROWN_BLOCKS: usize = 14;
const SAYS_WORDS: usize = 9;
const MAX_CODE: usize = 60_000;
pub(crate) const MAX_PLACES: usize = 80;
const MAX_BLOCKS: usize = 1500;
pub(crate) const FARTHEST: f64 = 200.0;
/// A part can be made of a few boxes to bump into.
const MAX_TOUCH: usize = 8;

// ---- the kit: which parts a game needs ----

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub enum View {
    /// 3D, seen from behind, above or through somebody's eyes.
    #[serde(rename = "3d")]
    ThreeD,
    /// Flat, seen from the side, with ground to stand on.
    #[serde(rename = "side")]
    Side,
    /// Flat, seen from above.
    #[serde(rename = "top")]
    Top,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Spot {
    pub x: f64,
    pub y: f64,
    /// Degrees. 0 is up or away, 90 is right.
    pub direction: f64,
}

/// A part the child adds has neither, but the AI must give both.
fn needs_all(schema: &mut schemars::Schema) {
    if let Some(all) = schema.get_mut("required").and_then(|r| r.as_array_mut()) {
        all.extend(["does".into(), "places".into()]);
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[schemars(transform = needs_all)]
pub struct KitPart {
    /// One or two words, such as "Kart".
    pub name: String,
    /// One emoji.
    pub icon: String,
    /// What it looks like, in one sentence. The child can change it.
    pub looks: String,
    /// The few things it can do, for whoever makes it.
    #[serde(default)]
    pub does: String,
    /// Where each one starts.
    #[serde(default)]
    pub places: Vec<Spot>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Kit {
    pub title: String,
    pub view: View,
    /// The colour of the sky, such as "#9fd8ff".
    pub sky: String,
    /// The colour of the ground, such as "#69b862".
    pub ground: String,
    pub parts: Vec<KitPart>,
    /// Things the child could try to make, easiest first.
    pub ideas: Vec<String>,
}

pub(crate) fn is_colour(s: &str) -> bool {
    s.len() == 7 && s.starts_with('#') && s[1..].chars().all(|c| c.is_ascii_hexdigit())
}

pub fn check_name(name: &str) -> Rule {
    let n = name.trim().chars().count();
    if n == 0 || n > 24 {
        return no("Give each part a name of 1 to 24 letters.");
    }
    Ok(())
}

impl KitPart {
    pub fn check(&self) -> Rule {
        check_name(&self.name)?;
        if self.looks.trim().is_empty() {
            return no(format!("Say what {} looks like.", self.name.trim()));
        }
        if self.looks.chars().count() > 300 || self.does.chars().count() > 400 {
            return no(format!("Keep what you say about {} shorter.", self.name));
        }
        if self.places.len() > 12
            || self
                .places
                .iter()
                .any(|p| p.x.abs() > FARTHEST || p.y.abs() > FARTHEST)
        {
            return no(format!(
                "Give {} at most 12 places, none further out than {FARTHEST}.",
                self.name
            ));
        }
        Ok(())
    }
}

/// Every part needs a name of its own, because blocks go by it.
pub fn check_names<'a>(names: impl Iterator<Item = &'a str>) -> Rule {
    let mut seen = BTreeSet::new();
    for n in names {
        if !seen.insert(n.trim().to_lowercase()) {
            return no(format!("There are two parts called {}.", n.trim()));
        }
    }
    Ok(())
}

impl Kit {
    pub fn check(&self) -> Rule {
        if self.title.trim().is_empty() || self.title.chars().count() > 40 {
            return no("The title needs 1 to 40 letters.");
        }
        if !is_colour(&self.sky) || !is_colour(&self.ground) {
            return no("sky and ground must be colours like #9fd8ff.");
        }
        if !(2..=KIT_PARTS).contains(&self.parts.len()) {
            return no(format!("A kit has 2 to {KIT_PARTS} parts."));
        }
        for p in &self.parts {
            p.check()?;
            if p.places.is_empty() {
                return no(format!("{} needs at least one place.", p.name));
            }
        }
        check_names(self.parts.iter().map(|p| p.name.as_str()))?;
        if !(3..=6).contains(&self.ideas.len()) || self.ideas.iter().any(|i| word_count(i) > 16) {
            return no("Give 3 to 6 ideas, each under 16 words.");
        }
        Ok(())
    }
}

// ---- a part ----

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Gives {
    /// Does something.
    Do,
    /// Yes or no.
    Ask,
    Number,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Start {
    Number(f64),
    Word(String),
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Input {
    pub name: String,
    pub start: Start,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub min: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max: Option<f64>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub options: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PartBlock {
    pub id: String,
    /// What it says, with each input as `[name]`.
    pub says: String,
    pub kind: Gives,
    /// Meant to be run again and again, such as while a key is held.
    #[serde(default)]
    pub held: bool,
    #[serde(default)]
    pub inputs: Vec<Input>,
    #[serde(default)]
    pub tip: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Size {
    pub wide: f64,
    pub long: f64,
    pub tall: f64,
}

/// A box that counts as touching a part, from the middle of its feet.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[schemars(transform = crate::level::all_of_it)]
pub struct Touch {
    #[serde(default)]
    pub x: f64,
    /// Towards its front.
    #[serde(default)]
    pub y: f64,
    /// How high its bottom is.
    #[serde(default)]
    pub height: f64,
    pub wide: f64,
    pub long: f64,
    pub tall: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Turns {
    Spin,
    Flip,
    Never,
}

/// Everything about a part except its code.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct About {
    pub summary: String,
    pub size: Size,
    /// What counts as touching it, when that isn't all of its size.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub touch: Vec<Touch>,
    #[serde(default)]
    pub colours: BTreeMap<String, String>,
    #[serde(default)]
    pub solid: bool,
    #[serde(default)]
    pub falls: bool,
    #[serde(default)]
    pub ground: bool,
    #[serde(default = "spins")]
    pub turns: Turns,
    /// How it feels when it's moved, such as "boat". Empty moves exactly as
    /// it's told. The engine knows them as `FEELS`, in app/kits/vehicle.js.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub moves: String,
    #[serde(default)]
    pub blocks: Vec<PartBlock>,
}
fn spins() -> Turns {
    Turns::Spin
}

pub(crate) fn is_id(s: &str) -> bool {
    (1..=24).contains(&s.len())
        && s.starts_with(|c: char| c.is_ascii_lowercase())
        && s.chars().all(|c| c.is_ascii_alphanumeric())
}

/// The `[names]` in a block's words, in order.
pub(crate) fn slots(says: &str) -> Vec<&str> {
    says.split('[')
        .skip(1)
        .filter_map(|s| s.split_once(']').map(|(n, _)| n))
        .collect()
}

/// The ways a part can feel when it's moved. The same list as `FEELS` in
/// app/kits/vehicle.js.
pub const FEELS: &[&str] = &[
    "car",
    "drift",
    "truck",
    "hoverboat",
    "boat",
    "sled",
    "floaty",
    "heavy",
    "bouncy",
];

/// Words that mean a block decides when, or keeps the score. That's the
/// child's job.
const TOO_MUCH: &[&str] = &[
    "when", "whenever", "if", "unless", "score", "win", "wins", "lose", "lap", "laps", "wasd",
    "key", "keys", "arrow", "arrows", "press", "pressed",
];

impl About {
    pub fn check(&self) -> Rule {
        if self.summary.trim().is_empty() || self.summary.chars().count() > 240 {
            return no("The summary needs one or two short sentences.");
        }
        for (what, n) in [
            ("wide", self.size.wide),
            ("long", self.size.long),
            ("tall", self.size.tall),
        ] {
            if !(0.05..=150.0).contains(&n) {
                return no(format!("size.{what} must be from 0.05 to 150."));
            }
        }
        if self.touch.len() > MAX_TOUCH {
            return no(format!("Give at most {MAX_TOUCH} boxes in touch."));
        }
        let near = 1.5 * self.size.wide.max(self.size.long).max(self.size.tall) + 1.0;
        for t in &self.touch {
            if [t.wide, t.long, t.tall]
                .iter()
                .any(|n| !(0.05..=150.0).contains(n))
                || [t.x, t.y, t.height]
                    .iter()
                    .any(|n| n.is_nan() || n.abs() > near)
            {
                return no(
                    "Every box in touch needs wide, long and tall from 0.05 to 150, and must be on the part.",
                );
            }
        }
        if self.colours.len() > 6
            || self
                .colours
                .iter()
                .any(|(n, c)| n.is_empty() || n.len() > 20 || !is_colour(c))
        {
            return no("Give at most 6 colours, each like #e5383b.");
        }
        if !self.moves.is_empty() && !FEELS.contains(&self.moves.as_str()) {
            return no(format!(
                "\"moves\" must be one of {}, or left out.",
                FEELS.join(", ")
            ));
        }
        if self.blocks.len() > GROWN_BLOCKS {
            return no(format!("Keep a part to {GROWN_BLOCKS} moves."));
        }
        let mut ids = BTreeSet::new();
        for b in &self.blocks {
            let bad = |why: &str| no(format!("The block {:?}: {why}", b.id));
            if !is_id(&b.id) || !ids.insert(&b.id) {
                return bad("needs an id of its own, such as speedUp.");
            }
            if b.says.trim().is_empty() || word_count(&b.says) > SAYS_WORDS {
                return bad("says must be 1 to 9 words.");
            }
            if b.tip.chars().count() > 160 {
                return bad("keep the tip to one short sentence.");
            }
            let mut plain = b.says.clone();
            for s in slots(&b.says) {
                plain = plain.replace(&format!("[{s}]"), " ");
            }
            if let Some(w) = crate::text::words(&plain)
                .iter()
                .find(|w| TOO_MUCH.contains(&w.as_str()))
            {
                return bad(&format!(
                    "it says {w:?}. A move does one thing. When to do it, and keeping score, are for the child to make."
                ));
            }
            let mut names: Vec<&str> = b.inputs.iter().map(|i| i.name.as_str()).collect();
            let mut used = slots(&b.says);
            names.sort_unstable();
            used.sort_unstable();
            if names != used {
                return bad("each input must be in says once, as [name].");
            }
            if b.inputs.len() > 3 {
                return bad("at most 3 inputs.");
            }
            for i in &b.inputs {
                if !is_id(&i.name) {
                    return bad("an input's name must be like amount.");
                }
                match &i.start {
                    Start::Word(w) => {
                        if i.options.len() < 2 || i.options.len() > 8 || !i.options.contains(w) {
                            return bad("a choice needs 2 to 8 options, and start must be one.");
                        }
                    }
                    Start::Number(n) => {
                        let (min, max) = (i.min.unwrap_or(0.0), i.max.unwrap_or(100.0));
                        if !i.options.is_empty() || min >= max || !(min..=max).contains(n) {
                            return bad("a number needs min below max, and start between them.");
                        }
                    }
                }
            }
        }
        Ok(())
    }

    /// Whether it does just what it did before. A new look never changes that.
    pub fn same_moves(&self, old: &About) -> Rule {
        self.still_has(old, &old.blocks.iter().map(|b| b.id.clone()).collect())?;
        match self
            .blocks
            .iter()
            .find(|b| !old.blocks.iter().any(|o| o.id == b.id))
        {
            Some(b) => no(format!(
                "This is a new look, so it can't bring the new move {:?}. Leave that out.",
                b.id
            )),
            None => Ok(()),
        }
    }

    /// Whether blocks the child already uses would still work with this.
    pub fn still_has(&self, old: &About, used: &BTreeSet<String>) -> Rule {
        for id in used {
            let find = |a: &About| a.blocks.iter().find(|b| b.id == *id).cloned();
            let Some(was) = find(old) else { continue };
            let inputs =
                |b: &PartBlock| b.inputs.iter().map(|i| i.name.clone()).collect::<Vec<_>>();
            if !find(self).is_some_and(|b| b.kind == was.kind && inputs(&b) == inputs(&was)) {
                return no(format!(
                    "The child is using the block {id:?}. Keep it, with the same kind and inputs."
                ));
            }
        }
        Ok(())
    }
}

/// Code with its comments and strings blanked out.
pub(crate) fn bare(code: &str) -> String {
    let c: Vec<char> = code.chars().collect();
    let mut out = String::with_capacity(code.len());
    let mut i = 0;
    while i < c.len() {
        match (c[i], c.get(i + 1)) {
            ('/', Some('/')) => {
                while i < c.len() && c[i] != '\n' {
                    i += 1;
                }
            }
            ('/', Some('*')) => {
                i += 2;
                while i < c.len() && !(c[i] == '*' && c.get(i + 1) == Some(&'/')) {
                    i += 1;
                }
                i += 2;
            }
            (q @ ('"' | '\''), _) => {
                i += 1;
                while i < c.len() && c[i] != q && c[i] != '\n' {
                    i += if c[i] == '\\' { 2 } else { 1 };
                }
                i += 1;
                out.push_str("\"\"");
            }
            (x, _) => {
                out.push(x);
                i += 1;
            }
        }
    }
    out
}

impl About {
    /// A new part starts small.
    pub fn starts_small(&self) -> Rule {
        if self.blocks.len() > PART_BLOCKS {
            return no(format!(
                "That's {} moves. A new part has {PART_BLOCKS} or fewer.",
                self.blocks.len()
            ));
        }
        Ok(())
    }
}

/// Ways a part could reach past itself and take over the game.
const OUTSIDE: &[&str] = &[
    "window",
    "document",
    "globalThis",
    "self",
    "top",
    "parent",
    "frames",
    "location",
    "navigator",
    "addEventListener",
    "postMessage",
    "setTimeout",
    "setInterval",
    "requestAnimationFrame",
    "queueMicrotask",
    "fetch",
    "XMLHttpRequest",
    "WebSocket",
    "Worker",
    "localStorage",
    "sessionStorage",
    "indexedDB",
    "eval",
    "Function",
    "constructor",
    "import",
    "AudioContext",
    "makerPeek",
];

fn check_code(code: &str) -> Rule {
    if code.len() > MAX_CODE {
        return no("The code is too long. Keep a part under 60 kB.");
    }
    if !bare(code).contains("export default") {
        return no("The code must start its part with `export default {`.");
    }
    stays_inside(code)
}

/// Turns down code that names anything of the page it runs in.
pub(crate) fn stays_inside(code: &str) -> Rule {
    let code = bare(code);
    let chars: Vec<char> = code.chars().collect();
    let is_word = |c: char| c.is_alphanumeric() || c == '_' || c == '$';
    let mut i = 0;
    while i < chars.len() {
        if !is_word(chars[i]) {
            i += 1;
            continue;
        }
        let from = i;
        while i < chars.len() && is_word(chars[i]) {
            i += 1;
        }
        let word: String = chars[from..i].iter().collect();
        let mine =
            from > 0 && chars[from - 1] == '.' && chars.get(from.wrapping_sub(2)) != Some(&'.');
        let next = chars[i..].iter().find(|c| !c.is_whitespace());
        // `parts.top` and `{ top: 1 }` are the part's own names.
        let reaches = matches!(next, Some('.' | '[' | '(' | '?'));
        if OUTSIDE.contains(&word.as_str()) && ((reaches && !mine) || word == "constructor") {
            return no(format!(
                "The code uses `{word}`. It only gets what the instructions say it gets."
            ));
        }
    }
    Ok(())
}

fn section<'a>(text: &'a str, tag: &str) -> Option<&'a str> {
    let (open, close) = (format!("<{tag}>"), format!("</{tag}>"));
    let from = text.find(&open)? + open.len();
    let to = text.rfind(&close)?;
    (from <= to).then(|| text[from..to].trim())
}

/// A part as the part maker sends it.
pub fn write_part(about: &About, code: &str) -> String {
    let about = serde_json::to_string_pretty(about).unwrap_or_default();
    format!("<about>\n{about}\n</about>\n<code>\n{code}\n</code>")
}

/// Reads what the part maker sent, or says what's wrong in words it can act on.
pub fn read_part(text: &str) -> Rule<(About, String)> {
    let Some(code_at) = text.find("<code>") else {
        return no("There's no <code>.");
    };
    let Some(about) = section(&text[..code_at], "about") else {
        return no("There's no <about> before the code.");
    };
    let Some(code) = section(&text[code_at..], "code") else {
        return no("The code was cut off: there's no </code>.");
    };
    let about: About =
        serde_json::from_str(about).map_err(|e| RuleError(format!("<about> isn't right: {e}")))?;
    about.check()?;
    check_code(code)?;
    Ok((about, code.into()))
}

// ---- the child's blocks ----

/// How long the words in a block from an older game can be.
const MAX_TEXT: usize = 160;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Value {
    Block(Box<Block>),
    Yes(bool),
    Number(f64),
    Word(String),
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Block {
    pub id: String,
    pub op: String,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub with: BTreeMap<String, Value>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub sub: BTreeMap<String, Vec<Block>>,
}

impl Block {
    fn word(&self, slot: &str) -> &str {
        match self.with.get(slot) {
            Some(Value::Word(w)) => w,
            _ => "",
        }
    }
    /// What the child wrote in it, in games from when effects were words.
    pub fn text(&self) -> &str {
        self.word("text").trim()
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Stack {
    #[serde(default)]
    pub x: f64,
    #[serde(default)]
    pub y: f64,
    pub blocks: Vec<Block>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Place {
    pub id: String,
    pub part: String,
    pub x: f64,
    pub y: f64,
    /// How far above the land it starts, in 3D.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub height: f64,
    #[serde(default)]
    pub direction: f64,
}
fn is_zero(n: &f64) -> bool {
    *n == 0.0
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Named {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Look {
    #[serde(default)]
    pub colours: BTreeMap<String, String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub size: Option<f64>,
    /// The part's look these colours were picked for. See `Part::styled`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub style: Option<i64>,
}

/// How the child has set something the game remembers.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Setting {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub start: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub show: Option<bool>,
}

/// The game as the child has put it together. Everything in it is theirs.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Play {
    #[serde(default)]
    pub places: Vec<Place>,
    /// The parts that have been put in the game once, so they aren't again.
    #[serde(default)]
    pub placed: BTreeSet<String>,
    /// One board of blocks for the whole game.
    #[serde(default)]
    pub board: Vec<Stack>,
    #[serde(default)]
    pub tricks: Vec<Named>,
    #[serde(default)]
    pub looks: BTreeMap<String, Look>,
    /// How what the game remembers has been set, such as `p3.health` or
    /// `game.score`.
    #[serde(default)]
    pub memory: BTreeMap<String, Setting>,
    /// The variables the child made.
    #[serde(default)]
    pub variables: Vec<Variable>,
    /// Ideas they've ticked off.
    #[serde(default)]
    pub done: Vec<usize>,
    /// None is flat ground with nothing on it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub level: Option<Level>,
    /// The newest level that has been put in the game once, so it isn't again.
    #[serde(default)]
    pub levelled: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub before: Option<Before>,
    /// How games were kept before there was one board. See `old.rs`.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub(crate) scripts: BTreeMap<String, Vec<Stack>>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub(crate) vars: Vec<Named>,
}

/// Our own blocks. The app reads the same list, so they can't drift apart.
#[derive(Debug, Deserialize)]
pub(crate) struct Ours {
    op: String,
    pub(crate) kind: String,
    pub(crate) says: String,
    #[serde(default, rename = "in")]
    pub(crate) inputs: BTreeMap<String, serde_json::Value>,
    #[serde(default)]
    often: String,
}
pub(crate) type List = BTreeMap<String, Ours>;

pub(crate) fn read_list(json: &str) -> List {
    let list: Vec<Ours> = serde_json::from_str(json).unwrap_or_default();
    list.into_iter().map(|o| (o.op.clone(), o)).collect()
}
fn ours() -> &'static List {
    static ALL: OnceLock<List> = OnceLock::new();
    ALL.get_or_init(|| read_list(include_str!("../../../app/src/maker/blocks.json")))
}

/// A part as blocks know it: its key, its name, and what it can do.
pub struct Known<'a> {
    pub key: String,
    pub name: &'a str,
    pub about: Option<&'a About>,
}

/// A block the AI made, as the board knows it: `t12`.
pub struct Made {
    pub op: String,
    pub tool: Tool,
}

/// Whether an op could be one of the generated ones. `t12` is a block the AI
/// made, `p3.wobble` a part's own move, and `v.health` and `g.score` read what
/// the game remembers.
fn is_made(op: &str) -> bool {
    let number = |s: &str| !s.is_empty() && s.len() < 12 && s.bytes().all(|b| b.is_ascii_digit());
    match op.split_once('.') {
        Some(("v" | "g", name)) => is_id(name),
        Some((p, id)) => p.strip_prefix('p').is_some_and(number) && is_id(id),
        None => op.strip_prefix('t').is_some_and(number),
    }
}

/// What the child typed into a block. The rest of its words were picked.
fn typed(b: &Block) -> Vec<&str> {
    let mut out = vec![b.text()];
    for (slot, i) in ours().get(&b.op).iter().flat_map(|o| &o.inputs) {
        if i["type"] == "any" {
            out.push(b.word(slot).trim());
        }
    }
    out
}

fn each<'a>(b: &'a Block, f: &mut dyn FnMut(&'a Block)) {
    f(b);
    for v in b.with.values() {
        if let Value::Block(b) = v {
            each(b, f);
        }
    }
    b.sub.values().flatten().for_each(|b| each(b, f));
}

/// Fills in the `[slots]` of what a block says. `named` turns what's picked
/// from a menu into words.
pub(crate) fn fill(
    says: &str,
    b: &Block,
    ask: &dyn Fn(&Block) -> String,
    named: &dyn Fn(&str, &str) -> String,
) -> String {
    let mut out = says.to_string();
    for slot in slots(says) {
        let text = match b.with.get(slot) {
            None => "(empty)".into(),
            Some(Value::Block(b)) => format!("({})", ask(b)),
            Some(Value::Yes(y)) => if *y { "yes" } else { "no" }.into(),
            Some(Value::Number(n)) => n.to_string(),
            Some(Value::Word(w)) => named(slot, w),
        };
        out = out.replacen(&format!("[{slot}]"), &text, 1);
    }
    out
}

impl Play {
    fn all(&self) -> Vec<&Block> {
        let mut out = vec![];
        for b in self.board.iter().flat_map(|s| &s.blocks) {
            each(b, &mut |b| out.push(b));
        }
        out
    }

    pub fn check(&self) -> Rule {
        if self.places.len() > MAX_PLACES {
            return no(format!(
                "That's a lot of parts. Keep it under {MAX_PLACES}."
            ));
        }
        if self
            .places
            .iter()
            .chain(self.before.iter().flat_map(|b| &b.places))
            .any(|p| {
                !(p.x.abs() <= FARTHEST
                    && p.y.abs() <= FARTHEST
                    && p.height.abs() <= FARTHEST
                    && p.direction.is_finite())
            })
        {
            return no("A part is too far away.");
        }
        for l in self
            .level
            .iter()
            .chain(self.before.iter().filter_map(|b| b.level.as_ref()))
        {
            l.check()?;
        }
        if self
            .before
            .as_ref()
            .is_some_and(|b| b.places.len() > MAX_PLACES)
        {
            return no("That's a lot of parts.");
        }
        let all = self.all();
        if all.len() > MAX_BLOCKS {
            return no("That's too many blocks for one game.");
        }
        if !self.scripts.is_empty()
            || all
                .iter()
                .any(|b| !ours().contains_key(&b.op) && !is_made(&b.op))
        {
            return no("There's a block here that doesn't belong. Try reloading the page.");
        }
        if self.tricks.len() > 60 || self.memory.len() > 200 {
            return no("That's too many. Remove some you don't use.");
        }
        if self
            .tricks
            .iter()
            .any(|n| n.name.trim().is_empty() || n.name.chars().count() > 24)
        {
            return no("Names need 1 to 24 letters.");
        }
        if self.texts().iter().any(|t| t.chars().count() > MAX_TEXT) {
            return no(format!(
                "Keep each one under {MAX_TEXT} letters. Use two blocks for two things."
            ));
        }
        if self
            .looks
            .values()
            .any(|l| l.colours.values().any(|c| !is_colour(c)))
        {
            return no("That isn't a colour.");
        }
        self.check_variables()
    }

    /// Everything the child typed.
    pub fn texts(&self) -> BTreeSet<String> {
        self.tricks
            .iter()
            .map(|n| n.name.trim())
            .chain(self.all().iter().flat_map(|b| typed(b)))
            .chain(self.variable_texts().map(str::trim))
            .filter(|t| !t.is_empty())
            .map(String::from)
            .collect()
    }

    /// The variables that blocks set or change, by key.
    pub(crate) fn set_by_blocks(&self) -> impl Iterator<Item = &str> {
        self.all().into_iter().map(|b| b.word("var"))
    }

    /// Which blocks are on the board, by op.
    pub fn uses(&self, op: &str) -> bool {
        self.all().iter().any(|b| b.op == op)
    }

    /// Takes out every block that `keep` turns down, wherever it is.
    pub fn prune(&mut self, keep: &dyn Fn(&str) -> bool) {
        fn tidy(blocks: &mut Vec<Block>, keep: &dyn Fn(&str) -> bool) {
            blocks.retain(|b| keep(&b.op));
            for b in blocks {
                one(b, keep);
            }
        }
        fn one(b: &mut Block, keep: &dyn Fn(&str) -> bool) {
            b.with
                .retain(|_, v| !matches!(v, Value::Block(b) if !keep(&b.op)));
            for v in b.with.values_mut() {
                if let Value::Block(b) = v {
                    one(b, keep);
                }
            }
            b.sub.values_mut().for_each(|s| tidy(s, keep));
        }
        for s in &mut self.board {
            tidy(&mut s.blocks, keep);
        }
        self.board.retain(|s| !s.blocks.is_empty());
    }

    /// Takes a part out, with its own moves and variables. Other blocks about it stay, for
    /// the child to change.
    pub fn forget(&mut self, key: &str) {
        let own = format!("{key}.");
        // A block that reads one of its variables has nothing left to read.
        let gone: Vec<String> = self
            .variables
            .iter()
            .filter(|v| v.of == key)
            .map(|v| format!("v.{}", v.id))
            .collect();
        self.prune(&|op| !op.starts_with(&own) && !gone.iter().any(|g| g == op));
        self.variables.retain(|v| v.of != key);
        self.places.retain(|p| p.part != key);
        if let Some(b) = &mut self.before {
            b.places.retain(|p| p.part != key);
        }
        self.placed.remove(key);
        self.looks.remove(key);
        self.memory.retain(|k, _| k.split('.').next() != Some(key));
    }

    /// The ideas from computer science this game uses.
    pub fn ideas(&self, tools: &[Made]) -> Vec<&'static str> {
        const IDEAS: &[(&str, &[&str])] = &[
            (
                "events",
                &[
                    "start", "hit", "key", "letgo", "tapped", "apart", "whenever", "made",
                ],
            ),
            ("if", &["if"]),
            ("if and else", &["else", "elseif"]),
            ("inputs", &["key", "hold", "letgo", "down", "tapped"]),
            ("and, or, not", &["both", "either", "not"]),
            ("comparing", &["compare"]),
            ("sums", &["sum"]),
            ("timing", &["every", "wait"]),
            ("loops", &["repeat", "until", "while", "foreach", "always"]),
            ("chance", &["chance", "random"]),
            ("functions", &["trick"]),
        ];
        let used: BTreeSet<&str> = self
            .all()
            .iter()
            .map(|b| b.op.as_str())
            .chain(self.variables.iter().flat_map(Variable::like_blocks))
            .collect();
        let mut out: Vec<_> = IDEAS
            .iter()
            .filter(|(_, ops)| ops.iter().any(|o| used.contains(o)))
            .map(|(name, _)| *name)
            .collect();
        let keeps = |t: &Made| used.contains(t.op.as_str()) && !t.tool.remembers.is_empty();
        if !self.variables.is_empty()
            || tools.iter().any(keeps)
            || used
                .iter()
                .any(|o| o.starts_with("v.") || o.starts_with("g."))
        {
            out.push("variables");
        }
        out
    }

    /// One block in words.
    fn words(&self, b: &Block, parts: &[Known], tools: &[Made]) -> String {
        if matches!(b.op.as_str(), "effect" | "check") {
            return format!("“{}” (from before)", b.text());
        }
        let part = |w: &str| match parts.iter().find(|p| p.key == w) {
            _ if w == "*" => "anything".into(),
            Some(p) => p.name.to_string(),
            None => "something that's gone".into(),
        };
        let ask = |b: &Block| self.words(b, parts, tools);
        if let Some(name) = b.op.strip_prefix("g.") {
            return self.call(&format!("game.{name}"), &part);
        }
        if let Some(name) = b.op.strip_prefix("v.") {
            let named = self
                .variables
                .iter()
                .find(|v| v.id == name && v.of != "game");
            return format!(
                "{} of {}",
                named.map_or(name, |v| v.name.trim()),
                part(b.word("who"))
            );
        }
        if let Some(t) = tools.iter().find(|t| t.op == b.op) {
            return fill(&t.tool.says, b, &ask, &|slot, w| match t
                .tool
                .slots
                .iter()
                .find(|s| s.name == slot)
            {
                Some(s) if s.takes == Takes::Thing => part(w),
                _ => w.into(),
            });
        }
        if let Some((key, id)) = b.op.split_once('.') {
            let says = parts
                .iter()
                .find(|p| p.key == key)
                .and_then(|p| Some((p.name, p.about?.blocks.iter().find(|b| b.id == id)?)));
            return says.map_or("a block that's gone".into(), |(name, m)| {
                format!("{name}: {}", fill(&m.says, b, &ask, &|_, w| w.into()))
            });
        }
        let Some(o) = ours().get(&b.op) else {
            return "a block that's gone".into();
        };
        fill(
            &o.says,
            b,
            &ask,
            &|slot, w| match o.inputs.get(slot).and_then(|i| i["type"].as_str()) {
                Some("part") => part(w),
                Some("var") => self.call(w, &part),
                Some("key") => w.to_uppercase(),
                Some("trick") => self
                    .tricks
                    .iter()
                    .find(|n| n.id == w)
                    .map_or_else(|| "?".into(), |n| format!("“{}”", n.name)),
                _ => w.into(),
            },
        )
    }

    /// One block in words, wherever it is.
    pub fn say_block(&self, id: &str, parts: &[Known], tools: &[Made]) -> Option<String> {
        let b = self.all().into_iter().find(|b| b.id == id)?;
        Some(self.words(b, parts, tools))
    }

    fn tell_blocks(
        &self,
        blocks: &[Block],
        parts: &[Known],
        tools: &[Made],
        deep: usize,
        out: &mut String,
    ) {
        for b in blocks {
            let gap = "  ".repeat(deep);
            out.push_str(&format!("{gap}{}\n", self.words(b, parts, tools)));
            if !ours().get(&b.op).is_some_and(|o| o.has_inside()) {
                continue;
            }
            match b.sub.get("do").filter(|s| !s.is_empty()) {
                Some(s) => self.tell_blocks(s, parts, tools, deep + 1, out),
                None => out.push_str(&format!("{gap}  (nothing in here)\n")),
            }
        }
    }

    /// The child's blocks in plain words.
    pub fn tell(&self, parts: &[Known], tools: &[Made]) -> String {
        let part = |w: &str| {
            parts
                .iter()
                .find(|p| p.key == w)
                .map_or("something that's gone".into(), |p| p.name.to_string())
        };
        let mut out = self.tell_variables(&part);
        if !out.is_empty() {
            out = format!("(variables the child made)\n{out}\n");
        }
        for s in &self.board {
            let Some(first) = s.blocks.first() else {
                continue;
            };
            let often = ours().get(&first.op).map_or("", |o| o.often.as_str());
            if !is_hat(first) && first.op != "if" {
                out.push_str("(not inside anything, so it never runs)\n");
            } else if !often.is_empty() {
                out.push_str(&format!("(runs {often})\n"));
            } else {
                out.push_str("(an if by itself: runs once each time it becomes true, or again and again while a key in it is held)\n");
            }
            self.tell_blocks(&s.blocks, parts, tools, 0, &mut out);
            out.push('\n');
        }
        out
    }
}

impl Ours {
    fn has_inside(&self) -> bool {
        self.kind == "hat"
            || matches!(
                self.op.as_str(),
                "if" | "elseif" | "else" | "repeat" | "until" | "while" | "foreach"
            )
    }
}
fn is_hat(b: &Block) -> bool {
    ours().get(&b.op).is_some_and(|o| o.kind == "hat")
}

// ---- the helper ----

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum New {
    Nothing,
    Part,
    Move,
    /// A change to how a part looks, or what counts as touching it.
    Look,
    /// Blocks for a feature.
    Blocks,
    /// The land, scenery and layout.
    Level,
}

/// Something new to be made, because the child can't build it themselves.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Order {
    pub what: New,
    /// The new part's name, or the part that changes. Empty for blocks and
    /// levels.
    pub part: String,
    /// One emoji for a new part.
    pub icon: String,
    /// What a new part looks like.
    pub looks: String,
    /// What the new part can do, what the new move is, how it should look, the
    /// feature that needs blocks, or what the level should be like.
    pub does: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Help {
    /// What the child reads.
    pub say: String,
    /// A few lines of blocks in words, about something different. Usually empty.
    pub example: Vec<String>,
    pub make: Order,
}

impl Help {
    /// `parts` are the names in the game now.
    pub fn check(&self, parts: &[&str]) -> Rule {
        if self.say.trim().is_empty() || word_count(&self.say) > 110 {
            return no("say must be 1 to 110 words.");
        }
        if self.example.len() > 6 || self.example.iter().any(|l| l.chars().count() > 90) {
            return no("An example has at most 6 short lines.");
        }
        let o = &self.make;
        let there = parts
            .iter()
            .any(|p| p.trim().eq_ignore_ascii_case(o.part.trim()));
        match o.what {
            New::Nothing => {}
            New::Move | New::Look if !there => {
                return no("make.part must be one of the parts in the game.");
            }
            New::Part if there => return no("There's a part with that name already."),
            New::Part => {
                check_name(&o.part)?;
                if o.looks.trim().is_empty() {
                    return no("make.looks is missing.");
                }
                if parts.len() >= MAX_PARTS {
                    return no(format!(
                        "The game has {MAX_PARTS} parts, which is the most. Suggest removing one first."
                    ));
                }
            }
            New::Move | New::Look | New::Blocks | New::Level => {}
        }
        if o.what != New::Nothing && (o.does.trim().is_empty() || o.does.chars().count() > 400) {
            return no("make.does needs a sentence or two.");
        }
        Ok(())
    }
}
