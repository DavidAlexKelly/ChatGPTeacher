use super::{skills::Skills, *};
use anthropic::{
    CallError, Client,
    types::{
        beta::messages::{
            self as beta, BetaCacheControl, BetaContentBlockParam, BetaFallbacksParam,
            BetaMessageParam, BetaTextBlockParam, BetaUsage,
        },
        messages::{self as ga, MessageParam},
    },
};
use schemars::JsonSchema;
use serde::{Deserialize, de::DeserializeOwned};

/// Teaching and building.
pub const MAIN_MODEL: &str = "claude-opus-5-6";
/// Yes/no checks.
pub const CHECK_MODEL: &str = "claude-haiku-5-5";
const FALLBACK_BETA: &str = "server-side-fallback-2026-07-01";
const MAX_TOKENS: i64 = 16_000;
/// A whole project file, plus thinking. Needs streaming.
const MAX_BUILD_TOKENS: i64 = 128_000;

pub struct Claude {
    client: Client,
    skills: Skills,
}

#[derive(Deserialize, JsonSchema)]
struct CheckOut {
    ok: bool,
    /// Empty when ok.
    reason: String,
}
#[derive(Deserialize, JsonSchema)]
struct ConcernOut {
    concern: bool,
    /// Empty when there is no concern.
    reason: String,
}

fn failed(e: impl std::fmt::Display) -> AiError {
    AiError(e.to_string())
}

fn used(model: &str, u: &BetaUsage) -> Used {
    let cached = u.cache_read_input_tokens.unwrap_or(0);
    Used {
        model: model.into(),
        input: u.input_tokens + u.cache_creation_input_tokens.unwrap_or(0) + cached,
        cached,
        output: u.output_tokens,
    }
}

impl Claude {
    pub fn new(client: Client, skills: Skills) -> Self {
        Claude { client, skills }
    }

    /// Asks the API whether these credentials can use both models. It's free
    /// and sends nothing about the club. `Err` means lessons could never work;
    /// `Ok(Some(..))` is a problem that may pass, such as no internet.
    pub async fn ready(&self) -> Result<Option<String>, String> {
        for model in [MAIN_MODEL, CHECK_MODEL] {
            match self.client.models().retrieve(model).await {
                Ok(_) => {}
                Err(e @ CallError::Request(_)) => return Err(e.to_string()),
                Err(CallError::Api(e)) if matches!(e.status().as_u16(), 401 | 403 | 404) => {
                    return Err(format!("{model}: {e}"));
                }
                Err(e) => return Ok(Some(e.to_string())),
            }
        }
        Ok(None)
    }

    fn big(
        &self,
        system: String,
        messages: Vec<BetaMessageParam>,
        max_tokens: i64,
    ) -> beta::MessageCreateParams {
        beta::MessageCreateParams::new(MAIN_MODEL, messages, max_tokens)
            .system(system)
            .output_config(beta::BetaOutputConfig::new().effort(beta::BetaEffortLevel::Medium))
            // If a safety classifier declines, another model answers instead.
            .add_beta(FALLBACK_BETA)
            .fallbacks(BetaFallbacksParam::Default)
    }

    async fn small_json<T>(&self, system: &str, input: String, m: &Meter) -> AiResult<T>
    where
        T: DeserializeOwned + JsonSchema + Send + 'static,
    {
        let params =
            ga::MessageCreateParams::new(CHECK_MODEL, [MessageParam::user(input)], MAX_TOKENS)
                .system(system)
                .output_config(ga::OutputConfig::new().effort(ga::EffortLevel::Low));
        let reply = self
            .client
            .messages()
            .parse::<T>(params)
            .await
            .map_err(failed)?;
        let u = &reply.message.usage;
        let cached = u.cache_read_input_tokens.unwrap_or(0);
        m.add(Used {
            model: CHECK_MODEL.into(),
            input: u.input_tokens + u.cache_creation_input_tokens.unwrap_or(0) + cached,
            cached,
            output: u.output_tokens,
        });
        if reply.message.stop_reason != Some(ga::StopReason::EndTurn) {
            return Err(AiError(format!(
                "stopped early: {:?}",
                reply.message.stop_reason
            )));
        }
        reply.parsed_output.map_err(failed)
    }
}

/// What the builder is given.
fn build_request(job: &BuildJob) -> String {
    let what = match job.kind.as_str() {
        "demo" => "a small demo for a lesson",
        "change" => "a change to the project",
        _ => "the next piece of the project",
    };
    let mut s = format!(
        "<job>{what}</job>\n<age>{}</age>\n<title>{}</title>\n<instructions>{}</instructions>",
        job.age,
        esc(&job.title),
        esc(&job.instructions)
    );
    if !job.html.is_empty() {
        s.push_str(&format!("\n<current_file>\n{}\n</current_file>", job.html));
    }
    if !job.errors.is_empty() {
        s.push_str("\n<problems>\nYour last try didn't work. Fix these:\n");
        for e in &job.errors {
            s.push_str(&format!("- {}\n", esc(e)));
        }
        s.push_str("</problems>");
    }
    s
}

#[async_trait]
impl Model for Claude {
    async fn teach(
        &self,
        job: &TeachJob,
        rejected: Option<(&Lesson, &str)>,
        m: &Meter,
    ) -> AiResult<Lesson> {
        let (last, earlier) = job
            .messages
            .split_last()
            .ok_or_else(|| AiError("nothing to reply to".into()))?;
        let mut messages: Vec<BetaMessageParam> = earlier
            .iter()
            .map(|(role, text)| match role {
                Role::Child => BetaMessageParam::user(text.as_str()),
                Role::Teacher => BetaMessageParam::assistant(text.as_str()),
            })
            .collect();
        let mut now = job.details.clone();
        if let Some((lesson, reason)) = rejected {
            now.push_str(&format!(
                "\n<turned_down>\nThe child has not seen this draft of yours: {}\nWhat's wrong with it: {}\nWrite a new reply that fixes this. Don't mention the draft.\n</turned_down>",
                esc(&serde_json::to_string(lesson).map_err(failed)?),
                esc(reason)
            ));
        }
        // Everything up to here is the same next time, so it can be cached.
        let blocks: Vec<BetaContentBlockParam> = vec![
            BetaTextBlockParam::new(last.1.as_str())
                .cache_control(BetaCacheControl::ephemeral())
                .into(),
            BetaTextBlockParam::new(now).into(),
        ];
        messages.push(BetaMessageParam::user(blocks));
        let system = format!(
            "{}\n\n{}\n\n{}",
            self.skills.text("teacher"),
            self.skills.text("questions"),
            self.skills.text("teacher-format")
        );
        let reply = self
            .client
            .beta()
            .messages()
            .parse::<Lesson>(self.big(system, messages, MAX_TOKENS))
            .await
            .map_err(failed)?;
        m.add(used(MAIN_MODEL, &reply.message.usage));
        if reply.message.stop_reason != Some(beta::BetaStopReason::EndTurn) {
            return Err(AiError(format!(
                "stopped early: {:?}",
                reply.message.stop_reason
            )));
        }
        reply.parsed_output.map_err(failed)
    }

    async fn check(&self, job: &TeachJob, lesson: &Lesson, m: &Meter) -> AiResult<Verdict> {
        let recent: String = job
            .messages
            .iter()
            .rev()
            .take(5)
            .rev()
            .map(|(r, t)| match r {
                Role::Child => format!("{t}\n"),
                Role::Teacher => format!("<teacher>{}</teacher>\n", esc(t)),
            })
            .collect();
        let input = format!(
            "<recent>\n{recent}</recent>\n{}\n<reply_to_check>{}</reply_to_check>",
            job.details,
            esc(&serde_json::to_string(lesson).map_err(failed)?)
        );
        let out: CheckOut = self
            .small_json(self.skills.text("checker"), input, m)
            .await?;
        Ok(Verdict {
            ok: out.ok,
            reason: out.reason,
        })
    }

    async fn concern(&self, text: &str, m: &Meter) -> AiResult<Option<String>> {
        let input = format!("<child_wrote>{}</child_wrote>", esc(text));
        let out: ConcernOut = self
            .small_json(self.skills.text("safety"), input, m)
            .await?;
        Ok(out.concern.then_some(out.reason))
    }

    async fn build(
        &self,
        job: &BuildJob,
        on_text: &(dyn Fn(&str) + Send + Sync),
        m: &Meter,
    ) -> AiResult<String> {
        let params = self.big(
            self.skills.text("builder").into(),
            vec![BetaMessageParam::user(build_request(job))],
            MAX_BUILD_TOKENS,
        );
        let mut stream = self
            .client
            .beta()
            .messages()
            .create_stream(params)
            .accumulate()
            .await
            .map_err(failed)?;
        while let Some(event) = stream.try_next().await.map_err(failed)? {
            if let Some(t) = event.text_delta() {
                on_text(t);
            }
        }
        let reply = stream.final_message().await.map_err(failed)?;
        m.add(used(MAIN_MODEL, &reply.usage));
        if reply.stop_reason != Some(beta::BetaStopReason::EndTurn) {
            return Err(AiError(format!("stopped early: {:?}", reply.stop_reason)));
        }
        Ok(reply.text())
    }

    async fn check_build(&self, job: &BuildJob, html: &str, m: &Meter) -> AiResult<Verdict> {
        let input = format!(
            "<age>{}</age>\n<instructions>{}</instructions>\n<file>\n{}\n</file>",
            job.age,
            esc(&job.instructions),
            esc(html)
        );
        let out: CheckOut = self
            .small_json(self.skills.text("build-checker"), input, m)
            .await?;
        Ok(Verdict {
            ok: out.ok,
            reason: out.reason,
        })
    }
}
