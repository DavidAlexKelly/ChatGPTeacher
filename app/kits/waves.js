// Sending things in: waves that get harder, endless streams, and bosses with phases.
import { clamp, configure, extend, num } from 'kits/core'
const SPEC = {
  settings: { /** Each wave: { slime: 5, bat: 2 }, or { enemies, gap, wait, boss }. Leave it empty to have them made. */ list: null, kinds: ['enemy'], first: 4, more: 1.35, gap: 0.8, quicker: 0.97, wait: 3, most: 40, count: Infinity, bossEvery: 0, boss: 'boss', endless: false, style: 'waves', auto: true, stronger: 1.1 },
  presets: { waves: {}, stream: { style: 'stream', gap: 1.6, quicker: 0.985, most: 25 }, gentle: { first: 2, more: 1.2, wait: 5 }, horde: { first: 12, more: 1.5, gap: 0.25 }, arcade: { bossEvery: 5 } },
  hooks: ['onSpawn', 'onWave', 'onClear', 'onWin'],
}
/** `onSpawn(kind, { wave, strength })` puts one in the game. Tell it with `gone()` when one is beaten, or give `alive`. */
export function waves(options) {
  const me = configure('waves', SPEC, options)
  let queue = [], sent = 0, t = 0, mode = 'wait'
  const plan = (n) => { const w = me.list?.[n - 1]; if (w) { const e = w.enemies ?? Object.fromEntries(Object.entries(w).filter(([k]) => !['gap', 'wait', 'boss'].includes(k))); return Object.entries(e).flatMap(([k, c]) => Array(clamp(Math.round(num(c)), 0, 500)).fill(k)).sort(() => Math.random() - 0.5).concat(w.boss ? [w.boss] : []) } if (me.list && !me.endless) return null; const c = clamp(Math.round(num(me.first, 4) * num(me.more, 1.35) ** (n - 1)), 1, 500), known = me.kinds.slice(0, 1 + Math.floor((n - 1) / 2)); return Array.from({ length: c }, () => known[Math.floor(Math.random() * known.length)]).concat(me.bossEvery > 0 && n % Math.round(me.bossEvery) === 0 ? [me.boss] : []) }
  extend(me, {
    wave: 0, alive: 0, done: false, get left() { return queue.length + me.alive }, get waiting() { return mode === 'wait' ? Math.max(0, t) : 0 }, get strength() { return num(me.stronger, 1) ** Math.max(0, me.wave - 1) },
    gone(n = 1) { me.alive = Math.max(0, me.alive - n) },
    next() { const n = me.wave + 1, q = n > num(me.count, Infinity, 0, Infinity) && me.count !== Infinity ? null : plan(n); if (!q) { me.done = true; me.onWin?.(); return } me.wave = n; queue = q; mode = 'send'; t = 0; me.onWave?.(n, q.length) },
    reset() { me.wave = 0; me.alive = 0; me.done = false; queue = []; sent = 0; mode = 'wait'; t = num(me.wait) },
    update(dt, alive) {
      if (me.done) return; if (alive !== undefined) me.alive = num(alive); t -= clamp(num(dt), 0, 0.1)
      if (me.style === 'stream') { if (t <= 0 && me.alive < num(me.most, 40)) { me.wave = Math.max(1, me.wave); send(me.kinds[Math.floor(Math.random() * me.kinds.length)]); t = Math.max(0.1, num(me.gap, 0.8, 0.02) * num(me.quicker, 1) ** sent++) } return }
      if (mode === 'wait') { if (t <= 0 && (me.auto || !me.wave)) me.next(); return }
      if (queue.length) { if (t <= 0 && me.alive < num(me.most, 40, 1)) { send(queue.shift()); t = num(me.list?.[me.wave - 1]?.gap ?? num(me.gap) * num(me.quicker, 1) ** (me.wave - 1), 0.8, 0.02) } } else if (me.alive <= 0) { mode = 'wait'; t = num(me.list?.[me.wave - 1]?.wait ?? me.wait, 3); me.onClear?.(me.wave) }
    },
  })
  const send = (kind) => { me.alive++; me.onSpawn?.(kind, { wave: me.wave, strength: me.strength }) }
  t = me.style === 'stream' ? 0.5 : num(me.wait) * 0.5
  return me
}
waves.spec = SPEC
/**
 * A boss that changes as it's worn down. phases: [{ from: 1, moves: [...], every: 2 }, { from: 0.5, … }].
 * `from` is how much health it has left when the phase begins. Each move is a function, or [seconds of warning, function].
 */
export function boss(phases, { health, onPhase, onWarn } = {}) {
  const me = { phase: -1, t: 1, i: 0, warning: 0, next: null, update(dt) {
    if (health?.dead) return
    const part = health?.part ?? 1; let p = 0; phases.forEach((q, i) => { if (part <= num(q.from, 1)) p = i }); if (p !== me.phase) { me.phase = p; me.i = 0; me.t = 1; me.next = null; onPhase?.(p) }
    me.t -= clamp(num(dt), 0, 0.1); if (me.t > 0) return; const q = phases[me.phase]
    if (me.next) { const f = me.next; me.next = null; me.warning = 0; me.t = num(q.every, 2, 0.1); f() } else { const m = q.moves[q.random ? Math.floor(Math.random() * q.moves.length) : me.i++ % q.moves.length]; if (Array.isArray(m)) { me.next = m[1]; me.t = me.warning = num(m[0]); onWarn?.(m[0]) } else { me.t = num(q.every, 2, 0.1); m() } } } }
  return me
}
