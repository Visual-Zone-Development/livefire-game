// The announcer's queue: one line at a time, so two calls in the same moment (the round ending as the
// last enemy dies) play one after the other instead of over each other. Lines asked for in the
// same frame start in rank order; a line still waiting after maxWait seconds is dropped, so old
// news never plays late. No audio here: sound.js gives it a clock, a player and line lengths.
//
//   const q = new Announcer({ play: (line) => seconds | 0 })
//   q.say('round-won', now)
//   q.update(now)          each frame; starts the next line once the last one (and the gap) is done

/** Which line goes first when several arrive together (higher first; unlisted lines are 1). */
export const RANK = {
  'last-one-standing': 3,
  'one-enemy-remaining': 3,
  'round-won': 2,
  'round-lost': 2,
  victory: 1
}

export class Announcer {
  #busyUntil = -Infinity
  #queue = [] // { line, at, n }
  #n = 0

  /** play(line) starts a line and returns its length in seconds. gap: silence between lines. */
  constructor({ play, gap = 0.25, maxWait = 3 }) {
    Object.assign(this, { play, gap, maxWait })
  }

  say(line, now) {
    if (!line || this.#queue.some((q) => q.line === line)) return
    this.#queue.push({ line, at: now, n: this.#n++ })
  }

  /** Each frame: drops stale lines, starts the next once the last (and the gap) is done; returns it. */
  update(now) {
    this.#queue = this.#queue.filter((q) => now - q.at <= this.maxWait)
    if (!this.#queue.length || now < this.#busyUntil) return null
    this.#queue.sort((a, b) => (RANK[b.line] ?? 1) - (RANK[a.line] ?? 1) || a.n - b.n)
    const next = this.#queue.shift()
    const length = this.play(next.line) || 0
    this.#busyUntil = now + length + this.gap
    return next.line
  }

  get waiting() {
    return this.#queue.map((q) => q.line)
  }
}
