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
const button = (t) => [...document.querySelectorAll('button')].find((b) => b.textContent.replace(/^[^\p{L}\p{N}]+/u, '').startsWith(t) && !b.disabled && b.offsetParent)
const field = (t) => [...document.querySelectorAll('input,textarea')].find((e) => (e.getAttribute('aria-label') ?? (e.closest('label') ?? document.querySelector(`label[for="${e.id}"]`))?.textContent ?? '').trim().startsWith(t))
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
  await click('Teach me while we build')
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

  // The other way: ready-made things, the blocks, and the game beside them.
  const pick = document.querySelector('select[aria-label="Project"]')
  pick.value = 'new'
  pick.dispatchEvent(new Event('change', { bubbles: true }))
  await click('Make it my way')
  await fill('How old are you?', '11')
  document.querySelector('input[value=none]').click()
  await click('Kart game')
  await until('the kart', () => document.querySelector('iframe[title="Your game"]') && !document.body.innerText.includes('Opening your game…'))
  // Drag out "while W is held", and put something for it to do inside.
  const at = (e, type, x, y) => e.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }))
  const placed = (text) => [...document.querySelectorAll('.blocklyBlockCanvas .blocklyDraggable')].find((b) => !b.closest('.blocklyFlyout') && b.textContent.includes(text))
  const bring = async (drawer, text, spot) => {
    const tab = [...document.querySelectorAll('.blocklyToolboxCategory')].find((c) => c.textContent === drawer)
    const edge = tab.getBoundingClientRect()
    for (const type of ['pointerdown', 'pointerup']) at(tab, type, edge.x + 9, edge.y + 9)
    tab.click()
    const block = await until(`the block "${text}"`, () => [...document.querySelectorAll('.blocklyFlyout .blocklyDraggable')].find((b) => b.textContent.includes(text) && b.getBoundingClientRect().width > 40))
    const from = block.getBoundingClientRect()
    const to = spot()
    at(block.querySelector('.blocklyPath'), 'pointerdown', from.x + 9, from.y + 14)
    for (let i = 1; i <= 10; i++) { at(document, 'pointermove', from.x + 9 + (to.x - from.x) * i / 10, from.y + 14 + (to.y - from.y) * i / 10); await sleep(30) }
    at(document, 'pointerup', to.x + 9, to.y + 14)
    await until(`"${text}" on the board`, () => placed(text))
    await tell('step', { text: `(block) ${text}` })
  }
  await bring('When', 'while', () => { const b = document.querySelector('.injectionDiv').getBoundingClientRect(); return { x: b.x + b.width * 0.5, y: b.y + 80 } })
  await bring('Actions', 'forward', () => { const b = placed('while').getBoundingClientRect(); return { x: b.x + 15, y: b.y + 58 } })
  if (!placed('while').textContent.includes('forward')) throw new Error("the blocks didn't join")
  // Ask for something more, and get blocks for it.
  await fill('What do you want to happen', 'an explosion that hurts')
  await click('Get the blocks')
  await see('How will your game know when to use them?')
  await click('Play')
  await until('it to play', () => button('Stop'))
  await sleep(600)
  await click('Stop')
  await until('it to stop', () => button('Play'))
  if (document.body.innerText.includes('went wrong')) throw new Error('the kart game broke')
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
  // What goes wrong inside a game, in words.
  addEventListener('message', (e) => { if (['trouble', 'error', 'problem'].includes(e.data?.type) || e.data?.club === 'error') tell('step', { text: `(the game said ${JSON.stringify(e.data).slice(0, 600)})` }) })
  addEventListener('load', () => drive().then(() => tell('passed'), async (e) => tell('failed', { text: e.message, screen: document.body.innerText.slice(0, 1500) })))
}
