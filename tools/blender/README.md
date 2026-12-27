# Blender-workflow (Village Empire)

Modellen worden **in code** gemaakt: één Python-script per model, uitgevoerd door Blender
via de commandline (geen GUI). Het resultaat is een `.glb` in `public/models/`, dat
automatisch gecontroleerd wordt.

```
tools/blender/
  lib/ve_blender.py      gedeelde helpers: scène, materialen, flat shading, oorsprong, export
  models/<naam>.py       één script per model  ->  public/models/<naam>.glb
  build.mjs              zoekt Blender, bouwt modellen, controleert de GLB
  verify-glb.mjs         GLB-controle (header, meshes, driehoeken, grootte) zonder dependencies
  preview.html           bekijk een model in Three.js r128 (zelfde versie als de game)
public/models/           gegenereerde .glb-bestanden
tests/models.spec.js     Playwright: elk model moet laden in Three.js r128
```

## Commando's

```
npm run models                    # alle modellen bouwen
npm run models -- test_cube       # één model bouwen
npm run models:verify -- public/models/test_cube.glb
npx playwright test tests/models.spec.js --project=desktop
```

Preview, met de testserver (`npm run serve`):
`http://127.0.0.1:4173/tools/blender/preview.html?model=test_cube`

Blender wordt automatisch gevonden in `C:\Program Files\Blender Foundation\Blender *` (nieuwste versie)
of op het PATH. Wil je een andere versie gebruiken, zet dan `BLENDER_EXE`.

## Gedeelde bouwstenen en AO (`lib/ve_parts.py`)

Modelscripts doen `from ve_parts import *`, roepen `setup(seed, extra_palette)` aan, bouwen per level
met de onderdelen (`box`, `cyl`, `beam`, `gable_roof(kind="tile"|"shingle")`, `window`, `door`,
`earth_base`, `grass_clump`, `chimney`, …) en eindigen met `build_levels("<type>", build, args)`.
Dat voegt per level samen, bakt **ambient occlusion** (Cycles, met grondvlak) in de vertex-kleur
`COLOR_0` en exporteert. De game verrekent de AO bij het laden (`AO_STRENGTH` / `AO_SKIP` in
`js/glb-models.js`); grote vlakken (stuc, aarde) krijgen geen AO. Uitzetten: omgevingsvariabele
`VE_NO_AO=1`. Stijlregels: [docs/STIJLGIDS.md](../../docs/STIJLGIDS.md).

## Goederen en voorraadvakken

- `models/items.py` → `items.glb`: één node per goed (`item_<goed>`), oorsprong in het midden van het item.
  De game laadt ze in `js/glb-models.js` (`VE.itemGeo`) voor alle stapels en voor de lading van dragers.
  De bouwsteen heeft precies de maat van `VE.STONE_BLOCK`.
- Opslaggebouwen geven hun vakken mee: `build_fn` geeft `{"slots": [(x, y, z), ...]}` terug. Dat wordt
  `<node>_slot0`, `_slot1`, … De game legt daar de echte inhoud als nette stapels neer
  (`VE.StockpileRender` in `js/fx.js`). Wordt de GLB niet geladen, dan gebruikt de game `VE.STORE_SLOTS`
  in `js/models.js`.

## Nieuw model toevoegen

1. Kopieer `models/test_cube.py` naar `models/<naam>.py`.
2. Bouw de vorm op met `bpy.ops.mesh.primitive_*`, bmesh of modifiers. Gebruik `ve.material(...)`
   met `ve.hex_color(0xRRGGBB)`, zodat kleuren overeenkomen met de hex-waarden in de game.
3. Sluit af met `ve.origin_bottom_center(obj)` en `ve.export_glb(args.out, args.budget)`.
4. Draai `npm run models -- <naam>` en controleer het model in de preview of met de Playwright-test.

## Richtlijnen voor CrazyGames / HTML5

| | Richtwaarde |
|---|---|
| Schaal | 1 Blender-eenheid = 1 tegel; oorsprong onderaan in het midden |
| Driehoeken | ≤ 300 voor props, ≤ 1500 voor gebouwen, harde grens 3000 (`--budget`) |
| Bestandsgrootte | < 50 KB per model; `verify-glb` waarschuwt boven 200 KB |
| Materialen | ≤ 4 per model, alleen kleur (geen textures, geen UV's) |
| Meshes | Voeg delen met `ve.join()` samen; Three.js gebruikt één draw call per materiaal |
| Compressie | Geen Draco: de game gebruikt r128 zonder DRACOLoader |
| Licht/camera | Worden niet geëxporteerd; de game regelt dat zelf |

Voor veel exemplaren (bomen, stenen) gebruik je in de game een `InstancedMesh` op basis van de geometrie uit de GLB.

## Integratie in de game (actief voor: Cottage / `house`)

`js/glb-models.js` laadt de GLB's tijdens het opstarten (parallel aan de SDK) en zet elke
variant om naar **hetzelfde formaat als de procedurele modellen**: één niet-geïndexeerde
geometrie met `position`/`normal`/`color`, getekend met het gedeelde `game.mats.building`.
Het resultaat komt in `VE.modelCache['<type>_<level>']`, dus `VE.buildModel` en alles
daarachter (plaatsen, ghost, bouwsteiger, selectie, upgrades, opslaan) werkt ongewijzigd.

- **Eén GLB per gebouwtype**, met één node per upgrade-level (`house_l1`, `house_l2`, `house_l3`)
  en optioneel een lege marker `<node>_smoke` voor de rook uit de schoorsteen.
- **Kleuren:** materiaalkleuren worden vertex-kleuren (lineair → sRGB, zodat ze kloppen met de
  hex-kleuren in de game). De naam `Naam@0.07` geeft de kleurvariatie per driehoek.
- **Prestaties:** alle exemplaren van een level delen één geometrie (1 draw call per gebouw).
- **Fallback:** ontbreekt de GLTFLoader, faalt de download of mist een node, dan blijft het
  procedurele model in gebruik (`VE.modelSource.house === 'procedural'`). Laadt de GLB pas na
  de time-out (10 s), dan worden bestaande gebouwen alsnog omgezet.
- **Enkelzijdig:** de game tekent alleen voorkanten. `ve.material` exporteert daarom met
  `doubleSided: false`, zodat de preview hetzelfde toont als de game.

Nog een gebouw omzetten: script `models/<type>.py` met nodes `<type>_l1..l3`, `npm run models`,
en in `glb-models.js` een regel aan `SOURCES` toevoegen.

### Valkuilen (geleerd bij het huisje)
- Gebruik voor halve buizen/bogen `half_tube(center, axis, bulge, ...)` met richtingsvectoren,
  niet Euler-hoeken: met hoeken wijst de bolling al snel de verkeerde kant op.
- Open vormen: zet normalen expliciet naar buiten; `recalc_face_normals` raadt daar soms fout.
- Zet na het samenvoegen de oorsprong op (0,0,0), anders krijgt de node een eigen verschuiving.

## Natuur (`models/nature.py` → `public/models/nature.glb`)

37 nodes in één GLB: 12 boomsoorten (eik, oude eik, beuk, berk, jonge boom, den, spar, appel,
peer, bloesem + 2 easter eggs), 6 struiken, 5 grassoorten, 5 bloemgroepjes en 9 details/eggs.
De game (`js/nature-glb.js`) maakt van elke node één InstancedMesh. Materiaalnamen sturen de
wind: `Leaf*`, `Needle*`, `Blossom*`, `Fruit*`, `Grass*`, `Fl*`, `Petal*`, `Berry*` bewegen,
`Twig*` een beetje, stam/steen/hout niet. Grassoorten zijn licht van kleur: de game tint ze per
exemplaar. Bouwen: `npm run models -- nature`. Uitschakelen om te vergelijken: `index.html?oldnature`.

## Bewoners (`models/settler.py`, `models/combat.py`, `lib/ve_kaykit.py`)
`npm run models -- settler combat` maakt `settler.glb` en `combat.glb`. Nodig: `03. Bronmateriaal/Poppetjes/KayKit Adventurers/pack.zip`
en `.../KayKit Character Animations/pack.zip` (CC0, gratis te downloaden bij kaylousberg.itch.io).
- `ve_rig.py`: het skelet van 17 nodes en de eigen clips. `ve_kaykit.py`: figuren uitpakken, lichter maken, botgewichten en
  kleuren in de UV-lagen zetten, KayKit-animaties omzetten (gespiegeld: hun rechterhand is onze +x) en eigen clips voorzien van
  ellebogen, knieën en voeten op de grond (`finish`).
- Stof die de beroepskleur krijgt staat per figuur in `ve_kaykit.py`. Gemeten paslengte: regel `VE-STRIDE` in de uitvoer.

## Winbare stenen (`models/deposits.py` → `public/models/deposits.glb`)
`npm run models -- deposits`. Nodig: `03. Bronmateriaal/Natuur/KayKit Forest/KayKit_Forest_Nature_Pack_1.0_FREE.zip` (CC0, gratis bij
kaylousberg.itch.io/kaykit-forest). 13 losse vormen van 1 breed; `js/rocks.js` maakt er per tegel een groep van en kleurt per
steensoort. Verander je een hakrichting in `P_BIG` of `P_ANG`, pas dan ook `CUTDIR` in `js/rocks.js` aan.

## Wilde dieren (`models/animals.py` → `public/models/animals.glb`)

Zeven soorten (konijn, ree, hert, wild zwijn, vos, eekhoorn, zangvogel), opgebouwd zoals de bewoners:
- **Rig per soort:** lege nodes `rig_<soort>_<node>` (root, body, head, tail, legFL/FR/BL/BR; herten en
  reeën ook `neck`; de vogel `wingL`/`wingR`).
- **Delen:** `<soort>__<node>__<deel>`. Een deel op `legF` of `legB` wordt in de game aan beide kanten
  gebruikt (linker- en rechterpoot). Het gewei (`deer__head__antlers`) krijgen alleen bokken.
- **Clips:** NLA-tracks `<soort>_<clip>`, met idle, walk, run, eat, alert en rest. Daarnaast heeft de vos
  `pounce`, de vogel `fly` en `walk` (hupjes), zit het konijn bij `alert` rechtop en heeft de
  eekhoorn bij `eat` een nootje.

Valkuil: de draaipunten in `quad_nodes` zijn plekken t.o.v. het midden van het lijf (`hb`). Een draaipunt
op grondhoogte laat de kop bij het grazen los van het lijf zwaaien.
In de game (`js/wildlife.js`) is elk deel één InstancedMesh voor alle dieren van die soort. Bouwen:
`npm run models -- animals`. Zonder GLB (`index.html?noanimals`) tekent een procedurele reserve.

## Jacht en mijnbouw

- `models/hunter.py`: jagershut, 3 levels, rook en `pile`-marker.
- `models/smelter.py`: smelterij, 3 levels. De gloed (`anim_glow`) en de blaasbalg (`anim_bellows`)
  bewegen in de game.
- `models/mine.py`: één mijnschacht, `mine_l1..l3`, gedeeld door alle vier de mijnen. De materialen `Vein`
  en `Vein2` krijgen per mijntype de kleur van het erts (`TYPES.<mijn>.tint` in `js/glb-models.js`). Het
  karretje (`anim_cart`) rijdt over de rails en de katrol (`anim_wheel`) draait.
- Ertsen zitten ondergronds (geen model): de mijnbouw-informatielaag zit in de terreinshader (`js/paths.js`).

## Rotsen en steenafzettingen (`lib/ve_rocks.py`, `models/crags.py`, `models/deposits.py`)

`crags.py` en `deposits.py` gebruiken rotsen uit KayKit Forest (`lib/ve_kaykit_rock.py`: uitpakken, laden, op maat brengen, in de
grond zetten); `ve_rocks` kleurt en controleert ze. In `crags.py` liggen hoogte en straal per model vast in `SIZE`: verander die
niet zomaar, `js/crags.js` plaatst op die maten en andere maten verschuiven rotsen in bestaande werelden.

Er is ook een eigen bouwsteen zonder KayKit (nu door geen enkel model gebruikt): `ve_rocks.stone(...)` maakt een rotsblok uit een convex omhulsel van
gelijkmatig verdeelde punten (geen spitse punten), voegt bijna-vlakke driehoeken samen tot brede breukvlakken,
schuint alle randen af als percentage van de rand (`offset_type="PERCENT"`; een vaste maat met `clamp_overlap` maakt
alle randen zo smal als de kortste), vervormt licht met ruis, en kleurt per vlak: gevlekte grijstinten met wat bruin
en groen, mos in samenhangende plekken op de bovenkant, een donkere voet en subtiele scheuren (ondiepe groef).
`hewn_block(...)` maakt een ruw behakt steenblok (44 driehoeken) en `cuts=[(punt, normaal, merk)]` zaagt een rots vlak af.

**Geen zwevende delen:** elk los deel loopt door tot `-depth` onder het maaiveld en is daar vlak afgesneden.
`ve_rocks.finish` controleert dat bij het bouwen (`check_grounded`) en stopt de build als een deel niet tot de bodem
reikt. In de game laat `VE.groundRock` (`js/rocks.js`) elk exemplaar zo ver zakken dat al die bodempunten onder het
terrein liggen, ook op een helling.

- `crags.glb`: `crag_rock_a … _h` (acht losse rotsblokken, KayKit), `crag_pebble_1 … _3` (kiezels) en de formaties
  `crag_tor`, `crag_outcrop`, `crag_ridge`, `crag_scree`, `crag_cliff`. Game: `js/crags.js`.
- `deposits.glb`: zie Winbare stenen hierboven (KayKit). Game: `js/rocks.js`.
- Beide exporteren **zonder normalen** (`ve.export_glb(..., normals=False)`): hoekpunten worden gedeeld en het
  bestand is ruim drie keer kleiner. De game rekent per driehoek een vlakke normaal uit (`VE.bakeGlbNode`).
- Bouwen: `npm run models -- crags deposits`.

## Mijn, waterput, palissade en poort (`lib/ve_kaykit_hex.py`)

`npm run models -- mine well fence gate items`. Nodig: de zip van KayKit Medieval Hexagon Pack 1.0 FREE (CC0, gratis bij
kaylousberg.itch.io/kaykit-medieval-hexagon) in `03. Bronmateriaal/Gebouwen/KayKit Medieval Hexagon/`, of een map in `VE_KAYKIT_HEX`.

- `mine.py`: het mijnmodel met ertsaders; `anim_wheel` (katrol) staat alleen in level 3, dus zonder anker geen draaiend wiel.
- `well.py`: `anim_bucket` is de emmer die zakt en omhoogkomt (`js/mining.js`, `VE.animPart`).
- `fence.py`: losse onderdelen `arm` (0 → 0,5 langs +x), `armd` (schuin, 0 → 0,707) en `post`. `js/fence.js` zet ze neer en laat
  ze de helling volgen. `gate.py`: `anim_door` is het scharnier, `gate_part_door` de deur.
