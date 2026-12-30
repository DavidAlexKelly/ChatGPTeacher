// Bodies that already know how to move: people, animals, vehicles, snakes, fish.
// Give them colours and extras. How they walk, lean and flap is done here.
import { clamp, configure, ease, extend, num } from 'kits/core'
const SPEC = {
  settings: { size: 1, body: '#3a86ff', skin: '#ffd6a5', dark: '#22223b', second: '#ff595e', eyes: '#22223b', legs: 2, arms: 2, head: 1, wings: 0, tail: 0, wheels: 0, long: 1, wide: 1, tall: 1, bounce: 1 },
  presets: {
    person: {}, robot: { body: '#adb5bd', skin: '#ced4da', head: 1.1 }, dog: { legs: 4, arms: 0, tail: 1, body: '#c68642', skin: '#c68642', long: 1.6 }, cat: { legs: 4, arms: 0, tail: 1.5, body: '#6c757d', skin: '#6c757d', long: 1.3 },
    dinosaur: { legs: 2, arms: 2, tail: 2, body: '#52b788', skin: '#52b788', head: 1.4, tall: 1.2 }, spider: { legs: 8, arms: 0, body: '#22223b', skin: '#4a4e69', tall: 0.6 }, bird: { legs: 2, arms: 0, wings: 1, body: '#ffca3a', skin: '#ffca3a', tail: 0.5 },
    dragon: { legs: 4, arms: 0, wings: 1.8, tail: 2, body: '#9d4edd', skin: '#9d4edd', long: 1.8 }, fish: { legs: 0, arms: 0, wings: 0.5, tail: 1, body: '#fb8500', skin: '#fb8500', long: 1.6 }, slime: { legs: 0, arms: 0, head: 0, body: '#7bd23c' }, ghost: { legs: 0, arms: 2, body: '#f8f9fa', skin: '#f8f9fa' },
    snake: { legs: 0, arms: 0, tail: 5, body: '#6a994e', skin: '#6a994e' }, car: { legs: 0, arms: 0, head: 0, wheels: 4, body: '#e63946', long: 2.2, wide: 1.3 }, truck: { legs: 0, arms: 0, head: 0, wheels: 6, body: '#f4a261', long: 3.2, wide: 1.4, tall: 1.6 }, bike: { legs: 0, arms: 0, head: 0, wheels: 2, body: '#2a9d8f', long: 1.8, wide: 0.4 },
    boat: { legs: 0, arms: 0, head: 0, body: '#ffffff', second: '#457b9d', long: 2.6, wide: 1.2 }, plane: { legs: 0, arms: 0, head: 0, wings: 2.4, tail: 1, body: '#e9ecef', second: '#e63946', long: 2.6, wide: 0.7 }, rocket: { legs: 0, arms: 0, head: 0, wings: 0.7, body: '#f1faee', second: '#e63946', long: 2.4, wide: 0.7 },
  },
}
const VEHICLES = new Set(['car', 'truck', 'bike', 'boat', 'plane', 'rocket'])
/** How it should look right now, worked out from how it's moving. */
function gait(me, dt, how) {
  // On many kits `speed` is how fast it can go, not how fast it's going.
  const speed = num(how.speedNow ?? (how.vx !== undefined ? Math.hypot(num(how.vx), num(how.vz)) * (how.speed < 0 ? -1 : 1) : how.speed)), g = me.now
  g.t += dt; g.walk += Math.abs(speed) * dt * 4.5 / Math.max(0.3, num(me.size, 1, 0.05))
  g.go += (clamp(Math.abs(speed) / 4, 0, 1) - g.go) * ease(10, dt)
  g.air += ((how.onGround === false ? 1 : 0) - g.air) * ease(12, dt)
  g.steer += (clamp(num(how.steer), -1, 1) - g.steer) * ease(8, dt)
  g.act = Math.max(0, g.act - dt * 3); g.roll += speed * dt
  return g
}
/**
 * A 3D body, standing at y = 0 and facing -z, about 2 metres tall at size 1.
 * Add your own things to `spots.head`, `spots.hand`, `spots.back` or `object`.
 */
export function rig3d(THREE, options) {
  const kind = typeof options === 'string' ? options : options?.preset ?? 'person'
  const me = configure('rigs', SPEC, options)
  const [L, W, T] = [num(me.long, 1, 0.1, 10), num(me.wide, 1, 0.1, 10), num(me.tall, 1, 0.1, 10)]
  const object = new THREE.Group(), inner = new THREE.Group()
  object.add(inner)
  const paint = {}
  const mat = (c) => (paint[c] ??= new THREE.MeshStandardMaterial({ color: me[c] ?? c, roughness: 0.6 }))
  const add = (geo, color, at, to = inner, scale) => { const m = new THREE.Mesh(geo, mat(color)); m.position.set(...at); if (scale) m.scale.set(...scale); m.castShadow = m.receiveShadow = true; to.add(m); return m }
  const at = (x, y, z, to = inner) => { const g = new THREE.Group(); g.position.set(x, y, z); to.add(g); return g }
  const ball = (r) => new THREE.SphereGeometry(r, 20, 14), box = (...s) => new THREE.BoxGeometry(...s), pill = (r, h) => new THREE.CapsuleGeometry(r, h, 5, 12)
  const limbs = { legs: [], arms: [], wings: [], tail: [], wheels: [], front: [] }
  const spots = { head: inner, hand: inner, back: inner }
  const face = (to, y, z, r) => { for (const x of [-1, 1]) add(ball(r), 'eyes', [x * r * 2.3, y, z], to) }
  if (VEHICLES.has(kind) || me.wheels) {
    const n = clamp(Math.round(num(me.wheels)), 0, 12), r = 0.36, lift = n ? r : 0.15
    if (kind === 'boat') { const hull = add(new THREE.CylinderGeometry(W * 0.5, W * 0.3, 0.6, 4, 1), 'second', [0, 0.3, 0], inner, [1, 1, L / W]); hull.rotation.y = Math.PI / 4; add(box(W * 0.5, 0.6, L * 0.3), 'body', [0, 0.85, L * 0.1]); add(box(W * 0.52, 0.2, L * 0.31), 'dark', [0, 0.95, L * 0.1]) }
    else if (kind === 'plane' || kind === 'rocket') { const b = add(pill(W * 0.5, L * 0.7), 'body', [0, 0.7, 0]); b.rotation.x = Math.PI / 2; const nose = add(new THREE.ConeGeometry(W * 0.42, 0.7, 16), 'second', [0, 0.7, -L * 0.6]); nose.rotation.x = -Math.PI / 2; add(ball(W * 0.32), 'dark', [0, 0.95, -L * 0.18]); add(box(0.08, 0.7, 0.5), 'second', [0, 1.15, L * 0.45]) }
    else if (kind === 'bike') { add(box(0.12, 0.12, L * 0.7), 'body', [0, 0.75, 0]); add(box(0.25, 0.1, 0.45), 'dark', [0, 1, 0.25]); add(box(0.6, 0.08, 0.08), 'dark', [0, 1.1, -L * 0.33]); add(box(0.08, 0.7, 0.08), 'body', [0, 0.75, -L * 0.33]) }
    else { add(box(W, 0.45 * T, L), 'body', [0, lift + 0.25 * T, 0]); add(box(W * 0.82, 0.45 * T, L * 0.45), 'body', [0, lift + 0.65 * T, L * 0.08]); add(box(W * 0.84, 0.28 * T, L * 0.4), 'dark', [0, lift + 0.66 * T, L * 0.08]); for (const x of [-1, 1]) { add(ball(0.09), '#fff7cc', [x * W * 0.34, lift + 0.28 * T, -L * 0.5]); add(ball(0.07), 'second', [x * W * 0.36, lift + 0.28 * T, L * 0.5]) } }
    const pairs = kind === 'bike' ? [[0, -1], [0, 1]] : Array.from({ length: n }, (_, i) => [i % 2 ? 1 : -1, n > 2 ? (Math.floor(i / 2) / (Math.ceil(n / 2) - 1)) * 2 - 1 : 0])
    const tyre = new THREE.CylinderGeometry(r, r, kind === 'bike' ? 0.12 : 0.26, 18); tyre.rotateZ(Math.PI / 2)
    if (n) for (const [x, z] of pairs) { const h = at(x * W * 0.52, r, z * L * 0.34), w = add(tyre, 'dark', [0, 0, 0], h); add(box(0.28, r, 0.1), '#dddddd', [0, 0, 0], w, kind === 'bike' ? [0.5, 1, 1] : undefined); limbs.wheels.push(w); if (z < 0) limbs.front.push(h) }
    spots.head = at(0, lift + 0.9 * T, L * 0.08); spots.back = at(0, lift + 0.4, L * 0.5)
  } else if (kind === 'slime' || kind === 'ghost') {
    const b = add(ball(0.7), 'body', [0, kind === 'ghost' ? 1.1 : 0.5, 0], inner, [W, kind === 'ghost' ? 1.3 * T : 0.85 * T, L]); face(inner, kind === 'ghost' ? 1.3 : 0.65, -0.62 * L, 0.09); limbs.blob = b
    spots.head = at(0, kind === 'ghost' ? 2 : 1.1, 0)
  } else {
    const n = clamp(Math.round(num(me.legs)), 0, 12), up = n > 2 || L > 1.2, leg = (n ? 0.65 : 0.3) * T
    const long = 0.55 * L
    const trunk = add(pill(0.3 * W, up ? long : 0.45 * T), 'body', [0, leg + (up ? 0.28 : 0.45 * T), 0]); if (up) trunk.rotation.x = Math.PI / 2
    const top = up ? leg + 0.45 : leg + 1.05 * T, front = up ? -long * 0.75 - 0.15 : 0, h = num(me.head, 1, 0, 4)
    const head = at(0, top + (up ? 0.1 : 0.1), front)
    if (h > 0) { add(ball(0.33 * h), 'skin', [0, 0.1, 0], head); face(head, 0.16 * h, -0.29 * h, 0.05 * h); if (kind === 'dog' || kind === 'cat') for (const x of [-1, 1]) add(new THREE.ConeGeometry(0.11, 0.25, 8), 'body', [x * 0.2, 0.42, 0], head); if (['dog', 'dinosaur', 'dragon', 'bird'].includes(kind)) { const s = add(new THREE.ConeGeometry(0.14 * h, 0.35, 10), kind === 'bird' ? '#ff9f1c' : 'body', [0, 0.02, -0.36 * h], head); s.rotation.x = -Math.PI / 2 } }
    spots.head = at(0, 0.4 * h, 0, head); limbs.head = head
    for (let i = 0; i < n; i++) { const side = i % 2 ? 1 : -1, row = n > 2 ? (Math.floor(i / 2) / (Math.ceil(n / 2) - 1) - 0.5) * long * 1.3 : 0; const j = at(side * 0.17 * W * (n > 4 ? 1.5 : 1), leg, row); add(pill(n > 4 ? 0.05 : 0.09, leg * 0.75), n > 2 ? 'body' : 'dark', [0, -leg / 2, 0], j); if (n > 4) j.rotation.z = side * 0.5; limbs.legs.push({ j, side: (i + Math.floor(i / 2)) % 2 ? 1 : -1 }) }
    for (let i = 0; i < clamp(Math.round(num(me.arms)), 0, 6); i++) { const side = i % 2 ? 1 : -1, j = at(side * 0.38 * W, leg + 0.75 * T - Math.floor(i / 2) * 0.2, up ? -long * 0.4 : 0); add(pill(0.08, 0.4), 'body', [0, -0.25, 0], j); add(ball(0.1), 'skin', [0, -0.52, 0], j); if (i === 1) spots.hand = at(0, -0.55, 0, j); limbs.arms.push({ j, side }) }
    spots.back = at(0, leg + 0.6 * T, up ? long * 0.6 : 0.3)
  }
  const tail = num(me.tail, 0, 0, 12)
  if (tail > 0 && !VEHICLES.has(kind)) { let to = at(0, limbs.legs.length ? 0.85 * T : 0.35, 0.3 * L + 0.1); const n = Math.max(1, Math.round(tail * 3)); for (let i = 0; i < n; i++) { add(ball(0.17 * (1 - i / (n + 2))), 'body', [0, 0, 0.1], to); limbs.tail.push(to); to = at(0, 0, 0.18, to) } }
  const wings = num(me.wings, 0, 0, 10)
  if (wings > 0) for (const side of [-1, 1]) { const j = at(side * 0.25 * W, VEHICLES.has(kind) ? 0.75 : limbs.legs.length ? 1 : 0.4, 0); add(box(wings * 0.8, 0.06, 0.6), 'second', [side * wings * 0.4, 0, 0], j); limbs.wings.push({ j, side }) }
  object.scale.setScalar(num(me.size, 1, 0.01, 50))
  return extend(me, {
    kind, object, inner, limbs, spots, paint, now: { t: 0, walk: 0, go: 0, air: 0, act: 0, steer: 0, roll: 0 },
    /** Waves an arm, snaps, or hops: whatever it can do to show it did something. */
    act() { me.now.act = 1 },
    color(which, to) { mat(which).color.set(to) },
    /** Call it in every frame with { speed, onGround, steer }, or give it a kit's thing. */
    animate(dt, how = {}) {
      const g = gait(me, clamp(num(dt), 0, 0.1), how), b = num(me.bounce, 1, 0, 5), swing = Math.sin(g.walk) * 0.75 * g.go
      for (const { j, side } of limbs.legs) j.rotation.x = side * swing * (1 - g.air) + g.air * side * 0.5
      for (const { j, side } of limbs.arms) { j.rotation.x = -side * swing - (side > 0 ? g.act * 2 : 0); j.rotation.z = side * (0.12 + g.air * 1.4) }
      for (const { j, side } of limbs.wings) if (!VEHICLES.has(kind)) j.rotation.z = side * (Math.sin(g.t * (6 + g.go * 8)) * (0.25 + 0.5 * Math.max(g.go, g.air)))
      limbs.tail.forEach((j, i) => { j.rotation.y = Math.sin(g.t * 3 + g.walk * 0.6 - i * 0.6) * (0.12 + 0.2 * g.go) })
      for (const w of limbs.wheels) w.rotation.x = -g.roll / 0.36
      for (const h of limbs.front) h.rotation.y = -g.steer * 0.45
      if (limbs.blob) { const s = Math.sin(g.t * 4 + g.walk) * (0.05 + 0.1 * g.go) * b - g.act * 0.3; limbs.blob.scale.set(W * (1 - s * 0.5), 0.85 * T * (1 + s), L * (1 - s * 0.5)) }
      inner.position.y = limbs.wheels.length ? 0 : Math.abs(Math.sin(g.walk)) * 0.06 * g.go * b * (1 - g.air) + (kind === 'boat' ? Math.sin(g.t * 1.5) * 0.05 : 0)
      inner.position.z = me.arms ? 0 : -g.act * 0.25
      if (limbs.head) limbs.head.rotation.x = Math.sin(g.t * 1.5) * 0.04 + g.act * 0.3
    },
  })
}
/**
 * The same bodies, drawn flat. `view` is 'side' (facing right, feet at 0) or
 * 'top' (facing up). Draw it inside stage.at(thing, (pen) => rig.draw(pen)).
 */
export function rig2d(options) {
  const { view = 'side', ...rest } = typeof options === 'string' ? { preset: options } : options ?? {}
  const kind = rest.preset ?? 'person'
  const me = configure('rigs', SPEC, rest)
  const [L, W, T] = [num(me.long, 1, 0.1, 10), num(me.wide, 1, 0.1, 10), num(me.tall, 1, 0.1, 10)]
  me.now = { t: 0, walk: 0, go: 0, air: 0, act: 0, steer: 0, roll: 0 }
  const oval = (p, x, y, a, b, c, turn = 0) => { p.fillStyle = me[c] ?? c; p.beginPath(); p.ellipse(x, y, Math.max(0, a), Math.max(0, b), turn, 0, 7); p.fill() }
  const limb = (p, x, y, long, turn, thick, c) => { p.strokeStyle = me[c] ?? c; p.lineWidth = thick; p.lineCap = 'round'; p.beginPath(); p.moveTo(x, y); p.lineTo(x + Math.sin(turn) * long, y + Math.cos(turn) * long); p.stroke() }
  const slab = (p, x, y, w, h, r, c) => { p.fillStyle = me[c] ?? c; p.beginPath(); if (p.roundRect) p.roundRect(x - w / 2, y - h / 2, w, h, r); else p.rect(x - w / 2, y - h / 2, w, h); p.fill() }
  return extend(me, {
    kind, view, act() { me.now.act = 1 },
    animate: (dt, how = {}) => gait(me, clamp(num(dt), 0, 0.1), how),
    /** Hooks for extras: under and over are drawn before and after the body. */
    draw(p, { under, over } = {}) {
      const g = me.now, n = clamp(Math.round(num(me.legs)), 0, 12), wings = num(me.wings, 0, 0, 10), tail = num(me.tail, 0, 0, 12), swing = Math.sin(g.walk) * 0.7 * g.go
      p.save(); p.scale(num(me.size, 1, 0.01, 50), num(me.size, 1, 0.01, 50)); under?.(p, g)
      // With no arms to swing, it lunges.
      if (!me.arms && g.act) p.translate(view === 'side' ? g.act * 0.25 : 0, view === 'side' ? 0 : -g.act * 0.25)
      const flap = Math.sin(g.t * (6 + g.go * 8)) * (0.3 + 0.4 * Math.max(g.go, g.air)), ride = VEHICLES.has(kind) || me.wheels
      if (view === 'top') {
        if (wings) for (const s of [-1, 1]) slab(p, s * (0.25 * W + wings * 0.4 * (ride ? 1 : 1 - Math.abs(flap) * 0.5)), 0, wings * 0.8 * (ride ? 1 : 1 - Math.abs(flap) * 0.5), 0.5, 0.1, 'second')
        if (me.wheels) for (let i = 0; i < me.wheels && i < 12; i++) slab(p, me.wheels > 2 ? (i % 2 ? 1 : -1) * W * 0.5 : 0, (me.wheels > 2 ? Math.floor(i / 2) / (Math.ceil(me.wheels / 2) - 1) - 0.5 : i - 0.5) * L * 0.68, 0.22, 0.5, 0.06, 'dark')
        if (ride) { slab(p, 0, 0, W, L, kind === 'boat' || kind === 'plane' || kind === 'rocket' ? W / 2 : 0.2, 'body'); slab(p, 0, L * 0.06, W * 0.72, L * 0.36, 0.12, 'dark') }
        else {
          for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1; oval(p, s * (n > 4 ? 0.5 : 0.2) * W, (n > 2 ? (Math.floor(i / 2) / (Math.ceil(n / 2) - 1) - 0.5) * L * 0.7 : 0) + (i % 4 < 2 ? s : -s) * swing * 0.3, n > 4 ? 0.2 : 0.1, 0.13, 'dark') }
          for (let i = Math.round(tail * 3); i > 0; i--) oval(p, Math.sin(g.t * 3 - i * 0.6) * 0.08 * i * 0.5, 0.3 * L + i * 0.17, 0.16 * (1 - i / (tail * 3 + 2)), 0.16, 'body')
          oval(p, 0, 0, 0.42 * W, 0.34 * L, 'body'); if (me.arms) for (const s of [-1, 1]) oval(p, s * 0.45 * W, -0.1 - s * swing * 0.3 - (s > 0 ? g.act * 0.4 : 0), 0.12, 0.12, 'skin')
          if (me.head) { const y = L > 1.2 ? -0.38 * L : 0; oval(p, 0, y, 0.27 * me.head, 0.27 * me.head, 'skin'); for (const s of [-1, 1]) oval(p, s * 0.1, y - 0.17 * me.head, 0.045, 0.045, 'eyes') }
        }
      } else if (ride) {
        const r = 0.36, lift = me.wheels ? r : 0.1
        if (kind === 'boat') { p.fillStyle = me.second; p.beginPath(); p.moveTo(-L / 2, -0.6); p.lineTo(L / 2 + 0.2, -0.6); p.lineTo(L * 0.35, 0); p.lineTo(-L * 0.4, 0); p.fill(); slab(p, -0.1, -0.9, L * 0.4, 0.6, 0.08, 'body'); slab(p, -0.05, -0.95, L * 0.25, 0.25, 0.05, 'dark') }
        else if (kind === 'plane' || kind === 'rocket') { slab(p, 0, -0.7, L, W, W / 2, 'body'); slab(p, -L * 0.42, -1.1, 0.4, 0.7, 0.05, 'second'); oval(p, L * 0.2, -0.85, 0.28, 0.2, 'dark'); slab(p, 0, -0.65, wings * 0.4, 0.14, 0.06, 'second') }
        else { slab(p, 0, -lift - 0.28 * T, L, 0.5 * T, 0.15, 'body'); if (kind !== 'bike') { slab(p, -L * 0.06, -lift - 0.68 * T, L * 0.5, 0.45 * T, 0.12, 'body'); slab(p, -L * 0.06, -lift - 0.68 * T, L * 0.42, 0.26 * T, 0.06, 'dark') } oval(p, L * 0.49, -lift - 0.3 * T, 0.07, 0.09, '#fff7cc') }
        const pairs = kind === 'bike' ? 2 : Math.ceil(num(me.wheels) / 2)
        for (let i = 0; i < pairs; i++) { const x = (pairs > 1 ? i / (pairs - 1) - 0.5 : 0) * L * 0.66; oval(p, x, -r, r, r, 'dark'); oval(p, x, -r, r * 0.5, r * 0.5, '#dddddd'); limb(p, x, -r, r * 0.8, -g.roll / r, 0.06, 'dark') }
      } else if (kind === 'slime' || kind === 'ghost') {
        const s = Math.sin(g.t * 4 + g.walk) * (0.05 + 0.1 * g.go) - g.act * 0.35, h = (kind === 'ghost' ? 1.8 : 1.05) * T * (1 + s), w = 0.65 * W * (1 - s * 0.6)
        p.fillStyle = me.body; p.beginPath(); p.moveTo(-w, 0); p.bezierCurveTo(-w, -h * 1.32, w, -h * 1.32, w, 0); p.fill()
        for (const x of [0.08, 0.38]) { oval(p, x * W, -h * 0.6, 0.12, 0.14, '#ffffff'); oval(p, x * W + 0.03, -h * 0.6, 0.06, 0.07, 'eyes') }
      } else {
        const up = n > 2 || L > 1.2, leg = (n ? 0.65 : 0.3) * T, y = -leg - (up ? 0.28 : 0.45 * T) - Math.abs(Math.sin(g.walk)) * 0.06 * g.go
        for (let i = Math.round(tail * 3); i > 0; i--) oval(p, -0.3 * L - i * 0.16, y + 0.05 + Math.sin(g.t * 3 - i * 0.5) * 0.03 * i, 0.16 * (1 - i / (tail * 3 + 2)) + 0.03, 0.12, 'body')
        if (me.arms) limb(p, up ? 0.2 : 0, y - 0.25 * T, 0.5, swing - g.air * 1.5, 0.15, 'dark')
        for (let i = 0; i < n; i++) limb(p, n > 2 ? (Math.floor(i / 2) / (Math.ceil(n / 2) - 1) - 0.5) * L * 0.7 : 0, -leg, leg * 0.9, ((i + Math.floor(i / 2)) % 2 ? 1 : -1) * (swing + g.air * 0.5), n > 4 ? 0.09 : 0.17, n > 2 ? 'body' : 'dark')
        if (up) oval(p, 0, y, 0.45 * L, 0.3 * W, 'body'); else slab(p, 0, y, 0.58 * W, 0.95 * T, 0.27, 'body')
        if (wings) { p.save(); p.translate(-0.05, y - 0.1); p.rotate(flap); oval(p, -wings * 0.3, -wings * 0.15, wings * 0.42, 0.18, 'second', 0.4); p.restore() }
        const [hx, hy, h] = [up ? 0.45 * L + 0.05 : 0.03, up ? y - 0.25 : y - 0.7 * T, num(me.head, 1, 0, 4)]
        if (h) { if (kind === 'dog' || kind === 'cat') slab(p, hx - 0.12, hy - 0.32, 0.16, 0.3, 0.06, 'body'); oval(p, hx, hy, 0.33 * h, 0.33 * h, 'skin'); if (kind === 'bird') oval(p, hx + 0.38, hy + 0.04, 0.16, 0.07, '#ff9f1c'); if (kind === 'dinosaur' || kind === 'dragon' || kind === 'dog') oval(p, hx + 0.3 * h, hy + 0.08, 0.22 * h, 0.14 * h, 'skin'); for (const x of [0.06, 0.2]) oval(p, hx + x * h, hy - 0.05, 0.05 * h, 0.07 * h, 'eyes') }
        if (me.arms) { const a = -swing + g.air * 1.8 + g.act * 1.8; limb(p, up ? 0.25 : 0, y - 0.25 * T, 0.48, a, 0.15, 'body'); oval(p, (up ? 0.25 : 0) + Math.sin(a) * 0.5, y - 0.25 * T + Math.cos(a) * 0.5, 0.09, 0.09, 'skin') }
      }
      over?.(p, g); p.restore()
    },
  })
}
rig3d.spec = rig2d.spec = SPEC
