// Making music: a grid of steps, drums and tunes, and a keyboard to play.
import { clamp, configure, extend, num } from 'kits/core'
import { audio, pitch } from 'kits/audio'
const DRUMS = { kick: [[150, 40, 0.18, 'sine', 2]], snare: [[900, 400, 0.12, 'noise', 0.9]], hat: [[3500, 3000, 0.04, 'noise', 0.5]], clap: [[1400, 900, 0.09, 'noise', 0.9]], tom: [[220, 90, 0.2, 'sine', 1.5]], bell: [[1200, 1190, 0.3, 'triangle', 0.7]] }
export const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], happy: [0, 2, 4, 7, 9], blues: [0, 3, 5, 6, 7, 10], all: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] }
const SPEC = {
  settings: { steps: 16, tempo: 120, /** Rows: a drum's name, a note such as 'C4', or { name, note, shape }. */ rows: null, scale: 'happy', key: 'C4', notes: 8, shape: 'triangle', swing: 0, volume: 0.6, loop: true },
  presets: { tune: {}, drums: { rows: ['kick', 'snare', 'hat', 'clap'] }, band: { rows: ['C5', 'A4', 'G4', 'E4', 'D4', 'C4', 'hat', 'snare', 'kick'] }, spooky: { scale: 'minor', shape: 'sine', tempo: 80 }, robot: { scale: 'blues', shape: 'square' }, piano: { scale: 'major', notes: 15 } },
  hooks: ['onStep', 'onNote', 'onEnd'],
}
export function musicMaker(options) {
  const me = configure('music-maker', SPEC, options)
  const sound = audio({ volume: num(me.volume, 0.6, 0, 1), sounds: DRUMS }), sc = SCALES[me.scale]; if (!sc) throw new Error(`There's no scale "${me.scale}". There are: ${Object.keys(SCALES).join(', ')}`)
  const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], base = pitch(me.key) || 261.6, name = (hz) => { const n = Math.round(12 * Math.log2(hz / 440) + 69); return NAMES[n % 12] + (Math.floor(n / 12) - 1) }
  const rows = (me.rows ?? Array.from({ length: clamp(Math.round(num(me.notes, 8)), 1, 40) }, (_, i) => name(base * 2 ** ((sc[i % sc.length] + 12 * Math.floor(i / sc.length)) / 12))).reverse()).map((r) => (typeof r === 'string' ? (DRUMS[r] ? { name: r, drum: r } : { name: r, note: r }) : r))
  const S = clamp(Math.round(num(me.steps, 16)), 1, 128); let next = 0, timer = null
  extend(me, {
    rows, S, sound, cells: rows.map(() => Array(S).fill(false)), at: -1, playing: false,
    toggle(row, step, on) { if (me.cells[row]?.[step] === undefined) return false; me.cells[row][step] = on ?? !me.cells[row][step]; if (me.cells[row][step] && !me.playing) me.play1(row); return me.cells[row][step] },
    /** Sounds one row now, like a key on a piano. */ play1(row, seconds = 0.35) { const r = rows[row]; if (!r) return; if (r.drum) sound.play(r.drum); else sound.tone(r.note, seconds, r.shape ?? me.shape); me.onNote?.(row, r) },
    start() { if (me.playing) return; me.playing = true; me.at = -1; next = performance.now(); const tick = () => { if (!me.playing) return; const now = performance.now(); if (now >= next) { me.step(); const beat = 15000 / num(me.tempo, 120, 20, 400), s = num(me.swing, 0, 0, 0.7); next = Math.max(now - 100, next) + beat * (me.at % 2 ? 1 - s : 1 + s) } timer = setTimeout(tick, Math.max(1, Math.min(20, next - performance.now()))) }; tick() },
    step() { me.at++; if (me.at >= S) { if (!me.loop) { me.stop(); me.onEnd?.(); return } me.at = 0 } me.cells.forEach((r, i) => { if (r[me.at]) me.play1(i) }); me.onStep?.(me.at) }, stop() { me.playing = false; clearTimeout(timer); me.at = -1 }, clear() { me.cells = rows.map(() => Array(S).fill(false)) },
    /** Fills it with something that sounds all right. */ surprise(full = 0.18) { me.cells = rows.map((r) => Array.from({ length: S }, (_, s) => (r.drum === 'kick' ? s % 4 === 0 : r.drum === 'snare' ? s % 8 === 4 : r.drum === 'hat' ? s % 2 === 0 : Math.random() < full * (s % 2 ? 0.5 : 1.3)))) },
    save: () => me.cells.map((r) => r.map((c) => (c ? 'x' : '.')).join('')).join('/'), load(t) { t.split('/').forEach((l, i) => { if (me.cells[i]) me.cells[i] = Array.from({ length: S }, (_, s) => l[s] === 'x') }) }, dispose() { me.stop(); sound.stop() },
    /** Draws the grid in a box { x, y, w, h } on a canvas. `cellAt(x, y)` tells which square was touched. */
    draw(pen, box, colors = ['#ef476f', '#ffd166', '#06d6a0', '#118ab2', '#9d4edd']) { me.box = box; const [w, h] = [box.w / S, box.h / rows.length]; me.cells.forEach((r, j) => r.forEach((on, i) => { pen.fillStyle = on ? colors[j % colors.length] : i % 4 ? '#ffffff22' : '#ffffff3a'; pen.globalAlpha = i === me.at ? 1 : 0.85; pen.fillRect(box.x + i * w + 1.5, box.y + j * h + 1.5, w - 3, h - 3); if (i === me.at) { pen.fillStyle = '#ffffff44'; pen.fillRect(box.x + i * w + 1.5, box.y + j * h + 1.5, w - 3, h - 3) } })); pen.globalAlpha = 1 }, cellAt(x, y) { const b = me.box; if (!b || x < b.x || y < b.y || x >= b.x + b.w || y >= b.y + b.h) return null; return { step: Math.floor((x - b.x) / b.w * S), row: Math.floor((y - b.y) / b.h * rows.length) } },
  })
  return me
}
musicMaker.spec = SPEC
