// Visser, hengel, lijn, dobber en vissen: close-ups van elke visfase, meerdere oevers en kaarten.
//   set VISUAL=1&& set SHOTS_DIR=na&& npx playwright test tests/visser.spec.js --project=desktop
// Beelden: tests/screenshots/visser/<SHOTS_DIR>/
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { trackErrors, checkErrors, SHOT_DIR } = require('./helpers');
const { setup, shoreSpots, poseFisher } = require('./visser-helpers');

const OUT = path.join(SHOT_DIR, 'visser', process.env.SHOTS_DIR || 'huidig');

test('@visual visser: fasen en close-ups', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop' && !process.env.MOBILE_SHOTS, 'close-ups op desktop');
  test.setTimeout(300_000);
  const errors = trackErrors(page);
  await setup(page, 1234567);
  fs.mkdirSync(OUT, { recursive: true });
  const shot = async name => page.screenshot({ path: path.join(OUT, `${info.project.name === 'desktop' ? '' : info.project.name + '-'}${name}.png`) });
  const spots = await shoreSpots(page, 4);
  expect(spots.length).toBeGreaterThan(0);
  const sp = spots[0];
  // overzicht zoals de schermafbeelding van de gebruiker
  await poseFisher(page, sp, { u: 0.55, dist: 3.4, pitch: 0.85, yaw: 2.4 });
  await shot('0-overzicht');
  // de fasen
  const phases = [['1-uitwerpen-achter', 0.04], ['2-uitwerpen-voor', 0.12], ['3-dobber-landt', 0.2], ['4-wachten', 0.5], ['5-beet', 0.8],
    ['6-aanslaan', 0.86], ['7-binnenhalen', 0.93], ['8-vis-uit-water', 0.985]];
  for (const [name, u] of phases) { await poseFisher(page, sp, { u, dist: 2.4, pitch: 0.5 }); await shot(name); }
  await poseFisher(page, sp, { u: null, list: [{ carry: 'fish', u: null }], dist: 1.3, pitch: 0.3, yaw: 0.6, tx: sp.fx, tz: sp.fz, ty: 0.22 });
  await shot('9-vis-in-hand');
  // close-ups: gezicht en kleding, handen en hengel
  await poseFisher(page, sp, { u: 0.5, dist: 0.85, pitch: 0.12, yaw: 0.35, tx: sp.fx, tz: sp.fz, ty: 0.36 });
  await shot('c1-gezicht');
  await poseFisher(page, sp, { u: 0.5, dist: 1.0, pitch: 0.25, yaw: 1.3, tx: sp.fx, tz: sp.fz, ty: 0.22 });
  await shot('c2-handen-zijkant');
  await poseFisher(page, sp, { u: 0.5, dist: 1.5, pitch: 0.45, yaw: 0.6 });
  await shot('c3-hengel-lijn-dobber');
  // verschillende oevers
  for (let i = 1; i < spots.length; i++) { await poseFisher(page, spots[i], { u: 0.45, dist: 3.0, pitch: 0.7 }); await shot(`o${i}-oever`); }
  const unknown = checkErrors(errors, info);
  expect(unknown, unknown.join('\n')).toEqual([]);
});
