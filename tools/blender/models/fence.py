"""Village Empire — Palissade (fence): houten hek van puntige palen, uit het KayKit Medieval Hexagon Pack (CC0).

fence_l1: een recht stuk van één tegel (langs x), voor de bouwkaart en het spookbeeld bij het plaatsen.
De game tekent het echte hek uit losse onderdelen (js/fence.js), zodat stukken vanzelf op hun buren aansluiten:
    fence_part_arm    van het midden van de tegel naar de rand (langs +x, 0 → 0,5)
    fence_part_armd   hetzelfde naar een hoek van de tegel (0 → 0,707), voor schuine lijnen
    fence_part_post   dikke paal op hoeken, uiteinden en kruisingen
fence_l2 is de stenen muur (ve_stonewall.py), met dezelfde onderdelen: fence_part_sarm, _sarmd en _spost (zuil).
De poort staat in gate.py. Bouwen: npm run models -- fence gate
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
setup(seed=515)
LEN = 1.1547                                                  # lengte in het pack (rand van een zeshoek)
S = 1.0 / LEN
STRAIGHT = kk.load("fence_wood_straight")
GATE = kk.load("fence_wood_straight_gate")
POST = [p for p in GATE if 0.15 < p.lo.z < 0.17 and p.hi.y > 0.55]
SIDE = [p for p in GATE if 0.28 < p.lo.z < 0.32]
WALL = sw.wall()
CENTER = ((0, 0, 0), (0, 0, -1))                              # alles voor het midden van het stuk valt weg


def along_x(s, dx=0.0, sx=1.0):
    """hek van het pack (langs z, op x = -1) → langs x, midden op 0"""
    return Matrix.Translation(Vector((dx, 0, 0))) @ Matrix.Diagonal((sx, 1, 1, 1)) @ kk.at(s, (0, 0, 0), math.pi / 2) @ Matrix.Translation(Vector((1, 0, 0)))


def arm():
    kk.add(STRAIGHT, along_x(S), clip=[CENTER])


def armd():
    arm()
    p = SIDE[0]
    w = (p.hi.z - p.lo.z) * S
    k = (math.sqrt(0.5) - 0.5) / w
    kk.add(SIDE, along_x(S, 0.5 - p.lo.z * S * k, k))


def post():
    p = POST[0]
    kk.add(POST, along_x(S, -p.mid.z * S))


def sarm(k=1.0):
    # iets te lang: de helften vallen net over elkaar, anders zie je op de naad een lichte streep
    sw.both([p for p in WALL if p.hi.x > 0], k * 1.006, clip=[((-0.006, 0, 0), (-1, 0, 0))])


def build(lvl):
    if lvl == 2:
        sw.both(WALL)
    else:
        kk.add(STRAIGHT, along_x(S))
    return None


build_levels("fence", build, args, levels=(1, 2), parts={"arm": arm, "armd": armd, "post": post,
                                                       "sarm": sarm, "sarmd": lambda: sarm(math.sqrt(2)), "spost": sw.pillar})
