// The map markup page (tools/map-editor.mjs): every map's plan converts into an editor input the
// editor accepts, with every piece the plan has, so the owner marks up the map as it really is.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { editorInput } from '../tools/map-editor.mjs'
import { checkInput, buildPage } from '../tools/level-editor/build.mjs'

const plan = (map) => JSON.parse(readFileSync(new URL(`../concept/maps/${map}.json`, import.meta.url), 'utf8'))

for (const map of ['bastion', 'grid', 'range', 'relay']) {
  test(`${map}: the plan converts into an editor input with every piece and point`, () => {
    const p = plan(map), input = editorInput(p)
    assert.deepEqual(checkInput(input), [])
    const items = input.level.items
    assert.equal(items.filter((it) => 'x0' in it).length, p.boxes.filter((b) => b.kind !== 'floor').length + p.ramps.length)
    assert.equal(items.filter((it) => !('x0' in it)).length, p.points.filter((q) => !q.kind.startsWith('route-')).length)
    assert.ok(buildPage(input).includes('<svg id="map"'))
  })
}

test('bastion: the editor sees the map from above with z as its y and heights as h0/h1, and does not mirror a turned map', () => {
  const p = plan('bastion'), { config, level } = editorInput(p)
  const wall = p.boxes.find((b) => b.kind === 'wall-red')
  assert.ok(level.items.some((it) => it.kind === 'wall-red' && it.y0 === wall.z0 && it.y1 === wall.z1 && it.h0 === wall.y0 && it.h1 === wall.y1))
  assert.equal(p.twin, 'half-turn')
  assert.equal(config.mirror, undefined) // Blue's half is Red's turned, which the editor can't copy edits to
  assert.equal(level.items.filter((it) => it.kind === 'spawn-red').length, level.items.filter((it) => it.kind === 'spawn-blue').length)
  assert.deepEqual(config.bounds, { x0: -p.size[0] / 2, y0: -p.size[1] / 2, x1: p.size[0] / 2, y1: p.size[1] / 2 })
})

test('relay: a mirrored map copies edits to the other side, with team kinds swapped', () => {
  const { config } = editorInput(plan('relay'))
  assert.equal(config.mirror, 'x')
  assert.equal(config.mirrorKinds['wall-red'], 'wall-blue')
})

test('every map with come-back spots (Team Deathmatch) builds a markup page', async () => {
  const { editorInput } = await import('../tools/map-editor.mjs')
  const { checkInput } = await import('../tools/level-editor/build.mjs')
  const { plan } = await import('./helpers.mjs')
  for (const name of ['circuit', 'atrium']) {
    const input = editorInput(plan(name))
    assert.ok(input.level.items.some((it) => it.kind === 'respawn'), `${name} shows its come-back spots`)
    assert.deepEqual(checkInput(input), [], name)
  }
})
