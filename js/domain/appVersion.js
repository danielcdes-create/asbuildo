// @ts-check
/**
 * Versão semântica da aplicação exibida no shell (mantida em paridade com package.json).
 */
export const APP_VERSION = '2.1.12';

/**
 * @param {string} [version]
 * @returns {string}
 */
export function formatAppVersionBadge(version = APP_VERSION) {
  const clean = String(version || APP_VERSION)
    .trim()
    .replace(/^v/i, '');
  return `v${clean}`;
}
