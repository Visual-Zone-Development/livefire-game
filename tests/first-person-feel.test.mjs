import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CarryInertia, sprintPose, firingBrace, breathing, localLight, stepWeight, weaponCarry, wristBrace, reverseSwap, swapPose, strideView, EXCHANGE } from '../src/render/first-person-feel.js'
import { FEEL, TUNING, WEAPONS } from '../src/core/tuning.js'

test('breathing stays centred, subtle and disappears at zero weight', () => {
  const low = breathing(3, 1), high = breathing(1, 1)
  assert.ok(low.lift < 0 && high.lift > 0)
  for (let i = 0; i < 600; i++) {
    const t = i / 30
    const { lift, side, roll } = breathing(t, 1)
    assert.ok(Math.abs(lift) < 0.004 && Math.abs(side) < 0.002 && Math.abs(roll) < 0.006)
    assert.ok(Object.values(breathing(t, 0)).every(v => v === 0))
  }
})

test('stride settles smoothly at the same rate across frame rates', () => {
  function sequence(fps) {
    let weight = 0
    for (let i = 0; i < fps / 2; i++) weight = stepWeight(weight, 1 / fps, { speed: 8, ground: true }, 8)
    assert.ok(weight > 0.99)
    const next = stepWeight(weight, 1 / fps, { speed: 0 }, 8)
    assert.ok(next > 0 && next < weight)
    for (let i = 0; i < fps / 4; i++) weight = stepWeight(weight, 1 / fps, { speed: 0 }, 8)
    return weight
  }
  assert.ok(Math.abs(sequence(20) - sequence(144)) < 1e-10)
  assert.ok(stepWeight(1, 1, { speed: 8, ground: true, sliding: true }, 8) < 0.1)
})

test('light picks up a strip along its full length and avoids doubling up at joins', () => {
  const lamp = { kind: 'red', x0: 0, x1: 12, y0: 2, y1: 2.1, z0: 0, z1: 0.1 }
  const eye = { x: 12, y: 1.6, z: 0 }
  const warm = localLight({ lights: [lamp] }, eye)
  const cool = localLight({ lights: [{ ...lamp, kind: 'blue' }] }, eye)
  assert.ok(warm[0] > warm[2] && cool[2] > cool[0])
  assert.deepEqual(localLight({ lights: [lamp, lamp] }, eye), warm)
  assert.deepEqual(localLight({ lights: [lamp] }, { ...eye, z: 5 }), localLight({}, eye))
})

test('swaps exchange out of sight, reverse continuously and settle by the end of the lockout', () => {
  assert.equal(swapPose(EXCHANGE).lower, 1)
  assert.equal(swapPose(EXCHANGE).draw, true)
  assert.equal(swapPose(EXCHANGE - 0.001).draw, false)
  for (const t of [0, 0.12, 0.27, 0.5, 0.75, 1]) {
    const a = swapPose(t), b = swapPose(reverseSwap(t))
    for (const k of ['lower', 'side', 'roll']) assert.ok(Math.abs(a[k] - b[k]) < 1e-9)
  }
  assert.equal(swapPose(1).lower, 0)
  assert.equal(swapPose(1.2).lower, 0)
})

test('the stride alternates, sliding lowers the hands and reduced shake attenuates impact', () => {
  const carry = (phase, stride, slide, dip, reduced) =>
    weaponCarry('smg', phase, stride, 0, slide, dip, reduced, breathing(0, 0), 0)
  const a = carry(0, 1, 0, 0, false)
  const b = carry(Math.PI, 1, 0, 0, false)
  assert.ok(a.side < 0 && b.side > 0 && a.roll > 0 && b.roll < 0)
  const slide = carry(0, 0, 1, 0, false)
  assert.ok(slide.lift < 0 && slide.pitch < 0)
  const landing = carry(0, 0, 0, -0.04, false)
  const calm = carry(0, 0, 0, -0.04, true)
  assert.ok(landing.lift < 0 && landing.pitch > 0)
  assert.equal(calm.lift, landing.lift * 0.25)
})

test('carry follows world velocity in the player frame and reverses on braking', () => {
  const a = new CarryInertia()
  const right = a.step(0.07, { vx: 7 }, [0, 0], 0)
  const turned = new CarryInertia().step(0.07, { vz: -7, yaw: Math.PI / 2 }, [0, 0], 0)
  assert.ok(right.side < 0 && right.roll > 0)
  assert.equal(right.side, turned.side)
  const steady = a.step(1, { vx: 7 }, [0, 0], 0)
  assert.ok(Math.abs(steady.side) < Math.abs(right.side))
  assert.ok(a.step(0.08, {}, [0, 0], 0).side > 0)
  const still = a.step(2, { yaw: Math.PI }, [0, 0], 0)
  assert.ok(Object.values(still).every(x => Math.abs(x) < 1e-9))
})

test('slide entry compresses the carry and full aim suppresses the extra motion', () => {
  const pose = (zoom, reducedShake) => new CarryInertia().step(0.05, { vz: 12, reducedShake }, [-3, 4], zoom)
  const full = pose(0, false), calm = pose(0, true)
  assert.ok(full.lift < 0 && full.pitch > 0 && full.push < 0)
  for (const k in full) assert.equal(calm[k], full[k] * 0.2)
  assert.ok(Object.values(pose(1, false)).every(x => x === 0))
})

test('a reversal tucks the stock while the muzzle trails, with less travel during a burst', () => {
  function reverse(fps, vx, heft, firing) {
    const a = new CarryInertia()
    a.step(3, { vx, ground: true }, [0, 0], 0, heft)
    let pose
    for (let i = 0; i < fps / 5; i++) {
      pose = a.step(1 / fps, { vx: -vx, ground: true }, [0, 0], 0, heft, firing)
    }
    return pose
  }
  const reference = reverse(30, 8, 1.2, 0)
  for (const fps of [20, 30, 60, 120]) {
    const moving = reverse(fps, 8, 1.2, 0)
    const mirror = reverse(fps, -8, 1.2, 0)
    const braced = reverse(fps, 8, 1.2, 1)
    assert.ok(moving.yaw > reverse(fps, 8, 0.8, 0).yaw)
    assert.ok(moving.lift < 0 && moving.push < 0)
    assert.equal(moving.lift, mirror.lift)
    assert.equal(moving.yaw, -mirror.yaw)
    assert.ok(braced.yaw < 0.5 * moving.yaw)
    assert.ok(Math.abs(moving.yaw - reference.yaw) < 1e-9)
  }
})

test('jump and landing follow vertical speed and settle consistently across frame rates', () => {
  const jump = vy => new CarryInertia().step(0.1, { vy }, [0, 0], 0)
  assert.ok(jump(6).lift < 0 && jump(-6).lift > 0)
  function land(fps, speed) {
    const inertia = new CarryInertia()
    let pose
    for (let i = 0; i < fps / 4; i++) {
      pose = inertia.step(1 / fps, { ground: true, landed: i === 0 ? speed : 0 }, [0, 0], 0)
    }
    return pose.lift
  }
  assert.ok(land(20, 10) < land(20, 4))
  assert.ok(Math.abs(land(20, 10) - land(144, 10)) < 1e-10)
  assert.equal(land(20, 10), land(20, 30))
})

test('SMG carry settles without a stride and keeps the slide and landing response', () => {
  const still = breathing(0, 0)
  for (const phase of [0, 1, 2, 3]) {
    const pose = weaponCarry('smg', phase, 0, 0, 0, 0, false, still, 0)
    assert.ok(Object.values(pose).every(v => v === 0))
    const landed = weaponCarry('smg', phase, 0, 0, 1, -0.03, false, still, 0)
    assert.ok(Math.abs(landed.lift + 0.0525) < 1e-8)
  }
})

test('SMG sprint has a stable centre with less motion under reduced shake', () => {
  const carry = (phase, reduced) => weaponCarry('smg', phase, 1, 1, 0, 0, reduced, breathing(0, 0), 0)
  for (const reduced of [true, false]) {
    const a = carry(0, reduced), b = carry(Math.PI, reduced)
    assert.ok(Math.abs((a.yaw + b.yaw) / 2 + 0.49) < 1e-8)
    assert.ok(Math.abs(a.roll - b.roll) > 0)
    assert.ok(Math.abs(a.roll - b.roll) < (reduced ? 0.04 : 0.14))
  }
})

test('each weapon carries differently and the wrist releases for reloads and throws', () => {
  const codes = ['smg', 'carbine', 'sidearm', 'longshot', 'scattergun', 'hammer', 'ranger', 'anvil']
  const yaw = new Set()
  for (const code of codes) {
    const pose = weaponCarry(code, 0, 1, 1, 0, 0, false, breathing(0, 0), 0)
    yaw.add(pose.yaw)
    assert.ok(Object.values(pose).every(Number.isFinite))
    assert.ok(wristBrace(code, 0.06, 0, 0) > 0)
    assert.equal(wristBrace(code, 0.06, 1, 0), 0)
    assert.equal(wristBrace(code, 0.06, 0, 1), 0)
    assert.equal(wristBrace(code, 0.5, 0, 0), 0)
  }
  assert.equal(yaw.size, codes.length)
})

test('shield energy crosses the gloves before the cuffs, then reverses at full charge', async () => {
  const { armEnergy } = await import('../src/render/first-person-feel.js')
  const hit = { shield: { t: 0.8 } }
  assert.ok(armEnergy(hit, false) > armEnergy(hit, true))
  assert.ok(armEnergy({ full: 0.8 }, true) > armEnergy({ full: 0.8 }, false))
  assert.ok(armEnergy({ broke: 0.82 }, false) > 0.95)
  for (const fx of [undefined, {}, { full: 0, broke: 0, shield: null }]) {
    assert.equal(armEnergy(fx, true), 0)
    assert.equal(armEnergy(fx, false), 0)
  }
})

test('sprint clears on a shot or zoom within 100 ms without snapping on normal stops', () => {
  for (const fps of [30, 60, 120]) {
    const remaining = (zoom, firing) => {
      let pose = 1, rate = 0
      for (let i = 0; i < fps / 10; i++) {
        ;[pose, rate] = sprintPose(pose, rate, 1 / fps, false, zoom, firing ? i / fps : -1)
      }
      return pose
    }
    assert.ok(remaining(0, true) < 0.05)
    assert.ok(remaining(1, false) < 0.05)
    assert.ok(remaining(0, false) > 0.4)
  }
})

test('the arms stay braced across automatic rounds and ease out after release', () => {
  assert.equal(firingBrace(-1), 0)
  assert.equal(firingBrace(0), 1)
  assert.equal(firingBrace(1 / 15), 1)
  assert.ok(Math.abs(firingBrace(0.18) - 0.5) < 1e-6)
  assert.equal(firingBrace(0.26), 0)
})

test('heavier barrels take longer to settle on a stop at different frame rates', () => {
  const stop = (heft, fps) => {
    const inertia = new CarryInertia()
    inertia.step(1, { vz: 10 }, [0, 0], 0, heft)
    let pose
    for (let i = 0; i < fps / 5; i++) pose = inertia.step(1 / fps, {}, [0, 0], 0, heft)
    return pose.push
  }
  for (const fps of [20, 60, 120]) {
    assert.ok(stop(1.28, fps) > stop(0.78, fps))
    assert.ok(Math.abs(stop(1.28, fps) - stop(1.28, 20)) < 1e-9)
  }
})

// ---- the sprint -------------------------------------------------------------------------------------
const GUNS = Object.keys(WEAPONS)
const still = breathing(0, 0)
/** A gun's carry through one whole stride (two steps): the middle it moves about, and how far each way. */
function overStride(code, sprint, reduced = false) {
  const poses = Array.from({ length: 48 }, (_, i) => weaponCarry(code, (i / 48) * 2 * Math.PI, 1, sprint, 0, 0, reduced, still, 0))
  const of = (k) => poses.map((p) => p[k])
  const mid = {}, travel = {}
  for (const k in poses[0]) {
    mid[k] = of(k).reduce((a, v) => a + v, 0) / poses.length
    travel[k] = Math.max(...of(k)) - Math.min(...of(k))
  }
  return { mid, travel }
}

test('every gun has its sprint in FEEL, and is carried low and turned across the body while you sprint', () => {
  for (const code of GUNS) {
    assert.ok(FEEL.sprint.guns[code], `${code} has a sprint carry`)
    const walk = overStride(code, 0).mid, run = overStride(code, 1).mid
    assert.ok(run.lift < walk.lift - 0.045, `${code} drops (${run.lift - walk.lift})`)
    assert.ok(Math.abs(run.yaw - walk.yaw) > 0.25, `${code} turns across the body (${run.yaw - walk.yaw})`)
    assert.ok(run.roll - walk.roll > 0.2, `${code} cants (${run.roll - walk.roll})`)
  }
})

test('every gun swings and bounces clearly more in a sprint than at a walk', () => {
  for (const code of GUNS) {
    const walk = overStride(code, 0).travel, run = overStride(code, 1).travel
    assert.ok(run.lift > 0.03 && run.lift > walk.lift * 2.5, `${code} bounces (${walk.lift} → ${run.lift})`)
    assert.ok(run.side > 0.05 && run.side > walk.side * 2.5, `${code} swings (${walk.side} → ${run.side})`)
  }
})

test('reduced shake keeps the sprint carry and quietens the swing', () => {
  for (const code of GUNS) {
    const full = overStride(code, 1), calm = overStride(code, 1, true)
    assert.ok(Math.abs(calm.mid.yaw - full.mid.yaw) < 1e-9 && Math.abs(calm.mid.roll - full.mid.roll) < 1e-9)
    assert.ok(Math.abs(calm.mid.lift - full.mid.lift) < 0.02)
    for (const k of ['side', 'lift']) assert.ok(calm.travel[k] < full.travel[k] * 0.3, `${code} ${k}`)
  }
})

test('the view bobs once a footstep in a sprint, lowest just after the boot lands, and sways once a stride', () => {
  const step = Math.PI // the step clock adds this much between two footfalls (camera.js)
  const at = (n) => strideView(n * step, 1)
  const low = Array.from({ length: 100 }, (_, i) => i / 100).reduce((a, n) => (at(n).lift < at(a).lift ? n : a), 0)
  assert.ok(low > 0 && low < 0.3, `lowest ${low} of a step after the footfall`)
  for (const n of [0.1, 0.4, 0.8]) {
    assert.ok(Math.abs(at(n).lift - at(n + 1).lift) < 1e-9, 'the same on either foot')
    assert.ok(Math.abs(at(n).side + at(n + 1).side) < 1e-9 && Math.abs(at(n).roll + at(n + 1).roll) < 1e-9, 'to the other side on the other foot')
  }
  for (let n = 0; n < 2; n += 0.05) {
    const v = at(n)
    assert.ok(v.lift <= 0 && v.lift > -0.05 && Math.abs(v.side) < 0.03 && Math.abs(v.roll) < 0.012, 'small enough to run with for a whole match')
  }
  assert.deepEqual(Object.values(strideView(1.3, 0)).map(Math.abs), [0, 0, 0], 'nothing at no weight')
})

test('a sprint widens the view, and a slide wider still', () => {
  assert.ok(TUNING.look.sprintFov >= 7 && TUNING.look.slideFov > TUNING.look.sprintFov)
})
