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

## 3. Soldaten-armature en gevechtsclips in Blender (te doen)

## 4. Animaties gekoppeld aan gevechten, effecten en geluid (te doen)

## 5. Performance, savegames en visuele beoordeling (te doen)
