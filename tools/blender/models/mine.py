"""Village Empire — Mijn: één herbruikbaar model met vier varianten (steenkool, ijzer, koper, goud),
elk in drie upgrade-levels, samen in één GLB.

Uitvoer: public/models/mine.glb met de nodes
    mine_l1..l3                      gedeeld door coalmine, ironmine, coppermine en goldmine
    <node>_anim_cart                 anker voor het rijdende mijnkarretje (game)
    mine_l3_anim_wheel               anker voor de draaiende katrol (alleen level 3 heeft een katrolbok)
    <node>_pile                      plek voor de uitvoervoorraad (erts)

Het model is de mijn uit het KayKit Medieval Hexagon Pack (CC0, zie lib/ve_kaykit_hex.py): een grijze rotsheuvel met
een houten ingang, blauwe vaandels, rails, kisten en een emmer. Toegevoegd: ertsaders in de rots en een brok erts op de
balk (materialen Vein/Vein2; de game kleurt ze per mijn), zodat je ziet welke mijn het is. De drie platte keien rechts
vooraan zijn weggelaten: daar ligt de ertsvoorraad.
Level 2: lantaarn, extra kisten en een ton. Level 3: katrolbok op de heuvel, tweede lantaarn, gereedschapsrek.

Bouwen: npm run models -- mine
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib"))
from mathutils.bvhtree import BVHTree  # noqa: E402
import ve_blender as ve  # noqa: E402
import ve_kaykit_hex as kk  # noqa: E402
from ve_parts import *  # noqa: E402,F401,F403
from ve_parts import rnd  # noqa: E402

args = ve.parse_args()
args.budget = max(args.budget, 3600)
ve.reset_scene()
setup(seed=7301, extra_palette={
    "Rope": (0xC9B48A, 0.03), "Vein": (0x26262B, 0.06), "Vein2": (0x6F7688, 0.03),
    "KKWood": (0x9A5A44, 0.04), "KKWoodL": (0xB87456, 0.04),
})
S, Y0, Z0 = 0.54, 0.04, -0.02               # schaal, hoogte van de aarde, verschuiving: past op één tegel
PACK = kk.load("building_mine_blue")
M = kk.at(S, (0, Y0, Z0))


def is_bucket(p):
    return (0, 5) in p.cells


def is_front_rock(p):                       # platte keien op de plek van de ertsvoorraad
    return p.mid.x > 0.3 and p.mid.z > 0.25 and p.hi.y < 0.2 and not is_bucket(p)


BODY = [p for p in PACK if not is_bucket(p) and not is_front_rock(p)]
BUCKET = [p for p in PACK if is_bucket(p)]
ROCK = [p for p in BODY if p.cells <= {(2, 2), (2, 3), (3, 6)}]


def rock_tree():
    vs, fs = [], []
    for p in ROCK:
        for f in p.faces:
            fs.append(list(range(len(vs), len(vs) + len(f[0]))))
            vs += [M @ v for v in f[0]]
    return BVHTree.FromPolygons(vs, fs)


def veins():
    """aders: brokjes erts die uit de rotswand steken (straal van voren of van boven op de rots)"""
    tree = rock_tree()
    n = 0
    for x, y in ((-0.3, 0.2), (-0.24, 0.29), (-0.33, 0.3), (-0.2, 0.4), (0.21, 0.34), (0.27, 0.27), (0.31, 0.36), (0.17, 0.43),
                 (-0.05, 0.4), (0.03, 0.46), (0.33, 0.18), (-0.08, 0.53), (0.09, 0.56)):
        hit, nrm, _, _ = tree.ray_cast(Vector((x, y, 1.0)), Vector((0, 0, -1)))
        if hit is None:
            continue
        r = rnd.uniform(0.026, 0.04)
        blob(r, "Vein" if n % 3 else "Vein2", tuple(hit - nrm * r * 0.25), scale=(1.25, 0.85, 0.9), sub=1, smooth=False)
        n += 1
    for x, z in ((-0.02, 0.06), (0.1, 0.0), (-0.28, -0.12), (0.24, -0.05), (0.05, -0.3), (-0.12, -0.36), (0.34, -0.2)):
        hit, nrm, _, _ = tree.ray_cast(Vector((x, 1.5, z)), Vector((0, -1, 0)))
        if hit is None:
            continue
        r = rnd.uniform(0.024, 0.036)
        blob(r, "Vein" if n % 3 else "Vein2", tuple(hit - nrm * r * 0.3), scale=(1.1, 0.8, 1.1), sub=1, smooth=False)
        n += 1


def lantern(x, y, z):
    beam((x, y + 0.05, z), (x, y, z), 0.006, "Iron")
    box(0.032, 0.042, 0.032, "Iron", pos=(x, y - 0.045, z), bevel=0.003)
    box(0.024, 0.032, 0.036, "Glow", pos=(x, y - 0.04, z))
    box(0.036, 0.024, 0.024, "Glow", pos=(x, y - 0.04, z))


def headframe():
    """katrolbok boven op de heuvel; het wiel zelf draait in de game"""
    x0, z0, y0, h = -0.02, -0.1, 0.5, 0.84
    for sx in (-1, 1):
        for sz in (-1, 1):
            beam((x0 + sx * 0.12, y0, z0 + sz * 0.1), (x0 + sx * 0.035, h, z0 + sz * 0.045), 0.024, "KKWood")
        beam((x0 + sx * 0.085, 0.68, z0 - 0.075), (x0 + sx * 0.085, 0.68, z0 + 0.075), 0.016, "KKWoodL")
    beam((x0 - 0.06, h, z0 - 0.045), (x0 + 0.06, h, z0 - 0.045), 0.022, "KKWood")
    beam((x0 - 0.06, h, z0 + 0.045), (x0 + 0.06, h, z0 + 0.045), 0.022, "KKWood")
    beam((x0 - 0.045, h + 0.012, z0), (x0 + 0.045, h + 0.012, z0), 0.014, "Iron")
    cyl(0.004, 0.004, h - 0.56, 4, "Rope", pos=(x0, 0.56, z0 + 0.066), smooth=False)
    return (x0, h + 0.012, z0)


def build(lvl):
    earth_base(0.86, 0.82, top=Y0, clumps=4, pebbles=10, flowers=0,
               keep_clear=[(-0.12, 0.12, 0.0, 0.5), (0.13, 0.42, 0.1, 0.42), (-0.42, -0.12, 0.1, 0.42)])
    kk.add(BODY, M)
    kk.add(BUCKET, kk.at(S, (0.155 - BUCKET[0].mid.x * S, Y0, 0.435 - BUCKET[0].mid.z * S)))
    veins()
    blob(0.026, "Vein", (0.0, Y0 + 0.48 * S, Z0 + 0.475 * S), scale=(1.2, 0.9, 0.7), sub=1, smooth=False)     # brok erts op de balk
    # planken onder de ertsvoorraad
    for i in range(4):
        box(0.058, 0.02, 0.24, "KKWoodL" if i % 2 else "KKWood", pos=(0.18 + i * 0.061, Y0, 0.27))
    if lvl >= 2:
        lantern(0.165, 0.235, 0.24)
        crate(-0.37, 0.12, y=Y0, s=0.085, rot=0.25)
        crate(-0.365, 0.115, y=Y0 + 0.085, s=0.06, rot=-0.3)
        barrel(-0.2, 0.4, y=Y0)
    anims = {"cart": (0.0, Y0 + 0.05 * S, 0.12)}
    if lvl >= 3:
        lantern(-0.165, 0.235, 0.24)
        # gereedschapsrek met houweel en schop
        beam((0.42, 0.04, 0.0), (0.42, 0.2, 0.0), 0.014, "KKWood")
        beam((0.42, 0.18, -0.06), (0.42, 0.18, 0.08), 0.012, "KKWood")
        box(0.05, 0.012, 0.012, "Iron", pos=(0.43, 0.16, -0.03), rot=(0, 0, 0.5))
        box(0.03, 0.04, 0.006, "Iron", pos=(0.43, 0.09, 0.05))
        anims["wheel"] = headframe()
    return {"anims": anims, "pile": (0.27, 0.06, 0.27)}


build_levels("mine", build, args)
