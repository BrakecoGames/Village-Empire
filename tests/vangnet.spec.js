// Vangnet voor planken, prioriteit voor bouwplaatsen en de standaardinstellingen van het menu.
const { test, expect } = require('@playwright/test');
const { openGame, startNewVillage, trackErrors } = require('./helpers');

/* hulpjes in de pagina: plek zoeken, bouwen met een commando, de simulatie laten lopen */
async function helpers(page) {
  await page.evaluate(() => {
    const VE = window.VE;
    window.H = {
      spot(g, type, skip) {
        const h = g.hq;
        for (let r = 3; r < 30; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
          if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
          const i = h.i + di, j = h.j + dj;
          if (skip && skip.some(s => Math.abs(s[0] - i) < 3 && Math.abs(s[1] - j) < 3)) continue;
          if (g.canPlace(type, i, j).ok) return [i, j];
        }
        return null;
      },
      build(g, type, built, skip) {
        const p = this.spot(g, type, skip); if (!p) throw new Error('geen plek voor ' + type);
        if (built) { const b = g.placeBuilding(type, p[0], p[1], true); g.complete(b, true); return b; }
        const r = VE.applyCommand(g, { type: 'build', playerId: g.cur, buildingType: type, i: p[0], j: p[1] });
        if (!r.ok) throw new Error(r.why);
        return g.bmap[r.buildingId];
      },
      run(g, sec) { for (let t = 0; t < sec; t += VE.TICK) g.tick(); }
    };
  });
}

test.describe('Vangnet, prioriteit en menu', () => {
  test('menu: standaard 1 tegenstander, Easy en Random; aanpasbaar', async ({ page }) => {
    const errors = trackErrors(page);
    await openGame(page);
    await page.locator('#btnNew').click();
    const on = set => page.locator('[data-set="' + set + '"] button.on').getAttribute('data-v');
    expect(await on('opp')).toBe('1');
    expect(await on('lv1')).toBe('easy');
    expect(await on('lv2')).toBe('easy');
    expect(await on('start')).toBe('-1');
    await expect(page.locator('[data-set="start"] button.on')).toHaveText('Random');
    // aanpassen blijft gewoon werken
    await page.locator('[data-set="opp"] button[data-v="2"]').click();
    await page.locator('[data-set="lv1"] button[data-v="hard"]').click();
    expect(await on('opp')).toBe('2');
    expect(await on('lv1')).toBe('hard');
    expect(errors).toEqual([]);
  });

  test('vangnet: 6 planken zonder Woodcutter en Sawmill, 3 met een Woodcutter, niets met een Sawmill', async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    await openGame(page); await startNewVillage(page); await helpers(page);
    const r = await page.evaluate(() => {
      const VE = window.VE, g = VE.game, H = window.H, out = {};
      for (const b of g.buildings) if (b.alive && (b.type === 'sawmill' || b.type === 'woodcutter')) g.demolish(b, true);
      out.consts = [VE.PLANK_MIN, VE.PLANK_MIN_NO_WOOD];
      // bouwen tot de planken op zijn: na elke dispatchronde nooit minder dan 6
      g.stock.plank = 9; g.stock.stone = 60; g.maxPop = 200;
      let low = 1e9; const disp = g.dispatch.bind(g); g.dispatch = function () { disp(); low = Math.min(low, g.as(g.me, () => g.stock.plank)); };
      const houses = []; for (let k = 0; k < 5; k++) houses.push(H.build(g, 'house', false));
      H.run(g, 90);
      out.lowNoWood = low;
      out.housesFed = houses.filter(b => !b.alive || b.built || (b.delivered.plank || 0) + (b.incoming.plank || 0) >= 4).length;
      g.stock.plank = 0; low = 1e9; H.run(g, 0.5); out.noWood = low;
      // Woodcutter in aanbouw telt niet mee
      const wcSite = H.build(g, 'woodcutter', false);
      g.stock.plank = 0; low = 1e9; H.run(g, 0.5); out.wcSite = low;
      // voltooide Woodcutter: minimum 3
      g.demolish(wcSite, true);
      H.build(g, 'woodcutter', true);
      g.stock.plank = 0; low = 1e9; H.run(g, 0.5); out.wood = low;
      // Sawmill in aanbouw telt niet mee
      g.stock.plank = 10; const sawSite = H.build(g, 'sawmill', false);
      g.stock.plank = 0; low = 1e9; H.run(g, 0.5); out.sawSite = low;          // direct na elke dispatchronde (daarna kan een drager er al een oppakken)
      // voltooide Sawmill: geen vangnet meer
      g.demolish(sawSite, true); g.dispatch = disp;
      const saw = H.build(g, 'sawmill', true);
      H.run(g, 5);                                                           // dragers die nog planken van de afgebroken bouwplaats droegen
      out.sawMin = g.plankMin();
      g.stock.log = 0; g.stock.plank = 0;                                     // geen stammen: de Sawmill maakt zelf geen planken
      H.run(g, 1); out.saw = g.stock.plank;
      return out;
    });
    console.log(JSON.stringify(r));
    expect(r.consts).toEqual([3, 6]);
    expect(r.lowNoWood).toBeGreaterThanOrEqual(6);
    expect(r.housesFed).toBeGreaterThanOrEqual(3);          // het vangnet levert planken voor de bouw
    expect(r.noWood).toBe(6);
    expect(r.wcSite).toBe(6);
    expect(r.wood).toBe(3);
    expect(r.sawSite).toBe(3);
    expect(r.sawMin).toBe(0);
    expect(r.saw).toBe(0);
    expect(errors).toEqual([]);
  });

  test('vangnet geldt ook voor de AI, en de AI geeft zijn eerste Sawmill prioriteit', async ({ page }) => {
    test.setTimeout(300_000);
    const errors = trackErrors(page);
    await openGame(page);
    await page.locator('#btnNew').click();
    await page.locator('#spStart').click();                        // standaard: 1 tegenstander, Easy
    await page.waitForFunction(() => window.VE.playing === true);
    await helpers(page);
    const r = await page.evaluate(() => {
      const VE = window.VE, g = VE.game, H = window.H;
      const ai = g.players.find(p => p.kind === 'ai').id, out = { level: g.players[ai].ai.level };
      const has = t => g.buildings.some(b => b.alive && b.built && b.owner === ai && b.type === t);
      out.start = { saw: has('sawmill'), wood: has('woodcutter') };
      g.as(ai, () => { g.stock.plank = 0; }); H.run(g, 0.5);
      out.after = g.as(ai, () => g.stock.plank);
      out.want = has('sawmill') ? 0 : has('woodcutter') ? 3 : 6;
      // AI laten spelen tot de eerste Sawmill-bouwplaats er is
      let site = null;
      for (let t = 0; t < 900 && !site; t += 2) { H.run(g, 2); site = g.buildings.find(b => b.alive && b.owner === ai && b.type === 'sawmill' && !b.built); if (has('sawmill')) break; }
      for (let t = 0; site && t < 40 && !site.prio && !site.built; t++) H.run(g, 1);   // de AI denkt eens in de zoveel tijd
      out.site = !!site; out.sitePrio = site ? (site.built ? 'built' : site.prio) : null;
      out.mark = site ? !!site.prioMesh : null;                    // geen markering boven een vijandelijke bouwplaats
      return out;
    });
    console.log(JSON.stringify(r));
    expect(r.level).toBe('easy');
    expect(r.after).toBe(r.want);
    expect(r.want).toBeGreaterThan(0);
    expect(r.site).toBe(true);
    expect(r.sitePrio === 'built' || r.sitePrio > 0).toBe(true);
    expect(r.mark).toBe(false);
    expect(errors).toEqual([]);
  });

  test('prioriteit: knop, markering, materialen eerst naar die bouwplaats, verdwijnt als het klaar is', async ({ page }, info) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    await openGame(page); await startNewVillage(page); await helpers(page);
    // twee bouwplaatsen; er zijn maar planken voor één. A is eerst geplaatst, B krijgt prioriteit.
    const ids = await page.evaluate(() => {
      const g = window.VE.game, H = window.H;
      H.build(g, 'sawmill', true);                                 // geen vangnet: precies 4 planken
      g.stock.log = 0; g.stock.plank = 4; g.stock.stone = 40; g.speed = 0;
      const A = H.build(g, 'house', false), B = H.build(g, 'house', false, [[A.i, A.j]]);
      window.VE.ui.select(B);
      return { A: A.id, B: B.id };
    });
    const btn = page.locator('#infoPanel [data-act="prio"]');
    await expect(btn).toHaveText('Off');
    if (info.project.name === 'mobile') await btn.tap(); else await btn.click();
    await page.evaluate(() => { const g = window.VE.game; g.speed = 1; });
    await expect(btn).toHaveText('◆ On');
    await expect(btn).toHaveClass(/on/);
    await expect(page.locator('#infoPanel .ip-status')).toHaveText('Under construction · priority');
    const r = await page.evaluate(ids => {
      const g = window.VE.game, H = window.H, A = g.bmap[ids.A], B = g.bmap[ids.B];
      const out = { prio: B.prio, aPrio: A.prio, mark: !!(B.prioMesh && B.prioMesh.parent), aMark: !!A.prioMesh };
      const pl = b => (b.delivered.plank || 0) + (b.incoming.plank || 0);
      H.run(g, 3);
      out.early = { A: pl(A), B: pl(B) };
      // opslaan en laden houdt de prioriteit vast
      const sv = g.serialize ? g.serialize() : null;
      out.saved = sv ? (sv.buildings.find(e => e.id === B.id) || {}).pr : 'n/a';
      let t = 0; while (!B.built && t < 240) { H.run(g, 1); t++; }
      out.bBuilt = B.built; out.aPlanks = pl(A);
      out.after = { prio: B.prio, mark: !!B.prioMesh };
      return out;
    }, ids);
    console.log(JSON.stringify(r));
    expect(r.prio).toBeGreaterThan(0);
    expect(r.aPrio || 0).toBe(0);
    expect(r.mark).toBe(true);
    expect(r.aMark).toBe(false);
    expect(r.early.B).toBe(4);                                     // alle planken naar B
    expect(r.early.A).toBe(0);
    if (r.saved !== 'n/a') expect(r.saved).toBe(r.prio);
    expect(r.bBuilt).toBe(true);
    expect(r.aPlanks).toBe(0);
    expect(r.after).toEqual({ prio: 0, mark: false });
    await page.waitForTimeout(400);
    await expect(btn).toHaveCount(0);                              // klaar: geen knop meer
    expect(errors).toEqual([]);
  });

  test('prioriteit: meerdere bouwplaatsen in volgorde van aanzetten', async ({ page }) => {
    const errors = trackErrors(page);
    await openGame(page); await startNewVillage(page); await helpers(page);
    const r = await page.evaluate(() => {
      const VE = window.VE, g = VE.game, H = window.H;
      H.build(g, 'sawmill', true); g.stock.plank = 4; g.stock.stone = 40; g.speed = 0;
      const A = H.build(g, 'house', false), B = H.build(g, 'house', false, [[A.i, A.j]]), C = H.build(g, 'house', false, [[A.i, A.j], [B.i, B.j]]);
      VE.applyCommand(g, { type: 'setPriority', playerId: g.me, buildingId: C.id, on: true });
      VE.applyCommand(g, { type: 'setPriority', playerId: g.me, buildingId: B.id, on: true });
      const no = VE.applyCommand(g, { type: 'setPriority', playerId: g.me, buildingId: g.hq.id, on: true });
      const pl = b => (b.delivered.plank || 0) + (b.incoming.plank || 0);
      H.run(g, 3);
      const first = { A: pl(A), B: pl(B), C: pl(C) };
      VE.applyCommand(g, { type: 'setPriority', playerId: g.me, buildingId: C.id, on: false });
      return { first, order: [B.prio, C.prio], no: no.ok };
    });
    console.log(JSON.stringify(r));
    expect(r.first).toEqual({ A: 0, B: 0, C: 4 });                 // C is als eerste aangezet
    expect(r.order).toEqual([2, 0]);
    expect(r.no).toBe(false);                                      // een voltooid gebouw kan geen prioriteit krijgen
    expect(errors).toEqual([]);
  });
});
