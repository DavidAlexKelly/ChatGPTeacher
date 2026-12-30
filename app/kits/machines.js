// Gears, levers, belts, conveyors, wires and switches that work each other.
import { TAU, clamp, configure, extend, num } from 'kits/core'
const SPEC = { settings: { speed: 1, jam: true }, presets: { normal: {}, slow: { speed: 0.3 }, frictionless: { jam: false } }, hooks: ['onJam', 'onChange', 'onFall'] }
export function machines(options) {
  const me = configure('machines', SPEC, options)
  let signals = ''
  extend(me, {
    parts: [], links: [], jammed: false,
    /**
     * gear { x, y, teeth }, motor { x, y, turns } (turns each second), pulley { r }, crank { r },
     * conveyor { x, y, w, speed }, lever { x, y, w }, domino { x, y, h },
     * button, switch, lamp, door, gate { logic: and/or/not/xor }, timer { every }, sensor { check }.
     */
    add(kind, about = {}) { const p = { kind, x: 0, y: 0, teeth: 12, turns: 0, angle: 0, on: false, w: 4, tilt: 0, loads: [], fallen: 0, ...about }; if (p.r === undefined) p.r = kind === 'gear' ? num(p.teeth, 12, 3, 200) * 0.08 : 0.5; me.parts.push(p); return p },
    /** Teeth mesh and turn the other way. 'belt' and 'axle' turn the same way. 'wire' carries on and off. */
    link(a, b, by = b.kind === 'gear' && a.kind === 'gear' ? 'teeth' : 'axle') { me.links.push({ a, b, by }); return b },
    /** Links gears that touch, by where they are. */
    mesh() { const g = me.parts.filter((p) => p.kind === 'gear'); g.forEach((a, i) => g.slice(i + 1).forEach((b) => { const far = Math.hypot(a.x - b.x, a.y - b.y); if (Math.abs(far - a.r - b.r) < 0.15 * Math.min(a.r, b.r) + 0.05 && !me.links.some((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a))) me.link(a, b, 'teeth') })) },
    press(p, on = p.kind === 'switch' ? !p.on : true) { p.on = !!on },
    /** Puts a weight on a lever. at is -1 to 1 from its middle. */
    load(lever, at, weight = 1) { const l = { at: clamp(num(at), -1, 1), weight: num(weight, 1) }; lever.loads.push(l); return l },
    /** Knocks the first one, and the others follow if they're close enough. */
    knock(domino, way = 1) { if (!domino.fallen) { domino.fallen = 0.001; domino.way = way } },
    /** Moves things that are on conveyors. Each needs x and y, with y its bottom. */
    carry(things, dt) { for (const t of things) for (const c of me.parts) if (c.kind === 'conveyor' && Math.abs(t.x - c.x) < num(c.w) / 2 && Math.abs(num(t.y) - c.y) < 0.35) t.x += num(c.speed, 1) * (c.wired ? Number(c.on) : 1) * num(me.speed, 1) * dt },
    update(seconds) {
      const dt = clamp(num(seconds), 0, 0.1) * num(me.speed, 1, 0, 50)
      // How fast each turns spreads out from the motors.
      const turns = new Map(me.parts.filter((p) => p.kind === 'motor' && !(p.wired && !p.on)).map((p) => [p, num(p.turns, 1)])), todo = [...turns.keys()]
      let jam = false
      while (todo.length) { const p = todo.pop(); for (const l of me.links) { if (l.by === 'wire' || (l.a !== p && l.b !== p)) continue; const q = l.a === p ? l.b : l.a, size = (o) => (o.kind === 'gear' && l.by === 'teeth' ? num(o.teeth, 12, 1) : num(o.r, 1, 0.01)), t = l.by === 'axle' ? turns.get(p) : turns.get(p) * size(p) / size(q) * (l.by === 'teeth' ? -1 : 1); if (!turns.has(q)) { turns.set(q, t); todo.push(q) } else if (Math.abs(turns.get(q) - t) > 0.01) jam = true } }
      if (jam && !me.jammed) me.onJam?.()
      me.jammed = jam
      for (const p of me.parts) { if (['gear', 'motor', 'pulley', 'crank'].includes(p.kind)) { p.now = jam && me.jam ? 0 : turns.get(p) ?? 0; p.angle = (p.angle + p.now * TAU * dt) % TAU } if (p.kind === 'crank') { p.px = p.x + Math.cos(p.angle) * p.r; p.py = p.y + Math.sin(p.angle) * p.r }
        if (p.kind === 'lever') { const turn = p.loads.reduce((s, l) => s + l.at * l.weight, 0), want = clamp(turn * 0.4, -0.45, 0.45); p.tilt += (want - p.tilt) * (1 - Math.exp(-4 * dt)); p.balanced = Math.abs(turn) < 0.01 }
        if (p.kind === 'domino' && p.fallen) { const was = p.fallen; p.fallen = Math.min(1, p.fallen + dt * (0.6 + p.fallen * 5)); if (was < 1 && p.fallen >= 1) me.onFall?.(p); if (p.fallen > 0.45) for (const q of me.parts) if (q.kind === 'domino' && !q.fallen && (q.x - p.x) * p.way > 0 && Math.abs(q.x - p.x) < num(p.h, 1) * 0.95 && Math.abs(q.y - p.y) < 0.5) me.knock(q, p.way) }
        if (p.kind === 'timer') { p.t = num(p.t) + dt; const e = num(p.every, 1, 0.05); p.on = p.t % (e * 2) >= e } if (p.kind === 'sensor') p.on = !!p.check?.(p) }
      // On and off go along wires. A few rounds settles most circuits.
      for (let i = 0; i < 8; i++) for (const p of me.parts) { const ins = me.links.filter((l) => l.by === 'wire' && l.b === p).map((l) => l.a.on); if (!ins.length) continue; p.wired = true; p.on = p.logic === 'and' ? ins.every(Boolean) : p.logic === 'not' ? !ins[0] : p.logic === 'xor' ? ins.filter(Boolean).length % 2 === 1 : ins.some(Boolean) }
      const now = me.parts.map((p) => Number(p.on)).join(''); if (now !== signals) { if (signals) me.onChange?.(); signals = now }
      for (const p of me.parts) if (p.kind === 'door') p.open = num(p.open) + (Number(p.on) - num(p.open)) * (1 - Math.exp(-6 * dt))
    },
    /** Draws them on a stage from kits/stage-2d. */
    draw(stage) { for (const p of me.parts) { const c = p.color ?? { gear: '#f4a261', motor: '#e63946', lamp: p.on ? '#ffe066' : '#555', button: p.on ? '#8ac926' : '#e63946', switch: p.on ? '#8ac926' : '#777', door: '#8d6e63' }[p.kind] ?? '#adb5bd'
      if (p.kind === 'gear') stage.at(p, (n) => { n.rotate(-p.angle); n.fillStyle = c; n.beginPath(); const t = clamp(Math.round(p.teeth), 3, 200); for (let i = 0; i < t * 4; i++) { const r = p.r + (i % 4 < 2 ? 0.1 : -0.1), a = i / (t * 4) * TAU; n.lineTo(Math.cos(a) * r, Math.sin(a) * r) } n.fill(); n.fillStyle = '#0005'; n.fillRect(-0.06, -p.r * 0.7, 0.12, p.r * 0.7) })
      else if (p.kind === 'lever') stage.at(p, (n) => { n.fillStyle = '#555'; n.beginPath(); n.moveTo(0, 0); n.lineTo(-0.4, 0.8); n.lineTo(0.4, 0.8); n.fill(); n.rotate(p.tilt); n.fillStyle = c; n.fillRect(-p.w / 2, -0.12, p.w, 0.2); for (const l of p.loads) { const s = 0.3 + Math.cbrt(Math.abs(l.weight)) * 0.25; n.fillRect(l.at * p.w / 2 - s / 2, -0.12 - s, s, s) } })
      else if (p.kind === 'domino') stage.at(p, (n) => { const h = num(p.h, 1); n.rotate(p.fallen ? p.way * p.fallen ** 2 * 1.25 : 0); n.fillStyle = c; n.fillRect(-0.1, -h, 0.2, h) })
      else if (p.kind === 'conveyor') stage.box({ ...p, y: p.y - 0.15, h: 0.3 }, c, { round: 0.15 }); else if (p.kind === 'door') stage.box({ ...p, w: 0.4, h: num(p.h, 3) * (1 - num(p.open)), y: p.y + num(p.h, 3) * (1 + num(p.open)) / 2 }, c); else { stage.circle(p, p.r, c); if (p.now !== undefined) stage.at(p, (n) => { n.rotate(-p.angle); n.fillStyle = '#0006'; n.fillRect(-0.05, -p.r, 0.1, p.r) }) } } },
  })
  return me
}
machines.spec = SPEC
