// © 2026 Brakeco Games
// Bouwbalk: de Sawmill staat naast de Woodcutter, en gebouwen met een eigen plaatje (public/icons) tonen dat ook echt.
const { test, expect } = require('@playwright/test');
const { trackErrors, checkErrors, openGame, startNewVillage, shot } = require('./helpers');

test('bouwbalk: volgorde en plaatjes van de echte gebouwen', async ({ page }, info) => {
  const errors = trackErrors(page);
  await openGame(page); await startNewVillage(page);
  await page.evaluate(() => { VE.game.rank = 4; document.getElementById('buildBar').classList.remove('collapsed'); });
  const seen = [];
  for (const cat of ['basic', 'metal', 'trade']) {
    await page.evaluate(c => { VE.ui.cat = c; VE.ui.renderBuildBar(); }, cat);
    await page.waitForFunction(() => [...document.querySelectorAll('#cards img')].every(i => i.complete));
    const r = await page.evaluate(() => [...document.querySelectorAll('#cards .card[data-b]')].map(c => {
      const i = c.querySelector('.c-icon img'), a = c.getBoundingClientRect(), b = i && i.getBoundingClientRect(), n = c.querySelector('.c-name').getBoundingClientRect();
      return { b: c.dataset.b, ok: !i || (i.naturalWidth === 128 && b.width >= 24 && b.left >= a.left && b.right <= a.right && b.top >= a.top && b.bottom <= n.top + 1), img: !!i };
    }));
    if (cat === 'basic') expect(r.map(x => x.b)).toEqual(['house', 'woodcutter', 'sawmill', 'forester', 'quarry', 'warehouse', 'fence', 'gate', 'stonemine']);
    expect(r.filter(x => !x.ok)).toEqual([]);
    seen.push(...r.filter(x => x.img).map(x => x.b));
    await shot(page, info.project.name, 'bouwplaatjes-' + cat);
  }
  expect(seen.sort()).toEqual(['coalmine', 'coppermine', 'fence', 'gate', 'goldmine', 'ironmine', 'stonemine', 'tower', 'warehouse']);
  // melding: plaatje in plaats van emoji
  await page.evaluate(() => VE.bus.emit('toast', { text: VE.DEFS.gate.icon + ' Gate is ready!', img: VE.DEFS.gate }));
  await expect(page.locator('.toast', { hasText: 'Gate is ready!' }).locator('img')).toHaveCount(1);
  expect(checkErrors(errors, info)).toEqual([]);
});
