//! The rules of the Learning Club, with no network and no database.
//!
//! The AI decides how to teach. This crate decides what it's allowed to do:
//! nothing gets built before the idea behind it has been learned.

pub mod course;
pub mod level;
pub mod maker;
mod old;
pub mod safety;
pub mod text;
pub mod tools;
pub mod tweak;
pub mod variables;

/// Something that isn't allowed, worded for whoever tried it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RuleError(pub String);

impl std::fmt::Display for RuleError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}
impl std::error::Error for RuleError {}
