"""Village Empire — gedeeld skelet voor dorpelingen en soldaten (Blender-armature).

Eén armature 'Armature_ve' met botten 'rig_<naam>' (root, hips, legR/L, shinR/L, footR/L, torso, head, armR/L, foreR/L, tool, toolL, carry).
Elk bot wijst in rust recht omhoog met roll 0: de lokale assen van een bot zijn dan precies de game-assen
(x opzij, y omhoog, z naar voren) en in glTF heeft elk bot een rustrotatie van nul. Daardoor betekenen
rotaties in de clips hetzelfde als voorheen bij de lege nodes, en kan de game de clips direct sampelen.

Meshdelen '<node>__<naam>' worden star gebonden: één vertex group 'rig_<node>' met gewicht 1 en een
Armature-modifier (skin in glTF met inverse bind-matrices). De game plaatst elk deel als instance aan zijn bot.

Clips: clip(naam, frames, keys) met keys = [(t 0..1, {bot: dict(rx, ry, rz in game-assen, dy = extra hoogte)})].
bake_clips() zet elke clip als NLA-track op de armature; export met export_animation_mode="NLA_TRACKS" geeft
één glTF-animatie per clip. settler.glb (werk/lopen) en combat.glb (gevechten) delen zo hetzelfde skelet.
"""
import bpy
from mathutils import Vector

from ve_parts import M3

# Maten van de KayKit-figuren (Rig_Medium) x U; armen in rust schuin omlaag (ARM_REF rad van het lood).
# De figuren zelf staan in T-houding: js/settler-glb.js rekent met dezelfde ARM_REF en ARM_T.
U = 0.155
ARM_REF = 0.5
NODES = {   # naam: (ouder, wereldpositie in rust, game-coördinaten)
    "root": (None, (0, 0, 0)),
    "hips": ("root", (0, 0.063, 0)),
    "legR": ("hips", (0.0265, 0.0805, 0)), "legL": ("hips", (-0.0265, 0.0805, 0)),
    "shinR": ("legR", (0.0265, 0.0453, 0.0012)), "shinL": ("legL", (-0.0265, 0.0453, 0.0012)),
    "footR": ("shinR", (0.0265, 0.0225, -0.003)), "footL": ("shinL", (-0.0265, 0.0225, -0.003)),
    "torso": ("hips", (0, 0.0927, 0)),
    "head": ("torso", (0, 0.1924, 0)),
    "armR": ("torso", (0.0329, 0.1716, 0)), "armL": ("torso", (-0.0329, 0.1716, 0)),
    "foreR": ("armR", (0.0509, 0.1387, 0)), "foreL": ("armL", (-0.0509, 0.1387, 0)),
    "tool": ("foreR", (0.0748, 0.076, 0)),
    "toolL": ("foreL", (-0.0748, 0.076, 0)),            # linkerhand: boog, tweede dolk, schild-parade
    "carry": ("torso", (0, 0.128, 0.098)),
}
BONE_LEN = 0.03


def make_armature(name="Armature_ve"):
    """Armature met alle botten in rust (rechtop, roll 0). Geeft het armature-object terug."""
    data = bpy.data.armatures.new(name)
    arm = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = {}
    for n, (parent, pos) in NODES.items():
        b = data.edit_bones.new("rig_" + n)
        h = M3 @ Vector(pos)
        b.head = h
        b.tail = h + Vector((0, 0, BONE_LEN))          # blender +Z = game +Y (omhoog)
        b.roll = 0.0
        if parent:
            b.parent = eb[parent]
            b.use_connect = False
        eb[n] = b
    bpy.ops.object.mode_set(mode="OBJECT")
    for pb in arm.pose.bones:
        pb.rotation_mode = "XZY"                         # R = Ry · Rz · Rx (zelfde volgorde als de oude nodes)
    return arm


def bind_rigid(arm, objs):
    """Elk deel star aan zijn bot: vertex group met gewicht 1 + Armature-modifier, ouder = armature."""
    for o in objs:
        node = o.name.split("__")[0]
        vg = o.vertex_groups.new(name="rig_" + node)
        vg.add(list(range(len(o.data.vertices))), 1.0, "REPLACE")
        mod = o.modifiers.new("Armature", "ARMATURE")
        mod.object = arm
        o.parent = arm


CLIPS = {}


def clip(name, frames, keys):
    """'tool' en 'toolL' worden opgegeven als hoek t.o.v. het LICHAAM (0 = rechtop in de hand); omdat de
    handbotten aan de arm hangen, trekken we hier de armhoek eraf."""
    for _, d in keys:
        if "tool" in d and "armR" in d:
            d["tool"] = dict(d["tool"], rx=d["tool"].get("rx", 0.0) - d["armR"].get("rx", 0.0))
        if "toolL" in d and "armL" in d:
            d["toolL"] = dict(d["toolL"], rx=d["toolL"].get("rx", 0.0) - d["armL"].get("rx", 0.0))
    CLIPS[name] = (frames, keys)


def k(**kw):
    return kw


def bake_clips(arm, clips=None, fps=24):
    """Elke clip als één action (alle botten) in een eigen NLA-track op de armature.
    Niet-genoemde botten blijven in rust; tussen keys lineair (cyclisch: t = 1 == t = 0)."""
    clips = CLIPS if clips is None else clips
    arm.animation_data_create()
    for cname, (frames, keys) in clips.items():
        act = bpy.data.actions.new(cname)
        arm.animation_data.action = act
        for pb in arm.pose.bones:
            n = pb.name[4:]
            pts = [(t, d[n]) for t, d in keys if n in d]
            if not pts:
                pts = [(0.0, {}), (1.0, {})]
            for t, v in pts:
                f = round(t * frames)
                pb.rotation_euler = (v.get("rx", 0.0), v.get("ry", 0.0), v.get("rz", 0.0))
                pb.location = (0.0, v.get("dy", 0.0), 0.0)        # bot-y = game-y
                pb.keyframe_insert("rotation_euler", frame=f)
                pb.keyframe_insert("location", frame=f)
            pb.rotation_euler = (0, 0, 0)
            pb.location = (0, 0, 0)
        tr = arm.animation_data.nla_tracks.new()
        tr.name = cname
        tr.strips.new(cname, 0, act)
        arm.animation_data.action = None
    bpy.context.scene.render.fps = fps


def export_rig_glb(path, extra=None):
    """glTF-export met skins en NLA-tracks (geen modifiers toepassen: dan zou de skin verdwijnen)."""
    import os
    avail = {p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties}
    opts = dict(filepath=os.path.abspath(path), export_format="GLB", use_selection=False, export_apply=False,
                export_yup=True, export_cameras=False, export_lights=False, export_texcoords=False, export_normals=True,
                export_materials="EXPORT", export_animations=True, export_animation_mode="NLA_TRACKS",
                export_skins=True, export_all_influences=False, export_def_bones=False,
                export_rest_position_armature=True, export_force_sampling=True,
                export_draco_mesh_compression_enable=False, export_vertex_color="NONE",
                export_optimize_animation_size=False, export_optimize_animation_keep_anim_armature=True,
                export_optimize_animation_keep_anim_object=True)
    if extra:
        opts.update(extra)
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    bpy.ops.export_scene.gltf(**{k_: v_ for k_, v_ in opts.items() if k_ in avail or k_ == "filepath"})
    return os.path.getsize(path)
