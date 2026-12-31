# Skills

Each file tells one part of the AI how to behave, in plain English. Edit them freely: no code needs to change.

| File | Who reads it |
|---|---|
| `teacher.md` | The teacher: how to teach. **The most important file** |
| `teacher-format.md` | The teacher: how to fill in its reply. Change this only together with `crates/core/src/course.rs` |
| `questions.md` | The teacher: the types of question it can ask, and how to fill them in. Change the examples freely. A new type also needs adding to `crates/core/src/course.rs` |
| `kits.md` | A guide to each of the ready-made systems in `app/kits` that games are built from: one line that the builder always sees, and the rest only when it's needed. Every example in it is run by the tests. |
| `kit-picker.md` | Choosing which of those guides the builder needs for one piece. |
| `builder.md` | The builder, which writes the demos and the project |
| `checker.md` | Checks every reply before the child sees it |
| `build-checker.md` | Checks everything the builder makes before the child sees it |
| `kit.md` | Maker: chooses which things a child's game needs |
| `parts.md` | Maker: makes one thing and its looks. Two finished ones are added to the end of it. Change the format only together with `app/kits/maker.js` and `crates/core/src/maker.rs` |
| `blocks.md` | Maker: splits a feature a child describes into small, general blocks, and writes their code. The blocks written by hand in `crates/server/src/kits/blocks.json` are added to the end of it. What the code can use must match `app/kits/maker.js`, and the rules must match `crates/core/src/tools.rs` |
| `levels.md` | Maker: lays out a level from what a child describes, using their own things. Change the format only together with `crates/core/src/level.rs` and `app/kits/maker-level.js`. The library of ready-made things is added to the end of it from `crates/core/src/assets.json` |
| `level-picker.md` | Maker: goes over a level first with a small, cheap model. It chooses what the level maker sees of the library, and makes small changes by itself |
| `tweaks.md` | Maker: changes a thing's colours, or what it bumps into, with the same small model. Everything else goes to `parts.md` |
| `helper.md` | Maker: gives hints, and orders new things |
| `maker-checker.md` | Maker: checks things, code and hints before the child sees them |
| `safety.md` | Screens what the child writes |
| `fallback.md` | Pre-written messages for when no checked reply is available |

To try changes, start the server with `--skills-dir skills` and restart it after editing. Without that option the server uses the copies built into it.

The files shape tone and teaching. The fixed rules, such as teaching before asking and learning before building, are enforced by `crates/core` whatever these files say.
