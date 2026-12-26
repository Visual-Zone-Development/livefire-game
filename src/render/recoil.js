// Visual recoil only. A new trigger group starts with a firm shoulder impact,
// then the support hand resists the climb. No randomness enters the camera.
import { FEEL } from '../core/tuning.js'
import { spring, wobble } from './spring.js'

// Signed lateral torque, paired with the opposite roll at the wrist.
// The automatic pattern sums to zero over a full cycle.
const torque = {
  smg: [0.34, 0.52, 0.12, -0.48, -0.61, -0.21, 0.19, 0.13],
  carbine: [0.45, -0.65, 0.2],
  ranger: [0.5, -0.38, 0.22, -0.34],
  anvil: [0.3, -0.42, 0.5, -0.24, 0.16, -0.36, 0.38, -0.32], // it bucks side to side, never far
  sidearm: [0.58, -0.32, 0.25, -0.51],
  scattergun: [-0.56],
  longshot: [0.48],
  hammer: [0.36]
}

export class Recoil {
  // Camera pitch/yaw, stock travel, barrel pitch, roll, sideways travel.
  offset = [0, 0, 0, 0, 0, 0]
  velocity = [0, 0, 0, 0, 0, 0]
  round = 0

  exchange() {
    // Let camera motion finish while the next weapon comes up at rest.
    this.offset.fill(0, 2)
    this.velocity.fill(0, 2)
    this.round = 0
  }

  fire(code, age) {
    const r = FEEL.recoil[code] ?? FEEL.recoil.smg
    const pattern = torque[code] ?? torque.smg
    const rapid = code === 'smg' || code === 'carbine' || code === 'anvil'
    if (age < 0 || age > (rapid ? 0.135 : 0.3)) this.round = 0
    const turn = pattern[this.round % pattern.length]
    const power = !rapid ? 1 : this.round === 0 ? 1.23 : this.round === 1 ? 1 : 0.86
    this.round++
    const v = this.velocity
    v[0] += 60 * r.kick[0] * power
    v[1] += 60 * r.kick[1] * turn
    v[2] += 60 * r.kick[2] * power
    v[3] += 60 * r.kick[3] * power
    v[4] -= 60 * r.roll * turn
    v[5] += 60 * r.side * turn
    return r.shake * Math.min(1, power)
  }

  step(dt, code) {
    const r = FEEL.recoil[code] ?? FEEL.recoil.smg
    const K = FEEL.springs
    const x = this.offset, v = this.velocity
    for (let i = 0; i < 3; i++) {
      const k = i < 2 ? K.view : r.pushSpring ?? K.push
      ;[x[i], v[i]] = spring(x[i], v[i], 0, k, dt)
    }
    for (let i = 3; i < 6; i++) {
      ;[x[i], v[i]] = wobble(x[i], v[i], 0, r.gunSpring ?? K.gun, FEEL.gunWobble, dt)
    }
  }
}
