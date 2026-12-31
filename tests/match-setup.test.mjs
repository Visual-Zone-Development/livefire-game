// Match setup: the rows you set a match up with (Play vs bots, and the online room's host).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MatchSetup } from '../src/screens/match-setup.js'

const rows = (setup) => setup.menu.items.map((i) => i.label)
/** Change a row as a player does: move to it, then press right until it shows the value. */
function set(setup, id, value) {
  const press = (button) => setup.update({ pressed: (b) => b === button }, 1 / 60)
  assert.ok(setup.menu.items.find((i) => i.id === id).options.some((o) => o.value === value), `${id} offers ${value}`)
  setup.menu.select(id)
  for (let i = 0; i < 8 && setup.menu.value(id) !== value; i++) {
    press('rb')
    setup.menu.select(id) // a new mode rebuilds the menu
  }
  assert.equal(setup.menu.value(id), value)
}
const saved = (setup) => { const d = {}; setup.saveTo(d); return d }

test('a first visit offers Breakout on Bastion, 4 v 4, with its rounds and round time', () => {
  const setup = new MatchSetup({})
  assert.deepEqual(rows(setup), ['Start', 'Mode', 'Map', 'Teams', 'Bots', 'Rounds to win', 'Round time', 'Back'])
  assert.deepEqual(setup.choice(), { mode: 'elimination', map: 'bastion', size: 4, skill: 'normal', rules: { mode: 'elimination', scoreLimit: 5, timeLimit: 120, respawn: 0 } })
  assert.equal(setup.summary(), 'Breakout · Bastion · 4 v 4 · First to 5 rounds')
})

test('choosing Team Deathmatch brings its own rules and a map that plays it', () => {
  const setup = new MatchSetup({})
  set(setup, 'mode', 'tdm')
  assert.deepEqual(rows(setup), ['Start', 'Mode', 'Map', 'Teams', 'Bots', 'Kills to win', 'Time limit', 'Respawn', 'Back'])
  assert.equal(setup.choice().map, 'atrium')
  assert.deepEqual(setup.choice().rules, { mode: 'tdm', scoreLimit: 40, timeLimit: 480, respawn: 5 })
  assert.equal(setup.summary(), 'Team Deathmatch · Atrium · 4 v 4 · First to 40 kills')
})

const offered = (setup, id) => setup.menu.items.find((i) => i.id === id).options.map((o) => o.label)

test('the Map row offers only the maps marked for the mode, each with its players', () => {
  const setup = new MatchSetup({})
  assert.deepEqual(offered(setup, 'map'), ['Bastion · 4–8 players', 'Atrium · 6–8 players', 'Drillyard · 6–8 players'])
  set(setup, 'mode', 'tdm')
  assert.deepEqual(offered(setup, 'map'), ['Atrium · 6–8 players', 'Drillyard · 6–8 players'])
})

test('a map that plays both modes stays chosen when the mode changes', () => {
  const setup = new MatchSetup({})
  set(setup, 'map', 'atrium')
  set(setup, 'mode', 'tdm')
  assert.equal(setup.choice().map, 'atrium')
  set(setup, 'mode', 'elimination')
  assert.equal(setup.choice().map, 'atrium')
})

test('the Teams row offers only the sizes the map is marked for', () => {
  const setup = new MatchSetup({})
  assert.deepEqual(offered(setup, 'size'), ['2 v 2', '3 v 3', '4 v 4'])
  set(setup, 'size', 2)
  set(setup, 'map', 'atrium')
  assert.deepEqual(offered(setup, 'size'), ['3 v 3', '4 v 4'])
  assert.equal(setup.choice().size, 4, '2 v 2 is too few for Atrium, so the teams move to a size it takes')
})

test('the screen can say what the chosen map is marked for', () => {
  const setup = new MatchSetup({})
  assert.equal(setup.mapNote(), 'Bastion: Breakout · 4–8 players')
  set(setup, 'map', 'atrium')
  assert.equal(setup.mapNote(), 'Atrium: Breakout, Team Deathmatch · 6–8 players')
})

test('a saved map that is not marked for the saved mode gives way to one that is', () => {
  assert.equal(new MatchSetup({ saved: { mode: 'tdm', map: 'bastion' } }).choice().map, 'atrium')
  assert.equal(new MatchSetup({ saved: { mode: 'tdm', map: 'atrium', size: 2 } }).choice().size, 4)
})

test('a saved match on Circuit, hidden since 21 December 2026, opens on a map that plays its mode', () => {
  const tdm = new MatchSetup({ saved: { mode: 'tdm', map: 'circuit', size: 2, rules: { tdm: { scoreLimit: 60 } } } }).choice()
  assert.equal(tdm.map, 'atrium')
  assert.equal(tdm.size, 4, 'Atrium takes 3 v 3 or 4 v 4')
  assert.equal(tdm.rules.scoreLimit, 60, 'the rules stay as they were saved')
  assert.equal(new MatchSetup({ saved: { mode: 'elimination', map: 'circuit' } }).choice().map, 'bastion')
})

test('what you set is what the match gets, and each mode remembers its own rules', () => {
  const setup = new MatchSetup({})
  set(setup, 'scoreLimit', 3)
  set(setup, 'mode', 'tdm')
  set(setup, 'scoreLimit', 60)
  set(setup, 'timeLimit', 900)
  set(setup, 'respawn', 8)
  set(setup, 'size', 3)
  assert.deepEqual(setup.choice(), { mode: 'tdm', map: 'atrium', size: 3, skill: 'normal', rules: { mode: 'tdm', scoreLimit: 60, timeLimit: 900, respawn: 8 } })
  // Saved, and back next time, with Breakout's own number kept beside it
  const next = new MatchSetup({ saved: saved(setup) })
  assert.deepEqual(next.choice(), setup.choice())
  set(next, 'mode', 'elimination')
  assert.equal(next.choice().rules.scoreLimit, 3)
})

test('saved settings that make no sense fall back to the defaults', () => {
  const setup = new MatchSetup({ saved: { mode: 'ctf', map: 'relay', size: 9, skill: 'god', rules: { elimination: { scoreLimit: 4000 } } } })
  assert.deepEqual(setup.choice(), new MatchSetup({}).choice())
})

test("the online room's page has no Start row and ends in Done", () => {
  const setup = new MatchSetup({ first: null, last: { id: 'done', label: 'Done' } })
  assert.equal(rows(setup)[0], 'Mode')
  assert.equal(rows(setup).at(-1), 'Done')
})

test('your own setup comes back if the last match was one of the old presets (0.65 to 0.67.0)', () => {
  const custom = { mode: 'tdm', map: 'atrium', size: 3, rules: { tdm: { scoreLimit: 60, timeLimit: 480, respawn: 5 } } }
  const setup = new MatchSetup({ saved: { mode: 'elimination', map: 'bastion', size: 2, skill: 'hard', preset: 'quick-breakout', custom } })
  assert.equal(setup.summary(), 'Team Deathmatch · Atrium · 3 v 3 · First to 60 kills')
  assert.equal(setup.choice().skill, 'hard')
  set(setup, 'size', 4)
  assert.equal(new MatchSetup({ saved: saved(setup) }).choice().size, 4, 'and only the once: what you choose next is what is kept')
})
