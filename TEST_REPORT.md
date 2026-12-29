# Testrapport (nog niet online): plaatjes en volgorde in de bouwbalk (2026-12-29)

- Nieuw: `tests/bouwplaatjes.spec.js`, computer en mobiel geslaagd (volgorde, plaatjes geladen en binnen de kaart, melding).
- Bestaand geslaagd: bouwbalk (computer), game en zonder-internet (beide), mobiel-ui en versie (mobiel), bediening stenen muur (beide).
- De bedieningstest van de stenen muur mislukte onder belasting: de klik kwam aan maar duurde langer dan 2 s. Test aangepast; het spel werkte.
- Niet getest: een echte telefoon, de hele suite.

# Testrapport v1.27.0: stenen muur en poort (2026-12-29)

| Reeks | Geslaagd | Mislukt |
|---|---|---|
| Nieuw: `tests/stenen-muur.spec.js`, computer en mobiel | 6 | 0 |
| Bestaand, computer: hek en put, modellen, gevecht, determinisme, fundament, upgrades, opslag, doorgaan, game, AI, e.a. | 106 | 1 |
| Bestaand, mobiel: dezelfde, met mobiel-ui en touch, zonder bouwbalk, paden en huis (43 modeltests overgeslagen: alleen op computer nodig) | 56 | 1 |

- Mislukt, computer en mobiel: de snelheidstest met 300 soldaten (16,6 en 146,8 ms, grens 16), terwijl er twee reeksen tegelijk liepen.
  Op mobiel ook een keer los (21 ms), toen liep de computerreeks nog. Daarna op een rustige computer 3 van 3 (computer) en 2 van 2
  (mobiel) geslaagd, met 5,2 tot 6,7 ms.
- Sterkte, vier zwaardvechters, zelfde begin: hout houdt 3,0 s, steen 9,1 s. Zit er nog één houten stuk in de stenen muur, dan breken
  ze daar door (3,2 s). Herhalen geeft precies dezelfde toestand.
- Opslaan en laden, ook halverwege het ombouwen, geeft dezelfde toestand (`stateHash`).
- Oude save: gemaakt met de code van v1.26.1 (hek, poort, beschadigd en onaf stuk), geladen en omgebouwd: goed. Eenmalig met een los
  script gedaan, geen vaste test.
- Lange muur, 200 stukken: 156 tekenopdrachten (hout 158) en 788.000 driehoeken (hout 605.000). Rekentijd simulatie niet hoger.
- AI-aanval nagespeeld (Normal, gesloten ring zonder verdedigers, 6 soldaten; eenmalig, een kaart): de AI valt zelf aan, slaat een gat en
  verwoest het dorpshuis. Gat 17 s na de eerste klap bij hout, 24 s bij steen; dorpshuis weg na 132 en 138 s (zonder muur 128 s).
- Laatste controle van v1.27.0: computer 5 van 5, mobiel 5 van 5.
- Niet getest: een echte telefoon, de grafische kaart (tests tekenen met software), de hele suite.

# Testrapport v1.26.1: opgeslagen dorp en bannerplekken (2026-12-28)

| Reeks | Geslaagd | Mislukt |
|---|---|---|
| Nieuw: `tests/spelwebsite.spec.js`, computer en mobiel (nagemaakte CrazyGames-SDK) | 12 | 0 |
| Bestaand, computer: opslag, doorgaan, doorspelen, game, muziek, paden, fundament, huis, e.a. | 52 | 1 |
| Bestaand, mobiel: doorgaan, game, mobiel-ui, opslag-instellingen, versie, zonder internet | 14 | 0 |

- Mislukt: determinisme, "zelfde potje op computer en telefoon". Een van de zeven tussenstanden (tick 4000) verschilde; alle latere waren
  weer gelijk. De twee spellen liepen dus niet blijvend uiteen. Los 5 van 5 geslaagd. Oorzaak niet gevonden. De wijziging raakt de
  simulatie niet. Lijkt op het eenmalige verschil bij v1.26.0. Aanwijzing: iets tijdelijks in de toestand die `stateHash` telt.
- Laatste controle van v1.26.1: computer 4 van 4, mobiel 3 van 4. Mislukt op mobiel: "start zonder JavaScript-fouten", met een
  shaderfout zonder compileermelding, terwijl er twee testruns tegelijk liepen. Daarna los 3 van 3 geslaagd. Oorzaak niet bewezen;
  deze versie wijzigt geen shaders.
- Niet getest: de echte CrazyGames-omgeving (opslag en banners), een echte telefoon, de hele suite.

# Testrapport v1.24.0: oppakken, KayKit-bewoners, verkennen, aantal per gebouw (2026-12-26)

De hele suite was bij de upload niet af (op verzoek eerder geüpload) en is daarna afgemaakt.

| Reeks | Geslaagd | Mislukt | Daarna los herhaald |
|---|---|---|---|
| Computer, ruim de helft van de suite (124 van 237 uitgevoerd) | 120 | 4 | alle 4 geslaagd |
| Computer, de rest (na de upload) | 106 | 4 | muziek geslaagd (2x), kazerne 2 van 3, zagerij (2) niet herhaald |
| Mobiel, hele suite (na de upload) | 165 | 5 | alle 5 geslaagd (2x of vaker) |
| Mobiel vooraf: touch, game, mobiel-ui, kazerne, oppakken, fundament, opslag-instellingen | 22 | 1 | geslaagd (2x) |
| Verkennen en bouwmenu (`tests/verkennen.spec.js`), computer en mobiel | 10 | 0 | |
| Determinisme, computer en Safari-motor | 6 | 0 | |

De mislukte tests:
- eiland en valgeluid (computer): los geslaagd. Oorzaak niet vastgesteld; de computer was zwaar belast.
- gevecht met 300 soldaten (computer): los geslaagd. Rekentijd simulatie + tekenen 3,2 + 4,0 ms; v1.23.0 3,1 + 3,7 ms.
- camera met de muis (computer): tijdslimiet van 90 s te krap. Duurt 2,0 minuten, ook op v1.23.0. Limiet is nu 240 s.
- kazerne (mobiel): dubbeltik van de test niet herkend; los twee keer geslaagd.
- zagerij, 3 tests over geluidssterkte (computer): mislukten eerder vandaag, op v1.23.0 net zo. Niet door deze versie. In de volledige
  ronde mislukten er 2 (0,00197 en 0,00180, grens 0,002).

Na de upload:
- kazerne, dubbeltik (computer en mobiel): 1 in plaats van 2 soldaten gekozen in de drukke ronde; los niet meer gezien.
- kazerne, patrouille (computer, 1 van 3 en 1 van 10 los): fout in de test. De tik viel op een gebouw en het spel koos dat gebouw. De test
  zoekt nu een plek zonder gebouw ervoor. Daarna 16 van 16 geslaagd (computer en mobiel).
- muziek, volume (computer en mobiel): tijdslimiet van 90 s gehaald door de drukte; los 1,1 tot 1,3 minuten.
- gevecht en vuurwapens (mobiel): los twee keer geslaagd.
- eiland, "baai te voet bereikbaar" (mobiel, eerder computer): echte fout, hangt af van het willekeurige eiland. Op 40 eilanden was bij 12
  minstens een van de drie havenplekken onbereikbaar; de plek van de eerste start bij 2. De wereldmaker is niet veranderd sinds v1.23.0.
  Geen gevolg voor de speler: havenplekken worden nog nergens gebruikt. Niet opgelost; nodig voor er havens komen.

Niet getest: echte telefoon, Firefox, echte CrazyGames/Poki-pagina.

# Testrapport v1.23.0: kerstversie (2026-12-25)

| Reeks | Geslaagd | Mislukt |
|---|---|---|
| Kerst, computer en mobiel (`tests/kerst.spec.js`) | 6 | 0 |
| game, opslag-instellingen, determinisme, doorgaan, e.a. (computer) | 13 | 0 |
| touch, mobiel-ui, opslag-instellingen, game (mobiel) | 9 | 0 |

- Rekentijd per beeld in de browser op de computer, normale afstand: 8,1 ms met kerst, 7,7 ms zonder.
- De versiering verandert de simulatie niet: zelfde uitkomst met en zonder kerst.
- De hele suite is niet opnieuw gedraaid; in de andere tests staat kerst uit. Die suite draaide eerder vandaag op v1.22.0.
- Niet getest: echte telefoon (ook niet de snelheid met kerst), Firefox, echte CrazyGames/Poki-pagina.
- Een keer startte een nieuw spel in een losse proefversie half; daarna bij ruim 60 nieuwe spellen niet meer. Oorzaak onbekend.

# Testrapport v1.22.0: plankentip, niet vastlopen, doorspelen na een nederlaag (2026-12-25)

| Reeks (hele suite) | Geslaagd | Mislukt | Overgeslagen |
|---|---|---|---|
| Computer | 225 | 10 | 5 |
| Mobiel, aanraakscherm (in delen gedraaid) | 154 | 1 | 67 (vooral alleen voor computer bedoeld) |

De mislukte tests, daarna los herhaald:
- ai, opslaan midden in een potje (computer): de vergelijking hing af van de volgorde van velden, niet van de inhoud. De controlesom
  (`stateHash`, alleen gebruikt door tests) sorteert de veldnamen nu. Daarna geslaagd.
- gevecht met 300 soldaten (computer en mobiel), prestaties eiland, vuurwapens, zagerij (3x) en zwavel (computer): slaagden bij
  herhaling. De computer was tijdens de hele suite zwaar belast. Vergelijking met v1.21.0, om en om op een rustige computer
  (simulatie + tekenen per beeld, mobiel, 300 soldaten): v1.21.0 7,0 en 6,7 ms; v1.22.0 6,5 en 4,9 ms. Niet trager.
- eiland, mist (computer): mislukt soms op 'vulkaantop boven de mist', afhankelijk van de willekeurige wereld. Ook v1.21.0 heeft dit
  (1 van 3 mislukt); v1.22.0 los: 3 van 4 geslaagd. Nog niet opgelost.
- tests/tmp/wdump (computer): oud kladbestand buiten git, hoort niet bij de suite.

De mobiele reeks is een keer afgebroken en in delen afgemaakt; nagekeken dat elke test minstens een keer gedraaid is.
Niet getest: echte telefoon, Firefox, echte CrazyGames/Poki-pagina, een echte reclame (nu 3 seconden wachten).

# Testrapport v1.21.0: Pig Farm, Butcher en geluid (2026-12-14)

| Reeks (hele suite) | Geslaagd | Mislukt | Overgeslagen |
|---|---|---|---|
| Computer | 225 | 5 | 5 |
| Mobiel, aanraakscherm | 166 | 2 | 67 (vooral alleen voor computer bedoeld) |

De mislukte tests:
- varkens, hele keten (computer en mobiel): fout in de test. Graan dat een drager al in handen had werd nog bezorgd, waardoor
  de varkens nog even groeiden. De test wacht dat nu af. Ook ging hij uit van ruim land: met maar 2 akkers (13 graan) komen er
  5 varkens, met ruim land (70 graan) ongeveer 25.
- paden (computer): fout in de test; "Entrance is blocked" gaat over water, rots of een gebouw voor de deur, niet over een pad.
- doorspelen/platform (2x) en kazerne (8x) slaagden daarna bij elke herhaling; spel niet gewijzigd.
- varkens, geluid (geslaagd in de hele suite, bij herhaling soms mislukt): fout in de test. Een varken dat op een drager wacht staat
  nog in het hok en hoort dus te klinken; en bij een beeldpauze van meer dan 1 s dooft het geluid kort uit. Daarna 12 van 12 geslaagd.
- tests/tmp/wdump (computer en mobiel): oud kladbestand buiten git, hoort niet bij de suite.

Na de hele suite zijn alleen testbestanden gewijzigd, geen spelcode. De hele suite is daarna niet opnieuw gedraaid.
Niet getest: echte telefoon, Firefox, echte CrazyGames/Poki-pagina, de echte varkens- en zaagopname (bestanden ontbreken).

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
