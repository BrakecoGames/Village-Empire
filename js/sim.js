/* Village Empire — © 2026 Brakeco Games. All rights reserved. */
'use strict';
(function (VE) {
  let N = VE.N; const DEFS = VE.DEFS;
  (VE.sizeHooks = VE.sizeHooks || []).push(n => { N = n; });
  const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
  const MAX_POP = 160;
  // voetpaden: zie js/paths.js (slijtage per 1/4 tegel op de echte looproute, vijf stadia, langzaam herstel)

  VE.bus = {
    h: {},
    on(e, f) { (this.h[e] = this.h[e] || []).push(f); },
    emit(e, a) { const l = this.h[e]; if (l) for (const f of l) { try { f(a); } catch (err) { console.error(err); } } }
  };
  const emit = (e, a) => VE.bus.emit(e, a);
  const sfx = (n, x, z) => emit('sfx', { n: n, x: x, z: z });

  /* ---------------- A* pathfinding ---------------- */
  class Pathfinder {
    constructor(w) {
      this.w = w; const n = N * N;
      this.g = new Float32Array(n); this.from = new Int32Array(n); this.seen = new Uint32Array(n); this.closed = new Uint32Array(n);
      this.stamp = 0; this.hk = []; this.hf = [];
      this.maxIter = Math.max(5000, Math.round(n * 0.6));          // grote wereld: verder zoeken (lange routes)
    }
    // worn paths are cheaper, so settlers keep using (and deepening) the routes that already exist
    cost(k) {
      const w = this.w, r = w.road[k]; if (r === 2) return 0.6; if (r === 1) return 0.8;
      const sl = w.slopeOf(k);                            // steilte van de tegel: bergop is zwaarder
      return (w.type[k] === 2 ? 1.25 : 1.0) + Math.min(1.2, sl * 0.35);
    }
    push(k, f) {
      const hk = this.hk, hf = this.hf; let i = hk.length; hk.push(k); hf.push(f);
      while (i > 0) { const p = (i - 1) >> 1; if (hf[p] <= f) break; hk[i] = hk[p]; hf[i] = hf[p]; i = p; }
      hk[i] = k; hf[i] = f;
    }
    pop() {
      const hk = this.hk, hf = this.hf, top = hk[0];
      const lk = hk.pop(), lf = hf.pop(), n = hk.length;
      if (n > 0) {
        let i = 0;
        for (;;) { const l = 2 * i + 1; if (l >= n) break; const r = l + 1; const c = (r < n && hf[r] < hf[l]) ? r : l; if (hf[c] >= lf) break; hk[i] = hk[c]; hf[i] = hf[c]; i = c; }
        hk[i] = lk; hf[i] = lf;
      }
      return top;
    }
    /* meerkosten om over tegel k te gaan, -1 = kan niet. who = eigenaar van de loper: door zijn eigen poort loopt hij gewoon;
       over zijn eigen hek klimt hij alleen als er geen redelijke omweg is (zo raakt een dorp nooit ingesloten); een vijandelijk
       hek of poort telt als hindernis die eerst stuk moet (walkTo zet dan s.sol.br) */
    over(k, who) {
      const f = this.w.fmap[k];
      if (!f || !(f & 32)) return this.w.walkable(k) ? 0 : -1;
      const foe = who !== undefined && this.foe && this.foe(who, (f & 15) - 1);
      const st = f & 64 ? 3 : 1;                                       // steen houdt drie keer zo lang stand: dan is een houten stuk of een omweg sneller
      return f & 16 ? (foe ? 10 * st : 0.3) : foe ? 18 * st : 25;
    }
    /* vrij om schuin langs te lopen (niet langs de paal van een poort) */
    open(k) { return this.w.walkable(k) && this.w.fmap[k] < 32; }
    find(s, t, who) {
      const w = this.w;
      if (s === t) return [t];
      const st = ++this.stamp; this.hk.length = 0; this.hf.length = 0;
      const ti = t % N, tj = (t / N) | 0;
      const h = k => { const dx = Math.abs(k % N - ti), dz = Math.abs(((k / N) | 0) - tj); return (Math.max(dx, dz) + 0.414 * Math.min(dx, dz)) * 0.55; };
      this.g[s] = 0; this.seen[s] = st; this.from[s] = -1; this.push(s, h(s));
      let found = false, iter = 0;
      while (this.hk.length) {
        const c = this.pop();
        if (this.closed[c] === st) continue;
        this.closed[c] = st;
        if (c === t) { found = true; break; }
        if (++iter > this.maxIter) break;
        const ci = c % N, cj = (c / N) | 0, cc = this.cost(c);
        for (let q = 0; q < 8; q++) {
          const d = DIRS[q], ni = ci + d[0], nj = cj + d[1];
          if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
          const nk = nj * N + ni;
          if (this.closed[nk] === st) continue;
          const ex = w.fmap[nk] ? this.over(nk, who) : w.walkable(nk) ? 0 : -1;
          if (nk !== t && ex < 0) continue;
          if (d[2] > 1 && (!this.open(cj * N + ni) || !this.open(nj * N + ci))) continue;
          const ng = this.g[c] + d[2] * (cc + this.cost(nk)) * 0.5 + (ex > 0 ? ex : 0);
          if (this.seen[nk] !== st || ng < this.g[nk]) { this.g[nk] = ng; this.seen[nk] = st; this.from[nk] = c; this.push(nk, ng + h(nk)); }
        }
      }
      if (!found) return null;
      const path = []; let c = t;
      while (c !== -1) { path.push(c); c = this.from[c]; }
      return path.reverse();
    }
  }
  VE.Pathfinder = Pathfinder;

  /* ---------------- Settler ---------------- */
  /* Vervolg (continuation): wat een dorpeling doet als hij aankomt (s.cb) of klaar is met een handeling (s.onAct).
     Data in plaats van een functie: { f: naam, a: [argumenten] } → Game.k_<naam>(s, ...a). Zo is de hele toestand
     naar JSON te schrijven (js/snapshot.js) en loopt hij na het laden precies zo verder. */
  const K = VE.K = (f, ...a) => ({ f: f, a: a });

  class Settler {
    constructor(id, x, z, rand) {
      rand = rand || Math.random;
      this.id = id; this.x = x; this.z = z; this.rot = rand() * 6.28;
      this.mode = 'idle'; this.role = 'carrier';
      this.path = null; this.pi = 0; this.cb = null;
      this.carry = null; this.tool = null; this.act = null; this.ap = 0; this.wp = rand() * 6;
      this.moving = false; this.hidden = false; this.wt = 0.5 + rand() * 2;
      this.task = null; this.work = null; this.wstate = null; this.resv = null; this.onAct = null; this.actTick = 0;
      this.owner = 0;                                              // speler (multiplayer-voorbereiding)
    }
  }

  /* ---------------- Game ---------------- */
  class Game {
    constructor(scene) { this.scene = scene; }

    init(save) {
      // nieuw spel met een vaste seed (tests, later: de lobby kiest de seed voor iedereen)
      let fixedSeed = null, setup = null;
      if (save && save.fresh) { fixedSeed = save.seed !== undefined ? save.seed >>> 0 : null; setup = save.setup || null; save = null; }
      // wereldgrootte: oude saves 64 × 64; nieuwe werelden groot (VE.BIG_N), tenzij ?small in de URL (tests/oud)
      const small = typeof location !== 'undefined' && /[?&]small(&|$|=)/.test(location.search);
      VE.setWorldSize(save ? (save.n || 64) : (small ? 64 : VE.BIG_N));
      this.root = new THREE.Group();
      this.scene.add(this.root);
      this.seed = save ? save.seed : fixedSeed !== null ? fixedSeed : ((Math.random() * 1e9) >>> 0);
      const rand = VE.rng(this.seed ^ 0x5bd1e995);
      // simulatie-random: alles wat de uitkomst beïnvloedt gebruikt this.rand() (deterministisch, toestand in de save)
      this.rng = new VE.SimRng((this.seed ^ 0x2545f491) >>> 0);
      this.rand = () => this.rng.next();
      const w = this.world = new VE.World(this.seed, this.root);
      w.gen = save ? (save.g || 1) : VE.GEN;                              // oude saves: hun eigen (oude) terrein
      w.generate();
      w.buildMeshes();
      w.buildDecor(rand);
      this.nature = new VE.Nature(w, this.root);
      this.pf = new Pathfinder(w);
      this.pf.foe = (a, b) => this.enemies ? this.enemies(a, b) : false;
      /* Spelers (voorbereiding op multiplayer, max. 3): elk een eigen startplek; speler 0 ben jij. Gebouwen en
         bewoners hebben een eigenaar (owner, nu altijd 0). AI en online spelen bestaan nog niet. */
      const starts = w.starts || [w.start];
      const SP = save && Array.isArray(save.players) ? save.players : null;
      this.players = starts.map((st, id) => {
        const p = new VE.Player({ id: id, kind: id === 0 ? 'human' : 'open', name: id === 0 ? 'You' : 'Free land', start: { i: st.i, j: st.j } });
        if (SP && SP[id]) p.load(SP[id]);
        return p;
      });
      this.me = 0;                 // de speler achter dit scherm
      this.cur = 0;                // uitvoerende speler (js/players.js)
      if (!save) this.applySetup(setup);
      this.buildings = []; this.bmap = {}; this.settlers = [];
      this.bid = 0; this.sid = 0; this.time = 0; this.tickN = 0;
      /* Voorraad ligt altijd ergens: in een Storehouse, op de startstapel, in het dorpshuis (beloningen en
         ingekochte waar) of bij een producent (max. VE.LOCAL_CAP). this.stock is het totaal daarvan
         (alleen-lezen overzicht, wordt bij elke wijziging opnieuw geteld). Schrijven naar this.stock[r]
         (tests, oude code) legt het verschil netjes in een opslag of haalt het eruit: nooit iets dubbel. */
      // voorraad per speler: this.stock / this.stockRes gaan over de uitvoerende speler (this.cur)
      this._stock = {}; this._res = {}; this._by = {}; this.sd = true;
      for (const r of VE.RES_ORDER) { this._stock[r] = 0; this._res[r] = 0; }
      const self = this;
      const by = () => { if (self.sd) self.recount(); return self._by[self.cur] || self._by[0]; };
      this.stock = new Proxy(this._stock, {
        get(t, r) { if (!VE.RES[r]) return t[r]; return by().S[r]; },
        set(t, r, v) {
          if (!VE.RES[r]) { t[r] = v; return true; }
          const d = Math.round((+v || 0) - (by().S[r] || 0));
          if (d > 0) self.addGoods(r, d); else if (d < 0) self.takeGoods(r, -d);
          return true;
        }
      });
      this.stockRes = new Proxy(this._res, { get(t, r) { if (!VE.RES[r]) return t[r]; return by().R[r]; }, set() { return true; } });
      this.gold = 0; this.rank = 0; this.claimed = {};
      this.stats = { produced: {}, goldEarned: 0, roads: 0, built: {}, upgrades: 0 };
      this.upg = {}; for (const u of VE.UPGRADES) this.upg[u.id] = 0;
      this.arriveT = 4; this.dispT = 0; this.roadsDirty = false; this.roadT = 0; this.wearT = 5;
      this.speed = 1;
      this.mats = {
        building: new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 6, specular: 0x161616 })
      };
      this.scaffolds = {};
      const snap = !!(save && save.snap);                                // volledige snapshot (js/snapshot.js)
      if (snap) this.restoreSnapshot(save);
      else if (save) this.load(save, rand);
      else this.newVillage(rand);
      // ertsaders in de bergen: uit de save, of (nieuw dorp / oude save) deterministisch uit de seed
      if (VE.Mining && !snap) VE.Mining.init(this, save ? save.ore : null);
      if (w.veg) w.veg.settle();             // geen struiken door stammen; easter eggs op een vrije plek
      this.updateTerritory(true);
      // startvoorraad: ligt zichtbaar op de grond naast het dorpshuis en wordt nooit aangevuld.
      // Oude saves (v1): de hele oude voorraad komt op die stapel te liggen, er gaat niets verloren.
      const legacy = !save || (!snap && (save.v || 1) < 2);
      // startvoorraad per speler (tegen de AI: wat ijzer erbij voor de smid en de kazerne)
      for (const p of this.players) {
        if (p.kind === 'open' || !this.hqOf(p.id)) continue;
        this.cur = p.id;
        if (legacy && !this.buildings.some(b => b.type === 'yard' && b.owner === p.id)) this.placeYard();
        if (!save) this.fillPile(this.skirmish ? Object.assign({}, VE.START_STOCK, { ironbar: 4 }) : VE.START_STOCK);
      }
      this.cur = this.me;
      if (save && legacy) this.fillPile(save.stock || {});
      this.checkPiles(true);
      w.rebuildRoads();
      this.nature.update(0, 1);
      // wilde dieren (na het dorp: ze mijden de drukke dorpskern)
      this.wild = VE.Wildlife ? new VE.Wildlife(this, snap ? 'snapshot' : save ? save.wild : null) : null;
      if (snap) this.restoreWild();
    }
    dispose() {
      this.scene.remove(this.root);
      // videogeheugen vrijgeven (gedeelde modellen gaan vanzelf opnieuw naar de videokaart als ze weer in beeld zijn)
      this.root.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); });
      const w = this.world; for (const t of [w && w.oreTex, w && w.paths && w.paths.tex]) if (t) t.dispose();
      if (this.sr && this.sr.dispose) this.sr.dispose();                 // o.a. de texturen met botmatrices
    }

    /* Spelersopzet van een nieuw spel. setup: { start: startplek van de mens (of -1 = willekeurig),
       opponents: [{ level: 'easy' | 'normal' | 'hard' }] }. Zonder setup: één speler, vreedzaam (zoals altijd). */
    applySetup(setup) {
      const P = this.players, n = P.length;
      const opp = setup && Array.isArray(setup.opponents) ? setup.opponents.slice(0, n - 1) : [];
      let me = setup && setup.start >= 0 && setup.start < n ? setup.start : 0;
      if (setup && setup.start === -1) me = Math.floor(this.rand() * n);
      this.me = this.cur = me;
      this.skirmish = opp.length > 0;
      const order = [me]; for (let k = 1; k < n; k++) order.push((me + k) % n);
      const AI_NAMES = ['Baron Redmoor', 'Lady Greenhall', 'Duke Ashford'];
      order.forEach((id, k) => {
        const p = P[id];
        p.color = VE.PLAYER_COLORS[k]; p.team = id;
        if (k === 0) { p.kind = 'human'; p.name = 'You'; }
        else if (opp[k - 1]) { p.kind = 'ai'; p.isAI = true; p.ai = { level: VE.AI_LEVELS && VE.AI_LEVELS[opp[k - 1].level] ? opp[k - 1].level : 'normal' }; p.name = AI_NAMES[k - 1]; }
        else { p.kind = 'open'; p.isAI = false; p.name = 'Free land'; }
      });
    }
    newVillage(rand) {
      const active = this.players.filter(p => p.kind !== 'open');
      this.nature.populate(rand, active.map(p => p.start));
      for (const p of active) {
        this.cur = p.id;
        this.placeBuilding('hq', p.start.i, p.start.j, true);
        this.gold = 40;
        if (this.skirmish) {
          // tegen de AI: iedereen begint als Market Town (kazerne en smid bereikbaar) met wat extra
          this.rank = 2; this.gold = 150 + (p.isAI && VE.AI_LEVELS ? (VE.AI_LEVELS[p.ai.level] || {}).gold || 0 : 0);
        }
        for (let n = 0; n < 10; n++) this.spawnSettler();
      }
      this.cur = this.me;
    }
    /* productiebonus van een gebouw (AI op Hard) */
    bonusOf(b) { const p = this.players[b.owner]; return p && p.isAI && p.ai && VE.AI_LEVELS && VE.AI_LEVELS[p.ai.level] ? VE.AI_LEVELS[p.ai.level].bonus : 1; }

    /* Startstapel naast het dorpshuis, zonder de ruimte voor de deur van het dorpshuis te blokkeren */
    placeYard() {
      const hq = this.hq; if (!hq) return null;
      let best = null, bd = 1e9;
      for (let j = hq.j - 7; j <= hq.j + 7; j++) for (let i = hq.i - 7; i <= hq.i + 7; i++) {
        if (i + 1 >= hq.i - 1 && i <= hq.i + 2 && j + 1 >= hq.j + 2 && j <= hq.j + 4) continue; // keep the hall's front free
        if (!this.canPlace('yard', i, j, true).ok) continue;
        const d = VE.M.sq(i + 1 - hq.cx) + VE.M.sq(j + 1 - hq.cz);
        if (d < bd) { bd = d; best = [i, j]; }
      }
      return best ? this.placeBuilding('yard', best[0], best[1], true) : null;
    }

    /* ---------- helpers ---------- */
    // --- spelers (js/players.js): goud, rang enz. van de uitvoerende speler ---
    get gold() { return this.players[this.cur].gold; } set gold(v) { this.players[this.cur].gold = v; }
    get rank() { return this.players[this.cur].rank; } set rank(v) { this.players[this.cur].rank = v; }
    get claimed() { return this.players[this.cur].claimed; } set claimed(v) { this.players[this.cur].claimed = v; }
    get stats() { return this.players[this.cur].stats; } set stats(v) { this.players[this.cur].stats = v; }
    get upg() { return this.players[this.cur].upg; } set upg(v) { this.players[this.cur].upg = v; }
    get arriveT() { return this.players[this.cur].arriveT; } set arriveT(v) { if (this.players) this.players[this.cur].arriveT = v; }
    get player() { return this.players[this.cur]; }
    /* iets doen als speler pid (daarna weer de vorige uitvoerende speler) */
    as(pid, fn) { const was = this.cur; this.cur = pid; try { return fn(); } finally { this.cur = was; } }
    mine(o) { return o && o.owner === this.cur; }
    hqOf(pid) { return this.buildings.find(b => b.alive && b.type === 'hq' && b.owner === pid) || null; }
    popOf(pid) { let n = 0; for (const s of this.settlers) if (s.owner === pid) n++; return n; }
    get hq() { return this.hqOf(this.cur); }
    avail(r) { return (this.stock[r] || 0) - (this.stockRes[r] || 0); }
    tileOf(x, z) { const i = VE.clamp(Math.floor(x), 0, N - 1), j = VE.clamp(Math.floor(z), 0, N - 1); return j * N + i; }
    unlocked(type) { const d = DEFS[type]; return d.buildable !== false && d.rank <= this.rank; }
    maxLevel() { return this.rank >= 3 ? 3 : this.rank >= 1 ? 2 : 1; }
    popCap() {
      let c = 0;
      for (const b of this.buildings) if (b.alive && b.built && b.def.housing && b.owner === this.cur) c += b.def.housing + (b.def.levelHousing || 0) * (b.level - 1);
      return Math.min(MAX_POP, c);
    }
    lvlMult(b) { return 1 + 0.4 * (b.level - 1); }
    /* recept van een werkplaats: { inp, out, time, outGold }. Smelterij: het gekozen metaal. */
    rcp(b) { const d = b.def; return d.recipes ? (d.recipes[b.recipe] || d.recipes[d.recipe]) : d; }
    setRecipe(b, key) {
      const d = b.def;
      if (!d.recipes || !d.recipes[key] || b.recipe === key) return false;
      const R = d.recipes[key];
      if (R.rank && this.rank < R.rank) return false;
      b.recipe = key;
      // grondstoffen die het nieuwe recept niet gebruikt: terug naar de uitvoer, dragers brengen ze weg
      for (const r in b.input) if (b.input[r] > 0 && !R.inp[r]) { b.output[r] = (b.output[r] || 0) + b.input[r]; b.input[r] = 0; }
      this.sd = true;
      if (!b.working) b.status = '';
      return true;
    }
    // werktempo: level, upgrades en de werker zelf (honger en tevredenheid, js/food.js)
    gatherMult(b) { return this.lvlMult(b) * (1 + 0.15 * this.upg.tools) * (this.workEff ? this.workEff(b) : 1) * this.bonusOf(b); }
    craftMult(b) { return this.lvlMult(b) * (1 + 0.15 * this.upg.craft) * (this.workEff ? this.workEff(b) : 1) * this.bonusOf(b); }
    tradeMult() { return 1 + 0.15 * this.upg.trade; }
    growMult() { return 1 + 0.2 * this.upg.soil; }
    walkSpeed() { return 1.15 * (1 + 0.12 * this.upg.boots); }
    cap(b) { return 4 + 2 * (b.level - 1); }               // invoervoorraad van een werkplaats
    outTotal(b) { let n = 0; for (const r in b.output) n += b.output[r]; return n; }
    /* product dat een producent nu maakt (bij een werkplaats: het gekozen recept) */
    mainOut(b) { const o = (this.rcp(b) || b.def).out; return !o ? null : typeof o === 'string' ? o : Object.keys(o)[0]; }   // d.out: 'log' of { gunpowder: 2 }
    /* lokale opslag van een producent: max. VE.LOCAL_CAP stuks per product. Past `add` er niet meer bij, dan
       stopt hij. Per product, zodat restjes van een vorig recept (bv. ijzer na een wissel naar bogen) of een
       ander product de productie nooit kunnen blokkeren: met twee producten ligt er hooguit 2 × 6. */
    outFull(b, add, r) { r = r || this.mainOut(b); return (r ? (b.output[r] || 0) : this.outTotal(b)) + (add || 1) > VE.LOCAL_CAP; }
    fullStatus(b, r) {
      r = r || this.mainOut(b);
      const st = r && this.depotFor(r, b.dx, b.dz, null, true);
      const full = st && !this.depotFor(r, b.dx, b.dz);                    // er is een Storehouse voor, maar zonder plek
      return 'Storage full (' + (r ? (b.output[r] || 0) : this.outTotal(b)) + '/' + VE.LOCAL_CAP + '): ' + (full ? 'your Storehouses are full, build or upgrade one or sell goods' : st || !r ? 'waiting for carriers' : 'build a Storehouse that keeps ' + VE.RES[r].name.toLowerCase());
    }

    /* ---------- opslag ---------- */
    // alles wat goederen vasthoudt: opslag (b.store) of de uitvoer van een producent (b.output)
    held(b) { return b.store || b.output; }
    recount() {
      this.sd = false;
      const by = this._by = {};
      for (const p of this.players) { const S = {}, R = {}; for (const r of VE.RES_ORDER) { S[r] = 0; R[r] = 0; } by[p.id] = { S: S, R: R }; }
      for (const b of this.buildings) {
        if (!b.alive || !b.built) continue;
        const o = by[b.owner] || by[0], S = o.S, R = o.R, h = this.held(b);
        for (const r in h) if (h[r]) S[r] = (S[r] || 0) + h[r];
        for (const r in b.outRes) if (b.outRes[r]) R[r] = (R[r] || 0) + b.outRes[r];
      }
    }
    storages() { return this.buildings.filter(b => b.alive && b.built && b.store && b.owner === this.cur); }
    nearestStorage(x, z) {
      let best = null, bd = 1e9;
      for (const b of this.buildings) if (b.alive && b.built && b.store && b.owner === this.cur) { const d = VE.M.sq(b.dx - x) + VE.M.sq(b.dz - z); if (d < bd) { bd = d; best = b; } }
      return best;
    }
    storeTotal(b) { let n = 0; for (const r in b.store) n += b.store[r]; return n; }
    storeCap(b) { return b.def.depot ? VE.STORE_CAP[b.level - 1] || VE.STORE_CAP[0] : Infinity; }
    storeFree(b) { let inc = 0; for (const r in b.incoming) inc += b.incoming[r]; return this.storeCap(b) - this.storeTotal(b) - inc; }
    /* plek in Storehouse b voor goed r: het laatste kwart is voor soorten waar er nog weinig van liggen (VE.STORE_SPARE) */
    storeRoom(b, r) {
      const free = this.storeFree(b); if (free <= 0) return 0;
      let kinds = 0; for (const k in b.accept) if (b.accept[k]) kinds++;
      if (!b.def.depot || kinds <= 2) return free;
      const cap = this.storeCap(b), few = Math.ceil(cap * VE.STORE_FEW) - (b.store[r] || 0) - (b.incoming[r] || 0);
      return Math.max(0, free - Math.floor(cap * VE.STORE_SPARE), Math.min(free, few));
    }
    /* dichtstbijzijnde Storehouse die r aanneemt en nog plek heeft (`not`: behalve dit gebouw) */
    depotFor(r, x, z, not, any) {
      let best = null, bd = 1e9;
      for (const b of this.buildings) {
        if (!b.alive || !b.built || !b.def.depot || b === not || !b.accept[r] || b.owner !== this.cur) continue;
        if (!any && (b.unreach > this.time || this.storeRoom(b, r) <= 0)) continue;
        const d = VE.M.sq(b.dx - x) + VE.M.sq(b.dz - z);
        if (d < bd) { bd = d; best = b; }
      }
      return best;
    }
    /* dichtstbijzijnde plek waar r vrij (niet gereserveerd) ligt: opslag, en met `outputs` ook producenten */
    sourceFor(r, x, z, outputs) {
      let best = null, bd = 1e9;
      for (const b of this.buildings) {
        if (!b.alive || !b.built || b.unreach > this.time || b.owner !== this.cur) continue;
        if (!b.store && !outputs) continue;
        const h = this.held(b);
        if ((h[r] || 0) - (b.outRes[r] || 0) <= 0) continue;
        // de startvoorraad gaat als eerste op (hij ligt er alleen tijdelijk), daarna de dichtstbijzijnde plek
        const d = VE.M.sq(b.dx - x) + VE.M.sq(b.dz - z) + (b.store ? 0 : 4) - (b.def.pile ? 1e6 : 0);
        if (d < bd) { bd = d; best = b; }
      }
      return best;
    }
    /* goederen van buiten (beloningen, inkoop, sloop): eerst een Storehouse dat ze aanneemt, anders het dorpshuis */
    /* vrije plek voor goed r in alle eigen Storehouses samen */
    roomFor(r) {
      let n = 0;
      for (const d of this.buildings) if (d.alive && d.built && d.def.depot && d.owner === this.cur && (!d.accept || d.accept[r])) n += Math.max(0, this.storeFree(d));
      return n;
    }
    addGoods(r, n, x, z) {
      n = Math.round(n); if (!(n > 0) || !VE.RES[r]) return;
      this.sd = true;
      const hq = this.hq;
      if (x === undefined) { x = hq ? hq.dx : 0; z = hq ? hq.dz : 0; }
      while (n > 0) {
        const d = this.depotFor(r, x, z); if (!d) break;
        const k = Math.min(n, this.storeRoom(d, r));
        d.store[r] = (d.store[r] || 0) + k; n -= k;
      }
      // beloningen en gekochte goederen gaan nooit verloren zolang er nog ergens plek is: ook het vrijgehouden deel (VE.STORE_SPARE)
      if (n > 0) for (const d of this.buildings) {
        if (!(n > 0)) break;
        if (!d.alive || !d.built || !d.def.depot || d.owner !== this.cur || (d.accept && !d.accept[r])) continue;
        const k = Math.min(n, this.storeFree(d)); if (k > 0) { d.store[r] = (d.store[r] || 0) + k; n -= k; }
      }
      if (n > 0 && hq && hq.store) hq.store[r] = (hq.store[r] || 0) + n;
    }
    /* goederen verbruiken zonder drager (upgrade, verkoop, eten): alleen wat niet gereserveerd is */
    takeGoods(r, n) {
      n = Math.round(n); if (!(n > 0)) return true;
      this.sd = true;
      const pr = b => b.def.pile ? 0 : b.type === 'hq' ? 1 : b.store ? 2 : 3;     // startvoorraad eerst
      const list = this.buildings.filter(b => b.alive && b.built && b.owner === this.cur).sort((a, c) => pr(a) - pr(c));
      for (const b of list) {
        const h = this.held(b), free = (h[r] || 0) - (b.outRes[r] || 0);
        if (free <= 0) continue;
        const k = Math.min(free, n); h[r] -= k; n -= k;
        if (n <= 0) break;
      }
      this.checkPiles();
      return n <= 0;
    }
    fillPile(goods) {
      const pile = this.buildings.find(b => b.alive && b.def.pile && b.owner === this.cur) || this.hq;
      for (const r in goods) if (VE.RES[r] && goods[r] > 0) pile.store[r] = (pile.store[r] || 0) + Math.round(goods[r]);
      this.sd = true;
    }
    /* de startstapel is op: hij verdwijnt (en de grond komt vrij) */
    checkPiles(silent) {
      for (const b of this.buildings.slice()) {
        if (!b.alive || !b.def.pile || this.storeTotal(b) > 0) continue;
        let res = 0; for (const r in b.outRes) res += b.outRes[r];
        if (res > 0) continue;
        this.demolish(b, true);
        if (!silent) emit('toast', { text: '🪵 The starting supplies are used up. Build Storehouses to keep your goods.' });
      }
    }
    setAccept(b, r, on) {
      if (!b || !b.def.depot) return;
      if (r === '*') { for (const k of VE.RES_ORDER) b.accept[k] = !!on; }
      else if (VE.RES[r]) b.accept[r] = on === undefined ? !b.accept[r] : !!on;
    }
    countBuilt(type) { let n = 0; for (const b of this.buildings) if (b.alive && b.built && b.type === type && b.owner === this.cur) n++; return n; }
    canAfford(cost) {
      for (const r in cost) { if (r === 'gold') { if (this.gold < cost[r]) return false; } else if (this.avail(r) < cost[r]) return false; }
      return true;
    }
    pay(cost) { for (const r in cost) { if (r === 'gold') this.gold -= cost[r]; else this.takeGoods(r, cost[r]); } }
    give(rew) {
      for (const r in rew) {
        if (r === 'gold') { this.gold += rew[r]; continue; }
        // wat niet meer in de opslag past, wordt in goud uitbetaald (anders ging de beloning verloren)
        const fit = Math.min(rew[r], this.roomFor(r));
        this.addGoods(r, fit); this.gold += (rew[r] - fit) * this.sellPrice(r);
      }
    }

    /* ---------- placement ---------- */
    canPlace(type, i, j, force) {
      const def = DEFS[type], w = this.world, size = def.size || 1;
      if (!force && !this.unlocked(type)) return { ok: false, why: 'Not unlocked yet' };
      for (let dj = 0; dj < size; dj++) for (let di = 0; di < size; di++) {
        const a = i + di, b = j + dj;
        if (!w.inb(a, b)) return { ok: false, why: 'Outside the map' };
        const k = b * N + a;
        if (w.owned[k] !== this.cur + 1) return { ok: false, why: 'Outside your borders' };
        if (w.type[k] === 1) return { ok: false, why: 'Cannot build on water' };
        if (w.type[k] === 4) return { ok: false, why: 'Too steep: a cliff' };
        if (w.type[k] === 5) return { ok: false, why: 'Cannot build on the bridge' };
        if (w.lmk && w.lmk[k]) return { ok: false, why: 'A landmark is in the way' };
        if (w.stream && w.stream[k]) return { ok: false, why: 'A stream is in the way' };
        if (def.gate && w.fmap[k] && !(w.fmap[k] & 16) && this.bmap[w.bld[k]]) return { ok: true, why: 'Turns this piece of palisade into a gate' };
        if (def.mountain) {
          if (def.ore === 6 && (!w.volc || w.volc[k] !== 1)) return { ok: false, why: 'Sulfur Mines can only be built on the slope of the volcano' };
          if (w.type[k] !== 2) return { ok: false, why: 'Mines can only be built on the mountain' };
          if (w.road[k]) return { ok: false, why: 'A path is in the way' };
        } else if (w.type[k] === 2 && def.gather === 'field') return { ok: false, why: 'Too rocky for fields' };
        if (w.bld[k]) return { ok: false, why: 'Space is taken' };
        if (w.door[k]) return { ok: false, why: 'An entrance is in the way' };
        if (w.rock[k]) return { ok: false, why: 'A boulder is in the way' };
        if (w.field[k]) return { ok: false, why: 'A field is in the way' };
      }
      if (def.fence) return w.slope(i, j, 1) > 2.4 ? { ok: false, why: 'Ground too steep' } : this.fencePocket(j * N + i, this.cur) ? { ok: false, why: 'Nobody can get there' } : { ok: true };
      if (w.slope(i, j, size) > (def.mountain ? 1.9 : size > 1 ? 1.25 : 0.95)) return { ok: false, why: def.mountain ? 'This cliff is too steep' : 'Ground too steep' };
      const di = i + (size > 1 ? 1 : 0), dj = j + size;
      if (!w.inb(di, dj)) return { ok: false, why: 'No room for an entrance' };
      const dk = dj * N + di;
      if (w.type[dk] === 1 || w.type[dk] === 4 || w.bld[dk] || w.rock[dk] || (w.lmk && w.lmk[dk])) return { ok: false, why: 'Entrance is blocked' };
      if (def.mountain) {
        const M = VE.Mining, ore = VE.ORES[def.ore];
        if (M && def.ore !== 5 && !M.near(w, i + 0.5, j + 0.5, def.ore, def.radius)) {
          const other = M.anyNear(w, i + 0.5, j + 0.5, def.radius);
          return { ok: false, why: other ? 'No ' + ore.name + ' below this spot, but ' + VE.ORES[other].name + ': try a ' + VE.DEFS[VE.ORES[other].mine].name : 'No ' + ore.name + ' found below this spot' };
        }
        if (!this.routeToStore(dk)) return { ok: false, why: 'No route to your storage from here' };
      }
      if (def.gold && this.gold < def.gold) return { ok: false, why: 'Needs ' + def.gold + ' gold' };
      if (def.mountain && def.ore === 5) return { ok: true, why: 'Good spot: solid rock for building stone (never runs out)' };
      if (def.territory && !force) { const v = this.towerView(i + (size > 1 ? 1 : 0.5), j + (size > 1 ? 1 : 0.5)); if (v >= 1) return { ok: true, why: 'High ground: sees ' + Math.round(v) + ' tiles further' }; }
      if (def.mountain) {
        const n = VE.ORES[def.ore].name, amt = VE.Mining.reach(w, i + 0.5, j + 0.5, def.ore, def.radius);
        return { ok: true, why: 'Good spot: ' + VE.Mining.richness(amt) + ' ' + n + ' deposit ' + (def.surface ? 'nearby' : 'below') + ' (about ' + (Math.round(amt / 5) * 5 || amt) + ')' };
      }
      return { ok: true };
    }
    /* kan een drager van deze tegel naar een opslag lopen? (gecachet tot er iets gebouwd/gesloopt wordt) */
    routeToStore(k) {
      const key = k + ':' + this.bid + ':' + this.buildings.length;
      this._route = this._route || {};
      if (this._route[key] !== undefined) return this._route[key];
      const st = this.hq || this.nearestStorage(k % N + 0.5, ((k / N) | 0) + 0.5);
      const ok = !!(st && this.pf.find(k, st.doorK));
      if (Object.keys(this._route).length > 400) this._route = {};
      return (this._route[key] = ok);
    }
    placeBuilding(type, i, j, instant) {
      const def = DEFS[type], w = this.world, size = def.size || 1;
      const b = {
        id: ++this.bid, type: type, def: def, i: i, j: j, size: size, level: 1, built: false, alive: true, used: 0, total: 0,
        delivered: {}, incoming: {}, input: {}, output: {}, outRes: {}, worker: null, builder: null, wt: 0, working: false,
        sell: {}, keep: 10, fields: [], status: '', sellIdx: 0, unreach: 0, owner: this.cur
      };
      b.cx = i + size / 2; b.cz = j + size / 2;
      b.doorI = i + (size > 1 ? 1 : 0); b.doorJ = j + size; b.doorK = b.doorJ * N + b.doorI;
      b.dx = b.doorI + 0.5; b.dz = b.doorJ + 0.32;
      if (def.cost) for (const r in def.cost) b.total += def.cost[r];
      if (def.market) for (const r of ['bread', 'fish', 'wine', 'flour']) b.sell[r] = true;
      if (def.recipes) b.recipe = def.recipe;
      if (def.storage) b.store = {};
      if (def.depot) { b.accept = {}; for (const r of VE.RES_ORDER) b.accept[r] = (VE.DEFAULT_ACCEPT || VE.RES_ORDER).indexOf(r) >= 0; }
      this.sd = true; this._fd = true;
      if (def.fence) return this.placeFence(b, instant);                   // hek of poort (js/fence.js)
      for (let dj = 0; dj < size; dj++) for (let di = 0; di < size; di++) {
        const k = (j + dj) * N + i + di;
        w.bld[k] = b.id; w.road[k] = 0; w.wear[k] = 0; if (w.paths) w.paths.clearTile(k);
        if (def.pile) w.soft[k] = 1;                  // startvoorraad ligt gewoon in het gras: geen aarde eronder
        if (w.tree[k]) this.nature.removeTree(w.tree[k]);
        if (w.rock[k]) { w.rock[k].amount = 1; this.nature.mineRock(w.rock[k]); }
        if (w.field[k]) this.nature.removeField(w.field[k]);
        if (!def.pile) w.clearDeco(k);
      }
      w.door[b.doorK]++;
      const doorTiles = [b.doorK];
      if (size > 1) doorTiles.push(b.doorJ * N + i);
      for (const k of doorTiles) {
        if (w.tree[k]) this.nature.removeTree(w.tree[k]);
        if (w.field[k]) this.nature.removeField(w.field[k]);
        if (def.pile) continue;                        // geen stoepje: dragers lopen gewoon door het gras
        w.road[k] = 2; w.clearDeco(k); if (w.paths) w.paths.apron(k);
      }
      if (!def.pile && !def.mountain) this.clearDoorway(b);
      b.y = w.flatten(i, j, size);
      this.nature.refreshArea(i - 1, j - 1, i + size, j + size);
      w.refreshDecoArea(i - 1, j - 1, i + size, j + size);
      if (VE.Mining && w.deposits) VE.Mining.refreshArea(w, i - 1, j - 1, i + size, j + size);
      w.recolor();
      this.makeMesh(b);
      this.buildings.push(b); this.bmap[b.id] = b;
      if (instant || b.total === 0) this.complete(b, true);
      this.roadsDirty = true;
      return b;
    }
    /* Ingang ingesloten door rotsblokken (vaak bij een quarry tussen de keien): bewoners lopen niet schuin
       tussen twee blokken door, dus dragers en bouwers kunnen de deur niet bereiken. De bouwers ruimen dan
       de blokken vóór, links en rechts van de ingang op (alleen rotsblokken; water en bergen blijven). */
    clearDoorway(b) {
      const w = this.world, N = VE.N, hq = this.hq, d = b.doorK;
      const reach = () => hq && hq !== b ? !!this.pf.find(hq.doorK, d) : [[0, 1], [-1, 0], [1, 0]].some(([di, dj]) => w.inb(b.doorI + di, b.doorJ + dj) && w.walkable(d + dj * N + di));
      if (reach()) return;
      for (const [di, dj] of [[0, 1], [-1, 0], [1, 0], [-1, 1], [1, 1], [0, 2]]) {
        if (!w.inb(b.doorI + di, b.doorJ + dj)) continue;
        const k = d + dj * N + di, r = w.rock[k];
        if (!r || w.bld[k]) continue;
        r.amount = 1; this.nature.mineRock(r);
        if (reach()) return;
      }
    }
    makeMesh(b) {
      if (b.group) this.root.remove(b.group);
      if (b.def.fence) { this.fenceMesh(b); return; }
      const md = VE.buildModel(b.type, b.level);
      const g = new THREE.Group();
      g.position.set(b.cx, b.y, b.cz);
      const mesh = new THREE.Mesh(md.geo, this.mats.building);
      mesh.castShadow = true; mesh.receiveShadow = true;
      g.add(mesh);
      b.anims = md.anims.map(a => {
        const am = new THREE.Mesh(a.geo, (a.kind === 'glow' || a.kind === 'hotblade') && VE.glowMat ? VE.glowMat() : this.mats.building);
        am.position.set(a.x, a.y, a.z); am.castShadow = true; g.add(am);
        return { mesh: am, kind: a.kind, ph: Math.random() * 6 };
      });
      b.chimneys = md.chimneys;
      b.group = g; b.mesh = mesh; g.userData.b = b;
      if (this.skirmish && !b.def.pile) g.add(VE.ownerBanner(this.players[b.owner] ? this.players[b.owner].color : 0xffffff, b.size, md));
      if (!b.built) {
        const key = b.size;
        if (!this.scaffolds[key]) this.scaffolds[key] = VE.scaffoldGeo(b.size);
        b.scaffold = new THREE.Mesh(this.scaffolds[key], this.mats.building);
        b.scaffold.castShadow = true;
        g.add(b.scaffold);
        for (const a of b.anims) a.mesh.visible = false;
        mesh.scale.y = 0.03 + 0.97 * (b.total ? b.used / b.total : 0);
      }
      b.upScaf = null;
      if (b.up) this.upScaffold(b);
      b.prioMesh = null; this.prioMark(b);
      this.root.add(g);
    }
    complete(b, silent) {
      b.built = true; this.sd = true;
      if (b.def.fence) this.fenceDone(b);
      if (b.prio) { b.prio = 0; this.prioMark(b); }
      if (b.scaffold) { b.group.remove(b.scaffold); b.scaffold = null; }
      b.mesh.scale.y = 1;
      for (const a of b.anims) a.mesh.visible = true;
      if (b.builder) { const s = b.builder; s.mode = 'idle'; s.tool = null; s.act = null; s.wt = 0.5; b.builder = null; }
      this.stats.built[b.type] = (this.stats.built[b.type] || 0) + 1;
      if (b.def.territory) this.updateTerritory();
      if (!silent) {
        emit('dust', { x: b.cx, y: b.y, z: b.cz, n: b.def.fence ? 5 : 14 });
        // een hek is één melding, pas als het laatste stuk staat
        if (!b.def.fence || !this.buildings.some(o => o.alive && !o.built && o.def.fence && o.owner === b.owner)) emit('toast', { text: b.def.icon + ' ' + VE.buildingName(b) + ' is ready!', img: b.def.img && b.def });
        sfx('done', b.cx, b.cz);
      }
    }
    updateTerritory(initial) {
      const c = [];
      this.world.ownerColors = this.skirmish ? this.players.map(p => p.color) : null;
      for (const b of this.buildings) if (b.alive && b.built && b.def.territory) c.push({ x: b.cx, z: b.cz, o: b.owner, r: b.def.territory + (b.level - 1) * 1.5, view: b.type === 'tower' ? this.towerView(b.cx, b.cz) : 0 });
      this.world.setTerritory(c);
      for (const t of c) if (t.o === this.me) this.world.reveal(t.x, t.z, t.r + 2.5 + t.view);   // eigen land (en iets verder) is bekend   // your own land (and a little beyond) is known
      if (!initial) emit('territory', {});
    }
    /* wachttoren op hoogte kijkt verder: extra ontdekkingsbereik (tegels) t.o.v. vlak land (hoogte ~0,9) */
    towerView(x, z) { return VE.clamp((this.world.heightAt(x, z) - 1.1) * 2.2, 0, 9); }
    /* bouwplaats van een gebouw: het gebouw zelf (nog in aanbouw) of zijn lopende upgrade (b.up) */
    site(b) { return !b.alive ? null : !b.built ? (b.def.cost ? b : null) : (b.up || null); }
    siteCost(S, b) { return S.cost || b.def.cost; }
    /* Upgrade = bouwplaats, net als nieuwbouw: het goud gaat direct uit de schatkist, de materialen brengen
       dragers één voor één. Daarna komt een bouwer met een hamer; pas als alles verbouwd is, krijgt het
       gebouw zijn nieuwe level. Het gebouw blijft tijdens de upgrade gewoon werken. */
    upgrade(b) {
      if (!b.built || b.up || b.level >= this.maxLevel() || !b.def.cost || b.def.fence) return false;
      const cost = VE.levelCost(b.def, b.level + 1);
      if (!this.canAfford(cost)) return false;
      const mat = {}; let total = 0;
      for (const r in cost) if (r !== 'gold') { mat[r] = cost[r]; total += cost[r]; }
      if (cost.gold) this.gold -= cost.gold;
      b.up = { lvl: b.level + 1, cost: mat, gold: cost.gold || 0, delivered: {}, incoming: {}, used: 0, total: total };
      this.sd = true;
      this.upScaffold(b);
      emit('dust', { x: b.cx, y: b.y, z: b.cz, n: 6 });
      sfx('place', b.cx, b.cz);
      if (!total) this.finishUpgrade(b);
      return true;
    }
    /* steiger rondom het bestaande gebouw; groeit mee met de voortgang */
    upScaffold(b) {
      if (b.def.fence) { this._fd = true; return; }                    // hek: de stenen muur groeit om het hout heen (js/fence.js)
      if (b.upScaf) { b.group.remove(b.upScaf); b.upScaf = null; }
      if (!b.up) return;
      const key = 'up' + b.size;
      if (!this.scaffolds[key]) this.scaffolds[key] = VE.scaffoldGeo(b.size, true);
      b.upScaf = new THREE.Mesh(this.scaffolds[key], this.mats.building);
      b.upScaf.castShadow = true; b.upScaf.name = 'upgradeScaffold';
      b.group.add(b.upScaf);
      this.upProgress(b);
    }
    upProgress(b) {
      if (b.def.fence) this._fd = true;
      if (b.upScaf && b.up) b.upScaf.scale.y = 0.45 + 0.55 * (b.up.total ? b.up.used / b.up.total : 1);
    }
    finishUpgrade(b, silent) {
      const u = b.up; if (!u) return;
      b.up = null; this.sd = true;
      if (b.builder) { const s = b.builder; s.mode = 'idle'; s.tool = null; s.act = null; s.wt = 0.5; s.work = null; b.builder = null; }
      b.level = u.lvl;
      if (b.def.fence) { this.fenceStoneDone(b, silent); return; }
      this.stats.upgrades++;
      this.makeMesh(b);
      if (b.def.territory) this.updateTerritory();
      if (!silent) {
        emit('dust', { x: b.cx, y: b.y, z: b.cz, n: 14 });
        emit('toast', { text: '⭐ ' + b.def.name + ' upgraded to level ' + b.level + '!' });
        sfx('done', b.cx, b.cz);
      }
    }
    /* upgrade afbreken: geleverde materialen en het goud gaan terug (dragers onderweg leveren elders af) */
    cancelUpgrade(b) {
      const u = b.up; if (!u) return false;
      b.up = null; this.sd = true;
      for (const r in u.delivered) if (u.delivered[r] > 0) this.addGoods(r, u.delivered[r], b.dx, b.dz);
      this.gold += u.gold;
      if (b.builder) { const s = b.builder; s.mode = 'idle'; s.tool = null; s.act = null; s.wt = 0.5; s.work = null; b.builder = null; }
      this.upScaffold(b);
      return true;
    }
    demolish(b, force) {
      if (!b || (b.def.fixed && !force) || !b.alive) return;
      const w = this.world;
      b.alive = false; this.sd = true;
      this.root.remove(b.group);
      for (let dj = 0; dj < b.size; dj++) for (let di = 0; di < b.size; di++) { const k = (b.j + dj) * N + b.i + di; w.bld[k] = 0; w.soft[k] = 0; w.fmap[k] = 0; }
      this._fd = true;
      if (!b.def.fence) w.door[b.doorK] = Math.max(0, w.door[b.doorK] - 1);
      if (w.paths && !b.def.fence) { w.paths.unfix(b.doorK); if (b.size > 1) w.paths.unfix(b.doorJ * N + b.i); }   // stoepje groeit langzaam weer dicht
      if (b.dig) { b.dig.reserved = false; b.dig = null; }                // ondergrondse ronde van een mijn afbreken
      if (b.lumber) { const n = this.dropLumber(b); if (n) this.addGoods('log', n, b.dx, b.dz); }   // gevallen boom / stammen
      // terug naar de opslag: de helft van de bouwkosten, alles wat er lag (ook gereserveerd: die drager
      // vindt straks een leeg gebouw en haalt niets op, dus niets dubbel en niets kwijt)
      const back = (r, n) => this.addGoods(r, n, b.dx, b.dz);
      if (b.built) { if (b.def.cost) for (const r in b.def.cost) back(r, Math.floor(b.def.cost[r] / 2)); }
      else for (const r in b.delivered) back(r, b.delivered[r]);
      if (b.def.fence && b.level > 1 && !b.ruined) for (const r in b.def.stone.cost) back(r, Math.floor(b.def.stone.cost[r] / 2));
      if (b.up) { for (const r in b.up.delivered) back(r, b.up.delivered[r]); this.gold += b.up.gold; b.up = null; }
      if (b.queue && this.clearBarracks) this.clearBarracks(b);         // kazerne: goud terug, rekruten weer vrij
      for (const r in b.input) back(r, b.input[r]);
      for (const r in b.output) back(r, b.output[r]);
      if (b.store) for (const r in b.store) back(r, b.store[r]);
      b.input = {}; b.output = {}; if (b.store) b.store = {};
      if (b.worker) this.freeWorker(b.worker);
      if (b.builder) { const s = b.builder; s.mode = 'idle'; s.tool = null; s.act = null; b.builder = null; s.path = null; s.cb = null; }
      for (const f of b.fields) if (!f.dead) this.nature.removeField(f);
      b.fields = [];
      this.buildings = this.buildings.filter(x => x !== b);
      delete this.bmap[b.id];
      if (b.def.territory) this.updateTerritory();
      if (!b.def.fence) w.recolor();
      emit('dust', { x: b.cx, y: b.y, z: b.cz, n: b.def.fence ? 5 : 12 });
      sfx('demolish', b.cx, b.cz);
    }
    /* ---------- footpaths: they wear in where settlers walk a lot ---------- */
    /* één volledige passage over tegel k (tests en hulpfuncties; gewoon lopen gaat via moveSettler) */
    tread(k, amt) {
      const w = this.world;
      if (w.type[k] === 1 || w.bld[k] || w.door[k]) return;
      w.paths.passTile(k, amt === undefined ? 1 : amt);
      w.paths.syncTiles(this);
    }
    /* ongebruikte paden groeien heel langzaam weer dicht (elke 5 s) */
    wearDecay() { this.world.paths.decay(); this.world.paths.syncTiles(this); }

    /* ---------- settlers ---------- */
    spawnSettler(near) {
      if (this.popOf(this.cur) >= (this.maxPop || MAX_POP)) return null;   // maxPop: per spel instelbaar (tests: drie volle dorpen)
      const hq = near || this.hq;
      const s = new Settler(++this.sid, hq.dx + (this.rand() - 0.5) * 0.8, hq.dz + 0.3 + this.rand() * 0.6, this.rand);
      s.owner = this.cur;
      if (this.initHunger) this.initHunger(s);                         // honger en tevredenheid (js/food.js)
      this.settlers.push(s);
      return s;
    }
    walkTo(s, tk, cb, fx, fz) {
      const out = s.out;                                 // staat op het erf van een gebouw: eerst terug naar de deur
      const sk = out ? s.outK : this.tileOf(s.x, s.z);
      const path = this.pf.find(sk, tk, s.owner), F = this.world.fmap;
      if (!path) return false;
      // een hek op de route: soldaten stoppen voor het vijandelijke stuk en breken het af (js/combat.js); eigen volk klimt eroverheen
      if (s.sol) s.sol.br = 0;
      for (let n = 1; n < path.length; n++) {
        const f = F[path[n]]; if (f < 32) continue;
        if (s.sol && this.enemies(s.owner, (f & 15) - 1)) { s.sol.br = this.world.bld[path[n]]; path.length = n; fx = undefined; cb = null; if (n === 1) { s.path = [[s.x, s.z]]; s.pi = 0; s.cb = null; s.out = null; return true; } break; }
        if (!(f & 16) && s.owner === this.me) this.climbT = this.time;
      }
      const pts = out ? out.slice() : [];
      s.out = null;
      for (let n = 1; n < path.length; n++) {
        const k = path[n], i = k % N, j = (k / N) | 0, last = n === path.length - 1;
        if (last && fx !== undefined) pts.push([fx, fz]);
        else pts.push([i + 0.5 + (last ? 0 : (this.rand() - 0.5) * (F[k] ? 0 : 0.3)), j + 0.5 + (last ? 0 : (this.rand() - 0.5) * (F[k] ? 0 : 0.3))]);   // recht door een poort
      }
      if (!pts.length) pts.push([fx !== undefined ? fx : (tk % N) + 0.5, fz !== undefined ? fz : ((tk / N) | 0) + 0.5]);
      s.path = pts; s.pi = 0; s.cb = cb;
      return true;
    }
    walkToB(s, b, cb) { return this.walkTo(s, b.doorK, cb, b.dx + (this.rand() - 0.5) * 0.12, b.dz - 0.06); }
    moveSettler(s, dt) {
      const p = s.path[s.pi];
      const dx = p[0] - s.x, dz = p[1] - s.z, d = VE.M.hypot(dx, dz);
      const k = this.tileOf(s.x, s.z), w = this.world;
      const sp = this.walkSpeed() * (w.road[k] === 2 ? 1.6 : w.road[k] === 1 ? 1.25 : 1) * (w.type[k] === 2 ? 0.8 : 1) * (s.carry ? VE.HAND.walk : s.mode === 'carry' || s.mode === 'work' ? VE.HAND.go : 1) * (s.spd || 1) * (s.walkEff || 1) * ((w.fmap[k] & 48) === 32 ? 0.4 : 1);   // over een hek klimmen kost tijd
      let step = sp * dt, dr = 0;
      const slow = s.carry || s.out, tr = d > 0.02 ? VE.M.atan2(dx, dz) : s.rot;     // met vracht: rustig omdraaien, niet zijwaarts glijden
      dr = tr - s.rot; while (dr > Math.PI) dr -= Math.PI * 2; while (dr < -Math.PI) dr += Math.PI * 2;
      if (slow && Math.abs(dr) > 1) step *= 0.3;
      if (d <= step) {
        s.x = p[0]; s.z = p[1]; s.pi++;
        if (s.pi >= s.path.length) { s.path = null; s.moving = false; const cb = s.cb; s.cb = null; if (cb) this.runK(s, cb); }
      } else {
        s.x += dx / d * step; s.z += dz / d * step;
        // slijtage: alleen echte verplaatsing; rondslenteren telt een kwart, korte correctiestapjes nauwelijks
        if (step > 0.004) w.paths.walk(s.x, s.z, step, s.mode === 'wander' ? 0.25 : 1);
        dr *= Math.min(1, dt * 12);
        s.rot += slow ? VE.clamp(dr, -dt * VE.HAND.turn, dt * VE.HAND.turn) : dr;
        s.moving = true; s.wp += dt * sp * 11;
      }
    }

    /* vervolg uitvoeren (data, of een functie: alleen nog voor tests en oude aanroepen) */
    runK(s, k) {
      if (!k) return;
      if (typeof k === 'function') { k(); return; }
      const fn = this['k_' + k.f];
      if (!fn) throw new Error('Unknown continuation: ' + k.f);
      fn.apply(this, [s].concat(k.a));
    }
    k_pickup(s) { this.pickup(s); }
    k_deliver(s) { this.deliver(s); }
    k_wandered(s) { s.mode = 'idle'; }

    /* ---------- transport ---------- */
    /* up: de upgrade-bouwplaats (dst.up) waar dit goed heen gaat, anders gewoon het gebouw */
    startTransport(s, res, src, dst, up) {
      s.mode = 'carry'; s.task = { res: res, src: src, dst: dst, picked: false, up: up || null }; s.tool = null; s.act = null;
      src.outRes[res] = (src.outRes[res] || 0) + 1; this.sd = true;
      const I = (up || dst).incoming; I[res] = (I[res] || 0) + 1;
      if (!this.walkToHand(s, src, 'out', res, null, K('pickup'))) this.failTask(s, true);
    }
    // pickup(), deliver() en het oppakken en neerleggen zelf: js/handling.js
    /* bestemming weg of onbereikbaar: naar een Storehouse dat het aanneemt, anders terug naar de bron */
    redirect(s) {
      this.clearHand(s);
      const t = s.task, I0 = (t.up || t.dst).incoming;
      if (t.dst.alive && I0[t.res]) I0[t.res]--;
      let st = this.depotFor(t.res, s.x, s.z, t.dst), back = false;
      if (!st && t.src.alive && t.src.built && t.src !== t.dst) { st = t.src; back = !t.src.store; }
      t.up = null;
      if (st) {
        t.dst = st; t.back = back; st.incoming[t.res] = (st.incoming[t.res] || 0) + 1;
        if (this.walkToHand(s, st, this.putIo(t), t.res, null, K('deliver'))) return;
        st.incoming[t.res]--;
      }
      this.dropCarry(s);
    }
    /* noodgeval (nergens heen te lopen): het goed gaat naar een opslag, het verdwijnt nooit */
    dropCarry(s) {
      this.clearHand(s);
      if (s.carry) this.addGoods(s.carry, 1, s.x, s.z);
      s.carry = null; s.task = null; s.mode = 'idle'; s.path = null; s.cb = null;
    }
    failTask(s, early) {
      this.clearHand(s);
      const t = s.task;
      if (t) {
        if (!t.picked) {
          if (t.src.alive && t.src.outRes[t.res] > 0) t.src.outRes[t.res]--;
          if (early) t.src.unreach = this.time + 6;
        } else if (s.carry) { this.addGoods(s.carry, 1, s.x, s.z); }
        this.sd = true;
        const I = (t.up || t.dst).incoming;
        if (t.dst.alive && I[t.res]) I[t.res]--;
        if (early) t.dst.unreach = this.time + 6;
      }
      s.carry = null; s.task = null; s.mode = 'idle'; s.path = null; s.cb = null; s.wt = 1;
    }
    findConsumer(res, from) {
      let best = null, bd = 1e9;
      for (const b of this.buildings) {
        if (!b.alive || b === from || b.unreach > this.time || b.owner !== from.owner) continue;
        let want = 0;
        if (!b.built) { if (b.def.cost && b.def.cost[res]) want = b.def.cost[res] - (b.delivered[res] || 0) - (b.incoming[res] || 0); }
        else if (b.def.inp && !b.def.market) { const R = this.rcp(b); if (R.inp[res] && (!this.foodSpare || this.foodSpare(res))) want = this.cap(b) - (b.input[res] || 0) - (b.incoming[res] || 0); }
        else if (b.def.barracks && this.barracksWant) want = this.barracksWant(b, res);       // wapens en uitrusting voor de wachtrij
        if (want <= 0) continue;
        const d = VE.M.sq(b.dx - from.dx) + VE.M.sq(b.dz - from.dz);
        if (d < bd) { bd = d; best = b; }
      }
      return best;
    }
    /* dragers en werkers verdelen: per speler, alleen met de eigen dorpelingen en gebouwen */
    dispatch() {
      for (const p of this.players) { if (!p.active) continue; this.cur = p.id; this.plankNet(); if (this.aidTick) this.aidTick(0.25); this.dispatchFor(); }
      this.cur = this.me;
    }
    /* vangnet: zonder voltooide Sawmill nooit minder dan VE.PLANK_MIN planken (zonder Woodcutter én Sawmill:
       VE.PLANK_MIN_NO_WOOD), zodat niemand vastloopt zonder planken voor een Sawmill (js/config.js) */
    plankMin() {
      let saw = false, wood = false;
      for (const b of this.buildings) {
        if (!b.alive || !b.built || b.owner !== this.cur) continue;
        if (b.type === 'sawmill') saw = true; else if (b.type === 'woodcutter') wood = true;
      }
      return saw ? 0 : wood ? VE.PLANK_MIN : VE.PLANK_MIN_NO_WOOD;
    }
    plankNet() {
      if (!this.hq) return;
      const min = this.plankMin(), have = this.stock.plank || 0;
      if (have < min) this.addGoods('plank', min - have);
    }
    /* prioriteit voor een bouwplaats: dragers en bouwers gaan er eerst heen; meerdere = volgorde van aanzetten */
    setPriority(b, on) {
      if (!b || b.built) on = false;
      if (on && b.prio) return;
      if (on) { let n = 0; for (const o of this.buildings) if (o.alive && o.prio) n = Math.max(n, o.prio); b.prio = n + 1; }
      else if (b) b.prio = 0;
      if (b) this.prioMark(b);
    }
    prioMark(b) {
      const want = !!(b.prio && !b.built && b.alive && b.group && b.owner === this.me);   // alleen je eigen bouwplaatsen
      if (!want) { if (b.prioMesh) { b.prioMesh.parent && b.prioMesh.parent.remove(b.prioMesh); b.prioMesh = null; } return; }
      if (b.prioMesh) return;
      if (!VE.prioGeo) { VE.prioGeo = new THREE.OctahedronGeometry(0.16, 0); VE.prioMat = new THREE.MeshBasicMaterial({ color: 0xffc22e }); }
      const m = new THREE.Mesh(VE.prioGeo, VE.prioMat);
      m.scale.set(1, 1.5, 1); m.position.y = 0.75 * (b.size || 1) + 0.55; m.userData.y0 = m.position.y;
      b.group.add(m); b.prioMesh = m;
    }
    dispatchFor() {
      const idle = [], pid = this.cur;
      for (const s of this.settlers) if (s.owner === pid && (s.mode === 'idle' || s.mode === 'wander')) idle.push(s);
      if (this.feedIdle) this.feedIdle(idle);                          // eerst eten (js/food.js)
      if (!idle.length) return;
      const take = (x, z) => {
        let bi = -1, bd = 1e9;
        for (let n = 0; n < idle.length; n++) { const s = idle[n], d = VE.M.sq(s.x - x) + VE.M.sq(s.z - z); if (d < bd) { bd = d; bi = n; } }
        if (bi < 0) return null;
        const s = idle[bi]; idle.splice(bi, 1);
        s.path = null; s.cb = null; s.moving = false;
        return s;
      };
      const T = this.time;
      let B = this.buildings.filter(b => b.owner === pid);
      // bouwplaatsen met prioriteit eerst (in de volgorde waarin die is aangezet)
      const P = B.filter(b => b.prio && !b.built);
      if (P.length) { P.sort((a, c) => a.prio - c.prio); B = P.concat(B.filter(b => !(b.prio && !b.built))); }
      // hekken als laatste: zo houden ze nooit planken weg bij een ander gebouw
      const FN = B.filter(b => b.def.fence && (!b.built || b.up));
      if (FN.length) { for (const b of FN) this.fenceStand(b); if (FN.length < B.length) B = B.filter(b => !b.def.fence || b.prio).concat(FN.filter(b => !b.prio)); }
      const alive = b => b.alive && b.unreach <= T;
      // dragers en bouwers (alles zonder vaste werkplek): er blijven er altijd VE.MIN_CARRIERS over
      let free = 0;
      for (const s of this.settlers) if (s.owner === pid && s.mode !== 'work' && s.mode !== 'goWork' && s.mode !== 'soldier' && s.mode !== 'train') free++;
      // each step assigns at most `cap` settlers and returns how many it used
      const steps = [
        // staff buildings
        cap => { let n = 0; for (const b of B) { if (n >= cap || !idle.length) break; if (free <= VE.MIN_CARRIERS) break; if (!alive(b) || !b.built || !b.def.worker || b.worker) continue; const s = take(b.dx, b.dz); if (!s) break; this.assignWorker(s, b); free--; n++; } return n; },
        // construction materials
        cap => {
          let n = 0;
          for (const b of B) {
            if (!alive(b)) continue;
            const S = this.site(b); if (!S) continue;            // nieuwbouw of upgrade
            const cost = this.siteCost(S, b), up = S === b ? null : S;
            for (const r in cost) {
              let need = cost[r] - (S.delivered[r] || 0) - (S.incoming[r] || 0);
              while (need > 0 && n < cap && idle.length && this.avail(r) > 0) {
                const src = this.sourceFor(r, b.dx, b.dz); if (!src) break;
                const s = take(src.dx, src.dz); if (!s) break;
                this.startTransport(s, r, src, b, up); need--; n++;
              }
            }
          }
          return n;
        },
        // builders
        cap => {
          let n = 0;
          for (const b of B) {
            if (n >= cap || !idle.length) break;
            if (!alive(b) || b.builder) continue;
            const S = this.site(b); if (!S) continue;
            let has = -S.used; for (const r in S.delivered) has += S.delivered[r];
            for (const r in S.incoming) has += S.incoming[r];
            if (has <= 0) continue;
            const s = take(b.dx, b.dz); if (!s) break;
            this.assignBuilder(s, b); n++;
          }
          return n;
        },
        // finished goods straight to a consumer (or to storage when the workshop is full)
        cap => this.moveOutputs(take, idle, cap, true),
        // workshop inputs from storage
        cap => {
          let n = 0;
          for (const b of B) {
            if (!alive(b) || !b.built || !b.def.inp) continue;
            const R = this.rcp(b);
            for (const r in R.inp) {
              if (this.foodSpare && !this.foodSpare(r)) continue;          // voedsel: eerst het dorp
              let want = this.cap(b) - (b.input[r] || 0) - (b.incoming[r] || 0);
              while (want > 0 && n < cap && idle.length && this.avail(r) > 0) {
                const src = this.sourceFor(r, b.dx, b.dz); if (!src) break;
                const s = take(src.dx, src.dz); if (!s) break;
                this.startTransport(s, r, src, b); want--; n++;
              }
            }
          }
          return n;
        },
        // kazerne: wapens en trainingsuitrusting, daarna vrije dorpelingen als rekruut (js/military.js)
        cap => this.dispatchBarracks ? this.dispatchBarracks(take, idle, cap) : 0,
        cap => this.dispatchRecruits ? this.dispatchRecruits(take, idle, cap) : 0,
        // markets
        cap => {
          let n = 0;
          for (const b of B) {
            if (!alive(b) || !b.built || !b.def.market) continue;
            // plek op de kraam: 6 voor de gekozen goederen, 4 apart voor overschot (zo verdringen ze elkaar nooit)
            let pending = 0, extra = 0;
            for (const L of [b.input, b.incoming]) for (const r in L) if (b.sell[r]) pending += L[r]; else extra += L[r];
            // om de beurt, het meeste overschot (in goud) eerst: anders houdt één goed vooraan de kraam altijd bezet
            const surplus = r => b.sell[r] && (!this.foodSpare || this.foodSpare(r, b)) ? Math.max(0, this.avail(r) - b.keep) * VE.RES[r].price : 0;
            const list = VE.RES_ORDER.map((r, i) => [r, surplus(r), i]).filter(e => e[1] > 0).sort((p, q) => q[1] - p[1] || p[2] - q[2]);
            for (let go = list.length > 0; go;) {
              go = false;
              for (const e of list) {
                const r = e[0]; if (pending >= 6 || n >= cap || !idle.length) break;
                if (!(surplus(r) > 0)) continue;
                const src = this.sourceFor(r, b.dx, b.dz, true); if (!src) continue;
                const s = take(src.dx, src.dz); if (!s) break;
                this.startTransport(s, r, src, b); pending++; n++; go = true;
              }
            }
            // opslag vol: het overschot van het basisgoed dat er het meest ligt (anders loopt alles vast)
            while (b.over !== false && extra < 4 && n < cap && idle.length) {
              const r = this.overflowGood(b); if (!r) break;
              const src = this.sourceFor(r, b.dx, b.dz); if (!src) break;
              const s = take(src.dx, src.dz); if (!s) break;
              this.startTransport(s, r, src, b); extra++; n++;
            }
          }
          return n;
        },
        // everything else into storage
        cap => this.moveOutputs(take, idle, cap, false)
      ];
      for (let pass = 0; pass < 2; pass++) {
        for (const st of steps) {
          if (!idle.length) return;
          st(pass === 0 ? Math.max(1, Math.ceil(idle.length * 0.5)) : 1e9);
        }
      }
    }
    /* volle opslag: welk basisgoed mag markt b verkopen? (VE.OVERFLOW; niet voor de AI, die handelt zelf) */
    overflowGood(b) {
      if (this.players[b.owner].isAI) return null;
      let depots = 0, space = 0;
      for (const d of this.buildings) if (d.alive && d.built && d.def.depot && d.owner === b.owner) { depots++; space += Math.max(0, this.storeFree(d) - Math.floor(this.storeCap(d) * VE.STORE_SPARE)); }
      if (!depots || space > VE.OVER_FREE * depots) return null;
      let best = null, bn = b.keep;
      for (const r of VE.OVERFLOW) { if (b.sell[r]) continue; const n = this.avail(r); if (n > bn) { bn = n; best = r; } }
      return best;
    }
    moveOutputs(take, idle, cap, consumerOnly) {
      let n = 0;
      // ligt dit goed nog op de startstapel, dan bedient die stapel de werkplaatsen en bouwplaatsen eerst
      const pile = this.buildings.find(b => b.alive && b.built && b.def.pile && b.owner === this.cur);
      const onPile = r => pile && (pile.store[r] || 0) - (pile.outRes[r] || 0) > 0;
      for (const b of this.buildings) {
        if (!b.alive || !b.built || b.store || b.unreach > this.time || b.owner !== this.cur) continue;
        for (const r in b.output) {
          while (b.output[r] - (b.outRes[r] || 0) > 0 && n < cap && idle.length) {
            let dst = onPile(r) ? null : this.findConsumer(r, b);
            if (!dst) {
              if (consumerOnly && !this.outFull(b)) break;
              dst = this.depotFor(r, b.dx, b.dz);          // alleen een Storehouse dat dit goed aanneemt en plek heeft
            }
            if (!dst) break;                                // geen plek: het blijft bij de producent liggen
            const s = take(b.dx, b.dz); if (!s) return n;
            this.startTransport(s, r, b, dst); n++;
          }
        }
      }
      // goederen die een Storehouse niet meer aanneemt (uitgevinkt): naar een Storehouse dat ze wel wil
      if (!consumerOnly) for (const b of this.buildings) {
        if (!b.alive || !b.built || !b.def.depot || b.unreach > this.time || b.owner !== this.cur) continue;
        for (const r in b.store) {
          if (b.accept[r]) continue;
          while (b.store[r] - (b.outRes[r] || 0) > 0 && n < cap && idle.length) {
            const dst = this.depotFor(r, b.dx, b.dz, b); if (!dst) break;
            const s = take(b.dx, b.dz); if (!s) return n;
            this.startTransport(s, r, b, dst); n++;
          }
        }
      }
      return n;
    }

    /* ---------- builders ---------- */
    assignBuilder(s, b) {
      b.builder = s; s.mode = 'build'; s.work = b; s.tool = 'hammer'; s.act = null; s.bstate = 'go';
      const ok = this.walkTo(s, b.doorK, K('atSite', b), b.dx + (this.rand() - 0.5) * 0.3, b.dz + 0.05);
      if (!ok) { b.builder = null; b.unreach = this.time + 6; s.mode = 'idle'; s.tool = null; }
    }
    k_atSite(s, b) { s.bstate = 'at'; s.wt = 1.1; s.rot = VE.M.atan2(b.cx - s.x, b.cz - s.z); }
    updateBuilder(s, dt) {
      const b = s.work, S = b && this.site(b);
      if (!S || b.builder !== s) { if (b && b.builder === s) b.builder = null; s.mode = 'idle'; s.tool = null; s.act = null; s.work = null; return; }
      if (s.bstate === 'at' && s.wt <= 0 && this.builderMeal && this.builderMeal(s, b)) return;
      if (s.bstate !== 'at') return;
      let has = 0; for (const r in S.delivered) has += S.delivered[r];
      if (has - S.used > 0) {
        s.act = 'hammer'; s.ap += dt; s.wt -= dt;
        if (Math.floor(s.ap / 0.45) !== s.actTick) {
          s.actTick = Math.floor(s.ap / 0.45); sfx('hammer', s.x, s.z);
          if (S !== b && s.actTick % 2 === 0) emit('dust', { x: s.x + VE.M.sin(s.rot) * 0.2, y: b.y + 0.05, z: s.z + VE.M.cos(s.rot) * 0.2, n: 2, small: true });
        }
        if (s.wt <= 0) {
          S.used++; s.wt = 1.1;
          if (S === b) {
            b.mesh.scale.y = 0.03 + 0.97 * (b.used / b.total); if (b.def.fence) this._fd = true;
            if (b.used >= b.total) this.complete(b);
          } else {
            this.upProgress(b);
            if (S.used >= S.total) this.finishUpgrade(b);
          }
        }
      } else {
        s.act = null;
        let inc = 0; for (const r in S.incoming) inc += S.incoming[r];
        if (inc === 0) {
          s.waitT = (s.waitT || 0) + dt;
          if (s.waitT > 3) { s.waitT = 0; b.builder = null; s.mode = 'idle'; s.tool = null; s.work = null; s.wt = 0.5; }
        } else s.waitT = 0;
      }
    }
    remainingCost(b) {
      const c = {}, S = this.site(b); if (!S) return c;
      const cost = this.siteCost(S, b);
      for (const r in cost) { const n = cost[r] - (S.delivered[r] || 0) - (S.incoming[r] || 0); if (n > 0) c[r] = n; }
      return c;
    }

    /* ---------- workers ---------- */
    assignWorker(s, b) {
      b.worker = s; s.mode = 'goWork'; s.work = b; s.role = b.def.worker; s.tool = b.def.tool || null;
      const ok = this.walkToB(s, b, K('atWork', b));
      if (!ok) { b.worker = null; b.unreach = this.time + 6; s.mode = 'idle'; s.role = 'carrier'; s.tool = null; s.work = null; }
    }
    k_atWork(s, b) {
      if (!b.alive || b.worker !== s) { this.freeWorker(s); return; }
      s.mode = 'work'; s.wstate = 'inside'; s.hidden = true; s.wt = 0.6; s.x = b.dx; s.z = b.dz;
    }
    freeWorker(s) {
      const b = s.work;
      if (s.meal && this.dropMeal) this.dropMeal(s);
      if (b && b.worker === s) b.worker = null;
      if (s.resv) {
        const f = s.resv; f.reserved = false; s.resv = null;
        if (f.prey && f.state === 'held') { f.state = 'alert'; f.t = 0.6; }   // dier: de jager laat los
        // half gemaaid of hok nog niet opgepakt: het veld staat er weer zoals voor het maaien
        if (f.mow || f.state === 'cut') { f.mow = 0; if (f.state === 'cut') f.state = 'grown'; if (!f.dead && this.nature.setFieldM) this.nature.setFieldM(f); }
      }
      s.mowField = null;
      this.clearHand(s);
      if (s.carry) this.addGoods(s.carry, s.cn || 1, s.x, s.z);
      s.carry = null; s.cn = 0; s.out = null; s.mode = 'idle'; s.role = 'carrier'; s.tool = null; s.act = null; s.work = null; s.hidden = false; s.path = null; s.cb = null; s.wstate = null; s.wt = 0.5;
      if (b) { s.x = b.dx; s.z = b.dz + 0.1; }
    }
    goAct(s, b, tk, fx, fz, face, act, time, done) {
      if (s.hidden) { s.x = b.dx; s.z = b.dz; }        // vanuit de hut: vertrek bij de deur
      s.hidden = false; s.wstate = 'walk'; s.act = null;
      return this.walkTo(s, tk, K('acting', b, act, time, face || null, done), fx, fz);
    }
    k_acting(s, b, act, time, face, done) {
      if (!b.alive || b.worker !== s) { this.freeWorker(s); return; }
      s.wstate = 'act'; s.act = act; s.ap = 0; s.actTick = 0; s.wt = time;
      if (face) s.rot = VE.M.atan2(face[0] - s.x, face[1] - s.z);
      s.onAct = done;
    }
    // goHome() en k_home(): js/handling.js
    produce(b, res, n) {
      b.output[res] = (b.output[res] || 0) + n; this.sd = true;
      this.stats.produced[res] = (this.stats.produced[res] || 0) + n;
      emit('float', { x: b.cx, y: b.y + 0.9, z: b.cz, text: '+' + n, icon: res });
    }
    earn(g, x, y, z) {
      this.gold += g; this.stats.goldEarned += g;
      emit('float', { x: x, y: y, z: z, text: '+' + g, icon: 'gold' });
      sfx('coin', x, z);
    }
    standPoint(b, x, z, d) {
      let vx = b.dx - x, vz = b.dz - z; const l = VE.M.hypot(vx, vz) || 1;
      return [x + vx / l * d, z + vz / l * d];
    }
    inRange(b, i, j, r) { const dx = i + 0.5 - b.cx, dz = j + 0.5 - b.cz; return dx * dx + dz * dz <= r * r; }
    tilesInRange(b, r) {
      const out = [];
      for (let j = Math.floor(b.cz - r); j <= Math.ceil(b.cz + r); j++) for (let i = Math.floor(b.cx - r); i <= Math.ceil(b.cx + r); i++) {
        if (!this.world.inb(i, j) || !this.inRange(b, i, j, r)) continue;
        out.push(j * N + i);
      }
      return out;
    }
    freeTile(k) {
      const w = this.world;
      return w.type[k] !== 1 && w.type[k] !== 2 && !w.bld[k] && !w.road[k] && !w.door[k] && !w.tree[k] && !w.rock[k] && !w.field[k];
    }
    /* plek voor een jonge boom: vrije grond; met paths ook op een licht spoor (niet op een echt pad of bij een deur) */
    plantTile(k, paths) {
      const w = this.world;
      if (this.freeTile(k)) return true;
      return !!paths && w.road[k] === 1 && w.type[k] !== 1 && w.type[k] !== 2 && !w.bld[k] && !w.door[k] && !w.tree[k] && !w.rock[k] && !w.field[k];
    }
    think(s, b) {
      const d = b.def, w = this.world;
      s.tool = d.tool || null;
      if (d.gather) {
        if (d.gather !== 'plant' && this.outFull(b)) { b.status = this.fullStatus(b, d.out); s.wt = 1; return; }
        const gm = this.gatherMult(b);
        if (d.gather === 'tree') {
          // houthakken: boom zoeken -> omhakken -> omvallen -> kroon eraf en in stukken hakken -> stammen
          // één voor één oppakken, naar de hut dragen en op de stapel leggen (pas dan in de lokale voorraad)
          const L = b.lumber;
          if (L && L.pieces && L.pieces.length) { this.carryLog(s, b, L); return; }
          if (L && L.tree && !L.tree.dead) { if (!L.tree.landed) { s.wt = 0.3; return; } this.buckLog(s, b, L); return; }
          if (L) b.lumber = null;
          if (this.outFull(b, 2)) { b.status = this.fullStatus(b, d.out); s.wt = 1; return; }   // een boom levert 2 stammen
          let best = null, bd = 1e9, cut = false;
          for (const t of this.nature.trees) {
            if (t.dead || t.falling || t.reserved || t.growth < 1) continue;
            const dd = VE.M.sq(t.x - b.cx) + VE.M.sq(t.z - b.cz);
            if (!(dd < d.radius * d.radius && dd < bd)) continue;
            if (t.nr > this.time) { cut = true; continue; }                // pas nog onbereikbaar: eerst een andere boom
            bd = dd; best = t;
          }
          if (!best) { b.status = cut ? 'Cannot reach the trees' : 'No mature trees in range'; s.wt = 3; return; }
          const t = best; t.reserved = true; s.resv = t; b.status = 'Felling a tree';
          const sp = this.standPoint(b, t.x, t.z, 0.3);
          const ok = this.goAct(s, b, t.k, sp[0], sp[1], [t.x, t.z], 'chop', d.time / gm, K('felled', b, t));
          if (!ok) { t.reserved = false; t.nr = this.time + 60; s.resv = null; s.hidden = true; s.wstate = 'inside'; s.wt = 0.5; b.status = 'Looking for another tree'; }
        } else if (d.gather === 'plant') {
          let cnt = 0;
          for (const t of this.nature.trees) if (!t.dead && t.growth < 1 && VE.M.sq(t.x - b.cx) + VE.M.sq(t.z - b.cz) < d.radius * d.radius) cnt++;
          if (cnt >= 12) { b.status = 'Young trees are growing'; s.wt = 3; return; }
          const soil = (r, paths) => this.tilesInRange(b, r).filter(k => this.plantTile(k, paths) && w.tileH(k % N, (k / N) | 0) > 0.15 && VE.M.hypot((k % N) + 0.5 - b.cx, ((k / N) | 0) + 0.5 - b.cz) > 1.6);
          // druk dorp: alles platgelopen. Dan ook op een licht spoor (bomen houden niemand tegen), of iets verder weg
          let cand = soil(d.radius, false);
          if (!cand.length) cand = soil(d.radius, true);
          if (!cand.length) cand = soil(d.radius + 2, true);
          if (!cand.length) { b.status = 'No free soil to plant'; s.wt = 4; return; }
          const k = cand[Math.floor(this.rand() * cand.length)];
          const i = k % N, j = (k / N) | 0;
          b.status = 'Planting trees';
          const ok = this.goAct(s, b, k, i + 0.5 + 0.25, j + 0.5 + 0.2, [i + 0.5, j + 0.5], 'dig', d.time / gm, K('planted', b, k));
          if (!ok) { s.hidden = true; s.wstate = 'inside'; s.wt = 3; }
        } else if (d.gather === 'rock') {
          let best = null, bd = 1e9, cut = false;
          for (const r of this.nature.rocks) {
            if (r.dead || r.reserved) continue;
            if (r.nr > this.time) { if (VE.M.sq(r.x - b.cx) + VE.M.sq(r.z - b.cz) < d.radius * d.radius) cut = true; continue; }   // pas nog onbereikbaar
            // boulders are solid: only pick one with a free tile beside it (inner boulders of a cluster come later)
            const ri = r.k % N, rj = (r.k / N) | 0;
            let open = false;
            for (const dd of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = ri + dd[0], c = rj + dd[1]; if (w.inb(a, c) && w.walkable(c * N + a)) { open = true; break; } }
            if (!open) continue;
            const dd = VE.M.sq(r.x - b.cx) + VE.M.sq(r.z - b.cz);
            if (dd < d.radius * d.radius && dd < bd) { bd = dd; best = r; }
          }
          if (!best) { b.status = cut ? 'Cannot reach the stone' : 'No stone in range'; s.wt = 3; return; }
          const r = best; r.reserved = true; s.resv = r; b.status = 'Cutting stone';
          // stand at the edge of the boulder, on its open side nearest to the quarry
          let sp = this.standPoint(b, r.x, r.z, 0.36), sd = 1e9;
          { const ri = r.k % N, rj = (r.k / N) | 0;
            for (const dd of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
              const a = ri + dd[0], c = rj + dd[1];
              if (!w.inb(a, c) || !w.walkable(c * N + a)) continue;
              const q = VE.M.sq(a + 0.5 - b.dx) + VE.M.sq(c + 0.5 - b.dz);
              if (q < sd) { sd = q; sp = [ri + 0.5 + dd[0] * 0.46, rj + 0.5 + dd[1] * 0.46]; }
            } }
          const ok = this.goAct(s, b, r.k, sp[0], sp[1], [r.x, r.z], 'pick', d.time / gm, K('mined', b, r));
          if (ok) this.standAtRock(s, r);
          if (!ok) { r.reserved = false; r.nr = this.time + 60; s.resv = null; s.hidden = true; s.wstate = 'inside'; s.wt = 0.5; b.status = 'Looking for another boulder'; }
        } else if (d.gather === 'field') {
          b.fields = b.fields.filter(f => !f.dead);
          let f = b.fields.find(x => x.state === 'grown' && !x.reserved);
          let act = 'harvest';
          if (!f) { f = b.fields.find(x => x.state === 'empty' && !x.reserved); act = 'sow'; }
          let newK = -1;
          if (!f && b.fields.length < d.maxFields + 2 * (b.level - 1)) {
            const cand = this.tilesInRange(b, d.radius + (b.level - 1) * 0.5).filter(k => this.freeTile(k) && w.owned[k] === b.owner + 1 && w.type[k] === 0 && w.slope(k % N, (k / N) | 0) < 0.5);
            if (cand.length) {
              cand.sort((a, c) => VE.M.sq((a % N) + 0.5 - b.cx) + VE.M.sq(((a / N) | 0) + 0.5 - b.cz) - (VE.M.sq((c % N) + 0.5 - b.cx) + VE.M.sq(((c / N) | 0) + 0.5 - b.cz)));
              newK = cand[0]; act = 'sow';
            }
          }
          if (!f && newK < 0) { b.status = b.fields.length ? 'Crops are growing' : 'No free farmland nearby'; s.wt = 2; return; }
          const k = f ? f.k : newK, i = k % N, j = (k / N) | 0;
          if (f) f.reserved = true;
          s.resv = f || null;
          b.status = act === 'harvest' ? 'Harvesting' : 'Sowing';
          // graan: eerst de grond schoffelen (een nieuwe akker verschijnt dan als omgewerkte grond), daarna zaaien
          const hoeFirst = act === 'sow' && d.fieldKind === 0;
          s.tool = act === 'harvest' ? d.tool : hoeFirst ? 'hoe' : null;
          if (hoeFirst) b.status = 'Hoeing the soil';
          // Graan: maaien met de zeis (60% van de tijd), dan de schoven tot een hok zetten en binden
          // (40%), daarna neemt de boer een schoof mee naar de boerderij. Totale tijd blijft d.time.
          const grain = act === 'harvest' && d.fieldKind === 0;
          const tAct = (act === 'harvest' ? d.time * (grain ? 0.6 : 1) : 1.8) / gm;
          if (grain) s.mowField = f;
          const ok = this.goAct(s, b, k, i + 0.5 + (this.rand() - 0.5) * 0.4, j + 0.5 + 0.3, [i + 0.5, j + 0.5],
            hoeFirst ? 'hoe' : act, hoeFirst ? 1.3 / gm : tAct, K(hoeFirst ? 'hoed' : 'sowDone', b, f || null, k, act, grain));
          if (!ok) { if (f) f.reserved = false; s.resv = null; s.hidden = true; s.wstate = 'inside'; s.wt = 3; }
        } else if (d.gather === 'fish') {
          const spots = [];
          for (const k of this.tilesInRange(b, d.radius)) {
            if (!w.walkable(k)) continue;
            const i = k % N, j = (k / N) | 0;
            for (const dd of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
              const a = i + dd[0], c = j + dd[1];
              if (w.inb(a, c) && w.type[c * N + a] === 1) { spots.push({ k: k, i: i, j: j, wx: a + 0.5, wz: c + 0.5, d: VE.M.sq(i - b.cx) + VE.M.sq(j - b.cz) }); break; }
            }
          }
          if (!spots.length) { b.status = 'No water in range'; s.wt = 4; return; }
          spots.sort((a, c) => a.d - c.d);
          const sp = spots[Math.floor(this.rand() * Math.min(6, spots.length))];
          const fx = VE.lerp(sp.i + 0.5, sp.wx, 0.42), fz = VE.lerp(sp.j + 0.5, sp.wz, 0.42);
          b.status = 'Fishing';
          // vangst of niet staat bij het uitwerpen al vast (zelfde kans): zo kan het beeld de beet en het binnenhalen
          // tonen vóór k_fished. s.fhit is alleen voor de weergave (js/fishing.js).
          const hit = this.rand() < 0.85;
          s.fhit = hit;
          const ok = this.goAct(s, b, sp.k, fx, fz, [sp.wx, sp.wz], 'fish', d.time / gm, K('fished', b, fx, fz, sp.wx, sp.wz, hit));
          if (!ok) { s.hidden = true; s.wstate = 'inside'; s.wt = 3; }
        }
      }
      if (d.gather === 'ore') this.thinkMine(s, b, d);
      else if (d.gather === 'hunt') this.thinkHunt(s, b, d);
      // indoor workers just stay inside; the building does the work
      if (!d.gather) { s.wt = 0.5; }
    }
    /* ---- vervolgen van de werkers (aangeroepen via runK, met de dorpeling als eerste argument) ---- */
    k_felled(s, b, t) {
      const w = this.world;
      if (t.dead || t.falling) { s.resv = null; t.reserved = false; this.goHome(s, b, null); return; }
      // de boom valt weg van de houthakker, op een vrije plek
      this.nature.fellTree(t, this.nature.fallDir(t, s.x, s.z));
      // valgeluid: kraken, zwiepen en de klap precies op het moment dat de kroon de grond raakt (in echte seconden)
      emit('sfx', { n: 'fall', x: t.x, z: t.z, sc: t.sc, at: VE.fallImpactTime(t.fallMax) / (this.speed || 1) });
      emit('leaves', { x: t.x, y: w.heightAt(t.x, t.z) + 0.6, z: t.z });
      b.lumber = { tree: t, pieces: [], cut: 0 };
      b.status = 'Timber!';
      this.stats.felled = (this.stats.felled || 0) + 1;
      s.act = null; s.tool = 'axe';
      this.k_waitFall(s, b, t);
    }
    /* wachten (bijl in de hand) tot de boom stil ligt */
    k_waitFall(s, b, t) {
      if (!b.alive || b.worker !== s) { this.freeWorker(s); return; }
      if (!t.landed && !t.dead) { s.wstate = 'act'; s.act = null; s.wt = 0.15; s.onAct = K('waitFall', b, t); return; }
      this.buckLog(s, b, b.lumber);
    }
    k_planted(s, b, k) {
      const w = this.world, i = k % N, j = (k / N) | 0;
      if (this.plantTile(k, true)) { this.nature.addTree(i, j, w.mount[k] > 0.15 ? 1 : (this.rand() < 0.25 ? 2 : 0), 0.04, this.rand); w.clearDeco(k); sfx('plant', i, j); }
      this.goHome(s, b, null);
    }
    /* de stenen liggen niet midden op hun tegel (js/rocks.js): het laatste punt van de route wordt een plek naast de
       hoofdsteen, aan de kant waar hij aankomt, met zijn gezicht ernaartoe. De route zelf blijft gelijk. */
    standAtRock(s, r) {
      const p = s.path, n = p.length, w = this.world, ri = r.k % N, rj = (r.k / N) | 0;
      let ek = n > 1 ? this.tileOf(p[n - 2][0], p[n - 2][1]) : this.tileOf(s.x, s.z);
      if (Math.abs(ek % N - ri) + Math.abs(((ek / N) | 0) - rj) !== 1) {        // schuin aangekomen: de vrije zijkant die daar het dichtst bij is
        let bd = 1e9; const ei = ek % N, ej = (ek / N) | 0;
        for (const dd of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = ri + dd[0], c = rj + dd[1], q = VE.M.sq(a - ei) + VE.M.sq(c - ej); if (w.inb(a, c) && w.walkable(c * N + a) && q < bd) { bd = q; ek = c * N + a; } }
      }
      const at = VE.rockStand(w, r, ek);
      p[n - 1] = [at[0], at[1]]; s.cb.a[3] = [at[2], at[3]];
    }
    k_mined(s, b, r) {
      const w = this.world;
      s.resv = null; r.reserved = false;
      if (r.dead) { this.goHome(s, b, null); return; }
      const c = VE.rockMid(w, r);
      this.nature.mineRock(r);
      emit('dust', { x: c[0], y: w.heightAt(c[0], c[1]) + 0.2, z: c[1], n: 5, stone: true });
      this.grab(s, b, 'stone', 1, K('produce', b, 'stone', 1));
    }
    /* akker geschoffeld: een nieuwe akker ligt er nu; zaaien */
    k_hoed(s, b, f, k, act, grain) {
      const d = b.def, gm = this.gatherMult(b), i = k % N, j = (k / N) | 0;
      if (!b.alive || b.worker !== s) { this.freeWorker(s); return; }
      if (!f && this.freeTile(k)) {
        const nf = this.nature.addField(i, j, d.fieldKind, b);
        if (nf) { nf.state = 'empty'; nf.growth = 0; nf.reserved = true; s.resv = nf; this.nature.setFieldM(nf); b.fields.push(nf); }
      }
      b.status = 'Sowing';
      s.wstate = 'act'; s.act = 'sow'; s.tool = null; s.ap = 0; s.actTick = 0; s.wt = 1.1 / gm; s.onAct = K('sowDone', b, f, k, act, grain);
    }
    k_sowDone(s, b, f, k, act, grain) {
      const d = b.def, res = d.out, gm = this.gatherMult(b), i = k % N, j = (k / N) | 0;
      s.mowField = null;
      if (act === 'harvest' && grain && !f.dead && b.alive && b.worker === s) {
        // gemaaid: hok van schoven op het stoppelveld; de boer bindt en pakt een schoof op
        f.mow = 0; f.state = 'cut'; this.nature.setFieldM(f);
        s.wstate = 'act'; s.act = 'sow'; s.ap = 0; s.actTick = 0; s.wt = d.time * 0.4 / gm; s.tool = null;
        s.onAct = K('bound', b, f);
        return;
      }
      s.resv = null; if (f) { f.reserved = false; f.mow = 0; }
      if (act === 'harvest') {
        if (f.dead) { this.goHome(s, b, null); return; }
        f.state = 'empty'; f.growth = 0; this.nature.setFieldM(f);
        this.grab(s, b, res, 1, K('produce', b, res, 1));
      } else {
        if (f && !f.dead) { f.state = 'growing'; f.growth = 0; this.nature.setFieldM(f); }
        else if (!f && this.freeTile(k)) { const nf = this.nature.addField(i, j, d.fieldKind, b); if (nf) b.fields.push(nf); }
        else if (!f && this.world.field[k] && this.world.field[k].owner === b) {   // tijdens het schoffelen aangelegd
          const nf = this.world.field[k]; nf.reserved = false; if (s.resv === nf) s.resv = null;
          nf.state = 'growing'; nf.growth = 0; this.nature.setFieldM(nf);
        }
        this.goHome(s, b, null);
      }
    }
    k_bound(s, b, f) {
      s.resv = null; f.reserved = false;
      if (!f.dead) { f.state = 'empty'; f.growth = 0; this.nature.setFieldM(f); }
      this.grab(s, b, b.def.out, 1, K('produce', b, b.def.out, 1));
    }
    k_fished(s, b, fx, fz, wx, wz, hit) {
      // de plons en de vis aan de lijn tekent js/fishing.js; zonder die weergave een plons bij de oever
      emit('fished', { x: VE.lerp(fx, wx, 0.9), z: VE.lerp(fz, wz, 0.9), hit: hit !== false, s: s });
      if (hit === undefined) hit = this.rand() < 0.85;           // visbeurt uit een oudere save (zonder vooraf bepaalde vangst)
      s.fhit = undefined;
      if (hit) this.goHome(s, b, 'fish', K('produce', b, 'fish', 1));
      else this.goHome(s, b, null);
    }
    /* thuis afgeleverd: in de lokale voorraad (stop: het gebouw werkt niet meer, bijv. zwavelmijn) */
    k_produce(s, b, res, n, stop) { if (stop) b.working = false; this.produce(b, res, n); }
    /* houthakker: de omgevallen boom in stukken hakken (eerst de kroon eraf, dan de stam doormidden) */
    buckLog(s, b, L) {
      if (!L.long) this.cutLog(s, b, L, 1.02, K('buckCrown', b));    // bij de kroon: kroon eraf, de stam blijft liggen
      else this.cutLog(s, b, L, 0.5, K('buckMid', b));
    }
    cutLog(s, b, L, f, then) {
      const gm = this.gatherMult(b), t = L.tree || L.long;
      const dir = t.fallDir || t.dir || [0, 1], len = t.trunkLen || t.len || 0.5;
      const side = [dir[1], -dir[0]];
      const c = [t.x + dir[0] * len * f, t.z + dir[1] * len * f], sx = c[0] + side[0] * 0.2, sz = c[1] + side[1] * 0.2;
      const tk = this.tileOf(sx, sz);
      b.status = 'Cutting the tree into logs';
      const ok = this.goAct(s, b, tk, sx, sz, c, 'chop', b.def.buck / 2 / gm, then);
      if (!ok) { // onbereikbaar: de stammen toch opleveren (niets kwijt), het hout ligt dan bij de hut
        if (L.tree && !L.tree.dead) this.nature.removeTree(L.tree);
        if (L.long) this.nature.removeLog(L.long);
        for (const p of L.pieces) this.nature.removeLog(p);
        b.lumber = null; s.resv = null;
        this.goHome(s, b, 'log', K('produce', b, 'log', 2), 2);
      }
    }
    k_buckCrown(s, b) {
      const L = b.lumber; if (!L || !L.tree) { this.goHome(s, b, null); return; }
      s.resv = null;
      L.cutFrom = { x: L.tree.x, z: L.tree.z, fallDir: L.tree.fallDir, trunkLen: L.tree.trunkLen };
      L.long = this.nature.buckTree(L.tree);
      L.tree = null;
      // in het midden: twee losse stammen (zelfde plek als de boom lag)
      const C = L.cutFrom, gm = this.gatherMult(b), dir = C.fallDir || [0, 1], len = C.trunkLen || 0.5, side = [dir[1], -dir[0]];
      const c = [C.x + dir[0] * len * 0.5, C.z + dir[1] * len * 0.5], sx = c[0] + side[0] * 0.2, sz = c[1] + side[1] * 0.2;
      b.status = 'Cutting the tree into logs';
      const ok = this.goAct(s, b, this.tileOf(sx, sz), sx, sz, c, 'chop', b.def.buck / 2 / gm, K('buckMid', b));
      if (!ok) { if (L.long) this.nature.removeLog(L.long); L.long = null; b.lumber = null; this.goHome(s, b, 'log', K('produce', b, 'log', 2), 2); }
    }
    k_buckMid(s, b) {
      const L = b.lumber; if (!L || !L.long) { this.goHome(s, b, null); return; }
      L.pieces = this.nature.splitLog(L.long); L.long = null;
      this.carryLog(s, b, L);
    }
    /* houthakker: een gehakte stam oppakken en naar de hut dragen; op de stapel = in de lokale voorraad */
    carryLog(s, b, L) {
      if (!L.pieces.length) { b.lumber = null; this.goHome(s, b, null); return; }
      if (this.outFull(b)) { b.status = this.fullStatus(b, 'log'); if (!s.hidden) this.goHome(s, b, null); else s.wt = 1; return; }
      const p = L.pieces[0], side = [p.dir[1], -p.dir[0]];
      const sx = p.x + side[0] * 0.16, sz = p.z + side[1] * 0.16;
      b.status = 'Carrying logs home';
      const ok = this.goAct(s, b, this.tileOf(sx, sz), sx, sz, [p.x, p.z], null, 0, K('pickLog', b));
      if (!ok) { this.k_gripLog(s, b); this.goHome(s, b, 'log', K('produce', b, 'log', 1)); }
    }
    /* naast de stam: door de knieën en optillen (js/handling.js); de stam ligt er tot de handen hem pakken */
    k_pickLog(s, b) {
      const L = b.lumber, p = L && L.pieces[0];
      if (!p) { this.goHome(s, b, null); return; }
      s.tool = null; s.wstate = 'walk';
      this.startHand(s, 'up', 'log', p, { log: p, on: K('gripLog', b), then: K('carryHome', b, 'log', K('produce', b, 'log', 1)) });
    }
    k_gripLog(s, b) {
      const L = b.lumber;
      if (L && L.pieces.length) { this.nature.removeLog(L.pieces[0]); L.pieces.shift(); if (!L.pieces.length) b.lumber = null; }
    }
    /* weggevallen werk van een houthakker (sloop, werker weg): liggende boom en stammen opruimen, hout niet kwijt */
    dropLumber(b) {
      const L = b.lumber; if (!L) return 0;
      let n = 0;
      if (L.tree && !L.tree.dead) { L.tree.reserved = false; this.nature.removeTree(L.tree); n += 2; }
      if (L.long) { this.nature.removeLog(L.long); n += 2; }
      for (const p of L.pieces || []) { this.nature.removeLog(p); n++; }
      b.lumber = null;
      return n;
    }

    /* mijnwerker: loopt naar de ertsader naast de mijn, hakt een brok los en brengt die naar de mijn */
    thinkMine(s, b, d) {
      const w = this.world, M = VE.Mining, gm = this.gatherMult(b);
      // vorige ronde afronden: het losgehakte brok komt boven (karretje)
      if (b.dig) {
        const dep = b.dig; b.dig = null; dep.reserved = false;
        if (dep.amount > 0) { M.take(w, dep); this.produce(b, d.out, 1); }
      }
      if (b.thin) { b.thin = false; this.produce(b, d.out, 1); }          // brok uit een dunne ader (ader zelf is op)
      b.working = false;
      if (this.outFull(b)) { b.status = this.fullStatus(b, d.out); s.wt = 1; return; }
      const r = d.radius + (b.level - 1) * 0.5;
      if (d.surface) return this.thinkSurfaceMine(s, b, d, r, gm);
      const dep = M && M.pick(w, b.cx, b.cz, d.ore, r);
      if (!dep) {
        const empty = !(M && M.near(w, b.cx, b.cz, d.ore, r));
        b.status = d.ore === 5 ? 'No solid rock in reach' : empty ? 'The ' + VE.ORES[d.ore].name + ' below this mine is used up' : 'Waiting for a free tunnel';
        if (empty && d.ore !== 5 && !b.emptyTold) { b.emptyTold = true; if (b.mined && b.owner === this.me) emit('toast', { text: '⛏️ ' + b.def.name + ': the ' + VE.ORES[d.ore].name + ' is used up. It digs on slowly, a new mine gives more.' }); }
        if (empty && d.ore !== 5) {                                       // nooit helemaal droog: langzaam verder (VE.THIN_VEIN)
          b.status += ': scraping thin veins (slow)'; b.thin = true; b.working = true;
          s.hidden = true; s.wstate = 'inside'; s.wt = d.time * VE.THIN_VEIN / gm; return;
        }
        s.wt = 4; return;
      }
      // ondergronds hakken: de mijnwerker blijft binnen, het karretje rijdt
      dep.reserved = true; b.dig = dep; b.working = true; b.emptyTold = false; b.mined = true;
      b.status = 'Mining ' + VE.RES[d.out].name.toLowerCase() + ' underground';
      s.hidden = true; s.wstate = 'inside'; s.wt = d.time / gm;
    }
    /* zwavelmijn: de mijnwerker loopt naar een afzetting op de helling, hakt de kristallen los en draagt ze terug */
    thinkSurfaceMine(s, b, d, r, gm) {
      const w = this.world, M = VE.Mining;
      const dep = M && M.pick(w, b.cx, b.cz, d.ore, r);
      if (!dep) {
        const any = (w.deposits || []).some(q => q.type === d.ore && VE.M.sq(q.x - b.cx) + VE.M.sq(q.z - b.cz) <= r * r);
        b.status = any ? 'The vents are empty: waiting for new sulfur' : 'No sulfur in range';
        s.wt = 4; return;
      }
      dep.reserved = true; s.resv = dep; b.working = true; b.status = 'Digging sulfur';
      // naast de afzetting staan, aan de kant van de mijn
      const ang = VE.M.atan2(b.dz - dep.z, b.dx - dep.x), fx = dep.x + VE.M.cos(ang) * 0.32, fz = dep.z + VE.M.sin(ang) * 0.32;
      const ok = this.goAct(s, b, dep.k, fx, fz, [dep.x, dep.z], 'pick', d.time / gm, K('dugSulfur', b, dep));
      if (!ok) { dep.reserved = false; s.resv = null; b.working = false; b.status = 'Cannot reach the sulfur'; s.hidden = true; s.wstate = 'inside'; s.wt = 3; }
    }
    k_dugSulfur(s, b, dep) {
      const w = this.world, d = b.def;
      s.resv = null; dep.reserved = false;
      if (dep.amount <= 0) { b.working = false; this.goHome(s, b, null); return; }
      VE.Mining.take(w, dep);
      emit('dust', { x: dep.x, y: w.heightAt(dep.x, dep.z) + 0.12, z: dep.z, n: 4, color: 0xf2d73a });
      this.grab(s, b, d.out, 1, K('produce', b, d.out, 1, true));
    }
    /* jager: sluipt naar een dier, gooit een net; lukt het, dan brengt hij het vlees thuis */
    thinkHunt(s, b, d) {
      const wl = this.wild;
      if (!wl) { b.status = 'No game in range'; s.wt = 4; return; }
      if (this.outFull(b)) { b.status = this.fullStatus(b, d.out); s.wt = 1; return; }
      const r = d.radius + (b.level - 1);
      const a = wl.findPrey(b.cx, b.cz, r);
      if (!a) { b.status = wl.anyGameNear(b.cx, b.cz, r) ? 'Letting the game recover' : 'No game in range'; s.wt = 4; return; }
      const SP = a.sp;
      if (this.outFull(b, SP.meat)) { b.status = this.fullStatus(b, d.out); s.wt = 1; return; }   // de vangst moet erbij passen
      const st = wl.stalkPoint(a, b);
      if (!st) { s.wt = 2; return; }
      a.reserved = true; s.resv = a; b.status = 'Stalking a ' + SP.name.toLowerCase();
      s.hidden = false; s.x = b.dx; s.z = b.dz; s.wstate = 'walk'; s.act = null;
      const ok = this.walkTo(s, st.k, K('stalked', b, a), st.x, st.z);
      if (!ok) { a.reserved = false; s.resv = null; s.hidden = true; s.wstate = 'inside'; s.wt = 3; b.status = 'Cannot reach the game'; }
    }
    k_stalked(s, b, a) {
      const wl = this.wild, SP = a.sp, d = b.def, gm = this.gatherMult(b);
      if (!b.alive || b.worker !== s) { this.freeWorker(s); return; }
      const dist = VE.M.hypot(a.x - s.x, a.z - s.z);
      if (a.dead || a.state === 'flee' || dist > 2.6) {          // weggesprongen voor de jager er was
        if (s.resv === a) { a.reserved = false; s.resv = null; }
        b.status = 'The ' + SP.name.toLowerCase() + ' got away';
        this.goHome(s, b, null); return;
      }
      wl.hold(a, s);
      s.wstate = 'act'; s.act = 'hunt'; s.ap = 0; s.actTick = 0; s.wt = d.time * SP.effort / gm;
      s.rot = VE.M.atan2(a.x - s.x, a.z - s.z);
      s.onAct = K('netThrown', b, a);
    }
    k_netThrown(s, b, a) {
      const wl = this.wild, SP = a.sp;
      if (s.resv === a) s.resv = null;
      a.reserved = false;
      if (a.dead) { this.goHome(s, b, null); return; }
      if (this.rand() < SP.catch * (1 + 0.1 * (b.level - 1))) {
        wl.caught(a);
        sfx('plant', a.x, a.z);
        s.weapon = null;
        this.grabFar(s, b, 'meat', SP.meat, K('produce', b, 'meat', SP.meat), a.x, a.z);
      } else {
        wl.scare(a, s.x, s.z);
        b.status = 'The ' + SP.name.toLowerCase() + ' escaped the net';
        this.goHome(s, b, null);
      }
    }
    updateWorker(s, dt) {
      const b = s.work;
      if (!b || !b.alive) { this.freeWorker(s); return; }
      if (s.wstate === 'eat') { this.updateMeal(s, dt); return; }
      if (s.wstate === 'inside') { s.wt -= dt; if (s.wt <= 0 && !(this.workerMeal && this.workerMeal(s, b))) this.think(s, b); }
      else if (s.wstate === 'act') {
        s.wt -= dt; s.ap += dt;
        // maaien: het graan zakt mee weg met de voortgang
        if (s.mowField && s.act === 'harvest') {
          const f = s.mowField, p = VE.clamp(s.ap / (s.ap + Math.max(0.001, s.wt)), 0, 1);
          if (!f.dead && Math.abs((f.mow || 0) - p) > 0.04) { f.mow = p; this.nature.setFieldM(f); }
        }
        const per = s.act === 'chop' ? 0.75 : s.act === 'pick' ? 0.6 : s.act === 'hoe' ? 0.65 : 0.9;
        const tick = Math.floor(s.ap / per);
        if (tick !== s.actTick) {
          s.actTick = tick;
          if (s.act === 'chop') { sfx('chop', s.x, s.z); emit('chips', { x: s.x + VE.M.sin(s.rot) * 0.2, y: s.y + 0.1, z: s.z + VE.M.cos(s.rot) * 0.2 }); }
          else if (s.act === 'pick') sfx('pick', s.x, s.z);
          else if (s.act === 'hoe') { sfx('plant', s.x, s.z); emit('dust', { x: s.x + VE.M.sin(s.rot) * 0.22, y: s.y + 0.02, z: s.z + VE.M.cos(s.rot) * 0.22, n: 3, small: true }); }   // kluitjes aarde
        }
        if (s.wt <= 0) { s.act = null; const f = s.onAct; s.onAct = null; if (f) this.runK(s, f); }
      }
    }
    /* waarom ligt er niets op de kraam? (uitleg in het paneel) */
    marketWait(b) {
      let food = false;
      for (const r of VE.RES_ORDER) {
        if (!b.sell[r] || this.avail(r) <= 0) continue;
        if (this.foodSpare && !this.foodSpare(r, b)) { food = true; continue; }
        if (this.avail(r) > b.keep) return 'Waiting for carriers';
      }
      return food ? 'All food is kept for your settlers: tick other goods to sell' : 'Nothing to sell yet: tick more goods below';
    }
    updateBuilding(b, dt) {
      const d = b.def;
      for (const a of b.anims) {
        if (a.kind === 'sails') { a.speed = VE.lerp(a.speed || 0, b.working ? 1.6 : 0.15, dt * 0.8); a.mesh.rotation.z -= a.speed * dt; }
        else if (a.kind === 'saw') { if (b.working) a.mesh.rotation.z -= dt * 14; }
        else if (a.kind === 'flag') { a.ph += dt * 2.2; a.mesh.rotation.y = VE.M.sin(a.ph) * 0.35 + VE.M.sin(a.ph * 2.3) * 0.12; }
        else if (VE.animPart) VE.animPart(this, b, a, dt);         // mijnkarretje, katrol, blaasbalg, gloed (js/mining.js)
      }
      if (!b.built) return;
      // smoke
      if (b.chimneys.length) {
        b.smokeT = (b.smokeT || Math.random()) - dt;
        if (b.smokeT <= 0) {
          // woonhuizen en opslag: dun en rustig; werkplaatsen: alleen bij werk (meer als ze echt produceren);
          // smelterij: dik en donker tijdens het smelten, anders een dun pluimpje
          let kind = null, every = 2.5;
          if (d.recipes) { kind = b.working ? 'heavy' : 'smoulder'; every = b.working ? 0.16 : 1.6; }
          else if (d.storage || d.housing || d.barracks) { kind = 'home'; every = 0.75; }   // kazerne: slaapzaal, rustige rook
          else if (b.working) { kind = 'work'; every = 0.32; }
          else if (b.worker && b.worker.hidden) { kind = 'work'; every = 1.1; }
          b.smokeT = every * (0.85 + Math.random() * 0.3);
          if (kind) for (const c of b.chimneys) emit('smoke', { x: b.cx + c[0], y: b.y + c[1], z: b.cz + c[2], kind: kind });
        }
      }
      const s = b.worker;
      const present = s && s.mode === 'work' && s.wstate === 'inside';
      if (d.market) {
        if (!present) { b.status = s ? 'Merchant is on the way' : 'Needs a merchant'; return; }
        let total = 0; for (const r in b.input) total += b.input[r];
        if (!total) { b.status = this.marketWait(b); b.working = false; return; }
        b.working = true; b.status = 'Trading';
        b.wt -= dt * this.lvlMult(b) * (this.workEff ? this.workEff(b) : 1);
        if (b.wt <= 0) {
          b.wt = total > 6 ? 1.4 : 2.4;                                    // volle kraam (overschot): vlotter verkopen
          const keys = VE.RES_ORDER.filter(r => b.input[r] > 0);
          const r = keys[b.sellIdx++ % keys.length];
          b.input[r]--;
          this.earn(Math.round(VE.RES[r].price * this.tradeMult()), b.cx, b.y + 1, b.cz);
        }
        return;
      }
      if (d.barracks) { if (b.auto && b.auto.on) { b.autoT = (b.autoT || 0) - dt; if (b.autoT <= 0) { b.autoT = 1; this.autoTrain(b); } } b.stT = (b.stT || 0) - dt; if (b.stT <= 0) { b.stT = 0.5; b.status = this.barracksStatus(b); } b.working = !!(b.queue && b.queue.some(e => e.st === 'train')); return; }
      if (d.draw) { this.updateWell(b, s, present, dt); return; }
      if (!d.inp) return;
      // werker weg (onderweg, aan het eten): de lopende partij wacht en gaat verder als hij terug is (niets kwijt)
      if (!present) { b.status = s ? (s.meal || s.wstate === 'eat' ? 'Worker is having a meal' : 'Worker is on the way') : 'Needs a worker'; return; }
      if (this.tooHungry && this.tooHungry(s)) { b.status = 'Too hungry to work: needs food'; return; }
      if (d.pigs) { this.updatePigs(b, dt); return; }
      if (d.recipes) this.smithAtOven(b, s, dt);
      const R = this.rcp(b);
      if (!b.working) {
        let ok = true; for (const r in R.inp) if ((b.input[r] || 0) < R.inp[r]) ok = false;
        if (!ok) { b.status = 'Waiting for ' + Object.keys(R.inp).filter(r => (b.input[r] || 0) < R.inp[r]).map(r => VE.RES[r].name.toLowerCase()).join(' & '); return; }
        if (R.out) { let k = 0; for (const r in R.out) k += R.out[r]; if (this.outFull(b, k)) { b.status = this.fullStatus(b, Object.keys(R.out)[0]); return; } }
        for (const r in R.inp) b.input[r] -= R.inp[r];
        b.working = true; b.wt = R.time; b.wt0 = R.time; b.batch = b.recipe || null; b.status = d.forge ? 'Forging ' + R.name.toLowerCase() : d.recipes ? 'Smelting ' + R.name.toLowerCase() : 'Working';
      } else {
        b.wt -= dt * this.craftMult(b);
        if (b.wt <= 0) {
          b.working = false;
          const RB = d.recipes && b.batch && d.recipes[b.batch] ? d.recipes[b.batch] : R;   // de lopende batch maakt af wat erin ging
          if (RB.out) for (const r in RB.out) this.produce(b, r, RB.out[r]);
          if (RB.outGold) this.earn(Math.round(RB.outGold * this.tradeMult()), b.cx, b.y + 1.1, b.cz);
        }
      }
    }
    /* Varkensboerderij (waarden: VE.PIGS). b.pigs = [{ n: volgnummer, gr: groei 0..1 }] in volgorde van leeftijd,
       b.fodder = graan in de trog (deel van een stuk), b.breedT = seconden sinds de laatste big.
       Volgroeide varkens boven het fokpaar gaan naar b.output.pig: ze blijven in het hok staan (en tellen mee voor
       het maximum) tot een drager ze ophaalt. Zonder graan in de trog staat alles stil. */
    penMax(b) { return VE.PIGS.max[b.level - 1] || VE.PIGS.max[0]; }
    penCount(b) { return (b.pigs ? b.pigs.length : 0) + Math.ceil(b.output.pig || 0); }
    updatePigs(b, dt) {
      const P = VE.PIGS;
      if (!b.pigs) { b.pigs = []; b.pigN = 0; b.fodder = 0; b.breedT = 0; for (let i = 0; i < P.start; i++) b.pigs.push({ n: ++b.pigN, gr: 1 }); }
      const H = b.pigs, max = this.penMax(b);
      let adults = 0; for (const p of H) if (p.gr >= 1) adults++;
      if (adults > P.breeders) { H.splice(H.findIndex(p => p.gr >= 1), 1); adults--; this.produce(b, 'pig', 1); }   // de oudste is klaar voor de slager
      const growing = H.length - adults, room = this.penCount(b) < max;
      if (!growing && !room) { b.working = false; b.status = 'Pen is full (' + this.penCount(b) + '/' + max + '): pigs are waiting for a Butcher'; return; }
      if (b.fodder <= 0) {
        if ((b.input.grain || 0) < 1) { b.working = false; b.status = 'Waiting for grain: hungry pigs do not grow'; return; }
        b.input.grain--; b.fodder += 1;
      }
      b.working = true; b.status = (growing ? 'Raising pigs' : 'Breeding pigs') + ' (' + this.penCount(b) + '/' + max + ' in the pen)';
      const t = dt * this.craftMult(b);
      for (const p of H) if (p.gr < 1) p.gr = Math.min(1, p.gr + t / P.grow);
      b.fodder -= growing * t / P.grow * P.grain;
      if (room && adults >= 2) { b.breedT += t; if (b.breedT >= P.breed) { b.breedT = 0; H.push({ n: ++b.pigN, gr: 0 }); } }
    }
    /* waterput: de waterdrager staat bij de slinger en draait emmer na emmer omhoog (b.wt = rest van deze emmer) tot de
       emmers op de planken staan te wachten op dragers; dan wacht hij naast de put. Hij is altijd buiten te zien. */
    updateWell(b, s, present, dt) {
      const d = b.def;
      if (!present) { b.status = s ? (s.meal || s.wstate === 'eat' ? 'Worker is having a meal' : 'Worker is on the way') : 'Needs a worker'; return; }
      if (this.tooHungry && this.tooHungry(s)) { b.status = 'Too hungry to work: needs food'; s.act = null; return; }
      s.hidden = false; s.tool = null;
      if (!b.working) {
        if (this.outFull(b, 1)) { b.status = 'Full: ' + this.outTotal(b) + ' buckets ready for the Bakery'; s.act = null; s.x = b.cx + 0.36; s.z = b.cz + 0.24; s.rot = 0; return; }
        b.working = true; b.wt = b.wt0 = d.time; b.status = 'Drawing water';
      }
      s.act = 'draw'; s.ap += dt; s.x = b.cx + 0.4; s.z = b.cz - 0.02; s.rot = -Math.PI / 2 - 0.25;
      b.wt -= dt * this.craftMult(b);
      if (b.wt <= 0) { b.working = false; this.produce(b, d.out, 1); sfx('splash', b.cx, b.cz); }
    }
    /* smelterij: tijdens het smelten staat de smelter buiten bij de ovenmond (hamer, vonken); daarna weer binnen */
    smithAtOven(b, s, dt) {
      const md = VE.buildModel(b.type, b.level), anvil = md.anims && md.anims.find(a => a.kind === 'hotblade');
      const g = anvil || (md.anims && md.anims.find(a => a.kind === 'glow'));
      if (b.working && g) {
        s.hidden = false; s.tool = 'hammer'; s.act = 'hammer'; s.ap += dt;
        // wapensmederij: de smid staat voor het aambeeld en slaat op het gloeiende wapen; smelterij: bij de ovenmond
        if (anvil) { s.x = b.cx + g.x; s.z = b.cz + g.z + 0.12; s.rot = Math.PI; }
        else { s.x = b.cx + g.x + 0.05; s.z = b.cz + g.z + 0.15; s.rot = Math.PI + 0.25; }
        if (Math.floor(s.ap / 0.45) !== s.actTick) { s.actTick = Math.floor(s.ap / 0.45); if (s.actTick % 2 === 0) sfx('smith', s.x, s.z); }
      } else if (s.act === 'hammer') { s.hidden = true; s.act = null; s.x = b.dx; s.z = b.dz; }
    }
    updateIdle(s, dt) {
      if (s.path) return;
      s.wt -= dt;
      if (s.wt > 0) return;
      s.wt = 2 + this.rand() * 5;
      const w = this.world;
      const hq = this.hq; if (!hq) return;
      const cx = (s.x * 2 + hq.dx) / 3, cz = (s.z * 2 + hq.dz + 1) / 3;
      for (let tries = 0; tries < 6; tries++) {
        const i = Math.floor(cx + (this.rand() - 0.5) * 6), j = Math.floor(cz + (this.rand() - 0.5) * 6);
        if (!w.inb(i, j)) continue;
        const k = j * N + i;
        if (!w.walkable(k) || w.fmap[k] || w.owned[k] !== s.owner + 1) continue;
        s.mode = 'wander';
        if (this.walkTo(s, k, K('wandered'), i + 0.2 + this.rand() * 0.6, j + 0.2 + this.rand() * 0.6)) return;
        s.mode = 'idle';
      }
    }

    /* ---------- main update ---------- */
    /* één vaste simulatietick: eerst de commando's van die tick (js/commands.js), dan de simulatie */
    tick() {
      if (this.runCommands) this.runCommands();
      if (this.isFallen && this.isFallen()) return;                     // dorpshuis gevallen: alles staat stil (js/rescue.js)
      this.inTick = true;
      try { this.update(VE.TICK); } finally { this.inTick = false; }
      this.tickN = (this.tickN || 0) + 1;
    }
    update(dt) {
      // begin van de tick: posities onthouden, de weergave tekent vloeiend tussen twee ticks (VE.ipos)
      for (const s of this.settlers) { s.px = s.x; s.pz = s.z; s.py = s.y; s.pr = s.rot; }
      this.time += dt; this.sd = true;
      const w = this.world;
      // settlers
      for (const s of this.settlers) {
        this.cur = s.owner;
        if (s.path) this.moveSettler(s, dt); else s.moving = false;
        if (s.h) this.updateHand(s, dt);                               // oppakken of neerleggen gaat voor (js/handling.js)
        else if (s.mode === 'work') this.updateWorker(s, dt);
        else if (s.mode === 'build') this.updateBuilder(s, dt);
        else if (s.mode === 'train') this.updateTrainee(s, dt);
        else if (s.mode === 'soldier') this.updateSoldier(s, dt);
        else if (s.mode === 'idle' || s.mode === 'wander') this.updateIdle(s, dt);
        else if (s.mode === 'eat') this.updateMeal(s, dt);
        s.y = w.heightAt(s.x, s.z);
        if (s.h || s.out || s.carry) s.y += this.handFloor(s);
        const fm = w.fmap[this.tileOf(s.x, s.z)];
        if ((fm & 48) === 32) s.y += this.climbY(s) * (fm & 64 ? 1.5 : 1);
      }
      this.syncVaks();
      if (this.hungerTick) this.hungerTick(dt);                         // honger en tevredenheid (js/food.js)
      if (this.combatTick) this.combatTick(dt);                         // gevechten, torens, verslagen (js/combat.js)
      for (const b of this.buildings) { this.cur = b.owner; this.updateBuilding(b, dt); }
      this.cur = this.me;
      this.nature.update(dt, this.growMult());
      if (this.wild) this.wild.update(dt);
      if (VE.Mining && VE.Mining.regen) VE.Mining.regen(this, dt);     // zwavel rond de vulkaan komt langzaam terug
      // exploration: wherever settlers walk, the clouds lift
      this.fogT = (this.fogT || 0) - dt;
      if (this.fogT <= 0) {
        this.fogT = 0.4;
        for (const s of this.settlers) if (!s.hidden && s.owner === this.me) w.reveal(s.x, s.z, 4.5);
        this.scoutSeen();
      }
      w.updateFog();
      this.dispT -= dt;
      if (this.dispT <= 0) { this.dispT = 0.25; this.dispatch(); }
      if (this.aiTick) { this.aiTick(dt); this.cur = this.me; }          // AI-tegenstanders: alleen commando's (js/ai/)
      // newcomers (per speler)
      for (const p of this.players) { if (p.active) { this.cur = p.id; this.arrivals(p, dt); } }
      this.cur = this.me;
      this.wearT -= dt; if (this.wearT <= 0) { this.wearT = 5; this.wearDecay(); }
      w.paths.update(dt, this);
      if (this.roadsDirty) { this.roadT -= dt; if (this.roadT <= 0) { this.roadT = 0.12; this.roadsDirty = false; w.rebuildRoads(); } }
    }
    /* nieuwkomers voor speler p (huisjes vrij): sneller met eten, een herberg en een tevreden dorp */
    arrivals(p, dt) {
      p.arriveT -= dt;
      if (p.arriveT <= 0) {
        if (!this.hq) { p.arriveT = 3; return; }
        const cap = this.popCap();
        if (this.popOf(p.id) < cap) {
          const food = (VE.FOOD || ['bread', 'fish']).find(r => this.avail(r) > 0) || null;
          if (food) this.takeGoods(food, 1);
          const s = this.spawnSettler();
          if (s) { emit('arrive', { x: s.x, z: s.z }); s.food = food ? 0.9 : 0.55; }
          const tav = this.countBuilt('tavern');
          const mood = this.foodSummary ? this.foodSummary().mood : 0.65;   // tevreden dorp: sneller nieuwkomers
          p.arriveT = (food ? 6.5 : 20) * Math.max(0.45, 1 - tav * 0.15) * VE.clamp(1.45 - mood * 0.75, 0.75, 1.4);
        } else p.arriveT = 3;
      }
    }

    /* ---------- quests ---------- */
    questProgress(q) {
      switch (q.type) {
        case 'roads': return this.stats.roads;
        case 'build': return this.stats.built[q.b] || 0;
        case 'produce': return this.stats.produced[q.res] || 0;
        case 'gold': return this.stats.goldEarned;
        case 'pop': return this.popOf(this.cur);
        case 'upgrade': return this.stats.upgrades;
        case 'weapons': { let n = 0; for (const r of VE.WEAPONS || []) n += this.stock[r] || 0; return n; }
      }
      return 0;
    }
    claim(q) {
      if (this.claimed[q.id] || this.questProgress(q) < q.n) return false;
      this.claimed[q.id] = true; this.give(q.reward);
      sfx('coin', this.hq.cx, this.hq.cz);
      return true;
    }
    canPromote() {
      const r = VE.RANKS[this.rank];
      if (!r || !VE.RANKS[this.rank + 1]) return false;
      // de AI doet geen dorpsopdrachten: hij wordt Town na een vaste speeltijd per moeilijkheid (js/ai/difficulty.js)
      const p = this.players[this.cur], L = p && p.isAI && VE.AI_LEVELS && VE.AI_LEVELS[p.ai.level];
      if (L && L.town && this.rank === 2) return this.time >= L.town;
      return r.quests.every(q => this.claimed[q.id]);
    }
    promote() {
      if (!this.canPromote()) return false;
      this.rank++;
      sfx('fanfare', this.hq.cx, this.hq.cz);
      emit('promote', { rank: this.rank });
      return true;
    }

    /* ---------- trade ---------- */
    sellPrice(r) { return Math.max(1, Math.round(VE.RES[r].price * this.tradeMult() * 0.8)); }
    buyPrice(r) { return Math.max(2, Math.round(VE.RES[r].price * 2.2)); }
    trade(r, n) {
      if (n > 0) { const c = this.buyPrice(r) * n; if (this.gold < c) return false; this.gold -= c; this.addGoods(r, n); return true; }
      n = -n; if (this.avail(r) < n) return false;
      this.takeGoods(r, n); const g = this.sellPrice(r) * n; this.gold += g; this.stats.goldEarned += g; return true;
    }
    buyUpgrade(id) {
      const u = VE.UPGRADES.find(x => x.id === id), lvl = this.upg[id];
      if (!u || lvl >= u.cost.length || this.gold < u.cost[lvl]) return false;
      this.gold -= u.cost[lvl]; this.upg[id]++;
      return true;
    }

    /* ---------- save / load ---------- */
    serialize(cam) {
      this.sd = true;                                // altijd een verse telling
      const w = this.world;
      const bl = this.buildings.filter(b => b.alive).map(b => ({
        id: b.id, t: b.type, o: b.owner || undefined, pr: !b.built && b.prio ? b.prio : undefined, i: b.i, j: b.j, l: b.level, b: b.built ? 1 : 0, u: b.used,
        d: b.built ? {} : Object.assign({}, b.delivered), inp: Object.assign({}, b.input), out: Object.assign({}, b.output), sell: b.sell, keep: b.keep, feed: b.feed === false ? 0 : undefined, ov: b.over === false ? 0 : undefined, rc: b.recipe || undefined,
        st: b.store ? Object.assign({}, b.store) : undefined, ac: b.accept ? VE.RES_ORDER.filter(r => b.accept[r]) : undefined,
        pg: b.pigs ? [b.pigs.map(p => [p.n, Math.round(p.gr * 1000) / 1000]), Math.round(b.fodder * 1000) / 1000, Math.round(b.breedT * 10) / 10] : undefined,
        up: b.up ? { l: b.up.lvl, c: Object.assign({}, b.up.cost), g: b.up.gold, d: Object.assign({}, b.up.delivered), u: b.up.used } : undefined
      }));
      for (const e of bl) { const b = this.bmap[e.id]; if (b && (b.queue || b.auto) && this.serializeBarracks) this.serializeBarracks(b, e); }
      // wat dragers op dit moment vasthouden, gaat terug naar waar het vandaan kwam (of het dorpshuis):
      // na het laden ligt het daar weer, er raakt niets kwijt
      const byId = {}; for (const e of bl) byId[e.id] = e;
      const hqE = this.hq && byId[this.hq.id];
      let carried = 0;
      for (const s of this.settlers) {
        const t = s.task; if (!t || !t.picked || !s.carry) continue;
        const e = t.src && t.src.alive && t.src.built ? byId[t.src.id] : hqE;
        if (!e) continue;
        const h = e.st || e.out; h[s.carry] = (h[s.carry] || 0) + 1; carried++;
      }
      for (const b of this.buildings) {
        const L = b.alive && b.lumber; if (!L) continue;
        const n = (L.tree && !L.tree.dead ? 2 : 0) + (L.long ? 2 : 0) + (L.pieces ? L.pieces.length : 0), e = byId[b.id];
        if (n && e) e.out.log = (e.out.log || 0) + n;
      }
      // wat een werker op weg naar huis draagt (stam, steen, graan ...), ligt na het laden op zijn stapel
      const inHand = {};
      for (const s of this.settlers) {
        const b = s.work;
        const q = s.mode === 'work' && this.handGood(s);
        if (!q || !b || !b.alive || !byId[b.id] || (s.task && s.task.picked)) continue;
        byId[b.id].out[q[0]] = (byId[b.id].out[q[0]] || 0) + q[1]; inHand[q[0]] = (inHand[q[0]] || 0) + q[1];
      }
      const stock = Object.assign({}, this.stock);
      for (const b of this.buildings) { const L = b.alive && b.lumber; if (L) stock.log = (stock.log || 0) + (L.tree && !L.tree.dead ? 2 : 0) + (L.long ? 2 : 0) + (L.pieces ? L.pieces.length : 0); }
      if (carried) for (const s of this.settlers) if (s.task && s.task.picked && s.carry) stock[s.carry] = (stock[s.carry] || 0) + 1;
      for (const r in inHand) stock[r] = (stock[r] || 0) + inHand[r];
      return {
        v: 4, wt: 1, n: VE.N, g: w.gen || 1, seed: this.seed, players: this.players.map(p => p.toJSON()), me: this.me, tick: this.tickN || 0, rng: this.rng.s, time: Math.round(this.time), stock: stock, gold: this.gold, rank: this.rank, claimed: this.claimed,
        stats: this.stats, upg: this.upg, pop: this.popOf(this.me), pops: this.players.map(p => this.settlers.filter(s => s.owner === p.id && s.mode !== 'soldier').length), speed: this.speed,
        buildings: bl,
        ore: VE.Mining ? VE.Mining.serialize(w) : undefined, wild: this.wild ? this.wild.serialize() : undefined,
        sol: this.serializeSoldiers ? this.serializeSoldiers() : undefined,
        hun: this.serializeHunger ? this.serializeHunger() : undefined,
        sk: this.skirmish ? 1 : undefined, win: this.winner === undefined ? undefined : this.winner,
        hp: this.buildings.filter(b => b.alive && b.hp !== undefined).map(b => [b.id, Math.round(b.hp)]),
        trail: w.paths.serialize(), nature: this.nature.serialize(), fog: w.serializeFog(), cam: cam || null, saved: Date.now()
      };
    }
    load(sv, rand) {
      const w = this.world;
      if (sv.me !== undefined && this.players[sv.me]) this.me = this.cur = sv.me;
      this.skirmish = !!sv.sk;
      this.gold = sv.gold || 0; this.rank = sv.rank || 0; this.claimed = sv.claimed || {}; this.time = sv.time || 0;
      if (sv.win !== undefined) this.winner = sv.win;
      // voorraad: v2 per gebouw (st); oude saves (v1) leggen hun totale voorraad op de startstapel (init)
      Object.assign(this.stats, sv.stats || {});
      Object.assign(this.upg, sv.upg || {});
      this.speed = sv.speed || 1;
      if (sv.fog) { w.loadFog(sv.fog); this.scoutFromFog(); } // older saves: only the land around your borders starts discovered
      const idmap = {};
      for (const bs of sv.buildings) {
        if (!DEFS[bs.t]) continue;
        this.cur = this.players[bs.o] ? bs.o : 0;                      // eigenaar (oude saves: speler 0)
        const b = this.placeBuilding(bs.t, bs.i, bs.j, bs.b === 1);
        idmap[bs.id] = b;
        if (bs.l > 1) { b.level = bs.l; this.makeMesh(b); if (b.def.fence && b.built) this.fenceDone(b); }
        if (!b.built && bs.pr) { b.prio = bs.pr; this.prioMark(b); }
        if (!b.built) { b.delivered = bs.d || {}; b.used = bs.u || 0; b.mesh.scale.y = 0.03 + 0.97 * (b.total ? b.used / b.total : 0); }
        b.input = bs.inp || {}; b.output = bs.out || {}; if (bs.sell) b.sell = bs.sell; if (bs.keep !== undefined) b.keep = bs.keep; if (bs.feed === 0) b.feed = false; if (bs.ov === 0) b.over = false;
        for (const o of [b.input, b.output]) for (const r in o) if (!VE.RES[r]) delete o[r];   // verdwenen goederen (training gear, 1.14.3)
        if (bs.pg && b.def.pigs) { b.pigs = bs.pg[0].map(p => ({ n: p[0], gr: p[1] })); b.pigN = b.pigs.reduce((m, p) => Math.max(m, p.n), 0); b.fodder = bs.pg[1] || 0; b.breedT = bs.pg[2] || 0; }
        if (bs.rc && b.def.recipes && b.def.recipes[bs.rc]) b.recipe = bs.rc;
        if (b.store && bs.st && (sv.v || 1) >= 2) for (const r in bs.st) if (VE.RES[r] && bs.st[r] > 0) b.store[r] = bs.st[r];
        if (b.accept && !bs.ac) for (const r of VE.RES_ORDER) b.accept[r] = true;      // oude save: alles
        if (b.accept && bs.ac) for (const r of VE.RES_ORDER) b.accept[r] = bs.ac.indexOf(r) >= 0 || ((sv.v || 1) < 3 && VE.RES[r].weapon === true);
        if (bs.up && b.built && bs.up.l > b.level) {                   // lopende upgrade (bouwplaats) gaat gewoon verder
          const c = {}; let total = 0; for (const r in bs.up.c) if (VE.RES[r] && bs.up.c[r] > 0) { c[r] = bs.up.c[r]; total += c[r]; }
          b.up = { lvl: bs.up.l, cost: c, gold: bs.up.g || 0, delivered: Object.assign({}, bs.up.d || {}), incoming: {}, used: Math.min(bs.up.u || 0, total), total: total };
          this.upScaffold(b);
        }
        // save van voor de waterput: de bakker heeft nog wat water staan, zodat het brood niet meteen stilvalt
        if (!sv.wt && b.built && b.type === 'bakery' && !b.input.water) b.input.water = this.cap(b);
        if (this.loadBarracks) this.loadBarracks(b, bs);                    // wachtrij van een kazerne
      }
      for (const e of sv.hp || []) if (idmap[e[0]]) idmap[e[0]].hp = e[1];   // levenspunten (tegen de AI)
      // stats.built was re-incremented by instant completes; restore the saved values
      if (sv.stats && sv.stats.built) this.stats.built = Object.assign({}, sv.stats.built);
      // voetpaden: nieuw formaat (slijtageraster); oude saves: [tegel, slijtage] of kale tegelnummers (zelf aangelegde wegen)
      const statsRoads = this.stats.roads;
      if (sv.trail) w.paths.load(sv.trail);
      else for (const e of sv.roads || []) {
        const k = Array.isArray(e) ? e[0] : e, v = Array.isArray(e) ? e[1] : 40;
        if (w.bld[k] || w.door[k] || w.type[k] === 1) continue;
        // oud: spoor vanaf 2, pad vanaf 8, max 40 → nieuwe stadia (een pad blijft een pad)
        const nv = v >= 8 ? VE.PATHS.stage[4] + (v - 8) * 3 : v >= 2 ? VE.PATHS.stage[3] + (v - 2) * 6 : v * 15;
        w.paths.setTile(k, Math.min(VE.PATHS.max, nv));
      }
      w.paths.syncTiles(this);
      this.stats.roads = statsRoads;
      const nat = sv.nature || { t: [], r: [], f: [] };
      for (const t of nat.t) { const k = t[0]; if (!w.bld[k] && !w.road[k]) this.nature.addTree(k % N, (k / N) | 0, t[1], t[2], rand); }
      for (const r of nat.r) { const k = r[0]; if (!w.bld[k]) { this.nature.addRock(k % N, (k / N) | 0, r[1], rand); w.clearDeco(k); } }
      for (const f of nat.f) {
        const k = f[0]; if (w.bld[k] || w.road[k]) continue;
        const owner = idmap[f[4]];
        const fo = this.nature.addField(k % N, (k / N) | 0, f[1], owner || null);
        // opgeslagen tijdens het binden ('cut'): het graan staat weer rijp op het veld, de boer oogst opnieuw
        if (fo) { fo.growth = f[2]; fo.state = f[3] === 'cut' ? 'grown' : f[3]; if (f[3] === 'cut') fo.growth = 1; this.nature.setFieldM(fo); if (owner) owner.fields.push(fo); }
      }
      // oude saves: ingangen die door rotsblokken zijn ingesloten alsnog vrijmaken (rotsen staan er nu weer)
      for (const b of this.buildings) if (b.alive && !b.def.pile && !b.def.mountain) this.clearDoorway(b);
      this.sd = true;
      const sol = sv.sol || [];                                           // soldaten tellen mee in de bevolking
      if (sv.pops) {
        for (const p of this.players) { this.cur = p.id; if (!this.hq) continue; for (let i = 0; i < (sv.pops[p.id] || 0); i++) this.spawnSettler(); }
      } else {                                                            // oude save: één speler
        this.cur = 0;
        const n = Math.max(4, (sv.pop || 10) - sol.length);
        for (let i = 0; i < n; i++) this.spawnSettler();
      }
      this.cur = this.me;
      if (sv.rng !== undefined) this.rng.s = sv.rng >>> 0;
      if (sv.tick) this.tickN = sv.tick;
      for (const s of this.settlers) { s.x += (this.rand() - 0.5) * 2; s.z += this.rand() * 1.2; }
      if (this.loadHunger) this.loadHunger(sv.hun);                     // oude saves: iedereen verzadigd
      if (this.loadSoldiers) this.loadSoldiers(sol);
    }
  }
  VE.Game = Game;
})(window.VE);
