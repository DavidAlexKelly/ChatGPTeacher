// Puts hand-written projects through the real app: its loop guard, its test run
// and its sandbox. Only the club server's answers are made up.
import { expect, test, type Page } from '@playwright/test'

const page_ = (body: string) => `<!doctype html>\n<html><body>${body}</body></html>`
const script = (code: string, type = '') => page_(`<p id="out">hello</p><script${type && ` type="${type}"`}>${code}</script>`)

async function fake(page: Page, html: string, mode: 'test' | 'play') {
  let report: (errors: string[]) => void
  const errors = new Promise<string[]>((r) => (report = r))
  const checking = mode === 'test'
  const course = {
    id: 1, title: 'T', idea: 'i', current: 1, finished: false, version: checking ? null : 7, thinking: false, turns: [],
    steps: [{ id: 1, piece: 'p', concept: 'c', why: 'w', state: 'learning' }],
    making: checking ? { id: 7, step: 1, kind: 'reward', status: 'checking', tries: 0 } : null,
    to_check: checking ? [{ id: 7, tries: 0 }] : [],
    saves: checking ? [] : [{ id: 7, step: 1, kind: 'reward', summary: 's', idea: '', created: 0 }],
  }
  const json = (v: unknown) => ({ contentType: 'application/json', body: JSON.stringify(v) })
  await page.route('**/api/kid/state', (r) => r.fulfill(json({ kid: { nickname: 'R', paused: false }, course, projects: [{ id: 1, title: 'T', finished: false }] })))
  await page.route('**/api/events', (r) => r.fulfill({ contentType: 'text/event-stream', body: '' }))
  await page.route('**/api/kid/draft/*', (r) => r.fulfill(json({ code: '', length: 0 })))
  await page.route('**/api/kid/build/7', (r) => r.fulfill(json({ html })))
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

const GOOD: [string, string][] = [
  ['a plain page', script('document.getElementById("out").textContent = "hi"')],
  ['a loop that ends', script('let t = 0; for (let i = 0; i < 2e6; i++) t += i; while (t > 0) t = 0; do t++; while (t < 5); for (const x of [1,2]) t += x; for (const k in {a:1}) t += k.length')],
  ['a loop that waits for ever', script('(async () => { while (true) await new Promise((r) => setTimeout(r, 5)) })()')],
  ['a loop that waits for frames', script('(async () => { for (;;) await new Promise(requestAnimationFrame) })()', 'module')],
  ['storage and a form', page_('<form><input><button>Go</button></form><script>localStorage.best = 3; localStorage.setItem("a", 1); if (localStorage.getItem("best") !== "3" || localStorage.length !== 2) throw new Error("storage"); document.querySelector("form").onsubmit = (e) => { e.preventDefault(); localStorage.clear() }</script>')],
  ['a real form left alone', page_('<form action="/somewhere"><button>Go</button></form>')],
  ['3D', page_('<canvas id="c"></canvas><script type="module">import * as THREE from "three"; import { OrbitControls } from "three/addons/controls/OrbitControls.js"; const r = new THREE.WebGLRenderer({ canvas: document.getElementById("c") }); const s = new THREE.Scene(); const cam = new THREE.PerspectiveCamera(); new OrbitControls(cam, r.domElement); s.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshNormalMaterial())); r.setAnimationLoop(() => r.render(s, cam))</script>')],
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
