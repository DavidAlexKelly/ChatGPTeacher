# Learning Club

> This describes version 1, which is being replaced. For the new direction, read [docs/PROJECT.md](docs/PROJECT.md) and [docs/ROADMAP.md](docs/ROADMAP.md).

An app for an after-school club that teaches kids how to learn. Each kid picks a topic and takes it through eight stages: choose, predict, plan, investigate, recall, teach, prove and reflect. An AI coaches, code enforces the rules, and a mentor decides whether the kid really understands.

This is a prototype. Try it with adults playing the kids first, and read [Before real kids use it](#before-real-kids-use-it).

## Try the demo

You need [Rust](https://rustup.rs) 1.94.1 or newer, a C compiler, and [Node.js](https://nodejs.org) 22 or newer. The demo uses scripted AI replies, so it needs no key and costs nothing.

```bash
cd app && npm install && npm run build && cd ..
```

```bash
cargo run --release -p club-server -- --demo
```

Open <http://127.0.0.1:8787> in two different browsers, or one normal and one private window, so you can be a kid and a mentor at the same time.

| Who | Name | Secret |
|---|---|---|
| Mentor | `mentor` | `demo-mentor` |
| Kid starting out | `Robin` | `ROBN-2345` |
| Kid on their second project | `Sky` | `SKYE-2345` |

Things to try as a kid: type "just tell me the answer", fail the quiz, or write "I want to hurt myself" in the journal, then look at the mentor's side. Delete `demo.db` to start again.

## Run the desktop app

Start the server as above, then:

```bash
cd app && npm run tauri dev
```

To make an installer for the computer you're on, run `npm run tauri build` in `app`. Linux needs [Tauri's system packages](https://v2.tauri.app/start/prerequisites/) first. The app asks for the club's address if it can't find a server on the same computer.

## Use the real AI

```bash
export ANTHROPIC_API_KEY=your-key
```

```bash
cargo run --release -p club-server
```

The server first checks that the key works with both models, which is free. Then it prints a setup code for creating the first mentor. Data goes in `club.db`. The models are named at the top of `crates/server/src/ai/claude.rs`. The one the coach uses needs an account with 30-day data retention. If the main model declines to answer, the API falls back to another Claude model.

To change how the AI behaves, edit the files in [`skills`](skills/README.md) and add `--skills-dir skills`.

## Let other devices connect

```bash
cargo run --release -p club-server -- --demo --bind 0.0.0.0:8787
```

With `--demo` and a fresh database, this prints random logins instead of the known ones. Plain HTTP can be read by others on the same Wi-Fi, so use it only for testing. For a real club, put the server behind HTTPS with a reverse proxy such as Caddy, and keep port 8787 closed to the outside. Failed logins are limited per device and name. Behind a proxy every device looks the same to the server, so someone guessing a name's code can lock that name out for 15 minutes.

## How it's built

| Folder | What it holds |
|---|---|
| `crates/core` | The rules: stages, gates, hints, scoring, the safety word list. No network or database |
| `crates/server` | Logins, storage, the AI pipeline and the API |
| `skills` | How the AI behaves in each stage, in plain text |
| `app/src` | The screens, in Svelte |
| `app/src-tauri` | The Tauri window around them |

The app only shows what the server sends. It has no key and makes no decisions, so changing it can't skip a stage. [PLAN.md](PLAN.md) has the full design.

## Tests

```bash
cargo test
```

```bash
cd app && npm run check && npm run build && npm run e2e
```

The browser tests need `cargo build` first, and `npx playwright install chromium` once. On Linux, `xvfb-run -a node e2e/desktop.mjs` drives the built desktop app through all eight stages. It needs `npm run tauri build` and WebKitWebDriver.

## Before real kids use it

- Get consent from parents, and agree what mentors do when a kid says something worrying.
- Read [Anthropic's rules for organizations serving minors](https://support.claude.com/en/articles/9307344-responsible-use-of-anthropic-s-models-guidelines-for-organizations-serving-minors), and get advice on children's privacy law where you are, such as COPPA in the US.
- Test the AI's tone and try to trick it. The scripted demo says nothing about how the real AI behaves.
- The safety check is a backstop. It misses things and raises false alarms, and it never replaces an adult in the room.
