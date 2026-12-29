//! What the app asks of an AI, and the two things that can answer: Claude, or
//! the scripted demo.

pub mod claude;
pub mod demo;
pub mod skills;

use async_trait::async_trait;
use club_core::{Stage, project::Note};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Role {
    Kid,
    Coach,
}

/// Everything one coaching reply needs, and nothing it doesn't.
#[derive(Debug, Clone)]
pub struct TutorJob {
    pub stage: Stage,
    pub hint_level: u8,
    /// The kid's main question, which the AI must never just answer.
    pub question: String,
    /// Stage-specific project details, already escaped.
    pub project: String,
    pub history: Vec<(Role, String)>,
    pub kid_says: String,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Verdict {
    pub ok: bool,
    pub reason: String,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Mark {
    pub mark: u8,
    pub feedback: String,
}

pub struct Answered<'a> {
    pub question: &'a str,
    pub key: &'a str,
    pub answer: &'a str,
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
    /// `rejected` is an earlier reply and why the checker turned it down.
    async fn tutor(&self, job: &TutorJob, rejected: Option<(&str, &str)>) -> AiResult<String>;
    async fn check(&self, job: &TutorJob, reply: &str) -> AiResult<Verdict>;
    /// `Some(reason)` when a mentor should know about this text.
    async fn concern(&self, text: &str) -> AiResult<Option<String>>;
    /// `(question, answer key)` for each note, in order.
    async fn write_quiz(&self, question: &str, notes: &[Note]) -> AiResult<Vec<(String, String)>>;
    async fn mark_quiz(&self, answers: &[Answered<'_>]) -> AiResult<Vec<Mark>>;
    /// Did the kid deal with the student's question, right or wrong?
    async fn addresses(&self, question: &str, answer: &str) -> AiResult<bool>;
    async fn talk_questions(&self, project: &str) -> AiResult<Vec<String>>;
}

/// Keeps a kid's text from closing the tags it is wrapped in.
pub fn esc(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}
