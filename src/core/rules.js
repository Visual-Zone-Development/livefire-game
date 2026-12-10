// What kind of match is being played, and the numbers whoever set it up chose. Pure.
//
//   const rules = matchRules({ mode: 'tdm', scoreLimit: 40 })   → { mode, scoreLimit, timeLimit, respawn }
//   ruleRows('tdm')    the choices Match setup and the online room offer for a mode
//
// Breakout (the game's first mode): rounds of one life each; scoreLimit is rounds to win,
// timeLimit a round's clock. Team Deathmatch: one long round with respawns; scoreLimit is kills to
// win, timeLimit the match clock, respawn the seconds from dying to standing again.
import { TUNING } from './tuning.js'

export const MODES = { elimination: 'Breakout', tdm: 'Team Deathmatch' }
export const DEFAULT_MODE = 'elimination'

const DEFAULTS = {
  elimination: { scoreLimit: TUNING.round.winsNeeded, timeLimit: TUNING.round.liveTime, respawn: 0 },
  tdm: { scoreLimit: TUNING.tdm.killsToWin, timeLimit: TUNING.tdm.time, respawn: TUNING.tdm.respawn }
}

/** A mode you can play: anything else (an old save, a bad message) is the default mode. */
export const matchMode = (mode) => (Object.hasOwn(MODES, mode ?? '') ? mode : DEFAULT_MODE)

/** A whole set of rules from a partial choice: a missing or senseless number becomes the mode's default. */
export function matchRules({ mode, scoreLimit, timeLimit, respawn } = {}) {
  const m = matchMode(mode)
  const d = DEFAULTS[m]
  const num = (v, fallback, least) => (Number.isFinite(v) && v >= least ? v : fallback)
  return {
    mode: m,
    scoreLimit: Math.round(num(scoreLimit, d.scoreLimit, 1)),
    timeLimit: num(timeLimit, d.timeLimit, 10),
    respawn: m === 'tdm' ? num(respawn, d.respawn, 0.5) : 0
  }
}

const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const ROWS = {
  elimination: [
    { id: 'scoreLimit', label: 'Rounds to win', format: (v) => `${v}` },
    { id: 'timeLimit', label: 'Round time', format: clock }
  ],
  tdm: [
    { id: 'scoreLimit', label: 'Kills to win', format: (v) => `${v}` },
    { id: 'timeLimit', label: 'Time limit', format: clock },
    { id: 'respawn', label: 'Respawn', format: (v) => `${v} s` }
  ]
}

/** The rules a mode lets you choose: [{ id, label, value (the default), options: [{ value, label }] }]. */
export function ruleRows(mode) {
  const m = matchMode(mode)
  return ROWS[m].map((row) => ({ id: row.id, label: row.label, value: DEFAULTS[m][row.id], options: TUNING.options[m][row.id].map((value) => ({ value, label: row.format(value) })) }))
}

/** One line saying how a match is won, for the HUD and menus: "First to 25 kills". */
export function goalLine(mode, scoreLimit) {
  return `First to ${scoreLimit} ${mode === 'tdm' ? 'kills' : 'rounds'}`
}
