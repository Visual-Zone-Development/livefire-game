// The HUD during a match: gathers what hud/hud.js draws from the host's view, your soldier and the
// feedback, then the extras around it (the Tab scoreboard, the pause button for mouse players).
//
//   drawMatchHud(game)
import { FEEL, TUNING, WEAPONS } from '../core/tuning.js'
import { TEAMS, TEAM_TEXT, teamIndex } from '../core/teams.js'
import { wrapAngle } from '../core/math.js'
import { pingAlpha } from '../core/pings.js'
import { MAP_NAMES } from '../core/maps.js'
import { MODES, goalLine } from '../core/rules.js'
import { traceShot, aimDir, reticleRange } from '../core/weapons.js'
import { drawHud } from '../hud/hud.js'
import { nadeWarnings, warningCrosses } from '../hud/nade-warn.js'
import { noticeBox } from '../hud/notice.js'
import { STATES, reticleLook } from '../hud/reticles.js'
import { drawRoster } from '../hud/roster.js'
import { edgeSpot } from '../hud/markers.js'
import { HUD, font, W, H } from '../hud/canvas.js'

const WHY = {
  elimination: 'Team eliminated',
  'both teams eliminated': 'Both teams eliminated',
  'time, more players alive': 'Time: more players alive',
  'time, more shield and health left': 'Time: more shield and health left',
  'time, more damage dealt': 'Time: more damage dealt',
  'time, dead even': 'Time: dead even',
  'kill limit': 'Kill limit reached',
  'time, more kills': 'Time: more kills',
  'time, kills level': 'Time: kills level'
}

export function drawMatchHud(game) {
  const { ctx, match, player, feedback, settings, input, controls, camera } = game
  const v = match.view
  const m = v.m
  const mine = match.mine
  if (!m || !mine) return
  const alive = [0, 0]
  for (const p of Object.values(v.p)) if (p.al) alive[teamIndex(p.t)]++
  const teamSize = Math.max(...TEAMS.map((t) => Object.values(v.p).filter((p) => p.t === t).length))
  const w = player.arsenal.current
  const near = mine.al && m.ph === 'live' ? player.nearPickup() : null
  const spectatingName = camera.spectatingId ? v.p[camera.spectatingId]?.n : null
  const under = mine.al ? underReticle(game) : null
  const live = mine.al && m.ph === 'live'
  // the reticle eases between its states rather than snapping
  const step = Math.min(1, Math.max(0, game.time - feedback.hudT) / STATES.ease)
  feedback.hudT = game.time
  feedback.sprintK += ((live && player.body.sprinting ? 1 : 0) - feedback.sprintK) * step
  feedback.lungeK += ((live && player.canLunge ? 1 : 0) - feedback.lungeK) * step
  const ts = settings.data.textScale ?? 1
  const nades = mine.al ? nadeWarnings(player.body, player.body.yaw, v.g, TUNING.grenade.radius) : []
  // The popup gives way to a grenade warning, and stays aside so it doesn't jump back and forth.
  const popup = feedback.elimination
  if (popup && !popup.aside) popup.aside = nades.some((w) => warningCrosses(w, noticeBox(ts), ts))
  drawHud(ctx, {
    compact: game.world.compactCombat,
    t: game.time,
    ts,
    reduced: !!settings.data.reducedShake,
    sway: feedback.sway,
    me: mine,
    myTeam: mine.t,
    m,
    alive,
    teamSize,
    regen: player.regen,
    weapon: { code: w.code, mag: w.mag, reserve: w.reserve, reloading: w.reloading, other: player.arsenal.holstered.code },
    grenades: mine.gn ?? 0,
    zoom: player.zoom > 1 ? player.zoom : 0,
    range: player.zoom > 1 && FEEL.scope[w.code]?.fine ? scopeRange(game) : null,
    ads: player.adsT, // 0..1, eased: the scope's dim fades in with the zoom
    code: w.code,
    look: reticleLook(settings.data), // the player's reticle size and outline
    // a gun that settles shows its real spread: open at rest, closing as you hold the trigger
    bloom: player.arsenal.current.def.settle ? 1 - player.arsenal.current.held : player.bloom,
    onEnemy: under === 'enemy',
    onMate: under === 'mate',
    sprint: feedback.sprintK,
    lunge: feedback.lungeK > 0.02 ? feedback.lungeK : 0,
    hit: feedback.hit,
    hitTail: feedback.hitTail,
    hitFlash: feedback.hitFlash,
    yaw: player.body.yaw,
    damage: feedback.damage,
    nades,
    elimination: feedback.elimination,
    feed: feedback.feed,
    milestone: feedback.milestones.now,
    markers: markers(game, v),
    contacts: live ? feedback.tracker.update(v.p, String(match.myId), player.body, game.time) : null,
    location: m.range ? 'RANGE' : (MAP_NAMES[m.map] ?? m.map ?? '').toUpperCase(),
    prompt: near ? `Hold ${controls.label('x')} to take ${WEAPONS[near.weapon].name}` : mine.al && mine.iv ? 'Spawn shield · shooting drops it' : null,
    fb: feedback.fb,
    roster: game.state.screen === 'playing' && m.ph !== 'pre' && input.held('select'),
    live: m.ph === 'live',
    splash: splash(game, m, mine),
    spectating: !mine.al && m.ph === 'live' ? spectating(game, v, mine, spectatingName) : null
  })
  if (game.state.screen !== 'playing' || m.ph === 'pre') return
  if (input.held('select')) drawRoster(ctx, v.p, settings.data.textScale ?? 1, m)
  if (!controls.locked) drawPauseButton(game, mine.al && m.ph === 'live')
}

/** While you're down: who you're watching (and how to switch), or who got you. */
function spectating({ input, feedback, match, player }, v, mine, watching) {
  const tdm = v.m.md === 'tdm'
  // With respawns "your team is down" is only ever a moment: say who got you instead.
  const matesAlive = tdm || Object.entries(v.p).some(([id, p]) => id !== match.myId && p.t === mine.t && p.al)
  const cycle = watching ? `${input.mode === 'gamepad' ? 'D-pad' : 'Arrows'} switch teammate` : ''
  return {
    watching,
    matesAlive,
    killer: feedback.killer?.name ?? null,
    seconds: tdm ? mine.rs : null,
    wait: player.deadRs || mine.rs,
    hint: cycle
  }
}

/**
 * Who your reticle is over within the gun's reticle range (weapons.js reticleRange): 'enemy' (it
 * turns red), 'mate' (green) or null. Shots pass through teammates, so an enemy behind one still
 * reads red.
 */
function underReticle(game) {
  const { player, match } = game
  if (!match.map) return null
  const b = player.body
  const gun = player.arsenal.current
  const reach = Math.min(gun.def.range, reticleRange(gun.code)) // red only where aim assist reaches, as in Halo
  const over = (targets) => !!traceShot(b.eye(), aimDir(b.yaw, b.pitch), reach, targets, match.map).id
  return over(player.enemies()) ? 'enemy' : over(player.mates()) ? 'mate' : null
}

/** Metres to whatever the middle of the scope is on (a soldier or a wall); null when nothing is within the gun's reach. */
function scopeRange(game) {
  const { player, match } = game
  if (!match.map) return null
  const b = player.body
  const hit = traceShot(b.eye(), aimDir(b.yaw, b.pitch), player.arsenal.current.def.range, [...player.enemies(), ...player.mates()], match.map)
  return hit.id || hit.wall ? Math.round(hit.t) : null
}

/**
 * Your team's pings, and your killer's position for a few seconds. No names over teammates: the HUD
 * doesn't show them (HUD.md, decided 2026-11-17).
 */
function markers(game, v) {
  const { world, feedback, player, camera } = game
  const list = []
  // Pings: at their spot in the world with how far it is, or on the screen's edge toward one out of view.
  // (measured from whoever's eyes you're looking through: yours, or the teammate you're watching)
  const watched = v.p[camera.spectatingId]
  const b = watched ? { x: watched.x, y: watched.y, z: watched.z, yaw: watched.yw } : player.body
  for (const p of game.pings.live) {
    const s = world.project([p.x, p.y, p.z])
    const bearing = wrapAngle(Math.atan2(p.x - b.x, p.z - b.z) - b.yaw)
    const spot = edgeSpot(s, bearing)
    const metres = Math.round(Math.hypot(p.x - b.x, p.y - (b.y + 1), p.z - b.z))
    list.push({ kind: p.enemy ? 'enemy' : 'spot', x: spot.x, y: spot.y, edge: spot.edge, alpha: pingAlpha(p.age), label: p.enemy ? `ENEMY · ${metres} m` : `${metres} m`, visible: true })
  }
  const k = feedback.killer?.t > 0 && v.p[feedback.killer.id]
  if (k) {
    const s = world.project([k.x, k.y + 1.2, k.z])
    list.push({ kind: 'ping', x: s.x, y: s.y, label: `Your killer · ${feedback.killer.name}`, visible: s.visible })
  }
  return list
}

/** The full-screen moment: the pre-round count, round over, or whatever the feedback holds. */
function splash(game, m, mine) {
  if (m.ph === 'pre') {
    const [red, blue] = m.mp ?? [0, 0]
    const tdm = m.md === 'tdm'
    return {
      kind: 'pre',
      title: tdm ? MODES.tdm.toUpperCase() : `ROUND ${m.rn}`,
      goal: tdm ? goalLine(m.md, m.lim) : '',
      sc: m.sc,
      t: m.t,
      map: MAP_NAMES[m.map] ?? '',
      matchPoint: red && blue ? 'FINAL ROUND' : red ? 'MATCH POINT · RED' : blue ? 'MATCH POINT · BLUE' : '',
      hint: m.rn === 1 ? hintLine(game) : ''
    }
  }
  if (m.ph === 'over') {
    const myWin = m.win === teamIndex(mine.t)
    const what = m.md === 'tdm' ? 'MATCH' : 'ROUND'
    const { kills, deaths, best } = game.tally.stats(game.match.myId)
    const recap = `MATCH   /   ${kills} K   ${deaths} D   ·   BEST STREAK ${best}`
    return { kind: 'over', t: m.t, eyebrow: `${what} OVER`, pips: m.md === 'tdm' ? 0 : m.lim, title: m.win < 0 ? `${what} DRAWN` : myWin ? `${what} WON` : `${what} LOST`, color: m.win < 0 ? HUD.ink : TEAM_TEXT[TEAMS[m.win]], why: WHY[m.why] ?? '', sc: m.sc, recap }
  }
  return game.feedback.splash
}

/** The first round's reminder of the moves. */
function hintLine({ input, controls }) {
  return `${input.mode === 'gamepad' ? 'L3' : 'Shift'} sprint · ${controls.label('b')} slide · ${controls.label('lb')} grenade · ${controls.label('rb')} melee · ${controls.label('ping')} ping`
}

/** For mouse players who aren't captured (and touch): a pause button, and how to start aiming. */
function drawPauseButton(game, canAim) {
  const { ctx, input } = game
  const b = game.pauseButton()
  ctx.fillStyle = 'rgba(255,255,255,0.12)'
  ctx.beginPath()
  ctx.roundRect(b.x, b.y, b.w, b.h, 12)
  ctx.fill()
  ctx.fillStyle = HUD.ink
  ctx.fillRect(b.x + 18, b.y + 16, 7, 24)
  ctx.fillRect(b.x + 31, b.y + 16, 7, 24)
  if (input.mode === 'mouse' && canAim) {
    ctx.font = font(600, 24)
    ctx.fillStyle = HUD.ink
    ctx.textAlign = 'center'
    ctx.fillText('Click to aim with the mouse', W / 2, H - 120)
  }
}
