# Prestaties v1.21.0: varkens en zagerijen (2026-12-13)

Meting op de computer: 12 varkensboerderijen (72 varkens) en 8 zagerijen tegelijk.
- Beeld: ongeveer 0,2 ms per frame voor alle varkens, 3 draw calls in totaal.
- Simulatie: 11-13 µs per tick voor alle boerderijen samen.
- Geluid: hooguit 2 varkensgeluiden en 3 zagen tegelijk, hoeveel gebouwen er ook staan.

# Prestaties: v1.19.0 tegen de nieuwe versie (2026-12-13)

Meting: groot dorp (160 bewoners, ~100 gebouwen), RTX 3080, Chromium zonder framelimiet, 400 frames per camerastand.
Zelfde opgeslagen spel voor beide versies. v1.19.0 is twee keer gemeten (gemiddelde hieronder).

## Computer, 1920x1080
| Camera | fps oud | fps nieuw | p99 oud | p99 nieuw | draw calls oud / nieuw | driehoeken |
|---|---|---|---|---|---|---|
| dorp | 262 | 270 | 7,2 ms | 5,9 ms | 264 / 252 | 1,04 mln |
| dichtbij | 282 | 303 | 8,8 ms | 6,4 ms | 188 / 184 | 0,82 mln |
| ver | 209 | 218 | 9,3 ms | 7,2 ms | 383 / 379 | 2,00 mln |
| ver, 3x snelheid | 185 | 196 | 11,2 ms | 7,5 ms | 383 / 391 | 2,03 mln |
| laag | 215 | 217 | 9,2 ms | 9,5 ms | 390 / 398 | 2,62 mln |

## Telefoonformaat, processor 6x vertraagd (nabootsing van een trage telefoon)
| Camera | fps oud | fps nieuw | p99 oud | p99 nieuw |
|---|---|---|---|---|
| dorp | 20 | 23 | 112 ms | 70 ms |
| dichtbij | 23 | 26 | 98 ms | 57 ms |
| ver | 18 | 21 | 106 ms | 64 ms |
| ver, 3x snelheid | 12 | 14 | 151 ms | 101 ms |
| laag | 19 | 22 | 103 ms | 61 ms |

60 fps wordt in dit zwaarste geval op een trage telefoon niet gehaald. Niet gemeten op een echte telefoon.

## Geheugen
"Oud" is hier de werkversie vlak voor de reparatie; de oorzaak zat ook al in v1.19.0.

| | oud | nieuw |
|---|---|---|
| na 6x een nieuw spel | 587 MB, groeiend (+68 MB per spel) | 250 MB, vlak |
| een uur doorspelen in het grote dorp | 183 naar 193 MB (gemeten op de nieuwe versie) | |

## Wat is er gedaan
- Paden: alleen gebruikte tegels doorrekenen (was: het hele raster van 692.000 cellen, elke halve seconde).
- Alleen de gebruikte exemplaren naar de videokaart sturen, niet de hele buffer.
- Bomen: ~10.000 bomen niet meer elke tick langslopen.
- Automatische kwaliteit: blijft het beeld seconden lang onder ~40 fps, dan minder vaak schaduwen en een lagere resolutie.
- Simulatie: 1,0-1,7 ms per tick, uitschieters 8-19 ms.

Laadtijd tot het menu: 3,1-3,2 s in beide versies (lokale server).
