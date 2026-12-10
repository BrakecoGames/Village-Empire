/* Village Empire — © 2026 Brakeco Games. All rights reserved.
   Veldkanon naast de kanonnier (soldaattype 'cannon', js/config.js). Model: public/models/cannon.glb, gemaakt in
   tools/blender/models/cannon.py (nodes cannon_carriage, cannon_wheel, cannon_barrel).

   Alleen weergave: de simulatie kent het kanon als één soldaat (de kanonnier). Het kanon staat vóór hem, in zijn
   kijkrichting; de wielen draaien mee als hij loopt en de loop slaat terug bij elk schot (bus-event 'muzzle').
   Per frame bijgewerkt (main.js), met de vloeiende posities tussen twee ticks (VE.ipos / VE.irot). */
'use strict';
(function (VE) {
  const URL = 'public/models/cannon.glb' + (VE.VERSION ? '?v=' + VE.VERSION : '');
  const WHEEL_R = 0.11, WHEEL_X = 0.115, PIVOT_Y = 0.165, AHEAD = 0.2, SIDE = 0.24, RECOIL = 0.07;   // kanon vóór en links van de kanonnier (hij staat naast het staartstuk)
  VE.CANNON_AT = { ahead: AHEAD, side: SIDE, muzzle: AHEAD + 0.29, y: PIVOT_Y + 0.02 };
  const GEO = { carriage: null, wheel: null, barrel: null };

  /* reserve zonder GLB: eenvoudige affuit, twee wielen en een bronzen loop */
  function procGeo() {
    const c = new VE.Model(881);
    c.box(0.07, 0.04, 0.5, 0x8a5a34, { y: 0.04, z: -0.22, rx: 0.2 }); c.box(0.12, 0.06, 0.24, 0x6a4226, { y: 0.09 });
    const w = new VE.Model(882);
    w.cyl(WHEEL_R, WHEEL_R, 0.024, 12, 0x6a4226, { rz: Math.PI / 2, y: -0.012 });
    const b = new VE.Model(883);
    b.cyl(0.036, 0.048, 0.41, 10, 0xb8863b, { rx: Math.PI / 2, z: -0.14 });
    return { carriage: c.build(), wheel: w.build(), barrel: b.build() };
  }
  const ready = (VE.loadGlb ? VE.loadGlb(URL) : Promise.reject(new Error('geen loader'))).then(gltf => {
    for (const k of ['carriage', 'wheel', 'barrel']) { const n = gltf.scene.getObjectByName('cannon_' + k); if (n) GEO[k] = VE.bakeGlbNode(n, 880); }
    VE.cannonSource = GEO.carriage && GEO.wheel && GEO.barrel ? 'glb' : 'partial';
    if (VE.game && VE.game.cannonR) VE.game.cannonR.reset();
  }).catch(e => { VE.cannonSource = 'procedural'; console.warn('[Village Empire] kanon: GLB niet geladen, eenvoudig kanon.', e && e.message || e); });
  VE.cannonReady = ready;

  class CannonRender {
    constructor(game) {
      this.g = game; this.pool = []; this.by = new Map(); this.rec = new Map(); this.last = 0;
      this.mat = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 14, specular: 0x222018 });
    }
    geo() {
      if (GEO.carriage && GEO.wheel && GEO.barrel) return GEO;
      if (!this.proc) this.proc = procGeo();
      return this.proc;
    }
    /* na het laden van de GLB: bestaande kanonnen opnieuw opbouwen */
    reset() { for (const c of this.pool) this.g.root.remove(c.grp); this.pool = []; this.by.clear(); }
    make() {
      const G = this.geo(), grp = new THREE.Group(), mk = geo => { const m = new THREE.Mesh(geo, this.mat); m.castShadow = true; m.receiveShadow = true; grp.add(m); return m; };
      const car = mk(G.carriage), wl = mk(G.wheel), wr = mk(G.wheel), bar = mk(G.barrel);
      wl.position.set(-WHEEL_X, WHEEL_R, 0); wr.position.set(WHEEL_X, WHEEL_R, 0); bar.position.set(0, PIVOT_Y, 0);
      grp.name = 'fieldCannon';
      this.g.root.add(grp);
      return { grp: grp, car: car, wl: wl, wr: wr, bar: bar, spin: 0, x: null, z: null, used: false };
    }
    render(list) {
      const now = performance.now() / 1000, dt = Math.min(0.1, this.last ? now - this.last : 0); this.last = now;
      for (const c of this.pool) c.used = false;
      const w = this.g.world;
      for (const s of list) {
        if (s.mode !== 'soldier' || !s.sol || s.sol.t !== 'cannon' || s.hidden) continue;
        let c = this.by.get(s.id);
        if (!c) { c = this.pool.find(p => !p.used && !p.id) || null; if (!c) { c = this.make(); this.pool.push(c); } c.id = s.id; this.by.set(s.id, c); c.x = null; }
        c.used = true; c.grp.visible = true;
        const r = VE.irot(s), x = VE.ipos(s, 'x') + Math.sin(r) * AHEAD + Math.cos(r) * SIDE, z = VE.ipos(s, 'z') + Math.cos(r) * AHEAD - Math.sin(r) * SIDE;
        // wielen draaien met de afgelegde weg (vooruit of achteruit)
        if (c.x !== null) { const dx = x - c.x, dz = z - c.z; c.spin += (dx * Math.sin(r) + dz * Math.cos(r)) / WHEEL_R; }
        c.x = x; c.z = z;
        // terugslag: de loop schiet naar achteren en komt langzaam terug, de affuit schuift een tikje mee
        let k = this.rec.get(s.id) || 0;
        if (k > 0) { k = Math.max(0, k - dt * 1.8); if (k > 0) this.rec.set(s.id, k); else this.rec.delete(s.id); }
        const kick = RECOIL * Math.pow(k, 2);
        const sink = s._dead !== undefined ? Math.max(0, s._dead - 4.3) * 0.2 : 0;   // verslagen: zakt weg met de kanonnier
        c.grp.position.set(x - Math.sin(r) * kick * 0.3, w.heightAt(x, z) - sink, z - Math.cos(r) * kick * 0.3);
        c.grp.rotation.set(0, r, 0);
        c.bar.position.z = -kick; c.bar.rotation.x = -0.06 - k * 0.05;      // licht omhoog gericht, schiet op bij het schot
        c.wl.rotation.x = c.wr.rotation.x = c.spin;
      }
      for (const c of this.pool) if (!c.used) { c.grp.visible = false; if (c.id) { this.by.delete(c.id); c.id = 0; } }
    }
    count() { let n = 0; for (const c of this.pool) if (c.used) n++; return n; }
    dispose() { this.reset(); }
  }
  VE.CannonRender = CannonRender;
  // schot van een kanon: terugslag (de bus kent geen afmelden, dus één luisteraar voor het lopende spel)
  VE.bus.on('muzzle', e => { const g = VE.game; if (g && g.cannonR && e && e.big && e.id) g.cannonR.rec.set(e.id, 1); });

  const G = VE.Game.prototype, init0 = G.init, dispose0 = G.dispose;
  G.init = function (save) { init0.call(this, save); try { this.cannonR = new CannonRender(this); } catch (e) { console.warn('[Village Empire] kanon', e); } };
  G.dispose = function () { if (this.cannonR) { this.cannonR.dispose(); this.cannonR = null; } return dispose0.call(this); };
})(window.VE);
