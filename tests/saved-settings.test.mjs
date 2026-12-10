import { test } from 'node:test'
import assert from 'node:assert/strict'
import { moveGraphicsToQuality } from '../src/screens/saved-settings.js'

test('a player who picked Low graphics before runtime 51 keeps Low, now under quality', () => {
  const data = { graphics: 'low', look: 7 }
  moveGraphicsToQuality(data)
  assert.deepEqual(data, { quality: 'low', look: 7 })
})

test('the old saved High default gives way to the device default, and nothing else changes', () => {
  const data = { graphics: 'high', quality: 'low' }
  moveGraphicsToQuality(data)
  assert.deepEqual(data, { quality: 'low' })
  const fresh = { quality: 'high' }
  moveGraphicsToQuality(fresh)
  assert.deepEqual(fresh, { quality: 'high' })
})
