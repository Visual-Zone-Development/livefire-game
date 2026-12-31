// The 3D world, drawn with Babylon.js on its own canvas under the kit's 2D UI canvas.
//
// Three modes on one scene:
//   idle      nothing drawn and nothing loaded: the home screens show a still (screens/home-art.js)
//   backdrop  the map from the floor plan, the camera orbiting it (lobby, settings)
//   match     a first-person camera, soldiers, pads, drops, grenades, tracers and the gun in your hands
//
//   const world = createWorld(canvas, { w: 1280, h: 800 })
//   world.setMap(name)          a key of MAPS (maps.js): 'relay', 'bastion', 'grid', or 'range'
//   world.setMode('idle' | 'backdrop' | 'match')   the first that isn't idle starts the loading
//   match frame: world.setView({ x, y, z, yaw, pitch, roll, fov }); world.syncPlayers(view.p, meId)
//                world.setPads(view.pads); world.syncDrops(view.dr); world.syncGrenades(view.g); world.syncRockets(view.r); world.setGun(code, pose)
//   effects:     world.tracer(from, to, color), world.muzzle(pos), world.boom(pos, radius, kind), world.launch(pos, dir, rear), world.flashSoldier(id, kind)
//   world.project([x, y, z]) → { x, y, visible, depth } in the HUD's space
//   world.resize(w, h)         the window changed shape
//   each frame:  world.render(dt, visible)
//
// The pieces: MapView (map-view.js), SoldierRoster (soldiers.js), FirstPersonGun, TracerPool,
// GrenadeViews, RocketViews, DropViews, the effects (fx.js), the look (look.js: lighting, post, quality tier),
// the backdrop (backdrop.js: sky, far skyline, motes, from the map's theme in themes.js),
// and the models (models.js) and ragdolls (physics.js), which load in the background.
// If WebGL isn't available the world is a no-op and the game draws flat.
import { Engine } from '@babylonjs/core/Engines/engine'
import { Scene } from '@babylonjs/core/scene'
import { Camera } from '@babylonjs/core/Cameras/camera'
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera'
import { UniversalCamera } from '@babylonjs/core/Cameras/universalCamera'
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight'
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight'
import { Vector3, Matrix } from '@babylonjs/core/Maths/math.vector'
import { Viewport } from '@babylonjs/core/Maths/math.viewport'
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color'
import { GlowLayer } from '@babylonjs/core/Layers/glowLayer'
import '@babylonjs/core/Rendering/outlineRenderer' // the shield's glowing edge on a hit soldier
import { localLight } from './first-person-feel.js'
import { MAPS } from '../core/maps.js'
import { createMap } from '../core/map.js'
import { TUNING } from '../core/tuning.js'
import { FP_LIGHT_MASK, loadModels } from './models.js'
import { createPhysics } from './physics.js'
import { Effects } from './fx.js'
import { BlastDetail } from './blast-detail.js'
import { Look } from './look.js'
import { PALETTE, Materials } from './palette.js'
import { MapView } from './map-view.js'
import { Backdrop } from './backdrop.js'
import { SoldierRoster } from './soldiers.js'
import { FirstPersonGun } from './first-person-gun.js'
import { TracerPool } from './tracers.js'
import { GrenadeViews } from './grenade-views.js'
import { RocketViews } from './rocket-views.js'
import { DropViews } from './drop-views.js'
import { SceneLoad } from './scene-load.js'
import { paceShaders } from './shader-pace.js'

// The backdrop camera: closer and lower than a plan view, so the map reads as a place (owner's pick
// 2026-12-06). tilt: radians from straight down; dist: metres from the map's middle.
const ORBIT = { tilt: 1.08, dist: 46 }
const ORBIT_SPEED = 0.06 // radians a second the backdrop camera circles the map
const FOOT_PROBE = 0.02 // metres: half the width of the patch of floor read under a foot

export function createWorld(canvas, { w = 1280, h = 800, phone = false } = {}) {
  let engine
  try {
    // adaptToDeviceRatio false: the world renders at the game's space (1280×800 or the window's shape, pixel ratio ≤ 1) and fitCanvas
    // scales the canvas; the 2D HUD on top stays crisp at the screen's DPR.
    engine = new Engine(canvas, !phone, { stencil: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' }, false)
  } catch (e) {
    console.warn('No 3D: WebGL is not available.', e)
    canvas.style.display = 'none'
    return new NoWorld()
  }
  paceShaders(engine)
  engine.setSize(w, h)
  return new World(canvas, engine, { w, h, phone })
}

export class World {
  constructor(canvas, engine, { w, h, phone }) {
    this.canvas = canvas
    this.engine = engine
    this.phone = phone
    this.w = w
    this.h = h
    this.ready = true
    // Issue #13 (a docked Steam Deck draws the map wrong): Babylon rebuilds everything after a lost
    // WebGL context, and forcing a loss here leaves the map intact, so this only counts them for the
    // ?debug overlay, to see whether docking loses the context at all.
    this.contextLosses = 0
    engine.onContextLostObservable.add(() => {
      this.contextLosses++
      console.warn('The WebGL context was lost; Babylon restores it when the browser does.')
    })
    this.mode = 'idle'
    this.started = false // the map, the models and Havok are asked for (start)
    this.t = 0
    this.models = null // set once the real models load
    this.physics = null // set once Havok starts
    // the floor under a soldier's feet (foot-plant.js): the rules' own map of what is drawn
    this.ground = null // { name, map }
    this.floorAt = (x, z, maxY, radius = FOOT_PROBE) => this.#groundMap()?.surfaceUnder(x, z, radius, maxY) ?? -Infinity
    this.footIk = 'auto' // debug: 'on' or 'off' forces the foot IK whatever the tier and distance
    this.#buildScene()
    this.materials = new Materials(this.scene)
    const detail = new BlastDetail(this.scene, () => this.#groundMap(), () => this.mode === 'match' && this.look.tier === 'high')
    this.effects = new Effects(this.scene, detail, () => this.compactCombat)
    this.backdrop = new Backdrop(this.scene, this.look)
    this.map = new MapView(this)
    this.soldiers = new SoldierRoster(this)
    this.gun = new FirstPersonGun(this, this.eye)
    this.tracers = new TracerPool(this.scene, this.materials)
    this.grenades = new GrenadeViews(this.scene, this.effects)
    this.rockets = new RocketViews(this.scene, this.materials, this.effects)
    this.drops = new DropViews(this)
  }

  /** Load the models, Havok and a map, once: when the player first leaves the home screens. */
  start(map = 'bastion') {
    if (this.started) return
    this.started = true
    this.#loadInBackground()
    this.map.show(map)
  }

  get compactCombat() {
    return this.phone && this.look.tier !== 'high'
  }

  #buildScene() {
    const scene = (this.scene = new Scene(this.engine))
    if (location.search.includes('debug')) globalThis.__babylonScene = scene // for the ?debug inspector and leak checks
    // the haze's colour and density are the map's theme's (look.setTheme)
    scene.clearColor = Color4.FromColor3(Color3.FromHexString(PALETTE.void), 1)
    scene.fogMode = Scene.FOGMODE_EXP2
    scene.skipPointerMovePicking = true
    scene.autoClear = true

    // two cameras: orbiting the map, and your eyes
    const orbit = (this.orbit = new ArcRotateCamera('orbit', -Math.PI / 2.6, ORBIT.tilt, ORBIT.dist, new Vector3(0, 0.5, 0), scene))
    orbit.fov = 0.9
    orbit.minZ = 0.5
    orbit.maxZ = 400
    const eye = (this.eye = new UniversalCamera('eye', new Vector3(0, 1.6, 0), scene))
    eye.minZ = 0.03
    eye.maxZ = 400
    eye.fovMode = Camera.FOVMODE_HORIZONTAL_FIXED
    eye.fov = (TUNING.look.fov * Math.PI) / 180
    eye.inputs.clear()
    scene.activeCamera = orbit

    const sky = new HemisphericLight('sky', new Vector3(0.2, 1, 0.1), scene)
    sky.intensity = 1.0
    sky.groundColor = Color3.FromHexString('#1a2533')
    const sun = new DirectionalLight('sun', new Vector3(-0.45, -1, 0.35), scene)
    sun.intensity = 0.7
    // Camera-relative soft key. Only the local arms and held model catch it.
    const key = new DirectionalLight('visor-key', new Vector3(0.85, -0.55, -0.4).normalize(), scene)
    key.parent = eye
    key.includeOnlyWithLayerMask = FP_LIGHT_MASK
    key.diffuse = Color3.FromHexString('#daeaff')
    key.intensity = 4.2
    this.visorKey = key
    const glow = new GlowLayer('glow', scene, { mainTextureFixedSize: this.phone ? 256 : 512, blurKernelSize: 40 })
    glow.intensity = 0.7
    this.look = new Look(scene, [eye, orbit], glow, this.phone)
  }

  /** Real models and Havok load in the background; until then the block stand-ins and death clips do. */
  #loadInBackground() {
    this.modelsLoaded = loadModels(this.scene)
      .then((m) => {
        this.models = m
        this.soldiers.clear()
        this.gun.reset()
        this.map.upgradePads()
        this.drops.clear() // and the dropped ones
      })
      .catch((e) => console.warn('Models failed to load; using placeholders.', e))
    createPhysics(this.scene)
      .then((ph) => {
        this.physics = ph
        if (ph && this.map.name) ph.setMap(createMap(MAPS[this.map.name]))
      })
      .catch((e) => console.warn('Physics failed to start; deaths use the death clip.', e))
  }

  // ---- what's shown ------------------------------------------------------------------------------

  setMap(name) {
    const changed = this.map.name !== name
    this.start(name)
    this.map.show(name)
    if (changed && this.mode !== 'idle') this.#prepareScene()
  }
  /** The rules' own map of the one that is drawn (its floors and ramps), built when first asked for. */
  #groundMap() {
    const name = this.map.name
    if (this.ground?.name !== name) this.ground = MAPS[name] ? { name, map: createMap(MAPS[name]) } : null
    return this.ground?.map ?? null
  }
  /** The map the world is drawing (debug, and checks that it matches the game's). */
  currentMap() {
    return this.map.name
  }

  setMode(next) {
    if (next === this.mode) return
    this.mode = next
    if (next !== 'idle') this.start()
    this.scene.activeCamera = next === 'match' ? this.eye : this.orbit
    this.loading = null
    if (next !== 'idle') this.#prepareScene()
    this.gun.show(next === 'match')
    if (next !== 'match') {
      this.soldiers.clear()
      this.grenades.clear()
      this.rockets.clear()
      this.drops.clear()
      this.setPads(null)
    }
  }

  #prepareScene() {
    const guns = this.mode === 'match' && this.modelsLoaded.then(() => {
      this.models?.allowGuns()
      return this.models?.prefetchGuns()
    })
    this.loading = new SceneLoad([this.map.loaded, guns])
  }

  /** 'high' or 'low' (Settings → Graphics). */
  setQuality(q) {
    this.look.setQuality(q)
  }
  /** 'high', 'low' or 'light' (no GPU, or too slow): what's actually rendering. */
  tier() {
    return this.look.tier
  }

  // ---- a match frame ------------------------------------------------------------------------------

  setView({ x, y, z, yaw, pitch, roll = 0, fov }) {
    this.eye.position.set(x, y, z)
    this.eye.rotation.set(-pitch, yaw, roll)
    if (fov) this.eye.fov = fov
  }
  syncPlayers(players, meId) {
    this.soldiers.sync(players, meId)
  }
  setPads(on) {
    this.map.setPads(on)
  }
  syncDrops(drops) {
    this.drops.sync(drops)
  }
  syncGrenades(g) {
    this.grenades.sync(g, this.t)
  }
  syncRockets(r) {
    this.rockets.sync(r, this.t)
  }
  /** How a rocket in flight is heard: (pos) → a loop handle (sound.loop('rocket', pos)). */
  rocketSound(start) {
    this.rockets.sound = start
  }
  setGun(code, pose) {
    if (code && MAPS[this.map.name]) {
      const key = this.visorKey
      const [r, g, b] = localLight(MAPS[this.map.name], this.eye.position)
      const k = 1 - Math.exp(-12 * (pose?.dt ?? 1 / 60))
      const c = key.diffuse
      c.set(c.r + (r - c.r) * k, c.g + (g - c.g) * k, c.b + (b - c.b) * k)
      key.specular.copyFrom(c)
    }
    this.gun.set(code, pose)
    // setView resets rotation each frame. Apply this frame's recoil once
    // the gun has advanced, so the shot and camera impulse land together.
    if (code) {
      const kick = this.gun.viewKick
      this.eye.rotation.x -= kick[0]
      this.eye.rotation.y += kick[1]
    }
  }

  // ---- your gun -----------------------------------------------------------------------------------

  /** A shot from your gun: recoil and shake (returns how hard to shake the camera, 0..1). */
  fpFire(code) {
    return this.gun.fire(code)
  }
  /** Where your gun's muzzle is in the world, or null before the models load. */
  fpMuzzle() {
    return this.gun.muzzle()
  }
  /**
   * Where your gun's muzzle is for an eye at `at` looking (yaw, pitch): its offset from the camera
   * applied to this frame's view, so tracers and casings don't trail behind while you strafe or
   * turn (the camera itself only moves when the frame is drawn). Null before the models load.
   */
  fpMuzzleAt(at, yaw, pitch) {
    const local = this.gun.muzzleLocal(this.eye)
    if (!local) return null
    const kick = this.gun.viewKick
    const w = Vector3.TransformCoordinates(local, Matrix.RotationYawPitchRoll(yaw + kick[1], -(pitch + kick[0]), 0))
    return [at[0] + w.x, at[1] + w.y, at[2] + w.z]
  }

  // ---- effects ------------------------------------------------------------------------------------

  tracer(from, to, colour, opts) {
    this.tracers.fire(from, to, colour, opts)
  }
  /** A muzzle flash; own: your gun's, drawn in the first-person layer so the gun can't hide it. */
  muzzle(pos, size = 0.22, own = false, code) {
    this.effects.flash(pos, size, { code, group: own ? 1 : 0, parent: own ? this.gun.muzzleNode() : null })
  }
  /** A blast going off: kind 'frag' or 'rocket' (a rocket's is bigger and hotter). */
  boom(pos, radius, kind = 'frag') {
    this.effects.explosion([pos[0], pos[1] + 0.3, pos[2]], radius, kind)
  }
  /**
   * A rocket leaving a launcher at pos, flying dir. rear: the tube's back end, for the backblast (someone
   * else's); with none it's your own, whose smoke stays out of your way.
   */
  launch(pos, dir, rear = null) {
    this.effects.launch(pos, dir, { rear, own: !rear })
  }
  impact(pos, kind, normal, incoming, surface) {
    this.effects.impact(pos, kind, normal, incoming, surface)
  }
  shieldPop(pos, point) {
    this.effects.shieldPop(pos, point)
  }
  clearDecals() {
    this.effects.clearDecals()
  }
  /** Slow the effects (1 = normal): the hit-stop on a kill. */
  setEffectsTime(k) {
    this.effects.setTimeScale(k)
  }
  casing(pos, right, code, aim, motion) {
    this.effects.casing(pos, right, code, aim, motion)
  }
  muzzleLight(pos, strength) {
    this.effects.muzzleLight(pos, strength)
  }

  // ---- soldiers -----------------------------------------------------------------------------------

  flashSoldier(id, kind, point, remaining, dir) {
    this.soldiers.flash(id, kind, point, remaining, dir)
  }
  /** How a soldier was last hit, for their ragdoll if it kills: { dir (unit vector), power, lift?, spin? } (soldiers.js). */
  knock(id, k) {
    this.soldiers.knock(id, k)
  }
  /** Where a soldier's body is right now (its hips, so a ragdoll's too), or null. */
  bodyOf(id) {
    return this.soldiers.bodyOf(id)
  }
  /** Where a soldier's chest is (for effects), or null. */
  chestOf(id) {
    return this.soldiers.chestOf(id)
  }
  /** How many ragdolls are moving right now (debug). */
  ragdolls() {
    return this.physics?.count ?? -1
  }

  // ---- debug --------------------------------------------------------------------------------------

  drawCalls() {
    return this.scene.getActiveMeshes().length
  }

  // ---- drawing ------------------------------------------------------------------------------------

  /** The window changed shape: render at w × h (game units, pixel ratio 1; the light tier halves it itself). */
  resize(w, h) {
    if (w === this.w && h === this.h) return
    this.w = w
    this.h = h
    this.look.resize(w, h)
    this.#viewport = null
  }

  /** A world point on the HUD's space (w × h): { x, y, visible, depth }. */
  project(p) {
    this.#tmp ??= new Vector3()
    this.#viewport ??= new Viewport(0, 0, this.w, this.h)
    this.#tmp.set(p[0], p[1], p[2])
    const cam = this.scene.activeCamera
    // the viewport is already in HUD pixels: scaling it again (toGlobal) put every point far off screen
    const v = Vector3.Project(this.#tmp, Matrix.IdentityReadOnly, this.scene.getTransformMatrix(), this.#viewport)
    const local = Vector3.TransformCoordinates(this.#tmp, cam.getViewMatrix())
    return { x: v.x, y: v.y, visible: local.z > 0.1 && v.x > -50 && v.x < this.w + 50 && v.y > -50 && v.y < this.h + 50, depth: local.z }
  }
  #tmp = null
  #viewport = null

  /** Draw one frame (or nothing, while the world is hidden behind an opaque screen). */
  render(dt, visible = true, frameSeconds = dt) {
    const load = this.loading
    if (!visible) {
      this.canvas.style.visibility = 'hidden'
      return
    }
    // Skip the temporary block scene entirely during downloads. Don't spend
    // the player's first frames compiling shaders for meshes about to be discarded.
    if (load?.waiting(this.scene, performance.now())) {
      this.canvas.style.visibility = 'hidden'
      return
    }
    this.t += dt
    if (this.mode === 'backdrop') this.orbit.alpha = -Math.PI / 2.6 + this.t * ORBIT_SPEED
    this.map.spin(this.t, this.look.tier === 'light')
    this.soldiers.update(dt)
    this.effects.update(dt)
    this.physics?.update(dt)
    this.look.frame(frameSeconds)
    this.models?.rim(this.look.tier !== 'light') // the rim light costs a little per pixel: off without a GPU
    this.backdrop.setMotes(this.look.tier !== 'light')
    this.backdrop.follow(this.scene.activeCamera)
    this.tracers.update(dt)
    this.rockets.light = this.look.tier === 'light'
    this.rockets.update(dt, this.t)
    this.engine.beginFrame()
    this.scene.render()
    this.engine.endFrame()
    if (load?.rendered(this.scene)) this.loading = null
    this.canvas.style.visibility = this.loading ? 'hidden' : 'visible'
  }
}

/** No WebGL: a world that draws nothing, so the game still runs (flat). */
class NoWorld {
  ready = false
  render() {}
  resize() {}
  fpFire() {
    return 0
  }
  fpMuzzle() {
    return null
  }
  fpMuzzleAt() {
    return null
  }
  ragdolls() {
    return -1
  }
  chestOf() {
    return null
  }
  bodyOf() {
    return null
  }
  project() {
    return { x: 0, y: 0, visible: false }
  }
  drawCalls() {
    return 0
  }
  tier() {
    return '-'
  }
  currentMap() {
    return ''
  }
}
for (const name of ['flashSoldier', 'knock', 'impact', 'shieldPop', 'clearDecals', 'setEffectsTime', 'casing', 'muzzleLight', 'setMap', 'setQuality', 'setMode', 'setView', 'syncPlayers', 'setPads', 'syncDrops', 'syncGrenades', 'syncRockets', 'setGun', 'tracer', 'muzzle', 'boom', 'launch', 'rocketSound']) {
  NoWorld.prototype[name] = () => {}
}
