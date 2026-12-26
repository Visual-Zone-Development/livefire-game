---
name: build-a-gun
description: Build or rebuild one of Livefire's guns to the Hammer's standard. Covers the model built in Blender from a parts list with its moving parts as separate nodes, the first-person gloves with finger bones and blended finger poses, and the gun's own first-person reload written as key poses, with its sound beats. Each is judged by a critic from renders and a strip of reload frames until it scores 8/10. Use for "make the Lance", "rebuild the SMG / Sidearm / Carbine / Scattergun / Longshot", "the reload looks cheap", "the hands look wrong / fingers", "add a moving part", "a new finger pose", "tune a reload". Not for gameplay numbers (WEAPONS in tuning.js) or the third-person soldier.
---

# Build a gun

How the Hammer went from nothing to 8/10, in the order to repeat it for the Lance and for the five guns
being rebuilt. Read STYLE.md's "Guns built from parts" and the review table first, and DESIGN.md's row
for the gun: its numbers stand, and a clip is fitted to them, never the other way round.

The three parts, and where each one lives:

| Part | Source of truth | Built or read by | Checked by |
|---|---|---|---|
| The model | `concept/guns/<code>.json` | `tools/blender/gun_build.py` → `assets/models/gun_<code>.glb` | `tests/gun-build.test.mjs` |
| The hands | `POSES` in `tools/blender/fp_arms.py` | `fp_arms.py` → `fp_arm_{right,left}.glb`; blended by `src/render/finger-poses.js` | `tests/finger-poses.test.mjs` |
| The reload | `FP_CLIPS` in `src/render/fp-clips.js` | `src/render/viewmodel.js` (`#poseParts`, `#placeLeftHand`), `src/match/camera.js` (beats) | `tests/fp-clips.test.mjs` |

## 1. The model: numbers before geometry

1. **Reference.** A concept sheet of the gun (`concept/generate.mjs`: run `--dry` first, the owner approves
   the cost) or, for a rebuild, renders of the shipped `weapon_<code>.glb` from the side, top and front, so
   the silhouette carries over. Write the gun's sizes in metres before any part.
2. **The parts list**, `concept/guns/<code>.json` (the format is at the top of `gun_build.py`):
   - Axes: the muzzle toward -Y, up +Z, +X **the gun's right**. The builder mirrors x as it reads, so the list
     says right for right. The game point is `(x, z, -y)`.
   - **Every part that moves in an animation is its own node** (`nodes`, each with a pivot `at`; `"parent"`
     nests one in another, as the Hammer's `handle` hangs off its `clip`). A part joins a node with
     `"node"`. Decide the reload before the parts: what the hand takes hold of, and what turns, slides
     or comes out, must be a node of its own, with its pivot where it turns.
   - **Points** (`grip`, `fore`, `mag`, `sight`, `muzzle`, `butt`) are empties the game reads. `GRIPS[code]` in
     `tuning.js` must equal them; the test fails while they differ.
   - The accent stripe is the `stripe` material, found by name, not colour. Put it where the player
     looks down the gun (the upper edges) and **on whatever the hand grabs in the reload**, so a black glove on
     a black part still reads (the Hammer's pull bar).
   - Finish per STYLE.md: olive-black composite body, chamfered long edges (`chamfer`), satin gunmetal
     metalwork clearly lighter than the black polymer, near-black only for seams, bezels and bores. Bores
     are `cut` right through, so you see into them. Budget about 14,000 triangles for a power weapon.
3. **Build and look:** `python -I tools/blender/gun_build.py <code> --render <dir>` (it needs `pip install bpy`).
   Add the code to `BUILT` in `tests/gun-build.test.mjs` and in `src/render/models.js`.
4. **Critic to 8** (the kit's model-asset critic brief): a fresh subagent that didn't build it scores the
   renders against the reference and STYLE.md and lists the worst faults. Fix the worst, re-render, and
   score again. Record each round in STYLE.md's review table.
5. **In the game:** set `GRIPS[code].hip` so the gun comes in from the bottom-right edge with its left side
   showing, and check the hip and zoomed views under `?debug` (`__vm.inspect`, `__vm.tables.GRIPS`).

## 2. The hands: finger bones and named poses

The gloves are a CC0 rig's hands ("fps arms (rigged only)", OpenGameArt, mesh from MakeHuman: download the
.7z, extract the FBX, pass its path) grafted onto the soldier's own forearm and upper arm, with all 20 finger
bones a hand kept. `blender -b -P tools/blender/fp_arms.py -- "<FPS ARMS RIG 1.fbx>" [--render dir]`.

- Each pose is a curl per finger joint, in degrees, in `POSES`. They are written as one-frame clips:
  - `grip` and `trigger` for the right hand;
  - `fore`, `open` and `grab` for the left hand.
- The game blends them by weight (`finger-poses.js`):
  - the right hand squeezes (`trigger`) for `FEEL.fingers.squeeze` after each shot;
  - the left hand runs `fore` → `open` → `grab` as `toMag` goes 0 → 1;
  - `flat` lays it open to shove a part home.
- **A new hand shape for a reload** (a pinch, a palm push) means:
  - a new pose in `POSES`;
  - a weight in `handWeights` with a test;
  - re-running `fp_arms.py`.
- At rest, the blend must equal the old pose exactly (tested), so the hands never pop.
- Judge fingers with `LIGHT_GLOVE=1` on the strip tool (§4): a black glove on a black gun hides them.

## 3. The reload: key poses as data

A gun's own reload is an entry in `FP_CLIPS` (`fp-clips.js`):
- **Tracks.** It is a set of tracks of `[t, value]` keys over the reload's 0..1, so it stretches to `WEAPONS[code].reload`. Keys ease (smoothstep) and hold at the ends; `show` tracks step.
- **Fallback.** Guns without an entry fall back to the shared reload (`fpanim.js`).

| Group | Tracks | Meaning |
|---|---|---|
| `gun` | `yaw pitch roll drop side push` | the whole gun's move (rad, rig units) |
| `hand` | `toMag` | 0 on the fore-grip, 1 on the part being worked |
| | `grab` | where on that part, from `GRIPS.mag` |
| | `turn` | the hand's turn there |
| | `twist` | a turn about the gun's long axis, after `turn` |
| | `flat` | the palm opened |
| | `off` | extra moves |
| `parts` | `<node>: pos / rot / show` | offsets in the gun's own axes (x right, y up, z to the muzzle); `show` hides or shows a node |
| `beats` | `[[name, t], ...]` | sounds as t crosses each beat (`sound/events.js` `reloadBeat`; a new name needs its sound there) |

**The hand holds what it moves.** `handOff` is the `clip` node's `pos` plus `off`, so the hand can't drift off the part (name the held node `clip`, or generalise `reloadPose`).

**What made the Hammer's reload score 8, not 3.** Each of these was a critic fault first:
- **Keep the whole swap in view.** A reload whose swap happens below the screen reads as cheap. Tip the gun so the worked end sits low and **right of centre**, never over the crosshair, and hold the spent part up in view a beat before it drops.
- **The thing the hand works must face the camera.** The first latch was on the gun's far side, invisible. It became a twist-lock handle on the end facing you, which the hand turns a quarter turn (a part `rot` plus the hand's `twist`, at the same keys).
- **Unwind the gun's turns together.** When pitch returns before yaw, the gun stands upright mid-way.
- **No lunge.** `push` reaches 0 before the gun's final rise ends, or it comes at the camera.
- **Each beat lands on its motion.** `magOut` goes where the part starts to move, not after.
- **A shove reads as a shove:** an open palm (`flat` about 0.6), a kick of the gun forward (`push` and `pitch`), then a small bounce of the hand (`off`).
- **Show what changed:** ammo-driven parts (`rocketsShown`) leave as they're fired and come back with the fresh clip.
- **The hand shows past its own cuff.** Reaching up to the top of the gun, the forearm covers the hand. Turn the wrist in (`turn` about `[-0.5, 0.9, 0.3]` on the Anvil's cover) and keep the gun low, then check which side of the part the hand is on.
- **Spent and fresh look different.** Hide the rounds on the way out and show them on the way in, tied to the ammo (`beltShown`, the Ranger's `rounds` node), or it reads as the same magazine put back.
- Check the yaw sign on screen: positive yaw turns the muzzle right, so the rear swings left.

## 4. Judge it: strips and the critic

1. Start the dev server (`npx vite --port 5199`), then capture the strip:
   `node tools/reload-strip.mjs <dir>/<code> <code> [points]`. It holds the reload at each point
   (`__vm.freeze = { reload, ammo }`) on the Range and writes one 1280×800 frame per point. Use about 10
   points, and add ones at each beat.
2. Tune live: in the `?debug` console, `__vm.tables.FP_CLIPS.<code>.reload` is the live clip, so edit a track
   and watch the frozen frame change. Copy what works back into `fp-clips.js`.
3. Hand the strip to a fresh critic subagent with the gun's DESIGN row and this skill's §3 list. Score out of
   10, list faults by severity, fix the worst, and repeat until 8. The Hammer took 8 rounds (3 → 8). At 8
   with only small notes left, stop and let the owner judge the timing in play: stills can't show it.
4. Record the rounds in STYLE.md's review table, and new pitfalls in §3 above.

## 5. Tests and docs (the same change)

- `tests/fp-clips.test.mjs`:
  - the clip starts and ends at rest;
  - its beats are in order and each has a sound;
  - every node it moves exists in the parts list;
  - plus the gun's own promises (the part is held while it moves, it leaves and returns, the kick then the settle).
- `tests/gun-build.test.mjs` covers the build. `npm test` must pass, and so must the kit check (CLAUDE.md).
- Update STYLE.md (the review table and the asset notes), DESIGN.md (a changelog line), SOUND.md (the beats) and ARCHITECTURE.md if a module changed.

## Gotchas met so far

- **Quaternion order for a part's turn:** `qArc.multiplyToRef(p.rot, node.rotationQuaternion)`, the arc on top of the node's own rest turn. Babylon's `a.multiply(b)` applies b first.
- **Axes:** a part turned in the gun's axes must be converted into its node's own axes: `toGun · R · toLocal` (`#poseParts`), because the glTF root's mirror leaves a node's axes unlike the gun's.
- **Loading:** a gun's `onReady` can fire before `viewmodel.gun` is set, so find parts only when `!this.gun || g === this.gun`.
- **Editing the parts list:** change single lines. A script that rewrites the JSON reflows the whole list and buries the change.
- **Unreachable gun:** a new gun needs a pad on a map and on the Range in the same change, or nobody can try it.
