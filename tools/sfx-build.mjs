/* Village Empire — © 2026 Brakeco Games. All rights reserved.
   Bouwt public/sfx/ uit de geluiden (CC0, tenzij anders vermeld) in "03. Bronmateriaal/Geluiden" (Kenney en Freesound).
   Gebruik: node tools/sfx-build.mjs [naam ...]   (ffmpeg en ffprobe moeten in het pad staan; met namen worden
   alleen die geluiden opnieuw gemaakt, de rest van sfx.json blijft staan)

   Per geluid: stilte vooraan eraf, inkorten, het hardste stuk van 50 ms naar -14 dBFS RMS (zo zijn varianten even
   hard; de piek blijft onder -1 dBFS), korte fade-out, mono MP3 64 kbps.
   Lussen (water, golven, wind): een stuk van LEN s waarvan het eind in 2 s naar het begin overvloeit (naadloos
   herhalen), luidheid -20 LUFS. Schrijft ook public/sfx/sfx.json (duur, klapmoment bij de vallende boom)
   en public/sfx/BRONNEN.md (bron, maker, licentie per bestand). */
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.resolve(ROOT, '..', '03. Bronmateriaal', 'Geluiden');
const OUT = path.join(ROOT, 'public', 'sfx');
const FS = id => path.join(SRC, 'freesound', id + '.mp3');
const KI = n => path.join(SRC, 'kenney', 'interface', 'Audio', n + '.ogg');
const WAV = n => path.join(ROOT, 'assets', 'sounds', n + '.wav');   // zelf aangeleverd (het origineel blijft staan, niet in git)
const KR = n => path.join(SRC, 'kenney', 'rpg', 'OGG', n + '.ogg');

/* naam: [bron, {start, max (s), loop (s), lufs}] */
const LIST = {
  // interface (Kenney Interface Sounds)
  click: [KI('click_001'), {}], open: [KI('open_002'), {}], error: [KI('error_006'), {}],
  done: [KI('confirmation_002'), {}], arrive: [KI('glass_002'), {}],
  // dorp en werk
  coin1: [KR('handleCoins'), {}], coin2: [KR('handleCoins2'), {}],
  chop1: [FS(421929), {}], chop2: [FS(421928), {}], chop3: [FS(583272), {}],
  pick1: [FS(638696), {}], pick2: [FS(760567), {}],
  hammer1: [FS(138038), { max: 0.45 }],   // smid op het aambeeld
  // bouwer: losse klappen uit één opname van snel hameren op hout (CC BY 4.0: naam vermelden, zie CREDITS)
  nail1: [FS(655916), { start: 0.893, max: 0.28 }], nail2: [FS(655916), { start: 1.493, max: 0.28 }], nail3: [FS(655916), { start: 1.823, max: 0.28 }],
  nail4: [FS(655916), { start: 2.493, max: 0.28 }], nail5: [FS(655916), { start: 2.833, max: 0.28 }], nail6: [FS(655916), { start: 4.918, max: 0.28 }],
  plant: [FS(213005), { max: 0.7 }], road: [FS(651292), {}], place: [FS(449955), {}],
  creak: [KR('creak1'), {}],
  fall1: [FS(139952), {}], fall2: [FS(494071), { max: 6.5 }],
  demolish1: [FS(553886), {}], demolish2: [FS(536777), {}],
  fanfare: [FS(456966), {}],
  step1: [KR('footstep00'), {}], step2: [KR('footstep03'), {}], step3: [KR('footstep06'), {}],
  // gevecht
  bow: [FS(394179), {}], thud2: [FS(321129), { max: 0.7 }], thwack: [FS(161098), {}],
  clang1: [FS(275159), {}], clang2: [FS(334169), {}], shieldhit: [FS(370203), { max: 0.6 }],
  swish: [FS(268226), { max: 0.6 }], thump: [FS(118513), { max: 0.45 }], xbow: [FS(163453), {}],
  // buskruit: haakbus (lontslot vooraf eraf, zodat de knal samenvalt met het mondingsvuur) en kanon (Middeleeuws feest, België)
  gun1: [FS(234869), { start: 0.66, max: 1.2 }], gun2: [FS(538795), { start: 0.24, max: 1.3 }],
  cannon1: [FS(553240), { start: 197.45, max: 2.2 }], cannon2: [FS(553240), { start: 613.1, max: 2.2 }],
  bodyfall: [FS(82027), {}], cry1: [FS(521830), {}], cry2: [FS(521831), {}], cry3: [FS(521832), {}],
  // natuur
  robin1: [FS(855901), {}], robin2: [FS(683399), {}], blackbird: [FS(189552), {}],
  tit1: [FS(607242), {}], tit2: [FS(429156), {}], pigeon: [FS(607224), {}],
  birds1: [FS(182503), { max: 10 }], birds2: [FS(182501), { max: 10 }], birds3: [FS(515291), { max: 10 }],
  bark: [FS(696776), {}], grunt1: [FS(442907), {}], grunt2: [FS(233183), {}], yelp: [FS(173208), {}], chatter: [FS(156215), {}],
  // lussen
  stream: [FS(446019), { start: 5, loop: 20 }], waves: [FS(531015), { start: 8, loop: 20 }], wind: [FS(22331), { start: 4, loop: 20 }],
  // alleen van dichtbij (NEARBY in js/audio.js). Ontbreekt het .wav-bestand nog, dan slaat dit script ze over.
  pig_farm: [WAV('pig_farm'), { loop: 'all', opt: true, credit: ['https://freesound.org/people/tompallant/sounds/257858/', 'tompallant'] }],
  sawmill_saw: [WAV('sawmill_saw'), { loop: 'all', opt: true, credit: ['https://freesound.org/people/Pagey1969/sounds/566037/', 'Pagey1969'] }]
};

const run = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: 'utf8' }); if (r.status !== 0) throw new Error(cmd + ' ' + args.join(' ') + '\n' + r.stderr); return r.stderr + r.stdout; };
const dur = f => +run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).trim();
const maxVol = f => +/max_volume: (-?[\d.]+)/.exec(run('ffmpeg', ['-hide_banner', '-i', f, '-af', 'volumedetect', '-f', 'null', '-']))[1];
/* RMS (dBFS) van het hardste stuk van 50 ms */
function loudWin(f) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-i', f, '-ac', '1', '-ar', '8000', '-f', 's16le', '-'], { maxBuffer: 1 << 26 });
  const s = new Int16Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.length >> 1), W = 400;
  let best = 0;
  for (let i = 0; i < Math.max(1, s.length - W); i += 80) { let e = 0, n = 0; for (let j = i; j < Math.min(s.length, i + W); j++) { e += s[j] * s[j]; n++; } best = Math.max(best, e / n); }
  return 10 * Math.log10(best / 32768 / 32768 + 1e-12);
}
/* moment van het hardste stuk (20 ms-vensters), voor de klap van de vallende boom */
function peakTime(f) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-i', f, '-ac', '1', '-ar', '8000', '-f', 's16le', '-'], { maxBuffer: 1 << 26 });
  const s = new Int16Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.length >> 1), W = 160;
  let best = 0, at = 0;
  for (let i = 0; i + W < s.length; i += W / 2) { let e = 0; for (let j = 0; j < W; j++) e += s[i + j] * s[i + j]; if (e > best) { best = e; at = i; } }
  return +((at + W / 2) / 8000).toFixed(3);
}

fs.mkdirSync(OUT, { recursive: true });
const ONLY = process.argv.slice(2), META = path.join(OUT, 'sfx.json');
const tmp = path.join(OUT, '_tmp.wav'), meta = ONLY.length && fs.existsSync(META) ? JSON.parse(fs.readFileSync(META, 'utf8')) : {};
for (const [name, [src, o]] of Object.entries(LIST)) {
  if (ONLY.length && !ONLY.includes(name)) continue;
  if (!fs.existsSync(src) && o.opt) { console.log(name.padEnd(10), 'overgeslagen: nog geen ' + path.relative(ROOT, src)); continue; }
  if (!fs.existsSync(src)) throw new Error('ontbreekt: ' + src);
  const out = path.join(OUT, name + '.mp3');
  if (o.loop) {
    const X = 2, L = o.loop === 'all' ? Math.floor((dur(src) - X) * 10 - 1) / 10 : o.loop;       // all: het hele bestand
    run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-ss', String(o.start || 0), '-t', String(L + X), '-i', src, '-filter_complex',
      `[0]aformat=channel_layouts=mono,asplit[a][b];[a]atrim=0:${X},asetpts=PTS-STARTPTS[h];[b]atrim=${X},asetpts=PTS-STARTPTS[t];[t][h]acrossfade=d=${X}:c1=tri:c2=tri,loudnorm=I=${o.lufs || -20}:TP=-2`,
      '-ar', '44100', tmp]);
  } else {
    const trim = o.max ? ['-t', String(o.max)] : [], from = o.start ? ['-ss', String(o.start)] : [];
    run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...from, '-i', src, '-af',
      `aformat=channel_layouts=mono,silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.01`, ...trim, '-ar', '44100', tmp]);
    const d = dur(tmp), g = Math.min(-14 - loudWin(tmp), -1 - maxVol(tmp));
    run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-i', tmp, '-af', `volume=${g.toFixed(2)}dB,afade=t=out:st=${Math.max(0, d - 0.04).toFixed(3)}:d=0.04`, '-ar', '44100', tmp + '.wav']);
    fs.renameSync(tmp + '.wav', tmp);
  }
  run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-i', tmp, '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '64k', out]);
  meta[name] = { d: +dur(tmp).toFixed(3) };
  if (name.startsWith('fall')) meta[name].hit = peakTime(tmp);
  console.log(name.padEnd(10), String(fs.statSync(out).size).padStart(7), JSON.stringify(meta[name]));
}
if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
fs.writeFileSync(META, JSON.stringify(meta));

// bronnen
const fsc = JSON.parse(fs.readFileSync(path.join(SRC, 'freesound', 'bronnen.json'), 'utf8')), byId = {};
for (const c of fsc) byId[c.id] = c;
let md = '# Geluidsbronnen\n\nAlle geluiden zijn CC0 1.0 (publiek domein): vrij te gebruiken, ook commercieel, zonder naamsvermelding.\nUitzondering: geluiden met **CC BY 4.0** (https://creativecommons.org/licenses/by/4.0/) mogen ook commercieel, maar met\nnaamsvermelding. Die staat in het spel onder "How to play" en hieronder bij de maker.\nBewerkt (ingekort, genormaliseerd, mono MP3) met `tools/sfx-build.mjs`.\n\n| Bestand | Bron | Maker |\n|---|---|---|\n';
for (const [name, [src, o]] of Object.entries(LIST)) {
  if (o.opt) { if (meta[name]) md += `| ${name}.mp3 | [assets/sounds/${path.basename(src)}](${o.credit[0]}) | ${o.credit[1]} |\n`; continue; }
  const id = +path.basename(src, '.mp3'), c = byId[id];
  md += c ? `| ${name}.mp3 | [${c.title.replace(/\|/g, '/')}](${c.url}) | ${c.author}${c.license && c.license.includes('BY') ? ' (' + c.license + ', bewerkt)' : ''} |\n`
    : `| ${name}.mp3 | Kenney ${src.includes('interface') ? 'Interface Sounds' : 'RPG Audio'} (${path.basename(src)}), https://kenney.nl | Kenney |\n`;
}
fs.writeFileSync(path.join(OUT, 'BRONNEN.md'), md);
let total = 0; for (const f of fs.readdirSync(OUT)) total += fs.statSync(path.join(OUT, f)).size;
console.log('totaal', (total / 1024).toFixed(0), 'KB');
