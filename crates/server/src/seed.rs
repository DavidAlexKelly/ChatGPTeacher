//! Accounts and a little history for trying the demo.

use crate::{
    App,
    ai::demo,
    auth,
    db::{self, Event},
    error::Api,
};
use club_core::course::{Brief, Course, Experience};
use serde_json::json;

pub struct Login {
    pub who: &'static str,
    pub secret: String,
}

/// Fills an empty database. With `fixed`, logins are the well-known demo ones,
/// which is only sensible when nobody else can reach the server.
pub fn demo(app: &App, fixed: bool) -> Api<Option<Vec<Login>>> {
    let login = |who, known: &str| Login {
        who,
        secret: if fixed {
            known.to_string()
        } else {
            format!("{}{}", auth::new_code(), auth::new_code())
        },
    };
    let logins = vec![
        login("mentor", "demo-mentor"),
        login("Robin", "ROBN-2345"),
        login("Sky", "SKYE-2345"),
    ];
    app.db.tx(|c| {
        if c.query_row("SELECT EXISTS(SELECT 1 FROM mentors)", [], |r| r.get(0))? {
            return Ok(None);
        }
        auth::add_mentor(c, logins[0].who, &logins[0].secret)?;
        auth::add_kid(c, logins[1].who, &logins[1].secret)?;
        let sky = auth::add_kid(c, logins[2].who, &logins[2].secret)?;
        sky_so_far(c, sky)?;
        Ok(Some(logins))
    })
}

/// Sky has built one piece and is having trouble with the next, so there's
/// something to see on the mentor's side.
fn sky_so_far(c: &rusqlite::Connection, sky: i64) -> Api<()> {
    let mut course = Course::new(Brief {
        idea: "A game where you pick a knight or a wizard and fight monsters".into(),
        must_do: "Two heroes who can do different things".into(),
        amazing: "Loads of monsters at once".into(),
        enjoys: "Castles, dragons and drawing".into(),
        age: 11,
        experience: Experience::Little,
    });
    let id = db::add_course(c, sky, &course)?;
    let question = |kind: &str, text: &str, options: serde_json::Value| json!({"kind": "choose", "question": kind, "text": text, "options": options});
    let code = |title: &str, lines: serde_json::Value| json!({"kind": "code", "text": title, "lines": lines});
    let say = |text: &str| json!({"kind": "say", "text": text});
    // One lesson, and optionally which option they picked.
    let mut last = db::add_turn(c, id, &Event::Started, "shown", "")?;
    let mut lesson = |c: &rusqlite::Connection,
                      course: &mut Course,
                      mut v: serde_json::Value,
                      pick: Option<&str>|
     -> Api<Option<i64>> {
        let base = json!({"title": "", "plan": [], "understood": false, "evidence": "", "build": "", "remember": [], "forget": [], "notes_used": []});
        for (k, x) in base.as_object().into_iter().flatten() {
            if v.get(k).is_none() {
                v[k] = x.clone();
            }
        }
        let l: club_core::course::Lesson = serde_json::from_value(v)?;
        let made = course.apply(&l)?;
        let build = match made {
            club_core::course::Build::None => None,
            _ => Some(db::add_build(c, id, l.working_on, "reward", &l.build)?),
        };
        let on = l.working_on;
        let asked = l.blocks.last().cloned();
        let mut event = Event::Lesson {
            lesson: Box::new(l),
            seen: last,
            answer: None,
            demo: None,
            build,
        };
        let turn = db::add_turn(c, id, &event, "shown", "")?;
        if let (Some(pick), Some(q)) = (pick, asked) {
            let seed = turn as u64;
            let at = q
                .shown_order(seed)
                .iter()
                .position(|i| q.options[*i].text == pick)
                .unwrap_or(0);
            let a = q.answer(seed, &[at], "")?;
            course.answered(on, &q, a.correct);
            let said = Event::Answered {
                turn,
                asked: q.text.clone(),
                given: a.given.clone(),
                correct: a.correct,
                decision: q.is_decision(),
            };
            if let Event::Lesson { answer, .. } = &mut event {
                *answer = Some(a);
            }
            db::save_turn(c, turn, &event)?;
            last = db::add_turn(c, id, &said, "shown", "")?;
        }
        Ok(build)
    };
    lesson(
        c,
        &mut course,
        json!({
            "title": "Castle Heroes", "working_on": 1,
            "plan": [
                {"id": 1, "piece": "A character select screen", "concept": "Making choices with if and else", "why": "The game has to show the hero the player picked."},
                {"id": 2, "piece": "Spells that run out", "concept": "Remembering things with variables", "why": "The game has to remember how much magic is left."},
                {"id": 3, "piece": "Waves of monsters", "concept": "Repeating things with loops", "why": "Nobody wants to write the same line for every monster."}
            ],
            "blocks": [
                say("Your players will pick a hero, and the game has to show the right one. It does that with a check: if something is true do this, or else do that."),
                code("Choosing a hero", json!([
                    {"code": "if (hero === \"knight\") {", "note": "is this true?"},
                    {"code": "  show(\"🛡️\")", "note": "yes: do this"},
                    {"code": "} else {", "note": "otherwise"},
                    {"code": "  show(\"🧙\")", "note": "do this instead"},
                    {"code": "}"}])),
                say("The computer only does one of the two."),
                question("scenario", "The player taps the knight. What should the game do first?", json!([
                {"text": "Check which hero was tapped", "correct": true, "reply": "First check, then decide."},
                {"text": "Show the wizard", "reply": "But they tapped the knight! What does the game need to know?"}]))],
            "remember": [{"kind": "enjoys", "text": "Drawing castles and dragons"}],
        }),
        Some("Check which hero was tapped"),
    )?;
    lesson(
        c,
        &mut course,
        json!({
            "working_on": 1,
            "blocks": [say("Exactly. One more."), question("predict", "In that code, the player taps the wizard. What shows?", json!([
                {"text": "🧙", "correct": true, "reply": "The check isn't true, so it does the else part."},
                {"text": "🛡️", "reply": "That's for the knight. What happens when the check isn't true?"}]))],
        }),
        Some("🧙"),
    )?;
    let build = lesson(
        c,
        &mut course,
        json!({
            "working_on": 1, "understood": true, "evidence": "Said the game has to check which hero was tapped, then worked out that the wizard shows when the check isn't true.",
            "build": "LEVEL=1 POWER=fireball", "blocks": [say("You've got it. Watch this!")],
            "remember": [{"kind": "understands", "text": "if and else, using the two heroes"}],
        }),
        None,
    )?;
    if let Some(b) = build {
        let mut made = db::build(c, b)?;
        made.status = "ready".into();
        made.summary =
            "Pick a knight or a wizard, then walk and jump in front of the castle.".into();
        made.idea = "  if (hero === \"knight\") {\n    heroPicture = \"🛡️\"\n  } else {\n    heroPicture = \"🧙\"\n  }".into();
        db::save_build(c, &made, Some(&demo::game(1, "fireball")))?;
        course.built(1, b);
        last = db::add_turn(c, id, &Event::BuildReady { build: b }, "shown", "")?;
    }
    let _ = &last;
    db::save_course(c, id, &course)?;
    Ok(())
}
