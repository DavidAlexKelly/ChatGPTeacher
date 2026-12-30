// Whole small games made from kits, played with real keys and by touch: the
// same code with other settings, and with hooks for what no setting covers.
import { expect, test, type Page } from '@playwright/test'
import { fake, page_ } from './pretend'

const game = (code: string) => page_(`<style>body{margin:0;overflow:hidden}#out{position:fixed;top:0;margin:0;z-index:9;color:#fff;font:10px monospace}</style><p id="out">{}</p><script type="module">
const show = (o) => { document.getElementById('out').textContent = JSON.stringify(o) }
${code}</script>`)
const frame = (page: Page) => page.frameLocator('iframe[title="Your project"]')
const now = async (page: Page) => JSON.parse((await frame(page).locator('#out').textContent()) || '{}') as Record<string, number>
/** A finger on the glass, held until it's called with 'pointerup'. */
const finger = (page: Page, target: string, type: string, clientX = 0, clientY = 0) =>
  frame(page).locator(target).first().evaluate((el, e) => el.dispatchEvent(new PointerEvent(e.type, { bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 5, ...e })), { type, clientX, clientY })

/** Something driven, which says how fast it went, how much of that was sideways, and what it hit. */
const drive = (settings: string, extra = '') => game(`
import { stage3d } from 'kits/stage-3d'
import { vehicle } from 'kits/vehicle'
import { follow } from 'kits/camera'
import { input } from 'kits/input'
import { rig3d } from 'kits/rigs'
const stage = stage3d({ preset: 'day', shadows: false }), keys = input('drive')
let top = 0, slid = 0, hits = 0, high = 0
const it = vehicle({ walls: [{ x: 0, z: -60, w: 200, d: 2 }], onHit() { hits++ }, ...${settings} })
${extra}
const body = rig3d(stage.THREE, 'car')
stage.add(body.object)
const camera = follow({ camera: stage.camera, target: it, preset: 'chase' })
stage.run((dt) => {
  it.gas = keys.pressing('gas') ? 1 : 0
  it.brake = keys.pressing('brake') ? 1 : 0
  it.steer = keys.pressing('right') - keys.pressing('left')
  it.update(dt); body.animate(dt, it); stage.follow(body.object, it); camera.update(dt)
  top = Math.max(top, it.speed); slid = Math.max(slid, Math.abs(it.slide) / Math.max(4, Math.abs(it.speed))); high = Math.max(high, it.y)
  show({ x: it.x, z: it.z, y: it.y, top, slid, hits, high, heading: it.heading })
})`)

for (const [name, settings, slides] of [
  ['a kart', "{ preset: 'kart' }", false],
  ['a hoverboat', "{ preset: 'hoverboat' }", true],
  ['a sled', "{ preset: 'sled', power: 8 }", true],
] as const)
  test(`the same game is ${name} by its settings alone`, async ({ page }) => {
    await fake(page, drive(settings), 'play')
    await frame(page).locator('canvas').click()
    await page.keyboard.down('w')
    await expect.poll(async () => (await now(page)).top).toBeGreaterThan(5)
    await page.keyboard.down('d')
    await expect.poll(async () => (await now(page)).heading).toBeLessThan(-1.5)
    await page.keyboard.up('d')
    const { slid, x } = await now(page)
    expect(x).toBeGreaterThan(0)
    if (slides) expect(slid).toBeGreaterThan(0.6)
    else expect(slid).toBeLessThan(0.5)
  })

test('a hook adds what no setting covers: a kart that jumps off a ramp, and stops at the wall', async ({ page }) => {
  await fake(page, drive("{ preset: 'kart', beforeMove(dt, me) { if (me.z < -10 && me.z > -14 && me.onGround) me.push(0, 6, 0) } }"), 'play')
  await frame(page).locator('canvas').click()
  await page.keyboard.down('w')
  await expect.poll(async () => (await now(page)).high).toBeGreaterThan(0.5)
  await expect.poll(async () => (await now(page)).hits).toBeGreaterThan(0)
  expect((await now(page)).z).toBeGreaterThan(-59)
})

test('settings no one would choose still leave a game that runs', async ({ page }) => {
  for (const s of ['{ topSpeed: 1e6, power: 1e6, grip: 0 }', '{ topSpeed: 0, turn: 0, grip: 1e9 }', "{ topSpeed: 'fast', power: NaN, turn: -5 }"])
    expect(await fake(page, drive(s), 'test')).toEqual([])
})

test.describe('by touch', () => {
  test.use({ hasTouch: true, isMobile: true })

  test('driving, with buttons that only a touch screen gets', async ({ page }) => {
    await fake(page, drive("{ preset: 'kart' }"), 'play')
    await finger(page, 'button[aria-label="gas"]', 'pointerdown')
    await expect.poll(async () => (await now(page)).z).toBeLessThan(-5)
    await finger(page, 'button[aria-label="gas"]', 'pointerup')
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/kit-touch.png` })
  })

  test('walking about with a thumb', async ({ page }) => {
    await fake(page, game(`
import { stage2d } from 'kits/stage-2d'
import { topDown } from 'kits/top-down'
import { input } from 'kits/input'
const stage = stage2d('top'), keys = input({ canvas: stage.canvas })
const hero = topDown({ preset: 'explorer', walls: [{ x: 4, z: 0, w: 1, d: 5 }] })
stage.run((dt) => { hero.move = { x: keys.x, y: keys.y }; hero.update(dt); show({ x: hero.x, z: hero.z }) }, () => { stage.text('🦊', hero, 1.4, { middle: true }) })`), 'play')
    await expect.poll(async () => (await now(page)).x).toBe(0)
    await finger(page, 'canvas', 'pointerdown', 80, 300)
    await finger(page, 'canvas', 'pointermove', 140, 300)
    await expect.poll(async () => (await now(page)).x).toBeGreaterThan(2)
    await page.waitForTimeout(500)
    expect((await now(page)).x).toBeLessThan(3.5) // The wall stops them.
    await finger(page, 'canvas', 'pointerup', 140, 300)
  })
})

test('on a slow device a platform game still jumps as high and lands on its feet', async ({ page }) => {
  await fake(page, game(`
import { stage2d } from 'kits/stage-2d'
import { platformer } from 'kits/platformer'
import { input } from 'kits/input'
const stage = stage2d('side'), keys = input('platform')
const solids = [{ x: 0, y: -0.5, w: 60, h: 1 }]
const hero = platformer({ preset: 'classic', jumpHeight: 3, solids })
let high = 0, frames = 0
stage.run((dt) => {
  for (const end = performance.now() + 90; performance.now() < end; ); // About 10 pictures a second.
  hero.move = keys.x; hero.jump = keys.pressing('jump'); hero.update(dt)
  high = Math.max(high, hero.y); show({ y: hero.y, high, frames: ++frames })
}, () => { for (const s of solids) stage.box(s, '#5b8c3a'); stage.text('🐸', hero, 1.6) })`), 'play')
  await frame(page).locator('canvas').click()
  await expect.poll(async () => (await now(page)).frames).toBeGreaterThan(5)
  await page.keyboard.press('Space', { delay: 1200 })
  await expect.poll(async () => (await now(page)).high).toBeGreaterThan(2.4)
  expect((await now(page)).high).toBeLessThan(3.6)
  await expect.poll(async () => (await now(page)).y).toBeCloseTo(0, 1)
})
