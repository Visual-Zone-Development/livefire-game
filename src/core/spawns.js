// Where a soldier comes back in Team Deathmatch, chosen so nobody can camp a spawn. Pure.
//
// Every spot on the map (its `respawn` points and both teams' starting points) is scored the moment
// someone respawns, against where everyone is right then: a spot an enemy can see, stands near, or
// has a grenade lying by scores worst; far from enemies, near a teammate, away from where you just
// died and not just used scores best. The pick is random among the best few, so it can't be
// predicted. With enemies holding one end of the map, the spots there score badly and both teams
// come back elsewhere: the spawns move with the fight. The numbers are TUNING.spawn.
//
//   const spot = pickSpawn({ map, team, players, death, used, grenades, rnd })   → { x, y, z, yaw }
//   players: [Soldier.view()…]   death: [x, y, z] where they died   used: [{ spot, ago }]
//   grenades: [{ x, y, z }]      rateSpot(spot, sameArgs) is the score, for tests and tuning
//   startYaw(map, team, point)   the way to face at a round's start
import { TUNING } from './tuning.js'
import { TEAMS, spawnYaw } from './teams.js'

const spotCache = new WeakMap()

/** Every place a soldier can come back at, each facing the way out toward the middle of the map. */
export function spawnSpots(map) {
  let spots = spotCache.get(map)
  if (spots) return spots
  const points = [...(map.respawns ?? []), ...TEAMS.flatMap((team) => map.spawns[team] ?? [])]
  spots = points.map((p) => ({ x: p.x, y: p.y, z: p.z, yaw: facing(map, p) }))
  spotCache.set(map, spots)
  return spots
}

/**
 * The way a soldier faces at the start of a round. On a map laid out for respawns the starting points
 * sit behind a wall, so they face the way out like any other spot; elsewhere a team faces the other
 * base (teams.js spawnYaw).
 */
export function startYaw(map, team, point) {
  if (!map.respawns?.length) return spawnYaw(team)
  return spawnSpots(map).find((s) => s.x === point.x && s.z === point.z && s.y === point.y)?.yaw ?? spawnYaw(team)
}

/** Face along the walk toward the centre of the map: out of the nook, not into its wall. */
function facing(map, p) {
  const path = map.path?.([p.x, p.y, p.z], [0, 0, 0])
  const ahead = path?.find((n) => Math.hypot(n.x - p.x, n.z - p.z) > 3) ?? path?.at(-1) ?? { x: 0, z: 0 }
  return Math.atan2(ahead.x - p.x, ahead.z - p.z)
}

/** Can someone standing at `from` see a soldier standing on `spot` (their chest or their head)? */
function sees(map, from, spot) {
  const B = TUNING.body
  const eye = [from.x, from.y + (from.crouch || from.slide ? B.crouchEye : B.eye), from.z]
  return map.clear(eye, [spot.x, spot.y + B.chest, spot.z]) || map.clear(eye, [spot.x, spot.y + B.eye, spot.z])
}

/** How good a spot is for `team` right now: higher is safer. -Infinity: someone is standing on it. */
export function rateSpot(spot, { map, team, players = [], death = null, used = [], grenades = [] }) {
  const S = TUNING.spawn
  const flat = (p) => Math.hypot(p.x - spot.x, p.z - spot.z)
  let nearestEnemy = Infinity
  let nearestMate = Infinity
  let seen = false
  for (const p of players) {
    if (!p.alive) continue
    const d = Math.hypot(flat(p), p.y - spot.y)
    if (d < S.crowd) return -Infinity
    if (p.team === team) nearestMate = Math.min(nearestMate, d)
    else {
      nearestEnemy = Math.min(nearestEnemy, d)
      if (!seen && d <= S.sight && sees(map, p, spot)) seen = true
    }
  }
  let score = Math.min(nearestEnemy, S.far)
  if (seen) score -= S.seenCost
  if (nearestEnemy < S.danger) score -= S.dangerCost * (1 - nearestEnemy / S.danger)
  if (nearestMate >= S.mates[0] && nearestMate <= S.mates[1]) score += S.mateBonus
  if (death) {
    const d = Math.hypot(death[0] - spot.x, death[2] - spot.z)
    if (d < S.deathAvoid) score -= S.deathCost * (1 - d / S.deathAvoid)
  }
  if (used.some((u) => u.spot === spot && u.ago < S.reuse)) score -= S.reuseCost
  if (grenades.some((g) => Math.hypot(g.x - spot.x, g.y - spot.y, g.z - spot.z) < TUNING.grenade.radius)) score -= S.blastCost
  return score
}

/** The spot to come back at: one of the best few right now, chosen at random among them. */
export function pickSpawn({ map, rnd = Math.random, ...situation }) {
  const rated = spawnSpots(map).map((spot) => ({ spot, score: rateSpot(spot, { map, ...situation }) }))
  const best = Math.max(...rated.map((r) => r.score))
  const good = rated.filter((r) => r.score >= best - TUNING.spawn.choice && r.score > -Infinity)
  if (!good.length) return rated[0]?.spot ?? null // every spot stood on: can't happen with more spots than soldiers
  return good[Math.floor(rnd() * good.length) % good.length].spot
}
