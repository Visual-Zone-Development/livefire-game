// Exercise the real first-person pose and hand transforms with stand-in bones.
import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'
register('./babylon-node.mjs', import.meta.url)
const { NullEngine } = await import('@babylonjs/core/Engines/nullEngine')
const { Scene } = await import('@babylonjs/core/scene')
const { TransformNode } = await import('@babylonjs/core/Meshes/transformNode')
const { Viewmodel } = await import('../src/render/viewmodel.js')

test('a swap holds the outgoing reload grip until the weapon changes', (t) => {
  globalThis.location = new URL("http://localhost/")
  t.after(() => { delete globalThis.location })
  const engine = new NullEngine()
  // The held grenade builds a radial texture even while hidden.
  engine.createCanvas = (width, height) => ({ width, height, getContext: () => ({
    createRadialGradient: () => ({ addColorStop() {} }), fillRect() {}
  }) })
  t.after(() => engine.dispose())
  const scene = new Scene(engine)
  const models = {
    weapon: code => new TransformNode(code, scene),
    fpArm(side) {
      const arm = new TransformNode(side, scene)
      for (const [i, name] of ['forearm', 'upper', 'shoulder'].entries()) {
        const bone = new TransformNode(name, scene)
        bone.parent = arm
        bone.position.z = -0.1 - i * 0.3
      }
      return arm
    }
  }
  const vm = new Viewmodel({ scene, parent: new TransformNode('eye', scene), models })
  const frame = reload => vm.update(1 / 60, { reload, ammo: 5, zoom: 0, melee: -1, nade: -1 })
  vm.setWeapon('smg')
  for (let i = 0; i < 30; i++) frame(-1)
  frame(0.45)
  const grip = vm.leftHold.position.clone()
  assert.ok(grip.length() > 0.01)
  vm.setWeapon('sidearm')
  frame(-1)
  assert.equal(vm.code, 'smg')
  assert.ok(vm.leftHold.position.equalsWithEpsilon(grip))
  for (let i = 0; i < 30; i++) frame(-1)
  assert.equal(vm.code, 'sidearm')
  assert.equal(vm.leftHold.position.length(), 0)
})
