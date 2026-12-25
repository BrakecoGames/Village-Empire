/* Village Empire — © 2026 Brakeco Games. All rights reserved.
   Kerstversie: vanzelf aan van een week voor tot een week na kerst (VE.Xmas.FROM t/m VE.Xmas.TO, elk jaar, klok van de
   speler). Testen: ?xmas=1 (altijd aan) of ?xmas=0 (altijd uit). In automatische tests alleen aan met ?xmas=1.

   Alleen beeld en geluid (de simulatie merkt er niets van, geen sim-random):
   - sneeuw op de grond, bomen en daken, en vallende sneeuw;
   - versierde sparren in het bos (ballen, slinger, lampjes) en een grote kerstboom bij elk dorpshuis;
   - lampjes en een groene slinger langs de dakrand van elk gebouw; sneeuwpoppen; kerstmutsen (js/settler-glb.js);
   - herten en reeën met een rode, gloeiende neus; de kerstman vliegt af en toe over het dorp.
   Wel in het spel, dus via een commando (js/commands.js) en in de save (player.xmas):
   - openGift: 24 verstopte cadeautjes per jaar. De plekken volgen uit de seed, het jaar en het dorpshuis;
   - santaGift: het pakje dat de kerstman laat vallen, hooguit één per GIFT.santaEvery s speltijd. */
'use strict';
(function (VE) {
  const FROM = [12, 18], TO = [1, 2];
  const inSeason = d => { const v = (d.getMonth() + 1) * 100 + d.getDate(); return v >= FROM[0] * 100 + FROM[1] || v <= TO[0] * 100 + TO[1]; };
  const par = /[?&]xmas=([01])/.exec(location.search), now = new Date();
  const X = VE.Xmas = {
    FROM: FROM, TO: TO, inSeason: inSeason,
    on: par ? par[1] === '1' : !navigator.webdriver && inSeason(now),
    year: now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear()       // 1 en 2 januari horen bij de kerst ervoor
  };
  const GIFT = X.GIFT = { n: 24, all: 250, santaGold: 30, santaEvery: 120,
    loot: [['gold', 40], ['plank', 6], ['bread', 6], ['stone', 6], ['gold', 25], ['fish', 6]] };

  /* ---------- cadeautjes: spelregels (altijd aanwezig, zodat een save en een commando overal hetzelfde doen) ---------- */
  const H = (a, b) => VE.vegHash(a | 0, b | 0);
  /* de 24 plekken van een speler: tegels rond zijn dorpshuis, eerst dichtbij, dan steeds verder */
  X.plan = function (g, pid, year) {
    const hq = g.hqOf(pid), w = g.world, N = VE.N, out = [], used = new Set();
    if (!hq) return out;
    for (let n = 0; n < GIFT.n; n++) {
      const lo = n < 8 ? 5 : n < 16 ? 10 : 18, hi = n < 8 ? 14 : n < 16 ? 26 : 44;
      for (let t = 0; t < 80; t++) {
        const s = (g.seed | 0) + year * 7919 + n * 101 + pid * 13, a = H(s, t * 2) * Math.PI * 2, r = lo + H(s, t * 2 + 1) * (hi - lo);
        const i = Math.floor(hq.cx + VE.M.sin(a) * r), j = Math.floor(hq.cz + VE.M.cos(a) * r), k = j * N + i;
        if (i < 2 || j < 2 || i >= N - 2 || j >= N - 2 || used.has(k) || (w.type[k] !== 0 && w.type[k] !== 3) || (w.lmk && w.lmk[k])) continue;
        used.add(k); out.push({ n: n, k: k, i: i, j: j }); break;
      }
    }
    return out;
  };
  const state = p => p.xmas || (p.xmas = { o: [], t: -1e9 });
  const isYear = y => Number.isInteger(y) && y >= 2026 && y < 2200;
  const opened = (p, year) => p.xmas ? p.xmas.o.filter(id => Math.floor(id / 100) === year) : [];
  X.opened = opened;
  VE.COMMANDS.openGift = {
    check(g, c) {
      if (!isYear(c.year) || !Number.isInteger(c.n)) return { ok: false, why: 'Unknown present' };
      if (g.player.xmas && g.player.xmas.o.indexOf(c.year * 100 + c.n) >= 0) return { ok: false, why: 'This present is already open' };
      const q = X.plan(g, g.cur, c.year).find(q => q.n === c.n);
      if (!q || !g.world.isExplored(q.k)) return { ok: false, why: 'Unknown present' };
      return { ok: true };
    },
    run(g, c) {
      const p = g.player; state(p).o.push(c.year * 100 + c.n);
      const L = GIFT.loot[Math.floor(H(g.seed | 0, c.year * 31 + c.n) * GIFT.loot.length)], total = X.plan(g, g.cur, c.year).length, found = opened(p, c.year).length;
      if (L[0] === 'gold') { g.gold += L[1]; g.stats.goldEarned += L[1]; } else g.addGoods(L[0], L[1]);
      const all = found >= total;
      if (all) { g.gold += GIFT.all; g.stats.goldEarned += GIFT.all; }
      return { ok: true, res: L[0], amount: L[1], found: found, total: total, all: all };
    }
  };
  VE.COMMANDS.santaGift = {
    check(g) { return g.player.xmas && g.time - g.player.xmas.t < GIFT.santaEvery ? { ok: false, why: 'Santa will be back later' } : { ok: true }; },
    run(g) { state(g.player).t = g.time; g.gold += GIFT.santaGold; g.stats.goldEarned += GIFT.santaGold; return { ok: true, res: 'gold', amount: GIFT.santaGold }; }
  };
  if (!X.on) return;

  /* ================================ vanaf hier alleen beeld en geluid ================================ */
  const TAU = Math.PI * 2, MOB = VE.isMobile, UP = new THREE.Vector3(0, 1, 0);
  const LIGHTS = [0xff3b30, 0xffd23f, 0x35d05a, 0x3fa0ff, 0xff7ad0], BALLS = [0xd3202a, 0xf0b62c, 0x2f6fd0, 0xe9edf2, 0xb02a8c];
  const _m = new THREE.Matrix4(), _n = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
  const _pv = new THREE.Matrix4(), _fr = new THREE.Frustum(), _sph = new THREE.Sphere();
  document.documentElement.classList.add('xmas');

  /* ---------- sneeuw op materialen: alles wat naar boven wijst wordt wit ---------- */
  function snowOn(mat, amt, lo, hi) {
    if (!mat || mat._snow) return mat;
    mat._snow = true;
    const own = Object.prototype.hasOwnProperty.call(mat, 'onBeforeCompile'), prev = mat.onBeforeCompile;
    const ownKey = Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey') ? mat.customProgramCacheKey : null;
    const tag = '_snow_' + amt + '_' + lo + '_' + hi, base = ownKey ? null : own ? String(prev) : '';
    mat.onBeforeCompile = function (sh, r) {
      if (own) prev.call(this, sh, r);
      sh.vertexShader = 'varying float vSnowUp;\n' + sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n { vec3 sn = objectNormal;\n #ifdef USE_INSTANCING\n sn = mat3(instanceMatrix) * sn;\n #endif\n vSnowUp = normalize(mat3(modelMatrix) * sn).y; }');
      sh.fragmentShader = 'varying float vSnowUp;\n' + sh.fragmentShader.replace('#include <color_fragment>',
        '#include <color_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.85, 0.96), smoothstep(' + lo.toFixed(2) + ', ' + hi.toFixed(2) + ', vSnowUp) * ' + amt.toFixed(2) + ');');
    };
    mat.customProgramCacheKey = function () { return (ownKey ? ownKey.call(this) : base) + tag; };
    mat.needsUpdate = true;
    return mat;
  }
  const wind0 = VE.windMat;
  VE.windMat = function (opts, cfg, key) {
    const m = wind0(opts, cfg, key);
    if (/fl_/.test(key)) return m;
    return /grass|weed/.test(key) ? snowOn(m, 0.45, 0.2, 0.9) : snowOn(m, 0.85, 0.35, 0.8);
  };
  /* sneeuw op de grond: plekken gras blijven zichtbaar, water, strandrand en vulkaan niet */
  const recolor0 = VE.World.prototype.recolor;
  VE.World.prototype.recolor = function () {
    recolor0.call(this);
    const a = this.terrain.geometry.attributes.color, N = VE.N, V1 = N + 1;
    for (let z = 0; z <= N; z++) for (let x = 0; x <= N; x++) {
      const v = z * V1 + x, k = Math.min(N - 1, z) * N + Math.min(N - 1, x), h = this.H[v];
      if (h < 0.12 || (this.volc && this.volc[k] > 0)) continue;
      const f = VE.smooth(0.12, 0.5, h) * (0.86 + 0.14 * VE.smooth(0.3, 0.55, this.gnoise[v] + (H(v, 5) - 0.5) * 0.1)), d = this.vertexOwned(x, z) ? 1 : 0.8;
      a.setXYZ(v, VE.lerp(a.getX(v), 0.76 * d, f), VE.lerp(a.getY(v), 0.80 * d, f), VE.lerp(a.getZ(v), 0.93 * d, f));
    }
    a.needsUpdate = true;
  };

  /* ---------- versiering: één materiaal, lampjes knipperen (aGlow = fase, 0 = geen lampje) ---------- */
  const decoMat = (() => {
    const m = wind0({ shininess: 60, specular: 0x555555 }, { amp: 0.035, flutter: 0.002, base: 0.12, pow: 1.5 }, 'xmas'), prev = m.onBeforeCompile, key = m.customProgramCacheKey;
    m.onBeforeCompile = function (sh) {
      prev(sh);
      sh.vertexShader = 'attribute float aGlow; varying float vGlow;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vGlow = aGlow;');
      sh.fragmentShader = 'uniform float uTime; varying float vGlow;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n if (vGlow > 0.5) totalEmissiveRadiance += vColor.rgb * (0.75 + 0.45 * sin(uTime * 2.6 + vGlow * 2.1));');
    };
    m.customProgramCacheKey = () => key.call(m) + '_glow';
    return m;
  })();
  /* bouwt één geometrie uit bolletjes, buisjes en een ster */
  class Deco {
    constructor(wind) { this.p = []; this.n = []; this.c = []; this.g = []; this.w = wind || 0; }
    v(x, y, z, nx, ny, nz, glow) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(_c.r, _c.g, _c.b); this.g.push(glow || 0); }
    ball(x, y, z, r, col, glow, detail) {
      const geo = Deco.ico[detail || 0] || (Deco.ico[detail || 0] = new THREE.IcosahedronGeometry(1, detail || 0)), a = geo.attributes.position.array;
      _c.setHex(col);
      for (let i = 0; i < a.length; i += 3) this.v(x + a[i] * r, y + a[i + 1] * r, z + a[i + 2] * r, a[i], a[i + 1], a[i + 2], glow);
    }
    /* buisje met 3 zijden tussen twee punten */
    tube(a, b, r, col) {
      const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), u = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : UP).normalize(), t = new THREE.Vector3().crossVectors(u, d);
      _c.setHex(col);
      const q = i => { const s = Math.sin(i * TAU / 3), c = Math.cos(i * TAU / 3); return [u.x * c + t.x * s, u.y * c + t.y * s, u.z * c + t.z * s]; };
      for (let i = 0; i < 3; i++) {
        const m = q(i), n = q(i + 1), P = (o, e) => this.v(o[0] + e[0] * r, o[1] + e[1] * r, o[2] + e[2] * r, e[0], e[1], e[2]);
        P(a, m); P(b, n); P(b, m); P(a, m); P(a, n); P(b, n);
      }
    }
    star(y, r) {
      _c.setHex(0xffd84a);
      const pt = i => { const a = i * Math.PI / 5, q = i % 2 ? r * 0.42 : r; return [Math.sin(a) * q, y + Math.cos(a) * q]; };
      for (let i = 0; i < 10; i++) { const a = pt(i), b = pt(i + 1), d = r * 0.28;
        this.v(0, y, d, 0, 0, 1, 1); this.v(b[0], b[1], 0, 0, 0, 1, 1); this.v(a[0], a[1], 0, 0, 0, 1, 1);
        this.v(0, y, -d, 0, 0, -1, 1); this.v(a[0], a[1], 0, 0, 0, -1, 1); this.v(b[0], b[1], 0, 0, 0, -1, 1); }
    }
    build() {
      const g = new THREE.BufferGeometry(), n = this.g.length;
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.g, 1));
      g.setAttribute('aWind', new THREE.BufferAttribute(new Float32Array(n).fill(this.w), 1));
      g.computeBoundingSphere(); return g;
    }
  }
  Deco.ico = [];

  /* boomversiering die precies om het echte sparmodel past: per hoogte en richting de buitenrand van de takken opmeten */
  function treeDeco(geo, big) {
    const a = geo.attributes.position.array, HB = 22, AB = 14, R = new Float32Array(HB * AB); let top = 0;
    for (let i = 1; i < a.length; i += 3) if (a[i] > top) top = a[i];
    for (let i = 0; i < a.length; i += 3) {
      const h = Math.min(HB - 1, Math.max(0, Math.floor(a[i + 1] / top * HB))), s = Math.floor((Math.atan2(a[i], a[i + 2]) / TAU + 1) * AB) % AB, r = Math.hypot(a[i], a[i + 2]);
      if (r > R[h * AB + s]) R[h * AB + s] = r;
    }
    const at = (y, ang) => {
      const h = Math.min(HB - 2, Math.max(1, Math.floor(y / top * HB))), s = Math.floor((ang / TAU % 1 + 1) * AB) % AB; let q = 0;
      for (let d = -1; d <= 1; d++) for (let e = -1; e <= 1; e++) q = Math.max(q, R[(h + d) * AB + (s + e + AB) % AB] * (d || e ? 0.95 : 1));
      return Math.max(0.02, q);
    };
    const D = new Deco(0.75), turns = big ? 6 : 4.5, steps = big ? 96 : 45, y0 = top * 0.24, y1 = top * 0.93; let last = null;
    for (let i = 0; i <= steps; i++) {
      const f = i / steps, ang = f * turns * TAU, y = y0 + (y1 - y0) * f, r = at(y, ang) * 1.0, P = [Math.sin(ang) * r, y, Math.cos(ang) * r];
      if (last) D.tube(last, P, top * 0.008, 0xf2c34a);
      if (i % 2 === 0) D.ball(P[0] * 1.03, y + top * 0.006, P[2] * 1.03, top * 0.02, LIGHTS[(i / 2) % 5], 1 + (i / 2) % 5, 0);
      if (i % (big ? 3 : 3) === 1 && f < 0.95) { const b = ang + 0.25, yb = y - (y1 - y0) / turns * 0.48; if (yb > top * 0.2) { const rb = at(yb, b) * 0.98; D.ball(Math.sin(b) * rb, yb, Math.cos(b) * rb, top * (big ? 0.028 : 0.034), BALLS[(i / 3 | 0) % 5], 0, big ? 2 : 1); } }
      last = P;
    }
    D.star(top * 1.035, top * 0.065);
    return D.build();
  }

  /* lampjes en slinger langs de dakrand: hoogtekaart van het gebouw, dan rondom de buitenste hoge plek */
  const roofCache = new WeakMap();
  function roofDeco(geo) {
    if (roofCache.has(geo)) return roofCache.get(geo);
    const a = geo.attributes.position.array, G = 44; geo.computeBoundingBox();
    const B = geo.boundingBox, W = Math.max(B.max.x, -B.min.x, B.max.z, -B.min.z) + 0.02, M = new Float32Array(G * G), cell = 2 * W / G;
    for (let t = 0; t + 8 < a.length; t += 9) {
      const e = Math.max(Math.abs(a[t] - a[t + 3]), Math.abs(a[t + 2] - a[t + 5]), Math.abs(a[t] - a[t + 6]), Math.abs(a[t + 2] - a[t + 8]), Math.abs(a[t + 3] - a[t + 6]), Math.abs(a[t + 5] - a[t + 8]));
      const n = Math.min(24, Math.max(1, Math.ceil(e / cell * 1.4)));
      for (let u = 0; u <= n; u++) for (let v = 0; v <= n - u; v++) {
        const p = u / n, q = v / n, o = 1 - p - q, i = Math.floor((a[t] * o + a[t + 3] * p + a[t + 6] * q + W) / cell), j = Math.floor((a[t + 2] * o + a[t + 5] * p + a[t + 8] * q + W) / cell), y = a[t + 1] * o + a[t + 4] * p + a[t + 7] * q;
        if (i >= 0 && j >= 0 && i < G && j < G && y > M[j * G + i]) M[j * G + i] = y;
      }
    }
    // dakhoogte: van de hoge cellen het gemiddelde; zo telt een schoorsteen of vlaggenmast nauwelijks mee
    const hs = Array.from(M).filter(y => y > 0.12).sort((x, y) => x - y); let out = null;
    if (hs.length > 12) {
      const min = hs[Math.floor(hs.length * 0.7)] * 0.62, D = new Deco(0), S = 40, pts = [];
      for (let s = 0; s < S; s++) {
        const ang = s / S * TAU, sx = Math.sin(ang), cz = Math.cos(ang); let hit = null;
        for (let r = W * 1.42; r > 0.05; r -= cell * 0.5) { const i = Math.floor((sx * r + W) / cell), j = Math.floor((cz * r + W) / cell); if (i < 0 || j < 0 || i >= G || j >= G) continue; const y = M[j * G + i]; if (y > min) { hit = [sx * r, y + 0.008, cz * r]; break; } }
        pts.push(hit);
      }
      for (let s = 0; s < S; s++) {
        const p = pts[s], q = pts[(s + 1) % S]; if (!p) continue;
        D.ball(p[0], p[1] + 0.01, p[2], 0.026, LIGHTS[s % 5], 1 + s % 5, 0);
        if (q && Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.34) { const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - 0.02, (p[2] + q[2]) / 2]; D.tube(p, m, 0.014, 0x2f8a3c); D.tube(m, q, 0.014, 0x2f8a3c); }
      }
      out = D.build();
    }
    roofCache.set(geo, out); return out;
  }

  /* ---------- losse modellen ---------- */
  const solid = () => new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 20, specular: 0x333333 });
  function giftGeo(box, ribbon, seed) {
    const m = new VE.Model(seed);
    m.box(0.2, 0.16, 0.2, box, {}); m.box(0.206, 0.164, 0.045, ribbon, {}); m.box(0.045, 0.164, 0.206, ribbon, {});
    for (const s of [-1, 1]) m.ball(0.035, ribbon, { x: s * 0.035, y: 0.185, sy: 0.6, sz: 0.55 });
    m.ball(0.018, ribbon, { y: 0.182 });
    return m.build();
  }
  function snowmanGeo() {
    const m = new VE.Model(812), W = 0xf4f8ff;
    m.ball(0.13, W, { y: 0.11 }); m.ball(0.095, W, { y: 0.28 }); m.ball(0.07, W, { y: 0.41 });
    m.cone(0.014, 0.07, 6, 0xf08a24, { y: 0.41, z: 0.065, rx: Math.PI / 2 });
    for (const s of [-1, 1]) { m.ball(0.009, 0x1c1c1c, { x: s * 0.025, y: 0.43, z: 0.062 }); m.cyl(0.006, 0.008, 0.15, 5, 0x6b4526, { x: s * 0.08, y: 0.29, rz: -s * 1.05 }); }
    for (const y of [0.25, 0.3]) m.ball(0.011, 0x1c1c1c, { y: y, z: 0.092 });
    m.cyl(0.078, 0.082, 0.03, 12, 0xc8242c, { y: 0.335 }); m.box(0.03, 0.1, 0.014, 0xc8242c, { x: 0.035, y: 0.245, z: 0.088 });
    m.cyl(0.075, 0.075, 0.012, 14, 0x23242a, { y: 0.462 }); m.cyl(0.05, 0.05, 0.075, 14, 0x23242a, { y: 0.47 });
    return m.build();
  }
  function sleighGeo() {
    const m = new VE.Model(813), R = 0xb5202a, G = 0xe6b23a;
    m.box(0.3, 0.05, 0.56, R, { y: 0.09 }); m.box(0.3, 0.2, 0.05, R, { y: 0.12, z: -0.26 }); m.box(0.3, 0.13, 0.05, R, { y: 0.12, z: 0.26 });
    for (const s of [-1, 1]) { m.box(0.03, 0.12, 0.54, R, { x: s * 0.15, y: 0.12 }); m.box(0.036, 0.02, 0.56, G, { x: s * 0.15, y: 0.235 }); m.box(0.025, 0.02, 0.72, G, { x: s * 0.13, z: 0.03 });
      m.box(0.02, 0.09, 0.02, G, { x: s * 0.13, z: 0.18 }); m.box(0.02, 0.09, 0.02, G, { x: s * 0.13, z: -0.18 }); m.box(0.025, 0.09, 0.02, G, { x: s * 0.13, z: 0.39 }); }
    // zak met cadeautjes en de kerstman
    m.ball(0.14, 0x8a5a34, { y: 0.27, z: -0.14, sy: 1.1 }); m.box(0.07, 0.07, 0.07, 0x2f8f45, { x: 0.05, y: 0.38, z: -0.14, ry: 0.5 }); m.box(0.06, 0.06, 0.06, 0x3f78d0, { x: -0.05, y: 0.38, z: -0.12, ry: 0.2 });
    m.ball(0.1, 0xcf2430, { y: 0.27, z: 0.08, sy: 1.15 }); m.cyl(0.098, 0.098, 0.022, 12, 0x23242a, { y: 0.24, z: 0.08 });
    m.ball(0.058, 0xf1c9a0, { y: 0.42, z: 0.09 }); m.ball(0.052, 0xffffff, { y: 0.39, z: 0.118, sy: 1.15, sz: 0.7 });
    m.cyl(0.06, 0.06, 0.022, 12, 0xffffff, { y: 0.445, z: 0.085 }); m.cone(0.055, 0.12, 10, 0xcf2430, { y: 0.462, z: 0.08, rx: -0.25 }); m.ball(0.018, 0xffffff, { y: 0.585, z: 0.05 });
    for (const s of [-1, 1]) m.cyl(0.022, 0.026, 0.14, 7, 0xcf2430, { x: s * 0.09, y: 0.28, z: 0.1, rx: 1.1 });
    return m.build();
  }

  /* vallende sneeuw: een blok vlokken dat met de camera meegaat, volledig in de shader */
  function snowfall() {
    const n = MOB ? 700 : 2000, a = new Float32Array(n * 3), g = new THREE.BufferGeometry();
    for (let i = 0; i < a.length; i++) a[i] = Math.random();
    g.setAttribute('position', new THREE.BufferAttribute(a, 3));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: VE.uTime, uC: { value: new THREE.Vector3() }, uB: { value: 40 }, uS: { value: 1 } },
      vertexShader: 'uniform float uTime, uB, uS; uniform vec3 uC;\nvoid main() { vec3 B = vec3(uB, uB * 0.5, uB), p = position * B;\n p.y -= uTime * (0.8 + position.x * 0.7); p.x += sin(uTime * 0.7 + position.z * 40.0) * 0.5 + uTime * 0.3; p.z += cos(uTime * 0.5 + position.x * 30.0) * 0.4;\n p = mod(p - uC, B) - B * 0.5 + uC;\n vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(uS * (0.05 + position.y * 0.05) / max(0.5, -mv.z), 1.0, 14.0); }',
      fragmentShader: 'void main() { float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(1.0, 1.0, 1.0, 0.85 * smoothstep(0.5, 0.2, d)); }' });
    const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 8; p.name = 'xmas_snow'; return p;
  }

  /* ---------- geluid: belletjes en een deuntje (zelf gemaakt met de synthesizer) ---------- */
  const au = () => VE.audio && VE.audio.ctx && VE.audio.sfxOn ? VE.audio : null;
  function bells(x, z) { const A = au(); if (!A) return; const v = A.distVol(x, z); if (v < 0.05) return; const t = A.ctx.currentTime; for (const f of [2093, 2794, 3520]) A.tone('sine', f * (0.99 + Math.random() * 0.02), f, 0.16, 0.035 * v, t); }
  function tune() { const A = au(); if (!A) return; const t = A.ctx.currentTime, n = [[659, 0], [659, 0.16], [659, 0.32], [659, 0.64], [659, 0.8], [659, 0.96], [659, 1.28], [784, 1.44], [523, 1.6], [587, 1.76], [659, 1.92]]; for (const [f, d] of n) { A.tone('triangle', f * 2, f * 2, 0.3, 0.09, t + d); A.tone('sine', f * 4, f * 4, 0.18, 0.03, t + d); } }

  const COLORS = [[0xc8242c, 0xf4d060], [0x2c8a45, 0xf3f3f3], [0x2f66c4, 0xf4d060]];
  const NAMES = { plank: 'planks', bread: 'bread', stone: 'stone', fish: 'fish', gold: 'gold' };

  class ChristmasFx {
    constructor(g) {
      this.g = g; this.t = 0; this.trees = []; this.gifts = []; this.big = new Map(); this.said = false; this.playT = 0;
      this.santaT = 25; this.sleigh = null; this.drop = null; this.bellT = 0;
      this.stats = { trees: 0, gifts: 0, roofs: 0, noses: 0, snowmen: 0 };
      this.root = new THREE.Group(); this.root.name = 'xmas'; g.root.add(this.root);
      this.mat = solid(); this.noseMat = new THREE.MeshBasicMaterial({ color: 0xff1a14, toneMapped: false });
      const inst = (geo, mat, n, name) => { const m = new THREE.InstancedMesh(geo, mat, n); m.count = 0; m.frustumCulled = false; m.visible = false; m.name = 'xmas_' + name; m.castShadow = !MOB; this.root.add(m); return m; };
      this.giftM = COLORS.map((c, i) => inst(giftGeo(c[0], c[1], 820 + i), this.mat, 80, 'gift' + i));
      this.snowM = inst(snowmanGeo(), this.mat, 40, 'snowmen');
      this.noseM = inst(new THREE.IcosahedronGeometry(1, 1), this.noseMat, 260, 'noses'); this.noseM.castShadow = false;
      this.fall = snowfall(); this.root.add(this.fall);
      this.inst = inst;
      snowOn(g.mats.building, 0.88, 0.5, 0.82); snowOn(g.nature.rockMesh.material, 0.85, 0.5, 0.8);
      this.men = this.planSnowmen();
      if (g.world.veg) for (const K of g.world.veg.kinds) if (/^(fl_|grass_bloom)/.test(K.name)) K.mesh.visible = false;   // geen zomerbloemen in de sneeuw
      // winterlicht: iets zachter en koeler, zodat sneeuw en lampjes goed uitkomen
      if (!X.lit) VE.view.scene.traverse(o => { if (o.isDirectionalLight && o.castShadow) { X.lit = true; o.color.setHex(0xffe6cc); o.intensity *= 0.86; } });
    }
    dispose() { this.g.root.remove(this.root); this.root.traverse(o => { if (o.isInstancedMesh) o.dispose(); }); }

    free(k) { const w = this.g.world; return (w.type[k] === 0 || w.type[k] === 3) && !w.bld[k] && !w.tree[k] && !w.rock[k] && !w.field[k] && !w.door[k] && !w.road[k] && !(w.lmk && w.lmk[k]); }
    seen(k) { return this.g.world.explored[k] > 0.5; }
    /* dichtstbijzijnde vrije tegel (voor een cadeautje waar later een gebouw of boom kwam) */
    spot(i, j) {
      const N = VE.N;
      for (let r = 0; r < 6; r++) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) {
        if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue;
        const x = i + a, z = j + b; if (x > 0 && z > 0 && x < N - 1 && z < N - 1 && this.free(z * N + x)) return z * N + x;
      }
      return -1;
    }
    planSnowmen() {
      const out = [], g = this.g, N = VE.N;
      for (const p of g.players) { const h = p.active && g.hqOf(p.id); if (!h) continue; for (let n = 0; n < 12; n++) { const a = H(g.seed, n * 7 + p.id) * TAU, r = 3 + n * 2.4, i = Math.floor(h.cx + Math.sin(a) * r), j = Math.floor(h.cz + Math.cos(a) * r); if (i > 1 && j > 1 && i < N - 1 && j < N - 1) out.push([i + 0.5, j + 0.5, H(n, 3) * TAU, 0.9 + H(n, 4) * 0.4, j * N + i]); } }
      return out;
    }

    /* één keer per seconde: wat staat er nu, en waar? */
    refresh() {
      // rotsen, stronken en bezienswaardigheden: ook wat later laadt
      if ((this.rn = (this.rn || 0) + 1) < 4 || this.rn % 15 === 0) this.g.root.traverse(o => { if (o.isMesh && !o.material._snow && /^(deposit_|crags_|veg_d_|landmark_(?!falls))/.test(o.name) && (o.material.isMeshPhongMaterial || o.material.isMeshLambertMaterial)) snowOn(o.material, 0.75, 0.45, 0.8); });
      const g = this.g, w = g.world, N = VE.N, SP = VE.natureGeo && VE.natureGeo.tree_spruce;
      // versierde sparren: vast deel van de volgroeide sparren
      this.trees.length = 0;
      if (SP) {
        if (!this.treeM) this.treeM = this.inst(treeDeco(SP, false), decoMat, MOB ? 60 : 140, 'trees');
        for (const t of g.nature.trees) if (!t.dead && t.sp === 'tree_spruce' && t.growth >= 0.95 && H(t.k, 77) < 0.4 && this.seen(t.k)) this.trees.push(t);
      }
      // daken
      let roofs = 0;
      for (const b of g.buildings) {
        if (!b.alive || !b.built || b.def.pile || !b.mesh || !b.group) continue;
        const L = b.group._xmas;
        if (L && L.src === b.mesh.geometry) { roofs++; continue; }
        if (L) { b.group.remove(L.mesh); b.group._xmas = null; }
        const geo = roofDeco(b.mesh.geometry); if (!geo) continue;
        const m = new THREE.Mesh(geo, decoMat); m.name = 'xmas_roof'; b.group.add(m); b.group._xmas = { src: b.mesh.geometry, mesh: m }; roofs++;
        if (this.stats.built !== undefined && ++this.stats.built > 6) break;               // niet alles in één beeld
      }
      this.stats.roofs = roofs;
      // grote kerstboom bij elk dorpshuis; schuift op als er gebouwd wordt, groeit met de rang
      if (SP) for (const p of g.players) {
        const h = p.active && g.hqOf(p.id); let T = this.big.get(p.id);
        if (!h || !h.alive) { if (T) { this.root.remove(T.grp); this.big.delete(p.id); } continue; }
        const ok = k => this.free(k);
        if (!T || !ok(T.k)) {
          let best = -1, bd = 1e9;
          for (let dj = -6; dj <= 6; dj++) for (let di = -6; di <= 6; di++) {
            const i = Math.floor(h.cx) + di, j = Math.floor(h.cz) + dj; if (!w.inb(i, j)) continue; const k = j * N + i, d = Math.hypot(i + 0.5 - h.cx, j + 0.5 - h.cz);
            if (d < 1.9 || !ok(k) || w.slopeOf(k) > 0.3) continue;
            const s = d + w.wear[k] * 0.05 - (dj > 0 ? 0.6 : 0) - (di > 0 ? 0.3 : 0); if (s < bd) { bd = s; best = k; }
          }
          if (best < 0) continue;
          if (!T) {
            const grp = new THREE.Group(), tr = new THREE.Mesh(SP, VE.windMat({}, { amp: 0.035, flutter: 0.002, base: 0.12, pow: 1.5 }, 'xmasBig')), dc = new THREE.Mesh(this.bigGeo || (this.bigGeo = treeDeco(SP, true)), decoMat);
            tr.castShadow = true; tr.receiveShadow = true; grp.add(tr); grp.add(dc); grp.name = 'xmas_big'; this.root.add(grp); T = { grp: grp, k: -1 }; this.big.set(p.id, T);
          }
          T.k = best; const x = best % N + 0.5, z = Math.floor(best / N) + 0.5; T.grp.position.set(x, w.heightAt(x, z) - 0.02, z);
        }
        T.grp.scale.setScalar(1.7 + 0.15 * Math.min(5, p.rank || 0)); T.grp.visible = this.seen(T.k);
      }
      // cadeautjes die nog dicht zijn
      if (!this.plan) this.plan = X.plan(g, g.me, X.year);
      const op = new Set(opened(g.players[g.me], X.year).map(id => id % 100));
      this.gifts.length = 0;
      for (const q of this.plan) { if (op.has(q.n) || !this.seen(q.k)) continue; const k = this.spot(q.i, q.j); if (k < 0) continue; const x = k % N + 0.28 + H(q.k, 1) * 0.44, z = Math.floor(k / N) + 0.28 + H(q.k, 2) * 0.44; this.gifts.push({ n: q.n, x: x, z: z, y: w.heightAt(x, z), r: H(q.k, 3) * TAU }); }
      this.stats.gifts = this.gifts.length;
      // sneeuwpoppen
      let n = 0;
      for (const s of this.men) if (n < 40 && this.free(s[4]) && this.seen(s[4]) && ![...this.big.values()].some(T => T.k === s[4])) { _m.compose(_p.set(s[0], w.heightAt(s[0], s[1]) - 0.01, s[1]), _q.setFromAxisAngle(UP, s[2]), _s.setScalar(s[3])); this.snowM.setMatrixAt(n++, _m); }
      this.show(this.snowM, n); this.stats.snowmen = n;
    }
    show(m, n) { m.count = n; m.visible = n > 0; if (n) m.instanceMatrix.needsUpdate = true; }

    /* rode neuzen: op de punt van de snuit, met dezelfde matrix als de kop */
    noses() {
      const wr = this.g.wr; let n = 0; if (!wr || !wr.sp) return;
      for (const key of ['deer', 'roe']) {
        const S = wr.sp[key]; if (!S) continue;
        for (const P of S.parts) {
          if (key === 'deer' && P.stag) P.stag = false;                                    // met kerst heeft elk rendier een gewei
          if (P.nodes.indexOf(S.A.idx.head) < 0 || /antler|gewei|horn/i.test(P.name || P.mesh.name)) continue;
          if (P._nose === undefined) {
            const a = P.mesh.geometry.attributes.position.array; let mz = -1e9; for (let i = 2; i < a.length; i += 3) if (a[i] > mz) mz = a[i];
            let x = 0, y = 0, q = 0; for (let i = 0; i < a.length; i += 3) if (a[i + 2] > mz - 0.012) { x += a[i]; y += a[i + 1]; q++; }
            P._nose = S.A.nodes[P.nodes[0]].name === 'head' && !P.nose0 ? [x / q, y / q, mz] : null;
          }
          if (!P._nose) continue;
          const im = P.mesh.instanceMatrix.array;
          for (let i = 0; i < P.n && n < 260; i++) { _m.fromArray(im, i * 16); _n.makeTranslation(P._nose[0], P._nose[1], P._nose[2]); _m.multiply(_n); _n.makeScale(0.019, 0.019, 0.019); _m.multiply(_n); this.noseM.setMatrixAt(n++, _m); }
          break;
        }
      }
      this.show(this.noseM, n); this.stats.noses = n;
    }

    /* ---------- de kerstman ---------- */
    startSanta() {
      const h = this.g.hqOf(this.g.me); if (!h || this.sleigh) return false;
      const a = Math.random() * TAU, dx = Math.sin(a), dz = Math.cos(a), sp = VE.SPECIES.deer;
      const m = new THREE.Mesh(this.sleighG || (this.sleighG = sleighGeo()), this.mat); m.castShadow = true; m.name = 'xmas_sleigh'; m.scale.setScalar(1.25); this.root.add(m);
      const deer = []; for (let i = 0; i < 6; i++) deer.push({ id: 9000 + i, key: 'deer', sp: sp, state: 'flee', sc: 0.95, age: 1, var: 0, stag: true, ph: i * 0.13, x: 0, z: 0, y: 0, q: new THREE.Quaternion(), wx: 0, wy: 0, wz: 0 });
      this.sleigh = { m: m, deer: deer, dx: dx, dz: dz, a: a, s: -34, hx: h.cx + dz * 2, hz: h.cz - dx * 2, y: h.y + 4.2, dropped: false };
      return true;
    }
    moveSanta(dt) {
      const S = this.sleigh; if (!S) return;
      const w = this.g.world, N = VE.N; S.s += dt * 4.6;
      const hgt = s => S.y + Math.sin(s * 0.35) * 0.35 + Math.max(0, Math.abs(s) - 14) * 0.12;
      const put = (s, side) => [S.hx + S.dx * s + S.dz * side, hgt(s), S.hz + S.dz * s - S.dx * side];
      const P = put(S.s, 0), tilt = Math.atan2(hgt(S.s + 0.5) - hgt(S.s - 0.5), 1);
      const k = Math.floor(P[2]) * N + Math.floor(P[0]), vis = P[0] > 0 && P[2] > 0 && P[0] < N && P[2] < N && this.seen(k);
      S.m.visible = vis; S.m.position.set(P[0], P[1], P[2]); S.m.rotation.set(-tilt, S.a, 0, 'YXZ');
      S.deer.forEach((d, i) => { const q = put(S.s + 0.85 + Math.floor(i / 2) * 0.55, i % 2 ? 0.17 : -0.17); d.px = d.x = VE.clamp(q[0], 0.1, N - 0.1); d.pz = d.z = VE.clamp(q[2], 0.1, N - 0.1); d.wx = q[0]; d.wy = q[1] + 0.05; d.wz = q[2]; d.pr = d.rot = S.a; d.y = q[1] - w.heightAt(d.x, d.z); d.q.setFromEuler(new THREE.Euler(-tilt, S.a, 0, 'YXZ')); });
      this.bellT -= dt; if (this.bellT <= 0) { this.bellT = 0.28; if (vis) { bells(P[0], P[2]); } }
      if (vis && Math.random() < dt * 14) VE.bus.emit('dust', { x: P[0] - S.dx * 0.5, y: P[1], z: P[2] - S.dz * 0.5, n: 1 });
      if (!S.dropped && S.s > 0) {
        S.dropped = true;
        const g = this.g, X0 = g.players[g.me].xmas, k2 = this.spot(Math.floor(P[0]), Math.floor(P[2]));
        if (!this.drop && k2 >= 0 && !(X0 && g.time - X0.t < GIFT.santaEvery)) { const x = k2 % N + 0.5, z = Math.floor(k2 / N) + 0.5; this.drop = { x0: P[0], z0: P[2], y0: P[1], x: x, z: z, y: P[1], g: w.heightAt(x, z), t: 0 }; if (VE.playing) VE.bus.emit('toast', { text: '🎅 Ho ho ho! Santa dropped a present near your Village Hall' }); }
      }
      if (S.s > 38) { this.root.remove(S.m); this.sleigh = null; this.santaT = 170; }
    }

    drawGifts() {
      const T = VE.uTime.value, n = [0, 0, 0];
      const put = (c, x, y, z, r, s, sq) => { _m.compose(_p.set(x, y, z), _q.setFromAxisAngle(UP, r), _s.set(s, s * sq, s)); this.giftM[c].setMatrixAt(n[c]++, _m); };
      for (const q of this.gifts) { const c = (T * 0.45 + q.n * 0.37) % 1, hop = c < 0.12 ? Math.sin(c / 0.12 * Math.PI) : 0; put(q.n % 3, q.x, q.y + hop * 0.07, q.z, q.r, 1.05, 1 + hop * 0.12); }
      if (this.drop) { const d = this.drop, f = Math.min(1, d.t / 1.6); d.x1 = VE.lerp(d.x0, d.x, f); d.z1 = VE.lerp(d.z0, d.z, f); d.y = VE.lerp(d.y0, d.g, f * f); put(0, d.x1, d.y + (f >= 1 ? Math.abs(Math.sin(T * 3)) * 0.06 : 0), d.z1, T * (f < 1 ? 3 : 0.4), 1.7, 1); }
      // pakjes onder de grote bomen (versiering, niet te openen)
      for (const B of this.big.values()) if (B.grp.visible) for (let i = 0; i < 5; i++) { const a = i * 1.35 + 0.4, x = B.grp.position.x + Math.sin(a) * 0.5, z = B.grp.position.z + Math.cos(a) * 0.5; put(i % 3, x, this.g.world.heightAt(x, z), z, i, 0.55 + (i % 2) * 0.2, 1); }
      this.giftM.forEach((m, i) => this.show(m, n[i]));
    }
    drawTrees(cam) {
      if (!this.treeM) return;
      const im = this.treeM.instanceMatrix.array, cap = this.treeM.instanceMatrix.count, near = [];
      _pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _fr.setFromProjectionMatrix(_pv);
      for (const t of this.trees) { if (t.dead || t.sp !== 'tree_spruce') continue; _sph.center.set(t.x, 1, t.z); _sph.radius = 1.6; if (_fr.intersectsSphere(_sph)) near.push([(t.x - cam.position.x) ** 2 + (t.z - cam.position.z) ** 2, t]); }
      if (near.length > cap) near.sort((a, b) => a[0] - b[0]);
      let n = 0; const P = this.g.nature.pools.tree_spruce;
      for (const [d, t] of near) { if (n >= cap || d > 3600 || !P || !P.inst) break; im.set(P.inst.mat.subarray(t.idx * 16, t.idx * 16 + 16), n++ * 16); }
      this.show(this.treeM, n); this.stats.trees = n;
    }
    update(dt, cam) {
      this.t -= dt; if (this.t <= 0) { this.t = 1; this.stats.built = 0; this.refresh(); }
      const c = VE.view.cam, U = this.fall.material.uniforms;
      U.uC.value.set(c.tx, c.ty + 5, c.tz); U.uB.value = VE.clamp(c.dist * 2, 24, 70); U.uS.value = VE.view.renderer.domElement.height / (2 * Math.tan(cam.fov * Math.PI / 360));
      if (this.drop) this.drop.t += dt;
      if (VE.playing) {
        this.playT += dt;
        if (!this.said && this.playT > 9) { this.said = true; const o = opened(this.g.players[this.g.me], X.year).length, all = this.plan ? this.plan.length : GIFT.n; if (o < all) VE.ui.toast('🎄 Merry Christmas! ' + (all - o) + ' presents are hidden around your village. Tap to open them!'); }
        this.santaT -= dt; if (this.santaT <= 0 && !this.sleigh) this.startSanta();
      }
      this.moveSanta(dt); this.drawGifts(); this.drawTrees(cam); this.noses();
    }

    /* tik op het scherm: ligt daar een pakje? */
    hit(cx, cy) {
      const R = VE.view.renderer.domElement.getBoundingClientRect(), cam = VE.view.camera; let best = null, bd = MOB ? 34 : 24;
      const test = (x, y, z, v) => { _p.set(x, y + 0.1, z).project(cam); if (_p.z > 1) return; const d = Math.hypot(R.left + (_p.x + 1) / 2 * R.width - cx, R.top + (1 - _p.y) / 2 * R.height - cy); if (d < bd) { bd = d; best = v; } };
      for (const q of this.gifts) test(q.x, q.y, q.z, q);
      if (this.drop && this.drop.x1 !== undefined) test(this.drop.x1, this.drop.y, this.drop.z1, this.drop);
      return best;
    }
    open(q) {
      const g = this.g, santa = q === this.drop;
      if (q.busy) return; q.busy = true;
      g.issue(santa ? { type: 'santaGift' } : { type: 'openGift', year: X.year, n: q.n }, r => {
        if (!r.ok) { q.busy = false; if (santa) this.drop = null; VE.ui.toast(r.why); return; }
        if (santa) this.drop = null; else { const i = this.gifts.indexOf(q); if (i >= 0) this.gifts.splice(i, 1); }
        this.t = 0; tune(); VE.bus.emit('dust', { x: q.x, y: santa ? q.g : q.y, z: q.z, n: 12 });
        VE.ui.toast('🎁 ' + (santa ? 'A present from Santa' : 'Present ' + r.found + ' of ' + r.total) + ': +' + r.amount + ' ' + (NAMES[r.res] || r.res) + '!');
        if (r.all) VE.ui.toast('🌟 You found every present! +' + GIFT.all + ' gold. Merry Christmas!');
      });
    }
  }
  X.Fx = ChristmasFx;

  /* ---------- koppeling ---------- */
  const tap0 = VE.UI.prototype.tap;
  VE.UI.prototype.tap = function (cx, cy, type, ev) {
    const fx = this.game && this.game._xmas;
    if (fx && !this.tool) { const q = fx.hit(cx, cy); if (q) { fx.open(q); return; } }
    return tap0.call(this, cx, cy, type, ev);
  };
  if (VE.WildlifeRender) {
    const r0 = VE.WildlifeRender.prototype.render;
    VE.WildlifeRender.prototype.render = function (wild, camera, dt) {
      const S = VE.game && VE.game._xmas && VE.game._xmas.sleigh;
      return r0.call(this, wild && S ? { w: wild.w, list: wild.list.concat(S.deer) } : wild, camera, dt);
    };
  }
  const crown = document.querySelector('#startScreen .crown'), tag = document.querySelector('#startScreen .tag');
  if (crown) crown.textContent = '🎄'; if (tag) tag.textContent = 'Merry Christmas! Find the presents hidden around your village';
})(window.VE);
