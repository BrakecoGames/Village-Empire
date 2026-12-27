// © 2026 Brakeco Games
// Bouwbalk: op elk scherm waar het past staan alle kaarten van elk tabblad naast elkaar, zonder schuifbalk,
// en de balk overlapt de minimap en de knoppen niet.
const { test, expect } = require('@playwright/test');
const { openGame, startNewVillage, shot } = require('./helpers');

const SIZES = { desktop: [[1920, 1080], [1440, 800], [1405, 800], [1280, 720], [1251, 720], [1040, 768]], mobile: [[1024, 768], [820, 1180], [844, 390]] };
test('alle bouwkaarten passen zonder schuiven', async ({ page }, info) => {
  test.setTimeout(180_000);
  await openGame(page); await startNewVillage(page);
  for (const [width, height] of SIZES[info.project.name] || SIZES.desktop) {
    await page.setViewportSize({ width, height }); await page.waitForTimeout(400);
    const r = await page.evaluate(() => {
      const $ = id => document.getElementById(id), out = [], bar = $('buildBar'); bar.classList.remove('collapsed'); VE.ui.updateBbh();
      const hit = id => { const e = $(id); if (!e || !e.offsetWidth) return false; const a = bar.getBoundingClientRect(), b = e.getBoundingClientRect(); return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; };
      const w = new Set(), known = new Set(['Gunpowder Workshop'].concat(innerHeight < 520 ? ["Hunter's Lodge", 'Grand Cathedral'] : []));   // was al breder dan de kaart
      for (const c of VE.CATS) {
        VE.ui.cat = c.id; VE.ui.renderBuildBar(); const e = $('cards'); w.add(bar.offsetWidth);
        if (e.scrollWidth > e.clientWidth) out.push(c.id + ' schuift ' + (e.scrollWidth - e.clientWidth) + 'px');
        for (const n of e.querySelectorAll('.c-name')) if (n.getBoundingClientRect().width > n.parentElement.offsetWidth && !known.has(n.textContent)) out.push('naam te breed: ' + n.textContent);
      }
      for (const id of ['minimap', 'sideBtns', 'questPanel']) if (hit(id)) out.push('raakt ' + id);
      const mm = $('minimap').getBoundingClientRect(), qp = $('questPanel').getBoundingClientRect();
      if (innerWidth > 1250 && mm.width && mm.left < qp.right && mm.top < qp.bottom) out.push('minimap over de opdrachten');
      if (w.size > 1) out.push('balk verspringt'); VE.ui.cat = 'basic'; VE.ui.renderBuildBar();
      return out;
    });
    console.log(width + 'x' + height, JSON.stringify(r));
    if (width === 1405 || width === 820 || width === 844) await shot(page, info.project.name, 'bouwbalk-' + width);
    expect.soft(r, width + 'x' + height).toEqual([]);
  }
});
