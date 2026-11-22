import { before, after, it } from 'node:test';
import { testScreenshotPath } from './helpers/screenshotPath.js';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
import { gotoOrigin } from './helpers/uiActions.js';
import { createSession, recordTripleMeasure } from '../js/domain/session.js';
import { addProWall, toggleProWallDetail, closeProSequence } from '../js/domain/proSequence.js';
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
let browser, server, origin;
before(async () => {
  browser = await chromium.launch({ headless: true });
  server = createAsbuildoServer({ sessionToken: 'shared-elements-test' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = 'http://127.0.0.1:' + server.address().port;
});
after(async () => {
  await browser?.close();
  if (server) await new Promise((resolve) => server.close(resolve));
});
const measure = (s, id, mm) => recordTripleMeasure(s, id, mm, mm, mm).session;
function fixture() {
  let s = createSession({ profileId: 'generic' });
  for (const [i, mm] of [4000, 3000, 4000, 3000].entries()) {
    s = addProWall(s).session;
    s = measure(s, `pro_wall_${i + 1}_length`, mm);
  }
  s = measure(s, 'pro_ceiling_height_default', 2600);
  s = toggleProWallDetail(s, 'prow_2', 'ceilingDrop', true);
  for (const [suffix, mm] of Object.entries({ start: 0, end: 3000, depth: 250, projection: 400 }))
    s = measure(s, 'pro_wall_2_ceiling_drop_' + suffix, mm);
  return {
    ...closeProSequence(s),
    guideViewMode: 'pro',
    stage: 'guided_measure',
    basicDescription: 'Rebaixo compartilhado da janela',
    widePhotoDataUrl: PNG,
    widePhotoName: 'room.png',
  };
}
async function reveal(locator) {
  await locator.evaluate((el) => {
    for (let p = el.parentElement; p; p = p.parentElement)
      if (p.tagName === 'DETAILS') p.open = true;
  });
}
async function confirm(page, mm) {
  for (const id of ['r1', 'r2', 'r3']) await page.fill('#' + id, String(mm));
  await page.click('#btn-field-confirm');
  await page.waitForSelector('#pro-guide-view:not(.hidden)');
  if (await page.locator('.pro-turn-continue').isVisible())
    await page.locator('.pro-turn-continue').click();
}
it('celular: editar pela parede afetada atualiza o original, planta e teto; remover limpa todas as vistas', async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } }),
    errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(10000);
  try {
    await gotoOrigin(page, origin);
    await page.setInputFiles('#session-file-input', {
      name: 'shared.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ format: 'asbuildo-session-v1', session: fixture() })),
    });
    await page.waitForSelector('#pro-guide-view:not(.hidden)');
    const wall = page.locator('#pro-wall-1');
    await wall.locator(':scope > summary').click();
    const contact = () => page.locator('#pro-wall-1 [data-shared-contact="prow_2:ceilingDrop"]');
    assert.match(await contact().textContent(), /400 mm/);
    assert.equal(
      await page.locator('#pro-plan-preview [data-shared-source="prow_2:ceilingDrop"]').count(),
      1
    );
    await wall.locator('.pro-elevation-preview').screenshot({
      path: testScreenshotPath('artifacts/rebaixo-compartilhado-parede-1.png'),
      style: '#app-topbar,#pro-action-bar,#field-action-bar{visibility:hidden!important}',
    });
    await reveal(contact().locator('button'));
    await contact().locator('button').click();
    assert.match(await page.locator('#step-title').textContent(), /Parede 2/i);
    assert.equal(await page.inputValue('#r1'), '0');
    await confirm(page, 150);
    const depth = page
      .locator('#pro-wall-2 [data-edit-id="pro_wall_2_ceiling_drop_projection"]')
      .first();
    await reveal(depth);
    await depth.click();
    await confirm(page, 650);
    assert.match(await contact().textContent(), /650 mm/);
    assert.equal(
      await page.locator('#pro-wall-3 [data-shared-contact="prow_2:ceilingDrop"]').count(),
      0
    );
    const surfaces = page.locator('.pro-shared-surfaces');
    await surfaces.locator(':scope > summary').click();
    assert.ok((await surfaces.locator('[data-shared-source="prow_2:ceilingDrop"]').count()) > 0);
    await surfaces.screenshot({
      path: testScreenshotPath('artifacts/rebaixo-compartilhado-piso-teto.png'),
      style: '#app-topbar,#pro-action-bar,#field-action-bar{visibility:hidden!important}',
    });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    const remove = page
      .locator('#pro-wall-2 [data-wall-detail="ceilingDrop"][data-wall-detail-off="1"]')
      .first();
    await reveal(remove);
    await remove.click();
    assert.equal(await page.locator('[data-shared-source="prow_2:ceilingDrop"]').count(), 0);
    await page.reload();
    await page.waitForSelector('#pro-guide-view:not(.hidden)');
    assert.equal(await page.locator('[data-shared-source="prow_2:ceilingDrop"]').count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
});
