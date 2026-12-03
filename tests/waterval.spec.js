// Waterval tegen een bergwand met beekjes (generator 5): 24 kaarten, aansluiting op de berg, beide beekjes,
// doorloopbaar (padzoeker zonder omweg, iemand loopt erdoor met rimpels), niet bebouwbaar, oude saves ongewijzigd,
// en beelden van voren en opzij (desktop en mobiel).
const { test, expect } = require('@playwright/test');
const { trackErrors, openGame, startNewVillage, shot } = require('./helpers');

const errs = errors => errors.filter(e => !/crazygames/.test(e.text)).map(e => e.text);
const SEEDS = Array.from({ length: 24 }, (_, n) => (n + 1) * 7919 + 13);

/* nieuw spel met een vaste seed (zelfde opbouw als bij laden) */
async function freshGame(page, seed) {
  return page.evaluate(async seed => {
    const VE = window.VE;
    VE.game.dispose();
    const g = new VE.Game(VE.view.scene); VE.game = g; g.init({ fresh: true, seed: seed });
    g.sr = VE.makeSettlerRender(g.root); g.fx = new VE.FX(g.root, g); g.piles = new VE.StockpileRender(g.root); g.started = true;
    await VE.glbAllReady; await VE.Landmarks.ready;
    g.world.owned.fill(1); g.world.explored.fill(1); g.world.fogDirty = true; g.world.recolor();
    for (let t = 0; t < 1; t += 0.1) g.update(0.1);
    return g.landmarks.filter(l => l.kind === 'falls_mtn').map(l => ({ x: l.x, z: l.z, rot: l.rot, drop: l.drop }));
  }, seed);
}

test.describe('Waterval en beekjes', () => {
  test('24 kaarten: plek tegen de berg, richel, poel, beide beekjes en monding', async ({ page }) => {
    test.setTimeout(300_000);
    const errors = trackErrors(page);
    await openGame(page);
    const r = await page.evaluate(seeds => {
      const VE = window.VE, N0 = VE.N, out = [];
      VE.setWorldSize(VE.BIG_N);
      const N = VE.N;
      for (const seed of seeds) {
        const res = { seed, bad: [] };
        const t4 = performance.now(); { const w = new VE.World(seed, new THREE.Group()); w.gen = 4; w.generate(); } res.ms4 = performance.now() - t4;
        const t5 = performance.now(); const w = new VE.World(seed, new THREE.Group()); w.gen = 5; w.generate(); res.ms5 = performance.now() - t5;
        const F = w.features.falls || [];
        res.n = F.length;
        const T = w.type, bad = m => res.bad.push(m);
        for (const f of F) {
          const d = f.d, at = s => [f.x + d[0] * s, f.z + d[1] * s];
          if (f.drop < 1.4 || f.drop > 3.0) bad('drop ' + f.drop);
          // richel op de hoogte van de top van de val, berg erachter die verder oploopt
          const hl = w.heightAt(...at(2.4)); if (Math.abs(hl - f.top) > 0.25) bad('richel ' + (hl - f.top).toFixed(2));
          for (let s = 3.4; s <= 5.4; s += 1) if (w.heightAt(...at(s)) < f.top - 0.3) bad('geen berg achter de val');
          const bk = at(3.0), bi = Math.floor(bk[0]), bj = Math.floor(bk[1]);
          if (!(T[bj * N + bi] === 2 || w.mount[bj * N + bi] > 0.3)) bad('achter de val geen berg');
          // de wand: binnen ~1 tegel van poel naar richel
          if (w.heightAt(...at(2.4)) - w.heightAt(...at(0.5)) < f.drop * 0.75) bad('wand te flauw ' + ((w.heightAt(...at(2.4)) - w.heightAt(...at(0.5))) / f.drop).toFixed(2));
          // poel: niet hoger dan de voet
          if (w.heightAt(...at(0.25)) > f.y + 0.02) bad('poel te hoog');
          for (const k of f.tiles) if (T[k] === 1 || T[k] === 4 || T[k] === 5) bad('voetafdruk op water/klif');
          // bovenste beekje: van de bron bergaf naar de richel, sluit aan op de richel
          const up = f.upper, hu = up.map(p => w.heightAt(p[0], p[1]));
          for (let n = 1; n < hu.length; n++) if (hu[n] > hu[n - 1] + 0.06) bad('bovenste beek loopt omhoog ' + (hu[n] - hu[n - 1]).toFixed(2));
          if (hu[0] < f.top - 0.05) bad('bron lager dan de richel');
          const lastU = up[up.length - 1], led = at(2.0);
          if (Math.hypot(lastU[0] - led[0], lastU[1] - led[1]) > 1.6) bad('bovenste beek sluit niet aan');
          for (let n = 1; n < up.length; n++) if (Math.hypot(up[n][0] - up[n - 1][0], up[n][1] - up[n - 1][1]) > 1.6) bad('gat in bovenste beek');
          // onderste beekje: aaneengesloten tegels, bergaf, eindigt in water
          const lo = f.lower, ks = lo.map(p => Math.floor(p[1]) * N + Math.floor(p[0]));
          if (Math.hypot(lo[0][0] - (f.x - d[0] * 1.9), lo[0][1] - (f.z - d[1] * 1.9)) > 0.8) bad('onderste beek begint niet bij de poel');
          for (let n = 1; n < ks.length; n++) { const a = ks[n - 1], b = ks[n]; if (Math.abs(a % N - b % N) + Math.abs(((a / N) | 0) - ((b / N) | 0)) !== 1) bad('onderste beek niet aaneengesloten'); }
          if (T[ks[ks.length - 1]] !== 1) bad('monding niet in water');
          let m = 1e9;
          for (let n = 0; n < ks.length - 1; n++) {
            const k = ks[n]; if (T[k] === 1 || T[k] === 4 || T[k] === 5) bad('beek op water/klif/brug');
            if (!w.stream[k]) bad('beektegel niet gemarkeerd');
            const h = w.tileH(k % N, (k / N) | 0); if (h > m + 0.04) bad('onderste beek loopt omhoog ' + (h - m).toFixed(2)); m = Math.min(m, h);
          }
        }
        out.push(res);
      }
      VE.setWorldSize(N0);
      return out;
    }, SEEDS);
    for (const x of r) console.log(x.seed, 'watervallen', x.n, 'gen4', Math.round(x.ms4) + 'ms', 'gen5', Math.round(x.ms5) + 'ms', x.bad.slice(0, 4).join('; '));
    expect(r.length).toBe(24);
    for (const x of r) { expect(x.n, 'seed ' + x.seed).toBeGreaterThanOrEqual(1); expect(x.bad, 'seed ' + x.seed).toEqual([]); }
    const extra = r.reduce((a, x) => a + x.ms5 - x.ms4, 0) / r.length;
    console.log('extra generatietijd gemiddeld', Math.round(extra), 'ms');
    expect(extra).toBeLessThan(300);
    expect(errs(errors)).toEqual([]);
  });

  test('beekjes zijn doorloopbaar zonder omweg, niet bebouwbaar; oude saves houden hun terrein', async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    await openGame(page);
    await startNewVillage(page);
    const falls = await freshGame(page, SEEDS[0]);
    expect(falls.length).toBeGreaterThanOrEqual(1);
    const r = await page.evaluate(() => {
      const VE = window.VE, g = VE.game, w = g.world, N = VE.N, o = { cross: [], ripples: 0, splashes: 0 };
      const F = w.features.falls;
      // dwars over het onderste beekje op een paar plekken: pad zonder omweg
      for (const f of F) {
        const lo = f.lower;
        for (const n of [2, Math.floor(lo.length / 2), lo.length - 3]) {
          if (n < 1 || n >= lo.length - 1) continue;
          const a = lo[n - 1], b = lo[n + 1], tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1;
          const c = lo[n], p1 = [c[0] - tz / l * 1.2, c[1] + tx / l * 1.2], p2 = [c[0] + tz / l * 1.2, c[1] - tx / l * 1.2];
          const k1 = Math.floor(p1[1]) * N + Math.floor(p1[0]), k2 = Math.floor(p2[1]) * N + Math.floor(p2[0]);
          if (!w.walkable(k1) || !w.walkable(k2) || w.stream[k1] || w.stream[k2]) continue;
          const path = g.pf.find(k1, k2);
          o.cross.push(path ? path.length : -1);
        }
        // de beektegels zelf: begaanbaar, niet bebouwbaar
        o.walk = f.lower.slice(0, -1).every(p => w.walkable(Math.floor(p[1]) * N + Math.floor(p[0])));
        const k = Math.floor(f.lower[2][1]) * N + Math.floor(f.lower[2][0]);
        o.build = g.canPlace('woodcutter', k % N, (k / N) | 0, true).why;
        // de waterval zelf is een landmark (geblokkeerd), de plek ervoor is bereikbaar vanaf het dorp
        o.lmk = f.tiles.every(t => w.lmk[t]);
        const hq = g.hq, front = Math.floor(f.lower[0][1]) * N + Math.floor(f.lower[0][0]);
        o.reach = !!g.pf.find(hq.doorK, front);
      }
      // iemand loopt dwars door het beekje: geen omweg, rimpels en spatjes
      VE.bus.on('ripple', () => o.ripples++); VE.bus.on('splash', () => o.splashes++);
      const f = F[0], lo = f.lower, n = Math.floor(lo.length / 2), a = lo[n - 1], b = lo[n + 1], c = lo[n];
      const tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1;
      const s = g.spawnSettler(); s.x = c[0] - tz / l * 2.5; s.z = c[1] + tx / l * 2.5; s.mode = 'test'; s.path = null;
      const tk = Math.floor(c[1] + -tx / l * 2.5) * N + Math.floor(c[0] + tz / l * 2.5);
      o.walkOk = g.walkTo(s, tk, null);
      let onStream = 0, maxD = 0;
      for (let t = 0; t < 12; t += 0.05) {
        g.arriveT = 1e9; g.update(0.05);
        const k = Math.floor(s.z) * N + Math.floor(s.x); if (w.stream[k]) onStream++;
        maxD = Math.max(maxD, Math.hypot(s.x - c[0], s.z - c[1]));
      }
      o.onStream = onStream; o.maxD = maxD;
      return o;
    });
    console.log(JSON.stringify(r));
    expect(r.cross.length).toBeGreaterThanOrEqual(2);
    for (const len of r.cross) { expect(len).toBeGreaterThan(0); expect(len).toBeLessThanOrEqual(5); }
    expect(r.walk).toBe(true);
    expect(r.build).toBe('A stream is in the way');
    expect(r.lmk).toBe(true);
    expect(r.reach).toBe(true);
    expect(r.walkOk).toBe(true);
    expect(r.onStream).toBeGreaterThan(0);
    expect(r.maxD).toBeLessThan(4);
    expect(r.ripples).toBeGreaterThan(0);
    // oude save (generator 4): zelfde terrein als voorheen, geen nieuwe waterval
    const old = await page.evaluate(() => {
      const VE = window.VE, g0 = VE.game, save = JSON.parse(JSON.stringify(g0.serialize()));
      save.g = 4;
      g0.dispose();
      const g = new VE.Game(VE.view.scene); VE.game = g; g.init(save);
      g.sr = VE.makeSettlerRender(g.root); g.fx = new VE.FX(g.root, g); g.piles = new VE.StockpileRender(g.root); g.started = true;
      const ref = new VE.World(save.seed, new THREE.Group()); ref.gen = 4; ref.generate();
      let diff = 0; for (let k = 0; k < ref.type.length; k++) if (ref.type[k] !== g.world.type[k]) diff++;
      return { gen: g.world.gen, falls: (g.world.features.falls || []).length, stream: !!g.world.stream, hidden: g.landmarks.filter(l => l.kind === 'falls_hidden').length, mtn: g.landmarks.filter(l => l.kind === 'falls_mtn').length, diff };
    });
    console.log('oude save', JSON.stringify(old));
    expect(old).toEqual({ gen: 4, falls: 0, stream: false, hidden: old.hidden, mtn: 0, diff: 0 });
    expect(errs(errors)).toEqual([]);
  });

  test('beelden: waterval van voren, opzij en van boven', async ({ page }, info) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    await openGame(page);
    await startNewVillage(page);
    for (const seed of [SEEDS[0], SEEDS[7]]) {
      const falls = await freshGame(page, seed);
      const f = falls[0];
      for (const [nm, dist, pitch, yawOff] of [['voor', 7, 0.5, 0], ['opzij', 8, 0.7, 0.9], ['boven', 15, 1.05, 0.3]]) {
        await page.evaluate(([f, dist, pitch, yawOff]) => {
          const VE = window.VE, c = VE.view.cam, g = VE.game;
          c.tx = f.x; c.tz = f.z; c.ty = g.world.heightAt(f.x, f.z) + f.drop * 0.5; c.tdist = c.dist = dist; c.pitch = pitch; c.tyaw = c.yaw = f.rot + yawOff;
          if (VE.natureForceSync) VE.natureForceSync();
          document.querySelectorAll('.toast').forEach(t => t.remove());
        }, [f, dist, pitch, yawOff]);
        await page.waitForTimeout(600);
        await shot(page, info.project.name, `waterval-${seed}-${nm}`);
      }
    }
    expect(errs(errors)).toEqual([]);
  });
});
