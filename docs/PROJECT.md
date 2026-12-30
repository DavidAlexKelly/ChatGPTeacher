# Learning Club: project outline

For whoever picks this up next, human or AI. Read this first, then [ROADMAP.md](ROADMAP.md) for what's done and what to build. [../PLAN.md](../PLAN.md) is the plan the owner approved. If these documents disagree with it, ask the owner.

## 1. What we're making

An app for an after-school club. A child says what they want to make in computer science. An AI teacher teaches them the concepts behind it, one at a time. Each time they understand one, the AI builds the next piece of their project as the reward.

The child learns the ideas and makes the decisions. **The AI does the heavy lifting.**

> **Child:** I want to make a game.
>
> **Teacher:** In your game, players could pick a knight or a wizard. How would the computer know which one to show?
>
> *A short lesson on if/else using their characters. The child answers questions and decides what each character can do.*
>
> **Teacher:** You've got it. Watch this.
>
> *The AI builds a real character select screen. The child plays it, then sees where their if/else lives in the code.*

### What the owner asked for, in their words

These settle most design arguments:

- "basically just a fairly tightly controlled llm chat", starting from "pre defined inputs" where the child defines their project.
- "lets focus in on computer science as a subject. so could be as wide from web dev to game dev to simulation to networks. remember its self directed."
- "it should be flexible. i trust the LLM if given a good enough prompt/skill and context like child age and ability".
- "I want the LLM to do the heavy lifting... I dont want the kid making the full thing themself but understanding concepts and being rewarded by showing them what they wanted to make."
- "it should be flexible with no set lesson plan but create one that makes sense to teach the kid while also creating what they wanted step by step."
- The mentor screen "should just be there to track the childs progress, see what they are asking the AI about, see where they may be going wrong and to update the llm teachers instructions".
- It should be an app that runs on all devices, including iPad and Android, built with Tauri, efficient on most hardware, and good looking.

- "it would be better to break it down... for the variables lesson it would be good to maybe just setup the kart and then maybe we add the concept of inputs with if/else to start driving".
- "for now lets strip back to a focus of just making a game". This narrows the wider aim above for now. The chart, map and Python libraries are still installed, but the builder isn't told about them.

- "a kid would prompt what they want and the llm would create all the tools required for that game to be made but not put it together". This is Maker, the second way to make a game. [MAKER.md](MAKER.md) explains it.
- After trying Maker: "it only makes the assets and then gives the basic if, when, loop etc commands and then users simply use those logic blocks and then within them write effects in free text", which the AI makes "more logical" and turns into code. **They changed their mind on the free text**, below.
- "go back to the generated effect blocks. but make it so theres a space where you can describe a feature... the llm turns this into reusable individual (not complex or too specific) functions... adds those blocks to the catalog of blocks the user has which they can then use to build that feature but we never build it for them. just give the tools". This is how Maker works now.

### Designs the owner already rejected

Don't bring these back:

| Rejected | Why |
|---|---|
| Version 1: eight fixed study stages with notes, quizzes, a talk and mentor approvals | "far too basic", and not what they wanted |
| Websites only | Too narrow |
| Separate web, games, Python and network "workshops" with fixed lesson blocks | "too constrained" |
| The child writing most of the code | The AI should do the heavy lifting. Maker is the one exception, at the owner's request: there the child joins the game up from blocks, but still never types code |
| Mentors approving each step | Mentors track and steer |

## 2. How it works

This is the guided way, called lessons. For the hands-off way, read [MAKER.md](MAKER.md). A child picks one each time they start a game, and can have several of both.

1. **Define the project.** A form: the idea, what it must do, what would make it amazing, what they enjoy, age, and experience.
2. **The AI plans.** Pieces to build, each paired with one concept worth learning. The child sees a simple path and can change it.
3. **Learn a concept**, however suits this child.
4. **Show they understand**, usually through questions about their own project.
5. **Get the reward.** The AI builds the piece. The child plays with it, sees the concept in the code, and asks for changes.
6. **Repeat.** The AI rewrites the unbuilt part of the plan whenever it makes sense.

### Fixed rules, enforced by code and not by the prompt

- **The game grows one small thing at a time.** A piece is described in at most 12 words and its build in at most 150. A first kart game put a car, a track, a camera and a speedometer into the lesson on variables, so the child couldn't see what the idea had done. How to break a game down is in `skills/teacher.md`.
- **Teach before asking.** No question on a concept until it has been explained and shown in at least three blocks, one of them code or a demo. No written answers until two are right.
- **Known question types.** Every question is one of the types in `skills/questions.md`, filled in with the child's project.
- **The child can change the core of their project at any time.** The Code tab shows only the lines they've learned about, as plain logic: numbers, words, checks, and what happens on each path. `crates/core/src/tweak.rs` only lets like be swapped for like, so the code can't be broken or anything slipped in. Changes are kept beside the build, never in it, so they can be put back.
- **Learn first, then build.** The child gets no piece until they've got two questions on the concept right and the AI has judged that they understand it. Asking nicely doesn't skip it. Changes to something already built are allowed.
- **The next piece is begun early, so the reward comes quickly.** When a step's teaching starts, the server builds and tests an early version out of sight. Once it's earned, the builder only adds the child's choices. See "Beginning early" in `builds.rs`. It's thrown away if the plan or the project underneath it changes, and there are at most two for each step.
- **It has to work.** The app test-runs everything the AI builds before the child sees it. Errors go back to the AI to fix.
- **Nothing gets lost.** Every build is a save point.
- **Computer science only.**
- **Safety.** Every message is checked. Worrying ones pause the child and alert the mentor. An AI reply that hasn't been checked is never shown.

### The mentor's screen

- **Progress:** plan, what's built, what they understand and the evidence for it.
- **Conversation:** everything, including replies that were blocked.
- **Going wrong:** concepts they keep missing, with the AI's view of why.
- **Notes to the teacher:** for one child or everyone. Used from the next reply. The mentor can see which replies used each note.
- **Safety:** alerts, pause, export, delete.

## 3. Architecture

```
 Child's or mentor's device                      Club server (one Rust program)
┌────────────────────────────┐   HTTPS + SSE   ┌───────────────────────────────┐
│ Tauri app, or a browser    │◄───────────────►│ Axum API, logins, SQLite      │
│ Svelte screens             │                 │ club-core: the rules          │──► Claude API
│ Sandbox that runs projects │                 │ Teacher, builder, checkers    │
└────────────────────────────┘                 └───────────────────────────────┘
```

- **The server holds the API key, the rules and the quiz answers.** The app shows what it's sent and decides nothing.
- **Children's code runs only on their own device,** in a sandbox. The server never runs it.

| Part | Choice |
|---|---|
| Rules | `crates/core`, plain Rust with no network or database |
| Server | `crates/server`: Axum 0.8, rusqlite (bundled SQLite), argon2, SSE for live updates |
| AI | Official `anthropic` Rust SDK, a beta pinned to `=0.5.0`. Models are constants at the top of `crates/server/src/ai/claude.rs`: a large one for teaching and building, a small one for checks |
| Screens | `app/src`: Svelte 5 with runes, TypeScript 5.9, Vite, plain CSS |
| App | `app/src-tauri`: Tauri 2 |
| AI instructions | `skills/*.md`, plain English, built into the server. `--skills-dir` overrides them |

## 4. Repo map

| Path | What it is |
|---|---|
| `crates/core/src/course.rs` | **The rules.** `Course::apply` accepts a teacher's reply or says what's wrong with it. Decides when a piece may be built, and marks answers |
| `crates/core/src/safety.rs` | Word list for worrying messages |
| `crates/server/src/teacher.rs` | A turn from start to finish: safety check, teacher, rules, checker, up to three tries |
| `crates/server/src/builds.rs` | A build from start to finish: write, check the file, wait for the child's app to test it, up to three tries |
| `crates/core/src/maker.rs`, `crates/server/src/maker.rs` | Maker: what a valid part and valid blocks are, and making parts and blocks, saving and helping |
| `crates/core/src/tools.rs` | Maker: the rules that keep a made block small, general and free of logic |
| `crates/server/src/kits/` | Maker's ready-made kits and hand-written blocks. The AI is shown them as examples |
| `app/kits/` | The kits the AI builds games from. `core.js` has what they share. `app/test/` checks them |
| `skills/kits.md`, `kit-picker.md` | A guide to each kit, and how to choose which guides the builder gets |
| `crates/server/src/library.rs` | Reads the guides, checks a build's use of kits, and records which were used and what was missing |
| `app/kits/maker.js` | Maker's engine. It runs the blocks and holds the parts together |
| `app/src/maker/` | Maker's screens. `blocks.json` lists every built-in block, for the app, the server and the tests |
| `crates/server/src/run.rs`, `run.html` | The sandbox page and its security policy. The script in `run.html` goes in front of every project |
| `crates/server/src/{kid,mentor}.rs` | What each side can ask for |
| `crates/server/src/{db,auth}.rs` | Storage and logins |
| `crates/server/src/ai/` | `claude.rs` talks to the API, `demo.rs` and `demo.html` are the scripted game, `mod.rs` is what both must do |
| `skills/teacher.md` | **The most important file.** How the AI teaches, approved by the owner. `teacher-format.md` is how its replies work, kept apart so the style can be edited safely |
| `app/src/lib/sandbox.ts` | Adds time checks to loops, runs projects, and test-runs builds |
| `app/src/kid/`, `app/src/mentor/` | The screens. `kid/Tester.svelte` runs new builds out of sight |
| `app/e2e/` | `sandbox.spec.ts` tries hostile and broken projects, `club.spec.ts` the lessons, `maker-engine.spec.ts` and `maker.spec.ts` Maker, `desktop.mjs` the real desktop app |

Version 1, the eight-stage study journal, is only in git history.

## 5. Running and testing

You need Rust 1.94.1 or newer, a C compiler and Node 22 or newer. [README.md](../README.md) has the user-facing steps.

```bash
cd app && npm install && npm run build && cd ..
```

```bash
cargo run -p club-server -- --demo
```

Then open http://127.0.0.1:8787. Demo logins: mentor `mentor` / `demo-mentor`, child `Robin` / `ROBN-2345`, child `Sky` / `SKYE-2345`.

| Check | Command |
|---|---|
| Rust tests | `cargo test --workspace` |
| Rust lint | `cargo clippy --workspace --all-targets -- -D warnings` |
| App types | `cd app && npm run check` |
| Browser tests | `cargo build`, `cd app && npm run build && npm run e2e`. Set `CHROME` to use a Chromium you have |
| Desktop app | `cd app && node e2e/desktop.mjs`, after the browser tests' builds. On Linux put `xvfb-run -a` in front |

## 6. Working rules

- **Privacy:** nicknames only, and they're never sent to the AI. Escape a child's text before putting it inside tags (`esc()` in `ai/mod.rs`).
- **Secrets:** the API key lives only in the server's environment. Never in the repo, the app, a log or a chat.
- **Fail safe:** if a check can't run, show a pre-written message, not the AI's draft.
- **Say what's real:** demo mode uses scripted replies. It proves the plumbing, never the teaching.
- **Browser support:** `chrome105`, `safari15.4`, `firefox110`, because older tablets use old web engines.
- **Words on screen:** short and plain. Tell the child what to do next. No jargon for mentors either.
- **Commits:** explain why. No pull requests unless the owner asks. Pushing to `main` has been fine so far.
- **When the owner says "thoughts?"**, they want an opinion before code.

## 7. Facts that took time to learn

- **`srcdoc` frames inherit the page's security policy**, so inline scripts won't run in them. Serve a separate `/run` page with its own policy.
- **Mac's web view has no test driver.** `e2e/desktop.mjs` builds a copy of the app with a script inside the page that presses the buttons. It works the same on every system.
- **Code in the sandbox can post to Tauri's message channel on a Mac.** Tauri refuses it, because each message needs a secret only the app's own page has. `desktop.mjs` checks this, so keep it when upgrading Tauri.
- **Safari ignores security policy addresses without `http://` in a sandboxed page.** Chromium accepts them, so only a real WebKit test shows it.
- **A frozen frame can freeze the whole app,** because they can share a process. That's why loops get a time check. Code made from strings with `eval` isn't covered.
- **Import maps need Safari 16.4,** so projects that use a library won't work on older iPads.
- **TypeScript 7** doesn't work with `svelte-check` yet. Stay on 5.9.
- **Playwright** is pinned to 1.63.0 to match one machine's installed browser. Elsewhere, run `npx playwright install chromium` once.
- **`Client::from_env()` succeeds without a key.** `Claude::ready()` checks properly at startup.
- **Libraries for projects** are listed in `app/scripts/libs.mjs`, which turns each into one file in `app/lib` and writes the names to `imports.json`. To add one: install it, add it there, tell the builder in `skills/builder.md`, and add a project to `sandbox.spec.ts`. Phaser stays on version 3, because the AI knows it better than 4.
- **The kits in `app/kits` exist to save the AI work.** Never show or name them to a child. Lines that import one are hidden from the code they watch being written. The game's own file still makes the decisions the lesson is about.
  - Each kit can be used five ways, from least to most work: a preset, settings, swapping a part, hooks, or building from its pieces. A kart and a hoverboat are the same kit with other numbers.
  - The builder always sees one line about each kit. A small model picks which full guides it also gets, and it keeps those for kits the game already uses. Both are cached, so they cost little after the first time.
  - To add one: write it in `app/kits` with a `SPEC` like the others and add its guide to `skills/kits.md`. The tests then try its presets and settings, compare the guide with the code, and run the example in a browser. Add its own rules to `app/test/kits-rules.test.mjs`.
  - **Never take away or rename anything a kit offers,** because saved games use the newest kit.
  - In Maker, a thing can have a feel (`moves`, such as `hoverboat`) and a ready-made body (`rig`). Blocks can go round walls, look, and throw. The AI chooses these, so the child's screen has nothing new. The engine is bundled into one file by `libs.mjs`, so it still opens in one download.
- **Python in the page:** the `pyodide` npm package loaded in about 2 seconds under Node here and is about 13 MB. It has no extra packages such as numpy.
- **A Maker part must do nothing by itself.** The engine tests that before a child gets it. Without it the AI makes a kart that drives itself, and there's nothing left to do.
- **A Maker part keeps the names of its moves for good,** because the child's blocks may use them. A new version that drops one is turned down.
- **Browsers keep a library for a day.** So `run.rs` puts a version on each address, made from the file's date and size. Without it, a browser runs an old Maker engine with a new app.
- **Blockly** draws the blocks. Its pictures and sounds are copied into `app/public/blockly` by `libs.mjs`, so nothing comes from the internet.
- **Claude SDK:** stream anything over 21,333 `max_tokens`. Check `stop_reason` before using a reply.
- **The API key in cloud sessions:** Claude Code's secure key form refuses Anthropic's own address. Run real-AI tests on the owner's computer, or let them add an environment variable and accept that commands in the session can read it.
- **iPad, Mac and Windows apps** can't be built on Linux. Android can, but needs `dl.google.com`.

## 8. Open questions for the owner

1. Which computers and tablets does the club have?
2. Where will the server run, and who looks after it?
3. How much can it spend per child each month? There's no real cost data yet.
4. Where is the club? Consent and children's privacy law depend on it.
5. What are the ages? The plan assumes 11 to 14, but the form takes any age.
