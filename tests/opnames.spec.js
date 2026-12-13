// © 2026 Brakeco Games
// Opgenomen geluiden (public/sfx, CC0 van Kenney en Freesound): alles laadt, elk geluid speelt een opname,
// natuurgeluiden op de natuurbus, de klap van de vallende boom op het moment van de animatie, water als lus
// (golven bij zee, beekje elders), balans met de fanfare, en zonder opnames de procedurele reserve.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { trackErrors, openGame, startNewVillage } = require('./helpers');

test.describe('opgenomen geluiden', () => {
  test.beforeEach(async ({ page }) => {
    page.__errors = trackErrors(page);
    await openGame(page);
    await startNewVillage(page);
    await page.waitForFunction(() => {
      const A = VE.audio;
      return A.ctx && A.ctx.state === 'running' && A.bufs && A.recMeta && A.REC_ALL.every(n => A.bufs[n]);
    }, null, { timeout: 30_000 });
  });

  test('bestanden: alles aanwezig, klein genoeg, met bronnen; elk geluid speelt een opname', async ({ page }) => {
    const dir = path.join(__dirname, '..', 'public', 'sfx');
    const r = await page.evaluate(async () => {
      const A = VE.audio, out = { n: A.REC_ALL.length, dur: {}, used: {}, bus: {} };
      for (const n of A.REC_ALL) out.dur[n] = +A.bufs[n].duration.toFixed(2);
      for (const name of Object.keys(A.REC)) {
        A.last = {}; const p0 = A.recPlayed;
        // bus vastleggen: met welke gain verbindt de bron
        const c = A.ctx, P = AudioNode.prototype, conn = P.connect; let bus = null;
        P.connect = function (d) { if (d === A.sfx) bus = 'sfx'; else if (d === A.amb) bus = 'amb'; return conn.apply(this, arguments); };
        try { A.play(name, A.lx, A.lz, {}); } finally { P.connect = conn; }
        out.used[name] = A.recPlayed - p0; out.bus[name] = bus;
      }
      A.last = {}; const p0 = A.recPlayed; A.play('march', A.lx, A.lz); out.march = A.recPlayed - p0;
      return out;
    });
    console.log('opnames:', JSON.stringify({ n: r.n, used: r.used }));
    // alle bestanden staan in BRONNEN.md, totaal klein genoeg voor CrazyGames
    const md = fs.readFileSync(path.join(dir, 'BRONNEN.md'), 'utf8');
    let total = 0;
    for (const f of fs.readdirSync(dir)) total += fs.statSync(path.join(dir, f)).size;
    for (const n of Object.keys(r.dur)) { expect(md).toContain(n + '.mp3'); expect(r.dur[n]).toBeGreaterThan(0.05); }
    expect(md).toContain('CC0');
    // hamer van de bouwer: CC BY 4.0, dus de maker staat in de bronnen en in het spel zelf
    expect(md).toContain('YevashenPillay (CC BY 4.0');
    expect(await page.evaluate(() => { VE.ui.openHelp(); const t = document.getElementById('modalBox').textContent; VE.ui.closeModal(); return t; })).toContain('YevashenPillay');
    expect(total).toBeLessThan(1.6 * 1024 * 1024);
    for (const [name, k] of Object.entries(r.used)) expect(k, name).toBe(1);
    expect(r.march).toBe(3);
    for (const n of ['bark', 'grunt', 'yelp', 'chatter']) expect(r.bus[n], n).toBe('amb');
    for (const n of ['chop', 'clang', 'fanfare', 'click']) expect(r.bus[n], n).toBe('sfx');
    expect(page.__errors).toEqual([]);
  });

  test('vallende boom: klap van de opname precies op het moment van de animatie, ook bij een grote boom', async ({ page }) => {
    const r = await page.evaluate(() => {
      const A = VE.audio, c = A.ctx, out = [];
      for (const [at, sc] of [[1.1, 1], [0.9, 0.95], [1.4, 1.2], [1.05, 1.15]]) {
        const t0 = c.currentTime + 0.05;
        A.fall(t0, 1, { at, sc });
        const f = A.lastFall;
        out.push({ file: f.file, err: Math.abs(f.hitAt - (t0 + at)), start: f.start - t0, off: f.off });
      }
      return out;
    });
    console.log('val:', JSON.stringify(r));
    for (const f of r) { expect(f.err).toBeLessThan(0.002); expect(f.start).toBeGreaterThanOrEqual(-0.001); }
    expect(r[0].file).toBe('fall1'); expect(r[2].file).toBe('fall2');
    expect(page.__errors).toEqual([]);
  });

  test('water: golven bij de zee, beekje elders; procedureel water en wind uit zodra de lussen lopen', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const A = VE.audio, w = VE.game.world, N = VE.N;
      let sea = null, fresh = null;
      for (let k = 0; k < N * N && (!sea || !fresh); k++) {
        const i = k % N, j = (k / N) | 0; if (i < 6 || j < 6 || i > N - 7 || j > N - 7) continue;
        if (!sea && w.sea && w.sea[k]) sea = [i + 0.5, j + 0.5];
        if (!fresh && ((w.type[k] === 1 && !(w.sea && w.sea[k])) || (w.stream && w.stream[k]))) {
          let near = false; for (let b = j - 6; b <= j + 6 && !near; b++) for (let a = i - 6; a <= i + 6; a++) if (w.sea && w.sea[b * N + a]) { near = true; break; }
          if (!near) fresh = [i + 0.5, j + 0.5];
        }
      }
      const at = async p => {
        for (const [key, v] of [['lx', p[0]], ['lz', p[1]], ['ld', 7]]) Object.defineProperty(A, key, { configurable: true, get: () => v, set() {} });
        A.waterT = 0; A.waterTick(A.ctx.currentTime); await new Promise(r => setTimeout(r, 2500));
        return { sea: A.waterSea, waves: +A.loops.waves.gain.value.toFixed(3), stream: +A.loops.stream.gain.value.toFixed(3), level: A.waterLevel };
      };
      const out = { sea: sea && await at(sea), fresh: fresh && await at(fresh) };
      for (const key of ['lx', 'lz', 'ld']) { delete A[key]; A[key] = 20; }
      out.proc = A.procSrc.map(x => x === null);
      out.procGain = [+A.procWater.gain.value.toFixed(3), +A.procWind.gain.value.toFixed(3)];
      out.wind = +A.loops.wind.gain.value.toFixed(3);
      return out;
    });
    console.log('water:', JSON.stringify(r));
    expect(r.sea.sea).toBe(true);
    expect(r.sea.waves).toBeGreaterThan(r.sea.stream);
    if (r.fresh) { expect(r.fresh.sea).toBe(false); expect(r.fresh.stream).toBeGreaterThan(0.1); expect(r.fresh.waves).toBeLessThan(0.02); }
    expect(r.proc).toEqual([true, true, true]);              // ruisbronnen gestopt
    expect(r.procGain[0]).toBeLessThan(0.05); expect(r.procGain[1]).toBeLessThan(0.05);   // zakt geleidelijk
    expect(r.wind).toBeGreaterThan(0.03);
    expect(page.__errors).toEqual([]);
  });

  test('balans: vallende boom voelbaar maar zachter dan de fanfare; hakken, zwaarden en buskruit niet te hard', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const A = VE.audio, c = A.ctx;
      const wait = s => new Promise(res => setTimeout(res, s * 1000));
      const play = A.play.bind(A); A.play = () => {};          // geen andere effecten uit het dorp
      const kh = c.createBiquadFilter(); kh.type = 'highpass'; kh.frequency.value = 38; kh.Q.value = 0.5;
      const ks = c.createBiquadFilter(); ks.type = 'highshelf'; ks.frequency.value = 1680; ks.gain.value = 4;
      const an = c.createAnalyser(); an.fftSize = 2048; A.sfx.connect(kh); kh.connect(ks); ks.connect(an);
      const d = new Float32Array(an.fftSize);
      const peak = async (fn, ms) => { await wait(0.6); fn(); let pk = 0; const t0 = performance.now(); await new Promise(res => { const iv = setInterval(() => { an.getFloatTimeDomainData(d); let q = 0; for (const x of d) q += x * x; pk = Math.max(pk, Math.sqrt(q / d.length)); if (performance.now() - t0 > ms) { clearInterval(iv); res(); } }, 15); }); return +pk.toFixed(4); };
      const P = n => () => { A.last = {}; play(n, A.lx, A.lz, {}); };
      const out = {};
      out.fall = Math.max(await peak(() => A.fall(c.currentTime, 1, { at: 1, sc: 1.2 }), 2200), await peak(() => A.fall(c.currentTime, 1, { at: 1, sc: 1 }), 2200));
      out.fanfare = await peak(P('fanfare'), 3000);
      for (const n of ['chop', 'clang', 'hammer', 'demolish', 'place', 'click']) out[n] = await peak(P(n), 900);
      // een knal duurt kort: de piek per meting schommelt (venster, toonhoogte, opname 1 of 2), dus de mediaan van vijf
      for (const n of ['gun', 'cannon']) { const v = []; for (let k = 0; k < 5; k++) v.push(await peak(P(n), 1200)); v.sort((a, b) => a - b); out[n] = v[2]; out[n + 'All'] = v; }
      A.sfx.disconnect(kh); A.play = play;
      return out;
    });
    console.log('balans opnames:', JSON.stringify(r));
    expect(r.fall).toBeLessThan(r.fanfare);
    expect(r.fall).toBeGreaterThan(r.chop * 0.6);
    for (const n of ['chop', 'clang', 'hammer', 'click']) expect(r[n], n).toBeLessThan(r.fanfare * 1.1);
    // buskruit: knal en kanon duidelijk hoorbaar, het kanon minstens zo hard als de haakbus, allebei niet harder dan de fanfare
    for (const n of ['gun', 'cannon']) { expect(r[n], n).toBeLessThan(r.fanfare * 1.1); expect(r[n], n).toBeGreaterThan(r.clang * 0.8); }
    expect(r.cannon).toBeGreaterThan(r.gun * 0.85);
    expect(page.__errors).toEqual([]);
  });

  test('zonder opnames: procedurele reserve klinkt nog steeds', async ({ page }) => {
    const r = await page.evaluate(() => {
      const A = VE.audio, bufs = A.bufs; A.bufs = {};
      const c = A.ctx, made = []; const mk = c.createOscillator;
      c.createOscillator = function () { made.push(1); return mk.call(c); };
      try { A.last = {}; A.play('chop', A.lx, A.lz); A.play('fanfare'); A.fall(c.currentTime, 1, { at: 1, sc: 1 }); A.song('bird', 0.03, c.currentTime); }
      finally { delete c.createOscillator; A.bufs = bufs; }
      return made.length;
    });
    expect(r).toBeGreaterThan(5);
    expect(page.__errors).toEqual([]);
  });
});
