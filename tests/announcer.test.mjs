import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Announcer } from '../src/core/announcer.js'

function rig(lengths = {}) {
  const played = []
  const q = new Announcer({ play: (line) => (played.push(line), lengths[line] ?? 1) })
  return { q, played }
}

test('two lines asked for together play one after the other, not over each other', () => {
  const { q, played } = rig({ 'round-won': 1.2, 'last-one-standing': 1.5 })
  q.say('round-won', 10)
  q.say('last-one-standing', 10)
  q.update(10)
  assert.deepEqual(played, ['last-one-standing'])
  q.update(11) // still talking
  assert.deepEqual(played, ['last-one-standing'])
  q.update(11.8) // 1.5 s line + 0.25 s gap
  assert.deepEqual(played, ['last-one-standing', 'round-won'])
})

test('a line that waits too long is dropped rather than played late', () => {
  const { q, played } = rig({ 'round-won': 5 })
  q.say('round-won', 0)
  q.update(0)
  q.say('victory', 0.5)
  q.update(5.3)
  assert.deepEqual(played, ['round-won'])
  assert.deepEqual(q.waiting, [])
})

test('the same line asked for twice while waiting plays once', () => {
  const { q, played } = rig()
  q.say('match-point', 0)
  q.say('match-point', 0)
  q.update(0)
  q.update(5)
  assert.deepEqual(played, ['match-point'])
})
