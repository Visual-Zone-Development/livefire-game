import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Pivot, PIVOT } from '../src/render/pivot.js'

// A soldier turning on the spot: its stance puts the feet either side of it, a little apart, and the
// whole stance turns with the body. Where the stance wants each foot (world x, z) at a yaw:
const STANCE = [[-0.14, 0.09], [0.14, -0.05]] // left foot a little forward
const want = (yaw, at = [0, 0]) =>
  STANCE.map(([x, z]) => [at[0] + x * Math.cos(yaw) + z * Math.sin(yaw), at[1] - x * Math.sin(yaw) + z * Math.cos(yaw)])
const smooth = (t) => t * t * (3 - 2 * t)
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** Turn `by` radians over `secs`, then hold a second; every frame's answer and the wanted feet. */
function turn(by, secs, dt = 1 / 60) {
  const pivot = new Pivot()
  const frames = []
  for (let t = 0; t < secs + 1; t += dt) {
    const yaw = by * smooth(Math.min(1, t / secs))
    const w = want(yaw)
    frames.push({ feet: pivot.step(w, dt), want: w })
  }
  return frames
}

test('a planted foot stays where it is on the floor while the body turns over it', () => {
  const frames = turn(Math.PI / 2, 0.35)
  for (let i = 1; i < frames.length; i++) {
    for (let f = 0; f < 2; f++) {
      const was = frames[i - 1].feet[f], now = frames[i].feet[f]
      if (was.planted && now.planted) assert.ok(gap([was.x, was.z], [now.x, now.z]) < 1e-9, `foot ${f} slid at frame ${i}`)
    }
  }
})

test('the feet step one at a time, never higher than the lift, and do step on a quarter turn', () => {
  for (const [by, secs] of [[Math.PI / 4, 0.3], [Math.PI / 2, 0.35], [Math.PI, 0.5]]) {
    const frames = turn(by, secs)
    let steps = 0
    for (let i = 0; i < frames.length; i++) {
      const [a, b] = frames[i].feet
      assert.ok(a.planted || b.planted, `both feet off the floor at frame ${i} of a ${((by * 180) / Math.PI).toFixed(0)}° turn`)
      for (const f of [a, b]) assert.ok(f.lift >= 0 && f.lift <= PIVOT.lift + 1e-9)
      if (i && frames[i - 1].feet.some((f) => f.planted) && frames[i].feet.some((f, k) => !f.planted && frames[i - 1].feet[k].planted)) steps++
    }
    if (by >= Math.PI / 2) assert.ok(steps >= 2, `a ${((by * 180) / Math.PI).toFixed(0)}° turn takes at least two steps (${steps})`)
  }
})

test('after the turn both feet land where the stance wants them (within a centimetre), on the floor', () => {
  for (const by of [Math.PI / 4, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const frames = turn(by, 0.5)
    const last = frames.at(-1)
    for (let f = 0; f < 2; f++) {
      assert.ok(gap([last.feet[f].x, last.feet[f].z], last.want[f]) <= PIVOT.settle + 1e-9, `foot ${f} home after ${by.toFixed(2)}`)
      assert.ok(last.feet[f].planted && last.feet[f].lift === 0)
    }
  }
})

test('standing still, the feet are simply where the clip puts them', () => {
  const pivot = new Pivot()
  for (let i = 0; i < 30; i++) {
    const w = want(0.3)
    const feet = pivot.step(w, 1 / 60)
    feet.forEach((f, k) => assert.ok(gap([f.x, f.z], w[k]) < 1e-9 && f.planted))
  }
})

test('a foot never falls further behind the stance than a stride, however quick the turn', () => {
  const frames = turn(Math.PI, 0.3)
  for (const fr of frames) for (let f = 0; f < 2; f++) assert.ok(gap([fr.feet[f].x, fr.feet[f].z], fr.want[f]) <= PIVOT.stride + 1e-9)
})
