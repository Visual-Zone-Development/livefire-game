import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spring, wobble } from '../src/render/spring.js'

function settle(fps, k, seconds) {
  let x = 1, v = 0
  const dt = 1 / fps
  let peak = 0
  for (let t = 0; t < seconds; t += dt) {
    ;[x, v] = spring(x, v, 0, k, dt)
    peak = Math.max(peak, -x) // any overshoot past the target
  }
  return { x, peak }
}

test('the view springs settle at low frame rates as well as high ones', () => {
  for (const fps of [15, 20, 30, 60, 144]) {
    const { x, peak } = settle(fps, 420, 0.4)
    assert.ok(Math.abs(x) < 0.01, `${fps} fps: settled to ${x.toFixed(4)}`)
    assert.ok(peak < 1e-9, `${fps} fps: no overshoot (${peak})`)
  }
})

test('a spring lands in the same place whatever the frame rate', () => {
  const a = settle(20, 160, 0.1).x
  const b = settle(200, 160, 0.1).x
  assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`)
})

function kick(fps, seconds) {
  let x = 0, v = 1 // a recoil impulse
  const dt = 1 / fps
  let low = 0
  for (let t = 0; t < seconds; t += dt) {
    ;[x, v] = wobble(x, v, 0, 380, 0.5, dt)
    low = Math.min(low, x)
  }
  return { x, low }
}

test('a recoil kick springs back a little past rest, then settles', () => {
  const { x, low } = kick(60, 1.5)
  assert.ok(low < 0, 'it overshoots below rest')
  assert.ok(Math.abs(x) < 1e-3, 'and has settled after 1.5 s')
})

test('the recoil spring settles the same at 30 and 144 fps', () => {
  const a = kick(30, 0.12), b = kick(144, 0.12)
  assert.ok(Math.abs(a.x - b.x) < 0.004, `${a.x} vs ${b.x}`)
})
