/**
 * Helpers de UI para testes Playwright (Fase 1 — diálogo de nome / Ajustes).
 */

/**
 * Espera o boot (body deixa de estar inert / data-app-loading) e fecha o
 * onboarding. Sem isto, cliques no chrome falham sob concorrência Playwright
 * (`<html>` intercepta pointer events) e `window.audit` após reload estoura 30s.
 * @param {import('playwright').Page} page
 * @param {{ auditGlobal?: string }} [opts]
 */
export async function awaitAppReady(page, opts = {}) {
  const auditGlobal = opts.auditGlobal || '';
  await page.waitForFunction(
    (flag) => {
      const body = document.body;
      if (!body) return false;
      if (body.hasAttribute('data-app-loading') || body.hasAttribute('inert')) return false;
      if (flag && !window[flag]) return false;
      return true;
    },
    auditGlobal,
    { timeout: 60000 }
  );
  await page.evaluate(() => {
    const dlg = document.getElementById('onboarding-dialog');
    if (dlg && typeof dlg.close === 'function') dlg.close();
    document.body?.removeAttribute('inert');
    document.body?.removeAttribute('data-app-loading');
  });
}

/**
 * Navegação de E2E sob carga (c8 + concorrência 4): `load` estoura 10s.
 * Usa DOMContentLoaded e espera o boot.
 * @param {import('playwright').Page} page
 * @param {string} origin
 * @param {{ auditGlobal?: string, timeout?: number }} [opts]
 */
export async function gotoOrigin(page, origin, opts = {}) {
  await page.goto(origin, {
    waitUntil: 'domcontentloaded',
    timeout: opts.timeout ?? 60000,
  });
  await awaitAppReady(page, opts);
}

/**
 * Cria um novo ambiente pelo diálogo com nome obrigatório.
 * @param {import('playwright').Page} page
 * @param {string} [name='Ambiente teste']
 */
export async function createNewEnvironment(page, name = 'Ambiente teste') {
  await awaitAppReady(page);
  // "+ Novo ambiente" vive na Home (§2 da UX spec) — abre a Home primeiro se
  // ainda não estiver visível (idempotente: no-op se já estiver aberta).
  const homeVisible = await page.evaluate(() => {
    const p = document.getElementById('panel-home');
    return Boolean(p && !p.classList.contains('hidden'));
  });
  if (!homeVisible) {
    await page.click('#btn-open-home');
    await page.waitForSelector('#panel-home:not(.hidden)');
  }
  await page.click('#btn-new-environment');
  await page.waitForSelector('#new-env-dialog:not(.hidden)');
  await page.fill('#new-env-name', name);
  await page.click('#btn-new-env-confirm');
  await page.waitForFunction(() => {
    const dlg = document.getElementById('new-env-dialog');
    return !dlg || dlg.classList.contains('hidden') || dlg.hasAttribute('hidden');
  });
  await page.waitForSelector('#panel-intake:not(.hidden)');
}

/**
 * Abre o painel ⚙ Ajustes.
 * @param {import('playwright').Page} page
 */
export async function openSettings(page) {
  await awaitAppReady(page);
  await page.locator('#btn-open-settings').click({ timeout: 15000 });
  await page.waitForSelector('#panel-settings:not(.hidden)');
}

/**
 * Fecha Ajustes (aplica form → sessão).
 * @param {import('playwright').Page} page
 */
export async function closeSettings(page) {
  await page.click('#btn-settings-back');
  await page.waitForFunction(() => {
    const p = document.getElementById('panel-settings');
    return !p || p.classList.contains('hidden') || p.hasAttribute('hidden');
  });
}

/**
 * Define locale via Ajustes e re-aplica chrome i18n.
 * @param {import('playwright').Page} page
 * @param {'pt-BR'|'en-US'} locale
 */
export async function setLocaleViaSettings(page, locale) {
  await openSettings(page);
  await page.selectOption('#cfg-locale', locale);
  await page.evaluate(async (loc) => {
    const { applyChromeI18n } = await import('/js/domain/i18n.js');
    applyChromeI18n(document, loc);
  }, locale);
  await closeSettings(page);
}
