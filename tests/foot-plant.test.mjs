import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FEET, footOffset, slopeNormal, pelvisDrop, footPlan, kneePole, followFloor, easeToward } from '../src/render/foot-plant.js'
import { plantsFeet } from '../src/render/quality.js'
import { TUNING } from '../src/core/tuning.js'
import { loadMap } from './helpers.mjs'

const close = (a, b, e = 1e-6) => Math.abs(a - b) < e
const flat = () => 0
// A leg as a standing clip leaves it at (x, z): hip 0.9 m up, a knee slightly forward, the ankle 0.08 m up.
const leg = (x, z = 0, y = 0) => ({ hip: [x, y + 0.9, z], knee: [x, y + 0.5, z + 0.04], foot: [x, y + 0.08, z], sole: [x, y + 0.08, z + 0.08] })
const reachOf = (l) => (Math.hypot(...l.knee.map((v, i) => v - l.hip[i])) + Math.hypot(...l.foot.map((v, i) => v - l.knee[i]))) * FEET.reach

test('on flat ground the feet and the pelvis stay where the clip put them', () => {
  const plan = footPlan({ bodyY: 0, legs: [leg(-0.1), leg(0.1)], floorAt: flat })
  assert.equal(plan.pelvis, 0)
  for (const f of plan.feet) {
    assert.equal(f.offset, 0)
    assert.deepEqual(f.normal, [0, 1, 0])
  }
})

test('a foot moves by how far the floor under it is from the ground the body stands on', () => {
  assert.ok(close(footOffset(2.8, 3), -0.2), 'the floor 20 cm lower: the foot goes down 20 cm')
  assert.ok(close(footOffset(3.1, 3), 0.1), 'and up onto a floor that is higher')
  assert.equal(footOffset(3, 3), 0)
})

test('a foot over a drop-off, against a wall or over nothing is left alone', () => {
  assert.equal(footOffset(3 - FEET.maxDrop - 0.01, 3), 0, 'the floor is too far down to reach for')
  assert.equal(footOffset(3 + FEET.maxRise + 0.01, 3), 0, 'too high to step onto')
  assert.equal(footOffset(-Infinity, 3), 0, 'no floor at all')
})

test('the pelvis drops by the lower foot\'s offset when the legs are straight, so neither overstretches', () => {
  const legs = [leg(-0.1), leg(0.1)]
  const drop = pelvisDrop(legs, [-0.2, -0.05])
  assert.ok(drop <= -0.05 && drop >= -0.2, `between the two offsets (${drop})`)
  // after the drop, each hip is within reach of its foot's target
  legs.forEach((l, i) => {
    const off = [-0.2, -0.05][i]
    const d = Math.hypot(l.foot[0] - l.hip[0], l.foot[1] + off - (l.hip[1] + drop), l.foot[2] - l.hip[2])
    assert.ok(d <= reachOf(l) + 1e-9 || close(drop, off), `leg ${i} reaches (${d} of ${reachOf(l)})`)
  })
})

test('a bent leg has slack, so the pelvis drops less than the floor does; it never rises', () => {
  const bent = { hip: [0, 0.75, 0], knee: [0, 0.42, 0.22], foot: [0, 0.08, 0], sole: [0, 0.08, 0.08] }
  const drop = pelvisDrop([bent, bent], [-0.1, -0.1])
  assert.ok(drop > -0.1 && drop <= 0, `the knee straightens first (${drop})`)
  assert.equal(pelvisDrop([leg(-0.1), leg(0.1)], [0.2, 0.1]), 0, 'feet stepping up never lift the pelvis')
  assert.ok(pelvisDrop([leg(-0.1), leg(0.1)], [-0.44, -0.44]) >= -FEET.maxPelvis, 'and it has a limit')
})

test('a foot tilts to the slope it stands on, and stays level at an edge', () => {
  const ramp = (x) => 0.5 * x // climbs toward +x, 1 in 2
  const n = slopeNormal(ramp, 1, 0, 0.5)
  assert.ok(n[0] < 0 && n[1] > 0.8 && close(n[2], 0), `leans away from the climb (${n})`)
  assert.ok(close(Math.hypot(...n), 1), 'a unit normal')
  assert.ok(close(Math.atan2(-n[0], n[1]), Math.atan(0.5), 1e-6), 'by the ramp\'s own angle')
  const step = (x) => (x > 0 ? 1.1 : 0) // a block's edge next to the foot
  assert.deepEqual(slopeNormal(step, -0.05, 0, 0), [0, 1, 0], 'a step beside the foot is not a slope')
  const ledge = (x) => (x > 0 ? 3 : -Infinity)
  assert.deepEqual(slopeNormal(ledge, 0.05, 0, 3), [0, 1, 0], 'nor is nothing at all')
})

test('standing on a real ramp, both feet come down onto its surface', () => {
  const map = loadMap('bastion')
  const r = map.ramps.find((x) => x.rise === '+x')
  const x = (r.x0 + r.x1) / 2, z = (r.z0 + r.z1) / 2
  const radius = TUNING.body.radius
  const floorAt = (px, pz, maxY) => map.surfaceUnder(px, pz, 0.02, maxY)
  // the rules stand a body on the highest floor under its footprint: above the ramp where its feet are
  const bodyY = map.surfaceUnder(x, z, radius, Infinity)
  assert.ok(bodyY > map.rampHeight(r, x, z) + 0.1, 'the feet would float without the plant')
  const legs = [leg(x - 0.2, z, bodyY), leg(x + 0.2, z, bodyY)].map((l) => ({ ...l, sole: l.foot }))
  const plan = footPlan({ bodyY, legs, floorAt })
  legs.forEach((l, i) => {
    const sole = l.foot[1] - 0.08 + plan.feet[i].offset // the ankle is 8 cm above the sole
    assert.ok(close(sole, map.rampHeight(r, l.foot[0], l.foot[2]), 0.02), `foot ${i} is on the ramp (${sole})`)
    assert.ok(plan.feet[i].normal[0] < -0.3, 'and tilted to it')
  })
  assert.ok(plan.feet[0].offset < plan.feet[1].offset, 'the downhill foot goes further down')
  assert.ok(plan.pelvis < 0 && plan.pelvis >= plan.feet[0].offset, `the pelvis drops with it (${plan.pelvis})`)
})

test('a planted foot stays planted as the body climbs a ramp', () => {
  const map = loadMap('bastion')
  const r = map.ramps.find((x) => x.rise === '+x')
  const z = (r.z0 + r.z1) / 2
  const floorAt = (px, pz, maxY) => map.surfaceUnder(px, pz, 0.02, maxY)
  const footX = r.x0 + 2 // the foot is still on the ramp while the body moves on over it
  const heights = []
  for (let bx = footX - 0.25; bx <= footX + 0.25; bx += 0.05) {
    const bodyY = map.surfaceUnder(bx, z, TUNING.body.radius, Infinity)
    const l = { ...leg(bx, z, bodyY), foot: [footX, bodyY + 0.08, z], sole: [footX, bodyY + 0.08, z] }
    heights.push(l.foot[1] + footPlan({ bodyY, legs: [l, l], floorAt }).feet[0].offset)
  }
  for (const h of heights) assert.ok(close(h, heights[0], 1e-6), `the ankle keeps its height (${h} vs ${heights[0]})`)
})

test('with the easing on, a planted foot still keeps its place while the body climbs, and an edge is crossed smoothly', () => {
  // the body climbs 1.75 m/s (3.5 m/s up a 1:2 ramp); the floor under the planted foot stays at 1 m
  let follow = null
  for (let f = 0; f < 30; f++) {
    const bodyY = 1.1 + (1.75 * f) / 60
    if (bodyY - 1 > FEET.maxDrop) break
    follow = followFloor(follow, bodyY, footOffset(1, bodyY), 1 / 60)
    assert.ok(close(follow, 1, 1e-9), `frame ${f}: the foot's floor has not moved (${follow})`)
  }
  // the foot crosses onto a floor 0.2 m lower: it gets there over a few frames, not in one
  const first = followFloor(1, 1, -0.2, 1 / 60)
  assert.ok(first < 1 && first > 0.9, `one frame in (${first})`)
  let y = 1
  for (let f = 0; f < 30; f++) y = followFloor(y, 1, -0.2, 1 / 60)
  assert.ok(close(y, 0.8, 0.005), `and is there in half a second (${y})`)
  assert.equal(followFloor(null, 2, -0.1, 1 / 60), 1.9, 'the first frame starts on the floor')
})

test('at the top edge of a ramp, the foot still on the slope reaches down and the other stays on the deck', () => {
  const map = loadMap('bastion')
  const r = map.ramps.find((x) => x.rise === '+x')
  const z = (r.z0 + r.z1) / 2
  const floorAt = (px, pz, maxY) => map.surfaceUnder(px, pz, 0.02, maxY)
  const bodyY = r.y1
  const onDeck = { ...leg(r.x1 + 0.2, z, bodyY) }, onSlope = { ...leg(r.x1 - 0.3, z, bodyY) }
  for (const l of [onDeck, onSlope]) l.sole = l.foot
  const plan = footPlan({ bodyY, legs: [onSlope, onDeck], floorAt })
  assert.ok(close(plan.feet[0].offset, -0.15, 0.02), `down the slope (${plan.feet[0].offset})`)
  assert.ok(close(plan.feet[1].offset, 0, 0.02), 'the deck foot stays')
})

test('the knee keeps the bend the clip gave it, and bends forward when the clip left the leg straight', () => {
  const fwd = [0, 0, 1]
  const p = kneePole([0, 0.9, 0], [0.1, 0.5, 0.05], [0, 0.1, 0], fwd)
  assert.ok(close(Math.hypot(...p), 1) && close(p[1], 0), 'a unit vector at right angles to the leg')
  assert.ok(p[0] > 0.3 && p[2] > 0, `toward the clip's knee, leaning forward (${p})`)
  const straight = kneePole([0, 0.9, 0], [0, 0.5, 0], [0, 0.1, 0], fwd)
  assert.deepEqual(straight.map((v) => +v.toFixed(6)), [0, 0, 1], 'forward decides')
})

test('offsets ease toward the floor instead of jumping, at any frame rate', () => {
  let a = 0, b = 0
  for (let i = 0; i < 6; i++) a = easeToward(a, -0.3, FEET.ease, 1 / 60)
  for (let i = 0; i < 3; i++) b = easeToward(b, -0.3, FEET.ease, 1 / 30)
  assert.ok(close(a, b, 1e-9), 'the same after 0.1 s at 60 and 30 fps')
  assert.ok(a < -0.15 && a > -0.3, `most of the way in a tenth of a second (${a})`)
})

test('only close soldiers on the High tier get their feet planted', () => {
  assert.equal(plantsFeet({ tier: 'high', distance: 10, lod: 22 }), true)
  assert.equal(plantsFeet({ tier: 'high', distance: 30, lod: 22 }), false, 'far soldiers skip it')
  assert.equal(plantsFeet({ tier: 'low', distance: 10, lod: 22 }), false)
  assert.equal(plantsFeet({ tier: 'light', distance: 10, lod: 22 }), false, 'the light tier skips it')
  assert.equal(plantsFeet(), false)
})
