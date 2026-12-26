// The screens outside the match (title, match setup, settings, controls, lobby, pause, how to play), drawn on the
// 2D canvas over the 3D scene in the cover-art style (hud/ui.js).
//
//   drawScreen(game, inMatch)
import { drawPrompts } from '../prompts.js'
import { font, W, H } from '../hud/canvas.js'
import { UI, header, drawMenu, drawTabs, panel, brand } from '../hud/ui.js'
import { LEFT, SETUP_TOP, TITLE_DESC } from './menus.js'
import { optionDetails } from './option-details.js'
import { presetHint } from './presets.js'
import { drawSetupPanel } from './setup-panel.js'
import { drawReticlePreview, previewBox } from './reticle-preview.js'
import { reticleLook } from '../hud/reticles.js'
import { howToRows, cardDevice, rowLabel } from './how-to.js'

const SETUP_PANEL_MAX = 900 // px: match setup's map panel stops growing here on a wide screen
const SETUP_PANEL = { x: 580, right: 80, bottom: 104 } // px: its box, from the edges (above the button hints); its top is the menu's

export function footer({ ctx, input, fit, controls, state: { screen } }, pairs, note = '') {
  const y = H - fit.safe.bottom - 38
  ctx.save()
  ctx.fillStyle = UI.line
  ctx.fillRect(LEFT, y - 36, W - 2 * LEFT, 1)
  const pad = input.mode === 'gamepad'
  const keys = {
    mode: input.mode,
    label: (b) => (b === 'nav' ? (pad ? 'D-pad ↕' : '↑ ↓') : b === 'left' ? (pad ? 'D-pad ↔' : '← →') : b === 'x' ? controls.label(b) : input.label(b)) // X is R here, not the kit's Shift
  }
  const hints = input.mode === 'touch' || screen === 'howto' ? pairs : [['nav', 'Navigate'], ...pairs]
  drawPrompts(ctx, keys, hints, { x: LEFT, y, size: 21, align: 'left', font: font(600, 20), color: UI.ink, gap: 27 })
  ctx.textAlign = 'right'
  ctx.font = font(700, 17)
  ctx.letterSpacing = '2px'
  ctx.fillStyle = UI.quiet
  ctx.fillText(note, W - LEFT, y)
  ctx.restore()
}

export function drawScreen(game, inMatch) {
  const { ctx, menus, state } = game
  const prompts = (pairs, note) => footer(game, pairs, note)
  const dimMatch = () => {
    if (!inMatch) return
    ctx.fillStyle = 'rgba(7,11,19,0.82)'
    ctx.fillRect(0, 0, W, H)
  }
  switch (state.screen) {
    case 'title':
      brand(ctx, LEFT, 60, '4 v 4   Arena shooter', true)
      ctx.save()
      ctx.font = 'italic 900 98px Arial, sans-serif'
      ctx.fillStyle = UI.ink
      ctx.letterSpacing = '-3px'
      ctx.textAlign = 'left'
      ctx.fillText('LIVEFIRE', LEFT - 4, 172, 480)
      ctx.restore()
      drawMenu(ctx, menus.title, { desc: TITLE_DESC })
      prompts([['a', 'Choose']], game.version ? 'V ' + game.version : '')
      break
    case 'setup': {
      const online = state.mode === 'online' && game.match.session
      header(ctx, LEFT, 72, { eyebrow: online ? 'Rematch · Room ' + game.net.room : 'Play vs bots', title: 'Match setup', size: 60 })
      drawTabs(ctx, menus.setup.tabRects(), menus.setup.preset)
      drawMenu(ctx, menus.setup.menu, { font: font(700, 23), groups: { mode: 'Match', scoreLimit: 'Rules' } })
      const P = SETUP_PANEL
      const w = Math.min(SETUP_PANEL_MAX, W - P.right - P.x)
      drawSetupPanel(ctx, {
        mapName: menus.setup.choice().map,
        x: W - P.right - w,
        y: SETUP_TOP,
        w,
        h: H - game.fit.safe.bottom - P.bottom - SETUP_TOP
      })
      prompts(
        [
          ...presetHint(game.input),
          ['left', 'Adjust'],
          ['a', 'Choose'],
          ['b', 'Back']
        ],
        online ? '' : 'RED TEAM'
      )
      break
    }
    case 'settings':
    case 'controls':
    case 'controller': {
      dimMatch()
      const settings = state.screen === 'settings'
      const menu = settings ? menus.settingsScreen.menu : menus[state.screen]
      const eyebrow = settings ? (inMatch ? 'Paused' : 'Options') : state.screen === 'controls' ? 'Settings' : 'Controls'
      header(ctx, LEFT, settings ? 108 : 72, { eyebrow, title: state.screen, size: settings ? 66 : 60 })
      drawMenu(ctx, menu, { font: font(700, 23), sliders: true, groups: settings ? { master: 'Audio', reducedShake: 'Display & comfort' } : {} })
      optionDetails(ctx, menu.selected, game.audioResult)
      prompts([
        ['left', 'Adjust'],
        ['a', 'Choose'],
        ['b', 'Back']
      ])
      break
    }
    case 'reticle':
      dimMatch()
      header(ctx, LEFT, 72, { eyebrow: 'Controls', title: 'Reticle', size: 60 })
      drawMenu(ctx, menus.reticle, { font: font(700, 23) })
      drawReticlePreview(ctx, { look: reticleLook(game.settings.data), ...previewBox(W, H, game.fit.safe.bottom) })
      prompts([['left', 'Adjust'], ['a', 'Choose'], ['b', 'Back']])
      break
    case 'lobby':
      game.online.draw(ctx, W, H, { left: LEFT, prompts })
      break
    case 'howto':
      drawHowTo(game, inMatch)
      break
    case 'paused': {
      ctx.fillStyle = 'rgba(7,11,19,0.35)'
      ctx.fillRect(0, 0, W, H)
      const shadow = ctx.createLinearGradient(0, 0, 850, 0)
      shadow.addColorStop(0, '#060e1afb')
      shadow.addColorStop(0.63, '#060e1adb')
      shadow.addColorStop(1, '#060e1a00')
      ctx.fillStyle = shadow
      ctx.fillRect(0, 0, W, H)
      const online = state.mode === 'online' && state.resumeTo === 'playing'
      header(ctx, LEFT, 170, {
        eyebrow: online ? 'Online match' : 'Practice',
        title: 'Paused',
        sub: online ? 'The match goes on until you resume' : '',
        size: 84
      })
      drawMenu(ctx, menus.pause)
      if (game.pauseDetails) {
        ctx.save()
        ctx.font = font(600, 22)
        ctx.textAlign = 'right'
        ctx.fillStyle = UI.ink
        ctx.shadowColor = UI.dark
        ctx.shadowBlur = 4
        ctx.fillText(game.pauseDetails, W - LEFT, H - game.fit.safe.bottom - 104, W - 2 * LEFT)
        ctx.restore()
      }
      prompts([
        ['a', 'Choose'],
        ['b', 'Resume']
      ], game.pauseStats)
      break
    }
  }
}

/**
 * How to play: a glass card in the middle of the screen, two columns of button chips (the kit's
 * prompt glyphs, named for this game's keys) for the device in use this frame. Placed from the
 * centre and the bottom safe edge, so it reads the same at 1280×800 and 16:9.
 */
function drawHowTo(game, inMatch) {
  const { ctx, input, fit, controls, state } = game
  ctx.fillStyle = inMatch ? 'rgba(7,11,19,0.72)' : 'rgba(7,11,19,0.55)'
  ctx.fillRect(0, 0, W, H)
  const device = cardDevice(input.mode)
  // drawPrompts reads labels off the input it's given: the game's key names, the sticks by device.
  const names = { mode: device, label: (b) => rowLabel(b, input.mode, (button) => controls.label(button)) }
  const rows = howToRows()
  const perColumn = Math.ceil(rows.length / 2)
  const rowH = 52
  const cardW = 1080
  const cardH = 170 + perColumn * rowH
  const x = (W - cardW) / 2
  const y = Math.max(fit.safe.top + 16, (H - cardH) / 2 - 24)
  panel(ctx, x, y, cardW, cardH, { fill: 'rgba(10,15,24,0.86)' })
  const heading = { gamepad: 'Controller', mouse: 'Keyboard and mouse', keyboard: 'Keyboard' }[device]
  header(ctx, x + 48, y + 78, { eyebrow: 'How to play', title: heading, size: 44 })
  const colW = (cardW - 96) / 2
  rows.forEach((row, i) => {
    const col = Math.floor(i / perColumn)
    const line = i % perColumn
    drawPrompts(ctx, names, [[row.button, row.action]], {
      x: x + 48 + col * colW,
      y: y + 164 + line * rowH,
      size: 22,
      align: 'left',
      font: font(600, 22),
      color: UI.ink
    })
  })
  footer(game, [['a', 'Back']])
}

/**
 * The device gate (screens/device-gate.js) over everything: turn the phone sideways, or connect a
 * controller. Drawn from the centre and scaled up when the screen is upright, where the space is
 * 1280 wide and very tall, so it reads the same on a phone held either way.
 */
export function drawGate(game) {
  const { ctx, gate } = game
  const turn = gate.need === 'turn'
  const lists = (i) => gate.inputs.includes(i)
  const device = gate.device.phone ? 'phone' : 'tablet'
  const title = turn ? 'Turn your phone sideways' : 'Connect a controller'
  const lines = turn
    ? ['Livefire plays with the phone held sideways']
    : [
        `Pair a Bluetooth controller with this ${device},`,
        'then press any button on it',
        ...(lists('keyboard') ? ['A keyboard and mouse work too'] : [])
      ]
  ctx.save()
  ctx.fillStyle = 'rgba(7,11,19,0.9)'
  ctx.fillRect(0, 0, W, H)
  const k = H > W ? Math.min(1.8, H / W) : 1
  ctx.translate(W / 2, H / 2)
  ctx.scale(k, k)
  const w = Math.min(760, W / k - 64)
  const h = 300 + lines.length * 40
  panel(ctx, -w / 2, -h / 2, w, h, { fill: 'rgba(10,15,24,0.82)' })
  ctx.fillStyle = UI.accent
  ctx.fillRect(-w / 2, -h / 2, 8, h)
  const top = -h / 2
  ctx.strokeStyle = UI.ink
  ctx.fillStyle = UI.ink
  ctx.lineWidth = 6
  ctx.lineJoin = 'round'
  if (turn) drawTurnMark(ctx, 0, top + 96, game.time)
  else drawPadMark(ctx, 0, top + 96, game.time)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.letterSpacing = '2px'
  let size = 52
  ctx.font = font(700, size)
  while (size > 28 && ctx.measureText(title.toUpperCase()).width > w - 72) ctx.font = font(700, (size -= 2))
  ctx.fillText(title.toUpperCase(), 0, top + 196)
  ctx.font = font(600, 30)
  ctx.letterSpacing = '0px'
  ctx.fillStyle = UI.quiet
  lines.forEach((line, i) => ctx.fillText(line, 0, top + 256 + i * 40))
  ctx.restore()
}

/** A phone outline turning from upright to sideways, with an arrow round it. */
function drawTurnMark(ctx, x, y, time) {
  const t = (Math.sin(time * 2.2) + 1) / 2
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate((-t * Math.PI) / 2)
  ctx.beginPath()
  ctx.roundRect(-24, -40, 48, 80, 9)
  ctx.stroke()
  ctx.restore()
  ctx.save()
  ctx.strokeStyle = UI.accent
  ctx.fillStyle = UI.accent
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.arc(x, y, 62, -Math.PI * 0.95, -Math.PI * 0.55)
  ctx.stroke()
  const a = -Math.PI * 0.55
  const ax = x + Math.cos(a) * 62
  const ay = y + Math.sin(a) * 62
  ctx.beginPath()
  ctx.moveTo(ax + 12, ay + 2)
  ctx.lineTo(ax - 6, ay - 12)
  ctx.lineTo(ax - 4, ay + 12)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

/** A controller outline whose face buttons light in turn, as if waiting for a press. */
function drawPadMark(ctx, x, y, time) {
  ctx.save()
  ctx.translate(x, y)
  ctx.beginPath()
  ctx.moveTo(-46, -26)
  ctx.lineTo(46, -26)
  ctx.quadraticCurveTo(76, -26, 84, 10)
  ctx.quadraticCurveTo(92, 46, 68, 46)
  ctx.quadraticCurveTo(54, 46, 40, 24)
  ctx.lineTo(-40, 24)
  ctx.quadraticCurveTo(-54, 46, -68, 46)
  ctx.quadraticCurveTo(-92, 46, -84, 10)
  ctx.quadraticCurveTo(-76, -26, -46, -26)
  ctx.closePath()
  ctx.stroke()
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.moveTo(-60, 0)
  ctx.lineTo(-36, 0)
  ctx.moveTo(-48, -12)
  ctx.lineTo(-48, 12)
  ctx.stroke()
  const lit = Math.floor(time * 3) % 4
  ;[
    [48, -12],
    [60, 0],
    [48, 12],
    [36, 0]
  ].forEach(([bx, by], i) => {
    ctx.beginPath()
    ctx.arc(bx, by, 5.5, 0, Math.PI * 2)
    ctx.fillStyle = i === lit ? UI.accent : UI.ink
    ctx.fill()
  })
  ctx.restore()
}
