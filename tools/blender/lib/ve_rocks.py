"""Village Empire — gedeelde bouwsteen voor natuurlijke rotsen (decoratie en steenafzettingen).

Werkt direct in Blender-assen (Z omhoog, 1 eenheid = 1 tegel, maaiveld op z = 0). De glTF-export zet
het om naar de Y-omhoog van de game.

Een rotsblok (`stone`):
  1. punten gelijkmatig op een (afgeplatte, gedraaide) ellipsoïde, met wat ruis → convex omhulsel
     (gelijkmatig verdeeld: geen uitschieters, dus geen spitse punten);
  2. bijna-vlakke driehoeken samengevoegd tot brede vlakken (gebroken steen);
  3. alle randen afgeschuind (bevel): afgeronde, verweerde randen;
  4. lichte vervorming met ruis (niet perfect symmetrisch);
  5. de voet loopt door tot `-depth` onder het maaiveld en is daar vlak afgesneden. Elk los deel van
     een model reikt zo tot dezelfde diepte: in de game zit het altijd in de grond (geen zwevende delen);
  6. kleur per vlak: gevlekte grijstinten met wat bruin/groen, mos alleen op bovenkanten, een donkere
     voet en eventueel een subtiele scheur (ondiepe groef, iets donkerder).

`check_grounded` controleert na het samenvoegen dat elk los deel tot de bodem reikt.
"""
import math
import random

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector, noise

import ve_blender as ve

MATS = {}


def palette(pal):
    """pal: {naam: (0xRRGGBB, jitter)} -> materialen 'naam@jitter' (zie js/glb-models.js)."""
    MATS.clear()
    for k, (c, j) in pal.items():
        MATS[k] = ve.material(f"{k}@{j}", ve.hex_color(c), roughness=0.95)


def _fib(n, R):
    """n punten gelijkmatig op de eenheidsbol (Fibonacci), licht verschoven"""
    pts = []
    ga = math.pi * (3 - math.sqrt(5))
    off = R.uniform(0, 6.28)
    for i in range(n):
        y = 1 - 2 * (i + 0.5) / n
        r = math.sqrt(max(0.0, 1 - y * y))
        a = i * ga + off + R.uniform(-0.25, 0.25)
        pts.append(Vector((math.cos(a) * r, math.sin(a) * r, y)))
    return pts


class Style:
    """kleurkeuze per vlak"""
    def __init__(self, base=("Rock", "RockL", "RockD"), warm=None, moss=0.18, moss_mats=("Moss", "MossL"),
                 foot="RockFoot", crack="Crack", lichen=None, lichen_p=0.0, layers=0.0, cut="Cut"):
        self.base, self.warm, self.moss, self.moss_mats = base, warm, moss, moss_mats
        self.foot, self.crack, self.lichen, self.lichen_p, self.layers = foot, crack, lichen, lichen_p, layers
        self.cut = cut


def stone(bm_all, center, size, R, style, rot=(0.0, 0.0, 0.0), depth=0.12, n=12, flat_angle=14.0,
          bevel=0.2, segments=1, wobble=0.035, cracks=0, seed=0, cuts=None):
    """Eén afgerond rotsblok in bm_all (bmesh). center = (x, y, z) van het midden van de ellipsoïde,
    size = halve assen (rx, ry, rz). Het deel onder z = 0 wordt doorgetrokken tot -depth.
    cuts: vlakke sneden [(punt, normaal, merk)], zie hieronder."""
    bm = bmesh.new()
    m = Euler(rot, "XYZ").to_matrix()
    c = Vector(center)
    pts = []
    for d in _fib(n, R):
        d = d * (1.0 + R.uniform(-0.07, 0.07))
        pts.append(c + m @ Vector((d.x * size[0], d.y * size[1], d.z * size[2])))
    vs = [bm.verts.new(p) for p in pts]
    bmesh.ops.convex_hull(bm, input=vs)
    for v in [v for v in bm.verts if not v.link_faces]:
        bm.verts.remove(v)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=min(size) * 0.18)
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(flat_angle), verts=bm.verts, edges=bm.edges)
    bm.normal_update()
    # vlakke sneden: (punt, normaal, merk). Merk 255 = vers gewonnen steen (licht, "Cut"),
    # 254 = breukvlak (gespleten kei, donkerder). De kant waar de normaal heen wijst verdwijnt.
    for (co, no, mark) in (cuts or ()):
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        res = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=Vector(co), plane_no=Vector(no).normalized(), clear_outer=True)
        edges = [e for e in res["geom_cut"] if isinstance(e, bmesh.types.BMEdge)]
        if edges:
            f = bmesh.ops.edgeloop_fill(bm, edges=edges)
            for face in f.get("faces", []):
                face.material_index = mark
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel > 0:
        # afschuinen als percentage van de aangrenzende randen: elke rand wordt even zacht, korte randen
        # overlappen nooit (een vaste maat met clamp_overlap maakt álle randen zo smal als de kortste)
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(45.0, bevel * 100), offset_type="PERCENT",
                        segments=segments, profile=0.5, affect="EDGES", clamp_overlap=False)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.normal_update()
    # vervormen (verweerd, onregelmatig), niet de voet
    nv = Vector((seed * 1.7 + 3.1, seed * 0.9 + 7.3, seed * 2.3 + 1.1))
    amp = min(size) * wobble * 4
    for v in bm.verts:
        if v.co.z <= 0.01:
            continue
        k = noise.noise(v.co * (3.2 / max(size)) + nv)
        v.co += v.normal * amp * k
    # voet doortrekken tot onder het maaiveld en vlak afsnijden op -depth
    zmin = min(v.co.z for v in bm.verts)
    target = -depth * 1.5
    if zmin > target:
        for v in bm.verts:
            if v.co.z < 0:
                v.co.z = v.co.z * (target / zmin) if zmin < -1e-4 else target * 0.5
    for v in bm.verts:
        if v.co.z < -depth:
            v.co.z = -depth
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    # scheuren: ondiepe, donkere groef op een deel van het oppervlak
    crack_faces = set()
    for _ in range(cracks):
        crack_faces |= _crack(bm, c, size, R)
    _paint(bm, c, size, R, style, seed, crack_faces)
    # in de gedeelde bmesh zetten
    me = bpy.data.meshes.new("tmp")
    bm.to_mesh(me)
    bm.free()
    bm_all.from_mesh(me)
    bpy.data.meshes.remove(me)


def _crack(bm, c, size, R):
    """dunne groef: twee evenwijdige snijvlakken dicht bij elkaar; het smalle strookje ertussen
    zakt iets in en wordt donker. Alleen op een stuk van het oppervlak (niet rondom)."""
    a = R.uniform(0, 6.28)
    tilt = R.uniform(0.15, 0.6)
    no = Vector((math.cos(a) * math.cos(tilt), math.sin(a) * math.cos(tilt), math.sin(tilt) * R.choice((-1, 1)))).normalized()
    co = c + Vector((R.uniform(-0.25, 0.25) * size[0], R.uniform(-0.25, 0.25) * size[1], R.uniform(0.0, 0.35) * size[2]))
    gap = max(0.008, min(size) * 0.05)
    # beperkt tot de kant van de rots waar de scheur zichtbaar is (halve rots)
    side = Vector((-no.y, no.x, 0)).normalized() if abs(no.z) < 0.99 else Vector((1, 0, 0))
    if R.random() < 0.5:
        side = -side

    def region():
        out = []
        for f in bm.faces:
            p = f.calc_center_median()
            if (p - c).dot(side) > -0.05 * max(size) and p.z > 0.0:
                out.append(f)
        return out

    for s in (-gap / 2, gap / 2):
        fs = region()
        geom = list({v for f in fs for v in f.verts}) + list({e for f in fs for e in f.edges}) + fs
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co + no * s, plane_no=no)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.normal_update()
    out = set()
    dent = gap * 0.9
    moved = set()
    for f in bm.faces:
        p = f.calc_center_median()
        d = (p - co).dot(no)
        if abs(d) < gap * 0.55 and (p - c).dot(side) > -0.05 * max(size) and p.z > 0.02:
            out.add(f)
            for v in f.verts:
                if v not in moved and abs((v.co - co).dot(no)) < gap * 0.6:
                    moved.add(v)
    for v in moved:
        v.co -= v.normal * dent
    bm.normal_update()
    return out


def _paint(bm, c, size, R, style, seed, crack_faces):
    """materiaal per vlak (de game maakt daar vertex-kleuren van). Mos in samenhangende plekken op de
    bovenkant (niet als losse driehoekjes): eerst een ruwe keuze, dan twee buurtrondes."""
    faces = list(bm.faces)
    S = max(size)
    off = Vector((seed * 3.3, seed * 1.1, 5.0))
    ztop = max(v.co.z for v in bm.verts)
    special = lambda f: f.material_index >= 254 or f in crack_faces  # noqa: E731
    moss = set()
    if style.moss > 0:
        for f in faces:
            nz = f.normal.z
            if special(f) or nz < 0.35:
                continue
            p = f.calc_center_median()
            n1 = noise.noise(p * (1.3 / S) + off)
            hi = (p.z - c[2]) / max(1e-3, ztop - c[2])          # 0 = midden … 1 = top
            if nz * 0.9 + n1 * 0.8 + hi * 0.35 > 1.25 - style.moss * 1.3:
                moss.add(f)
        for _ in range(2):                                     # losse plekjes weg, gaatjes dicht
            nxt = set()
            for f in faces:
                if special(f) or f.normal.z < 0.2:
                    continue
                k = sum(1 for e in f.edges for g in e.link_faces if g is not f and g in moss)
                if (f in moss and k >= 1) or (k >= 2 and f.normal.z > 0.3):
                    nxt.add(f)
            moss = nxt
    names = []
    for f in faces:
        p = f.calc_center_median()
        nz = f.normal.z
        n1 = noise.noise(p * (1.6 / S) + off * 0.7)
        n2 = noise.noise(p * (3.5 / S) + Vector((1.0, seed * 1.9, 2.0)))
        if f.material_index == 255:
            name = style.cut
        elif f.material_index == 254:
            name = style.base[2]
        elif f in crack_faces:
            name = style.crack
        elif f in moss:
            name = style.moss_mats[0] if n2 < 0.15 else style.moss_mats[-1]
        elif p.z < 0.03 and nz < 0.55:
            name = style.foot
        elif style.lichen and nz > 0.3 and R.random() < style.lichen_p:
            name = style.lichen
        else:
            t = n1 + 0.35 * n2
            if style.layers:                                  # gelaagd gesteente: banden
                t += 0.6 * math.sin(p.z * style.layers + n1 * 1.2)
            if style.warm and t < -0.45:
                name = style.warm
            elif t > 0.3:
                name = style.base[1]
            elif t < -0.2 or nz < -0.25:
                name = style.base[2]
            else:
                name = style.base[0]
        names.append(name)
    _apply_names(bm, names)


def hewn_block(bm_all, c, size, yaw, R, style, depth=0.12, tilt=0.0):
    """ruw behakt steenblok (44 driehoeken): een kubus met licht verschoven hoeken en afgeschuinde randen.
    c = (x, y) op de grond, size = (breedte, diepte, hoogte boven de grond). Zaagvlakken licht (style.cut),
    de afgeschuinde randen in de steenkleur. De onderkant loopt door tot -depth."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    m = Euler((tilt, R.uniform(-0.05, 0.05), yaw), "XYZ").to_matrix()
    for v in bm.verts:
        x, y, z = v.co.x * size[0], v.co.y * size[1], (v.co.z + 0.5)
        z = z * size[2] if z > 0.5 else -depth * 1.4
        p = Vector((x + R.uniform(-0.08, 0.08) * size[0], y + R.uniform(-0.08, 0.08) * size[1], z + R.uniform(-0.06, 0.06) * size[2]))
        v.co = m @ p + Vector((c[0], c[1], 0))
    for f in bm.faces:
        f.material_index = 255
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=18.0, offset_type="PERCENT", segments=1, profile=0.5,
                    affect="EDGES", clamp_overlap=False)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    for v in bm.verts:
        if v.co.z < -depth:
            v.co.z = -depth
    bm.normal_update()
    names = []
    for f in bm.faces:
        if f.material_index == 255 and f.calc_area() > (size[0] * size[1]) * 0.08:
            names.append(style.cut if f.normal.z > 0.5 else style.base[1])     # zaagvlak boven licht, zijkanten steenkleur
        else:
            names.append(style.foot if f.calc_center_median().z < 0.02 else style.base[0])
    _apply_names(bm, names)
    me = bpy.data.meshes.new("tmp")
    bm.to_mesh(me)
    bm.free()
    bm_all.from_mesh(me)
    bpy.data.meshes.remove(me)


_ORDER = []


def _apply_names(bm, names):
    for f, nm in zip(bm.faces, names):
        if nm not in _ORDER:
            _ORDER.append(nm)
        f.material_index = _ORDER.index(nm)


def finish(name, bm, depth, budget=None):
    """bmesh → object met de juiste materialen; controleert dat elk los deel tot -depth reikt."""
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for nm in _ORDER:
        me.materials.append(MATS[nm])
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    for p in me.polygons:
        p.use_smooth = False
    check_grounded(obj, depth)
    tris = ve.triangle_count([obj])
    if budget and tris > budget:
        raise SystemExit(f"VE-BLENDER: {name} heeft {tris} driehoeken > {budget}")
    print(f"VE-BLENDER-ITEM {name} tris={tris}")
    return obj


def check_grounded(obj, depth):
    """elk los deel (eilandje van verbonden vlakken) moet tot -depth reiken: anders zweeft het in de game"""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    seen = set()
    parts = 0
    for f0 in bm.faces:
        if f0.index in seen:
            continue
        stack, zmin = [f0], 9.0
        seen.add(f0.index)
        while stack:
            f = stack.pop()
            for v in f.verts:
                zmin = min(zmin, v.co.z)
                for g in v.link_faces:
                    if g.index not in seen:
                        seen.add(g.index)
                        stack.append(g)
        parts += 1
        if zmin > -depth + 1e-3:
            bm.free()
            raise SystemExit(f"VE-BLENDER: {obj.name}: los deel reikt maar tot z={zmin:.3f} (moet {-depth:.3f}): zwevend deel")
    bm.free()
    return parts


def ensure_order_reset():
    _ORDER.clear()
