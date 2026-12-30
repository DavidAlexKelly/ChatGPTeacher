//! Small changes a child makes to their own project: a number, a word, a
//! check, or which action happens. Each swaps one piece of code for another of
//! the same kind, so the code always stays well formed.

use crate::RuleError;
use serde::{Deserialize, Serialize};

/// Puts `new` in place of what's between two positions in the file. Positions
/// count the way JavaScript does, in UTF-16 units, and always refer to the file
/// as it was built.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Tweak {
    pub start: usize,
    pub end: usize,
    pub new: String,
}

pub const MAX_TWEAKS: usize = 80;
const MAX_WORDS: usize = 60;

const COMPARE: &[&str] = &["===", "!==", "==", "!=", "<=", ">=", "<", ">"];
const SUMS: &[&str] = &["+", "-", "*", "/"];
const STEPS: &[&str] = &["+=", "-=", "*=", "/="];
const JOINS: &[&str] = &["&&", "||"];

fn is_number(s: &str) -> bool {
    let s = s.strip_prefix('-').unwrap_or(s);
    let (whole, part) = s.split_once('.').unwrap_or((s, "0"));
    let digits =
        |s: &str, most| (1..=most).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_digit());
    digits(whole, 9) && digits(part, 6)
}

fn is_name(s: &str) -> bool {
    let first = |c: char| c.is_ascii_alphabetic() || c == '_' || c == '$';
    s.starts_with(first) && s.chars().all(|c| first(c) || c.is_ascii_digit())
}

/// The words inside a quoted piece of text, if it's that.
fn quoted(s: &str) -> Option<&str> {
    let q = s.chars().next().filter(|c| matches!(c, '"' | '\''))?;
    s.strip_prefix(q)?.strip_suffix(q)
}

/// Nothing that could end the text early, the script, or a tag around it.
fn is_plain(words: &str) -> bool {
    words.chars().count() <= MAX_WORDS
        && !words
            .chars()
            .any(|c| c.is_control() || "\"'`\\<>&\u{2028}\u{2029}".contains(c))
}

fn allowed(old: &str, new: &str, before: &str, after: &str, html: &str) -> bool {
    let touches = |chars: &dyn Fn(char) -> bool| {
        before.chars().next_back().is_some_and(chars) || after.chars().next().is_some_and(chars)
    };
    let in_word = touches(&|c| c.is_alphanumeric() || "_$.".contains(c));
    let in_sign = touches(&|c| "=<>!&|+-*/".contains(c));
    let both = |set: &[&str]| set.contains(&old) && set.contains(&new) && !in_sign;
    let truth = ["true", "false"];
    if is_number(old) {
        // In brackets, so `a -(-5)` can't turn into `a --5`.
        let inside = new.strip_prefix("(-").and_then(|n| n.strip_suffix(')'));
        return !in_word
            && (is_number(new) && !new.starts_with('-') || inside.is_some_and(is_number));
    }
    if truth.contains(&old) {
        return truth.contains(&new) && !in_word;
    }
    if [COMPARE, SUMS, STEPS, JOINS].iter().any(|s| both(s)) {
        return true;
    }
    if let (Some(_), Some(words)) = (quoted(old), quoted(new)) {
        return is_plain(words);
    }
    // One action for another that the project already has.
    is_name(old)
        && is_name(new)
        && !in_word
        && after.starts_with("()")
        && html.contains(&format!("{new}()"))
}

/// The file with a child's changes in it, or why they can't be made.
pub fn apply(html: &str, tweaks: &[Tweak]) -> Result<String, RuleError> {
    let no = |why: &str| Err(RuleError(why.into()));
    if tweaks.is_empty() {
        return Ok(html.into());
    }
    if tweaks.len() > MAX_TWEAKS {
        return no("That's a lot of changes. Put some back first.");
    }
    let mut sorted: Vec<&Tweak> = tweaks.iter().collect();
    sorted.sort_by_key(|t| t.start);
    let units: Vec<u16> = html.encode_utf16().collect();
    let text = |a: usize, b: usize| units.get(a..b).and_then(|u| String::from_utf16(u).ok());
    let mut out = String::with_capacity(html.len());
    let mut at = 0;
    for t in sorted {
        // One unit each side is enough, apart from the () after an action.
        let around = (
            text(t.start.saturating_sub(1), t.start).unwrap_or_default(),
            text(t.end, t.end.saturating_add(2).min(units.len())).unwrap_or_default(),
        );
        let (Some(kept), Some(old)) = (text(at, t.start), text(t.start, t.end)) else {
            return no("That change doesn't fit the code.");
        };
        if !allowed(&old, &t.new, &around.0, &around.1, html) {
            return no("That can't go there. Try a number, or plain words without quote marks.");
        }
        out.push_str(&kept);
        out.push_str(&t.new);
        at = t.end;
    }
    out.push_str(&text(at, units.len()).unwrap_or_default());
    Ok(out)
}

/// Each line that's different, before and after. Changes never add a line.
pub fn changed_lines(before: &str, after: &str) -> Vec<(String, String)> {
    before
        .lines()
        .zip(after.lines())
        .filter(|(a, b)| a != b)
        .map(|(a, b)| (a.trim().into(), b.trim().into()))
        .collect()
}
