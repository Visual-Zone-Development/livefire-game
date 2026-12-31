# Livefire concept art

Concept sheets for [Livefire](../DESIGN.md), made to hand straight on to Meshy (3D models) and Blender (blockout and clean-up). Everything here is reference only and is not shipped.

## What's here
| File | What it is | Next step |
|---|---|---|
| `soldier-sheet.png` | Front, side and back of the first (white-armoured) soldier in an A-pose | Replaced by the Breacher |
| `soldier-teams.png` | Red (amber visor) and Blue (cyan visor) front views | Reference for the team-colour mask |
| `meshy/soldier-front.png`, `-side.png`, `-back.png` | The sheet cut into one square image per view | Meshy multi-image to 3D |
| `soldier2-vanguard.png`, `soldier2-recon.png`, `soldier2-breacher.png` | Three military directions in full team-colour armour (heavy, lean, mid-weight) | **Breacher chosen** (17 Nov 2026), and again on 2026-12-10 |
| `soldier2-teams.png` | The Breacher in Red and Blue | Team-colour reference |
| `meshy/soldier2-front.png`, `-side.png`, `-back.png` | The Breacher sheet, one square image per view (cut by background gaps) | Meshy: `node tools/meshy.mjs soldier --name soldier2`, then `process.py soldier --from soldier2` |
| `soldier4-sheet.png`, `soldier4-teams.png`, `meshy/soldier4-front.png`, `-side.png`, `-back.png` | The key art's soldier with a team-colour shell and off-white accents (owner approved, 2026-12-05; the soldier from 0.23.0 to 0.45.0, replaced by the Breacher again), and its three views | Meshy: `node tools/meshy.mjs soldier --name soldier4 --dense`, then `remesh --name soldier4` |
| `weapon-smg.png`, `weapon-sidearm.png` | The starting pair: plain white and graphite | Meshy image to 3D |
| `weapon-carbine.png`, `weapon-scattergun.png`, `weapon-longshot.png` | Pickups, each with a gold band | Meshy image to 3D |
| `weapons4/` | Concepts for new guns (2026-12-26). Built since: the Ranger (a marksman rifle; the owner picked look A) and the Anvil (support gun), now `guns/ranger.json` and `guns/anvil.json`. Not picked: the Ranger's looks B and C, the Thumper (bouncing-grenade launcher), Breaker (shield popper) and the Lance. `*_hero` and `*_side` are renders, `*_hands` is the model in the running game's first-person view. Drawn in code at no cost: `concepts.py` holds the parts, `shoot.py` renders them | Start the chosen gun's `concept/guns/<code>.json` from its parts, then the build-a-gun skill |
| `equipment.png` | Frag, the Core, an ammo cache and a weapon pad | Meshy, one object at a time (crop first) |
| `map-kit.png` | Modular blockout pieces | Model by hand in Blender: they're simple boxes |
| `maps/bastion.svg`, `maps/circuit.svg`, `maps/atrium.svg`, `maps/drillyard.svg`, `maps/grid.svg` | **Exact floor plans** with a 1 m grid, heights, spawns, goals, pads and the mirror axes | The source of truth for the blockout |
| `maps/bastion.json`, `maps/circuit.json`, `maps/atrium.json`, `maps/drillyard.json`, `maps/grid.json` | The same plans as data: every box, ramp and point | `maps/blender_blockout.py` builds them in Blender |
| `map-bastion-overview.png`, `map-grid-overview.png` | Mood renders of each map | Mood only. These don't match the plans exactly |
| `keyart.png` | A Red player sliding past the Core under fire | Mood, future cover art |
| `fp-view.png` | First-person view holding the SMG | Arms and gun look, and the background for the HUD mockups |
| `hud-style-combat.png`, `hud-style-shieldbreak.png` | Visor-HUD mood frames, with no text | Look and feel for [HUD.md](../HUD.md) |
| `hud/index.html` and `hud/hud-*.png` | The real HUD mockups for six states, drawn in HTML | Build reference: `?state=combat`, `shieldbreak`, `lastalive`, `roundstart`, `spectating`, `roundwon` |
| `audio/announcer/*.ogg` | 13 announcer test lines | Tone reference for [SOUND.md](../SOUND.md) |

## Models made from these sheets
The pipeline below has been automated, and the soldier and guns are built. They're in `assets/models/`, made by `tools/meshy.mjs` and `tools/blender/process.py`; see CREDITS.md. The notes below are still what those scripts follow.

## Handing off to Meshy
- **Soldier:**
  - Use **multi-image to 3D** with `meshy/soldier-front.png`, `soldier-side.png` and `soldier-back.png`.
  - The side view faces left, so tell Meshy it's the left side if it asks.
  - The sheet came back painted red rather than the neutral grey that was asked for. That's fine: team colour is applied with a mask (see Blender, below).
  - **Budget:** about **15k triangles**, with a **5k LOD** for distance. These match the Vantage Warden's budgets, which run fine on Steam Deck.
  - **Textures:** 1024 px.
  - **Rig:** keep the A-pose and use auto-rig. Animations needed: idle (aim ready), run, run back, strafe left / right, crouch walk, sprint, jump, land, slide, clamber, melee, throw, hit, death front / back.
- **Weapons:**
  - Use **image to 3D**, one sheet each, using the side view (the top half of the sheet).
  - **Budget:** about 3–5k triangles each (Longshot up to 6k).
  - **Gold band:** keep it as its own material, so the pickup highlight can be driven in code.
- **Equipment:** crop each object out of `equipment.png` first. The frag and the pad are simple enough to model by hand.

## Handing off to Blender
- **Scale:** 1 unit = 1 m.
  - Soldier height 1.8 m, eye height 1.62 m, crouch 1.15 m.
  - Weapons at real-world size for a 1.8 m soldier.
- **Pivots:**
  - characters: between the feet
  - weapons: at the grip
  - map pieces: bottom centre
- **Names:** `kb_<thing>_<variant>`, e.g. `kb_soldier_lod0`, `kb_weapon_carbine`, `kb_wall_4m`.
- **Team colour:** paint a `soldier_teammask.png` that marks the team-colour areas (shoulders, forearms, helmet stripe, chest light, visor). The game recolours those texels per team, the same approach as Vantage's `warden_teammask.png`. Red visors are amber and blue visors are cyan.
- **Maps:**
  - Open `maps/blender_blockout.py` in Blender's Scripting tab, set `MAP = 'bastion'` or `'grid'`, and run it. You get every box, ramp and point (spawns, goals, the Core, pads) as named objects to swap for kit pieces.
  - This script hasn't been run in Blender yet, so check the first build against the SVG plan.
- **Kit rules** (from [DESIGN.md](../DESIGN.md#maps)):
  - 1 m grid
  - walls in 2 m and 4 m modules
  - cover at 1.1 m (waist) and 2.4 m (head)
  - ramps no steeper than 1:2
  - clamberable ledges ≤ 2.2 m, non-clamberable ≥ 3 m
- **Export:** glTF binary (`.glb`), +Y up, with Apply Transforms on.

## Changing a map
Edit `maps/build_plans.py`. Each map is authored once, for the Red half, and then mirrored. The script **refuses to write a plan that isn't exactly symmetric**, which caught two doubled pieces while the plans were being drawn.

```bash
python3 -I concept/maps/build_plans.py
```

## Re-rendering the HUD mockups

```bash
node concept/hud/render.mjs
```

## Regenerating art (this costs money)
`generate.mjs` reads `prompts.json` (one shared style contract, reusable clauses, and one line per asset) and `audio/announcer-lines.json`.
- **Skips existing files:** it only generates files that don't exist yet. Pass `--force` with asset ids to redo particular ones.
- **Reference images:** an asset with `"ref": ["keyart.png"]` is made with OpenAI's edits endpoint, which looks at those files in this folder (the `soldier4-*` sheets are the key art's soldier with its colours swapped). Each reference adds about $0.02.
- **No surprise spending:** it always prints an estimate, and it won't spend unless `--approve <$>` covers that estimate. An agent must get the owner's agreement to the amount first.

```bash
node concept/generate.mjs images --dry
```

```bash
NODE_USE_ENV_PROXY=1 node concept/generate.mjs images soldier-sheet --force --approve 0.08
```

**Safety filter note:** OpenAI refused the first weapon prompts, which read like real-firearm technical sheets (side plus top view, with mechanical terms). They went through once worded as stylised, clearly fictional sci-fi blaster props. Keep that wording for new weapons. The two power weapons' sheets (`weapons3/*` in `prompts.json`, 2026-12-08) were refused even so (`illicit`: a "rocket launcher" and a "rail rifle"), and the owner chose to go without them: their models are built from parts lists and scored against STYLE.md and the `weapons2/scifi` family sheet instead. No image was made, so nothing was billed. Run the script with `NODE_USE_ENV_PROXY=1` in a cloud session, or Node's fetch can't reach OpenAI through the proxy (`ENOTFOUND`).

## Credits
| Files | Source | Licence |
|---|---|---|
| `*.png` in this folder | Generated with OpenAI `gpt-image-2.5-sunburst` (medium) from `prompts.json`, 17 Nov 2026, on the owner's account | Owner's generated asset, under OpenAI's terms |
| `audio/announcer/*.ogg` | Generated with OpenAI `gpt-4o-mini-tts` (voice "cedar", the most animated of four auditioned voices) from `audio/announcer-lines.json` | AI-generated voice. It must be disclosed as AI-generated if it ships |
| `hud/fonts/*` | Rajdhani by Indian Type Foundry, from `@fontsource/rajdhani` | SIL Open Font License 1.1 (`hud/fonts/OFL.txt`) |
| `maps/*`, `hud/*.html`, `meshy/*` | Made in this repo (plans and mockups drawn in code; Meshy crops cut from `soldier-sheet.png`) | Owner's |
