//! The ready-made systems in `app/kits` that games are built from, so the AI
//! doesn't write them again each time. `skills/kits.md` has a guide for each. The
//! builder always sees one line for each, and the whole guide only for the few
//! it needs. Children and mentors never see any of this.

use crate::{db, error::Api};
use rusqlite::{Connection, params};
use std::{collections::BTreeMap, sync::OnceLock};

/// More guides than this cost more to read than they save.
pub const MOST_PICKED: usize = 6;
const LONGEST_GAP: usize = 60;

#[derive(Debug, Clone)]
pub struct Library {
    /// How all of them work.
    about: String,
    kits: Vec<Guide>,
}
#[derive(Debug, Clone)]
struct Guide {
    name: String,
    line: String,
    text: String,
}

impl Library {
    /// Reads `kits.md`: the part before the first kit, then `## name`, `> its
    /// one line`, and its guide.
    pub fn read(text: &str) -> Result<Self, String> {
        let mut parts = format!("\n{text}")
            .split("\n## ")
            .map(str::to_string)
            .collect::<Vec<_>>();
        // The first two are the title and "How they all work".
        if parts.len() < 3 {
            return Err("kits.md needs a part about all kits, and then a part for each".into());
        }
        let rest = parts.split_off(2);
        let kits = rest
            .iter()
            .map(|p| {
                let (name, text) = p.split_once('\n').unwrap_or((p, ""));
                let line = text
                    .lines()
                    .find_map(|l| l.strip_prefix("> "))
                    .ok_or_else(|| format!("kits.md: {name} needs a line starting with \"> \""))?;
                Ok(Guide {
                    name: name.trim().into(),
                    line: line.trim().into(),
                    text: p.trim().into(),
                })
            })
            .collect::<Result<_, String>>()?;
        Ok(Library {
            about: parts.join("\n## ").trim().into(),
            kits,
        })
    }

    pub fn about(&self) -> &str {
        &self.about
    }

    /// One line for each.
    pub fn list(&self) -> String {
        self.kits
            .iter()
            .map(|k| format!("- {}: {}", k.name, k.line))
            .collect::<Vec<_>>()
            .join("\n")
    }

    /// The guides for these, in the same order each time so they can be cached.
    pub fn guides(&self, names: &[String]) -> String {
        self.kits
            .iter()
            .filter(|k| names.contains(&k.name))
            .map(|k| format!("## {}", k.text))
            .collect::<Vec<_>>()
            .join("\n\n")
    }

    /// Only the ones that exist, each once.
    pub fn known(&self, names: impl IntoIterator<Item = String>) -> Vec<String> {
        let mut all: Vec<String> = names.into_iter().filter(|n| self.has(n)).collect();
        all.sort();
        all.dedup();
        all
    }

    pub fn has(&self, name: &str) -> bool {
        self.kits.iter().any(|k| k.name == name)
    }
}

/// The ones this server was built with, which are those the app has.
pub fn built_in() -> &'static Library {
    static ALL: OnceLock<Library> = OnceLock::new();
    ALL.get_or_init(|| {
        Library::read(include_str!("../../../skills/kits.md")).expect("kits.md is tested")
    })
}

/// The kits a project imports, whether they exist or not.
pub fn used_in(html: &str) -> Vec<String> {
    let mut all: Vec<String> = ["'kits/", "\"kits/"]
        .iter()
        .flat_map(|open| html.split(open).skip(1))
        .map(|rest| {
            rest.chars()
                .take_while(|c| c.is_ascii_alphanumeric() || *c == '-')
                .collect::<String>()
        })
        .collect();
    all.sort();
    all.dedup();
    all
}

/// Says which import isn't a kit, in words the builder can act on.
pub fn check(html: &str) -> Result<(), String> {
    for name in used_in(html) {
        if !built_in().has(&name) {
            let all: Vec<&str> = built_in().kits.iter().map(|k| k.name.as_str()).collect();
            return Err(format!(
                "There's no 'kits/{name}'. There are only: {}",
                all.join(", ")
            ));
        }
    }
    Ok(())
}

/// Takes out the lines that load a kit, for code a child can watch.
pub fn hide(code: &str) -> String {
    code.split_inclusive('\n')
        .filter(|l| !l.contains("'kits/") && !l.contains("\"kits/"))
        .collect()
}

// ---- what's used, and what's missing ----

/// Tidies a system the builder says it had to write itself. Plain words only,
/// because this is kept apart from any child and must say nothing about them.
fn tidy_gap(gap: &str) -> String {
    let plain: String = gap
        .chars()
        .map(|c| if c.is_alphabetic() { c } else { ' ' })
        .collect();
    let words: Vec<&str> = plain.split_whitespace().take(8).collect();
    let text = words.join(" ").to_lowercase();
    text.chars().take(LONGEST_GAP).collect()
}

/// Counts what a finished build used, by day. It isn't linked to a child.
pub fn note(c: &Connection, used: &[String], gap: &str) -> Api<()> {
    // Leave it out if a word in it is somebody's nickname, in case it was meant that way.
    let somebody = c
        .prepare("SELECT nickname FROM kids")?
        .query_map([], |r| r.get::<_, String>(0))?
        .collect::<Result<Vec<_>, _>>()?
        .iter()
        .any(|n| format!(" {} ", tidy_gap(gap)).contains(&format!(" {} ", tidy_gap(n))));
    let gap = if somebody {
        String::new()
    } else {
        tidy_gap(gap)
    };
    let all = used.iter().map(|k| ("kit", k.as_str()));
    let gap = (!gap.is_empty()).then_some(("gap", gap.as_str()));
    for (what, name) in all.chain(gap) {
        c.execute(
            "INSERT INTO library(day, what, name, times) VALUES(?1,?2,?3,1)
             ON CONFLICT DO UPDATE SET times=times+1",
            params![db::now() / db::DAY, what, name],
        )?;
    }
    Ok(())
}

/// For whoever runs the server: which kits earn their place, and what to add.
pub fn report(c: &Connection) -> Api<String> {
    let mut q = c.prepare(
        "SELECT what, name, SUM(times) FROM library GROUP BY what, name ORDER BY SUM(times) DESC, name",
    )?;
    let rows: Vec<(String, String, i64)> = q
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<Result<_, _>>()?;
    let times: BTreeMap<&str, i64> = rows
        .iter()
        .filter(|r| r.0 == "kit")
        .map(|r| (r.1.as_str(), r.2))
        .collect();
    let list = |what: &str| {
        let all: Vec<String> = rows
            .iter()
            .filter(|r| r.0 == what)
            .map(|r| format!("  {:>5}  {}", r.2, r.1))
            .collect();
        if all.is_empty() {
            "  none yet".into()
        } else {
            all.join("\n")
        }
    };
    let unused: Vec<&str> = built_in()
        .kits
        .iter()
        .map(|k| k.name.as_str())
        .filter(|n| !times.contains_key(n))
        .collect();
    Ok(format!(
        "Kits used in finished pieces:\n{}\n\nSystems the builder had to write itself. Ones that come up often would make good kits:\n{}\n\nNever used: {}",
        list("kit"),
        list("gap"),
        unused.join(", ")
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_guides_can_be_found_by_name() {
        let l = built_in();
        assert!(l.kits.len() > 60 && l.about().contains("How they all work"));
        assert_eq!(l.list().lines().count(), l.kits.len());
        let g = l.guides(&["vehicle".into(), "ball".into(), "nothing".into()]);
        assert!(g.contains("## vehicle") && g.contains("hoverboat") && g.contains("## ball"));
        assert!(!g.contains("## flight"));
        assert_eq!(
            g,
            l.guides(&["ball".into(), "vehicle".into()]),
            "always in the same order"
        );
        assert_eq!(
            l.known(["ball".into(), "x".into(), "ball".into()]),
            ["ball"]
        );
        assert!(Library::read("# Kits\n\n## All\nx\n## one\nno line").is_err());
    }

    #[test]
    fn imports_are_found_checked_and_hidden() {
        let html = "<script>\nimport { a } from 'kits/ball'\nimport { b } from \"kits/stage-2d\"\nlet x = 1\n";
        assert_eq!(used_in(html), ["ball", "stage-2d"]);
        assert!(check(html).is_ok());
        assert_eq!(hide(html), "<script>\nlet x = 1\n");
        let e = check("import 'kits/hovercraft'").unwrap_err();
        assert!(e.contains("hovercraft") && e.contains("vehicle"), "{e}");
    }

    #[test]
    fn gaps_keep_only_plain_words() {
        assert_eq!(
            tidy_gap(" A <b>Weather</b> system, 7! "),
            "a b weather b system"
        );
        assert_eq!(tidy_gap("sam@example.com"), "sam example com");
        assert!(tidy_gap(&"word ".repeat(50)).len() <= LONGEST_GAP);
    }
}
