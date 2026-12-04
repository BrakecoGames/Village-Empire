"""Village Empire — dorpelingen: gedeeld rig, losse lichaamsdelen/varianten en alle animaties in één GLB.

Opbouw (game-assen: Y omhoog, gezicht naar +Z, voeten op y = 0; de game schaalt ×1.28):
  rig_*            botten van de gedeelde armature (tools/blender/lib/ve_rig.py): root, hips, torso, head,
                   armR/L, legR/L, tool, toolL, carry. Elk deel is star aan één bot gebonden (skin, gewicht 1).
  <node>__<deel>   meshdelen die aan die node vastzitten, bijv. head__face_a, head__hat_straw, legR__boot
                   'Tint'-materiaal = wit; de game kleurt het per bewoner (huid, kleding, haar, beroep)
  animaties        NLA-tracks op de armature → één glTF-animatie per clip (idle, walk, chop, ...).
                   Gevechtsclips staan in combat.glb (zelfde skelet, tools/blender/models/combat.py).

Waarom zo (en geen skinned mesh): elke deel-variant wordt in de game één InstancedMesh voor ALLE
bewoners samen, dus een vast, klein aantal draw calls — ook met 100+ bewoners. De animaties
worden per bewoner op de CPU gesampled (11 nodes) en in de instance-matrices verwerkt.

Bouwen: npm run models -- settler
"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib"))
import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
import ve_blender as ve  # noqa: E402
import ve_rig  # noqa: E402
from ve_rig import clip, k  # noqa: E402
from ve_parts import *  # noqa: E402,F401,F403
from ve_parts import rnd, LEVEL, MATS, M3, M4  # noqa: E402

args = ve.parse_args()
ve.reset_scene()
setup(seed=8101, extra_palette={
    "Tint": (0xFFFFFF, 0.0),
    "Eye": (0x24160E, 0.0), "Brow": (0x4A3020, 0.0), "Nose": (0xE48F6C, 0.0), "Cheek": (0xF2958A, 0.0),
    "Mouth": (0x8A3226, 0.0), "Teeth": (0xFBF6EA, 0.0), "Sparkle": (0xFFFFFF, 0.0), "Freckle": (0xB8734A, 0.0),
    "Steel": (0x9AA1A8, 0.02), "Collar": (0xF4F0E8, 0.0), "Buckle": (0xFFE9A0, 0.0), "BeltC": (0x5A4028, 0.0),
    "Apron": (0xF2EADB, 0.0), "ApronB": (0x8A5A34, 0.0), "Feather": (0xD94A3A, 0.0), "FeatherG": (0x6AAA3E, 0.0),
    "Carrot": (0xE8742A, 0.0), "Duck": (0xF6D32D, 0.0), "Beak": (0xF08A24, 0.0), "Teddy": (0xA8743E, 0.0),
    "LogoR": (0xD8402F, 0.0), "Gold2": (0xE8B73A, 0.0), "Glass2": (0xBFE3F2, 0.0), "Bee": (0xF2C230, 0.0),
    "BeeB": (0x2A2420, 0.0), "Snail": (0xB98A5E, 0.0), "SnailB": (0x8FAF6A, 0.0), "Frog": (0x6FB43F, 0.0),
    "Cheese": (0xF7C948, 0.0), "Leek": (0xD8E8B0, 0.0), "LeekG": (0x5E9A3A, 0.0), "Patch": (0xC85A8A, 0.0),
    "Bandaid": (0xF0C9A0, 0.0), "Ribbon": (0xD94A8A, 0.0), "Nest": (0x8A6A3A, 0.0), "EggB": (0xBFE0F0, 0.0),
    "Pencil": (0xF2C14E, 0.0), "Spoon": (0xC9CED4, 0.0), "Quill": (0xF7F3EA, 0.0), "Horse": (0x7A7F86, 0.0),
    "Lantern": (0xFFD27A, 0.0),
    # visser: grijstinten op het gekleurde Tint-materiaal (naden, plooien), huidtinten, iris, vliegje, hengel
    "TintD": (0xC9C9C9, 0.02), "TintDD": (0xA8A8A8, 0.02), "SkinD": (0xE9D2CA, 0.0), "SkinR": (0xF6C9BE, 0.0),
    "Iris": (0x5E8CAE, 0.0), "Fly": (0xC8402F, 0.0), "FlyY": (0xF2C230, 0.0), "Pouch": (0x8A5A34, 0.04),
    "LeatherL": (0x9A6A3E, 0.04), "RodW": (0xC9A465, 0.04), "RodN": (0x7E5E34, 0.03), "Rope": (0xD8C392, 0.04),
    "RopeD": (0xB49C6A, 0.03),
    # soldaten (vaste kleuren; het lijf krijgt in de game de kleur van het soldatentype)
    "SteelH": (0xB4BCC4, 0.02), "SteelD": (0x7E868E, 0.02), "Mail": (0x8C949C, 0.04), "Leather": (0x7A4E2C, 0.04),
    "LeatherD": (0x553420, 0.03), "Fur": (0x8A6A4A, 0.06), "FurL": (0xB8A07A, 0.05), "HoodG": (0x3E6B2E, 0.03),
    "HoodD": (0x3A3446, 0.03), "Plume": (0xC8402F, 0.03), "Banner": (0x2F5FA8, 0.02), "BannerG": (0xE8B73A, 0.02),
    "Fletch": (0xF2F0E6, 0.0), "ShieldW": (0xA0703F, 0.05), "Bolt": (0x8A6A40, 0.03),
})

# ------------------------------------------------------------------ rig: gedeelde armature (ve_rig.py)
NODES = ve_rig.NODES


def make_rig():
    global ARM
    ARM = ve_rig.make_armature()


ARM = None


# ------------------------------------------------------------------ hulpjes
def part(node, name, fn):
    """Bouwt één meshdeel (via de ve_parts-primitieven) en voegt het samen tot '<node>__<name>'."""
    LEVEL.clear()
    fn()
    objs = list(LEVEL)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.data.transform(obj.matrix_world)
    obj.matrix_world = Matrix.Identity(4)
    obj.name = obj.data.name = f"{node}__{name}"
    LEVEL.clear()
    return obj


def dome(center, r, cut_y, back=0.0, mat="Tint", sx=1.0, sy=1.0, sz=1.0, seg=14, rings=9):
    """Bol die onder een (licht kantelend) vlak is afgesneden: kapsels, mutsen, helmen.
    cut_y = hoogte van de snede t.o.v. het middelpunt; back > 0 laat de snede achter lager lopen."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r)
    for v in bm.verts:
        g = Vector((v.co.x * sx, v.co.z * sy, -v.co.y * sz))          # bol in game-assen
        v.co = M3 @ g
    # snedevlak in game-assen: normaal (0, 1, -back) genormaliseerd → achter lager
    n_g = Vector((0, 1, -back)).normalized()
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=0.0001,
                           plane_co=M3 @ Vector((0, cut_y, 0)), plane_no=M3 @ n_g, clear_inner=True)
    obj = new_obj("dome", bm, mat, smooth=True)
    obj.location = M3 @ Vector(center)
    return obj


HC = 0.265          # hoogte middelpunt hoofd
HR = 0.066          # straal hoofd (groot, cartoonesk)


def fz(x, y, off=0.0):
    """Diepte (z) van het hoofdoppervlak op (x, y) plus `off`: gezichtsdelen liggen op de bol, niet erin."""
    d = HR * HR - x * x - ((y - HC) / 0.97) ** 2
    return math.sqrt(max(d, 0.0)) * 0.98 + off


def eye(x, y, size=1.0, lid=False, look=0.0):
    """Cartoonoog: oogwit, pupil en glinstering; lid = halfgesloten (slaperig)."""
    z = fz(x, y)
    blob(0.0155 * size, "Sparkle", (x, y, z - 0.002), scale=(0.82, 1.12, 0.45), sub=2)
    blob(0.0092 * size, "Eye", (x + look, y - 0.002, z + 0.0045), scale=(0.9, 1.05, 0.45), sub=1)
    blob(0.0034 * size, "Sparkle", (x + look + 0.003, y + 0.003, z + 0.0085), sub=0)
    if lid:
        blob(0.0165 * size, "Tint", (x, y + 0.006, z - 0.001), scale=(0.9, 0.62, 0.5), sub=1)


def brow(x, y, rot, w=0.022, t=0.0065):
    box(w, t, 0.006, "Brow", pos=(x, y, fz(x, y, 0.002)), rot=(-0.2, 0, rot), base=False, bevel=0.002)


def smile(y, w=0.012, curve=0.004):
    """Glimlach: midden plus twee opkrullende mondhoeken, op het oppervlak."""
    box(w * 1.4, 0.0055, 0.006, "Mouth", pos=(0, y, fz(0, y, 0.001)), base=False)
    for sx in (-1, 1):
        x = sx * w * 0.95
        box(0.009, 0.0055, 0.006, "Mouth", pos=(x, y + curve * 0.6, fz(x, y + curve * 0.6, 0.0)),
            rot=(0, sx * 0.25, sx * 0.55), base=False)


def head_base():
    blob(HR, "Tint", (0, HC, 0), scale=(1.0, 0.97, 0.98), sub=2)
    for sx in (-1, 1):
        blob(0.016, "Tint", (sx * HR * 0.98, HC - 0.004, -0.004), scale=(0.6, 1.0, 0.85), sub=1)   # oren


def face_a():          # vrolijk: grote ronde neus, blosjes, brede glimlach
    head_base()
    blob(0.017, "Nose", (0, HC - 0.008, fz(0, HC - 0.008, -0.002)), sub=1)
    for sx in (-1, 1):
        eye(sx * 0.024, HC + 0.011)
        brow(sx * 0.025, HC + 0.034, sx * 0.18)
        blob(0.011, "Cheek", (sx * 0.037, HC - 0.012, fz(sx * 0.037, HC - 0.012, -0.004)), scale=(1, 0.7, 0.45), sub=1)
    smile(HC - 0.03)


def face_b():          # slaperig: halfgesloten oogleden, dikke wenkbrauwen, puntneus, scheef lachje
    head_base()
    blob(0.014, "Nose", (0, HC - 0.006, fz(0, HC - 0.006, 0.0)), scale=(0.9, 1.15, 1.35), sub=1)
    for sx in (-1, 1):
        eye(sx * 0.024, HC + 0.009, size=0.95, lid=True)
        brow(sx * 0.025, HC + 0.031, -sx * 0.12, w=0.026, t=0.01)
    box(0.02, 0.0055, 0.006, "Mouth", pos=(0.005, HC - 0.03, fz(0.005, HC - 0.03, 0.001)), rot=(0, 0, 0.14), base=False)


def face_c():          # brede grijns met tandjes, ondeugende blik, sproetjes
    head_base()
    blob(0.015, "Nose", (0, HC - 0.006, fz(0, HC - 0.006, -0.002)), sub=1)
    for sx in (-1, 1):
        eye(sx * 0.022, HC + 0.013, size=0.9, look=0.003)
        brow(sx * 0.023, HC + 0.033, sx * 0.32, w=0.019)
        for k in range(3):
            x, y = sx * (0.03 + k * 0.006), HC - 0.008 - (k % 2) * 0.004
            blob(0.0024, "Freckle", (x, y, fz(x, y, 0.0)), sub=0)
    y = HC - 0.026
    half_tube((0, y, fz(0, y, -0.006)), (1, 0, 0), (0, -1, 0.35), 0.018, 0.01, "Mouth", seg=6, cap=True)
    box(0.022, 0.006, 0.004, "Teeth", pos=(0, y - 0.002, fz(0, y - 0.002, 0.0015)), base=False)


# ------------------------------------------------------------------ onderdelen bouwen
make_rig()
P = []

# lichaam (2 bouwtypes), riem, schort
def torso_slim():
    cyl(0.047, 0.06, 0.105, 12, "Tint", pos=(0, 0.085, 0))
    for sx in (-1, 1):
        blob(0.021, "Tint", (sx * 0.055, 0.18, 0), sub=1)
    cyl(0.03, 0.04, 0.013, 12, "Collar", pos=(0, 0.186, 0))


def torso_round():
    cyl(0.05, 0.066, 0.105, 12, "Tint", pos=(0, 0.085, 0))
    blob(0.058, "Tint", (0, 0.125, 0.014), scale=(1.0, 0.9, 0.95), sub=2)
    for sx in (-1, 1):
        blob(0.022, "Tint", (sx * 0.058, 0.18, 0), sub=1)
    cyl(0.031, 0.042, 0.013, 12, "Collar", pos=(0, 0.186, 0))


P.append(part("torso", "body_slim", torso_slim))
P.append(part("torso", "body_round", torso_round))
P.append(part("torso", "belt_slim", lambda: (cyl(0.062, 0.062, 0.014, 12, "BeltC", pos=(0, 0.1, 0), smooth=False),
                                              box(0.018, 0.016, 0.006, "Buckle", pos=(0, 0.099, 0.062)))))
P.append(part("torso", "belt_round", lambda: (cyl(0.072, 0.072, 0.014, 12, "BeltC", pos=(0, 0.1, 0.004), smooth=False),
                                               box(0.018, 0.016, 0.006, "Buckle", pos=(0, 0.099, 0.077)))))
P.append(part("torso", "apron", lambda: (box(0.085, 0.1, 0.006, "Apron", pos=(0, 0.06, 0.07), rot=(-0.12, 0, 0), bevel=0.002),
                                          box(0.03, 0.02, 0.004, "ApronB", pos=(0, 0.09, 0.075), rot=(-0.12, 0, 0)))))

# benen, laarzen, armen, handen (gemodelleerd aan de rechterkant; de game gebruikt ze voor beide kanten)
P.append(part("legR", "leg", lambda: cyl(0.018, 0.02, 0.06, 8, "Tint", pos=(0.027, 0.028, 0))))
P.append(part("legR", "boot", lambda: blob(0.023, "Tint", (0.027, 0.018, 0.009), scale=(0.95, 0.65, 1.35), sub=1)))
P.append(part("armR", "sleeve", lambda: (cyl(0.018, 0.016, 0.075, 8, "Tint", pos=(0.062, 0.108, 0)),
                                          blob(0.018, "Tint", (0.062, 0.178, 0), sub=1))))
P.append(part("armR", "hand", lambda: blob(0.019, "Tint", (0.062, 0.094, 0.002), scale=(0.95, 1.05, 0.9), sub=1)))

# hoofden
P.append(part("head", "face_a", face_a))
P.append(part("head", "face_b", face_b))
P.append(part("head", "face_c", face_c))

# kapsels (Tint = haarkleur)
def hair_cap():
    dome((0, HC + 0.004, -0.004), HR + 0.006, -0.01, back=0.9, sx=1.03, sz=1.04)


def hair_short():
    hair_cap()
    for sx in (-1, 1):
        box(0.012, 0.03, 0.03, "Tint", pos=(sx * 0.064, HC - 0.012, -0.012), bevel=0.004, smooth=True)


def hair_long():
    hair_cap()
    blob(0.062, "Tint", (0, HC - 0.03, -0.03), scale=(1.05, 1.2, 0.7), sub=2)
    for sx in (-1, 1):
        blob(0.02, "Tint", (sx * 0.06, HC - 0.035, 0.0), scale=(0.7, 1.9, 0.9), sub=1)


def hair_curly():
    hair_cap()
    for i in range(9):
        a = i / 9 * 2 * math.pi
        blob(0.017, "Tint", (math.cos(a) * 0.06, HC + 0.012 + (i % 2) * 0.012, math.sin(a) * 0.058 - 0.006), sub=1)


def hair_ponytail():
    hair_cap()
    blob(0.02, "Tint", (0, HC + 0.01, -0.07), sub=1)
    blob(0.022, "Tint", (0, HC - 0.03, -0.08), scale=(0.8, 1.8, 0.8), sub=1)


P.append(part("head", "hair_short", hair_short))
P.append(part("head", "hair_long", hair_long))
P.append(part("head", "hair_curly", hair_curly))
P.append(part("head", "hair_ponytail", hair_ponytail))

# baarden en snorren (Tint = haarkleur)
def mustache(scale=1.0):
    for sx in (-1, 1):
        blob(0.014 * scale, "Tint", (sx * 0.014 * scale, HC - 0.018, fz(sx * 0.014 * scale, HC - 0.018, 0.003)), scale=(1.6, 0.6, 0.7), sub=1)
        blob(0.006 * scale, "Tint", (sx * 0.036 * scale, HC - 0.01 * scale, fz(min(sx * 0.036 * scale, 0.05), HC - 0.01, -0.002)), sub=1)


P.append(part("head", "beard_mustache", mustache))
P.append(part("head", "beard_full", lambda: (blob(0.05, "Tint", (0, HC - 0.04, 0.026), scale=(1.15, 0.95, 0.75), sub=2), mustache())))
P.append(part("head", "beard_goatee", lambda: blob(0.016, "Tint", (0, HC - 0.046, fz(0, HC - 0.046, -0.004)), scale=(1, 1.4, 0.8), sub=1)))
# easter egg: veel te grote snor
P.append(part("head", "egg_bigmustache", lambda: mustache(2.1)))
# easter egg: gevlochten baard met strikje
P.append(part("head", "egg_braid", lambda: (blob(0.046, "Tint", (0, HC - 0.04, 0.03), scale=(1.1, 0.9, 0.7), sub=2), mustache(),
                                             *[blob(0.013, "Tint", (0, HC - 0.085 - k * 0.018, 0.045), sub=1) for k in range(3)],
                                             blob(0.008, "Ribbon", (-0.009, HC - 0.13, 0.048), scale=(1.4, 1, 0.6), sub=0),
                                             blob(0.008, "Ribbon", (0.009, HC - 0.13, 0.048), scale=(1.4, 1, 0.6), sub=0))))

# hoeden per beroep (Tint = tweede beroepskleur)
HT = HC + 0.045     # hoogte hoedrand


def hat_straw():
    cyl(0.088, 0.088, 0.007, 16, "Tint", pos=(0, HT, 0))
    cyl(0.046, 0.054, 0.045, 14, "Tint", pos=(0, HT, 0))
    cyl(0.055, 0.055, 0.01, 14, "BeltC", pos=(0, HT + 0.006, 0), cap=False)


def hat_wide():
    cyl(0.11, 0.11, 0.007, 18, "Tint", pos=(0, HT - 0.004, 0))
    dome((0, HT, 0), 0.056, 0.0, sy=0.8)
    cyl(0.057, 0.057, 0.012, 14, "Feather", pos=(0, HT + 0.002, 0), cap=False)


def hat_beanie():
    dome((0, HC + 0.012, -0.002), HR + 0.008, 0.026, back=0.3, sy=1.05)          # rand boven de wenkbrauwen
    cyl(HR + 0.002, HR + 0.006, 0.016, 14, "Tint", pos=(0, HC + 0.036, -0.002), cap=False)
    blob(0.017, "Collar", (0, HC + HR + 0.02, -0.002), sub=1)


def hat_hood():          # bouwer: zachte kap met opgerolde rand
    dome((0, HC + 0.01, -0.004), HR + 0.009, 0.026, back=0.5)                     # rand boven de wenkbrauwen
    cyl(HR + 0.003, HR + 0.006, 0.012, 14, "BeltC", pos=(0, HC + 0.034, -0.004), cap=False)


def hat_feather():       # boswachter: alpenhoed met smalle rand, band en veer
    cyl(0.032, 0.05, 0.052, 12, "Tint", pos=(0, HT - 0.004, 0))
    blob(0.034, "Tint", (0, HT + 0.046, 0), scale=(1.0, 0.35, 0.9), sub=1)
    cyl(0.078, 0.078, 0.006, 16, "Tint", pos=(0, HT - 0.006, 0), rot=(-0.12, 0, 0))
    cyl(0.051, 0.051, 0.011, 12, "BeltC", pos=(0, HT, 0), cap=False)
    beam((0.036, HT + 0.004, -0.015), (0.075, HT + 0.085, -0.045), 0.007, "Feather")


def hat_helmet():        # mijnwerker/steenhouwer: helm met lampje
    dome((0, HC + 0.004, 0), HR + 0.01, 0.006, sy=1.0)
    cyl(HR + 0.02, HR + 0.02, 0.006, 16, "Tint", pos=(0, HC + 0.006, 0))
    box(0.018, 0.018, 0.012, "Lantern", pos=(0, HC + 0.035, HR + 0.006), bevel=0.003)


def hat_floppy():        # molenaar: zachte meelmuts
    blob(0.062, "Tint", (0.008, HT + 0.012, -0.004), scale=(1.1, 0.55, 1.05), sub=2)
    cyl(HR + 0.004, HR + 0.006, 0.012, 14, "Tint", pos=(0, HT - 0.012, 0), cap=False)


def hat_toque(tall=1.0):  # bakker: koksmuts
    cyl(0.044, 0.042, 0.05 * tall, 14, "Tint", pos=(0, HT - 0.012, 0))
    for i in range(6):
        a = i / 6 * 2 * math.pi
        blob(0.027, "Tint", (math.cos(a) * 0.026, HT + 0.04 * tall + 0.01, math.sin(a) * 0.026), sub=1)
    blob(0.03, "Tint", (0, HT + 0.05 * tall + 0.012, 0), sub=1)


def hat_souwester():     # visser
    dome((0, HC + 0.004, 0), HR + 0.009, 0.004, back=0.3)
    half_tube((0, HC + 0.008, -0.01), (1, 0, 0), (0, -0.5, -1), 0.085, 0.16, "Tint", seg=8, cap=False)


def hat_beret():         # wijnboer
    blob(0.068, "Tint", (0.012, HT + 0.002, 0), scale=(1.05, 0.32, 1.0), sub=2)
    cyl(0.003, 0.004, 0.012, 5, "BeltC", pos=(0.012, HT + 0.022, 0))


def hat_bycocket():      # koopman: bolle kruin, rand achter opgeslagen en voor puntig, met veer
    cyl(0.034, 0.05, 0.048, 12, "Tint", pos=(0, HT - 0.004, 0))
    blob(0.035, "Tint", (0, HT + 0.044, 0), scale=(1.0, 0.4, 0.95), sub=1)
    cyl(0.08, 0.08, 0.006, 16, "Tint", pos=(0, HT - 0.002, 0.006), rot=(-0.35, 0, 0))      # achter omhoog
    cyl(0.051, 0.051, 0.01, 12, "Gold2", pos=(0, HT + 0.002, 0), cap=False)
    beam((-0.03, HT + 0.012, -0.02), (-0.07, HT + 0.1, -0.06), 0.007, "Feather")


def hat_bandana():       # waard
    dome((0, HC + 0.004, -0.004), HR + 0.008, 0.012, back=0.4)
    blob(0.014, "Tint", (0, HC + 0.01, -HR - 0.004), sub=1)
    for sx in (-1, 1):
        blob(0.011, "Tint", (sx * 0.012, HC - 0.004, -HR - 0.01), scale=(0.8, 1.6, 0.6), sub=1)


def hat_flatcap():       # zager
    dome((0, HC + 0.01, -0.004), HR + 0.008, 0.026, back=0.2, sy=0.8)
    blob(0.034, "Tint", (0, HC + 0.035, HR - 0.006), scale=(1.25, 0.2, 0.9), sub=1)       # platte klep naar voren


def hat_kettle():        # wachter: ijzeren hoed
    dome((0, HC + 0.006, 0), HR + 0.01, 0.006)
    cyl(0.1, 0.1, 0.008, 18, "Tint", pos=(0, HC + 0.012, 0))


def hat_nightcap():      # easter egg: slaapmuts met kwast
    dome((0, HC + 0.006, -0.002), HR + 0.008, 0.016)
    cyl(0.0, 0.05, 0.12, 10, "Tint", pos=(0, HC + 0.05, -0.002), rot=(-0.9, 0, 0.2), cap=False)
    blob(0.016, "Collar", (0.02, HC + 0.12, -0.08), sub=1)


for name, fn in (("hat_straw", hat_straw), ("hat_wide", hat_wide), ("hat_beanie", hat_beanie), ("hat_hood", hat_hood),
                 ("hat_feather", hat_feather), ("hat_helmet", hat_helmet), ("hat_floppy", hat_floppy),
                 ("hat_toque", hat_toque), ("egg_tall_toque", lambda: hat_toque(2.6)), ("hat_souwester", hat_souwester),
                 ("hat_beret", hat_beret), ("hat_bycocket", hat_bycocket), ("hat_bandana", hat_bandana),
                 ("hat_flatcap", hat_flatcap), ("hat_kettle", hat_kettle), ("egg_nightcap", hat_nightcap)):
    P.append(part("head", name, fn))

# ------------------------------------------------------------------ easter eggs (vaste kleuren)
TOP = HC + 0.1      # ongeveer bovenop een hoed
EGGS = {
    ("head", "egg_carrot"): lambda: (cyl(0.0, 0.009, 0.06, 6, "Carrot", pos=(0.07, HC + 0.02, -0.01), rot=(0.3, 0, -0.9)),
                                     blob(0.008, "LeekG", (0.05, HC + 0.03, -0.012), scale=(1, 1.6, 1), sub=0)),
    ("head", "egg_pencil"): lambda: (cyl(0.004, 0.004, 0.07, 6, "Pencil", pos=(0.066, HC + 0.006, -0.03), rot=(math.pi / 2, 0.3, 0)),
                                     cyl(0.0, 0.004, 0.008, 6, "Brow", pos=(0.066, HC + 0.006, 0.04), rot=(math.pi / 2, 0.3, 0))),
    ("head", "egg_duck"): lambda: (blob(0.018, "Duck", (0, TOP, -0.004), scale=(1, 0.85, 1.25), sub=1),
                                   blob(0.012, "Duck", (0, TOP + 0.017, 0.014), sub=1),
                                   blob(0.006, "Beak", (0, TOP + 0.015, 0.027), scale=(1.2, 0.5, 1), sub=0)),
    ("head", "egg_monocle"): lambda: (cyl(0.013, 0.013, 0.003, 12, "Gold2", pos=(0.024, HC + 0.01, HR + 0.002), rot=(math.pi / 2, 0, 0), smooth=False),
                                      cyl(0.011, 0.011, 0.004, 12, "Glass2", pos=(0.024, HC + 0.01, HR + 0.002), rot=(math.pi / 2, 0, 0), smooth=False),
                                      beam((0.034, HC + 0.0, HR - 0.002), (0.05, HC - 0.06, 0.04), 0.0025, "Gold2")),
    ("head", "egg_eyepatch"): lambda: (cyl(0.012, 0.012, 0.004, 10, "BeeB", pos=(-0.024, HC + 0.01, HR - 0.004), rot=(math.pi / 2, 0, 0)),
                                       cyl(HR + 0.002, HR + 0.002, 0.004, 16, "BeeB", pos=(0, HC + 0.02, 0), rot=(0.35, 0, 0.3), cap=False)),
    ("head", "egg_bandaid"): lambda: (box(0.028, 0.008, 0.006, "Bandaid", pos=(0, HC - 0.003, HR + 0.01), rot=(0, 0, 0.5), base=False),
                                      box(0.006, 0.026, 0.006, "Bandaid", pos=(0, HC - 0.003, HR + 0.011), rot=(0, 0, 0.5), base=False)),
    ("head", "egg_flower"): lambda: (*[blob(0.008, "FlPink", (0.05 + math.cos(a) * 0.008, HT + 0.012 + math.sin(a) * 0.008, 0.03), sub=0)
                                       for a in (0, 1.26, 2.5, 3.8, 5.0)], blob(0.006, "Buckle", (0.05, HT + 0.012, 0.034), sub=0)),
    ("head", "egg_spoon"): lambda: (beam((0.04, HT, 0.03), (0.055, HT + 0.06, 0.02), 0.004, "Spoon"),
                                    blob(0.009, "Spoon", (0.057, HT + 0.068, 0.019), scale=(1, 1.4, 0.4), sub=1)),
    ("head", "egg_quill"): lambda: beam((-0.066, HC - 0.01, -0.02), (-0.09, HC + 0.07, -0.05), 0.006, "Quill"),
    ("head", "egg_bee"): lambda: (blob(0.009, "Bee", (0.11, HC + 0.06, 0), scale=(1.4, 1, 1), sub=1),
                                  box(0.003, 0.012, 0.012, "BeeB", pos=(0.11, HC + 0.055, 0)),
                                  blob(0.007, "Sparkle", (0.11, HC + 0.07, 0.006), scale=(0.6, 1, 1.6), sub=0)),
    ("head", "egg_snail"): lambda: (blob(0.013, "Snail", (0.0, TOP - 0.006, 0.0), scale=(0.7, 1, 1), sub=1),
                                    blob(0.008, "SnailB", (0.0, TOP - 0.014, 0.018), scale=(0.8, 0.6, 1.8), sub=1)),
    ("head", "egg_nest"): lambda: (cyl(0.03, 0.022, 0.016, 10, "Nest", pos=(0, TOP - 0.012, 0)),
                                   blob(0.009, "EggB", (0.005, TOP + 0.006, 0), scale=(1, 1.25, 1), sub=1),
                                   blob(0.009, "EggB", (-0.008, TOP + 0.004, 0.006), scale=(1, 1.25, 1), sub=1)),
    ("torso", "egg_frog"): lambda: (blob(0.015, "Frog", (0.058, 0.205, 0.0), scale=(1.1, 0.8, 1.2), sub=1),
                                    blob(0.004, "Sparkle", (0.051, 0.215, 0.012), sub=0), blob(0.004, "Sparkle", (0.065, 0.215, 0.012), sub=0)),
    ("torso", "egg_teddy"): lambda: (blob(0.013, "Teddy", (0.05, 0.075, 0.046), sub=1), blob(0.01, "Teddy", (0.05, 0.095, 0.048), sub=1),
                                     blob(0.004, "Teddy", (0.044, 0.104, 0.048), sub=0), blob(0.004, "Teddy", (0.056, 0.104, 0.048), sub=0)),
    ("torso", "egg_logo"): lambda: (cyl(0.013, 0.013, 0.004, 10, "LogoR", pos=(-0.026, 0.155, 0.046), rot=(math.pi / 2 - 0.25, 0, 0), smooth=False),
                                    box(0.004, 0.016, 0.003, "Sparkle", pos=(-0.03, 0.155, 0.049), rot=(-0.25, 0, 0), base=False),
                                    blob(0.0055, "Sparkle", (-0.025, 0.16, 0.049), scale=(1, 0.8, 0.4), sub=0),
                                    blob(0.0055, "Sparkle", (-0.025, 0.15, 0.049), scale=(1, 0.8, 0.4), sub=0)),
    ("torso", "egg_lantern"): lambda: (box(0.014, 0.022, 0.014, "Lantern", pos=(-0.064, 0.07, 0.02), bevel=0.002),
                                       cyl(0.009, 0.009, 0.004, 6, "Iron", pos=(-0.064, 0.092, 0.02))),
    ("torso", "egg_horseshoe"): lambda: half_tube((0.064, 0.085, 0.02), (0, 0, 1), (0, -1, 0), 0.014, 0.006, "Horse", seg=8),
    ("torso", "egg_apple"): lambda: (blob(0.014, "Apple", (-0.062, 0.088, 0.03), sub=1), blob(0.004, "LeekG", (-0.062, 0.104, 0.03), sub=0)),
    ("torso", "egg_cheese"): lambda: cyl(0.0, 0.02, 0.016, 3, "Cheese", pos=(0.062, 0.08, 0.026), rot=(0, 0.4, 0), smooth=False),
    ("torso", "egg_leek"): lambda: (box(0.06, 0.06, 0.03, "Sack", pos=(0, 0.11, -0.068), bevel=0.01, smooth=True),
                                    cyl(0.008, 0.008, 0.08, 8, "Leek", pos=(0.015, 0.15, -0.072)),
                                    cyl(0.0, 0.014, 0.04, 6, "LeekG", pos=(0.015, 0.225, -0.072), cap=False)),
    ("legR", "egg_patch"): lambda: box(0.022, 0.02, 0.006, "Patch", pos=(0.027, 0.05, 0.018), bevel=0.002),
}
for (node, name), fn in EGGS.items():
    P.append(part(node, name, fn))

# ------------------------------------------------------------------ soldaten (kazerne)
# Uitrusting per soldatentype; het lijf (Tint) krijgt in de game de kleur van het type. Helmen en kappen
# vervangen de hoed. Wapens komen uit items.glb en zitten in de 'tool'- of 'toolL'-hand.
def helm_nasal():        # zwaardvechter: spitse stalen helm met neusstuk en maliënnek
    dome((0, HC + 0.006, 0), HR + 0.011, -0.004, mat="SteelH", sy=1.14)
    cyl(0.0, 0.03, 0.03, 8, "SteelH", pos=(0, HC + 0.066, 0), smooth=False)
    cyl(HR + 0.013, HR + 0.013, 0.012, 16, "SteelD", pos=(0, HC + 0.0, 0), cap=False)
    box(0.011, 0.05, 0.008, "SteelD", pos=(0, HC - 0.03, HR + 0.012), bevel=0.002)
    blob(0.06, "Mail", (0, HC - 0.035, -0.032), scale=(1.15, 0.75, 0.75), sub=1)


def helm_plume():        # speervechter: ronde stalen kap met rode pluim
    dome((0, HC + 0.006, 0), HR + 0.011, 0.0, mat="SteelH", sy=1.02)
    cyl(HR + 0.02, HR + 0.02, 0.007, 16, "SteelD", pos=(0, HC + 0.004, 0))
    cyl(0.006, 0.006, 0.02, 6, "SteelD", pos=(0, HC + HR + 0.012, 0))
    for k in range(4):
        blob(0.016, "Plume", (0, HC + HR + 0.034 - k * 0.006, -0.012 - k * 0.016), scale=(0.55, 1.0, 1.25), sub=1)


def hood_archer():       # boogschutter: groene kap met puntige slip en een veer
    dome((0, HC + 0.008, -0.004), HR + 0.012, 0.022, back=0.7, mat="HoodG")
    cyl(HR + 0.004, HR + 0.012, 0.03, 14, "HoodG", pos=(0, HC - 0.05, -0.004), cap=False)
    cyl(0.0, 0.026, 0.1, 6, "HoodG", pos=(0, HC + 0.03, -0.06), rot=(-2.0, 0, 0), smooth=False)    # slip naar achteren
    beam((0.05, HC + 0.03, -0.02), (0.085, HC + 0.12, -0.05), 0.008, "Fletch")


def hood_rogue():        # dolkvechter: donkere kap en een sjaal voor de mond
    dome((0, HC + 0.008, -0.004), HR + 0.013, 0.018, back=0.55, mat="HoodD")
    cyl(HR + 0.006, HR + 0.014, 0.034, 14, "HoodD", pos=(0, HC - 0.06, -0.004), cap=False)
    half_tube((0, HC - 0.026, 0.012), (1, 0, 0), (0, -0.25, 1), HR + 0.004, 0.12, "HoodD", seg=8, cap=False)


def helm_fur():          # bijlvechter: ronde helm met wangstukken en een bontrand
    dome((0, HC + 0.006, 0), HR + 0.011, 0.002, mat="SteelD", sy=1.05)
    cyl(HR + 0.017, HR + 0.017, 0.02, 14, "Fur", pos=(0, HC - 0.004, 0), cap=False)
    for sx in (-1, 1):
        box(0.01, 0.04, 0.03, "SteelD", pos=(sx * (HR + 0.008), HC - 0.04, 0.02), bevel=0.003)
    box(0.012, 0.012, HR * 1.9, "SteelH", pos=(0, HC + HR + 0.004, 0), rot=(0, 0, 0), bevel=0.003)    # kam


def helm_brim():         # kruisboogschutter: ijzeren hoed met brede rand en kinriem
    dome((0, HC + 0.008, 0), HR + 0.011, 0.006, mat="SteelH")
    cyl(0.105, 0.098, 0.012, 18, "SteelD", pos=(0, HC + 0.01, 0), rot=(-0.06, 0, 0))
    for sx in (-1, 1):
        box(0.006, 0.05, 0.01, "LeatherD", pos=(sx * (HR + 0.002), HC - 0.04, 0.0))


for name, fn in (("helm_nasal", helm_nasal), ("helm_plume", helm_plume), ("hood_archer", hood_archer),
                 ("hood_rogue", hood_rogue), ("helm_fur", helm_fur), ("helm_brim", helm_brim)):
    P.append(part("head", name, fn))


def mail():              # maliënkolder: rok onder de riem en schouderstukken (past over beide lijven)
    cyl(0.064, 0.076, 0.05, 14, "Mail", pos=(0, 0.058, 0), cap=False)
    for sx in (-1, 1):
        blob(0.028, "Mail", (sx * 0.056, 0.18, 0), scale=(1.1, 0.8, 1.15), sub=1)


def tabard():            # wapenrok in de dorpskleuren met gouden embleem, voor en achter
    for sz in (1, -1):
        box(0.072, 0.115, 0.008, "Banner", pos=(0, 0.064, sz * 0.071), rot=(-sz * 0.1, 0, 0), bevel=0.002)
        box(0.074, 0.012, 0.009, "BannerG", pos=(0, 0.066, sz * 0.073), rot=(-sz * 0.1, 0, 0))
    box(0.026, 0.03, 0.006, "BannerG", pos=(0, 0.128, 0.078), rot=(-0.1, 0, 0), bevel=0.002)
    cyl(0.0, 0.015, 0.016, 3, "BannerG", pos=(0, 0.128, 0.078), rot=(math.pi / 2 + 0.1, 0, 0), smooth=False)


def quiver():            # pijlkoker op de rug met witte veren, riem schuin over de borst
    cyl(0.019, 0.021, 0.12, 8, "Leather", pos=(0.025, 0.085, -0.068), rot=(0.28, 0, -0.35), smooth=False)
    for k in range(5):
        a = k / 5 * 2 * math.pi
        box(0.006, 0.03, 0.012, "Fletch", pos=(0.06 + math.cos(a) * 0.008, 0.2, -0.1 + math.sin(a) * 0.008), rot=(0.28, a, -0.35))
    beam((0.05, 0.19, 0.03), (-0.05, 0.09, 0.06), 0.008, "LeatherD")
    beam((0.05, 0.19, -0.03), (-0.04, 0.1, -0.06), 0.008, "LeatherD")


def boltcase():          # boutenkoker aan de rechterheup
    box(0.03, 0.06, 0.03, "Leather", pos=(0.068, 0.045, 0.012), rot=(0, 0, -0.12), bevel=0.004)
    for k in range(3):
        box(0.005, 0.02, 0.005, "Bolt", pos=(0.064 + (k - 1) * 0.008, 0.105, 0.012), rot=(0, 0, -0.12))


def sheaths():           # dolkvechter: twee gekruiste riemen met schedes
    for sx in (-1, 1):
        beam((sx * 0.05, 0.19, 0.03), (-sx * 0.055, 0.08, 0.07), 0.008, "LeatherD")
        beam((sx * 0.05, 0.19, -0.03), (-sx * 0.05, 0.09, -0.065), 0.008, "LeatherD")
        box(0.016, 0.055, 0.012, "Leather", pos=(sx * 0.07, 0.04, 0.02), rot=(0.2, 0, sx * 0.25), bevel=0.003)
    box(0.014, 0.014, 0.006, "SteelH", pos=(0, 0.135, 0.068))


def fur():               # bijlvechter: bontmantel over de schouders
    for k in range(9):
        a = k / 9 * 2 * math.pi
        blob(0.03, "Fur" if k % 2 else "FurL", (math.cos(a) * 0.05, 0.185, math.sin(a) * 0.045 - 0.004), scale=(1.1, 0.8, 1.0), sub=1)
    box(0.09, 0.12, 0.012, "Fur", pos=(0, 0.07, -0.07), rot=(0.12, 0, 0), bevel=0.004)


for name, fn in (("mail", mail), ("tabard", tabard), ("quiver", quiver), ("boltcase", boltcase), ("sheaths", sheaths), ("fur", fur)):
    P.append(part("torso", name, fn))


def shield_round():      # rond schild in de dorpskleuren, aan de linkerarm (voorkant naar +z)
    x, y, z = -0.07, 0.115, 0.036
    cyl(0.056, 0.056, 0.012, 14, "Banner", pos=(x, y, z), rot=(math.pi / 2, 0, 0), center=True, smooth=False)
    cyl(0.058, 0.058, 0.008, 14, "SteelD", pos=(x, y, z - 0.004), rot=(math.pi / 2, 0, 0), center=True, smooth=False, cap=False)
    cyl(0.017, 0.017, 0.012, 8, "BannerG", pos=(x, y, z + 0.006), rot=(math.pi / 2, 0, 0), center=True, smooth=False)
    for a in (0.0, math.pi / 2):
        box(0.1, 0.008, 0.004, "BannerG", pos=(x, y, z + 0.007), rot=(0, 0, a), base=False)


def shield_kite():       # speervechter: langwerpig ruitschild, punt naar beneden
    x, y, z = -0.07, 0.1, 0.036
    prism([(-0.045, 0.03), (0.045, 0.03), (0.04, -0.02), (0.0, -0.085), (-0.04, -0.02)], 0.012, "ShieldW", pos=(x, y + 0.03, z), axis="z")
    prism([(-0.035, 0.025), (0.035, 0.025), (0.031, -0.018), (0.0, -0.072), (-0.031, -0.018)], 0.014, "Plume", pos=(x, y + 0.03, z + 0.001), axis="z")
    box(0.012, 0.09, 0.006, "Fletch", pos=(x, y - 0.05, z + 0.009))


P.append(part("armL", "shield_round", shield_round))
P.append(part("armL", "shield_kite", shield_kite))
P.append(part("armR", "bracer", lambda: cyl(0.02, 0.019, 0.03, 8, "Leather", pos=(0.062, 0.1, 0), smooth=False)))

# ------------------------------------------------------------------ visser (eigen uiterlijk, hengel)
# Vriendelijk, verzorgd gezicht met korte baard; blauwe tuniek met plooien en naden, opgerolde mouwen,
# leren riem met buideltje, hoge leren laarzen en een gebreide vissersmuts met een vliegje. 'Tint' wordt
# in de game gekleurd (tuniek en muts: beroepskleur, gezicht en onderarmen: huid, baard en wenkbrauwen: haar).
# 'TintD'/'TintDD' zijn grijs: na het kleuren een donkerdere tint van dezelfde kleur (naden, plooien, rand).
# De hengel zit aan de 'tool'-node (rechterhand) en bestaat uit drie delen die de game laat doorbuigen.
ROD_J1, ROD_J2 = 0.2, 0.38          # scharnieren van de hengel (lengte vanaf de rechterhand, langs tool-y)
TX, TY, TZ = NODES["tool"][1]


def multi_obj(bm, mats, smooth=True):
    me = bpy.data.meshes.new("multi")
    bm.to_mesh(me); bm.free()
    obj = bpy.data.objects.new("multi", me)
    bpy.context.collection.objects.link(obj)
    for m in mats:
        me.materials.append(MATS[m])
    for p in me.polygons:
        p.use_smooth = smooth
    if smooth:
        me.set_sharp_from_angle(angle=math.radians(50))
    LEVEL.append(obj)
    return obj


def face_fisher():
    """Natuurlijker dan de cartoongezichten: kleinere amandelogen met iris, oogleden, een stevige neus,
    zachte wangen, een lichte glimlach en duidelijke oren."""
    blob(HR, "Tint", (0, HC, 0), scale=(1.0, 0.97, 0.98), sub=2)
    blob(0.034, "Tint", (0, HC - 0.03, 0.026), scale=(1.2, 0.8, 0.9), sub=2)              # kaak en kin
    for sx in (-1, 1):
        x = sx * HR * 0.97
        blob(0.016, "Tint", (x, HC - 0.002, -0.004), scale=(0.5, 1.05, 0.85), sub=1)      # oor
        blob(0.008, "SkinD", (x + sx * 0.004, HC - 0.002, -0.0015), scale=(0.35, 0.9, 0.6), sub=1)   # oorschelp
        ex, ey = sx * 0.023, HC + 0.01
        z = fz(ex, ey)
        blob(0.0125, "Sparkle", (ex, ey, z - 0.0012), scale=(1.2, 0.8, 0.5), sub=2)      # oogwit
        blob(0.0058, "Iris", (ex - sx * 0.0008, ey - 0.0004, z + 0.0034), scale=(0.95, 1.05, 0.4), sub=2)
        blob(0.0029, "Eye", (ex - sx * 0.0008, ey - 0.0004, z + 0.0054), scale=(1, 1, 0.4), sub=1)
        blob(0.0014, "Sparkle", (ex + 0.0015, ey + 0.0018, z + 0.0066), sub=0)
        box(0.025, 0.0026, 0.006, "SkinD", pos=(ex, ey + 0.0092, fz(ex, ey + 0.0092, 0.0)), rot=(-0.3, 0, -sx * 0.08), base=False)   # bovenooglid
        blob(0.011, "SkinR", (sx * 0.036, HC - 0.013, fz(sx * 0.036, HC - 0.013, -0.0045)), scale=(1.1, 0.75, 0.4), sub=1)            # blos
        blob(0.0058, "SkinD", (sx * 0.0085, HC - 0.0135, fz(sx * 0.0085, HC - 0.0135, 0.0002)), scale=(1, 0.8, 0.9), sub=1)            # neusvleugel
    # neus: rug en ronde punt
    box(0.0105, 0.02, 0.012, "Tint", pos=(0, HC + 0.0005, fz(0, HC + 0.0005, -0.0035)), rot=(-0.32, 0, 0), base=False, bevel=0.004, smooth=True)
    blob(0.0098, "SkinD", (0, HC - 0.0105, fz(0, HC - 0.0105, 0.0045)), scale=(1.05, 0.95, 1.0), sub=2)
    # mond: lichte glimlach, onderlip
    y = HC - 0.031
    box(0.014, 0.0042, 0.005, "Mouth", pos=(0, y, fz(0, y, 0.0006)), base=False)
    for sx in (-1, 1):
        box(0.007, 0.0038, 0.005, "Mouth", pos=(sx * 0.0095, y + 0.0018, fz(sx * 0.0095, y + 0.0018, 0.0)), rot=(0, sx * 0.25, sx * 0.42), base=False)
    blob(0.0062, "SkinR", (0, y - 0.0052, fz(0, y - 0.0052, -0.0012)), scale=(1.3, 0.55, 0.5), sub=1)


def brows_fisher():
    for sx in (-1, 1):
        x, y = sx * 0.024, HC + 0.028
        box(0.0235, 0.006, 0.0065, "Tint", pos=(x, y, fz(x, y, 0.0018)), rot=(-0.25, 0, sx * 0.13), base=False, bevel=0.0025, smooth=True)


def beard_fisher():
    """Korte, verzorgde baard: een schil om kaak en kin (vrij rond de mond), bakkebaarden en een snor."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=18, radius=1.0)
    keep = lambda g: g.z > -0.012 and g.y < HC - 0.037
    dead = []
    for v in bm.verts:
        g = Vector((v.co.x * (HR + 0.0045), v.co.z * (HR + 0.0045) * 0.97 + HC, -v.co.y * (HR + 0.0045) * 0.98))
        # kaak en kin: zelfde vorm als het gezicht, iets voller naar onderen
        if g.y < HC - 0.03 and g.z > 0:
            g.z += 0.012 * min(1.0, (HC - 0.03 - g.y) / 0.03)
            g.y -= 0.004
        v.co = M3 @ g
        if not keep(g):
            dead.append(v)
    bmesh.ops.delete(bm, geom=dead, context="VERTS")
    obj = new_obj("beard", bm, "Tint", smooth=True)
    for sx in (-1, 1):                                                                       # bakkebaarden
        blob(0.011, "Tint", (sx * (HR - 0.004), HC - 0.024, 0.006), scale=(0.45, 1.5, 0.9), sub=2)
    for sx in (-1, 1):                                                                       # snor
        blob(0.0115, "Tint", (sx * 0.0115, HC - 0.0222, fz(sx * 0.0115, HC - 0.0222, 0.003)), scale=(1.4, 0.36, 0.45), sub=1)
        blob(0.0045, "Tint", (sx * 0.0235, HC - 0.0272, fz(sx * 0.0235, HC - 0.0272, 0.0015)), scale=(0.8, 1.3, 0.6), sub=1)
    return obj


def hat_fisher():
    """Gebreide vissersmuts: geribde bol met omgeslagen rand boven de wenkbrauwen, een kort topje en een vliegje
    (rood-geel veertje met haakje) op de rand."""
    bm = bmesh.new()
    seg, rings = 16, 6
    R = HR + 0.008
    rows = []
    for r in range(rings + 1):
        th = r / rings * (math.pi / 2) * 0.98
        y = HC + 0.042 + math.sin(th) * R * 0.98
        rr = math.cos(th) * R * (1.0 + 0.04 * (1 - r / rings))
        rows.append([bm.verts.new(M3 @ Vector((math.cos(j / seg * 2 * math.pi) * rr * 1.03, y,
                                                   math.sin(j / seg * 2 * math.pi) * rr * 1.04 - 0.002 - 0.006 * r / rings))) for j in range(seg)])
    for r in range(rings):
        for j in range(seg):
            jn = (j + 1) % seg
            f = bm.faces.new((rows[r][j], rows[r][jn], rows[r + 1][jn], rows[r + 1][j]))
            f.material_index = j % 2                                                       # ribbels
    cap = bm.faces.new(rows[-1])
    cap.material_index = 0
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    multi_obj(bm, ["Tint", "TintD"], smooth=True)
    # omgeslagen rand: dikke ring, iets schuin (achter lager)
    cyl(R + 0.007, R + 0.009, 0.019, 16, "TintD", pos=(0, HC + 0.036, -0.003), rot=(-0.08, 0, 0), smooth=True)
    cyl(R + 0.0075, R + 0.0075, 0.004, 16, "TintDD", pos=(0, HC + 0.0525, -0.0045), rot=(-0.08, 0, 0), smooth=True, cap=False)
    blob(0.012, "TintD", (0.006, HC + 0.042 + R * 0.98, -0.01), scale=(1.1, 0.7, 1.0), sub=1)        # topje
    # vliegje op de rand, rechts voor
    a = 1.05
    px, pz = math.sin(a) * (R + 0.01), math.cos(a) * (R + 0.01)
    blob(0.0065, "Fly", (px, HC + 0.045, pz), scale=(0.7, 1.6, 0.5), sub=1)
    blob(0.0052, "FlyY", (px + 0.003, HC + 0.039, pz + 0.002), scale=(0.7, 1.5, 0.5), sub=1)
    cyl(0.0009, 0.0009, 0.012, 4, "Steel", pos=(px, HC + 0.051, pz + 0.002), rot=(0.3, 0, 0.4), smooth=False)


def tunic(round_=False):
    """Blauwe stoffen tuniek tot halverwege de dij: lijf, rok met plooien, naden en een veterhals."""
    if round_:
        cyl(0.05, 0.066, 0.1, 14, "Tint", pos=(0, 0.09, 0))
        blob(0.058, "Tint", (0, 0.125, 0.014), scale=(1.0, 0.9, 0.95), sub=2)
    else:
        cyl(0.047, 0.06, 0.1, 14, "Tint", pos=(0, 0.09, 0))
    W = 0.066 if round_ else 0.06
    cyl(W + 0.001, W + 0.011, 0.05, 14, "Tint", pos=(0, 0.044, 0.002))                   # rok
    cyl(W + 0.0115, W + 0.0125, 0.006, 14, "TintDD", pos=(0, 0.041, 0.002), cap=False)     # zoom
    for k in range(10):                                                                      # plooien
        a = (k + 0.5) / 10 * 2 * math.pi
        r = W + 0.008
        box(0.0045, 0.042, 0.004, "TintD", pos=(math.sin(a) * r, 0.046, math.cos(a) * r + 0.002), rot=(0, a, 0))
    for sx in (-1, 1):
        blob(0.021, "Tint", (sx * 0.055, 0.18, 0), sub=1)                                  # schouders
        box(0.003, 0.085, 0.003, "TintD", pos=(sx * (W - 0.004), 0.1, 0.0), rot=(0, 0, sx * 0.12), base=True)   # zijnaad
    cyl(0.03, 0.04, 0.013, 12, "TintD", pos=(0, 0.186, 0))                                  # kraag
    # veterhals: V met hemd eronder en een gekruist veter
    zf = 0.046 if not round_ else 0.05
    cyl(0.0, 0.013, 0.03, 3, "Collar", pos=(0, 0.168, zf - 0.006), rot=(math.pi + 0.18, 0, 0), smooth=False)
    for k in range(2):
        box(0.014, 0.0022, 0.002, "BeltC", pos=(0, 0.172 + k * 0.007, zf - 0.001), rot=(-0.18, 0, 0.5 * (1 if k else -1)), base=False)
    box(0.003, 0.06, 0.003, "TintD", pos=(0, 0.1, zf + (0.012 if round_ else 0.0)), rot=(-0.12, 0, 0), base=True)   # middennaad


def belt_fisher(round_=False):
    r = 0.072 if round_ else 0.062
    cyl(r, r, 0.015, 14, "BeltC", pos=(0, 0.098, 0.004 if round_ else 0), smooth=False)
    box(0.017, 0.016, 0.006, "Buckle", pos=(0, 0.097, r + (0.004 if round_ else 0)))
    box(0.008, 0.01, 0.007, "BeltC", pos=(0, 0.1, r + 0.003 + (0.004 if round_ else 0)))
    # buideltje aan de rechterheup met klep en trekkoord
    a = 0.95
    px, pz = math.sin(a) * (r + 0.008), math.cos(a) * (r + 0.008)
    box(0.024, 0.026, 0.014, "Pouch", pos=(px, 0.072, pz), rot=(0, a, 0), bevel=0.005, smooth=True)
    box(0.026, 0.011, 0.016, "LeatherL", pos=(px + math.sin(a) * 0.001, 0.09, pz + math.cos(a) * 0.001), rot=(0.12, a, 0), bevel=0.003, smooth=True)
    blob(0.0032, "Buckle", (px + math.sin(a) * 0.009, 0.088, pz + math.cos(a) * 0.009), sub=0)


def sleeve_rolled():
    """Opgerolde mouw: stof tot de elleboog en een dikke omgeslagen rol (de onderarm is een eigen deel)."""
    cyl(0.0185, 0.018, 0.046, 8, "Tint", pos=(0.062, 0.138, 0))
    blob(0.0185, "Tint", (0.062, 0.178, 0), sub=1)
    cyl(0.0215, 0.022, 0.012, 10, "TintD", pos=(0.062, 0.128, 0), smooth=True)
    cyl(0.0218, 0.0218, 0.003, 10, "TintDD", pos=(0.062, 0.1335, 0), smooth=True, cap=False)


def forearm():
    cyl(0.0148, 0.0128, 0.034, 8, "Tint", pos=(0.062, 0.098, 0))


def fist(sx=1):
    """Vuist om de hengel (de steel loopt door het midden, langs node-y): handrug, vier knokkels, duim erover."""
    x0 = sx * TX
    blob(0.0172, "Tint", (x0 + sx * 0.004, TY, TZ - 0.001), scale=(1.0, 1.12, 1.02), sub=2)
    for k in range(4):
        blob(0.0058, "Tint", (x0 - sx * 0.002, TY + 0.012 - k * 0.0078, TZ + 0.0148), scale=(1.15, 0.85, 1.0), sub=1)
    blob(0.0068, "Tint", (x0 - sx * 0.008, TY + 0.0135, TZ + 0.006), scale=(1.5, 0.85, 0.95), sub=1)


def boot_tall():
    """Hoge leren laars: voet, schacht, omgeslagen kraag en een donkere zool."""
    blob(0.0235, "Leather", (0.027, 0.018, 0.01), scale=(0.95, 0.62, 1.38), sub=1)
    cyl(0.0205, 0.021, 0.034, 9, "Leather", pos=(0.027, 0.014, 0.0))
    cyl(0.0232, 0.0228, 0.009, 9, "LeatherL", pos=(0.027, 0.045, 0.0))
    cyl(0.0225, 0.0225, 0.004, 9, "LeatherD", pos=(0.027, 0.0, 0.009), smooth=False)
    box(0.034, 0.004, 0.05, "LeatherD", pos=(0.027, 0.0, 0.012), bevel=0.0015)


def rod(seg):
    """Bamboehengel in drie delen (a: handvat en onderstuk, b: midden, c: top). Wordt geleidelijk dunner,
    met donkere knopen, een met touw omwikkeld handvat met leren kraagjes en een geknoopt lijntje aan de top.
    Lengtes langs de tool-node (y), vanaf de rechterhand."""
    def blank(y0, y1, r0, r1, n=6):
        cyl(r1, r0, y1 - y0, n, "RodW", pos=(TX, TY + y0, TZ), smooth=True, cap=False)
    def node(y, r):
        cyl(r * 1.22, r * 1.22, 0.0035, 6, "RodN", pos=(TX, TY + y - 0.00175, TZ), smooth=False)
    if seg == "a":
        blank(-0.058, ROD_J1, 0.0058, 0.0042)
        cyl(0.0068, 0.0068, 0.004, 8, "LeatherD", pos=(TX, TY - 0.062, TZ), smooth=False)          # dop
        cyl(0.0074, 0.0074, 0.13, 8, "Rope", pos=(TX, TY - 0.052, TZ), smooth=True)                # touw
        for k in range(10):                                                                        # windingen
            cyl(0.0079, 0.0079, 0.0035, 8, "RopeD", pos=(TX, TY - 0.048 + k * 0.0126, TZ), smooth=False, cap=False)
        for y in (-0.055, 0.078):
            cyl(0.0084, 0.0084, 0.006, 8, "LeatherL", pos=(TX, TY + y, TZ), smooth=False)
        for y in (0.12, 0.165):
            node(y, 0.0047)
    elif seg == "b":
        blank(ROD_J1 - 0.002, ROD_J2, 0.0042, 0.0029)
        node(ROD_J1, 0.0042)
        for y in (0.255, 0.31, 0.36):
            node(y, 0.0035)
    else:
        blank(ROD_J2 - 0.002, 0.56, 0.0029, 0.0013, n=5)
        node(ROD_J2, 0.0029)
        for y in (0.43, 0.49):
            node(y, 0.0023)
        blob(0.0022, "Rope", (TX, TY + 0.556, TZ), scale=(1, 1.6, 1), sub=0)                       # geknoopt lijntje


P.append(part("head", "face_fisher", face_fisher))
P.append(part("head", "brows_fisher", brows_fisher))
P.append(part("head", "beard_fisher", beard_fisher))
P.append(part("head", "hat_fisher", hat_fisher))
P.append(part("torso", "tunic_slim", lambda: tunic(False)))
P.append(part("torso", "tunic_round", lambda: tunic(True)))
P.append(part("torso", "beltf_slim", lambda: belt_fisher(False)))
P.append(part("torso", "beltf_round", lambda: belt_fisher(True)))
P.append(part("armR", "sleeve_rolled", sleeve_rolled))
P.append(part("armR", "forearm", forearm))
P.append(part("legR", "boot_tall", boot_tall))
P.append(part("tool", "fist", lambda: fist(1)))
P.append(part("toolL", "fist", lambda: fist(-1)))
for s_ in ("a", "b", "c"):
    P.append(part("tool", "rod_" + s_, lambda s_=s_: rod(s_)))

# ------------------------------------------------------------------ animaties
FPS = 24
CLIPS = ve_rig.CLIPS


A = 0.12   # standaard spreiding van de armen
clip("idle", 96, [
    (0.0, {"armR": k(rz=A), "armL": k(rz=-A), "head": k()}),
    (0.15, {"hips": k(dy=0.002), "armR": k(rz=A, rx=-0.04), "armL": k(rz=-A, rx=0.04), "torso": k(rx=-0.02)}),
    (0.25, {"head": k(ry=0.45, rx=0.04)}),
    (0.38, {"head": k(ry=0.45, rx=-0.03)}),
    (0.4, {"hips": k(dy=0.0), "armR": k(rz=A), "armL": k(rz=-A), "torso": k()}),
    (0.52, {"head": k()}),
    (0.65, {"head": k(ry=-0.4, rz=0.08), "hips": k(dy=0.002), "torso": k(rx=-0.02)}),
    (0.8, {"head": k(ry=-0.4, rz=0.08)}),
    (0.9, {"hips": k(dy=0.0), "torso": k()}),
    (1.0, {"armR": k(rz=A), "armL": k(rz=-A), "head": k()}),
])
clip("idle_hat", 48, [   # hoed rechtzetten
    (0.0, {"armR": k(rz=A), "head": k()}),
    (0.3, {"armR": k(rx=-2.55, rz=0.55), "head": k(rx=0.12, rz=0.12)}),
    (0.42, {"armR": k(rx=-2.65, rz=0.45), "head": k(rx=0.05, rz=-0.05)}),
    (0.55, {"armR": k(rx=-2.55, rz=0.55), "head": k(rx=0.1, rz=0.1)}),
    (0.85, {"armR": k(rz=A), "head": k()}),
    (1.0, {"armR": k(rz=A), "head": k()}),
])
clip("wave", 24, [
    (0.0, {"armL": k(rz=-A), "head": k()}),
    # arm zijwaarts omhoog: met de grote kop en korte armpjes zou 'naar voren omhoog' voor het gezicht eindigen
    (0.15, {"armL": k(rx=-0.25, rz=-2.15), "head": k(rz=0.1, ry=-0.15)}),
    (0.3, {"armL": k(rx=-0.25, rz=-2.55)}),
    (0.45, {"armL": k(rx=-0.25, rz=-2.1)}),
    (0.6, {"armL": k(rx=-0.25, rz=-2.55)}),
    (0.75, {"armL": k(rx=-0.25, rz=-2.15), "head": k(rz=0.1, ry=-0.15)}),
    (1.0, {"armL": k(rz=-A), "head": k()}),
])
clip("cheer", 22, [      # vrolijk sprongetje met armen omhoog
    (0.0, {"hips": k(), "armR": k(rz=A), "armL": k(rz=-A), "legR": k(), "legL": k(), "head": k()}),
    (0.15, {"hips": k(dy=-0.012), "legR": k(rx=-0.3), "legL": k(rx=-0.3), "torso": k(rx=0.1)}),
    (0.4, {"hips": k(dy=0.05), "armR": k(rx=-0.35, rz=2.3), "armL": k(rx=-0.35, rz=-2.3), "legR": k(rx=0.2), "legL": k(rx=0.25),
           "head": k(rx=-0.25), "torso": k(rx=-0.08)}),
    (0.6, {"hips": k(dy=0.03), "armR": k(rx=-0.3, rz=2.05), "armL": k(rx=-0.3, rz=-2.05)}),
    (0.8, {"hips": k(dy=-0.006), "legR": k(rx=-0.15), "legL": k(rx=-0.15), "torso": k(rx=0.06), "head": k()}),
    (1.0, {"hips": k(), "armR": k(rz=A), "armL": k(rz=-A), "legR": k(), "legL": k(), "torso": k()}),
])
WALK_LEG, WALK_ARM = 0.7, 0.55
clip("walk", 24, [
    (0.0, {"legR": k(rx=-WALK_LEG), "legL": k(rx=WALK_LEG), "armR": k(rx=WALK_ARM, rz=A), "armL": k(rx=-WALK_ARM, rz=-A),
           "hips": k(), "torso": k(ry=0.07, rx=0.04), "head": k(ry=-0.05)}),
    (0.25, {"legR": k(), "legL": k(), "armR": k(rz=A), "armL": k(rz=-A), "hips": k(dy=0.012), "head": k(rx=-0.03)}),
    (0.5, {"legR": k(rx=WALK_LEG), "legL": k(rx=-WALK_LEG), "armR": k(rx=-WALK_ARM, rz=A), "armL": k(rx=WALK_ARM, rz=-A),
           "hips": k(), "torso": k(ry=-0.07, rx=0.04), "head": k(ry=0.05)}),
    (0.75, {"legR": k(), "legL": k(), "armR": k(rz=A), "armL": k(rz=-A), "hips": k(dy=0.012), "head": k(rx=-0.03)}),
    (1.0, {"legR": k(rx=-WALK_LEG), "legL": k(rx=WALK_LEG), "armR": k(rx=WALK_ARM, rz=A), "armL": k(rx=-WALK_ARM, rz=-A),
           "hips": k(), "torso": k(ry=0.07, rx=0.04), "head": k(ry=-0.05)}),
])
CARRY_ARM = dict(rx=-0.95)
clip("carry", 24, [
    (0.0, {"legR": k(rx=-0.6), "legL": k(rx=0.6), "armR": k(rz=0.04, **CARRY_ARM), "armL": k(rz=-0.04, **CARRY_ARM),
           "hips": k(), "torso": k(rx=-0.06, ry=0.03), "head": k(rx=-0.04)}),
    (0.25, {"legR": k(), "legL": k(), "hips": k(dy=0.01)}),
    (0.5, {"legR": k(rx=0.6), "legL": k(rx=-0.6), "hips": k(), "torso": k(rx=-0.06, ry=-0.03)}),
    (0.75, {"legR": k(), "legL": k(), "hips": k(dy=0.01)}),
    (1.0, {"legR": k(rx=-0.6), "legL": k(rx=0.6), "armR": k(rz=0.04, **CARRY_ARM), "armL": k(rz=-0.04, **CARRY_ARM),
           "hips": k(), "torso": k(rx=-0.06, ry=0.03), "head": k(rx=-0.04)}),
])
clip("carry_idle", 48, [
    (0.0, {"armR": k(rz=0.04, **CARRY_ARM), "armL": k(rz=-0.04, **CARRY_ARM), "torso": k(rx=-0.05), "head": k()}),
    (0.5, {"armR": k(rz=0.04, rx=-0.9), "armL": k(rz=-0.04, rx=-0.9), "torso": k(rx=-0.07), "hips": k(dy=0.002), "head": k(ry=0.2)}),
    (1.0, {"armR": k(rz=0.04, **CARRY_ARM), "armL": k(rz=-0.04, **CARRY_ARM), "torso": k(rx=-0.05), "hips": k(), "head": k()}),
])


def swing(name, frames, wind_arm, wind_tool, hit_arm, hit_tool, t_wind, t_hit, lean=(-0.1, 0.2), two_hands=True, crouch=0.0):
    """Hak-/sla-beweging: opzwaaien (windup) en neerslaan (impact). De impact valt aan het eind van de
    cyclus, zodat het geluid in de game (op elke volle periode) samenvalt met de klap."""
    def pose(arm, tool, lean_x, dy):
        d = {"armR": k(rx=arm, rz=0.06), "tool": k(rx=tool), "torso": k(rx=lean_x), "hips": k(dy=dy),
             "legR": k(rx=-crouch), "legL": k(rx=crouch * 0.6)}
        d["armL"] = k(rx=arm * 0.9, rz=-0.3) if two_hands else k(rx=-0.6, rz=-A)
        return d
    rest_arm, rest_tool = wind_arm * 0.7 + hit_arm * 0.3, wind_tool * 0.6 + hit_tool * 0.4
    clip(name, frames, [
        (0.0, pose(rest_arm, rest_tool, 0.0, -crouch * 0.03)),
        (t_wind, pose(wind_arm, wind_tool, lean[0], -crouch * 0.03)),
        (t_hit, pose(hit_arm, hit_tool, lean[1], -crouch * 0.03 - 0.004)),
        (1.0, pose(rest_arm, rest_tool, 0.0, -crouch * 0.03)),
    ])


swing("chop", 18, -1.9, -1.35, -0.45, 1.6, 0.6, 0.9)                         # houthakken
swing("pick", 15, -2.4, -1.0, -0.3, 1.3, 0.58, 0.9, lean=(-0.15, 0.3))       # mijnwerken / steenhouwen
swing("hammer", 11, -1.9, -0.6, -0.6, 1.2, 0.55, 0.92, lean=(0.25, 0.35), two_hands=False, crouch=0.5)  # bouwen
# jagen: gebukt aansluipen, het net hoog opzwaaien en naar voren werpen (kindvriendelijk: alleen een net)
swing("hunt", 40, -2.5, -0.9, -0.75, 1.35, 0.6, 0.85, lean=(-0.05, 0.42), two_hands=True, crouch=0.55)
# schoffelen: het blad hoog naar voren, in de grond slaan en naar je toe trekken (gebukt)
swing("hoe", 16, -1.6, -0.2, -0.55, 1.9, 0.5, 0.85, lean=(0.08, 0.38), two_hands=True, crouch=0.25)
clip("harvest", 25, [    # zeis: draaien vanuit het middel
    (0.0, {"torso": k(ry=0.45, rx=0.15), "armR": k(rx=-1.0, rz=0.3), "armL": k(rx=-0.9, rz=-0.1), "tool": k(rx=0.8), "hips": k(dy=-0.004)}),
    (0.5, {"torso": k(ry=-0.45, rx=0.15), "armR": k(rx=-1.0, rz=-0.1), "armL": k(rx=-0.9, rz=-0.45), "tool": k(rx=1.7), "hips": k(dy=-0.006)}),
    (1.0, {"torso": k(ry=0.45, rx=0.15), "armR": k(rx=-1.0, rz=0.3), "armL": k(rx=-0.9, rz=-0.1), "tool": k(rx=0.8), "hips": k(dy=-0.004)}),
])
clip("dig", 30, [        # spade: duwen en opwippen
    (0.0, {"torso": k(rx=0.25), "armR": k(rx=-0.3, rz=0.06), "armL": k(rx=-0.5, rz=-0.2), "tool": k(rx=2.2), "hips": k(dy=-0.004), "legR": k(rx=-0.35)}),
    (0.5, {"torso": k(rx=0.45), "armR": k(rx=-0.05, rz=0.06), "armL": k(rx=-0.25, rz=-0.2), "tool": k(rx=2.85), "hips": k(dy=-0.014), "legR": k(rx=-0.55)}),
    (1.0, {"torso": k(rx=0.25), "armR": k(rx=-0.3, rz=0.06), "armL": k(rx=-0.5, rz=-0.2), "tool": k(rx=2.2), "hips": k(dy=-0.004), "legR": k(rx=-0.35)}),
])
clip("sow", 30, [        # zaaien: voorover, zaad uitstrooien
    (0.0, {"torso": k(rx=0.35), "armR": k(rx=-0.6, rz=0.2), "armL": k(rx=-0.9, rz=-0.2), "head": k(rx=0.1), "hips": k(dy=-0.004)}),
    (0.45, {"torso": k(rx=0.3, ry=-0.15), "armR": k(rx=-1.4, rz=0.65), "hips": k(dy=-0.012)}),
    (1.0, {"torso": k(rx=0.35), "armR": k(rx=-0.6, rz=0.2), "armL": k(rx=-0.9, rz=-0.2), "head": k(rx=0.1), "hips": k(dy=-0.004)}),
])
clip("fish", 108, [      # hengel vasthouden, af en toe een rukje
    (0.0, {"armR": k(rx=-0.9, rz=0.06), "armL": k(rx=-0.85, rz=-0.25), "tool": k(rx=0.85), "torso": k(rx=0.05), "head": k(rx=0.08)}),
    (0.4, {"tool": k(rx=0.9), "head": k(rx=0.12, ry=0.1)}),
    (0.6, {"tool": k(rx=0.72), "armR": k(rx=-1.05, rz=0.06), "head": k(rx=0.02)}),
    (0.7, {"tool": k(rx=0.85), "armR": k(rx=-0.9, rz=0.06)}),
    (1.0, {"armR": k(rx=-0.9, rz=0.06), "armL": k(rx=-0.85, rz=-0.25), "tool": k(rx=0.85), "torso": k(rx=0.05), "head": k(rx=0.08)}),
])

# visser: losse clips per fase (js/settler-glb.js kiest ze aan de hand van de voortgang van de visbeurt).
# 'tool' = hoek van de hengel t.o.v. het lijf (0 = rechtop, 1.57 = horizontaal naar voren); altijd samen met armR.
FW = {"legR": k(rx=-0.14, rz=0.04), "legL": k(rx=0.12, rz=-0.04), "hips": k(dy=-0.002), "torso": k(rx=0.05, ry=0.32),
      "head": k(rx=0.16, ry=-0.20), "armR": k(rx=-0.60, ry=-0.7, rz=0.0), "tool": k(rx=0.98), "armL": k(rx=-0.75, rz=-0.1)}
clip("fish_wait", 96, [  # rustig vasthouden, ademen, af en toe een klein rukje aan de hengel
    (0.0, dict(FW)),
    (0.25, {"hips": k(dy=-0.0028), "torso": k(rx=0.035, ry=0.32), "armR": k(rx=-0.62, ry=-0.7, rz=0.0), "tool": k(rx=1.0), "head": k(rx=0.14, ry=-0.25)}),
    (0.5, {"hips": k(dy=-0.002), "torso": k(rx=0.05, ry=0.32), "armR": k(rx=-0.60, ry=-0.7, rz=0.0), "tool": k(rx=0.96), "head": k(rx=0.17, ry=-0.16)}),
    (0.6, {"armR": k(rx=-0.60, ry=-0.7, rz=0.0), "tool": k(rx=0.97)}),
    (0.64, {"armR": k(rx=-0.68, ry=-0.7, rz=0.0), "tool": k(rx=0.86)}),
    (0.7, {"armR": k(rx=-0.60, ry=-0.7, rz=0.0), "tool": k(rx=0.98)}),
    (0.8, {"hips": k(dy=-0.0028), "torso": k(rx=0.035, ry=0.32), "head": k(rx=0.19, ry=-0.22)}),
    (1.0, dict(FW)),
])
clip("fish_cast", 48, [  # uitwerpen: hengel over de schouder naar achteren, vloeiend naar voren, uitzwaaien
    (0.0, dict(FW)),
    (0.3, {"armR": k(rx=-2.0, rz=0.32), "tool": k(rx=-0.5), "torso": k(rx=-0.1, ry=-0.35), "head": k(rx=0.0, ry=0.2),
           "legR": k(rx=-0.05, rz=0.04), "legL": k(rx=0.25, rz=-0.04), "hips": k(dy=-0.002), "armL": k(rx=-0.5, rz=-0.15)}),
    (0.42, {"armR": k(rx=-2.05, rz=0.32), "tool": k(rx=-0.55)}),
    (0.58, {"armR": k(rx=-1.25, rz=0.18), "tool": k(rx=1.3), "torso": k(rx=0.18, ry=-0.02), "head": k(rx=0.12, ry=0.05),
            "legR": k(rx=-0.28, rz=0.04), "legL": k(rx=0.1, rz=-0.04), "hips": k(dy=-0.006), "armL": k(rx=-0.8, rz=-0.1)}),
    (0.72, {"armR": k(rx=-0.83, ry=-0.7, rz=0.0), "tool": k(rx=1.2), "torso": k(rx=0.1, ry=0.2)}),
    (1.0, dict(FW)),
])
FS = {"armR": k(rx=-1.50, ry=-0.72, rz=0.0), "tool": k(rx=0.36), "torso": k(rx=-0.1, ry=0.3), "head": k(rx=0.06, ry=-0.24),
      "legR": k(rx=-0.3, rz=0.04), "legL": k(rx=0.24, rz=-0.04), "hips": k(dy=-0.007), "armL": k(rx=-1.1, rz=-0.05)}
clip("fish_strike", 18, [  # beet: aanslaan, hengel omhoog, naar achteren leunen
    (0.0, dict(FW)),
    (0.4, dict(FS, armR=k(rx=-1.58, ry=-0.72, rz=0.0), tool=k(rx=0.3))),
    (1.0, dict(FS)),
])
clip("fish_reel", 24, [   # binnenhalen: kleine pompbewegingen met de gebogen hengel
    (0.0, dict(FS, armR=k(rx=-1.45, ry=-0.72, rz=0.0), tool=k(rx=0.42))),
    (0.5, {"armR": k(rx=-1.28, ry=-0.72, rz=0.0), "tool": k(rx=0.56), "torso": k(rx=-0.04, ry=0.3), "hips": k(dy=-0.005)}),
    (1.0, dict(FS, armR=k(rx=-1.45, ry=-0.72, rz=0.0), tool=k(rx=0.42))),
])
clip("fish_land", 24, [   # landen: hengel bijna rechtop, de vis zwaait naar binnen, de linkerhand pakt hem
    (0.0, dict(FS, armR=k(rx=-1.45, ry=-0.72, rz=0.0), tool=k(rx=0.42))),
    (0.4, {"armR": k(rx=-2.1, rz=0.25), "tool": k(rx=0.12), "torso": k(rx=-0.04, ry=0.18), "head": k(rx=0.24, ry=0.3),
           "armL": k(rx=-1.25, rz=0.2), "legR": k(rx=-0.12, rz=0.04), "legL": k(rx=0.1, rz=-0.04), "hips": k(dy=-0.003)}),
    (1.0, {"armR": k(rx=-2.0, rz=0.25), "tool": k(rx=0.18), "torso": k(rx=0.02, ry=0.24), "head": k(rx=0.2, ry=0.34),
           "armL": k(rx=-0.95, rz=0.12), "hips": k(dy=-0.002)}),
])
RODW = dict(armR=k(rx=-0.42, rz=0.2), tool=k(rx=0.62))      # hengel schuin omhoog naast het lijf
for name_, armL_ in (("fish_walk", None), ("fish_walk_fish", k(rx=-1.05, rz=-0.12))):
    def wk(t, legR, legL, armL, hips, torso, head):
        d = {"legR": k(rx=legR), "legL": k(rx=legL), "hips": k(dy=hips), "torso": torso, "head": head, **RODW}
        d["armL"] = armL_ if armL_ else k(rx=armL, rz=-A)
        return (t, d)
    clip(name_, 24, [
        wk(0.0, -WALK_LEG, WALK_LEG, -WALK_ARM, 0.0, k(ry=0.05, rx=0.04), k(ry=-0.05)),
        wk(0.25, 0.0, 0.0, 0.0, 0.012, k(rx=0.03), k(rx=-0.03)),
        wk(0.5, WALK_LEG, -WALK_LEG, WALK_ARM, 0.0, k(ry=-0.05, rx=0.04), k(ry=0.05)),
        wk(0.75, 0.0, 0.0, 0.0, 0.012, k(rx=0.03), k(rx=-0.03)),
        wk(1.0, -WALK_LEG, WALK_LEG, -WALK_ARM, 0.0, k(ry=0.05, rx=0.04), k(ry=-0.05)),
    ])


# ------------------------------------------------------------------ soldaten: houding, marcheren, oefenen
# 'tool' = rechterhand (zwaard, speer, bijl, dolk, kruisboog), 'toolL' = linkerhand (boog, tweede dolk);
# hoeken van tool/toolL t.o.v. het lichaam: 0 = rechtop, 1.57 = naar voren, 3.14 = omlaag.
GUARD = {"armR": k(rx=-0.5, rz=0.12), "tool": k(rx=0.12), "armL": k(rx=-0.42, rz=-0.22), "toolL": k(rx=0.1),
         "legR": k(rx=-0.1, rz=0.07), "legL": k(rx=0.12, rz=-0.07), "torso": k(ry=0.08, rx=-0.03), "head": k(), "hips": k()}
clip("guard", 96, [      # stevige wachthouding: wapen voor het lijf, voeten uit elkaar, af en toe rondkijken
    (0.0, dict(GUARD)),
    (0.2, {"hips": k(dy=0.002), "torso": k(ry=0.08, rx=-0.05), "head": k(ry=0.3)}),
    (0.42, {"hips": k(dy=0.0), "torso": k(ry=0.08, rx=-0.03), "head": k(ry=0.32, rx=0.03)}),
    (0.6, {"head": k()}),
    (0.75, {"hips": k(dy=0.002), "head": k(ry=-0.34)}),
    (0.9, {"hips": k(dy=0.0), "head": k(ry=-0.3)}),
    (1.0, dict(GUARD)),
])
ML = 0.62
clip("march", 24, [      # in de pas: rechterarm houdt het wapen stil, linkerarm zwaait, rechte rug
    (0.0, {"legR": k(rx=-ML), "legL": k(rx=ML), "armR": k(rx=-0.42, rz=0.1), "tool": k(rx=0.1), "armL": k(rx=0.5, rz=-0.12), "toolL": k(rx=0.1),
           "hips": k(), "torso": k(ry=0.05, rx=-0.02), "head": k()}),
    (0.25, {"legR": k(), "legL": k(), "armL": k(rz=-0.12), "hips": k(dy=0.013), "armR": k(rx=-0.44, rz=0.1), "tool": k(rx=0.1)}),
    (0.5, {"legR": k(rx=ML), "legL": k(rx=-ML), "armL": k(rx=-0.5, rz=-0.12), "hips": k(), "torso": k(ry=-0.05, rx=-0.02), "armR": k(rx=-0.42, rz=0.1), "tool": k(rx=0.1)}),
    (0.75, {"legR": k(), "legL": k(), "armL": k(rz=-0.12), "hips": k(dy=0.013), "armR": k(rx=-0.44, rz=0.1), "tool": k(rx=0.1)}),
    (1.0, {"legR": k(rx=-ML), "legL": k(rx=ML), "armR": k(rx=-0.42, rz=0.1), "tool": k(rx=0.1), "armL": k(rx=0.5, rz=-0.12), "toolL": k(rx=0.1),
           "hips": k(), "torso": k(ry=0.05, rx=-0.02), "head": k()}),
])
# zwaard: schild naar voren, hoog uithalen en schuin neerslaan op de pop (klap aan het eind van de cyclus)
swing("slash", 22, -2.35, -0.5, -0.75, 1.55, 0.55, 0.9, lean=(-0.12, 0.28), two_hands=False, crouch=0.25)
# strijdbijl: met twee handen ver boven het hoofd en vol neerslaan
swing("cleave", 32, -2.85, -1.05, -0.35, 2.05, 0.6, 0.9, lean=(-0.22, 0.42), two_hands=True, crouch=0.45)
D0 = {"armR": k(rx=-1.0, rz=0.12), "tool": k(rx=1.35), "armL": k(rx=-0.95, rz=-0.15), "toolL": k(rx=1.25),
      "torso": k(ry=0.0, rx=0.08), "legR": k(rx=-0.15), "legL": k(rx=0.2), "hips": k(dy=-0.006)}
clip("stab", 12, [       # dolken: snel terugtrekken en toesteken, licht gebukt
    (0.0, dict(D0)),
    (0.45, {"armR": k(rx=-0.7, rz=0.2), "tool": k(rx=1.1), "armL": k(rx=-1.1, rz=-0.1), "toolL": k(rx=1.4), "torso": k(ry=0.28, rx=0.05), "hips": k(dy=-0.008)}),
    (0.88, {"armR": k(rx=-1.6, rz=0.0), "tool": k(rx=1.57), "armL": k(rx=-0.85, rz=-0.2), "toolL": k(rx=1.2), "torso": k(ry=-0.22, rx=0.14),
            "legR": k(rx=-0.3), "hips": k(dy=-0.01)}),
    (1.0, dict(D0)),
])
S0 = {"armR": k(rx=-0.55, rz=0.14), "tool": k(rx=1.55), "armL": k(rx=-1.05, rz=-0.3), "toolL": k(rx=0.2),
      "torso": k(ry=0.35, rx=0.02), "legR": k(rx=0.25), "legL": k(rx=-0.32), "hips": k(dy=-0.006), "head": k(ry=-0.3)}
clip("thrust", 25, [     # speer: zijwaartse stand, terugnemen en met een uitval naar voren steken
    (0.0, dict(S0)),
    (0.55, {"armR": k(rx=-0.3, rz=0.18), "tool": k(rx=1.5), "armL": k(rx=-0.8, rz=-0.32), "torso": k(ry=0.5, rx=-0.05), "hips": k(dy=-0.008), "head": k(ry=-0.42)}),
    (0.9, {"armR": k(rx=-1.35, rz=0.05), "tool": k(rx=1.6), "armL": k(rx=-1.45, rz=-0.2), "torso": k(ry=0.1, rx=0.25),
           "legL": k(rx=-0.7), "legR": k(rx=0.45), "hips": k(dy=-0.016), "head": k(ry=-0.1)}),
    (1.0, dict(S0)),
])
B0 = {"armL": k(rx=-1.25, rz=-0.12), "toolL": k(rx=0.12), "armR": k(rx=-1.3, rz=-0.25), "tool": k(rx=0.0),
      "torso": k(ry=-0.4), "head": k(ry=0.35), "legR": k(rx=0.12, rz=0.06), "legL": k(rx=-0.12, rz=-0.06)}
clip("shoot", 46, [      # boog: pijl uit de koker, opleggen, uittrekken, richten en loslaten (aan het eind)
    (0.0, dict(B0)),
    (0.14, {"armR": k(rx=-2.75, rz=0.45), "tool": k(rx=0.0), "head": k(ry=0.2)}),
    (0.3, {"armR": k(rx=-1.4, rz=-0.28), "tool": k(rx=0.0), "armL": k(rx=-1.35, rz=-0.1), "toolL": k(rx=0.1), "head": k(ry=0.35)}),
    (0.48, {"armL": k(rx=-1.57, rz=0.0), "toolL": k(rx=0.0), "armR": k(rx=-1.55, rz=0.35), "tool": k(rx=0.0), "torso": k(ry=-0.45, rx=-0.02)}),
    (0.9, {"armR": k(rx=-1.6, rz=0.72), "tool": k(rx=0.0), "armL": k(rx=-1.6, rz=0.0), "toolL": k(rx=0.0), "torso": k(ry=-0.48, rx=-0.04), "head": k(ry=0.4, rx=0.04)}),
    (0.97, {"armR": k(rx=-1.42, rz=1.05), "tool": k(rx=0.0), "armL": k(rx=-1.52, rz=0.0), "toolL": k(rx=0.05), "torso": k(ry=-0.44, rx=-0.01)}),
    (1.0, dict(B0)),
])
X0 = {"armR": k(rx=-1.45, rz=-0.06), "tool": k(rx=1.57), "armL": k(rx=-1.5, rz=0.38), "toolL": k(rx=0.2),
      "torso": k(rx=0.05, ry=0.06), "head": k(rx=0.08), "hips": k(), "legR": k(rx=0.15), "legL": k(rx=-0.15)}
clip("xbow", 62, [       # kruisboog: richten, schieten (terugslag), laten zakken, opspannen en weer richten
    (0.0, dict(X0)),
    (0.05, {"armR": k(rx=-1.62, rz=-0.06), "tool": k(rx=1.4), "armL": k(rx=-1.6, rz=0.38), "torso": k(rx=-0.06, ry=0.06)}),
    (0.16, {"armR": k(rx=-0.55, rz=0.05), "tool": k(rx=2.7), "armL": k(rx=-0.6, rz=0.0), "torso": k(rx=0.2, ry=0.0), "head": k(rx=0.25)}),
    (0.3, {"armL": k(rx=-0.95, rz=-0.3), "armR": k(rx=-0.55, rz=0.05), "tool": k(rx=2.7), "torso": k(rx=0.35), "hips": k(dy=-0.012)}),
    (0.44, {"armL": k(rx=-0.55, rz=0.12)}),
    (0.58, {"armL": k(rx=-0.95, rz=-0.3)}),
    (0.7, {"armL": k(rx=-0.6, rz=0.1), "armR": k(rx=-0.55, rz=0.05), "tool": k(rx=2.7), "torso": k(rx=0.3), "hips": k(dy=-0.01)}),
    (0.85, dict(X0)),
    (1.0, dict(X0)),
])


# alle meshdelen star aan hun bot, daarna de clips als NLA-tracks op de armature
ve_rig.bind_rigid(ARM, [o for o in bpy.data.objects if o.type == "MESH" and "__" in o.name])
ve_rig.bake_clips(ARM, fps=FPS)

# ------------------------------------------------------------------ statistiek + export
tri = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in P}
typical = ["torso__body_round", "torso__belt_round", "head__face_a", "head__hair_short", "head__hat_straw",
           "head__beard_mustache", "legR__leg", "legR__leg", "legR__boot", "legR__boot",
           "armR__sleeve", "armR__sleeve", "armR__hand", "armR__hand"]
print("VE-SETTLER parts=%d clips=%d typical_tris=%d max_part=%s" % (
    len(P), len(CLIPS), sum(tri[n] for n in typical), max(tri.items(), key=lambda kv: kv[1])))
for n_, t_ in sorted(tri.items()):
    print("VE-PART", n_, t_)

size = ve_rig.export_rig_glb(args.out)
ve.save_blend(args.out)
size = os.path.getsize(args.out)
print(f"VE-BLENDER-OK {args.out} tris={sum(tri.values())} bytes={size}")
