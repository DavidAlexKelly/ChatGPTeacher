// Runs inside the app's own window for the desktop test: presses the buttons a
// child would, and reports what happened to e2e/desktop.mjs.
/* global SERVER, REPORT, WHO */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const tell = (type, more = {}) => fetch(REPORT, { method: 'POST', body: JSON.stringify({ type, ...more }) }).catch(() => {})
async function until(what, f, ms = 40_000) {
  const end = Date.now() + ms
  for (;;) {
    const v = await f()
    if (v) return v
    if (Date.now() > end) throw new Error(`Timed out: ${what}`)
    await sleep(80)
  }
}
const button = (t) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(t) && !b.disabled && b.offsetParent)
const field = (t) => [...document.querySelectorAll('input,textarea')].find((e) => (e.getAttribute('aria-label') ?? e.closest('label')?.textContent ?? '').trim().startsWith(t))
const click = async (t) => { (await until(`button "${t}"`, () => button(t))).click(); await tell('step', { text: t }) }
const see = (t) => until(`text "${t}"`, () => document.body.innerText.includes(t))
const fill = async (label, text) => {
  const e = await until(`field "${label}"`, () => field(label))
  e.value = text
  e.dispatchEvent(new Event('input', { bubbles: true }))
}
async function logIn(name, code) {
  await fill('Nickname', name)
  await fill('Code from', code)
  await click("Let's go")
}

async function drive() {
  // First a hostile project, saved earlier as Sky's. It sends us what it could reach.
  let got = 'no answer'
  let last = false
  addEventListener('message', (e) => { if (e.data?.probe) ({ probe: got, last } = e.data) })
  await see('Demo mode')
  await logIn('Sky', 'SKYE-2345')
  await click('Show my project')
  await until('the hostile project', () => last, 75_000).catch(() => {})
  await tell('probe', { got })
  await click('Log out')

  // Then a whole piece, from the form to playing it.
  await logIn('Robin', 'ROBN-2345')
  await fill('My idea', 'A game with a knight and a wizard')
  await fill('How old are you?', '11')
  document.querySelector('input[value=none]').click()
  await click("Let's make it")
  await click('It checks')
  await click('else')
  await click('Ice blasts')
  await click('Try it out')
  await until('the game', () => document.querySelector('iframe[title="Your project"]') && !document.body.innerText.includes('Starting…'))
  await see("It's ready!")
  await sleep(500)
  await tell('ready-for-picture')
  await sleep(1500)
  await click('Log out')

  // A mentor's export is saved by the app itself.
  await click("I'm a mentor")
  await fill('Name', 'mentor')
  await fill('Password', 'demo-mentor')
  await click("Let's go")
  await click('Robin')
  await click('Export')
  await see('Saved to')
}

if (window === top) {
  localStorage.clear()
  localStorage.setItem('club:server', SERVER)
  addEventListener('error', (e) => tell('error', { text: e.message }))
  addEventListener('load', () => drive().then(() => tell('passed'), async (e) => tell('failed', { text: e.message, screen: document.body.innerText.slice(0, 1500) })))
}
