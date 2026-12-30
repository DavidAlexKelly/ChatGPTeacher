// Things that are fired: paint, darts, lasers, homing sparks, bouncing balls, bombs.
import { ahead, angleGap, clamp, clear, configure, extend, num, pushOut } from 'kits/core'
const SPEC = {
  settings: { style: 'straight', speed: 20, size: 0.2, life: 2, harm: 1, kind: '', count: 1, spread: 0, gravity: 0, turn: 0, bounces: 0, pierce: 0, blast: 0, fuse: 0, wait: 0.25, ammo: Infinity, clip: 0, reload: 1.2, view: 'top', walls: [], floor: null, most: 300, wobble: 0, team: '' },
  presets: {
    dart: {}, paint: { speed: 16, gravity: 9, wait: 0.12, size: 0.25, floor: 0 }, bubble: { speed: 5, gravity: -1, life: 3, size: 0.5, wobble: 2 }, laser: { style: 'ray', life: 0.12, wait: 0.4 }, spread: { count: 5, spread: 0.6, speed: 15, life: 0.7 }, ring: { count: 16, spread: Math.PI * 2, speed: 7, wait: 1.5 }, rapid: { wait: 0.07, spread: 0.12 },
    homing: { turn: 4, speed: 11, life: 4, wait: 0.7 }, bouncy: { bounces: 5, life: 5, speed: 14 }, bomb: { speed: 9, gravity: 14, blast: 4, fuse: 1.6, bounces: 9, floor: 0, wait: 0.9, harm: 5 }, rocket: { speed: 18, blast: 3, wait: 1, harm: 4 }, boomerang: { style: 'boomerang', speed: 15, pierce: 99, life: 1.6, wait: 1.6 }, snowball: { speed: 13, gravity: 9, floor: 0, wait: 0.4 },
  },
  hooks: ['onHit', 'onWall', 'onBlast', 'onFire', 'onEmpty', 'onReload', 'onGone'],
  parts: { /** How one moves, after its speed is set. */ steer: () => {} },
}
/** From the side (view: 'side') a shot goes up and along x, and `angle` 0 is right. Otherwise it follows a heading. */
export function projectiles(options) {
  const me = configure('projectiles', SPEC, options)
  let wait = 0, loading = 0, burst = 0
  if (me.clip) me.inClip = num(me.clip)
  extend(me, {
    all: [], inClip: num(me.clip), get ready() { return wait <= 0 && loading <= 0 && me.ammo > 0 }, get reloading() { return loading > 0 },
    /** from needs x, y, z and heading (or angle). at aims it at a place. Gives back the shots, or none if it isn't ready. */
    fire(from, { at, angle, heading, pitch = 0, target, ...own } = {}) {
      if (!me.ready) { if (me.ammo <= 0) me.onEmpty?.(); return [] }
      wait = num(me.wait, 0.25, 0); me.ammo--; if (me.clip && --me.inClip <= 0) me.load()
      const n = clamp(Math.round(num(me.count, 1)), 1, 60), whole = num(me.spread) >= Math.PI * 2 - 0.01, out = [], side = me.view === 'side'
      const base = side ? angle ?? (at ? Math.atan2(num(at.y) - num(from.y), at.x - from.x) : num(from.angle, from.facing < 0 ? Math.PI : 0)) : heading ?? (at ? Math.atan2(from.x - at.x, num(from.z) - num(at.z)) : num(from.heading))
      const up = !side && at ? Math.atan2(num(at.y) - num(from.y), Math.hypot(at.x - from.x, num(at.z) - num(from.z))) : num(pitch)
      for (let i = 0; i < n; i++) {
        const a = base + (n > 1 ? (i / (whole ? n : n - 1) - (whole ? 0 : 0.5)) * num(me.spread) : (Math.random() - 0.5) * num(me.spread)), f = side ? { x: Math.cos(a), y: Math.sin(a), z: 0 } : { x: ahead(a).x * Math.cos(up), y: Math.sin(up), z: ahead(a).z * Math.cos(up) }, v = num(me.speed, 20)
        const p = { x: num(from.x), y: num(from.y), z: num(from.z), vx: f.x * v, vy: f.y * v, vz: f.z * v, heading: side ? 0 : a, angle: a, age: 0, left: num(me.bounces), hits: new Set(), from, target, team: from.team ?? me.team, size: num(me.size), harm: num(me.harm, 1), ...own }
        // Fired from the floor and along it, as in a game seen from above, it stays there.
        p.flat = !side && me.floor !== null && p.y < num(me.floor) + p.size && Math.abs(p.vy) < 0.01
        if (me.style === 'ray') p.way = f
        me.all.push(p); out.push(p)
      }
      if (me.all.length > num(me.most, 300, 1)) me.all.splice(0, me.all.length - num(me.most, 300, 1)); burst++; me.onFire?.(out); return out
    },
    load() { if (loading <= 0) loading = num(me.reload, 1.2, 0.01) },
    explode(p, targets) { if (p.gone) return; p.gone = true; me.onBlast?.(p, num(me.blast)); for (const t of targets) { const f = Math.hypot(t.x - p.x, num(t.y) - p.y, num(t.z) - p.z); if (!t.off && f < num(me.blast) + num(t.r, 0.5)) me.onHit?.(t, p, 1 - clamp(f / (num(me.blast, 1, 0.01) + num(t.r, 0.5)), 0, 0.9)) } },
    /** targets need x, y, z and r (or w, h). They're only hit once by each shot. */
    update(dt, targets = []) {
      dt = clamp(num(dt), 0, 0.1); wait -= dt; if (loading > 0) { loading -= dt; if (loading <= 0) { me.inClip = num(me.clip); me.onReload?.() } }
      const side = me.view === 'side', b = side ? 'y' : 'z', hits = (p, t) => { const r = p.size + num(t.r, 0.5); return t.w !== undefined && t.r === undefined ? Math.abs(p.x - t.x) < t.w / 2 + p.size && Math.abs(p[b] - num(t[b]) - (side ? num(t.h, 1) / 2 : 0)) < num(side ? t.h : t.d ?? t.h, 1) / 2 + p.size : Math.hypot(p.x - t.x, p.y - num(t.y) - (t.tall ? clamp(p.y - num(t.y), 0, t.tall) : 0), p.z - num(t.z)) < r }
      const live = targets.filter((t) => !t.off)
      for (const p of me.all) {
        p.age += dt
        if (me.style === 'ray') { if (!p.done) { p.done = true; let far = 60; for (let d = 0; d < 60; d += 0.15) { const q = { ...p, x: p.x + p.way.x * d, y: p.y + p.way.y * d, z: p.z + p.way.z * d }; if (me.walls.length && !side && !clear(p, q, me.walls)) { far = d; break } const t = live.find((o) => o !== p.from && !p.hits.has(o) && !(o.team && o.team === p.team) && hits(q, o)); if (t) { p.hits.add(t); me.onHit?.(t, p, 1); if (p.hits.size > num(me.pierce)) { far = d; break } } } p.end = { x: p.x + p.way.x * far, y: p.y + p.way.y * far, z: p.z + p.way.z * far } } if (p.age > num(me.life, 0.12)) p.gone = true; continue }
        const n = clamp(Math.ceil(Math.hypot(p.vx, p.vy, p.vz) * dt / Math.max(0.1, p.size)), 1, 40), h = dt / n
        for (let i = 0; i < n && !p.gone; i++) {
          if (!p.flat) p.vy -= num(me.gravity) * h
          if (me.style === 'boomerang' && p.age > num(me.life) / 2) { const [dx, dy, dz] = [num(p.from.x) - p.x, num(p.from.y) - p.y, num(p.from.z) - p.z], f = Math.hypot(dx, dy, dz) || 1, v = num(me.speed); p.vx += (dx / f * v - p.vx) * h * 6; p.vy += (dy / f * v - p.vy) * h * 6; p.vz += (dz / f * v - p.vz) * h * 6; if (f < 0.8) p.gone = true }
          if (me.turn > 0) { const t = p.target ?? live.filter((o) => o !== p.from && !p.hits.has(o) && !(o.team && o.team === p.team)).sort((q, r) => Math.hypot(q.x - p.x, num(q[b]) - p[b]) - Math.hypot(r.x - p.x, num(r[b]) - p[b]))[0]; if (t && !t.off) { const now = Math.atan2(p[`v${b}`], p.vx), want = Math.atan2(num(t[b]) - p[b], t.x - p.x), a = now + clamp(angleGap(now, want), -num(me.turn) * h, num(me.turn) * h), v = Math.hypot(p.vx, p[`v${b}`]); p.vx = Math.cos(a) * v; p[`v${b}`] = Math.sin(a) * v; if (!side) p.vy = (num(t.y) - p.y) * 2 } }
          if (me.wobble) p[`v${b}`] += Math.sin(p.age * 9 + burst) * num(me.wobble) * h * 8
          me.parts.steer(p, h, me); p.x += p.vx * h; p.y += p.vy * h; p.z += p.vz * h
          if (side) p.angle = Math.atan2(p.vy, p.vx); else p.heading = Math.atan2(-p.vx, -p.vz)
          const land = !p.flat && me.floor !== null && p.y < num(me.floor) + p.size, w = land ? { x: 0, y: 1, z: 0 } : me.walls.length ? pushOut(p, p.size, side ? me.walls.map((o) => ({ ...o, d: o.h })) : me.walls, b) : null
          if (w) { if (land) p.y = num(me.floor) + p.size; if (p.left > 0) { p.left--; const into = p.vx * num(w.x) + p.vy * (side || land ? num(w.y) : 0) + p.vz * num(w.z); p.vx -= 1.7 * into * num(w.x); if (side || land) p.vy -= 1.7 * into * num(w.y); p.vz -= 1.7 * into * num(w.z) } else { me.onWall?.(p, w.wall ?? null); if (me.blast > 0) me.explode(p, live); p.gone = true } }
          for (const t of live) if (!p.gone && t !== p.from && !p.hits.has(t) && !(t.team && t.team === p.team) && hits(p, t)) { p.hits.add(t); if (me.blast > 0) me.explode(p, live); else { me.onHit?.(t, p, 1); if (p.hits.size > num(me.pierce)) p.gone = true } }
        }
        if (!p.gone && me.fuse > 0 && p.age > me.fuse) me.explode(p, live)
        else if (p.age > num(me.life, 2) && !(me.fuse > 0)) p.gone = true
        if (p.gone) me.onGone?.(p)
      }
      me.all = me.all.filter((p) => !p.gone)
    },
    clear() { me.all = [] },
  })
  return me
}
projectiles.spec = SPEC
