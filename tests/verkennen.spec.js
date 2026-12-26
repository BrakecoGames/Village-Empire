// © 2026 Brakeco Games
// Soldaten die zelf verkennen (js/scout.js) en het aantal per gebouw op de kaarten van het bouwmenu.
const { test, expect } = require('@playwright/test');
const { trackErrors, checkErrors, openGame, startNewVillage, showCards, shot } = require('./helpers');

/* n wachtende soldaten bij het dorpshuis */
const army = (page, n) => page.evaluate(n => {
  const g = VE.game, h = g.hq; g.rank = Math.max(g.rank, 3);
  for (let i = 0; i < n; i++) { const s = g.spawnSettler(), p = g.freeSpotNear(h.cx - 0.6 + (i % 4) * 0.4, h.cz + 2.2 + Math.floor(i / 4) * 0.4, []); s.x = p[0]; s.z = p[1]; g.makeSoldier(s, i % 2 ? 'archer' : 'swordsman'); s.sol.h = p; }
  window.S = { run(sec) { for (let t = 0; t < sec; t += 0.1) { g.arriveT = 1e9; g.update(0.1); } }, seen: () => g.world.explored.reduce((a, v) => a + (v > 0.5 ? 1 : 0), 0) };
  return g.soldiers().length;
}, n);
const press = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); if (!e || e.disabled) throw new Error('knop niet te gebruiken: ' + s); e.click(); }, sel);

test('verkennen: soldaten ontdekken zelf het land, elk een eigen kant op', async ({ page }, info) => {
  test.setTimeout(150_000);
  const errors = trackErrors(page);
  await openGame(page); await startNewVillage(page);
  expect(await army(page, 3)).toBe(3);
  const r = await page.evaluate(() => {
    const g = VE.game, before = S.seen(), res = g.issue ? null : 0; let out = null;
    g.issue({ type: 'scoutUnits', count: 2 }, x => { out = x; }); S.run(0.5);
    const sc = g.scouts(), goals = sc.map(s => s.sol.sg.slice()), hold = g.soldiers().find(s => s.sol.ord === 'hold'), hx = [hold.x, hold.z];
    S.run(60); const mid = S.seen(); S.run(60);
    return { out, n: sc.length, apart: Math.hypot(goals[0][0] - goals[1][0], goals[0][1] - goals[1][1]), before, mid, after: S.seen(), still: Math.hypot(hold.x - hx[0], hold.z - hx[1]), ok: sc.every(s => g.world.walkable(g.tileOf(s.x, s.z))) };
  });
  console.log('verkennen', JSON.stringify(r));
  expect(r.out).toEqual({ ok: true, scouts: 2 }); expect(r.n).toBe(2);
  expect(r.apart, 'verschillende richtingen').toBeGreaterThan(10);
  expect(r.mid).toBeGreaterThan(r.before + 100); expect(r.after).toBeGreaterThan(r.mid + 50);
  expect(r.still, 'de derde blijft staan').toBeLessThan(0.1); expect(r.ok).toBe(true);
  expect(checkErrors(errors, info)).toEqual([]);
});

test('verkennen: alles bekend = terug naar de eigen plek; ander bevel of terugroepen stopt het', async ({ page }, info) => {
  test.setTimeout(150_000);
  const errors = trackErrors(page);
  await openGame(page); await startNewVillage(page); await army(page, 2);
  const r = await page.evaluate(() => {
    const g = VE.game, [a, b] = g.soldiers(), home = a.sol.h.slice(), D = () => Math.hypot(a.x - home[0], a.z - home[1]);
    const cmd = c => { let r = null; g.issue(c, x => { r = x; }); S.run(0.3); return r; };
    cmd({ type: 'scoutUnits', unitIds: [a.id] }); S.run(12); const far = D(); g.scoutMap(g.me).fill(1); S.run(40);
    const back = { far, d: D(), ord: a.sol.ord };
    g.scoutMap(g.me).fill(0); cmd({ type: 'scoutUnits', unitIds: [a.id, b.id] }); S.run(6); const two = g.scouts().length;
    cmd({ type: 'holdUnits', unitIds: [b.id] }); const one = g.scouts().length, bh = [b.x, b.z]; S.run(5);
    const bs = Math.hypot(b.x - bh[0], b.z - bh[1]); cmd({ type: 'moveUnits', unitIds: [a.id], targetX: g.hq.cx, targetZ: g.hq.cz + 3, mode: 'hold' }); const none = g.scouts().length;
    cmd({ type: 'scoutUnits', count: 5 }); const all = g.scouts().length; cmd({ type: 'scoutUnits', count: 0 }); const zero = g.scouts().length;
    const foreign = cmd({ type: 'scoutUnits', unitIds: [999999] });
    return { back, two, one, bs, none, all, zero, foreign: foreign.ok };
  });
  console.log('terug', JSON.stringify(r));
  expect(r.back.far).toBeGreaterThan(3); expect(r.back.d).toBeLessThan(0.8); expect(r.back.ord).toBe('hold');
  expect([r.two, r.one, r.none, r.all, r.zero]).toEqual([2, 1, 0, 2, 0]); expect(r.bs).toBeLessThan(0.1); expect(r.foreign).toBe(false);
  expect(checkErrors(errors, info)).toEqual([]);
});

test('verkennen: gaat door na opslaan en laden, en is na een momentopname bit voor bit gelijk', async ({ page }, info) => {
  test.setTimeout(150_000);
  const errors = trackErrors(page);
  await openGame(page); await startNewVillage(page); await army(page, 3);
  const r = await page.evaluate(() => {
    const g = VE.game; g.issue({ type: 'scoutUnits', count: 2 }); S.run(8);
    const snap = JSON.parse(JSON.stringify(g.snapshot(true)));
    const run = o => { for (let n = 0; n < 200; n++) o.tick ? o.tick(VE.TICK) : o.update(VE.TICK); return o.stateHash(); };
    const h0 = g.stateHash(); window.__snap = snap; window.__save = JSON.parse(JSON.stringify(g.serialize()));
    return { h0, h1: run(g), sol: window.__save.sol.list ? window.__save.sol.list.map(s => s.o) : null };
  });
  const r2 = await page.evaluate(() => {
    const snap = window.__snap, save = window.__save;
    const mk = sv => { const g = new VE.Game(new THREE.Scene(), snap.seed); g.init(sv); return g; };
    const run = o => { for (let n = 0; n < 200; n++) o.tick ? o.tick(VE.TICK) : o.update(VE.TICK); return o.stateHash(); };
    const a = mk(snap), h0 = a.stateHash(), h1 = run(a), b = mk(save), n = b.scouts().length; run(b);
    return { h0, h1, n, still: b.scouts().length, goal: b.scouts().every(s => !!s.sol.sg) };
  });
  expect(r2.h0).toBe(r.h0); expect(r2.h1).toBe(r.h1);
  expect(r2.n).toBe(2); expect(r2.still).toBe(2); expect(r2.goal).toBe(true);
  expect(checkErrors(errors, info)).toEqual([]);
});

test('verkennen: knoppen in het soldatenpaneel en in de kazerne', async ({ page }, info) => {
  const errors = trackErrors(page);
  await openGame(page); await startNewVillage(page); await army(page, 4);
  await page.evaluate(() => VE.ui.selectArmy(VE.game.soldiers()));
  const row = page.locator('#infoPanel .scoutrow'), out = row.locator('output');
  await expect(out).toHaveText('0');
  await press(page, '[data-act="scoutN"][data-arg="1"]'); await expect(out).toHaveText('1');
  await press(page, '[data-act="scoutN"][data-arg="1"]'); await expect(out).toHaveText('2');
  await expect(page.locator('#infoPanel .ip-status')).toHaveText('2 scouting');
  await shot(page, info.project.name, 'verkennen-paneel');
  const box = await page.locator('[data-act="armyScout"]').boundingBox(), vp = page.viewportSize();
  expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(vp.width); expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
  await press(page, '[data-act="scoutN"][data-arg="-1"]'); await expect(out).toHaveText('1');
  await press(page, '[data-act="armyScout"]'); await expect(out).toHaveText('4');
  await expect(page.locator('#infoPanel .ip-status')).toHaveText('Scouting');
  await expect(page.locator('[data-act="scoutN"][data-arg="1"]')).toBeDisabled();
  expect(await page.evaluate(() => { const h = VE.ui.barracksHtml({ id: 1, input: {}, queue: [], def: { barracks: true }, owner: VE.game.me, alive: true }); return /scoutrow/.test(h); })).toBe(true);
  expect(checkErrors(errors, info)).toEqual([]);
});

test('bouwmenu: het cijfer op de kaart is het aantal eigen, afgebouwde gebouwen', async ({ page }, info) => {
  const errors = trackErrors(page);
  await openGame(page); await startNewVillage(page);
  const key = await page.evaluate(() => {
    const g = VE.game, k = document.querySelector('#cards .card[data-b]').dataset.b, N = VE.N; g.speed = 0;
    window.put = built => { for (let r = 2; r < 12; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const a = Math.floor(g.hq.cx) + i, b = Math.floor(g.hq.cz) + j; if (a > 1 && b > 1 && a < N - 3 && b < N - 3 && g.canPlace(k, a, b, true).ok) return g.placeBuilding(k, a, b, built); } };
    return k;
  });
  const c = page.locator('#cards .card[data-b="' + key + '"] .c-count');
  await expect(c).toHaveText('0');
  await page.evaluate(() => { put(true); put(true); }); await expect(c).toHaveText('2');
  await page.evaluate(() => { window.site = put(false); VE.ui.refresh && VE.ui.refresh(true); }); await page.waitForTimeout(600); await expect(c, 'een bouwplaats telt nog niet').toHaveText('2');
  await showCards(page); await expect(c).toBeVisible();
  await shot(page, info.project.name, 'bouwmenu-aantallen');
  const clash = await page.evaluate(() => [...document.querySelectorAll('#cards .card[data-b]')].filter(k => { const a = k.querySelector('.c-count').getBoundingClientRect(), b = k.getBoundingClientRect(), n = k.querySelector('.c-name').getBoundingClientRect(); return a.right > b.right || a.top < b.top || a.bottom > n.top + 1; }).length);
  expect(clash, 'cijfer valt binnen de kaart en niet over de naam').toBe(0);
  await page.evaluate(k => { const g = VE.game, b = g.buildings.find(b => b.alive && b.built && b.type === k); g.demolish(b); }, key); await expect(c).toHaveText('1');
  expect(checkErrors(errors, info)).toEqual([]);
});
