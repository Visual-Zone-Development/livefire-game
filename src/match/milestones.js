// Team Deathmatch's milestones: a team five kills from winning, and the final minute. Each is called
// once a match, one at a time, in a short line by the score (hud/milestone.js). Every copy works them
// out from the score and clock the host already sends, so there is nothing new on the wire.
//
//   milestones.update(view.m, dt)   each frame of a running match
//   milestones.now                  the one showing: { id: 'limit', team: 0 red | 1 blue, t } | { id: 'time', t } | null

export const MILESTONE = { kills: 5, seconds: 60, show: 3 } // kills from the limit, seconds on the clock, seconds each shows

export class Milestones {
  constructor() {
    this.#clear()
  }

  #clear() {
    this.now = null
    this.waiting = []
    this.passed = null // which are behind us: [red, blue, the clock]; null until the match is live
  }

  update(m, dt) {
    if (m?.md !== 'tdm' || m.ph !== 'live') return this.#clear()
    const at = [...m.sc.map((kills) => m.lim - kills <= MILESTONE.kills), m.t <= MILESTONE.seconds]
    this.passed ??= at // joined late: what happened before you came isn't news
    if (at[2] && !this.passed[2]) this.waiting.unshift({ id: 'time', t: MILESTONE.show }) // first in line: it names a time
    for (const team of [0, 1]) if (at[team] && !this.passed[team]) this.waiting.push({ id: 'limit', team, t: MILESTONE.show })
    this.passed = at
    if (this.now && (this.now.t -= dt) <= 0) this.now = null
    this.now ??= this.waiting.shift() ?? null
  }
}
