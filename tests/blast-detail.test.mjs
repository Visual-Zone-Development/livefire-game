import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMap } from '../src/core/map.js'
import { animatePuff, moveFragment } from '../src/render/combat-feel.js'

register('./babylon-node.mjs', import.meta.url)
const { Particle } = await import('@babylonjs/core/Particles/particle')
const { NullEngine } = await import('@babylonjs/core/Engines/nullEngine')
const { Scene } = await import('@babylonjs/core/scene')
const { FreeCamera } = await import('@babylonjs/core/Cameras/freeCamera')
const { Vector3 } = await import('@babylonjs/core/Maths/math.vector')
const { BlastDetail } = await import('../src/render/blast-detail.js')
const { Effects } = await import('../src/render/fx.js')

test('brass inherits the initial strafe and clears the sight when the player reverses', t => {
  const engine = new NullEngine()
  t.after(() => engine.dispose())
  engine.createCanvas = () => ({
    getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} })
  })
  const scene = new Scene(engine)
  const eye = new FreeCamera('eye', Vector3.Zero(), scene)
  const fx = new Effects(scene)
  const motion = { vx: -7.45, vy: 0, vz: 0 }
  const dt = 1 / 30
  fx.casing([0.15, 0, 0.6], [1, 0, 0], 'smg', [0, 0, 1], motion)
  const brass = scene.getMeshByName('spent-case')
  const start = brass.position.x
  fx.update(dt)
  assert.equal(brass.position.x, start)
  eye.position.x += motion.vx * dt
  fx.update(dt)
  assert.ok(brass.position.x < start && brass.position.x - eye.position.x > start)
  assert.ok(brass.isEnabled())
  motion.vx *= -1
  eye.position.x += motion.vx * dt
  fx.update(dt)
  assert.equal(brass.isEnabled(), false)
})

for (const frames of [16, 32]) test(`Babylon plays each blast sheet through all ${frames} cells`, () => {
  const system = {}
  animatePuff(system, frames)
  const particle = new Particle(system)
  particle.lifeTime = 2
  Object.assign(particle._properties, {
    initialStartSpriteCellId: system.startSpriteCellID, initialEndSpriteCellId: system.endSpriteCellID,
    initialSpriteCellLoop: system.spriteCellLoop
  })
  for (let i = 0; i < frames; i++) {
    particle.age = (i + 0.5) * particle.lifeTime / frames
    particle.updateCellIndex()
    assert.equal(particle.cellIndex, i)
  }
})

test('a fast fragment bounces off thin cover and loses speed', () => {
  const map = createMap({ size: [8, 8], points: [], ramps: [], boxes: [
    { x0: 1, x1: 1.05, y0: 0, y1: 3, z0: -3, z1: 3, kind: 'wall' }
  ] })
  const chip = { p: [0, 2, 0], v: [16, 0, 0], bounces: 0, life: 1 }
  moveFragment(chip, map, 0.1)
  assert.equal(chip.bounces, 1)
  assert.ok(chip.p[0] < 1 && chip.v[0] < 0 && chip.v[0] > -16)
})

test('heat clears behind walls, debris is reused and the light tier skips both', () => {
  const engine = new NullEngine()
  const scene = new Scene(engine)
  const camera = new FreeCamera('eye', Vector3.Zero(), scene)
  let high = true, visible = true
  const map = { clear: () => visible, ray: () => Infinity }
  const detail = new BlastDetail(scene, () => map, () => high)
  const pos = new Vector3(0, 0, 7)
  detail.burst(pos, 1)
  detail.update(0.05)
  assert.equal(detail.attached, camera)
  assert.deepEqual(pos.asArray(), [0, 0, 7])
  visible = false
  detail.update(0.05)
  assert.equal(detail.attached, null)
  const count = scene.meshes.length
  assert.ok(count > 0)
  detail.burst(pos, 1)
  assert.equal(scene.meshes.length, count)
  high = false
  detail.update(0.05)
  detail.burst(pos, 1)
  assert.ok(detail.chips.every(c => !c.mesh.isEnabled()))
  engine.dispose()
})
