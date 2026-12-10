// Pure motion helpers for the first-person view (no Babylon, so tests can run them).

/**
 * A critically damped spring toward a target, solved exactly, so it settles the same at 20 fps as
 * at 144 (a simple Euler step oscillates and lags when frames are long).
 */
export function spring(x, v, target, k, dt) {
  const w = Math.sqrt(k)
  const d = x - target
  const a = v + w * d
  const e = Math.exp(-w * dt)
  return [target + (d + a * dt) * e, (v - w * a * dt) * e]
}

/**
 * An underdamped spring (zeta < 1 overshoots a little, then settles), stepped in small sub-steps so
 * it behaves the same at any frame rate. Recoil uses it so a kick springs back past rest and settles,
 * which reads as weight; a critically damped return reads as a toy.
 */
export function wobble(x, v, target, k, zeta, dt) {
  const w = Math.sqrt(k)
  const n = Math.max(1, Math.ceil(dt * 480))
  const h = dt / n
  for (let i = 0; i < n; i++) {
    v += (-k * (x - target) - 2 * zeta * w * v) * h
    x += v * h
  }
  return [x, v]
}
