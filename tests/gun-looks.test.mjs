import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { GUN_FINISH, GUN_LOOKS, MESHY_GUNS, PICKUP_DISPLAY, gunLook } from '../src/render/gun-looks.js'
import { WEAPONS } from '../src/core/tuning.js'

const at = (p) => new URL(`../${p}`, import.meta.url)
const GOLD = '#ffc845' // pickup-gold (DESIGN.md)
const STARTERS = Object.keys(WEAPONS).filter((c) => !WEAPONS[c].pickup)

test('every gun has a look, and an unknown gun gets the SMG\'s', () => {
  for (const code of Object.keys(WEAPONS)) assert.ok(GUN_LOOKS[code], `${code} has a look`)
  assert.equal(gunLook('nope'), GUN_LOOKS.smg)
})

test('gold only ever means pickup: every pickup gun wears it, and no starting gun does', () => {
  for (const [code, look] of Object.entries(GUN_LOOKS)) {
    if (STARTERS.includes(code)) {
      assert.notEqual(look.accent, GOLD, `${code} is a starting gun`)
      const c = [1, 3, 5].map((i) => parseInt(look.accent.slice(i, i + 2), 16))
      assert.ok(c[1] > c[0] + 60 && c[1] > c[2] + 40, `${code}'s stripe is green: not either team's colour, not pickup gold`)
    }
    else assert.equal(look.accent, GOLD, `${code} is a pickup`)
  }
  const brightest = Object.entries(GUN_LOOKS).sort((a, b) => b[1].glow - a[1].glow)[0][0]
  assert.equal(brightest, 'longshot', 'the power weapon has the brightest band')
  for (const look of Object.values(GUN_LOOKS)) assert.ok(look.glow <= 0.8, 'a stripe glows faintly, so bloom never bleaches its colour')
})

test('the finish leaves the paint as painted, and its rim is a faint neutral edge', () => {
  // the paint's own maps carry the finish (tools/blender/gun_paint.py): satin gunmetal, matte black furniture
  assert.deepEqual(GUN_FINISH.tint, [1, 1, 1])
  assert.equal(GUN_FINISH.metallic, 1)
  assert.equal(GUN_FINISH.roughness, 1)
  assert.ok(Math.max(...GUN_FINISH.rim.colour) <= 0.12, 'the rim never outshines a soldier\'s team rim')
})

test('every Meshy gun has paint made from its current model (re-run tools/blender/gun_paint.py if not)', () => {
  const record = JSON.parse(readFileSync(at('assets/models/gun-paint.json'), 'utf8'))
  for (const code of MESHY_GUNS) {
    for (const kind of ['paint', 'orm']) assert.ok(existsSync(at(`assets/models/weapon_${code}_${kind}.webp`)), `${code} has its ${kind} map`)
    const now = createHash('sha256').update(readFileSync(at(`assets/models/weapon_${code}.glb`))).digest('hex')
    assert.equal(record[code], now, `weapon_${code}.glb changed since its paint was made`)
  }
})

test('a pickup waiting on its pad is polished gold all over, and glows only faintly so bloom keeps it gold', () => {
  assert.equal(PICKUP_DISPLAY.colour, GOLD)
  assert.ok(PICKUP_DISPLAY.metallic >= 0.8 && PICKUP_DISPLAY.roughness <= 0.5, 'it shines like metal')
  assert.ok(PICKUP_DISPLAY.glow <= 0.2)
})

test('every Meshy gun has an accent mask made from its current model (re-run tools/gun_masks.py if not)', () => {
  const record = JSON.parse(readFileSync(at('assets/models/gun-masks.json'), 'utf8'))
  for (const code of MESHY_GUNS) {
    assert.ok(existsSync(at(`assets/models/weapon_${code}_mask.webp`)), `${code} has a mask`)
    const now = createHash('sha256').update(readFileSync(at(`assets/models/weapon_${code}.glb`))).digest('hex')
    assert.equal(record[code], now, `weapon_${code}.glb changed since its mask was made`)
  }
})
