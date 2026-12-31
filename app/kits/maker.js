// The engine behind Maker. It holds the parts of a game together and runs the
// child's logic blocks, which arrive as plain data. Two things in here are code
// the AI writes: the parts (skills/parts.md), and what the child wrote in their
// blocks (skills/blocks.md). The app outside sends messages in, and hears back.
// See app/src/maker/Stage.svelte.
import { SOUNDS, audio } from 'kits/audio'
import { clear } from 'kits/core'
import { drawFlat, ground3d, library, plan, scenery3d } from 'kits/maker-level'
import { paths } from 'kits/paths'
import { rig2d, rig3d } from 'kits/rigs'
import { FEELS } from 'kits/vehicle'
const STEP = 1 / 30
const MOST_COPIES = 150
const MOST_OPS = 20_000
const MOST_LATER = 500
const MOST_PAIRS = 600
const GRAVITY = 20
const FAST = 60
const NEAR = 0.15
const DOTS = 50 // How many of a drawing's dots make one step.
const HELD_TRIES = 20
const STEP_UP = 0.35 // What anyone can step onto without a jump.
const STEEPEST = 1.6 // Up for each step along. Anything steeper is a wall.
const LISTED = new Set(['hit', 'apart', 'touching', 'near'])
const ASKS = new Set(['touching', 'near', 'down', 'compare', 'same', 'truth', 'both', 'either', 'not', 'chance', 'check'])
const LONGEST_WORDS = 200
const RAD = Math.PI / 180

const clamp = (n, a, b) => Math.min(b, Math.max(a, n))
const num = (v) => { const n = typeof v === 'boolean' ? Number(v) : Number(v); return Number.isFinite(n) ? n : 0 }
const tidy = (v) => (typeof v === 'number' ? String(Math.round(v * 100) / 100) : v === true ? 'yes' : v === false ? 'no' : String(v ?? ''))
const turned = (x, y, deg) => { const [s, c] = [Math.sin(deg * RAD), Math.cos(deg * RAD)]; return [x * c + y * s, -x * s + y * c] }
const keyName = (e) => ({ ' ': 'space', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'enter' })[e.key] ?? (e.key.length === 1 ? e.key.toLowerCase() : '')
const KEY_SIGNS = { space: '␣', up: '▲', down: '▼', left: '◀', right: '▶', enter: '⏎' }

// ---- sounds ----

// Only the child's own sound block is heard. Anything else that asks for a sound
// stays quiet: a thing's moves, the blocks the AI made, and winning or losing.
let speaker
const heard = new Map()
function sound(name) {
  const notes = SOUNDS[name]
  if (!notes) return
  // "While W is held" asks 30 times a second. It starts again when it's half done.
  const now = performance.now()
  const long = notes.reduce((n, x) => n + x[2] * 850, 0)
  if (now - (heard.get(name) ?? -1e9) < clamp(long / 2, 80, 600)) return
  heard.set(name, now)
  speaker ??= audio()
  // Too late is worse than never, if the browser wasn't letting it be heard.
  speaker.wake()?.then(() => { if (performance.now() - now < 400) speaker.play(name) }, () => {})
}
/** Blocks for playing a sound, from before there was one of our own. */
const PLAYS = /\{\s*game\.sound\(\s*(?:\w+|'\w+'|"\w+")\s*\);?\s*\}\s*$/

// ---- drawing ----

const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h })

async function make3d(home, kit) {
  const THREE = await import('three')
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.shadowMap.enabled = true
  home.append(renderer.domElement)
  const scene = new THREE.Scene()
  const sky = new THREE.Color(kit.sky)
  scene.background = sky
  scene.fog = new THREE.Fog(sky, 90, 260)
  scene.add(new THREE.HemisphereLight('#ffffff', kit.ground, 2.2))
  const sun = new THREE.DirectionalLight('#fff4e0', 2.4)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 140 })
  scene.add(sun, sun.target)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshLambertMaterial({ color: kit.ground }))
  floor.rotation.x = -Math.PI / 2
  floor.position.y = -0.03
  floor.receiveShadow = true
  scene.add(floor)
  // The level they have now, if it isn't flat and empty.
  let here = null
  let bushes = null
  const high = (x, z) => (here ? here.plan.height(x, -z) : 0)
  // What counts as touching something, drawn round it.
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: '#00d5ff', depthTest: false, transparent: true }))
  edges.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#00d5ff', opacity: 0.1, depthTest: false, transparent: true })))
  const hulls = new THREE.Group()
  hulls.renderOrder = 9
  scene.add(hulls)
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 40), new THREE.MeshBasicMaterial({ color: '#ffc53d', depthTest: false, transparent: true }))
  ring.rotation.x = -Math.PI / 2
  ring.renderOrder = 9
  ring.visible = false
  scene.add(ring)
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 500)
  const ray = new THREE.Raycaster()
  const level = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const spot = new THREE.Vector3()
  const want = new THREE.Vector3()
  const seen = new THREE.Vector3()
  let jump = true
  // Little bits in the air.
  const MOST_BITS = 400
  const bits = []
  const dots = new THREE.BufferGeometry()
  dots.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MOST_BITS * 3), 3))
  dots.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MOST_BITS * 3), 3))
  const cloud = new THREE.Points(dots, new THREE.PointsMaterial({ size: 0.28, vertexColors: true }))
  cloud.frustumCulled = false
  scene.add(cloud)

  function aim(px, py) {
    camera.updateMatrixWorld()
    ray.setFromCamera(new THREE.Vector2((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2), camera)
  }
  return {
    canvas: renderer.domElement,
    /** Puts the level there. `same` when only the child's things have moved. */
    level(p, same) {
      if (bushes) { scene.remove(bushes.object); bushes.free(); bushes = null }
      if (here && !same) { scene.remove(here.object); here.free(); here = null }
      const { sky: up = kit.sky, ground = kit.ground } = p?.level ?? {}
      sky.set(up)
      floor.material.color.set(ground)
      floor.visible = !p?.level
      if (!p?.level) return
      if (!here) { here = ground3d(THREE, p, ground); scene.add(here.object) }
      here.plan = p
      bushes = scenery3d(THREE, p)
      scene.add(bushes.object)
    },
    resize() {
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
      renderer.setSize(innerWidth, innerHeight)
      camera.aspect = innerWidth / Math.max(1, innerHeight)
      camera.updateProjectionMatrix()
    },
    /** Throws when the part's look is broken. */
    build(kind, colours) {
      const group = new THREE.Group()
      const parts = {}
      const look = kind.code.look({ THREE, colours, parts, canvas: canvasOf, rig: (o) => rig3d(THREE, o) })
      if (!look?.isObject3D) throw new Error("look() must return a Three.js object")
      group.add(look)
      group.traverse((o) => {
        if (o.isLight || o.isCamera) throw new Error('look() must not add lights or cameras')
        if (o.isMesh) { o.castShadow = !kind.about.ground; o.receiveShadow = true }
      })
      return { group, parts }
    },
    measure(group) {
      let triangles = 0
      group.traverse((o) => { if (o.geometry) triangles += ((o.geometry.index ?? o.geometry.attributes.position)?.count ?? 0) / 3 * (o.count ?? 1) })
      group.updateMatrixWorld(true)
      const s = new THREE.Box3().setFromObject(group).getSize(new THREE.Vector3())
      return { wide: s.x, tall: s.y, long: s.z, triangles }
    },
    /** How it looks right now, written down. */
    looks(it) {
      const said = []
      it.model.group.children[0].traverse((o) => {
        said.push(o.visible, ...[...o.position, ...o.quaternion, ...o.scale].map((n) => (typeof n === 'number' ? n.toFixed(3) : n)))
        for (const m of [o.material].flat()) if (m) said.push(m.color?.getHex(), m.emissive?.getHex(), m.opacity, m.visible)
      })
      return said.join()
    },
    add(it) { scene.add(it.model.group); this.place(it, 1) },
    drop(it) {
      scene.remove(it.model.group)
      it.model.group.traverse((o) => { o.geometry?.dispose(); for (const m of [o.material].flat()) { m?.map?.dispose(); m?.dispose?.() } })
    },
    place(it, part) {
      const { me, was, model } = it
      const at = (k) => was[k] + (me[k] - was[k]) * part
      let spin = me.direction - was.direction
      spin = ((spin + 540) % 360) - 180
      model.group.position.set(at('x'), at('height') + (it.kind.about.ground ? 0.01 : 0) + it.float * me.size, -at('y'))
      model.group.rotation.y = -(was.direction + spin * part) * RAD
      model.group.scale.setScalar(Math.max(0.01, me.size))
      model.group.visible = me.visible && it !== this.eyes
      if (it.lit !== me.glow) {
        it.lit = me.glow
        model.group.traverse((o) => { for (const m of [o.material].flat()) if (m?.emissive) {
          m.userData.was ??= m.emissive.getHex()
          if (me.glow) m.emissive.set(me.glow).multiplyScalar(0.6)
          else m.emissive.setHex(m.userData.was)
        } })
      }
    },
    burst(it, colour, much = 24) {
      const c = new THREE.Color(colour)
      const p = it.model.group.position
      for (let i = 0; i < much; i++) {
        if (bits.length >= MOST_BITS) bits.shift()
        const a = Math.random() * 7
        bits.push({ x: p.x, y: p.y + 0.5 * it.kind.about.size.tall * it.me.size, z: p.z, u: Math.cos(a) * 4 * Math.random(), v: 3 + Math.random() * 5, w: Math.sin(a) * 4 * Math.random(), c, life: 0.9 })
      }
    },
    draw(seconds, view) {
      const { focus, how, still, zoom, all } = view
      this.eyes = !still && how === 'eyes' ? focus : null
      if (focus) {
        const p = focus.model.group.position
        const { wide, long, tall } = focus.kind.about.size
        const big = Math.max(wide, long, tall) * focus.me.size
        const back = -focus.model.group.rotation.y
        spot.set(p.x, p.y + tall * focus.me.size * 0.5, p.z)
        if (still && view.whole) {
          const [x0, y0, x1, y1] = view.whole
          const far = Math.max(x1 - x0, (y1 - y0) * camera.aspect * 0.8, 12) / Math.max(0.6, camera.aspect) * 0.95 * zoom
          spot.set((x0 + x1) / 2 + view.pan.x, 0, -(y0 + y1) / 2 - view.pan.y)
          want.set(spot.x, far * 0.8, spot.z + far * 0.75)
        } else if (still || !how) {
          const far = clamp(big * (focus.kind.about.ground ? 1.05 : 3.6), 9, 130) * zoom
          want.set(spot.x + view.pan.x, spot.y + far * 0.72, spot.z - view.pan.y + far * 0.8)
          spot.x += view.pan.x
          spot.z -= view.pan.y
        } else if (how === 'behind') {
          want.set(p.x - Math.sin(back) * (big * 1.4 + 4), p.y + big * 0.6 + 1.8, p.z + Math.cos(back) * (big * 1.4 + 4))
          spot.set(p.x + Math.sin(back) * 4, p.y + 0.8, p.z - Math.cos(back) * 4)
        } else if (how === 'above') want.set(p.x, p.y + 26, p.z + 7)
        else {
          want.set(p.x, p.y + tall * focus.me.size * 0.9, p.z)
          spot.set(p.x + Math.sin(back) * 10, want.y - 0.4, p.z - Math.cos(back) * 10)
        }
        if (here) want.y = Math.max(want.y, high(want.x, want.z) + 0.6)
        const ease = jump || how === 'eyes' ? 1 : 1 - Math.exp(-7 * seconds)
        camera.position.lerp(want, ease)
        seen.lerp(spot, ease)
        jump = false
        camera.lookAt(seen)
        sun.position.set(seen.x + 25, 55, seen.z + 20)
        sun.target.position.copy(seen)
      } else if (!all.length) { camera.position.set(0, 9, 14); camera.lookAt(0, 0, 0); jump = true }
      const { picked } = view
      ring.visible = still && !!picked
      if (ring.visible) {
        const { wide, long } = picked.kind.about.size
        ring.position.copy(picked.model.group.position)
        ring.position.y = high(ring.position.x, ring.position.z) + 0.06
        ring.scale.setScalar(Math.max(wide, long) * picked.me.size * 0.62 + 0.2)
      }
      // A cloud in the way of the whole level is no help.
      if (bushes) for (const o of bushes.object.children) if (o.name === 'cloud') o.visible = !(still && view.whole)
      const shown = still && view.hulls ? all.filter((i) => !i.kind.about.ground).flatMap((i) => i.hulls()) : []
      while (hulls.children.length > shown.length) hulls.remove(hulls.children.at(-1))
      shown.forEach((h, i) => {
        if (!hulls.children[i]) hulls.add(edges.clone())
        const { wide, long, tall } = h.kind.about.size, s = h.me.size, o = hulls.children[i]
        o.position.set(h.me.x, h.me.height + (tall * s) / 2, -h.me.y)
        o.rotation.y = -h.me.direction * RAD
        o.scale.set(wide * s, tall * s, long * s)
      })
      const pos = dots.attributes.position
      const col = dots.attributes.color
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i]
        b.life -= seconds
        if (b.life <= 0) { bits.splice(i, 1); continue }
        b.v -= 14 * seconds
        b.x += b.u * seconds; b.z += b.w * seconds; b.y = Math.max(high(b.x, b.z) + 0.05, b.y + b.v * seconds)
      }
      bits.forEach((b, i) => { pos.setXYZ(i, b.x, b.y, b.z); col.setXYZ(i, b.c.r, b.c.g, b.c.b) })
      dots.setDrawRange(0, bits.length)
      pos.needsUpdate = col.needsUpdate = true
      renderer.render(scene, camera)
    },
    cut() { jump = true },
    pick(px, py, all) {
      aim(px, py)
      const hit = ray.intersectObjects(all.filter((i) => i.me.visible).map((i) => i.model.group), true)[0]
      let o = hit?.object
      while (o && !all.some((i) => i.model.group === o)) o = o.parent
      return o ? all.find((i) => i.model.group === o) : null
    },
    ground(px, py) {
      aim(px, py)
      const p = (here && ray.intersectObject(here.mesh)[0]?.point) ?? ray.ray.intersectPlane(level, new THREE.Vector3())
      return p && { x: p.x, y: -p.z }
    },
    onScreen(it) {
      const v = it.model.group.position.clone()
      v.y += it.kind.about.size.tall * it.me.size + 0.3
      v.project(camera)
      return v.z > 1 ? null : { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }
    },
  }
}

function make2d(home, kit) {
  const canvas = canvasOf(1, 1)
  home.append(canvas)
  const pen = canvas.getContext('2d')
  const side = kit.view === 'side'
  const eye = { x: 0, y: side ? 5 : 0 }
  let scale = 40
  // How far the picture moves over while setting up, to show the picked part.
  const over = { x: 0, y: 0 }
  let jump = true
  let sharp = 1
  const bits = []
  let here = null
  const X = (x) => canvas.width / sharp / 2 + (x - eye.x) * scale
  const Y = (y) => canvas.height / sharp / 2 - (y - eye.y) * scale
  X.back = (px) => (px - canvas.width / sharp / 2) / scale + eye.x
  function paint(p, it, x, y, dir) {
    const { me, kind } = it
    p.save()
    p.translate(x, side ? y - it.float * scale * me.size : y)
    const s = (scale / DOTS) * Math.max(0.01, me.size)
    p.scale(s, s)
    if (kind.about.turns === 'spin') p.rotate(dir * RAD)
    else if (kind.about.turns === 'flip' && ((dir % 360) + 360) % 360 > 180) p.scale(-1, 1)
    if (me.glow) { p.shadowColor = me.glow; p.shadowBlur = 25 * sharp }
    try { kind.code.draw(p, me, it.model) } finally { p.restore() }
  }
  return {
    canvas,
    level(p) { here = p?.level ? p : null },
    resize() {
      sharp = Math.min(devicePixelRatio, 2)
      canvas.width = innerWidth * sharp
      canvas.height = innerHeight * sharp
      canvas.style.cssText = 'width:100%;height:100%;display:block'
    },
    build(kind, colours) {
      if (typeof kind.code.draw !== 'function') throw new Error('The part has no draw()')
      // A ready-made body, drawn 50 dots to a step like everything else.
      const rig = (o) => {
        const body = rig2d({ ...(typeof o === 'string' ? { preset: o } : o), view: kit.view })
        return { ...body, act: () => body.act(), animate: (seconds, how) => body.animate(seconds, how), draw(p) { p.save(); p.scale(DOTS, DOTS); try { body.draw(p) } finally { p.restore() } } }
      }
      return { colours, parts: {}, canvas: canvasOf, rig }
    },
    measure: () => null,
    /** Everything it draws, written down. */
    looks(it) {
      const said = []
      const real = canvasOf(300, 300).getContext('2d')
      const spy = new Proxy(real, {
        get: (t, k) => (typeof t[k] === 'function' ? (...a) => { said.push(k, ...a.map((x) => (typeof x === 'object' ? 'o' : typeof x === 'number' ? x.toFixed(2) : x))); return t[k](...a) } : t[k]),
        set: (t, k, v) => { said.push(k, typeof v === 'object' ? 'o' : v); t[k] = v; return true },
      })
      const [old, float] = [it.me.glow, it.float]
      it.me.glow = null
      it.float = 0
      paint(spy, it, 150, 150, it.me.direction)
      it.me.glow = old
      it.float = float
      return said.join()
    },
    add() {}, drop() {}, place() {},
    burst(it, colour, much = 24) {
      const up = side ? it.kind.about.size.tall * it.me.size * 0.5 : 0
      for (let i = 0; i < much; i++) {
        if (bits.length > 400) bits.shift()
        const a = Math.random() * 7
        const f = 2 + Math.random() * 5
        bits.push({ x: it.me.x, y: it.me.y + up, u: Math.cos(a) * f, v: Math.sin(a) * f + (side ? 3 : 0), colour, life: 0.8 })
      }
    },
    draw(seconds, view, part) {
      const { focus, still, how, zoom, all, picked } = view
      scale = Math.max(innerWidth / 22, innerHeight / 13) / zoom
      if (innerHeight / scale < 9) scale = innerHeight / 9 / zoom
      const whole = still && view.whole
      if (whole) scale = Math.min(innerWidth / (whole[2] - whole[0] + 2), innerHeight / (whole[3] - whole[1] + 2), scale * zoom) / zoom
      if (!still || !picked) over.x = over.y = 0
      else if (!view.held) {
        const [x, y] = [innerWidth / scale / 2 - 2, innerHeight / scale / 2 - 1.5]
        const middle = side ? y : 0
        over.x = Math.sign(picked.me.x) * Math.max(0, Math.abs(picked.me.x) - x)
        over.y = Math.sign(picked.me.y - middle) * Math.max(0, Math.abs(picked.me.y - middle) - y)
      }
      // A level is bigger than the screen, so somebody is always followed.
      const to = !still && (how || here) && focus ? { x: focus.me.x, y: side ? Math.max(focus.me.y + 1.5, innerHeight / scale / 2 - 1.5 + Math.min(0, focus.me.y)) : focus.me.y } : { x: still ? view.pan.x + over.x : 0, y: (side ? innerHeight / scale / 2 - 1.5 : 0) + (still ? view.pan.y + over.y : 0) }
      if (whole) Object.assign(to, { x: (whole[0] + whole[2]) / 2 + view.pan.x, y: (whole[1] + whole[3]) / 2 + view.pan.y })
      const ease = jump || still ? 1 : 1 - Math.exp(-8 * seconds)
      eye.x += (to.x - eye.x) * ease
      eye.y += (to.y - eye.y) * ease
      jump = false
      pen.setTransform(sharp, 0, 0, sharp, 0, 0)
      const [w, h] = [innerWidth, innerHeight]
      if (side) {
        const g = pen.createLinearGradient(0, 0, 0, h)
        g.addColorStop(0, here?.level.sky ?? kit.sky)
        g.addColorStop(1, '#ffffff')
        pen.fillStyle = g
        pen.fillRect(0, 0, w, h)
        if (!here) {
          pen.fillStyle = kit.ground
          pen.fillRect(0, Y(0), w, Math.max(0, h - Y(0)))
          pen.fillStyle = '#0002'
          pen.fillRect(0, Y(0), w, 5)
        }
      } else {
        pen.fillStyle = here?.level.ground ?? kit.ground
        pen.fillRect(0, 0, w, h)
        pen.fillStyle = '#ffffff14'
        const from = Math.floor(eye.x - w / scale / 2) - 1
        const low = Math.floor(eye.y - h / scale / 2) - 1
        for (let x = from; X(x) < w; x++) for (let y = low; Y(y) > 0; y++) if ((x + y) % 2 === 0) pen.fillRect(X(x), Y(y) - scale, scale, scale)
      }
      const things = all.filter((it) => it.me.visible).map((it) => {
        const { me, was } = it
        const spin = ((me.direction - was.direction + 540) % 360) - 180
        const [x, y] = [was.x + (me.x - was.x) * part, was.y + (me.y - was.y) * part]
        const { wide, long } = it.kind.about.size
        return { x, y, r: Math.min(wide, long) * me.size * 0.4, ground: !!it.kind.about.ground, draw: () => paint(pen, it, X(x), Y(y), was.direction + spin * part) }
      })
      const [floors, rest] = [things.filter((t) => t.ground), things.filter((t) => !t.ground)]
      const drawAll = (some) => { for (const t of some) t.draw() }
      if (here && !side) drawFlat(pen, here, { X, Y, scale, w, h, things: rest, floors: () => drawAll(floors) })
      else {
        if (here) drawFlat(pen, here, { X, Y, scale, w, h })
        drawAll(floors)
        drawAll(rest)
      }
      if (still && view.hulls) {
        pen.strokeStyle = '#00d5ff'
        pen.lineWidth = 3
        for (const o of all.filter((i) => !i.kind.about.ground).flatMap((i) => i.hulls())) {
          const { wide, long, tall } = o.kind.about.size, s = o.me.size * scale
          pen.save()
          pen.translate(X(o.me.x), Y(o.me.y))
          if (side) pen.strokeRect((-wide * s) / 2, -tall * s, wide * s, tall * s)
          else { pen.rotate(o.me.direction * RAD); pen.strokeRect((-wide * s) / 2, (-long * s) / 2, wide * s, long * s) }
          pen.restore()
        }
      }
      if (still && picked) {
        const { wide } = picked.kind.about.size
        const high = side ? picked.kind.about.size.tall : picked.kind.about.size.long
        pen.strokeStyle = '#17302b'
        pen.lineWidth = 3
        pen.setLineDash([8, 6])
        const [a, b] = [wide * picked.me.size * scale + 12, high * picked.me.size * scale + 12]
        pen.strokeRect(X(picked.me.x) - a / 2, Y(picked.me.y) - (side ? b - 6 : b / 2), a, b)
        pen.setLineDash([])
      }
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i]
        b.life -= seconds
        if (b.life <= 0) { bits.splice(i, 1); continue }
        if (side) b.v -= 14 * seconds
        b.x += b.u * seconds
        b.y += b.v * seconds
        pen.globalAlpha = Math.min(1, b.life * 2)
        pen.fillStyle = b.colour
        pen.fillRect(X(b.x) - 4, Y(b.y) - 4, 8, 8)
        pen.globalAlpha = 1
      }
    },
    cut() { jump = true },
    pick(px, py, all) {
      const at = this.ground(px, py)
      return [...all].reverse().sort((a, b) => Number(!!a.kind.about.ground) - Number(!!b.kind.about.ground)).find((i) => {
        if (!i.me.visible) return false
        const { wide, long, tall } = i.kind.about.size
        const s = i.me.size
        if (side) return Math.abs(at.x - i.me.x) < wide * s / 2 + 0.2 && at.y > i.me.y - 0.2 && at.y < i.me.y + tall * s + 0.2
        const [x, y] = turned(at.x - i.me.x, at.y - i.me.y, -i.me.direction)
        return Math.abs(x) < wide * s / 2 + 0.2 && Math.abs(y) < long * s / 2 + 0.2
      }) ?? null
    },
    ground: (px, py) => ({ x: (px - innerWidth / 2) / scale + eye.x, y: (innerHeight / 2 - py) / scale + eye.y }),
    onScreen: (it) => ({ x: X(it.me.x), y: Y(it.me.y + (side ? it.kind.about.size.tall : it.kind.about.size.long / 2) * it.me.size) - 8 }),
  }
}

// ---- the game ----

export async function start() {
  const tell = (type, more) => parent.postMessage({ maker: true, type, ...more }, '*')
  const css = document.createElement('style')
  css.textContent = `html,body{margin:0;height:100%;overflow:hidden;font:600 16px/1.3 ui-rounded,'SF Pro Rounded','Segoe UI',Roboto,sans-serif;color:#17302b;user-select:none;-webkit-user-select:none}
canvas{touch-action:none;display:block}
.over{position:fixed;inset:0;pointer-events:none}
.vars{position:absolute;left:10px;top:10px;display:grid;gap:6px;justify-items:start}
.vars span{background:#fffd;border-radius:99px;padding:4px 14px;font-size:18px}
.badge{position:absolute;transform:translate(-50%,-100%);background:#fffd;border-radius:99px;padding:1px 9px;font-size:13px;white-space:nowrap}
.news{position:absolute;left:50%;top:18%;transform:translate(-50%,0);background:#fff;border-radius:18px;padding:10px 22px;font-size:26px;box-shadow:0 2px 8px #0003;text-align:center;max-width:80%}
.say{position:absolute;transform:translate(-50%,-100%);background:#fff;border-radius:14px;padding:6px 12px;box-shadow:0 2px 8px #0003;max-width:220px;overflow-wrap:anywhere;text-align:center}
.end{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;gap:14px;background:#17302bb0;color:#fff;font-size:34px;text-align:center;padding:20px;pointer-events:auto}
.end button,.keys button{font:inherit;border:0;border-radius:99px;background:#ffc53d;color:#17302b;padding:10px 24px;font-size:20px;cursor:pointer}
.keys{position:absolute;left:12px;right:12px;bottom:14px;display:flex;justify-content:space-between;align-items:flex-end;pointer-events:none}
.keys div{display:flex;flex-wrap:wrap;gap:8px;max-width:48%}
.keys button{pointer-events:auto;touch-action:none;min-width:58px;height:58px;padding:0 12px;background:#fffc;box-shadow:0 2px 6px #0003;text-transform:uppercase}
.keys button.on{background:#ffc53d}`
  document.head.append(css)
  const home = document.createElement('div')
  const over = Object.assign(document.createElement('div'), { className: 'over' })
  const varsBox = Object.assign(document.createElement('div'), { className: 'vars' })
  const keysBox = Object.assign(document.createElement('div'), { className: 'keys' })
  over.append(varsBox, keysBox)
  document.body.append(home, over)

  let kit = { view: '3d', sky: '#9fd8ff', ground: '#6fbf6a' }
  let art
  let play = { places: [], board: [], tricks: [], looks: {} }
  /** What the game keeps track of: { key, part, of, name, label, type, start, show, used, steps }.
   * The type is number, words or ask. One with steps is worked out, not kept. */
  let memory = []
  /** The blocks the AI made, by op: { slots, kind, again, f }. */
  let tools = new Map()
  /** What blocks with words in them do, from before there were tools. */
  let notes = new Map()
  const made = new Map()
  const kinds = new Map()
  let all = []
  /** The lay of the land, as maker-level.js works it out. */
  let level = plan(null, 'top')
  let levelKey = ''
  let threads = []
  let mode = 'still' // or 'playing', 'trying', 'over'
  let vars = {}
  /** Things to do in a while, or for a while. */
  let later = []
  /** What was true last time, for blocks that only run when that changes. */
  let were = new Map()
  let news = null
  let clock = 0
  let ops = 0
  let focus = null
  let how = ''
  let restart = false
  let tryEnds = 0
  let extra = 0
  let endCard = null
  const view = { pan: { x: 0, y: 0 }, zoom: 1, part: '', place: '' }
  const down = new Set()
  const glowing = new Set()
  let judged = {}
  const told = new Set()

  let listen = null
  function trouble(text, part = '', block = '') {
    if (listen) return listen(String(text).slice(0, 300), block)
    const line = `${part}:${block}`
    if (told.has(line) || told.size > 30) return
    told.add(line)
    tell('trouble', { text: String(text).slice(0, 300), part, block })
  }

  // ---- variables ----

  const BLANK = { number: 0, words: '', ask: false }
  /** A value as the type a variable has. */
  function as(type, v) {
    if (type === 'words') return tidy(v ?? '').slice(0, LONGEST_WORDS)
    if (type === 'ask') return v === true || (typeof v === 'string' ? ['yes', 'true'].includes(v.trim().toLowerCase()) : !!v)
    return num(v)
  }
  const alike = (a, b) => tidy(a).trim().toLowerCase() === tidy(b).trim().toLowerCase()
  const known = (key) => memory.find((m) => `${m.part}.${m.name}` === key)
  /** Gives somebody, or the game, a variable. One that's worked out can be read and never changed. */
  function equip(on, m, it = null) {
    const now = Object.getOwnPropertyDescriptor(on, m.name)
    if (m.steps) Object.defineProperty(on, m.name, { get: () => work(m, it), set() {}, configurable: true, enumerable: true })
    else if (!now || now.get || (m.type && typeof now.value !== typeof BLANK[m.type])) Object.defineProperty(on, m.name, { value: m.start, writable: true, configurable: true, enumerable: true })
  }
  /** What a variable is now. For one that belongs to a thing, it's that of `it`, or of the nearest. */
  function read(key, it) {
    const m = known(key)
    if (!m) return undefined
    if (m.part === 'game') return m.steps ? work(m, it) : vars[m.name]
    const who = it?.kind.key === m.part ? it : it ? nearest(it, those(m.part)) : those(m.part)[0]
    if (!who) return BLANK[m.type ?? 'number']
    return m.steps ? work(m, who) : who.me.vars[m.name]
  }
  /** What's been worked out so far, so that one used in many places is only worked out once. */
  let worked = null
  /** Works a variable out, a step at a time. `out` gets what each step gave. */
  function work(m, it, out) {
    const first = !worked
    if (first) worked = new Map()
    const mine = worked.get(m) ?? worked.set(m, new Map()).get(m)
    // One that needs itself gets a blank, instead of going round for ever.
    if (mine.has(it)) { const v = mine.get(it); if (first) worked = null; return v }
    mine.set(it, BLANK[m.type ?? 'number'])
    try {
      const got = new Map()
      let last
      for (const s of m.steps) {
        const gap = (name) => { const v = s.in?.[name]; return v && typeof v === 'object' ? ('step' in v ? got.get(v.step) : read(v.var, it)) : v }
        last = step(s, gap, it)
        got.set(s.id, last)
        out?.push(last)
      }
      const v = as(m.type ?? 'number', last)
      mine.set(it, v)
      return v
    } finally {
      if (first) worked = null
    }
  }
  /** One step. They're listed in app/src/maker/steps.json. */
  function step(s, gap, it) {
    const given = ['a', 'b', 'c', 'd', 'e', 'f'].filter((k) => k in (s.in ?? {}))
    const [n, yes] = [(k) => num(gap(k)), (k) => as('ask', gap(k))]
    const every = () => { const m = known(gap('each')); return m ? those(m.part).map((i) => num(read(gap('each'), i))) : [] }
    const most = (all, pick) => (all.length ? all.reduce((a, b) => pick(a, b)) : 0)
    const out = (() => {
      switch (s.op) {
        case 'add': return given.reduce((t, k) => t + n(k), 0)
        case 'subtract': return n('a') - n('b')
        case 'multiply': return given.reduce((t, k) => t * n(k), 1)
        case 'divide': return n('b') ? n('a') / n('b') : 0
        case 'round': {
          const by = 10 ** clamp(Math.round(n('places')), 0, 6)
          // 1.1 × 10 isn't quite 11 to a computer, and mustn't round up to 12.
          return ({ up: Math.ceil, down: Math.floor }[gap('way')] ?? Math.round)(Number((n('a') * by).toPrecision(14))) / by
        }
        case 'absolute': return Math.abs(n('a'))
        case 'negate': return 0 - n('a')
        case 'smallest': return Math.min(...given.map(n))
        case 'largest': return Math.max(...given.map(n))
        case 'keep': return clamp(n('a'), Math.min(n('low'), n('high')), Math.max(n('low'), n('high')))
        case 'if': return as(s.as ?? 'number', yes('test') ? gap('then') : gap('else'))
        case 'compare': return than(n('a'), gap('sign'), n('b'))
        case 'same': return alike(gap('a'), gap('b'))
        case 'matches': {
          const [a, b] = ['a', 'b'].map((k) => tidy(gap(k) ?? '').toLowerCase())
          return { not: !alike(a, b), has: a.includes(b), hasnt: !a.includes(b), starts: a.startsWith(b), ends: a.endsWith(b) }[gap('how')] ?? alike(a, b)
        }
        case 'both': return given.every(yes)
        case 'either': return given.some(yes)
        case 'not': return !yes('a')
        case 'join': return as('words', given.map((k) => tidy(gap(k))).join(''))
        case 'tonumber': return num(gap('a'))
        case 'some': return those(gap('thing')).length > 0
        case 'none': return !those(gap('thing')).length
        case 'property': {
          const some = those(gap('thing'))
          const who = some.includes(it) ? it : it ? nearest(it, some) : some[0]
          return STATE.includes(gap('what')) ? num(who?.me[gap('what')]) : 0
        }
        case 'count': return those(gap('thing')).length
        case 'total': return every().reduce((a, b) => a + b, 0)
        case 'average': return every().reduce((a, b) => a + b, 0) / (every().length || 1)
        case 'highest': return most(every(), Math.max)
        case 'lowest': return most(every(), Math.min)
        case 'seconds': return clock
      }
    })()
    return typeof out === 'number' ? num(out) : out
  }
  const than = (a, sign, b) => { const same = Math.abs(a - b) < 1e-6; return { '=': same, '≠': !same, '≤': same || a < b, '≥': same || a > b, '>': !same && a > b }[sign] ?? (!same && a < b) }
  /** The one they're editing, before it's kept. */
  let watching = null
  /** What every variable is right now, and what each step of the one being edited gives. */
  function report() {
    const now = {}
    for (const m of memory) now[`${m.part}.${m.name}`] = m.part === 'game' || those(m.part).length ? read(`${m.part}.${m.name}`, null) : null
    const steps = []
    let result = null
    const d = watching.draft
    if (d?.steps) result = work(d, d.part === 'game' ? null : those(d.part)[0] ?? null, steps)
    tell('values', { now, steps, result })
  }

  // ---- parts ----

  async function learn({ key, name, about, code }) {
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
    try {
      const made = (await import(url)).default
      if (!made || typeof made !== 'object') throw new Error('The file has no default export')
      if (kit.view === '3d' && typeof made.look !== 'function') throw new Error('The part has no look()')
      for (const b of about.blocks) if (typeof made.blocks?.[b.id] !== 'function') throw new Error(`There's no code for the move "${b.id}"`)
      const kind = { key, name, about, code: made }
      kinds.set(key, kind)
      return kind
    } finally {
      URL.revokeObjectURL(url)
    }
  }

  /** Somebody in the game, without a picture yet. */
  function being(kind, at) {
    const look = play.looks[kind.key] ?? {}
    const me = {
      x: num(at.x), y: num(at.y), height: num(at.height), direction: num(at.direction), speed: num(at.speed), rise: num(at.rise),
      size: clamp(num(at.size ?? look.size ?? 1), 0.05, 20), visible: true, onGround: !kind.about.falls || num(kit.view === 'side' ? at.y : at.height) <= floor(num(at.x), num(at.y)) + 0.01, glow: null, data: {},
      forward(n) {
        const r = me.direction * RAD
        // Something with a feel sets off gently and slides on, and gets just as far in the end.
        const to = it.feel ? it.owed : me
        to.x += Math.sin(r) * num(n)
        if (kit.view !== 'side') to.y += Math.cos(r) * num(n)
      },
      /** How fast it's really going, whatever is moving it. */
      get speedNow() { return it.going },
      turn(n) { me.direction += num(n) },
      sound() {}, // Older things' moves ask for sounds. Those are the child's to add.
      burst(colour, much) { it.noise++; if (!quiet && !it.gone) art.burst(it, colour, clamp(num(much ?? 24), 1, 60)) },
      say(words, seconds = 2) { it.noise++; it.saying = { text: tidy(words).slice(0, 120), until: clock + clamp(num(seconds), 0, 60) } },
      // The rest is for what the child writes. Parts aren't told about it.
      name: kind.name, vars: {},
      goTo(x, y) { if (typeof x === 'object') { me.x = num(x?.x); me.y = num(x?.y); me.height = num(x?.height) } else { me.x = num(x); me.y = num(y) } stop(it); remember(it) },
      home() { me.x = num(at.x); me.y = num(at.y); me.height = num(at.height); me.direction = num(at.direction); me.speed = me.rise = 0; stop(it); remember(it) },
      turnTo(x, y) {
        const to = typeof x === 'object' ? x : { x, y }
        if (!to || (to.x === me.x && to.y === me.y)) return
        me.direction = side() ? (to.x < me.x ? 270 : 90) : Math.atan2(num(to.x) - me.x, num(to.y) - me.y) / RAD
      },
      /** Turns towards something, but only so far at once. */
      turnTowards(o, most) {
        const was = me.direction
        me.turnTo(o)
        if (side()) return
        const gap = ((me.direction - was + 540) % 360 + 360) % 360 - 180
        me.direction = was + clamp(gap, -Math.abs(num(most)), Math.abs(num(most)))
      },
      /** Goes towards something, round anything solid, and never past it. */
      goTowards(o, n) {
        if (!o || !num(n)) return
        if (num(n) < 0) { me.turnTo(o); me.forward(n); return }
        const to = way(it, o)
        const far = side() ? Math.abs(num(to.x) - me.x) : Math.hypot(num(to.x) - me.x, num(to.y) - me.y)
        if (far < 1e-3) return
        me.turnTo(to)
        me.forward(Math.min(num(n), far))
      },
      /** Is there nothing solid between them? */
      sees: (o) => !!o && !o.gone && clear(flat(me), flat(o), walls(it, o)),
      /** Throws it, so that it comes down on something. */
      throwTo(o, high = 3) {
        if (!o) return
        const up = side() ? 'y' : 'height'
        const far = side() ? Math.abs(num(o.x) - me.x) : Math.hypot(num(o.x) - me.x, num(o.y) - me.y)
        const climb = kit.view === 'top' ? 0 : num(o[up]) - me[up]
        me.turnTo(o)
        let seconds = far / 15
        if (kit.view !== 'top' && kind.about.falls) {
          const pull = GRAVITY * (it.feel?.fall ?? 1)
          const peak = Math.max(num(high), climb + 0.5, 0.3)
          me.rise = Math.sqrt(2 * pull * peak)
          seconds = me.rise / pull + Math.sqrt((2 * (peak - climb)) / pull)
          me.rise += (pull * STEP) / 2
          it.thrown = true
        } else me.rise = seconds > 0.05 ? climb / seconds : 0
        me.speed = Math.min(FAST, far / Math.max(seconds, STEP))
        // It's thrown, so it's at full speed straight away.
        if (it.feel) { const slip = me.speed * STEP / (1 - Math.exp(-it.feel.go * STEP)) - me.speed * STEP, r = me.direction * RAD; Object.assign(it.owed, { x: Math.sin(r) * slip, y: side() ? 0 : Math.cos(r) * slip }) }
      },
      distanceTo: (o) => (o ? Math.hypot(me.x - num(o.x), me.y - num(o.y), me.height - num(o.height)) : 9999),
      touching: (o) => { const b = whose.get(o); return !!b && touching(it, b) },
      move(id, inputs = {}) { special(it, id, inputs) },
      remove() { it.gone = true },
      get gone() { return it.gone },
    }
    const it = { kind, me, was: {}, place: at.id ?? '', noise: 0, saying: null, lit: null, gone: false, feel: FEELS[kind.about.moves] ?? null, owed: { x: 0, y: 0 }, going: 0, float: FEELS[kind.about.moves]?.hover ?? 0, bob: Math.random() * 6, thrown: false, base: 0, hulls: () => hulls(it) }
    it.base = floor(me.x, me.y)
    for (const m of memory) if (m.part === kind.key) equip(me.vars, m, it)
    whose.set(me, it)
    remember(it)
    return it
  }
  const whose = new WeakMap()
  const stop = (it) => { it.owed.x = it.owed.y = it.going = 0; it.thrown = false; it.way = null }
  // The kits it uses have z towards you, where this has y away.
  const flat = (p) => ({ x: num(p.x), z: -num(p.y) })
  /** Solid things that could be in the way of `it`, but not `to`. */
  function walls(it, to = null, more = 0) {
    const tall = sized(it).t
    // A ramp or a low step is a way through.
    const high = level.solids.filter((s) => s.shape !== 'ramp' && (kit.view === 'top' || (side() ? s.me.y - it.me.y : s.me.height - it.me.height) + s.kind.about.size.tall > STEP_UP))
    return [...all.filter((s) => s !== it && s.me !== to && s.kind.about.solid && !s.gone && s.me.visible).flatMap(hulls), ...high].filter((s) => (side() || kit.view === 'top' || (it.me.height < s.me.height + sized(s).t && it.me.height + tall > s.me.height))).map((s) => {
      const q = sized(s)
      return side() ? { x: s.me.x, z: -(s.me.y + q.t / 2), w: q.w, d: q.t } : { ...flat(s.me), w: q.w + more, d: q.l + more, turn: -s.me.direction * RAD }
    })
  }
  /** The next place to go to on the way to something. */
  function way(it, to) {
    const { me } = it
    if (side()) return to
    const p = sized(it), room = Math.min(p.w, p.l) / 2
    const fat = walls(it, to, room * 1.8)
    if (!fat.length || clear(flat(me), flat(to), fat)) { it.way = null; return to }
    if (!it.way || clock - it.way.at > 0.6 || Math.hypot(it.way.x - num(to.x), it.way.y - num(to.y)) > 2) {
      const edge = 10 + room * 2
      const [left, back] = [Math.min(me.x, num(to.x)) - edge, Math.min(-me.y, -num(to.y)) - edge]
      const [wide, deep] = [Math.abs(me.x - num(to.x)) + edge * 2, Math.abs(me.y - num(to.y)) + edge * 2]
      const cell = Math.max(0.5, Math.max(wide, deep) / 60)
      const map = paths({ x: left, z: back, wide, deep, cell, margin: room, walls: walls(it, to).filter((w) => w.x > left - 80 && w.x < left + wide + 80) })
      it.way = { at: clock, x: num(to.x), y: num(to.y), list: map.find(flat(me), flat(to))?.slice(1) ?? [] }
    }
    const { list } = it.way
    while (list.length > 1 && (Math.hypot(list[0].x - me.x, -list[0].z - me.y) < 0.3 || clear(flat(me), list[1], fat))) list.shift()
    return list.length > 1 || (list.length && it.way) ? { x: list[0].x, y: -list[0].z } : to
  }
  function spawn(kind, at) {
    const it = being(kind, at)
    const colours = { ...kind.about.colours, ...play.looks[kind.key]?.colours }
    it.model = art.build(kind, colours)
    it.me.parts = it.model.parts
    it.me.colours = colours
    return it
  }
  /** Stands in for somebody who isn't there, so nothing breaks. */
  const nobody = (key = '') => {
    const it = being(kinds.get(key) ?? { key: '', name: 'nobody', about: { size: {}, blocks: [], colours: {} }, code: {} }, { x: 0, y: 0 })
    it.gone = true
    return it
  }
  let quiet = false
  /** Sounds, messages and endings, counted while nobody hears them. */
  let hush = 0
  const STATE = ['x', 'y', 'height', 'direction', 'speed', 'rise', 'size']
  const remember = (it) => { for (const k of STATE) it.was[k] = it.me[k] }
  /** Puts back anything a part's code turned into nonsense. */
  function mend(it, before) {
    let fine = true
    for (const k of STATE) if (typeof it.me[k] !== 'number' || !Number.isFinite(it.me[k])) { it.me[k] = before[k]; fine = false }
    it.me.speed = clamp(it.me.speed, -FAST, FAST)
    it.me.rise = clamp(it.me.rise, -FAST, FAST)
    it.me.size = clamp(it.me.size, 0.05, 20)
    it.me.x = clamp(it.me.x, -1e4, 1e4)
    it.me.y = clamp(it.me.y, -1e4, 1e4)
    it.me.height = clamp(it.me.height, -100, 1000)
    return fine
  }
  function special(it, id, given) {
    const block = it.kind.about.blocks.find((b) => b.id === id)
    if (it.gone) return 0
    if (!block) throw new Error(`${it.kind.name} has no move called "${id}"`)
    const inputs = {}
    for (const i of block.inputs ?? []) {
      const v = given[i.name] ?? i.start
      inputs[i.name] = i.options?.length ? (i.options.includes(v) ? v : i.options[0]) : clamp(num(v), i.min ?? -1e6, i.max ?? 1e6)
    }
    const before = { ...it.me }
    const out = it.kind.code.blocks[id](it.me, inputs)
    if (!mend(it, before)) throw new Error(`The move "${id}" made a number that isn't a number`)
    if (block.kind === 'ask') return !!out
    if (block.kind === 'number') { if (typeof out !== 'number' || !Number.isFinite(out)) throw new Error(`The move "${id}" must give back a number`); return out }
    return 0
  }

  /** How high the ground is. It's flat from above. */
  function floor(x, y) { return kit.view === 'top' ? 0 : level.height(x, y) }
  /** Makes the level, or only its scenery when it's their things that moved. */
  function lay() {
    const key = play.level ? JSON.stringify(play.level) : ''
    const spots = play.level ? play.places.flatMap((p) => {
      const kind = kinds.get(p.part)
      if (!kind) return []
      const { wide, long } = kind.about.size, k = num(play.looks[p.part]?.size ?? 1)
      const inside = kind.code.covers
      // Trees keep off a road, but may stand inside its loop.
      const covers = inside && ((x, y) => { const [a, b] = turned(x - num(p.x), y - num(p.y), -num(p.direction)); try { return [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]].some(([m, n]) => inside((a + m) / k, (b + n) / k)) } catch { return false } })
      return [{ x: num(p.x), y: num(p.y), room: (Math.max(wide, long) / 2) * k, covers }]
    }) : []
    const now = `${key}|${JSON.stringify(spots)}|${spots.map((s) => !!s.covers)}`
    if (now === levelKey) return
    const same = !!key && levelKey.startsWith(`${key}|`)
    level = plan(play.level ?? null, kit.view, spots)
    try { art.level(level, same); levelKey = now } catch (e) { levelKey = ''; trouble(`The level: ${e.message}`) }
  }
  /** Where something starts: on the land, or on top of a piece it would be inside. */
  function resting(p, kind) {
    const at = { ...p }
    if (kit.view === 'top' || !play.level) return at
    const up = side() ? 'y' : 'height'
    at[up] = side() ? (kind.about.falls || num(p.y) >= 0 ? Math.max(num(p.y), floor(num(p.x))) : num(p.y)) : floor(num(p.x), num(p.y)) + num(p.height)
    if (kind.about.ground || kind.about.solid) return at
    for (let i = 0; i < 4; i++) {
      const s = level.solids.find((s) => { const [x, y] = turned(num(p.x) - s.me.x, side() ? 0 : num(p.y) - s.me.y, side() ? 0 : -s.me.direction); const { wide, long } = s.kind.about.size; return Math.abs(x) < wide / 2 && (side() || Math.abs(y) < long / 2) && at[up] > s.me[up] - 0.5 && at[up] < s.me[up] + topOf(s, num(p.x), num(p.y)) - 0.01 })
      if (!s) break
      at[up] = s.me[up] + topOf(s, num(p.x), num(p.y))
    }
    return at
  }
  /** How tall a piece is somewhere. Only a ramp isn't the same all over. */
  function topOf(s, x, y) {
    const { wide, long, tall } = s.kind.about.size
    if (s.shape !== 'ramp') return tall
    if (side()) { const t = clamp((x - s.me.x) / wide + 0.5, 0, 1); return tall * (s.me.direction === 270 ? 1 - t : t) }
    return tall * clamp(turned(x - s.me.x, y - s.me.y, -s.me.direction)[1] / long + 0.5, 0, 1)
  }

  function reset() {
    threads = []
    for (const it of all) art.drop(it)
    for (const el of over.querySelectorAll('.say')) el.remove()
    all = []
    for (const el of over.querySelectorAll('.badge, .news')) el.remove()
    vars = {}
    for (const m of memory) if (m.part === 'game') equip(vars, m)
    later = []
    were = new Map()
    news = null
    clock = 0
    how = ''
    judged = {}
    endCard?.remove()
    endCard = null
    lay()
    for (const p of play.places) {
      const kind = kinds.get(p.part)
      if (!kind) continue
      try { const it = spawn(kind, resting(p, kind)); all.push(it); art.add(it) } catch (e) { trouble(e.message, p.part) }
    }
    focus = null
    art.cut()
    drawVars()
  }

  // ---- shapes and touching ----

  const side = () => kit.view === 'side'
  const sized = (it) => { const { wide = 1, long = 1, tall = 1 } = it.kind.about.size; const s = it.me.size; return { w: wide * s, l: long * s, t: tall * s } }
  /** What counts as touching something: itself, or the boxes it's made of. */
  function hulls(it) {
    const boxes = it.kind.about.touch
    if (!boxes?.length) return [it]
    const { me } = it, s = me.size
    const back = it.kind.about.turns === 'flip' && ((me.direction % 360) + 360) % 360 > 180 ? -1 : 1
    return boxes.map((b) => {
      const [x, y] = side() ? [num(b.x) * back * s, num(b.height) * s] : turned(num(b.x) * s, num(b.y) * s, me.direction)
      return { gone: it.gone, me: { x: me.x + x, y: me.y + y, height: me.height + num(b.height) * s, direction: me.direction, size: s, visible: me.visible }, kind: { about: { solid: it.kind.about.solid, size: b }, code: {} } }
    })
  }
  /** How big something is when it bumps into others: its widest box. */
  const body = (it) => hulls(it).map(sized).sort((a, b) => b.w * b.t - a.w * a.t)[0]
  function box(it, more = 0) {
    const { w, l } = sized(it)
    const { x, y, direction } = it.me
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const [p, q] = turned((a * (w / 2 + more)), (b * (l / 2 + more)), direction); return [x + p, y + q] })
  }
  function overlap(a, b) {
    for (const s of [a, b]) for (let i = 0; i < 2; i++) {
      const [nx, ny] = [s[i + 1][1] - s[i][1], s[i][0] - s[i + 1][0]]
      const on = (c) => c.map(([x, y]) => x * nx + y * ny)
      const [p, q] = [on(a), on(b)]
      if (Math.max(...p) < Math.min(...q) || Math.max(...q) < Math.min(...p)) return false
    }
    return true
  }
  function covers(it, x, y) {
    const [lx, ly] = turned(x - it.me.x, y - it.me.y, -it.me.direction)
    try { return !!it.kind.code.covers(lx / it.me.size, ly / it.me.size) } catch (e) { trouble(e.message, it.kind.key); return false }
  }
  function touching(a, b) {
    if (a === b || a.gone || b.gone || !a.me.visible || !b.me.visible) return false
    if (typeof b.kind.code.covers === 'function') return covers(b, a.me.x, a.me.y)
    if (typeof a.kind.code.covers === 'function') return covers(a, b.me.x, b.me.y)
    if (a.kind.about.touch?.length || b.kind.about.touch?.length) { const others = hulls(b); return hulls(a).some((m) => others.some((n) => meets(m, n))) }
    return meets(a, b)
  }
  function meets(a, b) {
    const [p, q] = [sized(a), sized(b)]
    if (side()) return Math.abs(a.me.x - b.me.x) < (p.w + q.w) / 2 + NEAR && a.me.y < b.me.y + q.t + NEAR && b.me.y < a.me.y + p.t + NEAR
    if (kit.view === '3d' && !(a.me.height < b.me.height + q.t + NEAR && b.me.height < a.me.height + p.t + NEAR)) return false
    return overlap(box(a, NEAR), box(b))
  }
  /** How far it is from the edge of one to the edge of the other. A monster is
   * right by a tower long before their middles are close. */
  function edges(a, b) {
    if (touching(a, b)) return 0
    if (a.kind.code.covers || b.kind.code.covers) return gap(a, b)
    if (a.kind.about.touch?.length || b.kind.about.touch?.length) return Math.min(...hulls(a).flatMap((m) => hulls(b).map((n) => apart(m, n))))
    return apart(a, b)
  }
  function apart(a, b) {
    const [p, q] = [sized(a), sized(b)]
    const off = (x, y, m, n) => Math.max(0, y - (x + m), x - (y + n))
    if (side()) return Math.hypot(Math.max(0, Math.abs(a.me.x - b.me.x) - (p.w + q.w) / 2), off(a.me.y, b.me.y, p.t, q.t))
    const [c, d] = [box(a), box(b)]
    const reach = ([x, y], s) => Math.min(...s.map(([x1, y1], i) => {
      const [x2, y2] = s[(i + 1) % 4]
      const t = clamp(((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / ((x2 - x1) ** 2 + (y2 - y1) ** 2 || 1), 0, 1)
      return Math.hypot(x - x1 - t * (x2 - x1), y - y1 - t * (y2 - y1))
    }))
    const flat = overlap(c, d) ? 0 : Math.min(...c.map((v) => reach(v, d)), ...d.map((v) => reach(v, c)))
    return Math.hypot(flat, kit.view === '3d' ? off(a.me.height, b.me.height, p.t, q.t) : 0)
  }
  const those = (key) => all.filter((i) => (key === '*' ? !i.kind.about.ground : i.kind.key === key) && !i.gone)
  const nearest = (it, some) => [...some].filter((i) => i !== it).sort((a, b) => gap(it, a) - gap(it, b))[0]
  const gap = (a, b) => Math.hypot(a.me.x - b.me.x, a.me.y - b.me.y, a.me.height - b.me.height)

  /** Moves something with a feel by some of what it owes, and turns the rest to face its way. */
  function slide(it) {
    const { me, feel, owed } = it
    const r = me.direction * RAD, [a, b] = [Math.sin(r), Math.cos(r)]
    const all = Math.hypot(owed.x, owed.y)
    if (all < 1e-4) { owed.x = owed.y = 0; return }
    const across = side() ? 0 : (owed.x * b - owed.y * a) * Math.exp(-feel.grip * STEP)
    const along = (owed.x * a + owed.y * b < 0 ? -1 : 1) * Math.sqrt(Math.max(0, all * all - across * across))
    const x = side() ? owed.x : along * a + across * b, y = side() ? 0 : along * b - across * a
    const part = 1 - Math.exp(-feel.go * STEP)
    me.x += x * part
    me.y += y * part
    owed.x = clamp(x * (1 - part), -60, 60)
    owed.y = clamp(y * (1 - part), -60, 60)
  }
  /** Comes down on something: stops, or springs up again. */
  function land(it) {
    const { me, feel } = it
    if (it.thrown) { me.speed = 0; stop(it) }
    if (feel?.spring && me.rise < -5) me.rise *= -feel.spring
    else me.rise = Math.max(0, me.rise)
    me.onGround = me.rise <= 0
  }
  function motion(it) {
    const { me, was, feel, owed } = it
    if (me.speed) me.forward(me.speed * STEP)
    if (feel) slide(it)
    const at = [me.x, me.y]
    settle(it)
    // What a wall pushed back isn't owed any more.
    const [px, py] = [me.x - at[0], side() ? 0 : me.y - at[1]]
    const push = Math.hypot(px, py)
    if (feel && push > 1e-6) { const into = (owed.x * px + owed.y * py) / push; if (into < 0) { owed.x -= (into * px) / push; owed.y -= (into * py) / push } }
    if (feel?.bob) it.float = (feel.hover ?? 0) + Math.sin(clock * 2.4 + it.bob) * feel.bob
    const r = me.direction * RAD, [dx, dy] = [me.x - was.x, side() ? 0 : me.y - was.y]
    it.going = (Math.hypot(dx, dy) / STEP) * (dx * Math.sin(r) + dy * Math.cos(r) < -1e-6 ? -1 : 1)
  }
  function settle(it) {
    const { me, kind, was } = it
    const up = side() ? 'y' : 'height'
    const p = body(it), r = Math.min(p.w, p.l) / 2
    // Something that doesn't fall still goes up and down hills while it's on them.
    const stood = me.rise <= 0 && Math.abs(was[up] - it.base) < 0.05 && Math.abs(me[up] - was[up]) < 0.05
    let ground = 0
    if (kit.view !== 'top' && level.land.length) {
      ground = floor(me.x, me.y)
      const along = Math.hypot(me.x - was.x, side() ? 0 : me.y - was.y)
      // A cliff is a wall, unless they were put there. They may still slide along it.
      const steep = (x, y) => floor(x, y) - me[up] > along * STEEPEST + 0.08
      if (along > 1e-6 && (kind.about.falls || stood) && !kind.about.ground && steep(me.x, me.y)) {
        if (!side() && !steep(me.x, was.y)) me.y = was.y
        else if (!side() && !steep(was.x, me.y)) me.x = was.x
        else { me.x = was.x; me.y = side() ? me.y : was.y }
        ground = floor(me.x, me.y)
      }
    }
    let base = ground
    if (kit.view === 'top' || !kind.about.falls) {
      if (me.rise) me[up] += me.rise * STEP
      if (kit.view === '3d' && me.height < ground) { me.height = ground; me.rise = Math.max(0, me.rise) }
      if (kit.view !== 'top' && stood && level.land.length && it.base - ground < 1) me[up] = ground
    } else {
      const on = me.onGround && me.rise <= 0
      me.rise = Math.max(-28, me.rise - GRAVITY * (it.feel?.fall ?? 1) * STEP)
      me[up] += me.rise * STEP
      me.onGround = false
      if (me[up] <= ground) { me[up] = ground; land(it) }
      // Walking down a hill isn't falling off it. On a bridge over it, it would be.
      else if (on && level.land.length && was[up] - floor(was.x, was.y) < 0.02 && me[up] - ground < Math.hypot(me.x - was.x, side() ? 0 : me.y - was.y) * STEEPEST + 0.05) { me[up] = ground; land(it) }
    }
    if (kind.about.solid || kind.about.ground || (kit.view !== '3d' && !kind.about.falls && me.x === was.x && me.y === was.y)) { it.base = base; return }
    const others = all.filter((s) => s !== it && s.kind.about.solid && !s.gone && s.me.visible).flatMap(hulls)
    const close = level.solids.filter((s) => (side() ? Math.abs(s.me.x - me.x) < s.reach + p.w : Math.hypot(s.me.x - me.x, s.me.y - me.y) < s.reach + p.w + p.l))
    for (const s of [...others, ...close]) {
      const q = sized(s)
      // Who can step up onto it: whoever falls, or was standing by it.
      const steps = s.level && (kind.about.falls || stood)
      const here = s.level ? topOf(s, me.x, me.y) : q.t
      const low = s.shape === 'ramp' ? 0.5 + Math.hypot(me.x - was.x, side() ? 0 : me.y - was.y) : s.level ? STEP_UP : 0
      const top = s.me[up] + here
      /** Stands on it. Or walks down it, when it slopes. */
      const stand = () => {
        const onto = top - me[up]
        if (steps && me.rise <= 0 && onto > 0 && onto <= low) return true
        return s.shape === 'ramp' && steps && me.rise <= 0 && onto <= 0 && onto > -0.6 && Math.abs(was[up] - it.base) < 0.05 && it.base > ground
      }
      const settles = () => { me[up] = top; base = Math.max(base, top); if (kind.about.falls) land(it) }
      if (side()) {
        const dx = (p.w * 0.8 + q.w) / 2 - Math.abs(me.x - s.me.x)
        if (dx <= 0) continue
        if (s.level && stand()) { settles(); continue }
        if (me.y >= top || me.y + p.t <= s.me.y) continue
        if (was.y >= top - 0.05 && me.rise <= 0) { me.y = top; base = Math.max(base, top); land(it) }
        else if (was.y + p.t <= s.me.y + 0.05 && me.rise > 0) { me.y = s.me.y - p.t; me.rise = 0 }
        else me.x += me.x < s.me.x ? -dx : dx
      } else {
        let [x, y] = turned(me.x - s.me.x, me.y - s.me.y, -s.me.direction)
        const [hw, hl] = [q.w / 2, q.l / 2]
        const over = () => (s.shape === 'round' ? Math.hypot(x, y) < hw + r * 0.7 : overlap(box({ kind: { about: { size: { wide: p.w, long: p.l } } }, me: { x: me.x, y: me.y, direction: me.direction, size: 1 } }), box(s)))
        if (kit.view === '3d') {
          if (s.level && stand() && over()) { settles(); continue }
          if (me.height >= top || me.height + p.t <= s.me.height) continue
          if (was.height >= top - 0.05 && kind.about.falls && over()) { me.height = top; base = Math.max(base, top); land(it); continue }
          if (s.level && was.height + p.t <= s.me.height + 0.05 && me.rise > 0 && over()) { me.height = s.me.height - p.t; me.rise = 0; continue }
        }
        if (s.shape === 'round') {
          const d = Math.hypot(x, y)
          if (d >= hw + r) continue
          if (d > 1e-6) { x *= (hw + r) / d; y *= (hw + r) / d } else x = hw + r
        } else {
          const [cx, cy] = [clamp(x, -hw, hw), clamp(y, -hl, hl)]
          const d = Math.hypot(x - cx, y - cy)
          if (d >= r) continue
          if (d > 1e-6) { x = cx + ((x - cx) / d) * r; y = cy + ((y - cy) / d) * r }
          else if (hw - Math.abs(x) < hl - Math.abs(y)) x = Math.sign(x || 1) * (hw + r)
          else y = Math.sign(y || 1) * (hl + r)
        }
        const [bx, by] = turned(x, y, s.me.direction)
        me.x = s.me.x + bx
        me.y = s.me.y + by
      }
    }
    it.base = base
  }

  // ---- running blocks ----

  // A name in a block, such as Skyscraper, means every skyscraper. Inside an
  // "if" or a "when" it means the ones that made it true. That's the cast: a
  // list of who a block is about, with whoever was named first at the front.
  // Kinds that aren't in it are still all of them.

  const inside = (v, f) => { if (v && typeof v === 'object') { if (v.op) f(v); for (const x of Object.values(v)) inside(x, f) } }
  /** Every one a slot could mean, or just the one this is about. */
  const which = (key, cast) => { const c = cast.filter((i) => i.kind.key === key && !i.gone); return c.length ? c : those(key) }
  /** The same cast, but of these kinds only these. */
  const narrow = (cast, some) => [...some, ...cast.filter((c) => !some.some((i) => i.kind === c.kind))]
  /** Every pair that's touching, or near enough. The closest come first. */
  function pairs(v, cast) {
    const w = v.with ?? {}
    const near = v.op === 'near' ? value(w.steps, cast) : -1
    const out = []
    // Two different coins, even when both are in the cast.
    for (const a of which(w.a, cast)) for (const b of w.a === w.b ? those(w.b) : which(w.b, cast)) {
      if (a !== b && (near < 0 ? touching(a, b) : a.me.visible && b.me.visible && edges(a, b) <= near)) out.push([a, b])
    }
    return out.length > 1 ? out.map((p) => [gap(...p), p]).sort((a, b) => a[0] - b[0]).map((x) => x[1]) : out
  }
  /** The kinds a check asks about, one at a time. */
  function asked(v) {
    const keys = new Set()
    inside(v, (b) => {
      const tool = tools.get(b.op)
      const [key, id] = b.op.split('.')
      if (tool) for (const s of tool.slots) { if (s.takes === 'thing' && !lone(tool).has(s.name)) keys.add(b.with?.[s.name]) }
      else if (key === 'v') keys.add(b.with?.who)
      else if (id && kinds.has(key)) keys.add(key)
    })
    return [...keys].filter((k) => kinds.has(k))
  }
  /** Every way a check is true, each as a cast: this tower is near, and that one. */
  function ways(v, cast) {
    if (!v || typeof v !== 'object') return []
    glowing.add(v.id)
    const w = v.with ?? {}
    switch (v.op) {
      case 'touching': case 'near': return pairs(v, cast).map((p) => narrow(cast, p))
      case 'both': { const first = check(w.a, cast).ways; return first.length ? first.flatMap((c) => check(w.b, c).ways) : (check(w.b, cast), []) }
      case 'either': { const [a, b] = [check(w.a, cast), check(w.b, cast)]; return [...a.ways, ...b.ways.filter((c) => !a.ways.some((d) => who(c) === who(d)))] }
      case 'not': {
        // "Not on the ground" is asked of each one. "Not touching" means none are.
        const keys = asked(w.a)
        let pair = false
        inside(w.a, (b) => { pair ||= LISTED.has(b.op) })
        const some = keys.length === 1 && !pair ? which(keys[0], cast) : []
        return (some.length ? some.map((i) => narrow(cast, [i])) : [cast]).filter((c) => !check(w.a, c).yes)
      }
    }
    let casts = [[]]
    for (const key of asked(v)) {
      const some = which(key, cast)
      // Hundreds of pairs every tick would be slow. Then it's the nearest.
      if (some.length && casts.length * some.length <= MOST_PAIRS) casts = casts.flatMap((c) => some.map((i) => [...c, i]))
    }
    return casts.map((c) => narrow(cast, c)).filter((c) => simple(v, c))
  }
  /** A check that has nothing but numbers and code in it. */
  function simple(v, cast) {
    const w = v.with ?? {}
    switch (v.op) {
      case 'down': return down.has(w.key)
      case 'chance': return Math.random() * 100 < value(w.percent, cast)
      case 'compare': return than(value(w.a, cast), w.sign, value(w.b, cast))
      case 'same': return alike(any(w.a, cast), any(w.b, cast))
      case 'truth': return w.is === 'yes'
      default: return kept(v) ? as('ask', held(v, cast)) : !!act(v, cast)
    }
  }
  /** Whether a check is true, and who made it true. */
  function check(v, cast) {
    const all = ways(v, cast)
    const yes = all.length > 0
    if (v?.id) (judged[v.id] ??= { yes: 0, no: 0 })[yes ? 'yes' : 'no']++
    return { yes, ways: all, cast: all.length > 1 ? [...new Set(all.flat())] : all[0] ?? cast }
  }
  /** Just one, where only one will do: the one this is about, or else the nearest. */
  function theOne(key, cast) {
    const mine = cast.filter((i) => i.kind.key === key && !i.gone)
    if (mine.length) return mine.includes(cast[0]) ? cast[0] : nearest(cast[0], mine)
    return (cast[0] ? nearest(cast[0], those(key)) : those(key)[0]) ?? cast.find((i) => i.kind.key === key) ?? nobody(key)
  }
  /** Whether a block reads a variable: `g.score`, or `v.health` of somebody. */
  const kept = (b) => /^[gv]\./.test(b.op)
  function held(b, cast) {
    const [kind, name] = b.op.split('.')
    return kind === 'g' ? vars[name] : theOne(b.with?.who, cast).me.vars[name]
  }
  /** Whatever is in a slot that takes anything: a number, words, or yes and no. */
  function any(v, cast) {
    if (!v || typeof v !== 'object') return v ?? ''
    if (kept(v)) { glowing.add(v.id); return held(v, cast) ?? '' }
    if (v.op === 'join') { glowing.add(v.id); return as('words', tidy(any(v.with?.a, cast)) + tidy(any(v.with?.b, cast))) }
    const [key, id] = v.op.split('.')
    const kind = tools.get(v.op)?.kind ?? (id && kinds.get(key)?.about.blocks.find((m) => m.id === id)?.kind)
    return ASKS.has(v.op) || kind === 'ask' ? check(v, cast).yes : value(v, cast)
  }
  /** The number in a slot. */
  function value(v, cast) {
    if (!v || typeof v !== 'object') return num(v)
    glowing.add(v.id)
    const w = v.with ?? {}
    if (kept(v)) return num(held(v, cast))
    switch (v.op) {
      case 'sum': { const [a, b] = [value(w.a, cast), value(w.b, cast)]; return num(w.sign === '-' ? a - b : w.sign === '*' ? a * b : w.sign === '/' ? (b ? a / b : 0) : a + b) }
      case 'random': return between(value(w.a, cast), value(w.b, cast))
      case 'timer': return clock
      default: return num(act(v, cast))
    }
  }
  const between = (a, b) => { const [x, y] = [num(a), num(b)].sort((p, q) => p - q); return Number.isInteger(x) && Number.isInteger(y) ? x + Math.floor(Math.random() * (y - x + 1)) : x + Math.random() * (y - x) }
  /** Slots that aren't somebody to do it to: what to make, or who to watch. */
  function lone(tool) {
    return (tool.lone ??= new Set([...tool.code.matchAll(/\bgame\s*\.\s*(?:make|all|follow)\s*\(\s*(\w+)/g)].map((m) => m[1])))
  }
  /** The slot for who it's done to. It's done to every one of them. */
  function lead(tool) {
    const some = tool.slots.filter((s) => s.takes === 'thing' && !lone(tool).has(s.name))
    return some.find((s) => s.name === 'who') ?? some[0]
  }
  /** What a block the AI made is given: a thing, a number or a choice for each slot. */
  function fill(tool, w, cast) {
    const first = lead(tool)
    const main = first ? theOne(w[first.name], cast) : null
    // "Distance from Robot to Robot" is about two of them.
    const thing = (s) => (s === first ? main : (main && w[s.name] === main.kind.key && nearest(main, those(w[s.name]))) || theOne(w[s.name], cast)).me
    return Object.fromEntries(tool.slots.map((s) => [s.name,
      s.takes === 'thing' ? thing(s) : s.takes === 'number' ? value(w[s.name] ?? Number(s.start), cast) : s.options.includes(w[s.name]) ? w[s.name] : s.start]))
  }
  /** Runs a block that isn't logic. A mistake in it mustn't stop the game. */
  function act(b, cast) {
    const w = b.with ?? {}
    const each = (key, f) => { for (const it of which(key, cast)) if (!it.gone) f(it, narrow(cast, [it])) }
    try {
      const tool = tools.get(b.op)
      if (tool) {
        const run = (cast) => tool.f({ ...fill(tool, w, cast), game: world(b, cast).game, step: STEP })
        if (tool.kind === 'do') {
          const first = lead(tool)
          // One more slime from a slime, not from every slime, or they'd double each time.
          const copies = first && tool.slots.some((s) => s !== first && lone(tool).has(s.name) && w[s.name] === w[first.name])
          if (first && !copies) each(w[first.name], (_, cast) => run(cast))
          else run(cast)
          return 0
        }
        const out = run(cast)
        if (tool.kind === 'number' && (typeof out !== 'number' || !Number.isFinite(out))) throw new Error('It must give back a number.')
        if (tool.kind === 'ask' && typeof out !== 'boolean') throw new Error('It must give back true or false.')
        return out
      }
      if (b.op === 'sound') { hush++; if (!quiet) sound(w.sound); return 0 }
      if (b.op === 'say') return each(w.who, (it, cast) => it.me.say(any(w.text, cast)))
      if (['set', 'setwords', 'setask', 'change'].includes(b.op)) {
        const m = known(w.var)
        if (!m || m.steps) return 0
        const put = (on, cast) => { on[m.name] = b.op === 'change' ? num(on[m.name]) + value(w.by, cast) : as(m.type ?? 'number', b.op === 'setask' ? check(w.to, cast).yes : any(w.to, cast)) }
        if (m.part === 'game') put(vars, cast)
        else each(m.part, (it, cast) => put(it.me.vars, cast))
        return 0
      }
      if (b.op === 'effect' || b.op === 'check') return notes.get(`${b.op}|${String(w.text ?? '').trim()}`)?.(world(b, cast)) ?? false
      const [key, id] = b.op.split('.')
      if (!id || !kinds.has(key)) return false
      const move = kinds.get(key).about.blocks.find((m) => m.id === id)
      if (!move) return false
      const doIt = (it, cast) => special(it, id, Object.fromEntries((move.inputs ?? []).map((i) => [i.name, i.options?.length ? w[i.name] : value(w[i.name] ?? i.start, cast)])))
      return move.kind === 'do' ? each(key, doIt) : doIt(theOne(key, cast), cast)
    } catch (e) {
      trouble(e.message, '', b.id)
      return false
    } finally {
      sane(b)
    }
  }
  /** Puts right any number that isn't one. */
  function sane(b) {
    for (const it of all) if (!mend(it, it.was)) trouble(`It gave ${it.kind.name} a place, speed or size that isn't a number.`, '', b.id)
    for (const m of memory) if (!m.steps) for (const [v, who] of m.part === 'game' ? [[vars, 'the game']] : those(m.part).map((i) => [i.me.vars, i.kind.name])) {
      if (m.type && m.type !== 'number') { v[m.name] = as(m.type, v[m.name]); continue }
      if (typeof v[m.name] === 'number' ? Number.isFinite(v[m.name]) : v[m.name] !== undefined && typeof v[m.name] !== 'object') continue
      trouble(`${m.label} of ${who} stopped being a number.`, '', b.id)
      v[m.name] = m.start
    }
  }
  /** All that a block's code can reach. See skills/blocks.md. */
  function world(b, cast) {
    const keyOf = (name) => { for (const k of kinds.values()) if (k.name.toLowerCase() === String(name).toLowerCase()) return k.key; throw new Error(`There's no part called "${name}"`) }
    const one = (name) => theOne(keyOf(name), cast).me
    // Blocks say which with a thing. Old words did with its name.
    const kindOf = (what) => (typeof what === 'object' ? whose.get(what)?.kind.key : keyOf(what)) || keyOf('')
    const plays = (tools.get(b.op)?.f ?? notes.get(`${b.op}|${String(b.with?.text ?? '').trim()}`))?.plays
    const soon = (job) => { if (later.length < MOST_LATER) later.push({ b, ...job }) }
    const game = {
      vars,
      make(name, at = {}) {
        const it = join(kindOf(name), at)
        return (it ?? nobody()).me
      },
      all: (what) => those(kindOf(what)).map((i) => i.me),
      view: kit.view,
      win: (words = 'You win!') => end(true, tidy(words)),
      lose: (words = 'Game over') => end(false, tidy(words)),
      again() { restart = true },
      sound(n) { if (!plays) return; hush++; if (!quiet) sound(n) },
      message(words, seconds = 2) { hush++; news = { text: tidy(words).slice(0, 120), until: clock + clamp(num(seconds), 0, 60) } },
      follow(who, where = kit.view === '3d' ? 'behind' : 'follow') { const it = whose.get(who); if (it) { hush++; focus = it; how = where } },
      random: between,
      after: (seconds, f) => soon({ at: clock + num(seconds), f }),
      during: (seconds, f) => soon({ until: clock + num(seconds), f }),
      get seconds() { return clock },
      get pointer() { return { ...pointer } },
      edge: { left: -11, right: 11, top: side() ? 11 : 6.5, bottom: side() ? 0 : -6.5 },
    }
    return { it: cast[0]?.me ?? null, other: cast[1]?.me ?? null, one, all: game.all, game, step: STEP }
  }
  const pointer = { x: 0, y: 0 }
  function join(key, at) {
    const kind = kinds.get(key)
    if (!kind || all.length >= MOST_COPIES) return null
    const it = spawn(kind, at)
    all.push(it)
    art.add(it)
    if (at.glow) it.me.glow = at.glow
    if (mode === 'playing') for (const h of heads('made', (w) => w.part === key)) thread(h, [it])
    return it
  }
  function end(won, words) {
    hush++
    if (quiet) return
    mode = 'over'
    threads = []
    endCard = Object.assign(document.createElement('div'), { className: 'end' })
    const again = Object.assign(document.createElement('button'), { textContent: 'Play again' })
    again.onclick = () => go()
    endCard.append(Object.assign(document.createElement('div'), { textContent: words }), again)
    over.append(endCard)
    tell('over', { won })
  }

  const list = (b) => b.sub?.do ?? []
  function* run(blocks, cast, deep = 0) {
    let taken = true // Whether an if, or an else after it, has had its turn.
    for (const b of blocks) {
      if (mode === 'over') return
      if (++ops > MOST_OPS) yield
      const w = b.with ?? {}
      const chained = b.op === 'elseif' || b.op === 'else'
      if (chained && taken) continue
      glowing.add(b.id)
      if (!chained) taken = true
      switch (b.op) {
        case 'if': case 'elseif': case 'else': {
          const c = b.op === 'else' ? { yes: true, cast } : check(w.test, cast)
          taken = c.yes
          if (c.yes) yield* run(list(b), c.cast, deep)
          break
        }
        case 'repeat': for (let n = clamp(Math.round(value(w.times, cast)), 0, 100_000); n > 0; n--) { yield* run(list(b), cast, deep); yield } break
        case 'until': while (!check(w.test, cast).yes) { yield* run(list(b), cast, deep); yield } break
        case 'while': for (let c; (c = check(w.test, cast)).yes;) { yield* run(list(b), c.cast, deep); yield } break
        case 'foreach': for (const it of those(w.part)) if (!it.gone) yield* run(list(b), narrow(cast, [it]), deep); break
        case 'wait': { const till = clock + clamp(value(w.seconds, cast), 0, 3600); do yield; while (clock < till) break }
        case 'do': {
          if (deep > 40) { yield; break }
          for (const h of heads('trick', (t) => t.trick === w.trick).slice(0, 1)) { glowing.add(h.id); yield* run(list(h), cast, deep + 1) }
          break
        }
        case 'show': news = { text: tidy(any(w.text, cast)).slice(0, 120), until: clock + 2 }; break
        case 'win': end(true, 'You win!'); break
        case 'lose': end(false, 'Game over'); break
        default: act(b, cast)
      }
    }
  }

  const heads = (op, more = () => true) => play.board.map((s) => s.blocks[0]).filter((b) => b?.op === op && more(b.with ?? {}))
  /** An if that stands by itself, with any else under it. */
  function chains() {
    const out = []
    for (const s of play.board) {
      if (!s.blocks.length || s.blocks[0].sub && !['if', 'elseif', 'else', 'repeat', 'until', 'while', 'foreach'].includes(s.blocks[0].op)) continue
      s.blocks.forEach((b, i) => {
        if (b.op !== 'if') return
        let end = i + 1
        while (['elseif', 'else'].includes(s.blocks[end]?.op)) end++
        const chain = s.blocks.slice(i, end)
        let keys = false
        for (const c of chain) inside(c.with, (v) => { keys ||= v.op === 'down' })
        out.push({ chain, keys })
      })
    }
    return out
  }
  const who = (cast) => cast.map(serial).join()
  /** Starts a block running. If it already is, for the same things, it starts again. */
  function thread(hat, cast, gen = run(list(hat), cast)) {
    const id = `${hat.id}/${who(cast)}`
    glowing.add(hat.id)
    threads = threads.filter((t) => t.id !== id)
    threads.push({ id, hat: hat.id, gen, text: JSON.stringify(hat) })
  }
  function* forever(hat, blocks = list(hat), going = () => true) {
    while (going()) { glowing.add(hat.id); yield* run(blocks, []); yield }
  }
  /** Blocks that never stop, for as long as they're there. */
  function endless() {
    const on = (b) => threads.some((t) => t.hat === b.id)
    for (const b of heads('always')) if (!on(b)) thread(b, [], forever(b))
    for (const b of heads('every')) if (!on(b)) thread(b, [], (function* () {
      while (true) {
        const till = clock + clamp(value(b.with?.seconds, []), STEP, 3600)
        do yield; while (clock < till)
        glowing.add(b.id)
        yield* run(list(b), [])
      }
    })())
    for (const { chain, keys } of chains()) if (keys && !on(chain[0])) thread(chain[0], [], forever(chain[0], chain))
  }
  /** Blocks that run when something becomes true. */
  function watch() {
    const next = new Map()
    // For each pair by itself, so two coins at once are two coins.
    const each = (hat, v, away) => {
      for (const p of pairs(v, [])) {
        const id = `${v.id}/${who(p)}`
        next.set(id, p)
        if (!away && !were.has(id)) thread(hat, p)
      }
      if (away) for (const [id, p] of were) if (id.startsWith(`${v.id}/`) && !next.has(id) && p.every((i) => !i.gone)) thread(hat, p)
    }
    // The same for a check: each tower that has just come near.
    const begin = (b, all) => {
      for (const cast of all) {
        const id = `${b.id}/${who(cast)}`
        next.set(id, cast)
        if (!were.has(id)) thread(b, cast)
      }
    }
    for (const b of heads('hit')) each(b, b)
    for (const b of heads('apart')) each(b, b, true)
    for (const b of heads('whenever')) {
      begin(b, check(b.with?.test, []).ways)
    }
    for (const { chain, keys } of chains()) {
      if (keys) continue
      for (const b of chain) {
        const all = b.op === 'else' ? [[]] : check(b.with?.test, []).ways
        begin(b, all)
        if (all.length) break
      }
    }
    were = next
  }
  function hold(key) {
    for (const b of heads('hold', (w) => w.key === key)) if (!threads.some((t) => t.hat === b.id)) thread(b, [], forever(b, list(b), () => down.has(key)))
  }
  function press(key) {
    if (!key || down.has(key)) return
    down.add(key)
    if (mode !== 'playing') return
    for (const b of heads('key', (w) => w.key === key)) thread(b, [])
    hold(key)
  }
  function lift(key) {
    if (!down.delete(key) || mode !== 'playing') return
    for (const b of heads('letgo', (w) => w.key === key)) thread(b, [])
  }

  function go() {
    reset()
    mode = 'playing'
    told.clear()
    for (const b of heads('start')) thread(b, [])
    endless()
    // Keys they never let go of since last time still count.
    for (const k of down) hold(k)
    drawKeys()
    // The first part is the main one, whichever was put down first.
    focus = [...kinds.values()].filter((k) => !k.about.ground).flatMap((k) => those(k.key))[0] ?? all[0] ?? null
    window.focus()
  }
  function still() {
    mode = 'still'
    // Comes after any pulse still on its way, so the page never thinks it's playing.
    tell('stopped')
    reset()
    drawKeys()
  }

  function tick() {
    ops = 0
    clock += STEP
    for (const it of all) remember(it)
    for (const t of [...threads]) {
      if (mode === 'over' || !threads.includes(t)) continue
      try { if (t.gen.next().done) threads = threads.filter((x) => x !== t) } catch (e) { threads = threads.filter((x) => x !== t); trouble(e.message) }
    }
    const due = later
    later = []
    for (const j of due) {
      if (mode === 'over') break
      const soon = j.at === undefined
      if (!soon && j.at > clock) { later.push(j); continue }
      try { j.f(STEP) } catch (e) { trouble(e.message, '', j.b.id); continue } finally { sane(j.b) }
      if (soon && j.until > clock) later.push(j)
    }
    if (mode === 'over') return
    for (const it of all) if (!it.gone) motion(it)
    if (mode === 'playing') watch()
    if (all.some((i) => i.gone)) {
      for (const i of all) if (i.gone) { art.drop(i); i.bubble?.remove() }
      all = all.filter((i) => !i.gone)
    }
  }
  const numbers = new WeakMap()
  let last = 0
  const serial = (o) => { if (!numbers.has(o)) numbers.set(o, ++last); return numbers.get(o) }

  // ---- what's drawn on top ----

  const counted = () => memory.filter((m) => m.show).flatMap((m) => {
    if (m.part === 'game') return [{ text: `${m.label}: ${tidy(vars[m.name] ?? m.start)}` }]
    const some = those(m.part).filter((i) => i.me.visible)
    // One of them is written at the top. More, and each wears its own.
    return some.map((it) => ({ it: some.length > 1 ? it : null, text: some.length > 1 ? `${m.label}: ${tidy(it.me.vars[m.name])}` : `${it.kind.name}’s ${m.label}: ${tidy(it.me.vars[m.name])}` }))
  })
  let wrote = ''
  function drawVars() {
    const now = mode === 'still' && !memory.length ? [] : counted()
    const top = now.filter((n) => !n.it).map((n) => n.text)
    if (top.join('\n') !== wrote) {
      wrote = top.join('\n')
      varsBox.replaceChildren(...top.map((t) => Object.assign(document.createElement('span'), { textContent: t })))
    }
    for (const el of over.querySelectorAll('.badge')) el.remove()
    const lines = new Map()
    for (const n of now) if (n.it) lines.set(n.it, [...(lines.get(n.it) ?? []), n.text])
    for (const [it, text] of lines) {
      const at = art.onScreen(it)
      if (!at) continue
      const el = Object.assign(document.createElement('div'), { className: 'badge', textContent: text.join(' · ') })
      el.style.left = `${at.x}px`
      el.style.top = `${at.y}px`
      over.append(el)
    }
    if (news && news.until < clock) news = null
    const el = over.querySelector('.news')
    if (!news) el?.remove()
    else if (el) el.textContent = news.text
    else over.append(Object.assign(document.createElement('div'), { className: 'news', textContent: news.text }))
  }
  function drawSaying() {
    for (const it of all) {
      if (it.saying && it.saying.until < clock) it.saying = null
      if (!it.saying) { it.bubble?.remove(); it.bubble = null; continue }
      if (!it.bubble) { it.bubble = Object.assign(document.createElement('div'), { className: 'say' }); over.append(it.bubble) }
      if (it.bubble.textContent !== it.saying.text) it.bubble.textContent = it.saying.text
      const at = art.onScreen(it)
      it.bubble.style.display = at ? '' : 'none'
      if (at) { it.bubble.style.left = `${clamp(at.x, 60, innerWidth - 60)}px`; it.bubble.style.top = `${clamp(at.y, 40, innerHeight)}px` }
    }
  }
  let touch = matchMedia('(pointer: coarse)').matches
  function drawKeys() {
    const used = new Set()
    if (touch && mode === 'playing') inside(play.board, (b) => { if (['down', 'key', 'hold', 'letgo'].includes(b.op)) used.add(b.with?.key) })
    const left = document.createElement('div')
    const right = document.createElement('div')
    for (const k of used) {
      const b = Object.assign(document.createElement('button'), { textContent: KEY_SIGNS[k] ?? k })
      b.setAttribute('aria-label', `Key ${k}`)
      b.onpointerdown = (e) => { e.preventDefault(); b.classList.add('on'); press(k) }
      b.onpointerup = b.onpointercancel = b.onpointerleave = () => { b.classList.remove('on'); lift(k) }
      ;(['a', 'd', 'left', 'right'].includes(k) ? left : right).append(b)
    }
    keysBox.replaceChildren(left, right)
  }

  // ---- hands ----

  let drag = null
  const point = (e) => { const at = art.ground(e.clientX, e.clientY); if (at) { pointer.x = clamp(at.x, -1e4, 1e4); pointer.y = clamp(at.y, -1e4, 1e4) } }
  const pickable = (it) => it && (!it.kind.about.ground || it.kind.key === view.part)
  function hands(canvas) {
    canvas.addEventListener('pointerdown', (e) => {
      window.focus()
      if (e.pointerType === 'touch' && !touch) { touch = true; drawKeys() }
      const it = art.pick(e.clientX, e.clientY, all)
      if (mode === 'playing') { point(e); if (it) for (const b of heads('tapped', (w) => w.part === it.kind.key)) thread(b, [it]); return }
      if (mode !== 'still') return
      const at = art.ground(e.clientX, e.clientY)
      if (!at) return
      canvas.setPointerCapture(e.pointerId)
      if (pickable(it)) {
        if (it.kind.key !== view.part || it.place !== view.place) { view.part = it.kind.key; view.place = it.place; tell('picked', { part: it.kind.key, place: it.place }) }
        drag = { it, dx: it.me.x - at.x, dy: it.me.y - at.y, moved: false }
      } else drag = { at: { x: e.clientX, y: e.clientY }, pan: { ...view.pan } }
    })
    canvas.addEventListener('pointermove', (e) => {
      if (mode === 'playing') point(e)
      if (!drag || mode !== 'still') return
      if (!drag.it) {
        const [a, b] = [art.ground(drag.at.x, drag.at.y), art.ground(e.clientX, e.clientY)]
        if (a && b) { view.pan.x = clamp(view.pan.x + a.x - b.x, -200, 200); view.pan.y = clamp(view.pan.y + a.y - b.y, -200, 200); drag.at = { x: e.clientX, y: e.clientY } }
        return
      }
      const at = art.ground(e.clientX, e.clientY)
      if (!at) return
      const snap = (n) => Math.round(n * 2) / 2
      drag.it.me.x = clamp(snap(at.x + drag.dx), -200, 200)
      drag.it.me.y = clamp(snap(at.y + drag.dy), side() ? Math.min(0, floor(drag.it.me.x)) : -200, 200)
      // It rides over the hills as it's dragged.
      if (play.level) { const { x, y } = drag.it.me; const to = resting({ x, y, height: play.places.find((p) => p.id === drag.it.place)?.height }, drag.it.kind); drag.it.me.height = num(to.height); if (side()) drag.it.me.y = to.y }
      remember(drag.it)
      drag.moved = true
    })
    const drop = () => {
      if (drag?.it && drag.moved) tell('placed', { id: drag.it.place, x: drag.it.me.x, y: drag.it.me.y })
      drag = null
    }
    canvas.addEventListener('pointerup', drop)
    canvas.addEventListener('pointercancel', drop)
    canvas.addEventListener('wheel', (e) => { if (mode === 'still') { e.preventDefault(); view.zoom = clamp(view.zoom * Math.exp(e.deltaY / 500), 0.3, 4) } }, { passive: false })
  }
  addEventListener('keydown', (e) => {
    const k = keyName(e)
    if (!k || e.metaKey || e.ctrlKey || e.altKey) return
    if (mode === 'playing' && ['space', 'up', 'down', 'left', 'right'].includes(k)) e.preventDefault()
    if (!e.repeat) press(k)
    // Held since before the game could hear it, such as when the window looked away.
    else if (!down.has(k)) { down.add(k); if (mode === 'playing') hold(k) }
  })
  addEventListener('keyup', (e) => lift(keyName(e)))
  addEventListener('blur', () => [...down].forEach(lift))

  // ---- trying a block, and testing a part ----

  /** Who a block would be about, and whether it runs again and again. */
  function setting(id) {
    for (const s of play.board) for (const top of s.blocks) {
      let path = null
      const find = (b, way) => {
        if (b.id === id) path = [...way, b]
        for (const v of [...Object.values(b.with ?? {}), ...Object.values(b.sub ?? {}).flat()]) if (!path && v && typeof v === 'object') find(v, [...way, b])
      }
      find(top, [])
      if (!path) continue
      const cast = []
      const add = (key) => { const it = those(key).find((i) => !cast.includes(i)); if (it) cast.push(it) }
      const about = (b) => { const w = b?.with ?? {}; for (const k of ['a', 'b', 'part']) if (typeof w[k] === 'string') add(w[k]) }
      for (const b of path.slice(0, -1).reverse()) { about(b); inside(b.with, (v) => { if (LISTED.has(v.op)) about(v) }) }
      const alone = chains().find((c) => c.chain.includes(top))
      return { block: path.at(-1), cast, often: ['always', 'hold'].includes(path[0].op) || !!alone?.keys }
    }
    return null
  }
  function tryOut(id) {
    if (mode === 'over') still()
    if (mode === 'still') { reset(); mode = 'trying' }
    const at = setting(id)
    if (!at || mode !== 'trying') return
    const { block, cast, often } = at
    tryEnds = clock + 1.6
    const tool = tools.get(block.op)
    const [key, move] = block.op.split('.')
    const kind = tool?.kind ?? kinds.get(key)?.about.blocks.find((b) => b.id === move)?.kind ?? (['effect', 'do', 'say', 'show', 'sound', 'set', 'setwords', 'setask', 'change'].includes(block.op) ? 'do' : '')
    if (kind !== 'do') return
    thread(block, cast, (function* () { for (let n = often || tool?.again || kinds.get(key)?.about.blocks.find((b) => b.id === move)?.held ? HELD_TRIES : 1; n > 0; n--) { yield* run([block], cast); yield } })())
  }
  /** Runs new blocks where nobody sees them. Gives what went wrong, by op. */
  function rehearse(ops) {
    const wrong = {}
    let now = ''
    listen = (text, block) => { if (block) wrong[now] ??= text }
    quiet = true
    try {
      for (const op of ops) {
        now = op
        const tool = tools.get(op)
        if (!tool) { wrong[op] ??= 'The code has a mistake in it.'; continue }
        const things = [...kinds.values()].filter((k) => !k.about.ground)
        const some = things.length ? things : [...kinds.values()]
        const block = (pick, many) => ({ id: 'new', op, with: Object.fromEntries(tool.slots.map((s, i) => [s.name,
          s.takes === 'thing' ? some[(pick + (many === 'same' ? 0 : i)) % some.length]?.key ?? '' : s.takes === 'number' ? (many === 'zero' ? 0 : many === 'big' ? 100 : many === 'less' ? -5 : num(s.start)) : many === 'big' ? s.options.at(-1) : s.start])) })
        const set = (stirred) => {
          reset()
          mode = 'trying'
          for (const k of kinds.values()) if (!those(k.key).length) join(k.key, { x: 3, y: 0 })
          // Something to undo first, so "stop" and "show" have work to do.
          if (stirred) for (const it of all) { Object.assign(it.me, { speed: 5, rise: 4, size: 2, glow: '#ff0000', visible: false }); it.me.x += 2; for (const k in it.me.vars) if (typeof it.me.vars[k] === 'number') it.me.vars[k] += 3 }
          hush = 0
        }
        /** All that happens in a while, step by step, since a shake ends where it began. */
        const live = (b, times) => { let seen = ''; for (let i = 0; i < 24 && !wrong[op]; i++) { if (b && i < times) act(b, []); tick(); seen += state() } return seen }
        const state = () => [hush, all.length, JSON.stringify(vars), ...all.map((it) => STATE.map((k) => it.me[k].toFixed(3)).join() + it.me.visible + it.me.glow + it.noise + JSON.stringify(it.me.vars) + JSON.stringify(it.me.data))].join('|')
        // Every kind of thing, and every sort of number.
        for (let pick = 0; pick < Math.min(some.length, 4); pick++) for (const many of ['start', 'zero', 'big', 'less', 'same']) {
          if (wrong[op]) break
          set(pick % 2)
          live(block(pick, many), tool.again ? 20 : 2)
        }
        if (tool.kind !== 'do' || wrong[op]) continue
        // It should do something, for something, some of the time.
        const differs = (stirred, pick) => { set(stirred); const before = live(null, 0); set(stirred); return live(block(pick, 'start'), tool.again ? 20 : 1) !== before }
        if (![0, 1].some((stirred) => some.some((_, pick) => differs(stirred, pick)))) wrong[op] ??= 'It does nothing that anybody could see or count.'
      }
    } finally {
      quiet = false
      listen = null
      restart = false
      mode = 'still'
      reset()
    }
    return wrong
  }

  /** Everything a part must get right before a child sees it. */
  function test(kind) {
    const wrong = []
    const problem = (t) => { if (wrong.length < 8 && !wrong.includes(t)) wrong.push(t) }
    quiet = true
    const size = kind.about.size
    const fresh = () => { const it = spawn(kind, { x: 0, y: 0, direction: kit.view === 'side' ? 90 : 0 }); all.push(it); it.me.onGround = true; if (kit.view !== '3d') art.looks(it); return it } // Drawn once first, as it is in a game.
    const live = (it, ticks, each) => {
      for (let i = 0; i < ticks; i++) {
        clock += STEP
        remember(it)
        each?.(i)
        motion(it)
        kind.code.animate?.(it.me, STEP)
      }
    }
    const state = (it) => STATE.map((k) => it.me[k].toFixed(3)).join() + it.me.visible + it.me.glow + it.noise + art.looks(it)
    const done = (it) => { all = all.filter((x) => x !== it) }
    const guard = (what, f) => { try { return f() } catch (e) { problem(`${what}: ${e.message}`) } }
    guard('Making it', () => {
      const it = fresh()
      const m = art.measure(it.model.group)
      if (m) {
        if (m.triangles > 20_000) problem(`The model has ${Math.round(m.triangles)} triangles. Keep it under 20,000.`)
        for (const k of ['wide', 'long', 'tall']) if (m[k] > size[k] * 1.6 + 0.3 || m[k] < size[k] * 0.5 - 0.3) problem(`The model is ${m[k].toFixed(1)} ${k}, but "size" says ${size[k]}. Make them match.`)
      } else art.looks(it)
      live(it, 45)
      const { x, y, height, speed, direction, rise } = it.me
      if (Math.abs(x) > 0.01 || Math.abs(y) > 0.01 || Math.abs(height) > 0.01 || speed || direction !== (kit.view === 'side' ? 90 : 0) || Math.abs(rise) > 0.01) problem('It moves by itself. A part must stay still until the game moves it.')
      if (it.noise) problem('It makes effects or says things by itself. Only moves may do that.')
      done(it)
    })
    for (const b of kind.about.blocks) {
      const starts = Object.fromEntries((b.inputs ?? []).map((i) => [i.name, i.start]))
      guard(`The block "${b.id}"`, () => {
        if (b.kind !== 'do') { const it = fresh(); special(it, b.id, starts); done(it); return }
        // Something to undo first, so that "stop" and "close" have work to do.
        const others = kind.about.blocks.filter((o) => o.kind === 'do' && o !== b)
        const differs = ([speed, first]) => {
          const [a, c] = [fresh(), fresh()]
          for (const it of [a, c]) { it.me.speed = speed; if (first) { special(it, first.id, {}); live(it, 10) } }
          live(a, 24, () => special(a, b.id, starts))
          live(c, 24)
          // For a moment, as something that blinks may be between two blinks.
          let changed = false
          for (let i = 0; i < 12 && !changed; i++) { changed = state(a) !== state(c); live(a, 1); live(c, 1) }
          done(a); done(c)
          return changed
        }
        if (![[0], [5], ...others.map((o) => [0, o])].some(differs)) problem(`The block "${b.id}" does nothing you can see.`)
      })
      for (const pick of ['min', 'max', 'zero']) guard(`The block "${b.id}" with its ${pick} number`, () => {
        const it = fresh()
        const given = Object.fromEntries((b.inputs ?? []).map((i) => [i.name, i.options?.length ? i.options.at(-1) : pick === 'zero' ? 0 : (i[pick] ?? i.start)]))
        live(it, 20, () => special(it, b.id, given))
        art.looks(it)
        done(it)
      })
    }
    if (kind.about.blocks.length) guard('Blocks in any order', () => {
      const it = fresh()
      live(it, 200, () => { const b = kind.about.blocks[Math.floor(Math.random() * kind.about.blocks.length)]; special(it, b.id, {}) })
      art.looks(it)
      done(it)
    })
    if (typeof kind.code.covers === 'function') guard('covers()', () => { if (typeof kind.code.covers(0, 0) !== 'boolean') problem('covers() must give back true or false.') })
    quiet = false
    return wrong
  }

  // ---- the clock ----

  const tally = () => memory.filter((m) => m.used).map((m) => [m.part === 'game' ? m.label : `${m.of}’s ${m.label}`, m.part === 'game' ? vars[m.name] : those(m.part)[0]?.me.vars[m.name]]).filter(([, v]) => v !== undefined)
  let before = performance.now()
  let spoke = 0
  function frame(now) {
    const seconds = Math.min((now - before) / 1000, 0.25)
    before = now
    if (mode === 'playing' || mode === 'trying') {
      extra += seconds
      while (extra >= STEP && (mode === 'playing' || mode === 'trying')) {
        extra -= STEP
        tick()
        if (restart) { restart = false; go() }
      }
      if (mode === 'trying' && clock > tryEnds) still()
    }
    for (const it of all) {
      try { it.kind.code.animate?.(it.me, seconds) } catch (e) { trouble(e.message, it.kind.key) }
      art.place(it, mode === 'still' ? 1 : clamp(extra / STEP, 0, 1))
    }
    const picked = all.find((i) => i.kind.key === view.part && i.place === view.place) ?? all.find((i) => i.kind.key === view.part)
    try {
      art.draw(seconds, { ...view, all, picked, held: !!drag, still: mode === 'still' || mode === 'trying', how, focus: mode === 'still' || mode === 'trying' ? picked ?? all[0] : focus && !focus.gone ? focus : all[0] }, mode === 'still' ? 1 : clamp(extra / STEP, 0, 1))
    } catch (e) { trouble(e.message) }
    drawSaying()
    drawVars()
    if (now - spoke > 150) {
      spoke = now
      if (mode !== 'still') tell('pulse', { glow: [...glowing], judged, vars: Object.fromEntries(tally()), mode })
      glowing.clear()
    }
    requestAnimationFrame(frame)
  }

  /** Gets the library, if there's a level to build with it. Without it, the rest of the level is still there. */
  const stock = (p) => library(p.level).catch((e) => trouble(`The level: ${e.message}`))

  /** New blocks while the game runs. Only what changed starts again. */
  async function change(m) {
    const next = m.play
    await stock(next)
    const places = JSON.stringify([play.places, play.looks, play.level, memory]) !== JSON.stringify([next.places, next.looks, next.level, m.memory ?? memory])
    play = next
    await understand(m)
    for (const m of memory) {
      if (m.part === 'game') equip(vars, m)
      else for (const i of those(m.part)) equip(i.me.vars, m, i)
    }
    if (mode === 'still' || mode === 'trying') { if (places || mode === 'trying') still(); return }
    if (mode !== 'playing') return
    const now = new Map()
    for (const s of play.board) for (const b of s.blocks) now.set(b.id, JSON.stringify(b))
    threads = threads.filter((t) => now.get(t.hat) === t.text)
    endless()
    for (const k of down) hold(k)
    drawKeys()
  }
  /** Takes in the blocks the AI made. */
  async function understand({ memory: kept, tools: given, notes: old }) {
    if (kept) memory = kept
    const load = async (text) => {
      if (!made.has(text)) {
        const url = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }))
        try { made.set(text, (await import(url)).default) } finally { URL.revokeObjectURL(url) }
      }
      return made.get(text)
    }
    const all = async (list, each) => {
      const next = new Map()
      await Promise.all(Object.entries(list).map(async ([key, v]) => { try { next.set(key, await each(v)) } catch (e) { trouble(e.message, '', key) } }))
      return next
    }
    const ready = async (code) => { const f = await load(code); return Object.assign((w) => f(w), { plays: PLAYS.test(code) }) }
    if (given) tools = await all(given, async (t) => ({ ...t, f: await ready(t.code) }))
    if (old) notes = await all(old, ready)
  }

  // One at a time, because learning new code takes a moment.
  let turn = Promise.resolve()
  addEventListener('message', (e) => {
    if (e.source === parent && e.data?.maker) turn = turn.then(() => hear(e.data))
  })
  async function hear(m) {
    try {
      if (m.maker === 'open') {
        kit = { ...kit, ...m.kit }
        art = kit.view === '3d' ? await make3d(home, kit) : make2d(home, kit)
        art.resize()
        addEventListener('resize', () => art.resize())
        hands(art.canvas)
        play = m.play ?? play
        await stock(play)
        await understand(m)
        for (const p of m.parts ?? []) try { await learn(p) } catch (err) { trouble(err.message, p.key) }
        view.part = m.part ?? ''
        reset()
        if (!m.testing) requestAnimationFrame(frame)
        tell('open')
      } else if (m.maker === 'test') {
        let errors
        try { errors = test(await learn(m.part)) } catch (err) { errors = [err.message] }
        tell('tested', { errors })
      } else if (m.maker === 'part') {
        await learn(m.part)
        if (mode === 'playing') still()
        else reset()
      } else if (m.maker === 'rehearse') tell('rehearsed', { errors: rehearse(m.ops) })
      else if (m.maker === 'play') await change(m)
      else if (m.maker === 'go') go()
      else if (m.maker === 'still') still()
      else if (m.maker === 'try') tryOut(m.block)
      else if (m.maker === 'sound') sound(m.name)
      else if (m.maker === 'look') { if (view.part !== m.part || view.place !== (m.place ?? '')) view.whole = null; if (view.part !== m.part) { view.pan = { x: 0, y: 0 }; view.zoom = 1 } view.part = m.part; view.place = m.place ?? '' }
      else if (m.maker === 'watch') {
        // By a timer, since a game that's out of sight, as on a phone, isn't drawn.
        clearInterval(watching?.timer)
        watching = m.on ? { draft: m.draft, timer: setInterval(report, 150) } : null
        if (watching) report()
      }
      else if (m.maker === 'whole') {
        // All of it at once, until they pick something.
        const [a, b, c, d] = level.box
        const highest = Math.max(4, ...level.solids.map((s) => s.me.y + s.kind.about.size.tall), ...play.places.map((p) => num(p.y) + 2))
        view.whole = m.on ? (side() ? [a, Math.min(-1.5, ...level.land.map((l) => num(l.height))), c, Math.max(highest, ((c - a) * innerHeight) / innerWidth - 4)] : [a, b, c, d]) : null
        view.pan = { x: 0, y: 0 }
        view.zoom = 1
      } else if (m.maker === 'hulls') view.hulls = m.on
      else if (m.maker === 'zoom') view.zoom = clamp(view.zoom * m.by, 0.3, 4)
    } catch (err) { trouble(err.message, m.part?.key ?? '') }
  }
  // For tests: what's going on, as plain numbers.
  window.makerPeek = () => ({ mode, clock, vars: { ...vars }, parts: all.map((i) => ({ name: i.kind.name, ...Object.fromEntries(STATE.map((k) => [k, Math.round(i.me[k] * 100) / 100])), vars: { ...i.me.vars }, visible: i.me.visible, onGround: i.me.onGround, colours: i.kind.about.colours, touch: i.kind.about.touch?.length ?? 0 })) })
  tell('hello')
}
