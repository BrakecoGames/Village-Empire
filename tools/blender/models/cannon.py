"""Village Empire — veldkanon (cannon.glb), late 15e eeuw.

Een bronzen loop op een houten affuit met twee spaakwielen en een lange staart die op de grond rust
(zoals de Bourgondische veldkanonnen rond 1470-1480). Losse nodes, zodat de game ze kan bewegen:
  cannon_carriage  affuit: staart, twee wangen, as en ijzerbeslag. Oorsprong op de grond onder de as.
  cannon_wheel     één spaakwiel (de game zet er twee neer). Oorsprong in de naaf, as langs X.
  cannon_barrel    de loop. Oorsprong in het draaipunt (de tappen), monding naar +Z (vooruit).
Plaats in de game: wielen op (±WHEEL_X, WHEEL_R, 0), loop op (0, PIVOT_Y, 0) (zie js/cannon.js).
Maten in tegels; een dorpeling is ongeveer 0,4 hoog.

Bouwen: npm run models -- cannon
"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib"))
import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Matrix  # noqa: E402
import ve_blender as ve  # noqa: E402
from ve_parts import *  # noqa: E402,F401,F403
from ve_parts import LEVEL  # noqa: E402

args = ve.parse_args()
ve.reset_scene()
setup(seed=8821, extra_palette={
    "Oak": (0x8A5A34, 0.05), "OakD": (0x6A4226, 0.05), "OakL": (0xA8744A, 0.04),
    "Iron": (0x5E646A, 0.03), "IronL": (0x80878E, 0.02),
    "Bronze": (0xB8863B, 0.03), "BronzeD": (0x946A2C, 0.03), "BronzeL": (0xD8A85A, 0.02), "Bore": (0x2A2A2E, 0.0),
})
WHEEL_R, WHEEL_X, PIVOT_Y = 0.11, 0.115, 0.165
NODES = []


def finish(name):
    objs = list(LEVEL)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = obj.data.name = name
    obj.data.transform(obj.matrix_world)
    obj.matrix_world = Matrix.Identity(4)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.00005)
    bm.to_mesh(obj.data)
    bm.free()
    LEVEL.clear()
    NODES.append((obj, ve.triangle_count([obj])))


def carriage():
    # staart: zware eiken balk van onder de as schuin naar achteren, tot op de grond
    tail_len = 0.5
    ang = math.atan2(WHEEL_R - 0.02, tail_len)
    box(0.07, 0.045, tail_len, "Oak", pos=(0, WHEEL_R - 0.03 - tail_len / 2 * math.sin(ang) - 0.02, -tail_len / 2 + 0.03),
        rot=(-ang, 0, 0), bevel=0.004)
    box(0.074, 0.012, 0.03, "Iron", pos=(0, 0.005, -tail_len + 0.04), rot=(-ang, 0, 0))                # ijzeren sleepschoen
    cyl(0.008, 0.008, 0.11, 6, "IronL", pos=(-0.055, 0.03, -tail_len + 0.08), rot=(0, 0, -math.pi / 2), smooth=False)  # handgreep
    # twee wangen naast de loop, met een uitsparing voor de tappen
    for s in (-1, 1):
        box(0.022, 0.07, 0.24, "OakD", pos=(s * 0.05, WHEEL_R - 0.03, -0.03), rot=(-0.12, 0, 0), bevel=0.003)
        box(0.026, 0.012, 0.03, "Iron", pos=(s * 0.05, PIVOT_Y - 0.012, 0.0))                       # tapbed
        box(0.024, 0.008, 0.2, "Iron", pos=(s * 0.05, WHEEL_R + 0.035, -0.04), rot=(-0.12, 0, 0))    # beslag
    box(0.08, 0.03, 0.04, "OakL", pos=(0, WHEEL_R - 0.02, 0.07))                                       # dwarsregel voor
    box(0.08, 0.025, 0.035, "OakL", pos=(0, WHEEL_R + 0.0, -0.14))                                     # stelblok (richten)
    # as
    cyl(0.014, 0.014, 2 * WHEEL_X + 0.03, 8, "Iron", pos=(-(WHEEL_X + 0.015), WHEEL_R, 0), rot=(0, 0, -math.pi / 2), smooth=False)
    box(2 * WHEEL_X - 0.04, 0.03, 0.035, "Oak", pos=(0, WHEEL_R - 0.015, 0))                            # asblok
    finish("cannon_carriage")


def wheel():
    # spaakwiel in het YZ-vlak (as langs X): velgen, ijzeren band, acht spaken, naaf
    n = 12
    for i in range(n):
        a = i * 2 * math.pi / n + math.pi / n
        seg = 2 * WHEEL_R * math.sin(math.pi / n) * 1.04
        y, z = math.cos(a) * (WHEEL_R - 0.011), math.sin(a) * (WHEEL_R - 0.011)
        box(0.022, 0.02, seg, "OakD", pos=(0, y - 0.01, z), rot=(a, 0, 0))                                  # velg
        y2, z2 = math.cos(a) * (WHEEL_R - 0.0015), math.sin(a) * (WHEEL_R - 0.0015)
        box(0.024, 0.004, seg * 1.04, "Iron", pos=(0, y2 - 0.002, z2), rot=(a, 0, 0))                      # band
    for i in range(8):
        a = i * math.pi / 4
        box(0.012, WHEEL_R - 0.02, 0.012, "Oak", pos=(0, 0, 0), rot=(a, 0, 0))                             # spaak
    cyl(0.026, 0.026, 0.05, 10, "OakL", pos=(0, 0, 0), rot=(0, 0, -math.pi / 2), smooth=False, center=True)   # naaf
    cyl(0.017, 0.017, 0.056, 8, "Iron", pos=(0, 0, 0), rot=(0, 0, -math.pi / 2), smooth=False, center=True)
    finish("cannon_wheel")


def barrel():
    # bronzen loop langs +Z, draaipunt (tappen) in de oorsprong
    L0, L1 = -0.14, 0.27
    cyl(0.046, 0.05, 0.12, 12, "Bronze", pos=(0, 0, L0), rot=(math.pi / 2, 0, 0), smooth=False)           # kamer
    cyl(0.036, 0.044, L1 - L0 - 0.14, 12, "Bronze", pos=(0, 0, L0 + 0.12), rot=(math.pi / 2, 0, 0), smooth=False)
    cyl(0.043, 0.043, 0.024, 12, "BronzeL", pos=(0, 0, L1 - 0.024), rot=(math.pi / 2, 0, 0), smooth=False)     # mondingslip
    for z, r in ((L0 + 0.01, 0.054), (L0 + 0.115, 0.05), (0.06, 0.044), (0.16, 0.041)):
        cyl(r, r, 0.014, 12, "BronzeD", pos=(0, 0, z), rot=(math.pi / 2, 0, 0), smooth=False)               # ringen
    cyl(0.03, 0.05, 0.022, 12, "BronzeD", pos=(0, 0, L0), rot=(-math.pi / 2, 0, 0), smooth=False)           # bodem
    blob(0.02, "BronzeL", (0, 0, L0 - 0.034), sub=1, smooth=False)                                          # knop
    for s in (-1, 1):
        cyl(0.013, 0.013, 0.03, 8, "BronzeD", pos=(0, 0, 0), rot=(0, 0, -s * math.pi / 2), smooth=False)   # tappen
    box(0.012, 0.01, 0.02, "BronzeD", pos=(0, 0.046, L0 + 0.06))                                            # zundgat
    cyl(0.022, 0.022, 0.003, 10, "Bore", pos=(0, 0, L1 + 0.0005), rot=(math.pi / 2, 0, 0), smooth=False)   # boring
    finish("cannon_barrel")


carriage()
wheel()
barrel()
for obj, tris in NODES:
    print(f"VE-BLENDER-ITEM {obj.name} tris={tris}")
ve.export_glb(args.out, budget=3000)
ve.save_blend(args.out)
