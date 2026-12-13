# TODO

## Eerst
- [ ] Nieuwe versie uitbrengen (alleen als de gebruiker "upload" zegt): `npm run release -- minor`, commit, push, `npm run archive`.
- [ ] GLTFLoader.js (jsdelivr) en de lettertypen (Google Fonts) ook lokaal zetten. Downloaden vraagt toestemming van de gebruiker.
      Zonder GLTFLoader start het spel wel, met de eenvoudige modellen; zonder de lettertypen met systeemletters.

## Later
- [ ] Poki: de koppeling is alleen met een nagemaakte SDK getest. Testen in Poki Inspector; reclamepauzes zijn niet ingebouwd.
- [ ] CrazyGames: geluidsknop van de website testen in de CrazyGames-testomgeving.
- [ ] Trage telefoon met 160 bewoners: ~20-25 fps bij een 6x vertraagde processor. Volgende stap: gebouwen samenvoegen per blok.
- [ ] Testen op een echte telefoon en in Firefox (de Playwright-Firefox start niet op deze computer).
- [ ] Multiplayer: netwerklaag (alleen op verzoek).
