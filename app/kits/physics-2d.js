// Things that fall, stack, roll, swing and break, seen from the side. y is up, in metres.
import Matter from 'matter-js'
import { clamp, configure, extend, num } from 'kits/core'
const { Engine, Bodies, Body, Composite, Constraint, Events, Query } = Matter
const S = 50 // Matter likes sizes in dots.
const SPEC = {
  settings: { gravity: 10, bounce: 0.2, friction: 0.4, floor: 0, walls: null, most: 250, slow: 1 },
  presets: { normal: {}, moon: { gravity: 1.7 }, space: { gravity: 0, floor: null }, ice: { friction: 0.01 }, bouncy: { bounce: 0.9 }, sticky: { friction: 2, bounce: 0 }, topDown: { gravity: 0, floor: null, friction: 0.1 } },
  hooks: ['onHit', 'onBreak'],
}
export function physics2d(options) {
  const me = configure('physics-2d', SPEC, options)
  const engine = Engine.create({ enableSleeping: false })
  const things = new Map()
  const joints = new Set()
  function put(body, about) {
    const t = {
      kind: about.kind ?? about.shape, ...about, body,
      get x() { return body.position.x / S }, get y() { return -body.position.y / S }, get angle() { return -body.angle }, get speed() { return body.speed * 60 / S }, get vx() { return body.velocity.x * 60 / S }, get vy() { return -body.velocity.y * 60 / S },
      moveTo(x, y, angle) { Body.setPosition(body, { x: num(x) * S, y: -num(y) * S }); if (angle !== undefined) Body.setAngle(body, -angle) },
      /** Metres a second. */
      setSpeed(x, y) { Body.setVelocity(body, { x: num(x, 0, -200, 200) * S / 60, y: -num(y, 0, -200, 200) * S / 60 }) },
      push(x, y) { t.setSpeed(t.vx + num(x), t.vy + num(y)) },
      spin(much) { Body.setAngularVelocity(body, -num(much, 0, -100, 100) / 60) },
      hold(yes = true) { Body.setStatic(body, yes) },
      remove() { things.delete(body.id); Composite.remove(engine.world, body); for (const j of joints) if (j.a === t || j.b === t) j.cut() },
    }
    things.set(body.id, t); Composite.add(engine.world, body)
    return t
  }
  extend(me, {
    engine, joints, get things() { return [...things.values()] },
    /** shape: box { w, h }, ball { r }, or points [[x, y], …]. still, bounce, friction, heavy, breaks (the hit it takes), kind, and anything of your own. */
    add(about) {
      if (things.size >= num(me.most, 250, 1, 1000)) return null
      const { x = 0, y = 0, w = 1, h = 1, r, points, angle = 0, still = false, bounce = me.bounce, friction = me.friction, heavy = 1, sensor = false } = about
      const o = { isStatic: still, isSensor: sensor, restitution: num(bounce, 0, 0, 1), friction: num(friction, 0.4, 0, 5), density: 0.001 * num(heavy, 1, 0.01, 100), angle: -num(angle) }, at = [num(x) * S, -num(y) * S]
      const body = points ? Bodies.fromVertices(...at, [points.map(([a, b]) => ({ x: a * S, y: -b * S }))], o) : r !== undefined ? Bodies.circle(...at, num(r, 0.5, 0.05, 100) * S, o) : Bodies.rectangle(...at, num(w, 1, 0.05, 500) * S, num(h, 1, 0.05, 500) * S, o)
      return put(body, { shape: points ? 'points' : r !== undefined ? 'ball' : 'box', w, h, r, ...about, kind: about.kind })
    },
    /** Joins two things, or one to a place { x, y }. stretch 0 is a rod, 1 is elastic. */
    join(a, b, { long, stretch = 0, breaks = 0, at = [0, 0], to = [0, 0] } = {}) {
      const c = Constraint.create({ bodyA: a.body, pointA: { x: at[0] * S, y: -at[1] * S }, ...(b.body ? { bodyB: b.body, pointB: { x: to[0] * S, y: -to[1] * S } } : { pointB: { x: b.x * S, y: -b.y * S } }), stiffness: clamp(1 - num(stretch), 0.002, 1), damping: 0.05, ...(long !== undefined ? { length: num(long) * S } : {}) })
      const j = { a, b, breaks, c, cut() { Composite.remove(engine.world, c); joints.delete(j) } }
      joints.add(j); Composite.add(engine.world, c); return j
    },
    /** A chain of small pieces from one place to another. Gives back the pieces. */
    rope(from, to, pieces = 8, about = {}) { const n = clamp(Math.round(num(pieces, 8)), 2, 40), out = []; for (let i = 0; i < n; i++) { const t = i / (n - 1), p = me.add({ r: 0.12, kind: 'rope', ...about, x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }); if (!p) break; if (i) me.join(out[i - 1], p); out.push(p) } if (out[0]) me.join(out[0], from.body ? from : { x: from.x, y: from.y }, { long: 0 }); if (to.body && out.at(-1)) me.join(out.at(-1), to, { long: 0.1 }); return out },
    /** A floppy person. Gives back { head, body, … }. */
    ragdoll(x, y, size = 1, about = {}) { const k = num(size, 1, 0.2, 5), p = (n, dx, dy, w, h, r) => me.add({ kind: n, ...about, x: x + dx * k, y: y + dy * k, w: w * k, h: h * k, r: r && r * k }); const b = { body: p('body', 0, 1.1, 0.4, 0.7), head: p('head', 0, 1.75, 0, 0, 0.24), left: p('arm', -0.4, 1.2, 0.16, 0.6), right: p('arm', 0.4, 1.2, 0.16, 0.6), leftLeg: p('leg', -0.14, 0.4, 0.18, 0.7), rightLeg: p('leg', 0.14, 0.4, 0.18, 0.7) }; if (Object.values(b).some((v) => !v)) return b; for (const [n, at, to] of [['head', [0, 0.36], [0, -0.26]], ['left', [-0.26, 0.28], [0, 0.28]], ['right', [0.26, 0.28], [0, 0.28]], ['leftLeg', [-0.13, -0.36], [0, 0.33]], ['rightLeg', [0.13, -0.36], [0, 0.33]]]) me.join(b.body, b[n], { at: at.map((v) => v * k), to: to.map((v) => v * k), long: 0.04, stretch: 0.2 }); return b },
    /** Pushes everything near a place away. */
    explode(at, power = 10, radius = 5) { for (const t of me.things) { const [dx, dy] = [t.x - at.x, t.y - at.y], far = Math.hypot(dx, dy); if (far < radius && !t.body.isStatic) { const k = num(power) * (1 - far / radius) / Math.max(0.2, far); t.push(dx * k, dy * k + num(power) * 0.2); if (t.breaks && num(power) * (1 - far / radius) > t.breaks) smash(t) } } },
    at: (p) => { const b = Query.point([...things.values()].map((t) => t.body), { x: p.x * S, y: -p.y * S })[0]; return b ? things.get(b.id) : null },
    get still() { return me.things.every((t) => t.body.isStatic || t.speed < 0.15) },
    clear() { for (const t of me.things) t.remove() },
    update(dt) {
      const time = clamp(num(dt), 0, 0.1) * num(me.slow, 1, 0, 3) * 1000
      engine.gravity.y = num(me.gravity, 10, -500, 500) / 10; engine.gravity.scale = 0.0005
      const n = Math.max(1, Math.ceil(time / 17)); for (let i = 0; i < n && time > 0; i++) Engine.update(engine, time / n)
      for (const j of joints) if (j.breaks) { const b = j.b.body ? j.b : { x: j.b.x, y: j.b.y }; if (Math.abs(Math.hypot(j.a.x - b.x, j.a.y - b.y) - j.c.length / S) > j.breaks) j.cut() }
      for (const t of me.things) if (t.y < -200 || Math.abs(t.x) > 1000) t.remove()
    },
    /** Draws everything on a stage from kits/stage-2d. Colours come from each thing's `color`. */
    draw(stage, paint) { for (const t of me.things) { if (paint?.(t, stage)) continue; const c = t.color ?? '#e07a5f'; if (t.shape === 'ball') { stage.circle(t, t.r, c); stage.at(t, (p) => { p.fillStyle = '#0003'; p.fillRect(-0.03, -t.r, 0.06, t.r) }, { turn: true }) } else if (t.shape === 'points') stage.fill(t.body.vertices.map((v) => ({ x: v.x / S, y: -v.y / S })), c); else stage.box(t, c, { turn: true, round: 0.06 }) } },
  })
  const smash = (t) => { if (!things.has(t.body.id)) return; t.remove(); me.onBreak?.(t); if (t.shape === 'box' && t.w * t.h > 0.3) for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) me.add({ kind: 'bit', color: t.color, x: t.x + sx * t.w / 4, y: t.y + sy * t.h / 4, w: t.w / 2.2, h: t.h / 2.2, angle: t.angle })?.setSpeed(sx * 2, sy * 2 + 1) }
  const later = []
  Events.on(engine, 'collisionStart', (e) => { for (const { bodyA, bodyB } of e.pairs) { const [a, b] = [things.get(bodyA.id ?? 0) ?? things.get(bodyA.parent.id), things.get(bodyB.id) ?? things.get(bodyB.parent.id)]; if (!a || !b) continue; const hard = Math.hypot(bodyA.velocity.x - bodyB.velocity.x, bodyA.velocity.y - bodyB.velocity.y) * 60 / S; later.push([a, b, hard]) } })
  Events.on(engine, 'afterUpdate', () => { for (const [a, b, hard] of later.splice(0)) { me.onHit?.(a, b, hard); for (const t of [a, b]) if (t.breaks && hard > t.breaks) smash(t) } })
  if (me.floor !== null) me.add({ kind: 'floor', still: true, x: 0, y: num(me.floor) - 5, w: 400, h: 10, color: '#6a994e' })
  if (me.walls) for (const x of [-1, 1]) me.add({ kind: 'wall', still: true, x: x * (num(me.walls, 10, 1) + 5), y: 40, w: 10, h: 200, color: '#6a994e' })
  return me
}
physics2d.spec = SPEC
