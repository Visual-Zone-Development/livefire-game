import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CUES, nextTake, nearMiss, farShare, respawnCount } from '../src/sound/cues.js'

test('a sound with several takes never plays the same take twice running', () => {
  for (let last = 0; last < 8; last++) {
    for (let i = 0; i < 50; i++) {
      const pick = nextTake(8, last, i / 50)
      assert.ok(pick >= 0 && pick < 8)
      assert.notEqual(pick, last)
    }
  }
  assert.equal(nextTake(1, 0, 0.5), 0, 'one take always plays')
  const seen = new Set(Array.from({ length: 80 }, (_, i) => nextTake(8, -1, i / 80)))
  assert.equal(seen.size, 8, 'every take gets played')
})

test('a round passing close by your head whizzes; one far off or stopped short does not', () => {
  const from = [0, 1.6, 0]
  const dir = [0, 0, 1]
  assert.ok(nearMiss(from, dir, 50, [1, 1.6, 20]), 'a metre to the side')
  assert.deepEqual(nearMiss(from, dir, 50, [1, 1.6, 20]).at, [0, 1.6, 20], 'heard where it passes you')
  assert.equal(nearMiss(from, dir, 50, [CUES.whizWithin + 0.5, 1.6, 20]), null, 'too far to the side')
  assert.ok(nearMiss(from, dir, 50, [0, 1.6, 20]), 'one aimed right at you (its spread may have missed)')
  assert.equal(nearMiss(from, dir, 10, [1, 1.6, 20]), null, 'it stopped in a wall before reaching you')
  assert.equal(nearMiss(from, dir, 50, [1, 1.6, -5]), null, 'you are behind the gun')
  assert.equal(nearMiss(from, dir, 50, [1, 1.6, 2]), null, 'right at the muzzle the shot itself is all you hear')
})

test('a shot is all close recording up close and all distant recording far off', () => {
  assert.equal(farShare(5), 0)
  assert.equal(farShare(CUES.farFrom), 0)
  assert.equal(farShare(CUES.farFull), 1)
  assert.equal(farShare(200), 1)
  const mid = farShare((CUES.farFrom + CUES.farFull) / 2)
  assert.ok(mid > 0.4 && mid < 0.6, 'it fades between the two')
})

test('the respawn counts 3, 2, 1 once each, never over the second you went down', () => {
  const heard = []
  let last = 0
  for (const rs of [5, 5, 4, 4, 3, 3, 3, 2, 2, 1, 1]) {
    const n = respawnCount(rs, last, 5)
    if (n) heard.push((last = n))
  }
  assert.deepEqual(heard, [3, 2, 1])
  assert.equal(respawnCount(3, 0, 3), null, 'a 3-second wait starts its count at 2')
  assert.equal(respawnCount(2, 0, 3), 2)
  assert.equal(respawnCount(0, 1, 5), null)
})
