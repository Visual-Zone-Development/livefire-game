# Livefire

A round-based arena shooter inside a training simulation:
- four against four, one life per round
- everyone starts equal at opposite ends of a mirrored arena
- wipe out the other team, or carry the Core into their base

It's fast to move in (sprint, slide, clamber) and Halo-paced to fight in. Shields recharge, but sprinting holds the recharge, and health doesn't come back.

It's a web game on [PushPlay](https://pushplay.gg), built with **Babylon.js** on Vite and the PushPlay kit, which provides input, menus, saves and the online relay.

## Status
- **Design:** done. See [DESIGN.md](DESIGN.md), [HUD.md](HUD.md) and [SOUND.md](SOUND.md).
- **Concept art:** in [concept/](concept/README.md): soldier and weapon sheets for Meshy, exact floor plans for Blender, HUD mockups and announcer test lines.
- **First playable (0.4.0):**
  - **Modes:** Breakout (one life a round) and Team Deathmatch (respawns, first to the kill limit), vs bots or online, on Bastion, Circuit or Atrium (each map is marked with its game types and players; Relay and Grid are hidden for now), with the rules yours to set; and a Shooting Range for trying the guns on dummies.
  - **Movement:** sprint, slide and clamber.
  - **Combat:** shields, all five weapons and frags.
  - **Rounds:** first to 5.
  - **Presentation:** the visor HUD with a reticle per weapon, your arms holding the gun, hit and shield-pop effects, Havok ragdolls, 3D placeholder sounds and the announcer.
  - **Aim:** controller aim assist and a proper Longshot scope.
  - **Still to come:** melee, the Core, and real sound samples. See DESIGN.md.

## Working on it

```bash
npm install
```

Run the gameplay tests (movement, shields, weapons, rounds, maps and a full bot match):

```bash
npm test
```

Play it in a browser at http://localhost:5173 (add `?debug` for the state overlay):

```bash
npx github:Visual-Zone-Development/pushplay-kit dev
```

Run what the build runs: it builds the game and plays it headlessly with a controller, keyboard, mouse and touch. It must pass before pushing.

```bash
npx github:Visual-Zone-Development/pushplay-kit check
```

In a cloud session with a preinstalled Chromium, point the check at it:

```bash
KIT_BROWSER=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome npx github:Visual-Zone-Development/pushplay-kit check
```

Pushing builds and checks every branch. **The default branch also publishes to PushPlay.**

## Map art

The maps' look is baked in headless Blender from the same floor plans the game uses (needs `pip install bpy`, Pillow and numpy):

```bash
python -I tools/blender/bake_map.py bastion --size 2048 --samples 256
```

```bash
python3 -I -c "from PIL import Image; Image.open('assets/maps/bastion_lightmap.ppm').save('assets/maps/bastion_lightmap.webp', quality=90)" && rm assets/maps/bastion_lightmap.ppm
```

Each map's look (its sky, haze, tints, far skyline and the light it is baked under) is in `concept/maps/themes.json`; [STYLE.md](STYLE.md) describes them. `npm test` fails if a plan, or the light in a map's theme, changed since its map was baked. A bake takes about 15 minutes on four cores; add `--size 1024 --samples 48 --out <folder>` for a 40-second trial. Panel textures come from `python3 -I tools/make_panels.py`, and the environment map from `node tools/make_env.mjs <in.hdr> assets/env/<name>.env`.

## Layout
| Path | What |
|---|---|
| `src/game.js`, `src/controls.js` | Setup, the screen flow and the frame loop; extra keys, mouse look and rumble |
| `src/core/` | The rules, pure and tested in `tests/`: the host's `Sim` (rounds, damage, bots, pickups, grenades, and Practice's `LocalSession`), `Soldier`, `Body`, `Vitals`, `Arsenal`, `Grenade`, `Match`, `BotBrain`, melee, pings, aim assist, medals, the network keys (`wire.js`) and every gameplay number (`tuning.js`) |
| `src/match/` | This copy's side of a match: your soldier (`LocalPlayer`), reactions to the host's events, other players' shots and steps, the camera and death cam, HUD feedback |
| `src/render/` | Babylon.js: the `World` and its pieces (map, soldiers, your arms and gun, tracers, grenades, title shot), effects, the look (light, baked maps, post-processing, the Graphics setting), models and Havok ragdolls |
| `src/hud/`, `src/sound/`, `src/screens/` | The visor HUD (a file per piece), sound (a mixer and an event table), and the menus, results and Play online screens |
| `assets/maps/`, `assets/textures/`, `assets/env/`, `assets/hud/` | Baked map models and lightmaps, panel and effect textures, the environment map, HUD weapon icons (`tools/make_vfx.py`, `tools/blender/icons.py`) |
| `src/input.js`, `menu.js`, `fit.js`, `audio.js`, `save.js`, `settings.js`, `prompts.js`, `touch.js`, `net.js`, `lobby.js` | PushPlay runtime files. Don't edit them; update them with the kit's `update-runtime` |
| `concept/` | Concept art, map plans, HUD mockups, announcer lines. Not shipped (Vite only bundles what `src/` imports) |
| `assets/models/` | The soldier and guns as GLB (from Meshy, processed in Blender). `raw/` holds Meshy's downloads and isn't committed |
| `tools/meshy.mjs`, `tools/blender/` | The model pipeline: generate with Meshy (costs credits), then process headless in Blender. `fp_arms.py` bakes the first-person arms from the soldier; `grips.py` renders where hands go on each gun |
| `art/` | Library cover and banner |
