/**
 * Helpers de UI para testes Playwright (Fase 1 — diálogo de nome / Ajustes).
 */

/**
 * Cria um novo ambiente pelo diálogo com nome obrigatório.
 * @param {import('playwright').Page} page
 * @param {string} [name='Ambiente teste']
 */
export async function createNewEnvironment(page, name = 'Ambiente teste') {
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
  await page.click('#btn-open-settings');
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
