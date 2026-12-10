// Your hits show the moment you fire (match/hit-predict.js); the host's confirmation only upgrades them.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HitPredictor } from '../src/match/hit-predict.js'
import { TUNING } from '../src/core/tuning.js'

const full = { sh: TUNING.vitals.shield, iv: 0 }

test('a shot on a shield shows a shield hit; on someone with none left, a health hit (or a head flash)', () => {
  const p = new HitPredictor()
  assert.deepEqual(p.shot('a', full, 10, { code: 'smg' }), { marker: 'shield', flash: 'shield' })
  assert.deepEqual(p.shot('b', { sh: 0 }, 10, { code: 'smg', head: true }), { marker: 'health', flash: 'head' })
})

test('the shot that takes the last of a shield shows the pop at once', () => {
  const p = new HitPredictor()
  assert.equal(p.shot('a', { sh: 12 }, 15, { code: 'sidearm' }).marker, 'pop')
  assert.equal(p.shot('b', { sh: 12 }, 10, { code: 'smg', shieldMult: 1.5 }).marker, 'pop', 'the SMG strips shields at 1.5×')
})

test('quick shots count what earlier ones took, before the host\'s number catches up', () => {
  const p = new HitPredictor()
  const row = { sh: 30 } // the host hasn't heard about any of these yet
  assert.equal(p.shot('a', row, 12, { code: 'carbine', now: 0 }).marker, 'shield')
  assert.equal(p.shot('a', row, 12, { code: 'carbine', now: 0.1 }).marker, 'shield')
  assert.equal(p.shot('a', row, 12, { code: 'carbine', now: 0.2 }).marker, 'pop', '30 − 36: broken on the third')
  assert.equal(p.shot('a', row, 12, { code: 'carbine', now: 0.3 }).marker, 'health', 'and open after it')
  assert.equal(p.shot('a', { sh: 70 }, 12, { code: 'carbine', now: 5 }).marker, 'shield', 'long after, the host\'s number again (it recharged)')
})

test('nothing shows on a soldier under a spawn shield, since it takes the lot', () => {
  assert.equal(new HitPredictor().shot('a', { sh: 70, iv: 1 }, 10, { code: 'smg' }), null)
})

test('the host\'s confirmations claim the guess they belong to, a blast\'s pellets sharing one, and old guesses lapse', () => {
  const p = new HitPredictor()
  p.shot('a', full, 60, { code: 'scattergun', n: 3, now: 0 })
  for (let i = 0; i < 3; i++) assert.ok(p.claim('a', 'scattergun', 0.1), `pellet ${i + 1}`)
  assert.equal(p.claim('a', 'scattergun', 0.1), null, 'three pellets, three confirmations')
  p.shot('b', full, 10, { code: 'smg', now: 1 })
  assert.equal(p.claim('b', 'carbine', 1.1), null, 'another gun\'s hit is not this one')
  assert.equal(p.claim('b', 'smg', 1 + TUNING.hitFeel.confirmWindow + 0.1), null, 'too late: the guess has lapsed')
})
