import { test } from 'node:test';
import { testScreenshotPath } from './helpers/screenshotPath.js';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

test('revisão mostra cobertura fotográfica legível e retorna à etapa', async () => {
  const server = createAsbuildoServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.evaluate(async () => {
      const { createSession } = await import('/js/domain/session.js');
      const { renderPhotoEvidenceCoverage } = await import('/js/ui/reviewView.js');
      const session = createSession();
      session.measures = {
        blocked: { status: 'unmeasured', attachments: [] },
        door: { status: 'ok', asBuiltMm: 800, attachments: [] },
      };
      window.renderPhotoCoverage = () =>
        renderPhotoEvidenceCoverage(
          (id) => document.getElementById(id),
          session,
          [
            { id: 'blocked', title: 'Ponto inacessível', section: 'Condições e apoios' },
            { id: 'door', title: 'Largura da porta', section: 'Portas e janelas' },
          ],
          {
            openGuideAtStepId: (id) => {
              window.openedEvidenceStep = id;
            },
          }
        );
      window.renderPhotoCoverage();
      document.getElementById('panel-intake').classList.add('hidden');
      document.getElementById('panel-intake').setAttribute('hidden', '');
      document.getElementById('panel-review').classList.remove('hidden');
      document.getElementById('panel-review').removeAttribute('hidden');
    });
    const panel = page.locator('#photo-evidence-coverage');
    await panel.scrollIntoViewIfNeeded();
    assert.match(await panel.innerText(), /1 restrição sem foto/);
    const outerDetails = panel.locator('> details.review-collapsible-details');
    const blocked = panel.locator('details[data-evidence-group="Condições e apoios"]');
    const doors = panel.locator('details[data-evidence-group="Portas e janelas"]');
    assert.equal(await panel.locator('details[open]').count(), 0);
    assert.equal(await outerDetails.evaluate((el) => el.open), false);
    assert.equal(await panel.locator('#photo-evidence-groups summary').count(), 2);
    assert.equal(
      await panel.getByRole('button', { name: /Por situação|Por seção|Recolher grupos/ }).count(),
      0
    );
    await outerDetails.locator('> summary').click();
    assert.equal(await outerDetails.evaluate((el) => el.open), true);
    assert.equal(await panel.locator('#photo-evidence-groups details[open]').count(), 0);
    assert.deepEqual(await panel.locator('details.has-pendency > summary').allTextContents(), [
      'Condições e apoios (1)',
    ]);
    await blocked.locator('summary').click();
    assert.match(await blocked.innerText(), /Prova necessária/);
    await blocked.locator('summary').click();
    assert.equal(await blocked.evaluate((el) => el.open), false);

    await doors.locator('summary').press('Enter');
    assert.equal(await doors.evaluate((el) => el.open), true);
    await page.evaluate(() => window.renderPhotoCoverage());
    assert.equal(await doors.evaluate((el) => el.open), true);
    await doors.getByRole('button', { name: /Largura da porta/ }).click();
    assert.equal(await page.evaluate(() => window.openedEvidenceStep), 'door');
    const overflow = await panel.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
    assert.equal(overflow, false);
    await page.screenshot({
      path: testScreenshotPath('artifacts/cobertura-fotografica-revisao-mobile.png'),
    });
  } finally {
    if (browser) await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
