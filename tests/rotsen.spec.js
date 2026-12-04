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
          out.dep[o.dk] = (out.dep[o.dk] || 0) + 1;
          m.fromArray(o.m); out.depFloat = Math.max(out.depFloat, VE.rockFloat(w, VE.depositInfo[o.dk], m));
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
    const kinds = new Set(all.flatMap(r => Object.keys(r.kinds))), soorten = new Set(all.flatMap(r => Object.keys(r.dep).map(k => k[0])));
    for (const k of ['rock_a', 'rock_b', 'rock_c', 'rock_d', 'rock_e', 'rock_f', 'rock_g', 'rock_h', 'pebble_1', 'pebble_2', 'pebble_3', 'tor', 'outcrop', 'scree']) expect(kinds.has(k), k).toBe(true);
    expect([...soorten].sort()).toEqual(['1', '2', '3', '4', '5']);
    for (const r of all) expect(r.rocks).toBeGreaterThan(20);
    expect(errs(errors)).toEqual([]);
  });

  test('groeve: afzetting wordt per slag kleiner, drie stadia, op = weg met puin; steen komt binnen', async ({ page }) => {
    test.setTimeout(300_000);
    const errors = trackErrors(page);
    await openGame(page);
    await startNewVillage(page);
    await page.evaluate(() => Promise.all([window.VE.glbAllReady, window.VE.depositsReady]));
    // 1) direct: één afzetting stap voor stap uitputten
    const steps = await page.evaluate(() => {
      const VE = window.VE, g = VE.game, nat = g.nature, w = g.world, m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
      const o = nat.rocks.find(r => !r.dead && !r.reserved && r.amount === 8);
      const out = [];
      const rub0 = nat.dep.rubble.length;
      while (!o.dead) {
        m.fromArray(o.m); m.decompose(p, q, s);
        out.push({ a: o.amount, dk: o.dk, s: +s.x.toFixed(4), n: nat.dep.pools[o.dk].n, f: VE.rockFloat(w, VE.depositInfo[o.dk], m) });
        nat.mineRock(o);
      }
      nat.update(0.016, 1);
      return { out, gone: !w.rock[o.k] && o.dk === null, rubble: nat.dep.rubble.length - rub0, rubbleTile: nat.dep.rubble.some(R => R.k === o.k) };
    });
    console.log(JSON.stringify(steps));
    const st = steps.out.map(x => +x.dk.split('_')[1]);
    expect(st[0]).toBe(0); expect(st).toContain(1); expect(st[st.length - 1]).toBe(2);
    for (let i = 1; i < st.length; i++) expect(st[i]).toBeGreaterThanOrEqual(st[i - 1]);
    // binnen een stadium wordt hij bij elke slag kleiner
    for (let i = 1; i < steps.out.length; i++) if (st[i] === st[i - 1]) expect(steps.out[i].s).toBeLessThan(steps.out[i - 1].s);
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
      const before = new Map(inR.map(o => [o, [o.amount, o.dk]]));
      const stuck = new Set(); let mined = 0;
      for (let t = 0; t < 240; t += 0.1) { g.arriveT = 1e9; g.update(0.1); if (b.status) { if (/Cannot reach/.test(b.status)) stuck.add(b.status); } }
      const changed = [];
      for (const [o, [a0, dk0]] of before) if (o.amount < a0 || o.dead) { mined += a0 - Math.max(0, o.amount); changed.push({ a0, a: o.amount, dk0, dk: o.dk, dead: o.dead }); }
      return { at: best, made: b.made || 0, status: b.status, mined, changed: changed.slice(0, 6), stuck: [...stuck], inR: inR.length };
    });
    console.log('groeve', JSON.stringify(r));
    expect(r.err).toBeUndefined();
    expect(r.mined).toBeGreaterThan(0);
    expect(r.stuck).toEqual([]);
    // gewonnen afzettingen tonen een later stadium of zijn weg
    for (const c of r.changed) if (!c.dead) expect(+c.dk.split('_')[1]).toBeGreaterThanOrEqual(+c.dk0.split('_')[1]);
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
      const key = o => o.k + ':' + o.amount + ':' + o.dk;
      const before = nat.rocks.filter(o => !o.dead).map(key).sort();
      const sv = JSON.parse(JSON.stringify(g.serialize()));
      const a = new VE.Game(VE.view.scene); a.init(sv);
      const after = a.nature.rocks.filter(o => !o.dead).map(key).sort();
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
