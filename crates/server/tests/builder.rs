use club_server::builds::{carry_over, read_reply};

const PAGE: &str = "<!doctype html>\n<html><body>\nconst a = 1\nconst b = 1\n</body></html>";

#[test]
fn whole_files_and_edits_are_read() {
    let r = read_reply(&format!("Sure!\n<summary> It works </summary>\n<idea>\n  const a\n</idea>\n<app>\n{PAGE}\n</app>\nDone"), "").unwrap();
    assert_eq!(
        (r.summary.as_str(), r.idea.as_str(), r.html.as_str()),
        ("It works", "  const a", PAGE)
    );
    let r = read_reply("<summary>s</summary><edit><old>\nconst a = 1\n</old><new>\nconst a = 2\n</new></edit>\n<edit><old>b = 1</old><new>b = 3</new></edit>", PAGE).unwrap();
    assert!(r.html.contains("const a = 2\nconst b = 3\n"), "{}", r.html);
}

#[test]
fn problems_are_explained() {
    let edit = |old: &str| format!("<summary>s</summary><edit><old>{old}</old><new>x</new></edit>");
    let app = |html: &str| format!("<summary>s</summary><app>{html}</app>");
    for (reply, current, says) in [
        ("hello".to_string(), PAGE, "no <app>"),
        ("<summary>s</summary><app><html>".into(), PAGE, "cut off"),
        (edit("= 1"), PAGE, "exactly once"),
        (edit("nowhere"), PAGE, "exactly once"),
        (edit(""), PAGE, "exactly once"),
        (edit("a"), "", "no current file"),
        (
            "<summary>s</summary><edit><old>const".into(),
            PAGE,
            "cut off",
        ),
        (app("just words"), "", "whole HTML page"),
        (app("<html><img src=\"//x.com/a\">"), "", "web address"),
        (app("<html>fetch('HTTPS://x.com')"), "", "web address"),
        (app(&format!("<html>{}", "x".repeat(300_001))), "", "300 kB"),
        (format!("<app>{PAGE}</app>"), "", "<summary>"),
    ] {
        let e = read_reply(&reply, current).unwrap_err();
        assert!(e.contains(says), "{e} should say {says}");
    }
    assert!(read_reply(&app("<html><svg xmlns=\"http://www.w3.org/2000/svg\">"), "").is_ok());
}

#[test]
fn a_childs_changes_move_to_a_newer_file_or_are_handed_back() {
    let pair = |a: &str, b: &str| (a.to_string(), b.to_string());
    let (file, left) = carry_over(
        "start\n  let a = 1\nlet a = 10\nlet b = 2\nlet b = 2\nend",
        vec![
            pair("let a = 1", "let a = 5"),
            pair("let b = 2", "let b = 3"),
            pair("gone", "back"),
        ],
    );
    assert_eq!(
        file,
        "start\n  let a = 5\nlet a = 10\nlet b = 2\nlet b = 2\nend"
    );
    assert_eq!(left, [pair("let b = 2", "let b = 3"), pair("gone", "back")]);
}
