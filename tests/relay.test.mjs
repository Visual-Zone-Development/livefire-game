import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadMap } from './helpers.mjs'

const map = loadMap('relay')
const EYE = 1.62
/** Whether a standing soldier at a can see one at b (eye to eye, and eye to chest). */
function sees(a, b) {
  for (const h of [EYE, 1.0]) {
    const o = [a.x, a.y + EYE, a.z]
    const d = [b.x - a.x, b.y + h - (a.y + EYE), b.z - a.z]
    const len = Math.hypot(...d)
    const t = map.ray(o, d.map((v) => v / len), len)
    if (!(t < len - 0.01)) return true
  }
  return false
}
const DOORS = [13.5, 0, -13.5] // the three exits of each spawn room (z), at x = -+25.75

test('Relay: nobody can see an enemy from where they spawn', () => {
  for (const r of map.spawns.red) for (const b of map.spawns.blue) assert.equal(sees(r, b), false, `spawn (${r.x}, ${r.z}) sees spawn (${b.x}, ${b.z})`)
})

test('Relay: no spawn-room exit looks straight at an enemy exit, and no spawn sees one', () => {
  const red = DOORS.map((z) => ({ x: -25.75, y: 0, z })), blue = DOORS.map((z) => ({ x: 25.75, y: 0, z }))
  for (const a of red) for (const b of blue) assert.equal(sees(a, b), false, `exit z ${a.z} sees exit z ${b.z}`)
  for (const s of map.spawns.red) for (const b of blue) assert.equal(sees(s, b), false, `spawn z ${s.z} sees exit z ${b.z}`)
})

test('Relay: from the lane entrances you cannot see the far end of the lane', () => {
  // just outside each baffle, at the start of each lane
  for (const z of [12.5, 5, -9.5, -13.5]) assert.equal(sees({ x: -19, y: 0, z }, { x: 19, y: 0, z }), false, `lane at z ${z} is open end to end`)
})

test('Relay: every spawn can walk to the Core and to every pickup', () => {
  const core = map.points.find((p) => p.kind === 'core')
  for (const team of ['red', 'blue']) {
    const s = map.spawns[team][0]
    assert.ok(map.path([s.x, s.y, s.z], [core.x, core.y, core.z])?.length > 3, `${team} reaches the Core`)
    for (const pad of map.pads) assert.ok(map.path([s.x, s.y, s.z], [pad.x, pad.y, pad.z])?.length > 3, `${team} reaches the ${pad.weapon} pad at (${pad.x}, ${pad.z})`)
  }
})

test('Relay: each team has a bot route down each lane, and every waypoint can be walked to', () => {
  for (const team of ['red', 'blue']) {
    const s = map.spawns[team][0]
    for (const lane of ['north', 'mid', 'south']) {
      const pts = map.routes[team][lane]
      assert.ok(pts.length >= 4, `${team} ${lane} route`)
      for (const p of pts) assert.ok(map.path([s.x, s.y, s.z], [p.x, p.y, p.z])?.length >= 2, `${team} ${lane} waypoint (${p.x}, ${p.z})`)
    }
  }
})

test('Relay: each lane can be walked straight through at the centre line', () => {
  for (const lane of ['north', 'mid', 'south']) {
    const a = map.routes.red[lane].at(-1), b = map.routes.blue[lane].at(-1)
    const path = map.path([a.x, a.y, a.z], [b.x, b.y, b.z])
    assert.ok(path && path.length <= 9, `${lane}: ${path ? path.length + ' steps' : 'no way through'}`)
  }
})
