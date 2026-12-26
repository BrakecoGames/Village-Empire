"""Village Empire — winbare steenafzettingen voor de groeve (Quarry), uit de rotsen van KayKit.

Bron: 'KayKit : Forest Nature Pack 1.0 FREE' van Kay Lousberg (CC0), als zip in
'03. Bronmateriaal/Natuur/KayKit Forest/' (niet in git; zie vendor/LICENSES.txt voor de downloadpagina).

Uitvoer: public/models/deposits.glb met losse stenen. De game (js/rocks.js) maakt er per tegel een groep van:
    deposit_b1 … b3   grote ronde keien (Rock_3_G, H, K), met een klein vers breukvlak
    deposit_h1 … h3   dezelfde keien, half gewonnen: twee grote, lichte hakvlakken
    deposit_a1, a2    gelaagde, hoekige brokken (Rock_1_D, G) voor leisteen en basalt
    deposit_g1, g2    dezelfde brokken, half gewonnen
    deposit_m1, m2    middelgrote en kleine stenen aan de voet (Rock_3_A, C), licht van gewicht
    deposit_rubble    steenschilfers: wat overblijft als de afzetting op is

Maat: elke losse steen is gemiddeld 1 breed (de game schaalt naar de echte maat) en loopt door tot DEPTH onder het
maaiveld, vlak afgesneden: op een helling zakt hij in de grond zonder zwevende rand. De onderkant zelf (nooit te
zien) is weggelaten. De kleuren zijn neutraal grijs; de game kleurt per steensoort (graniet, zandsteen, kalksteen,
leisteen, basalt), zodat één vorm alle soorten kan zijn.
Bouwen: npm run models -- deposits
"""
import glob
import math
import os
import random
import sys
import tempfile
import zipfile

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib"))
import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
import ve_blender as ve  # noqa: E402
import ve_rocks as vr  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.environ.get("VE_KAYKIT_FOREST") or os.path.normpath(
    os.path.join(HERE, "..", "..", "..", "..", "03. Bronmateriaal", "Natuur", "KayKit Forest"))
DEPTH = 0.36

args = ve.parse_args()
ve.reset_scene()
vr.palette({
    "Foot": (0x857F76, 0.03), "Low": (0xA8A39B, 0.03), "Mid": (0xBFBBB4, 0.03), "High": (0xD2CEC8, 0.03),
    "Warm": (0xC4B9AA, 0.03), "Cut": (0xF6F2EA, 0.02),
})


def unpack(names):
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
    return d


BIG = ["Rock_3_G", "Rock_3_H", "Rock_3_K"]
ANG = ["Rock_1_D", "Rock_1_G"]
MID = ["Rock_3_A", "Rock_3_C"]
DIR = unpack(BIG + ANG + MID)


def load(name, ratio=1.0):
    """KayKit-rots → bmesh met gedeelde hoekpunten (de bron splitst ze per normaal), eventueel lichter gemaakt."""
    old = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(DIR, name + "_Color1.gltf"))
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


def shape(bm, height, ground, tilt=(0.0, 0.0), flat=0.0):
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


def cut(bm, co, no):
    """vlakke snede met een licht, vers vlak; de kant waar `no` heen wijst verdwijnt"""
    r = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=Vector(co),
                               plane_no=Vector(no).normalized(), clear_outer=True)
    ed = [e for e in r["geom_cut"] if isinstance(e, bmesh.types.BMEdge)]
    if ed:
        for f in bmesh.ops.edgeloop_fill(bm, edges=ed).get("faces", []):
            f.material_index = 9


def ground_and_paint(bm, seed):
    bmesh.ops.triangulate(bm, faces=bm.faces)
    for v in bm.verts:                                       # voet: recht de grond in
        if v.co.z < 0.0:
            v.co.z = -DEPTH
    zmin = min(v.co.z for v in bm.verts)
    if zmin > -DEPTH + 1e-4:
        for v in bm.verts:
            if v.co.z < zmin + 0.02:
                v.co.z = -DEPTH
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(v.co.z < -DEPTH + 1e-4 for v in f.verts)], context="FACES")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    top = max(v.co.z for v in bm.verts)
    # naar buiten gericht (de onderkant is open, dus zelf controleren)
    s = sum((f.calc_center_median() - Vector((0, 0, top * 0.3))).dot(f.normal) * f.calc_area() for f in bm.faces)
    if s < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
        bm.normal_update()
    R = random.Random(seed)
    names = []
    for f in bm.faces:
        h, nz = f.calc_center_median().z / top, f.normal.z
        if f.material_index == 9:
            names.append("Cut")
        elif h < 0.06 and nz < 0.6:
            names.append("Foot")
        elif nz > 0.72:
            names.append("High")
        elif h < 0.34 or nz < 0.0:
            names.append("Low")
        else:
            names.append("Warm" if R.random() < 0.18 else "Mid")
    vr._apply_names(bm, names)


def model(name, bm, seed, budget):
    vr.ensure_order_reset()
    ground_and_paint(bm, seed)
    return vr.finish(name, bm, DEPTH, budget)


# grote keien: (hoogte, deel in de grond, richting van het hakwerk)
P_BIG = [(0.60, 0.42, 0.5), (0.68, 0.38, 2.3), (0.50, 0.42, 5.4)]
for n, (src, (h, g, a)) in enumerate(zip(BIG, P_BIG), 1):
    ca, sa = math.cos(a), math.sin(a)
    bm = load(src)
    shape(bm, h, g)
    cut(bm, (ca * 0.33, sa * 0.33, h * 0.62), (ca, sa, 0.75))                          # klein vers breukvlak: hier valt steen te winnen
    model(f"deposit_b{n}", bm, n, 190)
    bm = load(src)
    shape(bm, h, g)
    cut(bm, (ca * 0.22, sa * 0.22, 0), (ca, sa, 0.10))                                 # kant weggehakt
    cut(bm, (0, 0, h * 0.74), (-sa * 0.32 - ca * 0.15, ca * 0.32 - sa * 0.15, 1.0))    # bovenkant eraf
    model(f"deposit_h{n}", bm, n, 190)
P_ANG = [(0.72, 0.22, 1.1, (0.13, -0.08)), (0.66, 0.3, 4.2, (-0.10, 0.15))]
for n, (src, (h, g, a, t)) in enumerate(zip(ANG, P_ANG), 1):
    ca, sa = math.cos(a), math.sin(a)
    bm = load(src)
    shape(bm, h, g, t)
    cut(bm, (ca * 0.3, sa * 0.3, h * 0.66), (ca, sa, 0.8))
    model(f"deposit_a{n}", bm, 20 + n, 150)
    bm = load(src)
    shape(bm, h, g, t)
    cut(bm, (ca * 0.22, sa * 0.22, 0), (ca, sa, 0.08))
    cut(bm, (0, 0, h * 0.72), (-sa * 0.3, ca * 0.3, 1.0))
    model(f"deposit_g{n}", bm, 20 + n, 150)
for n, (src, h, g) in enumerate(zip(MID, (0.54, 0.62), (0.42, 0.4)), 1):
    bm = load(src, 0.62)
    shape(bm, h, g)
    model(f"deposit_m{n}", bm, 40 + n, 60)

# puin: schilfers en brokjes, in echte maat (tegels)
R = random.Random(77)
allb = bmesh.new()
for k in range(6):
    b = load(MID[k % 2], 0.4)
    shape(b, 0.5, 0.35)
    if k % 3 == 1:
        cut(b, (0, 0, 0.24), (0.3, 0.2, 1))
    a, r, s = k * 1.05 + R.uniform(-0.35, 0.35), R.uniform(0.05, 0.24), R.uniform(0.07, 0.13)
    b.transform(Matrix.Translation((math.cos(a) * r, math.sin(a) * r, 0)) @ Matrix.Rotation(R.uniform(0, 6.28), 4, "Z") @ Matrix.Diagonal((s, s * 0.8, s * 0.7, 1)))
    me = bpy.data.meshes.new("t")
    b.to_mesh(me)
    b.free()
    allb.from_mesh(me)
    bpy.data.meshes.remove(me)
DEPTH = 0.12
model("deposit_rubble", allb, 77, 220)
ve.export_glb(args.out, budget=3200, normals=False)
