"""Village Empire — rotsen uit 'KayKit : Forest Nature Pack 1.0 FREE' (Kay Lousberg, CC0) als bouwsteen.

De zip staat in '03. Bronmateriaal/Natuur/KayKit Forest/' (niet in git; zie vendor/LICENSES.txt voor de downloadpagina),
of in de map van omgevingsvariabele VE_KAYKIT_FOREST. Gebruikt door models/deposits.py en models/crags.py.
"""
import glob
import os
import tempfile
import zipfile

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.environ.get("VE_KAYKIT_FOREST") or os.path.normpath(
    os.path.join(HERE, "..", "..", "..", "..", "03. Bronmateriaal", "Natuur", "KayKit Forest"))
_DIR = {}


def unpack(names):
    """alleen de genoemde rotsen uit de zip, naar een tijdelijke map"""
    zips = glob.glob(os.path.join(SRC, "*.zip"))
    if not zips:
        raise SystemExit(f"KayKit Forest ontbreekt in {SRC} (zie vendor/LICENSES.txt voor de downloadpagina)")
    d = tempfile.mkdtemp(prefix="ve_forest_")
    want = {f"{n}_Color1{e}" for n in names for e in (".gltf", ".bin")} | {"forest_texture.png"}
    with zipfile.ZipFile(zips[0]) as z:
        for n in z.namelist():
            b = os.path.basename(n)
            if "/gltf/" in n and b in want:
                with open(os.path.join(d, b), "wb") as f:
                    f.write(z.read(n))
    for n in names:
        _DIR[n] = d


def load(name, ratio=1.0):
    """KayKit-rots → bmesh met gedeelde hoekpunten (de bron splitst ze per normaal), eventueel lichter gemaakt."""
    old = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(_DIR[name], name + "_Color1.gltf"))
    new = [o for o in bpy.data.objects if o not in old]
    o = next(x for x in new if x.type == "MESH")
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.transform(o.matrix_world)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-3)
    if ratio < 1:
        me = bpy.data.meshes.new("dec")
        bm.to_mesh(me)
        t = bpy.data.objects.new("dec", me)
        bpy.context.collection.objects.link(t)
        t.modifiers.new("d", "DECIMATE").ratio = ratio
        ev = t.evaluated_get(bpy.context.evaluated_depsgraph_get())
        bm.free()
        bm = bmesh.new()
        bm.from_mesh(ev.to_mesh())
        bpy.data.objects.remove(t)
    for x in new:
        bpy.data.objects.remove(x)
    for f in bm.faces:
        f.material_index = 0
    return bm


def shape(bm, height, ground, tilt=(0.0, 0.0)):
    """maat 1 breed, `height` hoog boven de grond, `ground` = deel dat in de grond zit"""
    bm.transform(Matrix.Rotation(tilt[0], 4, "X") @ Matrix.Rotation(tilt[1], 4, "Y"))
    lo = Vector([min(v.co[i] for v in bm.verts) for i in range(3)])
    hi = Vector([max(v.co[i] for v in bm.verts) for i in range(3)])
    w = (hi.x - lo.x + hi.y - lo.y) / 2
    # breedste punt vlak boven de grond: een kei die half in de aarde ligt, niet een ei op zijn punt
    zg = lo.z + (hi.z - lo.z) * ground
    c = (lo + hi) / 2
    for v in bm.verts:
        v.co = Vector(((v.co.x - c.x) / w, (v.co.y - c.y) / w, (v.co.z - zg) / (hi.z - zg) * height))


def _parts(bm):
    """groepen van verbonden hoekpunten"""
    seen, out = set(), []
    for v0 in bm.verts:
        if v0 in seen:
            continue
        seen.add(v0)
        part, stack = [], [v0]
        while stack:
            v = stack.pop()
            part.append(v)
            for e in v.link_edges:
                w = e.other_vert(v)
                if w not in seen:
                    seen.add(w)
                    stack.append(w)
        out.append(part)
    return out


def ground(bm, depth):
    """voet recht de grond in tot -depth; de onderkant zelf (nooit te zien) weg; vlakken naar buiten gericht"""
    bmesh.ops.triangulate(bm, faces=bm.faces)
    for v in bm.verts:
        if v.co.z < 0.0:
            v.co.z = -depth
    # elk los blok apart: gestapelde rotsen (Rock_1_O) bestaan uit blokken op elkaar; het bovenste loopt binnenin het
    # onderste door tot in de grond
    for part in _parts(bm):
        zmin = min(v.co.z for v in part)
        if zmin > -depth + 1e-4:
            for v in [v for v in part if v.co.z < zmin + 0.02]:
                v.co.z = -depth
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(v.co.z < -depth + 1e-4 for v in f.verts)], context="FACES")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    top = max(v.co.z for v in bm.verts)
    # de onderkant is open, dus zelf controleren
    s = sum((f.calc_center_median() - Vector((0, 0, top * 0.3))).dot(f.normal) * f.calc_area() for f in bm.faces)
    if s < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
        bm.normal_update()
    return top
