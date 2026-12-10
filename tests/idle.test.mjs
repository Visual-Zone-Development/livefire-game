import { test } from 'node:test'
import assert from 'node:assert/strict'
import { idleVariety, IDLE } from '../src/render/idle.js'

test('two soldiers idle at their own pace and from their own point, within the limits', () => {
  let s = 1
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  const one = idleVariety(rand), two = idleVariety(rand)
  assert.notEqual(one.at, two.at, 'out of phase')
  for (const v of [one, two]) {
    assert.ok(Math.abs(v.pace - 1) <= IDLE.pace && v.at >= 0 && v.at < 1)
  }
})
