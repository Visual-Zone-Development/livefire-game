// How many sounds play at once (SOUND.md: at most 32). Each positioned sound (one Mixer.out panner
// with its layers) is one voice; it lasts until its last layer ends. Voices are counted by when they
// end, not by onended callbacks, so a voice can never leak and hold a slot for good.
//
//   const v = new VoiceBudget()
//   const id = v.take(now, distance)   a voice id, or -1 when the budget is full and it isn't close
//   v.hold(id, until)                  a layer of it runs to this time (ctx seconds)
//   v.live(now)                        how many are playing

export const SOUND_LIMITS = {
  voices: 32, // positioned sounds at once
  minHold: 0.15, // seconds a voice counts for before its layers say how long they are
  alwaysWithin: 8, // metres: a sound this close plays even over the cap (a fight on top of you is never silent)
  hrtfWithin: 25 // metres: nearer sounds use HRTF (true 3D), further ones the much cheaper equal-power pan
}

export class VoiceBudget {
  constructor(max = SOUND_LIMITS.voices) {
    this.max = max
    this.voices = [] // { id, end }
    this.nextId = 1
  }

  /** Remote automatic fire must leave room for impacts, footsteps and blasts.
   * Reserve a few extra slots for nearby opponents before dropping their shots too.
   * The local weapon bypasses positioned voices entirely. */
  takeGun(now, dist) {
    this.#expire(now)
    const reserve = dist <= SOUND_LIMITS.alwaysWithin ? 6 : 12
    if (this.voices.length >= this.max - reserve) return -1
    return this.#add(now)
  }

  /** A slot for a new sound at this distance, or -1 when the budget is full and it isn't close. */
  take(now, dist = 0, reserve = 0) {
    this.#expire(now)
    if (this.voices.length >= this.max - reserve && dist > SOUND_LIMITS.alwaysWithin) return -1
    return this.#add(now)
  }

  #add(now) {
    const id = this.nextId++
    this.voices.push({ id, end: now + SOUND_LIMITS.minHold })
    return id
  }

  /** A layer of voice id plays until `until`. */
  hold(id, until) {
    const v = this.voices.find((v) => v.id === id)
    if (v && until > v.end) v.end = until
  }

  // take() already expired stale voices for the sound being mixed.
  get crowded() { return this.voices.length >= 10 }

  live(now) {
    this.#expire(now)
    return this.voices.length
  }

  #expire(now) {
    this.voices = this.voices.filter((v) => v.end > now)
  }
}
