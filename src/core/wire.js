// What goes over the network, in one place. The host writes net.state each frame; every copy reads
// net.view. Keys are short to keep each frame small, so this table says what each one means.
//
// net.state.m, the match:
//   ph   phase: 'pre' | 'live' | 'over' | 'results'      t    seconds left in the phase
//   rn   round number                                    sc   rounds won [red, blue]
//   win  the round just over: 0 red, 1 blue, -1 draw     why  how it ended
//   map  map name                                        mp   match point [red, blue] as 0 / 1
//   range  1 on the Shooting Range                       md   mode: 'elimination' | 'tdm' (rules.js)
//   lim  score to win: rounds, or kills in Team Deathmatch (there sc is each team's kills)
//
// net.state.p[id], each soldier:
//   n   name          t   team            b   1 for a bot
//   x y z  feet       yw  yaw             pt  pitch
//   cr  crouched      sl  sliding         sp  sprinting
//   al  alive         sh  shield          hp  health
//   w   gun in hand   rl  reloading       gn  grenades left
//   fs  shots fired   tn  grenades thrown ml  melee swings   (counters: a rise means it just happened)
//   tw  throws wound up (the arm goes back; the grenade, and tn, follow TUNING.grenade.windup later)
//   k   kills         d   deaths
//   lf  life: rises each time the host stands them at a spawn      iv  1 under a spawn shield
//   rs  whole seconds until they respawn (Team Deathmatch, while dead)
//
// net.state.su, the room's match setup (room-setup.js), written by the host in the room and at each start:
//   md mode   map   n team size   sk bot skill   lim score to win   tl time limit   rsp respawn wait
//
// net.state.pads: [0 | 1 per map.pads], whether each pickup is out.   net.state.g: { [id]: { x, y, z } } live grenades.
// net.state.r: { [id]: { x, y, z, d: [dx, dy, dz] } } live rockets: where each is and the way it flies (unit).
//
// net.state.dr: { [id]: row } what dead soldiers dropped, lying there until taken or the round ends
// (with respawns, until taken or TUNING.pickup.dropLife seconds have passed):
//   x y z  where it lies
//   w   a gun's code (hold Reload to take it), with  mg  rounds in its magazine and  rs  in reserve
//   n   grenades (walk over them); a row has either w or n
//
// net.setInput (each human's copy → the host): x y z yw pt cr sl sp w fs rl tw, as above, and
//   hr  holding the recharge: sprinting, or a jump or slide out of a sprint (body.js holdsRecharge)
//   lf  the life their copy is playing: the host takes no position from an earlier life (it has stood
//       them at a new spawn, and their copy hasn't moved there yet)
//   mg  rounds in the magazine of the gun in your hands, and  rs  in its reserve (so it drops with what's left;
//       not the soldier row's rs, which is seconds to a respawn)
//
// Events a copy sends the host: 'take' { pad: i } for a pad's gun, { drop: id } for a dropped one.
// The host answers 'gave' { to, w, pad } or { to, w, drop, mg, rs }; 'nades' { to, n } when someone
// walks over dropped grenades.
//
// net.mine (the host's private view for one player: nobody else receives it):
//   pg  your team's live pings (pings.js), { [pinger's id]: { n, x, y, z, e } }
//       n  the ping's number (a new n from the same soldier is a new ping)    x y z  the spot
//       e  1 when it marks an enemy who was in the pinger's sight
//
// Reports (net.event from a human's copy; the host checks each one, sim.js #onReport):
//   shot { to, dmg, head, code }   melee { to?, behind? }   nade { o, d }   take { pad } or { drop }
//   rocket { o, d }   the Hammer fired: from o (the eye) along unit d. The host flies it and works out the blast
//   ping { x, y, z, to? }          to: the enemy under the crosshair, if any

/** A live rocket's row in net.state.r. */
export const rocketRow = (r) => ({ x: r.x, y: r.y, z: r.z, d: r.dir })

/** A soldier's row in net.state.p. */
export function soldierRow(s) {
  const b = s.body
  return {
    n: s.name, t: s.team, b: s.bot ? 1 : 0,
    x: b.x, y: b.y, z: b.z, yw: b.yaw, pt: b.pitch,
    cr: b.crouch ? 1 : 0, sl: b.slideT > 0 ? 1 : 0, sp: b.sprinting ? 1 : 0,
    al: s.alive ? 1 : 0, sh: Math.ceil(s.vitals.shield), hp: Math.ceil(s.vitals.health),
    w: s.weapon, fs: s.shotsFired, rl: s.reloading ? 1 : 0, tn: s.throws, tw: s.windups, ml: s.melees, k: s.kills, d: s.deaths, gn: s.grenades,
    lf: s.life, iv: s.guardT > 0 ? 1 : 0, rs: Math.ceil(s.respawnIn)
  }
}

/** The match row, net.state.m. */
export function matchRow(m, mapName, range = false) {
  return {
    ph: m.phase, t: Math.max(0, m.timeLeft), rn: m.round, sc: [...m.score], win: m.winner, why: m.why, map: mapName,
    mp: m.matchPoint.map((v) => (v ? 1 : 0)), md: m.rules.mode, lim: m.rules.scoreLimit,
    ...(range ? { range: 1 } : {})
  }
}

/** A drop's row in net.state.dr (sim.js keeps it as { id, x, y, z } with w, mag, reserve or n). */
export function dropRow(d) {
  return d.w ? { x: d.x, y: d.y, z: d.z, w: d.w, mg: d.mag, rs: d.reserve } : { x: d.x, y: d.y, z: d.z, n: d.n }
}

/** What your copy reports each frame (net.setInput): your body, the gun in your hands and its ammo, shots fired, reloading. */
export function inputRow(body, { weapon, shotsFired, reloading, windups = 0, life, mag, reserve }) {
  return {
    x: body.x, y: body.y, z: body.z, yw: body.yaw, pt: body.pitch,
    cr: body.crouch ? 1 : 0, sl: body.slideT > 0 ? 1 : 0, sp: body.sprinting ? 1 : 0, hr: body.holdsRecharge ? 1 : 0,
    w: weapon, fs: shotsFired, rl: reloading ? 1 : 0, tw: windups, lf: life, mg: mag, rs: reserve
  }
}

/** A human's report, applied to their soldier on the host. moveBody: false while frozen or dead. */
export function applyInputRow(s, row, moveBody) {
  // A report from before their last respawn is where they died, not where they stand now.
  if (moveBody && (row.lf === undefined || row.lf === s.life)) {
    Object.assign(s.body, { x: row.x, y: row.y, z: row.z, yaw: row.yw, pitch: row.pt, crouch: !!row.cr, sprinting: !!row.sp, fromSprint: !!row.hr })
    s.body.slideT = row.sl ? 0.1 : 0 // any slide time: the host only needs to know they're low
  }
  s.weapon = row.w ?? s.weapon
  if (row.mg !== undefined && (row.lf === undefined || row.lf === s.life)) s.ammo = { mag: row.mg, reserve: row.rs } // not the gun of a life they've left
  if (row.fs !== undefined) s.shotsFired = row.fs
  if (row.tw !== undefined) s.windups = row.tw
  s.reloading = !!row.rl
}

/** A soldier row as the plain shape traces and melee work with. */
export const rowView = (id, p) => ({ id, team: p.t, alive: !!p.al, x: p.x, y: p.y, z: p.z, yaw: p.yw, crouch: !!p.cr, slide: !!p.sl })
