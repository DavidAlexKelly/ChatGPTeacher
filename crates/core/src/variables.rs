//! Variables a child makes themselves. Their blocks change one, or it's worked
//! out in steps from others. The app holds them to the same rules, in
//! app/src/maker/variables.ts.

use crate::{
    maker::{Play, Rule, is_id, no},
    tools::Memo,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, BTreeSet},
    sync::OnceLock,
};

const MAX_VARIABLES: usize = 60;
const MAX_STEPS: usize = 20;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Holds {
    Number,
    Words,
    /// Yes or no.
    Ask,
}
impl Holds {
    fn name(self) -> &'static str {
        match self {
            Holds::Number => "number",
            Holds::Words => "text",
            Holds::Ask => "yes or no",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Plain {
    Yes(bool),
    Number(f64),
    Word(String),
}
impl Plain {
    fn holds(&self) -> Holds {
        match self {
            Plain::Yes(_) => Holds::Ask,
            Plain::Number(_) => Holds::Number,
            Plain::Word(_) => Holds::Words,
        }
    }
    fn tell(&self) -> String {
        match self {
            Plain::Yes(y) => if *y { "yes" } else { "no" }.into(),
            Plain::Number(n) => n.to_string(),
            Plain::Word(w) => format!("“{w}”"),
        }
    }
}

/// What's in a gap of a step.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Gap {
    /// Another variable, by its key, such as `game.score`.
    Var {
        var: String,
    },
    /// What an earlier step gave.
    Step {
        step: String,
    },
    Plain(Plain),
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Step {
    pub id: String,
    pub op: String,
    #[serde(default, rename = "in")]
    pub gaps: BTreeMap<String, Gap>,
    /// What an if gives.
    #[serde(default, rename = "as", skip_serializing_if = "Option::is_none")]
    pub gives: Option<Holds>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Variable {
    /// Its name in the code. It never changes.
    pub id: String,
    pub name: String,
    #[serde(rename = "type")]
    pub holds: Holds,
    /// `game`, or the key of the thing that each has its own.
    pub of: String,
    pub start: Plain,
    pub show: bool,
    /// Only when it's worked out. The last step is its value.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub steps: Option<Vec<Step>>,
}

/// The steps there are. The app reads the same list.
#[derive(Debug, Deserialize)]
struct Kind {
    op: String,
    gives: String,
    says: String,
    #[serde(default, rename = "in")]
    gaps: BTreeMap<String, GapKind>,
    /// It takes as many as they like.
    more: Option<GapKind>,
}
impl Kind {
    fn gap(&self, name: &str) -> Option<&GapKind> {
        let more = || self.more.as_ref().filter(|_| EXTRA.contains(&name));
        self.gaps.get(name).or_else(more)
    }
}
#[derive(Debug, Deserialize)]
struct GapKind {
    #[serde(rename = "type")]
    takes: String,
    #[serde(default)]
    options: Vec<(String, String)>,
    /// Steps from before it was there don't have it.
    #[serde(default)]
    optional: bool,
    /// What's said between one and the next, when there can be more.
    #[serde(default)]
    with: String,
}
/// The gaps a child can add to a step that takes more than two.
const EXTRA: [&str; 4] = ["c", "d", "e", "f"];
fn kinds() -> &'static BTreeMap<String, Kind> {
    static ALL: OnceLock<BTreeMap<String, Kind>> = OnceLock::new();
    ALL.get_or_init(|| {
        let list: Vec<Kind> =
            serde_json::from_str(include_str!("../../../app/src/maker/steps.json"))
                .unwrap_or_default();
        list.into_iter().map(|k| (k.op.clone(), k)).collect()
    })
}
fn holds(name: &str, step: &Step) -> Option<Holds> {
    match name {
        "number" => Some(Holds::Number),
        "words" => Some(Holds::Words),
        "ask" => Some(Holds::Ask),
        "same" => step.gives,
        _ => None,
    }
}

impl Variable {
    pub fn key(&self) -> String {
        format!("{}.{}", self.of, self.id)
    }

    fn check(&self, all: &BTreeMap<String, Holds>) -> Rule {
        let odd = || no("There's a variable here that doesn't belong. Try reloading the page.");
        let part = self
            .of
            .strip_prefix('p')
            .is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()));
        if !is_id(&self.id) || !(self.of == "game" || part) || self.start.holds() != self.holds {
            return odd();
        }
        let n = self.name.trim().chars().count();
        if n == 0 || n > 24 {
            return no("Variables need names of 1 to 24 letters.");
        }
        let Some(steps) = &self.steps else {
            return Ok(());
        };
        if steps.is_empty() || steps.len() > MAX_STEPS {
            return no(format!("{} needs 1 to {MAX_STEPS} steps.", self.name));
        }
        let mut given: BTreeMap<&str, Holds> = BTreeMap::new();
        let mut last = None;
        for s in steps {
            let Some(kind) = kinds().get(&s.op) else {
                return odd();
            };
            if kind
                .gaps
                .iter()
                .any(|(name, g)| !g.optional && !s.gaps.contains_key(name))
            {
                return odd();
            }
            for (name, gap) in &s.gaps {
                let Some(takes) = kind.gap(name) else {
                    return odd();
                };
                let wants = holds(&takes.takes, s);
                let gives = match gap {
                    // It may have gone since. Then it's a blank.
                    Gap::Var { var } => all.get(var).copied(),
                    Gap::Step { step } => match given.get(step.as_str()) {
                        Some(h) => Some(*h),
                        None => return odd(),
                    },
                    Gap::Plain(p) => Some(p.holds()),
                };
                let fine = match takes.takes.as_str() {
                    "any" => true,
                    "pick" => {
                        matches!(gap, Gap::Plain(Plain::Word(w)) if takes.options.iter().any(|o| o.0 == *w))
                    }
                    "thing" | "each" => matches!(gap, Gap::Plain(Plain::Word(_))),
                    _ => gives.is_none() || gives == wants,
                };
                if !fine {
                    return odd();
                }
            }
            let Some(gives) = holds(&kind.gives, s) else {
                return odd();
            };
            if given.insert(&s.id, gives).is_some() {
                return odd();
            }
            last = Some(gives);
        }
        if last != Some(self.holds) {
            return no(format!(
                "The last step of {} should give {}.",
                self.name,
                self.holds.name()
            ));
        }
        Ok(())
    }

    /// The variables it's worked out from.
    fn needs(&self) -> Vec<&str> {
        let mut out = vec![];
        for s in self.steps.iter().flatten() {
            for (name, g) in &s.gaps {
                match g {
                    Gap::Var { var } => out.push(var.as_str()),
                    Gap::Plain(Plain::Word(w)) if name == "each" => out.push(w),
                    _ => {}
                }
            }
        }
        out
    }

    /// What the child typed: its name, and any text in it.
    fn texts(&self) -> Vec<&str> {
        let mut out = vec![self.name.as_str()];
        if let Plain::Word(w) = &self.start {
            out.push(w);
        }
        for s in self.steps.iter().flatten() {
            for (name, g) in &s.gaps {
                let picked = kinds()
                    .get(&s.op)
                    .and_then(|k| k.gap(name))
                    .is_some_and(|g| matches!(g.takes.as_str(), "pick" | "thing" | "each"));
                if let (Gap::Plain(Plain::Word(w)), false) = (g, picked) {
                    out.push(w);
                }
            }
        }
        out
    }

    /// The ideas in its steps, as the blocks that have the same ones.
    pub(crate) fn like_blocks(&self) -> impl Iterator<Item = &str> {
        self.steps.iter().flatten().map(|s| match s.op.as_str() {
            "add" | "subtract" | "multiply" | "divide" => "sum",
            "if" => "else",
            "matches" => "compare",
            op => op,
        })
    }
}

impl Play {
    pub(crate) fn check_variables(&self) -> Rule {
        if self.variables.len() > MAX_VARIABLES {
            return no(format!(
                "That's a lot of variables. Keep it under {MAX_VARIABLES}."
            ));
        }
        let mut ids = BTreeSet::new();
        let mut names = BTreeSet::new();
        let all = self.variables.iter().map(|v| (v.key(), v.holds)).collect();
        for v in &self.variables {
            v.check(&all)?;
            if !ids.insert(&v.id) || !names.insert((&v.of, v.name.trim().to_lowercase())) {
                return no(format!("There are two variables called {}.", v.name.trim()));
            }
        }
        // One that needs itself could never be worked out.
        let by: BTreeMap<String, &Variable> = self.variables.iter().map(|v| (v.key(), v)).collect();
        for v in &self.variables {
            let mut seen = BTreeSet::new();
            let mut next = v.needs();
            while let Some(key) = next.pop() {
                if key == v.key() {
                    return no(format!(
                        "{} goes round in a circle: it needs itself.",
                        v.name.trim()
                    ));
                }
                if seen.insert(key)
                    && let Some(o) = by.get(key)
                {
                    next.extend(o.needs());
                }
            }
        }
        Ok(())
    }

    pub(crate) fn variable_texts(&self) -> impl Iterator<Item = &str> {
        self.variables.iter().flat_map(Variable::texts)
    }

    /// What a variable is called, from its key.
    pub(crate) fn call(&self, key: &str, part: &dyn Fn(&str) -> String) -> String {
        let (of, id) = key.split_once('.').unwrap_or(("game", key));
        let name = self
            .variables
            .iter()
            .find(|v| v.key() == key)
            .map_or(id, |v| v.name.trim());
        match of {
            _ if id.is_empty() => "?".into(),
            "game" => name.into(),
            of => format!("{name} of {}", part(of)),
        }
    }

    /// The child's variables in plain words.
    pub(crate) fn tell_variables(&self, part: &dyn Fn(&str) -> String) -> String {
        let mut out = String::new();
        for v in &self.variables {
            let whose = match v.of.as_str() {
                "game" => String::new(),
                of => format!(", each {} has its own", part(of)),
            };
            let what = format!("{} ({}{whose})", v.name.trim(), v.holds.name());
            let Some(steps) = &v.steps else {
                out.push_str(&format!("{what} starts at {}\n", v.start.tell()));
                continue;
            };
            out.push_str(&format!("{what} is worked out:\n"));
            for (i, s) in steps.iter().enumerate() {
                let Some(kind) = kinds().get(&s.op) else {
                    continue;
                };
                let mut says = kind.says.clone();
                if let Some(more) = &kind.more {
                    for name in EXTRA.iter().filter(|n| s.gaps.contains_key(**n)) {
                        says.push_str(&format!("{}[{name}]", more.with));
                    }
                }
                for (name, g) in &s.gaps {
                    let takes = kind.gap(name);
                    let words = match g {
                        Gap::Var { var } => format!("({})", self.call(var, part)),
                        Gap::Step { step } => {
                            let n = steps.iter().position(|s| s.id == *step).unwrap_or(0);
                            format!("(step {})", n + 1)
                        }
                        Gap::Plain(Plain::Word(w)) => match takes.map(|t| t.takes.as_str()) {
                            Some("thing") => part(w),
                            Some("each") => self.call(w, part),
                            Some("pick") => takes
                                .and_then(|t| t.options.iter().find(|o| o.0 == *w))
                                .map_or(w.clone(), |o| o.1.clone()),
                            _ => format!("“{w}”"),
                        },
                        Gap::Plain(p) => p.tell(),
                    };
                    // Something they typed mustn't be taken for a gap.
                    let words = words.replace('[', "(").replace(']', ")");
                    says = says.replacen(&format!("[{name}]"), &words, 1);
                }
                out.push_str(&format!("  step {}: {says}\n", i + 1));
            }
        }
        out
    }

    /// What the AI is told about them, so its blocks use the same ones. Any
    /// that its code mustn't touch are in `taken`.
    pub fn variables_for_code(&self, part: &dyn Fn(&str) -> String) -> Vec<String> {
        self.variables
            .iter()
            .map(|v| {
                let of = match v.of.as_str() {
                    "game" => "the game".to_string(),
                    of => format!("each {}", part(of)),
                };
                let (id, name) = (&v.id, v.name.trim());
                if v.taken() {
                    format!("{of}: vars.{id} ({name}) is the child's. Never use that name")
                } else {
                    format!(
                        "{of}: vars.{id} ({name}), starts at {}, made by the child",
                        v.start.tell()
                    )
                }
            })
            .collect()
    }
    /// Names the AI's code can't use: it could only spoil them.
    pub fn taken(&self) -> Vec<String> {
        self.variables
            .iter()
            .filter(|v| v.taken())
            .map(|v| v.id.clone())
            .collect()
    }

    /// Whether blocks or steps use something that a block of the AI's keeps.
    pub fn counts_on(&self, m: &Memo) -> bool {
        let (whole, end) = (m.of == "game", format!(".{}", m.name));
        // The child's own stays, whatever happens to the block.
        let same = |key: &str| {
            key.ends_with(&end)
                && key.starts_with("game.") == whole
                && !self.variables.iter().any(|v| v.key() == key)
        };
        self.uses(&format!("{}{end}", if whole { "g" } else { "v" }))
            && !self
                .variables
                .iter()
                .any(|v| v.id == m.name && (v.of == "game") == whole)
            || self.set_by_blocks().any(same)
            || self.variables.iter().flat_map(Variable::needs).any(same)
    }
}
impl Variable {
    fn taken(&self) -> bool {
        self.steps.is_some() || self.holds != Holds::Number
    }
}
