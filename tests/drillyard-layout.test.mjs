import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { drillyardLayout } from '../src/render/drillyard-layout.js'

const plan = JSON.parse(readFileSync(new URL('../concept/maps/drillyard.json', import.meta.url)))
const { positions, uvs, indices } = drillyardLayout()

test('Drillyard paint fits a single mesh and stays inside its sheet', () => {
  const count = positions.length / 3
  assert.ok(count > 0 && count < 65536)
  assert.ok(indices.every(i => Number.isInteger(i) && i >= 0 && i < count))
  assert.equal(uvs.length, count * 2)
  assert.ok(uvs.every(v => v >= 0 && v <= 1))
})

test('both approaches get the same markings and the paint clears the ramps', () => {
  const points = new Set()
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = positions.slice(i, i + 3)
    points.add([x, y, z].join())
    if (y < 0.1) {
      assert.ok(y > 0 && Math.abs(x) < 44.5 && z < 35)
      assert.ok(!plan.ramps.some(r => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1))
    }
  }
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = positions.slice(i, i + 3)
    assert.ok(points.has([-x, y, z].join()))
  }
})
