# Learning Club: plan for version 2

Status: built, and tested with scripted replies. **The real AI has not taught or built anything yet**, so whether it teaches well is still open. See [docs/ROADMAP.md](docs/ROADMAP.md) for what's left.

## 1. The idea

A child says what they want to make in computer science. An AI teacher teaches them the concepts behind it, one at a time. Each time they understand one, the AI builds the next piece of their project as the reward.

The child learns the ideas and makes the decisions. **The AI does the heavy lifting.**

> **Child:** I want to make a game.
>
> **Teacher:** Let's do it. In your game, players could pick a knight or a wizard. How would the computer know which one to show?
>
> *A short lesson on if/else, using their characters. The child answers a few questions and decides what each character can do.*
>
> **Teacher:** You've got it. Watch this.
>
> *The AI builds a real character select screen with their knight and wizard. The child plays it, then sees where their if/else lives in the code.*

By the end they have a finished game, far beyond what they could have coded alone, and they understand the ideas inside it.

## 2. How it works

1. **Define the project.** A short form: what they want to make, what it should do, what would make it amazing, their age, and what they already know.
2. **The AI makes a plan.** It works out what has to be built and which concepts are worth teaching along the way, then pairs them up. The child sees it as a simple path, and can change it.
3. **Learn a concept.** The AI teaches it however suits this child and this project.
4. **Show they understand.** Usually questions about their own project. If they don't get it yet, the AI tries another way.
5. **Get the reward.** The AI builds that piece for real. The child plays with it, sees the concept in the code, and asks for changes.
6. **Repeat** until it's finished. The AI rewrites the rest of the plan whenever it makes sense.

There's no fixed lesson plan, lesson length or list of topics. A 9-year-old making a pet game and a 14-year-old simulating a virus get completely different teaching.

## 3. What the AI can do

The AI runs the lesson as a conversation, choosing from these in any order:

| What | How it works |
|---|---|
| Ask | A question of a known type, filled in with their project: what a word means, data types, predict, fill the gap, spot the bug, order, what would change, a new situation, explain |
| Show code | Code that types itself out, with explanations |
| Show a demo | Anything interactive: an animation, a mini game, packets crossing a network |
| Build | Adds to or changes the child's real project |
| Update the plan | Adds, removes or reorders steps |
| Remember | Notes what this child understands, struggles with and enjoys |

Demos and projects are both small programs the AI writes, shown in a safe window in the app. That one window covers websites, games, simulations, algorithms and pictures of networks, so there are no separate modes to build. Python can run in it too.

The quality comes from the AI's instructions and what it knows about the child. A first draft is in [`skills/teacher.md`](skills/teacher.md).

**What the AI is given each time:** age, ability, the project and its code, the plan, what the child has understood or got wrong, what they enjoy, recent conversation, and the mentor's notes.

## 4. What stays fixed

The AI decides how to teach. The app enforces only these rules:

- **Teach before asking.** The first question on a concept comes only after it has been explained and shown. The first questions are ones to tap. Writing comes later.
- **Learn first, then build.** Building stays locked until the child has got two questions on the concept right and the AI has judged that they understand it. Asking nicely doesn't skip it.
- **It has to work.** The app test-runs everything the AI builds before the child sees it. Errors go back to the AI to fix.
- **Nothing gets lost.** Every build makes a save point the child can go back to.
- **Computer science only.** Other topics are steered back to the project.
- **Safety.** Messages are checked, worrying ones alert the mentor, and code runs in a sandbox with no access to the internet, logins or files.

## 5. The mentor's screen

For tracking and steering, not approving:

- **Progress:** the plan, what they've built, and what they understand.
- **Conversation:** what they're asking the AI about.
- **Going wrong:** concepts they keep missing, with the AI's own view of why.
- **Notes to the teacher:** such as "focus more on loops" or "we're doing space at school, work it in". The AI uses them from its next reply onwards, and the mentor can see how.
- **Safety:** alerts, pause, export and delete.

## 6. Building it

**Kept from version 1:** server, logins, database, live updates, safety checks, AI connection and desktop app.

**Replaced:** the eight stages, the child's screens, most of the mentor's screens, and the AI's instructions.

| Phase | What gets built | Done when |
|---|---|---|
| 1. The teacher | Form, plan, lessons, tools and the safe window, with the real AI and a finished child's screen | Test projects as different as a game, a history map and a network each go from idea to two built rewards |
| 2. The mentor | Progress, conversation, problems, notes to the teacher | A note changes how the AI teaches |
| 3. Every device | Windows, Mac, iPad, Android | The same project opens on each |

Phase 1 needs an Anthropic API key, because the teaching is the product and only the real AI can show whether it's good.

## 7. Risks

| Risk | What we do |
|---|---|
| Children click through questions to get the reward | The AI asks for reasons, varies its questions, and brings old concepts back later |
| It feels like the AI's project, not theirs | The child decides how each piece looks and behaves before it's built, and can ask for changes |
| The AI teaches something wrong | A second AI check on questions and explanations. Demos must run |
| Big projects get too complex for the AI to change safely | Small steps, test runs and save points |
| Cost and waiting | Measure both in phase 1. Prepare builds while the child is learning |
