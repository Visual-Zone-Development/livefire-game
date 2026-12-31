# Livefire: design brief

> A 4v4 arena shooter in a training simulation, with two modes: **Breakout** (round-based, below) and **Team Deathmatch** (respawns, first team to the kill limit). In Breakout:  Everyone spawns equal at opposite ends of a small, mirrored arena. Each player has one life per round. Wipe out the other team, or be ahead when the clock runs out. It's fast and fluid to move in, but fights take long enough that a good player can win them, and recharging shields give you a way out of a bad one.

*Status: phase 1, released for everyone · Version: 0.49.1* (phase 1 is what [Scope](#scope) lists; the rest waits for phase 2)

**Where it lives (owner, 2026-12-10: "can I release the game on PushPlay for others to play while still being able to do beta releases"):** this public repo, listed on PushPlay's Discover from `main`, with the Beta channel published from `beta`. It started from 0.46.0 with a fresh history; the work before that is in the private `Visual-Zone-Development/livefire`, archived (read-only) on 2026-12-13 to avoid two repos for one game (the issue and pull request numbers in the changelog below are that repo's; its open issues moved here as #1–#14). The raw third-party sources in `incoming/` (Mixamo animations, Sonniss GDC sounds, the CC0 hand rig) are never committed: their licences don't allow publishing them raw. `incoming/MANIFEST.md` says what each is and where to get it.

**Built so far (0.49.1):**
- **Modes:** Breakout and Team Deathmatch ([Rules](#rules)), each played vs bots (offline) or online (2–8 players), with bots filling the teams; and the Shooting Range (offline, no rounds).
- **Main menu:** Play online, Play vs bots (opens Match setup: Start, Mode, Map, Teams, Bots, then the mode's own rules), Shooting range, How to play, Settings.
- **How to play:** a controls card for the device in use, from the title and pause menus ([HUD.md](HUD.md)). It never opens by itself.
- **Match settings:** whoever sets the match up chooses them ([Match settings](#match-settings)): you in Play vs bots, the host in an online room.
- **Maps:** Bastion (Breakout), Atrium and Drillyard (both Breakout and Team Deathmatch). Each map is marked with the game types it plays and the players it suits ([Maps](#maps)), and Match setup offers it only for those. Three maps are hidden, not deleted: Relay and Grid (owner's call, 2026-12-05) and Circuit (owner, 2026-12-24: "remove the map circuits for now"). Their plans, looks and bakes stay, and adding one back to `MAP_INFO` (`src/core/map-names.js`) returns it.
- **Movement:** walk, sprint, crouch, slide, jump, clamber.
- **Survivability:** shields and health as below, with sprint holding the recharge.
- **Weapons:** the SMG, Sidearm, Carbine, Scattergun and Longshot, the Ranger marksman's rifle on Bastion and Drillyard, the Hammer rocket launcher on Atrium and Drillyard, and the Anvil support gun on the Range only for now; the Range has one of each (pickups on pads, all out from the start of each round), plus frag grenades. A soldier who dies drops the gun in their hand and their unused grenades.
- **Rounds:** Breakout's full flow, with elimination and time-up wins, first to 5, results and rematch; Team Deathmatch's one long round with respawns.
- **HUD:** the visor HUD, with a reticle per weapon, hit markers by kind (shield, health, shield break, kill), and no damage numbers.
- **First person:** your forearms and gloves on the gun, with procedural recoil, bob, sway, sprint, slide, landing, swap, reload and grenade motion.
- **Combat feedback:** hit sparks and body flashes, shield-pop shards and ring, wall dust, casings, a muzzle light, and Havok ragdolls on death.
- **Aim:** controller aim assist (friction and magnetism, toggle in Settings), reaching only as far as each gun's own aim-assist range (none for the Hammer, and none for the Longshot unscoped), a look curve with turn acceleration, controller look speeds across, up and down and zoomed, and the Longshot's 5× / 10× scope.
- **Online setup:** the room's host picks the mode, map, team size, bots and rules on Match settings; nobody else can change them. The host shares the choice in the room's state (`net.state.su`, `src/core/room-setup.js`), so guests see it on the room screen, changing live as the host picks, and every copy starts on the same map. A host who never opens Match settings plays the saved choice, Breakout on Bastion, 4 v 4, Normal bots on a first visit. Rematch keeps the setup; on Results the host can also choose Change setup, which opens Match setup and rematches the whole room with the new choice. Guests' Rematch and Change setup are greyed out: they go back in on their own when the host rematches.
- **Sound:** 3D sound for every event, most of it recorded samples, and the announcer ([SOUND.md](SOUND.md)).

**Not built yet:**
- **Missing features:** the Core (removed for now, see [Rules](#rules)), music, the Lance, and authored first-person animation for every gun but the Hammer (procedural for now).
- **Online limits:** the room shows the host's choice as two lines of text, not Match setup's map panel.
- **Team Deathmatch's voice:** the announcer has no lines of its own for the mode yet (no "Team Deathmatch", no kill-count calls; the last five kills and the final minute are on-screen text only): recording them costs money, so it waits for the owner's go-ahead. The round-start line is skipped there; "Match won / lost" still plays.
- **Models:** the soldier and the five guns are Meshy models, made from the concept sheets by `tools/meshy.mjs` and cleaned up in headless Blender by `tools/blender/process.py`. The soldier has about 36,800 triangles (0.10.0) with a lower-detail LOD, 17 clips, and Red / Blue textures; the guns have 3.7k–5.6k triangles. The grenade and pads are simple shapes.

Companion docs: [HUD.md](HUD.md) (the visor HUD) · [SOUND.md](SOUND.md) (sound design) · [concept/README.md](concept/README.md) (concept art and the Meshy / Blender handoff)

## Kickoff
| Topic | Answer |
|---|---|
| Concept / genre | First-person team elimination shooter: one life per round, equal starts (a neutral objective as the tiebreak, the Core, is removed for now) |
| 2D or 3D | 3D, **Babylon.js** (TypeScript-friendly ES modules on Vite), written from scratch. Chosen 17 Nov 2026 over three.js, PlayCanvas and Godot web: it's a full engine (Havok physics and character controller, animation blending, PBR, shadows, glow, spatial audio, inspector) that stays a web game, so PushPlay's play-tests and the kit's online relay work unchanged |
| Art style | Clean simulation arena: matte white and light-grey block architecture floating in a dark grid "sim chamber", glowing red / blue team trims, sleek armoured soldiers. Each map is a different program the chamber runs, with its own time of day and skyline ([STYLE.md](STYLE.md)). See [Art direction](#art-direction) |
| Players | 2v2, 3v3 or 4v4 online (2–8 humans, one device each); CPU bots fill empty slots. Solo vs bots offline |
| Feel | Tense and precise: every life counts, shields crackle and pop, footsteps give enemies away, a round-win stinger lands hard |
| Camera / view | First-person |
| Session and structure | Rounds of up to 2:00. First team to 5 round wins takes the match (at most 9 rounds, about 12–15 minutes). Rematch in one press |
| Like which game? | Halo 5's Breakout (rounds, one life, equal starts, a flag in the middle), with modern movement (sprint, slide, clamber). It plays like Halo, not Call of Duty: long time to kill, shields, no loadouts or killstreaks |
| Audience and difficulty | Players who know shooters. Bot skill Easy / Normal / Hard. Aim assist on controller (toggle) |
| Assets | Soldier and weapons made in Meshy from the concept sheets, then cleaned up in Blender. Maps blocked out in Blender from the floor plans in `concept/maps/`. Sound from designed, sample-based libraries ([SOUND.md](SOUND.md)) |
| Sound and music | Sample-based, layered and spatial (HRTF, occlusion, reverb by zone), with adaptive round music and an announcer. A big step up from Vantage's synthesised sound: see [SOUND.md](SOUND.md) |
| Progression | *(assumed)* Career stats: rounds won, matches won, clutches (last alive and won the round), Core captures, kills per round |

**"Fair starts":** everyone gets the same loadout every round, and the teams spawn at mirrored points at opposite ends of a mirrored map. Nothing carries over between rounds.

## Fun targets
- **Primary: Challenge.** Equal starts make every round a test of aim, movement, positioning and teamwork. Because a life is all you get, choosing when to fight and when to back off matters.
- **Secondary: Fellowship.** It's a team game: callouts, trading kills, keeping count of who's left, and spectating teammates after you die. "Last one standing" clutches become the stories people tell.
- **Third: Sensation.** Shield hits that sound and look different from health hits, a glass-pop shield break, a slide that kicks the camera, a stinger as the round ends.

## Core loop
- **Moment-to-moment:** spot an enemy → strafe or slide → strip their shields → headshot or melee → **break off** (sprint to cover, though sprinting delays your own shield) or **push** while they recharge.
- **Round (≤ 2:00):** spawn at your end → 3 s countdown → split between the lanes → fight for the pickup weapons and mid → either wipe the other team or win on time.
- **Match:** first to 5 rounds. Rounds swing on momentum and on picking up the power weapons. Match point gets its own music and announcer line.
- **Meta:** medals on the results screen; *(assumed, not built)* career stats for clutches and multi-kills on the title screen.

```mermaid
stateDiagram-v2
  [*] --> PreRound
  PreRound: Pre-round (3 s countdown, frozen at spawn, can look and swap)
  PreRound --> Live
  Live: Live (one life each, timer 2:00)
  Live --> RoundOver: one team wiped out
  Live --> TimeUp: timer hits 0:00
  TimeUp --> RoundOver: more players alive wins
  TimeUp --> RoundOver: tie on players, more total shield and health wins
  TimeUp --> RoundOver: tie on both, more damage dealt this round wins
  TimeUp --> RoundOver: still tied, round drawn (nobody scores)
  RoundOver: Round over (6 s: stinger, recap, score pips)
  RoundOver --> PreRound: no team has 5 yet
  RoundOver --> Results: a team reached 5
  Results --> PreRound: rematch
  Results --> [*]
```

## The 8 formal elements
| Element | This game |
|---|---|
| Players | 2–8 humans online in two teams (Red / Blue); bots fill the chosen size (2v2, 3v3, 4v4) |
| Objectives | Win 5 rounds. Win a round by eliminating the other team, or being ahead when time runs out |
| Procedures | Move, look, jump, sprint, slide, clamber, crouch, fire, zoom, grenade, melee, reload, swap and pick up weapons |
| Rules | See [Rules](#rules) |
| Resources | Your one life, shields (which recharge) and health (which doesn't, within a round), ammo, 2 grenades, the pickup weapons |
| Conflict | The other team |
| Boundaries | Arenas that are the same for both teams: Bastion, turned half a turn (Relay and Grid, mirrored, are built but hidden for now) |
| Outcome | Round win banner and pips, then a results screen with rounds, kills, deaths and medals |

## Rules
**Survivability:** these numbers are where tuning starts.
- **70 shield + 45 health**, so 115 to kill.
- **Shields recharge** once you've gone **4 s** without taking damage, refilling at 45 per second (about 1.6 s from empty to full).
- **Sprinting holds the recharge.** While you sprint, the 4 s delay doesn't count down and the shield doesn't refill. A jump or slide out of a sprint holds it too, until you're back on your feet (pass 9: hopping or sliding away is still running away). Escaping by sprinting costs you shields, so you have to choose between getting away and getting your shields back. This is the game's twist (see [Inspirations](#inspirations)).
- **Health does not regenerate within a round** (as in Breakout). That raises the stakes on a bad trade and rewards backing off with shields left. *Decided 17 Nov 2026.*
- **Headshots:** precision weapons (Sidearm, Carbine, Ranger) kill with a headshot once the shield is down. The Longshot kills with any headshot.
- **Melee** (`src/core/melee.js`): 70 damage, enough to strip a full shield. Two melees kill. A melee from behind (their rear 120°) kills outright. 0.9 s cooldown. With an enemy in your sights within 3.5 m you lunge at them (12 m/s, stopping 1 m short); the blow lands at the swing's peak and needs them within 2.2 m. No firing mid-swing. Bots melee when they're right up close. A melee kill earns **Beat Down**.
- **Frag grenade:** up to 120 damage at the centre, falling off with the square of the distance to 0 at a 5 m radius: it kills within about 1 m and breaks a full shield out to about 3 m (owner's call, 2026-11-20: it should pop shields). 1.7 s fuse. 2 per round (per life in Team Deathmatch), and you never carry more than 2 (`TUNING.grenade.carry`): the only way to get one back is to walk over grenades a dead soldier dropped ([Weapons](#weapons)). The press winds the arm up and the grenade leaves 0.2 s later (`TUNING.grenade.windup`), from where you're looking then; everyone sees the wind-up, bots' too. Dying or the round ending before the release keeps the grenade on your belt. A level throw first bounces about 12.6 m away and travels about 25 m on flat ground. A lob reaches about 30 m. Bots bank grenades into the floor at close range and throw level across lanes up to 25 m.
- **Blasts push** (owner, 2026-12-09: "Halo-like"; `blastPush` in `core/weapons.js`, numbers in `TUNING.rocket` and `TUNING.grenade`): a frag or rocket throws everyone near it away from the centre and up, strongest at the centre and nothing at the blast's edge, blocked by walls as its damage is. Your own blast throws you too, so **rocket and grenade jumps** work: a rocket at your feet lifts you about 2.3 m. A shove along the floor slides you for half a second (`TUNING.move.knockTime`, `knockGrip`) instead of stopping you dead. Your own copy pushes your body when the blast arrives (it owns where you stand); the host pushes bots and the Range's dummies.
- **Your own blast hurts you at half** (owner, 2026-12-09, in place of full self-damage, 2026-12-08; `TUNING.blast.selfScale`): a rocket at your own feet takes your full shield and a little health, and you live. Enemies still take it all; teammates take none.
- **Zoom flinch:** taking damage while zoomed drops you out of the zoom.
- **Times to kill** are long, as in Halo, rather than short, as in Call of Duty (about 0.3 s):

| Weapon | Fastest kill | How |
|---|---|---|
| SMG | ~1.2 s | 19 hits at 15 rounds per second, inside 15 m: 10 break a full shield (it does 1.5× to shields), 9 more for the health |
| Sidearm | ~0.96 s | 6 body shots to strip the shield, then a 7th to the head |
| Carbine | ~0.90 s | 3 bursts to strip the shield, then a 4th to the head (beats the Sidearm) |
| Ranger | ~0.99 s | 3 body shots to strip the shield, then a 4th to the head; 5 to the body, 1.32 s |
| Anvil | ~1.2 s | 13 hits inside 30 m, no headshot bonus, if every round lands; it opens wide, so the first second is slower |
| Scattergun | instant | one shot inside about 5 m |
| Longshot | instant / 2 shots | a headshot, or two body shots |

**Rounds (Breakout):**
- **Pre-round:** 3 s. Each team is frozen at its spawn and can look around and swap weapons. The announcer calls the round.
- **Live:** one life each, and a 2:00 timer.
- **Respawns:** none within a round. Dead players spectate living teammates, and can cycle between them.
- **Death ping:** when you die, your team sees a marker on your killer's position for 3 s.
- **Pings** (0.25.0; `src/core/pings.js`, numbers in `TUNING.ping`): while you're alive in a live round, Ping marks the spot under your crosshair for your team for 5 s: the first wall or floor within 150 m. With an enemy under the crosshair it marks "enemy here", where they stood at that moment (it does not follow them: no motion tracker).
  - **Your team only:** your copy reports the ping; the host checks it and puts it in each teammate's private view (`net.mine.pg`), never in the state everyone receives. The other team's copies are never sent it.
  - **The host's checks:** you must be alive, 1.5 s must have passed since your last ping, and the spot must be real and within reach. An enemy mark needs the host to agree that enemy is alive and in your sight; if it can't (lag, a wall), your ping becomes a plain spot.
  - **One each:** a new ping replaces your last. Pings are cleared when a round starts.
  - **Bots:** a bot within 45 m of a teammate's enemy ping goes to look, as if it had seen that enemy itself, unless it is in a fight or pulling back to recharge. Bots ignore spot pings and don't ping.
- **The Core:** removed for now (owner's call, 2026-11-20: it did nothing yet). The map plans keep its point for a later Core mode; the rules it was designed with are in this file's git history. On Bastion a violet Core crystal turns over the mid platform for looks only (owner's call, 2026-12-04): nothing in the rules reads it, and shots and soldiers pass through it.
- **Time up:** the team with more players alive wins. If that's tied, the team with more total shield and health wins. If that's tied too, the team that dealt more damage this round wins (pass 9). Only if that's level too is the round drawn, and nobody scores.
- **Round over:** 6 s showing the stinger, how the round ended and the updated score pips.
- **Match:** first to 5 round wins.

### Team Deathmatch
*Added in 0.33.0 (owner, 2026-12-06: "add a team death match mode", "settings should be configurable", "make sure spawns can't be spawn camped").* One long round; everything above about shields, guns and movement is unchanged.
- **Scoring:** killing an enemy is a point for your team. Your own grenade killing you scores nothing for anyone.
- **Winning:** the first team to **40 kills**, or the team ahead when the **8:00** clock runs out. A blast that kills two at once can take the winner past 40, and both count, as in Halo (owner, 2026-12-09). Level on time is a draw. Then 6 s of "match won / lost" and the results.
- **Respawns:** you come back **5 s** after dying, whole, with the starting SMG and Sidearm and 2 grenades (a pickup you held is gone). While you wait you watch a teammate, with "Back in N" on screen.
- **Where you come back** (`src/core/spawns.js`, numbers in `TUNING.spawn`): never at a fixed base. Every spawn spot on the map (on Atrium, 16 of them, the same for both teams) is scored at the moment you respawn, against where everyone is right then:
  - a spot **an enemy can see** is out (−100), as is one with **a grenade lying by it**;
  - a spot with an enemy within 14 m loses up to 60, more the closer they are, walls or not;
  - further from the nearest enemy is better (up to 34 m); a teammate 4–20 m away adds a little;
  - near **where you just died**, or a spot **used in the last 4 s**, scores worse;
  - the pick is **random among the best few**, so nobody can predict it.
  So a team pushed into one end of the map stops spawning there: the spawns move with the fight, and there is no base to camp.
- **Spawn shield:** for **2.5 s** after respawning nothing can hurt you. Your own soldier's shield flickers on others' screens, and your HUD says so. It ends the moment you fire, melee or throw, so it protects you while you get your bearings and never lets you attack from safety. There is none at the start of the match.
- **Pickups come back:** a Carbine or Scattergun returns to its pad 30 s after it's taken, the Longshot 90 s after (announced each time it returns).
- **A stale report can't move you:** each copy reports its own soldier's position, so the host numbers every life (`lf` in `core/wire.js`) and ignores positions from the life you just lost. Without it your copy's last report, from where you died, would drag you back there.
- **On a map with no respawn points**, the spots are the two bases' starting points, scored the same way. That is campable (in bot matches on Bastion about a third of respawns were in an enemy's sight), which is why Bastion is not marked for Team Deathmatch.
- **Bots** play it with the same brain: on respawning they take a lane and go. They don't know about the spawn shield, so they may waste shots on it.

### Match settings
Chosen in Match setup (Play vs bots) or by the host in the online room ("Match settings"). Beside Match setup's rows, the chosen map's floor plan fills the right side with every gun labelled on the pad it sits on (owner's pick, 2026-12-08); the map is chosen on its row like every other setting. Settings are remembered per mode, so switching mode and back loses nothing. Options are `TUNING.options`, defaults in bold. The Map row offers only the maps marked for the mode, each with its players ("Atrium · 6–8 players"), and the Teams row only the sizes the map is marked for; the line above the rows says everything the chosen map is marked for. Changing mode keeps your map if it plays the new mode, and otherwise turns to the one laid out for it.

| Setting | Breakout | Team Deathmatch |
|---|---|---|
| Map | **Bastion**, Atrium, Drillyard | **Atrium**, Drillyard |
| Teams | 2 v 2, 3 v 3, **4 v 4**, as far as the map's players allow (Atrium and Drillyard: 3 v 3 or 4 v 4) | the same |
| Bots | Easy, **Normal**, Hard | the same |
| To win | Rounds: 3, **5**, 7 | Kills: 15, 25, **40**, 50, 60 |
| Clock | Round time: 1:30, **2:00**, 3:00 | Time limit: 5:00, **8:00**, 10:00, 15:00 |
| Respawn | (none) | 3 s, **5 s**, 8 s |

Seeded 4v4 Normal-bot matches to 40 kills take about 3.5 minutes on Circuit; people play slower than bots, so the 8:00 clock is the usual end to plan around until playtests say otherwise.
- **Bots** (`src/core/bots.js`, numbers in `TUNING.bots` and `BOT_SKILL`): they see in front of them (110°), so you can flank them and melee them from behind, but they hear gunfire all round (40 m) and turn to it. Once a target's shield is down they go for the head (Hard always, Normal mostly, Easy sometimes). With the Scattergun they close in. They check strafing space for walls and ledges, favouring cover while reloading or low on shields. With no shield and little health they sprint toward spawn until out of sight, crouch behind cover and watch the last approach while recharging. They fight if cornered or if you get within 6 m.
- **Leavers:** a bot takes over a leaver's soldier at once, where it stands (`leave` in `src/core/sim.js`).

## Movement
Fast and fluid, with Halo's weight in the air. These are starting values, kept in `TUNING` once there's code.

| Move | Spec |
|---|---|
| Walk | 7.45 m/s, 125 m/s² acceleration and 180 m/s² braking (about 101 ms to reverse at full speed) |
| Sprint | 9.1 m/s (1.22× walk). Toggle or hold, set in Settings for controller and keyboard apart. Firing or using a scope cancels a sprint. Sprint holds your shield recharge and widens the view by up to 8° through a running jump. How it looks and sounds from inside: [First-person sprint](#first-person-sprint). |
| Jump | about 1.4 m high, a floaty Halo arc (gravity 16 m/s², about 0.84 s in the air), with stronger lateral steering and retained sprint momentum. Players can jump for 75 ms after walking off a ledge or queue a jump 100 ms before landing. Grenades and ragdolls fall at 22 m/s² |
| Crouch | 3.2 m/s, lower profile, steadier aim. Hold or toggle, set in Settings; a toggled crouch ends on a jump, a sprint or a slide (`src/match/latch.js`) |
| Slide | crouch while sprinting, or within 0.35 s of letting go of sprint: a boost to about 12.5 m/s that decays over about 0.8 s. You can shoot, and you can jump out of it. 1 s cooldown. Holding crouch from the final 120 ms of a fast jump queues a landing slide. The view widens by up to 11° and eases back as speed drops. |
| Clamber | jump at a ledge up to 2.2 m above your feet to pull up onto it in 0.3 s |
| Zoom | no aim-down-sights slowdown. Every gun but the SMG, Anvil and Scattergun zooms (Sidearm 2×, Carbine 2×, Ranger 3×, Longshot 5×; let go and zoom again within 0.3 s for 10×). The gun rises to your eye. Damage knocks you out of zoom |

### First-person sprint
You should know you're running with the sound off (owner, 2026-12-24: "right now you get very little feedback that you are running"). The numbers are `FEEL.sprint` in `src/core/tuning.js`:

- **The gun leaves the ready pose, each in its own way** (`FEEL.sprint.guns`). The Sidearm tucks in, the SMG and the long guns turn across the body, and the Hammer drops and swings right over.
- **It pumps with the stride:** side to side once per two steps, down on each footfall, by more than 2.5 times a walk's movement.
- **The view runs too:** it dips, sways and leans slightly with each step. This never moves where a shot goes.
- **The view widens by 8°**, and your own running steps are louder than your walking ones.
- **Firing or zooming brings the gun back within 100 ms,** as before.
- **Reduced screen shake** turns off the view's movement and quiets the gun's swing. The carry stays, so you can still see you're running.

## Weapons
Everyone starts with the **SMG** and **Sidearm** and **2 frags**. The pickups sit on mirrored pads and come back at the start of each round, never during it. Pickups have a gold accent band on the model and a gold pad, so you can tell them from the starting guns at a glance (gold only ever means "pickup"). While one waits on its pad, the whole gun is polished gold, in a soft column of gold light; in your hands it wears the guns' matte finish.

| Weapon | Role | Fire | Damage | Mag / reserve | Zoom | Where |
|---|---|---|---|---|---|---|
| **SMG** | Start, close range, shield stripper | auto, 15 per second | 5, 1.5× to shields (falls to 60% beyond 15 m) | 48 / 144 | none | loadout, and a pad on the Range |
| **Sidearm** | Start, precision at range: a Halo 5-style hand cannon | semi-auto, 0.16 s between shots; a press up to 0.12 s early is kept and fires when ready | 12, headshot kills unshielded | 16 / 48 | 2× | loadout, and a pad on the Range |
| **Carbine** | Pickup, best mid-range | 3-round burst, 0.30 s between bursts | 8 per bullet, headshot kills unshielded | 36 / 72 | 2× | Relay: the north gallery · Bastion: each tunnel roof · Grid: corner towers |
| **Ranger** | Pickup, marksman's rifle: the long lane | semi-auto, 0.33 s between shots, 2.0 s reload | 24, headshot kills unshielded | 12 / 24 | 3× | Drillyard: the control room and the alley under it · Bastion: each forward post's roof, looking at each other down the middle |
| **Anvil** | Pickup, support gun: hold a lane | auto, 10 per second, 3.5 s reload. It opens wide (0.045 rad) and tightens to 0.012 over 1 s of fire, then loosens in 0.5 s off the trigger. You walk at 60% while firing | 9 (falls to 60% from 30 to 45 m), no headshot bonus | 60 / 60 | none | the Range only, until the owner picks its map |
| **Scattergun** | Pickup, close quarters | pump, 0.7 s | 10 pellets × 15, full to 4 m, 15% by 9 m, none past 20 m (owner's call, 2026-11-20: it one-shot from too far) | 6 / 6 | none | Relay: the south trench · Bastion: one, in the underpass under the Core · Grid: the north and south arms of the sunken cross · Atrium: none (the Hammer took its place, owner, 2026-12-08) |
| **Longshot** | Power pickup, sniper | bolt, 0.8 s | 80, any headshot kills | 4 / 4 | 5× / 10× | Relay: the centre doorway between mid and north · Bastion: each tower's alcove · Grid: none. On its pad from the start of the round, like the others (owner's call, 2026-12-06; it used to wait 30 s) |

The sidearm draws in 250 ms, SMG in 280 ms, Carbine in 300 ms, Scattergun and Ranger in 320 ms, Longshot and Hammer in 350 ms and Anvil in 450 ms. A semi-auto trigger press in the last 120 ms of a draw, reload or firing cycle queues one shot for the first ready frame. Holstering or starting a melee swing clears it. Swaps and reloads lower the optic. Holding zoom brings it back when ready. Recoil follows a repeatable visual pattern without steering shots. The first round of an automatic or three-round burst pushes harder, then the support hand steadies the weapon.

The arms and footstep sounds share one stride clock based on distance travelled. Each step covers 1.7 m at a walk or 2.2 m in a sprint. Heavier barrels settle more slowly after a stop or change of direction. Reloading steadies the stride and brings the gun out of its sprint pose. Swapping during a reload keeps the support hand on the outgoing weapon until the exchange. A controller gives a short pulse when the magazine seats and a lighter click when the action locks. Both yield to active combat vibration.

Hits from your own bullets move the target’s torso along the shot direction, with extra deflection for off-centre hits. The reaction affects only the rendered pose.

You carry two weapons. Hold Reload over a weapon on a pad to swap it with the one in your hand.

**What the dead drop** (0.35.0). A soldier who dies leaves two things on the floor where they fell, for anyone on either team, until the round ends (in Team Deathmatch, one long round, for 30 s: `TUNING.pickup.dropLife`):
- **The gun in their hand**, with exactly the magazine and reserve it had left. Hold Reload over it to take it, as at a pad (same prompt, same reach), in place of the gun in your hand. You can't take a gun you already carry, and the gun you swap out is gone, as at a pad. A gun with no ammo left at all isn't dropped. The holstered gun isn't dropped.
- **Their unused grenades.** Walk over them (within 1 m) and they're yours, up to the 2 you can carry; any you have no room for stay for the next soldier.

In a one-life round this is how a team gets the Longshot back from whoever was carrying it. Bots go up to 10 m out of their way (`TUNING.bots.dropDetour`) for a dropped gun that beats the one in their hand: a pickup over a starting gun, the Longshot over anything. Dummies on the Shooting Range drop nothing. Reach, the grenade radius and how far apart the two land are in `TUNING.pickup`.

### Coming: two more power weapons (not built yet)
The owner asked for more power weapons, each with its own model and AAA-quality animation (2026-12-08). They picked a **rocket launcher** and a **charge rail**. Both are to be built in Blender in this repo, one at a time, starting with the rocket launcher. Once both are in, the five guns above are to be rebuilt the same way, with the same gameplay numbers. The build plan is in [STYLE.md](STYLE.md#weapon-style). Owner's calls, 2026-12-08: the names **Hammer** and **Lance**; your own rocket hurts you at full damage, as your own frag does (since 2026-12-09: at half, see [Rules](#rules)); **one new gun per map**. The numbers are starting points, to be checked against bots and in playtests.

| Weapon | Role | Fire | Damage | Mag / reserve | Zoom | Tell |
|---|---|---|---|---|---|---|
| **Hammer** (rocket launcher) | Power pickup, area control | A slow rocket at about 30 m/s, so it can be dodged at range. 1.0 s between shots, 2.5 s reload | 160 at the centre. A direct hit, or a blast within about 3 m, kills from full (shield 70 + health 45), and it breaks a full shield out to about 4.5 m. The blast falls to nothing by 6 m, like a frag. (owner, 2026-12-08: "the rocket launcher needs to be more powerful"; it was 128 over 5 m, a kill only within about 1.5 m). It hurts its owner at half (owner, 2026-12-09), and its blast throws people, its owner too, so it can rocket-jump | 2 / 2 | 2× | A smoke trail and a flyby whoosh. Its pad hums, as the Longshot's does. Atrium: one, in the very middle, at the bottom of the rotunda · the Range: one at each end of the row of pickups |
| **Lance** (charge rail) | Power pickup, a one-shot kill you can see coming | Hold fire to charge for about 0.9 s. It fires itself when full; let go early and it cancels with nothing spent. It then vents for 1.5 s before the next charge | A hitscan beam that kills whoever it hits, shield or not | 5 / 0 | 2× | Enemies within 40 m see the gun glow and hear it whine while it charges. The beam hangs in the air for 0.6 s, pointing back at the shooter |

- **Pads:** the **Hammer in the middle of Drillyard's long hall** (0.68.0), **on Atrium**, in the very middle of the rotunda **in place of the Scattergun** (owner, 2026-12-08: "on atrium replace the scattergun with hammer"), and on the Range to try it. **No Hammer on Bastion** (owner, same day: "on bastion, dont put the hammer"). The **Lance** was planned for Circuit, which is hidden, so it needs a new spot before it is built. Each map keeps its Longshot. A new spot is set by the owner before a plan changes. The **Ranger** is Bastion's (owner, 2026-12-26: "Build the Ranger with the service rifle look on Bastion, and also the anvil"); the **Anvil** was named no map, so it waits on the Range for one. A new gun comes back like the Longshot: on its pad from the start of each round in Breakout, and 90 s after it's taken in Team Deathmatch, with an announcement.
- **Bots:**
  - With the Hammer, a bot aims at the target's feet, leads a moving target, and won't fire inside its own blast.
  - With the Lance, a bot charges only while it has a target in sight.
  - Both count as power guns, so a bot goes out of its way to take one, as it does for the Longshot.
- **New code they need:**
  - **Hammer:** rockets are flown by the host, as grenades are. The game can't send the blast as ordinary shot reports, because the host caps a shot's damage at what one target can take.
  - **Lance:** a gun that charges, and the charge sent to everyone, so that other players see and hear it.
- **Match setup's map** labels each pad with the first letter of its gun, and the Lance would share the Longshot's L. Each gun gets its own letter to fix that.

## Maps
**Every map is marked** (owner, 2026-12-06: "each map should be marked by min and max players as well as game type; each map can have multiple game types or just one"). The marks are `MAP_INFO` in `src/core/map-names.js`; players count both teams, bots included.

| Map | Game types | Players | Teams offered |
|---|---|---|---|
| Bastion | Breakout | 4–8 | 2 v 2, 3 v 3, 4 v 4 |
| Atrium | Breakout, Team Deathmatch | 6–8 | 3 v 3, 4 v 4 |
| Drillyard | Breakout, Team Deathmatch | 6–8 | 3 v 3, 4 v 4 |

A map marked for Team Deathmatch must have `respawn` points in its plan (a test checks). Bastion is Breakout only because its two bases can be camped with respawns. **With Circuit hidden, Team Deathmatch is on Atrium and Drillyard, at 3 v 3 and 4 v 4:** nothing is marked for a 2 v 2 of it, and a saved setup or an online room that still says Circuit moves to a map and size that fit.

Every map is **mirrored across the centre line** (Red at −x, Blue at +x), so every spawn, pad, sightline and cover block has a twin. They're blockouts: blocks, ramps and team trim, built from one kit, and each has its own look (its light, sky and far skyline are in [STYLE.md](STYLE.md)). The exact floor plans, with a 1 m grid, heights and every point of interest, are in `concept/maps/*.svg`. Those plans are the source for the Blender blockout, and the AI overview images are only for mood.

Shared kit rules, so blocking out stays fast:
- 1 m grid
- walls in 2 m and 4 m modules, 2.5 m high for cover walls and 6 m for outer walls
- waist cover 1.1 m, head-high cover 2.4 m
- ramps no steeper than 1:2
- every ledge you're meant to clamber is ≤ 2.2 m, and every ledge you're not meant to clamber is ≥ 3 m

### Atrium (88 × 56 m)
**Look: Lights down** (owner, 2026-12-08: "move to the darker chamber look", from `concept/fp-view.png`). A pale arena lit from above in the dark sim chamber, glowing strips along its edges, a long arcade on the northern skyline. The rotunda and its curved ramps are drawn smooth (owner, same day: "is there a way to make things less blocky"): see [the rotunda](#atrium-88--56-m) and [STYLE.md](STYLE.md#environment-style-atrium-lights-down).

Added in 0.34.0 (owner, 2026-12-06: "I want the map to take inspiration from Sanctuary in Halo 2"). **Inspired by, not a copy:** it borrows that map's ideas (two keeps facing each other, a building between them that blocks the line from one to the other, and two flanks that are nothing alike) and none of its layout, measurements, names or look. For Breakout and Team Deathmatch, 3 v 3 or 4 v 4. Mirrored east to west only: north and south are different on purpose.
- **Its size (0.37.0, owner, 2026-12-07: "similar in scale to Sanctuary in Halo 2, but needs to account for sprint"):** keep to keep is about 95 m of running, **12.8 s at a walk and 10.4 s at a sprint** at current full speeds. The original timing target was 13.6 s on foot at 7 m/s. Fights are walked, so only the distances grew: the keeps, doors, ramps and cover blocks keep their sizes, and the longer gaps have more cover (some of it went again on 2026-12-25, below). No published size for Sanctuary could be found, so the target is the run time, not its measurements. A head-high wall in each yard beside a keep breaks the run along its side.
- **Loose cover (owner, 2026-12-25, from the cover review):** the keep's low wall at the foot of the big ramp, the loose crates on the ground, the block at the back of the north yard and the one before the north flank's tall wall are gone, and the south yard's long block is half as long. Each hid nobody that another piece didn't. The head-high blocks between keep and rotunda and at each flank stay, as do the crates in the two flank rooms. The share of the ground in view of other ground went from 24.4% to 25.4%.
- **The keeps** (owner, 2026-12-08: "there should be ramps down the front of each base, and the players should spawn on top. It should also have a roof with pillars"; then "the bases dont need a basement, and there are too many walls in the second level"): each keep is a **solid block 3 m high with no room inside**. Each team **starts on its keep's roof terrace**, under a **canopy on six pillars**, with the **Carbine** at its back. The terrace has **waist-high railings** round it and no walls. **Three ramps** (owner, 2026-12-08: "a ramp on each side of the base", "1 big ramp in the front instead of two"): **one 8 m wide down the middle of the front**, straight out from the start points, and **one straight down each side**, north and south, each with side walls (bots and players go up a ramp, not onto its side). The railings are open only for those three.
- **The rotunda** (owner, 2026-12-08: "the center should be a circular structure that has 2 levels that the players can enter, with walkways to them from the sides"): a round hall 20 m across in the middle, built of half-metre blocks, since the map format has only boxes; the bake draws it as true rings over them (the plan's `shapes`), and what you see stays within about 0.3 m of what you collide with (tested). **Ground floor:** open all round (owner, 2026-12-08: "the bottom of the middle circle should be more open"): the deck stands on **eight pillars** round its edge, with no wall between them. **It plays like Sanctuary's middle** (owner, 2026-12-08: "a power weapon at the bottom, and you fight over the lower middle, but the top middle is the real power position"; then "the power weapon should actually be in the middle, open up the bottom, and add ramps up on both sides of the interior, should be curved ramps"): the **Hammer** sits in the **very middle of the ground floor** (it was the Scattergun until the owner swapped them, 2026-12-08), in an open **well** with no core, and the top is the place to hold. **Upper floor:** a ring of deck at 3.5 m, 4 m wide, round the well, with no rail at its inner edge, so the top looks (and drops) down on the Hammer; a waist-high parapet round its outside is higher where it faces each base: **chest-high (1.25 m) across the middle**, straight opposite the starts, so the top can shoot over it toward the base, and **head-high either side** of that to duck behind (owner, 2026-12-08: "the top side walls facing the spawns should be half height for some of the wall"). It is chest-high, not waist-high, because someone on a keep's roof has their eyes 4.62 m up, just above a waist-high rail on the deck (4.6 m): lowered that far, the two keeps' roofs would see each other across 80 m. At 4.75 m it stays above their eyes (tested). **Two curved ramps** climb the inside of the well, one on each side: Red's starts at the foot on Red's side and curves round the north up to the deck, Blue's the same from Blue's side round the south (each the other's half turn). The map has only straight ramps, so each is built of half-metre pieces that follow the curve, and the bake draws it as one smooth ramp over them. The **walkway** from each flank (a bridge from the deck to a landing, with a ramp up to it from each side) is the other way up. With no core, the deck's parapet and the ramps are what keep the two keeps' roofs from seeing each other (a test checks every pair of places).
- **The flanks are broken up** (same request: "the sides of the map are too wide open"): the walkways' landings and ramps stand in both flanks, a tall wall crosses each flank between the keep and the middle, and head-high blocks and a pier fill the lines left: no line at eye height runs from one end of a flank to the other (tested).
- **A room on each flank** (owner, 2026-12-08: "the right side of the middle to be an upper level, that is like a room, there shouldn't be space between the existing ramp and the platform on the far right, and the left side should be a mirror of that"; it replaced the north arcade and the south ledge): a floor at the deck's height, 26 m long, along the outer wall, under a roof on pillars, with windows (a railing below, a header above) looking toward the middle. It is built hard against the walkway: the walkway's ramp climbs along the room's wall and both open into it at the top, through a door onto the landing. A ramp in at each end from the bases' sides. The two rooms are the same, north and south; the **Longshot** is in the middle of the south one. A test checks both rooms, the ramp meeting each room's wall with no gap, that each is reached by the walkway and by its end ramps, and that nothing sits on any ramp.
- **Spawn spots (Team Deathmatch):** sixteen, in six places: each keep's roof terrace (the starting points), and a walled bay in each corner, open toward the base. The starting points are on open roofs (owner's layout, 2026-12-08), so they can be seen from the middle, though never from the other keep; the spawn rating moves you to a bay while they are watched. For the eight bay spots, no place on the map sees more than 4 and most of it sees none; with four enemies anywhere, a spot none can see or stands near exists over 99% of the time.

### Drillyard (108 × 84 m)
**Look: First call.** A pale training yard in early light, tall cranes on the northern skyline ([STYLE.md](STYLE.md#environment-style-drillyard-first-call)).

Added in 0.68.0 (owner, 2026-12-30: "I want to make a map like the pitt. It should follow the same layout of the bases and the middle sections, matching the elevations as best as possible"; approved from a draft page). **It follows the layout of Halo 3's The Pit on purpose**, section for section, unlike Atrium, which only borrows ideas from its inspiration. The name, look, guns and every piece of art are Livefire's own. For Breakout and Team Deathmatch, 3 v 3 or 4 v 4. Mirrored east to west; north and south are different.
- **Where the numbers come from:** the plan was traced from a floor plan of The Pit and made about a fifth to a quarter longer each way, for sprint. **No heights are published for it, so they are read from pictures** and rounded to what a Livefire soldier can climb. Change one in `drillyard()` in `concept/maps/build_plans.py` (the constants at its top), then re-bake.
- **Size:** 113 m of running from start to start, 12.4 s at a sprint (Atrium: 9.4 s). The outer walls are 9 m, not 6, because the bases stand on ground 3.6 m up.
- **Clear sections** (owner, 2026-12-30: "Make these maps bigger, with clear separation between sections"): from a spot anywhere on the map you see 13% of it on average, and 27% from the most open one (Atrium 22% on average).

| Section | Height | What it is |
|---|---|---|
| Alley | −2 m | Sunk below the runway wall, under the control room: a ramp at each end and one out under the bridge. A Ranger |
| Runway and yard | 0 | The runway is the long open line past the alley's ends to the other side, 86 m, left open as in the draft. The yard lies between tower and centre platform. A Longshot in each tower's ground room |
| South yard | 1.2 m | A step up from the yard |
| Basin | 2.4 m | Between the south yard and the long hall |
| Control room | 3 m | A ring of corridor round a small room with the other Ranger; a ramp up from each yard and a bridge to the centre platform |
| Base, centre platform, long hall | 3.6 m | The base room (four starting points) opens on the base deck with its Carbine; a corridor runs round the back, past the Scattergun, into the long hall that joins the two bases. The **Hammer** is in the middle of the long hall |
| Cross hall | 4.6 m | Through the centre block, side to side, with a Carbine in the middle |
| Tower | 5 m | The highest ground: over the yard, up a ramp from the base deck or a stair by the outer wall |

- **Team Deathmatch:** 22 places to come back: the starting points and seven more on each side, none in view from the far end of the runway.
- **Bots** have three routes: over the tower and through the control room, across the yard onto the centre platform, and through the long hall. In bot matches the first hit comes about 10 s into a round and Breakout rounds last about 30 s.
- **Slanted walls** are half-metre strips to collide with, drawn as true slants (the plan's `poly` shapes), within 0.3 m of each other (tested).

### Circuit (48 × 40 m), hidden for now
**Look: First light.** A pale arena at dawn, a gantry on the northern skyline.

Made for Team Deathmatch (0.33.0): **a ring with no ends**. Bastion is two bases and three lanes between them, which is right for a round you start from your base, and wrong for respawns: whoever holds the middle can watch a base's exits. Circuit has no base to hold. It is mirrored on **both** axes.
- **The ring:** an outer loop runs right round the map, with an open **hub** in the middle (a 1.5 m platform, ramps north and south, head-high side walls) holding the **Longshot**. The hub sees the most, and is seen from everywhere: the power position is the exposed one.
- **Six spawn zones, sixteen spots:** a walled **yard** at each end (four spots each; these are where the teams start, Red west, Blue east) and a roofed **room** in each of the four corners (two spots each). Every zone has at least two ways out, so nobody can hold a door shut.
- **Hidden spawns** (checked by `tests/circuit.test.mjs`): no spot sees a spot in another zone; no place on the map sees more than 4 of the 16, and half the map sees none; the room spots can only be seen from inside the room or at its doors. With four enemies standing anywhere, a spot none of them sees or stands near exists in more than 98% of placements (on Bastion, well under half).
- **Pickups:** the **Scatterguns** on the mid line just outside each yard wall (12.5 m from centre), the **Carbines** behind a block at the north and south edges, the **Longshot** on the hub.
- **Short sightlines:** yard walls, baffles and head-high blocks break every long line, so the longest clear shot is across the hub, not down an edge.

### Bastion (84 × 32 m)
**Look: Blue hour.** Cold and even, a stepped keep on the northern skyline.

Rebuilt in 0.22.0 to look like `concept/fp-view.png`, and turned and lengthened in 0.28.0 (owner, 2026-12-06, worked out on the layout and walkthrough pages). **Blue's half is Red's turned half a turn about the centre**, not mirrored: each team sees the same map from its own end, with its tower and catwalk on its left and its tunnel on its right. Three lanes between two bases, tied together by an **upper level at 3 m** that joins up all the way round (each catwalk meets the other team's tunnel roof at the centre line):
- **Mid: the Core deck, the hub.** A 3 m deck with the Core turning on a waist-high plinth in its middle. A 4 m-wide ramp climbs to it from each side, and an **underpass** runs north–south beneath it, with the map's one **Scattergun** in its middle. A bridge leaves it toward each catwalk and each tunnel roof. Head-high walls run round its edges, open where the ramps and bridges arrive, except the two corners on the towers' diagonal, which are waist-high so the towers see each other over the deck.
- **Towers:** a **balcony** off each base (Red's north, Blue's south), joined to that team's 3 m **catwalk**, which runs flush against the outer wall to the centre line. A **Longshot** waits in a lit alcove at the back of each balcony, and the two towers see each other on the diagonal across the deck (owner: "they see each other diagonally"). Four ways up: the ramp near the base, a ramp from mid onto the balcony's side, a crate under its front edge, and the bridge from the deck. Low walls stand out from the catwalk's railing: crouch cover you can see and shoot over (owner: the head-high blocks on the walkways went).
- **Tunnels** (low lane): each team's enclosed ground-level corridor on its right, with doorways near the base and toward the middle; it ends at the centre line and opens under the other team's catwalk. A **Carbine** sits on each tunnel roof: the roof joins the other team's catwalk, so it is on the same walkway as their tower's Longshot, at your own end (owner: "so a team can contest the opponents sniper"). Ways onto the roof: a ramp from the base side, a crate on its inner face, and the bridge from the deck.
- **Bases and the forward post:** the spawns are 80 m apart (owner, 2026-12-05 and 2026-12-06: longer, "it should take a little longer to get into fighting positions"). A **forward post** stands 14 m out from each spawn on the centre line (owner: the ground between spawn and middle was barren): a wall toward the base with a doorway, a wall toward the middle with two openings either side of a panel that faces the doorway (no view straight through), open sides, and a 3 m roof reached by a ramp either side of the doorway, railed toward the middle. Waist-high blocks stand either side of the run out.
- **Loose cover (owner, 2026-12-25, from the cover review):** the crates past the forward post, the low blocks either side of the underpass, the short leg of the tunnel mouth's wall, and the third low wall on the catwalk and on the tunnel roof are gone. Two low walls stay on each walkway. The share of the ground in view of other ground barely moved (29.5% to 29.6%).
- **Rangers:** one on each forward post's roof, behind its railing (0.67.0). They see each other 50 m down the middle, over the Core deck, and neither sees into the other base. Coming back takes 30 s in Team Deathmatch, as the Carbine does.
- **Checked by tests** (`tests/bastion.test.mjs`): no spawn sees an enemy spawn, or past the forward post down the middle; the walkways have no gap behind them; the spawns have room to step out; the walkways' low walls hide someone crouched; the towers see each other and nothing of the other base's spawns; the pickups are where this says; the deck has spots no enemy high ground sees; every way up works; bots spread across the lanes and reach everything.
- **Open:** the baked sun leans north to south, so the two towers are lit from opposite sides. On a mirrored map that favoured neither base; on a turned one it should probably come straight down. Left as it is until the owner has seen the layout in the game.

### Relay (64 × 40 m)
**Look: Late sun.** Warm low light from the north, three relay masts on the northern skyline.

The Breakout-style map, and the default (owner's call, 2026-11-18: bigger, with more cover and sight blockers, so you can't see everyone from the start).
- **Spawn rooms:** each team starts behind a 3.5 m wall with three exits (north, mid, south) and a baffle outside each. No spawn can see an enemy spawn or exit (`tests/relay.test.mjs`).
- **Three lanes**, split by long 3.5 m divider walls with a doorway near each base and one at the centre line:
  - **North:** open floor with cover under a raised 3 m gallery along the outer wall. The **Carbines** are on the gallery.
  - **Mid:** the Core on a 1.5 m platform with a pillar on it, and staggered head-high cover.
  - **South:** a sunken trench (1.5 m deep) with a tall centre block. The **Scatterguns** are in the trench.
- **Longshot:** in the centre doorway between mid and north.
- **Bot routes:** the plan carries waypoints per lane (`route-north`, `route-mid`, `route-south`). Each team's bots are dealt different lanes each round, follow their lane to the centre and on up the enemy's side, and only detour for pickups near their own lane.

### Grid (40 × 40 m)
**Look: Night shift.** Lit from overhead and by its own trims; four corner monoliths, the same from every side.

A courtyard of cover blocks around a **sunken cross** (1.5 m deep) with the Core at its centre.
- **Corner towers:** each corner has a 3 m tower with a ramp, and the **Carbines** are on the tower tops.
- **Sunken cross:** the **Scattergun** pads are in its north and south arms.
- **No Longshot.** Grid is the close-quarters map.
- **Symmetry:** it's mirrored on both axes, so north and south match too.

## Controls
| Input | Action |
|---|---|
| Left stick (`x`, `y`) | Move |
| Right stick (`aimX`, `aimY`) | Look (Settings › Controls › Controller: look speed across, up and down and zoomed, look acceleration, dead zone, aim assist; invert Y on Controls) |
| `a` | Jump; at a ledge: clamber |
| `b` | Crouch; while sprinting: slide |
| `ls` (L3) | Sprint |
| `rt` | Fire |
| `lt` | Zoom |
| `lb` | Grenade |
| `rb` | Melee |
| `x` | Reload; hold over a weapon: pick it up |
| `y` | Swap weapon |
| `up` (d-pad) | Alive: ping the spot (or enemy) under your crosshair for your team. Read from the controller alone: the kit also gives `up` to W |
| `left` / `right` (d-pad) | Spectating: previous / next teammate |
| `select` | Scoreboard |
| `menu` | Pause |

- **Keyboard + mouse:** WASD to move, mouse to look (click to capture the mouse), left click to fire, right click to zoom, Space to jump, Shift to sprint, Ctrl or C to crouch-slide, Q for a grenade, V to melee, R to reload / hold to pick up, F, 1 / 2 or the mouse wheel to swap, middle mouse (or T) to ping, Tab for the scoreboard, Esc to pause.
- **Keyboard only:** arrow keys look, J fires, K zooms and T pings.
- **Touch:** menus only. The title says "Matches need a controller or keyboard".
- **Phones and tablets** (0.49.0; owner, 2026-12-17: "playable on phone, but only if a controller is connected"): a device with only its touch screen gets a card over everything until it has what the game plays with (`src/screens/device-gate.js`, drawn by `drawGate` in `screens/screens.js`). A phone held upright is asked to turn sideways first; then a phone or tablet is asked to pair a controller and press any button (a keyboard or mouse used on it lifts the card too). A tap on the card in a phone's own browser goes full screen and locks it sideways (never inside the launcher or the app). A controller that disconnects pauses the match and brings the card back; turning a phone upright mid-match pauses too. The rule is `gateFor()`, written to move into the PushPlay kit's runtime so every controller game gets it (see Open questions). Nothing changes on a Deck, a PC or a TV. A is the button labelled A: a controller that could have it at the bottom or on the right under one name (an 8BitDo in its Switch mode is a "Pro Controller" with Xbox or Nintendo letters) gets the kit's "Press A on your controller" card the first time it is used, and the answer is remembered; the Controller page's **Swap A/B and X/Y** (Auto, Off, On) changes it later.
- **Prompts:** every on-screen prompt names the button for the input you're using right now ([HUD.md](HUD.md)).
- **How to play:** a controls card for the device in use (`src/screens/how-to.js`), from "How to play" on the title and pause menus; it never opens by itself (0.47.1). When a binding or an easy-to-miss move changes, change its row there too.

## Inspirations
| Game | Borrow | Change / avoid |
|---|---|---|
| Halo 5: Breakout | Rounds, one life each, equal starts, a neutral flag as the tiebreak, small symmetric arenas, a clean "simulation" setting, teammates' shields on the HUD | Its names, maps, armour, weapons, sounds and announcer lines. Everything here is original. Breakout's shields didn't recharge; ours do |
| Halo (series) | Shields plus health, long time to kill, melee, frags, zoom flinch, pickup weapons on pads | No vehicles, dual-wielding, equipment or Spartan abilities (thrust was tried and removed, owner's call) |
| Halo 3: The Pit | Drillyard's layout: its bases, middle sections and heights, at the owner's request ([Drillyard](#drillyard-108--84-m)) | Its name, look, art and exact measurements |
| Halo Infinite / Apex | Sprint, slide and clamber feel, slide camera tilt | No abilities, no loadout picks |
| Counter-Strike / Valorant | Round tension, footsteps as information, spectating your team after death | No economy or buy phase: fair starts every round |

**Twist:** *sprinting holds your shield recharge.* Every escape is a choice: sprint to safety with your shields empty or walk to cover and recover sooner. Together with health that doesn't regenerate, this gives each fight the decision the game is built around: commit, or break off.

## Art direction
- **Setting:** a training simulation. The arenas are white and light-grey blocks floating in a dark **sim chamber**, with a faint grid floor that fades into fog. The plain sim setting is what lets the bare-bones maps look finished, so blockouts can ship.
- **Each map is its own program** (owner's ask, 2026-12-02: update the environments' styles): its own time of day, sky, haze, surface tints and far skyline, on the same kit and under the same rules for readability and fair light. The per-map styles and those rules are in [STYLE.md](STYLE.md); the palette tokens below are the base they are tinted from.
- **High-key arenas** (owner's call, 2026-12-04, from `concept/fp-view.png`): a pale glossy floor that reflects the arena, big clean wall plates, bright fill, and strong red and blue light strips that pool coloured light on the floor, with white ceiling lamps under cover and the Core's violet at the middle. Bastion first; the other maps follow once it is reviewed ([STYLE.md](STYLE.md#high-key-maps)).
- **Shapes:** big simple planes, chunky bevels and crisp hard edges. Built to be modelled low-poly. No tiny details and no loose cloth.
- **Palette** (tokens, shared with [HUD.md](HUD.md)):

| Token | Hex | Use |
|---|---|---|
| `arena-white` | `#e9edf1` | main block faces |
| `arena-grey` | `#c3cad3` | secondary faces, trims |
| `arena-steel` | `#8a94a1` | cover blocks, railings |
| `arena-floor` | `#4b535e` | walkable floors |
| `sim-void` | `#0d141d` | sky / chamber, fog end |
| `sim-grid` | `#2a3a4c` | chamber grid lines |
| `team-red` | `#ff5a3c` | Red team trim and armour paint (brighter) |
| `team-blue` | `#2f6bff` | Blue team trim and armour paint (darker) |
| `pickup-gold` | `#ffc845` | pickup weapon bands and pads, **nothing else** |
| `core-white` | `#f6f3ea` + `#b48cff` glow | the Core |

- **Telling the bases apart:** red and blue also differ in brightness. Red visors are amber and blue visors are cyan.
- **Soldiers** (the "Breacher": `concept/soldier2-breacher.png`, `concept/soldier2-teams.png`; chosen 17 Nov 2026, and chosen again on 2026-12-10 over the key-art soldier of 0.23.0 to 0.45.0: "I like the helmets and body better"):
  - **Design:** mid-weight armour in full **team colour** over a dark undersuit, a rounded helmet with a wide visor painted gold on Red and cyan on Blue, and dark gloves and boots.
  - **Telling the teams apart:** the armour is the team colour, so a soldier's team reads at any distance and in silhouette (the first, white-armoured soldier made this too hard).
  - **Both teams** use the same model; Blue's texture is the Red one re-tinted (`tools/tint_blue.py`).
- **Weapons:** chunky, readable silhouettes in matte olive-black composite with one faintly glowing stripe: mint on the starting guns, gold on pickups ([STYLE.md](STYLE.md#weapon-style)). The starting guns have no gold.
- **Font:** Rajdhani (OFL, bundled via `@fontsource/rajdhani`) for the HUD and menus.
- **Rendering:** Babylon.js. The maps' light is baked in Blender (soft overhead chamber light, a sun, and the team trims' coloured glow bouncing onto nearby surfaces, each from the map's theme) onto bevelled, panelled blocks in a dark frame; floors are glossy and reflect a little (on a high-key map, the arena itself: a reflection captured once from its middle). The soldier and guns are PBR, lit by a studio environment map. Post: ACES tone mapping, light bloom, FXAA, vignette, and (High only) grain and a touch of chromatic aberration. Emissive trims glow, and fog fades into the chamber void. The HUD is a separate visor layer ([HUD.md](HUD.md)).
- **Graphics setting:** High or Low (for the Steam Deck: no bloom, grain or chromatic aberration). High that stays under 45 frames a second for a few seconds (a tablet, an older laptop) eases itself to Low for the session; choosing High again in Settings gives it another go. Machines without a GPU, or that can't keep up, drop automatically to a light tier: no post-processing or glow, no map reflections, the 3D view at half resolution, and the plain orbiting title.

## Audio
Sample-based, spatial and adaptive. The full spec, with an event table, is in [SOUND.md](SOUND.md). The main points:
- Guns are built from layers: close, body, sub, distance tail and room.
- HRTF 3D positioning, with occlusion and reverb that change by zone.
- Enemy footsteps are loud enough to hear as information.
- Shield hits sound different from health hits. The shield sounds are armour taking rounds, not electronics (owner, 2026-12-09: "more war like, less like a computer"): a steel strike, a blast when it breaks, a heartbeat when it's low or gone, a mechanism and a "ka-chunk" for the recharge (SOUND.md).
- The sound never goes past full scale: a limiter before the speakers keeps close blasts from tripping a handheld's or laptop's own speaker protection (SOUND.md, "Loudness").
- The sound never stays off: a late window pause, a stopped audio context (a call, a headset switch) or a long fight can't leave the game silent (SOUND.md, "Keeping the sound on").
- Round music adapts as the round goes, and there's an announcer.

## Scope
**Phase 1 (the first release, 0.45.0; owner, 2026-12-09: "it doesn't need to be perfect")**
- **Modes and maps:** Breakout on Bastion, Atrium and Drillyard, Team Deathmatch on Atrium and Drillyard, in 2v2, 3v3 and 4v4 (as each map's players allow), with bots filling empty slots; and the Shooting Range.
- **Movement:** walk, sprint, jump, crouch, slide, clamber.
- **Weapons:** SMG, Sidearm, Carbine, Scattergun, Longshot, the Hammer, frags, melee; drops on death; pings.
- **Online and offline:** online through the kit's `net.js` (host runs the match and picks its setup, clients move themselves and report hits), and solo vs bots offline.
- **Bots:** waypoint navigation that knows the lanes, going for the pickups, and aim with error that depends on skill.
- **HUD, sound and menus:** the visor HUD as in [HUD.md](HUD.md), the sound as in [SOUND.md](SOUND.md) (without music), and the How to play card.
- **Models:** soldier and weapon models from Meshy, cleaned up in Blender; the Hammer built in Blender.
- **Known gap:** issue #13 (the map drawn wrong on a Steam Deck docked to a TV) is not reproduced off the Deck; the `?debug` overlay shows `ctx lost N` if docking loses the WebGL context.

**Phase 2 (after the first release)**
- **Weapons:** the Lance (its map to be chosen, now Circuit is hidden), then the five guns rebuilt to the Hammer's standard ([Coming](#coming-two-more-power-weapons-not-built-yet)).
- **Sound:** music (#33) and Team Deathmatch's announcer lines (they cost money: the owner's go-ahead first).
- **Options:** remapping (#10), colour-blind team colours (#35).
- **More:** medals for standout kills (#37), a fixed time step (#36), Relay and Grid back in the map list, the third-person animation upgrades (#18, #24) and the concept's soldier and guns (#16, #19, #20).

**Stretch**
- More maps
- A Slayer warm-up playlist
- More modes, weapons and maps (owner, 2026-12-06: "something closer to team slayer, bomb game modes, more weapons, more maps"). Not built; see [Room for more](#room-for-more-modes-weapons-and-maps)
- Custom games (round time, shield and health values)
- Killcam
- A replay of the round's last kill
- Ranked

## Room for more modes, weapons and maps
The owner wants Team Slayer, a bomb mode, more guns and more maps later (2026-12-06). Nothing below is built; it says where each would go, so today's work doesn't close a door. The HUD and menu designs drawn for this are on the design canvas (https://claude.ai/artifact/NH46C1yS2Hvpemi6x8uKnU): its Slayer and Bomb boards show the same HUD carrying a score-to-50 bar and bomb sites, and its menu boards have a mode step and a map grid.

- **Modes:** Team Slayer is built, as **Team Deathmatch** (0.33.0, [rules](#team-deathmatch)): `core/rules.js` holds a match's rules and the sim is given them. It is not yet the shape this note asked for: `Match` (`core/round.js`) branches on the mode in three places rather than taking a second rules object with its own win logic, which is the thing to change before a third mode (the bomb) goes in. The original note: today's rules are one mode, Breakout, in `core/round.js` (`Match`: phases, win rules) with `core/sim.js` running it. A second mode is a second rules object the sim is given, not branches inside `Match`. What a mode needs to say: how a round or match is won, whether and where you respawn (Slayer: yes), what the score is (round pips, or kills to a limit), which objectives exist (bomb: sites, a carrier, plant and defuse timers) and what the HUD shows for them. `m` in `net.state` would carry the mode's code, and the HUD's top band reads its score from there.
- **Pads by mode:** `TUNING.pickup.delay` (weapon → seconds into the round) is empty now that the Longshot is out from the start; a mode that wants a power weapon to arrive late sets it there; Team Deathmatch's pickups come back on `TUNING.tdm.padBack`.
- **Weapons:** a gun is one row in `WEAPONS`, its feel in `FEEL`, its hands in `GRIPS`, a reticle in `SHAPES` (`hud/reticles.js`), a finish in `render/gun-looks.js`, sounds in `sound/events.js` and a model from `tools/blender/guns.py`. A gun's own aim assist while zoomed goes in `AIM.scoped`. The reticle sheet on the canvas has shapes for a few candidates.
- **Maps:** a plan in `concept/maps/build_plans.py`, a theme in `themes.json`, a bake, and a name in `MAP_NAMES`. Relay and Grid are hidden, not deleted. A bomb mode needs sites in the plan; a Slayer mode needs respawn points away from the enemy.

## Definition of done (for the build pass)
- **Play:** the first round teaches by doing (control prompts in pre-round). Mirrored spawns, the round state machine above, a working rematch. Bots are a fair challenge on Normal.
- **Feel:** distinct hit markers for shield, health and kills. Shield break flicker, FOV kick on sprint and slide, landing dip, recoil. Reduced shake removes camera shake, HUD sway and flashes.
- **Audio:** everything in SOUND.md's event table, routed through the kit's audio buses and following the Settings sliders.
- **Screens:** title, lobby (mode, size, map, bot skill), pause, settings, round-over, results. Every menu on `menu.js`, working with controller, keyboard, mouse and touch.
- **Accessibility:** team colours that also differ in brightness, text ≥ 24 px scaled by `textScale`, no hard-coded button names, no mashing.
- **Scaling:** 1280×800 and Steam Deck first, HUD crisp at DPR 2. On any other shape the game fills the window (since 0.32.0): the view and HUD grow sideways or upward from 1280×800, never stretched. The first-person view keeps the same width of view on every screen (`FOVMODE_HORIZONTAL_FIXED`), so a wider window sees no further to the sides.
- **Under the hood:** `TUNING` file, clamped `dt`, `?debug` overlay, < 150 draw calls, `npm run check` green.

## Open questions / assumptions
- **Decided 17 Nov 2026:**
  - **Health doesn't regenerate** within a round.
  - **Motion tracker** — Within 18 m, footsteps and pings are supplemented by contacts for teammates and moving enemies. See HUD.md.
- **Sidearm vs Carbine:** settled in 0.12.0 (owner's call): the Carbine is a four-burst kill (8 per bullet, 0.30 s between bursts, ~0.90 s), so the pickup beats the Sidearm (five shots, ~0.96 s).
- **Ragdolls are cosmetic:** each copy simulates its own, so a body can land in a slightly different spot on each screen. Nothing in the rules reads them.
- **Team Deathmatch's numbers** (40 kills, 8:00, 5 s respawn, 2.5 s spawn shield, pickups back after 30 s / 90 s) are a starting point from bot matches; to be checked in playtests with people.
- **Round time 2:00 and first to 5:** to be checked in playtests with bots, aiming for matches of about 12–15 minutes.
- **Name:** *Livefire*, chosen 17 Nov 2026. A first search found no game by that name on Steam; the nearest is *Live/Wire* (Wild Village Games, 2021). Run a trademark check before launch.
- **Friendly fire:** off (assumed). Your own grenade still hurts you.
- **Online trust:** as in Vantage, each copy trusts its own movement and hit reports (casual play, no anti-cheat). The host still takes a player's shots and throws for `TUNING.net.tradeWindow` (0.25 s) after it saw them die, since those crossed the kill on the wire; a round already decided isn't reopened.
- **Phones in the PushPlay app:** settled 2026-12-17. The kit (v55) takes the device gate as its runtime file `device-gate.js` and lets `"phone"` stand with `"gamepad"` and no `"touch"`; PushPlay Studio gives such a game the Phone label; the app already lists a Phone label game with only a controller as "Pair a controller to play". Livefire now claims `"phone": { "orientation": "landscape" }`. Still open: moving from Livefire's own `src/screens/device-gate.js` to the kit's runtime copy with `update-runtime`.
- **Tiebreak objective:** with the Core removed, time-up goes to players alive, then total shield and health. Whether a Core mode comes back is open.

## Changelog
- 0.68.0 (owner, 2026-12-31: "yes, build Drillyard into the game"):
  - **Drillyard**, a new map for Breakout and Team Deathmatch, 3 v 3 or 4 v 4, laid out after The Pit ([Drillyard](#drillyard-108--84-m)). The biggest map so far, at 108 × 84 m.
  - **Slanted walls:** a plan can hold `poly` shapes, blocks on any outline. Collision is in half-metre strips; the bake draws them true. Trenches can now join without a wall between them.
  - The tests that list which maps are offered, and where the Hammer and Ranger are, now include Drillyard.
- 0.67.1 (owner, 2026-12-27: "Remove the preset picker, it's confusing"):
  - **No more match presets:** the Quick Breakout, TDM Warm-up and Custom tabs from 0.65.0 are gone from Match setup and the online room's Match settings, with X's "Next preset". Both pages are laid out as before them. Anyone who had left it on a preset gets their own setup back. The room still shows everyone the clock and the respawn wait.
- 0.67.0 (owner, 2026-12-26: "Build the Ranger with the service rifle look on Bastion, and also the anvil"; the looks were picked from a page of concepts):
  - **The Ranger**, a semi-auto marksman's rifle with a 3× scope: four shots kill, the last to the head. One on each forward post's roof on Bastion ([Bastion](#bastion-84--32-m)), and one on the Range. Its aim assist stops at 40 m, not the 55 m on the concept page: only the Longshot's reaches past 40 (owner, 2026-12-09).
  - **The Anvil**, a belt-fed support gun: 60 rounds that start wide and tighten as you hold the trigger, at 60% of your walking speed. Its reticle closes as it settles, so you can see it. On the Range only: its map is the owner's to pick.
  - **Their own models and reloads** ([STYLE.md](STYLE.md#weapon-style)): the Anvil's feed cover opens, the box and belt come out, and the cover is clapped shut on the new one.
  - **How it settles** is `settle` and `fireWalk` in `WEAPONS`, read through `Weapon.spreadNow()` and `Weapon.pace` (`core/weapons.js`), by your own copy and by bots alike.
  - **The Range** has eight lit frames, and the Reticle page shows eight reticles, stepped left and right so they fit.
- 0.66.1:
  - **Other soldiers crouch-walk backwards without sliding** (issue #42): the legs could not turn far enough to face a backwards move, so the feet walked sideways while the body went back, slipping up to 4.4 m/s. Past 105° from the aim the legs now face the other way and the crouch walk plays in reverse; the slip is at most 0.3 m/s in all eight directions, and a test measures it standing, crouched and sprinting. Only how others are drawn: nothing about movement changed.
- 0.66.0:
  - **Team Deathmatch says when it is nearly over** (the on-screen part of issue #38; owner, 2026-12-26: "Cues B"): a line by the score when either team is 5 kills from the limit, and at one minute left ([HUD.md](HUD.md)). The countdown already names the mode and its kill goal, so the start has no new line. No announcer lines yet: recording them costs money.
- 0.65.0:
  - **Text size reaches the match results** (issue #32): the labels, team scores, player rows and medal names grow with it. At the larger sizes the columns close up and four or more medals go in two rows with their names beside them. A long name shrinks to fit and is never cut. Normal looks as it did.
  - **Hold or toggle for crouch, zoom and keyboard sprint** (the part of issue #10 that doesn't need the kit): three rows on the Controls page, all on Hold as before; crouch and zoom apply to every device. A toggle lets go by itself when you die, respawn or a round starts. A toggled crouch also ends when you jump, sprint or slide; a toggled zoom ends when you sprint, swap guns or take a hit. Two quick presses are the Longshot's second level. Remapping still waits on the kit.
  - **Reticle size and outline** (issue #35; owner, 2026-12-26, option B of the canvas "Livefire: reticle, presets and drills options"): Controls opens a **Reticle** page: Size (Normal, Large 1.35×, Extra large 1.7×), Outline (Normal, Strong) and Reset, beside all six guns' reticles on a bright wall and in a dark corner. It covers the melee chevrons, the hit markers and the scopes too. Only the drawing changes: spread, aim assist and where shots go do not. Normal looks as it did.
  - **Match presets** (issue #34; owner, same day, option C): Quick Breakout, TDM Warm-up and Custom are tabs above Match setup and the online room's Match settings ([Match settings](#match-settings)). The room now also shows everyone the clock and the respawn wait.
  - **Shooting Range drills** (issue #31) are dropped for now (owner, same day: "Skip the drills for now").
- 0.64.1 (owner, 2026-12-25: "The shooting range has double of some weapons, and doesn't have the pistol, fix that"):
  - **One of each gun on the Range,** in one row behind the firing line, each in front of its own lit frame: SMG, Sidearm, Carbine, then Scattergun, Longshot, Hammer, with the middle clear to walk out. The pads were mirrored north to south, so every gun but the Longshot was there twice, and the SMG's and Sidearm's were behind the start, where they were missed. The rest of the Range is still mirrored.
  - As everywhere, a pad offers a gun only when you aren't carrying it.
  - The two tests that expected mirrored pads (every gun's, and the Hammer's) now expect one of each.
- 0.64.0 (owner, 2026-12-25, picks from the options pages for issues #16, #17, #20, #21 and #23):
  - **Medal popups** ("Forged metal; fading band; under the shield bar; unfold"): struck metal badges, one popup at a time, a medal cut short is shown after the one that cut it, and they step aside for a grenade warning ([HUD.md](HUD.md#combat-feedback)). The results screen has the same badges. A test that kept the old popup clear of grenade distances is replaced by one for the new place.
  - **Kill feed** ("two halves; gun, then a sight; your lines: accent outline; slide"): the killer's half in their team's colour. Your own grenade no longer reads "You … You".
  - **Less loose cover on Atrium and Bastion** ("For the cover on the maps, go with recommendations"): what went and why is in each map's section. Layout, pickups and every sightline test are unchanged, but for the catwalk's third low wall, which its test no longer lists.
  - **The Range is Blue hour,** with distance lines and lit gun frames ([STYLE.md](STYLE.md#environment-style-range-blue-hour)).
  - **Two more tests moved with the picks:** the one that says no two maps share a look now covers the match maps only, and the cover-seam test samples a block that is still there.
  - **New store screenshots** of both maps, the Range and Match setup, from real matches (`tools/art/play.mjs`, which can now wait for a kill of yours).
  - **The maps changed,** and the game server reads them: `LIVEFIRE_REF` moves to this version's commit before it is published.
- 0.63.0 (owner, 2026-12-24, from issues #18, #22 and #25):
  - **Running feels like running** ([First-person sprint](#first-person-sprint)): a carry for each gun, a pump with every stride, a moving view, a wider view (8°, was 5°) and louder steps of your own. Speeds and timings are unchanged.
  - **Circuit is hidden** ("remove the map circuits for now"). Team Deathmatch is on Atrium alone, so it has no 2 v 2 for now. Its plan, bake, look and tests stay.
  - **The Range has a pad for every gun** ("make sure all guns have available pickups"): the SMG and Sidearm join the other four behind the firing line, so you can swap back to a gun you started with. (One of each since 0.64.1.)
  - **`src/core/` changed,** so the game server's `LIVEFIRE_REF` moves to this version's commit before it is published.
- 0.62.0 (owner, 2026-12-23: "connect Livefire"): **online matches run on the dedicated server.** The code is 0.61.1's; the version is what moves it. The relay's `DEDICATED_GAMES` setting sends Livefire from 0.62.0 on to the game server, and the build still knows only the relay's address. 0.61.1 and older stay on the relay, with a player's copy as host. Straight to `main`, by the owner's choice, without a Beta playtest first.
  - **When `src/server-rules.js` or `src/core/` changes,** set `LIVEFIRE_REF` on the `game-server` service to the new commit and deploy it before publishing the build that needs it.
- 0.61.1: **guests on fast screens stay connected.** `net.js` (kit 62) sends a guest's input at most once every 12 ms. It sent one a frame, so on a 120 or 144 Hz screen a guest went over the relay's 90 messages a second and was cut off within seconds of moving.
  - **Ready for a dedicated server, which isn't live.** `src/server-rules.js` runs the same `Sim` on PushPlay's game server, so no player is the host. The room's leader picks the setup and rematches; on the relay that is still the host. Online matches use the relay until the server is deployed.
- 0.61.0 (owner, 2026-12-22: "remove the audio debuging stuff from the pause menu, and update the thumbnails/other assets to prep this for a new launch"):
  - **The pause menu has no audio readout.** Its numbers are in `window.__audio` under `?debug`. **Restart audio** is in Settings, under Controls: the game restarts lost sound by itself, but some browsers don't report gaps.
  - **New cover, hero and banner** (the owner picked "First person & game logo" from four scenes and three titles): your own view of Bastion's west ramp with three Blues holding the deck, under the menus' logo set in Chakra Petch italic. Rendered from the game (`tools/art/`), no generated art.
  - **New screenshots** of today's Bastion, Atrium, HUD and guns, from real matches against bots on High graphics (`tools/art/play.mjs`).
- 0.60.2: **shorter freezes as a match starts**, on browsers without background shader compiling (`render/shader-pace.js`). Up to 20 shaders were waited for inside one frame. They now finish a few a frame, and a soldier or gun shows once its shader is done. With two copies drawn in software on two cores, the longest freeze went from 2.5–4.6 s to 0.8–1.2 s. (This was made because 0.60.1 failed to publish, but it wasn't the cause: PushPlay's online check called the match missing when the second copy only drew too slowly to be asked. Fixed in the kit, version 61.) Browsers that compile in the background are unchanged.
- 0.60.1 (owner, 2026-12-22, on 0.60.0: "the audio is stilll cutting out, but restarting it works"): **the game restarts the sound by itself.** Its automatic repairs now open a fresh audio session, as Restart audio does, and gaps in what the browser delivers set one off during a match. A device that has needed one starts on the larger buffer from then on (SOUND.md, Mix).
- 0.60.0 (owner, 2026-12-22: "Even after hitting restart audio, it's not working. Also, where are the changes for the updates home screen that is faster and no character model"):
  - **Home screen** (issue #19, the owner picked A, Atrium): a still of Atrium's ring, drawn from the game (`tools/art/menu.json`), replaces the close-up of a soldier on every graphics setting. How to play and Settings keep it when opened from the title. No map, model or physics loads until you go on to a match, so the first match setup or Shooting range after opening the game loads them then. On production builds in headless Chromium at 6 MB/s, the finished picture went from about 2.3 s to 1.0 s and the home screen's download from 21.7 to 4.4 MB.
  - **Restart audio** opens a new audio session with a larger buffer instead of pausing and resuming the stuck one, and phones start with a slightly larger buffer (SOUND.md, Mix). The cutout itself hasn't been reproduced, so whether this cures it waits for the owner's device.
- 0.58.1 (owner, 2026-12-20, on the Steam Deck and the PC launcher: "There is still a bug on the beta branch where the audio gets cutoff. I think when a grenade goes off, and will randomly come back", "I think its due to the muffling of the sound"): **a limiter before the speakers** (`src/sound/master.js`, SOUND.md "Loudness"). Run through the game's own mixer offline and in a live bot match in a headless browser, a close grenade never cut the game's sound: the context kept running and gunfire after it played. What it did do was go past full scale: one close grenade peaked at 1.1 times full scale, two over gunfire at 1.5, heavy with 20 to 60 Hz from the blast's drop and each shot's sub. Handhelds and laptops guard their speakers from that by clamping all of the sound for a while, which plays as a muffle, then a cut, then the sound coming back by itself. The kit's master bus now goes through a 30 Hz high-pass and a limiter at −2 dBFS before the speakers: the same worst case peaks at 0.9, and anything under the limit plays at exactly its old level. Not yet heard on a Steam Deck.
- 0.49.1 (owner, 2026-12-17, testing 0.49.0 on an Android phone: "the controller is laid out like an xbox controller, but the buttons are not working as expected, cause its using the other 8bitdo layout"; then "It depends on the type of 8bitdo controller, can't just have all of them act the same" and "Needs to work for every game, and remember the devices if possible"): **the game asks which button is A.** An 8BitDo in its Switch mode calls itself "Pro Controller" whether it has Xbox letters (A at the bottom) or Nintendo ones (A on the right), and Android reports its buttons in Nintendo order, so on an Xbox-lettered one the bottom button came in as B. No name can tell the two apart, so kit v56's `input.js` puts a "Press A on your controller" card over the game the first time such a controller is used, makes the button pressed A (X and Y follow), and keeps the answer by controller name in this game's storage. The Controller page has **Swap A/B and X/Y** (Auto asks, Off, On; `settings.data.faceButtons`, applied at startup with `input.setFaceButtons`; choosing Auto again asks again). `update-runtime` also brought `menu.js` v54, `prompts.js` v53, `fit.js` v55 and the kit's `device-gate.js` (not used yet). Remembering a controller across games needs the PushPlay app and launcher to keep the answers (each game has its own storage).
- 0.49.0 (owner, 2026-12-17: "make livefire playable on phone, but only if a controller is connected … reusable by other pushplay games"):
  - **Phones and tablets with a controller:** the device gate (Controls → Phones and tablets). It reads what the game plays with from `pushplay.json`'s `inputs`, so the same module works for any PushPlay game.
  - **A phone page no longer zooms out:** the 3D canvas starts 1280 px wide before it is fitted, which widened a phone's page in portrait and left it zoomed after turning sideways. The page's body is pinned (`index.html`), so a canvas can't widen it.
- 0.48.0 (owner, 2026-12-13: a better melee sound "from 37 hits/punches", a Halo-like cue before you respawn, and "other sounds we can have for free, like shrapnel, jumping, sliding"; picked from a listening page with "go with your picks for all of them"): **new sounds from free public-domain recordings** (CC0 packs on OpenGameArt, layered by `tools/free_sfx.py`). Footsteps are boots on metal, eight takes that never repeat back to back (they replace the two robot steps); a jump is a boot pushing off, a landing both boots and a thud, a slide a real scrape. A melee swing is a heavy spear's, its blow a punch over a low thump, with a crunch after it on a kill (the air gust, face-shield rattle and axe-and-iron hit are gone). A blast throws shrapnel: fragments whizzing out and metal and grit pattering down. A round passing within 2.5 m of your head whizzes past where it passes. Gunfire past 25 m fades into a single shot recorded from mid distance with its echo, all of it by 45 m. In Team Deathmatch, while you're down, your respawn counts 3, 2, 1 with the round start's hits, and a rush and your shield locking on tell you you're back. The rules are `src/sound/cues.js` (tested in `tests/cues.test.mjs`). Death grunts wait (owner: "dont worry about the grunts for now").
- 0.47.1 (owner, 2026-12-13: "the how to play popping up the first time you play is annoying, remove that"): **How to play no longer opens by itself** at the start of your first match (it did since 0.45.0, issue #38 in the old repo). It's still on the title and pause menus, and its first-match wording ("Before you drop in", Got it / Pause, "The match waits for you") is gone. `seenHowTo` is no longer read or saved.
- 0.47.0 (owner, 2026-12-13, from a reference clip of another Halo-like playtest: "make livefire look a little closer to this… the animations and explosions. And the way the grenade throws and bounces"):
  - **The blast:** a dense fireball with tongues of flame shooting out of it (`fx.js explosion`), then thick warm grey-brown dust that bursts out, billows up and hangs for two or three seconds, with more rolling out along the floor about as far as the blast reaches (a new `dust` sheet, `tools/make_vfx.py`; the old smoke was too thin to see on grey floors). This replaces the glowing shockwave ring of 0.13 (owner's call, same day): the dust on the floor shows the reach instead.
  - **No more white glare:** the glow pass bloomed the fireball shell into a white dome and the scorch into a white patch on the floor. The shell is gone (out of the glow pass it read as a solid orange ball; the fire and its tongues do its work), and scorches and bullet holes stay out of the glow pass (`metadata.halo = 0`, read by `look.js`).
  - **Bodies thrown by blasts:** a frag or rocket that kills throws the body high and tumbling, away from the blast: about 3 m up right by it, under a metre at the edge of its reach (`blastFling` and `BLAST_FLING` in `render/ragdoll-plan.js`). Other kills push as before.
  - **A streak behind a grenade:** a live grenade leaves a short glowing line of dots that fades in a moment (`fx.nadeTrail`, `trailDots` in `grenade-look.js`), so you can follow its arc, each bounce and the skid along the floor.
  - **The throw:** the gun stays up while the left hand throws (it barely dips, `FEEL.throwGun`). The screen no longer flashes orange as the grenade leaves your hand: the glow pass ignores transparency, so the halo of a grenade just thrown, 0.6 m from your eye, bloomed over everything. A grenade's halo and glow now fade in from 1.2 to 3.5 m from the camera (`nearFade` in `grenade-look.js`), and the one in your hand glows softly (`FEEL.heldNadeBloom`).
  - **A body in the air isn't "still standing":** the safety net for dead bodies left upright (issue #1) waits until a ragdoll has come down (`Ragdoll.moving()`), so it no longer cancels a body a blast threw high.
  - **Shorter throws** (owner's call, same day): 14 m/s plus 3 up (was 17 and 4), so a grenade lands at mid range ([Rules](#rules)). Bots aim their lobs again: they had been throwing every grenade about 24 m whatever the distance (`TUNING.bots.lob`, `grenadeRange` now 7 to 18 m).
- 0.46.0 (owner, 2026-12-10: "Can we change back to the old model without breaking the animations and stuff? I like the helmets and body better"):
  - **The Breacher is back:** the soldier of 0.4.0 to 0.22.x (its dense remake from 0.10.0), from git (`assets/models/soldier.glb` and `soldier_blue.webp` as at b80f200). Its Meshy files can't be downloaded any more, so it is the model exactly as it shipped then, with its own paint; the battle-worn paint, team-colour forearm bands and matte lift that `process.py` gives the key-art soldier aren't on it.
  - **Everything since still plays on it:** it has the same 24 bones and clip names as the key-art soldier, so the aim poses, upper-body actions, ready stance and braking step, planted-feet turning, gun hold and ragdolls work unchanged (checked in renders from the game: standing aim, sprint and crouch-walk side by side with the key-art soldier).
  - **Rebuilt from it:** the ready stance and braking step (`moves.py`), your first-person arms (`fp_arms.py`, so your forearms are the Breacher's in your team colour), and the stride lengths (its own clips' measurements from 0.22, with the back runs measured from today's clips, which it now plays).
  - **No slit glow or chest light:** they were drawn for the key-art helmet's slit and chest plate, and showed as a faint band across the Breacher's painted visor. They're off (`SOLDIER_GLOWS` in `render/soldier-looks.js`) and kept for that model.
  - **Cover, banner and store screenshots** taken again with the Breacher; the Red on the ramp now sprints up it (frozen in the Breacher's own slide clip, it looked like a soldier kneeling in mid-air). The Atrium shot now waits until the round's banner has gone; in three headless runs no teammate stayed in its frame, so it shows the map alone.
- 0.45.0 (phase 1 release candidate; owner, 2026-12-09: "are there any other things you would do before marking this game as done for a phase 1 release?"):
  - **How to play** (issue #38, from PR #45): a controls card for the device in your hands, the first time you start a match and from the title and pause menus. It lists pinging and Pause too, which arrived on beta after the card was written.
  - **The release branch** brings in #47 (0.44.1) and #44 (0.44.2) above. From #46 (a vertical look speed), only the mouse's part was needed: 0.41.0's Controller page already sets the stick's. The Controls page has an **Up and down speed** (1–10, 5 as before: the mouse 1:1, the arrow keys at their pitch share) for the mouse and keys (`lookYScale` in `core/aim.js`).
  - **Issue #13:** a lost WebGL context restores cleanly, and resizing a match from 16:10 to 1080p keeps the map right, so neither explains the docked Deck. The `?debug` overlay now shows `ctx lost N` when the context is lost.
  - **Scope** now says what phase 1 ships and what waits for phase 2.
  - **New cover and banner**, rendered in the game with today's soldier and Bastion (`tools/art/action.json`, restaged for the rebuilt map): a Red push up the west ramp onto the Core deck against Blues holding it, one leaping off it, muzzle flashes and no tracers.
- 0.44.2 (issue #32, from the 2026-12-06 audit against Halo and other arena shooters):
  - **Guests see the host's setup in the room:** the host shares its choice in the room's state (`net.state.su`, `core/room-setup.js`); a guest's room screen shows it in two lines ("Breakout · Bastion · 4 v 4", "First to 5 rounds · Normal bots") and follows the host's changes live. Every copy starts on that map, where guests used to load their own saved map until the first frame of the match corrected it.
  - **Change setup works online for the host:** on Results it opens Match setup (the same screen as Play vs bots, with the map panel); Start rematches the whole room with the new choice and saves it as the room's setup, Back returns to Results.
  - **Guests follow the host's rematch:** a guest's Rematch and Change setup are greyed out, and the guest goes back into the match on their own once the host starts it. Before, a guest stayed on Results after the host rematched.
- 0.44.1 (owner, 2026-12-09: the game could stay paused with its sound muted after a quick switch away and back):
  - **Runtime files on kit 51** (`update-runtime`; they were v10 and v11). The kit used to fire a window pause a tick late, so a focus that came back first was followed by the pause, which left the master volume at 0. Pause and resume now come in order. The sound also comes back by itself after the browser stops it (a call, headphones, the output device changing), and a key, tap or controller press clears a launcher pause whose resume never came.
  - **Graphics is the kit's `quality` setting:** one Graphics row in Settings (High, Low), which starts on Low on a device the launcher calls slow, such as a TV box. A Low picked before carries over; the old saved High gives way to the device's default (`moveGraphicsToQuality` in `src/screens/saved-settings.js`).
- Unreleased:
  - **The shield sounds are armour taking rounds** (SOUND.md; owner, 2026-12-09: "I hate the sounds for shield going down and broken… not so electronicy", then "more war like, and less like a computer"; picked from two rounds of options: "Hit B, Break B, Low C, Gone A, Recharge A"). A hit on a shield is a steel strike, with a ricochet's whine on some hits; a break is a rocket striking metal with a short blast tail; low shield is a quiet heartbeat, and once it's gone a heavy, fast one, twice a second (it replaces 2026-12-05's beep); the recharge winds a mechanism as it starts and locks with a pump's "ka-chunk" when the shield is full. All layered from the Sonniss recordings by `tools/shield_sfx.py`.
  - **Your shield being gone is plain to see** (HUD.md; owner, same day: "it still doesnt seem very clear when your shield is done"; option A, "tone it back a little bit"): cracks across the corners of your visor and a red edge that pulses with the heartbeat, until the recharge starts.
  - **The Hammer has its silhouette** in the kill feed and the ammo panel (owner, same day: "rockets are missing an icon in the kill feed"); the ammo panel was blank with it.
  - **Fixed: the sound sometimes stopped mid-match** (owner, 2026-12-09: "sometimes the audio will stop working in a game"). Three causes. A quick switch away and back (alt-tab, a notification, an overlay) let the page's pause land after its resume, leaving the sound muted until you clicked away and back; a stopped audio context (a call, a headset switching) only came back on a key or mouse press, never a controller's; and a big fight could start more sounds than a weak device mixes, with no limit. Now the game unmutes itself whenever the page is visible and focused, restarts a stopped context on any return to the page and once a second while it plays, and holds 32 sounds at once, dropping the farthest first (`sound/keep-alive.js`, `sound/voices.js`). Long tails (the Hammer, blasts) no longer cut off early. Under `?debug`, `__audio` shows the context's state.
  - **You can tell you're hitting, as in Halo** (owner, same day: "its currently hard to tell you are hitting them, compared to a game like halo"): your hit marker, its tick and the spark on their body show the moment you fire, from your own aim, instead of after the host replies (a round trip online); the host's reply only upgrades them (a kill). Each hit is heard where it lands: a crackling zip on a shield, a dull thud on a body. Sparks on a body with no shield left are dark red and heavy, not blue (`match/hit-predict.js`).
  - **The shield shell and the pop** (owner, same day: "its very hard to visual tell when a players shield is done"; "Halo-style shell"): a hit on a shield lights a shell over the soldier's whole body in their shield's colour, faint on a full shield and brighter the lower it is, with a glow that reads across the map. When the shield breaks, the shell flashes white, swells and bursts, with shards, a burst of light and a glass pop heard loud at the target; after that, no shell, only the dark sparks, so a broken shield is plain at a glance. The old lingering crackle is gone. Without a GPU, the body flash and its outline (thicker far away) stand in for the shell (`render/shield-shell.js`; STYLE.md, "The shield shell").
  - **Blasts push, and your own hurts you at half** ([Rules](#rules); owner, same day: "Halo-like", "Halve own blast"): frags and rockets throw people away from the blast, you included, so rocket and grenade jumps work; your own blast does half damage to you. The damage arc points at the blast, and a body killed by one is thrown away from it.
  - **The Hammer feels like a rocket launcher** (owner, same day: the firing kick, the rocket in flight, the explosion and other players' view were all weak). It slams back into your shoulder and the tubes jump up, then sink with the weight (its own firing clip, `fp-clips.js`), the view jolts and widens a touch, and smoke rises off the muzzle. The rocket is a finned body with a band, a hot core and a flickering flame, trailing flame and smoke, and you hear it roar past. Its blast is bigger and hotter than a frag's, with a white core, dirt thrown up, a wider scorch, a deeper boom with a long tail and a hard thump on a direct hit; one near you shoves your view away from it (not with Reduced shake). Another soldier's Hammer no longer draws a bullet tracer: it flashes with a backblast and smoke, and their gun kicks up and back (every gun now kicks on other soldiers).
  - **Soldiers stand, turn and stop with clips made for them** (STYLE.md, "Soldier style", how they move; owner, 2026-12-08: "Yes" to the Blender clips for the idle, the turn steps and the stop). Standing, a soldier plays its own ready stance (`idle_ready`, written in `tools/blender/moves.py` from numbers, no Meshy): feet a shoulder-width apart, the left ahead, knees bent, breathing and shifting its weight from foot to foot with the feet still, in place of the held stock idle and the code breath. Turning on the spot, the feet stay planted on the floor while the body turns over them and step, one at a time, when they fall behind (`render/pivot.js`, through the legs' IK), so a 180° turn no longer lunges on the strafe clip's legs. Stopping from a run, a half-second braking step plays (`stop`): the lead foot plants, the pelvis drops, the chest sits back and the trail foot comes in. The motion strip gained the stop and a bot at a round's start.
  - **Controller settings** (owner, 2026-12-08: "need to add sensitivity settings for controller"): Controls now opens a **Controller** page with **Look speed: across**, **Look speed: up and down** and **Look speed: zoomed** (1–10 each; 5 is the old feel, so nothing changes until you move them), **Look acceleration** (Off, Low, Normal, High: how much faster a held full stick turns), and the stick dead zone, aim assist, sprint and rumble settings that were on Controls. Controls keeps the mouse and key look speed, field of view and invert look. The old Controller look speed carries over as the across speed.
  - **Every gun has its own aim-assist range, shorter, and the reticle turns red only inside it** (owner, same day: "each weapon needs to have a max range for aim assist"; then, 2026-12-09: "match Halo… the ranges are too long, I can use the sidearm across most maps"): friction, pull and bullet magnetism stop past it, and as in Halo it is also where the reticle turns red over an enemy (green over a teammate): SMG 18 m (was 26), Sidearm 30 m (was 50), Carbine 40 m (was 60), Scattergun 10 m (was 14), Longshot 70 m (was 90; its assist only scoped, its red scoped or not), Hammer no assist and red within 30 m (`AIM.redRange`). The reticle used to turn red anywhere within the gun's full range (the Sidearm's 120 m). A gun added without a range now gets no assist and never turns red, where it used to get 30 m, and a test checks that every gun has one. Bots' bullet magnetism uses the same ranges.
  - **The Longshot has no aim assist unscoped** (owner, same day): as it already was, now also tested through its aim-assist range and magnetism, so a later change can't bring it back.
  - **The Hammer hits harder** (owner, same day: "the rocket launcher needs to be more powerful"): 160 at the centre of the blast over 6 m (was 128 over 5 m), so it kills from full within about 3 m (was about 1.5 m) and breaks a full shield out to about 4.5 m. Your own rocket hurts you as much. Bots keep out of the bigger blast on their own (`TUNING.bots.rocketSafe` is counted from the radius).
  - **Other soldiers move more naturally** (STYLE.md, "Soldier style", how they move; owner, 2026-12-08: "the idle animation is really awkward for bots, would like the movement and turning and everything to look more natural"). Standing, a soldier holds a calm ready stance, breathing and shifting its weight, each on its own beat, instead of the stock clip's look-around. A small change of aim turns the chest, not the feet; a big one steps round to it with short side steps instead of spinning the whole body. Running, the legs bend round to a new direction, the chest leans into speed and turns, and the clip no longer flickers between standing and running on a speed near the line. Gameplay is unchanged: this is only how bots, other players and dummies are drawn.
  - **Fixed: other soldiers flashed up in the middle of the map** (owner, 2026-12-08: "a character model will flicker in the middle of the map near the hammer pickup"; the Hammer's pad in the very middle). Each time a soldier changed guns or respawned, the rig stood it at the map's origin to measure its hand for the new gun and left it there, so for one drawn frame it showed at the middle of the map (on Atrium, on the Hammer's pad). The rig now puts the soldier back where it stands (tested in `tests/soldier-rig.test.mjs`, the first test that runs the real soldier model on Babylon's headless engine).
  - **The Hammer is on Atrium, in the Scattergun's place** ([Atrium](#atrium-88--56-m); owner, 2026-12-08: "on atrium replace the scattergun with hammer. on bastion, dont put the hammer"). Its pad is in the very middle of the rotunda, at the bottom of the well under the deck, so the fight for the middle is now over a rocket launcher; Atrium has no Scattergun. Bastion has no Hammer. The Range has one at each end of its row of pickups, to try the reload without a match. Tests check all three. Rebaked.
  - **Two power weapons on the way** ([Coming](#coming-two-more-power-weapons-not-built-yet)): the Hammer, a rocket launcher, and the Lance, a charge rail. Both get a model built from separate parts in Blender, first-person arms with moving fingers, and their own animations in first and third person. The Hammer comes first, end to end. Owner's calls: the names, full damage from your own rocket, and one new gun per map (the Hammer on Atrium, the Lance on Circuit; the owner later took the Hammer off Bastion).
  - **The Hammer has its model** (STYLE.md, "Guns built from parts"): built from a parts list in Blender (`concept/guns/hammer.json`, `tools/blender/gun_build.py`). It has an olive-black body stepping down to a dark twin muzzle with real bores, the rockets showing inside. The rear clip carries both rockets. A boxed 2x optic sits on the left, with the ammo counter beside it. Its clip, rockets, trigger and latch are separate pieces, ready for their animations. The critic took it from 5 to 8 in three rounds. In first person it sits further right and nearer (`GRIPS.hammer.hip`), so it comes in from the bottom-right edge with its left side showing. Zoomed, it raises the optic to the eye, then hides, and the HUD draws the 2x scope, as on the Carbine. Its own first-person clips and the shoulder hold come next.
  - **The Hammer plays** (on Atrium and the Range: see below): rockets flown by the host (`core/rockets.js`, numbers in `TUNING.rocket`), reported by a human's copy as `rocket { o, d }` and drawn from `net.state.r`; the blast is a frag's (`blastDamage` in `core/weapons.js`, shared now by both), and a shot report can't carry it. Bots aim it at the feet, lead a runner, never fire inside their own blast and swap off it up close. It has its reticle, recoil and sound. The markup page (`tools/map-editor.mjs`) now builds for maps with come-back spots too (Atrium failed before).
  - **The Hammer has its own reload** (STYLE.md, "Guns built from parts"; `src/render/fp-clips.js`): the launcher tips up with its rear in view, right of centre. The left hand turns the clip's glowing handle a quarter turn to unlock it, draws the spent clip out the back, holds it up and drops it, brings a fresh one up and shoves it home flat-handed (the launcher kicks), then turns the handle back to lock. Each step has its sound. The rockets in the bores go as you fire them and come back with the new clip. The other guns keep the shared reload until they are rebuilt.
  - **Fingers that move** (STYLE.md, "Guns built from parts"): the first-person gloves now have finger bones. The trigger finger squeezes on each shot and eases off, and the left hand opens as it goes for the mag and closes on it through a reload, and holds the grenade. At rest the hands sit exactly as before. Every gun has this, not just the Hammer.
- 0.38.0:
  - **Atrium moves to the dark chamber and loses its blocky middle** ([Atrium](#atrium-88--56-m); owner, 2026-12-08: "is there a way to make things less blocky, and for the look to fit the theme of the game better", then "move to the darker chamber look"). Its look is now **Lights down**: a dark navy sky over the sim chamber's grid, the arena lit pale from above, as in `concept/fp-view.png`. The rotunda's deck, railing and wall are drawn as true rings and the two curved ramps as smooth ramps, instead of stepped blocks; a violet strip runs round the deck's lip, white strips along the curved ramps' edges and the walkway and room ramps, and the team's colour along each keep's ramps. Collision is unchanged in shape: the round pieces are now half-metre blocks, so they stay within about 0.3 m of what is drawn (tested). The deck's openings for the curved ramps are now each other's half turn, like the ramps: mirrored, they had left a hole in the deck's edge on Blue's side. Rebaked.
- 0.37.1:
  - **Atrium's flanks are a room each** ([Atrium](#atrium-88--56-m)): on both sides, a roofed room at the deck's height along the outer wall, built hard against the walkway's ramp (no gap between them), with windows toward the middle and a ramp in at each end. It replaces the north arcade and the south ledge, so the two flanks are now the same; the Longshot is in the south room, and the come-back bays are in the four corners. Tests check both rooms, the ramp meeting each room's wall, the ways in, and that nothing sits on a ramp.
  - **The deck's wall facing each base is lower in the middle** ([Atrium](#atrium-88--56-m)): chest-high straight opposite the starts, so you can shoot over it from the top toward the base, and head-high either side to duck behind. It is no lower than chest height, so the two keeps' roofs still can't see each other over the middle (tested).
- 0.37.0:
  - **Atrium is bigger** ([Atrium](#atrium-88--56-m)): 88 × 56 m (was 56 × 36), sized by run time to a Halo 2 arena with sprint taken into account: 10.4 s keep to keep at a sprint. Same keeps, longer runs, more cover. Rebaked.
  - **Atrium's keeps:** each is a solid block (no ground-floor room); the teams start on its roof terrace, under a canopy on pillars, behind waist-high railings, with one big ramp down the front and one down each side. **The middle plays like Halo 2's Sanctuary:** the Scattergun in the very middle of an open ground floor (the core is gone), the deck above looking down on it, and two curved ramps up the inside, one on each side, as well as the flank walkways. Tests check the keep has no room, the three ramps onto the roof, the starts under the canopy, the open hall, the Scattergun in the middle in sight from the top, and the two curved ramps.
  - **Atrium's middle is a rotunda** of two floors you can walk into (the hall, with the Scattergun, and an open deck above it), with a walkway to the deck from each flank, in place of the dais and drum; a tall wall and more blocks break up each flank. Tests check both floors are reached every way, that neither base sees the other, and that no line runs the length of a flank.
  - **Match setup's right side is the map** (design canvas "Livefire: Match setup options", option B): the floor plan as large as the space allows, each gun labelled with its silhouette and name beside its pad (`screens/plan-view.js` places the labels clear of each other and of the start points; tested), the name, size and players above it, and what everyone starts with below. The row of map tiles is gone: the Map row chooses the map, as every other row does.
- 0.36.0 (issue #31, from the 2026-12-06 audit against Halo and other arena shooters):
  - **Pings while alive:** middle mouse, T or d-pad up marks the spot under your crosshair for your team for 5 s, or the enemy there ("enemy here", in the enemy's colour). A diamond in the world with its distance, held on the screen's edge when it's out of view, with a two-note blip. 1.5 s between pings. See [Rules](#rules).
  - **Bots** go to look at an enemy a teammate pinged.
  - **Markers in the world were never drawn:** `world.project` scaled its viewport twice, so every projected point landed far off screen. Fixed, which also brings back the 3 s marker on your killer. The names over teammates that the same bug had been hiding are removed rather than brought back: the HUD shows no teammate names (owner, 2026-11-17).
  - **Merged onto 0.35.0:** middle click is read in beta's `mousedown` handler (0.32.1); pings sit alongside Team Deathmatch's respawns and the drops of 0.35.0; the names over teammates that the projection fix would have brought back stay off, as HUD.md says.
- 0.35.0 (issue #30, from the 2026-12-06 audit against Halo and other arena shooters):
  - **Weapons and grenades drop where a soldier dies** ([Weapons](#weapons)): the gun in hand with the ammo left in it (hold Reload to take it) and the unused grenades (walk over them), for either team, until the round ends (in Team Deathmatch for 30 s, `TUNING.pickup.dropLife`, so they can't pile up over a whole match). The host keeps them (`Sim.drops`), they ride in `net.state.dr`, and `render/drop-views.js` draws the gun on its side and the grenades beside it.
  - **Your copy reports the ammo in the gun in your hands** (`mg`, `rs` in `net.setInput`): the host never knew a human's ammo, and needs it for the drop.
  - **You carry at most 2 grenades** (`TUNING.grenade.carry`), so dropped grenades replace thrown ones and never stack past the starting two.
  - **Bots take a dropped gun that beats the one in hand** (`gunRank` in `core/weapons.js`), from up to 10 m away.
  - **Merged onto 0.34.4:** Team Deathmatch is one round, so drops there go after 30 s (`TUNING.pickup.dropLife`) instead of piling up all match; Breakout is as before. A copy's ammo report from a life it has left is ignored.
  - Not done here: a dropped gun you already carry gives you nothing (Halo would top up its ammo), and swapping at a drop doesn't leave your old gun behind.
- 0.34.5 (owner, 2026-12-07: "scrolling the mouse wheel should change weapons"):
  - **The mouse wheel swaps guns** while the mouse is captured, either direction, as F does (`WheelSwap` and `takeSwap` in `src/controls.js`). One flick is one swap: a trackpad or a free-spinning wheel sends a burst of events, and with two guns a second swap would undo the first, so a burst counts once until the wheel has been still for `TUNING.look.wheelGap` (0.15 s). The wheel no longer scrolls the page or reaches the kit during a match.
- 0.34.4 (issue #25, part of #17: third person, code only):
  - **Feet planted on ramps and steps** (`render/foot-plant.js`, `#plantFeet` in `render/soldier-rig.js`): the rules stand a body at the highest floor under its footprint and the clips were made on flat ground, so on a 1:2 ramp one foot hung up to 35 cm in the air. After the clip, each foot is moved to the floor under it (the rules' own map, `world.floorAt`) and tilted to its slope by two-bone IK on the leg, with the knee kept the way the clip bent it, and the pelvis drops only as far as the lower leg needs to reach. A foot over a drop-off of more than 0.45 m is left alone. On flat ground nothing is touched.
  - **It is the floor's height under each foot that is eased, not the foot's offset from the body.** Easing the offset made a planted foot trail the ramp by about 12 cm while the body climbed at a run; the floor under a planted foot doesn't move, so easing that keeps it planted and still smooths a step across an edge.
  - **High tier and close soldiers only** (`plantsFeet` in `render/quality.js`): not on Low or the light tier, not beyond the LOD distance (22 m), and not while jumping, sliding or dead. `__world.footIk = 'on' | 'off' | 'auto'` under `?debug` forces it for a check, and `rig.feet` reads the last plant.
- 0.34.3 (issue #23, part of #17: third person, code only):
  - **Aim-pose layers** (`tools/blender/actions.py`, `render/aim-pose.js`, `soldier-rig.js`): the upper body is posed in Blender, from code, aiming as far up, down, left and right as it goes, for a long gun and for a pistol (`AIM`, `AIM_HOLDS`). Each pose is kept as what it adds to the rest pose, and laid over whatever clips are playing by a weight that is a straight line in the aim's pitch or the chest's turn (`aimLayers`, pure and tested), so the turn comes out exactly as before. This replaces the chest twist and lean that were worked out bone by bone in `soldier-rig.js`; the collar bones, neck and upper arms now go with the aim too, which shows while the hands are off the gun (a reload, a throw). The IK still puts the gun and both hands where `#holdGun` wants them, unchanged.
  - **Up and down pitch about the aim's side axis, not the chest's.** A long gun is held bladed and the clips stand side-on, so the chest faces 0.3 to 1.3 rad right of the aim (measured in the game); a pose that pitched about the chest's own axis tipped a soldier aiming up onto one hip. Each hold names how far the chest is turned (`chest` in `AIM_HOLDS`: 0.85 for a long gun, 0.15 for a pistol) and its poses pitch about the aim's axis.
  - **The layers are added by the rig, after the clips, not as Babylon additive animation groups.** Tried first: Babylon blends an additive group from a stale value on any bone that no clip is writing that frame (a jump clip that has played out, a clip held still), and the chest stuck turned. Adding the pose in `#afterAnimations`, where each posed bone is first put back to what the clip gave it, has no such case and costs no extra animatables (the light tier draws the same 170 on the title squad as before).
  - **Movement clips are split by an `AnimationGroupMask`**: each is two groups over the same keys, the legs and hips, and the upper body (`UPPER`). An action plays on the upper body, and the upper half of the movement clip gives way to it by its group weight, where each animatable used to be weighed by hand every frame. A soldier reloading or throwing while running keeps running legs.
- 0.34.2 (issue #22: the support hand holds the fore-grip with a natural elbow):
  - **The left shoulder rolls forward on a long reach** (`shoulderShare` in `render/elbow.js`, `#shoulderForward` in `soldier-rig.js`): with a long gun shouldered, the collarbone (`LeftShoulder`) turns toward the fore-grip by up to 0.3 rad as the reach passes 75% of the arm's length. Before this the Carbine's fore-grip was out of reach standing still (the hand slid 2 cm back along the gun aiming level, 4 cm aiming 45° up and 10 cm aiming 45° down), and the Scattergun's and Longshot's aiming down (2 and 6 cm). Now the hand is on the fore-grip of every gun at -45°, level and +45°, standing and running. Pistols are unchanged (no stock, no shoulder turn).
  - **Checked by measurement:** `rig.ik` now also reports `slid` (how far back from the fore-grip the hand had to go). For every gun in `GRIPS` at aim pitch -45°, 0° and +45°, in the idle and run clips, `leftMiss` is 0.00 cm and `slid` is 0; the left elbow is 6 to 27 cm outside the gun and below the fore-grip, except aiming 45° down, where the hand is the lowest point of the arm and the elbow sits up to 14 cm above the fore-grip, still out to the side.
  - **The elbow's pole** was already explicit (0.22.3, `elbowPole`); the bladed chest (0.24.0) did the rest of #22.
- 0.34.1 (issue #26, part of "first person like a AAA shooter"):
  - **The gun keeps its size at any field of view:** the world is drawn at your Field of view setting (65–110°), widened by a sprint, a slide or a kill's punch; the gun and arms are always drawn as in an 82° view (`FEEL.viewFov`, the view they were tuned in), so a wide setting no longer shrinks and stretches them and a sprint no longer pulls them. At the default setting nothing looks different. Zooming still magnifies the gun with the world. One camera: the node the gun hangs on is stretched across and up by `tan(world / 2) / tan(82° / 2)` (`render/view-fov.js`), which draws what a second camera would, and the muzzle for flashes and tracers is read from the stretched gun.
- 0.34.0 (owner, 2026-12-06: "I want the map to take inspiration from Sanctuary in halo 2 but you can keep circuit as a different map. Each map should be marked by min and max players as well as game type. Each map can have multiple game types or just one"):
  - **Atrium:** a third map, for both game types and 6–8 players ([Atrium](#atrium-56--36-m)); look "Clear noon".
  - **Map marks:** `MAP_INFO` (`core/map-names.js`) gives every map its game types and its minimum and maximum players. Match setup and the online host's Match settings offer a map only for its game types and team sizes only within its players, and show the marks.
  - **Changed from 0.33.0:** "either mode on either map" is gone. Bastion is Breakout only and Circuit is Team Deathmatch only; a saved choice that no longer fits moves to a map that does.
- 0.33.0 (owner, 2026-12-06: "I want to add a team death match mode. Settings should be configurable by the users. Need to make sure spawns can't be spawn camped. Should also create a map that works for this game mode better"):
  - **Team Deathmatch** ([rules](#team-deathmatch)): one round with respawns, a point a kill, first to the kill limit or ahead on time. `core/rules.js` holds a match's rules; `Match` (`core/round.js`) and `Sim` take them.
  - **Match settings** ([table](#match-settings)): mode, map, teams, bots and the mode's rules, in Play vs bots and for the host of an online room (`screens/match-setup.js`). Breakout's rounds to win and round time can now be chosen too.
  - **Spawns that can't be camped:** scored spawn spots (`core/spawns.js`), a 2.5 s spawn shield that drops when you attack, and numbered lives so a stale position report can't put you back where you died.
  - **Circuit:** a new map for the mode, a ring with a hub and sixteen hidden spawn spots in six zones; look "First light" ([STYLE.md](STYLE.md)). It joins Bastion in the map list, which changes the 2026-12-05 "Bastion only" list by one map: Relay and Grid stay hidden.
  - **Pickups return** in Team Deathmatch (30 s, the Longshot 90 s).
  - **Merged onto 0.32.1:** the mode keeps beta's name for the round mode, Breakout; the top-centre score shows kills and "FIRST TO 40"; the setup panel's map tiles show each map's players; the results screen can say Draw.
  - **Not done:** announcer lines for the mode (they cost money to record), and showing the host's settings to guests in the room before the match starts.
- 0.32.1 (owner, 2026-12-06: "The sniper also doesn't shoot when zoomed in"):
  - **Mouse: firing while zoomed.** With the right button held to zoom, a left click was never seen, on any gun: a browser sends no `pointerdown` for a second button, only a `pointermove`. The buttons are now tracked from `mousedown` and `mouseup`, which fire once per button (`mouseButton` in `src/controls.js`). Letting go of one button while the other is held works too. Controller and keyboard (J / K) were not affected.
- 0.32.0 (owner, 2026-12-06, with a photo of the title in a 16:9 window: "Remove the red border, it should also be full width if possible"):
  - **The game fills the window.** It was a fixed 1280 × 800 frame with bars at the sides on a 16:9 screen. The drawing space now grows to the window's shape (the kit's `fill`), the 3D view renders at that shape, and every HUD piece is placed from its edge or the centre (`W` and `H` in `hud/canvas.js` are live). Sideways view in first person is the same on every screen.
  - **Menus:** the accent strip down the left edge is gone.
- 0.31.2 (owner, 2026-12-06: on keyboard and mouse "it is very hard to slide, since you have to take your finger off sprint in order to crouch"):
  - **Slide from a sprint you just let go of:** crouch within 0.35 s of releasing sprint still starts the slide (`TUNING.move.slideGrace`), so rolling a finger from Shift to Ctrl works. It holds for every input and for bots. Later than that, at a walk, crouch is a crouch as before.
- 0.31.1 (owner, 2026-12-06: "The scope cross hair should not always be red… the aim assist… always pulls the cursor to the chest"):
  - **Aim assist no longer drags your aim to the chest** (controller): it worked toward one point on the chest, so a head-high aim was pulled back down. It now works toward the body's upright line, from 0.35 m below the chest to the middle of the head (`AIM.spanBelow`): the pull only brings you sideways onto the body, and moves you up or down only when you're above the head or below the stomach. Friction is unchanged.
  - **Longshot scope:** the inner cross is pale like every reticle and turns red, with the brackets, only over an enemy.
- 0.31.0 (owner, 2026-12-06: "Do the suggestions", the picks on the choices page of design board against game):
  - **Live grenade warning** (new, and it changes play a little): while a live grenade is within its 5 m blast radius of you, an arc round the reticle points at it with its distance. Grenades are easier to dodge; it never shows a soldier.
  - **Your shield breaking:** shards fly up from the arch, and warning triangles sit either side of SHIELD DOWN.
  - **Longshot scope:** a fine inner cross with ticks (always red in this version; fixed in 0.31.1), the gun's name, and the range in metres to what you're aiming at (new information). The score, arch and ammo stay visible.
  - **Kill feed:** outlined plates as on the board, keeping the weapon and headshot marks. **Ammo:** the magazine count is 62 px, the reserve dimmer.
  - **Match setup:** a map panel on the right (floor plan, a tile per map, the pickups on it, what everyone starts with). No Rounds row: first to 5 stands.
  - **Results:** the board's layout (title left, score large top right, tables, medals bottom left, buttons bottom right), with a new Change setup button (Practice only).
  - **Menu backdrop:** the orbiting view of the map is closer and lower. On a machine with a GPU the title still shows the staged shot of the two soldiers.
  - Left as they are, by the same picks: no helmet vignette, no "SHIELD BROKEN" words, the title's four items and no mode screen until there is a second mode, the kit's button prompts, the 0.2 s grenade wind-up.
- 0.30.2 (owner, 2026-12-07: "Look for other discrepancies between the concepts and real menus and hud"):
  - **Shield arch as on the canvas:** twenty pale segments under a hairline (it had twenty-four brighter blue ones on a dark slab), health as three thin segments inside it and always shown, the status word in an outlined chip under the arch.
  - **Ammo plate:** its cut corner is top right and its edge pale cyan, as drawn. **Visor:** the helmet's lower rim along the bottom edge.
  - The rest were settled in 0.31.0.
- 0.30.1 (owner, 2026-12-07: "The HUD at the top with the round and time doesn't look like the concept, need to make it match the sizing, color, etc"):
  - **The brow matches the design canvas:** the dark band is gone; the clock is 36 px with "ROUND 4" in small spaced capitals under it; squares and helmets are smaller; the compass is a pale-cyan hairline arc higher on the brow with fine ticks, cyan diamonds for teammates and a small cyan letter; the visor's corner lines take the canvas's curve.
- 0.30.0 (owner, 2026-12-06, picking from the design canvas: "I like A for the HUD, arena for the menu, but should be dark not white. And concept for the reticles"):
  - **HUD layout A** (HUD.md): the shield is an arch of 24 segments low in the middle with health as three segments under it (it was a bar at the top centre, the 2026-11-20 choice this replaces); the score sits top centre, Red left and Blue right of the clock; a compass on the brow shows your heading, teammates still up and your killer's position; thin visor lines frame the corners. The kill feed and the pick-up prompt moved to make room.
  - **Reticles:** the Concept set: brackets round a diamond for the SMG, an open diamond and four ticks for the Sidearm, tighter brackets with a tick and a chevron for the Carbine, four wide arcs for the Scattergun; pale cyan at rest.
  - **Menus:** the Arena direction, kept dark: square plates with a straight edge bar each, an accent strip down the screen's left edge, a bigger title. Same items and flow; the mode step and map grid from the canvas wait for a second mode or map.
- 0.29.0 (owner, 2026-12-06: "add some polish… grenade animations, better feedback when you pop someone's shields, better reticules, improved aim assist for the sniper… the snipers should spawn immediately, not wait"):
  - **Longshot from the start:** its pad is on when the round begins, like every other pad (it waited 30 s). `TUNING.round.longshotAt` is gone; `TUNING.pickup.delay` (empty) can still hold a pad back for a later mode.
  - **Grenade throw:** the press winds the arm up and the grenade leaves 0.2 s later, at the moment the hand whips forward and from where you're looking then (it used to leave at the press, before the arm had moved). Other players and bots show the wind-up too (`tw` on the wire), so a throw can be read before it's in the air. A pin click on the press, a small kick on the release.
  - **Grenade in flight:** it tumbles as fast as it's moving and lies still once it stops (it used to spin on the floor), a soft halo pulses with its band so it reads across the map, a bounce kicks up sparks and dust, and for the last 0.37 s the band stays lit and the halo swells (`render/grenade-look.js`).
  - **Breaking a shield** (yours on theirs): the effects hold for 0.04 s, the view punches out a little and the controller thumps, and the white X throws a ring of eight blue shards out from the reticle and stays 0.5 s (was 0.35 s). A break that is also the kill gets the kill's beat, not both.
  - **Reticles:** green over a teammate; two red chevrons close in when a melee would lunge; open and faint while you sprint (you can't fire). Shapes are unchanged until the owner picks a set from the canvas.
  - **Longshot aim assist** (controller, scoped only; unscoped still gets none): through the scope the stick slows more over a target (0.3× against 0.45×) across a wider band round it (2.4× the body against 1.7×), the pull is gentler and only when you're nearly on (`AIM.scoped.longshot`), and the stick turns slower at 5× and 10× (zoom^-0.8 against the other guns' zoom^-0.5), so small corrections are possible. Bullet magnetism scoped is 0.2° (was 0.075°).
  - **Designs, not built:** three HUD directions and two menu looks drawn from the concept art, with states for Team Slayer and a bomb mode, on the canvas linked under [Room for more](#room-for-more-modes-weapons-and-maps). Waiting on the owner's pick.
- 0.24.1 (owner, 2026-12-06: "setup a beta channel so i can test these changes before it goes to main"):
  - **Beta channel:** `channels` in `pushplay.json` names the `beta` branch, which publishes to the `pushplay-beta` release. Players add it from Version on the game's page; it is its own library entry with its own saves. Changes go to `beta` first and to `main` once the owner has tried them.
- 0.28.0 (owner, 2026-12-06, on the layout and walkthrough pages: "longer still, and add more cover", "I also dont love the cover on the top walkways", "symettircal on a diagnol", "a sniper on each of the sides top towers and they see each other diagonally", "the shotgun to be in the bottom center", a Carbine "on the same walkway as the sniper on the opposite side", the ground before the middle "a little barren"):
  - **Bastion is 84 × 32 m and turned, not mirrored:** Blue's half is Red's turned half a turn (`turn_half` in `build_plans.py`, which checks it; the plan says `"twin": "half-turn"`). See [Bastion](#bastion-84--32-m).
  - **Pickups moved:** a Longshot on each tower (was one in the tunnel), a Carbine on each tunnel roof (was on the balconies), one Scattergun in the underpass under the Core (was one in each tunnel).
  - **A forward post** 14 m out from each spawn, with two ramps to its roof; low walls replace the head-high blocks on the walkways; two corners of the Core deck are waist-high so the towers see each other.
  - **Bots:** a lane keeps its compass name on both sides (Red's north route is Blue's south route turned), so a bot's lane still runs base to base.
  - **Tests rewritten for the new layout** (`tests/bastion.test.mjs`): "neither the catwalk nor the tunnel roof is open end to end" and "the balconies mostly cannot see each other" are replaced by their opposites the owner asked for (low walls that hide a crouched soldier; towers that see each other); "nothing stands in front of the spawns" now checks 5 m of room, not 8, since the post's ramps start 6 m out. Blue's positions are turned, not mirrored, throughout.
  - **Tools:** `tools/map-walk.mjs` (a first-person walkthrough page of a plan); the layout page doesn't mirror edits on a turned map.
- 0.27.1 (owner, 2026-12-06: "setup a beta channel so i can test these changes before it goes to main"):
  - **Beta channel:** `channels` in `pushplay.json` names the `beta` branch, which publishes to the `pushplay-beta` release. Players add it from Version on the game's page; it is its own library entry with its own saves. Changes go to `beta` first and to `main` once the owner has tried them.
- 0.27.0 (owner, 2026-12-05: Bastion "needs to be bigger, the distance between spawns specifically. It should take a little longer to get into fighting positions"):
  - **Bastion is 68 × 32 m** (was 48 × 32): each base sits 10 m further back (`BACK` in `build_plans.py`). The middle, the lanes, the high ground and the pickups are unchanged; only the run out of each base is longer, about one more second at a sprint. A waist-high block stands either side of that run. Bot routes start from the new bases. Re-baked.
- 0.26.0 (owner, 2026-12-05: chose option A, clean gunmetal, of three gun finishes shown in the game: "A looks the best with the current models"):
  - **Guns repainted** (`tools/blender/gun_paint.py`): satin gunmetal above, black polymer grips, magazine and fore-end below, placed by where each texel is on the gun. The model's coloured details (stripe, screens, shells) and a soft trace of its panel lines are kept; the pale wear along every edge is gone. The paint is two small extra textures per gun (`weapon_<code>_paint.webp`, `_orm.webp`, about 100 KB a gun) that the game uses in place of the model's own; the GLBs are untouched.
  - **Why not in `guns.py`:** the raw Meshy gun models are no longer downloadable (their tasks answer "not found"), so the guns can't be rebuilt from raw. The paint works from the shipped GLBs.
  - **Finish** (`GUN_FINISH`): no tint, and the paint's own roughness and metal maps at full strength. This replaces the matte olive-black finish; its test now checks the paint is used as painted and is up to date with each model.
  - Stripes are unchanged: mint on starting guns, gold on pickups.
- 0.25.1 (owner, 2026-12-05: "start with this next batch"; the visor and chest glow came first):
  - **The visor glows on the new helmet.** Meshy had painted a grey band in the slit, so the glow (drawn only on black glass) never showed. The pipeline now paints the whole slit as black glass (`VISOR_GLASS` in `process.py`), and the glow fills it edge to edge with a hotter band through the middle, as in the key art (`VISOR` in `soldier-looks.js`: `fill` 0.5, the band at 1.636 m). The old test held the fill under 0.12 for the Breacher's wide visor; it now asks for a lit slit.
  - **Chest light** (`CHEST_LIGHT`, drawn by the same material plugin in `visor.js`): a small cool-white disc on the chest plate, the same for both teams.
- 0.25.0 (owner, 2026-12-05: chose option B, battle-worn, of four finishes painted on the model and shown in the game):
  - **Battle-worn paint** (`surface_detail` in `tools/blender/process.py`): limbs and belt in a deeper shade of the team colour so the helmet and chest lead; off-white plates a warm light grey; paint chipped to bare metal on raised edges, in patches (the metal map marks them); fine scratches; dust from the ground up to the knees; grime in creases. It replaces the pale worn-edge lines of 0.23.2.
  - **Paint placed by where it is on the body** (`texel_maps`): the pipeline bakes each texel's position and bone in the rest pose, so shades and dust follow the soldier and not the texture sheet.
  - Not chosen, for later: squad numbers, shoulder bars and shin chevrons (option C), and a glowing chest light.
- 0.24.0 (owner, 2026-12-05: "the holding of the weapon still looks very odd", "can we make the arms show the team color a bit"):
  - **Bladed stance for long guns** (`chestBlade` in `render/locomotion.js`, 0.6 rad): the chest turns right shoulder back, left shoulder forward while a gun with a stock is held. Squared up, the left arm could not reach the fore-grip across the chest, so the hand slid back and both hands bunched at the grip. The head and gun still point at the aim. Pistols stay square.
  - **The aim pose can't wind up** (`soldier-rig.js`): a paused or still clip doesn't rewrite a bone, so the twist and the arm reach were applied again on top of the last frame's. Each posed bone is now put back to what the clip gave it first, and `rotateInParentSpace` keeps quaternions unit length. Before this a still soldier's arm could stretch across the map.
  - **Team-colour band on each forearm** (`forearm_band` in `tools/blender/process.py`, `ARM_BAND`): baked into the soldier's colour map, so the body and your own first-person arms both show it and the Blue texture follows. Wrist and elbow ends stay pale.
  - **First-person arms** (`tools/blender/fp_arms.py`): drawn at 0.8 of the body's thickness, their cut ends closed, and a dark undersuit ball in the elbow, in place of hollow white shells with ragged edges.
- 0.23.3 (owner, 2026-12-05: "download the arms"):
  - **First-person arms rebuilt from the new soldier** (`tools/blender/fp_arms.py`): the forearms and upper arms are cut from the soldier4 model, so your own arms match the body other players see. The hands are still the CC0 glove rig from OpenGameArt; its archive goes in `incoming/fp-arms/`, which git ignores. The join between the pale forearm and the glove looks ragged and wants a cuff.
- 0.23.2 (owner, 2026-12-05: the soldier "is lacking a little texture"):
  - **Surface detail, made in the pipeline** (`surface_detail` in `tools/blender/process.py`): shade baked into the creases between plates (ambient occlusion on the model's own UVs), paint worn pale on raised edges and grime in grooves (both found from the normal map, the wear in patches so it isn't on every edge alike), broad uneven patches and a fine paint grain. The roughness map follows: worn edges are smoother, grooves duller. No new files and no extra cost in the game: it is all in the two textures the soldier already had.
- 0.23.1 (owner, 2026-12-05: the new soldier "looks very toy like and plastic"):
  - **Matte armour:** Meshy's roughness map for the new soldier was glossy all over (median 0.25). `process.py` lifts it to at least 0.6 (median 0.70), so the wet highlights are gone.
  - **Paint muted a little:** the team paint is pulled 14% toward grey and 10% darker, so it sits as paint on armour and not as moulded plastic. Blue is re-tinted from it as before.
- 0.23.0 (a new soldier, the owner's soldier plan, 2026-12-05):
  - **New soldier model:** the key art's design in team colours with off-white accents, made by Meshy from the sheets the owner approved (99 credits: a dense model, a 36,000-triangle remesh, the rig and the same 18 clips as before; `soldier4*` in `tools/meshy-tasks.json`). `tools/meshy.mjs` gained `--dense`, `remesh` and `actions`.
  - **Same movement for now:** the clips are Meshy's library clips again, so soldiers move as before. Rifle clips are a later stage; Mixamo rifle clips are already in `incoming/mixamo/`.
  - **Visor:** the glow is now one band across the new helmet's slit. It doesn't read yet: the model has a pale band painted in the slit.
  - **Not updated yet:** your own forearms in first person are still the old soldier's (rebuilding them needs the CC0 hand rig from OpenGameArt, which isn't in the repo), and the library cover and banner still show the old soldier.
- 0.22.3 (soldiers, first step of the owner's soldier plan, 2026-12-05):
  - **Elbows down and out in the gun hold:** other soldiers' arms were bent onto the gun the way their empty-handed clip had them, which folded both forearms across the chest. Each elbow now bends below the gun and out to its own side (`src/render/elbow.js`), at any aim. Issue #22 stays open: the gun still sits at the middle of the chest with the hands close together.
  - **New concept sheets** for the soldier the owner chose: the key art's design with a team-colour shell and off-white pauldrons, forearms, knee caps and crest (`concept/soldier4-sheet.png`, `concept/soldier4-teams.png`; $0.19). Waiting for the owner's approval before a model is made from them.
- 0.22.2 (Bastion, owner's ask 2026-12-05):
  - **The walls in front of the spawns are gone.** You start with open ground ahead.
  - **Spawn points moved in** to z ±1.2 and ±3.6 (were ±1.5 and ±4.5), inside the Core deck's width, so no spawn sees an enemy spawn.
  - **The head-high blocks between base and mid are longer** (z ±4.25…±7.75, were ±6.25…±7.75; owner's choice). Without the walls 9.6% of base-to-base sightlines were open (5.2% with them) and bots often fought from base instead of taking their lanes; with the longer blocks it is 2.7% and bots spread out again.
- 0.22.1 (Bastion touch-ups, owner's markup in the layout editor 2026-12-05):
  - **No gap behind the catwalk:** the whole north side (catwalk, balcony, alcove, ramps, crate, Carbine pad) moved 1 m north, so the catwalk sits flush against the north wall. From the Red spawn there was an opening on the left of the bridge.
  - **The north bridge** reaches the moved catwalk, and its head-high middle moved with the balconies, so they still see little of each other (17% of lines, as in 0.22.0).
  - **Spawn walls set back** toward the spawns (x ±19…±19.5, were ±17.5…±18), so the lanes past their ends are wide.
- 0.22.0 (Bastion rebuilt, owner's asks 2026-12-05):
  - **A new layout, closer to the concept:** a 3 m upper level that joins up (north catwalk, a balcony off each base with the Carbine in a lit alcove, the Core deck over an underpass, bridges from the deck to the catwalk and to the tunnel roof), a centre tunnel doorway, and an L of waist cover at each tunnel mouth. See [Bastion](#bastion-84--32-m).
  - **More ways up, fewer long lines:** four ways onto each balcony and catwalk, three onto each tunnel roof; staggered head-high blocks on the catwalk and roof; the balconies no longer face each other across open ground; spawns can't see each other (they could before).
  - **The middle is worth holding:** the deck is the hub of the upper level, walled round with head-high walls and posts and a waist-high plinth under the Core, open only where the ramps and bridges arrive.
  - **Brighter and neutral, like the concept:** grey surfaces without the blue cast, a near-white sun and grey fill in the bake, team light turned down a little, and a lighter navy sky and haze. Measured against the concept in the same view: brightness about the same (0.41), colour much closer.
  - **The title screen** is staged on the south bridge, looking at a Blue soldier on the Core deck (as in the concept). The library cover and banner art still show the old layout.
  - **Bots:** routes for all three lanes on Bastion. Bots no longer plan a clamber through a wall onto a low ledge on the other side of it (they stood stuck at the tunnel wall).
- 0.21.1 (owner's asks 2026-12-05):
  - **Bastion only:** Relay and Grid are hidden from Match setup and online play (kept in the repo). Bastion is the default, the setup's Map row is gone while there's one map, and a saved Relay or Grid choice becomes Bastion.
  - **A quicker Sidearm, same kill time:** 12 damage every 0.16 s (was 18 every 0.24 s), so six body shots break a shield and the seventh to the head kills, still ~0.96 s; ten body shots kill, as before. 16-round magazines (was 12). A press made up to 0.12 s before it's ready to fire again is kept and fires the moment it is (`TUNING.weapons.pressBuffer`), so fast tapping isn't lost.
  - **Shield alarm:** once your shield is gone, a quiet two-tone beep about three times a second until the recharge starts (Halo's alarm; this replaces the 0.15.2 "no beep" call). The low-shield crackle still plays at 30% and under.
  - **Thin reticles and hit markers, like the concept HUD:** every gun keeps its own reticle shape, drawn about 60% of the size with 1.8 px lines and a fine dark halo. Hit markers are a thin X of four ticks (shield pale blue-white, health amber, shield break white with no flying arcs, kill a red X with a thin ring, headshot a second ring); a Scattergun blast's marker grows less.
  - **Research:** [docs/research/aaa-guns-characters-animation.md](docs/research/aaa-guns-characters-animation.md), and issues for the guns, the soldier and its animation.
- 0.21.0 (look, owner's ask 2026-12-04: make the game look like `concept/fp-view.png`; owner's calls: go high-key, Bastion first, bring the Core back as decoration, leave the guns for now):
  - **Bastion is high-key:** a pale floor (`#a8b0bb`, was `#4f5966`) and decks, near-white walls, brighter fill in the bake, and its light bounces off its own tints, so shade stays light.
  - **Big clean panels:** a second panel set (2 × 1 m wall plates and 2 m floor tiles with thin, light seams) instead of the 1 m grid; a theme picks it (`"panels": "large"`).
  - **Light strips and lamps:** the plan can list lights, decoration set into the blocks (`lights` in `build_plans.py`): Bastion has red and blue strips under the catwalk's lip, beside the tunnel doorways and round each base's corner, white lamps under the catwalk and the tunnel roof (one over each pad there), and violet along the mid platform. The bake makes them emitters, so they pool coloured light on the floor.
  - **A glossy floor that reflects the arena:** on High and Low the floor and decks reflect a capture of the map taken once from its middle, so the strips and walls show in the gloss; stronger bloom catches the strips.
  - **The Core is back, for looks:** a violet crystal turning and bobbing over a pedestal on the mid platform, with a faint beam (High and Low).
  - **Gold pickups:** a gun waiting on its pad is polished gold all over and bobs over a lit gold disc in a soft column of gold light.
  - **Not done yet:** the other maps (after the Bastion review); the white blaster guns of the concept (new Meshy models); first-person arms in white armour (the armour is all team colour by design).
- 0.20.2 (owner's call 2026-12-03: the cover and banner should show action, the standing soldiers looked awkward): new library cover and banner, a firefight on Bastion's mid platform staged in the game itself (a Red slide against a Blue leap, both squads closing in, muzzle flashes and no tracers). The banner is now the full 3840 × 900. `tools/art/` renders them.
- 0.20.1 (HUD, owner's call 2026-12-02: the ammo section takes up too much space): the ammo plate is a compact two-row block, about a third of its old area (270 × 112 px, was 360 × 194). The gun's name moved off it and shows for a moment after a switch.
- 0.20.0 (HUD, owner's ask 2026-12-02: a pass on the HUD, using the kit's game-ui skill):
  - **Vitals you can read:** the shield bar is 18 px tall (was 12) and the health bar 10 px and wider (was 5), marked in thirds, and both sit inside the safe area instead of against the top edge.
  - **Scoreboard:** the round label and "First to 5 rounds" were 18 px, under the HUD's own 24 px minimum; they, the clock, the helmets and the score squares are bigger, and the board widens when the round and clock wouldn't fit (2 v 2, large text).
  - **Largest text size:** the reserve count no longer runs into the magazine ticks, and the Tab scoreboard follows the text size.
  - **Tab scoreboard:** a near-opaque glass panel in the menus' style; the kill feed and the fight no longer show through the names.
  - **Spectating bar** moved above the scoreboard, which it cut across; "NO AMMO" when a gun has nothing left.
  - HUD.md said an empty gun shows a reload prompt; it reloads by itself, and the doc now says so.
  - After a critic's review (5/10): health has its own dark backing, is taller, and says HEALTH LOW; status words are white on a dark chip; HUD text is 26 px or more; big magazines are a level gauge, not 48 ticks; grenades are white grenade shapes; your kill-feed line is white on dark, not red on red; damage arcs sit further out, are outlined, and differ by shape; the Tab scoreboard and the pause screen hide what they cover; "First to 5 rounds" shows before a round only; the death line is heading-size and clear of the scoreboard.
- 0.19.0 (soldiers, owner's ask 2026-12-02: a design pass on the character models, using the kit's model-asset skill):
  - **The visor glows, as designed:** a brow line and two side lines on the black visor glass, amber on Red and cyan on Blue. It shows which way a soldier faces and is a second team read up close.
  - **Painted metal:** the armour is rougher and takes less studio light; the wet highlight on the helmet is gone. Below the neck the change is slight.
  - A critic who saw only captures scored the soldier 5/10 (4 before): what is left is the model's silhouette, its single flat team colour and the stance ([STYLE.md](STYLE.md#review)).
  - The model and its textures are untouched: the look is `src/render/soldier-looks.js` ([STYLE.md](STYLE.md#soldier-style)).
- 0.18.0 (look, owner's ask 2026-12-02: do the updates from the critic pass; both passes had scored 5/10 from a reviewer who saw only captures):
  - **Maps stay readable in the shade:** Grid was too dark to fight in and Relay's north gallery was a black lane. Grid's arena is now lit like the others (it is night by its sky), and every bake has fill light from below.
  - **Walkable tops have their own value:** platform, catwalk and tower tops and ramp slopes are a mid "deck" tone, no longer cover-white. Outer walls are light all the way round.
  - **Quieter team light and sky:** the trims' spill is shorter, so the wall behind the Blue base is no longer blue and cover is no longer salmon; Relay's and Bastion's horizons are less saturated than any team colour.
  - **Landmarks where you look:** Relay has pylons behind each base, on the line you fight along; Grid's monoliths and cubes are visible.
  - **Guns:** the stripe is one clean band (flecks of wear no longer turn gold), its glow is faint so gold stays gold under bloom, the lift is smaller (it had turned the painted wear into white outlines), and the starting guns' stripe is mint instead of the Red team's orange-red.
  - Floors no longer show pale smears of the studio light at your feet.
  - Not done: the guns' first-person size and placement, and their painted wear (both in [STYLE.md](STYLE.md#weapon-style)).
- 0.17.0 (weapons, owner's ask 2026-12-02: the same pass for the look of the weapons, using the kit's model-asset skill):
  - **One finish for all five guns:** they read as scratched black chrome; they are now lifted toward the concept sheets' matte olive-black composite, rougher and with calmer highlights.
  - **Pickups wear gold again:** the design has always said a pickup has a gold band, but the current models all carried the same orange stripe. The stripe is now recoloured per gun and glows: orange-red on the SMG and Sidearm, gold on the Carbine, Scattergun and Longshot (brightest on the Longshot).
  - **A faint rim** keeps a dark gun readable on a dark map (not in the light tier).
  - The models are untouched: the look is `src/render/gun-looks.js`, and `tools/gun_masks.py` finds each gun's stripe ([STYLE.md](STYLE.md#weapon-style)).
- 0.16.0 (environments, owner's ask 2026-12-02: update the styles of the environments, using the kit's environments, lighting-pass and Babylon.js scenes skills):
  - **Each map has its own look** ([STYLE.md](STYLE.md)): Relay is Late sun (warm low light, an amber horizon), Bastion is Blue hour (cold and even), Grid is Night shift (overhead light and its own trims), the Range is Calibration (neutral; Blue hour since 0.64.0). Sky, haze, surface tints, grade and the baked light all come from one file, `concept/maps/themes.json`.
  - **A sky and a skyline:** the flat void is now a sky with a horizon band, and each map has far structures above its walls (relay masts, a keep, corner monoliths, range arches). North never looks like south on Relay and Bastion, so the sky tells you which way you face.
  - **The kit's frame:** blocks have the dark skirt, end posts and cap of the kit sheet (`concept/map-kit.png`), cut flush into the block so collisions are unchanged.
  - **Fair light:** the sun used to lean toward the Red base on every map (x −0.45), so the two halves were shaded differently. A match map's sun now has no lean toward either base, and a test holds it there.
  - **A little life:** slow motes in the air (not in the light tier).
  - **Fix:** a map that finished loading after another had been chosen was left in the scene under the new one (seen in menus when switching maps quickly); it is now dropped, and a replaced map's materials and lightmap are freed.
- 0.15.3 (graphics, owner's report 2026-11-23: laggy on a tablet): High that stays under 45 frames a second for three seconds eases itself to Low for the session (no bloom, grain or chromatic aberration); choosing High again in Settings gives it another go.
- 0.15.2 (sound, owner's call 2026-11-21: the low-shield alarm, melee and other sounds were too arcade and electronic):
  - Every fight sound is now a recording, not a synth tone: the low-shield alarm crackles with real arcing instead of a UI beep; melee is a real air gust with an armour rattle, and its blow an axe-into-flesh hit with iron on armour (the old "clang" layer had been cut from the silence before its strike); shield hits arc, health hits thud, the kill marker rings metal, and zoom, the shield coming back and the round stinger lost their sine, square and sawtooth tones (SOUND.md).
- 0.15.1 (issue #1):
  - **Dead soldiers no longer left looking alive:** the safety net only looked at the hips, so a body that came to rest crouched or propped upright against cover (hips low, head high) was left looking alive. It now also lays down a body whose head is more than 0.95 m above its feet (`stillUp` in `src/render/ragdoll-plan.js`). And the dead no longer keep their aim (`posed` in `src/render/actions.js`): the chest twist and lean were turning a ragdoll's spine a little more every frame, and under the death clip the head kept looking along the aim with both hands on the gun.
- 0.15.0 (pass 9, balance; owner's call 2026-11-20, approved in the pass 9 plan):
  - **SMG** strips shields: 1.5× damage to shields, so a full shield breaks in 10 hits (0.6 s) and it kills in about 1.2 s (was 1.45 s, slower than the starting Sidearm at any range). Strip with it, then finish with a melee or a Sidearm headshot.
  - **Longshot** body shot 80 (was 100, which left 15 health that never comes back). Two body shots or any headshot still kill.
  - **The twist covers jumps and slides:** a jump or slide out of a sprint holds the recharge until you land and walk. Chain-jumping at sprint speed used to let the shield recharge.
  - **Time up:** damage dealt this round breaks a tie on players alive and on shield and health, before a draw.
  - **Bots:** a 110° field of view (flanks and back-melees work), hearing gunfire within 40 m, going for the head once a shield is down, closing in with the Scattergun (they used to back out of its range), and breaking off to recharge when badly hurt (see Rules).
  - **While you're down:** the banner names who got you during the death cam ("KILLED BY …") instead of "YOUR TEAM IS DOWN" while teammates are still up.
  - **Code:** the game is now organised as classes in folders (`src/core`, `match`, `render`, `hud`, `sound`, `screens`); every gameplay number is in `src/core/tuning.js`. The map is [ARCHITECTURE.md](ARCHITECTURE.md).
- 0.14.4 (pass 9, cleanup):
  - **Bots:** no longer try to throw after both frags are gone (they snapped their aim up every few seconds and threw nothing); stop shooting at an enemy who died since their last look, and aim at where an enemy is now rather than where they were up to 1/8 s ago; a stuck bot on the mid lane can switch lanes too, and joins its new lane's route at the nearest waypoint.
  - **Online trades:** a shot or throw you sent just before the host saw you die still lands, within 0.25 s (`TUNING.net.tradeWindow`).
  - **Frags** are measured to the nearest point of a soldier's body, not to one point 1 m above their feet: a frag at your feet kills from full, as the rule above says (it used to kill only within about 0.55 m), and crouching no longer dodges it.
  - **Spawns:** a map with fewer spawn points than players steps each extra soldier aside instead of stacking them (every current map has four a team).
  - **Recharge on your HUD:** your copy now pauses the recharge countdown while you sprint, as the host does (`regenPhase` in `src/core/vitals.js`), so the recharge sound and the visor no longer start before your shield does.
  - **Rematch** replays the same match settings through the same path as the first start.
  - **Docs:** the Core, weapon drops and pings while alive are marked as not built; where each pickup sits on Relay; leavers.
- 0.12.0 (pass 8, closer to Halo; in progress):
  - **View:** 82° across (was 95°; Halo Infinite's default is 78°), now `TUNING.look.fov`, with a Field of view setting (65–110°) on the Controls page. The first-person rig is drawn at 0.62 (was 0.6), so with the narrower view the guns are about a third bigger on screen.
  - **Stick:** the look dead zone is 7% (was 14%), with a Stick dead zone setting (0–25%). The move stick's dead zone is the kit's.
  - **Bullet magnetism** (`magnetize` in `weapons.js`, `TUNING.magnet`): a shot that just misses an enemy is bent onto them if the miss is within the gun's angle and its aim-assist range and nothing is in the way. SMG 0.5°, Sidearm and Carbine 0.3°, Longshot 0.15° scoped only (none unscoped; 0.2° since 0.29.0), Scattergun none; halved zoomed (owner's call: the first values, 2.4x these, felt too strong). For everyone (mouse and bots too), as in Halo.
  - **Movement:** walk 7.0, sprint 9.1, gravity 16, jump 6.7 m/s, air control 18 (owner's call: Halo-like). Grenades and ragdolls keep 22 m/s² (`TUNING.move.objectGravity`).
  - **Visor glow removed** (owner's call).
  - **Play online** restyled to match the other menus (`src/screens/lobby-screen.js`, see HUD.md).
  - **Issue #3, spawning outside the map:** the game and the 3D world each tracked "the current map", and the title screen (staged in Bastion) and Match setup's preview switched the world's on their own; starting a match then skipped loading, so the rules ran on one map while another was drawn. The game now always tells the world which map to show.
  - **Issue #5, shield break:** no ring and no glowing ball flying out of the body; the body flashes, then crackles, with shards, arcs and a burst of light.
  - **Issue #6, Relay's spawn:** the three walls just outside each spawn room are gone and its exits are wider (5 m). A tall wall in front of each Core ramp, in the middle of the map, now stops the spawns seeing each other (the sightline tests still pass).
  - **Issue #4, bots standing still:** a bot that reached the end of its lane (or its push point) with nobody found stood there until the clock ran out. It now goes after the nearest enemy still up. A test runs seeded matches on all three maps and fails if any living bot stands still for 6 s.
  - **Issue #1, dead soldiers left standing:** not reproduced with ragdolls working (32 deaths checked in bot matches, while spectating, and at up to 49 m). But when the physics engine hasn't loaded (a slow start on the Deck, or Havok failing), deaths play the death clip, and that clip took the soldier's walking pace, which is 0 for someone crouched and still: they froze standing. The death clip now always plays at full speed, and a missing ragdoll is logged.
  - **Team rim light** (`src/render/rim.js`): a faint red or blue glow along each soldier's edges so they read against the white arena; off in the light tier.
  - **Recorded hit markers and low-shield alarm**, and a 300 ms muffle when your own shield breaks (SOUND.md).
  - **Melee with a lunge** (RB / V; owner's call), as specified above: first-person swing (`fpanim.js meleePose`), the overarm swing on other soldiers, a whoosh and a punch with a clang of armour (`tools/cut_sfx.sh`), a fist in the kill feed, the Beat Down medal.
  - **Scattergun sound** (owner's call, 2026-11-20: it sounded like a punch): a boom and a room on its recording, a .50 layered under it, a deeper, longer thump and tail, no pump after it (it rang electronic), and no footsteps from the range's dummies, which sounded like gunfire (SOUND.md).
  - **Scattergun range cut** (owner's call, 2026-11-20): full damage to 4 m (was 6), 15% by 9 m (was 35% at 14), no damage past 20 m (was 30), spread 0.07 (was 0.06). It one-shots only within about 5 m.
  - **Issue #1 found and fixed:** the backpedal clips weren't stopped when a soldier died. One left running took the body back over the moment its ragdoll went to sleep (3.5 s), so a soldier killed while backing up stood up again. Every clip now stops on death, and the safety net looks twice a second instead of once (a body that comes to rest propped upright against cover is laid down too).
  - **HUD: shield to the top, Halo 5 Breakout scoreboard** (owner's call, 2026-11-20, option A on the HUD design canvas): one continuous shield bar at the top centre with a slimmer health bar under it once you're hurt; the score moves to a bottom-left scoreboard with a helmet per player (✕ when dead) and each team's rounds won in a solid square (HUD.md).
  - **Fix:** leaving a match while bodies were still falling could stop the 3D view (a ragdoll kept stepping on disposed bones); ragdolls now stop before their soldier is removed.
  - **Melee swing redone** (owner's call, 2026-11-20): keyframes in `FEEL.melee` (tuning.js, tunable live under `?debug` via `__vm.tables.FEEL.melee`): a short wind-up back and right, then the gun driven forward and across, canted, butt first, held a beat and back. Other soldiers play the same keyframes: their chest winds up, turns and leans into the blow while the gun is thrust forward in their hands (`models.js`).
  - **Scattergun** (owner's call, 2026-11-20): 15 per pellet (was 12), every 0.7 s (was 0.9), full damage to 6 m (cut to 4 m later the same day, above). A blast's pellets show one hit marker that grows with each pellet that lands, with one sound and a heavy thump.
  - **Grenades** (owner's call, 2026-11-20): the falloff above; and more to the blast: a swelling fireball shell, two smaller secondary pops, embers still falling and a taller smoke column that lingers.
  - **The Core is no longer drawn** (owner's call, 2026-11-20): it did nothing yet. The plans keep its point for a Core mode.
  - **Dead soldiers left standing (issue #1):** a safety net. A second after a death, a body still at standing height drops its ragdoll and plays the death clip, and logs "Dead soldier still standing" with why.
  - **Longshot unscoped** (owner's call, 2026-11-20): no spread, so it hits exactly where the reticle is, and no aim assist or bullet magnetism until you scope in.
  - **Announcer** (owner's call, 2026-11-20): "Round won" and "Round lost" both play; "Enemy team eliminated" is gone. The lines are trimmed of the silence before and after them and the pauses between words (`tools/announcer.sh`), so they land on time.
  - **Thrust removed** (owner's call, 2026-11-20): no thrust for anyone, so no dash that reads as a teleport (issue #2). R3 / E are free. Bots also walk the last metre or two to a goal their path stops short of (one stood just out of reach of a pickup).
  - **Issue #2, bots teleporting:** almost every jump in a bot's position was its thrust (4 m in 0.2 s, 20 m/s, with nothing drawn). Thrust was then removed altogether (above).
  - **Cover and banner art** remade from the game itself with the new soldiers (owner's call: a free render, no generated art): the title shot staged in Bastion, the LIVEFIRE title over it on the cover. How to redo it: `tools/art/compose.html`.
  - **Carbine:** a four-burst kill, stronger than the Sidearm (owner's call): 8 per bullet (was 6), 0.30 s between bursts (was 0.38). Its recoil is about half per round (owner's call: too much), since it fires three a burst.
  - **Shield feedback, closer to Halo:** a hit on an enemy's shield flares their body brighter the weaker the shield is (faint on a full shield, blazing near empty). A shield under 30% keeps flickering on the body until it recharges, so you can see who is nearly open. A break is a white-blue flash with a burst of light, shards and arcs flung out, the shell bursting outward and fading, then 0.6 s of arcs crackling over the body with sparks.
- 0.11.0 (pass 7):
  - **Death cam:** when you go down the camera pulls back and watches your own body ragdoll for 3.5 s (`TUNING.deathCam.time`), like Halo, then moves to a teammate's eyes. It swings to a clear side if something blocks the view. Your own soldier is drawn once you're down.
  - **Bodies first seen dead** (your own; a teammate you were watching) are placed where they fell before they ragdoll. They used to ragdoll at the map's origin in the model's rest pose.
  - **Glow no longer shows through walls:** surfaces that don't glow are drawn black in the glow pass, where they used to be left out of it and so couldn't hide the rings and trims behind them.
  - **Round over:** your body is brought to rest, so the gun stops bobbing as if you were still running.
  - **Shooting Range** (owner's call: replaces Practice setup in the main menu; the setup is now inside Play vs bots). Its own map, `range` (56 × 24 m, mirrored north to south): a firing line with every pickup behind it, and 13 dummies at about 5, 8, 20, 34 and 44 m, one pair behind waist cover, one pair walking in and out from behind a block, three raised on a platform. The sim's `range` mode has no rounds or bots: dummies never shoot, a dropped one stands up again after 2.5 s (`TUNING.range.respawn`), every pickup stays on, your grenades refill and your reserve ammo never runs out. Also the quickest place to check a gun, an animation or a model.
  - **Announcer:** about three semitones deeper (`tools/announcer.sh`), and no "Engage" call when a round goes live (owner's calls).
- 0.10.0 (the dense Breacher):
  - **New soldier model** (owner approved 94 Meshy credits, 2026-11-19): the same Breacher design, generated again without the 15,000-triangle cap (1.3 million triangles), remeshed by Meshy to 36,800 with the dense model's detail in a normal map, re-rigged and re-animated with the same 17 library clips. Colour and normal maps ship at 2048 px. The first-person arms, the Blue texture (now 2048 px), the action clips and the stride measurements are rebuilt from it.
  - **Visor emblem:** added in 0.10.0, removed in 0.12.0 (owner's call): the visor is plain black.
- 0.9.2 (pass 6):
  - **Sharper textures up close:** the guns ship 1024 px textures (they were 512), and the first-person arms use the soldier's colour sheet at Meshy's full 2048 px (they used a 512 px copy). The soldier itself is unchanged: Meshy's original is the same 15,500-triangle mesh, so there is no finer version to bake detail from, and its stored normals were already smooth.
- 0.9.1 (pass 5):
  - **Scoreboard:** the rounds-won diamonds stay inside the top plate.
  - **HUD weapon icons** re-rendered from the current gun models.
  - **Gun sounds:** the sci-fi layer is gone entirely (owner's call).
  - **Third-person hold:** long guns are shouldered: the stock's end (`GRIPS[gun].butt`) sits in the right shoulder and the gun swings up and down from there, so it no longer pivots into the helmet or chest. The chest leans with the aim, the left hand slides back along the gun until the arm can reach it, and a pistol is pushed out from between the shoulders.
- 0.9.0 (pass 4):
  - **Relay:** a new, larger Breakout-style map, now the default. See [Relay](#relay-64--40-m).
  - **Bots spread out:** each team's bots take different lanes instead of all running to the middle.
  - **Gun sounds:** every gun fires a real recording (MP5, Desert Eagle, AK5, Saiga-12, Lynx .50), with the old sci-fi shot kept only as a faint tail (owner's call).
  - **Gun hold:** posed glove hands with fingers, seated on each gun by numbers in `GRIPS` (`handR`, `handL`). First person: the arms are jointed and bend back from the hand to the shoulder. Third person: the same gloves replace the soldier's flat hands within 22 m, rifles sit higher on the chest, and the pistol is held out in both hands at shoulder height. The gun is pulled in until both arms can reach it, so no hand hangs short of it, and the head turns, level, to look where the gun points. Guns on soldiers are drawn at 85% of their first-person size (owner's call: they looked oversized).
  - **Sidearm without its optic** (owner's call): the model's scope is pressed flat (`FLATTEN` in `tools/blender/guns.py`). Zooming still gives 2×, now looking down the slide over the rear sight with no HUD scope.
- 0.8.0 (feel pass 3):
  - **Fixes:** soldiers held their guns backwards; the pistol's zoom is the Halo scope again (its optic is solid, so you couldn't look through it).
  - **Arms:** the first-person arms include the upper arm and point back to the shoulders, so they always run in from the edge of the view; the long guns' fore-grips sit nearer, so the left hand never floats.
  - **Grenades:** a proper frag grenade (dark body, cap and lever, a glowing band that blinks faster as the fuse runs down) that tumbles in flight; an overhand first-person throw (draw back by the ear, whip forward, follow through, 0.6 s; the grenade still leaves on the press); a bigger blast (white flash, embers, a dust ring along the floor, a smoke column that rises and lingers, a brighter, longer light).
  - **Punchier guns:** every shot is layered (crack, a real recorded body, the sci-fi shot, a sub thump, your gun's action, a room tail) and goes through saturation and a compressor.
  - **Pistol in both hands:** the left hand wraps under the right on the grip, in first and third person.
- 0.7.0 (guns and hands):
  - **Soldiers hold their guns in both hands:** the grip sits in the right palm, an aim pose (two-bone IK on the arms) brings the gun in front of the chest pointing where they aim, and the left hand goes to the fore-grip; it lets go during reloads, throws and draws.
  - **Aim down sights:** the Sidearm comes up to your eye and you look through its red-dot; the Carbine and Longshot rise into their scopes.
  - **First-person arms match the body:** the soldier's own armoured forearms, with posed glove hands.
  - **New guns:** grounded sci-fi, Halo-style (angular armoured shrouds, olive-black composite, the orange-red stripe, glowing ammo counters), made with Meshy from new concept sheets (`concept/weapons2/scifi`).
- 0.6.0 (feel pass 2):
  - **HUD:** the damage numbers by the reticle are gone (owner's call); the hit markers stay.
  - **Soldiers run instead of gliding:** each movement clip plays at ground speed ÷ its measured stride speed (`tools/blender/stride.py` → `assets/models/strides.json`), so a planted foot stays put; strafing turns the legs toward the way they move while the chest twists back to aim; backpedalling plays a real backward run (two diagonal Meshy clips, picked by the side you're moving to); the body turns at up to 9 rad/s instead of snapping (`src/render/locomotion.js`; since replaced by planted feet that step round, 2026-12-08).
  - **Hands:** new first-person arms with real fingers (a CC0 rig): the right hand wraps the grip with the index on the trigger, the left cups the fore-grip; a black glove and a sleeve in your team colour.
  - **Recoil:** a bigger kick and push per gun, plus a random roll and sideways shove; the gun springs back with a small overshoot, so each shot has weight.
  - **Hits on soldiers:** a shield hit lights the shield up around the soldier's own outline in pale blue, Halo-style; a break flashes the whole body white with a bright edge (and the shards); a health hit tints them warm and makes them flinch (their own hit reaction, upper body only).
  - **Zoom:** Halo-style for the 2× guns too: a clear circle with the rest of the screen dimmed, like looking down the optic.
- 0.5.0 (the feel pass):
  - **HUD:** the same cover-art look in the match: white marks instead of cyan, the orange accent, glass plates under the top band, vitals and ammo, angled segments, kill-feed and prompt chips. The Direction C layout is unchanged.
  - **Menus:** redesigned to match the cover art (owner's call): the title shot is staged inside Bastion like the cover, the menus are a left-hand column of angled white and glass bars with an orange accent, and the round splashes and results use the same style. Settings are split into Settings and Controls pages. See [HUD.md](HUD.md#menus-title-practice-setup-settings-controls-pause-results).
  - **Other players' actions:** you see them reload, throw, raise their gun while firing and draw a new one, on the upper body over whatever their legs are doing (Meshy clips on the soldier's own rig; `src/render/actions.js`).
  - **Sound:** gunshots for all five weapons, armoured footsteps, landing, thrust, the shield recharge, grenade bounces, weapon swap, dry fire, pickups, the countdown (a heavy low hit, no longer a beep), the kill marker and menu clicks are now recorded samples (Sonniss GDC 2024, `tools/cut_sfx.sh`).
  - **HUD:** Direction C, "low profile": players alive as two big numbers at the top, shield and health bottom left, a heavier reticle set with dark outlines. Teammates' names and health are no longer shown, only how many are left (owner's call). See [HUD.md](HUD.md).
  - **Getting shot:** Halo-style visor feedback: a crackle on the side a shield hit came from, an amber edge and a beeping alarm under 30% that keeps going until the recharge starts, a flash and cracks when the shield breaks, red edges and a heartbeat on health hits, a pulse when it's full.
  - **First person:** each forearm turns to point at its elbow every frame, so the hands stay on the gun and the arms come from below the view. The reload plays in beats (tilt, mag out, mag in, chamber) with a sound on each. The grenade throw shows the grenade in your hand, a cock-back, release and follow-through. Zooming drops and hides the gun, as in Halo, so the optic never blocks the view. Your muzzle flash rides the gun and is scaled to it.
  - **Grenades:** a bigger blast: a bright fireball, a shockwave ring out to the 5 m damage radius, more debris, a stronger light and a larger scorch; shake, rumble and ringing ears scale with how close you are. Damage and radius are unchanged.
  - **Rounds:** a 3 s pre-round countdown (was 5 s).
  - **Sound:** announcer lines queue instead of overlapping. Reload beats, the shield break and zap, and the explosion are layered with clips from the Sonniss GDC 2024 bundle.
- 0.4.0 (with 0.3.1's lighting, not released separately):
  - **Lighting:** the maps are rebuilt in Blender with bevelled, panelled blocks and baked light (overhead chamber light, a sun, coloured bounce from the team trims). Floors are glossy.
  - **Rendering:** a studio environment map lights the soldier and guns. Tone mapping, bloom, FXAA and vignette, plus soft contact shadows under soldiers.
  - **Settings:** Graphics High / Low.
  - **New soldier:** the Breacher, in full team-colour armour (Meshy model from new concept sheets), replacing the white-armoured soldier.
  - **Effects:** flipbook muzzle flashes, fireball and smoke, spark streaks, and bullet holes / scorch marks on the surface hit (`tools/make_vfx.py`).
  - **Feel:** controller rumble (Settings toggle), a hit-stop and FOV punch on kills, a punch on thrust.
  - **HUD:** weapon silhouettes in the ammo panel and kill feed, a sliding weapon switch, a HUD jolt when hit.
  - **Menus:** a 3D title with a Red and a Blue soldier, and a results screen with team tables and medals.
- 0.3.0:
  - **First person:** forearms and gloves baked from the soldier model (`tools/blender/fp_arms.py`) hold each gun at its grip points, with spring-driven recoil, bob, sway, sprint, slide, landing, swap, reload, grenade and zoom.
  - **Hit feedback:** sparks and body flashes for shield and health hits, a shield-pop burst (shards, ring, glass sound), wall dust, casings and a muzzle light; distinct confirm sounds.
  - **HUD:** a reticle per weapon that blooms with spread, bolder hit markers, damage numbers, and a proper Longshot scope.
  - **Aim:** controller aim assist, look curve and turn acceleration; look-speed and aim-assist settings.
  - **Sidearm:** faster and punchier (18 damage, 0.24 s, 12 rounds; ~0.96 s to kill).
  - **Ragdolls:** Havok physics takes over the body on death.
- 0.2.0:
  - **Babylon.js match:** first-person movement (sprint, slide, clamber, thrust), shields and health, all five weapons and frags, rounds to 5, and the visor HUD.
  - **Practice vs bots** on Bastion and Grid, plus online play with bots filling empty slots.
  - **Sound:** 3D placeholder sounds and the announcer.
  - **Tests:** pure gameplay modules with `npm test`.
  - **Models:** the rigged, animated Meshy soldier and the five Meshy guns, in third person, in your hands and on the pads.
- 0.1.0: Engine scaffold: the kit's menus over a Babylon.js render of Bastion, plus the design docs and concept art.
