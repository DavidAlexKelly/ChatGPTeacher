// Playing in time: notes that come down lanes, and how close each tap was.
import { clamp, configure, extend, num } from 'kits/core'
const SPEC = {
  settings: { tempo: 110, lanes: 4, /** Lines of text, one for each half beat: '1.1.' has notes in lanes 0 and 2. Or a list of { beat, lane, hold }. */ song: null, bars: 16, density: 0.5, lead: 2, perfect: 0.06, good: 0.14, points: { perfect: 100, good: 50 }, health: 0, loop: false, delay: 0 },
  presets: { easy: { tempo: 90, lanes: 3, density: 0.35, perfect: 0.1, good: 0.2 }, normal: {}, hard: { tempo: 150, density: 0.8, perfect: 0.045, good: 0.1 }, drums: { lanes: 2, tempo: 120 }, dance: { lanes: 4, tempo: 125 }, oneButton: { lanes: 1, density: 0.6 } },
  hooks: ['onBeat', 'onHit', 'onMiss', 'onEmpty', 'onEnd', 'onFail'],
}
export function rhythm(options) {
  const me = configure('rhythm', SPEC, options)
  const L = clamp(Math.round(num(me.lanes, 4)), 1, 12), beat = 60 / num(me.tempo, 110, 20, 400); let last = -99
  const make = () => { const s = me.song; if (Array.isArray(s) && typeof s[0] === 'object') return s.map((n) => ({ ...n })); if (s) return (Array.isArray(s) ? s : s.trim().split('\n')).flatMap((l, i) => [...l.trim()].map((c, lane) => ({ c, lane, beat: i / 2 })).filter((n) => /[1-9xo]/i.test(n.c)).map(({ lane, beat: b }) => ({ lane, beat: b }))); const o = []; for (let b = 0; b < num(me.bars, 16, 1, 400) * 4; b += 0.5) if (Math.random() < num(me.density) * (b % 1 ? 0.45 : 1)) o.push({ beat: b, lane: Math.floor(Math.random() * L) }); return o }
  extend(me, {
    L, time: -num(me.lead, 2), score: 0, combo: 0, best: 0, hits: { perfect: 0, good: 0, miss: 0 }, over: false, energy: num(me.health), notes: [],
    restart() { me.notes = make().map((n) => ({ ...n, lane: clamp(Math.round(num(n.lane)), 0, L - 1), at: num(n.beat) * beat, state: '' })).sort((a, b) => a.at - b.at); extend(me, { time: -num(me.lead, 2), score: 0, combo: 0, best: 0, hits: { perfect: 0, good: 0, miss: 0 }, over: false, energy: num(me.health) }); last = -99 },
    get beat() { return me.time / beat }, /** 1 on the beat, down to 0 before the next. Make things bounce with it. */ get pulse() { const p = me.beat - Math.floor(me.beat); return (1 - p) ** 2 },
    /** Notes to draw: `far` is 1 when it appears and 0 when it should be hit. */ get coming() { const lead = num(me.lead, 2, 0.1); return me.notes.filter((n) => !n.state && n.at - me.time < lead && n.at - me.time > -num(me.good)).map((n) => ({ ...n, far: (n.at - me.time) / lead, note: n })) },
    /** Gives 'perfect', 'good', or null when there was nothing to hit. */
    tap(lane = 0) { if (me.over) return null; const t = me.time - num(me.delay), n = me.notes.filter((q) => !q.state && q.lane === lane && Math.abs(q.at - t) <= num(me.good, 0.14)).sort((a, b) => Math.abs(a.at - t) - Math.abs(b.at - t))[0]; if (!n) { me.onEmpty?.(lane); return null } const how = Math.abs(n.at - t) <= num(me.perfect, 0.06) ? 'perfect' : 'good'; n.state = how; me.hits[how]++; me.combo++; me.best = Math.max(me.best, me.combo); me.score += Math.round(num(me.points[how]) * (1 + Math.min(3, Math.floor(me.combo / 10)) * 0.5)); if (me.health) me.energy = Math.min(num(me.health), me.energy + 0.5); me.onHit?.(how, n, me.combo); return how },
    /** Give it the sound's own clock with `now` to stay exactly in time. */
    update(dt, now) { if (me.over) return; me.time = now === undefined ? me.time + clamp(num(dt), 0, 0.1) : num(now); const b = Math.floor(me.beat); if (b !== last && b >= 0) { last = b; me.onBeat?.(b, b % 4) } for (const n of me.notes) if (!n.state && me.time - num(me.delay) - n.at > num(me.good, 0.14)) { n.state = 'miss'; me.hits.miss++; me.combo = 0; me.onMiss?.(n); if (me.health && --me.energy <= 0) { me.over = true; me.onFail?.(); return } } if (me.time > (me.notes.at(-1)?.at ?? 0) + 1.5) { if (me.loop) { const { score, best, hits } = me; me.restart(); extend(me, { score, best, hits }) } else { me.over = true; me.onEnd?.(me.score) } } },
    /** 0 to 1 for how well it's gone. */ get part() { const n = me.hits.perfect + me.hits.good + me.hits.miss; return n ? (me.hits.perfect + me.hits.good * 0.5) / n : 0 }, get stars() { return me.part > 0.95 ? 5 : me.part > 0.85 ? 4 : me.part > 0.7 ? 3 : me.part > 0.5 ? 2 : 1 },
  })
  me.restart()
  return me
}
rhythm.spec = SPEC
