#!/usr/bin/env bash
# Cut the game's sampled one-shots from the Sonniss GDC 2024 selection in incoming/audio/
# (listed in incoming/MANIFEST.md) into public/audio/sfx/*.ogg.
#
#   bash tools/cut_sfx.sh                    (needs ffmpeg with libopus)
#   ONLY="melee melee-hit" bash tools/cut_sfx.sh   just those clips
#
# Each row: output name | source file (under incoming/audio/) | start s | length s | fade-out s | extra filter
# Every clip: mono, 48 kHz, a 4 ms fade-in, the fade-out, loudness-normalised (EBU R128, -16 LUFS),
# Opus at 64 kb/s. The game sets each one's level in src/sound/sound.js.
# The shield sounds are layered from several cuts each, by tools/shield_sfx.py.
set -euo pipefail
cd "$(dirname "$0")/.."
IN=incoming/audio
OUT=public/audio/sfx
mkdir -p "$OUT"

CLIPS=(
  # guns: one designed shot per weapon, layered over the synthesised body and sub (sound.js GUNS)
  # each gun's real recorded shot (sound.js layers a faint sci-fi tail under it): an MP5 in a hall, a
  # Desert Eagle, the last shot of an AK5 burst in a hall, a Saiga-12 shotgun, a Lynx .50
  "shot-real|guns/MP5 9mm - FIRING - Large Hall - Bursts - 1m Side - MKH8060.wav|0.335|0.75|0.5|"
  "shot-deagle|guns/Desert Eagle - FIRING - Take 1 - 4m Left - CSS5 (shot 2).wav|0.508|1.1|0.7|"
  "shot-ak|guns/AK5 7,62mm - FIRING - Large Hall - Long Bursts - 3m Behind Left - MS Decoded - MKH418S (burst end).wav|0.502|1.0|0.6|"
  # The Saiga take is a dry close-mic source (gone in 0.15 s, so it read as a punch: owner, 2026-11-20).
  # Give it a shotgun's boom and a room: low shelf, a little drive, and a few slapback echoes off far walls (no echo
  # under 90 ms: a short one combs into a metallic, electronic ring).
  "shot-saiga|guns/GUNShotg_Saiga 12 Cal.12 SOURCE Single Shots 1m Side MKH8040_DRCA_SG12_MONO (shot 4).wav|0.495|1.6|0.9|apad=pad_dur=1.2,bass=g=8:f=95:w=0.8,lowshelf=g=3:f=220,asoftclip=type=tanh:threshold=0.6,aecho=0.85:0.8:95|170|290:0.2|0.12|0.07,lowpass=f=9000,atrim=end=1.6"
  "shot-lynx|guns/Lynx 50 - FIRING - Take 2 - 4m Left - CSS5 (shot 1).wav|0.5|1.6|1.0|"
  "shot-longshot|guns/GUNRif_SVD Dragunov 7.62×54R DESIGNED Single Shot Core Long_DRCA_DRAG_Stereo_05.wav|0|1.4|0.8|"
  # movement: two heavy armoured footsteps (cut from one walk take), landing
  "step-1|movement/CREAMisc_Heavy Mechanical Footsteps 03_DDUMAIS_MCSFX.wav|1.705|0.22|0.1|highpass=f=120"
  "step-2|movement/CREAMisc_Heavy Mechanical Footsteps 03_DDUMAIS_MCSFX.wav|3.362|0.22|0.1|highpass=f=120"
  "land|movement/SBvfe2_Medium Rock Dropping 011.wav|0|0.25|0.1|"
  # weapon handling and grenades
  "dry|mech/Bluezone_BC0301_tiny_gears_small_mechanism_click_003.wav|0|0.054|0.02|"
  "swap|mech/Bluezone_BC0296_steampunk_weapon_mechanism_texture_007.wav|0|0.29|0.1|"
  "bounce|impacts/METLImpt_Metal Impact-03_MWSFX_TM.wav|0.074|0.45|0.3|"
  # interface
  "ui|ui/UIClick_Select Middle 29_RSCPC_USIN.wav|0|0.38|0.15|"
  "pickup|ui/UIAlert_Confirm Middle 12_RSCPC_USIN.wav|0|0.71|0.3|"
  # the round countdown: a heavy low stone hit per second (not a beep), and a soft click for the last 10 s
  "count|impacts/Bluezone_BC0297_stone_impact_015.wav|0|0.9|0.5|lowpass=f=2500"
  "tick|ui/UIClick_UI Click 33_CB Sounddesign_ACTIVATION2.wav|0|0.05|0.02|"
  "kill|ui/UI_Noisy_Impact_09.wav|0|0.68|0.3|"
  # the health hit marker (UI bus): a dull metal knock. The shield sounds, its marker and the alarm are
  # layered by tools/shield_sfx.py (owner's picks 2026-12-09: armour taking rounds, a heartbeat).
  "tick-health|impacts/METLImpt_Metal Impact-03_MWSFX_TM.wav|0.055|0.12|0.07|lowpass=f=3000"
  # melee (pass 10, owner: too arcade): the swing is the loudest part of a real air gust (the game plays it
  # faster) with a rattle of armour and visor; the blow is an axe into flesh (the body) and a hammer on thick
  # iron (the armour: its first strike is at 1.80 s, so the old cut from 0 s was near-silence)
  "melee|movement/WHSH_Airy-Whoosh Wind Gust 11_RSCPC_DW.wav|0.95|0.55|0.25|highpass=f=150,afade=t=in:curve=qsin:d=0.12"
  "melee-gear|movement/FOLYMisc_PlasticFaceShield_Movement04_InMotionAudio_MaskFoley.wav|2.34|0.22|0.1|highpass=f=200"
  "melee-hit|impacts/WEAPAxe_Long Two-Handed Axe Flesh Hit_JSE_MW.wav|9.63|0.4|0.2|lowpass=f=5000"
  "melee-clang|impacts/Iron - Thick - HIT - Hammer.wav|3.58|0.45|0.3|lowpass=f=2200"
)

for row in "${CLIPS[@]}"; do
  IFS='|' read -r name src start len fade extra <<<"$row"
  if [ -n "$ONLY" ] && [[ " $ONLY " != *" $name "* ]]; then continue; fi
  st=$(printf '%.3f' "$(echo "$len - $fade" | bc -l)")
  fade=$(printf '%.3f' "$fade")
  af="afade=t=in:d=0.004,afade=t=out:st=${st}:d=${fade},loudnorm=I=-16:TP=-1.5:LRA=11"
  [ -n "$extra" ] && af="${extra},${af}"
  ffmpeg -loglevel error -y -ss "$start" -t "$len" -i "$IN/$src" -vn -ac 1 -ar 48000 -af "$af" -c:a libopus -b:a 64k "$OUT/$name.ogg"
  printf '%-16s %6s B  from %s\n' "$name" "$(stat -f%z "$OUT/$name.ogg" 2>/dev/null || stat -c%s "$OUT/$name.ogg")" "$src"
done
