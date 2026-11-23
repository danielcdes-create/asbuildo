/**
 * F1 (PLANO-NOVATOS-ROBUSTEZ-EFETIVIDADE.md): primeiro contato enxuto —
 * módulos recolhidos por padrão, primeiro uso nasce no Guiado, e no máximo 1
 * banner de topo por vez. Só se comprova com DOM real (Playwright), mesmo
 * padrão de test/capture-mode-flow.test.js.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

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

/** A sessão vazia não entra na biblioteca; o nome dispara o persist real. */
async function readStoredGuideMode(page) {
  return page.evaluate(async () => {
    const { loadLibrary, loadSessionById } = await import('/js/domain/sessionLibrary.js');
    const library = loadLibrary();
    const session = library.activeId ? loadSessionById(library.activeId) : null;
    return session?.guideViewMode;
  });
}

describe('F1 — primeiro contato enxuto (Playwright)', () => {
  let browser;
  let server;
  let origin;

  before(async () => {
    browser = await chromium.launch({ headless: true });
    server = createAsbuildoServer({ sessionToken: 'first-run-secret' });
    origin = await listen(server);
  });

  after(async () => {
    await browser?.close();
    await closeServer(server);
  });

  it('primeiro uso (onboarding pendente): sessão nasce profissional e módulos ficam recolhidos', async () => {
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !document.body.hasAttribute('data-app-loading'));
      assert.equal(await page.locator('#btn-capture-mode-list').count(), 0);
      assert.equal(await page.locator('#btn-capture-mode-pro').count(), 0);
      const detailsOpen = await page.evaluate(
        () => /** @type {HTMLDetailsElement} */ (document.getElementById('scope-advanced')).open
      );
      assert.equal(detailsOpen, false);
      // Aceite N1: sem o details aberto, o intake fica enxuto no viewport de
      // campo (antes: 5.352 px). O bloco "Onde estou medindo" (obra+cômodo)
      // adiciona ~150–200 px de propósito — teto 3.400 px ainda é ~1,6× menos
      // que o intake original.
      const height = await page.evaluate(() => document.body.scrollHeight);
      assert.ok(height < 3400, `intake de primeiro uso com ${height}px (esperado < 3400)`);
      await page.fill('#room-name', 'Primeiro contato');
      await page.locator('#room-name').dispatchEvent('change');
      assert.equal(await readStoredGuideMode(page), 'pro');
    } finally {
      await page.close();
    }
  });

  it('onboarding concluído: sessão nova continua profissional', async () => {
    const page = await browser.newPage();
    try {
      await page.addInitScript(() => {
        localStorage.setItem('asbuildo_onboarding_done_v1', '1');
      });
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !document.body.hasAttribute('data-app-loading'));
      assert.equal(await page.locator('#btn-capture-mode-list').count(), 0);
      await page.fill('#room-name', 'Contato seguinte');
      await page.locator('#room-name').dispatchEvent('change');
      assert.equal(await readStoredGuideMode(page), 'pro');
    } finally {
      await page.close();
    }
  });

  it('banners de topo: só o de maior prioridade fica visível; dispensar revela o próximo', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      // Onboarding pendente → banner de onboarding visível.
      await page.waitForSelector('#onboarding-banner:not(.hidden)');
      // Simula a chegada de um banner de prioridade maior (multi-aba) pela
      // mesma via real: um evento de storage vindo "de outra aba".
      await page.fill('#room-name', 'Sala Inicial');
      await page.locator('#room-name').dispatchEvent('change');
      await page.evaluate(async () => {
        const { recordTripleMeasure } = await import('/js/domain/session.js');
        const { sessionStorageKey } = await import('/js/domain/sessionLibrary.js');
        const activeId = JSON.parse(localStorage.getItem('asbuildo_library_v1') || '{}').activeId;
        const key = sessionStorageKey(activeId);
        const current = JSON.parse(localStorage.getItem(key) || '{}');
        const sessObj = current.session || current;
        const nextSess = recordTripleMeasure(
          { ...sessObj, roomName: 'Sala Editada em Outra Aba' },
          'wall_1_length',
          3100,
          3100,
          3100
        ).session;
        const raw = JSON.stringify(current.session ? { ...current, session: nextSess } : nextSess);
        localStorage.setItem(key, raw);
        window.dispatchEvent(new StorageEvent('storage', { key, newValue: raw }));
      });
      await page.waitForSelector('#multi-tab-banner:not(.hidden)');
      const state = await page.evaluate(() => ({
        multiTab: !document.getElementById('multi-tab-banner')?.classList.contains('hidden'),
        onboarding: !document.getElementById('onboarding-banner')?.classList.contains('hidden'),
      }));
      assert.equal(state.multiTab, true);
      assert.equal(state.onboarding, false);
      await page.click('#multi-tab-banner-dismiss');
      await page.waitForSelector('#onboarding-banner:not(.hidden)');
      const multiTabGone = await page.evaluate(() =>
        document.getElementById('multi-tab-banner')?.classList.contains('hidden')
      );
      assert.equal(multiTabGone, true);
    } finally {
      await page.close();
    }
  });
});
