// Rotsblokken en steenafzettingen uit Blender (crags.glb, deposits.glb): 6 kaarten zonder zwevende delen, variatie
// zonder herhaling naast elkaar, nooit op bomen/gebouwen/akkers; de groeve wint steen en de afzetting wordt per slag
// kleiner (drie stadia), verdwijnt met puin; padzoeken rond de rotsen werkt; oude saves laden; gedeelde geometrie,
// weinig draw calls en geen geheugenlek; en beelden van dichtbij en ver weg op vlak terrein, hellingen en bergen.
const { test, expect } = require('@playwright/test');
const { trackErrors, openGame, startNewVillage, shot } = require('./helpers');

const errs = errors => errors.filter(e => !/crazygames/.test(e.text)).map(e => e.text);
const SEEDS = [7932, 15851, 23770, 31689, 47527, 63365];

/* nieuw spel met een vaste seed (zelfde opbouw als bij laden), alles ontdekt */
async function freshGame(page, seed) {
  await page.evaluate(async seed => {
    const VE = window.VE;
    VE.game.dispose();
    const g = new VE.Game(VE.view.scene); VE.game = g; g.init({ fresh: true, seed: seed });
    g.sr = VE.makeSettlerRender(g.root); g.fx = new VE.FX(g.root, g); g.piles = new VE.StockpileRender(g.root); g.started = true;
    await VE.glbAllReady; await VE.depositsReady; await VE.cragsReady;
    g.world.owned.fill(1); g.world.explored.fill(1); g.world.fogDirty = true; g.world.recolor();
    for (let t = 0; t < 1; t += 0.1) g.update(0.1);
  }, seed);
}

async function look(page, p, dist, pitch, yaw) {
  await page.evaluate(([p, dist, pitch, yaw]) => {
    const VE = window.VE, c = VE.view.cam, g = VE.game;
    c.tx = p[0]; c.tz = p[1]; c.ty = g.world.heightAt(p[0], p[1]); c.tdist = c.dist = dist; c.pitch = pitch; c.tyaw = c.yaw = yaw;
    if (VE.natureForceSync) VE.natureForceSync();
    document.querySelectorAll('.toast').forEach(t => t.remove());
  }, [p, dist, pitch, yaw]);
  await page.waitForTimeout(700);
}

test.describe('Rotsen en steenafzettingen', () => {
  test('6 kaarten: geladen uit Blender, niets zweeft, variatie, nooit op bomen of gebouwen', async ({ page }) => {
    test.setTimeout(420_000);
    const errors = trackErrors(page);
    await openGame(page);
    await startNewVillage(page);
    const all = [];
    for (const seed of SEEDS) {
      await freshGame(page, seed);
      const r = await page.evaluate(() => {
        const VE = window.VE, g = VE.game, w = g.world, N = VE.N, m = new THREE.Matrix4(), R = g.crags;
        const out = { src: [VE.cragSource, VE.depositSource], N, kinds: {}, dep: {}, float: 0, depFloat: -1, bad: [], sameNb: 0, rocks: 0 };
        const vAt = new Map();
        for (const c of R.list) {
          out.kinds[c.kind] = (out.kinds[c.kind] || 0) + 1;
          m.fromArray(c.m);
          const f = VE.rockFloat(w, VE.cragInfo[c.kind], m);
          if (f > out.float) { out.float = f; out.bad.push('zweeft ' + c.kind + ' ' + f.toFixed(3)); }
          const k = c.k;
          if (w.tree[k] || w.bld[k] || w.field[k] || w.door[k] || (w.lmk && w.lmk[k]) || (w.rock[k] && !c.dep)) out.bad.push('op bezette tegel ' + c.kind);
          if (w.type[k] === 1) out.bad.push('in het water ' + c.kind);
          if (c.kind.startsWith('rock')) { out.rocks++; vAt.set(k, c.kind); }
        }
        // buren (8 richtingen) nooit hetzelfde rotsblok
        for (const [k, v] of vAt) { const i = k % N, j = (k / N) | 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if ((di || dj) && vAt.get((j + dj) * N + i + di) === v) out.sameNb++; }
        for (const o of g.nature.rocks) {
          if (o.dead) continue;
          const parts = VE.rockParts(g, o.k), v = VE.rockLayout(w, o).v;
          out.dep[v] = (out.dep[v] || 0) + 1; out.parts = (out.parts || 0) + parts.length;
          if (parts.filter(p => p.main).length !== 1) out.bad.push('afzetting ' + o.k + ' zonder hoofdsteen');
          for (const p of parts) { m.fromArray(p.m); out.depFloat = Math.max(out.depFloat, VE.rockFloat(w, VE.depositInfo[p.key], m)); }
          // spelregels ongewijzigd: een afzetting blokkeert de tegel en heeft zijn hoeveelheid
          if (w.walkable(o.k) || o.amount !== 8) out.bad.push('afzetting ' + o.k + ' loopbaar of hoeveelheid ' + o.amount);
        }
        // één gedeelde geometrie per model (instancing), het oude procedurele blok verborgen
        const geos = new Set(), meshes = [];
        g.root.traverse(o => { if (o.isInstancedMesh && /^(crags_|deposit_)/.test(o.name)) { meshes.push(o.name); geos.add(o.geometry.uuid); } });
        out.meshes = meshes.length; out.geos = geos.size; out.oldHidden = !g.nature.rockMesh.visible;
        return out;
      });
      console.log(SEEDS[all.length], 'N', r.N, 'rotsblokken', r.rocks, 'kiezels', (r.kinds.pebble_1 || 0) + (r.kinds.pebble_2 || 0) + (r.kinds.pebble_3 || 0),
        'formaties', ['tor', 'outcrop', 'ridge', 'scree', 'cliff'].map(k => k + ':' + (r.kinds[k] || 0)).join(' '),
        'afzettingen', JSON.stringify(r.dep), 'zweven', r.float.toFixed(3), r.depFloat.toFixed(3), r.bad.slice(0, 3).join('; '));
      expect(r.src).toEqual(['glb', 'glb']);
      expect(r.bad).toEqual([]);
      expect(r.float).toBeLessThanOrEqual(0);
      expect(r.depFloat).toBeLessThan(0);
      expect(r.sameNb).toBe(0);
      expect(r.oldHidden).toBe(true);
      expect(r.geos).toBe(r.meshes);
      all.push(r);
    }
    // over alle kaarten: alle acht rotsblokken, alle vijf steensoorten, kiezels en formaties komen voor
    const kinds = new Set(all.flatMap(r => Object.keys(r.kinds))), soorten = new Set(all.flatMap(r => Object.keys(r.dep)));
    for (const k of ['rock_a', 'rock_b', 'rock_c', 'rock_d', 'rock_e', 'rock_f', 'rock_g', 'rock_h', 'pebble_1', 'pebble_2', 'pebble_3', 'tor', 'outcrop', 'scree']) expect(kinds.has(k), k).toBe(true);
    expect([...soorten].sort()).toEqual(['1', '2', '3', '4', '5']);
    for (const r of all) expect(r.rocks).toBeGreaterThan(20);
    expect(errs(errors)).toEqual([]);
  });

  test('groeve: afzetting wordt per slag kleiner, hakvlakken, op = weg met puin; steen komt binnen', async ({ page }) => {
    test.setTimeout(300_000);
    const errors = trackErrors(page);
    await openGame(page);
    await startNewVillage(page);
    await page.evaluate(() => Promise.all([window.VE.glbAllReady, window.VE.depositsReady]));
    // 1) direct: één afzetting stap voor stap uitputten
    const steps = await page.evaluate(() => {
      const VE = window.VE, g = VE.game, nat = g.nature, w = g.world, m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
      // een groep zonder buren (die zou anders een steen op de grens delen) en met kleine stenen
      const o = nat.rocks.find(r => !r.dead && !r.reserved && r.amount === 8 && VE.rockParts(g, r.k).length >= 4);
      const out = [];
      const rub0 = nat.dep.rubble.length;
      while (!o.dead) {
        const P = VE.rockParts(g, o.k), M = P.find(x => x.main);
        m.fromArray(M.m); m.decompose(p, q, s);
        out.push({ a: o.amount, dk: M.key, s: +s.x.toFixed(4), n: P.filter(x => /^m/.test(x.key)).length, puin: P.some(x => x.key === 'rubble'), f: Math.max(...P.map(x => VE.rockFloat(w, VE.depositInfo[x.key], m.fromArray(x.m)))) });
        nat.mineRock(o);
      }
      nat.update(0.016, 1);
      return { out, gone: !w.rock[o.k] && VE.rockParts(g, o.k).length === 0, rubble: nat.dep.rubble.length - rub0, rubbleTile: nat.dep.rubble.some(R => R.k === o.k) };
    });
    console.log(JSON.stringify(steps));
    // heel (a, b) → gehakt (g, h), nooit terug; de hoofdsteen slinkt bij elke slag, de kleine stenen verdwijnen, puin op het laatst
    const st = steps.out.map(x => /^[gh]/.test(x.dk) ? 1 : 0);
    expect(st[0]).toBe(0); expect(st[st.length - 1]).toBe(1);
    for (let i = 1; i < st.length; i++) { expect(st[i]).toBeGreaterThanOrEqual(st[i - 1]); expect(steps.out[i].s).toBeLessThan(steps.out[i - 1].s); expect(steps.out[i].n).toBeLessThanOrEqual(steps.out[i - 1].n); }
    expect(steps.out[0].n).toBeGreaterThan(0); expect(steps.out[7].n).toBe(0); expect(steps.out[0].puin).toBe(false); expect(steps.out[7].puin).toBe(true);
    for (const x of steps.out) expect(x.f).toBeLessThan(0);
    expect(steps.gone).toBe(true);
    expect(steps.rubble).toBe(1); expect(steps.rubbleTile).toBe(true);

    // 2) echte groeve naast de rotsblokken bij de start: de steenhouwer komt erbij (padzoeker), wint steen, de afzetting krimpt
    const r = await page.evaluate(() => {
      const VE = window.VE, g = VE.game, w = g.world, N = VE.N, hq = g.hq;
      const rocks = g.nature.rocks.filter(o => !o.dead);
      let best = null, bd = 1e9;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        if (!g.canPlace('quarry', i, j, true).ok || !g.pf.find(hq.doorK, (j + 1) * N + i)) continue;
        const near = rocks.filter(o => (o.x - i - 0.5) ** 2 + (o.z - j - 0.5) ** 2 < 16).length;
        const d = Math.hypot(i - hq.cx, j - hq.cz) - near * 3;
        if (near >= 2 && d < bd) { bd = d; best = [i, j]; }
      }
      if (!best) return { err: 'geen plek' };
      const b = g.placeBuilding('quarry', best[0], best[1], true);
      const inR = rocks.filter(o => (o.x - b.cx) ** 2 + (o.z - b.cz) ** 2 < VE.DEFS.quarry.radius ** 2);
      const before = new Map(inR.map(o => [o, [o.amount, VE.rockParts(g, o.k).find(p => p.main).key]]));
      const stuck = new Set(); let mined = 0;
      for (let t = 0; t < 240; t += 0.1) { g.arriveT = 1e9; g.update(0.1); if (b.status) { if (/Cannot reach/.test(b.status)) stuck.add(b.status); } }
      const changed = [];
      for (const [o, [a0, dk0]] of before) if (o.amount < a0 || o.dead) { mined += a0 - Math.max(0, o.amount); const M = VE.rockParts(g, o.k).find(p => p.main); changed.push({ a0, a: o.amount, dk0, dk: M && M.key, dead: o.dead }); }
      return { at: best, made: b.made || 0, status: b.status, mined, changed: changed.slice(0, 6), stuck: [...stuck], inR: inR.length };
    });
    console.log('groeve', JSON.stringify(r));
    expect(r.err).toBeUndefined();
    expect(r.mined).toBeGreaterThan(0);
    expect(r.stuck).toEqual([]);
    // ver gewonnen afzettingen tonen hakvlakken of zijn weg
    for (const c of r.changed) if (!c.dead) expect(/^[gh]/.test(c.dk)).toBe(c.a <= 5);
    expect(errs(errors)).toEqual([]);
  });

  test('opslaan en laden: afzettingen houden hoeveelheid en stadium; oude save zonder nieuwe velden laadt', async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    await openGame(page);
    await startNewVillage(page);
    await page.evaluate(() => Promise.all([window.VE.glbAllReady, window.VE.depositsReady, window.VE.cragsReady]));
    const r = await page.evaluate(() => {
      const VE = window.VE, g = VE.game, nat = g.nature;
      const live = nat.rocks.filter(o => !o.dead);
      for (let n = 0; n < 6; n++) { const o = live[n * 3]; for (let q = 0; q < n; q++) nat.mineRock(o); }
      // elke steen van elke groep: vorm en volledige matrix (plek, grootte, draaiing)
      const key = G => o => o.k + ':' + o.amount + ':' + VE.rockParts(G, o.k).map(p => p.key + '@' + Array.from(p.m).join(',')).join('|');
      const before = nat.rocks.filter(o => !o.dead).map(key(g)).sort();
      const sv = JSON.parse(JSON.stringify(g.serialize()));
      const a = new VE.Game(VE.view.scene); a.init(sv);
      const after = a.nature.rocks.filter(o => !o.dead).map(key(a)).sort();
      const same = before.length === after.length && before.every((x, i) => x === after[i]);
      const crags = a.crags ? a.crags.list.length : 0, crags0 = g.crags.list.length;
      a.dispose();
      return { same, n: before.length, crags, crags0, hasRockFields: JSON.stringify(sv.nature.r[0]) };
    });
    console.log('opslag', JSON.stringify(r));
    expect(r.same).toBe(true);
    expect(r.crags).toBeGreaterThan(0);
    // de save bevat alleen [tegel, hoeveelheid] zoals altijd: geen nieuwe velden (oude en nieuwe saves zijn uitwisselbaar)
    expect(JSON.parse(r.hasRockFields).length).toBe(2);
    expect(errs(errors)).toEqual([]);
  });

  test('natuurlijke groepen: plek, grootte en vorm variëren, grootste in het midden, niets over een gebouw of pad', async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    await openGame(page);
    await startNewVillage(page);
    for (const seed of SEEDS.slice(0, 3)) {
      await freshGame(page, seed);
      const r = await page.evaluate(() => {
        const VE = window.VE, g = VE.game, w = g.world, N = VE.N, R = g.nature.rocks.filter(o => !o.dead);
        const L = R.map(o => ({ o, l: VE.rockLayout(w, o), P: VE.rockParts(g, o.k) }));
        const sd = a => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };
        const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
        const nb = o => { let n = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if ((a || b) && w.inb(o.i + a, o.j + b) && w.rock[(o.j + b) * N + o.i + a]) n++; return n; };
        const D = L.map(x => x.l.M.d), big = L.filter(x => nb(x.o) >= 4).map(x => x.l.M.d), lone = L.filter(x => nb(x.o) <= 1).map(x => x.l.M.d);
        const shapes = {}; for (const x of L) for (const p of x.P) shapes[p.key] = (shapes[p.key] || 0) + 1;
        // twee keer berekenen geeft hetzelfde, en het toeval van het spel wordt niet gebruikt
        const s0 = g.rng.s, had = Number.isFinite(s0), twice = L.every(x => JSON.stringify([x.l.M, x.l.S.map(p => [p.x, p.z, p.d])]) === JSON.stringify((l => [l.M, l.S.map(p => [p.x, p.z, p.d])])(VE.rockLayout(w, x.o))));
        const rngSame = had && g.rng.s === s0;
        // een gebouw en een ingang naast een groep: geen steen erover
        const over = []; let placed = 0;
        for (const x of L) { if (placed >= 12) break; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const i = x.o.i + a, j = x.o.j + b; if (!g.canPlace('house', i, j, true).ok) continue; g.placeBuilding('house', i, j, true); placed++; break; } }
        for (let t = 0; t < 40; t++) g.nature.update(0.05, 1);
        for (const x of L) if (!x.o.dead) for (const p of VE.rockParts(g, x.o.k)) { if (p.main || p.key === 'rubble') continue; const X = p.m[12], Z = p.m[14], rr = p.d * 0.45;
          for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const i = x.o.i + a, j = x.o.j + b, k = j * N + i; if (!w.inb(i, j) || !(w.bld[k] || w.door[k])) continue; const dx = Math.max(i - X, 0, X - i - 1), dz = Math.max(j - Z, 0, Z - j - 1); if (dx * dx + dz * dz < rr * rr) over.push(k); } }
        return { n: L.length, twice, rngSame, sx: sd(L.map(x => x.l.M.x - x.o.i)), sz: sd(L.map(x => x.l.M.z - x.o.j)), min: Math.min(...D), max: Math.max(...D), big: mean(big), lone: mean(lone), nBig: big.length,
          shapes, perGroup: [...new Set(L.map(x => x.P.length))].sort(), out: Math.max(...L.map(x => Math.max(Math.abs(x.l.M.x - x.o.i - 0.5), Math.abs(x.l.M.z - x.o.j - 0.5)) + x.l.M.d / 2)), placed, over };
      });
      console.log(seed, JSON.stringify(r));
      expect(r.twice).toBe(true); expect(r.rngSame).toBe(true);
      expect(r.sx).toBeGreaterThan(0.08); expect(r.sz).toBeGreaterThan(0.08);       // was hooguit 0,06: bijna in het midden van elke tegel
      expect(r.max / r.min).toBeGreaterThan(1.8); expect(r.min).toBeGreaterThan(0.35);
      expect(r.big).toBeGreaterThan(r.lone * 1.15);
      expect(r.out).toBeLessThan(0.56);                                             // de hoofdsteen blijft (vrijwel) op zijn eigen tegel
      for (const k of ['b1', 'b2', 'b3', 'a1', 'a2', 'm1', 'm2']) expect(r.shapes[k] || 0, k).toBeGreaterThan(5);
      expect(r.perGroup.length).toBeGreaterThanOrEqual(4);
      expect(r.placed).toBeGreaterThan(3); expect(r.over).toEqual([]);
    }
    expect(errs(errors)).toEqual([]);
  });

  test('steenhouwer: naast de steen, gezicht ernaartoe, houweel raakt; nooit in een steen', async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    await openGame(page);
    await startNewVillage(page);
    await freshGame(page, SEEDS[1]);
    const r = await page.evaluate(() => {
      const VE = window.VE, g = VE.game, w = g.world, N = VE.N, V = (x, y, z) => new THREE.Vector3(x, y, z), D = g.nature.dep, ms = Object.values(D.pools).map(p => p.mesh);
      const cast = (a, b, far) => { ms.length = 0; for (const k in D.pools) { D.pools[k].sync(null); ms.push(D.pools[k].mesh); } const h = new THREE.Raycaster(a, b.normalize(), 0, far).intersectObjects(ms); return h.length ? h[0].distance : 9; };
      const R = g.nature.rocks.filter(o => !o.dead), out = { n: 0, inside: 0, far: 0, blocked: 0 };
      R.filter((o, q) => q % 12 === 0).forEach((o, q) => {
        for (let c = 0; c < [0, 2, 4, 6][q % 4]; c++) g.nature.mineRock(o);
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ek = (o.j + b) * N + o.i + a; if (!w.inb(o.i + a, o.j + b) || !w.walkable(ek)) continue;
          const [x, z, tx, tz] = VE.rockStand(w, o, ek), y = w.heightAt(x, z), tk = Math.floor(z) * N + Math.floor(x);
          out.n++;
          if (cast(V(x, y + 3, z), V(0, -1, 0), 3) < 3) out.inside++;
          if (tk !== o.k && !w.walkable(tk)) out.blocked++;
          if (Math.min(...[0.03, 0.06, 0.1, 0.15].map(h => cast(V(x, y + h, z), V(tx - x, w.heightAt(tx, tz) - y, tz - z), 2))) > 0.4) out.far++;
        }
      });
      return out;
    });
    // waar komt de punt van het houweel neer, gezien vanuit de kijkrichting? (in beeld, anders wordt hij niet getekend)
    await look(page, await page.evaluate(() => { const s = window.VE.game.settlers[0]; window.VE.game.speed = 0; s.hidden = false; return [s.x, s.z]; }), 5, 0.7, 0.7);
    r.tip = await page.evaluate(async () => {
      const VE = window.VE, g = VE.game, V = (x, y, z) => new THREE.Vector3(x, y, z), s = g.settlers[0], P = g.sr.tools && g.sr.tools.pick.mesh;
        Object.assign(s, { hidden: false, mode: 'work', role: 'mason', tool: 'pick', act: 'pick', moving: false, path: null, carry: null, rot: 0, pr: 0, h: null, ap: 6 });
        // de overgang naar de hakbeweging loopt in echte tijd: even blijven tekenen (pr = vorige kijkrichting, ook 0)
        for (let q = 0; q < 6; q++) { g.sr.render([s], 0.5); await new Promise(f => setTimeout(f, 60)); }
        const m = new THREE.Matrix4(), A = P.geometry.attributes.position; let tip = null;
        P.getMatrixAt(0, m); for (let q = 0; q < A.count; q++) { const v = V(A.getX(q), A.getY(q), A.getZ(q)).applyMatrix4(m), d = Math.hypot(v.x - VE.ipos(s, 'x'), v.z - VE.ipos(s, 'z')); if (!tip || d > tip[0]) tip = [d, Math.atan2(v.x - VE.ipos(s, 'x'), v.z - VE.ipos(s, 'z'))]; }
        return tip;
    });
    console.log('steenhouwer', JSON.stringify(r));
    expect(r.n).toBeGreaterThan(80);
    expect(r.inside).toBe(0); expect(r.blocked).toBe(0);
    expect(r.far / r.n).toBeLessThan(0.03);                                          // alleen op heel steile hellingen
    expect(Math.abs(r.tip[1])).toBeLessThan(0.2);                                    // recht vooruit, naar de steen
    expect(r.tip[0]).toBeGreaterThan(0.3);
    expect(errs(errors)).toEqual([]);
  });

  test('model niet te laden: het oude rotsblok blijft, winnen werkt', async ({ page }) => {
    await page.route(/deposits\.glb/, r => r.abort());
    await openGame(page);
    await startNewVillage(page);
    const r = await page.evaluate(async () => {
      const VE = window.VE, g = VE.game; await VE.depositsReady;
      const o = g.nature.rocks.find(x => !x.dead); const a = o.amount; g.nature.mineRock(o); const b = o.amount; while (!o.dead) g.nature.mineRock(o);
      const q = g.nature.rocks.find(x => !x.dead);
      return { src: VE.depositSource, dep: !!g.nature.dep, vis: g.nature.rockMesh.visible, a, b, weg: !g.world.rock[o.k], plek: VE.rockStand(g.world, q, q.k + 1).every(Number.isFinite) };
    });
    expect(r).toEqual({ src: 'procedural', dep: false, vis: true, a: 8, b: 7, weg: true, plek: true });
  });

  test('prestaties: gedeelde geometrie, beperkte draw calls en driehoeken, geen geheugenlek', async ({ page }) => {
    test.setTimeout(300_000);
    const errors = trackErrors(page);
    await openGame(page);
    await startNewVillage(page);
    await freshGame(page, SEEDS[0]);
    const view = async (dist, pitch) => {
      const s = await page.evaluate(([dist, pitch]) => {
        const VE = window.VE, g = VE.game, c = VE.view.cam, w = g.world;
        c.tx = w.start.i + 1; c.tz = w.start.j + 1; c.ty = w.heightAt(c.tx, c.tz); c.tdist = c.dist = dist; c.pitch = pitch;
        if (VE.natureForceSync) VE.natureForceSync();
        VE.natureSync(g, VE.view.camera);
        const r = VE.view.renderer, info = r.info; info.autoReset = false; info.reset();
        r.render(VE.view.scene, VE.view.camera);
        let rockCalls = 0, rockTris = 0;
        g.root.traverse(o => {
          if (!o.isInstancedMesh || !o.visible || !o.count || !/^(crags_|deposit_)/.test(o.name)) return;
          rockCalls++; rockTris += o.count * (o.geometry.attributes.position.count / 3);
        });
        const out = { calls: info.render.calls, tris: info.render.triangles, rockCalls, rockTris, geos: info.memory.geometries };
        info.autoReset = true;
        return out;
      }, [dist, pitch]);
      return s;
    };
    const near = await view(8, 0.7), far = await view(38, 0.95);
    console.log('dichtbij', JSON.stringify(near), 'ver', JSON.stringify(far));
    // rotsen: hooguit één draw call per model (32 modellen), en een redelijk deel van de driehoeken
    expect(near.rockCalls).toBeLessThanOrEqual(32);
    expect(far.rockCalls).toBeLessThanOrEqual(32);
    expect(far.rockTris).toBeLessThan(600_000);
    // geheugen: elke nieuwe wereld hergebruikt dezelfde rotsgeometrieën (instancing); er komen er geen bij
    const geoIds = () => page.evaluate(() => { const ids = new Set(); window.VE.game.root.traverse(o => { if (o.isInstancedMesh && /^(crags_|deposit_)/.test(o.name)) ids.add(o.geometry.uuid); }); return [...ids]; });
    const all = new Set(await geoIds());
    for (const s of SEEDS.slice(1, 4)) { await freshGame(page, s); await view(20, 0.8); for (const id of await geoIds()) all.add(id); }
    console.log('rotsgeometrieën over 4 werelden', all.size);
    expect(all.size).toBeLessThanOrEqual(32);
    expect(errs(errors)).toEqual([]);
  });

  test('beelden: dichtbij en ver weg, vlak terrein, helling, berg en de groeve', async ({ page }, info) => {
    test.setTimeout(300_000);
    const errors = trackErrors(page);
    await openGame(page);
    await startNewVillage(page);
    for (const seed of [SEEDS[0], SEEDS[3]]) {
      await freshGame(page, seed);
      const spots = await page.evaluate(() => {
        const VE = window.VE, g = VE.game, w = g.world, N = VE.N, R = g.crags;
        const pick = f => { const c = R.list.find(f); return c ? [c.x, c.z] : null; };
        const sl = c => w.slope(c.k % N, (c.k / N) | 0);
        const dep = g.nature.rocks.find(o => !o.dead);
        return {
          vlak: pick(c => c.kind.startsWith('rock') && w.type[c.k] === 0 && sl(c) < 0.3),
          helling: pick(c => c.kind.startsWith('rock') && sl(c) > 0.6),
          berg: pick(c => (c.kind === 'tor' || c.kind === 'outcrop' || c.kind === 'ridge') && w.type[c.k] === 2),
          afzetting: dep ? [dep.x, dep.z] : null, start: [w.start.i + 1, w.start.j + 1]
        };
      });
      for (const [nm, d, pitch] of [['vlak', 4, 0.6], ['helling', 5, 0.55], ['berg', 7, 0.6], ['afzetting', 4.5, 0.65]]) {
        if (!spots[nm]) continue;
        await look(page, spots[nm], d, pitch, 0.7);
        await shot(page, info.project.name, `rotsen-${seed}-${nm}`);
      }
      if (spots.berg) { await look(page, spots.berg, 16, 0.75, 0.7); await shot(page, info.project.name, `rotsen-${seed}-berg-midden`); }
      await look(page, spots.start, 38, 0.95, 0.7);
      await shot(page, info.project.name, `rotsen-${seed}-ver`);
    }
    expect(errs(errors)).toEqual([]);
  });
});
