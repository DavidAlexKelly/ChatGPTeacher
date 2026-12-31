// Every kit, with every preset and with silly numbers. Run with: npm test
import './kits-hooks.mjs'
import { all, key } from './page.mjs'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import test from 'node:test'

const kit = async (name, what) => (await import(`../kits/${name}.js`))[what]
const go = (me, seconds = 3, each) => { for (let i = 0; i < seconds * 60; i++) { each?.(i, me); me.update(1 / 60) } return me }
const route = [{ x: -8, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 8 }]
const wall = { x: 0, z: -6, w: 8, d: 1 }
const slab = { x: 0, y: -0.5, w: 60, h: 1 }
const walk = (i, me) => { me.move = { x: Math.sin(i / 20), y: Math.cos(i / 33) }; me.jump = i % 40 < 5; me.dash = i % 50 === 0; me.roll = i % 70 === 0; me.run = i % 90 > 40 }
// How to make each one, and how to use it a little.
const KITS = {
  vehicle: ['vehicle', (f, o) => go(f({ walls: [wall], ...o }), 4, (i, c) => { c.gas = i % 100 < 70 ? 1 : 0; c.brake = i % 100 > 80 ? 1 : 0; c.steer = Math.sin(i / 30); c.boost = i % 60 < 9 })],
  flight: ['flight', (f, o) => go(f({ walls: [wall], ...o }), 4, (i, c) => { c.gas = 1; c.steer = Math.sin(i / 30); c.climb = Math.cos(i / 25); c.flap = i % 30 === 0 })],
  space: ['space', (f, o) => { const p = f({ planets: [{ x: 9, y: 0, z: 0, r: 3, pull: 6 }], ...o }); p.orbit(p.planets[0]); go(p, 4, (i, c) => { c.thrust = i % 60 < 30 ? 1 : 0; c.steer = Math.sin(i / 30) }); p.ahead(3); return p }],
  platformer: ['platformer', (f, o) => go(f({ solids: [slab, { x: 5, y: 1, w: 2, h: 0.5, oneWay: true }, { x: -5, y: 1, w: 4, h: 2, slope: 1 }], ladders: [{ x: 8, y: 2, w: 1, h: 4 }], ...o }), 5, (i, me) => { me.move = Math.sin(i / 40); me.jump = i % 50 < 10; me.dash = i % 80 === 0; me.up = i % 90 > 60; me.fly = i % 70 > 50 })],
  'third-person': ['thirdPerson', (f, o) => go(f({ walls: [wall], platforms: [{ x: 3, y: 0.5, z: 0, w: 3, h: 1, d: 3 }], ...o }), 4, walk)],
  'top-down': ['topDown', (f, o) => go(f({ walls: [wall], ...o }), 4, walk)],
  runner: ['runner', (f, o) => go(f(o), 8, (i, me) => { if (i % 31 === 0) me.press(['left', 'jump', 'right', 'duck'][i % 4]) })],
  swing: ['swing', (f, o) => { const s = f({ y: 5, x: 1, anchors: [{ x: 4, y: 9 }], ...o }); s.attach(); go(s, 2, (i) => { s.move = 1; s.reel = i % 60 > 40 ? 1 : 0 }); s.release(); return go(s, 1) }],
  ride: ['ride', (f, o) => go(f({ ground: (x) => Math.sin(x / 5) * 2, rails: [{ x1: 10, y1: 3, x2: 16, y2: 2 }], ...o }), 5, (i, me) => { me.push = 1; me.jump = i % 60 < 4; me.lean = i % 120 > 60 ? 1 : 0 })],
  swim: ['swim', (f, o) => go(f({ walls: [], ...o }), 4, walk)],
  'physics-2d': ['physics2d', (f, o) => { const w = f(o); w.add({ x: 0, y: 3, breaks: 2 }); w.add({ x: 0.2, y: 6, r: 0.4 }); w.rope({ x: 3, y: 8 }, { x: 5, y: 8 }); w.ragdoll(-4, 3); go(w, 1.5); w.explode({ x: 0, y: 0 }); return go(w, 1) }],
  launcher: ['launcher', (f, o) => { const l = f(o); l.aimAt({ x: 0, y: 0, z: -8 }); l.arc(); return go(l, 2, (i) => { if (i % 50 === 0) l.hold(); if (i % 50 === 30) l.fire() }) }],
  ball: ['ball', (f, o) => { const t = f({ bumpers: [{ x: 3, y: 0, z: 0, r: 1 }], bricks: [{ x: -3, y: 2, z: 2, w: 2, h: 1, d: 1 }], holes: [{ x: 5, y: 3, z: 3 }], paddles: [{ x: 0, y: -4, z: 4, w: 3, h: 0.5, d: 0.5 }], ...o }); for (let i = 0; i < 5; i++) t.add({ x: i - 2, y: i / 2, z: i / 3 }); t.hit(t.balls[0], 0.4, 12); t.guess(t.balls[0], 1); return go(t, 3) }],
  sports: ['sports', (f, o) => go(f(o), 6, (i, me) => { me.move = { x: Math.sin(i / 30), y: 1 }; if (i % 40 === 0) me.shoot(); if (i % 70 === 0) me.pass(); if (i % 25 === 0) me.tackle() })],
  machines: ['machines', (f, o) => { const m = f(o), a = m.add('motor', { turns: 1 }), g = m.add('gear', { x: 1, teeth: 10 }), h = m.add('gear', { x: 2.6, teeth: 20 }); m.link(a, g); m.link(g, h); m.add('lever').loads.push({ at: 1, weight: 1 }); m.knock(m.add('domino', { x: 5, h: 1 })); return go(m, 2) }],
  fluids: ['fluids', (f, o) => { const s = f(o); for (const [i, m] of ['sand', 'water', 'lava', 'fire', 'oil', 'plant', 'acid', 'snow', 'spout'].entries()) s.pour(5 + i * 5, 5, m, 3); return go(s, 1) }],
  soft: ['soft', (f, o) => { const s = f(o); s.rope(0, 5); s.cloth(4, 6); s.jelly(-4, 3); return go(s, 2) }],
  track: ['track', (f, o) => { const t = f(o), c = { x: 0, z: 0 }; for (let d = 0; d < t.long; d += t.long / 200) { Object.assign(c, t.at(d)); t.follow(c) } t.grid(4); t.beside(9); return t }],
  tiles: ['tiles', (f, o) => { const t = f({ map: '#####\n#P o#\n#/=H#\n#####', ...o }); return Object.assign(t, { boxes: t.solids, l: t.ladders }) }],
  terrain: ['terrain', (f, o) => { const t = f(o); t.shapeAt(20, 0, 8, { up: 4 }); t.scatter(10); return Object.assign(t, { hs: Array.from({ length: 80 }, (_, i) => ({ x: t.ground(i - 40, i * 2 - 80) })) }) }],
  voxels: ['voxels', (f, o) => { const v = f({ size: 12, high: 16, ...o }), p = { x: 5.5, z: 5.5, y: v.ground(5, 5) + 2, vx: 1, vy: 0, vz: 1 }; for (let i = 0; i < 90; i++) { p.vy -= 0.4; v.move(p, 1 / 60) } v.look({ x: 5, y: 15, z: 5 }, { x: 0.1, y: -1, z: 0 }, 40); return Object.assign(v, { p }) }],
  dungeon: ['dungeon', (f, o) => f(o)],
  city: ['city', (f, o) => go(f(o), 4)],
  endless: ['endless', (f, o) => { const e = f((p) => ({ x: p.x }), o); for (let i = 0; i < 50; i++) e.update({ x: i * 3, y: i * 3, z: -i * 3 }); return e }],
  placement: ['placement', (f, o) => { const p = f({ items: { bed: { w: 2, d: 1, cost: 5 }, lamp: { on: 'bed' } }, ...o }); p.place('bed', { x: 4, z: 4 }); p.place('lamp', { x: 4, z: 4 }); p.rotate(); p.place('bed', { x: 8, z: 8 }); p.undo(); p.redo(); return p }],
  brains: ['brain', (f, o) => go(f({ target: { x: 5, z: -3 }, walls: [wall], path: route, ...o }), 5)],
  paths: ['paths', (f, o) => { const p = f({ x: -10, z: -10, wide: 20, deep: 20, walls: [wall], ...o }), way = p.find({ x: 0, z: -9 }, { x: 0, z: 0 }), who = { x: 0, z: -9 }; if (way) go(p.walk(who, way), 5); p.field({ x: 0, z: 0 })(who); return Object.assign(p, { who }) }],
  crowds: ['crowd', (f, o) => go(f({ target: { x: 3, y: 2, z: 3 }, scary: [{ x: 0, y: 0, z: 0 }], ...o }), 2)],
  health: ['health', (f, o) => go(f(o), 6, (i, h) => { if (i % 50 === 0) h.hurt(1); if (i === 9) h.overTime(2, 3) })],
  projectiles: ['projectiles', (f, o) => { const g = f({ walls: [wall], ...o }), t = { x: 1, y: 0, z: -4, r: 1 }; return go(g, 4, (i) => { if (i % 20 === 0) g.fire({ x: 0, y: 1, z: 0, heading: 0 }); g.update(0, [t]) }) }],
  melee: ['melee', (f, o) => go(f({ x: 0, y: 0, z: 0, heading: 0 }, o), 3, (i, m) => { if (i % 12 === 0) m.attack(); m.update(0, [{ x: 0, z: -1, r: 0.4 }]) })],
  waves: ['waves', (f, o) => go(f(o), 20, (i, w) => { if (i % 30 === 0) w.gone() })],
  powers: ['powers', (f, o) => { const who = { speed: 5, size: 1, topSpeed: 9 }, p = f(who, o); for (const n of Object.keys(p.list)) p.give(n); for (const a of Object.keys(p.abilities)) p.use(a); return Object.assign(go(p, 9), { who }) }],
  towers: ['towers', (f, o) => { const t = f({ route, ...o }); t.build(Object.keys(t.kinds)[0], { x: -3, z: 2 }); return go(t, 9, (i) => { if (i % 60 === 0) t.send(['walker', 'runner', 'tank'][i / 60 % 3]) }) }],
  stealth: ['stealth', (f, o) => { const s = f({ walls: [wall], ...o }); s.watchers.push({ x: 0, z: 4, heading: 0 }); s.noise({ x: 1, z: 3 }); for (let i = 0; i < 200; i++) s.update(1 / 60, { x: 0, z: 0 }); s.cone(s.watchers[0]); return s }],
  board: ['board', (f, o) => { const b = f(o); for (let i = 0; i < 4 && b.over === null; i++) b.think({ depth: 1 }); return b }],
  'grid-puzzle': ['gridPuzzle', (f, o) => { const g = f(o); for (let i = 0; i < 40; i++) { g.press(['left', 'up', 'right', 'down', 'turn'][i % 5]); g.tap(i % g.W, (i * 3) % g.H); go(g, 0.2) } return g }],
  cards: ['cards', (f, o) => { const c = f(o); for (let i = 0; i < 9; i++) { c.draw(); const p = c.playable()[0]; if (p) c.play(p); c.pass() } return c }],
  turns: ['battle', (f, o) => { const b = f({ fighters: [{ name: 'A' }, { name: 'B', team: 1, element: 'water' }], ...o }); for (let i = 0; i < 80 && !b.over; i++) b.auto(); return b }],
  inventory: ['inventory', (f, o) => { const b = f({ items: { hat: { wear: 'head', gives: { speed: 1 } } }, recipes: { plank: { needs: { wood: 2 }, makes: 4 } }, ...o }); b.add('wood', 30); b.make('plank'); b.add('hat'); b.use('hat'); b.sort(); return b }],
  economy: ['economy', (f, o) => { const e = f(o); for (let i = 0; i < 200; i++) { e.tap(); for (const k of Object.keys(e.things)) e.buy(k); e.update(0.1) } e.whileAway(3600); return e }],
  simulation: ['simulation', (f, o) => { const s = f(o); for (const c of Object.keys(s.crops)) s.plant(c); for (const d of Object.keys(s.menu)) s.cook(d); return go(s, 30, (i) => { if (i % 90 === 0) for (const d of Object.keys(s.menu)) { s.serve(d); s.cook(d) } }) }],
  story: ['story', (f, o) => { const s = f({ start: { text: 'Hi {name}', choices: [{ text: 'Go', to: 'b' }] }, b: { text: ['One', 'Two'] } }, { ...o, vars: { name: 'Bo' }, quests: { q: { steps: [{ text: 'Find', need: 'key' }] } } }); s.go(); s.choose(0); s.next(); s.next(); s.begin('q'); s.tell('key'); assert.equal(s.open, false); return s }],
  quiz: ['quiz', (f, o) => { const q = f([{ ask: 'a', answer: 'b', choices: ['b', 'c', 'd', 'e'] }, { ask: 'c', answer: ['d'] }], o); q.help('half'); for (let i = 0; i < 6; i++) { q.answer(i % 2 ? 'x' : q.now?.answer); q.next() } return go(q, 1) }],
  words: ['words', (f, o) => { const w = f(o); for (const c of 'planet') w.type(c); w.guess('apple'); return go(w, 1) }],
  rhythm: ['rhythm', (f, o) => go(f({ bars: 2, ...o }), 9, (i, r) => { if (i % 15 === 0) r.tap(i % r.L) })],
  progress: ['progress', (f, o) => { const p = f({ badges: { ten: { need: { jumps: 10 } } }, unlocks: { b: { level: 2 } }, skills: { s: {} }, ...o }); p.gain(500); p.count('jumps', 12); p.finish('one', 3); p.learn('s'); return p }],
  players: ['players', (f, o) => { const p = f(o); key('KeyD'); go(p, 0.2); p.score(p.all[0], 2); p.next(); p.lose(p.all[0]); key('KeyD', false); p.dispose(); return p }],
  drawing: ['drawing', (f, o) => { const d = f(o); for (const t of ['pen', 'chalk', 'spray', 'stamp', 'line', 'fill', 'rubber']) { d.tool = t; d.down(5, 5); d.move(20, 30); d.up() } d.undo(); d.redo(); return d }],
  'music-maker': ['musicMaker', (f, o) => { const m = f(o); m.surprise(); m.toggle(0, 0); for (let i = 0; i < 20; i++) m.step(); m.load(m.save()); m.dispose(); return m }],
  designer: ['designer', (f, o) => { const d = f(o); d.surprise(); d.draw(document.createElement('canvas').getContext('2d'), 9, 9); d.undo(); return d }],
  charts: ['chart', (f, o) => { const c = f(o), flat = ['bars', 'pie', 'race'].includes(c.kind); for (const n of ['a', 'b']) if (flat) c.set(n, n === 'a' ? 4 : 7); else if (c.kind === 'dots') c.set(n, [{ x: 1, y: 2 }, { x: 3, y: 1 }]); else for (let i = 0; i < 9; i++) c.add(n, Math.sin(i) * i); c.draw(document.createElement('canvas').getContext('2d'), { x: 0, y: 0, w: 400, h: 300 }); return c }],
  loop: ['timers', (f, o) => { const t = f(o); let n = 0; t.every(0.5, () => n++); t.after(1, () => n++); go(t, 3); return Object.assign(t, { n }) }],
  input: ['input', (f, o) => { const i = f(o); key('KeyD'); assert.equal(i.x, 1); key('KeyD', false); assert.equal(i.x, 0); i.dispose(); return i }],
  camera: ['follow', (f, o) => { const v = () => ({ x: 0, y: 0, z: 0, set() {} }), c = { up: v(), position: v(), lookAt(...a) { assert(a.every(Number.isFinite)) } }; const me = go(f({ camera: c, target: { x: 3, y: 1, z: 2, heading: 1 }, path: [{ x: 0, y: 1, z: 0 }, { x: 5, y: 1, z: 0 }], ...o }), 1); return Object.assign(me, { at: { x: c.position.x, y: c.position.y, z: c.position.z } }) }],
  scenes: ['scenes', (f, o) => { const s = f({ a: {}, b: {} }, o); s.go('b'); go(s, 11); assert.equal(s.now, 'b'); return s }],
  hud: ['hud', (f, o) => { const h = f(o); h.text('a', 1); h.bar('b', NaN); h.icons('c', 3); h.time('d', 65); h.map('e', [{ x: 1, z: 2 }]); h.message('hi', 0); h.clear(); h.dispose(); return h }],
  audio: ['audio', (f, o) => { const a = f(o); a.play('pop'); a.music('happy'); a.stop(); return a }],
  effects: ['effects', (f, o) => { const e = f(o); e.burst({ x: 0, y: 1, z: 0 }); e.burst({ x: 0 }, 'explosion'); const end = e.trail({ x: 1, y: 1 }); go(e, 1); end(); return e }],
  rigs: ['rig2d', (f, o) => { const r = f(o), pen = document.createElement('canvas').getContext('2d'); for (const s of [0, 3, NaN]) { r.animate(0.02, { speed: s }); r.draw(pen) } return r }],
  'stage-2d': ['stage2d', (f, o) => { const s = f(o); s.begin(); s.box({ x: 1, y: 1 }, 'red'); s.circle({ x: 0 }, 1, 'red'); s.text('hi', { x: 0 }); s.line([{ x: 0 }, { x: 1 }]); const p = s.toWorld(100, 50), q = s.toScreen(p); assert(Math.abs(q.x - 100) < 0.01 && Math.abs(q.y - 50) < 0.01, 'there and back'); return s }],
  rivals: ['racer', async (f, o) => { const road = (await kit('track', 'track'))('oval'), car = (await kit('vehicle', 'vehicle'))('kart'), r = f(car, road, o); car.reset(road.at(0)); for (let i = 0; i < 1200; i++) { r.update(1 / 60, {}); car.update(1 / 60) } return Object.assign(r, { car }) }],
}
/** Looks everywhere for a number that isn't one, but not at the settings given. */
function sound(me, skip = [], path = '', depth = 0, seen = new Set()) {
  if (!me || typeof me !== 'object' || seen.has(me) || depth > 3) return
  seen.add(me)
  if (ArrayBuffer.isView(me)) return
  for (const k of Object.keys(me)) {
    if (depth === 0 && (skip.includes(k) || k === 'data')) continue
    const v = me[k]
    if (typeof v === 'number') assert(!Number.isNaN(v), `${path}${k} is NaN`)
    else if (v instanceof Map || v instanceof Set) [...v.values()].forEach((x) => sound(x, [], `${path}${k}.`, depth + 1, seen))
    else sound(v, [], `${path}${k}.`, depth + 1, seen)
  }
  if (typeof me.x === 'number') assert(Number.isFinite(me.x) && Math.abs(me.x) < 1e9, `${path}x is ${me.x}`)
}
const LATER = new Set(['core', 'maker', 'maker-level', 'maker-assets', 'maker-shapes', 'maker-nature', 'maker-places', 'maker-rides', 'maker-things', 'maker-life', 'first-person', 'random', 'animate', 'state', 'stage-3d', 'physics-3d'])
test('every kit is tried here', () => {
  const files = readdirSync(new URL('../kits/', import.meta.url)).map((f) => f.replace('.js', ''))
  assert.deepEqual(files.filter((f) => !KITS[f] && !LATER.has(f)), [])
})
// KIT=track,tiles runs only those.
const only = process.env.KIT?.split(',')
for (const [name, [what, use]] of Object.entries(KITS)) {
  if (only && !only.includes(name)) continue
  test(name, async (t) => {
    const f = await kit(name, what), { settings, presets = {}, hooks = [] } = f.spec
    await t.test('as it comes', async () => sound(await use(f, {})))
    for (const [p, own] of Object.entries(presets)) for (const k of Object.keys(own)) assert(k in settings || k in (f.spec.parts ?? {}), `the preset ${p} has ${k}, which isn’t a setting`)
    for (const p of Object.keys(presets)) await t.test(`preset ${p}`, async () => sound(await use(f, { preset: p })))
    await assert.rejects(async () => use(f, { preset: 'nonsense' }), /has no preset/)
    await assert.rejects(async () => use(f, { nonsense: 1 }), /has no setting/)
    for (const [k, v] of Object.entries(settings)) {
      if (typeof v !== 'number') continue
      for (const bad of [0, -3, 1e9, NaN, null]) await t.test(`${k} ${bad}`, async () => { try { sound(await use(f, { [k]: bad }), [k]) } catch (e) { if (!/^(track needs|reversi)/.test(e.message)) throw e } })
    }
    await t.test('hooks may be set', async () => { await use(f, Object.fromEntries(hooks.map((h) => [h, () => {}]))) })
  })
}
test('nothing is left on the page by the ones that tidy up', () => assert(all().length < 5000))
