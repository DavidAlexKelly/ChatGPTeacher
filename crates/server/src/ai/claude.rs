use super::{skills::Skills, *};
use anthropic::{
    CallError, Client,
    types::{
        beta::messages::{
            self as beta, BetaCacheControl, BetaCacheControlEphemeral,
            BetaCacheControlEphemeralTtl, BetaContentBlockParam, BetaFallbacksParam,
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
/// A whole level, plus thinking.
const MAX_LEVEL_TOKENS: i64 = 20_000;
/// One part of a Maker game, plus thinking.
const MAX_PART_TOKENS: i64 = 48_000;

pub struct Claude {
    client: Client,
    skills: Skills,
    kits: bool,
}

#[derive(Deserialize, JsonSchema)]
struct CheckOut {
    ok: bool,
    /// Empty when ok.
    reason: String,
}
#[derive(Deserialize, JsonSchema)]
struct PickOut {
    /// Names from the list. Empty when none is needed.
    kits: Vec<String>,
}
#[derive(Deserialize, JsonSchema)]
struct GlanceOut {
    /// Kinds from the library, and names of whole families. The most fitting first.
    kinds: Vec<String>,
    /// What they asked for that the library hasn't got, a few words each.
    missing: Vec<String>,
    /// Whether `changes` is all of what they asked for, and you're sure of it.
    done: bool,
    /// Only used when `done` is true. Otherwise leave everything in it empty.
    changes: Edits,
}
#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
enum Now {
    Same,
    Yes,
    No,
}
impl Now {
    fn changed(&self) -> Option<bool> {
        match self {
            Now::Same => None,
            Now::Yes => Some(true),
            Now::No => Some(false),
        }
    }
}
#[derive(Deserialize, JsonSchema)]
struct Dye {
    /// One of the names in `colours`.
    name: String,
    /// Such as #3a86ff.
    colour: String,
}
#[derive(Deserialize, JsonSchema)]
struct TweakOut {
    /// Whether this is all of what they asked for, and you're sure of it.
    done: bool,
    /// What it looks like now, in a few words. "" when it's still right.
    summary: String,
    /// Only the ones that change.
    colours: Vec<Dye>,
    solid: Now,
    falls: Now,
    new_touch: bool,
    /// All of its boxes, when `new_touch` is true. None means all of its size.
    touch: Vec<Touch>,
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
        Claude {
            client,
            skills,
            kits: true,
        }
    }

    /// Builds everything from nothing, to compare what it costs.
    pub fn without_kits(mut self) -> Self {
        self.kits = false;
        self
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
        system: impl Into<beta::MessageCreateSystem>,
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

    /// One structured answer from the large model.
    async fn big_json<T>(
        &self,
        system: impl Into<beta::MessageCreateSystem>,
        input: String,
        max_tokens: i64,
        m: &Meter,
    ) -> AiResult<T>
    where
        T: DeserializeOwned + JsonSchema + Send + 'static,
    {
        let messages = vec![BetaMessageParam::user(input)];
        let reply = self
            .client
            .beta()
            .messages()
            .parse::<T>(self.big(system, messages, max_tokens))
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

    /// A long answer, bit by bit so it can't time out.
    async fn long_text(
        &self,
        system: Vec<BetaTextBlockParam>,
        input: String,
        max_tokens: i64,
        on_text: &(dyn Fn(&str) + Send + Sync),
        m: &Meter,
    ) -> AiResult<String> {
        let params = self.big(system, vec![BetaMessageParam::user(input)], max_tokens);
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

    async fn small_json<T>(
        &self,
        system: impl Into<ga::MessageCreateSystem>,
        input: String,
        m: &Meter,
    ) -> AiResult<T>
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

/// Instructions that are the same for everyone, kept ready for an hour. A club
/// has gaps of more than the usual five minutes between one piece and the next.
fn kept(text: String) -> BetaTextBlockParam {
    BetaTextBlockParam::new(text).cache_control(BetaCacheControl::from(
        BetaCacheControlEphemeral::new().ttl(BetaCacheControlEphemeralTtl::OneHour),
    ))
}

/// The same, for the small model.
fn kept_small(text: String) -> ga::TextBlockParam {
    ga::TextBlockParam::new(text).cache_control(ga::CacheControl::from(
        ga::CacheControlEphemeral::new().ttl(ga::CacheControlEphemeralTtl::OneHour),
    ))
}

/// What the builder is given.
fn build_request(job: &BuildJob) -> String {
    let what = match job.kind.as_str() {
        "demo" => "a small demo for a lesson",
        "early" => "an early version of the next piece",
        "reward" if job.begun => "the finishing touches to the next piece",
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
    if !job.core.is_empty() {
        s.push_str(&format!(
            "\n<core_lines_so_far>\n{}\n</core_lines_so_far>",
            job.core
        ));
    }
    if !job.keep.is_empty() {
        s.push_str("\n<changes_to_keep>\n");
        for (before, now) in &job.keep {
            s.push_str(&format!("{} -> {}\n", esc(before), esc(now)));
        }
        s.push_str("</changes_to_keep>");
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

fn turned_down(reason: Option<&str>) -> String {
    reason.map_or_else(String::new, |r| {
        format!(
            "\n<turned_down>\nYour last answer was turned down, and nobody has seen it: {}\nWrite a new one that fixes this.\n</turned_down>",
            esc(r)
        )
    })
}

/// What the part maker is given.
fn part_request(job: &PartJob) -> String {
    let view = match job.view {
        View::ThreeD => "3d",
        View::Side => "side",
        View::Top => "top",
    };
    let mut s = format!(
        "<view>{view}</view>\n<age>{}</age>\n<game>{}</game>\n<other_parts>{}</other_parts>\n<part>\nName: {}\nLooks like: {}\nCan do: {}\n</part>",
        job.age,
        esc(&job.idea),
        esc(&job.others.join(", ")),
        esc(&job.name),
        esc(&job.looks),
        esc(&job.does)
    );
    if !job.current.is_empty() {
        s.push_str(&format!(
            "\n<the_part_now>\n{}\n</the_part_now>\n<change>{}: {}</change>\n<moves_in_use>{}</moves_in_use>",
            job.current,
            if job.look {
                "A new look. Change how it looks, its size or what counts as touching it, and keep every move"
            } else {
                "A new move. Add this, and keep everything else as it is"
            },
            esc(&job.change),
            job.used.join(", ")
        ));
    }
    if !job.errors.is_empty() {
        if !job.failed.is_empty() {
            s.push_str(&format!(
                "\n<your_last_try>\n{}\n</your_last_try>",
                job.failed
            ));
        }
        s.push_str("\n<problems>\nYour last try didn't work. Fix these:\n");
        for e in &job.errors {
            s.push_str(&format!("- {}\n", esc(e)));
        }
        s.push_str("</problems>");
    }
    // Must be the same as what they're really made to.
    s.push_str(&format!(
        "\n<edits_are_made_to>{}</edits_are_made_to>",
        if job.edits().is_empty() {
            "nothing yet, so send the whole part"
        } else if job.edits() == job.current {
            "the_part_now"
        } else {
            "your_last_try"
        }
    ));
    s
}

/// What the block maker is given.
fn blocks_request(job: &BlocksJob) -> String {
    let view = match job.view {
        View::ThreeD => "3d",
        View::Side => "side",
        View::Top => "top",
    };
    let mut s = format!(
        "<view>{view}</view>\n<age>{}</age>\n<game_idea>{}</game_idea>\n<things>\n",
        job.age,
        esc(&job.idea)
    );
    for (name, about) in &job.parts {
        s.push_str(&format!("{}: ", esc(name)));
        match about {
            None => s.push_str("still being made\n"),
            Some(a) => s.push_str(&format!(
                "{} Size {} × {} × {} (wide, long, tall).{}{}{}\n",
                esc(&a.summary),
                a.size.wide,
                a.size.long,
                a.size.tall,
                if a.solid { " Solid." } else { "" },
                if a.falls { " Falls." } else { "" },
                if a.ground { " A floor." } else { "" },
            )),
        }
    }
    s.push_str("</things>\n<blocks_they_have>\n");
    for (id, says) in &job.have {
        s.push_str(&format!("{id}: {}\n", esc(says)));
    }
    s.push_str(&format!(
        "</blocks_they_have>\n<remembered_already>\n{}\n</remembered_already>\n<joined_so_far>\n{}</joined_so_far>\n",
        esc(&job.memory.join("\n")),
        esc(&job.game)
    ));
    s.push_str(&match &job.wanted {
        Wanted::Start => "<wanted>start</wanted>".to_string(),
        Wanted::Feature(t) => format!(
            "<wanted>feature</wanted>\n<described>{}</described>",
            esc(t)
        ),
        Wanted::Mend(t, error) => format!(
            "<wanted>mend</wanted>\n<block>{}</block>\n<went_wrong>{}</went_wrong>",
            esc(&serde_json::to_string(t).unwrap_or_default()),
            esc(error)
        ),
    });
    if let Some((kit, errors)) = &job.failed {
        s.push_str(&format!(
            "\n<your_last_try>{}</your_last_try>\n<problems>\n",
            esc(&serde_json::to_string(kit).unwrap_or_default())
        ));
        for (id, e) in errors {
            s.push_str(&format!("{id}: {}\n", esc(e)));
        }
        s.push_str("</problems>");
    }
    s
}

/// What the level maker is given.
fn level_request(job: &LevelJob) -> String {
    let view = match job.view {
        View::ThreeD => "3d",
        View::Side => "side",
        View::Top => "top",
    };
    let mut s = format!(
        "<view>{view}</view>\n<age>{}</age>\n<game_idea>{}</game_idea>\n<their_things>\n",
        job.age,
        esc(&job.idea)
    );
    for (name, a) in &job.things {
        s.push_str(&format!(
            "{}: {} Size {} × {} × {} (wide, long, tall).{}{}{}\n",
            esc(name),
            esc(&a.summary),
            a.size.wide,
            a.size.long,
            a.size.tall,
            if a.solid { " Solid." } else { "" },
            if a.falls { " Falls." } else { "" },
            if a.ground { " A floor." } else { "" },
        ));
    }
    let place = |name: &str, x: f64, y: f64, height: f64, direction: f64| {
        format!(
            "{}: x {x}, y {y}, height {height}, direction {direction}\n",
            esc(name)
        )
    };
    s.push_str("</their_things>\n<things_now>\n");
    for (name, p) in &job.places {
        s.push_str(&place(name, p.x, p.y, p.height, p.direction));
    }
    let now = job.level.as_ref().map_or_else(
        || "flat ground, with nothing on it".into(),
        |l| format!("\n{}", esc(&l.numbered())),
    );
    s.push_str(&format!(
        "</things_now>\n<level_now>{now}</level_now>\n<their_blocks>\n{}</their_blocks>\n<child_wants>{}</child_wants>",
        esc(&job.game),
        esc(&job.wanted)
    ));
    if let Some(p) = job.picks.as_ref().filter(|p| !p.missing.is_empty()) {
        s.push_str(&format!(
            "\n<maybe_not_in_library>{}</maybe_not_in_library>",
            esc(&p.missing.join(", "))
        ));
    }
    if let Some(t) = &job.tried {
        s.push_str(&format!(
            "\n<your_last_try>\nsay: {}\n{}Their things:\n",
            esc(&t.say),
            esc(&t.level.numbered())
        ));
        for a in &t.things {
            s.push_str(&place(&a.name, a.x, a.y, a.height, a.direction));
        }
        s.push_str(&format!(
            "Left out: {}\n</your_last_try>",
            esc(&t.left_out.join(", "))
        ));
    }
    s
}

/// What the helper is given.
fn help_request(job: &HelpJob) -> String {
    let mut s = format!(
        "<age>{}</age>\n<coding_before>{}</coding_before>\n<game_idea>{}</game_idea>\n<parts>\n",
        job.age,
        job.experience,
        esc(&job.idea)
    );
    for (name, blocks) in &job.parts {
        let blocks = if blocks.is_empty() {
            "no moves of its own".into()
        } else {
            blocks.join("; ")
        };
        s.push_str(&format!("{}: {}\n", esc(name), esc(&blocks)));
    }
    s.push_str(&format!(
        "</parts>\n<blocks_they_can_use>\n{}\n</blocks_they_can_use>\n<their_blocks>\n{}</their_blocks>\n<level>{}</level>\n<last_time_they_played>\n{}</last_time_they_played>\n<conversation>\n",
        esc(&job.blocks.join("\n")),
        esc(&job.game),
        esc(&job.level),
        esc(&job.seen)
    ));
    for (child, text) in &job.talk {
        let who = if *child { "child" } else { "you" };
        s.push_str(&format!("<{who}>{}</{who}>\n", esc(text)));
    }
    s.push_str(&format!(
        "</conversation>\n<asked_since_last_change>{}</asked_since_last_change>",
        job.asked
    ));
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
            .parse::<Lesson>(self.big(vec![kept(system)], messages, MAX_TOKENS))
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

    async fn pick_kits(&self, job: &BuildJob, m: &Meter) -> AiResult<Vec<String>> {
        let library = self.skills.library();
        let system = format!(
            "{}\n\n<all_kits>\n{}\n</all_kits>",
            self.skills.text("kit-picker"),
            library.list()
        );
        let input = format!(
            "<used_already>{}</used_already>\n<piece>{}</piece>",
            crate::library::used_in(&job.html).join(", "),
            esc(&job.instructions)
        );
        let out: PickOut = self.small_json(system, input, m).await?;
        Ok(library.known(out.kits))
    }

    async fn build(
        &self,
        job: &BuildJob,
        on_text: &(dyn Fn(&str) + Send + Sync),
        m: &Meter,
    ) -> AiResult<String> {
        let library = self.skills.library();
        let mut system = if self.kits {
            vec![kept(format!(
                "{}\n\n{}\n\n<all_kits>\n{}\n</all_kits>",
                self.skills.text("builder"),
                library.about(),
                library.list()
            ))]
        } else {
            vec![kept(format!(
                "{}\n\nThere are no kits today. Write everything yourself.",
                self.skills.text("builder")
            ))]
        };
        let guides = library.guides(&job.kits);
        if !guides.is_empty() {
            // Read again only by another try, soon after.
            system.push(
                BetaTextBlockParam::new(format!("<kit_guides>\n{guides}\n</kit_guides>"))
                    .cache_control(BetaCacheControl::ephemeral()),
            );
        }
        self.long_text(system, build_request(job), MAX_BUILD_TOKENS, on_text, m)
            .await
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

    async fn kit(&self, job: &KitJob, rejected: Option<&str>, m: &Meter) -> AiResult<Kit> {
        let input = format!(
            "<age>{}</age>\n<coding_before>{}</coding_before>\n<child_wants>{}</child_wants>{}",
            job.age,
            job.experience,
            esc(&job.idea),
            turned_down(rejected)
        );
        self.big_json(self.skills.text("kit"), input, MAX_TOKENS, m)
            .await
    }

    async fn part(&self, job: &PartJob, m: &Meter) -> AiResult<String> {
        let mut system = self.skills.text("parts").to_string();
        for p in crate::kits::examples(job.view) {
            system.push_str(&format!("\n\n<example>\n{}\n</example>", p.trim()));
        }
        self.long_text(
            vec![kept(system)],
            part_request(job),
            MAX_PART_TOKENS,
            &|_| {},
            m,
        )
        .await
    }

    async fn glance(&self, job: &LevelJob, m: &Meter) -> AiResult<Glance> {
        let system = vec![kept_small(format!(
            "{}\n\n<level_guide>\n{}\n</level_guide>\n\n<library>{}</library>",
            self.skills.text("level-picker"),
            self.skills.text("levels"),
            club_core::level::library()
        ))];
        let out: GlanceOut = self.small_json(system, level_request(job), m).await?;
        Ok(Glance {
            picks: Picks {
                kinds: out.kinds,
                missing: out.missing,
            },
            edits: out.done.then_some(out.changes),
        })
    }

    async fn tweak(&self, job: &PartJob, m: &Meter) -> AiResult<Option<Tweak>> {
        let input = format!(
            "<name>{}</name>\n<the_part_now>\n{}\n</the_part_now>\n<child_wants>{}</child_wants>",
            esc(&job.name),
            job.current,
            esc(&job.change)
        );
        let out: TweakOut = self
            .small_json(self.skills.text("tweaks"), input, m)
            .await?;
        Ok(out.done.then(|| Tweak {
            summary: out.summary,
            colours: out
                .colours
                .into_iter()
                .map(|d| (d.name, d.colour))
                .collect(),
            solid: out.solid.changed(),
            falls: out.falls.changed(),
            touch: out.new_touch.then_some(out.touch),
        }))
    }

    async fn level(&self, job: &LevelJob, rejected: Option<&str>, m: &Meter) -> AiResult<Edits> {
        let guide = kept(self.skills.text("levels").to_string());
        let picked = job
            .picks
            .as_ref()
            .and_then(|p| club_core::level::picked(&p.kinds, job.level.as_ref()));
        // The whole library is the same for everyone. What's picked never is.
        let library = match picked {
            Some(some) => BetaTextBlockParam::new(format!("<library>{some}</library>")),
            None => kept(format!(
                "<library>{}</library>",
                club_core::level::library()
            )),
        };
        let system = vec![guide, library];
        let input = level_request(job) + &turned_down(rejected);
        self.big_json(system, input, MAX_LEVEL_TOKENS, m).await
    }

    async fn blocks(
        &self,
        job: &BlocksJob,
        rejected: Option<&str>,
        m: &Meter,
    ) -> AiResult<Toolkit> {
        let made = serde_json::to_string(crate::kits::tools()).map_err(failed)?;
        let system = format!(
            "{}\n\n<examples>\n{made}\n</examples>",
            self.skills.text("blocks")
        );
        let input = blocks_request(job) + &turned_down(rejected);
        self.big_json(vec![kept(system)], input, MAX_TOKENS, m)
            .await
    }

    async fn help(&self, job: &HelpJob, rejected: Option<&str>, m: &Meter) -> AiResult<Help> {
        let input = help_request(job) + &turned_down(rejected);
        self.big_json(self.skills.text("helper"), input, MAX_TOKENS, m)
            .await
    }

    async fn check_maker(&self, what: &str, age: u8, made: &str, m: &Meter) -> AiResult<Verdict> {
        let input = format!(
            "<what>{what}</what>\n<age>{age}</age>\n<made>\n{}\n</made>",
            esc(made)
        );
        let out: CheckOut = self
            .small_json(self.skills.text("maker-checker"), input, m)
            .await?;
        Ok(Verdict {
            ok: out.ok,
            reason: out.reason,
        })
    }
}
