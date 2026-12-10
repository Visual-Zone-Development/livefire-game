// The soldier rig (render/soldier-rig.js) on Babylon's headless engine, with the real soldier model
// and stand-in guns and gloves (their placement is measured from the soldier's hand, not their meshes).
import { register } from 'node:module'
register('./babylon-node.mjs', import.meta.url)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const { NullEngine } = await import('@babylonjs/core/Engines/nullEngine')
const { Scene } = await import('@babylonjs/core/scene')
const { LoadAssetContainerAsync } = await import('@babylonjs/core/Loading/sceneLoader')
const { TransformNode } = await import('@babylonjs/core/Meshes/transformNode')
const { Logger } = await import('@babylonjs/core/Misc/logger')
await import('@babylonjs/loaders/glTF/glTFFileLoader')
await import('@babylonjs/loaders/glTF/2.0')
const { SoldierRig } = await import('../src/render/soldier-rig.js')

Logger.LogLevels = Logger.ErrorLogLevel
const scene = new Scene(new NullEngine())
const glb = (file) => LoadAssetContainerAsync(new Uint8Array(readFileSync(new URL(`../assets/models/${file}`, import.meta.url))), scene, { pluginExtension: '.glb', pluginOptions: { gltf: { skipMaterials: true } } })
const lib = { scene, soldierContainer: await glb('soldier.glb'), actionClips: null, moveClips: await glb('soldier_moves.glb'), weapon: (code) => new TransformNode(`gun-${code}`, scene), fpArm: (side) => new TransformNode(`arm-${side}`, scene) }

const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-6)

test('changing guns leaves the soldier where it stands (it was drawn at the map\'s centre for a frame, on the Scattergun\'s pad)', () => {
  // owner, 2026-12-08: a soldier flickered in the middle of Atrium by the gun. setGun stood the rig at
  // the origin to measure its hand and left it there, so each gun change or respawn drew the soldier there.
  const rig = new SoldierRig(lib, 'red')
  for (const code of ['smg', 'sidearm', 'scattergun']) {
    rig.root.position.set(12, 3, -7)
    rig.root.rotation.set(0, 1.2, 0)
    rig.setGun(code)
    assert.ok(near(rig.root.position.asArray(), [12, 3, -7]), `after the ${code}, at ${rig.root.position.asArray()}`)
    assert.ok(near(rig.root.rotation.asArray(), [0, 1.2, 0]), `after the ${code}, turned ${rig.root.rotation.asArray()}`)
  }
})

test('a gun sits in the hand the same wherever the soldier stands when it takes it', () => {
  const at = (x, z, turn) => {
    const rig = new SoldierRig(lib, 'red')
    rig.root.position.set(x, 0, z)
    rig.root.rotation.set(0, turn, 0)
    rig.setGun('carbine')
    return [...rig.gun.position.asArray(), ...rig.gun.rotationQuaternion.asArray()]
  }
  assert.ok(near(at(0, 0, 0), at(-30, 18, 2.5)))
})

test('turning on the spot, a planted foot stays put on the floor while the body turns over it, and the feet step', async () => {
  const { FreeCamera } = await import('@babylonjs/core/Cameras/freeCamera')
  const { Vector3 } = await import('@babylonjs/core/Maths/math.vector')
  if (!scene.activeCamera) new FreeCamera('cam', new Vector3(0, 1.6, -4), scene)
  scene.useConstantAnimationDeltaTime = true // 16 ms a frame, whatever the clock
  const rig = new SoldierRig(lib, 'blue')
  rig.setGun('carbine')
  rig.play('idle')
  rig.setPivot(true)
  const frame = () => {
    rig.update(1 / 60)
    scene.render()
  }
  for (let i = 0; i < 30; i++) frame()
  const feet = () => rig.legs.map((l) => l[2].absolutePosition.clone())
  let slid = 0, lifted = 0, both = 0
  for (let i = 1; i <= 24; i++) {
    const was = feet(), wasSteps = rig.feet?.steps
    rig.root.rotation.y = (Math.PI / 2) * (i / 24)
    frame()
    const now = feet(), steps = rig.feet?.steps
    assert.ok(steps, 'the pivot is placing the feet')
    for (let f = 0; f < 2; f++) {
      if (wasSteps?.[f].planted && steps[f].planted) slid = Math.max(slid, Math.hypot(now[f].x - was[f].x, now[f].z - was[f].z))
      if (!steps[f].planted) lifted++
    }
    if (!steps[0].planted && !steps[1].planted) both++
  }
  assert.ok(slid < 0.01, `a planted foot moved ${(slid * 100).toFixed(1)} cm in a frame`)
  assert.ok(lifted > 0, 'the feet stepped')
  assert.equal(both, 0, 'never both feet in the air')
  rig.dispose()
})

test('the ready stance keeps both feet still through its whole loop, and its last frame is its first', async () => {
  const { FreeCamera } = await import('@babylonjs/core/Cameras/freeCamera')
  const { Vector3 } = await import('@babylonjs/core/Maths/math.vector')
  if (!scene.activeCamera) new FreeCamera('cam', new Vector3(0, 1.6, -4), scene)
  scene.useConstantAnimationDeltaTime = true // 16 ms a frame
  const rig = new SoldierRig(lib, 'red')
  rig.play('idle')
  assert.ok(rig.current?.name.startsWith('idle_ready'), `'idle' plays the ready stance (${rig.current?.name})`)
  const feet = () => rig.legs.map((l) => l[2].absolutePosition.clone())
  for (let i = 0; i < 15; i++) {
    rig.update(1 / 60)
    scene.render() // past the cross-fade
  }
  const start = feet()
  let moved = 0, hips = [Infinity, -Infinity]
  for (let i = 0; i < 8 * 60; i++) {
    rig.update(1 / 60)
    scene.render()
    feet().forEach((p, f) => (moved = Math.max(moved, Vector3.Distance(p, start[f]))))
    const x = rig.hips.absolutePosition.x
    hips = [Math.min(hips[0], x), Math.max(hips[1], x)]
  }
  assert.ok(moved < 0.02, `a foot moved ${(moved * 100).toFixed(1)} cm`)
  assert.ok(hips[1] - hips[0] > 0.03, `the weight shifts from foot to foot (${((hips[1] - hips[0]) * 100).toFixed(1)} cm)`)
  const ready = lib.moveClips.animationGroups.find((g) => g.name === 'idle_ready')
  for (const ta of ready.targetedAnimations) {
    const keys = ta.animation.getKeys()
    const [a, b] = [keys[0].value, keys.at(-1).value]
    const d = a.w !== undefined ? 1 - Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w) : Vector3.Distance(a, b)
    assert.ok(d < 1e-4, `${ta.target.name} ${ta.animation.targetProperty} closes the loop`)
  }
  rig.dispose()
})

test('the braking step ends in the ready stance\'s first pose, bone for bone', () => {
  const [stop, ready] = ['stop', 'idle_ready'].map((n) => lib.moveClips.animationGroups.find((g) => g.name === n))
  const first = new Map(ready.targetedAnimations.map((ta) => [`${ta.target.name} ${ta.animation.targetProperty}`, ta.animation.getKeys()[0].value]))
  let worst = 0
  for (const ta of stop.targetedAnimations) {
    if (ta.animation.targetProperty !== 'rotationQuaternion') continue
    const a = ta.animation.getKeys().at(-1).value, b = first.get(`${ta.target.name} rotationQuaternion`)
    const deg = (2 * Math.acos(Math.min(1, Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w))) * 180) / Math.PI
    worst = Math.max(worst, deg)
  }
  assert.ok(worst < 2, `a bone ends ${worst.toFixed(1)}° from the stance`)
})

test('every clip the soldiers play is on the rig', async () => {
  const { GAIT } = await import('../src/render/locomotion.js')
  const rig = new SoldierRig(lib, 'blue')
  for (const name of ['idle', 'idle_ready', GAIT.stop.clip, ...Object.values(GAIT.clips).flat().filter((c) => !c.startsWith('back_')), 'jump', 'slide', 'death']) {
    assert.ok(rig.clips[name], `${name} is on the rig`)
  }
  rig.dispose()
})

test('the shield shell follows the soldier\'s own skeleton, stays out of its body\'s meshes, and is hidden until a hit', async () => {
  const { ShieldShell } = await import('../src/render/shield-shell.js')
  const { Color3 } = await import('@babylonjs/core/Maths/math.color')
  const rig = new SoldierRig(lib, 'red')
  const bodyMeshes = rig.root.getChildMeshes().length
  const shell = new ShieldShell(rig, null)
  assert.ok(shell.meshes.length >= 1)
  for (const m of shell.meshes) {
    assert.equal(m.skeleton, rig.lod0.skeleton, 'it moves with the body (and its ragdoll)')
    assert.ok(!rig.meshes.includes(m), 'the body\'s flashes and glow don\'t reach it')
    assert.equal(m.isEnabled(), false)
  }
  shell.set(0.8, { colour: new Color3(0.4, 0.8, 1), near: true })
  assert.equal(shell.meshes[0].isEnabled(), true)
  if (shell.meshes[1]) assert.equal(shell.meshes[1].isEnabled(), false, 'one body at a time: the close-up one up close')
  shell.set(0, { colour: new Color3(0.4, 0.8, 1) })
  assert.ok(shell.meshes.every((m) => !m.isEnabled()), 'gone once its light fades')
  shell.dispose()
  assert.equal(rig.root.getChildMeshes().length, bodyMeshes, 'disposing it leaves the body as it was')
})

test("another soldier's Hammer kicks up and back when they fire, and settles back where it was", () => {
  const rig = new SoldierRig(lib, 'red')
  rig.setGun('hammer')
  const muzzleRise = () => {
    scene.render()
    rig.gun.computeWorldMatrix(true)
    return rig.gun.getDirection(new (rig.gun.position.constructor)(0, 0, 1)).y
  }
  const rest = muzzleRise()
  const at = rig.gun.getAbsolutePosition().clone()
  rig.recoil('hammer')
  for (let i = 0; i < 6; i++) rig.update(1 / 60)
  assert.ok(muzzleRise() > rest + 0.1, 'the muzzle up')
  assert.ok(rig.gun.getAbsolutePosition().subtract(at).length() > 0.02, 'the gun back')
  for (let i = 0; i < 120; i++) rig.update(1 / 60)
  assert.ok(Math.abs(muzzleRise() - rest) < 1e-3, 'settled')
})
