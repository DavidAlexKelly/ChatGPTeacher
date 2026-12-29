use serde::{Deserialize, Serialize};

/// Club-wide thresholds. Mentors can change these.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Settings {
    pub min_knows: usize,
    pub min_guesses: usize,
    pub min_sources: usize,
    pub min_notes: usize,
    pub min_claim_checks: usize,
    pub quiz_questions: usize,
    pub quiz_pass_percent: u8,
    pub min_teaching_words: usize,
    pub min_followups: usize,
    /// Each of the four live-talk scores (1 to 4) must reach this.
    pub min_prove_score: u8,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            min_knows: 3,
            min_guesses: 2,
            min_sources: 2,
            min_notes: 5,
            min_claim_checks: 1,
            quiz_questions: 5,
            quiz_pass_percent: 70,
            min_teaching_words: 40,
            min_followups: 3,
            min_prove_score: 2,
        }
    }
}

impl Settings {
    /// Rejects values that would switch a gate off or make it impossible.
    pub fn validate(&self) -> Result<(), String> {
        let count = |name: &str, v: usize, lo: usize, hi: usize| {
            if (lo..=hi).contains(&v) {
                Ok(())
            } else {
                Err(format!("{name} must be between {lo} and {hi}"))
            }
        };
        count("Things they know", self.min_knows, 1, 10)?;
        count("Guesses", self.min_guesses, 1, 10)?;
        count("Sources", self.min_sources, 1, 6)?;
        count("Notes", self.min_notes, 1, 20)?;
        count("Checked claims", self.min_claim_checks, 0, 5)?;
        count("Quiz questions", self.quiz_questions, 1, 10)?;
        count("Quiz pass mark", self.quiz_pass_percent as usize, 10, 100)?;
        count("Teaching words", self.min_teaching_words, 10, 300)?;
        count("Follow-up answers", self.min_followups, 1, 8)?;
        count("Live talk score", self.min_prove_score as usize, 1, 4)?;
        if self.quiz_questions > self.min_notes {
            return Err("There can't be more quiz questions than required notes".into());
        }
        Ok(())
    }
}
