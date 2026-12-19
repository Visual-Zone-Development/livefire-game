import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadMap } from './helpers.mjs'
import { rampSlab, RAGDOLL, stillUp, blastFling } from '../src/render/ragdoll-plan.js'

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

test("a ramp's collider has its top face on the ramp's surface, in every direction a ramp rises", () => {
  for (const name of ['bastion', 'grid']) {
    const map = loadMap(name)
    for (const r of map.ramps) {
      const { center, axes, size } = rampSlab(r, 0.3)
      const [ax, ay, az] = axes
      assert.ok(Math.abs(dot(cross(ax, ay), az) - 1) < 1e-9, 'a proper rotation')
      assert.ok(ay[1] > 0, 'the top faces up')
      // Points across the top face sit on the ramp.
      for (const u of [-0.45, 0, 0.45]) {
        for (const w of [-0.45, 0, 0.45]) {
          const p = [0, 1, 2].map((i) => center[i] + ay[i] * size[1] / 2 + ax[i] * u * size[0] + az[i] * w * size[2])
          const h = map.rampHeight(r, p[0], p[2])
          assert.ok(Math.abs(h - p[1]) < 1e-6, `${name} ramp ${r.rise}: ${p[1].toFixed(3)} vs ${h.toFixed(3)}`)
        }
      }
    }
  }
})

test('every ragdoll part but the torso hangs off a part listed before it', () => {
  const seen = new Set()
  for (const p of RAGDOLL) {
    if (p.parent) assert.ok(seen.has(p.parent), `${p.name} after ${p.parent}`)
    else assert.equal(p.name, 'torso')
    seen.add(p.name)
  }
})

test('a dead body standing or crouched still reads as up, and one lying or slumped does not (issue #1)', () => {
  assert.ok(stillUp({ hips: 1.0, head: 1.5 }), 'standing')
  assert.ok(stillUp({ hips: 0.6, head: 1.1 }), 'crouched, or propped upright against cover: hips low, head high')
  assert.ok(!stillUp({ hips: 0.16, head: 0.17 }), 'lying where it fell')
  assert.ok(!stillUp({ hips: 0.25, head: 0.85 }), 'slumped sitting against a wall')
})

test('a body missing a bone is judged by the other one', () => {
  assert.ok(stillUp({ hips: null, head: 1.4 }))
  assert.ok(stillUp({ hips: 0.9, head: null }))
  assert.ok(!stillUp({ hips: null, head: null }))
})

test('a blast that kills throws the body high, tumbling and away from it, the harder the closer it was', () => {
  const g = 22 // ragdolls fall at objectGravity
  const apex = (f) => f.lift ** 2 / (2 * g)
  const near = blastFling([0.8, 0, 0], 5)
  const far = blastFling([4.5, 0, 0], 5)
  assert.ok(apex(near) > 2.5, `right by it: about 3 m up (${apex(near).toFixed(1)} m)`)
  assert.ok(apex(far) < 1, `at the edge of its reach: under a metre (${apex(far).toFixed(1)} m)`)
  assert.ok(near.power > far.power && near.spin > far.spin)
  assert.deepEqual(near.dir, [1, 0, 0], 'away from the blast, along the floor')
  assert.deepEqual(blastFling([3, 0.5, -4], 5).dir.map((v) => +v.toFixed(2)), [0.6, 0, -0.8])
  assert.deepEqual(blastFling([0, 0.2, 0], 5).dir, [0, 0, 0], 'right on top of it: straight up')
})

test('the top of a falling torso tips with the horizontal impact', async () => {
  const { fallSpin } = await import('../src/render/ragdoll-plan.js')
  for (const push of [[3, 1, -4], [-1, 3, 0], [0, 1, 5]]) {
    const spin = fallSpin(push, 2)
    assert.ok(dot(cross(spin, [0, 1, 0]), push) > 0)
    assert.ok(Math.abs(Math.hypot(spin[0], spin[2]) - 2) < 1e-8)
  }
  assert.ok(fallSpin([0, 5, 0], 3).every(Number.isFinite))
})
