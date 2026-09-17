// @ts-check
/**
 * Construtores seguros de miniaturas de foto (L-gallery residual).
 * Nunca concatena dataUrl em strings HTML — usa DOM APIs (img.src = …).
 */

import { isSafeImageDataUrl } from '../domain/mediaPolicy.js';

/**
 * Só permite data:image de tipos de foto seguros (sem SVG embutido).
 * @param {string|null|undefined} dataUrl
 * @returns {boolean}
 */
export function isSafeGalleryDataUrl(dataUrl) {
  return isSafeImageDataUrl(dataUrl);
}

/**
 * @param {string} s
 * @returns {string}
 */
function safeText(s) {
  return String(s ?? '');
}

/**
 * Monta um thumb de foto ampla / croqui com DOM (sem innerHTML + dataUrl).
 * @param {{
 *   dataUrl: string,
 *   fileName?: string,
 *   id?: string,
 *   order?: number,
 *   removable?: boolean,
 *   className?: string,
 *   ariaLabel?: string,
 *   lbIndex?: number,
 * }} photo
 * @param {{
 *   document?: Document,
 * }} [opts]
 * @returns {HTMLElement|null} null se dataUrl inseguro ou sem Document
 */
export function createPhotoThumbElement(photo, opts = {}) {
  const doc = opts.document || (typeof document !== 'undefined' ? document : null);
  if (!doc || !isSafeGalleryDataUrl(photo?.dataUrl)) return null;

  const wrap = doc.createElement('div');
  wrap.className = photo.className || 'wide-photo-thumb';
  if (photo.id) wrap.setAttribute('data-wide-id', photo.id);
  if (photo.id) wrap.setAttribute('data-att-id', photo.id);
  if (typeof photo.lbIndex === 'number') {
    wrap.setAttribute('data-lb-index', String(photo.lbIndex));
  }
  wrap.setAttribute('role', 'button');
  wrap.tabIndex = 0;
  wrap.setAttribute(
    'aria-label',
    photo.ariaLabel || `Abrir foto ${photo.order != null ? photo.order : ''}`
  );

  if (photo.order != null) {
    const order = doc.createElement('span');
    order.className = 'wide-photo-order';
    order.setAttribute('aria-hidden', 'true');
    order.textContent = String(photo.order);
    wrap.appendChild(order);
  }

  const img = doc.createElement('img');
  img.loading = 'lazy';
  img.decoding = 'async';
  // Propriedade DOM — não vai para template HTML
  img.src = photo.dataUrl;
  img.alt = safeText(photo.fileName || 'foto');
  wrap.appendChild(img);

  if (photo.removable && photo.id) {
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = photo.className?.includes('step-photo')
      ? 'step-att-remove'
      : 'wide-photo-remove';
    btn.setAttribute('data-wide-id', photo.id);
    btn.setAttribute('data-att-id', photo.id);
    btn.setAttribute('aria-label', 'Remover esta foto');
    btn.textContent = '×';
    wrap.appendChild(btn);
  }

  return wrap;
}

/**
 * Esvazia o container e anexa thumbs (DOM-only).
 * @param {HTMLElement|null} gallery
 * @param {Array<{ dataUrl: string, fileName?: string, id?: string }>} list
 * @param {{
 *   document?: Document,
 *   removable?: boolean,
 *   className?: string,
 *   emptyHtml?: string,
 *   ariaPrefix?: string,
 *   onOpen?: (index: number, opener?: HTMLElement) => void,
 *   onRemove?: (id: string) => void,
 *   onMove?: (id:string, targetId:string) => void,
 *   onManage?: (id:string) => void,
 *   flags?: Record<string, {favorite?:boolean,cover?:boolean,syncExcluded?:boolean}>,
 * }} [opts]
 * @returns {{ count: number, mode: 'dom'|'empty'|'skip' }}
 */
export function fillPhotoGallery(gallery, list, opts = {}) {
  if (!gallery) return { count: 0, mode: 'skip' };
  const doc =
    opts.document || gallery.ownerDocument || (typeof document !== 'undefined' ? document : null);
  const items = Array.isArray(list) ? list : [];
  gallery.replaceChildren();

  if (!items.length) {
    if (opts.emptyHtml && doc) {
      // empty state is static markup only (no data URLs)
      const tmp = doc.createElement('div');
      tmp.innerHTML = opts.emptyHtml;
      while (tmp.firstChild) gallery.appendChild(tmp.firstChild);
    }
    return { count: 0, mode: 'empty' };
  }

  let n = 0;
  items.forEach((p, i) => {
    const el = createPhotoThumbElement(
      {
        dataUrl: p.dataUrl,
        fileName: p.fileName,
        id: p.id,
        order: i + 1,
        removable: Boolean(opts.removable),
        className: opts.className || 'wide-photo-thumb',
        ariaLabel: `${opts.ariaPrefix || 'Abrir foto'} ${i + 1}`,
        lbIndex: i,
      },
      { document: doc }
    );
    if (!el) return;
    n += 1;
    const onOpen = opts.onOpen;
    if (typeof onOpen === 'function') {
      const open = (ev) => {
        const t = /** @type {HTMLElement} */ (ev.target);
        if (
          t.closest?.(
            '.wide-photo-remove, .step-att-remove, .photo-reorder-controls, .photo-manage-button'
          )
        )
          return;
        onOpen(i, el);
      };
      el.addEventListener('click', open);
      el.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          open(ev);
        }
      });
    }
    const onRemove = opts.onRemove;
    if (typeof onRemove === 'function') {
      el.querySelectorAll('.wide-photo-remove, .step-att-remove').forEach((btn) => {
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const id = btn.getAttribute('data-wide-id') || btn.getAttribute('data-att-id');
          if (id) onRemove(id);
        });
      });
    }
    if (opts.onMove && p.id && items.length > 1) {
      const movingId = p.id;
      const controls = doc.createElement('div');
      el.classList.add('wide-photo-thumb--reorderable');
      controls.className = 'photo-reorder-controls';
      controls.setAttribute('role', 'group');
      controls.setAttribute('aria-label', `Alterar posição da foto ${i + 1}`);
      for (const { symbol, direction, target } of [
        { symbol: '←', direction: 'esquerda', target: items[i - 1] },
        { symbol: '→', direction: 'direita', target: items[i + 1] },
      ]) {
        const moveButton = doc.createElement('button');
        moveButton.type = 'button';
        moveButton.className = 'photo-reorder-button';
        moveButton.textContent = symbol;
        moveButton.disabled = !target?.id;
        moveButton.setAttribute(
          'aria-label',
          target?.id
            ? `Mover foto ${i + 1} para a ${direction}`
            : `Foto ${i + 1} já está no limite à ${direction}`
        );
        moveButton.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          if (target?.id) opts.onMove?.(movingId, target.id);
        });
        controls.appendChild(moveButton);
      }
      el.appendChild(controls);
    }
    if (p.id && opts.flags?.[p.id]) {
      const flags = opts.flags[p.id],
        label = doc.createElement('span');
      label.className = 'photo-flags';
      label.textContent = [
        flags.cover ? 'Capa' : '',
        flags.favorite ? '★ Favorita' : '',
        flags.syncExcluded ? 'Só local' : '',
      ]
        .filter(Boolean)
        .join(' · ');
      el.appendChild(label);
    }
    if (opts.onManage && p.id) {
      const id = p.id,
        b = doc.createElement('button');
      b.type = 'button';
      b.className = 'photo-manage-button';
      b.textContent = '⋯';
      b.setAttribute('aria-label', 'Editar e organizar foto ' + (i + 1));
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        opts.onManage?.(id);
      });
      el.appendChild(b);
    }
    gallery.appendChild(el);
  });
  return { count: n, mode: 'dom' };
}

/**
 * Fonte do módulo — usada em testes de regressão (sem dataUrl em template).
 * @returns {string}
 */
export function galleryBuilderSourceHint() {
  return 'createElement+img.src';
}
