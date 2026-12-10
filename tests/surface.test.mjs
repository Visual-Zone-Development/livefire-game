import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadMap } from './helpers.mjs'

test('a shot into a wall, the floor or a ramp finds that surface and faces back at the shooter', () => {
  const map = loadMap('bastion')
  // Fire along +x into the 2.4 m cover block at x -8.75..-7.25, z -7.75..-6.25 (see aim.test)
  const dir = [1, 0, 0]
  const t = map.ray([-11, 1.2, -7], dir, 10)
  const hit = [-11 + t, 1.2, -7]
  assert.deepEqual(map.surfaceNormal(hit, dir), [-1, 0, 0], 'the block face turned toward the shot')
  // Straight down onto open floor
  assert.deepEqual(map.surfaceNormal([-14, 0, -6], [0, -1, 0]), [0, 1, 0], 'the floor faces up')
  // A ramp slope leans away from the way it rises
  const r = map.ramps[0]
  const mx = (r.x0 + r.x1) / 2, mz = (r.z0 + r.z1) / 2
  const n = map.surfaceNormal([mx, map.rampHeight(r, mx, mz), mz], [0, -1, 0])
  assert.ok(n && n[1] > 0.7 && n[1] < 1, `the ramp normal tilts (${n})`)
  assert.equal(Math.sign(n[0]), r.rise === '+x' ? -1 : r.rise === '-x' ? 1 : 0, 'and leans away from the high end')
  // In mid-air there's no surface
  assert.equal(map.surfaceNormal([-14, 1.5, -6], dir), null)
})
