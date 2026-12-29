//! Checks what is sent to Claude, using the SDK's mock transport.
use anthropic::{
    transport::mock::MockHttpClient,
    types::{beta::messages::BetaMessage, messages::Message},
};
use club_core::course::{Brief, Course, Experience, Lesson};
use club_server::ai::{BuildJob, Meter, Model, Role, TeachJob, claude::Claude, skills::Skills};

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
        errors: vec!["x is not defined".into()],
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
