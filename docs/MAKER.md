# Maker: the hands-off mode

Status: **built, and redesigned twice after the owner tried it with the real AI.** It passes its tests with scripted AI replies. **The step that turns a described feature into blocks has not been tried with the real AI,** and no child or real tablet has tried any of it. "Maker" is a working name that children never see.

## 1. The idea

A child says what game they want. **The AI makes only the things in it and how they look.** It then makes small blocks for what those things can do. The child decides what happens, by joining them up. When they want more, they describe a feature and get the blocks it needs, **never the finished feature**.

> **Child:** I want a game with a giant monster.
>
> *The AI makes a monster and a player. Press Play and nothing happens, because nobody has said what should.*
>
> **Child:** When the monster jumps and lands, it does an explosion which causes damage.
>
> *Four blocks arrive: "[who] jumps with power 11", "[who] is on the ground", "explosion at [who]" and "take 10 health from [who]".*
>
> *Joining them up is the child's job: when does it jump, how will the game know it landed, and who is close enough to be hurt?*

| | Lessons | Maker |
|---|---|---|
| Who leads | The teacher | The child |
| Who puts the game together | The AI | The child |
| Questions and marking | Yes | None |
| Help | Always there | Only when asked for |
| Good for | Meeting an idea for the first time | Using ideas freely |

They sit side by side. A child picks "Teach me while we build" or "Make it my way".

### How it got here

1. **First, each thing had its own special blocks** and its own section to put them in. The owner hit a bug where a block was refused in its own section, and asked for something simpler.
2. **Then there were no special blocks.** Children wrote effects in free text and the AI turned them into code. The owner tried it and changed their mind.
3. **Now blocks are back, but general ones.** A block says "[who] jumps", not "monster jumps", so it works for anything, in any place, on one board with no sections.

Games made in either earlier version still open and play. Words written in the second one keep running as grey blocks marked with a pencil.

## 2. The rule everything depends on

**The AI gives the tools. The child builds the feature.**

A block does one small thing and never decides when. "Take 10 health from [who]" takes it, even below 0. What happens at 0 is for the child to say. Otherwise a child could describe a whole game and never meet an `if`.

`crates/core/src/tools.rs` holds the AI to this. It turns down a block that:

- has a logic word in it, such as "when", "if", "and" or a key
- names a thing in the game, instead of having a slot for it
- has more than 9 words or 4 slots
- is the same as one the child has already.

The checker AI looks for the same thing in what the code does. A feature brings at most 6 new blocks.

## 3. The blocks

They're listed in `app/src/maker/blocks.json`, which the app, the server and the tests all read.

| Drawer | Blocks |
|---|---|
| When | the game starts, A touches B, key pressed, while key held, key let go, tapped, stops touching, a check becomes true, every few seconds, all the time, a new one is made |
| If | if A is touching B, if key is held, if a check is true, compare two numbers, if A is near B, or else if, or else, and, or, not, chance |
| Actions | **the blocks the AI made**, each thing's own moves, say, show on screen, wait, win, lose |
| Variables | **what the game remembers**, such as health of [who], set and change, and sums, random, seconds since the start, join |
| Repeat | a number of times, until, while, for each |
| My blocks | name a stack and use it as one block |

- **A name means all of them.** With four skyscrapers, "Skyscraper: crumble" brings down all four. Inside an `if` or a `when` it means the ones that made it true: "if Monster is within 5 steps of Skyscraper" brings down any that are near, and only those. Checks on numbers work the same way. With two things in one block, such as "move Slime towards Hero", every slime moves, each to its nearest hero. A "not" about one kind of thing is asked of each one, but "not touching" means none are.
- **Distance in "within 5 steps" is measured between edges,** so a big monster right beside a tower counts as near.
- **An `if` can stand by itself.** With a touch or their own check it runs once each time that becomes true. With a key it runs for as long as the key is held.
- **Newly made blocks appear in a New drawer at the top,** along with any they had already that suit what they described.

## 4. From a description to blocks

1. The child presses "+ Describe a feature" and writes what they want.
2. The AI sees their things, their blocks and what the game remembers. It splits the feature into small pieces, makes a block for each one that's missing, and points at the ones they have already. If it can't tell what they mean, it asks.
3. The server holds each block to the rules, then the checker AI reads it all. Nothing unchecked reaches the child.
4. The app rehearses each block out of sight, with every kind of thing in every slot. It must do something you can see or count. What breaks goes back to the AI, up to three tries, and a block that never works is left out.
5. The blocks join the child's own for good. Nothing on their board changes.

**A new game starts with a few** (5 to 8), chosen to suit the idea. The ready-made kits have theirs already, from the 30 written by hand in `crates/server/src/kits/blocks.json`. The AI sees those as examples.

**If a block breaks while playing,** it's marked, and "Mend it" asks the AI for better code. Its slots stay the same, so nothing built with it falls apart. A block that isn't used can be put away.

`skills/blocks.md` is where to change how features are split up.

**Show as code** shows everything as JavaScript, with what's inside each block they used.

### Variables

A child makes a variable from the Variables drawer or tab. It has a name, holds a number, text, or yes or no, and belongs to the whole game or to each of one thing. Its value comes from one of two places:

- **Set by blocks.** It has a start, and blocks change it.
- **Worked out.** The child lists steps, such as "how many Slime", then "step 1 × Level", then "if … then 14 or else step 2". Each step can use what the steps above it gave, and shows its answer straight away. The last one is the variable's value. It's always up to date, and blocks can only read it. This is modelled on [variable transformations](https://www.palantir.com/docs/foundry/workshop/variable-transformations/) in Palantir's Workshop. Left out are the ones for types a game here doesn't have: dates, places on a map, lists and structs.

The steps are listed in `app/src/maker/steps.json`, which the app and the server both read. There's no random step, because its answer would change each time it was read.

What the AI's blocks keep, such as health, is listed too, under "From your blocks". The child can change where those start and whether they're on screen. The AI is told about the child's variables, so its blocks count with the same ones. It can't use any that are worked out, or that aren't numbers.

A variable that's in use can't be deleted, and one that needs itself is turned down.

### Changing a thing, and making a level

Neither of these ever does the child's job. A look can't bring a move, and nothing in a level does anything.

**A thing.** Tap it and write under its name: "give it wings", "only its feet should touch". The AI sends the whole thing again. The server refuses it if any move is missing or new, and the app tests it as it does a new thing. The look before is kept, and one button swaps the two.

- What it bumps into is its `size`, or up to 8 boxes in `touch`: the two posts of an arch, or a trunk without its leaves. A button draws them in the picture.
- Colours the child picked go along with the request. After it, the new look's own colours count.
- A new move clears the look before, as swapping back would lose the move.

**A level.** Describe one, or a change to the one there is. The AI sends plain data: land, painted surfaces, water, solid pieces, things from the library, scenery, and where the child's own things go. `crates/core/src/level.rs` says what's allowed. Every thing in the game must be in it, unless the child asked to leave it out, and it can't bring new ones. `app/kits/maker-level.js` draws it and says how high the land is, the same way in 3D, from the side and from above.

**From above,** the library's things are drawn at a slant (`fromAbove`), so a person isn't a dot and a sign isn't a line. The ground isn't slanted, so what's solid is still just where a thing stands. Each picture is made from the same shapes as in 3D, and kept.

- Tall things are made shorter, or they'd cover everything behind them. Castles, mazes and rooms are hardly slanted, as things go inside.
- Farther things are drawn first. What a child's thing is behind goes see-through, so theirs are never lost.
- Bridges, rugs and anything very low always go under a child's things.
- What the child's own things look like is up to their `draw`, which is straight down, as they turn all the way round.

- **The library** has over 2,300 kinds of thing: buildings, trees, animals, people, vehicles, furniture, food and so on. The AI names one, with a size and colours, and a function builds it from simple shapes. About 200 stand alone in `app/kits/maker-assets.js`, some with styles. The rest are in families, such as leafy trees or bikes, where one function makes many different shapes. That's far less for the AI to write. The child never sees the library, only what comes out of it.
- **What the library hasn't got,** the AI builds itself in the level's `custom`, out of the same shapes. It's drawn and bumped into like the rest.
- To add to the library, add a row to a family in `maker-nature.js`, `maker-places.js`, `maker-rides.js`, `maker-things.js` or `maker-life.js`, or write another `add(...)` in `maker-assets.js`. Then run `UPDATE=1 node --test test/assets.test.mjs` in `app`. That writes `crates/core/src/assets.json` again, which the server checks levels against and shows to the AI. A name can't be taken away or changed, as saved levels use it.
- The library is a file of its own, which a game only loads when its level has something from it. The engine is loaded by every game, so keep `maker-assets.js` out of it: `maker-level.js` fetches it.
- **A small, cheap model looks at each level first** (`skills/level-picker.md`), with the whole list.
  - It picks the kinds that suit, and the large model sees only those, the basics (`BASICS` in `level.rs`) and whatever the level has already. It also notes what the library doesn't seem to have. The large model decides what's ready-made and what's custom.
  - If they want something small and clear, such as "make it night", it makes the change itself. That's checked like any other level. If it's no good, or it isn't sure, the large model does it from the level as it was.
  - If it fails, the large model gets the whole list.
- **Changes are sent as changes.** `Edits` in `level.rs` has what to take out, by number, and what to add. The server puts the whole level together again. When a try is turned down, the next one is changes to that try.
- **A thing's looks work the same way.** The small model can change its `colours`, `solid`, `falls` and `touch` (`skills/tweaks.md`), and never its code. Anything else goes to the large one, which sends edits to the text of the thing.
- The list is kept ready for an hour. `library()` in `level.rs` writes it as briefly as it can, with one line for each family, and a test says so if it grows past 62,000 letters.
- A slope that rises more than 1.6 for each step along is a wall. Steps up to 0.35 can be walked up.
- It goes in once, when the child isn't playing. The level before is kept, with where everything was.
- After that everything can be dragged as always. The land and scenery only change by describing.

## 5. What else is on the screen

- **Tap a block to try it.**
- **Blocks glow as they run,** so they can see which path an `if` took.
- **Drag things to place them,** or add another.
- **On-screen buttons appear for the keys they use,** so it plays on a tablet.
- **Ideas** are goals, not steps: "Make the slime take away some health".
- **Help** looks at their blocks and what just happened, and gives a hint. It never gives the finished answer and can't change their blocks.
- **Ask for a new thing,** or for one to look different or gain a move, such as whirling round. If blocks would do it, they get blocks or a hint instead.
- **Undo, automatic saving and save points.** On a phone the areas take turns.

## 6. How it works underneath

| Where | What |
|---|---|
| `app/kits/maker.js` | The engine: runs and rehearses blocks, keys, touching, copies, camera, sound, 2D and 3D, all inside the sandbox |
| `app/src/maker/` | The child's screens. `Features.svelte` is where they describe a feature, `BlockTester.svelte` rehearses what comes back |
| `crates/core/src/maker.rs` | What valid things and games look like |
| `crates/core/src/tools.rs` | What a valid made block is |
| `crates/core/src/variables.rs` | What a valid variable is, and how it's told in words. `app/src/maker/variables.ts` has the same rules for the app |
| `crates/core/src/old.rs` | Opens games from the first version |
| `crates/server/src/maker.rs` | Kits, saving, making blocks, asking for things, help |
| `crates/server/src/kits/` | The ready-made kits and hand-written blocks, which are also the examples the AI copies from |
| `app/kits/maker-level.js` | Levels: the land, solid pieces, water and scenery, in every view |
| `app/kits/maker-assets.js` | The library a level is built from. `maker-nature.js`, `maker-places.js`, `maker-rides.js`, `maker-things.js` and `maker-life.js` hold its families, and `maker-shapes.js` what they share |
| `crates/core/src/level.rs` | What a level may have in it |
| `crates/core/src/assets.json` | The list of what's in the library, written by `app/test/assets.test.mjs` |
| `skills/kit.md`, `parts.md`, `levels.md`, `blocks.md`, `helper.md`, `maker-checker.md` | Choosing things, making and changing them, laying out levels, making blocks, hints, and checking |
| Database | `makes`, `parts`, `asks` (features described), `tools` (blocks made), `make_saves`, `talk`, `part_jobs`, and `words`, which only older games use |

**A thing** is a small file with a model or drawing, its size, and up to 4 moves of its own that change its looks, such as a cone wobbling. It's tested before the child gets it: left alone, it must do nothing. **Things and made blocks are silent.** The child adds every sound with the `play [sound] sound` block, which has 48 to pick from. The sounds are in `app/kits/audio.js` and the menu is in `app/src/maker/blocks.json`. If it moved by itself there'd be nothing left to make. It can also have a feel, such as a boat's, chosen by the AI. The same "move forward" block then sets off gently and slides on, and goes just as far.

**Blocks** are saved as plain data and the engine reads them directly. That's why they can glow, change while the game plays, and never freeze the app. Only what's inside a made block is code.

**[Blockly](https://github.com/RaspberryPiFoundation/blockly)** draws the blocks. We save them in our own format, so it can be swapped.

## 7. Mentors, safety and cost

- **Mentors see** the game, its blocks, each feature they described and the blocks that came back, what else they asked for, the hints they got, and which ideas they've used.
- **Safety:** everything a child writes is checked like a message to the teacher. Code only gets what the instructions list, and runs in the sandbox.
- **Cost:** the AI is paid for when making things, giving help, and making blocks. Playing costs nothing. Each child can describe 40 features and 30 levels a day. A changed look counts as one of their 40 things.
- **Ready-made kits** start instantly and cost nothing until they ask for something.

## 8. What could go wrong

| Risk | What we do |
|---|---|
| A block that is the whole feature | The rules in section 2, and the checker |
| Too many blocks to find anything | At most 6 at a time, a New drawer, and unused ones can be put away |
| Blocks arrive and the child doesn't know what to do | A question to think about comes with them, and the helper gives hints |
| Code that goes wrong | The rehearsal, three tries, then it's left out, and the ones that work still come |
| Child stares at an empty screen | A few blocks to start with, ideas, small kits |
| Fiddly blocks on a tablet | **Still to test on real ones** |
| 3D is slow on old tablets | Limits on detail and copies |

Research on children using AI with Scratch-like tools found the same tension. In [Scratch Copilot](https://faculty.washington.edu/ajko/papers/Druga2025ScratchCopilot.pdf), a study of 18 children aged 7 to 12, they adapted or rejected the AI's suggestions to keep control of their projects. [ChatScratch](https://arxiv.org/pdf/2402.04975) deliberately gives only a skeleton of the code. I found no study of AI-made blocks like these, so we should watch real children use it.

### Not in it yet

- Turning a lesson's game into a Maker game. They're built differently inside.
- Drawing their own pictures or uploading files.
- Multiplayer, or sharing with other children.
