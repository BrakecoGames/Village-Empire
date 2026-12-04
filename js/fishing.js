/* Village Empire — © 2026 Brakeco Games. All rights reserved.
   Vissen in beeld: fasen van een visbeurt, dobber, vislijn, rimpels en de vis aan de haak.

   De simulatie kent alleen de werkactie 'fish' (s.act, s.ap = verstreken tijd, s.wt = resterende tijd) en
   bepaalt bij het begin al of er beet is (s.fhit, deterministisch via this.rand()). Alles hier is alleen beeld:
   het leest die toestand en schrijft alleen velden die met '_' beginnen (niet in de snapshot).

   Fasen (VE.fishPhase), geschaald naar de duur van de beurt:
     cast   uitwerpen: hengel naar achteren en vloeiend naar voren; de dobber vliegt in een boog en landt met
            een plons en rimpels
     wait   wachten: de dobber drijft rechtop op het echte wateroppervlak en deint mee met de golfjes
     bite   beet: de dobber tikt en duikt kort onder
     strike aanslaan: de hengel omhoog en krom, de lijn strak (bij een misser springt de dobber weer op)
     reel   binnenhalen: dobber en vis komen naar de oever, kleine spetters
     land   de vis komt uit het water, spartelt aan de lijn en de linkerhand pakt hem
   Daarna loopt de visser met de vis in de hand naar huis (bestaande productielogica: k_fished → goHome).

   Rendering: één LineSegments-buffer voor alle lijnen (vooraf gereserveerd, geen nieuwe geometrie per frame),
   InstancedMeshes voor dobbers, vissen aan de haak en rimpelringen. Ver weg: geen rimpels en een grovere lijn. */
'use strict';
(function (VE) {
  const SPECIES = ['carp', 'trout', 'perch', 'roach'];
  VE.FISH_SPECIES = SPECIES;
  VE.fishGlb = VE.fishGlb || {};
  /* geometrie per soort (0 = karper = item_fish; de rest uit items.glb, anders terug naar item_fish) */
  VE.fishGeo = i => (i > 0 && VE.fishGlb[SPECIES[i]]) || VE.itemGeo('fish');
  const hash = (a, b) => { let h = Math.imul((a + 1) ^ Math.imul(b + 7, 0x9e3779b1), 2654435761) >>> 0; h ^= h >>> 15; return Math.imul(h, 0x85ebca6b) >>> 0; };
  VE.fishHash = hash;

  /* ---------------- fasen ---------------- */
  VE.fishPhase = function (s, out) {
    out = out || {};
    const T = Math.max(0.5, s.ap + Math.max(0, s.wt));
    const sp = VE.game && VE.game.speed > 0 && VE.playing !== false ? (VE.alpha || 0) * VE.TICK : 0;
    const t = Math.min(T, Math.max(0, s.ap + sp));
    const c = Math.min(1.3, 0.26 * T), E = Math.min(1.8, 0.36 * T), b = T - E;
    let ph, a, z;
    if (t < c) { ph = 'cast'; a = 0; z = c; }
    else if (t < b) { ph = 'wait'; a = c; z = b; }
    else if (t < b + 0.28 * E) { ph = 'bite'; a = b; z = b + 0.28 * E; }
    else if (t < b + 0.42 * E) { ph = 'strike'; a = b + 0.28 * E; z = b + 0.42 * E; }
    else if (t < b + 0.84 * E) { ph = 'reel'; a = b + 0.42 * E; z = b + 0.84 * E; }
    else { ph = 'land'; a = b + 0.84 * E; z = T; }
    out.ph = ph; out.t = t - a; out.k = Math.min(1, (t - a) / Math.max(0.001, z - a)); out.T = T; out.ap = t; out.dur = z - a;
    out.hit = s.fhit !== false;
    return out;
  };

  /* ---------------- water ---------------- */
  /* hoogte van het wateroppervlak op (x, z): dezelfde golfjes als de watershader (js/world.js buildWater),
     per hoekpunt berekend en net als de mesh over de driehoek geïnterpoleerd */
  function waveV(ix, iz, t, shore, N) {
    const px = ix - N / 2, py = N / 2 - iz;
    const sh = shore ? shore[iz * (N + 1) + ix] : 0;
    const calm = 0.55 + 0.45 * (1 - VE.smooth(2.0, 6.0, sh));
    return (Math.sin(px * 1.7 + t * 1.4) * 0.028 + Math.cos(py * 1.9 + t * 1.1) * 0.028 + Math.sin((px + py) * 0.9 + t * 0.7) * 0.02) * calm;
  }
  VE.waterY = function (x, z, t) {
    const g = VE.game, w = g && g.world, N = VE.N;
    if (t === undefined) t = VE.uTime.value;
    const sa = w && w.water && w.water.geometry.attributes.aShore, shore = sa ? sa.array : null;
    const base = w && w.water ? w.water.position.y : 0;
    const ix = VE.clamp(Math.floor(x), 0, N - 1), iz = VE.clamp(Math.floor(z), 0, N - 1), fx = VE.clamp(x - ix, 0, 1), fz = VE.clamp(z - iz, 0, 1);
    const b = waveV(ix, iz + 1, t, shore, N), d = waveV(ix + 1, iz, t, shore, N);
    if (fx + fz <= 1) { const a = waveV(ix, iz, t, shore, N); return base + a + (d - a) * fx + (b - a) * fz; }
    const c = waveV(ix + 1, iz + 1, t, shore, N);
    return base + c + (b - c) * (1 - fx) + (d - c) * (1 - fz);
  };
  /* bevisbaar water: watertegel, diep genoeg voor dobber en stokje, met water rondom (niet tegen de oever) */
  function fishable(w, x, z) {
    const N = VE.N;
    const ok = (a, b, dep) => { const i = Math.floor(a), j = Math.floor(b); return w.inb(i, j) && w.type[j * N + i] === 1 && w.heightAt(a, b) < dep; };
    if (!ok(x, z, -0.12)) return false;
    for (const [dx, dz] of [[0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2]]) if (!ok(x + dx, z + dz, -0.03)) return false;
    return true;
  }
  /* waar de dobber landt: voor de visser, ~1–1,5 tegel ver, altijd in bevisbaar water (ook bij rare oevers) */
  VE.castTarget = function (s) {
    const w = VE.game.world, h = hash(s.id, Math.round(s.x * 40) * 977 + Math.round(s.z * 40));
    const dx = Math.sin(s.rot), dz = Math.cos(s.rot), px = dz, pz = -dx;
    const pref = 1.05 + (h % 100) / 100 * 0.5, lat = (((h >>> 8) % 100) / 100 - 0.5) * 0.5;
    const tryAt = (D, L) => { const x = s.x + dx * D + px * L, z = s.z + dz * D + pz * L; return fishable(w, x, z) ? [x, z] : null; };
    for (const L of [lat, lat * 0.4, 0]) for (let D = pref; D >= 0.55; D -= 0.05) { const r = tryAt(D, L); if (r) return r; }
    for (let D = pref; D <= 2.4; D += 0.05) for (const L of [0, 0.3, -0.3]) { const r = tryAt(D, L); if (r) return r; }
    // geen ruim water gevonden: de dichtstbijzijnde watertegel in de kijkrichting
    for (let D = 0.3; D <= 2.4; D += 0.05) { const x = s.x + dx * D, z = s.z + dz * D, i = Math.floor(x), j = Math.floor(z); if (w.inb(i, j) && w.type[j * VE.N + i] === 1) return [Math.floor(x) + 0.5, Math.floor(z) + 0.5]; }
    return [s.x + dx * 0.9, s.z + dz * 0.9];
  };

  /* ---------------- renderer ---------------- */
  const MAXF = 48, SEG = 14, SEG_FAR = 6, VPF = (SEG + 3) * 2;    // hoekpunten per visser: lijn + stukje onder water
  const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(),
    _e = new THREE.Euler(), _up = new THREE.Vector3(0, 1, 0), _c = new THREE.Color();
  const ease = k => k * k * (3 - 2 * k);

  class FishingRender {
    constructor(root, mat) {
      this.root = root;
      // lijnen: één buffer, per frame alleen de posities bijgewerkt
      const pos = new Float32Array(MAXF * VPF * 3);
      const g = new THREE.BufferGeometry();
      this.pa = new THREE.BufferAttribute(pos, 3); this.pa.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('position', this.pa); g.setDrawRange(0, 0);
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
      this.line = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xe4e6e8, transparent: true, opacity: 0.85 }));
      this.line.frustumCulled = false; this.line.name = 'fishing_lines'; this.line.renderOrder = 2;
      root.add(this.line);
      const mk = (geo, n, shadow, name) => {
        const m = new THREE.InstancedMesh(geo, mat, n);
        m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);   // zelfde materiaal als de bewoners (VE-001)
        m.count = 0; m.castShadow = shadow; m.frustumCulled = false; m.visible = false; m.name = name;
        root.add(m); return m;
      };
      this.bob = mk(VE.bobberGeo || this.procBobber(), MAXF, false, 'fishing_bobbers');
      this.fish = SPECIES.map((sp, i) => mk(VE.fishGeo(i), 16, true, 'fishing_fish_' + sp));
      // rimpels: platte ringen, additief (zwart = onzichtbaar), uitdijen en vervagen
      const rg = new THREE.RingGeometry(0.86, 1, 22, 1); rg.rotateX(-Math.PI / 2);
      this.rip = new THREE.InstancedMesh(rg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), 64);
      this.rip.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(64 * 3), 3);
      this.rip.count = 0; this.rip.frustumCulled = false; this.rip.renderOrder = 3; this.rip.name = 'fishing_ripples';
      root.add(this.rip);
      this.rings = [];
      this.gv = VE.itemGeoVer || 0;
      this.n = 0; this.nb = 0; this.nf = [0, 0, 0, 0]; this.nv = 0;
      this.stats = { fishers: 0, lineVerts: 0, ripples: 0 };
    }
    procBobber() {
      const m = new VE.Model(77);
      m.ball(0.011, 0x1c1c20, { sy: 1.6, y: -0.008 }, 1); m.ball(0.0105, 0xf2501e, { sy: 0.9, y: 0.006 }, 1);
      m.cyl(0.002, 0.002, 0.03, 4, 0xff7a1a, { y: 0.03 });
      return m.build();
    }
    dispose() { for (const o of [this.line, this.bob, this.rip, ...this.fish]) this.root.remove(o); }
    begin() {
      if ((VE.itemGeoVer || 0) !== this.gv) {                 // items.glb later binnen: echte vissen en dobber
        this.gv = VE.itemGeoVer || 0;
        this.fish.forEach((m, i) => { m.geometry = VE.fishGeo(i); });
        if (VE.bobberGeo) this.bob.geometry = VE.bobberGeo;
      }
      this.n = 0; this.nb = 0; this.nf.fill(0); this.nv = 0;
    }
    ripple(x, z, big) {
      if (this.rings.length >= 64) this.rings.shift();
      this.rings.push({ x: x, z: z, y: VE.waterY(x, z) + 0.006, a: 0, life: big ? 1.9 : 1.5, r0: big ? 0.03 : 0.018, r1: big ? 0.26 : 0.15, k: big ? 0.5 : 0.32 });
    }
    /* sessie per visbeurt (alleen beeld): doel, soort, wat al gebeurd is */
    session(s, ph) {
      let F = s._fsh;
      if (!F || ph.ap + 0.02 < F.ap || Math.abs(F.sx - s.x) + Math.abs(F.sz - s.z) > 0.05) {
        const tg = VE.castTarget(s);
        F = s._fsh = { sx: s.x, sz: s.z, tx: tg[0], tz: tg[1], sp: hash(s.id, Math.round(tg[0] * 13 + tg[1] * 71)) % 4, ap: 0,
          landed: ph.ph !== 'cast', r0: null, out: false, nextRip: 0, nextSp: 0, bx: tg[0], bz: tg[1], by: 0, lastPh: ph.ph };
        s._fsp = F.sp;
      }
      F.ap = ph.ap;
      return F;
    }
    /* doorbuiging van de hengel voor deze fase (0 = recht) */
    bend(s, ph) {
      if (!ph) return 0.03;
      const hit = ph.hit;
      switch (ph.ph) {
        case 'cast': return ph.k < 0.5 ? 0.03 + ph.k * 0.1 : 0.08 - (ph.k - 0.5) * 0.1;      // zwiep
        case 'wait': return 0.05;
        case 'bite': return 0.05 + Math.max(0, Math.sin(ph.t * 17)) * 0.04 * ph.k;
        case 'strike': return hit ? 0.05 + ease(ph.k) * 0.38 : 0.05 + Math.sin(ph.k * Math.PI) * 0.2;
        case 'reel': return hit ? 0.36 + Math.sin(ph.t * 9) * 0.06 : 0.1;
        default: return hit ? 0.3 * (1 - ph.k) + 0.14 : 0.06;
      }
    }
    /* één visser: dobber, lijn, vis. tip = wereldpositie van de hengelpunt. Geeft het punt terug waar de
       linkerhand de vis pakt (of null: hand blijft aan de hengel). */
    fisher(s, ph, tip, torsoM, far, dt) {
      if (this.n >= MAXF) return null;
      this.n++;
      const F = this.session(s, ph), T = VE.uTime.value, hit = ph.hit;
      const dx = Math.sin(s.rot), dz = Math.cos(s.rot);
      // landingsplek bij de oever en het punt vóór de visser waar hij de vis pakt
      const lx = s.x + dx * 0.38, lz = s.z + dz * 0.38;
      let bx = F.tx, bz = F.tz, by, tilt = 0, under = 0, fishAt = null, grab = null, tension = 0, hang = false;
      const wy = VE.waterY(bx, bz, T);
      by = wy;
      if (ph.ph === 'cast') {
        const REL = 0.56;
        if (ph.k < REL) { hang = true; F.r0 = null; F.landed = false; }
        else {
          if (!F.r0) F.r0 = [tip.x, tip.y - 0.07, tip.z];
          const u = (ph.k - REL) / (1 - REL), e = 1 - (1 - u) * (1 - u);
          bx = F.r0[0] + (F.tx - F.r0[0]) * e; bz = F.r0[2] + (F.tz - F.r0[2]) * e;
          by = F.r0[1] + (wy - F.r0[1]) * u + Math.sin(u * Math.PI) * 0.32;
          tilt = (1 - u) * 1.1; tension = 0.45;
          if (u > 0.98 && !F.landed) { F.landed = true; this.splash(F.tx, wy, F.tz, far, true); }
        }
      } else {
        if (!F.landed) { F.landed = true; }
        // drijven: deinen op de golfjes, iets kantelen met de helling van het water
        const gx = VE.waterY(bx + 0.06, bz, T) - VE.waterY(bx - 0.06, bz, T), gz = VE.waterY(bx, bz + 0.06, T) - VE.waterY(bx, bz - 0.06, T);
        const ph0 = s.id * 1.7;
        by = wy + Math.sin(T * 2.3 + ph0) * 0.0025;
        _e.set(gz * 3 + Math.sin(T * 1.3 + ph0) * 0.05, 0, -gx * 3 + Math.cos(T * 1.1 + ph0) * 0.05);
        if (ph.ph === 'wait') {
          if (ph.t < 0.6) under = Math.sin(ph.t / 0.6 * Math.PI) * 0.012;                     // na het landen even inzakken
          if (T > F.nextRip && !far) { F.nextRip = T + 1.0 + ((hash(s.id, Math.floor(T)) % 100) / 100) * 0.9; this.ripple(bx, bz, false); }
        } else if (ph.ph === 'bite') {
          const tk = Math.max(0, Math.sin(ph.t * 17)) * (0.3 + ph.k);                       // tikjes, steeds dieper
          under = tk * 0.016 + (ph.k > 0.75 ? (ph.k - 0.75) * 0.12 : 0);
          tension = 0.25 * ph.k;
          if (T > F.nextRip && !far) { F.nextRip = T + 0.3; this.ripple(bx, bz, false); }
        } else if (ph.ph === 'strike') {
          if (hit) { under = 0.045 + ease(ph.k) * 0.02; tension = 1; }
          else { under = Math.max(0, 0.04 * (1 - ph.k * 2)); tension = 0.3 + 0.4 * Math.sin(ph.k * Math.PI); }
          if (!F.struck) { F.struck = true; this.splash(bx, wy, bz, far, false); this.ripple(bx, bz, true); }
        } else if (ph.ph === 'reel') {
          const e = ease(ph.k);
          bx = F.tx + (lx - F.tx) * e; bz = F.tz + (lz - F.tz) * e;
          const wy2 = VE.waterY(bx, bz, T); by = wy2;
          if (hit) {
            under = 0.02 + Math.sin(ph.t * 11) * 0.008; tension = 1;
            // de vis net onder het water, achter de dobber
            fishAt = [bx + (F.tx - lx) * 0.05, wy2 - 0.035, bz + (F.tz - lz) * 0.05, 0.4];
            if (T > F.nextSp && !far) { F.nextSp = T + 0.22; this.splash(fishAt[0], wy2, fishAt[2], far, false); this.ripple(fishAt[0], fishAt[2], false); }
          } else { under = 0; tension = 0.6; }
          _e.x += Math.sin(ph.t * 9) * 0.25 * (hit ? 1 : 0.4);
        } else {     // land
          F.struck = false;
          const e = ease(Math.min(1, ph.k / 0.7));
          // dobber en vis komen uit het water en zwaaien naar het punt vóór de visser waar zijn linkerhand
          // de vis pakt (binnen bereik van de arm, in de ruimte van het lijf)
          _v.set(-0.05, 0.05, 0.08).applyMatrix4(torsoM);
          const cx = _v.x, cz = _v.z, hy = _v.y + (hit ? 0.0 : 0.05);
          bx = lx + (cx - lx) * e; bz = lz + (cz - lz) * e;
          const wl = VE.waterY(lx, lz, T);
          by = wl + (hy + 0.09 - wl) * e + Math.sin(e * Math.PI) * 0.06;
          hang = e > 0.05; tension = 1;
          if (hit) {
            fishAt = [bx, by - 0.09, bz, 1];
            if (!F.out) { F.out = true; this.splash(lx, wl, lz, far, true); this.ripple(lx, lz, true); }
            if (ph.k > 0.55) grab = _v2.set(fishAt[0], fishAt[1], fishAt[2]);
          }
        }
        if (ph.ph !== 'land') F.out = false;
      }
      F.bx = bx; F.by = by; F.bz = bz; F.lv = this.nv;                // (voor de tests: waar de lijn van deze visser begint)
      // ---- dobber
      if (hang) _q.identity(); else { _e.x += tilt; _q.setFromEuler(_e); }
      _m.compose(_v.set(bx, by - under, bz), _q, _s.set(1, 1, 1));
      this.bob.setMatrixAt(this.nb++, _m);
      const topY = by - under + 0.017;
      // ---- vis aan de haak (spartelt)
      if (fishAt) {
        const sp = F.sp, i = this.nf[sp];
        if (i < 16) {
          const wig = Math.sin(T * (fishAt[3] > 0.5 ? 24 : 14) + s.id) * (fishAt[3] > 0.5 ? 0.55 : 0.3);
          if (fishAt[3] > 0.5) _e.set(0, Math.atan2(dx, dz) + wig * 0.5, Math.PI / 2 + wig * 0.35, 'YXZ');      // hangt aan de bek, kop omhoog
          else _e.set(0, Math.atan2(F.tx - lx, F.tz - lz) - Math.PI / 2 + wig, 0, 'YXZ');                      // zwemt onder water mee
          _q.setFromEuler(_e);
          const sc = VE.ITEM_SCALE * 0.85;
          _m.compose(_v.set(fishAt[0], fishAt[1], fishAt[2]), _q, _s.set(sc, sc, sc));
          this.fish[sp].setMatrixAt(i, _m); this.nf[sp]++;
          _e.order = 'XYZ';
        }
      }
      // ---- lijn: top → dobber (doorhangend of strak), en een stukje onder de dobber
      const P = this.pa.array, seg = far ? SEG_FAR : SEG, w = VE.game.world;
      const ax = tip.x, ay = tip.y, az = tip.z, ex = bx, ey = topY, ez = bz;
      const len = Math.hypot(ex - ax, ez - az);
      const sag = (1 - tension) * (0.012 + len * 0.11);
      let o = this.nv * 3, px = ax, py = ay, pz = az;
      for (let k = 1; k <= seg; k++) {
        const t = k / seg;
        let x = ax + (ex - ax) * t, y = ay + (ey - ay) * t - sag * 4 * t * (1 - t), z = az + (ez - az) * t;
        if (k < seg) { const gnd = Math.max(w.heightAt(x, z), 0) + 0.006; if (y < gnd) y = gnd; }    // nooit door de grond of de oever
        P[o++] = px; P[o++] = py; P[o++] = pz; P[o++] = x; P[o++] = y; P[o++] = z;
        px = x; py = y; pz = z;
      }
      this.nv += seg * 2;
      if (!far || fishAt) {
        const by2 = by - under - 0.026;
        P[o++] = bx; P[o++] = by2; P[o++] = bz;
        if (fishAt) { P[o++] = fishAt[0]; P[o++] = fishAt[1] + (fishAt[3] > 0.5 ? 0.06 : 0.0); P[o++] = fishAt[2]; }
        else { P[o++] = bx; P[o++] = by2 - 0.07; P[o++] = bz; }
        this.nv += 2;
      }
      return grab;
    }
    splash(x, y, z, far, big) {
      if (far) return;
      VE.bus.emit('splash', { x: x, y: y + 0.01, z: z, n: big ? 6 : 3, small: true });
    }
    end(dt) {
      // rimpels bijwerken
      let n = 0;
      const keep = [];
      for (const r of this.rings) {
        r.a += dt; if (r.a >= r.life) continue; keep.push(r);
        const u = r.a / r.life, rad = r.r0 + (r.r1 - r.r0) * (1 - (1 - u) * (1 - u)), f = Math.pow(1 - u, 1.4) * r.k;
        _m.compose(_v.set(r.x, r.y, r.z), _q.identity(), _s.set(rad, 1, rad));
        this.rip.setMatrixAt(n, _m); this.rip.setColorAt(n, _c.setRGB(f, f, f)); n++;
      }
      this.rings = keep;
      this.rip.count = n; this.rip.visible = n > 0; this.rip.instanceMatrix.needsUpdate = true; if (this.rip.instanceColor) this.rip.instanceColor.needsUpdate = true;
      this.bob.count = this.nb; this.bob.visible = this.nb > 0; this.bob.instanceMatrix.needsUpdate = true;
      this.fish.forEach((m, i) => { m.count = this.nf[i]; m.visible = this.nf[i] > 0; m.instanceMatrix.needsUpdate = true; });
      const g = this.line.geometry;
      g.setDrawRange(0, this.nv); this.line.visible = this.nv > 0;
      if (this.nv) { this.pa.updateRange.offset = 0; this.pa.updateRange.count = this.nv * 3; this.pa.needsUpdate = true; }
      this.stats = { fishers: this.n, lineVerts: this.nv, ripples: n, bobbers: this.nb };
    }
  }
  VE.FishingRender = FishingRender;
  // zonder vis-weergave (oude bewoners) de plons van vroeger
  if (VE.bus) VE.bus.on('fished', e => { const g = VE.game; if (!(g && g.sr && g.sr.fr)) VE.bus.emit('splash', { x: e.x, z: e.z }); });
})(window.VE);
