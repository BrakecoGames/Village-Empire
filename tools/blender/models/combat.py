"""Village Empire — gevechtsanimaties voor soldaten (combat.glb).

Zelfde armature als de dorpelingen (tools/blender/lib/ve_rig.py, botten rig_*): de game laadt alleen de clips
uit dit bestand en speelt ze af op het gedeelde skelet. Geen meshes: de soldaten zelf komen uit settler.glb.

Clips (game-assen; 'tool' = rechterhand, 'toolL' = linkerhand, hoek t.o.v. het lichaam: 0 rechtop, 1.57 vooruit):
  algemeen   c_stance (gevechtshouding, lus), c_ready (wapen gereed, eenmalig), c_run, c_block, c_hit, c_stagger,
             c_death (valt achterover, blijft liggen), c_victory
  zwaard     c_sw_h (horizontale slag), c_sw_v (slag van boven), c_sw_stab (steek), c_sw_parry (pareren)
  speer      c_sp_stance (verdedigend, speer gestrekt), c_sp_thrust (steken en terugtrekken), c_sp_high (steek van boven)
  bijl       c_ax_v (klap van boven), c_ax_h (zwaai opzij)
  dolken     c_dg_combo (links-rechts), c_dg_slash
  boog       c_bow (pijl pakken, opleggen, uittrekken, richten, loslaten, zakken)
  kruisboog  c_xb (richten, schieten met terugslag, opspannen, weer richten)
Het moment van de klap of het loslaten per clip staat in js/combat-anim.js (HIT) en moet hier gelijk aan zijn.
Geen bloed of verwondingen: geraakt worden is terugdeinzen, verslagen worden is omvallen.

Bouwen: npm run models -- combat
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib"))
import bpy  # noqa: E402
import ve_blender as ve  # noqa: E402
from ve_parts import setup  # noqa: E402
import ve_kaykit  # noqa: E402
import ve_rig  # noqa: E402
from ve_rig import clip, k  # noqa: E402

args = ve.parse_args()
ve.reset_scene()
setup(seed=4242)
ARM = ve_rig.make_armature()


def merge(*ds):
    out = {}
    for d in ds:
        for n, v in d.items():
            out[n] = dict(out.get(n, {}), **v)
    return out


# ------------------------------------------------------------------ algemeen
# gevechtshouding: knieën licht gebogen, wapen voor het lijf, schild/linkerarm iets naar voren
ST = {"hips": k(dy=-0.006), "legR": k(rx=-0.22, rz=0.08), "legL": k(rx=0.28, rz=-0.08), "torso": k(rx=0.08, ry=0.12),
      "head": k(rx=-0.05, ry=-0.1), "armR": k(rx=-0.85, rz=0.18), "tool": k(rx=0.75), "armL": k(rx=-0.8, rz=-0.3), "toolL": k(rx=0.5)}
clip("c_stance", 36, [
    (0.0, dict(ST)),
    (0.5, merge(ST, {"hips": k(dy=-0.009), "torso": k(rx=0.1, ry=0.1), "armR": k(rx=-0.9, rz=0.18), "tool": k(rx=0.8)})),
    (1.0, dict(ST)),
])
clip("c_ready", 12, [   # vanuit de wachthouding het wapen heffen
    (0.0, {"armR": k(rx=-0.5, rz=0.12), "tool": k(rx=0.12), "armL": k(rx=-0.42, rz=-0.22), "toolL": k(rx=0.1), "hips": k(), "torso": k()}),
    (0.6, merge(ST, {"armR": k(rx=-1.15, rz=0.2), "tool": k(rx=0.6), "hips": k(dy=-0.01)})),
    (1.0, dict(ST)),
])
RL, RA = 1.0, 0.85
clip("c_run", 16, [
    (0.0, {"legR": k(rx=-RL), "legL": k(rx=RL * 0.8), "armR": k(rx=-0.9, rz=0.15), "tool": k(rx=0.9), "armL": k(rx=-RA, rz=-0.2),
           "hips": k(dy=0.0), "torso": k(rx=0.2, ry=0.08), "head": k(rx=-0.15)}),
    (0.25, {"legR": k(rx=-0.1), "legL": k(rx=0.1), "hips": k(dy=0.022)}),
    (0.5, {"legR": k(rx=RL * 0.8), "legL": k(rx=-RL), "armR": k(rx=-0.75, rz=0.15), "tool": k(rx=0.9), "armL": k(rx=RA * 0.5, rz=-0.2),
           "hips": k(dy=0.0), "torso": k(rx=0.2, ry=-0.08)}),
    (0.75, {"legR": k(rx=0.1), "legL": k(rx=-0.1), "hips": k(dy=0.022)}),
    (1.0, {"legR": k(rx=-RL), "legL": k(rx=RL * 0.8), "armR": k(rx=-0.9, rz=0.15), "tool": k(rx=0.9), "armL": k(rx=-RA, rz=-0.2),
           "hips": k(dy=0.0), "torso": k(rx=0.2, ry=0.08), "head": k(rx=-0.15)}),
])
BLK = merge(ST, {"armL": k(rx=-1.45, rz=0.45), "toolL": k(rx=1.2), "torso": k(rx=0.0, ry=-0.05), "head": k(rx=0.12),
                 "hips": k(dy=-0.014), "legR": k(rx=-0.35), "legL": k(rx=0.4)})
clip("c_block", 14, [   # schild/onderarm omhoog voor het lijf, door de knieën
    (0.0, dict(ST)),
    (0.35, dict(BLK)),
    (0.55, merge(BLK, {"torso": k(rx=-0.1, ry=-0.05), "hips": k(dy=-0.018)})),   # de klap opvangen
    (1.0, dict(ST)),
])
clip("c_hit", 12, [     # geraakt: kort terugdeinzen (geen bloed)
    (0.0, dict(ST)),
    (0.25, merge(ST, {"torso": k(rx=-0.32, ry=0.2), "head": k(rx=-0.35, rz=0.12), "armR": k(rx=-0.4, rz=0.45), "armL": k(rx=-0.3, rz=-0.6),
                      "hips": k(dy=-0.004)})),
    (1.0, dict(ST)),
])
clip("c_stagger", 22, [  # zware klap: een stap achteruit wankelen
    (0.0, dict(ST)),
    (0.2, merge(ST, {"torso": k(rx=-0.5, rz=0.15), "head": k(rx=-0.4), "armR": k(rx=-0.2, rz=0.9), "armL": k(rx=-0.2, rz=-0.9),
                     "legR": k(rx=0.45), "legL": k(rx=-0.2), "hips": k(dy=-0.012)})),
    (0.45, merge(ST, {"torso": k(rx=-0.3, rz=-0.1), "legR": k(rx=0.2), "legL": k(rx=0.35), "armR": k(rx=-0.5, rz=0.5)})),
    (1.0, dict(ST)),
])
LIE = {"root": k(rx=-1.48), "hips": k(dy=0.02), "torso": k(rx=0.05), "head": k(rx=0.35, ry=0.4), "armR": k(rx=-2.6, rz=0.6), "tool": k(rx=-1.0),
       "armL": k(rx=-2.4, rz=-0.7), "toolL": k(rx=-0.8), "legR": k(rx=0.2, rz=0.12), "legL": k(rx=-0.1, rz=-0.1)}
clip("c_death", 36, [    # verslagen: door de knieën, achterover vallen, blijven liggen (eenmalig, laatste frame vasthouden)
    (0.0, dict(ST)),
    (0.2, merge(ST, {"torso": k(rx=-0.35), "head": k(rx=-0.4), "hips": k(dy=-0.03), "legR": k(rx=-0.6), "legL": k(rx=-0.5),
                     "armR": k(rx=-1.4, rz=0.8), "armL": k(rx=-1.3, rz=-0.8)})),
    (0.55, merge(LIE, {"root": k(rx=-1.25), "hips": k(dy=0.01)})),
    (0.7, merge(LIE, {"root": k(rx=-1.56), "hips": k(dy=0.022)})),          # klein stuitertje
    (0.82, dict(LIE)),
    (1.0, dict(LIE)),
])
clip("c_victory", 30, [   # gewonnen: wapen in de lucht, sprongetje
    (0.0, dict(ST)),
    (0.3, {"armR": k(rx=-2.9, rz=0.25), "tool": k(rx=-0.1), "armL": k(rx=-0.6, rz=-1.2), "hips": k(dy=0.04), "legR": k(rx=0.2), "legL": k(rx=0.25),
           "torso": k(rx=-0.1), "head": k(rx=-0.3)}),
    (0.55, {"armR": k(rx=-2.7, rz=0.3), "tool": k(rx=-0.05), "hips": k(dy=0.0), "legR": k(rx=0.0), "legL": k(rx=0.0), "head": k(rx=-0.2)}),
    (0.75, {"armR": k(rx=-2.95, rz=0.2), "hips": k(dy=0.025)}),
    (1.0, dict(ST)),
])

# ------------------------------------------------------------------ zwaard (klap rond 0.55)
clip("c_sw_h", 18, [      # horizontale slag: indraaien naar de wapenkant, dan dwars voor het lijf langs
    (0.0, dict(ST)),
    (0.35, merge(ST, {"torso": k(rx=0.05, ry=0.65), "armR": k(rx=-1.2, rz=1.25), "tool": k(rx=1.25), "armL": k(rx=-1.1, rz=-0.1),
                      "legR": k(rx=-0.35), "hips": k(dy=-0.01)})),
    (0.55, merge(ST, {"torso": k(rx=0.15, ry=-0.45), "armR": k(rx=-1.5, rz=-0.15), "tool": k(rx=1.57), "armL": k(rx=-0.7, rz=-0.5),
                      "legL": k(rx=0.45), "hips": k(dy=-0.014)})),
    (0.75, merge(ST, {"torso": k(rx=0.12, ry=-0.6), "armR": k(rx=-1.35, rz=-0.45), "tool": k(rx=1.5)})),
    (1.0, dict(ST)),
])
clip("c_sw_v", 20, [      # slag van boven: hoog uithalen en schuin neerslaan
    (0.0, dict(ST)),
    (0.38, merge(ST, {"armR": k(rx=-2.75, rz=0.3), "tool": k(rx=-0.55), "torso": k(rx=-0.14, ry=0.25), "hips": k(dy=-0.004)})),
    (0.55, merge(ST, {"armR": k(rx=-0.75, rz=0.05), "tool": k(rx=1.6), "torso": k(rx=0.3, ry=-0.1), "hips": k(dy=-0.016), "legL": k(rx=0.5)})),
    (0.75, merge(ST, {"armR": k(rx=-0.65, rz=0.08), "tool": k(rx=1.7), "torso": k(rx=0.25)})),
    (1.0, dict(ST)),
])
clip("c_sw_stab", 14, [   # steek: terugnemen, uitval
    (0.0, dict(ST)),
    (0.35, merge(ST, {"armR": k(rx=-0.9, rz=0.35), "tool": k(rx=1.45), "torso": k(ry=0.35), "hips": k(dy=-0.008)})),
    (0.55, merge(ST, {"armR": k(rx=-1.62, rz=0.0), "tool": k(rx=1.57), "torso": k(rx=0.22, ry=-0.2), "legL": k(rx=0.6), "legR": k(rx=-0.4),
                      "hips": k(dy=-0.02)})),
    (1.0, dict(ST)),
])
clip("c_sw_parry", 12, [  # pareren: kling schuin omhoog voor het lijf
    (0.0, dict(ST)),
    (0.4, merge(ST, {"armR": k(rx=-1.9, rz=-0.35), "tool": k(rx=0.45), "torso": k(ry=-0.2), "hips": k(dy=-0.012)})),
    (0.6, merge(ST, {"armR": k(rx=-1.95, rz=-0.3), "tool": k(rx=0.35), "torso": k(rx=-0.06, ry=-0.2)})),
    (1.0, dict(ST)),
])

# ------------------------------------------------------------------ speer (steek rond 0.55)
SP = {"hips": k(dy=-0.01), "legR": k(rx=0.3), "legL": k(rx=-0.38), "torso": k(rx=0.05, ry=0.4), "head": k(ry=-0.35),
      "armR": k(rx=-0.55, rz=0.15), "tool": k(rx=1.57), "armL": k(rx=-1.15, rz=-0.3), "toolL": k(rx=0.6)}
clip("c_sp_stance", 36, [
    (0.0, dict(SP)),
    (0.5, merge(SP, {"hips": k(dy=-0.013), "armR": k(rx=-0.6, rz=0.15), "tool": k(rx=1.52)})),
    (1.0, dict(SP)),
])
clip("c_sp_thrust", 20, [  # terugtrekken, uitval, steken, terugtrekken
    (0.0, dict(SP)),
    (0.35, merge(SP, {"armR": k(rx=-0.25, rz=0.22), "torso": k(ry=0.55, rx=-0.04), "hips": k(dy=-0.01), "head": k(ry=-0.45)})),
    (0.55, merge(SP, {"armR": k(rx=-1.4, rz=0.02), "tool": k(rx=1.62), "armL": k(rx=-1.5, rz=-0.15), "torso": k(ry=0.12, rx=0.25),
                      "legL": k(rx=-0.75), "legR": k(rx=0.5), "hips": k(dy=-0.02), "head": k(ry=-0.1)})),
    (0.72, merge(SP, {"armR": k(rx=-1.2, rz=0.05), "torso": k(ry=0.2, rx=0.18)})),
    (1.0, dict(SP)),
])
clip("c_sp_high", 22, [   # speer boven de schouder, naar beneden-voren steken
    (0.0, dict(SP)),
    (0.4, merge(SP, {"armR": k(rx=-2.6, rz=0.2), "tool": k(rx=2.0), "torso": k(rx=-0.1, ry=0.3), "hips": k(dy=-0.006)})),
    (0.55, merge(SP, {"armR": k(rx=-1.9, rz=0.05), "tool": k(rx=1.9), "torso": k(rx=0.28, ry=0.05), "legL": k(rx=-0.6), "hips": k(dy=-0.018)})),
    (1.0, dict(SP)),
])

# ------------------------------------------------------------------ strijdbijl (klap rond 0.6)
AX = merge(ST, {"armR": k(rx=-0.7, rz=0.1), "tool": k(rx=1.0), "armL": k(rx=-0.75, rz=-0.35), "toolL": k(rx=0.9)})
clip("c_ax_v", 26, [
    (0.0, dict(AX)),
    (0.42, merge(AX, {"armR": k(rx=-2.95, rz=0.15), "tool": k(rx=-0.9), "armL": k(rx=-2.8, rz=-0.25), "torso": k(rx=-0.22), "hips": k(dy=0.0)})),
    (0.6, merge(AX, {"armR": k(rx=-0.4, rz=0.05), "tool": k(rx=2.1), "armL": k(rx=-0.45, rz=-0.3), "torso": k(rx=0.42), "hips": k(dy=-0.022),
                     "legR": k(rx=-0.5), "legL": k(rx=0.55)})),
    (0.8, merge(AX, {"armR": k(rx=-0.35), "tool": k(rx=2.15), "torso": k(rx=0.36), "hips": k(dy=-0.02)})),
    (1.0, dict(AX)),
])
clip("c_ax_h", 26, [
    (0.0, dict(AX)),
    (0.42, merge(AX, {"torso": k(ry=0.8, rx=0.0), "armR": k(rx=-1.2, rz=1.35), "tool": k(rx=1.3), "armL": k(rx=-1.2, rz=0.4), "hips": k(dy=-0.012)})),
    (0.6, merge(AX, {"torso": k(ry=-0.65, rx=0.15), "armR": k(rx=-1.5, rz=-0.35), "tool": k(rx=1.55), "armL": k(rx=-1.4, rz=-0.9),
                     "legL": k(rx=0.5), "hips": k(dy=-0.016)})),
    (1.0, dict(AX)),
])

# ------------------------------------------------------------------ dolken (twee steken per cyclus: 0.3 en 0.7)
DG = merge(ST, {"armR": k(rx=-1.0, rz=0.15), "tool": k(rx=1.35), "armL": k(rx=-1.0, rz=-0.15), "toolL": k(rx=1.3), "hips": k(dy=-0.012),
                "torso": k(rx=0.15, ry=0.0)})
clip("c_dg_combo", 16, [
    (0.0, dict(DG)),
    (0.3, merge(DG, {"armR": k(rx=-1.65, rz=-0.05), "tool": k(rx=1.57), "torso": k(ry=-0.3, rx=0.2), "legL": k(rx=0.4)})),
    (0.5, dict(DG)),
    (0.7, merge(DG, {"armL": k(rx=-1.65, rz=0.05), "toolL": k(rx=1.57), "torso": k(ry=0.3, rx=0.2), "legR": k(rx=-0.4)})),
    (1.0, dict(DG)),
])
clip("c_dg_slash", 14, [
    (0.0, dict(DG)),
    (0.35, merge(DG, {"armR": k(rx=-1.6, rz=1.0), "tool": k(rx=1.0), "torso": k(ry=0.45)})),
    (0.55, merge(DG, {"armR": k(rx=-1.3, rz=-0.4), "tool": k(rx=1.6), "torso": k(ry=-0.35, rx=0.2), "hips": k(dy=-0.016)})),
    (1.0, dict(DG)),
])

# ------------------------------------------------------------------ boog (loslaten op 0.62)
B0 = {"armL": k(rx=-0.6, rz=-0.15), "toolL": k(rx=0.4), "armR": k(rx=-0.3, rz=0.15), "tool": k(rx=0.0),
      "torso": k(ry=-0.3), "head": k(ry=0.25), "legR": k(rx=0.12, rz=0.06), "legL": k(rx=-0.12, rz=-0.06), "hips": k(dy=-0.004)}
AIM = {"armL": k(rx=-1.57, rz=0.0), "toolL": k(rx=0.0), "armR": k(rx=-1.6, rz=0.78), "tool": k(rx=0.0), "torso": k(ry=-0.48, rx=-0.03),
       "head": k(ry=0.42, rx=0.04)}
clip("c_bow", 40, [
    (0.0, dict(B0)),
    (0.14, {"armR": k(rx=-2.75, rz=0.45), "tool": k(rx=0.0), "head": k(ry=0.15)}),               # pijl uit de koker
    (0.28, {"armR": k(rx=-1.4, rz=-0.25), "armL": k(rx=-1.35, rz=-0.1), "toolL": k(rx=0.1), "head": k(ry=0.35)}),   # opleggen
    (0.45, {"armL": k(rx=-1.57, rz=0.0), "toolL": k(rx=0.0), "armR": k(rx=-1.55, rz=0.35), "torso": k(ry=-0.45)}),  # uittrekken
    (0.58, dict(AIM)),                                                                             # richten
    (0.62, merge(AIM, {"armR": k(rx=-1.42, rz=1.1)})),                                             # loslaten
    (0.72, merge(AIM, {"armR": k(rx=-1.35, rz=1.15), "armL": k(rx=-1.5)})),
    (0.88, dict(B0)),                                                                              # zakken
    (1.0, dict(B0)),
])
# ------------------------------------------------------------------ kruisboog (schot op 0.08)
X0 = {"armR": k(rx=-1.45, rz=-0.06), "tool": k(rx=1.57), "armL": k(rx=-1.5, rz=0.38), "toolL": k(rx=0.2),
      "torso": k(rx=0.05, ry=0.06), "head": k(rx=0.08), "hips": k(dy=-0.004), "legR": k(rx=0.15), "legL": k(rx=-0.15)}
clip("c_xb", 48, [
    (0.0, dict(X0)),
    (0.08, {"armR": k(rx=-1.7, rz=-0.06), "tool": k(rx=1.3), "armL": k(rx=-1.65, rz=0.38), "torso": k(rx=-0.1, ry=0.06), "head": k(rx=-0.02)}),  # terugslag
    (0.2, {"armR": k(rx=-0.55, rz=0.05), "tool": k(rx=2.7), "armL": k(rx=-0.6, rz=0.0), "torso": k(rx=0.25, ry=0.0), "head": k(rx=0.25)}),
    (0.34, {"armL": k(rx=-0.95, rz=-0.3), "torso": k(rx=0.35), "hips": k(dy=-0.014)}),             # opspannen
    (0.48, {"armL": k(rx=-0.55, rz=0.12)}),
    (0.62, {"armL": k(rx=-0.95, rz=-0.3)}),
    (0.74, {"armL": k(rx=-0.6, rz=0.1), "armR": k(rx=-0.55, rz=0.05), "tool": k(rx=2.7), "torso": k(rx=0.3), "hips": k(dy=-0.012)}),
    (0.9, dict(X0)),
    (1.0, dict(X0)),
])

ve_rig.bake_clips(ARM, fps=24)
KK = ve_kaykit.KayKit()
ve_kaykit.finish_clips(ARM, ve_rig.CLIPS, KK)      # ellebogen, knieën en voeten op de grond
KK.clear()
size = ve_rig.export_rig_glb(args.out, {"export_optimize_animation_size": True})   # gelijke keys weglaten
print(f"VE-BLENDER-OK {args.out} clips={len(ve_rig.CLIPS)} bytes={size}")
