// Riding slopes, seen from the side: skating, skiing, surfing, tricks and grinding.
import { angleGap, clamp, configure, ease, extend, heightAt, num, steps } from 'kits/core'
const SPEC = {
  settings: { x: 0, y: 0, speed: 0, push: 0, lean: 0, jump: false, ground: 0, rails: [], gravity: 16, power: 8, topSpeed: 22, slowest: 0, drag: 0.08, brake: 0, jumpPower: 7, spin: 6, spinSettle: 3, crashAngle: 0.9, points: { spin: 100, grind: 50, air: 10 }, active: true },
  presets: { skateboard: {}, ski: { drag: 0.02, power: 3, topSpeed: 34, slowest: 4 }, snowboard: { drag: 0.03, power: 2, topSpeed: 30, slowest: 3, spin: 7 }, surf: { slowest: 5, topSpeed: 18, spin: 5, jumpPower: 6 }, bmx: { power: 12, spin: 5, topSpeed: 18, jumpPower: 8 }, sledge: { spin: 2, jumpPower: 3, power: 0, drag: 0.01, crashAngle: 1.4 }, marble: { power: 5, jumpPower: 5, spin: 0, crashAngle: 9 } },
  hooks: ['onJump', 'onLand', 'onCrash', 'onTrick', 'onGrind'],
}
export function ride(options) {
  const me = configure('ride', SPEC, options)
  const slope = (x) => Math.atan2(heightAt(me.ground, x + 0.3, 0) - heightAt(me.ground, x - 0.3, 0), 0.6)
  let spun = 0, air = 0, held = false, ground = 0
  extend(me, {
    vx: num(me.speed), vy: 0, angle: 0, onGround: true, rail: null, trick: 0, score: 0, crashed: 0,
    reset(x = 0) { extend(me, { x, y: heightAt(me.ground, x, 0), vx: 0, vy: 0, angle: 0, onGround: true, rail: null, crashed: 0, trick: 0 }) },
    update(seconds) { steps(seconds, (dt) => { if (me.active) step(dt) }, 1 / 120) },
  })
  function step(dt) {
    me.crashed = Math.max(0, me.crashed - dt)
    const tap = me.jump && !held; held = !!me.jump
    const riding = me.onGround || me.rail
    if (riding) {
      const a = me.rail ? Math.atan2(me.rail.y2 - me.rail.y1, me.rail.x2 - me.rail.x1) : slope(me.x)
      let v = me.vx * Math.cos(a) + me.vy * Math.sin(a)
      v += (num(me.push, 0, -1, 1) * (me.crashed ? 0 : num(me.power)) - Math.sin(a) * num(me.gravity)) * dt
      v *= Math.exp(-(num(me.drag, 0, 0) + num(me.brake, 0, 0, 1) * 3 + (me.crashed ? 3 : 0)) * dt)
      if (v >= 0 && !me.crashed) v = Math.max(v, num(me.slowest)); v = clamp(v, -num(me.topSpeed, 22, 0, 200), num(me.topSpeed, 22, 0, 200))
      me.speed = v; me.vx = Math.cos(a) * v; me.vy = Math.sin(a) * v; me.angle += angleGap(me.angle, a) * ease(20, dt)
      me.x += me.vx * dt
      if (me.rail) { const r = me.rail, t = (me.x - r.x1) / (r.x2 - r.x1 || 1); me.y = r.y1 + (r.y2 - r.y1) * t; ground += dt; if (t < 0 || t > 1) { off(); add('grind', ground) } }
      else {
        const h = heightAt(me.ground, me.x, 0), next = me.y + me.vy * dt
        // Over the top of a ramp, it takes off.
        if (h < next - 0.02 - Math.abs(v) * dt * 0.15 && v ** 2 > num(me.gravity) * 0.8) { me.y = next; off() } else me.y = h
      }
      if (tap && !me.crashed) { const was = me.rail; me.vy += num(me.jumpPower); off(); if (was) add('grind', ground); me.onJump?.() }
      return
    }
    air += dt; me.vy -= num(me.gravity) * dt; me.x += me.vx * dt; me.y += me.vy * dt
    const turn = -num(me.lean, 0, -1, 1) * num(me.spin) * dt; me.angle += turn; spun += turn
    if (!me.lean) me.angle += angleGap(me.angle, slope(me.x)) * ease(num(me.spinSettle), dt)
    if (me.vy < 0) for (const r of me.rails) { const t = (me.x - r.x1) / (r.x2 - r.x1 || 1); if (t >= 0 && t <= 1) { const y = r.y1 + (r.y2 - r.y1) * t; if (me.y <= y && me.y > y - 0.5) { me.y = y; me.rail = r; ground = 0; land(true); me.onGrind?.(r); return } } }
    const h = heightAt(me.ground, me.x, 0)
    if (me.y <= h) { me.y = h; me.onGround = true; land(Math.abs(angleGap(me.angle, slope(me.x))) < num(me.crashAngle, 0.9)) }
  }
  const off = () => { me.onGround = false; me.rail = null; spun = 0; air = 0 }
  const add = (what, much) => { const p = Math.round(num(me.points[what]) * much); if (p > 0) { me.score += p; me.trick = p; me.onTrick?.(what, p) } }
  function land(ok) { const turns = Math.round(Math.abs(spun) / (Math.PI * 2)); if (ok) { if (turns) add('spin', turns * turns); if (air > 1) add('air', air); me.onLand?.(air, turns) } else { me.crashed = 1; me.vx *= 0.3; me.vy = 0; me.onCrash?.() } }
  me.y = Math.max(num(me.y), heightAt(me.ground, me.x, 0)); me.onGround = me.y <= heightAt(me.ground, me.x, 0) + 0.01
  return me
}
ride.spec = SPEC
