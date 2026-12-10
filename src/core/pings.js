// Pings: a living soldier marks the spot under their crosshair, and their team (only their team) sees
// it for a few seconds. Aimed at an enemy in view, it marks "enemy here" where that enemy stood.
//
//   your copy:   const aim = pingAim(eye, dir, enemies, map)     → { x, y, z, to? } | null (open sky)
//                net.event('ping', aim)
//   the host:    const board = new PingBoard()
//                board.add(soldier, data, players, map)           → the ping, or null when refused
//                board.tick(dt); board.rowsFor(team)              → what goes in each teammate's private view
//   every copy:  const tracker = new PingTracker()
//                tracker.sync(net.mine.pg, dt)                    → pings that just arrived (play the sound)
//                tracker.live                                     → [{ by, x, y, z, enemy, age }] to draw
import { TUNING } from './tuning.js'
import { traceShot } from './weapons.js'
import { clamp, clamp01 } from './math.js'

const BACK_OFF = 0.1 // metres a spot ping sits in front of the surface it landed on

/**
 * The spot under a crosshair: an enemy in the way (to: their id), else the first surface (or the floor)
 * within TUNING.ping.range. Null when there is nothing there to mark.
 */
export function pingAim(eye, dir, enemies, map) {
  const range = TUNING.ping.range
  const hit = traceShot(eye, dir, range, enemies, map)
  let t = hit.t
  if (!hit.id && !hit.wall) {
    // nothing solid: the floor, if they're looking down at it
    if (dir[1] >= -1e-3) return null
    t = -eye[1] / dir[1]
    if (t > range) return null
  }
  const d = hit.id ? t : Math.max(0, t - BACK_OFF)
  const at = { x: eye[0] + dir[0] * d, y: eye[1] + dir[1] * d, z: eye[2] + dir[2] * d }
  return hit.id ? { ...at, to: hit.id } : at
}

/** The host's pings: one per soldier at a time (a new one replaces their last), each for TUNING.ping.life seconds. */
export class PingBoard {
  constructor() {
    this.pings = new Map() // pinger's id → { n, by, team, x, y, z, enemy, foot, t }
    this.count = 0 // pings made this match (n tells a copy that a soldier's ping is a new one)
  }

  /**
   * A soldier's ping report, checked: they must be alive and off their cooldown (soldier.pingCd), and
   * the spot real and within reach. An enemy they name counts only if the host agrees that enemy is
   * alive and in their sight; otherwise it is a plain spot. Returns the ping, or null when refused.
   */
  add(s, data, players, map) {
    const P = TUNING.ping
    if (!s.alive || s.pingCd > 0 || !data) return null
    const eye = s.eye()
    let at = null
    let enemy = false
    let foot = null
    const q = data.to !== undefined ? players.get(data.to) : null
    if (q && q.alive && s.isEnemyOf(q)) {
      const chest = [q.body.x, q.body.y + TUNING.body.chest, q.body.z]
      if (!map || map.clear(eye, chest)) {
        at = chest
        enemy = true
        foot = [q.body.x, q.body.y, q.body.z]
      }
    }
    if (!at) {
      if (![data.x, data.y, data.z].every(Number.isFinite)) return null
      if (Math.hypot(data.x - eye[0], data.y - eye[1], data.z - eye[2]) > P.range + P.hostSlack) return null
      const [hx, hz] = map?.half ?? [Infinity, Infinity]
      at = [clamp(data.x, -hx, hx), Math.max(0, data.y), clamp(data.z, -hz, hz)]
    }
    s.pingCd = P.cooldown
    const ping = { n: ++this.count, by: s.id, team: s.team, x: at[0], y: at[1], z: at[2], enemy, foot, t: P.life }
    this.pings.set(s.id, ping)
    return ping
  }

  tick(dt) {
    for (const [id, p] of this.pings) {
      p.t -= dt
      if (p.t <= 0) this.pings.delete(id)
    }
  }

  clear() {
    this.pings.clear()
  }

  /** One team's live pings as wire rows (wire.js, net.mine.pg): { [pinger's id]: { n, x, y, z, e } }. */
  rowsFor(team) {
    const rows = {}
    for (const p of this.pings.values()) if (p.team === team) rows[p.by] = { n: p.n, x: p.x, y: p.y, z: p.z, e: p.enemy ? 1 : 0 }
    return rows
  }
}

/** A copy's side: which of the host's pings are showing, and how long each has been up. */
export class PingTracker {
  constructor() {
    this.seen = new Map() // pinger's id → { n, by, x, y, z, enemy, age }
  }

  reset() {
    this.seen.clear()
  }

  /** Each frame, with the rows the host sent this copy. Returns the pings that are new this frame. */
  sync(rows = {}, dt = 0) {
    const fresh = []
    for (const [by, row] of Object.entries(rows ?? {})) {
      const have = this.seen.get(by)
      if (have?.n === row.n) continue
      const ping = { n: row.n, by, x: row.x, y: row.y, z: row.z, enemy: !!row.e, age: 0 }
      this.seen.set(by, ping)
      fresh.push(ping)
    }
    for (const [by, p] of this.seen) {
      if (!rows?.[by]) this.seen.delete(by)
      else if (!fresh.includes(p)) p.age += dt
    }
    return fresh
  }

  /** The pings to draw (one the host is late taking down stops showing at the end of its life). */
  get live() {
    return [...this.seen.values()].filter((p) => p.age < TUNING.ping.life)
  }
}

/** How solid a ping's marker is at an age: full, then fading out over the last TUNING.ping.fade seconds. */
export const pingAlpha = (age) => clamp01((TUNING.ping.life - age) / TUNING.ping.fade)
