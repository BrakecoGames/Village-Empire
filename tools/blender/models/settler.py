"""Village Empire — dorpelingen en soldaten: KayKit-figuren, eigen losse delen en alle animaties in één GLB.

De figuren komen van Kay Lousberg (KayKit Adventurers en Character Animations, CC0; zie vendor/LICENSES.txt en
tools/blender/lib/ve_kaykit.py). De rest (easter eggs, schilden, hengel, eigen werkclips) is van onszelf.

Opbouw (game-assen: Y omhoog, gezicht naar +Z, voeten op y = 0; de game schaalt x1.28):
  rig_*            botten van de gedeelde armature (tools/blender/lib/ve_rig.py)
  fig__<naam>      figuur in T-houding, met kleuren en botgewichten in de UV-lagen; '_lo' = voor veraf
  acc__<naam>      los accessoire dat met een figuur meebuigt (cape, berenmuts, helm, koker ...)
  <node>__<deel>   star meshdeel aan één bot, bijv. head__egg_duck, tool__rod_a. 'Tint' = wit, kleur uit de game
  animaties        NLA-tracks op de armature, één glTF-animatie per clip (idle, walk, chop, ...).
                   Gevechtsclips staan in combat.glb (zelfde skelet, tools/blender/models/combat.py).

De game tekent per figuur één InstancedMesh met eigen buiging in de shader (js/settler-glb.js), dus het aantal
draw calls hangt niet af van het aantal bewoners.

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
import ve_kaykit  # noqa: E402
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


# ------------------------------------------------------------------ eigen onderdelen
make_rig()
P = []

def mustache(scale=1.0):
    for sx in (-1, 1):
        blob(0.014 * scale, "Tint", (sx * 0.014 * scale, HC - 0.018, fz(sx * 0.014 * scale, HC - 0.018, 0.003)), scale=(1.6, 0.6, 0.7), sub=1)
        blob(0.006 * scale, "Tint", (sx * 0.036 * scale, HC - 0.01 * scale, fz(min(sx * 0.036 * scale, 0.05), HC - 0.01, -0.002)), sub=1)


# easter egg: veel te grote snor
P.append(part("head", "egg_bigmustache", lambda: mustache(2.1)))
# easter egg: gevlochten baard met strikje
P.append(part("head", "egg_braid", lambda: (blob(0.046, "Tint", (0, HC - 0.04, 0.03), scale=(1.1, 0.9, 0.7), sub=2), mustache(),
                                             *[blob(0.013, "Tint", (0, HC - 0.085 - k * 0.018, 0.045), sub=1) for k in range(3)],
                                             blob(0.008, "Ribbon", (-0.009, HC - 0.13, 0.048), scale=(1.4, 1, 0.6), sub=0),
                                             blob(0.008, "Ribbon", (0.009, HC - 0.13, 0.048), scale=(1.4, 1, 0.6), sub=0))))

# hoeden per beroep (Tint = tweede beroepskleur)
HT = HC + 0.045     # hoogte hoedrand


def hat_toque(tall=1.0):  # bakker: koksmuts
    cyl(0.044, 0.042, 0.05 * tall, 14, "Tint", pos=(0, HT - 0.012, 0))
    for i in range(6):
        a = i / 6 * 2 * math.pi
        blob(0.027, "Tint", (math.cos(a) * 0.026, HT + 0.04 * tall + 0.01, math.sin(a) * 0.026), sub=1)
    blob(0.03, "Tint", (0, HT + 0.05 * tall + 0.012, 0), sub=1)


HEAD_TOP = 0.378      # bovenkant van het hoofd; js/settler-glb.js (HEAD_TOP) schuift de muts naar de top van elk figuur


def loft(rings, mat, seg=14, p=2.8, close=True):
    """Buis door ringen (y, halve breedte, halve diepte, x, z, achter lager): hoekig-rond, zoals de KayKit-hoofden."""
    bm = bmesh.new()
    loops = []
    for y, a, b, x, z, back in rings:
        vs = []
        for i in range(seg):
            t = 2 * math.pi * i / seg
            c, d = math.cos(t), math.sin(t)
            r = (abs(c) ** p + abs(d) ** p) ** (-1 / p)
            vs.append(bm.verts.new(M3 @ Vector((x + a * r * c, y - back * (1 - d) / 2, z + b * r * d))))
        loops.append(vs)
    for A_, B_ in zip(loops, loops[1:]):
        for i in range(seg):
            k_ = (i + 1) % seg
            bm.faces.new((A_[i], A_[k_], B_[k_], B_[i]))
    if close:
        bm.faces.new(loops[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return new_obj("loft", bm, mat, smooth=True)


def hat_nightcap():      # kerstmuts en slaapmuts: ruim om het hoofd met haar, punt hangt naar achteren
    T = HEAD_TOP
    loft([(T - 0.052, 0.094, 0.097, 0, 0.003, 0.03), (T - 0.022, 0.087, 0.097, 0, 0.003, 0.016), (T + 0.004, 0.074, 0.09, 0, 0.0, 0.006),
          (T + 0.03, 0.052, 0.06, 0.004, -0.012, 0.0), (T + 0.056, 0.032, 0.036, 0.014, -0.034, 0.0), (T + 0.068, 0.016, 0.018, 0.03, -0.064, 0.0)], "Tint")


def hat_caprim():        # rand en kwast apart: die blijven wit, ook als de muts gekleurd wordt
    T = HEAD_TOP
    loft([(T - 0.068, 0.095, 0.098, 0, 0.003, 0.034), (T - 0.064, 0.105, 0.108, 0, 0.003, 0.034), (T - 0.046, 0.105, 0.108, 0, 0.003, 0.03),
          (T - 0.04, 0.092, 0.096, 0, 0.003, 0.028)], "Collar", close=False)
    blob(0.022, "Collar", (0.036, T + 0.062, -0.08), sub=1)


P.append(part("head", "egg_tall_toque", lambda: hat_toque(2.6)))
P.append(part("head", "egg_nightcap", hat_nightcap))
P.append(part("head", "egg_caprim", hat_caprim))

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
    ("head", "egg_frog"): lambda: (blob(0.015, "Frog", (0.0, TOP - 0.004, 0.0), scale=(1.1, 0.8, 1.2), sub=1),
                                    blob(0.004, "Sparkle", (-0.007, TOP + 0.006, 0.012), sub=0), blob(0.004, "Sparkle", (0.007, TOP + 0.006, 0.012), sub=0)),
    ("torso", "egg_teddy"): lambda: (blob(0.013, "Teddy", (0.05, 0.075, 0.062), sub=1), blob(0.01, "Teddy", (0.05, 0.095, 0.064), sub=1),
                                     blob(0.004, "Teddy", (0.044, 0.104, 0.064), sub=0), blob(0.004, "Teddy", (0.056, 0.104, 0.064), sub=0)),
    ("torso", "egg_logo"): lambda: (cyl(0.013, 0.013, 0.004, 10, "LogoR", pos=(-0.026, 0.155, 0.062), rot=(math.pi / 2 - 0.25, 0, 0), smooth=False),
                                    box(0.004, 0.016, 0.003, "Sparkle", pos=(-0.03, 0.155, 0.065), rot=(-0.25, 0, 0), base=False),
                                    blob(0.0055, "Sparkle", (-0.025, 0.16, 0.065), scale=(1, 0.8, 0.4), sub=0),
                                    blob(0.0055, "Sparkle", (-0.025, 0.15, 0.065), scale=(1, 0.8, 0.4), sub=0)),
    ("torso", "egg_lantern"): lambda: (box(0.014, 0.022, 0.014, "Lantern", pos=(-0.084, 0.07, 0.02), bevel=0.002),
                                       cyl(0.009, 0.009, 0.004, 6, "Iron", pos=(-0.084, 0.092, 0.02))),
    ("torso", "egg_horseshoe"): lambda: half_tube((0.082, 0.085, 0.02), (0, 0, 1), (0, -1, 0), 0.014, 0.006, "Horse", seg=8),
    ("torso", "egg_apple"): lambda: (blob(0.014, "Apple", (-0.08, 0.088, 0.03), sub=1), blob(0.004, "LeekG", (-0.08, 0.104, 0.03), sub=0)),
    ("torso", "egg_cheese"): lambda: cyl(0.0, 0.02, 0.016, 3, "Cheese", pos=(0.084, 0.08, 0.026), rot=(0, 0.4, 0), smooth=False),
    ("torso", "egg_leek"): lambda: (box(0.06, 0.06, 0.03, "Sack", pos=(0, 0.11, -0.095), bevel=0.01, smooth=True),
                                    cyl(0.008, 0.008, 0.08, 8, "Leek", pos=(0.015, 0.15, -0.099)),
                                    cyl(0.0, 0.014, 0.04, 6, "LeekG", pos=(0.015, 0.225, -0.099), cap=False)),
    ("legR", "egg_patch"): lambda: box(0.024, 0.022, 0.006, "Patch", pos=(NODES["shinR"][1][0], 0.044, 0.036), bevel=0.002),
    ("shinR", "sock"): lambda: cyl(0.031, 0.031, 0.012, 12, "Tint", pos=(NODES["shinR"][1][0], 0.03, 0.0), cap=False),
}
for (node, name), fn in EGGS.items():
    P.append(part(node, name, fn))

# de KayKit-hoofden zijn groter en ronder dan onze oude: delen aan het hoofd meegroeien vanuit het midden
HEAD_FIT = Matrix.Translation(M3 @ Vector((0, HC, 0))) @ Matrix.Diagonal((1.22, 1.22, 1.22, 1)) @ Matrix.Translation(M3 @ Vector((0, -HC, 0)))
for o_ in P:
    if o_.name.startswith("head__") and "cap" not in o_.name.split("__")[1]:   # de muts is al op maat
        o_.data.transform(HEAD_FIT)

# ------------------------------------------------------------------ schilden (linkerhand, voorkant naar +z)
SX, SY, SZ = NODES["toolL"][1][0] - 0.004, NODES["toolL"][1][1] + 0.004, 0.03


def shield_round():      # rond schild in de kleur van het soldatentype of de speler, aan de linkerhand
    x, y, z = SX, SY, SZ
    cyl(0.056, 0.056, 0.012, 14, "Tint", pos=(x, y, z), rot=(math.pi / 2, 0, 0), center=True, smooth=False)
    cyl(0.058, 0.058, 0.008, 14, "SteelD", pos=(x, y, z - 0.004), rot=(math.pi / 2, 0, 0), center=True, smooth=False, cap=False)
    cyl(0.017, 0.017, 0.012, 8, "BannerG", pos=(x, y, z + 0.006), rot=(math.pi / 2, 0, 0), center=True, smooth=False)
    for a in (0.0, math.pi / 2):
        box(0.1, 0.008, 0.004, "BannerG", pos=(x, y, z + 0.007), rot=(0, 0, a), base=False)


def shield_kite():       # speervechter: langwerpig ruitschild, punt naar beneden
    x, y, z = SX, SY - 0.01, SZ
    prism([(-0.045, 0.03), (0.045, 0.03), (0.04, -0.02), (0.0, -0.085), (-0.04, -0.02)], 0.012, "ShieldW", pos=(x, y + 0.03, z), axis="z")
    prism([(-0.035, 0.025), (0.035, 0.025), (0.031, -0.018), (0.0, -0.072), (-0.031, -0.018)], 0.014, "Tint", pos=(x, y + 0.03, z + 0.001), axis="z")
    box(0.012, 0.09, 0.006, "Fletch", pos=(x, y - 0.05, z + 0.009))


P.append(part("toolL", "shield_round", shield_round))
P.append(part("toolL", "shield_kite", shield_kite))
# ------------------------------------------------------------------ visser: hengel
# De hengel zit aan de 'tool'-node (rechterhand) en bestaat uit drie delen die de game laat doorbuigen.
ROD_J1, ROD_J2 = 0.2, 0.38          # scharnieren van de hengel (lengte vanaf de rechterhand, langs tool-y)
TX, TY, TZ = NODES["tool"][1]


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
    (0.3, {"armR": k(rx=-2.0, rz=0.32), "tool": k(rx=-0.35), "torso": k(rx=-0.1, ry=-0.12), "head": k(rx=0.0, ry=0.1),
           "legR": k(rx=-0.05, rz=0.04), "legL": k(rx=0.25, rz=-0.04), "hips": k(dy=-0.002), "armL": k(rx=-0.5, rz=-0.15)}),
    (0.42, {"armR": k(rx=-2.05, rz=0.32), "tool": k(rx=-0.4)}),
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
    (0.4, {"armR": k(rx=-2.1, rz=0.25), "tool": k(rx=0.12), "torso": k(rx=-0.04, ry=0.1), "head": k(rx=0.24, ry=0.3),
           "armL": k(rx=-1.25, rz=0.2), "legR": k(rx=-0.12, rz=0.04), "legL": k(rx=0.1, rz=-0.04), "hips": k(dy=-0.003)}),
    (1.0, {"armR": k(rx=-2.0, rz=0.25), "tool": k(rx=0.18), "torso": k(rx=0.02, ry=0.12), "head": k(rx=0.2, ry=0.34),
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


# zager (js/sawmill-fx.js): t = 0 arm achter (eind van de trek), t = 0,5 arm voor (eind van de duw)
SAW0 = {"armR": k(rx=-0.38, rz=0.12), "tool": k(rx=1.5), "armL": k(rx=-0.85, rz=-0.32), "torso": k(rx=0.16, ry=0.1),
        "head": k(rx=0.22, ry=-0.1), "hips": k(dy=-0.006), "legR": k(rx=-0.3), "legL": k(rx=0.22)}
clip("saw", 20, [
    (0.0, dict(SAW0)),
    (0.5, {"armR": k(rx=-1.3, rz=0.05), "tool": k(rx=1.95), "armL": k(rx=-0.85, rz=-0.32), "torso": k(rx=0.27, ry=-0.04),
           "head": k(rx=0.26, ry=-0.06), "hips": k(dy=-0.01), "legR": k(rx=-0.34), "legL": k(rx=0.26)}),
    (1.0, dict(SAW0)),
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


# eigen delen star aan hun bot; clips als NLA-tracks, afgewerkt met ellebogen en knieën; KayKit-clips en -figuren erbij
ve_rig.bind_rigid(ARM, [o for o in bpy.data.objects if o.type == "MESH" and "__" in o.name])
ve_rig.bake_clips(ARM, fps=FPS)
KK = ve_kaykit.KayKit()
ve_kaykit.finish_clips(ARM, CLIPS, KK)
KK.clear()
FIG = ve_kaykit.figures()

# ------------------------------------------------------------------ statistiek + export
tri = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in P + FIG}
print("VE-SETTLER parts=%d clips=%d" % (len(P), len(CLIPS)))

size = ve_rig.export_rig_glb(args.out, {"export_texcoords": True, "export_optimize_animation_size": True})
ve.save_blend(args.out)
size = os.path.getsize(args.out)
print(f"VE-BLENDER-OK {args.out} tris={sum(tri.values())} bytes={size}")
