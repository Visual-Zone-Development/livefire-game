import { test } from 'node:test'
import assert from 'node:assert/strict'
import { atHome, cover } from '../src/screens/home-art.js'

test('the home picture stays behind the pages opened from the title, and nowhere else', () => {
  assert.equal(atHome({ screen: 'title' }), true)
  assert.equal(atHome({ screen: 'howto', howToFrom: 'title' }), true)
  for (const screen of ['settings', 'controls', 'reticle', 'controller']) {
    assert.equal(atHome({ screen, from: 'title' }), true)
    assert.equal(atHome({ screen, from: 'paused' }), false)
  }
  assert.equal(atHome({ screen: 'howto', howToFrom: 'paused', from: 'title' }), false)
  for (const screen of ['setup', 'lobby', 'playing', 'paused', 'results']) assert.equal(atHome({ screen, from: 'title', howToFrom: 'title' }), false)
})

test('the home picture fills a window of any shape and keeps its proportions', () => {
  const picture = { width: 2400, height: 1350 }
  for (const [w, h] of [[1280, 800], [1422, 800], [1867, 800], [1778, 800], [1280, 960]]) {
    const at = cover(picture, w, h)
    assert.ok(at.x <= 0.01 && at.y <= 0.01, `${w}×${h} starts inside the window`)
    assert.ok(at.x + at.w >= w - 0.01 && at.y + at.h >= h - 0.01, `${w}×${h} reaches the far edges`)
    assert.ok(Math.abs(at.w / at.h - 16 / 9) < 1e-6)
  }
})
