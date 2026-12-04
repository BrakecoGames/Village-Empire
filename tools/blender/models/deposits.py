"""Village Empire — winbare steenafzettingen voor de groeve (Quarry).

Uitvoer: public/models/deposits.glb met de nodes
    deposit_<v>_<s>    v = 1..5 steensoort, s = 0..2 stadium (0 = vol, 1 = deels gewonnen, 2 = bijna op)
    deposit_rubble     wat overblijft als de afzetting op is: een paar steenschilfers (alleen decoratie)

Steensoorten (subtiele verschillen in soort en kleur, zelfde stijl als de rotsblokken in crags.py):
    1 graniet (grijs, iets roze, korstmos)   2 zandsteen (warm, gelaagd)   3 kalksteen (licht, wat mos)
    4 leisteen (blauwgrijs, dunne lagen)    5 basalt (donker)

Herkenbaar als grondstof: een grote rotsformatie met vers gewonnen, lichte zaagvlakken en een paar ruw
behakte blokken aan de voet. Per stadium verdwijnen eerst de kleinere stenen, en wordt de hoofdrots lager
en smaller met meer zaagvlakken. De game (js/rocks.js) kiest het stadium bij de resterende hoeveelheid en laat
de afzetting daarnaast nog iets krimpen per gewonnen steen.

Elk los deel reikt tot DEPTH onder het maaiveld (gecontroleerd bij het bouwen): de game laat het model zo ver
zakken dat de voet ook op een helling overal in de grond zit. Voetafdruk binnen ~0,34 tegel van het midden, zodat
de steenhouwer op de rand van de tegel (0,46 van het midden) er niet in staat.
Bouwen: npm run models -- deposits
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib"))
import bmesh  # noqa: E402
import ve_blender as ve  # noqa: E402
import ve_rocks as vr  # noqa: E402
from ve_rocks import Style, hewn_block, stone  # noqa: E402

args = ve.parse_args()
ve.reset_scene()
vr.palette({
    # graniet
    "Gra": (0x9A948E, 0.05), "GraL": (0xAEA8A0, 0.05), "GraD": (0x7E7873, 0.05), "GraP": (0xA0928C, 0.05), "GraC": (0xC4BEB4, 0.04),
    # zandsteen
    "San": (0xB39C7A, 0.05), "SanL": (0xC6B08C, 0.05), "SanD": (0x97805F, 0.05), "SanR": (0xA48B70, 0.05), "SanC": (0xD0BF9C, 0.04),
    # kalksteen
    "Lim": (0xBDB8A8, 0.05), "LimL": (0xCFCABA, 0.05), "LimD": (0x9E998B, 0.05), "LimW": (0xB3A994, 0.05), "LimC": (0xD8D4C6, 0.04),
    # leisteen
    "Sla": (0x7A818A, 0.05), "SlaL": (0x8F969E, 0.05), "SlaD": (0x626972, 0.05), "SlaG": (0x77807A, 0.05), "SlaC": (0xA0A7AD, 0.04),
    # basalt
    "Bas": (0x6F6C67, 0.05), "BasL": (0x85817B, 0.05), "BasD": (0x58554F, 0.05), "BasW": (0x77695C, 0.05), "BasC": (0x95918A, 0.04),
    "Moss": (0x6F8F3A, 0.07), "MossL": (0x88A64A, 0.07), "Lichen": (0xB4B285, 0.04),
    "RockFoot": (0x6E6B5E, 0.05), "Crack": (0x4E4B47, 0.03),
})

TYPES = {
    1: Style(base=("Gra", "GraL", "GraD"), warm="GraP", moss=0.06, lichen="Lichen", lichen_p=0.04, cut="GraC"),
    2: Style(base=("San", "SanL", "SanD"), warm="SanR", moss=0.05, layers=48.0, cut="SanC"),
    3: Style(base=("Lim", "LimL", "LimD"), warm="LimW", moss=0.12, cut="LimC"),
    4: Style(base=("Sla", "SlaL", "SlaD"), warm="SlaG", moss=0.08, layers=80.0, cut="SlaC"),
    5: Style(base=("BasL", "Bas", "BasD"), warm="BasW", moss=0.05, lichen="Lichen", lichen_p=0.05, cut="BasC"),
}
# vorm per soort: (breedte, diepte, hoogte) van de hoofdrots, en hoe hoekig (aantal punten, afschuining)
SHAPE = {1: (0.25, 0.22, 0.27, 11, 0.24), 2: (0.27, 0.21, 0.23, 10, 0.22), 3: (0.25, 0.23, 0.25, 11, 0.26),
         4: (0.26, 0.2, 0.25, 10, 0.2), 5: (0.23, 0.22, 0.29, 10, 0.22)}
DEPTH = 0.15
SEED = [0]


def st(bm, R, c, s, style, **kw):
    SEED[0] += 1
    kw.setdefault("rot", (R.uniform(-0.08, 0.08), R.uniform(-0.08, 0.08), R.uniform(0, 6.28)))
    stone(bm, c, s, R, style, depth=DEPTH, seed=SEED[0], **kw)


def block(bm, R, c, s, yaw, style):
    """ruw behakt blok aan de voet (lichte zaagvlakken): het teken dat hier steen gewonnen wordt"""
    hewn_block(bm, c, (s * 1.5, s * 1.15, s * 0.95), yaw, R, style, depth=DEPTH, tilt=R.uniform(-0.12, 0.12))


def deposit(v, stage):
    def fn(bm):
        R = random.Random(500 + v * 17)                  # zelfde reeks voor elk stadium: zelfde rots, steeds kleiner
        style = TYPES[v]
        w, d, h, n, bev = SHAPE[v]
        a1, a2, a3 = R.uniform(0, 6.28), 0.0, 0.0
        a2 = a1 + R.uniform(1.9, 2.6)
        a3 = a1 - R.uniform(1.9, 2.5)
        yaw = R.uniform(0, 6.28)
        # hoofdrots: per stadium lager en smaller, met zaagvlakken waar steen gewonnen is
        k = (1.0, 0.82, 0.62)[stage]
        cuts = []
        if stage >= 1:
            cuts.append(((0, 0, h * (1.2 if stage == 1 else 0.85)), (0.25 * math.cos(a1 + 1), 0.25 * math.sin(a1 + 1), 1.0), 255))
            cuts.append(((math.cos(a2) * w * 0.55 * k, math.sin(a2) * w * 0.55 * k, 0), (math.cos(a2), math.sin(a2), 0.15), 255))
        if stage >= 2:
            cuts.append(((math.cos(a3) * w * 0.5 * k, math.sin(a3) * w * 0.5 * k, 0), (math.cos(a3), math.sin(a3), 0.1), 255))
        rs = random.Random(900 + v)
        st(bm, rs, (0, 0, h * 0.62 * k), (w * (0.92 + 0.08 * k), d * (0.92 + 0.08 * k), h * 1.15 * k), style, n=n, bevel=bev,
           rot=(0.04, -0.03, yaw), cracks=1 if stage < 2 else 0, cuts=cuts)
        # tweede rots (stadium 0 en 1)
        if stage <= 1:
            st(bm, random.Random(910 + v), (math.cos(a1) * 0.19, math.sin(a1) * 0.19, 0.06), (0.13, 0.12, 0.16 if stage == 0 else 0.12),
               style, n=9, bevel=0.24, cracks=0)
        # derde, kleinere rots (alleen vol)
        if stage == 0:
            st(bm, random.Random(920 + v), (math.cos(a2) * 0.22, math.sin(a2) * 0.22, 0.02), (0.1, 0.09, 0.1), style, n=8, bevel=0.25)
        # ruw behakte blokken aan de voet: het teken dat hier steen gewonnen wordt
        rb = random.Random(930 + v)
        block(bm, rb, (math.cos(a3) * 0.24, math.sin(a3) * 0.24), 0.075, a3 + 0.4, style)
        if stage >= 1:
            block(bm, rb, (math.cos(a3 + 0.75) * 0.25, math.sin(a3 + 0.75) * 0.25), 0.06, a3 + 1.1, style)
    return fn


def rubble(bm):
    # steenschilfers en een behakt blokje: wat overblijft van een uitgeputte afzetting
    R = random.Random(77)
    style = TYPES[1]
    for k in range(5):
        a = k * 1.05 + R.uniform(-0.3, 0.3)
        r = R.uniform(0.06, 0.24)
        s = R.uniform(0.035, 0.06)
        st(bm, R, (math.cos(a) * r, math.sin(a) * r, 0.0), (s, s * 0.8, s * 0.45), TYPES[1 + k % 5], n=7, bevel=0.25, wobble=0.02)
    block(bm, R, (0.05, -0.12), 0.05, 0.3, style)


def model(name, fn, budget):
    vr.ensure_order_reset()
    bm = bmesh.new()
    fn(bm)
    return vr.finish(name, bm, DEPTH, budget)


for v in range(1, 6):
    for s in range(3):
        model("deposit_%d_%d" % (v, s), deposit(v, s), budget=380)
model("deposit_rubble", rubble, budget=340)
ve.export_glb(args.out, budget=12000, normals=False)
