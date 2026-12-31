// Which maps a match can be played on, and what each is for. Kept apart from maps.js (which imports
// the plans' JSON) so tests can read it without the bundler.
//
// Every map is marked with the game types it plays (one or several, the first being what it was laid
// out for) and how many players it suits, counting both teams and the bots that fill them. Match
// setup offers a map only for its game types, and team sizes only within its players.
//
//   MAP_INFO.atrium → { name: 'Atrium', modes: ['elimination', 'tdm'], players: [6, 8] }
//   mapsFor('elimination')      → ['bastion', 'atrium', 'drillyard']    the first is the one the mode turns to
//   mapPlays('bastion', 'tdm')  → false
//   teamSizes('atrium')         → [3, 4]
//   mapTag('atrium')            → '6–8 players'
//
// Bastion, Atrium and Drillyard are offered. Relay and Grid (owner, 5 Dec 2026) and Circuit (owner, 21 Dec 2026)
// are hidden for now: they stay in MAPS, with their plans, themes and bakes, so they come back by
// adding them here. Circuit's line was { name: 'Circuit', modes: ['tdm'], players: [4, 8] }, first in tdm.
export const MAP_INFO = {
  bastion: { name: 'Bastion', modes: ['elimination'], players: [4, 8] },
  atrium: { name: 'Atrium', modes: ['elimination', 'tdm'], players: [6, 8] },
  drillyard: { name: 'Drillyard', modes: ['elimination', 'tdm'], players: [6, 8] }
}
export const MAP_NAMES = Object.fromEntries(Object.entries(MAP_INFO).map(([id, info]) => [id, info.name]))
/** The map matches start on unless one is chosen (Practice setup). */
export const DEFAULT_MAP = 'bastion'
/** The team sizes the game has: 2 v 2 to 4 v 4. */
export const TEAM_SIZES = [2, 3, 4]

/** A map you can pick for a match: a saved name that's no longer offered falls back to the default. */
export function matchMap(name) {
  return Object.hasOwn(MAP_INFO, name ?? '') ? name : DEFAULT_MAP
}

/** The maps that play a game type, the one laid out for it first. */
export function mapsFor(mode) {
  const maps = Object.keys(MAP_INFO).filter((id) => MAP_INFO[id].modes.includes(mode))
  return maps.sort((a, b) => MAP_INFO[a].modes.indexOf(mode) - MAP_INFO[b].modes.indexOf(mode))
}

export function mapPlays(map, mode) {
  return !!MAP_INFO[map]?.modes.includes(mode)
}

/** The team sizes a map suits: those whose two teams are within its players. */
export function teamSizes(map) {
  const [min, max] = MAP_INFO[map]?.players ?? [0, Infinity]
  return TEAM_SIZES.filter((size) => size * 2 >= min && size * 2 <= max)
}

/** "6–8 players", or "8 players" when a map takes one size only. */
export function mapTag(map) {
  const [min, max] = MAP_INFO[map].players
  return min === max ? `${min} players` : `${min}–${max} players`
}
