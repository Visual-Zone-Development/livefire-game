import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Tally, MULTI_WINDOW } from '../src/core/medals.js'

const ids = (list) => list.map((m) => m.id)

test('the first kill of the match earns First Blood, and only for the killer', () => {
  const t = new Tally()
  t.kill({ by: 'a', to: 'b', t: 1 })
  t.kill({ by: 'b', to: 'a', t: 5 })
  assert.ok(ids(t.medals('a')).includes('first-blood'))
  assert.ok(!ids(t.medals('b')).includes('first-blood'))
})

test('kills close together chain into a double, then a triple that replaces it', () => {
  const t = new Tally()
  t.kill({ by: 'a', to: 'x', t: 0 })
  t.kill({ by: 'a', to: 'y', t: MULTI_WINDOW - 0.5 })
  assert.deepEqual(t.medals('a').find((m) => m.id === 'double')?.count, 1)
  t.kill({ by: 'a', to: 'z', t: MULTI_WINDOW + 1 })
  const m = t.medals('a')
  assert.equal(m.find((x) => x.id === 'triple')?.count, 1)
  assert.equal(m.find((x) => x.id === 'double'), undefined, 'the double became a triple')
})

test('kills too far apart, or broken by dying, are no multikill', () => {
  const t = new Tally()
  t.kill({ by: 'a', to: 'x', t: 0 })
  t.kill({ by: 'a', to: 'y', t: MULTI_WINDOW + 1 })
  assert.ok(!ids(t.medals('a')).includes('double'))
  t.kill({ by: 'z', to: 'a', t: MULTI_WINDOW + 1.5 })
  t.kill({ by: 'a', to: 'x', t: MULTI_WINDOW + 2 })
  assert.ok(!ids(t.medals('a')).includes('double'), 'a death resets the chain')
})

test('headshots, frags, a clean sheet and the most kills earn their medals', () => {
  const t = new Tally()
  for (let i = 0; i < 3; i++) t.kill({ by: 'a', to: `v${i}`, head: true, t: i * 10 })
  t.kill({ by: 'b', to: 'v9', code: 'frag', t: 50 })
  const a = ids(t.medals('a'))
  assert.ok(a.includes('headhunter') && a.includes('untouchable') && a.includes('top'))
  assert.ok(ids(t.medals('b')).includes('grenadier'))
  assert.ok(!ids(t.medals('b')).includes('top'))
  assert.deepEqual(t.stats('a'), { kills: 3, deaths: 0, heads: 3, best: 3 })
})

test('suicides count as a death, never as a kill', () => {
  const t = new Tally()
  t.kill({ by: 'a', to: 'a', code: 'frag', t: 1 })
  assert.deepEqual(t.stats('a'), { kills: 0, deaths: 1, heads: 0, best: 0 })
  assert.deepEqual(t.medals('a'), [])
})

test('live awards prioritize chains and mark the headhunter threshold only once', () => {
  const tally = new Tally()
  function award(t, options = {}) {
    tally.kill({ by: 'a', to: 'b', t, ...options })
    return tally.lastMedal('a')
  }
  assert.equal(award(0, { head: true }), 'first-blood')
  assert.equal(award(1, { head: true }), 'double')
  assert.equal(award(2, { code: 'frag' }), 'triple')
  assert.equal(award(3), 'multi')
  assert.equal(award(10, { head: true }), 'headhunter')
  assert.equal(award(20, { head: true }), null)
  assert.equal(award(30, { code: 'melee' }), 'beatdown')
  assert.equal(award(40, { code: 'frag' }), 'grenadier')
  tally.reset()
  assert.equal(tally.lastMedal('a'), null)
})
