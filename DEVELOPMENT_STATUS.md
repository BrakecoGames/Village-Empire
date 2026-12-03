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

## 2. Waterval en beekjes (te doen)

## 3. Soldaten-armature en gevechtsclips in Blender (te doen)

## 4. Animaties gekoppeld aan gevechten, effecten en geluid (te doen)

## 5. Performance, savegames en visuele beoordeling (te doen)
