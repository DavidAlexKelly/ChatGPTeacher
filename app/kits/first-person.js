// Seeing and moving through a 3D world as if you were in it: walking, jumping,
// bumping into walls, looking around, aiming. Works with a mouse and keyboard,
// with the keyboard alone, and with touch. How to use it: skills/builder.md.
import { Raycaster, Vector2, Vector3 } from 'three'
import { Capsule } from 'three/addons/math/Capsule.js'
import { Octree } from 'three/addons/math/Octree.js'

const WAYS = { KeyW: 'ahead', ArrowUp: 'ahead', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', KeyD: 'right', ArrowLeft: 'turnLeft', ArrowRight: 'turnRight', Space: 'jump' }
const RADIUS = 0.35
const MIDDLE = new Vector2(0, 0)
const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName ?? '')

export function firstPerson({ camera, canvas, world, start = [0, 0, 0], facing = 0, height = 1.7, speed = 6, jump = 8, gravity = 20, fireLabel = '🎯', onFire = null, walkAlone = true }) {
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

  const player = {
    speed, jump, gravity, onFire,
    /** How they walk when `walkAlone` is off: -1 to 1 each. */
    ahead: 0, across: 0,
    /** Is a key, or the same thing by touch, held right now? 'ahead', 'back', 'left', 'right' or 'jump'. */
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
      body.end.set(x, y + Math.max(height - RADIUS, RADIUS + 0.01), z)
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

  function step(time) {
    let across = walkAlone ? Number(down.has('right')) - Number(down.has('left')) + stick.x : player.across
    let ahead = walkAlone ? Number(down.has('ahead')) - Number(down.has('back')) - stick.y : player.ahead
    const size = Math.hypot(across, ahead)
    if (size > 1) { across /= size; ahead /= size }
    const [s, c] = [Math.sin(turn), Math.cos(turn)]
    const grip = 1 - Math.exp(-(grounded ? 14 : 4) * time)
    velocity.x += ((across * c - ahead * s) * player.speed - velocity.x) * grip
    velocity.z += ((-across * s - ahead * c) * player.speed - velocity.z) * grip
    if (grounded && player.jump > 0 && down.has('jump')) { velocity.y = player.jump; grounded = false }
    velocity.y = Math.max(-40, velocity.y - player.gravity * time)
    body.translate(push.copy(velocity).multiplyScalar(time))
    const hit = solid.capsuleIntersect(body)
    grounded = false
    if (hit) {
      grounded = hit.normal.y > 0.5
      const into = hit.normal.dot(velocity)
      if (into < 0) velocity.addScaledVector(hit.normal, -into)
      body.translate(push.copy(hit.normal).multiplyScalar(hit.depth))
    }
  }
  function place() {
    camera.position.copy(body.end)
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
  const button = (text, label, right, press, release) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = text
    b.setAttribute('aria-label', label)
    b.style.cssText = `position:absolute;right:${right}px;bottom:24px;width:68px;height:68px;border-radius:50%;border:2px solid #fff;background:#0006;color:#fff;font-size:28px;pointer-events:auto;touch-action:none`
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
    if (jump > 0) button('⬆', 'Jump', onFire ? 108 : 24, () => down.add('jump'), () => down.delete('jump'))
  }
  if (matchMedia('(pointer: coarse)').matches) useTouch()

  // ---- controls ----
  canvas.style.touchAction = 'none'
  const locked = () => document.pointerLockElement === canvas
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
    else if (WAYS[e.code]) { down.add(WAYS[e.code]); e.preventDefault() }
  })
  on(window, 'keyup', (e) => down.delete(WAYS[e.code]))
  on(window, 'blur', () => { down.clear(); Object.assign(stick, { id: null, x: 0, y: 0 }); knob.style.display = 'none' })

  player.rebuild()
  player.moveTo(...start)
  return player
}
