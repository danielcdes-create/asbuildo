/** Abre o painel “Ajustar depois” do Escopo (começa fechado). */
export async function openIntakeAdjustLater(page) {
  await page.locator('#intake-adjust-later').evaluate((el) => {
    /** @type {HTMLDetailsElement} */ (el).open = true;
  });
}

/**
 * Identidade visível na faixa obrigatória. Notas (`#description`) ficam em
 * Ajustar depois e não substituem o nome do local.
 * @param {import('playwright').Page} page
 * @param {string} name
 */
export async function fillIntakeIdentity(page, name) {
  await page.locator('#room-name').fill(name);
}
