# Learning Club app: build plan

Status: phases 1 to 5 are built. Phases 6 to 8 are next. See [README.md](README.md) to run it.

## 1. Goal

An app for an after-school club that teaches kids how to learn. Each kid picks a topic and takes it through eight stages. The AI coaches, code enforces the rules, and a person judges whether the kid really understands.

**The prototype is done when** several kids can work at once on separate devices, each can go from stage 1 to stage 8, and a mentor can see, approve and override everything.

**Assumptions**

- Ages 10 to 13, 6 to 10 kids, one or two mentors
- Internet access during sessions
- English only

**Principles**

1. The process is the curriculum. The topic is the vehicle.
2. The AI does less over time.
3. Code enforces rules. Prompts only shape tone and behavior.
4. The AI never unlocks a stage. Mastery is proven live, with the AI off.

## 2. Architecture

```
 Tauri app (kid or mentor)              Rust server
 iPad, Android, Windows,     HTTPS      - logins and roles
 Mac, Linux                 <------>    - stage engine and gates
 - screens                              - AI pipeline and safety checks
 - saved drafts                         - SQLite database
 - login token                          - API key
                                              |
                                              v
                                        Claude API
```

The app never holds the API key, talks to the AI or decides a gate. A kid who modifies the app still can't skip a stage.

| Part | Choice | Why |
|---|---|---|
| App wrapper | Tauri 2 (stable; version 3 is still alpha) | One codebase for tablets and computers, small download |
| Screens | Svelte 5, TypeScript, plain CSS | Fast on weak hardware, easy to style |
| Server | Rust with Axum | Light, fast, strict types for the rules |
| Database | SQLite | One file, simple to back up and delete |
| AI | Official Anthropic Rust SDK | Built-in mock for tests. It is in beta, so pin the version |
| Live updates | Server-sent events | Simple one-way updates for the mentor view |

### Project layout

```
crates/core/      stage engine, gates, hint ladder, scoring (no network or database)
crates/server/    API, logins, database, AI pipeline
app/              Svelte screens
app/src-tauri/    Tauri wrapper
skills/           one plain-text file per AI skill
```

`core` has no outside dependencies on the network or database, so every rule can be tested quickly and in isolation.

### Where the server runs

- **Prototype:** on your computer, in demo mode or with a key.
- **Club:** a small cloud server with HTTPS. School Wi-Fi often blocks devices from reaching a mentor's laptop.

## 3. Stages and gates

| Stage | Active skill | Needed to move on |
|---|---|---|
| 1. Choose | `question-coach` | A question in the kid's words, and **mentor approval** |
| 2. Predict | `prediction-prompter` | 3 things they know, 2 guesses, confidence ratings |
| 3. Plan | `plan-critic` | 2 or more sources, a method, one revision, and **mentor approval** |
| 4. Investigate | `socratic-hints` | 5 or more notes in their own words, 1 AI claim checked elsewhere |
| 5. Recall | `quizmaster`, no chat | A predicted score, then 70% or more on a closed-notes quiz |
| 6. Teach | `confused-student` | Main ideas explained, 3 follow-up questions answered |
| 7. Prove | None. AI is off | **Mentor scores** a live talk and Q&A |
| 8. Reflect | `reflection-coach` | A written reflection and one change for next time |

- Falling short sends the kid back to the specific gaps. There is no "fail" screen.
- Code can count notes but can't tell whether they are really the kid's own words. Code compares notes with what the AI said, and likely copies don't count until reworded. The mentor sees which ones.
- The AI marks open quiz answers against a rubric. Mentors can see and change any mark.
- Thresholds are settings, not fixed values. Mentor overrides are logged with a reason.

## 4. What happens to each message

1. **Safety check.** A possible disclosure or crisis pauses the chat, tells the kid to talk to their mentor, and alerts the mentor.
2. **Rule check.** Has the kid made an attempt? Which hint level is allowed?
3. **Tutor reply.** Uses the current stage's skill and only the data that stage needs.
4. **Checker.** A second AI call looks for given-away answers, unsuitable content and doubtful facts.
5. **Result.** Show the reply, rewrite it once, or use a safe pre-written question.

- Replies appear all at once because they are checked first. The app shows a "thinking" state.
- If the AI or the checker is unavailable, the kid gets a pre-written prompt. An unchecked reply is never shown.
- Text from kids is treated as content, never as instructions to the harness.

**Models:** Claude Opus 5.6 for tutoring, Claude Haiku 5.5 for checking. Rough guess of $1 to $2 per kid per session, to be measured. Opus 5.6 requires 30-day data retention by the provider.

## 5. Learning features

- **Hint ladder:** question, small hint, bigger hint, then a similar worked example. Each step needs a new attempt.
- **Plain facts allowed:** side questions get direct answers when they aren't the learning goal.
- **Confidence chart:** predicted versus actual quiz scores over time.
- **Spaced review:** sessions open with older questions, including from past projects.
- **Fading support:** project two allows fewer hints and more kid-led planning.
- **Journal:** the AI can read it but never write in it.

## 6. Screens

**Kid:** login, stage map, one workspace per stage with chat beside it, journal, progress.

**Mentor:** live overview of all kids, kid detail with full transcript (including blocked replies and why), approvals, scoring rubric with suggested questions, settings, export and delete.

**Design rules**

- Tablets first, then laptops. Phones work but aren't the focus.
- Large touch targets, readable type, keyboard and screen-reader support, reduced-motion support
- Friendly without being babyish
- System fonts and light animation, so old devices stay smooth

## 7. Privacy and safety

- Kids sign in with a nickname and a mentor-issued code. No real names, emails or photos.
- Names are not sent to the AI provider, though kids may type personal details in chat.
- Codes expire and are rate-limited. Mentor passwords are stored hashed.
- Each kid's data can be exported or fully deleted from the club's database.
- The app clearly says the kid is talking to an AI.

**Before real kids use it:** parental consent, a disclosure procedure for mentors, a review of [Anthropic's rules for organizations serving minors](https://support.claude.com/en/articles/9307344-responsible-use-of-anthropic-s-models-guidelines-for-organizations-serving-minors), and advice on [COPPA](https://www.federalregister.gov/documents/2025/04/22/2025-05904/childrens-online-privacy-protection-rule). Test with adults role-playing kids first.

## 8. Build phases

| Phase | What gets built | Done when |
|---|---|---|
| 1. Rules | Stage engine, gates, hint ladder, scoring | Tests show no stage can be skipped |
| 2. Server | Logins, database, AI pipeline, skills, demo mode | A scripted kid completes all 8 stages through the API |
| 3. Kid screens | All eight stages, journal, progress | A full run works at tablet and laptop sizes |
| 4. Mentor screens | Overview, approvals, scoring, transcripts, settings | A mentor can run two kids at once |
| 5. Desktop app | Tauri wrapper, saved drafts, server address setting | The Linux app completes a full run |
| 6. Real AI | Connect a key, tune skills, "try to trick it" tests | You are happy with tone and resistance to tricks |
| 7. Android | Tablet build, app pinning guide | Runs on a real tablet |
| 8. iPad | Tablet build, Guided Access guide | Runs on a real iPad |

Phases 1 to 5 are the first deliverable. **Demo mode** uses scripted AI replies, so it can be tried without a key or any cost.

## 9. What each platform needs

| Platform | Needs |
|---|---|
| Linux | Can be built in the current cloud environment, once Tauri's system packages are installed |
| Windows, Mac | Built on those systems, or by an automated build service such as GitHub Actions |
| Android | Android build tools from `dl.google.com`, which this environment currently blocks |
| iPad | A Mac with Xcode, plus an Apple developer account (about $99 a year) to distribute it |
| Chromebook | The Android app if the school allows it, otherwise the same screens in a browser |

## 10. Risks

| Risk | Response |
|---|---|
| Tauri's tablet support is newer than its desktop support | Try a bare app on a real tablet early. The screens and server survive a change of wrapper |
| Kids use another AI beside the app | Guided Access or app pinning for quizzes, live questioning in stage 7 |
| Checking makes replies slow | Measure it, keep replies short, lower AI effort where quality holds |
| The checker misses something | Full transcripts, mentor alerts, adult in the room |
| It feels like school | Short AI turns, kid-chosen topics, early trials with a few kids |
| Store review for kids' apps is strict | Install directly on test devices first, submit later |

## 11. Not in the prototype

Voice, images, in-app web browsing, app store release, multiple clubs, parent accounts, offline AI, and legal compliance work.
