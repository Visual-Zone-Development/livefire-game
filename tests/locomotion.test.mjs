import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { TUNING } from '../src/core/tuning.js'
import { JumpPose, gait, turnToward, GAIT, chestBlade, BLADE, Legs, bodyLean } from '../src/render/locomotion.js'

const file = JSON.parse(readFileSync(new URL('../assets/models/strides.json', import.meta.url), 'utf8'))
const strides = file.strides
const dirs = file.dirs
const close = (a, b, e = 1e-6) => Math.abs(a - b) < e

test('the stride speeds were measured from the soldier model in the game', () => {
  const glb = readFileSync(new URL('../assets/models/soldier.glb', import.meta.url))
  const digest = createHash('sha256').update(glb).digest('hex').slice(0, 16)
  assert.equal(file.soldier, digest, 'soldier.glb changed: run blender -b -P tools/blender/stride.py')
  for (const clip of Object.values(GAIT.clips).flat()) assert.ok(strides[clip] > 0, `stride for ${clip}`)
  for (const clip of GAIT.clips.back) assert.ok(Math.abs(dirs[clip]) > 90, `${clip} travels backward`)
})

test('running forward plays the run so a planted foot keeps still on the floor', () => {
  const g = gait({ vx: 0, vz: 6.5, aimYaw: 0 }, strides)
  assert.equal(g.clip, GAIT.clips.run)
  assert.ok(close(g.rate * strides[g.clip], 6.5, 1e-3), 'rate × stride speed = ground speed')
  assert.ok(close(g.twist, 0) && close(g.legYaw, 0))
})

test('strafing turns the legs to face the way you move and twists the chest back to aim', () => {
  const g = gait({ vx: 6.5, vz: 0, aimYaw: 0 }, strides) // moving right while aiming ahead
  assert.equal(g.clip, GAIT.clips.run)
  assert.ok(close(g.legYaw, Math.PI / 2), `legs face the move (${g.legYaw})`)
  assert.ok(close(g.legYaw + g.twist, 0), 'legs + twist = where you aim')
})

test('moving away from where you aim backpedals on the back-run for that side', () => {
  const right = gait({ vx: 3, vz: -4, aimYaw: 0 }, strides, dirs) // back and to the right
  const left = gait({ vx: -3, vz: -4, aimYaw: 0 }, strides, dirs)
  for (const g of [right, left]) assert.ok(GAIT.clips.back.includes(g.clip))
  assert.ok(dirs[right.clip] > 0 && dirs[left.clip] < 0, 'each side plays the clip that travels that way')
  // legs + the clip's own direction = the way you move; legs + twist = where you aim
  const move = Math.atan2(3, -4)
  const d = (dirs[right.clip] * Math.PI) / 180
  assert.ok(close(Math.atan2(Math.sin(right.legYaw + d - move), Math.cos(right.legYaw + d - move)), 0, 1e-6))
  assert.ok(close(right.legYaw + right.twist, 0))
})

test('the twist never passes its limit, and standing still is idle', () => {
  for (let a = -Math.PI; a < Math.PI; a += 0.1) {
    const g = gait({ vx: Math.sin(a) * 5, vz: Math.cos(a) * 5, aimYaw: 0 }, strides)
    assert.ok(Math.abs(g.twist) <= GAIT.maxTwist + 1e-9)
  }
  assert.equal(gait({ vx: 0.1, vz: 0 }, strides).clip, 'idle')
})

test('the body turns toward its aim at a set rate instead of snapping', () => {
  let y = 0
  y = turnToward(y, 2, 10, 0.05)
  assert.ok(close(y, 0.5), `half a radian in 50 ms (${y})`)
  assert.ok(close(turnToward(y, 0.6, 10, 0.05), 0.6), 'and lands exactly on the target')
  assert.ok(turnToward(3, -3, 10, 0.01) > 3 - 1e-9 || turnToward(3, -3, 10, 0.01) < -3, 'the short way round through ±π')
})

test('a soldier with a shouldered gun stands bladed to the aim; a pistol or empty hands stand square', () => {
  assert.equal(chestBlade({ holding: true, shouldered: true }), BLADE)
  assert.ok(BLADE > 0.3 && BLADE < 0.9, 'turned enough for the left arm to reach, not side-on')
  assert.equal(chestBlade({ holding: true, shouldered: false }), 0)
  assert.equal(chestBlade({ holding: false, shouldered: true }), 0)
  assert.equal(chestBlade(), 0)
})

test('the gait has a gap between starting and stopping, so noisy speed never flickers the clip', () => {
  const mid = (GAIT.moveAbove + GAIT.stopBelow) / 2
  assert.equal(gait({ vx: 0, vz: mid }, strides, dirs, { moving: false }).clip, 'idle', 'standing stays standing')
  assert.equal(gait({ vx: 0, vz: mid }, strides, dirs, { moving: true }).clip, GAIT.clips.run, 'running keeps running')
  assert.equal(gait({ vx: 0, vz: GAIT.moveAbove + 0.05 }, strides, dirs, { moving: false }).clip, GAIT.clips.run)
  assert.equal(gait({ vx: 0, vz: GAIT.stopBelow - 0.05 }, strides, dirs, { moving: true }).clip, 'idle')
})

test('a backpedal holds until the move is well forward again, and starts only well behind', () => {
  const between = (GAIT.backBeyond + GAIT.backUntil) / 2 // between the two thresholds
  const v = { vx: Math.sin(between) * 4, vz: Math.cos(between) * 4, aimYaw: 0 }
  assert.ok(!GAIT.clips.back.includes(gait(v, strides, dirs, { moving: true, back: false }).clip), 'running forward stays forward')
  assert.ok(GAIT.clips.back.includes(gait(v, strides, dirs, { moving: true, back: true }).clip), 'backpedalling stays a backpedal')
})

/** Run a soldier's legs for `secs` at 60 fps with the aim held at `aim`; the last frame's answer. */
function hold(legs, aim, secs, move = {}) {
  let out
  for (let t = 0; t < secs - 1e-9; t += 1 / 60) out = legs.step({ aimYaw: aim, ...move }, 1 / 60, strides, dirs)
  return out
}

test('standing, a small change of aim turns the chest and head, not the feet', () => {
  const legs = new Legs()
  legs.place(0)
  const a = hold(legs, 0.3, 0.3) // about 17 degrees
  assert.ok(close(a.legYaw, 0), 'the feet stay planted')
  assert.ok(close(a.twist, 0.3), 'the chest takes the aim')
  assert.equal(a.stepping, 0)
})

test('a glance held off to one side brings the feet round after a moment', () => {
  const legs = new Legs()
  legs.place(0)
  const aim = (GAIT.stand.settle + GAIT.stand.reach) / 2 // past settling, short of the limit
  assert.ok(close(hold(legs, aim, GAIT.stand.settleAfter * 0.8).legYaw, 0), 'not at once')
  const after = hold(legs, aim, GAIT.stand.settleAfter * 0.2 + 0.7)
  assert.ok(close(after.legYaw, aim, 1e-6), `the feet have come round (${after.legYaw})`)
})

test('a big turn while standing turns the legs round to the aim within its time, on the idle (the feet step by IK: pivot.js)', () => {
  const legs = new Legs()
  legs.place(0)
  // the chest leads (the shown aim follows at GAIT.aimRate); the feet start once it passes the reach
  const lead = GAIT.stand.reach / GAIT.aimRate
  const first = hold(legs, Math.PI / 2, lead + 2 / 60)
  assert.ok(first.stepping > 0, `a turn starts as the chest passes ${Math.round((GAIT.stand.reach * 180) / Math.PI)}°`)
  assert.equal(first.clip, 'idle', 'no stepping clip: the feet are placed')
  const half = new Legs()
  half.place(0)
  let turned = 0
  for (let t = 0; t < 2; t += 1 / 60) if (half.step({ aimYaw: Math.PI - 0.01 }, 1 / 60, strides, dirs).stepping > 0) turned += 1 / 60
  assert.ok(turned <= GAIT.stand.stepMax + 0.05, `a half turn takes at most ${GAIT.stand.stepMax} s (${turned.toFixed(2)})`)
  let seen = 0, last = 0, out
  for (let t = 0; t < 1; t += 1 / 60) {
    out = legs.step({ aimYaw: Math.PI / 2 }, 1 / 60, strides, dirs)
    if (out.stepping > 0) seen += 1 / 60
    assert.ok(out.legYaw >= last - 1e-9, 'the legs turn one way, never back')
    last = out.legYaw
  }
  assert.ok(seen <= GAIT.stand.stepTime + 0.05, `a quarter turn takes about ${GAIT.stand.stepTime} s (${seen.toFixed(2)})`)
  assert.ok(close(out.legYaw, Math.PI / 2, 1e-6) && close(out.twist, 0, 1e-6), 'square to the aim again')
  assert.equal(out.clip, 'idle')
})

test('a step follows an aim that keeps moving, and turns the short way round', () => {
  const legs = new Legs()
  legs.place(2.5)
  let out, path = 0, prev = 2.5
  for (let t = 0; t < 1; t += 1 / 60) {
    out = legs.step({ aimYaw: -2.5 }, 1 / 60, strides, dirs) // across the back: the short way is through ±pi
    path += Math.abs(Math.atan2(Math.sin(out.legYaw - prev), Math.cos(out.legYaw - prev)))
    prev = out.legYaw
  }
  assert.ok(close(Math.cos(out.legYaw - -2.5), 1, 1e-9), 'lands on the aim')
  assert.ok(path < 2 * Math.PI - 5 + 1e-6, `the short way (${path.toFixed(2)} rad)`)
  const legs2 = new Legs()
  legs2.place(0)
  let aim = 0
  let o
  for (let t = 0; t < 1.5; t += 1 / 60) o = legs2.step({ aimYaw: (aim += 1.2 / 60) }, 1 / 60, strides, dirs) // a slow sweep
  assert.ok(Math.abs(o.twist) <= GAIT.stand.reach + 0.2, `the feet keep up with a slow sweep (${o.twist.toFixed(2)})`)
})

test('running, the legs turn to the move at a rate that grows with speed', () => {
  const rate = (speed) => {
    const legs = new Legs()
    legs.place(0)
    hold(legs, 0, 0.5, { vx: 0, vz: speed }) // running straight ahead
    const out = legs.step({ aimYaw: Math.PI / 2, vx: speed, vz: 0 }, 0.05, strides, dirs) // now right
    return out.legYaw / 0.05
  }
  assert.ok(rate(6) > rate(2), `faster at a run (${rate(6).toFixed(1)}) than a jog (${rate(2).toFixed(1)})`)
  assert.ok(rate(2) > 0)
})

test('a running soldier leans into its speed, harder as it speeds up, back as it brakes, and into its turns', () => {
  const still = bodyLean({ vx: 0, vz: 0, ax: 0, az: 0, turnRate: 0, legYaw: 0 })
  assert.ok(close(still.forward, 0) && close(still.side, 0), 'standing: upright')
  const run = bodyLean({ vx: 0, vz: 6, ax: 0, az: 0, turnRate: 0, legYaw: 0 })
  const speeding = bodyLean({ vx: 0, vz: 3, ax: 0, az: 8, turnRate: 0, legYaw: 0 })
  const braking = bodyLean({ vx: 0, vz: 3, ax: 0, az: -8, turnRate: 0, legYaw: 0 })
  assert.ok(run.forward > 0, 'a run leans forward')
  assert.ok(speeding.forward > run.forward * 0.5 && braking.forward < 0, `speeding up leans in, braking sits back (${speeding.forward.toFixed(2)}, ${braking.forward.toFixed(2)})`)
  const right = bodyLean({ vx: 0, vz: 6, ax: 0, az: 0, turnRate: 2, legYaw: 0 })
  const left = bodyLean({ vx: 0, vz: 6, ax: 0, az: 0, turnRate: -2, legYaw: 0 })
  assert.ok(right.side > 0 && left.side < 0, 'into the turn, either way')
  const hard = bodyLean({ vx: 0, vz: 9, ax: 0, az: 40, turnRate: 9, legYaw: 0 })
  assert.ok(Math.abs(hard.forward) <= GAIT.lean.max + 1e-9 && Math.abs(hard.side) <= GAIT.lean.max + 1e-9, 'never past the limit')
  const sideways = bodyLean({ vx: 6, vz: 0, ax: 0, az: 0, turnRate: 0, legYaw: Math.PI / 2 })
  assert.ok(close(sideways.forward, run.forward), 'forward is the way the legs face')
})

test('stopping from a run plays the braking step once, facing the way it ran, then stands', () => {
  const legs = new Legs()
  legs.place(0)
  hold(legs, 0, 0.5, { vz: 6 }) // running ahead
  const first = legs.step({ aimYaw: 1.2 }, 1 / 60, strides, dirs) // stops dead, aiming off to the left
  assert.equal(first.clip, GAIT.stop.clip)
  assert.equal(first.loop, false, 'it plays once')
  let out = first, t = 1 / 60
  for (; t < GAIT.stop.time - 1e-9; t += 1 / 60) {
    out = legs.step({ aimYaw: 1.2 }, 1 / 60, strides, dirs)
    assert.equal(out.clip, GAIT.stop.clip, `still braking at ${t.toFixed(2)} s`)
    assert.ok(close(out.legYaw, 0), 'the legs keep facing the way it ran')
  }
  out = hold(legs, 1.2, 0.1)
  assert.equal(out.clip, 'idle', 'then the ready stance')
  out = hold(legs, 1.2, 1)
  assert.ok(close(out.legYaw, 1.2, 1e-6), 'and the feet step round to the aim')
})

test('a walker, or a runner who slowed down first, just stands: no braking step', () => {
  const walker = new Legs()
  walker.place(0)
  hold(walker, 0, 0.5, { vz: GAIT.stop.above - 0.5 })
  assert.equal(walker.step({ aimYaw: 0 }, 1 / 60, strides, dirs).clip, 'idle')
  const easing = new Legs()
  easing.place(0)
  hold(easing, 0, 0.5, { vz: 6 })
  hold(easing, 0, GAIT.stop.within + 0.2, { vz: 1.5 })
  assert.equal(easing.step({ aimYaw: 0 }, 1 / 60, strides, dirs).clip, 'idle')
})

test('moving again ends the braking step at once', () => {
  const legs = new Legs()
  legs.place(0)
  hold(legs, 0, 0.5, { vz: 6 })
  assert.equal(legs.step({ aimYaw: 0 }, 1 / 60, strides, dirs).clip, GAIT.stop.clip)
  const off = legs.step({ aimYaw: 0, vx: 5 }, 1 / 60, strides, dirs)
  assert.notEqual(off.clip, GAIT.stop.clip)
  assert.equal(off.loop, true)
})

test('a flick of the aim turns the body over a moment, not in one frame; a shot shows the real aim at once', () => {
  const legs = new Legs()
  legs.place(0)
  const first = legs.step({ aimYaw: Math.PI / 2 }, 1 / 60, strides, dirs)
  assert.ok(first.aimYaw > 0 && first.aimYaw <= GAIT.aimRate / 60 + 1e-9, `one frame turns at most aimRate (${first.aimYaw.toFixed(3)})`)
  const later = hold(legs, Math.PI / 2, Math.PI / 2 / GAIT.aimRate + 0.05)
  assert.ok(close(later.aimYaw, Math.PI / 2), 'caught up')
  const shot = legs.step({ aimYaw: -1, snap: true }, 1 / 60, strides, dirs)
  assert.equal(shot.aimYaw, -1)
})

test('a flick round behind takes longer for the feet than a quarter turn: the step is timed by the whole turn', () => {
  const stepFor = (angle) => {
    const legs = new Legs()
    legs.place(0)
    let t = 0
    for (let i = 0; i < 120; i++) if (legs.step({ aimYaw: angle }, 1 / 60, strides, dirs).stepping > 0) t += 1 / 60
    return t
  }
  const quarter = stepFor(Math.PI / 2), half = stepFor(Math.PI - 0.01)
  assert.ok(half > quarter + 0.1, `half ${half.toFixed(2)} s, quarter ${quarter.toFixed(2)} s`)
  assert.ok(half <= GAIT.stand.stepMax + 0.05)
})

test('turning on the spot, the chest never leads the legs by more than its lead, and both end on the aim', () => {
  const legs = new Legs()
  legs.place(0)
  let out, most = 0
  for (let t = 0; t < 1.2; t += 1 / 60) {
    out = legs.step({ aimYaw: Math.PI - 0.01 }, 1 / 60, strides, dirs)
    most = Math.max(most, Math.abs(out.twist))
  }
  assert.ok(most <= GAIT.stand.lead + 1e-9, `led by ${((most * 180) / Math.PI).toFixed(0)}°`)
  assert.ok(close(out.legYaw, Math.PI - 0.01, 1e-6) && close(out.aimYaw, Math.PI - 0.01, 1e-6), 'both on the aim')
})

test('lateral steps match ground speed while the chest holds aim through a reversal', () => {
  for (const sign of [-1, 1]) {
    const slow = gait({ vx: sign * 1.2 }, strides, dirs)
    const fast = gait({ vx: sign * 7 }, strides, dirs)
    assert.equal(slow.clip, sign > 0 ? 'strafe_right' : 'strafe_left')
    assert.ok(GAIT.clips.back.includes(fast.clip))
    for (const g of [slow, fast]) {
      assert.ok(close(g.rate * strides[g.clip], g.speed))
      assert.ok(Math.abs(g.twist) < Math.PI / 3)
      assert.ok(close(g.legYaw + g.twist, 0))
      assert.ok(close(g.legYaw + dirs[g.clip] * Math.PI / 180, sign * Math.PI / 2))
    }
    assert.equal(gait({ vx: sign * 1.9 }, strides, dirs, slow).clip, slow.clip)
    assert.equal(gait({ vx: sign * 1.9 }, strides, dirs, fast).clip, fast.clip)
    assert.ok(sign * bodyLean({ vx: sign * 3, ax: -sign * 15 }).side < 0)
  }
})

test('a jump clears ramps, holds at the apex and absorbs one landing even if velocity resets', () => {
  const pose = new JumpPose()
  pose.step(0, 4, 0.03)
  assert.equal(pose.air, false)
  for (const v of [6, 1, 0, -1, -6]) {
    assert.equal(pose.step(0.4, v, 0.03), 0)
    assert.equal(pose.air, true)
  }
  assert.equal(pose.step(0, 0, 0.03), 0)
  assert.equal(pose.air, false)
  assert.equal(pose.step(0, 0, 0.065), 1)
  assert.equal(pose.step(0, 0, 0.2), 0)
  pose.step(1, -6, 0.03)
  pose.step(0, -5, 0.03, false)
  assert.equal(pose.step(0, 0, 0.065), 0)
})

test('remote stride and aim smoothing agree across frame rates and firing catches up immediately', async () => {
  const { followPitch, followVelocity } = await import('../src/render/locomotion.js')
  for (const fps of [20, 60, 120]) {
    let v = 0, pitch = 0
    for (let i = 0; i < fps / 10; i++) {
      v = followVelocity(v, 7 / fps, 1 / fps)
      pitch = followPitch(pitch, 1, 1 / fps, false)
    }
    assert.ok(Math.abs(v - 7 * (1 - Math.exp(-GAIT.follow / 10))) < 1e-8)
    assert.ok(Math.abs(pitch - (1 - Math.exp(-2.4))) < 1e-8)
    assert.equal(followPitch(pitch, -1, 1 / fps, true), -1)
  }
})

test('landing retains descent speed through repeated final airborne positions', () => {
  const pose = new JumpPose()
  pose.step(1, -5, 0.03)
  pose.step(0.12, 0, 0.03)
  pose.step(0, 0, 0.03)
  assert.equal(pose.step(0, 0, 0.065), 1)
})

test('small aim corrections during a backpedal keep the same leading leg', () => {
  const legs = new Legs()
  legs.place(0)
  const step = vx => legs.step({ vx, vz: -7 }, 1 / 60, strides, dirs)
  const start = step(1)
  for (let i = 0; i < 30; i++) assert.equal(step(i % 2 ? 0.2 : -0.2).clip, start.clip)
  assert.notEqual(step(-3).clip, start.clip)
})

/** How fast a planted foot slides over the floor (m/s): the body's velocity less the clip's own. */
function slip({ vx, vz, clip, rate, legYaw }) {
  const along = rate * strides[clip], way = legYaw + (dirs[clip] * Math.PI) / 180
  return Math.hypot(vx - along * Math.sin(way), vz - along * Math.cos(way))
}

test('feet do not slide in any of the eight directions, at a walk, crouched, or sprinting forward', () => {
  const { walk, crouchSpeed, sprint } = TUNING.move
  for (const [speed, how, ways] of [[walk, {}, 8], [crouchSpeed, { crouch: true }, 8], [sprint, { sprint: true }, 2]]) {
    for (let i = 0; i < ways; i++) {
      const a = (i * Math.PI) / 4, v = { vx: speed * Math.sin(a), vz: speed * Math.cos(a) }
      const g = gait({ ...v, aimYaw: 0, ...how }, strides, dirs)
      assert.ok(slip({ ...v, ...g }) <= 0.35, `${JSON.stringify(how)} at ${i * 45} degrees slides ${slip({ ...v, ...g }).toFixed(2)} m/s`)
      assert.ok(Math.abs(g.twist) <= GAIT.maxTwist + 1e-9 && close(Math.sin(g.legYaw + g.twist), 0), 'the chest still faces the aim')
    }
  }
})

test('crouch-walking backwards plays the walk in reverse with the legs facing the aim', () => {
  const g = gait({ vz: -3, crouch: true }, strides, dirs)
  assert.equal(g.clip, GAIT.clips.crouch)
  assert.ok(g.rate < 0 && close(g.twist, 0))
  assert.ok(gait({ vz: 3, crouch: true }, strides, dirs).rate > 0)
  assert.ok(gait({ vz: -3 }, strides, dirs).rate > 0, 'standing, a backpedal has its own clip')
})

test('a crouched sideways walk that wavers never flicks the legs round', () => {
  for (const from of [0, Math.PI]) {
    const legs = new Legs()
    legs.place(0)
    const step = (a) => legs.step({ vx: 3 * Math.sin(a), vz: 3 * Math.cos(a), crouch: true }, 1 / 60, strides, dirs)
    for (let i = 0; i < 60; i++) step(from)
    const way = Math.sign(step(Math.PI / 2).rate)
    for (let i = 0; i < 60; i++) assert.equal(Math.sign(step(Math.PI / 2 + (i % 2 ? 0.2 : -0.2)).rate), way)
  }
})

test('standing up, or stopping, ends the reversed walk', () => {
  const legs = new Legs()
  legs.place(0)
  legs.step({ vz: -3, crouch: true }, 1 / 60, strides, dirs)
  assert.ok(legs.reverse)
  assert.ok(legs.step({ vz: -3 }, 1 / 60, strides, dirs).rate > 0)
  assert.ok(!legs.reverse)
  legs.step({ vz: -3, crouch: true }, 1 / 60, strides, dirs)
  assert.equal(legs.step({ crouch: true }, 1 / 60, strides, dirs).rate, 0)
  assert.ok(!legs.reverse)
})
