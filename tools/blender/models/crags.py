"""Village Empire — natuurlijke rotsen: losse rotsblokken, kiezels en rotsformaties voor bergen en kust.

Uitvoer: public/models/crags.glb met de nodes
    crag_rock_a … crag_rock_h   acht losse rotsblokken (rond, platte plaat, staande steen, paar, gespleten,
                                bemoste bult, gelaagde zandsteen, groepje van drie)
    crag_pebble_1 … _3          kiezels; de game legt er een paar rond elk groot rotsblok (elk apart op de grond)
    crag_tor        rotskop: grote afgeronde blokken tegen elkaar (bergtop, kam, rotspilaar in zee)
    crag_outcrop    gelaagde rotspartij: schuine platen met mos (steile helling)
    crag_ridge      rotsrichel: een rij afgeronde blokken langs een kam
    crag_scree      puinwaaier: veel kleine platte stenen
    crag_cliff      kustklifwand (voorkant = game +z, naar zee)

Stijl: knus, gestileerd low-poly. Afgeronde, verweerde randen (afgeschuind), geen spitse punten, gevlekte
grijstinten met wat bruin en groen, mos op bovenkanten, subtiele scheuren. Geen losse zwevende stukjes: elk los
deel loopt door tot onder het maaiveld (DEPTH) en dat wordt bij het bouwen gecontroleerd (ve_rocks.check_grounded).

Oorsprong = midden op het maaiveld (Blender z = 0). De game (js/crags.js) plaatst ze met eigen draaiing, schaal en
helling, en laat ze zo ver zakken dat de voet overal onder het terrein zit.
Bouwen: npm run models -- crags
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib"))
import bmesh  # noqa: E402
import ve_blender as ve  # noqa: E402
import ve_rocks as vr  # noqa: E402
from ve_rocks import Style, stone  # noqa: E402

args = ve.parse_args()
ve.reset_scene()
vr.palette({
    "Rock": (0x8C8981, 0.05), "RockL": (0xA39F95, 0.05), "RockD": (0x74716A, 0.05),
    "RockW": (0x8A8276, 0.05), "RockG": (0x7C8274, 0.05),
    "Sand": (0xA89A80, 0.05), "SandL": (0xB8AA8E, 0.05), "SandD": (0x928670, 0.05),
    "Dark": (0x6A6863, 0.05), "DarkL": (0x7E7B74, 0.05), "DarkD": (0x5A5853, 0.05),
    "Moss": (0x6F8F3A, 0.07), "MossL": (0x88A64A, 0.07), "MossD": (0x5D7A32, 0.06),
    "RockFoot": (0x6E6B5E, 0.05), "Crack": (0x55524D, 0.03), "Cut": (0xC9C2B2, 0.04),
    "Lichen": (0xB4B285, 0.04),
})
R = random.Random(8801)

GRAY = Style(base=("Rock", "RockL", "RockD"), warm="RockW", moss=0.1)
GREEN = Style(base=("Rock", "RockL", "RockG"), warm="RockW", moss=0.26, moss_mats=("Moss", "MossL"))
WARM = Style(base=("Sand", "SandL", "SandD"), warm="RockW", moss=0.1, layers=55.0)
DARK = Style(base=("DarkL", "Rock", "Dark"), warm="RockW", moss=0.2, moss_mats=("MossD", "Moss"), lichen="Lichen", lichen_p=0.05)
PEB = Style(base=("Rock", "RockL", "RockD"), warm="RockW", moss=0.0)
PEBW = Style(base=("Sand", "SandL", "SandD"), warm="RockW", moss=0.0)
PEBD = Style(base=("DarkL", "Rock", "Dark"), warm="RockW", moss=0.0)
LAYER = Style(base=("Rock", "RockL", "RockD"), warm="RockG", moss=0.28, layers=38.0)

D_ROCK, D_PEB, D_FORM = 0.12, 0.03, 0.2
SEED = [0]


def model(name, depth, fn, budget=None):
    vr.ensure_order_reset()
    bm = bmesh.new()
    fn(bm)
    return vr.finish("crag_" + name, bm, depth, budget)


def st(bm, c, s, style, depth, rs=None, **kw):
    SEED[0] += 1
    kw.setdefault("rot", (R.uniform(-0.1, 0.1), R.uniform(-0.1, 0.1), R.uniform(0, 6.28)))
    stone(bm, c, s, rs or R, style, depth=depth, seed=SEED[0], **kw)


# ------------------------------------------------------------------ losse rotsblokken
def rock_a(bm):     # ronde zwerfkei
    st(bm, (0, 0, 0.09), (0.27, 0.23, 0.2), GRAY, D_ROCK, n=18, bevel=0.22, cracks=1)


def rock_b(bm):     # brede, lage plaat met mos erop
    st(bm, (0, 0, 0.02), (0.36, 0.27, 0.11), GREEN, D_ROCK, n=16, bevel=0.3, rot=(0.06, -0.04, 0.4), cracks=1)


def rock_c(bm):     # staande steen, verweerd
    st(bm, (0, 0, 0.2), (0.15, 0.13, 0.34), GRAY, D_ROCK, n=16, bevel=0.25, rot=(0.08, -0.05, 1.2), cracks=1)
    st(bm, (0.17, 0.1, 0.0), (0.09, 0.08, 0.07), GRAY, D_ROCK, n=11, bevel=0.25)


def rock_d(bm):     # twee keien tegen elkaar
    st(bm, (-0.07, 0.0, 0.08), (0.22, 0.2, 0.18), GRAY, D_ROCK, n=17, bevel=0.22, cracks=1)
    st(bm, (0.19, 0.09, 0.02), (0.13, 0.12, 0.1), GREEN, D_ROCK, n=13, bevel=0.25)


def rock_e(bm):     # gespleten kei: twee helften met een spleet
    # één kei (zelfde vorm: zelfde random-reeks), doorgebroken langs een schuin vlak; de helften iets uit elkaar
    no = (0.97, 0.2, 0.12)
    for sgn in (-1, 1):
        cx = sgn * 0.022
        st(bm, (cx, 0, 0.08), (0.25, 0.22, 0.2), GRAY, D_ROCK, rs=random.Random(77), n=18, bevel=0.3, rot=(0.05, 0.02, 0.4),
           cuts=[((cx, 0, 0), tuple(-sgn * v for v in no), 254)])


def rock_f(bm):     # lage bemoste bult
    st(bm, (0, 0, 0.0), (0.3, 0.27, 0.15), GREEN, D_ROCK, n=16, bevel=0.3, cracks=1)
    st(bm, (-0.24, 0.13, -0.01), (0.1, 0.09, 0.07), GREEN, D_ROCK, n=11, bevel=0.25)


def rock_g(bm):     # gelaagde zandsteen
    st(bm, (0, 0, 0.1), (0.25, 0.2, 0.22), WARM, D_ROCK, n=16, bevel=0.2, rot=(0.05, 0.08, 0.7), cracks=2)


def rock_h(bm):     # groepje van drie
    st(bm, (-0.1, -0.05, 0.05), (0.17, 0.15, 0.15), DARK, D_ROCK, n=15, bevel=0.22, cracks=1)
    st(bm, (0.13, -0.08, 0.03), (0.13, 0.12, 0.12), DARK, D_ROCK, n=13, bevel=0.24)
    st(bm, (0.02, 0.16, 0.01), (0.11, 0.1, 0.09), GRAY, D_ROCK, n=12, bevel=0.25)


def pebble(kind):
    def f(bm):
        if kind == 1:
            st(bm, (0, 0, 0.012), (0.06, 0.05, 0.04), PEB, D_PEB, n=10, bevel=0.25, wobble=0.02)
        elif kind == 2:
            st(bm, (0, 0, 0.004), (0.07, 0.05, 0.025), PEBW, D_PEB, n=10, bevel=0.3, wobble=0.02)
        else:
            st(bm, (0, 0, 0.01), (0.05, 0.045, 0.04), PEBD, D_PEB, n=9, bevel=0.25, wobble=0.02)
    return f


# ------------------------------------------------------------------ formaties
def tor(bm):
    # rotskop: drie grote, afgeronde blokken die tegen elkaar leunen, gelaagd, met lagere blokken eromheen
    for (x, y, rx, ry, h, a) in ((-0.13, 0.02, 0.22, 0.2, 0.42, 0.3), (0.15, -0.06, 0.2, 0.19, 0.36, 1.2), (0.0, 0.17, 0.19, 0.17, 0.5, 2.2)):
        st(bm, (x, y, h * 0.72), (rx, ry, h), LAYER, D_FORM, n=18, bevel=0.22, rot=(R.uniform(-0.12, 0.12), R.uniform(-0.12, 0.12), a), cracks=1)
    for k in range(4):
        a = k * 1.57 + R.uniform(-0.3, 0.3) + 0.6
        st(bm, (math.cos(a) * 0.33, math.sin(a) * 0.33, 0.03), (0.12, 0.1, 0.1), GRAY, D_FORM, n=12, bevel=0.25)


def outcrop(bm):
    # gelaagde rotspartij: een paar ongelijke schuine platen dicht op elkaar (zelfde hellingshoek van de lagen,
    # niet op een rij), de grootste in het midden, mos op de bovenkant
    spots = ((0.0, 0.0, 1.0), (-0.3, -0.06, 0.7), (0.29, 0.08, 0.75), (0.05, -0.27, 0.5))
    for i, (x, y, f) in enumerate(spots):
        h = 0.15 * f + 0.03 + R.uniform(-0.015, 0.015)
        st(bm, (x + R.uniform(-0.03, 0.03), y + R.uniform(-0.03, 0.03), h * 0.25), (0.26 * f + 0.05, 0.2 * f + 0.05, h), LAYER if i % 3 else GREEN,
           D_FORM, n=16, bevel=0.25, flat_angle=18.0, rot=(0.48 + R.uniform(-0.08, 0.08), R.uniform(-0.1, 0.1), 0.3 + R.uniform(-0.3, 0.3)),
           cracks=1 if i == 0 else 0)
    for _ in range(2):
        st(bm, (R.uniform(-0.35, 0.35), R.uniform(-0.4, -0.3), 0.0), (0.07, 0.06, 0.05), GRAY, D_FORM, n=10, bevel=0.25)


def ridge(bm):
    # rotsrichel: lage voet met een paar ongelijke blokken erop, niet op gelijke afstand
    st(bm, (0, 0, -0.02), (0.5, 0.21, 0.12), LAYER, D_FORM, n=18, bevel=0.25, rot=(0, 0, 0.05))
    for (x, y, h, r) in ((-0.33, 0.03, 0.2, 0.12), (-0.12, -0.05, 0.31, 0.15), (0.14, 0.06, 0.24, 0.12), (0.36, -0.02, 0.15, 0.1)):
        st(bm, (x + R.uniform(-0.03, 0.03), y, h * 0.55), (r, r * 0.95, h), GRAY if x < 0.2 else LAYER, D_FORM, n=14, bevel=0.24,
           rot=(R.uniform(-0.12, 0.12), R.uniform(-0.12, 0.12), R.uniform(0, 3)), cracks=1 if h > 0.3 else 0)


def scree(bm):
    # puinwaaier: kleine platte stenen, dichter bovenaan (Blender +y = game -z) en uitwaaierend naar beneden
    for _ in range(16):
        t = R.random()
        x, y = R.uniform(-0.22 - t * 0.22, 0.22 + t * 0.22), 0.38 - t * 0.76
        s = R.uniform(0.045, 0.085)
        st(bm, (x, y, 0.0), (s, s * 0.85, s * 0.45), R.choice((GRAY, GRAY, WARM, DARK)), D_FORM, n=9, bevel=0.28, wobble=0.02)


def cliff(bm):
    # steile kustwand: hoge afgeronde platen naast elkaar; voorkant = Blender -y (game +z, naar zee)
    for i in range(5):
        x = -0.42 + i * 0.21 + R.uniform(-0.02, 0.02)
        h = R.uniform(0.45, 0.62)
        st(bm, (x, R.uniform(-0.02, 0.05), h * 0.62), (0.15, 0.2, h), LAYER if i % 2 else DARK, D_FORM, n=16, bevel=0.2,
           rot=(R.uniform(-0.06, 0.1), R.uniform(-0.08, 0.08), R.uniform(-0.25, 0.25)), cracks=1)
    for _ in range(3):
        st(bm, (R.uniform(-0.4, 0.4), R.uniform(-0.32, -0.22), 0.0), (0.09, 0.08, 0.07), DARK, D_FORM, n=11, bevel=0.25)


for nm, fn in (("rock_a", rock_a), ("rock_b", rock_b), ("rock_c", rock_c), ("rock_d", rock_d), ("rock_e", rock_e),
               ("rock_f", rock_f), ("rock_g", rock_g), ("rock_h", rock_h)):
    model(nm, D_ROCK, fn, budget=520)
for k in (1, 2, 3):
    model("pebble_%d" % k, D_PEB, pebble(k), budget=130)
model("tor", D_FORM, tor, budget=1800)
model("outcrop", D_FORM, outcrop, budget=1300)
model("ridge", D_FORM, ridge, budget=1300)
model("scree", D_FORM, scree, budget=1300)
model("cliff", D_FORM, cliff, budget=1500)
ve.export_glb(args.out, budget=15000, normals=False)
