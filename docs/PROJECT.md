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

### Designs the owner already rejected

Don't bring these back:

| Rejected | Why |
|---|---|
| Version 1: eight fixed study stages with notes, quizzes, a talk and mentor approvals | "far too basic", and not what they wanted |
| Websites only | Too narrow |
| Separate web, games, Python and network "workshops" with fixed lesson blocks | "too constrained" |
| The child writing most of the code | The AI should do the heavy lifting |
| Mentors approving each step | Mentors track and steer |

## 2. How it works

1. **Define the project.** A form: the idea, what it must do, what would make it amazing, what they enjoy, age, and experience.
2. **The AI plans.** Pieces to build, each paired with one concept worth learning. The child sees a simple path and can change it.
3. **Learn a concept**, however suits this child.
4. **Show they understand**, usually through questions about their own project.
5. **Get the reward.** The AI builds the piece. The child plays with it, sees the concept in the code, and asks for changes.
6. **Repeat.** The AI rewrites the unbuilt part of the plan whenever it makes sense.

### Fixed rules, enforced by code and not by the prompt

- **Teach before asking.** No question on a concept until it has been explained and shown in at least three blocks, one of them code or a demo. No written answers until two are right.
- **Known question types.** Every question is one of the types in `skills/questions.md`, filled in with the child's project.
- **Learn first, then build.** No build until the child has got two questions on the concept right and the AI has judged that they understand it. Asking nicely doesn't skip it. Changes to something already built are allowed.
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
| `crates/server/src/run.rs`, `run.html` | The sandbox page and its security policy. The script in `run.html` goes in front of every project |
| `crates/server/src/{kid,mentor}.rs` | What each side can ask for |
| `crates/server/src/{db,auth}.rs` | Storage and logins |
| `crates/server/src/ai/` | `claude.rs` talks to the API, `demo.rs` and `demo.html` are the scripted game, `mod.rs` is what both must do |
| `skills/teacher.md` | **The most important file.** How the AI teaches, approved by the owner. `teacher-format.md` is how its replies work, kept apart so the style can be edited safely |
| `app/src/lib/sandbox.ts` | Adds time checks to loops, runs projects, and test-runs builds |
| `app/src/kid/`, `app/src/mentor/` | The screens. `kid/Tester.svelte` runs new builds out of sight |
| `app/e2e/` | `sandbox.spec.ts` tries hostile and broken projects, `club.spec.ts` the whole flow, `desktop.mjs` the real desktop app |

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
- **Import maps need Safari 16.4,** so 3D projects won't work on older iPads.
- **TypeScript 7** doesn't work with `svelte-check` yet. Stay on 5.9.
- **Playwright** is pinned to 1.63.0 to match one machine's installed browser. Elsewhere, run `npx playwright install chromium` once.
- **`Client::from_env()` succeeds without a key.** `Claude::ready()` checks properly at startup.
- **Python in the page:** the `pyodide` npm package loaded in about 2 seconds under Node here and is about 13 MB. It has no extra packages such as numpy.
- **Claude SDK:** stream anything over 21,333 `max_tokens`. Check `stop_reason` before using a reply.
- **The API key in cloud sessions:** Claude Code's secure key form refuses Anthropic's own address. Run real-AI tests on the owner's computer, or let them add an environment variable and accept that commands in the session can read it.
- **iPad, Mac and Windows apps** can't be built on Linux. Android can, but needs `dl.google.com`.

## 8. Open questions for the owner

1. Which computers and tablets does the club have?
2. Where will the server run, and who looks after it?
3. How much can it spend per child each month? There's no real cost data yet.
4. Where is the club? Consent and children's privacy law depend on it.
5. What are the ages? The plan assumes 11 to 14, but the form takes any age.
