// Sand, water, lava, fire and more, falling and mixing a grain at a time.
import { clamp, configure, extend, num } from 'kits/core'
/** how: powder falls and piles up, liquid spreads, gas rises, still stays. */
export const MATERIALS = {
  empty: { how: 'none', color: '#00000000' }, sand: { how: 'powder', heavy: 5, color: '#e6c35c' }, water: { how: 'liquid', heavy: 3, color: '#3a86ff', runs: 5 }, stone: { how: 'still', color: '#7d8597' }, wood: { how: 'still', color: '#8d5524', burns: 0.03 }, lava: { how: 'liquid', heavy: 4, color: '#ff5400', runs: 1, hot: true, slow: 0.3 },
  fire: { how: 'gas', heavy: -1, color: '#ff9e00', life: 25, hot: true, becomes: 'smoke' }, smoke: { how: 'gas', heavy: -2, color: '#8d99ae', life: 90 }, steam: { how: 'gas', heavy: -2, color: '#e0fbfc', life: 160, becomes: 'water' }, oil: { how: 'liquid', heavy: 2, color: '#3d2b1f', runs: 3, burns: 0.25 }, ice: { how: 'still', color: '#a2d2ff', melts: 'water' }, plant: { how: 'still', color: '#38b000', burns: 0.08, grows: 'water' },
  acid: { how: 'liquid', heavy: 3, color: '#b5ff3b', runs: 4, eats: 0.05 }, gunpowder: { how: 'powder', heavy: 5, color: '#444444', burns: 0.9 }, snow: { how: 'powder', heavy: 1, color: '#ffffff', melts: 'water', slow: 0.5 }, seed: { how: 'powder', heavy: 4, color: '#a47148', settles: 'plant' }, spout: { how: 'still', color: '#4361ee', pours: 'water' },
}
const SPEC = {
  settings: { wide: 120, high: 90, speed: 60, open: false, materials: {}, wind: 0 },
  presets: { sandbox: {}, tiny: { wide: 60, high: 45 }, big: { wide: 200, high: 150 } },
  hooks: ['onReact'],
  parts: { /** Your own rule for a grain next to another. Give back [what it becomes, what the other becomes], or nothing. */ react: () => null },
}
export function fluids(options) {
  const me = configure('fluids', SPEC, options)
  const all = { ...MATERIALS, ...me.materials }, names = Object.keys(all), id = Object.fromEntries(names.map((n, i) => [n, i])), kinds = names.map((n) => all[n])
  const W = clamp(Math.round(num(me.wide, 120)), 4, 400), H = clamp(Math.round(num(me.high, 90)), 4, 400)
  const cells = new Uint8Array(W * H), life = new Uint16Array(W * H), done = new Uint8Array(W * H)
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H }), pen = canvas.getContext('2d'), picture = pen.createImageData(W, H)
  const colors = kinds.map((k) => { const c = k.color.padEnd(9, 'f'); return [1, 3, 5, 7].map((i) => parseInt(c.slice(i, i + 2), 16)) })
  let spare = 0, flip = 0
  const need = (n) => { if (id[n] === undefined) throw new Error(`There's no material "${n}". There are: ${names.join(', ')}`); return id[n] }
  const put = (i, k) => { cells[i] = k; life[i] = kinds[k].life ? kinds[k].life * (0.7 + Math.random() * 0.6) : 0; done[i] = flip }
  extend(me, {
    canvas, W, H,
    get: (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? null : names[cells[(y | 0) * W + (x | 0)]]),
    set(x, y, what) { if (x >= 0 && y >= 0 && x < W && y < H) put((y | 0) * W + (x | 0), need(what)) },
    /** A round blob, for drawing with a finger. x and y count from the top left. */
    pour(x, y, what, r = 3, full = 0.6) { const k = need(what), R = clamp(Math.round(num(r)), 0, 100); for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const [a, b] = [Math.round(x) + i, Math.round(y) + j]; if (i * i + j * j > R * R || a < 0 || b < 0 || a >= W || b >= H) continue; if (kinds[k].how === 'still' || k === 0 || (Math.random() < full && !cells[b * W + a])) put(b * W + a, k) } },
    fill(x, y, w, h, what) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) me.set(x + i, y + j, what) },
    count: (what) => { const k = need(what); let n = 0; for (const c of cells) if (c === k) n++; return n },
    clear() { cells.fill(0) },
    update(dt) { spare += clamp(num(dt), 0, 0.1) * num(me.speed, 60, 0, 240); while (spare >= 1) { spare--; tick() } },
    /** Draws it over a whole canvas, or part of one. */
    draw(to, x = 0, y = 0, w = to.canvas.width, h = to.canvas.height) { const d = picture.data; for (let i = 0; i < cells.length; i++) { const c = colors[cells[i]], n = ((i * 7919) % 17) - 8; d[i * 4] = c[0] + n; d[i * 4 + 1] = c[1] + n; d[i * 4 + 2] = c[2] + n; d[i * 4 + 3] = c[3] } pen.putImageData(picture, 0, 0); to.save(); to.imageSmoothingEnabled = false; to.drawImage(canvas, x, y, w, h); to.restore() },
  })
  function tick() {
    flip ^= 1
    const lr = Math.random() < 0.5
    for (let y = H - 1; y >= 0; y--) for (let n = 0; n < W; n++) {
      const x = lr ? n : W - 1 - n, i = y * W + x, k = cells[i]
      if (!k || (done[i] === flip && kinds[k].how === 'gas')) continue
      const m = kinds[k]
      if (m.life && --life[i] <= 0) { put(i, m.becomes && Math.random() < 0.5 ? id[m.becomes] : 0); continue }
      const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]], [ox, oy] = dirs[Math.floor(Math.random() * 4)], a = x + ox, b = y + oy
      if (m.pours && y + 1 < H && !cells[i + W] && Math.random() < 0.5) put(i + W, id[m.pours])
      if (a >= 0 && b >= 0 && a < W && b < H) {
        const j = b * W + a, o = kinds[cells[j]], mine = me.parts.react(names[k], names[cells[j]], a, b)
        if (mine) { me.onReact?.(names[k], names[cells[j]], x, y); if (mine[0]) put(i, need(mine[0])); if (mine[1]) put(j, need(mine[1])); continue }
        if (m.hot && o.burns && Math.random() < o.burns) { put(j, id.fire); me.onReact?.('burn', names[k], a, b) }
        else if (m.hot && names[cells[j]] === 'water') { put(j, id.steam); put(i, names[k] === 'lava' ? id.stone : 0); me.onReact?.('steam', names[k], a, b); continue }
        else if (m.hot && o.melts && Math.random() < 0.1) put(j, id[o.melts])
        else if (m.eats && cells[j] && o !== m && Math.random() < m.eats) { put(j, 0); if (Math.random() < 0.5) put(i, 0); continue }
        else if (m.grows && names[cells[j]] === m.grows && Math.random() < 0.05) put(j, k)
        if (m.settles && y + 1 < H && kinds[cells[i + W]].how !== 'none' && names[cells[j]] === 'water') put(i, id[m.settles])
      }
      if (m.how === 'still' || (m.slow && Math.random() > m.slow)) continue
      const up = m.how === 'gas' ? -1 : 1, w = Math.sign(num(me.wind)) * Number(Math.random() < Math.abs(num(me.wind)) && m.how !== 'liquid')
      const can = (cx, cy) => { if (cx < 0 || cx >= W || cy < 0 || cy >= H) return me.open && cy >= H ? 'out' : false; const q = kinds[cells[cy * W + cx]]; return q.how === 'none' || (q.how !== 'still' && q !== m && (m.how === 'gas' ? q.how !== 'gas' : num(q.heavy) < num(m.heavy))) }
      const go = (cx, cy) => { const c = can(cx, cy); if (!c) return false; if (c === 'out') { cells[i] = 0; return true } const j = cy * W + cx, [t, l] = [cells[j], life[j]]; cells[j] = k; life[j] = life[i]; cells[i] = t; life[i] = l; done[j] = flip; return true }
      const s = Math.random() < 0.5 ? 1 : -1
      if (go(x + w, y + up) || go(x, y + up) || go(x + s, y + up) || go(x - s, y + up)) continue
      if (m.how === 'liquid' || m.how === 'gas') { let far = 0; const most = num(m.runs, 3); for (let r = 1; r <= most && can(x + s * r, y); r++) far = r; if (far) go(x + s * far, y); else if (can(x - s, y)) go(x - s, y) }
    }
  }
  return me
}
fluids.spec = SPEC
