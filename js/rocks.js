/* Village Empire — © 2026 Brakeco Games. All rights reserved.
   Winbare steenafzettingen voor de groeve (Blender: public/models/deposits.glb, tools/blender/models/deposits.py),
   en de gedeelde plaatsing van rotsen op het terrein (ook voor js/crags.js).

   - Vijf steensoorten (graniet, zandsteen, kalksteen, leisteen, basalt). De soort volgt de streek: per gebied van
     ~7 tegels vooral één soort, met af en toe een andere; op de vulkaan basalt, in de bergen leisteen/graniet, aan
     de kust zand- en kalksteen. Geen opslag nodig: de soort volgt uit de tegel (oude saves laden gewoon).
   - Drie stadia per soort: vol, deels gewonnen, bijna op. Daarnaast krimpt de afzetting een beetje per gewonnen
     steen, zodat elke slag van de steenhouwer zichtbaar is. Op = weg, met een paar steenschilfers (puin) ervoor in
     de plaats; die verdwijnen weer als daar later iets komt (gebouw, akker, boom).
   - Spelregels blijven gelijk: w.rock, hoeveelheden, bereikbaarheid, het kiezen door de groeve, opslaan en laden
     zitten in world.js/sim.js en zijn niet veranderd. Alleen het tekenen gaat hier.
   - Plaatsing (VE.groundRock): de rots volgt de helling deels, en zakt zo ver dat elk punt van zijn voet (de vlakke
     onderkant, DEPTH onder het maaiveld in het model) onder het terrein zit: nooit een zwevende rand op een helling.
   - Tekenen: één InstancedMesh per soort+stadium (gedeelde geometrie, één gedeeld materiaal), groeit mee.
   Lukt het laden niet, dan blijft het oude procedurele rotsblok (world.js) in gebruik. */
'use strict';
(function (VE) {
  const URL = 'public/models/deposits.glb' + (VE.VERSION ? '?v=' + VE.VERSION : '');
  const KEYS = [];
  for (let v = 1; v <= 5; v++) for (let s = 0; s < 3; s++) KEYS.push(v + '_' + s);
  const GEO = {}, INFO = {};
  const UP = new THREE.Vector3(0, 1, 0), _n = new THREE.Vector3(), _v = new THREE.Vector3(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _c = new THREE.Color();
  const MARGIN = 0.012;

  /* voet van een model: de punten van de vlakke onderkant (laagste hoekpunten), straal en hoogte */
  function footInfo(geo) {
    const a = geo.attributes.position.array;
    let minY = 1e9, maxY = -1e9, r = 0;
    for (let i = 0; i < a.length; i += 3) { minY = Math.min(minY, a[i + 1]); maxY = Math.max(maxY, a[i + 1]); r = Math.max(r, Math.hypot(a[i], a[i + 2])); }
    const seen = new Set(), pts = [];
    for (let i = 0; i < a.length; i += 3) {
      if (a[i + 1] > minY + 0.004) continue;
      const key = Math.round(a[i] * 200) + ',' + Math.round(a[i + 2] * 200);
      if (seen.has(key)) continue;
      seen.add(key); pts.push(a[i], a[i + 1], a[i + 2]);
    }
    // ook de buitenrand op maaiveldhoogte (y = 0) iets onder de grond houden kan niet: die steekt erboven uit.
    // Wel: elk punt van de onderkant, zodat het model overal doorloopt tot onder het terrein.
    return { bottom: new Float32Array(pts), r: r, h: maxY, minY: minY };
  }
  VE.footInfo = footInfo;

  /* Matrix voor een rots op (x, z): draaiing yaw, schaal (sx, sy, sz), volgt de helling voor `tilt` (0..1), en
     zakt zo ver als nodig is om de hele voet onder het terrein te krijgen. Geeft hoeveel hij extra zakte. */
  function groundRock(w, x, z, yaw, sx, sy, sz, info, tilt, out) {
    const r = Math.max(0.15, info.r * Math.max(sx, sz) * 0.8);
    const hx = (w.heightAt(x + r, z) - w.heightAt(x - r, z)) / (2 * r), hz = (w.heightAt(x, z + r) - w.heightAt(x, z - r)) / (2 * r);
    _n.set(-hx * tilt, 1, -hz * tilt).normalize();
    _q1.setFromUnitVectors(UP, _n); _q2.setFromAxisAngle(UP, yaw); _q1.multiply(_q2);
    out.compose(_p.set(x, w.heightAt(x, z), z), _q1, _s.set(sx, sy, sz));
    const B = info.bottom;
    let def = -1e9;
    for (let i = 0; i < B.length; i += 3) {
      _v.set(B[i], B[i + 1], B[i + 2]).applyMatrix4(out);
      def = Math.max(def, _v.y - w.heightAt(_v.x, _v.z) + MARGIN);
    }
    if (def > 0) out.elements[13] -= def;
    return Math.max(0, def);
  }
  VE.groundRock = groundRock;

  /* hoe ver zit de voet van een geplaatst exemplaar boven het terrein (> 0 = zweeft); voor de tests */
  VE.rockFloat = function (w, info, m4) {
    const B = info.bottom; let worst = -1e9;
    for (let i = 0; i < B.length; i += 3) { _v.set(B[i], B[i + 1], B[i + 2]).applyMatrix4(m4); worst = Math.max(worst, _v.y - w.heightAt(_v.x, _v.z)); }
    return worst;
  };

  /* Alle exemplaren van één model: volledige lijst (matrix, kleur, plek) die meegroeit, en een InstancedMesh met
     alleen wat in beeld is (zoals VE.Instancer bij de bomen). Verwijderen verplaatst het laatste exemplaar naar het
     gat (owner.di wordt bijgewerkt). */
  const _sph = new THREE.Sphere();
  class Pool {
    constructor(geo, mat, root, name, shadow) {
      this.geo = geo; this.mat = mat; this.root = root; this.name = name; this.shadow = shadow;
      geo.computeBoundingSphere(); this.r = geo.boundingSphere.radius + geo.boundingSphere.center.length();
      this.n = 0; this.cap = 0; this.owner = []; this.mesh = null; this.grow(16);
    }
    grow(cap) {
      const M = new Float32Array(cap * 16), C = new Float32Array(cap * 3), S = new Float32Array(cap);
      if (this.M) { M.set(this.M); C.set(this.C); S.set(this.S); }
      this.M = M; this.C = C; this.S = S; this.cap = cap;
      const m = new THREE.InstancedMesh(this.geo, this.mat, cap);
      m.setColorAt(0, _c.setRGB(1, 1, 1)); m.count = 0; m.visible = false;
      m.frustumCulled = false; m.castShadow = this.shadow; m.receiveShadow = true; m.name = this.name;
      if (this.mesh) this.root.remove(this.mesh);
      this.mesh = m; this.root.add(m); this.dirty = true;
    }
    put(i, m4, col) {
      m4.toArray(this.M, i * 16);
      const e = m4.elements; this.S[i] = Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10]));
      if (col) { this.C[i * 3] = col.r; this.C[i * 3 + 1] = col.g; this.C[i * 3 + 2] = col.b; }
      this.dirty = true;
    }
    add(o, m4, col) {
      if (this.n >= this.cap) this.grow(this.cap * 2);
      const i = this.n++;
      this.put(i, m4, col); this.owner[i] = o;
      return i;
    }
    set(i, m4) { this.put(i, m4, null); }
    remove(i) {
      const last = --this.n;
      if (i !== last) {
        this.M.copyWithin(i * 16, last * 16, last * 16 + 16); this.C.copyWithin(i * 3, last * 3, last * 3 + 3); this.S[i] = this.S[last];
        const o = this.owner[last]; this.owner[i] = o; o.di = i;
      }
      this.owner[last] = null; this.dirty = true;
    }
    /* alleen de exemplaren in beeld naar de GPU (fr = camera-frustum; zonder: alles) */
    sync(fr) {
      const im = this.mesh.instanceMatrix.array, ic = this.mesh.instanceColor.array, M = this.M;
      let c = 0;
      for (let i = 0; i < this.n; i++) {
        if (fr) {
          _sph.center.set(M[i * 16 + 12], M[i * 16 + 13], M[i * 16 + 14]); _sph.radius = this.r * this.S[i] + 0.3;
          if (!fr.intersectsSphere(_sph)) continue;
        }
        im.set(M.subarray(i * 16, i * 16 + 16), c * 16); ic.set(this.C.subarray(i * 3, i * 3 + 3), c * 3); c++;
      }
      const m = this.mesh; m.count = c; m.visible = c > 0;
      m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
      this.dirty = false;
      return c;
    }
  }

  const hash = (a, b, c) => { let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 0x27d4eb2d)) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return (h ^ (h >>> 16)) >>> 0; };
  /* steensoort: volgt de streek (en de ondergrond), soms een andere ertussen */
  function variantOf(w, o) {
    if (o.v) return o.v;
    const N = VE.N, k = o.k, i = k % N, j = (k / N) | 0, seed = (w.seed | 0) >>> 0;
    let pick;
    if (w.volc && w.volc[k]) pick = [5, 5, 5, 1, 5];
    else if (w.type[k] === 2 || (w.mount && w.mount[k] > 0.35)) pick = [4, 1, 4, 5, 1];
    else if (w.type[k] === 3) pick = [2, 3, 2, 3, 1];
    else pick = [1, 3, 2, 1, 4];
    const reg = hash((i / 7) | 0, (j / 7) | 0, seed), own = hash(i, j, seed ^ 0x5bd1e995);
    o.v = own % 100 < 18 ? pick[(own >>> 8) % 5] : pick[reg % 5];
    o.tint = 0.93 + ((own >>> 16) % 100) / 100 * 0.12;
    return o.v;
  }

  function stageOf(o) {
    const f = Math.max(0, o.amount) / (o.max || 8);
    if (f > 0.67) return [0, (f - 0.67) / 0.33];
    if (f > 0.34) return [1, (f - 0.34) / 0.33];
    return [2, f / 0.34];
  }

  let sharedMat = null;
  function attach(nat) {
    if (nat.dep || !GEO['1_0']) return;
    sharedMat = sharedMat || new THREE.MeshLambertMaterial({ vertexColors: true });
    const pools = {};
    for (const k of KEYS) pools[k] = new Pool(GEO[k], sharedMat, nat.root, 'deposit_' + k, true);
    pools.rubble = new Pool(GEO.rubble, sharedMat, nat.root, 'deposit_rubble', !VE.isMobile);
    nat.dep = { pools: pools, rubble: [], tick: 0, dirty: true };
    nat.rockMesh.visible = false;
    for (const o of nat.rocks) if (!o.dead) nat.setRockM(o);
    for (const k in pools) pools[k].sync(null);
  }

  function place(nat, o) {
    const w = nat.w, v = variantOf(w, o), [st, local] = stageOf(o), key = v + '_' + st;
    const base = 1.12 + (Math.max(0.9, Math.min(1.25, o.sc || 1)) - 0.9) * 0.6;   // 1,12 … 1,33
    const s = base * (0.9 + 0.1 * Math.max(0, Math.min(1, local)));
    groundRock(w, o.x, o.z, o.rot || 0, s, s, s, INFO[key], 0.6, _m);
    const P = nat.dep.pools;
    // na een snapshot verwijzen dk/di nog naar de pools van het oude spel: dan geldt het blok als niet geplaatst
    if (o.dk && !(P[o.dk] && P[o.dk].owner[o.di] === o)) o.dk = null;
    if (o.dk !== key) {
      if (o.dk) P[o.dk].remove(o.di);
      o.dk = key; o.di = P[key].add(o, _m, _c.setRGB(o.tint, o.tint, o.tint * 0.99));
    } else P[key].set(o.di, _m);
    o.m = o.m || new Float32Array(16); _m.toArray(o.m);
  }
  function unplace(nat, o) {
    if (!o.dk) return;
    const p = nat.dep.pools[o.dk]; if (!p || p.owner[o.di] !== o) { o.dk = null; return; }
    nat.dep.pools[o.dk].remove(o.di); o.dk = null;
  }
  function addRubble(nat, o) {
    const w = nat.w, R = { k: o.k, x: o.x, z: o.z, dk: 'rubble', di: -1, m: new Float32Array(16) };
    const s = 0.85 + (o.tint || 1) * 0.2;
    groundRock(w, o.x, o.z, (o.rot || 0) + 1.3, s, s, s, INFO.rubble, 0.9, _m);
    R.di = nat.dep.pools.rubble.add(R, _m, _c.setRGB(o.tint || 1, o.tint || 1, o.tint || 1));
    _m.toArray(R.m);
    nat.dep.rubble.push(R);
  }

  const NP = VE.Nature.prototype, setRockM0 = NP.setRockM, mine0 = NP.mineRock, update0 = NP.update;
  NP.setRockM = function (o) {
    if (!this.dep) return setRockM0.call(this, o);
    place(this, o);
  };
  NP.mineRock = function (o) {
    mine0.call(this, o);
    if (!this.dep || !o.dead) return;
    unplace(this, o);
    const w = this.w, k = o.k;
    // puin alleen als de steen echt op is gewonnen (niet als er een gebouw of bijzondere plek op komt)
    if (!w.bld[k] && !(w.lmk && w.lmk[k])) addRubble(this, o);
  };
  NP.update = function () {
    update0.apply(this, arguments);
    const D = this.dep; if (!D) return;
    // puin opruimen waar later iets komt
    if (D.rubble.length && ++D.tick % 30 === 0) {
      const w = this.w;
      D.rubble = D.rubble.filter(R => {
        const k = R.k;
        if (w.bld[k] || w.field[k] || w.tree[k] || w.rock[k] || w.door[k] || (w.lmk && w.lmk[k])) { D.pools.rubble.remove(R.di); return false; }
        return true;
      });
    }
    for (const k in D.pools) if (D.pools[k].dirty) D.dirty = true;
  };
  /* per frame: bij een camerabeweging of wijziging alleen de afzettingen in beeld tekenen */
  const sync0 = VE.natureSync;
  if (sync0) VE.natureSync = function (g, camera) {
    sync0(g, camera);
    const D = g.nature && g.nature.dep; if (!D) return;
    const e = camera.matrixWorld.elements, key = Math.round(e[12] * 2) + ',' + Math.round(e[14] * 2) + ',' + Math.round(e[13] * 2) + ',' + Math.round(e[8] * 30) + ',' + Math.round(e[10] * 30);
    let dirty = D.dirty; for (const k in D.pools) if (D.pools[k].dirty) dirty = true;
    if (key === D.key && !dirty) return;
    D.key = key; D.dirty = false;
    D.fr = D.fr || new THREE.Frustum();
    D.fr.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const k in D.pools) D.pools[k].sync(D.fr);
  };

  const ready = (VE.loadGlb ? VE.loadGlb(URL) : Promise.reject(new Error('geen loader'))).then(gltf => {
    for (const k of KEYS.concat(['rubble'])) {
      const n = gltf.scene.getObjectByName('deposit_' + k);
      if (!n) throw new Error('node deposit_' + k + ' ontbreekt');
      GEO[k] = VE.bakeGlbNode(n, 1300 + k.charCodeAt(0) * 7 + k.length);
      INFO[k] = footInfo(GEO[k]);
    }
    VE.depositSource = 'glb';
    const g = VE.game; if (g && g.nature) attach(g.nature);
  }).catch(e => { VE.depositSource = 'procedural'; console.warn('[Village Empire] steenafzettingen niet geladen, oud rotsblok blijft', e && e.message || e); });
  VE.depositsReady = ready;
  VE.depositInfo = INFO;

  const G = VE.Game.prototype, init0 = G.init;
  G.init = function (save) { init0.call(this, save); if (this.nature) attach(this.nature); };
})(window.VE);
