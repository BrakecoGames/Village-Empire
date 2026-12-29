// Plaatjes voor de bouwbalk, gemaakt van de echte 3D-modellen uit het spel.
//   node tools/icons.mjs        → public/icons/<gebouw>.webp (128 × 128, doorzichtig)
// Opnieuw draaien als een van deze modellen verandert. Staat een gebouw in LIST, zet dan ook `img: '<bestand>'` in js/config.js.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.join(root, 'public', 'icons');
// [bestand, model, level, kleur van de ertsbrok]
const LIST = [['warehouse', 'warehouse', 1], ['fence', 'fence', 1], ['gate', 'gate', 1], ['fence2', 'fence', 2], ['gate2', 'gate', 2], ['tower', 'tower', 1],
  ['stonemine', 'stonemine', 1], ['coalmine', 'coalmine', 1, 0x2b2b33], ['ironmine', 'ironmine', 1, 0xa8492c], ['coppermine', 'coppermine', 1, 0x2fa585], ['goldmine', 'goldmine', 1, 0xf0b41c]];

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = http.createServer((q, s) => {
  const f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); s.end(); return; }
  s.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const br = await chromium.launch();
try {
  const page = await br.newPage(); await page.route(/crazygames\.com/, r => r.abort());
  await page.goto(`http://127.0.0.1:${srv.address().port}/index.html?xmas=0`);
  await page.waitForFunction(() => window.VE && VE.glbAllReady && VE.view && VE.view.renderer); await page.evaluate(() => VE.glbAllReady);
  const res = await page.evaluate(LIST => {
    const T = THREE, S = 512, V = VE.view.renderer, o = {};
    const re = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }); re.setSize(S, S);
    re.outputEncoding = V.outputEncoding; re.clippingPlanes = [new T.Plane(new T.Vector3(0, 1, 0), 0.02)];              // zonder het blok grond eronder
    const mat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
    for (const [name, type, lvl, ore] of LIST) {
      const md = VE.buildModel(type, lvl), sc = new T.Scene(), fence = type === 'fence' || type === 'gate';
      const add = (geo, x, y, z) => { const m = new T.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); sc.add(m); return m; };
      add(md.geo);
      for (const a of md.anims) if (!fence && a.kind !== 'wheel') add(a.geo, a.x, a.y, a.z);
      // de poort dicht: beide deuren zoals het spel ze tekent (js/fence.js)
      const d = md.anims.find(a => a.kind === (lvl > 1 ? 'sdoor' : 'door'));
      if (type === 'gate' && d) for (const s of [1, -1]) { const m = add(d.geo, d.x * s, d.y, d.z); if (s < 0) m.rotation.y = Math.PI; }
      sc.add(new T.HemisphereLight(0xffffff, 0xb09878, 0.78)); const L = new T.DirectionalLight(0xfff2dd, 0.75); L.position.set(3, 5, 4); sc.add(L);
      const cam = new T.OrthographicCamera(-1.3, 1.3, 1.3, -1.3, 0.01, 50); cam.position.set(fence ? 3 : 5, 4, 8); cam.lookAt(0, 0.4, 0); re.render(sc, cam);
      // bijsnijden tot het gebouw
      const c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'); x.drawImage(re.domElement, 0, 0);
      const P = x.getImageData(0, 0, S, S).data; let x0 = S, y0 = S, x1 = 0, y1 = 0;
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) if (P[(j * S + i) * 4 + 3] > 20) { x0 = Math.min(x0, i); x1 = Math.max(x1, i); y0 = Math.min(y0, j); y1 = Math.max(y1, j); }
      const w = x1 - x0 + 1, h = y1 - y0 + 1, Q = 256, k = (Q - 20) / Math.max(w, h), pic = document.createElement('canvas'); pic.width = pic.height = Q; const p = pic.getContext('2d');
      p.imageSmoothingQuality = 'high'; p.drawImage(c, x0, y0, w, h, (Q - w * k) / 2, Q - 10 - h * k, w * k, h * k);
      if (ore !== undefined) {
        // brok erts vooraan, groot genoeg om de mijnen op een telefoon uit elkaar te houden
        const s2 = new T.Scene(), m2 = new T.MeshLambertMaterial({ color: ore, flatShading: true });
        for (const [r, a, b, e] of [[0.62, 0, 0, 0.3], [0.42, -0.72, -0.24, 1.1], [0.36, 0.66, -0.3, 2]]) { const m = new T.Mesh(new T.DodecahedronGeometry(r, 0), m2); m.position.set(a, b, e * 0.3); m.rotation.set(e, e * 2, e); s2.add(m); }
        s2.add(new T.HemisphereLight(0xffffff, 0x665544, 0.8)); const l2 = new T.DirectionalLight(0xffffff, 0.9); l2.position.set(-2, 4, 3); s2.add(l2);
        const c2 = new T.OrthographicCamera(-1.2, 1.2, 1.2, -1.2, 0.01, 20); c2.position.z = 8; const cp = re.clippingPlanes; re.clippingPlanes = []; re.render(s2, c2); re.clippingPlanes = cp;
        const t = document.createElement('canvas'); t.width = t.height = Q; const y = t.getContext('2d'); y.drawImage(re.domElement, 0, 0, Q, Q);
        p.shadowColor = '#3a2412'; p.shadowBlur = 5; for (let n = 0; n < 3; n++) p.drawImage(t, Q - 158, Q - 128, 160, 160); p.shadowBlur = 0; p.shadowColor = 'transparent';
      }
      // donker randje, zodat het gebouw loskomt van de lichte kaart
      const f = document.createElement('canvas'); f.width = f.height = 128; const z = f.getContext('2d'); z.imageSmoothingQuality = 'high';
      z.shadowColor = '#4a2e18'; z.shadowBlur = 3; for (let n = 0; n < 3; n++) z.drawImage(pic, 0, 0, 128, 128);
      o[name] = f.toDataURL('image/webp', 0.88);
    }
    return o;
  }, LIST);
  fs.mkdirSync(out, { recursive: true });
  for (const n in res) { const b = Buffer.from(res[n].split(',')[1], 'base64'); fs.writeFileSync(path.join(out, n + '.webp'), b); console.log(n, b.length); }
} finally { await br.close(); srv.close(); }
