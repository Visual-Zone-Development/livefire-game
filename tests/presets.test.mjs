// Match setup's presets: quick, valid ways to set the rows, that never cost you your own setup.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MatchSetup } from '../src/screens/match-setup.js'
import { PRESETS, TABS, clockLine } from '../src/screens/presets.js'
import { ruleRows } from '../src/core/rules.js'
import { mapPlays, teamSizes } from '../src/core/map-names.js'
import { setupRow, setupFrom } from '../src/core/room-setup.js'

const press = (setup, button) => setup.update({ pressed: (b) => b === button }, 1 / 60)
const nudge = (setup, id) => { setup.menu.select(id); press(setup, 'rb') }
const reopen = (setup) => { const data = {}; setup.saveTo(data); return new MatchSetup({ saved: JSON.parse(JSON.stringify(data)) }) }
const tabs = { x: 80, y: 148, w: 240, h: 44, gap: 10 }

test('every preset is a match its map takes, made of values the rows offer', () => {
  for (const p of PRESETS) {
    assert.ok(mapPlays(p.map, p.mode), `${p.label}: ${p.map} plays ${p.mode}`)
    assert.ok(teamSizes(p.map).includes(p.size), `${p.label}: ${p.map} takes ${p.size} v ${p.size}`)
    const rows = ruleRows(p.mode)
    assert.deepEqual(Object.keys(p.rules).sort(), rows.map((r) => r.id).sort(), `${p.label} sets every rule`)
    for (const row of rows) assert.ok(row.options.some((o) => o.value === p.rules[row.id]), `${p.label}: ${row.label} is on its row`)
  }
})

test('X steps through Quick Breakout, TDM Warm-up and back to your own setup', () => {
  const setup = new MatchSetup({ saved: { mode: 'elimination', map: 'atrium', size: 3, skill: 'hard', rules: { elimination: { scoreLimit: 7, timeLimit: 180 } } } })
  const mine = setup.choice()
  assert.equal(setup.preset, 'custom')
  press(setup, 'x')
  assert.equal(setup.preset, 'quick-breakout')
  assert.deepEqual(setup.choice(), { mode: 'elimination', map: 'bastion', size: 2, skill: 'hard', rules: { mode: 'elimination', scoreLimit: 3, timeLimit: 90, respawn: 0 } })
  press(setup, 'x')
  assert.equal(setup.preset, 'tdm-warmup')
  assert.deepEqual(setup.choice(), { mode: 'tdm', map: 'atrium', size: 4, skill: 'hard', rules: { mode: 'tdm', scoreLimit: 25, timeLimit: 300, respawn: 3 } })
  assert.ok(setup.menu.items.some((i) => i.id === 'respawn'), 'the rows follow the mode')
  press(setup, 'x')
  assert.equal(setup.preset, 'custom')
  assert.deepEqual(setup.choice(), mine)
})

test('changing any match row on a preset makes it your own, from the preset', () => {
  for (const id of ['mode', 'map', 'size', 'scoreLimit', 'timeLimit']) {
    const setup = new MatchSetup({})
    setup.setPreset('quick-breakout')
    nudge(setup, id)
    assert.equal(setup.preset, 'custom', id)
  }
  const setup = new MatchSetup({})
  setup.setPreset('quick-breakout')
  nudge(setup, 'timeLimit')
  assert.deepEqual([setup.choice().size, setup.choice().rules.scoreLimit, setup.choice().rules.timeLimit], [2, 3, 120])
})

test("the bots' skill is yours: changing it keeps the preset", () => {
  const setup = new MatchSetup({})
  setup.setPreset('tdm-warmup')
  nudge(setup, 'skill')
  assert.equal(setup.preset, 'tdm-warmup')
  assert.equal(setup.choice().skill, 'hard')
})

test('the preset, and your own setup behind it, are remembered', () => {
  const setup = new MatchSetup({ saved: { mode: 'tdm', map: 'atrium', size: 3, rules: { tdm: { scoreLimit: 60 } } } })
  const mine = setup.choice()
  setup.setPreset('quick-breakout')
  const next = reopen(setup)
  assert.equal(next.preset, 'quick-breakout')
  assert.deepEqual(next.choice(), setup.choice())
  next.setPreset('custom')
  assert.deepEqual(next.choice(), mine)
  assert.equal(reopen(next).preset, 'custom')
})

test('a saved preset that no longer matches its saved match opens as your own setup', () => {
  const setup = new MatchSetup({ saved: { preset: 'quick-breakout', mode: 'elimination', map: 'bastion', size: 4 } })
  assert.equal(setup.preset, 'custom')
  assert.equal(setup.choice().size, 4)
  assert.equal(new MatchSetup({ saved: { preset: 'gone', custom: 'nonsense' } }).preset, 'custom')
})

test('a click or tap that begins and ends on a tab picks it, and nothing else does', () => {
  const setup = new MatchSetup({ layout: { x: 300, y: 210, width: 440, tabs } })
  const rects = setup.tabRects()
  assert.deepEqual(rects.map((r) => r.id), TABS.map((t) => t.id))
  const point = (r, state) => setup.update({ mode: 'touch', pressed: () => false, pointer: { active: true, x: r.x + 20, y: r.y + 20, ...state } }, 1 / 60)
  point(rects[0], { pressed: true, down: true })
  point(rects[1], { released: true })
  assert.equal(setup.preset, 'custom', 'slid off the tab')
  point(rects[1], { pressed: true, down: true })
  point(rects[1], { released: true })
  assert.equal(setup.preset, 'tdm-warmup')
  point(rects[0], { pressed: true, released: true })
  assert.equal(setup.preset, 'quick-breakout', 'a tap within one frame')
})

test("a preset reaches the room's guests whole, with its clock and respawn wait in words", () => {
  const setup = new MatchSetup({})
  setup.setPreset('tdm-warmup')
  const guest = setupFrom(setupRow(setup.choice()))
  assert.deepEqual(guest, setup.choice())
  assert.equal(clockLine(guest), 'Time limit 5:00 · Respawn 3 s')
  setup.setPreset('quick-breakout')
  assert.equal(clockLine(setup.choice()), 'Round time 1:30')
})
