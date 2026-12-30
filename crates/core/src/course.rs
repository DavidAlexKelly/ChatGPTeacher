//! One child's project: the plan, what they understand, and what's been built.

use crate::RuleError;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

type Rule<T = ()> = Result<T, RuleError>;

fn no<T>(why: impl Into<String>) -> Rule<T> {
    Err(RuleError(why.into()))
}

// ---- what the child tells us ----

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Experience {
    None,
    Little,
    Lots,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Brief {
    pub idea: String,
    #[serde(default)]
    pub must_do: String,
    #[serde(default)]
    pub amazing: String,
    #[serde(default)]
    pub enjoys: String,
    pub age: u8,
    pub experience: Experience,
}

impl Brief {
    pub fn check(&self) -> Rule {
        if crate::text::word_count(&self.idea) < 2 {
            return no("Say a bit more about what you want to make.");
        }
        if [&self.idea, &self.must_do, &self.amazing, &self.enjoys]
            .iter()
            .any(|t| t.chars().count() > 1500)
        {
            return no("That's very long. Keep the most important parts.");
        }
        if !(6..=19).contains(&self.age) {
            return no("Pick an age from 6 to 19.");
        }
        Ok(())
    }
    pub fn all_text(&self) -> String {
        [&self.idea, &self.must_do, &self.amazing, &self.enjoys]
            .map(|s| s.trim())
            .join("\n")
    }
}

// ---- what the teacher sends ----

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum BlockKind {
    /// A few sentences of talk, in `text`.
    Say,
    /// `text` is the question, `options` the answers. One option may be right,
    /// or none when you're asking what they want.
    Choose,
    /// Put `options` in order. List them in the right order; the app shuffles.
    Order,
    /// Pair each option's `text` with its `pair`. The app shuffles.
    Match,
    /// `text` is a question they answer in their own words.
    Write,
    /// `lines` of code that type themselves out, each with a note.
    Code,
    /// `text` tells the builder exactly what small interactive demo to make.
    Demo,
}

impl BlockKind {
    pub fn is_question(self) -> bool {
        matches!(self, Self::Choose | Self::Order | Self::Match | Self::Write)
    }
}

/// The kinds of question there are. `skills/questions.md` says how to use each.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
#[schemars(inline)]
pub enum QuestionType {
    /// Not a question.
    #[default]
    None,
    /// What a word means in their project.
    Words,
    /// What kind of value something is.
    DataType,
    /// What this code shows or does.
    Predict,
    /// The missing part of some code.
    Gap,
    /// What's wrong with some code.
    Bug,
    /// The order things happen in.
    Order,
    /// What changes if one thing changes.
    Effect,
    /// The idea in a new situation.
    Scenario,
    /// In their own words.
    Explain,
    /// Theirs to decide. Nothing is right or wrong.
    Decision,
}

impl QuestionType {
    fn fits(self, kind: BlockKind) -> bool {
        use BlockKind::*;
        match self {
            Self::None => !kind.is_question(),
            Self::Words | Self::DataType | Self::Effect => matches!(kind, Choose | Match),
            Self::Predict | Self::Gap | Self::Bug | Self::Scenario => kind == Choose,
            Self::Order => kind == Order,
            Self::Explain => kind == Write,
            Self::Decision => matches!(kind, Choose | Write),
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Choice {
    pub text: String,
    /// Only for `match`. Otherwise empty.
    #[serde(default)]
    pub pair: String,
    /// Only for `choose`.
    #[serde(default)]
    pub correct: bool,
    /// Only for `choose`: what to say straight after they pick this one.
    #[serde(default)]
    pub reply: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct CodeLine {
    pub code: String,
    /// What this line does, in a few words. Empty when it's obvious.
    #[serde(default)]
    pub note: String,
}

/// Lessons saved before there were types have none, but a new one must say.
fn needs_a_type(schema: &mut schemars::Schema) {
    if let Some(all) = schema.get_mut("required").and_then(|r| r.as_array_mut()) {
        all.push("question".into());
    }
    if let Some(q) = schema.pointer_mut("/properties/question")
        && let Some(q) = q.as_object_mut()
    {
        q.remove("default");
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[schemars(transform = needs_a_type)]
pub struct Block {
    pub kind: BlockKind,
    /// For `code`, a short title.
    pub text: String,
    /// Which type of question this is. `none` for everything else.
    #[serde(default)]
    pub question: QuestionType,
    #[serde(default)]
    pub options: Vec<Choice>,
    #[serde(default)]
    pub lines: Vec<CodeLine>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct PlanStep {
    /// The step's number. Keep it for a step that's already in the plan. Give
    /// a new step a number that no step has had.
    pub id: u32,
    /// The one small new thing that gets built, in at most 12 words that make
    /// them want it.
    pub piece: String,
    /// The one idea they learn to earn it.
    pub concept: String,
    /// One sentence on why this piece needs this idea.
    pub why: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum MemoryKind {
    Understands,
    Struggles,
    Enjoys,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct NewMemory {
    pub kind: MemoryKind,
    /// For `struggles`, say what they get wrong and why you think so.
    pub text: String,
}

/// One whole reply from the teacher.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Lesson {
    /// What the child sees, in order. At most one question, and it goes last.
    pub blocks: Vec<Block>,
    /// A short name for the project. Empty keeps the current one.
    pub title: String,
    /// Every step not built yet, in order. Empty keeps the plan as it is.
    pub plan: Vec<PlanStep>,
    /// The number (`id`) of the step this reply is about.
    pub working_on: u32,
    /// True once they've shown they understand that step's idea.
    pub understood: bool,
    /// For the mentor: what they said or did that shows it. Empty if not yet.
    pub evidence: String,
    /// Tells the builder exactly what to make for that step, including every
    /// choice the child made, in under 150 words. Only what's in the step's
    /// piece. Empty when nothing should be built now.
    pub build: String,
    pub remember: Vec<NewMemory>,
    /// Numbers of remembered things that aren't true any more.
    pub forget: Vec<u32>,
    /// Numbers of the mentor's notes that shaped this reply.
    pub notes_used: Vec<i64>,
}

// ---- the project ----

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum StepState {
    Todo,
    Learning,
    Understood,
    Built,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Step {
    pub id: u32,
    pub piece: String,
    pub concept: String,
    pub why: String,
    pub state: StepState,
    /// The idea has been explained.
    #[serde(default)]
    pub taught: bool,
    /// Questions about the idea they've answered, right or wrong.
    pub answers: u32,
    pub wrong: u32,
    pub evidence: String,
}

impl Step {
    /// Answers that weren't wrong.
    pub fn right(&self) -> u32 {
        self.answers.saturating_sub(self.wrong)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Memory {
    pub id: u32,
    pub kind: MemoryKind,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Course {
    pub brief: Brief,
    pub title: String,
    pub steps: Vec<Step>,
    /// The step being taught, by id.
    pub current: Option<u32>,
    /// The step whose piece is being made or changed right now.
    pub building: Option<u32>,
    pub memory: Vec<Memory>,
    /// The save point on screen.
    pub version: Option<i64>,
    next_id: u32,
}

/// What the app must do after accepting a lesson.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Build {
    None,
    /// The reward for a step they've learned.
    Reward(u32),
    /// A change to something that's already built.
    Change(u32),
}

/// Right answers needed before they can be said to understand an idea. Until
/// then questions are ones to tap, so nobody faces a blank box straight away.
pub const RIGHT_NEEDED: u32 = 2;
/// Long descriptions mean big pieces, and then the game arrives all at once.
const PIECE_WORDS: usize = 12;
const BUILD_WORDS: usize = 150;
const MAX_STEPS: usize = 30;
const MAX_MEMORY: usize = 40;

impl Course {
    pub fn new(brief: Brief) -> Self {
        Course {
            brief,
            title: String::new(),
            steps: vec![],
            current: None,
            building: None,
            memory: vec![],
            version: None,
            next_id: 1,
        }
    }

    pub fn step(&self, id: u32) -> Option<&Step> {
        self.steps.iter().find(|s| s.id == id)
    }
    fn step_mut(&mut self, id: u32) -> Option<&mut Step> {
        self.steps.iter_mut().find(|s| s.id == id)
    }
    pub fn now(&self) -> Option<&Step> {
        self.current.and_then(|id| self.step(id))
    }
    pub fn finished(&self) -> bool {
        !self.steps.is_empty() && self.steps.iter().all(|s| s.state == StepState::Built)
    }

    fn new_id(&mut self) -> u32 {
        self.next_id += 1;
        self.next_id - 1
    }

    /// Takes in a lesson, or explains what's wrong with it so the teacher can
    /// fix it. On an error the course may be half changed: use a copy.
    pub fn apply(&mut self, l: &Lesson) -> Rule<Build> {
        check_blocks(&l.blocks)?;
        if !l.title.trim().is_empty() {
            self.title = l.title.trim().chars().take(60).collect();
        }
        self.replan(&l.plan)?;
        if self.steps.is_empty() {
            return no("There's no plan yet. Send one.");
        }
        let id = l.working_on;
        if self.step(id).is_none() {
            let ids: Vec<_> = self.steps.iter().map(|s| s.id.to_string()).collect();
            return no(format!(
                "working_on must be the number of a step in the plan: {}.",
                ids.join(", ")
            ));
        }
        self.current = Some(id);
        let step = self.step_mut(id).expect("just found it");
        if step.state == StepState::Todo {
            step.state = StepState::Learning;
        }
        let teaching = l.blocks.iter().filter(|b| !b.kind.is_question());
        let shows = |b: &Block| matches!(b.kind, BlockKind::Code | BlockKind::Demo);
        step.taught |= teaching.clone().count() >= 3 && teaching.clone().any(shows);
        if let Some(q) = l.blocks.last().filter(|b| b.kind.is_question())
            && !q.is_decision()
            && step.state == StepState::Learning
        {
            if !step.taught && step.answers == 0 {
                return no(format!(
                    "Teach \"{}\" before you ask about it. Use at least 3 blocks before the question, with a code or demo block among them, all about their project.",
                    step.concept
                ));
            }
            if q.kind == BlockKind::Write && step.right() < RIGHT_NEEDED {
                return no(format!(
                    "It's too early for a written answer. Until they've got {RIGHT_NEEDED} questions right on this idea, use a type they can tap."
                ));
            }
        }
        if l.understood && step.state == StepState::Learning {
            if step.answers == 0 {
                return no(format!(
                    "They haven't answered a question about \"{}\" yet, so you can't know they understand it. Ask one first.",
                    step.concept
                ));
            }
            if step.right() < RIGHT_NEEDED {
                return no(format!(
                    "They need {RIGHT_NEEDED} right answers about \"{}\" before you can say they understand it. Ask another type of question.",
                    step.concept
                ));
            }
            step.state = StepState::Understood;
            step.evidence = l.evidence.trim().to_string();
        }
        let build = match (l.build.trim().is_empty(), step.state) {
            (true, _) => Build::None,
            (_, StepState::Understood) => Build::Reward(id),
            (_, StepState::Built) => Build::Change(id),
            _ => {
                return no(format!(
                    "Building is locked until they understand \"{}\". Teach it, ask about it, and set understood when they've shown it.",
                    step.concept
                ));
            }
        };
        if build != Build::None {
            if crate::text::word_count(&l.build) > BUILD_WORDS {
                return no(format!(
                    "That's too much to build at once. Ask for one new thing in under {BUILD_WORDS} words, and leave everything else for later steps."
                ));
            }
            if self.building.is_some() {
                return no(
                    "The last build isn't finished yet. Leave build empty and carry on until it is.",
                );
            }
            self.building = Some(id);
        }
        self.memory.retain(|m| !l.forget.contains(&m.id));
        for m in l.remember.iter().filter(|m| !m.text.trim().is_empty()) {
            let id = self.new_id();
            self.memory.push(Memory {
                id,
                kind: m.kind,
                text: m.text.trim().into(),
            });
        }
        let extra = self.memory.len().saturating_sub(MAX_MEMORY);
        self.memory.drain(..extra);
        Ok(build)
    }

    /// Built steps never disappear, and neither does the one being built.
    /// Everything after them can change.
    fn replan(&mut self, plan: &[PlanStep]) -> Rule {
        if plan.is_empty() {
            return Ok(());
        }
        let (built, mut open): (Vec<Step>, Vec<Step>) = std::mem::take(&mut self.steps)
            .into_iter()
            .partition(|s| s.state == StepState::Built || self.building == Some(s.id));
        self.steps = built;
        let kept = self.steps.len();
        for p in plan {
            // Listing a built step again is harmless.
            if self.steps[..kept].iter().any(|s| s.id == p.id) {
                continue;
            }
            if p.id == 0 || self.steps.iter().any(|s| s.id == p.id) {
                return no("Every step in the plan needs its own number, from 1 up.");
            }
            if p.piece.trim().is_empty() || p.concept.trim().is_empty() {
                return no("Every step needs a piece and a concept.");
            }
            if crate::text::word_count(&p.piece) > PIECE_WORDS {
                return no(format!(
                    "Step {} is too big: \"{}\". Add one new thing in each step, in at most {PIECE_WORDS} words, and give the rest steps of their own.",
                    p.id,
                    p.piece.trim()
                ));
            }
            let old = open
                .iter()
                .position(|s| s.id == p.id)
                .map(|i| open.remove(i));
            // A step that now teaches something else starts from scratch.
            let same = old
                .as_ref()
                .filter(|o| o.concept.trim().eq_ignore_ascii_case(p.concept.trim()));
            let step = Step {
                id: p.id,
                piece: p.piece.trim().into(),
                concept: p.concept.trim().into(),
                why: p.why.trim().into(),
                state: same.map_or(StepState::Todo, |k| k.state),
                taught: same.is_some_and(|k| k.taught),
                answers: same.map_or(0, |k| k.answers),
                wrong: same.map_or(0, |k| k.wrong),
                evidence: same.map(|k| k.evidence.clone()).unwrap_or_default(),
            };
            self.steps.push(step);
        }
        if self.steps.len() > MAX_STEPS {
            return no(format!("Keep the plan to {MAX_STEPS} steps or fewer."));
        }
        Ok(())
    }

    /// Counts an answer towards the step it was asked for. Decisions, such as
    /// picking a colour, show nothing about understanding, so they don't count.
    pub fn answered(&mut self, step: u32, question: &Block, correct: Option<bool>) {
        if question.is_decision() {
            return;
        }
        if let Some(s) = self.step_mut(step) {
            s.answers += 1;
            s.wrong += u32::from(correct == Some(false));
        }
    }

    /// The app has seen this build work.
    pub fn built(&mut self, step: u32, version: i64) {
        self.version = Some(version);
        self.building = None;
        if let Some(s) = self.step_mut(step) {
            s.state = StepState::Built;
        }
    }

    /// The build couldn't be made to work. The step stays learned, so the
    /// teacher can try again.
    pub fn build_failed(&mut self) {
        self.building = None;
    }

    /// Worth a mentor's attention.
    pub fn stuck(&self) -> bool {
        self.now()
            .is_some_and(|s| s.state == StepState::Learning && s.wrong >= 3)
    }
}

fn check_blocks(blocks: &[Block]) -> Rule {
    if blocks.is_empty() || blocks.len() > 8 {
        return no("Send between 1 and 8 blocks.");
    }
    let questions = blocks.iter().filter(|b| b.kind.is_question()).count();
    if questions > 1 || questions == 1 && !blocks.last().is_some_and(|b| b.kind.is_question()) {
        return no("Ask one question at most, as the last block.");
    }
    if blocks.iter().filter(|b| b.kind == BlockKind::Demo).count() > 1 {
        return no("One demo at a time.");
    }
    for b in blocks {
        if b.text.trim().is_empty() && b.kind != BlockKind::Code {
            return no("A block has no text.");
        }
        if !b.question.fits(b.kind) {
            return no(if b.kind.is_question() {
                "Give the question a type that goes with its kind. See the list of question types."
            } else {
                "Only a question can have a question type."
            });
        }
        if b.kind.is_question() {
            if crate::text::word_count(&b.text) > 45 {
                return no(
                    "The question is too long. Ask one short thing, and put the background in a say block.",
                );
            }
            if b.text.matches('?').count() > 1 && b.question != QuestionType::Decision {
                return no("That's more than one question. Ask one thing.");
            }
            if matches!(b.question, QuestionType::Gap | QuestionType::Bug)
                && !blocks.iter().any(|b| b.kind == BlockKind::Code)
            {
                return no("Show the code this question is about in a code block before it.");
            }
        }
        let texts: Vec<_> = b.options.iter().map(|o| o.text.trim()).collect();
        let bad = texts.iter().any(|t| t.is_empty())
            || (1..texts.len()).any(|i| texts[..i].contains(&texts[i]));
        match b.kind {
            BlockKind::Choose => {
                if !(2..=6).contains(&b.options.len()) || bad {
                    return no("A choose question needs 2 to 6 different options.");
                }
                if b.options.iter().filter(|o| o.correct).count() > 1 {
                    return no(
                        "A choose question can have one correct option, or none when it's their decision.",
                    );
                }
                let right = b.options.iter().any(|o| o.correct);
                if right == (b.question == QuestionType::Decision) {
                    return no(
                        "Mark one option correct, unless the type is decision. Then mark none.",
                    );
                }
            }
            BlockKind::Order | BlockKind::Match => {
                if !(2..=7).contains(&b.options.len()) || bad {
                    return no("Order and match questions need 2 to 7 different options.");
                }
                let pairs: Vec<_> = b.options.iter().map(|o| o.pair.trim()).collect();
                if b.kind == BlockKind::Match
                    && (pairs.iter().any(|p| p.is_empty())
                        || (1..pairs.len()).any(|i| pairs[..i].contains(&pairs[i])))
                {
                    return no("Every option in a match question needs its own pair.");
                }
            }
            BlockKind::Code if b.lines.is_empty() || b.lines.len() > 40 => {
                return no("A code block needs 1 to 40 lines.");
            }
            BlockKind::Say if crate::text::word_count(&b.text) > 130 => {
                return no("That's too much to read at once. Split it up, or show it instead.");
            }
            _ => {}
        }
    }
    Ok(())
}

// ---- questions ----

/// How a question was answered, and what the child sees about it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Answer {
    /// What they chose or wrote.
    pub given: Vec<String>,
    /// `None` when there's no right answer, or only the teacher can tell.
    pub correct: Option<bool>,
    pub reply: String,
    /// The right answer, when there is one.
    pub right: Vec<String>,
}

impl Block {
    /// The order options are shown in. Fixed for a seed, so a refresh doesn't
    /// move them, and shuffled so their position gives nothing away.
    pub fn shown_order(&self, seed: u64) -> Vec<usize> {
        let mut v: Vec<usize> = (0..self.options.len()).collect();
        let mut x = seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) ^ 0xD1B5_4A32_D192_ED03;
        for i in (1..v.len()).rev() {
            x ^= x << 13;
            x ^= x >> 7;
            x ^= x << 17;
            v.swap(i, (x % (i as u64 + 1)) as usize);
        }
        if self.kind != BlockKind::Choose && v.len() > 1 && v.is_sorted() {
            v.rotate_left(1);
        }
        v
    }

    /// True for a choice that's theirs to make.
    pub fn is_decision(&self) -> bool {
        self.question == QuestionType::Decision
            || self.kind == BlockKind::Choose && !self.options.iter().any(|o| o.correct)
    }

    /// Marks an answer. `picks` are positions in the shown order.
    pub fn answer(&self, seed: u64, picks: &[usize], written: &str) -> Rule<Answer> {
        if self.kind == BlockKind::Write {
            let written = written.trim();
            if written.is_empty() {
                return no("Write something first.");
            }
            return Ok(Answer {
                given: vec![written.into()],
                correct: None,
                reply: String::new(),
                right: vec![],
            });
        }
        let shown = self.shown_order(seed);
        let real: Vec<usize> = picks
            .iter()
            .filter_map(|p| shown.get(*p).copied())
            .collect();
        let mut distinct = real.clone();
        distinct.sort_unstable();
        distinct.dedup();
        let want = if self.kind == BlockKind::Choose {
            1
        } else {
            shown.len()
        };
        if real.len() != want || distinct.len() != want {
            return no("Finish your answer first.");
        }
        let o = &self.options;
        Ok(match self.kind {
            BlockKind::Choose => {
                let pick = &o[real[0]];
                Answer {
                    given: vec![pick.text.clone()],
                    correct: (!self.is_decision()).then_some(pick.correct),
                    reply: pick.reply.clone(),
                    right: o
                        .iter()
                        .filter(|x| x.correct)
                        .map(|x| x.text.clone())
                        .collect(),
                }
            }
            BlockKind::Order => Answer {
                given: real.iter().map(|i| o[*i].text.clone()).collect(),
                correct: Some(real.is_sorted()),
                reply: String::new(),
                right: o.iter().map(|x| x.text.clone()).collect(),
            },
            // Left sides stay in the order written; right sides are shuffled.
            BlockKind::Match => {
                let line = |a: usize, b: usize| format!("{} → {}", o[a].text, o[b].pair);
                Answer {
                    given: real.iter().enumerate().map(|(i, r)| line(i, *r)).collect(),
                    correct: Some(real.is_sorted()),
                    reply: String::new(),
                    right: (0..o.len()).map(|i| line(i, i)).collect(),
                }
            }
            _ => return no("There's nothing to answer there."),
        })
    }
}
