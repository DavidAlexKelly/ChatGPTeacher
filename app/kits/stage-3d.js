// A 3D place ready to fill: picture, light, sky, floor, shadows, weather, resizing.
import * as THREE from 'three'
import { bare, clamp, configure, extend, lerp, num } from 'kits/core'
import { loop } from 'kits/loop'
const SPEC = {
  settings: { sky: '#8fd3ff', horizon: '#dff3ff', floor: '#6fbf5b', floorSize: 400, light: 2.6, glow: 2, sun: '#fff4e0', fog: [80, 260], fov: 60, shadows: true, weather: '', far: 600, stars: false, sharp: 2 },
  presets: {
    day: {},
    sunset: { sky: '#ff8c5a', horizon: '#ffd3a1', floor: '#8a7f4d', sun: '#ffb066', light: 2.2, glow: 1.4 },
    night: { sky: '#0b1236', horizon: '#26305e', floor: '#2c4a3a', sun: '#aebfff', light: 1, glow: 0.9, stars: true },
    space: { sky: '#03040c', horizon: '#080a1a', floor: '', fog: null, glow: 0.8, stars: true, far: 4000 },
    snow: { sky: '#cfe6f5', horizon: '#ffffff', floor: '#f4fbff', weather: 'snow' },
    desert: { sky: '#7ec8f0', horizon: '#ffe9c4', floor: '#e6c27a' },
    underwater: { sky: '#0b6e99', horizon: '#0f8fb8', floor: '#d8c48a', fog: [8, 70], light: 1.6 },
    indoor: { sky: '#3a3f4b', horizon: '#3a3f4b', floor: '#b8895a', fog: null, light: 1.8, glow: 2.4 },
    candy: { sky: '#ffb3e6', horizon: '#ffe6f7', floor: '#a7f0c0' },
  },
  hooks: ['onResize'],
}
/** Quick shapes. shape('box', { size: [1, 2, 1], color: 'red', at: [0, 1, 0] }). */
export function shape(kind = 'box', { size = 1, color = '#ffffff', at = [0, 0, 0], turn = [0, 0, 0], shiny = 0.2, glow, clear, flat = false } = {}) {
  const [a, b = a, c = a] = [size].flat().map((v) => Math.max(1e-3, Math.abs(num(v, 1))))
  const make = {
    box: () => new THREE.BoxGeometry(a, b, c), ball: () => new THREE.SphereGeometry(a / 2, 24, 16), cylinder: () => new THREE.CylinderGeometry(a / 2, a / 2, b, 24),
    cone: () => new THREE.ConeGeometry(a / 2, b, 24), ring: () => new THREE.TorusGeometry(a / 2, b / 2, 12, 32), pill: () => new THREE.CapsuleGeometry(a / 2, Math.max(0.01, b - a), 6, 16),
    disc: () => new THREE.CylinderGeometry(a / 2, a / 2, 0.05, 32), gem: () => new THREE.OctahedronGeometry(a / 2), rock: () => new THREE.DodecahedronGeometry(a / 2), plane: () => new THREE.PlaneGeometry(a, b),
  }[kind]
  if (!make) throw new Error(`There's no shape "${kind}". There are: box, ball, cylinder, cone, ring, pill, disc, gem, rock, plane`)
  const m = new THREE.Mesh(make(), new THREE.MeshStandardMaterial({ color, roughness: 1 - clamp(shiny, 0, 1), metalness: shiny > 0.7 ? 0.5 : 0, emissive: glow ?? '#000000', transparent: clear !== undefined, opacity: clear ?? 1, flatShading: flat }))
  m.position.set(...at); m.rotation.set(...turn); m.castShadow = m.receiveShadow = true
  return m
}
export const group = (...things) => { const g = new THREE.Group(); g.add(...things); return g }
export function stage3d(options) {
  const me = configure('stage-3d', SPEC, options)
  bare(me.sky)
  const renderer = new THREE.WebGLRenderer({ antialias: true, canvas: undefined })
  renderer.domElement.style.cssText = 'display:block;width:100vw;height:100vh'
  document.body.prepend(renderer.domElement)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(num(me.fov, 60, 10, 140), 1, 0.05, num(me.far, 600, 10, 1e5))
  camera.position.set(0, 6, 12); camera.lookAt(0, 1, 0)
  scene.add(camera)
  const shade = Object.assign(document.createElement('canvas'), { width: 4, height: 256 })
  const picture = new THREE.CanvasTexture(shade)
  picture.colorSpace = THREE.SRGBColorSpace
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), new THREE.MeshBasicMaterial({ map: picture, side: THREE.BackSide, fog: false, depthWrite: false }))
  dome.renderOrder = -10; dome.frustumCulled = false
  const hemi = new THREE.HemisphereLight(me.horizon, me.floor || me.sky, num(me.glow))
  const sun = new THREE.DirectionalLight(me.sun, num(me.light))
  scene.add(dome, hemi, sun, sun.target)
  renderer.shadowMap.enabled = sun.castShadow = !!me.shadows
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 160 })
  let floor = null
  if (me.floor) {
    floor = new THREE.Mesh(new THREE.PlaneGeometry(num(me.floorSize, 400, 1), num(me.floorSize, 400, 1)), new THREE.MeshStandardMaterial({ color: me.floor, roughness: 1 }))
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true
    scene.add(floor)
  }
  const dots = (count, spread, size, color) => { const p = new Float32Array(count * 3).map(() => (Math.random() * 2 - 1) * spread); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); const m = new THREE.Points(g, new THREE.PointsMaterial({ size, color, fog: false, sizeAttenuation: size < 1 })); m.frustumCulled = false; return m }
  if (me.stars) {
    const s = dots(900, 1, 2, '#ffffff'); const p = s.geometry.attributes.position
    for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i).normalize().multiplyScalar(0.95); p.setXYZ(i, v.x, v.y, v.z) }
    s.renderOrder = -9; s.material.depthWrite = false; dome.add(s)
  }
  let falling = null
  const WEATHER = { rain: [900, 0.12, '#bfe0ff', 26, 0], snow: [700, 0.18, '#ffffff', 3, 1], leaves: [160, 0.35, '#e07b39', 2, 3], bubbles: [250, 0.2, '#d9f6ff', -2, 1], dust: [300, 0.08, '#ffe9b0', 0.2, 1] }
  extend(me, {
    THREE, renderer, scene, camera, sun, canvas: renderer.domElement, floorMesh: floor,
    /** Adds things, and gives back the first. */
    add(...things) { scene.add(...things); return things[0] },
    remove(...things) { for (const t of things) { t.removeFromParent(); t.traverse?.((o) => { o.geometry?.dispose() }) } },
    /** Changes the look, all at once or a bit at a time: look('night', 0.2) in every frame. */
    look(to, part = 1) {
      const want = typeof to === 'string' ? { ...SPEC.settings, ...SPEC.presets[to] } : to
      const c = new THREE.Color()
      for (const k of ['sky', 'horizon', 'sun']) if (want[k]) me[k] = `#${c.set(me[k]).lerp(new THREE.Color(want[k]), clamp(part, 0, 1)).getHexString()}`
      for (const k of ['light', 'glow']) if (want[k] !== undefined) me[k] = lerp(num(me[k]), num(want[k]), clamp(part, 0, 1))
      if (floor && want.floor) floor.material.color.lerp(new THREE.Color(want.floor), clamp(part, 0, 1))
      const pen = shade.getContext('2d'); const g = pen.createLinearGradient(0, 0, 0, 256)
      g.addColorStop(0, me.sky); g.addColorStop(0.5, me.horizon); g.addColorStop(1, me.horizon)
      pen.fillStyle = g; pen.fillRect(0, 0, 4, 256); picture.needsUpdate = true
      hemi.color.set(me.horizon); hemi.intensity = me.glow; sun.color.set(me.sun); sun.intensity = me.light
      scene.fog = me.fog ? new THREE.Fog(me.horizon, ...me.fog) : null
    },
    /** rain, snow, leaves, bubbles, dust, or nothing. */
    setWeather(name) {
      if (falling) { me.remove(falling); falling = null }
      const w = WEATHER[name]
      if (w) { falling = dots(w[0], 18, w[1], w[2]); falling.userData = { fall: w[3], sway: w[4] }; scene.add(falling) }
      me.weather = w ? name : ''
    },
    resize() {
      renderer.setPixelRatio(Math.min(devicePixelRatio, num(me.sharp, 2, 0.5, 3))); renderer.setSize(innerWidth, innerHeight, false)
      camera.aspect = innerWidth / Math.max(1, innerHeight); camera.updateProjectionMatrix(); me.onResize?.(innerWidth, innerHeight)
    },
    /** Moves the sky, sun and weather to a camera. `draw` does it for you. */
    ready(dt = 0, by = camera) {
      dome.position.copy(by.position); dome.scale.setScalar(by.far * 0.9)
      sun.target.position.set(by.position.x, 0, by.position.z - 6); sun.position.copy(sun.target.position).add(new THREE.Vector3(24, 50, 18))
      if (falling) {
        const p = falling.geometry.attributes.position; const { fall, sway } = falling.userData
        for (let i = 0; i < p.count; i++) { let y = p.getY(i) - fall * dt; if (y < -18) y += 36; if (y > 18) y -= 36; p.setY(i, y); if (sway) p.setX(i, p.getX(i) + Math.sin(y + i) * sway * dt * 0.5) }
        p.needsUpdate = true; falling.position.copy(by.position)
      }
    },
    /** Draws one frame. `run` does it for you. */
    draw(dt = 0) { me.ready(dt); renderer.render(scene, camera) },
    /** Runs `update(dt)` and draws, for every frame. Gives back the loop, which has pause and timers. */
    run: (update, options) => loop(update, { ...options, draw: (dt) => me.draw(dt) }),
    /** Which of these is under a point on the screen? */
    pick(x, y, things) {
      const r = renderer.domElement.getBoundingClientRect(); const ray = new THREE.Raycaster(); camera.updateMatrixWorld()
      ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), camera)
      const hit = ray.intersectObjects(things ?? scene.children.filter((o) => o !== dome), true)[0]
      if (!hit) return null
      let object = hit.object
      while (things && object && !things.includes(object)) object = object.parent
      return { object, point: hit.point, distance: hit.distance }
    },
    /** Where a place in the world is on the screen, for a label. Null when it's behind you. */
    onScreen(at) { const v = new THREE.Vector3(at.x, at.y ?? 0, at.z).project(camera); return v.z > 1 ? null : { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight } },
    /** Puts a mesh where a kit's thing is, facing the same way. */
    follow(mesh, thing, up = 0) { mesh.position.set(num(thing.x), num(thing.y) + up, num(thing.z)); mesh.rotation.set(num(thing.pitch), num(thing.heading), typeof thing.roll === 'number' ? num(thing.roll) : 0, 'YXZ') },
  })
  me.look({}); me.setWeather(me.weather)
  addEventListener('resize', me.resize); me.resize()
  return me
}
stage3d.spec = SPEC
export { THREE }
