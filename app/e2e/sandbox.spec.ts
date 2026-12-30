// Puts hand-written projects through the real app: its loop guard, its test run
// and its sandbox. Only the club server's answers are made up.
import { expect, test, type Page } from '@playwright/test'

const page_ = (body: string) => `<!doctype html>\n<html><body>${body}</body></html>`
const script = (code: string, type = '') => page_(`<p id="out">hello</p><script${type && ` type="${type}"`}>${code}</script>`)

async function fake(page: Page, html: string, mode: 'test' | 'play', idea = '') {
  let report: (errors: string[]) => void
  const errors = new Promise<string[]>((r) => (report = r))
  const checking = mode === 'test'
  const course = {
    id: 1, title: 'T', idea: 'i', current: 1, finished: false, version: checking ? null : 7, changes: [] as { start: number; end: number; new: string }[], thinking: false, turns: [],
    steps: [{ id: 1, piece: 'p', concept: 'c', why: 'w', state: 'learning' }],
    making: checking ? { id: 7, step: 1, kind: 'reward', status: 'checking', tries: 0 } : null,
    to_check: checking ? [{ id: 7, tries: 0 }] : [],
    saves: checking ? [] : [{ id: 7, step: 1, kind: 'reward', summary: 's', idea, created: 0 }],
  }
  const json = (v: unknown) => ({ contentType: 'application/json', body: JSON.stringify(v) })
  await page.route('**/api/kid/state', (r) => r.fulfill(json({ kid: { nickname: 'R', paused: false }, course, projects: [{ id: 1, title: 'T', finished: false }] })))
  await page.route('**/api/events', (r) => r.fulfill({ contentType: 'text/event-stream', body: '' }))
  await page.route('**/api/kid/draft/*', (r) => r.fulfill(json({ code: '', length: 0 })))
  await page.route('**/api/kid/build/7', (r) => r.fulfill(json({ html })))
  await page.route('**/api/kid/tweak/7', async (r) => { course.changes = r.request().postDataJSON().changes; await r.fulfill(json({})) })
  await page.route('**/api/kid/checked/7', async (r) => { report(r.request().postDataJSON().errors); await r.fulfill(json({})) })
  await page.addInitScript(() => {
    if (window !== top) return
    localStorage.setItem('club:token', 'secret-token')
    localStorage.setItem('club:role', 'kid')
  })
  await page.goto('/')
  if (mode === 'play') await page.getByRole('button', { name: 'Show my project' }).click()
  return mode === 'test' ? errors : []
}

/** A room with a wall in front, a robot behind it to the right, and what's happening written on screen. */
const FPS = page_(`<style>body{margin:0}canvas{display:block}#out{position:fixed;margin:0;color:#fff}</style><p id="out"></p><script type="module">
import * as THREE from 'three'
import { firstPerson } from 'kits/first-person'
const renderer = new THREE.WebGLRenderer({ antialias: true })
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color('#88ccff')
scene.add(new THREE.HemisphereLight('#ffffff', '#446644', 3))
const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 200)
const world = new THREE.Group()
const box = (w, h, d, x, y, z, color) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color })); m.position.set(x, y, z); return m }
world.add(box(40, 1, 40, 0, -0.5, 0, '#55aa55'), box(6, 3, 1, 0, 1.5, -4, '#cc8844'))
scene.add(world)
const robot = new THREE.Group()
robot.add(box(1, 2, 1, 0, 0, 0, '#ff4488'))
robot.position.set(8, 1.2, 0)
scene.add(robot)
let hits = 0, shots = 0
const player = firstPerson({ camera, canvas: renderer.domElement, world, onFire() { shots++; if (player.aimedAt([robot])?.object === robot) hits++ } })
const fit = () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix() }
addEventListener('resize', fit); fit()
let before = 0, top = 0
renderer.setAnimationLoop((now) => {
  player.update((now - before) / 1000); before = now
  const p = player.position
  top = Math.max(top, p.y)
  document.getElementById('out').textContent = JSON.stringify({ x: +p.x.toFixed(1), y: +p.y.toFixed(1), z: +p.z.toFixed(1), top: +top.toFixed(1), on: player.grounded, turn: +camera.rotation.y.toFixed(2), shots, hits })
  renderer.render(scene, camera)
})
</script>`)

const GOOD: [string, string][] = [
  ['a plain page', script('document.getElementById("out").textContent = "hi"')],
  ['a loop that ends', script('let t = 0; for (let i = 0; i < 2e6; i++) t += i; while (t > 0) t = 0; do t++; while (t < 5); for (const x of [1,2]) t += x; for (const k in {a:1}) t += k.length')],
  ['a loop that waits for ever', script('(async () => { while (true) await new Promise((r) => setTimeout(r, 5)) })()')],
  ['a loop that waits for frames', script('(async () => { for (;;) await new Promise(requestAnimationFrame) })()', 'module')],
  ['storage and a form', page_('<form><input><button>Go</button></form><script>localStorage.best = 3; localStorage.setItem("a", 1); if (localStorage.getItem("best") !== "3" || localStorage.length !== 2) throw new Error("storage"); document.querySelector("form").onsubmit = (e) => { e.preventDefault(); localStorage.clear() }</script>')],
  ['a real form left alone', page_('<form action="/somewhere"><button>Go</button></form>')],
  ['3D', page_('<canvas id="c"></canvas><script type="module">import * as THREE from "three"; import { OrbitControls } from "three/addons/controls/OrbitControls.js"; const r = new THREE.WebGLRenderer({ canvas: document.getElementById("c") }); const s = new THREE.Scene(); const cam = new THREE.PerspectiveCamera(); new OrbitControls(cam, r.domElement); s.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshNormalMaterial())); r.setAnimationLoop(() => r.render(s, cam))</script>')],
  ['2D games', script('import Phaser from "phaser"; new Phaser.Game({ type: Phaser.AUTO, width: 300, height: 200, physics: { default: "arcade", arcade: { gravity: { y: 300 } } }, scale: { mode: Phaser.Scale.RESIZE }, scene: { create() { const g = this.make.graphics(); g.fillStyle(0xff0000).fillCircle(10, 10, 10).generateTexture("ball", 20, 20); this.physics.add.image(50, 50, "ball").setCollideWorldBounds(true).setBounce(1); this.add.text(10, 10, "🐸 hi"); this.tone = 1 } } })', 'module')],
  ['2D physics', script('import Matter, { Engine } from "matter-js"; const e = Engine.create(); const b = Matter.Bodies.circle(0, 0, 5); Matter.Composite.add(e.world, b); for (let i = 0; i < 30; i++) Engine.update(e, 16); if (!(b.position.y > 1)) throw new Error("it did not fall")', 'module')],
  ['3D physics', script('import RAPIER from "@dimforge/rapier3d-compat"; await RAPIER.init(); const w = new RAPIER.World({ x: 0, y: -9.8, z: 0 }); const b = w.createRigidBody(RAPIER.RigidBodyDesc.dynamic()); w.createCollider(RAPIER.ColliderDesc.ball(1), b); for (let i = 0; i < 30; i++) w.step(); if (!(b.translation().y < -0.5)) throw new Error("it did not fall")', 'module')],
  ['music', script('import * as Tone from "tone"; const s = new Tone.PolySynth(Tone.Synth).toDestination(); document.body.onclick = async () => { await Tone.start(); s.triggerAttackRelease("C4", "8n") }; Tone.getTransport().bpm.value = 120', 'module')],
  ['charts', page_('<div style="height:200px"><canvas id="c"></canvas></div><script type="module">import Chart from "chart.js/auto"; new Chart(document.getElementById("c"), { type: "bar", data: { labels: ["a", "b"], datasets: [{ data: [1, 2] }] } })</script>')],
  ['a world map', page_('<svg width="400" height="200"></svg><script type="module">import * as d3 from "d3"; import { countries } from "world-map"; import detailed from "world-map/detailed"; const path = d3.geoPath(d3.geoNaturalEarth1().fitSize([400, 200], countries)); d3.select("svg").selectAll("path").data(countries.features).join("path").attr("d", path); const has = (m, n) => m.features.some((f) => f.properties.name === n); if (document.querySelectorAll("path").length < 170 || !has(countries, "France") || !has(detailed, "Malta")) throw new Error("countries are missing")</script>')],
  ['a network', page_('<svg width="200" height="200"></svg><script type="module">import * as d3 from "d3"; const nodes = [{ id: "a" }, { id: "b" }]; const s = d3.forceSimulation(nodes).force("link", d3.forceLink([{ source: "a", target: "b" }]).id((d) => d.id)); d3.select("svg").selectAll("circle").data(nodes).join("circle").attr("r", 5).call(d3.drag())</script>')],
  ['3D with glow', page_('<script type="module">import * as THREE from "three"; import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js"; import { RenderPass } from "three/addons/postprocessing/RenderPass.js"; import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js"; import { OutputPass } from "three/addons/postprocessing/OutputPass.js"; import { Sky } from "three/addons/objects/Sky.js"; import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js"; const r = new THREE.WebGLRenderer(); r.setSize(200, 200); document.body.append(r.domElement); const s = new THREE.Scene(); s.add(new Sky()); s.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment()).texture; const c = new THREE.PerspectiveCamera(); const e = new EffectComposer(r); e.addPass(new RenderPass(s, c)); e.addPass(new UnrealBloomPass(new THREE.Vector2(200, 200), 1, 0, 0)); e.addPass(new OutputPass()); e.render()</script>')],
  ['a first-person game', FPS],
  ['Python', script('(async () => { const py = await loadPython(); const n = py.runPython("sum(range(10))"); if (n !== 45) throw new Error("got " + n); document.getElementById("out").textContent = n })()')],
]
for (const [name, html] of GOOD)
  test(`works: ${name}`, async ({ page }) => {
    expect(await fake(page, html, 'test')).toEqual([])
  })

const BAD: [string, string, RegExp][] = [
  ['an endless loop', script('while (true) {}'), /ran for too long/],
  ['an endless one-line loop', script('let i = 0; for (;;) i++'), /ran for too long/],
  ['an endless loop after a press', page_('<button onclick="go()">Go</button><script>function go() { do { } while (true) }</script>'), /ran for too long/],
  ['an endless Python loop', script('loadPython().then((py) => py.runPython("while True: pass"))'), /ran for too long/],
  ['a missing name', script('nothing.here()'), /nothing is not defined/],
  ['a typing mistake', script('let = = 3'), /has a mistake/],
  ['an empty page', page_('<script>1</script>'), /page is empty/],
  ['a promise that fails', script('Promise.reject(new Error("oh no"))'), /oh no/],
  ['fetching from the internet', script('fetch("https" + "://example.com/")'), /Blocked by the sandbox/],
  ['fetching from the club', script('fetch(new URL("/api/kid/state", "http://127.0.0.1:8799"))'), /Blocked by the sandbox/],
  ['a picture from the internet', script('new Image().src = "https" + "://example.com/a.png"'), /Blocked by the sandbox/],
]
for (const [name, html, says] of BAD)
  test(`caught: ${name}`, async ({ page }) => {
    expect((await fake(page, html, 'test')).join('\n')).toMatch(says)
  })

test('a project cannot reach the app, the login or another window', async ({ page, context }) => {
  const asked: string[] = []
  page.on('request', (r) => asked.push(r.url()))
  await fake(page, script(`
    const tries = {
      parentPage: () => parent.document.body.innerHTML, parentStore: () => parent.localStorage.getItem('club:token'),
      cookie: () => document.cookie, store: () => localStorage.getItem('club:token') ?? (() => { throw 1 })(),
      popup: () => window.open('https://example.com').name, desktop: () => (window.__TAURI_INTERNALS__ ?? parent.__TAURI_INTERNALS__).invoke('x'),
      top: () => { top.location.href = 'https://example.com/' ; throw 1 },
    }
    const got = []
    for (const [k, f] of Object.entries(tries)) try { f(); got.push(k) } catch {}
    document.getElementById('out').textContent = 'reached: ' + got.join(' ') + '.'
    document.onclick = () => { location.href = 'https://example.com/away' }
  `), 'play')
  const frame = page.frameLocator('iframe[title="Your project"]')
  await expect(frame.locator('#out')).toHaveText('reached: .')
  await frame.locator('#out').click({ noWaitAfter: true })
  await page.waitForTimeout(1500)
  expect(page.url()).toBe('http://127.0.0.1:8799/')
  expect(context.pages()).toHaveLength(1)
  expect(asked.filter((u) => !/^(http:\/\/127\.0\.0\.1:8799|data:|blob:|about:)/.test(u) && !u.includes('example.com/away'))).toEqual([])
  await expect(page.getByRole('button', { name: 'Send' })).toBeVisible()
})

test('a loop that never ends stops by itself and leaves the app usable', async ({ page }) => {
  await fake(page, page_('<button onclick="let n = 0; while (n &lt; 1 || &quot;x&quot;) {}">Freeze</button>'), 'play')
  await page.frameLocator('iframe[title="Your project"]').getByRole('button').click({ noWaitAfter: true })
  await expect(page.getByText('Something in your project went wrong')).toBeVisible()
  await expect(page.getByLabel('Message to your teacher')).toBeEditable()
})

test('in a first-person game you walk, stop at walls, jump, turn and hit what you aim at', async ({ page }) => {
  await fake(page, FPS, 'play')
  const out = page.frameLocator('iframe[title="Your project"]').locator('#out')
  const now = async () => JSON.parse((await out.textContent()) || '{}') as { x: number; y: number; z: number; top: number; on: boolean; turn: number; shots: number; hits: number }
  await expect.poll(async () => (await now()).on).toBe(true)
  await page.frameLocator('iframe[title="Your project"]').locator('canvas').click()
  await expect.poll(async () => (await now()).shots).toBe(1)
  // The wall's near side is at -3.5.
  await page.keyboard.down('w')
  await expect.poll(async () => (await now()).z).toBeLessThan(-3)
  await page.waitForTimeout(500)
  expect((await now()).z).toBeGreaterThan(-3.3)
  await page.keyboard.up('w')
  await page.keyboard.press('Space', { delay: 100 })
  await expect.poll(async () => (await now()).top).toBeGreaterThan(1)
  await expect.poll(async () => (await now()).on).toBe(true)
  expect(Math.abs((await now()).y)).toBeLessThan(0.1)
  // Back to the middle, then round to the robot on the right, firing on the way.
  await page.keyboard.down('s')
  await expect.poll(async () => (await now()).z, { intervals: [20] }).toBeGreaterThan(-0.5)
  await page.keyboard.up('s')
  expect((await now()).hits).toBe(0)
  await expect(async () => {
    await page.keyboard.press('ArrowRight', { delay: 40 })
    await page.keyboard.press('f')
    expect((await now()).hits).toBeGreaterThan(0)
  }).toPass({ intervals: [10] })
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/fps.png` })
})

test('a first-person game looks around with a mouse, and plays by touch', async ({ page }) => {
  await fake(page, FPS, 'play')
  const frame = page.frameLocator('iframe[title="Your project"]')
  const now = async () => JSON.parse((await frame.locator('#out').textContent()) || '{}') as { z: number; top: number; turn: number; shots: number }
  await expect.poll(async () => (await now()).turn).toBe(0)
  const box = (await frame.locator('canvas').boundingBox())!
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 60, y, { steps: 6 })
  await page.mouse.up()
  await expect.poll(async () => (await now()).turn).toBeLessThan(-0.05)
  await page.keyboard.press('Escape')

  // Fingers: one on the left to walk, one on the right to look, and the buttons.
  await expect(frame.getByRole('button', { name: 'Jump' })).toHaveCount(0)
  const touch = (name: string, pointerId: number, clientX: number, clientY: number, target = 'canvas') =>
    frame.locator(target).first().evaluate((el, e) => el.dispatchEvent(new PointerEvent(e.name, { bubbles: true, cancelable: true, pointerType: 'touch', ...e })), { name, pointerId, clientX, clientY })
  const before = await now()
  await touch('pointerdown', 11, 60, 200)
  await touch('pointermove', 11, 60, 260)
  await expect.poll(async () => (await now()).z).toBeGreaterThan(before.z + 1)
  await touch('pointerup', 11, 60, 260)
  const right = Math.round(box.width) - 60
  await touch('pointerdown', 12, right, 200)
  await touch('pointermove', 12, right - 50, 200)
  await touch('pointerup', 12, right - 50, 200)
  await expect.poll(async () => (await now()).turn).toBeGreaterThan(before.turn + 0.2)
  const { shots } = await now()
  await touch('pointerdown', 13, 0, 0, 'button[aria-label="Fire"]')
  await expect.poll(async () => (await now()).shots).toBe(shots + 1)
  await touch('pointerdown', 14, 0, 0, 'button[aria-label="Jump"]')
  await expect.poll(async () => (await now()).top).toBeGreaterThan(1)
  await touch('pointerup', 14, 0, 0, 'button[aria-label="Jump"]')
})

test('walking in first person can be left to the game, with nothing extra on screen', async ({ page }) => {
  const own = FPS.replace("world, onFire() { shots++; if (player.aimedAt([robot])?.object === robot) hits++ } })", "world, jump: 0, walkAlone: false })\nlet goPressed = false\nfunction walk() { player.ahead = 1 }\nfunction stand() { player.ahead = 0 }\nfunction inputs() {\n  if (goPressed === true) {\n    walk()\n  } else {\n    stand()\n  }\n}").replace('  player.update(', "  goPressed = player.pressing('ahead'); inputs()\n  player.update(")
  expect(own).toContain('walkAlone')
  await fake(page, own, 'play', 'if (goPressed === true) {\n    walk()\n  } else {\n    stand()\n  }')
  const frame = page.frameLocator('iframe[title="Your project"]')
  const now = async () => JSON.parse((await frame.locator('#out').textContent()) || '{}') as { z: number; top: number; on: boolean }
  await expect.poll(async () => (await now()).on).toBe(true)
  await frame.locator('canvas').evaluate((el) => el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', pointerId: 9, clientX: innerWidth - 20, clientY: 100 })))
  await expect(frame.getByRole('button')).toHaveCount(0)
  await frame.locator('canvas').click()
  await page.keyboard.press('Space', { delay: 80 })
  await page.keyboard.down('w')
  await expect.poll(async () => (await now()).z).toBeLessThan(-1)
  await page.keyboard.up('w')
  expect((await now()).top).toBeLessThan(0.1)
  // The child swaps what happens on each path, and now they walk by themselves.
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Code', exact: true }).click()
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/inputs.png` })
  await page.getByLabel('Choose for this').last().selectOption({ label: 'walk' })
  await expect.poll(async () => (await now()).z).toBeLessThan(-1)
})

test('core lines become logic to change, and the project runs with the changes', async ({ page }) => {
  const idea = 'let lives = 3;\nconst SPEED = 0.5;\nlet on = true;\nfunction hit() {\n  lives -= 1;\n  if (lives <= 0 && on) {\n    lose();\n  } else {\n    carryOn();\n  }\n}'
  const html = page_(`<p id="out">🎮</p><button>Hit</button><script>\n${idea.replace('0.5;', '0.5; // how fast')}\nfunction lose() { document.getElementById("out").textContent = "lost" }\nfunction carryOn() { document.getElementById("out").textContent = "lives " + lives + " " + SPEED }\ndocument.querySelector("button").onclick = hit\n</script>`)
  await fake(page, html, 'play', idea)
  await page.getByRole('button', { name: 'Code', exact: true }).click()
  const out = page.frameLocator('iframe[title="Your project"]').locator('#out')
  const hit = () => page.frameLocator('iframe[title="Your project"]').getByRole('button').click()
  await hit()
  await expect(out).toHaveText('lives 2 0.5')
  // A number typed, one stepped below zero, a step the other way, and the paths swapped.
  const lives = page.getByLabel('Value for lives').first()
  await lives.fill('10')
  await lives.press('Enter')
  await page.getByRole('button', { name: 'Less' }).nth(1).click()
  await page.getByLabel('Choose for lives').first().selectOption({ label: 'goes up by' })
  await expect(page.locator('pre', { hasText: 'SPEED' })).toContainText('SPEED = 0.4; // how fast')
  await expect(out).toHaveText('🎮')
  await hit()
  await expect(out).toHaveText('lives 11 0.4')
  await page.getByLabel('Choose for this').last().selectOption({ label: 'lose' })
  await expect(out).toHaveText('🎮')
  await hit()
  await expect(out).toHaveText('lost')
  // Nonsense in a number box is ignored.
  await lives.fill('lots')
  await lives.press('Enter')
  await expect(lives).toHaveValue('10')
})
