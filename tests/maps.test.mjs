import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MAP_INFO, MAP_NAMES, DEFAULT_MAP, TEAM_SIZES, matchMap, mapsFor, mapPlays, teamSizes, mapTag } from '../src/core/map-names.js'
import { MODES } from '../src/core/rules.js'
import { loadMap } from './helpers.mjs'

test('Bastion, Atrium and Drillyard are offered for a match, and Bastion is the default', () => {
  assert.deepEqual(MAP_NAMES, { bastion: 'Bastion', atrium: 'Atrium', drillyard: 'Drillyard' })
  assert.equal(DEFAULT_MAP, 'bastion')
})

test('hidden maps are kept, so they can come back', () => {
  for (const name of ['relay', 'grid', 'bastion', 'circuit', 'atrium', 'range']) assert.ok(loadMap(name).spawns, name)
})

test('a saved map that is no longer offered falls back to Bastion', () => {
  assert.equal(matchMap('relay'), 'bastion')
  assert.equal(matchMap('grid'), 'bastion')
  assert.equal(matchMap('circuit'), 'bastion')
  assert.equal(matchMap(undefined), 'bastion')
  assert.equal(matchMap('toString'), 'bastion')
  assert.equal(matchMap('bastion'), 'bastion')
  assert.equal(matchMap('atrium'), 'atrium')
})

test('every map is marked with the game types it plays and the players it suits', () => {
  for (const [id, info] of Object.entries(MAP_INFO)) {
    assert.ok(info.modes.length >= 1, `${id} plays at least one game type`)
    for (const mode of info.modes) assert.ok(mode in MODES, `${id}: ${mode} is a game type`)
    const [min, max] = info.players
    assert.ok(Number.isInteger(min) && Number.isInteger(max) && min <= max, `${id}: players run from a minimum to a maximum`)
    assert.ok(teamSizes(id).length >= 1, `${id}: at least one team size fits ${min}–${max} players`)
    for (const size of teamSizes(id)) assert.ok(size * 2 >= min && size * 2 <= max && TEAM_SIZES.includes(size))
  }
})

test('a map can play one game type or several', () => {
  assert.deepEqual(MAP_INFO.bastion.modes, ['elimination'])
  assert.deepEqual(MAP_INFO.atrium.modes, ['elimination', 'tdm'])
  assert.equal(mapPlays('atrium', 'tdm'), true)
  assert.equal(mapPlays('bastion', 'tdm'), false)
  assert.equal(mapPlays('nowhere', 'tdm'), false)
})

test('each game type lists its maps, the one laid out for it first, and none is left without a map', () => {
  assert.deepEqual(mapsFor('elimination'), ['bastion', 'atrium', 'drillyard'])
  assert.deepEqual(mapsFor('tdm'), ['atrium', 'drillyard'])
  for (const mode of Object.keys(MODES)) assert.ok(mapsFor(mode).length >= 1, `${mode} has a map`)
})

test("a map's players decide its team sizes and its tag", () => {
  assert.deepEqual(MAP_INFO.atrium.players, [6, 8])
  assert.deepEqual(teamSizes('atrium'), [3, 4])
  assert.deepEqual(teamSizes('bastion'), [2, 3, 4])
  assert.equal(mapTag('atrium'), '6–8 players')
  assert.equal(mapTag('bastion'), '4–8 players')
})

test('a map marked for Team Deathmatch has spots to come back at beyond the two bases', () => {
  for (const id of mapsFor('tdm')) assert.ok(loadMap(id).respawns.length >= 8, `${id} has respawn points in its plan`)
})

test("the Hammer's pads: one in Atrium's middle, one in Drillyard's long hall, one on the Range, none on Bastion (owner, 2026-12-08)", () => {
  const hammers = (name) => loadMap(name).pads.filter((p) => p.weapon === 'hammer')
  assert.deepEqual(hammers('bastion'), [], 'no Hammer on Bastion')
  assert.deepEqual(hammers('atrium').map((p) => [p.x, p.z]), [[0, 0]])
  assert.equal(loadMap('atrium').pads.some((p) => p.weapon === 'scattergun'), false, 'the Hammer took the Scattergun\'s place')
  assert.equal(hammers('drillyard').length, 1)
  assert.equal(hammers('range').length, 1, 'the Range has one of every gun')
})

test('the Ranger is on Bastion and Drillyard, and the Anvil only on the Range, until the owner gives it a map (2026-12-26)', () => {
  const on = (weapon) => ['bastion', 'atrium', 'drillyard', 'relay', 'grid', 'circuit', 'range'].filter((name) => loadMap(name).pads.some((p) => p.weapon === weapon))
  assert.deepEqual(on('ranger'), ['bastion', 'drillyard', 'range'])
  assert.deepEqual(on('anvil'), ['range'])
})
