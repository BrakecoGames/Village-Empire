// Gedeelde hulpjes voor de vissertests (visser.spec.js en visser-functie.spec.js).
const { openGame } = require('./helpers');

async function setup(page, seed) {
  await page.addInitScript(() => {
    let s = 1;
    window.__seedRng = v => { s = v; };
    Math.random = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  });
  await openGame(page);
  await page.evaluate(seed => { window.__seedRng(seed); window.VE.newGame(); document.getElementById('hud').style.visibility = 'hidden'; window.VE.ui.toast = () => {}; }, seed);
  await page.waitForFunction(() => window.VE.playing === true);
  await page.waitForTimeout(800);
}

/* oeverplekken: begaanbare landtegel met water ernaast (zelfde regel als de simulatie), dichtst bij het HQ eerst */
async function shoreSpots(page, n, gap = 6, clearR = 3) {
  return page.evaluate(({ n, gap, clearR }) => {
    const VE = window.VE, g = VE.game, w = g.world, N = VE.N, hq = g.hq, out = [];
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      const k = j * N + i; if (!w.walkable(k) || w.bld[k]) continue;
      // geen bomen of rotsen in de buurt (die staan anders voor de camera)
      let clear = true;
      for (let dj = -clearR; dj <= clearR && clear; dj++) for (let di = -clearR; di <= clearR; di++) { const a = i + di, b = j + dj; if (w.inb(a, b) && (w.tree[b * N + a] || w.rock[b * N + a] || w.bld[b * N + a])) { clear = false; break; } }
      if (!clear) continue;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (w.type[(j + dj) * N + i + di] !== 1) continue;
        const wx = i + di + 0.5, wz = j + dj + 0.5;
        out.push({ i, j, wx, wz, fx: VE.lerp(i + 0.5, wx, 0.42), fz: VE.lerp(j + 0.5, wz, 0.42), d: (i - hq.cx) ** 2 + (j - hq.cz) ** 2 });
        break;
      }
    }
    out.sort((a, b) => a.d - b.d);
    // verspreid: niet twee plekken vlak naast elkaar
    const pick = [];
    for (const o of out) { if (pick.every(p => Math.hypot(p.i - o.i, p.j - o.j) > gap)) pick.push(o); if (pick.length >= n) break; }
    return pick;
  }, { n, gap, clearR });
}

/* één visser op de plek zetten, in de gegeven fase (u = voortgang 0..1 van de visbeurt) */
async function poseFisher(page, sp, opts) {
  await page.evaluate(({ sp, opts }) => {
    const VE = window.VE, g = VE.game, w = g.world, c = VE.view.cam;
    g.speed = 0;
    w.reveal(sp.fx, sp.fz, 7);
    const yaw = Math.atan2(sp.wx - sp.fx, sp.wz - sp.fz);
    const list = opts.list || [{}];
    g.settlers.forEach((s, i) => { if (i >= list.length) s.hidden = true; });
    list.forEach((o, i) => {
      const s = g.settlers[i]; if (!s) return;
      if (o.x !== undefined) w.reveal(o.x, o.z, 5);
      const T = opts.total || 5.5, u = o.u !== undefined ? o.u : opts.u;
      Object.assign(s, { hidden: false, moving: false, path: null, mode: 'work', role: 'fisher', tool: 'rod', act: u === null ? null : 'fish',
        carry: o.carry || null, _eggForce: null, _blend: 0, id: o.id || 41, _look: null, fhit: o.hit === undefined ? true : o.hit });
      s.ap = u === null ? 0 : u * T; s.wt = u === null ? 0 : (1 - u) * T; s.wstate = u === null ? 'walk' : 'act';
      s.x = (o.x !== undefined ? o.x : sp.fx); s.z = (o.z !== undefined ? o.z : sp.fz); s.y = w.heightAt(s.x, s.z);
      s.rot = o.rot !== undefined ? o.rot : yaw;
      if (s.px !== undefined) { s.px = s.x; s.pz = s.z; s.py = s.y; s.pr = s.rot; }
    });
    w.updateFog();
    c.tx = (opts.tx !== undefined ? opts.tx : (sp.fx * 2 + sp.wx) / 3); c.tz = (opts.tz !== undefined ? opts.tz : (sp.fz * 2 + sp.wz) / 3);
    c.tdist = c.dist = opts.dist || 2.2;
    c.tyaw = c.yaw = yaw + (opts.yaw || 1.9); c.pitch = c.tpitch = opts.pitch || 0.55;
    // close-ups: op een vaste hoogte boven de grond kijken (de camera kijkt anders naar max(0,3, terrein))
    if (!c.__orig) { c.__orig = c.update.bind(c); c.update = dt => { c.__orig(dt); if (c.__ty !== undefined) { c.camera.position.y += c.__ty - c.ty; c.camera.lookAt(c.tx, c.__ty, c.tz); } }; }
    c.__ty = opts.ty !== undefined ? w.heightAt(c.tx, c.tz) + opts.ty : undefined;
  }, { sp, opts });
  await page.waitForTimeout(opts.wait || 900);
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

module.exports = { setup, shoreSpots, poseFisher };
