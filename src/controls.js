// This game's controls on top of the kit's input (input.js, which stays untouched): extra keys, the
// button names shown in prompts, mouse look with pointer lock, and controller rumble.
//
//   const controls = new Controls({ input, settings, canvas, onRelease })
//   controls.takeMouse()      → [dx, dy] pixels moved since the last call (only while captured)
//   controls.fire, .zoom      mouse buttons held while captured
//   controls.takePing()       whether Ping was pressed since the last call (middle mouse, T, d-pad up)
//   controls.takeSwap()       whether the mouse wheel asked for the other gun since the last call
//   controls.label('x')       the name of a button for the input in use ('R', 'Click', or a glyph)

// On top of the kit's defaults: Shift sprint, Ctrl / C crouch-slide, Q grenade, V (or the kit's E) melee,
// R reload (hold to pick up), F / 1 / 2 or the mouse wheel swap, J fire and K zoom for keyboard-only play.
// Ping is not a kit button: on a controller it is the d-pad's up, which the kit also gives to W, so
// it is read from the pads alone; on a keyboard it is T, and middle mouse while the mouse is captured.
import { TUNING } from './core/tuning.js'

const KEYS = { ShiftLeft: 'ls', ShiftRight: 'ls', ControlLeft: 'b', ControlRight: 'b', KeyC: 'b', KeyQ: 'lb', KeyG: 'lb', KeyV: 'rb', KeyR: 'x', KeyF: 'y', Digit1: 'y', Digit2: 'y', KeyJ: 'rt', KeyK: 'lt', KeyZ: 'lt' }
// In a match the arrow keys look around; in menus they move.
const LOOK_KEYS = { ArrowUp: 'lookU', ArrowDown: 'lookD', ArrowLeft: 'lookL', ArrowRight: 'lookR' }
const MOVE_KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }
// Button names for this game's keys (the kit's own labels for a controller).
const KB = { a: 'Space', b: 'Ctrl', x: 'R', y: 'F', lb: 'Q', rb: 'V', lt: 'K', rt: 'J', ls: 'Shift', rs: 'E', select: 'Tab', menu: 'Esc', ping: 'T' }
const MOUSE = { ...KB, rt: 'Click', lt: 'Right-click', ping: 'Middle-click' }
const PING_KEY = 'KeyT'

/** What a mouse button going down or up changes: left is fire, right is zoom, the others nothing. */
export const mouseButton = (button, down) => (button === 0 ? { fire: down } : button === 2 ? { zoom: down } : {})

/**
 * The mouse wheel swaps guns: one swap per flick. A trackpad or a free-spinning wheel sends a burst of
 * wheel events, and with two guns a second swap would undo the first, so a burst is one swap until
 * the wheel has been still for `gap` seconds. Either direction swaps (there are only two guns).
 */
export class WheelSwap {
  constructor(gap) {
    this.gap = gap
    this.last = -Infinity // seconds: the last wheel event
  }
  /** A wheel event that moved dy at t seconds: does it swap? */
  wheel(dy, t) {
    if (!dy) return false
    const fresh = t - this.last >= this.gap
    this.last = t
    return fresh
  }
}

export class Controls {
  /**
   * capturing(): whether mouse buttons belong to the match right now (playing).
   * canCapture(pointer): whether a click there should capture the mouse (not on the pause button).
   * onRelease(): the mouse was let go mid-match (Esc while captured): pause.
   */
  constructor({ input, settings, canvas, capturing, canCapture, onRelease }) {
    Object.assign(this, { input, settings, canvas })
    this.lookKeys = false
    this.fire = false
    this.zoom = false
    this.pinged = false // Ping was pressed (key or middle mouse) since takePing() last looked
    this.swapped = false // the mouse wheel asked for the other gun since takeSwap() last looked
    this.wheelSwap = new WheelSwap(TUNING.look.wheelGap)
    this.dx = 0
    this.dy = 0
    input.extendKeys(KEYS)

    addEventListener('mousemove', (e) => {
      if (!this.locked) return
      this.dx += e.movementX || 0
      this.dy += e.movementY || 0
    })
    // While the mouse is captured, its buttons are fire, zoom and (middle) ping only. They are read from mousedown
    // and mouseup, which fire once for each button. Pointer events don't: with one button already
    // held (zoom), pressing or letting go of another sends no pointerdown or pointerup, only a
    // pointermove, so a scoped shot was never seen (owner, 2026-12-06: "the sniper doesn't shoot
    // when zoomed in").
    addEventListener('mousedown', (e) => {
      if (!this.locked || !capturing()) return
      Object.assign(this, mouseButton(e.button, true))
      if (e.button === 1) {
        this.pinged = true // middle click: ping
        e.preventDefault() // no auto-scroll
      }
    }, true)
    addEventListener('mouseup', (e) => Object.assign(this, mouseButton(e.button, false)), true)
    // …and the kit must not see them (it treats right-click as Back).
    for (const type of ['pointerdown', 'pointerup']) {
      addEventListener(type, (e) => {
        if (this.locked && (type === 'pointerup' || capturing())) e.stopImmediatePropagation()
      }, true)
    }
    addEventListener('keydown', (e) => {
      if (e.code === PING_KEY && !e.repeat && capturing()) this.pinged = true
    })
    // The wheel swaps guns while the mouse is captured (and doesn't scroll the page or reach the kit).
    addEventListener('wheel', (e) => {
      if (!this.locked || !capturing()) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (this.wheelSwap.wheel(e.deltaY || e.deltaX, e.timeStamp / 1000)) this.swapped = true
    }, { capture: true, passive: false })
    canvas.addEventListener('click', () => {
      if (capturing() && !this.locked && input.mode !== 'touch' && canCapture(input.pointer)) canvas.requestPointerLock?.()?.catch?.(() => {})
    })
    document.addEventListener('pointerlockchange', () => {
      // Esc while captured releases the mouse before the page sees the key: treat that as pause.
      if (!this.locked && capturing()) onRelease()
      this.fire = this.zoom = false
    })
  }

  /** Was Ping pressed since the last call? Middle mouse or T, or up on any controller's d-pad. */
  takePing() {
    const pressed = this.pinged || this.input.pads.some((pad) => pad.pressed('up'))
    this.pinged = false
    return pressed
  }

  /** Did the mouse wheel ask for the other gun since the last call? */
  takeSwap() {
    const swapped = this.swapped
    this.swapped = false
    return swapped
  }

  get locked() {
    return document.pointerLockElement === this.canvas
  }
  release() {
    if (this.locked) document.exitPointerLock?.()
  }

  /** Mouse movement since the last call, in pixels; resets it. */
  takeMouse() {
    const d = [this.dx, this.dy]
    this.dx = this.dy = 0
    return d
  }

  /** Arrow keys look (in a match) or move (in menus). */
  useLookKeys(on) {
    if (on === this.lookKeys) return
    this.lookKeys = on
    this.input.extendKeys(on ? LOOK_KEYS : MOVE_KEYS)
  }

  /** What to call a button in a prompt, for the input in use right now. */
  label(button) {
    const input = this.input
    if (button === 'ping' && input.mode === 'gamepad') return `${input.dpadLabel()} up`
    if (input.mode === 'gamepad' || input.mode === 'touch') return input.label(button)
    const names = input.mode === 'mouse' || this.locked ? MOUSE : KB
    return names[button] ?? input.label(button)
  }

  /** Controller rumble (Gamepad API), when a controller is in use and rumble is switched on. */
  rumble(strong, weak, ms, lowPriority = false) {
    if (this.input.mode !== 'gamepad' || this.settings.data.rumble === false) return
    // playEffect replaces the current pulse. A light trigger tap shouldn't
    // erase the shield break or blast that just landed.
    const now = performance.now()
    if (lowPriority && now < this.pulseUntil) return
    if (now < this.heavyPulseUntil && strong < 0.8) return
    for (const pad of navigator.getGamepads?.() ?? []) {
      const a = pad?.vibrationActuator
      if (!a?.playEffect) continue
      this.pulseUntil = now + ms
      if (strong >= 0.8) this.heavyPulseUntil = now + ms
      a.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {})
      return
    }
  }
}
