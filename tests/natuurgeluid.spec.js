// © 2026 Brakeco Games
// Natuurgeluid (js/audio.js): water is alleen te horen als je heel dichtbij water kijkt; vogels zingen per soort
// (roodborst, pimpelmees, merel, houtduif) en dieren in beeld maken geluid (ree, zwijn, vos, eekhoorn, konijn).
const { test, expect } = require('@playwright/test');
const { trackErrors, openGame, startNewVillage } = require('./helpers');

test.describe('natuurgeluid', () => {
  test.beforeEach(async ({ page }) => {
    page.__errors = trackErrors(page);
    await openGame(page);
    await startNewVillage(page);
    await page.waitForFunction(() => VE.audio.ctx && VE.audio.ctx.state === 'running' && VE.audio.waterG);
  });

  test('water: stil op normale zoom en ver van water, alleen hoorbaar heel dichtbij', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const A = VE.audio, g = VE.game, w = g.world, N = VE.N;
      // een watertegel en een tegel ver van water zoeken
      let wet = null, dry = null;
      for (let j = 6; j < N - 6 && (!wet || !dry); j++) for (let i = 6; i < N - 6; i++) {
        const k = j * N + i;
        if (!wet && w.type[k] === 1) wet = [i + 0.5, j + 0.5];
        if (!dry) { let ok = true; for (let b = j - 6; b <= j + 6 && ok; b++) for (let a = i - 6; a <= i + 6; a++) { const kk = b * N + a; if (w.type[kk] === 1 || (w.stream && w.stream[kk])) { ok = false; break; } } if (ok) dry = [i + 0.5, j + 0.5]; }
      }
      const at = async (p, ld) => {
        // main.js zet lx/lz/ld elk frame vanuit de camera: hier vastzetten op een plek en zoom
        for (const [key, v] of [['lx', p[0]], ['lz', p[1]], ['ld', ld]]) Object.defineProperty(A, key, { configurable: true, get: () => v, set() {} });
        A.waterT = 0; A.waterTick(A.ctx.currentTime);
        return { level: A.waterLevel, dist: A.waterDist };
      };
      const out = {
        wetNear: await at(wet, 7), wetMid: await at(wet, 11), wetDefault: await at(wet, 17), wetFar: await at(wet, 35),
        dryNear: await at(dry, 7),
        mix: [A.waterMix(6.5, 0), A.waterMix(13, 0), A.waterMix(7, 4), A.waterMix(7, 1.5)]
      };
      // echt geluid: dichtbij water ingezoomd stijgt de gain van waterG naar het doel, ver weg zakt hij naar 0
      await at(wet, 7); await new Promise(r => setTimeout(r, 1800)); out.gainNear = A.waterG.gain.value;
      await at(dry, 7); await new Promise(r => setTimeout(r, 2400)); out.gainDry = A.waterG.gain.value;
      for (const key of ['lx', 'lz', 'ld']) { delete A[key]; A[key] = 20; }
      return out;
    });
    console.log('water:', JSON.stringify(r));
    expect(r.wetNear.dist).toBe(0);
    expect(r.wetNear.level).toBeGreaterThan(0.9);          // heel dichtbij: vol
    expect(r.wetMid.level).toBeGreaterThan(0);              // iets verder: zachter
    expect(r.wetMid.level).toBeLessThan(r.wetNear.level);
    expect(r.wetDefault.level).toBe(0);                     // normale zoom (17): geen water
    expect(r.wetFar.level).toBe(0);
    expect(r.dryNear.level).toBe(0);                        // ingezoomd maar geen water in de buurt: stil
    expect(r.mix[0]).toBe(1); expect(r.mix[1]).toBe(0); expect(r.mix[2]).toBe(0);
    expect(r.mix[3]).toBeGreaterThan(0.3);
    expect(r.gainNear).toBeGreaterThan(0.85);
    expect(r.gainDry).toBeLessThan(0.05);
    expect(page.__errors).toEqual([]);
  });

  test('vogels en dieren: zang per soort, licht en netjes gestopt, diergeluiden bij dieren in beeld', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const A = VE.audio, c = A.ctx;
      const bufs = A.bufs; A.bufs = {};                  // de procedurele reserve (de opnames: tests/opnames.spec.js)
      const nodes = [], names = ['createOscillator', 'createGain', 'createBiquadFilter', 'createBufferSource'];
      const protos = [OscillatorNode.prototype, AudioBufferSourceNode.prototype], keep = protos.map(S => [S.start, S.stop]);
      const spy = () => {
        nodes.length = 0;
        for (const n of names) c[n] = function () { const x = BaseAudioContext.prototype[n].call(c); x.__id = nodes.length; nodes.push({ kind: n, x, start: null, stop: null }); return x; };
        protos.forEach((S, i) => {
          S.start = function (t) { if (this.__id !== undefined) nodes[this.__id].start = t || c.currentTime; return keep[i][0].apply(this, arguments); };
          S.stop = function (t) { if (this.__id !== undefined) nodes[this.__id].stop = t; return keep[i][1].apply(this, arguments); };
        });
      };
      const unspy = () => { for (const n of names) delete c[n]; protos.forEach((S, i) => { S.start = keep[i][0]; S.stop = keep[i][1]; }); };
      const songs = {};
      for (const kind of ['bird', 'tit', 'blackbird', 'pigeon']) {
        spy(); const t0 = c.currentTime; let len;
        try { len = A.song(kind, 0.03, t0); } finally { unspy(); }
        const osc = nodes.filter(o => o.kind === 'createOscillator');
        songs[kind] = { len, nodes: nodes.length, sources: osc.length, stopped: osc.every(o => o.stop !== null && o.stop <= t0 + len + 0.06) };
      }
      // diergeluiden via play(): zelfde afstandsdemping, eigen minGap
      const an = {};
      for (const n of ['bark', 'grunt', 'yelp', 'chatter', 'hop']) {
        spy(); A.last[n] = 0;
        try { A.play(n, A.lx, A.lz, { big: false }); A.play(n, A.lx, A.lz, {}); } finally { unspy(); }
        const src = nodes.filter(o => o.start !== null);
        an[n] = { nodes: nodes.length, sources: src.length, stopped: src.every(o => o.stop !== null) };
      }
      // ver weg: geen geluid
      spy(); A.last.grunt = 0; try { A.play('grunt', A.lx + 80, A.lz + 80, {}); } finally { unspy(); }
      const farNodes = nodes.length;
      // birdTick / animalTick met echte dieren uit het spel
      const wl = VE.game.wild, bird = wl.list.find(a => !a.dead && (a.key === 'bird' || a.key === 'tit' || a.key === 'blackbird'));
      const beast = wl.list.find(a => !a.dead && a.key === 'boar') || wl.list.find(a => !a.dead && (a.key === 'roe' || a.key === 'deer'));
      const res = { songs, an, farNodes, sung: [], heard: [] };
      if (bird) {
        A.lx = bird.x; A.lz = bird.z; A.ld = 9;
        for (let i = 0; i < 12; i++) { A.birdT = 0; A.lastSong = null; A.birdTick(c.currentTime); res.sung.push(A.lastSong); }
        res.birdKey = bird.key;
      }
      if (beast) {
        A.lx = beast.x; A.lz = beast.z; A.ld = 9; const st = beast.state; beast.state = 'alert';
        for (let i = 0; i < 12; i++) { A.animT = 0; A.last = {}; A.lastAnimal = null; A.animalTick(c.currentTime); res.heard.push(A.lastAnimal); }
        A.ld = 40; A.animT = 0; A.lastAnimal = null; A.animalTick(c.currentTime); res.farZoom = A.lastAnimal;
        beast.state = st; res.beastKey = beast.key;
      }
      A.bufs = bufs;
      return res;
    });
    console.log('natuur:', JSON.stringify(r));
    for (const k of ['bird', 'tit', 'blackbird', 'pigeon']) {
      const s = r.songs[k];
      expect(s.len).toBeGreaterThan(0.2); expect(s.len).toBeLessThan(3.5);
      expect(s.nodes).toBeLessThanOrEqual(4);          // één oscillator + gain (+ vibrato)
      expect(s.stopped).toBe(true);
    }
    for (const k of ['bark', 'grunt', 'yelp', 'chatter', 'hop']) {
      const a = r.an[k];
      expect(a.sources).toBeGreaterThan(0);
      expect(a.nodes).toBeLessThanOrEqual(20);          // tweede aanroep valt weg door de minGap (knor: max. 4 × 5 nodes)
      expect(a.stopped).toBe(true);
    }
    expect(r.farNodes).toBe(0);
    if (r.birdKey) expect(r.sung).toContain(r.birdKey);  // de vogel in beeld zingt zijn eigen lied
    if (r.beastKey) {
      expect(r.heard.filter(Boolean).length).toBeGreaterThan(0);
      expect(r.farZoom).toBe(null);                       // ver uitgezoomd: geen diergeluiden
    }
    expect(page.__errors).toEqual([]);
  });
});
