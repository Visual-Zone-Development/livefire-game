import { test } from 'node:test'
import assert from 'node:assert/strict'
import { actionFor, triggers, envelope, replaces, posed } from '../src/render/actions.js'
import { WEAPONS } from '../src/core/tuning.js'

const base = { al: 1, fs: 3, rl: 0, tn: 0, w: 'smg' }

test('starting a reload, throwing, swapping and firing each start their action', () => {
  assert.deepEqual(triggers(base, { ...base, rl: 1 }), ['reload'])
  assert.deepEqual(triggers(base, { ...base, tn: 1 }), ['throw'])
  assert.deepEqual(triggers(base, { ...base, w: 'sidearm' }), ['draw'])
  assert.deepEqual(triggers(base, { ...base, w: 'sidearm', rl: 1 }), ['reload'])
  assert.deepEqual(triggers({ ...base, rl: 1 }, { ...base, w: 'sidearm', rl: 1 }), ['reload'])
  assert.deepEqual(triggers(base, { ...base, fs: 4 }), ['fire'])
  assert.deepEqual(triggers(base, base), [])
})

test('a throw starts at the wind-up when a copy reports one, not when the grenade leaves', () => {
  const b = { ...base, tw: 0 }
  assert.deepEqual(triggers(b, { ...b, tw: 1 }), ['throw'], 'the arm goes back')
  assert.deepEqual(triggers({ ...b, tw: 1 }, { ...b, tw: 1, tn: 1 }), [], 'the grenade leaving does not start it again')
})

test('a reload that is still going does not start again, and the dead and respawning start nothing', () => {
  assert.deepEqual(triggers({ ...base, rl: 1 }, { ...base, rl: 1 }), [])
  assert.deepEqual(triggers(base, { ...base, al: 0, rl: 1 }), [])
  assert.deepEqual(triggers({ ...base, al: 0 }, { ...base, w: 'sidearm' }), [])
  assert.deepEqual(triggers(undefined, base), [])
})

test('several changes at once come out highest rank first', () => {
  assert.deepEqual(triggers(base, { ...base, tn: 1, rl: 1, fs: 4 }), ['throw', 'reload', 'fire'])
})

test('a reload lasts exactly as long as that gun reloads', () => {
  for (const code of Object.keys(WEAPONS)) assert.equal(actionFor('reload', code).dur, WEAPONS[code].reload)
})

test('an action fades in, holds its weight and fades out to nothing at its end', () => {
  const a = actionFor('reload', 'smg')
  assert.equal(envelope(0, a), 0)
  assert.ok(envelope(a.fadeIn / 2, a) > 0 && envelope(a.fadeIn / 2, a) < a.weight)
  assert.equal(envelope(a.dur / 2, a), a.weight)
  assert.ok(envelope(a.dur - a.fadeOut / 2, a) < a.weight)
  assert.equal(envelope(a.dur, a), 0)
})

test('firing holds the aimed stance for a moment after the last shot', () => {
  const a = actionFor('fire', 'smg')
  assert.ok(envelope(a.dur + a.hold / 2, a) > 0)
  assert.equal(envelope(a.dur + a.hold, a), 0)
})

test('a shot does not cut a reload short, but a throw does, and anything replaces a finished action', () => {
  const reloading = { name: 'reload', code: 'smg' }
  assert.equal(replaces('fire', reloading, 0.5), false)
  assert.equal(replaces('throw', reloading, 0.5), true)
  assert.equal(replaces('fire', reloading, 5), true)
  assert.equal(replaces('fire', null, 0), true)
})

test('every action segment lies inside its clip', () => {
  for (const name of ['reload', 'fire', 'throw', 'draw', 'flinch'])
    for (const code of ['smg', 'sidearm']) {
      const [a, b] = actionFor(name, code).seg
      assert.ok(a >= 0 && b <= 1 && a < b, `${name} ${code}`)
    }
})

test('a living soldier aims: chest twisted and leaned, head looking, both hands on the gun', () => {
  assert.deepEqual(posed({ alive: true }), { twist: true, lean: true, look: true, hold: true })
})

test('a dead soldier keeps none of the aim, under the death clip or a ragdoll (issue #1)', () => {
  const none = { twist: false, lean: false, look: false, hold: false }
  assert.deepEqual(posed({ alive: false }), none)
  assert.deepEqual(posed({ alive: false, limp: true }), none)
  assert.deepEqual(posed({ alive: true, limp: true }), none, 'a ragdoll has the bones whatever the state says')
})

test('draws match the fire gate, interrupted reloads yield and automatic hits let the flinch play', async () => {
  const { drawTime } = await import('../src/core/weapons.js')
  for (const code of Object.keys(WEAPONS)) assert.equal(actionFor('draw', code).dur, drawTime(code))
  assert.ok(replaces('draw', { name: 'reload', code: 'smg' }, 0.3))
  assert.equal(replaces('flinch', { name: 'flinch' }, 1 / 15), false)
  assert.ok(replaces('flinch', { name: 'flinch' }, 0.32))
})
