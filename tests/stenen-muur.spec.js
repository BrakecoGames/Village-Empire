// © 2026 Brakeco Games
// Palissade ombouwen naar een stenen muur (commando upgradeFence, js/fence.js):
// - het hele aaneengesloten stuk (hoeken en poort inbegrepen) in één keer, 2 steen per stuk; dragers en bouwers doen het werk;
// - tussen hout en steen staat een stenen zuil; een poort op een stenen stuk wordt een stenen poort;
// - steen houdt minstens twee keer zo lang stand als hout tegen dezelfde aanvallers;
// - opslaan, laden en snapshot, ook halverwege; oude saves; zelfde uitkomst bij dezelfde commando's;
// - bedienen met de muis en met touch.
const { test, expect } = require('@playwright/test');
const { trackErrors, checkErrors, openGame, startNewVillage, shot } = require('./helpers');

async function setup(page) {
  await openGame(page);
  await startNewVillage(page);
  await page.evaluate(() => VE.glbAllReady);
  await page.evaluate(() => {
    const g = VE.game, N = VE.N; g.world.owned.fill(1); g.rank = 1; VE.ui.renderBuildBar();
    window.__run = (sec, G) => { G = G || g; for (let i = 0, n = Math.round(sec / VE.TICK); i < n; i++) G.tick(); };
    window.__F = G => (G || g).buildings.filter(b => b.alive && b.def.fence);
    // rechthoek met op de rand alleen vrije tegels, of rots en water waar toch niemand langs kan; T = de vrije tegels
    window.__ring = (cx, cz, min, G) => {
      G = G || g;
      for (let r = min; r < min + 8; r++) for (let oi = -2; oi <= 2; oi++) for (let oj = -2; oj <= 2; oj++) {
        const i0 = Math.floor(cx) + oi - r, j0 = Math.floor(cz) + oj - r, i1 = i0 + 2 * r, j1 = j0 + 2 * r, T = [];
        for (let i = i0; i <= i1; i++) T.push([i, j0], [i, j1]); for (let j = j0 + 1; j < j1; j++) T.push([i0, j], [i1, j]);
        if (T.every(t => t[0] > 1 && t[1] > 1 && t[0] < N - 2 && t[1] < N - 2 && (G.canPlace('fence', t[0], t[1], true).ok || !G.world.walkable(t[1] * N + t[0])))) return { i0, j0, i1, j1, T: T.filter(t => G.canPlace('fence', t[0], t[1], true).ok) };
      }
      return null;
    };
  });
}

test.describe('Stenen muur', () => {
  test('het hele stuk in één keer naar steen, met poort, hoeken en overgang; opslaan en laden', async ({ page }, info) => {
    test.setTimeout(300_000);
    const errors = trackErrors(page);
    await setup(page);
    const r = await page.evaluate(() => {
      const g = VE.game, w = g.world, N = VE.N, out = {}, F = () => window.__F();
      const R = window.__ring(g.hq.cx, g.hq.cz, 4);
      for (const t of R.T) g.placeBuilding('fence', t[0], t[1], true);
      const mid = R.T.find(t => t[0] > R.i0 + 1 && t[0] < R.i1 - 1 && t[1] === R.j1); g.placeBuilding('gate', mid[0], mid[1], true);
      // het grootste aaneengesloten stuk (rots of water kan de ring onderbreken)
      const a = F().map(b => VE.fenceGroup(g, b)).sort((p, q) => q.length - p.length)[0], b0 = a[0]; out.group = a.length;
      const cmd = (c, G) => { let res; (G || g).issue(c, x => { res = x; }); return res; };
      const up0 = g.stats.upgrades;
      // rang te laag, daarna één stuk
      g.rank = 0; out.low = cmd({ type: 'upgradeFence', buildingId: b0.id }).ok; g.rank = 1;
      // zonder steen mag het ook (net als het hek zelf); stoppen geeft alles terug
      g.hq.store.stone = 0; g.sd = true;
      out.all = cmd({ type: 'upgradeFence', buildingId: b0.id, all: true }); out.again = cmd({ type: 'upgradeFence', buildingId: b0.id, all: true }).ok;
      out.cancel = cmd({ type: 'cancelUpgrade', buildingId: b0.id, all: true }).ok; out.busy = F().filter(b => b.up).length;
      // één stuk van steen midden in een rechte lijn: aan beide kanten een zuil op de overgang
      const lone = a.find(b => !b.def.gate && ['0,2', '1,3'].includes(VE.fenceLinks(w, b.i, b.j, 1).join())); g.hq.store.stone = 200; g.hq.store.bread = 80; g.sd = true;
      cmd({ type: 'upgradeFence', buildingId: lone.id }); let t = 0; for (; t < 300 && lone.level < 2; t += 2) window.__run(2);
      out.one = [lone.level, F().filter(b => b.level > 1).length, w.fmap[lone.j * N + lone.i]];
      g._fenceV.update(0.1); out.mix = Object.assign({}, g._fenceV.stats);
      window.__lone = lone; VE.view.cam.focus(lone.cx, lone.cz); VE.view.cam.zoom(0.45);
      // de rest; halverwege opslaan
      const count = G => G.settlers.filter(s => s.carry === 'stone').length + G.buildings.filter(b => b.alive).reduce((n, b) => n + ((b.store && b.store.stone) || 0) + (b.output.stone || 0), 0);
      const sites = () => F().reduce((n, b) => n + (b.up ? b.up.delivered.stone || 0 : 0), 0);
      window.__next = () => {
        const o = {}, s0 = count(g); o.res = cmd({ type: 'upgradeFence', buildingId: b0.id, all: true });
        for (t = 0; t < 400 && F().filter(b => b.level > 1).length < 6; t += 1) { g.hq.store.bread = 80; window.__run(1); }
        o.half = [F().filter(b => b.level > 1).length, F().filter(b => b.up).length];
        const see = G => window.__F(G).map(b => [b.i, b.j, b.type, b.level, b.up ? (b.up.delivered.stone || 0) + '/' + b.up.used : '', G.world.fmap[b.j * N + b.i]].join()).sort().join(' ');
        const q = new VE.Game(VE.view.scene); q.init(JSON.parse(JSON.stringify(g.serialize()))); o.save = see(q) === see(g);
        for (let n = 0; n < 900 && window.__F(q).some(b => b.up); n += 5) { q.hq.store.bread = 80; q.hq.store.stone = Math.max(q.hq.store.stone || 0, 20); window.__run(5, q); } o.saveDone = window.__F(q).filter(b => b.up).length; q.dispose();
        const q2 = new VE.Game(VE.view.scene); q2.init(JSON.parse(JSON.stringify(g.snapshot(true)))); o.snap = see(q2) === see(g); q2.world.owned.set(w.owned); /* de test gaf zichzelf al het land */ o.hash = q2.stateHash() === g.stateHash();
        window.__run(20, q2); window.__run(20); o.hash2 = q2.stateHash() === g.stateHash(); q2.dispose();
        return o;
      };
      window.__rest = () => {
        const o = {}; for (t = 0; t < 1500 && F().some(b => b.up); t += 5) { g.hq.store.bread = 80; window.__run(5); }
        o.time = t; o.wood = VE.fenceGroup(g, b0).filter(b => b.level < 2).length; o.stats = g.stats.upgrades - up0;
        g._fenceV.update(0.1); o.parts = g._fenceV.stats; o.calls = g._fenceV.meshes.length;
        const gate = F().find(b => b.def.gate); o.gate = [gate.level, VE.buildingHP(gate), gate.hp === undefined || gate.hp];
        const q = new VE.Game(VE.view.scene); q.init(JSON.parse(JSON.stringify(g.serialize()))); o.saved = window.__F(q).filter(b => b.level > 1).length === F().filter(b => b.level > 1).length; q.dispose();
        // poort op een stenen stuk: blijft steen, ook na opslaan tijdens het bouwen
        const p = VE.fenceGroup(g, b0).find(b => !b.def.gate && ['1,3', '0,2'].includes(VE.fenceLinks(w, b.i, b.j, 1).join())); g.hq.store.plank = 20; g.sd = true;
        const res = cmd({ type: 'build', buildingType: 'gate', i: p.i, j: p.j }), gb = g.bmap[res.buildingId]; const q3 = new VE.Game(VE.view.scene); q3.init(JSON.parse(JSON.stringify(g.serialize())));
        const g3 = window.__F(q3).find(b => b.i === p.i && b.j === p.j); o.newGate = [gb.level, gb.built, g3.level, g3.type]; q3.dispose();
        for (t = 0; t < 200 && !gb.built; t += 5) window.__run(5); o.newGateDone = [gb.built, w.fmap[gb.j * N + gb.i]];
        // slopen geeft de helft van de steen terug
        const d = F().find(b => b.level > 1 && !b.def.gate && b !== p), s0 = count(g); g.demolish(d); o.back = count(g) - s0;
        VE.view.cam.focus(gate.cx, gate.cz); VE.view.cam.zoom(0.55); return o;
      };
      return out;
    });
    console.log(JSON.stringify(r));
    expect(r.low).toBe(false); expect(r.all).toEqual({ ok: true, pieces: r.group }); expect(r.again).toBe(false); expect(r.cancel).toBe(true); expect(r.busy).toBe(0);
    expect(r.one).toEqual([2, 1, 1 + 32 + 64]);
    expect(r.mix).toMatchObject({ sarm: 2, spost: 2, sgate: 0 });
    await page.waitForTimeout(700); await shot(page, info.project.name, 'muur-overgang');
    const h = await page.evaluate(() => window.__next());
    console.log(JSON.stringify(h));
    expect(h.res.pieces).toBe(r.group - 1); expect(h.half[0]).toBeGreaterThanOrEqual(6); expect(h.half[1]).toBeGreaterThan(0);
    expect(h).toMatchObject({ save: true, saveDone: 0, snap: true, hash: true, hash2: true });
    await page.waitForTimeout(700); await shot(page, info.project.name, 'muur-verbouwing');
    const e = await page.evaluate(() => window.__rest());
    console.log(JSON.stringify(e));
    expect(e.wood).toBe(0); expect(e.stats).toBe(0); expect(e.saved).toBe(true); expect(e.gate).toEqual([2, 840, true]);
    expect(e.parts.sgate).toBe(1); expect(e.calls).toBeLessThanOrEqual(10);
    expect(e.newGate).toEqual([2, false, 2, 'gate']); expect(e.newGateDone).toEqual([true, 1 + 16 + 32 + 64]); expect(e.back).toBe(1);
    await page.waitForTimeout(1200); await shot(page, info.project.name, 'muur-poort');
    await page.evaluate(() => { VE.view.cam.focus(VE.game.hq.cx, VE.game.hq.cz); VE.view.cam.zoom(2); });
    await page.waitForTimeout(1200); await shot(page, info.project.name, 'muur-rond');
    expect(checkErrors(errors, info)).toEqual([]);
  });

  test('steen houdt langer stand dan hout; vijanden kiezen het houten stuk; zelfde uitkomst bij een herhaling', async ({ page }) => {
    test.setTimeout(300_000);
    await setup(page);
    const r = await page.evaluate(() => {
      const fight = (stone, gap) => {
        const g = new VE.Game(VE.view.scene); g.init({ fresh: true, seed: 777, setup: { start: 0, opponents: [{ level: 'normal' }] } });
        const N = VE.N, ai = g.players.find(p => p.kind === 'ai').id; g.players[ai].ai.t = 1e9; g.maxPop = 2000; g.rank = 1; g.world.owned.fill(g.me + 1);
        const R = window.__ring(g.hq.cx, g.hq.cz, 5, g); for (const t of R.T) g.placeBuilding('fence', t[0], t[1], true);
        const F = () => window.__F(g), weak = gap && F().find(b => b.j === R.j1 && b.i === R.i1 - 3);
        if (stone) { g.hq.store.stone = 400; g.sd = true; for (const b of F()) if (b !== weak) { g.issue({ type: 'upgradeFence', buildingId: b.id }); b.up.delivered.stone = 2; g.finishUpgrade(b, true); } }
        for (const b of g.buildings) if (b.owner === g.me && !b.def.fence) b.hp = 1e6;
        const L = []; for (let n = 0; n < 4; n++) g.as(ai, () => { const s = g.spawnSettler(), sp = g.freeSpotNear(R.i1 + 4.5, R.j1 + 3.5 + n * 0.4, []); s.x = sp[0]; s.z = sp[1]; g.makeSoldier(s, 'swordsman'); s.sol.h = sp; L.push(s); });
        const n0 = F().length, hq = g.hq.id, ord = g.as(ai, () => g.orderAttack(L, hq)).ok;
        let first = -1, t = 0; const all = F();
        for (; t < 300 && F().length === n0; t += 0.1) { window.__run(0.1, g); if (first < 0 && all.some(b => b.hp !== undefined && b.hp < VE.buildingHP(b))) first = t; }
        const o = { ord, broke: F().length < n0, hold: +(t - first).toFixed(1), weak: !!weak && !weak.alive, hash: g.stateHash() }; g.dispose(); return o;
      };
      return { wood: fight(false), stone: fight(true), again: fight(true), gap: fight(true, true) };
    });
    console.log(JSON.stringify(r));
    expect(r.wood.ord).toBe(true); expect(r.wood.broke).toBe(true); expect(r.stone.broke).toBe(true);
    expect(r.stone.hold).toBeGreaterThan(r.wood.hold * 2);
    expect(r.again).toEqual(r.stone);
    expect(r.gap.weak).toBe(true);
  });

  test('bedienen: stuk kiezen, hele muur naar steen, stoppen, alleen dit stuk', async ({ page }, info) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page), touch = info.project.name === 'mobile';
    await setup(page);
    await page.evaluate(() => { const c = VE.view.cam; c.focus(VE.game.hq.cx, VE.game.hq.cz); c.zoom(innerWidth < 500 ? 1.3 : 1); c.pitch = 1.2; VE.ui.setTool(null); });
    await page.waitForTimeout(900);
    const p = await page.evaluate(() => {
      const g = VE.game, N = VE.N, w = g.world, el = VE.view.renderer.domElement;
      const scr = (i, j) => { const v = new THREE.Vector3(i + 0.5, w.heightAt(i + 0.5, j + 0.5) + 0.15, j + 0.5).project(VE.view.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; };
      const vis = (i, j) => { const q = scr(i, j); return q[0] > 40 && q[1] > 130 && q[0] < innerWidth - 40 && q[1] < innerHeight - 330 && document.elementFromPoint(q[0], q[1]) === el; };
      for (let j = 2; j < N - 3; j++) for (let i = 2; i < N - 8; i++) if ([0, 1, 2, 3, 4].every(n => g.canPlace('fence', i + n, j).ok && vis(i + n, j))) {
        for (let n = 0; n < 5; n++) g.placeBuilding('fence', i + n, j, true);
        g.hq.store.stone = 6; for (const b of g.buildings) if (b !== g.hq && b.store) b.store.stone = 0; g.sd = true; return scr(i + 2, j);
      }
      return null;
    });
    expect(p).not.toBeNull();
    if (touch) await page.touchscreen.tap(p[0], p[1]); else await page.mouse.click(p[0], p[1]);
    await expect(page.locator('#infoPanel .ip-title')).toHaveText('Palisade');
    await expect(page.locator('#infoPanel')).toContainText('Strength 220 / 220');
    const all = '#infoPanel [data-act="toStone"][data-arg="all"]', one = '#infoPanel [data-act="toStone"][data-arg="one"]';
    await expect(page.locator(all)).toHaveText(/Whole wall to stone\s*10/); await expect(page.locator(one)).toHaveText(/This piece to stone\s*2/);
    await expect(page.locator('#infoPanel')).toContainText('You have 6 stone');
    await page.waitForTimeout(500);
    for (const s of [all, one]) { const b = await page.locator(s).boundingBox(), v = page.viewportSize(); expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(v.width); expect(b.y + b.height).toBeLessThanOrEqual(v.height); expect(b.height).toBeGreaterThanOrEqual(touch ? 36 : 28); }
    await shot(page, info.project.name, 'muur-knoppen');
    // na de klik is de knop zelf weg; onder belasting kan de klik aankomen en toch een time-out geven: dan niet nog eens klikken
    const up = () => page.evaluate(() => window.__F().filter(b => b.up).length);
    const press = (sel, n) => expect(async () => {
      if ((await up()) !== n) await page.locator(sel).click({ timeout: 2000 }).catch(() => {});
      await expect.poll(up, { timeout: 2000 }).toBe(n);
    }).toPass({ timeout: 20_000 });
    await press(all, 5);
    await expect(page.locator('#infoPanel')).toContainText('Rebuilding in stone');
    await press('#infoPanel [data-act="cancelStone"]', 0);
    await press(one, 1);
    await page.evaluate(() => { for (let t = 0; t < 200 && VE.ui.sel.level < 2; t++) window.__run(1); VE.ui.renderInfo(true); });
    await expect(page.locator('#infoPanel .ip-title')).toHaveText('Stone Wall');
    await expect(page.locator('#infoPanel')).toContainText('Strength 660 / 660');
    await expect(page.locator(all)).toHaveText(/Whole wall to stone\s*8/);
    expect(checkErrors(errors, info)).toEqual([]);
  });
});
