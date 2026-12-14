/* Village Empire — © 2026 Brakeco Games. All rights reserved.
   Varkensboerderij en slager in beeld en geluid.

   Alleen weergave: leest de simulatie (b.pigs, b.fodder, b.output.pig, b.working, de werker) en verandert er niets aan.
   Geen sim-random, niets in de spelstatus of de snapshot (de toestand staat hier, en op de game als g._pigs).

   - Elk varken in het hok is een echt varken uit de simulatie: biggen groeien zichtbaar, en varkens die op een
     drager wachten (b.output.pig) lopen nog rond tot ze opgehaald worden.
   - Alle varkens van ALLE boerderijen samen: drie InstancedMeshes (romp, kop, poot) = 3 draw calls. Alleen hokken
     in beeld worden getekend en bewogen; ver weg staan de varkens stil.
   - De varkenshoeder (strooit graan) en de slager (bij het hakblok) zijn 'poppen' die de bewoners-renderer meetekent,
     net als de zager (js/sawmill-fx.js).
   - Geluid: de dichtstbijzijnde boerderijen mét varkens, hooguit VE.audio.NEARBY.pigfarm.max tegelijk. De afstanden
     staan bovenin js/audio.js (NEARBY). */
'use strict';
(function (VE) {
  const FOOT = 0.047;                                                     // grond in het hok, t.o.v. b.y
  const PEN = { x0: -0.6, x1: 0.1, z0: -0.1, z1: 0.7 };                   // waar het midden van een varken mag komen (hek: pigfarm.py)
  const HATCH = { x: -0.3, z: -0.16 };                                    // luik van de stal
  const TROUGH = { x: 0.08, z0: 0.36, z1: 0.64 };                         // plek bij de voertrog (kop naar +x)
  const HERDER = { x: 0.46, z: 0.5, rot: -Math.PI / 2 }, CUTTER = { x: 0.2, z: 0.15, rot: Math.PI / 2 };
  const SPEED = 0.13, TURN = 3.2, GAP = 0.2;                              // loopsnelheid (tegels/s), draaisnelheid (rad/s), tussenruimte
  const ANIM_DIST = 42, MAX_PUPPETS = 16, CAP = 800;
  const LEGS = ['legFL', 'legFR', 'legBL', 'legBR'], SWING = [1, -1, -1, 1], TAU = Math.PI * 2;
  // draaipunten (gelijk aan tools/blender/lib/ve_pig.py; het GLB geeft ze zelf door)
  const AT = { head: [0, 0.097, 0.085], legFL: [-0.034, 0.062, 0.062], legFR: [0.034, 0.062, 0.062], legBL: [-0.034, 0.062, -0.062], legBR: [0.034, 0.062, -0.062] };

  const _b = new THREE.Matrix4(), _l = new THREE.Matrix4(), _o = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  const _one = new THREE.Vector3(1, 1, 1), _X = new THREE.Vector3(1, 0, 0), _c = new THREE.Color(), _e = new THREE.Euler();
  const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sph = new THREE.Sphere(new THREE.Vector3(), 1.3);
  const R = (a, b) => a + Math.random() * (b - a);
  const near0 = a => a - Math.round(a / TAU) * TAU;                        // hoek naar -π..π

  /* eenvoudig varken als reserve (pigs.glb niet geladen) */
  function procParts() {
    const b = new VE.Model(61), h = new VE.Model(62), l = new VE.Model(63);
    b.ball(0.075, 0xf0a79c, { y: 0.089, sx: 0.75, sy: 0.75, sz: 1.35 }, 1);
    h.ball(0.045, 0xf0a79c, { z: 0.018 }, 1); h.cyl(0.021, 0.026, 0.04, 8, 0xe8877f, { y: -0.01, z: 0.05, rx: Math.PI / 2 });
    for (const s of [-1, 1]) { h.ball(0.007, 0x1e140e, { x: s * 0.031, y: 0.014, z: 0.045 }); h.cone(0.016, 0.034, 4, 0xde8a80, { x: s * 0.027, y: 0.034, z: 0.012, rx: 0.5 }); }
    l.cyl(0.016, 0.012, 0.062, 6, 0xf0a79c, { y: -0.062 });
    return { body: b.build(), head: h.build(), leg: l.build() };
  }
  let GEO = null; VE.pigSource = 'loading';
  VE.pigReady = (VE.loadGlb ? VE.loadGlb('public/models/pigs.glb' + (VE.VERSION ? '?v=' + VE.VERSION : '')) : Promise.reject(new Error('geen lader'))).then(gltf => {
    const S = gltf.scene, g = {}; S.updateMatrixWorld(true);
    for (const k of ['body', 'head', 'leg']) { const n = S.getObjectByName('pig_' + k); if (!n) throw new Error('node pig_' + k + ' ontbreekt'); g[k] = VE.bakeGlbNode(n, 610 + k.length); }
    for (const k in AT) { const n = S.getObjectByName('pig_at_' + k); if (n) { n.getWorldPosition(_p); AT[k] = [_p.x, _p.y, _p.z]; } }
    GEO = g; VE.pigSource = 'glb';
    if (VE.game && VE.game._pigs) VE.game._pigs.setGeo(g);
  }).catch(e => { VE.pigSource = 'procedural'; console.warn('[Village Empire] varkens: GLB niet geladen, eenvoudig model.', e && e.message || e); });

  class PigfarmFx {
    constructor(g) {
      this.g = g; this.st = new Map(); this.puppets = []; this.cleanT = 0;
      this.mat = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 8, specular: 0x1a1414 });
      const G = GEO || procParts(), mk = (geo, n) => {
        const im = new THREE.InstancedMesh(geo, this.mat, n);
        im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);   // zie VE-001
        im.count = 0; im.castShadow = !VE.isMobile; im.receiveShadow = false; im.frustumCulled = false; im.visible = false; im.name = 'pigs';
        g.root.add(im); return im;
      };
      this.body = mk(G.body, CAP); this.head = mk(G.head, CAP); this.leg = mk(G.leg, CAP * 4);
      this.stats = { farms: 0, pigs: 0, drawn: 0, voices: 0, puppets: 0 };
    }
    setGeo(g) { this.body.geometry = g.body; this.head.geometry = g.head; this.leg.geometry = g.leg; }
    dispose() { for (const m of [this.body, this.head, this.leg]) this.g.root.remove(m); this.mat.dispose(); }

    state(b, role, at) {
      let st = this.st.get(b.id);
      if (!st) {
        st = { b: b, pigs: [], fod: b.fodder || 0, feedT: 0, chopT: 0, voice: false,
          pup: { id: 0, x: 0, y: 0, z: 0, rot: at.rot, owner: b.owner, mode: 'work', role: role, act: null, ap: 0, tool: null, moving: false, wp: 0, carry: null, hidden: false } };
        this.st.set(b.id, st);
      }
      return st;
    }
    newPig(n, g, x, z) {
      const t = Math.random();
      return { n: n, g: g, x: x, z: z, rot: R(0, TAU), tx: x, tz: z, act: 'idle', t: R(0.2, 2), ph: R(0, 6), nod: 0, look: 0, eat: false, wait: false,
        // roze, met wat variatie; één op de zes is een bruinere
        col: t < 0.16 ? [0.8, 0.68, 0.62] : [1, R(0.93, 1.03), R(0.92, 1.03)] };
    }
    /* varkens in beeld gelijk maken aan de simulatie: geboren, gegroeid, klaar (wacht op een drager), opgehaald */
    sync(b, st) {
      const P = st.pigs, H = b.pigs || [], first = !st.synced, wait = Math.ceil(b.output.pig || 0);
      st.synced = true;
      const by = new Map(H.map(p => [p.n, p]));
      for (const v of P) { const p = by.get(v.n); if (p && !v.wait) { v.g = p.gr; by.delete(v.n); } else { v.wait = true; v.g = 1; } }
      for (const p of by.values()) P.push(first || p.gr >= 1 ? this.newPig(p.n, p.gr, R(PEN.x0, PEN.x1), R(PEN.z0, PEN.z1)) : this.newPig(p.n, p.gr, HATCH.x, HATCH.z));
      let w = 0; for (const v of P) if (v.wait) w++;
      for (; w < wait; w++) { const v = this.newPig(-1, 1, R(PEN.x0, PEN.x1), R(PEN.z0, PEN.z1)); v.wait = true; P.push(v); }
      for (let i = 0; i < P.length && w > wait;) if (P[i].wait) { P.splice(i, 1); w--; } else i++;
    }
    /* rustig rondscharrelen: staan, een stukje lopen, wroeten, en eten bij de trog als er graan in zit */
    move(v, st, dt, fed) {
      v.t -= dt;
      const turn = TURN * dt;
      if (v.act === 'walk') {
        const dx = v.tx - v.x, dz = v.tz - v.z, d = Math.hypot(dx, dz);
        if (d < 0.03 || v.t <= 0) { v.act = v.eat ? 'eat' : Math.random() < 0.55 ? 'root' : 'idle'; v.t = v.eat ? R(4, 9) : R(2, 6); }
        else {
          const a = near0(Math.atan2(dx, dz) - v.rot);
          v.rot += VE.clamp(a, -turn, turn);
          const sp = SPEED * (1.35 - 0.35 * v.g) * Math.max(0, Math.cos(a)) * dt;      // biggen zijn wat vlugger
          v.x += Math.sin(v.rot) * sp; v.z += Math.cos(v.rot) * sp;
          v.ph += sp * 52 / (0.5 + 0.5 * v.g);
        }
      } else if (v.t <= 0) {
        v.eat = fed && Math.random() < 0.4;
        if (v.eat) { v.tx = TROUGH.x + (1 - v.g) * 0.04; v.tz = R(TROUGH.z0, TROUGH.z1); } else { v.tx = R(PEN.x0, PEN.x1); v.tz = R(PEN.z0, PEN.z1); }
        v.act = 'walk'; v.t = 12;
      } else if (v.act === 'eat') v.rot += VE.clamp(near0(Math.PI / 2 - v.rot), -turn, turn);
      // elkaar uit de weg gaan
      for (const o of st.pigs) {
        if (o === v) continue;
        const dx = v.x - o.x, dz = v.z - o.z, d = Math.hypot(dx, dz), m = GAP * (0.4 + 0.3 * (v.g + o.g));
        if (d < m && d > 1e-4) { const f = (m - d) * Math.min(1, dt * 3) / d; v.x += dx * f; v.z += dz * f; }
      }
      v.x = VE.clamp(v.x, PEN.x0, PEN.x1 + 0.04); v.z = VE.clamp(v.z, v.act === 'walk' ? HATCH.z : PEN.z0, PEN.z1);
      const low = v.act === 'root' || v.act === 'eat';
      v.nod += ((low ? 0.62 + Math.sin(v.t * 9) * 0.12 : Math.sin(v.t * 1.3 + v.ph) * 0.06) - v.nod) * Math.min(1, dt * 6);
      v.look += ((v.act === 'idle' ? Math.sin(v.t * 0.9) * 0.4 : 0) - v.look) * Math.min(1, dt * 3);
    }
    draw(b, v, i) {
      const sc = 0.46 + 0.54 * v.g, sw = v.act === 'walk' ? 0.55 : 0, bob = sw ? Math.abs(Math.sin(v.ph)) * 0.005 : 0;
      _e.set(0, v.rot, sw ? Math.sin(v.ph) * 0.035 : 0);
      _b.compose(_p.set(b.cx + v.x, b.y + FOOT + bob * sc, b.cz + v.z), _q.setFromEuler(_e), _s.set(sc, sc, sc));
      _c.setRGB(v.col[0], v.col[1], v.col[2]);
      this.body.setMatrixAt(i, _b); this.body.setColorAt(i, _c);
      const hs = 1.22 - 0.22 * v.g;                                                    // biggen: naar verhouding een grotere kop
      _e.set(v.nod, v.look, 0);
      this.head.setMatrixAt(i, _o.multiplyMatrices(_b, _l.compose(_p.fromArray(AT.head), _q.setFromEuler(_e), _s.set(hs, hs, hs)))); this.head.setColorAt(i, _c);
      for (let k = 0; k < 4; k++) {
        _q.setFromAxisAngle(_X, sw * SWING[k] * Math.sin(v.ph));
        this.leg.setMatrixAt(i * 4 + k, _o.multiplyMatrices(_b, _l.compose(_p.fromArray(AT[LEGS[k]]), _q, _one))); this.leg.setColorAt(i * 4 + k, _c);
      }
    }

    update(dt) {
      const g = this.g, cam = VE.view && VE.view.camera, A = VE.audio, w = g.world;
      if (cam) { cam.updateMatrixWorld(); _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm); }
      const cx = cam ? cam.position.x : 0, cy = cam ? cam.position.y : 0, cz = cam ? cam.position.z : 0;
      let n = 0, farms = 0, pigs = 0;
      const near = [], loud = [];
      for (const b of g.buildings) {
        const farm = b.type === 'pigfarm';
        if ((!farm && b.type !== 'butcher') || !b.alive || !b.built) continue;
        if (w.explored && w.explored[b.doorK] < 0.35) continue;                        // onder de wolken: niets te zien of te horen
        const st = this.state(b, farm ? 'swineherd' : 'butcher', farm ? HERDER : CUTTER);
        if (farm) {
          farms++; this.sync(b, st); pigs += st.pigs.length;
          const v = st.pigs.length && VE.playing && A && A.nearVol ? A.nearVol('pigfarm', b.cx - 0.25, b.cz + 0.3) : 0;
          if (v > 0) loud.push({ st: st, v: v, s: v * (st.voice ? 1.15 : 1) }); else st.voice = false;
          if ((b.fodder || 0) > st.fod + 0.2) st.feedT = 3.2;                          // er is graan in de trog gegaan
          st.fod = b.fodder || 0;
        }
        _sph.center.set(b.cx, b.y + 0.2, b.cz); _sph.radius = farm ? 1.4 : 0.8;
        if (cam && !_fr.intersectsSphere(_sph)) continue;
        const d2 = (b.cx - cx) * (b.cx - cx) + (b.y - cy) * (b.y - cy) + (b.cz - cz) * (b.cz - cz), close = d2 < ANIM_DIST * ANIM_DIST;
        if (farm) for (const v of st.pigs) { if (n >= CAP) break; if (close) this.move(v, st, dt, (b.fodder || 0) > 0); this.draw(b, v, n++); }
        const s = b.worker;
        if (close && s && s.mode === 'work' && s.wstate === 'inside') near.push({ st: st, d2: d2, farm: farm });
      }
      for (const [im, c] of [[this.body, n], [this.head, n], [this.leg, n * 4]]) { im.count = c; im.visible = c > 0; if (c) VE.upInst(im, c); }

      // varkenshoeder en slager: alleen de dichtstbijzijnde
      near.sort((a, b) => a.d2 - b.d2); if (near.length > MAX_PUPPETS) near.length = MAX_PUPPETS;
      this.puppets.length = 0;
      for (const e of near) {
        const st = e.st, b = st.b, s = b.worker, pup = st.pup, at = e.farm ? HERDER : CUTTER;
        if (pup.id !== s.id) { pup.id = s.id; pup._look = null; pup._pose = null; pup.owner = b.owner; }
        pup.x = b.cx + at.x; pup.y = b.y + 0.04; pup.z = b.cz + at.z; pup.rot = at.rot;
        if (e.farm) { st.feedT -= dt; pup.act = st.feedT > 0 ? 'sow' : null; }           // graan strooien
        else if (b.working) { st.chopT = (st.chopT + dt) % 3.4; pup.act = st.chopT < 1.8 ? 'hammer' : null; pup.tool = 'cleaver'; }   // drie slagen, even kijken
        else { pup.act = null; pup.tool = null; st.chopT = 0; }
        pup.ap = pup.act ? pup.ap + dt * (e.farm ? 1 : 0.75) : 0;
        this.puppets.push(pup);
      }
      // geluid: de hardst klinkende boerderijen met varkens (wie al klinkt, houdt een kleine voorsprong)
      loud.sort((a, b) => b.s - a.s);
      const max = A && A.NEARBY ? A.NEARBY.pigfarm.max : 0;
      for (let i = 0; i < loud.length; i++) { const st = loud[i].st; st.voice = i < max; if (st.voice) A.holdLoop('pigfarm', st.b.id, loud[i].v); }
      this.cleanT -= dt;
      if (this.cleanT <= 0) { this.cleanT = 1; for (const [id, st] of this.st) if (!st.b.alive || !st.b.built || g.bmap[id] !== st.b) this.st.delete(id); }
      const S = this.stats; S.farms = farms; S.pigs = pigs; S.drawn = n; S.voices = Math.min(max, loud.length); S.puppets = this.puppets.length;
    }
  }
  PigfarmFx.LAYOUT = { PEN, HATCH, TROUGH, HERDER, CUTTER, FOOT };
  VE.PigfarmFx = PigfarmFx;
})(window.VE);
