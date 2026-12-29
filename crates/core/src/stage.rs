use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Stage {
    Choose,
    Predict,
    Plan,
    Investigate,
    Recall,
    Teach,
    Prove,
    Reflect,
}

impl Stage {
    pub const ALL: [Stage; 8] = [
        Stage::Choose,
        Stage::Predict,
        Stage::Plan,
        Stage::Investigate,
        Stage::Recall,
        Stage::Teach,
        Stage::Prove,
        Stage::Reflect,
    ];

    pub fn next(self) -> Option<Stage> {
        Stage::ALL.get(self as usize + 1).copied()
    }

    pub fn name(self) -> &'static str {
        match self {
            Stage::Choose => "choose",
            Stage::Predict => "predict",
            Stage::Plan => "plan",
            Stage::Investigate => "investigate",
            Stage::Recall => "recall",
            Stage::Teach => "teach",
            Stage::Prove => "prove",
            Stage::Reflect => "reflect",
        }
    }

    /// The skill that shapes the AI in this stage. `None` means the AI is off.
    pub fn skill(self) -> Option<&'static str> {
        match self {
            Stage::Choose => Some("question-coach"),
            Stage::Predict => Some("prediction-prompter"),
            Stage::Plan => Some("plan-critic"),
            Stage::Investigate => Some("socratic-hints"),
            Stage::Recall => Some("quizmaster"),
            Stage::Teach => Some("confused-student"),
            Stage::Prove => None,
            Stage::Reflect => Some("reflection-coach"),
        }
    }

    /// Recall uses the AI to write and mark a quiz, but never to chat: a chat
    /// box beside a closed-notes quiz would be a way round it.
    pub fn has_chat(self) -> bool {
        !matches!(self, Stage::Recall | Stage::Prove)
    }
}
