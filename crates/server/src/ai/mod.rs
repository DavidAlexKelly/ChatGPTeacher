//! What the app asks of an AI, and the two things that can answer: Claude, or
//! the scripted demo.

pub mod claude;
pub mod demo;
pub mod skills;

use crate::db::Turn;
use async_trait::async_trait;
use club_core::course::{Course, Lesson};
use std::sync::{Mutex, PoisonError};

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
    /// `demo`, `reward` or `change`.
    pub kind: String,
    pub instructions: String,
    pub age: u8,
    pub title: String,
    /// The file to start from. Empty for a new one.
    pub html: String,
    /// What went wrong with `html`, when it's a failed try.
    pub errors: Vec<String>,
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
    /// The builder's raw text. `on_text` gets each piece as it's written.
    async fn build(
        &self,
        job: &BuildJob,
        on_text: &(dyn Fn(&str) + Send + Sync),
        m: &Meter,
    ) -> AiResult<String>;
    async fn check_build(&self, job: &BuildJob, html: &str, m: &Meter) -> AiResult<Verdict>;
}

/// Keeps a kid's text from closing the tags it is wrapped in.
pub fn esc(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}
