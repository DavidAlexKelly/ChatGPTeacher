// Streets, buildings and traffic that stops for lights.
import { angleGap, clamp, configure, ease, extend, num } from 'kits/core'
import { random } from 'kits/random'
const SPEC = {
  settings: { blocks: 4, block: 24, road: 8, seed: 5, tallest: 22, shortest: 5, full: 0.9, parks: 0.12, cars: 10, carSpeed: 7, lightTime: 6, lights: true, colors: ['#e07a5f', '#81b29a', '#f2cc8f', '#8ecae6', '#cdb4db', '#adb5bd'] },
  presets: { town: {}, downtown: { tallest: 50, shortest: 14, parks: 0.05, block: 20 }, village: { blocks: 3, tallest: 6, shortest: 3, full: 0.6, parks: 0.35, cars: 3, lights: false, road: 6 }, grid: { blocks: 6, block: 16, road: 6 }, empty: { full: 0, cars: 0 } },
  hooks: ['onStop'],
}
export function city(options) {
  const me = configure('city', SPEC, options)
  const r = random(me.seed), n = clamp(Math.round(num(me.blocks, 4)), 1, 16), B = num(me.block, 24, 4, 200), R = num(me.road, 8, 2, 40), step = B + R, half = n * step / 2, line = (i) => i * step - half
  const buildings = [], parks = []
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const [cx, cz] = [line(i) + step / 2, line(j) + step / 2]; if (r.next() < num(me.parks)) { parks.push({ x: cx, z: cz, w: B, d: B }); continue } for (const a of [-1, 1]) for (const b of [-1, 1]) if (r.next() < num(me.full)) { const w = B / 2 - 2 - r.next() * B * 0.08, d = B / 2 - 2 - r.next() * B * 0.08, h = r.between(num(me.shortest), num(me.tallest)); buildings.push({ x: cx + a * B / 4, z: cz + b * B / 4, w: Math.max(1, w), d: Math.max(1, d), h: Math.max(1, h), y: Math.max(1, h) / 2, color: r.pick(me.colors) }) } }
  const D = [[0, -1], [-1, 0], [0, 1], [1, 0]] // Ahead, left, back, right: headings 0, 90°, 180°, 270°.
  const cars = Array.from({ length: clamp(Math.round(num(me.cars)), 0, 120) }, (_, k) => { const way = r.whole(0, 3), i = r.whole(0, n), j = r.whole(0, n); return { i, j, way, x: 0, y: 0, z: 0, heading: way * Math.PI / 2, speed: 0, id: k, color: r.pick(me.colors), t: r.next(), r: 1.2 } })
  let clock = 0
  const okWay = (i, j, w) => { const [a, b] = D[w]; return i + a >= 0 && j + b >= 0 && i + a <= n && j + b <= n }
  for (const c of cars) { if (!okWay(c.i, c.j, c.way)) c.way = [0, 1, 2, 3].find((w) => okWay(c.i, c.j, w)) }
  extend(me, {
    buildings, parks, cars, half: half + R / 2, walls: buildings, lines: Array.from({ length: n + 1 }, (_, i) => line(i)),
    /** Is it on a road? */
    onRoad: (x, z) => [x, z].some((v) => me.lines.some((l) => Math.abs(v - l) <= R / 2)) && Math.abs(x) <= half + R / 2 && Math.abs(z) <= half + R / 2,
    corner: (i, j) => ({ x: line(clamp(i, 0, n)), z: line(clamp(j, 0, n)) }),
    /** Green for cars going up and down (z), or across (x)? */
    green: (along) => !me.lights || (Math.floor(clock / num(me.lightTime, 6, 0.5)) % 2 === 0) === (along === 'z'),
    /** Give it things the traffic should stop for, such as the player. */
    update(dt, watch = []) {
      dt = clamp(num(dt), 0, 0.1); clock += dt
      for (const c of cars) {
        const [a, b] = D[c.way], len = step, x0 = line(c.i), z0 = line(c.j), side = R / 4, f = { x: a, z: b }, across = { x: -b, z: a }
        const px = x0 + a * len * c.t + across.x * side, pz = z0 + b * len * c.t + across.z * side
        const left = (1 - c.t) * len; let want = num(me.carSpeed, 7, 0)
        if (left < R + 1 && left > R / 2 && !me.green(b ? 'z' : 'x')) want = 0
        for (const o of [...cars, ...watch]) if (o !== c) { const [dx, dz] = [o.x - px, o.z - pz], front = dx * f.x + dz * f.z; if (front > 0.2 && front < 4.5 && Math.abs(dx * across.x + dz * across.z) < 1.5) { if (o.way === undefined || o.way === c.way) want = Math.min(want, front < 3 ? 0 : num(o.speed)); if (want === 0 && watch.includes(o) && !c.told) { c.told = true; me.onStop?.(c, o) } } }
        if (want) c.told = false
        c.speed += (want - c.speed) * ease(want < c.speed ? 9 : 2.5, dt); c.t += c.speed * dt / len; c.x = px; c.z = pz; c.heading += angleGap(c.heading, Math.atan2(-a, -b)) * ease(9, dt)
        if (c.t >= 1) { c.t -= 1; c.i += a; c.j += b; const ways = [0, 1, 3].map((w) => (c.way + w) % 4).filter((w) => okWay(c.i, c.j, w)); c.way = ways.length ? ways[Math.floor(r.next() * ways.length)] : (c.way + 2) % 4 }
      }
    },
    mesh(THREE) {
      const g = new THREE.Group(), box = (w, h, d, x, y, z, color, more = {}) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...more })); m.position.set(x, y, z); m.receiveShadow = true; g.add(m); return m }
      box(half * 2 + R, 0.1, half * 2 + R, 0, -0.04, 0, '#4a4e57')
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) box(B, 0.16, B, line(i) + step / 2, 0.02, line(j) + step / 2, '#c9ccd1')
      for (const p of parks) box(p.w - 2, 0.2, p.d - 2, p.x, 0.03, p.z, '#6ab04c')
      for (const l of me.lines) for (let q = -half + R; q < half - R / 2; q += 5) { box(0.15, 0.02, 1.6, l, 0.025, q, '#fff'); box(1.6, 0.02, 0.15, q, 0.025, l, '#fff') }
      const c = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), p = c.getContext('2d'); p.fillStyle = '#fff'; p.fillRect(0, 0, 64, 64); p.fillStyle = '#5b7083'; for (const a of [8, 38]) for (const b of [10, 40]) p.fillRect(a, b, 18, 16)
      for (const b of buildings) { const map = new THREE.CanvasTexture(c); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(Math.max(1, Math.round(b.w / 4)), Math.max(1, Math.round(b.h / 4))); const m = box(b.w, b.h, b.d, b.x, b.y, b.z, b.color, { map }); m.castShadow = true; m.userData = b; box(b.w + 0.3, 0.4, b.d + 0.3, b.x, b.h + 0.1, b.z, '#5c6b73') }
      return g
    },
    draw(stage) { const s = half * 2 + R; stage.box({ x: 0, z: 0, w: s, d: s }, '#4a4e57'); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) stage.box({ x: line(i) + step / 2, z: line(j) + step / 2, w: B, d: B }, '#c9ccd1'); for (const p of parks) stage.box({ ...p, w: p.w - 2, d: p.d - 2 }, '#6ab04c'); for (const b of buildings) stage.box({ x: b.x, z: b.z, w: b.w, d: b.d }, b.color, { round: 0.3 }) },
  })
  me.update(0)
  return me
}
city.spec = SPEC
