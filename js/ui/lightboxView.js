// @ts-check
/**
 * DOM do lightbox de fotos (A11Y-01).
 */

/**
 * @param {Document} [doc]
 * @returns {{
 *   box: HTMLElement|null,
 *   img: HTMLImageElement|null,
 *   cap: HTMLElement|null,
 *   prev: HTMLButtonElement|null,
 *   next: HTMLButtonElement|null,
 *   closeBtn: HTMLButtonElement|null,
 *   annotateBtn: HTMLButtonElement|null,
 *   deleteBtn: HTMLButtonElement|null,
 *   downloadBtn: HTMLButtonElement|null,
 * }}
 */
export function getLightboxElements(doc = document) {
  return {
    box: doc.getElementById('photo-lightbox'),
    img: /** @type {HTMLImageElement|null} */ (doc.getElementById('photo-lightbox-img')),
    cap: doc.getElementById('photo-lightbox-caption'),
    prev: /** @type {HTMLButtonElement|null} */ (doc.getElementById('photo-lightbox-prev')),
    next: /** @type {HTMLButtonElement|null} */ (doc.getElementById('photo-lightbox-next')),
    closeBtn: /** @type {HTMLButtonElement|null} */ (
      doc.querySelector('#photo-lightbox .photo-lightbox-close')
    ),
    annotateBtn: /** @type {HTMLButtonElement|null} */ (
      doc.getElementById('photo-lightbox-annotate')
    ),
    deleteBtn: /** @type {HTMLButtonElement|null} */ (doc.getElementById('photo-lightbox-delete')),
    downloadBtn: /** @type {HTMLButtonElement|null} */ (
      doc.getElementById('photo-lightbox-download')
    ),
  };
}

/**
 * @param {HTMLElement} root
 * @returns {HTMLElement[]}
 */
export function listLightboxFocusables(root) {
  if (!root) return [];
  const sel =
    'button:not([disabled]):not([aria-hidden="true"]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  return /** @type {HTMLElement[]} */ (
    [...root.querySelectorAll(sel)].filter((el) => {
      const style = window.getComputedStyle(el);
      return style.visibility !== 'hidden' && style.display !== 'none';
    })
  );
}

/**
 * @param {ReturnType<typeof getLightboxElements>} els
 * @param {{ src: string, caption: string }} item
 * @param {number} index
 * @param {number} total
 * @param {boolean} [annotatable]
 * @param {boolean} [deletable]
 */
export function renderLightboxSlide(
  els,
  item,
  index,
  total,
  annotatable = false,
  deletable = false
) {
  if (!els.img || !item) return;
  els.img.src = item.src;
  els.img.alt = item.caption || 'Foto ampliada';
  const caption = total > 1 ? `${item.caption} · ${index + 1}/${total}` : item.caption || '';
  if (els.cap) els.cap.textContent = caption;
  const multi = total > 1;
  for (const btn of [els.prev, els.next]) {
    if (!btn) continue;
    btn.hidden = !multi;
    btn.style.visibility = multi ? 'visible' : 'hidden';
    btn.tabIndex = multi ? 0 : -1;
    btn.setAttribute('aria-hidden', multi ? 'false' : 'true');
    btn.disabled = !multi;
  }
  if (els.annotateBtn) {
    els.annotateBtn.hidden = !annotatable;
    els.annotateBtn.setAttribute('aria-hidden', annotatable ? 'false' : 'true');
  }
  if (els.deleteBtn) {
    els.deleteBtn.hidden = !deletable;
    els.deleteBtn.setAttribute('aria-hidden', deletable ? 'false' : 'true');
  }
}
