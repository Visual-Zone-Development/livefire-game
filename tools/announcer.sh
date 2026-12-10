#!/bin/bash
# The announcer's shipped lines: the takes in concept/audio/announcer/, pitched down to a deeper voice.
#   bash tools/announcer.sh            (needs ffmpeg with libopus; writes public/audio/announcer/*.ogg)
# DEEPEN is how far down: 0.84 is about three semitones (pitch and formants together, same speed), with
# a little low shelf for chest. Owner's call, 2026-11-19: the takes sounded too light. "engage" is not
# shipped (owner's call: no call at the start of a round), nor "enemy-team-eliminated" (owner's call,
# 2026-11-20). TIGHTEN trims the silence before and after each line and shortens any pause inside it to
# 0.1 s, so lines land on time and read as one phrase (the takes had up to half a second of air).
set -euo pipefail
cd "$(dirname "$0")/.."
DEEPEN=0.84
SKIP="engage enemy-team-eliminated"
TIGHTEN="silenceremove=start_periods=1:start_threshold=-40dB:start_silence=0.02:stop_periods=-1:stop_duration=0.14:stop_threshold=-36dB:stop_silence=0.07,areverse,afade=t=in:d=0.04,areverse"
mkdir -p public/audio/announcer
for f in concept/audio/announcer/*.ogg; do
  name=$(basename "$f" .ogg)
  [[ " $SKIP " == *" $name "* ]] && { rm -f "public/audio/announcer/$name.ogg"; continue; }
  sr=$(ffprobe -v error -show_entries stream=sample_rate -of csv=p=0 "$f")
  ffmpeg -loglevel error -y -i "$f" \
    -af "asetrate=${sr}*${DEEPEN},aresample=48000,atempo=1/${DEEPEN},bass=g=3:f=140,${TIGHTEN},loudnorm=I=-16:TP=-1.5:LRA=11" \
    -c:a libopus -b:a 64k "public/audio/announcer/$name.ogg"
  printf '%-24s %6d B\n' "$name" "$(stat -f%z "public/audio/announcer/$name.ogg")"
done
