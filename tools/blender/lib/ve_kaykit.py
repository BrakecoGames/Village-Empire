"""Village Empire — KayKit-figuren (Kay Lousberg, CC0) op het gedeelde skelet van ve_rig.py.

Bron: 'KayKit Adventurers 2.0 FREE' en 'KayKit Character Animations 1.1', als zip in
'03. Bronmateriaal/Poppetjes/<pakket>/pack.zip' (niet in git; zie vendor/LICENSES.txt voor de links).

figures()        zes figuren plus losse accessoires (cape, hoeden, helm ...) in T-houding, dichtbij en veraf ('_lo').
                 Kleuren komen uit het KayKit-palet en staan per hoekpunt in de UV-lagen, omdat de game geen
                 texturen gebruikt: uv0 = (r, g), uv1 = (b, stof), uv2 = (bot0 + 32 * bot1, gewicht van bot0).
                 stof = 1: grijstint die de game met de beroeps- of spelerskleur vermenigvuldigt.
finish_clips()   eigen clips (hoeken uit ve_rig.clip) afmaken met ellebogen, knieën en voeten op de grond.
kaykit_clips()   KayKit-animaties overzetten: rotaties t.o.v. onze rusthouding, gespiegeld (onze R-kant is +x).
"""
import math
import os
import tempfile
import zipfile

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

import ve_rig
from ve_parts import M3

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.environ.get("VE_KAYKIT") or os.path.normpath(os.path.join(HERE, "..", "..", "..", "..", "03. Bronmateriaal", "Poppetjes"))
U = ve_rig.U
NAMES = list(ve_rig.NODES)
REST = {n: Vector(p) for n, (_, p) in ve_rig.NODES.items()}
PAR = {n: p for n, (p, _) in ve_rig.NODES.items()}
M3T = M3.transposed()
I3 = Matrix.Identity(3)
MIR = Matrix.Diagonal((-1, 1, 1))


def unpack(pack, wanted):
    """Haalt de gevraagde bestanden uit een pakket naar een tijdelijke map; geeft {naam: pad}."""
    z = os.path.join(SRC, pack, "pack.zip")
    if not os.path.exists(z):
        raise SystemExit(f"KayKit-pakket ontbreekt: {z} (zie vendor/LICENSES.txt voor de downloadpagina)")
    out, d = {}, tempfile.mkdtemp(prefix="ve_kaykit_")
    with zipfile.ZipFile(z) as f:
        for n in f.namelist():
            base = os.path.basename(n)
            if base in wanted and base not in out:
                out[base] = os.path.join(d, base)
                with open(out[base], "wb") as g:
                    g.write(f.read(n))
    miss = set(wanted) - set(out)
    if miss:
        raise SystemExit(f"niet gevonden in {pack}: {miss}")
    return out


# ------------------------------------------------------------------ figuren
BONE = {"root": "hips", "hips": "hips", "spine": "torso", "chest": "torso", "head": "head"}
for _s, _o in (("l", "R"), ("r", "L")):          # KayKit links = +x = onze R-kant
    BONE.update({f"upperarm.{_s}": "arm" + _o, f"lowerarm.{_s}": "fore" + _o, f"wrist.{_s}": "fore" + _o, f"hand.{_s}": "fore" + _o,
                 f"handslot.{_s}": "fore" + _o, f"upperleg.{_s}": "leg" + _o, f"lowerleg.{_s}": "shin" + _o, f"foot.{_s}": "foot" + _o,
                 f"toes.{_s}": "foot" + _o})
# stof per figuur: palet-vakken (kolom 0..7, rij 0..3) die de beroepskleur krijgen
FIGS = {
    "Barbarian": dict(cloth={(7, 0), (6, 0)}, acc={"BearHat": "bearhat"}, plain={"BearHat"}),
    "Knight": dict(cloth={(0, 1)}, acc={"Helmet": "helmet", "HelmetVisor": "visor"}),
    "Mage": dict(cloth={(0, 1), (7, 1)}, acc={"Hat": "magehat"}, acc_cloth={"Hat": {(1, 1)}}, skip={"LegLeft", "LegRight"}),
    "Ranger": dict(cloth={(0, 1)}, acc={"Quiver": "quiver"}),
    "Rogue": dict(cloth={(0, 1), (1, 1)}, acc={}),
    "Rogue_Hooded": dict(cloth={(0, 1), (1, 1)}, acc={"Mask": "mask"}),
}
NEAR, FAR = 2300, 700


def _tris(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


def _bake(objs, name, target, px, cloths):
    """Kopieën samenvoegen, vereenvoudigen, palet- en botgegevens in UV-lagen zetten."""
    cps = []
    for o, cloth in zip(objs, cloths):
        c = o.copy()
        c.data = o.data.copy()
        bpy.context.collection.objects.link(c)
        c.modifiers.clear()
        c.parent = None
        c.matrix_world = Matrix.Identity(4)
        c.data.transform(o.matrix_world)
        at = c.data.attributes.new("cl", "INT", "FACE")
        uv = c.data.uv_layers.active.data
        for p in c.data.polygons:
            u = sum(uv[i].uv[0] for i in p.loop_indices) / p.loop_total
            v = 1 - sum(uv[i].uv[1] for i in p.loop_indices) / p.loop_total
            at.data[p.index].value = 1 if (int(u * 8), int(v * 4)) in cloth else 0
        cps.append(c)
    bpy.ops.object.select_all(action="DESELECT")
    for c in cps:
        c.select_set(True)
    bpy.context.view_layer.objects.active = cps[0]
    if len(cps) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
    bm.to_mesh(o.data)
    bm.free()
    n0 = _tris(o)
    if n0 > target:
        m = o.modifiers.new("d", "DECIMATE")
        m.ratio = target / n0
        m.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier="d")
    me = o.data
    h, w = px.shape[:2]
    src = me.uv_layers.active
    cl = me.attributes["cl"].data
    pal = []
    for p in me.polygons:
        us = [tuple(src.data[i].uv) for i in p.loop_indices]
        cu = int(min(7, sum(x[0] for x in us) / len(us) * 8))
        cv = int(min(3, (1 - sum(x[1] for x in us) / len(us)) * 4))
        # stof: helderheid t.o.v. het midden van het vak, zodat de schaduwverloop van KayKit blijft
        mid = px[int((1 - (cv + 0.42) / 4) * h), int((cu + 0.5) / 8 * w)][:3].mean()
        for i, (u, v) in zip(p.loop_indices, us):
            v = min(max(1 - v, cv / 4 + 0.004), (cv + 1) / 4 - 0.004)
            col = px[int((1 - v) * h), int((cu + 0.5) / 8 * w)][:3]
            if cl[p.index].value:
                g = float(min(1.25, max(0.45, 0.12 + 0.88 * col.mean() / mid)))
                pal.append((i, (g, g, g), 1.0))
            else:
                pal.append((i, tuple(float(x) for x in col), 0.0))
    # gewichten: twee botten per hoekpunt
    gn = {g.index: BONE.get(g.name) for g in o.vertex_groups}
    vw = []
    for v in me.vertices:
        t = {}
        for g in v.groups:
            b = gn.get(g.group)
            if b:
                t[b] = t.get(b, 0) + g.weight
        top = sorted(t.items(), key=lambda kv: -kv[1])[:2] or [("torso", 1.0)]
        if len(top) == 1:
            top.append((top[0][0], 0.0))
        s = top[0][1] + top[1][1]
        vw.append((NAMES.index(top[0][0]) + 32 * NAMES.index(top[1][0]), top[0][1] / s))
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    a, b, c = (me.uv_layers.new(name=n) for n in ("c0", "c1", "b"))
    for i, col, cloth in pal:
        a.data[i].uv = (col[0], 1 - col[1])
        b.data[i].uv = (col[2], 1 - cloth)
    for l in me.loops:
        c.data[l.index].uv = (vw[l.vertex_index][0], 1 - vw[l.vertex_index][1])
    me.materials.clear()
    o.vertex_groups.clear()
    me.transform(Matrix.Scale(U, 4))
    o.name = me.name = name
    return o


def figures():
    out = []
    src = unpack("KayKit Adventurers", [f + ".glb" for f in FIGS])
    for f, d in FIGS.items():
        pre = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=src[f + ".glb"])
        new = [o for o in bpy.data.objects if o not in pre]
        im = next(n.image for o in new if o.type == "MESH" for m in o.data.materials if m for n in m.node_tree.nodes if n.type == "TEX_IMAGE")
        w, h = im.size
        px = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)
        body, acc = [], []
        for o in new:
            if o.type != "MESH" or not o.vertex_groups:
                continue
            part = o.name.split(".")[0].split("_")[-1]
            (acc if part in d["acc"] else body).append((part, o))
        body.sort(key=lambda x: x[0])
        cl = [{(0, 1), (1, 1), (2, 1)} if p == "Cape" else set() if p in d.get("skip", ()) or p == "Head" and f != "Rogue_Hooded" else
              set() if f == "Barbarian" and p != "Body" else d["cloth"] for p, _ in body]
        name = "fig__" + f.lower()
        for suf, tg in (("", NEAR), ("_lo", FAR)):
            out.append(_bake([o for _, o in body], name + suf, tg, px, cl))
        for p, o in acc:
            an = d["acc"][p]
            cloth = d.get("acc_cloth", {}).get(p, set() if p in d.get("plain", ()) else d["cloth"])
            for suf, tg in (("", 420), ("_lo", 130)):
                out.append(_bake([o], "acc__" + an + suf, tg, px, [cloth]))
        for o in new:
            bpy.data.objects.remove(o)
    for o in out:
        print("VE-FIG", o.name, _tris(o))
    return out


# ------------------------------------------------------------------ houding: rekenen in game-assen
class Pose:
    """Lokale rotaties per bot plus verplaatsing van de heup; wereldrotaties en -posities op aanvraag."""

    def __init__(self):
        self.r = {n: I3.copy() for n in NAMES}
        self.hip = Vector()

    def world(self):
        R, P = {}, {}
        for n in NAMES:
            p = PAR[n]
            if p is None:
                R[n], P[n] = self.r[n].copy(), REST[n].copy()
                continue
            off = REST[n] - REST[p] + (self.hip if n == "hips" else Vector())
            R[n], P[n] = R[p] @ self.r[n], P[p] + R[p] @ off
        return R, P

    def set_world(self, n, Rw, R):
        self.r[n] = R[PAR[n]].transposed() @ Rw


def _frame(d, n):
    d = d.normalized()
    n = (n - d * n.dot(d)).normalized()
    c = d.cross(n)
    return Matrix((d, n, c)).transposed()


def solve(up, lo, end, side, S, T, pole, pole0):
    """Twee-botten-IK: wereldrotaties voor boven- en onderdeel zodat 'end' op T komt."""
    a, b = REST[lo + side] - REST[up + side], REST[end] - REST[lo + side]
    la, lb = a.length, b.length
    v = T - S
    d = min(max(v.length, abs(la - lb) + 1e-4), (la + lb) * 0.998)
    dr = v.normalized()
    n0 = pole0.cross((REST[end] - REST[up + side]).normalized())
    n1 = pole.cross(dr)
    if n1.length < 1e-4:
        n1 = n0
    n1.normalize()
    ca = (la * la + d * d - lb * lb) / (2 * la * d)
    ang = math.acos(max(-1, min(1, ca)))
    pd = dr.cross(n1)                       # loodrecht op dr, naar de kant van de pool
    if pd.dot(pole) < 0:
        pd = -pd
    K = S + dr * (la * math.cos(ang)) + pd * (la * math.sin(ang))
    E = S + dr * d
    return _frame(K - S, n1) @ _frame(a, n0).transposed(), _frame(E - K, n1) @ _frame(b, n0).transposed()


def arm_ik(ps, side, T):
    R, P = ps.world()
    s = 1 if side == "R" else -1
    pole = R["torso"] @ Vector((0.75 * s, -0.45, -0.55))
    ru, rl = solve("arm", "fore", "tool" if side == "R" else "toolL", side, P["arm" + side], T, pole, Vector((0, 0, -1)))
    ps.set_world("arm" + side, ru, R)
    R, P = ps.world()
    ps.set_world("fore" + side, rl, R)


def leg_ik(ps, side, T, Rf):
    R, P = ps.world()
    ru, rl = solve("leg", "shin", "foot" + side, side, P["leg" + side], T, R["hips"] @ Vector((0.12 if side == "R" else -0.12, 0, 1)), Vector((0, 0, 1)))
    ps.set_world("leg" + side, ru, R)
    R, P = ps.world()
    ps.set_world("shin" + side, rl, R)
    R, P = ps.world()
    ps.set_world("foot" + side, Rf, R)


# ------------------------------------------------------------------ eigen clips afmaken
LOOSE = {"cheer", "c_victory", "c_death"}                 # voeten los van de grond
GRIP = {"hoe": 0.075, "harvest": 0.07, "hunt": 0.06, "cleave": 0.06, "c_ax_v": 0.06, "c_ax_h": 0.06,
        "thrust": 0.075, "c_sp_stance": 0.08, "c_sp_thrust": 0.08, "c_sp_high": 0.07}      # linkerhand aan de steel


def _read(arm):
    ps = Pose()
    for pb in arm.pose.bones:
        ps.r[pb.name[4:]] = pb.rotation_euler.to_matrix()
    ps.hip = Vector(arm.pose.bones["rig_hips"].location)
    return ps


def _write(arm, name, poses):
    ad = arm.animation_data
    old = ad.nla_tracks.get(name)
    if old:
        ad.nla_tracks.remove(old)
    act = bpy.data.actions.new(name)
    ad.action = act
    for pb in arm.pose.bones:
        n, prev = pb.name[4:], None
        for f, ps in enumerate(poses):
            e = ps.r[n].to_euler("XZY", prev) if prev else ps.r[n].to_euler("XZY")
            prev = e
            pb.rotation_euler = e
            pb.location = ps.hip if n == "hips" else (0, 0, 0)
            pb.keyframe_insert("rotation_euler", frame=f)
            pb.keyframe_insert("location", frame=f)
        pb.rotation_euler = (0, 0, 0)
        pb.location = (0, 0, 0)
    tr = ad.nla_tracks.new()
    tr.name = name
    tr.strips.new(name, 0, act)
    ad.action = None


def sample_own(arm, name, frames):
    """De hoeken-clip zoals Blender hem invult, per frame."""
    ad = arm.animation_data
    for t in ad.nla_tracks:
        t.mute = True
    ad.action = ad.nla_tracks[name].strips[0].action
    out = []
    for f in range(frames + 1):
        bpy.context.scene.frame_set(f)
        out.append(_read(arm))
    ad.action = None
    for t in ad.nla_tracks:
        t.mute = False
    return out


def finish(ps, name):
    """Stijve armen en benen (hoeken) → ellebogen, knieën, voeten vlak op de grond, linkerhand aan de steel."""
    R, P = ps.world()
    tools = {s: R["tool" if s == "R" else "toolL"].copy() for s in "RL"}
    if name not in LOOSE:
        for s in "RL":
            A = R["leg" + s]
            off = A @ Vector((0, -0.058, 0))
            r0 = REST["foot" + s]
            T = Vector((P["root"].x + r0.x + off.x, r0.y + max(0.0, ps.hip.y) * 0.8, r0.z + off.z))
            yaw = 0.12 if s == "R" else -0.12
            leg_ik(ps, s, T, Matrix.Rotation(yaw, 3, "Y"))
    else:
        for s in "RL":
            b = 0.35
            ps.r["leg" + s] = ps.r["leg" + s] @ Matrix.Rotation(-b * 0.5, 3, "X")
            ps.r["shin" + s] = Matrix.Rotation(b, 3, "X")
            ps.r["foot" + s] = Matrix.Rotation(-b * 0.3, 3, "X")
    for s in "RL":
        h = "tool" if s == "R" else "toolL"
        S = P["arm" + s]
        rel = R["torso"].transposed() @ (R["arm" + s] @ (REST[h] - REST["arm" + s]))
        L = rel.length
        up = max(0.0, min(1.0, 1 + rel.y / L))                # 0 = hangend, 1 = naar voren of omhoog
        high = max(0.0, min(1.0, rel.y / L * 1.6))            # boven de schouder: om het grote hoofd heen
        if name not in ("cheer", "wave"):
            rel.x = (1 if s == "R" else -1) * max(abs(rel.x) * (1 - 0.55 * up * (1 - high)), 0.095 * high)
        rel = rel.normalized() * L * (0.7 if s == "R" and name in ("fish_strike", "fish_reel") else 0.9 - 0.06 * min(1.0, up))   # aanslaan: hengel dicht bij het lijf, anders haalt links hem niet
        arm_ik(ps, s, S + R["torso"] @ rel)
        R2, P2 = ps.world()
        if name.startswith("fish_") and s == "R":             # hengel omhoog: naar buiten hellen, langs de capuchon
            tools[s] = Matrix.Rotation(-0.6 * high, 3, "Z") @ tools[s]
        ps.set_world(h, tools[s], R2)
    if name in GRIP:
        R2, P2 = ps.world()
        arm_ik(ps, "L", P2["tool"] + R2["tool"] @ Vector((0, GRIP[name], 0)))
    return ps


# ------------------------------------------------------------------ KayKit-animaties
def _ref():
    """Rotatie van T-houding naar onze rusthouding per KayKit-bot (blender-assen)."""
    out = {}
    a = math.pi / 2 - ve_rig.ARM_REF
    for s, sg in (("l", 1), ("r", -1)):
        r = Matrix.Rotation(sg * a, 3, "Y")                   # +x-arm omlaag
        for b in ("upperarm", "lowerarm"):
            out[f"{b}.{s}"] = r
    return out


KK_OF = {"hips": "hips", "torso": "chest", "head": "head"}
for _s, _o in (("r", "R"), ("l", "L")):                       # gespiegeld: de KayKit-rechterhand is onze R
    KK_OF.update({"arm" + _o: "upperarm." + _s, "fore" + _o: "lowerarm." + _s, "leg" + _o: "upperleg." + _s,
                  "shin" + _o: "lowerleg." + _s, "foot" + _o: "foot." + _s})


class KayKit:
    def __init__(self):
        files = ["Rig_Medium_%s.glb" % f for f in ("General", "MovementBasic", "Tools", "Simulation")]
        self.objs, self.arms = [], {}
        for f, p in unpack("KayKit Character Animations", files).items():
            pre, acts = set(bpy.data.objects), set(bpy.data.actions)
            bpy.ops.import_scene.gltf(filepath=p)
            new = [o for o in bpy.data.objects if o not in pre]
            arm = next(o for o in new if o.type == "ARMATURE")
            for t in arm.animation_data.nla_tracks:
                t.mute = True
            for a in set(bpy.data.actions) - acts:
                self.arms[a.name] = (arm, a)
            for o in new:
                if o.type == "MESH":
                    bpy.data.objects.remove(o)
                else:
                    self.objs.append(o)
        self.ref = _ref()

    def at(self, name, f):
        """Pose op KayKit-frame f (mag een breuk zijn)."""
        arm, act = self.arms[name]
        ad = arm.animation_data
        if ad.action != act:
            ad.action = act
            if getattr(act, "slots", None):
                ad.action_slot = act.slots[0]
        f0 = act.frame_range[0] + f
        bpy.context.scene.frame_set(int(math.floor(f0)), subframe=f0 - math.floor(f0))
        pb, ps, W = arm.pose.bones, Pose(), {}
        for n in NAMES:
            if n in KK_OF:
                b = KK_OF[n]
                q = pb[b].matrix.to_3x3().normalized() @ arm.data.bones[b].matrix_local.to_3x3().normalized().transposed()
                if b in self.ref:
                    q = q @ self.ref[b].transposed()
                W[n] = MIR @ (M3T @ q @ M3) @ MIR
        for s, h, b in (("R", "tool", "r"), ("L", "toolL", "l")):
            sl = pb["handslot." + b].matrix.to_3x3().normalized()
            y = MIR @ (M3T @ sl.col[1])
            z = MIR @ (M3T @ pb["hand." + b].matrix.to_3x3().normalized().col[1])
            z = (z - y * z.dot(y)).normalized()
            W[h] = Matrix((y.cross(z), y, z)).transposed()
        p = MIR @ (M3T @ pb["hips"].matrix.translation) * U
        ps.hip = p - REST["hips"]
        done = {}
        for n in NAMES:
            pr = PAR[n]
            done[n] = W.get(n, done[pr] if pr else I3)
            ps.r[n] = (done[pr].transposed() if pr else I3) @ done[n]
        return ps

    def clear(self):
        for o in self.objs:
            bpy.data.objects.remove(o)
        for _, a in self.arms.values():
            bpy.data.actions.remove(a)


# naam: (KayKit-clip, begin, eind, eigen frames, KayKit-frame van de klap of None)
# de klap valt op 0,9 van de cyclus, net als bij de eigen slagen (geluid op de volle periode)
KK = {
    "idle": ("Idle_A", 0, 26, 104, None), "wave": ("Waving", 0, 51, 48, None), "cheer": ("Cheering", 0, 40, 34, None),
    "walk": ("Walking_A", 0, 26, 26, None), "chop": ("Chopping", 0, 32, 32, 11), "pick": ("Pickaxing", 0, 45, 40, 7.5),
    "hammer": ("Hammering", 0, 32, 28, 6), "dig": ("Digging", 0, 34, 34, None),
}
# lopen: de KayKit-passen zijn kort voor het tempo in de game; voeten verder uit elkaar (js: STRIDE hoort hierbij)
STEP = {"Walking_A": 1.9, "Running_A": 1.0}


def wide(ps, src):
    """Grotere passen: enkels verder naar voren en achteren (knieën via IK), voethoek uit de KayKit-clip."""
    f = STEP[src]
    if f == 1.0:
        return ps
    R, P = ps.world()
    tg = {s: P["foot" + s].copy() for s in "RL"}
    rot = {s: R["foot" + s].copy() for s in "RL"}
    ps.hip.y -= 0.004
    for s in "RL":
        p = tg[s]
        p.z = max(-0.05, min(0.05, p.z * f))
        leg_ik(ps, s, p, rot[s])
    return ps


# onderlijf van KayKit, bovenlijf van onze eigen clip
LOWER = {"carry": "Walking_A", "march": "Walking_A", "fish_walk": "Walking_A", "fish_walk_fish": "Walking_A", "c_run": "Running_A"}


def finish_clips(arm, clips, kk):
    """Vervangt de ruwe NLA-tracks van de eigen clips door afgewerkte, en voegt de KayKit-clips toe."""
    raw = {n: sample_own(arm, n, fr) for n, (fr, _) in clips.items() if n not in KK or n == "idle"}
    for n, poses in raw.items():
        if n in KK:
            continue
        if n in LOWER:
            a = kk.arms[LOWER[n]][1].frame_range
            N, L = len(poses) - 1, a[1] - a[0]
            out = []
            for i, ps in enumerate(poses):
                fin = finish(ps, n)
                RU, _ = fin.world()
                low = wide(kk.at(LOWER[n], i / N * L), LOWER[n])
                for b in ("legR", "legL", "shinR", "shinL", "footR", "footL", "hips"):
                    fin.r[b] = low.r[b]
                fin.hip = low.hip
                R, _ = fin.world()
                fin.r["torso"] = R["hips"].transposed() @ RU["torso"]
                out.append(fin)
            _write(arm, n, out)
        else:
            _write(arm, n, [finish(p, n) for p in poses])
    for n, (src, f0, f1, fr, hit) in KK.items():
        if n not in clips:
            continue
        L, out = f1 - f0, []
        for i in range(fr + 1):
            t = i / fr
            f = (hit - f0 + (t - 0.9) * L) % L if hit is not None else (t * 4 * L) % L if n == "idle" else t * L
            ps = kk.at(src, f0 + f)
            if n == "idle":                                  # rondkijken uit onze eigen idle
                ps.r["head"] = ps.r["head"] @ raw["idle"][min(len(raw["idle"]) - 1, round(t * (len(raw["idle"]) - 1)))].r["head"]
            out.append(wide(ps, src) if n == "walk" else ps)
        _write(arm, n, out)
    # pas van de loopclip: weg die een voet per cyclus over de grond aflegt (js/settler-glb.js: STRIDE)
    for src in ("Walking_A", "Running_A"):
        L = kk.arms[src][1].frame_range[1]
        zs = []
        for i in range(48):
            _, P = wide(kk.at(src, i / 48 * L), src).world()
            zs.append((P["footR"].z, P["footR"].y))
        lo = min(z[1] for z in zs)
        v = [(zs[i][0] - zs[(i + 1) % 48][0]) * 48 for i in range(48) if zs[i][1] < lo + 0.004 and zs[(i + 1) % 48][1] < lo + 0.004]
        print("VE-STRIDE", src, round(sorted(v)[len(v) // 2], 4), len(v), "bereik", round(min(z[0] for z in zs), 3), round(max(z[0] for z in zs), 3), "hoogte", round(lo, 3), round(max(z[1] for z in zs), 3))
