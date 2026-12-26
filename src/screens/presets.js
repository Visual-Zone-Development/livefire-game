// The ready-made matches Match setup offers as tabs (Play vs bots and the online room's host). Pure.
//
// Each is a whole choice but for the bots' skill, which stays the player's own. Every value is one the
// rows offer, on a map marked for the mode and a size marked for the map (a test checks), so a
// preset is only a quick way to set the rows and any of them can still be changed.
import { ruleRows } from '../core/rules.js'

export const CUSTOM = 'custom'
export const PRESETS = [
  { id: 'quick-breakout', label: 'Quick Breakout', mode: 'elimination', map: 'bastion', size: 2, rules: { scoreLimit: 3, timeLimit: 90 } },
  { id: 'tdm-warmup', label: 'TDM Warm-up', mode: 'tdm', map: 'atrium', size: 4, rules: { scoreLimit: 25, timeLimit: 300, respawn: 3 } }
]
/** The tabs in order: every preset, then your own setup. */
export const TABS = [...PRESETS.map(({ id, label }) => ({ id, label })), { id: CUSTOM, label: 'Custom' }]

/** The prompt for the button that steps through the tabs; with touch you tap one instead. */
export const presetHint = (input) => (input.mode === 'touch' ? [] : [['x', 'Next preset']])

/** Whether a setup is exactly this preset (the bots' skill aside). */
export function isPreset(preset, { mode, map, size, rules }) {
  return preset.mode === mode && preset.map === map && preset.size === size && Object.entries(preset.rules).every(([id, value]) => rules[id] === value)
}

/** The clock and the respawn wait in words, for whoever isn't choosing: "Time limit 5:00 · Respawn 3 s". */
export function clockLine({ mode, rules }) {
  return ruleRows(mode)
    .filter((row) => row.id !== 'scoreLimit')
    .map((row) => `${row.label} ${row.options.find((o) => o.value === rules[row.id])?.label ?? `${rules[row.id]} s`}`)
    .join(' · ')
}
