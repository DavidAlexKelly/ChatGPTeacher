// Seeing and moving through a 3D world as if you were in it: walking, jumping,
// bumping into walls, looking around, aiming. Works with a mouse and keyboard,
// with the keyboard alone, and with touch. How to use it: skills/kits.md.
import { Raycaster, Vector2, Vector3 } from 'three'
import { Capsule } from 'three/addons/math/Capsule.js'
import { Octree } from 'three/addons/math/Octree.js'

const WAYS = { KeyW: 'ahead', ArrowUp: 'ahead', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', KeyD: 'right', ArrowLeft: 'turnLeft', ArrowRight: 'turnRight', Space: 'jump', ShiftLeft: 'run', ShiftRight: 'run', KeyC: 'crouch', ControlLeft: 'crouch' }
const RADIUS = 0.35
/** Is this spot inside a box on the ground: { x, z, w, d }? */
const inside = (p, b) => Math.abs(p.x - (b.x ?? 0)) <= (b.w ?? 1e6) / 2 && Math.abs(p.z - (b.z ?? 0)) <= (b.d ?? 1e6) / 2
const MIDDLE = new Vector2(0, 0)
const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName ?? '')

export function firstPerson({ camera, canvas, world, start = [0, 0, 0], facing = 0, height = 1.7, speed = 6, jump = 8, gravity = 20, fireLabel = '🎯', onFire = null, walkAlone = true,
  // Everything from here is off until it's asked for.
  jumpAlone = true, run = 0, stamina = Infinity, crouch = 0, jumps = 1, fly = false, water = [], ladders = [], swimSpeed = 3, climbSpeed = 3, bob = 0, onJump = null, onLand = null, onSwim = null }) {
  const body = new Capsule(new Vector3(), new Vector3(0, 1, 0), RADIUS)
  const velocity = new Vector3()
  const push = new Vector3()
  const ray = new Raycaster()
  const down = new Set()
  const stick = { id: null, x: 0, y: 0, fromX: 0, fromY: 0 }
  const look = { id: null, x: 0, y: 0 }
  let turn = facing
  let tilt = 0
  let solid
  let grounded = false
  let tall = height
  let used = 0
  let wasDown = false
  let bobbed = 0
  let wet = false
  let puff = stamina

  const player = {
    speed, jump, gravity, onFire, onJump, onLand, onSwim,
    /** How many times as fast they run, and creep. 0 is off. */
    run, crouch,
    /** Seconds of running before a rest, jumps before landing, and flying about with no weight. */
    stamina, jumps, fly,
    /** Boxes { x, z, w, d, y }, with y the top of the water. */
    water,
    /** Boxes { x, z, w, d, y, h } to climb, from y up to y + h. */
    ladders,
    swimSpeed, climbSpeed, bob,
    get running() { return moving('run') }, get crouching() { return tall < height - 0.05 }, get swimming() { return wet }, get climbing() { return !!ladder() },
    get energy() { return puff }, get heading() { return turn }, set heading(v) { turn = Number(v) || 0 },
    /** How they walk when `walkAlone` is off: -1 to 1 each. */
    ahead: 0, across: 0,
    /** Jumps, if they can now. For when `jumpAlone` is off and the game decides. */
    leap() { if (!player.active || player.jump <= 0 || (!grounded && !(used > 0 && used < player.jumps))) return false; hop(); return true },
    /** Is a key, or the same thing by touch, held right now? 'ahead', 'back', 'left', 'right', 'jump', 'run' or 'crouch'. */
    pressing(way) {
      const by = { ahead: -stick.y, back: stick.y, left: -stick.x, right: stick.x }[way] ?? 0
      return player.active && (down.has(way) || by > 0.35)
    },
    /** Set to false for a menu or the end of a game. */
    active: true,
    /** Where their feet are. */
    get position() { return new Vector3(body.start.x, body.start.y - RADIUS, body.start.z) },
    get grounded() { return grounded },
    moveTo(x, y, z) {
      body.start.set(x, y + RADIUS, z)
      body.end.set(x, y + Math.max(tall - RADIUS, RADIUS + 0.01), z)
      velocity.set(0, 0, 0)
      place()
    },
    /** Call this after walls or floors are added, moved or taken away. */
    rebuild() {
      world.updateMatrixWorld(true)
      solid = new Octree()
      solid.fromGraphNode(world)
    },
    /** The nearest of these under the crosshair: { object, point, distance }, or null. */
    aimedAt(objects, reach = 100) {
      camera.updateMatrixWorld()
      ray.setFromCamera(MIDDLE, camera)
      ray.far = reach
      const hit = ray.intersectObjects(objects, true)[0]
      if (!hit) return null
      // A model is made of parts. Give back the whole thing that was listed.
      let object = hit.object
      while (object && !objects.includes(object)) object = object.parent
      return { object, point: hit.point, distance: hit.distance }
    },
    update(seconds) {
      const time = Math.min(seconds || 0, 0.1)
      if (player.active) {
        turn += (Number(down.has('turnLeft')) - Number(down.has('turnRight'))) * 2.2 * time
        for (let i = 0; i < 5; i++) step(time / 5)
        if (body.start.y < -40) player.moveTo(...start)
      }
      place()
    },
    dispose() {
      stop.abort()
      extras.remove()
      if (document.pointerLockElement === canvas) document.exitPointerLock()
    },
  }

  const feet = () => ({ x: body.start.x, y: body.start.y - RADIUS, z: body.start.z })
  const moving = (what) => player[what] > 0 && down.has(what) && !(what === 'run' && (puff <= 0 || tall < height - 0.05))
  const ladder = () => { const f = feet(); return player.ladders.find((l) => inside(f, { x: l.x, z: l.z, w: (l.w ?? 1) + 0.8, d: (l.d ?? 1) + 0.8 }) && f.y >= (l.y ?? 0) - 0.5 && f.y < (l.y ?? 0) + (l.h ?? 3)) }
  const pool = () => { const f = feet(); return player.water.find((w) => inside(f, w) && f.y + tall * 0.55 < (w.y ?? 0)) }
  function crouching(time) {
    const low = Math.max(height * 0.55, RADIUS * 2 + 0.02)
    const want = moving('crouch') && !wet && !player.fly ? low : height
    const next = want < tall ? Math.max(want, tall - time * 5) : Math.min(want, tall + time * 5)
    if (next === tall) return
    const was = body.end.y
    body.end.y = body.start.y - RADIUS + Math.max(next - RADIUS, RADIUS + 0.01)
    const hit = next > tall && solid.capsuleIntersect(body)
    if (hit && hit.normal.y < -0.3) body.end.y = was // Something is overhead.
    else tall = next
  }
  /** Moving with no weight: swimming, climbing or flying. */
  function drift(time, across, ahead, rise, fast, look3) {
    const [s, c, t] = [Math.sin(turn), Math.cos(turn), look3 ? tilt : 0]
    const f = 1 - Math.exp(-6 * time)
    velocity.x += ((across * c - ahead * s * Math.cos(t)) * fast - velocity.x) * f
    velocity.z += ((-across * s - ahead * c * Math.cos(t)) * fast - velocity.z) * f
    velocity.y += ((rise + ahead * Math.sin(t)) * fast - velocity.y) * f
  }
  function hop() { if (grounded) used = 0; velocity.y = player.jump; grounded = false; used++; player.onJump?.(used) }
  function step(time) {
    let across = walkAlone ? Number(down.has('right')) - Number(down.has('left')) + stick.x : player.across
    let ahead = walkAlone ? Number(down.has('ahead')) - Number(down.has('back')) - stick.y : player.ahead
    const size = Math.hypot(across, ahead)
    if (size > 1) { across /= size; ahead /= size }
    crouching(time)
    const run = moving('run') && size > 0.1
    puff = run ? puff - time : Math.min(player.stamina, puff + time * (size > 0.1 ? 0.4 : 0.8))
    if (Number.isNaN(puff)) puff = player.stamina
    const pace = player.speed * (run ? player.run : tall < height - 0.05 ? player.crouch : 1)
    const pressed = down.has('jump') && !wasDown
    wasDown = down.has('jump')
    const rise = Number(down.has('jump')) - Number(down.has('crouch'))
    const before = wet
    wet = !!pool()
    if (wet !== before) player.onSwim?.(wet)
    const rung = ladder()
    const [s, c] = [Math.sin(turn), Math.cos(turn)]
    const grip = 1 - Math.exp(-(grounded ? 14 : 4) * time)
    velocity.x += ((across * c - ahead * s) * pace - velocity.x) * grip
    velocity.z += ((-across * s - ahead * c) * pace - velocity.z) * grip
    if (player.fly) drift(time, across, ahead, rise, pace, true)
    else if (wet) {
      drift(time, across, ahead, rise || 0.12, player.swimSpeed, true)
      // Near the top, a jump is enough to climb out.
      const top = pool()?.y ?? 0
      if (down.has('jump') && feet().y + tall * 0.7 > top) velocity.y = Math.max(velocity.y, player.jump * 0.8)
    } else if (rung) {
      drift(time, across, ahead * 0.35, Math.abs(ahead) > 0.1 ? ahead : rise, player.climbSpeed, false)
      if (Math.abs(ahead) < 0.1 && !rise) velocity.y = 0
    } else {
      if (grounded) used = 0
      if (jumpAlone && player.jump > 0 && ((grounded && down.has('jump')) || (pressed && used > 0 && used < player.jumps))) hop()
      velocity.y = Math.max(-40, velocity.y - player.gravity * time)
    }
    const falling = velocity.y
    const stood = grounded
    body.translate(push.copy(velocity).multiplyScalar(time))
    const hit = solid.capsuleIntersect(body)
    grounded = false
    if (hit) {
      grounded = hit.normal.y > 0.5
      const into = hit.normal.dot(velocity)
      if (into < 0) velocity.addScaledVector(hit.normal, -into)
      body.translate(push.copy(hit.normal).multiplyScalar(hit.depth))
    }
    if (grounded && !stood && falling < -3) player.onLand?.(-falling)
    if (grounded) bobbed += Math.hypot(velocity.x, velocity.z) * time
  }
  function place() {
    camera.position.copy(body.end)
    if (player.bob > 0) camera.position.y += Math.sin(bobbed * 2.2) * 0.05 * player.bob
    camera.rotation.set(tilt, turn, 0, 'YXZ')
  }
  function lookBy(x, y, much) {
    turn -= x * much
    tilt = Math.max(-1.5, Math.min(1.5, tilt - y * much))
  }
  const fire = () => { if (player.active) player.onFire?.() }

  // ---- crosshair and touch buttons ----
  const extras = document.createElement('div')
  extras.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:5;user-select:none;-webkit-user-select:none'
  extras.innerHTML = '<div style="position:absolute;left:50%;top:50%;width:8px;height:8px;margin:-6px;border:2px solid #fff;border-radius:50%;box-shadow:0 0 3px #000"></div>'
  document.body.append(extras)
  const stop = new AbortController()
  const on = (what, name, f) => what.addEventListener(name, f, { signal: stop.signal, passive: false })
  const button = (text, label, right, press, release, up = 24) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = text
    b.setAttribute('aria-label', label)
    b.style.cssText = `position:absolute;right:${right}px;bottom:${up}px;width:68px;height:68px;border-radius:50%;border:2px solid #fff;background:#0006;color:#fff;font-size:28px;pointer-events:auto;touch-action:none`
    on(b, 'pointerdown', (e) => { e.preventDefault(); press() })
    for (const n of ['pointerup', 'pointercancel', 'pointerleave']) on(b, n, release)
    extras.append(b)
  }
  const knob = document.createElement('div')
  knob.style.cssText = 'position:absolute;width:56px;height:56px;margin:-28px;border-radius:50%;background:#fff6;border:2px solid #fff;display:none'
  extras.append(knob)
  let touch = false
  function useTouch() {
    if (touch) return
    touch = true
    if (onFire) button(fireLabel, 'Fire', 24, fire, () => {})
    const held = (way) => [() => down.add(way), () => down.delete(way)]
    const extra = [[run > 0, '💨', 'Run', 'run'], [crouch > 0 || fly || water.length, '⬇', 'Down', 'crouch']]
    let at = onFire ? 108 : 24
    if (jump > 0 || fly || water.length) { button('⬆', 'Jump', at, ...held('jump')); at += 84 }
    // These stay on until they're pressed again, as a thumb is busy walking.
    at = 24
    for (const [wanted, sign, label, way] of extra) if (wanted) { button(sign, label, at, () => (down.has(way) ? down.delete(way) : down.add(way)), () => {}, 108); at += 84 }
  }
  if (matchMedia('(pointer: coarse)').matches) useTouch()

  // ---- controls ----
  canvas.style.touchAction = 'none'
  const locked = () => document.pointerLockElement === canvas
  // Some browsers report big jumps as they take the mouse and keep it in the middle, which would
  // throw the view at the sky. Nobody moves a mouse this far between two frames.
  let took = 0
  on(document, 'pointerlockchange', () => { took = performance.now() })
  on(canvas, 'pointerdown', (e) => {
    if (e.pointerType === 'touch') {
      useTouch()
      if (e.clientX < innerWidth / 2 && stick.id === null) {
        Object.assign(stick, { id: e.pointerId, fromX: e.clientX, fromY: e.clientY })
        Object.assign(knob.style, { display: 'block', left: `${e.clientX}px`, top: `${e.clientY}px` })
      } else if (look.id === null) Object.assign(look, { id: e.pointerId, x: e.clientX, y: e.clientY })
      return
    }
    if (locked()) return fire()
    // Not every browser gives the mouse up. Dragging looks around then.
    Object.assign(look, { id: e.pointerId, x: e.clientX, y: e.clientY })
    if (player.active) try { canvas.requestPointerLock?.()?.catch?.(() => {}) } catch { /* Dragging still works. */ }
    fire()
  })
  on(window, 'pointermove', (e) => {
    if (!player.active) return
    if (locked() && (performance.now() - took < 100 || Math.hypot(e.movementX, e.movementY) > 150)) return
    if (locked()) return lookBy(e.movementX, e.movementY, 0.0022)
    if (e.pointerId === stick.id) {
      const [x, y] = [(e.clientX - stick.fromX) / 45, (e.clientY - stick.fromY) / 45]
      const far = Math.max(1, Math.hypot(x, y))
      stick.x = x / far
      stick.y = y / far
      Object.assign(knob.style, { left: `${stick.fromX + stick.x * 45}px`, top: `${stick.fromY + stick.y * 45}px` })
    } else if (e.pointerId === look.id) {
      lookBy(e.clientX - look.x, e.clientY - look.y, 0.006)
      look.x = e.clientX
      look.y = e.clientY
    }
  })
  const letGo = (e) => {
    if (e.pointerId === stick.id) { Object.assign(stick, { id: null, x: 0, y: 0 }); knob.style.display = 'none' }
    if (e.pointerId === look.id) look.id = null
  }
  on(window, 'pointerup', letGo)
  on(window, 'pointercancel', letGo)
  on(window, 'keydown', (e) => {
    if (typing(e) || !player.active) return
    if (e.code === 'KeyF' || e.code === 'Enter') { if (!e.repeat) fire() }
    else if (WAYS[e.code] && !(e.code === 'ControlLeft' && !player.crouch)) { down.add(WAYS[e.code]); e.preventDefault() }
  })
  on(window, 'keyup', (e) => down.delete(WAYS[e.code]))
  on(window, 'blur', () => { down.clear(); Object.assign(stick, { id: null, x: 0, y: 0 }); knob.style.display = 'none' })

  player.rebuild()
  player.moveTo(...start)
  return player
}
