// Doorspelen zonder vastlopers: volle opslag, vrije dragers, uitgeputte mijnen, jachtgebied, boswachter in een druk dorp.
// Plus de bijbehorende knoppen, geluidsvolume, platformkeuze en automatische beeldkwaliteit.
const { test, expect } = require('@playwright/test');
const { trackErrors, openGame, startNewVillage, checkErrors } = require('./helpers');

async function setup(page) {
  await page.evaluate(() => {
    const VE = window.VE;
    window.T = {
      spot(t, near, minD) {
        const g = VE.game, N = VE.N; let best = null, bd = 1e9;
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
          if (!g.canPlace(t, i, j, true).ok) continue;
          const d = Math.hypot(i - near[0], j - near[1]); if (minD && d < minD) continue;
          if (d < bd) { bd = d; best = [i, j]; }
        }
        return best;
      },
      place(t, near, minD) { const s = this.spot(t, near || [VE.game.hq.cx, VE.game.hq.cz], minD); return s ? VE.game.placeBuilding(t, s[0], s[1], true) : null; },
      run(sec, each) { const g = VE.game; for (let t = 0; t < sec; t += 0.1) { g.arriveT = 1e9; for (const s of g.settlers) s.food = 1; g.update(0.1); if (each) each(t); } }
    };
  });
}

test('opslag: één overschot vult een Storehouse nooit helemaal; zeldzame goederen houden plek', async ({ page }, info) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  await openGame(page); await startNewVillage(page); await setup(page);
  const r = await page.evaluate(() => {
    const VE = window.VE, g = VE.game, b = T.place('warehouse'); g.setAccept(b, '*', true);
    const cap = g.storeCap(b), limit = cap - Math.floor(cap * VE.STORE_SPARE), out = { cap, limit };
    b.store.stone = limit; g.sd = true;
    out.stone = g.storeRoom(b, 'stone'); out.plank = g.storeRoom(b, 'plank');
    out.depStone = g.depotFor('stone', b.dx, b.dz) === b; out.depPlank = g.depotFor('plank', b.dx, b.dz) === b;
    // een Storehouse voor één of twee soorten mag wel helemaal vol
    g.setAccept(b, '*', false); g.setAccept(b, 'stone', true);
    out.only = g.storeRoom(b, 'stone');
    return out;
  });
  expect(r.stone).toBe(0); expect(r.depStone).toBe(false);
  expect(r.plank).toBeGreaterThan(0); expect(r.depPlank).toBe(true);
  expect(r.only).toBe(r.cap - r.limit);
  expect(checkErrors(errors, info)).toEqual([]);
});

test('markt verkoopt overschot als de opslag vol is; uit te zetten en bewaard in het spel', async ({ page }, info) => {
  test.setTimeout(180_000);
  const errors = trackErrors(page);
  await openGame(page); await startNewVillage(page); await setup(page);
  const r = await page.evaluate(() => {
    const VE = window.VE, g = VE.game; g.rank = 1;
    const b = T.place('warehouse'); g.setAccept(b, '*', true);
    const m = T.place('market'); for (let n = 0; n < 8; n++) g.spawnSettler();
    for (const k in m.sell) m.sell[k] = false;
    const fill = () => { b.store.stone = 45; b.store.log = 12; g.sd = true; };
    fill(); m.over = false; const g0 = g.gold; T.run(60, () => { b.store.stone = 45; g.sd = true; });
    const off = g.gold - g0;
    m.over = true; fill(); const g1 = g.gold, good = g.overflowGood(m); T.run(60);
    const on = g.gold - g1;
    m.over = false; const s = JSON.parse(JSON.stringify(g.serialize({ x: 0, z: 0, d: 10, yaw: 0 })));
    const g2 = new VE.Game(new THREE.Scene()); g2.init(s); const m2 = g2.buildings.find(x => x.type === 'market');
    const res = { off, on, good, stone: b.store.stone, keep: m.keep, saved: m2.over };
    g2.dispose(); m.over = true; VE.ui.select(m); return res;
  });
  expect(r.off, 'uit: niets verkocht').toBe(0);
  expect(r.good).toBe('stone');
  expect(r.on, 'aan: steen wordt goud').toBeGreaterThan(0);
  expect(r.stone).toBeGreaterThanOrEqual(r.keep);
  expect(r.saved, 'instelling bewaard').toBe(false);
  // knop in het paneel
  await expect(page.locator('#infoPanel [data-act="over"]')).toHaveText('On');
  await page.locator('#infoPanel [data-act="over"]').click();
  await expect(page.locator('#infoPanel [data-act="over"]')).toHaveText('Off');
  expect(checkErrors(errors, info)).toEqual([]);
});

test('er blijven altijd dragers over, en een uitgeputte mijn levert langzaam door', async ({ page }, info) => {
  test.setTimeout(180_000);
  const errors = trackErrors(page);
  await openGame(page); await startNewVillage(page); await setup(page);
  const r = await page.evaluate(() => {
    const VE = window.VE, g = VE.game, out = {};
    for (const t of ['woodcutter', 'sawmill', 'quarry', 'forester', 'woodcutter', 'forester', 'quarry', 'fisher', 'woodcutter', 'sawmill', 'forester', 'woodcutter', 'quarry', 'sawmill']) T.place(t);
    T.run(40);
    out.free = g.settlers.filter(s => !s.soldier && s.mode !== 'work' && s.mode !== 'goWork').length; out.pop = g.settlers.length;
    out.empty = g.buildings.filter(b => b.def.worker && !b.worker).length;
    for (let n = 0; n < 14; n++) g.spawnSettler();
    g.rank = 2; g.world.owned.fill(1);
    const m = T.place('coalmine');
    if (!m) return Object.assign(out, { noMine: true });
    for (const d of g.world.deposits) if (d.type === 1) { d.amount = 0; d.dead = true; }
    const c0 = g.stats.produced.coal || 0; T.run(240, () => { m.output.coal = 0; g.sd = true; });
    out.coal = (g.stats.produced.coal || 0) - c0; out.status = m.status;
    return out;
  });
  expect(r.empty, 'te weinig bewoners voor alle werkplekken').toBeGreaterThan(0);
  expect(r.free, 'minstens 2 dragers').toBeGreaterThanOrEqual(2);
  expect(r.noMine).toBeFalsy();
  expect(r.coal).toBeGreaterThan(0); expect(r.coal, 'veel trager dan een gewone mijn').toBeLessThan(20);
  expect(r.status).toMatch(/used up: scraping thin veins/);
  expect(checkErrors(errors, info)).toEqual([]);
});

test('jachtgebied raakt weer bevolkt; boswachter plant ook op een licht spoor', async ({ page }, info) => {
  test.setTimeout(240_000);
  const errors = trackErrors(page);
  await openGame(page); await startNewVillage(page); await setup(page);
  const r = await page.evaluate(() => {
    const VE = window.VE, g = VE.game, w = g.world, N = VE.N, out = {};
    g.rank = 1; const h = T.place('hunter', [g.hq.cx + 5, g.hq.cz + 5]), rad = h.def.radius;
    for (const a of g.wild.list) if (a.sp.hunt) a.dead = true;
    const near = () => g.wild.list.filter(a => !a.dead && a.sp.hunt && (a.x - h.cx) ** 2 + (a.z - h.cz) ** 2 <= rad * rad).length;
    out.before = near(); let mx = 0; T.run(300, () => { mx = Math.max(mx, near()); }); out.after = mx;
    const f = T.place('forester');
    for (const k of g.tilesInRange(f, f.def.radius + 2)) if (!w.bld[k] && !w.door[k]) w.road[k] = 1;
    const k = g.tilesInRange(f, f.def.radius).find(q => g.plantTile(q, true));
    out.strict = g.plantTile(k, false); out.loose = g.plantTile(k, true);
    w.road[k] = 2; out.path = g.plantTile(k, true);
    return out;
  });
  expect(r.before).toBe(0); expect(r.after, 'nieuw wild').toBeGreaterThan(0);
  expect(r.strict).toBe(false); expect(r.loose).toBe(true); expect(r.path, 'nooit op een echt pad').toBe(false);
  expect(checkErrors(errors, info)).toEqual([]);
});

test('geluid: volumeregelaar, stil bij verborgen tabblad en door de website; instelling bewaard', async ({ page }, info) => {
  const errors = trackErrors(page);
  await openGame(page); await startNewVillage(page);
  await page.evaluate(() => VE.ui.openMenu());
  await page.locator('#sfxVol').fill('50');
  await expect(page.locator('#sfxVolVal')).toHaveText('50%');
  const r = await page.evaluate(() => {
    const A = VE.audio, o = { v: A.sfxVol, g: A.sfx.gain.value };
    A.setHostMute(true); o.mute = A.master.gain.value; A.setHostMute(false); o.back = A.master.gain.value;
    A.setSfxVol(0); o.zero = A.sfxOn; A.setSfx(true); o.on = A.sfxVol; A.setSfxVol(0.5); VE.saveSettings(); return o;
  });
  expect(r.v).toBe(0.5); expect(r.g).toBeCloseTo(0.1375, 3);
  expect(r.mute).toBe(0); expect(r.back).toBeCloseTo(0.9, 3); expect(r.zero).toBe(false); expect(r.on).toBe(1);
  await page.evaluate(() => { VE.playing = false; }); await page.reload(); await page.locator('#menuBtns').waitFor({ state: 'visible', timeout: 30_000 });
  expect(await page.evaluate(() => VE.audio.sfxVol)).toBe(0.5);
  expect(checkErrors(errors, info)).toEqual([]);
});

test('begroeting past bij het spel: vreedzaam of met tegenstanders', async ({ page }, info) => {
  const errors = trackErrors(page);
  await openGame(page); await startNewVillage(page);
  const seen = setup => page.evaluate(async s => {
    const t = [], old = VE.ui.toast; VE.ui.toast = function (x) { t.push(x); return old.apply(this, arguments); };
    VE.newGame(s); await new Promise(r => setTimeout(r, 4500)); VE.ui.toast = old; return t.join(' | ');
  }, setup);
  await page.waitForTimeout(6500);                                 // meldingen van het eerste dorp voorbij laten gaan
  const peace = await seen(null); expect(peace).toContain('Village Charter'); expect(peace).not.toContain('rival');
  const war = await seen({ opponents: [{ level: 'easy' }], start: 0 }); expect(war).toContain('rival Village Hall');
  expect(checkErrors(errors, info)).toEqual([]);
});

test('kopen en beloningen: niets gaat verloren als de opslag vol is', async ({ page }, info) => {
  const errors = trackErrors(page);
  await openGame(page); await startNewVillage(page); await setup(page);
  const r = await page.evaluate(() => {
    const g = VE.game, hq = g.hq; VE.playing = false; g.world.owned.fill(1);
    T.place('market');
    const st = T.place('warehouse'); g.rank = 2; g.gold = 1000;
    const buy = n => g.trade && VE.applyCommand(g, { type: 'trade', playerId: g.me, res: 'stone', n: n });
    const cap = g.storeCap(st); st.store = { log: cap - 5 };
    const gold0 = g.gold, no = buy(10), gold1 = g.gold, yes = buy(5), full = g.storeTotal(st), gold2 = g.gold;
    g.give({ plank: 4 });
    return { cap, no, yes, full, same: gold1 === gold0, paid: g.gold - gold2, price: g.sellPrice('plank') };
  });
  expect(r.no.ok).toBe(false); expect(r.no.why).toContain('No room'); expect(r.same, 'geen goud kwijt').toBe(true);
  expect(r.yes.ok).toBe(true); expect(r.full, 'ook het vrijgehouden deel wordt gebruikt').toBe(r.cap);
  expect(r.paid, 'beloning in goud als er geen plek is').toBe(4 * r.price);
  expect(checkErrors(errors, info)).toEqual([]);
});

test('nieuw spel: het vorige spel blijft niet in het geheugen', async ({ page }, info) => {
  test.setTimeout(180_000);
  const errors = trackErrors(page);
  await openGame(page); await startNewVillage(page);
  const m = [];
  for (let n = 0; n < 4; n++) {
    await page.evaluate(() => VE.newGame(null)); await page.waitForTimeout(1200);
    m.push(await page.evaluate(() => ({ h: Object.values(VE.bus.h).reduce((a, l) => a + l.length, 0), g: VE.view.renderer.info.memory.geometries, t: VE.view.renderer.info.memory.textures })));
  }
  expect(m[3].h, 'geen extra luisteraars per spel').toBe(m[0].h);
  expect(m[3].t).toBe(m[0].t);
  expect(m[3].g, 'geometrie loopt niet op').toBeLessThan(m[0].g + 60);
  expect(checkErrors(errors, info)).toEqual([]);
});

test('platform: eigen site zonder SDK, Poki en CrazyGames krijgen hun eigen aanroepen', async ({ page }) => {
  const asked = [];
  await page.route(/crazygames\.com|game-cdn\.poki\.com/, route => {
    const u = route.request().url(); asked.push(u.includes('poki') ? 'poki' : 'crazygames');
    const body = u.includes('poki')
      ? 'window.__c=[];window.PokiSDK={init:()=>Promise.resolve(),gameLoadingFinished(){__c.push("loaded")},gameplayStart(){__c.push("start")},gameplayStop(){__c.push("stop")}};'
      : 'window.__c=[];window.CrazyGames={SDK:{init:()=>Promise.resolve(),environment:"local",game:{settings:{muteAudio:true},addSettingsChangeListener(f){window.__mute=f},loadingStart(){__c.push("load")},loadingStop(){__c.push("loaded")},gameplayStart(){__c.push("start")},gameplayStop(){__c.push("stop")}}}};';
    return route.fulfill({ contentType: 'text/javascript', body });
  });
  const go = async p => { asked.length = 0; await page.goto('/index.html?platform=' + p); await page.locator('#menuBtns').waitFor({ state: 'visible', timeout: 30_000 }); };
  await go('none'); expect(asked).toEqual([]);
  await go('poki'); expect(asked).toEqual(['poki']);
  await page.waitForFunction(() => window.__c && __c.includes('loaded'));
  expect(await page.evaluate(() => { VE.sdk.gameplayStart(); VE.sdk.gameplayStop(); return __c; })).toEqual(['loaded', 'start', 'stop']);
  await go('crazygames'); expect(asked).toEqual(['crazygames']);
  await page.waitForFunction(() => window.__c && __c.includes('loaded'));
  expect(await page.evaluate(() => { const a = VE.audio.hostMute; __mute({ muteAudio: false }); return [__c, a, VE.audio.hostMute]; })).toEqual([['load', 'loaded'], true, false]);
});

test('beeldkwaliteit: zakt bij lang traag beeld, herstelt later, en staat uit tijdens tests', async ({ page }, info) => {
  const errors = trackErrors(page);
  await openGame(page); await startNewVillage(page);
  const r = await page.evaluate(() => {
    const Q = VE.quality, R = VE.view.renderer, o = { auto: Q.auto, pr0: R.getPixelRatio() }; let t = 1e6;
    const feed = (ms, sec) => { for (let x = 0; x < sec * 1000; x += ms) { t += ms; Q.step(ms, t); } };
    Q.auto = true; feed(16, 10); o.fast = Q.level; feed(40, 3.5); o.slow = Q.level; o.pr1 = R.getPixelRatio(); o.sh = R.shadowMap.autoUpdate;
    feed(16, 30); o.back = Q.level; feed(40, 3.5); feed(16, 60); o.stay = Q.level; feed(300, 10); o.hang = Q.level;
    Q.auto = false; Q.ceil = 0; Q.set(0); o.end = R.getPixelRatio(); return o;
  });
  expect(r.auto).toBe(false); expect(r.fast).toBe(0); expect(r.slow).toBe(1); expect(r.pr1).toBeLessThan(r.pr0); expect(r.sh).toBe(false);
  expect(r.back).toBe(0); expect(r.stay, 'geen heen-en-weer').toBe(1); expect(r.hang).toBe(1); expect(r.end).toBe(r.pr0);
  expect(checkErrors(errors, info)).toEqual([]);
});
