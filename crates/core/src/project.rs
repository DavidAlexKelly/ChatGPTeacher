//! One kid's project: everything they have shown so far, and the gates that
//! decide whether they can move on.

use crate::{hints::AttemptError, hints::HintLadder, settings::Settings, stage::Stage, text};
use serde::{Deserialize, Serialize};

/// Above this share of matching four-word runs, a note reads as pasted.
const COPIED: f32 = 0.5;

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "state", rename_all = "snake_case")]
pub enum Approval {
    #[default]
    NotAsked,
    Waiting,
    Approved,
    ChangesAsked {
        feedback: String,
    },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Rated {
    pub text: String,
    /// 1 (wild guess) to 5 (certain).
    pub confidence: u8,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct PlanWork {
    pub sources: Vec<String>,
    pub method: String,
    pub revisions: u32,
    pub approval: Approval,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Note {
    pub id: u32,
    pub text: String,
    pub source: String,
    /// Reads like a paste of something the AI said, so it doesn't count yet.
    pub copied: bool,
    /// The quiz question this note was written to fix.
    pub gap: Option<u32>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Verdict {
    True,
    PartlyTrue,
    False,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ClaimCheck {
    pub message_id: i64,
    pub claim: String,
    pub checked_in: String,
    pub verdict: Verdict,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct QuizItem {
    pub id: u32,
    pub question: String,
    /// What a good answer covers. Never sent to the kid before they answer.
    pub key: String,
    pub answer: Option<String>,
    /// 0 = missed, 1 = partly, 2 = got it.
    pub mark: Option<u8>,
    pub feedback: String,
    pub marked_by_mentor: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Quiz {
    pub predicted: u8,
    pub items: Vec<QuizItem>,
}

impl Quiz {
    /// Waiting for the kid's answers.
    pub fn is_open(&self) -> bool {
        self.items.iter().any(|i| i.answer.is_none())
    }
    pub fn is_marked(&self) -> bool {
        self.items.iter().all(|i| i.mark.is_some())
    }
    /// Only for a fully marked quiz.
    pub fn percent(&self) -> Option<u8> {
        if !self.is_marked() || self.items.is_empty() {
            return None;
        }
        let got: usize = self
            .items
            .iter()
            .filter_map(|i| i.mark)
            .map(usize::from)
            .sum();
        Some((got * 100 / (self.items.len() * 2)) as u8)
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Teaching {
    pub said: Vec<String>,
    /// The confused student's question the kid still owes an answer to.
    pub pending: Option<String>,
    pub answered: Vec<Exchange>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Exchange {
    pub question: String,
    pub answer: String,
}

/// Each score is 1 to 4, given by a mentor watching the live talk.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct TalkScore {
    pub accuracy: u8,
    pub depth: u8,
    pub answering: u8,
    pub knows_limits: u8,
    #[serde(default)]
    pub comment: String,
}

impl TalkScore {
    fn all(&self) -> [u8; 4] {
        [self.accuracy, self.depth, self.answering, self.knows_limits]
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Reflection {
    pub what_worked: String,
    pub what_was_hard: String,
    pub next_time: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Project {
    /// 1 for a kid's first project. Later projects get less help.
    pub number: u32,
    pub stage: Stage,
    pub finished: bool,
    pub question: String,
    pub question_approval: Approval,
    pub knows: Vec<Rated>,
    pub guesses: Vec<Rated>,
    pub plan: PlanWork,
    pub ladder: HintLadder,
    pub notes: Vec<Note>,
    pub claims: Vec<ClaimCheck>,
    pub quizzes: Vec<Quiz>,
    /// Set when a mentor sends the kid back past Recall: old scores don't count.
    pub needs_new_quiz: bool,
    pub teaching: Teaching,
    pub talk: Option<TalkScore>,
    pub reflection: Reflection,
    next_id: u32,
}

/// Everything a kid can do by filling in the workspace. Chat, quizzes and
/// moving on have their own methods because they involve the AI or a gate.
#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Action {
    SetQuestion {
        text: String,
    },
    SubmitQuestion,
    AddKnow {
        text: String,
        confidence: u8,
    },
    RemoveKnow {
        index: usize,
    },
    AddGuess {
        text: String,
        confidence: u8,
    },
    RemoveGuess {
        index: usize,
    },
    SavePlan {
        sources: Vec<String>,
        method: String,
    },
    SubmitPlan,
    AddNote {
        text: String,
        source: String,
        gap: Option<u32>,
    },
    EditNote {
        id: u32,
        text: String,
    },
    RemoveNote {
        id: u32,
    },
    CheckClaim {
        message_id: i64,
        claim: String,
        checked_in: String,
        verdict: Verdict,
    },
    NewProblem,
    SaveReflection {
        what_worked: String,
        what_was_hard: String,
        next_time: String,
    },
}

impl Action {
    fn stage(&self) -> Stage {
        use Action::*;
        match self {
            SetQuestion { .. } | SubmitQuestion => Stage::Choose,
            AddKnow { .. } | RemoveKnow { .. } | AddGuess { .. } | RemoveGuess { .. } => {
                Stage::Predict
            }
            SavePlan { .. } | SubmitPlan => Stage::Plan,
            AddNote { .. }
            | EditNote { .. }
            | RemoveNote { .. }
            | CheckClaim { .. }
            | NewProblem => Stage::Investigate,
            SaveReflection { .. } => Stage::Reflect,
        }
    }

    /// Everything the kid typed, for the safety check.
    pub fn free_text(&self) -> String {
        use Action::*;
        match self {
            SetQuestion { text }
            | AddKnow { text, .. }
            | AddGuess { text, .. }
            | EditNote { text, .. } => text.clone(),
            SavePlan { sources, method } => format!("{}\n{method}", sources.join("\n")),
            AddNote { text, source, .. } => format!("{text}\n{source}"),
            CheckClaim {
                claim, checked_in, ..
            } => format!("{claim}\n{checked_in}"),
            SaveReflection {
                what_worked,
                what_was_hard,
                next_time,
            } => {
                format!("{what_worked}\n{what_was_hard}\n{next_time}")
            }
            SubmitQuestion
            | RemoveKnow { .. }
            | RemoveGuess { .. }
            | SubmitPlan
            | RemoveNote { .. }
            | NewProblem => String::new(),
        }
    }
}

/// One line of the "to move on" checklist.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Need {
    pub text: String,
    pub done: bool,
}

/// A refusal, worded for the person who will read it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RuleError(pub String);

fn no<T>(msg: impl Into<String>) -> Result<T, RuleError> {
    Err(RuleError(msg.into()))
}

fn need(text: impl Into<String>, done: bool) -> Need {
    Need {
        text: text.into(),
        done,
    }
}

fn plural(n: usize, one: &str, many: &str) -> String {
    format!("{n} {}", if n == 1 { one } else { many })
}

impl Project {
    pub fn new(number: u32) -> Self {
        Project {
            number,
            stage: Stage::Choose,
            finished: false,
            question: String::new(),
            question_approval: Approval::NotAsked,
            knows: vec![],
            guesses: vec![],
            plan: PlanWork::default(),
            ladder: HintLadder::default(),
            notes: vec![],
            claims: vec![],
            quizzes: vec![],
            needs_new_quiz: false,
            teaching: Teaching::default(),
            talk: None,
            reflection: Reflection::default(),
            next_id: 1,
        }
    }

    fn id(&mut self) -> u32 {
        self.next_id += 1;
        self.next_id - 1
    }

    fn at(&self, stage: Stage) -> Result<(), RuleError> {
        if self.finished {
            return no("This project is finished.");
        }
        if self.stage != stage {
            return no(format!(
                "That belongs to the {} stage, and you're not there right now.",
                stage.name()
            ));
        }
        Ok(())
    }

    /// Apply a kid's edit. `ai_said` is what the AI has shown them so far, as
    /// `(message id, text)`.
    pub fn apply(&mut self, action: Action, ai_said: &[(i64, String)]) -> Result<(), RuleError> {
        self.at(action.stage())?;
        match action {
            Action::SetQuestion { text } => {
                if !text::has_substance(&text, 4) {
                    return no(
                        "Write your question as a full sentence, so someone else would understand it.",
                    );
                }
                if text.trim() != self.question {
                    self.question = text.trim().into();
                    self.question_approval = Approval::NotAsked;
                }
            }
            Action::SubmitQuestion => {
                if self.question.is_empty() {
                    return no("Write your question first.");
                }
                if self.question_approval != Approval::Approved {
                    self.question_approval = Approval::Waiting;
                }
            }
            Action::AddKnow { text, confidence } => add_rated(&mut self.knows, text, confidence)?,
            Action::AddGuess { text, confidence } => {
                add_rated(&mut self.guesses, text, confidence)?
            }
            Action::RemoveKnow { index } => remove_at(&mut self.knows, index)?,
            Action::RemoveGuess { index } => remove_at(&mut self.guesses, index)?,
            Action::SavePlan { sources, method } => {
                let sources: Vec<String> = sources
                    .iter()
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
                    .collect();
                let method = method.trim().to_string();
                if sources.is_empty() || !text::has_substance(&method, 5) {
                    return no("Add at least one source and a sentence about what you'll do.");
                }
                let first = self.plan.method.is_empty();
                if sources == self.plan.sources && method == self.plan.method {
                    return Ok(());
                }
                self.plan.revisions += u32::from(!first);
                self.plan.sources = sources;
                self.plan.method = method;
                self.plan.approval = Approval::NotAsked;
            }
            Action::SubmitPlan => {
                if self.plan.method.is_empty() {
                    return no("Save your plan first.");
                }
                if self.plan.revisions == 0 {
                    return no(
                        "Improve your plan at least once before you send it. What did the coach ask about?",
                    );
                }
                if self.plan.approval != Approval::Approved {
                    self.plan.approval = Approval::Waiting;
                }
            }
            Action::AddNote { text, source, gap } => {
                self.check_note(&text, None)?;
                if source.trim().is_empty() {
                    return no("Say where you found this.");
                }
                if let Some(g) = gap
                    && !self.gaps().iter().any(|i| i.id == g)
                {
                    return no("That gap is already closed.");
                }
                let id = self.id();
                self.notes.push(Note {
                    id,
                    copied: is_copied(&text, ai_said),
                    text: text.trim().into(),
                    source: source.trim().into(),
                    gap,
                });
            }
            Action::EditNote { id, text } => {
                self.check_note(&text, Some(id))?;
                let copied = is_copied(&text, ai_said);
                let Some(n) = self.notes.iter_mut().find(|n| n.id == id) else {
                    return no("That note isn't there any more.");
                };
                n.text = text.trim().into();
                n.copied = copied;
            }
            Action::RemoveNote { id } => self.notes.retain(|n| n.id != id),
            Action::CheckClaim {
                message_id,
                claim,
                checked_in,
                verdict,
            } => {
                if !ai_said.iter().any(|(id, _)| *id == message_id) {
                    return no("Pick something the AI told you.");
                }
                if self.claims.iter().any(|c| c.message_id == message_id) {
                    return no("You've already checked that one. Pick another.");
                }
                if !text::has_substance(&claim, 3) {
                    return no("Write the claim you checked.");
                }
                if checked_in.trim().chars().count() < 3 {
                    return no("Say where you checked it.");
                }
                self.claims.push(ClaimCheck {
                    message_id,
                    claim: claim.trim().into(),
                    checked_in: checked_in.trim().into(),
                    verdict,
                });
            }
            Action::NewProblem => self.ladder.reset(),
            Action::SaveReflection {
                what_worked,
                what_was_hard,
                next_time,
            } => {
                self.reflection = Reflection {
                    what_worked: what_worked.trim().into(),
                    what_was_hard: what_was_hard.trim().into(),
                    next_time: next_time.trim().into(),
                };
            }
        }
        Ok(())
    }

    fn check_note(&self, note: &str, editing: Option<u32>) -> Result<(), RuleError> {
        if !text::has_substance(note, 6) {
            return no("Write a full sentence, so it still makes sense to you next week.");
        }
        let twin = |n: &&Note| Some(n.id) != editing && text::similarity(&n.text, note) > 0.8;
        if self.notes.iter().any(|n| twin(&n)) {
            return no("You already have a note that says this.");
        }
        Ok(())
    }

    // ---- hints ----

    pub fn attempt(&mut self, attempt: &str) -> Result<u8, RuleError> {
        self.at(Stage::Investigate)?;
        self.ladder.attempt(attempt, self.number).map_err(|e| {
            RuleError(match e {
                AttemptError::TooShort => "Tell me a bit more about what you tried, even if it didn't work.".into(),
                AttemptError::SameAsBefore => {
                    "That's close to what you tried before. Try something different, then come back.".into()
                }
            })
        })
    }

    // ---- quiz ----

    pub fn open_quiz(&self) -> Option<&Quiz> {
        self.quizzes.last().filter(|q| q.is_open())
    }

    /// Questions from the last failed quiz that no new note has dealt with.
    pub fn gaps(&self) -> Vec<&QuizItem> {
        let Some(q) = self.quizzes.last().filter(|q| q.is_marked()) else {
            return vec![];
        };
        if self.stage > Stage::Recall {
            return vec![];
        }
        q.items
            .iter()
            .filter(|i| i.mark < Some(2))
            .filter(|i| !self.notes.iter().any(|n| n.gap == Some(i.id) && !n.copied))
            .collect()
    }

    pub fn can_start_quiz(&self) -> Result<(), RuleError> {
        self.at(Stage::Recall)?;
        match self.quizzes.last() {
            Some(q) if q.is_open() => no("You already have a quiz open."),
            Some(q) if !q.is_marked() => no("Your last quiz is still being marked."),
            _ => Ok(()),
        }
    }

    /// `items` are `(question, answer key)` pairs.
    pub fn start_quiz(
        &mut self,
        predicted: u8,
        items: Vec<(String, String)>,
    ) -> Result<(), RuleError> {
        self.can_start_quiz()?;
        if predicted > 100 {
            return no("Your prediction should be between 0 and 100.");
        }
        if items.is_empty() {
            return no("There are no questions yet.");
        }
        let items = items
            .into_iter()
            .map(|(question, key)| QuizItem {
                id: self.id(),
                question,
                key,
                answer: None,
                mark: None,
                feedback: String::new(),
                marked_by_mentor: false,
            })
            .collect();
        self.quizzes.push(Quiz { predicted, items });
        Ok(())
    }

    pub fn answer_quiz(&mut self, answers: Vec<String>) -> Result<(), RuleError> {
        self.at(Stage::Recall)?;
        let Some(q) = self.quizzes.last_mut().filter(|q| q.is_open()) else {
            return no("There's no quiz open.");
        };
        if answers.len() != q.items.len() {
            return no("Answer every question. \"I don't remember\" is an honest answer.");
        }
        if answers.iter().any(|a| a.trim().is_empty()) {
            return no("Answer every question. \"I don't remember\" is an honest answer.");
        }
        for (item, a) in q.items.iter_mut().zip(answers) {
            item.answer = Some(a.trim().into());
        }
        Ok(())
    }

    /// Mark one answer. A mentor's mark always wins over the AI's.
    pub fn mark(
        &mut self,
        item_id: u32,
        mark: u8,
        feedback: String,
        by_mentor: bool,
        s: &Settings,
    ) -> Result<(), RuleError> {
        if mark > 2 {
            return no("Marks go from 0 to 2.");
        }
        let Some(q) = self.quizzes.last_mut() else {
            return no("There's no quiz to mark.");
        };
        let was_marked = q.is_marked();
        let Some(i) = q.items.iter_mut().find(|i| i.id == item_id) else {
            return no("Only the latest quiz can be marked.");
        };
        if i.answer.is_none() {
            return no("That question hasn't been answered yet.");
        }
        if i.marked_by_mentor && !by_mentor {
            return Ok(());
        }
        i.mark = Some(mark);
        i.feedback = feedback;
        i.marked_by_mentor = by_mentor;
        if !was_marked && q.is_marked() {
            self.needs_new_quiz = false;
        }
        // A quiz below the pass mark leads back to the gaps, not to a dead end.
        if self.stage == Stage::Recall
            && self
                .quizzes
                .last()
                .and_then(Quiz::percent)
                .is_some_and(|p| p < s.quiz_pass_percent)
        {
            self.stage = Stage::Investigate;
            self.ladder.reset();
        }
        Ok(())
    }

    fn quiz_passed(&self, s: &Settings) -> bool {
        !self.needs_new_quiz
            && self
                .quizzes
                .last()
                .and_then(Quiz::percent)
                .is_some_and(|p| p >= s.quiz_pass_percent)
    }

    // ---- teach ----

    /// The kid says something to the confused student. `answers_question` is
    /// whether it really dealt with the question that was waiting.
    pub fn teach(&mut self, said: &str, answers_question: bool) -> Result<(), RuleError> {
        self.at(Stage::Teach)?;
        self.teaching.said.push(said.trim().into());
        if answers_question && let Some(question) = self.teaching.pending.take() {
            self.teaching.answered.push(Exchange {
                question,
                answer: said.trim().into(),
            });
        }
        Ok(())
    }

    pub fn student_asks(&mut self, question: &str) {
        if self.stage == Stage::Teach {
            self.teaching.pending = Some(question.into());
        }
    }

    // ---- gates ----

    /// The checklist for the current stage.
    pub fn needs(&self, s: &Settings) -> Vec<Need> {
        match self.stage {
            Stage::Choose => vec![
                need(
                    "Write a question you really want to answer",
                    !self.question.is_empty(),
                ),
                need(
                    "A mentor says yes to your question",
                    self.question_approval == Approval::Approved,
                ),
            ],
            Stage::Predict => vec![
                need(
                    format!(
                        "Write {} you already know",
                        plural(s.min_knows, "thing", "things")
                    ),
                    self.knows.len() >= s.min_knows,
                ),
                need(
                    format!(
                        "Make {} about what you'll find out",
                        plural(s.min_guesses, "guess", "guesses")
                    ),
                    self.guesses.len() >= s.min_guesses,
                ),
            ],
            Stage::Plan => vec![
                need(
                    format!(
                        "List at least {}",
                        plural(s.min_sources, "source", "sources")
                    ),
                    self.plan.sources.len() >= s.min_sources,
                ),
                need("Say what you'll do with them", !self.plan.method.is_empty()),
                need("Improve your plan at least once", self.plan.revisions > 0),
                need(
                    "A mentor says yes to your plan",
                    self.plan.approval == Approval::Approved,
                ),
            ],
            Stage::Investigate => {
                let good = self.notes.iter().filter(|n| !n.copied).count();
                let mut v = vec![
                    need(
                        format!(
                            "Write {} in your own words",
                            plural(s.min_notes, "note", "notes")
                        ),
                        good >= s.min_notes,
                    ),
                    need(
                        format!(
                            "Check {} the AI told you somewhere else",
                            plural(s.min_claim_checks, "thing", "things")
                        ),
                        self.claims.len() >= s.min_claim_checks,
                    ),
                ];
                if self.failed_quiz(s) {
                    v.push(need(
                        "Write a new note for each gap from your quiz",
                        self.gaps().is_empty(),
                    ));
                }
                v
            }
            Stage::Recall => vec![
                need(
                    "Guess your score, then take the quiz with your notes hidden",
                    self.quizzes.iter().any(Quiz::is_marked),
                ),
                need(
                    format!("Score {}% or more", s.quiz_pass_percent),
                    self.quiz_passed(s),
                ),
            ],
            Stage::Teach => {
                let said: usize = self.teaching.said.iter().map(|t| text::word_count(t)).sum();
                vec![
                    need("Explain your main ideas", said >= s.min_teaching_words),
                    need(
                        format!(
                            "Answer {} from the student",
                            plural(s.min_followups, "question", "questions")
                        ),
                        self.teaching.answered.len() >= s.min_followups,
                    ),
                ]
            }
            Stage::Prove => vec![
                need(
                    "Give your talk and answer live questions",
                    self.talk.is_some(),
                ),
                need(
                    "A mentor agrees you know your stuff",
                    self.talk
                        .as_ref()
                        .is_some_and(|t| t.all().iter().all(|v| *v >= s.min_prove_score)),
                ),
            ],
            Stage::Reflect => {
                let ok = |t: &str| text::has_substance(t, 5);
                vec![
                    need(
                        "Write what worked and what was hard",
                        ok(&self.reflection.what_worked) && ok(&self.reflection.what_was_hard),
                    ),
                    need(
                        "Name one thing you'll do differently next time",
                        ok(&self.reflection.next_time),
                    ),
                ]
            }
        }
    }

    fn failed_quiz(&self, s: &Settings) -> bool {
        self.quizzes
            .last()
            .and_then(Quiz::percent)
            .is_some_and(|p| p < s.quiz_pass_percent)
    }

    /// Move on one stage, only if every need is met. The only way forward for a kid.
    pub fn advance(&mut self, s: &Settings) -> Result<(), RuleError> {
        if self.finished {
            return no("This project is finished.");
        }
        if let Some(n) = self.needs(s).into_iter().find(|n| !n.done) {
            return no(format!("Not yet. Still to do: {}.", lower_first(&n.text)));
        }
        self.step();
        Ok(())
    }

    fn step(&mut self) {
        match self.stage.next() {
            Some(next) => self.stage = next,
            None => self.finished = true,
        }
    }

    // ---- mentor only ----

    pub fn decide_question(&mut self, ok: bool, feedback: String) -> Result<(), RuleError> {
        self.at(Stage::Choose)?;
        decide(&mut self.question_approval, ok, feedback)
    }

    pub fn decide_plan(&mut self, ok: bool, feedback: String) -> Result<(), RuleError> {
        self.at(Stage::Plan)?;
        decide(&mut self.plan.approval, ok, feedback)
    }

    pub fn score_talk(&mut self, score: TalkScore) -> Result<(), RuleError> {
        self.at(Stage::Prove)?;
        if score.all().iter().any(|v| !(1..=4).contains(v)) {
            return no("Scores go from 1 to 4.");
        }
        self.talk = Some(score);
        Ok(())
    }

    /// Mentor override: move on although something is missing.
    pub fn force_advance(&mut self) -> Result<(), RuleError> {
        if self.finished {
            return no("This project is finished.");
        }
        self.drop_unmarked_quiz();
        self.step();
        Ok(())
    }

    /// Mentor sends the kid back. Later proof has to be earned again.
    pub fn send_back(&mut self, to: Stage) -> Result<(), RuleError> {
        if self.finished {
            return no("This project is finished.");
        }
        if to >= self.stage {
            return no("Pick an earlier stage.");
        }
        self.drop_unmarked_quiz();
        self.stage = to;
        if to <= Stage::Choose {
            self.question_approval = Approval::NotAsked;
        }
        if to <= Stage::Plan {
            self.plan.approval = Approval::NotAsked;
        }
        if to <= Stage::Recall {
            self.needs_new_quiz = true;
        }
        if to <= Stage::Teach {
            self.teaching = Teaching::default();
        }
        self.talk = None;
        self.ladder.reset();
        Ok(())
    }

    fn drop_unmarked_quiz(&mut self) {
        self.quizzes.retain(Quiz::is_marked);
    }
}

fn decide(a: &mut Approval, ok: bool, feedback: String) -> Result<(), RuleError> {
    if *a != Approval::Waiting {
        return no("There's nothing waiting for approval.");
    }
    if !ok && feedback.trim().is_empty() {
        return no("Say what should change.");
    }
    *a = if ok {
        Approval::Approved
    } else {
        Approval::ChangesAsked {
            feedback: feedback.trim().into(),
        }
    };
    Ok(())
}

fn add_rated(list: &mut Vec<Rated>, t: String, confidence: u8) -> Result<(), RuleError> {
    if !(1..=5).contains(&confidence) {
        return no("Say how sure you are, from 1 to 5.");
    }
    if !text::has_substance(&t, 3) {
        return no("Write a bit more than that.");
    }
    if list.iter().any(|r| text::similarity(&r.text, &t) > 0.8) {
        return no("You've already written that one.");
    }
    list.push(Rated {
        text: t.trim().into(),
        confidence,
    });
    Ok(())
}

fn remove_at(list: &mut Vec<Rated>, index: usize) -> Result<(), RuleError> {
    if index >= list.len() {
        return no("That's already gone.");
    }
    list.remove(index);
    Ok(())
}

fn is_copied(note: &str, ai_said: &[(i64, String)]) -> bool {
    ai_said
        .iter()
        .any(|(_, t)| text::copied_share(note, t) >= COPIED)
}

fn lower_first(s: &str) -> String {
    let mut c = s.chars();
    c.next()
        .map(|f| f.to_lowercase().chain(c).collect())
        .unwrap_or_default()
}
