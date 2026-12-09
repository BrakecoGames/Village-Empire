// Gevechten met echte animaties (public/models/combat.glb uit tools/blender/models/combat.py, js/combat.js):
// - alle soldatentypes tegen elkaar: schade valt op het klapmoment van de clip, pijlen vliegen en raken bij aankomst;
// - verdedigen (schild, pareren), reacties, omvallen, juichen; geen doorlopen door elkaar;
// - klein en groot gevecht (2 × 150), determinisme en snapshot midden in een gevecht;
// - beeld: clips uit combat.glb in de renderer, screenshots dichtbij en van ver, framerate met honderden soldaten.
const { test, expect } = require('@playwright/test');
const { trackErrors, openGame, shot } = require('./helpers');

const errs = errors => errors.filter(e => !/crazygames/.test(e.text)).map(e => e.text);
const TYPES = ['swordsman', 'archer', 'spearman', 'dagger', 'axeman', 'crossbowman'];

async function startVs(page) {
  await openGame(page);
  await page.locator('#btnNew').click();
  await page.locator('[data-set="opp"] button[data-v="1"]').click();
  await page.locator('[data-set="lv1"] button[data-v="normal"]').click();   // zoals vóór de nieuwe standaard (Easy)
  await page.locator('#spStart').click();
  await page.waitForFunction(() => window.VE.playing === true);
  await page.evaluate(() => window.VE.glbAllReady);
  await page.evaluate(() => {
    const VE = window.VE;
    window.T = {
      make(seed) {
        const g = new VE.Game(VE.view.scene);
        g.init({ fresh: true, seed: seed, setup: { start: 0, opponents: [{ level: 'normal' }] } });
        const ai = g.players.find(p => p.kind === 'ai'); ai.ai.t = 1e9; g.maxPop = 2000;   // AI denkt niet mee (zuivere gevechtstest)
        return g;
      },
      mk(g, pid, t, x, z) { return g.as(pid, () => { const s = g.spawnSettler(); const sp = g.freeSpotNear(x, z, []); s.x = sp[0]; s.z = sp[1]; s.y = g.world.heightAt(sp[0], sp[1]); g.makeSoldier(s, t); s.sol.h = sp; return s; }); },
      // open veld tussen de twee dorpen
      field(g) { const ai = g.players.find(p => p.kind === 'ai').id, a = g.hqOf(ai), m = g.hqOf(g.me); return { ai, x: (a.cx + m.cx) / 2, z: (a.cz + m.cz) / 2 }; }
    };
  });
}

test.describe('Gevechten met animaties', () => {
  test('alle types tegen alle types: schade op het klapmoment, pijlen raken bij aankomst, verdedigen, omvallen, juichen', async ({ page }) => {
    test.setTimeout(300_000);
    const errors = trackErrors(page);
    await startVs(page);
    const r = await page.evaluate(TYPES => {
      const VE = window.VE, P = VE.Game.prototype, CL = VE.COMBAT_CLIPS, out = [];
      // meten: op welk moment van de clip valt de schade?
      const log = [];
      const strike0 = P.strike, impact0 = P.impact;
      P.impact = function (s) { const o = s.sol; log.push({ k: 'imp', id: s.id, t: this.time, c: o.swc, f: o.sw / o.swd, ranged: VE.COMBAT_STYLE[o.t].ranged }); return impact0.apply(this, arguments); };
      P.strike = function (t, a, ax, az, dmg, at, dead, ranged) { log.push({ k: 'hit', id: a ? a.id : 0, tid: t.id, t: this.time, ranged, rx: null }); const r = strike0.apply(this, arguments); log[log.length - 1].rx = t.sol.rxc; return r; };
      const vic = [];
      try {
        for (const A of TYPES) for (const B of TYPES) {
          const g = window.T.make(777), f = window.T.field(g);
          const a = window.T.mk(g, g.me, A, f.x - 1.5, f.z), b = window.T.mk(g, f.ai, B, f.x + 1.5, f.z);
          log.length = 0;
          let ticks = 0;
          const seen = new Set();
          while (ticks < 3000 && g.soldiers(undefined, g.me).length && g.soldiers(undefined, f.ai).length) {
            g.tick(); ticks++;
            for (const s of [a, b]) if (s.sol) { if (s.sol.swc) seen.add(s.sol.swc); if (s.sol.rxc) seen.add(s.sol.rxc); }
          }
          for (let i = 0; i < 20; i++) { g.tick(); for (const s of [a, b]) if (s.sol && s.sol.vic > 0) seen.add('c_victory'); }
          // klapmoment: f ≈ hit-fractie van de clip (binnen één tick)
          const dt = 1 / 20;
          let bad = 0, imps = 0, arrowsOk = 0, arrows = 0;
          for (const e of log) if (e.k === 'imp') {
            imps++;
            const C = CL[e.c]; const near = C.hit.some(h => Math.abs(e.f - h) < 0.2);
            if (!near) bad++;
            if (e.ranged) {                                          // pijl: schade later dan het loslaten
              arrows++;
              const hit = log.find(x => x.k === 'hit' && x.id === e.id && x.t > e.t - 1e-9);
              if (!hit || hit.t - e.t > 0.06) arrowsOk++;
            }
          }
          out.push({ A, B, ticks, imps, bad, arrows, arrowsOk, win: g.soldiers(undefined, g.me).length ? A : B, clips: [...seen] });
          g.dispose();
        }
      } finally { P.strike = strike0; P.impact = impact0; }
      return out;
    }, TYPES);
    const all = new Set();
    for (const x of r) {
      for (const c of x.clips) all.add(c);
      expect(x.ticks, x.A + ' tegen ' + x.B).toBeLessThan(3000);       // er komt een einde aan
      expect(x.imps).toBeGreaterThan(0);
      expect(x.bad, x.A + ' tegen ' + x.B + ': schade buiten het klapmoment').toBe(0);
      if (x.arrows) expect(x.arrowsOk / x.arrows).toBeGreaterThan(0.6); // pijlen vliegen eerst (dichtbij: korte vlucht)
    }
    console.log('duels', r.map(x => x.A[0] + x.B[0] + ':' + x.win[0] + '/' + x.ticks).join(' '));
    console.log('clips', [...all].sort().join(' '));
    for (const c of ['c_sw_h', 'c_sw_v', 'c_sw_stab', 'c_sp_thrust', 'c_ax_v', 'c_ax_h', 'c_dg_combo', 'c_bow', 'c_xb', 'c_hit', 'c_stagger', 'c_block', 'c_sw_parry', 'c_victory'])
      expect(all.has(c), c).toBe(true);
    expect(errs(errors)).toEqual([]);
  });

  test('groot gevecht (2 × 150): eindigt, niet door elkaar, snel genoeg, deterministisch en snapshot midden in het gevecht', async ({ page }) => {
    test.setTimeout(300_000);
    const errors = trackErrors(page);
    await startVs(page);
    const r = await page.evaluate(TYPES => {
      const VE = window.VE;
      const army = (g, f) => {
        for (let n = 0; n < 150; n++) {
          const t = TYPES[n % 6], row = Math.floor(n / 15), col = n % 15;
          window.T.mk(g, g.me, t, f.x - 4 - row * 0.45, f.z - 3 + col * 0.42);
          window.T.mk(g, f.ai, TYPES[(n + 3) % 6], f.x + 4 + row * 0.45, f.z - 3 + col * 0.42);
        }
      };
      const g = window.T.make(4242), f = window.T.field(g);
      army(g, f);
      const g2 = window.T.make(4242), f2 = window.T.field(g2);
      army(g2, f2);
      let ms = 0, maxMs = 0, ticks = 0, minD = 9, close = 0, pairs = 0, hashMid = null, snap = null;
      while (ticks < 4000 && g.soldiers(undefined, g.me).length && g.soldiers(undefined, f.ai).length) {
        const t0 = performance.now(); g.tick(); const d = performance.now() - t0; ms += d; maxMs = Math.max(maxMs, d);
        g2.tick(); ticks++;
        if (ticks === 300) { snap = g.snapshot(); hashMid = g.stateHash(); }
        if (ticks % 50 === 0) {
          const st = g.settlers.filter(s => s.mode === 'soldier' && !s.path);
          for (let i = 0; i < st.length; i++) for (let j = i + 1; j < st.length; j++) {
            const d = Math.hypot(st[i].x - st[j].x, st[i].z - st[j].z); pairs++;
            if (d < 0.15) close++; minD = Math.min(minD, d);
          }
        }
      }
      const same = g.stateHash() === g2.stateHash();
      // snapshot op tick 300 laden en even ver doorrekenen: zelfde toestand als het origineel op dat moment?
      const g3 = new VE.Game(VE.view.scene); g3.init(snap);
      const back = g3.stateHash() === hashMid;
      const res = { ticks, avgMs: +(ms / ticks).toFixed(2), maxMs: +maxMs.toFixed(1), close, pairs, minD: +minD.toFixed(3), same, back,
        left: [g.soldiers(undefined, g.me).length, g.soldiers(undefined, f.ai).length] };
      g.dispose(); g2.dispose(); g3.dispose();
      return res;
    }, TYPES);
    console.log('groot gevecht', JSON.stringify(r));
    expect(r.ticks).toBeLessThan(4000);
    expect(Math.min(...r.left)).toBe(0);
    expect(r.same).toBe(true);
    expect(r.back).toBe(true);
    expect(r.close / Math.max(1, r.pairs)).toBeLessThan(0.002);      // nauwelijks soldaten op elkaar
    expect(r.avgMs).toBeLessThan(12);                                // 300 soldaten in één simulatiestap
    expect(errs(errors)).toEqual([]);
  });

  test('beeld: gevechtsclips in de renderer, dichtbij en van ver, omvallen; framerate met 300 soldaten', async ({ page }, info) => {
    test.setTimeout(300_000);
    const errors = trackErrors(page);
    await startVs(page);
    const info0 = await page.evaluate(TYPES => {
      const VE = window.VE, g = VE.game, ai = g.players.find(p => p.kind === 'ai').id, m = g.hqOf(g.me);
      g.players[ai].ai.t = 1e9;
      const A = VE.settlerAssets;
      // open plek bij mijn dorpshuis
      const cx = m.cx + 5, cz = m.cz + 4;
      for (let n = 0; n < 6; n++) {
        window.T.mk(g, g.me, TYPES[n], cx - 0.9, cz - 1.5 + n * 0.6);
        window.T.mk(g, ai, TYPES[(n + 2) % 6], cx + 0.9, cz - 1.5 + n * 0.6);
      }
      VE.view.cam.focus(cx, cz);
      return { clips: A ? Object.keys(A.clips).filter(k => k.indexOf('c_') === 0).length : 0, src: VE.settlerSource, cx, cz };
    }, TYPES);
    expect(info0.src).toBe('glb');
    expect(info0.clips).toBeGreaterThanOrEqual(21);
    // dichtbij
    await page.evaluate(() => { const c = window.VE.view.cam; c.dist = c.tdist = 7; });
    await page.waitForTimeout(1600);
    const mid = await page.evaluate(() => {
      const g = window.VE.game, sol = g.settlers.filter(s => s.mode === 'soldier');
      return { clips: [...new Set(sol.map(s => s._clip))], n: sol.length };
    });
    console.log('clips in beeld', mid.clips.join(' '));
    expect(mid.clips.some(c => /^c_/.test(c))).toBe(true);
    await shot(page, info.project.name, 'gevecht-dichtbij');
    await page.waitForTimeout(2500);
    await shot(page, info.project.name, 'gevecht-dichtbij-2');
    // gevallen soldaat ligt er nog even (alleen beeld)
    // (headless rendert traag; de simulatie hier een stuk vooruit zetten tot de eerste valt)
    const fell = await page.evaluate(() => { const g = window.VE.game; for (let i = 0; i < 3000 && !g.sr.corpses.length; i++) g.tick(); return g.sr.corpses.length; });
    expect(fell).toBeGreaterThan(0);
    await page.waitForTimeout(900);
    await shot(page, info.project.name, 'gevecht-gevallen');
    // van ver
    await page.evaluate(() => { const c = window.VE.view.cam; c.dist = c.tdist = 28; });
    await page.waitForTimeout(800);
    await shot(page, info.project.name, 'gevecht-ver');
    // 300 soldaten: framerate
    const perf = await page.evaluate(async TYPES => {
      const VE = window.VE, g = VE.game, ai = g.players.find(p => p.kind === 'ai').id, m = g.hqOf(g.me);
      const cx = m.cx + 6, cz = m.cz + 6; g.maxPop = 2000;
      for (let n = 0; n < 150; n++) {
        const row = Math.floor(n / 15), col = n % 15;
        window.T.mk(g, g.me, TYPES[n % 6], cx - 3 - row * 0.45, cz - 3 + col * 0.42);
        window.T.mk(g, ai, TYPES[(n + 3) % 6], cx + 3 + row * 0.45, cz - 3 + col * 0.42);
      }
      VE.view.cam.focus(cx, cz);
      await new Promise(r => setTimeout(r, 3000));
      // CPU-kant per beeld: simulatie (alle ticks van dat beeld) + renderer (animaties sampelen, instances vullen).
      // De GPU-tijd zegt in de headless test niets (software-rendering); die wordt hier niet gemeten.
      const T = { tick: 0, sr: 0 }, t0 = g.tick, sr = g.sr, r0 = sr.render;
      g.tick = function () { const a = performance.now(); t0.call(this); T.tick += performance.now() - a; };
      sr.render = function () { const a = performance.now(); r0.apply(this, arguments); T.sr += performance.now() - a; };
      let n = 0;
      await new Promise(res => { const f = () => { if (++n < 40) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
      delete g.tick; sr.render = r0;
      return { tickMs: +(T.tick / n).toFixed(2), renderMs: +(T.sr / n).toFixed(2), stats: sr.stats, sol: g.settlers.filter(s => s.mode === 'soldier').length,
        fighting: g.settlers.filter(s => s.sol && s.sol.eng).length };
    }, TYPES);
    console.log('perf', info.project.name, JSON.stringify(perf));
    await shot(page, info.project.name, 'gevecht-groot');
    // buiten beeld: camera ver van het leger → die soldaten worden niet gesampeld of getekend
    const cul = await page.evaluate(async () => {
      const VE = window.VE, g = VE.game, m = g.hqOf(g.me);
      VE.view.cam.focus(m.cx - 30, m.cz - 30); VE.view.cam.dist = VE.view.cam.tdist = 10;
      await new Promise(r => setTimeout(r, 1500));
      const sr = g.sr, r0 = sr.render; let ms = 0, n = 0;
      sr.render = function () { const a = performance.now(); r0.apply(this, arguments); ms += performance.now() - a; n++; };
      await new Promise(res => { const f = () => { if (n < 20) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
      sr.render = r0;
      return { culled: sr.stats.culled, settlers: sr.stats.settlers, renderMs: +(ms / n).toFixed(2) };
    });
    console.log('buiten beeld', info.project.name, JSON.stringify(cul), 'in beeld', perf.renderMs);
    expect(cul.culled).toBeGreaterThan(250);
    expect(cul.renderMs).toBeLessThan(perf.renderMs);
    expect(perf.sol).toBeGreaterThan(250);
    expect(perf.fighting).toBeGreaterThan(100);
    expect(perf.tickMs + perf.renderMs).toBeLessThan(16);         // past ruim in een beeld van 60 fps
    expect(errs(errors)).toEqual([]);
  });
});
