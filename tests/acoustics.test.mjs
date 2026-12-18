import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createMap } from '../src/core/map.js'
import { enclosure, obstruction, impulse } from '../src/sound/acoustics.js'
import { Mixer } from '../src/sound/mixer.js'

const bastion = createMap(JSON.parse(readFileSync(new URL('../concept/maps/bastion.json', import.meta.url))))
const inside = [-25, 1.62, 0]
const outside = [-15, 1.62, 0]

test('the Bastion doorway separates a wall, its edge and an open shot', () => {
  assert.deepEqual(obstruction(bastion, inside, [-21, 1.62, 0]), { cutoff: 900, gain: 0.5 })
  assert.deepEqual(obstruction(bastion, inside, [-21, 1.62, 2]), { cutoff: 2500, gain: 0.71 })
  assert.equal(obstruction(bastion, inside, [-21, 1.62, 3.5]), null)
  assert.equal(obstruction(null, inside, outside), null)
  assert.ok(enclosure(bastion, inside) > 0.65)
  assert.equal(enclosure(bastion, outside), 0)
})

test('open reflections arrive later, and both stereo fields leave the attack clear', () => {
  const ctx = { sampleRate: 48000, createBuffer: (n, length) => {
    const data = Array.from({ length: n }, () => new Float32Array(length))
    return { getChannelData: i => data[i] }
  } }
  for (const covered of [true, false]) {
    const buffer = impulse(ctx, covered)
    const times = [0, 1].map(ch => buffer.getChannelData(ch).findIndex(v => v !== 0) / ctx.sampleRate)
    assert.notEqual(...times)
    for (const t of times) assert.ok(covered ? t > 0.01 && t < 0.03 : t > 0.09 && t < 0.13)
  }
})

test('room probes are rate limited and the shield break bypasses only the world filter', () => {
  const node = () => ({ connect(to) { this.to = to; return to }, disconnect() { this.to = null } })
  const ctx = { currentTime: 0, createGain: node, createBiquadFilter: () => ({
    ...node(), frequency: { cancelScheduledValues() {}, setValueAtTime() {}, exponentialRampToValueAtTime() {} }
  }) }
  const sfx = node()
  const mixer = new Mixer({ ctx, buses: { sfx } }, [])
  let rays = 0
  const map = { ray: () => { rays++; return Infinity } }
  mixer.listen(inside, map)
  mixer.listen(outside, map)
  assert.equal(rays, 5)
  ctx.currentTime = 0.2
  mixer.listen(outside, map)
  ctx.currentTime = 1
  mixer.listen(outside, map)
  assert.equal(rays, 10)
  const world = mixer.out(null)
  mixer.duck()
  assert.equal(mixer.out(null, { bus: 'ui' }), sfx)
  assert.equal(world.to.type, 'lowpass')
  assert.equal(world.to.to, sfx)
})

test('phone blasts keep stereo direction and repeated shield breaks restore the connected mix', () => {
  const levels = []
  const gain = { cancelScheduledValues() {}, setValueAtTime(v) { levels.push(v) }, exponentialRampToValueAtTime(v) { levels.push(v) } }
  const node = () => ({ gain, connect(to) { this.to = to; return to }, setPosition() {} })
  const ctx = { currentTime: 0, createGain: node, createPanner: node }
  const sfx = node()
  const mixer = new Mixer({ ctx, buses: { sfx } }, [], true)
  const world = mixer.out(null)
  for (let i = 0; i < 3; i++) {
    ctx.currentTime += 0.1
    const blast = mixer.out([1, 1, 0], { bus: 'blast', spatial: true })
    assert.equal(blast.panningModel, 'equalpower')
    assert.equal(blast.to.to, world)
    mixer.duck()
    assert.equal(world.to, sfx)
    assert.equal(levels.at(-1), 1)
  }
  assert.ok(levels.every(v => v >= 0.7))
})
