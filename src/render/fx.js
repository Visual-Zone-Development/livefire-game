// Combat effects: muzzle flashes, sparks, shield shards, dust, explosions, casings, the
// muzzle light and bullet-hole decals. Meshes and particle systems are pooled. The flipbook sheets
// come from tools/make-blast.sh (8 × 4) and tools/make_vfx.py (4 × 4); the soft glow is drawn in code.
//
//   const fx = new Effects(scene)
//   fx.flash(pos, size, { group, parent }) a muzzle flash (group 1 = your own, over the gun; with a
//                                         parent node it rides that node, e.g. your gun's muzzle)
//   fx.impact(pos, 'shield' | 'health' | 'head' | 'wall', normal?, incoming?, surface?)
//   fx.shieldPop(pos)                     a shield breaking: flash, light, shards and arcs (no ring: issue #5)
//   fx.explosion(pos, radius)             fireball and flame tongues, a dust cloud that billows up and hangs, a dust ring
//                                         rolling out along the floor, debris, light, scorch
//   fx.nadeTrail(from, to, count)         a live grenade's glowing streak along where it went this frame
//   fx.trail(pos, dir, n)                 a few puffs of a rocket's smoke trail, drifting back along -dir
//   fx.decal(pos, normal, size?)          a bullet hole / scorch on a surface (fades after a while)
//   fx.clearDecals()                      e.g. on a new round or map
//   fx.casing(pos, right, code, aim, motion)         brass flying out to the right
//   fx.muzzleLight(pos, strength)
//   fx.setTimeScale(k)                   slow every effect (hit-stop on a kill; 1 = normal)
//   fx.update(dt)
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem'
import '@babylonjs/core/Particles/particleSystemComponent' // the scene animates particle systems only with this
import { Texture } from '@babylonjs/core/Materials/Textures/texture'
import { PointLight } from '@babylonjs/core/Lights/pointLight'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { CreateLathe } from '@babylonjs/core/Meshes/Builders/latheBuilder'
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder'
import { Vector3, Quaternion } from '@babylonjs/core/Maths/math.vector'
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color'
import { TUNING, FEEL } from '../core/tuning.js'
import { impactMaterial, animatePuff, BurstTimeline, muzzleProfiles, discharge, shieldDirection, sparkDirection } from './combat-feel.js'
import { radialTexture } from './textures.js'

const SHEET = (n) => new URL(`../../assets/textures/vfx_${n}.webp`, import.meta.url).href
const CELLS = 4 // frames per row in every sheet
const DECALS = 64
const DECAL_LIFE = 14 // seconds before a bullet hole fades out
const POOL = 6 // particle systems per kind, reused in turn
const CASES = 10 // covers 0.56 seconds of sustained SMG fire
const CASE_PROFILE = [
  [0, -0.5], [0.52, -0.5], [0.52, -0.43], [0.42, -0.42], [0.42, -0.36],
  [0.5, -0.34], [0.47, 0.5], [0.38, 0.5], [0.38, 0.12], [0, 0.12]
].map(([r, y]) => new Vector3(r, y, 0))
const FLASHES = 6 // muzzle flash billboards, reused in turn

const COLORS = {
  shield: [new Color4(0.75, 0.95, 1, 1), new Color4(0.3, 0.75, 1, 1)],
  health: [new Color4(1, 0.85, 0.6, 1), new Color4(1, 0.45, 0.15, 1)],
  head: [new Color4(1, 1, 1, 1), new Color4(1, 0.8, 0.4, 1)],
  flesh: [new Color4(1, 0.42, 0.18, 1), new Color4(0.55, 0.08, 0.03, 1)], // a hit with no shield left: deep red-orange, heavy
  wall: [new Color4(1, 0.95, 0.75, 1), new Color4(1, 0.7, 0.3, 1)],
  dust: [new Color4(0.78, 0.8, 0.84, 0.7), new Color4(0.62, 0.65, 0.7, 0.5)],
  flame: [new Color4(1, 0.93, 0.62, 1), new Color4(1, 0.5, 0.12, 1)], // a blast's tongues of flame: yellow-white to orange
  nade: [new Color4(1, 0.9, 0.55, 1), new Color4(1, 0.55, 0.15, 1)], // a live grenade's streak
  ember: [new Color4(1, 0.75, 0.35, 1), new Color4(1, 0.35, 0.08, 1)],
  flash: [new Color4(1, 0.97, 0.88, 1), new Color4(1, 0.85, 0.6, 1)]
}

// How a blast differs by what went off: a rocket's is bigger and hotter than a frag's, with more thrown out
// and a wider scorch (sizes and counts are multiples of the frag's; light is its peak).
const BLAST = {
  frag: { size: 1, count: 1, light: 22, scorch: 3.6, core: false },
  rocket: { size: 1.3, count: 1.5, light: 32, scorch: 4.6, core: true }
}
// A blast's dust: warm grey-brown, so it reads on grey floors and white walls alike (rgb, × the sheet's own shading).
const BLAST_DUST = [0.68, 0.62, 0.54]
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
  #active = new Set()
  #sheets = {}
  #timeline = new BurstTimeline()
  #cases = []
  #caseIndex = 0
  #flashI = 0
  #decalI = 0

  constructor(scene, detail, compact = () => false) {
    this.compact = compact
    this.detail = detail
    this.scene = scene
    this.timeScale = 1
    // One soft round glow, drawn once.
    this.glowTex = radialTexture(scene, 'fx-dot', 64, [[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,0.8)'], [1, 'rgba(255,255,255,0)']])
    this.flashes = this.#buildFlashes()
    this.decals = this.#buildDecals()
    // Start texture loading before a phone's first grenade.
    if (compact()) for (const name of ['explosion', 'dust', 'spark', 'smoke']) this.#sheet(name)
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
  flash(p, size = 0.22, { group = 0, parent = null, code } = {}) {
    const f = this.flashes[this.#flashI]
    this.#flashI = (this.#flashI + 1) % this.flashes.length
    f.m.parent = parent
    if (parent) f.m.position.set(0, 0, size * 0.6)
    else f.m.position.copyFrom(toVector(p))
    f.m.renderingGroupId = group
    f.size = size * (2.2 + Math.random() * 0.8)
    const profile = muzzleProfiles[code] ?? muzzleProfiles.sidearm
    f.life = profile.life
    f.width = profile.width
    f.rgb = profile.rgb
    f.m.material.emissiveColor.set(...profile.rgb)
    f.m.material.alpha = 1
    f.m.scaling.set(f.size * f.width, f.size, 1)
    f.m.rotation.z = Math.random() * Math.PI * 2
    randomCell(f.tex)
    f.m.setEnabled(true)
    f.t = 0
    const gas = discharge[code]
    if (gas && group === 1 && parent?.isEnabled()) {
      // Detach smoke in world space so it trails the barrel during recoil.
      this.#puffs('smoke', toVector(p), 1, {
        pool: 'barrel', size: [gas.smoke * 0.7, gas.smoke], life: [0.24, 0.42],
        speed: [0.18, 0.31], spread: 0.45, gravity: 0.26, tint: 0.53, opacity: gas.opacity
      })
    }
  }

  /**
   * A shot landing: on a shield, on health, on a head, on a body with no shield left ('flesh': heavy
   * dark-red sparks and a dark puff, nothing blue, so you can tell at a glance their shield is down),
   * or on a wall (with dust and a bullet hole).
   */
  impact(p, kind, normal = null, incoming = null, surface = null) {
    const pos = toVector(p)
    const n = normal ? toVector(normal) : null
    // Bias debris out of the struck surface, with a little lift. Compact
    // mode keeps one primary spray and skips secondary embers.
    const sprayOut = incoming && kind !== 'wall'
      ? new Vector3(-incoming[0] * 0.65, 0.36 - incoming[1] * 0.65, -incoming[2] * 0.65) : null
    if (kind === 'shield') {
      const dir = n ? n.scale(0.8) : sprayOut
      if (n) dir.y += 0.24
      this.#burst('shield', pos, 12, { speed: [2.4, 5.6], size: [0.028, 0.057], life: [0.085, 0.17], dir, spread: 0.55, gravity: 4, streak: true })
    } else if (kind === 'flesh') {
      this.#burst('flesh', pos, 13, { dir: sprayOut, speed: [2.5, 6.5], size: [0.045, 0.08], life: [0.12, 0.28], gravity: 14, spread: 0.9, streak: true })
      if (!this.compact()) this.#puffs('smoke', pos, 2, { life: [0.35, 0.6], size: [0.25, 0.4], speed: [0.4, 0.9], spread: 0.5, tint: 0.22, pool: 'flesh-puff' })
    }
    else if (kind === 'health') this.#burst('health', pos, 12, { speed: [3, 7], size: [0.04, 0.07], life: [0.1, 0.22], gravity: 9, spread: 0.8, streak: true })
    else if (kind === 'head') this.#burst('head', pos, 18, { dir: sprayOut, speed: [3, 8], size: [0.05, 0.08], life: [0.12, 0.26], gravity: 6, spread: 1, streak: true })
    else if (impactMaterial(surface) === 'masonry') {
      this.#burst('dust', pos, 8, { speed: [1.4, 3.5], size: [0.03, 0.072], life: [0.2, 0.38], gravity: 14, dir: n, spread: 0.6, pool: 'wall-chip' })
      this.#puffs('dust', pos, 2, { life: [0.23, 0.47], size: [0.19, 0.38], speed: [0.42, 1.15], dir: n, spread: 0.34, gravity: -0.45, tint: 0.71, pool: 'masonry-dust' })
      if (n) this.decal(pos, n, 0.18 + Math.random() * 0.05)
    } else {
      const spray = n && incoming ? toVector(sparkDirection(n.asArray(), incoming)) : n
      this.#burst('wall', pos, 7, { speed: [2.5, 6], size: [0.032, 0.062], life: [0.065, 0.17], gravity: 12, dir: spray, spread: 0.44, streak: true })
      if (!this.compact()) this.#burst('ember', pos, 3, { speed: [1, 3], size: [0.014, 0.028], life: [0.14, 0.29], gravity: 9, dir: spray, spread: 0.36, pool: 'impact-ember' })
      if (n) this.decal(pos, n, 0.11 + Math.random() * 0.035)
    }
  }

  /**
   * A shield breaking: shards and arcs flung out and a burst of light; the body itself flashes
   * (soldiers.js 'pop', then crackles). No ring and no glowing ball around it (issue #5: like Halo).
   */
  shieldPop(p, point) {
    const pos = toVector(p)
    // Far away the shards are drawn bigger, so a pop across the map still reads as one.
    const cam = this.scene.activeCamera?.globalPosition
    const far = cam ? Math.min(2.5, Math.max(1, Vector3.Distance(cam, pos) / POP_SIZE_FROM)) : 1
    // Split the discharge across the torso, with slower fragments cascading down.
    if (!this.compact()) this.#burst('shard', pos.add(new Vector3(0, 0.38, 0)), 38, { speed: [1.6, 4.8], size: [0.035 * far, 0.085 * far], life: [0.28, 0.54], gravity: 8, dir: new Vector3(0, -0.42, 0), spread: 0.94, colors: [new Color4(0.85, 1, 1, 1), new Color4(0.18, 0.66, 1, 1)], pool: 'pop-fall' })
    const shards = this.#burst('shard', pos, 34, { speed: [2, 6], size: [0.04, 0.11], life: [0.3, 0.65], gravity: 6, dir: new Vector3(0, 0.2, 0), spread: 1, colors: [new Color4(0.9, 1, 1, 1), new Color4(0.35, 0.8, 1, 1)], pool: 'pop-shard' })
    shards.minSize = 0.04 * far
    shards.maxSize = 0.11 * far
    const arc = shieldDirection(point, p)
    this.#burst('shard', point ? toVector(point) : pos, 22, { speed: [4, 9], size: [0.03, 0.05], life: [0.18, 0.32], gravity: 2, dir: arc ? toVector(arc) : null, spread: 0.78, streak: true, colors: [new Color4(1, 1, 1, 1), new Color4(0.5, 0.9, 1, 1)], pool: 'pop-arc' })
    if (!this.compact()) this.#timeline.after(0.085, () => {
      for (const side of [-1, 1]) {
        const shoulder = pos.add(new Vector3(0, side * 0.34, 0))
        this.#burst('shield', shoulder, 14, { speed: [2, 5], size: [0.025 * far, 0.057 * far], life: [0.15, 0.34], dir: new Vector3(0, side * 0.35, 0), gravity: 4, spread: 0.95, streak: true, pool: 'pop-split' })
      }
    })
    this.flashLight(pos, [0.3, 0.72, 1], 8, 0.19, 8)
  }

  /**
   * A blast: a fireball with tongues of flame shooting out of it, thick dust that billows up and hangs, more
   * rolling out along the floor about as far as it reaches, debris, light and a scorch. kind 'rocket'
   * goes off bigger and hotter than a frag (BLAST), with a white-hot core and dirt thrown up.
   */
  explosion(p, radius = TUNING.grenade.radius, kind = 'frag') {
    const B = BLAST[kind] ?? BLAST.frag
    const z = B.size
    this.detail?.burst(toVector(p), z)
    const n = (c) => Math.round(c * B.count)
    const pos = toVector(p)
    const up = (y) => pos.add(new Vector3(0, y * z, 0))
    const sized = (a) => [a[0] * z, a[1] * z]
    // A short ignition, then separate tongues of fire at different ages. Keep
    // their dark edges by alpha blending the rolling fire instead of adding it.
    this.#puffs('explosion', up(0.12), 4, { life: [0.56, 0.79], size: sized([2.8, 3.7]), speed: sized([0.85, 1.8]), spread: 0.85, pool: 'blast-fire' })
    this.#puffs('explosion', up(0.22), 1, { life: [0.1, 0.14], size: sized([1.6, 2]), speed: [0, 0.3], additive: true, pool: 'blast-hot' })
    this.#timeline.after(0.16, () => this.#puffs('smoke', up(0.7), n(6), { life: [1.3, 2.1], size: sized([1.2, 2.4]), speed: sized([0.5, 1.3]), spread: 0.9, gravity: 0.5, tint: 0.42, pool: 'blast-smoke' }))
    // Spokes of hot fragments cut through the fireball. Vary the azimuth per blast.
    const angle = Math.random() * Math.PI * 2
    const spokes = this.compact() ? 0 : 4
    for (let i = 0; i < spokes; i++) {
      const a = angle + i * Math.PI * 2 / spokes
      const dir = new Vector3(Math.cos(a), 0.38 + Math.random() * 0.65, Math.sin(a))
      const origin = pos.add(dir.scale(z * (0.24 + 0.08 * i)))
      this.#timeline.after(0.045 + i * 0.032, () => {
        this.#puffs('explosion', origin, 2, { life: [0.43, 0.71], size: sized([1.8, 2.6]), speed: sized([0.52, 1.12]), dir, spread: 0.34, gravity: 1.5, tint: 1, pool: 'blast-lobe' })
      })
      this.#burst('ember', pos, n(8), { speed: sized([6, 12]), size: [0.09, 0.17], life: [0.24, 0.52], gravity: 17, dir, spread: 0.14, streak: true, pool: 'blast-jet' })
    }
    this.#burst('wall', pos, n(32), { speed: sized([8, 18]), size: [0.05, 0.11], life: [0.25, 0.6], gravity: 14, spread: 1, streak: true, pool: 'blast-debris' })
    this.#burst('dust', pos, n(24), { speed: sized([3, 7]), size: [0.08, 0.16], life: [0.5, 0.9], gravity: 6, spread: 1, pool: 'blast-dust' })
    // a white-hot flash the instant it goes off
    this.#burst('flash', up(0.3), 1, { speed: [0, 0.2], size: sized([2, 2.8]), life: [0.04, 0.065], spread: 0.1, pool: 'blast-flash' })
    if (B.core) {
      // a rocket's: a white core that hangs a beat longer, and dark dirt and chunks thrown up out of it
      this.#puffs('explosion', up(0.3), 2, { life: [0.13, 0.18], size: sized([1.4, 2]), speed: [0, 0.4], spread: 0.4, additive: true, pool: 'blast-core' })
      this.#burst('flesh', pos, 30, { speed: [6, 13], size: [0.06, 0.12], life: [0.5, 0.9], gravity: 16, dir: new Vector3(0, 1.4, 0), spread: 0.8, colors: [new Color4(0.24, 0.2, 0.17, 1), new Color4(0.1, 0.09, 0.08, 1)], pool: 'blast-dirt' })
    }
    // glowing embers thrown up that arc down and fade
    this.#burst('ember', up(0.2), n(30), { speed: sized([4, 10]), size: [0.04, 0.08], life: [0.8, 1.6], gravity: 9, dir: new Vector3(0, 1.2, 0), spread: 1, streak: true, pool: 'blast-ember' })
    // thick dust out of the fireball a beat after it, billowing up and hanging, and rolling along the floor
    this.#aftermath(pos, { radius, sized, n })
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

  /**
   * A live grenade's streak along where it went since the last frame (from → to): count glowing dots
   * evenly spaced along that line, left in the air where they are and fading in a moment, so you can follow
   * the arc, each bounce and the skid along the floor (grenade-views.js: grenade-look.js trailDots says how many).
   */
  nadeTrail(from, to, count) {
    const a = toVector(from)
    const b = toVector(to)
    const ps = this.#burst('nade', a, count, { speed: [0, 0], size: [0.145, 0.17], life: [0.32, 0.36], spread: 0, pool: 'nade-trail' })
    // Even spacing avoids gaps on compact graphics, where half as many dots spawn.
    const total = ps.manualEmitCount
    let i = 0
    ps.startPositionFunction = (_, at) => Vector3.LerpToRef(a, b, (++i - 0.5) / total, at)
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
    this.#timeline.clear()
    for (const c of this.#cases) c.mesh.setEnabled(false)
    this.detail?.clear()
    for (const d of this.decals) d.m.setEnabled(false)
  }

  /** Reuse a bounded set of tumbling cases. A rocket has no case. */
  casing(p, right, code = 'smg', aim = null, motion = null) {
    const spec = discharge[code]
    if (!spec) return
    let c = this.#cases[this.#caseIndex]
    if (!c) {
      const mesh = CreateLathe('spent-case', { shape: CASE_PROFILE, tessellation: 12 }, this.scene)
      mesh.convertToFlatShadedMesh()
      mesh.isPickable = false
      const mat = new StandardMaterial('case-brass', this.scene)
      mat.backFaceCulling = false
      mat.specularColor.set(0.95, 0.78, 0.42)
      mesh.material = mat
      c = { mesh, velocity: Vector3.Zero() }
      this.#cases.push(c)
    }
    this.#caseIndex = (this.#caseIndex + 1) % CASES
    const { mesh, velocity } = c
    mesh.scaling.set(spec.diameter, spec.length, spec.diameter).scaleInPlace(FEEL.scale)
    mesh.material.diffuseColor.set(...(code === 'scattergun' ? [0.65, 0.11, 0.05] : [0.85, 0.55, 0.18]))
    mesh.position.copyFrom(toVector(p))
    if (aim) mesh.position.subtractInPlace(toVector(aim).scale(spec.back * FEEL.scale))
    mesh.position.addInPlace(toVector(right).scale(0.035))
    velocity.copyFrom(toVector(right)).scaleInPlace(1.2 + Math.random() * 0.65)
    velocity.y += 1.1 + Math.random() * 0.65
    // Brass leaves a moving gun. Sample the velocity once so the case
    // keeps travelling in its original direction through a strafe reversal.
    if (motion) {
      velocity.x += motion.vx
      velocity.y += motion.vy
      velocity.z += motion.vz
    }
    c.fresh = true
    mesh.rotation.set(1.4, Math.random() * Math.PI, 0)
    c.spin = 18 + Math.random() * 20
    c.age = 0
    mesh.setEnabled(true)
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
    for (const ps of this.#active) ps.updateSpeed = ps.baseSpeed * k
  }

  update(dt) {
    dt *= this.timeScale
    // A burst can be queued before Babylon has emitted its first particles.
    for (const ps of this.#active) {
      if (ps.manualEmitCount === 0 && ps.getActiveCount() === 0) {
        ps.stop()
        this.#active.delete(ps)
      }
    }
    this.#timeline.advance(dt)
    this.detail?.update(dt)
    const eye = this.scene.activeCamera
    const yaw = eye?.rotation?.y ?? 0
    const rx = Math.cos(yaw), rz = -Math.sin(yaw)
    for (const c of this.#cases) {
      const { mesh, velocity, spin } = c
      if (!mesh.isEnabled()) continue
      // The ejection point already includes this frame's player motion.
      if (c.fresh) {
        c.fresh = false
        continue
      }
      c.age += dt
      if (c.age >= 0.56) {
        mesh.setEnabled(false)
        continue
      }
      velocity.scaleAndAddToRef(dt, mesh.position)
      // Retire a case if a sudden reversal carries the sights back over it.
      if (eye && (mesh.position.x - eye.position.x) * rx + (mesh.position.z - eye.position.z) * rz < 0.075) mesh.setEnabled(false)
      mesh.position.y -= 4.905 * dt * dt
      velocity.y -= 9.81 * dt
      mesh.rotation.x += spin * dt
      mesh.rotation.z += spin * dt * 0.63
    }
    for (const f of this.flashes) {
      if (f.t >= 1) continue
      // Preserve the first visible frame even on a slow display.
      f.t += f.t === 0 ? Math.min(0.5, dt / f.life) : dt / f.life
      const heat = Math.max(0, 1 - f.t)
      f.m.material.emissiveColor.set(f.rgb[0] + heat * 0.35, f.rgb[1] * (0.6 + heat * 0.7), f.rgb[2] * (0.3 + heat))
      const span = f.size * (1 + f.t * 0.26)
      f.m.scaling.set(span * f.width, span, 1)
      f.m.material.alpha = Math.max(0, 1 - f.t ** 2)
      if (f.t >= 1) f.m.setEnabled(false)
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
   * Once the fireball has flared: thick dust out of it and along the floor, a tall column of it that rises and lingers, two smaller
   * secondary pops off to the sides, then embers still raining down. Timed in effect time (hit-stop slows them).
   */
  #aftermath(pos, { radius, sized, n }) {
    const up = (y) => pos.add(new Vector3(0, y, 0))
    const later = (ms, f) => this.#timeline.after(ms / 1000, f)
    if (this.compact()) {
      // One expanding cloud instead of overlapping rings, secondary fireballs
      // and several seconds of translucent layers in front of the camera.
      later(90, () => this.#puffs('dust', up(0.5), n(8), { life: [0.85, 1.6], size: sized([1.4, 2.8]), speed: sized([1.6, 4]), spread: 1, gravity: 0.5, color: BLAST_DUST, pool: 'blast-cloud' }))
      return
    }
    // the dust: out of the fire once it has flared (before that it hid the flames), up and out, where it hangs
    later(90, () => this.#puffs('dust', up(0.5), n(14), { life: [1.6, 2.6], size: sized([1.4, 2.8]), speed: sized([1.6, 4]), spread: 1, gravity: 0.5, color: BLAST_DUST, pool: 'blast-cloud' }))
    // and rolling out along the floor in a ring, about as far as the blast reaches
    const floor = new Vector3(pos.x, Math.max(0.1, pos.y - 0.15), pos.z)
    later(60, () => {
      const directions = 6
      for (let i = 0; i < directions; i++) {
        const a = (i / directions) * Math.PI * 2 + Math.random() * 0.5
        this.#puffs('dust', floor, 3, { life: [0.9, 1.5], size: sized([1, 1.9]), speed: [radius * 0.6, radius * 0.9], spread: 0.12, dir: new Vector3(Math.cos(a), 0.06, Math.sin(a)), color: BLAST_DUST.map((c) => c * 1.06), pool: 'blast-ring' })
      }
    })
    later(350, () => this.#puffs('dust', up(1.3), 8, { life: [3, 4.4], size: [2.2, 3.6], speed: [0.9, 1.8], spread: 0.45, dir: new Vector3(0, 1, 0), gravity: 0.5, color: BLAST_DUST.map((c) => c * 0.92), pool: 'blast-column' }))
    later(900, () => this.#puffs('dust', up(0.6), 6, { life: [2.6, 3.8], size: [1.8, 3], speed: [0.2, 0.6], spread: 0.9, gravity: 0.3, color: BLAST_DUST, pool: 'blast-linger' }))
    for (const [ms, k] of [[160, 0], [300, 1]]) {
      later(ms, () => {
        const a = Math.random() * Math.PI * 2 + k * Math.PI
        const q = pos.add(new Vector3(Math.cos(a) * 0.55, 0.3 + Math.random() * 0.45, Math.sin(a) * 0.55))
        this.#puffs('explosion', q, 2, { life: [0.27, 0.43], size: [0.9, 1.45], speed: [0.4, 1.2], spread: 0.8, tint: 0.75, additive: false, pool: 'blast-pop' })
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
    let ps = pool.list.find((p) => !this.#active.has(p))
    if (!ps && pool.list.length >= POOL) {
      pool.i = (pool.i + 1) % pool.list.length
      ps = pool.list[pool.i]
    } else if (!ps) {
      ps = new ParticleSystem(`fx-${kind}-${pool.list.length}`, size, this.scene)
      ps.particleTexture = texture
      ps.emitter = new Vector3()
      ps.emitRate = 0
      ps.blendMode = ParticleSystem.BLENDMODE_ADD
      ps.minEmitBox = ps.maxEmitBox = Vector3.Zero()
      pool.list.push(ps)
    }
    if (!this.#active.has(ps)) {
      ps.start()
      this.#active.add(ps)
    }
    make(ps)
    ps.baseSpeed = ps.updateSpeed
    ps.updateSpeed = ps.baseSpeed * this.timeScale
    return ps
  }

  /** A burst of glowing dots (or, with streak, sparks stretched along the way they fly). */
  #burst(kind, pos, count, { speed = [2, 6], size = [0.03, 0.08], life = [0.12, 0.3], gravity = 0, dir = null, spread = 1, colors = COLORS[kind] ?? COLORS.wall, streak = false, stretch = [0.25, 0.4, 2.5, 4], texture = null, pool = null } = {}) {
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
        p.minScaleX = stretch[0]
        p.maxScaleX = stretch[1]
        p.minScaleY = stretch[2]
        p.maxScaleY = stretch[3]
      }
    }, { texture: texture ?? (streak ? this.#sheet('spark') : this.glowTex) })
    ps.emitter.copyFrom(pos)
    const d = dir ?? new Vector3(0, 1, 0)
    ps.direction1 = new Vector3(d.x - spread, d.y - spread, d.z - spread)
    ps.direction2 = new Vector3(d.x + spread, d.y + spread, d.z + spread)
    ps.manualEmitCount = this.compact() ? Math.ceil(count / 2) : count
    return ps
  }

  /**
   * An animated flipbook puff (smoke, fireball): each particle plays the sheet once over its life.
   * pool: a pool of its own, so a busy kind (smoke) doesn't cut another effect's puffs short.
   */
  #puffs(kind, pos, count, { life = [0.6, 1], size = [0.4, 0.8], speed = [0.2, 0.6], spread = 0.6, dir = null, additive = false, gravity = 0, rot = true, opacity = 1, tint = 1, color = null, pool = null } = {}) {
    const ps = this.#system(pool ?? kind, (p) => {
      animatePuff(p, kind === 'dust' ? 16 : 32)
      p.blendMode = additive ? ParticleSystem.BLENDMODE_ADD : ParticleSystem.BLENDMODE_STANDARD
      p.minLifeTime = life[0]
      p.maxLifeTime = life[1]
      p.minSize = size[0]
      p.maxSize = size[1]
      p.minEmitPower = speed[0]
      p.maxEmitPower = speed[1]
      p.gravity = new Vector3(0, gravity, 0)
      const [r, g, b] = color ?? (kind === 'explosion' ? [tint, tint * 0.96, tint * 0.92] : [tint, tint, tint * 1.04]) // color: a tint of its own (a blast's brown dust), in place of grey
      p.color1 = p.color2 = new Color4(r, g, b, opacity)
      p.colorDead = new Color4(r, g, b, 0)
      if (rot) {
        p.minInitialRotation = 0
        p.maxInitialRotation = Math.PI * 2
        p.minAngularSpeed = -0.6
        p.maxAngularSpeed = 0.6
      }
      p.updateSpeed = 1 / 60

    }, { texture: this.#sheet(kind), size: 40 })
    ps.emitter.copyFrom(pos)
    const d = dir ?? new Vector3(0, 1, 0)
    ps.direction1 = new Vector3(d.x - spread, d.y - spread * 0.3, d.z - spread)
    ps.direction2 = new Vector3(d.x + spread, d.y + spread, d.z + spread)
    ps.manualEmitCount = this.compact() ? Math.ceil(count / 2) : count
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
      mat.emissiveColor = new Color3(1, 1, 1) // shows the sheet as it is (no lighting)...
      mat.metadata = { halo: 0 } // ...but stays black in the glow pass, or a scorch glows white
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
