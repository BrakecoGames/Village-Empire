"""Village Empire — Poort (gate) in de palissade, uit het KayKit Medieval Hexagon Pack (CC0): twee dikke palen met een
dwarsbalk en aan weerszijden een stukje hek, één tegel lang langs x. De deur is een los onderdeel (gate_part_door,
oorsprong op het scharnier, langs +x): js/fence.js laat hem openzwaaien als er een eigen dorpeling doorheen loopt.

gate_l2 is de poort in de stenen muur (ve_stonewall.py): een boog met twee deuren. gate_part_sdoor is één deur (scharnier
op de oorsprong, langs +x); js/fence.js zet hem twee keer neer.

Bouwen: npm run models -- fence gate
"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib"))
import ve_blender as ve  # noqa: E402
import ve_kaykit_hex as kk  # noqa: E402
import ve_stonewall as sw  # noqa: E402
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


ARCH = sw.gate()
LEAF = [p for p in ARCH if p.obj.endswith("door_left") and len(p.faces) != 84]      # zonder klopper: scheelt veel driehoeken
WALLS = [p for p in ARCH if "door" not in p.obj and p.lo.y > -0.04]                 # zonder stoep
HINGE = max(p.hi.x for p in LEAF)


def sdoor():
    # de deur van het pack hangt aan de kant van x = HINGE; omdraaien, zodat hij vanaf het scharnier langs +x loopt
    kk.add(LEAF, Matrix.Diagonal((sw.SX, sw.SY, sw.SZ, 1)) @ Matrix.Rotation(math.pi, 4, "Y") @ Matrix.Translation(Vector((-HINGE, 0, 0))))


def build(lvl):
    if lvl == 2:
        sw.both(sw._deep(WALLS))
        return {"anims": {"sdoor": (-HINGE * sw.SX, 0.0, 0.0)}}
    kk.add(SIDE, turn(1.0))
    kk.add(POST, turn())
    return {"anims": {"door": (min(p.lo.z for p in DOOR) * S, 0.0, 0.0)}}


build_levels("gate", build, args, levels=(1, 2), parts={"door": door, "sdoor": sdoor})
