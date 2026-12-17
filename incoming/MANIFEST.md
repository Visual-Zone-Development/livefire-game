# Incoming assets

Raw source assets for a cloud agent to process. **Not in the repo:** the files are gitignored (their licences don't allow publishing them raw); this list says what each one is and where it comes from, so they can be fetched again and put here to rebuild.

**Status (18 Nov 2026):** the Sonniss picks are cut into the game by `tools/cut_sfx.sh` (see CREDITS.md). The Mixamo clips are **not used**: retargeted onto the Meshy soldier, their two-handed, bladed rifle stance clashed with the soldier's one-handed hold, so the upper-body actions came from Meshy's library on the soldier's own rig instead (`tools/blender/actions.py`).

## Mixamo animations (`mixamo/`)

Character: **Y Bot** (Mixamo's default; nothing uploaded). Every clip: FBX Binary (.fbx), **Without Skin**, 30 fps, keyframe reduction none, "In Place" ticked wherever Mixamo offered it. The exception is `ybot_tpose.fbx`, exported **With Skin** as the rig reference (its meshes are `Alpha_Surface` / `Alpha_Joints`, which is Y Bot).

| Save name | Mixamo animation (name: description) | In Place | Notes |
|---|---|---|---|
| rifle_idle | Rifle Idle: "Two Hand Rifle Idle" | not offered | |
| rifle_fire | Firing Rifle: "Firing A Rifle While Standing" | not offered | Single shot, 9 frames |
| rifle_reload | Reloading: "Reloading Rifle While Standing" | yes | |
| rifle_run | Rifle Run: "Running With Rifle Aimed" | yes | |
| rifle_sprint | Sprint Forward: "Rifle Sprint Forward" | yes | No clip named "Rifle Sprint"; this is the rifle sprint from the 8-way pack |
| rifle_draw | Rifle Pull Out: "Pulling Out Rifle" | not offered | Substitute for "Draw Rifle" / "Equip" |
| pistol_idle | Pistol Idle: "Ready Alert Two Hand Pistol Grip" | yes | |
| pistol_fire | Shooting Gun: "Shooting Handgun" | not offered | No "Pistol Shoot"; this is the standing handgun shot |
| pistol_reload | Reloading: "Gun Reload While Walking" | yes | **Substitute.** Mixamo has no pistol reload; this is a generic gun reload, probably rifle-shaped hands |
| pistol_draw | Pistol Aim: "Pistol Aim To Holster Idle" | not offered | **Substitute.** No pistol draw exists; this is a holster, so play it in reverse for a draw |
| grenade_throw | Toss Grenade: "Throwing Something Holding Rifle Aimed" | yes | Standing throw with the rifle held; the other grenade throws are kneeling, prone, crouched, walking or running |
| melee | Rifle Punch: "Advancing And Punching With Butt Of A Rifle" | not offered | Rifle-butt strike |
| hit_react | Hit Reaction: "Hit Reaction While Holding A Rifle" | not offered | |
| ybot_tpose | T-Pose: "Standard T-Pose" | not offered | **With Skin** (the only one) |

## Sonniss sound effects (`audio/`)

Source: Sonniss GDC 2024 Game Audio Bundle (`Sonniss.com-GDC2024-GameAudioBundle1of9.zip` to `9of9.zip`). Original filenames are kept. The library column is the folder inside the zip. Files are WAV, mostly 24-bit 96 kHz (some 48 or 192 kHz, a few 32-bit), so they'll want resampling and compressing for the web. Total 141 MB in 53 files, the largest 9.6 MB, so nothing was converted to FLAC.

| Category | File | Sonniss library | Duration | Size |
|---|---|---|---|---|
| guns | Bluezone_BC0295_sci_fi_weapon_cannon_shot_002.wav | BluezoneCorp - Sci Fi Weapon | 1.0 s | 0.6 MB |
| guns | Bluezone_BC0295_sci_fi_weapon_gun_shot_008.wav | BluezoneCorp - Sci Fi Weapon | 1.0 s | 0.5 MB |
| guns | Bluezone_BC0296_steampunk_weapon_cannon_shot_013_02.wav | BluezoneCorp - Steampunk Weapon And Textures | 4.4 s | 2.4 MB |
| guns | Bluezone_BC0296_steampunk_weapon_gun_shot_026_02.wav | BluezoneCorp - Steampunk Weapon And Textures | 2.0 s | 1.1 MB |
| guns | Droid-Weapons_10.wav | Unreal SFX - Battle Droid | 3.8 s | 2.1 MB |
| guns | GUNRif_SVD Dragunov 7.62×54R DESIGNED Single Shot Core Long_DRCA_DRAG_Stereo_05.wav | Dramatic Cat - SVD Dragunov | 2.6 s | 0.9 MB |
| guns | Laser_Beam_004.wav | Doex Studio - 90s Anime SFX Pack | 8.4 s | 4.6 MB |
| guns | MP5 9mm - FIRING - Large Hall - Bursts - 1m Side - MKH8060.wav | Pole Position - The Indoor Gun Acoustics 2 Library | 12.6 s | 7.6 MB |
| guns | SCIWeap_Flyby Plasma J 01_RSCPC_SFEW.wav | Rescopic Sound - Sci-Fi Energy Weapons | 2.6 s | 1.5 MB |
| guns | SCIWeap_Shot Pulse YR 05_RSCPC_SFEW.wav | Rescopic Sound - Sci-Fi Energy Weapons | 1.4 s | 0.9 MB |
| mech | Bluezone_BC0296_steampunk_weapon_mechanism_texture_007.wav | BluezoneCorp - Steampunk Weapon And Textures | 0.3 s | 0.2 MB |
| mech | Bluezone_BC0301_tiny_gears_small_mechanism_click_003.wav | BluezoneCorp - Tiny Gears - Small Mechanism | 0.1 s | 0.0 MB |
| mech | GUNMech_Saiga 12 Cal.12 SOURCE Chamber Eject Bullet_DRCA_SG12_MKH416.wav | Dramatic Cat - Saiga-12 | 5.5 s | 1.8 MB |
| mech | SCIWeap_Reload Compact O 01_RSCPC_SFEW.wav | Rescopic Sound - Sci-Fi Energy Weapons | 1.8 s | 1.1 MB |
| mech | Smith & Wesson 60 - VAR SFX - Open Close Revovler with Shells - XY - RSM191.wav | Pole Position - Smith & Wesson .38 Chiefs Special Model 60 | 9.5 s | 5.7 MB |
| mech | SPAS-12 - VAR SFX - Pump Action Fast - Close - MS - MKH418s.wav | Pole Position - Franchi SPAS-12 Combat Shotgun | 13.4 s | 7.7 MB |
| impacts | Bluezone_BC0297_stone_impact_015.wav | BluezoneCorp - Stone Impact | 1.6 s | 0.9 MB |
| impacts | Bluezone_BC0297_stone_impact_steel_bar_01_010.wav | BluezoneCorp - Stone Impact | 0.8 s | 0.4 MB |
| impacts | FGHTImpt_Fight Combo x4_RogueWaves_AnimeStudio.wav | Rogue Waves - Anime Studio | 1.1 s | 0.6 MB |
| impacts | Iron - Thick - HIT - Hammer.wav | Pole Position - The Metal Hit Sweeteners Library | 12.8 s | 7.9 MB |
| impacts | MECHMisc_Ricochet Hits 01_JSE_SG.wav | Justsoundeffects - Steampunk Gadgets | 9.6 s | 5.3 MB |
| impacts | METLImpt_Metal Impact-03_MWSFX_TM.wav | Mechanical Wave - Torturing Metal | 1.5 s | 5.8 MB |
| impacts | Noise_Punch_006.wav | Doex Studio - 90s Anime SFX Pack | 2.1 s | 1.1 MB |
| impacts | WEAPAxe_Long Two-Handed Axe Flesh Hit_JSE_MW.wav | Justsoundeffects - Melee Weapons | 12.0 s | 6.6 MB |
| explosions | Bluezone_BC0296_steampunk_weapon_flare_shot_explosion_003.wav | BluezoneCorp - Steampunk Weapon And Textures | 2.3 s | 1.3 MB |
| explosions | DESTRCrsh_Designed Car Explosion With Metal Breaking And Glass Shattering  06_DDUMAIS_NONE.wav | DavidDumais - Explosion SFX Pack | 5.1 s | 3.3 MB |
| explosions | EXPLReal_Medium Realistic Explosion 15_DDUMAIS_NONE.wav | DavidDumais - Explosion SFX Pack | 2.4 s | 1.8 MB |
| explosions | RPG - FIRING AND IMPACT - Through Car Roof Hit Metal - XY - MKH8040.wav | Pole Position - The Warfare 2 Library | 3.7 s | 2.5 MB |
| shields | Bluezone_BC0292_alien_tripod_debris_glass_falling_003.wav | BluezoneCorp - Alien Tripod | 1.5 s | 0.8 MB |
| shields | Bluezone_BC0299_electricity_surge_discharge_electrical_arc_crackling_002_01.wav | BluezoneCorp - High Voltage | 3.5 s | 1.9 MB |
| shields | DSGNMisc_Charge Down Classic 1_RogueWaves_AnimeStudio.wav | Rogue Waves - Anime Studio | 2.5 s | 1.4 MB |
| shields | ELECEmf_Electromagnetic66_InMotionAudio_Electromagnesis Samples Volume 1.wav | InMotionAudio - Electromagnesis | 7.4 s | 4.1 MB |
| shields | GLASBrk_Glass Break Hit_04_MWSFX_GL.wav | Mechanical Wave - Glass | 1.2 s | 6.0 MB |
| shields | SCIMisc_Zap Short 14_RSCPC_PX.wav | Rescopic Sound - Parallax | 2.1 s | 1.3 MB |
| movement | CREAMisc_Heavy Mechanical Footsteps 03_DDUMAIS_MCSFX.wav | DavidDumais - Robotic Creatures Sound FX | 8.9 s | 8.5 MB |
| movement | FOLYMisc_PlasticFaceShield_Movement04_InMotionAudio_MaskFoley.wav | InMotionAudio - Mask Foley | 8.1 s | 4.5 MB |
| movement | OBJPack_Big Cardboard Box Impact_ 02_MWSFX_CDAP.wav | Mechanical Wave - Cardboard and Paper | 0.7 s | 0.5 MB |
| movement | OBJPack_Big Cardboard Box Slide_ 04_MWSFX_CDAP.wav | Mechanical Wave - Cardboard and Paper | 2.5 s | 1.8 MB |
| movement | SBvfe2_Medium Rock Dropping 011.wav | Sonic Bat - Videogame Foley Essentials Vol. II | 0.6 s | 0.4 MB |
| movement | VEHAtv-Stereo02_Accessories Compartment Foley Various 07_DDUMAIS_ATV ARCTIC CAT 650 H1.wav | DavidDumais - ATV Arctic Cat 650 H1 | 1.2 s | 0.7 MB |
| movement | WHOOSH PASS SF LOW.wav | Chupapsound - Essential Scifi | 3.8 s | 1.1 MB |
| movement | WHSH_Airy-Whoosh Wind Gust 11_RSCPC_DW.wav | Rescopic Sound - Distinct Whooshes | 4.5 s | 2.6 MB |
| movement | WHSH_Pure SciFi-Whoosh Fast 03_RSCPC_DW.wav | Rescopic Sound - Distinct Whooshes | 1.8 s | 1.1 MB |
| movement | WHSH_Sci-Fi Heavy Whoosh_MWSFX_CF 29.wav | Mechanical Wave - Cinematic Feel | 6.3 s | 8.8 MB |
| ui | Bluezone_BC0303_futuristic_user_interface_alert_003.wav | BluezoneCorp - Futuristic User Interface | 2.1 s | 1.1 MB |
| ui | Bluezone_BC0303_futuristic_user_interface_high_tech_beep_038.wav | BluezoneCorp - Futuristic User Interface | 0.1 s | 0.0 MB |
| ui | UI_Noisy_Impact_09.wav | Doex Studio - Qantum UI | 0.8 s | 0.4 MB |
| ui | UIAlert_Confirm Middle 12_RSCPC_USIN.wav | Rescopic Sound - User Interaction | 1.0 s | 0.7 MB |
| ui | UIClick_Select Middle 29_RSCPC_USIN.wav | Rescopic Sound - User Interaction | 0.6 s | 0.4 MB |
| ui | UIClick_UI Click 33_CB Sounddesign_ACTIVATION2.wav | CB Sounddesign - Activation 2 | 0.1 s | 0.0 MB |
| music | MUS026.wav | TheWorkRoom Audio Post - Music Spill | 35.8 s | 10.1 MB |
| music | MUSCStngr_Open String Dive Bomb Down, Whammy bar, Low_RogueWaves_MetalTensions_13.wav | Rogue Waves - Metal Tensions | 15.1 s | 4.2 MB |
| music | UBL_Lo-Tech_70_one_shot_key_Amin.wav | Used Bin Loops - Lo-Tech Premium Degraded Tape FX | 6.9 s | 1.9 MB |

### Added 18 Nov 2026: real gunshots (3 s excerpts of long takes, around the shot used; cut by `tools/cut_sfx.sh`)

| Category | File | Sonniss library | Used for |
|---|---|---|---|
| guns | Desert Eagle - FIRING - Take 1 - 4m Left - CSS5 (shot 2).wav | Pole Position - Desert Eagle .44 | Sidearm (from 9.5 s of the take) |
| guns | AK5 7,62mm - FIRING - Large Hall - Long Bursts - 3m Behind Left - MS Decoded - MKH418S (burst end).wav | Pole Position - The Indoor Gun Acoustics 2 Library | Carbine (last shot of a burst, from 4.75 s) |
| guns | GUNShotg_Saiga 12 Cal.12 SOURCE Single Shots 1m Side MKH8040_DRCA_SG12_MONO (shot 4).wav | Dramatic Cat - Saiga-12 | Scattergun (from 19.85 s) |
| guns | Lynx 50 - FIRING - Take 2 - 4m Left - CSS5 (shot 1).wav | Pole Position - Lynx 50 Cal Sniper Rifle | Longshot (from 8.5 s) |

## Free CC0 recordings (`free/`, added 13 Dec 2026, layered by `tools/free_sfx.py`)

All CC0, from OpenGameArt. Unpack each download into the folder named, keeping the file names the archive has.

| Folder | Pack | Download | Files used |
|---|---|---|---|
| `hits/` | [37 hits/punches](https://opengameart.org/content/37-hitspunches) (Independent.nu) | `independent_nu_ljudbank-hits_and_punches.7z` | `hit34.mp3.flac`, `hit22.mp3.flac` |
| `medieval/` | [Medieval sound effects - Weapon Textures](https://opengameart.org/content/medieval-sound-effects-weapon-textures) (medicinestorm) | `medieval_sfx_textures_1_of_2.7z`, `medieval_sfx_textures_2_of_2.7z` | `Spear Swing.wav`, `Crossbow Bolt Passby.wav` |
| `steps/` | [Metal footsteps on concrete](https://opengameart.org/content/metal-footsteps-on-concrete) (Thimras) | `metal_steps_48k24b.7z` | `metal_steps_03` … `metal_steps_23` (`.wav`) |
| `owlish/` | [Sound Effects Pack](https://opengameart.org/content/sound-effects-pack) (OwlishMedia) | `Owlish Media Sound Effects.zip` | `hard-footstep1.wav`, `hit.wav`, `scrape3.wav` |
| `sfx100/` | [100 CC0 SFX #2](https://opengameart.org/content/100-cc0-sfx-2) (rubberduck) | `sfx_100_v2.zip` | `sfx100v2_metal_01`…`06`, `sfx100v2_stones_01`…`03` (`.ogg`) |
| `firearms/` | [The Free Firearm Sound Library](https://opengameart.org/content/the-free-firearm-sound-library) | `Prepared SFX Library.7z` | `D_24P.wav`, `C_31P.wav`, `G_20P.wav` (single shots from mid distance) |

## Missing or weak

The GDC 2024 bundle only includes a sample of each library. What it doesn't cover:

- **Real gunshots (pistol, shotgun, sniper, rifle one-shots):** the bundle's real-gun recordings (Colt Python, Glock 17, Dan Wesson, S&W 60, SPAS-12, Lynx .50, Saiga-12 designed) are all long multi-shot takes of 21 to 68 s, so the 15 s rule excluded them. The only short real shots are the designed Dragunov shot and an MP5 burst. They could be cut into one-shots if those long takes are wanted. Gun tails: none separate.
- **Magazine in/out and bolt:** only in long takes (Desert Eagle mag in and out 26 s, Dragunov mag insert 17 s, Colt loading 22 s, Lynx shell ejects 26 s), so they were skipped. Mech has a chamber eject, pump, revolver open/close, a sci-fi reload and small clicks. No dry fire.
- **Footsteps on concrete or metal, jump, land:** none in the bundle. Movement uses substitutes: heavy mechanical (robot) footsteps, cardboard box impact and rock drop for landing, cardboard slide for sliding, mask/face-shield and ATV-compartment foley for gear rattle, whooshes for jetpack/thrust.
- **Bullet impacts on concrete, flesh/body hits:** stone impacts, metal hits and a ricochet stand in for bullet impacts; the axe flesh hit, fight combo and anime punch stand in for body hits.
- **Energy shield / force field:** no designed shield hits. Substitutes are an electric arc, a sci-fi zap, an electromagnetic hum, a power-down and glass breaks. Since 2026-12-09 the game uses none of them (owner: "more war like, less like a computer"): `tools/shield_sfx.py` layers its shield sounds from a steel-bar impact, a ricochet, the RPG car-roof hit, an explosion tail, the anime punch (low-passed into a heartbeat), a weapon mechanism and the SPAS-12 pump.
- **Hit marker / notification UI:** "UI_Noisy_Impact_09" and "futuristic_user_interface_alert_003" are the closest matches.
- **Music:** "Music Spill" (MUS026) is a 36 s music cue; the other two are short stingers. No menu loop.
