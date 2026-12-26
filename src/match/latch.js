// A button you can hold or toggle, by a setting. Pure: no DOM, no kit input.
//
//   const latch = new Latch()
//   latch.tick(down, toggle)   once a frame → whether what it does is on
//   latch.release()            let go of a toggle (you died, jumped, took a hit…)
export class Latch {
  constructor() {
    this.on = false
    this.was = false // the button was down last frame
    this.pressed = false // it went down this frame
  }

  /** Held: on while the button is down. Toggled: each press turns it on or off. */
  tick(down, toggle) {
    this.pressed = down && !this.was
    this.was = down
    if (!toggle) this.on = down
    else if (this.pressed) this.on = !this.on
    return this.on
  }

  release() {
    this.on = false
  }
}
