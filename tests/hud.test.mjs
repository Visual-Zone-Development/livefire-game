import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spectatingTitle } from '../src/hud/splash.js'

test('while you are down, the banner says who you are watching, who got you, or that your team is out', () => {
  assert.equal(spectatingTitle({ watching: 'Vega', matesAlive: true }), 'SPECTATING · Vega')
  assert.equal(spectatingTitle({ watching: null, matesAlive: true, killer: 'Rook' }), 'KILLED BY Rook', 'the death cam, teammates still up')
  assert.equal(spectatingTitle({ watching: null, matesAlive: true }), "YOU'RE DOWN")
  assert.equal(spectatingTitle({ watching: null, matesAlive: false, killer: 'Rook' }), 'YOUR TEAM IS DOWN')
})

test('hit markers: every kind has a thin X, they spring in and settle, and a blast grows only a little', async () => {
  const { MARKER, markerScale } = await import('../src/hud/reticles.js')
  const { MARKER_RANK } = await import('../src/match/feedback.js')
  for (const kind of Object.keys(MARKER_RANK)) {
    assert.ok(MARKER[kind]?.ends, `${kind} has ticks`)
    assert.ok(MARKER[kind].line <= 3, `${kind} is thin`)
    assert.ok(MARKER.life[kind] > 0, `${kind} has a life`)
  }
  assert.ok(markerScale(0) > 1, 'starts big')
  assert.equal(markerScale(1), 1, 'settles')
  assert.ok(MARKER.blast.max <= 1.5, 'a ten-pellet blast stays near the reticle')
})

test('breaking a shield throws a ring of shards out from the marker, so it cannot be read as one more hit', async () => {
  const { MARKER, popShards } = await import('../src/hud/reticles.js')
  assert.ok(MARKER.life.pop > MARKER.life.shield * 2, 'it stays up longer than a plain hit')
  const start = popShards(0), mid = popShards(MARKER.life.pop / 2), end = popShards(MARKER.life.pop)
  assert.ok(start.inner > MARKER.pop.ends[1], 'the shards start outside the X')
  assert.ok(mid.inner > start.inner && end.inner > mid.inner, 'and fly outward')
  assert.ok(mid.inner - start.inner > end.inner - mid.inner, 'fast at first, slowing')
  assert.equal(start.alpha, 1)
  assert.equal(end.alpha, 0, 'gone by the end')
})

test('the reticle is red over an enemy, green over a teammate, and opens and fades while you sprint', async () => {
  const { reticleColour, reticleState, STATES } = await import('../src/hud/reticles.js')
  const { HUD } = await import('../src/hud/canvas.js')
  assert.equal(reticleColour({}), HUD.reticle)
  assert.equal(reticleColour({ onEnemy: true }), HUD.danger)
  assert.equal(reticleColour({ onMate: true }), HUD.friend)
  assert.equal(reticleColour({ onEnemy: true, onMate: true }), HUD.danger, 'an enemy wins')
  assert.notEqual(HUD.friend, HUD.gold, 'gold only ever means a pickup')
  const walk = reticleState({ bloom: 0.2 }), run = reticleState({ bloom: 0.2, sprint: 1 })
  assert.deepEqual(walk, { bloom: 0.2, alpha: 1 })
  assert.ok(run.bloom > walk.bloom && run.alpha === STATES.sprint.alpha)
})

test('a live grenade blinks faster as its fuse burns, holds lit at the end, and only tumbles while it moves', async () => {
  const { fuseBlink, tumbleRate, NADE_LOOK } = await import('../src/render/grenade-look.js')
  const flips = (left) => {
    let n = 0
    for (let i = 1; i < 200; i++) if (fuseBlink(left, i / 200).on !== fuseBlink(left, (i - 1) / 200).on) n++
    return n
  }
  assert.ok(flips(0.4) > flips(0.95), 'faster later')
  for (let i = 0; i < 20; i++) assert.equal(fuseBlink(NADE_LOOK.last / 2, i / 20).on, true, 'the last moment stays lit')
  assert.ok(fuseBlink(0.01, 0).size > fuseBlink(NADE_LOOK.last, 0).size, 'and the halo swells')
  assert.ok(fuseBlink(0.01, 0).halo > fuseBlink(0.9, 0).halo)
  assert.equal(tumbleRate(0), 0, 'at rest it lies still')
  assert.ok(tumbleRate(12) > tumbleRate(3))
})

test("a flying grenade leaves a joined-up streak at any frame rate, and none once it lies still", async () => {
  const { trailDots, NADE_LOOK } = await import('../src/render/grenade-look.js')
  const step = (metres) => [[0, 1, 0], [metres, 1, 0]]
  // 15 m/s: one dot every trailStep metres, at 60 frames a second or 15
  assert.equal(trailDots(...step(15 / 60), 1 / 60), Math.round(15 / 60 / NADE_LOOK.trailStep))
  assert.equal(trailDots(...step(15 / 15), 1 / 15), Math.round(1 / NADE_LOOK.trailStep))
  assert.equal(trailDots(...step(0.001), 1 / 60), 0, 'lying still')
  assert.equal(trailDots(...step(30), 1 / 60), 0, 'a jump, not a flight')
  assert.equal(trailDots(...step(3), 0.2), NADE_LOOK.trailMost, 'capped')
})

test("a grenade's halo stays off right by your eye as you throw it, and is whole a few metres out", async () => {
  const { nearFade, NADE_LOOK } = await import('../src/render/grenade-look.js')
  const { TUNING } = await import('../src/core/tuning.js')
  assert.equal(nearFade(TUNING.grenade.throwFrom), 0, 'where it leaves your hand')
  assert.equal(nearFade(NADE_LOOK.near[1] + 1), 1)
  assert.ok(nearFade(2) > 0 && nearFade(2) < 1)
})

test('every gun has a reticle shape of its own', async () => {
  const { SHAPES } = await import('../src/hud/reticles.js')
  const { WEAPONS } = await import('../src/core/tuning.js')
  for (const code of Object.keys(WEAPONS)) assert.ok(SHAPES[code]?.open > 0, `${code} has a shape that opens with spread`)
})

test('the score puts Red left of the clock and Blue right, helmets counted outward, at every team size', async () => {
  const { scoreLayout, SCORE } = await import('../src/hud/scoreboard.js')
  const { CX, W } = await import('../src/hud/canvas.js')
  for (const size of [1, 2, 3, 4]) {
    const [red, blue] = scoreLayout(size)
    assert.equal(red.team, 'red')
    assert.ok(red.sx + SCORE.sq < CX && blue.sx > CX, 'a square each side of the clock')
    assert.equal(CX - (red.sx + SCORE.sq), blue.sx - CX, 'the same distance from it')
    assert.equal(red.helmets.length, size)
    assert.ok(red.helmets.every((x) => x + SCORE.helmW <= red.sx) && blue.helmets.every((x) => x >= blue.sx + SCORE.sq), 'helmets outside the squares')
    assert.ok(red.helmets[size - 1] <= red.helmets[0] && blue.helmets[size - 1] >= blue.helmets[0], 'counted outward')
    assert.ok(red.helmets[size - 1] > 48 && blue.helmets[size - 1] + SCORE.helm < W - 48, 'inside the safe margin')
  }
})

test('the compass centres what is ahead, drops what is behind, and rests a teammate behind you at the nearer end', async () => {
  const { compassPoint, COMPASS } = await import('../src/hud/compass.js')
  const { CX } = await import('../src/hud/canvas.js')
  const ahead = compassPoint(1.2, 1.2)
  assert.equal(ahead.x, CX)
  assert.equal(ahead.y, COMPASS.cy - COMPASS.r, 'at the top of the arc')
  assert.ok(compassPoint(1.2 + 0.5, 1.2).x > CX, 'clockwise of your heading is to the right')
  assert.ok(compassPoint(0.1, Math.PI * 2 - 0.1).x > CX, 'across north')
  assert.equal(compassPoint(Math.PI, 0), null, 'behind you: not on the strip')
  const end = COMPASS.r * Math.sin(COMPASS.arc)
  assert.ok(Math.abs(compassPoint(-2.5, 0, true).x - (CX - end)) < 1e-9, 'clamped to the left end')
  assert.ok(Math.abs(compassPoint(2.5, 0, true).x - (CX + end)) < 1e-9)
  assert.ok(compassPoint(2.5, 0, true).y > ahead.y, 'the ends hang lower than the middle')
})

test('the shield arch fills from the left a segment at a time and stays inside the screen', async () => {
  const { ARC, arcSegments, segmentFill } = await import('../src/hud/vitals.js')
  const { H } = await import('../src/hud/canvas.js')
  const segs = arcSegments(ARC.half, ARC.n, ARC.gap)
  assert.equal(segs.length, ARC.n)
  assert.ok(segs[0][0] > -ARC.half && segs.at(-1)[1] < ARC.half, 'inside the arch, end to end')
  assert.ok(Math.abs(segs[0][0] + segs.at(-1)[1]) < 1e-9, 'the same on both sides')
  const step = (ARC.half * 2) / ARC.n
  for (let i = 1; i < segs.length; i++) assert.ok(Math.abs(segs[i][0] - segs[i - 1][1] - step * ARC.gap) < 1e-9, 'a gap between each')
  assert.deepEqual(segmentFill(0.5, 4), [1, 1, 0, 0])
  assert.deepEqual(segmentFill(0, 3), [0, 0, 0])
  assert.deepEqual(segmentFill(1, 3), [1, 1, 1])
  assert.ok(Math.abs(segmentFill(0.375, 4)[1] - 0.5) < 1e-9, 'the last one part lit')
  // the ends of the arch are its lowest points
  assert.ok(ARC.cy - ARC.r * Math.cos(ARC.half) < H - 48, 'above the safe margin')
})

test('your shield breaking throws shards up from the arch, the same way every time', async () => {
  const { ARC, BREAK, breakShards } = await import('../src/hud/vitals.js')
  const start = breakShards(0), mid = breakShards(0.5), end = breakShards(1)
  assert.equal(start.length, BREAK.n)
  assert.deepEqual(breakShards(0.5), mid, 'seeded: no flicker between frames')
  const archTop = ARC.cy - ARC.r - ARC.thick
  for (const s of start) assert.ok(s.y >= archTop - 1 && s.alpha > 0, 'they start on the arch, visible')
  assert.ok(mid.every((s, i) => s.y < start[i].y), 'every shard has risen by half way')
  assert.ok(end.every((s) => s.alpha === 0), 'all gone at the end')
  assert.ok(end.every((s) => s.y > 48), 'none leaves the top of the screen')
})

test('a live grenade warns only inside its blast radius, nearest first, with its bearing from your view', async () => {
  const { WARN, nadeWarnings } = await import('../src/hud/nade-warn.js')
  const me = { x: 0, y: 0, z: 0 }
  const near = (a, b) => Math.abs(a - b) < 1e-9
  assert.deepEqual(nadeWarnings(me, 0, { a: { x: 0, y: 0, z: 9 } }, 5), [], 'out of reach: no warning')
  const [ahead] = nadeWarnings(me, 0, { a: { x: 0, y: 0.9, z: 3 } }, 5)
  assert.ok(near(ahead.angle, 0) && near(ahead.dist, 3), 'straight ahead, 3 m')
  const [right] = nadeWarnings(me, 0, { a: { x: 2, y: 0.9, z: 0 } }, 5)
  assert.ok(near(right.angle, Math.PI / 2), 'to your right')
  const [turned] = nadeWarnings(me, Math.PI / 2, { a: { x: 2, y: 0.9, z: 0 } }, 5)
  assert.ok(near(turned.angle, 0), 'the bearing follows your view')
  const many = nadeWarnings(me, 0, { a: { x: 0, y: 0.9, z: 4 }, b: { x: 0, y: 0.9, z: 1 }, c: { x: 0, y: 0.9, z: 2 } }, 5)
  assert.deepEqual(many.map((w) => Math.round(w.dist)), [1, 2].slice(0, WARN.most), 'nearest first, capped')
  assert.deepEqual(nadeWarnings(me, 0, undefined, 5), [])
})

test('the HUD follows the window: its space grows from 1280 × 800, and the arch stays above the bottom edge', async () => {
  const canvas = await import('../src/hud/canvas.js')
  const { ARC } = await import('../src/hud/vitals.js')
  const { RESULTS } = await import('../src/screens/results.js')
  const archBottom = () => ARC.cy - ARC.r * Math.cos(ARC.half)
  const gap = canvas.H - archBottom()
  try {
    canvas.setSpace(1422, 800) // a 16:9 window
    assert.deepEqual([canvas.W, canvas.H, canvas.CX, canvas.CY], [1422, 800, 711, 400])
    assert.equal(RESULTS.right, 1422 - 96, "the results' right column follows the right edge")
    canvas.setSpace(1280, 960) // a 4:3 window
    assert.equal(canvas.H - archBottom(), gap, 'the arch keeps its distance from the bottom edge')
    canvas.setSpace(900, 500)
    assert.deepEqual([canvas.W, canvas.H], [1280, 800], 'never smaller than the design size')
  } finally {
    canvas.setSpace(1280, 800)
  }
})

test('every gun has a silhouette for the kill feed and the ammo panel, the Hammer included', async () => {
  const fs = await import('node:fs')
  const { ICON_CODES } = await import('../src/hud/icons.js')
  const { WEAPONS } = await import('../src/core/tuning.js')
  for (const code of Object.keys(WEAPONS)) {
    assert.ok(ICON_CODES.includes(code), `${code} is in ICON_CODES`)
    assert.ok(fs.existsSync(new URL(`../assets/hud/icon_${code}.png`, import.meta.url)), `assets/hud/icon_${code}.png exists`)
  }
})

test('the shield-down look shows from the break until the recharge starts, only in a live round', async () => {
  const { shieldDown, beat } = await import('../src/hud/shield-down.js')
  const me = (sh) => ({ sh, hp: 100, al: true })
  assert.equal(shieldDown({ live: true, me: me(0), regen: 'waiting' }), true, 'gone and waiting: cracked visor')
  assert.equal(shieldDown({ live: true, me: me(0), regen: 'held' }), true, 'gone, recharge held by sprinting')
  assert.equal(shieldDown({ live: true, me: me(0), regen: 'charging' }), false, 'clears the moment the recharge starts')
  assert.equal(shieldDown({ live: true, me: me(12), regen: 'waiting' }), false, 'low is not down')
  assert.equal(shieldDown({ live: false, me: me(0), regen: 'waiting' }), false, 'not between rounds')
  assert.ok(beat(0) > 0.99 && beat(0.49) < 0.01 && beat(0.5) > 0.99, 'the edge pulses with each heartbeat of the alarm')
})

test('incoming damage and visor sway keep the sight and kill ring centered', async () => {
  const { drawHud } = await import('../src/hud/hud.js')
  const { CX, CY } = await import('../src/hud/canvas.js')
  const stack = [], offsets = []
  let x = 0, y = 0
  const ctx = new Proxy({
    save() { stack.push([x, y]) },
    restore() { [x, y] = stack.pop() },
    translate(dx, dy) { x += dx; y += dy },
    arc(a, b, r) { if (a === CX && b === CY) offsets.push([x, y, r]) },
    measureText() { return { width: 80 } },
    createLinearGradient() { return { addColorStop() {} } }
  }, { get: (target, key) => target[key] ?? (() => {}) })
  drawHud(ctx, {
    roster: true, me: { al: true, sh: 50, hp: 30 }, sway: [8, -5], hitFlash: 0.08,
    code: 'longshot', hit: { kind: 'kill', t: 0.2, age: 0.2 }
  })
  assert.ok(offsets.some(([, , r]) => r === 24))
  assert.ok(offsets.every(([x, y]) => x === 0 && y === 0))
  assert.equal(stack.length, 0)
})

test('damage stays on its original bearing through a turn and clears the grenade warning', async () => {
  const { drawDamage } = await import('../src/hud/visor.js')
  const { WARN } = await import('../src/hud/nade-warn.js')
  const damage = [{ angle: Math.PI / 2, kind: 'health', t: 1 }]
  const directions = []
  const ctx = {
    save() {}, restore() {}, beginPath() {}, stroke() {},
    arc(x, y, radius, from, to) {
      assert.ok(radius + this.lineWidth / 2 < WARN.ring - 10)
      directions.push((from + to) / 2)
    }
  }
  for (const yaw of [0, Math.PI / 2, Math.PI]) drawDamage(ctx, { damage, yaw })
  assert.equal(directions.length, 9)
  for (const [i, a] of directions.entries()) assert.ok(Math.abs(a + Math.floor(i / 3) * Math.PI / 2) < 1e-6)
})

test('crossfire leaves a visible gap between close bearings without narrowing repeat hits', async () => {
  const { drawDamage } = await import('../src/hud/visor.js')
  const spans = []
  const ctx = {
    save() {}, restore() {}, beginPath() {}, stroke() {},
    arc(x, y, radius, from, to) { spans.push([from, to]) }
  }
  const draw = (...angles) => {
    spans.length = 0
    drawDamage(ctx, { damage: angles.map(angle => ({ angle, t: 1, kind: 'shield' })) })
    return spans[0][1] - spans[0][0]
  }
  const solo = draw(0)
  assert.equal(draw(0, 0, Math.PI * 2), solo)
  assert.ok(draw(0, 0.42) < solo)
  assert.ok(spans[0][1] < spans[2][0])
})

test('multikill labels leave room for grenade distances at every text size', async () => {
  const { drawFeed } = await import('../src/hud/feed.js')
  const { CX } = await import('../src/hud/canvas.js')
  const { WARN } = await import('../src/hud/nade-warn.js')
  const distance = WARN.ring + WARN.out + WARN.chip + WARN.label
  const labels = []
  const ctx = {
    save() {}, restore() {}, fill() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {},
    measureText() { return { width: 340 } },
    fillText(title, right, y, width) { labels.push({ title, right, width }) }
  }
  for (const ts of [1, 1.25, 1.5]) {
    drawFeed(ctx, { live: true, ts, elimination: { chain: 3, t: 1.35 } })
    const { title, right, width } = labels.at(-1)
    assert.equal(title, 'TRIPLE KILL')
    assert.ok(right - width > 32)
    assert.ok(right < CX - distance - 40 * ts)
  }
})
