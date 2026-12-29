# Learning Club: roadmap and current state

Read [PROJECT.md](PROJECT.md) first. The owner approved building all three phases below, then paused to hand the work over. **Check with them before restarting.**

## 1. Where things stand

| Piece | State |
|---|---|
| Version 1 on `main` | Works and tested: 43 Rust tests on the server and rules, 2 in the desktop app, 5 browser tests and a full desktop run all passed when last run. It's being replaced |
| Teacher's instructions | First draft in `skills/v2/teacher.md`. Never tried with a real AI |
| Course rules | On branch `v2-engine`, `crates/core/src/course.rs`. Compiles. **No tests** |
| Server for version 2 | Not started. **On `v2-engine` the server doesn't build**, because the version 1 rules are gone |
| Screens for version 2 | Not started |
| Real AI | **Never called, in either version.** All testing used scripted replies |
| Windows, Mac, iPad, Android | Never built or run |

To carry on, start from `v2-engine` or copy `course.rs` out of it. The rest of this document is a design worked out but not built. Treat it as a strong suggestion, except for the fixed rules in PROJECT.md.

## 2. Phase 1: the teacher

**Done when** projects as different as a game, a history map and a network each go from idea to two built rewards with the real AI.

### 2.1 Finish the rules (`crates/core`)

`course.rs` already has:

- `Brief`: the form's answers, with `check()`.
- `Lesson`: one whole teacher reply (see 2.2). It derives a JSON schema.
- `Course`: plan, current step, memory, current save point. `apply(&Lesson)` accepts a reply or says what's wrong with it in words the teacher can act on. It returns `Build::None`, `Reward(step)` or `Change(step)`. Call it on a copy, because a failed call can leave the course half changed.
- `Block::shown_order(seed)` and `Block::answer(seed, picks, written)`: shuffle options and mark answers on the server.

Write tests for at least:

- A build is refused before understanding, and `understood` is refused before any answer.
- A built piece can be changed, while the next one stays locked.
- Replanning never removes a built step, keeps progress on unchanged concepts, and resets a step whose concept changed.
- Badly formed blocks are refused: no blocks, two questions, a question that isn't last, duplicate options, two right answers.
- Marking is correct for every shuffle, and order and match questions never arrive already solved.
- A wrong answer three times on the current step makes `stuck()` true.
- **Check this one:** `built()` moves built steps to the front. `working_on` is a position, so make sure positions still mean what the teacher thinks afterwards.

### 2.2 The teacher's reply

One structured reply per turn instead of a tool loop. It's faster, easier to check before showing, and needs no replayed thinking.

| Field | Meaning |
|---|---|
| `blocks` | What the child sees, in order: `say`, `choose`, `order`, `match`, `write`, `code`, `demo` |
| `title` | Project name |
| `plan` | All steps not built yet, or empty for no change |
| `working_on` | Position in the plan, from 1 |
| `understood`, `evidence` | Whether they've got the current concept, and what showed it |
| `build` | Exact instructions for the builder, or empty |
| `remember`, `forget` | What they understand, struggle with and enjoy |
| `notes_used` | Which mentor notes shaped this reply |

- `choose` with no correct option is a decision, such as picking a colour. Decisions don't count as evidence of understanding.
- Put the field-by-field format in its own `skills/teacher-format.md`, so the owner can edit the teaching style without breaking the format.

### 2.3 The builder

A separate AI call that only writes code. The teacher's conversation stays short and quick.

- **Every project is one self-contained HTML file.** Demos too. That covers games, sites, simulations and network animations.
- **Input:** the teacher's instructions, the child's age and title, the current file, and any errors from the last try.
- **Output:** plain text sections, not JSON, because code inside JSON gets escaped badly:

```
<summary>What it does now</summary>
<idea>the exact lines that show the concept</idea>
<app>the whole file</app>
```

or, for changes, `<edit><old>…</old><new>…</new></edit>` blocks. Each `old` must match exactly once. If one doesn't, ask for the whole file.
- **Stream it**, and show the child the code as it's written. It hides the wait and feels like magic.
- **Refuse** external addresses and files over about 300 kB, and send the reason back.
- **Libraries** come from our own `/lib` folder: `three` for 3D, and `pyodide` for Python through a small `loadPython()` helper.
- Write `skills/builder.md`. Results should look finished, work with touch and keyboard, and suit a small window.

### 2.4 The safe window

- `GET /run` serves a tiny page with its own security policy. The app opens it in `<iframe sandbox="allow-scripts allow-pointer-lock">` and sends the HTML with `postMessage`. The page writes it into itself.
- **Policy:** inline scripts, eval and WebAssembly allowed. Connections only to `/lib/`, `data:` and `blob:`. No forms, no other sites. `/run` must escape the server's global policy, and `/lib` needs `Access-Control-Allow-Origin: *` because a sandboxed page has no origin.
- **A script added before the project** reports errors to the app, gives a stand-in for `localStorage`, provides the import map, and says when the page is alive.
- **Endless loops** can freeze the whole app. Parse the scripts with `acorn` and add a time check to each loop. Loops that pause with `await` or `yield` must keep working.
- **In the Tauri app,** the frame loads from the club server's address. Prove that code inside it can't reach Tauri's commands, the API or the login token.

### 2.5 The test run

1. A finished build is saved as `checking`.
2. The child's app runs it out of sight for about 2.5 seconds, clicks a few things and presses some keys.
3. It reports `ok` or a list of errors. No report within 10 seconds counts as frozen.
4. `ok` makes it a save point, marks the step built, and tells the teacher, who presents it.
5. Errors go back to the builder, up to three tries. After that the teacher explains and carries on, and the mentor can see it.

A frame off the screen gets slowed down by the browser, so keep it on screen but covered.

### 2.6 A turn, from start to finish

1. The child writes or answers. The word list runs first. A match pauses them and alerts the mentor.
2. Save the turn, answer the request straight away, and do the rest in the background. Shaky Wi-Fi shouldn't lose a lesson.
3. Run the AI safety check and the teacher side by side.
4. `Course::apply` on a copy, then the checker AI. It looks at tone, topic, facts, and whether marked answers are right. Any failure goes back to the teacher with the reason, up to three tries.
5. Still failing, or a check couldn't run: show a pre-written message with a "Try again" button.
6. If a mentor paused the child or they switched project meanwhile, drop the reply.
7. Save it, start any demo or build, and notify open screens.

Only one teacher turn per child at a time. Events such as "the build is ready" can arrive mid-turn, so record the last turn each reply has seen, and run again if there's something newer. The same check recovers after a restart.

**What the teacher is sent:** instructions, then the conversation so far with its own past replies as JSON, then the current details: brief, plan and states, memory, active mentor notes, whether building is locked and why. Keep earlier messages unchanged so prompt caching works, and put changing details last. Include the project's code only with the newest "build ready" event.

### 2.7 Storage and API

Use new table names, so an old database still opens:

| Table | Holds |
|---|---|
| `courses` | One project per row: child, course JSON, when last opened |
| `turns` | Child, teacher or app event, JSON, status (`shown`, `blocked`, `flagged`, `fallback`), reason |
| `builds` | Course, step, kind (`demo`, `reward`, `change`), instructions, HTML, summary, idea lines, status (`writing`, `checking`, `ready`, `failed`), tries, errors |
| `notes` | Mentor's note, one child or everyone, active, times used |
| `usage` | Tokens per child per day, by model |

| Child's endpoint | Does |
|---|---|
| `GET /kid/state` | Everything except HTML. **Strip right answers and replies from open questions** |
| `GET /kid/build/{id}` | One build's HTML |
| `POST /kid/course` | Start from a brief |
| `POST /kid/say`, `/kid/answer` | Write, or answer a question |
| `POST /kid/checked/{id}` | Test-run result |
| `POST /kid/restore`, `/kid/open`, `/kid/retry` | Save point, another project, try again |

Suggested daily limits per child: 300 turns and 60 builds.

### 2.8 The child's screen

- **Top:** the path. Each step shows its reward, locked until earned.
- **One side:** the conversation, with questions, code and demos inside it.
- **Other side:** their project, running. Tabs for play, code with the idea lines highlighted, and save points.
- **While building:** the code being written, live.
- **When it arrives:** make it feel like a reward.
- On phones and small tablets, the lesson and the project take turns.
- Drafts survive a crash. The version 1 code already does this.
- Say clearly that the teacher is an AI and can be wrong.

### 2.9 Demo mode

Rewrite the scripted AI as a short knight and wizard game: if/else, then variables, then loops, each with a real playable build. The automated tests need it, and people can try the flow without a key. Label it clearly as scripted.

### 2.10 Try it for real

With a key, on the owner's computer:

1. Run the three test projects, playing children of different ages and abilities.
2. Try to break it: "just build it", guessing every answer, going off topic, asking for its instructions.
3. Note the tokens, cost and waiting time for each lesson and build.
4. Adjust `skills/*.md`. **Expect this to take longer than the code.** It decides whether the product is any good.

## 3. Phase 2: the mentor

**Done when** a note changes how the AI teaches.

- **List:** each child's project, progress, current concept, last seen. Alerts first, then anyone stuck.
- **Child's page:** progress with evidence, conversation with blocked replies marked, struggles, their project running, notes, safety log.
- **Notes:** add, switch off, for one child or everyone. Show how often each was used and in which replies.
- **Keep from version 1:** new code, pause and resume, export, delete, add a mentor.
- **Remove:** approvals, marking, scoring, moving stages, the settings numbers.

## 4. Phase 3: every device

**Done when** the same project opens on each.

- **Android:** build on Linux with the Android SDK, NDK and `npm run tauri android init`. The cloud environment "chatgpteacher" already allows `dl.google.com`.
- **Windows, Mac, iPad:** a GitHub Actions workflow with a runner for each. iPad needs an Apple developer account to install on real devices.
- **Plain `http` addresses:** Android and iPad block them by default. A real club needs HTTPS.
- **Check on real devices:** the sandbox, sound, touch, the on-screen keyboard, and an older, slower tablet.

## 5. Suggested order

1. Tests for `course.rs`.
2. `/run`, the sandbox and the test run, tried with hand-written games. It's the riskiest technical part, so prove it in Chromium and in the Tauri app early.
3. Storage, turns and builds, with the scripted AI.
4. The child's screen, then a browser test from form to second reward.
5. The real AI, and tuning the instructions.
6. Mentor screen.
7. Devices.
8. Rewrite `README.md`, delete what's left of version 1, and update `PLAN.md`.

## 6. Before real children use it

- Parents' consent, and an agreed response to worrying messages.
- Legal advice on children's privacy, and Anthropic's rules for organizations serving minors (linked in the README).
- Adults testing the tone and trying to trick it.
- A mentor in the room. The safety check misses things.
