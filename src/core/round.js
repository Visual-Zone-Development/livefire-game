// The round flow from DESIGN.md. Pure: the host's sim feeds it who's alive and who scored.
//
// Breakout: pre-round countdown → live (one life each, 2:00) → round over → next round, until a
// team has won enough rounds → results.
// Team Deathmatch: countdown → live (respawns; every kill of an enemy is a point) → over when a team
// reaches the kill limit or the clock runs out → results.
//
//   const match = new Match(rules)      rules: matchRules() (rules.js); none is Breakout's defaults
//   const what = match.tick(dt, { alive: [red, blue], totals: [redShield+Health, blue…], dealt: [red, blue] })
//   what: null | 'live' | 'over' | 'next' | 'results'   (match.winner: 0 red, 1 blue, -1 draw; match.why)
//   match.kill(team)                    Team Deathmatch: a point for that team (0 red, 1 blue)
import { TUNING } from './tuning.js'
import { matchRules } from './rules.js'

/**
 * Who wins when the clock runs out: more players alive, then more shield + health, then more damage
 * dealt this round (pass 9: so a cagey round still has a winner), else a draw (-1).
 */
export function timeUpWinner(alive, totals, dealt = [0, 0]) {
  if (alive[0] !== alive[1]) return alive[0] > alive[1] ? 0 : 1
  if (Math.round(totals[0]) !== Math.round(totals[1])) return totals[0] > totals[1] ? 0 : 1
  if (Math.round(dealt[0]) !== Math.round(dealt[1])) return dealt[0] > dealt[1] ? 0 : 1
  return -1
}

/** Why the clock's winner won, for the round-over splash. */
function timeUpWhy(win, alive, totals) {
  if (win === -1) return 'time, dead even'
  if (alive[0] !== alive[1]) return 'time, more players alive'
  if (Math.round(totals[0]) !== Math.round(totals[1])) return 'time, more shield and health left'
  return 'time, more damage dealt'
}

export class Match {
  constructor(rules = matchRules()) {
    this.rules = rules // { mode, scoreLimit, timeLimit, respawn }
    this.tdm = rules.mode === 'tdm'
    this.phase = 'pre' // 'pre' | 'live' | 'over' | 'results'
    this.timeLeft = TUNING.round.preTime // seconds left in this phase
    this.round = 1
    this.score = [0, 0] // [red, blue]: rounds won, or kills in Team Deathmatch
    this.winner = -1 // of the round just over: 0 red, 1 blue, -1 draw
    this.why = '' // how it ended, for the round-over splash
    this.liveFor = 0 // seconds since the round went live
  }

  /** Move the match on; returns what just happened, if anything. */
  tick(dt, { alive, totals, dealt }) {
    this.timeLeft -= dt
    if (this.phase === 'pre') return this.#tickPre()
    if (this.phase === 'live') return this.tdm ? this.#tickDeathmatch(dt) : this.#tickLive(dt, alive, totals, dealt)
    if (this.phase === 'over') return this.#tickOver()
    return null
  }

  /** Match point, per team: [red, blue] one round from winning (never in Team Deathmatch). */
  get matchPoint() {
    return this.score.map((s) => !this.tdm && s === this.rules.scoreLimit - 1)
  }

  /** Team Deathmatch: a kill of an enemy scores for the killer's team (0 red, 1 blue) while the match is live. */
  kill(team) {
    if (this.tdm && this.phase === 'live') this.score[team]++
  }

  #tickPre() {
    if (this.timeLeft > 0) return null
    this.phase = 'live'
    this.timeLeft = this.rules.timeLimit
    this.liveFor = 0
    return 'live'
  }

  #tickLive(dt, alive, totals, dealt) {
    this.liveFor += dt
    let win = null
    if (alive[0] === 0 || alive[1] === 0) {
      win = alive[0] === 0 && alive[1] === 0 ? -1 : alive[0] === 0 ? 1 : 0
      this.why = win === -1 ? 'both teams eliminated' : 'elimination'
    } else if (this.timeLeft <= 0) {
      win = timeUpWinner(alive, totals, dealt)
      this.why = timeUpWhy(win, alive, totals)
    }
    if (win === null) return null
    this.winner = win
    if (win >= 0) this.score[win]++
    this.phase = 'over'
    this.timeLeft = TUNING.round.overTime
    return 'over'
  }

  /** Team Deathmatch: over when a team reaches the kill limit, or on time with the lead (level is a draw). */
  #tickDeathmatch(dt) {
    this.liveFor += dt
    const [red, blue] = this.score
    const reached = Math.max(red, blue) >= this.rules.scoreLimit
    if (!reached && this.timeLeft > 0) return null
    this.winner = red === blue ? -1 : red > blue ? 0 : 1
    this.why = reached ? 'kill limit' : this.winner === -1 ? 'time, kills level' : 'time, more kills'
    this.phase = 'over'
    this.timeLeft = TUNING.round.overTime
    return 'over'
  }

  #tickOver() {
    if (this.timeLeft > 0) return null
    if (this.tdm || Math.max(...this.score) >= this.rules.scoreLimit) {
      this.phase = 'results'
      this.timeLeft = 0
      return 'results'
    }
    this.round++
    this.phase = 'pre'
    this.timeLeft = TUNING.round.preTime
    this.winner = -1
    this.why = ''
    return 'next'
  }
}
