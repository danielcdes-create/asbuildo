// @ts-check
/**
 * Lightbox acessível de fotos (A11Y-01): foco inicial, trap, Escape, setas, inert.
 */

import { inspectImageDataUrl, isSafeImageDataUrl } from '../domain/mediaPolicy.js';
import {
  getLightboxElements,
  listLightboxFocusables,
  renderLightboxSlide,
} from './lightboxView.js';
import { confirmDialog } from './appModal.js';

/** @typedef {{ src: string, caption: string, id?: string, fileName?: string }} LightboxItem */

/** @type {LightboxItem[]} */
let lightboxItems = [];
let lightboxIndex = 0;
/** @type {HTMLElement|null} */
let openerElement = null;
/** @type {((index: number, item: { src: string, caption: string, id?: string }) => void)|null} */
let onAnnotate = null;
/** @type {((index: number, item: { src: string, caption: string, id?: string }) => unknown)|null} */
let onRemove = null;
let confirmBeforeRemove = true;
/** @type {((blob: Blob, name: string) => Promise<any> | any)|null} */
let onDownload = null;
/** @type {((index: number, item: LightboxItem) => void)|null} */
let onIndexChange = null;
/** @type {Array<{ el: Element, inert: boolean, ariaHidden: string|null, tabIndex: string|null }>} */
let backgroundState = [];
let savedBodyOverflow = '';
/** @type {((ev: KeyboardEvent) => void)|null} */
let keyHandler = null;

/**
 * @param {Document} doc
 */
function lockBackground(doc) {
  backgroundState = [];
  const box = doc.getElementById('photo-lightbox');
  const skip = new Set(['photo-lightbox', 'photo-annotator']);
  for (const child of doc.body.children) {
    if (!(child instanceof HTMLElement) || skip.has(child.id) || child === box) continue;
    const entry = {
      el: child,
      inert: child.inert,
      ariaHidden: child.getAttribute('aria-hidden'),
      tabIndex: child.getAttribute('tabindex'),
    };
    backgroundState.push(entry);
    try {
      child.inert = true;
    } catch {
      child.setAttribute('aria-hidden', 'true');
      if (!child.hasAttribute('tabindex')) child.setAttribute('tabindex', '-1');
    }
  }
}

/**
 */
function unlockBackground() {
  for (const entry of backgroundState) {
    const el = /** @type {HTMLElement} */ (entry.el);
    try {
      el.inert = entry.inert;
    } catch {
      /* ignore */
    }
    if (entry.ariaHidden == null) el.removeAttribute('aria-hidden');
    else el.setAttribute('aria-hidden', entry.ariaHidden);
    if (entry.tabIndex == null) el.removeAttribute('tabindex');
    else el.setAttribute('tabindex', entry.tabIndex);
  }
  backgroundState = [];
}

/**
 * @param {HTMLElement} box
 */
function focusInitial(box) {
  const els = getLightboxElements(box.ownerDocument);
  const focusables = listLightboxFocusables(box);
  const preferred =
    els.closeBtn && focusables.includes(els.closeBtn) ? els.closeBtn : focusables[0];
  (preferred || box).focus?.({ preventScroll: true });
}

function refreshLightboxView() {
  const doc = document;
  const els = getLightboxElements(doc);
  const it = lightboxItems[lightboxIndex];
  if (!els.box || !it) return;
  renderLightboxSlide(
    els,
    it,
    lightboxIndex,
    lightboxItems.length,
    Boolean(onAnnotate),
    Boolean(onRemove)
  );
  els.box.querySelector('.photo-lightbox-panel')?.scrollTo(0, 0);
}

function lightboxStep(delta) {
  if (lightboxItems.length < 2) return;
  lightboxIndex = (lightboxIndex + delta + lightboxItems.length) % lightboxItems.length;
  refreshLightboxView();
  onIndexChange?.(lightboxIndex, lightboxItems[lightboxIndex]);
}

/**
 * @param {LightboxItem[]} items
 * @param {number} [startIndex]
 * @param {HTMLElement|null} [opener]
 * @param {{
 *   onAnnotate?: (index: number, item: { src: string, caption: string, id?: string }) => void,
 *   onRemove?: (index: number, item: { src: string, caption: string, id?: string }) => unknown,
 *   confirmRemove?: boolean,
 *   onDownload?: (blob: Blob, name: string) => unknown,
 *   onIndexChange?: (index: number, item: LightboxItem) => void,
 * }} [opts]
 */
export function openPhotoLightbox(items, startIndex = 0, opener = null, opts = {}) {
  const list = (items || []).filter((it) => isSafeImageDataUrl(it?.src));
  if (!list.length) return;
  const alreadyOpen = backgroundState.length > 0;
  lightboxItems = list;
  lightboxIndex = Math.max(0, Math.min(startIndex, list.length - 1));
  if (opener instanceof HTMLElement) {
    openerElement = opener;
  } else if (!alreadyOpen) {
    openerElement = /** @type {HTMLElement|null} */ (document.activeElement);
  }
  onAnnotate = typeof opts?.onAnnotate === 'function' ? opts.onAnnotate : null;
  onRemove = typeof opts?.onRemove === 'function' ? opts.onRemove : null;
  confirmBeforeRemove = opts?.confirmRemove !== false;
  onDownload = typeof opts?.onDownload === 'function' ? opts.onDownload : null;
  onIndexChange = typeof opts?.onIndexChange === 'function' ? opts.onIndexChange : null;

  const els = getLightboxElements();
  if (!els.box) return;
  document.getElementById('photo-lightbox-bind-wrap')?.classList.add('hidden');
  els.box.hidden = false;
  els.box.classList.remove('hidden');
  refreshLightboxView();
  onIndexChange?.(lightboxIndex, lightboxItems[lightboxIndex]);
  if (!alreadyOpen) {
    lockBackground(document);
    try {
      savedBodyOverflow = document.body.style.overflow || '';
      document.body.style.overflow = 'hidden';
    } catch {
      /* ignore */
    }
  }
  focusInitial(els.box);
}

export function closePhotoLightbox() {
  const els = getLightboxElements();
  if (!els.box) return;
  const wasLocked = backgroundState.length > 0;
  els.box.classList.add('hidden');
  els.box.hidden = true;
  lightboxItems = [];
  lightboxIndex = 0;
  onAnnotate = null;
  onRemove = null;
  confirmBeforeRemove = true;
  onDownload = null;
  onIndexChange = null;
  document.getElementById('photo-lightbox-bind-wrap')?.classList.add('hidden');
  unlockBackground();
  if (wasLocked) {
    try {
      document.body.style.overflow = savedBodyOverflow;
      savedBodyOverflow = '';
    } catch {
      /* ignore */
    }
  }
  const restore = openerElement;
  openerElement = null;
  if (restore instanceof HTMLElement && document.contains(restore)) {
    restore.focus({ preventScroll: true });
  }
}

/** Baixa os mesmos bytes exibidos, preservando o nome e corrigindo a extensão pelo MIME. */
function downloadCurrentImage() {
  const item = lightboxItems[lightboxIndex];
  const image = inspectImageDataUrl(item?.src);
  if (!item || !image.ok) return;
  const extensions = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
  };
  const base =
    String(item.fileName || 'imagem-asbuildo')
      .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, '-')
      .replace(/\.(?:jpe?g|png|webp|gif|heic|heif|avif)$/i, '')
      .replace(/^[.\s]+|[.\s]+$/g, '')
      .slice(0, 120) || 'imagem-asbuildo';
  const fileName = `${base}.${extensions[image.mime]}`;
  if (typeof onDownload === 'function') {
    const commaIdx = image.dataUrl.indexOf(',');
    if (commaIdx > 0) {
      try {
        const raw = globalThis.atob(image.dataUrl.slice(commaIdx + 1));
        const bytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
        void onDownload(new Blob([bytes], { type: image.mime }), fileName);
        return;
      } catch {
        /* fallback to <a download> */
      }
    }
  }
  const link = document.createElement('a');
  link.href = image.dataUrl;
  link.download = fileName;
  link.hidden = true;
  getLightboxElements().box?.appendChild(link);
  link.click();
  link.remove();
}

/**
 * @param {Document} [root]
 */
export function wirePhotoLightbox(root = document) {
  if (/** @type {any} */ (root).__asbuildoLightbox) return;
  /** @type {any} */ (root).__asbuildoLightbox = true;

  root.querySelectorAll('#photo-lightbox [data-lightbox-close]').forEach((el) => {
    el.addEventListener('click', () => closePhotoLightbox());
  });
  root.getElementById('photo-lightbox-prev')?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    lightboxStep(-1);
  });
  root.getElementById('photo-lightbox-next')?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    lightboxStep(1);
  });
  getLightboxElements(root).downloadBtn?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    downloadCurrentImage();
  });
  getLightboxElements(root).annotateBtn?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    // Fecha o lightbox ANTES de chamar onAnnotate: lockBackground() marca
    // #photo-annotator (irmão de #photo-lightbox no body) como inert
    // enquanto o lightbox está aberto, deixando o anotador aberto porém
    // travado para clique/teclado — fechando primeiro, unlockBackground()
    // libera o overlay do anotador antes dele aparecer.
    const cb = onAnnotate;
    const idx = lightboxIndex;
    const item = lightboxItems[idx];
    closePhotoLightbox();
    cb?.(idx, item);
  });
  getLightboxElements(root).deleteBtn?.addEventListener('click', async (ev) => {
    ev.stopPropagation();
    const cb = onRemove;
    const idx = lightboxIndex;
    const item = lightboxItems[idx];
    if (!cb || !item) return;
    if (confirmBeforeRemove) {
      const ok = await confirmDialog('Excluir esta foto? Não dá para desfazer.');
      if (!ok) return;
      closePhotoLightbox();
      cb(idx, item);
    } else {
      const removed = await Promise.resolve(cb(idx, item));
      if (removed !== false) {
        closePhotoLightbox();
      }
    }
  });

  keyHandler = (ev) => {
    if (typeof root.querySelector === 'function' && root.querySelector('dialog[open]')) {
      return;
    }
    const box = root.getElementById('photo-lightbox');
    if (!box || box.hidden || box.classList.contains('hidden')) return;

    if (ev.key === 'Escape') {
      const openTip = box.querySelector('.info-tip-panel:not(.hidden)');
      if (openTip) {
        openTip.classList.add('hidden');
        openTip.setAttribute('hidden', '');
        box
          .querySelectorAll('.info-tip-btn[aria-expanded="true"]')
          .forEach((b) => b.setAttribute('aria-expanded', 'false'));
        ev.preventDefault();
        ev.stopPropagation();
        return;
      }
      ev.preventDefault();
      closePhotoLightbox();
      return;
    }
    if (ev.key === 'ArrowLeft') {
      ev.preventDefault();
      lightboxStep(-1);
      return;
    }
    if (ev.key === 'ArrowRight') {
      ev.preventDefault();
      lightboxStep(1);
      return;
    }
    if (ev.key !== 'Tab') return;

    const focusables = listLightboxFocusables(box);
    if (!focusables.length) {
      ev.preventDefault();
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = /** @type {HTMLElement} */ (root.activeElement);
    if (ev.shiftKey) {
      if (active === first || !box.contains(active)) {
        ev.preventDefault();
        last.focus();
      }
    } else if (active === last || !box.contains(active)) {
      ev.preventDefault();
      first.focus();
    }
  };
  root.addEventListener('keydown', keyHandler);
}
