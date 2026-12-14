// © 2026 Brakeco Games
// Pig Farm en Butcher (updatePigs in js/sim.js, beeld en geluid js/pigfarm-fx.js, waarden VE.PIGS in js/config.js):
// - hele keten met echte werkers en dragers: graan → varkens → vlees → voedselvoorraad;
// - zonder graan staat de boerderij stil (geen groei, geen biggen); nooit meer varkens dan in het hok passen;
// - 2 graan per varken, 3 vlees per varken; opslaan en laden bewaart de varkens;
// - elk varken in de simulatie is in beeld een varken, en het blijft binnen het hek;
// - varkens- en zaaggeluid: dichtbij hoorbaar, geleidelijk zachter, ver weg niets, 'geluid uit' stil, hooguit 2 / 3 tegelijk;
// - 12 boerderijen en 8 zagerijen tegelijk: weinig rekenwerk, 3 draw calls voor alle varkens;
// - de AI bouwt en gebruikt beide gebouwen;
// - geen consolefouten.
const { test, expect } = require('@playwright/test');
const { trackErrors, checkErrors, openGame, startNewVillage } = require('./helpers');

async function setup(page) {
  await openGame(page);
  await startNewVillage(page);
  await page.waitForFunction(() => VE.audio.ctx && VE.audio.ctx.state === 'running' && VE.game._pigs && VE.modelSource.pigfarm === 'glb' && VE.modelSource.butcher === 'glb');
  await page.evaluate(() => {
    const g = VE.game; g.world.owned.fill(1); g.rank = 1;
    window.__spot = (type, near, any, gap) => {
      const N = VE.N; let best = null, bd = 1e9;
      for (let j = 1; j < N - 2; j++) for (let i = 1; i < N - 2; i++) {
        const d = Math.hypot(i + 0.5 - near.cx, j + 0.5 - near.cz);
        if (d < 2.6 || d >= bd || (!any && g.world.type[j * N + i] !== 0)) continue;
        if (gap && g.buildings.some(b => Math.hypot(b.cx - i - 0.5, b.cz - j - 0.5) < gap)) continue;   // loopruimte ertussen
        if (g.canPlace(type, i, j, true).ok && (any || g.routeToStore((j + (VE.DEFS[type].size || 1)) * N + i + (VE.DEFS[type].size > 1 ? 1 : 0)))) { best = [i, j]; bd = d; }
      }
      return best && g.placeBuilding(type, best[0], best[1], true);
    };
    window.__store = (what, n) => { g.hq.store[what] = n; g.sd = true; };
    window.__run = sec => { const n = Math.round(sec / VE.TICK); for (let i = 0; i < n; i++) g.tick(); };
  });
}

test.describe('Pig Farm en Butcher', () => {
  test('de hele keten: graan → varkens → vlees → voedselvoorraad, en stil zonder graan', async ({ page }) => {
    test.setTimeout(300_000);
    const errors = trackErrors(page);
    await setup(page);
    const r = await page.evaluate(() => {
      const g = VE.game, P = VE.PIGS, out = {};
      const wh = window.__spot('warehouse', g.hq); for (const k of VE.RES_ORDER) wh.accept[k] = true;
      const pf = window.__spot('pigfarm', g.hq), bu = window.__spot('butcher', pf);
      window.__pf = pf; window.__bu = bu;
      // 1. geen graan: niets groeit, niets wordt geboren
      for (const b of g.buildings) for (const o of [b.store, b.output, b.input]) if (o) delete o.grain;
      window.__run(120);
      out.dry = { pigs: pf.pigs ? pf.pigs.length : 0, status: pf.status, working: pf.working, meat: g.stats.produced.meat || 0, worker: !!pf.worker };
      // 2. graanboerderij erbij: de keten komt op gang (eten op peil houden, zodat niemand omkomt van de honger)
      const fa = window.__spot('farm', g.hq); out.farm = !!fa;
      const seen = []; let max = 0, t = 0;
      const m0 = g.avail('meat');
      for (; t < 900 || (t < 2400 && (g.stats.produced.meat || 0) < 15); t += 10) { window.__store('bread', 30); window.__run(10); max = Math.max(max, g.penCount(pf)); if (t % 100 === 0) seen.push([t, g.penCount(pf), g.stats.produced.pig || 0, g.stats.produced.meat || 0, bu.status, JSON.stringify([bu.input, bu.output, g.avail('pig'), g.settlers.length, g.settlers.filter(s => s.role === 'carrier' && s.mode === 'idle').length])]); }
      out.run = { seen, max, pigs: g.stats.produced.pig || 0, meat: g.stats.produced.meat || 0, grain: g.stats.produced.grain || 0, stockMeat: g.avail('meat') - m0, food: g.foodSummary(), penMax: g.penMax(pf) };
      // 3. graan weg terwijl er biggen zijn: de groei stopt, en gaat later verder waar hij was
      fa.alive = false; g.nature.fields.forEach(f => { f.owner = null; });
      const strip = () => { for (const b of g.buildings) for (const o of [b.store, b.output, b.input]) if (o) delete o.grain; for (const s of g.settlers) if (s.carry && (s.carry === 'grain' || s.carry.r === 'grain')) s.carry = null; pf.fodder = Math.min(pf.fodder, 0); g.sd = true; };
      if (!pf.pigs.some(p => p.gr < 1)) pf.pigs.push({ n: ++pf.pigN, gr: 0.3 });
      // graan dat een drager al in handen heeft wordt nog bezorgd: eerst laten aankomen, dan pas meten
      strip(); let late = 0;
      for (let i = 0; i < 600 && g.settlers.some(s => s.task && s.task.res === 'grain'); i++) { window.__run(0.1); late += pf.input.grain || 0; strip(); }
      if (!pf.pigs.some(p => p.gr < 1)) pf.pigs.push({ n: ++pf.pigN, gr: 0.3 });
      window.__run(1); strip();
      const g0 = pf.pigs.map(p => p.gr), y0 = pf.pigs.find(p => p.gr < 1), n0 = pf.pigN; let got = 0; for (let i = 0; i < 60; i++) { strip(); window.__run(1); got += pf.input.grain || 0; }
      out.stop = { late, got, same: JSON.stringify(g0) === JSON.stringify(pf.pigs.map(p => p.gr)), born: pf.pigN - n0, status: pf.status, working: pf.working };
      const was = y0.gr; pf.input.grain = 4; window.__run(20);
      out.go = { more: y0.gr > was, working: pf.working };
      return out;
    });
    console.log('keten:', JSON.stringify(r));
    // de slager aan het werk, van dichtbij
    await page.evaluate(() => { const b = window.__bu, g = VE.game, c = VE.view.cam; b.input.pig = 2; b.output = {}; window.__pf.input.grain = 4; window.__run(3); document.querySelectorAll('.toast').forEach(t => t.remove()); c.focus(b.cx, b.cz); c.tdist = c.dist = 6.5; c.yaw = c.tyaw = Math.PI / 4; });
    await page.waitForTimeout(2500);
    await page.screenshot({ path: 'tests/screenshots/slager-' + test.info().project.name + '.png' });
    const pup = await page.evaluate(() => VE.game._pigs.puppets.map(p => p.role));
    expect(pup).toContain('butcher');
    expect(r.dry.worker).toBe(true);
    expect(r.dry.pigs).toBe(2);                         // alleen het fokpaar
    expect(r.dry.working).toBe(false);
    expect(r.dry.status).toContain('Waiting for grain');
    expect(r.run.pigs).toBeGreaterThanOrEqual(5);      // ruim land (70 graan): ~25; graanboerderij met maar 2 akkers (13 graan): 5
    expect(r.run.meat).toBeGreaterThan(12);
    expect(r.run.meat % 3).toBe(0);
    expect(r.run.max).toBeGreaterThan(2);
    expect(r.run.max).toBeLessThanOrEqual(r.run.penMax);
    expect(r.run.stockMeat).toBeGreaterThan(0);         // vlees ligt bij het voedsel
    expect(r.stop.same).toBe(true);
    expect(r.stop.born).toBe(0);
    expect(r.stop.working).toBe(false);
    expect(r.go.working).toBe(true);
    expect(r.go.more).toBe(true);
    checkErrors(errors, test.info());
  });

  test('verhouding, hok vol, opslaan en laden, uitleg in het paneel', async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    await setup(page);
    const r = await page.evaluate(() => {
      const g = VE.game, P = VE.PIGS, out = {};
      const pf = window.__spot('pigfarm', g.hq); window.__pf = pf;
      window.__store('bread', 60); window.__run(40);
      // los van dragers: zelf voeren, varkens meteen weghalen, graan en varkens tellen
      let used = 0, taken = 0; const start = (pf.pigs || []).length;
      pf.worker.food = 1;
      for (let t = 0; t < 1200; t += 0.5) {
        pf.worker.food = 1; const g0 = pf.input.grain || 0; pf.input.grain = 4;
        window.__run(0.5); used += 4 - pf.input.grain;
        if (pf.output.pig > 0) { taken += pf.output.pig; pf.output.pig = 0; g.sd = true; }
      }
      out.rate = { used, taken, perPig: used / taken, every: 1200 / taken };
      // niemand haalt ze op: het hok loopt vol en eet dan niets meer
      for (const b of g.buildings) if (b.accept) b.accept.pig = false;
      for (let t = 0; t < 400; t += 1) { pf.worker.food = 1; pf.input.grain = 4; window.__run(1); }
      out.full = { n: g.penCount(pf), max: g.penMax(pf), ready: pf.output.pig, status: pf.status, grain: pf.input.grain };
      pf.output.pig = 0; pf.pigs.push({ n: ++pf.pigN, gr: 0.4 }); pf.fodder = 0.5;
      const save = JSON.parse(JSON.stringify(g.serialize()));
      out.before = { pigs: pf.pigs.map(p => [p.n, +p.gr.toFixed(3)]), fodder: pf.fodder };
      window.__save = save;
      g.sd = true; VE.ui.select(pf); out.panel = document.getElementById('infoPanel').innerText;
      return out;
    });
    console.log('verhouding:', JSON.stringify(r));
    expect(r.rate.perPig).toBeGreaterThan(1.8); expect(r.rate.perPig).toBeLessThan(2.3);
    expect(r.rate.every).toBeGreaterThan(18); expect(r.rate.every).toBeLessThan(36);
    expect(r.full.n).toBe(r.full.max);
    expect(r.full.status).toContain('Pen is full');
    expect(r.full.grain).toBe(4);
    expect(r.panel).toContain('Pigs'); expect(r.panel).toContain('next pig');
    // laden: varkens, voer en volgnummers terug; een save van vóór de varkens laadt gewoon
    const l = await page.evaluate(() => {
      const mk = sv => { const g = new VE.Game(new THREE.Scene()); g.init(sv); return g; };
      const g2 = mk(window.__save), b = g2.buildings.find(x => x.type === 'pigfarm');
      const old = JSON.parse(JSON.stringify(window.__save)); old.buildings = old.buildings.filter(x => x.t !== 'pigfarm');
      const g3 = mk(old);
      const snap = JSON.parse(JSON.stringify(g2.snapshot(true))), g4 = mk(snap), c = g4.buildings.find(x => x.type === 'pigfarm');
      const out = { pigs: b.pigs.map(p => [p.n, p.gr]), fodder: b.fodder, n: b.pigN, old: g3.buildings.length, same: g4.stateHash() === g2.stateHash(), snapPigs: c.pigs.length };
      for (let i = 0; i < 200; i++) { g2.tick(); g4.tick(); }
      out.later = g4.stateHash() === g2.stateHash();
      VE.game.cur = VE.game.me; return out;
    });
    console.log('laden:', JSON.stringify(l));
    expect(l.pigs).toEqual(r.before.pigs); expect(l.fodder).toBe(r.before.fodder);
    expect(l.n).toBe(Math.max(...r.before.pigs.map(p => p[0])));
    expect(l.old).toBeGreaterThan(1); expect(l.same).toBe(true); expect(l.later).toBe(true);
    checkErrors(errors, test.info());
  });

  test('geluid alleen dichtbij, hooguit 2 / 3 tegelijk, geluid uit; veel boerderijen en zagerijen blijven licht', async ({ page }, info) => {
    test.setTimeout(300_000);
    const errors = trackErrors(page);
    await setup(page);
    const placed = await page.evaluate(() => {
      const g = VE.game, A = VE.audio, pf = [], sm = [];
      A.play = () => {};                                                       // alleen varkens en zagen meten
      // ontbreken de opnames nog, dan een zelfgemaakte lus in hun plaats (zelfde weg door de code)
      const c = A.ctx, fake = (sec, per) => { const b = c.createBuffer(1, c.sampleRate * sec, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() - 0.5) * (0.5 + 0.5 * Math.sin(i / c.sampleRate / per * 2 * Math.PI)); return b; };
      window.__real = { pig: A.hasLoop('pigfarm'), saw: A.hasLoop('sawmill') };
      if (!window.__real.pig) A.bufs.pig_farm = fake(6, 2);
      if (!window.__real.saw) { A.bufs.sawmill_saw = fake(6, 0.8); A.sawPeriod = A.strokePeriod(A.bufs.sawmill_saw); }
      window.__period = A.sawPeriod;
      g.maxPop = 200; for (let n = 0; n < 30; n++) g.spawnSettler();
      for (let n = 0; n < 12; n++) { const b = window.__spot('pigfarm', g.hq, true, 3); if (!b) break; pf.push(b); }
      for (let n = 0; n < 8; n++) { const b = window.__spot('sawmill', g.hq, true, 2.3); if (!b) break; sm.push(b); }
      for (const b of pf) { b.input.grain = 6; b.pigs = []; b.pigN = 0; b.fodder = 1; b.breedT = 0; for (let k = 0; k < 6; k++) b.pigs.push({ n: ++b.pigN, gr: [1, 1, 0.8, 0.5, 0.3, 0][k] }); }
      for (const b of sm) b.input.log = 6;
      window.__pf = pf; window.__sm = sm;
      const an = c.createAnalyser(); an.fftSize = 2048; A.sfx.connect(an);
      window.__level = ms => new Promise(res => { const d = new Float32Array(2048), L = [], t0 = performance.now(); const iv = setInterval(() => { an.getFloatTimeDomainData(d); let s = 0; for (const x of d) s += x * x; L.push(Math.sqrt(s / d.length)); if (performance.now() - t0 > ms) { clearInterval(iv); res(L.reduce((a, b) => a + b, 0) / L.length); } }, 40); });
      window.__held = k => [...A.held.values()].filter(v => v.kind === k);
      g.speed = 3;
      return [pf.length, sm.length];
    });
    expect(placed).toEqual([12, 8]);
    // werkers laten aankomen (spoelen), daarna weer stammen en graan klaarzetten
    const ready = await page.evaluate(() => {
      const g = VE.game, at = L => L.filter(b => b.worker && b.worker.mode === 'work' && b.worker.wstate === 'inside').length;
      for (let t = 0; t < 120 && (at(window.__sm) < 8 || at(window.__pf) < 12); t++) { window.__store('bread', 40); window.__run(1); }
      for (const b of window.__pf) b.input.grain = 6;
      return [at(window.__pf), at(window.__sm), g.settlers.length, g.settlers.map(s => s.mode + ":" + (s.wstate || "") + ":" + s.role).join(" ")];
    });
    console.log('werkers (boerderij, zagerij, dorpelingen):', JSON.stringify(ready));
    expect(ready[0]).toBeGreaterThanOrEqual(6); expect(ready[1]).toBeGreaterThanOrEqual(3);
    await page.evaluate(() => { VE.game.speed = 1; for (const b of window.__sm) b.input.log = 6; });
    const look = (what, dist, dx) => page.evaluate(([what, dist, dx]) => { const b = window[what][0], c = VE.view.cam; c.focus(b.cx + (dx || 0), b.cz); c.tdist = c.dist = dist; c.yaw = c.tyaw = Math.PI / 4; }, [what, dist, dx]);
    // tellen over de hele meting (het hoogste aantal): staat het beeld op een drukke testcomputer even > 1 s stil, dan dooft het geluid kort uit
    const measure = async () => { await page.waitForTimeout(2400); return page.evaluate(async () => {
      const m = { pigs: 0, saws: 0, vol: 0, off: [], rate: [] };
      const iv = setInterval(() => { const P = window.__held('pigfarm'), S = window.__held('sawmill');
        if (P.length >= m.pigs) { m.pigs = P.length; m.vol = Math.max(0, ...P.map(v => v.vol)); m.off = P.map(v => +(v.off || 0).toFixed(2)); }
        if (S.length >= m.saws) { m.saws = S.length; m.rate = S.map(v => v.rate); } }, 50);
      const lv = await window.__level(1200); clearInterval(iv); return { lv, ...m }; }); };
    // varkens
    await look('__pf', 6.5); const near = await measure();
    await page.screenshot({ path: 'tests/screenshots/varkens-dichtbij-' + info.project.name + '.png' });
    await look('__pf', 14); const mid = await measure();
    await look('__pf', 21); const far = await measure();
    console.log('varkens:', JSON.stringify({ near, mid, far }));
    expect(near.pigs).toBeGreaterThan(0); expect(near.pigs).toBeLessThanOrEqual(2);
    expect(near.vol).toBeGreaterThan(0.7);
    expect(mid.vol).toBeLessThan(near.vol * 0.6);
    expect(far.pigs).toBe(0); expect(far.saws).toBe(0); expect(far.lv).toBeLessThan(0.0005);
    // zonder varkens geen geluid
    await look('__pf', 6.5);
    const none = await page.evaluate(async () => { const keep = window.__pf.map(b => b.pigs); for (const b of window.__pf) { b.pigs = []; b.worker = b.worker; b._hold = true; } const up = VE.game.updatePigs; VE.game.updatePigs = () => {}; await new Promise(r => setTimeout(r, 2400)); const n = window.__held('pigfarm').map(v => { const b = window.__pf.find(x => x.id === v.id); return [v.id, b.pigs.length, b.output.pig || 0]; });
      // ook de volgroeide varkens die op een drager wachten weg: nu is het hok echt leeg
      for (const b of window.__pf) b.output.pig = 0;
      await new Promise(r => setTimeout(r, 2400)); const empty = window.__held('pigfarm').length; window.__pf.forEach((b, i) => { b.pigs = keep[i]; delete b._hold; }); VE.game.updatePigs = up; return { n, empty }; });
    console.log('leeg hok:', JSON.stringify(none));
    for (const [, , waiting] of none.n) expect(waiting).toBeGreaterThan(0);   // alleen nog geluid waar een varken op een drager wacht
    expect(none.empty).toBe(0);
    // zagerijen: dichtbij hoorbaar, hooguit 3 tegelijk, stil als er niet gezaagd wordt
    await look('__sm', 8); const saw = await measure();
    console.log('zagen:', JSON.stringify(saw), 'ritme opname', await page.evaluate(() => window.__period));
    expect(saw.saws).toBeGreaterThan(0); expect(saw.saws).toBeLessThanOrEqual(3); expect(saw.lv).toBeGreaterThan(0.001);
    for (const x of saw.rate) { expect(x).toBeGreaterThanOrEqual(0.8); expect(x).toBeLessThanOrEqual(1.3); }
    // geluid uit
    const mute = await page.evaluate(async () => { VE.audio.setSfx(false); await new Promise(r => setTimeout(r, 2400)); const r = { lv: await window.__level(600), n: VE.audio.held.size }; VE.audio.setSfx(true); return r; });
    expect(mute.lv).toBeLessThan(1e-5); expect(mute.n).toBe(0);
    const idle = await page.evaluate(async () => { for (const b of window.__sm) { b.input.log = 0; b.working = false; } const g = VE.game; const u = g.updateBuilding; g.updateBuilding = function (b, dt) { if (b.type === 'sawmill') return; return u.call(this, b, dt); }; await new Promise(r => setTimeout(r, 2400)); const n = window.__held('sawmill').length; g.updateBuilding = u; return n; });
    expect(idle).toBe(0);
    // snelheid: alle boerderijen in beeld
    const perf = await page.evaluate(async () => {
      const g = VE.game, f = g._pigs, hq = g.hq, c = VE.view.cam; c.focus(hq.cx, hq.cz); c.tdist = c.dist = 24;
      for (const b of window.__sm) b.input.log = 6;
      await new Promise(r => setTimeout(r, 800));
      let ms = 0, n = 0; const up = f.update; f.update = function (dt) { const t = performance.now(); up.call(this, dt); ms += performance.now() - t; n++; };
      let sim = 0; const t0 = performance.now(); for (let i = 0; i < 400; i++) { const t = performance.now(); for (const b of window.__pf) g.updatePigs(b, 0); sim += performance.now() - t; }
      await new Promise(r => setTimeout(r, 4000)); f.update = up;
      const L = VE.PigfarmFx.LAYOUT; let out = 0, tot = 0, match = true;
      for (const st of f.st.values()) if (st.b.type === 'pigfarm') { tot += st.pigs.length; if (st.pigs.length !== g.penCount(st.b)) match = false; for (const v of st.pigs) if (v.x < -0.75 || v.x > 0.22 || v.z < -0.2 || v.z > 0.75) out++; }
      return { ms: ms / n, n, simUs: sim / 400 * 1000, stats: f.stats, tot, out, match, meshes: [f.body, f.head, f.leg].filter(m => m.visible).length, src: VE.pigSource };
    });
    console.log('snelheid:', JSON.stringify(perf));
    await page.screenshot({ path: 'tests/screenshots/varkens-veel-' + info.project.name + '.png' });
    expect(perf.src).toBe('glb');
    expect(perf.stats.farms).toBe(12); expect(perf.tot).toBeGreaterThan(40); expect(perf.match).toBe(true);
    expect(perf.out).toBe(0);
    expect(perf.ms).toBeLessThan(3);
    checkErrors(errors, test.info());
  });

  test('AI-tegenstanders bouwen ook een Pig Farm en een Butcher en maken er vlees mee', async ({ page }) => {
    test.setTimeout(600_000);
    const errors = trackErrors(page);
    await openGame(page); await startNewVillage(page);
    const r = await page.evaluate(() => ['normal', 'hard'].map(lv => {
      const g = new VE.Game(VE.view.scene);
      g.init({ fresh: true, seed: 31011 + lv.length, setup: { start: 0, opponents: [{ level: lv }] } });
      const ai = g.players.find(p => p.kind === 'ai'), made = { pig: 0, meat: 0 }, pr = g.produce;
      g.produce = function (b, res, n) { if (b.owner === ai.id && (b.type === 'pigfarm' || b.type === 'butcher')) made[res] += n; return pr.call(this, b, res, n); };
      let first = 0, hungry = 0, m = 0;
      for (; m < 30; m++) {
        for (let i = 0; i < 1200; i++) g.tick();
        const has = t => g.buildings.some(b => b.alive && b.built && b.owner === ai.id && b.type === t);
        if (!first && has('pigfarm') && has('butcher')) first = m + 1;
        const f = g.as(ai.id, () => g.foodSummary()); hungry = Math.max(hungry, f.n ? f.hungry / f.n : 0);
        if (first && made.meat >= 9) break;
      }
      const n = {}; for (const b of g.buildings) if (b.alive && b.owner === ai.id) n[b.type] = (n[b.type] || 0) + 1;
      g.dispose(); return { lv, first, made, hungry, minutes: m + 1, n };
    }));
    console.log('AI:', JSON.stringify(r));
    for (const x of r) { expect(x.first, x.lv).toBeGreaterThan(0); expect(x.made.pig).toBeGreaterThan(0); expect(x.made.meat).toBeGreaterThan(0); expect(x.hungry).toBeLessThan(0.35); }
    checkErrors(errors, test.info());
  });
});
