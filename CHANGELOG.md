# Changelog

## v1.27.1 (2026-12-29)
- Bouwbalk: de Sawmill staat nu direct naast de Woodcutter.
- Storehouse, Palisade, Gate, Stone Mine, Coal/Iron/Copper/Gold Mine en Watchtower hebben een plaatje van het echte gebouw in plaats
  van een emoji, ook in het infovenster. Elke mijn toont een brok van zijn eigen erts. Ook Stone Wall en Stone Gate hebben er een.
  De plaatjes komen uit de 3D-modellen van het spel: `node tools/icons.mjs`.

## v1.27.0 (2026-12-29)
- Nieuw: een Palisade is om te bouwen tot een stenen muur (Stone Wall), en een Gate tot een stenen poort (Stone Gate). Klik op een
  stuk en kies "Whole wall to stone" voor het hele aaneengesloten stuk, of "This piece to stone" voor alleen dat stuk. Kan vanaf de
  rang Village en kost 2 stenen per stuk, ook voor de poort.
- Dragers brengen de stenen en een bouwer bouwt om. Het hout blijft staan tot het steen klaar is, dus er valt geen gat. Is er te
  weinig steen, dan gaat de rest verder zodra er steen bij komt. Stoppen kan met "Stop rebuilding".
- Steen is drie keer zo sterk: muur 660 (hout 220), poort 840 (hout 280). Vijanden kiezen liever een houten stuk of een omweg.
- De muur en poort zijn gemaakt met delen uit KayKit Medieval Hexagon Pack (Kay Lousberg, CC0). Waar steen op hout aansluit, staat
  een stenen pilaar.
- Het paneel van een hek of poort laat nu de sterkte zien.
- Bestaande saves blijven werken; hekken daarin zijn gewoon van hout en om te bouwen.

## v1.26.1 (2026-12-28)
- Een opgeslagen dorp gaat niet meer verloren als CrazyGames traag reageert. Het laadscherm wacht tot 10 seconden (was 2,5) terwijl
  de modellen laden. Komt de site nog later, dan verschijnt het dorp alsnog. Is er dan al een ander dorp begonnen, dan kiest de
  speler welk dorp blijft; tot die tijd wordt niets overschreven en staat het spel stil. Hetzelfde geldt bij inloggen tijdens het spelen.
- Plekken voor bannerreclame zijn voorbereid volgens de regels van CrazyGames, maar staan uit: er wordt niets aangevraagd of getoond.
  Alleen op het startscherm en bij Victory/Defeat, nooit tijdens het spelen. Testvakjes bekijken kan lokaal met `?banner=test`.
- CrazyGames krijgt nu ook bij een overwinning door dat het spelen even stopt.
- De bouwbalk is zo breed als nodig: op computer en tablet staan alle gebouwen van een tabblad naast elkaar, zonder schuifbalk.
  Op smallere computerschermen schuift hij iets naar links, zodat het kaartje vrij blijft.

## v1.26.0 (2026-12-27)
- De kolen-, ijzer-, koper- en goudmijn hebben het mijnmodel uit KayKit Medieval Hexagon Pack (Kay Lousberg, CC0), met de
  ertskleur per mijn. Op level 3 staat er een katrolbok bij.
- Nieuw: de Well (waterput). Een dorpeling draait emmers water omhoog; dragers brengen ze naar de Bakery. Eén put is genoeg
  voor twee bakkerijen.
- De Bakery heeft nu meel en water nodig: 1 meel + 1 water → 2 brood. In een oude save heeft elke bakkerij nog 4 emmers
  staan; zonder put verschijnt een tip met een knop om er een te bouwen.
- Nieuw: de Palisade en de Gate. Kies begin en eind, de stukken ertussen komen er vanzelf bij, en bouw door vanaf de hoek.
  Rotsen en water sluiten het hek vanzelf aan. Eigen dorpelingen gaan door de poort, of klimmen over het hek als de poort te ver om is; vijanden moeten het hek eerst
  kapothakken. Zonder poort klimmen dorpelingen er langzaam overheen, zodat een dorp zich nooit insluit.
- Computertegenstanders bouwen wel putten, maar geen hekken.
- Nieuwe opdracht in het Village Charter: bouw een Well.

## v1.25.1 (2026-12-27)
- De decoratieve rotsen (losse rotsblokken, kiezels, rotskoppen, richels, puin en klifwanden) zijn opnieuw gemaakt uit de
  rotsen van KayKit Forest Nature Pack. Ze passen nu bij de winbare stenen. Ze zijn donkerder en hebben gedempt mos; stenen
  die de Quarry kan hakken zijn kaal.
- Ze staan op dezelfde plekken als eerst; alleen op steile randen kan een enkele rots erbij komen of wegvallen.
- Het model heeft ongeveer de helft van de driehoeken en is 129 KB in plaats van 205 KB.

## v1.25.0 (2026-12-26)
- De winbare stenen zijn vervangen door de rotsen uit KayKit Forest Nature Pack (Kay Lousberg, CC0). Ze staan niet meer één
  per tegel op een rij, maar in natuurlijke groepen: grote en kleine door elkaar, sommige tegen elkaar aan, de grootste
  meestal in het midden. Oude saves krijgen ze vanzelf.
- Bij elke gewonnen steen slinkt de groep: eerst verdwijnen de kleine stenen, dan krijgt de grote lichte hakvlakken, en aan
  het eind blijft er puin over.
- De steenhouwer staat naast de steen, kijkt ernaar en raakt hem met zijn houweel.
- De kaart, de hoeveelheid steen en de startplekken zijn gelijk gebleven.

## v1.24.0 (2026-12-26)
- Soldaten kunnen zelf verkennen. Met + en − in het soldatenpaneel of de Barracks kies je hoeveel; de knop Scout stuurt de gekozen
  soldaten. Elke verkenner zoekt een eigen richting, vecht als hij een vijand tegenkomt en mijdt vijandelijk gebied. Is alles
  bekend wat te voet bereikbaar is, dan loopt hij terug naar zijn plek. Een ander bevel stopt het verkennen.
- In het bouwmenu staat op elke kaart een cijfer: hoeveel van dat gebouw je hebt staan. Een bouwplaats telt pas mee als hij af is.
- Bewoners pakken goederen zichtbaar op en leggen ze zichtbaar neer: omdraaien, door de knieën, vastpakken, optillen en dan
  pas lopen. Het goed blijft op zijn plek tot de handen het raken en ligt daarna waar het is neergezet. Dit geldt voor alle
  goederen, dragers, bouwers en vakmensen. Een stam of steen (0,6 s) gaat langzamer dan een brood of vis (0,45 s).
- Nieuwe bewoners: de figuren van KayKit (Kay Lousberg, CC0), met ellebogen en knieën. Zes figuren; gezicht, haar, leer en
  metaal zijn origineel, de stof (cape, sjaal of kleding) heeft de kleur van het beroep. Bij tegenstanders de spelerskleur.
- Soldaten hebben een nieuwe uitrusting: ridderhelm, vizier, berenmuts, masker, pijlenkoker en schilden in hun eigen kleur.
- Lopen, hakken, houwen, hameren, spitten, zwaaien en juichen komen uit de KayKit-animaties; de rest is opnieuw afgesteld.
- Alle 27 easter eggs, de kerstmutsen (nieuw model, past op elk hoofd), het gereedschap en de visser met hengel zijn er nog. De spade zit nu goed om in de hand.
- Dragers lopen iets sneller, zodat het dorp bijna evenveel maakt als eerst (gemeten: ongeveer 2% minder vervoer).
- Bij een lege stapel kon het tekenen van een voorwerp een fout geven; dat is hersteld.
- Waarden: `VE.HAND` in `js/handling.js`, figuur per beroep in `FIG` en `KIT` in `js/settler-glb.js`.

## v1.23.0 (2026-12-25)
- Kerstversie, elk jaar vanzelf van 18 december tot en met 2 januari: sneeuw op de grond, bomen, rotsen en daken, vallende
  vlokken en sneeuwpoppen. Bekijken buiten die tijd kan met `?xmas=1` achter het adres (`?xmas=0` zet het uit).
- Kerstbomen in het bos met ballen, slingers, lampjes en een ster; een grote boom met pakjes bij elk dorpshuis.
- Elk gebouw heeft lampjes en een groene slinger langs het dak; veel dorpelingen dragen een kerstmuts.
- Herten en reeën hebben een rode neus; alle herten hebben een gewei.
- 24 cadeautjes liggen verstopt rond je dorp. Tik ze aan voor goud, planken, steen, brood of vis; alle 24 geeft 250 goud extra.
- De kerstman vliegt af en toe met zijn slee over het dorp en laat een pakje met 30 goud vallen.
- Waarden: `VE.Xmas.FROM`, `TO` en `GIFT` in `js/christmas.js`.

## v1.22.0 (2026-12-25)
- Bijna door de planken heen? Dan staat er een duidelijke tip in beeld met een knop: bouw een Sawmill. Staat die al in
  aanbouw, dan kun je hem met één tik voorrang geven. Zonder stammen en zonder Woodcutter wijst de tip naar de Woodcutter.
- Niemand loopt meer vast. Is er bijna geen plank of steen meer en wordt er niets nieuws gemaakt, dan brengen de buren
  langzaam wat (tot 3). Ligt het dorp stil van de honger, dan delen ze wat brood. Dit geldt ook voor de tegenstanders.
- Na een nederlaag kun je verder met hetzelfde dorp, zo vaak je wilt: 'Watch a short ad and keep playing'. In deze
  testversie is dat 3 seconden wachten. Het dorpshuis staat er dan weer, de vijand trekt zich terug en valt 5 minuten niet
  aan (elke volgende keer 1 minuut langer, hooguit 10).
- 'Back to menu' na een nederlaag gooit het dorp niet meer weg; met Continue kies je later alsnog.
- De houthakker hakt twee keer zo lang tot de boom valt, en even lang tot de stronk in stukken is.
- Waarden: `VE.PLANK_WARN`, `VE.AID`, `VE.CONTINUE` en `VE.AD` in `js/config.js`.

## v1.21.0 (2026-12-13)
- Nieuw: de Pig Farm. Dragers brengen graan, de varkens groeien en krijgen biggen, tot 6 in een hok (7 en 8 na een upgrade).
  Zonder graan staat alles stil. Elk varken loopt echt rond in het hok en wordt zichtbaar groter.
- Nieuw: de Butcher maakt van elk varken 3 vlees. Vlees telt mee als voedsel. De slager staat buiten bij zijn hakblok.
- Nieuwe grondstof 'Pigs' in de balk, de opslag en de handel. Beide gebouwen zijn er vanaf de rang Village.
- Tegenstanders bouwen en gebruiken beide gebouwen ook.
- Varkens en zagerij hoor je alleen van dichtbij: geleidelijk zachter en ver weg helemaal stil. Hooguit 2 varkensboerderijen
  en 3 zagerijen tegelijk.
- Alle waarden staan bij elkaar: `VE.PIGS` in `js/config.js`, de geluidsafstanden in `NEARBY` in `js/audio.js`.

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
