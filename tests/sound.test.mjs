import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { EVENTS } from '../src/sound/events.js'

/** A mixer that makes no sound and records what it was asked for (with or without samples loaded). */
function recordingMixer(loaded) {
  const calls = []
  const out = { connect: () => out }
  return {
    calls,
    lastStep: -1,
    farAt: -Infinity,
    whizAt: -Infinity,
    ear: [0, 0, 0],
    ricochet: false,
    has: () => loaded,
    sample: (id, _out, opts) => calls.push(['sample', id, opts]),
    out: () => out,
    duck: () => calls.push(['duck']),
    burst: () => calls.push(['burst']),
    osc: () => calls.push(['osc'])
  }
}

const files = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]))
const played = new Set()
for (const f of files(new URL('../src', import.meta.url).pathname).filter((f) => f.endsWith('.js'))) {
  for (const m of readFileSync(f, 'utf8').matchAll(/sound\.play\('([a-zA-Z]+)'/g)) played.add(m[1])
}
played.add('hitShield').add('hitHealth') // played by name from a choice (match/events.js)

test('every sound the game plays has an entry in the event table', () => {
  for (const name of played) assert.ok(EVENTS[name], `no sound for '${name}'`)
})

test('every sound event makes a sound, with its samples loaded and before they load', () => {
  const args = { code: 'scattergun', pos: [1, 2, 3], own: false, kind: 'kill', head: true, beat: 'magIn', n: 2, won: true, near: 0.8, level: 2, kill: true, run: true, enemy: true }
  for (const loaded of [true, false]) {
    for (const [name, play] of Object.entries(EVENTS)) {
      const m = recordingMixer(loaded)
      play(m, args)
      assert.ok(m.calls.length > 0, `'${name}' made no sound (samples loaded: ${loaded})`)
    }
  }
})

test('the alarm, melee, hit feedback, zoom and stinger are recordings, not synth tones (owner: too arcade)', () => {
  const recorded = [
    ['lowShield', {}], ['melee', { own: true }], ['meleeHit', { own: true, kill: true }], ['hitShield', {}], ['hitHealth', {}],
    ['marker', { kind: 'kill', head: true }], ['shieldBreak', {}], ['rechargeDone', {}], ['zoom', { level: 2 }], ['stinger', { won: true }]
  ]
  for (const [name, args] of recorded) {
    const m = recordingMixer(true)
    EVENTS[name](m, args)
    assert.ok(m.calls.some(([kind]) => kind === 'sample'), `'${name}' plays a recording`)
    assert.ok(!m.calls.some(([kind]) => kind === 'osc'), `'${name}' has no tone generator in it`)
  }
})

test('the shield alarm pounds once the shield is gone, beats softly while it is low, and stops on recharge', async () => {
  const { alarmFor, ALARM } = await import('../src/sound/alarm.js')
  const { TUNING } = await import('../src/core/tuning.js')
  const full = TUNING.vitals.shield
  assert.equal(alarmFor({ shield: full, regen: 'full', active: true }), null)
  assert.equal(alarmFor({ shield: full * 0.5, regen: 'waiting', active: true }), null)
  assert.equal(alarmFor({ shield: full * 0.2, regen: 'waiting', active: true }).sound, 'lowShield')
  const gone = alarmFor({ shield: 0, regen: 'waiting', active: true })
  assert.equal(gone.sound, 'shieldAlarm')
  assert.ok(gone.every >= 0.4 && gone.every <= 0.6, 'a fast heartbeat, about twice a second')
  assert.ok(alarmFor({ shield: full * 0.2, regen: 'waiting', active: true }).every > gone.every, 'the low-shield heartbeat is slower')
  assert.equal(alarmFor({ shield: 0, regen: 'held', active: true }).sound, 'shieldAlarm', 'sprinting holds the recharge, and the alarm with it')
  assert.equal(alarmFor({ shield: 0, regen: 'charging', active: true }), null, 'the recharge starting ends it')
  assert.equal(alarmFor({ shield: 0, regen: 'waiting', active: false }), null, 'dead, or the round is over')
  assert.ok(ALARM.goneLead > 0, 'the break is heard before the first heartbeat')
})

// Owner's picks, 2026-12-09: the shield sounds are armour taking rounds and a heartbeat, "more war like,
// less like a computer" (they replace 2026-12-05's synth beep).
const SHIELD_SOUNDS = [
  ['hitShield', {}, 'shield-hit'], ['shieldHit', { pos: [1, 2, 3] }, 'shield-hit'],
  ['shieldBreak', {}, 'shield-break'], ['shieldBreak', { pos: [1, 2, 3], mine: true }, 'shield-break'],
  ['lowShield', {}, 'heartbeat'], ['shieldAlarm', {}, 'heartbeat-heavy'],
  ['recharge', {}, 'recharge'], ['rechargeDone', {}, 'recharge-lock'],
  ['marker', { kind: 'shield' }, 'shield-hit'], ['marker', { kind: 'pop' }, 'shield-hit']
]

test('every shield sound is its recording, and has no tone in it even before it loads', () => {
  for (const [name, args, clip] of SHIELD_SOUNDS) {
    const m = recordingMixer(true)
    EVENTS[name](m, args)
    assert.ok(m.calls.some(([k, id]) => k === 'sample' && id === clip), `'${name}' plays ${clip}`)
    for (const loaded of [true, false]) {
      const n = recordingMixer(loaded)
      EVENTS[name](n, args)
      assert.ok(!n.calls.some(([k]) => k === 'osc'), `'${name}' has no tone (samples loaded: ${loaded})`)
    }
  }
})

test('a round on a shield glances off with a whine on some hits, never two in a row', (t) => {
  t.mock.method(Math, 'random', () => 0) // every hit would whine if it could
  const m = recordingMixer(true)
  const whined = []
  for (let i = 0; i < 6; i++) {
    m.calls.length = 0
    EVENTS[i & 1 ? 'shieldHit' : 'hitShield'](m, { pos: [0, 0, 0] })
    whined.push(m.calls.some(([, id]) => id === 'shield-ricochet'))
  }
  assert.deepEqual(whined, [true, false, true, false, true, false])
  t.mock.method(Math, 'random', () => 0.99)
  m.calls.length = 0
  EVENTS.hitShield(m, {})
  assert.ok(!m.calls.some(([, id]) => id === 'shield-ricochet'), 'most hits are the strike alone')
})

test('shield breaks leave other sounds alone and play a local cue at any range', () => {
  const own = recordingMixer(true)
  EVENTS.shieldBreak(own, {})
  assert.ok(!own.calls.some(([k]) => k === 'duck'))
  assert.ok(own.calls.some(([, id]) => id === 'shield-break'))
  const theirs = recordingMixer(true)
  EVENTS.shieldBreak(theirs, { pos: [1, 2, 3], mine: true })
  assert.ok(!theirs.calls.some(([k]) => k === 'duck'))
  assert.equal(theirs.calls.filter(([, id]) => id === 'shield-break').length, 2, 'at their chest, and a quieter layer near you')
})

test('every sample the game asks for has its clip, and every shield clip is in use', async () => {
  const src = readFileSync(new URL('../src/sound/sound.js', import.meta.url), 'utf8')
  const ids = [...src.match(/const SAMPLES = \[([\s\S]*?)\]/)[1].matchAll(/'([a-z0-9-]+)'/g)].map((m) => m[1])
  const sfx = new URL('../public/audio/sfx/', import.meta.url).pathname
  for (const id of ids) assert.ok(statSync(join(sfx, `${id}.ogg`)).size > 0, `${id}.ogg`)
  const events = readFileSync(new URL('../src/sound/events.js', import.meta.url), 'utf8')
  for (const [, , clip] of SHIELD_SOUNDS) assert.ok(ids.includes(clip) && events.includes(`'${clip}'`), clip)
})

test('other players do not reset my boot cadence and both kinds of steps carry gear', () => {
  const m = recordingMixer(true)
  EVENTS.step(m, { own: true })
  EVENTS.step(m, { enemy: true, run: true, pos: [0, 0, 2] })
  EVENTS.step(m, { own: true })
  const boots = m.calls.map(([, id]) => id).filter(id => id.startsWith('step-m'))
  assert.equal(boots.length, 3)
  assert.notEqual(boots[0], boots[2])
  assert.equal(boots[1], 'step-m' + (m.lastStep + 1))
  assert.equal(m.calls.filter(([, id]) => id === 'swap').length, 3)
})

test('the Longshot cycles after firing and the Scattergun stays pump-free', () => {
  for (const code of ['longshot', 'scattergun']) {
    const m = recordingMixer(true)
    EVENTS.shot(m, { code, own: true })
    const action = m.calls.filter(([, id]) => ['chamber', 'dry'].includes(id))
    if (code === 'scattergun') assert.equal(action.length, 0)
    else assert.ok(action.some(([, id, opts]) => id === 'chamber' && opts.delay >= 0.2))
  }
})

test('phone grenades keep the blast audible with at most three layers, even during loading', () => {
  for (const loaded of [true, false]) {
    const m = recordingMixer(loaded)
    m.phone = true
    EVENTS.boom(m, { pos: [0, 0, 1], near: 1 })
    assert.ok(m.calls.length <= 3)
    assert.ok(m.calls.some(([kind, id]) => loaded ? id === 'boom' : kind === 'burst'))
  }
})

test('a weakening shield gives a brighter, stronger confirmation before the low break', () => {
  const m = recordingMixer(true)
  for (const weak of [false, true]) EVENTS.marker(m, { kind: 'shield', weak })
  EVENTS.marker(m, { kind: 'pop' })
  const [normal, low, pop] = m.calls.map(c => c[2])
  assert.ok(low.rate > normal.rate && low.gain > normal.gain)
  assert.ok(pop.rate < normal.rate)
})

test('phone crossfire strips remote gun layers while keeping the local action and distant voice reserve', async () => {
  const { VoiceBudget } = await import('../src/sound/voices.js')
  const m = recordingMixer(true)
  m.phone = true
  m.voices = new VoiceBudget()
  for (let i = 0; i < 26; i++) assert.ok(m.voices.take(0, 15, 6) > 0)
  assert.equal(m.voices.take(0, 15, 6), -1)
  assert.ok(m.voices.take(0, 15) > 0)
  assert.ok(m.voices.take(0, 3, 6) > 0)
  EVENTS.shot(m, { code: 'smg', pos: [3, 0, 0] })
  assert.deepEqual(m.calls.map(c => c[1]), ['shot-real'])
  EVENTS.shot(m, { code: 'smg', own: true })
  assert.ok(m.calls.some(c => c[1] === 'dry'))
  m.voices.take(1)
  assert.equal(m.voices.crowded, false)
})

test('an incoming health hit pans the impact and leaves the heartbeat centred', () => {
  const m = recordingMixer(true)
  const pans = []
  m.out = (_, opts) => pans.push(opts?.pan ?? 0)
  EVENTS.hitHealth(m, { pan: -0.78 })
  assert.deepEqual(pans, [-0.78, 0])
})
