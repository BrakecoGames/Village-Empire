"""Village Empire — Pig Farm (varkensboerderij), 2 x 2 tegels, 3 levels.

Achter een lage, rode stal met pannendak en een open luik naar het hok; ervoor een ruim omheind hok met een
voertrog, stro en een modderpoel. Rechts een pad met een hek, waar dragers het graan neerleggen (marker in0).
L2: hooi, watertrog en een afdakje in het hok. L3: graansilo, windvaan en bloembak.
De varkens zelf staan in pigs.glb; het hok blijft binnen PEN vrij (zelfde maten als in js/pigfarm-fx.js).
Bouwen: npm run models -- pigfarm"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib"))
import ve_blender as ve  # noqa: E402
from ve_parts import *  # noqa: E402,F401,F403
from ve_parts import rnd  # noqa: E402

args = ve.parse_args()
args.budget = max(args.budget, 5200)      # gebouw van vier tegels
ve.reset_scene()
setup(seed=8203, extra_palette={"Mud": (0x5E4330, 0.04), "MudL": (0x7A5A40, 0.04), "Straw": (0xE0BE5C, 0.08), "Dark": (0x1C1410, 0.0)})

T = 0.04                                            # bovenkant van het fundament
X0, X1, Z0, Z1 = -0.86, 0.34, -0.2, 0.86            # hek rond het hok


def rail(p0, p1, posts):
    """hek van het hok: ronde palen met twee dikke regels"""
    for i in range(posts + 1):
        t = i / posts
        x, z = p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t
        cyl(0.015, 0.018, 0.17, 6, "Log", pos=(x, T, z), smooth=False)
    for y in (0.09, 0.155):
        beam((p0[0], y, p0[1]), (p1[0], y, p1[1]), 0.016, "WoodL")


def straw(x, z, n, r):
    for _ in range(n):
        a = rnd.uniform(0, math.pi)
        box(rnd.uniform(0.04, 0.075), 0.005, 0.007, "Straw", pos=(x + rnd.uniform(-r, r), T + 0.004, z + rnd.uniform(-r, r)), rot=(0, a, 0))


def trough(x, z, w, fill, rot=0.0):
    """houten trog langs x, gevuld met graan of water"""
    c, s = math.cos(rot), math.sin(rot)
    P = lambda dx, dz: (x + dx * c + dz * s, z - dx * s + dz * c)
    box(w, 0.012, 0.07, "Wood", pos=(x, T + 0.012, z), rot=(0, rot, 0))
    for dz in (-0.038, 0.038):
        px, pz = P(0, dz)
        box(w, 0.045, 0.012, "WoodL", pos=(px, T + 0.012, pz), rot=(0, rot, 0))
    for dx in (-w / 2, w / 2):
        px, pz = P(dx, 0)
        box(0.014, 0.05, 0.088, "Wood", pos=(px, T, pz), rot=(0, rot, 0))
    box(w - 0.02, 0.006, 0.066, fill, pos=(x, T + 0.04, z), rot=(0, rot, 0))


def build(lvl):
    earth_base(1.86, 1.84, top=T, clumps=22, pebbles=8, flowers=7, keep_clear=[(0.36, 0.7, 0.6, 1.0), (X0 - 0.1, X1 + 0.05, -0.2, 1.0)])
    # aangestampte aarde, modderpoel en stro in het hok
    box(X1 - X0 - 0.03, 0.006, Z1 - Z0 - 0.03, "MudL", pos=((X0 + X1) / 2, T + 0.0005, (Z0 + Z1) / 2))
    for (x, z, r, up) in ((-0.58, 0.56, 0.14, 0), (-0.45, 0.63, 0.1, 0.0006), (-0.5, 0.48, 0.09, 0.0012)):
        cyl(r, r + 0.012, 0.004, 14, "Mud", pos=(x, T + 0.003 + up, z), smooth=False)
    straw(-0.3, 0.0, 12, 0.16)
    straw(0.05, 0.4, 8, 0.2)
    # stal: rode planken, pannendak, mensendeur rechts en een open luik naar het hok
    h = house_body(x=-0.04, z=-0.55, w=1.42, d=0.5, wall_top=0.36, ridge_y=0.66, roof="tile", wall="BarnRed", timber=False, plinth=True)
    F = h["front"]
    for sx in (-1, 1):
        beam((h["x"] + sx * 0.71, 0.06, F), (h["x"] + sx * 0.71, 0.36, F), 0.026, "Canvas")
    beam((h["left"], 0.345, F), (h["right"], 0.345, F), 0.022, "Canvas")
    door(0.5, F, w=0.13, h=0.2)
    window(0.27, 0.2, F + 0.002, "z", lit=True, shutters="ShutterG", w=0.085, h=0.085)
    window(-0.62, 0.21, F + 0.002, "z", lit=False, shutters="ShutterG", w=0.075, h=0.075)
    for x in (-0.3,):
        box(0.24, 0.17, 0.02, "Dark", pos=(x, 0.05, F - 0.006))                    # donker luik: hier lopen de varkens in en uit
        for sx in (-1, 1):
            beam((x + sx * 0.125, 0.05, F + 0.006), (x + sx * 0.125, 0.23, F + 0.006), 0.018, "Canvas")
        beam((x - 0.135, 0.23, F + 0.006), (x + 0.135, 0.23, F + 0.006), 0.018, "Canvas")
        # opgeklapt luik boven de opening
        box(0.23, 0.012, 0.11, "WoodL", pos=(x, 0.25, F + 0.05), rot=(0.5, 0, 0))
        box(0.2, 0.008, 0.1, "Wood", pos=(x, T, F + 0.06), rot=(0.12, 0, 0))       # loopplankje
    # uithangbord met een varkenskop
    beam((0.66, 0.2, F + 0.012), (0.66, 0.34, F + 0.012), 0.012, "Timber")
    cyl(0.045, 0.045, 0.014, 12, "WoodL", pos=(0.66, 0.2, F + 0.02), rot=(math.pi / 2, 0, 0), smooth=False)
    cyl(0.03, 0.03, 0.008, 12, "FlPink", pos=(0.66, 0.2, F + 0.034), rot=(math.pi / 2, 0, 0), smooth=False)
    cyl(0.013, 0.013, 0.008, 8, "RoofC", pos=(0.66, 0.194, F + 0.042), rot=(math.pi / 2, 0, 0), smooth=False)
    # hek rond het hok; aan de achterkant sluit het aan op de stal
    rail((X0, Z0 - 0.06), (X0, Z1), 5)
    rail((X0, Z1), (X1, Z1), 6)
    rail((X1, Z1), (X1, 0.2), 3)
    rail((X1, 0.02), (X1, Z0 - 0.06), 1)
    # hekje (dicht) met een schuine lat
    beam((X1, 0.07, 0.03), (X1, 0.07, 0.19), 0.014, "Wood"); beam((X1, 0.16, 0.03), (X1, 0.16, 0.19), 0.014, "Wood")
    beam((X1, 0.07, 0.04), (X1, 0.16, 0.18), 0.012, "WoodL")
    # voertrog tegen het rechterhek
    trough(0.25, 0.5, 0.36, "Hay", rot=math.pi / 2)
    # pad van de ingang naar de staldeur
    for i in range(6):
        z = 0.82 - i * 0.18
        cyl(0.06, 0.065, 0.012, 7, "StoneL" if i % 2 else "StoneB", pos=(0.56 + (0.03 if i % 2 else -0.03) , T - 0.002, z), rot=(0, i * 0.7, 0), smooth=False)
    sack(0.82, -0.12, T, 0.045)
    sack(0.76, -0.2, T, 0.04)
    if lvl >= 2:
        hay_bale(0.82, 0.62, T, "z"); hay_bale(0.82, 0.44, T, "z")
        trough(-0.76, 0.2, 0.24, "Water", rot=math.pi / 2)
        barrel(0.84, 0.1, T)
    if lvl >= 3:
        # graansilo achter rechts: ronde kuip op poten met een leien kegeldak
        for a in range(4):
            b = a * math.pi / 2 + 0.785
            beam((0.8 + math.cos(b) * 0.07, T, -0.72 + math.sin(b) * 0.07), (0.8 + math.cos(b) * 0.08, 0.22, -0.72 + math.sin(b) * 0.08), 0.02, "Timber")
        cyl(0.11, 0.11, 0.34, 12, "WoodL", pos=(0.8, 0.2, -0.72))
        for y in (0.25, 0.46):
            cyl(0.114, 0.114, 0.014, 12, "Iron", pos=(0.8, y, -0.72), smooth=False)
        cone_roof(0.8, -0.72, 0.53, 0.15, 0.16, mats=("SlateA", "SlateB", "SlateC"), rows=3, seg=10)
        # windvaan met haan op de nok
        beam((-0.5, 0.66, -0.55), (-0.5, 0.82, -0.55), 0.01, "Iron")
        box(0.1, 0.008, 0.008, "Iron", pos=(-0.5, 0.77, -0.55))
        blob(0.02, "Gold", (-0.5, 0.83, -0.55), scale=(1.5, 1.0, 0.4), sub=1)
        flower_box(0.27, 0.14, F, "z", n=3)
    return {"smoke": [], "inp": [(0.72, T, 0.28)]}


build_levels("pigfarm", build, args)
