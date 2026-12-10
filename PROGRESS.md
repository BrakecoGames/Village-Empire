# PROGRESS: vuurwapens en kanonnen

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
