import { test } from 'node:test'
import assert from 'node:assert/strict'
import { howToRows, cardDevice, moveLookLabel, rowLabel, firstRunDue } from '../src/screens/how-to.js'

test('the controls card names the moves a new player misses: slide, clamber, the second zoom and hold to pick up', () => {
  const text = howToRows().map((r) => r.action.toLowerCase()).join(' | ')
  for (const move of ['slide', 'clamber', 'longshot', 'hold over a gun']) assert.ok(text.includes(move), `mentions ${move}`)
})

test('every row is a button the prompts can draw, or the move / look sticks, and none repeats', () => {
  const drawable = new Set(['move', 'look', 'a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'ls', 'select', 'menu', 'ping'])
  const buttons = howToRows().map((r) => r.button)
  for (const b of buttons) assert.ok(drawable.has(b), `${b} can be drawn`)
  assert.equal(new Set(buttons).size, buttons.length)
  assert.equal(buttons.length % 2, 0, 'two even columns')
})

test('the card follows the device in use: controller, keyboard and mouse, or keyboard only', () => {
  assert.equal(cardDevice('gamepad'), 'gamepad')
  assert.equal(cardDevice('mouse'), 'mouse')
  assert.equal(cardDevice('keyboard'), 'keyboard')
  assert.equal(cardDevice('touch'), 'gamepad', 'matches need a controller, so a phone sees that card')
  assert.equal(moveLookLabel('look', 'gamepad'), 'Right stick')
  assert.equal(moveLookLabel('look', 'mouse'), 'Mouse')
  assert.equal(moveLookLabel('look', 'keyboard'), 'Arrow keys', 'keyboard-only play looks with the arrows')
  assert.equal(moveLookLabel('rt', 'mouse'), null)
})

test("a row's chip uses the game's own key names, and a controller's names on touch", () => {
  const gameNames = { rt: 'Click', b: 'Ctrl' }
  const name = (b) => gameNames[b]
  assert.equal(rowLabel('rt', 'mouse', name), 'Click')
  assert.equal(rowLabel('b', 'keyboard', name), 'Ctrl')
  assert.equal(rowLabel('move', 'keyboard', name), 'WASD')
  assert.equal(rowLabel('rt', 'touch', name), 'RT')
  assert.equal(rowLabel('look', 'touch', name), 'Right stick')
  assert.equal(rowLabel('ping', 'touch', name), 'D-pad up')
})

test('the card opens by itself until it has been dismissed once', () => {
  assert.equal(firstRunDue({}), true)
  assert.equal(firstRunDue(undefined), true)
  assert.equal(firstRunDue({ seenHowTo: true }), false)
})

test('the card lists pinging, which has a button of its own', () => {
  assert.ok(howToRows().some((r) => r.button === 'ping' && /ping/i.test(r.action)))
})
