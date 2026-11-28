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
      renderPhotoEvidenceCoverage(
        (id) => document.getElementById(id),
        session,
        [
          { id: 'blocked', title: 'Ponto inacessível' },
          { id: 'door', title: 'Largura da porta' },
        ],
        {
          openGuideAtStepId: (id) => {
            window.openedEvidenceStep = id;
          },
        }
      );
      document.getElementById('panel-intake').classList.add('hidden');
      document.getElementById('panel-intake').setAttribute('hidden', '');
      document.getElementById('panel-review').classList.remove('hidden');
      document.getElementById('panel-review').removeAttribute('hidden');
    });
    const panel = page.locator('#photo-evidence-coverage');
    await panel.scrollIntoViewIfNeeded();
    assert.match(await panel.innerText(), /1 restrição sem foto/);
    assert.equal(await page.locator('#photo-evidence-details').evaluate((el) => el.open), false);
    await page.locator('#photo-evidence-toggle-summary').click();
    assert.equal(await page.locator('#photo-evidence-details').evaluate((el) => el.open), true);
    assert.equal(
      await page
        .locator('#photo-evidence-groups details[data-evidence-group="state:required"]')
        .evaluate((el) => el.open),
      false
    );
    assert.equal(
      await page
        .locator('#photo-evidence-groups details[data-evidence-group="state:recommended"]')
        .evaluate((el) => el.open),
      false
    );
    await page.locator('[data-photo-group-mode="section"]').click();
    assert.ok(
      (await page.locator('#photo-evidence-groups details[data-evidence-group^="sec:"]').count()) >=
        1
    );
    await page.locator('[data-photo-group-mode="state"]').click();
    await page
      .locator('#photo-evidence-groups details[data-evidence-group="state:required"] > summary')
      .click();
    assert.match(await panel.innerText(), /Prova necessária/);
    await page
      .locator('#photo-evidence-groups details[data-evidence-group="state:recommended"] > summary')
      .click();
    await panel.getByRole('button', { name: /Largura da porta/ }).click();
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
