// Medals for the results screen, tallied from the host's 'kill' events (every copy sees them).
// Pure: no Babylon, no DOM.
//
//   const tally = new Tally()
//   tally.kill({ by, to, head, code, t })   t: seconds (any clock, only differences matter)
//   tally.medals(id)  → [{ id, name, count }]  (in display order)
//   tally.stats(id)   → { kills, deaths, heads, best }   best = longest streak in one life
//   tally.reset()

/** Kills this close together (seconds) chain into a multikill. */
export const MULTI_WINDOW = 4
const HEADHUNTER = 3 // headshot kills in a match
const UNTOUCHABLE = 3 // kills without dying

export const MEDALS = [
  { id: 'first-blood', name: 'First Blood' },
  { id: 'triple', name: 'Triple Kill' },
  { id: 'double', name: 'Double Kill' },
  { id: 'headhunter', name: 'Headhunter' },
  { id: 'grenadier', name: 'Grenadier' },
  { id: 'beatdown', name: 'Beat Down' },
  { id: 'untouchable', name: 'Untouchable' },
  { id: 'top', name: 'Top Fragger' }
]

/** One player's record for the medals. */
class Record {
  kills = 0
  deaths = 0
  heads = 0
  frags = 0
  melees = 0
  streak = 0 // kills this life
  best = 0 // longest streak
  chain = 0 // kills within MULTI_WINDOW of each other
  lastMedal = null
  lastKill = -Infinity
  doubles = 0
  triples = 0
}

export class Tally {
  #players = new Map() // id → Record
  #firstBlood = null

  #of(id) {
    if (!this.#players.has(id)) this.#players.set(id, new Record())
    return this.#players.get(id)
  }

  kill({ by, to, head = false, code = '', t = 0 }) {
    const victim = this.#of(to)
    victim.deaths++
    victim.streak = 0
    victim.chain = 0
    if (!by || by === to) return
    const k = this.#of(by)
    k.kills++
    k.streak++
    k.best = Math.max(k.best, k.streak)
    if (head) k.heads++
    if (code === 'frag') k.frags++
    if (code === 'melee') k.melees++
    k.chain = t - k.lastKill <= MULTI_WINDOW ? k.chain + 1 : 1
    k.lastKill = t
    // A triple replaces the double it grew out of, so a chain of 3 shows one Triple Kill.
    if (k.chain === 2) k.doubles++
    if (k.chain === 3) {
      k.triples++
      k.doubles--
    }
    // Show one award per kill. Match-only awards still wait for the final score.
    k.lastMedal = k.chain >= 4 ? 'multi' : k.chain === 3 ? 'triple' : k.chain === 2 ? 'double' :
      this.#firstBlood === null ? 'first-blood' : head && k.heads === HEADHUNTER ? 'headhunter' :
      code === 'frag' ? 'grenadier' : code === 'melee' ? 'beatdown' : null
    this.#firstBlood ??= by
    return k.chain
  }

  lastMedal(id) {
    return this.#players.get(id)?.lastMedal ?? null
  }

  stats(id) {
    const p = this.#of(id)
    return { kills: p.kills, deaths: p.deaths, heads: p.heads, best: p.best }
  }

  medals(id) {
    const p = this.#of(id)
    const top = Math.max(0, ...[...this.#players.values()].map((q) => q.kills))
    const count = {
      'first-blood': this.#firstBlood === id ? 1 : 0,
      triple: p.triples,
      double: p.doubles,
      headhunter: p.heads >= HEADHUNTER ? 1 : 0,
      grenadier: p.frags,
      beatdown: p.melees,
      untouchable: p.kills >= UNTOUCHABLE && p.deaths === 0 ? 1 : 0,
      top: p.kills > 0 && p.kills === top ? 1 : 0
    }
    return MEDALS.filter((m) => count[m.id] > 0).map((m) => ({ ...m, count: count[m.id] }))
  }

  reset() {
    this.#players = new Map()
    this.#firstBlood = null
  }
}
