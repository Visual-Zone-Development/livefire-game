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
//   setup.preset                               the tab it's on: a preset's id, or 'custom' (presets.js)
//   setup.setPreset(id)                        go to a tab; X steps through them, and a click or tap picks one
//   setup.tabRects()                           where the tabs are, to draw them (layout.tabs: { x, y, w, h, gap })
//   setup.mapNote()                            what the chosen map is marked for, to show above the rows
import { createMenu } from '../menu.js'
import { MODES, matchMode, matchRules, ruleRows, goalLine } from '../core/rules.js'
import { CUSTOM, PRESETS, TABS, isPreset } from './presets.js'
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
    this.#load(saved)
    // Back on the preset you left it on, if the saved match still is that preset.
    const preset = PRESETS.find((p) => p.id === saved.preset)
    this.preset = preset && isPreset(preset, this.choice()) ? preset.id : CUSTOM
    this.custom = this.preset === CUSTOM ? null : saved.custom ?? null // your own setup, kept while a preset is on
    this.menu = null
    this.rebuild = false // the mode or map changed: build the menu again after this frame's update
    this.pressedTab = null // the tab a click or tap started on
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

  #own() {
    return { mode: this.mode, map: this.map, size: this.size, rules: structuredClone(this.rules) }
  }

  /** Go to a tab. Leaving Custom keeps your own setup, and coming back to it brings it back. */
  setPreset(id) {
    if (id === this.preset || !TABS.some((t) => t.id === id)) return
    if (this.preset === CUSTOM) this.custom = this.#own()
    this.preset = id
    const preset = PRESETS.find((p) => p.id === id)
    if (preset) this.#load({ ...preset, rules: { ...this.custom?.rules, [preset.mode]: preset.rules } })
    else {
      this.#load(this.custom ?? {})
      this.custom = null
    }
    this.#build()
  }

  /** The next tab along, round to the first. */
  nextPreset() {
    this.setPreset(TABS[(TABS.findIndex((t) => t.id === this.preset) + 1) % TABS.length].id)
  }

  /** A row was changed by hand: from here it's your own setup, starting from the preset. */
  #changed() {
    this.preset = CUSTOM
    this.custom = null
  }

  tabRects() {
    const { x, y, w, h, gap } = this.layout.tabs ?? {}
    return this.layout.tabs ? TABS.map((t, i) => ({ ...t, x: x + i * (w + gap), y, w, h })) : []
  }

  /** The tab a click or tap began and ended on, or null. */
  #tapped(p) {
    if (!p?.active) return null
    const over = this.tabRects().find((r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h)?.id ?? null
    if (p.pressed) this.pressedTab = over
    if (!p.released) return null
    const from = this.pressedTab
    this.pressedTab = null
    return over === from ? over : null
  }

  /** Keep the map to one marked for the mode, and the teams to a size marked for the map. */
  #fit() {
    if (!mapPlays(this.map, this.mode)) this.map = mapsFor(this.mode)[0]
    const sizes = teamSizes(this.map)
    if (!sizes.includes(this.size)) this.size = sizes.at(-1)
  }

  #build() {
    const keep = this.menu?.selected?.id
    const set = (key) => (v) => {
      this[key] = v
      if (key === 'size') this.#changed()
    }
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
    this.#changed()
    this.#fit()
    this.rebuild = true
  }

  /** A new map brings the team sizes it's marked for. */
  #setMap(map) {
    this.map = map
    this.#changed()
    this.#fit()
    this.rebuild = true
  }

  #setRule(id, value) {
    this.rules[this.mode][id] = value
    this.#changed()
  }

  /** Once a frame: the first or last row's id when chosen, 'back', or null. */
  update(input, dt) {
    const tab = this.#tapped(input.pointer)
    if (tab) this.setPreset(tab)
    else if (input.pressed('x')) this.nextPreset()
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
    Object.assign(data, { ...this.#own(), skill: this.skill, preset: this.preset, custom: structuredClone(this.custom) })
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
