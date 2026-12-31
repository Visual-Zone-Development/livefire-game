"""Livefire blockout floor plans: the single source of truth for every map.

Run:  python3 -I build_plans.py   (writes each map's .svg and .json next to this file)

Coordinates are metres. x runs along the map (Red at -x, Blue at +x), z runs across it
(+z is north, the top of the plan), y is height. Each map is authored for the Red half
(plus pieces that straddle the centre line) and then twinned for Blue, so every block, pad and spawn
has an exact twin: mirrored across the centre line on most maps, turned half a turn about the centre
on Bastion (each team's tower is on its own left). The script asserts that before writing anything.

The JSON files list every solid box, ramp and point so a Blender script (or the game) can
build the blockout directly: boxes are {x0,x1,z0,z1,y0,y1,kind}; ramps add "rise" (the
direction the ramp climbs: +x, -x, +z or -z). A map may also list "lights": thin glowing strips and
panels set into the blocks, boxes like the rest with a kind of 'red' / 'blue' (a team's light, on its
own half), 'lamp' (a white ceiling panel) or 'core' (the Core's violet). They are only for looks:
the game never collides with them, the bake (tools/blender/bake_map.py) makes them emitters.

A map may also list "shapes": how the bake draws a round piece that the boxes and ramps can only
step round. The game still collides with the boxes and ramps; the bake leaves those pieces out and
draws the shape in their place, within about a quarter metre of them. A shape is one of:
  ring:   {kind, r0, r1, y0, y1, surface, arcs}: a band round the map's centre from radius r0 to r1,
          drawn where `arcs` says (a list of [from, to] in degrees from +x toward +z). `surface` is the
          kind of box it stands for; the bake leaves out the boxes of that kind and height in the band.
          A ring whose surface is a light ('core', 'lamp', 'red', 'blue') glows and hides nothing.
  spiral: {kind, r0, r1, a0, a1, a2, top, turn, edge}: a curved ramp (curved_ramp), climbing from the
          ground at a0 to `top` at a1 and level to a2, turned `turn` degrees; it stands for the ramp
          cells and the blocks under them, and `edge` (a light's kind) runs along both its edges.
  poly:   {kind, pts, y0, y1, surface}: a block with slanted sides, standing on the outline `pts` (a list
          of [x, z]) from y0 to y1. It stands for the half-metre strips of kind `surface` and that
          height inside it (poly_block).
  edge:   {kind, a, b, surface}: a thin glowing strip from point a to point b ([x, y, z]), for edges
          that slope, such as along a ramp's side.
"""
import json
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
PX = 16  # pixels per metre in the SVG
MARGIN = 3  # metres of margin around the map in the SVG


class Map:
    def __init__(self, name, w, d):
        self.name, self.w, self.d = name, w, d
        self.boxes, self.ramps, self.points, self.lights = [], [], [], []
        self.shapes = []  # how the bake draws round pieces (see the top of this file); looks only
        self.twin = None  # how Blue's half was made: 'mirror' or 'half-turn' (None on a one-sided map)

    def box(self, x0, x1, z0, z1, y0, y1, kind):
        self.boxes.append(dict(x0=min(x0, x1), x1=max(x0, x1), z0=min(z0, z1), z1=max(z0, z1), y0=y0, y1=y1, kind=kind))

    def ramp(self, x0, x1, z0, z1, y0, y1, rise):
        self.ramps.append(dict(x0=min(x0, x1), x1=max(x0, x1), z0=min(z0, z1), z1=max(z0, z1), y0=y0, y1=y1, rise=rise, kind='ramp'))

    def light(self, x0, x1, z0, z1, y0, y1, kind):
        self.lights.append(dict(x0=min(x0, x1), x1=max(x0, x1), z0=min(z0, z1), z1=max(z0, z1), y0=y0, y1=y1, kind=kind))

    def point(self, x, z, y, kind, team=None, r=None):
        p = dict(x=x, z=z, y=y, kind=kind)
        if team:
            p['team'] = team
        if r:
            p['r'] = r
        self.points.append(p)


FLIP_X = {'+x': '-x', '-x': '+x', '+z': '+z', '-z': '-z'}
FLIP_Z = {'+z': '-z', '-z': '+z', '+x': '+x', '-x': '-x'}
TEAM_SWAP = {'red': 'blue', 'blue': 'red'}


def mirror_x(m):
    """Add the Blue half: every piece fully on the Red side (x1 <= 0) gets a twin at -x."""
    m.twin = 'mirror'
    for b in list(m.boxes):
        if b['x1'] <= 0:
            m.box(-b['x1'], -b['x0'], b['z0'], b['z1'], b['y0'], b['y1'], b['kind'].replace('red', 'blue'))
    for r in list(m.ramps):
        if r['x1'] <= 0:
            m.ramp(-r['x1'], -r['x0'], r['z0'], r['z1'], r['y0'], r['y1'], FLIP_X[r['rise']])
    for b in list(m.lights):
        if b['x1'] <= 0:
            m.light(-b['x1'], -b['x0'], b['z0'], b['z1'], b['y0'], b['y1'], b['kind'].replace('red', 'blue'))
    for p in list(m.points):
        if p['x'] < 0:
            m.point(-p['x'], p['z'], p['y'], p['kind'], TEAM_SWAP.get(p.get('team')), p.get('r'))


FLIP_BOTH = {'+x': '-x', '-x': '+x', '+z': '-z', '-z': '+z'}
# A lane keeps its compass name on both sides: Red's north route turns into Blue's south route.
TURN_LANE = {'route-north': 'route-south', 'route-south': 'route-north'}


def turn_half(m):
    """Add the Blue half by a half-turn about the centre: every piece fully on the Red side (x1 <= 0)
    gets a twin at (-x, -z), so each team sees the same map from its own end (its tower on its left)."""
    m.twin = 'half-turn'
    for b in list(m.boxes):
        if b['x1'] <= 0:
            m.box(-b['x1'], -b['x0'], -b['z1'], -b['z0'], b['y0'], b['y1'], b['kind'].replace('red', 'blue'))
    for r in list(m.ramps):
        if r['x1'] <= 0:
            m.ramp(-r['x1'], -r['x0'], -r['z1'], -r['z0'], r['y0'], r['y1'], FLIP_BOTH[r['rise']])
    for b in list(m.lights):
        if b['x1'] <= 0:
            m.light(-b['x1'], -b['x0'], -b['z1'], -b['z0'], b['y0'], b['y1'], b['kind'].replace('red', 'blue'))
    for p in list(m.points):
        if p['x'] < 0:
            m.point(-p['x'], -p['z'], p['y'], TURN_LANE.get(p['kind'], p['kind']), TEAM_SWAP.get(p.get('team')), p.get('r'))


def check_half_turn(m):
    """Assert every element has an exact twin under a half-turn about the centre (teams swap)."""
    from collections import Counter
    swap = lambda k: k.replace('red', '#').replace('blue', 'red').replace('#', 'blue')
    def kb(b, t):
        if t:
            return (round(-b['x1'], 3), round(-b['x0'], 3), round(-b['z1'], 3), round(-b['z0'], 3), b['y0'], b['y1'], swap(b['kind']), FLIP_BOTH.get(b.get('rise'), b.get('rise')))
        return (round(b['x0'], 3), round(b['x1'], 3), round(b['z0'], 3), round(b['z1'], 3), b['y0'], b['y1'], b['kind'], b.get('rise'))
    def kp(p, t):
        x, z, team = p['x'], p['z'], p.get('team')
        if t:
            x, z, team = -x, -z, TEAM_SWAP.get(team)
        return (round(x, 3) + 0.0, round(z, 3) + 0.0, p['y'], TURN_LANE.get(p['kind'], p['kind']) if t else p['kind'], team, p.get('r'))
    for items, key in ((m.boxes + m.ramps, kb), (m.lights, kb), (m.points, kp)):
        have, twin = Counter(key(e, False) for e in items), Counter(key(e, True) for e in items)
        extra = (have - twin) + (twin - have)
        assert not extra, f'{m.name}: not the same after a half-turn: {sorted(extra, key=str)}'


def mirror_z(m):
    """Add the south half: every piece fully north (z0 >= 0) gets a twin at -z."""
    for b in list(m.boxes):
        if b['z0'] >= 0:
            m.box(b['x0'], b['x1'], -b['z1'], -b['z0'], b['y0'], b['y1'], b['kind'])
    for r in list(m.ramps):
        if r['z0'] >= 0:
            m.ramp(r['x0'], r['x1'], -r['z1'], -r['z0'], r['y0'], r['y1'], FLIP_Z[r['rise']])
    for b in list(m.lights):
        if b['z0'] >= 0:
            m.light(b['x0'], b['x1'], -b['z1'], -b['z0'], b['y0'], b['y1'], b['kind'])
    for p in list(m.points):
        if p['z'] > 0:
            m.point(p['x'], -p['z'], p['y'], p['kind'], p.get('team'), p.get('r'))


def check_mirror(m, axis, skip_points=()):
    """Assert every element has an exact twin across the given axis (teams swap across x).
    skip_points: point kinds (by prefix) left out, for bot routes that name a side of the map."""
    def key_box(b, flip):
        if axis == 'x' and flip:
            return (round(-b['x1'], 3), round(-b['x0'], 3), b['z0'], b['z1'], b['y0'], b['y1'], b['kind'].replace('red', '#').replace('blue', 'red').replace('#', 'blue'), FLIP_X.get(b.get('rise'), b.get('rise')))
        if axis == 'z' and flip:
            return (b['x0'], b['x1'], round(-b['z1'], 3), round(-b['z0'], 3), b['y0'], b['y1'], b['kind'], FLIP_Z.get(b.get('rise'), b.get('rise')))
        return (round(b['x0'], 3), round(b['x1'], 3), round(b['z0'], 3), round(b['z1'], 3), b['y0'], b['y1'], b['kind'], b.get('rise'))

    def key_pt(p, flip):
        x, z, team = p['x'], p['z'], p.get('team')
        if flip and axis == 'x':
            x, team = -x, TEAM_SWAP.get(team)
        if flip and axis == 'z':
            z = -z
        return (round(x, 3), round(z, 3), p['y'], p['kind'], team, p.get('r'))

    points = [p for p in m.points if not p['kind'].startswith(tuple(skip_points))] if skip_points else m.points
    for items, key in ((m.boxes + m.ramps, key_box), (m.lights, key_box), (points, key_pt)):
        have = sorted(map(lambda e: key(e, False), items), key=str)
        twin = sorted(map(lambda e: key(e, True), items), key=str)
        from collections import Counter
        extra = (Counter(have) - Counter(twin)) + (Counter(twin) - Counter(have))
        assert not extra, f'{m.name}: not mirror-symmetric across {axis}: {sorted(extra, key=str)}'


# ---------------------------------------------------------------------------------------------
def bastion():
    # 68 m long (owner, 2026-12-05: "it needs to be bigger, the distance between spawns specifically. It
    # should take a little longer to get into fighting positions"): each base sits BACK metres further
    # from the middle than the 48 m map's did. Everything between the bases is where it was.
    BACK = 18
    m = Map('Bastion', 48 + 2 * BACK, 32)
    W, D = 24 + BACK, 16
    m.box(-W, W, -D, D, -0.5, 0, 'floor')
    m.box(-W - 0.5, W + 0.5, D, D + 0.5, 0, 6, 'outer')
    m.box(-W - 0.5, W + 0.5, -D - 0.5, -D, 0, 6, 'outer')
    m.box(-W - 0.5, -W, -D, D, 0, 6, 'outer-red')

    U0, U = 2.7, 3  # the upper level's slab: its underside and its top

    # Red base: spawns and goal. Nothing stands in front of the spawns (owner, 2026-12-05: the cover
    # walls there are gone). The four start within the Core deck's width (it spans z -4..4), so the
    # deck is what hides the two teams' spawns from each other.
    for z in (-3.6, -1.2, 1.2, 3.6):
        m.point(-W + 2, z, 0, 'spawn', 'red')
    m.point(-W + 3, 0, 0, 'goal', 'red', r=2)
    # The run out of the base: a waist-high block to each side of it, clear of the spawns' way forward
    for z0, z1 in ((6, 9), (-9, -6)):
        m.box(-W + 6.5, -W + 7.5, z0, z1, 0, 1.1, 'cover-waist')
    # The forward post (owner, 2026-12-06: the ground between spawn and middle was barren): a small
    # open-sided building 14 m out on the centre line. Walls toward the base and toward the middle,
    # each with a doorway, the two not in line, so there is no view straight through and down the map;
    # open to the north and south; a 3 m roof you pull up onto from a crate, railed toward the middle.
    for z0, z1 in ((-4, -1), (1, 4)):
        m.box(-28, -27.5, z0, z1, 0, U0, 'wall')  # toward the base: a doorway on the centre line
    for z0, z1 in ((-4, -3), (-1, 1), (3, 4)):
        m.box(-23.5, -23, z0, z1, 0, U0, 'wall')  # toward the middle: two openings, either side of a centre panel that faces the doorway
    m.box(-28, -23, -4, 4, U0, U, 'roof')
    m.box(-23.15, -23, -4, 4, U, 4.1, 'railing')
    for z0, z1 in ((2, 4), (-4, -2)):
        m.ramp(-34, -28, z0, z1, 0, U, '+x')  # a ramp up to the roof either side of the doorway, from the base side
    m.light(-26.1, -24.9, -0.6, 0.6, 2.65, 2.7, 'lamp')
    # A Ranger on each post's roof (owner, 2026-12-26: "Build the Ranger ... on Bastion"): the two roofs look at
    # each other down the centre line, 50 m apart over the Core deck, which is the range the gun is for
    m.point(-25.25, 0, U, 'pad-ranger')
    # (Owner, 2026-12-25: the loose crates past the post, the low blocks either side of the underpass, the
    # short leg of the tunnel mouth's wall and the third low wall on the catwalk and on the tunnel roof
    # went: they hid nobody that another piece didn't, and were in the way.)

    # The upper level (concept/fp-view.png): everything at 3 m joins up. A north catwalk, a balcony off
    # each base with the Carbine in a lit alcove, a raised Core deck over an underpass, and a bridge
    # from the tunnel roof to the deck. Under each deck you can walk (2.7 m clear).

    # Mid: the Core on a 3 m deck. Two supports leave an underpass running north-south under it;
    # a 4 m ramp climbs to it from each side (1:2).
    m.box(-4, -1.5, -4, 4, 0, U, 'platform')  # the support (Blue's mirrors it)
    m.box(-1.5, 1.5, -4, 4, U0, U, 'platform')  # the slab over the underpass
    m.ramp(-10, -4, -2, 2, 0, U, '+x')
    # The deck is the hub of the upper level (owner, 2026-12-05: layout only, no pickup there): a bridge
    # north to the catwalk and one south to the tunnel roof meet on it, so whoever holds it controls the
    # rotations between lanes. Walls round it, head-high posts inside its corners and a waist-high plinth
    # under the Core give it cover.
    # Its edges are head-high walls, open only where the two bridges and two ramps arrive: a keep you
    # can hold, not a stage every high spot looks down on.
    m.box(-4, -1.5, 3.85, 4, U, 5.4, 'wall')  # its back (north) edge, open where the north bridge leaves
    m.box(-4, -1.5, -4, -3.85, U, 5.4, 'wall')  # its front, open where the south bridge arrives
    m.box(-4, -3.85, -3.85, -2, U, 5.4, 'wall')  # its side, south of the ramp's top
    m.box(-3.5, -2.5, -3.5, -2.5, U, 5.4, 'cover-head')  # a head-high post in that corner
    # The corner toward Red's tower is only waist-high (owner, 2026-12-06): the two towers' Longshots
    # see each other across the deck, on the diagonal
    m.box(-4, -3.85, 2, 3.85, U, 4.1, 'railing')
    m.box(-3.5, -2.5, 2.5, 3.5, U, 4.1, 'cover-waist')
    m.box(-1, 1, -1, 1, U, 4.1, 'cover-waist')  # the plinth the Core stands on: cover in the very middle
    m.point(0, 0, 4.1, 'core')
    # The north bridge, deck to catwalk: waist-high walls at its ends, head-high in its middle, so it's a
    # covered crossing that also breaks the line between the two balconies
    m.box(-1.5, 0, 4, 13, U0, U, 'catwalk')  # its west half reaches the catwalk; the east half (Blue's twin of the south bridge) stops at the tunnel roof
    for z0, z1 in ((4, 7), (11, 13)):
        m.box(-1.7, -1.5, z0, z1, U, 4.1, 'railing')
    m.box(-1.7, -1.5, 7, 11, U, 5.4, 'wall')  # level with the balconies, which it hides from each other

    # Open-ground cover between base and mid
    m.box(-12.5, -11.5, -3, 3, 0, 1.1, 'cover-waist')
    # 3.5 m long (owner, 2026-12-05): with the spawn walls gone, these break the line from base to base
    m.box(-8.75, -7.25, 4.25, 7.75, 0, 2.4, 'cover-head')
    m.box(-8.75, -7.25, -7.75, -4.25, 0, 2.4, 'cover-head')
    m.box(-16, -14, -8.5, -8, 0, 1.1, 'cover-waist')  # waist cover in front of the tunnel mouth

    # North catwalk (high lane): a 3 m deck flush against the north wall (owner, 2026-12-05: no gap
    # behind it to see or drop through), ramp up near each base; its railing runs between the balconies
    m.box(-16, 0, 13, 16, U0, U, 'catwalk')
    m.box(-10, -1.5, 13, 13.15, U, 4.1, 'railing')  # open where the north bridge arrives
    # Low walls out from the railing: crouch cover you can see and shoot over (owner, 2026-12-06: the
    # head-high blocks went). They leave a 1.4 m lane along the wall, which is where bots walk.
    for x in (-10, -5.5):
        m.box(x, x + 0.5, 13.15, 14.6, U, 4.1, 'cover-waist')
    m.ramp(-22, -16, 13, 16, 0, U, '+x')
    for x in (-8, -0.3):
        m.box(x - 0.3, x + 0.3, 14.2, 14.8, 0, U0, 'pillar')

    # The balcony off each base: a 3 m deck joined to the catwalk, open underneath, railed on its two
    # open sides. At its back, against a tall wall, the Carbine waits in an alcove under a high roof.
    m.box(-16, -10, 7, 13, U0, U, 'catwalk')
    for x0, x1 in ((-16, -14.2), (-12.6, -10.15)):
        m.box(x0, x1, 7, 7.15, U, 4.1, 'railing')  # its front, open over the clamber crate
    m.box(-10.15, -10, 7, 10.5, U, 4.1, 'railing')  # its side, open where the ramp from mid arrives
    m.box(-14, -12.8, 5.6, 6.8, 0, 1.1, 'crate')  # clamber up onto it (1.1 + 2.2 >= 3)
    m.ramp(-10, -4, 10.5, 13, 0, U, '-x')  # a ramp up onto it from mid
    m.box(-10.6, -10, 7, 7.6, 0, U0, 'pillar')  # its front corner
    m.box(-16.5, -16, 7, 13, 0, 5.7, 'wall-red')  # the tall wall at its back (west)
    m.box(-16, -12.5, 9.5, 13, 5.4, 5.7, 'roof')  # the alcove's roof
    for z in (9.5, 12.7):
        m.box(-12.8, -12.5, z, z + 0.3, U, 5.4, 'pillar')
    m.point(-14.5, 11.3, U, 'pad-longshot')  # each tower's Longshot (owner, 2026-12-06)

    # South tunnel (low lane): an enclosed corridor with a walkable roof at 3 m. Its north wall has a
    # doorway near each base and one in the middle, under the bridge and in line with the underpass.
    m.box(-12, 0, -16, -10, U0, U, 'roof')  # Red's tunnel ends at the centre line, under Blue's catwalk
    for x0, x1 in ((-12, -7), (-5, -1)):
        m.box(x0, x1, -10.5, -10, 0, U0, 'wall')  # doorways at x -7..-5 and -1..1 (Blue's mirrors at 5..7)
    m.ramp(-18, -12, -16, -13.5, 0, U, '+x')  # up onto the roof from the base side
    m.box(-11.4, -10.2, -9.9, -8.7, 0, 1.2, 'crate')  # clamber onto the roof from mid (1.2 + 2.2 >= 3)
    m.box(-7.5, -7, -12.5, -10.2, U, 4.1, 'cover-waist')  # staggered low walls along the roof
    m.box(-4, -3.5, -16, -13.7, U, 4.1, 'cover-waist')
    # A Carbine on each tunnel roof (owner, 2026-12-06): the roof joins the other team's catwalk, so it is
    # on the same walkway as their tower's Longshot, at your own end: the gun to contest their sniper with
    m.point(-9.5, -13.5, U, 'pad-carbine')
    m.point(0, 0, 0, 'pad-scattergun')  # one, in the underpass under the Core (owner, 2026-12-06: "bottom center")
    # The bridge from the tunnel roof to the Core deck, low walls along both sides
    m.box(-1.5, 0, -10, -4, U0, U, 'catwalk')
    m.box(-1.65, -1.5, -10, -4, U, 4.1, 'railing')

    # Lights (concept/fp-view.png): team strips under the balcony's lip, on its corner pillar, beside
    # the tunnel doorway and round the base's corner; white panels under the catwalk, the balcony,
    # the alcove roof, the deck and the tunnel roof (one over each pad); the Core's violet along the
    # deck's edges.
    m.light(-15.6, -10.6, 6.94, 7.22, 2.6, 2.7, 'red')  # under the balcony's front lip
    m.light(-10.22, -9.94, 7.6, 10.3, 2.6, 2.7, 'red')  # and its side lip
    m.light(-9.8, -4.2, 10.44, 10.5, 0.15, 0.25, 'red')  # along the foot of the ramp up to it
    m.light(-10.45, -10.15, 6.94, 7, 0.3, 2.5, 'red')  # up the corner pillar
    m.light(-9.6, -1, 12.94, 13.22, 2.6, 2.7, 'red')  # under the catwalk's lip, between the balconies
    for x0, x1 in ((-7.3, -7.12), (-4.88, -4.7)):
        m.light(x0, x1, -10, -9.94, 0.3, 2.4, 'red')  # either side of the tunnel doorway
    for z0, z1 in ((15.94, 16), (-16, -15.94)):
        m.light(-W + 0.36, -17, z0, z1, 5.475, 5.725, 'red')  # the end wall's strip runs round the corner
    for z0, z1 in ((7.9, 8.1), (-8.1, -7.9)):
        m.light(-W, -W + 0.06, z0, z1, 0.3, 5.3, 'red')  # uprights on the end wall, either side of the spawns
    for x in (-12, -4):
        m.light(x - 0.6, x + 0.6, 15.1, 15.6, 2.65, 2.7, 'lamp')  # under the catwalk
    m.light(-13.6, -12.4, 9.6, 10.4, 2.65, 2.7, 'lamp')  # under the balcony
    m.light(-14.9, -13.9, 11, 11.6, 5.35, 5.4, 'lamp')  # in the alcove, over the Carbine
    m.light(-0.6, 0.6, -0.6, 0.6, 2.65, 2.7, 'lamp')  # in the underpass
    for x in (-10, -5.5, -0.8):
        m.light(x - 0.6, x + 0.6, -13.25, -12.75, 2.65, 2.7, 'lamp')  # under the tunnel roof (over each pad)
    m.light(-3.8, -1.7, 4, 4.06, 2.76, 2.9, 'core')  # along the deck's back edge, either side of the north bridge
    for z0, z1 in ((4.2, 12.8), (-9.8, -4.2)):
        m.light(-1.56, -1.5, z0, z1, 2.76, 2.9, 'core')  # along both bridges' edges
    m.light(-1.3, -0.1, 8.7, 9.3, 2.65, 2.7, 'lamp')  # under the north bridge
    m.light(-3.8, -1.6, -4.06, -4, 2.76, 2.9, 'core')  # and its front, either side of the bridge

    # Bot routes, one per lane, from the Red base toward the centre (mirrored for Blue)
    for kind, pts in (
        ('route-north', ((-W + 1, 14.5, 0), (-21.5, 14.5, 0), (-16, 14.5, U), (-12, 14.5, U), (-7.5, 15.3, U), (-3, 15.3, U))),
        ('route-mid', ((-W + 1, 0, 0), (-29, 0, 0), (-25.5, 1, 0), (-22.5, 2, 0), (-19, 0, 0), (-14, 4, 0), (-10.5, 0, 0), (-7, 0, 1.5), (-3, 0, U))),
        ('route-south', ((-W + 1, -11, 0), (-24, -11, 0), (-18, -11, 0), (-13.5, -11, 0), (-10, -12.5, 0), (-5.5, -12.5, 0), (-2, -12.5, 0))),
    ):
        for x, z, y in pts:
            m.point(x, z, y, kind, 'red')

    turn_half(m)
    check_half_turn(m)
    return m


def grid():
    m = Map('Grid', 40, 40)
    W = 20
    m.box(-W, W, -W, W, -0.5, 0, 'floor')
    m.box(-W - 0.5, W + 0.5, W, W + 0.5, 0, 6, 'outer')  # the south wall is its mirror
    m.box(-W - 0.5, -W, -W, W, 0, 6, 'outer-red')

    # Sunken cross, 1.5 m deep, ramps out of each arm tip (the floor box is cut by these)
    m.box(-10, 10, -2.5, 2.5, -1.5, -1.5, 'trench')
    m.box(-2.5, 2.5, 2.5, 10, -1.5, -1.5, 'trench')
    m.ramp(-10, -7, -2.5, 2.5, -1.5, 0, '-x')
    m.ramp(-2.5, 2.5, 7, 10, -1.5, 0, '+z')
    m.point(0, 0, -1.5, 'core')
    m.point(0, 6, -1.5, 'pad-scattergun')

    # Red spawn and goal on the west edge
    for z in (1.5, 4.5):  # mirrored to -1.5 and -4.5
        m.point(-18, z, 0, 'spawn', 'red')
    m.point(-17, 0, 0, 'goal', 'red', r=2)
    m.box(-15, -14.5, 3.5, 7.5, 0, 2.5, 'wall-red')

    # North-west corner tower (3 m) with a ramp and a Carbine on top
    m.box(-20, -15, 15, 20, 0, 3, 'tower')
    m.ramp(-15, -9, 16, 19, 0, 3, '-x')
    m.point(-17.5, 17.5, 3, 'pad-carbine')

    # Cover lattice
    m.box(-13, -12, -1.5, 1.5, 0, 1.1, 'cover-waist')
    m.box(-8.5, -6.5, 6.5, 8.5, 0, 2.4, 'cover-head')
    m.box(-14, -12, 10, 12, 0, 2.4, 'cover-head')
    m.box(-6.5, -3.5, 13.5, 14.5, 0, 1.1, 'cover-waist')
    m.box(-1.5, 1.5, 12, 13, 0, 1.1, 'cover-waist')

    mirror_z(m)
    mirror_x(m)
    check_mirror(m, 'x')
    check_mirror(m, 'z')
    return m


def relay():
    """Breakout-style: spawn rooms you can't see out of, three lanes split by tall walls, lots of cover."""
    m = Map('Relay', 64, 40)
    W, D = 32, 20
    H = 3.5  # sight-blocking walls: too high to clamber (>= 3 m)
    m.box(-W, W, -D, D, -0.5, 0, 'floor')
    m.box(-W - 0.5, W + 0.5, D, D + 0.5, 0, 6, 'outer')
    m.box(-W - 0.5, W + 0.5, -D - 0.5, -D, 0, 6, 'outer')
    m.box(-W - 0.5, -W, -D, D, 0, 6, 'outer-red')

    # Red spawn room (x -32..-26) behind a tall wall with three exits: north, mid, south
    for z in (-4.5, -1.5, 1.5, 4.5):
        m.point(-30, z, 0, 'spawn', 'red')
    m.point(-29, 0, 0, 'goal', 'red', r=2)
    # Wide exits and nothing right outside them (issue #6: too many walls to get round at the start);
    # the walls that stop the spawns seeing each other stand in the middle of the map instead.
    for z0, z1 in ((-20, -16), (-10.5, -2.5), (2.5, 10.5), (16, 20)):
        m.box(-26, -25.5, z0, z1, 0, H, 'wall-red')

    # Lane dividers (z = +-7.25), tall, with a doorway near each base and one at the centre line
    for z0, z1 in ((7, 7.5), (-7.5, -7)):
        m.box(-20, -13, z0, z1, 0, H, 'wall')
        m.box(-10, -1.5, z0, z1, 0, H, 'wall')
    m.point(0, 7.25, 0, 'pad-longshot')  # in the centre doorway between mid and north: seen from both

    # Mid lane: the Core on a raised platform, a ramp up from each side, cover staggered around it
    m.box(-4, 4, -4, 4, 0, 1.5, 'platform')
    m.ramp(-8, -4, -1.5, 1.5, 0, 1.5, '+x')
    m.point(0, 0, 1.5, 'core')
    m.box(-1, 1, -0.6, 0.6, 1.5, 3.9, 'cover-head')  # a pillar on the platform
    m.box(-10.5, -10, -2.2, 2.2, 0, H, 'wall')  # a tall wall before each ramp: the spawns can't see each other down the mid lane
    m.box(-17, -16, -2.5, 2.5, 0, 1.1, 'cover-waist')
    m.box(-12.5, -11, 3, 4.5, 0, 2.4, 'cover-head')
    m.box(-12.5, -11, -4.5, -3, 0, 2.4, 'cover-head')
    m.box(-7, -6, 4.5, 7, 0, 2.4, 'cover-head')  # against the divider: closes the line along it
    m.box(-7, -6, -7, -4.5, 0, 2.4, 'cover-head')

    # North lane: a 3 m gallery along the outer wall (ramp up near each base), open floor with cover below
    m.box(-14, 14, 16, 20, 2.7, 3, 'catwalk')
    m.box(-14, 14, 16, 16.15, 3, 4.1, 'railing')
    m.ramp(-20, -14, 16, 20, 0, 3, '+x')
    for x in (-9, -3):
        m.box(x - 0.3, x + 0.3, 17.7, 18.3, 0, 2.7, 'pillar')
    m.point(-10, 18, 3, 'pad-carbine')
    m.box(-17, -15.5, 9.5, 11, 0, 2.4, 'cover-head')
    m.box(-9, -8, 10.5, 14, 0, 1.1, 'cover-waist')
    m.box(-4.5, -3, 9, 10.5, 0, 2.4, 'cover-head')
    m.box(-1, 1, 12, 15.5, 0, 2.4, 'cover-head')  # centre block: no straight look down the lane

    # South lane: a sunken trench (1.5 m deep) with a ramp out at each end, a ledge behind it
    m.box(-18, 18, -16, -11, -1.5, -1.5, 'trench')
    m.ramp(-18, -15, -16, -11, -1.5, 0, '-x')
    m.point(-8, -13.5, -1.5, 'pad-scattergun')
    m.box(-1, 1, -16, -12.6, -1.5, 2.4, 'cover-head')  # centre block: head-high above the floor so nobody sees the lane end to end; a gap on its north side lets you through
    m.box(-12, -10.8, -19.5, -18, 0, 1.2, 'crate')
    m.box(-5, -3.5, -19, -17.5, 0, 2.4, 'cover-head')
    m.box(-9, -8, -10.5, -9, 0, 1.1, 'cover-waist')
    m.box(-15, -13.5, -9.5, -8, 0, 2.4, 'cover-head')

    # Bot routes, one per lane, from the Red base toward the centre (mirrored for Blue)
    for kind, pts in (
        ('route-north', ((-24, 13.5, 0), (-18.5, 12.5, 0), (-12, 12, 0), (-5.5, 12, 0), (-2, 9, 0))),
        ('route-mid', ((-24, 0, 0), (-23.5, 5, 0), (-19, 4.5, 0), (-14, 0, 0), (-9, 2.5, 0), (-5, 5.5, 0))),
        ('route-south', ((-24, -13.5, 0), (-20, -13.5, 0), (-13, -13.5, -1.5), (-6, -13.5, -1.5), (-2.5, -13.5, -1.5))),
    ):
        for x, z, y in pts:
            m.point(x, z, y, kind, 'red')

    mirror_x(m)
    check_mirror(m, 'x')
    return m


def circuit():
    """Team Deathmatch's map: a ring of yards and rooms round a walled courtyard, with no dead ends.

    With respawns a map needs somewhere safe to come back, wherever the fight is. So the places you
    spawn are spread round the outside, behind tall walls (the two home yards and four corner rooms),
    each with a way out at either end, and nothing looks down on any of them: the only high ground is
    the hub in the very middle, walled on the sides that face the yards. Mirrored both ways."""
    m = Map('Circuit', 48, 40)
    W, D = 24, 20
    H = 3.5  # sight-blocking walls: too high to clamber (>= 3 m)
    m.box(-W, W, -D, D, -0.5, 0, 'floor')
    m.box(-W - 0.5, W + 0.5, D, D + 0.5, 0, 6, 'outer')  # the south wall is its mirror
    m.box(-W - 0.5, -W, -D, D, 0, 6, 'outer-red')

    # The courtyard (x -14.5..14.5, z -11..11): tall walls round it, open at its four corners and
    # in the middle of its north and south sides. Its west wall is the back of Red's home yard.
    m.box(-15, -14.5, -7, 7, 0, H, 'wall-red')
    m.box(-12, -3, 11, 11.5, 0, H, 'wall')

    # Red's home yard (x -24..-15): where the match starts, hidden from the courtyard by the wall
    for z in (1.2, 3.6):
        m.point(-22, z, 0, 'spawn', 'red')
    # A tall baffle off the end wall closes each end of the yard to 5.5 m: it hides the start points
    # from the corner rooms, and breaks the line that would run down the whole west side door to door
    m.box(-24, -20.5, 6.5, 7, 0, H, 'wall')
    m.box(-19, -17.5, 7.5, 9.5, 0, 2.4, 'cover-head')  # in the way out: no line from the courtyard's corner into the yard

    # The north-west corner room (x -24..-15.5, z 11.5..20): a way out by the west wall and one by
    # the north wall, at opposite ends, so nobody can hold both; its inner corner is roofed, which
    # also keeps lobbed grenades off whoever has just come back there.
    m.box(-21, -15, 11, 11.5, 0, H, 'wall')  # its south wall: the door is the 3 m by the outer wall
    m.box(-15.5, -15, 11.5, 17, 0, H, 'wall')  # its east wall: the door is the 3 m by the north wall
    m.box(-21, -15, 11, 15.5, H, H + 0.3, 'roof')
    m.box(-19.6, -18.6, 15.6, 16.6, 0, 2.4, 'cover-head')  # breaks the line from door to door
    for x, z in ((-16.8, 13.8), (-19.2, 12.8)):  # both in the roofed corner, out of sight of both doors
        m.point(x, z, 0, 'respawn')

    # The hub: a 1.5 m platform in the middle with the Longshot on it. A ramp climbs to it from the
    # north and the south; head-high walls close its west and east sides, so neither yard sees the
    # other across it, and a post at the top of each ramp breaks the line from ring to ring.
    m.box(-4, 4, -3, 3, 0, 1.5, 'platform')
    m.box(-4, -3.5, -3, 3, 1.5, 3.9, 'cover-head')
    m.ramp(-2.5, 2.5, 3, 6, 0, 1.5, '-z')
    m.box(-0.5, 0.5, 1.7, 2.7, 1.5, 3.9, 'cover-head')
    m.point(0, 0, 1.5, 'pad-longshot')

    # Courtyard cover, and the Scattergun against the back of each yard's wall
    m.point(-12.5, 0, 0, 'pad-scattergun')
    m.box(-10.5, -10, -2, 2, 0, 1.1, 'cover-waist')
    m.box(-9.5, -8.5, 4.5, 8, 0, 2.4, 'cover-head')
    m.box(-6.5, -5.5, 8.3, 9.3, 0, 1.1, 'crate')

    # The north ring (z 11.5..20): the Carbine in its middle, behind a block that hides it from the
    # courtyard door, and a 1.5 m step against the outer wall on each side of it
    m.point(0, 17, 0, 'pad-carbine')
    m.box(-1.5, 1.5, 13.5, 14.5, 0, 2.4, 'cover-head')
    m.box(-8, -4, 17.5, 20, 0, 1.5, 'platform')
    m.ramp(-11, -8, 17.5, 20, 0, 1.5, '+x')
    m.box(-12.5, -11.5, 13, 14, 0, 1.1, 'crate')

    # Lights: team strips on the corner rooms' walls and up the end wall (the yard's own wall carries
    # the team trim), a white lamp under each room's roof, the hub's edges in violet
    m.light(-21, -15, 10.94, 11, 2.9, 3.1, 'red')
    m.light(-14.94, -14.88, 11.5, 17, 2.9, 3.1, 'red')
    m.light(-24, -23.94, 7.9, 8.1, 0.3, 5.3, 'red')
    m.light(-18.6, -17.4, 12.9, 13.9, 3.45, 3.5, 'lamp')
    m.light(-3.4, -2.6, 3, 3.06, 1.26, 1.4, 'core')
    m.light(-4.06, -4, 0.2, 2.8, 1.26, 1.4, 'core')

    mirror_z(m)

    # Bot routes from the Red yard toward the centre (mirrored for Blue): round by the north rooms and
    # ring, through the courtyard, round by the south
    for kind, sz in (('route-north', 1), ('route-south', -1)):
        for x, z in ((-19, 5), (-22.5, 9.5), (-22.5, 13), (-20.5, 18.2), (-13.5, 18.5), (-12, 15.5), (-6, 14.5), (-2.5, 12.5)):
            m.point(x, sz * z, 0, kind, 'red')
    for x, z in ((-22, 0), (-18, 7), (-13.5, 8.5), (-11.5, 3), (-6.5, 5), (-2, 7.5)):
        m.point(x, z, 0, 'route-mid', 'red')

    mirror_x(m)
    check_mirror(m, 'x')
    check_mirror(m, 'z', skip_points=('route-',))
    return m


def curved_ramp(m, a0, a1, a2, r0, r1, top, cell=1.0):
    """A ramp that curves round the middle of the map, between radii r0 and r1: it climbs from the
    ground at angle a0 to `top` at a1 and stays level to a2 (degrees from +x toward +z; a0 > a1 > a2,
    so it turns clockwise seen from above as it climbs). The map has only straight ramps, so it is
    built of square cells `cell` metres across, each a straight ramp along the way it climbs there, on
    a block up to its low edge. Cell centres sit on whole multiples of the cell size, so the bots'
    walking grid (odd whole metres) never lands on a seam. Returns the pieces, so the caller can also
    add the other team's copy."""
    def h(x, z):
        a = math.degrees(math.atan2(z, x)) % 360
        return max(0.0, min(1.0, (a0 - a) / (a0 - a1))) * top if a <= a0 + 5 else 0.0
    pieces = []
    n = int(r1 / cell) + 1
    c2 = cell / 2
    for i in range(-n, n + 1):
        for j in range(-n, n + 1):
            cx, cz = i * cell, j * cell
            d = math.hypot(cx, cz)
            a = math.degrees(math.atan2(cz, cx)) % 360
            if not (r0 <= d < r1 and a2 <= a <= a0):
                continue
            x0, x1, z0, z1 = cx - c2, cx + c2, cz - c2, cz + c2
            hx0, hx1, hz0, hz1 = h(x0, cz), h(x1, cz), h(cx, z0), h(cx, z1)
            if max(hx0, hx1, hz0, hz1) < 0.05:
                continue
            if abs(hx1 - hx0) >= abs(hz1 - hz0):
                lo, hi, rise = min(hx0, hx1), max(hx0, hx1), '+x' if hx1 > hx0 else '-x'
            else:
                lo, hi, rise = min(hz0, hz1), max(hz0, hz1), '+z' if hz1 > hz0 else '-z'
            lo, hi = round(lo, 3), round(hi, 3)
            if hi - lo < 0.02:
                pieces.append(('box', x0, x1, z0, z1, 0, hi))
                continue
            if lo > 0.02:
                pieces.append(('box', x0, x1, z0, z1, 0, lo))
            pieces.append(('ramp', x0, x1, z0, z1, lo, hi, rise))
    return pieces


def disc(m, r0, r1, y0, y1, kind, skip=lambda x, z: False, cell=1.0):
    """The Red half (x <= 0) of a round piece from radius r0 to r1 about the map's centre, in square
    cells `cell` metres across: every cell whose centre is in the band (and not skipped) is solid, and
    each column's run of cells is one box. Cell centres sit on whole multiples of the cell size, so with
    1 m cells the edges are on half metres and with 0.5 m cells on quarter metres: the bots' walking
    grid (odd whole metres) always lands inside a cell, never on a seam. mirror_x makes the other half.
    The bake draws the piece as a true ring (round_shape), so the cells only shape what you collide
    with; smaller cells keep that within a quarter metre of what you see."""
    n = int(r1 / cell) + 1
    h = cell / 2
    for i in range(0, n + 1):
        cx = -i * cell
        x0, x1 = (cx - h, cx + h) if i else (-h, 0)  # the middle column is half a cell wide
        run = None
        for j in range(-n, n + 2):
            cz = j * cell
            on = j <= n and r0 <= (cx * cx + cz * cz) ** 0.5 < r1 and not skip(cx, cz)
            if on and run is None:
                run = cz - h
            if not on and run is not None:
                m.box(x0, x1, run, cz - h, y0, y1, kind)
                run = None


def minus(rect, holes):
    """A rectangle (x0, x1, z0, z1) less every hole that overlaps it, as rectangles."""
    pieces = [rect]
    for hx0, hx1, hz0, hz1 in holes:
        nxt = []
        for x0, x1, z0, z1 in pieces:
            if hx0 >= x1 or hx1 <= x0 or hz0 >= z1 or hz1 <= z0:
                nxt.append((x0, x1, z0, z1))
                continue
            if hx0 > x0:
                nxt.append((x0, hx0, z0, z1))
            if hx1 < x1:
                nxt.append((hx1, x1, z0, z1))
            mx0, mx1 = max(x0, hx0), min(x1, hx1)
            if hz0 > z0:
                nxt.append((mx0, mx1, z0, hz0))
            if hz1 < z1:
                nxt.append((mx0, mx1, hz1, z1))
        pieces = nxt
    return pieces


def arcs_of(on, step=1):
    """The runs of angles (degrees, from +x toward +z) where on(angle) holds, as [from, to] pairs."""
    flags = [on(a) for a in range(0, 360, step)]
    if all(flags):
        return [[0, 360]]
    start = flags.index(False)  # begin the walk at a gap, so no run wraps past 360
    runs, run = [], None
    for k in range(start, start + len(flags) + 1):
        a, f = k * step, flags[k % len(flags)]
        if f and run is None:
            run = a
        if not f and run is not None:
            runs.append([run % 360, run % 360 + (a - run)])
            run = None
    return runs


def round_shape(m, r0, r1, y0, y1, surface):
    """Record that the boxes of kind `surface` between heights y0 and y1 in the band r0..r1 (built by
    disc) are drawn as a true ring: its arcs are where those boxes are, sampled round the band's middle."""
    boxes = [b for b in m.boxes if b['kind'] == surface and b['y0'] == y0 and b['y1'] == y1]
    def on(a):
        c, s_ = math.cos(math.radians(a + 0.5)), math.sin(math.radians(a + 0.5))
        return any(b['x0'] <= r * c <= b['x1'] and b['z0'] <= r * s_ <= b['z1'] for b in boxes for r in ((r0 + r1) / 2,))
    m.shapes.append(dict(kind='ring', r0=r0, r1=r1, y0=y0, y1=y1, surface=surface, arcs=arcs_of(on)))


def ramp_edges(m, surface_of, min_width=2):
    """A thin glowing strip along both sides of each ramp at least min_width wide, on its slope."""
    for r in m.ramps:
        along_x = r['rise'] in ('+x', '-x')
        if (r['z1'] - r['z0'] if along_x else r['x1'] - r['x0']) < min_width:
            continue
        lo, hi = (r['y0'], r['y1'])
        surface = surface_of(r)
        if along_x:
            xa, xb = (r['x0'], r['x1']) if r['rise'] == '+x' else (r['x1'], r['x0'])
            for z in (r['z0'] + 0.08, r['z1'] - 0.08):
                m.shapes.append(dict(kind='edge', a=[xa, lo, z], b=[xb, hi, z], surface=surface))
        else:
            za, zb = (r['z0'], r['z1']) if r['rise'] == '+z' else (r['z1'], r['z0'])
            for x in (r['x0'] + 0.08, r['x1'] - 0.08):
                m.shapes.append(dict(kind='edge', a=[x, lo, za], b=[x, hi, zb], surface=surface))


def atrium():
    """Two keeps facing each other across a round two-floor hall, with a roofed room at the deck's height
    on each flank. For Elimination and Team Deathmatch, 3v3 or 4v4.

    Each keep is a solid block; the team starts on its roof terrace, under a canopy, with one big ramp
    down the front and one down each side. The rotunda in the middle plays like Halo 2's Sanctuary: the
    Hammer in the very middle of an open ground floor, a deck above that looks down on it, two
    curved ramps up the inside and a walkway from each flank. Each flank's room is built against the
    walkway's ramp, with windows over the middle and a ramp in at each end; the two flanks are the same,
    the Longshot in the south room. A tall wall across each flank keeps it from being one long open
    line. Mirrored east to west (the rotunda's ramps are each other's half turn).

    Sized like a Halo 2 arena (0.37.0): about 14 s keep to keep at a walk, 10 s at a sprint."""
    m = Map('Atrium', 88, 56)
    W, D = 44, 28
    H = 3.5  # sight-blocking walls: too high to clamber
    U0, U = 2.7, 3  # the roof terrace's slab: its underside and its top
    m.box(-W, W, -D, D, -0.5, 0, 'floor')
    m.box(-W - 0.5, W + 0.5, D, D + 0.5, 0, 6, 'outer')
    m.box(-W - 0.5, W + 0.5, -D - 0.5, -D, 0, 6, 'outer')
    m.box(-W - 0.5, -W, -D, D, 0, 6, 'outer-red')

    # Red's keep (x -44..-35, z -8..8; its edges sit on the bots' 2 m walking grid, so the roof's edges
    # join up): a solid block with no room inside (owner, 2026-12-08). The team starts on top, on the
    # roof terrace under a canopy on pillars, with waist-high railings round it and few walls.
    for x, z in ((-42, -1.3), (-42, 1.3), (-39.5, -1.3), (-39.5, 1.3)):
        m.point(x, z, U, 'spawn', 'red')
    m.box(-44, -35.5, -8, 8, 0, U, 'platform')
    m.box(-35.5, -35, -8, 8, 0, U, 'wall-red')  # its front face
    m.point(-43, 6, U, 'pad-carbine')
    # Railings round the terrace, open for the big ramp down the front and the one down each side
    for z0, z1 in ((-8, -4), (4, 8)):
        m.box(-35.5, -35, z0, z1, U, U + 1.1, 'railing')
    for x0, x1 in ((-44, -41), (-38, -35.5)):
        m.box(x0, x1, 7.5, 8, U, U + 1.1, 'railing')
        m.box(x0, x1, -8, -7.5, U, U + 1.1, 'railing')
    # Three ramps (owner, 2026-12-08: "a ramp on each side of the base", "1 big ramp in the front instead
    # of two"): one 8 m wide down the middle of the front, one down each side, each with a side wall
    # each side of it: up the ramp, not onto its side
    m.ramp(-35, -29, -4, 4, 0, U, '-x')
    m.box(-35, -29, 4, 4.3, 0, U, 'wall')
    m.box(-35, -29, -4.3, -4, 0, U, 'wall')
    for z0, z1, rise in ((8, 14, '-z'), (-14, -8, '+z')):
        m.ramp(-41, -38, z0, z1, 0, U, rise)
        m.box(-41.3, -41, z0, z1, 0, U, 'wall')
        m.box(-38, -37.7, z0, z1, 0, U, 'wall')
    # The canopy over the terrace, on six pillars
    m.box(-44, -35, -8, 8, 6.2, 6.5, 'roof')
    for x0, x1, z0, z1 in ((-35.6, -35, 7.4, 8), (-35.6, -35, -8, -7.4), (-35.6, -35, 4, 4.6), (-35.6, -35, -4.6, -4), (-44, -43.4, 7.4, 8), (-44, -43.4, -8, -7.4)):
        m.box(x0, x1, z0, z1, U, 6.2, 'pillar')

    # The rotunda (owner, 2026-12-08: "a circular structure that has 2 levels that the players can
    # enter, with walkways to them from the sides"): a round hall 20 m across, built of 1 m blocks.
    # Played like Sanctuary's middle (owner, 2026-12-08: "a power weapon at the bottom, and you fight
    # over the lower middle, but the top middle is the real power position"). Ground floor: open all
    # round under the deck, which stands on eight pillars, the Hammer in a well round the core, and
    # a solid core 7 m across that rises above the roof, so no line runs through it from one base to the
    # other. Upper floor: a ring of deck round the well, open at its inner edge so the top looks down on
    # the Hammer, behind a parapet that is head-high where it faces the bases. No way up from
    # inside: the top is reached only by the walkway from each flank.
    R, CORE, WELL, F0, F = 10, 3.5, 6, 3.2, 3.5  # outer radius, core radius, the well's, the deck's underside and top
    for a in (112.5, 157.5, 202.5, 247.5):  # the pillars, between the four ways in (mirrored)
        px, pz = round(9.4 * math.cos(math.radians(a)), 2), round(9.4 * math.sin(math.radians(a)), 2)
        m.box(px - 0.6, px + 0.6, pz - 0.6, pz + 0.6, 0, F0, 'pillar')
    # The curved ramps' cells (and their half-turn twins) reach a little past the well's edge: the deck
    # leaves those cells to them, so nothing stands on a ramp.
    spiral = [p[1:5] for p in curved_ramp(m, 180, 70, 50, 3, 6, F, cell=0.5)]
    spiral += [(-x1, -x0, -z1, -z0) for x0, x1, z0, z1 in spiral]
    # (the deck itself goes in with the curved ramps, below)
    disc(m, R - 1, R, F, F + 1.1, 'railing', skip=lambda x, z: abs(x) < 2, cell=0.5)  # the parapet, open to each walkway
    # Where it faces a base it is higher (owner, 2026-12-08: "the top side walls facing the spawns should
    # be half height for some of the wall"): chest-high (1.25 m) across the middle, straight opposite
    # the start points, so the top can see and shoot over it toward the base, and head-high either side
    # of that to duck behind. Even the chest-high part stands above the eyes of someone on a keep's
    # roof, so the two roofs still can't see each other over the middle.
    facing = lambda z: abs(z) <= 7
    disc(m, R - 1, R, F + 1.1, F + 1.25, 'wall', skip=lambda x, z: not facing(z), cell=0.5)
    disc(m, R - 1, R, F + 1.25, F + 1.9, 'wall', skip=lambda x, z: not facing(z) or abs(z) < 3, cell=0.5)
    m.point(0, 0, 0, 'pad-hammer')  # in the very middle, at the bottom of the well (owner, 2026-12-08: "on atrium replace the scattergun with hammer")
    # The walkways: a bridge north and south from the deck to a landing, with a ramp up to the landing
    # from the base's side (and, mirrored, from the other's)
    for z0, z1, l0, l1, r0, r1 in ((R - 0.5, 16, 16, 19, 16, 19), (-16, -R + 0.5, -19, -16, -19, -16)):
        m.box(-1.5, 0, z0, z1, F0, F, 'catwalk')
        m.box(-3, 0, l0, l1, 0, F, 'platform')
        m.ramp(-13, -3, r0, r1, 0, F, '+x')

    # Between keep and rotunda: a 25 m run with blocks to move between. (Owner, 2026-12-25: the low wall
    # at the foot of the big ramp, the loose crates, the block at the back of the north yard and the one
    # before the north flank's tall wall went, and the south yard's long block is half as long: they hid
    # nobody that another piece didn't, and were in the way.)
    m.box(-25, -23.5, 4.5, 6.5, 0, 2.4, 'cover-head')
    m.box(-25, -23.5, -6.5, -4.5, 0, 2.4, 'cover-head')
    m.box(-19, -17.5, 0.5, 3, 0, 2.4, 'cover-head')
    m.box(-37, -33.5, -15, -13.5, 0, 2.4, 'cover-head')  # cover in the yard south of the keep

    # The yards beside the keep, and the flanks' open ground
    m.box(-37, -33.5, 13.5, 15, 0, 2.4, 'cover-head')  # cover in the yard north of the keep
    m.box(-20, -19.5, 11, 19, 0, H, 'wall')  # a tall wall across the north flank: no line down the whole flank
    m.box(-26, -24.5, 9.5, 11.5, 0, 2.4, 'cover-head')
    m.box(-26, -24.5, -11.5, -9.5, 0, 2.4, 'cover-head')
    m.box(-12, -10.5, -14.5, -12.5, 0, 2.4, 'cover-head')  # beside the south walkway ramp, not on it
    m.box(-20, -19.5, -18, -11, 0, H, 'wall')  # a tall wall across the terraces: no line down the whole flank
    m.box(-27, -25.5, -21, -19, 0, 2.4, 'cover-head')

    # A room on each flank (owner, 2026-12-08: "the right side of the middle to be an upper level, that
    # is like a room, there shouldn't be space between the existing ramp and the platform on the far
    # right, and the left side should be a mirror of that"): a floor at the deck's height (x -13..13,
    # z 19..28 from the middle), built hard against the walkway's ramp and landing so the ramp climbs
    # along its wall and opens into it at the top. A roof on pillars over it, windows (a railing and a
    # header) toward the middle, a door onto the landing, and a ramp in at each end from the base's
    # side. The Longshot is in the south room. A walled bay in each corner, open toward the base, is
    # somewhere to come back in Team Deathmatch.
    for s in (1, -1):
        z = lambda a, b: (min(s * a, s * b), max(s * a, s * b))  # a span measured from the middle, on this side
        m.box(-13, 0, *z(19, 28), 0, F, 'platform')  # the room's floor, solid down to the ground
        m.ramp(-20, -13, *z(24, 28), 0, F, '+x')  # in at the end, from the base's side
        m.box(-20, -13, *z(23.7, 24), 0, F, 'wall')
        m.box(-13, -12.5, *z(19, 24), F, 6.5, 'wall')  # the end wall, beside the door at the ramp's top
        m.box(-13, 0, *z(27.5, 28), F, 6.5, 'wall')  # the back wall
        for x0, x1 in ((-8.3, -7.7), (-3.6, -3)):  # pillars between the windows, and beside the door
            m.box(x0, x1, *z(19, 19.5), F, 6.5, 'pillar')
        for x0, x1 in ((-12.5, -8.3), (-7.7, -3.6)):  # the windows: a railing and a header over them
            m.box(x0, x1, *z(19, 19.4), F, F + 1.1, 'railing')
            m.box(x0, x1, *z(19, 19.5), F + 2.4, 6.5, 'wall')
        m.box(-3, 0, *z(19, 19.5), F + 2.4, 6.5, 'wall')  # over the door onto the landing
        m.box(-13, 0, *z(19, 28), 6.5, 6.8, 'roof')
        m.box(-32, -31.5, *z(21.5, 28), 0, H, 'wall')  # the corner bay
        m.box(-37.5, -31.5, *z(21.5, 22), 0, H, 'wall')
        for x, zz in ((-33.2, 26.6), (-34.8, 24)):
            m.point(x, s * zz, 0, 'respawn')
    m.point(0, -25, F, 'pad-longshot')
    m.box(-6, -5, -24, -23, F, F + 1.1, 'crate')
    m.box(-6, -5, 23, 24, F, F + 1.1, 'crate')

    # Lights: a team strip along the keep's front either side of its ramp, a white lamp under its canopy,
    # in each flank room and under the rotunda's deck, violet in the floor round the Hammer
    for z0, z1 in ((4.3, 8), (-8, -4.3)):
        m.light(-34.94, -34.88, z0, z1, 2.5, 2.7, 'red')
    m.light(-40.6, -39.4, -0.5, 0.5, 6.15, 6.2, 'lamp')
    for s in (1, -1):
        m.light(-9.6, -8.4, min(s * 23, s * 24), max(s * 23, s * 24), 6.45, 6.5, 'lamp')  # under each room's roof
    m.light(-1.6, -1.5, -1.6, 1.6, 0, 0.03, 'core')  # set into the floor round the Hammer
    m.light(-6.6, -5.4, 5.5, 6.5, 3.15, 3.2, 'lamp')

    # Bot routes from Red's keep toward the middle (mirrored for Blue)
    # (north down the side ramp and up through the flank room, the middle down the front ramp, the south
    # down the other side ramp and along the ground)
    for x, z, y in ((-39, 4.5, U), (-39.5, 7, U), (-39.5, 11, 1.5), (-39.5, 15.5, 0), (-32, 17, 0), (-28, 19, 0), (-22, 26, 0), (-16.5, 26, 1.75), (-10, 25, F), (-1.5, 21, F), (-1.5, 17.5, F)):
        m.point(x, z, y, 'route-north', 'red')
    for x, z, y in ((-39, 3.5, U), (-36.5, 2, U), (-32, 2, 1.5), (-27, 3.5, 0), (-21, -1.5, 0), (-15, 0, 0), (-11, 0, 0)):
        m.point(x, z, y, 'route-mid', 'red')
    for x, z, y in ((-39, -4.5, U), (-39.5, -7, U), (-39.5, -11, 1.5), (-39.5, -16, 0), (-30, -16.5, 0), (-25, -16, 0), (-16, -19, 0), (-8, -14, 0), (-3, -15, 0)):
        m.point(x, z, y, 'route-south', 'red')

    mirror_x(m)
    check_mirror(m, 'x')
    # The two curved ramps up the inside of the well (owner, 2026-12-08: "add ramps up on both sides of
    # the interior, should be curved ramps"): Red's climbs from its side of the well round the north
    # to the deck, Blue's the same from its side round the south. They are each other's half turn,
    # not mirror image, so they go in after the check.
    flip = {'+x': '-x', '-x': '+x', '+z': '-z', '-z': '+z'}
    for p in curved_ramp(m, 180, 70, 50, 3, 6, F, cell=0.5):
        for rot in (False, True):
            x0, x1, z0, z1 = (-p[2], -p[1], -p[4], -p[3]) if rot else p[1:5]
            if p[0] == 'box':
                m.box(x0, x1, z0, z1, p[5], p[6], 'platform')
            else:
                m.ramp(x0, x1, z0, z1, p[5], p[6], flip[p[7]] if rot else p[7])
    # The deck goes in with them: it leaves their cells to them, so its gaps are each other's half turn
    # too (mirrored, Red's gaps would land where Blue has no ramp and leave holes in its edge).
    deck = Map('deck', 0, 0)
    disc(deck, WELL, R, F0, F, 'platform', cell=0.5)
    for b in deck.boxes:
        for x0, x1, z0, z1 in minus((b['x0'], b['x1'], b['z0'], b['z1']), spiral):
            m.box(x0, x1, z0, z1, b['y0'], b['y1'], 'platform')
            m.box(-x1, -x0, -z1, -z0, b['y0'], b['y1'], 'platform')

    # How the bake draws the rotunda (owner, 2026-12-08: "is there a way to make things less blocky"):
    # true rings and smooth curved ramps in place of their half-metre cells, which stay what you collide
    # with; a violet strip round the deck's lip and along both edges of each curved ramp, and a strip
    # along the sides of every straight ramp (the team's colour on a keep's, white elsewhere), as in
    # concept/fp-view.png. Looks only.
    round_shape(m, WELL, R, F0, F, 'platform')
    round_shape(m, R - 1, R, F, F + 1.1, 'railing')
    round_shape(m, R - 1, R, F + 1.1, F + 1.25, 'wall')
    round_shape(m, R - 1, R, F + 1.25, F + 1.9, 'wall')
    for turn in (0, 180):
        m.shapes.append(dict(kind='spiral', r0=3, r1=WELL, a0=180, a1=70, a2=50, top=F, turn=turn, edge='lamp'))
    def ramp_h(a):  # how high the curved ramps are at angle a, on either side (the lip's strip stops where they meet the deck)
        return max(max(0.0, min(1.0, (180 - (a - t) % 360) / 110)) * F if 50 <= (a - t) % 360 <= 185 else 0.0 for t in (0, 180))
    m.shapes.append(dict(kind='ring', r0=WELL - 0.03, r1=WELL, y0=F - 0.2, y1=F - 0.1, surface='core', arcs=arcs_of(lambda a: ramp_h(a + 0.5) < F - 0.4)))
    ramp_edges(m, lambda r: ('red' if r['x0'] < 0 else 'blue') if abs(r['x0'] + r['x1']) / 2 > 28 else 'lamp')
    return m


def poly_block(m, pts, y0, y1, kind):
    """A block with slanted sides: half-metre strips to collide with, and a "poly" shape the bake draws
    smooth in their place. The strips' seams sit on quarter metres, off the bots' 2 m walking grid
    (a grid point on a seam would belong to neither strip)."""
    m.shapes.append(dict(kind='poly', pts=[list(p) for p in pts], y0=y0, y1=y1, surface=kind))
    zs = [z for _, z in pts]
    cuts = [min(zs)]
    while cuts[-1] < max(zs):
        cuts.append(min(max(zs), (math.floor(cuts[-1] * 2 + 0.5) + 0.5) / 2))
    centred = {(-x, z) for x, z in pts} == {tuple(p) for p in pts}
    rows = []
    for z0, z1 in zip(cuts, cuts[1:]):
        mid = (z0 + z1) / 2
        xs = sorted(xa + (mid - za) / (zb - za) * (xb - xa) for (xa, za), (xb, zb) in zip(pts, pts[1:] + pts[:1]) if (za <= mid) != (zb <= mid))
        for a, b in zip(xs[::2], xs[1::2]):
            a, b = round(a * 2) / 2, round(b * 2) / 2
            if b <= a or (centred and a + b > 0):  # mirror_x copies the western strips to the east
                continue
            same = next((r for r in rows if r[0] == a and r[1] == b and r[3] == z0), None)
            if same:
                same[3] = z1
            else:
                rows.append([a, b, z0, z1])
    for r in rows:
        m.box(*r, y0, y1, kind)


def drillyard():
    """Halo 3's The Pit, laid out as closely as Livefire's kit allows (owner, 2026-12-30: "I want to make
    a map like the pitt. It should follow the same layout of the bases and the middle sections, matching
    the elevations as best as possible"). For Breakout and Team Deathmatch, 3v3 or 4v4.

    Traced from a floor plan of that map, so the horizontal positions below are in the trace's own units:
    X(335) is the centre line, Z counts down from the north, and one unit is 0.24 m (about a fifth to a
    quarter longer each way than The Pit, for sprint). No heights are published: these are read from pictures.

    North: a runway along the outer wall, an alley sunk below it and the control room on top of the alley.
    Middle: a yard either side of the centre platform, a bridge from the platform to the control room, and a
    hall through the centre block. South: the long hall, joining the two bases. Each base: a tower over a
    small room, a ramp down to the base deck, and the base room behind the deck."""
    m = Map('Drillyard', 108, 84)
    K = 0.24
    X = lambda px: round((px - 335) * K * 2) / 2
    Z = lambda py: round((408.5 - py) * K * 2) / 2
    W, D, TOP = 54, 42, 9
    ALLEY, YARD, COURT, BASIN, ROOM, BASE, HALL, TOWER = -2, 0, 1.2, 2.4, 3, 3.6, 4.6, 5

    def box(x0, x1, n, s, y0, y1, kind):  # a piece that reaches the centre line spans it
        m.box(X(x0), -X(x0) if x1 == 335 else X(x1), Z(s), Z(n), y0, y1, kind)

    def ramp(x0, x1, n, s, y0, y1, rise):
        m.ramp(X(x0), -X(x0) if x1 == 335 else X(x1), Z(s), Z(n), y0, y1, rise)

    def rail(x0, x1, n, s, y):
        box(x0, x1, n, s, y, y + 1.1, 'railing')

    def poly(pts, y0, y1, kind):
        p = [(X(a), Z(b)) for a, b in pts]
        twin = [(-x, z) for x, z in reversed(p)]
        if any(a == 335 for a, _ in pts):  # it reaches the centre line: one piece with its mirror image
            k = next(i for i in range(len(p)) if p[i][0] == 0 and p[(i + 1) % len(p)][0] == 0)
            half = p[k + 1:] + p[:k + 1]
            poly_block(m, half[1:-1] + [(-x, z) for x, z in reversed(half[1:-1])], y0, y1, kind)
        else:
            poly_block(m, p, y0, y1, kind)
            m.shapes.append(dict(kind='poly', pts=[list(q) for q in twin], y0=y0, y1=y1, surface=kind))

    m.box(-W, W, -D, D, -0.5, 0, 'floor')
    m.box(-W - 0.5, W + 0.5, D, D + 0.5, 0, TOP, 'outer')
    m.box(-W - 0.5, W + 0.5, -D - 0.5, -D, 0, TOP, 'outer')
    m.box(-W - 0.5, -W, -D, D, 0, TOP, 'outer-red')

    # The outer walls, filling the ground between the arena's edge and the map's
    poly([(110, 233), (150, 233), (150, 408), (115, 435), (110, 435)], 0, TOP, 'outer')
    poly([(110, 435), (116, 435), (116, 555), (138, 579), (138, 584), (110, 584)], 0, TOP, 'outer')
    box(138, 236, 578, 584, 0, TOP, 'outer')
    box(236, 274, 568, 584, 0, TOP, 'outer')
    poly([(274, 573), (289, 573), (305, 557), (335, 557), (335, 584), (274, 584)], 0, TOP, 'outer')
    box(150, 283, 233, 262, 0, TOP, 'outer')
    # The control room's north half stands on solid ground. It meets the south half on z 34.75, not 35: the
    # bots' 2 m walking grid has points on z 35, and one on a seam belongs to neither piece
    SEAM = 34.75
    m.box(X(283), -X(283), SEAM, Z(240), 0, ROOM, 'platform')
    box(283, 335, 233, 240, 0, TOP, 'outer')

    # The alley, sunk under the control room: a ramp in at each end, and one out under the bridge
    box(270, 283, 262, 282, ALLEY - 1, ALLEY, 'trench')
    m.box(X(283), -X(283), Z(282), SEAM, ALLEY - 1, ALLEY, 'trench')
    box(327, 335, 282, 335, ALLEY - 1, ALLEY, 'trench')
    box(250, 270, 262, 282, ALLEY - 1, ALLEY, 'trench')
    ramp(250, 270, 262, 282, ALLEY, YARD, '-x')
    ramp(327, 335, 282, 335, ALLEY, YARD, '-z')
    poly([(270, 282), (327, 282), (327, 335), (294, 335), (283, 323), (283, 300), (270, 300)], 0, 2.7, 'wall')
    m.point(0, Z(272), ALLEY, 'pad-ranger')

    # The control room: a ring of corridor round a small room open to the north, a ramp up to each side
    south = [(X(a), Z(b)) for a, b in ((294, 333), (283, 322))] + [(X(283), SEAM)]
    poly_block(m, south + [(-x, z) for x, z in reversed(south)], 2.7, ROOM, 'platform')
    box(271, 283, 271, 298, 2.7, ROOM, 'platform')
    ramp(228, 271, 283, 295, YARD, ROOM, '+x')
    box(281, 283, 262, 271, ROOM, 6, 'wall')
    box(281, 283, 298, 323, ROOM, 6, 'wall')
    poly([(281, 322), (283, 322), (294, 333), (292, 335)], ROOM, 6, 'wall')
    box(294, 317, 332, 334, ROOM, 6, 'wall')
    box(301, 325, 256, 260, ROOM, 6, 'wall')
    box(301, 307, 260, 285, ROOM, 6, 'wall')
    poly([(301, 285), (308, 285), (321, 292), (335, 292), (335, 313), (309, 313), (301, 305)], ROOM, 6, 'wall')
    rail(271, 273, 271, 283, ROOM)
    rail(271, 283, 297, 299, ROOM)
    rail(271, 281, 270, 272, ROOM)
    poly([(281, 240), (335, 240), (335, 335), (292, 335), (281, 323)], 6, 6.3, 'roof')
    m.point(0, Z(278), ROOM, 'pad-ranger')

    # The high bridge, from the control room down onto the centre platform's landing
    ramp(317, 335, 333, 357, ROOM, BASE, '-z')
    box(317, 335, 357, 365, BASE - 0.3, BASE, 'platform')

    # The centre platform: a stair up from the yard on each side of the landing, one up its outer side,
    # and one on to the cross hall; the spine down its middle parts the two halves
    box(317, 335, 365, 372, BASE - 0.3, BASE, 'platform')  # walk under the landing to either ramp
    box(255, 270, 357, 386, 0, BASE, 'platform')
    box(270, 335, 372, 416, 0, BASE, 'platform')
    box(270, 281, 416, 443, 0, BASE, 'platform')
    box(327, 335, 372, 416, BASE, 8.2, 'wall')
    ramp(270, 317, 357, 372, YARD, BASE, '-x')
    ramp(255, 270, 386, 416, YARD, BASE, '+z')
    box(271, 281, 385, 387, BASE, BASE + 2.4, 'cover-head')  # leave the stair exit open
    rail(254, 256, 357, 385, BASE)
    rail(268, 271, 387, 416, BASE)
    rail(268, 271, 416, 443, BASE)
    rail(256, 270, 356, 358, BASE)
    box(292, 335, 416, 453, 0, 8.2, 'wall')
    ramp(281, 292, 417, 443, BASE, HALL, '-z')
    box(281, 292, 417, 443, 0, BASE, 'platform')

    # The cross hall through the centre block, and the ledge south of it down to the long hall
    box(258, 335, 453, 472, 0, HALL, 'platform')
    box(258, 292, 443, 453, 0, HALL, 'platform')
    box(258, 292, 472, 483, 0, HALL, 'platform')
    box(256, 258, 443, 483, 0, 7.8, 'wall')
    box(258, 281, 441, 443, BASE, 7.8, 'wall')
    box(256, 335, 441, 483, 7.8, 8.1, 'roof')
    poly([(260, 483), (292, 483), (292, 530), (279, 540), (270, 540), (270, 507), (260, 497)], 0, HALL, 'platform')
    box(292, 335, 480, 541, 0, 8.2, 'wall')
    box(292, 325, 472, 480, 0, 8.2, 'wall')
    box(325, 335, 472, 480, 0, HALL, 'platform')
    m.point(0, Z(470), HALL, 'pad-anvil')

    # The south yard, a step up from the main one, and the basin before the long hall
    ramp(227, 256, 420, 450, YARD, COURT, '-z')
    box(227, 260, 450, 498, 0, COURT, 'platform')
    poly([(207, 435), (227, 435), (227, 454)], 0, 0.5, 'platform')
    ramp(227, 260, 498, 516, COURT, BASIN, '-z')
    box(227, 260, 498, 516, 0, COURT, 'platform')
    ramp(229, 270, 526, 538, BASIN, HALL, '+x')
    box(229, 270, 526, 540, 0, BASIN, 'platform')
    ramp(165, 185, 517, 532, BASIN, BASE, '-x')
    box(165, 185, 517, 532, 0, BASIN, 'platform')
    poly([(260, 498), (270, 507), (270, 516), (260, 516)], 0, BASIN, 'platform')
    poly([(185, 516), (270, 516), (270, 526), (229, 526), (229, 540), (224, 540), (203, 560), (177, 560), (177, 541), (165, 532), (185, 532)], 0, BASIN, 'platform')

    # Red's base: the deck, the room behind it, the corridor round its back, and on into the long hall
    poly([(182, 408), (207, 408), (207, 435), (227, 454), (227, 498), (210, 516), (165, 516), (165, 498), (182, 498)], 0, BASE, 'platform')
    box(130, 182, 443, 498, 0, BASE, 'platform')
    box(116, 130, 490, 498, 0, BASE, 'platform')
    ramp(116, 130, 447, 490, YARD, BASE, '-z')
    poly([(116, 498), (165, 498), (165, 532), (177, 541), (177, 560), (203, 560), (224, 540), (279, 540), (292, 530), (303, 541), (335, 541), (335, 557), (305, 557),
          (289, 573), (274, 573), (274, 568), (236, 568), (236, 578), (138, 578), (116, 555)], 0, BASE, 'platform')
    box(147, 185, 434, 443, 0, BASE + 3, 'wall')
    box(177, 185, 443, 452, BASE, BASE + 3, 'wall')
    box(177, 185, 477, 489, BASE, BASE + 3, 'wall')
    box(177, 185, 452, 477, BASE + 2.7, BASE + 3, 'wall')
    box(131, 185, 489, 498, BASE, BASE + 3, 'wall')
    rail(129, 131, 447, 489, BASE)
    rail(130, 147, 442, 444, BASE)
    box(116, 185, 434, 498, BASE + 3, BASE + 3.3, 'roof')
    poly([(133, 518), (151, 518), (151, 533), (160, 543), (177, 541), (177, 563), (164, 563), (145, 543), (133, 543)], BASE, TOP, 'wall')
    box(235, 275, 540, 553, BASE, TOP, 'wall')
    for px in (146, 158):
        for py in (458, 473):
            m.point(X(px), Z(py), BASE, 'spawn', 'red')
    m.point(X(214), Z(480), BASE, 'pad-carbine')
    m.point(X(128), Z(548), BASE, 'pad-scattergun')
    m.point(0, Z(549), BASE, 'pad-hammer')

    # Red's tower: a room at the yard's level, and the deck on top of it, up a stair by the outer wall
    box(163, 182, 354, 371, 0, 4.7, 'wall')
    box(163, 175, 322, 354, 0, 4.7, 'wall')
    box(163, 169, 306, 322, 0, 2.6, 'platform')
    box(169, 182, 306, 322, 0, 2.6, 'wall')
    box(192, 195, 306, 324, 0, 2.6, 'wall')
    box(195, 210, 306, 324, 0, 4.7, 'wall')
    poly([(192, 354), (210, 354), (210, 362), (201, 371), (192, 371)], 0, 4.7, 'wall')
    box(205, 210, 324, 332, 0, 4.7, 'wall')
    box(205, 210, 343, 354, 0, 4.7, 'wall')
    box(205, 210, 332, 343, 2.6, 4.7, 'wall')
    poly([(163, 322), (195, 322), (195, 303), (210, 303), (210, 361), (200, 371), (163, 371)], 4.7, TOWER, 'platform')
    ramp(186, 200, 371, 408, BASE, TOWER, '+z')
    ramp(169, 195, 306, 322, 2.6, TOWER, '+x')
    box(150, 163, 306, 326, 0, 2.6, 'platform')
    ramp(150, 163, 326, 367, YARD, 2.6, '+z')
    rail(208, 210, 312, 336, TOWER)
    rail(208, 210, 342, 361, TOWER)
    rail(163, 165, 326, 371, TOWER)
    rail(165, 186, 369, 371, TOWER)
    box(178, 190, 349, 352, TOWER, TOWER + 2.4, 'cover-head')
    box(188, 190, 337, 349, TOWER, TOWER + 2.4, 'cover-head')
    rail(225, 227, 470, 484, BASE)
    rail(182, 184, 409, 434, BASE)
    m.point(X(186), Z(338), YARD, 'pad-longshot')

    # Loose blocks: one against the outer wall and two in the yard
    box(150, 163, 293, 303, 0, 2.4, 'cover-head')
    box(214, 220, 310, 316, 0, 2.2, 'crate')
    box(236, 241, 300, 306, 0, 1.1, 'crate')

    # Team Deathmatch: places to come back, none of them on the runway's long line
    for px, py, y in ((124, 510, BASE), (160, 570, BASE), (212, 572, BASE), (156, 316, 2.6), (143, 424, YARD), (174, 396, YARD), (175, 508, BASE)):
        m.point(X(px), Z(py), y, 'respawn')

    # Lights: Red's along the tower's edge and over the base room's front; white lamps under every roof
    m.light(X(210), X(210) + 0.06, Z(361), Z(303), 4.75, 4.9, 'red')
    m.light(X(185), X(185) + 0.06, Z(489), Z(443), BASE + 2.75, BASE + 2.9, 'red')
    ROOF, CEIL = BASE + 3, ROOM + 3
    for px, py, y in ((140, 456, ROOF), (164, 456, ROOF), (140, 476, ROOF), (164, 476, ROOF),  # the base room
                      (186, 332, 4.7), (178, 348, 4.7),  # the tower's room
                      (290, 272, 2.7), (313, 272, 2.7),  # the alley
                      (292, 250, CEIL), (314, 249, CEIL), (292, 273, CEIL), (292, 300, CEIL), (305, 322, CEIL), (320, 275, CEIL),  # the control room
                      (270, 463, 7.8), (290, 463, 7.8), (312, 463, 7.8)):  # the cross hall
        m.light(X(px) - 0.8, X(px) + 0.8, Z(py) - 0.5, Z(py) + 0.5, y - 0.05, y, 'lamp')
    for py, y in ((272, 2.7), (308, 2.7), (249, CEIL), (275, CEIL), (323, CEIL), (463, 7.8)):
        m.light(-0.8, 0.8, Z(py) - 0.5, Z(py) + 0.5, y - 0.05, y, 'lamp')

    # Bot routes from Red's base toward the middle (mirrored for Blue): up the tower and round through the
    # control room, across the yard onto the centre platform, and through the long hall
    for x, z, y in ((-34, -9, 3.6), (-34, 1, 3.6), (-34, 8, 4.8), (-32, 16, 5), (-29, 25, 0), (-24, 29, 0.5), (-16, 30, 3), (-12, 37, 3), (-1, 37, 3)):
        m.point(x, z, y, 'route-north', 'red')
    for x, z, y in ((-33, -13, 3.6), (-25, -14, 1.2), (-23, -6, 0.5), (-22, 2, 0), (-17.5, 1, 2), (-14, 4, 3.6), (-3, 9, 3.6), (-1, 13, 3.6)):
        m.point(x, z, y, 'route-mid', 'red')
    for x, z, y in ((-51, -22, 3.6), (-51, -29, 3.6), (-49, -36, 3.6), (-41, -39, 3.6), (-30, -38, 3.6), (-24, -37, 3.6), (-14, -36, 3.6), (-8, -34, 3.6), (-1, -34, 3.6)):
        m.point(x, z, y, 'route-south', 'red')

    mirror_x(m)
    check_mirror(m, 'x')

    # Glowing strips along the ramps' sides, and along the base deck's edge over the yard
    ramp_edges(m, lambda r: ('red' if r['x0'] < 0 else 'blue') if abs(r['x0'] + r['x1']) / 2 > 28 else 'lamp')
    rim = [(X(a) - 0.1, Z(b)) for a, b in ((207, 408), (207, 435), (227, 454), (227, 498))]
    for (xa, za), (xb, zb) in zip(rim, rim[1:]):
        for s, team in ((1, 'red'), (-1, 'blue')):
            m.shapes.append(dict(kind='edge', a=[s * xa, BASE, za], b=[s * xb, BASE, zb], surface=team))
    return m


def firing_range():
    """The Shooting Range: one firing line, every pickup behind it, and dummies downrange at set
    distances (some behind cover, some on a platform, some that walk). Mirrored north to south, but for
    the guns: there is one of each."""
    m = Map('Range', 56, 24)
    W, D = 28, 12
    m.box(-W, W, -D, D, -0.5, 0, 'floor')
    m.box(-W - 0.5, W + 0.5, D, D + 0.5, 0, 6, 'outer')  # the south wall is its mirror
    m.box(-W - 0.5, -W, -D, D, 0, 6, 'outer-red')
    m.box(W, W + 0.5, -D, D, 0, 6, 'outer-blue')

    # You start at the west end, with the middle clear to walk out; the guns are added after the mirror, below.
    m.point(-25, 0, 0, 'spawn', 'red')
    m.box(-20.5, -20, 1.5, 9, 0, 1.1, 'cover-waist')  # the firing line, open in the middle

    # Dummies: close (for the Scattergun), then 8 m, 20 m, 34 m and 44 m from the line.
    m.point(-16, 9.5, 0, 'dummy')
    m.point(-12, 3, 0, 'dummy')
    m.box(-1.5, -1, 4, 6, 0, 1.1, 'cover-waist')  # this one shows head and chest only
    m.point(0, 5, 0, 'dummy')
    m.box(1, 2, 8.5, 10, 0, 2.4, 'cover-head')
    m.point(6, 8, 0, 'dummy-move', r=3)  # walks north and south, in and out from behind the block
    m.point(14, 2, 0, 'dummy')
    m.box(21, 27, -5, 5, 0, 1.5, 'platform')  # the far targets stand raised
    m.ramp(18, 21, -1.5, 1.5, 0, 1.5, '+x')
    m.point(24, 0, 1.5, 'dummy')
    m.point(24, 3.5, 1.5, 'dummy')

    # Lights (owner's pick, 2026-12-25: "Blue hour, with the distance lines and lit gun frames"): a white
    # strip along the top of each side wall; a line across the floor and up both walls at 8, 20, 34 and
    # 44 m from the firing line, so you always know how far a target is; and lit frames on the wall
    # behind the guns (eight of them since the Ranger and the Anvil, 2026-12-26: narrower, the same look).
    LINE = -20
    m.light(-27.9, 27.9, 11.94, 12, 5.2, 5.4, 'lamp')
    for d in (8, 20, 34, 44):
        x = LINE + d
        m.light(x - 0.1, x + 0.1, 11.94, 12, 0.3, 5.2, 'lamp')
        m.light(x - 0.05, x + 0.05, -11.9, 11.9, 0, 0.02, 'lamp')
    for z0, z1 in ((1.45, 1.6), (3.95, 4.05), (6.45, 6.55), (8.95, 9.05), (11.4, 11.55)):
        m.light(-28, -27.94, z0, z1, 0.3, 4, 'lamp')
    m.light(-28, -27.94, 1.45, 11.55, 4, 4.15, 'lamp')

    mirror_z(m)
    # One pad for every gun, never two of the same (owner, 2026-12-25: "has double of some weapons, and doesn't
    # have the pistol"), in one row behind the firing line, each in front of its own lit frame. Left to right as
    # you face the targets: the two you start with first. A new gun needs a place here (tests/range.test.mjs).
    for z, gun in ((10.25, 'smg'), (7.75, 'sidearm'), (5.25, 'carbine'), (2.75, 'ranger'), (-2.75, 'anvil'), (-5.25, 'scattergun'), (-7.75, 'longshot'), (-10.25, 'hammer')):
        m.point(-23, z, 0, f'pad-{gun}')
    check_mirror(m, 'z', skip_points=('pad-',))
    return m


# ---------------------------------------------------------------------------------------------
FILL = {
    'floor': '#4b535e', 'trench': '#2f3640', 'outer': '#8a94a1', 'outer-red': '#ff5a3c', 'outer-blue': '#2f6bff',
    'wall': '#c3cad3', 'wall-red': '#ff8a70', 'wall-blue': '#6f97ff', 'platform': '#e9edf1', 'tower': '#e9edf1',
    'catwalk': '#dfe4ea', 'roof': '#aab3be', 'railing': '#8a94a1', 'pillar': '#8a94a1', 'crate': '#c3cad3',
    'cover-waist': '#c3cad3', 'cover-head': '#e9edf1', 'ramp': '#9fb1c4',
}
ORDER = ['floor', 'trench', 'roof', 'catwalk', 'platform', 'tower', 'ramp']


START_GUN_MARKS = {'pad-smg': 'SM', 'pad-sidearm': 'SD'}  # S alone is the Scattergun


def svg(m):
    W = (m.w + 2 * MARGIN) * PX
    H = (m.d + 2 * MARGIN) * PX + 190
    ox, oz = m.w / 2 + MARGIN, m.d / 2 + MARGIN

    def X(x):
        return (x + ox) * PX

    def Y(z):
        return (oz - z) * PX

    o = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W:.0f}" height="{H:.0f}" viewBox="0 0 {W:.0f} {H:.0f}" font-family="Rajdhani, Arial Narrow, sans-serif">',
         f'<rect width="100%" height="100%" fill="#0d141d"/>']
    items = sorted(m.boxes + m.ramps, key=lambda b: (ORDER.index(b['kind']) if b['kind'] in ORDER else 99, b['y1']))
    for b in items:
        fill = FILL.get(b['kind'], '#c3cad3')
        o.append(f'<rect x="{X(b["x0"]):.1f}" y="{Y(b["z1"]):.1f}" width="{(b["x1"] - b["x0"]) * PX:.1f}" height="{(b["z1"] - b["z0"]) * PX:.1f}" fill="{fill}" stroke="#0d141d" stroke-width="1"/>')
        if b['kind'] == 'ramp':
            cx, cz = (b['x0'] + b['x1']) / 2, (b['z0'] + b['z1']) / 2
            dx, dz = {'+x': (1, 0), '-x': (-1, 0), '+z': (0, 1), '-z': (0, -1)}[b['rise']]
            o.append(f'<line x1="{X(cx - dx)}" y1="{Y(cz - dz) + 7}" x2="{X(cx + dx)}" y2="{Y(cz + dz) + 7}" stroke="#0d141d" stroke-width="2.5" marker-end="url(#arr)"/>')
        if b['kind'] not in ('floor', 'trench', 'outer', 'outer-red', 'outer-blue', 'railing') and (b['x1'] - b['x0']) * (b['z1'] - b['z0']) >= 1.5:
            label = f'{b["y0"]:g}→{b["y1"]:g}' if b['kind'] == 'ramp' else f'{b["y1"]:g}'
            dy = -5 if b['kind'] == 'ramp' else 4
            o.append(f'<text x="{X((b["x0"] + b["x1"]) / 2):.1f}" y="{Y((b["z0"] + b["z1"]) / 2) + dy:.1f}" font-size="12" font-weight="700" fill="#0d141d" text-anchor="middle">{label}</text>')
    # 1 m grid, 4 m major lines
    for i in range(-int(m.w / 2), int(m.w / 2) + 1):
        o.append(f'<line x1="{X(i)}" y1="{Y(m.d / 2)}" x2="{X(i)}" y2="{Y(-m.d / 2)}" stroke="#7fe9ff" stroke-opacity="{0.28 if i % 4 == 0 else 0.08}" stroke-width="1"/>')
    for i in range(-int(m.d / 2), int(m.d / 2) + 1):
        o.append(f'<line x1="{X(-m.w / 2)}" y1="{Y(i)}" x2="{X(m.w / 2)}" y2="{Y(i)}" stroke="#7fe9ff" stroke-opacity="{0.28 if i % 4 == 0 else 0.08}" stroke-width="1"/>')
    # mirror axes
    o.append(f'<line x1="{X(0)}" y1="{Y(m.d / 2 + 1.5)}" x2="{X(0)}" y2="{Y(-m.d / 2 - 1.5)}" stroke="#ffffff" stroke-dasharray="6 5" stroke-width="1.5"/>')
    if m.name in ('Grid', 'Circuit'):
        o.append(f'<line x1="{X(-m.w / 2 - 1.5)}" y1="{Y(0)}" x2="{X(m.w / 2 + 1.5)}" y2="{Y(0)}" stroke="#ffffff" stroke-dasharray="6 5" stroke-width="1.5"/>')
    # points
    for p in m.points:
        x, y = X(p['x']), Y(p['z'])
        k = p['kind']
        if k == 'spawn':
            c = '#ff5a3c' if p['team'] == 'red' else '#2f6bff'
            o.append(f'<circle cx="{x}" cy="{y}" r="6" fill="{c}" stroke="#fff" stroke-width="1.5"/>')
        elif k == 'goal':
            c = '#ff5a3c' if p['team'] == 'red' else '#2f6bff'
            o.append(f'<circle cx="{x}" cy="{y}" r="{p["r"] * PX}" fill="none" stroke="{c}" stroke-width="2.5" stroke-dasharray="5 4"/>')
        elif k == 'respawn':
            o.append(f'<circle cx="{x}" cy="{y}" r="5" fill="#0d141d" stroke="#9dffb0" stroke-width="2"/>')
        elif k == 'core':
            o.append(f'<path d="M{x} {y - 10} L{x + 8} {y} L{x} {y + 10} L{x - 8} {y} Z" fill="#f6f3ea" stroke="#b48cff" stroke-width="3"/>')
        elif k.startswith('pad-'):
            o.append(f'<circle cx="{x}" cy="{y}" r="8" fill="#ffc845" stroke="#0d141d" stroke-width="1.5"/>')
            label = START_GUN_MARKS.get(k) or k[4].upper()
            o.append(f'<text x="{x}" y="{y + 4}" font-size="{11 if len(label) == 1 else 9}" font-weight="700" fill="#0d141d" text-anchor="middle">{label}</text>')
    # title and legend
    ty = (m.d + 2 * MARGIN) * PX + 28
    o.append(f'<text x="16" y="{ty}" font-size="26" font-weight="700" fill="#eef3f8">{m.name.upper()} · {m.w:g} × {m.d:g} m</text>')
    o.append(f'<text x="16" y="{ty + 26}" font-size="17" fill="#c3cad3">1 m grid (4 m bold) · numbers are top heights in m · dashed = mirror axis</text>')
    ty += 30
    leg = [('#ff5a3c', 'Red spawn / goal'), ('#2f6bff', 'Blue spawn / goal'), ('#f6f3ea', 'Core'), ('#ffc845', 'Pad: C Carbine · R Ranger · A Anvil · S Scattergun · L Longshot · H Hammer'), ('#9fb1c4', 'Ramp (arrow climbs)')]
    if any(p['kind'] in START_GUN_MARKS for p in m.points):
        leg.insert(4, ('#ffc845', 'Pad for a starting gun: SM SMG · SD Sidearm'))
    if any(p['kind'] == 'respawn' for p in m.points):
        leg.insert(2, ('#9dffb0', 'Respawn spot (Team Deathmatch, either team)'))
    lx, ly = 16, ty + 22
    for c, t in leg:
        w = 22 + len(t) * 8.4 + 18
        if lx + w > W - 16:
            lx, ly = 16, ly + 28
        o.append(f'<rect x="{lx}" y="{ly}" width="16" height="16" fill="{c}"/><text x="{lx + 22}" y="{ly + 14}" font-size="17" fill="#c3cad3">{t}</text>')
        lx += w
    o.insert(1, '<defs><marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 L10 5 L0 10 Z" fill="#0d141d"/></marker></defs>')
    o.append('</svg>')
    return '\n'.join(o)


if __name__ == '__main__':
    for m in (bastion(), grid(), relay(), circuit(), atrium(), drillyard(), firing_range()):
        base = os.path.join(HERE, m.name.lower())
        with open(base + '.svg', 'w') as f:
            f.write(svg(m))
        with open(base + '.json', 'w') as f:
            plan = dict(name=m.name, size=[m.w, m.d], units='metres', axes='x along (Red -x, Blue +x), z across (+z north), y up', boxes=m.boxes, ramps=m.ramps, points=m.points)
            if m.twin == 'half-turn':  # a mirrored map's plan says nothing (and keeps its bake's hash)
                plan['twin'] = m.twin
            if m.lights:
                plan['lights'] = m.lights
            if m.shapes:
                plan['shapes'] = m.shapes
            json.dump(plan, f, indent=1)
        print(f'{m.name}: {len(m.boxes)} boxes, {len(m.ramps)} ramps, {len(m.points)} points, twin check OK')
