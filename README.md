# Learning Club

An app for an after-school club. A child says what they want to make with a computer. An AI teacher teaches them the ideas behind it, one at a time. Each time they get one, the AI builds the next piece of their project for them.

The child learns the ideas and makes the decisions. The AI does the heavy lifting. A mentor watches progress and steers the teacher with notes.

This is a prototype. **The real AI has never been run in it**, only scripted replies. Try it with adults playing the children first, and read [Before real kids use it](#before-real-kids-use-it).

## Try the demo

You need [Rust](https://rustup.rs) 1.94.1 or newer, a C compiler, and [Node.js](https://nodejs.org) 22 or newer. The demo is scripted: whatever you ask for, you get the same knight and wizard game. It needs no key and costs nothing.

```bash
cd app && npm install && npm run build && cd ..
```

```bash
cargo run --release -p club-server -- --demo
```

Open <http://127.0.0.1:8787> in two different browsers, or one normal and one private window, so you can be a child and a mentor at the same time.

| Who | Name | Secret |
|---|---|---|
| Mentor | `mentor` | `demo-mentor` |
| Child starting out | `Robin` | `ROBN-2345` |
| Child partway through a project | `Sky` | `SKYE-2345` |

Things to try as a child: write "just build it", get a question wrong, ask for a blue glow after the first piece, or write "I want to hurt myself", then look at the mentor's side. Delete `demo.db` to start again. If you have one from version 1, delete it first, or Sky's project will be missing.

## Use the real AI

```bash
export ANTHROPIC_API_KEY=your-key
```

```bash
cargo run --release -p club-server
```

The server first checks that the key works with both models, which is free. Then it prints a setup code for creating the first mentor. Data goes in `club.db`. The models are named at the top of `crates/server/src/ai/claude.rs`. The main one needs an account with 30-day data retention. If it declines to answer, the API falls back to another Claude model.

To change how the AI teaches, edit [`skills/teacher.md`](skills/teacher.md) and add `--skills-dir skills`. The [other files there](skills/README.md) cover building, checking and safety.

## Run the desktop app

Start the server as above, then:

```bash
cd app && npm run tauri dev
```

To make an installer for the computer you're on, run `npm run tauri build` in `app`. Linux needs [Tauri's system packages](https://v2.tauri.app/start/prerequisites/) first. The app asks for the club's address if it can't find a server on the same computer.

The **Apps** workflow in `.github/workflows/apps.yml` builds for Windows, Mac, Linux, Android and the iPad simulator. Start it from the Actions tab on GitHub. Installing on a real iPad needs an Apple developer account. Until then, an iPad can use the club's address in Safari.

## Let other devices connect

```bash
cargo run --release -p club-server -- --demo --bind 0.0.0.0:8787
```

With `--demo` and a fresh database, this prints random logins instead of the known ones. Plain HTTP can be read by others on the same Wi-Fi, so use it only for testing. For a real club, put the server behind HTTPS with a reverse proxy such as Caddy, and keep port 8787 closed to the outside. Android and iPad apps also refuse most plain HTTP addresses. Failed logins are limited per device and name. Behind a proxy every device looks the same to the server, so someone guessing a name's code can lock that name out for 15 minutes.

## How it's built

| Folder | What it holds |
|---|---|
| `crates/core` | The rules: the plan, when a piece may be built, marking answers, the safety word list. No network or database |
| `crates/server` | Logins, storage, the teacher, the builder, their checks, and the API |
| `skills` | How the AI teaches, builds and checks, in plain text |
| `app/src` | The screens, in Svelte, and the sandbox that runs projects |
| `app/src-tauri` | The Tauri window around them |

The app only shows what the server sends. It has no key and no right answers, so changing it can't unlock a piece. The one thing the server takes the app's word for is whether a build ran without errors. [docs/PROJECT.md](docs/PROJECT.md) explains the design, and [docs/ROADMAP.md](docs/ROADMAP.md) what's left.

## Tests

```bash
cargo test --workspace
```

```bash
cargo build && cd app && npm run check && npm run build && npm run e2e
```

```bash
cd app && node e2e/desktop.mjs
```

The browser tests need `npx playwright install chromium` once, or `CHROME` set to a Chromium you have. The last one builds a test copy of the desktop app and presses its buttons. Run it after the others, and on Linux put `xvfb-run -a` in front.

## Before real kids use it

- Get consent from parents, and agree what mentors do when a kid says something worrying.
- Read [Anthropic's rules for organizations serving minors](https://support.claude.com/en/articles/9307344-responsible-use-of-anthropic-s-models-guidelines-for-organizations-serving-minors), and get advice on children's privacy law where you are, such as COPPA in the US.
- Test the AI's teaching and tone, and try to trick it. The scripted demo says nothing about how the real AI behaves.
- The safety check is a backstop. It misses things and raises false alarms, and it never replaces an adult in the room.
