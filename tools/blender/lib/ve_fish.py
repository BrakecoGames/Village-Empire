"""Village Empire — vissen (vier soorten) en de dobber, gedeeld door items.py.

Vissen liggen met de lengte langs game-x (kop naar +x), rug naar +y, oorsprong in het midden van het lijf.
Totale lengte ~0,2 (zelfde maat als het oude item_fish), zodat de stapelindeling in js/fx.js blijft passen.

Lijf: een loft van ellipsvormige doorsneden (rug hoger dan de buik). Elk vlak krijgt een materiaal op
basis van zijn plek: donkere rug, lichte buik, flank in een schaakbordpatroon van twee tinten (schubben),
een kieuwrand en per soort een eigen tekening (strepen, stippen, lengteband). De game geeft elk vlak bovendien
een kleine kleurvariatie (jitter in de materiaalnaam), wat de schubben nog wat meer laat spreken.
Vinnen zijn dunne prisma's met dikte (van beide kanten zichtbaar), ogen een oogring met pupil en glans.

Soorten (natuurlijke tinten):
  carp   karper: hoog, gedrongen lijf, brons-goud, grote schubben, lange rugvin, baarddraden
  trout  forel: slank, olijfgroene rug met stippen, roze lengteband, zilveren buik, vetvinnetje
  perch  baars: bolle rug, groengeel met donkere dwarsbanden, stekelige eerste rugvin, oranjerode buikvinnen
  roach  voorn: zilver met blauwgrijze rug, rode oogring en roodachtige vinnen
"""
import math

import bmesh
from mathutils import Vector

from ve_parts import MATS, LEVEL, gverts, place, blob, cyl

FISH_PALETTE = {
    # karper
    "CarpBack": (0x5B5A2E, 0.05), "CarpFlank": (0xB08A3A, 0.06), "CarpFlank2": (0xA48034, 0.06), "CarpBelly": (0xE6D29A, 0.04),
    "CarpFin": (0x7A5A30, 0.05), "CarpHead": (0x8E7434, 0.05),
    # forel
    "TroutBack": (0x4E5A3A, 0.05), "TroutFlank": (0x9AA486, 0.05), "TroutFlank2": (0x939E80, 0.05), "TroutBelly": (0xEDEBE0, 0.03),
    "TroutBand": (0xD98A86, 0.05), "TroutSpot": (0x2E2A26, 0.04), "TroutFin": (0x8A8468, 0.05), "TroutHead": (0x7E8A6A, 0.05),
    # baars
    "PerchBack": (0x3E5A2E, 0.05), "PerchFlank": (0x9AAE4E, 0.06), "PerchFlank2": (0x92A548, 0.06), "PerchBelly": (0xEDE6C4, 0.03),
    "PerchBar": (0x2F3E22, 0.05), "PerchFin": (0xE0662E, 0.04), "PerchDorsal": (0x56603A, 0.05), "PerchHead": (0x7E9440, 0.05),
    # voorn
    "RoachBack": (0x45566A, 0.05), "RoachFlank": (0xC2CCD2, 0.05), "RoachFlank2": (0xB8C3CB, 0.05), "RoachBelly": (0xF2F3EE, 0.03),
    "RoachFin": (0xC8584A, 0.05), "RoachHead": (0x9AA8B4, 0.05),
    # gedeeld
    "Gill": (0x6E5A4E, 0.03), "FishEye": (0xF2E6B0, 0.0), "FishEyeR": (0xD8483A, 0.0), "Pupil": (0x121416, 0.0),
    "Glint": (0xFFFFFF, 0.0), "FishMouth": (0x5A3A34, 0.03),
    # dobber
    "BobBlack": (0x1C1C20, 0.02), "BobWhite": (0xF4F2EA, 0.0), "BobOrange": (0xF2501E, 0.0), "BobTip": (0xFF7A1A, 0.0),
    "BobStick": (0x6A4A2E, 0.03),
}

# per soort: lengte (snuit +x, staartsteel -x), hoogte boven/onder de as, breedte, en kenmerken
SPECIES = {
    "carp": dict(x0=-0.072, x1=0.082, top=0.043, bot=0.03, wid=0.023, hump=0.52, pre="Carp", eye="FishEye", tail=0.046),
    "trout": dict(x0=-0.078, x1=0.086, top=0.025, bot=0.022, wid=0.016, hump=0.5, pre="Trout", eye="FishEye", tail=0.036),
    "perch": dict(x0=-0.072, x1=0.08, top=0.035, bot=0.023, wid=0.016, hump=0.62, pre="Perch", eye="FishEye", tail=0.036),
    "roach": dict(x0=-0.074, x1=0.082, top=0.03, bot=0.026, wid=0.014, hump=0.56, pre="Roach", eye="FishEyeR", tail=0.04),
}


def _obj(bm, mats, smooth=True):
    """bmesh → object met meerdere materialen (face.material_index verwijst naar `mats`)."""
    import bpy
    import math as _m
    me = bpy.data.meshes.new("fish")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("fish", me)
    bpy.context.collection.objects.link(obj)
    for m in mats:
        me.materials.append(MATS[m])
    for p in me.polygons:
        p.use_smooth = smooth
    if smooth:
        me.set_sharp_from_angle(angle=_m.radians(55))
    LEVEL.append(obj)
    return obj


def _profile(u, peak, p=0.85):
    """0 bij de staartsteel (u=0) en de snuit (u=1), 1 bij `peak`; afgerond (geen kegels)."""
    if u <= peak:
        t = u / peak
        return 0.28 + 0.72 * math.sin(t * math.pi / 2) ** p
    t = (u - peak) / (1 - peak)
    return max(0.0, math.cos(t * math.pi / 2)) ** 0.72


def local(sp, u):
    """Doorsnede van het lijf op u (0 = staartsteel, 1 = snuit): (x, boven, onder, halve breedte, hoogte as)."""
    d = SPECIES[sp]
    x = d["x0"] + (d["x1"] - d["x0"]) * u
    top, bot, wid = d["top"] * _profile(u, d["hump"]), d["bot"] * _profile(u, d["hump"] - 0.06), d["wid"] * _profile(u, 0.42, 0.7)
    return x, top, bot, wid, (top - bot) * 0.08


def surf(sp, u, a, lift=0.0004):
    """Punt op het lijfoppervlak op u en hoek a (0 = zijkant +z, pi/2 = rug) plus de normaal (benaderd)."""
    x, top, bot, wid, cy = local(sp, u)
    s, c = math.sin(a), math.cos(a)
    y = cy + (top if s > 0 else bot) * s
    z = wid * (abs(c) ** 0.85) * (1 if c >= 0 else -1)
    n = Vector((0.0, s / max(top if s > 0 else bot, 1e-4), c / max(wid, 1e-4))).normalized()
    return Vector((x, y, z)) + n * lift, n


def body(sp, rings=12, seg=8):
    d = SPECIES[sp]
    pre = d["pre"]
    mats = [pre + "Back", pre + "Flank", pre + "Flank2", pre + "Belly", "Gill", pre + "Head",
            {"trout": "TroutSpot", "perch": "PerchBar"}.get(sp, pre + "Flank2"), "TroutBand" if sp == "trout" else pre + "Flank"]
    BACK, FL, FL2, BELLY, GILL, HEAD, MARK, BAND = range(8)
    bm = bmesh.new()
    secs = []
    for i in range(rings):
        u = i / (rings - 1)
        x, top, bot, wid, cy = local(sp, u)                  # as iets boven het midden: bolle rug
        if i == rings - 1:
            top, bot, wid, cy = 0.0, 0.0, 0.0, 0.0
        ring = []
        for j in range(seg):
            a = j / seg * 2 * math.pi
            s, c = math.sin(a), math.cos(a)
            y = cy + (top if s > 0 else bot) * s
            z = wid * (abs(c) ** 0.85) * (1 if c >= 0 else -1)
            ring.append((x, y, z))
        if i == rings - 1:
            secs.append(gverts(bm, [ring[0]]))               # snuitpunt
        else:
            secs.append(gverts(bm, ring))
    rnd = __import__("random").Random(sum(ord(ch) * 31 ** k for k, ch in enumerate(sp)) & 0xFFFF)
    for i in range(rings - 1):
        u = (i + 0.5) / (rings - 1)
        a_, b_ = secs[i], secs[i + 1]
        for j in range(seg):
            jn = (j + 1) % seg
            if len(b_) == 1:
                f = bm.faces.new((a_[j], a_[jn], b_[0]))
            else:
                f = bm.faces.new((a_[j], a_[jn], b_[jn], b_[j]))
            # plek op het lijf: t = -1 (buik) … 1 (rug)
            t = math.sin((j + 0.5) / seg * 2 * math.pi)
            m = FL if (i + j) % 2 == 0 else FL2
            if t > 0.55:
                m = BACK
            elif t < -0.45:
                m = BELLY
            if sp == "perch" and t > -0.35 and (u * 6.0) % 1.0 < 0.38 and 0.18 < u < 0.74:
                m = MARK
            if sp == "trout" and abs(t) < 0.2 and 0.1 < u < 0.78 and m != MARK:
                m = BAND
            if u >= 0.8:
                m = HEAD if t > -0.45 else BELLY
            f.material_index = m
    # staartsteel dicht
    bm.faces.new(list(reversed(secs[0])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return _obj(bm, mats)


def fin(pts, mat, z=0.0, thick=0.0025, ry=0.0, rx=0.0, pos=(0, 0, 0)):
    """Vlakke vin: veelhoek `pts` [(x, y)] in het xy-vlak, met dikte (twee kanten zichtbaar)."""
    bm = bmesh.new()
    f = gverts(bm, [(x, y, z + thick / 2) for x, y in pts])
    b = gverts(bm, [(x, y, z - thick / 2) for x, y in pts])
    n = len(pts)
    bm.faces.new(f)
    bm.faces.new(list(reversed(b)))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((f[i], b[i], b[j], f[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bmesh.ops.triangulate(bm, faces=[fc for fc in bm.faces if len(fc.verts) > 4])
    o = _obj(bm, [mat], smooth=False)
    return place(o, pos, (rx, ry, 0))


def spot(x, y, z, nrm, r, mat):
    """Klein plat ruitje (2 driehoeken) op het lijf, met de voorkant langs de normaal nrm."""
    n = Vector(nrm).normalized()
    t = Vector((1, 0, 0))
    b = n.cross(t).normalized()
    c = Vector((x, y, z)) + n * 0.0004
    bm = bmesh.new()
    vs = gverts(bm, [tuple(c + t * r), tuple(c + b * r * 0.8), tuple(c - t * r), tuple(c - b * r * 0.8)])
    f = bm.faces.new(vs)
    bm.normal_update()
    if (M3inv() @ f.normal).dot(n) < 0:
        f.normal_flip()
    _obj(bm, [mat], smooth=False)


def spot_strip(a, b, w, mat):
    """Dun strookje van punt a naar b op het lijf (a, b = (punt, normaal))."""
    (pa, na), (pb, nb) = a, b
    t = (pb - pa)
    side = ((na + nb) / 2).cross(t).normalized() * w / 2
    bm = bmesh.new()
    vs = gverts(bm, [tuple(pa - side), tuple(pb - side), tuple(pb + side), tuple(pa + side)])
    f = bm.faces.new(vs)
    bm.normal_update()
    if (M3inv() @ f.normal).dot((na + nb) / 2) < 0:
        f.normal_flip()
    _obj(bm, [mat], smooth=False)


def M3inv():
    from ve_parts import M3
    return M3.inverted()


def fish(sp):
    d = SPECIES[sp]
    pre = d["pre"]
    x0, x1, top, bot, tl = d["x0"], d["x1"], d["top"], d["bot"], d["tail"]
    finm = pre + "Fin"
    body(sp)
    # staartvin (gevorkt; karper en voorn dieper ingesneden)
    fork = 0.7 if sp in ("carp", "roach", "trout") else 0.82
    fin([(x0 + 0.006, 0.006), (x0 - 0.035, tl * 0.95), (x0 - 0.026, 0.0 + tl * 0.05), (x0 - 0.035 * fork / 0.7 * 0.9, -tl * 0.85),
         (x0 + 0.006, -0.006)], finm, thick=0.003)
    # rugvin
    if sp == "perch":
        spikes = [(-0.008 + k * 0.0075, top * 0.9 + (0.022 if k % 2 == 0 else 0.012)) for k in range(6)]
        fin([(-0.012, top * 0.85)] + spikes + [(0.034, top * 0.7)], "PerchDorsal", thick=0.0025)
        fin([(-0.044, top * 0.55), (-0.038, top * 0.55 + 0.018), (-0.016, top * 0.68 + 0.012), (-0.012, top * 0.75)], finm, thick=0.0025)
    elif sp == "carp":
        fin([(-0.03, top * 0.62), (0.006, top * 0.95 + 0.022), (0.03, top * 0.85), (0.028, top * 0.92)], finm, thick=0.0028)
    else:
        fin([(-0.018, top * 0.78), (-0.004, top * 0.9 + 0.02), (0.016, top * 0.86)], finm, thick=0.0025)
    if sp == "trout":       # vetvinnetje
        fin([(-0.05, top * 0.45), (-0.044, top * 0.45 + 0.008), (-0.038, top * 0.55)], finm, thick=0.002)
    # aarsvin en buikvinnen (onder), borstvinnen (zij, achter de kieuw)
    fin([(-0.044, -bot * 0.5), (-0.038, -bot * 0.5 - 0.016), (-0.022, -bot * 0.7)], finm, thick=0.0025)
    for sz in (-1, 1):
        fin([(0.0, -bot * 0.85), (-0.012, -bot * 0.85 - 0.016), (0.012, -bot * 0.95)], finm, z=sz * d["wid"] * 0.35, thick=0.002, rx=sz * 0.35)
        fin([(0.04, -bot * 0.15), (0.022, -bot * 0.15 - 0.016), (0.028, -bot * 0.05 - 0.004)], finm, z=sz * d["wid"] * 0.92, thick=0.002, rx=sz * 0.55)
    # ogen: oogring, pupil, glans (beide kanten)
    ue = 0.885
    for sz in (-1, 1):
        p, n = surf(sp, ue, 0.42 if sz > 0 else math.pi - 0.42, lift=-0.0004)
        ry = math.atan2(n.x, n.z) if sz > 0 else math.atan2(n.x, -n.z)
        cyl(0.0056, 0.0056, 0.0018, 8, d["eye"], pos=tuple(p), rot=(sz * math.pi / 2, 0, 0), center=True, smooth=False)
        cyl(0.0033, 0.0033, 0.0018, 6, "Pupil", pos=tuple(p + Vector((0.0004, 0, sz * 0.0007))), rot=(sz * math.pi / 2, 0, 0), center=True, smooth=False)
        cyl(0.0, 0.0012, 0.0008, 3, "Glint", pos=tuple(p + Vector((0.0016, 0.0013, sz * 0.0014))), rot=(sz * math.pi / 2, 0, 0), smooth=False)
        # kieuwdeksel: een dunne gebogen rand achter het oog
        pts = [surf(sp, 0.765 + 0.012 * math.sin(k / 4 * math.pi), (0.95 - k * 0.42) * (1 if sz > 0 else -1) + (0 if sz > 0 else math.pi), lift=0.0005)
               for k in range(5)]
        for k in range(4):
            spot_strip(pts[k], pts[k + 1], 0.0017, "Gill")
    # bek: kleine donkere mond aan de snuit
    blob(0.0042, "FishMouth", (x1 - 0.002, -bot * 0.12, 0), scale=(0.8, 0.5, 1.0), sub=0)
    if sp == "trout":       # zwarte stippen op rug en flanken (kleine ruitjes net boven het oppervlak)
        rnd = __import__("random").Random(77)
        for k in range(18):
            u = 0.14 + rnd.random() * 0.6
            a = rnd.uniform(0.25, 1.3)
            p, n = surf(sp, u, a if k % 2 else math.pi - a, lift=0.0005)
            spot(p.x, p.y, p.z, tuple(n), 0.0024 + rnd.random() * 0.0012, "TroutSpot")
    if sp == "carp":        # baarddraden
        for sz in (-1, 1):
            cyl(0.0008, 0.0012, 0.012, 3, "CarpFin", pos=(x1 - 0.004, -bot * 0.2, sz * 0.004), rot=(sz * 0.6, 0, -2.3), smooth=False)


def bobber():
    """Dobber, oorsprong op de waterlijn: zwart druppellijf, witte ring op de waterlijn, oranje top,
    antenne met felle punt, stokje onder water. Hoogte ~0,075 tegel."""
    bm = bmesh.new()
    seg = 8
    prof = [(-0.026, 0.0012), (-0.021, 0.0058), (-0.014, 0.0098), (-0.006, 0.0112), (0.0, 0.0108), (0.004, 0.0102),
            (0.009, 0.0086), (0.014, 0.0058), (0.0175, 0.0026)]
    rings = []
    for y, r in prof:
        rings.append(gverts(bm, [(math.cos(j / seg * 2 * math.pi) * r, y, math.sin(j / seg * 2 * math.pi) * r) for j in range(seg)]))
    for i in range(len(rings) - 1):
        ym = (prof[i][0] + prof[i + 1][0]) / 2
        for j in range(seg):
            jn = (j + 1) % seg
            f = bm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][jn], rings[i][jn]))
            f.material_index = 0 if ym < -0.0035 else (1 if ym < 0.0025 else 2)
    bot = bm.faces.new(list(reversed(rings[0])))
    bot.material_index = 0
    top = bm.faces.new(rings[-1])
    top.material_index = 2
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    _obj(bm, ["BobBlack", "BobWhite", "BobOrange"], smooth=True)
    cyl(0.0016, 0.0022, 0.03, 5, "BobOrange", pos=(0, 0.0165, 0), smooth=False)          # antenne
    blob(0.0034, "BobTip", (0, 0.047, 0), scale=(1, 1.4, 1), sub=1)                     # felle punt
    cyl(0.0012, 0.0012, 0.03, 4, "BobStick", pos=(0, -0.054, 0), smooth=False)           # stokje onder water
