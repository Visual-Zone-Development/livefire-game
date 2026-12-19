// A map from a floor plan (concept/maps/*.json, written by build_plans.py): solid boxes, ramps,
// points (spawns, goals, pads), and everything gameplay asks of them. Pure: no rendering.
//
//   const map = createMap(planJson)
//   padCounts(plan.points)              what the pads hold: [{ weapon, n }]
//   map.surfaceUnder(x, z, r, maxY)     highest walkable top under a square footprint, ≤ maxY
//   map.collides(x, feet, z, r, h)      does a body there overlap anything solid?
//   map.ray(o, d, maxT)                 distance along a unit ray to the first solid hit
//   map.clear(a, b)                     line of sight between two points
//   map.surfaceNormal(p, dir)           the outward normal of the surface a shot along dir hit at p
//   map.nav                             { nodes, edges } walkable graph, built from the geometry
//   map.path(from, to)                  node list from one position to another (A*)
//
// Axes: x along the map (Red at -x, Blue at +x), z across (+z north), y up.
import { TEAMS } from './teams.js'
import { TUNING } from './tuning.js'

const EPS = 0.02
const FLOOR_BOTTOM = -3 // floors are thickened so nothing walks under them (e.g. beside a trench)

/** What a plan's pads hold, a line per gun: [{ weapon, n }], most first (for 'On this map' in match setup). */
export function padCounts(points) {
  const n = {}
  for (const p of points) if (p.kind.startsWith('pad-')) n[p.kind.slice(4)] = (n[p.kind.slice(4)] ?? 0) + 1
  return Object.entries(n).map(([weapon, count]) => ({ weapon, n: count })).sort((a, b) => b.n - a.n || a.weapon.localeCompare(b.weapon))
}

export function createMap(plan) {
  const solids = []
  const ramps = plan.ramps.map((r) => ({ ...r }))
  const trenches = plan.boxes.filter((b) => b.kind === 'trench')

  for (const b of plan.boxes) {
    if (b.kind === 'trench') continue
    if (b.kind === 'floor') {
      // Cut the floor where trenches are, and give each trench a floor of its own.
      for (const r of subtract(b, trenches)) solids.push({ ...r, y0: FLOOR_BOTTOM, y1: b.y1, kind: 'floor' })
      continue
    }
    solids.push({ ...b })
  }
  for (const t of trenches) solids.push({ x0: t.x0, x1: t.x1, z0: t.z0, z1: t.z1, y0: FLOOR_BOTTOM, y1: t.y1, kind: 'trench' })

  const W = plan.size[0] / 2
  const D = plan.size[1] / 2
  const points = plan.points.map((p) => ({ ...p }))

  /** Height of a ramp's surface at (x, z), or -Infinity outside it. */
  function rampHeight(r, x, z) {
    if (x < r.x0 || x > r.x1 || z < r.z0 || z > r.z1) return -Infinity
    return r.y0 + (r.y1 - r.y0) * rampT(r, x, z)
  }
  /** The highest a ramp gets inside a square footprint (it climbs toward one side). */
  function rampMaxIn(r, x0, x1, z0, z1) {
    const ax0 = Math.max(x0, r.x0), ax1 = Math.min(x1, r.x1), az0 = Math.max(z0, r.z0), az1 = Math.min(z1, r.z1)
    if (ax0 >= ax1 || az0 >= az1) return -Infinity
    const px = r.rise === '+x' ? ax1 : r.rise === '-x' ? ax0 : ax0
    const pz = r.rise === '+z' ? az1 : r.rise === '-z' ? az0 : az0
    return r.y0 + (r.y1 - r.y0) * rampT(r, px, pz)
  }

  const map = {
    name: plan.name,
    size: plan.size,
    half: [W, D],
    solids,
    ramps,
    points,
    spawns: Object.fromEntries(TEAMS.map((team) => [team, points.filter((p) => p.kind === 'spawn' && p.team === team)])),
    // Team Deathmatch's extra places to come back at, for either team (spawns.js); a map may have none.
    respawns: points.filter((p) => p.kind === 'respawn'),
    pads: points.filter((p) => p.kind.startsWith('pad-')).map((p, i) => ({ i, weapon: p.kind.slice(4), x: p.x, y: p.y, z: p.z })),
    // Target dummies (the Shooting Range): where each stands, and how far a walking one goes north and south.
    dummies: points.filter((p) => p.kind.startsWith('dummy')).map((p) => ({ x: p.x, y: p.y, z: p.z, walk: p.kind === 'dummy-move' ? p.r ?? 3 : 0 })),
    // Bot routes (optional): per team, per lane, the waypoints from that team's base toward the centre.
    routes: Object.fromEntries(TEAMS.map((team) => [team, Object.fromEntries(['north', 'mid', 'south'].map((lane) => [lane, points.filter((p) => p.kind === `route-${lane}` && p.team === team)]))])),
    rampHeight,

    /**
     * The outward normal ([x, y, z]) of the surface at point p, hit by something travelling along
     * dir: a block face or a ramp's slope. Of the faces p lies on, the one facing the shot wins.
     * null if p isn't on a surface (within 6 cm).
     */
    surfaceNormal(p, dir) {
      return map.surfaceHit(p, dir)?.normal ?? null
    },

    // Preserve the winning face's material without a second collision search.
    surfaceHit(p, dir = [0, 0, 0]) {
      const [x, y, z] = p
      const E = 0.06
      let best = null
      let bestDot = Infinity
      const consider = (n, kind) => {
        const d = n[0] * dir[0] + n[1] * dir[1] + n[2] * dir[2]
        if (d < bestDot) {
          bestDot = d
          best = { normal: n, kind }
        }
      }
      for (const r of ramps) {
        const h = rampHeight(r, x, z)
        if (h === -Infinity || Math.abs(y - h) > E) continue
        const run = r.rise.endsWith('x') ? r.x1 - r.x0 : r.z1 - r.z0
        const k = (r.y1 - r.y0) / run
        const sgn = r.rise.startsWith('+') ? -1 : 1
        const n = r.rise.endsWith('x') ? [sgn * k, 1, 0] : [0, 1, sgn * k]
        const l = Math.hypot(...n)
        consider(n.map((v) => v / l), 'ramp')
      }
      for (const s of solids) {
        const inX = x > s.x0 - E && x < s.x1 + E
        const inY = y > s.y0 - E && y < s.y1 + E
        const inZ = z > s.z0 - E && z < s.z1 + E
        if (!(inX && inY && inZ)) continue
        if (Math.abs(x - s.x0) < E) consider([-1, 0, 0], s.kind)
        if (Math.abs(x - s.x1) < E) consider([1, 0, 0], s.kind)
        if (Math.abs(y - s.y0) < E) consider([0, -1, 0], s.kind)
        if (Math.abs(y - s.y1) < E) consider([0, 1, 0], s.kind)
        if (Math.abs(z - s.z0) < E) consider([0, 0, -1], s.kind)
        if (Math.abs(z - s.z1) < E) consider([0, 0, 1], s.kind)
      }
      return best
    },

    surfaceUnder(x, z, r, maxY) {
      let best = -Infinity
      const x0 = x - r, x1 = x + r, z0 = z - r, z1 = z + r
      for (const s of solids) {
        if (s.y1 > maxY + EPS || s.y1 <= best) continue
        if (s.x0 < x1 && s.x1 > x0 && s.z0 < z1 && s.z1 > z0) best = s.y1
      }
      for (const rp of ramps) {
        // A ramp counts where its highest point under the footprint is within reach (≤ maxY).
        const h = rampMaxIn(rp, x0, x1, z0, z1)
        if (h <= maxY + EPS && h > best) best = h
      }
      return best
    },

    collides(x, feet, z, r, h) {
      const x0 = x - r, x1 = x + r, z0 = z - r, z1 = z + r
      const y0 = feet + EPS, y1 = feet + h
      for (const s of solids) {
        if (s.x0 < x1 && s.x1 > x0 && s.z0 < z1 && s.z1 > z0 && s.y0 < y1 && s.y1 > y0) return true
      }
      for (const rp of ramps) {
        const top = rampMaxIn(rp, x0, x1, z0, z1)
        if (top > y0 && Math.min(rp.y0, rp.y1) < y1) return true
      }
      return Math.abs(x) > W - r + 0.001 || Math.abs(z) > D - r + 0.001
    },

    /** Distance to the first solid along a unit ray, or Infinity (with the hit normal in out.n). */
    ray(o, d, maxT = 500, out = null) {
      let best = maxT
      let normal = null
      for (const s of solids) {
        const hit = rayBox(o, d, s, best)
        if (hit && hit.t < best) (best = hit.t), (normal = hit.n)
      }
      for (const rp of ramps) {
        const t = rayRamp(o, d, rp, best, rampHeight)
        if (t < best) (best = t), (normal = [0, 1, 0])
      }
      if (out) out.n = normal
      return best < maxT ? best : Infinity
    },

    clear(a, b) {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]
      const len = Math.hypot(dx, dy, dz)
      if (len < 1e-6) return true
      return map.ray(a, [dx / len, dy / len, dz / len], len) === Infinity
    }
  }

  map.nav = buildNav(map)
  map.nearestNode = (p, maxDy = 2.5) => nearestNode(map.nav, p, maxDy)
  map.path = (from, to) => {
    const a = map.nearestNode(from)
    const b = map.nearestNode(to)
    if (!a || !b) return null
    return astar(map.nav, a.id, b.id)
  }
  return map
}

function rampT(r, x, z) {
  const t = r.rise === '+x' ? (x - r.x0) / (r.x1 - r.x0) : r.rise === '-x' ? (r.x1 - x) / (r.x1 - r.x0) : r.rise === '+z' ? (z - r.z0) / (r.z1 - r.z0) : (r.z1 - z) / (r.z1 - r.z0)
  return Math.max(0, Math.min(1, t))
}

/** A rectangle minus a set of holes, as non-overlapping rectangles. */
export function subtract(rect, holes) {
  let pieces = [{ x0: rect.x0, x1: rect.x1, z0: rect.z0, z1: rect.z1 }]
  for (const h of holes) {
    const next = []
    for (const p of pieces) {
      if (h.x0 >= p.x1 || h.x1 <= p.x0 || h.z0 >= p.z1 || h.z1 <= p.z0) {
        next.push(p)
        continue
      }
      if (h.x0 > p.x0) next.push({ ...p, x1: h.x0 })
      if (h.x1 < p.x1) next.push({ ...p, x0: h.x1 })
      const mx0 = Math.max(p.x0, h.x0), mx1 = Math.min(p.x1, h.x1)
      if (h.z0 > p.z0) next.push({ x0: mx0, x1: mx1, z0: p.z0, z1: h.z0 })
      if (h.z1 < p.z1) next.push({ x0: mx0, x1: mx1, z0: h.z1, z1: p.z1 })
    }
    pieces = next
  }
  return pieces
}

function rayBox(o, d, b, maxT) {
  let tmin = 0, tmax = maxT, n = null
  const lo = [b.x0, b.y0, b.z0], hi = [b.x1, b.y1, b.z1]
  for (let a = 0; a < 3; a++) {
    if (Math.abs(d[a]) < 1e-9) {
      if (o[a] < lo[a] || o[a] > hi[a]) return null
      continue
    }
    let t1 = (lo[a] - o[a]) / d[a], t2 = (hi[a] - o[a]) / d[a]
    let sign = -1
    if (t1 > t2) ([t1, t2] = [t2, t1]), (sign = 1)
    if (t1 > tmin) {
      tmin = t1
      n = [0, 0, 0]
      n[a] = sign
    }
    if (t2 < tmax) tmax = t2
    if (tmin > tmax) return null
  }
  if (!n) return null // starts inside: ignore (we never shoot from inside walls)
  return { t: tmin, n }
}

/** Ray vs a ramp wedge: find where the ray first dips under the sloped surface. */
function rayRamp(o, d, r, maxT, rampHeight) {
  const box = { x0: r.x0, x1: r.x1, y0: Math.min(r.y0, r.y1), y1: Math.max(r.y0, r.y1), z0: r.z0, z1: r.z1 }
  const hit = rayBox(o, d, box, maxT)
  if (!hit) return Infinity
  // March from the entry point to the exit, then refine.
  const t0 = hit.t
  let t1 = t0
  {
    let lo = t0, hi = maxT
    // exit distance
    for (let a = 0; a < 3; a++) {
      if (Math.abs(d[a]) < 1e-9) continue
      const lov = [box.x0, box.y0, box.z0][a], hiv = [box.x1, box.y1, box.z1][a]
      const tt = Math.max((lov - o[a]) / d[a], (hiv - o[a]) / d[a])
      hi = Math.min(hi, tt)
    }
    t1 = Math.max(lo, hi)
  }
  const below = (t) => {
    const x = o[0] + d[0] * t, y = o[1] + d[1] * t, z = o[2] + d[2] * t
    return y <= rampHeight(r, x, z) + 1e-4
  }
  const steps = 10
  let prev = t0
  if (below(t0)) return t0
  for (let i = 1; i <= steps; i++) {
    const t = t0 + ((t1 - t0) * i) / steps
    if (below(t)) {
      let a = prev, b = t
      for (let k = 0; k < 12; k++) {
        const m = (a + b) / 2
        if (below(m)) b = m
        else a = m
      }
      return b
    }
    prev = t
  }
  return Infinity
}

// ---- navigation ------------------------------------------------------------------------------

const CELL = 2
const BOT_H = TUNING.body.height // nav: room to stand
const STEP = TUNING.body.stepHeight // nav: walk up without jumping
const CLAMBER = TUNING.move.clamberReach // nav: the highest ledge to pull up onto
const DROP = 3.6

/** Walkable spots on a 2 m grid, on every floor level, and the moves between them. */
function buildNav(map) {
  const [W, D] = map.half
  const nodes = []
  const columns = new Map()
  const tops = (x, z) => {
    const hs = new Set()
    for (const s of map.solids) if (x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1) hs.add(s.y1)
    for (const r of map.ramps) {
      const h = map.rampHeight(r, x, z)
      if (h > -Infinity) hs.add(Math.round(h * 100) / 100)
    }
    return [...hs]
  }
  for (let x = -W + CELL / 2; x < W; x += CELL) {
    for (let z = -D + CELL / 2; z < D; z += CELL) {
      const col = []
      const seen = new Set()
      for (const raw of tops(x, z)) {
        // Stand where a footprint really rests (on a ramp, a little above the centre's height).
        const g = map.surfaceUnder(x, z, 0.3, raw + 0.25)
        if (g < raw - 0.05 || seen.has(Math.round(g * 20))) continue
        seen.add(Math.round(g * 20))
        if (map.collides(x, g, z, 0.3, BOT_H)) continue
        const n = { id: nodes.length, x, y: g, z }
        nodes.push(n)
        col.push(n)
      }
      columns.set(key(x, z), col)
    }
  }
  const edges = nodes.map(() => [])
  for (const n of nodes) {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (!dx && !dz) continue
        for (const m of columns.get(key(n.x + dx * CELL, n.z + dz * CELL)) ?? []) {
          const kind = traverse(map, n, m)
          if (kind) edges[n.id].push({ to: m.id, cost: Math.hypot(m.x - n.x, m.z - n.z) + (kind === 'clamber' ? 1.5 : 0), kind })
        }
      }
    }
  }
  return { nodes, edges }
}

const key = (x, z) => `${Math.round(x * 10)},${Math.round(z * 10)}`

/** Can a soldier get from node a to node b? 'walk' | 'clamber' | 'drop' | null. */
function traverse(map, a, b) {
  const dy = b.y - a.y
  if (dy > CLAMBER || dy < -DROP) return null
  const steps = 8
  let y = a.y
  for (let i = 1; i <= steps; i++) {
    const t = i / steps
    const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t
    const g = map.surfaceUnder(x, z, 0.3, y + STEP)
    if (g === -Infinity) return null
    if (g < y - 0.05) {
      // a drop; fine as long as the landing is the target level near the end
      y = g
    } else y = Math.max(y, g)
    if (map.collides(x, y, z, 0.3, BOT_H)) {
      // blocked at this height: a clamber, if the far side is up to 2.2 m higher and what's in the way
      // can be climbed over (there's room at the far side's height right here: a ledge, not a wall)
      if (dy > STEP && dy <= CLAMBER && !map.collides(b.x, b.y, b.z, 0.3, BOT_H) && !map.collides(x, b.y, z, 0.3, BOT_H)) return 'clamber'
      return null
    }
  }
  if (Math.abs(y - b.y) > 0.3) {
    if (dy > STEP && dy <= CLAMBER) return 'clamber'
    return null
  }
  return dy < -STEP ? 'drop' : 'walk'
}

function nearestNode(nav, p, maxDy) {
  let best = null, bd = Infinity
  for (const n of nav.nodes) {
    const dy = p[1] - n.y
    if (dy < -0.6 || dy > maxDy) continue
    const d = (n.x - p[0]) ** 2 + (n.z - p[2]) ** 2 + dy * dy * 4
    if (d < bd) (bd = d), (best = n)
  }
  return best
}

function astar(nav, start, goal) {
  const { nodes, edges } = nav
  const g = new Map([[start, 0]])
  const came = new Map()
  const open = new Set([start])
  const h = (i) => Math.hypot(nodes[i].x - nodes[goal].x, nodes[i].z - nodes[goal].z)
  const f = new Map([[start, h(start)]])
  while (open.size) {
    let cur = null, cf = Infinity
    for (const i of open) if (f.get(i) < cf) (cf = f.get(i)), (cur = i)
    if (cur === goal) {
      const path = [nodes[cur]]
      while (came.has(cur)) path.unshift(nodes[(cur = came.get(cur))])
      return path
    }
    open.delete(cur)
    for (const e of edges[cur]) {
      const ng = g.get(cur) + e.cost
      if (ng < (g.get(e.to) ?? Infinity)) {
        came.set(e.to, cur)
        g.set(e.to, ng)
        f.set(e.to, ng + h(e.to))
        open.add(e.to)
      }
    }
  }
  return null
}
