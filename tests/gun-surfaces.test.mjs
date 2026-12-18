import { test } from 'node:test'
import assert from 'node:assert/strict'
import { surfaces, surfacePixels } from '../src/render/gun-surfaces.js'

test('weapon grain is reproducible and the roughness map preserves metallic and occlusion factors', () => {
  for (const finish of new Set(Object.values(surfaces).map(s => s.finish))) {
    const maps = surfacePixels(finish, 64)
    assert.deepEqual(maps, surfacePixels(finish, 64))
    const values = new Set()
    for (let i = 0; i < maps.roughness.length; i += 4) {
      const r = maps.roughness
      assert.equal(r[i], 255)
      assert.equal(r[i + 2], 255)
      assert.equal(r[i + 3], 255)
      assert.equal(maps.colour[i + 3], 255)
      values.add(r[i + 1])
    }
    assert.ok(values.size > 30)
  }
})

test('grips stay matte and optics and lights use their own materials', () => {
  assert.ok(surfaces.polymer.roughness > surfaces.olive.roughness)
  assert.ok(surfaces.olive.roughness > surfaces.gunmetal.roughness)
  for (const name of ['glass', 'counter', 'stripe', 'bore']) assert.equal(surfaces[name], undefined)
})
