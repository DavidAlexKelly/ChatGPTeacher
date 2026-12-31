//! Scripted replies for trying the app without a key. Every child gets the
//! same knight and wizard game, whatever they ask for. It shows how the app
//! works, never how well the real AI teaches.

use super::*;
use crate::{
    db::Event,
    kits::{self, READY, Ready},
};
use club_core::course::{
    Block, BlockKind, Choice, CodeLine, Course, MemoryKind, NewMemory, PlanStep, QuestionType,
    RIGHT_NEEDED, StepState,
};
use club_core::maker::{Help, Kit, New, Order, View};
use std::time::Duration;

const GAME: &str = include_str!("demo.html");

/// `slow` makes the code appear bit by bit, the way the real AI writes it.
pub struct Demo {
    pub slow: bool,
}

impl Default for Demo {
    fn default() -> Self {
        Demo { slow: true }
    }
}

fn block(kind: BlockKind, text: &str) -> Block {
    Block {
        kind,
        text: text.into(),
        question: QuestionType::None,
        options: vec![],
        lines: vec![],
    }
}
fn say(text: &str) -> Block {
    block(BlockKind::Say, text)
}
/// `right` is the number of the correct option. Anything else means there isn't one.
fn choose(question: QuestionType, text: &str, right: usize, options: &[(&str, &str)]) -> Block {
    Block {
        question,
        options: options
            .iter()
            .enumerate()
            .map(|(i, (text, reply))| Choice {
                text: (*text).into(),
                correct: i == right,
                reply: (*reply).into(),
                ..Default::default()
            })
            .collect(),
        ..block(BlockKind::Choose, text)
    }
}
fn code(title: &str, lines: &[(&str, &str)]) -> Block {
    Block {
        lines: lines
            .iter()
            .map(|(c, n)| CodeLine {
                code: (*c).into(),
                note: (*n).into(),
            })
            .collect(),
        ..block(BlockKind::Code, title)
    }
}
const DECISION: usize = 99;

/// Explains each step's idea, using their game.
fn teach_step(step: u32) -> Vec<Block> {
    match step {
        1 => vec![
            say(
                "First idea: making choices. The computer can't see who the player tapped. It can only check things that are true or false, then do one thing or another. That's called if and else.",
            ),
            code(
                "Choosing a hero",
                &[
                    ("if (hero === \"knight\") {", "is this true?"),
                    ("  show(\"🛡️\")", "yes: do this"),
                    ("} else {", "otherwise"),
                    ("  show(\"🧙\")", "do this instead"),
                    ("}", ""),
                ],
            ),
            say(
                "Say the player taps the knight. The check is true, so the shield shows and the computer skips the else part.",
            ),
        ],
        2 => vec![
            say(
                "Next: magic. The wizard shouldn't be able to cast for ever, so the game has to remember how much magic is left. A named box that remembers a value is called a variable.",
            ),
            code(
                "Remembering the magic",
                &[
                    ("let magicLeft = 5", "make the box, with 5 in it"),
                    ("magicLeft = magicLeft - 1", "take what's in it, less 1"),
                ],
            ),
            say(
                "After one spell the box holds 4. The game looks in the box before each spell, to see if there's any left.",
            ),
        ],
        _ => vec![
            say(
                "Last piece: a whole wave of monsters. You could write the same line again for each monster. Or write it once, and tell the computer how many times to do it. That's a loop.",
            ),
            code(
                "One monster at a time",
                &[
                    (
                        "for (let number = 0; number < 6; number++) {",
                        "count from 0 to 5",
                    ),
                    ("  makeMonster()", "do this each time"),
                    ("}", ""),
                ],
            ),
            say(
                "The middle part, number < 6, is the check. While it's true, the loop goes round again.",
            ),
        ],
    }
}

/// Each step's questions. The second comes once the first is right.
fn ask(step: u32, right: u32) -> Vec<Block> {
    use QuestionType::*;
    let options = |all: &[(&str, &str)]| {
        all.iter()
            .map(|(t, p)| Choice {
                text: (*t).into(),
                pair: (*p).into(),
                ..Default::default()
            })
            .collect()
    };
    match (step, right) {
        (1, 0) => vec![choose(
            Scenario,
            "The player taps the wizard. How does the computer know which hero to show?",
            1,
            &[
                (
                    "It shows both and lets the player ignore one",
                    "That would look odd! The game needs to pick one. What could it check first?",
                ),
                (
                    "It checks: is the choice \"knight\"? If not, show the wizard",
                    "Check something, then do one thing or the other.",
                ),
                (
                    "It guesses",
                    "Computers don't guess unless we tell them to. What could it check instead?",
                ),
            ],
        )],
        (1, _) => vec![
            code(
                "Is there enough magic?",
                &[
                    ("if (magic > 0) {", ""),
                    ("  castSpell()", ""),
                    ("} ____ {", "something's missing"),
                    ("  say(\"No magic left!\")", ""),
                    ("}", ""),
                ],
            ),
            choose(
                Gap,
                "Which word goes in the gap?",
                0,
                &[
                    ("else", "Same idea, new place."),
                    (
                        "again",
                        "We don't want to do it twice. What do we want when the check isn't true?",
                    ),
                    (
                        "stop",
                        "Close, but we still want the message. Which word means \"otherwise\"?",
                    ),
                ],
            ),
        ],
        (2, 0) => vec![Block {
            question: Order,
            options: options(&[
                ("Check that magicLeft is more than 0", ""),
                ("Take 1 away from magicLeft", ""),
                ("Show the spell flying", ""),
            ]),
            ..block(
                BlockKind::Order,
                "The wizard casts a spell. Put what the game does in order.",
            )
        }],
        (2, _) => vec![choose(
            Predict,
            "magicLeft starts at 5 and the wizard casts two spells. What's in the box now?",
            1,
            &[
                (
                    "5",
                    "The box changes each time. What does one spell do to it?",
                ),
                ("3", "5, then 4, then 3."),
                ("2", "That's how many spells were cast. How many are left?"),
            ],
        )],
        (_, 0) => vec![Block {
            question: Effect,
            options: options(&[
                ("number < 6", "6 monsters"),
                ("number < 100", "a huge crowd"),
                ("number < 0", "no monsters at all"),
            ]),
            ..block(
                BlockKind::Match,
                "Match each check to what appears on screen.",
            )
        }],
        _ => vec![choose(
            Effect,
            "You want exactly 10 monsters. What do you change?",
            0,
            &[
                ("The 6 becomes 10", "One number, four more monsters."),
                (
                    "Write makeMonster() four more times",
                    "Each time round would make five! Which number says how many times?",
                ),
            ],
        )],
    }
}

/// How many they've got right on a step, for picking the next question.
fn right(course: &Course, step: u32) -> u32 {
    course.step(step).map_or(0, |s| s.right())
}

fn plan() -> Vec<PlanStep> {
    [
        (
            "A character select screen",
            "Making choices with if and else",
            "The game has to show the hero the player picked.",
        ),
        (
            "Spells that run out",
            "Remembering things with variables",
            "The game has to remember how much magic is left.",
        ),
        (
            "Waves of monsters",
            "Repeating things with loops",
            "Nobody wants to write the same line for every monster.",
        ),
    ]
    .iter()
    .zip(1..)
    .map(|((piece, concept, why), id)| PlanStep {
        id,
        piece: (*piece).into(),
        concept: (*concept).into(),
        why: (*why).into(),
    })
    .collect()
}

fn lesson(on: u32, blocks: Vec<Block>) -> Lesson {
    Lesson {
        blocks,
        title: String::new(),
        plan: vec![],
        working_on: on,
        understood: false,
        evidence: String::new(),
        build: String::new(),
        remember: vec![],
        forget: vec![],
        notes_used: vec![],
    }
}

fn next_lesson(job: &TeachJob) -> Lesson {
    let course = &job.course;
    let on = course.current.unwrap_or(1);
    let built = course
        .steps
        .iter()
        .filter(|s| s.state == StepState::Built)
        .count() as u32;
    let open = course.steps.iter().find(|s| s.state != StepState::Built);
    let latest = job
        .turns
        .iter()
        .rfind(|t| t.event.who() != "teacher" && t.status == "shown")
        .map(|t| &t.event);
    // The wizard's power is the one decision, asked for after the first question.
    let power = job.turns.iter().find_map(|t| match &t.event {
        Event::Answered {
            decision: true,
            given,
            ..
        } => given
            .first()
            .map(|g| if g.contains("Ice") { "ice" } else { "fireball" }),
        _ => None,
    });

    match latest {
        Some(Event::BuildReady { .. }) => {
            let lines: &[(&str, &str)] = match on {
                1 => &[
                    ("if (hero === \"knight\") {", "is it the knight?"),
                    ("  heroPicture = \"🛡️\"", "yes: show the knight"),
                    ("} else {", "otherwise"),
                    ("  heroPicture = \"🧙\"", "show the wizard"),
                    ("}", ""),
                ],
                2 => &[
                    ("if (magicLeft > 0) {", "any magic left?"),
                    ("  magicLeft = magicLeft - 1", "use one up"),
                    ("}", ""),
                ],
                _ => &[
                    (
                        "for (let number = 0; number < MONSTERS; number++) {",
                        "once for each monster",
                    ),
                    (
                        "  monsters.push({ x: 0.6 + number * 0.12 })",
                        "each one a bit further away",
                    ),
                    ("}", ""),
                ],
            };
            let mut blocks = vec![
                say(
                    "It's ready! Have a play. I wrote the code, but the idea in it is the one you worked out:",
                ),
                code("Your idea, in the real game", lines),
            ];
            match open {
                Some(s) => {
                    blocks.extend(teach_step(s.id));
                    blocks.extend(ask(s.id, 0));
                    lesson(s.id, blocks)
                }
                None => {
                    blocks.push(say("That's the whole game, and you know how every part of it works. Tell me if you'd like to change something, such as a blue glow."));
                    lesson(on, blocks)
                }
            }
        }
        Some(Event::BuildFailed { .. }) => lesson(
            on,
            vec![say(
                "I couldn't get that to work, so your project is just as it was. Tell me when you'd like me to try again.",
            )],
        ),
        Some(Event::Answered {
            correct: Some(false),
            ..
        }) => {
            let mut blocks = vec![say(
                "Not quite, and that's useful to know. Think about what the game has to find out before it can do anything.",
            )];
            blocks.extend(ask(on, right(course, on)));
            Lesson {
                remember: vec![NewMemory {
                    kind: MemoryKind::Struggles,
                    text: "Mixes up what the game checks first and what it does afterwards.".into(),
                }],
                ..lesson(on, blocks)
            }
        }
        Some(Event::Answered { .. }) if right(course, on) < RIGHT_NEEDED => {
            let mut blocks = vec![say("Exactly. One more, a bit different.")];
            blocks.extend(ask(on, right(course, on)));
            lesson(on, blocks)
        }
        Some(Event::Answered { decision, .. }) if *decision || on != 1 || power.is_some() => {
            Lesson {
                understood: true,
                evidence: "Answered the question about their own game correctly.".into(),
                build: format!("LEVEL={on} POWER={}", power.unwrap_or("fireball")),
                remember: vec![NewMemory {
                    kind: MemoryKind::Understands,
                    text: course
                        .step(on)
                        .map(|s| s.concept.clone())
                        .unwrap_or_default(),
                }],
                ..lesson(on, vec![say("You've got it. Watch this!")])
            }
        }
        Some(Event::Answered { .. }) => lesson(
            on,
            vec![
                say(
                    "You've got it: if something is true do this, or else do that. Before I build it, one thing is up to you.",
                ),
                choose(
                    QuestionType::Decision,
                    "What should your wizard cast?",
                    DECISION,
                    &[("Fireballs", "Hot choice!"), ("Ice blasts", "Cool choice!")],
                ),
            ],
        ),
        Some(Event::Said { text }) => {
            let text = text.to_lowercase();
            let wants = |words: &[&str]| words.iter().any(|w| text.contains(w));
            if wants(&["change", "blue", "red", "green", "glow"]) && built > 0 {
                let colour = [
                    ("blue", "#4aa8ff"),
                    ("red", "#ff5a4a"),
                    ("green", "#58d68d"),
                ]
                .iter()
                .find(|(n, _)| text.contains(n))
                .map_or("#4aa8ff", |(_, c)| c);
                return Lesson {
                    build: format!("GLOW={colour}"),
                    ..lesson(
                        built,
                        vec![say(
                            "Good idea. That's one value near the top of the code. Changing it now.",
                        )],
                    )
                };
            }
            let blocks = if wants(&["just build", "build it", "just make", "skip"])
                && open.is_some()
            {
                vec![say(
                    "It's waiting for you, and it's good! Show me you've got the idea behind it, and I'll build it.",
                )]
            } else if wants(&["example", "different way", "more about"]) {
                let mut more = vec![say(
                    "Of course. Here it is again, with the code. The real AI would explain it a new way.",
                )];
                more.extend(teach_step(on).into_iter().skip(1));
                more
            } else {
                vec![say(
                    "These replies are scripted, so I can't really answer that. With the real AI, this is where your teacher would.",
                )]
            };
            // Their question is still open, so there's no need to ask it again.
            lesson(open.map_or(on, |s| s.id), blocks)
        }
        _ => {
            let mut blocks = vec![say(
                "Let's make it! This is a scripted demo, so whatever you asked for, we'll build a game about a knight and a wizard. Your path is at the top.",
            )];
            blocks.extend(teach_step(1));
            blocks.extend(ask(1, 0));
            Lesson {
                title: "Knight or Wizard".into(),
                plan: plan(),
                ..lesson(1, blocks)
            }
        }
    }
}

/// The game at a level, with the child's choices in it.
pub fn game(level: u32, power: &str) -> String {
    GAME.replace("let LEVEL = 1 ", &format!("let LEVEL = {level} "))
        .replace(
            "const POWER = \"fireball\"",
            &format!("const POWER = \"{power}\""),
        )
}

/// The lines for every idea so far.
fn idea(level: u32) -> String {
    [
        "  if (hero === \"knight\") {\n    heroPicture = \"🛡️\"\n  } else {\n    heroPicture = \"🧙\"\n  }",
        "const START_MAGIC = 5\n    if (magicLeft > 0) {\n      magicLeft = magicLeft - 1\n    } else {\n      wobble = 1\n    }",
        "const MONSTERS = 6\n  for (let number = 0; number < MONSTERS; number++) {\n    monsters.push({ x: 0.6 + number * 0.12, picture: \"👾\" })\n  }",
    ][..level.clamp(1, 3) as usize]
        .join("\n")
}

fn builder_reply(job: &BuildJob) -> String {
    let get = |key: &str| {
        job.instructions
            .split_whitespace()
            .find_map(|w| w.strip_prefix(key))
    };
    if let Some(colour) = get("GLOW=") {
        let line = job
            .html
            .lines()
            .find(|l| l.starts_with("const GLOW"))
            .unwrap_or_default();
        return format!(
            "<summary>Your hero has a new glow.</summary>\n<idea>\n{}\nconst GLOW = \"{colour}\"\n</idea>\n<edit><old>{line}</old><new>const GLOW = \"{colour}\"     // the colour of your hero's glow</new></edit>",
            job.core
        );
    }
    // The first line has the piece. Others name what's there already.
    let first = job.instructions.lines().next().unwrap_or_default();
    let planned = plan()
        .iter()
        .zip(1..)
        .find(|(s, _)| job.kind == "early" && first.contains(&s.piece))
        .map(|(_, n)| n);
    let level = planned.or_else(|| get("LEVEL=")?.parse().ok()).unwrap_or(1);
    let summary = match level {
        1 => "Pick a knight or a wizard, then walk and jump in front of the castle.",
        2 => "Your heroes can attack now, and the wizard's magic runs out.",
        _ => "Waves of monsters march in, and you can score points.",
    };
    if job.begun {
        // The piece is there already, so only their choice is left.
        let line = job
            .html
            .lines()
            .find(|l| l.starts_with("const POWER"))
            .unwrap_or_default();
        let new = line.replace("fireball", get("POWER=").unwrap_or("fireball"));
        return format!(
            "<summary>{summary}</summary>\n<idea>\n{}\n</idea>\n<edit><old>{line}</old><new>{new}</new></edit>",
            job.core
        );
    }
    let mut html = game(level, get("POWER=").unwrap_or("fireball"));
    // Keep a colour they chose earlier.
    let glow = |h: &str| {
        h.lines()
            .find(|l| l.starts_with("const GLOW"))
            .map(str::to_string)
    };
    if let (Some(old), Some(new)) = (glow(&job.html), glow(&html)) {
        html = html.replace(&new, &old);
    }
    format!(
        "<summary>{summary}</summary>\n<idea>\n{}\n</idea>\n<app>\n{html}\n</app>",
        idea(level)
    )
}

#[async_trait]
impl Model for Demo {
    async fn teach(
        &self,
        job: &TeachJob,
        _: Option<(&Lesson, &str)>,
        _: &Meter,
    ) -> AiResult<Lesson> {
        if self.slow {
            tokio::time::sleep(Duration::from_millis(700)).await;
        }
        Ok(next_lesson(job))
    }
    async fn check(&self, _: &TeachJob, _: &Lesson, _: &Meter) -> AiResult<Verdict> {
        Ok(Verdict {
            ok: true,
            reason: String::new(),
        })
    }
    async fn concern(&self, _: &str, _: &Meter) -> AiResult<Option<String>> {
        Ok(None)
    }
    async fn build(
        &self,
        job: &BuildJob,
        on_text: &(dyn Fn(&str) + Send + Sync),
        _: &Meter,
    ) -> AiResult<String> {
        let text = builder_reply(job);
        if self.slow && job.begun {
            tokio::time::sleep(Duration::from_millis(1500)).await;
        }
        for line in text.split_inclusive('\n') {
            on_text(line);
            if self.slow {
                tokio::time::sleep(Duration::from_millis(18)).await;
            }
        }
        Ok(text)
    }
    async fn check_build(&self, _: &BuildJob, _: &str, _: &Meter) -> AiResult<Verdict> {
        Ok(Verdict {
            ok: true,
            reason: String::new(),
        })
    }

    async fn kit(&self, job: &KitJob, _: Option<&str>, _: &Meter) -> AiResult<Kit> {
        self.pause(700).await;
        kit_for(&job.idea).kit().map_err(|e| AiError(e.to_string()))
    }
    async fn part(&self, job: &PartJob, _: &Meter) -> AiResult<String> {
        // Longer names take longer, so they don't all arrive at once.
        self.pause(600 * job.name.len() as u64).await;
        Ok(demo_part(job))
    }
    async fn level(&self, job: &LevelJob, _: Option<&str>, _: &Meter) -> AiResult<Edits> {
        self.pause(1500).await;
        demo_level(job)
            .map(Edits::from)
            .map_err(|e| AiError(e.to_string()))
    }
    async fn blocks(&self, job: &BlocksJob, _: Option<&str>, _: &Meter) -> AiResult<Toolkit> {
        self.pause(900).await;
        Ok(demo_blocks(job))
    }
    async fn help(&self, job: &HelpJob, _: Option<&str>, _: &Meter) -> AiResult<Help> {
        self.pause(700).await;
        Ok(demo_help(job))
    }
    async fn check_maker(&self, _: &str, _: u8, _: &str, _: &Meter) -> AiResult<Verdict> {
        Ok(Verdict {
            ok: true,
            reason: String::new(),
        })
    }
}

impl Demo {
    async fn pause(&self, ms: u64) {
        if self.slow {
            tokio::time::sleep(Duration::from_millis(ms)).await;
        }
    }
}

// ---- Maker ----

fn kit_for(idea: &str) -> &'static Ready {
    let idea = idea.to_lowercase();
    let has = |words: &[&str]| words.iter().any(|w| idea.contains(w));
    let id = if has(&["kart", "car", "rac", "driv", "3d"]) {
        0
    } else if has(&["click", "tap", "cookie", "biscuit"]) {
        2
    } else {
        1
    };
    &READY[id]
}

/// A part from the ready-made kits, under whatever name was asked for.
fn demo_part(job: &PartJob) -> String {
    if job.look {
        return demo_look(job);
    }
    if !job.current.is_empty() {
        // The demo knows one trick: spinning round.
        let spin = r#""blocks": [
    { "id": "whirl", "says": "whirl round by [amount]", "kind": "do", "held": true, "inputs": [{ "name": "amount", "start": 5, "min": 0, "max": 30 }], "tip": "Turns a bit each time it runs." },"#;
        let code = "blocks: {\n    whirl(me, { amount }) { me.turn(amount) },";
        let (about, rest) = job.current.split_once("<code>").unwrap_or_default();
        return format!(
            "{}<code>{}",
            about.replacen("\"blocks\": [", spin, 1),
            rest.replacen("blocks: {", code, 1)
        );
    }
    let found = READY.iter().find_map(|r| {
        let at = r
            .kit()
            .ok()?
            .parts
            .iter()
            .position(|p| p.name == job.name)?;
        Some(r.parts[at])
    });
    let spare = match job.view {
        View::ThreeD => READY[0].parts[2],
        View::Side | View::Top => READY[1].parts[2],
    };
    found.unwrap_or(spare).to_string()
}

/// The demo can paint a thing, and make it touch less or not at all.
fn demo_look(job: &PartJob) -> String {
    const COLOURS: &[(&str, &str)] = &[
        ("red", "#e5383b"),
        ("orange", "#f77f00"),
        ("yellow", "#ffd60a"),
        ("green", "#38b000"),
        ("blue", "#3a86ff"),
        ("purple", "#8338ec"),
        ("pink", "#ff70a6"),
        ("black", "#22223b"),
        ("white", "#ffffff"),
    ];
    let Ok((mut about, code)) = club_core::maker::read_part(&job.current) else {
        return job.current.clone();
    };
    let text = job.change.to_lowercase();
    if let Some((_, c)) = COLOURS.iter().find(|(n, _)| text.contains(n)) {
        for colour in about.colours.values_mut().take(1) {
            *colour = (*c).into();
        }
    }
    if text.contains("through") {
        about.solid = false;
    } else if text.contains("solid") {
        about.solid = true;
    }
    if text.contains("middle") || text.contains("touch") {
        let s = &about.size;
        about.touch = vec![Touch {
            x: 0.0,
            y: 0.0,
            height: 0.0,
            wide: s.wide / 2.0,
            long: s.long / 2.0,
            tall: s.tall,
        }];
    }
    let about = serde_json::to_string_pretty(&about).unwrap_or_default();
    format!("<about>\n{about}\n</about>\n<code>\n{code}\n</code>")
}

/// A ready-made level for each view, with the child's own things in it.
fn demo_level(job: &LevelJob) -> Result<Plan, serde_json::Error> {
    let text = match job.view {
        View::ThreeD => include_str!("../kits/levels/3d.json"),
        View::Side => include_str!("../kits/levels/side.json"),
        View::Top => include_str!("../kits/levels/top.json"),
    };
    let mut plan: Plan = serde_json::from_str(text)?;
    // Its own things are called a, b, c and d: the first thing, a prize,
    // something to stand on, and somebody to avoid.
    let spots = std::mem::take(&mut plan.things);
    let mut left = vec!["b", "d"];
    let floor = job.things.iter().any(|(_, a)| a.ground);
    for (n, (name, about)) in job.things.iter().enumerate() {
        let spot = match n {
            _ if floor => "",
            0 => "a",
            _ if about.solid => "c",
            _ if left.is_empty() => "",
            _ => left.remove(0),
        };
        let mine = spots.iter().filter(|t| t.name == spot);
        let before = plan.things.len();
        plan.things.extend(mine.map(|t| Thing {
            name: name.clone(),
            ..t.clone()
        }));
        // The rest stay where they are.
        if plan.things.len() == before {
            plan.things.extend(
                job.places
                    .iter()
                    .filter(|p| p.0 == *name)
                    .map(|(_, p)| Thing {
                        name: name.clone(),
                        x: p.x,
                        y: p.y,
                        height: p.height,
                        direction: p.direction,
                    }),
            );
        }
    }
    if floor {
        // A road needs flat land, and trees that keep off it.
        plan.level.land.clear();
        plan.level.water.clear();
        plan.level.surfaces.clear();
        plan.level.pieces.clear();
        plan.say = "Your floor, with woods and houses all round it.".into();
    }
    if job.wanted.to_lowercase().contains("snow") {
        plan.level.ground = "#eef4fb".into();
    }
    Ok(plan)
}

/// Words to look for, and the hand-written block that suits them.
const MEANS: &[(&[&str], &str)] = &[
    (&["jump", "hop", "leap"], "jump"),
    (&["land", "ground"], "onGround"),
    (&["walk", "left", "right"], "walk"),
    (&["drive", "forward"], "forward"),
    (&["turn", "steer"], "turn"),
    (&["chase", "follow me", "towards", "after me"], "towards"),
    (&["fast", "boost"], "speedUp"),
    (&["slow"], "slowDown"),
    (&["push", "knock", "bounce"], "push"),
    (&["spin"], "spin"),
    (&["explo", "bang", "blow"], "explosion"),
    (&["damage", "hurt", "health", "hit"], "takeHealth"),
    (&["heal"], "giveHealth"),
    (&["score", "point", "count"], "addScore"),
    (&["spark", "magic"], "sparkle"),
    (&["shake", "wobble"], "shake"),
    (&["grow", "big", "giant"], "grow"),
    (&["glow"], "glow"),
    (&["disappear", "vanish", "collect"], "remove"),
    (&["shoot", "throw", "fire", "launch"], "launch"),
    (&["teleport", "back to"], "home"),
];

/// Picks hand-written blocks by the words in the feature.
fn demo_blocks(job: &BlocksJob) -> Toolkit {
    let kit = |say: &str, blocks: Vec<Tool>, already: Vec<String>| Toolkit {
        say: say.into(),
        blocks,
        already,
    };
    let pick = |id: &str| kits::tool(id).cloned();
    let text = match &job.wanted {
        Wanted::Mend(old, _) => {
            let mended = pick(&old.id).unwrap_or_else(|| old.clone());
            return kit("That block is mended.", vec![mended], vec![]);
        }
        Wanted::Start => {
            let blocks = kit_for(&job.idea).tools().into_iter().cloned().collect();
            return kit(
                "Here are a few blocks to start with. Drag one out and see what it does.",
                blocks,
                vec![],
            );
        }
        Wanted::Feature(t) => t.to_lowercase(),
    };
    let (mut blocks, mut already) = (vec![], vec![]);
    for (_, id) in MEANS
        .iter()
        .filter(|(w, _)| w.iter().any(|w| text.contains(w)))
    {
        let Some(t) = pick(id) else { continue };
        match job.have.iter().find(|h| h.1 == t.says) {
            Some(h) => already.push(h.0.clone()),
            None if blocks.len() < 6 => blocks.push(t),
            None => {}
        }
    }
    let say = match (blocks.is_empty(), already.is_empty()) {
        (true, true) => "What would you see happen? Tell me what moves, or what changes.",
        (true, false) => "You have the blocks for that already. Which would come first?",
        _ => "Here are some blocks for that. How will your game know when to use them?",
    };
    kit(say, blocks, already)
}

fn demo_help(job: &HelpJob) -> Help {
    let text = job
        .talk
        .last()
        .map(|t| t.1.to_lowercase())
        .unwrap_or_default();
    let nothing = Order {
        what: New::Nothing,
        part: String::new(),
        icon: String::new(),
        looks: String::new(),
        does: String::new(),
    };
    let say = |say: &str| Help {
        say: say.into(),
        example: vec![],
        make: nothing.clone(),
    };
    let first = job.parts.first().map(|p| p.0.clone()).unwrap_or_default();
    if text.contains("banana") {
        return Help {
            make: Order {
                what: New::Part,
                part: "Banana".into(),
                icon: "🍌".into(),
                looks: "a big yellow banana".into(),
                does: "wobble".into(),
            },
            ..say(
                "Good idea. I'm making a banana. You decide what happens when somebody touches it!",
            )
        };
    }
    if text.contains("level") {
        return Help {
            make: Order {
                what: New::Level,
                does: text,
                ..nothing.clone()
            },
            ..say("I'm laying that out now, with your own things in it.")
        };
    }
    if text.contains("look") {
        return Help {
            make: Order {
                what: New::Look,
                part: first,
                does: text,
                ..nothing.clone()
            },
            ..say("I'm changing how it looks. You can put it back if you don't like it.")
        };
    }
    if text.contains("whirl") || text.contains("spin") {
        return Help {
            make: Order {
                what: New::Move,
                part: first,
                does: "whirl round".into(),
                ..nothing.clone()
            },
            ..say("I'll teach it that now. When it whirls is up to you.")
        };
    }
    if text.contains("blocks for ") {
        return Help {
            make: Order {
                what: New::Blocks,
                does: text.replace("blocks for ", ""),
                ..nothing.clone()
            },
            ..say("I'm making some blocks for that. How they fit together is up to you.")
        };
    }
    if job.game.is_empty() {
        return say(
            "Nothing tells your game what to do yet, so it just waits. What should happen first? Look in When for a block that fits.",
        );
    }
    if job.asked > 1 {
        return Help {
            example: vec!["while SPACE is held".into(), "  the jelly wobbles".into()],
            ..say("Here's how a wobbly jelly might do something like it. What would yours check?")
        };
    }
    say(
        "Look at which blocks glow while you play. The ones that stay dark never run. What are they waiting for?",
    )
}
