import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { skyColour, landmarkBoxes, hexRgb } from '../src/render/skyline.js'

const json = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'))
const THEMES = json('concept/maps/themes.json')
const MATCH_MAPS = ['relay', 'bastion', 'grid', 'circuit', 'atrium', 'drillyard']
const ALL_MAPS = [...MATCH_MAPS, 'range']
const luma = (hex) => { const [r, g, b] = hexRgb(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const chroma = (hex) => Math.max(...hexRgb(hex)) - Math.min(...hexRgb(hex))
const saturation = (hex) => { const c = hexRgb(hex); const hi = Math.max(...c); return hi ? (hi - Math.min(...c)) / hi : 0 }
const mirrored = (boxes, axis) => {
  const key = (b) => b.map((v) => v.toFixed(2)).join()
  const flip = ([x0, x1, y0, y1, z0, z1]) => (axis === 'x' ? [-x1, -x0, y0, y1, z0, z1] : [x0, x1, y0, y1, -z1, -z0])
  const have = new Set(boxes.map(key))
  return boxes.every((b) => have.has(key(flip(b))))
}

test('every map has a whole environment theme', () => {
  for (const name of ALL_MAPS) {
    const t = THEMES[name]
    assert.ok(t, `${name} has a theme`)
    for (const s of ['white', 'grey', 'steel', 'dark', 'floor', 'trench', 'outer', 'deck']) assert.match(t.surfaces[s] ?? '', /^#[0-9a-f]{6}$/, `${name} tints ${s}`)
    for (const c of [t.sky.zenith, t.sky.horizon, t.fog.color, t.grid, t.grade.vignette, t.motes.color, t.backdrop.tint, t.backdrop.lines]) assert.match(c, /^#[0-9a-f]{6}$/)
    assert.ok(landmarkBoxes(t.backdrop.kind).solids.length > 0, `${name} has a skyline`)
  }
})

test('no two match maps share a look: each has its own skyline and its own horizon', () => {
  const maps = ALL_MAPS.filter((n) => n !== 'range') // the Range borrows Bastion's (owner's pick, 2026-12-25)
  assert.equal(new Set(maps.map((n) => THEMES[n].backdrop.kind)).size, maps.length)
  assert.equal(new Set(maps.map((n) => THEMES[n].sky.horizon)).size, maps.length)
})

test('the world stays readable: walls lighter than floors, nothing in it as vivid as a team colour, haze no thicker than the rules were tuned in', () => {
  for (const name of ALL_MAPS) {
    const { surfaces: baked, finish, fog } = THEMES[name]
    const surfaces = { ...baked, ...finish }
    // A high-key map's floor is pale (concept/fp-view.png), but a wall still stands off it, and the
    // kit's frame is darker than anything you walk on.
    assert.ok(luma(surfaces.white) - luma(surfaces.floor) > 0.25, `${name}: walls stand off the floor by value`)
    assert.ok(luma(surfaces.floor) > luma(surfaces.trench), `${name}: a trench is darker than the floor around it`)
    assert.ok(luma(surfaces.dark) < Math.min(luma(surfaces.floor), luma(surfaces.deck)), `${name}: the frame is darker than the floor and decks`)
    // "stand here" never looks like "this stops you": raised walkable tops sit between the floor and the walls
    assert.ok(luma(surfaces.deck) - luma(surfaces.floor) > 0.08 && luma(surfaces.white) - luma(surfaces.deck) > 0.15, `${name}: decks have their own value`)
    assert.ok(luma(surfaces.outer) - luma(surfaces.floor) > 0.2, `${name}: the outer wall is clearly lighter than the floor`)
    // the sky never out-colours a team trim, and the trims' spill stays short
    assert.ok(chroma(THEMES[name].sky.horizon) <= 0.3, `${name}: the horizon stays muted`)
    assert.ok(THEMES[name].bake.glow <= 2, `${name}: team lights don't flood the walls behind the soldiers`)
    for (const [s, hex] of Object.entries(surfaces)) assert.ok(saturation(hex) < 0.3, `${name} ${s} stays muted (team colours are the vivid ones)`)
    assert.ok(fog.density <= 0.011, `${name}: you can see as far as before`)
  }
})

test('a theme picks panels and gloss the game has: a known panel set, with its textures, and reflections only on surfaces it tints', () => {
  for (const name of ALL_MAPS) {
    const t = THEMES[name]
    assert.ok(['small', 'large', 'fortress', undefined].includes(t.panels), `${name}: unknown panel set`)
    for (const kind of ['wall', 'floor']) {
      const suffix = !t.panels || t.panels === 'small' ? '' : '_' + t.panels
      for (const layer of ['albedo', 'normal']) {
        const file = `panel_${kind}${suffix}_${layer}.webp`
        assert.ok(existsSync(new URL('../assets/textures/' + file, import.meta.url)), `${name}: missing ${file}`)
      }
    }
    for (const [s, k] of Object.entries(t.reflect ?? {})) {
      assert.ok(s in t.surfaces, `${name}: ${s} is one of its surfaces`)
      assert.ok(k >= 0 && k <= 1, `${name}: ${s} reflects between none and all`)
    }
    if (t.grade.bloom) assert.ok(t.grade.bloom.threshold >= 0.7, `${name}: bloom catches only the lights, not the pale walls`)
  }
})

test('the Core stands only where a plan has a core point to put it on', () => {
  for (const name of ALL_MAPS) if (THEMES[name].core) assert.ok(json(`concept/maps/${name}.json`).points.some((p) => p.kind === 'core'), `${name} has a core point`)
})

test("both teams fight in the same light: a match map's sun has no lean toward either base, and its skyline is mirrored like the map", () => {
  for (const name of MATCH_MAPS) {
    const t = THEMES[name]
    assert.equal(t.bake.sun[0], 0, `${name}: the sun doesn't lean along x`)
    const { solids, lines } = landmarkBoxes(t.backdrop.kind)
    assert.ok(mirrored(solids, 'x') && mirrored(lines, 'x'), `${name}: the skyline is the same from both bases`)
  }
  // Grid is mirrored north to south too
  assert.equal(THEMES.grid.bake.sun[2], 0)
  assert.ok(mirrored(landmarkBoxes(THEMES.grid.backdrop.kind).solids, 'z'))
  // Every other map's north doesn't look like its south: the skyline tells you which way you face
  for (const name of ['relay', 'bastion', 'circuit', 'atrium', 'drillyard']) assert.ok(!mirrored(landmarkBoxes(THEMES[name].backdrop.kind).solids, 'z'), `${name}: north and south differ`)
})

test('the skyline stands well outside the arena and rises above its 6 m walls', () => {
  for (const name of ALL_MAPS) {
    const [w, d] = json(`concept/maps/${name}.json`).size
    const { solids } = landmarkBoxes(THEMES[name].backdrop.kind)
    for (const [x0, x1, , , z0, z1] of solids) {
      const inside = x0 < w / 2 + 15 && x1 > -w / 2 - 15 && z0 < d / 2 + 15 && z1 > -d / 2 - 15
      assert.ok(!inside, `${name}: a far block sits clear of the arena`)
    }
    assert.ok(Math.max(...solids.map((b) => b[3])) > 40, `${name}: something tall enough to see over the walls`)
  }
})

test('the sky runs from the haze below, through the horizon colour, to the zenith', () => {
  const t = THEMES.relay
  const near = (got, hex) => got.forEach((v, i) => assert.ok(Math.abs(v - hexRgb(hex)[i]) < 1e-9))
  near(skyColour(t, 0), t.sky.horizon)
  near(skyColour(t, 1), t.sky.zenith)
  near(skyColour(t, -1), t.fog.color)
})
