import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { bastionLayout } from '../src/render/bastion-layout.js'

const plan = JSON.parse(readFileSync(new URL('../concept/maps/bastion.json', import.meta.url)))
const near = (a, b) => Math.abs(a - b) < 0.006

// Paint must sit within 6 mm of an actual floor, ramp or wall face.
function supported(x, y, z) {
  const within = b => b.x0 <= x && x <= b.x1 && b.z0 <= z && z <= b.z1
  return plan.boxes.some(b => (within(b) && near(y, b.y1)) ||
    (y >= b.y0 && y <= b.y1 && (
      (z >= b.z0 && z <= b.z1 && (near(x, b.x0) || near(x, b.x1))) ||
      (x >= b.x0 && x <= b.x1 && (near(z, b.z0) || near(z, b.z1)))
    ))) || plan.ramps.some(r => {
      if (!within(r)) return false
      const t = (x - r.x0) / (r.x1 - r.x0)
      return near(y, r.y0 + (r.y1 - r.y0) * (r.rise === '+x' ? t : 1 - t))
    })
}

test('Bastion markings, lamps and light pools stay flush and match across the two approaches', () => {
  for (const { positions, indices, uvs } of bastionLayout()) {
    const half = positions.length / 2
    assert.ok(half > 0 && half % 12 === 0)
    assert.equal(indices.length, half)
    assert.equal(uvs.length, positions.length / 3 * 2)
    assert.ok(uvs.every(n => n >= 0 && n <= 1))
    for (let i = 0; i < positions.length; i += 3) {
      const [x, y, z] = positions.slice(i, i + 3)
      assert.ok(supported(x, y, z), 'floating detail at ' + [x, y, z])
      if (i < half) assert.deepEqual(positions.slice(i + half, i + half + 3), [-x, y, -z])
    }
  }
})

test('each recessed lamp has a wash directly below it on the same wall', () => {
  const [, lamps, spill] = bastionLayout()
  const washes = []
  for (let i = 0; i < spill.positions.length; i += 12) {
    const p = spill.positions.slice(i, i + 12)
    if (p[1] > p[7]) washes.push(p)
  }
  assert.equal(washes.length * 12, lamps.positions.length)
  for (const [i, wash] of washes.entries()) {
    const lamp = lamps.positions.slice(i * 12, i * 12 + 12)
    for (const axis of [0, 2]) {
      assert.ok(near(wash[axis] + wash[axis + 3], lamp[axis] + lamp[axis + 3]))
    }
    assert.ok(wash[1] < lamp[7] && lamp[7] - wash[1] < 0.15)
  }
})
