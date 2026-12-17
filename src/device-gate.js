// pushplay runtime v55 — replaced by `update-runtime`; don't edit, extend from game.js.
//
// The device gate: a game that doesn't play by touch can still play on a phone or a tablet once a
// controller is paired. On a device with only its touch screen, the gate stands in front of the game
// until it has one of the game's inputs: a phone held upright is asked to turn sideways first (for a
// game laid out sideways), then the player is asked to pair a controller and press any button. A
// keyboard or mouse used on the device lifts it too, for a game that lists them. On a Steam Deck, a
// PC or a TV it never shows.
//
//   import { createDeviceGate } from './device-gate.js'
//   const gate = createDeviceGate(input, fit, { inputs: ['gamepad', 'keyboard', 'mouse'] })   // the manifest's "inputs"
//   each frame:   input.update(dt)
//                 gate.update()
//                 if (gate.blocking) { if (state.screen === 'playing') pause() }   // turned upright mid-game
//                 else updateTheGame(dt)                                          // menus and play only when it stands down
//   draw last:    gate.draw(ctx)          // draws nothing unless gate.blocking
//
// List "touch" in inputs and the gate only ever asks a phone to turn (a touch game plays without a
// controller). A controller that disconnects already pauses the game (input.onPause); the gate then
// comes back over the pause menu until one is paired again.
//
//   gate.need          null, 'turn' or 'controller': what the device still needs
//   gate.blocking      true while it stands, and for the one frame after it lifts, so the press that
//                      lifted it doesn't also choose a menu item
//   gate.device        { touchOnly, phone }: what it found (the launcher's window.pushplay.device.kind wins)
//
// Options:
//   inputs        what the game plays with: pushplay.json's "inputs" (required)
//   orientation   how the game is laid out: 'landscape' (default: any 1280×800 or 1280×720 game),
//                 'portrait' or 'any' (never asks to turn)
//   title         the game's name, for the turn card's line ("<title> plays with the phone held sideways")
//   accent, ink, quiet, panel, font    the card's look (font is a family, e.g. "'Rajdhani', system-ui")
//
// A tap on the card in a phone's own browser goes full screen and locks the screen sideways (a
// browser allows both only from a tap). Inside the launcher or the app the game never touches the
// screen's orientation.
//
// The rule itself is gateFor(); probeDevice() says what the device is. Both are exported for tests.

import { lockOrientation } from './fit.js'

/** A phone's short side is under this many CSS px; a small tablet's is 600 or more. */
export const PHONE_SHORT_SIDE = 600

/**
 * What the device still needs before the game can be played, or null when nothing.
 * touchOnly: a touch screen and no mouse or trackpad; phone: that device is phone-sized;
 * portrait: taller than wide; pad: a controller is connected; keys: a keyboard or mouse was used.
 */
export function gateFor({ inputs = [], orientation = 'landscape', touchOnly = false, phone = false, portrait = false, pad = false, keys = false } = {}) {
  if (!touchOnly) return null
  if (phone && portrait && orientation === 'landscape') return 'turn'
  if (inputs.includes('touch')) return null
  if (pad && (inputs.includes('gamepad') || inputs.includes('phones'))) return null
  if (keys && (inputs.includes('keyboard') || inputs.includes('mouse'))) return null
  return 'controller'
}

/** What the device is: the launcher's or the app's word when it gives one, else the browser's. */
export function probeDevice(env = globalThis) {
  const kind = env.pushplay?.device?.kind
  if (kind === 'phone') return { touchOnly: true, phone: true }
  if (kind === 'tablet') return { touchOnly: true, phone: false }
  if (kind) return { touchOnly: false, phone: false } // a TV, a handheld, a PC
  const media = (q) => Boolean(env.matchMedia?.(q)?.matches)
  const touchOnly = (env.navigator?.maxTouchPoints ?? 0) > 0 && !media('(any-pointer: fine)') && !media('(any-hover: hover)')
  const s = env.screen ?? {}
  const short = Math.min(s.width || Infinity, s.height || Infinity)
  return { touchOnly, phone: touchOnly && short < PHONE_SHORT_SIDE }
}

export function createDeviceGate(input, fit, options = {}) {
  const o = { orientation: 'landscape', title: 'This game', accent: '#ff6a3d', ink: '#f4f6fa', quiet: '#b9c4d2', panel: 'rgba(12,16,26,0.92)', font: 'system-ui, sans-serif', env: globalThis, ...options }
  if (!Array.isArray(o.inputs)) throw new Error('createDeviceGate needs { inputs }: the game\'s "inputs" from pushplay.json')
  const env = o.env
  let lifted = false
  const gate = {
    device: probeDevice(env),
    need: null,
    blocking: false,
    /** A keyboard key or a moving mouse has been seen on this page. */
    keys: false,

    update() {
      const was = gate.need !== null
      const pad = input.pads.some((p) => p.connected)
      const portrait = (fit?.orientation ?? (env.innerHeight > env.innerWidth ? 'portrait' : 'landscape')) === 'portrait'
      gate.need = gateFor({ inputs: o.inputs, orientation: o.orientation, ...gate.device, portrait, pad, keys: gate.keys })
      lifted = was && gate.need === null
      gate.blocking = gate.need !== null || lifted
      if (gate.need && input.pointer.pressed) fullScreen()
      return gate.blocking
    },

    draw(ctx) {
      if (!gate.need) return
      const { w, h } = input.space
      const turn = gate.need === 'turn'
      const title = turn ? 'Turn your phone sideways' : 'Connect a controller'
      const lines = turn
        ? [`${o.title} plays with the phone held sideways`]
        : [`Pair a Bluetooth controller with this ${gate.device.phone ? 'phone' : 'tablet'},`, 'then press any button on it', ...(o.inputs.includes('keyboard') ? ['A keyboard works too'] : [])]
      ctx.save()
      ctx.fillStyle = 'rgba(5,8,14,0.88)'
      ctx.fillRect(0, 0, w, h)
      // An upright phone's space is narrow and tall: draw bigger there, so the card reads the same.
      const k = h > w ? Math.min(1.8, h / w) : 1
      ctx.translate(w / 2, h / 2)
      ctx.scale(k, k)
      const cw = Math.min(780, w / k - 64)
      const ch = 300 + lines.length * 44
      const top = -ch / 2
      ctx.fillStyle = o.panel
      roundRect(ctx, -cw / 2, top, cw, ch, 18)
      ctx.fill()
      ctx.fillStyle = o.accent
      ctx.fillRect(-cw / 2, top + 18, 8, ch - 36)
      ctx.strokeStyle = o.ink
      ctx.lineWidth = 6
      ctx.lineJoin = 'round'
      const t = performance.now() / 1000
      if (turn) turnMark(ctx, 0, top + 96, t, o)
      else padMark(ctx, 0, top + 96, t, o)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = o.ink
      let size = 52
      ctx.font = `700 ${size}px ${o.font}`
      while (size > 32 && ctx.measureText(title).width > cw - 72) ctx.font = `700 ${(size -= 2)}px ${o.font}`
      ctx.fillText(title, 0, top + 196)
      ctx.font = `500 32px ${o.font}`
      ctx.fillStyle = o.quiet
      lines.forEach((line, i) => ctx.fillText(line, 0, top + 256 + i * 44))
      ctx.restore()
    }
  }

  if (gate.device.touchOnly) {
    env.addEventListener?.('keydown', () => (gate.keys = true))
    env.addEventListener?.('pointermove', (e) => {
      if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) gate.keys = true
    })
  }

  /** In a phone's own browser: full screen, then the screen locked the way the game is laid out. */
  function fullScreen() {
    if (env.pushplay || !gate.device.phone || o.orientation === 'any') return
    const doc = env.document
    const root = doc?.documentElement
    if (!root?.requestFullscreen || doc.fullscreenElement) return lockOrientation(o.orientation)
    root.requestFullscreen({ navigationUI: 'hide' }).then(() => lockOrientation(o.orientation), () => {})
  }

  return gate
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/** A phone outline turning from upright to sideways, with an arrow round it. */
function turnMark(ctx, x, y, time, o) {
  const t = (Math.sin(time * 2.2) + 1) / 2
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate((-t * Math.PI) / 2)
  roundRect(ctx, -24, -40, 48, 80, 9)
  ctx.stroke()
  ctx.restore()
  ctx.save()
  ctx.strokeStyle = o.accent
  ctx.fillStyle = o.accent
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
function padMark(ctx, x, y, time, o) {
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
  ;[[48, -12], [60, 0], [48, 12], [36, 0]].forEach(([bx, by], i) => {
    ctx.beginPath()
    ctx.arc(bx, by, 5.5, 0, Math.PI * 2)
    ctx.fillStyle = i === lit ? o.accent : o.ink
    ctx.fill()
  })
  ctx.restore()
}
