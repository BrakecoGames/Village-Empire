// © 2026 Brakeco Games
// Determinisme voor lockstep-multiplayer: elke computer en telefoon moet met dezelfde seed en dezelfde commando's
// precies hetzelfde potje spelen (zelfde bits). Getest:
// - het apparaat (VE.isMobile) verandert niets aan wereld of verloop, ook niet met AI en een groot gevecht met alle
//   eenheden (ook haakbus en kanon);
// - de simulatie gebruikt geen wiskunde die per browser mag verschillen (Math.sin, atan2, pow, hypot, ** ...),
//   maar VE.M (js/dmath.js), en leest het apparaat niet;
// - VE.M is nauwkeurig en klopt in de randgevallen;
// - project webkit (Safari) speelt exact hetzelfde potje als Chromium (draai desktop eerst).
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { trackErrors, openGame, startNewVillage } = require('./helpers');

const SIM = ['sim', 'handling', 'combat', 'military', 'scout', 'mining', 'fishing', 'food', 'rescue', 'wildlife', 'squirrel', 'sulfur', 'world', 'worldgen', 'streams',
  'landmarks', 'crags', 'rocks', 'paths', 'players', 'commands', 'ai/ai', 'ai/army', 'ai/planner', 'ai/difficulty'];

test.describe('determinisme', () => {
  test('geen browserafhankelijke wiskunde en geen apparaat in de simulatie', async () => {
    const bad = [];
    for (const f of SIM) {
      const src = fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8').split('\n');
      src.forEach((l, i) => {
        const code = l.replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, '');
        if (/Math\.(sin|cos|tan|asin|acos|atan|atan2|sinh|cosh|tanh|exp|expm1|log|log2|log10|log1p|pow|hypot|cbrt)\(|\*\*/.test(code)) bad.push(f + ':' + (i + 1) + ' wiskunde');
        // THREE-hoeken (Math.sin binnenin) alleen op tijdelijke objecten voor de weergave (_q, q4), niet op de status (a.q, s.tq ...)
        if (/[A-Za-z]\w*\.\w+\.(setFromAxisAngle|setFromEuler|setFromUnitVectors|slerp)\(/.test(code)) bad.push(f + ':' + (i + 1) + ' THREE-hoek');
      });
    }
    // het apparaat mag alleen de weergave sturen (schaduwen, pools); in de simulatiebestanden staat het nergens
    for (const f of ['sim', 'combat', 'military', 'commands', 'players', 'paths', 'world', 'worldgen', 'wildlife', 'ai/ai', 'ai/army', 'ai/planner', 'ai/difficulty']) {
      const src = fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8').split('\n');
      src.forEach((l, i) => { if (/VE\.isMobile/.test(l) && !/castShadow|receiveShadow/.test(l)) bad.push(f + ':' + (i + 1) + ' isMobile'); });
    }
    expect(bad).toEqual([]);
  });

  test('VE.M: nauwkeurig (≈ 1 ulp) en juiste randgevallen', async ({ page }) => {
    const errors = trackErrors(page);
    await openGame(page);
    const r = await page.evaluate(() => {
      const M = window.VE.M; let seed = 7; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const err = {};
      const chk = (k, n, gen, f, g) => { let m = 0; for (let i = 0; i < n; i++) { const x = gen(); const a = f(x), b = g(x); m = Math.max(m, Math.abs(a - b) / Math.max(1, Math.abs(b))); } err[k] = m; };
      chk('sin', 2e5, () => (R() - 0.5) * 2000, M.sin, Math.sin);
      chk('cos', 2e5, () => (R() - 0.5) * 2000, M.cos, Math.cos);
      chk('atan', 2e5, () => (R() - 0.5) * 1e4, M.atan, Math.atan);
      chk('atan2', 2e5, () => [(R() - 0.5) * 100, (R() - 0.5) * 100], v => M.atan2(v[0], v[1]), v => Math.atan2(v[0], v[1]));
      chk('exp', 2e5, () => (R() - 0.5) * 60, M.exp, Math.exp);
      chk('log', 2e5, () => Math.pow(10, R() * 20 - 10), M.log, Math.log);
      chk('pow', 2e5, () => [R() * 10, (R() - 0.3) * 5], v => M.pow(v[0], v[1]), v => Math.pow(v[0], v[1]));
      chk('hypot', 2e5, () => [(R() - 0.5) * 100, (R() - 0.5) * 100], v => M.hypot(v[0], v[1]), v => Math.hypot(v[0], v[1]));
      const edge = [[M.atan2(0, -1), Math.PI], [M.atan2(-0, -1), -Math.PI], [M.atan2(0, 0), 0], [M.atan2(1, 0), Math.PI / 2], [M.atan2(-1, 0), -Math.PI / 2],
        [M.atan2(-1, -1), -3 * Math.PI / 4], [M.sin(Math.PI / 2), 1], [M.cos(0), 1], [M.cos(Math.PI), -1], [M.exp(0), 1], [M.log(1), 0],
        [M.pow(2, 10), 1024], [M.pow(-2, 3), -8], [M.pow(0.5, -2), 4], [M.pow(9, 0.5), 3], [M.hypot(3, 4), 5], [M.hypot(1, 2, 2), 3], [M.sq(-3), 9]]
        .filter(([a, b]) => !(Object.is(a, b) || Math.abs(a - b) < 1e-15)).length;
      return { err, edge, nan: [M.sin(Infinity), M.log(-1), M.atan2(NaN, 1)].every(Number.isNaN) };
    });
    console.log('VE.M fout', JSON.stringify(r.err));
    for (const [k, e] of Object.entries(r.err)) expect(e, k).toBeLessThan(1e-13);
    expect(r.edge).toBe(0);
    expect(r.nan).toBe(true);
    expect(errors).toEqual([]);
  });

  test('zelfde potje op computer en telefoon: AI, groot gevecht met alle eenheden, opslaan en verder', async ({ page }, info) => {
    test.setTimeout(600_000);
    const errors = trackErrors(page);
    await openGame(page); await startNewVillage(page);
    await page.evaluate(() => window.VE.glbAllReady);
    const r = await page.evaluate(() => {
      const VE = window.VE, mob0 = VE.isMobile, TYPES = VE.SOLDIER_ORDER;
      const play = mob => {
        VE.isMobile = mob;
        const g = new VE.Game(VE.view.scene);
        g.init({ fresh: true, seed: 90210, setup: { start: 0, opponents: [{ level: 'hard' }, { level: 'normal' }] } });
        const hs = [];
        for (let t = 0; t < 7000; t++) {
          if (t === 200) {
            // twee legers bij mijn dorpshuis: elk type een paar keer, beide kanten
            const h = g.hqOf(g.me), ai = g.players.find(p => p.kind === 'ai').id;
            TYPES.forEach((ty, n) => [[g.me, 2.5], [ai, 4.5], [g.me, 3], [ai, 5]].forEach(([pid, d]) => g.as(pid, () => {
              const s = g.spawnSettler(), sp = g.freeSpotNear(h.cx + d, h.cz - 3 + n * 0.8, []);
              s.x = sp[0]; s.z = sp[1]; s.y = g.world.heightAt(sp[0], sp[1]); g.makeSoldier(s, ty); s.sol.h = sp;
            })));
          }
          g.tick();
          if (t % 1000 === 999) hs.push(g.stateHash());
        }
        const out = { hs, lost: g.players.map(p => (p.stats && p.stats.lost) || 0), snap: JSON.stringify(g.snapshot(true)) };
        g.dispose();
        return out;
      };
      const pc = play(false), phone = play(true);
      // telefoon laadt de opslag van de computer en speelt verder: zelfde uitkomst als de computer
      const cont = mob => { VE.isMobile = mob; const g = new VE.Game(VE.view.scene); g.init(JSON.parse(pc.snap)); for (let t = 0; t < 1500; t++) g.tick(); const h = g.stateHash(); g.dispose(); return h; };
      const c1 = cont(false), c2 = cont(true);
      VE.isMobile = mob0;
      return { pc: pc.hs, phone: phone.hs, lost: pc.lost, cont: [c1, c2] };
    });
    console.log('det-apparaat', info.project.name, JSON.stringify(r));
    // andere engines (webkit, firefox) spelen exact hetzelfde potje als Chromium: de Chromium-run schrijft zijn hashes weg
    const ref = path.join(os.tmpdir(), 'village-empire-det-hashes.json');
    if (info.project.name === 'desktop') fs.writeFileSync(ref, JSON.stringify({ pc: r.pc, cont: r.cont[0] }));
    else if (info.project.name !== 'mobile') {
      expect(fs.existsSync(ref), 'eerst de Chromium-run (project desktop)').toBe(true);
      const c = JSON.parse(fs.readFileSync(ref, 'utf8'));
      expect(r.pc, info.project.name + ' = Chromium').toEqual(c.pc);
      expect(r.cont[0], info.project.name + ' = Chromium na opslaan').toBe(c.cont);
    }
    expect(r.pc.length).toBe(7);
    expect(r.phone).toEqual(r.pc);
    expect(r.lost.reduce((a, b) => a + b, 0), 'er is echt gevochten').toBeGreaterThan(10);
    expect(r.cont[1]).toBe(r.cont[0]);
    expect(errors).toEqual([]);
  });
});
