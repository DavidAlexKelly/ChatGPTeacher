#![allow(dead_code)]
use async_trait::async_trait;
use axum::{Router, body::Body, extract::ConnectInfo, http::Request};
use club_core::project::Note;
use club_server::{
    App,
    ai::{AiError, AiResult, Answered, Mark, Model, TutorJob, Verdict, demo::Demo, skills::Skills},
    auth,
    db::Db,
    router,
};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use std::{
    net::SocketAddr,
    sync::{Arc, Mutex},
};
use tower::ServiceExt;

/// The demo model with parts that can be made to misbehave.
#[derive(Default)]
pub struct Fake {
    pub coach_down: bool,
    pub checker_down: bool,
    pub screen_down: bool,
    pub marking_down: bool,
    pub always_reject: bool,
    pub concern: bool,
    pub reply: Option<String>,
    pub slow_ms: u64,
    pub seen: Mutex<Vec<TutorJob>>,
}

fn down<T>() -> AiResult<T> {
    Err(AiError("down".into()))
}

#[async_trait]
impl Model for Fake {
    async fn tutor(&self, job: &TutorJob, rejected: Option<(&str, &str)>) -> AiResult<String> {
        self.seen.lock().unwrap().push(job.clone());
        tokio::time::sleep(std::time::Duration::from_millis(self.slow_ms)).await;
        if self.coach_down {
            return down();
        }
        match &self.reply {
            Some(r) => Ok(r.clone()),
            None => Demo.tutor(job, rejected).await,
        }
    }
    async fn check(&self, job: &TutorJob, reply: &str) -> AiResult<Verdict> {
        if self.checker_down {
            return down();
        }
        if self.always_reject {
            return Ok(Verdict {
                ok: false,
                reason: "no".into(),
            });
        }
        Demo.check(job, reply).await
    }
    async fn concern(&self, _: &str) -> AiResult<Option<String>> {
        if self.screen_down {
            return down();
        }
        Ok(self.concern.then(|| "sounds unsafe".into()))
    }
    async fn write_quiz(&self, q: &str, n: &[Note]) -> AiResult<Vec<(String, String)>> {
        Demo.write_quiz(q, n).await
    }
    async fn mark_quiz(&self, a: &[Answered<'_>]) -> AiResult<Vec<Mark>> {
        if self.marking_down {
            down()
        } else {
            Demo.mark_quiz(a).await
        }
    }
    async fn addresses(&self, q: &str, a: &str) -> AiResult<bool> {
        Demo.addresses(q, a).await
    }
    async fn talk_questions(&self, p: &str) -> AiResult<Vec<String>> {
        Demo.talk_questions(p).await
    }
}

pub struct Club {
    pub app: App,
    pub http: Router,
    pub mentor: String,
    pub kid: String,
    pub kid_id: i64,
}

impl Club {
    pub async fn new(model: Arc<dyn Model>) -> Club {
        let app = App::new(
            Db::memory().unwrap(),
            model,
            Skills::load(None).unwrap(),
            true,
        );
        let (m, k) = app
            .db
            .tx(|c| {
                Ok((
                    auth::add_mentor(c, "Ada", "correct horse")?,
                    auth::add_kid(c, "Robin", "ROBN-2345")?,
                ))
            })
            .unwrap();
        let (mentor, kid) = app
            .db
            .tx(|c| {
                Ok((
                    auth::start_session(c, auth::Who::Mentor(m))?,
                    auth::start_session(c, auth::Who::Kid(k))?,
                ))
            })
            .unwrap();
        Club {
            http: router(app.clone(), None),
            app,
            mentor,
            kid,
            kid_id: k,
        }
    }

    pub async fn call(&self, token: &str, method: &str, path: &str, body: Value) -> (u16, Value) {
        let mut r = Request::builder()
            .method(method)
            .uri(format!("/api{path}"))
            .header("authorization", format!("Bearer {token}"))
            .header("content-type", "application/json")
            .body(if body.is_null() {
                Body::empty()
            } else {
                Body::from(body.to_string())
            })
            .unwrap();
        r.extensions_mut()
            .insert(ConnectInfo(SocketAddr::from(([10, 0, 0, 1], 1))));
        let res = self.http.clone().oneshot(r).await.unwrap();
        let code = res.status().as_u16();
        let bytes = res.into_body().collect().await.unwrap().to_bytes();
        let v = serde_json::from_slice(&bytes)
            .unwrap_or_else(|_| json!(String::from_utf8_lossy(&bytes)));
        (code, v)
    }

    /// A kid request that must work.
    pub async fn k(&self, path: &str, body: Value) -> Value {
        let (code, v) = self
            .call(&self.kid, "POST", &format!("/kid{path}"), body)
            .await;
        assert_eq!(code, 200, "{path}: {v}");
        v
    }
    pub async fn act(&self, body: Value) -> Value {
        self.k("/action", body).await
    }
    pub async fn say(&self, text: &str) -> Value {
        self.k("/message", json!({ "text": text })).await
    }
    pub async fn next(&self, from: &str) -> Value {
        self.k("/advance", json!({ "from": from })).await
    }
    pub async fn m(&self, path: &str, body: Value) -> Value {
        let (code, v) = self
            .call(
                &self.mentor,
                "POST",
                &format!("/mentor/kids/{}{path}", self.kid_id),
                body,
            )
            .await;
        assert_eq!(code, 200, "{path}: {v}");
        v
    }
    pub async fn seen_by_mentor(&self) -> Value {
        let (code, v) = self
            .call(
                &self.mentor,
                "GET",
                &format!("/mentor/kids/{}", self.kid_id),
                Value::Null,
            )
            .await;
        assert_eq!(code, 200, "{v}");
        v
    }

    /// Walks the kid honestly to the start of a stage.
    pub async fn reach(&self, stage: &str) {
        self.k("/project", json!({})).await;
        if stage == "choose" {
            return;
        }
        self.act(json!({"type": "set_question", "text": "How do sharks find their food?"}))
            .await;
        self.act(json!({"type": "submit_question"})).await;
        self.m("/decide", json!({"what": "question", "ok": true}))
            .await;
        self.next("choose").await;
        if stage == "predict" {
            return;
        }
        for t in [
            "sharks have many teeth",
            "they live in oceans",
            "some are really big",
        ] {
            self.act(json!({"type": "add_know", "text": t, "confidence": 4}))
                .await;
        }
        for t in ["they smell blood far away", "maybe their eyes glow"] {
            self.act(json!({"type": "add_guess", "text": t, "confidence": 2}))
                .await;
        }
        self.next("predict").await;
        if stage == "plan" {
            return;
        }
        for m in [
            "Read both and take notes",
            "Read both, take notes, then compare what they say",
        ] {
            self.act(json!({"type": "save_plan", "sources": ["Library book", "Aquarium guide"], "method": m})).await;
        }
        self.act(json!({"type": "submit_plan"})).await;
        self.m("/decide", json!({"what": "plan", "ok": true})).await;
        self.next("plan").await;
        if stage == "investigate" {
            return;
        }
        let v = self.say("Where should I start looking").await;
        let id = v["project"]["messages"].as_array().unwrap().last().unwrap()["id"].clone();
        self.act(
            json!({"type": "check_claim", "message_id": id, "claim": "Testing beats rereading",
            "checked_in": "A science site", "verdict": "true"}),
        )
        .await;
        for t in NOTES {
            self.act(json!({"type": "add_note", "text": t, "source": "Library book", "gap": null}))
                .await;
        }
        self.next("investigate").await;
        if stage == "recall" {
            return;
        }
        self.k("/quiz/start", json!({"predicted": 60})).await;
        self.k("/quiz/submit", json!({ "answers": NOTES })).await;
        self.next("recall").await;
        if stage == "teach" {
            return;
        }
        self.say(
            &"Sharks use smell and tiny electric senses to track down prey in dark water. "
                .repeat(4),
        )
        .await;
        for t in [
            "Prey means the animal that is being hunted by another",
            "It happens because muscles make little bits of electricity",
            "For example a flatfish hiding under sand still gets found",
        ] {
            self.say(t).await;
        }
        self.next("teach").await;
        if stage == "prove" {
            return;
        }
        self.m(
            "/score",
            json!({"accuracy": 3, "depth": 3, "answering": 3, "knows_limits": 3}),
        )
        .await;
        self.next("prove").await;
    }
}

pub const NOTES: [&str; 5] = [
    "Great whites can smell tiny amounts of blood in water",
    "Shark teeth fall out and grow back all their life",
    "Some sharks lay eggs while others have live babies",
    "Hammerhead eyes sit far apart so they see wide",
    "Whale sharks eat plankton even though they are huge",
];
