import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadMap } from './helpers.mjs'
import { Vitals, regenPhase, advanceRegenClock } from '../src/core/vitals.js'
import { Arsenal, Weapon, traceShot, aimDir, magnetize, magnetAngle, falloffAt } from '../src/core/weapons.js'
import { Grenade } from '../src/core/grenades.js'
import { TUNING, WEAPONS } from '../src/core/tuning.js'

test('the shield absorbs damage before health', () => {
  const v = new Vitals()
  v.hurt(60)
  assert.equal(v.shield, 10)
  assert.equal(v.health, TUNING.vitals.health)
  const r = v.hurt(20)
  assert.equal(r.shieldBroke, true)
  assert.equal(v.shield, 0)
  assert.equal(v.health, TUNING.vitals.health - 10)
})

test('shields start recharging after 4 s untouched; sprinting holds the recharge', () => {
  const v = new Vitals()
  v.hurt(40)
  for (let t = 0; t < 3.9; t += 0.1) v.tick(0.1)
  assert.equal(v.shield, 30, 'nothing before the delay')
  for (let t = 0; t < 2; t += 0.1) assert.equal(v.tick(0.1, { sprinting: true }), 'held')
  assert.equal(v.shield, 30, 'sprinting held it')
  for (let t = 0; t < 0.3; t += 0.1) v.tick(0.1)
  assert.ok(v.shield > 30, 'charging once the sprint stops')
})

test('health never regenerates', () => {
  const v = new Vitals()
  v.hurt(90)
  const hp = v.health
  for (let t = 0; t < 30; t += 0.1) v.tick(0.1)
  assert.equal(v.shield, TUNING.vitals.shield)
  assert.equal(v.health, hp)
})

test('a precision headshot kills an unshielded player, and only then', () => {
  const v = new Vitals()
  v.hurt(18, { head: true, rule: 'kill' })
  assert.equal(v.alive, true, 'shielded: a headshot is just damage')
  v.hurt(60)
  assert.equal(v.shield, 0)
  const r = v.hurt(15, { head: true, rule: 'kill' })
  assert.equal(r.killed, true)
})

test('a Longshot headshot kills through full shields', () => {
  const v = new Vitals()
  assert.equal(v.hurt(100, { head: true, rule: 'always' }).killed, true)
})

/** Time for a perfect-aim player to kill a fresh target: body shots until the shield is gone, then heads. */
function timeToKill(code, dt = 1 / 480) {
  const a = new Arsenal(code, 'sidearm')
  const v = new Vitals()
  const d = WEAPONS[code]
  for (let t = 0; t < 10; t += dt) {
    const shots = a.tick(dt, { trigger: true, triggerPressed: true })
    for (let i = 0; i < shots; i++) {
      const head = v.shield <= 0 && d.head
      v.hurt(d.dmg * (d.pellets ?? 1), { head, rule: d.head, shieldMult: d.shieldMult })
      if (!v.alive) return t
    }
  }
  return Infinity
}

test('times to kill match the design: SMG ~1.2 s, Sidearm ~0.96 s, Carbine ~0.90 s (it beats the Sidearm)', () => {
  const smg = timeToKill('smg')
  const sidearm = timeToKill('sidearm')
  const carbine = timeToKill('carbine')
  // SMG: 1.45 s until pass 9, when it began stripping shields at 1.5x (owner's call, 2026-11-20)
  assert.ok(Math.abs(smg - 1.2) < 0.08, `SMG ${smg.toFixed(3)} s`)
  assert.ok(Math.abs(sidearm - 0.96) < 0.06, `Sidearm ${sidearm.toFixed(3)} s`)
  assert.ok(Math.abs(carbine - 0.9) < 0.06, `Carbine ${carbine.toFixed(3)} s`)
  assert.ok(carbine < sidearm, 'the Carbine pickup kills faster than the Sidearm')
  assert.ok(timeToKill('scattergun') < 0.01, 'Scattergun: one close shot')
})

test('the Ranger kills in four, the last to the head (~0.99 s), or five to the body; the Carbine beats it', () => {
  const ranger = timeToKill('ranger')
  assert.ok(Math.abs(ranger - 0.99) < 0.03, `Ranger ${ranger.toFixed(3)} s`)
  assert.ok(ranger > timeToKill('carbine'))
  const v = new Vitals()
  for (let i = 1; i <= 5; i++) {
    v.hurt(WEAPONS.ranger.dmg, { head: false, rule: WEAPONS.ranger.head })
    assert.equal(v.alive, i < 5, `body shot ${i}`)
  }
  assert.ok(WEAPONS.ranger.mag >= 10, 'two kills to the body in a magazine')
})

test('the Anvil takes 13 hits and about 1.2 s, and a hit to the head is worth no more', () => {
  const anvil = timeToKill('anvil')
  assert.ok(Math.abs(anvil - 1.2) < 0.04, `Anvil ${anvil.toFixed(3)} s`)
  const v = new Vitals()
  v.hurt(TUNING.vitals.shield)
  v.hurt(WEAPONS.anvil.dmg, { head: true, rule: WEAPONS.anvil.head })
  assert.equal(v.health, TUNING.vitals.health - WEAPONS.anvil.dmg)
})

test('magazines empty, reloads refill from the reserve, and swapping changes weapon', () => {
  const a = new Arsenal('sidearm', 'smg')
  for (let i = 0; i < 200; i++) a.tick(0.05, { triggerPressed: true })
  const w = a.slots[0]
  assert.ok(w.mag < WEAPONS.sidearm.mag || w.reserve < WEAPONS.sidearm.reserve)
  a.tick(0.01, { swap: true })
  assert.equal(a.active, 1)
  assert.equal(a.slots[a.active].code, 'smg')
})

test('a shot hits the head first and a wall stops a shot', () => {
  const map = loadMap('bastion')
  const target = { id: 'b', x: -14, y: 0, z: 0 }
  const eye = [-20, TUNING.body.eye, 0]
  const hit = traceShot(eye, aimDir(Math.PI / 2, 0), 100, [target], map)
  assert.equal(hit.id, 'b')
  assert.equal(hit.head, true)
  const body = traceShot([-20, 1.1, 0], aimDir(Math.PI / 2, 0), 100, [target], map)
  assert.equal(body.head, false)
  // The Core platform (1.5 m) stands between these two.
  const blocked = traceShot([-6, 0.9, 0], aimDir(Math.PI / 2, 0), 100, [{ id: 'c', x: 6, y: 0, z: 0 }], map)
  assert.equal(blocked.id, null)
})

test('the Longshot unscoped shoots exactly where the reticle is, with no magnetism', () => {
  const d = WEAPONS.longshot
  assert.equal(d.hipSpread ?? d.spread, 0)
  assert.equal(magnetAngle('longshot', false), 0)
  assert.ok(magnetAngle('longshot', true) > 0, 'scoped keeps its magnetism')
})

test('the Scattergun one-shots only up close: never from 6 m, and only chips past 9 m', () => {
  const d = WEAPONS.scattergun
  const blast = (m) => d.pellets * d.dmg * falloffAt('scattergun', m)
  const full = TUNING.vitals.shield + TUNING.vitals.health
  assert.ok(blast(4) >= full, `4 m: ${blast(4).toFixed(0)}`)
  assert.ok(blast(6) < full, `6 m, every pellet: ${blast(6).toFixed(0)}`)
  assert.ok(blast(10) < 25, `10 m: ${blast(10).toFixed(0)}`)
  assert.ok(d.range <= 20)
})

test('the Scattergun kills from full with 8 of its 10 pellets up close, and fires every 0.7 s', () => {
  const d = WEAPONS.scattergun
  assert.ok(8 * d.dmg >= TUNING.vitals.shield + TUNING.vitals.health)
  assert.ok(7 * d.dmg < TUNING.vitals.shield + TUNING.vitals.health, 'not with fewer')
  assert.equal(d.fireGap, 0.7)
})

test('a frag breaks a full shield out to 3 m, kills up close, and barely scratches at the edge', () => {
  const g = new Grenade(0, 0.1, 0)
  const at = (d) => g.damageAt([d, 0.25, 0], null)
  assert.ok(at(3) >= TUNING.vitals.shield, `3 m: ${at(3).toFixed(0)}`)
  assert.ok(at(0.8) >= TUNING.vitals.shield + TUNING.vitals.health, `0.8 m: ${at(0.8).toFixed(0)}`)
  assert.ok(at(4.6) < 20, `4.6 m: ${at(4.6).toFixed(0)}`)
})

test('a frag on the floor beside a soldier kills from full, standing or crouched (it hits the body, not one point)', () => {
  const g = new Grenade(0, 0.1, 0)
  const full = TUNING.vitals.shield + TUNING.vitals.health
  for (const crouch of [false, true]) {
    assert.ok(g.damageTo({ x: 0.9, y: 0, z: 0, crouch }, null) >= full, `0.9 m, crouch ${crouch}`)
    assert.ok(g.damageTo({ x: 3, y: 0, z: 0, crouch }, null) >= TUNING.vitals.shield, `3 m breaks the shield, crouch ${crouch}`)
  }
  assert.ok(g.damageTo({ x: 1.6, y: 0, z: 0 }, null) < full, 'not a kill from 1.6 m')
})

test('grenade damage falls off with distance and walls block it', () => {
  const map = loadMap('bastion')
  const g = new Grenade(-14, 0.1, -6)
  const near = g.damageAt([-13, 1, -6], map)
  const far = g.damageAt([-10.5, 1, -6], map)
  assert.ok(near > far && far > 0, `near ${near.toFixed(1)} far ${far.toFixed(1)}`)
  assert.equal(g.damageAt([-14, 1, 2], map), 0, 'out of range')
  // Behind the 2.4 m head-high cover block at x -8.75..-7.25, z -7.75..-6.25
  assert.equal(new Grenade(-9.3, 0.1, -7).damageAt([-6.6, 1, -7], map), 0, 'blocked by cover')
})

test('a thrown grenade arcs, lands and explodes on its fuse', () => {
  const map = loadMap('bastion')
  const g = Grenade.thrown([-16, TUNING.body.eye, -6], aimDir(Math.PI / 2, 0.2), 'a', 'red')
  let t = 0
  while (!g.step(1 / 60, map)) t += 1 / 60
  assert.ok(Math.abs(t - TUNING.grenade.fuse) < 0.05)
  assert.ok(g.y >= -0.01 && g.y < 1, `came to rest near the floor (y=${g.y.toFixed(2)})`)
  assert.ok(g.x > -14, 'travelled forward')
})

test('a level frag skips down a lane and a lob reaches about 30 m', () => {
  const flat = { collides: (x, y) => y < 0 }
  const restsAt = (pitch) => {
    const g = Grenade.thrown([0, TUNING.body.eye, 0], aimDir(0, pitch), 'a', 'red')
    while (!g.step(1 / 60, flat));
    return Math.hypot(g.x, g.z)
  }
  const level = restsAt(0)
  assert.ok(level > 23 && level < 26, `level: ${level.toFixed(1)} m`)
  const best = Math.max(...[0.2, 0.4, 0.6, 0.8].map(restsAt))
  assert.ok(best > 28 && best < 32, `farthest lob: ${best.toFixed(1)} m`)
})

test('bullet magnetism bends a near miss onto the target, within the gun’s angle and range only', () => {
  const eye = [0, 1.62, 0]
  const target = [{ id: 't', x: 0, y: 0, z: 20 }]
  const turn = (deg) => {
    const a = (deg * Math.PI) / 180
    return [Math.sin(a), 0, Math.cos(a)]
  }
  // level at eye height, 1.1° to the side: misses the body's top at 20 m by about 0.27° (inside the
  // Carbine's 0.3°, outside the zoomed Longshot's 0.2°)
  const near = turn(1.1)
  assert.equal(traceShot(eye, near, 120, target, null).id, null, 'the raw shot misses')
  const bent = magnetize(eye, near, 60, target, null, magnetAngle('carbine'))
  assert.equal(traceShot(eye, bent, 120, target, null).id, 't', 'the Carbine bends it on')
  // the same miss with the Scattergun (no magnetism), zoomed Longshot (0.2°), or out of range
  assert.equal(traceShot(eye, magnetize(eye, near, 14, target, null, magnetAngle('scattergun')), 120, target, null).id, null)
  assert.equal(traceShot(eye, magnetize(eye, near, 90, target, null, magnetAngle('longshot', true)), 120, target, null).id, null)
  assert.equal(traceShot(eye, magnetize(eye, near, 15, target, null, magnetAngle('carbine')), 120, target, null).id, null, 'beyond range')
  // a wide miss is left alone
  const wide = turn(4)
  assert.deepEqual(magnetize(eye, wide, 60, target, null, magnetAngle('smg')), wide)
  // a shot that already hits is not changed
  const straight = [0, 0, 1]
  assert.deepEqual(magnetize(eye, straight, 60, target, null, magnetAngle('smg')), straight)
})

test('bullet magnetism never bends a shot onto someone behind a wall', () => {
  const map = loadMap('bastion')
  // stand either side of the tunnel wall (x -12..-7, z -10.5..-10): eye north of it, target south
  const eye = [-9.5, 1.62, -6]
  const target = [{ id: 't', x: -9.5, y: 0, z: -13 }]
  const a = (1.6 * Math.PI) / 180
  const dir = [Math.sin(a) * 0.999, -0.0, -Math.cos(a)]
  const out = magnetize(eye, dir, 60, target, map, magnetAngle('smg'))
  assert.equal(traceShot(eye, out, 120, target, map).id, null)
})

test('the Carbine kills in four bursts: three break a full shield, the fourth to the head kills', () => {
  const d = WEAPONS.carbine
  const v = new Vitals()
  for (let b = 0; b < 3; b++) for (let i = 0; i < d.burst; i++) v.hurt(d.dmg, { rule: d.head })
  assert.equal(v.shield, 0, 'three bursts strip a full shield')
  assert.ok(v.alive)
  v.hurt(d.dmg, { head: true, rule: d.head })
  assert.equal(v.alive, false, 'the first round of the fourth burst, to the head, kills')
})

test('every copy tells the recharge apart the same way: sprinting pauses the countdown, it does not just hide it', () => {
  // 3 s after a hit, then 3 s of sprinting, then 1.5 s standing: 4.5 s counted, so it's charging.
  let since = 0
  const run = (secs, sprinting) => {
    for (let t = 0; t < secs; t += 0.1) since = advanceRegenClock(since, 0.1, 30, sprinting)
  }
  run(3, false)
  run(3, true)
  assert.equal(regenPhase(30, since, true), 'held')
  assert.equal(regenPhase(30, since, false), 'waiting', 'sprinting did not count toward the delay')
  run(1.5, false)
  assert.equal(regenPhase(30, since, false), 'charging')
  assert.equal(regenPhase(TUNING.vitals.shield, 0, false), 'full')
})

test('the SMG strips shields fast: a full shield in 10 hits (0.6 s), then health at its normal rate', () => {
  const d = WEAPONS.smg
  const v = new Vitals()
  let hits = 0
  while (v.shield > 0) {
    v.hurt(d.dmg, { shieldMult: d.shieldMult })
    hits++
  }
  assert.equal(hits, 10)
  assert.ok(Math.abs(v.health - (TUNING.vitals.health - (d.dmg - 2.5 / d.shieldMult))) < 1e-9, 'the overflow hits health at 1x')
  const h = v.health
  v.hurt(d.dmg, { shieldMult: d.shieldMult })
  assert.equal(h - v.health, d.dmg, 'health takes plain damage')
})

test('a Longshot body shot leaves a target hurt but alive with room to fight; two body shots or one headshot kill', () => {
  const d = WEAPONS.longshot
  const v = new Vitals()
  v.hurt(d.dmg, { rule: d.head })
  assert.ok(v.alive && v.total >= 35, `${v.total} left after a body shot`)
  v.hurt(d.dmg, { rule: d.head })
  assert.equal(v.alive, false, 'two body shots')
  const w = new Vitals()
  w.hurt(d.dmg, { head: true, rule: d.head })
  assert.equal(w.alive, false, 'one headshot')
})

test('a semi-auto press made just before the gun is ready fires the moment it is', () => {
  const w = new Weapon('sidearm')
  const dt = 1 / 120
  assert.equal(w.tick(dt, { triggerPressed: true }), 1)
  let t = dt
  while (WEAPONS.sidearm.fireGap - t > TUNING.weapons.pressBuffer / 2) t += dt, w.tick(dt, {})
  assert.equal(w.tick(dt, { triggerPressed: true }), 0, 'still cycling: nothing yet')
  let fired = 0
  for (let i = 0; i < 60 && !fired; i++) fired = w.tick(dt, {})
  assert.equal(fired, 1, 'the early press fires without a second press')
})

test('a press made long before the gun is ready is not kept', () => {
  const w = new Weapon('sidearm')
  const dt = 1 / 120
  w.tick(dt, { triggerPressed: true })
  assert.ok(WEAPONS.sidearm.fireGap - dt > TUNING.weapons.pressBuffer, 'the press below comes too early to keep')
  assert.equal(w.tick(dt, { triggerPressed: true }), 0)
  let fired = 0
  for (let i = 0; i < 60; i++) fired += w.tick(dt, {})
  assert.equal(fired, 0)
})

test('the Sidearm still kills with ten body shots', () => {
  const v = new Vitals()
  let shots = 0
  while (v.alive) v.hurt(WEAPONS.sidearm.dmg), shots++
  assert.equal(shots, 10)
})

test('SMG starts immediately after idle and keeps evenly spaced rounds', () => {
  for (const fps of [30, 60, 120]) {
    const gun = new Weapon('smg')
    for (let i = 0; i < fps; i++) gun.tick(1 / fps, {})
    const shots = []
    for (let i = 0; i < fps; i++) {
      if (gun.tick(1 / fps, { trigger: true })) shots.push(i)
    }
    assert.deepEqual(shots, Array.from({ length: 15 }, (_, i) => i * fps / 15))
  }
})

test('a level frag banks off cover and skips off the floor before the fuse ends', () => {
  for (const fps of [30, 60, 120]) {
    const g = Grenade.thrown([0, TUNING.body.eye, 0], [0, 0, 1])
    const map = { collides: (x, y, z, r) => y < 0 || z + r >= 8 }
    let floor = false, wall = false
    while (!g.step(1 / fps, map)) {
      assert.ok(g.z < 8 && g.y >= 0)
      if (g.bounced && g.vz < 0 && !wall) wall = true
      else if (g.bounced && g.vy > 0) floor = true
    }
    assert.ok(wall && floor && g.z < 2)
  }
})

test('repeated network snapshots preserve a single wall bank cue', async () => {
  const { OtherSoldiers } = await import('../src/match/others.js')
  const g = { x: 0, y: 1, z: 0 }
  const sounds = [], impacts = []
  const others = new OtherSoldiers({
    match: { view: { g: { frag: g } } },
    sound: { play: name => sounds.push(name) },
    world: { impact: pos => impacts.push(pos) }
  })
  for (const x of [1, 1.5, 1.5, 1.5, 1.32, 1.1]) {
    g.x = x
    others.update(1 / 60)
  }
  assert.deepEqual(sounds, ['bounce'])
  assert.deepEqual(impacts, [[1.5, 1, 0]])
})
