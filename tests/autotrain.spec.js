// Auto-train in de kazerne: genoeg wapens, tekort en hervatten, geen dubbel toegewezen wapens,
// capaciteit, vrije dorpelingen, types aan/uit, handmatig trainen ernaast, opslaan/laden, oude saves en de knop.
const { test, expect } = require('@playwright/test');
const { trackErrors, openGame, startNewVillage, shot } = require('./helpers');

const errs = errors => errors.filter(e => !/crazygames/.test(e.text)).map(e => e.text);

async function setup(page) {
  await page.evaluate(() => window.VE.glbAllReady);
  await page.evaluate(() => {
    const VE = window.VE, g = VE.game, N = VE.N;
    g.rank = 3; g.world.owned.fill(1); g.world.explored.fill(1); g.world.fogDirty = true; g.world.recolor();
    for (let n = 0; n < 14; n++) g.spawnSettler();
    window.T = {
      place(t, near, minD) {
        const hq = g.hq, sz = VE.DEFS[t].size || 1; let best = null, bd = 1e9;
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
          if (!g.canPlace(t, i, j, true).ok) continue;
          const d = Math.hypot(i - near[0], j - near[1]);
          if ((minD && d < minD) || d >= bd) continue;
          if (!g.pf.find(hq.doorK, (j + sz) * N + i + (sz > 1 ? 1 : 0))) continue;
          bd = d; best = [i, j];
        }
        return g.placeBuilding(t, best[0], best[1], true);
      },
      run(sec, each) { for (let t = 0; t < sec; t += 0.1) { window.VE.game.arriveT = 1e9; window.VE.game.update(0.1); if (each) each(t); } },
      issue(c) { let out = null; window.VE.game.issue(c, r => { out = r; }); return out; },
      look(b, dist, pitch, yaw) {
        const c = VE.view.cam; c.tx = b.cx; c.tz = b.cz; c.ty = Math.max(0.3, g.world.heightAt(c.tx, c.tz)); c.tdist = c.dist = dist; c.pitch = pitch; c.tyaw = c.yaw = yaw || 0;
        if (VE.natureForceSync) VE.natureForceSync();
      }
    };
    VE.ui.qOpen = false; VE.ui.renderQuests(true);
    document.querySelectorAll('.toast').forEach(t => t.remove());
  });
}

test.describe('Auto-train', () => {
  test('genoeg wapens: traint zelf, respecteert capaciteit, nooit een wapen dubbel', async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    await openGame(page);
    await startNewVillage(page);
    await setup(page);
    const r = await page.evaluate(() => {
      const VE = window.VE, g = VE.game, T = window.T, hq = g.hq;
      const bar = T.place('barracks', [hq.cx + 5, hq.cz + 3], 4);
      T.place('warehouse', [hq.cx + 2, hq.cz + 6], 3);
      g.addGoods('sword', 3); g.addGoods('bow', 2); g.addGoods('spear', 1); g.gold = 2000;
      const spots = g.drillSpots(bar).length;
      const res = T.issue({ type: 'setAutoTrain', buildingId: bar.id, on: true });
      let maxQ = 0, overAssigned = 0, maxTrain = 0;
      const total = w => { let n = g.avail(w); for (const b of g.buildings) if (b.alive && b.def.barracks) n += (b.input[w] || 0) + (b.incoming[w] || 0); return n; };
      T.run(200, () => {
        maxQ = Math.max(maxQ, bar.queue.length);
        maxTrain = Math.max(maxTrain, bar.queue.filter(e => e.st === 'train').length);
        // elke wachtende plek heeft zijn eigen wapen: per soort nooit meer wachtenden dan wapens
        for (const w of VE.WEAPONS) {
          let need = 0; for (const e of bar.queue) if (e.st !== 'train' && VE.SOLDIERS[e.t].weapon === w) need++;
          if (need > total(w)) overAssigned++;
        }
      });
      const cnt = g.soldierCount();
      return { ok: res && res.ok, spots, maxQ, maxTrain, overAssigned, cnt, q: bar.queue.length, why: bar.autoWhy, status: bar.status,
        left: VE.WEAPONS.reduce((a, w) => a + total(w), 0), gold: g.gold };
    });
    console.log(JSON.stringify(r));
    expect(r.ok).toBe(true);
    expect(r.overAssigned).toBe(0);
    expect(r.maxQ).toBeLessThanOrEqual(r.spots);
    expect(r.cnt.total).toBe(6);                       // alle zes wapens gebruikt
    expect(r.cnt.swordsman).toBe(3); expect(r.cnt.archer).toBe(2); expect(r.cnt.spearman).toBe(1);
    expect(r.left).toBe(0);
    expect(r.q).toBe(0);
    expect(r.why).toBe('Waiting for weapons');
    expect(r.status).toBe('Auto-train: waiting for weapons');
    expect(errs(errors)).toEqual([]);
  });

  test('tekort, hervatten, types uit, goud, rekruten en handmatig ernaast', async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    await openGame(page);
    await startNewVillage(page);
    await setup(page);
    const r = await page.evaluate(() => {
      const VE = window.VE, g = VE.game, T = window.T, hq = g.hq;
      const bar = T.place('barracks', [hq.cx + 5, hq.cz + 3], 4);
      T.place('warehouse', [hq.cx + 2, hq.cz + 6], 3);
      g.gold = 2000;
      const o = {};
      T.issue({ type: 'setAutoTrain', buildingId: bar.id, on: true });
      T.run(5);
      o.noWeapons = { why: bar.autoWhy, q: bar.queue.length, gold: g.gold };
      // wapens komen binnen: hij gaat vanzelf verder
      g.addGoods('spear', 2);
      T.run(90);
      o.resumed = { spear: g.soldierCount().spearman || 0, why: bar.autoWhy };
      // types uit: alleen boogschutters, zwaarden blijven liggen
      for (const t of VE.SOLDIER_ORDER) if (t !== 'archer') T.issue({ type: 'setAutoTrain', buildingId: bar.id, unitType: t, enabled: false });
      g.addGoods('sword', 2); g.addGoods('bow', 1);
      T.run(90);
      o.typesOff = { archer: g.soldierCount().archer || 0, sword: g.soldierCount().swordsman || 0, swordsLeft: g.avail('sword') + (bar.input.sword || 0) + (bar.incoming.sword || 0), why: bar.autoWhy };
      // geen goud: wacht met reden, niets in de wachtrij
      T.issue({ type: 'setAutoTrain', buildingId: bar.id, unitType: 'swordsman', enabled: true });
      const gold = g.gold; g.gold = 5;
      T.run(3);
      o.noGold = { why: bar.autoWhy, q: bar.queue.length };
      g.gold = gold;
      // geen vrije dorpelingen: alleen KEEP_FREE vrij
      const parked = g.settlers.filter(s => s.mode === 'idle' || s.mode === 'wander').slice(3);
      for (const s of parked) s.mode = 'parked';
      g.autoTrain(bar);
      o.noRecruits = { why: bar.autoWhy, q: bar.queue.length };
      for (const s of parked) s.mode = 'idle';
      // weer aan het werk; daarna uitzetten midden in de training: de lopende training gaat door, niets nieuws
      T.run(4);
      o.queuedAgain = bar.queue.length;
      T.issue({ type: 'setAutoTrain', buildingId: bar.id, on: false });
      const swordsNow = g.soldierCount().swordsman || 0;
      T.run(80);
      o.off = { why: bar.autoWhy, q: bar.queue.length, sword: (g.soldierCount().swordsman || 0) - swordsNow, status: bar.status };
      // handmatig trainen werkt met auto-train aan, en auto-train pakt het wapen van de handmatige plek niet
      T.issue({ type: 'setAutoTrain', buildingId: bar.id, on: true });
      g.addGoods('dagger', 1);
      T.issue({ type: 'trainUnit', buildingId: bar.id, unitType: 'dagger', count: 1 });
      T.run(2);
      o.manual = { q: bar.queue.map(e => e.t + (e.auto ? '*' : '')), daggerFree: g.freeWeapons().dagger };
      T.run(60);
      o.manualDone = g.soldierCount().dagger || 0;
      return o;
    });
    console.log(JSON.stringify(r));
    expect(r.noWeapons).toEqual({ why: 'Waiting for weapons', q: 0, gold: 2000 });
    expect(r.resumed.spear).toBe(2);
    expect(r.typesOff.archer).toBe(1);
    expect(r.typesOff.sword).toBe(0);
    expect(r.typesOff.swordsLeft).toBe(2);
    expect(r.noGold).toEqual({ why: 'Not enough gold', q: 0 });
    expect(r.noRecruits).toEqual({ why: 'Waiting for available recruits', q: 0 });
    expect(r.queuedAgain).toBeGreaterThanOrEqual(1);
    expect(r.off.why).toBe(null);
    expect(r.off.sword).toBeLessThanOrEqual(r.queuedAgain);   // alleen wat al in de wachtrij stond
    expect(r.manual.q).toContain('dagger');
    expect(r.manual.daggerFree).toBe(0);
    expect(r.manualDone).toBe(1);
    expect(errs(errors)).toEqual([]);
  });

  test('instellingen blijven bewaard na opslaan en laden; oude save zonder auto-train', async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    await openGame(page);
    await startNewVillage(page);
    await setup(page);
    const r = await page.evaluate(() => {
      const VE = window.VE, g0 = VE.game, T = window.T, hq = g0.hq;
      const bar = T.place('barracks', [hq.cx + 5, hq.cz + 3], 4);
      const bar2 = T.place('barracks', [hq.cx - 6, hq.cz - 3], 4);
      T.issue({ type: 'setAutoTrain', buildingId: bar.id, on: true });
      T.issue({ type: 'setAutoTrain', buildingId: bar.id, unitType: 'archer', enabled: false });
      T.issue({ type: 'setAutoTrain', buildingId: bar.id, unitType: 'axeman', enabled: false });
      const save = JSON.parse(JSON.stringify(g0.serialize()));
      const e1 = save.buildings.find(e => e.id === bar.id), e2 = save.buildings.find(e => e.id === bar2.id);
      const reload = sv => {
        VE.game.dispose();
        const g = new VE.Game(VE.view.scene); VE.game = g; g.init(sv);
        g.sr = VE.makeSettlerRender(g.root); g.fx = new VE.FX(g.root, g); g.piles = new VE.StockpileRender(g.root); g.started = true;
        return g;
      };
      let g = reload(save);
      const b1 = g.buildings.find(b => b.id === bar.id) || g.buildings.filter(b => b.type === 'barracks')[0];
      const loaded = JSON.parse(JSON.stringify(g.buildings.filter(b => b.type === 'barracks').map(b => b.auto || null)));
      // daarna werkt het gewoon: bijlen-wapen blijft liggen, zwaard wordt gebruikt
      g.addGoods('battleaxe', 1); g.addGoods('sword', 1); g.gold = 1000;
      for (let t = 0; t < 70; t += 0.1) { g.arriveT = 1e9; g.update(0.1); }
      const after = g.soldierCount();
      // oude save: zonder 'at'
      const old = JSON.parse(JSON.stringify(save)); for (const e of old.buildings) delete e.at;
      g = reload(old);
      const oldAuto = g.buildings.filter(b => b.type === 'barracks').map(b => !!(b.auto && b.auto.on));
      for (let t = 0; t < 5; t += 0.1) { g.arriveT = 1e9; g.update(0.1); }
      return { at1: e1.at, at2: e2.at || null, loaded, after, oldAuto, oldQ: g.buildings.filter(b => b.type === 'barracks').map(b => b.queue.length) };
    });
    console.log(JSON.stringify(r));
    expect(r.at1).toEqual({ on: 1, off: ['archer', 'axeman'] });
    expect(r.at2).toBe(null);
    expect(r.loaded.filter(Boolean)).toEqual([{ on: true, off: { archer: true, axeman: true } }]);
    expect(r.after.swordsman).toBe(1);
    expect(r.after.axeman || 0).toBe(0);
    expect(r.oldAuto).toEqual([false, false]);
    expect(r.oldQ).toEqual([0, 0]);
    expect(errs(errors)).toEqual([]);
  });

  test('knop en type-chips in het kazernepaneel (muis en touch)', async ({ page }, info) => {
    test.setTimeout(120_000);
    const errors = trackErrors(page);
    await openGame(page);
    await startNewVillage(page);
    await setup(page);
    await page.evaluate(() => {
      const VE = window.VE, g = VE.game, T = window.T, hq = g.hq;
      window._bar = T.place('barracks', [hq.cx + 5, hq.cz + 3], 4);
      T.place('warehouse', [hq.cx + 2, hq.cz + 6], 3);
      g.gold = 500;
      T.look(window._bar, 9, 0.9, 0.3);
      VE.ui.select(window._bar);
    });
    const panel = page.locator('#infoPanel');
    const sw = panel.locator('input[data-act="autoTrain"]');
    await expect(sw).toHaveCount(1);
    await expect(sw).not.toBeChecked();
    await expect(panel).toContainText('Auto-train available soldiers');
    if (info.project.name === 'mobile') await panel.locator('.at-sw').tap(); else await panel.locator('.at-sw').click();
    await expect(panel.locator('input[data-act="autoTrain"]')).toBeChecked();
    await expect.poll(() => page.evaluate(() => !!(window._bar.auto && window._bar.auto.on))).toBe(true);
    await page.evaluate(() => { for (let t = 0; t < 2; t += 0.1) { window.VE.game.update(0.1); } window.VE.ui.renderInfo(true); });
    await expect(panel.locator('.at-why')).toHaveText('Waiting for weapons');
    await expect(panel.locator('.at-types .chip.on')).toHaveCount(6);
    // boogschutters uit en weer aan
    const chip = panel.locator('.at-types [data-arg="archer"]');
    await chip.click();
    await expect(panel.locator('.at-types .chip.on')).toHaveCount(5);
    await expect.poll(() => page.evaluate(() => !!window._bar.auto.off.archer)).toBe(true);
    await shot(page, info.project.name, 'autotrain-paneel');
    await panel.locator('.at-types [data-arg="archer"]').click();
    await expect(panel.locator('.at-types .chip.on')).toHaveCount(6);
    // wapen erbij: de reden verdwijnt en er komt een plek in de wachtrij
    await page.evaluate(() => { const g = window.VE.game; g.addGoods('bow', 1); for (let t = 0; t < 2; t += 0.1) { g.arriveT = 1e9; g.update(0.1); } window.VE.ui.renderInfo(true); });
    await expect(panel).toContainText('Training queue (1)');
    // uit
    await panel.locator('.at-sw').click();
    await expect(panel.locator('input[data-act="autoTrain"]')).not.toBeChecked();
    await expect(panel.locator('.at-types')).toHaveCount(0);
    expect(await page.evaluate(() => window._bar.auto.on)).toBe(false);
    expect(errs(errors)).toEqual([]);
  });
});
