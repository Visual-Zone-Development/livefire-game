// The map walkthrough page (tools/map-walk.mjs): every map's plan becomes a page that carries the
// plan and walks it with the game's own body and movement numbers.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { TUNING } from '../src/core/tuning.js'
import { walkInput, walkPage } from '../tools/map-walk.mjs'

const plan = (map) => JSON.parse(readFileSync(new URL(`../concept/maps/${map}.json`, import.meta.url), 'utf8'))

test('walks with the game\'s own speeds, eye height and ledge reach', () => {
  const { body, move } = walkInput(plan('bastion'))
  assert.equal(move.walk, TUNING.move.walk)
  assert.equal(move.sprint, TUNING.move.sprint)
  assert.equal(move.clamberReach, TUNING.move.clamberReach)
  assert.equal(body.eye, TUNING.body.eye)
})

test('has a colour for every kind of piece a map uses', () => {
  for (const map of ['bastion', 'grid', 'relay', 'range']) {
    const { plan: p, colours } = walkInput(plan(map))
    for (const b of p.boxes) assert.ok(colours[b.kind], `${map}: no colour for ${b.kind}`)
  }
})

test('builds a page that carries the plan', () => {
  const html = walkPage(plan('bastion'))
  assert.ok(html.startsWith('<!DOCTYPE html>'))
  assert.ok(!html.includes('__DATA__') && !html.includes('__TITLE__'))
  assert.ok(html.includes('"name":"Bastion"'))
})
