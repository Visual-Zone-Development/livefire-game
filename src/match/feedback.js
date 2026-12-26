// What the HUD shows you about the fight, and how long each thing lasts: your hit markers, the arcs
// toward whoever hit you, the kill feed, splashes, the visor reacting to your shield, your killer's
// marker, and the shake from shots and blasts. MatchEvents and LocalPlayer set these; tick() fades them.

import { MotionTracker } from '../hud/tracker.js'
import { HitPredictor } from './hit-predict.js'
import { Milestones } from './milestones.js'

/** Which hit marker wins when several land at once (a Scattergun blast). */
export const MARKER_RANK = { shield: 1, health: 2, pop: 3, kill: 4 }
export const HIT_STOP = 0.07 // seconds the effects nearly freeze when you get a kill
export const POP_STOP = 0.04 // …and, more briefly, when you break a shield
export const SHARD_TIME = 0.9 // seconds the shards of your own shield fly for when it breaks
export const FEED_TIME = 6 // seconds a kill stays in the feed
export const NOTICE_TIME = 1.35 // seconds a kill's popup (its medal) shows
const NOTICE_READ = 0.8 // a medal another kill talks over sooner than this is shown again after it
const NOTICE_WAITING = 3 // the most popups that wait their turn

export class Feedback {
  constructor(world) {
    this.world = world
    this.reset()
  }

  /** A clean slate for a new match. */
  reset() {
    this.tracker = new MotionTracker()
    this.hit = null // your latest hit marker: { kind, head, t, age, code, n, size }
    this.hitTail = null // outer break shards or kill ring displaced by a newer shot
    this.predict = new HitPredictor() // your hits as you fire them, awaiting the host's word (hit-predict.js)
    this.hitFlash = 0 // seconds of the HUD jolt when you're hit
    this.impactT = 0
    this.impactRank = 0
    this.damage = [] // angle is the world bearing at impact, independent of later turns
    this.elimination = null // the popup for your latest kill: { chain, medal, victim, head, t, aside }
    this.waiting = [] // the popups behind it, one at a time
    this.multiCue = 0
    this.feed = [] // kill feed lines: { by, to, byTeam, toTeam, head, code, mine, t }
    this.splash = null // a full-screen moment: { kind, t, ... }
    this.milestones = new Milestones() // Team Deathmatch's calls by the score (MatchSession updates it, so a paused match holds them)
    this.sway = [0, 0] // the HUD's lag behind fast turns (px)
    this.killer = null // { id, name, t }: who killed you, marked for a few seconds
    this.kick = 0 // camera shake, 0..1
    this.stopT = 0 // seconds left of the hit-stop after a kill
    this.sprintK = 0 // 0..1, eased: the reticle opens and fades while you sprint
    this.hudT = Infinity // the clock when the HUD last drew (the reticle's easing steps from it)
    this.lungeK = 0 // 0..1, eased: the melee chevrons close in when a swing would lunge
    this.lastRegen = 'full'
    // Your visor reacting to your shield (hud/visor.js): each counts down from 1.
    this.fb = { shield: null, broke: 0, shards: 0, health: 0, full: 0 }
  }

  /** Nearly freeze the effects for a beat (a kill lands with weight; a shield break, a shorter one). */
  hitStop(seconds = HIT_STOP) {
    this.stopT = Math.max(this.stopT, seconds)
    this.world.setEffectsTime(0.12)
  }

  // Group coincident local sounds and controller pulses. A more urgent cue
  // always cuts through, including a break in the middle of a burst.
  incomingCue(health, broke) {
    if (!this.world.compactCombat) return true
    const rank = broke ? 3 : health ? 2 : 1
    if (this.impactT > 0 && rank <= this.impactRank) return false
    this.impactT = 0.055
    this.impactRank = rank
    return true
  }

  /**
   * You got a kill: show its popup. One shows at a time. A growing chain takes over at once (Double, then
   * Triple), and a medal of another kind it cut short is shown after it; anything else waits its turn.
   */
  award({ chain, medal, victim, head }) {
    const next = { chain, medal, victim, head, t: NOTICE_TIME, aside: false }
    const now = this.elimination
    if (now?.medal && chain < 2) this.waiting.push(next)
    else {
      if (now?.medal && now.chain < 2 && NOTICE_TIME - now.t < NOTICE_READ) this.waiting.push({ ...now, t: NOTICE_TIME, aside: false })
      this.elimination = next
    }
    this.waiting = this.waiting.slice(-NOTICE_WAITING)
  }

  incomingArc(by, angle, kind) {
    // Blasts can land in different directions even from the same launcher.
    if (this.world.compactCombat && by != null) {
      const arc = this.damage.find((a) => a.by === by)
      if (arc) {
        arc.angle = angle
        arc.kind = kind
        arc.t = 1
        return
      }
    }
    this.damage.push({ by, angle, kind, t: 1 })
  }

  tick(dt, sound) {
    if (this.multiCue) {
      if (sound) sound.play('multiKill', { chain: this.multiCue })
      this.multiCue = 0
    }
    this.impactT = Math.max(0, this.impactT - dt)
    if (this.hit) {
      this.hit.t -= dt
      this.hit.age = (this.hit.age ?? 0) + dt
      if (this.hit.t <= 0) this.hit = null
    }
    if (this.hitTail) {
      this.hitTail.t -= dt
      this.hitTail.age += dt
      if (this.hitTail.t <= 0) this.hitTail = null
    }
    if (this.stopT > 0) {
      this.stopT -= dt
      if (this.stopT <= 0) this.world.setEffectsTime(1)
    }
    this.hitFlash = Math.max(0, this.hitFlash - dt)
    for (const a of this.damage) a.t -= dt
    this.damage = this.damage.filter((a) => a.t > 0)
    if (this.elimination) {
      this.elimination.t -= dt
      if (this.elimination.t <= 0) this.elimination = this.waiting.shift() ?? null
    }
    for (const f of this.feed) f.t -= dt
    this.feed = this.feed.filter((f) => f.t > 0)
    if (this.splash?.t !== undefined && this.splash.kind !== 'pre') this.splash.t -= dt
    if (this.splash && this.splash.t <= 0) this.splash = null
    if (this.killer) this.killer.t -= dt
    const fb = this.fb
    if (fb.shield) {
      fb.shield.t -= dt / 0.35
      fb.shield.rise = Math.min(0.45, (fb.shield.rise ?? 0) + dt / 0.35)
    }
    if (fb.shield?.t <= 0) fb.shield = null
    fb.broke = Math.max(0, fb.broke - dt / 0.6)
    fb.shards = Math.max(0, fb.shards - dt / SHARD_TIME)
    fb.health = Math.max(0, fb.health - dt / 0.6)
    fb.full = Math.max(0, fb.full - dt / 0.5)
    this.kick = Math.max(0, this.kick - dt * 3)
  }
}
