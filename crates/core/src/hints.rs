use crate::text;
use serde::{Deserialize, Serialize};

/// Help gets bigger one step at a time, and every step costs a real attempt.
///
/// 0 = questions only, 1 = small hint, 2 = bigger hint, 3 = worked example of a
/// *similar* problem. The answer itself is never a level.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct HintLadder {
    pub level: u8,
    pub attempts: Vec<String>,
}

pub const TOP_LEVEL: u8 = 3;

/// Support fades: later projects stop lower on the ladder.
pub fn max_level(project_number: u32) -> u8 {
    match project_number {
        0 | 1 => 3,
        2 => 2,
        _ => 1,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AttemptError {
    TooShort,
    SameAsBefore,
}

impl HintLadder {
    /// Record a real attempt and climb one step, up to this project's limit.
    pub fn attempt(&mut self, attempt: &str, project_number: u32) -> Result<u8, AttemptError> {
        if !text::has_substance(attempt, 5) {
            return Err(AttemptError::TooShort);
        }
        if self
            .attempts
            .iter()
            .any(|a| text::similarity(a, attempt) > 0.75)
        {
            return Err(AttemptError::SameAsBefore);
        }
        self.attempts.push(attempt.trim().to_string());
        self.level = (self.level + 1).min(max_level(project_number));
        Ok(self.level)
    }

    pub fn reset(&mut self) {
        *self = HintLadder::default();
    }
}
