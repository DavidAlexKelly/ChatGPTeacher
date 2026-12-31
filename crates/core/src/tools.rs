//! The blocks the AI makes for a child: small functions that work for anything
//! in the game, such as "[who] jumps with power [power]". A child describes a
//! feature and gets the blocks it needs. Joining them up is always theirs.

use crate::{
    RuleError,
    maker::{Gives, Rule, bare, is_id, no, slots, stays_inside},
    text::{word_count, words},
};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

/// The most blocks one feature can bring. More would be a pile, not a kit.
pub const FEATURE_TOOLS: usize = 6;
/// The most a new game starts with.
pub const START_TOOLS: usize = 8;
pub const MAX_TOOLS: usize = 80;
const SAYS_WORDS: usize = 9;
const MAX_CODE: usize = 1800;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Takes {
    /// Anything in the game. The child picks which.
    Thing,
    Number,
    Choice,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Slot {
    /// Its name in says and in the code, such as who.
    pub name: String,
    pub takes: Takes,
    /// What it says to begin with: the name of a thing, a number such as "10",
    /// or one of the options.
    pub start: String,
    /// Only for a choice. Otherwise empty.
    pub options: Vec<String>,
}

/// Something the game has to keep track of, such as health.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Memo {
    /// The slot whose thing it belongs to, such as who, or "game".
    pub of: String,
    /// Its name in the code, such as health.
    pub name: String,
    /// What it's called on screen, such as "health".
    pub label: String,
    /// The number it starts at.
    pub start: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Tool {
    /// A short name, such as jump.
    pub id: String,
    /// What the block says, with each slot as [name].
    pub says: String,
    pub kind: Gives,
    /// True if it makes a small change and is meant to run again and again.
    pub again: bool,
    pub slots: Vec<Slot>,
    /// One short sentence for the child about what it does.
    pub tip: String,
    /// The inside of a JavaScript function.
    pub code: String,
    /// Everything the code keeps in vars, old or new.
    pub remembers: Vec<Memo>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Toolkit {
    /// One or two sentences for the child about what's new. Never how to join
    /// the blocks. If you need to ask something, ask it here and give no blocks.
    pub say: String,
    pub blocks: Vec<Tool>,
    /// The ids of blocks they have already that this feature needs too.
    pub already: Vec<String>,
}

/// Words that mean a block decides when, or does several things.
const TOO_MUCH: &[&str] = &[
    "when", "whenever", "if", "unless", "until", "while", "then", "and", "or", "every", "key",
    "keys", "press", "pressed", "wasd", "arrow", "arrows",
];

impl Slot {
    fn check(&self) -> Rule {
        if !is_id(&self.name) || matches!(self.name.as_str(), "game" | "step" | "everything") {
            return no(
                "a slot needs a short name like who or amount, and not game, step or everything.",
            );
        }
        match self.takes {
            Takes::Thing if self.options.is_empty() => {}
            Takes::Number if self.options.is_empty() => {
                if !self
                    .start
                    .trim()
                    .parse::<f64>()
                    .is_ok_and(|n| n.abs() <= 1e6)
                {
                    return no(format!(
                        "{} must start at a number, such as \"10\".",
                        self.name
                    ));
                }
            }
            Takes::Choice => {
                if !(2..=8).contains(&self.options.len())
                    || !self.options.contains(&self.start)
                    || self
                        .options
                        .iter()
                        .any(|o| o.is_empty() || o.chars().count() > 20)
                {
                    return no("a choice needs 2 to 8 short options, and start must be one.");
                }
            }
            _ => return no("only a choice has options."),
        }
        Ok(())
    }
}

/// What a game has when new blocks are made for it.
pub struct Around<'a> {
    pub things: &'a [&'a str],
    /// What the blocks they have say, by id.
    pub have: &'a [(String, String)],
    /// Names in vars that the child's own variables have, which aren't for
    /// blocks to change.
    pub taken: &'a [String],
}

impl Tool {
    pub fn check(&self, around: &Around) -> Rule {
        self.rules(around)
            .map_err(|e| RuleError(format!("The block {:?}: {}", self.id, e.0)))
    }

    fn rules(&self, around: &Around) -> Rule {
        if !is_id(&self.id) {
            return no("needs an id such as jump or takeHealth.");
        }
        let mut plain = self.says.clone();
        for s in slots(&self.says) {
            plain = plain.replace(&format!("[{s}]"), " ");
        }
        let said = words(&plain);
        if said.is_empty() || word_count(&self.says) > SAYS_WORDS {
            return no("says must be 1 to 9 words.");
        }
        if let Some(w) = said.iter().find(|w| TOO_MUCH.contains(&w.as_str())) {
            return no(format!(
                "it says {w:?}. A block does one thing and never decides when. Split it up, and leave the rest for the child."
            ));
        }
        if let Some(t) = around.things.iter().find(|t| {
            let t = words(t);
            !t.is_empty() && said.windows(t.len()).any(|w| w == t)
        }) {
            return no(format!(
                "it says {t:?}, so it only works for that. Use a slot, such as [who], so it works for anything."
            ));
        }
        if self.tip.trim().is_empty() || self.tip.chars().count() > 160 {
            return no("the tip needs one short sentence.");
        }
        if self.slots.len() > 4 {
            return no("at most 4 slots.");
        }
        let mut names: Vec<&str> = self.slots.iter().map(|s| s.name.as_str()).collect();
        let mut used = slots(&self.says);
        names.sort_unstable();
        used.sort_unstable();
        if names != used || names.windows(2).any(|w| w[0] == w[1]) {
            return no("each slot must be in says once, as [name].");
        }
        for s in &self.slots {
            s.check()?;
        }
        if self.code.trim().is_empty() || self.code.len() > MAX_CODE {
            return no("the code is missing, or too long for one small thing.");
        }
        stays_inside(&self.code)?;
        for m in &self.remembers {
            if around.taken.contains(&m.name) {
                return no(format!(
                    "vars.{} is a variable the child made, and code can't change it. Use another name.",
                    m.name
                ));
            }
            if !is_id(&m.name) || m.label.trim().is_empty() || m.label.chars().count() > 24 {
                return no("something in remembers needs a name like coinsLeft and a short label.");
            }
            let thing = |s: &&Slot| s.name == m.of && s.takes == Takes::Thing;
            if m.of != "game" && self.slots.iter().find(thing).is_none() {
                return no(format!(
                    "remembers says {:?}, which must be a slot for a thing, or game.",
                    m.of
                ));
            }
            if !(m.start.is_finite() && m.start.abs() <= 1e9) {
                return no("start must be an ordinary number.");
            }
        }
        // Anything not remembered would be missing, and spoil every sum.
        let code = bare(&self.code);
        for after in code.split(".vars.").skip(1) {
            let name: String = after
                .chars()
                .take_while(|c| c.is_alphanumeric() || *c == '_')
                .collect();
            if !self.remembers.iter().any(|m| m.name == name) {
                return no(format!(
                    "the code uses vars.{name}, so list it in remembers."
                ));
            }
        }
        if code.contains(".vars[") || code.contains(".vars)") {
            return no("write vars.name, not vars[name].");
        }
        Ok(())
    }

    /// A block for playing a sound, from before every game had one. It still
    /// works where it's used, but isn't offered.
    pub fn only_plays(&self) -> bool {
        self.code.trim() == "game.sound(sound)"
    }
    /// Whether blocks already on the board would still work with this instead.
    pub fn fits(&self, old: &Tool) -> Rule {
        let slots = |t: &Tool| {
            t.slots
                .iter()
                .map(|s| (s.name.clone(), s.takes))
                .collect::<Vec<_>>()
        };
        if self.kind != old.kind || slots(self) != slots(old) {
            return no(format!(
                "Keep the kind and the slots of {:?} as they were.",
                old.id
            ));
        }
        Ok(())
    }
}

/// What a block says without its slots, to spot two that are the same.
fn gist(says: &str) -> String {
    let mut s = says.to_lowercase();
    for slot in slots(says) {
        s = s.replace(&format!("[{}]", slot.to_lowercase()), "_");
    }
    words(&s).join(" ")
}

impl Toolkit {
    /// `most` is how many blocks it may bring.
    pub fn check(&self, around: &Around, most: usize) -> Rule {
        if self.say.trim().is_empty() || word_count(&self.say) > 60 {
            return no("say must be 1 to 60 words.");
        }
        if self.blocks.len() > most {
            return no(format!(
                "That's {} blocks. Give {most} at most: only what the child can't do without.",
                self.blocks.len()
            ));
        }
        if let Some(id) = self
            .already
            .iter()
            .find(|id| !around.have.iter().any(|h| h.0 == **id))
        {
            return no(format!(
                "already says {id:?}, which isn't the id of a block they have."
            ));
        }
        let mut ids = BTreeSet::new();
        let mut said: BTreeSet<String> = around.have.iter().map(|h| gist(&h.1)).collect();
        for b in &self.blocks {
            b.check(around)?;
            if !ids.insert(&b.id) {
                return no(format!("Two blocks are called {:?}.", b.id));
            }
            if !said.insert(gist(&b.says)) {
                return no(format!(
                    "There's a block that says {:?} already. Put its id in already instead of making it again.",
                    b.says
                ));
            }
        }
        Ok(())
    }
}
