/* Village Empire — © 2026 Brakeco Games. All rights reserved.
   Waterval tegen een bergwand, met een beekje erboven en eronder (generator 5, alleen nieuwe werelden).

   Wereld (deterministisch uit de seed, in World.generateBig):
   - Plek: aan de voet van een berg, waar het terrein binnen 1,6 tegel 1,25 tot 3 hoger ligt en daarachter nog
     verder oploopt (het water komt echt van hoger). Nooit vrijstaand: achter de waterval is altijd berg.
   - Het terrein wordt daar uitgehouwen: een vlakke richel bovenaan (waar het bovenste beekje aankomt), een steile
     wand en een kom voor de poel. De Blender-rotsen (landmarks.glb: falls_mtn, falls_pool) zitten deels in die
     wand en in de helling ernaast, zodat er geen kieren zijn.
   - Bovenste beekje: een paar tegels de berg op, tot een bron. Onderste beekje: kronkelt bergaf van de poel naar
     de dichtstbijzijnde rivier, meer of zee (kortste pad met voorkeur voor bergaf en wat ruis).
   - Beekjes zijn ondiep: elke eenheid loopt er gewoon doorheen (tegeltype blijft, geen brug, geen omweg). Er kan
     niet op gebouwd worden; wegen mogen erdoor (een voorde). De waterval en poel zelf zijn een landmark (geblokkeerd).
   Weergave: water als shader (stromende lagen, transparantie, schuim, kleurverloop, glans), oevers van natte grond,
   steentjes (Blender, instanced) en goedkope deeltjes (spatten, nevel, rimpels als iemand door het water loopt). */
'use strict';
(function (VE) {
  const TAU = Math.PI * 2;
  const W = VE.World.prototype;

  /* ---------------- wereld: plek kiezen, terrein uithouwen, beekjes ---------------- */
  W.makeFalls = function () {
    const N = VE.N, V1 = N + 1, H = this.H, S = this.starts, F = this.features;
    const C = N / 2, rnd = VE.rng((this.seed ^ 0xfa115) >>> 0), nz = VE.noise(this.seed + 4242);
    F.falls = [];
    this.stream = new Uint8Array(N * N);
    const lava = new Set(this.lavaPath || []);
    const foot = new Uint8Array(N * N);                     // tegels van waterval en poel (landmark)
    const ok = (i, j) => i >= 3 && j >= 3 && i < N - 3 && j < N - 3;
    const fromStarts = (x, z) => { let d = 1e9; for (const s of S) d = Math.min(d, Math.hypot(s.i + 1 - x, s.j + 1 - z)); return d; };
    const DIRS = []; for (let q = 0; q < 8; q++) DIRS.push([Math.cos(q * TAU / 8), Math.sin(q * TAU / 8)]);
    const T = this.type;
    const land = k => T[k] !== 1 && T[k] !== 4 && T[k] !== 5 && !lava.has(k) && !(this.volc && this.volc[k] >= 2);
    const targets = [];
    { const s = S[0], a = s.a, o = [Math.cos(a), Math.sin(a)], t = [-Math.sin(a), Math.cos(a)];
      targets.push([s.i + 1 + o[0] * 26 + t[0] * 8, s.j + 1 + o[1] * 26 + t[1] * 8]); }
    if (N >= 180) { const a = S[1].a + Math.PI * 0.62, r = N * 0.42; targets.push([C + Math.cos(a) * r, C + Math.sin(a) * r]); }

    const ST = this.fallsStats = { base: 0, drop: 0, mount: 0, behind: 0, front: 0, fit: 0, cand: 0, path: 0 };
    for (const tg of targets) {
      // kandidaten: basis (poel) + richting naar de berg
      const cand = [];
      const R = 30;
      for (let j = Math.floor(tg[1] - R); j <= tg[1] + R; j++) for (let i = Math.floor(tg[0] - R); i <= tg[0] + R; i++) {
        if (!ok(i, j)) continue;
        const k = j * N + i, t = T[k];
        if (t !== 0 && t !== 3) continue;
        if (lava.has(k) || (this.volc && this.volc[k])) continue;
        const bx = i + 0.5, bz = j + 0.5;
        if (fromStarts(bx, bz) < 16) continue;
        if (F.falls.some(f => Math.hypot(f.x - bx, f.z - bz) < 30)) continue;
        const Hb = this.heightAt(bx, bz);
        if (Hb < 0.3 || this.slope(i, j) > 0.7) continue;
        ST.base++;
        for (const d of DIRS) {
          const at = (s, u) => [bx + d[0] * s - d[1] * (u || 0), bz + d[1] * s + d[0] * (u || 0)];
          // de richel komt op de hoogte van de helling ~3 tegels verderop: daar is de berg al (de wand wordt uitgehouwen)
          const lip = at(1.6), back = at(3.0), Ht = Math.max(this.heightAt(...lip), this.heightAt(...back) - 0.15), drop = Ht - Hb;
          if (drop < 1.4 || drop > 3.0) { ST.drop++; continue; }
          const li = Math.floor(back[0]), lj = Math.floor(back[1]);
          if (!this.inb(li, lj) || !(T[lj * N + li] === 2 || this.mount[lj * N + li] > 0.3)) { ST.mount++; continue; }
          // achter de richel: berg die verder oploopt (geen dunne rug), niet extreem steil
          let behind = true;
          for (let s = 3.4; s <= 5.6; s += 0.7) { const p = at(s); if (!this.inb(Math.floor(p[0]), Math.floor(p[1])) || this.heightAt(...p) < Ht - 0.25) behind = false; }
          if (!behind || this.heightAt(...at(5.6)) > Ht + 3.6) { ST.behind++; continue; }
          // voorkant open en bergaf
          const fr = at(-1.4), hf = this.heightAt(...fr);
          if (hf > Hb + 0.3 || hf < Hb - 1.0) { ST.front++; continue; }
          // voetafdruk: alles land, niets in de weg
          let fit = true;
          for (let dj = -3; dj <= 3 && fit; dj++) for (let di = -3; di <= 3; di++) {
            const ti = i + di, tj = j + dj; if (!this.inb(ti, tj)) { fit = false; break; }
            const cx = ti + 0.5 - bx, cz = tj + 0.5 - bz, v = cx * d[0] + cz * d[1], u = -cx * d[1] + cz * d[0];
            if (v < -1.2 || v > 2.2 || Math.abs(u) > 1.7) continue;
            if (!land(tj * N + ti)) { fit = false; break; }
          }
          if (!fit) { ST.fit++; continue; }
          const dist = Math.hypot(bx - tg[0], bz - tg[1]);
          cand.push({ i: i, j: j, bx: bx, bz: bz, d: d, Hb: Hb, Ht: Ht, drop: drop, score: Math.abs(drop - 2.5) * 2 + dist / 12 + rnd() * 0.3 });
        }
      }
      cand.sort((a, b) => a.score - b.score);
      ST.cand += cand.length;
      for (const c of cand.slice(0, 60)) {
        const f = this.tryFalls(c, foot, land, fromStarts, nz);
        if (f) { F.falls.push(f); break; }
        ST.path++;
      }
    }
    this.tslope = null;
    return F.falls;
  };

  /* één kandidaat uitwerken: beekjes zoeken en (als het lukt) het terrein uithouwen */
  W.tryFalls = function (c, foot, land, fromStarts, nz) {
    const N = VE.N, V1 = N + 1, H = this.H, T = this.type, d = c.d, bx = c.bx, bz = c.bz;
    const p = [-d[1], d[0]];
    const local = (x, z) => { const cx = x - bx, cz = z - bz; return [cx * p[0] + cz * p[1], cx * d[0] + cz * d[1]]; };   // [u, v]
    // voetafdruk
    const tiles = [];
    for (let j = c.j - 3; j <= c.j + 3; j++) for (let i = c.i - 3; i <= c.i + 3; i++) {
      if (!this.inb(i, j)) continue;
      const [u, v] = local(i + 0.5, j + 0.5);
      if (v >= -1.1 && v <= 2.1 && Math.abs(u) <= 1.6) tiles.push(j * N + i);
    }
    const inFoot = new Set(tiles);
    // bovenste beekje: van de richel de berg op tot een bron
    const ph = (c.i * 7 + c.j * 13) % 10;
    const up = [];
    for (let s = 1; s <= 7; s++) {
      const w = Math.sin(s * 0.9 + ph) * 0.55, x = bx + d[0] * (2.0 + s) + p[0] * w, z = bz + d[1] * (2.0 + s) + p[1] * w;
      const i = Math.floor(x), j = Math.floor(z); if (!this.inb(i, j)) break;
      const k = j * N + i; if (!land(k)) break;
      if (!inFoot.has(k) && (up.length === 0 || up[up.length - 1].k !== k)) up.push({ k: k, x: x, z: z });
      if (this.heightAt(x, z) > c.Ht + 2.0 && up.length >= 3) break;
    }
    if (up.length < 3) return null;
    // onderste beekje: Dijkstra van de tegel voor de poel naar het eerste water
    const sx = bx - d[0] * 1.9, sz = bz - d[1] * 1.9, si = Math.floor(sx), sj = Math.floor(sz);
    if (!this.inb(si, sj)) return null;
    const s0 = sj * N + si; if (inFoot.has(s0) || !land(s0) || foot[s0]) return null;
    const dist = new Float32Array(N * N).fill(1e9), prev = new Int32Array(N * N).fill(-1);
    const heap = [[0, s0]]; dist[s0] = 0;
    const push = e => { heap.push(e); let n = heap.length - 1; while (n > 0) { const q = (n - 1) >> 1; if (heap[q][0] <= heap[n][0]) break; [heap[q], heap[n]] = [heap[n], heap[q]]; n = q; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let n = 0; for (;;) { const l = n * 2 + 1, r = l + 1; let m = n; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === n) break; [heap[m], heap[n]] = [heap[n], heap[m]]; n = m; } } return top; };
    let end = -1, mouth = -1, it = 0;
    while (heap.length && it++ < 60000) {
      const [cd, k] = pop(); if (cd > dist[k]) continue;
      if (cd > 170) break;
      const ci = k % N, cj = (k / N) | 0, hc = this.tileH(ci, cj);
      let wet = -1;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const i = ci + di, j = cj + dj; if (this.inb(i, j) && T[j * N + i] === 1) wet = j * N + i; }
      if (wet >= 0 && k !== s0) { end = k; mouth = wet; break; }
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const i = ci + di, j = cj + dj; if (i < 2 || j < 2 || i >= N - 2 || j >= N - 2) continue;
        const kk = j * N + i;
        if (!land(kk) || inFoot.has(kk) || foot[kk] || fromStarts(i + 0.5, j + 0.5) < 10) continue;
        const hn = this.tileH(i, j);
        const cost = 1 + Math.max(0, hn - hc) * 6 + (T[kk] === 2 ? 0.8 : 0) + nz(i * 0.31, j * 0.31) * 0.9;
        if (cd + cost < dist[kk]) { dist[kk] = cd + cost; prev[kk] = k; push([cd + cost, kk]); }
      }
    }
    if (end < 0) return null;
    const low = []; for (let k = end; k >= 0; k = prev[k]) low.push(k); low.reverse();
    if (low.length < 4) return null;

    // ---- terrein uithouwen rond de waterval: richel, wand, kom
    const Hb = c.Hb, Ht = c.Ht, drop = c.drop;
    for (let z = c.j - 4; z <= c.j + 5; z++) for (let x = c.i - 4; x <= c.i + 5; x++) {
      if (x < 0 || z < 0 || x > N || z > N) continue;
      const [u, v] = local(x, z), au = Math.abs(u), vi = z * V1 + x;
      let h = H[vi];
      if (v > 1.0 && v < 4.6) {
        const wt = VE.smooth(2.8, 1.5, au) * VE.smooth(4.6, 3.4, v);
        if (v <= 1.9) h = VE.lerp(h, Hb + drop * VE.smooth(1.0, 1.9, v), wt);
        else if (v <= 3.0) h = VE.lerp(h, Ht, wt);
        else h = VE.lerp(h, Math.max(h, Ht), wt);
      } else if (v <= 1.0 && v > -2.4) {
        const wt = VE.smooth(2.4, 1.3, au) * VE.smooth(-2.4, -1.3, v);
        h = VE.lerp(h, Hb, wt);
        const r = Math.hypot(u, v - 0.18); if (r < 1.0) h -= 0.14 * (1 - r / 1.0);
      }
      H[vi] = h;
    }
    // beekjes: bergaf zonder bulten (lopend minimum), een ondiepe bedding
    const carve = (list, floor) => {
      const C4 = [[0, 0], [1, 0], [0, 1], [1, 1]];
      list.forEach((k, n) => { const i = k % N, j = (k / N) | 0, lim = n >= list.length - 2 ? 0.02 : floor; for (const [a, b] of C4) { const vi = (j + b) * V1 + i + a; H[vi] = Math.max(lim, H[vi] - 0.025); } });
      // lopend minimum, een paar keer herhaald: gedeelde hoekpunten van buurtegels trekken elkaar mee omlaag
      for (let pass = 0; pass < 10; pass++) {
        let m = 1e9, moved = false;
        list.forEach((k, n) => {
          const i = k % N, j = (k / N) | 0, h = this.tileH(i, j), lim = n >= list.length - 2 ? 0.02 : floor;
          m = Math.min(m, h);
          if (h > m + 0.004) for (const [a, b] of C4) { const vi = (j + b) * V1 + i + a; if (H[vi] > m && H[vi] > lim) { H[vi] = Math.max(lim, m); moved = true; } }
        });
        if (!moved) break;
      }
    };
    const upK = up.map(q => q.k).reverse();                     // bron → richel
    carve(upK, Ht - 0.05);
    // kronkelpunten dicht bij de (uitgesleten) tegelmiddens: zo volgt het water de bedding
    for (const q of up) { const ci = q.k % N + 0.5, cj = ((q.k / N) | 0) + 0.5; q.x = VE.lerp(q.x, ci, 0.75); q.z = VE.lerp(q.z, cj, 0.75); }
    carve(low, 0.1);
    for (const k of upK) this.stream[k] = 2;
    for (const k of low) this.stream[k] = 1;
    for (const k of tiles) { foot[k] = 1; this.stream[k] = 0; }
    const mi = mouth % N, mj = (mouth / N) | 0;
    return {
      x: bx, z: bz, i: c.i, j: c.j, y: Hb, top: Ht, drop: drop, d: d, rot: Math.atan2(-d[0], -d[1]), tiles: tiles,
      upper: up.slice().reverse().map(q => [q.x, q.z]),           // bron → richel
      lower: low.map(k => [k % N + 0.5, ((k / N) | 0) + 0.5]).concat([[mi + 0.5, mj + 0.5]])   // poel → monding (in het water)
    };
  };

  /* ---------------- weergave ---------------- */
  const WATER_VS = ['attribute vec2 aUv; attribute vec3 aF; varying vec2 vFl; varying vec3 vF;', 'vFl = aUv; vF = aF;'];
  function waterMat() {
    const m = new THREE.MeshPhongMaterial({ vertexColors: true, transparent: true, shininess: 70, specular: 0x5a7488, depthWrite: false, side: THREE.DoubleSide });
    m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -6;
    m.onBeforeCompile = sh => {
      sh.uniforms.uTime = VE.uTime;
      sh.vertexShader = WATER_VS[0] + '\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WATER_VS[1]);
      sh.fragmentShader = 'uniform float uTime; varying vec2 vFl; varying vec3 vF;\n' + sh.fragmentShader.replace('#include <color_fragment>', [
        '#include <color_fragment>',
        'float fl = vFl.y - uTime * vF.z;',
        'float ax = vFl.x;',
        'float w1 = sin(fl * 6.0 + sin(ax * 10.0 + fl * 1.3) * 1.4);',
        'float w2 = sin(fl * 13.0 - ax * 8.0 + 1.7 + sin(fl * 2.1));',
        'float streak = smoothstep(0.3, 1.0, w1 * 0.6 + w2 * 0.4);',
        'float edge = 1.0 - abs(ax * 2.0 - 1.0);',
        'float froth = vF.x * (0.55 + 0.45 * sin(fl * 9.0 + ax * 23.0)) + (1.0 - smoothstep(0.0, 0.3, edge)) * 0.4;',
        'float foam = clamp(froth, 0.0, 1.0);',
        'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.88, 0.96), streak * 0.38);',
        'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.96, 0.98, 1.0), foam * 0.85);',
        'diffuseColor.a = vF.y * mix(0.6, 0.97, max(foam, streak * 0.55)) * smoothstep(0.0, 0.14, edge);'
      ].join('\n'));
    };
    m.customProgramCacheKey = () => 've-water';
    return m;
  }
  function bankMat() {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false });
    m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -3;
    m.onBeforeCompile = sh => {
      sh.vertexShader = WATER_VS[0] + '\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WATER_VS[1]);
      sh.fragmentShader = 'varying vec2 vFl; varying vec3 vF;\n' + sh.fragmentShader.replace('#include <color_fragment>', [
        '#include <color_fragment>',
        'float mott = sin(vFl.y * 5.3 + vFl.x * 7.0) * sin(vFl.y * 2.1 - vFl.x * 11.0);',
        'diffuseColor.rgb *= 0.92 + mott * 0.08;',
        'float edge = 1.0 - abs(vFl.x * 2.0 - 1.0);',
        'diffuseColor.a = vF.y * smoothstep(0.0, 0.45, edge);'
      ].join('\n'));
    };
    m.customProgramCacheKey = () => 've-bank';
    return m;
  }

  /* geometrie-bouwer: banden met aUv (dwars 0..1, stroomafstand) en aF (schuim, alfa, snelheid) */
  class Strip {
    constructor() { this.p = []; this.c = []; this.uv = []; this.f = []; this.ix = []; this.n = 0; }
    /* rows: [{ pts: [[x,y,z]...] (dwars, links → rechts), s: stroomafstand, foam, alpha, col: [r,g,b] }] */
    band(rows, speed) {
      const cols = rows[0].pts.length;
      const base = this.n;
      for (const r of rows) for (let q = 0; q < cols; q++) {
        const P = r.pts[q]; this.p.push(P[0], P[1], P[2]);
        this.c.push(r.col[0], r.col[1], r.col[2]);
        this.uv.push(q / (cols - 1), r.s);
        this.f.push(r.foam || 0, r.alpha === undefined ? 1 : r.alpha, speed);
        this.n++;
      }
      for (let a = 0; a < rows.length - 1; a++) for (let q = 0; q < cols - 1; q++) {
        const i0 = base + a * cols + q, i1 = i0 + 1, i2 = i0 + cols, i3 = i2 + 1;
        this.ix.push(i0, i2, i1, i1, i2, i3);
      }
    }
    geometry() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
      g.setAttribute('aUv', new THREE.Float32BufferAttribute(this.uv, 2));
      g.setAttribute('aF', new THREE.Float32BufferAttribute(this.f, 3));
      g.setIndex(this.ix); g.computeVertexNormals(); g.computeBoundingSphere();
      return g;
    }
  }
  /* pad gladstrijken (Chaikin) en in gelijke stapjes verdelen */
  function smoothPath(pts, iter) {
    let P = pts.map(q => q.slice());
    for (let n = 0; n < (iter || 2); n++) {
      const Q = [P[0]];
      for (let k = 0; k < P.length - 1; k++) { const a = P[k], b = P[k + 1]; Q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); }
      Q.push(P[P.length - 1]); P = Q;
    }
    const out = [P[0]]; let acc = 0;
    for (let k = 1; k < P.length; k++) {
      const a = P[k - 1], b = P[k], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let s = 0.22 - acc; s < l; s += 0.22) out.push([a[0] + (b[0] - a[0]) * s / l, a[1] + (b[1] - a[1]) * s / l]);
      acc = (acc + l) % 0.22;
    }
    out.push(P[P.length - 1]);
    return out;
  }
  const hex = h => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
  const WATER = hex(0x3f93b8), WATER_D = hex(0x2c7aa0), BANK = hex(0x6b5a40), BANK_W = hex(0x4f4536);

  /* een beekje als band: water in het midden, natte oever eromheen */
  function addStream(w, water, bank, pts, opt) {
    const P = smoothPath(pts, 2);
    let s = 0;
    const rowsW = [], rowsB = [];
    for (let k = 0; k < P.length; k++) {
      const a = P[Math.max(0, k - 1)], b = P[Math.min(P.length - 1, k + 1)];
      let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      const nx = -tz, nz = tx, x = P[k][0], z = P[k][1];
      if (k) s += Math.hypot(x - P[k - 1][0], z - P[k - 1][1]);
      const f = k / (P.length - 1);
      const wid = opt.w0 + (opt.w1 - opt.w0) * f + Math.sin(s * 1.7 + opt.ph) * 0.05;
      const yAt = (ox, oz, lift) => w.heightAt(ox, oz) + lift;
      const yc = yAt(x, z, 0.04);
      const col = VE.lerp ? [VE.lerp(WATER[0], WATER_D[0], f * 0.5), VE.lerp(WATER[1], WATER_D[1], f * 0.5), VE.lerp(WATER[2], WATER_D[2], f * 0.5)] : WATER;
      const ptsW = [];
      for (let q = 0; q < 4; q++) { const o = (q / 3 - 0.5) * wid, ox = x + nx * o, oz = z + nz * o; ptsW.push([ox, Math.max(yAt(ox, oz, 0.035), yc - 0.05), oz]); }
      const fade = Math.min(1, s / 0.6) * (opt.endFade ? Math.min(1, (opt.len - s) / 0.8 + 0.25) : 1);
      rowsW.push({ pts: ptsW, s: s, foam: (opt.foamStart && s < 1.2 ? (1.2 - s) / 1.2 * 0.8 : 0) + (k % 23 === 7 ? 0.25 : 0), alpha: 0.9 * fade, col: col });
      const bw = wid + 0.5, ptsB = [];
      for (let q = 0; q < 5; q++) { const o = (q / 4 - 0.5) * bw, ox = x + nx * o, oz = z + nz * o; ptsB.push([ox, yAt(ox, oz, 0.018), oz]); }
      rowsB.push({ pts: ptsB, s: s, alpha: 0.85 * Math.min(1, s / 0.4 + 0.3), col: k % 2 ? BANK : BANK_W });
    }
    water.band(rowsW, opt.speed);
    bank.band(rowsB, 0);
    return { P: P, len: s };
  }

  /* het vallende water: kanaal over de richel, over de rand, gordijn naar beneden, poel */
  function addFalls(w, water, f) {
    const d = f.d, p = [-d[1], d[0]], bx = f.x, bz = f.z, Hb = f.y, Ht = f.top;
    const at = (u, v, y) => [bx + p[0] * u + d[0] * v, y, bz + p[1] * u + d[1] * v];
    // profiel (v = naar de berg, y): richel → rand → bijna loodrecht naar beneden
    const prof = [];
    for (let q = 0; q <= 4; q++) prof.push([2.0 - q * 0.22, Ht + 0.045]);
    for (let q = 1; q <= 5; q++) { const a = q / 5 * Math.PI / 2; prof.push([1.12 - Math.sin(a) * 0.14, Ht + 0.045 - (1 - Math.cos(a)) * 0.22]); }
    const yTop = Ht + 0.045 - 0.22;
    for (let q = 1; q <= 10; q++) { const t = q / 10; prof.push([0.98 - Math.sqrt(t) * 0.1 - t * 0.12, yTop - (yTop - (Hb + 0.02)) * t]); }
    for (const layer of [0, 1]) {
      let s = 0; const rows = [];
      for (let q = 0; q < prof.length; q++) {
        if (q) s += Math.hypot(prof[q][0] - prof[q - 1][0], prof[q][1] - prof[q - 1][1]);
        const t = q / (prof.length - 1), wid = (layer ? 0.4 : 0.5) + t * (layer ? 0.2 : 0.26);
        const vv = prof[q][0] - layer * 0.035, y = prof[q][1] + (layer ? 0.004 : 0);
        const pts = []; for (let k = 0; k < 4; k++) { const u = (k / 3 - 0.5) * wid + Math.sin(t * 7 + k) * 0.015; pts.push(at(u, vv, y)); }
        const fall = q >= 9;
        rows.push({ pts: pts, s: s, foam: (fall ? 0.22 + VE.smooth(0.65, 1.0, t) * 0.75 : 0) + (q >= 8 && q <= 10 ? 0.35 : 0), alpha: layer ? 0.6 : 0.9, col: layer ? hex(0xd2eef8) : hex(0x7cc0dc) });
      }
      water.band(rows, layer ? 2.4 : 1.5);
    }
    // poel: ringen rond het midden, schuim waar het gordijn neerkomt
    const pc = [0, 0.18], R = 0.8, ring = [];
    const imp = at(0, 0.78, 0);
    for (let r = 0; r <= 4; r++) {
      const pts = [];
      for (let a = 0; a <= 16; a++) {
        const ang = a / 16 * TAU, rr = r / 4 * R * (1 + Math.sin(ang * 3 + 1) * 0.06);
        pts.push(at(pc[0] + Math.cos(ang) * rr, pc[1] + Math.sin(ang) * rr, Hb + 0.012));
      }
      const fo = pts.map(q => Math.max(0, 1 - Math.hypot(q[0] - imp[0], q[2] - imp[2]) / 0.7));
      ring.push({ pts: pts, s: r / 4 * R, fo: fo });
    }
    // ring als band met per-punt schuim: gemiddelde per rij volstaat niet, dus apart bouwen
    const base = water.n, cols = 17;
    for (const r of ring) for (let a = 0; a < cols; a++) {
      const P = r.pts[a]; water.p.push(P[0], P[1], P[2]); water.c.push(...WATER_D); water.uv.push(a / 16, r.s * 2.0);
      water.f.push(Math.min(1, r.fo[a] * 1.1), 0.9, -0.35); water.n++;
    }
    for (let q = 0; q < ring.length - 1; q++) for (let a = 0; a < cols - 1; a++) {
      const i0 = base + q * cols + a, i1 = i0 + 1, i2 = i0 + cols, i3 = i2 + 1;
      water.ix.push(i0, i2, i1, i1, i2, i3);
    }
    return { impact: [imp[0], Hb + 0.05, imp[2]] };
  }

  const Streams = {
    /* na het maken van de wereld: bomen, rotsen en plantjes van de beekjes af */
    clear(game) {
      const w = game.world, N = VE.N; if (!w.stream) return;
      for (let k = 0; k < N * N; k++) {
        if (!w.stream[k]) continue;
        if (w.tree[k]) game.nature.removeTree(w.tree[k]);
        if (w.rock[k]) { w.rock[k].amount = 1; game.nature.mineRock(w.rock[k]); }
        w.clearDeco(k);
        if (w.veg && w.veg.clearBig) w.veg.clearBig(k);
      }
    },
    build(game, geo) {
      const w = game.world, F = w.features;
      if (!F || !F.falls || !F.falls.length || game.streamMesh) return;
      const water = new Strip(), bank = new Strip(), stones = [];
      const rnd = VE.rng((w.seed ^ 0x57ea) >>> 0);
      game.fallsFx = [];
      for (const f of F.falls) {
        const d = f.d;
        const ledge = [f.x + d[0] * 2.0, f.z + d[1] * 2.0];
        const up = addStream(w, water, bank, f.upper.concat([ledge]), { w0: 0.26, w1: 0.42, speed: 1.3, ph: 1, len: 0 });
        const pool = [f.x - d[0] * 0.45, f.z - d[1] * 0.45];
        const lowPts = [pool].concat(f.lower);
        const L = lowPts.reduce((a, q, n) => n ? a + Math.hypot(q[0] - lowPts[n - 1][0], q[1] - lowPts[n - 1][1]) : 0, 0);
        const lo = addStream(w, water, bank, lowPts, { w0: 0.5, w1: 0.62, speed: 0.95, ph: 2, foamStart: true, endFade: true, len: L });
        const fx = addFalls(w, water, f);
        game.fallsFx.push({ f: f, imp: fx.impact, t: 0 });
        // steentjes langs de oevers en hier en daar in het water
        for (const S of [up, lo]) {
          for (let k = 2; k < S.P.length - 2; k += 2) {
            const a = S.P[k - 1], b = S.P[k + 1], tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1;
            for (const side of [-1, 1]) {
              if (rnd() < 0.45) continue;
              const o = side * (0.3 + rnd() * 0.18) * (S === up ? 0.85 : 1), x = S.P[k][0] - tz / l * o, z = S.P[k][1] + tx / l * o;
              stones.push([x, w.heightAt(x, z) - 0.01, z, rnd() * TAU, 0.55 + rnd() * 0.6]);
            }
            if (rnd() < 0.08) { const x = S.P[k][0], z = S.P[k][1]; stones.push([x, w.heightAt(x, z) - 0.03, z, rnd() * TAU, 0.5 + rnd() * 0.3]); }
          }
        }
        // bron: een paar grotere stenen
        const src = f.upper[0];
        for (let q = 0; q < 4; q++) { const a = q / 4 * TAU + 0.4, x = src[0] + Math.cos(a) * 0.32, z = src[1] + Math.sin(a) * 0.32; stones.push([x, w.heightAt(x, z) - 0.02, z, rnd() * TAU, 1.3 + rnd() * 0.5]); }
      }
      const root = game.root;
      const wm = new THREE.Mesh(water.geometry(), waterMat()); wm.name = 'streams_water'; wm.renderOrder = 3; wm.receiveShadow = true;
      const bm = new THREE.Mesh(bank.geometry(), bankMat()); bm.name = 'streams_bank'; bm.renderOrder = 2; bm.receiveShadow = true;
      root.add(bm); root.add(wm);
      game.streamMesh = wm; game.bankMesh = bm;
      // steentjes: één InstancedMesh (Blender-steen als die geladen is)
      const sg = (geo && geo.stream_stone) || new THREE.DodecahedronGeometry(0.05, 0);
      const sm = new THREE.MeshPhongMaterial({ vertexColors: !!(geo && geo.stream_stone), color: geo && geo.stream_stone ? 0xffffff : 0x8a8478, shininess: 22, specular: 0x222222 });
      const im = new THREE.InstancedMesh(sg, sm, Math.max(1, stones.length));
      const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e = new THREE.Euler(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3();
      stones.forEach((s, n) => { e.set(0, s[3], 0); q4.setFromEuler(e); m4.compose(v3.set(s[0], s[1], s[2]), q4, s3.set(s[4], s[4] * 0.8, s[4])); im.setMatrixAt(n, m4); });
      im.count = stones.length; im.name = 'streams_stones'; im.castShadow = true; im.receiveShadow = true;
      root.add(im); game.streamStones = im;
    },
    /* deeltjes: spatten en nevel bij de waterval, rimpels waar iemand door een beekje loopt (alleen beeld) */
    update(game, dt) {
      const w = game.world;
      if (game.fallsFx) for (const F of game.fallsFx) {
        F.t -= dt; if (F.t > 0) continue; F.t = 0.22;
        const cam = VE.view && VE.view.cam;
        if (cam && Math.hypot(cam.tx - F.imp[0], cam.tz - F.imp[2]) > 40) continue;      // ver weg: niets
        VE.bus.emit('splash', { x: F.imp[0] + (Math.random() - 0.5) * 0.3, y: F.imp[1], z: F.imp[2] + (Math.random() - 0.5) * 0.3, n: 3, small: true });
        if (Math.random() < 0.45) VE.bus.emit('smoke', { x: F.imp[0], y: F.imp[1] + 0.1, z: F.imp[2], kind: 'mist' });
      }
      if (!w.stream) return;
      game.rippleT = (game.rippleT || 0) - dt;
      if (game.rippleT > 0) return;
      game.rippleT = 0.3;
      const N = VE.N, last = game.rippleLast || (game.rippleLast = new WeakMap());
      let n = 0;
      const check = (o, y) => {
        if (n > 8 || o.hidden) return;
        const i = Math.floor(o.x), j = Math.floor(o.z); if (i < 0 || j < 0 || i >= N || j >= N || !w.stream[j * N + i]) { last.delete(o); return; }
        const p = last.get(o); last.set(o, [o.x, o.z]);
        if (!p || Math.hypot(o.x - p[0], o.z - p[1]) < 0.05) return;
        n++;
        const yy = (y !== undefined ? y : w.heightAt(o.x, o.z)) + 0.04;
        VE.bus.emit('ripple', { x: o.x, y: yy, z: o.z });
        if (Math.random() < 0.6) VE.bus.emit('splash', { x: o.x, y: yy, z: o.z, n: 3, small: true });
      };
      for (const s of game.settlers) check(s);
      if (game.wildlife && game.wildlife.list) for (const a of game.wildlife.list) check(a);
    },
    dispose(game) {
      for (const k of ['streamMesh', 'bankMesh', 'streamStones']) { const m = game[k]; if (m) { m.parent && m.parent.remove(m); m.geometry.dispose(); m.material.dispose(); game[k] = null; } }
    },
    waterMat: waterMat
  };
  VE.Streams = Streams;
})(window.VE);
