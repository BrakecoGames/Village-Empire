/* Village Empire — © 2026 Brakeco Games. All rights reserved.
   Winbare steenafzettingen voor de groeve: rotsen uit KayKit Forest Nature Pack (Kay Lousberg, CC0), bewerkt in
   Blender (public/models/deposits.glb, tools/blender/models/deposits.py), en de gedeelde plaatsing van rotsen op het
   terrein (ook voor js/crags.js).

   - Elke tegel met steen is een groepje: één hoofdsteen, een paar kleinere aan de voet, en soms een steen op de grens
     met een buurtegel die ook steen heeft. Vorm, maat, plek, draaiing en kanteling verschillen per steen, zodat
     buurtegels in elkaar overlopen en het tegelraster niet te zien is. Hoe meer buren, hoe groter de hoofdsteen:
     de grootste liggen dus meestal midden in de groep.
   - Alles volgt uit de tegel, de wereld-seed en wat er nu in w.rock staat (layout()): geen opslag, geen trekking uit
     het toeval van het spel. Na opslaan en laden, en op elk apparaat, staat elke steen op dezelfde plek.
   - Vijf steensoorten (graniet, zandsteen, kalksteen, leisteen, basalt) zijn kleuren per exemplaar op dezelfde
     vormen. De soort volgt de streek: vulkaan basalt, bergen leisteen/graniet, kust zand- en kalksteen. Leisteen en
     basalt krijgen vaker een gelaagd, hoekig brok.
   - Winnen: bij elke gewonnen steen slinkt de hoofdsteen, en verdwijnen de kleine één voor één. Vanaf twee derde
     toont de hoofdsteen grote, lichte hakvlakken; op het laatst ligt er puin omheen, en dat blijft liggen als hij op is.
   - Spelregels blijven gelijk: w.rock, hoeveelheden, bereikbaarheid, het kiezen door de groeve, opslaan en laden
     zitten in world.js/sim.js. VE.rockStand geeft de steenhouwer zijn plek naast de hoofdsteen (js/sim.js).
   - Plaatsing (VE.groundRock): de rots volgt de helling deels, en zakt zo ver dat elk punt van zijn voet (de vlakke
     onderkant in het model) onder het terrein zit: nooit een zwevende rand op een helling.
   - Tekenen: één InstancedMesh per vorm (gedeelde geometrie, één gedeeld materiaal), groeit mee.
   Lukt het laden niet, dan blijft het oude procedurele rotsblok (world.js) in gebruik. */
'use strict';
(function (VE) {
  const URL = 'public/models/deposits.glb' + (VE.VERSION ? '?v=' + VE.VERSION : '');
  const KEYS = ['b1', 'b2', 'b3', 'h1', 'h2', 'h3', 'a1', 'a2', 'g1', 'g2', 'm1', 'm2'];   // zie deposits.py
  const GEO = {}, INFO = {};
  const UP = new THREE.Vector3(0, 1, 0), _n = new THREE.Vector3(), _v = new THREE.Vector3(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _c = new THREE.Color();
  const MARGIN = 0.012;

  /* voet van een model: de punten van de vlakke onderkant (laagste hoekpunten), straal en hoogte */
  function footInfo(geo) {
    const a = geo.attributes.position.array;
    let minY = 1e9, maxY = -1e9, r = 0;
    for (let i = 0; i < a.length; i += 3) { minY = Math.min(minY, a[i + 1]); maxY = Math.max(maxY, a[i + 1]); r = Math.max(r, VE.M.hypot(a[i], a[i + 2])); }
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
     zakt zo ver als nodig is om de hele voet onder het terrein te krijgen. Geeft hoeveel hij extra zakte.
     (lx, lz): eigen scheefstand, los van de helling. */
  function groundRock(w, x, z, yaw, sx, sy, sz, info, tilt, out, lx, lz) {
    const r = Math.max(0.15, info.r * Math.max(sx, sz) * 0.8);
    const hx = (w.heightAt(x + r, z) - w.heightAt(x - r, z)) / (2 * r), hz = (w.heightAt(x, z + r) - w.heightAt(x, z - r)) / (2 * r);
    _n.set(-hx * tilt + (lx || 0), 1, -hz * tilt + (lz || 0)).normalize();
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
      const e = m4.elements; this.S[i] = Math.max(VE.M.hypot(e[0], e[1], e[2]), VE.M.hypot(e[4], e[5], e[6]), VE.M.hypot(e[8], e[9], e[10]));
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
      VE.upInst(m, c);
      this.dirty = false;
      return c;
    }
  }

  const hash = (a, b, c) => { let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 0x27d4eb2d)) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return (h ^ (h >>> 16)) >>> 0; };
  /* steensoort: volgt de streek (en de ondergrond), soms een andere ertussen */
  function variantOf(w, k) {
    const N = VE.N, i = k % N, j = (k / N) | 0, seed = (w.seed | 0) >>> 0;
    let pick;
    if (w.volc && w.volc[k]) pick = [5, 5, 5, 1, 5];
    else if (w.type[k] === 2 || (w.mount && w.mount[k] > 0.35)) pick = [4, 1, 4, 5, 1];
    else if (w.type[k] === 3) pick = [2, 2, 3, 2, 2];
    else pick = [1, 3, 2, 1, 4];
    const reg = hash((i / 7) | 0, (j / 7) | 0, seed), own = hash(i, j, seed ^ 0x5bd1e995);
    return own % 100 < 18 ? pick[(own >>> 8) % 5] : pick[reg % 5];
  }
  // kleur per soort, gedeeld door het neutrale grijs van het model (docs/STIJLGIDS.md: natuursteen)
  const COLOR = [null, 0x99938b, 0xb1986f, 0xaca695, 0x828993, 0x57534f].map(h => h && [((h >> 16) & 255) / 191, ((h >> 8) & 255) / 187, (h & 255) / 180]);

  /* ---------- waar ligt wat (puur: tegel + seed + w.rock; geen model nodig, dus overal gelijk) ---------- */
  const NB = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
  const live = (w, i, j) => { if (!w.inb(i, j)) return null; const o = w.rock[j * VE.N + i]; return o && !o.dead ? o : null; };
  const steps = o => Math.max(0, Math.min(8, Math.ceil(o.amount / (o.max || 8) * 8 - 1e-6)));      // 8 = vol … 0 = op
  const SIZE = [0.44, 0.5, 0.58, 0.68, 0.78, 0.86, 0.92, 0.96, 1];                                // maat van de hoofdsteen per stap
  const HEWN = 5, RUBBLE = 3;                                                                      // vanaf deze stap: hakvlakken, puin
  /* één groep: M = hoofdsteen, S = stenen aan de voet; elke steen: vorm f, plek x z, doorsnede d, rek sx sy sz,
     draaiing yaw, scheefstand lx lz, tint t, en (S) de stap vanaf waar hij weg is (gone) */
  function layout(w, o) {
    const N = VE.N, k = o.k, i = k % N, j = (k / N) | 0, seed = (w.seed | 0) >>> 0, R = VE.rng(hash(i, j, seed ^ 0x3c6ef372)), v = variantOf(w, k);
    let nb = 0; for (const d of NB) if (live(w, i + d[0], j + d[1])) nb++;
    const u = R(), t = Math.min(1, 0.6 * u * u + 0.55 * Math.min(1, nb / 4)), D = 0.38 + 0.46 * t;
    const ang = (v === 4 || v === 5) && R() < 0.6, wob = (R() - 0.5) * 0.3, a = R() * Math.PI * 2, off = Math.max(0, 0.49 - D * 0.54) * (0.35 + 0.65 * R());
    const M = { f: ang ? 'a' + (1 + Math.floor(R() * 2)) : 'b' + (1 + Math.floor(R() * 3)), x: i + 0.5 + VE.M.cos(a) * off, z: j + 0.5 + VE.M.sin(a) * off, d: D,
      sx: 1 + wob, sy: 0.82 + R() * 0.42, sz: 1 - wob * 0.8, yaw: R() * Math.PI * 2, lx: (R() - 0.5) * 0.34, lz: (R() - 0.5) * 0.34, t: 0.93 + R() * 0.12 };
    const S = [], n = 1 + Math.floor(R() * 2.4) + (t > 0.55 ? 1 : 0);
    const small = (x, z, d) => { const q = (R() - 0.5) * 0.44; return { f: 'm' + (1 + Math.floor(R() * 2)), x: x, z: z, d: d, sx: 1 + q, sy: 0.75 + R() * 0.55, sz: 1 - q * 0.8, yaw: R() * Math.PI * 2, lx: (R() - 0.5) * 0.5, lz: (R() - 0.5) * 0.5, t: 0.9 + R() * 0.18, gone: 0 }; };
    let b = R() * Math.PI * 2;
    for (let q = 0; q < n; q++) {
      const d = q === 0 ? D * (0.42 + R() * 0.24) : 0.13 + R() * R() * 0.2;
      // tegen de hoofdsteen aan, of (een kwart) los ervan; ongelijk verdeeld rondom
      const r = D * 0.46 + d * (0.12 + R() * 0.4) + (R() < 0.27 ? 0.08 + R() * 0.17 : 0);
      const dx = VE.clamp(M.x - i - 0.5 + VE.M.cos(b) * r, -0.62, 0.62), dz = VE.clamp(M.z - j - 0.5 + VE.M.sin(b) * r, -0.62, 0.62);
      S.push(small(i + 0.5 + dx, j + 0.5 + dz, d));
      b += R() < 0.55 ? 0.5 + R() * 0.6 : 1.5 + R() * 2.2;
    }
    S.sort((p, q) => p.d - q.d); S.forEach((p, q) => { p.gone = 7 - Math.floor(q * 5 / S.length); });
    // op de grens met een buurtegel die ook steen heeft: groepen lopen in elkaar over
    for (const e of [[1, 0, 0.55], [0, 1, 0.55], [1, 1, 0.3], [-1, 1, 0.3]]) {
      const h = R(), lx = (R() - 0.5) * 0.36, lz = (R() - 0.5) * 0.36, d = 0.2 + R() * 0.26, p = small(i + 0.5 + e[0] * 0.5 + lx, j + 0.5 + e[1] * 0.5 + lz, d), o2 = live(w, i + e[0], j + e[1]);
      if (h < e[2] && o2) { p.gone = 4; p.o2 = o2; S.push(p); }
    }
    return { k: k, v: v, M: M, S: S };
  }
  const shown = (p, n) => n > p.gone && (!p.o2 || steps(p.o2) > p.gone);
  VE.rockLayout = layout;

  /* Plek voor de steenhouwer: naast de hoofdsteen, aan de kant van tegel ek (waar hij vandaan komt), op slagafstand van
     zijn houweel, en niet in een andere steen. Geeft [x, z, kijkpunt x, kijkpunt z]. Zelfde uitkomst op elk apparaat. */
  const REACH = 0.25;                                                       // midden van de steenhouwer tot de steen (houweelpunt: 0,36)
  const CUTDIR = { b1: 0.5, b2: 2.3, b3: 5.4, a1: 1.1, a2: 4.2 };           // hier is de zijkant weggehakt (deposits.py)
  function radius(M, n, a) {
    const c = VE.M.cos(M.yaw), s = VE.M.sin(M.yaw), wx = VE.M.cos(a), wz = VE.M.sin(a), lx = c * wx - s * wz, lz = s * wx + c * wz;   // wereld → model
    const ux = lx / M.sx, uz = lz / M.sz, L = VE.M.hypot(ux, uz);
    let r = (M.f[0] === 'a' ? 0.41 : 0.46) / L;                              // ellips
    if (n <= HEWN) { const e = CUTDIR[M.f], q = ux * VE.M.cos(e) - uz * VE.M.sin(e); if (q > 0.01) r = Math.min(r, 0.22 / q); }
    return r * M.d * SIZE[n];
  }
  VE.rockStand = function (w, o, ek) {
    const N = VE.N, i = o.k % N, j = (o.k / N) | 0, n = steps(o), L = layout(w, o), M = L.M;
    const di = VE.clamp((ek % N) - i, -1, 1), dj = VE.clamp(((ek / N) | 0) - j, -1, 1);
    const near = L.S.filter(p => shown(p, n)).map(p => [p.x, p.z, p.d * 0.45]);
    for (const d of NB) { const q = live(w, i + d[0], j + d[1]); if (!q) continue; const nq = steps(q), G = layout(w, q); near.push([G.M.x, G.M.z, G.M.d * 0.5 * SIZE[nq]]); for (const p of G.S) if (shown(p, nq)) near.push([p.x, p.z, p.d * 0.45]); }
    const base = VE.M.atan2(j + 0.5 + dj * 0.6 - M.z, i + 0.5 + di * 0.6 - M.x);
    const hm = w.heightAt(M.x, M.z);
    let best = null, bs = 1e9;
    for (let q = 0; q <= 10; q++) {
      const a = base + (q % 2 ? 1 : -1) * Math.ceil(q / 2) * 0.24, r = radius(M, n, a) + REACH, x = M.x + VE.M.cos(a) * r, z = M.z + VE.M.sin(a) * r;
      const ti = Math.floor(x), tj = Math.floor(z), own = ti === i && tj === j;
      let sc = q * 0.02 + Math.max(0, Math.abs(w.heightAt(x, z) - hm) - 0.1) * 1.5;               // liever niet ver boven of onder de steen
      if (!w.inb(ti, tj) || (!own && !w.walkable(tj * N + ti))) sc += 5;
      for (const p of near) { const g = p[2] + 0.1 - VE.M.hypot(x - p[0], z - p[1]); if (g > 0) sc += g * 6; }
      if (sc < bs) { bs = sc; best = [x, z, M.x, M.z]; }
    }
    return best;
  };
  VE.rockMid = (w, o) => { const M = layout(w, o).M; return [M.x, M.z]; };

  /* ---------- tekenen ---------- */
  let sharedMat = null;
  function attach(nat) {
    if (nat.dep || !GEO.b1) return;
    sharedMat = sharedMat || new THREE.MeshLambertMaterial({ vertexColors: true });
    const pools = {};
    for (const k of KEYS) pools[k] = new Pool(GEO[k], sharedMat, nat.root, 'deposit_' + k, true);
    pools.rubble = new Pool(GEO.rubble, sharedMat, nat.root, 'deposit_rubble', !VE.isMobile);
    nat.dep = { pools: pools, groups: new Map(), rubble: [], tick: 0, dirty: true };
    nat.rockMesh.visible = false;
    for (const o of nat.rocks) if (!o.dead) place(nat, o);
    for (const k in pools) pools[k].sync(null);
  }
  /* hier mag geen steen overheen vallen: gebouw, ingang, akker, pad, water of bijzondere plek */
  function blocked(w, k) {
    return !!(w.bld[k] || w.door[k] || w.field[k] || w.road[k] || w.type[k] === 1 || w.type[k] === 5 || (w.lmk && w.lmk[k]) || (w.stream && w.stream[k]) || (w.paths && w.paths.stageOf(w.paths.tileValue(k)) >= 3));
  }
  /* bezette buurtegels als getal: verandert dat, dan wordt de groep opnieuw gelegd */
  function maskOf(w, k) {
    const N = VE.N, i = k % N, j = (k / N) | 0; let m = 0;
    NB.forEach((d, q) => { if (w.inb(i + d[0], j + d[1])) { const n = (j + d[1]) * N + i + d[0]; if (blocked(w, n)) m |= 1 << q; else if (w.tree[n]) m |= 256 << q; } });
    return m;
  }
  function fits(w, k, p, mask) {
    if (!mask) return true;
    const N = VE.N, i = k % N, j = (k / N) | 0, r = p.d * 0.52;
    for (let q = 0; q < 8; q++) {
      const a = i + NB[q][0], b = j + NB[q][1];
      if (mask & (1 << q)) { const dx = Math.max(a - p.x, 0, p.x - a - 1), dz = Math.max(b - p.z, 0, p.z - b - 1); if (dx * dx + dz * dz < r * r) return false; }
      // boom: het midden van zijn tegel, niet T.x/T.z (een boom krijgt na het laden een ander plekje binnen zijn tegel)
      if (mask & (256 << q) && VE.M.sq(a + 0.5 - p.x) + VE.M.sq(b + 0.5 - p.z) < VE.M.sq(r + 0.2)) return false;
    }
    return true;
  }
  function put(nat, G, key, p, s, tilt, main) {
    const at = sy => groundRock(nat.w, p.x, p.z, p.yaw, s * p.sx, s * sy, s * p.sz, INFO[key], tilt, _m, p.lx, p.lz);
    const sink = at(p.sy);
    if (main && key !== 'rubble' && sink > INFO[key].h * s * p.sy * 0.35) at(p.sy * 1.45);      // steil: hoger, zodat hij goed te zien blijft
    if (!main && sink > INFO[key].h * s * p.sy * 0.55) return null;           // op een knik in het terrein bijna begraven: liever niets
    const C = COLOR[G.v], q = { key: key, di: -1, m: _m.toArray(new Float32Array(16)), d: s, main: !!main };
    q.di = nat.dep.pools[key].add(q, _m, _c.setRGB(C[0] * p.t, C[1] * p.t, C[2] * p.t));
    G.parts.push(q);
    return q;
  }
  function clear(nat, k) {
    const G = nat.dep.groups.get(k); if (!G) return;
    for (const q of G.parts) nat.dep.pools[q.key].remove(q.di);
    nat.dep.groups.delete(k);
  }
  function place(nat, o) {
    const w = nat.w, L = layout(w, o), n = steps(o), M = L.M, s = M.d * SIZE[n], hewn = n <= HEWN;
    clear(nat, o.k);
    const G = { k: o.k, o: o, v: L.v, n: n, mask: maskOf(w, o.k), parts: [] };
    nat.dep.groups.set(o.k, G);
    put(nat, G, hewn ? (M.f[0] === 'a' ? 'g' : 'h') + M.f[1] : M.f, M, s, 0.6, true);
    for (const p of L.S) if (shown(p, n) && fits(w, o.k, p, G.mask)) put(nat, G, p.f, p, p.d, 0.85, false);
    if (n <= RUBBLE) put(nat, G, 'rubble', rubbleAt(M), 0.9 + M.d * 0.5, 0.9, false);
  }
  const rubbleAt = M => ({ x: M.x, z: M.z, yaw: M.yaw + 1.3, sx: 1, sy: 1, sz: 1, lx: 0, lz: 0, t: M.t });
  function around(nat, k) {
    const N = VE.N, i = k % N, j = (k / N) | 0;
    for (const d of NB) { const q = live(nat.w, i + d[0], j + d[1]); if (q && nat.dep.groups.has(q.k)) place(nat, q); }
  }
  function addRubble(nat, o) {
    const L = layout(nat.w, o), R = { k: o.k, v: L.v, parts: [] };
    const q = put(nat, R, 'rubble', rubbleAt(L.M), 0.9 + L.M.d * 0.5, 0.9, true);
    nat.dep.rubble.push({ k: o.k, q: q, m: q.m });
  }
  /* voor de tests: de getekende stenen van een tegel */
  VE.rockParts = (g, k) => { const D = g.nature.dep, G = D && D.groups.get(k); return G ? G.parts : []; };

  const NP = VE.Nature.prototype, setRockM0 = NP.setRockM, mine0 = NP.mineRock, update0 = NP.update;
  NP.setRockM = function (o) {
    if (!this.dep) return setRockM0.call(this, o);
    place(this, o);
  };
  NP.mineRock = function (o) {
    mine0.call(this, o);
    if (!this.dep) return;
    const w = this.w, k = o.k;
    if (o.dead) {
      clear(this, k);
      // puin alleen als de steen echt op is gewonnen (niet als er een gebouw of bijzondere plek op komt)
      if (!w.bld[k] && !(w.lmk && w.lmk[k])) addRubble(this, o);
    }
    if (o.dead || steps(o) === 4) around(this, k);                           // stenen op de grens met deze tegel
  };
  NP.update = function () {
    update0.apply(this, arguments);
    const D = this.dep; if (!D) return;
    // puin opruimen waar later iets komt; stenen weg waar een buurtegel bebouwd of een pad wordt
    if (++D.tick % 30 === 0) {
      const w = this.w;
      if (D.rubble.length) D.rubble = D.rubble.filter(R => {
        const k = R.k;
        if (w.bld[k] || w.field[k] || w.tree[k] || w.rock[k] || w.door[k] || (w.lmk && w.lmk[k])) { D.pools.rubble.remove(R.q.di); return false; }
        return true;
      });
      const redo = []; for (const G of D.groups.values()) if (maskOf(w, G.k) !== G.mask) redo.push(G.o);
      for (const o of redo) if (!o.dead) place(this, o);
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
