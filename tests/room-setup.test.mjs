// The online room's shared setup (core/room-setup.js): what the host picks reaches every copy and the match.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setupRow, setupFrom, setupLines, clockLine } from '../src/core/room-setup.js'
import { MatchSetup } from '../src/screens/match-setup.js'
import { Sim, LocalSession } from '../src/core/sim.js'
import { loadMap, seeded } from './helpers.mjs'

/** What a guest reads: the host's row after the trip through the relay (JSON). */
const overTheWire = (choice) => setupFrom(JSON.parse(JSON.stringify(setupRow(choice))))

test("a guest reads back exactly the host's choice: mode, map, teams, bots and rules", () => {
  const host = new MatchSetup({ saved: { mode: 'tdm', map: 'atrium', size: 3, skill: 'hard', rules: { tdm: { scoreLimit: 60 } } } }).choice()
  assert.equal(host.size, 3)
  assert.deepEqual(overTheWire(host), host)
})

test('before the host has shared anything there is no choice to show', () => {
  assert.equal(setupFrom(undefined), null)
  assert.equal(setupFrom('bastion'), null)
})

test('a senseless row becomes what Match setup would pick: a map for the mode, a size for the map, Normal bots', () => {
  const c = setupFrom({ md: 'capture', map: 'nowhere', n: 9, sk: 'godlike', lim: -3 })
  assert.equal(c.mode, 'elimination')
  assert.equal(c.map, 'bastion')
  assert.equal(c.size, 4)
  assert.equal(c.skill, 'normal')
  assert.equal(c.rules.scoreLimit, 5)
  // a map that doesn't play the mode is swapped for the mode's own
  assert.equal(setupFrom({ md: 'tdm', map: 'bastion', n: 4 }).map, 'atrium')
})

test('a room set up on Circuit by an older copy plays on a map that is still offered', () => {
  const tdm = setupFrom({ md: 'tdm', map: 'circuit', n: 2, sk: 'easy', lim: 60 })
  assert.deepEqual([tdm.map, tdm.size, tdm.rules.scoreLimit], ['atrium', 4, 60])
  assert.equal(setupFrom({ md: 'elimination', map: 'circuit', n: 2 }).map, 'bastion')
})

test("a host that never touches the setup shares today's default: Breakout on Bastion, 4 v 4, Normal bots", () => {
  const c = overTheWire(new MatchSetup({}).choice())
  assert.deepEqual({ mode: c.mode, map: c.map, size: c.size, skill: c.skill }, { mode: 'elimination', map: 'bastion', size: 4, skill: 'normal' })
  assert.deepEqual(setupLines(c), ['Breakout · Bastion · 4 v 4', 'First to 5 rounds · Normal bots'])
})

test('the room lines say the mode, map, teams, goal and bots the host picked', () => {
  const c = new MatchSetup({ saved: { mode: 'tdm', map: 'atrium', size: 3, skill: 'easy' } }).choice()
  assert.deepEqual(setupLines(c), ['Team Deathmatch · Atrium · 3 v 3', 'First to 40 kills · Easy bots'])
})

test("the match is built with the shared setup: the host's team size, bot skill and rules", () => {
  const c = overTheWire(new MatchSetup({ saved: { mode: 'tdm', map: 'atrium', size: 3, skill: 'hard', rules: { tdm: { scoreLimit: 25 } } } }).choice())
  const net = new LocalSession({ spectate: true })
  const sim = new Sim({ net, map: loadMap(c.map), mapName: c.map, teamSize: c.size, skill: c.skill, rules: c.rules, rnd: seeded(7) })
  const soldiers = [...sim.players.values()]
  assert.equal(soldiers.filter((s) => s.team === 'red').length, 3)
  assert.equal(soldiers.filter((s) => s.team === 'blue').length, 3)
  assert.equal(sim.skill, 'hard')
  assert.equal(net.state.m.md, 'tdm')
  assert.equal(net.state.m.lim, 25)
  assert.equal(net.state.m.map, 'atrium')
})

test("the room says the clock and the respawn wait in words", () => {
  assert.equal(clockLine({ mode: 'tdm', rules: { timeLimit: 300, respawn: 3 } }), 'Time limit 5:00 · Respawn 3 s')
  assert.equal(clockLine({ mode: 'elimination', rules: { timeLimit: 90 } }), 'Round time 1:30')
})
