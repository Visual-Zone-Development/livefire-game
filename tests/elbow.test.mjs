import { test } from 'node:test'
import assert from 'node:assert/strict'
import { elbowPole, shoulderShare, SHOULDER } from '../src/render/elbow.js'

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const unit = (v) => v.map((x) => x / Math.hypot(...v))
// Reaches a soldier facing +z makes: the support hand forward and across to the fore-grip, the trigger
// hand forward to the grip, at level aim and aiming 45° up and down.
const REACHES = { left: [[0.35, -0.1, 0.9], [0.3, 0.6, 0.7], [0.3, -0.7, 0.6]], right: [[-0.1, -0.2, 0.9], [-0.1, 0.5, 0.8], [-0.1, -0.8, 0.5]] }

test('a soldier holding a gun bends both elbows below the gun and out to their own side, never across the chest', () => {
  for (const side of ['left', 'right']) for (const r of REACHES[side]) {
    const u = unit(r)
    const p = elbowPole(side, u, 0)
    assert.ok(Math.abs(Math.hypot(...p) - 1) < 1e-9 && Math.abs(dot(p, u)) < 1e-9, 'a unit bend at right angles to the reach')
    assert.ok(p[1] < -0.3, `${side} elbow is below the arm's line (${p[1].toFixed(2)})`)
    assert.ok((side === 'left' ? -p[0] : p[0]) > 0, `${side} elbow is out to its own side (${p[0].toFixed(2)})`)
  }
})

test('the bend turns with the way the soldier aims', () => {
  const u = unit(REACHES.left[0])
  const turned = [u[2], u[1], -u[0]] // the same reach, for a soldier facing +x
  const p = elbowPole('left', u, 0), q = elbowPole('left', turned, Math.PI / 2)
  assert.ok(Math.hypot(q[0] - p[2], q[1] - p[1], q[2] + p[0]) < 1e-9)
})

test('reaching straight along the wanted bend still gives a bend, out to the side', () => {
  const p = elbowPole('left', unit([-0.55, -1, -0.2]), 0)
  assert.ok(Math.abs(Math.hypot(...p) - 1) < 1e-9 && p[0] < 0)
})

test('the support shoulder stays put while the fore-grip is an easy reach', () => {
  for (const reach of [0.3, 0.6, SHOULDER.from]) assert.equal(shoulderShare(reach, 0.8), 0)
})

test('the support shoulder rolls further toward the fore-grip the longer the reach, up to its limit', () => {
  const angle = 1.2 // between the collarbone and the line to the wrist
  const turned = [0.8, 0.9, 1, 1.2].map((reach) => shoulderShare(reach, angle) * angle)
  assert.ok(turned[0] > 0 && turned[0] < turned[1] && turned[1] < turned[2], `more reach, more turn (${turned.map((v) => v.toFixed(2))})`)
  assert.ok(Math.abs(turned[2] - SHOULDER.max) < 1e-9 && Math.abs(turned[3] - SHOULDER.max) < 1e-9, 'never past its limit')
})

test('the support shoulder never turns past the fore-grip, and a shoulder already pointing at it is left alone', () => {
  assert.equal(shoulderShare(1, SHOULDER.max / 3), 1)
  assert.equal(shoulderShare(1, 0), 0)
})
