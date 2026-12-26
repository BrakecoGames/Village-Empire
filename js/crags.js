/* Village Empire — © 2026 Brakeco Games. All rights reserved.
   Decoratieve rotsen (Blender: public/models/crags.glb, tools/blender/models/crags.py, uit KayKit Forest): losse rotsblokken, kiezels
   en rotsformaties in de bergen en aan de kust.

   - Acht losse rotsblokken (rock_a … rock_h): verspreid over grasland en kust, vaker aan de voet van de bergen, en op
     flauwe berghellingen. Buren krijgen nooit hetzelfde model; draaiing, schaal en tint verschillen per exemplaar.
   - Formaties: steile bergtegels: gelaagde rotspartijen (outcrop) en puinwaaiers (scree); toppen en kammen:
     rotskoppen (tor) en richels (ridge); kustkliffen: klifwand met de voorkant naar zee (cliff), rotspilaren in zee: tor.
   - Kiezels (pebble_1..3): een paar rond elk rotsblok, elke formatie en elke steenafzetting, elk apart op de grond.
   - Plaatsing via VE.groundRock (js/rocks.js): volgt de helling deels en zakt tot de hele voet onder het terrein zit
     (geen zwevende delen). Moet hij daarvoor te diep zakken (heel steil of hobbelig), dan komt er niets.
   Alleen decoratie: ze blokkeren niets. Nooit op een boom, steenafzetting, gebouw, ingang, akker of bijzondere plek;
   komt daar later iets (gebouw, akker, boom, of een uitgesleten pad), dan verdwijnen ze. Ze blijven onder de mistlaag.
   Getekend als InstancedMesh per model, in vakken (alleen wat in beeld is). */
'use strict';
(function (VE) {
  const URL = 'public/models/crags.glb' + (VE.VERSION ? '?v=' + VE.VERSION : '');
  const ROCKS = ['rock_a', 'rock_b', 'rock_c', 'rock_d', 'rock_e', 'rock_f', 'rock_g', 'rock_h'];
  const PEBBLES = ['pebble_1', 'pebble_2', 'pebble_3'];
  const FORMS = ['tor', 'outcrop', 'ridge', 'scree', 'cliff'];
  const KINDS = FORMS.concat(ROCKS, PEBBLES);
  // hoe ver het model mag meebuigen met de helling (grote formaties staan rechtop, kiezels liggen plat op de grond)
  const TILT = { tor: 0.3, outcrop: 0.45, ridge: 0.4, scree: 0.85, cliff: 0.2 };
  const GEO = {}, INFO = {};
  const isRock = k => k.charCodeAt(0) === 114 && k[1] === 'o';      // 'rock_…'
  const isPeb = k => k[0] === 'p';
  const ready = (VE.loadGlb ? VE.loadGlb(URL) : Promise.reject(new Error('geen loader'))).then(gltf => {
    for (const k of KINDS) {
      const n = gltf.scene.getObjectByName('crag_' + k);
      if (n) { GEO[k] = VE.bakeGlbNode(n, 700 + k.length * 3 + k.charCodeAt(k.length - 1)); INFO[k] = VE.footInfo(GEO[k]); }
    }
    VE.cragSource = Object.keys(GEO).length === KINDS.length ? 'glb' : 'partial';
    const g = VE.game; if (g && g.world && !g.crags) { try { g.crags = build(g); } catch (e) { console.warn('[Village Empire] rotsen', e); } }
  }).catch(e => { VE.cragSource = 'none'; console.warn('[Village Empire] rotsformaties niet geladen', e && e.message || e); });
  VE.cragsReady = ready;
  VE.cragInfo = INFO;

  /* waar komt wat: vaste uitkomst per wereld (eigen random-reeks, de rest van de wereld blijft gelijk) */
  function plan(w) {
    const N = VE.N, rnd = VE.rng((w.seed ^ 0x0c4a9517) >>> 0), out = [];
    const busy = k => w.tree[k] || w.rock[k] || w.bld[k] || w.door[k] || (w.lmk && w.lmk[k]) || w.field[k] || w.road[k];
    const top = w.fogTop || 99;
    const starts = (w.starts && w.starts.length ? w.starts : [w.start]).filter(Boolean).map(s => [s.i + 1, s.j + 1]);
    const nearStart = (i, j, r) => starts.some(s => VE.M.sq(i - s[0]) + VE.M.sq(j - s[1]) < r * r);
    const vmap = new Int8Array(N * N).fill(-1), taken = new Uint8Array(N * N);
    // rotsblok kiezen: nooit hetzelfde model als een buur
    const pickRock = (i, j) => {
      let v = Math.floor(rnd() * ROCKS.length);
      for (let t = 0; t < 8; t++) {
        let same = false;
        for (let dj = -2; dj <= 2 && !same; dj++) for (let di = -2; di <= 2; di++) if ((di || dj) && w.inb(i + di, j + dj) && vmap[(j + dj) * N + i + di] === v) { same = true; break; }
        if (!same) break;
        v = (v + 1 + Math.floor(rnd() * (ROCKS.length - 1))) % ROCKS.length;
      }
      vmap[j * N + i] = v;
      return ROCKS[v];
    };
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      const k = j * N + i, t = w.type[k], v = w.volc ? w.volc[k] : 0;
      if (busy(k) || (w.stream && w.stream[k])) continue;
      const h = w.tileH(i, j), s = w.slope(i, j), m = w.mount ? w.mount[k] : 0;
      let kind = null, sc = 0.85 + rnd() * 0.35, yaw = rnd() * Math.PI * 2;
      const r = rnd();
      if (t === 4 && v === 5) {
        if (r < 0.62) {
          kind = 'cliff';
          // voorkant naar de laagste buurtegel (de zee)
          let lo = 1e9; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const hh = w.tileH(i + di, j + dj); if (hh < lo) { lo = hh; yaw = VE.M.atan2(di, dj); } }
          sc = 0.95 + rnd() * 0.4;
        }
      } else if (t === 2 && v === 5) {
        if (r < 0.55) { kind = 'tor'; sc = 1.0 + rnd() * 0.5; }
      } else if (t === 2 && !v) {
        let peak = true; for (let dj = -1; dj <= 1 && peak; dj++) for (let di = -1; di <= 1; di++) if ((di || dj) && w.tileH(i + di, j + dj) > h + 0.02) { peak = false; break; }
        if (peak && m > 0.5 && h > 1.6) { if (r < 0.65) kind = r < 0.4 ? 'tor' : 'ridge'; }
        else if (s > 1.05) { if (r < 0.5) kind = r < 0.36 ? 'outcrop' : 'scree'; }
        else if (s > 0.6) { if (r < 0.24) kind = r < 0.09 ? 'outcrop' : r < 0.15 ? 'scree' : r < 0.2 ? 'ridge' : 'rock'; }
        else if (r < 0.06) kind = 'rock';
      } else if (t === 0 && !v) {
        // grasland: hier en daar een rotsblok, vaker aan de voet van de bergen; niet vlak bij een startplek
        const p = 0.009 + 0.035 * Math.min(1, m * 2);
        if (r < p && !nearStart(i, j, 7)) kind = 'rock';
      } else if (t === 3) {
        let wet = false;
        if (w.island && w.sea) for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [0, 2], [-2, 0], [0, -2]]) if (w.inb(i + di, j + dj) && w.sea[(j + dj) * N + i + di]) wet = true;
        if (r < (wet ? 0.03 : 0.012) && !nearStart(i, j, 6)) kind = 'rock';
      }
      if (!kind) continue;
      if (kind === 'rock') { kind = pickRock(i, j); sc = 0.75 + rnd() * 0.5; }
      // nooit boven de mist (alleen de vulkaantop mag dat)
      const maxS = (top - 0.25 - h) / Math.max(0.15, INFO[kind] ? INFO[kind].h : 0.6);
      if (maxS < 0.45) continue;
      sc = Math.min(sc, maxS);
      taken[k] = 1;
      out.push({ k: k, kind: kind, x: i + 0.5 + (rnd() - 0.5) * 0.2, z: j + 0.5 + (rnd() - 0.5) * 0.2, yaw: yaw, sc: sc,
        sx: isRock(kind) ? 0.9 + rnd() * 0.2 : 1, tint: 0.9 + rnd() * 0.18 });
    }
    // kiezels rond rotsblokken, formaties (niet de puinwaaier en klif) en steenafzettingen
    const anchors = out.filter(c => c.kind !== 'scree' && c.kind !== 'cliff').map(c => ({ k: c.k, x: c.x, z: c.z, r: INFO[c.kind].r * c.sc, n: FORMS.indexOf(c.kind) >= 0 ? 2 : 1 }));
    for (let k = 0; k < N * N; k++) { const o = w.rock[k]; if (o && !o.dead) anchors.push({ k: k, x: o.x, z: o.z, r: 0.34, n: 1, dep: true }); }
    for (const A of anchors) {
      const cnt = A.n + Math.floor(rnd() * 2.5);
      for (let q = 0; q < cnt; q++) {
        const a = rnd() * Math.PI * 2, d = A.r + 0.03 + rnd() * 0.2;
        const x = A.x + VE.M.cos(a) * d, z = A.z + VE.M.sin(a) * d, i = Math.floor(x), j = Math.floor(z);
        if (!w.inb(i, j)) continue;
        const kk = j * N + i, t = w.type[kk];
        // op de eigen tegel mag het (buiten de voet van de rots), elders alleen op een vrije tegel
        if (t === 1 || t === 5 || (w.stream && w.stream[kk]) || (kk !== A.k && (busy(kk) || taken[kk]))) continue;
        const kind = PEBBLES[Math.floor(rnd() * PEBBLES.length)];
        out.push({ k: kk, kind: kind, x: x, z: z, yaw: rnd() * Math.PI * 2, sc: 0.7 + rnd() * 0.9, sx: 0.85 + rnd() * 0.3, tint: 0.88 + rnd() * 0.2, dep: kk === A.k && A.dep });
      }
    }
    return out;
  }

  function build(g) {
    const w = g.world;
    if (!KINDS.every(k => GEO[k]) || !VE.groundRock) return null;
    const list = plan(w), by = {};
    const m4 = new THREE.Matrix4(), col = new THREE.Color();
    // grond: de voet volledig onder het terrein; moet hij daarvoor te diep zakken, dan liever niets
    const kept = [];
    for (const c of list) {
      const I = INFO[c.kind], tilt = TILT[c.kind] !== undefined ? TILT[c.kind] : isPeb(c.kind) ? 1 : 0.6;
      const sink = VE.groundRock(w, c.x, c.z, c.yaw, c.sc * c.sx, c.sc, c.sc / c.sx, I, tilt, m4);
      if (sink > (isPeb(c.kind) ? 0.03 : 0.3 * I.h) * c.sc) continue;
      c.m = m4.toArray(new Float32Array(16));
      kept.push(c); (by[c.kind] || (by[c.kind] = [])).push(c);
    }
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const R = { list: kept, inst: {}, byTile: new Map(), meshes: [], tick: 0 };
    for (const kind of KINDS) {
      const L = by[kind] || []; if (!L.length) continue;
      const mesh = new THREE.InstancedMesh(GEO[kind], mat, L.length);
      mesh.setColorAt(0, col.setRGB(1, 1, 1)); mesh.count = 0; mesh.frustumCulled = false;
      mesh.castShadow = !VE.isMobile && !isPeb(kind); mesh.receiveShadow = true; mesh.name = 'crags_' + kind;
      g.root.add(mesh); R.meshes.push(mesh);
      const inst = new VE.Instancer(mesh, L.length, isPeb(kind) ? 0.15 : isRock(kind) ? 0.6 : 1.2);
      L.forEach((c, n) => {
        m4.fromArray(c.m);
        inst.set(n, m4); inst.color(n, col.setRGB(c.tint, c.tint, c.tint * 0.98));
        c.n = n; c.inst = inst;
        const T = R.byTile.get(c.k); if (T) T.push(c); else R.byTile.set(c.k, [c]);
      });
      R.inst[kind] = inst;
    }
    R.dirty = true;
    return R;
  }
  function hide(R, c) { if (c.gone) return; c.inst.kill(c.n); c.gone = true; R.dirty = true; }
  /* bouwen op een tegel: de rotsen daar verdwijnen */
  function clearArea(g, i0, j0, i1, j1) {
    const R = g.crags; if (!R) return;
    const N = VE.N;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const T = R.byTile.get(j * N + i); if (!T) continue;
      for (const c of T) hide(R, c);
      R.byTile.delete(j * N + i);
    }
  }
  VE.cragClear = clearArea;

  /* koppelen: na het maken van een wereld (of zodra het model binnen is), bij elk nieuw gebouw, en in de zichtbaarheidsronde */
  const G = VE.Game.prototype, init0 = G.init, place0 = G.placeBuilding;
  G.init = function (save) { init0.call(this, save); this.crags = null; try { this.crags = build(this); } catch (e) { console.warn('[Village Empire] rotsen', e); } };
  G.placeBuilding = function (t, i, j, done) {
    const b = place0.apply(this, arguments);
    if (b && this.crags) { const sz = (VE.DEFS[t] && VE.DEFS[t].size) || 1; clearArea(this, i - 1, j - 1, i + sz, j + sz + 1); }
    return b;
  };
  const sync0 = VE.natureSync;
  if (sync0) {
    VE.natureSync = function (g, camera) {
      sync0(g, camera);
      const R = g.crags; if (!R) return;
      // af en toe: weg waar inmiddels een boom, akker, pad of gebouw is gekomen (geen rare overlappingen)
      if (++R.tick % 40 === 0) {
        const w = g.world, P = w.paths;
        for (const c of R.list) if (!c.gone) {
          const k = c.k;
          if (w.tree[k] || w.field[k] || w.bld[k] || w.road[k] || w.door[k] || (w.rock[k] && !c.dep) || (w.lmk && w.lmk[k])) hide(R, c);
          else if (P && P.stageOf(P.tileValue(k)) >= 3) hide(R, c);        // uitgesleten pad: de dorpelingen hebben de stenen opzij gelegd
        }
      }
      if (!R.fr) R.fr = new THREE.Frustum();
      const e = camera.matrixWorld.elements, key = Math.round(e[12] * 2) + ',' + Math.round(e[14] * 2) + ',' + Math.round(e[13] * 2) + ',' + Math.round(e[8] * 30) + ',' + Math.round(e[10] * 30);
      if (key === R.key && !R.dirty) return;
      R.key = key; R.dirty = false;
      R.fr.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const k in R.inst) { const n = R.inst[k].sync(R.fr, 1.4); R.inst[k].mesh.visible = n > 0; }
    };
  }
})(window.VE);
