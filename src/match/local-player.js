// Your own soldier on this copy: you move it yourself (no waiting for the host), trace your own shots
// (favour the shooter) and report them; the host applies the damage and sends back what happened.
//
//   game.player.update(dt)   once a frame while playing: look, move, melee, zoom, guns, grenade, report
//   game.player.zoom         the zoom in use (1 = none)
import { Latch } from './latch.js'
import { TUNING, AIM, FEEL } from '../core/tuning.js'
import { clamp, clamp01 } from '../core/math.js'
import { Body } from '../core/body.js'
import { Arsenal, traceShot, aimDir, spreadDir, falloffAt, magnetize, magnetAngle, assistRange, blastPush, blastTuning } from '../core/weapons.js'
import { stickLook, aimAssist, zoomLookScale, padLookRates, stickShape, lookYScale } from '../core/aim.js'
import { meleeTarget } from '../core/melee.js'
import { regenPhase, advanceRegenClock } from '../core/vitals.js'
import { alarmFor, ALARM } from '../sound/alarm.js'
import { respawnCount } from '../sound/cues.js'
import { rowView, inputRow } from '../core/wire.js'
import { pingAim } from '../core/pings.js'

/** How much each shot blooms the reticle (decays over about half a second). */
const BLOOM = { smg: 0.21, sidearm: 0.45, carbine: 0.25, ranger: 0.6, anvil: 0, scattergun: 0.9, longshot: 1, hammer: 1 }
/** Controller rumble per shot: [strong motor, weak motor, ms]. */
const RUMBLE = {
  smg: [0.08, 0.34, 30], sidearm: [0.48, 0.28, 65], carbine: [0.26, 0.42, 44],
  ranger: [0.6, 0.36, 80], anvil: [0.3, 0.36, 40],
  scattergun: [0.92, 0.75, 115], longshot: [1, 0.44, 155], hammer: [0.94, 0.68, 215]
}
/** How much heavier each gun's muzzle flash and light are than the SMG's. */
const HEAVY = { sidearm: 1.3, ranger: 1.4, anvil: 1.25, scattergun: 1.6, longshot: 1.8, hammer: 2.2 }
const ZOOM_TAP = 0.3 // seconds: let go and zoom again this fast for the Longshot's 10x
const STRIDE = TUNING.move.stepLength

export class LocalPlayer {
  constructor(game) {
    this.game = game
    this.body = new Body()
    this.arsenal = new Arsenal()
    this.newMatch()
    // look
    this.stick = {} // the stick's acceleration state (aim.js stickLook)
    this.stickAim = { ...AIM } // the stick's shaping, with your own dead zone and look acceleration (aim.js stickShape)
    this.lookVel = [0, 0] // how fast you're turning, for the gun's sway
  }

  /** Forget the last match: you'll be placed at your spawn on the first frame of the new one. */
  newMatch() {
    this.round = 0 // the round you were last placed for
    this.placed = false
    this.life = 0 // the life you're playing, echoed to the host (wire.js lf)
    this.shotsFired = 0 // your fire counter (every copy plays a shot when it rises)
    this.sprintOn = false
    this.crouching = new Latch() // hold or toggle, as set on the Controls page
    // zoom
    this.zooming = new Latch()
    this.zoomOnT = 9 // seconds since you zoomed in
    this.zoomHeld = false
    this.zoomBlocked = false // damage knocks you out of zoom until you press it again
    this.zoomStep = 1 // the Longshot's level (1: 5x, 2: 10x)
    this.zoomWas = false
    this.zoomOffT = 9
    this.zoomDeeper = false // this frame's press asked for the second level
    this.adsT = 0 // 0..1 eased toward zoomed, for the gun and the scope's dim
    // guns
    this.holdX = 0 // seconds Reload has been held (a hold takes a pickup)
    this.tookPad = false
    this.mouseWasDown = false
    this.wheeled = false // this frame, the mouse wheel asked for the other gun
    this.mouseWasDownDry = false
    this.recoil = 0
    this.bloom = 0
    this.nadeT = 0 // seconds left of the throw
    this.nadeHeld = false // a grenade is wound up and not yet let go
    this.windups = 0 // throws you've started (every copy plays the arm going back when it rises)
    this.meleeT = -1 // seconds into a melee swing (-1: none)
    this.meleeCd = 0
    this.meleeSent = true
    this.pingCd = 0 // seconds until you can ping again (the host keeps the same count)
    // shield
    this.lastHit = 99 // seconds since you were hit, counted like the host counts it (vitals.js)
    this.regen = 'full'
    this.pulseT = 0 // seconds to the shield alarm's next beep or crackle
    this.alarm = null // which one is sounding
    // feel
    this.steps = 0 // continuous distance in footfalls, shared with the arms
    this.landedNow = 0
    this.fovPunch = 0
    this.shove = [0, 0] // radians the view is jolted [pitch, yaw] by a blast nearby (FEEL.blastShove), settling back
    this.lastTick = 0
    this.deadRs = 0 // Team Deathmatch: the respawn wait when you went down (its count starts after that second)
    this.lastRs = 0 // the respawn count last sounded (3, 2, 1)
    // when you're out
    this.spectate = 0 // which teammate you're watching (wraps)
  }

  /** The zoom in use right now (1 = none): the weapon's zoom, or the Longshot's second level. */
  get zoom() {
    if (!this.zoomHeld || this.zoomBlocked || this.arsenal.swapT > 0 || this.arsenal.current.reloading) return 1
    const d = this.arsenal.current.def
    return (this.zoomStep === 2 && d.zoom2) || d.zoom || 1
  }

  /**
   * A frag or rocket went off (the 'boom' event, kind 'frag' | 'rocket'): its push throws your body, as
   * the host's blast throws a bot's. Your copy owns where you stand, so it's done here, from the same
   * rule (weapons.js blastPush); any blast pushes you, your own and your teammates' too (as in Halo).
   */
  blast(at, kind) {
    const { match } = this.game
    if (!match.mine?.al || match.view?.m?.ph !== 'live') return
    const b = this.body
    const v = blastPush(at, { x: b.x, y: b.y, z: b.z, crouch: b.crouch, slide: b.slideT > 0 }, blastTuning(kind), match.map)
    if (v[0] || v[1] || v[2]) b.push(...v)
    this.#shoveView(at)
  }

  /** A blast jolts your view away from it: up if it's in front of you, turned away from its side. */
  #shoveView(at) {
    const S = FEEL.blastShove
    const eye = this.body.eye()
    const rel = [at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]]
    const d = Math.hypot(...rel)
    const k = clamp01(1 - d / S.reach) ** 2
    if (k <= 0) return
    const yaw = this.body.yaw
    const ahead = d > 1e-3 ? (rel[0] * Math.sin(yaw) + rel[2] * Math.cos(yaw)) / d : 0
    const side = d > 1e-3 ? (rel[0] * Math.cos(yaw) - rel[2] * Math.sin(yaw)) / d : 0
    this.shove[0] += S.pitch * k * (0.4 + 0.6 * ahead)
    this.shove[1] -= S.yaw * k * side
  }

  /** Stand up and lower the gun: whatever was toggled on doesn't outlive a life or a round. */
  #letGo() {
    this.crouching.release()
    this.zooming.release()
    this.zoomHeld = false
  }

  /** Took a hit (from MatchEvents): the recharge waits again, and you drop out of zoom. */
  wasHit() {
    this.lastHit = 0
    this.zoomBlocked = true
  }

  update(dt) {
    const { match } = this.game
    const v = match.view
    const m = v.m
    const mine = match.mine
    this.#placeForRound(m, mine)
    if (this.game.world?.loading) return // warm the camera at spawn without acting on input
    this.#look(dt, v, mine)
    const alive = !!mine.al
    const live = m.ph === 'live'
    const pinged = this.game.controls.takePing() // read every frame, so a press while you're down isn't kept
    this.pingCd = Math.max(0, this.pingCd - dt)
    if (pinged && alive && live) this.#ping()
    this.wheeled = this.game.controls.takeSwap() && alive && live // read every frame, so a flick while you're down isn't kept
    // On the range the ammo you carry never runs out (you still reload).
    if (m.range) for (const slot of this.arsenal.slots) slot.reserve = slot.def.reserve
    if (alive && live) this.#act(dt, mine)
    else this.#idle(alive, live)
    // Before a round the host has just stood everyone at a spawn: take its count of your lives. After
    // that only a respawn moves it on (respawnAt), so the host never mistakes where you died for
    // where you stand.
    if (m.ph === 'pre' || m.md !== 'tdm') this.life = mine.lf
    match.session.setInput(inputRow(this.body, { weapon: this.arsenal.current.code, shotsFired: this.shotsFired, reloading: this.arsenal.current.reloading, windups: this.windups, life: this.life, mag: this.arsenal.current.mag, reserve: this.arsenal.current.reserve }))
    this.#alarms(dt, m, mine, alive && live)
  }

  /** Team Deathmatch: the host stood you up again (the 'respawn' event). Go there, whole, with the starting guns. */
  respawnAt({ x, y, z, yw, lf }) {
    this.body.place(x, y, z, yw)
    this.arsenal = new Arsenal()
    this.steps = 0
    this.life = lf
    this.sprintOn = false
    this.spectate = 0
    this.#letGo()
    this.zoomBlocked = false
    this.meleeT = -1
    this.nadeT = 0
    this.lastHit = 99
    this.game.feedback.killer = null
    this.deadRs = 0
    this.lastRs = 0
    this.game.sound.play('spawnIn')
  }

  /** Each frame's timers that run on every screen (the gun keeps settling while paused, say). */
  tick(dt) {
    this.fovPunch *= Math.exp(-dt * 9)
    const settle = Math.exp(-dt * FEEL.blastShove.settle)
    this.shove[0] *= settle
    this.shove[1] *= settle
    this.recoil = Math.max(0, this.recoil - dt * 10)
    // Retain some expansion between automatic rounds. A pause closes the
    // ring smoothly, independent of how many frames elapsed between shots.
    this.bloom *= Math.exp(-dt * 6)
    if (this.bloom < 0.001) this.bloom = 0
    this.nadeT = Math.max(0, this.nadeT - dt)
    this.adsT += ((this.zoom > 1 ? 1 : 0) - this.adsT) * (1 - Math.exp(-dt * FEEL.zoomRate))
  }

  /**
   * A gun you could take from where you stand, if any: off a pad ({ weapon, pad }) or one a dead
   * soldier dropped ({ weapon, drop }). Never a gun you already carry.
   */
  nearPickup() {
    const { match } = this.game
    const pads = match.view?.pads
    const b = this.body
    if (!pads || !match.map) return null
    const within = (p) => Math.hypot(p.x - b.x, p.z - b.z) < TUNING.pickup.range && Math.abs(p.y - b.y) < TUNING.pickup.reachHeight
    for (const p of match.map.pads) {
      if (pads[p.i] && !this.arsenal.has(p.weapon) && within(p)) return { weapon: p.weapon, pad: p.i }
    }
    for (const [id, d] of Object.entries(match.view.dr ?? {})) {
      if (d.w && !this.arsenal.has(d.w) && within(d)) return { weapon: d.w, drop: id }
    }
    return null
  }

  /** Teammates still up, in the same shape as enemies(). */
  mates() {
    const { view, myId, mine } = this.game.match
    return Object.entries(view.p ?? {})
      .filter(([id, p]) => id !== myId && p.al && p.t === mine?.t)
      .map(([id, p]) => rowView(id, p))
  }

  /** Would a melee lunge right now (an enemy in your sights within reach, and the swing ready)? */
  get canLunge() {
    if (this.meleeCd > 0) return false
    const b = this.body
    return !!meleeTarget(b.eye(), b.yaw, this.enemies(), this.game.match.map, TUNING.melee.lungeReach)
  }

  /** Enemies still up, from the shared view, in the shape traces and melee work with. */
  enemies() {
    const { view, myId, mine } = this.game.match
    return Object.entries(view.p ?? {})
      .filter(([id, p]) => id !== myId && p.al && p.t !== mine?.t)
      .map(([id, p]) => rowView(id, p))
  }

  // ---- each step of a frame --------------------------------------------------------------------

  /** A new round (or joining): stand at the spawn the host gave us, with a fresh loadout. */
  #placeForRound(m, mine) {
    if (this.round !== m.rn || (m.ph === 'pre' && !this.placed)) {
      const { feedback } = this.game
      this.body.place(mine.x, mine.y, mine.z, mine.yw)
      this.arsenal = new Arsenal()
      this.steps = 0
      this.round = m.rn
      this.placed = true
      this.shotsFired = mine.fs ?? 0
      this.sprintOn = false
      this.spectate = 0
      feedback.killer = null
      if (m.ph === 'pre') feedback.splash = null
    }
    if (m.ph !== 'pre') this.placed = false
  }

  /** Look: the mouse stays raw; the right stick is curved and gets aim assist; arrow keys are linear. */
  #look(dt, v, mine) {
    const { input, settings, controls, feedback } = this.game
    const b = this.body
    const sens = (settings.data.look ?? 5) / 5
    const code = this.arsenal.current.code
    const invert = settings.data.invert ? -1 : 1
    const zoomSlow = 1 / Math.sqrt(this.zoom) // the mouse
    const stickSlow = zoomLookScale(code, this.zoom) // the arrow keys: a scope slows them more
    const keyX = (input.held('lookR') ? 1 : 0) - (input.held('lookL') ? 1 : 0)
    const keyY = (input.held('lookD') ? 1 : 0) - (input.held('lookU') ? 1 : 0)
    const [mdx, mdy] = controls.takeMouse()
    const stick = stickLook(this.stick, input.aimX, input.aimY, dt, stickShape(settings.data, this.stickAim))
    const assist = mine.al ? this.#aimAssist(Math.hypot(stick.x, stick.y) > 0.1) : { friction: 1, pull: [0, 0] }
    const mouseRate = TUNING.look.mouseSpeed * sens
    const lookY = lookYScale(settings.data) // the Controls page's up and down speed, mouse and keys
    const pad = padLookRates(settings.data, code, this.zoom) // your Controller look speeds, zoom included
    const padRate = pad.yaw * assist.friction
    const keyRate = TUNING.look.lookSpeed * sens * stickSlow
    b.yaw += mdx * mouseRate * zoomSlow + (stick.x * padRate + keyX * keyRate + assist.pull[0]) * dt
    b.pitch -= (mdy * mouseRate * zoomSlow * lookY + (stick.y * pad.pitch * assist.friction + keyY * keyRate * TUNING.look.pitchShare * lookY) * dt) * invert
    b.pitch += assist.pull[1] * dt
    b.pitch = clamp(b.pitch, -TUNING.look.pitchLimit, TUNING.look.pitchLimit)
    // the HUD lags a touch behind the turn, and the gun sways with it
    const swayX = stick.x + keyX, swayY = stick.y + keyY
    feedback.sway = [clamp(-mdx * 0.15 - swayX * 3, -4, 4), clamp(-mdy * 0.15 - swayY * 3, -4, 4)]
    // Angular speed in rad/s. A slow frame should not double weapon sway.
    const mouseHz = dt > 0 ? mouseRate * zoomSlow / dt : 0
    this.lookVel = [
      mdx * mouseHz + stick.x * padRate + keyX * keyRate,
      (mdy * mouseHz * lookY + stick.y * pad.pitch * assist.friction + keyY * keyRate * TUNING.look.pitchShare * lookY) * invert
    ]
  }

  /** Controller aim assist toward visible enemies (aim.js). */
  #aimAssist(steering) {
    const { input, settings, match } = this.game
    if (input.mode !== 'gamepad' || settings.data.aimAssist === false) return { friction: 1, pull: [0, 0] }
    const b = this.body
    return aimAssist({
      mode: input.mode,
      eye: b.eye(),
      yaw: b.yaw,
      pitch: b.pitch,
      targets: this.enemies(),
      map: match.map,
      code: this.arsenal.current.code,
      moving: steering || b.speed > 1,
      zoomed: this.zoom > 1
    })
  }

  /** Alive in a live round: everything you can do. */
  #act(dt, mine) {
    const { input, settings, controls, match } = this.game
    // Hold or toggle, a choice each for keyboard and controller. A toggled sprint ends on stopping, aiming or firing.
    if (input.mode === 'gamepad' ? settings.data.sprintToggle : settings.data.keySprintToggle) {
      if (input.pressed('ls')) this.sprintOn = !this.sprintOn
      if (-input.y < 0.3) this.sprintOn = false
    } else this.sprintOn = input.held('ls')

    this.#latches()
    const lunge = this.#melee(dt)
    const swinging = this.meleeT >= 0 && this.meleeT < TUNING.melee.swing
    const trigger = (input.held('rt') || controls.fire) && !swinging
    // Pulling the optic up must release a latched sprint in the same step.
    const aiming = this.zooming.on && !this.zoomBlocked && this.arsenal.current.def.zoom > 1
    if (trigger || aiming) this.sprintOn = false
    this.#move(dt, { lunge, firing: trigger })
    this.#updateZoom(dt)
    this.#guns(dt, trigger, swinging)
    this.#grenade(input, mine)
    this.#recharge(dt, mine)
  }

  /**
   * Crouch and zoom, held or toggled. A toggle lets go by itself when you do what it would stop:
   * sprinting ends both and a jump (or a slide, in #move) ends the crouch.
   */
  #latches() {
    const { input, settings: { data }, controls } = this.game
    const running = input.pressed('ls')
    if (data.crouchToggle && (running || input.pressed('a'))) this.crouching.release()
    this.crouching.tick(input.held('b'), data.crouchToggle)

    const { zooming } = this
    // A hit knocks you out of zoom until the next press.
    if (data.zoomToggle && (running || this.zoomBlocked)) {
      zooming.release()
      this.zoomBlocked = false
    }
    const was = zooming.on
    zooming.tick(input.held('lt') || controls.zoom, data.zoomToggle)
    // A second press straight after the first is the Longshot's second level, as a double tap is when held.
    this.zoomDeeper = data.zoomToggle && was && zooming.pressed && this.zoomStep === 1 && this.zoomOnT < ZOOM_TAP && !!this.arsenal.current.def.zoom2
    if (this.zoomDeeper) zooming.on = true
  }

  /**
   * Grenade (Q / LB): the press winds the arm up; the grenade leaves TUNING.grenade.windup later, from
   * where you're looking then (so the hand you see and the grenade the host throws agree).
   */
  #grenade(input, mine) {
    const { match, sound, feedback } = this.game
    const G = TUNING.grenade
    if (input.pressed('lb') && (mine.gn ?? 0) > 0 && this.nadeT <= 0) {
      this.nadeT = G.throwTime
      this.nadeHeld = true
      this.windups++
      sound.play('nadePin')
    }
    if (this.nadeHeld && G.throwTime - this.nadeT >= G.windup) {
      this.nadeHeld = false
      match.session.event('nade', { o: this.body.eye(), d: aimDir(this.body.yaw, this.body.pitch) })
      sound.play('nadeThrow')
      feedback.kick = Math.max(feedback.kick, 0.12)
    }
  }

  /**
   * Ping (middle mouse, T, d-pad up): mark the spot under your crosshair for your team, or the enemy
   * there. The host checks it and sends it to your team (you included): that's when it shows and sounds.
   */
  #ping() {
    if (this.pingCd > 0) return
    const { match } = this.game
    const b = this.body
    const aim = pingAim(b.eye(), aimDir(b.yaw, b.pitch), this.enemies(), match.map)
    if (!aim) return
    this.pingCd = TUNING.ping.cooldown
    match.session.event('ping', aim)
  }

  /** Dead, or the round isn't live: stand still (or spectate). */
  #idle(alive, live) {
    const { input } = this.game
    this.#letGo()
    if (this.nadeHeld) {
      // a grenade you hadn't let go of stays on your belt
      this.nadeHeld = false
      this.nadeT = 0
    }
    this.sprintOn = false
    this.body.stop() // or the gun keeps bobbing and the view stays in its sprint, as if you were still running
    if (!alive && live) {
      // Spectate living teammates: d-pad / arrows (or click) to switch.
      if (input.pressed('right') || input.pressed('lookR') || input.pointer.pressed) this.spectate++
      if (input.pressed('left') || input.pressed('lookL')) this.spectate--
    }
  }

  /**
   * Melee (RB / V): swing, and lunge at an enemy in your sights within lungeReach; the blow lands at
   * the swing's peak (the host checks it). No firing mid-swing. Returns the lunge to make, if any.
   */
  #melee(dt) {
    const { input, sound, controls, match, feedback } = this.game
    const b = this.body
    this.meleeCd = Math.max(0, this.meleeCd - dt)
    let lunge = null
    if (input.pressed('rb') && this.meleeCd <= 0) {
      this.meleeCd = TUNING.melee.cooldown
      this.meleeT = 0
      this.meleeSent = false
      this.sprintOn = false
      sound.play('melee', { own: true })
      const t = meleeTarget(b.eye(), b.yaw, this.enemies(), match.map, TUNING.melee.lungeReach)
      if (t && t.dist > TUNING.melee.lungeStop + 0.2) lunge = { dir: t.dir, dist: t.dist - TUNING.melee.lungeStop }
    }
    if (this.meleeT >= 0 && this.meleeT < TUNING.melee.swing) {
      this.meleeT += dt
      if (!this.meleeSent && this.meleeT >= TUNING.melee.swing * 0.4) {
        this.meleeSent = true
        const t = meleeTarget(b.eye(), b.yaw, this.enemies(), match.map, TUNING.melee.range + 0.3)
        match.session.event('melee', t ? { to: t.id, behind: t.behind } : {})
        controls.rumble(t ? 0.6 : 0.2, 0.5, 90)
        if (t) feedback.kick = Math.max(feedback.kick, 0.5)
      }
    } else this.meleeT = -1
    return lunge
  }

  #move(dt, { lunge, firing }) {
    const { input, sound, match, settings } = this.game
    const b = this.body
    b.step({
      mx: input.x,
      mz: -input.y,
      sprint: this.sprintOn,
      crouch: this.crouching.on,
      crouchPressed: input.pressed('b'),
      jump: input.pressed('a'),
      jumpHeld: input.held('a'),
      lunge,
      firing,
      pace: this.arsenal.current.pace
    }, dt, match.map)
    const ev = b.events
    if (ev.jumped || ev.clambered) sound.play('jump', { own: true })
    if (ev.slid) {
      sound.play('slide', { own: true })
      if (settings.data.crouchToggle) this.crouching.release() // the slide ends on your feet
    }
    if (ev.landed) {
      sound.play('land', { own: true, hard: ev.landed > 10 })
      this.landedNow = ev.landed
      // The impact takes the place of the first footfall.
      this.steps = Math.floor(this.steps) + 0.35
      if (!firing) this.game.controls.rumble(Math.min(0.46, ev.landed * 0.032), 0.08, 65)
    }
    this.#footsteps(dt)
  }

  #footsteps(dt) {
    const b = this.body
    if (!b.ground || b.slideT > 0 || b.speed < 1) return
    const before = this.steps
    this.steps += b.speed * dt / (b.sprinting ? STRIDE.run : STRIDE.walk)
    // Preserve the fraction past contact even on slow frames. Crouching is silent.
    if (b.crouch || (before > 0 && Math.floor(before) === Math.floor(this.steps))) return
    this.game.sound.play('step', { own: true, run: b.sprinting })
  }

  /**
   * Zoom (right mouse, LT, K): damage knocks you out until you press it again. The Longshot: let go
   * and zoom again within ZOOM_TAP seconds for its second level (10x). Toggled, that's two quick presses.
   */
  #updateZoom(dt) {
    const { sound } = this.game
    const zoomLevel = this.zoom
    const held = this.zooming.on
    if (!held) this.zoomBlocked = false
    if (held && !this.zoomWas) this.zoomStep = this.zoomStep === 1 && this.zoomOffT < ZOOM_TAP ? 2 : 1
    if (this.zoomDeeper) this.zoomStep = 2
    this.zoomOnT = held && this.zoomWas ? this.zoomOnT + dt : 0
    this.zoomOffT = held ? 0 : this.zoomOffT + dt
    this.zoomWas = held
    this.zoomHeld = held && !this.body.sprinting
    const now = this.zoom
    if (now !== zoomLevel && now >= 4) sound.play('zoom', { level: this.zoomStep })
    else if (now !== zoomLevel && zoomLevel >= 4) sound.play('zoom', { out: true })
  }

  /** Pick up (hold Reload at a pad or over a dropped gun), reload (tap it), swap, and fire. */
  #guns(dt, trigger, swinging) {
    const { input, controls, sound, match, settings } = this.game
    const near = this.nearPickup()
    let reload = false
    if (input.held('x')) {
      this.holdX += dt
      if (near && this.holdX > TUNING.pickup.hold && !this.tookPad) {
        match.session.event('take', near.drop === undefined ? { pad: near.pad } : { drop: near.drop })
        this.tookPad = true
      }
    } else {
      if (this.holdX > 0 && this.holdX < TUNING.pickup.hold) reload = true
      this.holdX = 0
      this.tookPad = false
    }
    const before = this.arsenal.current
    const hadMag = before.mag
    const pressed = (input.pressed('rt') || (controls.fire && !this.mouseWasDown)) && !swinging
    const swap = input.pressed('y') || this.wheeled
    if (swinging) before.queued = false
    const shots = this.arsenal.tick(dt, { trigger, triggerPressed: pressed, reload, swap })
    this.mouseWasDown = controls.fire
    if (before !== this.arsenal.current) {
      this.bloom = 0
      this.zoomStep = 1
      if (settings.data.zoomToggle) this.zooming.release()
      sound.play('swap')
    }
    if (this.arsenal.current.reloading && hadMag === before.mag && reload) sound.play('reload', {})
    if ((input.pressed('rt') || (controls.fire && !this.mouseWasDownDry)) && before.mag === 0 && before.reserve === 0) sound.play('dry')
    this.mouseWasDownDry = controls.fire
    if (shots) {
      this.#fire(shots, this.zoom)
      this.body.sprinting = false
    }
  }

  /** Your shots: trace them against everyone (favour the shooter) and report the hits. */
  #fire(shots, zoomLevel) {
    const { world, sound, controls, match, feedback } = this.game
    const b = this.body
    const w = this.arsenal.current
    const d = w.def
    const map = match.map
    const targets = this.enemies()
    const eye = b.eye()
    const aim = aimDir(b.yaw, b.pitch)
    const right = [Math.cos(b.yaw), 0, -Math.sin(b.yaw)]
    const heavy = HEAVY[w.code] ?? 1
    controls.rumble(...(RUMBLE[w.code] ?? RUMBLE.smg))
    for (let s = 0; s < shots; s++) {
      this.shotsFired++
      this.recoil = 1
      this.bloom = Math.min(1, this.bloom + (BLOOM[w.code] ?? 0.3))
      sound.play('shot', { code: w.code, own: true })
      feedback.kick = Math.max(feedback.kick, world.fpFire(w.code))
      // The muzzle of the gun in your hands (or a point in front of you before the models load).
      const muzzle = world.fpMuzzleAt(eye, b.yaw, b.pitch) ?? [eye[0] + aim[0] * 0.7 + right[0] * 0.18, eye[1] - 0.17 + aim[1] * 0.7, eye[2] + aim[2] * 0.7 + right[2] * 0.18]
      world.muzzle(muzzle, 0.06 * heavy, true, w.code)
      world.muzzleLight(muzzle, heavy)
      if (!d.projectile && !(FEEL.scope[w.code] && zoomLevel > 1)) world.casing(muzzle, right, w.code, aim, b)
      // A rocket: the host flies it and works out the blast; it leaves from your eye, straight where you aim.
      if (d.projectile === 'rocket') {
        match.session.event('rocket', { o: eye, d: aim })
        this.fovPunch = Math.max(this.fovPunch, FEEL.firePunch[w.code] ?? 0)
        world.launch(muzzle, aim) // your own: the backblast is behind you
        continue
      }
      // Each pellet lands (or not) on its own; a target's pellets from this shot add up to one hit you see.
      let wallEffects = 0
      const landed = new Map() // id → { dmg, n, head }
      for (let k = 0; k < (d.pellets ?? 1); k++) {
        const spread = w.spreadNow(zoomLevel > 1)
        const scattered = spreadDir(aim, b.sprinting ? spread * TUNING.weapons.sprintSpread : spread)
        const dir = magnetize(eye, scattered, Math.min(d.range, assistRange(w.code, zoomLevel > 1)), targets, map, magnetAngle(w.code, zoomLevel > 1))
        const hit = traceShot(eye, dir, d.range, targets, map)
        const end = [eye[0] + dir[0] * hit.t, eye[1] + dir[1] * hit.t, eye[2] + dir[2] * hit.t]
        if (k === 0 || k % 3 === 0) world.tracer(muzzle, end, '#fff2c4', { speed: 400, length: 2.6, width: 0.03 })
        if (hit.id) {
          const dmg = d.dmg * falloffAt(w.code, hit.t)
          match.session.event('shot', { to: hit.id, dmg, head: hit.head, code: w.code })
          // Keep one real contact per target. Prefer a helmet strike over a
          // body strike so the head flash and the sparks share their origin.
          let l = landed.get(hit.id)
          if (!l) {
            l = { dmg: 0, n: 0, head: false, point: end, dir }
            landed.set(hit.id, l)
          }
          if (hit.head && !l.head) {
            l.head = true
            l.point = end
            l.dir = dir
          }
          l.dmg += dmg
          l.n++
        } else if (hit.wall && (!world.compactCombat || wallEffects < 3)) {
          // Every pellet still traces. Limit only overlapping wall effects on phones.
          const surface = map?.surfaceHit(end, dir)
          world.impact(end, 'wall', surface?.normal ?? [-dir[0], -dir[1], -dir[2]], dir, surface?.kind)
          wallEffects++
        }
      }
      // Your hit, shown now: the marker, its sound, the flash on their body and a shield's pop. The host's
      // confirmation only upgrades it (a kill).
      for (const [id, l] of landed) {
        const guess = feedback.predict.shot(id, match.view.p[id], l.dmg, { code: w.code, shieldMult: d.shieldMult ?? 1, head: l.head, n: l.n, now: this.game.time })
        if (guess) {
          const remaining = feedback.predict.shieldLeft(id, match.view.p[id], this.game.time)
          this.game.events.yourHitNow(id, guess, { code: w.code, n: l.n, point: l.point, dir: l.dir, remaining })
        }
      }
    }
  }

  /** Where your shield is in its recharge, for the HUD and the recharge sound (the host owns the numbers). */
  #recharge(dt, mine) {
    const { sound, feedback } = this.game
    const held = this.body.holdsRecharge
    this.lastHit = advanceRegenClock(this.lastHit, dt, mine.sh, held)
    const regen = regenPhase(mine.sh, this.lastHit, held)
    if (regen === 'charging' && feedback.lastRegen !== 'charging') sound.play('recharge')
    if (regen === 'full' && feedback.lastRegen === 'charging') {
      sound.play('rechargeDone')
      feedback.fb.full = 1
    }
    feedback.lastRegen = regen
    this.regen = regen
  }

  /** The low-shield alarm, the pre-round count and the last ten seconds' ticks. */
  #alarms(dt, m, mine, active) {
    const { sound } = this.game
    // your heart beats when the shield is low, and pounds once it's gone, until the recharge starts (sound/alarm.js)
    const alarm = alarmFor({ shield: mine.sh, regen: this.regen, active })
    if (alarm?.sound !== this.alarm) this.pulseT = alarm?.sound === 'shieldAlarm' ? ALARM.goneLead : 0
    this.alarm = alarm?.sound ?? null
    if (alarm) {
      this.pulseT -= dt
      if (this.pulseT <= 0) {
        sound.play(alarm.sound)
        this.pulseT = alarm.every
      }
    }
    if (m.ph === 'pre' && Math.ceil(m.t) !== this.lastTick && m.t < TUNING.round.preTime + 0.5) {
      this.lastTick = Math.ceil(m.t)
      sound.play('count', { n: this.lastTick })
    }
    // Team Deathmatch, while you're down: the round start's count again as your respawn nears (3, 2, 1)
    if (m.md === 'tdm' && m.ph === 'live' && !mine.al && mine.rs > 0) {
      this.deadRs ||= mine.rs
      const n = respawnCount(mine.rs, this.lastRs, this.deadRs)
      if (n) sound.play('count', { n: (this.lastRs = n) })
    }
    if (m.ph === 'live' && m.t <= 10 && Math.ceil(m.t) !== this.lastTick) {
      this.lastTick = Math.ceil(m.t)
      sound.play('tick')
    }
  }
}
