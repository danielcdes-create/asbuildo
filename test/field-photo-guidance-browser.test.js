import test from 'node:test';
import { testScreenshotPath } from './helpers/screenshotPath.js';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

test('orientação fotográfica acompanha a etapa e preenche a evidência de NÃO MEDIDO', async () => {
  const server = createAsbuildoServer({ sessionToken: 'field-photo-guidance' });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.route('**/js/app.js', (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: `
          import {createAppContext} from '/js/app/createAppContext.js';
          import {createDomShell} from '/js/app/shell/domShell.js';
          const ctx=createAppContext(),ui=createDomShell(ctx);
          window.fieldPhotoTest={ctx,ui};ui.wire();`,
      })
    );
    await page.goto(`http://127.0.0.1:${server.address().port}`, {
      waitUntil: 'domcontentloaded',
    });
    await page.waitForFunction(() => window.fieldPhotoTest);
    await page
      .locator('#btn-onboarding-cancel')
      .click({ force: true })
      .catch(() => {});
    await page.keyboard.press('Escape');
    await page.evaluate(async () => {
      const { createSession, setWidePhoto, emptyMeasureEntry } =
        await import('/js/domain/session.js');
      const { markOnboardingCompleted } = await import('/js/domain/fieldPrefs.js');
      markOnboardingCompleted();
      document.getElementById('onboarding-dialog')?.setAttribute('hidden', '');
      document.getElementById('onboarding-dialog')?.classList.add('hidden');
      const id = 'window_1_width';
      let session = setWidePhoto(
        createSession({ profileId: 'generic' }),
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
      );
      session = {
        ...session,
        roomName: 'Suíte',
        basicDescription: 'Suíte',
        guideViewMode: 'list',
        measures: {
          ...session.measures,
          [id]: {
            ...emptyMeasureEntry(id),
            status: 'unmeasured',
            measureLater: true,
            unmeasuredReason: 'Batente impede o acesso',
          },
        },
      };
      window.fieldPhotoTest.ctx.store.setState({ session });
      window.fieldPhotoTest.ui.openGuideAtStepId(id);
    });

    await page.locator('[aria-controls="info-step-att"]').click();
    const guidance = page.locator('#step-photo-guidance');
    await guidance.waitFor({ state: 'visible' });
    assert.match(await guidance.textContent(), /Foto recomendada · Vão e abertura/);
    assert.match(await guidance.textContent(), /vista frontal/i);
    assert.match(await guidance.textContent(), /NÃO MEDIDO: fotografe a restrição/i);
    assert.equal(await page.locator('#unmeasured-form').isVisible(), true);
    await guidance.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: testScreenshotPath('artifacts/foto-inteligente-orientacao-mobile.png'),
    });

    const image = Buffer.from(
      await page.evaluate(() => {
        const canvas = document.createElement('canvas');
        canvas.width = 160;
        canvas.height = 120;
        const context = canvas.getContext('2d');
        context.fillStyle = '#ddd';
        context.fillRect(0, 0, 160, 120);
        context.fillStyle = '#333';
        context.fillRect(30, 20, 100, 80);
        return canvas.toDataURL('image/png').split(',')[1];
      }),
      'base64'
    );
    const chooserPromise = page.waitForEvent('filechooser');
    await page.evaluate(() => document.getElementById('btn-step-photo-gallery')?.click());
    const chooser = await chooserPromise;
    await chooser.setFiles({ name: 'batente-bloqueado.png', mimeType: 'image/png', buffer: image });
    await page.waitForFunction(() => {
      const session = window.fieldPhotoTest.ctx.store.getState().session;
      const measure = session.measures.window_1_width;
      return (
        measure?.attachments?.length === 1 ||
        Object.values(session.measurementPhotos || {}).some(
          (photo) => photo.ownerStepId === 'window_1_width' && !photo.deleted
        )
      );
    });
    await page.waitForFunction(() =>
      document.querySelector('#unmeasured-evidence')?.value.includes('batente-bloqueado.png')
    );
    assert.equal(await page.locator('.measurement-photo-badge').textContent(), 'Cotar');
    const recoverWidth = await page
      .locator('[data-recover-photos]')
      .evaluate((button) => button.getBoundingClientRect().width);
    assert.ok(recoverWidth >= 180, `botão de recuperação estreito: ${recoverWidth}px`);
    assert.match(await page.inputValue('#unmeasured-evidence'), /Foto desta etapa/);
    assert.match(await page.locator('#measure-msg').textContent(), /referência da restrição/i);
    await guidance.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: testScreenshotPath('artifacts/foto-inteligente-campo-mobile.png'),
    });
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
