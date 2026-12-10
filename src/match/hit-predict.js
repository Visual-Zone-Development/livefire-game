// Your hits, shown the moment you fire instead of a round trip later (as Halo does): your own copy traces
// the shot, so it already knows whom it hit; this says whether that hit lands on their shield, breaks
// it, or goes into health, and keeps a note so the host's confirmation ('hit') upgrades the marker
// (a kill) rather than playing it a second time.
//
//   const p = new HitPredictor()
//   const guess = p.shot(id, row, dmg, { code, shieldMult, head, n, now })   → { marker, flash } or null
//   const was = p.claim(to, code, now)                          → the guess the host just confirmed, or null
//
// marker: 'shield' | 'pop' | 'health' (a kill is only ever the host's word). flash: what the target's
// body shows ('shield' | 'pop' | 'health' | 'head').
import { TUNING } from '../core/tuning.js'

export class HitPredictor {
  constructor() {
    this.ledger = new Map() // id → { sh, t }: what your own recent shots have left of their shield
    this.pending = [] // { to, code, marker, at, left }: guesses the host hasn't confirmed yet
  }

  reset() {
    this.ledger.clear()
    this.pending = []
  }

  /**
   * One shot of yours on someone (a Scattergun blast's pellets on them added up: n pellets, dmg in all).
   * row: their soldier row from the host (sh, iv). Returns the guess, or null when it would show nothing
   * (a spawn shield takes the lot).
   */
  shot(id, row, dmg, { code = '', shieldMult = 1, head = false, n = 1, now = 0 } = {}) {
    if (!row || row.iv) return null
    // The wire's shield lags behind your shots (and is rounded up): within a moment of your last hit
    // on them, what your hits have left is the better guess.
    const base = this.shieldLeft(id, row, now)
    let marker
    if (base > 0) {
      const left = base - dmg * shieldMult
      marker = left <= 0 ? 'pop' : 'shield'
      this.ledger.set(id, { sh: Math.max(0, left), t: now })
    } else {
      marker = 'health'
      this.ledger.set(id, { sh: 0, t: now })
    }
    const flash = marker === 'health' && head ? 'head' : marker
    this.pending.push({ to: id, code, marker, at: now, left: n })
    this.#forget(now)
    return { marker, flash }
  }

  /** What's left of someone's shield, as best you know: your own recent hits, or the host's number. */
  shieldLeft(id, row, now) {
    const note = this.ledger.get(id)
    const sh = row?.sh ?? 0
    return note && now - note.t <= TUNING.hitFeel.ledgerTime ? Math.min(note.sh, sh) : sh
  }

  /** The host confirmed one hit of yours: the guess it belongs to (a blast's pellets share one), or null. */
  claim(to, code, now) {
    this.#forget(now)
    const g = this.pending.find((p) => p.to === to && p.code === code && p.left > 0)
    if (!g) return null
    g.left--
    return g
  }

  #forget(now) {
    const W = TUNING.hitFeel.confirmWindow
    this.pending = this.pending.filter((p) => p.left > 0 && now - p.at <= W)
  }
}
