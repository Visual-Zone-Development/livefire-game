// Every gameplay number in one place (DESIGN.md is the source; keep them in step).
// Lengths in metres, times in seconds, speeds in metres per second.

export const TUNING = {
  // A soldier's body: the collision cylinder and the eye.
  body: {
    radius: 0.38,
    height: 1.8,
    crouchHeight: 1.15,
    eye: 1.62,
    crouchEye: 1.0,
    chest: 1.15, // where bots aim at the body, and look for you
    crouchChest: 0.75,
    stepHeight: 0.55
  },

  // Keep the gun up through more of a crossing. Sprint still wins over distance.
  move: {
    walk: 7.45,
    sprint: 9.1,
    crouchSpeed: 3.2,
    accelGround: 125,
    brakeGround: 180, // m/s² when shedding speed or reversing direction
    stepLength: { walk: 1.7, run: 2.2 }, // metres per foot contact
    botAccel: 70, // navigation and waypoint braking are tuned for the original run-up
    accelAir: 18,
    airSteer: 5, // extra lateral acceleration during a running jump
    ledgeGrace: 0.075, // jump just after walking off an edge
    jumpBuffer: 0.10, // accept a press just before touchdown
    slideBuffer: 0.12, // crouch into a landing slide while still holding the button
    gravity: 16, // on players; grenades and ragdolls fall at objectGravity
    objectGravity: 22,
    jumpVel: 6.7, // about 1.4 m high, about 0.84 s in the air
    slideSpeed: 12.5,
    slideMinSpeed: 8.0,
    slideTime: 0.8,
    slideFriction: 6.0,
    slideCooldown: 1.0,
    clamberReach: 2.2,
    clamberTime: 0.3,
    clamberExit: 0.6, // × walk: how fast you step off the top of a ledge you pulled up onto
    slideEntrySlack: 1.5, // m/s below slideMinSpeed that a slide still starts from a sprint
    slideGrace: 0.35, // seconds after you stop sprinting that crouch still starts a slide (rolling a finger from Shift to Ctrl)
    slideEndSlack: 0.5, // m/s above crouchSpeed where a slide runs out
    hardLanding: 6, // m/s falling or faster: a landing you hear and feel
    knockTime: 0.5, // seconds after a blast's push that the ground grips only at knockGrip, so a shove carries you
    knockGrip: 9 // m/s² the ground slows (or steers) you by while a blast's push lasts (accelGround otherwise)
  },

  // Looking around, and the camera.
  look: {
    lookSpeed: 3.2, // radians per second at full stick, sensitivity 5
    pitchShare: 0.75, // the stick and arrow keys turn up and down at this share of their side-to-side speed (vertical look speed 5)
    mouseSpeed: 0.0024, // radians per pixel at sensitivity 5
    fov: 82, // degrees across, the base view (Halo Infinite's default is 78); a Controls setting changes it
    sprintFov: 8, // degrees added at full sprint: it was 5, too little to notice (owner, 2026-12-21)
    slideFov: 11,
    pitchLimit: 1.45,
    wheelGap: 0.15 // seconds: a burst of mouse-wheel events closer together than this is one weapon swap
  },
  deathCam: {
    time: 3.5, // seconds the camera watches your own body after you go down, before a teammate's view
    back: 3.0, // metres behind and above the body
    fov: 68 // degrees: tighter than your own view, so the body isn't tiny
  },

  // Shields and health.
  vitals: {
    shield: 70,
    health: 45,
    lowShield: 0.3, // of a full shield: at or under this your shield crackles (sound/alarm.js)
    regenDelay: 4,
    shieldRegen: 45
  },

  // Rounds and the match.
  round: {
    preTime: 3,
    liveTime: 120,
    overTime: 6,
    winsNeeded: 5
  },

  // Team Deathmatch (round.js, sim.js): one long round with respawns; a kill scores a point.
  tdm: {
    killsToWin: 40,
    time: 480, // the clock: when it runs out the team with more kills wins
    respawn: 5, // seconds from dying to standing again
    padBack: { carbine: 30, ranger: 30, anvil: 30, scattergun: 30, longshot: 90, hammer: 90 } // seconds after a pickup is taken until it is back on its pad
  },

  // What whoever sets a match up can choose (rules.js; Match setup and the online room offer these).
  // The defaults are the numbers in `round` and `tdm` above.
  options: {
    elimination: { scoreLimit: [3, 5, 7], timeLimit: [90, 120, 180] },
    tdm: { scoreLimit: [15, 25, 40, 50, 60], timeLimit: [300, 480, 600, 900], respawn: [3, 5, 8] }
  },

  // Where you come back in Team Deathmatch (spawns.js). Every spot is scored when someone respawns:
  // one an enemy can see, or stands near, is never chosen while there is a better one.
  spawn: {
    protect: 2.5, // seconds of spawn shield: nothing hurts you until it runs out, or you shoot, swing or throw
    sight: 70, // metres: an enemy this close with a clear line to a spot sees it
    seenCost: 100, // off a spot's score when an enemy sees it
    danger: 14, // metres: an enemy within this of a spot counts against it, more the closer they are
    dangerCost: 60,
    far: 34, // metres from the nearest enemy that still count in a spot's favour (a point each)
    mates: [4, 20], // metres: a teammate this near (but not on top of you) is worth mateBonus
    mateBonus: 8,
    deathAvoid: 14, // metres from where you just died that count against a spot (not straight back into it)
    deathCost: 25,
    reuse: 4, // seconds a spot counts against itself after someone spawned on it
    reuseCost: 30,
    blastCost: 100, // a live grenade within its blast radius of the spot
    crowd: 1.3, // metres: nobody spawns this close to someone standing
    choice: 5 // points: the pick is random among spots within this of the best, so it can't be predicted
  },

  // Guns in general (each gun's own numbers are in WEAPONS below).
  weapons: {
    swapTime: 0.35, // seconds to ready a heavy weapon
    drawTime: { sidearm: 0.25, smg: 0.28, carbine: 0.30, scattergun: 0.32, ranger: 0.32, anvil: 0.45 },
    sustain: 0.1, // seconds past its fire gap that a gun still counts as firing (its settle and fireWalk), so neither flickers between shots
    sprintSpread: 2, // × a gun's spread for a shot fired while sprinting
    pressBuffer: 0.12 // seconds a semi-auto press during cycling, draw or reload is kept, to fire the moment it's ready
  },

  // What a shot has to hit (weapons.js hitboxes): a capsule for the body and a sphere for the head.
  hitbox: {
    bodyRadius: 0.36,
    bodyBottom: 0.3, // the capsule's lower centre, above the feet
    bodyTopInset: 0.42, // the capsule's upper centre, below the top of the head
    headRadius: 0.21,
    headLift: 0.02, // the head sphere's centre, above the eye
    headFirst: 0.15 // metres: a ray that reaches the head within this much of the body counts as a headshot
  },

  // Your hits shown the moment you fire (match/hit-predict.js), before the host confirms them.
  hitFeel: {
    ledgerTime: 0.35, // seconds your own last hit on someone is a better guess at their shield than the host's (late) number
    confirmWindow: 0.8, // seconds a guess waits for the host's confirmation (a slow connection's round trip, and then some)
    // The shield shell on a soldier you hit (render/shield-shell.js, soldiers.js): Halo's flare.
    shell: {
      hitMin: 0.4, // how bright a hit on a full shield lights it (0..1); an empty one blazes at 1
      hitTime: 0.3, // seconds a hit's light takes to fade
      popTime: 0.28, // seconds the shell burns white, swells and goes as the shield breaks
      weakPeak: 0.45, // the brightest a weak shield's (under 30%) flicker gets between hits
      inflate: 0.035, // metres the shell stands off the body
      swell: 0.14, // metres more it swells out as it breaks
      face: 0.06, // brightness where the shell faces you, against 1 at its edges
      edgePower: 2.5, // how tightly the light gathers at the edges (fresnel power)
      aura: 0.45 // the glow around the body at full light
    }
  },

  // Every blast (rockets and frags). Owner's call, 2026-12-09: blasts push players as in Halo, your own
  // too, so you can rocket- or grenade-jump, and your own blast hurts you at half (it was full, 2026-12-08),
  // so a rocket at your feet costs your shield and a little health but doesn't kill you from full.
  // Teammates' blasts push you but never hurt you (no friendly fire).
  blast: {
    selfScale: 0.5 // × the damage your own blast does to you
  },

  // The Hammer's rockets (rockets.js): straight and slow enough to dodge at range; the blast is a frag's
  // shape, bigger. It kills from full (115) within about 3 m and breaks a full shield out to about 4.5 m.
  // Owner, 2026-12-08: "needs to be more powerful"; it was 128 over 5 m, which killed only within about 1.6 m.
  rocket: {
    speed: 30, // metres a second
    damage: 160, // at the centre of the blast; falls off with the square of the distance, to 0 at the radius
    radius: 6,
    blastLift: 0.15, // the blast starts this far above where it burst, so the floor doesn't block it
    size: 0.12, // radius, for touching walls and soldiers
    fireFrom: 0.8, // metres in front of the eye that it leaves the tube
    life: 4, // seconds of flight before it bursts in the air (120 m)
    substep: 0.25, // metres per piece of a frame's flight: it can't skip through a wall or a soldier
    // The push (weapons.js blastPush), falling off with the square of the distance as the damage does:
    // away from the blast at pushSpeed m/s at the centre, and at least pushLift of it upward. At your feet
    // that throws you about 2.5 m up (gravity 16), nearly twice a jump; 2 m away, a shove of about 8 m/s
    // with a small hop.
    pushSpeed: 9,
    pushLift: 5
  },

  // Frag grenades (grenades.js).
  grenade: {
    damage: 120, // at the centre; falls off with the square of the distance
    radius: 5,
    fuse: 1.7,
    speed: 20, // metres per second
    lift: 4,
    perRound: 2,
    carry: 2, // the most you hold: grenades a soldier drops top you up to this, no further
    bounce: 0.56,
    size: 0.1, // radius, for bouncing off the map
    throwFrom: 0.6, // metres in front of the eye that it leaves your hand
    windup: 0.2, // seconds from the press to the release: the arm cocks back first, and every copy sees it start
    throwTime: 0.7, // seconds the whole first-person throw takes (the release is windup into it)
    rollFriction: 0.76, // × its speed across the floor on each bounce
    restBelow: 0.6, // m/s: a bounce slower than this stops it
    blastLift: 0.15, // the blast starts this far above the grenade, so the floor it lies on doesn't block it
    pushSpeed: 7, // its push (see rocket): less than a rocket's; at your feet, about 1.5 m up
    pushLift: 4
  },

  // Melee (melee.js, owner's call: Halo-style): 70 damage (two kill), from behind kills, a lunge at a
  // target in your sights out to lungeReach metres.
  melee: {
    damage: 70,
    range: 2.2, // metres to their chest for the blow to land
    lungeReach: 3.5, // metres out to which you lunge at someone in your sights
    cone: 0.45, // radians either side of your aim (plus their body's width)
    backArc: 2.09, // radians (120°) of their back where a blow kills outright
    cooldown: 0.9,
    swing: 0.35, // seconds the first-person swing takes; the blow lands at its peak
    lungeSpeed: 12, // m/s
    lungeStop: 1.0, // the lunge stops this far from them
    lungeMaxTime: 0.25, // seconds a lunge lasts at most
    lungeExit: 0.5 // × walk: the speed you carry out of a lunge
  },

  // Bullet magnetism (weapons.js magnetize): how far, in degrees, a near miss is bent onto a target,
  // within the gun's aim-assist range (AIM.range); halved while zoomed. The Scattergun's pellets
  // aren't bent. Owner's call: the first values (2.4x these) felt too strong.
  // The Longshot only ever fires with magnetism scoped, so its 0.4 is 0.2 in use (owner's ask,
  // 2026-12-06: better assist for the sniper): about 14 cm of forgiveness at 40 m.
  magnet: { smg: 0.5, sidearm: 0.3, carbine: 0.3, ranger: 0.3, anvil: 0.3, scattergun: 0, longshot: 0.4, hammer: 0 },

  // Weapon pads, and what a soldier drops when they die (the gun in hand, the grenades left).
  pickup: {
    range: 1.6, // metres across the floor from a pad's centre, or a dropped gun, to take it
    reachHeight: 1.2, // metres up or down from the pad or the drop
    hold: 0.3, // seconds you hold Reload to take a gun (a tap reloads)
    // Seconds into a live round that a gun's pad comes on, by weapon code. Empty: every pickup is out
    // from the start (owner's call, 2026-12-06: the Longshot no longer waits 30 s). A mode or a new
    // power weapon that should arrive late gets a line here.
    delay: {},
    hostSlack: 0.6, // extra metres the host allows on a human's report (they moved since)
    hostHeight: 1.5,
    grenadeRadius: 1, // metres across the floor: walk this close to dropped grenades and they're yours
    dropApart: 0.45, // metres to each side of where they fell that the gun and the grenades land
    dropFall: 6, // metres a drop falls at most to reach the floor (someone killed in the air)
    dropLife: 30 // seconds a drop lies before it goes, in a match with respawns (Team Deathmatch); in Breakout it lies until the round ends
  },

  // The Shooting Range.
  range: {
    respawn: 2.5, // seconds until a dropped dummy stands up again
    walkRate: 0.7 // how fast a walking dummy paces (radians a second of its back-and-forth)
  },

  // Bots (bots.js). How good they are is BOT_SKILL, below; these are how they behave.
  bots: {
    visionHz: 8, // looks around this many times a second
    sight: 70, // metres they can see
    fov: 110, // degrees of view: they don't see behind them, so you can flank them (pass 9)
    hearing: 40, // metres they hear gunfire from, in any direction, and turn to it
    blastRange: 4.5, // metres: a bot with the Scattergun closes in to this before it holds and strafes
    retreatHealth: 25, // with no shield and this much health or less, a bot breaks off to recharge
    retreatUntil: 0.6, // …until its shield is back to this share of full
    retreatFor: 8, // seconds a retreat lasts at most
    standGround: 6, // metres: an enemy this close gets fought, retreating or not
    firstGrenade: [3, 5], // seconds before the first throw: at least, plus up to
    aimWobble: [0.35, 0.4], // seconds between aim-error rerolls: at least, plus up to
    verticalError: 0.6, // × their aim error, up and down
    closeRange: 12, // metres: inside this they want the SMG or Scattergun, outside the others
    swapCooldown: 1.5,
    fireCone: 0.07, // radians off target (plus their skill's error) they'll still shoot
    burstTime: 0.9, // seconds of shooting before a pause (their skill's burstPause)
    grenadeRange: [7, 25], // bank short throws into the floor, throw level across a lane
    grenadeCooldown: [6, 6], // seconds between tries: at least, plus up to
    lob: [[7, -1.22], [12, -0.94], [14, -0.62], [16, -0.27], [20, -0.1], [25, 0.03]], // distance, pitch correction (radians)
    strafeTime: [0.5, 0.8], // seconds per strafe direction: at least, plus up to
    closeInBeyond: 24, // metres: walk at the enemy from farther than this
    backOffWithin: 5, // metres: back off from closer than this
    meleeStep: 0.6, // metres past melee range at which they step in to swing
    meleeReach: 0.9, // × melee range: close enough to swing
    meleeRate: 6, // swings a second at most (× their skill's melee)
    laneWidth: 8, // metres from their lane's route that a pickup counts as "in lane"
    padDetour: 22, // metres they go out of their way for a pickup
    dropDetour: 10, // metres they go out of their way for a better gun someone dropped
    huntMemory: 8, // seconds they chase where they last saw someone
    waypointReach: 2.5, // metres: close enough to a route waypoint to head for the next
    midUntil: 25, // seconds into a round: no lanes on the map → hold mid until then, then push
    repath: 2.5, // seconds between path plans
    minTurn: 5, // radians a second they turn at least while walking
    stuckAfter: 1.5, // seconds between checks that they've moved
    stuckWithin: 0.4, // metres: moved less than this, they're stuck
    sweepWithin: 3, // metres from the end of a lane (or push point) that counts as there
    rocketSafe: 1.5, // metres beyond the rocket's blast radius: closer than this a bot won't fire the Hammer, and swaps off it
    rocketAimHeight: 0.15, // metres above the target's feet that a bot aims a rocket
    rocketLead: 0.9, // × the target's motion over the rocket's flight that a bot leads by
    trackRate: 6 // how fast a bot's sense of its target's speed catches up (a second's share per frame)
  },

  // Pings (pings.js): marking a spot, or an enemy in view, for your team.
  ping: {
    life: 5, // seconds a ping shows
    fade: 0.6, // …fading out over the last this many
    cooldown: 1.5, // seconds between one soldier's pings
    range: 150, // metres a ping reaches
    hostSlack: 5, // extra metres the host allows on a reported spot
    botHears: 45 // metres: a bot this close to a teammate's enemy ping goes to look
  },

  // Online.
  net: {
    tradeWindow: 0.25, // seconds after you die that the host still takes your shots and throws (they crossed the kill on the wire)
    meleeLag: 0.8, // extra metres of reach the host allows on a human's melee report
    rocketSlack: 0.75 // × the Hammer's fire gap: the host takes a human's next rocket this soon (their reports can bunch up)
  }
}

/** Controller aiming (aim.js): the stick's response curve and Halo-style aim assist. */
export const AIM = {
  deadzone: 0.07, // radial: below this the stick does nothing (a Controls setting changes it)
  curve: 1.85, // response exponent: fine control near the centre, speed at the edge
  accelDelay: 0.15, // hold the stick fully over this long…
  accelTime: 0.25, // …then turn speed ramps up over this long…
  accelBoost: 0.65, // …to this much faster (horizontal only), for quick 180s
  // The Look acceleration setting: × accelBoost (Normal is the numbers above).
  accelLevels: { off: 0, low: 0.5, normal: 1, high: 1.6 },
  friction: 0.45, // look speed while the crosshair is over a target
  frictionScale: 1.7, // how much bigger than the real hitbox friction acts
  magnetCone: 0.07, // radians beyond the enlarged hitbox where the pull starts
  magnetRate: 0.85, // radians per second, at most
  targetRadius: 0.42, // a soldier's chest, for working out how big they look
  spanBelow: 0.35, // metres below the chest where the line the assist works toward starts (it ends mid-head)
  // How far each weapon's assist reaches, in metres: friction, pull and bullet magnetism all stop past
  // it, and, as in Halo, it is where the reticle turns red over an enemy (weapons.js reticleRange).
  // Every gun needs its own (a test checks); a gun left out gets none. The Hammer has none: you lead
  // its rockets yourself. The Longshot's applies only scoped (WEAPONS.longshot.scopedAssist).
  // Owner, 2026-12-09: "the ranges are too long, I can use the sidearm across most maps"; they were
  // SMG 26, Sidearm 50, Carbine 60, Scattergun 14, Longshot 90.
  range: { smg: 18, sidearm: 30, carbine: 40, ranger: 40, anvil: 30, scattergun: 10, longshot: 70, hammer: 0 },
  // A red reticle for a gun with no assist (the reticle still tells you a rocket can reach them).
  redRange: { hammer: 30 },
  zoomPower: 0.5, // stick and arrow-key look slows by zoom^-this while zoomed (the mouse has its own, in local-player.js)
  // A gun's own assist while it is zoomed, over the numbers above. The Longshot (owner's ask,
  // 2026-12-06): through a 5× scope a target is small and a turn of the stick crosses the view fast,
  // so the stick slows more (lookPower), the crosshair sticks harder and over a wider zone, and the
  // pull starts closer in and is gentler, so it steadies a tracking aim without dragging the view.
  scoped: {
    longshot: { friction: 0.3, frictionScale: 2.4, magnetCone: 0.025, magnetRate: 0.3, lookPower: 0.8 }
  }
}

/**
 * Weapon stats. dmg is per bullet (per pellet for the Scattergun). fireGap is the time between
 * shots, or between the starts of bursts. head: 'kill' kills an unshielded target with a headshot,
 * 'always' kills with any headshot. falloff: [from metres, to metres, damage multiplier beyond].
 */
export const WEAPONS = {
  // The shield stripper (owner's call, 2026-11-20): 1.5x on shields, so it beats the Sidearm up close
  // (~1.2 s to kill) and sets up a melee fast (10 hits break a full shield, 0.6 s).
  smg: { name: 'SMG', auto: true, dmg: 5, shieldMult: 1.5, fireGap: 1 / 15, mag: 48, reserve: 144, spread: 0.018, zoom: 0, reload: 1.6, range: 60, falloff: [15, 25, 0.6], head: null },
  // A Halo 5-style hand cannon, quicker since 0.22.0 (owner's call, 2026-12-05: faster, same kill time):
  // 6 body shots break a full shield and the 7th to the head kills (6 × 0.16 = ~0.96 s, as before);
  // ten body shots kill (1.44 s, as before). Was 18 damage every 0.24 s from 12-round magazines.
  sidearm: { name: 'Sidearm', auto: false, dmg: 12, fireGap: 0.16, mag: 16, reserve: 48, spread: 0.003, hipSpread: 0.008, zoom: 2, reload: 1.25, range: 120, head: 'kill' },
  // A battle rifle (owner's call, 2026-11-19: stronger than the Sidearm): 3 bursts break a full
  // shield, the 4th to the head kills (~0.90 s).
  carbine: { name: 'Carbine', auto: false, dmg: 8, burst: 3, burstGap: 0.06, fireGap: 0.3, mag: 36, reserve: 72, spread: 0.004, hipSpread: 0.009, zoom: 2, reload: 1.8, range: 140, head: 'kill', pickup: true },
  // A marksman's rifle (owner, 2026-12-26, off the concept page): one careful shot at a time. 3 body shots
  // break a full shield and the 4th to the head kills (0.99 s); 5 body shots kill (1.32 s). It loses to the
  // Carbine up close, and past the Carbine's 40 m its 3x scope and exact shot win.
  ranger: { name: 'Ranger', auto: false, dmg: 24, fireGap: 0.33, mag: 12, reserve: 24, spread: 0.0015, hipSpread: 0.012, zoom: 3, reload: 2, range: 200, head: 'kill', pickup: true },
  // A support gun (owner, 2026-12-26, off the same page): 13 hits kill (1.2 s) with no headshot bonus. It opens
  // wide and tightens the longer you hold the trigger (settle: from the first spread to the second over so many
  // seconds of fire; it loosens again in `rest` seconds off the trigger), and you walk at fireWalk of your speed.
  anvil: { name: 'Anvil', auto: true, dmg: 9, fireGap: 0.1, mag: 60, reserve: 60, spread: 0.045, settle: { to: 0.012, time: 1, rest: 0.5 }, fireWalk: 0.6, zoom: 0, reload: 3.5, range: 90, falloff: [30, 45, 0.6], head: null, pickup: true },
  scattergun: { name: 'Scattergun', auto: false, dmg: 15, pellets: 10, fireGap: 0.7, mag: 6, reserve: 6, spread: 0.07, zoom: 0, reload: 2.4, range: 20, falloff: [4, 9, 0.15], head: null, pickup: true },
  // Unscoped (owner's call, 2026-11-20): it shoots exactly where the reticle is, with no aim assist or
  // magnetism (scopedAssist); scoped, both work as on the other guns. A body shot does 80 (was 100,
  // which left 15 health that never comes back): two body shots or any headshot kill.
  longshot: { name: 'Longshot', auto: false, dmg: 80, fireGap: 0.8, mag: 4, reserve: 4, spread: 0, scopedAssist: true, zoom: 5, zoom2: 10, reload: 2.2, range: 300, head: 'always', pickup: true, power: true },
  // A rocket launcher (owner, 2026-12-08). It fires a rocket (rockets.js, TUNING.rocket) in place of a
  // traced shot; dmg is the blast at its centre. No aim assist: you lead your target.
  hammer: { name: 'Hammer', auto: false, projectile: 'rocket', dmg: 160, fireGap: 1, mag: 2, reserve: 2, spread: 0, zoom: 2, reload: 2.5, range: 120, head: null, pickup: true, power: true }
}
export const WEAPON_CODES = Object.keys(WEAPONS)
/** The letter each gun's pad shows on match setup's map (build_plans.py writes the same; no two pickups share one). */
export const GUN_TAGS = { smg: 'M', sidearm: 'P', carbine: 'C', ranger: 'R', anvil: 'A', scattergun: 'S', longshot: 'L', hammer: 'H' }
export const LOADOUT = ['smg', 'sidearm']

export const BOT_SKILL = {
  // headChance: aims for the head at a fresh target; finish: switches to the head once its shield is down
  easy: { reaction: 0.7, turn: 2.6, error: 0.085, headChance: 0.05, finish: 0.3, strafe: 0.4, grenade: 0.1, burstPause: 0.45, melee: 0.4 },
  normal: { reaction: 0.42, turn: 4.4, error: 0.045, headChance: 0.22, finish: 0.7, strafe: 0.75, grenade: 0.25, burstPause: 0.2, melee: 0.7 },
  hard: { reaction: 0.25, turn: 7, error: 0.022, headChance: 0.45, finish: 1, strafe: 1, grenade: 0.4, burstPause: 0.06, melee: 1 }
}

export const CALLSIGNS = ['Kestrel', 'Vega', 'Rook', 'Ion', 'Nova', 'Talon', 'Echo', 'Brick', 'Saber', 'Wren', 'Atlas', 'Pike']

/**
 * Where hands go on each gun, in the gun model's own space (metres; +z toward the muzzle, +y up),
 * read off tools/blender/grips.py renders. grip: right hand on the pistol grip; fore: left hand
 * (fore-grip, magazine or under the barrel); sight: the line the eye looks down when zoomed;
 * muzzle: where shots, flashes and tracers start. mag: where the left hand takes the magazine on a
 * reload. All read off side renders of the guns (tools/blender/guns.py output). butt (long guns): the middle of the stock's rear face, which sits in the right shoulder in third person. handR / handL (optional): { rot: [x, y, z] radians, off: [x, y, z] metres }, how each
 * hand sits on its point (the grip and the fore-grip) for this gun; the arms are bent back from there
 * (viewmodel.js). reloadTilt (optional): how far the gun rolls and
 * pitches toward you on a reload (1 = fpanim.js's full tilt). hip (optional): where the right hand sits unzoomed,
 * in place of FEEL.hip.
 */
export const GRIPS = {
  smg: { hip: [0.171, -0.213, 0.46], butt: [0, 0.015, -0.31], grip: [0, -0.043, -0.078], fore: [0, -0.039, 0.181], mag: [0, -0.078, 0.053], sight: [0, 0.134, 0.018], muzzle: [0, 0.053, 0.31], handR: { rot: [0.035, 0.19, 0], off: [0.033, -0.006, -0.028] }, handL: { rot: [-0.1, 0.06, 0.15], off: [-0.034, -0.009, -0.022] } },
  sidearm: { grip: [0, -0.048, -0.1], fore: [-0.03, -0.075, -0.095], mag: [0, -0.13, -0.108], sight: [0, 0.08, -0.115], muzzle: [0, 0.038, 0.15], hip: [0.118, -0.16, 0.40], reloadTilt: 0.92, handR: { rot: [0, 0.16, 0], off: [0.029, -0.002, -0.019] }, handL: { off: [0, 0.012, 0.01] } }, // two-handed: the left hand wraps under the right on the grip
  carbine: { hip: [0.185, -0.252, 0.52], butt: [0, 0.01, -0.43], grip: [0, -0.079, -0.059], fore: [0, -0.015, 0.267], mag: [0, -0.119, -0.188], sight: [0, 0.178, 0.03], muzzle: [0, 0.054, 0.425], handR: { rot: [0, 0.36, 0], off: [0.032, 0, -0.031] }, handL: { rot: [0, 0, 1.1], off: [-0.012, -0.04, 0] } },
  // The Ranger and the Anvil: their points are their models' (concept/guns/<code>.json "points").
  ranger: { hip: [0.186, -0.252, 0.525], butt: [0, 0, -0.42], grip: [0, -0.075, -0.018], fore: [0, -0.016, 0.3], mag: [0, -0.1, 0.143], sight: [0, 0.136, 0.05], muzzle: [0, 0.05, 0.705], handR: { rot: [0, 0.36, 0], off: [0.032, 0, -0.031] }, handL: { rot: [0, 0, 1.1], off: [-0.012, -0.04, 0] } },
  anvil: { hip: [0.2, -0.262, 0.5], butt: [0, 0, -0.39], grip: [0, -0.079, -0.038], fore: [0, -0.06, 0.33], mag: [0, -0.115, 0.14], sight: [0, 0.17, 0.04], muzzle: [0, 0.05, 0.72], handR: { rot: [0, 0.36, 0], off: [0.032, 0, -0.031] }, handL: { rot: [-0.1, 0.06, 0.15], off: [-0.034, -0.009, -0.022] } }, // the left hand on its upright fore-grip
  scattergun: { butt: [0, 0, -0.41], grip: [0, -0.066, -0.141], fore: [0, -0.01, 0.15], mag: [0, -0.09, 0.047], sight: [0, 0.113, -0.057], muzzle: [0, 0.075, 0.401], handR: { rot: [0, 0.36, 0], off: [0.032, 0, -0.031] }, handL: { rot: [0, 0, 1.1], off: [-0.012, -0.04, 0.06] } },
  longshot: { hip: [0.188, -0.253, 0.529], butt: [0, -0.02, -0.65], grip: [0, -0.105, -0.329], fore: [0, -0.04, 0.0], mag: [0, -0.105, -0.15], sight: [0, 0.142, -0.164], muzzle: [0, 0.037, 0.635], handR: { rot: [0, 0.36, 0], off: [0.032, 0, -0.043] }, handL: { rot: [0, 0, 1.1], off: [-0.012, -0.045, 0] } },
  // The Hammer's points are its model's (concept/guns/hammer.json "points", in the game's axes: x, z, -y); tests/gun-build.test.mjs keeps them in step.
  hammer: { hip: [0.3, -0.25, 0.5], butt: [0, 0, -0.49], grip: [0, -0.22, -0.17], fore: [0, -0.19, 0.243], mag: [0, 0, -0.41], sight: [-0.145, 0.115, -0.165], muzzle: [0, 0.05, 0.62], handR: { rot: [0, 0.36, 0], off: [0.032, -0.008, -0.031] } }
}

/**
 * First-person feel: where the gun sits, and how it and the view kick. Recoil is visual: the
 * camera kicks and springs back, but your aim (and where shots go) doesn't move.
 * kick: [view pitch up (rad), yaw torque (rad), gun push back (m), gun pitch up (rad)], shake: camera shake 0..1
 * roll: gun roll (rad), side: gun shove sideways (m). The gun's pitch, roll and side
 * spring back with a little overshoot (spring.js wobble), so each shot has weight.
 */
export const FEEL = {
  // The first-person melee swing (fpanim.js meleePose): keyframes at t (0..1 of TUNING.melee.swing) of
  // the gun's offset from where it's held: side (left -), lift, push (forward), pitch, yaw, roll.
  melee: [
    { t: 0 },
    { t: 0.2, side: 0.03, lift: -0.03, push: -0.05, pitch: 0.06, yaw: 0, roll: 0.12 }, // wind-up: back, to the right
    { t: 0.4, side: -0.1, lift: 0.04, push: 0.22, pitch: -0.05, yaw: 0.35, roll: -0.4 }, // the blow: forward, across, canted
    { t: 0.55, side: -0.095, lift: 0.037, push: 0.2, pitch: -0.04, yaw: 0.33, roll: -0.38 }, // held a beat
    { t: 0.73, side: -0.048, lift: -0.041, push: 0.036, pitch: 0.095, yaw: 0.14, roll: -0.24 },
    { t: 0.9, side: 0.008, lift: -0.012, push: -0.018, pitch: 0.025, yaw: -0.025, roll: 0.025 },
    { t: 1 }
  ],
  scale: 0.62, // the whole first-person rig (arms and gun) is drawn at this scale (the narrower 82° view already draws it about a quarter bigger than at 95°)
  viewFov: 82, // degrees across: the gun and arms are always drawn as in a view this wide, whatever the Field of view setting, sprint or slide make the world's (render/view-fov.js). GRIPS and the offsets here were tuned at 82
  hip: [0.17, -0.21, 0.5], // where the right hand holds the grip, relative to the eye (rig units)
  // Zoomed (Sidearm, Carbine, Longshot): the gun drops a little and is hidden past this much zoom,
  // as in Halo, so the optic never blocks the view; the HUD draws the zoomed reticle.
  zoomRate: 16, // shared by the lens, scope overlay and gun raise
  adsHide: 0.55,
  // Halo-style zoom (hud.js drawScope): a clear circle of radius r (px at 1280×800), everything
  // outside dimmed to `dim` (0..1 black). The 2× guns keep the scene readable around the circle; the
  // Longshot's scope is nearly black outside.
  scope: {
    carbine: { r: 225, dim: 0.62 },
    hammer: { r: 225, dim: 0.62 },
    ranger: { r: 270, dim: 0.74 },
    longshot: { r: 340, dim: 0.97, fine: true }
  },
  // Aim down sights: where the gun's sight point goes, relative to the eye (rig units), as you zoom.
  // The scoped guns rise toward the eye, then the HUD's scope takes over. The Sidearm has no optic
  // (owner's call): it stays up and you look down its slide, over the rear sight, still zoomed 2×.
  ads: {
    sidearm: { eye: [0, -0.012, 0.32] },
    carbine: { eye: [0, -0.01, 0.16] },
    ranger: { eye: [0, -0.01, 0.16] },
    longshot: { eye: [0, -0.01, 0.16] },
    hammer: { eye: [0, -0.01, 0.2] }
  },
  // The hands' fingers (render/finger-poses.js): the trigger finger stays squeezed this long after a shot (s).
  fingers: { squeeze: 0.12 },
  adsDrop: [-0.04, -0.08, -0.06], // where the gun heads as you zoom, before it's hidden (rig units)
  // Where each elbow sits, relative to the eye (rig units). Each forearm turns every frame to point
  // from its hand (on the gun) back to its elbow, so the hands stay on the gun and the arms never
  // swing across the view.
  elbows: { right: [0.24, -0.34, -0.1], left: [-0.24, -0.36, -0.06] }, // the shoulders: each arm (upper arm and forearm) points from its palm back here, so it always runs out of view
  throwElbow: [-0.26, -0.42, -0.4], // where the left arm (shoulder end) points while you throw: back and out
  throwGun: { drop: 0.04, pitch: 0.1 }, // how far the gun dips (rig units) and tips (rad) while you throw: it stays up, only the left hand leaves it
  heldNadeBloom: 0.15, // the band of the grenade in your hand in the glow pass (1 in the world): right by the eye, a full glow floods the screen
  // How stiff each of the viewmodel's springs is (spring.js; higher settles faster).
  springs: { view: 352, push: 510, gun: 470, sway: 90, dip: 195, pose: 110, sprintExit: 320, ready: 2304 },
  gunWobble: 0.57, // how much the gun's pitch, roll and side overshoot as they settle (spring.js wobble)
  // Speed for a full stride in m/s. Weapon-specific amplitudes live in first-person-feel.js.
  bob: { fullAt: 9.5 },
  // The sprint in your hands (first-person-feel.js weaponCarry) and in your eyes (strideView).
  sprint: {
    // How each gun is carried at full sprint, from where it's held: lower and tuck (back toward you) in rig
    // units, pitch, yaw (across the body) and roll in radians; stride is its share of the swing below.
    guns: {
      smg: { lower: 0.066, tuck: 0.034, pitch: 0.21, yaw: 0.49, roll: 0.32, stride: 1 },
      sidearm: { lower: 0.062, tuck: 0.065, pitch: 0.31, yaw: 0.3, roll: 0.26, stride: 1.12 },
      carbine: { lower: 0.072, tuck: 0.045, pitch: 0.18, yaw: 0.51, roll: 0.34, stride: 0.94 },
      ranger: { lower: 0.075, tuck: 0.043, pitch: 0.17, yaw: 0.47, roll: 0.31, stride: 0.88 },
      anvil: { lower: 0.1, tuck: 0.036, pitch: 0.2, yaw: 0.4, roll: 0.28, stride: 0.76 },
      scattergun: { lower: 0.076, tuck: 0.048, pitch: 0.23, yaw: 0.47, roll: 0.31, stride: 0.88 },
      longshot: { lower: 0.08, tuck: 0.039, pitch: 0.16, yaw: 0.43, roll: 0.27, stride: 0.82 },
      hammer: { lower: 0.12, tuck: 0.03, pitch: 0.2, yaw: 0.36, roll: 0.27, stride: 0.74 }
    },
    // What a sprint adds to the walk's swing, each way: across, up and down, and back with each footfall
    // (rig units), then the muzzle's dip, turn and roll (radians).
    swing: { side: 0.045, lift: 0.021, push: 0.018, pitch: 0.034, yaw: 0.05, roll: 0.036 },
    gather: 0.03, // the gun dips this far as it goes down into the sprint and as it comes back up
    // Your view: metres it drops with each footfall and sways across a stride, and the lean (radians).
    // It never moves your aim, and Reduced shake turns it off.
    view: { drop: 0.034, sway: 0.016, lean: 0.0075, rate: 9 } // rate: how fast it comes and goes, per second
  },
  recoil: {
    smg: { gunSpring: 1050, pushSpring: 1450, kick: [0.006, 0.004, 0.052, 0.073], roll: 0.017, side: 0.0025, shake: 0.05 },
    sidearm: { gunSpring: 950, pushSpring: 920, kick: [0.023, 0.006, 0.102, 0.36], roll: 0.056, side: 0.01, shake: 0.35 },
    carbine: { gunSpring: 940, pushSpring: 1250, kick: [0.006, 0.002, 0.038, 0.053], roll: 0.012, side: 0.003, shake: 0.05 }, // per round, three a burst (owner's call: the first values were too much)
    ranger: { gunSpring: 760, pushSpring: 860, kick: [0.026, 0.005, 0.105, 0.2], roll: 0.032, side: 0.007, shake: 0.32 },
    anvil: { gunSpring: 900, pushSpring: 1150, kick: [0.007, 0.005, 0.062, 0.06], roll: 0.02, side: 0.004, shake: 0.09 }, // ten a second: heavy in the hands, light on the view
    scattergun: { kick: [0.05, 0.01, 0.145, 0.42], roll: 0.079, side: 0.018, shake: 0.7 },
    longshot: { kick: [0.06, 0.008, 0.162, 0.37], roll: 0.055, side: 0.014, shake: 0.8 },
    // the gun's own kick is its firing clip (fp-clips.js HAMMER_FIRE); the springs add the view's jolt and a little shake on top
    hammer: { kick: [0.12, 0.018, 0.048, 0.085], roll: 0.016, side: 0.006, shake: 1 }
  },
  firePunch: { hammer: 0.03 }, // radians the field of view punches out on a shot, as on a kill (camera.js)
  // A blast near you jolts the view away from it: radians at its centre, fading to nothing by `reach`
  // metres, settling back `settle` times a second. Off with Reduced shake.
  blastShove: { pitch: 0.07, yaw: 0.06, reach: 12, settle: 6 },
  // Other soldiers' guns kick when they fire (soldier-rig.js): a spring (stiffness, overshoot) set going at
  // `speed`, which peaks near 1 a tenth of a second later, then each gun's share of it: the muzzle up
  // (radians), the gun back into the shoulder (metres) and the chest rocked back (radians).
  soldierRecoil: {
    stiff: 180, zeta: 0.45, speed: 24,
    smg: { pitch: 0.05, push: 0.015, lean: 0 },
    sidearm: { pitch: 0.14, push: 0.02, lean: 0 },
    carbine: { pitch: 0.05, push: 0.015, lean: 0 },
    ranger: { pitch: 0.11, push: 0.03, lean: 0.02 },
    anvil: { pitch: 0.05, push: 0.022, lean: 0.01 },
    scattergun: { pitch: 0.2, push: 0.05, lean: 0.05 },
    longshot: { pitch: 0.16, push: 0.04, lean: 0.04 },
    hammer: { pitch: 0.3, push: 0.1, lean: 0.12 }
  }
}
