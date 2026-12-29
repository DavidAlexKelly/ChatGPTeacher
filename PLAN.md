# Learning Club: plan for version 2

Status: draft for approval. The code in this repo is still version 1, an eight-stage study journal. This plan replaces it.

## 1. Goal

A child picks something they want to make in computer science. An AI teacher plans the whole project with them, then teaches them everything they need while they build it.

- **The child directs it.** They choose the project, agree the roadmap, and can change direction at any time.
- **Everything is taught through their project.** A lesson on events is about *their* map or *their* game.
- **The child writes the parts that matter.** The AI shows, asks, checks and supplies the boring setup.
- **The AI is tightly controlled.** It fills in fixed lesson blocks. It doesn't get a blank chat window.

Assumed age: 11 to 14, with no coding experience needed.

## 2. What children can make

Any computer science project is welcome. What varies is how much the app can run and check by itself. It does that through **workshops**:

| Workshop | Good for | How it runs |
|---|---|---|
| Web | Sites, apps, interactive maps, React | Live preview inside the app |
| Games | 2D games | Same preview, plus a game library |
| Python | Simulations, algorithms, data, simple AI, code-breaking | Python running inside the app |
| Network lab | How the internet works, routing, protocols, defending a network | Pretend devices and cables, with packets the child can watch |

A project can use several. A multiplayer game might use Games and the Network lab.

**When an idea is too big or doesn't fit,** the teacher doesn't refuse. It asks what the child cares about most and offers a first version that gets there. Someone who wants to make the next Minecraft might start with a small block world they can dig in.

**When a project needs outside tools,** such as Unity, Roblox Studio or a circuit board, the teacher says plainly that it can't check that work. The child can build the ideas in a workshop first.

## 3. How a project runs

### Step 1: Define it

A form with fixed questions:

- What do you want to make?
- Who is it for, and what will they do with it?
- What are the three most important things it must do?
- What would make you proud of it?
- What have you made before, and what do you already know?
- How much time do you have each week?

The teacher may then ask up to three follow-up questions, with suggested answers to tap.

### Step 2: Agree the roadmap

The AI writes a full roadmap from start to finished project:

- **Milestones.** Each ends with something that works and can be shown to someone.
- **Skills.** What each milestone teaches, and which skills depend on others.
- **Pieces.** The files and features that get built, and who writes each one: child or AI.

The child sees it as a map. They can ask why something is there, reorder it, drop parts, or add their own. Code checks that no skill is used before it's taught.

Example, for a site showing history with changing borders:

| Milestone | It works when | Main skills |
|---|---|---|
| 1. A map on screen | A world map appears in the preview | HTML, CSS, how a page loads |
| 2. Click a country | Its name appears | JavaScript, functions, events |
| 3. Save it properly | There's a history of changes to go back to | Versions, Git, GitHub |
| 4. Tidy into components | Same site, built from parts | React, components, state |
| 5. Travel in time | A slider changes the borders | Data, loading files, `useEffect` |
| 6. Things that happened | Events appear for the chosen year | Lists, filtering, finding good sources |
| 7. Put it online | A friend can open it | Hosting, how the web works |

### Step 3: Learn and build

The AI writes each lesson shortly before it's needed. It knows the project, the child's code, what they got wrong, and the mentor's notes. Writing every lesson upfront would be slow, and out of date by the second week.

### Step 4: Finish a milestone

The child shows it working, explains one part in their own words, and answers a few questions on older skills. Then they choose what's next: carry on, take a side quest, or change the plan.

## 4. What a lesson is made of

The AI chooses and fills these blocks. The app draws them, so every lesson looks good and nothing unexpected appears.

| Block | What the child sees |
|---|---|
| Explain | A short idea, linked to their project |
| Quiz | Choose, order, match or predict, with feedback on each answer |
| Watch it built | Code that types itself out, explained line by line, with pause and replay |
| Try it | A live demo to click and play with |
| Your turn | They write or change code in their own project, and tests check it |
| Fix it | Broken code to repair |
| Network scene | Devices and packets to step through or rewire |
| Real-world step | Something outside the app, such as making a GitHub repository, with a checklist |
| Explain it back | They teach it in their own words |

A typical lesson runs: explain, quiz, watch it built, try it, your turn, explain it back. It should take 10 to 20 minutes.

**Example, in milestone 5 of the history site:**

1. **Explain:** when the year changes, the site has to fetch different borders.
2. **Quiz:** which tool runs code *after* something changes? The feedback says why `useEffect` fits here, and why a plain click handler suited the country clicks in milestone 2.
3. **Watch it built:** a `useEffect` appears line by line on a tiny two-year map.
4. **Try it:** drag the slider and watch the borders load.
5. **Your turn:** add it to their own site. The tests check that the borders change.

### Keeping the child in charge

- **"I know this":** skip any lesson by passing a short challenge.
- **"Show me" or "Let me try":** see the demo first, or attempt it first.
- **Side quests:** optional lessons on things they got curious about.
- **Ask anything:** questions are open at any moment. The teacher knows the lesson and their code.

### Making sure they learn, not just watch

- The demo always solves a *similar* problem. The child writes the version for their own project.
- Help on "your turn" grows with each real try: a question, a pointer, a small example, and finally the answer with a fresh variation to do alone.
- Older skills come back in later quizzes, especially ones they got wrong.

## 5. Checking what the AI writes

| Risk | Protection |
|---|---|
| A demo doesn't work | The app runs every demo and model answer in a hidden sandbox first. If one fails, the error goes back to the AI to fix. After two failures that block is replaced, and the mentor sees it |
| The tests are wrong | Tests must pass on the model answer and fail on the starting code |
| A quiz answer is wrong | A second AI check answers each question without seeing the key. If they disagree, the question is dropped |
| Made-up facts, such as history dates | Project data comes from real sources the child finds or the mentor approves, never from the AI's memory |
| Off topic or unsafe | The safety checks from version 1 stay |

The server holds quiz answers and marks them. Code tests run on the child's device, so a determined child could fake one. That's acceptable here, because nothing depends on cheating them.

## 6. The mentor's screen

Mentors track and steer. They don't approve each step.

- **Progress:** where each child is on their roadmap, and when they were last active.
- **Questions:** what they've been asking the teacher, grouped by topic.
- **Where they're stuck:** skills they keep getting wrong, steps with many tries, lessons abandoned.
- **Their project:** open and run it at any point.
- **Notes to the teacher:** for one child or everyone, such as "spend longer on functions", "she loves football, use it in examples" or "we're visiting a museum next week, tie it in".

Notes shape lessons that haven't started yet, and can suggest roadmap changes that the child agrees to. The mentor sees which lessons used each note. Notes can't switch off safety rules.

Alerts for worrying messages stay, along with pause, export and delete.

## 7. Safety

- **Sandbox:** children's and AI-written code can't reach the internet, their login, the server or the device's files. Runaway code gets stopped.
- **Libraries:** they come from a fixed list that ships with the app.
- **Security projects:** taught as defence, inside the Network lab or on the child's own code only.
- **GitHub needs users to be 13 or older.** Younger children use the app's built-in save points and learn the same ideas. Older ones can connect GitHub when they reach that lesson.
- **Personal details:** nicknames only, and they're never sent to the AI. The form asks children not to include names, schools or addresses.

## 8. How it's built

**Kept from version 1:** Rust server, logins, database, live updates, safety checks, AI connection, desktop app and its tests.

**Replaced:** the eight stages, the child's screens, most mentor screens, and the AI's instruction files.

**New parts:**

| Part | Job |
|---|---|
| Planner | Turns the form into a roadmap |
| Lesson writer | Writes the next lesson as blocks in a strict format |
| Teacher | Answers questions and gives feedback on tries |
| Checker | Reviews quizzes, tone and safety |
| Skill record | What each child knows, how sure we are, and when to revisit it |
| Project store | Their files, with a save point at every step |
| Code editor and sandbox | Works on computers and tablets |
| Workshops | One each for web, games, Python and networks |

Python was tested for this plan: it starts in about two seconds on our build machine and adds roughly 13 MB before compression. The app loads it only for projects that use it.

## 9. Build phases

| Phase | What gets built | Done when |
|---|---|---|
| 1. Prove the teaching | Project form, roadmap, lesson writer, Web workshop, real AI. Rough screens | A new coder completes milestone 1 of the history map. Roadmaps for a game, a simulation and a network project also look right |
| 2. Full experience | Finished design, questions, growing help, skill record, save points, roadmap changes | A child can go from idea to finished web project |
| 3. Mentor screen | Progress, questions, stuck points, notes to the teacher | A note visibly changes the next lesson |
| 4. Python workshop | Simulations, algorithms, data | A simulation project completes a milestone |
| 5. Games workshop | Game library, sprites, sound | A game project completes a milestone |
| 6. Network lab | Devices, cables, packets, faults | A network project completes a milestone |
| 7. All devices | Windows, Mac, iPad, Android | The same project opens on each |

Children can define any project from phase 1, but it can only be taught once its workshop exists.

Phase 1 needs an Anthropic API key. Scripted replies can't show whether the lessons are any good, which is the biggest unknown.

## 10. Biggest risks

| Risk | What we do |
|---|---|
| Lessons are dull or too hard | Test with a real beginner in phase 1, before building more |
| Projects take months and children give up | Something visible in the first lesson, and every milestone works by itself |
| Running costs | Measure the cost of a full lesson in phase 1, then set a daily limit per child |
| Waiting for lessons to be written | Prepare the next one while the child does the current one |
| Four workshops is a lot | Build one at a time, sharing the same lesson blocks |

## 11. Not in this version

3D games, native phone apps, running real servers for children's projects, sharing between children, and subjects outside computer science.
