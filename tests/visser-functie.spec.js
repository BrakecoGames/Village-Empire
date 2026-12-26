// Visser: lijn, dobber en vissen functioneel controleren (desktop en mobiel).
// - de lijn begint precies in de hengeltop en eindigt in de dobber;
// - de dobber ligt op het echte wateroppervlak, in bevisbaar water;
// - meerdere vissers tegelijk, op vijf gegenereerde kaarten;
// - een visbeurt uit een oudere save (zonder vooraf bepaalde vangst) loopt gewoon af;
// - geen NaN, geen consolefouten, en per frame geen nieuwe geometrie.
const { test, expect } = require('@playwright/test');
const { trackErrors, checkErrors } = require('./helpers');
const { setup, shoreSpots, poseFisher } = require('./visser-helpers');

/* meet alles in één frame: hengeltop (uit de echte rod_c-instantie), lijnhoekpunten, dobbers */
function measure() {
  const VE = window.VE, g = VE.game, sr = g.sr, fr = sr && sr.fr;
  if (!fr) return { err: 'geen FishingRender' };
  const out = { fishers: [], stats: fr.stats, nv: fr.nv, geoId: fr.line.geometry.id, nan: false };
  const P = fr.pa.array;
  for (let i = 0; i < fr.nv * 3; i++) if (!Number.isFinite(P[i])) { out.nan = true; break; }
  const rodC = sr.part['tool__rod_c'] && sr.part['tool__rod_c'].mesh;
  const M = new THREE.Matrix4(), v = new THREE.Vector3();
  let rodIdx = 0;
  for (const s of g.settlers) {
    if (s.hidden || s.role !== 'fisher' || s.act !== 'fish' || !s._fsh) continue;
    const F = s._fsh, o = F.lv * 3;
    rodC.getMatrixAt(rodIdx++, M);
    v.set(0, sr.rodTip, 0).applyMatrix4(M);
    const w = g.world, N = VE.N, ti = Math.floor(F.bx), tj = Math.floor(F.bz);
    out.fishers.push({
      id: s.id, ph: s._fph && s._fph.ph,
      tip: [v.x, v.y, v.z], l0: [P[o], P[o + 1], P[o + 2]],
      bob: [F.bx, F.by, F.bz], water: VE.waterY(F.bx, F.bz), tile: w.type[tj * N + ti],
      ground: w.heightAt(F.bx, F.bz), ikS: s._ikS,
    });
  }
  return out;
}

test.describe('visser functioneel', () => {
  test('lijn van hengeltop naar dobber, dobber op het water (alle fasen)', async ({ page }) => {
    test.setTimeout(120_000);
    const errors = trackErrors(page);
    await setup(page, 11);
    const sp = (await shoreSpots(page, 1))[0];
    expect(sp, 'oeverplek gevonden').toBeTruthy();
    for (const u of [0.2, 0.5, 0.8, 0.86]) {
      await poseFisher(page, sp, { u, wait: 400 });
      const m = await page.evaluate(measure);
      expect(m.err).toBeUndefined();
      expect(m.nan, 'geen NaN in de lijn').toBe(false);
      expect(m.fishers.length).toBe(1);
      const f = m.fishers[0];
      // de lijn begint in de hengeltop (zelfde frame, zelfde matrices)
      for (let k = 0; k < 3; k++) expect(Math.abs(f.l0[k] - f.tip[k]), `fase ${f.ph}: lijnbegin = hengeltop`).toBeLessThan(0.002);
      // dobber in bevisbaar water, op het oppervlak
      expect(f.tile, `fase ${f.ph}: dobber op een watertegel`).toBe(1);
      if (f.ph === 'wait' || f.ph === 'bite') {
        expect(Math.abs(f.bob[1] - f.water), `fase ${f.ph}: dobber op het wateroppervlak`).toBeLessThan(0.01);
        expect(f.ground, 'water diep genoeg').toBeLessThan(-0.05);
      }
      // de linkerhand raakt de hengel echt (de arm rekt hooguit 12%)
      if (f.ph === 'wait' || f.ph === 'reel') expect(f.ikS, `fase ${f.ph}: linkerhand aan de hengel`).toBeLessThan(1.12);
    }
    checkErrors(errors);
  });

  test('meerdere vissers tegelijk, zonder nieuwe geometrie per frame', async ({ page }) => {
    test.setTimeout(120_000);
    const errors = trackErrors(page);
    await setup(page, 23);
    const sps = await shoreSpots(page, 6, 1.5, 0);
    expect(sps.length).toBeGreaterThanOrEqual(3);
    // elke visser op zijn eigen oever, in een andere fase
    const list = sps.map((sp, i) => ({ x: sp.fx, z: sp.fz, rot: Math.atan2(sp.wx - sp.fx, sp.wz - sp.fz), u: [0.3, 0.5, 0.7, 0.82, 0.9, 0.6][i], id: 50 + i }));
    await poseFisher(page, sps[0], { list, dist: 14, pitch: 1.1, wait: 600 });
    // camera boven alle vissers, zodat er niets wordt weggelaten
    await page.evaluate(sps => { const c = window.VE.view.cam; c.tx = sps.reduce((a, s) => a + s.fx, 0) / sps.length; c.tz = sps.reduce((a, s) => a + s.fz, 0) / sps.length; c.dist = c.tdist = 16; c.__ty = undefined; }, sps);
    await page.waitForTimeout(500);
    const a = await page.evaluate(measure);
    await page.waitForTimeout(500);
    const b = await page.evaluate(measure);
    expect(a.nan || b.nan).toBe(false);
    const n = await page.evaluate(k => Math.min(k, window.VE.game.settlers.length), list.length);
    expect(b.fishers.length).toBe(n);
    expect(b.stats.bobbers).toBe(n);
    expect(b.geoId, 'zelfde lijngeometrie (buffers hergebruikt)').toBe(a.geoId);
    for (const f of b.fishers) expect(f.tile, 'dobber in het water').toBe(1);
    checkErrors(errors);
  });

  test('vijf kaarten: elke oever geeft een dobberplek in bevisbaar water', async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    await setup(page, 1);
    for (const seed of [1, 2, 3, 4, 5]) {
      const r = await page.evaluate(seed => {
        const VE = window.VE; window.__seedRng(seed * 7919); VE.newGame();
        const g = VE.game, w = g.world, N = VE.N;
        let shores = 0, ok = 0, bad = [];
        for (let j = 1; j < N - 1; j += 2) for (let i = 1; i < N - 1; i += 2) {
          const k = j * N + i; if (!w.walkable(k)) continue;
          for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            if (w.type[(j + dj) * N + i + di] !== 1) continue;
            const wx = i + di + 0.5, wz = j + dj + 0.5, fx = VE.lerp(i + 0.5, wx, 0.42), fz = VE.lerp(j + 0.5, wz, 0.42);
            const s = { id: shores, x: fx, z: fz, rot: Math.atan2(wx - fx, wz - fz) };
            const t = VE.castTarget(s); shores++;
            if (w.type[Math.floor(t[1]) * N + Math.floor(t[0])] === 1) ok++; else if (bad.length < 3) bad.push([i, j, t]);
            break;
          }
        }
        return { shores, ok, bad };
      }, seed);
      expect(r.shores, `kaart ${seed}: oevers`).toBeGreaterThan(5);
      expect(r.ok, `kaart ${seed}: dobber altijd op water ${JSON.stringify(r.bad)}`).toBe(r.shores);
    }
    checkErrors(errors);
  });

  test('visbeurt uit een oudere save (zonder vooraf bepaalde vangst) en echte vangst', async ({ page }) => {
    test.setTimeout(120_000);
    const errors = trackErrors(page);
    await setup(page, 5);
    const r = await page.evaluate(() => {
      const VE = window.VE, g = VE.game;
      const b = g.buildings.find(x => x.owner === g.me) || g.buildings[0];
      const s = g.settlers[0];
      s.fhit = undefined;
      const res = [];
      // oudere save: k_fished zonder 'hit' → trekt zelf (85%), geen fouten
      for (let i = 0; i < 40; i++) { s.carry = null; g.k_fished(s, b, s.x, s.z, s.x + 1, s.z, undefined); res.push(s.carry === 'fish' || (s.next && s.next[0] === 'produce') ? 1 : 0); }
      // nieuwe save: de vangst ligt vast
      s.carry = null; g.k_fished(s, b, s.x, s.z, s.x + 1, s.z, false); const miss = s.carry;
      return { fhit: s.fhit, miss, n: res.length };
    });
    expect(r.fhit).toBeUndefined();
    expect(r.miss, 'mis: geen vis mee').not.toBe('fish');
    checkErrors(errors);
  });

  test('prestaties: 12 vissers, frametijd en geheugen', async ({ page }) => {
    test.setTimeout(150_000);
    const errors = trackErrors(page);
    await setup(page, 23);
    const sps = await shoreSpots(page, 12, 1.5, 0);
    const list = sps.map((sp, i) => ({ x: sp.fx, z: sp.fz, rot: Math.atan2(sp.wx - sp.fx, sp.wz - sp.fz), u: 0.2 + (i % 8) * 0.1, id: 70 + i }));
    await poseFisher(page, sps[0], { list, wait: 300 });
    const r = await page.evaluate(async () => {
      const VE = window.VE, g = VE.game, c = VE.view.cam; c.__ty = undefined; c.dist = c.tdist = 14;
      for (let i = 0; i < 90; i++) await new Promise(r => requestAnimationFrame(r));     // opwarmen (camera, LOD, schaduwen)
      // CPU-tijd van de bewonersweergave (incl. hengels, lijnen, dobbers) per frame meten
      const sr = g.sr, orig = sr.render; let cpu = 0;
      sr.render = function (a) { const t = performance.now(); const r = orig.call(this, a); cpu += performance.now() - t; return r; };
      const geo0 = VE.view.renderer.info.memory.geometries, heap0 = performance.memory ? performance.memory.usedJSHeapSize : 0;
      const t0 = performance.now(); let n = 0;
      while (performance.now() - t0 < 2500) { await new Promise(r => requestAnimationFrame(r)); n++; }
      const ms = (performance.now() - t0) / n;
      sr.render = orig;
      return { ms, cpu: cpu / n, frames: n, fishers: sr.fr.stats.fishers, geo0, geo1: VE.view.renderer.info.memory.geometries, calls: VE.view.renderer.info.render.calls,
        heapMB: performance.memory ? (performance.memory.usedJSHeapSize - heap0) / 1048576 : 0 };
    });
    console.log('[visser-perf]', JSON.stringify(r));
    expect(r.fishers).toBeGreaterThan(0);
    expect(r.geo1 - r.geo0, 'geen nieuwe geometrie per frame').toBeLessThanOrEqual(2);
    // de testbrowser tekent zonder GPU (frametijd zegt weinig); de CPU-tijd van de bewoners wel
    expect(r.cpu, 'CPU-tijd bewoners + vissers per frame (ms)').toBeLessThan(8);
    checkErrors(errors);
  });
});
