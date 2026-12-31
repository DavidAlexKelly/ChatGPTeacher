// Every function in the library makes something sensible, in every view.
// To write the list the server reads again: UPDATE=1 node --test test/assets.test.mjs
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import test from 'node:test'
import './kits-hooks.mjs'
import './page.mjs'
const { LIBRARY, SHAPES, build, catalogue, extent } = await import('kits/maker-assets')
const { drawFlat, library, plan } = await import('kits/maker-level')
await library({ objects: [{}] })
const LIST = new URL('../../crates/core/src/assets.json', import.meta.url)
const every = Object.entries(LIBRARY).flatMap(([kind, a]) => (a.styles.length ? a.styles : ['']).map((style) => [kind, style, a]))
const item = (kind, more) => ({ kind, x: 0, y: 0, height: 0, direction: 90, wide: 0, long: 0, tall: 0, size: 1, colour: '', trim: '', style: '', solid: true, repeat: { times: 1, x: 0, y: 0, height: 0 }, ...more })

test('the list the server reads is the same as the library', () => {
  const now = `[\n${catalogue().map((a) => JSON.stringify(a)).join(',\n')}\n]\n`
  if (process.env.UPDATE) writeFileSync(LIST, now)
  assert.equal(readFileSync(LIST, 'utf8'), now, 'Run: UPDATE=1 node --test test/assets.test.mjs')
})

test('each kind and style makes shapes about as big as it says', () => {
  assert.ok(Object.keys(LIBRARY).length > 2000)
  for (const [kind, style, a] of every) {
    const { shapes, wide, long, tall } = build(kind, { style }), said = `${kind} ${style}`
    assert.ok(shapes.length && shapes.length <= 160, `${said}: ${shapes.length} shapes`)
    for (const q of shapes) {
      assert.ok(SHAPES.includes(q.s) && /^#[0-9a-f]{6}$/i.test(q.c), `${said}: ${JSON.stringify(q)}`)
      for (const k of ['x', 'y', 'z', 'w', 'l', 't']) assert.ok(Number.isFinite(q[k]), `${said}: ${k}`)
      assert.ok(q.w > 0 && q.l > 0 && q.t > 0, `${said}: ${JSON.stringify(q)}`)
    }
    assert.deepEqual([wide, long, tall], [a.wide, a.long, a.tall])
    const e = extent(shapes)
    assert.ok(e.wide < wide * 2.3 + 0.5 && e.tall > tall * 0.45, `${said}: ${JSON.stringify(e)}`)
    assert.match(kind, /^[a-z_]+$/)
  }
})

test('no two of a family are the same thing, unless they say how they differ', () => {
  const seen = new Map()
  for (const [kind, a] of Object.entries(LIBRARY)) {
    if (!a.family) continue
    const look = a.family + JSON.stringify(build(kind).shapes)
    assert.ok(!seen.has(look), `${kind} looks just like ${seen.get(look)}`)
    seen.set(look, kind)
  }
})

test('they come out at the size and in the colours asked for', () => {
  for (const [kind, style] of every) for (const k of [0.4, 3]) {
    const a = LIBRARY[kind], b = build(kind, { style, wide: a.wide * k, long: a.long * k, tall: a.tall * k, colour: '#123456' })
    assert.ok(b.shapes.every((q) => [q.x, q.y, q.z, q.w, q.l, q.t].every(Number.isFinite)), kind)
    assert.ok(Math.abs(b.wide - a.wide * k) < 1e-6, kind)
    assert.ok(b.shapes.length < 1000, `${kind} has ${b.shapes.length} shapes`)
  }
  assert.ok(build('tree', { colour: '#ff0000' }).shapes.some((q) => q.c === '#ff0000'))
})

/** A pen that says where each filled shape is, and what was drawn when. */
function listener() {
  const said = [], pen = new Proxy({ globalAlpha: 1 }, { get: (o, k) => (k in o ? o[k] : k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : k === 'drawImage' ? () => said.push(['picture', o.globalAlpha]) : () => undefined), set: (o, k, v) => { o[k] = v; return true } })
  return { pen, said }
}
const X = Object.assign((x) => x * 30 + 400, { back: (x) => (x - 400) / 30 }), Y = (y) => 300 - y * 30
const above = (objects, spots, times = 40) => {
  const { pen, said } = listener(), p = plan({ ground: '#6fb35f', objects }, 'top')
  const things = spots.map(([x, y]) => ({ x, y, r: 0.4, draw: () => said.push(['theirs', pen.globalAlpha]) }))
  for (let i = 0; i < times; i++) { said.length = 0; drawFlat(pen, p, { X, Y, scale: 30, w: 800, h: 600, things, floors: () => said.push(['floors']) }) }
  return said.map(([what, a]) => (what === 'picture' ? `picture ${a.toFixed(1)}` : what))
}

test('from above, nothing of theirs is hidden', () => {
  const house = item('house', { direction: 180 })
  // In front of it, it's as usual. Behind it, it goes see-through and theirs is still under it.
  assert.deepEqual(above([house], [[0, -5]]), ['floors', 'picture 1.0', 'theirs'])
  assert.deepEqual(above([house], [[0, 3]]), ['floors', 'theirs', 'picture 0.5'])
  // One behind and one in front: the one in front isn't covered.
  assert.deepEqual(above([house], [[0, 3], [0, -2.9]]), ['floors', 'theirs', 'theirs', 'picture 0.5', 'theirs'])
  // They walk on these, or about in them.
  for (const kind of ['bridge', 'round_rug', 'maze', 'castle', 'room', 'fort', 'road']) assert.deepEqual(above([item(kind)], [[0, 0.5]]), ['picture 1.0', 'floors', 'theirs'], kind)
})

test('from above, the far ones are drawn first, and what is solid stays put', () => {
  const order = [], p = plan({ objects: [item('tree', { y: -3 }), item('tree', { y: 4 }), item('cloud', { y: 9 }), item('tree', { y: 0 })] }, 'top')
  drawFlat(listener().pen, p, { X, Y, scale: 30, w: 800, h: 600 })
  for (const q of p.layers.tall) order.push(q.y)
  assert.deepEqual(order, [4, 0, -3, 9])
  const solid = plan({ objects: [item('house', { x: 5, y: 2, direction: 180 })] }, 'top').solids
  assert.ok(solid.every((s) => Math.hypot(s.me.x - 5, s.me.y - 2) < 3))
})

test('a maze always has a way from the back to the front', () => {
  for (const seed of ['1', '2', '3']) {
    const { solids } = build('maze', { seed })
    const inside = (x, y) => solids.some((s) => Math.abs(x - s.x) < s.w / 2 + 0.6 && Math.abs(y - s.y) < s.l / 2 + 0.6)
    const seen = new Set(), next = [[-10.5, -13]]
    while (next.length) { const [x, y] = next.pop(), k = `${x},${y}`; if (seen.has(k) || Math.abs(x) > 14 || Math.abs(y) > 14 || inside(x, y)) continue; seen.add(k); if (Math.abs(x) < 12) next.push([x, y + 0.5], [x, y - 0.5]); if (Math.abs(y) < 12) next.push([x + 0.5, y], [x - 0.5, y]) }
    assert.ok(seen.has('10.5,13'), `maze ${seed}`)
  }
})

test('what the AI made itself is drawn like the rest', () => {
  const custom = [{ name: 'teapot', shapes: [{ shape: 'ball', x: 0, y: 0, height: 0, wide: 2, long: 2, tall: 2, turn: 0, lean: 0, roll: 0, colour: '#3a86ff', glow: false, solid: false }, { shape: 'cone', x: 1, y: 0, height: 1, wide: 0.4, long: 0.4, tall: 1, turn: 0, lean: 0, roll: 60, colour: '#ffffff', glow: false, solid: false }] }]
  const p = plan({ custom, objects: [item('teapot', { x: 5, size: 2 })], scenery: [] }, '3d')
  assert.equal(p.objects[0].made.shapes.length, 2)
  // With nothing marked solid, one shape goes round all of it.
  assert.equal(p.solids.length, 1)
  assert.ok(Math.abs(p.solids[0].kind.about.size.tall - 4) < 0.2)
})

test('a bridge rests on the banks, and goes along the screen from the side', () => {
  const land = [{ shape: 'plateau', x: 0, y: 0, wide: 60, long: 8, height: -3, edge: 0 }]
  const [b] = plan({ land, objects: [item('bridge', { direction: 0 })] }, '3d').objects
  assert.equal(b.z, 0)
  const side = plan({ objects: [item('bridge')] }, 'side').solids
  assert.ok(side.some((s) => s.shape === 'block' && s.kind.about.size.wide > 7))
  assert.deepEqual(side.filter((s) => s.shape === 'ramp').map((s) => [Math.sign(s.me.x), s.me.direction]).sort(), [[-1, 90], [1, 270]])
})

test('levels from before the library still work', () => {
  const p = plan({ land: [], surfaces: [], water: [], pieces: [], scenery: ['tree', 'tower', 'house', 'cloud'].map((kind) => ({ kind, x: 0, y: 0, wide: 50, long: 50, many: 5, size: 1, colour: '#3f8f4f', solid: true })) }, '3d')
  assert.equal(p.scenery.length, 20)
  assert.equal(p.objects.length, 0)
})
