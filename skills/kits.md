# Kits

Kits are ready-made systems, already installed. Each one does the hard, invisible work, so you only write what makes this game itself. The child never sees or hears of them: don't mention kits, presets or file names on screen, in comments or in the summary.

## How they all work

```js
import { vehicle } from 'kits/vehicle'
const boat = vehicle({ preset: 'hoverboat', topSpeed: BOAT_SPEED, onHit: splash }) // Or just vehicle('hoverboat').
```

There are five ways to use one. Take the first that's enough.

1. **A preset** gives a feel or a kind of game.
2. **Settings** change it. They win over the preset, and can be changed at any time: `boat.grip = 2`. A power-up is one line.
3. **`parts`** swap how one thing inside works. Yours is given the usual one last, so you can add to it: `parts: { steering: (me, forward, usual) => usual(me, forward) * wobble }`.
4. **Hooks** (`onHit`, `beforeMove` and so on) run your code at set moments. `beforeMove(dt, me)` runs just before it moves: `beforeMove: (dt, me) => { if (me.z < -10 && me.onGround) me.push(0, 6, 0) }`.
5. **Build it from smaller kits** when none fits, such as `physics-2d` or `core`. A close kit with one part swapped is nearly always less work than starting again.

- **Everything is off until the game sets it.** A vehicle doesn't move until `gas` is set, so the core lines decide: `if (goPressed === true) { driveForward() } else { stopKart() }`, with `const driveForward = () => { kart.gas = 1 }`. Never let a kit do what the idea of this piece is about. If the piece is about scoring, write the scoring.
- **Use only what this piece needs.** Leave out a kit, a setting or a hook that belongs to a later piece.
- Call `update(dt)` with seconds, once in every frame. `stage.run((dt) => { … })` gives you `dt`. A kit that has `x`, `y`, `z` and `heading` is only where the thing is. You draw it.
- x is right, y is up, z is towards you, in metres. `heading` 0 looks away (-z) and grows as it turns left, like `rotation.y`. From above in 2D, x is across and z is down. Angles are radians. A steer of 1 is right.
- `walls` are `{ x, z, w, d }` or `{ x, z, r }`, with x and z the middle. `ground` is a height, or `(x, z) => height`.
- Anything of your own goes in `data: { }`, or on the thing itself.
- A wrong setting name when you make one is an error that names the likely right one (not in `first-person`). A wrong one set later does nothing.
- Kits work together: one kit's `ground`, `walls` or `solids` go straight into another's.

## first-person
> Being inside a 3D world: walking, looking, aiming, jumping, running, crouching, swimming, climbing

It does walking, bumping into walls, looking around, the crosshair, and mouse, keyboard and touch controls. You make the world, the things in it and the rules.

```js
import { stage3d, shape, group } from 'kits/stage-3d'
import { firstPerson } from 'kits/first-person'
const PLAYER_SPEED = 6, JUMP_POWER = 8
const stage = stage3d('day')
const world = stage.add(group(shape('box', { size: [60, 1, 60], at: [0, -0.5, 0], color: '#6fbf5b' }), shape('box', { size: [6, 3, 1], at: [0, 1.5, -6], color: '#c98b5a' }))) // Everything solid that stays still.
const robots = [stage.add(shape('box', { at: [4, 1, -4], color: '#ff4488' }))]
const player = firstPerson({ camera: stage.camera, canvas: stage.canvas, world, start: [0, 0, 8], speed: PLAYER_SPEED, jump: JUMP_POWER, onFire: shoot })
function shoot() {
  const hit = player.aimedAt(robots) // { object, point, distance } or null. Only things in the list.
  if (hit) hit.object.scale.setScalar(1.3)
}
stage.run((dt) => player.update(dt)) // It moves the camera too, so don't move it yourself.
```

- It has no presets. Fill `world` first, and call `player.rebuild()` if a wall in it changes. Keep enemies and pickups out of `world`.
- Options: `facing` (radians), `height` (1.7), `gravity` (20), `fireLabel` (what's on the touch button). Off until asked for: `run: 1.6` (times as fast, with Shift), `stamina` (seconds of running), `crouch: 0.5` (C), `jumps: 2`, `fly: true`, `water: [{ x, z, w, d, y }]` with y the top, `ladders: [{ x, z, w, d, y, h }]` against a wall, `bob: 1`, and `onJump`, `onLand(speed)`, `onSwim(inWater)`.
- `player.position` is their feet, `player.moveTo(x, y, z)` puts them somewhere, and `player.heading` is where they look. `running`, `crouching`, `swimming`, `climbing` and `energy` can be read. Set `player.active = false` for a menu or an ending.
- Controls to tell the child: W A S D to move (left and right arrows turn), Space to jump, the mouse to look, click or F to fire. On touch, the left side moves and the right side looks.
- To show what they're holding, add it to `stage.camera`.
- Add its powers one at a time, as pieces ask for them. To stand and look around only, use `speed: 0, jump: 0` and leave out `onFire`.
- When the piece is about inputs, pass `walkAlone: false`, set `goPressed = player.pressing('ahead')` in every frame (also `back`, `left`, `right`, `jump`), and set `player.ahead` and `player.across` from -1 to 1 in the named actions. Space still jumps by itself, unless `jumpAlone: false`: then call `player.leap()`.

## third-person
> Somebody seen from behind in 3D: running, jumping, rolling, gliding, locking on

Presets: adventurer, explorer, sprinter, heavy, sneaker, moon, acrobat.

```js
import { stage3d } from 'kits/stage-3d'
import { thirdPerson } from 'kits/third-person'
import { follow } from 'kits/camera'
import { input } from 'kits/input'
import { rig3d } from 'kits/rigs'
const stage = stage3d('day')
const keys = input({ actions: { jump: { keys: ['Space'], button: '⬆' } } })
const hero = thirdPerson({ preset: 'adventurer', speed: 5 })
const body = rig3d(stage.THREE, { preset: 'person', body: '#e63946' })
stage.add(body.object)
const camera = follow({ camera: stage.camera, target: hero, preset: 'chase' })
stage.run((dt) => {
  hero.move = { x: keys.x, y: keys.y }
  hero.jump = keys.pressing('jump')
  hero.update(dt); body.animate(dt, hero); stage.follow(body.object, hero); camera.update(dt)
})
```

- The game sets `move`, `run`, `jump`, `roll`, `glide` and `view` (the way the camera looks, so “ahead” goes that way; set it from an orbiting camera's `angle`).
- `speed`, `runSpeed`, `jumpHeight`, `jumps`, `rollSpeed` (0 is off), `glideFall` (0 is off), `stamina`, `turn`, `gravity`, `lockOn: thing`. The world: `ground`, `walls`, `platforms: [{ x, y, z, w, h, d }]` to stand on.
- Hooks: onJump, onLand, onRoll, onHit, onTired, beforeMove. Also `push(x, y, z)`, `launch(height)`, `moveTo(x, y, z)`.

## top-down
> Walking about seen from above: free, 4 or 8 ways, square by square, twin-stick, tank

Presets: explorer, retro, grid, twinStick, tank, skater, snail.

```js
import { stage2d } from 'kits/stage-2d'
import { topDown } from 'kits/top-down'
import { input } from 'kits/input'
const stage = stage2d('top'), keys = input()
const walls = [{ x: 4, z: 0, w: 1, d: 5 }]
const hero = topDown({ preset: 'explorer', speed: 5, walls })
stage.run((dt) => {
  hero.move = { x: keys.x, y: keys.y }
  hero.update(dt)
}, () => {
  for (const w of walls) stage.box(w, '#7d5a3c')
  stage.text('🦊', hero, 1.4, { middle: true })
})
```

- `style` is free, 8way, 4way, grid or tank. `grid` moves one square of `cell` metres at a time, for puzzles and old role-playing games. `aim: { x, z }` faces a place while walking another way. `dashSpeed` turns dashing on: set `dash = true` for one frame. `limits: { x: [from, to], z: [from, to] }`.
- `parts: { free: (me, x, z, usual) => … }` decides which squares can be walked on.
- Hooks: onStep (grid only), onBump, onDash, beforeMove. Read `moving`, `heading`, `speedNow`.

## platformer
> Running and jumping seen from the side: slopes, lifts, ladders, wall jumps, dashes, jetpacks

Presets: classic, tight, floaty, heavy, ninja (wall jumps and dashes), frog, ball, jetpack, tiny.

```js
import { stage2d } from 'kits/stage-2d'
import { platformer } from 'kits/platformer'
import { follow } from 'kits/camera'
import { input } from 'kits/input'
const stage = stage2d('side'), keys = input('platform')
const solids = [{ x: 0, y: -0.5, w: 60, h: 1 }, { x: 6, y: 1.5, w: 3, h: 0.5, oneWay: true }, { x: 12, y: 0.5, w: 2, h: 1, bouncy: 6 }]
const hero = platformer({ preset: 'classic', jumpHeight: 3, solids })
const camera = follow({ stage, target: hero })
stage.run((dt) => {
  hero.move = keys.x
  hero.jump = keys.pressing('jump')
  hero.update(dt); camera.update(dt)
}, () => {
  for (const s of solids) stage.box(s, '#5b8c3a')
  stage.text('🐸', hero, 1.6, { flip: hero.facing < 0 })
})
```

- Everything is a box with x, y in its middle. The hero's y is its feet. A solid may also have `oneWay`, `slope` (1 goes up to the right, -1 down), `vx` and `vy` for a lift (you move it, it carries the hero), `bouncy` (metres high), `ice`, `conveyor` (speed), `off`.
- Also `ladders`, `hazards` (these call `onHurt`) and `bottom` (falling below it calls `onFall`). `kits/tiles` makes solids, ladders and hazards from text.
- `speed`, `jumpHeight` (metres), `jumpTime`, `jumps`, `wallJump`, `wallSlide`, `dashSpeed`, `jet`, `fuel`, `air`. The game sets `move`, `jump`, `down`, `up`, `dash`, `fly`.
- `hero.stomps(enemy)` is true when it lands on top, `hero.touches(thing)` when they meet; for these two the thing's `y` is its feet. `launch(height)`, `push(x, y)`, `reset()`.
- Hooks: onJump, onLand, onHurt, onFall, onBump, onDash, onStand, beforeMove.

## runner
> Always moving: lanes, jumping over things, flapping, flipping gravity, side-scrolling shooters

Presets: lanes (3D), jump, flappy, flip, shooter, river.

```js
import { stage2d } from 'kits/stage-2d'
import { runner } from 'kits/runner'
import { input } from 'kits/input'
const stage = stage2d({ y: 4, x: 4 })
const run = runner({ preset: 'jump', speed: 7, onHit: () => { stage.sky = ['#ff8a80', '#ffd6d0'] } })
const keys = input({ preset: 'tap', actions: { jump: { keys: ['Space', 'ArrowUp'] } }, onPress: () => run.press('jump'), onTap: () => run.press('jump') })
stage.run((dt) => run.update(dt), () => {
  stage.box({ x: 4, y: -2, w: 60, h: 4 }, '#6fbf5b')
  for (const t of run.things) stage.text(t.good ? '🪙' : '🌵', t, t.h)
  stage.text('🐕', run, 1.4, { flip: true })
})
```

- The runner stays still and `things` come to it. In `lanes`, they come from -z and `x` is across: draw each at `t.x, t.y, t.z`. In the others they come from the right.
- `press('left' | 'right' | 'jump' | 'duck')`. For the others, `press('jump')` does whatever that style does. For `shooter`, set `move` from -1 to 1. `river` is five lanes: press left and right.
- `parts: { next: (me) => [{ lane, w, h, kind, good }] }` makes what comes next: use `y` instead of `lane` outside `lanes`.
- `speed`, `faster` (each second), `fastest`, `lanes`, `gap`, `lives`, `jumpHeight`, `flap`. Read `distance`, `speedNow`, `collected`, `over`.
- Hooks: onHit, onCollect, onPass, onEnd.

## vehicle
> Anything driven: cars, karts, drifting, trucks, tanks, bikes, hoverboats, boats, sleds, trains

Presets: car, kart, racer, drift, truck, tank, bike, hoverboat, boat, sled, trolley, train, toy.

```js
import { stage3d } from 'kits/stage-3d'
import { vehicle } from 'kits/vehicle'
import { follow } from 'kits/camera'
import { input } from 'kits/input'
import { rig3d } from 'kits/rigs'
const TOP_SPEED = 20
const stage = stage3d('day'), keys = input('drive')
const kart = vehicle({ preset: 'kart', topSpeed: TOP_SPEED })
const body = rig3d(stage.THREE, { preset: 'car', body: '#e63946' })
stage.add(body.object)
const camera = follow({ camera: stage.camera, target: kart, preset: 'chase' })
const driveForward = () => { kart.gas = 1 }, stopKart = () => { kart.gas = 0 }
let goPressed = false
stage.run((dt) => {
  goPressed = keys.pressing('gas')
  if (goPressed === true) { driveForward() } else { stopKart() }
  kart.brake = keys.pressing('brake') ? 1 : 0
  kart.steer = keys.pressing('right') - keys.pressing('left')
  kart.update(dt); body.animate(dt, kart); stage.follow(body.object, kart); camera.update(dt)
})
```

- A kart and a hoverboat differ only in numbers. `grip` 9 holds the road and 1 slides; `hover` is metres off the ground; `bob` rocks; `spinOnSpot` turns while still; `power`, `turn`, `brakes`, `drag`, `reverse`, `bounce`, `lean`, `gravity`. The game sets `gas`, `brake`, `steer`, `boost`, `handbrake`.
- With a road: `parts: { surface: road.surface }`, so grass slows it. Or `surface: () => ({ grip: 0.2, name: 'ice' })`. Hills: `ground: land.ground`. A train: `rail: road`.
- It has `x`, `y`, `z`, `heading`, `roll`, `pitch`, `speed` (metres a second), `slide`, `onGround`. `push(x, y, z)`, `reset({ x, z, heading })`.
- Hooks: onHit(wall, howHard), onLand, onSlide, onSurface, beforeMove.

## flight
> Flying in air: planes, jets, gliders, dragons, birds, helicopters, drones, balloons, jetpacks

Presets: plane, jet, glider, paper, dragon, bird, helicopter, drone, ufo, balloon, jetpack.

```js
import { stage3d } from 'kits/stage-3d'
import { flight } from 'kits/flight'
import { follow } from 'kits/camera'
import { input } from 'kits/input'
import { rig3d } from 'kits/rigs'
const stage = stage3d('day'), keys = input()
const plane = flight({ preset: 'plane', topSpeed: 30 })
const body = rig3d(stage.THREE, 'plane')
stage.add(body.object)
const camera = follow({ camera: stage.camera, target: plane, preset: 'chase', distance: 10 })
stage.run((dt) => {
  plane.gas = 1; plane.steer = keys.x; plane.climb = keys.y
  plane.update(dt); body.animate(dt, plane); stage.follow(body.object, plane); camera.update(dt)
})
```

- `style`: `wings` needs speed to stay up, `hover` stays where it's left, `float` only drifts, `flap` falls unless flapped. The game sets `gas`, `steer`, `climb`, `strafe`, and `flap` for one frame.
- `topSpeed`, `slowest`, `turn`, `climbRate`, `bank`, `gravity`, `glide`, `ceiling`, `ground`, `walls`, `wind: { x, y, z }`, `crashSpeed`.
- Hooks: onLand, onCrash, onStall, beforeMove. `height` is how far below the ground is.

## space
> Drifting in space: rockets, landers, orbits, gravity from planets

Presets: rocks, lander, orbiter, fighter, tug.

```js
import { stage2d } from 'kits/stage-2d'
import { space } from 'kits/space'
import { input } from 'kits/input'
const stage = stage2d({ preset: 'space', tall: 30 }), keys = input()
const planet = { x: 0, z: 0, r: 3, pull: 8 }
const ship = space({ preset: 'orbiter', x: 9, planets: [planet] })
ship.orbit(planet) // The right speed to go round it.
stage.run((dt) => {
  ship.steer = keys.x; ship.thrust = Math.max(0, keys.y)
  ship.update(dt)
}, () => {
  stage.circle(planet, planet.r, '#4ea8de')
  stage.line(ship.ahead(5), '#ffffff55') // Where it will drift to.
  stage.text('🚀', ship, 1.6, { middle: true, turn: true })
})
```

- `view: 'top'` uses x and z. `'side'` uses x and y, with `gravity` and `pads: [{ x, y, w }]` to land on. `planets: [{ x, z (or y), r, pull }]`.
- `power`, `turn`, `topSpeed`, `drag`, `fuel`, `softLanding` (fastest safe landing, nose pointing away from the ground), `wrap: { w, h }` to come back on the other side.
- Hooks: onLand, onCrash, onEmpty, beforeMove.

## swim
> Moving in water: fish, divers, submarines, dolphins, ducks

Presets: fish, diver, submarine, jellyfish, duck, dolphin, turtle.

```js
import { stage2d } from 'kits/stage-2d'
import { swim } from 'kits/swim'
import { input } from 'kits/input'
const stage = stage2d({ sky: ['#4cc9f0', '#03396c'], y: -4 }), keys = input()
const fish = swim({ preset: 'fish', speed: 5, bed: -9 })
stage.run((dt) => { fish.move = { x: keys.x, y: keys.y }; fish.update(dt) }, () => stage.text('🐠', fish, 1.2, { middle: true, flip: fish.vx > 0 }))
```

- `view: 'side'` uses x and y; `'3d'` also uses z, with `rise` for up and down and `facing` for the way the camera looks. The water's top is `surface` (0), the bottom is `bed`.
- `speed`, `power`, `drag`, `float`, `air` (seconds of breath), `dashSpeed`, `current: { x, y, z }`, `walls`.
- Hooks: onSplash, onBreathe, onDrown, onBump, onDash.

## ride
> Riding slopes from the side: skateboards, skis, surfing, bikes, tricks, grinding

Presets: skateboard, ski, snowboard, surf, bmx, sledge, marble.

```js
import { stage2d } from 'kits/stage-2d'
import { ride } from 'kits/ride'
import { input } from 'kits/input'
const stage = stage2d({ tall: 16 }), keys = input({ actions: { jump: { keys: ['Space'], button: '⬆' } } })
const hill = (x) => Math.sin(x / 9) * 3 - x * 0.15
const rider = ride({ preset: 'snowboard', ground: hill })
stage.run((dt) => {
  rider.push = keys.x; rider.lean = keys.x; rider.jump = keys.pressing('jump')
  rider.update(dt); stage.x = rider.x + 4; stage.y = rider.y
}, () => {
  const { left, right } = stage.edges, land = []
  for (let x = left; x <= right + 1; x += 0.5) land.push({ x, y: hill(x) })
  stage.fill([...land, { x: right + 1, y: rider.y - 30 }, { x: left, y: rider.y - 30 }], '#eef7ff')
  stage.text('🏂', rider, 1.8, { turn: true })
})
```

- `ground` is `(x) => height`. `rails: [{ x1, y1, x2, y2 }]` to grind on. `lean` spins it in the air. It gives `angle`, `trick`, `score`, `crashed`.
- `topSpeed`, `power`, `slowest`, `jumpPower`, `spin`, `crashAngle` (big is forgiving), `drag`, `points: { spin, grind, air }`.
- Hooks: onJump, onLand, onCrash, onTrick(name, points), onGrind.

## swing
> Swinging on ropes: grappling hooks, vines, webs, bungees, wrecking balls, pendulums

Presets: grapple, vine, web, bungee, wreckingBall, pendulum, yoyo.

```js
import { stage2d } from 'kits/stage-2d'
import { swing } from 'kits/swing'
import { input } from 'kits/input'
const stage = stage2d({ tall: 18, y: 3 })
const hooks = [0, 7, 14, 21].map((x) => ({ x, y: 9 }))
const hero = swing({ preset: 'web', x: -3, y: 4, anchors: hooks, floor: -4 })
const keys = input({ actions: { grab: { keys: ['Space'], button: '🕸️' } }, onPress: () => hero.attach(), onRelease: () => hero.release() })
stage.run((dt) => { hero.move = keys.x; hero.update(dt); stage.x = hero.x }, () => {
  for (const h of hooks) stage.circle(h, 0.3, '#444')
  if (hero.rope) stage.line([hero, hero.rope], '#fff')
  stage.text('🐒', hero, 1.4, { middle: true })
})
```

- `attach()` takes the nearest anchor above within `reach`, or `attach({ x, y })`. `rope` is what it holds. `length`, `stretch` (0 rope, 1 elastic), `pump`, `reel` and `reelSpeed`, `boost` (on letting go), `gravity`, `drag`. The rope is as long as the way to what it holds, unless you set `length`.
- Between ropes it falls freely. Hooks: onAttach, onRelease, onLand.

## track
> Roads to follow: circuits, rivers, rollercoasters, rails, with laps and places

Presets: oval, twisty, figure8, straight, river, hills, coaster, mountain.

```js
import { stage3d } from 'kits/stage-3d'
import { track } from 'kits/track'
import { vehicle } from 'kits/vehicle'
const stage = stage3d({ preset: 'day' })
const road = track({ preset: 'twisty', wide: 9, laps: 3, onLap: (who, lap) => { stage.look(lap % 2 ? 'sunset' : 'day') } })
stage.add(road.mesh(stage.THREE))
const kart = vehicle({ preset: 'kart', ...road.grid(1)[0], parts: { surface: road.surface } })
stage.camera.position.set(0, 60, 60); stage.camera.lookAt(0, 0, 0)
stage.run((dt) => { kart.update(dt); const now = road.follow(kart) })
```

- Your own: `points: [[x, z], [x, z, y], …]`, about 6 to 12, with `closed: false` for one that ends. `size` makes any of them bigger.
- `follow(who)` in every frame gives `{ lap, along, across, on, place, finished, wrongWay, progress }`. A lap counts only when it's gone all the way round. For a lesson about laps, use `at` and `nearest` and let the child's code count.
- `at(metres, across)` gives `{ x, y, z, heading }`. `nearest(thing)` gives `{ along, across, on }`. `grid(count)` is starting places, `beside(every, out, side)` is places for trees and crowds, and `ground` is for hills. In 2D, `draw(stage)`. Hooks: onLap, onFinish.

## rivals
> Computer players: racers that follow a track, and choosing well or badly at anything

Presets: easy, medium, hard, wild, careful.

```js
import { stage2d } from 'kits/stage-2d'
import { track } from 'kits/track'
import { vehicle } from 'kits/vehicle'
import { racer } from 'kits/rivals'
const stage = stage2d({ preset: 'top', tall: 110 })
const road = track('oval')
const cars = road.grid(3).map((at) => vehicle({ preset: 'kart', ...at, parts: { surface: road.surface } }))
const drivers = cars.map((c, i) => racer(c, road, { preset: ['easy', 'medium', 'hard'][i] }))
stage.run((dt) => cars.forEach((c, i) => { drivers[i].update(dt, { others: cars }); c.update(dt) }), () => {
  road.draw(stage)
  for (const c of cars) stage.text('🏎️', c, 4, { middle: true })
})
```

- `racer` sets the car's gas, brake and steer; works with anything from `kits/vehicle`. `skill` 0 to 1, `fair` keeps it close to `player` (given as `update(dt, { player, others })`; 0 is off), `caution`, `mistakes`, `wander`, `dodge`. Hook: onMistake.
- `chooser({ skill })` is for any other game: `choose(list, (item) => howGood)`, `track(now, want, speed, dt)` to move a bat like a person would, and `delay` seconds before it acts.

## stage-3d
> A 3D place ready to fill: picture, light, sky, floor, shadows, fog, weather, quick shapes

Presets: day, sunset, night, space, snow, desert, underwater, indoor, candy.

```js
import { stage3d, shape, group } from 'kits/stage-3d'
const stage = stage3d({ preset: 'sunset', weather: 'leaves' })
const lamp = stage.add(group(shape('cylinder', { size: [0.2, 3], at: [0, 1.5, 0], color: '#333' }), shape('ball', { size: 0.6, at: [0, 3.2, 0], glow: '#ffd166' })))
stage.canvas.addEventListener('pointerdown', (e) => { if (stage.pick(e.clientX, e.clientY, [lamp])) stage.look('night') })
stage.run((dt) => { lamp.rotation.y += dt })
```

- It gives `scene`, `camera`, `renderer`, `canvas`, `sun` and `THREE`, so anything in Three.js still works. `run` draws, so don't call `render`. For no floor, use `floor: ''`.
- `shape(kind, { size, color, at, turn, shiny, glow (a colour), clear (0.3 is mostly see-through), flat })`: box, ball, cylinder, cone, ring, pill, disc, gem, rock, plane. `size` is one number or `[w, h, d]`.
- Settings: `sky`, `horizon`, `floor`, `sun`, `light`, `glow`, `fog: [near, far]` or null, `fov`, `far`, `stars`, `shadows`, `weather` (rain, snow, leaves, bubbles, dust). After changing `stage.sky`, `light` or `fog`, call `stage.look({})`.
- `look('night', 0.02)` in every frame fades to it. `setWeather(name)`, `pick(x, y, things)`, `onScreen(place)` for labels, `follow(mesh, thing)`, `remove(…)`. Hook: onResize.

## stage-2d
> A flat place to draw in metres that fits any window: from the side, from above, or slanted

Presets: side, top, iso, night, space, board.

```js
import { stage2d } from 'kits/stage-2d'
import { input } from 'kits/input'
const stage = stage2d({ preset: 'side', tall: 10, layers: [{ move: 0.3, draw: (pen, s) => s.circle({ x: 6, y: 2 }, 3, '#9ad1a0') }] })
const ball = { x: 0, y: 2, r: 0.8 }
input({ canvas: stage.canvas, onTap: (p) => { if (stage.inside(stage.toWorld(p.x, p.y), ball)) ball.y += 1 } })
stage.run((dt) => { ball.y = Math.max(0.8, ball.y - dt) }, (pen) => {
  stage.box({ x: 0, y: -1, w: 40, h: 2 }, '#6fbf5b')
  stage.circle(ball, ball.r, '#ff595e', '#fff')
  stage.text('Tap it!', { x: 0, y: 4 }, 0.8)
})
```

- `tall` is how many metres fit from top to bottom. The camera is `stage.x`, `y` (or `z` from above) and `zoom`, or use `kits/camera`.
- `box`, `circle`, `text` (emoji too, on its feet from the side and centred from above, or say `middle`), `line(points)`, `fill(points)`, and `at(thing, (pen) => …, { turn, flip, scale })` to draw anything at a thing, in metres with y going down.
- `toWorld(px, py)`, `toScreen(place)`, `edges` (what can be seen), `inside(place, thing)`. `sky` is a list of colours. `pixel: true` keeps it blocky. Hook: onResize.

## input
> Keys, mouse and touch as one: named buttons, a stick, taps, swipes, drags, tilt

Presets: walk, drive (gas, brake, left, right), platform (jump, left, right), shooter (fire), tap.

```js
import { stage2d } from 'kits/stage-2d'
import { input } from 'kits/input'
const stage = stage2d('top')
const keys = input({ canvas: stage.canvas, actions: { dash: { keys: ['Space'], button: '💨' } }, onSwipe: (way) => { word = way } })
let word = 'Swipe!', dashPressed = false
const hero = { x: 0, z: 0 }
stage.run((dt) => {
  dashPressed = keys.pressing('dash')
  hero.x += keys.x * dt * (dashPressed ? 9 : 4)
  hero.z -= keys.y * dt * 4
}, () => { stage.text('🐝', hero, 1); stage.text(word, { x: 0, z: -4 }, 0.6) })
```

- `x` and `y` come from W A S D, the arrow keys or a thumb stick, from -1 to 1, with y up. Buttons are drawn only for touch.
- `pressing(name)` is held now, `pressed(name)` is true once for each press. `pointer` has `x`, `y` and `down`, in dots on the screen.
- `actions: { name: { keys: ['KeyE'], button: '✋', side: 'left' } }`. Use `stick: false` when there's nothing to steer with it. `await useTilt()` from a tap, then read `tilt.x`.
- Your `actions` replace a preset's. Hooks: onPress(name), onRelease(name), onTap({ x, y }), onSwipe('left'…), onDrag({ x, y, dx, dy, from }), onDrop.

## camera
> Watching: behind, above, orbiting, side on, fixed, along a path, shaking, split screen

Presets: chase, close, shoulder, orbit, above, slant, side, fixed, rail, eyes, turntable.

```js
import { stage3d, shape } from 'kits/stage-3d'
import { follow } from 'kits/camera'
import { input } from 'kits/input'
const stage = stage3d(), statue = stage.add(shape('rock', { size: 3, at: [0, 1.5, 0], color: '#cdb4db' }))
const camera = follow({ camera: stage.camera, target: { x: 0, y: 0, z: 0 }, preset: 'orbit', distance: 9 })
input({ canvas: stage.canvas, stick: false, onDrag: (d) => camera.turn(d.dx * -0.01, d.dy * 0.01), onTap: () => camera.shake(0.3) })
stage.run((dt) => camera.update(dt))
```

- In 2D: `follow({ stage, target, smooth, slack: 1, limits: map.limits })`, where `slack` is how far they move before it does.
- `distance`, `height`, `lookUp`, `lookAhead`, `smooth` (big is tight), `spin`, `walls` (the same list as everywhere, with `h` for how high: it comes in close instead of going through). `path` with `along` 0 to 1 for `rail`.
- `shake(0.1 to 1)`, `turn(across, up)`, `cut()` to jump there. `split(stage, [cameraA, cameraB])` draws for two Three.js cameras (each can have its own `follow`): `stage.draw = (dt) => split(stage, [cameraA, cameraB], { dt })`.

## scenes
> Titles, levels, shops and endings, and moving between them

Presets: fade, cut, wipe, circle.

```js
import { stage2d } from 'kits/stage-2d'
import { scenes, card } from 'kits/scenes'
const stage = stage2d('night')
const game = scenes({
  title: { enter: () => card({ title: 'Moon Hop', picture: '🌙', button: 'Play', onPress: () => game?.go('level', 1) }) },
  level: { enter: (n) => { level = n }, update: (dt) => {}, draw: (pen) => stage.text(`Level ${level}`, { x: 0, y: 0 }, 1) },
}, 'wipe')
let level = 0
stage.run((dt) => game.update(dt), (pen) => game.draw(pen))
```

- Each scene may have `enter(data)`, `update(dt)`, `draw(pen)`, `leave()`. `go(name, data)`, `again()`, `now`, `before`, `time`. `seconds` and `color` for the change. Hook: onChange.
- `card({ title, text, picture, button, onPress, more: [['Words', f]] })` is a card over the game, with or without scenes. It gives back a function that takes it away.

## hud
> What's shown over a game: scores, bars, hearts, timers, messages, menus, small maps

Presets: clean, bold, arcade, paper, bare.

```js
import { stage2d } from 'kits/stage-2d'
import { hud } from 'kits/hud'
const stage = stage2d(), show = hud('bold')
let coins = 0, energy = 100
show.button('jump', 'Get a coin', () => { coins += 1; show.message('Nice!', 1) })
stage.run((dt) => {
  energy = Math.max(0, energy - dt * 5)
  show.text('coins', `🪙 ${coins}`, 'top-left')
  show.bar('energy', energy, 100, { corner: 'top-right', label: '⚡' })
  show.icons('lives', 2, '❤️', 'top', 3)
})
```

- The first word is only its name: call it again with that name to change it. Corners: top-left, top, top-right, middle, bottom-left, bottom, bottom-right.
- `time(name, seconds)`, `menu(title, [{ text, off }], (index, option) => …)`, `map(name, things, { around, range })`, `label(name, words, stage.toScreen(thing))` for a name over a head, `clear()`. `color`, `accent`, `back`, `size`, `font`.

## audio
> Sounds and tunes made from nothing: effects, music, engines, wind, single notes

Presets: normal, quiet, noMusic.

```js
import { stage2d } from 'kits/stage-2d'
import { audio } from 'kits/audio'
const stage = stage2d(), sound = audio({ sounds: { quack: [[300, 180, 0.15, 'sawtooth', 0.5]] } })
const engine = sound.steady('engine')
stage.canvas.addEventListener('pointerdown', () => { sound.play('quack'); sound.music('happy'); engine.set(0.5) })
stage.run(() => {}, () => stage.text('🦆', { x: 0, y: 0 }, 2))
```

- It waits for the first tap or key by itself. Effects: pop, coin, jump, land, boing, whoosh, zap, laser, crash, boom, hit, hurt, beep, click, step, splash, cheer, sad, power, magic, right, wrong, gem, levelup, tada, tick, bell, doorbell, horn, siren, alarm, engine, rocket, skid, robot, glass, drum, clap, woof, meow, quack, tweet, ribbit, squeak, roar, ghost, burp, munch.
- `play(name, { pitch, loud })`, or a list of notes `[from Hz, to Hz, seconds, shape, loudness]`. Tunes: happy, adventure, spooky, space, boss, calm. Your own: `music({ tempo, lead: 'C4 E4 G4 -', bass: 'C2 - G2 -' })`.
- `steady('engine' | 'wind' | 'rain' | 'hum' | 'siren')` gives `set(0 to 1)` and `stop()`. `tone('C4', 0.4)`. `volume`, `muted`.

## effects
> Bits in the air: explosions, sparks, smoke, dust, confetti, splashes, trails, flashes

Presets: burst, explosion, sparks, smoke, dust, confetti, splash, magic, hearts, paint, leaves.

```js
import { stage2d } from 'kits/stage-2d'
import { effects } from 'kits/effects'
const stage = stage2d(), bits = effects(), comet = { x: 0, y: 0 }
bits.trail(comet, 'magic', 30)
stage.canvas.addEventListener('pointerdown', (e) => { bits.burst(stage.toWorld(e.clientX, e.clientY), { preset: 'confetti', count: 40 }); bits.flash('#ffffff', 0.1) })
let t = 0
stage.run((dt) => { t += dt; comet.x = Math.sin(t) * 5; comet.y = Math.cos(t * 2) * 3; bits.update(dt) }, () => bits.draw(stage))
```

- In 3D, call `bits.use3d(stage)` once instead of `draw`. From the side in 2D, use `flat: true` to burst all round; from above, don't.
- `count`, `speed`, `spread`, `up`, `gravity`, `drag`, `life`, `size`, `grow`, `colors`, `floor`. `trail(thing, look, perSecond)` gives back a function that ends it.

## animate
> Moving any number smoothly: popping up, sliding, bouncing, shaking, one thing after another

It has no presets.

```js
import { stage2d } from 'kits/stage-2d'
import { animator } from 'kits/animate'
const stage = stage2d(), move = animator(), cat = { x: -5, y: 0, scale: 1 }
move.sequence([[cat, { x: 4 }, 1, 'bounce'], 0.3, () => move.pulse(cat, 1.5), [cat, { y: 3 }, 0.5, 'smooth']])
stage.run((dt) => move.update(dt), () => stage.text('🐱', cat, 1.5, { scale: cat.scale }))
```

- `to(thing, { x: 5 }, seconds, ease)` can be awaited. Eases: line, smooth, in, out, bounce, spring, back. Works on `mesh.position` and `mesh.scale` too (`pulse(mesh)`, `shake(mesh.position)`).
- `pulse(thing)`, `shake(thing)`, `skip()`, `stop()`, `busy`.

## rigs
> Bodies that already walk, flap, lean and roll: people, animals, robots, cars, boats, dragons

Presets: person, robot, dog, cat, dinosaur, spider, bird, dragon, fish, slime, ghost, snake, car, truck, bike, boat, plane, rocket.

```js
import { stage3d, shape } from 'kits/stage-3d'
import { rig3d } from 'kits/rigs'
const stage = stage3d()
const dog = rig3d(stage.THREE, { preset: 'dog', body: '#c98b5a', tail: 1.3, size: 1.2 })
dog.spots.head.add(shape('cone', { size: [0.4, 0.6], at: [0, 0.5, 0], color: '#ef476f' })) // A party hat.
stage.add(dog.object)
stage.canvas.addEventListener('pointerdown', () => dog.act())
stage.run((dt) => dog.animate(dt, { speed: 3, onGround: true }))
```

- It stands at y 0, faces -z, and is about 2 metres tall at `size` 1. Give `animate` a kit's thing and it walks, jumps and steers to match; `stage.follow(dog.object, thing)` moves and leans it.
- Make a new creature from any preset: `legs`, `arms`, `head`, `wings`, `tail`, `wheels`, `long`, `wide`, `tall`, and the colours `body`, `second`, `skin`, `dark`, `eyes`. In 3D only: `spots` `head`, `hand` and `back`, and `color('body', '#…')`.
- In 2D: `rig2d({ preset, view: 'side' or 'top' })`, then `stage.at(hero, (pen) => rig.draw(pen), { flip: hero.facing < 0 })`.

## loop
> Pausing, slow motion, and things that happen later or every few seconds

Presets: normal, slow, steady.

```js
import { stage2d } from 'kits/stage-2d'
const stage = stage2d(), drops = []
const time = stage.run((dt) => { for (const d of drops) d.y -= dt * 3 }, () => { for (const d of drops) stage.text('💧', d, 0.8) })
time.every(0.5, () => drops.push({ x: Math.random() * 10 - 5, y: 7 }))
time.after(5, () => { time.speed = 0.4 }) // Slow motion.
```

- Every stage's `run` gives this back, so you rarely import it. `after(seconds, f)`, `every(seconds, f)`, `during(seconds, (part) => …, done)`, each giving a function that calls it off. `pause()`, `play()`, `speed`, `time`. Hook: onFrame, on `timers()` only.
- `loop(update, { draw })` runs without a stage. `timers()` is only the timing: call its `update(dt)`.

## state
> Which state something is in, undo and redo, saves and best scores

It has no presets.

```js
import { stage2d } from 'kits/stage-2d'
import { machine, history, store } from 'kits/state'
const stage = stage2d(), saved = store('game')
const light = machine({ red: { next: { green: 2 } }, green: { next: { amber: 2 } }, amber: { next: { red: () => light.time > 1 } } })
const board = history({ stars: 0 })
board.change((b) => { b.stars += 1 })
saved.best('stars', board.value.stars)
stage.run((dt) => light.update(dt), () => stage.circle({ x: 0, y: 0 }, 2, { red: '#e63946', green: '#2a9d8f', amber: '#ffb703' }[light.now]))
```

- A state may have `enter`, `update(owner, dt)`, `leave`, and `next: { other: seconds or check }`. `go(name)`, `is(name)`, `now`, `time`.
- `history`: `value`, `change(f)`, `set(v)`, `undo()`, `redo()`. `store`: `get`, `set`, `best(key, score, lower)`, `table(key, entry)`. It forgets when the page closes.

## random
> Chance: picking, weights, shuffling, dice, smooth noise, and the same surprise again from a seed

It has no presets.

```js
import { random } from 'kits/random'
const luck = random('monday') // The same word gives the same game. Leave it out for a new one each time.
const prize = luck.weighted({ common: 10, rare: 1 }), dice = luck.roll('2d6+1')
document.body.textContent = `${prize} ${dice} ${luck.pick(['cat', 'dog'])} ${luck.whole(1, 10)}`
```

- `between(a, b)`, `whole(a, b)`, `chance(percent)`, `pick(list)`, `shuffle(list)`, `weighted`, `roll`, `noise(x, y)` from 0 to 1. `const next = bag(list)` gives every one once before any comes again.

## core
> The small sums under every kit, for building a system of your own

It has no presets.

```js
import { num, clamp, ease, approach, headingTo, distance, pushOut, ahead } from 'kits/core'
const it = { x: 0.6, z: 0 }
pushOut(it, 0.5, [{ x: 0, z: 0, w: 1, d: 1 }]) // Out of a wall.
document.body.textContent = `${it.x} ${clamp(12, 0, 10)} ${num('cat', 3)} ${distance(it, { x: 0, z: 4 })}`
```

- `num(value, otherwise, low, high)` makes anything a safe number: use it on values the child can change. `ease(rate, dt)` is how far to go towards something: `x += (want - x) * ease(5, dt)`. `approach(from, to, by)`, `lerp`, `angleGap(from, to)`, `headingTo(from, to)`, `ahead(heading)` gives `{ x, z }`, `flat(a, b)` is distance over the ground, `clear(from, to, walls)` is whether one can see the other, `steps(dt, f)` for fast things.
- Follow the same rules as the kits: x, y, z, heading, `update(dt)`, and nothing until the game sets it.

## tiles
> Levels written as text, for platformers, mazes and maps seen from above

Presets: side, top.

```js
import { stage2d } from 'kits/stage-2d'
import { tiles } from 'kits/tiles'
import { platformer } from 'kits/platformer'
import { input } from 'kits/input'
const map = tiles(`
....................
.P....o...==....G...
####..###......#####
####^^###......#####`)
const stage = stage2d({ x: 10, y: 2 }), keys = input('platform')
const at = map.first('player')
const hero = platformer({ x: at.x, y: at.y, solids: map.solids, hazards: map.hazards, ladders: map.ladders })
stage.run((dt) => { hero.move = keys.x; hero.jump = keys.pressing('jump'); hero.update(dt) }, () => {
  map.draw(stage)
  for (const t of map.things) if (t.kind === 'coin') stage.text('🪙', t, 0.8)
  stage.text('🐹', hero, 1.4)
})
```

- Letters: `#` wall, `=` one-way, `/` and `\` slopes, `^` spikes, `H` ladder, `~` water, `i` ice, `b` bouncy, `>` `<` conveyors, `P` player, `G` goal, `o` coin, `E` enemy, `K` key, `D` door, `.` or a space for nothing.
- Change or add one: `legend: { T: { solid: true, emoji: '🌳' }, Q: { thing: 'queen' } }`. For `view: 'top'` use `walls`, and `mesh(THREE)` in 3D.
- `things` is `[{ kind, x, y or z }]`, `first(kind)`, `at(place)` gives the letter, `set(place, letter)`, `swap('D', '.')`, `limits` for a camera, `cell` metres for each square.

## terrain
> Land in 3D: hills, islands, mountains, canyons, moons, and little round planets

Presets: hills, island, mountains, canyon, desert, moon, snow, seabed, plain.

```js
import { stage3d, shape } from 'kits/stage-3d'
import { terrain } from 'kits/terrain'
const stage = stage3d({ floor: '' }), land = terrain({ preset: 'island', seed: 4 })
stage.add(land.mesh(stage.THREE))
for (const p of land.scatter(40)) stage.add(shape('cone', { size: [2, 5], at: [p.x, p.y + 2.5, p.z], color: '#2d6a4f' }))
stage.camera.position.set(0, 40, 80); stage.camera.lookAt(0, 0, 0)
stage.run(() => {})
```

- `land.ground` goes into any kit's `ground`. The middle is kept flat for a start (`flat` metres). `high`, `wide` (how far apart hills are), `rough`, `water` (height, or null), `size`, `colors: [[height 0 to 1, colour]]`.
- `parts: { shape: (me, x, z, r, usual) => 0 to 1 }` for land of your own. `shapeAt(x, z, radius, { up: -3 })` digs, before the mesh. `line(from, to)` is the land from the side. `planet(THREE, radius)`.

## voxels
> A world of blocks to place and break

Presets: hills, flat, islands, caves, empty, tower.

```js
import { stage3d } from 'kits/stage-3d'
import { voxels } from 'kits/voxels'
const stage = stage3d({ floor: '' }), world = voxels({ preset: 'hills', size: 24 })
stage.add(world.mesh(stage.THREE))
stage.camera.position.set(12, 22, 34); stage.camera.lookAt(12, 6, 10)
stage.canvas.addEventListener('pointerdown', (e) => {
  const v = new stage.THREE.Vector3((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2, 0.5).unproject(stage.camera).sub(stage.camera.position).normalize()
  const hit = world.look(stage.camera.position, v, 60)
  if (hit) { world.set(hit.next.x, hit.next.y, hit.next.z, 'brick'); world.update() }
})
stage.run(() => {})
```

- Blocks fill from 0 to `size`, with y up. `get(x, y, z)`, `set(x, y, z, name or null)`, `fill(x, y, z, w, h, d, name)`, `ground(x, z)`, then `update()` once. Kinds: grass, dirt, stone, sand, wood, leaf, brick, glass, gold, snow, water; add your own with `blocks: { candy: '#ff70a6' }`.
- To walk in it, keep `{ x, y, z, vx, vy, vz }`, set its speed, take gravity off `vy`, and call `move(who, dt)`: it stops at blocks and sets `onGround`. Put the camera at its eyes.
- `parts: { make: (me, x, y, z, r, usual) => name }` for your own world. `save()` and `load(text)`. Hook: onChange.

## dungeon
> Mazes, rooms and caves made new each time, always possible to finish

Presets: maze, hedge, rooms, caves, castle (locked doors), tiny.

```js
import { stage2d } from 'kits/stage-2d'
import { dungeon } from 'kits/dungeon'
import { tiles } from 'kits/tiles'
import { topDown } from 'kits/top-down'
import { input } from 'kits/input'
const map = tiles({ preset: 'top', map: dungeon({ preset: 'maze', wide: 15, high: 11 }).map })
const stage = stage2d({ preset: 'top', x: 7.5, z: 5.5 }), keys = input(), at = map.first('player')
const mouse = topDown({ x: at.x, z: at.z, radius: 0.3, walls: map.walls })
stage.run((dt) => { mouse.move = { x: keys.x, y: keys.y }; mouse.update(dt) }, () => { map.draw(stage); stage.text('🐭', mouse, 0.8, { middle: true }) })
```

- `map` is text for `kits/tiles`. `wide`, `high`, `seed`, `loops` (0 has one way only), `rooms`, `locks`, `treasure`, `enemies`. `route` is the way to the goal, as `{ i, j }` squares (`map.spot(i, j)` of the tiles gives the place), and `steps` how long it is.

## city
> Streets, buildings and traffic that stops at lights

Presets: town, downtown, village, grid, empty.

```js
import { stage3d } from 'kits/stage-3d'
import { city } from 'kits/city'
const stage = stage3d({ floor: '#8a9a8a' }), town = city({ preset: 'town', cars: 12 })
stage.add(town.mesh(stage.THREE))
stage.camera.position.set(0, 60, 70); stage.camera.lookAt(0, 0, 0)
stage.run((dt) => town.update(dt))
```

- `blocks` (how many each way), `block` and `road` in metres, `tallest`, `full`, `parks`, `carSpeed`, `lights`, `colors`. `walls` go into any kit. `cars`, `buildings`, `parks` are lists of places. `onRoad(x, z)`, `green('z')` (up and down) or `green('x')` (across). Give `update(dt, [player])` what the traffic should stop for. In 2D, `draw(stage)`. Hook: onStop.

## endless
> A world with no end: pieces made ahead and taken away behind

Presets: forwards, sideways, upwards, everywhere.

```js
import { stage2d } from 'kits/stage-2d'
import { endless } from 'kits/endless'
const stage = stage2d(), climber = { y: 0 }
const world = endless((piece) => [{ x: piece.random.between(-5, 5), y: piece.y, w: 3, h: 0.4 }], { preset: 'upwards', size: 2, ahead: 6, behind: 4 })
stage.run((dt) => { climber.y += dt * 2; stage.y = climber.y; world.update(climber) }, () => { for (const s of world.all) stage.box(s, '#8ecae6', { round: 0.2 }) })
```

- You make each piece: give back what's in it, as a list. `piece` has `i`, `x`, `y`, `z`, `size` and its own `random`, so the same place is always the same. `all` is everything there now. Hooks: onMake, and onRemove(what, piece) to take meshes away.

## placement
> Putting things down: building, decorating, farms and rooms, with rules, costs and undo

Presets: grid, free, room, farm, sandbox.

```js
import { stage2d } from 'kits/stage-2d'
import { placement } from 'kits/placement'
const stage = stage2d({ preset: 'board', x: 6, z: 6, tall: 14 })
const room = placement({ preset: 'room', money: 50, items: { bed: { w: 2, d: 3, cost: 20, emoji: '🛏️' }, plant: { w: 1, d: 1, cost: 5, emoji: '🪴' } } })
let pointer = null
room.holding = 'bed'
stage.canvas.addEventListener('pointermove', (e) => { pointer = stage.toWorld(e.clientX, e.clientY) })
stage.canvas.addEventListener('pointerdown', (e) => room.place(room.holding, stage.toWorld(e.clientX, e.clientY)))
stage.run(() => {}, () => room.draw(stage, pointer))
```

- `problem(name, place)` is empty, or says why not: 'in the way', 'outside', 'too expensive'. `rotate()`, `remove(thing)`, `moveTo(thing, place)`, `undo()`, `redo()`, `things`, `walls`, `save()`, `load(text)`.
- An item may have `limit`, `on: 'table'` (what it must stand on) and `flat: true` for a rug. `parts: { allow: (name, at, me) => true, or words that refuse it }` for your own rule. Hooks: onPlace, onRemove, onRefuse.

## brains
> Characters that decide: chase, flee, patrol, guard, wander, follow, shoot, and what they can see

Presets: wanderer, chaser, zombie, guard, coward, pet, turret, ghost, shark, boss.

```js
import { stage2d } from 'kits/stage-2d'
import { brain } from 'kits/brains'
import { topDown } from 'kits/top-down'
import { input } from 'kits/input'
const stage = stage2d('top'), keys = input(), walls = [{ x: 0, z: -2, w: 5, d: 1 }]
const hero = topDown({ z: 4, walls })
const cat = brain({ preset: 'guard', z: -5, target: hero, walls, speed: 3, path: [{ x: -5, z: -5 }, { x: 5, z: -5 }], onSee: () => { mood = '😾' }, onLose: () => { mood = '😺' } })
let mood = '😺'
stage.run((dt) => { hero.move = { x: keys.x, y: keys.y }; hero.update(dt); cat.update(dt) }, () => {
  walls.forEach((w) => stage.box(w, '#7d5a3c')); stage.text('🐭', hero, 1); stage.text(mood, cat, 1.4)
})
```

- `do` is what it's doing, and can be changed: wander, chase, flee, patrol, guard, follow, circle, watch, stay, or hunt (wander until it sees them). `flees: true` makes it run from whoever it sees. The child's rules can choose it: `cat.do = 'flee'`.
- `speed`, `chaseSpeed`, `sight` (metres), `view` (radians), `hear`, `forget` (seconds), `near`, `keepApart` with `others`, `home`, `homeRange`, `attackEvery`, `ground`. `canSee(thing)`. `side: true` for a platformer, where it only goes left and right.
- It goes round simple walls. For a maze, use `kits/paths`. `parts: { choose: (me, dt, usual) => ({ x, z, fast }) }` adds a new way of behaving. Hooks: onSee, onLose, onReach, onAttack, onArrive. Nothing is shot for you: a `turret` calls `onAttack`, so fire `kits/projectiles` there.

## paths
> Finding the way round walls and through mazes, for one or a whole crowd

Presets: grid, open, wideBody.

```js
import { stage2d } from 'kits/stage-2d'
import { paths } from 'kits/paths'
const stage = stage2d({ preset: 'top', tall: 22 }), walls = [{ x: 0, z: 0, w: 12, d: 1 }]
const map = paths({ x: -10, z: -10, wide: 20, deep: 20, walls }), robot = { x: 0, z: 6 }
let walk = null
const goTo = (place) => { const way = map.find(robot, place); if (way) walk = map.walk(robot, way, 5) }
goTo({ x: 0, z: -6 })
stage.canvas.addEventListener('pointerdown', (e) => goTo(stage.toWorld(e.clientX, e.clientY)))
stage.run((dt) => walk?.update(dt), () => { walls.forEach((w) => stage.box(w, '#555')); stage.text('🤖', robot, 1.2, { middle: true }) })
```

- `x`, `z` is the top left corner of the area, `wide` and `deep` its size, `cell` the size of a square. `find` gives a list of places, or null. Call `rebuild()` when walls change.
- `const next = map.field(goal)` is one map for any number of followers: `next(thing)` is where to go, `next.far(thing)` how far it is. `parts: { cost: (x, z) => 1 }` makes mud slower, and Infinity a wall.

## crowds
> Many things moving together: flocks, shoals, swarms, herds, crowds, queues

Presets: flock, shoal, swarm, herd, zombies, crowd, birds (3D), queue.

```js
import { stage2d } from 'kits/stage-2d'
import { crowd } from 'kits/crowds'
const stage = stage2d({ preset: 'top', sky: ['#0b6e99'], tall: 26 }), shark = { x: 99, z: 0 }
const fish = crowd({ preset: 'shoal', count: 60, scary: [shark] })
stage.canvas.addEventListener('pointermove', (e) => Object.assign(shark, stage.toWorld(e.clientX, e.clientY)))
stage.run((dt) => fish.update(dt), () => { for (const f of fish.all) stage.at(f, (p) => { p.fillStyle = '#ffd166'; p.beginPath(); p.ellipse(0, 0, 0.2, 0.5, 0, 0, 7); p.fill() }, { turn: true }); stage.text('🦈', shark, 2, { middle: true }) })
```

- The rules are numbers a child can play with: `together`, `align`, `apart` (with `space`), `follow` a `target`, `fear` of `scary`, `wander`, `see`. `speed`, `area: { w, d }`, `edge` (turn, wrap), `walls`. `add()`, `remove(one)`. `parts: { urge: (one, me) => ({ x, z }) }`. Hook: onReach.

## health
> Being hurt and healed: hearts, shields, lives, armour, poison, weak spots, coming back

Presets: person, hearts, boss, shielded, tank, hero, robot, bubble.

```js
import { stage2d } from 'kits/stage-2d'
import { health } from 'kits/health'
import { hud } from 'kits/hud'
const stage = stage2d(), show = hud()
const life = health({ preset: 'hearts', most: 3, onDie: () => show.message('Ouch!'), onHurt: () => { stage.sky = ['#ff9999'] } })
stage.canvas.addEventListener('pointerdown', () => life.hurt(1))
stage.run((dt) => { life.update(dt); show.icons('life', life.now, '❤️', 'top-left', life.most) })
```

- `now`, `most`, `part` (0 to 1), `dead`, `lives`, `shield`. `hurt(amount, { kind: 'fire' })`, `heal(amount)`, `overTime(perSecond, seconds)`, `makeSafe(seconds)`, `revive()`.
- `safe` (seconds after a hit), `armor`, `regen`, `weak: { fire: 2, ice: 0.5 }`, `shieldMost`, `comeBack`. When the lesson is about health, let the child keep the number and use this only for later pieces.
- Hooks: onHurt, onHeal, onShieldBreak, onDie, onComeBack, onEnd (no lives left).

## projectiles
> Things that are fired: paint, darts, lasers, bubbles, homing, bouncing, bombs, boomerangs

Presets: dart, paint, bubble, laser, spread, ring, rapid, homing, bouncy, bomb, rocket, boomerang, snowball.

```js
import { stage2d } from 'kits/stage-2d'
import { projectiles } from 'kits/projectiles'
const stage = stage2d('top'), hero = { x: 0, y: 0, z: 5, heading: 0 }, slimes = [-4, 0, 4].map((x) => ({ x, y: 0, z: -4, r: 0.7 }))
const paint = projectiles({ preset: 'paint', speed: 16, onHit: (slime) => slimes.splice(slimes.indexOf(slime), 1) })
stage.canvas.addEventListener('pointerdown', (e) => paint.fire(hero, { at: stage.toWorld(e.clientX, e.clientY) }))
stage.run((dt) => paint.update(dt, slimes), () => {
  for (const s of slimes) stage.text('🟢', s, 1.4, { middle: true })
  for (const p of paint.all) stage.circle(p, p.size, '#ff4488')
  stage.text('🧑‍🎨', hero, 1.4, { middle: true })
})
```

- Targets need `x`, `y`, `z` and `r`, or `w` and `h`. `onHit(target, shot, part)`: the harm is `shot.harm * part`. In 3D, `paint`, `bomb` and `snowball` fall to `floor` 0, unless they're fired along the ground. For a platformer use `view: 'side'`, where `angle` 0 is right.
- `speed`, `size`, `life`, `harm`, `count`, `spread`, `gravity`, `turn` (homing), `bounces`, `pierce`, `blast` (metres), `fuse`, `wait` (seconds between), `ammo`, `clip`, `reload`, `walls`, `floor`, `team`. `ready`, `reloading`, `all`, `clear()`.
- `parts: { steer: (shot, dt, me) => { } }` bends how they fly. Hooks: onHit, onWall, onBlast, onFire, onEmpty, onReload, onGone. Keep it cartoonish.

## melee
> Close-up play fighting: swings, combos, blocking, knocking back, stomps, pillow fights

Presets: sword, dagger, hammer, spear, spin, punch, pillow, stomp.

```js
import { stage2d } from 'kits/stage-2d'
import { melee } from 'kits/melee'
const stage = stage2d('top'), knight = { x: 0, y: 0, z: 1, heading: 0 }, dummy = { x: 0, y: 0, z: -0.5, r: 0.6 }
let feathers = 0
const pillow = melee(knight, { preset: 'pillow', onHit: () => { feathers += 1 } })
stage.canvas.addEventListener('pointerdown', () => pillow.attack())
stage.run((dt) => pillow.update(dt, [dummy]), () => { stage.text('🧸', dummy, 1.4, { middle: true }); stage.text('🧒', { x: 0, z: 1 + pillow.part * -0.4 }, 1.4, { middle: true }); stage.text(`${feathers} 🪶`, { x: 0, z: 4 }, 0.8) })
```

- `ready`, `swing` and `rest` in seconds, `reach`, `arc`, `harm`, `knock`, `combo`, `stamina`. `part` and `state` for drawing the swing. `blocking = true` to block, and blocking just in time is a parry. A target with its own `fight: melee(…)` can block too. `view: 'side'` for a platformer.
- Hooks: onSwing, onHit(target, harm, knock), onBlocked, onParry, onMiss. Nothing is moved for you: `knock` is a speed `{ x, y, z }` to push them with.

## waves
> Sending things in: waves that get harder, streams, hordes, and bosses with phases

Presets: waves, stream, gentle, horde, arcade.

```js
import { stage2d } from 'kits/stage-2d'
import { waves } from 'kits/waves'
const stage = stage2d(), slimes = []
const fight = waves({ preset: 'gentle', list: [{ slime: 3 }, { slime: 5, bat: 2 }], onSpawn: (kind) => slimes.push({ kind, x: Math.random() * 10 - 5, y: 5 }) })
stage.canvas.addEventListener('pointerdown', () => { if (slimes.pop()) fight.gone() })
stage.run((dt) => { fight.update(dt); for (const s of slimes) s.y = Math.max(0, s.y - dt) }, () => { for (const s of slimes) stage.text(s.kind === 'bat' ? '🦇' : '🟢', s, 1); stage.text(`Wave ${fight.wave}`, { x: 0, y: 4 }, 0.8) })
```

- Say `gone()` for each one beaten. Leave out `list` to have waves made from `kinds`, `first` (how many), `more` (times each wave), `gap` (seconds), `wait` (between waves), `bossEvery`. `endless`, `auto: false` with `next()`.
- `boss([{ from: 1, every: 2, moves: [f, [1, g]] }, { from: 0.5, moves: […] }], { health, onPhase, onWarn })` changes at each part of its health; `[1, g]` warns for a second first. Import `boss` from `kits/waves`, give it a `kits/health` as `health`, and call its `update(dt)`. Hooks: onSpawn, onWave, onClear, onWin.

## powers
> Power-ups that wear off, and abilities that need time or energy

Presets: arcade (fast, slow, big, tiny, highJump, double, star, magnet, frozen), driving (turbo, oil, shield, tiny), magic (fireball, heal, dash, shield).

```js
import { stage2d } from 'kits/stage-2d'
import { powers } from 'kits/powers'
const stage = stage2d(), bee = { x: 0, y: 0, speed: 3, size: 1 }
const power = powers(bee, { list: { honey: { seconds: 4, times: { speed: 3, size: 1.5 } } }, onEnd: () => { stage.sky = ['#7cc8ff'] } })
stage.canvas.addEventListener('pointerdown', () => { power.give('honey'); stage.sky = ['#ffd166'] })
let t = 0
stage.run((dt) => { t += dt * bee.speed; bee.x = Math.sin(t) * 4; power.update(dt) }, () => stage.text('🐝', bee, bee.size))
```

- The first thing is whatever has the numbers: a hero, or a kit such as a vehicle. They're put back exactly afterwards. A power has `seconds`, `times`, `plus`, `set`, `onStart`, `onEnd`, `onTick`, `stack`.
- `abilities: { dash: { wait: 2, cost: 10, use: () => … } }`, then `use('dash')` and `ready('dash')` from 0 to 1. `energy`, `refill`. `has(name)`, `now` (`[{ name, left }]`), `take(name)`, `clear()`. `magic` abilities only do what `onUse(name)` does. Hooks: onStart, onEnd, onUse, onReady.

## towers
> Tower defence: things walk a route, towers aim, shoot and get better

Presets: classic, easy, garden, aquarium.

```js
import { stage2d } from 'kits/stage-2d'
import { towers } from 'kits/towers'
const stage = stage2d({ preset: 'top', tall: 16 }), route = [{ x: -12, z: -3 }, { x: 2, z: -3 }, { x: 2, z: 4 }, { x: 12, z: 4 }]
const game = towers({ preset: 'classic', route, money: 100 })
game.build('shooter', { x: 0, z: 0 })
stage.canvas.addEventListener('pointerdown', (e) => game.build('shooter', stage.toWorld(e.clientX, e.clientY)))
const time = stage.run((dt) => game.update(dt), () => {
  stage.line(route, '#d9b382', 1.4)
  for (const t of game.towers) stage.text('🌻', t, 1.4, { middle: true })
  for (const e of game.walking) stage.text('🐌', e, 1, { middle: true })
})
time.every(2, () => game.send('walker'))
```

- `kinds: { name: { cost, range, harm, every, blast, slow, aim } }` and `enemies: { name: { health, speed, pays, flies } }` make it any theme. `money`, `lives`. `problem(name, place)` says why it can't go there. `improve(tower)`, `sellIt(tower)`.
- `parts: { pick }` for who it aims at. Use `kits/waves` to send them. Hooks: onShoot, onHit, onBeaten, onLeak, onLose, onBuild.

## stealth
> Sneaking: who can see and hear you, hiding places, alarms

Presets: normal, easy, hard, cameras, dogs.

```js
import { stage2d } from 'kits/stage-2d'
import { stealth } from 'kits/stealth'
import { brain } from 'kits/brains'
import { topDown } from 'kits/top-down'
import { input } from 'kits/input'
const stage = stage2d({ preset: 'top', tall: 18 }), keys = input(), walls = [{ x: 0, z: 2, w: 5, d: 1 }]
const mouse = topDown({ z: 6, walls }), cat = brain({ do: 'patrol', path: [{ x: -6, z: -3 }, { x: 6, z: -3 }], walls })
const sneak = stealth({ walls, hides: [{ x: 6, z: 4, r: 1 }], onSpotted: () => { cat.target = mouse; cat.do = 'chase' } })
sneak.watchers.push(cat)
stage.run((dt) => { mouse.move = { x: keys.x, y: keys.y }; mouse.update(dt); cat.update(dt); sneak.update(dt, mouse) }, () => {
  sneak.draw(stage); walls.forEach((w) => stage.box(w, '#6b4f3a')); stage.text('🐭', mouse, 0.9); stage.text(cat.alert > 0.5 ? '🙀' : '🐱', cat, 1.3)
})
```

- Each watcher gets `alert` from 0 to 1, and `spotted`. `sight`, `view`, `notice` (how fast), `hear`, `alarmFor`, `dark` (below 1 is harder to see). `noise(place, loud)`, `alarm`, `hidden`. A watcher's own `sight`, `view` and `hear` win, and a `brain` has them, so set them on the brain. Hooks: onSuspect, onSpotted, onHear, onCalm, onAlarm.

## physics-2d
> Things that fall, stack, roll, swing and break from the side: towers, slingshots, ragdolls

Presets: normal, moon, space, ice, bouncy, sticky, topDown.

```js
import { stage2d } from 'kits/stage-2d'
import { physics2d } from 'kits/physics-2d'
const stage = stage2d({ y: 4 }), world = physics2d({ preset: 'normal', onBreak: (box) => { broken += 1 } })
let broken = 0
for (let i = 0; i < 5; i++) world.add({ x: 3, y: 0.5 + i, w: 1, h: 1, color: '#e9c46a', breaks: 14 })
stage.canvas.addEventListener('pointerdown', () => world.add({ x: -6, y: 2, r: 0.5, heavy: 3, color: '#e63946' }).setSpeed(16, 4))
stage.run((dt) => world.update(dt), () => world.draw(stage))
```

- `add({ x, y, w, h | r | points, still, bounce, friction, heavy, breaks, kind, color })` gives a thing with `x`, `y`, `angle`, `speed`, `push(x, y)`, `setSpeed`, `spin`, `hold`, `remove`. There's a floor at `floor` (or null).
- `join(a, b or place, { stretch })`, `rope(from, to, pieces)`, `ragdoll(x, y)`, `explode(place, power, radius)`, `still` when everything has stopped. `draw(stage, paint)` for your own look. Hooks: onHit(a, b, howHard), onBreak.

## physics-3d
> Things that tumble, roll and crash in 3D. A big download, so only when they really must

Presets: normal, moon, space, bouncy, ice, heavy.

```js
import { stage3d, shape } from 'kits/stage-3d'
import { physics3d } from 'kits/physics-3d'
const stage = stage3d(), world = await physics3d('normal') // It has to be waited for.
for (let i = 0; i < 6; i++) world.add({ mesh: stage.add(shape('box', { color: '#f4a261' })), y: 0.5 + i })
stage.canvas.addEventListener('pointerdown', () => world.add({ mesh: stage.add(shape('ball', { size: 1, color: '#e63946' })), shape: 'ball', r: 0.5, x: 0, y: 2, z: 9, heavy: 3 }).setSpeed(0, 2, -18))
stage.run((dt) => world.update(dt))
```

- `add({ mesh, shape: 'box' | 'ball' | 'cylinder' | 'mesh', w, h, d, r, x, y, z, still, moved, bounce, friction, heavy, breaks, kind })`. The mesh moves by itself. Then `push`, `setSpeed`, `spin`, `moveTo`, `remove`. `join(a, b, at, to, axis)` for hinges (the last three are `[x, y, z]`), `explode(place, power, radius)`, `still`. Hooks: onHit, onBreak.
- For cars and characters, use `kits/vehicle` and `kits/third-person`: they're easier to steer.

## launcher
> Aiming and throwing: catapults, slingshots, cannons, bows, basketball

Presets: catapult, cannon, slingshot, bow, basketball, paint, dart.

```js
import { stage2d } from 'kits/stage-2d'
import { launcher } from 'kits/launcher'
import { input } from 'kits/input'
const stage = stage2d({ x: 8, y: 5, tall: 16 })
const sling = launcher({ preset: 'slingshot', x: 0, y: 2, side: true })
input({ canvas: stage.canvas, stick: false, onDrag: (d) => sling.drag2d((d.x - d.from.x) / stage.scale, (d.from.y - d.y) / stage.scale), onDrop: () => sling.fire() })
stage.run((dt) => sling.update(dt), () => {
  stage.box({ x: 8, y: -1, w: 60, h: 2 }, '#6fbf5b')
  for (const p of sling.arc()) stage.circle(p, 0.08, '#ffffff')
  for (const s of sling.shots) stage.circle(s, 0.4, '#e63946')
})
```

- `side: true` throws along x, for 2D. Otherwise it follows `heading`, for 3D. Aim with `angle`, `heading` and `power`, `drag2d(dx, dy)`, or `aimAt(place)`. `hold()` builds up power until `fire()`.
- `least`, `most`, `gravity`, `drag`, `wind: { x, y, z }`, `ammo`, `floor`. For things to knock over, give the shot's speed to `physics-2d`. Hooks: onFire(shot), onEmpty.

## ball
> Balls on a table or in a box: pool, golf, pinball, breakout, pong, bowling, marbles

Presets: pool, golf, pinball, breakout, pong, bowling, marbles, airHockey.

```js
import { stage2d } from 'kits/stage-2d'
import { ball } from 'kits/ball'
import { input } from 'kits/input'
const stage = stage2d({ preset: 'top', tall: 14, sky: ['#2d6a4f'] })
const table = ball({ preset: 'golf', holes: [{ x: 6, z: 0, r: 0.5 }], walls: [{ x: 1, z: 0, w: 1, d: 4 }], onSink: () => { word = 'In!' } }), one = table.add({ x: -6, z: 0 })
let word = ''
input({ canvas: stage.canvas, stick: false, onDrop: (d) => table.flick(one, d.dx / stage.scale, d.dy / stage.scale) })
stage.run((dt) => table.update(dt), () => {
  for (const h of table.holes) stage.circle(h, h.r, '#111')
  for (const w of table.walls) stage.box(w, '#8d6e4a')
  for (const b of table.balls) stage.circle(b, b.r, '#fff')
  stage.text(word, { x: 0, z: -4 }, 1.4)
})
```

- `view: 'top'` uses x and z; `'side'` (pinball, breakout) uses x and y. `table: { w, h }`, `open: ['bottom']` for sides a ball can leave by, `friction`, `bounce`, `gravity`, `steady` (always moves at this speed).
- `add({ x, z, vx, vz, r, mass })`, `hit(ball, angle, power)`, `flick(ball, dx, dz)`, `guess(ball, angle)` for the aiming line, `still`. `walls`, `bumpers`, `holes`, `paddles: [{ x, z, w, d }]` (`x, y, w, h` in side view), `bricks` are lists you fill.
- Hooks: onHit, onSink, onBrick, onOut, onBump, onStill, onPaddle.

## sports
> Team games: football, hockey, basketball, tennis, with players, passing, goals and a clock

Presets: football, streetball, hockey, basketball, handball, tennis, volleyball, rocketball.

```js
import { stage2d } from 'kits/stage-2d'
import { sports } from 'kits/sports'
import { input } from 'kits/input'
const stage = stage2d({ preset: 'top', tall: 44 })
const match = sports({ preset: 'football', perTeam: 4, minutes: 2 })
const keys = input({ actions: { shoot: { keys: ['Space'], button: '⚽' }, pass: { keys: ['KeyE'], button: '👟' } }, onPress: (n) => match[n]() })
stage.run((dt) => { match.move = { x: keys.x, y: keys.y }; match.update(dt) }, () => {
  for (const p of match.players) stage.circle(p, 0.8, p.team ? '#3a86ff' : '#e63946', p === match.mine ? '#fff' : '')
  stage.circle(match.ball, 0.5, '#fff')
  stage.text(match.score.join(' : '), { x: 0, z: -18 }, 3)
})
```

- `mine` is the player the child moves, and the rest play by themselves. `shoot(power)`, `pass()`, `tackle()`, `swap()`. `you: null` to watch. `score`, `time`, `ball`, `players`, `over`.
- `pitch: { w, d }`, `perTeam`, `goalWide`, `speed`, `skill`, `kick`, `friction`, `keeper`. `parts: { think: (player, me, usual) => ({ x, z }) }` changes how they play. Hooks: onGoal(team), onKick, onSteal, onOut, onEnd, onBounce.

## machines
> Gears, levers, belts, switches, wires, logic gates and dominoes that work each other

Presets: normal, slow, frictionless.

```js
import { stage2d } from 'kits/stage-2d'
import { machines } from 'kits/machines'
const stage = stage2d(), box = machines()
const motor = box.add('motor', { x: -3, turns: 0.5 }), small = box.add('gear', { x: -3, teeth: 10 }), big = box.add('gear', { x: -0.6, teeth: 20 })
box.link(motor, small); box.link(small, big)
const button = box.add('switch', { x: -3, y: -3 }), lamp = box.add('lamp', { x: 2, y: -3 })
box.link(button, lamp, 'wire')
stage.canvas.addEventListener('pointerdown', () => box.press(button))
stage.run((dt) => box.update(dt), () => box.draw(stage))
```

- Kinds: motor, crank, gear (`teeth`), pulley, lever, conveyor, domino, button, switch, lamp, door, gate (`logic`: and, or, not, xor), timer (`every`), sensor (`check`). `link(a, b, 'teeth' | 'belt' | 'axle' | 'wire')`, or `mesh()` for gears that touch.
- `load(lever, at, weight)`, `knock(domino)`, `carry(things, dt)`, `jammed`. A part has `now` (turns a second), `angle` and `on`. Hooks: onJam, onChange, onFall.

## fluids
> Sand, water, lava, fire, smoke and plants, falling and mixing a grain at a time

Presets: sandbox, tiny, big.

```js
import { fluids } from 'kits/fluids'
import { stage2d } from 'kits/stage-2d'
const stage = stage2d(), box = fluids({ preset: 'sandbox', materials: { slime: { how: 'liquid', heavy: 3, color: '#7bff5a', slow: 0.3 } } })
const pour = (e, what) => box.pour((e.clientX / innerWidth) * box.W, (e.clientY / innerHeight) * box.H, what)
stage.canvas.addEventListener('pointermove', (e) => pour(e, 'sand'))
stage.canvas.addEventListener('pointerdown', (e) => pour(e, 'slime'))
stage.run((dt) => box.update(dt), (pen) => box.draw(pen, 0, 0, innerWidth, innerHeight))
```

- Ready: sand, water, stone, wood, lava, fire, smoke, steam, oil, ice, snow, plant, seed, acid, gunpowder, spout. A material has `how` (powder, liquid, gas, still), `heavy`, `color`, `slow`, `runs` (how far it spreads), `burns`, `melts`.
- Row 0 is the top. `set`, `get`, `fill(x, y, w, h, what)`, `count(what)`, `clear()`. `parts: { react: (a, b) => [a becomes, b becomes] }` (names; nothing to leave them). Hook: onReact.

## soft
> Wobbly things: ropes, cloth, flags, jelly, balloons, to drag, cut and pop

Presets: normal, floppy, space, paper, bouncy.

```js
import { stage2d } from 'kits/stage-2d'
import { soft } from 'kits/soft'
const stage = stage2d({ y: 4 }), world = soft('normal')
const blob = world.jelly(0, 4, 1.4), flag = world.cloth(4, 7)
let held = null
const at = (e) => stage.toWorld(e.clientX, e.clientY)
stage.canvas.addEventListener('pointerdown', (e) => { held = world.grab(at(e), 1.5) })
stage.canvas.addEventListener('pointermove', (e) => { if (held) held.moveTo(at(e).x, at(e).y) })
addEventListener('pointerup', () => { held?.let(); held = null })
stage.run((dt) => world.update(dt), () => { world.draw(stage, blob); world.draw(stage, flag, '#ffd166', '#e09f3e') })
```

- `rope(x, y, long)`, `cloth(x, y, w, h)`, `jelly(x, y, r, { air, stiff, lift, square })`: `lift` makes a balloon. `cut(place, reach)`, `push(x, y)`, and `blob.pop()` on a jelly. `gravity`, `wind: { x, y }`, `floor`, `stiff`, `tear`. Hooks: onTear, onLand.

## board
> Board games: noughts and crosses, four in a row, chess, draughts, reversi, or your own

Presets: noughts, connect4, gomoku, chess, draughts, reversi, custom.

```js
import { stage2d } from 'kits/stage-2d'
import { board } from 'kits/board'
const stage = stage2d({ preset: 'board', tall: 5 })
const game = board({ preset: 'noughts', players: ['🐱', '🐶'], onMove: () => { if (game.over === null && game.turn === 1) game.think() } })
stage.canvas.addEventListener('pointerdown', (e) => {
  const p = game.square(stage.toWorld(e.clientX, e.clientY))
  if (game.turn === 0) game.play(p.x, p.y)
})
stage.run(() => {}, () => game.draw(stage))
```

- `cells[y][x]` is null or `{ who, kind }`. `play(x, y)`, or `play(x, y, { x, y })` with where it moves from. False means it isn't allowed. `moves()`, `turn`, `player`, `over` (0, 1, 'draw' or null), `winner`, `wonBy`, `undo()`, `check` for chess.
- `think()` plays for the computer: `depth` is how far it looks ahead, `mistakes` how often it slips. `wide`, `high`, `line`, `drop`.
- For a new game use `custom` with `parts: { moves(b, who), play(b, move, who), winner(b, next), score(b) }`. Hooks: onMove, onWin, onDraw, onTake.

## grid-puzzle
> Puzzles on a grid: match three, falling blocks, sliding, 2048, box pushing, mines, snake, life

Presets: match3, falling, sliding, twos, pushing, mines, lights, snake, colors, life.

```js
import { stage2d } from 'kits/stage-2d'
import { gridPuzzle } from 'kits/grid-puzzle'
import { input } from 'kits/input'
const stage = stage2d({ preset: 'board', tall: 10 })
const gems = gridPuzzle({ preset: 'match3', kinds: 5, onClear: (many) => {} })
const picture = ['', '🍎', '🍋', '🍇', '🫐', '🥝']
input({ canvas: stage.canvas, stick: false, onTap: (p) => { const s = gems.square(stage.toWorld(p.x, p.y)); gems.tap(s.x, s.y) }, onSwipe: (way) => gems.press(way) })
stage.run((dt) => gems.update(dt), () => gems.draw(stage, { paint: (v, spot) => { stage.text(picture[v], spot, 0.8, { middle: true }); return true } }))
```

- `tap(x, y)` and `press('left' | 'right' | 'up' | 'down' | 'turn' | 'drop')` do whatever that puzzle does. `cells[y][x]`, `score`, `moves`, `over`, `won`, `hint()` for match3, `undo()` for pushing, `flag(x, y)` for mines.
- `wide`, `high`, `kinds`, `line`, `speed`, `mines`, `goal`, `shapes`, `wrap`, and `level` for pushing: `#` wall, `P` player, `$` box, `.` place.
- `parts: { score: (many, chain) => … }`. Hooks: onClear, onMove, onWin, onLose, onLand, onEat, onSpawn.

## cards
> Decks, hands and piles: matching, pairs, twenty-one, higher or lower, trading cards of your own

Presets: empty, matching, pairs, twentyOne, higherLower, war, trading.

```js
import { stage2d } from 'kits/stage-2d'
import { cards } from 'kits/cards'
const stage = stage2d({ preset: 'board', tall: 9 })
const game = cards({ preset: 'pairs', faces: ['🐶', '🐱', '🦊', '🐸'] })
game.layOut()
const place = (c) => { const i = game.table.indexOf(c); return { x: (i % 4) * 1.8 - 2.7, z: Math.floor(i / 4) * 2.4 - 1.2 } }
stage.canvas.addEventListener('pointerdown', (e) => {
  const p = stage.toWorld(e.clientX, e.clientY), c = game.table.find((c) => stage.inside(p, { ...place(c), w: 1.4, h: 2 }))
  if (c && game.turnOver(c) === 'miss') setTimeout(game.turnBack, 800)
})
stage.run(() => {}, () => { for (const c of game.table) game.paint(stage, c, place(c)) })
```

- `deck`: 'standard', 'colors', 'pairs', or your own list of cards with any fields. `hands`, `piles.draw`, `piles.discard`, `turn`. `draw(player, count)`, `play(card)`, `playable()`, `flip()`, `move(card, to)`, `pass()`, `shuffle()`, `reset()`, `twentyOne(cards)`. `deal` is how many each starts with.
- `parts: { fits: (card, top) => true or false, worth: (card) => points }` are the rules, and are good core lines. Hooks: onDraw, onPlay, onEmpty, onWin, onShuffle.

## turns
> Battles in turns: moves, elements, energy, effects that last, teams

Presets: creatures, heroes, foodFight.

```js
import { battle } from 'kits/turns'
import { hud } from 'kits/hud'
import { stage2d } from 'kits/stage-2d'
const stage = stage2d(), show = hud()
const fight = battle({ preset: 'creatures', fighters: [{ name: 'Flamepup', element: 'fire', moves: ['tackle', 'fireball'] }, { name: 'Leafling', team: 1, element: 'plant', moves: ['tackle', 'vine'] }] })
for (const move of ['tackle', 'fireball']) show.button(move, move, () => { if (!fight.over && fight.current?.team === 0 && fight.use(move) && !fight.over) fight.auto() })
stage.run(() => {}, () => fight.all.forEach((f, i) => { stage.text(i ? '🌿' : '🐶', { x: i ? 4 : -4, y: 0 }, 2); stage.text(`${Math.ceil(f.now)}`, { x: i ? 4 : -4, y: 2.6 }, 0.8) }))
```

- `moves: { name: { power, element, cost, effect, chance, heal, on: 'self' | 'team' | 'all' } }`, `elements: { fire: { plant: 2 } }` for what beats what, `effects: { burn: { turns: 3, harm: 3 } }`.
- `current` is whose turn it is, `all` everyone, with `now` their health, `options` what they can do, `use(name, target)`, `auto()` for the computer, `log` for words, `over`, `winner` (a team).
- `parts: { harm, choose }`. Hooks: onTurn, onMove, onHurt, onHeal, onEffect, onFaint, onEnd, onMiss.

## inventory
> Bags, hotbars, chests, clothes, and making new things from old

Presets: backpack, pockets, hotbar, chest, belt, heavy.

```js
import { inventory } from 'kits/inventory'
import { hud } from 'kits/hud'
const show = hud('paper')
const bag = inventory({ preset: 'backpack', recipes: { boat: { needs: { wood: 5, rope: 1 } } }, onAdd: draw, onMake: draw })
function draw() { show.text('bag', Object.entries(bag?.list ?? {}).map(([name, count]) => `${name} ${count}`).join(' · ') || 'Empty', 'top') }
show.button('wood', 'Chop wood', () => bag.add('wood', 1))
show.button('boat', 'Make a boat', () => { if (!bag.make('boat')) show.message('Not enough yet') })
bag.add('rope', 1)
```

- `add(name, count)` gives back how many didn't fit. `remove`, `count`, `has`, `list` (`{ wood: 3 }`), `all` (the slots), `chosen` and `held`, `use()`, `make(name)`, `canMake(name)`, `wear(name)`, `bonus('speed')`, `swap(a, b)`, `moveTo(chest, name)`, `save()`, `load()`.
- `items: { hat: { stack: 1, weight: 2, wear: 'head', gives: { speed: 1 }, icon: '🎩' } }`. `slots`, `stack`, `weight`. Hooks: onAdd, onRemove, onFull, onUse, onWear, onMake.

## economy
> Money: shops, upgrades that cost more each time, clickers, businesses that earn by themselves

Presets: shop, clicker, tycoon, gentle.

```js
import { economy } from 'kits/economy'
import { hud } from 'kits/hud'
import { stage2d } from 'kits/stage-2d'
const stage = stage2d(), show = hud('bold')
const farm = economy({ things: { hen: { cost: 10, earns: 1 }, cow: { cost: 100, earns: 12, needs: { hen: 5 } } } })
stage.canvas.addEventListener('pointerdown', () => farm.tap())
for (const s of farm.shop) show.button(s.name, `Buy a ${s.name}`, () => farm.buy(s.name))
stage.run((dt) => { farm.update(dt); show.text('money', `🪙 ${farm.big(farm.money)}`, 'top') })
```

- A thing has `cost`, `earns` (a second), `grow` (how the price goes up), `most`, `tap`, `times: { all: 2 }`, `needs`. `price(name)`, `buy(name, many)`, `sellOne`, `spend`, `earn`, `owned`, `perSecond`, `shop` for drawing, `whileAway(seconds)`.
- `money`, `perTap`, `grow`, `critical` (percent). Hooks: onEarn, onBuy, onPoor, onUnlock. If the lesson is about buying, let the child write the check and the sum.

## simulation
> Things that live and grow by themselves: pets, crops, customers, fish tanks

Presets: pet, farm, restaurant, aquarium, village.

```js
import { simulation } from 'kits/simulation'
import { stage2d } from 'kits/stage-2d'
import { hud } from 'kits/hud'
const stage = stage2d(), show = hud(), life = simulation({ preset: 'pet' })
show.button('feed', 'Feed', () => life.give('food', 30))
stage.run((dt) => {
  life.update(dt)
  for (const need of Object.keys(life.levels)) show.bar(need, life.levels[need], 100, { corner: 'top-left', label: need })
}, () => stage.text(life.levels[life.worst] < 30 ? '🥺' : '🐶', { x: 0, y: 0 }, 3))
```

- Needs: `needs: { food: { falls: 20, start: 80 } }` (each minute), `levels`, `give(need, much)`, `worst` (the lowest need's name). Crops: `crops: { corn: { stages: 4, seconds: 20, pays: 5 } }`, `plant(kind, place)`, `water(plant)`, `pick(plant)`, `plants`. Customers: `menu: { soup: { seconds: 4, pays: 6 } }`, `guests`, `cook`, `serve`, `patience`.
- `day` seconds, `time`, `isNight`, `speed`, `neverDies`. `parts: { rate: (need, me) => times }`. Hooks: onLow, onDay, onNight, onGrow, onRipe, onDry, onArrive, onServe, onLeave, onReady.

## story
> Talking, choices and quests that branch and remember

Presets: talk, book, comic, silent.

```js
import { story } from 'kits/story'
import { stage2d } from 'kits/stage-2d'
const stage = stage2d('night')
const tale = story({
  start: { who: 'Owl', face: '🦉', text: 'Hoo goes there, {name}?', choices: [{ text: 'A friend', to: 'friend', do: (v) => { v.trust += 1 } }, { text: 'Run!', to: 'run' }] },
  friend: { who: 'Owl', face: '🦉', text: ['Then come in.', 'Mind the step.'] },
  run: { text: 'You run into the dark.' },
}, { vars: { name: 'Sam', trust: 0 } })
tale.go()
stage.run((dt) => tale.update?.(dt), () => stage.text('🌲', { x: 4, y: -4 }, 5))
```

- It draws its own box and buttons, or use `silent` and draw `text` and `choices` yourself, with `choose(i)` and `next()`. A choice may have `if: (vars) => …`. A part may have `to`, `do`. `vars` is what it remembers, `open` whether it's showing.
- Quests: `quests: { cat: { title, steps: [{ text, need: 'fish', count: 3 }] } }`, `begin('cat')`, `tell('fish')` whenever one happens, `log`. Hooks: onNode, onChoice, onEnd, onQuest, onQuestStep, onQuestDone.

## quiz
> Questions: choosing or typing, streaks, timers, hints, and sums it makes up

Presets: quiz, timed, survival, flashcards, sums, times, endless.

```js
import { quiz } from 'kits/quiz'
import { hud } from 'kits/hud'
const show = hud('bold')
const game = quiz([{ ask: 'Which is a planet?', answer: 'Mars', choices: ['Mars', 'Moon', 'Sun'], why: 'The Moon goes round the Earth.' }, { ask: 'How many legs has a spider?', answer: '8', choices: ['6', '8', '10'] }], { preset: 'quiz' })
const ask = () => game.now ? show.menu(game.now.ask, game.now.choices, (i, words) => { show.message(game.answer(words) ? 'Yes!' : 'Not quite', 1); game.next(); ask() }) : show.message(`${game.right} right`, 5)
ask()
```

- `now` has `ask`, `choices`, `hint`, `picture`. `answer(words)`, then `next()`. `score`, `streak`, `right`, `wrong`, `missed`, `over`, `help('half' | 'hint' | 'skip')`. Call `update(dt)` when there's a clock.
- `seconds`, `lives`, `points`, `count`, `level`, `again` (bring back the missed ones). `make: (random, level) => ({ ask, answer, choices })` makes them up. `parts: { same }` is how typed answers are compared. Hooks: onQuestion, onRight, onWrong, onTime, onEnd.

## words
> Word games: typing, guessing letters, unscrambling, five letters, word search, crossword

Presets: typing, letters, scramble, fiveLetters, search, crossword.

```js
import { words } from 'kits/words'
import { hud } from 'kits/hud'
const show = hud('paper'), game = words({ preset: 'typing', words: ['rocket', 'planet', 'comet'], onWord: () => show.message('⭐', 0.6) })
const draw = () => show.text('word', `${game.typed ?? ''} | ${game.word}`, 'top')
addEventListener('keydown', (e) => { if (e.key.length === 1) { game.type(e.key); draw() } })
draw()
```

- typing and letters: `type(letter)`. scramble and fiveLetters: `guess(word)`; fiveLetters gives 'here', 'somewhere' or 'no' for each letter. search: `grid`, `mark(from, to)`. crossword: `placed`, `put(x, y, letter)`. All have `word`, `over`, `won`, `again()`. Show `shown` and `left` for letters, `jumbled` for scramble.
- `words` are your own list. `guesses`, `size`, `count`. On touch, draw letters as buttons. Hooks: onRight, onWrong, onWord, onWin, onLose.

## rhythm
> Playing in time: notes down lanes, tapping to a beat, dancing

Presets: easy, normal, hard, drums, dance, oneButton.

```js
import { stage2d } from 'kits/stage-2d'
import { rhythm } from 'kits/rhythm'
import { input } from 'kits/input'
const stage = stage2d({ preset: 'night', tall: 12 }), game = rhythm({ preset: 'easy', song: ['1..', '.1.', '..1', '1.1'], loop: true })
let word = ''
const tap = (lane) => { word = game.tap(lane) ?? '' }
input({ canvas: stage.canvas, stick: false, actions: { 0: ['KeyA', 'ArrowLeft'], 1: ['KeyS', 'ArrowDown'], 2: ['KeyD', 'ArrowRight'] }, onPress: (n) => tap(Number(n)), onTap: (p) => tap(Math.floor((p.x / innerWidth) * game.L)) })
stage.run((dt) => game.update(dt), () => {
  for (let l = 0; l < game.L; l++) stage.circle({ x: l * 3 - 3, y: -4 }, 0.8 + game.pulse * 0.2, '#ffffff33')
  for (const n of game.notes) if (!n.state) stage.circle({ x: n.lane * 3 - 3, y: -4 + (n.at - game.time) * 5 }, 0.7, '#ffd166')
  stage.text(word, { x: 0, y: 3 }, 1)
})
```

- `song`: a line for each half beat, a letter for each lane, with a digit, `x` or `o` a note. Or `[{ beat, lane }]`. Leave it out to have one made (`bars`, `density`). `tempo`, `lanes`, `perfect` and `good` in seconds.
- `tap(lane)` gives 'perfect', 'good' or null. `score`, `combo`, `hits`, `stars`, `over`, `beat`, `pulse`. Play sound with `kits/audio` in `onBeat`. Hooks: onBeat, onHit, onMiss, onEmpty, onEnd, onFail.

## progress
> Getting better: experience, levels, badges, stars, unlocking, skills

Presets: hero, quick, slow, stars.

```js
import { progress } from 'kits/progress'
import { hud } from 'kits/hud'
const show = hud('bold')
const hero = progress({ preset: 'quick', badges: { jumper: { text: 'Jump 5 times', need: { jumps: 5 } } }, onLevel: (n) => show.message(`Level ${n}!`), onBadge: (b) => show.message(`🏅 ${b}`) })
show.button('jump', 'Jump', () => { hero.count('jumps'); hero.gain(20); show.bar('xp', hero.part, 1, { corner: 'top' }) })
```

- `gain(much)`, `level`, `part` (0 to 1 to the next), `count(what, many)`, `counts`, `award(badge)`, `got`. `finish(level, stars)`, `stars`, `isOpen(name)` with `unlocks: { cave: { level: 3 } }`. `skills: { speed: { cost: 1, most: 3, gives: { speed: 1 } } }`, `learn(name)`, `bonus('speed')`. `save()`, `load()`.
- `first` (for level 2), `grow`, `most`. Hooks: onExperience, onLevel, onBadge, onUnlock, onSkill.

## players
> Several people on one screen: own keys and touch areas, teams, turns, scores

Presets: two, four, turns, oneButton, teams.

```js
import { stage2d } from 'kits/stage-2d'
import { players } from 'kits/players'
const stage = stage2d('top'), game = players({ preset: 'two', onScore: () => {} })
const cats = game.all.map((p, i) => ({ x: i * 6 - 3, z: 0 }))
stage.run((dt) => {
  game.update(dt)
  game.all.forEach((p, i) => { cats[i].x += p.x * dt * 5; cats[i].z -= p.y * dt * 5 })
}, () => cats.forEach((c, i) => { stage.circle(c, 0.9, game.all[i].color); stage.text(i ? '🐯' : '🐱', c, 1.2, { middle: true }) }))
```

- Each has `x`, `y`, `pressing('go')`, `score`, `name`, `color`, `team`, `out`. Player 1 has W A S D and Space, player 2 the arrow keys and Enter. Touch gets a part of the screen each, and gamepads work.
- `score(player, much)`, `lose(player)`, `next()` and `now` for turns, `turnTime`, `order` (highest score first). Hooks: onPress(player, button), onTurn, onScore, onWin, onTime. For two views, see `kits/camera`.

## drawing
> Drawing and painting: brushes, stamps, filling, pixels, mirrors, undo

Presets: paper, pixels, chalk, mandala, stamps, glass.

```js
import { drawing } from 'kits/drawing'
import { hud } from 'kits/hud'
const show = hud('paper'), art = drawing({ preset: 'mandala', size: 6, color: '#ef476f' })
art.attach()
show.button('undo', '↩️', () => art.undo())
show.button('rainbow', '🌈', () => { art.rainbow = !art.rainbow })
```

- `tool`: pen, marker, chalk, spray, rubber, stamp, fill, line, box, circle, pick. `color`, `size`, `stamp`, `mirror` (how many ways), `pixels` (squares across), `paper`. `undo`, `redo`, `wipe`, `picture`, `canvas`.
- `attach()` fits it to the page and lets fingers draw. `parts: { brush: (pen, from, to, me) => true }` for a brush of your own. Hooks: onStroke, onChange.

## music-maker
> Making music: a grid of steps, drums and tunes, and an instrument to play

Presets: tune, drums, band, spooky, robot, piano.

```js
import { stage2d } from 'kits/stage-2d'
import { musicMaker } from 'kits/music-maker'
import { hud } from 'kits/hud'
const stage = stage2d('night'), show = hud(), song = musicMaker({ preset: 'tune', tempo: 110 })
song.surprise()
show.button('play', '▶️ / ⏸️', () => (song.playing ? song.stop() : song.start()))
stage.canvas.addEventListener('pointerdown', (e) => { const c = song.cellAt(e.clientX, e.clientY); if (c) song.toggle(c.row, c.step) })
stage.run(() => {}, (pen) => song.draw(pen, { x: 10, y: 60, w: innerWidth - 20, h: innerHeight - 160 }))
```

- `rows`: drum names (kick, snare, hat, clap, tom, bell), notes such as 'C4', or `{ name, note, shape }`; or let `scale` (happy, major, minor, blues, all), `key` and `notes` make them. `steps`, `swing`, `shape`. `play1(row)` for one note, `cells`, `at`, `save()`, `load()`. Hooks: onStep, onNote, onEnd.

## designer
> Dressing up and making: characters, pets, cakes, cars from parts, with colours and undo

Presets: blank, face.

```js
import { stage2d } from 'kits/stage-2d'
import { designer, blob, slab } from 'kits/designer'
import { hud } from 'kits/hud'
const stage = stage2d(), show = hud('paper')
const cake = designer({ slots: { base: { options: { round: (p, c) => blob(p, c, 0, 0.3, 0.8, 0.5), square: (p, c) => slab(p, c, -0.7, -0.1, 1.4, 0.8) }, colors: ['#f4a261', '#6d4c41'] }, top: { options: { none: null, cherry: '🍒', star: '⭐' } } } })
show.button('mix', 'Surprise me', () => cake.surprise())
show.button('top', 'Cherry', () => cake.choose('top', 'cherry'))
stage.run(() => {}, (pen) => cake.draw(pen, innerWidth / 2, innerHeight / 2, 120))
```

- `slots` are drawn in order. An option is a drawing `(pen, color)` from about -1 to 1, an emoji, or null. `choose(slot, option)`, `paint(slot, color)`, `surprise()`, `look`, `undo()`, `redo()`, `likeness(other)` from 0 to 1 for a “make one like this” game.
- `budget` with `costs: { cherry: 5 }` on a slot, `rules: [{ if: { hat: 'crown' }, not: { hair: 'tall' } }]`. Hooks: onChange, onRefuse.

## charts
> Live graphs, and experiments with sliders

Presets: line, bars, pie, dots, area, dark, race.

```js
import { chart, sliders } from 'kits/charts'
import { stage2d } from 'kits/stage-2d'
const stage = stage2d(), { values } = sliders({ rain: { from: 0, to: 10, value: 4, label: 'Rain' } }), plot = chart({ preset: 'line', title: 'Plant height', x: 'seconds', y: 'cm' })
let height = 0
const time = stage.run((dt) => { height += values.rain * dt }, (pen) => plot.draw(pen, { x: 20, y: 80, w: innerWidth - 40, h: innerHeight - 200 }))
time.every(0.3, () => plot.add('plant', height))
```

- Lines: `add(name, y)`, one point after another. Bars, pie and race: `set(name, number)`. Dots: `set(name, [{ x, y, size }])`. `low`, `high`, `most`, `colors`, `fill`, `smooth`.
- `model((state, dt) => …, start)`, also from `kits/charts`, runs an experiment: call its `update(dt)`, read its `state`.
