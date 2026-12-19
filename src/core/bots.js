// Bot players: run on the host, through the same body, weapons and grenades as everyone else.
//
//   const brain = new BotBrain('normal', rnd)
//   const controls = brain.think(me, world, dt)   // also turns me.body (yaw, pitch)
//   me:    a Soldier (soldier.js)
//   world: { map, phase, live, players: [Soldier.view()…], pads: [{ i, x, y, z, weapon, on }],
//            drops: [{ id, x, y, z, w }] (guns the dead dropped, sim.js), rnd }
//
// Each frame a bot either fights the nearest enemy it can see (aim, shoot, swap, throw, strafe,
// melee) or, with nobody in sight, travels: hunting where it last saw someone, detouring for a
// pickup near its lane, or following its lane's route to the enemy base and sweeping for whoever's left.
// It sees only in front of it (TUNING.bots.fov), but hears gunfire all round. Hurt badly (no shield,
// little health), it breaks off to recharge, sprinting until cover breaks sight, then guarding the approach.
// A teammate's ping on an enemy (pings.js) sends it to look there: brain.heardPing(me, [x, y, z]).
import { BOT_SKILL, TUNING, WEAPONS } from './tuning.js'
import { gunRank } from './weapons.js'
import { wrapAngle, anglesTo, clamp } from './math.js'
import { enemyTeam } from './teams.js'

const LANES = { 1: 'north', 0: 'mid', '-1': 'south' }
const CLOSE_GUNS = ['scattergun', 'smg']

export class BotBrain {
  constructor(skill = 'normal', rnd = Math.random) {
    const B = TUNING.bots
    this.skill = BOT_SKILL[skill] ?? BOT_SKILL.normal
    this.rnd = rnd
    // travelling
    this.path = null
    this.pathI = 0
    this.repath = 0
    this.goal = null
    this.goalKind = ''
    this.sweeping = false // reached the end of its lane with nobody found: going after whoever's left
    this.stuckT = 0
    this.stuckFrom = null
    // fighting
    this.target = null // id of the enemy it's fighting
    this.seeT = 0 // seconds it has had them in sight
    this.err = [0, 0] // aim error, yaw and pitch
    this.errT = 0
    this.headAim = false
    this.sideProbeT = 0
    this.boxedIn = false
    this.strafe = 1
    this.strafeT = 0
    this.fireT = 0
    this.pauseT = 0
    this.nadeCd = B.firstGrenade[0] + rnd() * B.firstGrenade[1]
    this.swapCd = 0
    this.targetVel = [0, 0, 0] // how fast its target was moving at the last frames (for leading a rocket)
    this.targetAt = null // [x, y, z] where its target was last frame
    // seeing
    this.visionT = rnd() / B.visionHz
    this.seen = [] // ids of enemies in sight at the last look, nearest first
    this.lastSeen = null // [x, y, z] where it last saw an enemy
    this.lastSeenT = 99
    this.heard = new Map() // enemy id → their shots fired at the last look (a rise is gunfire)
    this.finishRolled = null // the target whose broken shield it has decided about
    this.retreating = false
    this.retreatT = 0
    this.exposed = false // retreating: some enemy has a clear line to it (so it sprints)
    // Which lane this bot takes: 1 north, 0 mid, -1 south. The sim hands a team's bots different
    // lanes each round (sim.js spawnAll), so they spread out instead of meeting in one spot.
    this.lane = rnd() < 0.5 ? 1 : -1
    this.routeI = 0
  }

  /** One frame: returns the controls for the soldier's body and guns (and turns its aim). */
  think(me, world, dt) {
    const c = { mx: 0, mz: 0 }
    if (world.phase !== 'live' || !me.alive) return c
    const eye = me.eye()
    this.swapCd -= dt
    this.nadeCd -= dt
    this.pauseT -= dt
    this.lastSeenT += dt
    this.#updateRetreat(me, dt)
    this.#look(me, world, eye, dt)
    const seen = this.#closestSeen(world, eye)
    if (seen && !(this.retreating && seen.d > TUNING.bots.standGround)) return this.#fight(me, seen, world, eye, dt, c)
    this.target = null
    if (seen) {
      // retreating: keep track of them while getting away
      this.lastSeen = [seen.p.x, seen.p.y, seen.p.z]
      this.lastSeenT = 0
    }
    // Once the wall blocks enemy sight, stay behind it and watch the
    // last known approach. Don't plan another path or pace into the open.
    if (this.retreating && !this.exposed && !seen && this.lastSeen && me.body.ground) {
      const [yaw] = anglesTo(eye, this.lastSeen)
      turnToward(me.body, yaw, 0, this.skill.turn, dt)
      const w = me.arsenal.current
      c.reload = w.reserve > 0 && w.mag < w.def.mag
      c.crouch = true
      this.repath = 0
      return c
    }
    this.#travel(me, world, dt, c)
    if (this.retreating) {
      c.sprint = this.exposed && c.mz > 0.3
      if (Math.abs(c.mz) < 0.3 && this.exposed) this.retreating = false
    }
    return c
  }

  /**
   * A teammate pinged an enemy at a spot ([x, y, z], their feet): go and look, as for one it saw
   * itself, unless it has a fight of its own, is pulling back to recharge, or is too far to care.
   * Returns whether it took the ping up.
   */
  heardPing(me, at) {
    if (this.target || this.retreating) return false
    if (Math.hypot(at[0] - me.body.x, at[2] - me.body.z) > TUNING.ping.botHears) return false
    this.lastSeen = [at[0], at[1], at[2]]
    this.lastSeenT = 0
    this.repath = 0
    return true
  }

  /** Break off when hurt badly; back to the fight once the shield has mostly recharged (or it took too long). */
  #updateRetreat(me, dt) {
    const B = TUNING.bots
    const v = me.vitals
    if (!this.retreating && v.shield <= 0 && v.health <= B.retreatHealth) {
      this.retreating = true
      this.visionT = 0
      this.retreatT = 0
    }
    if (!this.retreating) return
    this.retreatT += dt
    if (v.shield >= TUNING.vitals.shield * B.retreatUntil || this.retreatT > B.retreatFor) this.retreating = false
  }

  /**
   * Look around a few times a second: enemies in front, in range and in clear sight, and any that
   * just fired within earshot (it turns to those). Remembers them by id, so between looks aim follows
   * where they are now. Gunfire from someone out of sight is worth going to look at.
   */
  #look(me, world, eye, dt) {
    this.visionT -= dt
    if (this.visionT > 0) return
    const B = TUNING.bots
    this.visionT += 1 / B.visionHz
    const halfFov = ((B.fov / 2) * Math.PI) / 180
    const inSight = []
    this.exposed = false
    for (const p of world.players) {
      if (!p.alive || p.team === me.team) continue
      const chest = [p.x, p.y + TUNING.body.chest, p.z]
      const d = Math.hypot(chest[0] - eye[0], chest[2] - eye[2])
      const shots = p.shotsFired ?? 0
      const heard = this.heard.has(p.id) && shots > this.heard.get(p.id) && d <= B.hearing
      this.heard.set(p.id, shots)
      if (d > B.sight) continue
      const inFront = Math.abs(wrapAngle(Math.atan2(chest[0] - eye[0], chest[2] - eye[2]) - me.body.yaw)) <= halfFov
      const fighting = p.id === this.target // it keeps track of whoever it's already fighting
      if (this.retreating && !this.exposed && world.map.clear(eye, chest)) this.exposed = true
      if (!inFront && !heard && !fighting) continue
      if (world.map.clear(eye, chest)) inSight.push({ id: p.id, d })
      else if (heard) {
        this.lastSeen = [p.x, p.y, p.z] // go and see
        this.lastSeenT = 0
      }
    }
    this.seen = inSight.sort((a, b) => a.d - b.d).map((s) => s.id)
  }

  /** The nearest enemy seen at the last look who is still alive, at where they are now. */
  #closestSeen(world, eye) {
    for (const id of this.seen) {
      const p = world.players.find((q) => q.id === id)
      if (p?.alive) return { p, d: Math.hypot(p.x - eye[0], p.z - eye[2]) }
    }
    return null
  }

  // ---- fighting ------------------------------------------------------------------------------

  #fight(me, { p: t, d: dist }, world, eye, dt, c) {
    const { rnd } = world
    const sk = this.skill
    const B = TUNING.bots
    const b = me.body
    const w = me.arsenal.current
    if (this.target !== t.id) {
      this.target = t.id
      this.targetAt = null
      this.targetVel = [0, 0, 0]
      this.seeT = 0
      this.headAim = rnd() < sk.headChance
      this.finishRolled = null
    }
    // Their shield just went: a precision gun goes for the head now (how surely depends on skill).
    if (!this.headAim && t.shield <= 0 && this.finishRolled !== t.id) {
      this.finishRolled = t.id
      this.headAim = rnd() < sk.finish
    }
    this.seeT += dt
    this.lastSeen = [t.x, t.y, t.z]
    this.lastSeenT = 0

    // Aim: head or chest, with a wobble that settles per skill.
    this.errT -= dt
    if (this.errT <= 0) {
      this.errT = B.aimWobble[0] + rnd() * B.aimWobble[1]
      this.err = [(rnd() - 0.5) * 2 * sk.error, (rnd() - 0.5) * 2 * sk.error * B.verticalError]
    }
    const low = t.crouch || t.slide
    const H = TUNING.body
    this.#track(t, dt)
    const rocket = w.def.projectile === 'rocket'
    // A rocket goes at their feet, where it ought to land beside them, ahead of where they're going.
    const lead = rocket ? (dist / TUNING.rocket.speed) * B.rocketLead : 0
    const aimAt = rocket
      ? [t.x + this.targetVel[0] * lead, t.y + B.rocketAimHeight, t.z + this.targetVel[2] * lead]
      : [t.x, t.y + (this.headAim ? (low ? H.crouchEye : H.eye) : low ? H.crouchChest : H.chest), t.z]
    const [yaw, pitch] = anglesTo(eye, aimAt)
    const off = turnToward(b, yaw + this.err[0], pitch + this.err[1], sk.turn, dt)

    // Weapon choice by range: and the Hammer goes away when they're inside its blast.
    const prefer = (code) =>
      WEAPONS[code]?.projectile === 'rocket' ? dist >= TUNING.rocket.radius + B.rocketSafe : dist < B.closeRange ? CLOSE_GUNS.includes(code) : !CLOSE_GUNS.includes(code)
    if (!prefer(w.code) && prefer(me.arsenal.holstered.code) && this.swapCd <= 0) {
      c.swap = true
      this.swapCd = B.swapCooldown
    }

    // Shoot in bursts once it has reacted and is on target. Never a rocket inside its own blast.
    const tooClose = rocket && dist < TUNING.rocket.radius + B.rocketSafe
    if (!tooClose && this.seeT > sk.reaction && off < B.fireCone + sk.error && this.pauseT <= 0 && dist < w.def.range) {
      c.trigger = true
      c.triggerPressed = true
      this.fireT += dt
      if (this.fireT > B.burstTime) {
        this.fireT = 0
        this.pauseT = sk.burstPause
      }
    }
    if (w.mag <= 0) c.reload = true

    // Grenade at mid range now and then.
    if (this.nadeCd <= 0 && dist > B.grenadeRange[0] && dist < B.grenadeRange[1] && me.grenades > 0) {
      this.nadeCd = B.grenadeCooldown[0] + rnd() * B.grenadeCooldown[1]
      if (rnd() < sk.grenade) {
        c.grenade = true
        // Steep floor banks and level throws have very different ranges.
        const i = B.lob.findIndex(([range]) => range >= dist)
        const [lo, a] = B.lob[i - 1], [hi, bPitch] = B.lob[i]
        b.pitch = clamp(pitch + a + (bPitch - a) * (dist - lo) / (hi - lo), -1.4, 0.4)
      }
    }

    // Strafe, close in from far, back off when too close.
    this.strafeT -= dt
    if (this.strafeT <= 0 && this.sideProbeT <= dt) {
      this.strafeT = B.strafeTime[0] + rnd() * B.strafeTime[1]
      this.strafe = rnd() < 0.5 ? -1 : 1
    }
    this.sideProbeT -= dt
    if (this.sideProbeT <= 0 && b.ground && world.map.surfaceUnder) {
      this.sideProbeT = 1 / B.visionHz
      const seekCover = w.reloading || w.mag === 0 || me.vitals.shield <= TUNING.vitals.lowShield * TUNING.vitals.shield
      const first = strafeSpace(world.map, b, this.strafe, seekCover ? t : null)
      this.boxedIn = false
      if (!first || (seekCover && first < 2)) {
        const other = strafeSpace(world.map, b, -this.strafe, seekCover ? t : null)
        if (other > first) {
          this.strafe *= -1
          this.strafeT = Math.max(0.28, this.strafeT)
        } else this.boxedIn = !first
      }
    }
    c.mx = this.boxedIn ? 0 : this.strafe * sk.strafe
    if (w.code === 'scattergun') c.mz = dist > B.blastRange ? 0.8 : 0 // a shotgun wins up close: go there
    else c.mz = dist > B.closeInBeyond ? 0.7 : dist < B.backOffWithin ? -0.5 : 0
    // Right up close: close the last step and hit them (the host checks reach, aim and cooldown).
    if (dist < TUNING.melee.range + B.meleeStep) {
      c.mz = 0.6
      if (dist < TUNING.melee.range * B.meleeReach && rnd() < sk.melee * dt * B.meleeRate) c.melee = true
    }
    return c
  }

  /** Follow how fast the target moves, from where it was last frame (smoothed, for leading a rocket). */
  #track(t, dt) {
    const at = [t.x, t.y, t.z]
    if (this.targetAt && dt > 0) {
      const k = Math.min(1, dt * TUNING.bots.trackRate)
      for (let i = 0; i < 3; i++) this.targetVel[i] += ((at[i] - this.targetAt[i]) / dt - this.targetVel[i]) * k
    }
    this.targetAt = at
  }

  // ---- travelling ----------------------------------------------------------------------------

  #travel(me, world, dt, c) {
    const w = me.arsenal.current
    if (w.mag < w.def.mag * 0.5 && w.reserve > 0) c.reload = true
    this.repath -= dt
    const { goal, kind, pad, drop } = this.#pickGoal(me, world)
    if (kind !== this.goalKind || this.repath <= 0 || !this.path) {
      this.goalKind = kind
      this.goal = goal
      this.repath = TUNING.bots.repath
      this.path = world.map.path([me.body.x, me.body.y, me.body.z], goal)
      this.pathI = 1
    }
    // Pick up a weapon on a pad we're standing at.
    const b = me.body
    const within = (p) => p && Math.hypot(p.x - b.x, p.z - b.z) < TUNING.pickup.range && Math.abs(p.y - b.y) < TUNING.pickup.reachHeight
    if (within(pad)) c.take = pad.i
    // ...or a better gun someone dropped.
    if (within(drop)) c.takeDrop = drop.id
    this.#walk(me, world, goal, kind, dt, c)
    this.#unstick(me, world.rnd, dt, c)
    return c
  }

  /** Where to go: where an enemy was just seen, a nearby pickup, then down our lane, then whoever's left. */
  #pickGoal(me, world) {
    const B = TUNING.bots
    const b = me.body
    const map = world.map
    // A pickup worth a detour: near us and, on a map with lanes, near our own lane (so a team doesn't
    // all converge on one pad).
    const route = laneRoute(map, me.team, this.lane)
    const inLane = (p) => !route.length || route.some((w) => Math.hypot(w.x - p.x, w.z - p.z) < B.laneWidth)
    const pad = world.pads.find((p) => p.on && !me.arsenal.has(p.weapon) && Math.hypot(p.x - b.x, p.z - b.z) < B.padDetour && inLane(p))
    // A gun someone dropped, if it beats the one in hand (a Carbine over the SMG, the Longshot over
    // anything) and it's close: whoever is nearest takes it, whatever their lane.
    const held = gunRank(me.arsenal.current.code)
    const drop = (world.drops ?? []).find((d) => d.w && gunRank(d.w) > held && !me.arsenal.has(d.w) && Math.hypot(d.x - b.x, d.z - b.z) < B.dropDetour) ?? null
    if (this.retreating) {
      // back toward its own spawn, away from the fight
      const home = map.spawns[me.team][0]
      return { goal: [home.x, home.y, home.z], kind: 'retreat', pad: null, drop: null }
    }
    if (this.lastSeen && this.lastSeenT < B.huntMemory) return { goal: this.lastSeen, kind: 'hunt', pad, drop }
    if (drop) return { goal: [drop.x, drop.y, drop.z], kind: 'drop' + drop.id, pad, drop }
    if (pad) return { goal: [pad.x, pad.y, pad.z], kind: 'pad' + pad.i, pad, drop }

    let goal, kind
    if (route.length) {
      // Down our lane to the centre, then on up the enemy's side of the same lane to their base.
      if (!this.goalKind.startsWith('route')) this.routeI = nearest(route, b, this.routeI)
      const at = route[Math.min(this.routeI, route.length - 1)]
      if (Math.hypot(at.x - b.x, at.z - b.z) < B.waypointReach && this.routeI < route.length - 1) this.routeI++
      const p = route[Math.min(this.routeI, route.length - 1)]
      goal = [p.x, p.y, p.z]
      kind = 'route' + this.routeI
      const end = route[route.length - 1]
      if (this.routeI >= route.length - 1 && Math.hypot(end.x - b.x, end.z - b.z) < B.sweepWithin) this.sweeping = true
    } else {
      // No lanes on this map: hold mid early on, then push toward their side.
      const s = map.spawns[enemyTeam(me.team)][0]
      const laneZ = map.half[1] * 0.6 * this.lane
      const early = world.live < B.midUntil
      goal = early ? [0, 0, laneZ] : [s.x * 0.6, 0, laneZ * 0.5]
      kind = early ? 'mid' : 'push'
      if (kind === 'push' && Math.hypot(goal[0] - b.x, goal[2] - b.z) < B.sweepWithin) this.sweeping = true
    }
    // At the end of the lane (or the push) with nobody found: go after the nearest enemy still up, so a
    // bot never stands in an empty base until the clock runs out (issue #4).
    if (this.sweeping) {
      let best = null
      for (const q of world.players) {
        if (!q.alive || q.team === me.team) continue
        const d = Math.hypot(q.x - b.x, q.z - b.z)
        if (!best || d < best.d) best = { d, q }
      }
      if (best) return { goal: [best.q.x, best.q.y, best.q.z], kind: 'sweep', pad }
    }
    return { goal, kind, pad }
  }

  /** Follow the planned path; at its end, walk the last bit straight to the goal. */
  #walk(me, world, goal, kind, dt, c) {
    const b = me.body
    const turn = Math.max(this.skill.turn, TUNING.bots.minTurn)
    const path = this.path
    if (path && this.pathI < path.length) {
      let n = path[this.pathI]
      while (n && Math.hypot(n.x - b.x, n.z - b.z) < 0.9 && Math.abs(n.y - b.y) < 0.7) n = path[++this.pathI]
      if (!n) return
      const [yaw] = anglesTo([b.x, 0, b.z], [n.x, 0, n.z])
      turnToward(b, yaw, 0, turn, dt)
      const ahead = Math.abs(wrapAngle(yaw - b.yaw)) < 0.6
      c.mz = ahead ? 1 : 0.3
      c.sprint = ahead && path.length - this.pathI > 3
      if (n.y - b.y > TUNING.body.stepHeight + 0.05 && Math.hypot(n.x - b.x, n.z - b.z) < 1.8) {
        c.jump = b.ground
        c.jumpHeld = true
      }
    } else if (goal && Math.hypot(goal[0] - b.x, goal[2] - b.z) > 0.6) {
      const gy = goal[1] ?? b.y
      const near = Math.hypot(goal[0] - b.x, goal[2] - b.z) < 3 && Math.abs(gy - b.y) < 1
      if (near && world.map.clear([b.x, b.y + 1, b.z], [goal[0], gy + 1, goal[2]])) {
        // The path ends on the nav grid's nearest point (up to a metre or two short): walk the last bit
        // straight to the goal, or a bot can stand just out of reach of a pickup for good.
        const [yaw] = anglesTo([b.x, 0, b.z], [goal[0], 0, goal[2]])
        turnToward(b, yaw, 0, turn, dt)
        c.mz = Math.abs(wrapAngle(yaw - b.yaw)) < 0.6 ? 0.7 : 0.2
      } else this.repath = 0 // the path ran out far from the goal (or behind a wall): plan again from here
    } else if (kind === 'hunt') this.lastSeenT = 99
  }

  /** If we haven't moved in a while: hop, try another lane, and find a new path. */
  #unstick(me, rnd, dt, c) {
    const B = TUNING.bots
    const b = me.body
    this.stuckT += dt
    if (this.stuckT <= B.stuckAfter) return
    const from = this.stuckFrom
    if (from && Math.hypot(b.x - from[0], b.z - from[1]) < B.stuckWithin && c.mz > 0) {
      c.jump = b.ground
      c.jumpHeld = true
      c.mx = rnd() < 0.5 ? -1 : 1
      this.repath = 0
      // join the new lane's route at its nearest waypoint (the old index means nothing there)
      this.lane = this.lane === 0 ? (rnd() < 0.5 ? 1 : -1) : -this.lane
      this.routeI = 0
      this.goalKind = ''
    }
    this.stuckT = 0
    this.stuckFrom = [b.x, b.z]
  }
}

// ---- routes ------------------------------------------------------------------------------------

const routeCache = new WeakMap()
/** A team's whole route down one lane: its own waypoints, then the enemy's for that lane, back to front. */
function laneRoute(map, team, lane) {
  let all = routeCache.get(map)
  if (!all) routeCache.set(map, (all = {}))
  const key = `${team}${lane}`
  if (all[key]) return all[key]
  const name = LANES[lane] ?? 'mid'
  const own = map.routes?.[team]?.[name] ?? []
  return (all[key] = own.length ? [...own, ...[...(map.routes[enemyTeam(team)][name] ?? [])].reverse()] : [])
}

/** The waypoint to head for when (re)joining a route: the closest one that isn't behind where we'd got to. */
function nearest(route, b, from = 0) {
  let best = Math.min(from, route.length - 1)
  let bestD = Infinity
  for (let i = Math.max(0, from - 1); i < route.length; i++) {
    const d = Math.hypot(route[i].x - b.x, route[i].z - b.z)
    if (d < bestD) {
      bestD = d
      best = i
    }
  }
  return best
}

/** Turn a body's aim toward a yaw and pitch at up to `rate` radians a second; returns how far off it still is. */
function turnToward(body, yaw, pitch, rate, dt) {
  const step = rate * dt
  body.yaw = wrapAngle(body.yaw + clamp(wrapAngle(yaw - body.yaw), -step, step))
  body.pitch += clamp(pitch - body.pitch, -step, step)
  return Math.hypot(wrapAngle(yaw - body.yaw), pitch - body.pitch)
}


// Probe a short step to the side. Score a solid wall or drop 0, safe
// footing 1, and a step that breaks the visible opponent's sightline 2.
function strafeSpace(map, b, side, enemy) {
  const { radius, height, stepHeight, eye } = TUNING.body
  const dx = side * Math.cos(b.yaw), dz = -side * Math.sin(b.yaw)
  let x, y = b.y, z
  for (let i = 1; i <= 2; i++) {
    x = b.x + i * 0.65 * dx
    z = b.z + i * 0.65 * dz
    const floor = map.surfaceUnder(x, z, radius, y + stepHeight)
    if (!Number.isFinite(floor) || floor < y - stepHeight || map.collides(x, floor, z, radius, height)) return 0
    y = floor
  }
  return enemy && !map.clear([x, y + eye, z], [enemy.x, enemy.y + eye, enemy.z]) ? 2 : 1
}
