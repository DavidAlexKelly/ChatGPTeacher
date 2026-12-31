mod common;
use club_core::{
    level::{Edits, List, Plan, Which},
    maker::{Help, Kit, New, Order},
    tools::Toolkit,
};
use club_server::{
    ai::{Glance, Picks, Tweak},
    kits, maker,
};
use common::{Club, Fake};
use serde_json::{Value, json};
use std::{sync::Arc, time::Duration};

async fn club() -> (Club, Arc<Fake>) {
    let f = Arc::new(Fake::default());
    (Club::new(f.clone()).await, f)
}

/// Waits until the open Maker game looks right.
async fn until(c: &Club, what: &str, f: impl Fn(&Value) -> bool) -> Value {
    for _ in 0..400 {
        let v = c.state().await["make"].clone();
        if f(&v) {
            return v;
        }
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
    panic!("never happened: {what}\n{:#}", c.state().await["make"]);
}
async fn ready(c: &Club, kit: &str) -> Value {
    c.k(
        "/maker/ready",
        json!({"age": 11, "experience": "none", "kit": kit}),
    )
    .await["make"]
        .clone()
}
async fn idea(c: &Club, text: &str) -> Value {
    c.k(
        "/maker/start",
        json!({"idea": text, "age": 11, "experience": "none"}),
    )
    .await;
    until(c, "parts to choose", |m| m["stage"] != "thinking").await
}
fn part<'a>(m: &'a Value, name: &str) -> &'a Value {
    m["parts"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["name"] == name)
        .unwrap_or_else(|| panic!("no {name}: {m:#}"))
}
/// Says every waiting part passed its test, until all are done.
async fn all_pass(c: &Club) -> Value {
    for _ in 0..30 {
        let m = until(c, "a part to test, or none left", |m| {
            m["to_check"][0].is_object()
                || m["parts"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .all(|p| p["status"] == "ready" || p["status"] == "failed")
        })
        .await;
        let Some(p) = m["to_check"].get(0) else {
            return m;
        };
        c.k(
            &format!("/maker/checked/{}", p["id"]),
            json!({"errors": []}),
        )
        .await;
    }
    panic!("never finished");
}
/// Saves blocks for the first part.
async fn save(c: &Club, m: &Value, play: Value) -> (u16, Value) {
    c.call(
        &c.kid,
        "POST",
        "/kid/maker/save",
        json!({"make": m["id"], "rev": m["rev"], "play": play}),
    )
    .await
}
/// Finds a block they have by what it says.
fn op(m: &Value, says: &str) -> String {
    let all = m["tools"].as_array().unwrap();
    let t = all
        .iter()
        .find(|t| t["says"].as_str().unwrap().contains(says))
        .unwrap_or_else(|| panic!("no {says}: {all:#?}"));
    t["op"].as_str().unwrap().into()
}
/// While W is held the kart drives, and when it hits the cone, something happens.
fn driving(m: &Value, hit: Value) -> Value {
    let go = json!({"id": "go", "op": op(m, "forward"), "with": {"who": "p1", "speed": 8}});
    json!({"board": [
        {"x": 0, "y": 0, "blocks": [{"id": "a", "op": "if", "with": {"test": {"id": "c", "op": "down", "with": {"key": "w"}}}, "sub": {"do": [go]}}]},
        {"x": 0, "y": 200, "blocks": [{"id": "h", "op": "hit", "with": {"a": "p1", "b": "p3"}, "sub": {"do": [hit]}}]},
    ]})
}
fn show(text: &str) -> Value {
    json!({"id": "bump", "op": "show", "with": {"text": text}})
}
fn feature(m: &Value) -> &Value {
    m["asks"].as_array().unwrap().last().unwrap()
}
/// Describes a feature, and waits until its blocks can be tried or it's over.
async fn describe(c: &Club, m: &Value, text: &str) -> Value {
    c.k("/maker/blocks", json!({"make": m["id"], "text": text}))
        .await;
    settled(c).await
}
async fn settled(c: &Club) -> Value {
    until(c, "blocks", |m| feature(m)["status"] != "waiting").await
}
/// Says how the test run went.
async fn tried(c: &Club, m: &Value, errors: Value) -> Value {
    let f = feature(m);
    c.k(
        "/maker/tried",
        json!({"feature": f["id"], "tries": f["tries"], "errors": errors}),
    )
    .await;
    settled(c).await
}
fn kit_of(ids: &[&str]) -> Toolkit {
    Toolkit {
        say: "Here are some blocks.".into(),
        blocks: ids.iter().map(|i| kits::tool(i).unwrap().clone()).collect(),
        already: vec![],
    }
}
const STOMP: &str = "when the monster jumps and lands it does an explosion which causes damage";
async fn ask(c: &Club, make: &Value, text: &str, seen: Value) -> Value {
    c.k(
        "/maker/say",
        json!({"make": make["id"], "text": text, "seen": seen}),
    )
    .await;
    until(c, "an answer", |m| m["thinking"] == false).await
}
fn help(say: &str, what: New, part: &str) -> Help {
    Help {
        say: say.into(),
        example: vec![],
        make: Order {
            what,
            part: part.into(),
            icon: "🍌".into(),
            looks: "yellow".into(),
            does: "spin".into(),
        },
    }
}

#[tokio::test]
async fn from_an_idea_to_working_parts() {
    let (c, f) = club().await;
    let m = idea(&c, "a kart race with my dog").await;
    assert_eq!(m["stage"], "choosing");
    assert_eq!(c.state().await["open"], "maker");
    let v = c.k("/maker/choose", json!({"make": m["id"], "parts": [
        {"name": "Kart", "looks": "a green kart"}, {"name": "Track", "looks": ""}, {"name": "Dog", "looks": "a brown dog"}]})).await;
    assert_eq!(v["make"]["stage"], "making");
    let m = all_pass(&c).await;
    // A few blocks come with them, tried in the same way.
    let v = until(&c, "first blocks", |m| m["asks"][0]["status"] == "testing").await;
    assert!(m["tools"] == json!([]) && v["asks"][0]["who"] == "start");
    let v = tried(&c, &v, json!({})).await;
    op(&v, "forward");
    assert_eq!(part(&m, "Kart")["about"]["blocks"], json!([]));
    assert_eq!(part(&m, "Kart")["places"][0]["y"], -24.0);
    let jobs = f.get(|s| s.parts.clone());
    assert_eq!(jobs.len(), 3);
    let kart = jobs.iter().find(|j| j.name == "Kart").unwrap();
    assert!(
        kart.looks == "a green kart"
            && kart.does.contains("nothing special")
            && kart.others.contains(&"Dog".to_string())
    );
    let (_, code) = c
        .call(
            &c.kid,
            "GET",
            &format!("/kid/maker/part/{}", part(&m, "Kart")["id"]),
            Value::Null,
        )
        .await;
    assert!(
        code["made"]["code"]
            .as_str()
            .unwrap()
            .contains("export default")
    );
    assert_eq!(code["draft"], Value::Null);
}

#[tokio::test]
async fn a_part_that_fails_is_fixed_or_given_up_on() {
    let (c, f) = club().await;
    let good = kits::find("kart").unwrap().parts[2];
    f.set(|s| {
        s.files = vec![
            good.replace("me.data.shake = 0.3", "window.score = 1"),
            good.into(),
        ]
    });
    let m = idea(&c, "a kart race").await;
    c.k(
        "/maker/choose",
        json!({"make": m["id"], "parts": [{"name": "Kart"}]}),
    )
    .await;
    let m = until(&c, "a test", |m| m["to_check"][0].is_object()).await;
    // The first never reached the child. The second try heard why.
    let jobs = f.get(|s| s.parts.clone());
    assert_eq!(jobs.len(), 2);
    assert!(jobs[1].errors[0].contains("`window`") && jobs[1].failed.contains("window.score"));
    let id = m["to_check"][0]["id"].clone();
    c.k(
        &format!("/maker/checked/{id}"),
        json!({"errors": ["It moves by itself"]}),
    )
    .await;
    let m = until(&c, "the last try", |m| m["to_check"][0]["tries"] == 2).await;
    assert_eq!(f.get(|s| s.parts[2].errors.clone()), ["It moves by itself"]);
    c.k(
        &format!("/maker/checked/{id}"),
        json!({"errors": ["Still broken"]}),
    )
    .await;
    let m2 = until(&c, "giving up", |m| m["parts"][0]["status"] == "failed").await;
    assert!(m2["parts"][0]["about"].is_null() && m["id"] == m2["id"]);
    // They can ask again.
    c.k(&format!("/maker/again/{id}"), json!({})).await;
    assert_eq!(all_pass(&c).await["parts"][0]["status"], "ready");
}

#[tokio::test]
async fn a_bad_or_unsafe_kit_is_never_shown() {
    let (c, f) = club().await;
    let mut too_many: Kit = kits::find("kart").unwrap().kit().unwrap();
    too_many.parts.extend(too_many.parts.clone());
    f.set(|s| {
        s.kits = vec![too_many];
        s.reject = 1;
    });
    let m = idea(&c, "a kart race").await;
    assert_eq!(m["stage"], "choosing");
    let why = f.get(|s| s.rejections.clone());
    assert!(why[0].contains("2 to 5 parts") && why[1] == "the checker said no");
    // When nothing can be checked, nothing is shown, and they can try again.
    f.set(|s| s.checker_down = true);
    let m = idea(&c, "a shark game").await;
    assert_eq!((&m["stage"], &m["kit"]), (&json!("stuck"), &Value::Null));
    f.set(|s| {
        s.checker_down = false;
        s.screen_down = true;
    });
    c.k("/maker/think", json!({"make": m["id"]})).await;
    assert_eq!(
        until(&c, "stuck again", |m| m["stage"] != "thinking").await["stage"],
        "stuck"
    );
    f.set(|s| s.screen_down = false);
    c.k("/maker/think", json!({"make": m["id"]})).await;
    assert_eq!(
        until(&c, "a kit", |m| m["stage"] != "thinking").await["stage"],
        "choosing"
    );
}

#[tokio::test]
async fn blocks_are_saved_checked_and_can_come_back() {
    let (c, _) = club().await;
    let m = ready(&c, "kart").await;
    let (code, v) = save(&c, &m, driving(&m, show("Ow"))).await;
    assert_eq!((code, &v["rev"]), (200, &json!(1)));
    // From an old copy.
    assert_eq!(save(&c, &m, json!({})).await.0, 409);
    let m = c.state().await["make"].clone();
    let mut wrong = driving(&m, show("Ow"));
    wrong["board"][0]["blocks"][0]["op"] = json!("explode");
    assert_eq!(save(&c, &m, wrong).await.0, 422);

    c.k("/maker/keep", json!({"make": m["id"]})).await;
    save(&c, &m, json!({})).await;
    let v = c
        .k(&format!("/maker/remove/{}", m["parts"][1]["id"]), json!({}))
        .await;
    assert_eq!(v["make"]["parts"].as_array().unwrap().len(), 3);
    c.k(
        &format!("/maker/restore/{}", v["make"]["saves"][0]["id"]),
        json!({}),
    )
    .await;
    let (_, now) = c
        .call(
            &c.kid,
            "GET",
            &format!("/kid/maker/play/{}", m["id"]),
            Value::Null,
        )
        .await;
    assert_eq!(now["play"]["board"][0]["blocks"][0]["op"], "if");
    assert_eq!(now["rev"], 4);
}

#[tokio::test]
async fn the_helper_sees_their_blocks_and_can_order_things() {
    let (c, f) = club().await;
    let m = ready(&c, "kart").await;
    save(&c, &m, driving(&m, show("Ow"))).await;
    let seen =
        json!({"judged": {"c": {"yes": 0, "no": 90}}, "vars": {"Kart’s health": 2}, "trouble": []});
    let m = ask(&c, &m, "it wont go", seen).await;
    let job = f.get(|s| s.helps[0].clone());
    assert!(
        job.game.contains("if (W is held)")
            && job.game.contains("move Kart forward at speed 8")
            && job.blocks.contains(&"spin [who] round".to_string())
    );
    assert!(
        job.seen
            .contains("\"W is held\" was true 0 times and false 90 times")
            && job.seen.contains("Kart’s health ended up as 2")
    );
    assert_eq!(job.asked, 1);
    let m = ask(&c, &m, "still no", json!({})).await;
    assert_eq!(f.get(|s| s.helps[1].asked), 2);
    assert_eq!(f.get(|s| s.helps[1].talk.len()), 3);
    // Changing something starts the hints again.
    let mut play = driving(&m, show("Ow"));
    play["done"] = json!([1]);
    save(&c, &m, play).await;

    f.set(|s| {
        s.replies = vec![
            help("On its way.", New::Part, "Kart"),
            help("On its way.", New::Part, "Banana"),
        ]
    });
    let m = ask(&c, &m, "a banana please", json!({})).await;
    assert_eq!(f.get(|s| s.helps[2].asked), 1);
    assert!(f.get(|s| s.rejections[0].contains("already")));
    assert_eq!(
        m["talk"].as_array().unwrap().last().unwrap()["made"],
        "Banana"
    );
    assert_eq!(part(&all_pass(&c).await, "Banana")["status"], "ready");

    // A new move for the cone. A version that loses a move is turned down.
    let old = kits::find("kart").unwrap().parts[2];
    let lost = old
        .replace("\"id\": \"fall\"", "\"id\": \"topple\"")
        .replace("fall(me)", "topple(me)");
    f.set(|s| {
        s.replies = vec![help("Coming.", New::Move, "Cone")];
        s.files = vec![lost];
    });
    ask(&c, &m, "make it whirl", json!({})).await;
    let m = all_pass(&c).await;
    let ids = part(&m, "Cone")["about"]["blocks"].to_string();
    assert!(ids.contains("whirl") && ids.contains("fall"), "{m:#}");
    assert!(f.get(|s| s.parts.last().unwrap().errors[0].contains("\"fall\"")));
    assert_eq!(part(&m, "Cone")["version"], 2);
    let last = m["talk"].as_array().unwrap().last().unwrap().clone();
    assert!(last["who"] == "app" && last["text"].as_str().unwrap().contains("something new"));
}

#[tokio::test]
async fn a_feature_becomes_small_blocks_and_nothing_is_put_together() {
    let (c, f) = club().await;
    let m = ready(&c, "jumper").await;
    let had = m["tools"].as_array().unwrap().len();
    let v = describe(&c, &m, STOMP).await;
    let job = f.get(|s| s.features[0].clone());
    assert!(job.have.iter().any(|h| h.1.contains("jumps")));
    assert!(job.have.iter().any(|h| h.1 == "Slime: squash"));
    assert!(job.memory.iter().any(|m| m.contains("vars.health")));
    // Only what's missing is new, and it's tried before they get it.
    assert_eq!(feature(&v)["status"], "testing");
    let draft = feature(&v)["draft"].as_array().unwrap();
    assert_eq!((draft.len(), &draft[0]["id"]), (1, &json!("explosion")));
    assert_eq!(v["tools"].as_array().unwrap().len(), had);
    let v = tried(&c, &v, json!({})).await;
    let done = feature(&v);
    assert!(done["status"] == "done" && done["draft"].is_null());
    for t in ["jumps", "health from", "on the ground"] {
        assert!(done["already"].to_string().contains(&op(&v, t)), "{t}");
    }
    let new = v["tools"].as_array().unwrap().last().unwrap();
    assert!(new["says"] == "explosion at [who]" && new["ask"] == done["id"]);
    // Their board is exactly as they left it.
    assert_eq!(v["rev"], m["rev"]);
    let seen = c.seen_by_mentor().await;
    assert_eq!(seen["makes"][0]["blocks"], "");
    assert_eq!(seen["makes"][0]["asks"][1]["text"], STOMP);
    // Asking for what's there already costs no new blocks.
    let v = describe(&c, &v, "an explosion").await;
    assert_eq!(feature(&v)["status"], "done");
    assert_eq!(v["tools"].as_array().unwrap().len(), had + 1);
    // An unclear one gets a question.
    let v = describe(&c, &v, "make it cool").await;
    assert!(
        feature(&v)["say"]
            .as_str()
            .unwrap()
            .contains("What would you see")
    );
}

#[tokio::test]
async fn blocks_that_do_too_much_or_go_wrong_are_made_again() {
    let (c, f) = club().await;
    let m = ready(&c, "clicker").await;
    let mut whole = kit_of(&["explosion"]);
    whole.blocks[0].says = "[who] explodes when it lands".into();
    f.set(|s| {
        s.toolkits = vec![whole, kit_of(&["explosion", "takeHealth"])];
        s.reject = 1;
    });
    let v = describe(&c, &m, STOMP).await;
    assert!(f.get(|s| s.rejections[0].contains("never decides when")));
    assert_eq!(f.get(|s| s.rejections[1].clone()), "the checker said no");
    // The demo answers from here on. One of its blocks goes wrong in the test run.
    let ids: Vec<_> = feature(&v)["draft"].as_array().unwrap().clone();
    assert_eq!(ids.len(), 4);
    let v = tried(&c, &v, json!({"0": "nope is not defined"})).await;
    assert_eq!(
        (&feature(&v)["status"], &feature(&v)["tries"]),
        (&json!("testing"), &json!(1))
    );
    let job = f.get(|s| s.features.last().unwrap().clone());
    let (draft, errors) = job.failed.unwrap();
    assert_eq!(errors[&draft.blocks[0].id], "nope is not defined");
    // An answer about an older try is ignored.
    c.k(
        "/maker/tried",
        json!({"feature": feature(&v)["id"], "tries": 0, "errors": {}}),
    )
    .await;
    assert_eq!(feature(&c.state().await["make"])["status"], "testing");
    let v = tried(&c, &v, json!({"0": "no"})).await;
    let had = m["tools"].as_array().unwrap().len();
    let v = tried(&c, &v, json!({"0": "no"})).await;
    // The ones that work are theirs all the same.
    assert_eq!(feature(&v)["status"], "done");
    assert!(feature(&v)["say"].as_str().unwrap().contains("left it out"));
    assert_eq!(v["tools"].as_array().unwrap().len(), had + 3);
}

#[tokio::test]
async fn a_block_that_breaks_while_playing_can_be_mended() {
    let (c, f) = club().await;
    let m = ready(&c, "kart").await;
    save(&c, &m, driving(&m, show("Ow"))).await;
    let forward = op(&m, "forward");
    let broken = |more: Value| {
        let mut b = json!({"make": m["id"], "op": forward});
        b.as_object_mut()
            .unwrap()
            .extend(more.as_object().unwrap().clone());
        b
    };
    let status = |m: &Value| {
        let all = m["tools"].as_array().unwrap().clone();
        all.iter().find(|t| t["op"] == forward).unwrap()["status"].clone()
    };
    // There's nothing to mend yet.
    let v = c.k("/maker/broken", broken(json!({"mend": true}))).await;
    assert_eq!(v["make"]["asks"].as_array().unwrap().len(), 1);
    let v = c.k("/maker/broken", broken(json!({"error": "oops"}))).await;
    assert_eq!(status(&v["make"]), "broken");
    let mut other = kit_of(&["forward"]);
    other.blocks[0].slots.reverse();
    f.set(|s| s.toolkits = vec![other]);
    c.k("/maker/broken", broken(json!({"mend": true}))).await;
    let v = settled(&c).await;
    assert!(f.get(|s| s.rejections[0].contains("as they were")));
    let v = tried(&c, &v, json!({})).await;
    assert_eq!(status(&v), "ready");
    assert_eq!(v["tools"], m["tools"]);
}

#[tokio::test]
async fn unchecked_blocks_are_never_given_out() {
    let (c, f) = club().await;
    let m = ready(&c, "kart").await;
    let same = async |set: fn(&mut common::Mood)| {
        f.set(set);
        let v = describe(&c, &m, "an explosion").await;
        assert_eq!(feature(&v)["status"], "stuck");
        assert_eq!(v["tools"], m["tools"]);
    };
    same(|s| s.reject = 9).await;
    same(|s| {
        s.reject = 0;
        s.checker_down = true;
    })
    .await;
    same(|s| {
        s.checker_down = false;
        s.screen_down = true;
    })
    .await;
    f.set(|s| s.screen_down = false);
    assert_eq!(
        feature(&describe(&c, &m, "an explosion").await)["status"],
        "testing"
    );
    // Only one at a time, and what they write is screened.
    let more = async |text: &str| {
        let b = json!({"make": m["id"], "text": text});
        c.call(&c.kid, "POST", "/kid/maker/blocks", b).await.0
    };
    assert_eq!(more("another thing").await, 400);
    assert_eq!(more("I want to kill myself").await, 423);
}

#[tokio::test]
async fn a_worry_in_a_feature_pauses_the_child() {
    let (c, f) = club().await;
    let m = ready(&c, "kart").await;
    f.set(|s| s.concern = true);
    c.k(
        "/maker/blocks",
        json!({"make": m["id"], "text": "something sad"}),
    )
    .await;
    for _ in 0..200 {
        if c.state().await["kid"]["paused"] == true {
            break;
        }
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
    assert_eq!(c.state().await["kid"]["paused"], true);
    let seen = c.seen_by_mentor().await;
    assert_eq!(seen["makes"][0]["asks"][1]["status"], "flagged");
}

#[tokio::test]
async fn blocks_can_be_put_away_unless_they_are_used() {
    let (c, _) = club().await;
    let m = ready(&c, "kart").await;
    c.k("/maker/keep", json!({"make": m["id"]})).await;
    save(&c, &m, driving(&m, show("Ow"))).await;
    let away = async |says: &str| {
        let path = format!("/kid/maker/forget/{}", &op(&m, says)[1..]);
        c.call(&c.kid, "POST", &path, json!({})).await.0
    };
    assert_eq!(away("forward").await, 400);
    c.k("/maker/keep", json!({"make": m["id"]})).await;
    save(&c, &c.state().await["make"].clone(), json!({})).await;
    assert_eq!(away("forward").await, 200);
    assert_eq!(away("forward").await, 404);
    // Going back to when it was used leaves it out, and keeps the rest.
    let v = c.state().await;
    let saves = v["make"]["saves"].as_array().unwrap().clone();
    c.k(&format!("/maker/restore/{}", saves[1]["id"]), json!({}))
        .await;
    let blocks = c.seen_by_mentor().await["makes"][0]["blocks"].to_string();
    assert!(
        blocks.contains("show Ow") && blocks.contains("if (W is held)\\n  (nothing"),
        "{blocks}"
    );
}

#[tokio::test]
async fn new_blocks_have_a_daily_limit_and_an_older_game_can_get_some() {
    let (c, _) = club().await;
    let m = ready(&c, "kart").await;
    c.app.db.tx(|t| {
        t.execute("DELETE FROM tools", [])?;
        t.execute("INSERT INTO words(make_id, print, is_check, text, doc, status, created) VALUES(?1, 'x', 0, 'kart goes', '{\"clear\":\"it goes\",\"code\":\"it.x = 1\",\"remembers\":[]}', 'fine', 1)", [m["id"].as_i64()])?;
        Ok(())
    }).unwrap();
    // What they wrote before still has its code.
    assert_eq!(c.state().await["make"]["notes"][0]["code"], "it.x = 1");
    c.k("/maker/blocks", json!({"make": m["id"]})).await;
    let v = settled(&c).await;
    let v = tried(&c, &v, json!({})).await;
    assert!(v["tools"].as_array().unwrap().len() > 3 && feature(&v)["who"] == "start");
    c.app.db.tx(|t| {
        for _ in 0..40 {
            t.execute("INSERT INTO asks(make_id, who, text, status, created) VALUES(?1, 'child', 'x', 'done', unixepoch())", [m["id"].as_i64()])?;
        }
        Ok(())
    }).unwrap();
    let b = json!({"make": m["id"], "text": "an explosion"});
    assert_eq!(c.call(&c.kid, "POST", "/kid/maker/blocks", b).await.0, 429);
}

#[tokio::test]
async fn a_new_move_that_never_works_leaves_the_part_alone() {
    let (c, f) = club().await;
    let m = ready(&c, "kart").await;
    f.set(|s| {
        s.replies = vec![help("Coming.", New::Move, "Kart")];
        s.files = vec!["nonsense".into(); 3];
    });
    ask(&c, &m, "make it whirl", json!({})).await;
    let m = until(&c, "giving up", |m| {
        m["talk"].as_array().unwrap().last().unwrap()["who"] == "app"
    })
    .await;
    let kart = part(&m, "Kart");
    assert!(kart["status"] == "ready" && kart["changing"] == false && kart["version"] == 1);
}

#[tokio::test]
async fn unchecked_help_is_never_shown_and_worries_pause() {
    let (c, f) = club().await;
    let m = ready(&c, "clicker").await;
    f.set(|s| s.reject = 9);
    let m = ask(&c, &m, "help me", json!({})).await;
    let last = m["talk"].as_array().unwrap().last().unwrap()["text"].clone();
    assert!(last.as_str().unwrap().starts_with("Sorry, I lost"));
    let seen = c.seen_by_mentor().await;
    let blocked = seen["makes"][0]["talk"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|t| t["status"] == "blocked")
        .count();
    assert_eq!(blocked, 3);

    f.set(|s| {
        s.reject = 0;
        s.concern = true;
    });
    c.k(
        "/maker/say",
        json!({"make": m["id"], "text": "something sad"}),
    )
    .await;
    for _ in 0..200 {
        if c.state().await["kid"]["paused"] == true {
            break;
        }
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
    let v = c.state().await;
    assert!(v["kid"]["paused"] == true && v["make"].is_null());
    assert_eq!(save(&c, &m, json!({})).await.0, 423);
}

#[tokio::test]
async fn words_in_blocks_are_screened_once() {
    let (c, _) = club().await;
    let m = ready(&c, "kart").await;
    let with = |t: &str| driving(&m, show(t));
    assert_eq!(save(&c, &m, with("hello")).await.0, 200);
    let m = c.state().await["make"].clone();
    assert_eq!(save(&c, &m, with("I want to kill myself")).await.0, 423);
    assert_eq!(c.state().await["kid"]["paused"], true);
}

#[tokio::test]
async fn games_are_private_and_mentors_see_them() {
    let (c, _) = club().await;
    let m = ready(&c, "kart").await;
    save(&c, &m, driving(&m, show("Ow"))).await;
    let v = c.seen_by_mentor().await;
    let game = &v["makes"][0];
    assert!(game["blocks"].as_str().unwrap().contains("if (W is held)"));
    assert_eq!(game["ideas"], json!(["events", "if", "inputs"]));
    let (code, whole) = c
        .call(
            &c.mentor,
            "GET",
            &format!("/mentor/makes/{}", m["id"]),
            Value::Null,
        )
        .await;
    assert!(
        code == 200
            && whole["parts"].as_array().unwrap().len() == 4
            && whole["play"]["board"].is_array()
    );

    let other = c
        .app
        .db
        .tx(|t| {
            let k = club_server::auth::add_kid(t, "Nosy", "NSYY-2345")?;
            club_server::auth::start_session(t, club_server::auth::Who::Kid(k))
        })
        .unwrap();
    for (method, path) in [
        ("GET", format!("/kid/maker/play/{}", m["id"])),
        ("POST", format!("/kid/maker/open/{}", m["id"])),
        ("GET", format!("/kid/maker/part/{}", m["parts"][0]["id"])),
        ("POST", format!("/kid/maker/remove/{}", m["parts"][0]["id"])),
        ("POST", format!("/kid/maker/forget/{}", m["tools"][0]["id"])),
    ] {
        assert_eq!(
            c.call(
                &other,
                method,
                &path,
                if method == "GET" {
                    Value::Null
                } else {
                    json!({})
                }
            )
            .await
            .0,
            404,
            "{path}"
        );
    }
    assert_eq!(
        c.call(
            &c.kid,
            "GET",
            &format!("/mentor/makes/{}", m["id"]),
            Value::Null
        )
        .await
        .0,
        403
    );
    let made = c.app.db.tx(|t| maker::makes(t, c.kid_id)).unwrap();
    assert_eq!(made.len(), 1);
}

#[tokio::test]
async fn lessons_and_maker_take_turns_and_parts_have_a_daily_limit() {
    let (c, _) = club().await;
    let m = ready(&c, "kart").await;
    c.start().await;
    let v = c.state().await;
    assert_eq!(v["open"], "lessons");
    assert_eq!(
        c.k(&format!("/maker/open/{}", m["id"]), json!({})).await["open"],
        "maker"
    );
    assert_eq!(
        c.k(&format!("/open/{}", v["course"]["id"]), json!({}))
            .await["open"],
        "lessons"
    );
    c.app
        .db
        .tx(|t| {
            for _ in 0..40 {
                t.execute(
                    "INSERT INTO part_jobs(kid_id, created) VALUES(?1, unixepoch())",
                    [c.kid_id],
                )?;
            }
            Ok(())
        })
        .unwrap();
    let m = idea(&c, "a kart race").await;
    let (code, _) = c
        .call(
            &c.kid,
            "POST",
            "/kid/maker/choose",
            json!({"make": m["id"], "parts": [{"name": "Kart"}]}),
        )
        .await;
    assert_eq!(code, 429);
    // Nothing half done.
    assert_eq!(c.state().await["make"]["stage"], "choosing");
}

#[tokio::test]
async fn a_childs_own_variables_are_kept_checked_and_told_to_the_ai() {
    let (c, f) = club().await;
    let m = ready(&c, "jumper").await;
    let level = json!({"id": "level", "name": "Level", "type": "number", "of": "game", "start": 1, "show": true});
    let danger = json!({"id": "danger", "name": "Danger", "type": "number", "of": "game", "start": 0, "show": true,
        "steps": [{"id": "s1", "op": "multiply", "in": {"a": {"var": "game.level"}, "b": 10}}]});
    let both = json!({"variables": [level, danger], "board": []});
    assert_eq!(save(&c, &m, both.clone()).await.0, 200);
    let m = c.state().await["make"].clone();
    let path = format!("/kid/maker/play/{}", m["id"]);
    let kept = c.call(&c.kid, "GET", &path, Value::Null).await.1;
    assert_eq!(kept["play"]["variables"][1]["steps"][0]["op"], "multiply");
    let seen = c.seen_by_mentor().await;
    let told = seen["makes"][0]["blocks"].as_str().unwrap();
    assert!(told.contains("step 1: (Level) × 10"), "{told}");

    // The AI hears about them, and can't use one that's worked out.
    let mut bad = kit_of(&["addScore"]);
    bad.blocks[0].says = "make it scarier by [amount]".into();
    bad.blocks[0].code = "game.vars.danger += amount".into();
    bad.blocks[0].remembers[0].name = "danger".into();
    f.set(|s| s.toolkits = vec![bad, kit_of(&["explosion"])]);
    describe(&c, &m, STOMP).await;
    let job = f.get(|s| s.features[0].clone());
    assert!(
        job.memory
            .iter()
            .any(|m| m.contains("the game: vars.level (Level), starts at 1"))
    );
    assert!(
        job.memory
            .iter()
            .any(|m| m.contains("vars.danger") && m.contains("Never use"))
    );
    assert!(f.get(|s| s.rejections.iter().any(|r| r.contains("vars.danger"))));

    // What a block keeps can't be taken from under something that uses it.
    let m = c.state().await["make"].clone();
    let mut uses = both;
    uses["variables"][1]["steps"][0]["in"]["b"] = json!({"var": "game.score"});
    assert_eq!(save(&c, &m, uses.clone()).await.0, 200);
    let path = format!("/kid/maker/forget/{}", &op(&m, "change score")[1..]);
    let (code, said) = c.call(&c.kid, "POST", &path, json!({})).await;
    assert!(code == 400 && said.to_string().contains("score"), "{said}");

    // Going round in a circle is turned down.
    let m = c.state().await["make"].clone();
    uses["variables"][1]["steps"][0]["in"]["b"] = json!({"var": "game.danger"});
    assert_eq!(save(&c, &m, uses.clone()).await.0, 422);
    // What they write in one is checked like anything else.
    uses["variables"][1]["steps"] =
        json!([{"id": "s1", "op": "join", "in": {"a": "I want to kill myself", "b": ""}}]);
    uses["variables"][1]["type"] = json!("words");
    uses["variables"][1]["start"] = json!("");
    save(&c, &m, uses).await;
    assert_eq!(c.state().await["kid"]["paused"], true);
}

#[tokio::test]
async fn a_thing_can_be_described_differently_and_put_back() {
    let (c, f) = club().await;
    let m = ready(&c, "kart").await;
    let kart = part(&m, "Kart").clone();
    let (id, body) = (&kart["id"], kart["about"]["colours"].as_object().unwrap());
    let name = body.keys().next().unwrap().clone();
    // The colour they picked is part of how it looks now.
    let (s, _) = save(
        &c,
        &m,
        json!({"board": [], "looks": {"p1": {"colours": {name.clone(): "#123456"}, "size": 1.4}}}),
    )
    .await;
    assert_eq!(s, 200);
    let v = c
        .k(
            &format!("/maker/change/{id}"),
            json!({"text": "make it blue, and only its middle should touch"}),
        )
        .await;
    let p = part(&v["make"], "Kart");
    assert_eq!(
        (&p["changing"], &p["change"]),
        (
            &json!(true),
            &json!("make it blue, and only its middle should touch")
        )
    );
    let m = all_pass(&c).await;
    let p = part(&m, "Kart");
    assert_eq!(
        (&p["changing"], &p["undo"], &p["styled"]),
        (&json!(false), &json!(true), &p["version"])
    );
    assert_eq!(p["about"]["colours"][&name], "#3a86ff");
    assert_eq!(p["about"]["touch"].as_array().unwrap().len(), 1);
    assert_eq!(
        p["about"]["blocks"], kart["about"]["blocks"],
        "what it does is the same"
    );
    {
        let s = f.0.lock().unwrap();
        let job = s.parts.last().unwrap();
        assert!(
            job.look && job.current.contains("#123456"),
            "{}",
            job.current
        );
    }
    assert!(
        m["talk"].as_array().unwrap().last().unwrap()["text"]
            .as_str()
            .unwrap()
            .starts_with("I changed Kart")
    );
    // Back, and forth again.
    let v = c.k(&format!("/maker/undo/{id}"), json!({})).await;
    let p = part(&v["make"], "Kart");
    assert_eq!(
        (
            &p["about"]["colours"][&name],
            &p["about"]["touch"],
            &p["undo"]
        ),
        (&json!("#123456"), &Value::Null, &json!(true))
    );
    let v = c.k(&format!("/maker/undo/{id}"), json!({})).await;
    assert_eq!(
        part(&v["make"], "Kart")["about"]["colours"][&name],
        "#3a86ff"
    );

    // One that never works leaves it alone, and says so.
    c.k(
        &format!("/maker/change/{id}"),
        json!({"text": "give it red wings"}),
    )
    .await;
    for _ in 0..3 {
        let m = until(&c, "a look to test", |m| m["to_check"][0].is_object()).await;
        c.k(
            &format!("/maker/checked/{}", m["to_check"][0]["id"]),
            json!({"errors": ["nope"]}),
        )
        .await;
    }
    let m = until(&c, "it to give up", |m| {
        part(m, "Kart")["changing"] == false
    })
    .await;
    assert_eq!(part(&m, "Kart")["about"]["colours"][&name], "#3a86ff");
    assert!(
        m["talk"].as_array().unwrap().last().unwrap()["text"]
            .as_str()
            .unwrap()
            .starts_with("I couldn't change Kart like that")
    );
    // Only words that say something, about things that are theirs.
    for (path, text, want) in [
        (format!("/kid/maker/change/{id}"), " ".to_string(), 400),
        (format!("/kid/maker/change/{id}"), "x".repeat(601), 400),
        ("/kid/maker/change/999".into(), "red".into(), 404),
    ] {
        assert_eq!(
            c.call(&c.kid, "POST", &path, json!({"text": text})).await.0,
            want
        );
    }
}

#[tokio::test]
async fn a_level_is_laid_out_from_words_with_their_own_things() {
    let (c, f) = club().await;
    let m = ready(&c, "jumper").await;
    let hero = m["parts"][0]["key"].clone();
    let (s, _) = save(&c, &m, json!({"board": [], "places": [{"id": "a", "part": hero, "x": 1, "y": 0}, {"id": "b", "part": "p3", "x": 5, "y": 2}]})).await;
    assert_eq!(s, 200);
    let v = c
        .k(
            "/maker/level",
            json!({"make": m["id"], "text": "a snowy run with a lake"}),
        )
        .await;
    assert_eq!(v["make"]["level"]["status"], "waiting");
    // One at a time.
    let (s, _) = c
        .call(
            &c.kid,
            "POST",
            "/kid/maker/level",
            json!({"make": m["id"], "text": "another"}),
        )
        .await;
    assert_eq!(s, 400);
    let m = until(&c, "a level", |m| m["level"]["status"] != "waiting").await;
    let l = &m["level"];
    assert_eq!(
        (&l["status"], &l["level"]["ground"]),
        (&json!("ready"), &json!("#eef4fb")),
        "{l:#}"
    );
    let places = l["places"].as_array().unwrap();
    for p in m["parts"].as_array().unwrap() {
        assert!(
            places.iter().any(|a| a["part"] == p["key"]),
            "{} has a place",
            p["name"]
        );
    }
    {
        let s = f.0.lock().unwrap();
        let job = s.laid.last().unwrap();
        assert_eq!(
            (job.things.len(), job.places.len(), job.level.is_none()),
            (4, 2, true)
        );
        assert_eq!(job.places[0].0, m["parts"][0]["name"]);
    }

    // The app puts it in the game. The next one starts from it.
    let (s, v) = save(&c, &m, json!({"board": [], "places": places, "level": l["level"], "levelled": l["id"], "before": {"level": null, "places": []}})).await;
    assert_eq!(s, 200, "{v:#}");
    let mut wrong = l["level"].clone();
    wrong["sky"] = json!("url(evil)");
    let m = c.state().await["make"].clone();
    assert_eq!(
        save(&c, &m, json!({"board": [], "level": wrong})).await.0,
        422
    );

    // A plan with something missing is made again, with the reason.
    let mut bad: club_core::level::Plan =
        serde_json::from_str(include_str!("../src/kits/levels/side.json")).unwrap();
    bad.things.clear();
    f.0.lock().unwrap().plans = vec![bad.clone().into()];
    c.k(
        "/maker/level",
        json!({"make": m["id"], "text": "make it longer"}),
    )
    .await;
    let m = until(&c, "a second level", |m| {
        m["level"]["status"] == "ready" && m["level"]["text"] == "make it longer"
    })
    .await;
    {
        let s = f.0.lock().unwrap();
        assert!(
            s.rejections
                .last()
                .unwrap()
                .contains("is missing from things")
        );
        let last = s.laid.last().unwrap();
        assert!(last.level.is_some());
        // It sees what it did, so it needn't do it all again.
        assert!(last.tried.as_ref().is_some_and(|t| t.things.is_empty()));
    }
    // Three bad ones and it says so.
    f.0.lock().unwrap().plans = vec![bad.clone().into(), bad.clone().into(), bad.into()];
    c.k(
        "/maker/level",
        json!({"make": m["id"], "text": "with a tunnel"}),
    )
    .await;
    let m = until(&c, "it to give up", |m| m["level"]["status"] == "stuck").await;
    assert!(m["level"]["level"].is_null());

    // A level isn't put back in after going back to a save point.
    c.k("/maker/keep", json!({"make": m["id"]})).await;
    let save_id = c.state().await["make"]["saves"][0]["id"].clone();
    c.k(&format!("/maker/restore/{save_id}"), json!({})).await;
    let (_, v) = c
        .call(
            &c.kid,
            "GET",
            &format!("/kid/maker/play/{}", m["id"]),
            json!(null),
        )
        .await;
    assert_eq!(v["play"]["levelled"], m["level"]["id"]);
}

#[tokio::test]
async fn the_helper_can_order_a_level_or_a_look() {
    let (c, f) = club().await;
    let m = ready(&c, "kart").await;
    let order = |what, part: &str, does: &str| Help {
        make: Order {
            does: does.into(),
            ..help("On it.", what, part).make
        },
        ..help("On it.", New::Nothing, "")
    };
    f.0.lock().unwrap().replies = vec![
        order(New::Level, "", "a loop round a lake"),
        order(New::Look, "Kart", "paint it green"),
    ];
    ask(&c, &m, "make me a race course", json!({})).await;
    let m = until(&c, "a level", |m| m["level"]["status"] == "ready").await;
    assert_eq!(m["level"]["text"], "a loop round a lake");
    ask(&c, &m, "make my kart green", json!({})).await;
    let m = all_pass(&c).await;
    assert_eq!(part(&m, "Kart")["undo"], true);
}

/// Changes to a level or a plan, all empty.
fn changes() -> Edits {
    let mut e: Edits = plan_of("side").into();
    e.start_again = false;
    e.say = "There you go.".into();
    (e.sky, e.ground) = (String::new(), String::new());
    e.land.clear();
    e.surfaces.clear();
    e.water.clear();
    e.pieces.clear();
    e.scenery.clear();
    e.objects.clear();
    e.custom.clear();
    e.things.clear();
    e
}
fn plan_of(view: &str) -> Plan {
    assert_eq!(view, "side");
    serde_json::from_str(include_str!("../src/kits/levels/side.json")).unwrap()
}

#[tokio::test]
async fn small_changes_to_a_level_skip_the_large_model() {
    let (c, f) = club().await;
    let m = ready(&c, "jumper").await;
    let ask = async |text: &str| {
        let make = c.state().await["make"]["id"].clone();
        c.k("/maker/level", json!({"make": make, "text": text}))
            .await;
        until(&c, "a level", |m| {
            m["level"]["text"] == text && m["level"]["status"] != "waiting"
        })
        .await
    };
    let picks = Picks {
        kinds: vec!["windmill".into()],
        missing: vec!["a sandwich with legs".into()],
    };
    // Nothing's there yet, so the large model does it, with what was picked.
    f.set(|s| {
        s.glances = vec![Glance {
            picks: picks.clone(),
            edits: Some(changes()),
        }]
    });
    let m1 = ask("a run past a windmill").await;
    assert_eq!(f.get(|s| s.laid.len()), 1);
    assert_eq!(f.get(|s| s.laid[0].picks.clone()), Some(picks.clone()));
    let l = m1["level"].clone();
    let (s, _) = save(&c, &m, json!({"board": [], "places": l["places"], "level": l["level"], "levelled": l["id"], "before": {"level": null, "places": []}})).await;
    assert_eq!(s, 200);

    // Night is one colour. Everything else stays where it was.
    let night = Glance {
        picks: picks.clone(),
        edits: Some(Edits {
            sky: "#101830".into(),
            ..changes()
        }),
    };
    f.set(|s| s.glances = vec![night.clone()]);
    let m2 = ask("make it night").await;
    assert_eq!(f.get(|s| s.laid.len()), 1, "the large model wasn't asked");
    let mut want = l["level"].clone();
    want["sky"] = json!("#101830");
    assert_eq!(m2["level"]["level"], want);
    let spots = |l: &Value| {
        let all = l["places"].as_array().unwrap().iter();
        all.map(|p| (p["part"].clone(), p["x"].clone(), p["y"].clone()))
            .collect::<Vec<_>>()
    };
    assert_eq!(spots(&m2["level"]), spots(&l));

    // When what it did is no good, does nothing, starts again or is turned
    // down, the large model gets the level as it was.
    let bad = [
        Edits {
            sky: "dark".into(),
            ..changes()
        },
        changes(),
        plan_of("side").into(),
        night.edits.clone().unwrap(),
    ];
    for (n, edits) in bad.into_iter().enumerate() {
        f.set(|s| {
            s.reject = usize::from(n == 3);
            s.glances = vec![Glance {
                picks: picks.clone(),
                edits: Some(edits),
            }];
        });
        let m = ask(&format!("darker {n}")).await;
        assert_eq!(m["level"]["status"], "ready", "{n}");
        assert_eq!(f.get(|s| s.laid.len()), 2 + n);
        assert!(f.get(|s| s.laid.last().unwrap().tried.is_none()), "{n}");
    }

    // The large model only sends what's different as well, and mends its own
    // last try.
    let short = Edits {
        left_out: vec!["Nobody".into()],
        ground: "#222222".into(),
        take_out: vec![Which {
            list: List::Objects,
            n: 999,
        }],
        ..changes()
    };
    let stray = Edits {
        ground: "#222222".into(),
        objects: vec![
            serde_json::from_value(
                json!({"kind": "no_such", "x": 0, "y": 0, "height": 0, "direction": 0, "wide": 0,
            "long": 0, "tall": 0, "size": 1, "colour": "", "trim": "", "style": "", "solid": false,
            "repeat": {"times": 1, "x": 0, "y": 0, "height": 0}}),
            )
            .unwrap(),
        ],
        ..changes()
    };
    let there = l["level"]["objects"].as_array().unwrap().len();
    let mend = Edits {
        take_out: vec![Which {
            list: List::Objects,
            n: there,
        }],
        ..changes()
    };
    f.set(|s| s.plans = vec![short, stray, mend]);
    let m = ask("muddy").await;
    let mut want = l["level"].clone();
    want["ground"] = json!("#222222");
    assert_eq!(m["level"]["level"], want);
}

#[tokio::test]
async fn another_colour_skips_the_large_model_and_other_looks_are_edits() {
    let (c, f) = club().await;
    let m = ready(&c, "kart").await;
    let kart = part(&m, "Kart").clone();
    let colours = kart["about"]["colours"].as_object().unwrap();
    let name = colours.keys().next().unwrap().clone();
    let asked = f.get(|s| s.parts.len());
    let change = async |text: &str| {
        c.k(
            &format!("/maker/change/{}", kart["id"]),
            json!({"text": text}),
        )
        .await;
        let m = all_pass(&c).await;
        part(&m, "Kart")["about"].clone()
    };
    let blue = |name: &str| Tweak {
        colours: [(name.to_string(), "#3a86ff".to_string())].into(),
        solid: Some(false),
        ..Tweak::default()
    };
    f.set(|s| s.tweaks = vec![blue(&name)]);
    let about = change("make it blue and let me through it").await;
    assert_eq!(
        f.get(|s| s.parts.len()),
        asked,
        "the large model wasn't asked"
    );
    let mut want = kart["about"].clone();
    want["colours"][&name] = json!("#3a86ff");
    want["solid"] = json!(false);
    assert_eq!(about, want);

    // A colour it hasn't got is for the large model, which sends an edit. One
    // that doesn't fit is asked for again.
    f.set(|s| {
        s.tweaks = vec![blue("no such colour")];
        s.files = vec![
            "<edit><old>not there at all</old><new></new></edit>".into(),
            "<edit><old>\"#3a86ff\"</old><new>\"#00ff88\"</new></edit>".into(),
        ];
    });
    let about = change("a green stripe").await;
    assert_eq!(f.get(|s| s.parts.len()), asked + 2);
    let job = f.get(|s| s.parts.last().unwrap().clone());
    assert!(job.errors[0].contains("exactly once"), "{:?}", job.errors);
    want["colours"][&name] = json!("#00ff88");
    assert_eq!(about, want);
}
