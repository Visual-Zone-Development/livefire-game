// How to play: the controls card. It opens by itself the first time you start a match (once, saved
// as settings.data.seenHowTo) and from "How to play" on the title and pause menus. It lists the
// bindings of the device in use right now, so it changes as soon as you pick up another one.
// Pure: no DOM, no kit runtime (screens.js draws it, game.js opens and closes it).
//
//   howToRows()                     [{ button, action }] in reading order, two columns
//   cardDevice(input.mode)          'gamepad' | 'mouse' | 'keyboard' (touch reads the controller card)
//   moveLookLabel('move', device)   the name of the stick / keys that move and look
//   rowLabel(button, mode, name)    the name on a row's chip for the input in use
//   firstRunDue(settings.data)      true until the card has been dismissed once

/**
 * Each row is a button the kit's prompts can draw (a, b, x, y, lb, rb, lt, rt, ls, select, menu, and
 * this game's ping),
 * or 'move' / 'look' for the sticks (named per device by moveLookLabel). The easy-to-miss moves,
 * slide, clamber, the Longshot's second zoom and holding Reload to pick up, say so on their row.
 * Pinging is on its own button (d-pad up, T, middle click), so it has a row too.
 */
export const HOW_TO_ROWS = [
  { button: 'move', action: 'Move' },
  { button: 'look', action: 'Look' },
  { button: 'rt', action: 'Fire' },
  { button: 'lt', action: 'Zoom · twice on the Longshot' },
  { button: 'a', action: 'Jump · at a ledge, clamber up' },
  { button: 'ls', action: 'Sprint' },
  { button: 'b', action: 'Crouch · while sprinting, slide' },
  { button: 'lb', action: 'Throw a grenade' },
  { button: 'rb', action: 'Melee' },
  { button: 'x', action: 'Reload · hold over a gun to pick it up' },
  { button: 'y', action: 'Switch weapon' },
  { button: 'ping', action: 'Ping a spot or an enemy' },
  { button: 'select', action: 'Scoreboard' },
  { button: 'menu', action: 'Pause' }
]

export const howToRows = () => HOW_TO_ROWS

const MOVE_LOOK = {
  gamepad: { move: 'Left stick', look: 'Right stick' },
  mouse: { move: 'WASD', look: 'Mouse' },
  keyboard: { move: 'WASD', look: 'Arrow keys' }
}

/** The card for the input in use. Matches can't be played by touch, so a phone sees the controller card. */
export function cardDevice(mode) {
  if (mode === 'mouse' || mode === 'keyboard') return mode
  return 'gamepad'
}

// A phone has no buttons of its own to name, so its controller card uses a controller's.
const PAD = { a: 'A', b: 'B', x: 'X', y: 'Y', lb: 'LB', rb: 'RB', lt: 'LT', rt: 'RT', ls: 'L3', ping: 'D-pad up', select: 'SELECT', menu: 'START' }

/** What moves and looks on this device, or null for an ordinary button. */
export function moveLookLabel(button, device) {
  return MOVE_LOOK[cardDevice(device)][button] ?? null
}

/**
 * The name on a row's chip: the sticks by device, and otherwise the game's own name for the button
 * (buttonName, controls.label), except on touch, which shows the controller's.
 */
export function rowLabel(button, mode, buttonName) {
  return moveLookLabel(button, mode) ?? (mode === 'touch' ? PAD[button] ?? button.toUpperCase() : buttonName(button))
}

/** The card opens by itself at the start of a match until it has been dismissed once. */
export function firstRunDue(data) {
  return !data?.seenHowTo
}
