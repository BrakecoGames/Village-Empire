"""Village Empire — het varken voor de Pig Farm, in drie losse delen zodat de game het laat lopen.

Nodes: pig_body (oorsprong op de grond), pig_head en pig_leg (oorsprong op hun draaipunt), plus lege nodes
pig_at_head, pig_at_legFL/FR/BL/BR met de plek van die draaipunten. De game tekent alle varkens van alle
boerderijen met één InstancedMesh per deel (3 draw calls, js/pigfarm-fx.js); één poot dient vier keer.
Bouwen: npm run models -- pigs"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib"))
import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
import ve_blender as ve  # noqa: E402
from ve_parts import *  # noqa: E402,F401,F403
from ve_parts import LEVEL, M3, place  # noqa: E402
import ve_pig  # noqa: E402

args = ve.parse_args()
ve.reset_scene()
setup(seed=8101, extra_palette=ve_pig.PIG_PALETTE)


def part(name, fn, pivot):
    LEVEL.clear()
    fn()
    objs = list(LEVEL)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.data.transform(Matrix.Translation(-(M3 @ Vector(pivot))) @ obj.matrix_world)
    obj.matrix_world = Matrix.Identity(4)
    obj.name = obj.data.name = name
    print(f"VE-BLENDER-PART {name} tris={ve.triangle_count([obj])}")
    LEVEL.clear()


part("pig_body", ve_pig.body, (0, 0, 0))
part("pig_head", ve_pig.head, ve_pig.AT["head"])
part("pig_leg", lambda: ve_pig.leg(ve_pig.AT["legFL"]), ve_pig.AT["legFL"])
for k, p in ve_pig.AT.items():
    e = bpy.data.objects.new("pig_at_" + k, None)
    bpy.context.collection.objects.link(e)
    place(e, p)
ve.export_glb(args.out, budget=1200)
