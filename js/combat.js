/* Village Empire — © 2026 Brakeco Games. All rights reserved.
   Gevechten (single player tegen AI; straks ook online).

   - Soldaten van verschillende teams vallen elkaar automatisch aan binnen hun waakafstand (AGGRO tegels, voor
     boogschutters hun bereik + 2). Schade: VE.soldierDamage (aanval, verdediging, steen-papier-schaar via `strong`).
   - Bevel 'attack' (commando, js/commands.js): naar een vijandelijk gebouw of een vijandelijke soldaat lopen en die
     aanvallen; onderweg vechten ze met vijanden die ze tegenkomen. Daarna blijven ze staan waar ze zijn.
   - Na een gevecht lopen soldaten die 'hold' hadden terug naar hun wachtplek.
   - Gebouwen hebben levenspunten (VE.buildingHP). Op 0: het gebouw stort in (geen materialen terug).
   - Wachttorens schieten op vijandelijke soldaten binnen TOWER_R tegels.
   - Dorpshuis verwoest = die speler is verslagen. Zijn overige gebouwen vervallen daarna langzaam, zijn dorpelingen
     vertrekken. Zijn alle tegenstanders verslagen, dan heeft de laatste speler (of het laatste team) gewonnen.
   Alles is deterministisch (vaste ticks, geen Math.random) en zit in de snapshot. */
'use strict';
(function (VE) {
  const P = VE.Game.prototype, SOL = VE.SOLDIERS;
  const emit = (e, a) => VE.bus.emit(e, a);
  const sfx = (n, x, z) => emit('sfx', { n: n, x: x, z: z });
  const AGGRO = 6, LEASH = 11, TOWER_R = 6.5, TOWER_DMG = 9, TOWER_RATE = 1.6;

  /* vaandel in de spelerskleur (tegen de AI: wie is de eigenaar van dit gebouw?) */
  const BANNER = {};
  VE.ownerBanner = function (color, size) {
    if (!BANNER.pole) {
      BANNER.pole = new THREE.CylinderGeometry(0.012, 0.014, 0.62, 5); BANNER.pole.translate(0, 0.31, 0);
      const f = new THREE.BufferGeometry();
      f.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.6, 0, 0.2, 0.53, 0, 0, 0.46, 0], 3)); f.computeVertexNormals();
      BANNER.flag = f; BANNER.poleMat = new THREE.MeshLambertMaterial({ color: 0x5a3a22 });
    }
    const key = 'm' + color;
    BANNER[key] = BANNER[key] || new THREE.MeshLambertMaterial({ color: color, side: THREE.DoubleSide });
    const g = new THREE.Group(), s = (size || 1) / 2;
    g.add(new THREE.Mesh(BANNER.pole, BANNER.poleMat)); const fl = new THREE.Mesh(BANNER.flag, BANNER[key]); g.add(fl);
    g.position.set(-s + 0.08, 0, -s + 0.08); g.name = 'ownerBanner';
    return g;
  };
  /* levenspunten van een gebouw */
  VE.buildingHP = function (b) {
    const t = b.type, L = b.level || 1;
    if (t === 'hq') return 1200;
    if (t === 'tower') return 380 + 120 * (L - 1);
    if (t === 'barracks') return 520;
    if (t === 'yard') return 60;
    if (b.def.fence) return L > 1 ? b.def.stone.hp : b.def.hp;
    return (b.def.size > 1 ? 300 : 200) + 60 * (L - 1);
  };
  P.hpOf = function (b) { if (b.hp === undefined) b.hp = VE.buildingHP(b); return b.hp; };
  P.enemies = function (a, b) {
    if (a === b) return false;
    const pa = this.players[a], pb = this.players[b];
    return !!(pa && pb && pa.team !== pb.team);
  };

  /* ---------- bevel: aanvallen (vanuit het commando) ---------- */
  P.orderAttack = function (list, targetId) {
    const b = this.bmap[targetId];
    let tu = null;
    if (!b) tu = this.settlers.find(s => s.id === targetId && s.mode === 'soldier') || null;
    const owner = list.length ? list[0].owner : -1;
    if (b && (!b.alive || !this.enemies(owner, b.owner))) return { ok: false, why: 'Choose an enemy building or soldier' };
    if (!b && (!tu || !this.enemies(owner, tu.owner))) return { ok: false, why: 'Choose an enemy building or soldier' };
    let n = 0;
    for (const s of list) {
      const o = s.sol; if (!o) continue;
      o.ord = 'attack'; o.pts = null; o.tb = b ? b.id : 0; o.tu = tu ? tu.id : 0; o.eng = 0; o.chase = 0;
      s.path = null; s.cb = null;
      n++;
    }
    if (n) sfx('march', b ? b.cx : tu.x, b ? b.cz : tu.z);
    return { ok: n > 0, attacking: n };
  };

  /* ---------- elke tick ---------- */
  P.combatTick = function (dt) {
    const sol = [];
    for (const s of this.settlers) if (s.mode === 'soldier' && s.sol && s.sol.hp > 0) sol.push(s);
    const byId = new Map(); for (const s of sol) byId.set(s.id, s);
    const dead = [];
    for (const s of sol) {
      if (s.sol.hp <= 0) continue;
      this.cur = s.owner;
      this.soldierFight(s, sol, byId, dt, dead);
    }
    for (const s of sol) if (s.sol.inc && s.sol.hp > 0) { this.cur = s.owner; this.arrowsIn(s, dt, byId, dead); }
    this.separate(sol);
    // wachttorens
    for (const b of this.buildings) {
      if (!b.alive || !b.built || b.type !== 'tower') continue;
      b.shotT = (b.shotT || 0) - dt;
      if (b.shotT > 0) continue;
      let best = null, bd = TOWER_R * TOWER_R;
      for (const s of sol) { if (s.sol.hp <= 0 || !this.enemies(b.owner, s.owner)) continue; const d = VE.M.sq(s.x - b.cx) + VE.M.sq(s.z - b.cz); if (d < bd) { bd = d; best = s; } }
      if (!best) { b.shotT = 0.5; continue; }
      b.shotT = TOWER_RATE;
      emit('arrow', { x: b.cx, y: b.y + 1.4, z: b.cz, tx: best.x, ty: (best.y || 0) + 0.25, tz: best.z });
      this.hurtSoldier(best, TOWER_DMG, dead);
    }
    for (const s of dead) this.killSoldier(s);
    // vijandelijke soldaten bij mijn dorpshuis: waarschuwen (eens per 30 s)
    const hq = this.hqOf(this.me);
    if (hq && this.time - (this.alarmT || -99) > 30 && sol.some(s => this.enemies(this.me, s.owner) && VE.M.sq(s.x - hq.cx) + VE.M.sq(s.z - hq.cz) < 220)) {
      this.alarmT = this.time; emit('toast', { text: '⚠️ Enemy soldiers near your Village Hall!', all: true }); sfx('fanfare', hq.cx, hq.cz);
    }
    this.cur = this.me;
    this.checkDefeat(dt);
  };

  /* ---------- gevechtsanimaties (public/models/combat.glb, gemaakt in tools/blender/models/combat.py) ----------
     Een aanval duurt zo lang als de clip (binnen 60–100% van de tijd tussen twee slagen); de schade valt op het
     klapmoment 'hit' (deel van de clip, gelijk aan combat.py). Boog en kruisboog laten op dat moment de pijl los;
     de schade valt pas als de pijl aankomt. Alles in de simulatie (vaste ticks, this.rand), dus deterministisch. */
  const CLIPS = VE.COMBAT_CLIPS = {
    c_sw_h: { f: 18, hit: [0.55] }, c_sw_v: { f: 20, hit: [0.55] }, c_sw_stab: { f: 14, hit: [0.55] },
    c_sp_thrust: { f: 20, hit: [0.55] }, c_sp_high: { f: 22, hit: [0.55] },
    c_ax_v: { f: 26, hit: [0.6] }, c_ax_h: { f: 26, hit: [0.6] },
    c_dg_combo: { f: 16, hit: [0.3, 0.7] }, c_dg_slash: { f: 14, hit: [0.55] },
    c_bow: { f: 40, hit: [0.62] }, c_xb: { f: 48, hit: [0.08] },
    c_fire: { f: 36, hit: [0.12] },                                     // kanon: geen clip in combat.glb (kanonnier blijft in de houding staan)
    c_hit: { f: 12 }, c_stagger: { f: 22 }, c_block: { f: 14 }, c_sw_parry: { f: 12 }, c_death: { f: 36 }, c_victory: { f: 30 }, c_ready: { f: 12 }
  };
  const STYLE = VE.COMBAT_STYLE = {
    swordsman: { atk: ['c_sw_h', 'c_sw_v', 'c_sw_stab'], stance: 'c_stance', shield: true, metal: true },
    spearman: { atk: ['c_sp_thrust', 'c_sp_thrust', 'c_sp_high'], stance: 'c_sp_stance', shield: true, metal: true },
    axeman: { atk: ['c_ax_v', 'c_ax_h'], stance: 'c_stance', heavy: true, metal: true },
    dagger: { atk: ['c_dg_combo', 'c_dg_combo', 'c_dg_slash'], stance: 'c_stance', metal: true },
    archer: { atk: ['c_bow'], stance: 'c_stance', ranged: true },
    crossbowman: { atk: ['c_xb'], stance: 'c_stance', ranged: true, heavy: true, bolt: true },
    // buskruit: schieten en herladen zoals de kruisboog; het kanon vuurt (c_fire) met de loop die terugslaat (js/cannon.js)
    arquebusier: { atk: ['c_xb'], stance: 'c_stance', ranged: true, heavy: true, gun: true },
    cannon: { atk: ['c_fire'], stance: 'c_stance', ranged: true, heavy: true, gun: true, ball: true }
  };
  const VICTORY = 1.25, SPACE = 0.34, ASSIST = 4;
  VE.arrowTime = (d, bolt) => Math.max(0.12, d / (bolt ? 9 : 6.5));      // zelfde als de vliegende pijl in js/fx.js
  VE.shotTime = (d, ball) => ball ? Math.max(0.2, d / 11) : Math.max(0.05, d / 40);   // kogel van de haakbus / kanonskogel (js/fx.js)
  /* mondingsvuur: waar de loop eindigt (haakbus in de handen; kanon voor de kanonnier, zie js/cannon.js) */
  const muzzle = (s, st) => {
    const C = st.ball && VE.CANNON_AT, f = C ? C.muzzle : 0.36, sd = C ? C.side : 0, y = (s.y || 0) + (C ? C.y : st.ball ? 0.19 : 0.33);
    return { x: s.x + VE.M.sin(s.rot) * f + VE.M.cos(s.rot) * sd, y: y, z: s.z + VE.M.cos(s.rot) * f - VE.M.sin(s.rot) * sd };
  };
  const fire = (s, st) => { const m = muzzle(s, st); emit('muzzle', { x: m.x, y: m.y, z: m.z, rot: s.rot, big: !!st.ball, id: s.id }); sfx(st.ball ? 'cannon' : 'gun', s.x, s.z); return m; };

  P.soldierFight = function (s, sol, byId, dt, dead) {
    const o = s.sol, S = SOL[o.t];
    o.cd = (o.cd || 0) - dt; o.chase = (o.chase || 0) - dt;
    if (o.rxc) { o.rxt += dt; if (o.rxt >= CLIPS[o.rxc].f / 24) o.rxc = null; }
    if (o.vic > 0) o.vic = Math.max(0, o.vic - dt);
    // een begonnen aanval wordt afgemaakt (niet weglopen of van doel wisselen midden in een slag)
    if (o.swc) { this.swing(s, dt, byId, dead); if (o.swc) return; }
    const reach = S.range + 0.25, aggro = Math.max(AGGRO, S.range + 2);
    // doel kiezen: huidige vijand (als hij nog leeft en niet te ver is), anders de dichtstbijzijnde vijand
    let t = o.eng ? byId.get(o.eng) : null;
    if (t && (t.sol.hp <= 0 || VE.M.sq(t.x - s.x) + VE.M.sq(t.z - s.z) > LEASH * LEASH)) t = null;
    if (!t && o.tu) { t = byId.get(o.tu) || null; if (!t) o.tu = 0; }
    if (!t) {
      let bd = aggro * aggro;
      for (const e of sol) { if (e.sol.hp <= 0 || !this.enemies(s.owner, e.owner)) continue; const d = VE.M.sq(e.x - s.x) + VE.M.sq(e.z - s.z); if (d < bd) { bd = d; t = e; } }
      // geen vijand in zicht, wel een vechtende kameraad vlakbij: te hulp schieten (zo doet de hele groep mee)
      if (!t) {
        let ad = ASSIST * ASSIST;
        for (const e of sol) {
          if (e === s || !e.sol.eng || e.owner !== s.owner) continue;
          const d = VE.M.sq(e.x - s.x) + VE.M.sq(e.z - s.z); if (d >= ad) continue;
          const v = byId.get(e.sol.eng); if (v && v.sol.hp > 0) { ad = d; t = v; }
        }
      }
    }
    if (t) {
      if (!o.eng) {                                                     // net in gevecht: strijdkreet, niet iedereen tegelijk
        o.cd = Math.max(o.cd, 0.2 + this.rand() * 0.5);
        if (this.rand() < 0.5) sfx('cry', s.x, s.z);
      }
      o.eng = t.id; o.vic = 0;
      const d = VE.M.hypot(t.x - s.x, t.z - s.z);
      if (d <= reach) {
        if (s.path) { s.path = null; s.cb = null; s.moving = false; }
        s.rot = VE.M.atan2(t.x - s.x, t.z - s.z); s.act = VE.DRILL_ACT ? VE.DRILL_ACT[o.t] : null;
        if (o.cd <= 0 && o.rxc !== 'c_stagger') this.startSwing(s, t, null);
      } else if (o.br && this.breach(s, reach)) { /* eerst het hek ertussen kapot */
      } else if (o.chase <= 0 || !s.path) {
        o.chase = 0.8; s.act = null;
        // naar een eigen plek rond de vijand (aan de kant waar ik vandaan kom; niet allemaal op hetzelfde punt)
        const r = Math.min(reach * 0.8, S.range > 2 ? reach * 0.8 : Math.max(0.42, reach * 0.8));
        let ang = VE.M.atan2(s.x - t.x, s.z - t.z);
        if (S.range <= 2) ang += ((s.id % 5) - 2) * 0.28;
        const x = t.x + VE.M.sin(ang) * r, z = t.z + VE.M.cos(ang) * r;
        if (!this.walkNear(s, x, z)) {
          const q = Math.max(0, d - reach * 0.8) / (d || 1), x2 = s.x + (t.x - s.x) * q, z2 = s.z + (t.z - s.z) * q;
          this.walkNear(s, x2, z2);
        }
      }
      return;
    }
    if (o.eng && o.kill) o.vic = VICTORY;                                // laatste vijand verslagen: juichen
    o.eng = 0; o.kill = 0;
    if (o.br && this.breach(s, reach)) return;                          // een vijandelijk hek op de route
    // geen vijand in de buurt: aanvalsbevel op een gebouw uitvoeren
    if (o.ord === 'attack' && o.tb) {
      const b = this.bmap[o.tb];
      if (!b || !b.alive) { o.ord = 'hold'; o.tb = 0; o.h = [s.x, s.z]; s.act = null; return; }
      const half = (b.size || 1) / 2 + 0.25, dx = Math.max(Math.abs(s.x - b.cx) - half, 0), dz = Math.max(Math.abs(s.z - b.cz) - half, 0);
      const d = VE.M.hypot(dx, dz);
      if (d <= reach) {
        if (s.path) { s.path = null; s.cb = null; s.moving = false; }
        s.rot = VE.M.atan2(b.cx - s.x, b.cz - s.z); s.act = VE.DRILL_ACT ? VE.DRILL_ACT[o.t] : null;
        if (o.cd <= 0) this.startSwing(s, null, b);
      } else if (o.chase <= 0 || !s.path) {
        o.chase = 1.5; s.act = null;
        // naar de dichtstbijzijnde vrije plek naast het gebouw
        const p = this.freeSpotNear(b.cx + Math.sign(s.x - b.cx) * half, b.cz + Math.sign(s.z - b.cz) * half, []);
        if (!this.walkTo(s, this.tileOf(p[0], p[1]), null, p[0], p[1])) { o.ord = 'hold'; o.tb = 0; o.h = [s.x, s.z]; }
      }
      return;
    }
    // na een gevecht terug naar de wachtplek
    if (s.act && !s.path) s.act = null;
    if (o.ord === 'hold' && o.h && !s.path && !(o.vic > 0) && VE.M.sq(o.h[0] - s.x) + VE.M.sq(o.h[1] - s.z) > 0.5) {
      if (!this.walkTo(s, this.tileOf(o.h[0], o.h[1]), VE.K('soldierArrived'), o.h[0], o.h[1])) o.h = [s.x, s.z];
    }
  };

  /* hek of poort van de vijand op de route (o.br, gezet door walkTo): binnen bereik inhakken tot het stuk is.
     false: nog niet dichtbij (gewoon doorlopen) of niet meer nodig */
  P.breach = function (s, reach) {
    const o = s.sol, b = this.bmap[o.br];
    if (!b || !b.alive || !b.built || !this.enemies(s.owner, b.owner)) { o.br = 0; o.chase = 0; return false; }
    const dx = Math.max(Math.abs(s.x - b.cx) - 0.75, 0), dz = Math.max(Math.abs(s.z - b.cz) - 0.75, 0);
    if (VE.M.hypot(dx, dz) > reach) return false;
    if (s.path) { s.path = null; s.cb = null; s.moving = false; }
    s.rot = VE.M.atan2(b.cx - s.x, b.cz - s.z); s.act = VE.DRILL_ACT ? VE.DRILL_ACT[o.t] : null;
    if (o.cd <= 0) this.startSwing(s, null, b);
    return true;
  };
  /* begaanbaar voor speler who: een poort van de vijand is dicht */
  P.passable = function (k, who) { const w = this.world, f = w.fmap[k]; return w.walkable(k) && !(f >= 32 && this.enemies(who, (f & 15) - 1)); };

  /* korte afstand in een vrije rechte lijn: direct erheen (geen padzoeker; scheelt veel bij grote gevechten) */
  P.walkNear = function (s, x, z) {
    const w = this.world, N = VE.N, dx = x - s.x, dz = z - s.z, d = VE.M.hypot(dx, dz);
    const ti = Math.floor(x), tj = Math.floor(z);
    if (ti < 0 || tj < 0 || ti >= N || tj >= N || !this.passable(tj * N + ti, s.owner)) return false;
    if (d < 5) {
      let ok = true;
      for (let n = 1, m = Math.ceil(d / 0.3); n < m && ok; n++) { const i = Math.floor(s.x + dx * n / m), j = Math.floor(s.z + dz * n / m); ok = this.passable(j * N + i, s.owner) && w.fmap[j * N + i] < 32; }
      if (ok) { s.path = [[x, z]]; s.pi = 0; s.cb = null; return true; }
    }
    return this.walkTo(s, tj * N + ti, null, x, z);
  };

  /* aanval beginnen: clip kiezen (afwisselend), duur bepalen; het volgende moment om aan te vallen ligt vast */
  P.startSwing = function (s, t, b) {
    const o = s.sol, S = SOL[o.t], st = STYLE[o.t];
    const c = st.atk[Math.floor(this.rand() * st.atk.length)], C = CLIPS[c];
    const per = C.hit.length / S.rate;
    o.swc = c; o.sw = 0; o.swd = Math.min(per, Math.max(C.f / 24, per * 0.6)); o.swh = 0;
    o.swt = t ? t.id : 0; o.swb = b ? b.id : 0;
    o.cd = per * (0.94 + this.rand() * 0.12);                          // net niet allemaal in de maat
  };
  P.swing = function (s, dt, byId, dead) {
    const o = s.sol, C = CLIPS[o.swc];
    const t = o.swt ? byId.get(o.swt) : null;
    if (t && t.sol.hp > 0) s.rot = VE.M.atan2(t.x - s.x, t.z - s.z);   // blijft naar het doel kijken
    o.sw += dt;
    while (o.swh < C.hit.length && o.sw >= C.hit[o.swh] * o.swd) { o.swh++; this.impact(s, byId, dead); }
    if (o.sw >= o.swd) { o.swc = null; o.sw = 0; }
  };
  /* het klapmoment */
  P.impact = function (s, byId, dead) {
    const o = s.sol, S = SOL[o.t], st = STYLE[o.t], y0 = s.y || 0;
    const hx = s.x + VE.M.sin(s.rot) * 0.3, hz = s.z + VE.M.cos(s.rot) * 0.3;
    if (o.swb) {                                                        // gebouw
      const b = this.bmap[o.swb]; if (!b || !b.alive) return;
      if (st.gun) { const m = fire(s, st); if (st.ball) emit('ball', { x: m.x, y: m.y, z: m.z, tx: b.cx, ty: b.y + 0.35, tz: b.cz, dur: VE.shotTime(VE.M.hypot(b.cx - s.x, b.cz - s.z), true) }); else emit('dust', { x: b.cx - VE.M.sin(s.rot) * (b.size || 1) * 0.45, y: b.y + 0.3, z: b.cz - VE.M.cos(s.rot) * (b.size || 1) * 0.45, n: 2, small: true }); }
      else if (st.ranged) { emit('arrow', { x: s.x, y: y0 + 0.32, z: s.z, tx: b.cx, ty: b.y + 0.4, tz: b.cz, bolt: !!st.bolt }); sfx(st.bolt ? 'xbow' : 'bow', s.x, s.z); }
      else { const rock = b.def.fence && b.level > 1; sfx(rock ? 'pick' : 'chop', s.x, s.z); emit('dust', { x: hx, y: b.y + 0.15, z: hz, n: rock ? 5 : 3, small: true }); if (!rock) emit('chips', { x: hx, y: b.y + 0.3, z: hz }); }
      this.hurtBuilding(b, S.atk * (S.siege || (st.ranged ? 0.6 : 1.4)), s.owner);           // kanon: zware schade aan gebouwen
      return;
    }
    const t = byId.get(o.swt);
    if (!t || t.sol.hp <= 0) { if (!st.ranged) sfx('swish', s.x, s.z); return; }
    const d = VE.M.hypot(t.x - s.x, t.z - s.z);
    let dmg = VE.soldierDamage(o.t, t.sol.t);
    if (st.gun) {
      // schot: mondingsvuur en rook; de kogel is (bijna) meteen raak, de kanonskogel vliegt zichtbaar.
      // Het kanon kan zijn loop niet ver genoeg laten zakken: van dichtbij raakt het bijna niets.
      if (S.minRange && d < S.minRange) dmg *= 0.2;
      const m = fire(s, st), fl = VE.shotTime(d, st.ball);
      if (st.ball) emit('ball', { x: m.x, y: m.y, z: m.z, tx: t.x, ty: (t.y || 0) + 0.15, tz: t.z, dur: fl });
      (t.sol.inc || (t.sol.inc = [])).push([fl, dmg, o.t, Math.round(s.x * 100) / 100, Math.round(s.z * 100) / 100, s.id, S.splash || 0, s.owner]);
      return;
    }
    if (st.ranged) {
      // pijl los: vliegt zichtbaar; de schade valt bij aankomst (zie arrowsIn)
      const fl = VE.arrowTime(d, st.bolt);
      emit('arrow', { x: s.x, y: y0 + 0.34, z: s.z, tx: t.x, ty: (t.y || 0) + 0.25, tz: t.z, bolt: !!st.bolt, tgt: t });
      sfx(st.bolt ? 'xbow' : 'bow', s.x, s.z);
      (t.sol.inc || (t.sol.inc = [])).push([fl, dmg, o.t, Math.round(s.x * 100) / 100, Math.round(s.z * 100) / 100, s.id]);
      return;
    }
    if (d > S.range + 0.65) { sfx('swish', s.x, s.z); return; }        // doel is net weggestapt: mis
    this.strike(t, s, s.x, s.z, dmg, o.t, dead, false);
  };
  /* pijlen onderweg naar deze soldaat */
  P.arrowsIn = function (t, dt, byId, dead) {
    const inc = t.sol.inc; let n = 0;
    for (const a of inc) {
      a[0] -= dt;
      if (a[0] > 0) { inc[n++] = a; continue; }
      if (t.sol.hp > 0) this.strike(t, byId.get(a[5]) || null, a[3], a[4], a[1], a[2], dead, true);
      if (a[6]) {                                                       // kanonskogel: ook wie er vlak naast staat (halve schade)
        const r2 = a[6] * a[6];
        for (const e of byId.values()) {
          if (e === t || e.sol.hp <= 0 || !this.enemies(a[7], e.owner) || VE.M.sq(e.x - t.x) + VE.M.sq(e.z - t.z) > r2) continue;
          this.strike(e, byId.get(a[5]) || null, a[3], a[4], Math.max(1, Math.round(VE.soldierDamage(a[2], e.sol.t) * 5) / 10), a[2], dead, true);
        }
      }
    }
    inc.length = n;
    if (!n) t.sol.inc = null;
  };
  /* raak: verdedigen (schild of pareren), anders een reactie; geen bloed, alleen terugdeinzen en wankelen */
  P.strike = function (t, a, ax, az, dmg, at, dead, ranged) {
    const o = t.sol, ts = STYLE[o.t], as = STYLE[at], y = (t.y || 0) + 0.3;
    let da = VE.M.atan2(ax - t.x, az - t.z) - t.rot; da = VE.M.atan2(VE.M.sin(da), VE.M.cos(da));
    const px = t.x + VE.M.sin(t.rot + da) * 0.16, pz = t.z + VE.M.cos(t.rot + da) * 0.16;   // klappunt, aan de kant van de aanvaller
    let blk = null;
    // verdedigen kan als hij niet slaat, of nog aan het uithalen is (dan breekt hij zijn slag af)
    const free = !o.swc || o.sw < CLIPS[o.swc].hit[0] * o.swd * 0.6 || o.sw > o.swd * 0.8;
    if (ts.shield && free && !as.gun && Math.abs(da) < 1.15 && this.rand() < (ranged ? 0.4 : 0.3))   // kogels gaan door een schild
      blk = o.t === 'swordsman' && !ranged && at !== 'spearman' && this.rand() < 0.5 ? 'c_sw_parry' : 'c_block';   // zwaard pareert kling en bijl, schild vangt de rest
    if (blk) {
      dmg = dmg * 0.3;
      o.rxc = blk; o.rxt = 0; o.swc = null; o.sw = 0;
      if (blk === 'c_sw_parry' || (!ranged && as.metal)) { sfx('clang', t.x, t.z); emit('sparks', { x: px, y: y + 0.05, z: pz, n: 7, big: true }); }
      else sfx('shieldhit', t.x, t.z);
      emit('clash', { x: px, y: y + 0.05, z: pz, k: 0.8 });
    } else {
      if (!o.swc) { o.rxc = as.heavy ? 'c_stagger' : 'c_hit'; o.rxt = 0; }
      if (as.heavy) o.cd = Math.max(o.cd || 0, 0.35);
      sfx(!ranged && as.metal && ts.metal && this.rand() < 0.5 ? 'clang' : 'thump', t.x, t.z);
      emit('clash', { x: px, y: y, z: pz });
      if (!ranged && as.metal) emit('sparks', { x: px, y: y + 0.05, z: pz, n: 3 });
      emit('dust', { x: t.x, y: (t.y || 0) + 0.02, z: t.z, n: 2, small: true });
    }
    this.hurtSoldier(t, dmg, dead);
    if (t.sol.hp <= 0 && a && a.sol) a.sol.kill = 1;
  };
  /* niet door elkaar heen: soldaten die stilstaan (vechten, wachten) duwen elkaar zacht opzij; alleen naar begaanbare tegels */
  P.separate = function (sol) {
    const w = this.world, grid = new Map(), N = VE.N;
    for (const s of sol) { const k = Math.floor(s.x) + Math.floor(s.z) * 4096; let c = grid.get(k); if (!c) grid.set(k, c = []); c.push(s); }
    for (const s of sol) {
      if (s.path || s.sol.hp <= 0) continue;
      const ci = Math.floor(s.x), cj = Math.floor(s.z);
      let fx = 0, fz = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const c = grid.get(ci + di + (cj + dj) * 4096); if (!c) continue;
        for (const e of c) {
          if (e === s) continue;
          const dx = s.x - e.x, dz = s.z - e.z, d2 = dx * dx + dz * dz;
          if (d2 >= SPACE * SPACE) continue;
          const d = Math.sqrt(d2) || 0.001, push = (SPACE - d) * 0.25;
          fx += (d2 > 1e-6 ? dx / d : ((s.id % 7) - 3) * 0.3) * push; fz += (d2 > 1e-6 ? dz / d : ((s.id % 5) - 2) * 0.3) * push;
        }
      }
      if (!fx && !fz) continue;
      const nx = s.x + fx, nz = s.z + fz, i = Math.floor(nx), j = Math.floor(nz);
      if (i < 0 || j < 0 || i >= N || j >= N || !this.passable(j * N + i, s.owner)) continue;
      s.x = nx; s.z = nz;
      if (w.heightAt) s.y = w.heightAt(nx, nz);
    }
  };

  P.hurtSoldier = function (t, dmg, dead) {
    if (t.sol.hp <= 0) return;
    t.sol.hp -= dmg;
    if (t.sol.hp <= 0) dead.push(t);
  };
  P.killSoldier = function (s) {
    if (this.settlers.indexOf(s) < 0) return;
    emit('fallen', { s: s });                                            // valt om en blijft even liggen (js/settler-glb.js)
    sfx('bodyfall', s.x, s.z);
    s.path = null; s.cb = null;
    this.settlers = this.settlers.filter(x => x !== s);
    const p = this.players[s.owner]; if (p) p.stats.lost = (p.stats.lost || 0) + 1;
    if (s.owner === this.me) emit('toast', { text: '⚔️ A ' + SOL[s.sol.t].name.toLowerCase() + ' has fallen', all: true });
  };
  P.hurtBuilding = function (b, dmg, by) {
    if (!b.alive || (b.type === 'hq' && this.players[b.owner].fallen)) return;
    b.hp = this.hpOf(b) - dmg;
    b.hitT = 1;
    if (b.hp > 0) return;
    const owner = b.owner, isHQ = b.type === 'hq';
    if (isHQ && owner === this.me && this.canContinue && !this.lockstep) { this.fall(b, by); return; }   // doorspelen kan (js/rescue.js)
    if (owner === this.me && b.def.fence) { if (!(this.time - this.fenceT < 15)) { this.fenceT = this.time; emit('toast', { text: '🔥 Enemies break through your ' + VE.buildingName(b).toLowerCase() + '!', all: true }); } }
    else if (owner === this.me && !isHQ) emit('toast', { text: '🔥 Your ' + b.def.name + ' was destroyed!', all: true });
    this.as(owner, () => this.destroyBuilding(b));
    if (isHQ) this.defeat(owner, by);
  };
  /* verwoest (niet gesloopt): geen materialen terug, de goederen erin zijn weg */
  P.destroyBuilding = function (b) {
    if (!b.alive) return;
    b.input = {}; b.output = {}; if (b.store) b.store = {}; b.lumber && this.dropLumber(b);
    if (b.up) b.up.delivered = {};
    b.delivered = {}; b.ruined = true;
    this.demolish(b, true);
    emit('dust', { x: b.cx, y: b.y, z: b.cz, n: 20 });
  };

  /* ---------- verslagen en gewonnen ---------- */
  P.defeat = function (pid, by) {
    const p = this.players[pid]; if (!p || p.defeated) return;
    p.defeated = true; p.defeatT = this.time;
    // dorpelingen vertrekken, soldaten geven het op
    this.settlers = this.settlers.filter(s => s.owner !== pid);
    for (const b of this.buildings) if (b.owner === pid) { b.worker = null; b.builder = null; if (b.queue) b.queue.length = 0; }
    emit('defeat', { player: pid, by: by });
    if (pid === this.me) { emit('toast', { text: '🏰 Your Village Hall has fallen!', all: true }); emit('gameOver', { victory: false, game: this }); }
    else emit('toast', { text: '🏳️ ' + p.name + ' has been defeated!', all: true });
    this.checkWinner();
  };
  P.checkDefeat = function (dt) {
    // gebouwen van verslagen spelers vervallen langzaam (geen spookdorpen)
    for (const b of this.buildings) {
      const p = this.players[b.owner];
      if (!b.alive || !p || !p.defeated) continue;
      b.hp = this.hpOf(b) - dt * 6;
      if (b.hp <= 0) this.as(b.owner, () => this.destroyBuilding(b));
    }
  };
  P.checkWinner = function () {
    if (this.winner !== undefined && this.winner !== null) return;
    const live = this.players.filter(p => p.kind !== 'open' && !p.defeated);
    const teams = new Set(live.map(p => p.team));
    if (this.players.filter(p => p.kind !== 'open').length < 2) return;      // vreedzaam spel: niemand wint
    if (teams.size <= 1) {
      this.winner = live.length ? live[0].team : -1;
      emit('gameOver', { winnerTeam: this.winner, victory: live.some(p => p.id === this.me), game: this });
    }
  };
})(window.VE);
