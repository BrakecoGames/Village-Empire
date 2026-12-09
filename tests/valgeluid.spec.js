// © 2026 Brakeco Games
// Valgeluid van een omgehakte boom ('fall' in js/audio.js): kraken, zwiepen en een klap op het moment dat de
// kroon de grond raakt (VE.fallImpactTime, dezelfde valparameters als Nature.update in js/world.js).
// Controleert: het geluid start, de klap valt op het berekende moment (ook in de echte valanimatie), hooguit
// 12 nodes tegelijk, alle bronnen stoppen netjes, de minGap van 0,4 s, afstandsdemping en de balans met de fanfare.
const { test, expect } = require('@playwright/test');
const { trackErrors, openGame, startNewVillage } = require('./helpers');

test.describe('valgeluid van een boom', () => {
  test.beforeEach(async ({ page }) => {
    page.__errors = trackErrors(page);
    await openGame(page);
    await startNewVillage(page);
    await page.waitForFunction(() => VE.audio.ctx && VE.audio.ctx.state === 'running' && VE.audio.noiseBuf);
  });

  test('drie fases: start meteen, klap op het berekende moment, hooguit 12 nodes tegelijk, alles stopt', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const A = VE.audio, c = A.ctx, AT = 1.05;
      const play = A.play; A.play = () => {};                     // even geen andere effecten uit het dorp
      const an = c.createAnalyser(); an.fftSize = 1024; A.sfx.connect(an);
      const nodes = [], edges = [], names = ['createOscillator', 'createGain', 'createBiquadFilter', 'createBufferSource'];
      for (const n of names) c[n] = function () { const x = BaseAudioContext.prototype[n].call(c); x.__id = nodes.length; nodes.push({ kind: n, x, start: null, stop: null, ended: false }); return x; };
      const P = AudioNode.prototype, conn = P.connect, protos = [OscillatorNode.prototype, AudioBufferSourceNode.prototype], keep = protos.map(S => [S.start, S.stop]);
      P.connect = function (d) { if (this.__id !== undefined) edges.push([this.__id, d && d.__id]); return conn.apply(this, arguments); };
      protos.forEach((S, i) => {
        const [st, sp] = keep[i];
        S.start = function (t) { if (this.__id !== undefined) { const o = nodes[this.__id]; o.start = t || c.currentTime; this.addEventListener('ended', () => { o.ended = true; }); } return st.apply(this, arguments); };
        S.stop = function (t) { if (this.__id !== undefined) nodes[this.__id].stop = t; return sp.apply(this, arguments); };
      });
      const t0 = c.currentTime;
      try { A.fallSynth(t0, 1, { at: AT, sc: 1 }); } finally { for (const n of names) delete c[n]; P.connect = conn; protos.forEach((S, i) => { S.start = keep[i][0]; S.stop = keep[i][1]; }); }
      // geluidsniveau volgen (RMS van ~23 ms) tot alles klaar is
      const d = new Float32Array(an.fftSize), lv = [];
      await new Promise(res => { const iv = setInterval(() => {
        an.getFloatTimeDomainData(d); let s = 0; for (const x of d) s += x * x;
        lv.push([c.currentTime - t0 - an.fftSize / c.sampleRate / 2, Math.sqrt(s / d.length)]);
        if (c.currentTime > t0 + 2.4) { clearInterval(iv); res(); }
      }, 12); });
      A.sfx.disconnect(an); A.play = play;
      // actief interval van elke node: van de vroegste start tot de laatste stop van de bronnen die erin uitkomen
      const src = nodes.filter(o => o.start !== null), iv = nodes.map(() => [Infinity, -Infinity]);
      for (const s of src) {
        const seen = new Set([s.x.__id]), todo = [s.x.__id];
        while (todo.length) { const id = todo.pop(); const v = iv[id]; v[0] = Math.min(v[0], s.start); v[1] = Math.max(v[1], s.stop); for (const [a, b] of edges) if (a === id && b !== undefined && !seen.has(b)) { seen.add(b); todo.push(b); } }
      }
      let maxConc = 0;
      for (let t = t0; t < t0 + 3; t += 0.005) maxConc = Math.max(maxConc, iv.filter(v => v[0] <= t && t < v[1]).length);
      const sines = nodes.filter(o => o.kind === 'createOscillator' && o.x.type === 'sine');
      const loud = lv.filter(v => v[0] > 0.2).reduce((m, v) => v[1] > m[1] ? v : m, [0, 0]);
      const early = Math.max(...lv.filter(v => v[0] < 0.6).map(v => v[1]));
      return {
        AT, total: nodes.length, maxConc, sources: src.length, allStopped: src.every(o => o.stop !== null), allEnded: src.every(o => o.ended),
        lastStop: Math.max(...src.map(o => o.stop)) - t0, firstStart: Math.min(...src.map(o => o.start)) - t0,
        klap: sines.map(o => o.start - t0), loudAt: loud[0], loud: loud[1], early, tail: lv.filter(v => v[0] > 2.0).reduce((m, v) => Math.max(m, v[1]), 0)
      };
    });
    console.log('fall:', JSON.stringify(r));
    expect(r.firstStart).toBeLessThan(0.01);                  // het kraken begint meteen
    expect(r.early).toBeGreaterThan(0.003);                   // en is te horen
    expect(r.klap).toHaveLength(1);                           // één dreun (sinus) ...
    expect(Math.abs(r.klap[0] - r.AT)).toBeLessThan(0.002);  // ... precies op het berekende moment
    expect(Math.abs(r.loudAt - r.AT)).toBeLessThan(0.12);     // het luidste moment is de klap
    expect(r.sources).toBe(7);                               // 4 ruisbronnen, 2 golven voor de kreun, 1 dreun
    expect(r.maxConc).toBeLessThanOrEqual(12);
    expect(r.allStopped).toBe(true);
    expect(r.lastStop).toBeLessThan(r.AT + 0.7);              // geritsel 0,3-0,5 s na de klap, dan stil
    expect(r.allEnded).toBe(true);                            // alle bronnen zijn echt gestopt
    expect(r.tail).toBeLessThan(0.002);
    expect(page.__errors).toEqual([]);
  });

  test('omhakken: valgeluid met de klap synchroon met de valanimatie, geen losse thud meer', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const g = VE.game, nat = g.nature;
      g.speed = 1;
      const t = nat.trees.find(x => !x.dead && !x.falling && !x.reserved && x.growth >= 1);
      const fx = [], emit = VE.bus.emit;
      VE.bus.emit = function (n, e) { if (n === 'sfx') fx.push(Object.assign({}, e)); return emit.apply(this, arguments); };
      let steps = 0, hit = -1;
      const upd = nat.update;
      nat.update = function () { const r = upd.apply(this, arguments); if (t.falling && hit < 0) { steps++; if (t.thud) hit = steps; } return r; };
      const s = { x: t.x + 1, z: t.z, mode: 'work' }, b = { alive: true, worker: s };
      try {
        g.k_felled(s, b, t);
        await new Promise(res => { const iv = setInterval(() => { if (hit > 0 || t.landed) { clearInterval(iv); res(); } }, 20); });
      } finally { VE.bus.emit = emit; nat.update = upd; }
      return { fx, hit, at: (fx.find(e => e.n === 'fall') || {}).at, sc: t.sc, tick: VE.TICK, calc: VE.fallImpactTime(t.fallMax) };
    });
    console.log('omhakken:', JSON.stringify({ hit: r.hit, at: r.at, calc: r.calc }));
    const falls = r.fx.filter(e => e.n === 'fall');
    expect(falls).toHaveLength(1);
    expect(falls[0].sc).toBeCloseTo(r.sc, 5);
    expect(r.fx.filter(e => e.n === 'thud' || e.n === 'creak')).toHaveLength(0);
    expect(r.hit).toBeGreaterThan(0);
    expect(Math.abs(r.hit * r.tick - r.at)).toBeLessThan(r.tick * 0.5);   // klap in het geluid = klap in het beeld
    expect(page.__errors).toEqual([]);
  });

  test('minGap 0,4 s, afstandsdemping, variatie en niet harder dan de fanfare', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const A = VE.audio, c = A.ctx, calls = [], fall = A.fall;
      const wait = s => new Promise(res => { const t = c.currentTime + s; const iv = setInterval(() => { if (c.currentTime >= t) { clearInterval(iv); res(); } }, 10); });
      A.fall = function (t0, vol, o) { calls.push({ t: c.currentTime, vol, o }); };
      A.last.fall = 0;
      A.play('fall', A.lx, A.lz, { at: 1, sc: 1 });
      await wait(0.15);
      A.play('fall', A.lx, A.lz, { at: 1, sc: 1 });              // te snel: genegeerd
      const afterTwo = calls.length;
      await wait(0.3);
      A.play('fall', A.lx, A.lz, { at: 1, sc: 1 });              // 0,45 s na de eerste: speelt
      const afterThree = calls.length;
      await wait(0.45);
      A.play('fall', A.lx + A.ld * 0.5 + 3, A.lz, { at: 1 });    // verder weg: zachter
      await wait(0.45);
      A.play('fall', A.lx + 500, A.lz, { at: 1 });               // heel ver weg: niets
      const vols = calls.map(x => x.vol);
      A.fall = fall;
      // balans: luidste moment (RMS) van het valgeluid (dichtbij, grote boom) tegen de fanfare en het hakken
      const play = A.play; A.play = () => {};
      // luidheid: K-gewogen RMS over ~45 ms (zoals LUFS: hoogdoorlaat 38 Hz + hoge shelf +4 dB), zodat sub-bas eerlijk meetelt
      const kh = c.createBiquadFilter(); kh.type = 'highpass'; kh.frequency.value = 38; kh.Q.value = 0.5;
      const ks = c.createBiquadFilter(); ks.type = 'highshelf'; ks.frequency.value = 1680; ks.gain.value = 4;
      const an = c.createAnalyser(); an.fftSize = 2048; A.sfx.connect(kh); kh.connect(ks); ks.connect(an);
      const d = new Float32Array(an.fftSize);
      const peak = async (fn, ms) => { await wait(0.8); fn(); let pk = 0; const t0 = performance.now(); await new Promise(res => { const iv = setInterval(() => { an.getFloatTimeDomainData(d); let q = 0; for (const x of d) q += x * x; pk = Math.max(pk, Math.sqrt(q / d.length)); if (performance.now() - t0 > ms) { clearInterval(iv); res(); } }, 15); }); return pk; };
      let fallPk = 0;
      const bufs = A.bufs; A.bufs = {};                           // procedurele reserve (de opnames: tests/opnames.spec.js)
      try { for (let k = 0; k < 3; k++) fallPk = Math.max(fallPk, await peak(() => A.fall(c.currentTime, 1, { at: 1, sc: 1.2 }), 1800)); } finally { A.bufs = bufs; }
      A.play = play;
      A.bufs = {};
      const fan = await peak(() => { A.last.fanfare = 0; A.play('fanfare'); }, 1400);
      const chop = await peak(() => { A.last.chop = 0; A.play('chop', A.lx, A.lz); }, 400);
      A.bufs = bufs;
      // variatie: toonhoogte van de klap verschilt per val
      const freqs = [];
      const mk = c.createOscillator;
      c.createOscillator = function () { const o = mk.call(c); const set = o.frequency.setValueAtTime.bind(o.frequency); o.frequency.setValueAtTime = (v, t) => { if (o.type === 'sine') freqs.push(v); return set(v, t); }; return o; };
      const mute = c.createGain(); mute.gain.value = 0; mute.connect(c.destination);
      const sfx = A.sfx; A.sfx = mute;
      try { for (let k = 0; k < 6; k++) A.fallSynth(c.currentTime, 1, { at: 1, sc: 1 }); } finally { A.sfx = sfx; delete c.createOscillator; }
      A.sfx.disconnect(kh);
      return { afterTwo, afterThree, n: calls.length, vols, fallPk, fan, chop, freqs };
    });
    console.log('balans:', JSON.stringify({ vols: r.vols, fallPk: r.fallPk, fan: r.fan, chop: r.chop, freqs: r.freqs }));
    expect(r.afterTwo).toBe(1);
    expect(r.afterThree).toBe(2);
    expect(r.n).toBe(3);                                       // de heel verre val speelt niet
    expect(r.vols[2]).toBeLessThan(r.vols[0]);                 // afstand dempt
    expect(r.fallPk).toBeGreaterThan(r.chop * 0.6);            // voelbaar ...
    expect(r.fallPk).toBeLessThan(r.fan);                      // ... maar niet harder dan de fanfare
    const f = r.freqs.filter(x => x > 40);                     // beginfrequenties van de dreun (~70 Hz)
    expect(Math.max(...f) / Math.min(...f)).toBeGreaterThan(1.05);
    expect(page.__errors).toEqual([]);
  });
});
