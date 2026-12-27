# Mijn, palissade en waterput (KayKit Medieval Hexagon Pack)

## Mijn
Het model geldt voor de kolen-, ijzer-, koper- en goudmijn. De steengroeve in de berg (Stone Mine) en de zwavelmijn houden hun
eigen model.

## Waterput
- `VE.DEFS.well`, `updateWell` in `js/sim.js`. Kosten: 2 planken, 4 steen. Eén emmer per 4,4 s; bij 6 emmers wacht de waterdrager.
- Bakkerij: `inp: { flour: 1, water: 1 }`. Een bakkerij gebruikt één emmer per 9 s, dus één put bedient er twee.
- Saves zonder veld `wt` zijn van voor de put: elke bakkerij krijgt eenmalig water tot de maximale voorraad.

## Palissade en poort
- `js/fence.js`. Elk stuk is een gebouw van één tegel (plank 1, poort plank 3). `world.fmap` per tegel: eigenaar + 1, + 16 poort, + 32 af.
- Lopen: `Pathfinder.over`. Eigen poort vrijwel gratis; eigen hek +25 (klimmen, als de poort te ver om is: grofweg 20 tegels); vijandelijk hek +18,
  vijandelijke poort +10. Soldaten stoppen voor het eerste vijandelijke stuk (`s.sol.br`) en hakken het om (`P.breach`).
- Sterkte: hek 220, poort 280 (`VE.buildingHP`).
- Tekenen: vijf InstancedMeshes voor alle hekken samen.
- Plaatsen: `tapFence` in `js/ui.js`, commando `buildFence`, hooguit `VE.FENCE_MAX` (60) stukken per keer. Slepen blijft de kaart verschuiven.

## Tests
`tests/hek-en-put.spec.js` (desktop en mobiel).

## Volledige testset (2026-12-27)
- Computer: 285 geslaagd, 10 mislukt. Telefoon: 216 geslaagd, 13 mislukt. Vijf mislukkingen per scherm zijn kladscripts in
  `tests/tmp/` (niet in git).
- Echte fout, hersteld: in 2 van 40 werelden kreeg de bouwer een plek in een ingesloten hoekje tussen de rotsen en bleef een stuk
  hek eeuwig onaf. `fencePocket` (js/fence.js) sluit zulke plekken nu uit. Daarna 120 werelden nagelopen: elk stuk komt af.
- Test aangepast: de camera staat na het slepen weer op het hek (het dorpshuis stond ervoor); de grens voor de diepte van de
  steenafzetting klopt weer met het model (0,36 onder de grond, sinds v1.25.0).
- Los herhaald en geslaagd: dieren, gevecht (een keer opnieuw mislukt, daarna geslaagd), zagerij op de computer; eiland, varkens
  en zwavel op de telefoon. Muziekvolume op de telefoon slaagt alleen met een ruimere tijdslimiet (240 s in plaats van 90 s).
- Al langer bekend en niet herhaald: de vulkaantop boven de mist en de geluidsbalans van de zaag, allebei op de telefoon.

## Controle voor de upload van v1.26.0
- Kerntests: 52 geslaagd, 2 mislukt.
- Poorttest: in die wereld was de omweg via de poort duurder dan klimmen. Dat hoort zo; de test rekent de omweg nu na.
  Nagerekend op 1293 routes in 40 werelden: nooit geklommen als de poort voordeliger was.
- Niet verklaard: "doorspelen is deterministisch" gaf een keer een andere uitkomst voor hetzelfde spel. In ruim 40 herhalingen
  kwam het niet terug, ook niet in de versie die al online stond. Voor spelers maakt het niets uit zolang er geen online samenspel is.
