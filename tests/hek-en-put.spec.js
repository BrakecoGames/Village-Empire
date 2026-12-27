// © 2026 Brakeco Games
// Waterput (updateWell in js/sim.js) en palissade met poort (js/fence.js):
// - de bakker heeft meel én water nodig; de put levert emmers, stopt als er zes staan en gaat daarna weer verder;
// - een save van voor de waterput: de bakker krijgt eenmalig water, zodat het brood niet meteen stilvalt;
// - eigen dorpelingen lopen door de poort (ook als dat om is), en klimmen alleen over een hek zonder poort;
// - vijanden komen niet door een dicht hek of een poort: ze hakken eerst een stuk kapot;
// - hek plaatsen met de muis en met touch (één vinger slepen blijft de kaart verschuiven), poort op een bestaand stuk;
// - opslaan, laden en snapshot bewaren het hek; weinig draw calls; geen consolefouten.
const { test, expect } = require('@playwright/test');
const { trackErrors, checkErrors, openGame, startNewVillage, shot, clickUntil } = require('./helpers');

async function setup(page) {
  await openGame(page);
  await startNewVillage(page);
  await page.evaluate(() => VE.glbAllReady);
  await page.evaluate(() => {
    const g = VE.game, N = VE.N, w = g.world; w.owned.fill(1); g.rank = 1; VE.ui.renderBuildBar();
    window.__run = sec => { const n = Math.round(sec / VE.TICK); for (let i = 0; i < n; i++) g.tick(); };
    window.__spot = (type, near, min) => {
      let best = null, bd = 1e9;
      for (let j = 1; j < N - 2; j++) for (let i = 1; i < N - 2; i++) {
        const d = Math.hypot(i + 0.5 - near.cx, j + 0.5 - near.cz);
        if (d < (min || 2.6) || d >= bd || w.type[j * N + i] !== 0) continue;
        if (g.buildings.some(b => b.alive && Math.hypot(b.cx - i - 0.5, b.cz - j - 0.5) < 2)) continue;
        if (g.canPlace(type, i, j, true).ok && g.routeToStore((j + 1) * N + i)) { best = [i, j]; bd = d; }
      }
      return best && g.placeBuilding(type, best[0], best[1], true);
    };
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

test.describe('Waterput', () => {
  test('meel en water worden brood; zonder water wacht de bakker; de put stopt als hij vol is', async ({ page }, info) => {
    test.setTimeout(300_000);
    const errors = trackErrors(page);
    await setup(page);
    const r = await page.evaluate(() => {
      const g = VE.game, out = {};
      const wh = window.__spot('warehouse', g.hq); for (const k of VE.RES_ORDER) wh.accept[k] = k === 'bread';
      const bk = window.__spot('bakery', g.hq); out.need = VE.DEFS.bakery.inp;
      const food = () => { g.hq.store.bread = 40; g.hq.store.flour = 20; g.sd = true; };
      for (let t = 0; t < 90; t += 10) { food(); window.__run(10); }
      out.dry = { status: bk.status, made: g.stats.produced.bread || 0, flour: bk.input.flour, tip: VE.ui.villageTip() && VE.ui.villageTip().arg };
      const we = window.__spot('well', bk, 2); window.__we = we;
      const seen = new Set(); let t = 0, vis = 0, busy = 0;
      for (; t < 600 && (g.stats.produced.bread || 0) < 12; t += 1) { food(); window.__run(1); seen.add(we.status); if (we.working) { busy++; const s = we.worker; if (s && !s.hidden && s.act === 'draw' && Math.hypot(s.x - we.cx, s.z - we.cz) < 0.8) vis++; } }
      out.wet = { bread: g.stats.produced.bread || 0, water: g.stats.produced.water || 0, seen: [...seen], busy, vis, t, tip: VE.ui.villageTip() };
      // geen meel meer: de bakker neemt geen water meer af, de put loopt vol en stopt
      delete g.hq.store.flour; for (const b of g.buildings) for (const o of [b.input, b.store]) if (o) delete o.flour;
      for (t = 0; t < 200; t += 10) { g.hq.store.bread = 40; window.__run(10); }
      out.full = { n: we.output.water, status: we.status, working: we.working, act: we.worker && we.worker.act };
      VE.view.cam.focus(we.cx, we.cz); VE.view.cam.zoom(0.35);
      return out;
    });
    console.log(JSON.stringify(r));
    expect(r.need).toEqual({ flour: 1, water: 1 });
    expect(r.dry.made).toBe(0); expect(r.dry.status).toBe('Waiting for water'); expect(r.dry.tip).toBe('well');
    expect(r.wet.bread).toBeGreaterThanOrEqual(12);
    expect(r.wet.water).toBeGreaterThanOrEqual(r.wet.bread / 2);
    expect(r.wet.seen).toContain('Drawing water');
    expect(r.wet.vis).toBe(r.wet.busy);
    expect(r.wet.tip).toBeNull();
    expect(r.full).toMatchObject({ n: 6, working: false, act: null });
    await page.waitForTimeout(900);
    await shot(page, info.project.name, 'put-vol');
    await page.evaluate(() => { const g = VE.game, we = window.__we; we.output.water = 1; g.sd = true; window.__run(2.2); });
    expect(await page.evaluate(() => window.__we.working)).toBe(true);
    await page.waitForTimeout(500);
    await shot(page, info.project.name, 'put-werkt');
    expect(checkErrors(errors, info)).toEqual([]);
  });

  test('save van voor de waterput: de bakker heeft nog water, een nieuwe save niet', async ({ page }) => {
    await setup(page);
    const r = await page.evaluate(() => {
      const g = VE.game; const bk = window.__spot('bakery', g.hq); const sv = JSON.parse(JSON.stringify(g.serialize()));
      const back = s => { const q = new VE.Game(VE.view.scene); q.init(s); const b = q.buildings.find(x => x.type === 'bakery'), v = b && b.input.water; q.dispose(); return v || 0; };
      const now = back(sv); const old = JSON.parse(JSON.stringify(sv)); delete old.wt;
      return { now, old: back(old), wt: sv.wt, cap: g.cap(bk) };
    });
    expect(r).toEqual({ now: 0, old: r.cap, wt: 1, cap: r.cap });
  });
});

test.describe('Palissade en poort', () => {
  test('bouwers zetten het hek; dorpelingen gaan door de poort, en klimmen alleen als er geen is', async ({ page }, info) => {
    test.setTimeout(300_000);
    const errors = trackErrors(page);
    await setup(page);
    const r = await page.evaluate(() => {
      const g = VE.game, w = g.world, N = VE.N, out = {};
      const R = window.__ring(g.hq.cx, g.hq.cz, 5); out.ring = !!R; if (!R) return out;
      g.hq.store.plank = 200; g.hq.store.bread = 60; g.sd = true;
      let ids = []; for (let n = 0; n < R.T.length; n += 50) g.issue({ type: 'buildFence', tiles: R.T.slice(n, n + 50).map(t => t[1] * N + t[0]) }, x => { ids = ids.concat(x.buildingIds || []); });
      window.__run(0.2);
      const F = () => g.buildings.filter(b => b.alive && b.def.fence); out.n = R.T.length; out.sites = F().length;
      let t = 0; for (; t < 1500 && F().some(b => !b.built); t += 5) { g.hq.store.bread = 60; window.__run(5); }
      out.time = t; out.left = F().filter(b => !b.built).length;
      const inside = Math.floor(g.hq.dz) * N + Math.floor(g.hq.dx);
      // buiten: vlak achter de rand, het verst van het dorpshuis
      let outK = -1; for (const e of R.T) for (const d of [[0, 2], [2, 0], [0, -2], [-2, 0]]) { const i = e[0] + d[0], j = e[1] + d[1]; if ((i < R.i0 || i > R.i1 || j < R.j0 || j > R.j1) && w.walkable(j * N + i)) { outK = j * N + i; break; } }
      const cross = p => p && p.filter(k => w.fmap[k] >= 32).map(k => (w.fmap[k] & 16 ? 'gate' : 'fence'));
      out.closed = cross(g.pf.find(inside, outK, g.me));
      // poort aan de overkant van de uitgang: een omweg, maar hij gaat er wel door
      let far = null, fd = -1; for (const b of F()) { const d = Math.hypot(b.i - outK % N, b.j - ((outK / N) | 0)); const corner = (b.i === R.i0 || b.i === R.i1) && (b.j === R.j0 || b.j === R.j1); const di = b.i === R.i0 ? -1 : b.i === R.i1 ? 1 : 0, dj = b.j === R.j0 ? -1 : b.j === R.j1 ? 1 : 0; if (!corner && d > fd && d < 9 && w.walkable((b.j + dj) * N + b.i + di) && w.walkable((b.j - dj) * N + b.i - di)) { fd = d; far = b; } }
      const gi = far.i, gj = far.j; g.issue({ type: 'build', buildingType: 'gate', i: gi, j: gj }); window.__run(0.1);
      for (t = 0; t < 300 && F().some(b => !b.built); t += 5) window.__run(5);
      const gate = g.bmap[w.bld[gj * N + gi]]; out.gate = gate && gate.type; out.gateBuilt = gate && gate.built;
      out.open = cross(g.pf.find(inside, outK, g.me)); out.cost = g.pf.g[outK];
      // de weg door de poort, als het hek zelf dicht zou zijn: is die omweg duurder dan klimmen (25), dan mag hij klimmen
      const P = g.pf, over = P.over; P.over = function (k, who) { return (w.fmap[k] & 48) === 32 ? -1 : over.call(this, k, who); };
      const viaGate = P.find(inside, outK, g.me); out.via = viaGate ? P.g[outK] : null; delete P.over;
      // snapshot en save bewaren het hek
      const sum = a => a.reduce((x, y) => x + y, 0), f0 = sum(w.fmap), q = new VE.Game(VE.view.scene); q.init(JSON.parse(JSON.stringify(g.serialize()))); out.save = [f0, sum(q.world.fmap), q.buildings.filter(b => b.def.fence).length]; q.dispose();
      const q2 = new VE.Game(VE.view.scene); q2.init(JSON.parse(JSON.stringify(g.snapshot()))); out.snap = [f0, sum(q2.world.fmap)]; q2.dispose();
      const im = Object.values(g._fenceV.im); out.calls = im.length; out.pieces = F().length;
      window.__gate = gate; VE.view.cam.focus(gate.cx, gate.cz); VE.view.cam.zoom(0.6);
      return out;
    });
    console.log(JSON.stringify(r));
    expect(r.ring).toBe(true); expect(r.sites).toBe(r.n); expect(r.left).toBe(0);
    expect(r.closed).toEqual(['fence']);
    expect(r.gate).toBe('gate'); expect(r.gateBuilt).toBe(true); if (r.via !== null && r.via <= r.cost + 0.01) expect(r.open).toEqual(['gate']); else { expect(r.open).toEqual(['fence']); expect(r.cost).toBeGreaterThan(25); }
    expect(r.save).toEqual([r.save[0], r.save[0], r.pieces]); expect(r.snap[1]).toBe(r.snap[0]);
    expect(r.calls).toBeLessThanOrEqual(5);
    await page.waitForTimeout(1200);
    await shot(page, info.project.name, 'hek-poort');
    await page.evaluate(() => { VE.view.cam.focus(VE.game.hq.cx, VE.game.hq.cz); VE.view.cam.zoom(2.2); });
    await page.waitForTimeout(1200);
    await shot(page, info.project.name, 'hek-rond');
    expect(checkErrors(errors, info)).toEqual([]);
  });

  // in deze twee werelden ligt een ingesloten hoekje tussen de rotsen langs de rand: de bouwer kreeg daar zijn plek en kwam er nooit
  test('hek langs een ingesloten hoekje komt ook af', async ({ page }) => {
    test.setTimeout(240_000);
    await setup(page);
    const r = await page.evaluate(() => [8, 28].map(seed => {
      const g = new VE.Game(VE.view.scene); g.init({ fresh: true, seed, setup: { start: 0, opponents: [] } });
      const N = VE.N; g.world.owned.fill(g.me + 1); g.rank = 1; g.sd = true; g.hq.store.plank = 200;
      const R = window.__ring(g.hq.cx, g.hq.cz, 5, g), F = () => g.buildings.filter(b => b.alive && b.def.fence);
      g.issue({ type: 'buildFence', tiles: R.T.map(t => t[1] * N + t[0]) });
      let t = 0; for (; t < 300 && (!t || F().some(b => !b.built)); t += 5) { g.hq.store.bread = 60; for (let n = 0; n < 5 / VE.TICK; n++) g.tick(); }
      const o = { seed, want: R.T.length, n: F().length, left: F().filter(b => !b.built).map(b => [b.i, b.j]), t }; g.dispose(); return o;
    }));
    console.log(JSON.stringify(r));
    for (const o of r) { expect(o.n).toBe(o.want); expect(o.left).toEqual([]); }
  });

  test('vijanden moeten het hek kapotmaken; vrienden en vijanden gebruiken elkaars poort niet', async ({ page }) => {
    test.setTimeout(300_000);
    await setup(page);
    const r = await page.evaluate(() => {
      const out = {}, N = VE.N;
      const g = new VE.Game(VE.view.scene); g.init({ fresh: true, seed: 777, setup: { start: 0, opponents: [{ level: 'normal' }] } });
      const ai = g.players.find(p => p.kind === 'ai').id; g.players[ai].ai.t = 1e9; g.maxPop = 2000; g.rank = 1;
      const w = g.world; w.owned.fill(g.me + 1);
      const R = window.__ring(g.hq.cx, g.hq.cz, 5, g); out.ring = !!R; if (!R) return out;
      R.T.forEach((t, n) => g.placeBuilding('fence', t[0], t[1], true));
      const mid = R.T.find(t => t[0] > R.i0 + 1 && t[0] < R.i1 - 1 && t[1] === R.j1); g.placeBuilding('gate', mid[0], mid[1], true);
      const inR = s => s.x > R.i0 && s.x < R.i1 + 1 && s.z > R.j0 && s.z < R.j1 + 1;
      const L = []; for (let n = 0; n < 4; n++) g.as(ai, () => { const s = g.spawnSettler(), sp = g.freeSpotNear(R.i1 + 4.5, R.j1 + 3.5 + n * 0.4, []); s.x = sp[0]; s.z = sp[1]; g.makeSoldier(s, 'swordsman'); s.sol.h = sp; L.push(s); });
      out.start = L.map(inR);
      for (const b of g.buildings) if (b.owner === g.me && !b.def.fence) b.hp = 1e6;
      const n0 = g.buildings.filter(b => b.alive && b.def.fence).length;
      const hq = g.hq.id; out.ord = g.as(ai, () => g.orderAttack(L, hq)).ok;
      let brokeAt = -1, inAt = -1, t = 0;
      for (; t < 240 && inAt < 0; t += 0.5) { for (let k = 0; k < 10; k++) g.tick(); if (brokeAt < 0 && g.buildings.filter(b => b.alive && b.def.fence).length < n0) brokeAt = t; if (L.some(s => s.sol && inR(s))) inAt = t; }
      out.broke = brokeAt; out.inside = inAt; out.left = L.filter(s => s.sol).length;
      const h0 = g.hq.hp === undefined ? 1e6 : g.hq.hp; for (let k = 0; k < 1200; k++) g.tick(); out.hq = h0 - g.hq.hp; out.st = L.map(s => s.sol && [s.x.toFixed(1), s.z.toFixed(1), s.sol.br]);
      g.dispose(); return out;
    });
    console.log(JSON.stringify(r));
    expect(r.ring).toBe(true); expect(r.start).toEqual([false, false, false, false]);
    expect(r.ord).toBe(true); expect(r.broke).toBeGreaterThan(0); expect(r.inside).toBeGreaterThanOrEqual(r.broke);
    expect(r.hq).toBeGreaterThan(0);
  });

  test('plaatsen: begin, eind, doorbouwen; poort op een stuk hek; slopen', async ({ page }, info) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page), touch = info.project.name === 'mobile';
    await setup(page);
    await page.evaluate(() => { VE.view.cam.focus(VE.game.hq.cx, VE.game.hq.cz); VE.view.cam.zoom(innerWidth < 500 ? 1.3 : 1); VE.ui.setTool(null); });
    await page.waitForTimeout(900);
    const line = await page.evaluate(() => {
      const g = VE.game, N = VE.N, w = g.world; g.hq.store.plank = 60; g.sd = true;
      const c = VE.view.renderer.domElement, W = innerWidth, H = innerHeight;
      const scr = (i, j) => { const v = new THREE.Vector3(i + 0.5, w.heightAt(i + 0.5, j + 0.5), j + 0.5).project(VE.view.camera); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; };
      window.__scr = scr;
      const ok = (i, j) => { const p = scr(i, j); if (!g.canPlace('fence', i, j).ok || p[0] < 30 || p[1] < 110 || p[0] > W - 30 || p[1] > H - 200 || document.elementFromPoint(p[0], p[1]) !== c) return false; const q = VE.ui.pick(p[0], p[1]); return q.i === i && q.j === j; };
      for (let j = 2; j < N - 8; j++) for (let i = 2; i < N - 8; i++) if ([0, 1, 2, 3, 4].every(n => ok(i + n, j)) && [1, 2, 3].every(n => ok(i + 4, j + n))) return { i, j };
      return null;
    });
    expect(line).not.toBeNull();
    const at = (i, j) => page.evaluate(([i, j]) => window.__scr(i, j), [i, j]);
    const hit = async (i, j) => { const p = await at(i, j); if (touch) await page.touchscreen.tap(p[0], p[1]); else { await page.mouse.move(p[0], p[1]); await page.mouse.click(p[0], p[1]); } await page.waitForTimeout(150); };
    await page.evaluate(() => { VE.ui.cat = 'basic'; VE.ui.renderBuildBar(); VE.ui.setTool('fence'); });
    await expect(page.locator('#toolHintText')).toContainText('where the palisade starts');
    const n = () => page.evaluate(() => VE.game.buildings.filter(b => b.alive && b.def.fence).length);
    await hit(line.i, line.j);
    await expect(page.locator('#toolHintText')).toContainText('where the palisade ends');
    if (touch) { await hit(line.i + 4, line.j); expect(await n()).toBe(0); await expect(page.locator('#toolHintWhy')).toHaveText('5 planks'); await shot(page, 'mobile', 'hek-lijn'); }
    else { const p = await at(line.i + 4, line.j); await page.mouse.move(p[0], p[1]); await page.waitForTimeout(150); await expect(page.locator('#toolHintWhy')).toHaveText('5 planks'); await shot(page, 'desktop', 'hek-lijn'); }
    await hit(line.i + 4, line.j);
    await expect.poll(n).toBe(5);
    // doorbouwen vanaf de hoek
    if (touch) await hit(line.i + 4, line.j + 3);
    await hit(line.i + 4, line.j + 3);
    await expect.poll(n).toBe(8);
    // slepen met één vinger of de muis verschuift de kaart en bouwt niets
    const cam0 = await page.evaluate(() => [VE.view.cam.tx, VE.view.cam.tz, JSON.stringify(VE.view.cam.target || null)].join());
    const a = await at(line.i, line.j);
    if (touch) { const cdp = await page.context().newCDPSession(page); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a[0], y: a[1], id: 1 }] }); for (let s = 1; s < 8; s++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a[0] + s * 9, y: a[1] + s * 5, id: 1 }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
    else { await page.mouse.move(a[0], a[1]); await page.mouse.down(); await page.mouse.move(a[0] + 80, a[1] + 40, { steps: 8 }); await page.mouse.up(); }
    await page.waitForTimeout(400);
    expect(await n()).toBe(8);
    expect(await page.evaluate(() => [VE.view.cam.tx, VE.view.cam.tz, JSON.stringify(VE.view.cam.target || null)].join())).not.toBe(cam0);
    await page.evaluate(() => VE.ui.setTool(null));
    // na het slepen kan het dorpshuis voor het hek staan: eerst het hek zelf in beeld, van bovenaf
    await page.evaluate(([i, j]) => { const c = VE.view.cam; c.focus(i, j); c.pitch = 1.2; }, [line.i + 2.5, line.j + 1]);
    await page.waitForTimeout(900);
    // een stuk kiezen en er een poort van maken
    await hit(line.i + 2, line.j);
    const sel = await page.evaluate(() => VE.ui.sel && VE.ui.sel.type); expect(sel).toBe('fence');
    await clickUntil(page, '#infoPanel [data-act="toGate"]', () => page.evaluate(([i, j]) => { const b = VE.game.bmap[VE.game.world.bld[j * VE.N + i]]; return b && b.type === 'gate'; }, [line.i + 2, line.j]));
    expect(await n()).toBe(8);
    await page.evaluate(() => { VE.ui.select(null); VE.ui.setTool('demolish'); });
    await hit(line.i, line.j);
    await expect.poll(n).toBe(7);
    expect(checkErrors(errors, info)).toEqual([]);
  });
});
