// One soldier in a match, as the host's sim keeps it: their body, shields and guns, their score,
// and what the other copies need to see them (shots fired, throws, swings, reloads).
//
//   const s = new Soldier({ id, team, bot, name })
//   s.respawn(spot, yaw)   whole again at a spawn point, with the starting guns and grenades
//   s.view()               the plain shape the traces, melee and bots work with
import { TUNING, LOADOUT, WEAPONS } from './tuning.js'
import { Body } from './body.js'
import { Vitals } from './vitals.js'
import { Arsenal } from './weapons.js'

export class Soldier {
  constructor({ id, team, bot = false, name = '' }) {
    this.id = id
    this.team = team // 'red' | 'blue'
    this.bot = bot
    this.name = name
    this.brain = null // a BotBrain while a bot plays this soldier (bots.js)

    this.body = new Body()
    this.vitals = new Vitals()
    this.arsenal = new Arsenal()
    this.grenades = TUNING.grenade.perRound
    this.meleeCd = 0 // seconds until they can swing again
    this.rocketCd = 0 // seconds until the host takes another rocket from them (the Hammer's fire rate, give or take lag)
    this.pingCd = 0 // seconds until they can ping again
    this.deadT = 0 // seconds since they died (0 while alive)
    this.life = 0 // how many times they have been stood at a spawn: their copy echoes it (wire.js lf)
    this.guardT = 0 // seconds of spawn shield left (Team Deathmatch): nothing hurts them until it runs out
    this.respawnIn = 0 // seconds until they stand again (Team Deathmatch, while dead)
    this.diedAt = null // [x, y, z] where they last died

    // Counters every copy watches to play what this soldier does, and the score.
    this.weapon = LOADOUT[0] // code of the gun in their hands
    this.ammo = null // a human's report of that gun's { mag, reserve } (their copy owns their guns); null for a bot
    this.reloading = false
    this.shotsFired = 0
    this.throws = 0
    this.windups = 0 // throws started: the arm goes back now, the grenade leaves TUNING.grenade.windup later
    this.throwT = 0 // seconds until a bot's wound-up throw leaves the hand (0: none)
    this.melees = 0
    this.kills = 0
    this.deaths = 0

    this.input = {} // a human's last report (their copy moves them, net.inputs)

    // Shooting Range targets
    this.dummy = false
    this.post = null // where a dummy stands: { x, y, z, walk }
    this.downT = 0 // seconds a range target has been down
  }

  get alive() {
    return this.vitals.alive
  }
  eye() {
    return this.body.eye()
  }
  isEnemyOf(other) {
    return other.team !== this.team
  }

  /** Whole again at a spawn point, with the starting guns and grenades. */
  respawn(spot, yaw) {
    this.body.place(spot.x, spot.y, spot.z, yaw)
    this.vitals = new Vitals()
    this.arsenal = new Arsenal()
    this.grenades = TUNING.grenade.perRound
    this.weapon = LOADOUT[0]
    this.ammo = null
    this.life++
    this.guardT = 0
    this.respawnIn = 0
    this.throwT = 0
  }

  /**
   * The gun in their hands and what's left in it: { w, mag, reserve }. A bot's is its arsenal's; a
   * human's is what their copy last reported (full if it hasn't said), held to what the gun can carry.
   */
  heldGun() {
    if (this.bot) {
      const w = this.arsenal.current
      return { w: w.code, mag: w.mag, reserve: w.reserve }
    }
    const d = WEAPONS[this.weapon] ?? WEAPONS[LOADOUT[0]]
    const held = (v, max) => Math.max(0, Math.min(max, Math.floor(v ?? max)))
    return { w: WEAPONS[this.weapon] ? this.weapon : LOADOUT[0], mag: held(this.ammo?.mag, d.mag), reserve: held(this.ammo?.reserve, d.reserve) }
  }

  /**
   * The plain shape traces, melee, grenades and bots work with: where they stand and how low, and what
   * anyone could see or hear of them (a shield flickering when it's down, gunfire).
   */
  view() {
    const b = this.body
    return { id: this.id, team: this.team, alive: this.alive, x: b.x, y: b.y, z: b.z, yaw: b.yaw, crouch: b.crouch, slide: b.slideT > 0, shield: this.vitals.shield, shotsFired: this.shotsFired, guard: this.guardT > 0 }
  }
}
