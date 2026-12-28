// Opgeslagen dorp bij de spelwebsite (js/savegame.js) en voorbereide banners (js/banner.js), met een nagemaakte CrazyGames-SDK:
// een dorp gaat nooit ongevraagd verloren, ook niet als de website traag is, en er wordt geen reclame aangevraagd.
const { test, expect } = require('@playwright/test');
const { trackErrors, checkErrors } = require('./helpers');
const KEY = 'village_empire_save_v1';

/* data = wat er in de cloud staat; hold = init pas klaar na window.__go(); broken = Data Module uit; banner = foutcode */
const stub = o => `(()=>{const O=${JSON.stringify(o)},D=window.__cloud=O.data||{};window.__ev=[];
const G=n=>()=>{__ev.push(n)},T=f=>(...a)=>{if(O.broken)throw {code:'dataModuleDisabled'};return f(...a)};
window.CrazyGames={SDK:{environment:'crazygames',init:()=>new Promise(r=>{window.__go=r;if(!O.hold)setTimeout(r,O.delay||0)}),
game:{settings:{},addSettingsChangeListener(){},loadingStart:G('load'),loadingStop:G('loaded'),gameplayStart:G('start'),gameplayStop:G('stop'),happytime(){}},
data:{getItem:T(k=>k in D?D[k]:null),setItem:T((k,v)=>{D[k]=v}),removeItem:T(k=>{delete D[k]})},
banner:{requestBanner:b=>{const e=document.getElementById(b.id),r=e.getBoundingClientRect();__ev.push('banner '+b.width+'x'+b.height+(r.width===b.width&&r.height===b.height?'':' FOUT'));return O.banner?Promise.reject({code:O.banner}):Promise.resolve()},clearBanner:()=>{__ev.push('clear')}}}};})();`;
async function open(page, o = {}, q = '') {
  await page.unrouteAll();
  await page.route(/crazygames\.com/, r => r.fulfill({ contentType: 'text/javascript', body: stub(o) }));
  await page.goto('/index.html?platform=crazygames&xmas=0' + q);
  await page.locator('#menuBtns').waitFor({ state: 'visible', timeout: 40_000 });
}
const start = async page => {
  await page.locator('#btnNew').click(); await page.locator('[data-set="opp"] button[data-v="0"]').click(); await page.locator('#spStart').click();
  if (await page.locator('#confirmNew').isVisible()) await page.locator('#cnYes').click();
  await page.waitForFunction(() => VE.playing);
};
const cloudSeed = page => page.evaluate(k => { const s = JSON.parse(__cloud[k] || 'null'); return s && s.seed; }, KEY);
const seed = page => page.evaluate(() => VE.game.seed);
/* een opgeslagen dorp maken, klaar om in een cloud te zetten */
const village = page => page.evaluate(() => { const g = new VE.Game(VE.view.scene); g.init({ fresh: true, seed: 777 }); const s = g.serialize(null); g.dispose(); return JSON.stringify(s); });
const clearLocal = page => page.evaluate(() => { VE.playing = false; localStorage.clear(); });

test('opslaan: een trage website, op tijd of te laat: het dorp komt terug', async ({ page }, info) => {
  test.setTimeout(240_000);
  const errors = trackErrors(page);
  await open(page); const s = await village(page); await clearLocal(page);
  await open(page, { data: { [KEY]: s }, delay: 4500 });
  await expect(page.locator('#btnContinue')).toBeVisible(); expect(await seed(page)).toBe(777);
  await clearLocal(page);
  // pas na het laadscherm: eerst zonder dorp, daarna alsnog
  await open(page, { data: { [KEY]: s }, hold: true });
  await expect(page.locator('#btnContinue')).toBeHidden();
  await page.evaluate(() => __go());
  await expect(page.locator('#btnContinue')).toBeVisible(); expect(await seed(page)).toBe(777);
  await expect(page.locator('#modal')).toBeHidden();
  await page.locator('#btnContinue').click(); await page.waitForFunction(() => VE.playing);
  expect(await page.evaluate(() => { VE.save(); return VE.game.seed; })).toBe(777); expect(await cloudSeed(page)).toBe(777);
  expect(checkErrors(errors, info)).toEqual([]);
});

test('opslaan: website te laat en al een nieuw dorp begonnen: de speler kiest, tot dan blijft het oude staan', async ({ page }, info) => {
  test.setTimeout(300_000);
  const errors = trackErrors(page);
  await open(page); const s = await village(page); await clearLocal(page);
  for (const keep of ['cloud', 'local']) {
    await open(page, { data: { [KEY]: s }, hold: true });
    await start(page); const mine = await seed(page); expect(mine).not.toBe(777);
    await page.evaluate(() => __go());
    await expect(page.locator('#modalBox')).toContainText('Two villages found');
    const still = await page.evaluate(async () => { const t = VE.game.tickN; await new Promise(r => setTimeout(r, 800)); VE.save(); return VE.game.tickN - t; });
    expect(still, 'het spel staat stil tijdens de keuze').toBe(0);
    expect(await cloudSeed(page), 'nog niets overschreven').toBe(777);
    await page.keyboard.press('Escape'); await expect(page.locator('#modalBox')).toBeVisible();
    if (keep === 'cloud') await page.screenshot({ path: info.outputPath('keuze.png') });
    await page.locator('[data-act="chooseVillage"][data-arg="' + keep + '"]').click();
    await expect(page.locator('#modal')).toBeHidden();
    const want = keep === 'cloud' ? 777 : mine;
    expect(await seed(page)).toBe(want); expect(await page.evaluate(() => { VE.save(); return VE.playing; })).toBe(true); expect(await cloudSeed(page)).toBe(want);
    await page.waitForFunction(t => VE.game.tickN > t, await page.evaluate(() => VE.game.tickN));
    await clearLocal(page);
  }
  expect(checkErrors(errors, info)).toEqual([]);
});

test('opslaan: welk dorp wint bij het openen, ander account, en opslag van de website uit', async ({ page }, info) => {
  test.setTimeout(300_000);
  const errors = trackErrors(page);
  await open(page); const a = JSON.parse(await village(page)), txt = (x, o) => JSON.stringify(Object.assign({}, x, o));
  const now = Date.now(), old = txt(a, { saved: now - 9e5, gold: 11 }), young = txt(a, { saved: now, gold: 22 }), other = txt(a, { seed: 888, saved: now, gold: 33 });
  const go = async (cloud, local, pending) => {
    await page.evaluate(([k, l, p]) => { VE.playing = false; localStorage.clear(); if (l) localStorage.setItem(k, l); if (p !== null) localStorage.setItem('village_empire_save_pending', p); }, [KEY, local, pending]);
    await open(page, cloud ? { data: { [KEY]: cloud } } : {});
    return page.evaluate(() => ({ started: !!VE.game.started, seed: VE.game.seed, gold: VE.game.gold, ask: !document.getElementById('modal').classList.contains('hidden') }));
  };
  expect(await go(old, young, '0'), 'zelfde dorp: nieuwste').toEqual({ started: true, seed: 777, gold: 22, ask: false });
  expect(await go(young, old, '0')).toEqual({ started: true, seed: 777, gold: 22, ask: false });
  expect(await go(other, old, '0'), 'ander account: dat dorp').toEqual({ started: true, seed: 888, gold: 33, ask: false });
  expect((await go(null, old, '0')).started, 'leeg account: niet het dorp van een ander').toBe(false);
  expect(await go(null, old, '1'), 'nog niet bij de website: niet kwijt').toEqual({ started: true, seed: 777, gold: 11, ask: false });
  expect(await go(other, old, '1'), 'twee dorpen: vragen').toEqual({ started: true, seed: 888, gold: 33, ask: true });
  await page.screenshot({ path: info.outputPath('keuze-menu.png') });
  await page.locator('[data-act="chooseVillage"][data-arg="local"]').click();
  await expect(page.locator('#btnContinue')).toBeVisible(); expect(await seed(page)).toBe(777); expect(await cloudSeed(page)).toBe(777);
  // tijdens het spelen inloggen op een account met een eigen dorp
  await page.locator('#btnContinue').click(); await page.waitForFunction(() => VE.playing);
  await page.evaluate(([k, o]) => { __cloud[k] = o; VE.save(); }, [KEY, other]);
  await expect(page.locator('#modalBox')).toContainText('Two villages found'); expect(await cloudSeed(page)).toBe(888);
  await page.locator('[data-act="chooseVillage"][data-arg="cloud"]').click(); expect(await seed(page)).toBe(888);
  // nieuw dorp, door de speler bevestigd: geen vraag
  await page.evaluate(() => VE.newGame(null)); const n = await seed(page); expect(await cloudSeed(page)).toBe(n); await expect(page.locator('#modal')).toBeHidden();
  // Data Module uit: gewoon in de browser
  await clearLocal(page); await open(page, { broken: true }); await start(page); const b = await seed(page); await page.evaluate(() => { VE.save(); VE.playing = false; });
  await open(page, { broken: true }); await expect(page.locator('#btnContinue')).toBeVisible(); expect(await seed(page)).toBe(b);
  expect(checkErrors(errors, info)).toEqual([]);
});

test('banner: standaard uit, ook bij CrazyGames: niets te zien en niets aangevraagd', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page); expect(await page.evaluate(() => [VE.BANNER.mode, VE.AD.test])).toEqual(['off', true]);
  await page.waitForTimeout(4500); await page.locator('#btnNew').click(); await page.waitForTimeout(3500);
  await page.evaluate(() => VE.ui.onGameOver({ victory: true, game: VE.game })); await page.waitForTimeout(3500);
  expect(await page.locator('#ve-banner').count()).toBe(0);
  expect((await page.evaluate(() => __ev)).filter(e => /banner|clear/.test(e))).toEqual([]);
});

test('banner: testvakje valt op geen enkel formaat over de knoppen en is weg tijdens het spelen', async ({ page }, info) => {
  test.setTimeout(240_000);
  const errors = trackErrors(page), seen = {};
  const sizes = [[1920, 1080], [1366, 768], [1216, 684], [1077, 606], [907, 510], [821, 462], [800, 450], [390, 844], [844, 390]];
  await open(page, {}, '&banner=test');
  const check = async (what, sel) => {
    for (const [w, h] of sizes) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForFunction(w => innerWidth === w, w); await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); await page.waitForTimeout(1300);   // trage weergave: resize komt pas met het volgende beeld
      const r = await page.evaluate(sel => {
        const e = document.getElementById('ve-banner'); if (!e) return null;
        const b = e.getBoundingClientRect(), hit = [...document.querySelectorAll(sel)].filter(x => { const q = x.getBoundingClientRect(); return q.width && q.height && b.left < q.right && b.right > q.left && b.top < q.bottom && b.bottom > q.top; }).map(x => x.id || x.className);
        return { size: b.width + 'x' + b.height, hit, inside: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight };
      }, sel);
      seen[what + ' ' + w + 'x' + h] = r && r.size;
      if (r) { expect(r.hit, what + ' ' + w).toEqual([]); expect(r.inside, what + ' ' + w).toBe(true); }
      if (w === 1366 || w === 390) await page.screenshot({ path: info.outputPath('banner-' + what + '-' + w + '.png') });
    }
  };
  await page.waitForTimeout(3200);
  await check('menu', '#startScreen .banner, #startScreen button, #startScreen .panel');
  await page.locator('#btnNew').click(); await check('instellingen', '#startScreen .banner, #startScreen button, #startScreen .panel');
  await page.locator('#spBack').click(); await page.setViewportSize({ width: 1366, height: 768 });
  await expect(page.locator('#ve-banner')).toHaveCount(1);
  await start(page); expect(await page.locator('#ve-banner').count()).toBe(0);
  await page.waitForTimeout(4000); expect(await page.locator('#ve-banner').count(), 'nooit tijdens het spelen').toBe(0);
  await page.evaluate(() => VE.ui.onGameOver({ victory: true, game: VE.game })); await page.waitForTimeout(3300);
  await check('einde', '#modalBox');
  await page.evaluate(() => VE.ui.closeModal()); expect(await page.locator('#ve-banner').count()).toBe(0);
  expect(await page.evaluate(() => getComputedStyle(document.getElementById('btnMenu')).visibility)).toBe('visible');
  console.log('banners', JSON.stringify(seen));
  expect(seen['menu 1920x1080']).toBe('300x250'); expect(seen['menu 1366x768']).toBeTruthy();
  expect((await page.evaluate(() => __ev)).filter(e => /banner|clear/.test(e)), 'test: de SDK wordt niet aangeroepen').toEqual([]);
  expect(checkErrors(errors, info)).toEqual([]);
});

test('banner: aanvragen, wissen, wachttijd en fouten (nagemaakte SDK)', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1366, height: 768 });
  const ev = () => page.evaluate(() => __ev.filter(e => /banner|clear/.test(e)));
  const live = () => page.evaluate(() => { VE.BANNER.mode = 'live'; VE.BANNER.delay = 0.2; VE.BANNER.cooldown = 3; VE.banner.init(); VE.banner.screen(null); VE.banner.screen('start'); });
  await open(page); await live(); await page.waitForTimeout(600); expect(await ev()).toEqual(['banner 300x250']);
  await page.evaluate(() => { VE.banner.screen(null); VE.banner.screen('start'); }); await page.waitForTimeout(800);
  expect(await ev(), 'binnen de wachttijd niet opnieuw').toEqual(['banner 300x250', 'clear']);
  await page.waitForTimeout(3000); expect(await ev()).toEqual(['banner 300x250', 'clear', 'banner 300x250']);
  await open(page, { banner: 'bannersDisabled' }); await live(); await page.waitForTimeout(600);
  expect(await page.locator('#ve-banner').count(), 'geen leeg vak').toBe(0); expect(await page.evaluate(() => VE.banner.dead)).toBe(true);
});
