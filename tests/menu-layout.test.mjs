import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MatchSetup } from '../src/screens/match-setup.js'
import { setupLook, settingsLook, sliderRect, updateOptions } from '../src/screens/menu-layout.js'
import { MenuFeedback } from '../src/screens/menu-feedback.js'
import { createSettingsScreen } from '../src/settings.js'

test('mode changes preserve selection, heading gaps and room for prompts', () => {
  const setup = new MatchSetup({ layout: { x: 300, y: 196, width: 440, look: setupLook } })
  setup.menu.select('mode')
  for (const count of [8, 9, 8]) {
    const { menu } = setup
    assert.equal(menu.items.length, count)
    assert.equal(menu.selected.id, 'mode')
    let bottom = 196
    menu.items.forEach((item, i) => {
      const r = menu.rect(i)
      assert.ok(r.y >= bottom + (['mode', 'scoreLimit'].includes(item.id) ? 36 : 0))
      bottom = r.y + r.h
    })
    assert.ok(bottom < 716)
    setup.update({ navX: 1, pressed: () => false }, 1 / 60)
  }
})

test('a pointer drag updates the volume once per step and stays on its original slider', () => {
  const settings = { data: {} }
  const { menu } = createSettingsScreen({ settings, x: 420, y: 214 })
  menu.place({ look: settingsLook })
  const bar = sliderRect(menu.rect(1))
  const pointer = { active: true, pressed: true, down: true, x: bar.x + bar.w * 0.43, y: bar.y }
  const tick = () => updateOptions(menu, { mode: 'mouse', pointer, pressed: () => false }, 0.016)
  tick()
  assert.equal(settings.data.music, 0.4)
  pointer.pressed = false
  pointer.y += 54
  pointer.x += bar.w
  tick()
  assert.equal(settings.data.music, 1)
  assert.equal(settings.data.sfx, undefined)
  pointer.released = true
  pointer.down = false
  assert.equal(tick(), null)
  assert.equal(menu.selected.id, 'music')
})

test('menu audio is quiet on boot, idle frames and gameplay, and responds to focus and page changes', () => {
  const feedback = new MenuFeedback()
  const notes = []
  const game = { state: { screen: 'title' }, menus: { title: { selected: { id: 'play' } } }, audio: { tone: (n) => notes.push(n) }, time: 0 }
  const tick = () => {
    game.time += 0.1
    feedback.update(game)
  }
  tick()
  tick()
  assert.equal(notes.length, 0)
  game.menus.title.selected.id = 'howto'
  tick()
  tick()
  assert.equal(notes.length, 1)
  game.state.screen = 'howto'
  tick()
  assert.equal(notes.length, 3)
  game.state.screen = 'playing'
  tick()
  assert.equal(notes.length, 3)
})

test('the settings page still ends above the footer with Restart audio on it', () => {
  const extra = ['quality', 'controls', 'restartAudio'].map((id) => ({ id, label: id }))
  const { menu } = createSettingsScreen({ settings: { data: {} }, audio: {}, x: 420, y: 214, extra })
  menu.place({ look: settingsLook })
  assert.equal(menu.items.length, 9)
  const rects = menu.items.map((_, i) => menu.rect(i))
  assert.ok(rects.at(-1).y + rects.at(-1).h < 716)
  rects.slice(1).forEach((r, i) => assert.ok(r.y >= rects[i].y + rects[i].h, 'rows do not overlap'))
})

test("Match setup's rows clear its preset tabs and the button hints", async () => {
  globalThis.addEventListener ??= () => {}
  globalThis.document ??= { addEventListener() {} }
  const { setupColumn } = await import('../src/screens/menus.js')
  const setup = new MatchSetup({ layout: setupColumn() })
  setup.setPreset('tdm-warmup') // the longest: nine rows
  const [tab] = setup.tabRects()
  assert.ok(setup.menu.rect(0).y >= tab.y + tab.h + 12)
  const last = setup.menu.rect(setup.menu.items.length - 1)
  assert.ok(last.y + last.h < 716)
})
