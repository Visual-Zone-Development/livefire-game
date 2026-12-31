import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadMap, plan, seeded } from './helpers.mjs'
import { Sim, LocalSession } from '../src/core/sim.js'
import { matchRules } from '../src/core/rules.js'
import { spawnSpots } from '../src/core/spawns.js'
import { TUNING } from '../src/core/tuning.js'
import { Body } from '../src/core/body.js'

// Drillyard follows the layout of Halo 3's The Pit (owner, 2026-12-30): the bases and the middle
// sections in the same places, at heights read from pictures. Red's half is checked; Blue's is its mirror.
const map = loadMap('drillyard')
const data = plan('drillyard')
const spots = spawnSpots(map)
const EYE = TUNING.body.eye
/** The walkable height at (x, z) nearest to y. */
const ground = (x, z, y) => map.surfaceUnder(x, z, 0.3, y + 0.6)
const clear = (a, b, h = EYE) => map.clear([a.x, a.y + EYE, a.z], [b.x, b.y + h, b.z])
const sees = (a, b) => clear(a, b) || clear(a, b, TUNING.body.chest)
const at = (p) => [p.x, p.y, p.z]

test('Drillyard: each section stands at its own height, stepping up from the alley to the tower', () => {
  const sections = { alley: [-6, 33, -2], yard: [-24, 6, 0], 'south yard': [-23, -16, 1.2], basin: [-28, -30, 2.4], 'control room': [-10, 37, 3], base: [-46, -14, 3.6], 'centre platform': [-8, 4, 3.6], 'long hall': [-10, -34, 3.6], 'cross hall': [-5, -13, 4.6], tower: [-34, 18, 5] }
  for (const [name, [x, z, y]] of Object.entries(sections)) {
    assert.ok(Math.abs(ground(x, z, y) - y) < 0.05, `${name} is at ${ground(x, z, y)}, not ${y}`)
    assert.ok(Math.abs(ground(-x, z, y) - y) < 0.05, `${name}, on Blue's side`)
  }
})

test('Drillyard: every gun, route point, starting point and come-back spot can be reached from each base', () => {
  const targets = [...map.pads, ...spots, ...Object.values(map.routes).flatMap((lanes) => Object.values(lanes).flat())]
  for (const team of ['red', 'blue']) {
    const from = at(map.spawns[team][0])
    for (const lane of ['north', 'mid', 'south']) assert.ok(map.routes[team][lane].length >= 5, `${team} has a ${lane} route`)
    for (const p of targets) assert.ok(map.path(from, at(p))?.length, `${team} reaches (${at(p)})`)
  }
})

test('Drillyard: nobody can see an enemy at the start', () => {
  for (const r of map.spawns.red) for (const b of map.spawns.blue) assert.equal(sees(r, b), false)
})

test('Drillyard: the sections are walled off from each other: from anywhere, most of the map is out of sight', () => {
  const reachable = map.nav.nodes.filter((n) => map.path(at(map.spawns.red[0]), at(n)))
  const nodes = reachable.filter((_, i) => i % 6 === 0)
  let seen = 0, most = 0
  for (const a of nodes) {
    const n = nodes.filter((b) => a !== b && clear(a, b)).length
    seen += n
    // The sample can over-represent the open yard. Verify any apparent breach
    // against every reachable target before applying the same visibility cap.
    const fraction = n / nodes.length
    const visibility = fraction < 0.35 ? fraction : reachable.filter((b) => a !== b && clear(a, b)).length / reachable.length
    most = Math.max(most, visibility)
  }
  const share = seen / nodes.length ** 2
  assert.ok(share < 0.17, `${(share * 100).toFixed(1)}% of the map in view on average`)
  assert.ok(most < 0.35, `${(most * 100).toFixed(1)}% in view from the most open place`)
})

test('Drillyard: Team Deathmatch has 22 places to come back at, none on the runway\'s long line', () => {
  assert.equal(spots.length, 22)
  const ends = [{ x: -43, y: 0, z: 31 }, { x: 43, y: 0, z: 33 }]
  for (const s of spots) assert.ok(!ends.some((e) => e.x * s.x < 0 && sees(e, s)), `(${at(s)}) is in view from the far end of the runway`)
})

test('Drillyard: wherever four enemies stand, there is almost always a spot none of them sees or stands near', () => {
  const rnd = seeded(4), nodes = map.nav.nodes.filter((n) => n.y < 5.5)
  const tries = 200
  let none = 0
  for (let i = 0; i < tries; i++) {
    const enemies = Array.from({ length: 4 }, () => nodes[Math.floor(rnd() * nodes.length)])
    if (!spots.some((s) => enemies.every((e) => !sees(e, s) && Math.hypot(e.x - s.x, e.z - s.z) >= TUNING.spawn.danger))) none++
  }
  assert.ok(none <= tries * 0.02, `${none} of ${tries} placements left no safe spot`)
})

test('Drillyard: what you see of a slanted wall is within 0.3 m of what you walk into', () => {
  const polys = data.shapes.filter((s) => s.kind === 'poly' && s.y1 - s.y0 > 1)
  assert.ok(polys.length > 10)
  const inside = (pts, x, z) => pts.reduce((hit, [xa, za], i) => {
    const [xb, zb] = pts[(i + 1) % pts.length]
    return (za <= z) !== (zb <= z) && x < xa + ((z - za) / (zb - za)) * (xb - xa) ? !hit : hit
  }, false)
  for (const s of polys) {
    const strips = data.boxes.filter((b) => b.kind === s.surface && b.y0 === s.y0 && b.y1 === s.y1)
    const solid = (x, z) => strips.some((b) => x > b.x0 - 1e-6 && x < b.x1 + 1e-6 && z > b.z0 - 1e-6 && z < b.z1 + 1e-6)
    s.pts.forEach(([xa, za], i) => {
      const [xb, zb] = s.pts[(i + 1) % s.pts.length]
      const len = Math.hypot(xb - xa, zb - za)
      if (len < 1.5) return
      const side = inside(s.pts, (xa + xb) / 2 + (zb - za) / len * 0.05, (za + zb) / 2 - (xb - xa) / len * 0.05) ? 1 : -1
      const [nx, nz] = [side * (zb - za) / len, -side * (xb - xa) / len] // into the block
      for (let t = 0.7; t < len - 0.7; t += 0.25) {
        const x = xa + ((xb - xa) * t) / len, z = za + ((zb - za) * t) / len
        if (!inside(s.pts, x + nx * 0.72, z + nz * 0.72)) continue // a thin wall has no middle to test
        assert.ok(solid(x + nx * 0.36, z + nz * 0.36), `solid just behind the face at (${x.toFixed(1)}, ${z.toFixed(1)})`)
        const others = data.shapes.some((o) => o !== s && o.kind === 'poly' && o.surface === s.surface && o.y1 === s.y1 && inside(o.pts, x - nx * 0.36, z - nz * 0.36))
        if (!others) assert.ok(!strips.some((b) => inside(s.pts, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2) && x - nx * 0.36 > b.x0 && x - nx * 0.36 < b.x1 && z - nz * 0.36 > b.z0 && z - nz * 0.36 < b.z1), `nothing in the air in front of the face at (${x.toFixed(1)}, ${z.toFixed(1)})`)
      }
    })
  }
})

for (const mode of ['elimination', 'tdm']) {
  test(`Drillyard: bots find each other and fight in ${mode === 'tdm' ? 'Team Deathmatch' : 'Breakout'}`, () => {
    // A single Breakout round can be a sweep. Require fighting in each match
    // and scoring on both sides across different opening routes.
    const kills = { red: 0, blue: 0 }
    for (const seed of [1, 2, 3]) {
      const before = kills.red + kills.blue
      const net = new LocalSession({ spectate: true })
      const sim = new Sim({ net, map, mapName: 'drillyard', teamSize: 4, skill: 'normal', rnd: seeded(seed), rules: matchRules({ mode }) })
      const event = net.event.bind(net)
      net.event = (kind, d) => {
        const victim = kind === 'kill' && sim.players.get(d.to)
        if (victim) kills[victim.team === 'red' ? 'blue' : 'red']++
        return event(kind, d)
      }
      for (let t = 0; t < 60; t += 1 / 30) sim.update(1 / 30)
      assert.ok(kills.red + kills.blue >= before + 2, `at least two kills in a minute for seed ${seed}`)
    }
    assert.ok(kills.red >= 1 && kills.blue >= 1, `both teams score across the three matches: ${kills.red}–${kills.blue}`)
  })
}

test('Drillyard: every ramp can be walked end to end in both directions without jumping', () => {
  for (const ramp of data.ramps) {
    const axis = ramp.rise[1]
    const length = ramp[axis + '1'] - ramp[axis + '0']
    for (const uphill of [true, false]) {
      const sign = (ramp.rise[0] === '+' ? 1 : -1) * (uphill ? 1 : -1)
      const start = { x: (ramp.x0 + ramp.x1) / 2, z: (ramp.z0 + ramp.z1) / 2 }
      start[axis] -= sign * (length / 2 + 0.5)
      const yaw = axis === 'x' ? sign * Math.PI / 2 : sign === 1 ? 0 : Math.PI
      const b = new Body(start.x, uphill ? ramp.y0 : ramp.y1, start.z, yaw)
      const target = length + 0.95
      const label = `from (${start.x}, ${start.z}) along ${axis} at y=${b.y}`
      assert.ok(!map.collides(b.x, b.y, b.z, TUNING.body.radius, TUNING.body.height), label)
      for (let i = 0; i < 150 && sign * (b[axis] - start[axis]) < target; i++) {
        b.step({ mz: 1 }, 1 / 60, map)
        assert.ok(!b.clamber, label)
      }
      assert.ok(sign * (b[axis] - start[axis]) >= target, label)
      assert.ok(Math.abs(b.y - (uphill ? ramp.y1 : ramp.y0)) < 0.15, label)
    }
  }
})
