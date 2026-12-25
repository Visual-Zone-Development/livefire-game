// What every copy does when the host says something happened (sim.js events): sounds, the hit markers,
// the kill feed, splashes, the announcer, and the 3D effects on whoever was hit.
//
//   game.events.handle({ name, data })
import { TUNING } from '../core/tuning.js'
import { clamp01 } from '../core/math.js'
import { teamIndex } from '../core/teams.js'
import { blastFling } from '../render/ragdoll-plan.js'
import { shieldDirection } from '../render/combat-feel.js'
import { HUD } from '../hud/canvas.js'
import { MARKER } from '../hud/reticles.js'
import { MARKER_RANK, FEED_TIME, POP_STOP } from './feedback.js'

const KILL_KNOCK = { head: 5, body: 3.5 } // how hard a killing hit throws the body (m/s, for its ragdoll)
const BLAST_GROUP = 0.12 // seconds: Scattergun pellets landing this close together make one marker

// Keep at most one outer effect. A new break or kill replaces it immediately.
function showMarker(feedback, marker) {
  const previous = feedback.hit
  if (marker.kind === 'pop' || marker.kind === 'kill') feedback.hitTail = null
  else if (previous?.kind === 'pop' || previous?.kind === 'kill') feedback.hitTail = previous
  feedback.hit = marker
}

export class MatchEvents {
  constructor(game) {
    this.game = game
    this.handlers = {
      spawn: () => this.#spawn(),
      respawn: (d) => this.#respawn(d),
      hit: (d) => this.#hit(d),
      kill: (d) => this.#kill(d),
      boom: (d) => this.#boom(d),
      gave: (d) => this.#gave(d),
      live: () => (game.feedback.splash = { kind: 'engage', t: 1 }),
      over: (d) => this.#over(d),
      results: (d) => this.#results(d),
      ann: (d) => this.#announce(d),
      nades: (d) => d.to === this.#myId && game.sound.play('pickup'),
      pad: () => game.sound.play('pickup')
    }
  }

  handle({ name, data }) {
    if (!this.game.match.session) return
    this.handlers[name]?.(data)
  }

  get #myId() {
    return this.game.match.myId
  }
  get #myTeam() {
    return this.game.match.mine?.t
  }

  #spawn() {
    this.game.player.round = 0 // re-place at the new spawn on the next frame
    this.game.world.clearDecals()
  }

  /** Team Deathmatch: someone is back in. If it's you, your copy moves itself to the spot the host chose. */
  #respawn(data) {
    if (data.id !== this.#myId) return
    this.game.player.respawnAt(data) // which plays spawnIn: its shield locking on is rechargeDone's sound
  }

  #hit(data) {
    const { world, sound, match } = this.game
    const v = match.view
    const target = v.p?.[data.to]
    const chest = world.chestOf(data.to) ?? (target ? [target.x, target.y + 1.2, target.z] : null)
    if (data.code === 'melee') sound.play('meleeHit', { pos: chest, own: data.by === this.#myId, kill: data.kill })
    // A killing hit pushes the body away from whoever made it (its ragdoll reads this); a blast throws it high
    // and tumbling, the harder the closer it was (ragdoll-plan.js blastFling).
    if (data.kill && data.at && target) {
      const radius = (data.code === 'hammer' ? TUNING.rocket : TUNING.grenade).radius
      world.knock(data.to, blastFling([target.x - data.at[0], target.y - data.at[1], target.z - data.at[2]], radius))
    }
    const from = data.at ? null : v.p?.[data.by]
    if (data.kill && from && target) {
      const d = [target.x - from.x, target.y - from.y, target.z - from.z]
      const len = Math.hypot(...d) || 1
      world.knock(data.to, { dir: d.map((x) => x / len), power: data.head ? KILL_KNOCK.head : KILL_KNOCK.body })
    }
    if (data.by === this.#myId && data.to !== this.#myId) this.#yourHit(data, chest)
    if (data.to === this.#myId) this.#youWereHit(data)
    else if (target && data.by !== this.#myId && chest) {
      // Someone else's hit: show it on the target.
      if (data.broke) {
        world.shieldPop(chest)
        sound.play('shieldBreak', { pos: chest })
      }
      const kind = data.broke ? 'pop' : data.hp > 0 ? (data.head ? 'head' : 'health') : 'shield'
      const contact = kind === 'head' ? [target.x, target.y + (target.cr || target.sl ? TUNING.body.crouchEye : TUNING.body.eye), target.z] : chest
      if (!data.broke) world.impact(contact, kind)
      world.flashSoldier(data.to, kind, contact)
    }
  }

  /**
   * Your shot just landed on someone, by your own copy's trace (LocalPlayer #fire, hit-predict.js): show it
   * now, a round trip before the host confirms it. guess: { marker, flash }.
   */
  yourHitNow(id, guess, { code, n = 1, point, dir, remaining }) {
    const { world, sound } = this.game
    const chest = this.#chestOf(id)
    if (guess.marker !== 'pop') {
      world.flashSoldier(id, guess.flash, point, remaining, dir)
      if (point && dir) {
        const normal = guess.flash === 'shield' ? shieldDirection(point, chest) : null
        world.impact(point, guess.flash === 'health' ? 'flesh' : guess.flash, normal, dir)
      }
    }
    const weak = remaining > 0 && remaining <= TUNING.vitals.shield * TUNING.vitals.lowShield
    this.#marker(guess.marker, { weak, head: guess.flash === 'head', code, n })
    if (guess.marker === 'pop') this.#pop(id, chest, false, point, dir)
    else if (chest) sound.play(guess.marker === 'shield' ? 'shieldHit' : 'fleshHit', { pos: chest }) // you hear it land on them
  }

  /** Your hit, confirmed by the host: the marker, the sound and the shield pop (no damage numbers: owner's call). */
  #yourHit(data, chest) {
    const { feedback, controls, player, sound } = this.game
    const kind = data.kill ? 'kill' : data.broke ? 'pop' : data.hp > 0 ? 'health' : 'shield'
    // A hit you already saw land (yourHitNow): only what's new — a kill, or a pop or health hit the guess
    // missed — shows or sounds again.
    const guess = feedback.predict.claim(data.to, data.code, this.game.time)
    if (guess) {
      const hit = feedback.hit
      if (MARKER_RANK[kind] > MARKER_RANK[guess.marker]) {
        const blast = data.code === 'scattergun' && hit?.code === data.code ? hit : null
        showMarker(feedback, { kind, age: 0, t: MARKER.life[kind], code: data.code, head: !!(blast?.head || data.head),
          n: blast?.n ?? 1, size: blast?.size ?? 1 })
        sound.play('marker', { kind, head: data.head })
      }
      if (data.broke && MARKER_RANK[guess.marker] < MARKER_RANK.pop) this.#pop(data.to, chest, data.kill)
      else if (!data.broke && kind === 'health' && guess.marker === 'shield') this.game.world.flashSoldier(data.to, 'health')
      // Pellets share one prediction. Only upgrade that shot once per tier.
      if (MARKER_RANK[kind] > MARKER_RANK[guess.marker]) guess.marker = kind
    } else {
      // Not one your copy saw land (a rocket's or frag's blast, a melee blow): all of it shows now.
      this.#marker(kind, { head: data.head, code: data.code, n: 1 })
      if (data.broke) this.#pop(data.to, chest, data.kill)
      else this.game.world.flashSoldier(data.to, data.hp > 0 ? 'health' : 'shield')
    }
    if (data.kill) {
      // A kill lands with weight: effects nearly freeze for a beat, the view punches out.
      feedback.hitStop()
      player.fovPunch = Math.max(player.fovPunch, 0.035)
      controls.rumble(0.35, 0.5, 90)
    }
  }

  /**
   * The hit marker and its sound. A Scattergun blast's pellets land together: one marker that grows with
   * each pellet (and keeps the strongest kind), one sound and a heavy thump, instead of ten tiny ticks.
   * n: pellets already added up (your own copy's guess counts a blast's pellets at once).
   */
  #marker(kind, { head, code, n = 1, weak = false }) {
    const { sound, feedback } = this.game
    const life = MARKER.life[kind]
    const hit = feedback.hit
    const blast = code === 'scattergun' && hit?.code === 'scattergun' && hit.age < BLAST_GROUP
    const sizeOf = (k) => Math.min(MARKER.blast.max, MARKER.blast.first + (k - 1) * MARKER.blast.step)
    if (blast) {
      const up = MARKER_RANK[kind] > MARKER_RANK[hit.kind]
      const total = hit.n + n
      showMarker(feedback, { ...hit, kind: up ? kind : hit.kind, head: hit.head || head, n: total, size: sizeOf(total), t: up ? life : hit.t })
      if (up) sound.play('marker', { kind, head, weak }) // only a stronger kind gets its own sound
    } else {
      showMarker(feedback, { kind, head, t: life, age: 0, code, n, size: code === 'scattergun' ? sizeOf(n) : 1 })
      sound.play('marker', { kind, head, weak })
      if (code === 'scattergun') sound.play('blastHit', {})
    }
  }

  /**
   * Their shield is down and they are open: say so at once, in your hands, ears and eyes (owner's ask,
   * 2026-12-06). A shorter beat than a kill's, so a break that is also the kill isn't doubled.
   */
  #pop(to, chest, kill, point, dir) {
    const { world, sound, feedback, controls, player } = this.game
    if (!kill) {
      feedback.hitStop(POP_STOP)
      player.fovPunch = Math.max(player.fovPunch, 0.016)
      controls.rumble(0.5, 0.65, 70)
    }
    world.flashSoldier(to, 'pop', point, undefined, dir)
    if (chest || point) {
      world.shieldPop(chest ?? point, point)
      sound.play('shieldBreak', { pos: chest ?? point, mine: true })
    }
  }

  #chestOf(id) {
    const p = this.game.match.view.p?.[id]
    return this.game.world.chestOf(id) ?? (p ? [p.x, p.y + 1.2, p.z] : null)
  }

  /** You took a hit: the visor reacts, an arc points at whoever did it, and you drop out of zoom. */
  #youWereHit(data) {
    const { sound, feedback, controls, player, match } = this.game
    player.wasHit()
    feedback.hitFlash = 0.08
    // The arc points where the damage came from: the blast for a frag or a rocket (your own too), else whoever shot.
    const by = match.view.p?.[data.by]
    const src = data.at ? { x: data.at[0], z: data.at[2] } : by && data.by !== this.#myId ? by : null
    const fromSomeone = !!src && Math.hypot(src.x - player.body.x, src.z - player.body.z) > 0.3
    const bearing = fromSomeone ? Math.atan2(src.x - player.body.x, src.z - player.body.z) : 0
    const angle = fromSomeone ? bearing - player.body.yaw : 0
    if (feedback.incomingCue(data.hp > 0, data.broke)) {
      sound.play(data.hp > 0 ? 'hitHealth' : 'hitShield', { pan: 0.78 * Math.sin(angle) })
      controls.rumble(data.broke ? 0.9 : data.hp > 0 ? 0.6 : 0.3, data.broke ? 0.7 : 0.4, data.broke ? 220 : 90)
    }
    if (fromSomeone) feedback.incomingArc(data.at ? null : data.by, bearing, data.hp > 0 ? 'health' : 'shield')
    if (data.hp > 0) feedback.fb.health = 1
    else {
      // Refresh the visor direction on every hit. Let a wave already crossing
      // the hands finish its rise instead of restarting with each round.
      const prev = feedback.fb.shield
      const rise = prev?.t > 0.5 ? prev.rise : 0
      feedback.fb.shield = { t: 1, rise, angle, seed: 1 + Math.floor(Math.random() * 97) }
    }
    if (data.broke) {
      feedback.fb.broke = 1
      feedback.fb.shards = 1
      feedback.kick = 1
      sound.play('shieldBreak', {})
    }
  }

  #kill(data) {
    const { tally, feedback, sound, match } = this.game
    const me = this.#myId
    const chain = tally.kill({ by: data.by, to: data.to, head: data.head, code: data.code, t: this.game.time })
    const by = match.view.p?.[data.by]
    const to = match.view.p?.[data.to]
    if (data.by === me && chain) {
      feedback.award({ chain, medal: tally.lastMedal(me), victim: to?.n, head: data.head })
      // A grenade can settle several kills in the same frame.
      if (chain > 1) feedback.multiCue = Math.max(feedback.multiCue, chain)
    }
    // Your own grenade has no killer to name: the line is just you.
    feedback.feed.push({ by: data.by === data.to ? '' : data.by === me ? 'You' : by?.n ?? '', to: data.to === me ? 'You' : to?.n ?? '', byTeam: by?.t, toTeam: to?.t, head: data.head, code: data.code, mine: data.by === me || data.to === me, t: FEED_TIME })
    if (to) sound.play('death', { pos: [to.x, to.y + 1, to.z] })
    if (data.to === me && by && data.by !== me) feedback.killer = { id: data.by, name: by.n, t: 3 }
  }

  /** A frag or a rocket went off: the closer you are, the harder it hits (shake, rumble and, up close, ringing ears). */
  #boom(data) {
    const { world, feedback, controls, sound, player } = this.game
    const at = [data.x, data.y, data.z]
    world.boom(at, (data.k === 'rocket' ? TUNING.rocket : TUNING.grenade).radius, data.k)
    player.blast(at, data.k) // its push throws you (before its damage arrives, in the same message)
    const b = player.body
    const d = Math.hypot(data.x - b.x, data.y - (b.y + 1), data.z - b.z)
    const near = clamp01(1 - (d - 2) / 14)
    feedback.kick = Math.max(feedback.kick, near)
    if (near > 0.05) controls.rumble(0.3 + 0.7 * near, 0.2 + 0.6 * near, 120 + 280 * near)
    sound.play('boom', { pos: at, near, kind: data.k, direct: !!data.direct })
  }

  /** The host gave you a gun: a full one from a pad, or a dropped one with what was left in it. */
  #gave(data) {
    if (data.to !== this.#myId) return
    this.game.player.arsenal.take(data.w, data.drop === undefined ? null : { mag: data.mg, reserve: data.rs })
    this.game.sound.play('pickup')
  }

  #over(data) {
    const won = this.#myTeam && data.win === teamIndex(this.#myTeam)
    this.game.sound.play('stinger', { won })
    // Team Deathmatch has no rounds: its one ending goes to the results (and "Victory" there).
    if (data.win >= 0 && this.game.match.view?.m?.md !== 'tdm') this.game.sound.announce(won ? 'round-won' : 'round-lost')
  }

  #results(data) {
    const mine = this.#myTeam && teamIndex(this.#myTeam)
    const won = this.#myTeam && data.sc[mine] > data.sc[1 - mine]
    if (won) setTimeout(() => this.game.sound.announce('victory'), 1400)
  }

  #announce(data) {
    if (!data.line) return
    if (data.line !== 'last-one-standing') return this.game.sound.announce(data.line)
    // One left on a team: that team hears "Last one standing", the other "One enemy remaining".
    const ours = data.team === this.#myTeam
    this.game.sound.announce(ours ? 'last-one-standing' : 'one-enemy-remaining')
    this.game.feedback.splash = { kind: 'banner', text: ours ? 'LAST ONE STANDING' : 'ONE ENEMY REMAINING', color: ours ? HUD.health : HUD.ink, t: 2 }
  }
}
