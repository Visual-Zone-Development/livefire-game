// Livefire: sets everything up, runs the screens and the frame loop.
//
// Every copy runs its own soldier (match/local-player.js) and reports to the host; the host runs the
// match in core/sim.js (rounds, damage, bots, pickups, grenades). Practice runs the same sim locally,
// through a session with the same shape as net. ARCHITECTURE.md has the map.
//   title → Play vs bots (setup) → match      (offline, bots on both teams)
//   title → lobby → match                     (online, bots fill empty slots; the host sets it up)
//   online results → Change setup (host) → rematch with the new setup; guests follow the host's rematch
//   title → Shooting range                    (offline, no rounds)
//   Breakout: pre-round → live → round over → … → results → rematch
//   Team Deathmatch: countdown → live (respawns) → match over → results → rematch
//
// Everything shares one `game` object: the kit's input and settings, the 3D world, sound, the
// screens, and the match's pieces (game.match, .player, .events, .others, .camera, .feedback).
import '@fontsource/rajdhani/600.css'
import '@fontsource/rajdhani/700.css'
import { input } from './input.js'
import { fitCanvas, lockOrientation } from './fit.js'
import { createAudio } from './audio.js'
import { createSettings } from './save.js'
import { createLobby } from './lobby.js'
import { createNet } from './net.js'
import { LobbyScreen } from './screens/lobby-screen.js'
import { createMenus, resetReticle, resultsMenu, setupColumn } from './screens/menus.js'
import { moveGraphicsToQuality } from './screens/saved-settings.js'
import { MatchSetup } from './screens/match-setup.js'
import { updateOptions } from './screens/menu-layout.js'
import { MenuFeedback } from './screens/menu-feedback.js'
import { drawScreen, drawGate, footer } from './screens/screens.js'
import { FrameHistory } from './screens/frame-history.js'
import { DeviceGate, probeDevice } from './screens/device-gate.js'
import { drawResults } from './screens/results.js'
import { HomeArt, atHome } from './screens/home-art.js'
import { Controls } from './controls.js'
import { createWorld } from './render/world.js'
import { createSound } from './sound/sound.js'
import { AudioKeepAlive } from './sound/keep-alive.js'
import { LiveAudio, openSession } from './sound/live-audio.js'
import { font, W, H, MIN_W, MIN_H, setSpace, setHudGlow } from './hud/canvas.js'
import { UI, shade } from './hud/ui.js'
import { TUNING } from './core/tuning.js'
import { PAD_DEFAULTS } from './core/aim.js'
import { DEFAULT_MAP, MAP_NAMES, matchMap } from './core/maps.js'
import { MODES } from './core/rules.js'
import { Tally } from './core/medals.js'
import { PingTracker } from './core/pings.js'
import { MatchSession } from './match/session.js'
import { inputs, version } from '../pushplay.json'
import { LocalPlayer } from './match/local-player.js'
import { MatchEvents } from './match/events.js'
import { OtherSoldiers } from './match/others.js'
import { CameraDirector } from './match/camera.js'
import { Feedback } from './match/feedback.js'
import { drawMatchHud } from './match/match-hud.js'

const ID = 'livefire'
const BACKDROP = '#0d141d' // the letterbox, the same dark as the sim chamber

// ---- canvases, settings, sound ------------------------------------------------------------------
// The 2D canvas (#game) holds the HUD and menus, crisp at the screen's DPR; the 3D world (#world)
// renders at the same size in game units with pixel ratio 1 underneath it.
const phone = probeDevice().phone
const canvas = document.getElementById('game')
// Both fill the window (owner, 2026-12-06: no bars): the space is at least 1280 × 800 and grows to
// the window's shape, and setSpace tells the HUD (hud/canvas.js: W and H are live).
const fit = fitCanvas(canvas, { w: MIN_W, h: MIN_H, fill: true, maxDpr: phone ? 1.5 : 2, letterbox: BACKDROP })
const ctx = fit.ctx
setSpace(fit.w, fit.h)
input.attach(canvas, MIN_W, MIN_H)
const worldCanvas = document.getElementById('world')
const world = createWorld(worldCanvas, { w: W, h: H, phone })
fitCanvas(worldCanvas, { w: MIN_W, h: MIN_H, fill: true, maxDpr: 1, letterbox: BACKDROP })

const settings = createSettings(ID, phone ? { quality: 'low' } : {})
// Relay became the default map in 0.9.0: move a saved choice over once, then leave it to the player.
if (settings.data.mapSet !== 2) Object.assign(settings.data, { map: DEFAULT_MAP, mapSet: 2 })
settings.data.map = matchMap(settings.data.map) // a saved map that's hidden now (Relay, Grid) becomes Bastion
const DEFAULTS = { look: 5, lookY: 5, invert: false, sprintToggle: true, keySprintToggle: false, crouchToggle: false, zoomToggle: false, reticleSize: 'normal', reticleOutline: 'normal', aimAssist: true, rumble: true, fov: TUNING.look.fov, faceButtons: 'auto', ...PAD_DEFAULTS }
for (const [key, value] of Object.entries(DEFAULTS)) settings.data[key] ??= value
// The Controller page's Swap A/B and X/Y: on Auto, input.js asks which button is A on a controller that could have it either way.
if (!['auto', 'on', 'off'].includes(settings.data.faceButtons)) settings.data.faceButtons = 'auto'
input.setFaceButtons(settings.data.faceButtons)
moveGraphicsToQuality(settings.data)
// the kit's audio, able to move to a fresh session (Restart audio)
// once the sound has had to be restarted on this device, the next start uses the larger buffer too
const audio = new LiveAudio({ phone, safest: settings.data.audioSafe === true, open: (hint) => openSession(createAudio, settings, hint) })
audio.onReplace(() => {
  if (settings.data.audioSafe) return
  settings.data.audioSafe = true
  settings.save?.()
})
const sound = createSound(audio, phone)
const keepAudio = new AudioKeepAlive(audio, input) // a late window pause or a stopped context never leaves the game silent
world.rocketSound((pos) => sound.loop('rocket', pos)) // each rocket in flight roars until it bursts

// ---- the game object ----------------------------------------------------------------------------
const state = { screen: 'title', from: 'title', resumeTo: 'playing', mode: 'practice', howToFrom: 'title' }
const net = createNet({ minPlayers: 2, maxPlayers: 8 })
const debug = new URLSearchParams(location.search).has('debug')
const menuFeedback = new MenuFeedback()
const homeArt = new HomeArt()
const game = {
  version,
  frames: phone ? new FrameHistory() : null,
  ctx, fit, input, settings, audio, sound, world, net, state, debug,
  time: 0, // seconds since the page opened (drawn frames)
  resultsAt: -1, // game.time when the results screen opened (for its entrance)
  pauseButton: () => ({ x: W - fit.safe.right - 88, y: fit.safe.top + 32, w: 56, h: 56 }),
  tally: new Tally(), // medals for the results screen, from the host's kill events
  pings: new PingTracker() // your team's pings that are showing, from the host (match.pings)
}
const inside = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h
game.controls = new Controls({
  input,
  settings,
  canvas,
  capturing: () => state.screen === 'playing',
  canCapture: (pointer) => !inside(pointer, game.pauseButton()), // a click aims, except on the pause button
  onRelease: () => pause()
})
game.menus = createMenus({ settings, audio })
game.feedback = new Feedback(world)
game.match = new MatchSession(game)
game.player = new LocalPlayer(game)
game.events = new MatchEvents(game)
game.others = new OtherSoldiers(game)
game.camera = new CameraDirector(game)
const { controls, menus, match } = game
// A phone or tablet with only its touch screen waits for a controller (and a phone to be turned
// sideways) before the menus take input: screens/device-gate.js. Anywhere else it never shows.
game.gate = new DeviceGate({ inputs, input, fit, lock: lockOrientation })
// The window changed shape: the HUD's space, the 3D view and the one right-anchored menu follow.
fit.onResize(() => {
  setSpace(fit.w, fit.h)
  world.resize(W, H)
  const old = menus.results
  menus.results = resultsMenu()
  for (const it of menus.results.items) it.disabled = old.items.find((o) => o.id === it.id)?.disabled
  if (old.selected) menus.results.select(old.selected.id)
})

// ---- online -------------------------------------------------------------------------------------
const lobby = createLobby(net, input, { title: 'Livefire', accent: UI.accent, ink: UI.ink, quiet: UI.quiet, panel: 'rgba(10,15,24,0.82)' })
// Play online, in the menus' style (lobby-screen.js). The kit's lobby still runs PushPlay's automated
// two-player check (window.__kitNetTest), which relies on its auto quick-match and auto-start.
game.online = new LobbyScreen({ net, input, settings })
const kitNetTest = () => Boolean(window.__kitNetTest)
net.on('event', (e) => match.online && game.events.handle(e))
net.on('start', () => match.startOnline(game.online.matchChoice()))
net.on('leave', (id) => match.sim?.leave(id))
net.on('leader', () => state.screen === 'results' && offerRematch()) // the last leader left: the next one can rematch
net.on('end', () => match.backToLobby())
net.on('disconnect', () => match.backToLobby())

// The check presses Start and expects state.screen 'paused', and taps titleMenu's first item.
window.__game = {
  state, net, settings, TUNING, game,
  get titleMenu() { return menus.title },
  get pauseMenu() { return menus.pause },
  get pauseButton() { return game.pauseButton() },
  get session() { return match.session },
  get sim() { return match.sim },
  get me() { return game.player },
  get gate() { return game.gate.need }
}
if (debug) window.__world = world // for headless checks of effects
if (debug) window.__fx = game.feedback // trigger HUD feedback by hand (fx.fb)
if (debug) Object.defineProperty(window, '__audio', { get: () => ({ ...keepAudio.state(), ...Object.fromEntries(sound.diagnostics?.snapshot(performance.now() / 1000, audio, sound.clock, keepAudio.muted) ?? []) }) }) // a silent game? read this

input.onPause(() => {
  if (state.screen === 'playing' || state.screen === 'lobby') pause()
})

// ---- the screen flow ----------------------------------------------------------------------------
function pause() {
  if (state.screen !== 'playing' && state.screen !== 'lobby') return
  if (state.mode === 'online' || state.screen === 'lobby') net.setInput?.({})
  game.pauseStats = state.screen === 'playing' ? game.frames?.summary() : ''
  game.pauseDetails = game.pauseStats ? game.frames.breakdown(worldCanvas.width, worldCanvas.height) : ''
  state.resumeTo = state.screen
  menus.pause.select('resume')
  state.screen = 'paused'
  controls.useLookKeys(false)
  controls.release()
}
async function restartAudio() {
  if (!sound.clock || sound.clock.pending || input.paused || document.hidden) return
  game.audioResult = 'Restarting…'
  const running = await sound.clock.restart(audio, performance.now() / 1000, true)
  if (state.screen !== 'settings') return
  game.audioResult = running ? 'Restarted.' : 'The sound could not be started. Try again.'
  if (running && !input.paused && !document.hidden) audio.tone({ type: 'sine', freq: 660, gain: 0.12 })
}
function resume() {
  state.screen = state.resumeTo === 'lobby' ? 'lobby' : match.session ? 'playing' : 'title'
}
function openSettings(from) {
  game.audioResult = ''
  state.from = from
  state.screen = 'settings'
}
/**
 * How to play (screens/how-to.js): from the title or pause menu. It never opens by itself (owner,
 * 2026-12-13: the card popping up at the start of your first match was annoying).
 */
function openHowTo(from) {
  state.howToFrom = from
  state.screen = 'howto'
  controls.useLookKeys(false)
  controls.release()
}
function closeHowTo() {
  state.screen = state.howToFrom
  if (state.howToFrom === 'title') menus.title.select('howto')
  if (state.howToFrom === 'paused') menus.pause.select('howto')
}
function quitToTitle() {
  match.end()
  state.screen = 'title'
  controls.useLookKeys(false)
}
function startPractice() {
  menus.setup.saveTo(settings.data)
  settings.save?.()
  match.startPractice(menus.setup.choice())
}
function showResults() {
  if (state.screen !== 'results') game.resultsAt = -1
  state.screen = 'results'
  offerRematch()
  controls.release()
}
/** Online, the room's leader decides what comes next; everyone else goes back in when they rematch. */
function offerRematch() {
  const waits = state.mode === 'online' && !net.isLeader
  for (const it of menus.results.items) if (it.id === 'rematch' || it.id === 'setup') it.disabled = waits
  menus.results.select(waits ? 'title' : 'rematch')
}
/** Results → Change setup: Match setup with your saved choice (online, the room's leader only). */
function changeSetup() {
  if (state.mode === 'online') {
    if (!net.isLeader) return
    menus.setup = new MatchSetup({ saved: settings.data, layout: setupColumn() }) // the room's choice may be newer than this menu
  } else match.end()
  state.screen = 'setup'
  controls.useLookKeys(false)
}
/** The room's leader, Match setup's Start: remember the choice (the room's too) and rematch with it. */
function rematchWithSetup() {
  menus.setup.saveTo(settings.data)
  settings.save?.()
  game.online.reloadSetup()
  match.rematch(menus.setup.choice())
  if (net.hostedByServer) backToResults() // the server begins it: this copy follows from Results, as the others do
}
/** The room's leader, Match setup's Back: the match's Results again, on the match's own map. */
function backToResults() {
  match.useMap(match.mapName)
  world.setMode('match')
  state.screen = 'results'
}

/** One frame of the match for this copy. */
function playFrame(dt) {
  if (input.pointer.pressed && inside(input.pointer, game.pauseButton())) input.requestMenu()
  if (input.pressed('menu')) return pause()
  controls.useLookKeys(true)
  const m = match.view?.m
  if (!m || !match.mine) return
  if (m.map && m.map !== match.mapName) match.useMap(m.map)
  if (m.ph === 'results') return showResults()
  game.player.update(dt)
  game.others.update(dt)
}

let gated = false // the gate stood last frame: the press that lifts it doesn't also choose a menu item
function update(dt) {
  game.gate.update()
  if (game.gate.blocking && input.pointer.pressed) game.gate.tap()
  if (game.gate.blocking && state.screen === 'playing') pause() // turned upright mid-match: stop here, as a lost controller does
  const held = gated
  gated = game.gate.blocking
  if (!gated && !held) updateScreen(dt)
  menuFeedback.update(game)
  match.update(dt)
  net.update()
  if (match.session) for (const ping of game.pings.sync(match.pings, dt)) sound.play('ping', { enemy: ping.enemy })
  game.feedback.tick(dt, sound)
  game.player.tick(dt)
}

/** The screen showing takes its input: menus, the lobby, or the match. */
function updateScreen(dt) {
  switch (state.screen) {
    case 'title': {
      controls.useLookKeys(false)
      const choice = menus.title.update(input, dt)
      if (choice === 'practice') {
        state.screen = 'setup' // Play vs bots opens its setup; Start there begins the match
        world.setMap(menus.setup.choice().map) // the first map to load is the one it will show
      }
      if (choice === 'range') match.startRange()
      if (choice === 'play') {
        lobby.open()
        game.online.open()
        state.screen = 'lobby'
      }
      if (choice === 'settings') openSettings('title')
      if (choice === 'howto') openHowTo('title')
      break
    }
    case 'howto':
      // Any confirm or back closes it.
      if (input.pressed('a') || input.pressed('b') || input.pressed('menu') || input.pointer.pressed) closeHowTo()
      break
    case 'setup': {
      const choice = menus.setup.update(input, dt)
      world.setMap(menus.setup.choice().map) // preview the chosen map behind the menu (skipped if it's already showing)
      const online = state.mode === 'online' && match.session
      if (choice === 'start') online ? rematchWithSetup() : startPractice()
      if (choice === 'back') online ? backToResults() : (state.screen = 'title')
      break
    }
    case 'settings': {
      const choice = updateOptions(menus.settingsScreen.menu, input, dt)
      if (choice === 'back') {
        settings.save?.()
        state.screen = state.from
      } else if (choice === 'controls') state.screen = 'controls'
      else if (choice === 'restartAudio') void restartAudio()
      break
    }
    case 'controls': {
      const choice = updateOptions(menus.controls, input, dt)
      if (choice === 'back') {
        settings.save?.()
        state.screen = 'settings'
        menus.settingsScreen.menu.select('controls')
      } else if (choice === 'controller' || choice === 'reticle') state.screen = choice
      break
    }
    case 'controller':
      if (updateOptions(menus.controller, input, dt) === 'back') {
        settings.save?.()
        state.screen = 'controls'
        menus.controls.select('controller')
      }
      break
    case 'reticle': {
      const choice = menus.reticle.update(input, dt)
      if (choice === 'reset') resetReticle(menus.reticle)
      if (choice === 'back') {
        settings.save?.()
        state.screen = 'controls'
        menus.controls.select('reticle')
      }
      break
    }
    case 'lobby': {
      if (input.pressed('menu')) {
        pause()
        break
      }
      const result = kitNetTest() ? lobby.update() : game.online.update(dt)
      if (result === 'back') state.screen = 'title'
      break
    }
    case 'paused': {
      const choice = menus.pause.update(input, dt)
      if (choice === 'resume' || choice === 'back') resume()
      if (choice === 'settings') openSettings('paused')
      if (choice === 'howto') openHowTo('paused')
      if (choice === 'title') quitToTitle()
      break
    }
    case 'results': {
      if (match.followRematch()) break
      const choice = menus.results.update(input, dt)
      if (choice === 'rematch') match.rematch()
      if (choice === 'setup') changeSetup()
      if (choice === 'title') quitToTitle()
      break
    }
    case 'playing':
      playFrame(dt)
      break
  }
}

// ---- drawing ------------------------------------------------------------------------------------
/** Showing the match (in play, paused over it, its settings, or its results). */
function inMatch() {
  if (!match.session) return false
  const s = state.screen
  const overMatch = (s === 'paused' || (s === 'howto' && state.howToFrom === 'paused')) && state.resumeTo === 'playing'
  return s === 'playing' || s === 'results' || overMatch || (['settings', 'controls', 'reticle', 'controller'].includes(s) && state.from === 'paused')
}

function drawWorld(dt, elapsed) {
  game.time += dt
  world.setQuality(settings.data.quality)
  if (inMatch()) game.camera.frame(dt)
  else if (world.ready) world.setMode(atHome(state) ? 'idle' : 'backdrop')
  // Ignore menus, background tabs and orientation changes when tuning gameplay.
  world.render(dt, world.mode !== 'idle', elapsed)
}

function draw() {
  ctx.save()
  ctx.clearRect(0, 0, W, H)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const showingMatch = inMatch()
  const title = state.screen === 'title'
  const filter = !phone && !showingMatch && !title ? 'blur(5px)' : 'none'
  if (worldCanvas.style.filter !== filter) worldCanvas.style.filter = filter
  if (!showingMatch && atHome(state)) homeArt.draw(ctx, W, H)
  if (state.screen === 'results') {
    if (game.resultsAt < 0) game.resultsAt = game.time
    drawResults(ctx, { view: match.view, myId: match.myId, tally: game.tally, menu: menus.results, age: settings.data.reducedShake ? 2 : game.time - game.resultsAt, mode: MODES[match.view?.m?.md] ?? '', map: MAP_NAMES[match.view?.m?.map] ?? '', ts: settings.data.textScale ?? 1 })
    footer(game, [['a', 'Choose']])
  } else {
    if (showingMatch && state.screen !== 'paused' && state.screen !== 'howto') drawMatchHud(game) // the pause panel and the card cover the match: no ghost HUD under their text
    else if (!showingMatch) shade(ctx, W, H, title)
    ctx.save()
    menuFeedback.enter(game)
    drawScreen(game, showingMatch)
    ctx.restore()
  }
  if (state.screen === 'playing' && world.loading) {
    ctx.fillStyle = UI.dark
    ctx.fillRect(0, 0, W, H)
    ctx.fillStyle = UI.ink
    ctx.font = font(700, 48)
    ctx.fillText(match.mapName === 'range' ? 'SHOOTING RANGE' : match.map.name.toUpperCase(), W / 2, H / 2 - 28)
    ctx.fillStyle = UI.accent
    ctx.font = font(700, 20)
    ctx.fillText(world.loading.assets ? 'PREPARING ARENA' : 'LOADING', W / 2, H / 2 + 22)
    ctx.fillRect(W / 2 - 24 + 74 * Math.sin(game.time * 3), H / 2 + 50, 48, 3)
  }
  if (game.gate.blocking) drawGate(game)
  ctx.restore()
  if (debug && !window.__quiet) drawDebug() // __quiet: hide the readout for review captures
}

function drawDebug() {
  const b = game.player.body
  const m = match.view?.m
  const lines = [
    `screen ${state.screen}  mode ${input.mode}  ${state.mode}`,
    `fps ${fps.toFixed(0)}  active meshes ${world.drawCalls()}  dpr ${fit.dpr}  gfx ${world.tier?.() ?? '-'}${world.contextLosses ? `  ctx lost ${world.contextLosses}` : ''}`,
    `pos ${b.x.toFixed(1)} ${b.y.toFixed(1)} ${b.z.toFixed(1)}  speed ${b.speed.toFixed(1)}  ${b.ground ? 'ground' : 'air'}`,
    `round ${m?.rn ?? '-'} ${m?.ph ?? ''}  t ${(m?.t ?? 0).toFixed(1)}`,
    `net ${net.status}${net.isHost ? ' (host)' : ''}  players ${net.players.length}`
  ]
  ctx.save()
  ctx.font = '500 16px monospace'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillStyle = 'rgba(0,0,0,0.6)'
  ctx.fillRect(8, 8, 520, 116)
  ctx.fillStyle = '#9fe'
  lines.forEach((line, i) => ctx.fillText(line, 16, 16 + i * 20))
  ctx.restore()
}

// ---- the frame loop -----------------------------------------------------------------------------
let last = performance.now()
let fps = 60
function frame(now) {
  const elapsed = Math.max(0, (now - last) / 1000)
  const dt = Math.min(1 / 20, elapsed)
  const playing = state.screen === 'playing' && !world.loading && !document.hidden && !game.gate.blocking
  const measure = game.frames && playing && elapsed > 0 && elapsed <= 0.5
  if (game.frames && !playing) game.frames.count = 0
  const start = measure ? performance.now() : 0
  last = now
  fps += (1 / Math.max(elapsed, 1e-3) - fps) * 0.05
  input.update(dt)
  update(dt)
  sound.tick(now / 1000, !document.hidden && !input.paused, state.screen === 'playing' && !keepAudio.muted)
  keepAudio.tick(now / 1000)
  const updated = measure ? performance.now() : 0
  drawWorld(dt, playing ? elapsed : 0)
  const rendered = measure ? performance.now() : 0
  if (phone) setHudGlow(world.tier() === 'high')
  draw()
  if (measure && state.screen === 'playing') {
    game.frames.add(elapsed, updated - start, rendered - updated, performance.now() - rendered)
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
