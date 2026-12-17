// pushplay runtime v56 — replaced by `update-runtime`; don't edit, extend from game.js.
//
// Controller, keyboard, mouse and touch input behind one API. Games run on handhelds and on
// Linux, Windows and Mac PCs, so every action has to work with each of them.
//
//   input.attach(canvas, 1280, 800)   // once; maps mouse/touch into the game's drawing space
//   input.update(dt)                  // once per frame, before reading anything
//   input.x, input.y                  // left stick / d-pad / WASD / arrows, -1..1
//   input.held('a'), input.pressed('a'), input.released('a')
//   input.navX, input.navY            // -1/0/1 steps with key repeat, for menus and grids
//
// Buttons: a b x y lb rb lt rt select start ls rs up down left right, plus the virtual `menu`
// (Start, Escape, P and the game's own on-screen pause button via input.requestMenu()).
// `b` is B / Backspace / right-click only, so B can be a gameplay action while Escape pauses.
// Keyboard: arrows/WASD move, Space/Enter = a, Backspace = b, Shift = x, F = y, Q/E = lb/rb,
// Z/C = lt/rt, Tab = select, Escape/P = menu. input.extendKeys({ KeyR: 'y' }) adds aliases.
// Never bind F10 or Start+Select: the launcher uses them to open its own menu.
//
// input.mode is 'gamepad' | 'keyboard' | 'mouse' | 'touch' (whatever the player used last), so
// prompts can say the right thing: input.label('a'), input.stickLabel(), input.dpadLabel().
// input.pads[i] has per-pad state for local multiplayer; the merged view above is the default.
// input.addPad(read) adds a pad that code feeds instead of the Gamepad API (a phone, through
// phone-pads.js): read() returns { connected, x, y, aimX, aimY, held } each update, and the pad joins
// input.pads and the merged view like a controller. input.onUpdate(fn) runs fn(dt) first in update().
// input.onPause(cb) fires when the launcher opens its overlay, the window loses focus or is
// hidden (a phone's screen locks, the app goes to the background), or every controller
// disconnects: pause the game there. input.onResume(cb) fires when the window is back (focused,
// visible, restored from the back/forward cache) or the launcher's overlay closes. They fire in
// the order these happen, once per time the window goes away, so the last one is the one that holds.
// input.paused is true while the launcher holds the game paused; a key, tap or controller press that
// reaches the game ends it too, since the launcher's menu keeps those from the game while it is open.
// input.inject({ x, y, buttons }) feeds this frame from on-screen controls (touch.js does this
// for its virtual stick and buttons); call it after input.update().
// `a` is the button labelled A. Some controllers can have it at the bottom or on the right and
// all give the same name: an 8BitDo in its Switch mode says "Pro Controller" whether it is printed
// with Xbox letters or Nintendo ones. The first time such a controller is used, a card over the
// game asks the player to press A (input.asking is true and onPause fires meanwhile); whichever
// face button they press becomes `a`, and the answer is kept in localStorage for that controller.
// input.pads[i].swapped says whether A/B and X/Y are read swapped. input.setFaceButtons('auto' |
// 'on' | 'off') is the player's say: 'auto' asks and remembers, 'on' swaps every controller, 'off'
// none. settings.js offers it as "Swap A/B and X/Y" when given input.

const BUTTONS = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'select', 'start', 'ls', 'rs', 'up', 'down', 'left', 'right']
const DEFAULT_KEYS = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Space: 'a',
  Enter: 'a',
  NumpadEnter: 'a',
  Backspace: 'b',
  ShiftLeft: 'x',
  ShiftRight: 'x',
  KeyF: 'y',
  KeyQ: 'lb',
  KeyE: 'rb',
  KeyZ: 'lt',
  KeyC: 'rt',
  Tab: 'select',
  Escape: 'menu',
  KeyP: 'menu'
}
const DEADZONE = 0.2
const FACE_BUTTONS = ['auto', 'on', 'off']
let faceButtons = 'auto'
const PADS_KEY = 'pushplay-pads-v1'

/**
 * True for a controller whose name can't say where its A is: a Nintendo-layout pad, or one that
 * passes as it (an 8BitDo in its Switch mode is a "Pro Controller" whatever letters it has).
 */
export function unsureOfA(id = '') {
  return /nintendo|pro controller|joy-?con|switch|057e|8bitdo/i.test(id)
}

/** What players said about their controllers, by name: 'swap' or 'keep'. */
const padMemory = {
  read() {
    try {
      const v = JSON.parse(globalThis.localStorage?.getItem(PADS_KEY) ?? '{}')
      return v && typeof v === 'object' ? v : {}
    } catch {
      return {}
    }
  },
  get(id) {
    return this.read()[id]
  },
  set(id, answer) {
    try {
      globalThis.localStorage?.setItem(PADS_KEY, JSON.stringify({ ...this.read(), [id]: answer }))
    } catch {
      /* private mode: asked again next time */
    }
  },
  clear() {
    try {
      globalThis.localStorage?.removeItem(PADS_KEY)
    } catch {
      /* nothing kept */
    }
  }
}
/** This session's answers too, for when localStorage can't keep them. */
const answered = new Map()

/** The "Press A" card: plain DOM over the game, so every game has it without drawing it. */
const askCard = {
  el: null,
  show(onSkip) {
    if (typeof document === 'undefined' || this.el) return
    const el = document.createElement('div')
    el.setAttribute('role', 'dialog')
    el.setAttribute('aria-live', 'assertive')
    el.style.cssText =
      'position:fixed;inset:0;z-index:2147483646;display:flex;align-items:center;justify-content:center;background:rgba(6,8,12,0.72);font-family:system-ui,sans-serif;color:#eef0f5;text-align:center'
    el.innerHTML =
      '<div style="background:#14171f;border:2px solid rgba(255,255,255,0.18);border-radius:18px;padding:5vmin 7vmin;max-width:80vw">' +
      '<div style="font-size:clamp(28px,7vmin,64px);font-weight:700;line-height:1.15">Press <span style="display:inline-block;min-width:1.3em;border-radius:50%;background:#3fbf5f;color:#fff">A</span> on your controller</div>' +
      '<div style="font-size:clamp(16px,3.2vmin,30px);opacity:0.75;margin-top:2.5vmin">So the game knows which button is A. It asks once for this controller.</div></div>'
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      e.stopPropagation()
      onSkip()
    })
    document.body?.appendChild(el)
    this.el = el
  },
  hide() {
    this.el?.remove()
    this.el = null
  }
}
/** The pad being asked about (its index in getGamepads), or null; armed once its buttons were all let go. */
let asking = null
let armed = false

/** Menu navigation repeat: first repeat after 380 ms, then every 110 ms. */
const NAV_FIRST_S = 0.38
const NAV_REPEAT_S = 0.11

const DIRECTIONS = { up: 'Up', down: 'Down', left: 'Left', right: 'Right' }
const LABELS = {
  gamepad: { a: 'A', b: 'B', x: 'X', y: 'Y', lb: 'LB', rb: 'RB', lt: 'LT', rt: 'RT', start: 'START', select: 'SELECT', menu: 'START', ls: 'L3', rs: 'R3', ...DIRECTIONS },
  keyboard: { a: 'Space', b: 'Backspace', x: 'Shift', y: 'F', lb: 'Q', rb: 'E', lt: 'Z', rt: 'C', start: 'P', select: 'Tab', menu: 'Esc', ls: 'Shift', rs: 'Ctrl', ...DIRECTIONS },
  touch: { a: 'Tap', b: 'Back', x: 'Tap', y: 'Tap', lb: 'Swipe left', rb: 'Swipe right', lt: 'Hold', rt: 'Hold', start: '≡', select: '≡', menu: '≡', ls: 'Drag', rs: 'Drag', ...DIRECTIONS }
}
LABELS.mouse = { ...LABELS.keyboard, a: 'Click', b: 'Right-click' }
const STICK_LABELS = { gamepad: 'Left stick', keyboard: 'WASD / Arrows', mouse: 'WASD / Arrows', touch: 'Drag' }
const DPAD_LABELS = { gamepad: 'D-pad', keyboard: 'Arrows', mouse: 'Arrows', touch: 'Swipe' }

const launcher = () => globalThis.pushplay
const keys = { ...DEFAULT_KEYS }
/** Physical keys held, by code, so releasing W while ArrowUp is held keeps moving. */
const codesDown = new Set()
/** Buttons pressed since the last update, so a tap shorter than a frame still counts. */
const tapped = new Set()
let menuRequested = false
let rightClick = false

let now = new Set()
let before = new Set()
let lastUpdate = 0
const nav = { x: { dir: 0, timer: 0 }, y: { dir: 0, timer: 0 } }
let connectedPads = 0

const pauseListeners = new Set()
const resumeListeners = new Set()
const pressListeners = new Set()
/** True from the window going away (blurred, hidden, frozen) until it is back: one pause per absence. */
let windowAway = false

function firePause() {
  for (const cb of pauseListeners) {
    try {
      cb()
    } catch (err) {
      console.error(err)
    }
  }
}
/**
 * blur and visibilitychange (or pagehide and freeze) usually arrive together: one pause for both.
 * It fires at once, never on a timer: a timer can run after the window is back (hidden tabs
 * throttle timers, a frozen page runs them on restore), and a pause after the resume would stick.
 */
function windowPause() {
  if (windowAway) return
  windowAway = true
  firePause()
}
function windowResume() {
  windowAway = false
  fireResume()
}
function fireResume() {
  for (const cb of resumeListeners) {
    try {
      cb()
    } catch (err) {
      console.error(err)
    }
  }
}

function step(axis, dir, dt) {
  const s = nav[axis]
  if (!dir) {
    s.dir = 0
    return 0
  }
  if (dir !== s.dir) {
    s.dir = dir
    s.timer = NAV_FIRST_S
    return dir
  }
  s.timer -= dt
  if (s.timer > 0) return 0
  s.timer = NAV_REPEAT_S
  return dir
}

/** Per-controller state, kept across frames so pressed() works per pad. read: a pad code feeds (addPad). */
function makePad(index, read = null) {
  let padNow = new Set()
  let padBefore = new Set()
  return {
    index,
    virtual: Boolean(read),
    connected: false,
    x: 0,
    y: 0,
    aimX: 0,
    aimY: 0,
    /** The controller's name, as the browser gives it. */
    id: '',
    /** True while A and B, and X and Y, are read swapped (see the header). */
    swapped: false,
    /** @internal Buttons still down from answering the card: kept from the game until let go. */
    _hush: false,
    held: (button) => padNow.has(button),
    pressed: (button) => padNow.has(button) && !padBefore.has(button),
    released: (button) => !padNow.has(button) && padBefore.has(button),
    /** @internal */
    _read(pad) {
      padBefore = padNow
      padNow = new Set()
      this.connected = Boolean(pad?.connected)
      this.x = this.y = this.aimX = this.aimY = 0
      if (!pad) return
      this.id = pad.id ?? ''
      const down = (i) => Boolean(pad.buttons[i]?.pressed || pad.buttons[i]?.value > 0.5)
      const any = pad.buttons.some((b, i) => BUTTONS[i] && (b.pressed || b.value > 0.5))
      if (faceButtons === 'auto' && unsureOfA(this.id)) {
        const said = answered.get(this.id) ?? padMemory.get(this.id)
        if (!said) {
          if (asking === null && any) {
            asking = this.index
            armed = false
            askCard.show(() => {
              answered.set(this.id, 'keep')
              asking = null
              askCard.hide()
            })
            firePause()
          }
          if (asking === this.index) {
            // The press that brought the card up doesn't answer it: wait for every button to be let go.
            if (!any) armed = true
            if (armed && (down(0) || down(1))) {
              const answer = down(1) ? 'swap' : 'keep'
              answered.set(this.id, answer)
              padMemory.set(this.id, answer)
              asking = null
              askCard.hide()
              this._hush = true
            }
            this.swapped = false
            return padNow
          }
          // Another controller waiting for its turn stays quiet while the card is up.
          if (asking !== null) return padNow
        }
        this.swapped = (answered.get(this.id) ?? padMemory.get(this.id)) === 'swap'
      } else {
        this.swapped = faceButtons === 'on'
      }
      if (this._hush) {
        if (any) return padNow
        this._hush = false
      }
      pad.buttons.forEach((b, i) => {
        // i ^ 1 swaps 0 with 1 (A, B) and 2 with 3 (X, Y).
        const name = this.swapped && i < 4 ? BUTTONS[i ^ 1] : BUTTONS[i]
        if (!(b.pressed || b.value > 0.5) || !name) return
        padNow.add(name)
        if (name === 'start') padNow.add('menu')
      })
      const [lx = 0, ly = 0, rx = 0, ry = 0] = pad.axes
      if (Math.hypot(lx, ly) > DEADZONE) {
        this.x = lx
        this.y = ly
      }
      if (Math.hypot(rx, ry) > DEADZONE) {
        this.aimX = rx
        this.aimY = ry
      }
      return padNow
    },
    /** @internal A pad code feeds: its state this frame, from read(). */
    _feed() {
      padBefore = padNow
      padNow = new Set()
      const s = read() ?? {}
      this.connected = Boolean(s.connected)
      this.x = this.y = this.aimX = this.aimY = 0
      if (!this.connected) return padNow
      for (const b of s.held ?? []) if (BUTTONS.includes(b) || b === 'menu') padNow.add(b)
      if (padNow.has('start')) padNow.add('menu')
      const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0)
      // No dead zone here: the feeder has its own (a phone's stick does; a slider must reach 0.05).
      ;[this.x, this.y, this.aimX, this.aimY] = [n(s.x), n(s.y), n(s.aimX), n(s.aimY)]
      return padNow
    }
  }
}
const updateListeners = new Set()

function initialMode() {
  const api = launcher()
  if (api?.inputMode) return api.inputMode
  let wantsPad = Boolean(api?.gamingMode)
  try {
    wantsPad ||= new URLSearchParams(globalThis.location?.search ?? '').get('input') === 'pad'
  } catch {
    /* no location */
  }
  return wantsPad ? 'gamepad' : 'keyboard'
}

export const input = {
  x: 0,
  y: 0,
  /** Right stick, for twin-stick games. */
  aimX: 0,
  aimY: 0,
  /** -1, 0 or 1 per axis, one step per press with key repeat while held. Use for menus and grids. */
  navX: 0,
  navY: 0,
  /** What the player last used: 'gamepad', 'keyboard', 'mouse' or 'touch'. */
  mode: initialMode(),
  get usingGamepad() {
    return this.mode === 'gamepad'
  },
  /** True inside the launcher's full-screen gaming mode (controller first, no window chrome). */
  gamingMode: Boolean(launcher()?.gamingMode),
  /** True while the launcher's overlay is open over the game. */
  paused: false,
  /** Per-controller state for local multiplayer: input.pads[0].pressed('a'). */
  pads: [makePad(0), makePad(1), makePad(2), makePad(3)],

  /**
   * The primary mouse button or first finger, in game coordinates: x, y, down (held),
   * pressed (went down this frame), released (came up this frame). active is false until used.
   */
  pointer: { x: 0, y: 0, down: false, pressed: false, released: false, active: false, type: 'mouse' },
  /** Every pointer currently touching or hovering, by pointerId: { id, x, y, down, type }. */
  pointers: new Map(),
  /**
   * The drawing space attach() was given (touch.js lays its controls out in it), and the canvas.
   * With fitCanvas({ fill: true }) it is the fit's live size, which follows the screen.
   */
  get space() {
    return liveSpace()
  },
  canvas: null,

  /**
   * Track the mouse and touch, converted into a w×h drawing space (1280×800 unless the game
   * draws at another size). Listens on the window, so drags that leave the canvas still end.
   */
  attach(canvas, w = 1280, h = 800) {
    attached.canvas = canvas
    attached.w = w
    attached.h = h
    this.canvas = canvas
    if (attached.listening) return
    attached.listening = true
    const place = (e, p) => {
      const r = attached.canvas.getBoundingClientRect()
      const space = liveSpace()
      p.x = ((e.clientX - r.left) / (r.width || 1)) * space.w
      p.y = ((e.clientY - r.top) / (r.height || 1)) * space.h
      p.type = e.pointerType || 'mouse'
    }
    const track = (e) => {
      let p = this.pointers.get(e.pointerId)
      if (!p) this.pointers.set(e.pointerId, (p = { id: e.pointerId, x: 0, y: 0, down: false, type: 'mouse' }))
      place(e, p)
      return p
    }
    const isPrimary = (e) => e.isPrimary !== false
    const useMode = (e, moved) => {
      if (e.pointerType === 'touch' || e.pointerType === 'pen') this.mode = 'touch'
      else if (moved) this.mode = 'mouse'
    }
    addEventListener('pointermove', (e) => {
      const p = track(e)
      if (isPrimary(e)) {
        place(e, this.pointer)
        this.pointer.active = true
      }
      useMode(e, e.movementX || e.movementY || p.type !== 'mouse')
    })
    addEventListener('pointerdown', (e) => {
      const p = track(e)
      p.down = true
      useMode(e, true)
      if (e.button === 2) {
        rightClick = true
        return
      }
      if (!isPrimary(e)) return
      place(e, this.pointer)
      this.pointer.active = true
      pointerDown = true
      pointerWentDown = true
    })
    const up = (e) => {
      const p = this.pointers.get(e.pointerId)
      if (p) {
        place(e, p)
        p.down = false
        if (e.pointerType !== 'mouse') this.pointers.delete(e.pointerId)
      }
      if (!isPrimary(e) || e.button === 2) return
      place(e, this.pointer)
      if (!pointerDown) return
      pointerDown = false
      pointerWentUp = true
    }
    addEventListener('pointerup', up)
    addEventListener('pointercancel', up)
    // Right-click is b (back), not the browser's menu.
    canvas.addEventListener('contextmenu', (e) => e.preventDefault())
    canvas.style.touchAction = 'none'
  },

  /** Call once per frame, first. dt in seconds (measured when omitted); drives navX/navY repeat. */
  update(dt) {
    const t = performance.now()
    if (dt === undefined) dt = lastUpdate ? Math.min(0.1, (t - lastUpdate) / 1000) : 1 / 60
    lastUpdate = t

    for (const fn of updateListeners) fn(dt)
    before = now
    now = new Set(tapped)
    tapped.clear()
    for (const code of codesDown) if (keys[code]) now.add(keys[code])
    if (rightClick) now.add('b')
    rightClick = false
    if (menuRequested) now.add('menu')
    menuRequested = false

    let x = 0
    let y = 0
    let aimX = 0
    let aimY = 0
    let connected = 0
    let controllerPress = false
    const pads = navigator.getGamepads?.() ?? []
    for (const state of this.pads) {
      const pad = state.virtual ? null : pads[state.index]
      const usable = state.virtual || (pad && pad.connected !== false && (pad.mapping === 'standard' || pad.mapping === ''))
      const buttons = state.virtual ? state._feed() : state._read(usable ? pad : null)
      if (!usable || (state.virtual && !state.connected)) continue
      connected++
      if (buttons.size) this.mode = 'gamepad'
      for (const b of buttons) {
        now.add(b)
        if (!state.virtual && state.pressed(b)) controllerPress = true
      }
      if (state.x || state.y) this.mode = 'gamepad'
      x += state.x
      y += state.y
      aimX += state.aimX
      aimY += state.aimY
    }
    if (connectedPads > 0 && connected === 0) firePause()
    connectedPads = connected
    if (controllerPress) launcherMenuGone()

    if (now.has('left')) x -= 1
    if (now.has('right')) x += 1
    if (now.has('up')) y -= 1
    if (now.has('down')) y += 1
    const len = Math.hypot(x, y)
    this.x = len > 1 ? x / len : x
    this.y = len > 1 ? y / len : y
    this.aimX = Math.max(-1, Math.min(1, aimX))
    this.aimY = Math.max(-1, Math.min(1, aimY))
    this.navX = step('x', x > 0.5 ? 1 : x < -0.5 ? -1 : 0, dt)
    this.navY = step('y', y > 0.5 ? 1 : y < -0.5 ? -1 : 0, dt)

    this.pointer.pressed = pointerWentDown
    this.pointer.released = pointerWentUp
    this.pointer.down = pointerDown
    pointerWentDown = pointerWentUp = false

    if (pressListeners.size) {
      for (const b of now) {
        if (before.has(b)) continue
        for (const cb of pressListeners) cb(b)
        break
      }
    }
  },

  held: (button) => now.has(button),
  pressed: (button) => now.has(button) && !before.has(button),
  released: (button) => !now.has(button) && before.has(button),

  /**
   * On-screen controls (touch.js): add a stick vector and held buttons to this frame, after
   * update(). The stick adds to x/y (clamped to the unit circle); buttons join held/pressed/
   * released like any other, so a game reads them the same way whatever the player holds.
   */
  inject({ x = 0, y = 0, buttons = [] } = {}) {
    if (x || y) {
      const sx = this.x + x
      const sy = this.y + y
      const len = Math.hypot(sx, sy)
      this.x = len > 1 ? sx / len : sx
      this.y = len > 1 ? sy / len : sy
    }
    for (const b of buttons) {
      if (!now.has(b) && !before.has(b)) for (const cb of pressListeners) cb(b)
      now.add(b)
    }
  },

  /** The game's own on-screen pause button was tapped: counts as one press of `menu`. */
  requestMenu() {
    menuRequested = true
  },

  /** 'auto' (the default), 'on' or 'off': see the header. */
  get faceButtons() {
    return faceButtons
  },
  /** True while the "Press A" card is up (see the header). */
  get asking() {
    return asking !== null
  },
  /** Back to 'auto' from another choice forgets every controller, so each is asked again. */
  setFaceButtons(mode) {
    if (!FACE_BUTTONS.includes(mode)) throw new Error(`setFaceButtons takes ${FACE_BUTTONS.map((m) => `'${m}'`).join(', ')}, not ${JSON.stringify(mode)}`)
    if (mode === 'auto' && faceButtons !== 'auto') {
      padMemory.clear()
      answered.clear()
    }
    if (mode !== 'auto' && asking !== null) {
      asking = null
      askCard.hide()
    }
    faceButtons = mode
  },

  /** Extra key bindings, by KeyboardEvent.code: input.extendKeys({ KeyR: 'y', KeyX: 'b' }). */
  extendKeys(map) {
    Object.assign(keys, map)
  },

  /** Text for a button in the current mode, e.g. `Press ${input.label('a')} to start`. */
  label(button) {
    return LABELS[this.mode]?.[button] ?? LABELS.keyboard[button] ?? button.toUpperCase()
  },
  stickLabel() {
    return STICK_LABELS[this.mode] ?? STICK_LABELS.keyboard
  },
  dpadLabel() {
    return DPAD_LABELS[this.mode] ?? DPAD_LABELS.keyboard
  },

  /**
   * A pad fed by code rather than the Gamepad API (phone-pads.js adds one per phone). read() returns
   * { connected, x, y, aimX, aimY, held: ['a', …] } and is called once per update(); the pad is in
   * input.pads (local multiplayer) and in the merged input.x / held() like any controller.
   */
  addPad(read) {
    const pad = makePad(this.pads.length, read)
    this.pads.push(pad)
    return pad
  },
  removePad(pad) {
    const i = this.pads.indexOf(pad)
    if (i >= 0 && pad.virtual) this.pads.splice(i, 1)
  },
  /** A controller the game was using went away (a phone locked or lost Wi-Fi): fires onPause. */
  padLost() {
    firePause()
  },
  /** fn(dt) runs at the start of every update(), before any device is read. */
  onUpdate(fn) {
    updateListeners.add(fn)
    return () => updateListeners.delete(fn)
  },

  /** Pause the game when this fires (launcher overlay, window hidden or unfocused, pads gone). */
  onPause(cb) {
    pauseListeners.add(cb)
    return () => pauseListeners.delete(cb)
  },
  /** The launcher's overlay closed or the window came back. Don't auto-resume gameplay; refresh timers. */
  onResume(cb) {
    resumeListeners.add(cb)
    return () => resumeListeners.delete(cb)
  },
  /** Any button newly pressed from any device (audio unlock uses it). */
  onAnyPress(cb) {
    pressListeners.add(cb)
    return () => pressListeners.delete(cb)
  }
}

const attached = { canvas: null, w: 1280, h: 800, listening: false }

/** attach()'s space, or the fit's current size when the canvas fills the screen (fit.js fill). */
function liveSpace() {
  const fit = attached.canvas?.__fit
  return fit?.fill ? { w: fit.w, h: fit.h } : { w: attached.w, h: attached.h }
}
let pointerDown = false
// Went down / came up since the last update: a quick click or tap can do both between frames.
let pointerWentDown = false
let pointerWentUp = false

addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return
  const button = keys[e.code]
  if (!button) return
  if (!e.repeat) {
    codesDown.add(e.code)
    tapped.add(button)
  }
  input.mode = 'keyboard'
  e.preventDefault()
})
addEventListener('keyup', (e) => codesDown.delete(e.code))
addEventListener('blur', () => {
  codesDown.clear()
  windowPause()
})
addEventListener('focus', windowResume)
document.addEventListener('visibilitychange', () => (document.hidden ? windowPause() : windowResume()))
// Phones: the screen locks or the app is sent to the background. Most browsers fire
// visibilitychange too; these are the ones that don't, or that fire first.
addEventListener('pagehide', windowPause)
document.addEventListener('freeze', windowPause)
// And their way back: a page restored from the back/forward cache, or unfrozen in place.
addEventListener('pageshow', (e) => {
  if (e.persisted) windowResume()
})
document.addEventListener('resume', windowResume)

// The launcher's overlay (pause menu) and its events, when running inside it.
const api = launcher()
api?.onPause?.(() => {
  input.paused = true
  firePause()
})
api?.onResume?.(() => {
  input.paused = false
  fireResume()
})
addEventListener('pushplay:pause', () => {
  input.paused = true
  firePause()
})
addEventListener('pushplay:resume', () => {
  input.paused = false
  fireResume()
})
// The launcher's menu (and the mobile app's) swallows keys and taps and hides the controllers while it
// is open, so a press that reaches the game means it has closed, even if its resume never arrived.
// A phone's press (addPad) doesn't count: phones reach the game past the menu.
function launcherMenuGone() {
  if (!input.paused) return
  input.paused = false
  fireResume()
}
addEventListener('keydown', launcherMenuGone)
addEventListener('pointerdown', launcherMenuGone)
