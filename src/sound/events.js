// What each game event sounds like (SOUND.md's event table), in layers of samples and synthesis.
import { jitter } from './mixer.js'
import { CUES, farShare, nextTake } from './cues.js'

/** How often a round on a shield glances off with a whine (never twice in a row: Mixer.ricochet). */
export const RICOCHET_CHANCE = 0.4

/** A round striking a shield: the steel strike, and on some hits the whine of it glancing off. */
function armourHit(m, o, gain) {
  if (m.has('shield-hit')) m.sample('shield-hit', o, { gain, rate: jitter(1, 0.06) })
  else m.burst(o, { dur: 0.05, gain: gain * 0.4, type: 'bandpass', freq: 2400, q: 3, attack: 0.001 })
  m.ricochet = !m.ricochet && m.has('shield-ricochet') && Math.random() < RICOCHET_CHANCE
  if (m.ricochet) m.sample('shield-ricochet', o, { gain: gain * 0.5, rate: jitter(1, 0.08), delay: 0.02 })
}

/** A dull, low knock of noise: what a shield sound plays until its recording loads (never a tone). */
function thump(m, o, gain) {
  m.burst(o, { dur: 0.14, gain, type: 'lowpass', freq: 180, freqEnd: 60, attack: 0.004 })
}

// Gun layers: body + (own) sub punch + tail. Pitch and level vary a little every shot.
export const GUNS = {
  smg: { body: 3200, dur: 0.07, gain: 0.32, sub: 90, tail: 0.18 },
  sidearm: { body: 1900, dur: 0.12, gain: 0.6, sub: 62, tail: 0.38, crack: 0.5, subGain: 0.6 },
  carbine: { body: 2000, dur: 0.1, gain: 0.42, sub: 70, tail: 0.28 },
  ranger: { body: 1700, dur: 0.14, gain: 0.62, sub: 58, tail: 0.55, crack: 0.5, subGain: 0.6 },
  anvil: { body: 1400, dur: 0.09, gain: 0.45, sub: 60, tail: 0.3 },
  scattergun: { body: 900, dur: 0.22, gain: 0.7, sub: 50, tail: 0.5 },
  longshot: { body: 1500, dur: 0.18, gain: 0.85, sub: 45, tail: 0.9, crack: 0.6, subGain: 0.6 },
  hammer: { body: 600, dur: 0.3, gain: 0.8, sub: 38, tail: 1.1, subGain: 0.8 }
}

// Each gun's shot, in layers (see shot below). body: [sample, gain, rate]: each gun has its own real
// recording (an MP5, a Desert Eagle, an AK5, a Saiga-12 shotgun, a Lynx .50). No sci-fi layer
// (owner's call, 2026-11-19). The SMG fires 15 times a second, so it's the lightest; the heavy guns
// get the deepest, longest thump and room.
export const SHOT_LAYERS = {
  smg: { body: [['shot-real', 0.69, 1.03]], crack: 0.18, sub: 85, subDur: 0.07, subGain: 0.3, click: 1.7, tail: 0.16, tailGain: 0.045 },
  sidearm: { body: [['shot-deagle', 0.75, 1]], crack: 0.4, sub: 62, subDur: 0.16, subGain: 0.5, click: 1.3, tail: 0.5, tailGain: 0.09 },
  carbine: { body: [['shot-ak', 0.76, 1.03]], crack: 0.3, sub: 70, subDur: 0.1, subGain: 0.4, click: 1.5, tail: 0.22, tailGain: 0.06 },
  // The Ranger: one hard, separate crack. The AK's shot slowed a little over a quiet, quick .50 for its weight.
  ranger: { body: [['shot-ak', 0.85, 0.86], ['shot-lynx', 0.3, 1.22]], crack: 0.5, sub: 56, subDur: 0.18, subGain: 0.55, click: 1.15, tail: 0.6, tailGain: 0.1 },
  // The Anvil: ten a second, lower and thicker than the Carbine, each round over before the next.
  anvil: { body: [['shot-ak', 0.7, 0.8]], crack: 0.2, sub: 58, subDur: 0.085, subGain: 0.42, click: 1.05, tail: 0.2, tailGain: 0.06 },
  // A shotgun: the Saiga (with a room on it, tools/cut_sfx.sh) over a slowed .50 for weight, the deepest,
  // longest thump of any gun and a long room tail. No pump after it (owner's call, 2026-11-20: the sci-fi
  // reload sounds it used rang electronic).
  scattergun: { body: [['shot-saiga', 1.5, 0.92], ['shot-lynx', 0.5, 0.74]], crack: 0.45, sub: 40, subDur: 0.45, subGain: 1, click: 1, tail: 1.1, tailGain: 0.22 },
  longshot: { body: [['shot-lynx', 1.1, 1], ['shot-longshot', 0.35, 0.95]], crack: 0.6, sub: 42, subDur: 0.3, subGain: 0.7, click: 0.9, tail: 1.1, tailGain: 0.14 },
  // The Hammer: a launch, not a bang. The .50 slowed right down for the shove out of the tube, a deep thump
  // and the longest room tail; no crack (nothing supersonic leaves it). Its whoosh is the rocket's own.
  hammer: { body: [['shot-lynx', 0.8, 0.62], ['shot-saiga', 0.6, 0.7]], crack: 0, sub: 36, subDur: 0.5, subGain: 1, click: 0.8, tail: 1.3, tailGain: 0.2 }
}

// The takes of each recording (tools/free_sfx.py): one is picked at random each time.
const STEPS = ['step-m1', 'step-m2', 'step-m3', 'step-m4', 'step-m5', 'step-m6', 'step-m7', 'step-m8']
const WHIZ = ['whiz-1', 'whiz-2']
const SHRAPNEL = ['shrapnel-1', 'shrapnel-2']

/**
 * Gunfire from far off (owner's pick 2026-12-13, Distant fire A): each gun's distant recording, its
 * takes and pitch. The Hammer has none: its launch is a shove, not a bang.
 */
export const FAR = {
  closeCut: 0.6, // how much of the close shot goes once it's all distant (cues.js farShare)
  gain: 1.6,
  guns: {
    smg: [['far-1', 'far-2'], 1.1],
    carbine: [['far-1', 'far-2'], 1],
    ranger: [['far-4'], 0.88],
    anvil: [['far-1', 'far-2'], 0.85],
    sidearm: [['far-4'], 1],
    scattergun: [['far-3'], 0.9],
    longshot: [['far-3'], 0.8]
  }
}

/** The distant recording of a shot, at most one every CUES.farEvery (an SMG burst would stack them up). */
function farTail(m, code, pos, far) {
  const gun = FAR.guns[code]
  const now = m.ctx?.currentTime ?? 0
  if (!gun || now - (m.farAt ?? -Infinity) < CUES.farEvery) return
  const [takes, rate] = gun
  const id = takes[nextTake(takes.length)]
  if (!m.has(id)) return
  m.farAt = now
  m.sample(id, m.out(pos, { bus: 'gun', max: 200 }), { gain: jitter(FAR.gain * far, 0.1), rate: jitter(rate, 0.04) })
}

/**
 * The event table: what each game event sounds like. Each entry gets the mixer (mixer.js) and the
 * event's details; a sample plays when it has loaded, a synthesised stand-in until then.
 */
export const EVENTS = {
  shot(m, { code = 'smg', pos, own }) {
    const g = GUNS[code] ?? GUNS.smg
    const L = SHOT_LAYERS[code] ?? SHOT_LAYERS.smg
    const o = m.out(own ? null : pos, { bus: 'gun', spatial: true, max: code === 'longshot' ? 150 : 80 })
    if (!o) return
    // Keep nearby opponents audible, even mid-burst. Use just their
    // recorded shot under load and leave slots for impacts and footsteps.
    const compact = !own && m.voices?.crowded
    // far off, the close recording gives way to one taken from a distance (farTail): a crack and a long echo
    const far = !own && pos && m.ear ? farShare(Math.hypot(pos[0] - m.ear[0], pos[1] - m.ear[1], pos[2] - m.ear[2])) : 0
    const k = (own ? 0.75 : 1) * (1 - FAR.closeCut * far)
    if (compact) {
      const [id, gain, rate] = L.body[0]
      if (m.has(id)) m.sample(id, o, { gain: gain * k, rate: jitter(rate, 0.03) })
      else m.burst(o, { dur: g.dur, gain: g.gain * k, type: 'bandpass', freq: g.body })
      return
    }
    // 1. the crack: a hard, very short high transient on the front of every shot
    m.burst(o, { dur: 0.03, gain: L.crack * k, type: 'highpass', freq: 3200, attack: 0.0008 })
    // 2. the body: a real recorded shot, pitched per gun, and the gun's own designed shot on top
    for (const [id, gain, rate] of L.body) {
      if (m.has(id)) m.sample(id, o, { gain: jitter(gain * k, 0.07), rate: jitter(rate, 0.04) })
    }
    if (!L.body.some(([id]) => m.has(id))) {
      m.burst(o, { dur: g.dur, gain: jitter(g.gain * k, 0.1), type: 'bandpass', freq: jitter(g.body), freqEnd: g.body * 0.4, q: 0.9 })
    }
    // 3. the thump you feel: a falling sub (louder on your own gun)
    m.osc(o, { freq: L.sub, freqEnd: L.sub * 0.5, dur: L.subDur, gain: L.subGain * (own ? 1 : 0.6), attack: 0.002 })
    // A band of pressure above the sub keeps the shot audible on small speakers.
    const rapid = code === 'smg' || code === 'carbine' || code === 'anvil'
    m.burst(o, { dur: rapid ? 0.09 : 0.19, gain: (rapid ? 0.38 : 0.56) * k,
      type: 'bandpass', freq: L.sub * (rapid ? 3 : 4.5), freqEnd: 85, q: 0.65, attack: 0.004 })
    // 4. Keep the action inside the automatic fire interval. No pump on the Scattergun.
    if (own && m.has('dry') && code !== 'scattergun') m.sample('dry', o, { gain: rapid ? 0.25 : 0.31, rate: jitter(L.click, 0.05), delay: rapid ? 0.025 : 0.052 })
    if (own && code === 'longshot') m.sample('chamber', o, { gain: 0.35, rate: 0.94, delay: 0.24 })
    // 5. the room: a dark tail that rings out after the shot
    m.burst(o, { dur: L.tail, gain: L.tailGain * k, type: 'lowpass', freq: 900, freqEnd: 120, delay: 0.02, attack: 0.01 })
    if (far > 0) farTail(m, code, pos, far)
  },
  /** A round passing close by your head (cues.js nearMiss): the snap and whiz of it going past. */
  whiz(m, { pos }) {
    const now = m.ctx?.currentTime ?? 0
    if (now - (m.whizAt ?? -Infinity) < CUES.whizEvery) return
    m.whizAt = now
    const o = m.out(pos, { max: 12 })
    const id = WHIZ[nextTake(WHIZ.length)]
    if (m.has(id)) m.sample(id, o, { gain: jitter(1.8, 0.15), rate: jitter(1, 0.08) })
    else m.burst(o, { dur: 0.12, gain: 0.12, type: 'bandpass', freq: 3600, freqEnd: 1400, q: 2, attack: 0.002 })
  },
  /** You're back (Team Deathmatch): a heavy hit and the shield locking on, after the respawn count. */
  spawnIn(m) {
    const o = m.out(null)
    if (m.has('spawn-in')) m.sample('spawn-in', o, { gain: 0.6 })
    else m.burst(o, { dur: 0.35, gain: 0.3, type: 'lowpass', freq: 700, freqEnd: 90 })
  },
  dry(m) {
    if (m.has('dry')) m.sample('dry', m.out(null), { gain: 0.5 })
    else m.osc(m.out(null), { freq: 1800, dur: 0.03, gain: 0.08, type: 'square' })
  },
  reload(m, { pos }) {
    // The start of a reload (the beats below carry the rest): a soft grab.
    m.burst(m.out(pos, { max: 10 }), { dur: 0.05, gain: 0.08, type: 'bandpass', freq: 3000, q: 4 })
  },
  /** One beat of your reload (fpanim.js): 'magOut', 'magIn' or 'chamber'. */
  reloadBeat(m, { beat }) {
    const o = m.out(null)
    // the Hammer's handle unlocking ('latch') is a lighter, higher click of the chamber's sample
    const id = { magOut: 'mag-out', magIn: 'mag-in', chamber: 'chamber', latch: 'chamber' }[beat]
    if (m.has(id)) m.sample(id, o, { gain: beat === 'latch' ? 0.35 : 0.55, rate: jitter(beat === 'latch' ? 1.5 : 1, 0.04) })
    else m.burst(o, { dur: 0.05, gain: 0.16, type: 'bandpass', freq: beat === 'magIn' ? 1800 : 3000, q: 4 })
  },
  swap(m) {
    if (m.has('swap')) m.sample('swap', m.out(null), { gain: 0.45, rate: jitter(1, 0.05) })
    else m.burst(m.out(null), { dur: 0.08, gain: 0.12, type: 'bandpass', freq: 2600, q: 3 })
  },
  zoom(m, { level = 1, out: leaving = false }) {
    // the optic's mechanism turning (up for 10x), and a click as it seats
    const o = m.out(null)
    if (m.has('swap')) m.sample('swap', o, { gain: 0.05, rate: leaving ? 1.25 : 1.45 + 0.2 * (level - 1) })
    else m.burst(o, { dur: 0.09, gain: 0.05, type: 'bandpass', freq: 1400, q: 2 })
    if (m.has('dry')) m.sample('dry', o, { gain: 0.1, rate: 1.2, delay: leaving ? 0 : 0.07 })
  },
  /** A teammate's ping (or your own, confirmed): a soft two-note blip, rising for a spot, one note twice for an enemy. */
  ping(m, { enemy = false }) {
    const o = m.out(null)
    m.osc(o, { freq: enemy ? 1175 : 880, dur: 0.07, gain: 0.09, type: enemy ? 'triangle' : 'sine', attack: 0.004 })
    m.osc(o, { freq: 1175, dur: 0.09, gain: 0.08, type: enemy ? 'triangle' : 'sine', attack: 0.004, delay: 0.09 })
  },
  pickup(m) {
    if (m.has('pickup')) return m.sample('pickup', m.out(null), { gain: 0.45 })
    m.osc(m.out(null), { freq: 660, dur: 0.12, gain: 0.15, type: 'triangle' })
    m.osc(m.out(null), { freq: 990, dur: 0.18, gain: 0.12, type: 'triangle', delay: 0.08 })
  },
  hitShield(m, { pan = 0 } = {}) {
    // your shield taking it: a round striking armour plate, right on you (owner's pick 2026-12-09, Hit B)
    const o = m.out(null, { pan })
    armourHit(m, o, 0.55)
    m.sample('melee-hit', o, { gain: 0.13, rate: 1.17, delay: 0.012, lowpass: 550 })
  },
  hitHealth(m, { pan = 0 } = {}) {
    // a meaty thud into you, then your heartbeat: two dull thumps
    const o = m.out(null, { pan })
    m.burst(o, { dur: 0.12, gain: 0.35, type: 'lowpass', freq: 500, freqEnd: 120 })
    if (m.has('melee-hit')) m.sample('melee-hit', o, { gain: 0.4, rate: jitter(0.8, 0.05), lowpass: 900 })
    const heart = pan ? m.out(null) : o
    m.burst(heart, { dur: 0.16, gain: 0.75, type: 'lowpass', freq: 140, freqEnd: 60, delay: 0.24, attack: 0.01 })
    m.burst(heart, { dur: 0.14, gain: 0.6, type: 'lowpass', freq: 120, freqEnd: 55, delay: 0.42, attack: 0.01 })
  },
  /**
   * A shield breaking, blown out like a rocket striking metal with a short blast tail (owner's pick
   * 2026-12-09, Break B). Yours is right in your ears. One you broke
   * (mine) rings out where they stand, with a share of it kept close so you hear it at any range; anyone
   * else's, just where they stand.
   */
  shieldBreak(m, { pos, mine = false }) {
    const o = m.out(pos ?? null, { max: mine ? 120 : 80 })
    if (m.has('shield-break')) m.sample('shield-break', o, { gain: pos ? (mine ? 1.4 : 0.8) : 0.75, rate: jitter(1, 0.04) })
    else thump(m, o, pos ? 0.5 : 0.9)
    // A second, lower plate falling away as the shell separates.
    m.sample('shield-hit', o, { gain: pos ? 0.24 : 0.18, rate: 0.68, lowpass: 3300, delay: 0.085 })
    if (mine && m.has('shield-break')) m.sample('shield-break', m.out(null), { gain: 0.48, rate: jitter(1.07, 0.035) })
  },
  /** Your shot landing on someone's shield: a round striking armour, where they stand. */
  shieldHit(m, { pos }) {
    armourHit(m, m.out(pos, { max: 60 }), 1)
  },
  /** Your shot going into someone with no shield left: a dull, heavy thud where they stand. */
  fleshHit(m, { pos }) {
    const o = m.out(pos, { max: 60 })
    m.burst(o, { dur: 0.1, gain: 0.4, type: 'lowpass', freq: 650, freqEnd: 140, attack: 0.001 })
    if (m.has('melee-hit')) m.sample('melee-hit', o, { gain: 0.35, rate: jitter(1.25, 0.06), lowpass: 1600 })
  },
  /** Low shield (at or under 30%, sound/alarm.js): a quiet heartbeat, lub-dub (owner's pick 2026-12-09, Low C). */
  lowShield(m) {
    const o = m.out(null)
    if (m.has('heartbeat')) m.sample('heartbeat', o, { gain: 0.25 })
    else thump(m, o, 0.3)
  },
  /**
   * Shield gone, from the break until the recharge starts: a heavy, fast heartbeat, twice a second
   * (owner's pick 2026-12-09, Gone A; it replaces 2026-12-05's beep). Low, so it nags without covering gunfire.
   */
  shieldAlarm(m) {
    const o = m.out(null)
    if (m.has('heartbeat-heavy')) m.sample('heartbeat-heavy', o, { gain: 0.35 })
    else thump(m, o, 0.5)
  },
  /** The recharge starting: a mechanism winding, twice, rising (owner's pick 2026-12-09, Recharge A). */
  recharge(m) {
    if (m.has('recharge')) m.sample('recharge', m.out(null), { gain: 0.35 })
    else m.burst(m.out(null), { dur: 0.3, gain: 0.08, type: 'bandpass', freq: 1200, freqEnd: 2400, q: 2, attack: 0.05 })
  },
  /** Full again: the plate locks home, a pump's "ka-chunk" (Recharge A's end, played when the shield is full). */
  rechargeDone(m) {
    const o = m.out(null)
    m.sample('mag-in', o, { gain: 0.14, rate: 0.83, delay: 0.065, lowpass: 1800 })
    if (m.has('recharge-lock')) m.sample('recharge-lock', o, { gain: 0.4 })
    else thump(m, o, 0.25)
  },
  multiKill(m, { chain = 2 }) {
    const o = m.out(null)
    if (m.has('melee-clang')) m.sample('melee-clang', o, { gain: 0.18, rate: 1.4 + Math.min(chain, 4) * 0.35, delay: 0.17 })
    else thump(m, o, 0.2)
  },
  marker(m, { kind, head, weak }) {
    const o = m.out(null)
    if (kind === 'pop') {
      // Shield popped: a heavy clank of armour, at any range, under the blast of the break (shieldBreak, mine).
      if (m.has('shield-hit')) m.sample('shield-hit', o, { gain: 0.38, rate: jitter(0.72, 0.04) })
      thump(m, o, 0.3)
      return
    }
    if (kind === 'health' && m.has('tick-health')) {
      m.sample('tick-health', o, { gain: 0.4, rate: jitter(1.2, 0.05) })
      if (head) m.osc(o, { freq: 2600, dur: 0.12, gain: 0.1, type: 'sine', delay: 0.02 })
      return
    }
    if (kind === 'health') {
      m.burst(o, { dur: 0.06, gain: 0.22, type: 'lowpass', freq: 900, attack: 0.001 })
      m.osc(o, { freq: 520, freqEnd: 300, dur: 0.06, gain: 0.16, type: 'square' })
      if (head) m.osc(o, { freq: 2600, dur: 0.12, gain: 0.1, type: 'sine', delay: 0.02 })
      return
    }
    if (kind === 'shield') {
      // a small, bright tick of metal at any range (the hit itself sounds where they stand: shieldHit)
      if (m.has('shield-hit')) m.sample('shield-hit', o, { gain: weak ? 0.34 : 0.23, rate: jitter(weak ? 1.62 : 1.27, 0.035) })
      else m.burst(o, { dur: 0.04, gain: 0.08, type: 'bandpass', freq: 2600, q: 3, attack: 0.001 })
      return
    }
    if (kind === 'kill') {
      // the kill: its impact with a bright metal ting (iron, pitched up), a second ting for a headshot
      m.sample('kill', o, { gain: 0.35 })
      m.sample('melee-clang', o, { gain: 0.16, rate: 2.2 })
      if (head) m.sample('melee-clang', o, { gain: 0.12, rate: 2.8, delay: 0.09 })
      if (!m.has('kill') && !m.has('melee-clang')) m.burst(o, { dur: 0.08, gain: 0.15, type: 'bandpass', freq: 2400, q: 4 })
    } else m.osc(o, { freq: kind === 'health' ? 700 : 1700, dur: 0.035, gain: 0.12, type: kind === 'health' ? 'square' : 'triangle' })
  },
  /** Your Scattergun blast landing on someone: a heavy, low thump under the marker. */
  blastHit(m) {
    // (no punch sample: it made the blast itself read as a punch, owner 2026-11-20)
    const o = m.out(null)
    m.osc(o, { freq: 85, freqEnd: 40, dur: 0.2, gain: 0.3 })
    if (m.has('tick-health')) m.sample('tick-health', o, { gain: 0.25, rate: jitter(0.7, 0.04) })
  },
  /** A melee swing: a heavy weapon cutting the air (owner's pick 2026-12-13, Melee A). */
  melee(m, { pos, own }) {
    const o = m.out(own ? null : pos, { max: 18 })
    if (m.has('melee-swing')) m.sample('melee-swing', o, { gain: own ? 0.27 : 0.4, rate: jitter(1, 0.06) })
    else m.burst(o, { dur: 0.22, gain: 0.25, type: 'bandpass', freq: 700, freqEnd: 1800, q: 0.7 })
  },
  /**
   * A melee blow landing: a heavy punch with a dull thud you feel, and for a kill a crunch after it
   * (owner's pick 2026-12-13, Melee A, from "37 hits/punches").
   */
  meleeHit(m, { pos, own, kill }) {
    const o = m.out(pos ?? null, { bus: 'gun', spatial: true, max: 25 })
    if (m.has('melee-punch')) m.sample('melee-punch', o, { gain: 0.55, rate: jitter(1, 0.05) })
    if (kill && m.has('melee-crunch')) m.sample('melee-crunch', o, { gain: 0.45, rate: jitter(1, 0.04), delay: 0.02 })
    m.burst(o, { dur: 0.2, gain: own ? 0.45 : 0.3, type: 'lowpass', freq: 300, freqEnd: 70, attack: 0.003 })
  },
  jump(m, { own, pos }) {
    const o = m.out(own ? null : pos, { max: 15 })
    if (m.has('jump')) m.sample('jump', o, { gain: own ? 0.39 : 0.6, rate: jitter(1, 0.06) })
    else m.burst(o, { dur: 0.08, gain: 0.08, type: 'bandpass', freq: 1200 })
  },
  land(m, { own, pos, hard }) {
    const o = m.out(own ? null : pos, { max: 25, spatial: true, lift: 0.24 })
    m.sample('swap', o, { gain: hard ? 0.16 : 0.07, rate: jitter(0.9), delay: hard ? 0.07 : 0.045 })
    if (m.has('land-boots')) m.sample('land-boots', o, { gain: hard ? 0.55 : 0.28, rate: jitter(hard ? 0.95 : 1, 0.05) })
    else m.burst(o, { dur: 0.12, gain: hard ? 0.3 : 0.15, type: 'lowpass', freq: 600, freqEnd: 150 })
  },
  slide(m, { own, pos }) {
    const o = m.out(own ? null : pos, { max: 20 })
    if (m.has('slide')) m.sample('slide', o, { gain: own ? 0.9 : 1.2, rate: jitter(1, 0.05) })
    else m.burst(o, { dur: 0.6, gain: 0.14, type: 'bandpass', freq: 1800, freqEnd: 700, q: 0.6 })
  },
  step(m, { own, pos, enemy, run }) {
    // Enemy steps are the loudest of all (no motion tracker: they are how you find people). Boots on
    // metal, eight takes, never the same one twice running.
    const gain = own ? (run ? 0.055 : 0.035) : enemy ? 0.16 : 0.06
    const o = m.out(own ? null : pos, { max: run ? 28 : 18, spatial: true, lift: 0.24 })
    const key = own ? 'ownLastStep' : 'lastStep'
    m[key] = nextTake(STEPS.length, m[key])
    const id = STEPS[m[key]]
    // Use the beta loadout's gear rustle under the eight metal boot takes.
    m.sample('swap', o, { gain: gain * (run ? 0.6 : 0.35), rate: jitter(1.1, 0.06), delay: run ? 0.036 : 0.055, lowpass: own ? 2100 : 3900 })
    if (m.has(id)) m.sample(id, o, { gain: jitter(gain * 5, 0.2), rate: jitter(run ? 1.08 : 1, 0.06) })
    else m.burst(o, { dur: 0.06, gain: jitter(gain, 0.2), type: 'bandpass', freq: jitter(run ? 900 : 700, 0.15), q: 1.2 })
  },
  /** The arm winds up: the pin comes out with a small metal click. */
  nadePin(m) {
    const o = m.out(null)
    m.burst(o, { dur: 0.035, gain: 0.14, type: 'bandpass', freq: 3200, q: 4 })
    m.burst(o, { dur: 0.05, gain: 0.08, type: 'bandpass', freq: 1900, q: 3, delay: 0.05 })
  },
  nadeThrow(m) {
    m.burst(m.out(null), { dur: 0.15, gain: 0.1, type: 'bandpass', freq: 1500 })
  },
  bounce(m, { pos }) {
    const o = m.out(pos, { max: 25 })
    if (m.has('bounce')) m.sample('bounce', o, { gain: 0.35, rate: jitter(1.3, 0.15) })
    else m.osc(o, { freq: jitter(1700, 0.2), dur: 0.05, gain: 0.12, type: 'triangle' })
  },
  boom(m, { pos, near = 0, kind = 'frag', direct = false }) {
    const rocket = kind === 'rocket'
    const o = m.out(pos, { bus: 'blast', max: rocket ? 80 : 60, spatial: true, lift: 0.16 })
    if (!o) return
    if (m.phone) {
      // Keep the direction and recorded impact. Avoid stacking long noise,
      // bass and debris tails when several grenades go off together.
      if (m.has('boom')) m.sample('boom', o, { gain: 1, rate: jitter(rocket ? 0.86 : 1, 0.05) })
      else m.burst(o, { dur: 0.55, gain: 0.8, freq: 1800, freqEnd: 60 })
      m.burst(o, { dur: 0.19, gain: direct ? 0.95 : 0.75, type: 'bandpass', freq: 260, freqEnd: 65, attack: 0.006, q: 0.7 })
      if (near > 0.5) m.sample(SHRAPNEL[nextTake(SHRAPNEL.length)], o, { gain: 0.65, rate: jitter(1, 0.06) })
      return
    }
    // A short pressure wave, then two pieces of falling metal in the blast's direction.
    m.burst(o, { dur: 0.19, gain: 0.85, type: 'bandpass', freq: 260, freqEnd: 65, attack: 0.006, q: 0.7 })
    m.sample('bounce', o, { gain: 0.29, delay: 0.19, rate: jitter(0.79, 0.09) })
    m.sample('bounce', o, { gain: 0.16, delay: 0.39, rate: jitter(1.26, 0.1) })
    m.burst(o, { dur: 1.1, gain: 0.7, type: 'lowpass', freq: 1800, freqEnd: 60, attack: 0.004 })
    m.osc(o, { freq: 55, freqEnd: 30, dur: 0.6, gain: 0.6 })
    m.sample('boom', o, { gain: 1.2, rate: jitter(rocket ? 0.86 : 1, 0.05) })
    // fragments whizzing out of it and pattering down round it (owner's pick 2026-12-13, Shrapnel B)
    const frags = SHRAPNEL[nextTake(SHRAPNEL.length)]
    if (m.has(frags)) m.sample(frags, o, { gain: jitter(rocket ? 0.9 : 1.1, 0.1), rate: jitter(1, 0.06) })
    if (rocket) {
      // a rocket's is deeper and rolls on longer: a sub drop under it and a dark rumbling tail
      m.osc(o, { freq: 42, freqEnd: 22, dur: 1, gain: 0.55, attack: 0.006 })
      m.burst(o, { dur: 2.2, gain: 0.22, type: 'lowpass', freq: 500, freqEnd: 40, attack: 0.05, delay: 0.08 })
      // one that struck someone lands with a hard, close thump first
      if (direct) m.burst(o, { dur: 0.12, gain: 0.5, type: 'lowpass', freq: 900, freqEnd: 120, attack: 0.002 })
    }
    // Up close, a low impact against your armour replaces the prolonged high ring.
    if (near > 0.5 && o) m.sample('land-boots', m.out(null), { gain: 0.48 * near, rate: 0.63, delay: 0.026, lowpass: 330 })
  },
  death(m, { pos }) {
    m.burst(m.out(pos, { max: 30 }), { dur: 0.4, gain: 0.25, type: 'bandpass', freq: 400, freqEnd: 120 })
  },
  /** The last seconds of a round: a soft click. */
  tick(m) {
    if (m.has('tick')) m.sample('tick', m.out(null), { gain: 0.25 })
    else m.burst(m.out(null), { dur: 0.03, gain: 0.08, type: 'bandpass', freq: 2400, q: 3 })
  },
  /** The pre-round countdown (n = 3, 2, 1): a heavy, low hit that rises a little each second. */
  count(m, { n = 3 }) {
    const o = m.out(null)
    const rate = { 3: 0.86, 2: 0.93, 1: 1 }[n] ?? 1
    if (m.has('count')) m.sample('count', o, { gain: 0.6, rate })
    else m.burst(o, { dur: 0.35, gain: 0.3, type: 'lowpass', freq: 700, freqEnd: 90 })
    m.osc(o, { freq: 62 * rate, freqEnd: 40, dur: 0.45, gain: 0.32, attack: 0.006 })
  },
  stinger(m, { won }) {
    // the round's end: a heavy low hit with a dark tail; a win gets a second, brighter hit on top
    const o = m.out(null, { bus: 'music' })
    if (m.has('count')) m.sample('count', o, { gain: 0.22, rate: won ? 0.8 : 0.66 })
    m.burst(o, { dur: 1.6, gain: 0.08, type: 'lowpass', freq: 600, freqEnd: 60, attack: 0.01 })
    if (won && m.has('count')) m.sample('count', o, { gain: 0.16, rate: 1.05, delay: 0.28 })
  },
  ui(m) {
    if (m.has('ui')) m.sample('ui', m.out(null), { gain: 0.3 })
    else m.osc(m.out(null), { freq: 660, dur: 0.05, gain: 0.08, type: 'triangle' })
  }
}

/**
 * Sounds that loop while something lasts, each started with sound.loop(name, pos) and moved every
 * frame. The rocket's motor: a rushing roar with a low growl under it, heard as it flies past you
 * (the panner's 3D placement does the flyby; Doppler isn't in Web Audio any more).
 */
export const LOOPS = {
  rocket(m, pos) {
    return m.loop(pos, { freq: 700, q: 0.7, gain: 0.55, tone: 62, toneGain: 0.12, max: 70 })
  }
}
