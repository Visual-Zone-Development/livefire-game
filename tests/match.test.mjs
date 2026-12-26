import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadMap, seeded } from './helpers.mjs'
import { Match, timeUpWinner } from '../src/core/round.js'
import { Sim, LocalSession } from '../src/core/sim.js'
import { TUNING, WEAPONS } from '../src/core/tuning.js'

const ALL = { alive: [4, 4], totals: [460, 460] }

function toLive(m) {
  m.tick(TUNING.round.preTime + 0.01, ALL)
  assert.equal(m.phase, 'live')
}

test('a round goes live after the pre-round countdown', () => {
  const m = new Match()
  assert.equal(m.tick(1, ALL), null)
  assert.equal(m.phase, 'pre')
  assert.equal(m.tick(TUNING.round.preTime, ALL), 'live')
})

test('the pre-round countdown lasts 3 seconds', () => {
  const m = new Match()
  assert.equal(TUNING.round.preTime, 3)
  assert.equal(m.tick(2.95, ALL), null)
  assert.equal(m.tick(0.1, ALL), 'live')
})

test('wiping out a team ends the round and scores it', () => {
  const m = new Match()
  toLive(m)
  assert.equal(m.tick(0.1, { alive: [2, 0], totals: [100, 0] }), 'over')
  assert.equal(m.winner, 0)
  assert.deepEqual(m.score, [1, 0])
  assert.equal(m.why, 'elimination')
})

test('on time, more players alive wins, then more shield and health, else a draw', () => {
  assert.equal(timeUpWinner([3, 2], [10, 400]), 0)
  assert.equal(timeUpWinner([2, 2], [150, 220]), 1)
  assert.equal(timeUpWinner([2, 2], [200, 200]), -1)
  const m = new Match()
  toLive(m)
  assert.equal(m.tick(TUNING.round.liveTime + 0.01, { alive: [2, 2], totals: [200, 200] }), 'over')
  assert.equal(m.winner, -1)
  assert.deepEqual(m.score, [0, 0], 'a draw scores nobody')
})

test('a team reaching 5 round wins goes to results', () => {
  const m = new Match()
  for (let r = 0; r < 5; r++) {
    toLive(m)
    m.tick(0.1, { alive: [0, 3], totals: [0, 300] })
    const next = m.tick(TUNING.round.overTime + 0.01, ALL)
    assert.equal(next, r < 4 ? 'next' : 'results')
  }
  assert.deepEqual(m.score, [0, 5])
  assert.equal(m.phase, 'results')
})

test('every pad is out from the start of every round, the Longshot too (owner, 2026-12-06)', () => {
  const net = new LocalSession({ spectate: true })
  const sim = new Sim({ net, map: loadMap('bastion'), mapName: 'bastion', teamSize: 1, rnd: seeded(3) })
  assert.ok(sim.pads.some((p) => p.weapon === 'longshot'), 'Bastion has a Longshot pad')
  assert.ok(sim.pads.every((p) => p.on), 'all out at the start')
  for (const p of sim.pads) p.on = false
  sim.spawnAll()
  assert.ok(sim.pads.every((p) => p.on), 'all back on after a new round')
})

test('a pad can still be held back by TUNING.pickup.delay (for a mode that wants it)', (t) => {
  TUNING.pickup.delay.longshot = 10
  t.after(() => delete TUNING.pickup.delay.longshot)
  const net = new LocalSession({ spectate: true })
  const sim = new Sim({ net, map: loadMap('bastion'), mapName: 'bastion', teamSize: 1, rnd: seeded(3) })
  const longshots = () => sim.pads.filter((p) => p.weapon === 'longshot')
  assert.ok(longshots().every((p) => !p.on), 'held back at the start')
  assert.ok(sim.pads.filter((p) => p.weapon !== 'longshot').every((p) => p.on), 'the rest are out')
  let cameOn = false
  for (let i = 0; i < 120 * 30 && !cameOn; i++) {
    sim.update(1 / 30)
    if (sim.match.phase !== 'live') continue
    if (sim.match.liveFor < 9.9) assert.ok(longshots().every((p) => !p.on), 'still held before its time')
    else if (sim.match.liveFor > 10.1) cameOn = longshots().every((p) => p.on)
  }
  assert.ok(cameOn, 'out once its time has come')
})

test('a bot winds its arm up before the grenade leaves, so everyone sees the throw coming', () => {
  const net = new LocalSession({ spectate: true })
  const sim = new Sim({ net, map: loadMap('bastion'), mapName: 'bastion', teamSize: 4, rnd: seeded(11) })
  sim.update(TUNING.round.preTime + 0.1)
  const dt = 1 / 30
  let wound = null // { id, at, tn } when the first wind-up shows
  let left = null
  for (let t = 0; t < 600 && left === null; t += dt) {
    sim.update(dt)
    for (const [id, p] of Object.entries(net.state.p)) {
      assert.ok(p.tw >= p.tn, 'never a throw without its wind-up')
      if (!wound && p.tw > 0) wound = { id, at: t, tn: p.tn }
    }
    const w = wound && net.state.p[wound.id]
    if (w && w.tn > wound.tn) left = t - wound.at
    if (w && !w.al) wound = null // dropped mid wind-up: wait for the next
  }
  assert.ok(left !== null, 'someone threw a grenade')
  assert.ok(Math.abs(left - TUNING.grenade.windup) <= dt * 2, `the grenade left ${left.toFixed(2)} s after the wind-up began`)
})

for (const mapName of ['bastion', 'grid', 'relay']) {
  test(`a seeded 4v4 bot match on ${mapName} plays rounds to a result`, () => {
    const net = new LocalSession({ spectate: true })
    const events = []
    net.on('event', (e) => events.push(e))
    const sim = new Sim({ net, map: loadMap(mapName), mapName, teamSize: 4, skill: 'normal', rnd: seeded(mapName.length) })
    const dt = 1 / 30
    let t = 0
    while (sim.match.phase !== 'results' && t < 60 * 25) {
      sim.update(dt)
      t += dt
    }
    const kills = events.filter((e) => e.name === 'kill').length
    const rounds = events.filter((e) => e.name === 'over')
    const decisive = rounds.filter((e) => e.data.win >= 0).length
    assert.equal(sim.match.phase, 'results', `reached results (rounds ${rounds.length}, kills ${kills}, ${t.toFixed(0)} s)`)
    assert.ok(decisive >= 5, 'rounds had winners')
    assert.ok(kills >= 20, `bots fight (${kills} kills)`)
    console.log(`# ${mapName}: ${rounds.length} rounds, ${kills} kills, ${(t / 60).toFixed(1)} min, score ${sim.match.score.join('-')}, elimination ${rounds.filter((e) => e.data.why === 'elimination').length}`)
  })
}

test('every copy can see who is reloading and when a grenade was thrown', () => {
  const net = new LocalSession({ me: 'you' })
  const sim = new Sim({ net, map: loadMap('bastion'), mapName: 'bastion', teamSize: 1, rnd: seeded(5) })
  sim.update(TUNING.round.preTime + 0.1)
  const me = net.state.p.you
  assert.equal(me.rl, 0)
  assert.equal(me.tn, 0)
  net.setInput({ x: me.x, y: me.y, z: me.z, yw: 0, pt: 0, w: me.w, fs: 0, rl: 1 })
  sim.update(1 / 30)
  assert.equal(net.state.p.you.rl, 1, 'a reload your copy reports')
  net.event('nade', { o: [me.x, me.y + 1.6, me.z], d: [0, 0, 1] })
  sim.update(1 / 30)
  assert.equal(net.state.p.you.tn, 1, 'a throw')
})

test('bots spread across the lanes on Relay instead of all running to one place', () => {
  const net = new LocalSession({ spectate: true })
  const sim = new Sim({ net, map: loadMap('relay'), mapName: 'relay', teamSize: 4, skill: 'normal', rnd: seeded(11) })
  const dt = 1 / 30
  const laneOf = (p) => (p.z > 7.25 ? 'north' : p.z < -7.25 ? 'south' : 'mid')
  // Sample the approach, twice a second from 1 s to 4 s into the round: a bot's lane is where it spends
  // most of it (one sample can catch a bot in a doorway). Once the teams meet, bots hunt whoever they
  // saw and leave their lanes; that's fighting, not bunching up.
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
    assert.ok(new Set(lanes).size >= 3, `${team} keeps to ${new Set(lanes).size} lane(s): ${lanes.join(', ')}`)
    const at = mine.map(([, p]) => p)
    let close = 0
    for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) if (Math.hypot(at[i].x - at[j].x, at[i].z - at[j].z) < 4) close++
    assert.ok(close <= 1, `${team}: ${close} pairs within 4 m of each other`)
  }
})

test('no bot stands still for long in a live round (issue #4: bots at the end of their lane went after nobody)', () => {
  for (const [mapName, seed] of [['relay', 2], ['relay', 3], ['bastion', 1], ['grid', 2]]) {
    const net = new LocalSession({ spectate: true })
    const sim = new Sim({ net, map: loadMap(mapName), mapName, teamSize: 4, skill: 'normal', rnd: seeded(seed) })
    const dt = 1 / 30
    const last = new Map(), still = new Map()
    for (let t = 0; t < 150; t += dt) {
      sim.update(dt)
      for (const p of sim.players.values()) {
        const b = p.body, prev = last.get(p.id)
        last.set(p.id, { x: b.x, z: b.z })
        if (!prev || !p.vitals.alive || sim.match.phase !== 'live') {
          still.set(p.id, 0)
          continue
        }
        still.set(p.id, Math.hypot(b.x - prev.x, b.z - prev.z) < 0.02 ? (still.get(p.id) ?? 0) + dt : 0)
        assert.ok(still.get(p.id) < 6, `${mapName} seed ${seed}: ${p.id} stood still 6 s at (${b.x.toFixed(1)}, ${b.z.toFixed(1)}), goal ${p.brain?.goalKind}`)
      }
    }
  }
})

test('a shot you fired just before you died still counts (favour the shooter), but not long after', () => {
  const net = new LocalSession({ me: 'you' })
  // 2v2, so the round goes on after you drop (a round already decided isn't reopened by a late report)
  const sim = new Sim({ net, map: loadMap('bastion'), mapName: 'bastion', teamSize: 2, rnd: seeded(5) })
  sim.update(TUNING.round.preTime + 0.1)
  const you = sim.players.get('you')
  const foe = [...sim.players.values()].find((p) => p.team !== you.team)
  const shoot = () => net.event('shot', { to: foe.id, code: 'sidearm', dmg: WEAPONS.sidearm.dmg, head: false })
  you.vitals.alive = false
  you.vitals.health = 0
  sim.update(1 / 60)
  const before = foe.vitals.shield
  shoot()
  assert.ok(foe.vitals.shield < before, 'a report a moment after death lands')
  for (let t = 0; t < 1; t += 1 / 30) sim.update(1 / 30)
  const later = foe.vitals.shield + foe.vitals.health
  shoot()
  assert.equal(foe.vitals.shield + foe.vitals.health, later, 'a report a second later does not')
})

test('two soldiers never spawn on the same spot, even on a map with fewer spawns than players', () => {
  const full = loadMap('bastion')
  const map = { ...full, spawns: { red: full.spawns.red.slice(0, 1), blue: full.spawns.blue.slice(0, 1) } }
  const net = new LocalSession({ spectate: true })
  const sim = new Sim({ net, map, mapName: 'bastion', teamSize: 3, rnd: seeded(1) })
  const at = [...sim.players.values()].map((p) => p.body)
  for (let i = 0; i < at.length; i++)
    for (let j = i + 1; j < at.length; j++) assert.ok(Math.hypot(at[i].x - at[j].x, at[i].z - at[j].z) > 0.8, `soldiers ${i} and ${j} overlap`)
  for (const b of at) assert.ok(!map.collides(b.x, b.y, b.z, TUNING.body.radius, TUNING.body.height), 'and none inside a wall')
})

test('the host holds your recharge while your copy says you jumped or slid out of a sprint', () => {
  // on the range, where nothing shoots back
  const net = new LocalSession({ me: 'you' })
  const sim = new Sim({ net, map: loadMap('range'), mapName: 'range', range: true })
  sim.update(0.1)
  const you = sim.players.get('you')
  you.vitals.hurt(30)
  const row = { x: you.body.x, y: you.body.y, z: you.body.z, yw: 0, pt: 0, w: 'smg', fs: 0, hr: 1 }
  net.setInput(row)
  for (let t = 0; t < TUNING.vitals.regenDelay + 1; t += 1 / 30) sim.update(1 / 30)
  assert.equal(you.vitals.shield, TUNING.vitals.shield - 30, 'no recharge while held')
  net.setInput({ ...row, hr: 0 })
  for (let t = 0; t < TUNING.vitals.regenDelay + 2; t += 1 / 30) sim.update(1 / 30)
  assert.ok(you.vitals.shield > TUNING.vitals.shield - 30, 'recharging once you stop')
})

test('on time with players and shield and health level, the team that dealt more damage this round wins', () => {
  assert.equal(timeUpWinner([2, 2], [200, 200], [150, 90]), 0)
  assert.equal(timeUpWinner([2, 2], [200, 200], [40, 90]), 1)
  assert.equal(timeUpWinner([2, 2], [200, 200], [90, 90]), -1, 'still a draw when that is level too')
  assert.equal(timeUpWinner([3, 2], [100, 400], [0, 500]), 0, 'players alive still come first')
  const m = new Match()
  m.tick(TUNING.round.preTime + 0.01, ALL)
  m.tick(TUNING.round.liveTime + 0.01, { alive: [2, 2], totals: [200, 200], dealt: [10, 60] })
  assert.equal(m.winner, 1)
  assert.equal(m.why, 'time, more damage dealt')
})

test('the host counts each team’s damage dealt to the other team, round by round', () => {
  const net = new LocalSession({ me: 'you' })
  const sim = new Sim({ net, map: loadMap('bastion'), mapName: 'bastion', teamSize: 2, rnd: seeded(9) })
  sim.update(TUNING.round.preTime + 0.1)
  const foe = [...sim.players.values()].find((p) => p.team === 'blue')
  net.event('shot', { to: foe.id, code: 'sidearm', dmg: WEAPONS.sidearm.dmg, head: false })
  assert.deepEqual(sim.dealt, [WEAPONS.sidearm.dmg, 0])
  sim.spawnAll()
  assert.deepEqual(sim.dealt, [0, 0], 'a new round starts from nothing')
})

test("match setup's pickup list is read from the plan: Bastion's pads, most first", async () => {
  const { padCounts } = await import('../src/core/map.js')
  const { plan } = await import('./helpers.mjs')
  assert.deepEqual(padCounts(plan('bastion').points), [{ weapon: 'carbine', n: 2 }, { weapon: 'longshot', n: 2 }, { weapon: 'ranger', n: 2 }, { weapon: 'scattergun', n: 1 }])
  assert.deepEqual(padCounts(plan('range').points.filter((p) => !p.kind.startsWith('pad-'))), [])
})

test('the mouse fires while zoom is held: each button is tracked on its own', async () => {
  const { mouseButton } = await import('../src/controls.js')
  const mouse = { fire: false, zoom: false }
  Object.assign(mouse, mouseButton(2, true))
  assert.deepEqual(mouse, { fire: false, zoom: true }, 'right button: zoomed')
  Object.assign(mouse, mouseButton(0, true))
  assert.deepEqual(mouse, { fire: true, zoom: true }, 'left button with it: a shot through the scope')
  Object.assign(mouse, mouseButton(0, false))
  assert.deepEqual(mouse, { fire: false, zoom: true }, 'letting go of fire keeps the zoom')
  Object.assign(mouse, mouseButton(1, true))
  assert.deepEqual(mouse, { fire: false, zoom: true }, 'the middle button is neither')
})

test('a flick of the mouse wheel swaps guns once; another flick swaps back', async () => {
  const { WheelSwap } = await import('../src/controls.js')
  const gap = TUNING.look.wheelGap
  const wheel = new WheelSwap(gap)
  // one notch, then a trackpad-style burst of events 16 ms apart for half a second: one swap
  const swaps = [wheel.wheel(100, 1)]
  for (let t = 1.016; t < 1.5; t += 0.016) swaps.push(wheel.wheel(3, t))
  assert.equal(swaps.filter(Boolean).length, 1, 'a burst is one swap, not one per event')
  assert.equal(wheel.wheel(-100, 1.5 + gap), true, 'once the wheel has been still, the next flick swaps (either way)')
  assert.equal(wheel.wheel(0, 3), false, 'an event that moved nothing (sideways on a trackpad) is not a flick')
})
