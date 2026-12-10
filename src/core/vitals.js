// Shields and health. Shields recharge after a pause without damage, sprinting holds the recharge,
// and health never comes back within a round.
//
//   const v = new Vitals()
//   v.hurt(15, { head: true, rule: 'kill' })  → { toShield, toHealth, shieldBroke, killed, head }
//   v.tick(dt, { sprinting })                  → 'held' | 'charging' | 'waiting' | 'full' | 'dead'
import { TUNING } from './tuning.js'

/**
 * Where a shield is in its recharge: 'full', 'held' (sprinting holds it: the twist), 'waiting' out the
 * delay since the last hit, or 'charging'. The host's rule; every copy uses it for its own HUD.
 */
export function regenPhase(shield, since, sprinting) {
  if (shield >= TUNING.vitals.shield) return 'full'
  if (sprinting) return 'held'
  return since < TUNING.vitals.regenDelay ? 'waiting' : 'charging'
}

/** Seconds since the last hit, moved on by dt: the delay only counts down while the shield can recharge. */
export const advanceRegenClock = (since, dt, shield, sprinting) => (shield >= TUNING.vitals.shield || sprinting ? since : since + dt)

export class Vitals {
  constructor() {
    this.shield = TUNING.vitals.shield
    this.health = TUNING.vitals.health
    this.since = 999 // seconds since the last hit, counted only while the shield can recharge
    this.alive = true
  }

  /** Shield plus health: what it still takes to kill. */
  get total() {
    return this.shield + this.health
  }

  /**
   * Take a hit. rule: the weapon's headshot rule. 'kill' kills an unshielded target with a headshot
   * (Sidearm, Carbine); 'always' kills with any headshot (Longshot); null means headshots are body shots.
   * shieldMult: how much harder it hits shields (the SMG strips them); what's left of the hit once the
   * shield is gone reaches health at its plain damage.
   */
  hurt(dmg, { head = false, rule = null, shieldMult = 1 } = {}) {
    const res = { toShield: 0, toHealth: 0, shieldBroke: false, killed: false, head }
    if (!this.alive || dmg <= 0) return res
    const hadShield = this.shield > 0
    if (head && (rule === 'always' || (rule === 'kill' && !hadShield))) {
      res.toShield = this.shield
      res.toHealth = this.health
      this.shield = 0
      this.health = 0
    } else {
      res.toShield = Math.min(this.shield, dmg * shieldMult)
      this.shield -= res.toShield
      res.toHealth = Math.min(this.health, dmg - res.toShield / shieldMult)
      this.health -= res.toHealth
    }
    this.since = 0
    res.shieldBroke = hadShield && this.shield <= 0
    if (this.health <= 0) {
      this.alive = false
      res.killed = true
    }
    return res
  }

  /** Recharge the shield for one frame; returns where the recharge is. */
  tick(dt, { sprinting = false } = {}) {
    if (!this.alive) return 'dead'
    this.since = advanceRegenClock(this.since, dt, this.shield, sprinting)
    const phase = regenPhase(this.shield, this.since, sprinting)
    if (phase === 'charging') this.shield = Math.min(TUNING.vitals.shield, this.shield + TUNING.vitals.shieldRegen * dt)
    return phase
  }
}
