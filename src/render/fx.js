// Combat effects: muzzle flashes, sparks, shield shards, dust, explosions, casings, the
// muzzle light and bullet-hole decals. Pooled, so nothing allocates per shot. The flipbook sheets
// come from tools/make_vfx.py (4 × 4 frames of 128 px); the soft glow is drawn in code.
//
//   const fx = new Effects(scene)
//   fx.flash(pos, size, { group, parent }) a muzzle flash (group 1 = your own, over the gun; with a
//                                         parent node it rides that node, e.g. your gun's muzzle)
//   fx.impact(pos, 'shield' | 'health' | 'head' | 'wall', normal?)
//   fx.shieldPop(pos)                     a shield breaking: flash, light, shards and arcs (no ring: issue #5)
//   fx.explosion(pos, radius)             fireball, smoke, debris, a shockwave ring out to radius, light, scorch
//   fx.trail(pos, dir, n)                 a few puffs of a rocket's smoke trail, drifting back along -dir
//   fx.decal(pos, normal, size?)          a bullet hole / scorch on a surface (fades after a while)
//   fx.clearDecals()                      e.g. on a new round or map
//   fx.casing(pos, right)                 brass flying out to the right
//   fx.muzzleLight(pos, strength)
//   fx.setTimeScale(k)                   slow every effect (hit-stop on a kill; 1 = normal)
//   fx.update(dt)
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem'
import '@babylonjs/core/Particles/particleSystemComponent' // the scene animates particle systems only with this
import { Texture } from '@babylonjs/core/Materials/Textures/texture'
import { PointLight } from '@babylonjs/core/Lights/pointLight'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder'
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder'
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder'
import { Vector3, Quaternion } from '@babylonjs/core/Maths/math.vector'
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color'
import { TUNING } from '../core/tuning.js'
import { radialTexture } from './textures.js'

const SHEET = (n) => new URL(`../../assets/textures/vfx_${n}.webp`, import.meta.url).href
const CELLS = 4 // frames per row in every sheet
const DECALS = 64
const DECAL_LIFE = 14 // seconds before a bullet hole fades out
const POOL = 6 // particle systems per kind, reused in turn
const FLASHES = 6 // muzzle flash billboards, reused in turn

const COLORS = {
  shield: [new Color4(0.75, 0.95, 1, 1), new Color4(0.3, 0.75, 1, 1)],
  health: [new Color4(1, 0.85, 0.6, 1), new Color4(1, 0.45, 0.15, 1)],
  head: [new Color4(1, 1, 1, 1), new Color4(1, 0.8, 0.4, 1)],
  flesh: [new Color4(1, 0.42, 0.18, 1), new Color4(0.55, 0.08, 0.03, 1)], // a hit with no shield left: deep red-orange, heavy
  wall: [new Color4(1, 0.95, 0.75, 1), new Color4(1, 0.7, 0.3, 1)],
  dust: [new Color4(0.78, 0.8, 0.84, 0.7), new Color4(0.62, 0.65, 0.7, 0.5)],
  brass: [new Color4(1, 0.82, 0.4, 1), new Color4(0.85, 0.62, 0.25, 1)],
  ember: [new Color4(1, 0.75, 0.35, 1), new Color4(1, 0.35, 0.08, 1)],
  flash: [new Color4(1, 0.97, 0.88, 1), new Color4(1, 0.85, 0.6, 1)]
}

// How a blast differs by what went off: a rocket's is bigger and hotter than a frag's, with more thrown out
// and a wider scorch (sizes and counts are multiples of the frag's; light is its peak).
const BLAST = {
  frag: { size: 1, count: 1, light: 22, scorch: 3.6, core: false },
  rocket: { size: 1.3, count: 1.5, light: 32, scorch: 4.6, core: true }
}
const POP_SIZE_FROM = 12 // metres: past this a shield pop's shards are drawn bigger, up to 2.5×, so it reads far away
const toVector = (p) => (p instanceof Vector3 ? p : new Vector3(p[0], p[1], p[2]))
/** Show a random frame of a flipbook sheet. */
function randomCell(tex) {
  const k = Math.floor(Math.random() * CELLS * CELLS)
  tex.uOffset = (k % CELLS) / CELLS
  tex.vOffset = Math.floor(k / CELLS) / CELLS
}

export class Effects {
  #pools = {} // kind → { list, i }
  #systems = [] // every particle system, so a time scale reaches them all
  #sheets = {}
  #flashI = 0
  #decalI = 0

  constructor(scene) {
    this.scene = scene
    this.timeScale = 1
    // One soft round glow, drawn once.
    this.glowTex = radialTexture(scene, 'fx-dot', 64, [[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,0.8)'], [1, 'rgba(255,255,255,0)']])
    this.flashes = this.#buildFlashes()
    this.wave = this.#buildWave()
    this.ball = this.#buildBall()
    this.decals = this.#buildDecals()
    // one shared point light: muzzle flashes, shield pops and blasts
    const light = (this.light = new PointLight('fx-muzzle', new Vector3(), scene))
    light.diffuse = new Color3(1, 0.85, 0.55)
    light.specular = new Color3(0, 0, 0)
    light.range = 9
    light.intensity = 0
    this.lightT = 0
    this.lightPeak = 0
    this.lightLife = 0.05
  }

  // ---- what the game asks for -------------------------------------------------------------------

  /**
   * A muzzle flash. On your own gun the flash is a child of the muzzle (parent), so it moves with the
   * gun and shrinks with the first-person rig instead of hanging in the air where the muzzle was.
   */
  flash(p, size = 0.22, { group = 0, parent = null } = {}) {
    const f = this.flashes[this.#flashI]
    this.#flashI = (this.#flashI + 1) % this.flashes.length
    f.m.parent = parent
    if (parent) f.m.position.set(0, 0, size * 0.6)
    else f.m.position.copyFrom(toVector(p))
    f.m.renderingGroupId = group
    f.size = size * (2.2 + Math.random() * 0.8)
    f.m.scaling.setAll(f.size)
    f.m.rotation.z = Math.random() * Math.PI * 2
    randomCell(f.tex)
    f.m.setEnabled(true)
    f.t = 0
  }

  /**
   * A shot landing: on a shield, on health, on a head, on a body with no shield left ('flesh': heavy
   * dark-red sparks and a dark puff, nothing blue, so you can tell at a glance their shield is down),
   * or on a wall (with dust and a bullet hole).
   */
  impact(p, kind, normal = null) {
    const pos = toVector(p)
    const n = normal ? toVector(normal) : null
    if (kind === 'shield') this.#burst('shield', pos, 18, { speed: [1.5, 4.5], size: [0.03, 0.07], life: [0.15, 0.3], spread: 0.9 })
    else if (kind === 'flesh') {
      this.#burst('flesh', pos, 16, { speed: [2.5, 6.5], size: [0.045, 0.08], life: [0.12, 0.28], gravity: 14, spread: 0.9, streak: true })
      this.#puffs('smoke', pos, 2, { life: [0.35, 0.6], size: [0.25, 0.4], speed: [0.4, 0.9], spread: 0.5, tint: 0.22, pool: 'flesh-puff' })
    }
    else if (kind === 'health') this.#burst('health', pos, 12, { speed: [3, 7], size: [0.04, 0.07], life: [0.1, 0.22], gravity: 9, spread: 0.8, streak: true })
    else if (kind === 'head') this.#burst('head', pos, 18, { speed: [3, 8], size: [0.05, 0.08], life: [0.12, 0.26], gravity: 6, spread: 1, streak: true })
    else {
      this.#burst('wall', pos, 7, { speed: [3, 7], size: [0.04, 0.07], life: [0.08, 0.2], gravity: 12, dir: n, spread: 0.6, streak: true })
      this.#puffs('smoke', pos, 2, { life: [0.5, 0.8], size: [0.25, 0.45], speed: [0.3, 0.7], dir: n, spread: 0.3, tint: 0.55 })
      if (n) this.decal(pos, n, 0.16 + Math.random() * 0.06)
    }
  }

  /**
   * A shield breaking: shards and arcs flung out and a burst of light; the body itself flashes
   * (soldiers.js 'pop', then crackles). No ring and no glowing ball around it (issue #5: like Halo).
   */
  shieldPop(p) {
    const pos = toVector(p)
    // Far away the shards are drawn bigger, so a pop across the map still reads as one.
    const cam = this.scene.activeCamera?.globalPosition
    const far = cam ? Math.min(2.5, Math.max(1, Vector3.Distance(cam, pos) / POP_SIZE_FROM)) : 1
    const shards = this.#burst('shard', pos, 90, { speed: [3, 10], size: [0.04, 0.11], life: [0.3, 0.65], gravity: 6, spread: 1, colors: [new Color4(0.9, 1, 1, 1), new Color4(0.35, 0.8, 1, 1)], pool: 'pop-shard' })
    shards.minSize = 0.04 * far
    shards.maxSize = 0.11 * far
    this.#burst('shard', pos, 26, { speed: [4, 9], size: [0.03, 0.05], life: [0.25, 0.45], gravity: 2, spread: 1, streak: true, colors: [new Color4(1, 1, 1, 1), new Color4(0.5, 0.9, 1, 1)], pool: 'pop-arc' })
    this.flashLight(pos, [0.55, 0.9, 1], 11, 0.36, 10)
  }

  /**
   * A blast: fireball, smoke, debris, a shockwave ring out to the radius, light and a scorch. kind 'rocket'
   * goes off bigger and hotter than a frag (BLAST), with a white-hot core and dirt thrown up.
   */
  explosion(p, radius = TUNING.grenade.radius, kind = 'frag') {
    const B = BLAST[kind] ?? BLAST.frag
    const z = B.size
    const n = (c) => Math.round(c * B.count)
    const pos = toVector(p)
    const up = (y) => pos.add(new Vector3(0, y * z, 0))
    const sized = (a) => [a[0] * z, a[1] * z]
    // a big fireball, a core flash, thick smoke, and debris thrown well out
    this.#puffs('explosion', pos, 9, { life: [0.5, 0.8], size: sized([2, 3.6]), speed: sized([0.8, 2.4]), spread: 1, additive: false, pool: 'blast-fire' })
    this.#puffs('explosion', up(0.4), 5, { life: [0.25, 0.45], size: sized([1.8, 3]), speed: sized([0.6, 2]), spread: 0.8, additive: true, pool: 'blast-hot' })
    this.#puffs('explosion', up(0.3), 3, { life: [0.12, 0.2], size: sized([3.2, 4.4]), speed: [0, 0.3], spread: 0.3, additive: true, pool: 'blast-glare' })
    this.#puffs('smoke', up(0.5), n(10), { life: [1.4, 2.4], size: sized([1.8, 3.2]), speed: sized([0.5, 1.5]), spread: 1, gravity: 0.6, tint: 0.52, pool: 'blast-smoke' })
    this.#burst('wall', pos, n(60), { speed: sized([8, 18]), size: [0.05, 0.11], life: [0.25, 0.6], gravity: 14, spread: 1, streak: true, pool: 'blast-debris' })
    this.#burst('dust', pos, n(24), { speed: sized([3, 7]), size: [0.08, 0.16], life: [0.5, 0.9], gravity: 6, spread: 1, pool: 'blast-dust' })
    // a white-hot flash the instant it goes off
    this.#burst('flash', up(0.3), 3, { speed: [0, 0.2], size: sized([3.5, 5]), life: [0.06, 0.1], spread: 0.1, pool: 'blast-flash' })
    if (B.core) {
      // a rocket's: a white core that hangs a beat longer, and dark dirt and chunks thrown up out of it
      this.#puffs('explosion', up(0.3), 4, { life: [0.18, 0.3], size: sized([2.2, 3]), speed: [0, 0.4], spread: 0.4, additive: true, pool: 'blast-core' })
      this.#burst('flesh', pos, 30, { speed: [6, 13], size: [0.06, 0.12], life: [0.5, 0.9], gravity: 16, dir: new Vector3(0, 1.4, 0), spread: 0.8, colors: [new Color4(0.24, 0.2, 0.17, 1), new Color4(0.1, 0.09, 0.08, 1)], pool: 'blast-dirt' })
    }
    // glowing embers thrown up that arc down and fade
    this.#burst('ember', up(0.2), n(36), { speed: sized([4, 10]), size: [0.04, 0.08], life: [0.8, 1.6], gravity: 9, dir: new Vector3(0, 1.2, 0), spread: 1, streak: true, pool: 'blast-ember' })
    // dust rolling out along the floor in a ring (six directions: a pool holds six systems)
    const floor = new Vector3(pos.x, Math.max(0.1, pos.y - 0.15), pos.z)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      this.#puffs('smoke', floor, 3, { life: [0.9, 1.4], size: sized([1, 1.8]), speed: sized([5, 8]), spread: 0.08, dir: new Vector3(Math.cos(a), 0.05, Math.sin(a)), tint: 0.62, pool: 'blast-ring' })
    }
    this.#aftermath(pos)
    // the fireball shell
    const ball = this.ball
    ball.mesh.position.copyFrom(up(0.2))
    ball.r = radius * 0.28 * (B.core ? 1.1 : 1)
    ball.t = 0
    ball.mesh.setEnabled(true)
    // the shockwave: you can read the blast's reach on the floor
    const wave = this.wave
    wave.mesh.position.set(pos.x, Math.max(0.05, pos.y - 0.2), pos.z)
    wave.r = radius
    wave.t = 0
    wave.mesh.setEnabled(true)
    this.flashLight(up(0.6), [1, 0.6, 0.3], B.light, 0.45 * z, 22 * z)
    this.decal(new Vector3(pos.x, Math.max(0, pos.y - 0.25), pos.z), new Vector3(0, 1, 0), B.scorch)
  }

  /**
   * A rocket leaving a launcher: a hard flash, sparks out ahead and smoke at the muzzle that hangs in the
   * air; and (seen from outside) the backblast, a flash and a cone of smoke blown out of the tube's rear.
   * own: your own launcher, where the smoke stays small and rises off the muzzle, so it never hides what
   * you fired at. (Sparks are dots, not streaks: a streak flying straight along your view smears into a line.)
   */
  launch(p, dir, { rear = null, own = false } = {}) {
    const pos = toVector(p)
    const d = toVector(dir)
    this.#burst('flash', pos.add(d.scale(0.2)), 2, { speed: [0, 0.3], size: own ? [0.4, 0.6] : [0.9, 1.3], life: [0.05, 0.08], spread: 0.1, pool: 'launch-flash' })
    this.#burst('ember', pos, 14, { speed: [5, 12], size: [0.025, 0.05], life: [0.1, 0.25], gravity: 4, dir: d, spread: 0.35, pool: 'launch-spark' })
    if (own) this.#puffs('smoke', pos, 3, { life: [0.7, 1.1], size: [0.25, 0.5], speed: [0.4, 0.9], spread: 0.25, dir: new Vector3(0, 1, 0), gravity: 0.4, tint: 0.8, pool: 'launch-smoke-own' })
    else this.#puffs('smoke', pos.add(d.scale(0.4)), 7, { life: [1.4, 2.2], size: [0.5, 1.1], speed: [0.6, 2.2], spread: 0.35, dir: d.add(new Vector3(0, 0.2, 0)), gravity: 0.3, tint: 0.78, pool: 'launch-smoke' })
    if (rear) {
      const r = toVector(rear)
      const back = d.scale(-1)
      this.#burst('flash', r, 2, { speed: [0, 0.3], size: [0.8, 1.2], life: [0.05, 0.09], spread: 0.1, pool: 'back-flash' })
      this.#puffs('explosion', r.add(back.scale(0.3)), 3, { life: [0.12, 0.22], size: [0.6, 1], speed: [2, 4], spread: 0.3, dir: back, additive: true, pool: 'back-fire' })
      this.#puffs('smoke', r.add(back.scale(0.5)), 8, { life: [1, 1.8], size: [0.6, 1.3], speed: [3, 7], spread: 0.35, dir: back, gravity: 0.2, tint: 0.7, pool: 'back-smoke' })
    }
    this.flashLight(pos, [1, 0.7, 0.4], 7, 0.14, 14)
  }

  /**
   * A rocket's trail, left behind it as it flies: a short hot flame streak, and smoke puffs that drift
   * back and spread as they fade, hanging in the air a moment so you can see where it came from.
   */
  trail(p, dir, n = 1) {
    const pos = toVector(p)
    const back = new Vector3(-dir[0], -dir[1] + 0.15, -dir[2])
    this.#burst('ember', pos, 4, { speed: [1, 3], size: [0.07, 0.13], life: [0.05, 0.12], dir: back, spread: 0.2, pool: 'trail-fire' })
    this.#puffs('smoke', pos, n, { life: [1.2, 1.9], size: [0.35, 0.8], speed: [0.3, 0.9], spread: 0.25, dir: back, gravity: 0.25, tint: 0.72, pool: 'trail' })
  }

  /** A bullet hole or scorch on a surface (fades after a while). */
  decal(p, normal, size = 0.18) {
    const d = this.decals[this.#decalI]
    this.#decalI = (this.#decalI + 1) % this.decals.length
    const n = toVector(normal).normalize()
    // A plane faces -z; turn it so it faces along the normal, and spin it randomly about it.
    const q = Quaternion.FromLookDirectionLH(n.scale(-1), Math.abs(n.y) > 0.9 ? Vector3.Forward() : Vector3.Up())
    d.m.rotationQuaternion = q.multiply(Quaternion.RotationAxis(Vector3.Forward(), Math.random() * Math.PI * 2))
    d.m.position.copyFrom(toVector(p).add(n.scale(0.012)))
    d.m.scaling.setAll(size)
    randomCell(d.tex)
    d.m.material.alpha = 1
    d.m.setEnabled(true)
    d.t = 0
  }

  clearDecals() {
    for (const d of this.decals) d.m.setEnabled(false)
  }

  /** Brass flying out to the right. */
  casing(p, right) {
    this.#burst('brass', toVector(p), 1, { speed: [1.6, 2.4], size: [0.012, 0.016], life: [0.5, 0.7], gravity: 14, dir: toVector(right).add(new Vector3(0, 0.8, 0)), spread: 0.15 })
  }

  /** A short coloured burst of light (the one shared light, like the muzzle flash). */
  flashLight(p, rgb, peak, life, range) {
    const light = this.light
    light.position.copyFrom(toVector(p))
    light.diffuse.set(...rgb)
    light.range = range
    this.lightPeak = peak
    this.lightLife = life
    light.intensity = peak
    this.lightT = life
  }

  muzzleLight(p, strength = 1) {
    this.flashLight(p, [1, 0.85, 0.55], 2.2 * strength, 0.05, 9)
  }

  /** Slow every effect (hit-stop on a kill; 1 = normal). */
  setTimeScale(k) {
    this.timeScale = k
    for (const ps of this.#systems) ps.updateSpeed = ps.baseSpeed * k
  }

  update(dt) {
    dt *= this.timeScale
    for (const f of this.flashes) {
      if (f.t >= 1) continue
      f.t += dt / 0.05
      f.m.scaling.setAll(f.size * (1 + f.t * 0.3))
      if (f.t >= 1) f.m.setEnabled(false)
    }
    const { ball, wave } = this
    if (ball.t < 1) {
      ball.t = Math.min(1, ball.t + dt / 0.28)
      const d = 0.4 + (1 - (1 - ball.t) ** 2) * (ball.r * 2 - 0.4)
      ball.mesh.scaling.setAll(d)
      ball.mat.alpha = 0.3 * (1 - ball.t) ** 2
      ball.mat.emissiveColor.set(1, 0.42 + 0.3 * (1 - ball.t), 0.12 + 0.3 * (1 - ball.t)) // hot yellow to orange
      if (ball.t >= 1) ball.mesh.setEnabled(false)
    }
    if (wave.t < 1) {
      wave.t = Math.min(1, wave.t + dt / 0.35)
      const k = 1 - (1 - wave.t) ** 3 // fast out, settling at the radius
      const d = 0.6 + k * (wave.r * 2 - 0.6)
      wave.mesh.scaling.set(d, 1, d)
      wave.mat.alpha = 0.9 * (1 - wave.t)
      if (wave.t >= 1) wave.mesh.setEnabled(false)
    }
    for (const d of this.decals) {
      if (!d.m.isEnabled()) continue
      d.t += dt
      if (d.t > DECAL_LIFE) {
        d.m.material.alpha = Math.max(0, 1 - (d.t - DECAL_LIFE) / 2)
        if (d.m.material.alpha <= 0) d.m.setEnabled(false)
      }
    }
    if (this.lightT > 0) {
      this.lightT -= dt
      this.light.intensity = this.lightT <= 0 ? 0 : this.lightPeak * (this.lightT / this.lightLife)
    }
  }

  // ---- after a blast -----------------------------------------------------------------------------

  /**
   * Once the fireball has burst: a tall column of smoke that rises out of it and lingers, two smaller
   * secondary pops off to the sides, then embers still raining down. Timed in effect time (hit-stop slows them).
   */
  #aftermath(pos) {
    const up = (y) => pos.add(new Vector3(0, y, 0))
    const later = (ms, f) => setTimeout(f, ms / Math.max(0.05, this.timeScale))
    later(350, () => this.#puffs('smoke', up(1.3), 10, { life: [3.6, 5.2], size: [2.2, 3.8], speed: [0.9, 1.8], spread: 0.45, dir: new Vector3(0, 1, 0), gravity: 0.6, tint: 0.68, pool: 'blast-column' }))
    later(900, () => this.#puffs('smoke', up(0.6), 6, { life: [3, 4.5], size: [1.6, 2.8], speed: [0.2, 0.6], spread: 0.9, gravity: 0.35, tint: 0.75, pool: 'blast-linger' }))
    for (const [ms, k] of [[160, 0], [300, 1]]) {
      later(ms, () => {
        const a = Math.random() * Math.PI * 2 + k * Math.PI
        const q = pos.add(new Vector3(Math.cos(a) * 0.9, 0.2 + Math.random() * 0.5, Math.sin(a) * 0.9))
        this.#puffs('explosion', q, 3, { life: [0.2, 0.35], size: [0.9, 1.6], speed: [0.4, 1.2], spread: 0.8, additive: true, pool: 'blast-pop' })
        this.#burst('ember', q, 12, { speed: [3, 7], size: [0.04, 0.07], life: [0.6, 1.2], gravity: 9, dir: new Vector3(0, 1, 0), spread: 1, streak: true, pool: 'blast-ember2' })
      })
    }
    later(550, () => this.#burst('ember', up(2.2), 20, { speed: [0.5, 2], size: [0.03, 0.06], life: [1.2, 2.2], gravity: 3, spread: 1, pool: 'blast-fall' }))
  }

  // ---- particle systems --------------------------------------------------------------------------

  #sheet(name) {
    if (!this.#sheets[name]) {
      const t = new Texture(SHEET(name), this.scene, false, false) // not flipped: frame 0 is the top-left cell
      t.hasAlpha = true
      this.#sheets[name] = t
    }
    return this.#sheets[name]
  }

  /**
   * A particle system from a kind's pool: made until the pool is full, then reused in turn. make sets this
   * call's settings on it every time, so a reused system plays as asked, not as whatever made it first.
   */
  #system(kind, make, { texture = this.glowTex, size = 120 } = {}) {
    const pool = (this.#pools[kind] ??= { list: [], i: 0 })
    let ps
    if (pool.list.length >= POOL) {
      pool.i = (pool.i + 1) % pool.list.length
      ps = pool.list[pool.i]
    } else {
      ps = new ParticleSystem(`fx-${kind}-${pool.list.length}`, size, this.scene)
      ps.particleTexture = texture
      ps.emitter = new Vector3()
      ps.emitRate = 0
      ps.blendMode = ParticleSystem.BLENDMODE_ADD
      ps.minEmitBox = ps.maxEmitBox = Vector3.Zero()
      ps.start()
      pool.list.push(ps)
      this.#systems.push(ps)
    }
    make(ps)
    ps.baseSpeed = ps.updateSpeed
    ps.updateSpeed = ps.baseSpeed * this.timeScale
    return ps
  }

  /** A burst of glowing dots (or, with streak, sparks stretched along the way they fly). */
  #burst(kind, pos, count, { speed = [2, 6], size = [0.03, 0.08], life = [0.12, 0.3], gravity = 0, dir = null, spread = 1, colors = COLORS[kind] ?? COLORS.wall, streak = false, pool = null } = {}) {
    const ps = this.#system(pool ?? kind, (p) => {
      p.minSize = size[0]
      p.maxSize = size[1]
      p.minLifeTime = life[0]
      p.maxLifeTime = life[1]
      p.minEmitPower = speed[0]
      p.maxEmitPower = speed[1]
      p.gravity = new Vector3(0, -gravity, 0)
      p.color1 = colors[0]
      p.color2 = colors[1]
      p.colorDead = new Color4(colors[1].r, colors[1].g, colors[1].b, 0)
      p.updateSpeed = 1 / 60
      if (streak) {
        p.billboardMode = ParticleSystem.BILLBOARDMODE_STRETCHED
        p.minScaleX = 0.25
        p.maxScaleX = 0.4
        p.minScaleY = 2.5
        p.maxScaleY = 4
      }
    }, { texture: streak ? this.#sheet('spark') : this.glowTex })
    ps.emitter.copyFrom(pos)
    const d = dir ?? new Vector3(0, 1, 0)
    ps.direction1 = new Vector3(d.x - spread, d.y - spread, d.z - spread)
    ps.direction2 = new Vector3(d.x + spread, d.y + spread, d.z + spread)
    ps.manualEmitCount = count
    return ps
  }

  /**
   * An animated flipbook puff (smoke, fireball): each particle plays the sheet once over its life.
   * pool: a pool of its own, so a busy kind (smoke) doesn't cut another effect's puffs short.
   */
  #puffs(kind, pos, count, { life = [0.6, 1], size = [0.4, 0.8], speed = [0.2, 0.6], spread = 0.6, dir = null, additive = false, gravity = 0, rot = true, tint = 1, pool = null } = {}) {
    const ps = this.#system(pool ?? kind, (p) => {
      p.isAnimationSheetEnabled = true
      p.spriteCellWidth = 128
      p.spriteCellHeight = 128
      p.startSpriteCellID = 0
      p.endSpriteCellID = CELLS * CELLS - 1
      p.spriteCellLoop = false
      p.spriteRandomStartCell = false
      p.blendMode = additive ? ParticleSystem.BLENDMODE_ADD : ParticleSystem.BLENDMODE_STANDARD
      p.minLifeTime = life[0]
      p.maxLifeTime = life[1]
      p.minSize = size[0]
      p.maxSize = size[1]
      p.minEmitPower = speed[0]
      p.maxEmitPower = speed[1]
      p.gravity = new Vector3(0, gravity, 0)
      p.color1 = p.color2 = new Color4(tint, tint, tint * 1.04, 1)
      p.colorDead = new Color4(tint, tint, tint, 0)
      if (rot) {
        p.minInitialRotation = 0
        p.maxInitialRotation = Math.PI * 2
        p.minAngularSpeed = -0.6
        p.maxAngularSpeed = 0.6
      }
      p.updateSpeed = 1 / 60
      p.spriteCellChangeSpeed = 0 // 0: the frames follow each particle's age, over its whole life
    }, { texture: this.#sheet(kind), size: 40 })
    ps.emitter.copyFrom(pos)
    const d = dir ?? new Vector3(0, 1, 0)
    ps.direction1 = new Vector3(d.x - spread, d.y - spread * 0.3, d.z - spread)
    ps.direction2 = new Vector3(d.x + spread, d.y + spread, d.z + spread)
    ps.manualEmitCount = count
  }

  // ---- pooled meshes, built once -----------------------------------------------------------------

  /** Muzzle flashes: billboards showing one random frame of the muzzle sheet. */
  #buildFlashes() {
    const flashes = []
    for (let i = 0; i < FLASHES; i++) {
      const m = CreatePlane('fx-flash', { size: 1 }, this.scene)
      const mat = new StandardMaterial(`fx-flash-${i}`, this.scene)
      const tex = this.#sheet('muzzle').clone()
      tex.uScale = tex.vScale = 1 / CELLS
      mat.diffuseTexture = tex
      mat.opacityTexture = tex
      mat.emissiveColor = new Color3(1, 0.9, 0.7)
      mat.disableLighting = true
      mat.alphaMode = 1 // additive
      mat.backFaceCulling = false
      m.material = mat
      m.billboardMode = Mesh.BILLBOARDMODE_ALL
      m.isPickable = false
      m.setEnabled(false)
      flashes.push({ m, tex, t: 1, size: 0 })
    }
    return flashes
  }

  /** The grenade shockwave: a flat ring along the ground out to the blast radius. */
  #buildWave() {
    const mat = new StandardMaterial('fx-wave', this.scene)
    mat.disableLighting = true
    mat.emissiveColor = new Color3(1, 0.62, 0.3)
    mat.alpha = 0
    const mesh = CreateTorus('fx-wave', { diameter: 1, thickness: 0.06, tessellation: 48 }, this.scene)
    mesh.material = mat
    mesh.isPickable = false
    mesh.setEnabled(false)
    return { mesh, mat, t: 1, r: TUNING.grenade.radius }
  }

  /** The grenade fireball shell: a hot ball that swells to about half the blast radius and burns out. */
  #buildBall() {
    const mat = new StandardMaterial('fx-ball', this.scene)
    mat.disableLighting = true
    mat.emissiveColor = new Color3(1, 0.55, 0.2)
    mat.alpha = 0
    mat.backFaceCulling = false
    mat.alphaMode = 1 // additive
    const mesh = CreateSphere('fx-ball', { diameter: 1, segments: 12 }, this.scene)
    mesh.material = mat
    mesh.isPickable = false
    mesh.setEnabled(false)
    return { mesh, mat, t: 1, r: 2.5 }
  }

  /** Bullet holes and scorch marks. */
  #buildDecals() {
    const decals = []
    for (let i = 0; i < DECALS; i++) {
      const m = CreatePlane('fx-decal', { size: 1 }, this.scene)
      const mat = new StandardMaterial(`fx-decal-${i}`, this.scene)
      const tex = this.#sheet('scorch').clone()
      tex.uScale = tex.vScale = 1 / CELLS
      mat.diffuseTexture = tex
      mat.useAlphaFromDiffuseTexture = true
      mat.disableLighting = true
      mat.emissiveColor = new Color3(1, 1, 1)
      mat.zOffset = -3
      mat.backFaceCulling = false
      m.material = mat
      m.isPickable = false
      m.setEnabled(false)
      decals.push({ m, tex, t: 0 })
    }
    return decals
  }
}
