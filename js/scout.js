/* Village Empire — © 2026 Brakeco Games. All rights reserved.
   Verkennen: soldaten die zelf het onbekende land in lopen ('scout').

   - Elke speler onthoudt in player.sct per vak van 4×4 tegels of zijn volk er is geweest. De mist op het scherm
     (world.explored) is alleen van de speler achter dit scherm en doet daarom niet mee in de simulatie.
   - Een verkenner loopt naar het dichtstbijzijnde onbekende vak dat te voet bereikbaar is, buiten vijandelijk
     gebied. Verkenners kiezen verschillende richtingen. Komt hij een vijand tegen, dan vecht hij zoals elke soldaat.
   - Is alles bekend wat hij kan bereiken, dan loopt hij terug naar de plek waar hij vandaan kwam.
   Alles in vaste ticks en in vaste volgorde: iedere computer rekent hetzelfde uit. */
'use strict';
(function (VE) {
  const P = VE.Game.prototype;
  const CELL = 4, SEEN_R = 3, SPREAD = 14, EXTRA = 5000;   // vakmaat; zo dichtbij telt een vak als gezien; afstand tussen doelen; zo ver doorzoeken voor een vrije richting
  let N = VE.N, stamp = null, queue = null, turn = 0;
  VE.sizeHooks.push(n => { N = n; stamp = null; });
  const cols = () => Math.ceil(N / CELL);

  P.scoutMap = function (pid) {
    const p = this.players[pid], n = cols() * cols();
    if (!p.sct || p.sct.length !== n) p.sct = new Uint8Array(n);
    return p.sct;
  };
  /* aangeroepen vanuit Game.tick, 2,5× per seconde: waar iedereen nu is, is bekend */
  P.scoutSeen = function () {
    const C = cols();
    for (const s of this.settlers) {
      if (s.hidden) continue;
      const M = this.scoutMap(s.owner), a = Math.floor(s.x / CELL), b = Math.floor(s.z / CELL);
      for (let j = Math.max(0, b - 1); j <= Math.min(C - 1, b + 1); j++) for (let i = Math.max(0, a - 1); i <= Math.min(C - 1, a + 1); i++) {
        if (VE.M.sq((i + 0.5) * CELL - s.x) + VE.M.sq((j + 0.5) * CELL - s.z) <= SEEN_R * SEEN_R) M[j * C + i] = 1;
      }
    }
  };
  /* na het laden van een save: wat op de kaart al ontdekt was, is bekend */
  P.scoutFromFog = function () {
    const C = cols(), M = this.scoutMap(this.me), w = this.world;
    for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) if (w.isExplored(Math.min(N - 1, j * CELL + 2) * N + Math.min(N - 1, i * CELL + 2))) M[j * C + i] = 1;
  };

  /* dichtstbijzijnd onbekend vak over land: golf vanaf de verkenner (zoekt niet verder dan nodig) */
  function findGoal(g, s) {
    const w = g.world, C = cols(), M = g.scoutMap(s.owner);
    if (!stamp) { stamp = new Uint32Array(N * N); queue = new Int32Array(N * N); turn = 0; }
    turn++;
    const claims = g.settlers.filter(o => o !== s && o.owner === s.owner && o.sol && o.sol.ord === 'scout' && o.sol.sg).map(o => o.sol.sg);
    let head = 0, tail = 0, spare = -1, end = Infinity;
    const k0 = g.tileOf(s.x, s.z); stamp[k0] = turn; queue[tail++] = k0;
    while (head < tail && head < end) {
      const k = queue[head++], i = k % N, j = (k / N) | 0, c = Math.floor(j / CELL) * C + Math.floor(i / CELL);
      const own = w.owned[k] - 1;                                       // -1 = van niemand
      if (!M[c] && own === s.owner) M[c] = 1;
      if (!M[c] && !(own >= 0 && g.enemies(s.owner, own))) {
        const x = i + 0.5, z = j + 0.5;
        if (!claims.some(q => VE.M.sq(q[0] - x) + VE.M.sq(q[1] - z) < SPREAD * SPREAD)) return k;
        if (spare < 0) { spare = k; end = head + EXTRA; }               // nog even verder kijken of er een andere richting is
      }
      for (let n = 0; n < 4; n++) {
        const a = i + (n === 0 ? 1 : n === 1 ? -1 : 0), b = j + (n === 2 ? 1 : n === 3 ? -1 : 0);
        if (!w.inb(a, b)) continue;
        const q = b * N + a; if (stamp[q] === turn || !w.walkable(q)) continue;
        stamp[q] = turn; queue[tail++] = q;
      }
    }
    return spare;
  }
  function cellSpot(g, k) {                                            // liefst het midden van het vak: dan is het hele vak te zien
    const i = Math.floor((k % N) / CELL) * CELL + 2, j = Math.floor(((k / N) | 0) / CELL) * CELL + 2;
    return g.world.inb(i, j) && stamp[j * N + i] === turn && g.world.walkable(j * N + i) ? j * N + i : k;
  }

  P.updateScout = function (s, dt) {
    const o = s.sol;
    if (o.eng) return;
    o.wait = (o.wait || 0) - dt; if (o.wait > 0) return;
    const C = cols(), M = this.scoutMap(s.owner);
    for (let tries = 0; tries < 3; tries++) {
      const k = findGoal(this, s);
      if (k < 0) { this.endScout(s); if (s.owner === this.me) VE.bus.emit('toast', { text: '🧭 A scout found no more unknown land to reach and returns' }); return; }
      const t = cellSpot(this, k), x = t % N + 0.5, z = ((t / N) | 0) + 0.5;
      if (this.walkTo(s, t, VE.K('soldierArrived'), x, z)) { o.sg = [x, z]; o.face = undefined; return; }
      M[Math.floor(((k / N) | 0) / CELL) * C + Math.floor((k % N) / CELL)] = 1;   // toch niet te bereiken: overslaan
    }
    o.wait = 0.5;
  };
  P.startScout = function (s) {
    const o = s.sol; if (o.ord === 'scout') return false;
    o.hm = o.ord === 'hold' && o.h ? [o.h[0], o.h[1]] : [s.x, s.z];
    o.ord = 'scout'; o.pts = null; o.tb = 0; o.sg = null; o.wait = 0; s.path = null; s.cb = null; s.moving = false;
    return true;
  };
  /* klaar of teruggeroepen: terug naar de plek van vóór het verkennen */
  P.endScout = function (s) {
    const o = s.sol, h = o.hm || [s.x, s.z];
    o.ord = 'hold'; o.sg = null; o.hm = null; o.h = h; s.path = null; s.cb = null; s.moving = false;
    if (!this.walkTo(s, this.tileOf(h[0], h[1]), VE.K('soldierArrived'), h[0], h[1])) o.h = [s.x, s.z];
  };
  P.scouts = function (pid) { return this.soldiers(undefined, pid).filter(s => s.sol.ord === 'scout'); };
  /* precies n verkenners: erbij uit de wachtende soldaten (de snelste eerst), of de laatste terugroepen */
  P.setScouts = function (n) {
    const now = this.scouts();
    for (const s of now.slice(n)) this.endScout(s);
    if (now.length < n) {
      const free = this.soldiers().filter(s => s.sol.ord === 'hold' && !s.sol.eng);
      free.sort((a, b) => b.spd - a.spd || a.id - b.id);
      for (const s of free.slice(0, n - now.length)) this.startScout(s);
    }
    return this.scouts().length;
  };
})(window.VE);
