// The online room's match setup, shared with everyone in the room (net.state.su, wire.js). The host
// writes its choice while the room is open and again when it starts or rematches with a new one, so
// guests see the mode, map, teams and bots before the match, and every copy starts with the same map.
//
//   net.state.su = setupRow(choice)        host: choice is MatchSetup.choice() ({ mode, map, size, skill, rules })
//   const choice = setupFrom(net.view.su)  anyone: the same choice back, or null before the host has sent one
//   const [what, how] = setupLines(choice) "Breakout · Bastion · 4 v 4", "First to 5 rounds · Normal bots"
//   clockLine(choice)                      "Time limit 5:00 · Respawn 3 s"
import { MODES, matchMode, matchRules, ruleRows, goalLine } from './rules.js'
import { MAP_INFO, matchMap, mapsFor, mapPlays, teamSizes } from './map-names.js'
import { BOT_SKILL } from './tuning.js'

const SKILL_NAMES = { easy: 'Easy', normal: 'Normal', hard: 'Hard' }
const DEFAULT_SKILL = 'normal'

/** The choice in short keys:  md mode · map · n team size · sk bot skill · lim score to win · tl time limit · rsp respawn. */
export function setupRow({ mode, map, size, skill, rules }) {
  return { md: mode, map, n: size, sk: skill, lim: rules.scoreLimit, tl: rules.timeLimit, rsp: rules.respawn }
}

/**
 * A shared row back into a choice. Anything missing or senseless becomes what Match setup itself would
 * pick (a map that plays the mode, a team size the map takes, the mode's default rules); null with no row.
 */
export function setupFrom(row) {
  if (!row || typeof row !== 'object') return null
  const mode = matchMode(row.md)
  let map = matchMap(row.map)
  if (!mapPlays(map, mode)) map = mapsFor(mode)[0]
  const sizes = teamSizes(map)
  const size = sizes.includes(row.n) ? row.n : sizes.at(-1)
  const skill = Object.hasOwn(BOT_SKILL, row.sk ?? '') ? row.sk : DEFAULT_SKILL
  return { mode, map, size, skill, rules: matchRules({ mode, scoreLimit: row.lim, timeLimit: row.tl, respawn: row.rsp }) }
}

/** Two short lines for the room screen: what is played, and how it's won and who fills the places. */
export function setupLines({ mode, map, size, skill, rules }) {
  return [`${MODES[mode]} · ${MAP_INFO[map].name} · ${size} v ${size}`, `${goalLine(mode, rules.scoreLimit)} · ${SKILL_NAMES[skill] ?? skill} bots`]
}

/** The clock and the respawn wait in words, for whoever isn't choosing: "Time limit 5:00 · Respawn 3 s". */
export function clockLine({ mode, rules }) {
  return ruleRows(mode)
    .filter((row) => row.id !== 'scoreLimit')
    .map((row) => `${row.label} ${row.options.find((o) => o.value === rules[row.id])?.label ?? `${rules[row.id]} s`}`)
    .join(' · ')
}
