// Drives the built Linux app through all eight stages.
// Run from app/: xvfb-run -a node e2e/desktop.mjs   (needs WebKitWebDriver)
import { spawn } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const APP = resolve('src-tauri/target/release/learning-club')
const SERVER = 'http://127.0.0.1:8787'
const DRIVER = 'http://127.0.0.1:4455'
mkdirSync('test-results', { recursive: true })
for (const x of ['', '-wal', '-shm']) rmSync(`test-results/desktop.db${x}`, { force: true })
const home = resolve('test-results/desktop-home')
rmSync(home, { recursive: true, force: true })
mkdirSync(home, { recursive: true })

const env = { ...process.env, HOME: home, XDG_DATA_HOME: `${home}/data`, XDG_CACHE_HOME: `${home}/cache`, XDG_CONFIG_HOME: `${home}/config`, TAURI_AUTOMATION: "true", TAURI_WEBVIEW_AUTOMATION: "true" }
const children = [
  spawn('../target/debug/club-server', ['--demo', '--db', 'test-results/desktop.db', '--web-dir', 'none'], { stdio: 'ignore' }),
  spawn('WebKitWebDriver', ['--port=4455'], { stdio: 'ignore', env }),
]
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function until(what, f, ms = 10_000) {
  const end = Date.now() + ms
  for (;;) {
    const v = await f().catch(() => false)
    if (v) return v
    if (Date.now() > end) throw new Error(`Timed out: ${what}`)
    await sleep(60)
  }
}

let token = ''
async function mentor(path, body) {
  const r = await fetch(`${SERVER}/api${path}`, {
    method: body ? 'POST' : 'GET', body: body && JSON.stringify(body),
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
  })
  if (!r.ok) throw new Error(`${path}: ${await r.text()}`)
  return r.json()
}

let session = ''
async function wd(method, path, body) {
  const r = await fetch(`${DRIVER}/session${session && `/${session}`}${path}`, { method, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15_000) })
  const { value } = await r.json()
  if (value?.error) throw new Error(`${value.error}: ${value.message}`)
  return value
}
const js = (script, ...args) => wd('POST', '/execute/sync', { script, args })
const HELP = `
  const button = (t) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === t && !b.disabled);
  const field = (t) => [...document.querySelectorAll('input,textarea')].find((e) =>
    (e.getAttribute('aria-label') ?? e.closest('label')?.textContent ?? '').trim().startsWith(t));
`
const click = (t) => until(`button "${t}"`, () => js(`${HELP} const b = button(arguments[0]); b?.click(); return !!b`, t))
const see = (t) => until(`text "${t}"`, () => js('return document.body.innerText.includes(arguments[0])', t))
const SET = `const e = arguments.length > 2 ? document.querySelectorAll('form textarea')[arguments[2]] : field(arguments[0]);
  if (!e) return false; e.value = arguments[1]; e.dispatchEvent(new Event('input', { bubbles: true })); return true`
const fill = (label, text, ...n) => until(`field "${label}"`, () => js(`${HELP} ${SET}`, label, text, ...n))
const shot = async (n) => writeFileSync(`test-results/${n}.png`, Buffer.from(await wd('GET', '/screenshot'), 'base64'))
async function say(box, text) {
  const count = () => js("return document.querySelectorAll('.bubble.coach:not(.thinking)').length")
  const n = await count()
  await fill(box, text)
  await click('Send')
  await until('a reply', async () => (await count()) > n)
}
async function go(stage) {
  await click(`Go to ${stage}`)
  await until(stage, () => js("return document.querySelector('[aria-current=step]').textContent.includes(arguments[0])", stage))
}

const NOTES = [
  'Great whites can smell tiny amounts of blood in water', 'Shark teeth fall out and grow back all their life',
  'Some sharks lay eggs while others have live babies', 'Hammerhead eyes sit far apart so they see wide',
  'Whale sharks eat plankton even though they are huge',
]

try {
  await until('server', () => fetch(`${SERVER}/api/status`))
  await until('driver', () => fetch(`${DRIVER}/status`))
  token = (await mentor('/login/mentor', { name: 'mentor', password: 'demo-mentor' })).token
  const kids = (await mentor('/mentor/kids')).kids
  const robin = `/mentor/kids/${kids.find((k) => k.kid.nickname === 'Robin').kid.id}`

  const open = async () => {
    session = ''
    const s = await wd('POST', '', { capabilities: { alwaysMatch: { 'webkitgtk:browserOptions': { binary: APP } } } })
    session = s.sessionId
  }
  await open()
  await see('Demo mode') // Proves the window can reach the server.
  await fill('Nickname', 'Robin')
  await fill('Code from', 'ROBN-2345')
  await click("Let's go")
  await click('Start my first project')

  await fill('My question', 'How do sharks find their food in the dark?')
  // Close the app with unsent writing, and open it again.
  await wd('DELETE', '')
  await open()
  await until('the draft after a restart', () => js(`${HELP} return field('My question')?.value.startsWith('How do sharks')`))
  await click('Send to my mentor')
  await see('Your mentor is looking')
  await mentor(`${robin}/decide`, { what: 'question', ok: true })
  await go('Predict')
  for (const [label, list] of [
    ['Things I think I know', ['sharks have many teeth', 'they live in oceans', 'some are really big']],
    ["What I think I'll find out", ['they smell blood far away', 'maybe their eyes glow']],
  ])
    for (const t of list) {
      await fill(label, t)
      await click('Add')
      await see(t)
    }
  await go('Plan')
  await fill('Where will you look?', 'Library book\nAquarium guide')
  await fill('What will you do', 'Read both and take notes')
  await click('Save plan')
  await see('First version saved')
  await fill('What will you do', 'Read both, take notes, then compare what they say')
  await click('Save better plan')
  await click('Send to my mentor')
  await see('Your mentor is looking')
  await mentor(`${robin}/decide`, { what: 'plan', ok: true })
  await go('Investigate')
  await say('Message to the coach', 'Where should I start?')
  for (const t of NOTES) {
    await fill('New note', t)
    await click('Add note')
    await until('the note', () => js("return [...document.querySelectorAll('li .said')].some((p) => p.textContent === arguments[0])", t))
  }
  await js("const s = [...document.querySelectorAll('select')].at(-1); s.selectedIndex = 1; s.dispatchEvent(new Event('change', { bubbles: true }))")
  await fill('What did it claim?', 'Testing yourself beats rereading')
  await fill('Where did you check?', 'A science site')
  await js("document.querySelector('input[value=true]').click()")
  await click('Save check')
  await shot('desktop-investigate')
  await go('Recall')
  await click('Hide my notes and start')
  await see('Your notes are hidden')
  for (const [i, t] of NOTES.entries()) await fill('', t, i)
  await click('Hand it in')
  await see('You got 100%')
  await go('Teach')
  await say('Explain it to Pip', 'Sharks find food in the dark because they can smell tiny bits of blood and feel little electric signals that every animal makes when its muscles move, so even a fish hiding under the sand gets found by a hungry shark at night in deep water')
  for (const t of ['Electric signals are tiny sparks made by muscles', 'It happens because every living muscle uses electricity', 'For example a flatfish under sand still gets found'])
    await say('Explain it to Pip', t)
  await go('Prove')
  await mentor(`${robin}/score`, { accuracy: 3, depth: 3, answering: 3, knows_limits: 4, comment: 'Great talk' })
  await see('Great talk')
  await go('Reflect')
  await fill('What helped you', 'Teaching Pip helped me the most')
  await fill('What was hard?', 'Explaining why things happen was hard')
  await fill('One thing', 'I will quiz myself on the second day')
  await click('Save')
  await click('Finish my project')
  await see('You finished it!')
  await shot('desktop-finished')

  // The mentor's export goes through the app itself, not the web page.
  await click('Log out')
  await click("I'm a mentor")
  await fill('Name', 'mentor')
  await fill('Password', 'demo-mentor')
  await click("Let's go")
  await until('Robin in the list', () => js("const b = [...document.querySelectorAll('button.kid')].find((b) => b.textContent.includes('Robin')); b?.click(); return !!b"))
  await click('Export')
  await see('Saved to')
  console.log('PASS: the desktop app completed all eight stages')
} catch (e) {
  console.error('FAIL:', e.message)
  if (session) {
    await shot('desktop-failed').catch(() => {})
    console.error(await js('return document.body.innerText.slice(0, 1200)').catch(() => ''))
  }
  process.exitCode = 1
} finally {
  if (session) await wd('DELETE', '').catch(() => {})
  children.forEach((c) => c.kill())
}
