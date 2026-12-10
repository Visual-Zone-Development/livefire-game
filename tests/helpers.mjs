// Shared test setup: the real map plans, loaded from disk.
import { readFileSync } from 'node:fs'
import { createMap } from '../src/core/map.js'

export const plan = (name) => JSON.parse(readFileSync(new URL(`../concept/maps/${name}.json`, import.meta.url), 'utf8'))
const cache = {}
export const loadMap = (name) => (cache[name] ??= createMap(plan(name)))

/** Deterministic random numbers for repeatable bot matches. */
export function seeded(a) {
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
