use club_core::tweak::{Tweak, apply, changed_lines};

const CODE: &str = "<p>🍪</p>\nlet lives = 3\nlet speed = -1.5\nif (lives === 0 && on) { gameOver() } else { playOn() }\nname = \"Zara\"; big = true; lives += 1; a = b - 7";

/// Swaps the first `old` for `new`.
fn swap(old: &str, new: &str) -> Tweak {
    let start = CODE[..CODE.find(old).unwrap()].encode_utf16().count();
    Tweak {
        start,
        end: start + old.encode_utf16().count(),
        new: new.into(),
    }
}

#[test]
fn like_can_be_swapped_for_like() {
    let all = [
        swap("3", "10"),
        swap("-1.5", "2.25"),
        swap("===", "<="),
        swap("&&", "||"),
        swap("gameOver", "playOn"),
        swap("\"Zara\"", "\"Zoë's 🐉\"".replace('\'', "").as_str()),
        swap("true", "false"),
        swap("+=", "-="),
        swap("7", "(-5)"),
    ];
    let after = apply(CODE, &all).unwrap();
    assert_eq!(
        after,
        "<p>🍪</p>\nlet lives = 10\nlet speed = 2.25\nif (lives <= 0 || on) { playOn() } else { playOn() }\nname = \"Zoës 🐉\"; big = false; lives -= 1; a = b - (-5)"
    );
    let changed = changed_lines(CODE, &after);
    assert_eq!(changed.len(), 4);
    assert_eq!(
        changed[0],
        ("let lives = 3".into(), "let lives = 10".into())
    );
    assert_eq!(apply(CODE, &[]).unwrap(), CODE);
}

#[test]
fn anything_else_is_refused() {
    for (old, new) in [
        ("3", "alert(1)"),
        ("3", "\"three\""),
        ("3", "1e9"),
        ("3", "-3"),
        ("3", "3.1.4"),
        ("3", ""),
        ("===", "&&"),
        ("===", "="),
        ("==", "<"), // Half of ===.
        ("gameOver", "steal"),
        ("gameOver", "playOn()"),
        ("ame", "x"),
        ("lives", "speed"), // Not an action.
        ("\"Zara\"", "\"a\"+b+\"\""),
        ("\"Zara\"", "\"</script>\""),
        ("\"Zara\"", "\"a\\\""),
        ("\"Zara\"", "\"a\nb\""),
        ("\"Zara\"", "Zara"),
        ("true", "1"),
        ("<p>", "<b>"),
        (") {", ") { x"),
    ] {
        assert!(apply(CODE, &[swap(old, new)]).is_err(), "{old} -> {new}");
    }
    let long = format!("\"{}\"", "a".repeat(61));
    assert!(apply(CODE, &[swap("\"Zara\"", &long)]).is_err());
    // Overlapping, backwards, or off the end.
    assert!(apply(CODE, &[swap("3", "4"), swap("3", "5")]).is_err());
    for (start, end) in [(9, 5), (5, 9999), (usize::MAX, usize::MAX)] {
        let new = "1".into();
        assert!(apply(CODE, &[Tweak { start, end, new }]).is_err());
    }
}
