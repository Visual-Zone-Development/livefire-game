import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gunStretch, movementFov, zoomedFov } from '../src/render/view-fov.js'
import { FEEL, TUNING } from '../src/core/tuning.js'

const DEG = Math.PI / 180
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps
/** Where a point in the camera's space lands across the screen (-1..1) in a view `fov` wide. */
const onScreen = (x, z, fov) => x / (z * Math.tan(fov / 2))
// a point on the gun, in the camera's space: to the right and ahead
const GUN = { x: 0.11, z: 0.31 }

test('the gun covers the same part of the screen at every field of view setting', () => {
  const rig = FEEL.viewFov * DEG
  const want = onScreen(GUN.x, GUN.z, rig)
  for (const setting of [65, 82, 95, 110]) {
    const world = setting * DEG
    const k = gunStretch(world, rig)
    assert.ok(near(onScreen(GUN.x * k, GUN.z, world), want), `${setting}°`)
  }
})

test('a running jump keeps its sprint view and a slide narrows as it slows down', () => {
  const { sprint, walk, slideSpeed } = TUNING.move
  const { sprintFov, slideFov } = TUNING.look
  assert.equal(movementFov({ sprinting: true, ground: true, speed: sprint }), sprintFov)
  assert.equal(movementFov({ fromSprint: true, ground: false, speed: sprint }), sprintFov)
  assert.equal(movementFov({ fromSprint: false, ground: false, speed: sprint }), 0)
  assert.equal(movementFov({ sprinting: true, ground: true, speed: walk }), 0)
  const sliding = speed => movementFov({ slideT: 0.3, ground: true, speed })
  assert.equal(sliding(slideSpeed), slideFov)
  assert.equal(sliding(sprint), sprintFov)
  assert.ok(near(sliding((walk + sprint) / 2), sprintFov / 2))
  assert.equal(sliding(walk), 0)
})

test('a sprint, a slide and a kill punch widen the world without stretching the gun', () => {
  const rig = FEEL.viewFov * DEG
  const want = onScreen(GUN.x, GUN.z, rig)
  const L = TUNING.look
  for (const kick of [L.sprintFov * DEG, L.slideFov * DEG, 0.035]) {
    const world = 100 * DEG + kick
    assert.ok(near(onScreen(GUN.x * gunStretch(world, rig), GUN.z, world), want))
  }
})

test('at the view the rig was tuned in, nothing is stretched', () => {
  assert.equal(FEEL.viewFov, TUNING.look.fov, 'GRIPS and FEEL were tuned at the base view')
  assert.equal(gunStretch(TUNING.look.fov * DEG, FEEL.viewFov * DEG), 1)
})

test('a wider world view stretches the rig more, a narrower one less', () => {
  const rig = 82 * DEG
  assert.ok(gunStretch(110 * DEG, rig) > 1)
  assert.ok(gunStretch(65 * DEG, rig) < 1)
  assert.ok(gunStretch(110 * DEG, rig) > gunStretch(95 * DEG, rig))
})

test('zooming narrows a view by its magnification, and the gun is magnified with the world', () => {
  const base = 82 * DEG
  assert.equal(zoomedFov(base, 1), base)
  assert.equal(zoomedFov(base, 0), base)
  assert.ok(near(Math.tan(zoomedFov(base, 2) / 2), Math.tan(base / 2) / 2))
  // zoomed 2× at any setting, the rig is stretched exactly as it is unzoomed: it grows 2× with the world
  for (const setting of [65, 110]) {
    const world = setting * DEG
    assert.ok(near(gunStretch(zoomedFov(world, 2), zoomedFov(base, 2)), gunStretch(world, base)))
  }
})

test('a view that is not set yet leaves the rig alone', () => {
  assert.equal(gunStretch(0, 1), 1)
  assert.equal(gunStretch(1, 0), 1)
  assert.equal(gunStretch(undefined, 1), 1)
})
