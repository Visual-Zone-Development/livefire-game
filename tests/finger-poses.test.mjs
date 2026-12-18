// The hands' finger poses (render/finger-poses.js) and the gloves that carry them (tools/blender/fp_arms.py).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { posesOf, blendPoses, handWeights, fitGlove, fingerChanges } from '../src/render/finger-poses.js'

const close = (a, b, eps = 1e-6) => a.every((v, i) => Math.abs(v - b[i]) < eps)
const curl = (deg) => [Math.sin((deg * Math.PI) / 360), 0, 0, Math.cos((deg * Math.PI) / 360)] // a turn about x

test('a pose read from a glove is each bone’s first rotation key', () => {
  const poses = posesOf([
    { name: 'grip', tracks: [{ bone: 'f_index.01.R', property: 'rotationQuaternion', keys: [curl(30), curl(30)] }, { bone: 'f_index.01.R', property: 'position', keys: [[1, 2, 3]] }] }
  ])
  assert.deepEqual(Object.keys(poses), ['grip'])
  assert.ok(close(poses.grip['f_index.01.R'], curl(30)))
})

test('one pose at full weight comes back as it is', () => {
  const poses = { grip: { a: curl(40) }, open: { a: curl(0) } }
  assert.ok(close(blendPoses(poses, { grip: 1 }).a, curl(40)))
})

test('halfway between two curls is the curl halfway between them', () => {
  const poses = { grip: { a: curl(80) }, open: { a: curl(0) } }
  assert.ok(close(blendPoses(poses, { grip: 0.5, open: 0.5 }).a, curl(40), 1e-3))
})

test('a turn written the other way round the sphere still blends the short way', () => {
  const poses = { grip: { a: curl(80) }, open: { a: curl(0).map((v) => -v) } }
  assert.ok(close(blendPoses(poses, { grip: 0.5, open: 0.5 }).a, curl(40), 1e-3))
})

test('the right hand squeezes the trigger after a shot and lets go', () => {
  assert.deepEqual(handWeights.right({ squeeze: 0 }), { grip: 1, trigger: 0 })
  assert.deepEqual(handWeights.right({ squeeze: 1 }), { grip: 0, trigger: 1 })
})

test('on a reload the left hand opens on the way and closes round the magazine', () => {
  const at = (t) => handWeights.left({ toMag: t })
  assert.equal(at(0).fore, 1)
  const mid = at(0.5)
  assert.ok(mid.open > mid.fore && mid.open > mid.grab, 'open on the way')
  assert.equal(at(1).grab, 1)
  for (const t of [0, 0.25, 0.5, 0.75, 1]) assert.ok(Math.abs(Object.values(at(t)).reduce((a, b) => a + b) - 1) < 1e-9, 'weights add to one')
  assert.deepEqual(handWeights.left({ holding: true }), { grab: 1 })
})

test('a flat hand lays open over its hold, to shove a clip home', () => {
  assert.deepEqual(handWeights.left({ toMag: 1, flat: 1 }), { fore: 0, open: 1, grab: 0 })
  const half = handWeights.left({ toMag: 1, flat: 0.5 })
  assert.equal(half.open, 0.5)
  assert.equal(half.grab, 0.5)
})

test('both gloves carry every pose the hands use', () => {
  const used = new Set([...Object.keys(handWeights.right({ squeeze: 0.5 })), ...Object.keys(handWeights.left({ toMag: 0.5 })), ...Object.keys(handWeights.left({ holding: true }))])
  for (const side of ['right', 'left']) {
    const buf = readFileSync(new URL(`../assets/models/fp_arm_${side}.glb`, import.meta.url))
    const gltf = JSON.parse(buf.toString('utf8', 20, 20 + buf.readUInt32LE(12)))
    const names = new Set((gltf.animations ?? []).map((a) => a.name))
    for (const pose of used) assert.ok(names.has(pose), `fp_arm_${side}.glb has no '${pose}' pose (re-run tools/blender/fp_arms.py)`)
    assert.ok(gltf.skins?.[0]?.joints.length >= 15, 'the glove is skinned to its finger bones')
  }
})

test('each pose on a glove really is its own pose (the open hand is not the grip)', () => {
  for (const side of ['right', 'left']) {
    const buf = readFileSync(new URL(`../assets/models/fp_arm_${side}.glb`, import.meta.url))
    const len = buf.readUInt32LE(12)
    const gltf = JSON.parse(buf.toString('utf8', 20, 20 + len))
    const bin = buf.subarray(20 + len + 8)
    const read = (i) => {
      const a = gltf.accessors[i], v = gltf.bufferViews[a.bufferView]
      const at = bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0)
      return Array.from(new Float32Array(bin.buffer.slice(at, at + 16)))
    }
    const index = gltf.nodes.findIndex((n) => n.name === `f_index.01.${side === 'right' ? 'R' : 'L'}`)
    const turn = (pose) => {
      const anim = gltf.animations.find((a) => a.name === pose)
      const ch = anim.channels.find((c) => c.target.node === index && c.target.path === 'rotation')
      return read(anim.samplers[ch.sampler].output)
    }
    const dot = Math.abs(turn('grip').reduce((s, v, i) => s + v * turn('open')[i], 0))
    assert.ok(dot < 0.999, `fp_arm_${side}.glb: the index finger is the same in 'grip' and 'open' (re-run tools/blender/fp_arms.py)`)
  }
})

test('trigger travel moves the index independently of the fitted grip', () => {
  const index = 'f_index.01.R', middle = 'f_middle.01.R'
  const poses = {
    grip: { [index]: curl(25), [middle]: curl(70) },
    trigger: { [index]: curl(50), [middle]: curl(70) },
    grab: { [index]: curl(40), [middle]: curl(45) },
    open: { [index]: curl(8), [middle]: curl(10) }
  }
  const { grip, trigger } = fitGlove(poses, 'right')
  assert.ok(grip[index][0] < poses.grip[index][0])
  assert.deepEqual(trigger[index], poses.trigger[index])
  assert.deepEqual(grip[middle], trigger[middle])
  assert.ok(grip[middle][0] > poses.grab[middle][0] && grip[middle][0] < poses.grip[middle][0])
})

test('steady grips skip bone writes and still update on squeeze and release', () => {
  const poses = { grip: { finger: curl(35) }, trigger: { finger: curl(70) } }
  const changes = fingerChanges(poses)
  const grip = changes({ grip: 1 })
  assert.ok(grip)
  assert.equal(changes(handWeights.right()), null)
  const squeezed = handWeights.right({ squeeze: 0.6 })
  assert.deepEqual(changes(squeezed), blendPoses(poses, squeezed))
  assert.equal(changes(squeezed), null)
  assert.deepEqual(changes(handWeights.right()), grip)
})
