// Other soldiers in 3D: one SoldierView each (the real model, or a block stand-in before the models
// load), kept in step with the host's view by a SoldierRoster. A view animates its soldier from how
// they really move (locomotion.js), plays their upper-body actions (actions.js), goes limp on death
// (a Havok ragdoll, physics.js) and shows hits on their shield, Halo-style.
//
//   const roster = new SoldierRoster(world)
//   roster.sync(view.p, myId)     each frame, before drawing
//   roster.update(dt)             each drawn frame: animation, hit flashes, shield shells
//   roster.flash(id, kind)        a hit: 'shield' | 'pop' | 'health' | 'head'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import { TUNING } from '../core/tuning.js'
import { clamp, clamp01, wrapAngle } from '../core/math.js'
import { triggers } from './actions.js'
import { JumpPose, Legs, GAIT, turnToward, bodyLean, followPitch, followVelocity } from './locomotion.js'
import { spring } from './spring.js'
import { idleVariety } from './idle.js'
import { plantsFeet } from './quality.js'
import { LOD_DISTANCE } from './soldier-rig.js'
import { stillUp } from './ragdoll-plan.js'
import { PALETTE } from './palette.js'
import { buildBlockGun, buildBlockSoldier, buildShieldShell, BLOCK_GUN_AT } from './block-art.js'
import { shieldImpact, breakProgress, ImpactLean, ShieldWave } from './combat-feel.js'
import { ShieldShell } from './shield-shell.js'
import STRIDES from '../../assets/models/strides.json'

const SHELL_POP = 0.4 // seconds the block stand-in's shell takes to burst outward and fade when a shield breaks
const WEAK = 0.3 // below this share of a full shield, it flickers on the body until it recharges
// Keep the team visible through a burst. The white flash is reserved for a break.
const SHIELD_GLOW = { red: new Color3(1, 0.32, 0.46), blue: new Color3(0.26, 0.72, 1) }
const ARC = new Color3(0.92, 1, 1)
const OUTLINE_REF = 12 // metres: past this the flash's outline widens with distance, so it stays a few pixels wide
const STILL_STANDING_AFTER = 1.2 // seconds after a death before the safety net looks
const TURN_RATE = 9 // radians a second the legs turn to the aim in a slide or a jump (they never snap)
const RAGDOLL_PUSH = { power: 2, lift: 1.2, carry: 0.8, spin: 1 } // a death with no recent hit: a push back; how much of their speed it keeps; how fast (rad/s) it starts to turn

// Hit flashes on the whole soldier (their real model), drawn over the skinned mesh so they follow the
// pose. On a GPU a shield hit lights the shield shell (shield-shell.js) and its glow instead; these
// overlays are the light tier's shield look, and every tier's health hit.
// Each kind: overlay colour, overlay strength, how long it fades, and the outline (the shield lit up
// around the body's own shape; null for none) with its width in metres.
const FLASH = {
  shield: [null, 0.62, 0.28, null, 0.02],
  pop: [ARC, 0.56, TUNING.hitFeel.shell.popTime, new Color3(1, 1, 1), 0.032],
  // Leave team paint visible through a full burst once the shell is gone.
  health: [new Color3(1, 0.5, 0.22), 0.21, 0.12, null, 0],
  head: [new Color3(1, 0.88, 0.7), 0.41, 0.14, null, 0]
}

/** One other soldier as drawn. */
export class SoldierView {
  constructor(world, team) {
    const { scene, materials, look } = world
    this.world = world
    this.team = team
    this.shieldColour = SHIELD_GLOW[team] ?? SHIELD_GLOW.blue
    this.model = world.models?.soldier(team) ?? null // null: the block stand-in
    if (this.model) {
      this.model.play('idle')
      this.root = this.model.root
      this.gun = null
      this.gunCode = ''
      look.blob(this.root)
    } else {
      this.root = buildBlockSoldier(scene, materials, team)
      this.gun = this.#blockGun('smg')
      this.gunCode = 'smg'
    }
    this.shell = this.model ? null : buildShieldShell(scene, materials, this.root) // the block stand-in's shell
    this.shellT = 0 // seconds the shell shows
    this.broke = false
    // what the host says about them
    this.sh = TUNING.vitals.shield
    this.al = true
    // movement, for the gait
    this.last = null // { x, y, z, t } last time we saw them
    this.vel = [0, 0, 0]
    this.legYaw = undefined
    this.jump = new JumpPose()
    this.legs = new Legs() // planted, stepping round or moving (locomotion.js)
    this.idle = idleVariety() // this soldier's own pace and start point in the idle (idle.js)
    this.lean = { forward: [0, 0], side: [0, 0], vel: [0, 0] } // the chest's lean (value, speed) and last frame's velocity
    this.placed = false
    this.prevRow = null // their row last frame, for their actions
    // death
    this.knock = null // { dir, power, lift, spin, t } their last hit, for the ragdoll's push
    this.dead = false
    this.deadT = 0
    this.fellBack = false
    this.rag = null
    // the shield's look
    this.flashing = null // { colour, alpha, life, t, edge, breaking }: an overlay flash (health hits; the light tier's shield)
    this.flickT = 0
    this.shimmer = false
    this.shieldShell = null // the model's shell of light (shield-shell.js), made on the first shield hit off the light tier
    this.wave = new ShieldWave()
    this.impact = new ImpactLean()
    this.shellK = 0 // how lit the shell is from hits, 0..1, fading
    this.popT = 0 // seconds left of the shell bursting as the shield breaks
    this.glowing = false // the body is in the glow pass's shield colour (look.js reads mesh.metadata.shieldGlow)
  }

  dispose() {
    // a ragdoll goes first: its physics step would otherwise reach for the disposed bones every frame
    this.rag?.dispose()
    this.shieldShell?.dispose()
    if (this.model) this.model.dispose()
    else this.root.dispose()
  }

  /** Their row from the host (wire.js) this frame. */
  sync(p) {
    this.wave.sync(this.sh, p.sh, this.al && p.al)
    if (this.model && this.wave.mode === 2) {
      this.wave.stress = 0
      this.#shellReady()
    }
    this.sh = p.sh
    this.al = p.al
    if (this.model) {
      this.model.setLodDistance(this.world.compactCombat ? 10 : LOD_DISTANCE)
      this.#animate(p)
    } else this.#poseBlock(p)
  }

  /** Each drawn frame: the clips, a hit flash fading, the shield's look and its shell. */
  update(dt) {
    if (this.model && !this.dead) {
      this.impact.step(dt)
      const { forward, side } = this.lean
      this.model.setLean?.(forward[0] - this.impact.back, side[0] + this.impact.side, this.impact.helmet, this.impact.turn)
    }
    this.model?.update(dt)
    if (this.model) {
      this.#fadeFlash(dt)
      this.#shieldLook(dt)
    } else this.#shellLook(dt)
  }

  /**
   * A hit on them: 'shield', 'pop' (it broke), 'health' or 'head'. As in Halo, a shield hit lights the
   * shield all over them, faint-ish on a full shield and blazing near empty; a break bursts it white;
   * once it's down, hits show on the body itself (warm, with a flinch) and no shield at all.
   */
  flash(kind, point, remaining, dir) {
    if (!this.model) return this.#shellHit(kind === 'pop' ? 'break' : kind === 'shield' ? 'hit' : 'none')
    const S = TUNING.hitFeel.shell
    if (!this.dead) this.impact.hit(kind, point, this.root.position, this.root.rotation.y, dir)
    const shield = kind === 'shield'
    const left = clamp01((remaining ?? this.sh ?? TUNING.vitals.shield) / TUNING.vitals.shield)
    this.wave.hit(shield ? point : null, this.root.position, this.root.rotation.y)
    if (kind === 'pop') this.wave.breakAt(point, this.root.position, this.root.rotation.y)
    if (shield) this.wave.stress = 1 - left
    if ((kind === 'shield' || kind === 'pop') && this.#shellReady()) {
      if (kind === 'pop') {
        this.popT = S.popTime
        this.shellK = 0
      } else this.shellK = Math.max(this.shellK, shieldImpact(left, this.#cameraDistance(), S.hitMin))
      return
    }
    if (kind === 'health' || kind === 'head') {
      this.shellK = 0 // nothing left to light: the hit is on them
      this.popT = Math.min(this.popT, TUNING.hitFeel.shell.popTime * 0.5)
    }
    let [colour, alpha, life, edge, width] = FLASH[kind] ?? FLASH.shield
    colour ??= this.shieldColour
    // The light tier's shield: an overlay that flares harder the weaker the shield gets.
    if (shield) {
      edge = colour
      alpha = 0.65 * shieldImpact(left, this.#cameraDistance(), S.hitMin + 0.06)
      width *= 0.8 + 1.4 * (1 - left)
      life *= 1 + 0.5 * (1 - left)
    }
    if (edge) width *= Math.max(1, this.#cameraDistance() / OUTLINE_REF) // a few pixels wide at any range
    this.flashing = { colour, alpha, life, t: 0, edge: !!edge, breaking: kind === 'pop' }
    for (const m of this.model.meshes) {
      m.renderOverlay = true
      m.overlayColor = colour
      m.overlayAlpha = alpha
      m.renderOutline = !!edge
      if (edge) {
        m.outlineColor = edge
        m.outlineWidth = width
      }
    }
    // A hit on health makes them flinch (their upper body, over whatever the legs are doing).
    if (kind === 'health' || kind === 'head') this.model.action('flinch')
  }

  /** The shell is drawn off the light tier only (it's a second skinned draw); made the first time it's wanted. */
  #shellReady() {
    if (this.world.look?.tier === 'light' || this.dead) return false
    if (!this.shieldShell) {
      try {
        this.shieldShell = new ShieldShell(this.model, this.world.look?.glow)
      } catch {
        return false // no shell: the overlay flash stands in
      }
    }
    return true
  }

  /** Where their hips are right now (so a ragdoll's too). */
  body() {
    const hips = this.#hips()
    if (!hips) return [this.root.position.x, this.root.position.y + 0.9, this.root.position.z]
    const a = hips.absolutePosition
    return [a.x, a.y, a.z]
  }
  chest() {
    return [this.root.position.x, this.root.position.y + 1.2, this.root.position.z]
  }

  #hips() {
    return this.#bone('Hips')
  }
  /** A bone's node, up to date in the world (so a ragdoll's too), or null. */
  #bone(name) {
    const node = this.model?.skeleton?.bones.find((b) => b.name === name)?.getTransformNode()
    node?.computeWorldMatrix(true)
    return node ?? null
  }

  #blockGun(code) {
    const gun = buildBlockGun(this.world.scene, this.world.materials, code)
    gun.parent = this.root
    gun.position.set(...BLOCK_GUN_AT)
    return gun
  }

  /** The block stand-in: placed, squashed when low, laid flat when dead. */
  #poseBlock(p) {
    this.root.position.set(p.x, p.y, p.z)
    this.root.rotation.y = p.yw
    this.root.scaling.y = p.cr || p.sl ? 0.68 : 1
    if (!p.al) {
      this.root.rotation.x = -Math.PI / 2
      this.root.position.y = p.y + 0.25
    } else this.root.rotation.x = 0
    if (this.gunCode !== p.w) {
      this.gun.dispose()
      this.gun = this.#blockGun(p.w)
      this.gunCode = p.w
    }
    this.gun.rotation.x = -(p.pt ?? 0)
  }

  /** Pick a clip from how the soldier is really moving, relative to where they face. */
  #animate(p) {
    const now = performance.now() / 1000
    const fdt = this.last ? Math.min(0.1, Math.max(1e-3, now - this.last.t)) : 0
    if (this.dead && p.al) {
      // The move from the corpse to spawn is not a stride or a fall.
      this.last = null
      this.vel.fill(0)
      this.placed = false
      this.aimPitch = null
      this.jump = new JumpPose()
      this.lean = { forward: [0, 0], side: [0, 0], vel: [0, 0] }
      this.prevRow = null
    }
    this.#trackVelocity(p, now)
    // A soldier first seen already down (your own, the moment you die; a teammate you were watching):
    // stand it where it fell for one drawn frame, so its ragdoll starts there in a standing pose and
    // not at the map's origin in the model's rest pose.
    if (!this.placed) {
      this.placed = true
      this.root.position.set(p.x, p.y, p.z)
      this.root.rotation.set(0, p.yw, 0)
      this.legYaw = p.yw
      this.legs.place(p.yw)
      if (!p.al) {
        this.model.play('idle')
        this.model.update(0.05)
        return
      }
    }
    this.model.setDown(!p.al)
    this.#lifeOrDeath(p, now)
    if (this.dead) this.#stillStanding(p, fdt)
    if (this.rag) return
    this.root.position.set(p.x, p.y, p.z)
    if (this.gunCode !== p.w && p.al) {
      this.model.setGun(p.w)
      this.gunCode = p.w
    }
    this.#legsAndChest(p, fdt)
    // Upper-body actions over the legs (actions.js): reload, fire, throw, draw.
    for (const name of triggers(this.prevRow, p)) {
      this.model.action(name, p.w)
      if (name === 'fire') this.model.recoil?.(p.w)
    }
    this.prevRow = { al: p.al, fs: p.fs, rl: p.rl, tn: p.tn, ml: p.ml, w: p.w }
  }

  #trackVelocity(p, now) {
    if (this.last) {
      const dt = Math.max(1e-3, now - this.last.t)
      const v = this.vel
      v[0] = followVelocity(v[0], p.x - this.last.x, dt)
      v[1] = followVelocity(v[1], p.y - this.last.y, dt)
      v[2] = followVelocity(v[2], p.z - this.last.z, dt)
    }
    this.last = { x: p.x, y: p.y, z: p.z, t: now }
  }

  /** Death: the body goes limp (Havok), pushed by whatever killed it. Without physics, the clip. Back up next round. */
  #lifeOrDeath(p, now) {
    const physics = this.world.physics
    if (!p.al && !this.dead) {
      this.dead = true
      this.impact = new ImpactLean()
      if (physics) {
        this.model.freeze()
        const k = this.knock && now - this.knock.t < 1 ? this.knock : { dir: [-Math.sin(p.yw), 0, -Math.cos(p.yw)], power: RAGDOLL_PUSH.power }
        this.rag = physics.ragdoll(this.model, {
          vel: this.vel.map((v) => v * RAGDOLL_PUSH.carry),
          push: [k.dir[0] * k.power, (k.lift ?? RAGDOLL_PUSH.lift) + k.dir[1] * k.power, k.dir[2] * k.power],
          spin: k.spin ?? RAGDOLL_PUSH.spin
        })
        if (!this.rag) console.warn('No ragdoll for', this.team, 'soldier: the death clip plays instead')
      }
    } else if (p.al && this.dead) {
      this.dead = false
      this.deadT = 0
      this.fellBack = false
      this.rag?.dispose()
      this.rag = null
    }
  }

  /**
   * Issue #1, the safety net: from a second after dying, twice a second, a body still up (its hips at
   * standing height, or its head at a crouch's, as when it settles propped against cover; a ragdoll
   * that never fell, or anything that stood it back up) drops its ragdoll and plays the death clip. A body
   * still flying (a blast threw it) isn't up, only in the air: it is looked at again once it comes down. Once per death: the clip takes a moment to fall, so it isn't checked again.
   */
  #stillStanding(p, fdt) {
    const was = this.deadT
    this.deadT = was + fdt
    const due = Math.floor(was * 2) !== Math.floor(this.deadT * 2)
    if (this.fellBack || !(this.rag || this.deadT >= 3) || this.deadT < STILL_STANDING_AFTER || !due) return
    if (this.rag?.moving()) return // still in the air (a blast threw it high): look again once it has come down
    const hips = this.#bone('Hips'), head = this.#bone('Head')
    const at = { hips: hips ? hips.absolutePosition.y - p.y : null, head: head ? head.absolutePosition.y - p.y : null }
    if (!stillUp(at)) return
    const cm = (v) => (v === null ? null : +v.toFixed(2))
    console.warn('Dead soldier still standing', { team: this.team, ragdoll: !!this.rag, asleep: this.rag?.asleep ?? null, hips: cm(at.hips), head: cm(at.head) })
    this.fellBack = true
    this.rag?.dispose()
    this.rag = null
    this.model.play('idle') // unfreezes, so the death clip starts from a clean pose
  }

  /**
   * Legs and chest (locomotion.js): the legs face the way they move and step at the measured stride
   * speed, the chest twists back to aim, and the body turns instead of snapping.
   */
  #legsAndChest(p, fdt) {
    const [vx, vy, vz] = this.vel
    // a shot shows the real aim at once, so a tracer always leaves the gun the way it went
    const fired = Boolean(this.prevRow && p.fs !== this.prevRow.fs)
    const g = this.legs.step({ vx, vz, aimYaw: p.yw, snap: fired || !p.al, crouch: !!p.cr, sprint: !!p.sp }, fdt, STRIDES.strides, STRIDES.dirs)
    const aimYaw = g.aimYaw // the aim the body shows: it follows a flick over a moment (GAIT.aimRate)
    let { clip, rate, loop } = g
    const floor = this.jump.air || Math.abs(vy) > 1.2 ? this.world.floorAt?.(p.x, p.z, p.y + 0.06, TUNING.body.radius) : p.y
    const dip = this.jump.step(p.y - (floor ?? -Infinity), vy, fdt, p.al && !p.sl)
    this.model.setLanding?.(0.092 * dip)
    let air = true // a slide, jump or death: the legs turn with the aim and are placed afresh after
    if (!p.al) {
      // the death clip always plays at its own speed (issue #1: it took the gait's rate, which is 0
      // for a crouched soldier standing still, so without physics they died standing up)
      clip = 'death'
      loop = false
      rate = 1
    } else if (p.sl) {
      clip = 'slide'
      rate = 1
    } else if (this.jump.air) {
      // Start at takeoff and hold the extension on a long fall.
      rate = this.jump.elapsed < 0.74 ? (vy > 1 ? 0.95 : vy < -1 ? 0.84 : 0.48) : 0
      clip = 'jump'
      loop = false
    } else air = false
    if (air) {
      this.legYaw = turnToward(this.legYaw ?? aimYaw, aimYaw, TURN_RATE, fdt)
      this.legs.place(this.legYaw)
    } else this.legYaw = g.legYaw
    this.#leanInto(air ? null : vx, vz, dip, fdt, wrapAngle(this.legYaw - (this.root.rotation.y ?? this.legYaw)))
    this.root.rotation.set(0, this.legYaw, 0)
    this.model.setTwist(p.al ? clamp(wrapAngle(aimYaw - this.legYaw), -GAIT.maxTwist, GAIT.maxTwist) : 0)
    this.aimPitch = followPitch(this.aimPitch, p.pt ?? 0, fdt, fired || !p.al)
    this.model.setAim?.(this.aimPitch)
    const idle = clip === 'idle'
    this.model.play(clip, { speed: idle ? rate * this.idle.pace : rate, loop, at: idle ? this.idle.at : clip === 'jump' ? 0.25 : 0, fade: clip === GAIT.stop.clip ? GAIT.stop.fade : undefined })
    // feet on ramps and steps (foot-plant.js), while they're on the ground: up close on High only
    const grounded = p.al && clip !== 'slide' && clip !== 'jump'
    this.model.setFooting(grounded && this.#feetPlanted() ? this.world.floorAt : null, p.y)
    // standing, the feet stay planted and step round as the body turns (pivot.js): within the full model's range
    const close = grounded && this.#cameraDistance() < this.model.lodDistance
    const planted = close && !this.legs.moving && !this.legs.braking
    this.model.setPivot?.(planted)
    this.model.setCarry?.({
      ready: planted && idle && !p.cr,
      crouch: close && !!p.cr,
      moving: close && this.legs.moving,
      sprint: !air && !!p.sp && this.legs.moving && !p.cr,
      fired
    }, fdt)
  }

  /** The chest leans into speed, starts, stops and turns (locomotion.js bodyLean), eased. (Standing, the ready stance's clip breathes.) */
  #leanInto(vx, vz, dip, fdt, turned) {
    const L = this.lean
    const dt = Math.max(fdt, 1e-3)
    const want = vx === null ? { forward: 0, side: 0 } : bodyLean({ vx, vz, ax: (vx - L.vel[0]) / dt, az: (vz - L.vel[1]) / dt, turnRate: turned / dt, legYaw: this.legYaw })
    L.vel = vx === null ? [0, 0] : [vx, vz]
    const k = (4 / GAIT.lean.time) ** 2 // a critically damped spring that settles in about `time`
    const tuck = this.jump.air ? 0.085 * clamp(this.vel[1] / TUNING.move.jumpVel, -0.55, 1) : 0
    L.forward = spring(L.forward[0], L.forward[1], want.forward + 0.14 * dip + tuck, k, fdt)
    L.side = spring(L.side[0], L.side[1], want.side, k, fdt)
    if (this.dead) this.model.setLean?.(0, 0)
  }

  #feetPlanted() {
    const { world } = this
    if (world.footIk !== 'auto') return world.footIk === 'on' // debug: force it on or off
    return plantsFeet({ tier: world.look.tier, distance: this.#cameraDistance(), lod: this.model.lodDistance })
  }

  #cameraDistance() {
    const cam = this.world.scene.activeCamera
    return cam ? Math.hypot(cam.globalPosition.x - this.root.position.x, cam.globalPosition.y - this.root.position.y, cam.globalPosition.z - this.root.position.z) : Infinity
  }

  #fadeFlash(dt) {
    const f = this.flashing
    if (!f) return
    f.t += dt
    const k = f.breaking ? 1 - breakProgress(f.t / f.life) : Math.max(0, 1 - f.t / f.life)
    for (const m of this.model.meshes) {
      m.overlayAlpha = f.alpha * k
      if (f.edge && k < 0.35) m.renderOutline = false // the outline can't fade: drop it near the end
    }
    if (k > 0) return
    for (const m of this.model.meshes) {
      m.renderOverlay = false
      m.renderOutline = false
    }
    this.flashing = null
  }

  /**
   * The shield's look between and after hits: the shell fading after a hit, bursting white and swelling
   * as it breaks, and a weak shield (under WEAK) flickering until it recharges, so you can see a
   * soldier is nearly open, as in Halo. The body glows with it (the glow pass). A shield that's down
   * shows nothing (owner, 2026-12-09: no lingering crackle). The light tier flickers the overlay instead.
   */
  #shieldLook(dt) {
    const S = TUNING.hitFeel.shell
    const weakAt = WEAK * TUNING.vitals.shield
    const weak = this.al && this.sh > 0 && this.sh < weakAt
    this.wave.advance(dt)
    this.flickT += dt
    // an uneven flicker, stronger the closer it is to empty
    const flicker = weak ? Math.max(0, (S.weakPeak * 0.4 + S.weakPeak * 0.6 * (1 - this.sh / weakAt)) * (0.55 + 0.45 * Math.sin(this.flickT * 23) * Math.sin(this.flickT * 7.3))) : 0
    if (this.shieldShell && this.world.look?.tier !== 'light') {
      this.shellK = Math.max(0, this.shellK - dt / S.hitTime)
      let level = this.al ? Math.max(this.shellK, flicker) : 0
      if (this.wave.mode === 1) level = Math.max(level, (0.46 + 0.42 * this.wave.stress) * (1 - this.wave.phase))
      if (this.wave.mode === 2) level = Math.max(level, 0.54 * Math.sin(Math.PI * this.wave.phase))
      let swell = 0
      let colour = this.shieldColour
      if (this.popT > 0) {
        this.popT -= dt
        swell = breakProgress(1 - this.popT / S.popTime)
        level = Math.max(level, 0.88 * (1 - swell ** 3))
        colour = Color3.Lerp(ARC, this.shieldColour, 0.32 + 0.68 * swell)
      }
      this.shieldShell.set(level, { colour, swell, wave: this.wave, near: this.#cameraDistance() < this.model.lodDistance })
      this.#glow(level * S.aura * (swell > 0 ? 0.58 * (1 - swell) : 0.28), colour)
      if (this.shimmer) this.#clearOverlay()
      return
    }
    // A tier change mid-hit must hide the previous shell before switching to overlays.
    if (this.shieldShell?.level > 0.01) {
      this.shieldShell.set(0, {})
      this.shellK = this.popT = 0
      this.#glow(0)
    }
    if (this.flashing) return
    if (flicker > 0) {
      for (const m of this.model.meshes) {
        m.renderOverlay = true
        m.overlayColor = this.shieldColour
        m.overlayAlpha = flicker * 0.6
        m.renderOutline = false
      }
      this.shimmer = true
    } else if (this.shimmer) this.#clearOverlay()
  }

  #clearOverlay() {
    for (const m of this.model.meshes) {
      m.renderOverlay = false
      m.renderOutline = false
    }
    this.shimmer = false
  }

  /** The body in the glow pass's shield colour at strength k (look.js reads it), or back to its own. */
  #glow(k, colour) {
    if (this.world.look?.glow?.isEnabled === false) k = 0
    if (k <= 0.01 && !this.glowing) return
    this.glowing = k > 0.01
    // a fresh object each time: a cloned soldier's meshes can share their metadata with every other soldier's
    for (const m of this.model.meshes) m.metadata = { ...m.metadata, shieldGlow: this.glowing ? { k, colour } : null }
  }

  /** The block stand-in's hit: its see-through shell shows for a moment ('break' bursts it). */
  #shellHit(kind) {
    this.shellT = kind === 'break' ? SHELL_POP : 0.14
    this.broke = kind === 'break'
  }

  #shellLook(dt) {
    if (this.shellT <= 0) {
      this.shell.isVisible = false
      return
    }
    this.shellT -= dt
    this.shell.isVisible = true
    this.shell.material = this.world.materials.get('shield', { alpha: this.broke ? 0.55 : 0.28, colour: this.broke ? '#ffffff' : PALETTE.shield })
    // a break: the shell bursts outward and fades
    const k = this.broke ? 1 - Math.max(0, this.shellT) / SHELL_POP : 0
    this.shell.scaling.setAll(this.broke ? 1 + k * 0.75 : 1)
    this.shell.visibility = this.broke ? 1 - k * k : 1
  }
}

/** Every other soldier the host says is in the match, as SoldierViews. */
export class SoldierRoster {
  constructor(world) {
    this.world = world
    this.views = new Map() // id → SoldierView
    this.knocks = new Map() // id → their last hit, kept by id too: your own soldier is only built once you're down
  }

  /** Match the host's view: build who's new, update everyone, drop who's gone. Skips meId (you). */
  sync(players, meId) {
    const seen = new Set()
    for (const [id, p] of Object.entries(players ?? {})) {
      if (id === meId) continue
      seen.add(id)
      let s = this.views.get(id)
      if (s && s.team !== p.t) {
        s.dispose()
        s = null
      }
      if (!s) {
        s = new SoldierView(this.world, p.t)
        s.knock = this.knocks.get(id) ?? null
        this.views.set(id, s)
      }
      s.sync(p)
    }
    for (const [id, s] of this.views) {
      if (seen.has(id)) continue
      s.dispose()
      this.views.delete(id)
    }
  }

  update(dt) {
    for (const s of this.views.values()) s.update(dt)
  }

  clear() {
    for (const s of this.views.values()) s.dispose()
    this.views.clear()
  }

  flash(id, kind, point, remaining, dir) {
    this.views.get(id)?.flash(kind, point, remaining, dir)
  }

  /**
   * How a soldier was last hit, for their ragdoll if it kills: dir (unit vector) and power (m/s along it);
   * a blast's also lift (m/s up, in place of the usual small lift) and spin (rad/s: it tumbles).
   */
  knock(id, { dir, power, lift = null, spin = null }) {
    const k = { dir, power, lift, spin, t: performance.now() / 1000 }
    const s = this.views.get(id)
    if (s) s.knock = k
    this.knocks.set(id, k)
  }

  bodyOf(id) {
    return this.views.get(id)?.body() ?? null
  }
  chestOf(id) {
    return this.views.get(id)?.chest() ?? null
  }
}
