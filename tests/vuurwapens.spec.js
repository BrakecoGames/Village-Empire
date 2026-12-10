// Buskruitwapens (eind 15e eeuw): Arquebusier (haakbus) en Cannon (bronzen veldkanon met kanonnier).
// - keten: pas vanaf rang Town; Weapon Smith maakt haakbus en kanon met buskruit, de Barracks traint ze;
// - balans: sterk op afstand, kwetsbaar van dichtbij; het kanon sloopt gebouwen; oudere eenheden blijven nuttig;
// - effecten: mondingsvuur, kruitdamp, kanonskogel, geluid; het veldkanon staat naast de kanonnier;
// - AI (1 × Easy): wordt Town, bouwt de kruitwerkplaats, traint vuurwapens en valt ermee aan;
// - beeld en prestaties: gevecht met vuurwapens in beeld, geen consolefouten.
const { test, expect } = require('@playwright/test');
const { trackErrors, openGame, startNewVillage, shot } = require('./helpers');

const errs = errors => errors.filter(e => !/crazygames/.test(e.text)).map(e => e.text);

/* los spel met één tegenstander (die niet meedenkt), voor duels en gebouwschade */
async function lib(page) {
  await page.evaluate(() => window.VE.glbAllReady);
  await page.evaluate(() => {
    const VE = window.VE;
    window.T = {
      make(seed, level, think) {
        const g = new VE.Game(VE.view.scene);
        g.init({ fresh: true, seed: seed, setup: { start: 0, opponents: [{ level: level || 'easy' }] } });
        if (!think) g.players.find(p => p.kind === 'ai').ai.t = 1e9;
        g.maxPop = 2000;
        return g;
      },
      mk(g, pid, t, x, z) { return g.as(pid, () => { const s = g.spawnSettler(); const sp = g.freeSpotNear(x, z, []); s.x = sp[0]; s.z = sp[1]; s.y = g.world.heightAt(sp[0], sp[1]); g.makeSoldier(s, t); s.sol.h = sp; return s; }); },
      field(g) { const ai = g.players.find(p => p.kind === 'ai').id, a = g.hqOf(ai), m = g.hqOf(g.me); return { ai, x: (a.cx + m.cx) / 2, z: (a.cz + m.cz) / 2 }; },
      // nA × A tegen nB × B op afstand d; A krijgt een aanvalsbevel (op afstand komt het gevecht anders niet op gang)
      duel(A, nA, B, nB, d) {
        const g = this.make(777), f = this.field(g), a = [], b = [];
        for (let i = 0; i < nA; i++) a.push(this.mk(g, g.me, A, f.x - d / 2, f.z + (i - (nA - 1) / 2) * 0.7));
        for (let i = 0; i < nB; i++) b.push(this.mk(g, f.ai, B, f.x + d / 2, f.z + (i - (nB - 1) / 2) * 0.7));
        if (d > 3) VE.applyCommand(g, { type: 'attack', playerId: g.me, unitIds: a.map(s => s.id), targetId: b[0].id });
        let t = 0; while (t < 4000 && g.soldiers(undefined, g.me).length && g.soldiers(undefined, f.ai).length) { g.tick(); t++; }
        const win = g.soldiers(undefined, g.me).length ? A : g.soldiers(undefined, f.ai).length ? B : '-';
        g.dispose(); return win;
      },
      // schade aan het vijandelijke dorpshuis in 60 s door één (onkwetsbare) eenheid
      siege(t) {
        const g = this.make(777), f = this.field(g), h = g.hqOf(f.ai), s = this.mk(g, g.me, t, h.cx + 6, h.cz); s.sol.hp = 1e6;
        VE.applyCommand(g, { type: 'attack', playerId: g.me, unitIds: [s.id], targetId: h.id });
        const hp0 = g.hpOf(h); for (let i = 0; i < 60 / VE.TICK; i++) g.tick();
        const dmg = Math.round(hp0 - (h.alive ? g.hpOf(h) : 0)); g.dispose(); return dmg;
      }
    };
  });
}

test.describe('Buskruitwapens', () => {
  test('keten: pas vanaf Town; smid maakt haakbus en kanon met buskruit, kazerne traint arquebusier en kanon', async ({ page }) => {
    test.setTimeout(300_000);
    const errors = trackErrors(page);
    await openGame(page); await startNewVillage(page);
    await page.evaluate(() => Promise.all([window.VE.glbAllReady, window.VE.cannonReady]));
    const r = await page.evaluate(() => {
      const VE = window.VE, g = VE.game, N = VE.N, hq = g.hq;
      g.world.owned.fill(1); g.world.explored.fill(1); g.world.fogDirty = true; g.world.recolor();
      for (let n = 0; n < 16; n++) g.spawnSettler();
      const place = (t, near, minD) => {
        const sz = VE.DEFS[t].size || 1; let best = null, bd = 1e9;
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
          if (!g.canPlace(t, i, j, true).ok) continue;
          const d = Math.hypot(i - near[0], j - near[1]); if ((minD && d < minD) || d >= bd) continue;
          if (!g.pf.find(hq.doorK, (j + sz) * N + i + (sz > 1 ? 1 : 0))) continue;
          bd = d; best = [i, j];
        }
        return g.placeBuilding(t, best[0], best[1], true);
      };
      const out = {};
      out.goods = ['arquebus', 'cannon'].every(k => VE.RES[k] && VE.RES[k].rank === 3 && VE.WEAPONS.includes(k) && VE.icon(k, 16).indexOf('<path') >= 0);
      out.units = ['arquebusier', 'cannon'].every(t => VE.SOLDIER_ORDER.includes(t) && VE.COMBAT_STYLE[t].gun);
      out.powder = ['arquebus', 'cannon'].every(k => VE.WEAPON_RECIPES[k].inp.gunpowder > 0 && VE.WEAPON_RECIPES[k].rank === 3);
      out.models = { cannon: VE.cannonSource, item: !!VE.itemGeo('arquebus') && !!VE.itemGeo('cannon') };
      const ws = place('weaponsmith', [hq.cx - 4, hq.cz + 4], 3), bar = place('barracks', [hq.cx + 5, hq.cz + 3], 4);
      place('warehouse', [hq.cx + 2, hq.cz + 6], 3);
      // rang Market Town: nog niet te maken
      g.rank = 2;
      out.locked = VE.applyCommand(g, { type: 'setRecipe', playerId: g.me, buildingId: ws.id, recipe: 'arquebus' }).why;
      g.rank = 3;
      out.open = VE.applyCommand(g, { type: 'setRecipe', playerId: g.me, buildingId: ws.id, recipe: 'arquebus' }).ok;
      g.addGoods('ironbar', 12); g.addGoods('copperbar', 8); g.addGoods('plank', 30); g.addGoods('gunpowder', 12); g.gold = 2000;
      g.queueTraining(bar, 'arquebusier', 1);
      const run = s => { for (let t = 0; t < s; t += 0.1) { g.arriveT = 1e9; g.update(0.1); } };
      run(150);
      g.setRecipe(ws, 'cannon'); g.queueTraining(bar, 'cannon', 1);
      run(260);
      const sol = g.soldiers();
      out.types = sol.map(s => s.sol.t).sort();
      out.produced = { arquebus: g.stats.produced.arquebus || 0, cannon: g.stats.produced.cannon || 0 };
      out.needs = [g.trainNeeds('arquebusier'), g.trainNeeds('cannon')];
      g.cannonR.render(g.settlers);
      out.fieldGuns = g.cannonR.count();
      return out;
    });
    console.log('keten', JSON.stringify(r));
    expect(r.goods && r.units && r.powder).toBe(true);
    expect(r.models).toEqual({ cannon: 'glb', item: true });
    expect(r.locked).toBe('Not unlocked yet');
    expect(r.open).toBe(true);
    expect(r.produced.arquebus).toBeGreaterThanOrEqual(1);
    expect(r.produced.cannon).toBeGreaterThanOrEqual(1);
    expect(r.types).toEqual(['arquebusier', 'cannon']);
    expect(r.needs).toEqual([{ arquebus: 1 }, { cannon: 1 }]);
    expect(r.fieldGuns, 'veldkanon naast de kanonnier').toBe(1);
    expect(errs(errors)).toEqual([]);
  });

  test('balans en effecten: sterk op afstand, zwak van dichtbij, kanon sloopt gebouwen; flits, rook, kogel en geluid', async ({ page }) => {
    test.setTimeout(400_000);
    const errors = trackErrors(page);
    await openGame(page); await startNewVillage(page); await lib(page);
    const r = await page.evaluate(() => {
      const VE = window.VE, T = window.T, out = {};
      const cost = t => { const S = VE.SOLDIERS[t], R = VE.WEAPON_RECIPES[S.weapon]; let c = S.gold; for (const k in R.inp) c += R.inp[k] * VE.RES[k].price; return c; };
      out.cost = Object.fromEntries(VE.SOLDIER_ORDER.map(t => [t, cost(t)]));
      out.reload = Object.fromEntries(VE.SOLDIER_ORDER.map(t => [t, VE.SOLDIERS[t].rate]));
      // effecten en geluid tellen tijdens de duels
      const ev = { muzzle: 0, big: 0, ball: 0, gun: 0, cannon: 0 };
      const emit0 = VE.bus.emit;
      VE.bus.emit = function (e, a) { if (e === 'muzzle') { ev.muzzle++; if (a.big) ev.big++; } if (e === 'ball') ev.ball++; if (e === 'sfx' && (a.n === 'gun' || a.n === 'cannon')) ev[a.n]++; return emit0.call(this, e, a); };
      try {
        out.d = {
          arqFar: T.duel('arquebusier', 1, 'swordsman', 1, 6),
          arqNear: T.duel('arquebusier', 1, 'swordsman', 1, 1.2),
          arqXb: T.duel('arquebusier', 1, 'crossbowman', 1, 6),
          canFar: T.duel('cannon', 1, 'swordsman', 1, 7),
          canNear: T.duel('cannon', 1, 'swordsman', 1, 1.2),
          canSpear: T.duel('cannon', 1, 'spearman', 1, 1.2),
          canAxes: T.duel('cannon', 1, 'axeman', 2, 6),
          xbows: T.duel('crossbowman', 8, 'arquebusier', 3, 6)       // ongeveer dezelfde prijs (8 × 34 tegen 3 × 97)
        };
      } finally { VE.bus.emit = emit0; }
      out.ev = ev;
      out.siege = Object.fromEntries(['swordsman', 'crossbowman', 'arquebusier', 'cannon'].map(t => [t, T.siege(t)]));
      out.range = { cannon: VE.SOLDIERS.cannon.range, towerOutranged: VE.SOLDIERS.cannon.range > 6.5 };
      return out;
    });
    console.log('balans', JSON.stringify(r));
    // duur en traag herladen
    expect(r.cost.arquebusier).toBeGreaterThan(r.cost.swordsman);
    expect(r.cost.cannon).toBeGreaterThan(r.cost.arquebusier);
    expect(r.reload.arquebusier).toBeLessThan(r.reload.crossbowman);
    expect(r.reload.cannon).toBeLessThan(r.reload.arquebusier);
    // sterk op afstand, kwetsbaar van dichtbij
    expect(r.d.arqFar).toBe('arquebusier');
    expect(r.d.arqXb).toBe('arquebusier');
    expect(r.d.arqNear).toBe('swordsman');
    expect(r.d.canFar).toBe('cannon');
    expect(r.d.canNear).toBe('swordsman');
    expect(r.d.canSpear).toBe('spearman');
    // oudere eenheden niet overbodig: twee bijlvechters nemen een kanon, acht kruisboogschutters drie haakbussen (zelfde prijs)
    expect(r.d.canAxes).toBe('axeman');
    expect(r.d.xbows).toBe('crossbowman');
    // kanon tegen gebouwen: veel sterker dan wie dan ook, en buiten het bereik van een toren
    expect(r.siege.cannon).toBeGreaterThan(r.siege.swordsman * 1.15);
    expect(r.siege.cannon).toBeGreaterThan(r.siege.crossbowman * 3);
    expect(r.range.towerOutranged).toBe(true);
    // effecten en geluid bij elk schot
    expect(r.ev.muzzle).toBeGreaterThan(5);
    expect(r.ev.big).toBeGreaterThan(0);
    expect(r.ev.ball).toBe(r.ev.big);
    expect(r.ev.gun + r.ev.cannon).toBe(r.ev.muzzle);
    expect(errs(errors)).toEqual([]);
  });

  test('AI (1 × Easy): wordt Town, bouwt de kruitwerkplaats, traint vuurwapens en valt ermee aan', async ({ page }) => {
    test.setTimeout(900_000);
    const errors = trackErrors(page);
    await openGame(page); await startNewVillage(page); await lib(page);
    const r = await page.evaluate(() => {
      const VE = window.VE, P = VE.Game.prototype, g = window.T.make(4321, 'easy', true), ai = g.players.find(p => p.kind === 'ai').id;
      // de speler doet niets; zijn dorpshuis houdt stand zodat het potje doorloopt tot de vuurwapens er zijn
      const myHq = g.hqOf(g.me), hurt0 = P.hurtBuilding;
      let gunHits = 0;
      P.hurtBuilding = function (b, dmg, by) { if (b === myHq) { return; } return hurt0.apply(this, arguments); };
      const ownerOf = new Map(), seen = {}, shots = { mine: 0 };
      const onMuzzle = e => { const s = g.settlers.find(x => x.id === e.id); if (s && s.owner === ai) shots.mine++; };
      VE.bus.on('muzzle', onMuzzle);
      const t0 = performance.now(); let rankAt = null;
      try {
        for (let m = 1; m <= 60; m++) {
          for (let i = 0; i < 60 / VE.TICK; i++) g.tick();
          if (rankAt === null && g.players[ai].rank >= 3) rankAt = m;
          // verliezen nabootsen: de speler verdedigt niet, dus sneuvelen er zwaardvechters (anders blijft de AI op zijn maximum)
          const sw = g.soldiers(undefined, ai).filter(s => s.sol.t === 'swordsman');
          for (let k = 8; k < sw.length; k++) g.killSoldier(sw[k]);
          for (const s of g.soldiers(undefined, ai)) { seen[s.sol.t] = 1; if (s.sol.t === 'arquebusier' || s.sol.t === 'cannon') { if (s.sol.ord === 'attack') gunHits++; } }
        }
      } finally { P.hurtBuilding = hurt0; const l = VE.bus.h.muzzle; l.splice(l.indexOf(onMuzzle), 1); }
      const has = t => g.buildings.some(b => b.alive && b.built && b.owner === ai && b.type === t);
      const res = { rankAt, rank: g.players[ai].rank, powdermill: has('powdermill'), seen: Object.keys(seen).sort(), attackOrders: gunHits, shots: shots.mine,
        attacks: g.players[ai].ai.attacks || 0, msPerTick: (performance.now() - t0) / g.tickN, defeated: !!g.players[ai].defeated };
      g.dispose();
      return res;
    });
    console.log('AI vuurwapens', JSON.stringify(r));
    expect(r.rank).toBe(3);
    expect(r.rankAt, 'Town pas later in het spel (Easy: na 40 min)').toBeGreaterThanOrEqual(40);
    expect(r.powdermill).toBe(true);
    expect(r.seen).toEqual(expect.arrayContaining(['arquebusier', 'cannon']));
    expect(r.attackOrders, 'vuurwapens gaan mee in een aanval').toBeGreaterThan(0);
    expect(r.shots, 'en schieten').toBeGreaterThan(0);
    expect(r.msPerTick, 'snel genoeg voor de browser').toBeLessThan(6);
    expect(errs(errors)).toEqual([]);
  });

  test('beeld: gevecht met haakbussen en kanonnen in beeld, rekentijd per beeld en geen consolefouten', async ({ page }, info) => {
    test.setTimeout(300_000);
    const errors = trackErrors(page);
    await openGame(page);
    await page.locator('#btnNew').click();
    await page.locator('[data-set="opp"] button[data-v="1"]').click();
    await page.locator('#spStart').click();
    await page.waitForFunction(() => window.VE.playing === true);
    await page.evaluate(() => Promise.all([window.VE.glbAllReady, window.VE.cannonReady]));
    await lib(page);
    await page.evaluate(() => {
      const VE = window.VE, g = VE.game, T = window.T, f = T.field(g);
      g.players[f.ai].ai.t = 1e9;
      for (let i = -3; i <= 3; i += 2) g.world.reveal(f.x + i, f.z, 8);
      const mine = [], theirs = [];
      for (let i = 0; i < 6; i++) mine.push(T.mk(g, g.me, i < 4 ? 'arquebusier' : 'cannon', f.x - 3, f.z + (i - 2.5) * 0.7));
      for (let i = 0; i < 8; i++) theirs.push(T.mk(g, f.ai, i % 2 ? 'swordsman' : 'spearman', f.x + 3, f.z + (i - 3.5) * 0.6));
      VE.applyCommand(g, { type: 'attack', playerId: g.me, unitIds: mine.map(s => s.id), targetId: theirs[0].id });
      const c = VE.view.cam; c.tx = f.x; c.tz = f.z; c.ty = g.world.heightAt(f.x, f.z); c.tdist = c.dist = 8; c.pitch = 0.85;
      window.__muzzles = 0; VE.bus.on('muzzle', () => { window.__muzzles++; });
    });
    // CPU-tijd per beeld (simulatie, personages, effecten, veldkanonnen); de grafische kaart van de testbrowser telt niet mee
    const perf = await page.evaluate(() => new Promise(res => {
      const g = window.VE.game, P = window.VE.Game.prototype, m = { tick: 0, sr: 0, fx: 0, can: 0 }, n = { tick: 0, frame: 0 };
      const wrap = (o, k, key, cnt) => { const f0 = o[k]; o[k] = function () { const t = performance.now(); const r = f0.apply(this, arguments); m[key] += performance.now() - t; if (cnt) n[cnt]++; return r; }; return () => { o[k] = f0; }; };
      const un = [wrap(g, 'tick', 'tick', 'tick'), wrap(g.sr, 'render', 'sr', 'frame'), wrap(g.fx, 'update', 'fx'), wrap(g.cannonR, 'render', 'can')];
      setTimeout(() => { un.forEach(u => u()); const F = Math.max(1, n.frame); res({ frames: n.frame, tickMs: +(m.tick / Math.max(1, n.tick)).toFixed(2), perFrame: { sr: +(m.sr / F).toFixed(2), fx: +(m.fx / F).toFixed(2), can: +(m.can / F).toFixed(3) } }); }, 5000);
    }));
    await expect.poll(() => page.evaluate(() => window.__muzzles), { timeout: 30_000 }).toBeGreaterThan(0);   // traag toestel: het eerste schot kan even duren
    await shot(page, info.project.name, 'vuurwapens-gevecht');
    const r = await page.evaluate(() => ({ muzzles: window.__muzzles, guns: window.VE.game.cannonR.count(), smoke: window.VE.game.fx.gunsmoke.list.length }));
    console.log('beeld', JSON.stringify({ perf, r }));
    expect(r.muzzles).toBeGreaterThan(0);
    expect(r.guns).toBe(2);
    expect(perf.tickMs + perf.perFrame.sr + perf.perFrame.fx + perf.perFrame.can, 'past ruim in een beeld van 60 fps').toBeLessThan(16);
    expect(perf.perFrame.fx + perf.perFrame.can, 'effecten en kanonnen zijn goedkoop').toBeLessThan(3);
    expect(errs(errors)).toEqual([]);
  });
});
