"""Village Empire — modellen uit 'KayKit : Medieval Hexagon Pack 1.0 FREE' (Kay Lousberg, CC0) als bouwsteen.

De zip staat in '03. Bronmateriaal/Gebouwen/KayKit Medieval Hexagon/' (niet in git; zie vendor/LICENSES.txt voor de
downloadpagina), of in de map van omgevingsvariabele VE_KAYKIT_HEX. Gebruikt door mine.py, well.py, fence.py en items.py.

Het pack kleurt met één textuur (hexagons_medieval.png). De game tekent gebouwen met kleuren per driehoek, dus elk vlak
krijgt hier een materiaal met de kleur die de textuur op die plek heeft (afgerond, zodat het er weinig worden).
"""
import glob
import os
import tempfile
import zipfile

import bmesh
import bpy
from mathutils import Matrix, Vector

import ve_blender as ve
import ve_parts as vp

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.environ.get("VE_KAYKIT_HEX") or os.path.normpath(
    os.path.join(HERE, "..", "..", "..", "..", "03. Bronmateriaal", "Gebouwen", "KayKit Medieval Hexagon"))
TEX = "hexagons_medieval.png"
_IMG = {}


class Part:
    """los onderdeel (verbonden vlakken) van een pack-model, in game-assen: x, y (omhoog), z (naar voren)"""

    def __init__(self, obj, faces):
        self.obj = obj                              # naam van het object in het pack
        self.faces = faces                          # [([hoekpunten], kleur, cel)]
        pts = [p for f in faces for p in f[0]]
        self.lo = Vector([min(p[i] for p in pts) for i in range(3)])
        self.hi = Vector([max(p[i] for p in pts) for i in range(3)])
        self.mid = (self.lo + self.hi) / 2
        self.cells = {f[2] for f in faces}


def _color(u, v):
    w, h, px = _IMG["w"], _IMG["h"], _IMG["px"]
    x, y = min(w - 1, max(0, int(u * w))), min(h - 1, max(0, int(v * h)))
    i = (y * w + x) * 4
    return px[i:i + 3]


def load(name):
    """pack-model → lijst van Part"""
    zips = glob.glob(os.path.join(SRC, "*.zip"))
    if not zips:
        raise SystemExit(f"KayKit Medieval Hexagon ontbreekt in {SRC} (zie vendor/LICENSES.txt voor de downloadpagina)")
    d = tempfile.mkdtemp(prefix="ve_hex_")
    want = {name + ".gltf", name + ".bin", TEX}
    with zipfile.ZipFile(zips[0]) as z:
        for n in z.namelist():
            b = os.path.basename(n)
            if "/gltf/" in n and b in want:
                with open(os.path.join(d, b), "wb") as f:
                    f.write(z.read(n))
    if not _IMG:
        img = bpy.data.images.load(os.path.join(d, TEX))
        _IMG.update(w=img.size[0], h=img.size[1], px=list(img.pixels))        # 8-bits sRGB: de waarden zoals in het bestand
    old = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(d, name + ".gltf"))
    new = [o for o in bpy.data.objects if o not in old]
    out = []
    for o in new:
        if o.type != "MESH":
            continue
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bm.transform(o.matrix_world)
        uv = bm.loops.layers.uv.active
        lay = bm.faces.layers.int.new("ve")
        info = []
        for i, f in enumerate(bm.faces):
            u = sum(q[uv].uv.x for q in f.loops) / len(f.loops)
            v = sum(q[uv].uv.y for q in f.loops) / len(f.loops)
            f[lay] = i
            info.append((_color(u, v), (int(u * 8), int(v * 8))))
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        seen = set()
        for f0 in bm.faces:
            if f0 in seen:
                continue
            seen.add(f0)
            stack, part = [f0], []
            while stack:
                f = stack.pop()
                part.append(f)
                for v in f.verts:
                    for g in v.link_faces:
                        if g not in seen:
                            seen.add(g)
                            stack.append(g)
            # blender (x, y, z) → game (x, z, -y)
            out.append(Part(o.name.split(".")[0], [([Vector((v.co.x, v.co.z, -v.co.y)) for v in f.verts],) + info[f[lay]] for f in part]))
        bm.free()
    for o in new:
        bpy.data.objects.remove(o)
    return out


def _mat(col, jitter):
    q = [min(255, int(round(c * 255 / 10.0)) * 10) for c in col]
    key = "KK%02X%02X%02X" % tuple(q)
    if key not in vp.MATS:
        vp.MATS[key] = ve.material(f"{key}@{jitter}", ve.hex_color((q[0] << 16) | (q[1] << 8) | q[2]), roughness=0.9)
    return key


def add(parts, M=None, jitter=0.03, recolor=None, clip=None):
    """onderdelen in het huidige level zetten. M: game-matrix (4×4). recolor(cel, kleur) → nieuwe kleur of materiaalnaam.
    clip: [(punt, normaal), ...] in de assen van het pack: alles aan de kant van de normaal valt weg."""
    M = M or Matrix.Identity(4)
    by = {}
    for p in parts:
        for vs, col, cell in p.faces:
            c = recolor(cell, col) if recolor else None
            key = c if isinstance(c, str) else _mat(c or col, jitter)
            by.setdefault(key, []).append(vs)
    flip = M.to_3x3().determinant() < 0
    for key, faces in by.items():
        bm = bmesh.new()
        for vs in faces:
            f = bm.faces.new([bm.verts.new(v) for v in (reversed(vs) if flip else vs)])
            f.smooth = False
        for co, no in clip or []:
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no, clear_outer=True)
        if not bm.faces:
            bm.free()
            continue
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        bm.transform(vp.M3.to_4x4() @ M)
        vp.new_obj("kk", bm, key)


def at(scale=1.0, pos=(0, 0, 0), rot=0.0):
    """schaal (getal of (x, y, z)), draaiing om y, dan verplaatsen"""
    s = (scale,) * 3 if isinstance(scale, (int, float)) else scale
    return Matrix.Translation(Vector(pos)) @ Matrix.Rotation(rot, 4, "Y") @ Matrix.Diagonal((*s, 1.0))
