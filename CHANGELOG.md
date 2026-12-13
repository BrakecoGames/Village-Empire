# Changelog

## v1.20.2 (2026-12-13)
- Nieuw hamergeluid bij het bouwen en verbeteren: zes losse klappen op hout uit 'Hammer Wood Fast' van YevashenPillay
  (Freesound, CC BY 4.0). De maker staat onder 'How to play' en in public/sfx/BRONNEN.md; die vermelding is verplicht.
- De smid en de smelter houden hun eigen, metalen hamerslag.

## v1.20.1 (2026-12-13)
- De modellader (GLTFLoader) en de lettertypen Nunito en Cinzel Decorative staan nu bij het spel zelf (`vendor/`). Het spel
  haalt niets meer op bij jsdelivr of Google Fonts; de modellen en letters laden ook als die websites niet bereikbaar zijn.
- Licenties van deze bestanden: `vendor/LICENSES.txt`.

## v1.20.0 (2026-12-13)

### Opgelost: het dorp kon voorgoed vastlopen
- Volle Storehouses legden alle productie stil. Een Storehouse houdt nu een kwart vrij voor goederen waar er weinig van zijn.
- De markt verkocht alleen eten en wijn. Nu verkoopt hij bij volle opslag ook overschot (hout, steen, graan ...);
  per markt uit te zetten ("Sell surplus when full"). Goederen gaan om de beurt, het meeste overschot eerst.
- Alle bewoners konden een baan krijgen, waardoor niemand meer droeg. Er blijven nu altijd 2 dragers vrij.
- Uitgeputte mijnen stopten helemaal, waardoor opdrachten onhaalbaar werden. Ze leveren nu 4x zo traag door.
- Een jachtgebied raakte leeg en bleef leeg. Er komt nu langzaam nieuw wild.
- Houthakkers en steenhouwers bleven een onbereikbare boom of rots proberen. Ze kiezen nu een andere.
- Kopen of een beloning ophalen bij volle opslag: de goederen verdwenen. Kopen wordt nu geweigerd met uitleg, en het deel
  van een beloning dat niet past wordt in goud uitbetaald.
- Boswachters vonden in een druk dorp geen grond meer. Ze planten nu ook op een licht spoor (nooit op een echt pad).

### Spel en bediening
- Dorpsupgrades hebben 6 in plaats van 4 niveaus (laat in het spel was er niets meer om goud aan uit te geven).
- Handel: ook 10 tegelijk kopen. Duidelijkere teksten bij volle opslag, te weinig bewoners en een wachtende markt.
- Village Charter: open opdrachten bovenaan. Sluitkruis in lange vensters. Eigen begroeting in een potje met tegenstanders.
- Een potje met tegenstanders wordt meteen bij het begin opgeslagen (voorheen pas bij de eerste automatische opslag).

### Beeld
- Drukke dorpen: straten met gras ertussen in plaats van een zandvlakte.
- Meren: geen donkere, hoekige vlekken meer. Zwevende cijfers gaan onder de knoppen door.

### Geluid
- Volumeregelaar voor geluidseffecten. Stil als het tabblad verborgen is.

### Techniek
- Geheugenlek gedicht: elk nieuw spel hield ongeveer 68 MB van het vorige vast.
- Minder haperingen; beeldkwaliteit past zich aan bij een traag apparaat.
- three.js zit in het spel zelf (vendor/). CrazyGames-SDK alleen waar die hoort; koppeling voor Poki voorbereid.
- Opgeslagen spellen van eerdere versies blijven werken.

Oudere versies: zie `versie.txt` in de archiefmappen en `git log`.
