# Livefire: sound design

Sound in Livefire is **information**. Footsteps, directional gunfire and shield impacts complement the motion tracker. It's built from **designed samples**, not synthesis: Vantage's `sfx.js` synthesises everything from filtered noise and oscillators and only pans it in stereo, which sounds thin and hard to place. Livefire layers recorded and designed sounds, positions them in 3D, and changes them with the space around you.

**Status (0.5.0):** every event in the table below plays through `src/sound/sound.js`; what each one sounds like is in `src/sound/events.js`, built from the pieces in `src/sound/mixer.js`. Each sound is placed in 3D with HRTF and routed on the kit's buses. The announcer uses the real test takes, queued so lines never overlap (`src/core/announcer.js`: lines asked for together play in rank order, and one still waiting after 3 s is dropped). Most events now play **recorded samples** cut from the Sonniss GDC 2024 bundle (`incoming/audio/`, listed in `incoming/MANIFEST.md`) into `public/audio/sfx/`: the reload beats, shield break and zap, and explosion (cut by hand), and gunshots for all five weapons, dry fire, weapon swap, grenade bounce, the shield recharge, pickup, the pre-round countdown (a heavy low stone hit each second, rising a little in pitch, owner's call: no beeps), a soft click for the last 10 s of a round, the kill marker and menu clicks (cut by `tools/cut_sfx.sh`, which lists each source). The **Scattergun** (owner's call, 2026-11-20: it sounded like a punch): its Saiga take was a dry close-mic source, so it gets a low shelf, a little drive and a few slapback echoes in `tools/cut_sfx.sh` (none under 90 ms, which rang electronic), a slowed .50 under it for weight, and the deepest and longest thump and room tail of any gun. No pump or action click after it (owner's call: the sci-fi reload sounds rang electronic). Its hit thud no longer uses the melee punch. On the Shooting Range the dummies make no footsteps (their heavy steps across the hall sounded like gunfire). Each gunshot is a **real recording** (owner's call: real, and from 2026-11-19 with no sci-fi layer at all): an MP5 for the SMG, a Desert Eagle for the Sidearm, an AK5 for the Carbine, a Saiga-12 shotgun for the Scattergun and a Lynx .50 for the Longshot. Around it, through a gun bus (saturation into a fast compressor, so shots are loud and dense without clipping): a hard high crack, a falling sub thump, your own gun's action clicking just after and a dark room tail. The heavy guns get the deepest thump and longest tail; the SMG, at 15 shots a second, the lightest. A sampled event plays its synthesised placeholder until its clip has loaded. From 0.12.0 the hit markers (a short electric tick on shield, a dull metal knock on health, a glass break for the pop) are recorded too. From 0.15.2 (owner: the alarm and melee were too arcade and electronic) nothing you hear in a fight is a bare synth tone (a test holds it). **From 0.44.0 the shield sounds are armour taking rounds** (owner's picks 2026-12-09, from an options page: "more war like, less like a computer"; they replace the electrical arcing, glass and the beep), each layered from several recordings by `tools/shield_sfx.py`: a steel strike for a hit with a ricochet on some, a rocket striking metal for the break, a heartbeat for low shield and a heavy, fast one once it's gone, a mechanism winding as the recharge starts and a pump's "ka-chunk" when it's full (the table below); a health hit is a thud and two dull heartbeat thumps; the kill marker is its impact with a bright metal ting (a second for a headshot); zoom is the optic's mechanism and a click; the round stinger is a heavy low hit with a dark tail (a second, brighter hit for a win). **From 0.48.0 movement, melee and the near-miss cues are free public-domain recordings** (owner's picks 2026-12-13, from an options page), layered by `tools/free_sfx.py` from CC0 packs on OpenGameArt (`incoming/free/`, listed in `incoming/MANIFEST.md`): boots on metal for footsteps (eight takes, never the same one twice running), a boot pushing off for a jump, both boots and a thud for a landing, a real scrape for a slide; a heavy spear swing for a melee, a punch over a low thump for the blow and a crunch after it for a kill; fragments whizzing out of a blast and pattering down round it; a round passing within 2.5 m of your head whizzes past where it passes (`src/sound/cues.js` `nearMiss`); gunfire past 25 m fades into single shots recorded from mid distance with their real echo, all distant by 45 m (`farShare`, at most one every 0.09 s); and in Team Deathmatch your respawn counts 3, 2, 1 with the round start's hits, then a rush and your shield locking on as you're back (`respawnCount`, `spawnIn`). Still synthesised: death (a filtered-noise thump; grunts are on hold, owner 2026-12-13), and each event's stand-in for the moment before its samples load. The mixer checks cover and room geometry. Adaptive music and additional ducking remain planned.

## Combat mix

Automatic weapons have a short room tail and a distinct mechanical click between rounds. Incoming impacts pan with the damage arc while your heartbeat stays centred. The hit marker rises in pitch at 30% remaining enemy shield, then drops to a heavy clank on a break.

On phones, remote gunfire uses only the main recording once ten positioned voices are active. Distant gunfire leaves six of the 32 slots available for other cues. Close sounds within eight metres retain their existing exception. Your own gun and hit confirmations bypass the positioned voice budget.

## Sources and licences
- **Libraries:** royalty-free, commercial-use libraries only.
  - Sonniss "GDC Game Audio Bundle" packs (royalty-free, no attribution required)
  - CC0 sounds from Freesound and OpenGameArt
  - Kenney audio packs (CC0)
  - Our own Foley recordings
  Never use CC-BY-NC or "personal use" sounds.
- **Credits:** every file is listed in `assets/CREDITS.md` with its source and licence when it's added.
- **Editing:** sounds are edited and layered in a DAW (Reaper or similar), trimmed, normalised, and exported to `assets/sfx/` as **OGG Vorbis**, 48 kHz, quality 6. Short one-shots are mono, music is stereo.
- **Announcer:** the test lines in `concept/audio/announcer/` were generated with OpenAI text-to-speech. Any shipped AI voice must be disclosed as AI-generated in the credits and the store page.

## Weapon recipe
Every shot is assembled at runtime from layers, so the same gun sounds right up close, across the map and in the tunnel.

| Layer | Content | Who hears it |
|---|---|---|
| **Mech** | trigger, bolt, receiver clack | the shooter, and anyone within 6 m |
| **Body** | the shot itself: the transient and tone of the gun | everyone, positioned in 3D |
| **Sub** | 40–80 Hz punch | the shooter only (keeps your own gun weighty without muddying the mix) |
| **Tail** | three versions: close (< 15 m), mid (15–35 m), far (> 35 m), crossfaded by distance | everyone |
| **Room** | a short reflection matched to the shooter's zone: tunnel (tight, metallic), open (airy), catwalk (thin) | everyone |

- **Variation:** each layer has **3–5 round-robin variations**, picked without repeating the last one, plus **±3% pitch** and **±1 dB** randomisation.
- **Automatic fire:** the SMG uses a looped body layer while the trigger is held, with a separate tail on release. This avoids the machine-gun effect of the same sample repeated 15 times a second.
- **Reloads:** each step (mag out, mag in, charge) is its own sound, timed to the animation (the beats are `RELOAD_BEATS` in `src/render/fpanim.js`, or a gun's own in `src/render/fp-clips.js`: the Hammer's clip handle clicks as it unlocks, the clip comes out and goes in, and the handle locks; the Anvil's cover latch clicks, the box comes out and goes in, and the cover claps shut). A reload is audible to enemies within 10 m, which is a deliberate tell.
- **Empty:** a dry click.

Each weapon's character:

| Weapon | Body character | Tail |
|---|---|---|
| SMG | fast, papery, high-mid buzz | short |
| Sidearm | a hand cannon: a hard high crack over a deep sub thump, with a long tail | medium-heavy |
| Carbine | three tight, punchy cracks with a mid "thump" | medium, slapback |
| Ranger | one hard, dry crack with a short thump under it: heavier than the Carbine, far short of the Longshot | long, thin |
| Anvil | a heavy, slow chug, lower than the SMG's buzz | medium, low |
| Scattergun | heavy boom, no pump after it (owner's call, 2026-11-20) | long, low |
| Longshot | huge crack with an electric whine as it charges | very long, rolling |
| Hammer | a launch, not a bang: the .50 slowed right down under the Saiga for the shove out of the tube, a deep thump, no crack. The rocket's flyby whoosh and its blast are the frag's explosion, larger (still to come: a whoosh of its own) | very long, low |
| Frag | pin pull, metallic bounce (by surface), detonation thump with debris | long |

## Space
- **3D positioning:** every world sound goes through a Web Audio `PannerNode` with `panningModel: 'HRTF'` and an inverse-distance model, with a cap per sound. Vantage used stereo pan only, which can't place sounds behind or above you.
- **Cover** is checked when a shot, footstep, landing or explosion plays. A clear path to either side of a blocked source gives a 2.5 kHz cutoff and about 3 dB of attenuation. Solid cover gives a 900 Hz cutoff and about 6 dB of attenuation. Distant sources gradually lose treble.
- **Reflections** use two shared stereo impulse responses generated in `src/sound/acoustics.js`. The open response has a later, quieter return. Under cover, the first reflections arrive within 23 ms. The mixer checks the ceiling and four walls after 45 cm of listener movement, at most ten times per second on a map. Gunfire and explosions feed the reflections. Footsteps stay dry for direction finding.
- **Shield breaks** play at the selected effects volume without changing the world mix.

## Footsteps (core information)
- **Movement** layers a short gear rattle behind alternating recorded boots, with a low impact on sprints and a delayed settling sound after landing. Local boots have their own cadence, and are louder in a sprint than at a walk (0.055 against 0.035), so you hear yourself running. Surface-specific recordings remain planned.
- **Enemy footsteps:**

| Movement | Audible within |
|---|---|
| Walk | 18 m |
| Sprint | 28 m |
| Crouch | 6 m |
| Landing from above 1.5 m | 25 m |
| Slide | 20 m |

- **Mixing:** enemy footsteps sit about 3 dB above teammates' and are never ducked by the music.
- **Your own footsteps:** quieter, and drier.

## Shield and health audio
| Event | Sound | Notes |
|---|---|---|
| Hit on your shield (`hitShield`) | a round striking armour plate (`shield-hit`, a steel bar's strike), with the whine of it glancing off (`shield-ricochet`) on some hits, never two in a row | different from a health hit within 50 ms |
| Hit on your health | meaty thud plus a short muffled heartbeat | low-passed so it feels like it's hitting *you* |
| Your shield breaks | blown out (`shield-break`): a rocket striking a car roof with a short blast tail | the key "get out" cue |
| Low shield (≤ 30%) | a quiet heartbeat, lub-dub (`heartbeat`), every 0.6 s | stops when the shield is gone (the alarm takes over) or the recharge starts |
| Shield gone (`shieldAlarm`) | a heavy, fast heartbeat (`heartbeat-heavy`), every 0.5 s, the first 0.25 s after the break (owner's pick 2026-12-09; it replaces 2026-12-05's two-tone beep). The red edge of the visor pulses with it (HUD.md) | from the break until the recharge starts; stops on death and round end. What plays when is `alarmFor` in `src/sound/alarm.js` |
| Recharge starts (`recharge`) | a weapon mechanism winding, twice, rising | (not built: a stall and waver while you sprint) |
| Recharge complete (`rechargeDone`) | the plate locking home: a shotgun pump's "ka-chunk" (`recharge-lock`), the moment the shield is full | |
| Enemy shield breaks (`shieldBreak`, `mine`) | the same blast, positioned at their chest; when you broke it, heard loud out to 120 m with a quieter copy near you, so it never gets lost in the fight | confirms you broke them; it plays the moment your shot breaks it (DESIGN.md: hits shown as you fire) |
| Your hit lands on a shield (`shieldHit`) | the armour strike, with the ricochet on some hits, at their chest | heard where it lands, as in Halo |
| Your hit lands on a body (`fleshHit`) | a dull low thud plus the melee hit, at their chest | a broken shield sounds different at once |
| Local multikill | One delayed metal strike per frame at most, pitched up through four kills. | Simultaneous kills share the highest pitch earned. |
| Hit marker: shield / health / shield break / kill | a small, bright tick of metal (the armour strike pitched up) / meaty thwack / a heavy clank of armour and a low knock (the blast is the break above, not doubled) / sharp double ping (headshot kill adds a ring) | UI bus, never ducked |

## Mix
```mermaid
flowchart LR
  W[weapons] --> SFX
  P[player: own steps, breath, reload] --> SFX
  E[enemies: steps, shots] --> SFX
  WO[world: Core, pads, doors] --> SFX
  UI[ui: hit markers, menu] --> SFX
  V[voice: announcer] --> SFX
  SFX[kit sfx bus] --> M[master]
  MU[music: adaptive layers] --> MB[kit music bus] --> M
  SFX -. ducks .-> MB
  V -. ducks .-> W
```
- **Buses:** the sub-buses above feed the kit's `sfx` bus, so the Settings sliders still apply. A **Voice** slider is added in Settings for the announcer.
- **Voice limiting** (built 2026-12-09, `src/sound/voices.js`, numbers in `SOUND_LIMITS`): at most 32 positioned sounds at once. With the budget full, a new sound farther than 8 m away is dropped; nearer ones always play, and so do your own and the UI's, which aren't positioned. A sound holds its voice until it ends (end times, not `onended`). Past 25 m a sound is panned the cheap way (`equalpower`) instead of HRTF, which costs the audio thread far more.
- **Keeping the sound on** (`src/sound/keep-alive.js`, 2026-12-09): the kit mutes the game when the window loses focus and unmutes it when it comes back, but its pause can land after its resume (it waits a tick, and hidden pages' timers run late), which left the game silent. Each frame the game unmutes itself whenever the page is visible and focused and the launcher hasn't paused it. A stopped or interrupted audio context (a call, Siri, a headset switching) is restarted on any return to the page, any click or touch, and once a second while it stays stopped, so a controller player gets sound back too. `?debug` shows `__audio` (state, master gain, muted). The kit's own fix is a separate task for pushplay-kit.
- **Restart audio** (`src/sound/live-audio.js`, 2026-12-22): the button in Settings (on the pause menu until 0.61.0) moves the game to a fresh audio session. Suspending and resuming, all it did before, keeps the same output stream, and the owner's screenshot of a cutout showed the mix still playing with 454 gaps in what reached the speakers. Everything holds a `LiveAudio`, which stands in for the kit's audio; on a replacement `Sound` builds its mix, limiter, meters and announcer queue again, and the decoded sounds, volumes and mute carry over. A session that isn't running within 1.5 s is dropped, and the old one is stopped and started instead. The owner confirmed on 2026-12-22 that this brings the sound back, so the automatic repairs do the same (`AudioClock.repair`), at most one new session every 15 s; sooner than that, they stop and start the one there is.
- **Output gaps** (`AudioDiagnostics.gapping`, `GAPS`): while a match is playing, 0.15 s of sound missing within 3 s, by the browser's own count (`AudioContext.playbackStats`), opens a new session. Where the browser doesn't report it, only the older checks run (a stopped clock, silent gunfire).
- **Buffer** (`SESSION`): a phone starts on the browser's `balanced` latency. A replacement session uses `playback`, its largest, and so does every later start on that device (`settings.data.audioSafe`), so a busy frame is less likely to leave a gap. The cost is delay: in desktop Chromium a replacement went from about 32 to 72 ms.
- **Ducking:**
  - Close explosions add a low armour impact. Two delayed metal impacts follow the blast from its original direction.
  - The announcer ducks weapons by 4 dB.
  - Combat ducks the music by 6 dB.
- **Loudness:** the master is aimed at about −16 LUFS integrated with a true-peak ceiling of −1 dBTP. **Built (0.58.1, `src/sound/master.js`, numbers in `MASTER`):** the kit's master bus feeds the speakers through a 30 Hz high-pass (sub no small speaker plays, which only eats headroom) and a limiter at −2 dBFS (ratio 20, 1 ms attack, 0.12 s release), with the compressor's own make-up gain taken back off so anything under the limit plays at its old level. Before it, a close grenade over gunfire peaked at 1.1 to 1.5 times full scale, and handhelds and laptops answered by clamping all of the sound for a while (a muffle, a cut, then the sound coming back). Measured offline, the worst case (a rocket and two grenades on top of you in a firefight) now peaks at about 0.9. The kit's volume slider and mute act on the master gain before it, as before.

## Music (adaptive)
One theme with stems. The game crossfades layers on the beat (120 bpm), so changes always land musically.

| State | Layers |
|---|---|
| Menus | full theme |
| Pre-round countdown | a heavy low hit each second (3, 2, 1), rising a little; no voice call when the round goes live (owner's call, 2026-11-19); never a beep |
| Live, no contact | low pad and pulse, very quiet |
| Live, combat (shots within 30 m in the last 5 s) | adds drums and bass |
| Last one standing (you, or the last enemy) | everything drops to a heartbeat sub and a high tension string |
| Match point | the pre-round riser in a different key |
| Round won / lost | 2-bar stinger, major or minor |
| Victory / defeat | 8-bar outro |

## Announcer
Big, booming and animated, like a stadium announcer in a futuristic esports arena:
- the key word gets punched, and the last word stretched ("Round... ONE!")
- bad news (round lost, last one standing) is tense and urgent rather than cheerful

The shipped lines are those takes pitched about three semitones deeper by `tools/announcer.sh` (owner's call, 2026-11-19: a deeper voice). The test takes are OpenAI `gpt-4o-mini-tts`, voice `cedar`, chosen from a four-voice audition for the widest pitch movement while staying crisp. Each line spans 7–14 semitones of pitch; the first, flat takes spanned 2–6. The lines are listed in `concept/audio/announcer-lines.json`, and the test takes are in `concept/audio/announcer/`.

Round 1–9, final round, match point, last one standing, one enemy remaining, team eliminated, round won / lost, round drawn, victory, defeat. Multi-kill medals are sounds, not voice, to keep the channel clear.

## Event table
Priority runs from 1 (never cut) to 4 (cut first). The "Range" column is the maximum audible distance in metres.

| Event | Layers / sound | Priority | Range | Bus |
|---|---|---|---|---|
| Fire SMG / Sidearm / Carbine / Ranger / Anvil / Scattergun / Longshot / Hammer | mech, body, sub (own), tail by distance, room | 1 own / 2 enemy | 80 (Longshot 150) | weapons |
| Distant gunfire (`shot`'s far tail, `FAR` in `events.js`) | past 25 m the close shot fades (by up to 60%) under a single shot recorded from mid distance with its echo, all distant by 45 m; at most one every 0.09 s; none for the Hammer | 2 | 200 | weapons |
| Dry fire | click | 1 | 6 | weapons |
| Reload (per step) | mag out, mag in, charge (the Hammer: unlock, clip out, clip in, lock) | 1 own / 3 enemy | 10 | weapons |
| Swap weapon | holster plus draw rattle | 2 | 8 | player |
| Pick up weapon | grab plus gold chime (own) | 2 | 10 | world |
| Pickup pad active (round start) | low hum loop | 4 | 12 | world |
| A held-back pad comes on (none since 0.29.0: every pad is out from the start) | rising charge plus announcer-free chime, map-wide | 2 | map | world |
| Bullet impact | surface hit (panel, metal, grate) | 3 | 30 | world |
| Bullet whiz near you (`whiz`, `cues.js` `nearMiss`) | a crack and a bolt's passby, sped up, where the round passes you; anyone's round within 2.5 m of your head, from 4 m out of the gun (one aimed at you too: a copy knows the aim, not each round's spread), at most one every 0.12 s | 2 | 2.5 from the shot path | enemies |
| Grenade pin / throw / bounce / blast | a metal click as the arm winds up (own only), throw grunt at the release, bounce by surface, blast plus shrapnel (fragments whizzing out, metal and grit pattering down; two takes) | 1 | 60 | weapons |
| Rocket in flight (`LOOPS.rocket`, `sound.loop('rocket', pos)`) | a rushing roar with a low growl under it, following the rocket; the 3D panner makes the flyby | 2 | 70 | weapons |
| Rocket blast (`boom`, kind `rocket`) | the frag's blast pitched down, a sub drop and a dark rumbling tail 2 s long; a hard close thump first on a direct hit | 1 | 80 | weapons |
| Melee swing / hit / kill | a heavy spear swing / a punch over a low thump / the punch with a crunch after it | 1 | 18 / 25 | weapons |
| Shield hit / health hit (own) | armour strike (some with a ricochet) / thud plus heartbeat | 1 | — | player |
| Shield break (own / enemy) | blast / 3D blast (120 m when you broke it) | 1 | 25 (yours: 120) | player / enemies |
| Your hit on an enemy's shield / body | armour strike / thud, at their chest | 2 | 60 | enemies |
| Shield low / gone / recharge start / complete | heartbeat / heavy heartbeat / winding / ka-chunk | 1 | — | player |
| Hit markers (shield, health, shield break, kill, headshot) | metal tick / thwack / clank / double ping / ring | 1 | — | ui |
| Longshot zoom (in 5×, in 10×, out) | the optic's mechanism turning (higher for 10×) and a click as it seats | 1 | — | ui |
| Footsteps (walk, run) / land | boots on metal, eight takes, never the same twice running / both boots, a thud and a low thump (louder for a hard landing) | 1 enemy / 3 team / 2 own | 18 (running 28) / 25 | enemies / player |
| Jump / clamber | a hard boot pushing off, a metal step and gear rattling | 2 | 15 | player |
| Slide | a boot planting and a real scrape along a hard floor | 2 | 20 | player |
| Death (enemy / ally) | armour collapse plus visor fizz | 2 | 30 | enemies |
| Core pick up / drop / return / capture | resonant chord up / down / reversed / big swell | 1 | map | world |
| Core carried (loop) | low harmonic hum on the carrier | 2 | 20 | world |
| Ping (a teammate's, or your own once the host has it) | soft two-note blip: rising for a spot, one higher note twice for an enemy | 2 | — | ui |
| Death ping on your killer | sharp tick | 2 | — | ui |
| Round countdown 5-4-3-2-1 / engage | ticks / "Engage" plus impact | 1 | — | ui / voice |
| Timer 0:10 | tick each second | 2 | — | ui |
| Respawning (Team Deathmatch, while you're down) / back in | the round start's hits at 3, 2, 1 (not over the second you went down) / a rush, your shield locking on and a rattle of armour (`spawnIn`) | 1 | — | ui |
| Last one standing / one enemy remaining | voice plus music change | 1 | — | voice |
| Round won / lost / drawn | stinger plus voice ("Round won" / "Round lost"; no "Enemy team eliminated", owner's call 2026-11-20) | 1 | — | music / voice |
| Victory / defeat | outro plus voice | 1 | — | music / voice |
| Menu move / select / back | soft clicks | 1 | — | ui |

## Implementation notes (for the build pass)
- **Loading:** load and decode every sample when a match starts (about 6–8 MB of OGG in total). Nothing streams except the music stems.
- **Code:** one `sound.js` module exposing `play(event, { pos, surface, distance })`. It picks layers, variations, panner, occlusion and bus from a data table that mirrors the event table above, so tuning the sound is a data change.
- **Debugging:** a `?debug` audio overlay shows active voices, occlusion rays and the current reverb zone.
