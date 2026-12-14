/* Village Empire — © 2026 Brakeco Games. All rights reserved.
   Zagerij in beeld en geluid: een zager die met een handzaag een stam op een zaagbok tot planken zaagt.

   Alleen weergave: leest de simulatie (b.working, b.wt / b.wt0, de werker) en verandert er niets aan. Geen
   sim-random, niets in de spelstatus of de snapshot (de toestand staat hier, en op de game als g._saw).

   - Zaagbok, stam en een stapeltje planken (rechtsachter op het fundament, buiten het afdak) zijn drie
     InstancedMeshes voor ALLE zagerijen: een vast, klein aantal draw calls, alleen wat in beeld is.
   - De zager is een 'pop' (los object met de look van de echte werker) die de bewoners-renderer meetekent
     (clip 'saw', js/settler-glb.js). Alleen bij zagerijen in beeld en dichtbij (hooguit MAX_PUPPETS).
   - Ritme: de voortgang van de partij (1 stam → 2 planken) bepaalt de slagfase. Per plank STROKES slagen;
     na elke plank wordt de stam korter en groeit het stapeltje. Hogere spelsnelheid = sneller zagen.
   - Geluid: de opname sawmill_saw (lus, VE.audio.holdLoop) in het tempo van de slagen, alleen zolang er gezaagd
     wordt. Is die opname er niet, dan per halve slag (duw/trek) één zaagslag (VE.audio.sawStroke), op het moment dat
     de arm die kant op begint te bewegen. Afstanden: NEARBY in js/audio.js. Hooguit MAX_VOICES zagerijen tegelijk hoorbaar (de dichtstbijzijnde). */
'use strict';
(function (VE) {
  // plek op het fundament, t.o.v. het midden van het gebouw (y t.o.v. b.y)
  const FOOT = 0.04;                                  // bovenkant van het fundament
  /* rechtsachter op het fundament (naast het woonhuis, achter het afdak): de stam ligt langs z op twee zaagbokken,
     het achterste uiteinde (-z) ligt vast en steekt uit; daar wordt een plank afgezaagd. Na elke plank schuift de
     stam op (korter aan de voorkant). De zager staat links van de stam en kijkt naar +x: de zaag gaat heen en weer
     langs x, dwars op de stam, goed te zien vanuit de standaardcamera. */
  const LOG_R = 0.032, LOG_X = 0.33, LOG_END = -0.37; // stam langs z, achterste uiteinde vast
  const LOG_LEN = 0.25, PIECE = 0.06;                 // volle stam; per plank gaat er zoveel af
  const LOG_Y = FOOT + 0.125;                         // hart van de stam (ligt in de V van de zaagbokken)
  const CUT_Z = LOG_END + PIECE;                      // waar gezaagd wordt (net achter de achterste bok)
  const HORSE_Z = [-0.285, -0.2];
  const WORKER = { x: LOG_X - 0.15, z: CUT_Z + 0.085, rot: Math.PI / 2 };   // kijkt naar +x; rechterhand (-z) bij de snede
  const STACK = { x: 0.27, z: -0.03 };                // stapeltje planken (langs x) voor de zaagbok
  const STROKES = 5;                                  // zaagslagen (heen en weer) per plank
  const ANIM_DIST = 46, MAX_PUPPETS = 16, MAX_VOICES = VE.audio ? VE.audio.NEARBY.sawmill.max : 3, DUST_DIST = 24, CAP = 160;

  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();
  const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sph = new THREE.Sphere(new THREE.Vector3(), 0.9);

  function horseGeo() {
    const m = new VE.Model(41);
    for (const z of HORSE_Z) {
      for (const sg of [1, -1]) m.box(0.018, 0.15, 0.018, 0x9a6438, { x: LOG_X + sg * 0.004, y: FOOT - 0.002, z: z, rz: sg * 0.48, j: 0.06 });   // X-poten
      m.box(0.1, 0.012, 0.014, 0x8a5a30, { x: LOG_X, y: FOOT + 0.035, z: z, j: 0.05 });           // dwarslat onderaan
    }
    m.box(0.014, 0.012, HORSE_Z[1] - HORSE_Z[0] + 0.02, 0x8a5a30, { x: LOG_X, y: FOOT + 0.05, z: (HORSE_Z[0] + HORSE_Z[1]) / 2, j: 0.05 });
    // wat zaagsel onder de snede
    m.box(0.06, 0.004, 0.07, 0xe9c48a, { x: LOG_X - 0.005, y: FOOT, z: CUT_Z - 0.01, ry: 0.3, j: 0.08 });
    return m.build();
  }
  // stam van lengte 1 langs z, van z = 0 tot 1 (vaste uiteinde in de oorsprong): schalen in z = korter
  function logGeo() {
    const m = new VE.Model(42);
    m.add(new THREE.CylinderGeometry(LOG_R, LOG_R, 1, 8), 0x8a5a2b, { z: 0.5, rx: Math.PI / 2, j: 0.05 });
    m.add(new THREE.CylinderGeometry(LOG_R * 0.9, LOG_R * 0.9, 0.004, 8), 0xe2b77c, { z: -0.0005, rx: Math.PI / 2, j: 0.02 });
    m.add(new THREE.CylinderGeometry(LOG_R * 0.9, LOG_R * 0.9, 0.004, 8), 0xd9a96a, { z: 1.0005, rx: Math.PI / 2, j: 0.02 });
    return m.build();
  }
  function plankGeo() {   // één plank langs x
    const m = new VE.Model(43);
    m.box(0.2, 0.016, 0.05, 0xe0aa66, { j: 0.05 });
    return m.build();
  }

  class SawmillFx {
    constructor(g) {
      this.g = g; this.st = new Map(); this.puppets = []; this.cleanT = 0;
      this.mat = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 6, specular: 0x161616 });
      const mk = (geo, n) => {
        const im = new THREE.InstancedMesh(geo, this.mat, n);
        im.count = 0; im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; im.visible = false;
        g.root.add(im); return im;
      };
      this.horse = mk(horseGeo(), CAP); this.log = mk(logGeo(), CAP); this.plank = mk(plankGeo(), CAP * 3);
      this.stats = { sawmills: 0, drawn: 0, puppets: 0, sawing: 0, voices: 0, strokes: 0, cuts: 0 };
    }
    dispose() { for (const m of [this.horse, this.log, this.plank]) { this.g.root.remove(m); m.geometry.dispose(); } this.mat.dispose(); }

    state(b) {
      let st = this.st.get(b.id);
      if (!st) {
        st = { b: b, prev: 0, cur: -1, u: 0, half: -1, rate: 0, cuts: 0, stack: 0, p: 0, voice: false, sawing: false,
          pup: { id: 0, x: 0, y: 0, z: 0, rot: WORKER.rot, owner: b.owner, mode: 'work', role: 'sawyer', act: null, ap: 0, tool: null, moving: false, wp: 0, carry: null, hidden: false } };
        this.st.set(b.id, st);
      }
      return st;
    }

    /* voortgang van de lopende partij (0..1), vloeiend tussen twee simulatieticks (zoals VE.ipos) */
    progress(b, st) {
      if (b.wt !== st.cur) {
        st.prev = st.cur < 0 || b.wt > st.cur ? b.wt0 : st.cur;     // nieuwe partij: vanaf het begin
        st.cur = b.wt;
      }
      const w = st.prev + (st.cur - st.prev) * VE.alpha;
      return VE.clamp(1 - w / (b.wt0 || 1), 0, 1);
    }

    /* afspeelsnelheid waarmee de opname in het ritme van de arm zaagt; een opname kan per slag of per heen-en-weer
       pulseren, dus ook het dubbele of halve tempo is goed. Niet verder dan 0,8..1,3: anders klinkt het onecht. */
    pace(rate, period) {
      if (!rate || !period) return 1;
      let r = rate * period; while (r < 0.72) r *= 2; while (r > 1.44) r /= 2;
      return VE.clamp(r, 0.8, 1.3);
    }
    update(dt) {
      const g = this.g, cam = VE.view && VE.view.camera, A = VE.audio;
      // echte tijd sinds de vorige frame (dt is afgekapt op 0,05 s): voor het slagtempo en de duur van het geluid
      const now = performance.now(), rdt = this.lastNow ? Math.min(0.5, Math.max(0.001, (now - this.lastNow) / 1000)) : dt;
      this.lastNow = now;
      if (cam) { cam.updateMatrixWorld(); _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm); }
      const cx = cam ? cam.position.x : 0, cy = cam ? cam.position.y : 0, cz = cam ? cam.position.z : 0;
      let nh = 0, nl = 0, np = 0, mills = 0;
      const near = [];
      for (const b of g.buildings) {
        if (b.type !== 'sawmill' || !b.alive || !b.built) continue;
        mills++;
        const st = this.state(b);
        st.seen = true;
        const s = b.worker, present = !!(s && s.mode === 'work' && s.wstate === 'inside');
        const outs = (b.def.out && b.def.out.plank) || 2;
        // partij: voortgang, slagfase, hoeveel planken er al af zijn
        let p = 0, cuts = 0;
        if (b.working) {
          p = this.progress(b, st);
          cuts = Math.min(outs, Math.floor(p * outs + 1e-6));
          if (!st.inBatch || p < st.p - 0.2) { st.inBatch = true; st.stack = 0; st.cuts = 0; }   // nieuwe partij: stapeltje is weggebracht
          if (cuts > st.cuts) { st.stack = Math.min(4, cuts); this.stats.cuts++; st.justCut = true; }
          st.cuts = cuts;
        } else { st.cur = -1; st.cuts = 0; st.inBatch = false; }                  // stapeltje blijft liggen tot de volgende partij
        st.p = p;
        st.sawing = !!(b.working && present);
        // in beeld?
        _sph.center.set(b.cx + 0.25, b.y + 0.15, b.cz - 0.2);
        const vis = !cam || _fr.intersectsSphere(_sph);
        st.vis = vis;
        if (!vis) { st.voice = false; continue; }
        // zaagbok, stam, planken
        _q.identity(); _s.set(1, 1, 1);
        if (nh < CAP) { _m.compose(_p.set(b.cx, b.y, b.cz), _q, _s); this.horse.setMatrixAt(nh++, _m); }
        const logLen = b.working ? LOG_LEN - PIECE * cuts : (b.input.log > 0 ? LOG_LEN : 0);   // geen stammen: lege zaagbok
        st.logLen = logLen;
        if (logLen > 0 && nl < CAP) { _m.compose(_p.set(b.cx + LOG_X, b.y + LOG_Y, b.cz + LOG_END), _q, _s.set(1, 1, logLen)); this.log.setMatrixAt(nl++, _m); }
        for (let i = 0; i < st.stack && np < CAP * 3; i++) {
          _e.set(0, (i % 2 ? 0.07 : -0.04), 0); _q.setFromEuler(_e);
          _m.compose(_p.set(b.cx + STACK.x, b.y + FOOT + 0.008 + i * 0.017, b.cz + STACK.z + (i % 2) * 0.004), _q, _s.set(1, 1, 1));
          this.plank.setMatrixAt(np++, _m);
        }
        // zager: alleen dichtbij
        const d2 = (b.cx - cx) * (b.cx - cx) + (b.y - cy) * (b.y - cy) + (b.cz - cz) * (b.cz - cz);
        if (present && d2 < ANIM_DIST * ANIM_DIST) near.push({ st: st, d2: d2 });
        else st.voice = false;
      }
      const fin = (im, n) => { im.count = n; im.visible = n > 0; im.instanceMatrix.needsUpdate = true; };
      fin(this.horse, nh); fin(this.log, nl); fin(this.plank, np);

      // poppen voor de dichtstbijzijnde zagerijen; geluid voor de hardst klinkende (hooguit MAX_VOICES)
      near.sort((a, b) => a.d2 - b.d2);
      if (near.length > MAX_PUPPETS) { for (let i = MAX_PUPPETS; i < near.length; i++) near[i].st.voice = false; near.length = MAX_PUPPETS; }
      const loud = [];
      for (const n of near) {
        const st = n.st;
        st.vol = st.sawing && A && A.nearVol ? A.nearVol('sawmill', st.b.cx + LOG_X, st.b.cz + CUT_Z) : 0;
        if (st.vol >= 0.02) loud.push(st);
      }
      loud.sort((a, b) => b.vol - a.vol);
      const voices = new Set(loud.slice(0, MAX_VOICES));
      this.puppets.length = 0;
      let sawing = 0;
      for (const n of near) {
        const st = n.st, b = st.b, s = b.worker, pup = st.pup;
        st.voice = voices.has(st);
        if (pup.id !== s.id) { pup.id = s.id; pup._look = null; pup._pose = null; pup.owner = b.owner; }
        pup.x = b.cx + WORKER.x; pup.y = b.y + FOOT; pup.z = b.cz + WORKER.z; pup.rot = WORKER.rot;
        if (st.sawing) {
          sawing++;
          const outs = (b.def.out && b.def.out.plank) || 2, u = st.p * STROKES * outs;
          const du = u - st.u;
          if (du > 0 && du < 2) st.rate = st.rate ? st.rate + (du / rdt - st.rate) * Math.min(1, rdt * 6) : du / rdt;   // slagen per seconde (echte tijd)
          st.u = u;
          // opname van het zagen: loopt door zolang er gezaagd wordt, even snel als de slagen in beeld
          if (st.voice && VE.playing && A.hasLoop('sawmill')) A.holdLoop('sawmill', b.id, st.vol, this.pace(st.rate, A.sawPeriod));
          pup.act = 'saw'; pup.tool = 'saw'; pup.ap = u;
          const half = Math.floor(u * 2);
          if (half !== st.half) {
            if (half > st.half && st.half >= 0) this.stroke(st, half % 2 === 0, d2ToCam(b, cx, cy, cz));
            st.half = half;
          }
          if (st.justCut) { st.justCut = false; if (d2ToCam(b, cx, cy, cz) < DUST_DIST * DUST_DIST) VE.bus.emit('dust', { x: b.cx + LOG_X, y: b.y + FOOT, z: b.cz + LOG_END + 0.02, n: 3, small: true }); }
        } else {
          // wachten op stammen (of de partij staat even stil): rustig bij de zaagbok staan, zaag weggelegd
          pup.act = null; pup.tool = null; st.half = -1; st.rate = 0; st.u = 0;
        }
        this.puppets.push(pup);
      }
      // weggevallen zagerijen opruimen
      this.cleanT -= dt;
      if (this.cleanT <= 0) { this.cleanT = 1; for (const [id, st] of this.st) { if (!st.b.alive || !st.b.built || st.b.type !== 'sawmill') this.st.delete(id); } }
      this.stats.sawmills = mills; this.stats.drawn = nh; this.stats.puppets = this.puppets.length; this.stats.sawing = sawing; this.stats.voices = voices.size;
    }

    /* één halve slag: geluid (alleen de hoorbare zagerijen) en wat zaagsel bij de duw (alleen dichtbij) */
    stroke(st, push, camD2) {
      const b = st.b, A = VE.audio;
      this.stats.strokes++;
      st.lastStroke = { push: push, t: VE.uTime.value };
      const dur = VE.clamp(0.5 / Math.max(0.5, st.rate || 1.4), 0.07, 0.6);
      if (st.voice && A && A.sawStroke && !A.hasLoop('sawmill')) A.sawStroke(b.cx + LOG_X, b.cz + CUT_Z, dur * 0.92, push);
      if (push && camD2 < DUST_DIST * DUST_DIST && Math.random() < 0.6)
        VE.bus.emit('dust', { x: b.cx + LOG_X + 0.02, y: b.y + FOOT + 0.02, z: b.cz + CUT_Z, n: 1, small: true });
    }
  }
  function d2ToCam(b, cx, cy, cz) { return (b.cx - cx) * (b.cx - cx) + (b.y - cy) * (b.y - cy) + (b.cz - cz) * (b.cz - cz); }
  SawmillFx.LAYOUT = { FOOT, LOG_R, LOG_X, LOG_END, LOG_LEN, PIECE, LOG_Y, CUT_Z, WORKER, STACK, STROKES, ANIM_DIST, MAX_PUPPETS, MAX_VOICES };
  VE.SawmillFx = SawmillFx;
})(window.VE);
