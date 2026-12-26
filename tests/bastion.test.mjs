import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadMap, seeded } from './helpers.mjs'
import { Body } from '../src/core/body.js'
import { Sim, LocalSession } from '../src/core/sim.js'
import { TUNING } from '../src/core/tuning.js'

// Bastion's layout (owner, 2026-12-05 and 2026-12-06): several ways onto the high ground on each side,
// a Core deck that is the hub of the upper level, with cover, and (0.28.0) Blue's half is Red's turned
// half a turn: each team's tower is on its own left, and the two towers see each other on the diagonal.
// Red's half is checked; Blue's is the same turned round (`turn`).
const map = loadMap('bastion')
const EYE = 1.62
const U = 3 // the upper level
/** Whether a soldier at a can see one at b: eye to eye or eye to chest (or, crouched, at those heights). */
function sees(a, b, heights = [EYE, 1.0]) {
  for (const h of heights) {
    const o = [a.x, a.y + EYE, a.z]
    const d = [b.x - a.x, b.y + h - (a.y + EYE), b.z - a.z]
    const len = Math.hypot(...d)
    if (!(map.ray(o, d.map((v) => v / len), len) < len - 0.01)) return true
  }
  return false
}
function area(x0, x1, z0, z1, y, step) {
  const out = []
  for (let x = x0; x <= x1 + 1e-6; x += step) for (let z = z0; z <= z1 + 1e-6; z += step) out.push({ x, y, z })
  return out
}
const share = (from, to) => {
  let n = 0, k = 0
  for (const a of from) for (const b of to) (n++, sees(a, b) && k++)
  return k / n
}
const RED_BALCONY = area(-15.8, -10.4, 7.4, 12.8, U, 0.6)
const turn = (p) => ({ ...p, x: -p.x, z: -p.z })
const BLUE_BALCONY = RED_BALCONY.map(turn)
const DECK = area(-3.8, 3.8, -3.8, 3.8, U, 0.5)

test('Bastion: no spawn sees an enemy spawn', () => {
  for (const r of map.spawns.red) for (const b of map.spawns.blue) assert.equal(sees(r, b), false, `spawn z ${r.z} sees spawn z ${b.z}`)
})

test('Bastion: the walkways\' low walls hide someone crouched behind them from the far end', () => {
  // owner, 2026-12-06: the head-high blocks on the walkways went; low walls took their place
  const crouched = [1.0, 0.7]
  for (const x of [-10, -5.5]) assert.equal(sees({ x: 11, y: U, z: 13.9 }, { x: x - 0.4, y: U, z: 13.9 }, crouched), false, `behind the catwalk wall at x ${x}`)
  assert.equal(sees({ x: 15, y: U, z: -14.5 }, { x: -4.4, y: U, z: -14.8 }, crouched), false, 'behind the tunnel roof\'s wall')
})

test('Bastion: the two towers see each other across the Core deck, and neither sees into the other base', () => {
  // owner, 2026-12-06: a Longshot on each tower, "and they see each other diagonally"
  assert.ok(share(RED_BALCONY, BLUE_BALCONY) > 0.25, `tower to tower: ${share(RED_BALCONY, BLUE_BALCONY).toFixed(2)}`)
  assert.equal(share(BLUE_BALCONY, map.spawns.red), 0, 'the Blue tower sees a Red spawn')
})

test('Bastion: a Longshot on each tower, a Carbine on each tunnel roof, one Scattergun under the Core', () => {
  const at = (weapon) => map.pads.filter((p) => p.weapon === weapon).map((p) => [p.x, p.y, p.z])
  assert.deepEqual(at('longshot'), [[-14.5, U, 11.3], [14.5, U, -11.3]])
  assert.deepEqual(at('carbine'), [[-9.5, U, -13.5], [9.5, U, 13.5]])
  assert.deepEqual(at('scattergun'), [[0, 0, 0]])
})

test("Bastion: a Ranger on each forward post's roof, and the two see each other down the middle", () => {
  const rangers = map.pads.filter((p) => p.weapon === 'ranger')
  assert.deepEqual(rangers.map((p) => [p.x, p.y, p.z]), [[-25.25, U, 0], [25.25, U, 0]])
  assert.ok(sees(...rangers), 'the long lane it is for')
  for (const s of [...map.spawns.red, ...map.spawns.blue]) {
    const theirs = s.x < 0 ? rangers[1] : rangers[0]
    assert.equal(sees(theirs, s), false, 'nobody up there sees into the other base')
  }
})

test('Bastion: the Core deck has places to hold it from that no enemy high ground sees', () => {
  const enemy = [...BLUE_BALCONY, ...area(2, 15.8, -15.8, -13.3, U, 1), ...area(2, 11.8, 10.2, 15.8, U, 1)] // their tower, catwalk and tunnel roof
  const hidden = DECK.filter((d) => !enemy.some((e) => sees(e, d, [1.0, 0.7]))) // crouched
  assert.ok(hidden.length >= 30, `${hidden.length} of ${DECK.length} deck spots are hidden from the enemy's high ground`)
})

test('Bastion: every pad, route point and upper deck can be reached from each spawn', () => {
  const upper = { balcony: [-13, U, 8.5], catwalk: [-4, U, 15.5], 'north bridge': [-0.7, U, 8], deck: [-2, U, -2], 'tunnel roof': [-4, U, -14], 'forward post roof': [-25, U, 0] }
  for (const team of ['red', 'blue']) {
    const s = map.spawns[team][0], from = [s.x, s.y, s.z]
    for (const pad of map.pads) assert.ok(map.path(from, [pad.x, pad.y, pad.z])?.length > 1, `${team} reaches the ${pad.weapon} at (${pad.x}, ${pad.z})`)
    for (const lane of ['north', 'mid', 'south']) {
      assert.ok(map.routes[team][lane].length >= 4, `${team} ${lane} route`)
      for (const p of map.routes[team][lane]) assert.ok(map.path(from, [p.x, p.y, p.z])?.length >= 2, `${team} ${lane} waypoint (${p.x}, ${p.z})`)
    }
    for (const [name, [x, y, z]] of Object.entries(upper)) {
      const at = team === 'red' ? [x, y, z] : [-x, y, -z]
      assert.ok(map.path(from, at)?.length > 1, `${team} reaches the ${name}`)
    }
  }
})

/** Walk (and jump, if asked) from a spot facing a direction; returns the body. */
function climb(x, z, yaw, seconds, jumps = []) {
  const b = new Body(x, 0, z, yaw)
  for (let i = 0; i < Math.round(seconds * 60); i++) b.step({ mz: 1, jumpHeld: jumps.length > 0, jump: jumps.includes(i) }, 1 / 60, map)
  return b
}
const FACE = { x: Math.PI / 2, negX: -Math.PI / 2, z: 0, negZ: Math.PI }

test('Bastion: each side has several ways onto its high ground, and each one works', () => {
  assert.ok(climb(-23.4, 14.5, FACE.x, 1.6).y > U - 0.01, 'the base ramp to the catwalk')
  assert.ok(climb(-3, 11.75, FACE.negX, 1.6).y > U - 0.01, 'the ramp from mid onto the balcony')
  assert.ok(climb(-13.4, 3.5, FACE.z, 1.2, [20]).y > U - 0.01, 'the crate under the balcony')
  assert.ok(climb(-19.5, -14.7, FACE.x, 1.6).y > U - 0.01, 'the base ramp to the tunnel roof')
  assert.ok(climb(-10.8, -7, FACE.negZ, 1.2, [20]).y > U - 0.01, 'the crate onto the tunnel roof')
  assert.ok(climb(-11, 0, FACE.x, 1.6).y > U - 0.01, 'the ramp to the Core deck')
  for (const z of [3, -3]) assert.ok(climb(-35, z, FACE.x, 1.6).y > U - 0.01, `the ramp to the forward post's roof at z ${z}`)
})

test('Bastion: the catwalk runs flush to the north wall, with no gap behind it to drop or see through', () => {
  // owner, 2026-12-05: from the Red spawn there was an opening on the left of the bridge
  // Red's catwalk runs from its tower to the centre line, where Blue's tunnel roof carries on; Blue's is the same, turned
  for (const s of [1, -1]) for (let x = -15.8; x <= 11.8; x += 0.4) {
    assert.equal(map.surfaceUnder(x * s, 15.8 * s, 0.3, U + 0.5), U, `the walkway at x ${(x * s).toFixed(1)} is walkable against the wall`)
    assert.ok(map.ray([x * s, 1, 15.8 * s], [0, 1, 0], 10) < 2, `no opening up through the walkway at x ${(x * s).toFixed(1)}`)
  }
})

test('Bastion: the spawns have room to step out, and the forward post hides the run down the middle', () => {
  // owner, 2026-12-05: the cover walls directly in front of the spawns are gone. 2026-12-06: a forward
  // post stands 14 m out, with a ramp to its roof either side of its doorway
  for (const team of ['red', 'blue']) {
    const s = team === 'red' ? 1 : -1
    for (const p of map.spawns[team]) {
      assert.ok(Math.abs(p.z) < 3.75, `${team} spawn z ${p.z} starts within the deck's width`)
      for (let d = 0; d <= 5; d += 0.5) assert.ok(!map.collides(p.x + d * s, 0, p.z, 0.4, 1.8), `${team} spawn z ${p.z}: clear ${d} m ahead`)
    }
    for (const p of map.spawns[team]) for (const x of [-12, -6]) for (const z of [-2, 0, 2]) assert.equal(sees(p, { x: x * s, y: 0, z }), false, `${team} spawn z ${p.z} sees down the middle to x ${x * s}`)
    for (const z of [-7, -5, -3, 3, 5, 7]) assert.ok(!map.collides(-19.25 * s, 0, z, 0.4, 1.8), `${team}: no wall where the cover wall stood, z ${z}`)
  }
})

test('Bastion: bots do not try to clamber through the tunnel wall onto the crate outside it', () => {
  // The crate is 1.2 m up, an easy clamber, but from inside the tunnel the 2.7 m wall is in the way.
  const path = map.path([-11, 0, -11], [-10.8, 1.2, -9.3]) // Red's tunnel (Blue's is on the north side)
  assert.ok(path, 'there is a way round')
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i]
    const crosses = (a.z < -10.5 && b.z > -10) || (b.z < -10.5 && a.z > -10)
    const x = Math.abs((a.x + b.x) / 2) // the wall's pieces: |x| 1..5 and 7..12 (doorways between, the mouth beyond)
    assert.ok(!crosses || !((x > 1 && x < 5) || (x > 7 && x < 12)), `step ${i} goes through the wall at x ${x.toFixed(1)}`)
  }
})

test('bots spread across the lanes on Bastion instead of all running to one place', () => {
  const net = new LocalSession({ spectate: true })
  const sim = new Sim({ net, map, mapName: 'bastion', teamSize: 3, skill: 'normal', rnd: seeded(11) })
  const dt = 1 / 30
  const laneOf = (p) => (p.z > 5 ? 'north' : p.z < -5 ? 'south' : 'mid')
  const counts = {}
  for (let t = 0, next = TUNING.round.preTime + 1; t < TUNING.round.preTime + 4; t += dt) {
    sim.update(dt)
    if (t < next) continue
    next += 0.5
    for (const [id, p] of Object.entries(net.state.p)) ((counts[id] ??= {})[laneOf(p)] = (counts[id][laneOf(p)] ?? 0) + 1)
  }
  for (const team of ['red', 'blue']) {
    const mine = Object.entries(net.state.p).filter(([, p]) => p.t === team)
    const lanes = mine.map(([id]) => Object.entries(counts[id]).sort((x, y) => y[1] - x[1])[0][0])
    assert.ok(new Set(lanes).size >= 2, `${team} keeps to ${new Set(lanes).size} lane(s): ${lanes.join(', ')}`)
  }
})

test('the bases sit well back: a sprint from a spawn to the Core deck\'s ramp takes close to three seconds', () => {
  // owner, 2026-12-05: "it should take a little longer to get into fighting positions"
  const spawns = map.spawns.red
  const ramp = { x0: -10 } // the foot of Red's ramp up to the deck, 4 m wide about z 0
  for (const s of spawns) {
    const run = Math.hypot(ramp.x0 - s.x, Math.max(0, Math.abs(s.z) - 2))
    assert.ok(run / TUNING.move.sprint > 2.2, `the spawn at z ${s.z} is ${run.toFixed(1)} m from the ramp`)
    assert.ok(run / TUNING.move.sprint < 3.5, 'but not a trek')
  }
  assert.ok(map.spawns.blue[0].x - spawns[0].x >= 60, 'the two teams start at least 60 m apart')
})
