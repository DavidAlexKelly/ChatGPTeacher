//! Accounts and a little history for trying the demo.

use crate::{
    App, auth,
    db::{self, now},
    error::Api,
};
use club_core::{
    Action, Project, Settings,
    project::{Quiz, Reflection},
};
use rusqlite::params;

pub struct Login {
    pub who: &'static str,
    pub secret: String,
}

/// Fills an empty database. With `fixed`, logins are the well-known demo ones,
/// which is only sensible when nobody else can reach the server.
pub fn demo(app: &App, fixed: bool) -> Api<Option<Vec<Login>>> {
    let secret = |known: &str| {
        if fixed {
            known.to_string()
        } else {
            format!("{}{}", auth::new_code(), auth::new_code())
        }
    };
    let logins = vec![
        Login {
            who: "mentor",
            secret: secret("demo-mentor"),
        },
        Login {
            who: "Robin",
            secret: secret("ROBN-2345"),
        },
        Login {
            who: "Sky",
            secret: secret("SKYE-2345"),
        },
    ];
    app.db.tx(|c| {
        if c.query_row("SELECT EXISTS(SELECT 1 FROM mentors)", [], |r| r.get(0))? {
            return Ok(None);
        }
        auth::add_mentor(c, logins[0].who, &logins[0].secret)?;
        auth::add_kid(c, logins[1].who, &logins[1].secret)?;
        let sky = auth::add_kid(c, logins[2].who, &logins[2].secret)?;

        // Sky has done this before, so review cards and fading help show up.
        let s = Settings::default();
        let mut p = Project::new(1);
        p.apply(Action::SetQuestion { text: "Why do volcanoes erupt in some places and not others?".into() }, &[])?;
        while !p.finished {
            p.force_advance()?;
        }
        let quiz = |predicted, marks: [u8; 2]| -> Api<Quiz> {
            let items: Vec<_> = marks
                .iter()
                .enumerate()
                .map(|(i, m)| serde_json::json!({"id": 900 + i, "question": "Demo question", "key": "", "answer": "Demo answer", "mark": m, "feedback": "", "marked_by_mentor": false}))
                .collect();
            Ok(serde_json::from_value(serde_json::json!({"predicted": predicted, "items": items}))?)
        };
        p.quizzes = vec![quiz(90, [1, 1])?, quiz(60, [2, 1])?];
        debug_assert!(p.quizzes[1].percent() >= Some(s.quiz_pass_percent));
        p.reflection = Reflection {
            what_worked: "Teaching my little brother about magma".into(),
            what_was_hard: "I thought I knew it but the quiz said no".into(),
            next_time: "I'll quiz myself after every session, not just at the end".into(),
        };
        let pid = db::add_project(c, sky, &p)?;
        for (i, (q, a)) in [
            ("Why do volcanoes often sit in long lines?", "They form where the plates of the Earth's crust meet, and those edges are long lines."),
            ("What makes some eruptions explode and others just flow?", "Thick magma traps gas until it bursts. Runny magma lets the gas escape."),
        ]
        .iter()
        .enumerate()
        {
            c.execute(
                "INSERT INTO cards(kid_id, project_id, item_id, question, answer, due) VALUES(?1,?2,?3,?4,?5,?6)",
                params![sky, pid, 900 + i as i64, q, a, now()],
            )?;
        }
        Ok(Some(logins))
    })
}
