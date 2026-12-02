// @ts-check
/** Ajuda complementar: conteúdo HTML produzido e escapado pelo componente chamador. */
export function contextHelpHtml(title, bodyHtml) {
  const label = String(title).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
  return `<details class="context-help"><summary>${label}</summary>${bodyHtml}</details>`;
}
