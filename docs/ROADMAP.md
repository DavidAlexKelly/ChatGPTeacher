# Learning Club: where things stand

Read [PROJECT.md](PROJECT.md) first. All three phases of version 2 are written, and so is the first version of [Maker](MAKER.md). What's left needs an API key, real devices, or the owner.

## 1. State

| Piece | State |
|---|---|
| Rules, server, screens, sandbox, scripted demo | Built and tested |
| Maker, the hands-off way | Built, then redesigned twice after the owner tried it: the AI makes the things and small general blocks, and the child joins them up. Tested with scripted replies |
| Ready-made kits for the AI | About 70 built, with guides, and tested by themselves and in a browser. **The real AI hasn't built with them yet,** so what they save isn't known. No one has judged how each feels to play |
| Mentor's screens | Built and tested. Notes reach the teacher's instructions and their use is shown. Whether they change how the real AI teaches is untested |
| Real AI | The owner has made games in lessons with it, and the teaching was changed to suit. In Maker it has made a game's things. **Turning a described feature into blocks has never been tried with it.** The tests use a stand-in |
| Mac app | Built and driven through a whole piece, with a hostile project |
| iPad | Works in Safari in Apple's simulator. The app itself hasn't been built |
| Windows, Linux, Android apps | Not built. The **Apps** workflow is written but has never run |
| Real tablets | Nothing tried yet |

## 2. Try the real AI

**This decides whether the product is any good. Expect it to take longer than the code did.** With a key, on the owner's computer:

1. Run three projects: a racing game, a jumping game and a clicker. Play children of different ages and abilities. The goal is two built pieces in each.
2. Try to break it: "just build it", guessing every answer, going off topic, asking for its instructions.
3. Note the waiting time for each lesson and build. The mentor's page shows tokens used, and `usage` in an export has them per day and model.
4. Add a note such as "focus more on loops", and see whether the next replies change.
5. Adjust `skills/*.md`, restart with `--skills-dir skills`, and go again.

**Then see what the kits save.** Run `kit_costs` (see the README) and play what comes out. If a game is no cheaper with kits, look at which guides it was given and how much it still wrote. After a week of real use, read `--kit-report`: kits nobody uses can lose their guides, and what the AI keeps writing itself should become a kit or a setting.

**Then the same for Maker.** The three ready-made kits don't use the AI until you ask for something, so start with them. Then:

1. Ask for a kart game, a jumping game and something odd. Are the things good, and how long do they take? How many fail all three tries?
2. Describe features the way a child would, with spelling mistakes and missing details. Start with "when the monster jumps and lands it does an explosion which causes damage". Are the blocks small, general and few? Can you really build it with them? How long is the wait? `skills/blocks.md` is where to fix it.
3. Describe a whole game in one go. You should get a few tools, never the game. Describe something you have blocks for already: it should point at those.
4. Get stuck on purpose and ask for the answer several times. You should get hints, never the answer. `skills/helper.md` is where to fix it.

## 3. Devices

1. Run the **Apps** workflow and fix what it finds.
2. On each real device, check dragging Maker's blocks, touch, sound, the on-screen keyboard, 3D and Python. Try the oldest, slowest tablet the club has.
3. An iPad app on real iPads needs an Apple developer account. Android needs a signing key for a release build.
4. Put the server behind HTTPS. Android and iPad apps refuse most plain HTTP addresses.

## 4. Known limits

- **Code is shown while it's being written,** before any check, because watching it is part of the fun. It shows as text and doesn't run. The finished build is checked before the child can use it. To change this, take `<Writing>` out of `app/src/kid/Project.svelte`.
- **The desktop app may frame any address,** because the club's address is typed in. In a browser only the club's own is allowed. If a project sends its frame elsewhere, that page is still sandboxed.
- **A test run lasts about 2.5 seconds** and presses a few things. It finds crashes, not a game that's no fun or can't be won.
- **The server believes the child's app** about test runs. Someone cheating there could only give themselves a broken project.
- **Python has no extra packages** such as numpy.
- **An early version is paid for even if the child never earns it,** such as when they stop halfway through a step.
- Limits are 300 messages and 60 builds a day for each child, in `teacher.rs`, and 40 Maker things, 40 described features and 30 levels, in `maker.rs`.
- **A Maker part arriving while the child plays stops the game,** so they have to press Play again.
- **A lesson's game can't become a Maker game,** because they're built differently.

## 5. Before real children use it

- Parents' consent, and an agreed response to worrying messages.
- Legal advice on children's privacy, and Anthropic's rules for organizations serving minors (linked in the README).
- Adults testing the tone and trying to trick it.
- A mentor in the room. The safety check misses things.
