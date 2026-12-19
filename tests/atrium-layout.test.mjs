import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { atriumLayout } from '../src/render/atrium-layout.js'

const plan = JSON.parse(readFileSync(new URL('../concept/maps/atrium.json', import.meta.url)))
const layout = atriumLayout(plan)

test('Atrium detail stays within one small indexed mesh and its panel sheet', () => {
  const { positions, uvs, colors, indices } = layout
  const count = positions.length / 3
  assert.ok(count > 0 && count < 65536)
  assert.ok(indices.length / 3 <= 6000)
  assert.ok(indices.every(i => Number.isInteger(i) && i >= 0 && i < count))
  assert.ok(positions.every(Number.isFinite))
  assert.equal(uvs.length, count * 2)
  assert.equal(colors.length, count * 4)
  assert.ok(uvs.every(v => v >= 0 && v <= 1))
  assert.ok(colors.every(v => v >= 0 && v <= 1))
})

test('both spiral ramps have painted edges following the playable slope', () => {
  const p = layout.positions
  for (const ramp of plan.shapes.filter(s => s.kind === 'spiral')) {
    for (const radius of [ramp.r0 + 0.18, ramp.r1 - 0.24]) {
      const heights = []
      for (let i = 0; i < p.length; i += 3) {
        const [x, y, z] = p.slice(i, i + 3)
        if (Math.abs(Math.hypot(x, z) - radius) > 0.001) continue
        const angle = (Math.atan2(z, x) * 180 / Math.PI - ramp.turn + 360) % 360
        if (angle < ramp.a2 - 0.001 || angle > ramp.a0 + 0.001) continue
        const height = ramp.top * Math.min(1, (ramp.a0 - angle) / (ramp.a0 - ramp.a1))
        assert.ok(y > height && y < height + 0.02)
        heights.push(height)
      }
      assert.ok(Math.min(...heights) < 0.01)
      assert.equal(Math.max(...heights), ramp.top)
    }
  }
})

test('the two approaches have mirrored team lighting with a brightness gradient', () => {
  const { positions, colors } = layout
  for (const team of [-1, 1]) {
    const lights = []
    for (let i = 0; i < positions.length; i += 3) {
      const [x, y, z] = positions.slice(i, i + 3)
      if (team * x < 11 || y !== 0.015 || Math.abs(z) !== 3.65) continue
      const [r, , b] = colors.slice(i / 3 * 4, i / 3 * 4 + 3)
      assert.ok(team * (b - r) > 0)
      lights.push(Math.max(r, b))
    }
    assert.equal(lights.length, 24)
    assert.ok(Math.min(...lights) < Math.max(...lights))
  }
})
