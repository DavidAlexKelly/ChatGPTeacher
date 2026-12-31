//! Games from when each part had its own board. They become one board. A
//! part's own moves still work. Anything that's gone becomes a note.

use crate::maker::{Block, Known, List, Play, Stack, Value, fill, read_list};
use std::sync::OnceLock;

fn old() -> &'static List {
    static ALL: OnceLock<List> = OnceLock::new();
    ALL.get_or_init(|| read_list(include_str!("old-blocks.json")))
}

struct Turn<'a> {
    parts: &'a [Known<'a>],
    play: &'a Play,
    /// The part whose blocks these were.
    key: &'a str,
}

fn block(id: &str, op: &str, with: Vec<(&str, Value)>, sub: Option<Vec<Block>>) -> Block {
    Block {
        id: id.into(),
        op: op.into(),
        with: with.into_iter().map(|(k, v)| (k.into(), v)).collect(),
        sub: sub.map(|s| ("do".to_string(), s)).into_iter().collect(),
    }
}

impl Turn<'_> {
    fn me(&self) -> Value {
        Value::Word(self.key.into())
    }
    fn name(&self, key: &str) -> String {
        self.parts
            .iter()
            .find(|p| p.key == key)
            .map_or("the game", |p| p.name)
            .into()
    }
    fn words(&self, b: &Block) -> String {
        let own = b.op.split_once('.').and_then(|(k, id)| {
            let p = self.parts.iter().find(|p| p.key == k)?;
            Some(&p.about?.blocks.iter().find(|b| b.id == id)?.says)
        });
        let Some(says) = old().get(&b.op).map(|o| &o.says).or(own) else {
            return "something".into();
        };
        fill(says, b, &|b| self.words(b), &|slot, w| match old()
            .get(&b.op)
            .and_then(|o| o.inputs.get(slot))
            .and_then(|i| i["type"].as_str())
            .unwrap_or_default()
        {
            "part" if w == "me" => self.name(self.key),
            "part" => self.name(w),
            "var" => self
                .play
                .vars
                .iter()
                .find(|v| v.id == w)
                .map_or("?".into(), |v| v.name.clone()),
            _ => w.into(),
        })
    }
    fn text(&self, b: &Block) -> Value {
        let mine = self.key != "game" && !matches!(b.op.as_str(), "set" | "change" | "reveal");
        let who = if mine {
            format!("{}: ", self.name(self.key))
        } else {
            String::new()
        };
        Value::Word(
            format!("{who}{}", self.words(b))
                .chars()
                .take(160)
                .collect(),
        )
    }
    fn test(&self, b: &Block, slot: &str) -> Vec<(&'static str, Value)> {
        match b.with.get(slot) {
            Some(Value::Block(t)) => vec![("test", Value::Block(Box::new(self.ask(t))))],
            _ => vec![],
        }
    }
    fn ask(&self, b: &Block) -> Block {
        let get = |k: &str| b.with.get(k).cloned();
        let inner = |k: &'static str| match b.with.get(k) {
            Some(Value::Block(t)) => vec![(k, Value::Block(Box::new(self.ask(t))))],
            _ => vec![],
        };
        match b.op.as_str() {
            "held" => block(
                &b.id,
                "down",
                get("key").map(|k| ("key", k)).into_iter().collect(),
                None,
            ),
            "touching" => {
                let mut with = vec![("a", self.me())];
                with.extend(get("part").map(|p| ("b", p)));
                block(&b.id, "touching", with, None)
            }
            "both" | "either" => block(&b.id, &b.op, [inner("a"), inner("b")].concat(), None),
            "not" => block(&b.id, "not", inner("a"), None),
            "compare" if self.sums(b.with.get("a")) && self.sums(b.with.get("b")) => {
                let mut with = vec![("a", self.number(b, "a")), ("b", self.number(b, "b"))];
                with.extend(get("sign").map(|s| ("sign", s)));
                block(&b.id, "compare", with, None)
            }
            _ if self.is_move(b) => self.moved(b),
            _ => block(&b.id, "check", vec![("text", self.text(b))], None),
        }
    }
    /// Whether a number can still be worked out.
    fn sums(&self, v: Option<&Value>) -> bool {
        match v {
            Some(Value::Number(_)) => true,
            Some(Value::Block(b)) => {
                (self.is_move(b) || matches!(b.op.as_str(), "sum" | "random" | "timer"))
                    && b.with
                        .values()
                        .all(|v| !matches!(v, Value::Block(_)) || self.sums(Some(v)))
            }
            _ => false,
        }
    }
    fn is_move(&self, b: &Block) -> bool {
        b.op.split_once('.').is_some_and(|(k, id)| {
            let part = self.parts.iter().find(|p| p.key == k);
            part.and_then(|p| p.about)
                .is_some_and(|a| a.blocks.iter().any(|b| b.id == id))
        })
    }
    /// A part's own move, with any sums in it.
    fn moved(&self, b: &Block) -> Block {
        let mut b = b.clone();
        for k in b.with.keys().cloned().collect::<Vec<_>>() {
            if matches!(b.with[&k], Value::Block(_)) {
                let v = self.number(&b, &k);
                b.with.insert(k, v);
            }
        }
        b
    }
    fn number(&self, b: &Block, slot: &str) -> Value {
        match b.with.get(slot) {
            Some(v @ Value::Number(_)) => v.clone(),
            Some(Value::Block(n)) if self.is_move(n) => Value::Block(Box::new(self.moved(n))),
            Some(Value::Block(n)) if matches!(n.op.as_str(), "sum" | "random" | "timer") => {
                Value::Block(Box::new(self.moved(n)))
            }
            _ => Value::Number(1.0),
        }
    }
    fn all(&self, blocks: &[Block]) -> Vec<Block> {
        let mut out = vec![];
        for b in blocks {
            let sub = |k: &str| Some(self.all(b.sub.get(k).map_or(&[][..], |s| s)));
            let number = |k: &'static str| vec![(k, self.number(b, k))];
            match b.op.as_str() {
                "if" | "ifelse" => {
                    out.push(block(&b.id, "if", self.test(b, "test"), sub("then")));
                    if b.op == "ifelse" {
                        out.push(block(
                            &format!("{}-else", b.id),
                            "else",
                            vec![],
                            sub("else"),
                        ));
                    }
                }
                "repeat" => out.push(block(&b.id, "repeat", number("times"), sub("do"))),
                "until" => out.push(block(&b.id, "until", self.test(b, "test"), sub("do"))),
                "wait" => out.push(block(&b.id, "wait", number("seconds"), None)),
                "do" => out.push(b.clone()),
                "sound" => out.push(block(
                    &b.id,
                    "sound",
                    vec![("sound", b_get(b, "sound"))],
                    None,
                )),
                _ if self.is_move(b) => out.push(self.moved(b)),
                _ => out.push(block(&b.id, "effect", vec![("text", self.text(b))], None)),
            }
        }
        out
    }
    fn stack(&self, s: &Stack) -> Vec<Block> {
        let Some(hat) = s.blocks.first() else {
            return vec![];
        };
        let get = |k: &str| b_get(hat, k);
        let (op, with) = match hat.op.as_str() {
            "start" | "always" => (hat.op.as_str(), vec![]),
            "key" => ("key", vec![("key", get("key"))]),
            "trick" => ("trick", vec![("trick", get("trick"))]),
            "tapped" => ("tapped", vec![("part", self.me())]),
            "copied" => ("made", vec![("part", self.me())]),
            "touch" => ("hit", vec![("a", self.me()), ("b", get("part"))]),
            _ => return self.all(&s.blocks),
        };
        vec![block(&hat.id, op, with, Some(self.all(&s.blocks[1..])))]
    }
}
fn b_get(b: &Block, k: &str) -> Value {
    b.with.get(k).cloned().unwrap_or(Value::Word(String::new()))
}

impl Play {
    /// Moves an old game's blocks to the one board. Newer games stay as they are.
    pub fn renew(mut self, parts: &[Known]) -> Play {
        if self.scripts.is_empty() {
            return self;
        }
        let mut y = 20.0;
        let mut board = vec![];
        for (key, stacks) in &self.scripts {
            let turn = Turn {
                parts,
                play: &self,
                key,
            };
            for s in stacks {
                let blocks = turn.stack(s);
                if !blocks.is_empty() {
                    board.push(Stack { x: 20.0, y, blocks });
                    y += 90.0 + 60.0 * s.blocks.len() as f64;
                }
            }
        }
        self.placed = self
            .scripts
            .keys()
            .filter(|k| *k != "game")
            .cloned()
            .collect();
        self.board = board;
        self.scripts.clear();
        self.vars.clear();
        self
    }
}
