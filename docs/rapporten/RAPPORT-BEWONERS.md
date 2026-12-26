# Bewoners: rapport (v1.24.0, 2026-12-26)

*Vervangt de zelfgemaakte bewoners van v1.23.0. Herstelpunt: tag `voor-bewoners-1.24.0`.*

## Keuze
Gekozen zijn de originele figuren van **KayKit Adventurers 2.0 (FREE)** met de kleur van het beroep op de stof. Bron, maker en
licentie (CC0) staan in [vendor/LICENSES.txt](../../vendor/LICENSES.txt); de licentietekst zit ook in de pakketten zelf.

## Aanpak
- **Figuren:** rogue, rogue met capuchon, ranger, barbarian, mage en knight. Losse accessoires: berenmuts, helm, vizier,
  tovenaarshoed, masker en pijlenkoker. Elk in een volle (~2.300 driehoeken) en een lichte vorm (~700).
- **Skelet:** 17 nodes, nieuw zijn ellebogen, knieën en voeten. Alles komt uit scripts: [settler.py](../../tools/blender/models/settler.py),
  [combat.py](../../tools/blender/models/combat.py) en [ve_kaykit.py](../../tools/blender/lib/ve_kaykit.py).
- **Tekenen** ([settler-glb.js](../../js/settler-glb.js)): één `InstancedMesh` per figuur of accessoire. De botten van alle bewoners
  staan in één textuur en de vertex-shader buigt het figuur. Draw calls hangen dus niet af van het aantal bewoners.
- **Reserve:** laadt het model niet of is er geen WebGL2, dan blijven de eenvoudige bewoners in beeld.

## Oppakken en neerleggen
- De duur zit in de simulatie ([handling.js](../../js/handling.js)): zwaar 0,6 s, gewoon 0,5 s, licht 0,45 s, in vaste ticks. Het goed
  wisselt precies op het moment van de greep van eigenaar. De toestand gaat mee in saves en snapshots.
- Het beeld ([handling-fx.js](../../js/handling-fx.js)) zet handen en voeten met inverse kinematica: de voeten blijven staan, de handen
  gaan naar het voorwerp. Lange stukken worden op twee plekken langs hun as vastgepakt.
- **Productie** over dezelfde speeltijd tegenover v1.23.0: vast dorp −1,7% productie en −2,1% vervoer. Potjes met alleen
  AI-dorpen: −3,4% na 5, −5,3% na 10 en −7,7% na 15 minuten (dat laatste schommelt sterk per potje).
- **Bijgesteld** om dat verschil klein te houden: lopen met lading 0,92 → 1,1, lopen naar het werk 1 → 1,06, rust na een levering
  1,0 → 0,4 s, wachten zonder werk 0,2 → 0,05 s.

## Inhoud
| | |
|---|---|
| Uiterlijk | 6 figuren; dragers krijgen vast een van vijf, met eigen lengte en breedte. Huid en haar zijn die van het figuur |
| Beroepen | kleur op de stof en gereedschap; houthakker met berenmuts, koopman met tovenaarshoed, jager met pijlenkoker, wachter met helm |
| Animaties | 32 clips voor bewoners, 21 voor soldaten; overgang 0,18 s |
| Easter eggs | alle 27, bij ongeveer 13% van de bewoners |

## Prestaties met 100 bewoners
Zelfde computer, zelfde moment, software-rendering (`npm run characters`), v1.23.0 → v1.24.0:

| | Desktop | Mobiel |
|---|---|---|
| Draw calls | 121 → 105 | 100 → 84 |
| Driehoeken (hele scène) | 423.841 → 359.902 | 311.933 → 247.728 |
| Rekenwerk bewoners per beeld | 1,26 → 1,48 ms | 1,19 → 1,30 ms |
| Idem, 95e percentiel | 3,5 → 2,3 ms | 2,6 → 2,0 ms |
| Tijd per beeld (zonder grafische kaart) | 475 → 445 ms | 227 → 198 ms |

## Beperkingen
- Er zijn geen losse huidtinten, kapsels en baarden meer: de variatie zit in de figuren en de bouw.
- Van dichtbij (camera binnen 13 eenheden) wordt het volle figuur getekend, met ongeveer drie keer zoveel driehoeken.
- Niet gemeten op een echte telefoon.
