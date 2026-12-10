// Team Deathmatch: the rules you can choose, the match flow, respawns, the spawn shield, pickups
// coming back, and where the sim stands you when you come back (spawns.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadMap, seeded } from './helpers.mjs'
import { Match } from '../src/core/round.js'
import { Sim, LocalSession } from '../src/core/sim.js'
import { TUNING } from '../src/core/tuning.js'
import { MODES, matchRules, ruleRows, goalLine } from '../src/core/rules.js'
import { pickSpawn, rateSpot, spawnSpots } from '../src/core/spawns.js'

const ALL = { alive: [4, 4], totals: [460, 460] }
const TDM = (extra = {}) => matchRules({ mode: 'tdm', ...extra })
const DT = 1 / 30

function liveMatch(rules) {
  const m = new Match(rules)
  m.tick(TUNING.round.preTime + 0.01, ALL)
  assert.equal(m.phase, 'live')
  return m
}

/** A 1v1 Team Deathmatch with you (Red) and one bot (Blue), past the countdown. */
function duel(rules = TDM(), mapName = 'circuit') {
  const net = new LocalSession({ me: 'you' })
  const events = []
  net.on('event', (e) => events.push(e))
  const sim = new Sim({ net, map: loadMap(mapName), mapName, teamSize: 1, rnd: seeded(9), rules })
  sim.update(TUNING.round.preTime + 0.05)
  const you = sim.players.get('you')
  const bot = [...sim.players.values()].find((s) => s.bot)
  return { net, sim, events, you, bot }
}
/** Stop a bot doing anything, so only the test acts. */
const freeze = (bot) => (bot.brain = { think: () => ({ mx: 0, mz: 0 }) })
const run = (sim, seconds) => { for (let t = 0; t < seconds; t += DT) sim.update(DT) }
/** Kill a soldier outright through the sim's own shot report. */
function shoot(net, target, dmg = 80) {
  net.event('shot', { to: target.id, dmg, head: true, code: 'longshot' })
}

// ---- the rules you can choose -----------------------------------------------------------------

test('a match with no choices is Breakout: first to 5 rounds of 2:00, no respawns', () => {
  assert.deepEqual(matchRules(), { mode: 'elimination', scoreLimit: 5, timeLimit: 120, respawn: 0 })
  assert.deepEqual(matchRules({ mode: 'capture the flag' }), matchRules(), 'an unknown mode is the default one')
})

test('Team Deathmatch defaults to 40 kills, 8:00 and a 5 s respawn, and takes the numbers you choose', () => {
  assert.deepEqual(TDM(), { mode: 'tdm', scoreLimit: 40, timeLimit: 480, respawn: 5 })
  assert.deepEqual(TDM({ scoreLimit: 15, timeLimit: 300, respawn: 3 }), { mode: 'tdm', scoreLimit: 15, timeLimit: 300, respawn: 3 })
  assert.deepEqual(TDM({ scoreLimit: -2, timeLimit: NaN, respawn: 'soon' }), TDM(), 'a senseless number is the default')
})

test('every mode offers its own rule rows, each with its default among the options', () => {
  for (const mode of Object.keys(MODES)) {
    const rows = ruleRows(mode)
    assert.ok(rows.length >= 2, `${mode} has rules to choose`)
    for (const row of rows) {
      assert.ok(row.options.some((o) => o.value === row.value), `${mode} ${row.id}: the default ${row.value} is one of its options`)
      assert.equal(matchRules({ mode })[row.id], row.value)
    }
  }
  assert.deepEqual(ruleRows('tdm').map((r) => r.label), ['Kills to win', 'Time limit', 'Respawn'])
  assert.equal(ruleRows('tdm')[1].options[0].label, '5:00')
  assert.equal(goalLine('tdm', 40), 'First to 40 kills')
  assert.equal(goalLine('elimination', 5), 'First to 5 rounds')
})

// ---- the match flow ---------------------------------------------------------------------------

test('Team Deathmatch: a kill is a point, and the first team to the kill limit wins the match', () => {
  const m = liveMatch(TDM({ scoreLimit: 3 }))
  m.kill(0); m.kill(0); m.kill(1)
  assert.equal(m.tick(0.1, ALL), null)
  assert.deepEqual(m.score, [2, 1])
  m.kill(0)
  assert.equal(m.tick(0.1, ALL), 'over')
  assert.equal(m.winner, 0)
  assert.equal(m.why, 'kill limit')
  m.kill(1)
  assert.deepEqual(m.score, [3, 1], 'nothing scores once it is over')
  assert.equal(m.tick(TUNING.round.overTime + 0.01, ALL), 'results', 'one round: straight to the results')
})

test('Team Deathmatch: a team being wiped out for a moment does not end anything', () => {
  const m = liveMatch(TDM())
  assert.equal(m.tick(0.1, { alive: [0, 4], totals: [0, 460] }), null)
  assert.equal(m.phase, 'live')
})

test('Team Deathmatch: when the clock runs out the team with more kills wins, and level is a draw', () => {
  const ahead = liveMatch(TDM({ timeLimit: 300 }))
  ahead.kill(1)
  assert.equal(ahead.tick(299, ALL), null)
  assert.equal(ahead.tick(1.1, ALL), 'over')
  assert.equal(ahead.winner, 1)
  assert.equal(ahead.why, 'time, more kills')
  const level = liveMatch(TDM({ timeLimit: 300 }))
  level.tick(300.1, ALL)
  assert.equal(level.winner, -1)
  assert.equal(level.why, 'time, kills level')
})

test('Breakout takes the rounds to win and the round time you choose, and kills score nothing there', () => {
  const m = liveMatch(matchRules({ scoreLimit: 3, timeLimit: 90 }))
  assert.equal(m.timeLeft, 90)
  m.kill(0)
  assert.deepEqual(m.score, [0, 0])
  for (let r = 0; r < 3; r++) {
    if (r) m.tick(TUNING.round.preTime + 0.01, ALL)
    m.tick(0.1, { alive: [2, 0], totals: [100, 0] })
    assert.deepEqual(m.matchPoint, [r === 1, false], 'match point one round short of the limit')
    assert.equal(m.tick(TUNING.round.overTime + 0.01, ALL), r < 2 ? 'next' : 'results')
  }
})

// ---- respawns ---------------------------------------------------------------------------------

test('in Team Deathmatch the dead come back after the respawn time, whole, with the starting guns', () => {
  const { net, sim, events, you, bot } = duel(TDM({ respawn: 3 }))
  bot.arsenal.take('carbine')
  bot.grenades = 0
  shoot(net, bot)
  sim.update(DT)
  assert.equal(bot.alive, false)
  assert.deepEqual(sim.match.score, [1, 0], 'your kill is a point for Red')
  run(sim, 2.5)
  assert.equal(bot.alive, false, 'still down before the respawn time')
  assert.equal(net.state.p[bot.id].rs, 1, 'the wait is published in whole seconds')
  run(sim, 0.7)
  assert.equal(bot.alive, true)
  assert.equal(bot.vitals.total, TUNING.vitals.shield + TUNING.vitals.health)
  assert.equal(bot.arsenal.has('carbine'), false, 'the pickup is gone')
  assert.equal(bot.grenades, TUNING.grenade.perRound)
  const back = events.filter((e) => e.name === 'respawn')
  assert.equal(back.length, 1)
  assert.equal(back[0].data.id, bot.id)
  assert.equal(back[0].data.lf, bot.life, 'the event carries their new life')
  assert.equal(you.alive, true)
})

test('nobody respawns in Breakout', () => {
  const { net, sim, events, bot } = duel(matchRules())
  shoot(net, bot)
  run(sim, 4)
  assert.equal(bot.alive, false)
  assert.equal(events.some((e) => e.name === 'respawn'), false)
})

test('your own grenade killing you scores nothing for anyone', () => {
  const { sim, you } = duel()
  you.body.place(0, 1.5, 0, 0)
  you.vitals.hurt(100)
  sim.grenades.push({ id: 'g', g: { step: () => true, x: 0, y: 1.6, z: 0, owner: 'you', team: 'red', damageTo: () => 100, pushOn: () => [0, 0, 0] } })
  sim.update(DT)
  assert.equal(you.alive, false)
  assert.deepEqual(sim.match.score, [0, 0])
})

test('the host takes no position from the life you just lost: only from where it stood you', () => {
  const { net, sim, you, bot } = duel(TDM({ respawn: 3 }))
  const died = { x: 3, y: 0, z: 8 }
  const row = (lf, at) => ({ ...at, yw: 0, pt: 0, w: 'smg', fs: 0, rl: 0, lf })
  net.setInput(row(you.life, died))
  sim.update(DT)
  assert.equal(you.body.x, 3, 'alive: you move yourself')
  const lifeBefore = you.life
  you.vitals.hurt(999)
  bot.body.place(20, 0, -15, 0)
  run(sim, 3.2)
  assert.equal(you.alive, true)
  assert.equal(you.life, lifeBefore + 1)
  const stood = { x: you.body.x, z: you.body.z }
  assert.ok(Math.hypot(stood.x - died.x, stood.z - died.z) > 1, 'stood somewhere else')
  sim.update(DT) // your copy hasn't heard yet: it still reports where you died, on the old life
  assert.deepEqual({ x: you.body.x, z: you.body.z }, stood)
  net.setInput(row(you.life, { x: stood.x + 0.5, y: 0, z: stood.z }))
  sim.update(DT)
  assert.equal(you.body.x, stood.x + 0.5, 'once your copy is on the new life, you move yourself again')
})

// ---- the spawn shield -------------------------------------------------------------------------

test('a soldier who has just respawned cannot be hurt until the spawn shield runs out', () => {
  const { net, sim, bot } = duel(TDM({ respawn: 3 }))
  shoot(net, bot)
  run(sim, 3.2)
  assert.equal(bot.alive, true)
  assert.equal(net.state.p[bot.id].iv, 1, 'every copy can see the shield')
  freeze(bot) // stand still, so nothing drops the shield early
  shoot(net, bot)
  sim.update(DT)
  assert.equal(bot.alive, true, 'a killing shot does nothing')
  assert.equal(bot.vitals.total, TUNING.vitals.shield + TUNING.vitals.health)
  assert.deepEqual(sim.match.score, [1, 0])
  run(sim, TUNING.spawn.protect + 0.1)
  assert.equal(net.state.p[bot.id].iv, 0)
  shoot(net, bot)
  sim.update(DT)
  assert.equal(bot.alive, false, 'once it is out they can be killed')
})

test('shooting, swinging or throwing drops your own spawn shield at once', () => {
  for (const act of ['shot', 'melee', 'nade', 'fire counter']) {
    const { net, sim, you, bot } = duel(TDM({ respawn: 3 }))
    freeze(bot)
    you.vitals.hurt(999)
    run(sim, 3.2)
    assert.ok(you.alive && you.guardT > 0, `${act}: back under a shield`)
    if (act === 'shot') net.event('shot', { to: bot.id, dmg: 1, head: false, code: 'smg' })
    if (act === 'melee') net.event('melee', {})
    if (act === 'nade') net.event('nade', { o: you.eye(), d: [0, 0, 1] })
    if (act === 'fire counter') net.setInput({ x: you.body.x, y: you.body.y, z: you.body.z, yw: 0, pt: 0, w: 'smg', fs: you.shotsFired + 1, rl: 0, lf: you.life })
    sim.update(DT)
    assert.equal(you.guardT, 0, `${act} drops it`)
  }
})

test('there is no spawn shield at the start of a round, or in Breakout', () => {
  assert.ok([...duel(TDM()).sim.players.values()].every((s) => s.guardT === 0))
  assert.ok([...duel(matchRules()).sim.players.values()].every((s) => s.guardT === 0))
})

// ---- pickups ----------------------------------------------------------------------------------

test('in Team Deathmatch a pickup that was taken comes back on its pad', () => {
  const { net, sim, you } = duel()
  const pad = sim.pads.find((p) => p.weapon === 'scattergun')
  you.body.place(pad.x, pad.y, pad.z, 0)
  net.setInput({ x: pad.x, y: pad.y, z: pad.z, yw: 0, pt: 0, w: 'smg', fs: 0, rl: 0, lf: you.life })
  net.event('take', { pad: pad.i })
  assert.equal(pad.on, false)
  for (const s of sim.players.values()) if (s.bot) freeze(s)
  run(sim, TUNING.tdm.padBack.scattergun - 1)
  assert.equal(pad.on, false)
  run(sim, 1.2)
  assert.equal(pad.on, true)
})

test('the Longshot is out from the start, and comes back 90 s after each time it is taken', () => {
  const { net, sim, events, you } = duel()
  for (const s of sim.players.values()) if (s.bot) freeze(s)
  const pad = sim.pads.find((p) => p.weapon === 'longshot')
  assert.equal(pad.on, true)
  you.body.place(pad.x, pad.y, pad.z, 0)
  net.setInput({ x: pad.x, y: pad.y, z: pad.z, yw: 0, pt: 0, w: 'smg', fs: 0, rl: 0, lf: you.life })
  net.event('take', { pad: pad.i })
  run(sim, TUNING.tdm.padBack.longshot - 1)
  assert.equal(pad.on, false)
  run(sim, 1.2)
  assert.equal(pad.on, true)
  assert.equal(events.filter((e) => e.name === 'pad').length, 1, 'everyone is told when the power weapon is back')
})

// ---- where you come back ----------------------------------------------------------------------

const B = TUNING.body
const at = (id, team, x, z, y = 0) => ({ id, team, alive: true, x, y, z, yaw: 0, crouch: false, slide: false })
const seesSpot = (map, p, s) => {
  const eye = [p.x, p.y + B.eye, p.z]
  return map.clear(eye, [s.x, s.y + B.chest, s.z]) || map.clear(eye, [s.x, s.y + B.eye, s.z])
}

for (const mapName of ['circuit', 'bastion']) {
  test(`${mapName}: you never come back in sight of an enemy, or close to one, while a spot out of sight and well away is free`, () => {
    const map = loadMap(mapName)
    const spots = spawnSpots(map)
    const rnd = seeded(21)
    const nodes = map.nav.nodes
    let checked = 0
    for (let i = 0; i < 600; i++) {
      const players = [0, 1, 2, 3].map((k) => { const n = nodes[Math.floor(rnd() * nodes.length)]; return at(`e${k}`, 'blue', n.x, n.z, n.y) })
      const safe = (s) => players.every((p) => !seesSpot(map, p, s) && Math.hypot(p.x - s.x, p.z - s.z) >= TUNING.spawn.danger)
      if (!spots.some(safe)) continue
      checked++
      const spot = pickSpawn({ map, team: 'red', players, rnd })
      // "Well away" eases in over TUNING.spawn.danger, so the pick may sit a little inside it.
      const ok = players.every((p) => !seesSpot(map, p, spot) && Math.hypot(p.x - spot.x, p.z - spot.z) >= TUNING.spawn.danger * 0.8)
      assert.ok(ok, `enemies at ${players.map((p) => `${p.x},${p.z}`).join(' ')}: came back at ${spot.x},${spot.z}`)
    }
    assert.ok(checked > 150, `${checked} placements had a safe spot to check`)
  })
}

test('with enemies in your home yard you come back somewhere else: the spawns move with the fight', () => {
  const map = loadMap('circuit')
  const campers = [at('e0', 'blue', -19, 0), at('e1', 'blue', -20, 4)]
  for (let i = 0; i < 50; i++) {
    const spot = pickSpawn({ map, team: 'red', players: campers, rnd: seeded(i) })
    assert.ok(spot.x > -15 || Math.abs(spot.z) > 11, `not in the camped yard (${spot.x}, ${spot.z})`)
  }
})

test('a spot scores worse for being seen, for an enemy close by, for a grenade lying there, for where you died and for just being used', () => {
  const map = loadMap('circuit')
  const spot = spawnSpots(map).find((s) => s.x === -22 && s.z === 1.2)
  const far = at('e', 'blue', 20, -17)
  const base = rateSpot(spot, { map, team: 'red', players: [far] })
  const worse = (situation, why) => assert.ok(rateSpot(spot, { map, team: 'red', players: [far], ...situation }) < base, why)
  worse({ players: [at('e', 'blue', -17, 0)] }, 'an enemy in sight')
  worse({ players: [far, at('e2', 'blue', -13, 1.2)] }, 'an enemy close by, behind the wall')
  worse({ grenades: [{ x: -21, y: 0.1, z: 1 }] }, 'a live grenade')
  worse({ death: [-21, 0, 2] }, 'where you just died')
  worse({ used: [{ spot, ago: 1 }] }, 'someone just spawned there')
  assert.ok(rateSpot(spot, { map, team: 'red', players: [far, at('m', 'red', -20, 6)] }) > base, 'a teammate nearby is better')
  assert.equal(rateSpot(spot, { map, team: 'red', players: [at('m', 'red', -22, 1.5)] }), -Infinity, 'never on top of someone')
})

test('every spot faces a way you can walk, not into a wall', () => {
  for (const mapName of ['circuit', 'bastion']) {
    const map = loadMap(mapName)
    for (const s of spawnSpots(map)) {
      const dir = [Math.sin(s.yaw), 0, Math.cos(s.yaw)]
      const room = map.ray([s.x, s.y + B.eye, s.z], dir, 30)
      assert.ok(room > 2.5, `${mapName} ${s.x},${s.z} faces a wall ${room.toFixed(1)} m away`)
    }
  }
})

// ---- whole matches ----------------------------------------------------------------------------

for (const [mapName, seed] of [['circuit', 1], ['circuit', 2], ['bastion', 1]]) {
  test(`a seeded 4v4 bot Team Deathmatch on ${mapName} (seed ${seed}) is played to a result, and almost nobody dies as they spawn`, () => {
    const net = new LocalSession({ spectate: true })
    const sim = new Sim({ net, map: loadMap(mapName), mapName, teamSize: 4, skill: 'normal', rnd: seeded(seed), rules: TDM() })
    const spawnedAt = new Map()
    let t = 0, kills = 0, early = 0, seen = 0, respawns = 0
    net.on('event', ({ name, data }) => {
      if (name === 'respawn') {
        respawns++
        spawnedAt.set(data.id, t)
        const me = sim.players.get(data.id)
        if ([...sim.players.values()].some((q) => q.alive && q.team !== me.team && seesSpot(sim.map, q.view(), data))) seen++
      }
      if (name === 'kill') {
        const by = sim.players.get(data.by)
        if (sim.match.phase !== 'live' || !by?.isEnemyOf(sim.players.get(data.to))) return // no point: after the end, or your own grenade
        kills++
        if (t - (spawnedAt.get(data.to) ?? -99) < 3) early++
      }
    })
    while (sim.match.phase !== 'results' && t < 60 * 12) {
      sim.update(DT)
      t += DT
    }
    assert.equal(sim.match.phase, 'results', `reached results (${kills} kills in ${t.toFixed(0)} s)`)
    // a blast at match point can kill two at once, so the winner can pass 40 (owner, 2026-12-09: accept it, as Halo does)
    assert.ok(Math.max(...sim.match.score) >= 40 || t >= 480, `ended on the kill limit or the clock: ${sim.match.score}`)
    assert.equal(sim.match.score[0] + sim.match.score[1], kills, 'every kill of an enemy is a point')
    assert.ok(respawns >= kills - 8, 'the dead came back')
    console.log(`# ${mapName}: ${sim.match.score.join('-')} in ${(t / 60).toFixed(1)} min, ${respawns} respawns, ${seen} in an enemy's sight, ${early} killed within 3 s of spawning`)
    if (mapName === 'circuit') {
      assert.ok(seen <= respawns * 0.05, `${seen} of ${respawns} respawns were in an enemy's sight`)
      assert.ok(early <= kills * 0.05, `${early} of ${kills} kills were within 3 s of the victim spawning`)
    }
  })
}

test('no bot stands still for long in a Team Deathmatch on Circuit', () => {
  const net = new LocalSession({ spectate: true })
  const sim = new Sim({ net, map: loadMap('circuit'), mapName: 'circuit', teamSize: 4, skill: 'normal', rnd: seeded(4), rules: TDM() })
  const still = new Map()
  let worst = 0
  for (let t = 0; t < 120; t += DT) {
    sim.update(DT)
    if (sim.match.phase !== 'live') continue
    for (const s of sim.players.values()) {
      const k = still.get(s.id)
      if (!k || !s.alive || Math.hypot(s.body.x - k.x, s.body.z - k.z) > 1) still.set(s.id, { x: s.body.x, z: s.body.z, t: 0 })
      else worst = Math.max(worst, (k.t += DT))
    }
  }
  assert.ok(worst < 12, `a bot stood within a metre for ${worst.toFixed(1)} s`)
})
