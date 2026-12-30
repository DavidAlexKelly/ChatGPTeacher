// Whether the kits do what their guides say.
import './kits-hooks.mjs'
import './page.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'

const kit = async (name) => import(`../kits/${name}.js`)
const go = (me, seconds, each) => { for (let i = 0; i < Math.round(seconds * 60); i++) { each?.(i); me.update(1 / 60) } return me }
const near = (a, b, by = 0.1, what = '') => assert(Math.abs(a - b) <= by, `${what} ${a} isn't near ${b}`)

test('core: getters stay live, parts are given the usual one, mistakes are explained', async () => {
  const { configure, extend, pushOut, clear, angleGap } = await kit('core')
  let n = 1; const me = extend({}, { get n() { return n } }); n = 5; assert.equal(me.n, 5)
  const c = configure('x', { settings: { speed: 1 }, parts: { go: (v) => v + 1 } }, { parts: { go: (v, usual) => usual(v) * 10 } }); assert.equal(c.parts.go(1), 20)
  assert.throws(() => configure('x', { settings: { speed: 1 } }, { sped: 2 }), /Did you mean "speed"/)
  const it = { x: 0.8, z: 0 }; pushOut(it, 0.5, [{ x: 0, z: 0, w: 1, d: 1 }]); near(it.x, 1, 1e-9)
  assert.equal(clear({ x: -5, z: 0 }, { x: 5, z: 0 }, [{ x: 0, z: 0, w: 1, d: 1 }]), false); assert.equal(clear({ x: -5, z: 3 }, { x: 5, z: 3 }, [{ x: 0, z: 0, w: 1, d: 1 }]), true)
  near(angleGap(3, -3), 0.283, 0.01)
})
test('random: the same seed gives the same game', async () => {
  const { random } = await kit('random'); const [a, b] = [random('x'), random('x')]
  for (let i = 0; i < 20; i++) assert.equal(a.next(), b.next())
  const bag = a.bag([1, 2, 3]); assert.deepEqual([bag(), bag(), bag()].sort(), [1, 2, 3]); for (let i = 0; i < 50; i++) { const r = a.roll('2d6+1'); assert(r >= 3 && r <= 13) }
})
test('time, moving smoothly, states and undo', async () => {
  const { timers } = await kit('loop'), { animator } = await kit('animate'), { machine, history } = await kit('state')
  const t = timers(); let n = 0; const off = t.every(0.5, () => n++); go(t, 2.05); assert.equal(n, 4); off(); go(t, 1); assert.equal(n, 4)
  const a = animator(), o = { x: 0 }; const done = a.to(o, { x: 10 }, 0.5); go(a, 0.6); await done; assert.equal(o.x, 10)
  const m = machine({ wait: { next: { go: 1 } }, go: {} }); go(m, 1.1); assert(m.is('go'))
  const h = history({ a: 1 }); h.change((v) => { v.a = 2 }); assert.equal(h.undo().a, 1); assert.equal(h.redo().a, 2)
})
test('vehicle: goes, turns right, slides if it hovers, and stops at walls', async () => {
  const { vehicle } = await kit('vehicle')
  const run = (o) => { const c = vehicle(o); c.gas = 1; go(c, 2); c.steer = 1; go(c, 0.7); return c }
  const car = run('car'), boat = run('hoverboat')
  assert(car.z < -10 && car.x > 0.5, 'goes away, then right'); assert(Math.abs(boat.slide) > Math.abs(car.slide) * 2, 'a hoverboat slides more'); assert(boat.y > 0.3)
  let hit = 0; const c = vehicle({ walls: [{ x: 0, z: -15, w: 40, d: 2 }], onHit: () => hit++ }); c.gas = 1; go(c, 4); assert(hit > 0 && c.z > -14)
  const still = vehicle(); go(still, 2); assert.equal(still.z, 0, 'nothing happens by itself')
  const back = vehicle(); back.brake = 1; go(back, 1); assert(back.z > 0.5)
  const { track } = await kit('track'), coaster = track('coaster'), cart = vehicle({ preset: 'train', rail: coaster }); cart.gas = 1; go(cart, 5); assert(cart.along > 10); near(cart.y, coaster.at(cart.along).y, 0.01)
})
test('flying, space and swimming', async () => {
  const { flight } = await kit('flight'), { space } = await kit('space'), { swim } = await kit('swim')
  const p = flight(); p.gas = 1; p.climb = 1; go(p, 3); assert(p.y > 15 && p.z < -20); const d = flight('drone'); go(d, 3); near(d.y, 10, 0.2, 'a drone stays put')
  const planet = { x: 10, z: 0, r: 2, pull: 9 }, s = space({ preset: 'orbiter', planets: [planet] }); s.orbit(planet); let [lo, hi] = [99, 0]; go(s, 20, () => { const f = Math.hypot(s.x - 10, s.z); lo = Math.min(lo, f); hi = Math.max(hi, f) }); assert(hi - lo < 1.5, `round orbit: ${lo} to ${hi}`)
  let landed = 0; const l = space({ preset: 'lander', y: 3, pads: [{ x: 0, y: 0, w: 4 }], softLanding: 9, onLand: () => landed++ }); go(l, 4); assert.equal(landed, 1)
  let out = 0; const f = swim({ preset: 'diver', air: 2, onDrown: () => out++ }); go(f, 3); assert.equal(out, 1)
})
test('platformer: how high it jumps, second jumps, slopes, lifts, one-way floors', async () => {
  const { platformer } = await kit('platformer'), floor = { x: 0, y: -0.5, w: 60, h: 1 }
  const top = (o, press) => { const p = platformer({ solids: [floor], ...o }); let hi = 0; go(p, 0.2); go(p, 1.4, (i) => { p.jump = press(i); hi = Math.max(hi, p.y) }); return hi }
  near(top({ jumpHeight: 3 }, () => true), 3, 0.15); assert(top({ jumpHeight: 3 }, (i) => i < 4) < 2, 'a tap is a small jump'); assert(top({ jumps: 2 }, (i) => i < 20 || i > 24) > 4.5)
  const up = platformer({ x: -2, solids: [floor, { x: 1, y: 1, w: 4, h: 2, slope: 1 }, { x: 5, y: 1, w: 4, h: 2 }] }); up.move = 1; go(up, 0.9); near(up.y, 2, 0.1, 'walks up a slope')
  const lift = { x: 0, y: 0, w: 3, h: 1, vy: 1 }, rider = platformer({ y: 0.6, solids: [lift] }); go(rider, 2, () => { lift.y += 1 / 60 }); near(rider.y, lift.y + 0.5, 0.1, 'carried by a lift')
  const one = platformer({ solids: [floor, { x: 0, y: 2, w: 3, h: 0.3, oneWay: true }] }); go(one, 0.2); go(one, 1.5, () => { one.jump = true }); near(one.y, 2.15, 0.05, 'through and on to it')
})
test('walking: third person goes where the camera looks, grid steps are exact', async () => {
  const { thirdPerson } = await kit('third-person'), { topDown } = await kit('top-down')
  const p = thirdPerson({ view: -Math.PI / 2 }); p.move = { x: 0, y: 1 }; go(p, 1); assert(p.x > 3 && Math.abs(p.z) < 0.3)
  const g = topDown({ preset: 'grid', walls: [{ x: 3, z: 0, w: 1, d: 1 }] }); g.move = { x: 1, y: 0 }; go(g, 2); assert.equal(g.x, 2); assert.equal(g.z, 0)
})
test('riding, swinging and running', async () => {
  const { ride } = await kit('ride'), { swing } = await kit('swing'), { runner } = await kit('runner')
  const down = ride({ preset: 'ski', ground: (x) => -x * 0.4 }); go(down, 3); assert(down.x > 20)
  const s = swing({ preset: 'pendulum', x: 4, y: 0, anchors: [{ x: 0, y: 4 }] }); s.attach(); go(s, 5); near(Math.hypot(s.x, s.y - 4), s.length, 0.01)
  const r = runner({ preset: 'lanes', parts: { next: () => [{ lane: 1, w: 1.6, h: 1 }] } }); go(r, 5); assert(r.over); const dodge = runner({ parts: { next: () => [{ lane: 1, w: 1.6, h: 1 }] } }); dodge.press('left'); go(dodge, 5); assert(!dodge.over)
})
test('throwing, balls and sport', async () => {
  const { launcher } = await kit('launcher'), { ball } = await kit('ball'), { sports } = await kit('sports')
  const l = launcher({ power: 16 }), t = { x: 6, y: 1, z: -9 }; assert(l.aimAt(t)); const shot = l.fire(); let close = 99; go(l, 3, () => { close = Math.min(close, Math.hypot(shot.x - t.x, shot.y - t.y, shot.z - t.z)) }); assert(close < 0.5, `lands ${close} away`)
  const b = ball({ friction: 0, table: { w: 90, h: 90 } }), [p, q] = [b.add({ z: 3 }), b.add({ z: 0 })]; b.hit(p, 0, 6); go(b, 1); near(b.speedOf(p), 0, 0.5); assert(q.vz < -4)
  let sunk = 0; const pool = ball({ preset: 'pool', holes: [{ x: 0, z: -4, r: 0.7 }], onSink: () => sunk++ }); pool.hit(pool.add(), 0, 8); go(pool, 2); assert.equal(sunk, 1)
  let goals = 0; const m = sports({ you: null, onGoal: () => goals++ }); go(m, 119); assert(goals > 0 && goals < 60, `${goals} goals`); go(m, 9 + goals * 2); assert(m.over)
})
test('physics-2d: things land, bounce and break', async () => {
  const { physics2d } = await kit('physics-2d'); let broke = 0; const w = physics2d({ onBreak: () => broke++ }), box = w.add({ y: 5 }); go(w, 3); near(box.y, 0.5, 0.05); assert(w.still); w.add({ x: 5, y: 12, breaks: 3 }); go(w, 3); assert.equal(broke, 1)
  const j = w.add({ x: -6, y: 6 }); w.join(j, { x: -6, y: 9 }); go(w, 1); near(j.y, 6, 0.3, 'hangs')
})
test('machines, sand and soft things', async () => {
  const { machines } = await kit('machines'), { fluids } = await kit('fluids'), { soft } = await kit('soft')
  const m = machines(), a = m.add('motor', { turns: 1 }), g = m.add('gear', { teeth: 10 }), h = m.add('gear', { teeth: 20 }), k = m.add('gear', { teeth: 10 }); m.link(a, g); m.link(g, h); go(m, 0.1); near(h.now, -0.5, 1e-9); assert(!m.jammed); m.link(h, k); m.link(k, g); go(m, 0.1); assert(m.jammed)
  const on = m.add('switch'), other = m.add('switch'), gate = m.add('gate', { logic: 'and' }), lamp = m.add('lamp'); for (const s of [on, other]) m.link(s, gate, 'wire'); m.link(gate, lamp, 'wire'); m.press(on); go(m, 0.1); assert(!lamp.on); m.press(other); go(m, 0.1); assert(lamp.on)
  const s = fluids('tiny'); s.fill(20, 0, 10, 5, 'sand'); go(s, 3); assert.equal(s.count('sand'), 50); assert.equal(s.get(25, 44), 'sand'); s.clear(); s.fill(0, 40, 60, 5, 'water'); s.set(30, 5, 'sand'); go(s, 3); assert.equal(s.get(30, 44), 'sand', 'sinks'); s.clear(); s.fill(0, 30, 60, 10, 'water'); s.set(30, 44, 'steam'); go(s, 0.7); assert(!Array.from({ length: 5 }, (_, i) => s.get(30, 40 + i)).includes('steam'), 'rises')
  const r = soft(), rope = r.rope(0, 6, 3); go(r, 4); near(rope.end.y, 3, 0.3); const j = r.jelly(5, 4, 1); go(r, 4); assert(j.y > 0.3 && j.y < 1.4, `jelly at ${j.y}`)
})
test('track: laps count only the whole way round', async () => {
  const { track } = await kit('track')
  for (const p of ['oval', 'twisty', 'figure8', 'hills']) { let laps = 0; const t = track({ preset: p, onLap: () => laps++ }), c = { ...t.grid(1)[0] }; for (let d = -4; d < t.long * 2 + 2; d += 0.5) { Object.assign(c, t.at(d, 1)); t.follow(c) } assert.equal(laps, 2, p) }
  const t = track('oval'), c = { ...t.at(1) }; let r; for (let i = 0; i < 30; i++) { Object.assign(c, t.at(i % 2 ? 1 : -1)); r = t.follow(c) } assert.equal(r.lap, 0, 'going back and forth over the line'); const n = t.nearest(t.at(33, 2)); near(n.along, 33, 0.7); near(n.across, 2, 0.1); assert(n.on)
})
test('rivals: get round every track', async () => {
  const { track } = await kit('track'), { vehicle } = await kit('vehicle'), { racer } = await kit('rivals')
  for (const p of ['oval', 'twisty', 'figure8']) { const road = track(p), car = vehicle({ preset: 'kart', parts: { surface: road.surface } }), who = racer(car, road, { mistakes: 0 }); car.reset(road.at(0)); let r; for (let i = 0; i < 60 * 60; i++) { r = who.update(1 / 60); car.update(1 / 60) } assert(r.lap >= 1, `${p}: ${r.lap} laps, ${r.progress | 0} m of ${road.long | 0}`) }
})
test('tiles: squares join up, and things stand where they should', async () => {
  const { tiles } = await kit('tiles'), { platformer } = await kit('platformer')
  const t = tiles('........\n.P...o..\n########'); assert.equal(t.solids.length, 1); assert.equal(t.solids[0].w, 8); const p = platformer({ ...{ x: t.first('player').x, y: t.first('player').y }, solids: t.solids }); go(p, 0.5); near(p.y, 1, 0.01); assert(p.onGround); assert.equal(t.at({ x: 0.5, y: 0.5 }), '#'); t.set({ x: 0.5, y: 0.5 }, '.'); assert.equal(t.solids[0].w, 7)
  assert.throws(() => tiles('Q\nQ'), /legend/)
})
test('dungeon: always finishable, keys before doors', async () => {
  const { dungeon } = await kit('dungeon'), { tiles } = await kit('tiles'); let doors = 0
  for (const preset of ['maze', 'hedge', 'rooms', 'caves', 'castle', 'tiny']) for (let seed = 0; seed < 25; seed++) {
    const d = dungeon({ preset, seed, locks: 2 }), g = d.map.split('\n'), have = new Set(); let keys = 0, opened = new Set(), done = false
    for (let round = 0; round < 6 && !done; round++) { const seen = new Set([`${d.start.i},${d.start.j}`]), todo = [[d.start.i, d.start.j]]; const shut = new Set(); while (todo.length) { const [x, y] = todo.pop(), k = `${x},${y}`; if (g[y][x] === 'K' && !have.has(k)) { have.add(k); keys++ } if (g[y][x] === 'G') done = true; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = `${x + a},${y + b}`, c = g[y + b]?.[x + a]; if (!c || c === '#' || seen.has(n)) continue; if (c === 'D' && !opened.has(n)) { shut.add(n); continue } seen.add(n); todo.push([x + a, y + b]) } } for (const s of shut) if (keys > 0 && !done) { keys--; opened.add(s); doors++; break } }
    assert(done, `${preset} ${seed} can't be finished\n${d.map}`); tiles({ preset: 'top', map: d.map })
  }
  assert(doors > 10, `only ${doors} doors`)
})
test('land, blocks, towns and endless places', async () => {
  const { terrain } = await kit('terrain'), { voxels } = await kit('voxels'), { city } = await kit('city'), { endless } = await kit('endless')
  for (const p of Object.keys(terrain.spec.presets)) { const t = terrain(p); assert(Math.abs(t.ground(0, 0) - t.ground(4, 3)) < 0.01, `${p} is flat to start`); assert.equal(t.scatter(10).length > 3, true, p); assert.equal(t.ground(30, 9), terrain(p).ground(30, 9)) }
  const v = voxels({ preset: 'flat', size: 10 }), p = { x: 5.5, y: 6, z: 5.5, vx: 0, vy: 0, vz: 0 }; for (let i = 0; i < 90; i++) { p.vy -= 0.3; v.move(p, 1 / 60) } near(p.y, 3, 0.02); assert(p.onGround); v.set(7, 3, 5, 'brick'); v.set(7, 4, 5, 'brick'); for (let i = 0; i < 90; i++) { p.vx = 3; p.vy -= 0.3; v.move(p, 1 / 60) } assert(p.x < 6.8, 'stops at a wall'); const hit = v.look({ x: 5.5, y: 4.5, z: 5.5 }, { x: 1, y: 0, z: 0 }); assert.equal(hit.name, 'brick'); assert.equal(hit.next.x, 6); const w = voxels({ preset: 'empty', size: 10 }); w.load(v.save()); assert.equal(w.get(7, 3, 5), 'brick')
  const c = city({ cars: 20 }); let off = 0; go(c, 20, () => { off += c.cars.filter((k) => !c.onRoad(k.x, k.z)).length }); assert.equal(off, 0, 'cars stay on the road'); assert(c.cars.some((k) => k.speed > 2)); assert(c.buildings.every((b) => !c.onRoad(b.x, b.z)))
  let gone = 0; const e = endless((q) => ({ at: q.x }), { preset: 'sideways', onRemove: () => gone++ }); e.update({ x: 0 }); const first = e.pieces.size; e.update({ x: 200 }); assert.equal(e.pieces.size, first + 1); assert(gone > 0)
})
test('placement: rules, money and undo', async () => {
  const { placement } = await kit('placement'); const p = placement({ money: 10, items: { bed: { w: 2, d: 1, cost: 4 }, rug: { w: 3, d: 3, flat: true } } })
  assert(p.place('bed', { x: 3, z: 3 })); assert.equal(p.problem('bed', { x: 3, z: 3 }), 'in the way'); assert.equal(p.problem('bed', { x: -3, z: 3 }), 'outside'); assert.equal(p.problem('rug', { x: 3, z: 3 }), ''); assert(p.place('bed', { x: 8, z: 8 })); assert.equal(p.problem('bed', { x: 5, z: 9 }), 'too expensive'); p.undo(); assert.equal(p.things.length, 1); assert.equal(p.money, 6)
})
test('brains and paths: chasing goes round walls, sight is blocked by them', async () => {
  const { brain } = await kit('brains'), { paths } = await kit('paths'), wall = { x: 0, z: 0, w: 6, d: 1 }
  const g = brain({ preset: 'guard', z: 5, target: { x: 0, z: -4 }, walls: [wall] }); assert(!g.canSee(g.target)); g.target = { x: 0, z: 2 }; assert(g.canSee(g.target)); g.heading = Math.PI; assert(!g.canSee(g.target), 'behind it')
  let got = 0; const c = brain({ preset: 'chaser', z: 5, target: { x: 0.5, z: -4 }, walls: [wall], onReach: () => got++ }); go(c, 9); assert(got > 0, `stuck at ${c.x}, ${c.z}`)
  const f = brain({ preset: 'coward', x: 2, target: { x: 0, z: 0 } }); go(f, 2); assert(Math.hypot(f.x, f.z) > 5)
  const p = paths({ x: -8, z: -8, wide: 16, deep: 16, walls: [wall] }), way = p.find({ x: 0, z: 5 }, { x: 0, z: -5 }); assert(way && way.length < 9); const who = { x: 0, z: 5 }, w = p.walk(who, way, 4); go(w, 9); assert(w.done); near(who.z, -5, 0.01); const shut = paths({ x: -8, z: -8, wide: 16, deep: 16, walls: [{ x: 0, z: 0, w: 40, d: 1 }] }); assert.equal(shut.find({ x: 0, z: 5 }, { x: 0, z: -5 }), null)
  const next = p.field({ x: 0, z: -5 }); let at = { x: 0, z: 5 }; for (let i = 0; i < 60 && next.far(at) > 0.1; i++) at = next(at); assert(next.far(at) < 0.1)
})
test('crowds stay apart and in bounds', async () => {
  const { crowd } = await kit('crowds'); for (const preset of ['flock', 'shoal', 'herd', 'birds', 'crowd']) { const c = crowd({ preset, count: 30 }); go(c, 8); assert(c.all.every((o) => Math.abs(o.x) < 28 && Math.abs(o.z) < 22), preset) }
  let first = 0; const q = crowd({ preset: 'queue', count: 4, target: { x: 0, z: 0 }, onReach: () => first++ }); go(q, 20); assert.equal(first, 1); near(q.all[2].x, 2.4, 0.01)
})
test('health, shots and close fighting', async () => {
  const { health } = await kit('health'), { projectiles } = await kit('projectiles'), { melee } = await kit('melee')
  const h = health('hero'); h.hurt(1); h.hurt(1); assert.equal(h.now, 4, 'safe for a moment'); go(h, 2); h.hurt(9); assert(h.dead && h.lives === 2); go(h, 2); assert(!h.dead && h.now === 5)
  const s = health('shielded'); s.hurt(60); assert.equal(s.now, 50); assert.equal(health({ weak: { fire: 2 } }).hurt(5, { kind: 'fire' }), true)
  let hits = 0; const t = { x: 0, y: 1, z: -8, r: 0.5 }; for (const preset of ['dart', 'laser', 'homing', 'rapid', 'spread', 'rocket']) { hits = 0; const g = projectiles({ preset, onHit: () => hits++ }); g.fire({ x: 0, y: 1, z: 0, heading: 0 }, { at: t }); for (let i = 0; i < 60; i++) g.update(1 / 60, [t]); assert(hits > 0, preset) }
  hits = 0; const side = projectiles({ view: 'side', onHit: () => hits++ }); side.fire({ x: 0, y: 1, facing: 1 }); for (let i = 0; i < 60; i++) side.update(1 / 60, [{ x: 6, y: 0, w: 1, h: 2 }]); assert.equal(hits, 1)
  const blocked = projectiles({ walls: [{ x: 0, z: -4, w: 3, d: 1 }], onHit: () => hits++ }); hits = 0; blocked.fire({ x: 0, y: 1, z: 0, heading: 0 }); for (let i = 0; i < 60; i++) blocked.update(1 / 60, [t]); assert.equal(hits, 0)
  let hurt = 0; const me = { x: 0, z: 0, heading: 0 }, foe = { x: 0, z: -1.2, heading: Math.PI, team: 'b' }, m = melee(me, { onHit: (_, n) => { hurt += n } }); m.attack(); for (let i = 0; i < 30; i++) m.update(1 / 60, [foe]); assert.equal(hurt, 1); foe.fight = melee(foe, { parry: 0 }); foe.fight.blocking = true; m.attack(); for (let i = 0; i < 30; i++) m.update(1 / 60, [foe]); near(hurt, 1.2, 0.01, 'blocked')
})
test('waves, powers, towers and sneaking', async () => {
  const { waves, boss } = await kit('waves'), { powers } = await kit('powers'), { towers } = await kit('towers'), { stealth } = await kit('stealth')
  const got = []; let won = 0; const w = waves({ list: [{ slime: 2 }, { bat: 1, boss: 'king' }], onSpawn: (k) => got.push(k), onWin: () => won++ }); go(w, 30, () => { if (w.alive) w.gone() }); assert.deepEqual(got.slice(0, 2), ['slime', 'slime']); assert.equal(got.at(-1), 'king'); assert.equal(won, 1)
  const life = { part: 1 }, seen = [], b = boss([{ from: 1, moves: [() => seen.push('a')] }, { from: 0.5, moves: [[0.5, () => seen.push('b')]] }], { health: life }); go(b, 2); life.part = 0.4; go(b, 3); assert(seen.includes('a') && seen.at(-1) === 'b')
  const who = { speed: 5 }, p = powers(who, 'arcade'); p.give('fast'); p.give('slow'); near(who.speed, 4.25, 0.01); go(p, 6); assert.equal(who.speed, 5); assert(!('jumps' in who) || who.jumps === undefined)
  const m = powers({}, 'magic'); assert(m.use('fireball')); assert(!m.use('fireball')); go(m, 0.6); assert(m.use('fireball'))
  const t = towers({ route: [{ x: -9, z: 0 }, { x: 9, z: 0 }] }); assert.equal(t.problem('shooter', { x: 0, z: 0.2 }), 'on the route'); t.build('shooter', { x: 0, z: 2 }); t.send(); go(t, 12); assert.equal(t.lives, 20); assert.equal(t.money, 80); t.send('tank'); go(t, 30); assert.equal(t.lives, 19)
  const s = stealth(), eye = { x: 0, z: 5, heading: 0 }; s.watchers.push(eye); for (let i = 0; i < 240; i++) s.update(1 / 60, { x: 0, z: 0 }); assert(eye.spotted); const q = stealth({ walls: [{ x: 0, z: 2, w: 9, d: 1 }] }), other = { x: 0, z: 5, heading: 0 }; q.watchers.push(other); for (let i = 0; i < 240; i++) q.update(1 / 60, { x: 0, z: 0 }); assert(!other.spotted)
})
test('board games follow the real rules', async () => {
  const { board } = await kit('board')
  const c = board('chess'); assert.equal(c.moves().length, 20); assert(!c.play(4, 3, { x: 4, y: 6 })); for (const [fx, fy, x, y] of [[5, 6, 5, 5], [4, 1, 4, 3], [6, 6, 6, 4], [3, 0, 7, 4]]) assert(c.play(x, y, { x: fx, y: fy })); assert.equal(c.winner, 'black', 'fool’s mate')
  const four = board('connect4'); for (const x of [0, 1, 0, 1, 0, 1, 0]) four.play(x); assert.equal(four.winner, 'red'); assert.equal(four.wonBy.length, 4)
  assert.equal(board('reversi').moves().length, 4); assert.equal(board('draughts').moves().length, 7)
  const d = board('draughts'); d.cells = d.cells.map((r) => r.map(() => null)); d.cells[5][2] = { who: 0, kind: 'man' }; d.cells[4][3] = { who: 1, kind: 'man' }; d.cells[2][5] = { who: 1, kind: 'man' }; assert(d.play(4, 3, { x: 2, y: 5 })); assert.equal(d.turn, 0, 'takes again'); assert(d.play(6, 1, { x: 4, y: 3 })); assert.equal(d.winner, 'white')
  for (let i = 0; i < 6; i++) { const n = board({ depth: 9, mistakes: 0 }); while (n.over === null) n.think(); assert.equal(n.over, 'draw', 'two perfect players draw') }
  for (const p of ['draughts', 'reversi', 'connect4', 'chess']) { const g = board({ preset: p, depth: 1 }); for (let i = 0; i < 150 && g.over === null; i++) g.think(); if (p !== 'chess' && p !== 'draughts') assert(g.over !== null, p) }
})
test('grid puzzles can be won and lost', async () => {
  const { gridPuzzle } = await kit('grid-puzzle')
  const s = gridPuzzle({ preset: 'pushing', level: '######\n#P$. #\n######' }); assert(s.press('right')); assert(s.won); s.undo; const l = gridPuzzle({ preset: 'lights', wide: 2, high: 2 }); for (let i = 0; i < 400 && !l.over; i++) l.tap(Math.floor(Math.random() * 2), Math.floor(Math.random() * 2)); assert(l.won)
  const m = gridPuzzle({ seed: 3 }), h = m.hint(); assert(h); m.tap(h[0].x, h[0].y); assert(m.tap(h[1].x, h[1].y)); assert(m.score > 0); assert(m.cells.flat().every(Boolean))
  const f = gridPuzzle({ preset: 'falling', wide: 4, high: 6, shapes: [['1111']] }); f.press('drop'); assert.equal(f.lines, 1); const over = gridPuzzle({ preset: 'falling', wide: 6, high: 6 }); for (let i = 0; i < 60; i++) over.press('drop'); assert(over.over)
  const mines = gridPuzzle('mines'); mines.tap(4, 4); assert(!mines.over); mines.cells.forEach((r, y) => r.forEach((v, x) => { if (v >= 0) mines.tap(x, y) })); assert(mines.won)
  const sn = gridPuzzle('snake'); go(sn, 4); assert(sn.over && !sn.won); const two = gridPuzzle({ preset: 'twos', goal: 32 }); for (let i = 0; i < 4000 && !two.over && !two.won; i++) two.press(['left', 'down', 'right', 'up'][i % 4]); assert(two.won || two.over); const sl = gridPuzzle({ preset: 'sliding', wide: 3, high: 3 }); assert.equal(new Set(sl.cells.flat()).size, 9); assert(!sl.over)
})
test('cards, battles, bags, shops, growing, talking', async () => {
  const { cards } = await kit('cards'), { battle } = await kit('turns'), { inventory } = await kit('inventory'), { economy, big } = await kit('economy'), { simulation } = await kit('simulation')
  const c = cards('matching'); assert.equal(c.hand.length, 7); assert.equal(c.piles.draw.length, 104 - 14); c.flip(); assert.equal(c.piles.discard.length, 1); assert.equal(c.twentyOne([{ rank: 'A' }, { rank: 'K', value: 13 }]), 21); assert.equal(c.twentyOne([{ rank: 'A' }, { rank: '9', value: 9 }, { rank: '5', value: 5 }]), 15)
  const p = cards('pairs'); p.layOut(); for (const x of p.table) for (const y of p.table) if (x !== y && x.rank === y.rank && !x.found) { p.turnOver(x); assert.equal(p.turnOver(y), 'match') } assert(p.over)
  const b = battle({ fighters: [{ name: 'Fox', element: 'fire' }, { name: 'Leaf', team: 1, element: 'plant', health: 30 }], seed: 1 }); for (let i = 0; i < 90 && !b.over; i++) b.auto(); assert(b.over && b.winner === 0)
  const bag = inventory({ slots: 2, stack: 10, recipes: { plank: { needs: { wood: 2 }, makes: 4 } } }); assert.equal(bag.add('wood', 25), 5); assert(!bag.make('plank')); assert.equal(bag.count('wood'), 20, 'nothing is lost when there’s no room'); bag.remove('wood', 10); assert(bag.make('plank')); assert.equal(bag.count('plank'), 4)
  const e = economy('clicker'); e.earn(100); assert(e.buy('helper')); assert.equal(e.price('helper'), 18); near(e.perSecond, 0.2, 1e-9); assert.equal(big(1234567), '1.23 million'); assert(!e.buy('factory'))
  const pet = simulation('pet'); go(pet, 60); assert(pet.levels.food < 72); pet.give('food'); const farm = simulation('farm'), plant = farm.plant('wheat'); go(farm, 13); assert(plant.ripe); assert.equal(farm.pick(plant), 3)
})
test('quizzes, words, rhythm and getting better', async () => {
  const { quiz } = await kit('quiz'), { words } = await kit('words'), { rhythm } = await kit('rhythm'), { progress } = await kit('progress')
  const q = quiz([{ ask: 'France?', answer: ['Paris'] }]); assert(q.answer(' PARIS! ')); assert.equal(q.next(), null); assert(q.over); const s = quiz('sums' && [], { preset: 'sums', count: 30 }); while (!s.over) { assert.equal(new Set(s.now.choices).size, 4); assert(s.now.choices.includes(s.now.answer)); s.answer(s.now.answer); s.next() } assert.equal(s.right, 30)
  const g = words({ preset: 'fiveLetters', words: ['apple'] }); assert.deepEqual(g.guess('paper'), ['somewhere', 'somewhere', 'here', 'somewhere', 'no']); g.guess('apple'); assert(g.won); const x = words('crossword'); assert(x.placed.length >= 3); for (const p of x.placed) [...p.word].forEach((l, i) => x.put(p.x + (p.down ? 0 : i), p.y + (p.down ? i : 0), l)); assert(x.won); const f = words('search'); for (const h of f.hidden) f.mark(h.to, h.from); assert(f.won); const l = words({ preset: 'letters', words: ['cat'] }); for (const k of 'xcat') l.type(k); assert(l.won); const ty = words({ words: ['cat'] }); for (const k of 'cat') assert(ty.type(k)); assert.equal(ty.finished, 1)
  const r = rhythm({ song: [{ beat: 0, lane: 0 }, { beat: 1, lane: 1 }], tempo: 60 }); while (r.time < 0) r.update(1 / 60); assert.equal(r.tap(0), 'perfect'); assert.equal(r.tap(0), null); go(r, 4); assert.equal(r.hits.miss, 1); assert(r.over)
  const p = progress({ badges: { high: { need: { level: 2 } } }, unlocks: { cave: { badge: 'high' } } }); assert(!p.isOpen('cave')); p.gain(100); assert.equal(p.level, 2); assert(p.isOpen('cave')); const again = progress({ badges: p.badges }); again.load(p.save()); assert.equal(again.level, 2); assert(again.got.has('high'))
})
test('first person: running, crouching, swimming, climbing, and nothing unless it’s asked for', async () => {
  const THREE = await import('three'), { key } = await import('./page.mjs'), { firstPerson } = await kit('first-person')
  const world = new THREE.Group(), box = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d)); m.position.set(x, y, z); world.add(m) }
  box(60, 1, 60, 0, -0.5, 0); box(4, 1, 4, 0, 1.7, -8); box(4, 3, 1, 20, 1.5, -3)
  const make = (o) => firstPerson({ camera: new THREE.PerspectiveCamera(), canvas: document.createElement('canvas'), world, start: [0, 0.1, 0], ...o })
  const far = (o, keys, seconds = 1) => { const p = make(o); go(p, 0.2); keys.forEach((k) => key(k)); go(p, seconds); keys.forEach((k) => key(k, false)); p.dispose(); return p }
  const walk = far({}, ['KeyW']).position.z; near(far({}, ['KeyW', 'ShiftLeft']).position.z, walk, 0.01); assert(far({ run: 2 }, ['KeyS', 'ShiftLeft']).position.z > -walk * 1.7)
  const under = far({ crouch: 0.5 }, ['KeyW', 'KeyC'], 3); assert(under.position.z < -7 && under.crouching, `under the shelf ${under.position.z}`); assert(far({}, ['KeyW'], 3).position.z > -6, 'too tall otherwise')
  go(under, 1); assert(under.crouching, 'can’t stand up under it')
  let landed = 0; const twice = make({ jumps: 2, onLand: () => landed++ }); go(twice, 0.2); key('Space'); go(twice, 0.3); key('Space', false); go(twice, 0.05); key('Space'); go(twice, 0.3); assert(twice.position.y > 2); key('Space', false); go(twice, 2); assert.equal(landed, 1); twice.dispose()
  const swim = far({ start: [0, 1, 0], water: [{ x: 0, z: 0, w: 20, d: 20, y: 5 }] }, ['KeyW']); assert(swim.swimming); const up = far({ start: [20, 0.1, 0], ladders: [{ x: 20, z: -2.2, h: 4 }] }, ['KeyW'], 2.2); assert(up.position.y > 2.5, `climbed to ${up.position.y}`)
})
test('the game can decide when to jump, a camera stays in front of walls', async () => {
  const THREE = await import('three'), { firstPerson } = await kit('first-person'), { follow } = await kit('camera'), { key } = await import('./page.mjs')
  const world = new THREE.Group(), floor = new THREE.Mesh(new THREE.BoxGeometry(20, 1, 20)); floor.position.y = -0.5; world.add(floor)
  const p = firstPerson({ camera: new THREE.PerspectiveCamera(), canvas: document.createElement('canvas'), world, start: [0, 0.1, 0], jumpAlone: false })
  go(p, 0.3); key('Space'); go(p, 0.2); key('Space', false); assert(p.position.y < 0.1); assert(p.leap()); assert(!p.leap()); go(p, 0.2); assert(p.position.y > 0.5); p.dispose()
  const camera = new THREE.PerspectiveCamera(), c = follow({ camera, target: { x: 0, y: 0, z: 0, heading: 0 }, distance: 8, walls: [{ x: 0, z: 4, w: 10, d: 1, h: 5 }] }); c.update(1 / 60)
  assert(camera.position.z > 0.5 && camera.position.z < 3.5, `${camera.position.z}`)
  c.walls = [{ x: 0, z: 4, w: 10, d: 1, h: 0.5 }]; c.cut(); c.update(1 / 60); near(camera.position.z, 8, 0.2)
})
test('a board game is over before anyone hears about the winning move, and wins once', async () => {
  const { board } = await kit('board'); let wins = 0, overs = 0
  const t = board({ onMove: () => { if (t.over === null) return; overs++ }, onWin: () => wins++ })
  for (const [x, y] of [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0]]) t.play(x, y)
  assert.equal(t.over, 0); assert.equal(wins, 1); assert.equal(overs, 1); assert.equal(t.play(2, 2), false)
})
test('paint fired along the ground from above still hits, and your own blocks join the usual ones', async () => {
  const { projectiles } = await kit('projectiles'), { voxels } = await kit('voxels'); let hits = 0
  const shots = projectiles({ preset: 'paint', onHit: () => hits++ }), slime = { x: 0, y: 0, z: -4, r: 0.7 }
  shots.fire({ x: 0, y: 0, z: 5, heading: 0 }, { at: slime }); for (let i = 0; i < 60; i++) shots.update(1 / 60, [slime]); assert.equal(hits, 1)
  const falls = projectiles({ preset: 'paint', life: 9 }); falls.fire({ x: 0, y: 1, z: 0, heading: 0 }); for (let i = 0; i < 60; i++) falls.update(1 / 60, []); assert.equal(falls.all.length, 0)
  const world = voxels({ size: 8, blocks: { candy: '#ff70a6' } }); assert(world.ground(3, 3) > 0); world.set(1, 20, 1, 'candy'); assert.equal(world.get(1, 20, 1), 'candy')
})
test('the server and the engine know the same ways to feel', async () => {
  const { readFileSync } = await import('node:fs'), { FEELS } = await kit('vehicle')
  const list = readFileSync(new URL('../../crates/core/src/maker.rs', import.meta.url), 'utf8').match(/pub const FEELS: &\[&str\] = &\[([^\]]*)\]/)[1]
  assert.deepEqual([...list.matchAll(/"(\w+)"/g)].map((m) => m[1]).sort(), Object.keys(FEELS).sort())
  const told = readFileSync(new URL('../../skills/parts.md', import.meta.url), 'utf8'); for (const f of Object.keys(FEELS)) assert(told.includes(`\`${f}\``), f)
})
test('every sound in Maker\'s menu is one there is, and the AI is told of them all', async () => {
  const { readFileSync } = await import('node:fs'), { SOUNDS } = await kit('audio'), read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
  const menu = JSON.parse(read('app/src/maker/blocks.json')).find((b) => b.op === 'sound').in.sound.options.map((o) => o[0])
  assert.deepEqual([...menu].sort(), Object.keys(SOUNDS).sort())
  const told = read('skills/blocks.md').match(/It has: ([^.]+)\./)[1].split(', '); assert.deepEqual(told, menu)
})
