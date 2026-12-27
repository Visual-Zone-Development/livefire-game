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
  shell.set(1.05, { colour: Color3.White(), swell: 0.23 })
  assert.ok(shell.material.needAlphaBlending(), 'broken cells reveal the armour even at peak brightness')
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

test('interrupted direction changes preserve clip weights and the returning stride', () => {
  const rig = new SoldierRig(lib, 'blue')
  rig.play('idle')
  rig.update(0.2)
  for (const name of ['strafe_left', 'strafe_right', 'strafe_left', 'idle']) {
    const previous = rig.fading.find((f) => f.g === rig.clips[name])
    rig.play(name)
    if (previous) assert.equal(rig.current.weight, previous.w)
    rig.update(0.035)
    const sum = rig.fading.reduce((total, f) => total + f.w, rig.current.weight)
    assert.ok(Math.abs(sum - 1) < 1e-6)
  }
  rig.update(0.2)
  assert.equal(rig.fading.length, 0)
  rig.dispose()
})

test('jump tuck follows world height and landing bends the knees without lowering the boots', async () => {
  const { FreeCamera } = await import('@babylonjs/core/Cameras/freeCamera')
  const { Vector3 } = await import('@babylonjs/core/Maths/math.vector')
  if (!scene.activeCamera) new FreeCamera('cam', new Vector3(0, 1.6, -4), scene)
  const rig = new SoldierRig(lib, 'blue')
  rig.root.position.y = 2
  scene.useConstantAnimationDeltaTime = true
  rig.play('jump', { at: 0.42, speed: 0.75, loop: false })
  rig.update(0.25)
  scene.render()
  assert.ok(Math.abs(rig.hips.absolutePosition.y - 3) < 0.02)
  for (const leg of rig.legs) assert.ok(leg[2].absolutePosition.y > 2.35)
  rig.play('idle', { speed: 0 })
  rig.update(0.25)
  scene.render()
  const y = rig.hips.absolutePosition.y
  const z = rig.hips.absolutePosition.z
  const soles = rig.legs.map((leg) => leg[2].absolutePosition.y)
  rig.setLanding(0.075)
  rig.update(0.065)
  scene.render()
  assert.ok(Math.abs(y - rig.hips.absolutePosition.y - 0.075) < 0.005)
  assert.ok(Math.abs(z - rig.hips.absolutePosition.z - 0.0315) < 0.005)
  rig.legs.forEach((leg, i) => assert.ok(Math.abs(leg[2].absolutePosition.y - soles[i]) < 0.02))
  rig.dispose()
})

test('Breacher plates share the animated mesh, weights and draw call at both distances', async () => {
  const { fitPlates } = await import('../src/render/breacher-plates.js')
  const asset = await glb('soldier.glb')
  const meshes = asset.meshes.filter(m => m.name.startsWith('soldier_lod'))
  assert.equal(meshes.length, 2)
  const original = meshes.map(m => m.getTotalVertices())
  const starts = meshes.map(m => m.getTotalIndices())
  const bones = asset.skeletons[0].bones
  for (const [i, name] of [[0,'Hips'],[1,'LeftUpLeg'],[2,'LeftLeg'],[5,'RightUpLeg'],[6,'RightLeg'],[9,'Spine02'],[10,'Spine01'],[12,'LeftShoulder'],[13,'LeftArm'],[17,'Head'],[20,'RightShoulder'],[21,'RightArm']]) {
    assert.equal(bones.find(b => b.getIndex() === i)?.name, name)
  }
  fitPlates(asset)
  for (const [i, mesh] of meshes.entries()) {
    assert.ok(mesh.getTotalVertices() > original[i])
    assert.ok(mesh.getTotalVertices() < 65536)
    assert.equal(mesh.subMeshes.length, 1)
    assert.equal(mesh.subMeshes[0].indexCount, mesh.getTotalIndices())
    const indices = mesh.getIndices()
    const positions = mesh.getVerticesData('position')
    const detail = mesh.getVerticesData('uv2')
    // Only original helmet texels may contribute to the reflective visor.
    assert.ok(detail.slice(0, original[i] * 2).every(v => v < 0))
    assert.ok(detail.slice(original[i] * 2).every(v => v >= 0))
    const { Vector3 } = await import('@babylonjs/core/Maths/math.vector')
    const vertex = j => Vector3.FromArray(positions, indices[j] * 3)
    for (let j = starts[i]; j < indices.length; j += 3) {
      const a = vertex(j), b = vertex(j + 1), c = vertex(j + 2)
      const cross = Vector3.Cross(b.subtract(a), c.subtract(a))
      assert.ok(cross.lengthSquared() > 1e-20, `collapsed triangle on ${mesh.name} at ${j}`)
    }
    const weights = mesh.getVerticesData('matricesWeights')
    const normals = mesh.getVerticesData('normal')
    for (let j = original[i]; j < mesh.getTotalVertices(); j++) {
      assert.ok(Math.abs(weights[4*j] + weights[4*j+1] - 1) < 1e-6)
      assert.ok(Math.abs(Math.hypot(...normals.slice(3*j,3*j+3)) - 1) < 1e-6)
    }
  }
  asset.dispose()
})

test('Breacher upper shells face out and keep each seam attached to its plate', async () => {
  const { buildPlates } = await import('../src/render/breacher-plates.js')
  for (const detailed of [false, true]) {
    const { positions, normals, matricesIndices, matricesWeights, uvs2 } = buildPlates(detailed)
    const shells = new Set()
    for (let i = 0; i < positions.length / 3; i++) {
      const x = positions[3*i], shoulder = x > 0 ? 12 : 20
      const bone = matricesIndices[4*i], next = matricesIndices[4*i+1]
      if (![12,14,20,22].includes(bone)) continue
      const cuff = bone === shoulder+2, chest = next === 10
      assert.equal(bone, cuff ? shoulder+2 : shoulder)
      assert.equal(next, cuff ? 0 : chest ? 10 : shoulder+1)
      assert.equal(matricesWeights[4*i], cuff ? 1 : chest ? 0.36 : 0.58)
      // Exclude seam walls, chamfers and the back of each shell.
      const u = uvs2[2*i], v = uvs2[2*i+1]
      if (u === 0 || v > 0.5) continue
      assert.ok(chest ? normals[3*i+2] > 0.8 : normals[3*i]*Math.sign(x) > 0.8)
      shells.add(bone + '/' + next)
    }
    assert.equal(shells.size, 6)
  }
})

test('Breacher leg guards follow their own leg and stay clear of the knee hinge', async () => {
  const { buildPlates } = await import('../src/render/breacher-plates.js')
  for (const detailed of [false, true]) {
    const { positions, matricesIndices, matricesWeights } = buildPlates(detailed)
    const thighs = new Set(), shins = new Set()
    for (let i = 0; i < positions.length / 3; i++) {
      const x = positions[i*3], y = positions[i*3+1]
      const thigh = x > 0 ? 1 : 5
      if (y > 0.61 && y < 0.89) {
        assert.equal(matricesIndices[i*4], thigh)
        assert.equal(matricesWeights[i*4], 1)
        thighs.add(thigh)
      }
      if (y > 0.25 && y < 0.45) {
        assert.ok(Math.abs(x) < 0.29, "no stacked outer calf shell")
        assert.equal(matricesIndices[i*4], thigh + 1)
        assert.equal(matricesWeights[i*4], 1)
        shins.add(thigh)
      }
    }
    assert.equal(thighs.size, 2)
    assert.equal(shins.size, 2)
  }
})

test('knee shells bridge the hinge and boot guards stay above the sole at both distances', async () => {
  const { buildPlates } = await import('../src/render/breacher-plates.js')
  for (const detailed of [true, false]) {
    const { positions, matricesIndices, matricesWeights } = buildPlates(detailed)
    const joints = new Set()
    for (let i=0; i<positions.length/3; i++) {
      const [x,y,z] = positions.slice(3*i,3*i+3)
      const thigh = x > 0 ? 1 : 5, foot = thigh+2
      const [primary, secondary] = matricesIndices.slice(4*i,4*i+2)
      if (y > 0.45 && y < 0.61 && z > 0.06) {
        assert.deepEqual([primary,secondary],[thigh+1,thigh])
      } else if (y < 0.22) {
        assert.ok(y > 0.01)
        assert.equal(primary,foot)
        assert.equal(secondary,z > 0.05 ? foot+1 : thigh+1)
      } else continue
      assert.ok(matricesWeights[4*i] > 0 && matricesWeights[4*i] < 1)
      joints.add(primary + '/' + secondary)
    }
    assert.equal(joints.size, 6)
  }
})

test('Breacher wear stays inside its atlas tiles and the shoulder stencil is close-up only', async () => {
  const { buildPlates } = await import('../src/render/breacher-plates.js')
  for (const detailed of [true, false]) {
    const { uvs2, positions, indices, matricesIndices } = buildPlates(detailed)
    assert.ok(!matricesIndices.includes(17), 'keep added hardware off the helmet')
    assert.equal(uvs2.length, positions.length / 3 * 2)
    const tiles = new Set()
    const tile = i => {
      const x = uvs2[2*i] * 1024, y = uvs2[2*i+1] * 512
      if (x === 0 && y === 0) return -1
      if (x === 0 && y === 512) return -2 // brushed alloy
      assert.ok(x%256 >= 20 && x%256 <= 236 && y%256 >= 20 && y%256 <= 236)
      return Math.floor(x/256) + 4*Math.floor(y/256)
    }
    for (let i = 0; i < indices.length; i += 3) {
      const first = tile(indices[i])
      assert.equal(first, tile(indices[i+1]))
      assert.equal(first, tile(indices[i+2]))
      tiles.add(first)
    }
    assert.equal(tiles.has(1), detailed)
    assert.ok(tiles.has(7) && tiles.has(-1) && tiles.has(-2))
  }
})

test('ready stance plants both boots, sprint alternates shoulders and firing restores aim', async () => {
  const { FreeCamera } = await import('@babylonjs/core/Cameras/freeCamera')
  const { Vector3 } = await import('@babylonjs/core/Maths/math.vector')
  if (!scene.activeCamera) new FreeCamera('cam', new Vector3(0, 1.6, -4), scene)
  scene.useConstantAnimationDeltaTime = true
  const rig = new SoldierRig(lib, 'red')
  rig.setGun('smg')
  rig.play('idle', { speed: 0 })
  const frame = (ready, sprint, fired = false) => {
    rig.setCarry({ ready, sprint, fired }, 1/60)
    rig.update(1/60)
    scene.render()
  }
  for (let i=0; i<20; i++) frame(false, false)
  const soles = rig.legs.map(leg => leg[2].absolutePosition.clone())
  const hip = rig.hips.absolutePosition.y
  for (let i=0; i<25; i++) frame(true, false)
  assert.ok(hip - rig.hips.absolutePosition.y > 0.04)
  rig.legs.forEach((leg, i) => assert.ok(leg[2].absolutePosition.subtract(soles[i]).length() < 0.01))
  const aim = () => rig.gun.getDirection(Vector3.Forward()).normalize().y
  const readyAim = aim()
  rig.play('sprint')
  const turns = []
  for (let i=0; i<75; i++) {
    frame(false, true)
    turns.push(rig.strideTurn)
  }
  assert.ok(Math.min(...turns) < -0.35 && Math.max(...turns) > 0.35)
  assert.ok(aim() < readyAim - 0.2)
  frame(false, false, true)
  assert.equal(rig.strideTurn, 0)
  assert.ok(Math.abs(aim()-readyAim) < 0.01)
  for (let i=0; i<8; i++) {
    frame(false, true)
    assert.ok(Math.abs(aim()-readyAim) < 0.01)
  }
  for (let i=0; i<20; i++) frame(false, true)
  assert.ok(aim() < readyAim - 0.2)
  rig.dispose()
})

test('Breacher tapers the waist and legs while the helmet, hands, knees and boots keep their fit', async () => {
  const { fitPlates } = await import('../src/render/breacher-plates.js')
  const asset = await glb('soldier.glb')
  const mesh = asset.meshes.find(m => m.name === 'soldier_lod0')
  const before = mesh.getVerticesData('position').slice()
  fitPlates(asset)
  const after = mesh.getVerticesData('position')
  let shoulder = 0, cuff = 0, waist = 0, thigh = 0, calf = 0
  for (let i=0; i<before.length; i+=3) {
    const y = before[i+1]
    const width = Math.abs(before[i])
    assert.equal(after[i+1], y)
    if (y <= 0.20 || (y >= 0.52 && y <= 0.57) || (y <= 0.98 && width > 0.33) || y >= 1.58) {
      assert.equal(after[i], before[i])
      assert.equal(after[i+2], before[i+2])
    }
    const gain = Math.abs(after[i])-width
    if (y > 1.04 && y < 1.12) waist = Math.max(waist, -gain)
    if (y > 0.68 && y < 0.82) thigh = Math.max(thigh, -gain)
    if (y > 0.34 && y < 0.41) calf = Math.max(calf, -gain)
    if (y > 1.35 && y < 1.5) shoulder = Math.max(shoulder, gain)
    if (y > 1.06 && y < 1.15) cuff = Math.max(cuff, gain)
  }
  assert.ok(shoulder > 0.011 && shoulder < 0.018)
  assert.ok(cuff > 0.004 && cuff < 0.012)
  for (const inset of [waist, thigh, calf]) assert.ok(inset > 0.006 && inset < 0.02)
  asset.dispose()
})

test('glove pads move with the first two segments of each finger in one skinned mesh', async () => {
  const { fitFingerPads } = await import('../src/render/glove-pads.js')
  for (const side of ['left','right']) {
    const asset = await glb('fp_arm_' + side + '.glb')
    const hand = asset.meshes.find(m => m.name === 'hand')
    const start = hand.getTotalVertices()
    fitFingerPads(hand)
    assert.equal(hand.subMeshes.length, 1)
    assert.equal(hand.subMeshes[0].indexCount, hand.getTotalIndices())
    const joints = hand.getVerticesData('matricesIndices')
    const weights = hand.getVerticesData('matricesWeights')
    const positions = hand.getVerticesData('position')
    const fingers = new Set()
    for (let i=start; i<hand.getTotalVertices(); i++) {
      const bone = hand.skeleton.bones.find(b => b.getIndex() === joints[4*i])
      fingers.add(bone.name)
      assert.match(bone.name, /^f_(index|middle|ring|pinky)\.0[12]\.[LR]$/)
      assert.equal(weights[4*i], 1)
      assert.ok(positions[3*i+2] > 0.015 && positions[3*i+2] < 0.115)
    }
    assert.equal(fingers.size, 8)
    asset.dispose()
  }
})

test('elbow guards bridge the upper and lower arm on both sides and distances', async () => {
  const { buildPlates } = await import('../src/render/breacher-plates.js')
  for (const detailed of [false,true]) {
    const { positions, matricesIndices, matricesWeights } = buildPlates(detailed)
    const arms = new Set()
    for (let i=0; i<positions.length/3; i++) {
      const upper = matricesIndices[4*i]
      if (upper !== 13 && upper !== 21) continue
      assert.equal(matricesIndices[4*i+1], upper+1)
      assert.ok(matricesWeights[4*i] > 0.4 && matricesWeights[4*i] < 0.6)
      assert.ok(positions[3*i+2] < -0.05)
      arms.add(upper)
    }
    assert.equal(arms.size, 2)
  }
})

test('strafe shifts weight between feet and crouch sinks back without sliding the boots', async () => {
  const { FreeCamera } = await import('@babylonjs/core/Cameras/freeCamera')
  const { Vector3 } = await import('@babylonjs/core/Maths/math.vector')
  if (!scene.activeCamera) new FreeCamera('cam', new Vector3(0, 1.6, -4), scene)
  scene.useConstantAnimationDeltaTime = true
  const rig = new SoldierRig(lib, 'blue')
  rig.setGun('smg')
  rig.setFooting(() => 0)
  const frame = (moving, crouch) => {
    rig.setCarry({ ready:false, sprint:false, moving, crouch }, 1/60)
    rig.update(1/60)
    scene.render()
    return rig.support
  }
  rig.play('strafe_right', { speed: 2 })
  const steps = Array.from({ length: 90 }, () => frame(true,false))
  assert.ok(Math.min(...steps) < -0.1 && Math.max(...steps) > 0.1)
  rig.play('crouch_walk', { speed: 0 })
  for (let i=0;i<40;i++) frame(false,false)
  const soles = rig.legs.map(leg => leg[2].absolutePosition.clone())
  const hip = rig.hips.absolutePosition.clone()
  for (let i=0;i<40;i++) frame(false,true)
  assert.ok(hip.z - rig.hips.absolutePosition.z > 0.03)
  rig.legs.forEach((leg,i) => assert.ok(leg[2].absolutePosition.subtract(soles[i]).length() < 0.01))
  rig.dispose()
})

test('the crouch walk plays smoothly in reverse, through its loop and through a change of direction', async () => {
  const { FreeCamera } = await import('@babylonjs/core/Cameras/freeCamera')
  const { Vector3 } = await import('@babylonjs/core/Maths/math.vector')
  if (!scene.activeCamera) new FreeCamera('cam', new Vector3(0, 1.6, -4), scene)
  scene.useConstantAnimationDeltaTime = true
  const rig = new SoldierRig(lib, 'blue')
  const foot = () => rig.legs[0][2].absolutePosition.subtract(rig.hips.absolutePosition)
  const walk = (speed, frames) => {
    let last = foot(), jump = 0, travel = 0
    for (let i = 0; i < frames; i++) {
      rig.play('crouch_walk', { speed })
      rig.update(1 / 60)
      scene.render()
      const now = foot(), moved = now.subtract(last).length()
      jump = Math.max(jump, moved)
      travel += moved
      last = now
    }
    return { jump, travel }
  }
  walk(2, 40) // let it fade in
  const on = walk(2, 120), turned = walk(-2, 120)
  assert.ok(on.travel > 1, 'it walks')
  assert.ok(Math.abs(turned.travel - on.travel) < on.travel * 0.15, `in reverse as far: ${on.travel.toFixed(2)} and ${turned.travel.toFixed(2)} m`)
  assert.ok(turned.jump < on.jump * 1.3, `no jump: ${on.jump.toFixed(3)} and ${turned.jump.toFixed(3)} m a frame`)
  rig.dispose()
})

test('firing keeps both upper arms near collar height and the support hand on the SMG', async () => {
  const { FreeCamera } = await import('@babylonjs/core/Cameras/freeCamera')
  const { Vector3 } = await import('@babylonjs/core/Maths/math.vector')
  if (!scene.activeCamera) new FreeCamera('cam', new Vector3(0, 1.6, -4), scene)
  scene.useConstantAnimationDeltaTime = true
  const actionClips = await glb('soldier_actions.glb')
  const rig = new SoldierRig({ ...lib, actionClips }, 'red')
  try {
    rig.setGun('smg')
    for (const clip of ['idle', 'run', 'crouch_walk']) {
      rig.play(clip)
      for (let i = 0; i < 36; i++) {
        rig.action('fire', 'smg')
        rig.update(1 / 60)
        scene.render()
        if (i < 20) continue
        for (const side of ['Left', 'Right']) {
          const collar = rig.byName.get(side + 'Shoulder').absolutePosition
          const arm = rig.byName.get(side + 'Arm').absolutePosition
          const rise = arm.y - collar.y
          assert.ok(rise > -0.035 && rise < 0.065, `${clip} ${side} shoulder rise ${rise}`)
        }
        assert.ok(rig.ikInfo.leftMiss < 0.01, `${clip} wrist miss ${rig.ikInfo.leftMiss}`)
      }
    }
  } finally {
    rig.dispose()
    actionClips.dispose()
  }
})

test('changing combat detail switches the body at midrange and restores full detail', async () => {
  const { FreeCamera } = await import('@babylonjs/core/Cameras/freeCamera')
  const { Vector3 } = await import('@babylonjs/core/Maths/math.vector')
  const rig = new SoldierRig(lib, 'red')
  const camera = new FreeCamera('lod-test', new Vector3(0, 1, -15), scene)
  const bodyAt = (meters) => {
    camera.position.z = -meters
    camera.getViewMatrix(true)
    return rig.lod0.getLOD(camera)
  }
  try {
    assert.equal(bodyAt(15), rig.lod0)
    rig.setLodDistance(10)
    assert.equal(bodyAt(6), rig.lod0)
    assert.equal(bodyAt(15), rig.lod1)
    rig.setLodDistance(22)
    assert.equal(bodyAt(15), rig.lod0)
    assert.equal(bodyAt(26), rig.lod1)
  } finally {
    camera.dispose()
    rig.dispose()
  }
})

test('first-person shield energy lights the glove then cuff without tinting weapon hardware', async () => {
  const { fitArmour } = await import('../src/render/weapon-hardware.js')
  const node = new TransformNode('test-hand', scene)
  const fore = new TransformNode('test-forearm', scene)
  const { PBRMaterial } = await import('@babylonjs/core/Materials/PBR/pbrMaterial')
  const { Mesh } = await import('@babylonjs/core/Meshes/mesh')
  const shared = new PBRMaterial('shared', scene)
  const fabric = new Mesh('hand', scene)
  fabric.parent = node
  fabric.material = shared
  const sleeve = new Mesh('forearm', scene)
  sleeve.parent = fore
  sleeve.material = shared
  const armour = fitArmour(scene, { right: { node, fore } }, 'blue')
  const power = material => {
    let value
    material.pluginManager.getPlugin('ArmShield').bindForSubMesh({
      updateFloat(key, v) { assert.equal(key, 'armPower'); value = v }
    })
    return value
  }
  const glove = node.getChildMeshes().find(m => m.name === 'glove-guard').material
  const cuff = fore.getChildMeshes().find(m => m.name === 'wrist-seal').material
  const before = scene.meshes.length
  armour.pulse({ shield: { t: 0.85 } }, false)
  assert.ok(power(glove) > 0)
  assert.equal(power(fabric.material), power(glove))
  assert.equal(power(cuff), 0)
  assert.ok(!armour.metal.pluginManager?.getPlugin('ArmShield'))
  assert.ok(!shared.pluginManager?.getPlugin('ArmShield'))
  armour.pulse({ shield: { t: 0.38 } }, false)
  assert.ok(power(cuff) > power(glove))
  assert.equal(power(sleeve.material), power(cuff))
  const full = power(cuff)
  armour.pulse({ shield: { t: 0.38 } }, true)
  assert.ok(power(cuff) < full)
  armour.pulse({}, false)
  assert.equal(power(cuff), 0)
  assert.equal(power(glove), 0)
  assert.equal(scene.meshes.length, before)
  const local = fabric.material
  node.dispose()
  fore.dispose()
  armour.dispose()
  assert.ok(!scene.materials.includes(local))
  assert.ok(scene.materials.includes(shared))
  shared.dispose()
})
