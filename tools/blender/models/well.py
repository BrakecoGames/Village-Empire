"""Village Empire — Waterput (well), 3 levels. Hier haalt een dorpeling water in emmers voor de bakker.

Het model is de put uit het KayKit Medieval Hexagon Pack (CC0, zie lib/ve_kaykit_hex.py): ronde stenen put met water,
houten galg met touw en slinger. Het dak is opnieuw gelegd met de geglazuurde golfpannen van de game (blauw, zoals in
het pack). De emmer aan het touw is een los onderdeel (well_part_bucket, anker anim_bucket): hij gaat op en neer als er
geput wordt. Level 2: bloembak en ton. Level 3: straatje van keien, bank en lantaarn.

Bouwen: npm run models -- well
"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib"))
import ve_blender as ve  # noqa: E402
import ve_kaykit_hex as kk  # noqa: E402
from ve_parts import *  # noqa: E402,F401,F403
from ve_parts import rnd  # noqa: E402

args = ve.parse_args()
args.budget = max(args.budget, 3000)
ve.reset_scene()
setup(seed=6120, extra_palette={"KKWood": (0x9A5A44, 0.04), "KKWoodL": (0xB87456, 0.04), "Rope": (0xC9B48A, 0.03)})
S, Y0, Z0 = 0.98, 0.04, -0.1
PACK = kk.load("building_well_blue")
M = kk.at(S, (0, Y0, Z0))
ROOF = [p for p in PACK if (0, 0) in p.cells]
BUCKET = [p for p in PACK if (0, 5) in p.cells and p.mid.x > 0.05]
ROPE = [p for p in PACK if (5, 6) in p.cells]
BODY = [p for p in PACK if p not in ROOF and p not in BUCKET and p not in ROPE]
TILES = ("TileBlueA", "TileBlueA", "TileBlueB", "TileBlueC")


def roof():
    x0, x1 = -0.185 * S, 0.185 * S
    ez, ey, ry = 0.37 * S, Y0 + 0.475 * S, Y0 + 0.785 * S
    for s in (1, -1):
        tiled_roof(x0, x1, Z0 + s * ez, ey, Z0, ry, 5, 3, s, mats=TILES)
    half_tube((0, ry + 0.006, Z0), (1, 0, 0), (0, 1, 0), 0.03, x1 - x0 + 0.02, "TileBlueC", seg=6, cap=True)


def bucket():
    """emmer aan het touw; oorsprong = de as van de galg"""
    b = BUCKET[0]
    s = S * 0.82
    kk.add(BUCKET, kk.at(s, (-b.mid.x * s, -0.2, -b.mid.z * s)))
    cyl(0.005, 0.005, 0.12, 5, "Rope", pos=(0, -0.12, 0), smooth=False)
    for sx in (-1, 1):
        beam((sx * 0.05, -0.115, 0), (0, -0.07, 0), 0.006, "Iron")


def build(lvl):
    earth_base(0.86, 0.84, top=Y0, clumps=10, pebbles=8, flowers=5,
               keep_clear=[(-0.4, 0.42, 0.18, 0.5)])
    kk.add(BODY, M)
    roof()
    if lvl >= 3:                                             # straatje van platte keien rond de put
        for k in range(22):
            a = k * 2 * math.pi / 22 + rnd.uniform(-0.06, 0.06)
            box(rnd.uniform(0.05, 0.07), 0.016, rnd.uniform(0.045, 0.06), rnd.choice(("StoneA", "StoneB", "StoneL")),
                pos=(math.cos(a) * 0.32, Y0 - 0.004, Z0 + math.sin(a) * 0.3), rot=(0, -a + rnd.uniform(-0.3, 0.3), 0), bevel=0.004)
    # planken waar de volle emmers staan
    for i in range(3):
        box(0.32, 0.02, 0.052, "KKWoodL" if i % 2 else "KKWood", pos=(-0.2, Y0, 0.275 + i * 0.056))
    if lvl >= 2:
        barrel(0.36, -0.32, y=Y0)
        flower_box(-0.36, Y0 + 0.02, -0.12, "x", n=4)
    if lvl >= 3:
        box(0.05, 0.014, 0.2, "KKWoodL", pos=(-0.36, Y0 + 0.07, -0.34), bevel=0.003)
        for dz in (-0.07, 0.07):
            box(0.04, 0.07, 0.02, "KKWood", pos=(-0.36, Y0, -0.34 + dz))
        box(0.032, 0.042, 0.032, "Iron", pos=(0.27, Y0 + 0.36, Z0 + 0.12), bevel=0.003)
        box(0.024, 0.032, 0.036, "Glow", pos=(0.27, Y0 + 0.365, Z0 + 0.12))
        beam((0.27, Y0 + 0.4, Z0 + 0.12), (0.2, Y0 + 0.47, Z0 + 0.12), 0.008, "Iron")
    return {"anims": {"bucket": (0.0, Y0 + 0.335 * S, Z0)}, "pile": (-0.2, 0.06, 0.33)}


build_levels("well", build, args, parts={"bucket": bucket})
