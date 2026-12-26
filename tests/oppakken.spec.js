// Oppakken en neerleggen (js/handling.js, js/handling-fx.js): fasen, onderbreken, bewaren, behoud van goederen en geen sprong in beeld.
const { test, expect } = require('@playwright/test');
const { trackErrors, openGame, startNewVillage } = require('./helpers');

async function start(page) {
  await openGame(page); await startNewVillage(page); await page.evaluate(() => window.VE.glbAllReady);
  await page.evaluate(() => {
    const VE = window.VE; VE.game.speed = 0;
    const T = window.T = {
      mk(seed) { const g = new VE.Game(VE.view.scene); g.init({ fresh: true, seed: seed }); g.arriveT = 1e9; g.world.owned.fill(1); g.rank = 6; return g; },
      place(g, t, built = true) {
        const hq = g.hq;
        for (let r = 2; r < 26; r++) for (let j = hq.j - r; j <= hq.j + r; j++) for (let i = hq.i - r; i <= hq.i + r; i++) {
          if (Math.max(Math.abs(i - hq.i), Math.abs(j - hq.j)) !== r || !g.canPlace(t, i, j, true).ok || g.buildings.some(b => Math.abs(b.cx - i - .5) < 2.6 && Math.abs(b.cz - j - .5) < 2.6)) continue;
          const sz = VE.DEFS[t].size || 1; if (!g.pf.find(hq.doorK, (j + sz) * VE.N + i + (sz > 1 ? 1 : 0))) continue;
          return g.placeBuilding(t, i, j, built);
        }
      },
      /* alles wat er is: opslag, in- en uitvoer, geleverd materiaal, in handen of los voor iemands voeten, stammen op de grond */
      total(g) {
        const o = {}, add = (r, n) => { if (n) o[r] = (o[r] || 0) + n; };
        for (const b of g.buildings) { for (const m of [b.store, b.output, b.input, b.built ? null : b.delivered, b.up && b.up.delivered]) if (m) for (const r in m) add(r, m[r]);
          if (b.lumber) add('log', (b.lumber.tree && !b.lumber.tree.dead ? 2 : 0) + (b.lumber.long ? 2 : 0) + (b.lumber.pieces ? b.lumber.pieces.length : 0)); }
        for (const s of g.settlers) { const q = g.handGood(s); if (q) add(q[0], q[1]); }
        return o;
      },
      same(a, b) { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if ((a[k] || 0) !== (b[k] || 0)) return k + ': ' + (a[k] || 0) + ' -> ' + (b[k] || 0); return ''; },
      /* transportdorp: drie magazijnen met goederen, bouwplaatsen zonder bouwer (er wordt niets verbruikt) */
      depots(seed) {
        const g = T.mk(seed); g.updateBuilder = () => {}; g.hungerTick = () => {}; g.plankNet = () => {};
        const w = [0, 1, 2].map(() => T.place(g, 'warehouse'));
        while (g.settlers.length < 14) g.spawnSettler();
        for (const r of ['log', 'plank', 'stone', 'bread', 'fish', 'wine']) w[0].store[r] = 14; g.sd = true;
        for (const t of ['house', 'farm', 'bakery', 'quarry']) T.place(g, t, false);
        return { g, w };
      }
    };
  });
}

test.describe('Oppakken en neerleggen', () => {
  test('stapelplekken in de simulatie zijn gelijk aan de Blender-modellen', async ({ page }) => {
    await start(page);
    const r = await page.evaluate(() => { const VE = window.VE, bad = [], near = (a, b) => a && b && Math.abs(a[0] - b[0]) < 0.011 && Math.abs(a[2] - b[2]) < 0.011; let n = 0;
      for (const t in VE.DEFS) for (let l = 1; l <= 3; l++) { let m; try { m = VE.buildModel(t, l); } catch (e) { continue; } const chk = (nm, a, b) => { if (!a) return; n++; if (!near(a, b)) bad.push([t, l, nm, a, b]); };
        chk('pile', m.pile, VE.PILE_SPOT[t]); chk('rack', m.rack, VE.RACK_SPOT[t]); (m.inp || []).forEach((p, i) => chk('in' + i, p, (VE.IN_SPOT[t] || [])[i])); (m.racks || []).forEach((p, i) => chk('racks' + i, p, (VE.RACKS_SPOT[t] || [])[i]));
        if (VE.STORE_SLOTS[t]) (m.slots || []).forEach((p, i) => chk('slot' + i, p, VE.STORE_SLOTS[t][Math.min(l, VE.STORE_SLOTS[t].length) - 1][i])); }
      return { n, bad }; });
    expect(r.n).toBeGreaterThan(40); expect(r.bad).toEqual([]);
  });

  test('eerst oppakken, dan lopen: het goed wisselt precies bij de greep van eigenaar, en bij het neerzetten net zo', async ({ page }) => {
    const errors = trackErrors(page); await start(page);
    const r = await page.evaluate(() => { const VE = window.VE, out = [];
      for (const res of ['log', 'stone', 'bread', 'fish', 'plank']) {
        const { g, w } = window.T.depots(5); for (const b of g.buildings) if (!b.built) g.demolish(b);
        w[0].store = { [res]: 5 }; w[1].store = {}; g.dispatch = () => {}; g.sd = true;
        const s = g.settlers[0]; g.startTransport(s, res, w[0], w[1], null);
        const e = { res, up: 0, down: 0, moved: 0, bad: [], gripAt: 0, dropAt: 0 }; let px = s.x, pz = s.z;
        for (let i = 0; i < 4000 && s.task; i++) {
          const a = w[0].store[res] || 0, b = w[1].store[res] || 0, was = !!s.h, had = s.carry; px = s.x; pz = s.z; g.tick();
          const a2 = w[0].store[res] || 0, b2 = w[1].store[res] || 0;
          if (was && s.h && Math.hypot(s.x - px, s.z - pz) > 1e-6) e.moved++;
          if (s.h && s.h.k === 'up') e.up++; if (s.h && s.h.k === 'down') e.down++;
          if ((a2 < a) !== (!had && !!s.carry)) e.bad.push('greep ' + i); if ((b2 > b) !== (!!had && !s.carry)) e.bad.push('los ' + i);
          if (a2 < a) e.gripAt = s.h.t / s.h.d; if (b2 > b) { e.dropAt = s.h.t / s.h.d; }
          if (s.moving && s.carry && s.h) e.bad.push('loopt tijdens optillen');
        }
        for (let i = 0; i < 40 && s.h; i++) { g.tick(); e.down++; }
        e.end = [w[0].store[res], w[1].store[res], s.mode, !!s.h]; out.push(e); g.dispose();
      } return out; });
    console.log(JSON.stringify(r));
    for (const e of r) { expect(e.bad).toEqual([]); expect(e.moved).toBe(0); expect(e.end[0]).toBe(4); expect(e.end[1]).toBe(1); expect(e.end[3]).toBe(false);
      expect(e.up).toBeGreaterThanOrEqual(7); expect(e.down).toBeGreaterThanOrEqual(7); expect(e.gripAt).toBeGreaterThan(0.3); expect(e.gripAt).toBeLessThan(0.65); expect(e.dropAt).toBeGreaterThan(0.5); expect(e.dropAt).toBeLessThan(0.8); }
    expect(r[0].up).toBeGreaterThan(r[2].up);                                   // een stam kost meer tijd dan een brood
    expect(errors).toEqual([]);
  });

  test('onderbreken: niets kwijt, niets dubbel, niemand vast (700 onderbrekingen op elk moment)', async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page); await start(page);
    const r = await page.evaluate(() => { const VE = window.VE; const out = { cuts: {}, err: [], stuck: [], left: 0, hands: 0 };
      for (const seed of [11, 12, 13]) {
        const { g, w } = window.T.depots(seed); let R = seed * 7919; const rnd = () => (R = (R * 48271) % 2147483647) / 2147483647, T = window.T;
        const busy = new Map(); let left = 0;
        const step = (n, why) => { for (let i = 0; i < n; i++) { const a = T.total(g); g.tick(); const d = T.same(a, T.total(g)); if (d) out.err.push(seed + ' ' + why + ' ' + d);
          for (const s of g.settlers) { const k = s.h ? s.h.k : null; const q = k ? (busy.get(s.id) || 0) + 1 : 0; busy.set(s.id, q); if (q === 40) out.stuck.push([seed, s.id, k]); if (k) out.hands++; } } };
        const cut = (name, f) => { const a = T.total(g); if (f() === false) return; const d = T.same(a, T.total(g)); if (d) out.err.push(seed + ' ' + name + ' ' + d); out.cuts[name] = (out.cuts[name] || 0) + 1; };
        const sites = ['house', 'farm', 'bakery', 'quarry', 'windmill'];
        for (let n = 0; n < 235; n++) {
          step(1 + Math.floor(rnd() * 14), 'tick');
          const H = g.settlers.filter(s => s.h || (s.task && s.task.picked)), s = H.length ? H[Math.floor(rnd() * H.length)] : null, k = n % 8;
          if (k === 0 && s && s.task) cut('gesloopt', () => { const b = !s.task.dst.built ? s.task.dst : null; if (!b) return false; g.demolish(b); });
          else if (k === 1) T.place(g, sites[n % 5], false);
          else if (k === 2 && s) { cut('soldaat', () => { g.makeSoldier(s, 'swordsman'); }); g.dismissSoldier && (s.sol = null, s.mode = 'idle', s.role = 'carrier', s.weapon = null); }
          else if (k === 3 && s) cut('eten', () => { g.emptyHands(s); s.mode = 'idle'; });
          else if (k === 4 && s && s.task && s.task.picked) cut('geen route', () => { g.redirect(s); });
          else if (k === 5 && s && g.settlers.length > 9) cut('vertrekt', () => { g.leaveVillage(s); left++; });
          else if (k === 6 && !w[1].up) { cut('upgrade', () => { g.gold = 9999; return !!g.upgrade(w[1]); }); }
          else if (k === 7 && w[1].up) {
            // om en om afbreken (materiaal terug) en klaar (geleverd materiaal is verbouwd: dat telt hier niet als kwijt)
            if (n % 16 === 7) cut('upgrade weg', () => { g.cancelUpgrade(w[1]); });
            else { const used = Object.assign({}, w[1].up.delivered), a = T.total(g); for (const r in used) if (used[r]) a[r] -= used[r]; g.finishUpgrade(w[1], true); const d = T.same(a, T.total(g)); if (d) out.err.push(seed + ' upgrade klaar ' + d); out.cuts['upgrade klaar'] = (out.cuts['upgrade klaar'] || 0) + 1; w[1].level = 1; }
          }
          while (g.settlers.length < 14) g.spawnSettler();
          if (n % 30 === 0) for (const b of w) { for (const r of ['log', 'plank', 'stone']) b.store[r] = Math.max(b.store[r] || 0, 6); g.sd = true; }
        }
        // rust: alle dragers komen klaar en er blijft niets gereserveerd
        g.dispatch = () => {}; step(1200, 'uitloop');
        for (const s of g.settlers) if (s.task || s.carry || s.h) out.stuck.push(['uitloop', seed, s.id, s.mode]);
        for (const b of g.buildings) for (const m of [b.outRes, b.incoming, b.up && b.up.incoming]) if (m) for (const r in m) if (m[r]) out.stuck.push(['gereserveerd', seed, b.type, r, m[r]]);
        out.left += left; g.dispose();
      } return out; });
    console.log(JSON.stringify(r));
    expect(r.err).toEqual([]); expect(r.stuck).toEqual([]);
    for (const k of ['gesloopt', 'soldaat', 'eten', 'geen route', 'vertrekt', 'upgrade', 'upgrade weg', 'upgrade klaar']) expect(r.cuts[k], k).toBeGreaterThan(8);
    expect(errors).toEqual([]);
  });

  test('opslaan halverwege: snapshot loopt identiek verder, gewone save houdt alle goederen', async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page); await start(page);
    const r = await page.evaluate(() => { const VE = window.VE, T = window.T, out = [];
      const g = T.mk(4711); for (const t of ['warehouse', 'woodcutter', 'quarry', 'farm', 'hunter', 'fisher', 'bakery', 'windmill']) T.place(g, t); while (g.settlers.length < 18) g.spawnSettler();
      T.place(g, 'house', false); const seen = {};
      const hash = q => q.stateHash();
      for (let i = 0; i < 9000 && Object.keys(seen).length < 8; i++) { g.tick(); if (i % 40 === 0 && !g.buildings.some(b => !b.built)) T.place(g, 'house', false);
        const s = g.settlers.find(s => s.h && !seen[s.h.k + (s.h.ok ? 1 : 0) + (s.task ? 'drager' : 'werker')] && s.h.t > 0.1); if (!s) continue;
        const key = s.h.k + (s.h.ok ? 1 : 0) + (s.task ? 'drager' : 'werker'); seen[key] = 1;
        const snap = JSON.parse(JSON.stringify(g.snapshot())), sv = JSON.parse(JSON.stringify(g.serialize())), tot = T.total(g);
        const a = new VE.Game(VE.view.scene); a.init(snap); a.world.owned.fill(1); const h0 = hash(a) === hash(g);
        const b = new VE.Game(VE.view.scene); b.init(JSON.parse(JSON.stringify(snap))); b.world.owned.fill(1);
        for (let k = 0; k < 300; k++) { a.tick(); b.tick(); } const h1 = hash(a) === hash(b);
        const c = new VE.Game(VE.view.scene); c.init(sv); const lost = T.same(tot, T.total(c)); for (let k = 0; k < 200; k++) c.tick();
        const c2 = c.settlers.length === g.settlers.length; a.dispose(); b.dispose(); c.dispose(); out.push({ key, h0, h1, lost, c2 }); }
      g.dispose(); return out; });
    console.log(JSON.stringify(r));
    expect(r.length).toBeGreaterThanOrEqual(6);
    for (const e of r) { expect(e.h0, e.key).toBe(true); expect(e.h1, e.key).toBe(true); expect(e.lost, e.key).toBe(''); expect(e.c2).toBe(true); }
    expect(errors).toEqual([]);
  });

  for (const speed of [1, 3]) test('in beeld op ' + speed + 'x: het voorwerp springt niet, is nooit dubbel en nooit weg', async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page); await start(page);
    const r = await page.evaluate(speed => { const VE = window.VE, out = [], M = new THREE.Matrix4(), P = new THREE.Vector3();
      const g = VE.game; g.arriveT = 1e9; g.world.owned.fill(1); g.dispatch = () => {}; g.hungerTick = () => {}; const w0 = window.T.place(g, 'warehouse'), w1 = window.T.place(g, 'warehouse'), R = g.sr; R.cull = false;
      if (!(R instanceof VE.SettlerRenderGLB)) return 'geen glb';
      const s = g.settlers[0]; g.settlers = [s];
      for (const res of ['log', 'stone', 'bread', 'fish', 'plank', 'wine']) { for (const b of g.buildings) if (b.store) b.store = {}; w0.store = { [res]: 4 }; w1.store = { [res]: 2 }; g.sd = true; s.x = w0.dx; s.z = w0.dz + 1; s.out = null; s._fsp = undefined; g.startTransport(s, res, w0, w1, null); g.tick();
        // alle getekende stukken van dit goed: stapels en handen
        const all = () => { const L = []; const take = m => { for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, M); P.setFromMatrixPosition(M); L.push([P.x, P.y, P.z]); } }; g.piles.meshesOf(res).forEach(take); if (res === 'fish') R.fishSp.forEach(o => take(o.mesh)); else take(R.items[res].mesh); return L; };
        let acc = 0, prev = null, max = 0, cnt = new Set(), frames = 0, at = '';
        for (let f = 0; f < 6000 && (s.task || s.h); f++) { acc += speed / 60; while (acc >= VE.TICK) { g.tick(); acc -= VE.TICK; } VE.alpha = acc / VE.TICK; R.lastT = performance.now() - 16; R.render(g.settlers); g.piles.update(g); const L = all(); cnt.add(L.length); frames++;
          if (prev && prev.length === L.length) for (const p of L) { let d = 9; for (const q of prev) d = Math.min(d, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])); if (d > max) { max = d; at = (s.h ? s.h.k + ' ' + s.h.t.toFixed(2) + (s.h.ok ? ' ok' : '') : 'lopen'); } } prev = L; }
        out.push({ res, max: +max.toFixed(3), at, cnt: [...cnt], frames }); }
      return out; }, speed);
    console.log(speed, JSON.stringify(r));
    // op 1x loopt iemand hooguit 0,03 tegel per beeld; een sprong van de stapel naar de handen zou 0,2 zijn
    for (const e of r) { expect(e.cnt, e.res).toEqual([6]); expect(e.max, e.res + ' ' + e.at).toBeLessThan(speed === 1 ? 0.06 : e.at === 'lopen' ? 0.2 : 0.15); expect(e.frames).toBeGreaterThan(60 / speed); }
    expect(errors).toEqual([]);
  });
});

test('stapel al leeg voordat het neergelegde stuk getekend is: geen fout, plek van het eerste stuk', async ({ page }) => {
  test.setTimeout(120_000); const errors = trackErrors(page); await start(page);
  const bad = await page.evaluate(() => {
    const VE = window.VE, g = VE.game, bad = [], m = new THREE.Matrix4(), m0 = new THREE.Matrix4(); let n = 0;
    for (const t of ['farm', 'sawmill', 'windmill', 'bakery']) { const b = T.place(g, t); if (!b) continue;
      for (const io of ['out', 'in']) for (const r of ['grain', 'flour', 'bread', 'plank', 'log']) for (const q of [-1, NaN]) {
        const a = g.piles.pose(b, io, r, null, q, m); if (!a) continue; g.piles.pose(b, io, r, null, 0, m0); n++;
        if (!m.elements.every(Number.isFinite) || m.elements.some((v, i) => Math.abs(v - m0.elements[i]) > 1e-6)) bad.push([t, io, r, q]); } }
    return { bad, n }; });
  expect(bad.n).toBeGreaterThan(10); expect(bad.bad).toEqual([]); expect(errors).toEqual([]);
});
