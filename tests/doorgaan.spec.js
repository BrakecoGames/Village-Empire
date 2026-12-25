// Laatste planken (tip), hulp van de buren (niemand loopt vast) en doorspelen na een nederlaag via 'reclame'.
const { test, expect } = require('@playwright/test');
const { openGame, startNewVillage, trackErrors, shot } = require('./helpers');

async function helpers(page) {
  await page.evaluate(() => {
    const VE = window.VE;
    window.H = {
      spot(g, type) {
        const h = g.hq;
        for (let r = 3; r < 30; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
          if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
          if (g.canPlace(type, h.i + di, h.j + dj).ok) return [h.i + di, h.j + dj];
        }
        throw new Error('geen plek voor ' + type);
      },
      build(g, type, built) {
        const p = this.spot(g, type);
        if (built) { const b = g.placeBuilding(type, p[0], p[1], true); g.complete(b, true); return b; }
        return g.bmap[VE.applyCommand(g, { type: 'build', playerId: g.cur, buildingType: type, i: p[0], j: p[1] }).buildingId];
      },
      run(g, sec) { for (let t = 0; t < sec; t += VE.TICK) g.tick(); }
    };
  });
}
/* spel tegen de AI starten via het menu */
async function startWar(page, n = 1) {
  await page.locator('#btnNew').click();
  await page.locator('[data-set="opp"] button[data-v="' + n + '"]').click();
  await page.locator('[data-set="start"] button[data-v="0"]').click();
  await page.locator('#spStart').click();
  await page.waitForFunction(() => window.VE.playing === true && window.VE.game.skirmish);
}

test.describe('Laatste planken, niet vastlopen en doorspelen', () => {
  test('tip bij de laatste planken: Sawmill bouwen, eerst afmaken, Woodcutter', async ({ page }, info) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    await openGame(page); await startNewVillage(page); await helpers(page);
    const tip = page.locator('#tipBar');
    await expect(tip).toBeHidden();                                    // begin: 28 planken
    await page.evaluate(() => { const g = window.VE.game; g.speed = 1; g.stock.plank = 8; window.VE.ui.refreshHud(); });
    await expect(tip).toBeVisible();
    await expect(tip).toContainText(/last planks/i);
    await page.waitForTimeout(3500);
    await shot(page, info.project.name, 'tip-planken');
    const box = await tip.boundingBox(), vw = page.viewportSize().width;
    expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(vw);
    await tip.getByRole('button', { name: 'Build Sawmill' }).click();
    expect(await page.evaluate(() => window.VE.ui.tool)).toBe('sawmill');
    await expect(tip).toBeHidden();
    // Sawmill in aanbouw: voorrang aanbieden
    await page.evaluate(() => { window.VE.ui.setTool(null); const g = window.VE.game; window.S = window.H.build(g, 'sawmill', false); g.stock.plank = 4; window.VE.ui.refreshHud(); });
    await expect(tip).toContainText(/Finish your Sawmill/i);
    await tip.getByRole('button', { name: 'Build it first' }).click();
    expect(await page.evaluate(() => window.S.prio)).toBeGreaterThan(0);
    await expect(tip).toBeHidden();
    // Sawmill klaar, geen stammen en geen Woodcutter
    await page.evaluate(() => { const g = window.VE.game; g.complete(window.S, true); g.stock.log = 0; g.stock.plank = 1; window.VE.ui.refreshHud(); });
    await expect(tip).toContainText(/no logs/i);
    await tip.getByRole('button', { name: 'Close' }).click();
    await expect(tip).toBeHidden();
    // met een Woodcutter: niets meer te melden
    const none = await page.evaluate(() => { const g = window.VE.game; window.H.build(g, 'woodcutter', true); g.stock.plank = 1; return window.VE.ui.plankTip(); });
    expect(none).toBeNull();
    expect(errors).toEqual([]);
  });

  test('niemand loopt vast: geen bomen, geen steen, geen eten', async ({ page }) => {
    test.setTimeout(300_000);
    const errors = trackErrors(page);
    await openGame(page); await startNewVillage(page); await helpers(page);
    const r = await page.evaluate(() => {
      const VE = window.VE, g = VE.game, H = window.H, out = {};
      g.speed = 0;
      H.build(g, 'sawmill', true);
      for (const t of g.nature.trees) t.dead = true;                    // kaal land
      for (const x of g.nature.trees.slice()) if (g.world.tree) delete g.world.tree[x.k];
      g.nature.trees.length = 0; g.nature.acc = -1e9;
      const zero = () => { for (const r of ['plank', 'log', 'stone']) g.stock[r] = 0; };
      zero(); H.run(g, 20); out.early = [g.stock.plank, g.stock.stone];
      H.run(g, 60); out.later = [g.stock.plank, g.stock.stone];
      H.run(g, 60); out.cap = [g.stock.plank, g.stock.stone];
      // met die hulp komt een heel gebouw af (4 planken + 2 steen)
      const house = H.build(g, 'house', false); H.run(g, 240); out.house = house.built;
      // hongersnood op rang Hamlet: het dorp blijft in leven én gaat weer werken
      for (const f of VE.FOOD) g.stock[f] = 0;
      for (const s of g.settlers) s.food = 0;
      H.run(g, 100); out.stopped = g.settlers.filter(s => g.tooHungry(s)).length / g.settlers.length;
      H.run(g, 900); out.pop = g.settlers.length; out.working = g.settlers.filter(s => !g.tooHungry(s)).length;
      const wc = H.build(g, 'forester', false); H.run(g, 300); out.builtHungry = wc.built;
      // zelf iets maken: de hulp stopt
      g.stock.stone = 0; for (let k = 0; k < 8; k++) { g.stats.produced.stone = (g.stats.produced.stone || 0) + 1; H.run(g, 15); }
      out.noAid = g.stock.stone;
      return out;
    });
    console.log('vastlopen', JSON.stringify(r));
    expect(r.early).toEqual([0, 0]);
    expect(r.later[0]).toBeGreaterThan(0); expect(r.later[1]).toBeGreaterThan(0);
    expect(r.cap).toEqual([3, 3]);
    expect(r.house).toBe(true);
    expect(r.stopped).toBeGreaterThan(0.5);
    expect(r.pop).toBeGreaterThanOrEqual(8);
    expect(r.working).toBeGreaterThan(2);
    expect(r.builtHungry).toBe(true);
    expect(r.noAid).toBe(0);
    expect(errors).toEqual([]);
  });

  test('nederlaag: reclame bekijken en doorspelen, meerdere keren; ook na opslaan en herladen', async ({ page }, info) => {
    test.setTimeout(300_000);
    const errors = trackErrors(page);
    await openGame(page); await startWar(page, 2); await helpers(page);
    await page.waitForTimeout(1500);
    // vijandelijk leger bij het dorpshuis, dat valt
    const fall = () => page.evaluate(() => {
      const VE = window.VE, g = VE.game, hq = g.hq, ai = g.players.find(p => p.kind === 'ai');
      const list = [];
      for (let n = 0; n < 6; n++) {
        list.push(g.as(ai.id, () => { const s = g.spawnSettler(), sp = g.freeSpotNear(hq.cx + 2 + n * 0.3, hq.cz + 3, []); s.x = sp[0]; s.z = sp[1]; g.makeSoldier(s, 'swordsman'); s.sol.h = sp; return s; }));
      }
      ai.ai.attacking = true;
      VE.applyCommand(g, { type: 'attack', playerId: ai.id, unitIds: list.map(s => s.id), targetId: hq.id });
      hq.hp = 30;
      return { pop: g.settlers.filter(s => s.owner === g.me).length, b: g.buildings.filter(b => b.alive && b.owner === g.me).length, gold: g.gold, ids: list.map(s => s.id) };
    });
    const modal = page.locator('#modalBox');
    for (let k = 1; k <= 3; k++) {
      const was = await fall();
      await expect(modal).toContainText('Defeat', { timeout: 30_000 });
      const btn = modal.locator('[data-act="watchAd"]');
      await expect(btn).toBeVisible();
      if (k === 1) {
        await page.waitForTimeout(400); await shot(page, info.project.name, 'nederlaag-doorspelen');
        // wegtikken of Escape kan niet, en de tijd staat stil
        await page.mouse.click(3, 3); await page.keyboard.press('Escape');
        await expect(btn).toBeVisible();
        const t0 = await page.evaluate(() => window.VE.game.time); await page.waitForTimeout(700);
        expect(await page.evaluate(() => window.VE.game.time)).toBe(t0);
      }
      if (k === 2) {
        // terug naar het menu of de pagina sluiten: het dorp blijft bewaard
        await modal.locator('[data-act="endToMenu"]').click();
        await expect(page.locator('#btnContinue')).toBeVisible();
        await page.reload(); await page.locator('#btnContinue').waitFor({ state: 'visible', timeout: 30_000 });
        await page.locator('#btnContinue').click();
        await expect(btn).toBeVisible();
        await helpers(page);
      }
      const c0 = Date.now();
      await btn.click();
      await expect(modal).toContainText('Ad break');
      if (k === 1) await shot(page, info.project.name, 'reclame');
      await expect(page.locator('#modal')).toBeHidden({ timeout: 15_000 });
      expect(Date.now() - c0).toBeGreaterThan(2800);
      const now = await page.evaluate(() => {
        const VE = window.VE, g = VE.game, hq = g.hq, p = g.players[g.me], ai = g.players.filter(p => p.kind === 'ai');
        const foes = () => g.settlers.filter(s => s.mode === 'soldier' && s.owner !== g.me);
        const res = { hp: hq.hp, fallen: p.fallen, defeated: p.defeated, winner: g.winner, falls: p.stats.falls, pop: g.settlers.filter(s => s.owner === g.me).length,
          b: g.buildings.filter(b => b.alive && b.owner === g.me).length, gold: g.gold, attacking: ai.some(a => a.ai.attacking), next: ai.map(a => a.ai.nextAttack - g.time) };
        const t0 = g.time; for (let i = 0; i < 1800; i++) g.tick();
        const h2 = g.hq;
        res.ran = g.time - t0; res.hp2 = h2.hp; res.near = foes().filter(s => Math.hypot(s.x - h2.cx, s.z - h2.cz) < 12).length; res.foes = foes().length;
        for (const s of foes()) { g.settlers.splice(g.settlers.indexOf(s), 1); }
        return res;
      });
      console.log('doorspelen', k, JSON.stringify(was), JSON.stringify(now));
      expect(now.fallen).toBe(false); expect(now.defeated).toBe(false); expect(now.winner == null).toBe(true);
      expect(now.falls).toBe(k);
      expect(now.hp).toBeGreaterThan(1100);
      expect(now.pop).toBeGreaterThanOrEqual(was.pop); expect(now.b).toBe(was.b); expect(now.gold).toBeGreaterThanOrEqual(Math.min(120, was.gold));
      expect(now.attacking).toBe(false);
      for (const n of now.next) expect(n).toBeGreaterThan(290);
      expect(now.ran).toBeGreaterThan(80);
      expect(now.hp2).toBeGreaterThan(1100);
      expect(now.near).toBe(0);
    }
    // daarna kan de speler nog gewoon winnen
    const win = await page.evaluate(() => { const g = window.VE.game; for (const p of g.players) if (p.kind === 'ai') g.hurtBuilding(g.hqOf(p.id), 1e6, g.me); return g.winner === g.players[g.me].team; });
    expect(win).toBe(true);
    await expect(modal).toContainText('Victory');
    expect(errors).toEqual([]);
  });

  test('doorspelen is deterministisch en zit in de snapshot', async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    await openGame(page); await startNewVillage(page); await helpers(page);
    const r = await page.evaluate(() => {
      const VE = window.VE, play = () => {
        const g = new VE.Game(new THREE.Scene()); g.init({ fresh: true, seed: 5, setup: { opponents: [{ level: 'hard' }], start: 0 } }); g.canContinue = true;
        for (let i = 0; i < 1200; i++) g.tick();
        g.hurtBuilding(g.hq, 1e6, 1); const frozen = g.isFallen(), t = g.tickN; g.tick(); const still = g.tickN === t;
        g.issue({ type: 'continueGame' });
        for (let i = 0; i < 1200; i++) g.tick();
        const snap = JSON.stringify(g.snapshot()), h = VE.Snapshot.hash(snap); g.dispose(); return { h, frozen, still, seed: g.seed };
      };
      return [play(), play()];
    });
    console.log('determinisme', JSON.stringify(r));
    expect(r[0].frozen && r[0].still).toBe(true);
    if (r[0].seed === r[1].seed) expect(r[0].h).toBe(r[1].h);
    expect(r[0].seed).toBe(r[1].seed);
    expect(errors).toEqual([]);
  });
});
