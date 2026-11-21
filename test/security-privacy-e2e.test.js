import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

import { createAsbuildoServer } from '../scripts/dev-server.mjs';
import { openIntakeAdjustLater } from './helpers/intakeAdjustLater.js';

const PHOTO =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const PHOTO_BASE64 = PHOTO.slice(PHOTO.indexOf(',') + 1);

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return `http://127.0.0.1:${address.port}`;
}

async function closeServer(server) {
  if (!server.listening) return;
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

describe('privacidade e aplicação explícita da IA no browser', () => {
  let browser;

  before(async () => {
    browser = await chromium.launch({ headless: true });
  });

  after(async () => {
    await browser?.close();
  });

  it('bloqueia sem consentimento, não autoaplica, confirma diff e limpa tudo', async () => {
    const previousKey = process.env.XAI_API_KEY;
    const previousBase = process.env.XAI_BASE_URL;
    const previousAllow = process.env.ASBUILDO_ALLOW_CUSTOM_XAI_BASE;
    process.env.XAI_API_KEY = 'xai-e2e-only';
    delete process.env.XAI_BASE_URL;
    delete process.env.ASBUILDO_ALLOW_CUSTOM_XAI_BASE;
    let upstreamCalls = 0;
    const analysis = {
      summary: 'Ambiente com bancada.',
      confidence: 0.9,
      elements: {
        wall: { present: true, count: 4, notes: '' },
        width: { present: true, count: 1, notes: '' },
        counter: { present: true, count: 1, notes: '' },
      },
      omitModules: [],
      suggestedProfileId: 'generic',
    };
    const server = createAsbuildoServer({
      sessionToken: 'privacy-e2e-secret',
      fetchImpl: async (url) => {
        upstreamCalls += 1;
        if (String(url).endsWith('/images/edits')) {
          return new Response(
            JSON.stringify({
              data: [{ b64_json: PHOTO_BASE64, mime_type: 'image/png' }],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (String(url).endsWith('/responses') || String(url).endsWith('/chat/completions')) {
          return new Response(
            JSON.stringify({
              status: 'completed',
              output: [
                {
                  type: 'message',
                  content: [{ type: 'output_text', text: JSON.stringify(analysis) }],
                },
              ],
              choices: [{ message: { content: JSON.stringify(analysis) } }],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response('{}', { status: 404 });
      },
    });
    const origin = await listen(server);
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.evaluate(async (photo) => {
        const { createSession, setBasicDescription, setWidePhoto } =
          await import('/js/domain/session.js');
        const { saveSessionToLibrary } = await import('/js/domain/sessionLibrary.js');
        let session = createSession({ profileId: 'essential' });
        session = setBasicDescription(session, 'Ambiente E2E');
        session = setWidePhoto(session, photo, 'e2e.png');
        saveSessionToLibrary(session);
      }, PHOTO);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.evaluate(() => {
        document.getElementById('onboarding-dialog')?.close?.();
        document.body.removeAttribute('inert');
      });
      await openIntakeAdjustLater(page);
      await page.locator('#ai-scope-panel > summary').click();
      await page.waitForSelector('#btn-ai-pipeline');
      assert.equal(await page.isChecked('[data-module="counter"]'), false);

      await page.click('#btn-ai-pipeline');
      await page.locator('dialog.app-modal[open] [data-modal-action="cancel"]').click();
      await page.waitForFunction(() =>
        document.querySelector('#ai-scope-status')?.textContent?.includes('Análise bloqueada')
      );
      assert.equal(upstreamCalls, 0);
      assert.equal(await page.isChecked('#ai-photo-consent'), false);

      await page.click('#btn-ai-pipeline');
      await page.locator('dialog.app-modal[open] [data-modal-action="confirm"]').click();
      await page.waitForSelector('#ai-scope-summary:not(.hidden)').catch(async (error) => {
        throw new Error(
          error.message + '\nSTATUS: ' + (await page.textContent('#ai-scope-status'))
        );
      });
      await page.waitForFunction(() =>
        document
          .querySelector('#ai-scope-summary')
          ?.textContent?.includes('Sugestão ainda NÃO aplicada')
      );
      assert.equal(await page.isChecked('#ai-photo-consent'), true);
      assert.equal(await page.isChecked('[data-module="counter"]'), false);
      assert.equal(upstreamCalls, 2);
      assert.equal(await page.isEnabled('#btn-ai-apply'), true);

      await page.click('#btn-ai-apply');
      await page.waitForSelector('#ai-diff-panel:not(.hidden)');
      const diffPanelText = await page.textContent('#ai-diff-list');
      assert.match(diffPanelText, /Bancada/i);
      await page.click('#btn-ai-diff-apply');
      await page.waitForFunction(
        () => document.querySelector('[data-module="counter"]')?.checked === true
      );

      await page.evaluate(async () => {
        localStorage.setItem('asbuildo_extra_test', 'remove');
        localStorage.setItem('foreign_key', 'keep');
        await caches.open('asbuildo-e2e-private');
        await caches.open('foreign-cache');
      });
      // Privacidade / limpar dados mora em ⚙ Ajustes (Fase 1 UI)
      await page.click('#btn-open-settings');
      await page.waitForSelector('#panel-settings:not(.hidden)');
      await page.click('#btn-clear-all-data');
      await page.locator('dialog.app-modal[open] .app-modal-input').fill('ASBUILDO');
      await page.locator('dialog.app-modal[open] [data-modal-action="confirm"]').click();
      await page.waitForFunction(() =>
        document.querySelector('#privacy-status')?.textContent?.includes('Limpeza concluída')
      );
      const remaining = await page.evaluate(async () => ({
        local: Object.keys(localStorage),
        session: Object.keys(sessionStorage),
        caches: await caches.keys(),
        foreign: localStorage.getItem('foreign_key'),
      }));
      assert.deepEqual(
        remaining.local.filter((key) => key.startsWith('asbuildo_')),
        []
      );
      assert.deepEqual(
        remaining.session.filter((key) => key.startsWith('asbuildo_')),
        []
      );
      assert.deepEqual(
        remaining.caches.filter((key) => key.toLowerCase().startsWith('asbuildo')),
        []
      );
      assert.equal(remaining.foreign, 'keep');
      assert.ok(remaining.caches.includes('foreign-cache'));
      assert.equal(await page.isChecked('#ai-photo-consent'), false);
      assert.match(await page.textContent('#btn-download-session-intake'), /sem mídia|padrão/i);
      assert.match(await page.textContent('#btn-download-session-media-intake'), /com mídia/i);
    } finally {
      await context.close();
      await closeServer(server);
      if (previousKey == null) delete process.env.XAI_API_KEY;
      else process.env.XAI_API_KEY = previousKey;
      if (previousBase == null) delete process.env.XAI_BASE_URL;
      else process.env.XAI_BASE_URL = previousBase;
      if (previousAllow == null) delete process.env.ASBUILDO_ALLOW_CUSTOM_XAI_BASE;
      else process.env.ASBUILDO_ALLOW_CUSTOM_XAI_BASE = previousAllow;
    }
  });
});
