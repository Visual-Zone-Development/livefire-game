"""The shield sounds (owner's picks, 2026-12-09: "more war like, less like a computer"): armour taking
rounds, built by layering cuts from the Sonniss GDC 2024 selection in incoming/audio/ (listed in
incoming/MANIFEST.md), written to public/audio/sfx/*.ogg like tools/cut_sfx.sh's clips.

  python3 -I tools/shield_sfx.py              (needs ffmpeg with libopus)
  python3 -I tools/shield_sfx.py heartbeat    just that clip

Each clip: its layers cut, filtered, delayed and mixed, then mono 48 kHz, loudness-normalised (EBU R128,
-16 LUFS), Opus at 64 kb/s. The game sets each one's level in src/sound/events.js.
"""
import os
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IN = os.path.join(ROOT, 'incoming/audio')
OUT = os.path.join(ROOT, 'public/audio/sfx')
TMP = tempfile.mkdtemp(prefix='shield_sfx_')

BAR = 'impacts/Bluezone_BC0297_stone_impact_steel_bar_01_010.wav'
RIC = 'impacts/MECHMisc_Ricochet Hits 01_JSE_SG.wav'
RPG = 'explosions/RPG - FIRING AND IMPACT - Through Car Roof Hit Metal - XY - MKH8040.wav'
BOOM = 'explosions/EXPLReal_Medium Realistic Explosion 15_DDUMAIS_NONE.wav'
PUNCH = 'impacts/Noise_Punch_006.wav'
MECH = 'mech/Bluezone_BC0296_steampunk_weapon_mechanism_texture_007.wav'
PUMP = 'mech/SPAS-12 - VAR SFX - Pump Action Fast - Close - MS - MKH418s.wav'


def run(args):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *args], check=True)


def pitch(r):
    """Pitch and speed together, like a tape (r < 1: lower and slower)."""
    return f'asetrate={int(48000 * r)},aresample=48000'


def layer(src, ss, t, filt='', fade=0.05):
    """t seconds of src from ss: mono 48 kHz, a 3 ms fade-in and a fade-out, then filt."""
    path = os.path.join(TMP, f'l{len(os.listdir(TMP))}.wav')
    chain = f'aformat=channel_layouts=mono,aresample=48000,afade=t=in:d=0.003,afade=t=out:st={max(0, t - fade)}:d={fade}'
    if filt:
        chain += ',' + filt
    run(['-ss', str(ss), '-t', str(t), '-i', os.path.join(IN, src), '-af', chain, path])
    return path


def clip(name, parts):
    """parts: (layer, delay s, gain dB), mixed and written as public/audio/sfx/<name>.ogg."""
    args, graph = [], []
    for i, (p, delay, db) in enumerate(parts):
        args += ['-i', p]
        graph.append(f'[{i}]adelay={int(delay * 1000)},volume={db}dB[a{i}]')
    graph.append(''.join(f'[a{i}]' for i in range(len(parts))) + f'amix=inputs={len(parts)}:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11[m]')
    out = os.path.join(OUT, f'{name}.ogg')
    run([*args, '-filter_complex', ';'.join(graph), '-map', '[m]', '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '64k', out])
    print(f'{name:16s} {os.path.getsize(out):6d} B')


CLIPS = {
    # A round striking armour plate: the steel bar's strike (your hits on a shield, and theirs on yours).
    'shield-hit': lambda: [(layer(BAR, 0.035, 0.18, 'highpass=f=200', 0.1), 0, 0)],
    # The whine of a round glancing off, played over some hits.
    'shield-ricochet': lambda: [(layer(RIC, 0.0, 0.55, 'highpass=f=900', 0.3), 0, 0)],
    # The shield blown out: a rocket striking a car roof, with a short blast tail.
    'shield-break': lambda: [
        (layer(RPG, 0.57, 1.0, 'highpass=f=60', 0.5), 0, 0),
        (layer(BOOM, 0.3, 0.7, 'lowpass=f=900', 0.5), 0.05, -8),
    ],
    # Low shield: a quiet heartbeat, lub-dub.
    'heartbeat': lambda: [
        (layer(PUNCH, 0.12, 0.16, 'lowpass=f=170', 0.1), 0, 0),
        (layer(PUNCH, 0.12, 0.14, 'lowpass=f=140', 0.1), 0.17, -5),
    ],
    # Shield gone: a heavy, fast heartbeat.
    'heartbeat-heavy': lambda: [
        (layer(PUNCH, 0.12, 0.18, 'lowpass=f=200,bass=g=6:f=70', 0.1), 0, 0),
        (layer(PUNCH, 0.42, 0.16, 'lowpass=f=160,bass=g=6:f=60', 0.1), 0.16, -3),
    ],
    # The recharge starting: a mechanism winding, twice, rising.
    'recharge': lambda: [
        (layer(MECH, 0.0, 0.3, f'{pitch(0.7)},afade=t=in:d=0.1', 0.1), 0, -2),
        (layer(MECH, 0.0, 0.3, pitch(0.85), 0.1), 0.4, 0),
    ],
    # The shield full again: a shotgun pump's "ka-chunk" as the plate locks.
    'recharge-lock': lambda: [(layer(PUMP, 0.2, 0.95, 'highpass=f=80', 0.2), 0, 0)],
}

if __name__ == '__main__':
    only = sys.argv[1:]
    for name, parts in CLIPS.items():
        if not only or name in only:
            clip(name, parts())
