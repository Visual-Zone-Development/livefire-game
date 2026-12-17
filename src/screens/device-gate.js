// The device gate: on a phone or tablet with only its touch screen, a game that doesn't play by touch
// asks for a controller (or a keyboard) before it takes input, and a phone held upright is asked to
// turn sideways first. Nothing changes on a Deck, a PC or a TV: the gate only stands where the
// device has none of the game's inputs.
//
// It is written to move into the kit's runtime as it is (see DESIGN.md → Phones): the rule is the
// pure gateFor(), the browser side is DeviceGate, and the drawing stays with each game
// (screens/screens.js → drawGate here).
//
//   const gate = new DeviceGate({ inputs: manifest.inputs, input, fit })
//   gate.update()            each frame after input.update(); then gate.blocking / gate.need
//   gate.tap()               a tap on the gate: full screen and a landscape lock in a phone browser

/** A phone's short side is under this many CSS px (a small tablet's is 600 or more). */
export const PHONE_SHORT_SIDE = 600

/**
 * What the device still needs before the game can be played, or null when nothing:
 * 'turn' (a phone held upright, for a game laid out sideways) or 'controller' (a touch-only device,
 * and the game doesn't play by touch).
 *
 *   inputs       what the game plays with (pushplay.json's "inputs")
 *   orientation  how the game is laid out: 'landscape' (any 1280×800 game), 'portrait' or 'any'
 *   touchOnly    the device has a touch screen and no mouse or trackpad
 *   phone        that touch-only device is phone-sized
 *   portrait     the screen is taller than it is wide
 *   pad          a controller is connected now
 *   keys         a keyboard or a mouse has been used on this page
 */
export function gateFor({ inputs = [], orientation = 'landscape', touchOnly = false, phone = false, portrait = false, pad = false, keys = false } = {}) {
  if (!touchOnly) return null
  if (phone && portrait && orientation === 'landscape') return 'turn'
  if (inputs.includes('touch')) return null
  if (pad && inputs.includes('gamepad')) return null
  if (keys && (inputs.includes('keyboard') || inputs.includes('mouse'))) return null
  return 'controller'
}

/** What the device is, from the launcher or the app when it says, else from the browser. */
export function probeDevice(env = globalThis) {
  const kind = env.pushplay?.device?.kind
  if (kind === 'phone') return { touchOnly: true, phone: true }
  if (kind === 'tablet') return { touchOnly: true, phone: false }
  if (kind) return { touchOnly: false, phone: false } // a TV, a handheld, a PC: never gated
  const media = (q) => Boolean(env.matchMedia?.(q)?.matches)
  const touchOnly = (env.navigator?.maxTouchPoints ?? 0) > 0 && !media('(any-pointer: fine)') && !media('(any-hover: hover)')
  const s = env.screen ?? {}
  const short = Math.min(s.width || Infinity, s.height || Infinity)
  return { touchOnly, phone: touchOnly && short < PHONE_SHORT_SIDE }
}

export class DeviceGate {
  /**
   * inputs: the game's "inputs"; input / fit: the kit's; orientation as in gateFor;
   * lock(orientation): the kit's lockOrientation (fit.js), called after a tap goes full screen.
   */
  constructor({ inputs, input, fit, orientation = 'landscape', lock = () => {}, env = globalThis }) {
    this.inputs = inputs
    this.input = input
    this.fit = fit
    this.orientation = orientation
    this.lock = lock
    this.env = env
    this.device = probeDevice(env)
    /** A keyboard key or a mouse has been used on this page (they stay with the game once seen). */
    this.keys = false
    /** What the device needs now: null, 'turn' or 'controller'. */
    this.need = null
    if (this.device.touchOnly) {
      env.addEventListener?.('keydown', () => (this.keys = true))
      env.addEventListener?.('pointermove', (e) => {
        if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) this.keys = true
      })
    }
  }

  /** True while the game should take no input but the gate's own. */
  get blocking() {
    return this.need !== null
  }

  /** Each frame, after input.update(). */
  update() {
    const pad = this.input.pads.some((p) => p.connected)
    const portrait = this.fit.orientation === 'portrait'
    this.need = gateFor({ inputs: this.inputs, orientation: this.orientation, ...this.device, portrait, pad, keys: this.keys })
  }

  /**
   * A tap on the gate, in a phone's own browser: go full screen and lock the screen sideways, which
   * browsers allow only from a tap. Inside the launcher or the app the game leaves the screen alone.
   */
  tap() {
    const env = this.env
    if (env.pushplay || !this.device.phone || this.orientation === 'any') return
    const root = env.document?.documentElement
    if (!root?.requestFullscreen || env.document.fullscreenElement) return this.lock(this.orientation)
    root.requestFullscreen({ navigationUI: 'hide' }).then(() => this.lock(this.orientation), () => {})
  }
}
