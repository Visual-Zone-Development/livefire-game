"""Sounds layered from free, public-domain (CC0) recordings (owner's picks, 2026-12-13, from an options
page): the melee, shrapnel after a blast, jumping, landing, sliding, footsteps, bullets passing close,
distant gunfire and the respawn cue's arrival. The sources are in incoming/free/ (and a few Sonniss cuts in
incoming/audio/), listed in incoming/MANIFEST.md; written to public/audio/sfx/*.ogg like tools/cut_sfx.sh's.

  python3 -I tools/free_sfx.py              (needs ffmpeg with libopus)
  python3 -I tools/free_sfx.py step-m1      just that clip (or several names)

Each clip: its layers cut, filtered, delayed and mixed, then mono 48 kHz, loudness-normalised (EBU R128,
-16 LUFS), Opus at 64 kb/s. The game sets each one's level in src/sound/events.js. Cut points are fixed
(found once by listening for each take's start in the file), so a rebuild gives the same clips.
"""
import os
import random
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FREE = os.path.join(ROOT, 'incoming/free')
SONNISS = os.path.join(ROOT, 'incoming/audio')
OUT = os.path.join(ROOT, 'public/audio/sfx')
TMP = tempfile.mkdtemp(prefix='free_sfx_')

# 37 hits/punches (Independent.nu), the medieval weapon textures (Still North Media), metal footsteps on
# concrete (Thimras), OwlishMedia's sound effects pack, 100 CC0 SFX #2 (rubberduck), The Free Firearm
# Sound Library (Ben Jaszczak and team): all CC0, from OpenGameArt.
PUNCH = 'hits/hit34.mp3.flac'  # the darkest, weightiest punch in the pack
PUNCH2 = 'hits/hit22.mp3.flac'
SPEAR = 'medieval/Spear Swing.wav'
BOLT = 'medieval/Crossbow Bolt Passby.wav'
BOOT = 'owlish/hard-footstep1.wav'
THUD = 'owlish/hit.wav'
SCRAPE = 'owlish/scrape3.wav'
METAL = [f'sfx100/sfx100v2_metal_0{i}.ogg' for i in range(1, 7)]
STONES = [f'sfx100/sfx100v2_stones_0{i}.ogg' for i in (1, 2, 3)]
STEP = lambda n: f'steps/metal_steps_{n:02d}.wav'
# Sonniss GDC 2024 (already in the game's other sounds)
ROCK = 'movement/SBvfe2_Medium Rock Dropping 011.wav'
WHOOSH = 'movement/WHOOSH PASS SF LOW.wav'
MASK = 'movement/FOLYMisc_PlasticFaceShield_Movement04_InMotionAudio_MaskFoley.wav'


def run(args):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *args], check=True)


def pitch(r):
    """Pitch and speed together, like a tape (r < 1: lower and slower)."""
    return f'asetrate={int(48000 * r)},aresample=48000'


def _tmp():
    return os.path.join(TMP, f'l{len(os.listdir(TMP))}.wav')


def free(src, ss=0, t=None, filt='', fade=0.04, gain=1.0):
    return layer(os.path.join(FREE, src), ss, t, filt, fade, gain)


def sonniss(src, ss=0, t=None, filt='', fade=0.04):
    return layer(os.path.join(SONNISS, src), ss, t, filt, fade)


def layer(path, ss, t, filt, fade, gain=1.0):
    """t seconds of path from ss (all of it if t is None): mono 48 kHz, short fades, then filt."""
    if t is None:
        t = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path], capture_output=True, text=True).stdout) - ss
    out = _tmp()
    chain = f'aformat=channel_layouts=mono,aresample=48000,volume={gain},afade=t=in:d=0.003,afade=t=out:st={max(0, t - fade)}:d={fade}'
    if filt:
        chain += ',' + filt
    run(['-ss', str(ss), '-t', str(t), '-i', path, '-af', chain, out])
    return out


def sub(freq, t):
    """A low sine thump that dies away: the weight under a blow or a heavy step."""
    out = _tmp()
    run(['-f', 'lavfi', '-i', f'sine=f={freq}:d={t}:r=48000', '-af', f'volume=0.9,afade=t=in:d=0.004,afade=t=out:st=0.01:d={t - 0.01}:curve=exp', out])
    return out


def crack():
    """The supersonic crack of a round going past: 30 ms of bright noise."""
    out = _tmp()
    run(['-f', 'lavfi', '-i', 'anoisesrc=d=0.03:c=pink:r=48000:a=0.8', '-af', 'highpass=f=2500,afade=t=in:d=0.002,afade=t=out:st=0.005:d=0.025:curve=exp', out])
    return out


def clip(name, parts):
    """parts: (layer, delay s, gain dB), mixed and written as public/audio/sfx/<name>.ogg."""
    args, graph = [], []
    for i, (p, delay, db) in enumerate(parts):
        args += ['-i', p]
        graph.append(f'[{i}]adelay={int(delay * 1000)},volume={db}dB[a{i}]')
    graph.append(''.join(f'[a{i}]' for i in range(len(parts))) + f'amix=inputs={len(parts)}:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11[m]')
    out = os.path.join(OUT, f'{name}.ogg')
    run([*args, '-filter_complex', ';'.join(graph), '-map', '[m]', '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '64k', out])
    print(f'{name:14s} {os.path.getsize(out):6d} B')


def shrapnel(seed):
    """Three fragments whizzing past in the blast's first moment, then metal and grit landing round it."""
    rnd = random.Random(seed)
    parts = []
    for ss, t, d in ((0.89, 0.39, 0.04), (1.74, 0.39, 0.12), (0.24, 0.36, 0.2)):
        parts.append((free(BOLT, ss, t, pitch(rnd.uniform(1.4, 1.8)) + ',highpass=f=700', fade=0.12), d, 0))
    for k in range(8):
        d = 0.45 + 0.95 * (k / 8) ** 1.4 + rnd.uniform(-0.03, 0.03)
        src = rnd.choice(METAL + STONES)
        parts.append((free(src, filt=pitch(rnd.uniform(0.75, 1.0)) + ',lowpass=f=5000', fade=0.05), d, -5 - 10 * k / 8 + rnd.uniform(-2, 2)))
    return parts


# Footsteps: eight of the 25 metal steps, each with a soft low thump (a step never repeats the last).
STEPS = (3, 8, 11, 15, 19, 23, 5, 13)

CLIPS = {
    # Melee (pick A): a spear's heavy swing; the blow, the darkest punch over a low thump; a kill, a
    # second punch and a crunch on top, played just after the blow.
    'melee-swing': lambda: [(free(SPEAR, 2.24, 0.32, pitch(0.9), fade=0.1), 0, 0)],
    'melee-punch': lambda: [(free(PUNCH, 0.03, 0.37, fade=0.08, gain=0.5), 0, 0), (sub(55, 0.28), 0, -6)],
    'melee-crunch': lambda: [(sonniss(ROCK, 0.1, 0.4, pitch(0.8)), 0, -1), (free(PUNCH2, 0.19, 0.28, pitch(0.85), fade=0.08, gain=0.5), 0.09, 2)],
    # Shrapnel after a blast (pick B), two takes.
    'shrapnel-1': lambda: shrapnel(1),
    'shrapnel-2': lambda: shrapnel(2),
    # Jumping (pick A): a hard boot pushing off, a metal step and your gear rattling.
    'jump': lambda: [(free(BOOT, 0.08, 0.3, pitch(0.85)), 0, -2), (free(STEP(4), filt=pitch(0.8), fade=0.03), 0.01, -4), (sonniss(MASK, 2.34, 0.22, 'highpass=f=200', fade=0.1), 0.03, -8)],
    # Landing (pick A): both boots a moment apart, a dull thud, a low thump and the gear.
    'land-boots': lambda: [(free(STEP(12), filt=pitch(0.7), fade=0.03), 0, -2), (free(STEP(17), filt=pitch(0.72), fade=0.03), 0.035, -3), (free(THUD, filt=pitch(0.8)), 0, -3), (sub(48, 0.25), 0, -8), (sonniss(MASK, 2.34, 0.22, 'highpass=f=200', fade=0.1), 0.02, -10)],
    # Sliding (pick A): a boot planting, then a real scrape along a hard floor, lowered.
    'slide': lambda: [(free(SCRAPE, 0.25, 0.75, pitch(0.8) + ',lowpass=f=5000', fade=0.25), 0, 0), (free(STEP(6), filt=pitch(0.75), fade=0.03), 0, -6)],
    # Bullets passing close (pick A): a crack and a crossbow bolt's passby, sped up. Two takes.
    'whiz-1': lambda: [(crack(), 0, -6), (free(BOLT, 0.89, 0.4, pitch(1.6), fade=0.13), 0, -2)],
    'whiz-2': lambda: [(crack(), 0, -6), (free(BOLT, 1.74, 0.44, pitch(1.5), fade=0.14), 0, -2)],
    # Distant gunfire (pick A): single shots recorded from mid distance, with the real echo round them.
    'far-1': lambda: [(free('firearms/D_24P.wav', 0.45, 1.6, fade=0.3), 0, 0)],
    'far-2': lambda: [(free('firearms/D_24P.wav', 3.85, 1.55, fade=0.3), 0, 0)],
    'far-3': lambda: [(free('firearms/C_31P.wav', 0.28, 1.3, fade=0.3), 0, 0)],
    'far-4': lambda: [(free('firearms/G_20P.wav', 0.29, 0.95, fade=0.3), 0, 0)],
    # The respawn cue's arrival (the countdown itself is the round-start 'count'): a rush, your shield
    # locking on (the recharge's "ka-chunk") and a rattle of armour.
    'spawn-in': lambda: [(sonniss(WHOOSH, 0.95, 0.7, pitch(0.8) + ',lowpass=f=3000', fade=0.2), 0, -6), (layer(os.path.join(OUT, 'recharge-lock.ogg'), 0, None, '', 0.05), 0.12, -1), (sonniss(MASK, 2.34, 0.3, 'highpass=f=200', fade=0.1), 0.14, -8)],
}
for i, n in enumerate(STEPS, 1):
    CLIPS[f'step-m{i}'] = (lambda n: lambda: [(free(STEP(n), filt=pitch(0.85), fade=0.03), 0, 0), (sub(70, 0.1), 0, -14)])(n)

if __name__ == '__main__':
    names = sys.argv[1:] or list(CLIPS)
    for name in names:
        clip(name, CLIPS[name]())
