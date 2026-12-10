import { test } from 'node:test'
import assert from 'node:assert/strict'
import { shouldUnmute, shouldResume } from '../src/sound/keep-alive.js'
import { VoiceBudget, SOUND_LIMITS } from '../src/sound/voices.js'

test('a pause that lands after the resume (a quick alt-tab) is undone once the page is back in focus', () => {
  // the kit muted the master after its resume had already run: visible, focused, not paused by the launcher
  assert.equal(shouldUnmute({ muted: true, hidden: false, focused: true, launcherPaused: false }), true)
})

test('the sound stays muted while the game really is away: hidden, unfocused or paused by the launcher', () => {
  assert.equal(shouldUnmute({ muted: true, hidden: true, focused: false, launcherPaused: false }), false)
  assert.equal(shouldUnmute({ muted: true, hidden: false, focused: false, launcherPaused: false }), false)
  assert.equal(shouldUnmute({ muted: true, hidden: false, focused: true, launcherPaused: true }), false)
  assert.equal(shouldUnmute({ muted: false, hidden: false, focused: true, launcherPaused: false }), false)
})

test('a suspended or interrupted context is asked to resume again, but not every frame', () => {
  for (const state of ['suspended', 'interrupted']) {
    assert.equal(shouldResume({ state, hidden: false, now: 10, lastTry: 0 }), true)
    assert.equal(shouldResume({ state, hidden: false, now: 10, lastTry: 9.5 }), false, 'within a second of the last try')
    assert.equal(shouldResume({ state, hidden: true, now: 10, lastTry: 0 }), false, 'not while the page is hidden')
  }
  assert.equal(shouldResume({ state: 'running', hidden: false, now: 10, lastTry: 0 }), false)
  assert.equal(shouldResume({ state: 'closed', hidden: false, now: 10, lastTry: 0 }), false)
})

test('at most 32 far sounds play at once; a sound close by always plays', () => {
  const v = new VoiceBudget()
  for (let i = 0; i < SOUND_LIMITS.voices; i++) assert.ok(v.take(0, 30) > 0)
  assert.equal(v.take(0, 30), -1, 'a far sound over the cap is dropped')
  assert.ok(v.take(0, 2) > 0, 'a sound right next to you still plays')
})

test('a voice frees its slot when its last layer ends, without any callback', () => {
  const v = new VoiceBudget(2)
  const a = v.take(0, 30)
  v.take(0, 30)
  v.hold(a, 1.5) // a long tail
  assert.equal(v.take(0.1, 30), -1, 'both still play')
  assert.equal(v.live(0.1), 2, 'the short one is still inside its minimum hold')
  assert.equal(v.live(1), 1, 'the short one has ended; the long tail still holds its slot')
  assert.ok(v.take(1, 30) > 0)
  assert.equal(v.live(2), 0, 'every voice ends on its own')
})
