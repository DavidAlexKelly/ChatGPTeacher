//! Small text checks that don't need an AI.

use std::collections::HashSet;

pub fn words(s: &str) -> Vec<String> {
    s.split(|c: char| !c.is_alphanumeric() && c != '\'')
        .filter(|w| !w.is_empty())
        .map(|w| w.to_lowercase())
        .collect()
}

pub fn word_count(s: &str) -> usize {
    words(s).len()
}

/// Share of distinct words two texts have in common, 0.0 to 1.0.
pub fn similarity(a: &str, b: &str) -> f32 {
    let a: HashSet<_> = words(a).into_iter().collect();
    let b: HashSet<_> = words(b).into_iter().collect();
    if a.is_empty() && b.is_empty() {
        return 1.0;
    }
    a.intersection(&b).count() as f32 / a.union(&b).count() as f32
}

/// Share of `text`'s four-word runs that also appear in `source`.
/// High values mean `text` was probably pasted from it.
pub fn copied_share(text: &str, source: &str) -> f32 {
    let t = words(text);
    let s = words(source);
    if t.len() < 4 || s.len() < 4 {
        return 0.0;
    }
    let runs: HashSet<&[String]> = s.windows(4).collect();
    let hits = t.windows(4).filter(|w| runs.contains(w)).count();
    hits as f32 / (t.len() - 3) as f32
}

/// True when the text looks like real words rather than "asdf" or "aaaa a a".
/// Deliberately lenient: it only catches the laziest filler.
pub fn has_substance(s: &str, min_words: usize) -> bool {
    let w = words(s);
    let distinct: HashSet<_> = w.iter().collect();
    w.len() >= min_words && distinct.len() * 2 >= min_words
}
