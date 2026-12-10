// Atrium, the map for both game types: two keeps hidden from each other by the rotunda, three
// ramps onto each keep's roof, a rotunda of two floors, spawn spots that are hard to watch, and everything walkable.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadMap, plan, seeded } from './helpers.mjs'
import { TUNING } from '../src/core/tuning.js'
import { spawnSpots } from '../src/core/spawns.js'
import { Sim, LocalSession } from '../src/core/sim.js'
import { matchRules } from '../src/core/rules.js'

const map = loadMap('atrium')
const spots = spawnSpots(map)
const B = TUNING.body
const nodes = map.nav.nodes
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const sees = (a, b) => {
  const eye = [a.x, a.y + B.eye, a.z]
  return map.clear(eye, [b.x, b.y + B.chest, b.z]) || map.clear(eye, [b.x, b.y + B.eye, b.z])
}
const ROOF = 3
const onRedRoof = (n) => Math.abs(n.y - ROOF) < 0.2 && n.x < -35 && Math.abs(n.z) <= 8
const onBlueRoof = (n) => Math.abs(n.y - ROOF) < 0.2 && n.x > 35 && Math.abs(n.z) <= 8

test('Atrium: neither keep sees into the other, from its roof or its foot', () => {
  for (const r of map.spawns.red) for (const b of map.spawns.blue) assert.ok(!sees(r, b) && !sees(b, r), 'start to start')
  // the canopy's top is out of reach (checked below), so it isn't a place to see from
  const red = nodes.filter((n) => n.x < -35.5 && Math.abs(n.z) < 7.5 && n.y < 6)
  const blue = nodes.filter((n) => n.x > 35.5 && Math.abs(n.z) < 7.5 && n.y < 6)
  const start = map.spawns.red[0]
  for (const n of nodes.filter((n) => n.y > 6).slice(0, 8)) assert.ok(!map.path([start.x, start.y, start.z], [n.x, n.y, n.z])?.length, `the canopy at (${n.x}, ${n.z}) can be reached`)
  assert.ok(red.some(onRedRoof) && blue.some(onBlueRoof), 'both floors of both keeps are checked')
  for (const a of red) for (const b of blue) assert.ok(!sees(a, b), `(${a.x}, ${a.y}, ${a.z}) sees (${b.x}, ${b.y}, ${b.z})`)
})

test("Atrium: each keep is solid, with no room inside, and its roof has three ramps up: one big one at the front and one down each side", () => {
  const start = map.spawns.red[0]
  const roof = [-40, ROOF, 3]
  assert.ok(map.path([start.x, start.y, start.z], roof)?.length, 'the roof can be reached')
  assert.ok(!nodes.some((n) => n.y < 2 && n.x > -44 && n.x < -35.5 && Math.abs(n.z) < 7.5), 'nowhere to stand inside the keep')
  // One ramp down the front and one down each side, each arriving at a different edge of the roof
  const arrivals = {
    'the ramp down the front': nodes.some((n) => n.y > 0.5 && n.y < 2.5 && n.x > -35 && n.x < -29 && Math.abs(n.z) < 4),
    'the ramp down the north side': nodes.some((n) => n.y > 0.5 && n.y < 2.5 && n.x > -41 && n.x < -38 && n.z > 8 && n.z < 14),
    'the ramp down the south side': nodes.some((n) => n.y > 0.5 && n.y < 2.5 && n.x > -41 && n.x < -38 && n.z < -8 && n.z > -14)
  }
  const ramps = map.ramps.filter((r) => r.x1 <= -29 && r.x0 >= -41)
  assert.deepEqual(ramps.map((r) => r.rise).sort(), ['+z', '-x', '-z'], 'one ramp down the front, one down each side')
  const front = ramps.find((r) => r.rise === '-x')
  assert.ok(front.z1 - front.z0 >= 7, `the front ramp is ${front.z1 - front.z0} m wide`)
  for (const [way, there] of Object.entries(arrivals)) assert.ok(there, `${way} is walkable`)
  for (const from of [[-39.5, 0, 15], [-39.5, 0, -15], [-27, 0, 0]]) assert.ok(map.path(from, roof)?.length, `the roof is reached from (${from})`)
})

test('Atrium: nothing sits on a ramp (a block left behind when the layout moves)', () => {
  const E = 0.01
  for (const r of map.ramps) {
    for (const b of map.solids) {
      if (b.kind === 'floor') continue
      const across = Math.min(b.x1, r.x1) - Math.max(b.x0, r.x0)
      const along = Math.min(b.z1, r.z1) - Math.max(b.z0, r.z0)
      const above = b.y1 > Math.min(r.y0, r.y1) + E && b.y0 < Math.max(r.y0, r.y1)
      assert.ok(!(across > E && along > E && above), `a ${b.kind} at (${b.x0}..${b.x1}, ${b.z0}..${b.z1}) is on the ramp at (${r.x0}..${r.x1}, ${r.z0}..${r.z1})`)
    }
  }
})

test('Atrium: every pad, route point and spawn spot can be walked to from each keep', () => {
  const targets = [...map.pads, ...spots, ...Object.values(map.routes).flatMap((lanes) => Object.values(lanes).flat())]
  assert.deepEqual(map.pads.map((p) => p.weapon).sort(), ['carbine', 'carbine', 'hammer', 'longshot'])
  for (const team of ['red', 'blue']) {
    const from = map.spawns[team][0]
    for (const t of targets) assert.ok(map.path([from.x, from.y, from.z], [t.x, t.y ?? 0, t.z])?.length, `${team} can walk to (${t.x}, ${t.z})`)
  }
})

test('Atrium: each flank has a roofed room at the deck\'s height, built against the walkway\'s ramp, the same north and south', () => {
  const sky = (x, z) => map.clear([x, 5.2, z], [x, 30, z])
  const roomFloor = (side) => map.solids.find((b) => b.kind === 'platform' && b.x0 === -13 && b.x1 === 0 && b.y1 === 3.5 && (side > 0 ? b.z0 === 19 && b.z1 === 28 : b.z0 === -28 && b.z1 === -19))
  for (const side of [1, -1]) {
    const name = side > 0 ? 'north' : 'south'
    assert.ok(roomFloor(side), `the ${name} room's floor`)
    assert.equal(sky(-8, side * 24), false, `the ${name} room has a roof`)
    // no gap: the walkway's ramp runs along the room's wall, edge to edge
    const ramp = map.ramps.find((r) => r.x0 === -13 && r.x1 === -3 && Math.abs(side > 0 ? r.z1 : r.z0) === 19)
    assert.ok(ramp, `the ${name} walkway ramp meets the room's wall`)
    for (const from of [[-14, 0, side * 17.5], [-21, 0, side * 26]]) {
      const up = map.path(from, [-8, 3.5, side * 24])
      assert.ok(up?.length, `the ${name} room is reached from (${from})`)
    }
  }
  // the north is the south turned over: every piece of the south room has its twin
  const room = (b, side) => b.x1 <= 0 && b.x0 >= -20 && side * (b.z0 + b.z1) / 2 >= 19 && b.y1 > 3.4
  for (const b of map.solids.filter((b) => room(b, -1))) {
    assert.ok(map.solids.some((o) => room(o, 1) && o.x0 === b.x0 && o.x1 === b.x1 && o.z0 === -b.z1 && o.z1 === -b.z0 && o.y0 === b.y0 && o.y1 === b.y1), `the north room has the twin of the south's ${b.kind} at (${b.x0}..${b.x1}, ${b.z0}..${b.z1})`)
  }
  const longshot = map.pads.find((p) => p.weapon === 'longshot')
  assert.ok(longshot.z < -20 && longshot.x === 0 && Math.abs(longshot.y - 3.5) < 0.01, 'the Longshot is in the south room, level between the teams')
})

test("Atrium: each team starts on its keep's roof, under a canopy on pillars, and walks straight down the front ramp", () => {
  for (const team of ['red', 'blue']) {
    for (const p of map.spawns[team]) {
      assert.ok(Math.abs(p.y - ROOF) < 0.01 && Math.abs(p.x) > 35, `${team} starts on the roof at (${p.x}, ${p.z})`)
      assert.equal(map.clear([p.x, p.y + B.eye, p.z], [p.x, 30, p.z]), false, `a canopy over (${p.x}, ${p.z})`)
    }
  }
  const start = map.spawns.red[0]
  const down = map.path([start.x, start.y, start.z], [-27, 0, 0])
  assert.ok(down?.length, 'from the start, down the front ramp')
  assert.ok(down.every((n) => Math.abs(n.z) < 4), 'the way out is straight down the front')
})

test('Atrium: the middle plays like Sanctuary: the Hammer in the very middle of an open bottom, in sight from the top, with a curved ramp up each side of the inside', () => {
  const r = (p) => Math.hypot(p.x, p.z)
  const gun = map.pads.find((p) => p.weapon === 'hammer')
  assert.deepEqual([gun.x, gun.y ?? 0, gun.z], [0, 0, 0], 'the Hammer is in the very middle, on the ground (owner, 2026-12-08: in place of the Scattergun)')
  const deck = nodes.filter((n) => Math.abs(n.y - 3.5) < 0.2 && r(n) > 5.5 && r(n) < 9)
  assert.ok(deck.some((n) => sees(n, { x: 0, y: 0, z: 0 })), 'the deck looks down on the Hammer')
  // the bottom is open: from each base's side you walk straight in to the gun on the ground
  for (const x of [-9, 9]) {
    const z = Math.sign(x) // each side's way in runs beside the foot of that side's ramp
    const way = map.path([x, 0, z], [0, 0, z])
    assert.ok(way?.length && way.every((n) => n.y < 0.1 && Math.abs(n.z) < 3), `straight in from x ${x}`)
  }
  // two curved ramps inside, each the other's half turn: one climbs round the north, one round the south
  const inside = map.ramps.filter((q) => Math.hypot((q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2) < 6)
  assert.ok(inside.length >= 20, `${inside.length} pieces of ramp inside`)
  const turned = (q) => inside.some((o) => o.x0 === -q.x1 && o.z0 === -q.z1 && o.y1 === q.y1)
  assert.ok(inside.every(turned), 'the two ramps are each other\'s half turn')
  const north = inside.filter((q) => q.z0 + q.z1 > 0)
  assert.deepEqual([...new Set(north.map((q) => q.rise))].sort(), ['+x', '+z'], 'the north ramp turns as it climbs: north, then east')
  for (const side of [1, -1]) {
    const up = map.path([-side * 4.5, 0, side * -0.4], [side * 4, 3.5, side * 4.5])
    assert.ok(up?.length, `the ${side > 0 ? 'north' : 'south'} ramp can be climbed`)
    assert.ok(up.every((n) => r(n) < 7.5), `the ${side > 0 ? 'north' : 'south'} ramp is climbed without leaving the rotunda`)
  }
})

test('Atrium: the rotunda is drawn smooth, and what you see stays within a few tenths of a metre of what you collide with', () => {
  // the bake draws the plan's shapes (true rings, smooth curved ramps) in place of the half-metre cells
  const shapes = plan('atrium').shapes ?? []
  const rings = shapes.filter((s) => s.kind === 'ring' && !['core', 'lamp', 'red', 'blue'].includes(s.surface))
  const spirals = shapes.filter((s) => s.kind === 'spiral')
  assert.equal(rings.length, 4, 'the deck, the railing and the two heights of wall round it')
  assert.equal(spirals.length, 2, 'the two curved ramps')
  const TOL = 0.3
  for (const s of rings) {
    // the deck counts where you stand at its height (where a curved ramp meets it, the ramp's top is the floor)
    const solid = (x, z) => s.surface === 'platform' ? Math.abs(map.surfaceUnder(x, z, 0.01, s.y1 + 0.1) - s.y1) < 0.05
      : map.solids.some((b) => b.kind === s.surface && b.y0 === s.y0 && b.y1 === s.y1 && b.x0 <= x && x <= b.x1 && b.z0 <= z && z <= b.z1)
    for (const [a0, a1] of s.arcs) {
      for (let a = a0 + 3; a <= a1 - 3; a += 2) {
        const c = Math.cos((a * Math.PI) / 180), sn = Math.sin((a * Math.PI) / 180)
        for (const r of [s.r0 + TOL, (s.r0 + s.r1) / 2, s.r1 - TOL]) assert.ok(solid(r * c, r * sn), `${s.surface} ${s.y0}..${s.y1}: drawn and solid at ${a}°, r ${r.toFixed(2)}`)
        if (s.surface !== 'platform' || s.r0 > 6) for (const r of [s.r0 - TOL - 0.25, s.r1 + TOL + 0.25]) assert.ok(!solid(r * c, r * sn), `${s.surface} ${s.y0}..${s.y1}: nothing solid past what's drawn at ${a}°, r ${r.toFixed(2)}`)
      }
    }
  }
  for (const s of spirals) {
    const h = (a) => Math.max(0, Math.min(1, (s.a0 - a) / (s.a0 - s.a1))) * s.top
    for (let a = s.a2 + 3; a <= s.a0 - 3; a += 3) {
      const t = ((a + s.turn) * Math.PI) / 180
      for (const r of [s.r0 + TOL, (s.r0 + s.r1) / 2, s.r1 - TOL]) {
        const under = map.surfaceUnder(r * Math.cos(t), r * Math.sin(t), 0.01, h(a) + 0.6)
        assert.ok(Math.abs(under - h(a)) <= 0.35, `curved ramp turned ${s.turn}°: drawn at ${h(a).toFixed(2)} m where you stand at ${under.toFixed(2)} m (${a}°, r ${r.toFixed(2)})`)
      }
    }
  }
})

test('Atrium: the deck\'s wall facing each base is chest-high opposite the starts, head-high either side, and still hides roof from roof', () => {
  // from the deck you see over the middle of it toward your base's front, and duck behind it at the sides
  const deckEye = 3.5 + B.eye
  const roofEye = 3 + B.eye
  for (const side of [-1, 1]) {
    const wallTop = (z) => Math.max(...map.solids.filter((b) => Math.min(side * b.x0, side * b.x1) >= 7 && Math.max(side * b.x0, side * b.x1) <= 10.1 && b.z0 <= z && b.z1 >= z && b.y0 >= 3.4).map((b) => b.y1).concat(0))
    for (const z of [-1, 0, 1]) assert.ok(wallTop(z) > roofEye && wallTop(z) < deckEye, `chest-high at z ${z} on the ${side < 0 ? 'west' : 'east'} side (${wallTop(z)} m)`)
    for (const z of [-5, 5]) assert.ok(wallTop(z) > deckEye, `head-high at z ${z} on the ${side < 0 ? 'west' : 'east'} side`)
    assert.ok(map.clear([side * 8.5, deckEye, 0], [side * 36, 3 + B.chest, 0]), `the deck sees over it to the ${side < 0 ? 'Red' : 'Blue'} keep's front`)
  }
})

test('Atrium: the rotunda in the middle has two floors you can walk into: the hall, open all round under the deck, and the deck by a walkway from each flank', () => {
  const r = (n) => Math.hypot(n.x, n.z)
  const hall = nodes.filter((n) => n.y < 0.3 && r(n) > 3.5 && r(n) < 9)
  const deck = nodes.filter((n) => Math.abs(n.y - 3.5) < 0.2 && r(n) > 3.5 && r(n) < 9)
  assert.ok(hall.length > 20 && deck.length > 20, `hall ${hall.length} places, deck ${deck.length}`)
  const start = map.spawns.red[0]
  for (const to of [hall[0], deck[0]]) assert.ok(map.path([start.x, start.y, start.z], [to.x, to.y, to.z])?.length, `(${to.x}, ${to.y}, ${to.z}) is reached from the keep`)
  const ways = {
    'the north walkway': nodes.some((n) => Math.abs(n.y - 3.5) < 0.2 && Math.abs(n.x) < 2 && n.z > 10 && n.z < 16),
    'the south walkway': nodes.some((n) => Math.abs(n.y - 3.5) < 0.2 && Math.abs(n.x) < 2 && n.z < -10 && n.z > -16)
  }
  for (const [way, there] of Object.entries(ways)) assert.ok(there, `${way} is walkable`)
  // under the deck the hall is open: from outside, most ways in are a clear line past the pillars
  const open = Array.from({ length: 32 }, (_, i) => (i / 32) * Math.PI * 2).filter((a) => map.clear([12 * Math.cos(a), B.eye, 12 * Math.sin(a)], [8.4 * Math.cos(a), B.eye, 8.4 * Math.sin(a)]))
  assert.ok(open.length >= 24, `${open.length} of 32 ways into the hall are open`)
})

test('Atrium: no line runs the length of either flank, base end to base end', () => {
  for (let z = -22; z <= 20; z += 1) {
    if (Math.abs(z) < 9) continue
    assert.equal(map.clear([-30, B.eye, z], [30, B.eye, z]), false, `a line runs the length of the map at z ${z}`)
  }
})

test('Atrium: sixteen spawn spots; the eight come-back spots are hard to watch, and the start points are hidden from the other keep', () => {
  assert.equal(spots.length, 16)
  // The start points are on each keep's open roof, behind railings (owner, 2026-12-08: fewer walls on
  // top, one big ramp down the front), so they can be seen from the middle; in Team Deathmatch the
  // spawn rating sends you elsewhere when they are watched. The rule for watching applies to the
  // come-back spots in the bays.
  const back = spots.filter((s) => s.y < 0.1)
  assert.equal(back.length, 8)
  let worst = 0
  let blind = 0
  for (const n of nodes) {
    const count = back.filter((s) => sees(n, s)).length
    worst = Math.max(worst, count)
    if (!count) blind++
  }
  assert.ok(worst <= 4, `one place sees ${worst} come-back spots`)
  assert.ok(blind >= nodes.length * 0.6, `${blind} of ${nodes.length} places see no come-back spot`)
  for (const s of back) {
    const watchers = nodes.filter((n) => flat(n, s) > 2 && sees(n, s))
    assert.ok(watchers.length <= nodes.length * 0.08, `(${s.x}, ${s.z}) is seen from ${watchers.length} of ${nodes.length} places`)
    assert.ok(Math.max(0, ...watchers.map((n) => flat(n, s))) <= 26, `(${s.x}, ${s.z}) is not seen from across the map`)
  }
  for (const [team, other] of [['red', onBlueRoof], ['blue', onRedRoof]]) {
    for (const s of map.spawns[team]) assert.ok(!nodes.filter(other).some((n) => sees(n, s)), `${team}'s start at (${s.x}, ${s.z}) is hidden from the other keep's roof`)
  }
})

test('Atrium: wherever four enemies stand, there is almost always a spot none of them sees or stands near', () => {
  const rnd = seeded(5)
  let none = 0
  const tries = 3000
  for (let i = 0; i < tries; i++) {
    const enemies = [0, 1, 2, 3].map(() => nodes[Math.floor(rnd() * nodes.length)])
    if (!spots.some((s) => enemies.every((e) => !sees(e, s) && flat(e, s) >= TUNING.spawn.danger))) none++
  }
  assert.ok(none <= tries * 0.02, `${none} of ${tries} placements left no safe spot`)
})

for (const mode of ['elimination', 'tdm']) {
  test(`a seeded 4v4 bot match of ${mode} on Atrium is played to a result, with nobody standing about`, () => {
    const net = new LocalSession({ spectate: true })
    const sim = new Sim({ net, map, mapName: 'atrium', teamSize: 4, skill: 'normal', rnd: seeded(2), rules: matchRules({ mode }) })
    const still = new Map()
    let worst = 0
    let t = 0
    for (; sim.match.phase !== 'results' && t < 60 * 14; t += 1 / 30) {
      sim.update(1 / 30)
      if (sim.match.phase !== 'live') continue
      for (const s of sim.players.values()) {
        const k = still.get(s.id)
        if (!k || !s.alive || Math.hypot(s.body.x - k.x, s.body.z - k.z) > 1) still.set(s.id, { x: s.body.x, z: s.body.z, t: 0 })
        else worst = Math.max(worst, (k.t += 1 / 30))
      }
    }
    assert.equal(sim.match.phase, 'results', `after ${t.toFixed(0)} s the score is ${sim.match.score}`)
    assert.ok(worst < 15, `a bot stood within a metre for ${worst.toFixed(1)} s`)
  })
}
