# PROGRESS: oppakken en neerleggen, KayKit-bewoners, v1.24.0 (2026-12-26)

Status: gebouwd, uitslag van de tests in TEST_REPORT.md. Niet geüpload. Herstelpunt: tag `voor-bewoners-1.24.0` (v1.23.0).
1. [x] Simulatie: `js/handling.js` (duur, plekken, afbreken, opslaan). Beeld: `js/handling-fx.js`.
2. [x] Model: `tools/blender/lib/ve_kaykit.py`, `ve_rig.py`, `models/settler.py`, `models/combat.py`.
3. [x] Tekenen: `js/settler-glb.js` (buigen in de shader, botmatrices in een textuur; vraagt WebGL2, anders de oude reservebewoners).
4. [x] Tests: `tests/oppakken.spec.js`.
5. [x] Verkennen: `js/scout.js`, commando `scoutUnits`, knoppen in `js/army-ui.js`. Tests: `tests/verkennen.spec.js`.
6. [x] Aantal per gebouw: `buildCounts` in `js/ui.js`.

# PROGRESS: kerstversie, v1.23.0 (2026-12-25)

Status: gebouwd en getest (TEST_REPORT.md). Niet geüpload. Herstelpunt: tag `voor-kerst-1.23.0` (v1.22.0).
1. [x] `js/christmas.js`: periode, versiering, cadeautjes, kerstman, geluid. Aangeroepen vanuit `js/main.js`.
2. [x] Geopende cadeautjes in de opslag (`xmas` in `js/players.js`); kerstmutsen in `js/settler-glb.js`.
3. [x] Tests: `tests/kerst.spec.js`. In andere automatische tests staat kerst uit.

# PROGRESS: plankentip, niet vastlopen, doorspelen na een nederlaag, v1.22.0 (2026-12-25)

Herstelpunten: tags `herstelpunt-houthakker` (v1.21.0) en `herstelpunt-doorspelen`.
1. [x] Simulatie: `js/rescue.js` (hulp van de buren, vallen en doorspelen), aangeroepen vanuit `js/sim.js` en `js/combat.js`.
2. [x] Interface: `plankTip`, `tipHud`, `watchAd` en `onGameOver` in `js/ui.js`.
3. [x] Reclame: `VE.sdk.rewardedAd` in `js/main.js`; nu altijd 3 s wachten. Echte reclame komt op die ene plek.
4. [x] Tests: `tests/doorgaan.spec.js`. Uitslag: TEST_REPORT.md.

# PROGRESS: Pig Farm, Butcher en geluid van varkens en zagerij, v1.21.0 (2026-12-13)

Status: gebouwd en getest (TEST_REPORT.md). Niet geüpload. Herstelpunt: tag `herstelpunt-varkens` (v1.20.2).
1. [x] Simulatie: `VE.PIGS` (alle waarden) en de gebouwen in `js/config.js`, `updatePigs` in `js/sim.js`.
2. [x] Modellen: `tools/blender/models/{pigs,pigfarm,butcher,items}.py`, varkensonderdelen in `tools/blender/lib/ve_pig.py`.
3. [x] Varkens in het hok, varkenshoeder, slager: `js/pigfarm-fx.js` (alleen beeld en geluid).
4. [x] Geluid van dichtbij: `NEARBY` bovenin `js/audio.js` (afstanden, volume, aantal tegelijk).
5. [x] AI: `js/ai/planner.js`. Uitleg, paneel, icoon: `js/ui.js`, `js/util.js`.
6. [x] Tests: `tests/varkens.spec.js` (keten, geen graan, opslaan, geluid, drukte, AI).
7. [ ] **De twee opnames ontbreken nog.** Zet `pig_farm.wav` en `sawmill_saw.wav` in `assets/sounds/` en draai
   `node tools/sfx-build.mjs pig_farm sawmill_saw`; het spel gebruikt ze dan vanzelf. Tot die tijd: losse knorretjes
   (grunt1/2) en het bestaande zaaggeluid, met dezelfde afstandsregels. De hele weg is getest met zelfgemaakte ruis.
   Bronnen: freesound.org/people/tompallant/sounds/257858 en freesound.org/people/Pagey1969/sounds/566037 (beide CC0).

# PROGRESS: grote audit en verbeterronde, v1.20.0 (2026-12-13)

Status: klaar en geüpload op 2026-12-13. Volgende stap: zie TODO.md.
- Herstelpunt: tag `herstelpunt-audit-2026-12-13` (v1.19.0) en `C:/Users/Remco/GitRepos/village-empire-herstelpunt-2026-12-13.bundle`.
- Wat er veranderd is: CHANGELOG.md. Tests: TEST_REPORT.md. Metingen: PERFORMANCE_REPORT.md. Modellen en geluid: ASSET_REPORT.md.
- ZIP om te proberen: `03. Bronmateriaal/Proefversie 2026-12-13 v1.20.0/`.
- Tests in delen draaien: `VE_PORT=4321 npx playwright test --shard=1/2` (hooguit 2 delen tegelijk; meer overbelast de computer).

# PROGRESS: multiplayer stap 1, determinisme waterdicht (2026-12-10)

Doel: met dezelfde seed en dezelfde commando's speelt elke computer en telefoon precies hetzelfde potje (zelfde bits),
de basis voor lockstep-multiplayer. Daarna: netwerklaag, server, lobby (nog niet begonnen; alleen op verzoek).

## Plan en status
1. [x] Determinismetest (ai.spec) draaien: slaagt inmiddels (de snapshotfix van de vuurwapens).
2. [x] Gevonden: desktop en mobiel gaven met dezelfde seed een ander potje (hash edb6374e tegen a504c377).
3. [x] Oorzaken opgelost:
   - `world.js`: het aantal graspollen/bloemen hing van het apparaat af en verbruikte random-getallen van de wereld,
     waardoor bomen en rotsen op mobiel anders stonden. Nu overal hetzelfde aantal getallen.
   - `wildlife.js`: mobiel had 65% van de dieren (dieren horen bij de simulatie: jagers). Nu overal even veel.
   - Nieuw `js/dmath.js` (VE.M): sin, cos, atan, atan2, exp, log, pow, hypot, sq met alleen + − × ÷ en sqrt
     (fdlibm-ports, ~1 ulp). Math.sin enz. en `**` mogen per browser (Chrome, Safari, Firefox) een fractie
     verschillen. 345 aanroepen en 104 keer `** 2` omgezet in 22 simulatie- en wereldbestanden.
   - `squirrel.js`: de houding (a.q, a.tq) zit in de status; eigen qAxis/qSlerp met VE.M in plaats van THREE.
4. [x] Nieuwe `tests/determinisme.spec.js`: geen browserwiskunde/apparaat in de simulatie (lint), VE.M nauwkeurig,
   en zelfde potje met VE.isMobile uit en aan (AI, gevecht met alle 8 eenheden, opslaan en verder): slaagt.
5. [x] Volledige suite desktop en mobiel: 345 geslaagd, 6 mislukt; daarna opgelost en opnieuw getest:
   - AI-fout (kwam door de iets andere wereld boven): de Easy-AI wachtte eindeloos met 2 ijzerstaven, terwijl een haakbus
     er 3 vraagt; hij kocht pas bij onder de 2. Nu koopt hij bij tot wat het gewenste wapen vraagt (`ai/planner.js`).
   - Geluidsbalans: één meting van een korte knal schommelt sterk; de test neemt nu de mediaan van 5. Haakbus 0,36 → 0,32
     en kanon 0,9 → 0,8 (zaten net boven de grens van de fanfare).
   - `wildlife.spec`: de testplek zonder steenkool kon een geblokkeerde ingang hebben; de test gebruikt nu dezelfde
     ingangsregels als het spel.
   - Bekend wisselvallig (willekeurige seed, ook vóór deze wijziging): eiland (zwavel 30 i.p.v. 36 als een veld niet
     past) en bergen op mobiel (139 tegen > 139). Bij herhaling geslaagd.
   - Herhaald: vuurwapens-AI, opnames (20/20), eiland + wildlife (9/9), ai.spec + determinisme (22/22): alles groen.
6. [x] Lokaal gecommit (niet geüpload).

## Let op
- Werelden van een seed zijn iets veranderd (mobiel: andere bomen; overal: wiskunde tot op de laatste bit).
  Opgeslagen spellen bevatten de hele wereld en laden gewoon.
- Safari-engine (Playwright WebKit): project `webkit` in playwright.config.js draait de determinismetest en vergelijkt
  met de hashes van de Chromium-run: exact gelijk (7a37eb28 … 0e3b214c, na opslaan db824e83).
- Firefox: gedownload, maar de Playwright-build start niet op deze Windows-versie (SideBySide-fout: assembly mozglue
  niet gevonden, ook na opnieuw installeren). Niet getest; later opnieuw proberen met een nieuwere Playwright.

# Eerder: vuurwapens en kanonnen

Bij een onderbreking: lees dit bestand, ga verder bij **Volgende stap** en doe niets opnieuw wat bij **Klaar** staat.
Niets hiervan is geüpload. Uploaden gebeurt alleen als de gebruiker "upload" zegt.

Startpunt: commit `62a5227` (vangnet, Priority-knop, menu-standaarden; lokaal, niet geüpload).

## Stap 1: tijdperk (klaar)

**Keuze: late middeleeuwen, ongeveer 1450–1500.**

Waarom:
- De wapens in het spel zijn langboog, kruisboog, strijdbijl, speer, zwaard en dolk, met maliën en schilden.
- Er zijn windmolens, een smelterij en een wapensmid, en de rangen lopen van Hamlet tot Empire.
- De Gunpowder Workshop maalt zwavel, kool en hout in een stampmolen tot buskruit. Dat is precies hoe het in
  de 15e eeuw ging.
- In die tijd verschenen naast de kruisboog de eerste echte handvuurwapens: de haakbus of **arquebus**
  (lontslot, vanaf ongeveer 1470). Het bronzen **kanon op een houten affuit met wielen** verving rond 1470
  de logge bombarde op een slede, onder andere bij het Bourgondische leger.
- Een musket (16e–17e eeuw) en een veldkanon met voorwagen zijn te laat voor deze setting.

**Nieuwe eenheden** (Engelse namen in het spel):

| Eenheid | Wapen | Rol |
|---|---|---|
| Arquebusier | Arquebus (haakbus met lontslot) | veel schade en doorboring, lange herlaadtijd, kwetsbaar van dichtbij |
| Cannon | bronzen kanon op een houten affuit met wielen, plus een kanonnier | zeer sterk tegen gebouwen en torens, groot bereik, traag, weerloos van dichtbij |

**Economie:**
- Er komt geen nieuwe grondstof bij. Gunpowder bestond al (Gunpowder Workshop vanaf rang Town, zwavel van
  de vulkaan), maar werd nog nergens gebruikt. Nu krijgt het een doel.
- Twee nieuwe wapens uit de Weapon Smith, net als Sword en Bow: **Arquebus** en **Cannon** (het kanon zelf).
  Beide vragen Gunpowder in het recept en zijn pas beschikbaar vanaf rang Town.
- Training in de Barracks gaat zoals bij de andere soldaten: één wapen plus goud.

## Plan en status

1. [x] Tijdperk bepalen (hierboven)
2. [x] Blender: bestaande modellen bekijken (items.py, combat.py, stijlgids), Blender-pad controleren
3. [x] Model arquebus (item_arquebus in items.glb) en kanon (cannon.glb), previews renderen en controleren
4. [x] Config: goederen, wapenrecepten (rang Town), SOLDIERS arquebusier/cannon, balans
5. [x] Gevecht: schieten met lange herlaadtijd, kanon tegen gebouwen, zwak van dichtbij; mondingsvuur en rook; geluid
6. [x] Weergave: arquebus in de hand (houding als kruisboog), kanon naast de kanonnier, rijdt mee
7. [x] AI: Gunpowder-keten, recepten en training van de nieuwe eenheden
8. [x] Tests: maken, aanvallen, balans tegen 1 Easy AI, console, prestaties
9. [x] Samenvatting voor de gebruiker

## Klaar
- Stap 1: tijdperk.
- Stap 2: Blender 5.3 (`C:\Program Files\Blender Foundation\Blender 5.3`), bouwen met `npm run models -- <naam>`.
- Stap 3: modellen, met previews gecontroleerd:
  - `tools/blender/models/items.py`: `item_arquebus` (haakbus, ~0,31 lang langs X) en `item_cannon` (bronzen loop als goed).
  - `tools/blender/models/cannon.py` → `public/models/cannon.glb`: nodes `cannon_carriage`, `cannon_wheel` en `cannon_barrel`
    (1112 driehoeken). Plaatsing: wielen op (±0,115; 0,11; 0), loop (draaipunt) op (0; 0,165; 0), monding naar +Z.
  - `tools/blender/render_preview.py`: preview renderen (`--cannon` zet het kanon in elkaar). Previews in `docs/previews/`.

- Stap 4: `js/config.js`: goederen arquebus/cannon (rang 3), WEAPON_RECIPES (ijzer/koper + plank + gunpowder),
  SOLDIERS arquebusier (atk 32, rate 0.22, bereik 6.5) en cannon (siege 4.5, minRange 1.6, splash 0.9), SOLDIER_ORDER,
  `VE.FUTURE_USES` weg. Pictogrammen in `js/util.js`, reservevormen in `js/models.js`, stapels in `js/fx.js`.
- Stap 5: `js/combat.js` (STYLE gun/ball, schot via `fire()`, kogel bijna direct, kanonskogel zichtbaar, splash,
  kanon dichtbij ×0,2, gebouwschade ×siege, kogels gaan door schilden), `js/fx.js` (muzzle: flits, vonken, kruitdamp;
  Balls), `js/audio.js` (procedureel gun en cannon), `js/military.js` DRILL_ACT.
- Stap 6: `js/settler-glb.js` (KIT en HOLD), nieuw `js/cannon.js` (veldkanon naast de kanonnier, wielen draaien,
  loop slaat terug), `js/main.js` en `index.html`. In de browser gecontroleerd: dorpshuis 1200 → 833 in 12 s.
- Stap 7: AI (`js/ai/difficulty.js`, `planner.js`, `army.js`, `js/sim.js` canPromote):
  - De AI wordt Town na een vaste speeltijd (`town`: Easy 40 min, Normal 30, Hard 20); hij doet geen dorpsopdrachten.
  - Daarna bouwt hij de Gunpowder Workshop, en een zwavel- of kopermijn als die in zijn land past.
  - Anders koopt hij zwavel en koperstaven op de markt.
  - Trainen gaat via `gunMix` (`VE.aiNextUnit`).
  - Met overtollig goud koopt hij planken, stammen en ijzer als die op zijn.
  - Hij bouwt geen deuren meer dicht (`keepsAccess`). De kazerne raakte laat in het spel ingebouwd: dat probleem
    bestond al eerder.
- Balans (gemeten): Arquebusier kost 97 (Swordsman 63), Cannon 135.
  - Haakbus wint op afstand en verliest van dichtbij. 8 kruisbogen (zelfde prijs) winnen van 3 haakbussen.
  - Kanon wint op afstand en verliest van dichtbij. Twee bijlvechters verslaan een kanon.
  - Kanon sloopt een dorpshuis binnen 60 s (siege 12) en heeft meer bereik dan een toren.
- Stap 8 (deels): nieuwe `tests/vuurwapens.spec.js` (keten, balans en effecten, AI 1 × Easy, beeld en rekentijd).

- Stap 8: tests.
  - `tests/vuurwapens.spec.js` slaagt op desktop en mobiel (4 + 4).
  - Volledige suite: 330 geslaagd. De fouten daarna zijn opgelost: bestaande tests verwachtten 6 wapens/eenheden
    (autotrain, kazerne, upgrades, wapens, zwavel), de snapshot nam `cannonR` en de rotsindex `dk`/`di` mee.
  - Nog open:
    - `ai.spec` determinisme faalde al eerder en staat op de verbeterlijst.
    - eiland en zwavel vallen soms net buiten een drempel door de willekeurige wereld per test.
      Op de vorige commit en nu slagen ze allebei 8 van de 8 keer.
- Wijzigingen bij `strong`: arquebusier is sterk tegen swordsman, cannon tegen arquebusier.
  De kazernetest staat toe dat een eenheid met `minRange` (het kanon) geen `strong`-tegenstander heeft:
  die is van dichtbij weerloos.

## Vervolg: echte opnames (gebruiker akkoord, 2026-12-10)
- Haakbus: `gun1` (Freesound 234869, mlsulli, echte musket bij een optreden; lontslot vooraf eraf) en
  `gun2` (Freesound 538795, bruno.auzet, oude musket buiten in de bergen). Kanon: `cannon1` en `cannon2`, twee schoten
  uit Freesound 553240 (t-man95, kanon op een Middeleeuws feest in België, 197,45 s en 613,1 s). Allemaal CC0.
- Afgewezen: 347647 en 187767 (oversturing tot 0 dBFS).
- `tools/sfx-build.mjs` kan nu een beginpunt (`start`) bij gewone geluiden en bouwt met namen alleen die geluiden.
- `js/audio.js` REC: gun 0,36, cannon 0,9 (gemeten: haakbus 0,05, kanon 0,05, fanfare 0,06). De procedurele knal
  blijft de reserve. `tests/opnames.spec.js` controleert nu ook buskruit tegen fanfare en zwaarden.
- Tests: opnames, vuurwapens en geluid slagen op desktop en mobiel.

## Klaar en gecommit
- Lokaal gecommit als 34f8a80 (niet geüpload).

## Volgende stap
- Niets meer in deze opdracht. Uploaden alleen als de gebruiker "upload" zegt.
