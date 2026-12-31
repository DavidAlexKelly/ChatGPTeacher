use crate::library::Library;
use std::{collections::HashMap, path::Path};

macro_rules! built_in {
    ($($name:literal),*) => {
        &[$(($name, include_str!(concat!("../../../../skills/", $name, ".md")))),*]
    };
}

const BUILT_IN: &[(&str, &str)] = built_in![
    "teacher",
    "teacher-format",
    "questions",
    "builder",
    "kits",
    "kit-picker",
    "checker",
    "build-checker",
    "safety",
    "fallback",
    "kit",
    "parts",
    "levels",
    "level-picker",
    "tweaks",
    "blocks",
    "helper",
    "maker-checker"
];

/// The AI's instructions, in plain English.
#[derive(Debug, Clone)]
pub struct Skills(HashMap<&'static str, String>, Library);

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
            map.insert(*name, text.trim().to_string());
        }
        let library = Library::read(&map["kits"])?;
        let skills = Skills(map, library);
        if skills.fallbacks().next().is_none() {
            return Err("fallback.md needs at least one line starting with \"- \"".into());
        }
        Ok(skills)
    }

    pub fn library(&self) -> &Library {
        &self.1
    }

    pub fn text(&self, name: &str) -> &str {
        &self.0[name]
    }

    fn fallbacks(&self) -> impl Iterator<Item = &str> {
        self.text("fallback")
            .lines()
            .filter_map(|l| l.trim().strip_prefix("- "))
    }

    /// A pre-written message that is always safe to show. `n` rotates them.
    pub fn fallback(&self, n: usize) -> String {
        let all: Vec<_> = self.fallbacks().collect();
        all[n % all.len()].trim().to_string()
    }
}
