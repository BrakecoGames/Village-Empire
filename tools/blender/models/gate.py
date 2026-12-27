"""Village Empire — Poort (gate) in de palissade, uit het KayKit Medieval Hexagon Pack (CC0): twee dikke palen met een
dwarsbalk en aan weerszijden een stukje hek, één tegel lang langs x. De deur is een los onderdeel (gate_part_door,
oorsprong op het scharnier, langs +x): js/fence.js laat hem openzwaaien als er een eigen dorpeling doorheen loopt.

Bouwen: npm run models -- fence gate
"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib"))
import ve_blender as ve  # noqa: E402
import ve_kaykit_hex as kk  # noqa: E402
from ve_parts import *  # noqa: E402,F401,F403

args = ve.parse_args()
ve.reset_scene()
setup(seed=516)
S = 1.0 / 1.1547
GATE = kk.load("fence_wood_straight_gate")
DOOR = [p for p in GATE if p.obj.endswith("door")]
FRAME = [p for p in GATE if p not in DOOR]
TALL = 1.55                                                    # palen, dwarsbalk en deur steken boven het hek uit: van ver te zien
POST = [p for p in FRAME if abs(p.mid.z) * S < 0.26]            # het poortje zelf; de rest is hek en blijft op hekhoogte
SIDE = [p for p in FRAME if p not in POST]


def turn(h=TALL):
    return kk.at((S, S * h, S), (0, 0, 0), math.pi / 2) @ Matrix.Translation(Vector((1, 0, 0)))


def door():
    z0 = min(p.lo.z for p in DOOR)
    kk.add(DOOR, Matrix.Translation(Vector((-z0 * S, 0, 0))) @ turn())


def build(lvl):
    kk.add(SIDE, turn(1.0))
    kk.add(POST, turn())
    return {"anims": {"door": (min(p.lo.z for p in DOOR) * S, 0.0, 0.0)}}


build_levels("gate", build, args, levels=(1,), parts={"door": door})
