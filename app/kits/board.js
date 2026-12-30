// Board games with turns, legal moves, winners, and somebody to play against.
import { clamp, configure, extend, num } from 'kits/core'
const SPEC = {
  settings: { game: 'noughts', wide: 3, high: 3, line: 3, players: ['X', 'O'], drop: false, depth: 3, mistakes: 0.1, start: null },
  presets: { noughts: {}, connect4: { game: 'line', wide: 7, high: 6, line: 4, drop: true, players: ['red', 'yellow'], depth: 4 }, gomoku: { game: 'line', wide: 11, high: 11, line: 5, players: ['black', 'white'], depth: 1 }, chess: { game: 'chess', wide: 8, high: 8, players: ['white', 'black'], depth: 2 }, draughts: { game: 'draughts', wide: 8, high: 8, players: ['white', 'black'], depth: 4 }, reversi: { game: 'reversi', wide: 8, high: 8, players: ['black', 'white'], depth: 3 }, custom: { game: 'custom', wide: 6, high: 6 } },
  hooks: ['onMove', 'onWin', 'onDraw', 'onTake'],
  parts: {
    /** For your own game: every legal move, as { x, y } or { from, x, y }. Pieces are { who, kind }. */
    moves: (b, who, me) => rules(me).moves(b, who, me),
    /** Changes the board. Give back who plays next, if it isn't the other one. */
    play: (b, move, who, me) => rules(me).play(b, move, who, me),
    /** 0 or 1 for a winner, 'draw', or null to go on. */
    winner: (b, next, me) => rules(me).winner(b, next, me),
    /** How good the board is for player 0. */
    score: (b, me) => rules(me).score(b, me),
  },
}
const at = (b, x, y) => b[y]?.[x], other = (w) => 1 - w, EIGHT = [[1, 0], [0, 1], [1, 1], [1, -1], [-1, 0], [0, -1], [-1, -1], [-1, 1]]
const empties = (b) => b.flatMap((r, y) => r.map((p, x) => (p ? null : { x, y })).filter(Boolean))
const full = (b) => b.every((r) => r.every(Boolean))
const walk = (b, f) => b.forEach((r, y) => r.forEach((p, x) => p && f(p, x, y)))
const LINE = {
  start: () => {},
  moves: (b, who, me) => { if (!me.drop) { const all = empties(b); if (all.length < 40) return all; const near = all.filter((m) => EIGHT.some(([a, c]) => at(b, m.x + a, m.y + c))); return near.length ? near : [{ x: b[0].length >> 1, y: b.length >> 1 }] } return b[0].map((_, x) => { let y = b.length - 1; while (y >= 0 && b[y][x]) y--; return y >= 0 ? { x, y } : null }).filter(Boolean) },
  play: (b, m, who) => { b[m.y][m.x] = { who } },
  winner(b, next, me) { const n = Math.max(2, Math.round(num(me.line, 3))); let won = null; walk(b, (p, x, y) => { for (const [a, c] of EIGHT.slice(0, 4)) { let k = 1; while (k < n && at(b, x + a * k, y + c * k)?.who === p.who) k++; if (k >= n) { won = p.who; me.wonBy = Array.from({ length: n }, (_, i) => ({ x: x + a * i, y: y + c * i })) } } }); return won ?? (full(b) ? 'draw' : null) },
  score(b, me) { const n = Math.max(2, Math.round(num(me.line, 3))); let s = 0; b.forEach((r, y) => r.forEach((_, x) => { for (const [a, c] of EIGHT.slice(0, 4)) { let [p, q] = [0, 0], k = 0; for (; k < n; k++) { const o = b[y + c * k]?.[x + a * k]; if (o === undefined) break; if (o) { if (o.who) q++; else p++ } } if (k === n && !(p && q)) s += p ? 4 ** p : q ? -(4 ** q) : 0 } })); return s },
}
const WORTH = { pawn: 100, knight: 320, bishop: 330, rook: 500, queen: 900, king: 20000 }
const CHESS = {
  start(b) { const back = ['rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook']; for (let x = 0; x < 8; x++) { b[0][x] = { who: 1, kind: back[x] }; b[1][x] = { who: 1, kind: 'pawn' }; b[6][x] = { who: 0, kind: 'pawn' }; b[7][x] = { who: 0, kind: back[x] } } },
  /** Every move, without looking at whether it leaves the king in danger. */
  raw(b, who) {
    const out = []; walk(b, (p, x, y) => {
      if (p.who !== who) return; const add = (a, c) => { const t = at(b, a, c); if (t === undefined || t?.who === who) return false; out.push({ from: { x, y }, x: a, y: c, take: !!t }); return !t }, slide = (dirs, most = 8) => { for (const [a, c] of dirs) for (let k = 1; k <= most && add(x + a * k, y + c * k); k++); }
      const S = EIGHT.filter(([a, c]) => !a || !c), D = EIGHT.filter(([a, c]) => a && c)
      switch (p.kind) {
        case 'pawn': { const d = who ? 1 : -1; if (at(b, x, y + d) === null) { out.push({ from: { x, y }, x, y: y + d }); if (y === (who ? 1 : 6) && at(b, x, y + 2 * d) === null) out.push({ from: { x, y }, x, y: y + 2 * d }) } for (const a of [-1, 1]) { const t = at(b, x + a, y + d); if (t && t.who !== who) out.push({ from: { x, y }, x: x + a, y: y + d, take: true }) } break }
        case 'knight': for (const [a, c] of [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]) add(x + a, y + c); break
        case 'bishop': slide(D); break; case 'rook': slide(S); break; case 'queen': slide(EIGHT); break; default: slide(EIGHT, 1)
      }
    }); return out
  },
  check(b, who) { let k = null; walk(b, (p, x, y) => { if (p.who === who && p.kind === 'king') k = { x, y } }); return !k || CHESS.raw(b, other(who)).some((m) => m.x === k.x && m.y === k.y) },
  moves: (b, who) => CHESS.raw(b, who).filter((m) => { const c = b.map((r) => [...r]); CHESS.play(c, m, who); return !CHESS.check(c, who) }),
  play(b, m, who) { const p = b[m.from.y][m.from.x]; b[m.from.y][m.from.x] = null; b[m.y][m.x] = p.kind === 'pawn' && (m.y === 0 || m.y === 7) ? { who, kind: 'queen' } : p },
  winner(b, next) { if (CHESS.moves(b, next).length) { let n = 0; walk(b, () => n++); return n <= 2 ? 'draw' : null } return CHESS.check(b, next) ? other(next) : 'draw' },
  score(b) { let s = 0; walk(b, (p, x, y) => { s += (p.who ? -1 : 1) * (WORTH[p.kind] + (3.5 - Math.abs(x - 3.5) + 3.5 - Math.abs(y - 3.5)) * (p.kind === 'king' ? -3 : 4) + (p.kind === 'pawn' ? (p.who ? y : 7 - y) * 4 : 0)) }); return s },
}
const DRAUGHTS = {
  start(b) { b.forEach((r, y) => r.forEach((_, x) => { if ((x + y) % 2 && (y < 3 || y > 4)) r[x] = { who: y < 3 ? 1 : 0, kind: 'man' } })) },
  moves(b, who, me) { const go = [], take = []; walk(b, (p, x, y) => { if (p.who !== who || (me.mustGo && (me.mustGo.x !== x || me.mustGo.y !== y))) return; for (const [a, c] of [[1, -1], [-1, -1], [1, 1], [-1, 1]]) { if (p.kind === 'man' && c !== (who ? 1 : -1)) continue; const t = at(b, x + a, y + c); if (t === null) go.push({ from: { x, y }, x: x + a, y: y + c }); else if (t && t.who !== who && at(b, x + 2 * a, y + 2 * c) === null) take.push({ from: { x, y }, x: x + 2 * a, y: y + 2 * c, over: { x: x + a, y: y + c }, take: true }) } }); return take.length ? take : me.mustGo ? [] : go },
  play(b, m, who, me) { const p = b[m.from.y][m.from.x]; b[m.from.y][m.from.x] = null; const crown = p.kind === 'man' && m.y === (who ? 7 : 0); b[m.y][m.x] = crown ? { who, kind: 'king' } : p; me.mustGo = null; if (m.over) { b[m.over.y][m.over.x] = null; if (!crown) { me.mustGo = { x: m.x, y: m.y }; if (DRAUGHTS.moves(b, who, me).some((n) => n.take)) return who; me.mustGo = null } } },
  winner: (b, next, me) => (DRAUGHTS.moves(b, next, me).length ? null : other(next)),
  score(b) { let s = 0; walk(b, (p, x, y) => { s += (p.who ? -1 : 1) * (p.kind === 'king' ? 180 : 100 + (p.who ? y : 7 - y) * 3) }); return s },
}
const REVERSI = {
  start(b) { const [x, y] = [b[0].length / 2, b.length / 2]; b[y - 1][x - 1] = b[y][x] = { who: 1 }; b[y - 1][x] = b[y][x - 1] = { who: 0 } },
  flips(b, x, y, who) { const out = []; for (const [a, c] of EIGHT) { const run = []; let k = 1; while (at(b, x + a * k, y + c * k)?.who === other(who)) { run.push([x + a * k, y + c * k]); k++ } if (run.length && at(b, x + a * k, y + c * k)?.who === who) out.push(...run) } return out },
  moves: (b, who) => empties(b).filter((m) => REVERSI.flips(b, m.x, m.y, who).length),
  play(b, m, who) { for (const [x, y] of REVERSI.flips(b, m.x, m.y, who)) b[y][x] = { who }; b[m.y][m.x] = { who }; if (!REVERSI.moves(b, other(who)).length && REVERSI.moves(b, who).length) return who },
  winner(b, next) { if (REVERSI.moves(b, next).length || REVERSI.moves(b, other(next)).length) return null; let s = 0; walk(b, (p) => { s += p.who ? -1 : 1 }); return s > 0 ? 0 : s < 0 ? 1 : 'draw' },
  score(b) { let s = 0; const [w, h] = [b[0].length - 1, b.length - 1]; walk(b, (p, x, y) => { s += (p.who ? -1 : 1) * ((x === 0 || x === w) && (y === 0 || y === h) ? 30 : x === 0 || y === 0 || x === w || y === h ? 4 : 1) }); return s },
}
const CUSTOM = { start: () => {}, moves: (b) => empties(b), play: (b, m, who) => { b[m.y][m.x] = { who } }, winner: (b) => (full(b) ? 'draw' : null), score: () => 0 }
const rules = (me) => ({ noughts: LINE, line: LINE, chess: CHESS, draughts: DRAUGHTS, reversi: REVERSI })[me.game] ?? CUSTOM
export function board(options) {
  const me = configure('board', SPEC, options)
  const [W, H] = ['chess', 'draughts'].includes(me.game) ? [8, 8] : [clamp(Math.round(num(me.wide, 3)), 2, 30), clamp(Math.round(num(me.high, 3)), 2, 30)], past = []
  const copy = (b) => b.map((r) => [...r])
  const evenly = me.game === 'reversi' && (W % 2 || H % 2)
  if (evenly) throw new Error('reversi needs an even width and height')
  extend(me, {
    W, H, cells: [], turn: 0, over: null, last: null, mustGo: null, wonBy: null,
    reset() { me.cells = Array.from({ length: H }, () => Array(W).fill(null)); if (me.start) me.start(me.cells); else rules(me).start(me.cells); extend(me, { turn: 0, over: null, last: null, mustGo: null, wonBy: null }); past.length = 0 },
    get player() { return me.players[me.turn] }, get winner() { return typeof me.over === 'number' ? me.players[me.over] : null },
    at: (x, y) => at(me.cells, x, y) ?? null,
    /** Every legal move, or only those from one square. */
    moves(from) { if (me.over !== null) return []; const all = me.parts.moves(me.cells, me.turn, me); return from ? all.filter((m) => m.from?.x === from.x && m.from?.y === from.y) : all },
    /** play(x, y), or play(x, y, from) for a piece that moves. False if it isn't allowed. */
    play(x, y, from) { const m = me.moves().find((o) => o.x === x && (o.y === y || (me.drop && y === undefined) || me.drop) && (!o.from || (from && o.from.x === from.x && o.from.y === from.y))); if (!m) return false; past.push([copy(me.cells), me.turn, me.mustGo, me.last]); const who = me.turn; if (m.take) me.onTake?.(me.at(m.over?.x ?? m.x, m.over?.y ?? m.y), m); const next = me.parts.play(me.cells, m, who, me); me.turn = next ?? other(who); me.last = m; const won = me.parts.winner(me.cells, me.turn, me), end = won !== null && won !== undefined; if (end) me.over = won; me.onMove?.(m, who); if (end) { if (won === 'draw') me.onDraw?.(); else me.onWin?.(me.players[won], won) } return true },
    undo() { const p = past.pop(); if (p) { [me.cells, me.turn, me.mustGo, me.last] = p; me.over = me.wonBy = null } },
    get check() { return me.game === 'chess' && CHESS.check(me.cells, me.turn) },
    /** The computer's move, or null. It plays it unless told not to. */
    think({ play = true, depth = num(me.depth, 3), mistakes = num(me.mistakes) } = {}) {
      const all = me.moves(); if (!all.length) return null
      const mine = { ...me, wonBy: null }, sign = me.turn ? -1 : 1, end = performance.now() + 700; let best = null
      if (Math.random() < mistakes) best = all[Math.floor(Math.random() * all.length)]
      else {
        const look = (b, who, must, d, lo, hi) => { mine.mustGo = must; const w = me.parts.winner(b, who, mine); if (w !== null && w !== undefined) return w === 'draw' ? 0 : (w ? -1 : 1) * (1e6 + d); if (d <= 0 || performance.now() > end) return me.parts.score(b, mine); mine.mustGo = must; let v = who ? Infinity : -Infinity; for (const m of me.parts.moves(b, who, mine)) { const c = copy(b); mine.mustGo = must; const n = me.parts.play(c, m, who, mine) ?? other(who), s = look(c, n, mine.mustGo, d - 1, lo, hi); if (who) { v = Math.min(v, s); hi = Math.min(hi, v) } else { v = Math.max(v, s); lo = Math.max(lo, v) } if (hi <= lo) break } return v }
        let top = -Infinity; for (const m of [...all].sort((a, b) => Number(!!b.take) - Number(!!a.take) || Math.random() - 0.5)) { const c = copy(me.cells); mine.mustGo = me.mustGo; const n = me.parts.play(c, m, me.turn, mine) ?? other(me.turn), s = sign * look(c, n, mine.mustGo, clamp(Math.round(depth), 0, 8) - 1, -Infinity, Infinity); if (s > top) { top = s; best = m } }
      }
      if (play && best) me.play(best.x, best.y, best.from); return best
    },
    /** Draws it on a stage from kits/stage-2d with view 'top'. `chosen` shows where that piece can go. */
    draw(stage, { cell = 1, light = '#f0d9b5', dark = '#b58863', chosen = null, colors = ['#f8f9fa', '#22223b'], paint } = {}) { const spot = (x, y) => ({ x: (x - (W - 1) / 2) * cell, z: (y - (H - 1) / 2) * cell }); me.spot = spot; me.square = (p) => ({ x: Math.round(p.x / cell + (W - 1) / 2), y: Math.round(p.z / cell + (H - 1) / 2) }); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { stage.box({ ...spot(x, y), w: cell, d: cell }, (x + y) % 2 ? dark : light); if (me.wonBy?.some((p) => p.x === x && p.y === y) || (me.last && me.last.x === x && me.last.y === y)) stage.box({ ...spot(x, y), w: cell, d: cell }, '#ffd16666'); const p = me.cells[y][x]; if (!p) continue; if (paint) paint(p, spot(x, y), stage); else if (me.game === 'chess') stage.text({ king: '♚', queen: '♛', rook: '♜', bishop: '♝', knight: '♞', pawn: '♟\uFE0E' }[p.kind], spot(x, y), cell * 0.85, { middle: true, color: colors[p.who], line: colors[1 - p.who] }); else if (me.game === 'noughts') stage.text(['✕', '◯'][p.who], spot(x, y), cell * 0.8, { middle: true, color: ['#e63946', '#1d6fa5'][p.who] }); else { stage.circle(spot(x, y), cell * 0.4, colors[p.who], '#0005'); if (p.kind === 'king') stage.text('♛', spot(x, y), cell * 0.5, { middle: true, color: colors[1 - p.who] }) } } if (chosen) for (const m of me.moves(chosen)) stage.circle(spot(m.x, m.y), cell * 0.15, '#2a9d8f') },
  })
  me.reset()
  return me
}
board.spec = SPEC
