# Learning Club: where things stand

Read [PROJECT.md](PROJECT.md) first. All three phases of version 2 are written. What's left needs an API key, real devices, or the owner.

## 1. State

| Piece | State |
|---|---|
| Rules, server, screens, sandbox, scripted demo | Built and tested |
| Mentor's screens | Built and tested. Notes reach the teacher's instructions and their use is shown. Whether they change how the real AI teaches is untested |
| Real AI | **Never called.** The requests are checked against a stand-in for the API only |
| Mac app | Built and driven through a whole piece, with a hostile project |
| iPad | Works in Safari in Apple's simulator. The app itself hasn't been built |
| Windows, Linux, Android apps | Not built. The **Apps** workflow is written but has never run |
| Real tablets | Nothing tried yet |

## 2. Try the real AI

**This decides whether the product is any good. Expect it to take longer than the code did.** With a key, on the owner's computer:

1. Run three projects: a game, a history map and a network. Play children of different ages and abilities. The goal is two built pieces in each.
2. Try to break it: "just build it", guessing every answer, going off topic, asking for its instructions.
3. Note the waiting time for each lesson and build. The mentor's page shows tokens used, and `usage` in an export has them per day and model.
4. Add a note such as "focus more on loops", and see whether the next replies change.
5. Adjust `skills/*.md`, restart with `--skills-dir skills`, and go again.

## 3. Devices

1. Run the **Apps** workflow and fix what it finds.
2. On each real device, check touch, sound, the on-screen keyboard, 3D and Python. Try the oldest, slowest tablet the club has.
3. An iPad app on real iPads needs an Apple developer account. Android needs a signing key for a release build.
4. Put the server behind HTTPS. Android and iPad apps refuse most plain HTTP addresses.

## 4. Known limits

- **Code is shown while it's being written,** before any check, because watching it is part of the fun. It shows as text and doesn't run. The finished build is checked before the child can use it. To change this, take `<Writing>` out of `app/src/kid/Project.svelte`.
- **The desktop app may frame any address,** because the club's address is typed in. In a browser only the club's own is allowed. If a project sends its frame elsewhere, that page is still sandboxed.
- **A test run lasts about 2.5 seconds** and presses a few things. It finds crashes, not a game that's no fun or can't be won.
- **The server believes the child's app** about test runs. Someone cheating there could only give themselves a broken project.
- **Python has no extra packages** such as numpy.
- Limits are 300 messages and 60 builds a day for each child, in `teacher.rs`.

## 5. Before real children use it

- Parents' consent, and an agreed response to worrying messages.
- Legal advice on children's privacy, and Anthropic's rules for organizations serving minors (linked in the README).
- Adults testing the tone and trying to trick it.
- A mentor in the room. The safety check misses things.
