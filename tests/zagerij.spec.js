// © 2026 Brakeco Games
// Zagerij in beeld en geluid (js/sawmill-fx.js): een zager met een handzaag zaagt stammen op een zaagbok tot planken,
// met een ritmisch zaaggeluid (VE.audio.sawStroke in js/audio.js). Controleert, op desktop en mobiel:
// - Woodcutter en Sawmill bouwen: zonder stammen wacht de zager (geen zaagclip, geen geluid); zodra er stammen zijn
//   en de partij loopt, zaagt hij; de clip 'saw' speelt en elke frame met zagen hoort bij een lopende partij;
// - het geluid valt samen met de arm: een duw-slag start als de arm naar voren begint (fase 0), een trek-slag op 0,5,
//   ze wisselen elkaar af en duren een halve slag;
// - volume: dichtbij harder dan ver weg, buiten beeld / ver weg niets; 'geluid uit' (knop) maakt het stil;
// - de stam wordt korter en het stapeltje planken groeit, de animatie volgt de spelsnelheid;
// - 10 zagerijen: hooguit 3 tegelijk hoorbaar, hooguit 16 zagers, weinig rekenwerk per frame, niets buiten beeld;
// - geen consolefouten.
const { test, expect } = require('@playwright/test');
const { trackErrors, checkErrors, openGame, startNewVillage } = require('./helpers');

async function setup(page) {
  await openGame(page);
  await startNewVillage(page);
  await page.waitForFunction(() => VE.audio.ctx && VE.audio.ctx.state === 'running' && VE.audio.noiseBuf && VE.game._saw);
  await page.evaluate(() => {
    const g = VE.game, A = VE.audio, f = g._saw;
    g.world.owned.fill(1);
    document.querySelectorAll('.toast').forEach(t => t.remove());
    // alleen het zaaggeluid op de effectenbus meten
    A.play = () => {};
    A.hasLoop = () => false;                      // de losse zaagslagen (reserve); de opname zelf: tests/varkens.spec.js
    const an = A.ctx.createAnalyser(); an.fftSize = 1024; A.sfx.connect(an);
    const R = window.__rec = { frames: [], calls: [], cur: null, an };
    const ss = A.sawStroke.bind(A);
    A.sawStroke = function (x, z, dur, push) { const v = ss(x, z, dur, push); R.calls.push(Object.assign({ t: A.ctx.currentTime, wall: performance.now(), dur, push, v }, R.cur)); return v; };
    const st0 = f.stroke;
    f.stroke = function (st, push, d2) { R.cur = { id: st.b.id, u: st.u, rate: st.rate, voice: st.voice }; return st0.call(this, st, push, d2); };
    const up = f.update;
    R.upMs = 0; R.upN = 0;
    f.update = function (dt) {
      const t0 = performance.now(); up.call(this, dt); R.upMs += performance.now() - t0; R.upN++;
      if (!R.watch) { R.frames.push({ voices: this.stats.voices, puppets: this.stats.puppets }); if (R.frames.length > 4000) R.frames.shift(); return; }
      const b = R.watch, st = this.st.get(b.id), s = b.worker;
      R.frames.push({ t: A.ctx.currentTime, dt, working: b.working, present: !!(s && s.mode === 'work' && s.wstate === 'inside'),
        act: st && st.pup.act, tool: st && st.pup.tool, ap: st && st.pup.ap, inPup: !!st && this.puppets.includes(st.pup), clip: st && st.pup._clip,
        log: st && st.logLen, stack: st && st.stack, voices: this.stats.voices, puppets: this.stats.puppets, p: st && st.p });
      if (R.frames.length > 4000) R.frames.shift();
    };
    /* meten tot er minStrokes halve zaagslagen gezaagd zijn (in software-WebGL loopt het spel soms traag: niet op de
       klok vertrouwen) of na maxMs. Geeft het geluidsniveau op de effectenbus (RMS), de geluidsaanroepen van de
       gevolgde zagerij en hoeveel slagen er gezaagd zijn. */
    window.__collect = (minStrokes, maxMs) => new Promise(res => {
      const d = new Float32Array(an.fftSize), lv = [], t0 = performance.now(), s0 = f.stats.strokes, c0 = R.calls.length;
      const iv = setInterval(() => {
        an.getFloatTimeDomainData(d); let s = 0; for (const x of d) s += x * x; lv.push(Math.sqrt(s / d.length));
        const n = f.stats.strokes - s0;
        if (n >= minStrokes || performance.now() - t0 > maxMs) {
          clearInterval(iv);
          const C = R.calls.slice(c0).filter(c => !R.watch || c.id === R.watch.id);
          res({ strokes: n, rms: lv.reduce((a, b) => a + b, 0) / lv.length, max: Math.max(...lv), n: C.length,
            v: C.length ? C.reduce((a, c) => a + c.v, 0) / C.length : 0, ms: Math.round(performance.now() - t0) });
        }
      }, 15);
    });
    window.__spot = (type, near, avoid) => {
      const N = VE.N;
      let best = null, bd = 1e9;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const d = Math.hypot(i + 0.5 - near.cx, j + 0.5 - near.cz);
        if (d < 2.2 || d >= bd || (avoid && avoid.some(b => Math.hypot(b.cx - i - 0.5, b.cz - j - 0.5) < 2))) continue;
        if (g.canPlace(type, i, j, true).ok) { best = [i, j]; bd = d; }
      }
      return best && g.placeBuilding(type, best[0], best[1], true);
    };
  });
}
const look = (page, dist, dx = 0, dz = 0) => page.evaluate(([dist, dx, dz]) => {
  const b = window.__rec.watch, c = VE.view.cam; c.focus(b.cx + 0.25 + dx, b.cz - 0.2 + dz); c.tdist = c.dist = dist; c.yaw = c.tyaw = Math.PI / 4;
}, [dist, dx, dz]);

test.describe('zagerij: zager met handzaag en zaaggeluid', () => {
  test('Woodcutter + Sawmill: zaagt alleen bij productie, geluid synchroon, afstand en geluid uit', async ({ page }, info) => {
    test.setTimeout(300_000);
    const errors = trackErrors(page);
    await setup(page);
    // 1. Sawmill bouwen, zonder stammen in voorraad: de zager wacht
    await page.evaluate(() => {
      const g = VE.game;
      for (const b of g.buildings) { if (b.store) b.store.log = 0; if (b.output) b.output.log = 0; }
      const saw = window.__spot('sawmill', g.hq);
      window.__rec.watch = saw;
      g.speed = 3;
    });
    await look(page, 7);
    await page.waitForFunction(() => { const b = window.__rec.watch, s = b.worker; return s && s.mode === 'work' && s.wstate === 'inside'; }, null, { timeout: 90_000 });
    await page.evaluate(() => { VE.game.speed = 1; window.__rec.frames.length = 0; window.__rec.calls.length = 0; });
    await page.waitForTimeout(2500);
    const wait = await page.evaluate(() => {
      const R = window.__rec, b = R.watch;
      return { working: b.working, status: b.status, frames: R.frames.length, sawFrames: R.frames.filter(f => f.act === 'saw').length,
        shown: R.frames.filter(f => f.inPup).length, calls: R.calls.length, logShown: R.frames.some(f => f.log > 0) };
    });
    console.log('wachten:', JSON.stringify(wait));
    expect(wait.working).toBe(false);
    expect(wait.frames).toBeGreaterThan(5);
    expect(wait.sawFrames).toBe(0);                 // geen zaagbeweging zonder productie
    expect(wait.shown).toBe(wait.frames);           // wel een zager die bij de zaagbok staat te wachten
    expect(wait.calls).toBe(0);                     // en geen zaaggeluid
    expect(wait.logShown).toBe(false);              // lege zaagbok

    // 2. Woodcutter bouwen: stammen komen binnen, de partij start en de zager gaat zagen
    await page.evaluate(() => { const g = VE.game; window.__spot('woodcutter', window.__rec.watch, [g.hq]); g.speed = 3; });
    await page.waitForFunction(() => window.__rec.watch.working && VE.game._saw.st.get(window.__rec.watch.id).sawing, null, { timeout: 200_000 })
      .catch(async () => {
        // houthakken duurt soms lang (bomen ver weg): dan zelf een paar stammen leveren
        console.log('woodcutter te traag: stammen geleverd');
        await page.evaluate(() => { window.__rec.watch.input.log = 3; });
        await page.waitForFunction(() => window.__rec.watch.working && VE.game._saw.st.get(window.__rec.watch.id).sawing, null, { timeout: 60_000 });
      });
    await page.evaluate(() => { const R = window.__rec; R.watch.input.log = Math.max(R.watch.input.log || 0, 4); VE.game.speed = 1; R.frames.length = 0; R.calls.length = 0; });
    await look(page, 7);
    const lvNear = await page.evaluate(() => window.__collect(10, 90000));
    const run = await page.evaluate(() => {
      const R = window.__rec, F = R.frames, C = R.calls.filter(c => c.id === R.watch.id);
      const saw = F.filter(f => f.act === 'saw');
      const bad = saw.filter(f => !f.working || !f.present).length;
      // fase van de arm op het moment van het geluid: (2u) mod 1 = hoe ver de halve slag al is
      const frac = C.map(c => ((c.u * 2) % 1 + 1) % 1);
      const maxStep = Math.max(...F.slice(1).map((f, i) => Math.abs(f.ap - F[i].ap)).filter(x => x < 1));
      const alt = C.slice(1).every((c, i) => c.push !== C[i].push);
      const pushOk = C.every(c => (Math.floor(c.u * 2) % 2 === 0) === c.push);
      const gaps = C.slice(1).map((c, i) => c.t - C[i].t);
      const avgGap = gaps.reduce((a, b) => a + b, 0) / Math.max(1, gaps.length), avgDur = C.reduce((a, c) => a + c.dur, 0) / Math.max(1, C.length);
      return { frames: F.length, sawFrames: saw.length, bad, clip: saw.filter(f => f.clip === 'saw').length, tool: saw.filter(f => f.tool === 'saw').length,
        calls: C.length, rate: VE.game._saw.st.get(R.watch.id).rate, maxFrac: Math.max(...frac), maxStep, alt, pushOk, avgGap, avgDur, vol: C.reduce((a, c) => a + c.v, 0) / Math.max(1, C.length) };
    });
    console.log('zagen:', JSON.stringify(run), 'dichtbij', JSON.stringify(lvNear));
    expect(run.sawFrames).toBeGreaterThan(run.frames * 0.8);   // zaagt (bijna) de hele tijd
    expect(run.bad).toBe(0);                                   // alleen als de partij echt loopt en de werker er is
    expect(run.clip).toBeGreaterThan(run.sawFrames * 0.7);     // de bewoners-renderer speelt de zaagclip
    expect(run.tool).toBe(run.sawFrames);                      // met de handzaag in de hand
    expect(run.calls).toBeGreaterThanOrEqual(5);               // ritmisch geluid: ~2,8 halve slagen per seconde
    expect(run.alt).toBe(true);                                // duw en trek wisselen af
    expect(run.pushOk).toBe(true);                             // duw = arm gaat naar voren (fase 0..0,5)
    expect(run.maxFrac).toBeLessThanOrEqual(2 * run.maxStep + 0.02);   // geluid in de eerste frame van elke halve slag
    // en duurt ongeveer een halve slag (hooguit 0,6 s: in traag software-WebGL loopt het spel zelf langzamer)
    expect(Math.abs(run.avgDur / (0.92 * Math.min(0.6, Math.max(0.07, run.avgGap))) - 1)).toBeLessThan(0.3);
    expect(lvNear.rms).toBeGreaterThan(0.002);                 // echt te horen op de effectenbus

    // 3. de stam wordt korter en het stapeltje groeit (een hele partij volgen, op 3×)
    await page.evaluate(() => { const R = window.__rec; R.frames.length = 0; VE.game.speed = 3; });
    await page.waitForFunction(() => window.__rec.frames.some(f => f.stack >= 1 && f.act === 'saw') && window.__rec.frames.some(f => f.act === 'saw' && f.p > 0.05 && f.p < 0.45), null, { timeout: 120_000 });
    const prog = await page.evaluate(() => {
      const F = window.__rec.frames.filter(f => f.act === 'saw');
      return { logs: [...new Set(F.map(f => +f.log.toFixed(3)))], stacks: [...new Set(F.map(f => f.stack))], rate: VE.game._saw.st.get(window.__rec.watch.id).rate };
    });
    console.log('voortgang:', JSON.stringify(prog));
    expect(prog.logs.length).toBeGreaterThanOrEqual(2);        // volle stam en een kortere
    expect(Math.min(...prog.logs)).toBeLessThan(Math.max(...prog.logs));
    expect(Math.max(...prog.stacks)).toBeGreaterThanOrEqual(1); // planken op het stapeltje
    expect(prog.rate).toBeGreaterThan(run.rate * 1.5);         // op 3× zaagt hij sneller
    await page.evaluate(() => { VE.game.speed = 1; window.__rec.watch.input.log = 6; });

    // 4. volume volgt de camera-afstand: dichtbij > ver ingezoomd > buiten beeld (niets)
    const vols = {};
    for (const [name, dist, dx] of [['dichtbij', 7, 0], ['ver', 15, 0], ['hoog', 30, 0], ['weg', 14, 40]]) {
      await look(page, dist, dx);
      await page.waitForTimeout(300);
      // buiten beeld wordt er niet geanimeerd (dus ook geen slagen geteld): dan een vaste tijd en de voortgang van de partij
      vols[name] = await page.evaluate(async weg => { const b = window.__rec.watch, w0 = b.wt, l0 = b.input.log;
        const r = await window.__collect(weg ? 1e9 : 6, weg ? 6000 : 90000); r.progressed = b.wt !== w0 || b.input.log !== l0; return r; }, name === 'weg');
    }
    console.log('afstand:', JSON.stringify(vols));
    expect(vols.dichtbij.v).toBeGreaterThan(vols.ver.v * 1.5);
    expect(vols.dichtbij.rms).toBeGreaterThan(vols.ver.rms * 1.3);
    expect(vols.ver.v).toBeGreaterThan(0);
    expect(vols.hoog.v).toBe(0);                               // ver uitgezoomd: helemaal niets (NEARBY.sawmill.far)
    expect(vols.weg.progressed).toBe(true);                    // de zagerij werkt intussen gewoon door
    expect(vols.weg.n).toBe(0);                                // maar buiten beeld en ver weg: geen zaaggeluid
    expect(vols.weg.rms).toBeLessThan(vols.dichtbij.rms * 0.1);

    // 5. 'geluid uit' (knop in de HUD): stil; weer aan: weer te horen
    await look(page, 7);
    await page.evaluate(() => document.getElementById('btnSound').click());
    await page.waitForTimeout(300);
    const muted = await page.evaluate(async () => { const p0 = VE.audio.sawPlayed; const lv = await window.__collect(5, 90000); return { on: VE.audio.sfxOn, played: VE.audio.sawPlayed - p0, rms: lv.rms, strokes: lv.strokes }; });
    await page.evaluate(() => document.getElementById('btnSound').click());
    await page.waitForTimeout(300);
    const unmuted = await page.evaluate(async () => { const p0 = VE.audio.sawPlayed; const lv = await window.__collect(5, 90000); return { on: VE.audio.sfxOn, played: VE.audio.sawPlayed - p0, rms: lv.rms, strokes: lv.strokes }; });
    console.log('geluid uit/aan:', JSON.stringify({ muted, unmuted }));
    expect(muted.on).toBe(false);
    expect(muted.strokes).toBeGreaterThanOrEqual(5);           // hij zaagt wel door
    expect(muted.played).toBe(0);
    expect(muted.rms).toBeLessThan(0.0005);
    expect(unmuted.on).toBe(true);
    expect(unmuted.played).toBeGreaterThan(2);
    expect(unmuted.rms).toBeGreaterThan(0.002);

    // beeld voor het rapport
    await look(page, 7);
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'tests/screenshots/' + info.project.name + '/zagerij.png' });
    checkErrors(errors, info);
  });

  test('balans: een zaagslag is zachter dan een bijlslag, 6 nodes die vanzelf stoppen', async ({ page }, info) => {
    const errors = trackErrors(page);
    await openGame(page);
    await startNewVillage(page);
    await page.waitForFunction(() => VE.audio.ctx && VE.audio.ctx.state === 'running' && VE.audio.noiseBuf && VE.audio.recReady('chop1'), null, { timeout: 30_000 });
    const r = await page.evaluate(async () => {
      const A = VE.audio, c = A.ctx, play = A.play.bind(A);
      const an = c.createAnalyser(); an.fftSize = 512; A.sfx.connect(an);
      A.play = () => {};                                          // niets anders uit het dorp
      const peak = ms => new Promise(res => { const d = new Float32Array(an.fftSize); let m = 0; const t0 = performance.now();
        const iv = setInterval(() => { an.getFloatTimeDomainData(d); let s = 0; for (const x of d) s += x * x; m = Math.max(m, Math.sqrt(s / d.length)); if (performance.now() - t0 > ms) { clearInterval(iv); res(m); } }, 8); });
      await new Promise(r => setTimeout(r, 600));
      // nodes tellen tijdens één zaagslag
      const made = []; const names = ['createOscillator', 'createGain', 'createBiquadFilter', 'createBufferSource'];
      for (const n of names) c[n] = function () { const x = BaseAudioContext.prototype[n].call(c); made.push(x); return x; };
      let ended = 0;
      try { A.sawStroke(undefined, undefined, 0.35, true); } finally { for (const n of names) delete c[n]; }
      for (const x of made) if (x.addEventListener && x.start) x.addEventListener('ended', () => ended++);
      const saw = await peak(700);
      const sawPull = await (async () => { A.sawStroke(undefined, undefined, 0.35, false); return peak(700); })();
      A.last = {}; play('chop');
      const chop = await peak(700);
      A.play = play;
      return { saw, sawPull, chop, nodes: made.length, sources: made.filter(x => x.start).length, ended };
    });
    console.log('balans:', JSON.stringify(r));
    expect(r.nodes).toBe(6);
    expect(r.ended).toBe(r.sources);                          // bron en oscillator stoppen vanzelf
    expect(r.saw).toBeGreaterThan(r.chop * 0.25);             // goed te horen
    expect(r.saw).toBeLessThan(r.chop * 0.9);                 // maar zachter dan een bijlslag (het gaat aan één stuk door)
    expect(r.sawPull).toBeLessThan(r.saw);                    // de trek is zachter dan de duw
    checkErrors(errors, info);
  });

  test('10 zagerijen: hooguit 3 tegelijk hoorbaar, weinig rekenwerk, niets buiten beeld', async ({ page }, info) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    await setup(page);
    const placed = await page.evaluate(() => {
      const g = VE.game, list = [];
      g.maxPop = 200;
      for (let n = 0; n < 12; n++) g.spawnSettler();
      for (let n = 0; n < 10; n++) { const b = window.__spot('sawmill', g.hq, list); if (!b) break; b.input.log = 6; list.push(b); }
      window.__mills = list; window.__rec.watch = list[0];
      g.speed = 3;
      return list.length;
    });
    expect(placed).toBe(10);
    await page.waitForFunction(() => window.__mills.filter(b => VE.game._saw.st.get(b.id) && VE.game._saw.st.get(b.id).sawing).length >= 8, null, { timeout: 150_000 });
    await page.evaluate(() => { VE.game.speed = 1; for (const b of window.__mills) b.input.log = 6; const c = VE.view.cam, hq = VE.game.hq; c.focus(hq.cx, hq.cz); c.tdist = c.dist = 13; });
    await page.waitForTimeout(800);
    await page.evaluate(() => { const R = window.__rec; R.calls.length = 0; R.frames.length = 0; R.upMs = 0; R.upN = 0; });
    const lv = await page.evaluate(() => { window.__rec.watch = null; return window.__collect(24, 120000); });
    const r = await page.evaluate(() => {
      const R = window.__rec, f = VE.game._saw, C = R.calls.filter(c => c.v > 0);
      // hoeveel verschillende zagerijen klonken er binnen elk venster van 0,6 s (> 1 volle slag)?
      let maxConc = 0;
      for (const c of C) maxConc = Math.max(maxConc, new Set(C.filter(o => o.t >= c.t - 0.6 && o.t <= c.t).map(o => o.id)).size);
      return { calls: C.length, ids: new Set(C.map(c => c.id)).size, maxConc, maxVoices: Math.max(...R.frames.map(x => x.voices)), maxPuppets: Math.max(...R.frames.map(x => x.puppets)),
        stats: f.stats, upMs: R.upMs / Math.max(1, R.upN), frameMs: VE.game.sr.stats.frameMs,
        working: window.__mills.filter(b => b.working).length, visSawing: window.__mills.filter(b => { const st = f.st.get(b.id); return st.vis && st.sawing; }).length };
    });
    console.log('10 zagerijen:', JSON.stringify(r), 'niveau', JSON.stringify(lv));
    expect(r.stats.sawmills).toBe(10);
    expect(r.working).toBeGreaterThanOrEqual(8);                // de simulatie: (bijna) alle zagerijen werken
    expect(r.visSawing).toBeGreaterThanOrEqual(5);              // waarvan de meeste in beeld (mobiel: smal scherm)
    expect(r.stats.sawing).toBe(r.visSawing);                   // elke zichtbare werkende zagerij heeft een zagende zager
    expect(r.maxVoices).toBeLessThanOrEqual(3);
    expect(r.maxConc).toBeLessThanOrEqual(3);                 // hooguit 3 zagerijen tegelijk te horen
    expect(r.maxConc).toBeGreaterThanOrEqual(2);              // maar wel meer dan één
    expect(r.maxPuppets).toBeLessThanOrEqual(16);
    expect(r.upMs).toBeLessThan(2);                           // rekenwerk per frame (ms), ook in software-WebGL
    expect(lv.rms).toBeGreaterThan(0.002);
    // camera ver weg van alle zagerijen: geen zagers, geen zaagbokken, geen geluid
    await page.evaluate(() => { const c = VE.view.cam, hq = VE.game.hq; c.focus(hq.cx > VE.N / 2 ? hq.cx - 40 : hq.cx + 40, hq.cz); c.tdist = c.dist = 12; });
    await page.waitForTimeout(800);
    const away = await page.evaluate(async () => { const s0 = VE.game._saw.stats.strokes, c0 = window.__rec.calls.length; await new Promise(r => setTimeout(r, 2500));
      return { stats: VE.game._saw.stats, calls: window.__rec.calls.length - c0, strokes: VE.game._saw.stats.strokes - s0, sawing: window.__mills.filter(b => b.working).length }; });
    console.log('weg:', JSON.stringify(away));
    expect(away.stats.drawn).toBe(0);
    expect(away.stats.puppets).toBe(0);
    expect(away.calls).toBe(0);
    await page.evaluate(() => { const c = VE.view.cam, hq = VE.game.hq; c.focus(hq.cx, hq.cz); c.tdist = c.dist = 13; });
    await page.waitForTimeout(700);
    await page.screenshot({ path: 'tests/screenshots/' + info.project.name + '/zagerij-10.png' });
    checkErrors(errors, info);
  });
});
