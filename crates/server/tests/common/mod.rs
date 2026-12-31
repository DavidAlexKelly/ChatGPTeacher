#![allow(dead_code)]
use async_trait::async_trait;
use axum::{Router, body::Body, extract::ConnectInfo, http::Request};
use club_core::{
    course::Lesson,
    level::Edits,
    maker::{Help, Kit},
    tools::Toolkit,
};
use club_server::{
    App,
    ai::{
        AiError, AiResult, BlocksJob, BuildJob, Glance, HelpJob, KitJob, LevelJob, Meter, Model,
        PartJob, TeachJob, Tweak, Used, Verdict, demo::Demo, skills::Skills,
    },
    auth,
    db::Db,
    router,
};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use std::{
    net::SocketAddr,
    sync::{Arc, Mutex},
    time::Duration,
};
use tower::ServiceExt;

/// The scripted model with parts that can be made to misbehave, even halfway.
#[derive(Default)]
pub struct Fake(pub Mutex<Mood>);

#[derive(Default)]
pub struct Mood {
    pub teacher_down: bool,
    pub checker_down: bool,
    pub screen_down: bool,
    pub concern: bool,
    /// How many replies the checker turns down.
    pub reject: usize,
    pub bad_build_check: usize,
    pub slow_ms: u64,
    pub slow_build_ms: u64,
    /// Lessons to send instead of the script, first one first.
    pub lessons: Vec<Lesson>,
    /// Builder replies to send instead of the script.
    pub files: Vec<String>,
    pub jobs: Vec<TeachJob>,
    pub rejections: Vec<String>,
    pub builds: Vec<BuildJob>,
    /// Ready-made systems to choose, and what they were chosen for. None fails.
    pub picks: Option<Vec<String>>,
    pub picked_for: Vec<BuildJob>,
    /// The same for Maker: answers to send, and what was asked.
    pub kits: Vec<Kit>,
    pub replies: Vec<Help>,
    pub parts: Vec<PartJob>,
    pub helps: Vec<HelpJob>,
    /// Everything asked for, and answers to give instead of the demo's.
    pub features: Vec<BlocksJob>,
    pub toolkits: Vec<Toolkit>,
    pub laid: Vec<LevelJob>,
    pub plans: Vec<Edits>,
    /// What the small model makes of them first. None left finds nothing.
    pub glances: Vec<Glance>,
    pub glanced_at: Vec<LevelJob>,
    pub tweaks: Vec<Tweak>,
}

const DEMO: Demo = Demo { slow: false };

impl Fake {
    pub fn set(&self, f: impl FnOnce(&mut Mood)) {
        f(&mut self.0.lock().unwrap());
    }
    pub fn get<T>(&self, f: impl FnOnce(&Mood) -> T) -> T {
        f(&self.0.lock().unwrap())
    }
}

fn down<T>() -> AiResult<T> {
    Err(AiError("down".into()))
}
fn verdict(ok: bool) -> AiResult<Verdict> {
    Ok(Verdict {
        ok,
        reason: if ok { "" } else { "the checker said no" }.into(),
    })
}

#[async_trait]
impl Model for Fake {
    async fn teach(
        &self,
        job: &TeachJob,
        rejected: Option<(&Lesson, &str)>,
        m: &Meter,
    ) -> AiResult<Lesson> {
        let slow = {
            let mut s = self.0.lock().unwrap();
            s.jobs.push(job.clone());
            s.rejections.extend(rejected.map(|r| r.1.to_string()));
            s.slow_ms
        };
        tokio::time::sleep(Duration::from_millis(slow)).await;
        m.add(Used {
            model: "big".into(),
            input: 100,
            cached: 60,
            output: 10,
        });
        let next = {
            let mut s = self.0.lock().unwrap();
            if s.teacher_down {
                return down();
            }
            (!s.lessons.is_empty()).then(|| s.lessons.remove(0))
        };
        match next {
            Some(l) => Ok(l),
            None => DEMO.teach(job, rejected, m).await,
        }
    }
    async fn check(&self, _: &TeachJob, _: &Lesson, _: &Meter) -> AiResult<Verdict> {
        let mut s = self.0.lock().unwrap();
        if s.checker_down {
            return down();
        }
        let ok = s.reject == 0;
        s.reject = s.reject.saturating_sub(1);
        verdict(ok)
    }
    async fn concern(&self, _: &str, _: &Meter) -> AiResult<Option<String>> {
        let s = self.0.lock().unwrap();
        if s.screen_down {
            return down();
        }
        Ok(s.concern.then(|| "sounds unsafe".into()))
    }
    async fn pick_kits(&self, job: &BuildJob, _: &Meter) -> AiResult<Vec<String>> {
        let mut s = self.0.lock().unwrap();
        s.picked_for.push(job.clone());
        match s.picks.clone() {
            Some(p) => Ok(p),
            None => down(),
        }
    }
    async fn build(
        &self,
        job: &BuildJob,
        on_text: &(dyn Fn(&str) + Send + Sync),
        m: &Meter,
    ) -> AiResult<String> {
        let slow = {
            let mut s = self.0.lock().unwrap();
            s.builds.push(job.clone());
            s.slow_build_ms
        };
        tokio::time::sleep(Duration::from_millis(slow)).await;
        let next = {
            let mut s = self.0.lock().unwrap();
            (!s.files.is_empty()).then(|| s.files.remove(0))
        };
        match next {
            Some(t) => Ok(t),
            None => DEMO.build(job, on_text, m).await,
        }
    }
    async fn check_build(&self, _: &BuildJob, _: &str, _: &Meter) -> AiResult<Verdict> {
        let mut s = self.0.lock().unwrap();
        let ok = s.bad_build_check == 0;
        s.bad_build_check = s.bad_build_check.saturating_sub(1);
        verdict(ok)
    }
    async fn kit(&self, job: &KitJob, why: Option<&str>, m: &Meter) -> AiResult<Kit> {
        let next = {
            let mut s = self.0.lock().unwrap();
            s.rejections.extend(why.map(str::to_string));
            if s.teacher_down {
                return down();
            }
            (!s.kits.is_empty()).then(|| s.kits.remove(0))
        };
        match next {
            Some(k) => Ok(k),
            None => DEMO.kit(job, why, m).await,
        }
    }
    async fn part(&self, job: &PartJob, m: &Meter) -> AiResult<String> {
        let next = {
            let mut s = self.0.lock().unwrap();
            s.parts.push(job.clone());
            (!s.files.is_empty()).then(|| s.files.remove(0))
        };
        match next {
            Some(t) => Ok(t),
            None => DEMO.part(job, m).await,
        }
    }
    async fn glance(&self, job: &LevelJob, _: &Meter) -> AiResult<Glance> {
        let mut s = self.0.lock().unwrap();
        s.glanced_at.push(job.clone());
        match s.glances.is_empty() {
            true => down(),
            false => Ok(s.glances.remove(0)),
        }
    }
    async fn tweak(&self, _: &PartJob, _: &Meter) -> AiResult<Option<Tweak>> {
        let mut s = self.0.lock().unwrap();
        Ok((!s.tweaks.is_empty()).then(|| s.tweaks.remove(0)))
    }
    async fn level(&self, job: &LevelJob, why: Option<&str>, m: &Meter) -> AiResult<Edits> {
        let next = {
            let mut s = self.0.lock().unwrap();
            s.laid.push(job.clone());
            s.rejections.extend(why.map(str::to_string));
            if s.teacher_down {
                return down();
            }
            (!s.plans.is_empty()).then(|| s.plans.remove(0))
        };
        match next {
            Some(p) => Ok(p),
            None => DEMO.level(job, why, m).await,
        }
    }
    async fn blocks(&self, job: &BlocksJob, why: Option<&str>, m: &Meter) -> AiResult<Toolkit> {
        let next = {
            let mut s = self.0.lock().unwrap();
            s.features.push(job.clone());
            s.rejections.extend(why.map(str::to_string));
            if s.teacher_down {
                return down();
            }
            (!s.toolkits.is_empty()).then(|| s.toolkits.remove(0))
        };
        match next {
            Some(w) => Ok(w),
            None => DEMO.blocks(job, why, m).await,
        }
    }
    async fn help(&self, job: &HelpJob, why: Option<&str>, m: &Meter) -> AiResult<Help> {
        let next = {
            let mut s = self.0.lock().unwrap();
            s.helps.push(job.clone());
            s.rejections.extend(why.map(str::to_string));
            if s.teacher_down {
                return down();
            }
            (!s.replies.is_empty()).then(|| s.replies.remove(0))
        };
        match next {
            Some(h) => Ok(h),
            None => DEMO.help(job, why, m).await,
        }
    }
    async fn check_maker(&self, _: &str, _: u8, _: &str, _: &Meter) -> AiResult<Verdict> {
        let mut s = self.0.lock().unwrap();
        if s.checker_down {
            return down();
        }
        let ok = s.reject == 0;
        s.reject = s.reject.saturating_sub(1);
        verdict(ok)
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
            http: router(app.clone(), None, None),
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
    pub async fn state(&self) -> Value {
        let (code, v) = self.call(&self.kid, "GET", "/kid/state", Value::Null).await;
        assert_eq!(code, 200, "{v}");
        v
    }
    /// Waits until the child's state looks right.
    pub async fn until(&self, what: &str, f: impl Fn(&Value) -> bool) -> Value {
        for _ in 0..400 {
            let v = self.state().await;
            if f(&v["course"]) {
                return v;
            }
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
        panic!("never happened: {what}\n{:#}", self.state().await);
    }
    /// Waits for the teacher and gives the newest thing they said.
    pub async fn reply(&self) -> Value {
        let v = self
            .until("a reply", |c| {
                c["thinking"] == false && c["turns"][0].is_object()
            })
            .await;
        v["course"]["turns"]
            .as_array()
            .unwrap()
            .last()
            .unwrap()
            .clone()
    }
    pub async fn start(&self) -> Value {
        self.k(
            "/course",
            json!({"idea": "a knight and wizard game", "age": 11, "experience": "none"}),
        )
        .await;
        self.reply().await
    }
    pub async fn say(&self, text: &str) -> Value {
        self.k("/say", json!({ "text": text })).await;
        self.reply().await
    }
    /// Answers the open question by its options' words, in order.
    pub async fn answer(&self, turn: &Value, words: &[&str]) -> Value {
        let q = turn["blocks"].as_array().unwrap().last().unwrap();
        let shown = q["options"].as_array().unwrap();
        let picks: Vec<usize> = words
            .iter()
            .map(|w| {
                shown
                    .iter()
                    .position(|o| o.as_str().unwrap().contains(w))
                    .unwrap()
            })
            .collect();
        self.k("/answer", json!({"turn": turn["id"], "picks": picks}))
            .await;
        self.reply().await
    }
    /// What the builder was asked for, apart from anything begun early.
    pub fn asked_for(&self, f: &Fake) -> Vec<BuildJob> {
        f.get(|m| {
            m.builds
                .iter()
                .filter(|b| b.kind != "early")
                .cloned()
                .collect()
        })
    }
    /// Plays the part of the child's app: says the waiting build works.
    pub async fn passes(&self) -> Value {
        let v = self
            .until("a build to test", |c| c["making"]["status"] == "checking")
            .await;
        let id = v["course"]["making"]["id"].as_i64().unwrap();
        self.k(&format!("/checked/{id}"), json!({"errors": []}))
            .await;
        self.reply().await
    }
    /// Both questions about the first idea. Gives the decision that follows.
    pub async fn first_idea(&self, q: &Value) -> Value {
        let q = self.answer(q, &["It checks"]).await;
        self.answer(&q, &["else"]).await
    }
    /// From the form to the first working piece. Gives the reply after it.
    pub async fn first_piece(&self) -> Value {
        let q = self.start().await;
        let q = self.first_idea(&q).await;
        self.answer(&q, &["Fireballs"]).await;
        self.passes().await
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
}
