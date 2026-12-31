//! Checks what is sent to Claude, using the SDK's mock transport.
use anthropic::{
    transport::mock::MockHttpClient,
    types::{beta::messages::BetaMessage, messages::Message},
};
use club_core::course::{Brief, Course, Experience, Lesson};
use club_server::ai::{
    BlocksJob, BuildJob, HelpJob, KitJob, LevelJob, Meter, Model, PartJob, Picks, Role, TeachJob,
    Tweak, Wanted, claude::Claude, skills::Skills,
};

const LESSON: &str = r#"{"blocks":[{"kind":"say","text":"Hi","options":[],"lines":[]}],"title":"T","plan":[],
    "working_on":1,"understood":false,"evidence":"","build":"","remember":[],"forget":[],"notes_used":[]}"#;

fn job() -> TeachJob {
    TeachJob {
        messages: vec![
            (Role::Child, "<app>begin</app>".into()),
            (Role::Teacher, LESSON.into()),
            (Role::Child, "<child_said>hello</child_said>".into()),
        ],
        details: "<facts_right_now>age 11</facts_right_now>".into(),
        course: Course::new(Brief {
            idea: "a game".into(),
            must_do: String::new(),
            amazing: String::new(),
            enjoys: String::new(),
            age: 11,
            experience: Experience::None,
        }),
        turns: vec![],
    }
}
fn build_job() -> BuildJob {
    BuildJob {
        kind: "change".into(),
        instructions: "make <it> blue".into(),
        age: 11,
        title: "T".into(),
        html: "<html>old</html>".into(),
        core: "let a = 1".into(),
        begun: false,
        keep: vec![],
        errors: vec!["x is not defined".into()],
        kits: vec!["vehicle".into()],
    }
}
fn claude(api: &MockHttpClient) -> Claude {
    Claude::new(api.client(), Skills::load(None).unwrap())
}

#[tokio::test]
async fn a_teaching_request_has_the_right_shape() {
    let api = MockHttpClient::new();
    api.push_message(BetaMessage::mock(LESSON));
    let m = Meter::default();
    let draft: Lesson = serde_json::from_str(LESSON).unwrap();
    let got = claude(&api)
        .teach(&job(), Some((&draft, "too <long>")), &m)
        .await
        .unwrap();
    assert_eq!(got, draft);
    assert_eq!(m.take().len(), 1);
    let sent = api.last_request().json();
    assert_eq!(sent["model"], "claude-opus-5-6");
    assert_eq!(sent["fallbacks"], "default");
    let format = &sent["output_config"]["format"];
    assert_eq!(format["type"], "json_schema");
    assert_eq!(format["schema"]["additionalProperties"], false);
    let system = sent["system"].to_string();
    for part in ["# Teacher", "# Question types", "# How your reply works"] {
        assert!(system.contains(part), "{part}");
    }
    let block = &format["schema"]["$defs"]["Block"];
    assert!(
        block["required"].to_string().contains("question"),
        "{block}"
    );
    let system = sent["system"].to_string();
    assert!(
        system.contains("You teach computer science") && system.contains("How your reply works")
    );
    // The instructions are the same for every child, so they're kept for longer.
    assert_eq!(sent["system"][0]["cache_control"]["ttl"], "1h");
    // What stays the same comes first and is cached. What changes comes after.
    let last = &sent["messages"][2]["content"];
    assert_eq!(last[0]["cache_control"]["type"], "ephemeral");
    assert!(last[0]["text"].as_str().unwrap().contains("hello"));
    let facts = last[1]["text"].as_str().unwrap();
    assert!(facts.contains("age 11") && facts.contains("too &lt;long&gt;"));
}

#[tokio::test]
async fn checks_read_structured_answers_and_reject_nonsense() {
    let api = MockHttpClient::new();
    let claude = claude(&api);
    let m = Meter::default();
    let lesson: Lesson = serde_json::from_str(LESSON).unwrap();
    api.push_message(Message::mock(
        r#"{"ok":false,"reason":"Wrong answer marked"}"#,
    ));
    assert!(!claude.check(&job(), &lesson, &m).await.unwrap().ok);
    let sent = api.last_request().json();
    assert_eq!(sent["model"], "claude-haiku-5-5");
    assert_eq!(sent["output_config"]["format"]["type"], "json_schema");
    api.push_message(Message::mock("not json"));
    assert!(
        claude
            .check_build(&build_job(), "<html>", &m)
            .await
            .is_err()
    );
    api.push_message(Message::mock(r#"{"concern":true,"reason":"worried"}"#));
    let concern = claude.concern("</child_wrote>", &m).await.unwrap();
    assert_eq!(concern.as_deref(), Some("worried"));
    assert!(
        api.last_request().json()["messages"]
            .to_string()
            .contains("&lt;/child_wrote&gt;")
    );
}

#[tokio::test]
async fn a_build_is_streamed_with_the_file_and_what_broke() {
    let api = MockHttpClient::new();
    let start = r#"{"type":"message_start","message":{"id":"m","type":"message","role":"assistant","model":"claude-opus-5-6","content":[],"stop_reason":null,"stop_sequence":null,"usage":{"input_tokens":5,"output_tokens":0}}}"#;
    let text = |t: &str| {
        format!(
            r#"{{"type":"content_block_delta","index":0,"delta":{{"type":"text_delta","text":"{t}"}}}}"#
        )
    };
    let json = |s: String| serde_json::from_str::<serde_json::Value>(&s).unwrap();
    api.push_events([
        ("message_start", start.to_string()),
        ("content_block_start", r#"{"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}"#.into()),
        ("content_block_delta", text("<app>one ")),
        ("content_block_delta", text("two</app>")),
        ("content_block_stop", r#"{"type":"content_block_stop","index":0}"#.into()),
        ("message_delta", r#"{"type":"message_delta","delta":{"stop_reason":"end_turn","stop_sequence":null},"usage":{"output_tokens":9}}"#.into()),
        ("message_stop", r#"{"type":"message_stop"}"#.into()),
    ].map(|(name, data): (&str, String)| (name, json(data))));
    let m = Meter::default();
    let parts = std::sync::Mutex::new(vec![]);
    let on_text = |t: &str| parts.lock().unwrap().push(t.to_string());
    let out = claude(&api)
        .build(&build_job(), &on_text, &m)
        .await
        .unwrap();
    assert_eq!(out, "<app>one two</app>");
    assert_eq!(parts.lock().unwrap().len(), 2);
    assert_eq!(m.take()[0].output, 9);
    let sent = api.last_request().json();
    assert_eq!(sent["stream"], true);
    let asked = sent["messages"].to_string();
    assert!(asked.contains("<html>old</html>") && asked.contains("x is not defined"));
    assert!(asked.contains("make &lt;it&gt; blue"));
    // What never changes is kept ready for an hour, and the guides for a few minutes.
    let system = &sent["system"];
    assert_eq!(system.as_array().unwrap().len(), 2);
    let (all, guides) = (
        system[0]["text"].as_str().unwrap(),
        system[1]["text"].as_str().unwrap(),
    );
    assert_eq!(
        system[0]["cache_control"],
        serde_json::json!({"type": "ephemeral", "ttl": "1h"})
    );
    assert_eq!(system[1]["cache_control"]["type"], "ephemeral");
    assert!(all.contains("- vehicle: ") && all.contains("How they all work"));
    assert!(!all.contains("## flight"), "one line each, not the guides");
    assert!(guides.contains("## vehicle") && !guides.contains("## flight"));
}

#[tokio::test]
async fn choosing_kits_is_cheap_and_only_gives_real_ones() {
    let api = MockHttpClient::new();
    api.push_message(BetaMessage::mock(
        r#"{"kits":["vehicle","warp-drive","track"]}"#,
    ));
    let got = claude(&api)
        .pick_kits(
            &BuildJob {
                html: "import { a } from 'kits/stage-3d'".into(),
                ..build_job()
            },
            &Meter::default(),
        )
        .await
        .unwrap();
    assert_eq!(got, ["track", "vehicle"]);
    let sent = api.last_request().json();
    assert!(sent["model"].as_str().unwrap().contains("haiku"));
    let asked = sent["messages"].to_string();
    assert!(asked.contains("<used_already>stage-3d</used_already>"));
    assert!(asked.contains("make &lt;it&gt; blue"));
}

#[tokio::test]
async fn finishing_an_early_build_says_so() {
    let api = MockHttpClient::new();
    let ask = async |job: BuildJob| {
        api.push_json(400, "{}");
        let sent = claude(&api).build(&job, &|_| {}, &Meter::default()).await;
        assert!(sent.is_err());
        api.last_request().json()["messages"].to_string()
    };
    let begun = BuildJob {
        kind: "reward".into(),
        begun: true,
        keep: vec![("a < 1".into(), "a < 2".into())],
        ..build_job()
    };
    let asked = ask(begun).await;
    assert!(asked.contains("<job>the finishing touches to the next piece</job>"));
    assert!(asked.contains("a &lt; 1 -> a &lt; 2"), "{asked}");
    let early = BuildJob {
        kind: "early".into(),
        ..build_job()
    };
    let asked = ask(early).await;
    assert!(asked.contains("<job>an early version of the next piece</job>"));
    assert!(!asked.contains("changes_to_keep"));
}

#[tokio::test]
async fn startup_check_tells_bad_keys_from_bad_luck() {
    let error =
        |kind: &str| format!(r#"{{"type":"error","error":{{"type":"{kind}","message":"no"}}}}"#);
    let run = async |status: u16, kind: &str| {
        let api = MockHttpClient::new();
        // More than one, because the SDK retries passing problems.
        for _ in 0..5 {
            api.push_json(status, error(kind));
        }
        claude(&api).ready().await
    };
    let (a, b, c) = tokio::join!(
        run(401, "authentication_error"),
        run(404, "not_found_error"),
        run(529, "overloaded_error")
    );
    assert!(a.is_err() && b.is_err());
    assert!(c.unwrap().is_some());
}

/// Every object in a schema must list all its fields and allow no others.
fn strict(v: &serde_json::Value) {
    if let Some(o) = v.as_object() {
        if let Some(p) = v["properties"].as_object() {
            assert_eq!(v["additionalProperties"], false, "{v}");
            assert_eq!(
                v["required"].as_array().map_or(0, |r| r.len()),
                p.len(),
                "{v}"
            );
        }
        o.values().for_each(strict);
    } else if let Some(a) = v.as_array() {
        a.iter().for_each(strict);
    }
}

#[tokio::test]
async fn maker_requests_have_the_right_shape() {
    let api = MockHttpClient::new();
    let c = claude(&api);
    let m = Meter::default();
    let kit = club_server::kits::find("kart").unwrap().kit().unwrap();
    api.push_message(BetaMessage::mock(serde_json::to_string(&kit).unwrap()));
    let job = KitJob {
        idea: "a <kart> game".into(),
        age: 9,
        experience: "none".into(),
    };
    assert_eq!(c.kit(&job, Some("too many"), &m).await.unwrap(), kit);
    let sent = api.last_request().json();
    assert_eq!(sent["model"], "claude-opus-5-6");
    strict(&sent["output_config"]["format"]["schema"]);
    let asked = sent["messages"].to_string();
    assert!(
        asked.contains("a &lt;kart&gt; game") && asked.contains("too many"),
        "{asked}"
    );

    let help = r#"{"say":"Look at the if","example":["if (space is held)"],"make":{"what":"nothing","part":"","icon":"","looks":"","does":""}}"#;
    api.push_message(BetaMessage::mock(help));
    let job = HelpJob {
        idea: "karts".into(),
        age: 9,
        experience: "none".into(),
        parts: vec![("Kart".into(), vec!["speed up by [amount]".into()])],
        blocks: vec!["spin [who] round".into()],
        game: "all the time".into(),
        seen: "it stood still".into(),
        talk: vec![(true, "why </talk> no".into())],
        asked: 2,
        level: "2 hills".into(),
    };
    assert_eq!(c.help(&job, None, &m).await.unwrap().say, "Look at the if");
    let sent = api.last_request().json();
    strict(&sent["output_config"]["format"]["schema"]);
    let asked = sent["messages"].to_string();
    for part in [
        "speed up by",
        "spin [who] round",
        "all the time",
        "it stood still",
        "why &lt;/talk&gt; no",
    ] {
        assert!(asked.contains(part), "{part}: {asked}");
    }

    let kit_of = club_core::tools::Toolkit {
        say: "Here you go".into(),
        blocks: vec![club_server::kits::tool("takeHealth").unwrap().clone()],
        already: vec!["t4".into()],
    };
    api.push_message(BetaMessage::mock(serde_json::to_string(&kit_of).unwrap()));
    let about = club_core::maker::read_part(club_server::kits::find("kart").unwrap().parts[2])
        .unwrap()
        .0;
    let mut job = BlocksJob {
        idea: "karts".into(),
        age: 9,
        view: kit.view,
        parts: vec![("Cone".into(), Some(about)), ("Kart".into(), None)],
        have: vec![("t4".into(), "spin [who] round".into())],
        memory: vec!["the game: vars.score (score), starts at 0".into()],
        game: "when Kart touches Cone".into(),
        wanted: Wanted::Feature("it goes bang </described>".into()),
        failed: Some((
            kit_of.clone(),
            [("takeHealth".to_string(), "nope is not defined".to_string())].into(),
        )),
    };
    assert_eq!(c.blocks(&job, Some("too long"), &m).await.unwrap(), kit_of);
    let sent = api.last_request().json();
    strict(&sent["output_config"]["format"]["schema"]);
    assert!(sent["system"].to_string().contains("takeHealth"));
    let asked = sent["messages"].to_string();
    for part in [
        "Kart: still being made",
        "t4: spin [who] round",
        "vars.score",
        "when Kart touches Cone",
        "it goes bang &lt;/described&gt;",
        "takeHealth: nope is not defined",
        "too long",
    ] {
        assert!(asked.contains(part), "{part}: {asked}");
    }
    job.wanted = Wanted::Mend(kit_of.blocks[0].clone(), "it broke".into());
    api.push_message(BetaMessage::mock(serde_json::to_string(&kit_of).unwrap()));
    c.blocks(&job, None, &m).await.unwrap();
    let asked = api.last_request().json()["messages"].to_string();
    assert!(asked.contains("<wanted>mend</wanted>") && asked.contains("it broke"));

    api.push_message(Message::mock(r#"{"reason":"","ok":true}"#));
    assert!(c.check_maker("parts", 9, "<b>", &m).await.unwrap().ok);
    let sent = api.last_request().json();
    assert_eq!(sent["model"], "claude-haiku-5-5");
    assert!(sent["messages"].to_string().contains("&lt;b&gt;"));

    // A level is plain data. The AI gets their things, where they are, and the
    // level there is now.
    let plan = include_str!("../src/kits/levels/3d.json");
    let plan: club_core::level::Plan = serde_json::from_str(plan).unwrap();
    let edits = club_core::level::Edits::from(plan.clone());
    let answer = serde_json::to_string(&edits).unwrap();
    api.push_message(BetaMessage::mock(answer.clone()));
    let mut job = LevelJob {
        idea: "karts".into(),
        age: 9,
        view: kit.view,
        things: job
            .parts
            .iter()
            .filter_map(|(n, a)| Some((n.clone(), a.clone()?)))
            .collect(),
        places: vec![(
            "Cone".into(),
            serde_json::from_str(r#"{"id":"a","part":"p3","x":4,"y":7}"#).unwrap(),
        )],
        level: Some(plan.level.clone()),
        game: "when Kart touches Cone".into(),
        wanted: "a lake </child_wants>".into(),
        picks: None,
        tried: None,
    };
    assert_eq!(
        c.level(&job, Some("Cone is missing"), &m).await.unwrap(),
        edits
    );
    let sent = api.last_request().json();
    strict(&sent["output_config"]["format"]["schema"]);
    let system = sent["system"].to_string();
    assert!(system.contains("# Making a level"));
    // The library comes with it, so that it only has to be named.
    assert!(system.contains("- bridge 4×12×1.4 [fits, along]"));
    let asked = sent["messages"].to_string();
    for part in [
        "<view>3d</view>",
        "Cone: x 4, y 7",
        "wide, long, tall",
        "plateau",
        "a lake &lt;/child_wants&gt;",
        "Cone is missing",
        "objects n 0: ",
    ] {
        assert!(asked.contains(part), "{part}: {asked}");
    }
    assert!(!asked.contains("your_last_try"));
    assert_eq!(sent["system"][1]["cache_control"]["ttl"], "1h");

    // With something picked, that's all it's shown, and its last try too.
    job.picks = Some(Picks {
        kinds: vec!["windmill".into(), "Pets".into(), "no such thing".into()],
        missing: vec!["a sandwich <with> legs".into()],
    });
    job.tried = Some(plan.clone());
    api.push_message(BetaMessage::mock(answer.clone()));
    c.level(&job, Some("no"), &m).await.unwrap();
    let sent = api.last_request().json();
    let shown = sent["system"][1]["text"].as_str().unwrap();
    assert!(shown.len() < 15_000, "{}", shown.len());
    for part in ["- windmill ", "**pets**", "- fence ", "- tree "] {
        assert!(shown.contains(part), "{part}: {shown}");
    }
    assert!(!shown.contains("- piano "));
    assert!(sent["system"][1]["cache_control"].is_null());
    let asked = sent["messages"].to_string();
    assert!(asked.contains("a sandwich &lt;with&gt; legs") && asked.contains("your_last_try"));

    // The small model goes first, with all of it.
    let glance = |done: bool| {
        serde_json::json!({"kinds": ["windmill"], "missing": [], "done": done, "changes": edits})
            .to_string()
    };
    for done in [true, false] {
        api.push_message(Message::mock(glance(done)));
        let got = c.glance(&job, &m).await.unwrap();
        assert_eq!(got.picks.kinds, ["windmill"]);
        assert_eq!(got.edits, done.then(|| edits.clone()));
    }
    let sent = api.last_request().json();
    assert_eq!(sent["model"], "claude-haiku-5-5");
    strict(&sent["output_config"]["format"]["schema"]);
    assert_eq!(sent["system"][0]["cache_control"]["ttl"], "1h");
    let system = sent["system"].to_string();
    assert!(system.contains("- piano ") && system.contains("# Making a level"));

    // A part comes back as code, so the request streams. Failing is enough to see it.
    api.push_json(400, "{}");
    let mut job = PartJob {
        idea: "karts".into(),
        age: 9,
        view: kit.view,
        name: "Kart".into(),
        looks: "a <red> kart".into(),
        does: "speed up".into(),
        others: vec!["Track".into()],
        current: "export default 1".into(),
        change: "honk".into(),
        look: false,
        used: vec!["speedUp".into()],
        failed: "broken()".into(),
        errors: vec!["broken is not defined".into()],
    };
    assert!(c.part(&job, &m).await.is_err());
    let sent = api.last_request().json();
    assert_eq!(sent["stream"], true);
    let asked = sent["messages"].to_string();
    for part in [
        "a &lt;red&gt; kart",
        "export default 1",
        "honk",
        "speedUp",
        "broken()",
        "broken is not defined",
    ] {
        assert!(asked.contains(part), "{part}: {asked}");
    }
    assert!(sent["system"].to_string().contains("<example>"));
    // Its last try was cut off, so there's only the part itself to edit.
    assert!(asked.contains("<edits_are_made_to>the_part_now<"));
    job.failed = "<about>{}</about><code>broken()</code>".into();
    api.push_json(400, "{}");
    assert!(c.part(&job, &m).await.is_err());
    let asked = api.last_request().json()["messages"].to_string();
    assert!(asked.contains("<edits_are_made_to>your_last_try<"));

    // A small change to how it is.
    for done in [true, false] {
        let out = serde_json::json!({"done": done, "summary": "", "colours": [{"name": "body", "colour": "#3a86ff"}],
            "solid": "no", "falls": "same", "new_touch": true, "touch": []});
        api.push_message(Message::mock(out.to_string()));
        let want = Tweak {
            colours: [("body".to_string(), "#3a86ff".to_string())].into(),
            solid: Some(false),
            touch: Some(vec![]),
            ..Tweak::default()
        };
        assert_eq!(c.tweak(&job, &m).await.unwrap(), done.then_some(want));
    }
    let sent = api.last_request().json();
    assert_eq!(sent["model"], "claude-haiku-5-5");
    strict(&sent["output_config"]["format"]["schema"]);
    assert!(sent["messages"].to_string().contains("export default 1"));
}
