// The match, run by the host (or by the local session in Practice). It owns rounds, damage,
// deaths, pickups, what the dead drop, grenades and bots, and writes net.state (see wire.js); everyone draws net.view.
//
// Humans move their own soldiers and report what they hit ("favour the shooter"): their copy
// sends position and aim in net.setInput, and events 'shot', 'rocket', 'melee', 'nade', 'take' and 'ping' through
// net.event. The host checks each report and applies it. Bots run here in full.
//
// Pings are the one thing only a team sees: the host keeps them (pings.js) and writes each human's
// own team's into that player's private view (net.privateView(id).pg), never into net.state.
//
//   const sim = new Sim({ net, map, mapName, teamSize, skill, rules, rnd })    rules: matchRules() (rules.js)
//   each frame on the host: sim.update(dt)
//
// Team Deathmatch (rules.mode 'tdm') is the same match with respawns: the dead stand again after
// rules.respawn seconds at a spot nobody can camp (spawns.js), under a short spawn shield; an enemy
// kill is a point; pickups come back on their pads after a while.
//
// Events (net.event): spawn, respawn, live, hit, kill, boom (a frag's or a rocket's), gave, nades, pad, over, results, ann (announcer line id)
import { TUNING, WEAPONS, CALLSIGNS } from './tuning.js'
import { TEAMS, teamIndex } from './teams.js'
import { Soldier } from './soldier.js'
import { Vitals } from './vitals.js'
import { traceShot, aimDir, spreadDir, falloffAt, magnetize, magnetAngle, assistRange } from './weapons.js'
import { meleeTarget, meleeDamage } from './melee.js'
import { Grenade } from './grenades.js'
import { Rocket } from './rockets.js'
import { Match } from './round.js'
import { BotBrain } from './bots.js'
import { PingBoard } from './pings.js'
import { soldierRow, matchRow, dropRow, rocketRow, applyInputRow } from './wire.js'
import { matchRules } from './rules.js'
import { pickSpawn, startYaw } from './spawns.js'

const LANE_ORDER = [1, -1, 0] // north, south, mid
const SPAWN_STEP = 1.2 // metres between soldiers sharing a spawn point
const STILL = {} // a body's controls with nothing pressed (a dummy a blast threw)

export class Sim {
  /**
   * range: the Shooting Range. No rounds and no bots: the map's dummies stand (or walk) as Blue targets
   * that never shoot and come back a moment after they're dropped, every pickup stays on, grenades refill and
   * nothing is left on the floor by a dropped dummy.
   */
  constructor({ net, map, mapName, teamSize = 4, skill = 'normal', rnd = Math.random, names = {}, range = false, rules = matchRules() }) {
    Object.assign(this, { net, map, mapName, teamSize, skill, rnd, names, range, rules })
    this.tdm = rules.mode === 'tdm'
    this.players = new Map() // id → Soldier
    this.match = new Match(rules)
    this.usedSpots = [] // Team Deathmatch: { spot, ago } for the spots just spawned on (spawns.js)
    this.respawns = 0 // how many respawns so far (hands the bots their lanes in turn)
    this.pads = map.pads.map((p) => ({ ...p, on: false, late: false, backT: 0 }))
    this.grenades = [] // { id, g: Grenade, done }
    this.rockets = [] // { id, r: Rocket, done }
    this.rocketCount = 0
    this.pings = new PingBoard() // each team's live pings
    this.drops = [] // what the dead dropped: { id, x, y, z } with a gun's { w, mag, reserve } or grenades' { n }
    this.dropCount = 0
    this.dealt = [0, 0] // damage each team has dealt the other this round (the last time-up tiebreak)
    this.grenadeCount = 0
    this.botCount = 0
    net.on('event', (e) => this.#onReport(e))

    if (range) Object.assign(this.match, { phase: 'live', timeLeft: 0 })
    this.#roster()
    this.spawnAll()
    this.#publish()
  }

  #emit(name, data) {
    this.net.event(name, data)
  }

  // ---- who's playing -------------------------------------------------------------------------

  #addSoldier(id, team, bot) {
    const name = bot ? CALLSIGNS[this.botCount++ % CALLSIGNS.length] : this.names[id] ?? `Player ${this.net.slot?.(id) + 1 || ''}`.trim()
    const s = new Soldier({ id, team, bot, name })
    if (bot) s.brain = new BotBrain(this.skill, this.rnd)
    this.players.set(id, s)
    return s
  }

  /** Humans alternate Red / Blue; bots fill each team up to teamSize. */
  #roster() {
    const humans = this.net.players ?? []
    if (this.range) {
      humans.forEach((id) => this.#addSoldier(id, 'red', false))
      this.map.dummies.forEach((post, i) => {
        const s = this.#addSoldier(`dummy${i}`, 'blue', true)
        Object.assign(s, { dummy: true, brain: null, post, name: 'Dummy' })
      })
      return
    }
    humans.forEach((id, i) => this.#addSoldier(id, TEAMS[i % 2], false))
    for (const team of TEAMS) {
      const have = this.#onTeam(team).length
      for (let i = have; i < this.teamSize; i++) this.#addSoldier(`bot${this.players.size}`, team, true)
    }
  }

  /** A human left: a bot takes over their soldier where it stands. */
  leave(id) {
    const s = this.players.get(id)
    if (!s || s.bot) return
    s.bot = true
    s.brain = new BotBrain(this.skill, this.rnd)
    s.name = `${s.name} (bot)`
  }

  #onTeam(team) {
    return [...this.players.values()].filter((s) => s.team === team)
  }
  #enemiesOf(s) {
    return [...this.players.values()].filter((q) => q !== s && q.alive && s.isEnemyOf(q))
  }

  // ---- rounds --------------------------------------------------------------------------------

  /** Everyone back to their spawn, whole, with the starting guns; pads reset. */
  spawnAll() {
    if (this.range) return this.#spawnRange()
    const m = this.match
    for (const team of TEAMS) {
      const spots = this.map.spawns[team]
      let botI = 0
      this.#onTeam(team).forEach((s, i) => {
        s.respawn(this.#spawnSpot(spots, i), startYaw(this.map, team, spots[i % spots.length]))
        if (s.brain) {
          // Each of a team's bots gets its own lane (north, south, mid, north…), turned one step every
          // round, so a team spreads across the map and doesn't play the same way twice running.
          s.brain = new BotBrain(this.skill, this.rnd)
          s.brain.lane = LANE_ORDER[(botI++ + m.round) % LANE_ORDER.length]
        }
      })
    }
    for (const pad of this.pads) {
      pad.on = !(TUNING.pickup.delay[pad.weapon] > 0)
      pad.backT = 0
      pad.late = !pad.on // still to come on this round (#stepLatePads)
    }
    this.grenades = []
    this.rockets = []
    this.pings.clear()
    this.drops = []
    this.dealt = [0, 0]
    this.#emit('spawn', { rn: m.round })
    const [red, blue] = m.matchPoint
    this.#emit('ann', { line: red && blue ? 'final-round' : red || blue ? 'match-point' : m.round === 1 && !this.tdm ? 'round-1' : null, rn: m.round })
  }

  // ---- respawns (Team Deathmatch) ------------------------------------------------------------

  /** Stand the dead up again once their wait is over, each at the safest spot right then. */
  #stepRespawns(dt) {
    for (const u of this.usedSpots) u.ago += dt
    this.usedSpots = this.usedSpots.filter((u) => u.ago < TUNING.spawn.reuse)
    for (const s of this.players.values()) {
      if (s.guardT > 0) s.guardT = Math.max(0, s.guardT - dt)
      if (s.alive) continue
      s.respawnIn = Math.max(0, this.rules.respawn - s.deadT)
      if (s.respawnIn <= 0) this.#respawn(s)
    }
  }

  /**
   * Back in at a spot no enemy sees or stands near (spawns.js), whole, with the starting guns and a
   * spawn shield. Their copy is told where (the 'respawn' event) and moves itself there; until it
   * has, the host takes no position from it (wire.js lf).
   */
  #respawn(s) {
    const spot = pickSpawn({
      map: this.map,
      team: s.team,
      players: [...this.players.values()].map((q) => q.view()),
      death: s.diedAt,
      used: this.usedSpots,
      grenades: this.grenades.map((n) => n.g),
      rnd: this.rnd
    })
    if (!spot) return
    this.usedSpots.push({ spot, ago: 0 })
    s.respawn(spot, spot.yaw)
    s.guardT = TUNING.spawn.protect
    s.deadT = 0
    if (s.brain) {
      s.brain = new BotBrain(this.skill, this.rnd)
      s.brain.lane = LANE_ORDER[this.respawns % LANE_ORDER.length]
    }
    this.respawns++
    this.#emit('respawn', { id: s.id, x: spot.x, y: spot.y, z: spot.z, yw: spot.yaw, lf: s.life })
  }

  /**
   * Spawn point i of a team. A map with fewer spots than players reuses them, each time stepping
   * a soldier's width aside (to whichever side is clear), so nobody spawns inside anyone else.
   */
  #spawnSpot(spots, i) {
    const s = spots[i % spots.length]
    const lap = Math.floor(i / spots.length)
    if (lap === 0) return s
    const step = SPAWN_STEP * lap
    for (const [dx, dz] of [[0, step], [0, -step], [step, 0], [-step, 0]]) {
      if (!this.map.collides(s.x + dx, s.y, s.z + dz, TUNING.body.radius, TUNING.body.height)) return { x: s.x + dx, y: s.y, z: s.z + dz }
    }
    return s
  }

  #aliveCount() {
    const a = [0, 0]
    for (const s of this.players.values()) if (s.alive) a[teamIndex(s.team)]++
    return a
  }
  #totals() {
    const t = [0, 0]
    for (const s of this.players.values()) if (s.alive) t[teamIndex(s.team)] += s.vitals.total
    return t
  }

  // ---- the Shooting Range --------------------------------------------------------------------

  #spawnRange() {
    const start = this.map.spawns.red[0]
    for (const s of this.players.values()) {
      if (s.dummy) this.#standDummy(s)
      else {
        s.body.place(start.x, start.y, start.z, Math.PI / 2)
        s.vitals = new Vitals()
      }
    }
  }

  /** Stand a dummy on its post, facing the firing line, whole again. */
  #standDummy(s) {
    s.body.place(s.post.x, s.post.y, s.post.z, -Math.PI / 2)
    s.vitals = new Vitals()
    s.downT = 0
  }

  /** The range's own tick (in place of rounds and bots). */
  #rangeTick(dt) {
    this.match.liveFor += dt
    for (const pad of this.pads) pad.on = true
    for (const s of this.players.values()) {
      if (!s.alive) {
        s.downT += dt
        if (s.downT >= TUNING.range.respawn) {
          if (s.dummy) this.#standDummy(s)
          else {
            s.vitals = new Vitals()
            s.downT = 0
          }
        }
        continue
      }
      // A dummy a blast threw flies and lands as a body does, then walks its line again from where it landed.
      if (s.dummy && (s.body.knockT > 0 || !s.body.ground)) s.body.step(STILL, dt, this.map)
      else if (s.dummy && s.post.walk) s.body.z = s.post.z + Math.sin(this.match.liveFor * TUNING.range.walkRate + s.post.x) * s.post.walk
      if (!s.dummy) s.grenades = TUNING.grenade.perRound
      s.vitals.tick(dt, { sprinting: s.body.holdsRecharge })
    }
  }

  // ---- combat --------------------------------------------------------------------------------

  /** Damage one soldier; returns the damage result. */
  #hurt(target, dmg, { head = false, rule = null, by = null, code = '', at = null } = {}) {
    if (!target.alive || target.guardT > 0) return null // a spawn shield takes everything
    const r = target.vitals.hurt(dmg, { head, rule, shieldMult: WEAPONS[code]?.shieldMult ?? 1 })
    const attacker = this.players.get(by)
    if (attacker && attacker.isEnemyOf(target)) this.dealt[teamIndex(attacker.team)] += r.toShield + r.toHealth
    const hit = { by, to: target.id, sh: Math.round(r.toShield), hp: Math.round(r.toHealth), head: r.head && (r.killed || false), broke: r.shieldBroke, kill: r.killed, code }
    if (at) hit.at = at.map((v) => Math.round(v * 10) / 10) // a blast's centre: the damage arc and a ragdoll's throw point from it
    this.#emit('hit', hit)
    if (r.killed) {
      target.deaths++
      target.diedAt = [target.body.x, target.body.y, target.body.z]
      if (attacker && attacker !== target) attacker.kills++
      if (attacker && attacker.isEnemyOf(target)) this.match.kill(teamIndex(attacker.team)) // a point, in Team Deathmatch
      this.#emit('kill', { by, to: target.id, head, code })
      if (!this.range) this.#drop(target)
      const left = this.#aliveCount()
      // One left on a team: that team hears "Last one standing", the other "One enemy remaining".
      // (Not with respawns: there it means nothing.)
      if (!this.tdm) for (const [i, team] of TEAMS.entries()) if (left[i] === 1 && target.team === team && left[1 - i] > 0) this.#emit('ann', { line: 'last-one-standing', team })
    }
    return r
  }

  /** A bot's shots: traced here (a human's copy traces its own and reports the hits). */
  #fire(s, shots) {
    const w = s.arsenal.current
    const d = WEAPONS[w.code]
    const eye = s.eye()
    const targets = this.#enemiesOf(s).map((q) => q.view())
    s.guardT = 0 // shooting drops the spawn shield
    if (d.projectile === 'rocket') {
      for (let n = 0; n < shots; n++) this.#launch(s, eye, aimDir(s.body.yaw, s.body.pitch))
      return
    }
    for (let n = 0; n < shots; n++) {
      s.shotsFired++
      for (let k = 0; k < (d.pellets ?? 1); k++) {
        const steady = d.settle ? w.spreadNow() : d.spread // a bot's own aim error stands in for hip spread
        const spread = s.body.sprinting && !d.pellets ? steady * TUNING.weapons.sprintSpread : steady
        const aim = spreadDir(aimDir(s.body.yaw, s.body.pitch), spread, this.rnd)
        const dir = magnetize(eye, aim, Math.min(d.range, assistRange(w.code)), targets, this.map, magnetAngle(w.code))
        const hit = traceShot(eye, dir, d.range, targets, this.map)
        if (hit.id) this.#hurt(this.players.get(hit.id), d.dmg * falloffAt(w.code, hit.t), { head: hit.head, rule: d.head, by: s.id, code: w.code })
      }
    }
  }

  /**
   * A melee blow by s (a bot here, or a human's report checked here): on the target they report, or
   * the nearest enemy in front of them, if within reach and the cooldown allows. Counts s.melees, so
   * every copy can play the swing.
   */
  #melee(s, to = null, behind = null) {
    if (!s.alive || s.meleeCd > 0) return
    s.guardT = 0
    s.meleeCd = TUNING.melee.cooldown
    s.melees++
    let t = null
    if (to) {
      const q = this.players.get(to)
      // a human's report: trust the aim, check it's an enemy within reach (plus a little for lag)
      const reach = TUNING.melee.range + TUNING.net.meleeLag
      if (q && q.alive && s.isEnemyOf(q) && Math.hypot(q.body.x - s.body.x, q.body.z - s.body.z) <= reach) t = { id: to, behind: !!behind }
    } else {
      const targets = [...this.players.values()].filter((q) => q.alive && s.isEnemyOf(q)).map((q) => q.view())
      t = meleeTarget(s.eye(), s.body.yaw, targets, this.map)
    }
    if (!t) return
    const q = this.players.get(t.id)
    this.#hurt(q, meleeDamage(q.vitals, t.behind), { by: s.id, code: 'melee' })
  }

  /** A bot starts a throw: the arm cocks back (every copy sees windups rise), and the grenade leaves windup seconds on. */
  #windUp(s) {
    if (s.grenades <= 0 || s.throwT > 0) return
    s.throwPitch = s.body.pitch // tracking the enemy during windup would undo a floor bank
    s.throwT = TUNING.grenade.windup
    s.windups++
  }

  #throw(s, eye, dir) {
    if (s.grenades <= 0) return
    s.guardT = 0
    s.grenades--
    s.throws++ // every copy plays the throw when this rises (actions.js)
    this.grenades.push({ id: `g${this.grenadeCount++}`, g: Grenade.thrown(eye, dir, s.id, s.team) })
  }

  /** A rocket leaves s's Hammer (a bot's here, or a human's report). Counts as a shot, so every copy plays it. */
  #launch(s, eye, dir) {
    s.guardT = 0
    s.shotsFired++
    s.rocketCd = WEAPONS.hammer.fireGap * TUNING.net.rocketSlack
    this.rockets.push({ id: `r${this.rocketCount++}`, r: Rocket.fired(eye, dir, s.id, s.team) })
  }

  /** Rockets fly; one that bursts hurts everyone near, as a frag does (its owner too). */
  #stepRockets(dt) {
    const views = [...this.players.values()].map((q) => q.view())
    for (const n of this.rockets) {
      const burst = n.r.step(dt, this.map, views)
      if (!burst) continue
      n.done = true
      this.#emit('boom', { x: burst.x, y: burst.y, z: burst.z, k: 'rocket', by: n.r.owner, ...(burst.direct ? { direct: burst.direct } : {}) })
      this.#blast(n.r, n.r.owner, n.r.team, 'hammer')
    }
    this.rockets = this.rockets.filter((n) => !n.done)
  }

  /**
   * A blast (a frag's or a rocket's, anything with damageTo and pushOn): it hurts enemies and its owner
   * (at TUNING.blast.selfScale), never teammates, and pushes everyone near. A human's own copy pushes
   * their body (from the 'boom' event: it owns where they stand); the host pushes the bots and dummies.
   */
  #blast(b, ownerId, team, code) {
    const owner = this.players.get(ownerId)
    const at = [b.x, b.y, b.z]
    for (const s of this.players.values()) {
      if (!s.alive) continue
      const view = s.view()
      if (s.bot) s.body.push(...b.pushOn(view, this.map))
      if (s.team === team && s !== owner) continue // no friendly fire, but your own blast hurts you
      const dmg = b.damageTo(view, this.map) * (s === owner ? TUNING.blast.selfScale : 1)
      if (dmg > 0) this.#hurt(s, dmg, { by: ownerId, code, at })
    }
  }

  #stepGrenades(dt) {
    for (const n of this.grenades) {
      if (!n.g.step(dt, this.map)) continue
      n.done = true
      this.#emit('boom', { x: n.g.x, y: n.g.y, z: n.g.z, k: 'frag', by: n.g.owner })
      this.#blast(n.g, n.g.owner, n.g.team, 'frag')
    }
    this.grenades = this.grenades.filter((n) => !n.done)
  }

  // ---- pings -------------------------------------------------------------------------------

  /** A soldier's ping: onto their team's board, and their team's bots go to look at an enemy one. */
  #ping(s, data) {
    const ping = this.pings.add(s, data, this.players, this.map)
    if (!ping?.enemy) return
    for (const mate of this.#onTeam(s.team)) if (mate !== s && mate.alive && mate.brain) mate.brain.heardPing(mate, ping.foot)
  }

  // ---- pickups -------------------------------------------------------------------------------

  /** Is s close enough to take what's at p (a pad or a drop)? With a little slack: a human has moved since. */
  #reaches(s, p) {
    const P = TUNING.pickup
    return Math.hypot(p.x - s.body.x, p.z - s.body.z) <= P.range + P.hostSlack && Math.abs(p.y - s.body.y) <= P.hostHeight
  }

  #takePad(s, i) {
    const pad = this.pads[i]
    if (!pad || !pad.on) return false
    if (!this.#reaches(s, pad)) return false
    pad.on = false
    if (this.tdm) pad.backT = TUNING.tdm.padBack[pad.weapon] ?? TUNING.tdm.padBack.carbine
    if (s.bot) s.arsenal.take(pad.weapon)
    this.#emit('gave', { to: s.id, w: pad.weapon, pad: i })
    return true
  }

  /** A pad whose gun arrives late (TUNING.pickup.delay) comes on once a round, that far into it. */
  #stepLatePads() {
    if (this.match.phase !== 'live') return
    for (const pad of this.pads) {
      if (!pad.late || this.match.liveFor < TUNING.pickup.delay[pad.weapon]) continue
      pad.late = false
      pad.on = true
      this.#emit('pad', { pad: pad.i, w: pad.weapon })
    }
  }

  /** Team Deathmatch: a pickup that was taken comes back on its pad after a while. */
  #stepPadsBack(dt) {
    for (const pad of this.pads) {
      if (pad.on || pad.backT <= 0) continue
      pad.backT -= dt
      if (pad.backT > 0) continue
      pad.on = true
      if (WEAPONS[pad.weapon]?.power) this.#emit('pad', { pad: pad.i, w: pad.weapon })
    }
  }

  // ---- what the dead drop --------------------------------------------------------------------

  /**
   * s just died: the gun in their hand (with what's left in it) and the grenades they hadn't thrown
   * stay on the floor where they fell, side by side, until someone takes them or the round ends. In a
   * match with respawns (one long round) they go after TUNING.pickup.dropLife seconds instead.
   */
  #drop(s) {
    const P = TUNING.pickup
    const b = s.body
    const lie = (side) => {
      let x = b.x + Math.cos(b.yaw) * P.dropApart * side
      let z = b.z - Math.sin(b.yaw) * P.dropApart * side
      if (this.map.collides(x, b.y, z, TUNING.grenade.size, TUNING.body.crouchHeight)) [x, z] = [b.x, b.z] // not inside a wall
      const floor = this.map.surfaceUnder(x, z, TUNING.grenade.size, b.y + TUNING.grenade.size)
      return { id: `d${this.dropCount++}`, x, y: floor >= b.y - P.dropFall ? floor : b.y, z, age: 0 }
    }
    const gun = s.heldGun()
    if (gun.mag + gun.reserve > 0) this.drops.push({ ...lie(1), ...gun })
    if (s.grenades > 0) this.drops.push({ ...lie(-1), n: s.grenades })
    s.grenades = 0
  }

  /** Take a dropped gun (hold Reload over it, as at a pad): it comes with the ammo it was dropped with. */
  #takeDrop(s, id) {
    const i = this.drops.findIndex((d) => d.id === id && d.w)
    const d = this.drops[i]
    if (!d || !this.#reaches(s, d)) return false
    if (s.bot && s.arsenal.has(d.w)) return false
    this.drops.splice(i, 1)
    if (s.bot) s.arsenal.take(d.w, d)
    this.#emit('gave', { to: s.id, w: d.w, drop: d.id, mg: d.mag, rs: d.reserve })
    return true
  }

  /**
   * Dropped grenades go to whoever walks over them, up to what a soldier can carry; the rest stay.
   * With respawns, whatever has lain there dropLife seconds goes, so drops can't pile up all match.
   */
  #stepDrops(dt) {
    const P = TUNING.pickup
    for (const d of this.drops) {
      d.age += dt
      if (!d.n) continue
      for (const s of this.players.values()) {
        const room = TUNING.grenade.carry - s.grenades
        if (!s.alive || room <= 0 || d.n <= 0) continue
        if (Math.hypot(d.x - s.body.x, d.z - s.body.z) > P.grenadeRadius || Math.abs(d.y - s.body.y) > P.reachHeight) continue
        const n = Math.min(room, d.n)
        s.grenades += n
        d.n -= n
        this.#emit('nades', { to: s.id, n })
      }
    }
    const life = this.rules.respawn > 0 ? P.dropLife : Infinity
    this.drops = this.drops.filter((d) => (d.w || d.n > 0) && d.age < life)
  }

  // ---- reports from human players (the host trusts their aim, checks the rest) ---------------

  #onReport({ name, data, from }) {
    if (!this.net.isHost) return
    const s = this.players.get(from)
    if (!s || s.bot || this.match.phase !== 'live') return
    // A report sent just before the sender died still counts (it crossed the kill on the wire);
    // nothing from someone dead for longer, and no pickups or pings from the dead at all.
    if (!s.alive && (name === 'take' || name === 'ping' || s.deadT > TUNING.net.tradeWindow)) return
    if (name === 'shot') {
      const t = this.players.get(data.to)
      const d = WEAPONS[data.code]
      if (!t || !d || d.projectile || !s.isEnemyOf(t)) return // a rocket's damage is the host's to work out
      s.guardT = 0
      const max = d.dmg * (d.pellets ?? 1)
      this.#hurt(t, Math.min(max, Math.max(0, data.dmg)), { head: !!data.head, rule: d.head, by: s.id, code: data.code })
    } else if (name === 'melee') {
      this.#melee(s, data.to ?? null, data.behind)
    } else if (name === 'rocket') {
      // From the Hammer in their hands, no faster than it fires (give or take lag), along a sane direction.
      if (s.weapon !== 'hammer' || s.rocketCd > 0 || !s.alive) return
      const len = Math.hypot(...(data.d ?? []))
      if (!(len > 0.5 && len < 1.5) || !Array.isArray(data.o)) return
      this.#launch(s, data.o, data.d.map((v) => v / len))
    } else if (name === 'nade') {
      this.#throw(s, data.o, data.d)
    } else if (name === 'take') {
      if (data.drop !== undefined) this.#takeDrop(s, data.drop)
      else this.#takePad(s, data.pad)
    } else if (name === 'ping') {
      this.#ping(s, data)
    }
  }

  // ---- each frame ----------------------------------------------------------------------------

  update(dt) {
    const m = this.match
    this.#readHumans()

    const what = this.range ? null : m.tick(dt, { alive: this.#aliveCount(), totals: this.#totals(), dealt: this.dealt })
    if (this.range) this.#rangeTick(dt)
    if (what === 'live') this.#emit('live', { rn: m.round })
    if (what === 'over') this.#emit('over', { win: m.winner, why: m.why, sc: m.score })
    if (what === 'next') this.spawnAll()
    if (what === 'results') this.#emit('results', { sc: m.score })
    this.#stepLatePads()
    this.pings.tick(dt)

    for (const s of this.players.values()) {
      if (s.meleeCd > 0) s.meleeCd -= dt
      if (s.rocketCd > 0) s.rocketCd -= dt
      if (s.pingCd > 0) s.pingCd -= dt
      s.deadT = s.alive ? 0 : s.deadT + dt
      if (!s.alive) s.throwT = 0 // a throw they hadn't let go of dies with them
    }
    if (m.phase === 'live') {
      if (this.tdm) {
        this.#stepRespawns(dt)
        this.#stepPadsBack(dt)
      }
      this.#stepBots(dt)
      if (!this.range) for (const s of this.players.values()) s.vitals.tick(dt, { sprinting: s.body.holdsRecharge })
      this.#stepGrenades(dt)
      this.#stepRockets(dt)
      this.#stepDrops(dt)
    }
    this.#publish()
  }

  /** Humans: copy what their copy reports. */
  #readHumans() {
    for (const s of this.players.values()) {
      if (s.bot) continue
      const row = this.net.inputs[s.id]
      if (!row || row.x === undefined) continue
      s.input = row
      // A human's own fire counter rising is a shot, hit or miss: it drops their spawn shield.
      if (s.guardT > 0 && row.fs > s.shotsFired) s.guardT = 0
      applyInputRow(s, row, s.alive && this.match.phase !== 'pre')
    }
  }

  #stepBots(dt) {
    const world = { map: this.map, rnd: this.rnd, phase: this.match.phase, live: this.match.liveFor, players: [...this.players.values()].map((s) => s.view()), pads: this.pads, drops: this.drops }
    for (const s of this.players.values()) {
      if (!s.bot || s.dummy || !s.alive) continue
      const c = s.brain.think(s, world, dt)
      c.bot = true
      c.pace = s.arsenal.current.pace
      s.body.step(c, dt, this.map)
      const shots = s.arsenal.tick(dt, { trigger: c.trigger, triggerPressed: c.triggerPressed, reload: c.reload, swap: c.swap })
      if (shots) this.#fire(s, shots)
      if (c.grenade) this.#windUp(s)
      if (s.throwT > 0) {
        s.throwT -= dt
        if (s.throwT <= 0) this.#throw(s, s.eye(), aimDir(s.body.yaw, s.throwPitch))
      }
      if (c.take !== undefined) this.#takePad(s, c.take)
      if (c.takeDrop !== undefined) this.#takeDrop(s, c.takeDrop)
      if (c.melee) this.#melee(s)
      s.weapon = s.arsenal.current.code
      s.reloading = s.arsenal.current.reloading
    }
  }

  /** Write net.state for every copy to draw. */
  #publish() {
    const state = this.net.state
    state.m = matchRow(this.match, this.mapName, this.range)
    state.p ??= {}
    for (const s of this.players.values()) state.p[s.id] = soldierRow(s)
    for (const id of Object.keys(state.p)) if (!this.players.has(id)) delete state.p[id]
    state.pads = this.pads.map((p) => (p.on ? 1 : 0))
    state.g = {}
    for (const n of this.grenades) state.g[n.id] = { x: n.g.x, y: n.g.y, z: n.g.z }
    state.r = {}
    for (const n of this.rockets) state.r[n.id] = rocketRow(n.r)
    state.dr = {}
    for (const d of this.drops) state.dr[d.id] = dropRow(d)
    // Pings go to the pinger's team only: each human's private view holds their own team's.
    for (const s of this.players.values()) if (!s.bot) this.net.privateView(s.id).pg = this.pings.rowsFor(s.team)
  }
}

/** Practice: a stand-in for net with the same shape, where you are the host and the only human. */
export class LocalSession {
  constructor({ me = 'you', spectate = false } = {}) {
    this.status = 'playing'
    this.connection = 'connected'
    this.me = me
    this.hostId = me
    this.isHost = true
    this.players = spectate ? [] : [me]
    this.away = []
    this.maxPlayers = 1
    this.state = {}
    this.view = {}
    this.inputs = {}
    this.mine = {} // your private view, as net.mine
    this.privateViews = {} // the host's private view for each player (here: only you)
    this.stats = { sentBytes: 0, receivedBytes: 0 }
    this.listeners = {}
  }
  slot(id) {
    return this.players.indexOf(id)
  }
  on(type, fn) {
    ;(this.listeners[type] ??= []).push(fn)
    return () => (this.listeners[type] = this.listeners[type].filter((f) => f !== fn))
  }
  privateView(id) {
    return (this.privateViews[id] ??= {})
  }
  setInput(v) {
    this.inputs[this.me] = v
  }
  event(name, data) {
    for (const fn of this.listeners.event ?? []) fn({ name, data, from: this.me })
  }
  update() {
    this.view = this.state
    this.mine = this.privateViews[this.me] ?? {}
  }
  disconnect() {
    this.status = 'idle'
  }
}
