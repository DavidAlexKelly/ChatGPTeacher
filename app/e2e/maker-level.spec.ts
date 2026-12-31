// Levels in the engine: the lay of the land, solid pieces, and what counts as
// touching a thing. Everything goes in as data, as it does from the app.
import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { shot } from './helpers'

const PAGE = `<!doctype html><html><body><script type="module">import { start } from 'kits/maker'; start()</script></body></html>`
type Part = { name: string; x: number; y: number; height: number; onGround: boolean; vars: Record<string, number> }
async function stage(page: Page, open: object) {
  await page.goto('/')
  await page.evaluate(([html, open]) => new Promise<void>((done) => {
    const f = Object.assign(document.createElement('iframe'), { src: '/run' })
    f.setAttribute('sandbox', 'allow-scripts')
    f.style.cssText = 'position:fixed;inset:0;width:900px;height:560px;border:0;z-index:99'
    const w = window as never as { said: { type: string }[]; tell: (m: object) => void }
    w.said = []
    w.tell = (m) => f.contentWindow!.postMessage(m, '*')
    addEventListener('message', (e) => {
      if (e.source !== f.contentWindow) return
      if (e.data?.club === 'run') w.tell({ id: 'x', html, test: false })
      if (!e.data?.maker) return
      w.said.push(e.data)
      if (e.data.type === 'hello') w.tell({ maker: 'open', ...(open as object) })
      if (e.data.type === 'open') done()
    })
    document.body.append(f)
  }), [PAGE, open] as const)
  const frame = page.frames().find((f) => f !== page.mainFrame())!
  return {
    tell: (m: object) => page.evaluate((m) => (window as never as { tell: (m: object) => void }).tell(m), m),
    said: (type: string) => page.evaluate((t) => (window as never as { said: { type: string }[] }).said.filter((s) => s.type === t), type) as Promise<Record<string, any>[]>,
    peek: () => frame.evaluate(() => (window as never as { makerPeek: () => unknown }).makerPeek()) as Promise<{ mode: string; clock: number; vars: Record<string, number>; parts: Part[] }>,
  }
}

type View = '3d' | 'side' | 'top'
const about = (more: object) => ({ summary: 's', size: { wide: 1, long: 1, tall: 2 }, colours: { main: '#e5383b' }, solid: false, falls: true, ground: false, turns: 'spin', blocks: [], ...more })
const thing = (view: View, key: string, name: string, more: object = {}) => {
  const a = about({ ...(view === 'side' && { turns: 'flip' }), ...more })
  const { wide, long, tall } = a.size
  return { key, name, about: a, code: view === '3d'
    ? `export default { look({ THREE, colours }) { const g = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(${wide}, ${tall}, ${long}), new THREE.MeshStandardMaterial({ color: colours.main })); m.position.y = ${tall} / 2; g.add(m); return g }, blocks: {} }`
    : `export default { draw(pen, me, { colours }) { pen.scale(50, 50); pen.fillStyle = colours.main; ${view === 'side' ? `pen.fillRect(-${wide} / 2, -${tall}, ${wide}, ${tall})` : `pen.fillRect(-${wide} / 2, -${long} / 2, ${wide}, ${long})`} }, blocks: {} }` }
}
const BARE = { sky: '#a9dcff', ground: '#6fb35f', land: [], surfaces: [], water: [], pieces: [], scenery: [] }
const block = (shape: string, x: number, y: number, wide: number, long: number, tall: number, more: object = {}) => ({ shape, x, y, height: 0, wide, long, tall, direction: 0, pattern: 'stone', colour: '#a9a9b5', repeat: { times: 1, x: 0, y: 0, height: 0 }, ...more })
let n = 0
/** Walks each thing its own way for as long as it plays. */
const walks = (ways: Record<string, [number, number]>, speed = 5) => {
  const code = Object.entries(ways).map(([name, [x, y]]) => `{ const w = one('${name}'); w.x += ${x * speed} * step; w.y += ${y * speed} * step }`).join('\n')
  const id = `w${++n}`
  return { board: [{ x: 0, y: 0, blocks: [{ id: `a${n}`, op: 'always', with: {}, sub: { do: [{ id, op: 'effect', with: { text: id } }] } }] }], notes: { [`effect|${id}`]: `export default function ({ it, other, one, all, game, step }) {\n${code}\n}` } }
}
const setup = (view: View, parts: object[], places: object[], level: object, walk: ReturnType<typeof walks> = { board: [], notes: {} }) =>
  ({ kit: { view, sky: '#ffffff', ground: '#888888' }, parts, notes: walk.notes, memory: [], tools: {}, play: { places, placed: [], board: walk.board, tricks: [], looks: {}, memory: {}, variables: [], done: [], level: { ...BARE, ...level } } })
const at = (id: string, x: number, y: number, more: object = {}) => ({ id: `at-${id}`, part: id, x, y, direction: 0, ...more })

test('in 3D they walk up hills, stairs and ramps, and are stopped by cliffs and walls', async ({ page }) => {
  // Each has a lane of their own, and walks away down it.
  const lanes = ['Hill', 'Cliff', 'Slope', 'Stairs', 'Ramp', 'Wall', 'Tower', 'Hover']
  const parts = lanes.map((name, i) => thing('3d', `p${i}`, name, { falls: name !== 'Hover' }))
  const s = await stage(page, setup('3d', parts, lanes.map((_, i) => at(`p${i}`, i * 30, 0)), {
    land: [
      { shape: 'hill', x: 0, y: 12, wide: 20, long: 20, height: 2.5, edge: 0 },
      { shape: 'plateau', x: 30, y: 12, wide: 20, long: 16, height: 3, edge: 0 },
      { shape: 'plateau', x: 60, y: 12, wide: 20, long: 20, height: 3, edge: 6 },
      { shape: 'hill', x: 210, y: 12, wide: 20, long: 20, height: 2.5, edge: 0 },
    ],
    pieces: [
      block('block', 90, 4, 6, 1.02, 0.3, { repeat: { times: 8, x: 0, y: 1, height: 0.3 } }),
      block('ramp', 120, 6, 6, 6, 3), block('block', 120, 12, 6, 6, 3),
      block('block', 150, 6, 6, 1, 3), block('round', 180.2, 6, 3, 3, 5),
    ],
  }, walks(Object.fromEntries(lanes.map((l) => [l, [0, 1]])))))
  await s.tell({ maker: 'go' })
  const high = Object.fromEntries(lanes.map((l) => [l, 0]))
  await expect.poll(async () => {
    const p = await s.peek()
    for (const q of p.parts) high[q.name] = Math.max(high[q.name], q.height)
    return p.clock
  }, { timeout: 15_000, intervals: [30] }).toBeGreaterThan(2.35)
  await s.tell({ maker: 'still' })
  const end = await s.peek()
  expect(end.mode).not.toBe('playing')
  expect(high.Hill).toBeGreaterThan(2.3)
  expect(high.Hill).toBeLessThan(2.7)
  expect(high.Hover, 'it hugs the hill').toBeGreaterThan(2.3)
  expect(high.Slope).toBeCloseTo(3, 1)
  expect(high.Stairs).toBeCloseTo(2.4, 1)
  expect(high.Ramp).toBeCloseTo(3, 1)
  expect([high.Cliff, high.Wall, high.Tower]).toEqual([0, 0, 0])
  expect(await s.said('trouble')).toEqual([])
})

test('in 3D nobody gets through a wall, and a tower is walked round', async ({ page }) => {
  const parts = ['Cliff', 'Wall', 'Tower'].map((name, i) => thing('3d', `p${i}`, name))
  const s = await stage(page, setup('3d', parts, [at('p0', 0, 0), at('p1', 30, 0), at('p2', 60.4, 0)], {
    land: [{ shape: 'plateau', x: 0, y: 12, wide: 20, long: 16, height: 3, edge: 0 }],
    pieces: [block('block', 30, 6, 6, 1, 3), block('round', 60, 6, 3, 3, 5)],
  }, walks({ Cliff: [0, 1], Wall: [0, 1], Tower: [0, 1] })))
  await s.tell({ maker: 'go' })
  await expect.poll(async () => (await s.peek()).clock, { timeout: 15_000 }).toBeGreaterThan(3.5)
  const [cliff, wall, tower] = (await s.peek()).parts
  expect(cliff.y).toBeGreaterThan(3)
  expect(cliff.y).toBeLessThan(4.1)
  expect(wall.y).toBeCloseTo(5, 1)
  expect(tower.y).toBeGreaterThan(8)
})

test('from the side there are hills, a pit to fall into, steps and a floating ledge', async ({ page }) => {
  const names = ['Hill', 'Pit', 'Steps', 'Ledge', 'Ramp']
  const parts = names.map((name, i) => thing('side', `p${i}`, name))
  const s = await stage(page, setup('side', parts, [at('p0', 0, 0), at('p1', 40, 0), at('p2', 80, 0), at('p3', 122, 6), at('p4', 150, 0)], {
    land: [{ shape: 'hill', x: 10, y: 0, wide: 16, long: 1, height: 3, edge: 0 }, { shape: 'plateau', x: 48, y: 0, wide: 6, long: 1, height: -5, edge: 0 }],
    pieces: [block('block', 85, 0, 1, 1, 0.3, { repeat: { times: 6, x: 1, y: 0, height: 0.3 } }), block('block', 122, 3, 4, 1, 0.5), block('ramp', 156, 0, 4, 1, 2, { direction: 90 })],
  }, walks({ Hill: [1, 0], Pit: [1, 0], Steps: [1, 0], Ramp: [1, 0] })))
  await s.tell({ maker: 'go' })
  const high = Object.fromEntries(names.map((l) => [l, -99]))
  await expect.poll(async () => {
    const p = await s.peek()
    for (const q of p.parts) high[q.name] = Math.max(high[q.name], q.y)
    return p.clock
  }, { timeout: 15_000, intervals: [30] }).toBeGreaterThan(3)
  const by = Object.fromEntries((await s.peek()).parts.map((p) => [p.name, p]))
  expect(high.Hill).toBeGreaterThan(2.7)
  expect(by.Pit.y).toBeCloseTo(-5, 1)
  expect(by.Pit.x, 'the far side is a wall').toBeLessThan(51.1)
  expect(high.Steps).toBeCloseTo(1.8, 1)
  expect(high.Ramp).toBeCloseTo(2, 0)
  expect(by.Ledge).toMatchObject({ y: 3.5, onGround: true })
})

test('from above, walls are solid and a diagonal slides along them', async ({ page }) => {
  const parts = ['Straight', 'Slide'].map((name, i) => thing('top', `p${i}`, name, { falls: false }))
  const s = await stage(page, setup('top', parts, [at('p0', 0, 0), at('p1', 20, 0)], {
    pieces: [block('block', 0, 5, 8, 1, 3), block('block', 26, 5, 30, 1, 3)],
  }, walks({ Straight: [0, 1], Slide: [0.7, 0.7] })))
  await s.tell({ maker: 'go' })
  await expect.poll(async () => (await s.peek()).clock, { timeout: 15_000 }).toBeGreaterThan(2)
  const [a, b] = (await s.peek()).parts
  expect(a.y).toBeCloseTo(4, 1)
  expect(b.y).toBeCloseTo(4, 1)
  expect(b.x).toBeGreaterThan(25)
})

test('a thing can have its own shape to bump into', async ({ page }) => {
  // Two posts and a roof: they go under it, and are stopped by a post.
  const size = { wide: 6, long: 1, tall: 4 }
  const post = (x: number) => ({ x, y: 0, height: 0, wide: 0.6, long: 0.8, tall: 4 })
  const arch = thing('3d', 'arch', 'Arch', { size, solid: true, falls: false, touch: [post(-2.7), post(2.7), { x: 0, y: 0, height: 3.4, wide: 6, long: 0.8, tall: 0.6 }] })
  const parts = [thing('3d', 'p0', 'Under'), thing('3d', 'p1', 'Post'), arch]
  // The second arch is turned, and its posts turn with it.
  const s = await stage(page, setup('3d', parts, [at('p0', 0, 0), at('p1', 32.7, 0), at('arch', 0, 5), { ...at('arch', 30, 5), id: 'two' }], {}, walks({ Under: [0, 1], Post: [0, 1] })))
  await s.tell({ maker: 'hulls', on: true })
  await s.tell({ maker: 'look', part: 'arch', place: '' })
  await page.waitForTimeout(300)
  await shot(page, 'l0-hulls')
  await s.tell({ maker: 'go' })
  await expect.poll(async () => (await s.peek()).clock, { timeout: 15_000 }).toBeGreaterThan(2)
  const [under, hit] = (await s.peek()).parts
  expect(under.y).toBeGreaterThan(8)
  expect(hit.y).toBeLessThan(4.2)
})

const object = (kind: string, x: number, y: number, more: object = {}) => ({ kind, x, y, height: 0, direction: 180, wide: 0, long: 0, tall: 0, size: 1, colour: '', trim: '', style: '', solid: true, repeat: { times: 1, x: 0, y: 0, height: 0 }, ...more })

test('things from the library are as solid as they look', async ({ page }) => {
  const names = ['Bridge', 'Gate', 'House', 'Stairs', 'Soft', 'Tunnel', 'Custom']
  const parts = names.map((name, i) => thing('3d', `p${i}`, name))
  const leg = (x: number) => ({ shape: 'box', x, y: 0, height: 0, wide: 1, long: 1, tall: 4, turn: 0, lean: 0, roll: 0, colour: '#8338ec', glow: false, solid: true })
  const s = await stage(page, setup('3d', parts, names.map((_, i) => at(`p${i}`, i * 20, 0)), {
    land: [{ shape: 'plateau', x: 0, y: 10, wide: 12, long: 8, height: -4, edge: 0 }],
    objects: [object('bridge', 0, 10, { direction: 0, long: 14 }), object('castle_gate', 20, 6), object('house', 40, 8), object('stairs', 60, 5, { direction: 0, long: 5, tall: 3 }), object('stage', 60, 9.4, { long: 4, tall: 5, height: 2.2, direction: 0 }), object('crops', 80, 5), object('tunnel', 100, 8, { direction: 0 }), object('big table', 120, 6)],
    custom: [{ name: 'big table', shapes: [leg(-3), leg(3), { ...leg(0), wide: 8, tall: 0.5, height: 4 }] }],
  }, walks(Object.fromEntries(names.map((n) => [n, [0, 1]])))))
  await s.tell({ maker: 'go' })
  const high: Record<string, number> = {}
  let now: Part[] = []
  await expect.poll(async () => { const p = await s.peek(); now = p.parts; for (const q of now) high[q.name] = Math.max(high[q.name] ?? 0, q.height); return p.clock }, { timeout: 20_000, intervals: [60] }).toBeGreaterThan(3)
  const by = Object.fromEntries(now.map((p) => [p.name, p]))
  expect(by.Bridge.y, 'over the pit').toBeGreaterThan(14)
  expect(high.Bridge).toBeCloseTo(0.45, 1)
  expect(by.Gate.y, 'through the gate').toBeGreaterThan(12)
  expect(by.House.y, 'stopped by the house').toBeLessThan(6)
  expect(high.Stairs, 'up the stairs').toBeGreaterThan(2.9)
  for (const n of ['Soft', 'Tunnel', 'Custom']) expect(by[n].y, n).toBeGreaterThan(12)
  expect(await s.said('trouble')).toEqual([])
})

test('from the side, a bridge crosses a pit and a house behind them is no wall', async ({ page }) => {
  const parts = ['Bridge', 'House', 'Wall'].map((name, i) => thing('side', `p${i}`, name))
  const s = await stage(page, setup('side', parts, [at('p0', 0, 0), at('p1', 40, 0), at('p2', 70, 0)], {
    land: [{ shape: 'plateau', x: 8, y: 0, wide: 8, long: 1, height: -5, edge: 0 }],
    objects: [object('bridge', 8, 0, { direction: 90, long: 12 }), object('house', 46, 0, { solid: false }), object('wall', 76, 0, { wide: 1 })],
  }, walks({ Bridge: [1, 0], House: [1, 0], Wall: [1, 0] })))
  await s.tell({ maker: 'go' })
  await expect.poll(async () => (await s.peek()).clock, { timeout: 15_000 }).toBeGreaterThan(3)
  const [bridge, house, wall] = (await s.peek()).parts
  expect(bridge).toMatchObject({ y: 0, onGround: true })
  expect(bridge.x).toBeGreaterThan(14)
  expect(house.x).toBeGreaterThan(50)
  expect(wall.x).toBeLessThan(75.6)
})

for (const view of ['3d', 'side', 'top'] as View[]) test(`the ready-made ${view} level draws, and everything stays where it was put`, async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 560 })
  const plan = JSON.parse(readFileSync(join(import.meta.dirname, `../../crates/server/src/kits/levels/${view}.json`), 'utf8'))
  const tall = view === 'side' ? { wide: 3, long: 1, tall: 0.5 } : { wide: 1, long: 1, tall: 1 }
  const parts = [thing(view, 'a', 'Hero', { falls: view !== 'top' }), thing(view, 'b', 'Coin', { size: { wide: 0.6, long: 0.6, tall: 0.6 }, falls: false, colours: { main: '#ffd60a' } }), thing(view, 'c', 'Block', { size: tall, falls: false, solid: true, colours: { main: '#8338ec' } }), thing(view, 'd', 'Slime', { falls: view !== 'top', size: { wide: 1, long: 1, tall: 0.8 }, colours: { main: '#38b000' } })]
  const places = plan.things.map((t: { name: string }, i: number) => ({ ...t, id: `q${i}`, part: t.name }))
  const s = await stage(page, setup(view, parts, places, plan.level))
  await s.tell({ maker: 'whole', on: true })
  await page.waitForTimeout(500)
  await shot(page, `l-${view}-whole`)
  const before = (await s.peek()).parts
  await s.tell({ maker: 'go' })
  await expect.poll(async () => (await s.peek()).clock, { timeout: 15_000 }).toBeGreaterThan(1)
  await shot(page, `l-${view}-play`)
  const after = (await s.peek()).parts
  after.forEach((p, i) => {
    expect(Math.hypot(p.x - before[i].x, p.y - before[i].y, p.height - before[i].height), `${p.name} ${i}`).toBeLessThan(0.3)
  })
  await s.tell({ maker: 'still' })
  expect(await s.said('trouble')).toEqual([])
})
