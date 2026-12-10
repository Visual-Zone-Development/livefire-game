import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SOLDIER_FINISH, SOLDIER_GLOWS, VISOR, CHEST_LIGHT } from '../src/render/soldier-looks.js'

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

test("the Breacher's own painted visor shows: no slit glow or chest light is drawn over it", () => {
  assert.equal(SOLDIER_GLOWS, false, 'the glows were drawn for the soldier4 helmet and chest (0.23.0 to 0.45.0)')
})

test('the visor glows amber for Red and cyan for Blue: warm against cool, like the armour', () => {
  const [r, , b] = rgb(VISOR.colours.red)
  const [r2, , b2] = rgb(VISOR.colours.blue)
  assert.ok(r > b + 100, 'Red\'s visor is warm')
  assert.ok(rgb(VISOR.colours.red)[1] < 150, 'and amber-orange, not pickup gold')
  assert.ok(b2 > r2 + 100, 'Blue\'s visor is cool')
})

test('the visor glow fills the helmet slit of a 1.8 m soldier, hottest along a thin band', () => {
  // the soldier4 helmet's slit runs from about 1.59 to 1.67 m, 0.085 m to each side, curving up at its ends
  assert.ok(VISOR.brow > 1.61 && VISOR.brow < 1.66 && VISOR.chin <= VISOR.brow, 'the band is inside the slit')
  assert.ok(VISOR.half > 0.04 && VISOR.half < 0.08, 'across the slit, not past its ends')
  assert.ok(VISOR.width <= 0.008, 'a band, not a panel')
  assert.ok(VISOR.fill >= 0.3 && VISOR.fill < 1, 'the rest of the glass is lit too, as in the key art (owner, 2026-12-05), but dimmer than the band')
  assert.ok(VISOR.brow + VISOR.top < 1.7 && VISOR.chin - VISOR.below > 1.56, 'the glow stays on the face: the crown and neck are dark too')
  assert.ok(VISOR.glow <= 1, 'bloom never turns the glow white')
})

test('the chest light is a small cool-white disc on the chest plate, the same for both teams', () => {
  const [r, g, b] = rgb(CHEST_LIGHT.colour)
  assert.ok(b >= r && Math.min(r, g, b) > 150, 'cool white: it is not a third team colour')
  assert.ok(CHEST_LIGHT.r > 0.015 && CHEST_LIGHT.r < 0.04, 'a light, not a panel')
  assert.ok(CHEST_LIGHT.y > 1.25 && CHEST_LIGHT.y < 1.42 && CHEST_LIGHT.y < VISOR.chin - 0.15, 'on the chest, well below the visor')
  assert.ok(CHEST_LIGHT.glow <= 1)
})

test('the armour is painted metal, not plastic or chrome', () => {
  assert.ok(SOLDIER_FINISH.roughness >= 0.7 && SOLDIER_FINISH.metallic <= 0.2)
})
