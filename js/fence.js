/* Village Empire — © 2026 Brakeco Games. All rights reserved.
   Palissade en poorten rond het dorp.

   Simulatie: elk stuk is een gewoon gebouw van één tegel (VE.DEFS.fence en .gate): dragers brengen de planken, een
   bouwer zet het neer, vijanden kunnen het afbreken. Anders dan bij andere gebouwen:
   - geen ingang, geen stoepje en geen aarde eronder; de bouwer staat op een vrije buurtegel (fenceStand);
   - world.fmap zegt per tegel: 0 = geen hek, anders eigenaar + 1, + 16 = poort, + 32 = af. Wie erdoor mag, staat in
     Pathfinder.over (js/sim.js): eigen volk door de poort, vijanden moeten het hek eerst kapotmaken (P.breach, js/combat.js).
     Zonder poort klimmen eigen dorpelingen er (langzaam) overheen, zodat een dorp zich nooit kan insluiten.

   Weergave: alle stukken samen in vijf InstancedMeshes (arm, schuine arm, paal, poort, deur) uit fence.glb en gate.glb. Een
   stuk krijgt een arm naar elke buur, volgt de helling van de grond en krijgt een paal op hoeken en uiteinden. */
'use strict';
(function (VE) {
  let N = VE.N; (VE.sizeHooks = VE.sizeHooks || []).push(n => { N = n; });
  const P = VE.Game.prototype;
  VE.FENCE_MAX = 60;                                        // hooguit zoveel stukken in één keer
  // buren: di, dj; recht eerst, dan schuin (index + 2 of + 3 geeft de overkant, zie OPP)
  const NB = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]], OPP = [2, 3, 0, 1, 6, 7, 4, 5];

  /* ---------- simulatie ---------- */
  P.placeFence = function (b, instant) {
    const w = this.world, k = b.j * N + b.i;
    if (w.bld[k] && this.bmap[w.bld[k]]) this.demolish(this.bmap[w.bld[k]]);          // poort op een bestaand stuk hek
    w.bld[k] = b.id; w.soft[k] = 1; w.fmap[k] = (b.owner + 1) | (b.def.gate ? 16 : 0);
    if (w.tree[k]) this.nature.removeTree(w.tree[k]);
    if (w.field[k]) this.nature.removeField(w.field[k]);
    if (!b.def.gate) { w.road[k] = 0; w.wear[k] = 0; if (w.paths) w.paths.clearTile(k); }   // onder een poort loopt het pad door
    w.clearDeco(k);
    b.y = w.heightAt(b.cx, b.cz);
    b.doorK = -1; this.fenceStand(b);
    this.makeMesh(b);
    this.buildings.push(b); this.bmap[b.id] = b;
    if (instant || b.total === 0) this.complete(b, true);
    this.roadsDirty = true;
    return b;
  };
  /* waar de bouwer en de dragers staan: een vrije buurtegel, liefst aan de kant van het dorpshuis */
  P.fenceStand = function (b) {
    const w = this.world, free = k => w.walkable(k) && !w.fmap[k], late = b.unreach > 0 && b.unreach <= this.time;
    if (b.doorK >= 0 && free(b.doorK) && !late) return;
    const hq = this.hqOf ? this.hqOf(b.owner) : this.hq;
    // laatst kon niemand er komen (late): dan alleen een plek waar echt een weg naartoe is
    const reach = k => !this.fencePocket(k, b.owner) && (!late || !hq || !!this.pf.find(hq.doorK, k, b.owner));
    if (late) b.unreach = 0;
    let best = -1, bd = 1e9;
    for (let n = 0; n < 8; n++) {
      const i = b.i + NB[n][0], j = b.j + NB[n][1]; if (!w.inb(i, j)) continue;
      const k = j * N + i; if (!free(k)) continue;
      const d = (hq ? VE.M.hypot(i + 0.5 - hq.dx, j + 0.5 - hq.dz) : 0) + (n > 3 ? 1.2 : 0);
      if (d < bd && reach(k)) { bd = d; best = n; }
    }
    b.doorI = b.i + (best < 0 ? 0 : NB[best][0]); b.doorJ = b.j + (best < 0 ? 0 : NB[best][1]);      // helemaal ingesloten: op de plek zelf
    b.doorK = b.doorJ * N + b.doorI; b.dx = b.doorI + 0.5; b.dz = b.doorJ + 0.5;
  };
  /* ligt tegel k in een ingesloten hoekje (tussen rotsen, water of gebouwen) waar niemand kan komen? Een hek telt als doorgang */
  P.fencePocket = function (k, owner) {
    const w = this.world, hq = this.hqOf ? this.hqOf(owner) : this.hq, seen = new Set([k]), Q = [k];
    for (let q = 0; q < Q.length; q++) {
      const c = Q[q]; if (Q.length > 80 || (hq && c === hq.doorK)) return false;
      for (let n = 0; n < 4; n++) {
        const i = c % N + NB[n][0], j = ((c / N) | 0) + NB[n][1]; if (!w.inb(i, j)) continue;
        const e = j * N + i; if (seen.has(e) || !(w.walkable(e) || w.fmap[e])) continue;
        seen.add(e); Q.push(e);
      }
    }
    return true;
  };
  P.fenceDone = function (b) { this.world.fmap[b.j * N + b.i] |= 32; this._fd = true; };
  /* over een eigen hek: omhoog en weer omlaag */
  P.climbY = function (s) { const d = Math.max(Math.abs(s.x - Math.floor(s.x) - 0.5), Math.abs(s.z - Math.floor(s.z) - 0.5)) * 2; return 0.36 * (1 - d * d); };
  /* geen los model per stuk: FenceView tekent alles; group en mesh zijn er voor de rest van de code (prioriteit, voortgang) */
  P.fenceMesh = function (b) {
    const g = new THREE.Group(); g.position.set(b.cx, b.y, b.cz); g.userData.b = b;
    b.group = g; b.mesh = new THREE.Object3D(); g.add(b.mesh); b.anims = []; b.chimneys = []; b.scaffold = null; b.upScaf = null;
    b.mesh.scale.y = b.built ? 1 : 0.03 + 0.97 * (b.total ? b.used / b.total : 0);
    b.prioMesh = null; this.prioMark(b);
    this.root.add(g);
    if (!this._fenceV) this._fenceV = new FenceView(this);
    this._fd = true;
  };

  /* ---------- plaatsen: de tegels van een lijn ---------- */
  /* van (i0, j0) naar (i1, j1), recht of schuin aaneengesloten, hooguit VE.FENCE_MAX tegels */
  VE.fenceLine = function (i0, j0, i1, j1) {
    const out = [], di = Math.abs(i1 - i0), dj = Math.abs(j1 - j0), si = Math.sign(i1 - i0), sj = Math.sign(j1 - j0), n = Math.max(di, dj);
    for (let t = 0; t <= n && out.length < VE.FENCE_MAX; t++) {
      const i = i0 + si * (di === n ? t : Math.round(t * di / n)), j = j0 + sj * (dj === n ? t : Math.round(t * dj / n));
      out.push(j * N + i);
    }
    return out;
  };
  /* buren waarmee een stuk op (i, j) verbonden is (nummers in NB). Schuin alleen als het niet ook via een rechte buur gaat */
  function links(w, i, j, own) {
    const at = (a, b) => w.inb(a, b) && w.fmap[b * N + a] && (w.fmap[b * N + a] & 15) === own, L = [];
    for (let n = 0; n < 8; n++) {
      const di = NB[n][0], dj = NB[n][1];
      if (at(i + di, j + dj) && (n < 4 || (!at(i + di, j) && !at(i, j + dj)))) L.push(n);
    }
    return L;
  }
  /* richting van een poort (buurnummer): in de lijn van het hek eromheen */
  function gateDir(L) { for (const n of L) if (L.includes(OPP[n])) return n; return L.length ? L[0] : 0; }
  const ANG = NB.map(d => Math.atan2(-d[1], d[0]));        // draaiing om y waarmee +x naar de buur wijst
  VE.gateAngle = (g, i, j) => { const n = gateDir(links(g.world, i, j, g.cur + 1)); return { rot: ANG[n], long: n > 3 }; };
  VE.fenceLinks = links;
  /* alle stukken die aan b vastzitten (hek en poort) */
  VE.fenceGroup = function (g, b) {
    const seen = new Set([b.id]), q = [b];
    for (let n = 0; n < q.length; n++) for (const l of links(g.world, q[n].i, q[n].j, b.owner + 1)) {
      const o = g.bmap[g.world.bld[(q[n].j + NB[l][1]) * N + q[n].i + NB[l][0]]];
      if (o && !seen.has(o.id)) { seen.add(o.id); q.push(o); }
    }
    return q;
  };

  /* ---------- weergave ---------- */
  const _m = new THREE.Matrix4(), _r = new THREE.Matrix4();
  class FenceView {
    constructor(g) {
      this.g = g; this.im = {}; this.gates = []; this.ver = ''; this.open = new Map();
      this.root = new THREE.Group(); g.root.add(this.root);
    }
    geos() {
      const f = VE.buildModel('fence', 1), t = VE.buildModel('gate', 1), an = (m, k) => m.anims.find(a => a.kind === k);
      const dr = an(t, 'door');
      this.hinge = [dr.x, dr.y, dr.z];
      return { arm: an(f, 'arm').geo, armd: an(f, 'armd').geo, post: an(f, 'post').geo, gate: t.geo, door: dr.geo };
    }
    get meshes() { return Object.values(this.im).filter(m => m.count > 0); }
    put(kind, geo, M) {
      let im = this.im[kind]; const n = M.length;
      if (!im || im.geometry !== geo || im.cap < n) {
        if (im) { this.root.remove(im); im.dispose(); }
        const cap = Math.max(64, Math.ceil(n * 1.5));
        im = this.im[kind] = new THREE.InstancedMesh(geo, this.g.mats.building, cap);
        im.cap = cap; im.castShadow = im.receiveShadow = true; im.frustumCulled = false; im.name = 'fence_' + kind;
        this.root.add(im);
      }
      im.count = n; im.visible = n > 0; im.userData.ids = M.map(e => e.id);
      M.forEach((e, i) => im.setMatrixAt(i, e.m)); im.instanceMatrix.needsUpdate = true;
    }
    rebuild() {
      const g = this.g, w = g.world, G = this.geos(), L = { arm: [], armd: [], post: [], gate: [], door: [] };
      this.gates.length = 0;
      const hard = (i, j) => !w.inb(i, j) || !w.walkable(j * N + i);
      for (const b of g.buildings) {
        if (!b.alive || !b.def.fence) continue;
        const L0 = links(w, b.i, b.j, b.owner + 1), hc = w.heightAt(b.cx, b.cz), sy = b.built ? 1 : 0.22 + 0.7 * (b.total ? b.used / b.total : 0);
        b.y = hc;
        // van (0,0) langs +x naar buur n; de bovenkant volgt de grond (afschuiven, niet kantelen: palen blijven recht)
        const arm = (n, len, h0, h1, sx) => {
          const l = VE.M.hypot(NB[n][0], NB[n][1]), dx = NB[n][0] / l, dz = NB[n][1] / l;
          return new THREE.Matrix4().set(dx * sx, 0, -dz, b.cx, (h1 - h0) / len * sx, sy, 0, h0, dz * sx, 0, dx, b.cz, 0, 0, 0, 1);
        };
        const edge = n => w.heightAt(b.cx + NB[n][0] * 0.499, b.cz + NB[n][1] * 0.499), add = n => L[n > 3 ? 'armd' : 'arm'].push({ id: b.id, m: arm(n, n > 3 ? 0.7071 : 0.5, hc, edge(n), 1) });
        if (b.def.gate) {
          const n = gateDir(L0), o = OPP[n], h1 = edge(n), h0 = edge(o), sx = n > 3 ? 1.4142 : 1;
          const m = arm(n, n > 3 ? 1.4142 : 1, h0, h1, sx); m.elements[13] = (h0 + h1) / 2;
          L.gate.push({ id: b.id, m: m });
          this.gates.push({ b: b, m: m, k: 0, id: b.id });
          for (const q of L0) if (q !== n && q !== o) add(q);
          continue;
        }
        const D = L0.slice();
        // los stuk: van links naar rechts. Uiteinde tegen een muur, rots of water: doortrekken, zodat er geen kier blijft
        if (!D.length) D.push(0, 2);
        else if (D.length === 1 && D[0] < 4) { const o = OPP[D[0]]; if (hard(b.i + NB[o][0], b.j + NB[o][1])) D.push(o); }
        for (const n of D) add(n);
        if (!(D.length === 2 && OPP[D[0]] === D[1])) L.post.push({ id: b.id, m: new THREE.Matrix4().makeScale(1, sy, 1).setPosition(b.cx, hc, b.cz) });
      }
      for (const k of ['arm', 'armd', 'post', 'gate']) this.put(k, G[k], L[k]);
      this.doorGeo = G.door; this.doors(true, 0);
      this.stats = { arm: L.arm.length, armd: L.armd.length, post: L.post.length, gate: L.gate.length };
    }
    /* deuren: open zolang er een eigen dorpeling of bondgenoot vlakbij is (alleen beeld; de simulatie kijkt naar de eigenaar) */
    doors(force, dt) {
      const g = this.g; let moved = force;
      for (const e of this.gates) {
        const b = e.b; let near = false;
        if (b.built) for (const s of g.settlers) { const dx = s.x - b.cx, dz = s.z - b.cz; if (dx * dx + dz * dz < 0.95 && !s.hidden && !g.enemies(s.owner, b.owner)) { near = true; break; } }
        const o = this.open.get(e.id) || 0, t = near ? 1 : 0, v = o + (t - o) * Math.min(1, dt * 7), q = Math.abs(v - t) < 0.01 ? t : v;
        if (q !== o) { this.open.set(e.id, q); moved = true; }
      }
      if (!moved) return;
      const H = this.hinge;
      this.put('door', this.doorGeo, this.gates.map(e => ({ id: e.id, m: _m.clone().multiplyMatrices(e.m, _r.makeRotationY((this.open.get(e.id) || 0) * 1.75).setPosition(H[0], H[1], H[2])) })));
    }
    update(dt) {
      const ver = VE.modelSource.fence + VE.modelSource.gate;
      if (this.g._fd || ver !== this.ver) { this.g._fd = false; this.ver = ver; this.rebuild(); } else if (this.gates.length) this.doors(false, dt);
    }
  }
  VE.FenceView = FenceView;
})(window.VE);
