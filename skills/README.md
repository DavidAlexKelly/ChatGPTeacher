# Skills

Each file shapes how the AI behaves in one part of the app. Edit them freely: they are plain text, and no code needs to change.

- To try changes, start the server with `--skills-dir skills` and restart it after editing. Without that option the server uses the copies built into it.
- `base.md` is added to every coaching skill.
- The `## Safe questions` list in each skill is what a kid sees when the AI is unavailable, or when the checker turns down a reply twice. Each list needs at least one line starting with `- `.
- Skills shape tone and behavior only. Which skill is active, how big a hint may be, and when a stage unlocks are decided by code in `crates/core`.
