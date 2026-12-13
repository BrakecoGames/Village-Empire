// Alles wat het spel nodig heeft staat bij het spel zelf: zonder enige andere website laden de Blender-modellen
// en de eigen lettertypen gewoon.
const { test, expect } = require('@playwright/test');
const { startNewVillage, trackErrors } = require('./helpers');

test('zonder andere websites: modellen en lettertypen laden', async ({ page }, info) => {
  const buiten = [];
  await page.route(u => !/^(127\.0\.0\.1|localhost)$/.test(u.hostname) && /^https?:$/.test(u.protocol), r => {
    buiten.push(r.request().url()); return r.abort();
  });
  const errors = trackErrors(page);
  await page.goto('/index.html');
  await page.locator('#menuBtns').waitFor({ state: 'visible', timeout: 30_000 });
  await startNewVillage(page);
  const r = await page.evaluate(async () => {
    await document.fonts.ready;
    const faces = [...document.fonts].map(f => f.family.replace(/["']/g, '') + ':' + f.status);
    let glb = 0;
    for (const e of performance.getEntriesByType('resource')) if (/\.glb/.test(e.name) && e.responseStatus === 200) glb++;
    return { loader: !!THREE.GLTFLoader, faces, glb };
  });
  await page.screenshot({ path: info.outputPath('zonder-internet.png') });
  expect(r.loader).toBe(true);
  expect(r.glb).toBeGreaterThan(10);
  expect(r.faces.sort()).toEqual(['Cinzel Decorative:loaded', 'Nunito:loaded']);
  // alleen de SDK van een spelsite mag nog van buiten komen
  expect(buiten.filter(u => !/crazygames\.com|poki\.com/.test(u))).toEqual([]);
  expect(errors.filter(e => !/crazygames|poki/.test(e.text))).toEqual([]);
});
