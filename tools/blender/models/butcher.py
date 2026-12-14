"""Village Empire — Butcher (slager), 3 levels. Roomwit huis met pannendak, rood-wit gestreepte luifel met
worsten eraan, uithangbord met een ham en een hakblok buiten waar de slager werkt (js/pigfarm-fx.js).
Links wachten de aangeleverde varkens (marker in0). L2: ton en rookkast. L3: tweede raam met bloembak, lantaarn.
Kindvriendelijk: geen bloed. Bouwen: npm run models -- butcher"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib"))
import ve_blender as ve  # noqa: E402
from ve_parts import *  # noqa: E402,F401,F403
from ve_parts import rnd  # noqa: E402

args = ve.parse_args()
args.budget = max(args.budget, 3600)
ve.reset_scene()
setup(seed=8301, extra_palette={"Ham": (0xC8553F, 0.04), "HamL": (0xF2B8A0, 0.03), "Saus": (0xA8482E, 0.04), "Twine": (0xD9C7A0, 0.03)})
T = 0.04


def ham(x, y, z, s=1.0):
    beam((x, y + 0.03 * s, z), (x, y + 0.055 * s, z), 0.004, "Twine")
    blob(0.024 * s, "Ham", (x, y, z), scale=(1.0, 1.35, 0.9), sub=1)
    blob(0.012 * s, "HamL", (x + 0.01 * s, y + 0.012 * s, z + 0.013 * s), scale=(1.0, 0.7, 0.6), sub=1)


def sausages(x, y, z, n=3):
    beam((x, y, z), (x, y - 0.02, z), 0.004, "Twine")
    for i in range(n):
        blob(0.011, "Saus", (x + (0.004 if i % 2 else -0.004), y - 0.03 - i * 0.026, z), scale=(0.85, 1.35, 0.85), sub=1)


def build(lvl):
    earth_base(0.84, 0.8, top=T, clumps=9, pebbles=4, flowers=4, keep_clear=[(-0.1, 0.1, 0.12, 0.5), (0.12, 0.46, 0.04, 0.46)])
    h = house_body(x=-0.04, z=-0.16, w=0.54, d=0.34, wall_top=0.4, ridge_y=0.69, roof="tile", wall="Cream")
    F = h["front"]
    door(-0.02, F, w=0.115, h=0.19)
    window(-0.2, 0.2, F + 0.002, "z", lit=True, shutters="Shutter" if lvl < 3 else "ShutterG", w=0.075, h=0.08)
    smoke = chimney(-0.2, -0.25, 0.44, 0.86)
    # gestreepte luifel rechts van de deur, met worsten en een ham aan de roede
    for s_ in range(6):
        half_tube((0.06 + s_ * 0.036, 0.315, F + 0.05), (0, -0.45, 1), (0, 1, 0.45), 0.02, 0.12, "RedC" if s_ % 2 else "Canvas", seg=4)
    beam((0.05, 0.285, F + 0.09), (0.25, 0.285, F + 0.09), 0.009, "Iron")
    sausages(0.08, 0.283, F + 0.09)
    ham(0.145, 0.235, F + 0.09, 1.0)
    sausages(0.205, 0.283, F + 0.09, 3 if lvl < 2 else 4)
    # uithangbord met een ham
    beam((-0.3, 0.22, F + 0.01), (-0.3, 0.37, F + 0.01), 0.012, "Timber")
    beam((-0.3, 0.36, F + 0.012), (-0.3, 0.36, F + 0.13), 0.01, "Iron")
    box(0.012, 0.075, 0.1, "WoodL", pos=(-0.3, 0.265, F + 0.085), bevel=0.003)
    blob(0.026, "Ham", (-0.289, 0.303, F + 0.08), scale=(0.5, 0.9, 1.25), sub=1)
    beam((-0.289, 0.303, F + 0.105), (-0.289, 0.31, F + 0.128), 0.008, "Canvas")
    # hakblok: dikke boomstam met een stuk vlees
    cyl(0.062, 0.068, 0.11, 10, "Log", pos=(0.33, T, 0.14), smooth=False)
    cyl(0.058, 0.058, 0.004, 10, "LogEnd", pos=(0.33, T + 0.11, 0.14), smooth=False)
    blob(0.026, "Ham", (0.335, T + 0.127, 0.14), scale=(1.1, 0.62, 1.2), sub=1)
    blob(0.013, "HamL", (0.335, T + 0.14, 0.148), scale=(1.2, 0.5, 1.0), sub=1)
    crate(0.36, -0.3, T, 0.085, 0.25)
    # hekje rond de wachtende varkens
    for p in ((-0.4, 0.12), (-0.4, 0.38), (-0.16, 0.38)):
        cyl(0.01, 0.012, 0.12, 6, "Log", pos=(p[0], T, p[1]), smooth=False)
    for y in (0.08, 0.13):
        beam((-0.4, y, 0.12), (-0.4, y, 0.38), 0.01, "WoodL")
        beam((-0.4, y, 0.38), (-0.16, y, 0.38), 0.01, "WoodL")
    if lvl >= 2:
        barrel(0.35, -0.14, T)
        # rookkast tegen de achtermuur rechts
        box(0.1, 0.2, 0.09, "ShB", pos=(0.29, T, -0.37), bevel=0.004)
        prism([(-0.06, 0.24), (0.06, 0.24), (0, 0.29)], 0.12, "ShA", pos=(0.29, 0, -0.37))
    if lvl >= 3:
        flower_box(-0.2, 0.145, F, "z", n=3)
        beam((0.255, 0.285, F + 0.1), (0.255, 0.25, F + 0.1), 0.005, "Iron")
        box(0.026, 0.035, 0.026, "Glow", pos=(0.255, 0.215, F + 0.1))
        ham(0.11, 0.24, F + 0.075, 0.85)
    return {"smoke": [smoke], "pile": (0.16, T, 0.33), "inp": [(-0.27, T, 0.25)]}


build_levels("butcher", build, args)
