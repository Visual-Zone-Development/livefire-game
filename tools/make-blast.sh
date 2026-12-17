#!/bin/bash
# Bake both sheets with a C++17 compiler and FFmpeg with libwebp.
set -eu -o pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -f "$work/bake"; rmdir "$work"' EXIT
g++ -std=c++17 -O3 tools/blast-volume.cpp -o "$work/bake"
for kind in explosion smoke; do
  args=()
  if [[ $kind == smoke ]]; then args=(smoke); fi
  "$work/bake" "${args[@]}" | ffmpeg -loglevel error -y -f rawvideo -pix_fmt rgba -s 1024x512 -i - -frames:v 1 -c:v libwebp -quality 91 "assets/textures/vfx_$kind.webp"
done
