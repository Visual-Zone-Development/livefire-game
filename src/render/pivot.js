// Feet that step when a soldier turns on the spot (pure: no Babylon). A clip can't do this: its steps
// are made for one angle, and its planted foot slides when the body turns by any other. Here each
// foot stays where it is on the floor while the body turns over it, and once it falls behind where
// the stance (the clip) wants it, it lifts and swings there on a low arc, one foot at a time.
// soldier-rig.js bends the legs to the answer with the same two-bone IK it uses on ramps.
//
//   const pivot = new Pivot()
//   pivot.step([[x, z], [x, z]], dt) → [{ x, z, lift, planted }, …]   (left foot, right foot; world metres)
//     the input is where the clip puts each foot this frame; lift is how far that foot is off the floor
//   pivot.reset()   let the feet go back to the clip (moving, jumping, dead)

export const PIVOT = {
  behind: 0.07, // metres a planted foot may fall behind where the stance wants it before it steps
  settle: 0.01, // …and once the body has stopped turning, a foot this far off steps home
  stepTime: 0.16, // seconds a step takes, lift to plant
  lift: 0.07, // metres a stepping foot rises at the top of its arc
  gap: 0.03, // seconds after one foot plants before the other may lift
  stride: 0.3 // metres a foot may ever be behind the stance: past this it is dragged (a very quick turn)
}

const smooth = (t) => t * t * (3 - 2 * t)
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])

export class Pivot {
  constructor() {
    this.at = [null, null] // where each planted foot is on the floor, [x, z] (null: not placed yet)
    this.swing = [null, null] // a step in progress: { from: [x, z], t }
    this.since = Infinity // seconds since a foot last planted
    this.last = null // last frame's wanted feet, to tell when the body has stopped turning
  }

  reset() {
    this.at = [null, null]
    this.swing = [null, null]
    this.since = Infinity
    this.last = null
  }

  step(want, dt) {
    this.since += dt
    const turning = !this.last || [0, 1].some((f) => dist(want[f], this.last[f]) > 1e-4)
    this.last = want.map((w) => [...w])
    // a foot not placed yet starts where the clip has it
    for (let f = 0; f < 2; f++) if (!this.at[f] && !this.swing[f]) this.at[f] = [...want[f]]
    // start a step: the foot furthest behind, if the other is on the floor and has been a moment
    if (!this.swing[0] && !this.swing[1] && this.since >= PIVOT.gap) {
      const behind = [0, 1].map((f) => dist(this.at[f], want[f]))
      const f = behind[0] >= behind[1] ? 0 : 1
      if (behind[f] > (turning ? PIVOT.behind : PIVOT.settle)) {
        this.swing[f] = { from: this.at[f], t: 0 }
        this.at[f] = null
      }
    }
    return [0, 1].map((f) => {
      const s = this.swing[f]
      if (s) {
        s.t += dt
        const k = Math.min(1, s.t / PIVOT.stepTime)
        const e = smooth(k)
        // toward where the stance wants it now, so it lands there even while the body still turns
        const p = this.#within([s.from[0] + (want[f][0] - s.from[0]) * e, s.from[1] + (want[f][1] - s.from[1]) * e], want[f])
        if (k < 1) return { x: p[0], z: p[1], lift: PIVOT.lift * Math.sin(Math.PI * k), planted: false }
        this.swing[f] = null
        this.at[f] = p
        this.since = 0
      }
      this.at[f] = this.#within(this.at[f], want[f])
      return { x: this.at[f][0], z: this.at[f][1], lift: 0, planted: true }
    })
  }

  /** A point no further than a stride from where the stance wants it. */
  #within(p, w) {
    const d = dist(p, w)
    if (d <= PIVOT.stride) return p
    const k = PIVOT.stride / d
    return [w[0] + (p[0] - w[0]) * k, w[1] + (p[1] - w[1]) * k]
  }
}
