/* Village Empire — © 2026 Brakeco Games. All rights reserved.
   Niemand loopt vast, en verliezen is niet het einde.

   1. Hulp van de buren (P.aidTick, per speler in elke dispatchronde). Ligt er bijna niets meer én is er al een tijd
      niets nieuws gemaakt, dan brengen de buren langzaam wat: planken, steen of brood (VE.AID, js/config.js). Zo komt een
      dorp altijd weer op gang, wat de oorzaak ook is (geen bomen, geen werker, geen steen in de buurt, hongersnood).
      Wordt er zelf weer iets gemaakt, dan stopt de hulp. Voor planken zonder Sawmill is er al plankNet (js/sim.js).
   2. Doorspelen na een nederlaag. In het spel op het scherm (g.canContinue, js/main.js) wordt het dorpshuis van de
      speler niet verwoest maar 'valt' het (player.fallen): de simulatie staat stil tot het commando 'continueGame'
      (na de reclame, js/ui.js). Daarna staat het dorpshuis er weer, trekken de vijanden zich terug en is er een tijd rust
      (VE.CONTINUE). Dit kan onbeperkt vaak. Alles is deterministisch en gaat mee in saves en snapshots. */
'use strict';
(function (VE) {
  const P = VE.Game.prototype;
  const emit = (e, a) => VE.bus.emit(e, a);

  /* ---------- 1. hulp van de buren ---------- */
  const FOOD = VE.FOOD || ['bread', 'fish', 'meat'];
  P.aidTick = function (dt) {
    const p = this.player; if (!p || !this.hq) return;
    const A = VE.AID, st = p.aid = p.aid || {}, made = r => this.stats.produced[r] || 0;
    // [telt de tijd zonder nieuwe productie terwijl er te weinig is, productie tot nu toe]
    const run = (key, short, done, cfg, res, text) => {
      const s = st[key] = st[key] || [0, done];
      if (!short || done !== s[1]) { s[0] = 0; s[1] = done; return; }
      s[0] += dt;
      if (s[0] < cfg.wait) return;
      s[0] -= cfg.every;
      this.addGoods(res, 1);
      if (this.cur === this.me && this.time - (this._aidSaid || -1e9) > 120) { this._aidSaid = this.time; emit('toast', { text: text }); }
    };
    // planken: alleen met een voltooide Sawmill (zonder Sawmill geldt plankNet)
    run('plank', this.avail('plank') < A.plank.min && this.plankMin() === 0, made('plank'), A.plank, 'plank', '🤝 Neighbours bring you a few planks. Check your Woodcutter and Sawmill!');
    run('stone', this.avail('stone') < A.stone.min, made('stone'), A.stone, 'stone', '🤝 Neighbours bring you some stone. Build a Quarry next to boulders!');
    // hongersnood: pas als het halve dorp van de honger is gestopt met werken
    let n = 0, idle = 0;
    if (this.foodAvail && this.foodAvail() <= 0) for (const s of this.settlers) if (s.owner === this.cur && s.mode !== 'soldier') { n++; if (this.tooHungry(s)) idle++; }
    run('food', n > 0 && idle * 2 >= n, FOOD.reduce((a, r) => a + made(r), 0), A.food, 'bread', '🤝 Neighbours share a little bread. Make your own food soon!');
  };

  /* ---------- 2. vallen en weer opstaan ---------- */
  /* staat de simulatie stil omdat mijn dorpshuis gevallen is? */
  P.isFallen = function () { const p = this.players[this.me]; return !!(p && p.fallen); };
  P.fall = function (b, by) {
    const p = this.players[b.owner]; if (p.fallen) return;
    b.hp = 1; p.fallen = true; p.stats.falls = (p.stats.falls || 0) + 1;
    emit('dust', { x: b.cx, y: b.y, z: b.cz, n: 20 });
    emit('gameOver', { victory: false, canContinue: true, by: by, game: this });
  };
  /* zoveel seconden vallen de vijanden daarna niet aan; elke volgende keer iets langer */
  P.graceTime = function (p) { const C = VE.CONTINUE; return C.grace + C.graceMore * Math.min(C.graceMax, Math.max(0, (p.stats.falls || 1) - 1)); };
  P.continueGame = function () {
    const p = this.player, hq = this.hq, C = VE.CONTINUE;
    if (!p.fallen || !hq) return false;
    p.fallen = false;
    for (const b of this.buildings) if (b.alive && b.owner === p.id && b.hp !== undefined) b.hp = b === hq ? VE.buildingHP(b) : Math.max(b.hp, VE.buildingHP(b) * C.repair);
    // vijanden lopen terug naar hun eigen dorpshuis en bouwen eerst weer op
    const grace = this.graceTime(p);
    for (const e of this.players) {
      if (!e.active || !this.enemies(p.id, e.id)) continue;
      if (e.ai) { e.ai.attacking = false; e.ai.nextAttack = Math.max(e.ai.nextAttack || 0, this.time + grace); }
      const home = this.hqOf(e.id), list = [];
      for (const s of this.settlers) {
        if (s.owner !== e.id || s.mode !== 'soldier' || !s.sol) continue;
        const o = s.sol, t = o.tb && this.bmap[o.tb], near = VE.M.sq(s.x - hq.cx) + VE.M.sq(s.z - hq.cz) < C.retreatR * C.retreatR;
        if (!near && !(t && t.owner === p.id)) continue;
        o.ord = 'hold'; o.h = [s.x, s.z]; o.tb = 0; o.tu = 0; o.eng = 0; o.chase = 0; o.swc = null; o.swb = 0; o.swt = 0;
        list.push(s);
      }
      if (list.length && home) this.as(e.id, () => this.orderSoldiers(list, home.cx, home.cz + 4));
    }
    // een bescheiden steuntje om weer op te bouwen
    for (const r in C.stock) { const need = C.stock[r] - (this.stock[r] || 0); if (need > 0) this.addGoods(r, need); }
    if (this.gold < C.gold) this.gold = C.gold;
    return true;
  };
  VE.COMMANDS.continueGame = {
    check(g) { return g.player.fallen && g.hq ? { ok: true } : { ok: false, why: 'Your Village Hall is still standing' }; },
    run(g) { return { ok: g.continueGame() }; }
  };
})(window.VE);
