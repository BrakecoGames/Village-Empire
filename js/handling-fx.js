/* Village Empire — © 2026 Brakeco Games. All rights reserved.
   Oppakken en neerleggen in beeld (hoort bij js/handling.js). Alleen weergave: leest s.h, verandert niets aan de simulatie.

   Oppakken: het stuk ligt op zijn plek (de stapel tekent het) tot de greep; daarna gaat het vloeiend van precies die
   plek naar de draaghouding. Neerleggen is het omgekeerde: het eindigt precies waar de stapel het volgende stuk tekent.
   De armen volgen het voorwerp, dus de handen zitten er altijd omheen. */
'use strict';
(function (VE) {
  const R = VE.SettlerRenderGLB && VE.SettlerRenderGLB.prototype; if (!R) return;
  const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), M4 = () => new THREE.Matrix4();
  const _a = V(), _b = V(), _c = V(), _d = V(), _e3 = V(), _sh = V(), _ho = V(), _sc = V(), _sc2 = V(), _one = new THREE.Vector3(1, 1, 1);
  const _q1 = Q(), _q2 = Q(), _m1 = M4(), _m2 = M4(), _inv = M4(), _it = M4(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
  const smooth = t => { t = VE.clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const BEND = { torso: 1.05, head: -0.55, drop: 0.027, fwd: 0.006 };      // romp voorover, heupen omlaag; de knieën volgen via ik()

  /* tijd binnen de handeling, vloeiend tussen twee ticks; na de greep nooit terug naar ervoor */
  const time = h => { const t = Math.max(0, h.t - (1 - VE.alpha) * VE.TICK); return h.ok ? Math.max(h.gr, t) : Math.min(h.gr, t); };
  const active = s => s.h && s.h.k !== 'wait' ? s.h : null;

  /* halve afmetingen van een goed (item-lokaal) */
  R.half = function (r) {
    const C = this._half && this._half.v === VE.itemGeoVer ? this._half : (this._half = { v: VE.itemGeoVer });
    if (C[r]) return C[r];
    const g = VE.itemGeo(r); g.computeBoundingBox(); const b = g.boundingBox;
    return (C[r] = { e: new THREE.Vector3((b.max.x - b.min.x) / 2, (b.max.y - b.min.y) / 2, (b.max.z - b.min.z) / 2), c: new THREE.Vector3((b.max.x + b.min.x) / 2, (b.max.y + b.min.y) / 2, (b.max.z + b.min.z) / 2), lo: b.min.y });
  };
  const ext = (H, M, ax) => { let n = 0; const e = M.elements; for (let i = 0; i < 3; i++) n += [H.e.x, H.e.y, H.e.z][i] * Math.abs(e[i * 4] * ax.x + e[i * 4 + 1] * ax.y + e[i * 4 + 2] * ax.z); return n; };

  /* waar het stuk op de grond of op de stapel ligt (wereldmatrix). Na de greep blijft de plek vast. */
  R.restPose = function (s, h, out) {
    const g = VE.game, K = VE.ITEM_SCALE;
    if (h.ok && h._m) return out.copy(h._m);
    let ok = false;
    if (h.log) {
      const p = h.log, w = g.world;
      _q1.setFromAxisAngle(Y, Math.atan2(-p.dir[1], p.dir[0]));
      out.compose(_a.set(p.x, w.heightAt(p.x, p.z) + p.R * 0.85, p.z), _q1, _sc.set(p.len / 0.24, p.R / 0.035, p.R / 0.035)); ok = true;
    } else if (h.b && !h.door && g.piles && h.b.alive) {
      let rank = 0;                                                       // meer dragers tegelijk: ieder zijn eigen stuk
      for (const o of g.settlers) { const q = o.h; if (q && q !== h && !q.ok && q.b === h.b && q.io === h.io && q.r === h.r && q.k === h.k && (q.t / q.gr > h.t / h.gr || (q.t / q.gr === h.t / h.gr && o.id < s.id))) rank++; }
      const n = g.piles.amount(h.b, h.io, h.r, h.up);
      const q = h.k === 'up' ? (h.ok ? n : Math.max(0, n - 1 - rank)) : (h.ok ? n - 1 : n + rank);
      if (h.r === 'fish') { if (h.k === 'up') s._fsp = g.piles.species(h.b, q, h.io, h.up); else g.piles.setSpecies(h.b, q, s._fsp !== undefined ? s._fsp : (s._fsp = s.id % 4), h.io, h.up); }
      ok = g.piles.pose(h.b, h.io, h.r, h.up, q, out);
    }
    if (!ok) {
      const H = this.half(h.r), y = g.world.heightAt(h.x, h.z), slide = h.door && h.k === 'up' && !h.ok ? 1 - smooth(time(h) / (h.gr * 0.85)) : 0;
      _q1.setFromAxisAngle(Y, (s.id * 1.7) % 0.6 - 0.3 + (h.door ? 0 : (h.x * 7) % 3));
      out.compose(_a.set(h.x, y - H.lo * K, h.z - slide * 0.28), _q1, _sc.set(K, K, K));
    }
    if (h.ok) h._m = out.clone();
    return out;
  };

  /* houding: door de knieën, romp voorover, hoofd kijkt mee; op s._pose, vóór de wereldmatrices */
  R.handPose = function (s) {
    const h = active(s); if (!h) return;
    const t = time(h), P = s._pose, I = this.A.idx, up = h.k === 'up', heavy = VE.handWeight(h.r) === 'heavy';
    const g1 = h.gr, w = t <= g1 ? smooth(t / g1) : 1 - smooth((t - g1) / (h.d - g1));
    this.restPose(s, h, _it);
    const hy = _it.elements[13] - VE.ipos(s, 'y'), c = w * VE.clamp(1.08 - hy / 0.3, 0.12, 1);
    const rot = (name, a) => { const o = I[name] * 7; _q1.set(P[o + 3], P[o + 4], P[o + 5], P[o + 6]); _q2.setFromAxisAngle(X, a); _q1.premultiply(_q2); P[o + 3] = _q1.x; P[o + 4] = _q1.y; P[o + 5] = _q1.z; P[o + 6] = _q1.w; };
    const back = heavy ? 0.13 * Math.sin(Math.PI * VE.clamp(up ? (t - g1) / (h.d - g1) : 1 - t / g1, 0, 1)) : 0;   // zwaar: tegenwicht
    // voeten blijven staan: hun plek vóór het buigen onthouden (in de ruimte van de bewoner)
    const F = s._feet || (s._feet = { R: M4(), L: M4(), on: false }); F.on = true;
    for (const sd of ['R', 'L']) { F[sd].identity(); for (const n of ['hips', 'leg' + sd, 'shin' + sd, 'foot' + sd]) { const o = I[n] * 7; _m1.compose(_a.set(P[o], P[o + 1], P[o + 2]), _q1.set(P[o + 3], P[o + 4], P[o + 5], P[o + 6]), _one); F[sd].multiply(_m1); } }
    rot('torso', BEND.torso * c - back * (1 - c)); rot('head', BEND.head * c);
    P[I.hips * 7 + 1] -= BEND.drop * c; P[I.hips * 7 + 2] += BEND.fwd * c;
  };
  /* na de wereldmatrices: benen naar de voeten die blijven staan, dus de knieën buigen */
  R.handFeet = function (s) {
    const F = s._feet, W = this.world, I = this.A.idx; if (!F || !F.on) return; F.on = false;
    _inv.copy(W[I.hips]).invert();
    for (const sd of ['R', 'L']) {
      _m1.multiplyMatrices(W[I.root], F[sd]); _a.setFromMatrixPosition(_m1).applyMatrix4(_inv);
      this.ik(s, 'leg' + sd, _a, 1, 1.05);
      _e3.setFromMatrixPosition(W[I['foot' + sd]]); W[I['foot' + sd]].copy(_m1).setPosition(_e3);
    }
  };

  /* hand naar een punt (wereld): schouder en elleboog buigen, w = hoeveel */
  R.aimArm = function (s, side, tx, w) {
    if (w <= 0) return;
    _inv.copy(this.world[this.A.idx.torso]).invert(); this.ik(s, 'arm' + side, _a.copy(tx).applyMatrix4(_inv), w, 1.15);
  };
  /* beide handen om het voorwerp: smal = van opzij, breed = van onderen. Lange stukken (stam, plank) langs hun eigen
     as: dwars voor het lijf op twee plekken eronder, in de lengterichting naast het dichtstbijzijnde stuk. */
  R.gripBoth = function (s, r, M, w) {
    const W = this.world, I = this.A.idx, H = this.half(r), E = [H.e.x, H.e.y, H.e.z];
    _c.set(1, 0, 0).transformDirection(W[I.torso]); _d.set(0, 0, 1).transformDirection(W[I.torso]); _d.y = 0; _d.normalize();
    _e3.copy(H.c).applyMatrix4(M);
    const hx = ext(H, M, _c), hy = ext(H, M, Y), hz = ext(H, M, _d), a = E.indexOf(Math.max(...E)), len = E[a] * _b.setFromMatrixColumn(M, a).length();
    const t = Math.max(E[(a + 1) % 3], E[(a + 2) % 3]) * VE.ITEM_SCALE, long = len > 0.075 && len > t * 2.2;
    if (long) { _b.normalize(); if (_b.dot(_c) < 0) _b.negate(); }
    const lat = long ? _b.dot(_c) ** 2 : 0, near = long && _b.dot(_d) > 0 ? -1 : 1, wide = hx > 0.075, x = wide ? 0.066 : hx + 0.012;
    for (const side of ['R', 'L']) {
      const q = side === 'R' ? 1 : -1; _a.copy(_e3);
      if (long) {
        _a.addScaledVector(_b, q * 0.06 * lat + near * len * 0.5 * (1 - lat)).addScaledVector(_c, q * (t + 0.014) * (1 - lat)).addScaledVector(_d, -(t + 0.004) * lat);
        _a.y -= t * 0.6 * lat;
      } else {
        _a.addScaledVector(_c, q * x);
        if (wide) { _a.y -= hy * 0.7; _a.addScaledVector(_d, -hz * 0.9); } else _a.addScaledVector(_d, -hz * 0.25);
      }
      this.aimArm(s, side, _a.clone(), w);
    }
  };

  /* draaghouding van het voorwerp voor de borst: overal even groot (VE.ITEM_SCALE) */
  R.carryPose = function (out) {
    const K = VE.ITEM_SCALE;
    this.world[this.A.idx.carry].decompose(_a, _q1, _sc); _q2.setFromAxisAngle(Y, 0.08); _q1.multiply(_q2);
    return out.compose(_a, _q1, _sc.set(K, K, K));
  };
  const mix = (A, B, k, out) => {
    A.decompose(_a, _q1, _sc); B.decompose(_b, _q2, _sc2);
    const lift = Math.sin(Math.PI * k) * 0.012;
    _a.lerp(_b, k); _a.y += lift; _q1.slerp(_q2, k); _sc.lerp(_sc2, k);
    return out.compose(_a, _q1, _sc);
  };
  const itemOf = (R0, s, r) => r === 'fish' ? R0.fishSp[s._fsp !== undefined ? s._fsp : s.id % 4] : R0.items[r];
  R.drawItem = function (it, M) { if (it && it.n < it.mesh.instanceMatrix.count) it.mesh.setMatrixAt(it.n++, M); };

  /* na de wereldmatrices: voorwerp op zijn plek, armen eromheen. held = matrix van het voorwerp in de hand als iemand
     het anders vasthoudt (visser). Geeft true als het voorwerp hier al getekend is. */
  R.handItem = function (s, held) {
    const h = active(s);
    if (!h) {
      if (s.h && s.h.loose) { this.restPose(s, s.h, _it); this.drawItem(itemOf(this, s, s.h.r), _it); }     // prooi ligt klaar
      if (!s.carry || held) return false;
      this.carryPose(_it); this.gripBoth(s, s.carry, _it, 1); this.drawItem(itemOf(this, s, s.carry), _it);
      return true;
    }
    const t = time(h), up = h.k === 'up', g1 = h.gr;
    this.restPose(s, h, _m2);
    const to = held || this.carryPose(_m1).clone();
    // k = 0 op de stapel, 1 in de draaghouding
    const k = up ? (h.ok ? smooth((t - g1) / (h.d - g1)) : 0) : (h.ok ? 0 : 1 - smooth(t / g1));
    const M = mix(_m2.clone(), to, k, _it);
    const w = up ? smooth(t / (g1 * 0.9)) : h.ok ? 1 - smooth((t - g1) / ((h.d - g1) * 0.7)) : 1;
    if (!held) this.gripBoth(s, h.r, M, w);
    else { _c.setFromMatrixPosition(M); this.aimArm(s, 'L', _c.clone(), up ? w : h.ok ? w : smooth(t / g1)); }
    if (h.k === 'down' && h.ok) { if (h.door && !h._g) { h._g = 1; this.ghosts.push({ it: itemOf(this, s, h.r), m: h._m.clone(), t: 0 }); } return true; }
    if (up && !h.ok && (h.log || (h.b && !h.door))) return true;               // het stuk ligt nog op zijn plek en is daar al getekend
    this.drawItem(itemOf(this, s, h.r), M);
    return true;
  };
  /* goed dat voor een deur is neergezet, schuift naar binnen */
  R.drawGhosts = function (dt) {
    const G = this.ghosts; if (!G.length) return;
    const sp = VE.game && VE.playing !== false ? VE.game.speed : 1;
    for (const g of G) {
      g.t += dt * sp; const k = smooth(g.t / 0.5), z = 1 - smooth((g.t - 0.35) / 0.15);
      _it.copy(g.m); _it.elements[14] -= 0.28 * k; _it.scale(_sc.set(z, z, z)); this.drawItem(g.it, _it);
    }
    this.ghosts = G.filter(g => g.t < 0.5);
  };
})(window.VE);
