# Assets (2026-12-13)

| Soort | Aantal | Grootte |
|---|---|---|
| Blender-modellen (GLB, public/models) | 37 | 23,1 MB |
| Muziek en geluid (MP3) | zie public/music en public/sfx | 13,4 MB |
| three.js r128 (vendor) | 1 | 0,6 MB |

- Nieuwe Blender-modellen in deze ronde: geen. De gebouwen, dieren en bewoners zijn op vijf camerastanden bekeken;
  de gevonden beeldfouten zaten in de shaders (paden, water), niet in de modellen.
- Nieuw bestand: `vendor/three.min.js`, kopie uit Airport Rush. De SHA-512 is gelijk aan die van de officiële r128.
- v1.21.0: nieuwe Blender-modellen `pigfarm.glb` (1,2 MB, 3 levels), `butcher.glb` (0,7 MB, 3 levels) en `pigs.glb` (23 KB; losse
  romp, kop en poot), en een varken in `items.glb`. De aantallen in de tabel zijn van vóór v1.21.0.
- v1.24.0: `settler.glb` vervangen (1,9 MB, was 1,4 MB): zes figuren en zes accessoires uit KayKit Adventurers 2.0 FREE, elk vol
  (~2.300 driehoeken) en licht (~700, op normale speelafstand), plus eigen easter eggs, schilden en hengel. `combat.glb`
  opnieuw gemaakt (0,3 MB, 21 clips). Animaties deels uit KayKit Character Animations 1.1. Beide van Kay Lousberg, CC0.
  Opnieuw te maken met `npm run models -- settler combat`; de originelen staan in
  `03. Bronmateriaal/Poppetjes/KayKit Adventurers/pack.zip` en `.../KayKit Character Animations/pack.zip` (niet in git).
- `test_cube.glb` is een testbestand.
- Sinds v1.20.1 ook lokaal: `vendor/GLTFLoader.js` (three 0.128.0, jsdelivr, 94 KB) en `vendor/fonts/` (Google Fonts: Nunito
  variabel 600-900, 38 KB; Cinzel Decorative 900, 14 KB; alleen Latijns schrift). Licenties: `vendor/LICENSES.txt`.
- Bronnen: Blender-scripts in `tools/blender/`, herkomst van de geluiden in `public/sfx/BRONNEN.md`.
