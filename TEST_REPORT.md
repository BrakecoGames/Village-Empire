# Testrapport v1.20.0 (2026-12-13)

## Aanvulling v1.20.1: modellader en lettertypen lokaal
- Nieuw: `tests/zonder-internet.spec.js` blokkeert alle andere websites; modellen en beide lettertypen laden (computer en mobiel).
- Reeksen house, mobiel-ui, game en zonder-internet: 20 geslaagd, 1 mislukt, 5 overgeslagen. De mislukte (game VE-002, mobiel)
  slaagde daarna 4 van 4 keer alleen gedraaid; deze test is gevoelig voor een volle processor. De volledige suite is niet opnieuw gedraaid.

## Automatische tests (Playwright)
| Reeks | Geslaagd | Mislukt | Overgeslagen | Daarna |
|---|---|---|---|---|
| Computer (commit cbf8d53) | 193 | 10 | 5 | alle 10 opgelost of herhaald: geslaagd |
| Mobiel, aanraakscherm (v1.20.0) | 143 | 2 | 64 (alleen voor computer bedoeld) | beide 3x herhaald: 6 van 6 geslaagd |
| Determinisme Chromium en Safari-engine (v1.20.0) | 6 | 0 | 0 | zelfde uitkomst op computer, telefoon en Safari-engine |

Daarna nog één reparatie (begroeting en eerste opslag van een potje met tegenstanders, alleen `js/main.js`): de reeksen ai,
game, opslag-instellingen, mobiel-ui, muziek en de begroetingstest op computer en mobiel: 50 geslaagd, 0 mislukt, 4 overgeslagen.

De hele computerreeks is gedraaid vóór de laatste reparaties (opslag, dragers, versienummer). Daarna zijn alleen de
mislukte tests en de determinismetest opnieuw gedraaid; de mobiele reeks draaide wel helemaal op v1.20.0.

### De 10 mislukte computertests
- Echte fouten in het spel: beloningen/aankopen verdwenen bij volle opslag (opslag), soms maar 1 vrije drager (doorspelen).
- `vendor/three.min.js` zonder ?v= (version): opgelost door `npm run release`.
- Test aangepast aan nieuwe regels: wildlife (brokken uit dunne aders apart geteld), zwavel (telt nu wat gedolven is;
  de grens voor het netto verbruik ging van 30 naar 8, omdat de opslag plek vrijhoudt en zwavel aangroeit).
- Test keek te vroeg (doorspelen, platform): wacht nu op het einde van het laden.
- Geslaagd bij herhaling, spel niet gewijzigd: bergen (eerlijke verdeling 0,739 tegen 0,75, willekeurige kaart), dieren,
  game VE-002 en gevecht (framerate), die twee reeksen tegelijk op een volle processor draaiden.
- Mobiel: eiland 2x net over een grens (strand 436 tegen 450, mistrand 1,62 tegen 1,6), willekeurige kaart.

## Lang doorspelen met een bot (v1.20.0)
Een bot bouwt het dorp op, voert alle opdrachten uit en handelt, met een andere kaart per seed. Geen JavaScript-fouten.
| Seed | Town | City | Empire |
|---|---|---|---|
| 66 | 18 min | 45 min | 49 min |
| 222 | 17 min | 34 min | 38 min |
| 9 | 21 min | 36 min | 43 min |
| 777 | 19 min | 32 min | 37 min |

In v1.19.0 liep dezelfde bot na ongeveer 6 minuten voorgoed vast. Dorpen hielden 37-160 bewoners, niemand vertrok.
Een uur extra in een dorp van 160: geheugen van 183 naar 193 MB.

## Niet getest
- Een echte telefoon, Firefox, de echte omgevingen van CrazyGames en Poki (alleen een nagemaakte SDK).
