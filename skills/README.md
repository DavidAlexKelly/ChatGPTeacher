# Skills

Each file tells one part of the AI how to behave, in plain English. Edit them freely: no code needs to change.

| File | Who reads it |
|---|---|
| `teacher.md` | The teacher: how to teach. **The most important file** |
| `teacher-format.md` | The teacher: how to fill in its reply. Change this only together with `crates/core/src/course.rs` |
| `questions.md` | The teacher: the types of question it can ask, and how to fill them in. Change the examples freely. A new type also needs adding to `crates/core/src/course.rs` |
| `builder.md` | The builder, which writes the demos and the project |
| `checker.md` | Checks every reply before the child sees it |
| `build-checker.md` | Checks everything the builder makes before the child sees it |
| `safety.md` | Screens what the child writes |
| `fallback.md` | Pre-written messages for when no checked reply is available |

To try changes, start the server with `--skills-dir skills` and restart it after editing. Without that option the server uses the copies built into it.

The files shape tone and teaching. The fixed rules, such as teaching before asking and learning before building, are enforced by `crates/core` whatever these files say.
