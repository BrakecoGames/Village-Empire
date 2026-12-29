"""Village Empire — stenen muur (level 2 van palissade en poort) uit het KayKit Medieval Hexagon Pack (CC0).

De muur van het pack heeft een buitenkant met kantelen en een binnenkant met een houten loopgang. Een hek in de game weet
niet wat buiten is, dus hier is het de buitenkant, gespiegeld: aan beide kanten hetzelfde, en smaller.
Gebruikt door fence.py (muur, zuil) en gate.py (poort met twee deuren).
"""
from mathutils import Matrix, Vector

import ve_kaykit_hex as kk
import ve_parts as vp

CUT = 0.1                                                      # hier wordt de muur doorgesneden (binnenkant van de borstwering)
SX, SY, SZ = 0.5, 0.52, 0.58                                   # het stuk van het pack is 2 lang: 1 tegel
HIGH = 1.3
DEEP = 0.12                                                    # zover loopt de voet de grond in (hellingen)


def _deep(parts):
    for p in parts:
        for f in p.faces:
            for v in f[0]:
                if v.y < 0.01:
                    v.y = -DEEP / SY
    return parts


def wall():
    # van de losse steentjes op de muur alleen die op de borstwering: de rest zie je amper en kost veel driehoeken
    return _deep([p for p in kk.load("wall_straight") if len(p.faces) > 10 or p.lo.y > 0.7])


def gate():
    """de boog is in het midden HIGH keer zo hoog (van ver te zien, een drager past eronder); de randen sluiten aan op de muur"""
    parts = kk.load("wall_straight_gate")
    for p in parts:
        for f in p.faces:
            for v in f[0]:
                v.y *= 1 + (HIGH - 1) * (1 if "door" in p.obj else min(1, max(0, (1 - abs(v.x)) / 0.4)))
    return parts


def both(parts, k=1.0, clip=(), sy=SY):
    """voorkant en zijn spiegelbeeld. k: uitrekken langs x (schuine lijn)"""
    cut = CUT + 0.001                                          # net naast de binnenkant, anders blijft dat vlak staan
    front = [((0, 0, cut), (0, 0, -1))] + list(clip)
    keep = [p for p in parts if p.hi.z > CUT + 0.002]
    for s in (1, -1):
        kk.add(keep, Matrix.Diagonal((SX * k, sy, SZ * s, 1)) @ Matrix.Translation(Vector((0, 0, -cut))), clip=front)


def pillar(r=0.165, h=0.63):
    """achthoekige zuil met hetzelfde profiel als de muur, iets hoger: hoeken, uiteinden en de overgang naar hout"""
    def c(r_, g_, b_):
        return kk._mat((r_ / 255, g_ / 255, b_ / 255), 0.03)
    rot = (0, 0.3927, 0)                                       # platte kanten recht voor de muur
    base, neck, crown, top = c(133, 143, 148), c(120, 130, 135), c(151, 163, 169), c(170, 184, 190)
    vp.cyl(r, r, 0.17 + DEEP, 8, base, (0, -DEEP, 0), rot, smooth=False)
    vp.cyl(r * 0.8, r, 0.05, 8, base, (0, 0.17, 0), rot, smooth=False)
    vp.cyl(r * 0.8, r * 0.8, h - 0.4, 8, neck, (0, 0.21, 0), rot, smooth=False)
    vp.cyl(r * 1.06, r * 0.8, 0.05, 8, neck, (0, h - 0.2, 0), rot, smooth=False)
    vp.cyl(r * 1.06, r * 1.06, 0.12, 8, crown, (0, h - 0.15, 0), rot, smooth=False)
    vp.cyl(r * 0.88, r * 1.06, 0.03, 8, top, (0, h - 0.03, 0), rot, smooth=False)
