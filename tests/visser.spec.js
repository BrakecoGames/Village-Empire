// Visser, hengel, lijn, dobber en vissen: close-ups van elke visfase, meerdere oevers en kaarten.
//   set VISUAL=1&& set SHOTS_DIR=na&& npx playwright test tests/visser.spec.js --project=desktop
// Beelden: tests/screenshots/visser/<SHOTS_DIR>/
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { trackErrors, checkErrors, openGame, SHOT_DIR } = require('./helpers');

const OUT = path.join(SHOT_DIR, 'visser', process.env.SHOTS_DIR || 'huidig');

async function setup(page, seed) {
  await page.addInitScript(() => {
    let s = 1;
    window.__seedRng = v => { s = v; };
    Math.random = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  });
  await openGame(page);
  await page.evaluate(seed => { window.__seedRng(seed); window.VE.newGame(); document.getElementById('hud').style.visibility = 'hidden'; window.VE.ui.toast = () => {}; }, seed);
  await page.waitForFunction(() => window.VE.playing === true);
  await page.waitForTimeout(800);
}

/* oeverplekken: begaanbare landtegel met water ernaast (zelfde regel als de simulatie), dichtst bij het HQ eerst */
async function shoreSpots(page, n) {
  return page.evaluate(n => {
    const VE = window.VE, g = VE.game, w = g.world, N = VE.N, hq = g.hq, out = [];
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      const k = j * N + i; if (!w.walkable(k) || w.bld[k]) continue;
      // geen bomen of rotsen in de buurt (die staan anders voor de camera)
      let clear = true;
      for (let dj = -3; dj <= 3 && clear; dj++) for (let di = -3; di <= 3; di++) { const a = i + di, b = j + dj; if (w.inb(a, b) && (w.tree[b * N + a] || w.rock[b * N + a] || w.bld[b * N + a])) { clear = false; break; } }
      if (!clear) continue;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (w.type[(j + dj) * N + i + di] !== 1) continue;
        const wx = i + di + 0.5, wz = j + dj + 0.5;
        out.push({ i, j, wx, wz, fx: VE.lerp(i + 0.5, wx, 0.42), fz: VE.lerp(j + 0.5, wz, 0.42), d: (i - hq.cx) ** 2 + (j - hq.cz) ** 2 });
        break;
      }
    }
    out.sort((a, b) => a.d - b.d);
    // verspreid: niet twee plekken vlak naast elkaar
    const pick = [];
    for (const o of out) { if (pick.every(p => Math.hypot(p.i - o.i, p.j - o.j) > 6)) pick.push(o); if (pick.length >= n) break; }
    return pick;
  }, n);
}

/* één visser op de plek zetten, in de gegeven fase (u = voortgang 0..1 van de visbeurt) */
async function poseFisher(page, sp, opts) {
  await page.evaluate(({ sp, opts }) => {
    const VE = window.VE, g = VE.game, w = g.world, c = VE.view.cam;
    g.speed = 0;
    w.reveal(sp.fx, sp.fz, 7); w.updateFog();
    const yaw = Math.atan2(sp.wx - sp.fx, sp.wz - sp.fz);
    const list = opts.list || [{}];
    g.settlers.forEach((s, i) => { if (i >= list.length) s.hidden = true; });
    list.forEach((o, i) => {
      const s = g.settlers[i];
      const T = opts.total || 5.5, u = o.u !== undefined ? o.u : opts.u;
      Object.assign(s, { hidden: false, moving: false, path: null, mode: 'work', role: 'fisher', tool: 'rod', act: u === null ? null : 'fish',
        carry: o.carry || null, _eggForce: null, _blend: 0, id: o.id || 41, _look: null, fhit: o.hit === undefined ? true : o.hit });
      s.ap = u === null ? 0 : u * T; s.wt = u === null ? 0 : (1 - u) * T; s.wstate = u === null ? 'walk' : 'act';
      s.x = (o.x !== undefined ? o.x : sp.fx); s.z = (o.z !== undefined ? o.z : sp.fz); s.y = w.heightAt(s.x, s.z);
      s.rot = o.rot !== undefined ? o.rot : yaw;
      if (s.px !== undefined) { s.px = s.x; s.pz = s.z; s.py = s.y; s.pr = s.rot; }
    });
    c.tx = (opts.tx !== undefined ? opts.tx : (sp.fx * 2 + sp.wx) / 3); c.tz = (opts.tz !== undefined ? opts.tz : (sp.fz * 2 + sp.wz) / 3);
    c.tdist = c.dist = opts.dist || 2.2;
    c.tyaw = c.yaw = yaw + (opts.yaw || 1.9); c.pitch = c.tpitch = opts.pitch || 0.55;
    // close-ups: op een vaste hoogte boven de grond kijken (de camera kijkt anders naar max(0,3, terrein))
    if (!c.__orig) { c.__orig = c.update.bind(c); c.update = dt => { c.__orig(dt); if (c.__ty !== undefined) { c.camera.position.y += c.__ty - c.ty; c.camera.lookAt(c.tx, c.__ty, c.tz); } }; }
    c.__ty = opts.ty !== undefined ? w.heightAt(c.tx, c.tz) + opts.ty : undefined;
  }, { sp, opts });
  await page.waitForTimeout(opts.wait || 900);
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

test('@visual visser: fasen en close-ups', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop' && !process.env.MOBILE_SHOTS, 'close-ups op desktop');
  test.setTimeout(300_000);
  const errors = trackErrors(page);
  await setup(page, 1234567);
  fs.mkdirSync(OUT, { recursive: true });
  const shot = async name => page.screenshot({ path: path.join(OUT, `${info.project.name === 'desktop' ? '' : info.project.name + '-'}${name}.png`) });
  const spots = await shoreSpots(page, 4);
  expect(spots.length).toBeGreaterThan(0);
  const sp = spots[0];
  // overzicht zoals de schermafbeelding van de gebruiker
  await poseFisher(page, sp, { u: 0.55, dist: 3.4, pitch: 0.85, yaw: 2.4 });
  await shot('0-overzicht');
  // de fasen
  const phases = [['1-uitwerpen-achter', 0.04], ['2-uitwerpen-voor', 0.12], ['3-dobber-landt', 0.2], ['4-wachten', 0.5], ['5-beet', 0.8],
    ['6-aanslaan', 0.86], ['7-binnenhalen', 0.93], ['8-vis-uit-water', 0.985]];
  for (const [name, u] of phases) { await poseFisher(page, sp, { u, dist: 2.4, pitch: 0.5 }); await shot(name); }
  await poseFisher(page, sp, { u: null, list: [{ carry: 'fish', u: null }], dist: 1.3, pitch: 0.3, yaw: 0.6, tx: sp.fx, tz: sp.fz, ty: 0.22 });
  await shot('9-vis-in-hand');
  // close-ups: gezicht en kleding, handen en hengel
  await poseFisher(page, sp, { u: 0.5, dist: 0.85, pitch: 0.12, yaw: 0.35, tx: sp.fx, tz: sp.fz, ty: 0.36 });
  await shot('c1-gezicht');
  await poseFisher(page, sp, { u: 0.5, dist: 1.0, pitch: 0.25, yaw: 1.3, tx: sp.fx, tz: sp.fz, ty: 0.22 });
  await shot('c2-handen-zijkant');
  await poseFisher(page, sp, { u: 0.5, dist: 1.5, pitch: 0.45, yaw: 0.6 });
  await shot('c3-hengel-lijn-dobber');
  // verschillende oevers
  for (let i = 1; i < spots.length; i++) { await poseFisher(page, spots[i], { u: 0.45, dist: 3.0, pitch: 0.7 }); await shot(`o${i}-oever`); }
  const unknown = checkErrors(errors, info);
  expect(unknown, unknown.join('\n')).toEqual([]);
});
