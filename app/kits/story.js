// Talking, choosing and quests: conversations that branch and remember.
import { BUTTON, clamp, configure, el, extend, layer, num } from 'kits/core'
const SPEC = {
  settings: { start: 'start', speed: 45, vars: {}, /** name: { title, steps: [{ text, need: 'key', count }], pays }. */ quests: {}, theme: { back: '#101820ee', color: '#fff', accent: '#ffc53d' }, show: true },
  presets: { talk: {}, book: { speed: 0, theme: { back: '#fff8e7', color: '#3b2f2f', accent: '#e76f51' } }, comic: { theme: { back: '#fff', color: '#111', accent: '#ffd166' } }, silent: { show: false } },
  hooks: ['onNode', 'onChoice', 'onEnd', 'onQuest', 'onQuestStep', 'onQuestDone'],
}
/**
 * nodes: name: { who, face, text, choices: [{ text, to, if, do }], to, do }. text is words, a list of
 * them, or a function of the variables. {name} in text is filled in. `if` and `do` get the variables.
 */
export function story(nodes, options) {
  const me = configure('story', SPEC, options)
  const v = me.vars, line = (t) => String(typeof t === 'function' ? t(v) : t ?? '').replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''))
  let box = null, full = '', shown = 0, parts = [], timer = 0
  const close = () => { cancelAnimationFrame(timer); box?.remove(); box = null }
  const ready = () => (me.node?.choices ?? []).filter((c) => !c.if || c.if(v))
  function draw() {
    if (!me.show) return
    if (!box) { box = layer(14); me.panel = el('div', { role: 'dialog', style: `position:absolute;left:50%;bottom:16px;transform:translateX(-50%);width:min(680px,calc(100vw - 24px));box-sizing:border-box;padding:16px 18px;border-radius:18px;background:${me.theme.back};color:${me.theme.color};pointer-events:auto;font-weight:500;box-shadow:0 6px 24px #0006`, to: box }) }
    me.panel.textContent = ''; const n = me.node; if (n.who || n.face) el('div', { text: `${n.face ? `${n.face} ` : ''}${line(n.who)}`, style: `font-weight:800;color:${me.theme.accent};margin-bottom:6px`, to: me.panel })
    const words = el('div', { style: 'min-height:2.6em;white-space:pre-line;line-height:1.35', to: me.panel }), more = el('div', { style: 'display:flex;flex-wrap:wrap;gap:8px;margin-top:12px', to: me.panel }); shown = num(me.speed) > 0 ? 0 : full.length; let before = performance.now(), done = false
    const finish = () => { if (done) return; done = true; more.textContent = ''; if (parts.length) { button('Next', () => page()) } else if (ready().length) ready().forEach((c, i) => button(line(c.text), () => me.choose(i))); else button(n.to ? 'Next' : 'OK', () => me.next()) }
    const button = (t, f) => el('button', { type: 'button', text: t, style: `${BUTTON};background:${me.theme.accent};text-align:left`, to: more, on: { click: f } })
    const type = (now) => { shown += (now - before) / 1000 * num(me.speed); before = now; words.textContent = full.slice(0, Math.floor(shown)); if (shown >= full.length) return finish(); timer = requestAnimationFrame(type) }
    me.panel.onclick = (e) => { if (e.target.tagName !== 'BUTTON') shown = full.length }; cancelAnimationFrame(timer); if (shown >= full.length) { words.textContent = full; finish() } else timer = requestAnimationFrame(type)
  }
  const page = () => { full = line(parts.shift()); me.text = full; draw() }
  extend(me, {
    node: null, name: '', text: '', open: false, been: new Set(),
    /** Starts, or jumps to any part. */
    go(name = me.start) { const n = nodes[name]; if (!n) throw new Error(`The story has no part "${name}". It has: ${Object.keys(nodes).join(', ')}`); me.node = n; me.name = name; me.open = true; n.do?.(v, me); if (me.node !== n) return; me.been.add(name); parts = [typeof n.text === 'function' ? n.text(v) : n.text ?? ''].flat(); me.onNode?.(name, n); page() },
    /** What can be said now, for your own buttons. */
    get choices() { return ready().map((c) => line(c.text)) },
    choose(i) { const c = ready()[i]; if (!c) return false; c.do?.(v, me); me.onChoice?.(c, i); if (c.to) me.go(c.to); else me.end(); return true },
    /** On to the next page, or part. */
    next() { if (parts.length) return page(); if (me.node?.to) me.go(me.node.to); else me.end() }, end() { if (!me.open) return; me.open = false; close(); me.onEnd?.(me.name) },
    // ---- quests ----
    active: {}, done: new Set(),
    begin(q) { const k = me.quests[q]; if (!k) throw new Error(`There's no quest "${q}". There are: ${Object.keys(me.quests).join(', ')}`); if (me.active[q] || me.done.has(q)) return false; me.active[q] = { step: 0, count: 0 }; me.onQuest?.(q, k); return true },
    /** Something happened: tell('key'), tell('slime', 2). Every quest that needs it moves on. */
    tell(what, count = 1) { for (const [q, a] of Object.entries(me.active)) { const s = me.quests[q].steps[a.step]; if (s?.need !== what) continue; a.count += num(count, 1); if (a.count >= num(s.count, 1)) { a.count = 0; a.step++; me.onQuestStep?.(q, a.step); if (a.step >= me.quests[q].steps.length) { delete me.active[q]; me.done.add(q); me.onQuestDone?.(q, me.quests[q]) } } } },
    /** For a list on screen. */
    get log() { return Object.entries(me.active).map(([q, a]) => { const s = me.quests[q].steps[a.step]; return { quest: q, title: me.quests[q].title ?? q, text: s.text, count: a.count, of: clamp(num(s.count, 1), 1, 1e6) } }) }, dispose: close,
  })
  return me
}
story.spec = SPEC
