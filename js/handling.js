/* Village Empire — © 2026 Brakeco Games. All rights reserved.
   Oppakken en neerleggen: elk goed dat iemand draagt, wordt eerst opgetild en aan het eind neergezet.

   s.h = lopende handeling (gewone data: gaat mee in snapshots):
     k  'up' (oppakken) of 'down' (neerzetten)      r  goed      n  aantal stuks dat dit ene voorwerp voorstelt
     t  verstreken tijd, d  duur, gr  moment waarop de handen het pakken of loslaten (s, simulatietijd)
     x, z  plek van het voorwerp                    b, io, up  stapel waar het ligt of komt (null: los op de grond)
     loose  het goed ligt los op de grond en telt nergens anders mee (tot de greep)
     ok  greep of loslaten is geweest               on, then  vervolg bij de greep en na afloop (VE.K)

   Eén regel houdt de boekhouding kloppend: het goed wisselt van eigenaar op precies één moment (gr). Daarvoor ligt
   het nog in de stapel (oppakken) of is het nog van de drager (neerzetten). Breekt iets de handeling af, dan ruimt
   clearHand() op; een los voorwerp gaat dan naar een opslag.
   De plekken (handSpot) komen uit vaste tabellen, niet uit de geladen modellen: elk apparaat rekent hetzelfde. */
'use strict';
(function (VE) {
  const P = VE.Game.prototype, K = VE.K;
  /* duur per handeling (s) en het moment van de greep (deel van de duur); zwaar werk duurt langer.
     walk en go: looptempo met vracht en op weg naar het werk. Iets hoger dan vroeger (0,92 en 1), zodat het dorp
     ongeveer evenveel produceert als voordat oppakken en neerleggen tijd kostten. turn: draaisnelheid met vracht (rad/s) */
  const H = VE.HAND = { heavy: 0.6, mid: 0.5, light: 0.45, walk: 1.1, go: 1.06, turn: 11, grip: 0.45, drop: 0.6, reach: 0.2, floor: 0.045,
    inside: 0.4 };                                            // zo kort blijft een werker binnen na het afleveren (s)
  const HEAVY = new Set(['log', 'stone', 'coal', 'ironore', 'copperore', 'goldore', 'wine', 'pig', 'cannon', 'gunpowder', 'water']);
  const LIGHT = new Set(['bread', 'fish', 'grape', 'meat', 'dagger', 'bow', 'sword', 'sulfur']);
  VE.handWeight = r => HEAVY.has(r) ? 'heavy' : LIGHT.has(r) ? 'light' : 'mid';

  /* Stapelplekken voor de simulatie (gebouw-lokaal [x, z]); gelijk aan de markers in de Blender-modellen
     (tests/oppakken.spec.js controleert dat); ze staan in js/models.js (VE.PILE_SPOT, VE.IN_SPOT, VE.RACK_SPOT). */
  const SIDE = [0, -0.15, 0.15, -0.3];                        // extra soorten op de uitvoerplek (js/fx.js)
  VE.HAND_OUT = t => VE.PILE_SPOT[t] ? [VE.PILE_SPOT[t][0], VE.PILE_SPOT[t][2]] : null;
  VE.HAND_IN = t => VE.IN_SPOT[t] ? VE.IN_SPOT[t].map(p => [p[0], p[2]]) : null;
  VE.HAND_RACK = t => VE.RACK_SPOT[t] ? [VE.RACK_SPOT[t][0], VE.RACK_SPOT[t][2]] : null;

  /* ---------- vakken van een opslag ---------- */
  /* Elk goed houdt zijn vak(ken) zolang het er ligt; nieuwe vakken eerst vooraan (dicht bij de deur). b.vak hoort bij
     de simulatie: de drager loopt naar het vak waar het bovenste stuk ligt. */
  const perPile = r => VE.PILE_LAYOUT[r].length;
  const ORDER = {};
  function slotOrder(b, slots) {
    if (b.def.pile) return ORDER.yard || (ORDER.yard = slots.map((s, i) => i));        // startvoorraad: het midden eerst
    const key = b.type + slots.length;
    return ORDER[key] || (ORDER[key] = slots.map((s, i) => i).sort((p, q) => slots[q][2] - slots[p][2] || p - q));
  }
  const slotsOf = b => { const S = VE.STORE_SLOTS[b.type]; return S ? S[Math.min(b.level, S.length) - 1] : null; };
  VE.vakSlots = slotsOf;
  VE.syncVak = function (b) {
    const slots = slotsOf(b); if (!slots) return null;
    const A = b.vak || (b.vak = {}), used = new Set(), need = r => b.store[r] > 0 ? Math.ceil(b.store[r] / perPile(r)) : 0;
    for (const r in A) {
      const n = need(r), a = A[r];
      if (!n) { delete A[r]; continue; }
      if (a.length > n) a.length = n;
      for (const i of a) used.add(i);
    }
    const order = slotOrder(b, slots), free = () => { for (const i of order) if (!used.has(i)) { used.add(i); return i; } return -1; };
    for (const r of VE.RES_ORDER) if (need(r) && !A[r]) { const i = free(); if (i < 0) break; A[r] = [i]; }     // eerst elk goed één vak
    for (const r of VE.RES_ORDER) while (A[r] && A[r].length < need(r)) { const i = free(); if (i < 0) break; A[r].push(i); }
    return A;
  };
  /* vak van stuk q (0 = onderste) van goed r; q = aantal: waar het volgende stuk komt. -1: geen vak */
  VE.vakAt = function (b, r, q) {
    const A = b.vak || VE.syncVak(b), S = A && A[r], L = perPile(r);
    if (S && S.length && !(q >= L * S.length && q === (b.store[r] || 0))) return S[Math.floor(q / L) % S.length];
    const slots = slotsOf(b), used = new Set(); for (const k in A) for (const i of A[k]) used.add(i);
    for (const i of slotOrder(b, slots)) if (!used.has(i)) return i;
    return S && S.length ? S[Math.floor(q / L) % S.length] : -1;
  };
  P.syncVaks = function () { for (const b of this.buildings) if (b.alive && b.built && b.store && (b.def.depot || b.def.pile)) VE.syncVak(b); };

  /* ---------- waar ligt of komt het goed? ---------- */
  /* io: 'out' (hier wordt gehaald: opslag of uitvoer), 'in' (hier wordt gebracht), 'home' (vakman naar zijn eigen stapel).
     Geeft { x, z: het voorwerp, s: [x, z] standplaats, via: tussenpunten vanaf de deur, vis: ligt daar zichtbaar } */
  P.handSpot = function (b, io, r, up) {
    const f = b.size / 2; let p = null, aisle = null;
    const q = up ? 0.62 : 0.45;
    if (b.def.fence) return { x: b.cx + (b.dx - b.cx) * q, z: b.cz + (b.dz - b.cz) * q, s: [b.dx, b.dz], via: [], vis: true };   // hek: naast het stuk (fenceStand)
    const door = () => ({ x: b.dx, z: b.dz - 0.06 - H.reach, s: [b.dx, b.dz - 0.06], via: [], vis: false });
    const S = up || (!b.built ? b : null);
    if (S) {
      const i = Object.keys(S.cost || b.def.cost || {}).indexOf(r); if (i < 0) return door();
      p = up ? [b.size > 1 ? -0.78 + i * 0.36 : (i % 2 ? 0.34 : -0.34), f + 0.17 + (b.size > 1 ? 0 : Math.floor(i / 2) * 0.2)]
        : [(i % 2 ? 1 : -1) * (b.size > 1 ? 0.88 : 0.27), b.size > 1 ? 0.5 : 0.47];
    } else if (b.store) {
      const slots = (b.def.depot || b.def.pile) && slotsOf(b); if (!slots) return door();
      const n = b.store[r] || 0, i = VE.vakAt(b, r, io === 'out' ? Math.max(0, n - 1) : n); if (i < 0) return door();
      p = [slots[i][0], slots[i][2]];
      if (b.def.pile) aisle = [-0.42, 0, 0.43].sort((q, w) => Math.abs(q - p[0]) - Math.abs(w - p[0]))[0];   // tussen de stapels door
      else if (p[1] + H.reach < f - 0.12) aisle = p[0] > 0.05 ? 0.135 : -0.135;                                // achterste vakken: over de tussenplank
    } else if (io === 'in') {
      const R = b.def.barracks && VE.RACKS_SPOT[b.type];
      if (R && VE.RES[r].weapon === true) { const q = R[r === 'sword' || r === 'dagger' ? 0 : 1]; p = [q[0], q[2]]; }
      else {
        const L = VE.HAND_IN(b.type); if (!L || b.def.market) return door();
        const keys = VE.RES_ORDER.filter(q => (b.input[q] > 0 || q === r) && !(R && VE.RES[q].weapon === true)), i = keys.indexOf(r);
        if (i < 0 || i >= L.length) return door();
        p = L[i];
      }
    } else {
      const rack = VE.RES[r].weapon === true && VE.HAND_RACK(b.type), o = VE.HAND_OUT(b.type);
      if (rack) p = rack;
      else if (o) {
        const keys = VE.RES_ORDER.filter(q => (b.output[q] > 0 || q === r) && !(VE.HAND_RACK(b.type) && VE.RES[q].weapon === true));
        p = [o[0] + SIDE[Math.min(keys.indexOf(r), SIDE.length - 1)], o[1]];
      } else return door();
    }
    const x = b.cx + p[0], z = b.cz + p[1], via = [];
    const s = aisle === null ? [x, z + H.reach] : [b.cx + aisle, z + 0.15];
    if (b.size > 1 && s[1] < b.cz + f) via.push([b.dx, b.cz + f + 0.1]);                                       // eerst door de poort
    if (s[1] < b.cz + f - 0.1 && !(b.size > 1 && !b.def.pile)) via.push([s[0], b.cz + f + 0.08]);
    return { x: x, z: z, s: s, via: via, vis: true };
  };
  /* naar de stapel lopen (b.doorK is de tegel voor de deur; de laatste stappen gaan recht op de stapel af) */
  P.walkToHand = function (s, b, io, r, up, cb) {
    const q = this.handSpot(b, io, r, up), pts = q.via.concat([this.handStand(s, q)]);
    s.hw = 0;
    if (!this.walkTo(s, b.doorK, cb, pts[0][0], pts[0][1])) return false;
    for (let i = 1; i < pts.length; i++) s.path.push(pts[i]);
    return true;
  };
  // niet iedereen op precies dezelfde plek
  P.handStand = function (s, q) { return [q.s[0] + (s.id % 5 - 2) * 0.014, q.s[1]]; };
  /* aangekomen: klopt de plek nog? (de stapel kan intussen in een ander vak doorgaan) */
  P.atHand = function (s, q, cb) {
    const p = this.handStand(s, q);
    if (s.hw || VE.M.sq(s.x - p[0]) + VE.M.sq(s.z - p[1]) < 0.02) { s.hw = 0; return true; }
    s.hw = 1; s.path = [p]; s.pi = 0; s.cb = cb;                                                          // hooguit één keer verlopen
    return false;
  };
  /* begin van een handeling; q = handSpot (of { x, z } voor iets dat los ligt) */
  P.startHand = function (s, k, r, q, o) {
    const w = VE.handWeight(r), d = H[w];
    s.path = null; s.cb = null; s.moving = false; s.act = null; s.ap = 0;
    s.h = Object.assign({ k: k, r: r, n: 1, t: 0, d: d, gr: d * (k === 'up' ? H.grip : H.drop), x: q.x, z: q.z, b: null, io: null, up: null, loose: false, ok: false, door: q.vis === false, on: null, then: null }, o);
    if (s.h.b && q.via) {
      const b = s.h.b, W = this.world, tk = this.tileOf(s.x, s.z);
      s.out = W.bld[tk] === b.id ? q.via.slice().reverse() : null;                                        // terug langs dezelfde weg
      if (s.out) s.outK = b.doorK;
    }
  };
  /* handeling afbreken: een los voorwerp dat nog niemand vast heeft, gaat naar een opslag */
  P.clearHand = function (s) {
    const h = s.h; if (!h) return;
    s.h = null;
    if (h.loose && !h.ok) this.addGoods(h.r, h.n, s.x, s.z);
  };
  /* alles wat iemand vasthoudt of net wil pakken veilig weg (wordt soldaat, vertrekt, gaat eten ...) */
  P.emptyHands = function (s) {
    if (s.task) this.failTask(s);
    this.clearHand(s);
    if (s.carry) this.addGoods(s.carry, s.cn || 1, s.x, s.z);
    s.carry = null; s.cn = 0;
  };
  /* goed dat alleen deze bewoner heeft (in de hand, of los voor zijn voeten): [goed, aantal] of null */
  P.handGood = function (s) {
    if (s.carry) return [s.carry, s.cn || 1];
    return s.h && s.h.loose && !s.h.ok ? [s.h.r, s.h.n] : null;
  };
  P.updateHand = function (s, dt) {
    const h = s.h;
    if (h.k === 'wait') return;                                                                            // onderweg naar iets dat al los ligt
    // de stapel, bouwplaats of upgrade is weg voordat het goed van eigenaar wisselde
    if (!h.ok && h.b && (!h.b.alive || (h.up && h.b.up !== h.up))) {
      if (h.k === 'up') { if (s.task) this.failTask(s); else this.clearHand(s); return; }
      if (s.task) { this.redirect(s); return; }
    }
    h.t += dt;
    const tr = VE.M.atan2(h.x - s.x, h.z - s.z); let dr = tr - s.rot;                                      // naar het voorwerp draaien
    while (dr > Math.PI) dr -= Math.PI * 2; while (dr < -Math.PI) dr += Math.PI * 2;
    s.rot += dr * Math.min(1, dt * 12);
    if (!h.ok && h.t >= h.gr - 1e-9) {
      if (h.k === 'up') { s.carry = h.r; s.cn = h.n > 1 ? h.n : 0; }
      h.ok = true;
      if (h.on) this.runK(s, h.on);
      if (s.h !== h) return;                                                                              // vervolg brak de handeling af
    }
    if (h.t >= h.d - 1e-9) { s.h = null; if (h.then) this.runK(s, h.then); }
  };
  /* vloerhoogte: op het erf van een gebouw staat hij op de planken of het plaveisel, niet erin */
  P.handFloor = function (s) {
    const k = this.tileOf(s.x, s.z), id = this.world.bld[k]; if (!id) return 0;
    const b = this.bmap[id]; if (!b || b.def.pile) return 0;
    return H.floor * VE.clamp((b.cz + b.size / 2 - s.z) / 0.08, 0, 1);
  };

  /* ---------- dragers ---------- */
  P.pickup = function (s) {
    const t = s.task; if (!t) return;
    if (!t.src.alive || !(this.held(t.src)[t.res] > 0)) { this.failTask(s); return; }
    const q = this.handSpot(t.src, 'out', t.res);
    if (!this.atHand(s, q, K('pickup'))) return;
    this.startHand(s, 'up', t.res, q, { b: t.src, io: 'out', on: K('gripGood'), then: K('gotGood') });
  };
  P.k_gripGood = function (s) {
    const t = s.task, h = t && this.held(t.src);
    if (!t || !t.src.alive || !(h[t.res] > 0)) { s.carry = null; if (t) this.failTask(s); else this.clearHand(s); return; }
    if (t.src.outRes[t.res] > 0) t.src.outRes[t.res]--;
    h[t.res]--; this.sd = true; t.picked = true;
    if (t.src.def.pile) this.checkPiles();
  };
  P.k_gotGood = function (s) {
    const t = s.task; if (!t) { s.mode = 'idle'; return; }
    if (!t.dst.alive || !this.walkToHand(s, t.dst, this.putIo(t), t.res, t.up, K('deliver'))) this.redirect(s);
  };
  // teruggebracht goed of goed dat het recept niet meer gebruikt: op de uitvoerstapel
  P.putIo = function (t) { const d = t.dst; return !d.store && d.built && !t.up && (t.back || (d.def.recipes && !this.rcp(d).inp[t.res])) ? 'home' : 'in'; };
  P.deliver = function (s) {
    const t = s.task; if (!t) return;
    const d = t.dst;
    if (!d.alive || (t.up && d.up !== t.up)) { this.redirect(s); return; }                                  // gesloopt, of de upgrade is klaar of afgebroken
    const io = this.putIo(t), q = this.handSpot(d, io, t.res, t.up);
    if (!this.atHand(s, q, K('deliver'))) return;
    this.startHand(s, 'down', t.res, q, { b: d, io: io, up: t.up || null, on: K('putGood'), then: K('freeHands') });
  };
  P.k_putGood = function (s) {
    const t = s.task; if (!t) return;
    const d = t.dst, I = (t.up || d).incoming, add = o => { o[t.res] = (o[t.res] || 0) + 1; };
    if (I[t.res]) I[t.res]--;
    this.sd = true;
    if (t.up) add(t.up.delivered);
    else if (!d.built) add(d.delivered);
    else if (d.store) add(d.store);
    else if (this.putIo(t) === 'home') add(d.output);
    else add(d.input);
    s.carry = null; s.task = null;
  };
  P.k_freeHands = function (s) { s.mode = 'idle'; s.wt = 0.05; };

  /* ---------- vakmensen ---------- */
  /* een vers product ligt los voor zijn voeten: oppakken en naar huis brengen */
  P.grab = function (s, b, r, n, done, x, z) {
    if (!b.alive || b.worker !== s) { this.addGoods(r, n, s.x, s.z); this.freeWorker(s); return; }
    if (x === undefined) { x = s.x + VE.M.sin(s.rot) * 0.2; z = s.z + VE.M.cos(s.rot) * 0.2; }
    s.wstate = 'walk'; s.tool = null;
    this.startHand(s, 'up', r, { x: x, z: z }, { n: n, loose: true, then: K('carryHome', b, r, done || null) });
  };
  /* prooi op afstand (onder het net): er eerst heen lopen, dan oppakken */
  P.grabFar = function (s, b, r, n, done, x, z) {
    const dx = s.x - x, dz = s.z - z, d = VE.M.hypot(dx, dz) || 1;
    s.wstate = 'walk'; s.act = null; s.tool = null;
    s.h = Object.assign({ k: 'wait', r: r, n: n, t: 0, x: x, z: z, loose: true, ok: false });              // ligt al zichtbaar klaar
    s.path = d > 0.26 ? [[x + dx / d * 0.2, z + dz / d * 0.2]] : [[s.x, s.z]]; s.pi = 0; s.cb = K('atPrey', b, r, n, done, x, z);
  };
  P.k_atPrey = function (s, b, r, n, done, x, z) { s.h = null; this.grab(s, b, r, n, done, x, z); };
  P.k_carryHome = function (s, b, r, done) { this.goHome(s, b, r, done, s.cn); };
  P.goHome = function (s, b, carry, done, n) {
    s.carry = carry; s.cn = carry && n > 1 ? n : 0; s.wstate = 'walk'; s.act = null;
    const cb = K('home', b, carry, done || null);
    if (carry ? this.walkToHand(s, b, 'home', carry, null, cb) : this.walkToB(s, b, cb)) return;
    // geen route: meteen thuis (het goed telt gewoon mee)
    if (b.alive && b.worker === s) { s.carry = null; s.cn = 0; }
    this.k_home(s, b, b.alive && b.worker === s ? null : carry, done || null);
  };
  P.k_home = function (s, b, carry, done) {
    if (!b.alive || b.worker !== s) { this.freeWorker(s); return; }
    if (carry && s.carry) {
      const q = this.handSpot(b, 'home', carry);
      if (!this.atHand(s, q, K('home', b, carry, done))) return;
      this.startHand(s, 'down', carry, q, { b: b, io: 'home', n: s.cn || 1, on: K('putHome', done), then: K('goIn', b) });
      return;
    }
    s.carry = null; s.cn = 0; s.out = null; s.hidden = true; s.wstate = 'inside'; s.wt = 1.0; s.x = b.dx; s.z = b.dz;
    if (done) this.runK(s, done);
  };
  P.k_putHome = function (s, done) { s.carry = null; s.cn = 0; if (done) this.runK(s, done); };
  P.k_goIn = function (s, b) {
    if (!b.alive || b.worker !== s) { this.freeWorker(s); return; }
    s.path = (s.out || []).concat([[b.dx, b.dz - 0.06]]); s.pi = 0; s.out = null; s.cb = K('inside', b);
  };
  P.k_inside = function (s, b) { this.k_home(s, b, null, null); if (s.wstate === 'inside') s.wt = H.inside; };
})(window.VE);
