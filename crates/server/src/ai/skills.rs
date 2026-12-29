use club_core::Stage;
use std::{collections::HashMap, path::Path};

const BUILT_IN: &[(&str, &str)] = &[
    ("base", include_str!("../../../../skills/base.md")),
    (
        "question-coach",
        include_str!("../../../../skills/question-coach.md"),
    ),
    (
        "prediction-prompter",
        include_str!("../../../../skills/prediction-prompter.md"),
    ),
    (
        "plan-critic",
        include_str!("../../../../skills/plan-critic.md"),
    ),
    (
        "socratic-hints",
        include_str!("../../../../skills/socratic-hints.md"),
    ),
    (
        "quizmaster",
        include_str!("../../../../skills/quizmaster.md"),
    ),
    (
        "confused-student",
        include_str!("../../../../skills/confused-student.md"),
    ),
    (
        "reflection-coach",
        include_str!("../../../../skills/reflection-coach.md"),
    ),
    ("checker", include_str!("../../../../skills/checker.md")),
    ("safety", include_str!("../../../../skills/safety.md")),
    (
        "talk-questions",
        include_str!("../../../../skills/talk-questions.md"),
    ),
];

#[derive(Debug, Clone)]
struct Skill {
    instructions: String,
    safe_questions: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct Skills(HashMap<&'static str, Skill>);

impl Skills {
    /// Reads every skill from `dir`, or uses the built-in copies.
    pub fn load(dir: Option<&Path>) -> Result<Self, String> {
        let mut map = HashMap::new();
        for (name, built_in) in BUILT_IN {
            let text = match dir {
                Some(d) => {
                    let path = d.join(format!("{name}.md"));
                    std::fs::read_to_string(&path)
                        .map_err(|e| format!("{}: {e}", path.display()))?
                }
                None => built_in.to_string(),
            };
            let (instructions, list) = text.split_once("## Safe questions").unwrap_or((&text, ""));
            map.insert(
                *name,
                Skill {
                    instructions: instructions.trim().into(),
                    safe_questions: list
                        .lines()
                        .filter_map(|l| l.trim().strip_prefix("- "))
                        .map(|l| l.trim().into())
                        .collect(),
                },
            );
        }
        for name in Stage::ALL.iter().filter_map(|s| s.skill()) {
            if map[name].safe_questions.is_empty() {
                return Err(format!("{name}.md needs a \"## Safe questions\" list"));
            }
        }
        Ok(Skills(map))
    }

    pub fn text(&self, name: &str) -> &str {
        &self.0[name].instructions
    }

    /// The full instructions for coaching in a stage.
    pub fn coaching(&self, stage: Stage) -> String {
        let skill = stage.skill().map(|s| self.text(s)).unwrap_or_default();
        format!("{}\n\n{skill}", self.text("base"))
    }

    /// A pre-written question that is always safe to show. `turn` rotates them.
    pub fn safe_question(&self, stage: Stage, turn: usize) -> String {
        let list = stage
            .skill()
            .map(|s| self.0[s].safe_questions.as_slice())
            .unwrap_or_default();
        list.get(turn % list.len().max(1))
            .cloned()
            .unwrap_or_default()
    }
}
