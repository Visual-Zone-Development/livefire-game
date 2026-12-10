// Circuit, the map made for Team Deathmatch: its spawn spots are hidden from each other and from
// almost everywhere, no one place covers many of them, and everything can be walked to.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadMap, seeded } from './helpers.mjs'
import { TUNING } from '../src/core/tuning.js'
import { spawnSpots } from '../src/core/spawns.js'

const map = loadMap('circuit')
const spots = spawnSpots(map)
const B = TUNING.body
/** Can someone standing at `a` see a soldier standing at `b` (chest or head)? */
const sees = (a, b) => {
  const eye = [a.x, a.y + B.eye, a.z]
  return map.clear(eye, [b.x, b.y + B.chest, b.z]) || map.clear(eye, [b.x, b.y + B.eye, b.z])
}
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const nodes = map.nav.nodes

test('Circuit: sixteen spawn spots, the same for both teams, mirrored across both axes', () => {
  assert.equal(spots.length, 16)
  assert.equal(map.respawns.length, 8)
  for (const s of spots) {
    assert.ok(spots.some((o) => o.x === -s.x && o.z === s.z), `(${s.x}, ${s.z}) has a twin across the map`)
    assert.ok(spots.some((o) => o.x === s.x && o.z === -s.z), `(${s.x}, ${s.z}) has a twin north to south`)
  }
})

test('Circuit: no starting point sees an enemy starting point, and no spawn spot sees a spot in another part of the map', () => {
  for (const r of map.spawns.red) for (const b of map.spawns.blue) assert.ok(!sees(r, b) && !sees(b, r))
  for (const a of spots) for (const b of spots) if (flat(a, b) > 12) assert.ok(!sees(a, b), `(${a.x}, ${a.z}) sees (${b.x}, ${b.z})`)
})

test('Circuit: nowhere on the map watches more than four of the sixteen spots, and half of it sees none', () => {
  let worst = 0
  let blind = 0
  for (const n of nodes) {
    const count = spots.filter((s) => sees(n, s)).length
    worst = Math.max(worst, count)
    if (!count) blind++
  }
  assert.ok(worst <= 4, `one place sees ${worst} spots`)
  assert.ok(blind >= nodes.length * 0.45, `${blind} of ${nodes.length} places see no spot`)
})

test('Circuit: every spot is hidden from most of the map, and nothing sees one from long range', () => {
  for (const s of spots) {
    const watchers = nodes.filter((n) => flat(n, s) > 2 && sees(n, s))
    assert.ok(watchers.length <= nodes.length * 0.15, `(${s.x}, ${s.z}) is seen from ${watchers.length} of ${nodes.length} places`)
    const reach = Math.max(0, ...watchers.map((n) => flat(n, s)))
    assert.ok(reach <= 28, `(${s.x}, ${s.z}) can be seen from ${reach.toFixed(1)} m away`)
  }
  // The corner rooms are the safest: roofed, and seen only from inside or at their doors.
  for (const s of map.respawns) {
    const watchers = nodes.filter((n) => flat(n, s) > 2 && sees(n, s))
    assert.ok(Math.max(0, ...watchers.map((n) => flat(n, s))) <= 9, `the room spot (${s.x}, ${s.z}) is seen only from close by`)
  }
})

test('Circuit: wherever four enemies stand, there is almost always a spot none of them sees or stands near', () => {
  const rnd = seeded(5)
  let none = 0
  const tries = 3000
  for (let i = 0; i < tries; i++) {
    const enemies = [0, 1, 2, 3].map(() => nodes[Math.floor(rnd() * nodes.length)])
    if (!spots.some((s) => enemies.every((e) => !sees(e, s) && flat(e, s) >= TUNING.spawn.danger))) none++
  }
  assert.ok(none <= tries * 0.02, `${none} of ${tries} placements left no safe spot`)
})

test('Circuit: the spots are spread over six separate parts of the map', () => {
  const zones = new Set(spots.map((s) => `${Math.sign(s.x)}${Math.abs(s.z) > 10 ? Math.sign(s.z) : 0}`))
  assert.equal(zones.size, 6)
})

test('Circuit: every pad, route point and spawn spot can be walked to from each starting point', () => {
  const targets = [...map.pads, ...spots, ...Object.values(map.routes).flatMap((lanes) => Object.values(lanes).flat())]
  assert.ok(map.pads.length >= 3)
  for (const team of ['red', 'blue']) {
    const from = map.spawns[team][0]
    for (const t of targets) {
      const path = map.path([from.x, from.y, from.z], [t.x, t.y ?? 0, t.z])
      assert.ok(path?.length, `${team} can walk to (${t.x}, ${t.z})`)
    }
  }
})

test('Circuit: the Longshot sits on the open hub in the middle, the same distance from both teams', () => {
  const pad = map.pads.find((p) => p.weapon === 'longshot')
  assert.deepEqual([pad.x, pad.z], [0, 0])
  assert.ok(pad.y > 1, 'up on the platform')
})
