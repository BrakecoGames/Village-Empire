"""Village Empire — het varken, gedeeld door pigs.py (varkens in het hok) en items.py (varken op de stapel / in de hand).

Maten in tegels, game-assen: Y omhoog, kop naar +Z, poten op y = 0. Een volwassen varken is ~0,27 lang en 0,15 hoog.
De delen staan op hun plek in het dier; pigs.py verschuift ze naar hun draaipunt (AT)."""
import math

from ve_parts import beam, blob, cyl

PIG_PALETTE = {
    "Pig": (0xF0A79C, 0.025), "PigL": (0xF8C6BA, 0.02), "PigD": (0xDE8A80, 0.03), "PigSnout": (0xE8877F, 0.0),
    "PigHoof": (0x6E4A40, 0.0), "PigEye": (0x1E140E, 0.0), "PigSpark": (0xFFFFFF, 0.0),
}
# draaipunten: kop, en de vier poten (links/rechts, voor/achter)
HB = 0.085
AT = {"head": (0, HB + 0.012, 0.085), "legFL": (-0.034, 0.062, 0.062), "legFR": (0.034, 0.062, 0.062),
      "legBL": (-0.034, 0.062, -0.062), "legBR": (0.034, 0.062, -0.062)}


def body():
    blob(0.078, "Pig", (0, HB + 0.004, -0.005), scale=(0.74, 0.74, 1.3), sub=2)          # ronde romp
    blob(0.05, "PigL", (0, HB - 0.022, 0.0), scale=(0.85, 0.72, 1.35), sub=1)            # lichte buik
    blob(0.05, "Pig", (0, HB + 0.004, -0.062), scale=(1.0, 0.95, 0.8), sub=1)            # billen
    # krulstaartje: korte stukjes in een spiraal
    P = [(math.sin(i * 1.1) * 0.011, HB + 0.02 + math.cos(i * 1.1) * 0.011, -0.1 - i * 0.0045) for i in range(7)]
    for a, b in zip(P, P[1:]):
        beam(a, b, 0.0075, "PigD")


def head():
    x, y, z = AT["head"]
    blob(0.047, "Pig", (0, y + 0.002, z + 0.018), scale=(0.95, 0.92, 1.0), sub=2)
    cyl(0.021, 0.027, 0.032, 10, "PigL", pos=(0, y - 0.01, z + 0.052), rot=(math.pi / 2, 0, 0))        # snuit
    cyl(0.022, 0.021, 0.007, 10, "PigSnout", pos=(0, y - 0.01, z + 0.083), rot=(math.pi / 2, 0, 0))    # neusschijf
    for s in (-1, 1):
        blob(0.0042, "PigHoof", (s * 0.008, y - 0.01, z + 0.0905), sub=0)                # neusgaten
        blob(0.0068, "PigEye", (s * 0.031, y + 0.014, z + 0.047), sub=1)
        blob(0.0025, "PigSpark", (s * 0.033, y + 0.018, z + 0.052), sub=0)
        # hangoor: driehoekje dat naar voren knikt
        cyl(0.0, 0.017, 0.036, 4, "PigD", pos=(s * 0.027, y + 0.034, z + 0.012), rot=(0.55, 0, -s * 0.5), smooth=False)


def leg(at):
    x, y, z = at
    cyl(0.017, 0.0125, y - 0.012, 7, "Pig", pos=(x, 0.012, z))
    cyl(0.0125, 0.013, 0.014, 7, "PigHoof", pos=(x, 0, z), smooth=False)


def whole():
    body()
    head()
    for k in ("legFL", "legFR", "legBL", "legBR"):
        leg(AT[k])
