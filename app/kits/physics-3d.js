// Things that fall, tumble, roll and crash in 3D. It's a big download, so use
// it only when things really have to tumble.
import RAPIER from '@dimforge/rapier3d-compat'
import { clamp, configure, extend, num } from 'kits/core'
const SPEC = {
  settings: { gravity: 10, bounce: 0.2, friction: 0.7, floor: 0, most: 300, slow: 1 },
  presets: { normal: {}, moon: { gravity: 1.7 }, space: { gravity: 0, floor: null }, bouncy: { bounce: 0.9 }, ice: { friction: 0.02 }, heavy: { gravity: 25 } },
  hooks: ['onHit', 'onBreak'],
}
/** It has to be waited for: const world = await physics3d(). */
export async function physics3d(options) {
  const me = configure('physics-3d', SPEC, options)
  // Its own loader warns about how it's called. That isn't a problem with the game.
  const warn = console.warn; console.warn = () => {}
  try { await RAPIER.init() } finally { console.warn = warn }
  const world = new RAPIER.World({ x: 0, y: -num(me.gravity), z: 0 })
  const events = new RAPIER.EventQueue(true)
  const things = new Map()
  let spare = 0
  extend(me, {
    world, RAPIER, get things() { return [...things.values()] },
    /** mesh is moved along with it. shape: box { w, h, d }, ball { r }, cylinder { r, h }, or 'mesh' for the exact shape of something that stays still. */
    add({ mesh = null, shape, w = 1, h = 1, d = 1, r, x, y, z, still = false, moved = false, bounce = me.bounce, friction = me.friction, heavy = 1, breaks = 0, kind, ...own }) {
      if (things.size >= num(me.most, 300, 1, 2000)) return null
      const at = [num(x ?? mesh?.position.x), num(y ?? mesh?.position.y), num(z ?? mesh?.position.z)]
      const desc = (still ? RAPIER.RigidBodyDesc.fixed() : moved ? RAPIER.RigidBodyDesc.kinematicPositionBased() : RAPIER.RigidBodyDesc.dynamic()).setTranslation(...at)
      if (mesh) desc.setRotation({ x: mesh.quaternion.x, y: mesh.quaternion.y, z: mesh.quaternion.z, w: mesh.quaternion.w })
      const body = world.createRigidBody(desc), kinds = shape ?? (r !== undefined ? 'ball' : 'box'), half = (v) => num(v, 1, 0.02, 1000) / 2
      let c
      if (kinds === 'mesh') { const g = mesh.geometry, p = new Float32Array(g.attributes.position.array); for (let i = 0; i < p.length; i += 3) { p[i] *= mesh.scale.x; p[i + 1] *= mesh.scale.y; p[i + 2] *= mesh.scale.z } c = RAPIER.ColliderDesc.trimesh(p, g.index ? new Uint32Array(g.index.array) : Uint32Array.from({ length: p.length / 3 }, (_, i) => i)) }
      else c = kinds === 'ball' ? RAPIER.ColliderDesc.ball(num(r, 0.5, 0.02, 500)) : kinds === 'cylinder' ? RAPIER.ColliderDesc.cylinder(half(h), num(r, 0.5, 0.02)) : RAPIER.ColliderDesc.cuboid(half(w), half(h), half(d))
      const collider = world.createCollider(c.setRestitution(num(bounce, 0, 0, 1)).setFriction(num(friction, 0.7, 0, 10)).setDensity(num(heavy, 1, 0.01, 1000)).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), body)
      const t = {
        ...own, kind, mesh, body, collider, w, h, d, r, breaks, still, last: 0,
        get x() { return body.translation().x }, get y() { return body.translation().y }, get z() { return body.translation().z },
        get speed() { const v = body.linvel(); return Math.hypot(v.x, v.y, v.z) },
        setSpeed(a = 0, b = 0, e = 0) { body.setLinvel({ x: num(a, 0, -300, 300), y: num(b, 0, -300, 300), z: num(e, 0, -300, 300) }, true) },
        push(a = 0, b = 0, e = 0) { const v = body.linvel(); t.setSpeed(v.x + num(a), v.y + num(b), v.z + num(e)) },
        spin(a = 0, b = 0, e = 0) { body.setAngvel({ x: num(a), y: num(b), z: num(e) }, true) },
        moveTo(a, b, e) { const p = { x: num(a), y: num(b), z: num(e) }; if (moved) body.setNextKinematicTranslation(p); else body.setTranslation(p, true) },
        remove() { if (!things.delete(collider.handle)) return; world.removeRigidBody(body); mesh?.removeFromParent() },
      }
      things.set(collider.handle, t); return t
    },
    /** Joins two things at a place on each: a hinge with an axis, or a ball joint without. */
    join(a, b, at = [0, 0, 0], to = [0, 0, 0], axis) { const v = ([x, y, z]) => ({ x, y, z }); return world.createImpulseJoint(axis ? RAPIER.JointData.revolute(v(at), v(to), v(axis)) : RAPIER.JointData.spherical(v(at), v(to)), a.body, b.body, true) },
    explode(at, power = 12, radius = 6) { for (const t of me.things) { if (t.still) continue; const [dx, dy, dz] = [t.x - at.x, t.y - at.y, t.z - at.z], far = Math.hypot(dx, dy, dz); if (far < radius) { const k = num(power) * (1 - far / radius) / Math.max(0.3, far); t.push(dx * k, dy * k + num(power) * 0.25, dz * k) } } },
    get still() { return me.things.every((t) => t.still || t.speed < 0.15) },
    update(dt) {
      world.gravity = { x: 0, y: -num(me.gravity, 10, -500, 500), z: 0 }
      spare += clamp(num(dt), 0, 0.1) * num(me.slow, 1, 0, 3)
      while (spare >= 1 / 60) {
        spare -= 1 / 60; for (const t of things.values()) t.last = t.speed
        world.timestep = 1 / 60; world.step(events)
        const hits = []
        events.drainCollisionEvents((p, q, start) => { if (start && things.has(p) && things.has(q)) hits.push([things.get(p), things.get(q)]) })
        for (const [a, b] of hits) { const hard = Math.max(a.last, b.last); me.onHit?.(a, b, hard); for (const t of [a, b]) if (t.breaks && hard > t.breaks && things.has(t.collider.handle)) { me.onBreak?.(t); t.remove() } }
      }
      for (const t of me.things) { if (t.y < -100) { t.remove(); continue } if (t.mesh) { const p = t.body.translation(), q = t.body.rotation(); t.mesh.position.set(p.x, p.y, p.z); t.mesh.quaternion.set(q.x, q.y, q.z, q.w) } }
    },
  })
  if (me.floor !== null) me.add({ kind: 'floor', still: true, w: 900, h: 2, d: 900, x: 0, y: num(me.floor) - 1, z: 0 })
  return me
}
physics3d.spec = SPEC
