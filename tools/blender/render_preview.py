"""Village Empire — preview-afbeelding van een GLB (of één node daaruit) renderen met Blender.

Gebruik:
  blender --background --factory-startup --python tools/blender/render_preview.py -- \
      --glb public/models/items.glb --nodes item_arquebus,item_cannon --out docs/previews/arquebus.png [--size 640]

Zonder --nodes: het hele bestand. Meerdere nodes worden naast elkaar gezet. Kleuren komen uit de vertex-kleuren
(COLOR_0) of het materiaal, zoals in de game. Camera schuin van boven (zoals de spelcamera), zachte zon.
"""
import argparse
import math
import sys

import bpy
from mathutils import Vector


def args():
    p = argparse.ArgumentParser()
    p.add_argument("--glb", required=True)
    p.add_argument("--nodes", default="")
    p.add_argument("--out", required=True)
    p.add_argument("--size", type=int, default=640)
    p.add_argument("--yaw", type=float, default=35.0)
    p.add_argument("--pitch", type=float, default=32.0)
    p.add_argument("--cannon", action="store_true", help="cannon.glb in elkaar zetten zoals in de game")
    return p.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])


a = args()
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a.glb)
want = [n for n in a.nodes.split(",") if n]
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
if a.cannon:
    # zoals js/cannon.js: twee wielen op (±0,115; 0,11; 0), loop op (0; 0,165; 0). Blender: Z = game-Y
    O = {o.name: o for o in meshes}
    w = O["cannon_wheel"]
    w2 = w.copy()
    bpy.context.scene.collection.objects.link(w2)
    w.location = (0.115, 0, 0.11)
    w2.location = (-0.115, 0, 0.11)
    O["cannon_barrel"].location = (0, 0, 0.165)
    bpy.context.view_layer.update()
    meshes.append(w2)
elif want:
    keep = []
    for o in meshes:
        if o.name in want or any(o.name.startswith(w + ".") or (o.parent and o.parent.name in want) for w in want):
            keep.append(o)
    for o in meshes:
        if o not in keep:
            bpy.data.objects.remove(o, do_unlink=True)
    meshes = sorted(keep, key=lambda o: want.index(o.name) if o.name in want else 99)
    # naast elkaar zetten (langs X), elk met de onderkant op de grond
    x = 0.0
    for o in meshes:
        o.parent = None
        bpy.context.view_layer.update()
        bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
        mn = Vector((min(v.x for v in bb), min(v.y for v in bb), min(v.z for v in bb)))
        mx = Vector((max(v.x for v in bb), max(v.y for v in bb), max(v.z for v in bb)))
        o.location += Vector((x - mn.x, -(mn.y + mx.y) / 2, -mn.z))
        x += (mx.x - mn.x) + 0.05
        bpy.context.view_layer.update()

# vertex-kleur in het materiaal tonen (de game kleurt met COLOR_0)
for o in meshes:
    me = o.data
    if not me.color_attributes:
        continue
    name = me.color_attributes[0].name
    m = bpy.data.materials.new("Prev_" + o.name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    attr = nt.nodes.new("ShaderNodeVertexColor")
    attr.layer_name = name
    nt.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.85
    me.materials.clear()
    me.materials.append(m)

# kader bepalen
pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
mn = Vector((min(v.x for v in pts), min(v.y for v in pts), min(v.z for v in pts)))
mx = Vector((max(v.x for v in pts), max(v.y for v in pts), max(v.z for v in pts)))
ctr = (mn + mx) / 2
rad = max((mx - mn).length / 2, 0.05)

# grondvlak, licht, camera
bpy.ops.mesh.primitive_plane_add(size=rad * 12, location=(ctr.x, ctr.y, mn.z - 0.0005))
g = bpy.context.active_object
gm = bpy.data.materials.new("Ground")
gm.use_nodes = True
gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.42, 0.55, 0.28, 1)
g.data.materials.append(gm)
sun = bpy.data.lights.new("Sun", "SUN")
sun.energy = 3.2
sun.angle = math.radians(8)
so = bpy.data.objects.new("Sun", sun)
so.rotation_euler = (math.radians(50), math.radians(10), math.radians(30))
bpy.context.scene.collection.objects.link(so)
w = bpy.data.worlds.new("W")
w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.78, 0.86, 0.95, 1)
w.node_tree.nodes["Background"].inputs[1].default_value = 0.9
bpy.context.scene.world = w

cam = bpy.data.cameras.new("Cam")
cam.lens = 50
co = bpy.data.objects.new("Cam", cam)
bpy.context.scene.collection.objects.link(co)
yaw, pitch = math.radians(a.yaw), math.radians(a.pitch)
dist = rad / math.tan(cam.angle / 2) * 0.95
d = Vector((math.sin(yaw) * math.cos(pitch), -math.cos(yaw) * math.cos(pitch), math.sin(pitch)))
co.location = ctr + d * dist
co.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
cam.clip_start = dist / 100
cam.clip_end = dist * 10
bpy.context.scene.camera = co

sc = bpy.context.scene
for eng in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
    try:
        sc.render.engine = eng
        break
    except TypeError:
        continue
sc.render.resolution_x = sc.render.resolution_y = a.size
sc.render.film_transparent = False
sc.view_settings.view_transform = "Standard"
sc.render.filepath = a.out
bpy.ops.render.render(write_still=True)
print("VE-PREVIEW", a.out, [o.name for o in meshes])
