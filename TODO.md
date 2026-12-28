# TODO

## Nu
- [ ] `pig_farm.wav` en `sawmill_saw.wav` in `assets/sounds/` zetten en `node tools/sfx-build.mjs pig_farm sawmill_saw` draaien.
- [ ] Echte reclame na een nederlaag: `VE.sdk.rewardedAd` in `js/main.js` (CrazyGames en Poki); nu 3 s wachten (`VE.AD.test`).

- [ ] Bannerreclame aanzetten na goedkeuring voor de volledige lancering: `VE.BANNER.mode = 'live'` in `js/config.js` (nu `'off'`),
      daarna testen in de testomgeving van CrazyGames. Kies bij het indienen de optie voor opslaan met de Data Module.

## Later
- [ ] Poki: de koppeling is alleen met een nagemaakte SDK getest. Testen in Poki Inspector; reclamepauzes zijn niet ingebouwd.
- [ ] CrazyGames: geluidsknop van de website testen in de CrazyGames-testomgeving.
- [ ] Trage telefoon met 160 bewoners: ~20-25 fps bij een 6x vertraagde processor. Volgende stap: gebouwen samenvoegen per blok.
- [ ] Testen op een echte telefoon en in Firefox (de Playwright-Firefox start niet op deze computer).
- [ ] Multiplayer: netwerklaag (alleen op verzoek).
