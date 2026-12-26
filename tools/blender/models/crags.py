"""Village Empire — decoratieve rotsen: losse rotsblokken, kiezels en rotsformaties, uit de rotsen van KayKit.

Bron: 'KayKit : Forest Nature Pack 1.0 FREE' van Kay Lousberg (CC0), zie lib/ve_kaykit_rock.py. Zelfde familie als de
winbare stenen (deposits.py), maar andere exemplaren, donkerder en met gedempt mos op de bovenkant: zo hoort alles bij
elkaar en zie je toch wat de Quarry kan hakken (kaal en lichter) en wat niet.

Uitvoer: public/models/crags.glb met de nodes
    crag_rock_a … crag_rock_h   acht losse rotsblokken (kei, platte bult, staande steen, paar, gebroken blok, bemoste
                                bult, warm gelaagd brok, groepje van drie)
    crag_pebble_1 … _3          kiezels; de game legt er een paar rond elk groot rotsblok (elk apart op de grond)
    crag_tor        rotskop: grote blokken tegen elkaar (bergtop, kam, rotspilaar in zee)
    crag_outcrop    gelaagde rotspartij, half in de helling (steile helling)
    crag_ridge      rotsrichel: ongelijke blokken langs een kam
    crag_scree      puinwaaier: veel kleine stenen
    crag_cliff      kustklifwand (voorkant = game +z, naar zee)

Hoogte en straal van elk model liggen vast in SIZE. De game (js/crags.js) gebruikt die twee maten bij het plaatsen:
zolang ze gelijk blijven, blijft in elke wereld elke rots op zijn plek. Elk los deel loopt door tot de diepte onder het
maaiveld en dat wordt bij het bouwen gecontroleerd (ve_rocks.check_grounded): geen zwevende delen.
Oorsprong = midden op het maaiveld (Blender z = 0).
Bouwen: npm run models -- crags
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib"))
import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Matrix  # noqa: E402
import ve_blender as ve  # noqa: E402
import ve_kaykit_rock as kr  # noqa: E402
import ve_rocks as vr  # noqa: E402
from ve_rocks import Style  # noqa: E402

args = ve.parse_args()
ve.reset_scene()
vr.palette({
    "Rock": (0x7D7971, 0.04), "RockL": (0x8F8B82, 0.04), "RockD": (0x69665F, 0.04),
    "RockW": (0x7E766A, 0.04), "Sand": (0x877B66, 0.04), "SandL": (0x968A74, 0.04), "SandD": (0x736957, 0.04),
    "Dark": (0x625F5A, 0.04), "DarkL": (0x74716A, 0.04), "DarkD": (0x524F4B, 0.04),
    "Moss": (0x6A7848, 0.05), "MossL": (0x7A8854, 0.05), "MossD": (0x5B6840, 0.05), "RockFoot": (0x5F5C52, 0.04),
})
GRAY = Style(base=("Rock", "RockL", "RockD"), warm="RockW", moss=0.05)
GREEN = Style(base=("Rock", "RockL", "RockD"), warm="RockW", moss=0.24)
WARM = Style(base=("Sand", "SandL", "SandD"), warm="RockW", moss=0.2)
DARK = Style(base=("DarkL", "Rock", "Dark"), warm="RockW", moss=0.12, moss_mats=("MossD", "Moss"))
BARE = Style(base=("Rock", "RockL", "RockD"), warm="RockW", moss=0.0)
BARED = Style(base=("DarkL", "Rock", "Dark"), warm="RockW", moss=0.0)

# (hoogte, straal) per model: vaste maten, zie boven
SIZE = {
    "rock_a": (0.2699, 0.2402), "rock_b": (0.1084, 0.3206), "rock_c": (0.4746, 0.2634), "rock_d": (0.2332, 0.3164),
    "rock_e": (0.2384, 0.2354), "rock_f": (0.1181, 0.3403), "rock_g": (0.2995, 0.2250), "rock_h": (0.1812, 0.2558),
    "pebble_1": (0.0425, 0.0517), "pebble_2": (0.0216, 0.0542), "pebble_3": (0.0384, 0.0370),
    "tor": (0.7824, 0.4333), "outcrop": (0.2266, 0.5129), "ridge": (0.4131, 0.4602), "scree": (0.0264, 0.4413),
    "cliff": (0.8880, 0.5432),
}
D_ROCK, D_PEB, D_FORM = 0.12, 0.03, 0.2
# Rock_3 = keien (M … P groot en grillig), Rock_1 = gelaagd en hoekig
kr.unpack(["Rock_3_" + c for c in "BDEFIJLMNOP"] + ["Rock_1_" + c for c in "EFHI"])
R = random.Random(8801)
SEED = [0]


def put(out, src, x, y, w, h, style, depth, yaw=0.0, tilt=(0.0, 0.0), g=0.4, sy=1.0, ratio=1.0):
    """één KayKit-rots: w breed, h hoog, `g` = deel in de grond, op (x, y)"""
    SEED[0] += 1
    b = kr.load(src, ratio)
    kr.shape(b, h, g, tilt)
    b.transform(Matrix.Diagonal((w, w * sy, 1.0, 1.0)))
    kr.ground(b, depth)
    b.transform(Matrix.Translation((x, y, 0)) @ Matrix.Rotation(yaw, 4, "Z"))
    b.normal_update()
    vr._paint(b, (x, y, 0.0), (w / 2, w * sy / 2, h), R, style, SEED[0], set())
    me = bpy.data.meshes.new("t")
    b.to_mesh(me)
    b.free()
    out.from_mesh(me)
    bpy.data.meshes.remove(me)


def model(name, depth, budget, *parts):
    vr.ensure_order_reset()
    bm = bmesh.new()
    for p in parts:
        put(bm, *p[:6], depth, **p[6])
    h, r = SIZE[name]
    kz = h / max(v.co.z for v in bm.verts)
    kr_ = r / max(math.hypot(v.co.x, v.co.y) for v in bm.verts)
    for v in bm.verts:
        v.co.x *= kr_
        v.co.y *= kr_
        if v.co.z > 0:
            v.co.z *= kz
    return vr.finish("crag_" + name, bm, depth, budget)


# ------------------------------------------------------------------ losse rotsblokken
model("rock_a", D_ROCK, 240, ("Rock_3_I", 0, 0, 0.44, 0.27, GRAY, dict(yaw=0.6)))
model("rock_b", D_ROCK, 240, ("Rock_3_J", 0, 0, 0.6, 0.11, GREEN, dict(yaw=1.9, sy=0.75, g=0.5)))
model("rock_c", D_ROCK, 300,
      ("Rock_1_H", 0, 0, 0.32, 0.47, GRAY, dict(yaw=0.9, tilt=(0.26, -0.14), g=0.18)),
      ("Rock_3_D", 0.18, 0.1, 0.17, 0.1, GRAY, dict(yaw=2.0, ratio=0.6)))
model("rock_d", D_ROCK, 300,
      ("Rock_3_L", -0.07, 0, 0.4, 0.23, GRAY, dict(yaw=2.6)),
      ("Rock_3_E", 0.19, 0.09, 0.24, 0.13, GREEN, dict(yaw=0.4)))
model("rock_e", D_ROCK, 240, ("Rock_1_E", 0, 0, 0.42, 0.24, GRAY, dict(yaw=3.7, tilt=(0.24, 0.12), g=0.3)))
model("rock_f", D_ROCK, 300,
      ("Rock_3_L", 0.03, 0, 0.52, 0.12, GREEN, dict(yaw=4.4, sy=0.85, g=0.5)),
      ("Rock_3_B", -0.25, 0.13, 0.17, 0.07, GRAY, dict(yaw=1.0, ratio=0.6)))
model("rock_g", D_ROCK, 240, ("Rock_1_F", 0, 0, 0.42, 0.3, WARM, dict(yaw=5.2, tilt=(-0.12, 0.16), g=0.22)))
model("rock_h", D_ROCK, 320,
      ("Rock_3_F", -0.1, -0.05, 0.3, 0.18, DARK, dict(yaw=0.3)),
      ("Rock_3_D", 0.13, -0.08, 0.23, 0.14, DARK, dict(yaw=2.2)),
      ("Rock_3_B", 0.02, 0.16, 0.2, 0.1, GRAY, dict(yaw=4.0)))
model("pebble_1", D_PEB, 84, ("Rock_3_D", 0, 0, 0.1, 0.042, BARE, dict(ratio=0.6)))
model("pebble_2", D_PEB, 84, ("Rock_3_B", 0, 0, 0.1, 0.022, WARM, dict(sy=0.75, ratio=0.6)))
model("pebble_3", D_PEB, 76, ("Rock_3_F", 0, 0, 0.08, 0.038, BARED, dict(ratio=0.6)))

# ------------------------------------------------------------------ formaties
model("tor", D_FORM, 1118,
      ("Rock_3_O", 0.02, 0.07, 0.58, 0.78, GRAY, dict(yaw=2.2, g=0.3, ratio=0.7)),
      ("Rock_3_N", -0.16, -0.08, 0.48, 0.5, DARK, dict(yaw=0.5, ratio=0.6)),
      ("Rock_1_F", 0.22, -0.1, 0.38, 0.4, GRAY, dict(yaw=4.1, tilt=(-0.32, 0.2), g=0.25)),
      ("Rock_3_E", 0.02, -0.3, 0.26, 0.17, GREEN, dict(yaw=1.4)),
      ("Rock_3_D", -0.3, 0.22, 0.24, 0.16, GRAY, dict(yaw=5.0, ratio=0.7)))
model("outcrop", D_FORM, 720,
      ("Rock_3_P", 0.0, 0.03, 0.6, 0.227, GREEN, dict(yaw=0.3, g=0.45, sy=0.8, ratio=0.7)),
      ("Rock_3_L", -0.31, -0.04, 0.38, 0.17, GRAY, dict(yaw=1.1)),
      ("Rock_1_F", 0.31, 0.08, 0.36, 0.18, GRAY, dict(yaw=2.0, tilt=(0.1, 0.12), g=0.25)),
      ("Rock_3_E", 0.12, -0.27, 0.26, 0.11, GREEN, dict(yaw=0.7)),
      ("Rock_3_B", -0.15, -0.33, 0.15, 0.07, GRAY, dict(yaw=3.0, ratio=0.6)))
model("ridge", D_FORM, 680,
      ("Rock_3_L", -0.13, -0.03, 0.42, 0.41, GRAY, dict(yaw=1.2)),
      ("Rock_1_F", 0.16, 0.04, 0.32, 0.3, GRAY, dict(yaw=0.2, tilt=(0.1, -0.12), g=0.2)),
      ("Rock_3_F", -0.36, 0.05, 0.27, 0.22, GREEN, dict(yaw=2.9)),
      ("Rock_3_E", 0.37, -0.03, 0.22, 0.17, GRAY, dict(yaw=4.6)),
      ("Rock_3_D", 0.05, -0.17, 0.18, 0.1, GRAY, dict(yaw=0.9, ratio=0.7)))
scree = []
for k in range(17):
    t = R.random()
    s = R.uniform(0.07, 0.17)
    scree.append(("Rock_3_" + "BDF"[k % 3], R.uniform(-0.2 - t * 0.2, 0.2 + t * 0.2), 0.36 - t * 0.72, s, s * R.uniform(0.32, 0.5),
                  R.choice((BARE, BARE, WARM, BARED)), dict(yaw=R.uniform(0, 6.28), ratio=0.5)))
model("scree", D_FORM, 1184, *scree)
CY = 0.98  # diepte van de wand: bepaalt op hoeveel steile randen hij past (crags.js laat te diep ingezakte weg)
cliff = []
for src, x, y, w, h, st, yaw, tilt in (
        ("Rock_3_P", -0.36, 0.04, 0.44, 0.62, DARK, 0.4, (0.0, 0.0)), ("Rock_3_O", -0.1, 0.03, 0.46, 0.89, GRAY, 3.4, (0.0, 0.0)),
        ("Rock_1_H", 0.12, -0.04, 0.34, 0.52, DARK, 3.6, (0.24, -0.16)), ("Rock_3_M", 0.31, 0.04, 0.46, 0.74, DARK, 5.1, (0.0, 0.0))):
    cliff.append((src, x, y, w, h, st, dict(yaw=yaw, tilt=tilt, g=0.18 if src == "Rock_1_H" else 0.32, ratio=1.0 if src == "Rock_1_H" else 0.6, sy=CY)))
for x, y, w, h, s in ((-0.28, -0.258, 0.22, 0.16, "E"), (0.07, -0.278, 0.19, 0.12, "D"), (0.33, -0.228, 0.23, 0.2, "F")):
    cliff.append(("Rock_3_" + s, x, y, w, h, DARK, dict(yaw=x * 9)))
model("cliff", D_FORM, 1286, *cliff)
ve.export_glb(args.out, budget=8000, normals=False)
