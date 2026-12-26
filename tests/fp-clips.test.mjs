import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reloadPose, reloadBeats, rocketsShown, beltShown, sampleTrack, firePose, FP_CLIPS } from '../src/render/fp-clips.js'
import { reloadPose as sharedReload, RELOAD_BEATS, beatsBetween } from '../src/render/fpanim.js'
import { GRIPS, WEAPONS } from '../src/core/tuning.js'
import { INSTRUMENTS, actionTravel } from '../src/render/weapon-detail.js'
import { readFileSync } from 'node:fs'

const len = (v) => Math.hypot(...v)
const moved = (p) => Math.abs(p.yaw) + Math.abs(p.pitch) + Math.abs(p.roll) + Math.abs(p.drop) + Math.abs(p.side) + Math.abs(p.push) + p.toMag + len(p.handOff) + len(p.handTurn)

test('a track eases between keys and holds at its ends', () => {
  const k = [[0.2, 0], [0.6, 1]]
  assert.equal(sampleTrack(k, 0), 0)
  assert.ok(Math.abs(sampleTrack(k, 0.4) - 0.5) < 1e-9)
  assert.equal(sampleTrack(k, 1), 1)
  assert.deepEqual(sampleTrack([[0, [0, 0]], [1, [2, 4]]], 0.5), [1, 2])
})

test('a gun without a clip of its own plays the shared reload', () => {
  for (const r of [0.1, 0.3, 0.5, 0.7, 0.9]) {
    const p = reloadPose(r, 'fallback'), s = sharedReload(r)
    for (const k of Object.keys(s)) assert.deepEqual(p[k], s[k], k)
    assert.equal(p.yaw, 0)
    assert.deepEqual(p.parts, {})
  }
  assert.deepEqual(reloadBeats('fallback'), RELOAD_BEATS)
})

test("the Hammer's reload starts and ends at rest", () => {
  for (const r of [-1, 0, 1]) {
    const p = reloadPose(r, 'hammer')
    assert.ok(moved(p) < 1e-9, `r ${r}`)
    for (const part of Object.values(p.parts)) {
      assert.ok(len(part.pos) + len(part.rot) < 1e-9)
      assert.notEqual(part.show, false, 'nothing is left hidden')
    }
  }
})

test('the launcher tips its muzzle up and turns its rear in for the clip change, staying right of centre', () => {
  const p = reloadPose(0.4, 'hammer')
  assert.ok(p.pitch < -0.3 && p.yaw > 0.4)
  assert.ok(p.side >= 0, 'not pulled across the middle of the view')
})

test('the clip is held up a moment in view before it drops away', () => {
  const held = reloadPose(0.45, 'hammer').parts.clip
  assert.ok(held.pos[2] < -0.1, 'clear of the tubes')
  assert.ok(Math.hypot(...held.rot) > 0.5, 'turned to show its side')
})

test('the launcher kicks forward as the clip goes home, then settles', () => {
  const at = Object.fromEntries(reloadBeats('hammer'))
  const before = reloadPose(at.magIn - 0.01, 'hammer'), kick = reloadPose(at.magIn + 0.015, 'hammer'), after = reloadPose(at.magIn + 0.07, 'hammer')
  assert.ok(kick.push - before.push > 0.02, 'shoved forward')
  assert.ok(Math.abs(kick.pitch - before.pitch) > 0.07, 'about 4 to 6 degrees')
  assert.ok(Math.abs(after.push - 0.15) < 0.01, 'and settled')
})

test('the clip moves only while the left hand is on it, and the hand goes where it goes', () => {
  for (let r = 0; r <= 1; r += 0.005) {
    const p = reloadPose(r, 'hammer')
    const c = p.parts.clip.pos
    if (len(c) > 1e-4) assert.ok(p.toMag > 0.999, `the clip moves at ${r.toFixed(3)} with the hand ${p.toMag.toFixed(3)} on it`)
    const off = sampleTrack(FP_CLIPS.hammer.reload.hand.off, r)
    p.handOff.forEach((v, i) => assert.ok(Math.abs(v - c[i] - off[i]) < 1e-9, 'the hand goes where the clip goes'))
  }
})

test("the hand is on the Hammer's handle and turns with it as it unlocks and locks the clip", () => {
  const spec = JSON.parse(readFileSync(new URL('../concept/guns/hammer.json', import.meta.url), 'utf8'))
  const [hx, hy, hz] = spec.nodes.handle.at, [cx, cy, cz] = spec.nodes.clip.at
  const handle = [hx - cx, hz - cz, -(hy - cy)] // from the clip's middle, in the game's axes: x, z, -y
  const at = Object.fromEntries(reloadBeats('hammer'))
  for (let r = 0.17; r <= 0.87; r += 0.01) {
    const p = reloadPose(r, 'hammer'), turned = p.parts.handle.rot[2]
    if (Math.abs(turned) < 1e-6 || p.handFlat > 0) continue
    assert.ok(p.toMag > 0.999, `at ${r.toFixed(2)} the hand is on the clip`)
    assert.ok(Math.hypot(...p.grab.map((v, i) => v - handle[i])) < 0.03, `at ${r.toFixed(2)} the hand is on the handle`)
    assert.ok(Math.abs(p.handTwist - turned) < 1e-9, `at ${r.toFixed(2)} the hand turns with the handle`)
  }
  assert.ok(reloadPose(at.latch, 'hammer').parts.handle.rot[2] > 1.4, 'unlocked as it clicks')
  assert.ok(Math.abs(reloadPose(at.chamber, 'hammer').parts.handle.rot[2]) < 0.05, 'locked as it clicks')
})

test('the hand opens to shove the clip home, and holds it closed otherwise', () => {
  const at = Object.fromEntries(reloadBeats('hammer'))
  assert.ok(reloadPose(at.magIn, 'hammer').handFlat >= 0.5)
  assert.equal(reloadPose(0.4, 'hammer').handFlat, 0)
  assert.equal(reloadPose(0.5, 'carbine').handFlat, 0)
})

test('the spent clip comes straight back out of the tubes before it drops away, and goes home the same way', () => {
  const out = reloadPose(0.36, 'hammer').parts.clip.pos
  assert.ok(out[2] < -0.12 && Math.abs(out[0]) < 0.01 && Math.abs(out[1]) < 0.02, 'back along the tubes')
  const away = reloadPose(0.56, 'hammer').parts.clip.pos
  assert.ok(away[1] < -0.25 && away[2] < out[2], 'below and further back, out of sight')
  const lined = reloadPose(0.72, 'hammer').parts.clip.pos
  assert.ok(Math.abs(lined[0]) < 0.01 && Math.abs(lined[1]) < 0.02 && lined[2] < -0.08, 'lined up behind the tubes')
})

test('the rockets leave with the spent clip and come back with the new one', () => {
  assert.equal(reloadPose(0.2, 'hammer').parts.rocket_top.show, null, 'before: as the ammo says')
  assert.equal(reloadPose(0.5, 'hammer').parts.rocket_top.show, false)
  assert.equal(reloadPose(0.5, 'hammer').parts.rocket_bot.show, false)
  assert.equal(reloadPose(0.9, 'hammer').parts.rocket_bot.show, true)
  assert.deepEqual(rocketsShown(2), { rocket_top: true, rocket_bot: true })
  assert.deepEqual(rocketsShown(1), { rocket_top: false, rocket_bot: true })
  assert.deepEqual(rocketsShown(0), { rocket_top: false, rocket_bot: false })
})

test("the Hammer's beats land in order on what the hands do, each with a sound", () => {
  const beats = reloadBeats('hammer')
  const at = Object.fromEntries(beats)
  assert.deepEqual(beats.map(([n]) => n), ['latch', 'magOut', 'magIn', 'chamber'])
  const clip = (r) => len(reloadPose(r, 'hammer').parts.clip.pos)
  assert.ok(clip(at.magOut - 0.04) < 1e-4 && clip(at.magOut + 0.02) > 0.005, 'mag out: as the clip starts to move')
  assert.ok(clip(at.magIn) < 1e-4 && clip(at.magIn - 0.02) > 0.005, 'mag in: as it seats')
  const sounds = readFileSync(new URL('../src/sound/events.js', import.meta.url), 'utf8')
  for (const [n] of beats) assert.match(sounds, new RegExp(`\\b${n}:`), `${n} has a sound`)
  assert.deepEqual(beatsBetween(beats, -1, 1), ['latch', 'magOut', 'magIn', 'chamber'])
})

test('every clip names an existing gun and only moves nodes the model has', () => {
  for (const [code, clips] of Object.entries(FP_CLIPS)) {
    assert.ok(WEAPONS[code], code)
    if (!Object.keys(clips.reload.parts).length) continue
    const spec = JSON.parse(readFileSync(new URL(`../concept/guns/${code}.json`, import.meta.url), 'utf8'))
    for (const node of Object.keys(clips.reload.parts)) assert.ok(spec.nodes[node], `${code} has a ${node} node`)
  }
})

test("the Hammer's shot starts and ends at rest, slamming back and up in between", () => {
  const still = (p) => Object.values(p).every((v) => Math.abs(v) < 1e-9)
  assert.ok(still(firePose(0, 'hammer')), 'at the shot')
  assert.ok(still(firePose(FP_CLIPS.hammer.fire.len, 'hammer')), 'after it')
  assert.ok(still(firePose(-1, 'hammer')), 'no shot')
  const kick = firePose(0.04, 'hammer')
  assert.ok(kick.push < -0.08, 'back into the shoulder')
  assert.ok(kick.pitch < -0.15, 'the muzzle up')
  assert.ok(firePose(0.36, 'hammer').pitch > 0, 'then it sinks past rest with the weight')
})

test('a gun without a firing clip of its own leaves it to the springs', () => {
  assert.ok(Object.values(firePose(0.05, 'smg')).every((v) => v === 0))
})

test('each fixed model has its own timed reload, seating the palm and releasing the grip', () => {
  const paths = new Set()
  for (const code of ['smg', 'sidearm', 'carbine', 'scattergun', 'longshot']) {
    const beats = reloadBeats(code)
    const { magOut, magIn, chamber } = Object.fromEntries(beats)
    assert.deepEqual(beatsBetween(beats, -1, 1), ['magOut', 'magIn', 'chamber'])
    assert.ok(magOut < magIn && magIn < chamber && chamber < 1)
    assert.ok(moved(reloadPose(0, code)) < 1e-9)
    assert.ok(moved(reloadPose(1, code)) < 1e-9)
    const release = reloadPose(magOut, code)
    assert.equal(release.toMag, 1)
    assert.equal(len(release.handOff), 0)
    const pull = reloadPose((magOut + magIn) / 2, code)
    assert.ok(pull.handOff[1] < -0.2)
    paths.add(JSON.stringify(pull.handOff))
    const seat = reloadPose(magIn, code)
    assert.equal(seat.toMag, 1)
    assert.ok(seat.handFlat > 0 && seat.handOff[1] > 0)
    assert.ok(reloadPose(chamber, code).toMag < 0.2)
  }
  assert.equal(paths.size, 5)
})

test('SMG hand follows the magazine, clearing the well before moving sideways', () => {
  for (const r of [0.26, 0.29, 0.32, 0.37, 0.42, 0.48, 0.575, 0.62]) {
    const p = reloadPose(r, 'smg')
    assert.equal(p.toMag, 1)
    assert.deepEqual(p.handOff, p.parts.clip.pos)
    const [x, y, z] = p.parts.clip.pos
    if (y > -0.065) assert.equal(Math.hypot(x, z), 0)
  }
  assert.ok(reloadPose(0.42, 'smg').parts.clip.pos[0] < -0.08)
  for (const r of [0.65, 1]) assert.equal(len(reloadPose(r, 'smg').parts.clip.pos), 0)
})

test('Sidearm magazine follows the support hand and clears the grip vertically', () => {
  for (const r of [0.22, 0.265, 0.31, 0.365, 0.445, 0.515, 0.56]) {
    const p = reloadPose(r, 'sidearm')
    assert.equal(p.toMag, 1)
    assert.deepEqual(p.handOff, p.parts.clip.pos)
    const [x, y, z] = p.parts.clip.pos
    if (y > -0.12) assert.equal(Math.hypot(x, z), 0)
  }
  assert.ok(reloadPose(0.365, 'sidearm').parts.clip.pos[1] < -0.24)
  assert.equal(len(reloadPose(0.61, 'sidearm').parts.clip.pos), 0)
  const idle = reloadPose(-1, 'sidearm')
  idle.parts.bolt = { pos: [0, 0, -0.039] }
  assert.deepEqual(reloadPose(-1, 'smg').parts, {})
})

test('SMG wrist clears the foregrip and stays aligned during the magazine exchange', () => {
  const pose = r => reloadPose(r, 'smg')
  assert.ok(pose(0.15).handTwist < 0)
  for (const r of [0, 0.26, 0.42, 0.575, 0.65, 1]) assert.equal(pose(r).handTwist, 0)
  assert.ok(pose(0.77).handTwist < 0)
  assert.ok(pose(0.42).drop < 0)
  assert.ok(pose(0.67).drop < pose(0.63).drop)
  assert.ok(pose(0.9).pitch > 0)
})

test('support wrists turn on approach, align at both magazine beats and recover', () => {
  for (const code of ['sidearm', 'carbine', 'scattergun', 'longshot']) {
    const { magOut, magIn } = Object.fromEntries(reloadBeats(code))
    const pose = r => reloadPose(r, code)
    assert.ok(pose(0.14).handTwist < 0)
    for (const r of [0, magOut, magIn, 1]) assert.equal(pose(r).handTwist, 0)
    assert.ok(pose(magIn + 0.025).drop < pose(magIn - 0.02).drop)
    assert.ok(pose(magIn + 0.09).handTwist < 0)
  }
})

test('the magazine seat nudges the weapon forward before the stock settles', () => {
  for (const code of ['smg', 'sidearm', 'carbine', 'scattergun', 'longshot']) {
    const seat = reloadBeats(code).find(([name]) => name === 'magIn')[1]
    const push = t => reloadPose(seat + t, code).push
    assert.ok(push(0.022) > push(0) && push(0.067) < push(0), code)
  }
})

test("the Ranger's and the Anvil's reloads start and end at rest, with a sound on every beat, in order", () => {
  const sounds = readFileSync(new URL('../src/sound/events.js', import.meta.url), 'utf8')
  for (const code of ['ranger', 'anvil']) {
    for (const r of [0, 1]) {
      const p = reloadPose(r, code)
      assert.ok(moved(p) < 1e-9, `${code} at ${r}`)
      for (const part of Object.values(p.parts)) assert.ok(len(part.pos) + len(part.rot) < 1e-9)
    }
    const beats = reloadBeats(code)
    assert.deepEqual(beats.map(([, t]) => t), beats.map(([, t]) => t).sort((a, b) => a - b))
    for (const [n] of beats) assert.match(sounds, new RegExp(`\\b${n}:`), `${n} has a sound`)
  }
})

test('the magazine and the ammo box move only in the hand, and are home for their beats', () => {
  for (const code of ['ranger', 'anvil']) {
    const clip = (r) => len(reloadPose(r, code).parts.clip.pos)
    for (let r = 0; r <= 1; r += 0.005) {
      if (clip(r) > 1e-4) assert.ok(reloadPose(r, code).toMag > 0.999, `${code} at ${r.toFixed(3)}`)
    }
    const at = Object.fromEntries(reloadBeats(code))
    assert.ok(clip(at.magOut - 0.02) < 1e-4 && clip(at.magOut + 0.02) > 0.002, `${code}: out as it starts to move`)
    assert.ok(clip(at.magIn + 0.01) < 0.002 && clip(at.magIn - 0.03) > 0.005, `${code}: in as it seats`)
  }
})

test("the Anvil's belt is changed under an open cover: up before the box moves, shut only once it is home", () => {
  const open = (r) => reloadPose(r, 'anvil').parts.cover.rot[0]
  const at = Object.fromEntries(reloadBeats('anvil'))
  assert.ok(open(at.latch - 0.01) < 1e-6, 'shut until the latch')
  for (let r = 0; r <= 1; r += 0.005) {
    if (len(reloadPose(r, 'anvil').parts.clip.pos) > 1e-4) assert.ok(open(r) > 0.8, `the cover is up at ${r.toFixed(3)}`)
  }
  assert.ok(open(at.magIn) > 0.8 && open(at.chamber) < 0.05, 'the last sound is the cover shutting')
})

test("the hand is on the Anvil's cover as it starts to lift, and as it shuts", () => {
  const spec = JSON.parse(readFileSync(new URL('../concept/guns/anvil.json', import.meta.url), 'utf8'))
  const [hx, hy, hz] = spec.nodes.cover.at, mag = GRIPS.anvil.mag
  const hinge = [hx, hz, -hy]
  const edge = (r) => { // the point on the cover the hand holds, turned with it about the hinge
    const a = reloadPose(r, 'anvil').parts.cover.rot[0]
    const y = FP_CLIPS.anvil.reload.hand.grab[0][1][1] + mag[1] - hinge[1], z = FP_CLIPS.anvil.reload.hand.grab[0][1][2] + mag[2] - hinge[2]
    return [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)]
  }
  for (const r of [0.165, 0.18, 0.205, 0.8, 0.82, 0.845]) {
    const g = reloadPose(r, 'anvil').grab, e = edge(r)
    const off = Math.hypot(g[1] + mag[1] - hinge[1] - e[0], g[2] + mag[2] - hinge[2] - e[1])
    assert.ok(off < 0.045, `at ${r} the hand is ${(off * 100).toFixed(1)} cm off the cover`)
  }
})

test("the Anvil's belt runs up out of the box over its last twelve rounds, and the fresh box brings a full one", () => {
  const shown = (n) => Object.values(beltShown(n)).filter(Boolean).length
  assert.deepEqual([60, 9, 8, 5, 4, 1, 0].map(shown), [3, 3, 2, 2, 1, 1, 0])
  assert.equal(beltShown(1).belt_1, true, 'the length in the tray is the last to go')
  for (const n of ['belt_1', 'belt_2', 'belt_3']) {
    assert.equal(reloadPose(0.4, 'anvil').parts[n].show, null, 'the spent box keeps what it had')
    assert.equal(reloadPose(0.6, 'anvil').parts[n].show, true)
  }
})

test("the Ranger's fresh magazine shows its rounds, and the hand runs the bolt home on the last sound", () => {
  assert.equal(reloadPose(0.4, 'ranger').parts.rounds.show, null, 'the spent one shows what it had left')
  assert.equal(reloadPose(0.6, 'ranger').parts.rounds.show, true)
  const { slide } = INSTRUMENTS.ranger, { chamber } = Object.fromEntries(reloadBeats('ranger'))
  const home = reloadPose(chamber, 'ranger').grab[2]
  for (let r = chamber - 0.05; r <= chamber; r += 0.005) {
    const p = reloadPose(r, 'ranger'), bolt = -slide * actionTravel('ranger', 1, 0, r)
    assert.ok(p.toMag > 0.999, 'the hand is on the gun')
    assert.ok(Math.abs(p.grab[2] - home - bolt) < 0.006, `at ${r.toFixed(3)} the hand is on the bolt as it moves`)
  }
})
