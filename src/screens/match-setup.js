// The rows that set a match up: the mode, the map, the team size, the bots' skill and the mode's own
// rules (rounds or kills to win, the clock, the respawn wait). Play vs bots and the online room's
// host both use it. The Map row offers the maps marked for the mode, and the Teams row the sizes the
// map is marked for (map-names.js); the rule rows are the mode's. So the menu is rebuilt when the mode
// or the map changes.
//
//   const setup = new MatchSetup({ saved: settings.data, layout, first: { id: 'start', label: 'Start' } })
//   const choice = setup.update(input, dt)     the first or last row's id, 'back', or null (first: null leaves it out)
//   setup.menu                                 the kit menu to draw
//   setup.choice()                             → { mode, map, size, skill, rules }
//   setup.saveTo(settings.data)                remember it for next time
//   setup.mapNote()                            what the chosen map is marked for, to show above the rows
import { createMenu } from '../menu.js'
import { MODES, matchMode, matchRules, ruleRows, goalLine } from '../core/rules.js'
import { MAP_INFO, matchMap, mapsFor, mapPlays, teamSizes, mapTag } from '../core/map-names.js'

const SKILLS = [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }, { value: 'hard', label: 'Hard' }]
const options = (names) => Object.entries(names).map(([value, label]) => ({ value, label }))
const oneOf = (list, value, fallback) => (list.some((o) => o.value === value) ? value : fallback)

export class MatchSetup {
  constructor({ saved = {}, layout = {}, first = { id: 'start', label: 'Start' }, last = { id: 'back', label: 'Back' } }) {
    this.layout = layout
    this.first = first
    this.last = last
    this.skill = oneOf(SKILLS, saved.skill, 'normal')
    this.#load(saved.custom ?? saved) // custom: your own setup, saved behind a ready-made match by 0.65 to 0.67.0
    this.menu = null
    this.rebuild = false // the mode or map changed: build the menu again after this frame's update
    this.#build()
  }

  /** Take on a saved mode, map, size and rules; anything missing or senseless becomes a default. */
  #load(saved) {
    this.mode = matchMode(saved.mode)
    this.map = matchMap(saved.map)
    this.size = saved.size
    // Each mode keeps its own rules, so switching mode and back loses nothing.
    this.rules = Object.fromEntries(Object.keys(MODES).map((mode) => [mode, Object.fromEntries(ruleRows(mode).map((row) => [row.id, oneOf(row.options, saved.rules?.[mode]?.[row.id], row.value)]))]))
    this.#fit()
  }

  /** Keep the map to one marked for the mode, and the teams to a size marked for the map. */
  #fit() {
    if (!mapPlays(this.map, this.mode)) this.map = mapsFor(this.mode)[0]
    const sizes = teamSizes(this.map)
    if (!sizes.includes(this.size)) this.size = sizes.at(-1)
  }

  #build() {
    const keep = this.menu?.selected?.id
    const set = (key) => (v) => { this[key] = v }
    this.menu = createMenu(
      [
        this.first && { ...this.first }, // first, so one more press is a match with your last settings
        { id: 'mode', label: 'Mode', type: 'choice', value: this.mode, options: options(MODES), onChange: (v) => this.#setMode(v) },
        { id: 'map', label: 'Map', type: 'choice', value: this.map, options: mapsFor(this.mode).map((id) => ({ value: id, label: `${MAP_INFO[id].name} · ${mapTag(id)}` })), onChange: (v) => this.#setMap(v) },
        { id: 'size', label: 'Teams', type: 'choice', value: this.size, options: teamSizes(this.map).map((n) => ({ value: n, label: `${n} v ${n}` })), onChange: set('size') },
        { id: 'skill', label: 'Bots', type: 'choice', value: this.skill, options: SKILLS, onChange: set('skill') },
        ...ruleRows(this.mode).map((row) => ({ ...row, type: 'choice', value: this.rules[this.mode][row.id], onChange: (v) => this.#setRule(row.id, v) })),
        { ...this.last }
      ].filter(Boolean),
      this.layout
    )
    if (this.layout.look) this.menu.place({ look: this.layout.look })
    if (keep) this.menu.select(keep)
  }

  /** A new mode brings its own rule rows and its own maps: you stay on yours if it plays the mode. */
  #setMode(mode) {
    this.mode = mode
    this.#fit()
    this.rebuild = true
  }

  /** A new map brings the team sizes it's marked for. */
  #setMap(map) {
    this.map = map
    this.#fit()
    this.rebuild = true
  }

  #setRule(id, value) {
    this.rules[this.mode][id] = value
  }

  /** Once a frame: the first or last row's id when chosen, 'back', or null. */
  update(input, dt) {
    const choice = this.menu.update(input, dt)
    if (this.rebuild) {
      this.rebuild = false
      this.#build()
    }
    return choice
  }

  choice() {
    return { mode: this.mode, map: this.map, size: this.size, skill: this.skill, rules: matchRules({ mode: this.mode, ...this.rules[this.mode] }) }
  }

  saveTo(data) {
    Object.assign(data, { mode: this.mode, map: this.map, size: this.size, skill: this.skill, rules: structuredClone(this.rules), custom: null })
  }

  /** The chosen mode's name. */
  modeName() {
    return MODES[this.mode]
  }

  /** What the chosen map is marked for: "Atrium: Breakout, Team Deathmatch · 6–8 players". */
  mapNote() {
    const info = MAP_INFO[this.map]
    return `${info.name}: ${info.modes.map((mode) => MODES[mode]).join(', ')} · ${mapTag(this.map)}`
  }

  /** One line for whoever isn't choosing: "Team Deathmatch · Atrium · 4 v 4 · First to 40 kills". */
  summary() {
    const { mode, map, size, rules } = this.choice()
    return `${MODES[mode]} · ${MAP_INFO[map].name} · ${size} v ${size} · ${goalLine(mode, rules.scoreLimit)}`
  }
}
