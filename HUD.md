# Livefire: visor HUD

The HUD is projected onto the inside of your helmet visor. It should feel like part of the soldier, not like a web page laid over the game. It's meant to be a big step up from Vantage's HUD, which draws flat, rounded 2D panels with drop shadows on a canvas.

| | Vantage today | Livefire |
|---|---|---|
| Look | Flat rounded rectangles, drop-shadow text | The cover-art look, shared with the menus: white marks and type, the cover's orange-red as the accent, a few frosted-glass plates with angled edges (top band, vitals, ammo), angled shield and health segments |
| Motion | Static | Sways a little with your look and movement. Reacts to damage, shield breaks and round events |
| Shields | A bar | One continuous bar at the top centre, as in Halo 5 and Infinite, with a light that runs along it while the recharge waits, a recharge glint, a break blink and a visible hold while you sprint; the visor edge itself crackles, warns and flashes |
| Team info | Scores | Halo 5 Breakout's scoreboard, bottom left: a helmet per player (an ✕ once dead) and each team's rounds won in a solid square. No teammate names or health (decided, owner, 2026-11-17) |
| Hit feedback | One hit marker | Four markers (shield, health, shield break, kill) and damage-direction arcs with a second stroke for health damage; the hit also shows on the soldier you shot. No damage numbers (owner, 2026-11-18) |
| States | Mid-match only | Pre-round splash, last one standing, spectating, round won / lost, match point |

The mockups in `concept/hud/` (an HTML file for each state, and the PNG it renders to over `concept/fp-view.png`) show the earlier arc-and-cards direction; the layout below, Direction C, replaced it. The game itself (`src/hud/`) is the reference until they're redrawn.

## Layout (1280×800 reference, safe area 48 px)
**The game fills the window** (owner, 2026-12-06; no bars at the sides). The drawing space is at least 1280 × 800 and grows to the window's shape: 1422 × 800 at 16:9, 1280 × 960 at 4:3. Everything is placed from the edge or centre it belongs to (`W`, `H`, `CX`, `CY` in `src/hud/canvas.js`, which are live): the score, compass and arch from the centre line, the ammo plate and kill feed from the right edge, the arch, ammo and rim from the bottom, menus from the left. The Tab scoreboard and the round splashes stay a 1280 × 800 block in the middle. Sizes never stretch. The positions below are for 1280 × 800.


Layout A, "Visor arc", chosen by the owner on 2026-12-06 from the HUD and menu design canvas (https://claude.ai/artifact/NH46C1yS2Hvpemi6x8uKnU), drawn from the concept art. It replaces the 2026-11-20 layout (shield bar top centre, scoreboard bottom left). The compass and the score sit on the visor's brow, the shield is an arch of segments low in the middle, and the middle of the screen holds only the reticle. Thin visor lines frame the corners.

```
┌────────────────────────────────────────────────────────────────────────────┐
│ ╭──                         N    ◆                                 ──╮  ⏸  │
│ │              ╶─┴──┴──┴──┴──▾──┴──┴──┴──┴─╴  compass                │      │
│           ✕ ⛑ ⛑ ⛑ [2]    1:54    [1] ⛑ ⛑ ✕ ✕          kill feed ▸         │
│                         ROUND 4                                            │
│                                                                            │
│                              ( ◆ )   reticle                               │
│                                                                            │
│                  [prompt: Hold (X) to take Carbine]                        │
│                          SHIELD LOW                                        │
│ │                  ▁▂▃▄▅▆▇▇▇▇▇▇▇▆▅▄▃▂▁  shield arch       ║║║║║  144  31    │
│ ╰──                   ▬▬▬  ▬▬▬  ▬▬▬   health        ──╯ ◉◉  ▸sidearm SMG  │
└────────────────────────────────────────────────────────────────────────────┘
```

## Elements
- **Vitals** (low centre; `drawVitals` in `src/hud/vitals.js`, sizes in `ARC`), drawn as on the design canvas:
  - **Shield:** an arch of 20 segments about 440 px wide and 16 px tall, its top 680 px down, under a pale-cyan hairline. Lit segments are pale cyan-white (`#c9f1ff`) with a soft glow and a fine dark outline, and fill from the left; spent ones are faint. A light shade sits behind the arch so it reads over a white floor (the canvas has none). The last lit segments flash white where you're hit.
  - **Recharge waiting** (Halo 5's cue): a soft light runs along the lit segments from the full end to the empty end, over and over, until the recharge starts.
  - **Recharging:** the leading segment is white with a stronger glow as it fills.
  - **While sprinting:** the segments dim to 50% and "RECHARGE HELD" appears under the arch.
  - **Low shield (≤ 30%):** the segments turn amber and pulse; "SHIELD LOW" under the arch.
  - **Shield break:** the empty segments blink red twice and 34 pale shards fly up from the arch, tumbling and fading over 0.9 s (`breakShards`, sizes in `BREAK`; the same every time, so it reads as drawn). Then "SHIELD DOWN", with red segments and two amber warning triangles either side of the word, until it recharges.
  - **Health:** three thin amber segments inside the arch (7 px tall), always shown since 0.30.2, as on the canvas (they used to appear only once you were hurt). What's lost stays as a faint amber ghost. At a third or less they turn red and pulse, with "HEALTH LOW", which takes the status line over the shield's words, because health is what kills you.
  - **Status words** are white, 24 px, on a dark chip outlined in the status colour, tucked under the middle of the arch.
- **Visor feedback** (full screen, Halo's language; `drawVisorFx` in `src/hud/visor.js`):
  - **Shield hit:** a cyan glow and an electric crackle on the visor edge, on the side the shot came from (0.35 s).
  - **First-person arms** show a cyan cell pattern running from fingers to cuffs on impact and back toward the fingers at full charge. Rapid hits sustain the pulse while the visor reacts to each new direction. Reduced shake lowers the arm effect to 35% strength.
  - **Shield low:** the visor edge breathes amber.
  - **Shield gone** (`drawShieldDown` in `src/hud/shield-down.js`; owner's pick 2026-12-09, option A toned down: "it still doesn't seem very clear when your shield is done"): from the break until the recharge starts, thin cracks reach in from each corner of the visor, and a red edge pulses with each beat of the shield-gone heartbeat (SOUND.md), every 0.5 s; the pulse is halved with Reduced flash. Numbers in `DOWN_LOOK`.
  - **Shield break:** a white flash (gentler with Reduced shake), then a cyan edge with electric cracks all round (0.6 s).
  - **Health hit:** red edges close in and the picture darkens a little (0.6 s).
  - **Shield full again:** one cyan pulse around the visor frame.
  - The sounds that go with each are in [SOUND.md](SOUND.md).
  - **Ready:** solid visor cyan.
  - **Recharging:** outlined, with a bar filling over the 3 s cooldown.
  - **Ready again:** a soft tick ([SOUND.md](SOUND.md)).
- **No motion tracker** (decided): you find enemies by sound, death pings and team pings. Nothing on the HUD shows enemies you can't see.
- **Scoreboard** (top centre, under the compass; `drawScoreboard` in `src/hud/scoreboard.js`, sizes in `SCORE`), at the design canvas's sizes and colours (owner, 2026-12-07: "make it match the sizing, color, etc"). No plate behind it: each mark has its own fine dark halo.
  - **Clock** in the middle, 36 px, 93 px down: the time left, amber at 0:30 and red at 0:10; the countdown in the pre-round. "ROUND 4" under it in 20 px spaced capitals at 72% white, or "FIRST TO 5" in the pre-round. That label is the one piece of HUD text under the 26 px floor, as on the canvas; it still grows with the text-size setting.
  - **Red on the left, Blue on the right**, always, so a side means a team: the team's rounds won as a number in a solid 34 px square of its colour, then a 20 px helmet per player counted outward, which turns into an ✕ when they die. Your team has a thin line under its helmets.
  - On the Shooting Range it shows "SHOOTING RANGE" and nothing else.
  - A mode that scores differently (kills to a limit, a bomb timer) draws its numbers in the same three places.
  - **No teammate cards** (decided, owner, 2026-11-17): the HUD doesn't show teammates' names, shields or health.
- **Compass** (on the brow; `src/hud/compass.js`, sizes in `COMPASS`): a hairline arc in pale cyan (`#a8ecff`) whose top is 44 px down, showing 60° either side of where you face, with a tick every 6° (taller every 30°) and N, E, S and W above it in 20 px (north is +z on the map plans). A cyan diamond under the arc marks each teammate still up, and a larger red one your killer's position while the death ping lasts; one behind you rests at the nearer end. It never shows an enemy you haven't been killed by (no motion tracker). While you spectate, it is the compass of whoever you are watching. It sits above the safe margin, as on the canvas; the score under it is inside.
- **Visor frame** (`src/hud/frame.js`): a thin pale-cyan curve in each corner with two short ticks beside it, with a soft glow, and the helmet's lower rim: a dark sliver along the bottom edge that dips in the middle. Decoration only, so it sits outside the safe margin.
- **Core marker:** *removed with the Core* (DESIGN.md, owner's call 2026-11-20). It was a diamond in the world with its distance, coloured by who held it, clamped to the screen edge when off-screen.
- **Reticles:** one per weapon, so you can tell what's in your hands without looking down. The shapes are the Concept set (owner's pick, 2026-12-06): brackets round a diamond, in pale cyan (`reticle`). Since 0.21.1 (owner, 2026-12-05: like the concept HUD) each is thin and small: 1.8 px lines over a 1 px dark halo so it still reads on the white walls, about 60% of its old size. It opens up with spread (bloom) and turns red over an enemy in range: since 0.41.0, as in Halo, only within the gun's aim-assist range (`reticleRange` in `src/core/weapons.js`; the Hammer, with no assist, within `AIM.redRange`). Since 0.29.0 it also turns green (`friend`) over a teammate, opens wide and fades to 40% while you sprint (you can't fire), and two red chevrons close in from the sides when a melee would lunge; it eases between these over 0.09 s (`STATES`). Sizes and line weights are `RETICLE` and `SHAPES` at the top of `src/hud/reticles.js`.

  | Weapon | Reticle | Why |
  |---|---|---|
  | SMG | two brackets round a solid diamond | an area weapon: the brackets are where the spray goes |
  | Sidearm | an open diamond and four ticks | precision: the ticks kick apart on each shot and close as you settle |
  | Carbine | tighter brackets, a solid diamond, a tick above and a chevron below | precision bursts, battle-rifle style |
  | Scattergun | four wide arcs round an open diamond | anything inside them gets hit |
  | Longshot (unzoomed) | a small dot and far posts | it wants the scope |
  | Hammer | a wide ring broken into four arcs round a dot, with a small chevron below | the ring is about the size of a close blast; the chevron says aim low, at the feet |

  - **Aim down sights:** zooming brings the gun up until its sight sits on your line of sight (`FEEL.ads`). The **Sidearm** has no optic: it stays up and you look down its slide over the rear sight, zoomed 2×, with the normal reticle in the middle. The scoped guns rise toward your eye, then the HUD's scope takes over.
  - **2× scope** (Carbine), Halo-style: once the gun is up it's hidden and you look down a scope: a clear circle (radius about 215 px) with a soft edge and a thin rim, everything outside it dimmed to about 60% black, the gun's own reticle in the middle and "2×" on the rim. The dim fades in with the zoom. Numbers in `FEEL.scope`.
  - **Longshot scope** (as on the design canvas; sizes in `FINE` in `src/hud/scope.js`): the same circle, larger, with a near-black surround and a second faint rim. Heavy pale posts come in from the rim to 150 px, then a fine cross with a tick every 24 px runs to the centre dot, with four range ticks below it, pale like every reticle (the canvas drew it red; owner, 2026-12-06: it should not always be red). Over an enemy the cross turns red and four corner brackets close round the centre, so the signal isn't colour alone. Inside the glass: the gun's name at the top (20 px spaced capitals, decoration, under the 26 px floor like the round label), the level (5× or 10×) bottom right, and bottom left the **range in metres** to whatever the centre is on, a soldier or a wall ("– M" past the gun's reach). The score, shield arch and ammo stay visible round it (owner's pick, 2026-12-06).
- **Hit markers** (four, told apart by colour; numbers in `MARKER` in `src/hud/reticles.js`). Each is a thin X of four short ticks with a fine dark halo, springs in 50% larger and settles over 0.1 s, then fades over its last 0.12 s:
  - shield hit: pale blue-white X, 1.8 px, on screen 180 ms
  - health hit: amber X, 2.2 px, 180 ms
  - shield break: white X, 2.6 px, 500 ms, with a ring of ten pale-blue shards that fly out from 22 px to 54 px, fast then slowing, and fade (0.29.0, owner: "better feedback when you pop someone's shields"). With it the effects hold for 0.04 s, the view punches out and the controller thumps
  - kill: a red X and a thin red ring, 400 ms
  - headshot: adds a second, white ring
  - a Scattergun blast is one marker that grows a little with each pellet (up to 1.4×)
  - **Shown as you fire** (2026-12-09, owner: "hard to tell you are hitting them, compared to a game like halo"): your own aim decides the marker, its tick and any shield break at once (`src/match/hit-predict.js`, which keeps each target's shield as your shots take it off); the host's reply only upgrades it, to a kill or to a break it saw that you didn't. Nothing shows on a target under a spawn shield. The guess never says kill.
- **No damage numbers** (removed 2026-11-18, owner's call): the hit markers and the hit on the soldier's body say what happened.
- **Damage direction** uses a red arc 122 px from the sight. It points toward the incoming shot as you turn and fades over one second. Health damage adds a second amber stroke. The arcs narrow when fire comes from multiple directions.
- **Ammo** (bottom right; `src/hud/ammo.js`): a compact two-row plate, about 270 × 122 px (it was 360 × 194; owner, 2026-12-02: it took up too much space).
  - **Row 1:** the rounds in the magazine as one big 62 px number (the canvas's size, since 0.31.0: it is the number you read most), the reserve at 28 px and dimmer beside it, and the magazine on the left as ticks, one per round (bursts grouped in threes); a magazine of more than 24 rounds is a level gauge in quarters instead, because 48 ticks were a grey smear.
  - **Row 2:** your grenades, the other weapon as a small dim silhouette, and the gun in your hands as its silhouette (rendered from the real model by `tools/blender/icons.py`). On a switch the new one slides in from the right over 0.22 s.
  - **The gun's name** is not on the plate: it shows above it for 1.8 s after a switch, when you need it.
  - The number turns amber at 25% and red when empty. An empty magazine reloads by itself when you pull the trigger, so there is no reload prompt; while reloading the row reads "RELOADING", and with nothing left in reserve, "NO AMMO".
  - The plate grows only as far as its numbers need at a large text size.
- **Grenades:** 2 grenade shapes in white (orange dots read as Red team), outlined once thrown.
- **Prompts** (centred, above the bottom band):
  - These show the real button for the input you're using right now, from the kit's `prompts.js` glyphs. They never hard-code a button name.
  - Example: "Hold (X) to take Carbine". The same prompt shows over a gun a dead soldier dropped.
- **Elimination notices** appear to the left of the grenade warnings for 1.35 seconds. Slashes count consecutive kills up to four. The label shows the full count from four onward. The same four-second window applies to the match medals.
- **Kill feed** (`src/hud/feed.js`): top right, starting 112 px down, under the pause button; 4 lines at most. Each is an outlined slanted plate, as on the design canvas, holding the killer, the weapon's silhouette (a grenade glyph for frags, a crosshair for a headshot) and the victim, names in bold team colours. The canvas drew an arrow between the names; the game keeps the weapon there, because it says more (owner's pick, 2026-12-06). Each line slides in from the right over 0.2 s. Your own lines are outlined in the accent, with "You" in white.
- **Live grenade warning** (`src/hud/nade-warn.js`, sizes in `WARN`; owner's pick, 2026-12-06): while a live grenade is within its blast radius of you (5 m), a pulsing accent arc on a ring 150 px round the reticle points at it, with a grenade chip outside the ring and the distance in metres beyond that. It shows the two nearest at most, and whoever threw them: your own hurts you too. It shows grenades only, never a soldier, so the no-motion-tracker rule stands.
- **Ping** (`drawPing` in `src/hud/markers.js`, placed by `edgeSpot`): a diamond marker your team sees for 5 s, with a short sound.
  - **A spot:** an open diamond in your team's colour, with its distance under it ("24 m").
  - **An enemy:** a filled diamond in the enemy's colour with a "!" in it, reading "ENEMY · 24 m", so the kind never rests on colour alone.
  - **In the world:** it sits on the spot it marks. When that is out of view it is held 64 px inside the screen's edge, toward it, and drawn smaller; one behind you sits along the bottom (straight behind is bottom centre).
  - **It fades** over its last 0.6 s (`TUNING.ping.fade`). No pinger's name: the HUD shows no teammate names.
  - While you're down it is measured from the teammate you're watching.

- **Full scoreboard** (hold Tab / Select; `drawRoster` in `src/hud/roster.js`): a near-opaque glass panel with the accent edge, every player by team then kills. Its foot shows the round, each team's rounds won and the time left. It follows the text size. While it is held, the corner scoreboard, the ammo plate and the kill feed give way to it. The pause screen hides the match HUD altogether.

## On the soldier you hit (src/render/soldiers.js, src/render/shield-shell.js)
- **Shield hit:** a shell lights over the soldier's whole body, just outside it, in their shield's colour: bright at its edges, faint across its face, so the soldier shows through. It is faint on a full shield and brighter the lower the shield, and fades over 0.3 s; the soldier glows in the same colour, which reads across the map. Under 30% shield it flickers until the shield recharges. Blue sparks fly where the shot landed, and a crackling zip is heard there.
- **Shield break:** the shell flashes white, swells out and fades over 0.35 s, with shards and arcs flung from the chest (bigger the farther away, so a break across the map still reads) and a burst of light. A glass pop is heard loud at the target.
- **No shield:** no shell at all. Hits throw dark red-orange sparks and a dark puff, heavy and falling, with a dull thud: a broken shield is plain at a glance. A flinch plays: the soldier's own hit reaction on the upper body, over their running legs.
- **Without a GPU** (the light tier), the body itself takes the tint and an outline (thicker far away) in place of the shell and glow, as before. Numbers in `TUNING.hitFeel`.

## Full-screen states
| State | What it shows |
|---|---|
| **Pre-round** | On a dark band across the middle: the map name as an orange eyebrow, a large letter-spaced "ROUND 3", the score in team colours, the count (3, 2, 1) in an angled white frame with an orange bar running out under it, and the control hints for round 1 only. Ends with "ENGAGE" |
| **Match point** | The pre-round splash with a "MATCH POINT" ribbon in the colour of the team on match point |
| **Last one standing** | When you're the last of your team alive: the edges dim slightly, "LAST ONE STANDING" appears for 2 s, and enemy alive ticks enlarge. When the enemy has one left: "ONE ENEMY REMAINING" |
| **Spectating** | Your HUD fades to a thin "SPECTATING · Callsign" bar low on the screen, right of the scoreboard and "◀ ▶ switch" prompts. During the death cam first it reads "KILLED BY Callsign" (or "YOU'RE DOWN"), with your killer's ping for 3 s; with no teammate left to watch, "YOUR TEAM IS DOWN" (`spectatingTitle` in `src/hud/splash.js`) |
| **Round won / lost** | On the same band: a "ROUND OVER" eyebrow, "ROUND WON" / "ROUND LOST" in team colour, how it ended (elimination or time), and the pips filling in |
| **Results** | The design canvas's layout (`RESULTS` in `src/screens/results.js`): a "MATCH COMPLETE · BREAKOUT · BASTION" eyebrow and VICTORY / DEFEAT top left, the score large in team colours top right; both teams' tables side by side, each with a top edge in its colour, its name and rounds won, then every player's kills, deaths and medal count (your row tinted orange with a straight accent bar); your medals bottom left as hexagon badges that pop in one by one (First Blood, Double / Triple Kill, Headhunter, Grenadier, Untouchable, Top Fragger: `src/core/medals.js`); Rematch / Change setup / Quit to title bottom right. Change setup goes back to match setup. Online, the host's Change setup opens the same Match setup (eyebrow "online rematch · Room …"; Start rematches the whole room with the new choice, Back returns to Results); a guest's Rematch and Change setup are greyed out, and the guest goes back into the match when the host rematches. The match HUD is hidden |
| **Title** | Staged like the cover art, inside Bastion: a Red soldier in the right foreground in his combat stance, aiming across the Core at a Blue soldier on its platform; the camera drifts slowly. The menu sits in a column on the left (see *Menus*). With no GPU (the light tier) the slow orbit of the map stands in; that orbit, also behind match setup, settings and the lobby, is closer and lower since 0.31.0 (`ORBIT` in `src/render/world.js`), so the map reads as a place and not a plan |

## Menus (title, practice setup, settings, controls, how to play, pause, results)
Drawn by `src/hud/ui.js` over the kit's menus (which still handle every input), in the Arena direction from the design canvas, kept dark (owner's pick, 2026-12-06: "arena for the menu, but should be dark not white"): dark glass over the 3D scene, and the cover's orange-red as the one accent. (An accent strip ran down the screen's left edge until 0.32.0; owner, 2026-12-06: "remove the red border".)
- **Layout:** a column on the left (x 96), over a dark wash that fades out by mid-screen, so the scene stays bright on the right. Button prompts bottom left.
- **Headings:** a small orange eyebrow with a slash ("4 V 4 ARENA", "PRACTICE"), then big letter-spaced caps, then one quiet line.
- **Items:** square plates, uppercase, each with a straight 8 px bar on its left edge. The selected one is solid white with dark text, an orange bar with a soft glow beside it, and a › (value items show ‹ value ›); the rest are dark glass with a grey bar and a hairline under them. On the title, one line under the menu says what the selected item does.
- **Settings** are on three pages (the list didn't fit on one screen): Settings (volumes, screen shake, text size, graphics, Controls ›), Controls (mouse and key look speed, their up and down speed, field of view, invert look, Controller ›) and Controller (look speed across, up and down and zoomed, look acceleration, stick dead zone, aim assist, sprint, rumble).
- **Match setup** (Play vs bots): the menu is a 440 px column (Start / Mode / Map / Teams / Bots / the mode's rules / Back), and the right side is the map panel (`src/screens/setup-panel.js`; option B of the design canvas "Livefire: Match setup options", owner's pick 2026-12-08), from the menu's top down to the button hints: the chosen map's name with its size and players on a band at the top; its floor plan from above, as large as fits (Red's base on the left, walls pale, cover dimmer, ramps and decks tinted, spawns as team dots), with **every gun labelled on its pad**: a gold diamond and, beside it, a gold-edged label with the gun's silhouette and name (`src/screens/plan-view.js` puts each label above its pad, or below, right or left where that's taken, never over another label, a pad or a start point); and what everyone starts with on a band at the bottom. The panel is nearly solid, so the 3D view behind doesn't muddle the plan. The map is chosen on the Map row like every other setting: there are no map tiles. All of it is read from the plan and the tuning.
- **How to play** (`src/screens/how-to.js`, drawn in `screens.js`): one glass card in the middle of the screen, a heading naming the device ("Controller", "Keyboard and mouse", "Keyboard"), then two columns of rows, each the kit's prompt chip (with this game's key names) and what it does. It follows the device in use every frame, so it switches the moment you pick up another one; a phone sees the controller card. Placed from the centre and the bottom safe edge, so it reads the same at 1280×800 and 16:9. It opens from "How to play" on the title and pause menus, never by itself (owner, 2026-12-13), and any confirm or back closes it. From the pause menu it works like pause: practice waits behind it, an online round goes on for everyone else.
- **Pause:** a dark glass panel down the left over the dimmed match: Resume, How to play, Settings, Quit to title. **Results:** see *Full-screen states*.
- **Play online** (`src/screens/lobby-screen.js`, owner's call: match the other menus): the same left column of plates. Quick match / Host a game / Join a game / Back with a line about the selected one; Open games lists each room with its head count; a room shows Start match (host, once someone has joined), Match settings (host) and Leave room on the left, with the match under them in two lines ("Breakout · Bastion · 4 v 4", "First to 5 rounds · Normal bots"): the host's own choice, or for a guest the one the host is sharing, live and a glass Players panel on the right, one square row per player (yours white with the orange edge, open places dashed, "a bot plays here"); Connecting and errors keep the same layout. PushPlay's automated two-player check still runs through the kit's lobby (`window.__kitNetTest`).

## Style guide
- **Type:** Rajdhani 600 / 700, uppercase for labels, tabular figures for timers and ammo. Text is ≥ 26 px at 1280×800 (3.3% of the short side: readable on a handheld at 35 cm) and scaled by Settings `textScale`; every piece is checked at the largest text size for overlaps. Bars you act on are at least 10 px tall. Everything sits inside the 48 px safe area. Small labels have a 1 px dark halo (not a drop shadow) so they read on white walls.
- **Colour tokens:**

| Token | Hex | Use |
|---|---|---|
| `visor` | `#f4f6fa` | default HUD lines, text and reticles (white; it was cyan `#7fe9ff` until the cover-art pass) |
| `visor-dim` | `#f4f6fa` at 50% | inactive / background lines, labels |
| `accent` | `#ff5a3c` | grenades, RELOADING, your kill-feed lines, prompt edges (the menus' accent) |
| `glass` | `#0a0f18` at 55%, 1.5 px white 16% edge | the plates under the top band, vitals and ammo; kill-feed and prompt chips |
| `shield` | `#dbe9ff` | shield segments, shield hit markers; the visor's shield crackle and flash stay cyan-blue (the shield is blue energy on the cover) |
| `health` | `#ffb347` | health bars, low shield, health hit markers |
| `danger` | `#ff4d5e` | low ammo, timer ≤ 10 s, enemy marker |
| `friend` | `#7fe08a` | the reticle over a teammate |
| `reticle` | `#d9f6ff` | the reticle at rest |
| `energy` | `#9fe4ff` | lit shield segments |
| `frame` | `#a8ecff` at 70% | the visor frame |
| `line2` | `#a8ecff` | the compass's arc, ticks, letters and teammate diamonds |
| `team-red` | `#ff5a3c` | Red team (brighter) |
| `team-blue` | `#2f6bff` (text `#5f8dff`) | Blue team (darker) |
| `pickup-gold` | `#ffc845` | pickup prompts and pads |
| `core` | `#f6f3ea` / glow `#b48cff` | the Core marker |

- **Shadow:** lines get a soft dark shadow (blur 6 px, 45% black), not a coloured glow, so the white marks read on the white arena. Never shadow text bigger than 48 px.
- **Shapes:** plates have one corner cut; segments, chips and prompts lean right like the menus' bars.
- **Curve and sway:**
  - **Curve:** the HUD layer is warped with a slight barrel curve (k ≈ 0.04), so the corners bend toward the centre.
  - **Sway:** the visor frame and instruments lag behind your look by up to 4 px (a spring with 0.08 s settle), and dip 3 px when you land.
  - **Reduced motion:** the Settings "Reduced shake" option turns off sway, flicker, a blast's shove of the view and the camera shake.
- **Motion timings:**
  - Hit flash: 80 ms.
  - Marker hold: 180 ms (shield break 500 ms, kill 400 ms), as in Hit markers above.
  - Damage arcs: fade over 1 s.
  - Round splash: in over 200 ms, held for 1.5 s, out over 300 ms.
  - Shield break: the marker's shards for 400 ms; the shell's burst on the soldier over 0.35 s.
  - On impact the visor dips for 80 ms. The sight and projected markers stay anchored. Reduced shake disables the dip.
  - Easing: everything that moves in uses ease-out cubic.
- **Rendering:**
  - The HUD is drawn to its own canvas at device pixel ratio (crisp at DPR 2), then composited with a small WebGL pass for the curve and glow.
  - It keeps a fallback without the pass for weak GPUs, the same idea as Vantage's slow-renderer fallback.
  - It has a 48 px safe area, and Steam Deck at 1280×800 is the reference.

## Accessibility checklist
- Shield and health information never relies on colour alone: there's a shape for each (tall segments vs thin bars), a status word (SHIELD LOW / SHIELD DOWN) and a separate hit-marker shape.
- Team colours differ in brightness. The HUD also shows team **names** and your own team on the left.
- No text under 26 px at 1280×800. Everything scales with `textScale`.
- Flicker and sway can be turned off. Nothing flashes more than 3 times a second.

## Review (2026-12-02)
Reviewed by a critic who saw only captures and this page (the kit's model-asset critic, with the game-ui skill's size figures): 4/10 before the pass, 5 after the first round of changes, 6.5 after the second. What it still sees, biggest first:
- Labels in Rajdhani look smaller than their px size (short capitals): "ROUND 1" and the reserve count read as about 21–23 px although they are set at 26–28.
- Nothing has been captured over a white wall, at either text size.
- The shield bar has no label or icon, and health is hidden while it is full, so a new player can't tell full health from no health.
- The helmets and the "your team" arrow don't grow with the text size. (The ammo plate, which was the largest thing on screen and about 40% empty, was cut to a third of its area after this review.)
- The prompt prints a bare key name ("R") where the menus draw key caps; the pre-round control hints are 22 px with no backing.
- Not in this pass: the pause button, the menus' prompt strip, the pre-round band.
