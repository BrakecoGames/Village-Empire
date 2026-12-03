// Achtergrondmuziek (js/music.js + js/audio.js): drie stukken in een schudzak, soepele overgangen,
// schuifregelaar 'Music volume' in het menu (muis en aanraking), opslaan/herstellen ook bij 0%,
// geluidseffecten blijven hoorbaar bij 0%, en geen dubbele muziek na een herstart.
// De echte doorspeeltest (drie stukken achter elkaar, ~8 min) draait alleen met MUSIC_SOAK=1.
const { test, expect } = require('@playwright/test');
const { openGame, startNewVillage, trackErrors } = require('./helpers');

const SET_KEY = 'village_empire_settings';

/* meters op de muziekbus en de effectenbus (na VE.audio.init) */
async function meters(page) {
  await page.waitForFunction(() => VE.audio.ctx && VE.audio.ctx.state === 'running');
  await page.evaluate(() => {
    const A = VE.audio;
    if (A.__meters) return;
    // fftSize 32768: ~0,7 s terugkijken, zodat korte klikjes nooit tussen twee metingen vallen
    const mk = node => { const an = A.ctx.createAnalyser(); an.fftSize = 32768; node.connect(an); return an; };
    A.__meters = { mus: mk(A.mus), sfx: mk(A.sfx) };
  });
}
/* hoogste piek op een bus over 'ms' milliseconden */
async function peak(page, bus, ms) {
  return page.evaluate(([bus, ms]) => new Promise(res => {
    const an = VE.audio.__meters[bus], d = new Float32Array(an.fftSize); let pk = 0;
    const t0 = performance.now(), iv = setInterval(() => {
      an.getFloatTimeDomainData(d); for (const x of d) pk = Math.max(pk, Math.abs(x));
      if (performance.now() - t0 > ms) { clearInterval(iv); res(pk); }
    }, 20);
  }), [bus, ms]);
}
async function openMenu(page) {
  await page.locator('#btnMenu').click();
  await expect(page.locator('#musicVol')).toBeVisible();
}
/* schuifregelaar naar pct (0..1): met de muis slepen, of met een echte aanraking via CDP */
async function slide(page, pct, touch) {
  const sl = page.locator('#musicVol');
  await sl.scrollIntoViewIfNeeded();
  const box = await sl.boundingBox(), cur = +(await sl.inputValue()) / 100;
  const inset = 10, xAt = p => box.x + inset + (box.width - 2 * inset) * p, y = box.y + box.height / 2;
  const steps = 12;
  if (!touch) {
    await page.mouse.move(xAt(cur), y); await page.mouse.down();
    for (let s = 1; s <= steps; s++) { await page.mouse.move(xAt(cur + (pct - cur) * s / steps), y); await page.waitForTimeout(15); }
    await page.mouse.move(xAt(pct) + (pct === 0 ? -30 : pct === 1 ? 30 : 0), y);   // voorbij het eind = precies 0 of 100
    await page.mouse.up();
  } else {
    const cdp = await page.context().newCDPSession(page);
    const pt = x => [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(xAt(cur)) });
    for (let s = 1; s <= steps; s++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(xAt(cur + (pct - cur) * s / steps)) }); await page.waitForTimeout(16); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(xAt(pct) + (pct === 0 ? -30 : pct === 1 ? 30 : 0)) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  }
  await page.waitForTimeout(150);
}
const savedVol = page => page.evaluate(k => { const s = JSON.parse(localStorage.getItem(k) || 'null'); return s ? s.musicVol : undefined; }, SET_KEY);

test.describe('Achtergrondmuziek', () => {
  test('drie eigen stukken: geldige noten, eigen karakter, afwisseling binnen elk stuk', async ({ page }) => {
    await openGame(page);
    const info = await page.evaluate(() => VE.music.TRACKS.map((T, i) => {
      const b = VE.music.build(i, 3), b2 = VE.music.build(i, 4), insts = {};
      for (const e of b.ev) insts[e.i] = (insts[e.i] || 0) + 1;
      // bezetting per achtste van het stuk (ongeveer één sectie)
      const q = [0, 1, 2, 3, 4, 5, 6, 7].map(k => [...new Set(b.ev.filter(e => e.t >= b.len * k / 8 && e.t < b.len * (k + 1) / 8).map(e => e.i))].sort().join(','));
      const bad = b.ev.filter(e => !(e.t >= 0 && e.d > 0 && e.v > 0 && e.v < 1.5 && Number.isFinite(e.m))).length;
      return { name: b.name, len: b.len, n: b.ev.length, insts, q, bad, differs: b.ev.some((e, k) => e.t !== b2.ev[k].t) };
    }));
    console.log(JSON.stringify(info.map(t => ({ name: t.name, len: Math.round(t.len), n: t.n, q: t.q }))));
    expect(info.map(t => t.name)).toEqual(['Village Morning', 'The Merry Tankard', 'Beyond the Hills']);
    for (const t of info) {
      expect(t.bad).toBe(0);
      expect(t.len).toBeGreaterThan(120); expect(t.len).toBeLessThan(200);   // 2 à 3 minuten
      expect(new Set(t.q).size).toBeGreaterThanOrEqual(3);                     // bezetting wisselt door het stuk
      expect(t.differs).toBe(true);                                            // elke beurt net iets anders gespeeld
    }
    expect(info[0].insts.lute).toBeGreaterThan(300); expect(info[0].insts.recorder).toBeGreaterThan(50);
    expect(info[1].insts.flute).toBeGreaterThan(100); expect(info[1].insts.drum).toBeGreaterThan(100); expect(info[1].insts.tamb).toBeGreaterThan(50);
    expect(info[2].insts.violin + info[2].insts.viola + info[2].insts.pad).toBeGreaterThan(100); expect(info[2].insts.harp).toBeGreaterThan(200);
  });

  test('schudzak: alle drie aan bod voor er één terugkeert, nooit twee keer achter elkaar', async ({ page }) => {
    await openGame(page);
    const seq = await page.evaluate(() => { const A = VE.audio, keep = [A.bag, A.lastTrack]; A.bag = []; A.lastTrack = -1; const s = []; for (let k = 0; k < 3000; k++) s.push(A.pickTrack()); A.bag = keep[0]; A.lastTrack = keep[1]; return s; });
    for (let k = 0; k + 3 <= seq.length; k += 3) expect([...seq.slice(k, k + 3)].sort()).toEqual([0, 1, 2]);
    for (let k = 1; k < seq.length; k++) expect(seq[k]).not.toBe(seq[k - 1]);
    const firsts = new Set(); for (let k = 0; k < seq.length; k += 3) firsts.add(seq[k]);
    expect(firsts.size).toBe(3);   // elke ronde kan met elk stuk beginnen
  });

  test('in het spel: muziek klinkt, wisselt (versneld) door twee rondes met overgang en pauze', async ({ page }) => {
    const errors = trackErrors(page);
    await openGame(page);
    await startNewVillage(page);
    await meters(page);
    await page.waitForFunction(() => VE.audio.cur && VE.audio.notesPlayed > 5);
    expect(await peak(page, 'mus', 1500)).toBeGreaterThan(0.002);
    const gaps = [];
    for (let n = 0; n < 6; n++) {
      // versnellen: het huidige stuk 'eindigt' over 1 s; daarna volgt de echte overgang (2,5 s stilte, nieuw stuk)
      const before = await page.evaluate(() => { const A = VE.audio, c = A.cur; c.len = A.ctx.currentTime - c.t0 + 1; return { log: A.trackLog.length, notes: A.notesPlayed, end: c.t0 + c.len }; });
      await page.waitForFunction(l => VE.audio.trackLog.length > l, before.log, { timeout: 15_000 });
      gaps.push(await page.evaluate(() => VE.audio.cur.t0) - before.end);
      // het nieuwe stuk klinkt echt (noten gespeeld en signaal op de muziekbus)
      await page.waitForFunction(n => VE.audio.notesPlayed > n + 5, before.notes, { timeout: 15_000 });
      expect(await peak(page, 'mus', 700)).toBeGreaterThan(0.0005);
    }
    console.log('pauzes tussen stukken (s):', gaps.map(g => g.toFixed(2)).join(' '));
    for (const g of gaps) { expect(g).toBeGreaterThan(2.0); expect(g).toBeLessThan(3.2); }   // nette pauze, geen overlap
    const log = await page.evaluate(() => VE.audio.trackLog);
    console.log(log.map(l => l.name).join(' → '));
    expect(log.length).toBe(7);
    for (let k = 1; k < log.length; k++) {
      expect(log[k].i).not.toBe(log[k - 1].i);
    }
    expect([...log.slice(0, 3).map(l => l.i)].sort()).toEqual([0, 1, 2]);
    expect([...log.slice(3, 6).map(l => l.i)].sort()).toEqual([0, 1, 2]);
    expect(await peak(page, 'mus', 1500)).toBeGreaterThan(0.002);
    expect(errors).toEqual([]);
  });

  test('Music volume: slepen, 0% = stil met hoorbare effecten, herladen, weer hoger', async ({ page }, info) => {
    const touch = info.project.name === 'mobile';
    const errors = trackErrors(page);
    await openGame(page);
    await startNewVillage(page);
    await meters(page);
    await page.waitForFunction(() => VE.audio.notesPlayed > 5);
    expect(await page.evaluate(() => VE.audio.musicVol)).toBe(0.7);   // standaard
    await openMenu(page);
    await expect(page.locator('#musicVolVal')).toHaveText('70%');

    // lager, midden in een stuk: meteen zachter, maar nog hoorbaar
    await slide(page, 0.3, touch);
    let st = await page.evaluate(() => ({ v: VE.audio.musicVol, g: VE.audio.mus.gain.value }));
    expect(st.v).toBeGreaterThan(0.22); expect(st.v).toBeLessThan(0.38);   // schuifje volgt de vinger/muis (positie geschat)
    expect(st.g).toBeCloseTo(0.5 * st.v * st.v, 3);
    expect(await peak(page, 'mus', 1500)).toBeGreaterThan(0.0003);

    // 0%: volledig stil, effecten (knopklik) blijven hoorbaar
    await slide(page, 0, touch);
    await expect(page.locator('#musicVolVal')).toHaveText('0%');
    expect(await page.evaluate(() => [VE.audio.musicVol, VE.audio.mus.gain.value])).toEqual([0, 0]);
    await page.waitForTimeout(900);                                         // meetvenster (0,7 s) eerst leeg laten lopen
    expect(await peak(page, 'mus', 1500)).toBe(0);
    await page.locator('#modal [data-act="closeModal"]').first().click();   // ▶ Resume: klikgeluid
    expect(await peak(page, 'sfx', 200)).toBeGreaterThan(0.005);
    expect(await peak(page, 'mus', 800)).toBe(0);
    await expect.poll(() => savedVol(page)).toBe(0);                       // 0 wordt echt bewaard

    // herladen: 0% hersteld vóór de muziek begint
    await page.reload();
    await page.locator('#menuBtns').waitFor({ state: 'visible', timeout: 30_000 });
    expect(await page.evaluate(() => [VE.audio.musicVol, VE.audio.ctx])).toEqual([0, null]);
    await page.locator('#btnContinue').click();
    await page.locator('#hud').waitFor({ state: 'visible' });
    await meters(page);
    expect(await page.evaluate(() => VE.audio.mus.gain.value)).toBe(0);
    expect(await peak(page, 'mus', 2000)).toBe(0);
    expect(await page.evaluate(() => VE.audio.notesPlayed)).toBe(0);
    await openMenu(page);
    await expect(page.locator('#musicVolVal')).toHaveText('0%');
    expect(await page.locator('#musicVol').inputValue()).toBe('0');

    // weer hoger: binnen een seconde of twee klinkt er weer muziek
    await slide(page, 0.6, touch);
    const v = await page.evaluate(() => VE.audio.musicVol);
    expect(v).toBeGreaterThan(0.52); expect(v).toBeLessThan(0.68);
    expect(await peak(page, 'mus', 2500)).toBeGreaterThan(0.0005);
    await expect.poll(() => savedVol(page)).toBe(v);

    // 100% via slepen voorbij het eind, en nog een keer herladen
    await slide(page, 1, touch);
    expect(await page.evaluate(() => VE.audio.musicVol)).toBe(1);
    await expect.poll(() => savedVol(page)).toBe(1);
    await page.reload();
    await page.locator('#menuBtns').waitFor({ state: 'visible', timeout: 30_000 });
    expect(await page.evaluate(() => VE.audio.musicVol)).toBe(1);
    expect(errors).toEqual([]);
  });

  test('oude instellingen: muziek uit wordt 0%, zonder volume wordt 70%', async ({ page }) => {
    await page.addInitScript(k => { if (!sessionStorage.getItem('done')) { localStorage.setItem(k, JSON.stringify({ sfx: true, music: false })); sessionStorage.setItem('done', 1); } }, SET_KEY);
    await openGame(page);
    expect(await page.evaluate(() => [VE.audio.musicVol, VE.audio.musicOn])).toEqual([0, true]);
    await page.evaluate(k => localStorage.setItem(k, JSON.stringify({ sfx: false, music: true })), SET_KEY);
    await page.reload();
    await page.locator('#menuBtns').waitFor({ state: 'visible', timeout: 30_000 });
    expect(await page.evaluate(() => [VE.audio.musicVol, VE.audio.sfxOn])).toEqual([0.7, false]);
  });

  test('geen dubbele muziek na een herstart (nieuw dorp, hoofdmenu, doorgaan)', async ({ page }) => {
    await page.addInitScript(() => {
      const AC = window.AudioContext; window.__ctxCount = 0;
      window.AudioContext = function (...a) { window.__ctxCount++; return new AC(...a); };
      window.AudioContext.prototype = AC.prototype;
    });
    const errors = trackErrors(page);
    await openGame(page);
    await startNewVillage(page);
    await meters(page);
    await page.waitForFunction(() => VE.audio.notesPlayed > 5);
    const first = await page.evaluate(() => ({ timer: VE.audio.timer, cur: VE.audio.cur.t0, log: VE.audio.trackLog.length }));
    const rate = async () => { const a = await page.evaluate(() => VE.audio.notesPlayed); await page.waitForTimeout(4000); return (await page.evaluate(() => VE.audio.notesPlayed)) - a; };
    const r0 = await rate();
    for (let k = 0; k < 2; k++) {
      await openMenu(page);
      await page.locator('#modal [data-act="newgame"]').click();
      await page.locator('#modal [data-act="doNew"]').click();
      await page.waitForFunction(() => VE.playing === true);
      await page.waitForTimeout(1500);
    }
    await openMenu(page);
    await page.locator('#modal [data-act="mainmenu"]').click();
    await page.locator('#btnContinue').click();
    await page.locator('#hud').waitFor({ state: 'visible' });
    const after = await page.evaluate(() => ({ timer: VE.audio.timer, cur: VE.audio.cur.t0, log: VE.audio.trackLog.length, ctx: window.__ctxCount }));
    expect(after.ctx).toBe(1);                  // één AudioContext
    expect(after.timer).toBe(first.timer);      // één planner
    expect(after.cur).toBe(first.cur);          // hetzelfde stuk speelt gewoon door
    expect(after.log).toBe(first.log);
    const r1 = await rate();
    console.log('noten per 4 s voor/na herstart', r0, r1);
    expect(r1).toBeLessThan(Math.max(r0 * 1.8, r0 + 12));   // geen verdubbeling (stukken verschillen wel per passage)
    expect(errors).toEqual([]);
  });

  test('doorspelen in echte tijd: drie stukken en de overgang naar de volgende ronde', async ({ page }, info) => {
    test.skip(!process.env.MUSIC_SOAK || info.project.name !== 'desktop', 'alleen met MUSIC_SOAK=1 (duurt ~9 minuten)');
    test.setTimeout(12 * 60_000);
    const errors = trackErrors(page);
    await openGame(page);
    await startNewVillage(page);
    await meters(page);
    const quietRuns = [];
    let quiet = 0, extra = -1;
    for (let s = 0; s < 115 && extra !== 0; s++) {     // hooguit ~9,5 minuten, elke 5 s meten
      const p = await peak(page, 'mus', 5000);
      if (p < 0.0005) quiet++; else { if (quiet) quietRuns.push(quiet); quiet = 0; }
      if (extra > 0) extra--;
      else if (extra < 0 && (await page.evaluate(() => VE.audio.trackLog.length)) >= 4) extra = 3;   // nog 15 s van de nieuwe ronde meten
    }
    const log = await page.evaluate(() => VE.audio.trackLog);
    console.log(log.map(l => l.name + ' (' + Math.round(l.len) + ' s)').join(' → '), 'stille stukjes van 5 s:', JSON.stringify(quietRuns));
    expect(log.length).toBeGreaterThanOrEqual(4);
    expect([...log.slice(0, 3).map(l => l.i)].sort()).toEqual([0, 1, 2]);
    for (let k = 1; k < log.length; k++) expect(log[k].i).not.toBe(log[k - 1].i);
    for (const q of quietRuns) expect(q).toBeLessThanOrEqual(1);   // nooit langer dan ~5 s stil
    expect(errors).toEqual([]);
  });
});
