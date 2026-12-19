import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BotBrain } from '../src/core/bots.js'
import { Soldier } from '../src/core/soldier.js'
import { TUNING } from '../src/core/tuning.js'

/** An open field: everything is in sight, and no paths or lanes. */
const FIELD = {
  clear: () => true,
  path: () => null,
  routes: null,
  spawns: { red: [{ x: -10, y: 0, z: 0 }], blue: [{ x: 10, y: 0, z: 0 }] },
  half: [30, 20]
}

function bot({ grenades = 2, lane = 1, map = FIELD, skill = 'normal' } = {}) {
  const me = new Soldier({ id: 'b', team: 'red', bot: true })
  me.grenades = grenades
  const brain = new BotBrain(skill, () => 0)
  brain.lane = lane
  return { me, brain, map }
}

const enemy = (z, alive = true, more = {}) => ({ id: 'e', team: 'blue', alive, x: 0, y: 0, z, crouch: false, slide: false, shield: 70, shotsFired: 0, ...more })
const world = (map, players, rnd = () => 0) => ({ map, rnd, phase: 'live', live: 40, players, pads: [] })
const think = (brain, me, w, seconds) => {
  let c = {}
  for (let t = 0; t < seconds; t += 1 / 30) c = brain.think(me, w, 1 / 30)
  return c
}

test('a bot with no grenades left never tries to throw one', () => {
  const { me, brain, map } = bot({ grenades: 0 })
  brain.nadeCd = 0
  const pitchBefore = me.body.pitch
  let threw = false
  for (let i = 0; i < 30; i++) threw ||= !!brain.think(me, world(map, [enemy(15)]), 1 / 30).grenade
  assert.equal(threw, false)
  assert.ok(me.body.pitch < pitchBefore + 0.15, 'no lob: it keeps aiming at the enemy')
})

test('a bot with grenades left throws one at mid range', () => {
  const { me, brain, map } = bot({ grenades: 2 })
  brain.nadeCd = 0
  let threw = false
  for (let i = 0; i < 30; i++) threw ||= !!brain.think(me, world(map, [enemy(15)]), 1 / 30).grenade
  assert.equal(threw, true)
})

test('a bot stops shooting at an enemy who died since it last looked', () => {
  const { me, brain, map } = bot()
  brain.visionT = 0
  // See the enemy, then keep aiming until it would fire.
  for (let i = 0; i < 30; i++) brain.think(me, world(map, [enemy(10)]), 1 / 30)
  brain.visionT = 1 // the next look is a while off
  const c = brain.think(me, world(map, [enemy(10, false)]), 1 / 30)
  assert.ok(!c.trigger, 'no shots at the dead')
  assert.equal(brain.target, null)
})

test('a bot aims where its enemy is now, not where it was at its last look', () => {
  const { me, brain, map } = bot()
  brain.visionT = 0
  brain.think(me, world(map, [enemy(10)]), 1 / 30)
  brain.visionT = 1
  const moved = { ...enemy(10), x: 6 } // stepped well to the side between looks
  for (let i = 0; i < 20; i++) brain.think(me, world(map, [moved]), 1 / 30) // under its next look
  const want = Math.atan2(6, 10)
  assert.ok(Math.abs(me.body.yaw - want) < 0.15, `yaw ${me.body.yaw.toFixed(2)} turns toward ${want.toFixed(2)}`)
})

test('a stuck bot on the mid lane switches to a side lane and starts that route from its nearest waypoint', () => {
  const route = (z) => [{ x: -20, y: 0, z }, { x: -10, y: 0, z }, { x: 0, y: 0, z }]
  const map = {
    ...FIELD,
    path: () => [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 50 }], // always "forward", into a wall it never gets past
    routes: {
      red: { mid: route(0), north: route(8), south: route(-8) },
      blue: { mid: route(0), north: route(8), south: route(-8) }
    }
  }
  const { me, brain } = bot({ lane: 0, map })
  brain.routeI = 5
  for (let i = 0; i < 100; i++) { // two stuck checks, 1.5 s apart
    me.body.x = me.body.z = 0 // pinned in place
    brain.think(me, world(map, []), 1 / 30)
  }
  assert.notEqual(brain.lane, 0, 'left the blocked mid lane')
  assert.ok(brain.routeI <= 2, `route index ${brain.routeI} is a waypoint of the new route`)
})

test('a bot doesn\'t see an enemy behind it, so you can flank it (and hit it in the back)', () => {
  const { me, brain, map } = bot()
  const c = think(brain, me, world(map, [enemy(-8)]), 1) // it faces +z; you're 8 m behind
  assert.equal(brain.target, null)
  assert.ok(!c.trigger)
})

test('a bot hears gunfire behind it and turns to fight', () => {
  const { me, brain, map } = bot()
  think(brain, me, world(map, [enemy(-12)]), 0.3) // quiet: unseen
  assert.equal(brain.target, null)
  think(brain, me, world(map, [enemy(-12, true, { shotsFired: 3 })]), 1.5) // it shoots
  assert.equal(brain.target, 'e')
  assert.ok(Math.abs(Math.abs(me.body.yaw) - Math.PI) < 0.3, `turned round (yaw ${me.body.yaw.toFixed(2)})`)
})

test('a good bot goes for the head once its target\'s shield is down', () => {
  const fresh = bot({ skill: 'hard' })
  const rnd = () => 0.99 // never the lucky head-aim roll
  think(fresh.brain, fresh.me, world(fresh.map, [enemy(10)], rnd), 0.5)
  assert.equal(fresh.brain.headAim, false, 'chest while the shield is up')
  think(fresh.brain, fresh.me, world(fresh.map, [enemy(10, true, { shield: 0 })], rnd), 0.5)
  assert.equal(fresh.brain.headAim, true, 'head once it is down')
})

test('a bot with the Scattergun closes in instead of backing out of its own range', () => {
  const { me, brain, map } = bot()
  me.arsenal.take('scattergun')
  const c = think(brain, me, world(map, [enemy(8)]), 0.5)
  assert.ok(c.mz > 0, `moves in (mz ${c.mz})`)
})

test('a bot with no shield and little health breaks off to recharge, and guards cover once out of sight', () => {
  const map = { ...FIELD, path: (from, to) => [{ x: from[0], y: 0, z: from[2] }, { x: to[0], y: 0, z: to[2] }] }
  const { me, brain } = bot({ map })
  me.vitals.hurt(TUNING.vitals.shield + 25)
  let c = think(brain, me, world(map, [enemy(15)]), 0.5)
  assert.equal(brain.retreating, true)
  assert.ok(!c.trigger, 'stops trading shots')
  assert.equal(brain.goalKind, 'retreat')
  assert.equal(c.sprint, true, 'sprints away while they can see it')
  c = think(brain, me, world(map, []), 0.5)
  assert.ok(!c.sprint && c.crouch && !c.mx && !c.mz, 'recharges behind cover')
})

test('a retreating bot still fights back up close', () => {
  const { me, brain, map } = bot()
  me.vitals.hurt(TUNING.vitals.shield + 25)
  const c = think(brain, me, world(map, [enemy(3)]), 0.8)
  assert.equal(c.trigger, true)
})

/** Run a bot for some seconds; how many frames it pulled the trigger and asked to swap. */
const tally = (brain, me, w, seconds) => {
  let fired = 0
  let swaps = 0
  for (let t = 0; t < seconds; t += 1 / 30) {
    const c = brain.think(me, w, 1 / 30)
    fired += c.trigger ? 1 : 0
    swaps += c.swap ? 1 : 0
  }
  return { fired, swaps }
}

test('with the Hammer, a bot aims at the feet and fires, but never inside its own blast (it swaps off instead)', async () => {
  const { Arsenal } = await import('../src/core/weapons.js')
  const { anglesTo } = await import('../src/core/math.js')
  const { me, brain, map } = bot({ grenades: 0 })
  me.arsenal = new Arsenal('hammer', 'smg')
  assert.ok(tally(brain, me, world(map, [enemy(10)]), 3).fired > 0, 'fires at 10 m')
  const pitch = me.body.pitch - brain.err[1] // where it means to aim, without its wobble
  const [, toFeet] = anglesTo(me.eye(), [0, TUNING.bots.rocketAimHeight, 10])
  const [, toChest] = anglesTo(me.eye(), [0, TUNING.body.chest, 10])
  assert.ok(Math.abs(pitch - toFeet) < 0.01 && Math.abs(pitch - toChest) > 0.05, 'aimed at the feet, not the chest')
  const { me: me2, brain: brain2 } = bot()
  me2.arsenal = new Arsenal('hammer', 'smg')
  const near = tally(brain2, me2, world(map, [enemy(4)]), 3)
  assert.equal(near.fired, 0, 'holds fire 4 m away')
  assert.ok(near.swaps > 0, 'and swaps to the SMG')
})

test('with the Hammer, a bot leads a target running across its view', async () => {
  const { Arsenal } = await import('../src/core/weapons.js')
  const { anglesTo, wrapAngle } = await import('../src/core/math.js')
  const { me, brain, map } = bot()
  me.arsenal = new Arsenal('hammer', 'smg')
  let x = 0
  const speed = 6 // running sideways at 6 m/s, 25 m away
  for (let t = 0; t < 2; t += 1 / 30) {
    x += speed / 30
    brain.think(me, world(map, [enemy(25, true, { x })]), 1 / 30)
  }
  const eye = me.eye()
  const [atThem] = anglesTo(eye, [x, 0, 25])
  const flight = Math.hypot(x - eye[0], 25 - eye[2]) / TUNING.rocket.speed
  const [ahead] = anglesTo(eye, [x + speed * flight * TUNING.bots.rocketLead, 0, 25])
  const off = (yaw) => Math.abs(wrapAngle(me.body.yaw - yaw))
  assert.ok(off(ahead) < off(atThem), 'it aims where they will be, not where they are')
})

test("a bot's grenade comes to rest near the enemy it lobbed it at, anywhere in its throwing range", async () => {
  const { Grenade } = await import('../src/core/grenades.js')
  const { aimDir } = await import('../src/core/weapons.js')
  const flat = { collides: (x, y) => y < 0 }
  for (const z of [8, 12, 14, 16, 20, 24]) {
    const { me, brain, map } = bot({ grenades: 2 })
    brain.nadeCd = 0
    let c = {}
    for (let i = 0; i < 30 && !c.grenade; i++) c = brain.think(me, world(map, [enemy(z)]), 1 / 30)
    assert.ok(c.grenade, `threw at ${z} m`)
    const g = Grenade.thrown(me.body.eye(), aimDir(me.body.yaw, me.body.pitch), 'b', 'red')
    while (!g.step(1 / 60, flat));
    const off = Math.hypot(g.x, g.z - z)
    assert.ok(off < 3, `aimed at ${z} m, came to rest ${Math.hypot(g.x, g.z).toFixed(1)} m out`)
  }
})

test('strafe checks avoid walls and drops and favour cover during a reload', () => {
  function side(block, floor, reload = false) {
    const { brain, me } = bot()
    if (reload) me.arsenal.current.reloadT = 1
    const map = { ...FIELD, collides: block, surfaceUnder: floor, clear: from => from[0] < 1 }
    return brain.think(me, world(map, [enemy(12)]), 1 / 30).mx
  }
  assert.ok(side(() => false, () => 0) < 0)
  assert.ok(side(x => x < 0, () => 0) > 0)
  assert.ok(side(() => false, x => x < 0 ? -4 : 0) > 0)
  assert.equal(side(() => true, () => 0), 0)
  assert.ok(side(() => false, () => 0, true) > 0)
})
