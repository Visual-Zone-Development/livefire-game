// A soldier's body: kinematic movement against the map. Pure and deterministic, so the same code
// moves your own soldier, the host's bots, and the tests.
//
//   const body = new Body(x, y, z, yaw)
//   body.step(controls, dt, map)
//   controls: { mx, mz }          move, -1..1 (mx right, mz forward), relative to body.yaw
//             sprint, crouch      held states (sprint as the game resolves toggle / hold)
//             crouchPressed       crouch pressed this frame (starts a slide from a sprint)
//             jump, jumpHeld      jump pressed this frame / held
//             firing              trigger held: stops a sprint
//             pace                × your ground speed (weapons.js Weapon.pace: a heavy gun under fire), 1 if left out
//             lunge               { dist, dir: [x, z] } a melee lunge at someone (melee.js)
//   body.push(vx, vy, vz)         a blast throws the body (velocity added; it slides or flies for a moment)
//   body.events: { jumped, landed, slid, clambered } set for this step only
import { TUNING } from './tuning.js'

const CLAMBER_LIFT = 0.065 // extra clearance at the lip, also checked above the player
const SUBSTEP = 0.2 // metres: the most a body moves between collision checks
const GROUND_SNAP = 0.05 // metres above your feet that still counts as standing on a surface

/** Unit vectors for a yaw: forward [x, z] and right [x, z] (Babylon is left-handed, y up). */
export const forwardOf = (yaw) => [Math.sin(yaw), Math.cos(yaw)]
export const rightOf = (yaw) => [Math.cos(yaw), -Math.sin(yaw)]

export class Body {
  constructor(x = 0, y = 0, z = 0, yaw = 0) {
    this.place(x, y, z, yaw)
  }

  /** Stand the body at a spot, at rest, as if it had just spawned. */
  place(x, y, z, yaw) {
    this.x = x
    this.y = y
    this.z = z
    this.yaw = yaw
    this.pitch = 0
    this.vx = this.vy = this.vz = 0
    this.#clearInputs()
    this.ground = true
    this.crouch = false
    this.sprinting = false
    this.fromSprint = false // jumped or slid out of a sprint and not yet back to walking
    this.slideT = 0 // seconds of slide left
    this.slideCd = 0 // seconds until you can slide again
    this.sprintAgo = Infinity // seconds since you last sprinted (a slide still starts within TUNING.move.slideGrace of it)
    this.groundY = y // height of the last footing: clamber reach is measured from here
    this.clamber = null // { t, y0, y1, x0, z0, x1, z1, dir } while pulling up onto a ledge
    this.lungeT = 0 // seconds of melee lunge left
    this.lungeDir = [0, 0]
    this.knockT = 0 // seconds a blast's push still carries you: the ground grips only lightly until then
    this.events = {}
    return this
  }

  /** Crouched or sliding: the low profile. */
  get low() {
    return this.crouch || this.slideT > 0
  }
  get height() {
    return this.low ? TUNING.body.crouchHeight : TUNING.body.height
  }
  get eyeHeight() {
    return this.low ? TUNING.body.crouchEye : TUNING.body.eye
  }
  /**
   * Sprinting holds your shield recharge (the twist), and so does a jump or slide out of a sprint
   * until you're back on your feet: hopping or sliding away is still running away.
   */
  get holdsRecharge() {
    return this.sprinting || this.fromSprint
  }
  /** Speed across the ground (m/s). */
  get speed() {
    return Math.hypot(this.vx, this.vz)
  }
  /** Where the eye is: [x, y, z]. */
  eye() {
    return [this.x, this.y + this.eyeHeight, this.z]
  }

  /** Bring a body to rest where it stands (the round is over, or you're out): no speed, no sprint or slide. */
  stop() {
    this.#clearInputs()
    this.vx = this.vz = 0
    this.sprinting = false
    this.sprintAgo = Infinity
    this.fromSprint = false
    this.slideT = 0
    this.lungeT = 0
    this.knockT = 0
    return this
  }

  /**
   * A blast's shove (weapons.js blastPush): its velocity is added to yours. Upward, it lifts you off the
   * ground; along the floor it carries you, since for TUNING.move.knockTime the ground only grips at
   * knockGrip. A clamber is a pull-up you've committed to, so it isn't knocked loose.
   */
  push(vx, vy, vz) {
    if (this.clamber) return this
    this.#clearInputs()
    this.lungeT = 0
    this.vx += vx
    this.vy = Math.max(this.vy, 0) + vy
    this.vz += vz
    if (this.vy > 0) this.ground = false
    if (this.slideT > 0) this.#endSlide()
    this.sprinting = false
    this.knockT = TUNING.move.knockTime
    return this
  }

  #clearInputs() {
    this.ledgeT = this.jumpT = this.slidePressT = 0
  }

  step(c, dt, map) {
    this.events = {}
    this.slideCd = Math.max(0, this.slideCd - dt)
    this.knockT = Math.max(0, this.knockT - dt)
    if (this.clamber) return this.#stepClamber(dt)

    // Wish direction from the stick, in world space.
    const [fx, fz] = forwardOf(this.yaw)
    const [rx, rz] = rightOf(this.yaw)
    let wx = rx * (c.mx ?? 0) + fx * (c.mz ?? 0)
    let wz = rz * (c.mx ?? 0) + fz * (c.mz ?? 0)
    const wlen = Math.hypot(wx, wz)
    if (wlen > 1) {
      wx /= wlen
      wz /= wlen
    }
    const wish = [wx, wz]

    if (c.lunge && !(this.lungeT > 0)) this.#startLunge(c.lunge)
    if (this.lungeT > 0) return this.#stepLunge(c, dt, map, wish)

    // Sprint: forward-ish, on the ground, not crouched, not shooting.
    this.sprinting = !!c.sprint && (c.mz ?? 0) > 0.3 && this.ground && !c.firing && this.slideT <= 0 && !this.crouch
    this.sprintAgo = this.sprinting ? 0 : this.sprintAgo + dt

    const M = TUNING.move
    this.ledgeT = Math.max(0, this.ledgeT - dt)
    // Buffer edges, never a held jump. A slide also needs crouch held at touchdown.
    this.jumpT = c.jump && !c.bot ? M.jumpBuffer : Math.max(0, this.jumpT - dt)
    this.slidePressT = c.crouchPressed && !c.bot && !this.ground
      ? M.slideBuffer : c.crouch ? Math.max(0, this.slidePressT - dt) : 0
    if (c.crouchPressed || (this.ground && this.slidePressT > 0 && !this.jumpT)) this.#tryStartSlide([fx, fz])
    if (this.ground) this.slidePressT = 0
    if (c.jump || this.jumpT > 0) this.#tryJump(map)

    if (this.slideT > 0) this.#stepSlide(dt)
    else this.#stepRun(c, dt, map, wish, wlen > 0.1)

    this.#moveHorizontal(c, dt, map, wish)
    const supported = this.ground
    if (!this.clamber) this.#settleVertical(dt, map)
    if (supported && !this.ground && !c.bot && !this.knockT) this.ledgeT = M.ledgeGrace
    if (this.sprinting) this.fromSprint = true
    else if (c.firing || (this.ground && this.slideT <= 0)) this.fromSprint = false
    return this
  }

  /** Clambering: rise to the ledge, then step onto it. */
  #stepClamber(dt) {
    const k = this.clamber
    k.t += dt
    const p = Math.min(1, k.t / TUNING.move.clamberTime)
    // Clear the lip before moving in. The last few centimetres of lift carry
    // into the step, then settle as the hand releases the ledge.
    const rise = Math.min(1, p / 0.58)
    const lift = Math.sin(Math.PI * p) ** 2
    this.y = k.y0 + (k.y1 - k.y0) * rise * rise * (3 - 2 * rise) + CLAMBER_LIFT * lift
    if (p > 0.58) {
      const u = (p - 0.58) / 0.42
      // End the curve at the same speed as the step off the ledge.
      const exit = TUNING.move.walk * TUNING.move.clamberExit
      const slope = exit * 0.42 * TUNING.move.clamberTime / Math.hypot(k.x1 - k.x0, k.z1 - k.z0)
      const f = u * u * (3 - 2 * u + slope * (u - 1))
      this.x = k.x0 + (k.x1 - k.x0) * f
      this.z = k.z0 + (k.z1 - k.z0) * f
    }
    if (p >= 1) {
      this.clamber = null
      this.ground = true
      this.groundY = this.y
      this.vy = 0
      const exit = TUNING.move.walk * TUNING.move.clamberExit
      this.vx = k.dir[0] * exit
      this.vz = k.dir[1] * exit
    }
    return this
  }

  /** A melee lunge (melee.js): straight at the target for a moment, stopping short of them. */
  #startLunge(lunge) {
    this.#clearInputs()
    this.lungeT = Math.min(TUNING.melee.lungeMaxTime, Math.max(0, lunge.dist) / TUNING.melee.lungeSpeed)
    this.lungeDir = lunge.dir
    this.slideT = 0
    this.sprinting = false
    this.fromSprint = false
  }
  #stepLunge(c, dt, map, wish) {
    const [dx, dz] = this.lungeDir
    this.vx = dx * TUNING.melee.lungeSpeed
    this.vz = dz * TUNING.melee.lungeSpeed
    this.lungeT -= dt
    this.#moveHorizontal(c, dt, map, wish)
    if (this.lungeT <= 0) {
      const exit = TUNING.move.walk * TUNING.melee.lungeExit
      this.vx = dx * exit
      this.vz = dz * exit
    }
    this.#settleVertical(dt, map)
    return this
  }

  /** Slide: crouch while sprinting fast enough. */
  #tryStartSlide([fx, fz]) {
    const M = TUNING.move
    const speed = this.speed
    // 'From a sprint' includes the moment after you let go of it: on a keyboard Shift and Ctrl are
    // the same finger's keys, so the press comes just after the release.
    const sprinted = this.sprinting || this.sprintAgo <= M.slideGrace
    const fastEnough = (sprinted || speed >= M.slideMinSpeed) && speed >= M.slideMinSpeed - M.slideEntrySlack
    if (!this.ground || this.slideT > 0 || this.slideCd > 0 || !fastEnough) return
    const len = speed || 1
    const dx = speed > 0.5 ? this.vx / len : fx
    const dz = speed > 0.5 ? this.vz / len : fz
    const s = Math.max(speed, M.slideSpeed)
    this.vx = dx * s
    this.vz = dz * s
    this.slideT = M.slideTime
    this.sprinting = false
    this.events.slid = true
  }

  /** Jump (also out of a slide), unless crouched under something. */
  #tryJump(map) {
    if ((!this.ground && !this.ledgeT) || (this.low && map.collides(this.x, this.y, this.z, TUNING.body.radius, TUNING.body.height))) return
    this.#clearInputs()
    this.vy = TUNING.move.jumpVel
    this.ground = false
    if (this.slideT > 0) this.#endSlide()
    this.crouch = false
    this.events.jumped = true
  }

  #stepSlide(dt) {
    const M = TUNING.move
    this.slideT -= dt
    const s = this.speed
    const ns = Math.max(0, s - M.slideFriction * dt)
    if (s > 0) {
      this.vx *= ns / s
      this.vz *= ns / s
    }
    if (this.slideT <= 0 || ns < M.crouchSpeed + M.slideEndSlack || !this.ground) this.#endSlide()
  }
  #endSlide() {
    this.slideT = 0
    this.slideCd = TUNING.move.slideCooldown
  }

  /** Walking, running and crouching on the ground; steering in the air. */
  #stepRun(c, dt, map, [wx, wz], moving) {
    const M = TUNING.move
    // Crouch (stay crouched while there's no room to stand).
    this.crouch = (!!c.crouch && this.ground) || (this.crouch && map.collides(this.x, this.y, this.z, TUNING.body.radius, TUNING.body.height))
    const target = (this.crouch ? M.crouchSpeed : this.sprinting ? M.sprint : M.walk) * (c.pace ?? 1)
    const tx = wx * target, tz = wz * target
    if (this.ground) {
      const ax = tx - this.vx, az = tz - this.vz
      const al = Math.hypot(ax, az)
      // Brake harder while the requested change opposes current motion.
      // Split at the closest point to rest so a reversal doesn't get a
      // longer acceleration boost on a slow frame. Blast grip stays separate.
      let step = (this.knockT > 0 ? M.knockGrip : c.bot ? M.botAccel : M.accelGround) * dt
      const braking = -(this.vx * ax + this.vz * az)
      if (!c.bot && this.knockT <= 0 && braking > 0) {
        const brakeTime = Math.min(dt, braking / (al * M.brakeGround))
        step += (M.brakeGround - M.accelGround) * brakeTime
      }
      if (al <= step) {
        this.vx = tx
        this.vz = tz
      } else {
        this.vx += (ax / al) * step
        this.vz += (az / al) * step
      }
    } else if (moving) {
      // Air control: steer, but don't build speed past what you jumped with (or a walk).
      const speed = this.speed
      const cap = Math.max(speed, M.walk)
      // Help steer across the current trajectory without a forward speed boost.
      const turn = !c.bot && !this.knockT && speed > 1
        ? (this.vz * wx - this.vx * wz) / speed : 0
      const accel = M.accelAir + M.airSteer * Math.abs(turn)
      this.vx += wx * accel * dt
      this.vz += wz * accel * dt
      const s = this.speed
      if (s > cap) {
        this.vx *= cap / s
        this.vz *= cap / s
      }
    }
  }

  /** Move across the ground in small substeps, stepping up kerbs and ramps, stopping at walls. */
  #moveHorizontal(c, dt, map, wish) {
    const h = this.height
    const steps = Math.max(1, Math.ceil((this.speed * dt) / SUBSTEP))
    const dx = (this.vx * dt) / steps, dz = (this.vz * dt) / steps
    for (let i = 0; i < steps; i++) {
      if (!this.#tryMove(dx, 0, map, h)) {
        if (this.#tryClamber(Math.sign(dx), 0, c, map, wish)) return
        this.vx = 0
      }
      if (!this.#tryMove(0, dz, map, h)) {
        if (this.#tryClamber(0, Math.sign(dz), c, map, wish)) return
        this.vz = 0
      }
    }
  }

  #tryMove(dx, dz, map, h) {
    if (!dx && !dz) return true
    const { radius, stepHeight } = TUNING.body
    const nx = this.x + dx, nz = this.z + dz
    if (!map.collides(nx, this.y, nz, radius, h)) {
      this.x = nx
      this.z = nz
      return true
    }
    if (this.ground) {
      const g = map.surfaceUnder(nx, nz, radius, this.y + stepHeight)
      if (g > this.y && !map.collides(nx, g, nz, radius, h)) {
        this.y = g
        this.x = nx
        this.z = nz
        return true
      }
    }
    return false
  }

  /** Pushing into a wall in the air (or jumping at one): pull up onto a ledge up to clamberReach high. */
  #tryClamber(sx, sz, c, map, [wx, wz]) {
    if (!(c.jump || c.jumpHeld || !this.ground)) return false
    if (wx * sx + wz * sz < 0.5) return false // must be pushing into it
    const { radius, height, stepHeight } = TUNING.body
    const reach = radius + 0.45 // how far past the wall to look for a ledge top
    const px = this.x + sx * reach, pz = this.z + sz * reach
    const reachTop = (this.ground ? this.y : this.groundY) + TUNING.move.clamberReach
    const top = map.surfaceUnder(px, pz, 0.2, reachTop)
    if (!(top > this.y + stepHeight) || top > reachTop) return false
    if (map.collides(px, top, pz, radius, height + CLAMBER_LIFT)) return false
    if (map.collides(this.x, top, this.z, radius, height + CLAMBER_LIFT)) return false // no headroom to rise
    this.#clearInputs()
    this.clamber = { t: 0, y0: this.y, y1: top, x0: this.x, z0: this.z, x1: px, z1: pz, dir: [sx, sz] }
    this.vx = this.vz = this.vy = 0
    this.slideT = 0
    this.events.clambered = true
    return true
  }

  /** Gravity, landing, ceilings and staying glued to ramps on the way down. */
  #settleVertical(dt, map) {
    const { radius, stepHeight } = TUNING.body
    if (this.ground) {
      const g = map.surfaceUnder(this.x, this.z, radius, this.y + GROUND_SNAP)
      if (g > -Infinity && g >= this.y - stepHeight && this.vy <= 0) {
        this.y = g
        this.vy = 0
        this.groundY = g
        return
      }
      this.ground = false
    }
    // Integrate constant gravity over the frame using mean vertical velocity.
    const vy = this.vy
    this.vy -= TUNING.move.gravity * dt
    const ny = this.y + (vy + this.vy) * 0.5 * dt
    if (ny > this.y && map.collides(this.x, ny, this.z, radius, this.height)) {
      this.vy = 0
      return
    }
    const g = map.surfaceUnder(this.x, this.z, radius, this.y + GROUND_SNAP)
    if (ny <= g) {
      if (this.vy < -TUNING.move.hardLanding) this.events.landed = -this.vy
      this.y = g
      this.vy = 0
      this.ground = true
      this.groundY = g
    } else this.y = ny
  }
}
