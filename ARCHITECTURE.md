# Livefire: how the code fits together

A map of `src/` for anyone changing the game. Rules and numbers are in [DESIGN.md](DESIGN.md); agent rules are in [CLAUDE.md](CLAUDE.md).

## Folders

| Folder | What's in it | Notes |
|---|---|---|
| `src/core/` | The rules: `Sim`, `Soldier`, `Body`, `Vitals`, `Arsenal`/`Weapon`, `Grenade`, `Match` and the rules it plays to (`rules.js`), where soldiers respawn (`spawns.js`), `BotBrain`, melee, pings, aim assist, maps, medals, the announcer's queue, and every gameplay number (`tuning.js`) | Pure: no Babylon, no DOM. Tested by `npm test` |
| `src/match/` | This copy's side of a match: `MatchSession`, `LocalPlayer`, `MatchEvents`, `OtherSoldiers`, `CameraDirector`, `Feedback` (with its `HitPredictor`, `hit-predict.js`: your hits shown as you fire, and `Milestones`, `milestones.js`: Team Deathmatch's calls by the score), and the HUD's data (`match-hud.js`) | Shares one `game` object (see game.js) |
| `src/render/` | The 3D world: `World` over `MapView` (with the pads and the decorative `CoreCrystal`), `SoldierRoster`/`SoldierView`, `FirstPersonGun`/`Viewmodel`, `TracerPool`, `GrenadeViews`, `RocketViews` (rockets in flight, with their roar), `DropViews` (what the dead dropped), `ShieldShell` (the shell over a soldier hit on the shield), `Effects`, `Look`, `Backdrop` (sky, far skyline, motes), `Physics`/`Ragdoll`, and the models (`ModelLibrary`, `SoldierRig`) | Babylon.js, deep imports only. A few pure helpers here are tested too (locomotion, idle, pivot, actions, aim-pose, fpanim, fp-clips, finger-poses, foot-plant, view-fov, spring, ragdoll-plan, grenade-look, quality, skyline, gun-looks, soldier-looks) |
| `src/hud/` | The 2D HUD, one file per piece (vitals, reticles, scope, ammo, scoreboard, compass, frame, feed, notice (your medal popups), milestone (Team Deathmatch's line by the score), markers, nade-warn, visor, splash, roster), drawn by `hud.js`; `canvas.js` and `ui.js` are the shared look | Plain canvas drawing |
| `src/sound/` | `Sound` over a `Mixer` (Web Audio building blocks); `events.js` says what each event sounds like (and `LOOPS`, the sounds that follow something); `VoiceBudget` (`voices.js`, at most 32 at once); `AudioKeepAlive` (`keep-alive.js`, keeps the sound on through a late pause or a stopped context); `guardOutput` (`master.js`, the sub cut and limiter between the kit's master bus and the speakers) | `events.js`, `voices.js`, `keep-alive.js` and `master.js` are tested in node |
| `src/screens/` | Menus, the menu screens, How to play (the controls card, `how-to.js`), `MatchSetup` (the rows that set a match up, used by Play vs bots and the online room's host), match setup's map panel (`setup-panel.js`, with `plan-view.js` fitting the plan and placing the gun labels), the results screen, the Play online screen, the device gate (`device-gate.js`) | `match-setup.js`, `plan-view.js`, `how-to.js` and `device-gate.js` are tested in node |
| `src/*.js` | `game.js` (setup, screen flow, frame loop), `controls.js`, and the kit's runtime files (`input`, `menu`, `fit`, `audio`, `save`, `settings`, `prompts`, `touch`, `net`, `lobby`) | Never edit the kit's files |

## One frame

Every copy moves its own soldier and reports to the host; the host runs the match and publishes what everyone draws. Practice and the Shooting Range run the same `Sim` on a `LocalSession`, which has `net`'s shape.

**On the game server** (`apps/game-server` in the launcher's repo; from 0.62.0) the server is the host: it runs `src/server-rules.js`, which drives the same `Sim`, and every player's copy is a guest. The room's leader (`net.isLeader`) still picks the setup and rematches, by sending the `setup` and `rematch` events. So use `net.isLeader` for anything about who decides and `net.isHost` only for who runs the match: on the relay they are the same player.

```mermaid
flowchart LR
  subgraph copy[Every copy]
    Input[input.js + Controls] --> LP[LocalPlayer.update]
    LP -- "setInput (position, aim)" --> Net
    LP -- "event: shot, melee, nade, take" --> Net
    View[net.view] --> LP
    View --> Others[OtherSoldiers]
    View --> Cam[CameraDirector] --> World[World.render]
    View --> HUD[drawMatchHud → hud/]
    Ev[MatchEvents] --> FB[Feedback] --> HUD
    Ev --> World
    Ev --> Sound
  end
  subgraph host[The host]
    Sim[Sim.update] -- "state (wire.js)" --> NetOut[net.state]
    Sim -- "events: hit, kill, boom…" --> NetOut
  end
  Net[net / LocalSession] --> Sim
  NetOut --> View
  NetOut --> Ev
```

Inside `Sim.update(dt)`: read the humans' reports → tick the `Match` (rounds) → step the bots (`BotBrain.think` → `Body.step` → `Arsenal.tick`) → recharge shields → step grenades → hand dropped grenades to whoever walks over them → publish `net.state`. A kill leaves the dead soldier's gun and grenades in `Sim.drops` (`net.state.dr`) until someone takes them or the round ends (with respawns, `TUNING.pickup.dropLife` seconds). Damage always goes through one place (`Sim#hurt`), which sends the `hit` and `kill` events.

**Pings** are the one thing a team sees and the other doesn't, so they don't travel in `net.state` or as a host event (both reach everyone). A copy reports `ping` with `net.event`; the host's `PingBoard` (`core/pings.js`) checks it, and `Sim` writes each human's own team's pings into that player's private view (`net.privateView(id).pg`, read as `net.mine.pg`). Each copy's `PingTracker` (`game.pings`) turns those rows into what the HUD draws, and says which are new so the sound plays once.

## The network keys

`net.state` and `net.setInput` use short keys (`yw`, `pt`, `al`, `fs`…) to keep frames small. `src/core/wire.js` writes them and has the table of what each one means: read it before touching either. Counters (`fs` shots fired, `tn` throws, `ml` melee swings) work by rising: every copy plays the shot, throw or swing when it sees the number go up.

## Where to change things

| To change… | Look in |
|---|---|
| A gun's damage, rate, magazine or range | `WEAPONS` in `core/tuning.js` |
| Movement, shields, rounds, grenades, melee, pickups, bots' behaviour | `TUNING` in `core/tuning.js` (grouped: `move`, `vitals`, `round`, `grenade`, `melee`, `pickup`, `bots`…) |
| How good the bots are | `BOT_SKILL` in `core/tuning.js` |
| Controller aim and aim assist | `AIM` in `core/tuning.js` |
| How the gun feels in your hands (recoil, bob, zoom) | `FEEL` in `core/tuning.js`; `render/viewmodel.js`; a gun's own reload in `render/fp-clips.js` |
| How big the gun is on screen, whatever the field of view | `FEEL.viewFov` in `core/tuning.js`; `render/view-fov.js` (the maths), `match/camera.js` (the two views), `render/first-person-gun.js` (the stretch) |
| Pings (how long, how often, how far, what bots do) | `TUNING.ping` in `core/tuning.js`; `core/pings.js`; the marker in `hud/markers.js` |
| Where hands sit on a gun | `GRIPS` in `core/tuning.js` (tune live under `?debug` with `__vm`) |
| The modes, and what each lets you choose (kills or rounds to win, the clock, the respawn wait) | `MODES`, `matchRules` and `ruleRows` in `core/rules.js`; the options and defaults are `TUNING.options`, `TUNING.round` and `TUNING.tdm` |
| Where a soldier comes back in Team Deathmatch, and the spawn shield | `core/spawns.js` (`rateSpot`, `pickSpawn`), numbers in `TUNING.spawn`; the map's spots are its `respawn` points plus both teams' starting points. `Sim.#respawn` uses it |
| The rows of Match setup or the room's Match settings page | `screens/match-setup.js` |
| When a phone or tablet must turn sideways or connect a controller first | `screens/device-gate.js` (`gateFor` is the rule, tested in node); the card is `drawGate` in `screens/screens.js`; `game.js` holds the screens back while it stands |
| How the room shares the host's setup with guests (`net.state.su`) | `core/room-setup.js` |
| A rule (damage, rounds, pickups) | `core/sim.js`, `core/vitals.js`, `core/round.js`; add a test in `tests/` |
| What happens on this copy when something happens in the match | `match/events.js` (one method per event) |
| A sound | `sound/events.js` |
| How many sounds play at once, and when the cheap panner takes over | `SOUND_LIMITS` in `sound/voices.js` |
| What the home screens show, and when the 3D starts loading | `screens/home-art.js` (`atHome`, `cover`, pure); `World.start`, from the first `setMode` or `setMap` that needs it |
| How many shaders may finish in one frame, where the browser can't compile them in the background | `PACE` in `render/shader-pace.js` |
| What Restart audio does, and how much sound the browser buffers | `sound/live-audio.js` (`LiveAudio.replace`, `SESSION`) |
| Why the sound can't stay off (a late pause, a stopped context) | `sound/keep-alive.js` (`shouldUnmute`, `shouldResume`, pure), ticked from `game.js` |
| How blasts push people, and how much your own hurts you | `blastPush` in `core/weapons.js`; `pushSpeed`/`pushLift` in `TUNING.rocket` and `TUNING.grenade`, `TUNING.move.knockTime`/`knockGrip`, `TUNING.blast.selfScale`; `Body.push` in `core/body.js`; your own body is pushed by `LocalPlayer.blast` (from the `boom` event), bots and dummies by `Sim.#blast` |
| How a grenade looks in flight and how a blast looks and throws the dead | the streak and halo: `trailDots`, `nearFade`, `NADE_LOOK` in `render/grenade-look.js` (drawn by `render/grenade-views.js` through `fx.nadeTrail`); the blast: `explosion` in `render/fx.js` (its dust is the `dust` sheet from `tools/make_vfx.py`); a body a blast kills: `blastFling` / `BLAST_FLING` in `render/ragdoll-plan.js`, from the `hit` event in `match/events.js` |
| Your hit marker, its sound and the shield's pop as you fire | `match/hit-predict.js` (the guess), `LocalPlayer.#fire`, `MatchEvents.yourHitNow` and `#yourHit` (the host's reply upgrades it); numbers in `TUNING.hitFeel` |
| The shield shell over a soldier you hit, and their glow | `render/shield-shell.js`, driven by `#shieldLook` in `render/soldiers.js`; numbers in `TUNING.hitFeel.shell`; the glow's colour in `render/look.js`'s glow selector |
| The Hammer's shot, rocket and blast | the kick: `HAMMER_FIRE` in `render/fp-clips.js` and `FEEL.recoil.hammer`, `FEEL.firePunch`; the rocket: `render/rocket-views.js`; launch, trail and blast: `launch`, `trail`, `explosion` (`BLAST`, `BLAST_DUST`) in `render/fx.js`; the view's shove: `FEEL.blastShove`; others' gun kick: `FEEL.soldierRecoil` |
| When the shield alarm crackles or beeps | `sound/alarm.js` (`alarmFor`, pure), played by `match/local-player.js` |
| When a round whizzes past you, how far off gunfire sounds distant, the respawn count, which take of a sound plays | `sound/cues.js` (`nearMiss`, `farShare`, `respawnCount`, `nextTake`, pure), played by `match/others.js`, `match/local-player.js` and `sound/events.js` |
| How a soldier's feet sit on ramps and at edges (foot IK) | `FEET` and the maths in `render/foot-plant.js`, bent onto the legs by `#plantFeet` in `render/soldier-rig.js`; who gets it is `plantsFeet` in `render/quality.js` |
| The reticles' and hit markers' sizes, lines and colours | `RETICLE`, `SHAPES` and `MARKER` at the top of `hud/reticles.js` |
| Which maps you can pick for a match, and each one's game types and minimum and maximum players | `MAP_INFO` in `core/map-names.js` (Relay and Grid are hidden there for now); `mapsFor`, `teamSizes` and `mapTag` read it, and `screens/match-setup.js` offers only what fits |
| A HUD element | its file in `hud/`, called from `hud/hud.js`; its data from `match/match-hud.js` |
| Other soldiers' animation, death or hit look | `render/soldiers.js`, `render/soldier-rig.js` |
| How a soldier's chest, shoulders and arms follow their aim | The aim poses: `AIM` and `AIM_HOLDS` in `tools/blender/actions.py` (re-run it; it needs the raw `soldier4_actions.glb`, see CLAUDE.md), weighed by `render/aim-pose.js` and laid on in `render/soldier-rig.js` |
| How the soldiers look beyond their textures (finish, visor glow) | `render/soldier-looks.js` ([STYLE.md](STYLE.md#soldier-style)); applied by `render/models.js` and `render/visor.js` |
| How the guns look (finish, stripe colour, glow) | `render/gun-looks.js` ([STYLE.md](STYLE.md#weapon-style)); applied by `render/gun-finish.js`. The gold a pickup wears on its pad is `PICKUP_DISPLAY` there, applied by `render/models.js` |
| A map | `concept/maps/build_plans.py` (the only source), then re-bake (CLAUDE.md) |
| A map's light strips and ceiling lamps | the plan's `lights` in `concept/maps/build_plans.py` (decoration: nothing collides with them), then re-bake; the fallback blocks draw them in `render/map-view.js` |
| How a map looks (light, sky, haze, tints, panels, gloss, bloom, skyline) | its theme in `concept/maps/themes.json` ([STYLE.md](STYLE.md)); drawn by `render/look.js` and `render/backdrop.js`, skyline shapes in `render/skyline.js` |
| The pads and the Core crystal | `PAD_LOOK` and `CORE_LOOK` in `render/palette.js`; built in `render/map-view.js` and `render/core-crystal.js` |

## Conventions

- Stateful things are classes with every field declared in the constructor; stateless helpers are plain functions.
- Shared helpers have one copy: angles, clamping, easing and vectors in `core/math.js`; teams in `core/teams.js`; IK in `render/ik.js`.
- No gameplay number inline in a module: it goes in `core/tuning.js`. A visual constant may stay in its file as a named `const` at the top.
- Seeded bot matches (`tests/match.test.mjs`) must play out the same after a refactor; a change that moves them is a behaviour change and needs saying so.
