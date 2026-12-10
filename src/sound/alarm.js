// Which shield alarm you hear now, and how often it repeats. Pure: LocalPlayer plays what it says.
//
//   alarmFor({ shield, regen, active })   → { sound: 'shieldAlarm' | 'lowShield', every } | null
//
// Shield gone: a heavy, fast heartbeat (owner's pick 2026-12-09, replacing 2026-12-05's beep), from the
// break until the recharge starts. Shield low (≤ TUNING.vitals.lowShield of full): a quieter, slower one.
import { TUNING } from '../core/tuning.js'

/** Seconds between heartbeats, and how long after the break the first one comes (the break goes first). */
export const ALARM = { goneEvery: 0.5, lowEvery: 0.6, goneLead: 0.25 }

/**
 * shield: what's left of it; regen: regenPhase() ('charging' ends the alarm); active: alive in a live round.
 */
export function alarmFor({ shield, regen, active }) {
  if (!active || regen === 'charging') return null
  if (shield <= 0) return { sound: 'shieldAlarm', every: ALARM.goneEvery }
  if (shield <= TUNING.vitals.shield * TUNING.vitals.lowShield) return { sound: 'lowShield', every: ALARM.lowEvery }
  return null
}
