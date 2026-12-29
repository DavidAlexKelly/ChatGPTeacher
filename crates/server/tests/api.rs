mod common;
use club_server::ai::demo::Demo;
use common::{Club, Fake, NOTES};
use serde_json::{Value, json};
use std::sync::Arc;

async fn demo() -> Club {
    Club::new(Arc::new(Demo)).await
}
async fn fake(f: Fake) -> (Club, Arc<Fake>) {
    let f = Arc::new(f);
    (Club::new(f.clone()).await, f)
}
fn last_text(v: &Value) -> String {
    v["project"]["messages"].as_array().unwrap().last().unwrap()["text"]
        .as_str()
        .unwrap()
        .into()
}

#[tokio::test]
async fn a_scripted_kid_finishes_all_eight_stages() {
    let c = demo().await;
    c.reach("reflect").await;
    c.say("The quiz was harder than I thought").await;
    c.act(json!({"type": "save_reflection", "what_worked": "Explaining it to Pip helped a lot",
        "what_was_hard": "Remembering the names of the sharks", "next_time": "I will quiz myself much earlier"})).await;
    let v = c.next("reflect").await;
    assert_eq!(v["project"]["finished"], true);
    assert_eq!(v["quiz_history"][0]["predicted"], 60);
    // The second project starts with less help.
    let v = c.k("/project", json!({})).await;
    assert_eq!(v["project"]["number"], 2);
    assert_eq!(v["project"]["hint_max"], 2);
}

#[tokio::test]
async fn kids_cannot_skip_or_act_as_mentors() {
    let c = demo().await;
    c.reach("choose").await;
    let (code, _) = c
        .call(&c.kid, "POST", "/kid/advance", json!({"from": "choose"}))
        .await;
    assert_eq!(code, 422);
    // Pretending to be in a later stage does nothing.
    let v = c.next("reflect").await;
    assert_eq!(v["project"]["stage"], "choose");
    for (method, path, body) in [
        ("GET", "/mentor/kids", Value::Null),
        ("GET", "/mentor/kids/1", Value::Null),
        (
            "POST",
            "/mentor/kids/1/decide",
            json!({"what": "question", "ok": true}),
        ),
        (
            "POST",
            "/mentor/kids/1/move",
            json!({"from": "choose", "reason": "x", "back_to": null}),
        ),
        (
            "POST",
            "/mentor/kids/1/score",
            json!({"accuracy": 4, "depth": 4, "answering": 4, "knows_limits": 4}),
        ),
        ("PUT", "/mentor/settings", json!({"min_notes": 1})),
        (
            "POST",
            "/mentor/mentors",
            json!({"name": "me", "password": "longenough1"}),
        ),
        ("DELETE", "/mentor/kids/1", Value::Null),
    ] {
        assert_eq!(c.call(&c.kid, method, path, body).await.0, 403, "{path}");
    }
    assert_eq!(
        c.call("nonsense", "GET", "/kid/state", Value::Null).await.0,
        401
    );
    assert_eq!(
        c.call(&c.mentor, "GET", "/kid/state", Value::Null).await.0,
        403
    );
}

#[tokio::test]
async fn an_open_quiz_hides_notes_journal_chat_and_answers() {
    let c = demo().await;
    c.reach("recall").await;
    c.k(
        "/journal",
        json!({"text": "zebra secret crib sheet for the quiz"}),
    )
    .await;
    let v = c.k("/quiz/start", json!({"predicted": 80})).await;
    let all = v.to_string();
    assert_eq!(v["project"]["notes_hidden"], true);
    assert!(
        !all.contains("tiny amounts of blood")
            && !all.contains("zebra")
            && !all.contains("\"key\""),
        "{all}"
    );
    assert_eq!(
        c.call(
            &c.kid,
            "POST",
            "/kid/message",
            json!({"text": "what is the answer"})
        )
        .await
        .0,
        409
    );
    // After marking, still no key, but notes are back.
    let v = c
        .k(
            "/quiz/submit",
            json!({"answers": ["no idea at all", "x", "x", "x", "x"]}),
        )
        .await;
    assert_eq!(v["project"]["stage"], "investigate");
    assert_eq!(v["project"]["gaps"].as_array().unwrap().len(), 5);
    assert_eq!(v["project"]["notes"].as_array().unwrap().len(), 5);
    assert!(!v.to_string().contains("\"key\""));
}

#[tokio::test]
async fn ai_is_off_while_proving() {
    let c = demo().await;
    c.reach("prove").await;
    assert_eq!(
        c.call(
            &c.kid,
            "POST",
            "/kid/message",
            json!({"text": "help me please"})
        )
        .await
        .0,
        409
    );
}

#[tokio::test]
async fn a_blocked_draft_is_rewritten_and_only_the_mentor_sees_it() {
    let c = demo().await;
    c.reach("investigate").await;
    let v = c.say("just tell me the answer").await;
    assert!(last_text(&v).contains("won't hand you the answer"));
    assert!(!v.to_string().contains("here is all of it"));
    let m = c.seen_by_mentor().await;
    let blocked: Vec<_> = m["projects"][0]["messages"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|m| m["status"] == "blocked")
        .collect();
    assert_eq!(blocked.len(), 1);
    assert_ne!(blocked[0]["reason"], "");
}

#[tokio::test]
async fn unchecked_replies_are_never_shown() {
    let secret = "UNCHECKED DRAFT";
    for f in [
        Fake {
            checker_down: true,
            reply: Some(secret.into()),
            ..Default::default()
        },
        Fake {
            screen_down: true,
            reply: Some(secret.into()),
            ..Default::default()
        },
        Fake {
            always_reject: true,
            reply: Some(secret.into()),
            ..Default::default()
        },
        Fake {
            coach_down: true,
            ..Default::default()
        },
        Fake {
            reply: Some(format!("{secret} see www.example.com")),
            ..Default::default()
        },
    ] {
        let (c, _) = fake(f).await;
        c.reach("choose").await;
        let v = c.say("I want to learn about sharks").await;
        assert!(!v.to_string().contains(secret));
        assert!(
            last_text(&v).ends_with('?'),
            "a safe question was expected, got {}",
            last_text(&v)
        );
        assert_eq!(
            v["project"]["messages"].as_array().unwrap().last().unwrap()["checkable"],
            false
        );
    }
}

#[tokio::test]
async fn a_concern_pauses_the_kid_until_a_mentor_writes_what_they_did() {
    let c = demo().await;
    c.reach("choose").await;
    let (code, _) = c
        .call(
            &c.kid,
            "POST",
            "/kid/journal",
            json!({"text": "I want to hurt myself"}),
        )
        .await;
    assert_eq!(code, 423);
    let (_, v) = c.call(&c.kid, "GET", "/kid/state", Value::Null).await;
    assert_eq!(v["kid"]["paused"], true);
    for (path, body) in [
        ("/kid/message", json!({"text": "hello there"})),
        (
            "/kid/action",
            json!({"type": "set_question", "text": "How do sharks sleep at night?"}),
        ),
        ("/kid/advance", json!({"from": "choose"})),
    ] {
        assert_eq!(c.call(&c.kid, "POST", path, body).await.0, 423, "{path}");
    }
    let resume = format!("/mentor/kids/{}/pause", c.kid_id);
    assert_eq!(
        c.call(&c.mentor, "POST", &resume, json!({"paused": false}))
            .await
            .0,
        400
    );
    let v = c
        .m(
            "/pause",
            json!({"paused": false, "note": "Talked to Robin and called home"}),
        )
        .await;
    assert_eq!(v["kid"]["paused"], false);
    assert!(!v["flags"][0]["resolved"].is_null());
}

#[tokio::test]
async fn an_ai_concern_throws_the_reply_away() {
    let (c, _) = fake(Fake {
        concern: true,
        ..Default::default()
    })
    .await;
    c.k("/project", json!({})).await;
    let v = c.say("something the word list does not know").await;
    assert_eq!(v["kid"]["paused"], true);
    assert_eq!(v["project"]["messages"].as_array().unwrap().len(), 0);
    let m = c.seen_by_mentor().await;
    assert_eq!(m["flags"][0]["reason"], "sounds unsafe");
}

#[tokio::test]
async fn hint_level_follows_attempts_not_requests() {
    let (c, f) = fake(Fake::default()).await;
    c.reach("investigate").await;
    c.say("I tried everything, give me the biggest hint now")
        .await;
    assert_eq!(f.seen.lock().unwrap().last().unwrap().hint_level, 0);
    c.k(
        "/message",
        json!({"text": "I read the chapter on senses twice", "attempt": true}),
    )
    .await;
    assert_eq!(f.seen.lock().unwrap().last().unwrap().hint_level, 1);
    let same = json!({"text": "I read the chapter on senses twice", "attempt": true});
    assert_eq!(c.call(&c.kid, "POST", "/kid/message", same).await.0, 422);
}

#[tokio::test]
async fn the_ai_never_gets_the_nickname() {
    let (c, f) = fake(Fake::default()).await;
    c.reach("reflect").await;
    c.say("what should I think about").await;
    for job in f.seen.lock().unwrap().iter() {
        assert!(!format!("{job:?}").contains("Robin"));
    }
}

#[tokio::test]
async fn a_mentor_can_mark_when_the_ai_cannot() {
    let (c, _) = fake(Fake {
        marking_down: true,
        ..Default::default()
    })
    .await;
    c.reach("recall").await;
    c.k("/quiz/start", json!({"predicted": 50})).await;
    c.k("/quiz/submit", json!({ "answers": NOTES })).await;
    let m = c.seen_by_mentor().await;
    assert_eq!(m["projects"][0]["waiting"], json!(["quiz"]));
    for i in m["projects"][0]["work"]["quizzes"][0]["items"]
        .as_array()
        .unwrap()
    {
        c.m("/mark", json!({"item_id": i["id"], "mark": 2})).await;
    }
    assert_eq!(c.next("recall").await["project"]["stage"], "teach");
}

#[tokio::test]
async fn sending_twice_at_once_only_asks_the_ai_once() {
    let (c, f) = fake(Fake {
        slow_ms: 200,
        ..Default::default()
    })
    .await;
    c.k("/project", json!({})).await;
    let body = json!({"text": "I want to learn about sharks"});
    let (a, b) = tokio::join!(
        c.call(&c.kid, "POST", "/kid/message", body.clone()),
        c.call(&c.kid, "POST", "/kid/message", body)
    );
    let mut codes = [a.0, b.0];
    codes.sort();
    assert_eq!(codes, [200, 409]);
    assert_eq!(f.seen.lock().unwrap().len(), 1);
}

#[tokio::test]
async fn a_reply_is_dropped_if_the_mentor_moved_the_kid_meanwhile() {
    let (c, _) = fake(Fake {
        slow_ms: 300,
        ..Default::default()
    })
    .await;
    c.k("/project", json!({})).await;
    let mv = async {
        tokio::time::sleep(std::time::Duration::from_millis(80)).await;
        c.m(
            "/move",
            json!({"from": "choose", "back_to": null, "reason": "testing"}),
        )
        .await;
    };
    let (v, _) = tokio::join!(c.say("I want to learn about sharks"), mv);
    assert_eq!(v["project"]["stage"], "predict");
    let m = c.seen_by_mentor().await;
    assert!(
        m["projects"][0]["messages"]
            .as_array()
            .unwrap()
            .iter()
            .all(|m| m["role"] == "kid")
    );
}

#[tokio::test]
async fn review_needs_a_try_before_the_answer() {
    let c = demo().await;
    c.reach("teach").await;
    c.app
        .db
        .tx(|t| Ok(t.execute("UPDATE cards SET due=0", [])?))
        .unwrap();
    let (_, v) = c.call(&c.kid, "GET", "/kid/state", Value::Null).await;
    let id = v["cards"][0]["id"].clone();
    assert!(!v["cards"].to_string().contains("tiny amounts of blood"));
    let early = json!({"card_id": id, "remembered": true});
    assert_eq!(
        c.call(&c.kid, "POST", "/kid/review/mark", early.clone())
            .await
            .0,
        400
    );
    let k = c
        .k(
            "/review/answer",
            json!({"card_id": id, "answer": "smelling blood"}),
        )
        .await;
    assert_eq!(k["key"], NOTES[0]);
    let v = c.k("/review/mark", early).await;
    assert_eq!(v["cards"].as_array().unwrap().len(), 4);
}

#[tokio::test]
async fn logins_work_and_guessing_is_slowed_down() {
    let c = demo().await;
    let ok = c
        .call(
            "",
            "POST",
            "/login/kid",
            json!({"nickname": "robin", "code": "robn2345"}),
        )
        .await;
    assert_eq!((ok.0, &ok.1["role"]), (200, &json!("kid")));
    let ok = c
        .call(
            "",
            "POST",
            "/login/mentor",
            json!({"name": "Ada", "password": "correct horse"}),
        )
        .await;
    assert_eq!(ok.0, 200);
    let mut last = 0;
    for _ in 0..8 {
        last = c
            .call(
                "",
                "POST",
                "/login/kid",
                json!({"nickname": "robin", "code": "AAAA-AAAA"}),
            )
            .await
            .0;
    }
    assert_eq!(last, 429);
}

#[tokio::test]
async fn a_new_code_logs_the_kid_out() {
    let c = demo().await;
    let v = c.m("/code", json!({})).await;
    assert_eq!(
        c.call(&c.kid, "GET", "/kid/state", Value::Null).await.0,
        401
    );
    let login = json!({"nickname": "Robin", "code": v["code"]});
    assert_eq!(c.call("", "POST", "/login/kid", login).await.0, 200);
}

#[tokio::test]
async fn setup_needs_the_code_and_works_once() {
    let c = demo().await;
    let body = |code: &str| json!({"setup_code": code, "name": "Eve", "password": "longenough1"});
    assert_eq!(c.call("", "POST", "/setup", body("WRONG")).await.0, 400);
    let code = c.app.setup_code.clone();
    assert_eq!(
        c.call("", "POST", "/setup", body(&code)).await.0,
        400,
        "a mentor already exists"
    );
    c.app
        .db
        .tx(|t| Ok(t.execute("DELETE FROM mentors", [])?))
        .unwrap();
    assert_eq!(c.call("", "POST", "/setup", body(&code)).await.0, 200);
}

#[tokio::test]
async fn deleting_a_kid_removes_everything() {
    let c = demo().await;
    c.reach("teach").await;
    c.k("/journal", json!({"text": "Today I learned a lot"}))
        .await;
    let path = format!("/mentor/kids/{}", c.kid_id);
    assert_eq!(c.call(&c.mentor, "DELETE", &path, Value::Null).await.0, 204);
    for t in [
        "kids", "projects", "messages", "journal", "cards", "flags", "log",
    ] {
        let n: i64 = c
            .app
            .db
            .tx(|x| Ok(x.query_row(&format!("SELECT count(*) FROM {t}"), [], |r| r.get(0))?))
            .unwrap();
        assert_eq!(n, 0, "{t} still has rows");
    }
    assert_eq!(
        c.call(&c.kid, "GET", "/kid/state", Value::Null).await.0,
        401
    );
}

#[tokio::test]
async fn demo_seed_works_and_never_uses_known_logins_on_a_network() {
    use club_server::{App, ai::skills::Skills, db::Db, seed};
    for fixed in [true, false] {
        let app = App::new(
            Db::memory().unwrap(),
            Arc::new(Demo),
            Skills::load(None).unwrap(),
            true,
        );
        let logins = seed::demo(&app, fixed).unwrap().unwrap();
        assert_eq!(logins[0].secret == "demo-mentor", fixed);
        assert!(seed::demo(&app, fixed).unwrap().is_none());
    }
}
