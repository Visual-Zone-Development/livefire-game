import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'

const at = (p) => new URL(`../${p}`, import.meta.url)

test('every baked map was baked from its current floor plan, under its current light (re-run tools/blender/bake_map.py if not)', () => {
  const themes = JSON.parse(readFileSync(at('concept/maps/themes.json'), 'utf8'))
  for (const name of ['bastion', 'circuit', 'atrium', 'drillyard', 'grid', 'relay', 'range']) {
    const meta = at(`assets/maps/${name}.bake.json`)
    assert.ok(existsSync(meta), `${name} has a bake`)
    const { sha256, light, surfaces } = JSON.parse(readFileSync(meta, 'utf8'))
    const now = createHash('sha256').update(readFileSync(at(`concept/maps/${name}.json`))).digest('hex')
    assert.equal(sha256, now, `${name}.json changed since its bake`)
    assert.deepEqual(light, themes[name].bake, `${name}'s light in concept/maps/themes.json changed since its bake`)
    // The light bounces off the map's own tints (bakes from before 0.21.0 used one fixed set and don't record them).
    if (surfaces) assert.deepEqual(surfaces, themes[name].surfaces, `${name}'s surface tints changed since its bake, and they colour its bounce light`)
    assert.ok(existsSync(at(`assets/maps/${name}.glb`)) && existsSync(at(`assets/maps/${name}_lightmap.webp`)), `${name} model and lightmap are there`)
  }
})
