//! Builds the same small games with the ready-made kits and without them, and
//! says what each cost. It uses the real AI, so it needs ANTHROPIC_API_KEY and
//! spends real money: each round is about 16 builds. See README.md.
//!
//!     cargo run -p club-server --example kit_costs -- kit-costs
//!     cd app && TRY=../kit-costs npm run e2e -- try --trace off
use club_server::{
    ai::{BuildJob, Meter, Model, claude::Claude, skills::Skills},
    builds::read_reply,
    library,
};
use std::{path::PathBuf, time::Instant};

/// Dollars for a million: input, input that was cached, output. From December
/// 2026. Writing to the cache costs a little more than this says.
const PRICES: &[(&str, [f64; 3])] = &[("opus", [4.0, 0.2, 20.0]), ("haiku", [0.1, 0.01, 0.5])];

/// First pieces of very different games, and a harder one for each sort.
const BRIEFS: &[(&str, &str)] = &[
    (
        "kart",
        "A red kart in 3D on plain grass that drives with the arrow keys, W A S D or by touch. The camera follows behind.",
    ),
    (
        "hoverboat",
        "A hoverboat in 3D that skims over a swamp of dark water. It bobs, slides round corners, and turns slowly. The camera follows.",
    ),
    (
        "frog",
        "A frog, seen from the side, that runs and jumps between three platforms. Coins to collect on them.",
    ),
    (
        "maze",
        "A mouse, seen from above, in a maze that's different every time. There's cheese at the end. It moves with the arrows or by touch.",
    ),
    (
        "tables",
        "Six-times-table questions, one at a time, with four answers to pick from. Right ones make a cheerful sound, and it gets harder as they do well.",
    ),
    (
        "snooker",
        "A snooker table from above with a white ball and three reds. Drag back from the white to aim and let go to hit. Balls bounce off each other and drop in pockets.",
    ),
    (
        "guard",
        "A cat burglar, seen from above, creeping past one guard who walks up and down. The guard has a cone of sight that walls block. If they're seen, they go back to the start.",
    ),
    (
        "drums",
        "A drum machine with 4 sounds and 8 beats. Tap squares to turn them on. It plays round and round.",
    ),
];

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut args = std::env::args().skip(1);
    let dir = PathBuf::from(args.next().unwrap_or_else(|| "kit-costs".into()));
    let only: Vec<String> = args.collect();
    std::fs::create_dir_all(&dir)?;
    let skills = Skills::load(None)?;
    let with = Claude::new(anthropic::Client::from_env()?, skills.clone());
    let without = Claude::new(anthropic::Client::from_env()?, skills).without_kits();
    println!("game        kits  seconds   input  cached  output  letters  dollars  used");
    let mut totals = [[0.0_f64; 2]; 2];
    for (name, brief) in BRIEFS {
        if !only.is_empty() && !only.iter().any(|o| o == name) {
            continue;
        }
        for (i, claude) in [&with, &without].into_iter().enumerate() {
            let (m, start) = (Meter::default(), Instant::now());
            let mut job = BuildJob {
                kind: "early".into(),
                instructions: (*brief).into(),
                age: 11,
                title: (*name).into(),
                html: String::new(),
                core: String::new(),
                begun: false,
                keep: vec![],
                errors: vec![],
                kits: vec![],
            };
            if i == 0 {
                job.kits = claude.pick_kits(&job, &m).await.unwrap_or_default();
                job.kits.truncate(library::MOST_PICKED);
            }
            let html = match claude.build(&job, &|_| {}, &m).await {
                Ok(text) => read_reply(&text, "").map(|b| b.html),
                Err(e) => Err(e.0),
            };
            let seconds = start.elapsed().as_secs_f64();
            let html = html.unwrap_or_else(|e| {
                println!("{name}: {e}");
                String::new()
            });
            let used = m.take();
            let sum = |f: fn(&club_server::ai::Used) -> i64| used.iter().map(f).sum::<i64>();
            let dollars: f64 = used
                .iter()
                .map(|u| {
                    let [fresh, cached, out] = PRICES
                        .iter()
                        .find(|p| u.model.contains(p.0))
                        .map_or([0.0; 3], |p| p.1);
                    ((u.input - u.cached) as f64 * fresh
                        + u.cached as f64 * cached
                        + u.output as f64 * out)
                        / 1e6
                })
                .sum();
            totals[i][0] += dollars;
            totals[i][1] += seconds;
            let which = ["yes", "no"][i];
            println!(
                "{name:<11} {which:<5} {seconds:>6.0} {:>7} {:>7} {:>7} {:>8} {dollars:>8.3}  {}",
                sum(|u| u.input),
                sum(|u| u.cached),
                sum(|u| u.output),
                html.len(),
                library::used_in(&html).join(" ")
            );
            std::fs::write(dir.join(format!("{name}-kits-{which}.html")), html)?;
        }
    }
    let [[a, s], [b, t]] = totals;
    println!("\nWith kits: ${a:.2} and {s:.0} seconds. Without: ${b:.2} and {t:.0} seconds.");
    println!(
        "The files are in {}. Test-run them all with:\n  cd app && TRY={} npm run e2e -- try --trace off",
        dir.display(),
        dir.canonicalize()?.display()
    );
    Ok(())
}
