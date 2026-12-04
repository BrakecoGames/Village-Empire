# Development status: gevechten, auto-train, waterval en beekjes

Gestart op 2026-12-03. Back-up voor dit werk:
- tag `checkpoint-voor-gevechten-waterval` (commit `b5583f9`, met de nieuwe muziek, nog niet geüpload);
- bundle `C:\Users\Remco\GitRepos\backups\village-empire-2026-12-03.bundle`.

Niets hiervan is geüpload. Uploaden gebeurt alleen op verzoek.

## 1. Auto-train in de kazerne (klaar)

Code:
- `js/military.js`: `setAutoTrain`, `autoTrain`, `freeWeapons`, `freeRecruits` en `VE.AUTO_WHY`.
- `js/sim.js`: één beoordeling per seconde per kazerne.
- `js/commands.js`: opdracht `setAutoTrain`.
- `js/army-ui.js`: schakelaar en type-chips.
- `style.css`.

Hoe het werkt:
- Schakelaar "Auto-train available soldiers". Per type aan/uit met chips.
- Zet alleen iemand in de wachtrij als alles er is:
  - een vrij wapen (gerekend over alle eigen kazernes, dus nooit een wapen twee keer);
  - een vrije oefenplek (capaciteit);
  - een vrije dorpeling boven de 3 dragers;
  - genoeg goud.
- Kiest het type waarvan er het minst zijn (soldaten plus wachtrij).
- Redenen die het paneel toont: Waiting for weapons, Waiting for available recruits, Training in progress,
  Barracks capacity reached, Not enough gold, No soldier types selected.
- Opgeslagen als `at: { on, off: [...] }` per kazerne. Oude saves laden met auto-train uit.
- Tests: `tests/autotrain.spec.js` (4 tests × desktop/mobiel). `tests/kazerne.spec.js` blijft groen.

## 2. Waterval en beekjes (klaar, eerste versie)

Alleen nieuwe werelden (generator 5, `VE.GEN = 5`); oude saves houden hun eigen terrein (getest).

Code:
- `js/streams.js`:
  - `World.makeFalls`/`tryFalls`: plek kiezen, terrein uithouwen en de beekjes zoeken;
  - waterbands met shader, oevers, instanced steentjes, deeltjes.
- `js/landmarks.js`: `falls_mtn`.
- `js/worldgen.js` en `js/config.js`: aanroep en `VE.GEN = 5`.
- `js/fx.js`: rimpels, kleine spatten, nevel.
- `js/sim.js`: niet bouwen op een beekje.
- `js/minimap.js`.

Blender (`tools/blender/models/landmarks.py`):
- `falls_mtn`: 1740 driehoeken, de rotswand met een richel;
- `falls_pool`: 838 driehoeken, de poelrand;
- `stream_stone`: 20 driehoeken.

Plek en terrein:
- Altijd aan de voet van een berg die achter de richel verder oploopt.
- De wand, de richel en de kom worden in het terrein uitgehouwen; de rotsen zitten deels in de helling.

Beekjes:
- Het bovenste beekje loopt van een bron naar de richel.
- Het onderste kronkelt vanaf de poel bergaf naar een meer, rivier of zee.
- Beide beekjes slijten een bedding uit die overal bergaf loopt.
- Begaanbaar voor iedereen, zonder omweg. Wie erdoor loopt maakt rimpels en spatjes.

Gevonden en opgelost: `landmarks.js` stond twee keer in `index.html`, waardoor alles dubbel werd geladen en
bijgewerkt.

Tests: `tests/waterval.spec.js`
- 24 kaarten;
- aansluitingen;
- padvinden;
- lopen door een beek;
- niet bebouwbaar;
- oude save;
- beelden op desktop en mobiel.

De generatie kost gemiddeld 5–9 ms extra.

## 3. Soldaten-armature en gevechtsclips in Blender (klaar)

Gedeeld skelet: `tools/blender/lib/ve_rig.py` maakt één armature `Armature_ve` met botten `rig_*`
(root, hips, benen, torso, hoofd, armen, beide handen, carry). Elk bot staat in rust rechtop met roll 0, zodat
clips dezelfde assen gebruiken als de game. De meshdelen zijn star geskind (gewicht 1 per bot).

- `settler.glb` (`tools/blender/models/settler.py`): dorpelingen en soldaten, nu met armature en skin.
  Werk- en loopclips zoals voorheen. Bestand 1030 KB (was 766 KB) door de skin-attributen.
- `combat.glb` (`tools/blender/models/combat.py`, nieuw): alleen het skelet en 21 gevechtsclips,
  162 KB. Gelijke keys worden bij de export weggelaten.
  - Algemeen: `c_stance`, `c_ready`, `c_run`, `c_block`, `c_hit`, `c_stagger`, `c_death`, `c_victory`.
  - Zwaard: horizontale slag, slag van boven, steek, pareren.
  - Speer: verdedigende houding, steken met terugtrekken, steek van boven.
  - Strijdbijl: klap van boven, zwaai opzij.
  - Dolken: links-rechts combinatie, snee.
  - Boog: pijl pakken, opleggen, uittrekken, richten, loslaten, zakken (één clip, loslaten op 0.62).
  - Kruisboog: schot met terugslag, opspannen, weer richten.
  - Vuurwapens bestaan niet in het spel; daarvoor zijn geen clips gemaakt.
- `tools/blender/verify-glb.mjs` accepteert nu een GLB met alleen animaties.
- Bouwen: `npm run models -- combat`.

## 4. Animaties gekoppeld aan gevechten, effecten en geluid (klaar)

Code: `js/combat.js`, `js/settler-glb.js`, `js/fx.js`, `js/audio.js`.

Simulatie (deterministisch, vaste ticks, `this.rand`; zit in de snapshot):
- Een aanval is een clip met een klapmoment (`VE.COMBAT_CLIPS`, gelijk aan combat.py). De schade valt pas op dat
  moment; stapt het doel net weg, dan is het een misser (zoef).
- Boog en kruisboog laten op het klapmoment de pijl los; de schade valt als de pijl aankomt
  (`sol.inc`, zelfde vliegtijd als de zichtbare pijl). De pijl volgt het doel en verdwijnt bij een treffer.
- Verdedigen: zwaardvechter en speerman vangen klappen en pijlen op met het schild, de zwaardvechter pareert ook
  met de kling. Dat kan als hij de aanvaller aankijkt en niet midden in een eigen slag zit. Schade × 0,3.
- Reacties: `c_hit`, of `c_stagger` bij bijl en kruisboog (dan ook iets later terugslaan).
- Benaderen: elke soldaat zoekt een eigen plek rond de vijand, aan zijn eigen kant, op de juiste afstand.
  Korte afstanden in een vrije rechte lijn gaan zonder padzoeker.
- Soldaten die stilstaan duwen elkaar zacht opzij, en alleen naar begaanbare tegels.
- Kameraden binnen 4 tegels van een gevecht schieten te hulp. Na de laatste vijand juicht de winnaar
  (`c_victory`) en loopt dan terug naar zijn wachtplek.
- Variatie: de aanvalsclip wordt willekeurig gekozen, het ritme wijkt ±6% af, en bij het begin van een gevecht
  klinkt een strijdkreet.

Beeld (renderer):
- De clips uit `combat.glb` worden op botnaam aan de bestaande clips toegevoegd.
- Volgorde: aanval, reactie, juichen, rennen naar de vijand, gevechtshouding per wapen. Overvloeien zoals altijd.
- Wie sneuvelt valt om (`c_death`), blijft 5,5 s liggen en zakt weg. Geen bloed.

Effecten:
- Vonken bij metaal op metaal.
- Een korte lichtflits op het klappunt, groter als de camera verder weg is (leesbaar van ver).
- Stofjes bij de voeten en stof bij het omvallen.
- Splinters bij klappen op gebouwen.

Geluid (gesynthetiseerd): `clang`, `shieldhit`, `swish`, `thump`, `xbow`, `bodyfall`, `cry` (strijdkreet);
`bow` bestond al.

Tests: `tests/gevecht.spec.js`
- Alle 36 combinaties van types:
  - schade alleen op het klapmoment;
  - pijlen raken bij aankomst;
  - alle aanval-, verdedigings- en reactieclips komen voor.
- Groot gevecht 2 × 150:
  - eindigt;
  - nauwelijks soldaten op elkaar;
  - 1,4 ms per simulatiestap;
  - deterministisch;
  - snapshot midden in het gevecht.
- Beeld dichtbij en van ver, omvallen, en CPU-tijd per beeld met 300 soldaten.

## 5. Performance, savegames en visuele beoordeling (klaar)

Performance:
- Groot gevecht 2 × 150: 1,4 ms per simulatiestap. Eerst was dat 27 ms; dat kwam door de padzoeker bij het
  achtervolgen. Korte afstanden in een vrije rechte lijn gaan nu zonder padzoeker.
- Met 300 vechtende soldaten in beeld kost de CPU-kant (simulatie plus animaties) ongeveer 7 ms per beeld.
- De headless test rendert in software en zegt daarom niets over de GPU.
- `combat.glb` is 162 KB. `settler.glb` werd 260 KB groter door de skin.

Savegames:
- Gevechtsvelden staan alleen in de snapshot (JSON); `serializeSoldiers` is onveranderd.
- Oude saves laden goed (`opslag.spec.js`, `waterval.spec.js`).
- Lijken zijn alleen beeld en worden niet opgeslagen.

AI (oude fouten die met de nieuwe kaarten naar boven kwamen, `js/ai/planner.js`):
- Planken-impasse: planken worden bewaard voor de zagerij. Zit de AI toch vast, dan breekt hij een andere
  bouwplaats af.
- De smid komt pas na een werkende kazerne. Staat er een kazerne, dan krijgt de wapenketen voorrang.
- De AI kiest alleen bereikbare bouwplekken. Een onbereikbare bouwplaats breekt hij af en die plek slaat hij over.

Getest: alle relevante specs groen op desktop en mobiel (ai, gevecht, kazerne, characters, autotrain, models,
opslag, waterval).

Frustum culling (`js/settler-glb.js`):
- Dorpelingen en soldaten buiten beeld worden niet gesampeld en niet getekend; de marge is 2,5 tegels, voor speren
  en schaduwen aan de rand.
- 300 soldaten buiten beeld kosten 0,1 ms in plaats van 3 ms per beeld. De test staat in `gevecht.spec.js`.

Bekend: `kazerne.spec.js` kan op mobiel wisselvallig zijn als er meerdere testbestanden tegelijk draaien (de tests
lopen in echte tijd). Los gedraaid slaagt hij steeds (3 × herhaald: 12/12).

## 6. Rotsblokken en steenafzettingen (Quarry) uit Blender (klaar)

Gestart op 2026-12-04. Back-up: tag `checkpoint-voor-rotsen` (commit `74d8f02`, live versie 1.15.1). Niet geüpload.

Aanleiding: de oude rotsen hadden scherpe punten en driehoekige uitsteeksels, en losse stukjes (korstmos op de
rotskop) zweefden boven de grond.

Modellen (Blender, bpy):
- `tools/blender/lib/ve_rocks.py`: gedeelde bouwsteen. Convex omhulsel van gelijkmatig verdeelde punten (geen
  spitse punten), brede breukvlakken, alle randen afgeschuind (percentage van de rand), lichte ruis, kleur per vlak:
  grijstinten met wat bruin en groen, mos in samenhangende plekken op de bovenkant, donkere voet, subtiele scheuren.
  Elk los deel loopt door tot onder het maaiveld en wordt daarop gecontroleerd bij het bouwen (`check_grounded`).
- `models/crags.py` → `crags.glb` (200 KB, 7 334 driehoeken): 8 losse rotsblokken (`rock_a…h`), 3 kiezels en de
  formaties `tor`, `outcrop`, `ridge`, `scree`, `cliff` (allemaal opnieuw, in dezelfde stijl).
- `models/deposits.py` → `deposits.glb` (167 KB, 4 624 driehoeken): 5 steensoorten (graniet, zandsteen, kalksteen,
  leisteen, basalt) × 3 stadia (vol, deels gewonnen, bijna op) plus puin. Lichte zaagvlakken en ruw behakte blokken
  aan de voet maken ze herkenbaar als grondstof. 180–360 driehoeken per afzetting.
- Export zonder normalen (`export_glb(normals=False)`): gedeelde hoekpunten, ruim drie keer kleiner. De game
  rekent vlakke normalen uit. `verify-glb.mjs` waarschuwt daar niet meer over als geen enkele mesh normalen heeft.

Game:
- `js/rocks.js` (nieuw):
  - `VE.groundRock`: de rots volgt de helling deels en zakt tot elk punt van zijn voet onder het terrein zit.
  - Afzettingen: de steensoort volgt de streek (vulkaan basalt, bergen leisteen/graniet, kust zand/kalksteen)
    en volgt uit de tegel, dus niets nieuws in de save. Stadium volgt uit de hoeveelheid; daarnaast krimpt de
    afzetting bij elke gewonnen steen. Op = weg, met puin (alleen beeld, verdwijnt als er later iets komt).
  - Eén InstancedMesh per soort+stadium met gedeelde geometrie en materiaal; alleen wat in beeld is gaat naar de GPU.
  - Spelregels (`w.rock`, hoeveelheden, bereikbaarheid, keuze door de groeve, opslaan) zijn niet veranderd.
    Lukt het laden niet, dan blijft het oude procedurele rotsblok.
- `js/crags.js` (herschreven): losse rotsblokken ook op grasland en kust (vaker aan de voet van de bergen, niet bij
  de startplek), buren nooit hetzelfde model, kiezels rond rotsblokken, formaties en afzettingen. Weg als er later
  een gebouw, akker, boom of uitgesleten pad komt.
- `index.html`: `js/rocks.js` vóór `js/crags.js`.

Tests: `tests/rotsen.spec.js` (5 tests × desktop/mobiel):
- 6 kaarten: alles uit Blender, niets zweeft (voet overal onder het terrein), nooit op bezette tegels, buren
  verschillend, alle 8 rotsblokken en 5 steensoorten komen voor, gedeelde geometrie;
- groeve: stadia 0 → 1 → 2, elke slag kleiner, op = weg met puin; echte groeve wint steen zonder "Cannot reach";
- opslaan en laden: hoeveelheden en stadia gelijk, save-formaat ongewijzigd (`[tegel, hoeveelheid]`);
- prestaties: hooguit één draw call per model, geen nieuwe geometrieën per wereld;
- beelden: `tests/screenshots/<project>/rotsen-*.png` (vlak, helling, berg, afzetting, midden en ver).
- `tests/eiland.spec.js` bijgewerkt: `boulders` heet nu `rock_a…h` (ook op gras en strand), hoogtes uit `VE.cragInfo`.

Resultaten (2026-12-04):
- `rotsen.spec.js` + `models.spec.js`: 46/46 groen op desktop en mobiel.
- Regressie (opslag, bergen, natuur, wereld, game, eiland, paden, houthakken): groen, op twee punten na die niets met
  rotsen te maken hebben:
  - `eiland.spec.js` "brede stranden" (314 < 450): faalt ook op de checkpoint `74d8f02`; bestaand.
  - `opslag.spec.js` "startvoorraad" faalde één keer per project; daarna 3/3 groen, op de checkpoint ook 3/3:
    wisselvallig (de houthakker loopt in gesimuleerde tijd met toeval).
- Zweven: hoogste voetpunt van alle rotsen op 6 kaarten ligt onder het terrein (≤ 0,000; afzettingen ≤ −0,012).
- Prestaties (N = 208, desktop): rotsen kosten 8 draw calls en 3–13k driehoeken in beeld; alle afzettingen tekenen
  zonder culling kostte eerst 180k driehoeken. Geen nieuwe geometrieën bij een nieuwe wereld (32 gedeeld).
