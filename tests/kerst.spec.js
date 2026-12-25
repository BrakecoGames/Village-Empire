// Kerstversie (js/christmas.js): periode, versiering, rendieren, cadeautjes, kerstman, opslaan en laden.
const { test, expect } = require('@playwright/test');
const { trackErrors, isolate, openGame, startNewVillage, shot } = require('./helpers');
const errs = errors => errors.filter(e => !/crazygames/.test(e.text)).map(e => e.text);

async function openXmas(page) {
  await isolate(page);
  await page.goto('/index.html?xmas=1');
  await page.locator('#menuBtns').waitFor({ state: 'visible', timeout: 60_000 });
  await page.waitForFunction(() => window.VE && window.VE.game && window.VE.ui);
}

test.describe('Kerstversie', () => {
  test('periode: van 18 december t/m 2 januari, daarbuiten het gewone spel', async ({ page }) => {
    const errors = trackErrors(page);
    await openGame(page);                                                   // automatische test zonder ?xmas=1: uit
    const r = await page.evaluate(() => {
      const X = window.VE.Xmas, d = (m, q) => X.inSeason(new Date(2026, m - 1, q, 12));
      return { on: X.on, fx: !!X.Fx, g: window.VE.game._xmas, cls: document.documentElement.classList.contains('xmas'),
        aan: [d(12, 18), d(12, 25), d(12, 31), d(1, 1), d(1, 2)], uit: [d(12, 17), d(1, 3), d(7, 1), d(11, 30)] };
    });
    expect(r).toEqual({ on: false, fx: false, g: null, cls: false, aan: [true, true, true, true, true], uit: [false, false, false, false] });
    expect(errs(errors)).toEqual([]);
  });

  test('versierd dorp, rode neuzen, cadeautje openen, kerstman, opslaan en laden', async ({ page }, info) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page), mob = info.project.name === 'mobile';
    await openXmas(page);
    await shot(page, info.project.name, 'kerst-menu');
    await startNewVillage(page);
    const a = await page.evaluate(async () => {
      const VE = window.VE, g = VE.game, X = g._xmas; g.world.explored.fill(1); g.world.fogDirty = true;
      let n = 0;
      for (const t of ['house', 'house', 'woodcutter']) { let ok = false; for (let r = 3; r < 9 && !ok; r++) for (let q = 0; q < 24 && !ok; q++) { const i = Math.floor(g.hq.cx + Math.sin(q) * r), j = Math.floor(g.hq.cz + Math.cos(q) * r); if (g.canPlace(t, i, j).ok) { g.complete(g.placeBuilding(t, i, j), true); ok = true; n++; } } }
      X.refresh(); X.stats.built = 0; X.refresh(); X.update(0.01, VE.view.camera);
      const deer = g.wild.list.find(d => d.key === 'deer' && !d.dead), c = VE.view.cam, keep = [c.tx, c.tz];
      c.tx = deer.x; c.tz = deer.z; c.ty = g.world.heightAt(c.tx, c.tz); c.update(0.01); VE.view.camera.updateMatrixWorld(); VE.view.camera.matrixWorldInverse.copy(VE.view.camera.matrixWorld).invert();
      g.wr.render(g.wild, VE.view.camera, 0.01); X.update(0.01, VE.view.camera); const noses = X.stats.noses;
      c.tx = keep[0]; c.tz = keep[1]; c.ty = g.world.heightAt(c.tx, c.tz); c.update(0.01);
      return { n, big: X.big.size, roofs: X.stats.roofs, buildings: g.buildings.filter(b => b.built && !b.def.pile).length, trees: X.trees.length, noses, gifts: X.gifts.length, plan: X.plan.length,
        rots: (() => { let n = 0, kaal = 0; g.root.traverse(o => { if (o.isMesh && /^(deposit_|crags_)/.test(o.name)) { n++; if (!o.material._snow) kaal++; } }); return [n > 0, kaal]; })() };
    });
    console.log('kerst', JSON.stringify(a));
    expect(a.rots).toEqual([true, 0]); expect(a.big).toBe(1); expect(a.roofs).toBe(a.buildings); expect(a.trees).toBeGreaterThan(20);
    expect(a.noses).toBeGreaterThan(0); expect(a.gifts).toBe(a.plan); expect(a.plan).toBeGreaterThanOrEqual(20);
    await page.waitForTimeout(1500);
    await shot(page, info.project.name, 'kerst-dorp');

    // een cadeautje aantikken: beloning, weg uit het landschap, en een tweede keer openen kan niet
    const p = await page.evaluate(() => {
      const VE = window.VE, g = VE.game, q = g._xmas.gifts[0], c = VE.view.cam;
      c.tx = q.x; c.tz = q.z; c.ty = q.y; c.tdist = c.dist = 10; c.update(0); VE.view.camera.updateMatrixWorld();
      g.speed = 1; window.voor = JSON.stringify([g.gold, g.stock]);
      const v = new THREE.Vector3(q.x, q.y + 0.1, q.z).project(VE.view.camera);
      return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight, n: q.n };
    });
    if (mob) await page.touchscreen.tap(p.x, p.y); else await page.mouse.click(p.x, p.y);
    await page.waitForFunction(() => window.VE.game.players[0].xmas && window.VE.game.players[0].xmas.o.length === 1, null, { timeout: 20_000 });
    const b = await page.evaluate(async n => {
      const VE = window.VE, g = VE.game, again = VE.applyCommand(g, { type: 'openGift', playerId: 0, year: VE.Xmas.year, n });
      return { change: JSON.stringify([g.gold, g.stock]) !== window.voor, again: again.ok, gone: !g._xmas.gifts.some(q => q.n === n) };
    }, p.n);
    expect(b).toEqual({ change: true, again: false, gone: true });

    // kerstman: vliegt over, laat een pakje vallen, dat geeft goud (en niet twee keer achter elkaar)
    const s = await page.evaluate(async () => {
      const VE = window.VE, g = VE.game, X = g._xmas; X.drop = null; X.sleigh = null; X.startSanta(); X.sleigh.s = -1.5; X.moveSanta(0.1); const vis = X.sleigh.m.visible;
      X.moveSanta(0.4); const drop = !!X.drop, gold = g.gold; X.moveSanta(20);
      const r1 = VE.applyCommand(g, { type: 'santaGift', playerId: 0 }), r2 = VE.applyCommand(g, { type: 'santaGift', playerId: 0 });
      return { vis, drop, weg: X.sleigh === null, ok: r1.ok, twee: r2.ok, plus: g.gold - gold };
    });
    expect(s).toEqual({ vis: true, drop: true, weg: true, ok: true, twee: false, plus: 30 });

    // opslaan, laden en een snapshot onthouden welke cadeautjes open zijn
    const o = await page.evaluate(() => {
      const VE = window.VE, g = VE.game, keep = g.players[0].xmas.o.slice(), snap = JSON.parse(JSON.stringify(g.snapshot(true))), ser = JSON.parse(JSON.stringify(g.serialize({})));
      const c = new VE.Game(VE.view.scene); c.init(snap); const same = c.stateHash() === g.stateHash(), a = c.players[0].xmas.o; c.dispose();
      const d = new VE.Game(VE.view.scene); d.init(ser); const e = d.players[0].xmas.o, plan = JSON.stringify(VE.Xmas.plan(d, 0, VE.Xmas.year)) === JSON.stringify(VE.Xmas.plan(g, 0, VE.Xmas.year)); d.dispose();
      return { keep, a, e, same, plan };
    });
    expect(o.keep.length).toBe(1); expect(o.a).toEqual(o.keep); expect(o.e).toEqual(o.keep); expect(o.same).toBe(true); expect(o.plan).toBe(true);
    expect(errs(errors)).toEqual([]);
  });

  test('alle cadeautjes: bonus; de versiering verandert de simulatie niet; vaak opnieuw beginnen gaat goed', async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    await openXmas(page);
    const r = await page.evaluate(async () => {
      const VE = window.VE;
      VE.newGame(null);
      const g = VE.game; g.world.explored.fill(1);
      const plan = VE.Xmas.plan(g, 0, VE.Xmas.year); let last = null;
      for (const q of plan) last = VE.applyCommand(g, { type: 'openGift', playerId: 0, year: VE.Xmas.year, n: q.n });
      const bad = [VE.applyCommand(g, { type: 'openGift', playerId: 0, year: VE.Xmas.year, n: 99 }).ok, VE.applyCommand(g, { type: 'openGift', playerId: 0, year: 1, n: 0 }).ok];
      // zelfde seed met en zonder versiering
      const run = fx => { const q = new VE.Game(VE.view.scene); q.init({ fresh: true, seed: 777, setup: { start: 0, opponents: [{ level: 'easy' }] } }); const X = fx ? new VE.Xmas.Fx(q) : null; for (let i = 0; i < 600; i++) { q.tick(); if (X && i % 50 === 0) X.refresh(); } const h = q.stateHash(); q.dispose(); return h; };
      const same = run(true) === run(false);
      for (let i = 0; i < 5; i++) { VE.newGame(null); await new Promise(f => setTimeout(f, 60)); }
      return { ok: last.ok, all: last.all, found: last.found, n: plan.length, bad, same, fx: !!VE.game._xmas };
    });
    console.log('kerst-alles', JSON.stringify(r));
    expect(r.ok).toBe(true); expect(r.all).toBe(true); expect(r.found).toBe(r.n); expect(r.bad).toEqual([false, false]); expect(r.same).toBe(true); expect(r.fx).toBe(true);
    expect(errs(errors)).toEqual([]);
  });
});
