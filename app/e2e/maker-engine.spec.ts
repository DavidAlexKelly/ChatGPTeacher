// The engine by itself: parts and blocks go in as data, and the numbers it
// keeps come out through makerPeek().
import { expect, test, type Frame, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const here = (p: string) => join(import.meta.dirname, '..', p)
const KITS = { kart: ['kart', 'track', 'cone', 'finish'], jumper: ['hero', 'platform', 'coin', 'slime'], clicker: ['cookie', 'oven'] }
type Kit = keyof typeof KITS
type B = { id: string; op: string; with?: Record<string, unknown>; sub?: Record<string, B[]> }

function kitOf(name: Kit) {
  const dir = here(`../crates/server/src/kits/${name}`)
  const kit = JSON.parse(readFileSync(`${dir}/kit.json`, 'utf8'))
  const parts = KITS[name].map((key, i) => {
    const text = readFileSync(`${dir}/${key}.part`, 'utf8')
    return { key, name: kit.parts[i].name, about: JSON.parse(/<about>([\s\S]*?)<\/about>/.exec(text)![1]), code: /<code>([\s\S]*?)<\/code>/.exec(text)![1] }
  })
  const places = KITS[name].flatMap((key, i) => kit.parts[i].places.map((p: object, n: number) => ({ id: `${key}${n}`, part: key, ...p })))
  return { kit, parts, places }
}

/** Writes blocks shortly: b('if', { test }, [...]). */
let n = 0
const b = (op: string, w: Record<string, unknown> = {}, inside?: B[]): B => ({ id: `b${++n}`, op, with: w, ...(inside && { sub: { do: inside } }) })
const on = (...blocks: B[]) => ({ x: 0, y: 0, blocks })
/** Words from before there were blocks for things to do. They still run, and
 * make short work of tests that need something small to happen. */
const notes: Record<string, string> = {}
const write = (op: string, code: string) => { const x = b(op, {}); x.with = { text: x.id }; notes[`${op}|${x.id}`] = `export default function ({ it, other, one, all, game, step }) {\n${code}\n}`; return x }
const does = (code: string) => write('effect', code)
const is = (code: string) => write('check', `return ${code}`)
const game = (name: string, start = 0) => ({ key: `game.${name}`, part: 'game', of: 'game', name, label: name, start, show: true, used: true })
const its = (part: string, of: string, name: string, start: number) => ({ key: `${part}.${name}`, part, of, name, label: name, start, show: true, used: true })
const setup = (more: object) => ({ places: [], placed: [], board: [], tricks: [], looks: {}, memory: {}, done: [], ...more })
const count = (name: string) => does(`game.vars.${name} += 1`)

type T = { id: string; says: string; kind: string; again: boolean; slots: { name: string; takes: string; start: string; options: string[] }[]; code: string; remembers: { of: string; name: string; start: number }[] }
const HAND = JSON.parse(readFileSync(here('../crates/server/src/kits/blocks.json'), 'utf8')) as T[]
const asTool = (t: T) => ({ slots: t.slots, kind: t.kind, again: t.again, code: `export default function ({ ${[...t.slots.map((s) => s.name), 'game', 'step'].join(', ')} }) {\n${t.code}\n}` })
const tools = Object.fromEntries(HAND.map((t, i) => [`t${i}`, asTool(t)]))
/** One of the blocks made by hand. */
const use = (id: string, w: Record<string, unknown> = {}) => b(`t${HAND.findIndex((t) => t.id === id)}`, w)

const PAGE = `<!doctype html><html><body><script type="module">import { start } from 'kits/maker'; start()</script></body></html>`
async function stage(page: Page, open: object) {
  await page.goto('/')
  await page.evaluate(([html, open]) => new Promise<void>((done) => {
    const f = Object.assign(document.createElement('iframe'), { src: '/run' })
    f.setAttribute('sandbox', 'allow-scripts allow-pointer-lock allow-forms')
    f.style.cssText = 'position:fixed;inset:0;width:800px;height:500px;border:0;z-index:99'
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
    frame,
    tell: (m: object) => page.evaluate((m) => (window as never as { tell: (m: object) => void }).tell(m), m),
    said: (type: string) => page.evaluate((t) => (window as never as { said: { type: string }[] }).said.filter((s) => s.type === t), type) as Promise<Record<string, any>[]>,
    peek: () => peek(frame),
  }
}
type Peek = { mode: string; clock: number; vars: Record<string, number>; parts: { name: string; vars: Record<string, number>; x: number; y: number; height: number; direction: number; speed: number; size: number; visible: boolean; onGround: boolean }[] }
const peek = (f: Frame) => f.evaluate(() => (window as never as { makerPeek: () => unknown }).makerPeek()) as Promise<Peek>

for (const name of Object.keys(KITS) as Kit[]) {
  test(`every part in the ${name} kit passes its own test`, async ({ page }) => {
    const { kit, parts } = kitOf(name)
    const s = await stage(page, { kit, parts: [], testing: true })
    for (const part of parts) await s.tell({ maker: 'test', part })
    await expect.poll(async () => (await s.said('tested')).length).toBe(parts.length)
    expect((await s.said('tested')).map((t, i) => [parts[i].name, t.errors])).toEqual(parts.map((p) => [p.name, []]))
    expect(await s.said('trouble')).toEqual([])
  })
}

test('bad parts are caught, each for its own reason', async ({ page }) => {
  const { kit, parts } = kitOf('jumper')
  const hero = parts[0]
  const s = await stage(page, { kit, parts: [], testing: true })
  const bad = (from: string, to: string) => ({ ...hero, code: hero.code.replace(from, to) })
  const cases: [typeof hero, RegExp][] = [
    [bad('me.data.surprised = Math.max', 'me.x += 1; me.data.surprised = Math.max'), /moves by itself/],
    [bad('me.data.surprised = Math.max', "me.burst('#fff', 3); me.data.surprised = Math.max"), /effects or says things by itself/],
    [bad('surprise(me) { me.data.surprised = 1 }', 'surprise(me) { me.data.other = 1 }'), /"surprise" does nothing/],
    [bad('surprise(me) { me.data.surprised = 1 }', 'surprise(me) { me.rise = 0 / 0 }'), /isn't a number/],
    [bad('surprise(me)', 'shock(me)'), /no code for the move "surprise"/],
    [bad('surprise(me) { me.data.surprised = 1 }', 'surprise(me) { nowhere() }'), /nowhere/],
    [bad('export default {', 'export default { oops'), /./],
  ]
  for (const [part] of cases) await s.tell({ maker: 'test', part })
  await expect.poll(async () => (await s.said('tested')).length).toBe(cases.length)
  const got = await s.said('tested')
  cases.forEach(([, why], i) => expect(got[i].errors.join('\n')).toMatch(why))
})

test('a kart does nothing until the child says so, then drives', async ({ page }) => {
  const { kit, parts, places } = kitOf('kart')
  const s = await stage(page, { kit, parts, play: setup({ places }) })
  const kart = async () => (await s.peek()).parts[0]
  await s.tell({ maker: 'go' })
  await s.frame.locator('body').press('w')
  await page.waitForTimeout(300)
  expect(await kart()).toMatchObject({ x: 0, y: -24, speed: 0 })
  // New blocks while it runs: an if by itself, with an else, keeps checking a key.
  const held = b('down', { key: 'w' })
  const board = [on(b('if', { test: held }, [does("one('Kart').speed = Math.min(20, one('Kart').speed + 30 * step)")]), b('else', {}, [does("one('Kart').speed = Math.max(0, one('Kart').speed - 30 * step)")])),
    on(b('hold', { key: 'd' }, [does("one('Kart').turn(90 * step)")])), on(b('letgo', { key: 'd' }, [count('turns')])), on(b('key', { key: 'd' }, [count('turns')]))]
  await s.tell({ maker: 'play', play: setup({ places, board }), notes, memory: [game('turns')] })
  await page.evaluate(() => document.querySelector('iframe')!.focus())
  await page.keyboard.down('w')
  await expect.poll(async () => (await kart()).speed).toBeGreaterThan(8)
  await page.keyboard.up('w')
  await expect.poll(async () => (await kart()).speed).toBe(0)
  expect((await kart()).x).toBeGreaterThan(1)
  const pulse = (await s.said('pulse')).at(-1)!
  expect(pulse.judged[held.id].yes).toBeGreaterThan(5)
  expect(pulse.judged[held.id].no).toBeGreaterThan(5)
  await page.keyboard.down('d')
  await expect.poll(async () => (await kart()).direction).toBeGreaterThan(110)
  await page.keyboard.up('d')
  await expect.poll(async () => (await s.peek()).vars.turns).toBe(2)
  const { direction } = await kart()
  await page.waitForTimeout(200)
  expect((await kart()).direction).toBe(direction)
  expect(await s.said('trouble')).toEqual([])
})

test('a touch is about the very things that touched, once each', async ({ page }) => {
  const { kit, parts } = kitOf('jumper')
  const at = (id: string, part: string, x: number) => ({ id, part, x, y: 0, direction: 90 })
  const places = [at('h', 'hero', 0), at('s1', 'slime', 0.5), at('s2', 'slime', -0.5), at('s3', 'slime', 9), at('c1', 'coin', 3), at('c2', 'coin', 3.2), at('c3', 'coin', 9)]
  const touch = (a: string, b_: string) => b('touching', { a, b: b_ })
  const board = [
    on(b('start', {}, [b('wait', { seconds: 0.3 }), b('until', { test: is("one('Hero').x > 6") }, [does("one('Hero').forward(0.3)")]), does("game.win('Yes!')")])),
    // The same thing three ways: a when, an if by itself, and an if inside all the time.
    on(b('hit', { a: 'coin', b: 'hero' }, [does('it.remove(); game.vars.coins += 1')])),
    on(b('if', { test: touch('slime', 'hero') }, [does('other.vars.health -= 10; it.vars.hits += 1')])),
    on(b('always', {}, [b('if', { test: touch('hero', 'coin') }, [count('ticks')])])),
    on(b('apart', { a: 'hero', b: 'slime' }, [count('left')])),
  ]
  const memory = [game('coins'), game('ticks'), game('left'), its('hero', 'Hero', 'health', 100), its('slime', 'Slime', 'hits', 0)]
  const s = await stage(page, { kit, parts, play: setup({ places, board }), notes, memory })
  await s.tell({ maker: 'go' })
  await expect(s.frame.getByText('Hero’s health: 80')).toBeVisible()
  await expect(s.frame.locator('.badge', { hasText: 'hits: 1' })).toHaveCount(2)
  await expect.poll(async () => (await s.said('over')).length).toBe(1)
  const p = await s.peek()
  expect(p.vars).toMatchObject({ coins: 2, left: 2 })
  expect(p.parts.find((x) => x.name === 'Hero')!.vars.health).toBe(80)
  expect(p.parts.filter((x) => x.name === 'Slime').map((x) => x.vars.hits)).toEqual([1, 1, 0])
  expect(p.parts.filter((x) => x.name === 'Coin').map((x) => x.x)).toEqual([9])
  await expect(s.frame.getByText('Yes!')).toBeVisible()
  await s.frame.getByRole('button', { name: 'Play again' }).click()
  expect(await s.peek()).toMatchObject({ mode: 'playing', vars: { coins: 0 } })
  expect(await s.said('trouble')).toEqual([])
})

test('new things, waiting, own blocks, loops, and things that take a while', async ({ page }) => {
  const { kit, parts } = kitOf('jumper')
  const board = [
    on(b('start', {}, [b('repeat', { times: 3 }, [does("game.make('Coin', { x: 10 + game.vars.n, y: 5 }); game.vars.n += 1")]), b('do', { trick: 'k' })])),
    on(b('made', { part: 'coin' }, [does('it.size = 2; game.vars.made += 1')])),
    on(b('trick', { trick: 'k' }, [b('wait', { seconds: 0.3 }), b('foreach', { part: 'coin' }, [does("one('Coin').y += 1")]), does("const h = one('Hero'); game.during(0.5, (s) => h.forward(4 * s)); game.after(0.6, () => { game.vars.later = 1 }); game.message('Hello')")])),
    on(b('every', { seconds: 0.2 }, [count('beats')])),
    on(b('whenever', { test: is('game.vars.beats >= 3') }, [count('threes')])),
    on(b('if', { test: is('game.vars.later === 1') }, [does('game.vars.path = 1')]), b('elseif', { test: is('game.vars.n > 0') }, [does('game.vars.path = 2')]), b('else', {}, [does('game.vars.path = 3')])),
    on(does('game.vars.loose = 1')),
  ]
  const memory = ['n', 'made', 'beats', 'threes', 'later', 'path', 'loose'].map((x) => game(x))
  const s = await stage(page, { kit, parts, play: setup({ places: [{ id: 'h', part: 'hero', x: 0, y: 0, direction: 90 }], board, tricks: [{ id: 'k', name: 'cheer' }] }), notes, memory })
  await s.tell({ maker: 'go' })
  await expect(s.frame.getByText('Hello')).toBeVisible()
  await expect.poll(async () => (await s.peek()).vars).toMatchObject({ n: 3, made: 3, threes: 1, later: 1, path: 1, loose: 0 })
  const p = await s.peek()
  expect(p.parts.filter((x) => x.name === 'Coin').map((c) => [c.x, c.y, c.size])).toEqual([[10, 6, 2], [11, 6, 2], [12, 6, 2]])
  expect(p.parts[0].x).toBeGreaterThan(1.7)
  expect(p.parts[0].x).toBeLessThan(2.4)
  expect(await s.said('trouble')).toEqual([])
})

test('a hero lands on a platform and cannot walk through it', async ({ page }) => {
  const { kit, parts } = kitOf('jumper')
  const at = (id: string, part: string, x: number, y: number) => ({ id, part, x, y, direction: 90 })
  const board = [on(b('always', {}, [b('if', { test: is("one('Hero').onGround") }, [does("one('Hero').forward(6 * step)")])]))]
  const s = await stage(page, { kit, parts, notes, memory: [], play: setup({ places: [at('a', 'hero', 0, 4), at('b', 'platform', 0, 1), at('c', 'platform', 6, 0)], board }) })
  await s.tell({ maker: 'go' })
  // Walks off the first platform, lands, and stops against the second.
  await expect.poll(async () => (await s.peek()).parts[0].x, { timeout: 8000 }).toBeGreaterThan(3)
  await page.waitForTimeout(500)
  const hero = (await s.peek()).parts[0]
  expect(hero).toMatchObject({ y: 0, onGround: true })
  expect(hero.x).toBeLessThan(4)
})

for (const name of ['jumper', 'kart'] as Kit[]) test(`every block made by hand passes its rehearsal in the ${name} kit`, async ({ page }) => {
  const { kit, parts, places } = kitOf(name)
  const memory = [game('score'), ...parts.map((p) => its(p.key, p.name, 'health', 100))]
  const s = await stage(page, { kit, parts, tools, memory, play: setup({ places }), testing: true })
  await s.tell({ maker: 'rehearse', ops: Object.keys(tools) })
  await expect.poll(async () => (await s.said('rehearsed')).length, { timeout: 20_000 }).toBe(1)
  expect((await s.said('rehearsed'))[0].errors).toEqual({})
  expect(await s.said('over')).toEqual([])
})

test('blocks that go wrong are caught, each for its own reason', async ({ page }) => {
  const { kit, parts, places } = kitOf('jumper')
  const make = (code: string, more: Partial<T> = {}) => asTool({ ...HAND[0], code, ...more })
  const cases: [ReturnType<typeof make>, RegExp][] = [
    [make('nope()'), /nope/], [make("who.x = 1 / 'a'"), /isn't a number/], [make('who.vars.health = undefined * 2'), /health of \w+ stopped being a number/],
    [make('game.after(0.5, () => later())'), /later/], [make('const x = who.x'), /does nothing that anybody/], [make('return who.x', { kind: 'ask' }), /true or false/],
    [make('return who.name', { kind: 'number' }), /back a number/], [make("if (who.name === 'Coin') coins()"), /coins/], [make('who.size = 5 / power; if (!power) zero()'), /zero/],
  ]
  const bad = Object.fromEntries(cases.map(([t], i) => [`new${i}`, t]))
  const s = await stage(page, { kit, parts, tools: bad, memory: parts.map((p) => its(p.key, p.name, 'health', 100)), play: setup({ places }), testing: true })
  await s.tell({ maker: 'rehearse', ops: Object.keys(bad) })
  await expect.poll(async () => (await s.said('rehearsed')).length, { timeout: 20_000 }).toBe(1)
  const { errors } = (await s.said('rehearsed'))[0]
  cases.forEach(([, why], i) => expect(errors[`new${i}`], String(why)).toMatch(why))
})

test('a feature works once its small blocks are joined up', async ({ page }) => {
  const { kit, parts } = kitOf('jumper')
  const at = (id: string, part: string, x: number) => ({ id, part, x, y: 0, direction: 90 })
  const landed = b('whenever', { test: use('onGround', { who: 'slime' }) }, [b('if', { test: b('compare', { a: b('timer'), sign: '>', b: 0.3 }) }, [
    use('explosion', { who: 'slime' }), use('takeHealth', { who: 'hero', amount: b('sum', { a: 5, sign: '*', b: 2 }) }), use('addScore', { amount: b('v.health', { who: 'hero' }) }), b('coin.spin')])])
  const board = [on(b('start', {}, [b('wait', { seconds: 0.2 }), use('jump', { who: 'slime', power: 6 })])), on(landed), on(b('whenever', { test: b('compare', { a: b('g.score'), sign: '=', b: 90 }) }, [b('say', { who: 'hero', text: 'Ouch' }), b('wait', { seconds: 0.3 }), b('lose')]))]
  const memory = [game('score'), its('hero', 'Hero', 'health', 100), { ...its('slime', 'Slime', 'health', 100), show: false, used: false }]
  const s = await stage(page, { kit, parts, tools, memory, play: setup({ places: [at('h', 'hero', 0), at('s', 'slime', 3), at('c', 'coin', -3)], board }) })
  await s.tell({ maker: 'go' })
  await expect(s.frame.getByText('Ouch')).toBeVisible()
  await expect(s.frame.getByText('Hero’s health: 90')).toBeVisible()
  await expect.poll(async () => (await s.said('over'))[0]).toMatchObject({ won: false })
  expect((await s.peek()).vars.score).toBe(90)
  expect(Object.keys((await s.said('pulse')).at(-1)!.vars)).toEqual(['score', 'Hero’s health'])
  expect(await s.said('trouble')).toEqual([])
})

test('a block is about the one that was touched, and works when there are none left', async ({ page }) => {
  const { kit, parts } = kitOf('jumper')
  const at = (id: string, part: string, x: number) => ({ id, part, x, y: 0, direction: 90 })
  const board = [on(b('hit', { a: 'hero', b: 'coin' }, [use('remove', { who: 'coin' }), use('addScore', { amount: 1 })])),
    on(b('start', {}, [b('repeat', { times: 40 }, [use('walk', { who: 'hero', way: 'right', speed: 6 })]), use('launch', { what: 'coin', from: 'hero', who: 'hero', speed: 4 }), use('goTo', { who: 'hero', what: 'platform' })]))]
  const s = await stage(page, { kit, parts, tools, memory: [game('score')], play: setup({ places: [at('c1', 'coin', 20), at('h', 'hero', 0), at('c2', 'coin', 3)], board }) })
  await s.tell({ maker: 'go' })
  await expect.poll(async () => (await s.peek()).vars.score).toBeGreaterThanOrEqual(1)
  expect((await s.peek()).parts.filter((p) => p.name === 'Coin').map((p) => p.x)).toContain(20)
  await expect.poll(async () => (await s.peek()).parts.filter((p) => p.name === 'Coin').length).toBeGreaterThan(1)
  expect(await s.said('trouble')).toEqual([])
})

/** Four big towers and a big monster, like a child's game where only one tower ever fell. */
function city() {
  const { kit, parts } = kitOf('kart')
  const [monster, tower] = [structuredClone(parts[0]), structuredClone(parts[2])]
  Object.assign(monster, { key: 'monster', name: 'Monster' }); monster.about.size = { wide: 7, long: 10, tall: 10 }
  Object.assign(tower, { key: 'tower', name: 'Tower' }); tower.about.size = { wide: 4, long: 4, tall: 10 }
  const at = (id: string, part: string, x: number, y: number) => ({ id, part, x, y, direction: 0 })
  const places = [at('t1', 'tower', -30, 0), at('t2', 'tower', 0, 8), at('t3', 'tower', 6.5, 0), at('t4', 'tower', 30, 0), at('m', 'monster', 0, 0)]
  const memory = [its('tower', 'Tower', 'health', 100), its('monster', 'Monster', 'health', 100), game('score')]
  return { kit, parts: [monster, tower], places, memory, tools }
}
const hurt = (who: string) => use('takeHealth', { who, amount: 10 })

test('a block is about all of them, or only the ones its check is about', async ({ page }) => {
  const g = city()
  const towers = async () => (await s.peek()).parts.filter((p) => p.name === 'Tower').map((p) => p.vars.health)
  const near = (steps: number) => b('near', { a: 'monster', steps, b: 'tower' })
  const close = b('compare', { a: use('distance', { who: 'monster', what: 'tower' }), sign: '<', b: 9 })
  const s = await stage(page, { ...g, play: setup({ places: g.places }) })
  const once = async (...blocks: B[]) => {
    await s.tell({ maker: 'play', play: setup({ places: g.places, board: [on(b('start', {}, [...blocks, use('addScore', { amount: 1 })]))] }), tools, memory: g.memory })
    await s.tell({ maker: 'go' })
    await expect.poll(async () => (await s.peek()).vars.score).toBe(1)
    return towers()
  }
  const both = [100, 90, 90, 100]
  expect(await once(hurt('tower'))).toEqual([90, 90, 90, 90])
  // Its edge is 1 step from two of them, though their middles are over 6 away.
  expect(await once(b('if', { test: near(2) }, [hurt('tower')]))).toEqual(both)
  expect(await once(b('if', { test: near(0.5) }, [hurt('tower')]))).toEqual([100, 100, 100, 100])
  expect(await once(b('if', { test: close }, [hurt('tower')]))).toEqual(both)
  expect(await once(b('if', { test: b('both', { a: close, b: b('not', { a: b('compare', { a: use('distance', { who: 'monster', what: 'tower' }), sign: '>', b: 7 }) }) }) }, [hurt('tower')]))).toEqual([100, 100, 90, 100])
  // What's about somebody else happens once, not once for each tower.
  await once(b('if', { test: near(2) }, [hurt('monster')]))
  expect((await s.peek()).parts.find((p) => p.name === 'Monster')!.vars.health).toBe(90)
  // A check inside a check only narrows it down.
  expect(await once(b('if', { test: near(2) }, [b('if', { test: b('compare', { a: b('v.health', { who: 'tower' }), sign: '>', b: 0 }) }, [hurt('tower')])]))).toEqual(both)
  expect(await once(b('foreach', { part: 'tower' }, [b('if', { test: near(2) }, [hurt('tower')])]))).toEqual(both)
  // Each one is asked by itself when it's "not".
  expect(await once(b('if', { test: near(2) }, [hurt('tower')]), b('if', { test: b('not', { a: b('compare', { a: b('v.health', { who: 'tower' }), sign: '<', b: 95 }) }) }, [hurt('tower'), hurt('tower')]))).toEqual([80, 90, 90, 80])
  expect(await once(b('if', { test: b('not', { a: near(2) }) }, [hurt('tower')]), b('if', { test: near(-1) }, []), b('else', {}, [hurt('tower')]))).toEqual([90, 90, 90, 90])
  // The part's own moves too.
  await once(b('say', { who: 'tower', text: 'Help' }), b('tower.fall'))
  await expect(s.frame.locator('.say', { hasText: 'Help' }).first()).toBeAttached()
  expect(await s.said('trouble')).toEqual([])
})

test('each one that becomes true sets off its own "when"', async ({ page }) => {
  const g = city()
  const low = b('compare', { a: b('v.health', { who: 'tower' }), sign: '<', b: 95 })
  const board = [
    on(b('key', { key: 'e' }, [b('if', { test: b('near', { a: 'monster', steps: 2, b: 'tower' }) }, [hurt('tower')])])),
    on(b('whenever', { test: low }, [b('wait', { seconds: 0.2 }), use('remove', { who: 'tower' }), use('addScore', { amount: 1 })])),
    on(b('key', { key: 'q' }, [use('another', { what: 'tower', who: 'tower' })])),
  ]
  const s = await stage(page, { ...g, play: setup({ places: g.places, board }) })
  await s.tell({ maker: 'go' })
  await page.evaluate(() => document.querySelector('iframe')!.focus())
  await page.keyboard.press('e', { delay: 60 })
  await expect.poll(async () => (await s.peek()).vars.score).toBe(2)
  const left = async () => (await s.peek()).parts.filter((p) => p.name === 'Tower').map((p) => p.x)
  expect(await left()).toEqual([-30, 30])
  // Copying one gives one more, not one from each.
  for (const n of [3, 4]) { await page.keyboard.press('q', { delay: 60 }); await expect.poll(async () => (await left()).length).toBe(n) }
  expect(await s.said('trouble')).toEqual([])
})

test('the picked part is always in the picture, and can be dragged', async ({ page }) => {
  const { kit, parts } = kitOf('jumper')
  const s = await stage(page, { kit, parts, play: { places: [{ id: 'a', part: 'hero', x: -30, y: 0, direction: 90 }], placed: [], board: [], tricks: [], looks: {} } })
  await s.tell({ maker: 'look', part: 'hero' })
  await page.waitForTimeout(200)
  // Two steps in from the left, standing on the ground.
  await page.mouse.move(77, 425)
  await page.mouse.down()
  await page.mouse.move(154, 425, { steps: 4 })
  await page.mouse.up()
  await expect.poll(async () => (await s.said('placed')).at(-1)).toMatchObject({ id: 'a', x: -28, y: 0 })
})

test('the camera watches the main part, whichever was put down first', async ({ page }) => {
  const { kit, parts } = kitOf('kart')
  const places = [{ id: 'far', part: 'cone', x: 60, y: 60, direction: 0 }, { id: 'k', part: 'kart', x: 0, y: 0, direction: 0 }]
  const s = await stage(page, { kit, parts, notes, memory: [], play: setup({ places, board: [on(b('tapped', { part: 'kart' }, [does('it.x = 5')]))] }) })
  await s.tell({ maker: 'go' })
  await page.waitForTimeout(700)
  const f = (await page.locator('iframe').boundingBox())!
  await page.mouse.click(f.x + f.width / 2, f.y + f.height / 2)
  await expect.poll(async () => (await s.peek()).parts.find((p) => p.name === 'Kart')!.x).toBe(5)
})

test('it always says when it stops, after anything else', async ({ page }) => {
  const { kit, parts, places } = kitOf('clicker')
  const s = await stage(page, { kit, parts, play: { places, placed: [], board: [], tricks: [], looks: {} } })
  const last = async () => (await page.evaluate(() => (window as never as { said: { type: string }[] }).said)).at(-1)!.type
  for (const stop of [{ maker: 'still' }, { maker: 'part', part: parts[0] }]) {
    await s.tell({ maker: 'go' })
    await expect.poll(last).toBe('pulse')
    await s.tell(stop)
    await expect.poll(last).toBe('stopped')
    await page.waitForTimeout(400)
    expect(await last()).toBe('stopped')
  }
})

test('every block there is runs', async ({ page }) => {
  const all = JSON.parse(readFileSync(here('src/maker/blocks.json'), 'utf8')) as { op: string; kind: string; text?: string; in?: Record<string, { type: string; second?: boolean; start?: unknown }>; sub?: string[] }[]
  const make = (o: (typeof all)[0], inside: B[] = []): B => {
    if (o.op === 'effect') return count('n')
    if (o.op === 'check') return is('true')
    const w = Object.fromEntries(Object.entries(o.in ?? {}).map(([k, i]) => [k, i.type === 'ask' ? is('true') : i.type === 'part' ? (i.second ? 'coin' : 'hero') : i.type === 'trick' ? 't' : i.type === 'var' ? 'game.n' : i.type === 'number' && k === 'a' ? 0 : i.start === 5 && k === 'steps' ? 50 : k === 'percent' ? 100 : i.start]))
    return b(o.op, w, o.sub && inside)
  }
  const { kit, parts } = kitOf('jumper')
  const asks = all.filter((o) => o.kind === 'ask' || o.kind === 'number').map((o) => (o.kind === 'ask' ? make(o) : b('compare', { a: make(o), sign: '>', b: -1 })))
  // Loops on a check that's always true would never end, so they get their own block.
  const steps = all.filter((o) => o.kind === 'do' && !['until', 'while', 'else', 'elseif', 'win', 'lose'].includes(o.op)).map((o) => make(o, [count('n')]))
  const no = b('if', { test: b('not', { a: is('true') }) }, [])
  const chain = [no, make(all.find((o) => o.op === 'elseif')!, [count('n')]), b('if', { test: is('false') }, []), b('else', {}, [count('n')])]
  const forever = b('while', { test: is('true') }, [count('n')])
  const hats = all.filter((o) => o.kind === 'hat' && o.op !== 'start').map((o) => make(o, [count('n')]))
  const checks = asks.map((test) => b('if', { test }, [count('n')]))
  const board = [on(b('start', {}, [...checks, ...steps, ...chain, b('until', { test: is('true') }, []), does("game.make('Hero', { x: 5 })"), does('game.vars.done = 1'), forever])), ...hats.map((h) => on(h))]
  const places = [{ id: 'a', part: 'hero', x: 0, y: 0, direction: 90 }, { id: 'b', part: 'coin', x: 0.5, y: 0, direction: 0 }]
  const s = await stage(page, { kit, parts, notes, memory: [game('n'), game('done')], play: setup({ places, board, tricks: [{ id: 't', name: 't' }] }) })
  await s.tell({ maker: 'go' })
  await expect.poll(async () => (await s.peek()).vars.done, { timeout: 10_000 }).toBe(1)
  await page.evaluate(() => document.querySelector('iframe')!.focus())
  for (const k of ['Space', 'w']) await page.keyboard.press(k, { delay: 60 })
  await page.mouse.click(384, 415)
  await expect.poll(async () => { const run = new Set((await s.said('pulse')).flatMap((p) => p.glow)); return [...asks, ...steps, ...chain, forever, ...hats].filter((x) => !run.has(x.id)).map((x) => x.op) }).toEqual(['apart'])
  expect(await s.said('trouble')).toEqual([])
})

for (const view of ['3d', 'top']) test(`all that a block’s code can use works, seen from ${view}`, async ({ page }) => {
  const { kit, parts, places } = kitOf(view === '3d' ? 'kart' : 'jumper')
  const [a, c] = [parts[0].name, parts[2].name]
  const code = `const a = one('${a}'), c = one('${c}'); a.goTo(3, 4); a.turnTo(c); a.goTo(c); a.home(); a.say('hi', 1); a.burst('#ff0000', 5); a.sound('pop'); a.glow = '#00ff00'
    if (a.distanceTo(c) < 1 || a.touching(c) || a.gone || a.name !== '${a}') throw new Error('wrong')
    game.follow(a); game.follow(a, 'above'); game.follow(a, 'eyes'); game.message('x', 1); game.sound('coin'); game.random(1, 6)
    game.vars.ok = [game.seconds, game.pointer.x, game.edge.left].every(Number.isFinite) ? 1 : 0`
  const s = await stage(page, { kit: { ...kit, view }, parts, notes: {}, memory: [], play: setup({ places }) })
  const board = [on(b('start', {}, [does(code)]))]
  await s.tell({ maker: 'play', play: setup({ places, board }), notes, memory: [game('ok')] })
  await s.tell({ maker: 'go' })
  await expect.poll(async () => (await s.peek()).vars.ok).toBe(1)
  await page.waitForTimeout(300)
  expect(await s.said('trouble')).toEqual([])
})

test('it keeps going when something breaks, and never freezes', async ({ page }) => {
  const { kit, parts } = kitOf('clicker')
  parts[0].code = parts[0].code.replace('me.data.squash = 1 }', 'nope() }')
  const broken = does("one('Cookie').move('squash')")
  const board = [
    on(b('always', {}, [broken])),
    on(b('start', {}, [does("game.make('Cookie', { x: 1, y: 1 })")])), on(b('made', { part: 'cookie' }, [does("game.make('Cookie', { x: 1, y: 1 })")])),
    on(b('start', {}, [b('repeat', { times: 1e9 }, [])])), on(b('always', {}, [count('v')])),
  ]
  const s = await stage(page, { kit, parts, notes, memory: [game('v')], play: setup({ places: [{ id: 'a', part: 'cookie', x: 0, y: 3, direction: 0 }], board }) })
  await s.tell({ maker: 'go' })
  await expect.poll(async () => (await s.peek()).parts.length).toBe(150)
  await expect.poll(async () => (await s.peek()).vars.v).toBeGreaterThan(20)
  expect(await s.said('trouble')).toEqual([expect.objectContaining({ block: broken.id, text: expect.stringContaining('nope') })])
})

test('variables are set, worked out in steps, and can be any type', async ({ page }) => {
  const { kit, parts } = kitOf('jumper')
  const at = (id: string, part: string, x: number) => ({ id, part, x, y: 0, direction: 90 })
  const own = (name: string, type: string, start: unknown, steps?: object[], part = 'game', of = 'game') => ({ key: `${part}.${name}`, part, of, name, label: name, type, start, show: true, used: true, mine: true, ...(steps && { steps }) })
  const step = (id: string, op: string, i: object = {}, as?: string) => ({ id, op, in: i, ...(as && { as }) })
  const memory = [
    own('level', 'number', 2), own('title', 'words', 'calm'), own('safe', 'ask', true), own('fired', 'number', 0),
    own('danger', 'number', 0, [step('s1', 'count', { thing: 'slime' }), step('s2', 'multiply', { a: { step: 's1' }, b: { var: 'game.level' } }), step('s3', 'compare', { a: { var: 'hero.health' }, sign: '<', b: 20 }), step('s4', 'if', { test: { step: 's3' }, then: 14, else: { step: 's2' } }, 'number')]),
    own('sign', 'words', '', [step('s1', 'join', { a: 'Danger ', b: { var: 'game.danger' } })]),
    own('sum', 'number', 0, [step('s1', 'total', { each: 'slime.anger' }), step('s2', 'highest', { each: 'slime.anger' }), step('s3', 'lowest', { each: 'slime.anger' }), step('s4', 'subtract', { a: { step: 's2' }, b: { step: 's3' } }), step('s5', 'add', { a: { step: 's1' }, b: { step: 's4' } })]),
    own('anger', 'number', 1, undefined, 'slime', 'Slime'),
    own('furious', 'ask', false, [step('s1', 'compare', { a: { var: 'slime.anger' }, sign: '>', b: 4 })], 'slime', 'Slime'),
    own('odd', 'number', 0, [step('s1', 'divide', { a: 7, b: 0 }), step('s2', 'keep', { a: 50, low: 10, high: 0 }), step('s3', 'round', { a: 2.2, way: 'up' }), step('s4', 'add', { a: { step: 's2' }, b: { step: 's3' } }), step('s5', 'add', { a: { step: 's4' }, b: { step: 's1' } })]),
    own('many', 'words', '', [
      step('s1', 'add', { a: 1, b: 2, c: 3, d: 4 }), step('s2', 'round', { a: 1.1, way: 'up', places: 1 }), step('s3', 'negate', { a: { step: 's1' } }), step('s4', 'absolute', { a: { step: 's3' } }),
      step('s5', 'compare', { a: 3, sign: '≥', b: 3 }), step('s6', 'compare', { a: 3, sign: '≠', b: 3 }), step('s7', 'matches', { a: 'Big Slime', how: 'starts', b: 'big' }), step('s8', 'matches', { a: 'Big Slime', how: 'hasnt', b: 'slime' }),
      step('s9', 'tonumber', { a: '12' }), step('s10', 'some', { thing: 'slime' }), step('s11', 'none', { thing: 'coin' }), step('s12', 'property', { what: 'x', thing: 'slime' }), step('s13', 'average', { each: 'slime.anger' }),
      step('s14', 'smallest', { a: 4, b: 9, c: 2 }), step('s15', 'both', { a: true, b: true, c: false }), step('s16', 'join', { a: { step: 's1' }, b: '-', c: { step: 's15' } }),
    ]),
    // Each knows about itself, not the nearest.
    own('place', 'number', 0, [step('s1', 'property', { what: 'x', thing: 'slime' })], 'slime', 'Slime'),
    // Neither the app nor the server lets this happen. If it did, it mustn't freeze.
    own('loop', 'number', 0, [step('s1', 'add', { a: { var: 'game.loop' }, b: 1 })]),
    its('hero', 'Hero', 'health', 100),
  ]
  const read = (name: string) => b(`g.${name}`)
  const set = (v: string, to: unknown, op = 'set') => b(op, { var: v, to })
  const board = [
    on(b('start', {}, [
      b('change', { var: 'game.level', by: 1 }), set('game.title', b('join', { a: 'Level ', b: read('level') }), 'setwords'),
      set('game.danger', 999), set('game.safe', b('compare', { a: read('danger'), sign: '<', b: 5 }), 'setask'),
      b('foreach', { part: 'slime' }, [set('slime.anger', b('sum', { a: b('v.anger', { who: 'slime' }), sign: '+', b: b('v.anger', { who: 'slime' }) }))]),
      b('if', { test: b('same', { a: read('title'), b: 'LEVEL 3' }) }, [b('show', { text: b('join', { a: read('title'), b: '!' }) })]), b('say', { who: 'hero', text: read('sign') }),
      b('wait', { seconds: 0.3 }), set('hero.health', 10),
    ])),
    // It notices by itself when something worked out changes.
    on(b('whenever', { test: b('compare', { a: read('danger'), sign: '=', b: 14 }) }, [b('change', { var: 'game.fired', by: 1 }), b('if', { test: b('not', { a: read('safe') }) }, [b('change', { var: 'game.fired', by: 10 })])])),
    on(b('hit', { a: 'hero', b: 'slime' }, [b('change', { var: 'slime.anger', by: 5 })])),
    on(b('if', { test: b('v.furious', { who: 'slime' }) }, [does("one('Slime').size = 2")])),
  ]
  const places = [at('h', 'hero', 0), at('s1', 'slime', 0.5), at('s2', 'slime', 9)]
  const s = await stage(page, { kit, parts, notes, memory, play: setup({ places, board }) })
  // Before it's played, and while one is being changed, it says what each step gives.
  await s.tell({ maker: 'watch', on: true, draft: { ...memory[4], name: 'new' } })
  const values = async () => (await s.said('values')).at(-1)
  await expect.poll(async () => (await values())?.result).toBe(4)
  expect(await values()).toMatchObject({ steps: [2, 4, false, 4], now: { 'game.sign': 'Danger 4', 'slime.furious': false, 'game.sum': 2, 'game.odd': 13, 'game.loop': 1 } })
  await s.tell({ maker: 'watch', on: true, draft: { ...memory.find((m) => m.name === 'many')!, name: 'new' } })
  await expect.poll(async () => (await values())?.result).toBe('10-no')
  expect((await values())!.steps).toEqual([10, 1.1, -10, 10, true, false, true, false, 12, true, true, 0.5, 1, 2, false, '10-no'])
  expect((await s.peek()).parts.filter((x) => x.name === 'Slime').map((x) => x.vars.place)).toEqual([0.5, 9])
  await s.tell({ maker: 'watch', on: false })
  await s.tell({ maker: 'go' })
  await expect(s.frame.getByText('Level 3!')).toBeVisible()
  await expect(s.frame.locator('.say')).toContainText('Danger')
  await expect(s.frame.locator('.vars')).toContainText('title: Level 3')
  await expect.poll(async () => (await s.peek()).vars.fired).toBe(11)
  const p = await s.peek()
  expect(p.vars).toMatchObject({ level: 3, title: 'Level 3', safe: false, danger: 14, sign: 'Danger 14' })
  // Only the slime that was touched is angrier, and only that one is bigger.
  const slimes = p.parts.filter((x) => x.name === 'Slime')
  expect(slimes.map((x) => [x.vars.anger > 4, x.vars.furious, x.size])).toEqual([[true, true, 2], [false, false, 1]])
  // One changed while it runs is worked out the new way at once.
  await s.tell({ maker: 'play', play: setup({ places, board }), memory: memory.map((m) => (m.name === 'danger' ? own('danger', 'number', 0, [step('s1', 'add', { a: 70, b: 7 })]) : m)) })
  await expect.poll(async () => (await s.peek()).vars.danger).toBe(77)
  expect((await s.peek()).vars.level).toBe(3)
  expect(await s.said('trouble')).toEqual([])
})

/** A small thing in a kit's view, with a feel or a ready-made body. */
const thing = (key: string, more: object = {}, code = "look({ THREE }) { return new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)) }") => ({
  key, name: key, about: { summary: 's', size: { wide: 1, long: 1, tall: 1 }, colours: {}, solid: false, falls: false, ground: false, turns: 'spin', blocks: [], ...more }, code: `export default { ${code}, blocks: {} }`,
})

test('the same block moves a car, a hoverboat and a person in their own ways, and just as far', async ({ page }) => {
  const { kit } = kitOf('kart')
  const parts = [thing('Person'), thing('Car', { moves: 'car' }), thing('Boat', { moves: 'hoverboat' }), thing('Ball', { moves: 'bouncy', falls: true })]
  const places = parts.map((p, i) => ({ id: p.key, part: p.key, x: i * 5, y: 0, height: p.key === 'Ball' ? 6 : 0, direction: 0 }))
  const board = [on(b('start', {}, [does("for (const n of ['Person', 'Car', 'Boat']) one(n).forward(10)"), b('wait', { seconds: 0.4 }), does("for (const n of ['Person', 'Car', 'Boat']) game.vars[n] = one(n).y"), b('wait', { seconds: 0.2 }), does('game.vars.bounced = 0'), b('until', { test: is("one('Ball').rise > 1") }, []), count('bounced')]))]
  const s = await stage(page, { kit, parts, play: setup({ places, board }), notes, memory: ['Person', 'Car', 'Boat', 'bounced'].map((v) => game(v)) })
  await s.tell({ maker: 'go' })
  await expect.poll(async () => (await s.peek()).vars.bounced).toBe(1)
  const { vars } = await s.peek()
  expect(vars.Person).toBe(10)
  expect(vars.Car).toBeGreaterThan(5)
  expect(vars.Car).toBeLessThan(9.5)
  expect(vars.Boat).toBeLessThan(vars.Car - 1)
  await expect.poll(async () => (await s.peek()).parts.slice(0, 3).map((p) => Math.round(p.y * 10) / 10)).toEqual([10, 10, 10])
  expect(await s.said('trouble')).toEqual([])
})

test('blocks can chase round a wall, look, turn slowly, and throw so it lands', async ({ page }) => {
  const { kit } = kitOf('kart')
  const parts = [thing('Hunter'), thing('Prize'), thing('Wall', { solid: true, size: { wide: 12, long: 1, tall: 3 } }), thing('Frog', { falls: true })]
  const places = [{ id: 'h', part: 'Hunter', x: 0, y: -5, direction: 0 }, { id: 'p', part: 'Prize', x: 0, y: 5, direction: 0 }, { id: 'w', part: 'Wall', x: 0, y: 0, direction: 0 }, { id: 'f', part: 'Frog', x: 12, y: -8, direction: 180 }]
  const board = [
    on(b('start', {}, [does("game.vars.seen = Number(one('Hunter').sees(one('Prize'))); game.vars.free = Number(one('Frog').sees(one('Hunter'))); one('Frog').throwTo(one('Prize'), 4)")])),
    on(b('always', {}, [does("const h = one('Hunter'), was = h.y; h.goTowards(one('Prize'), 6 * step); game.vars.side = Math.max(game.vars.side, Math.abs(h.x)); game.vars.high = Math.max(game.vars.high, one('Frog').height)")])),
  ]
  const s = await stage(page, { kit, parts, play: setup({ places, board }), notes, memory: ['seen', 'free', 'side', 'high'].map((v) => game(v)) })
  await s.tell({ maker: 'go' })
  const at = async (name: string) => (await s.peek()).parts.find((p) => p.name === name)!
  await expect.poll(async () => { const h = await at('Hunter'); return Math.hypot(h.x, h.y - 5) < 0.2 }, { timeout: 9000 }).toBe(true)
  const { vars } = await s.peek()
  expect(vars).toMatchObject({ seen: 0, free: 1 })
  expect(vars.side).toBeGreaterThan(6) // It went round the end, not through.
  expect(vars.high).toBeGreaterThan(3.5)
  const frog = await at('Frog')
  expect(Math.hypot(frog.x, frog.y - 5)).toBeLessThan(0.7)
  expect(frog).toMatchObject({ speed: 0, onGround: true })
  expect(await s.said('trouble')).toEqual([])
})

test('a ready-made body passes the test in every view', async ({ page }) => {
  for (const [name, code] of [
    ['kart', "look({ rig, parts }) { parts.body = rig({ preset: 'dog', size: 0.8 }); return parts.body.object }, animate(me, s) { me.parts.body?.animate(s, me) }"],
    ['jumper', "draw(pen, me, { rig, parts }) { (parts.body ??= rig('cat')).draw(pen) }, animate(me, s) { me.parts.body?.animate(s, me) }"],
  ] as const) {
    const { kit } = kitOf(name)
    const s = await stage(page, { kit, parts: [], testing: true })
    const part = thing('Dog', { size: { wide: 1, long: 2, tall: 1.3 }, blocks: [{ id: 'bite', says: 'bite', kind: 'do', held: false, inputs: [], tip: 't' }] }, code)
    await s.tell({ maker: 'test', part: { ...part, code: part.code.replace('blocks: {}', 'blocks: { bite(me) { me.parts.body?.act() } }') } })
    await expect.poll(async () => (await s.said('tested')).length).toBe(1)
    expect((await s.said('tested'))[0].errors).toEqual([])
  }
})

test('a key held all along works as soon as the check comes true, whatever happened to the window', async ({ page }) => {
  const { kit } = kitOf('kart')
  const parts = [thing('Sucker'), thing('Squirrel')]
  const places = [{ id: 's', part: 'Sucker', x: 0, y: 0, direction: 90 }, { id: 'q', part: 'Squirrel', x: 14, y: 0, direction: 0 }]
  const near = (steps: number) => ({ test: b('near', { a: 'Sucker', steps, b: 'Squirrel' }) })
  const pull = (speed: number) => [does(`one('Squirrel').goTowards(one('Sucker'), ${speed} * step)`), count('pulls')]
  const board = [
    on(b('hold', { key: 'space' }, [b('if', near(3), pull(4)), b('elseif', near(6), pull(2)), b('elseif', near(9), pull(1))])),
    on(b('hold', { key: 'right' }, [does("one('Sucker').x += 5 * step")])),
  ]
  const s = await stage(page, { kit, parts, play: setup({ places, board }), notes, memory: [game('pulls')] })
  const pulls = async () => (await s.peek()).vars.pulls
  const focus = () => page.evaluate(() => document.querySelector('iframe')!.focus())
  // Out of range when it's pressed, then they walk into range.
  await s.tell({ maker: 'go' })
  await focus()
  await page.keyboard.down('Space')
  await page.waitForTimeout(300)
  expect(await pulls()).toBe(0)
  await page.keyboard.down('ArrowRight')
  await expect.poll(pulls).toBeGreaterThan(5)
  await page.keyboard.up('ArrowRight')
  // Held while the game starts again. No key is pressed anew.
  await s.tell({ maker: 'go' })
  await page.waitForTimeout(300)
  await page.keyboard.down('ArrowRight')
  await expect.poll(pulls).toBeGreaterThan(5)
  await page.keyboard.up('ArrowRight')
  // The window looks away for a moment. The keyboard says it's still held.
  await page.evaluate(() => { const i = document.body.appendChild(document.createElement('input')); i.focus() })
  await page.waitForTimeout(200)
  const then = await pulls()
  await page.waitForTimeout(200)
  expect(await pulls()).toBe(then)
  await focus()
  await page.keyboard.down('Space') // Playwright sends this as a repeat, as it was never let go.
  await expect.poll(pulls).toBeGreaterThan(then + 5)
  // Let go is still let go.
  await page.keyboard.up('Space')
  await page.waitForTimeout(100)
  const last = await pulls()
  await page.waitForTimeout(200)
  expect(await pulls()).toBe(last)
})

test('only the block for sounds makes one', async ({ page }) => {
  // Counts every note that's played.
  await page.addInitScript(() => {
    const w = window as never as { notes: number }
    w.notes = 0
    const start = AudioScheduledSourceNode.prototype.start
    AudioScheduledSourceNode.prototype.start = function (...a) { w.notes++; return start.apply(this, a) }
  })
  const { kit } = kitOf('kart')
  const dog = thing('Dog', { blocks: [{ id: 'bark', says: 'bark', kind: 'do', held: false, inputs: [], tip: 't' }] })
  dog.code = dog.code.replace('blocks: {}', "blocks: { bark(me) { me.sound('zap'); me.glow = '#ff0000' } }")
  const made = (code: string) => asTool({ id: 'x', says: 'x', kind: 'do', again: false, slots: [{ name: 'sound', takes: 'choice', start: 'pop', options: ['pop', 'coin'] }], code, remembers: [] })
  const places = [{ id: 'd', part: 'Dog', x: 0, y: 0, direction: 0 }]
  const key = (k: string, x: B) => on(b('key', { key: k }, [x, count('ran')]))
  const board = [
    key('a', b('Dog.bark')), key('b', b('t0', { sound: 'pop' })), key('c', does("game.sound('coin'); one('Dog').sound('coin'); game.vars.other = 1")),
    key('d', b('sound', { sound: 'woof' })), key('e', b('t1', { sound: 'pop' })), key('f', b('win')),
  ]
  const s = await stage(page, { kit, parts: [dog], tools: { t0: made("game.sound(sound)\ngame.vars.other = 2"), t1: made('game.sound(sound)') }, play: setup({ places, board }), notes, memory: [game('ran'), game('other')] })
  const notesNow = () => s.frame.evaluate(() => (window as never as { notes: number }).notes)
  await s.tell({ maker: 'go' })
  await page.evaluate(() => document.querySelector('iframe')!.focus())
  for (const [i, k] of ['a', 'b', 'c'].entries()) { await page.keyboard.press(k); await expect.poll(async () => (await s.peek()).vars.ran).toBe(i + 1) }
  await page.waitForTimeout(200)
  expect(await notesNow()).toBe(0)
  await page.keyboard.press('d')
  await expect.poll(notesNow).toBe(3) // A woof is two barks with a gap.
  // One from before there was a block of our own still works.
  await page.keyboard.press('e')
  await expect.poll(notesNow).toBe(4)
  await page.keyboard.press('f')
  await expect.poll(async () => (await s.said('over')).length).toBe(1)
  await page.waitForTimeout(200)
  expect(await notesNow()).toBe(4)
  // Choosing one plays it.
  await s.tell({ maker: 'sound', name: 'meow' })
  await expect.poll(notesNow).toBe(6)
  expect(await s.said('trouble')).toEqual([])
})
