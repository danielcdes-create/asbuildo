// @ts-check
/**
 * Galerias de fotos (wide / clarified / strips / anexos de etapa).
 */

import {
  listWidePhotos,
  listClarifiedPhotos,
  addWidePhoto,
  removeWidePhoto,
  removeStepAttachment,
  normalizeAttachments,
  addStepAttachment,
  MAX_WIDE_PHOTOS,
  MAX_STEP_ATTACHMENTS,
} from '../../domain/session.js';
import { readAndCompressImageFile, compressPhotoDataUrl } from '../../domain/photo.js';
import { fillPhotoGallery } from '../../ui/photoThumbs.js';
import { openPhotoLightbox } from '../../ui/lightboxController.js';
import { openPhotoAnnotator } from '../../ui/photoAnnotator.js';
import { stepsForSession } from '../sessionHelpers.js';

/**
 * @param {import('./domShell.js').ShellApi} api — bag mutável do shell (métodos resolvidos em tempo de chamada)
 */
export function createPhotoGalleries(api) {
  const { $, store, getSession } = api;

  document.addEventListener('click', (ev) => {
    const t = /** @type {HTMLElement} */ (ev.target);
    const btn = t?.closest?.('[data-action="run-ai-pipeline"]');
    if (!btn) return;
    ev.preventDefault();
    void api.onAiPipeline?.();
  });

  function buildWideLightboxItems() {
    return listWidePhotos(getSession()).map((p, i) => ({
      src: p.dataUrl,
      caption: `Original ${i + 1} · ${p.fileName} · anti-horário`,
    }));
  }

  function buildClarifiedLightboxItems() {
    return listClarifiedPhotos(getSession()).map((p, i) => ({
      src: p.dataUrl,
      caption: `Croqui Imagine ${i + 1} · ${p.fileName}`,
    }));
  }

  function renderWidePhotoGallery() {
    const session = getSession();
    const gallery = $('wide-photo-gallery');
    const countEl = $('wide-photo-count');
    const list = listWidePhotos(session);
    if (countEl) countEl.textContent = `${list.length} / ${MAX_WIDE_PHOTOS}`;
    if (!gallery) return;
    const items = buildWideLightboxItems();
    fillPhotoGallery(gallery, list, {
      removable: true,
      className: 'wide-photo-thumb',
      ariaPrefix: 'Abrir foto',
      emptyHtml:
        '<p class="step-photo-empty">Nenhuma foto ainda. Adicione 1 a 5 fotos no sentido <strong>anti-horário desde a entrada</strong>.</p>',
      onOpen: (idx, el) =>
        openPhotoLightbox(items, idx, el, { onAnnotate: (index) => onAnnotateWidePhoto(index) }),
      onRemove: (id) => {
        store.setState({ session: removeWidePhoto(getSession(), id) });
        api.persist();
        renderWidePhotoGallery();
        renderSessionPhotoStrips();
        void api.refreshAiStatus();
        const msg = $('intake-session-msg');
        if (msg) {
          msg.className = 'alert success';
          msg.textContent = 'Foto ampla removida.';
          msg.classList.remove('hidden');
        }
      },
    });
  }

  function onAnnotateWidePhoto(index) {
    const photo = listWidePhotos(getSession())[index];
    if (!photo) return;
    openPhotoAnnotator(photo.dataUrl, {
      onSave: (annotatedDataUrl) => {
        void onWidePhotoAnnotated(photo, annotatedDataUrl);
      },
      onCancel: () => {},
    });
  }

  async function onWidePhotoAnnotated(sourcePhoto, annotatedDataUrl) {
    const compressed = await compressPhotoDataUrl(annotatedDataUrl);
    const msg = $('intake-session-msg');
    if (!compressed.ok) {
      if (msg) {
        msg.className = 'alert error';
        msg.textContent = compressed.warning || 'Nao foi possivel salvar a marcacao.';
        msg.classList.remove('hidden');
      }
      return;
    }
    const res = addWidePhoto(getSession(), {
      dataUrl: compressed.dataUrl,
      fileName: `${sourcePhoto.fileName || 'foto'} (anotada)`,
    });
    if (!res.ok) {
      if (msg) {
        msg.className = 'alert error';
        msg.textContent = res.reason || 'Nao foi possivel salvar a marcacao.';
        msg.classList.remove('hidden');
      }
      return;
    }
    store.setState({ session: res.session });
    api.persist();
    renderWidePhotoGallery();
    renderSessionPhotoStrips();
    if (msg) {
      msg.className = 'alert success';
      msg.textContent = 'Foto anotada salva como nova foto.';
      msg.classList.remove('hidden');
    }
  }

  function fillClarifiedGallery(galleryId, opts = {}) {
    const gallery = $(galleryId);
    if (!gallery) return;
    const list = listClarifiedPhotos(getSession());
    const countEl = opts.countId ? $(opts.countId) : null;
    if (countEl) countEl.textContent = list.length ? `${list.length} croqui(s)` : '';
    const items = buildClarifiedLightboxItems();
    fillPhotoGallery(gallery, list, {
      removable: false,
      className: 'wide-photo-thumb ai-clarified-thumb',
      ariaPrefix: 'Abrir croqui Imagine',
      emptyHtml:
        opts.emptyHtml !== undefined
          ? opts.emptyHtml
          : '<p class="session-photos-empty">Ainda sem croqui Imagine. Rode “Analisar fotos…” no início.</p>',
      onOpen: (idx, el) => openPhotoLightbox(items, idx, el),
    });
  }

  function renderClarifiedGalleries() {
    const list = listClarifiedPhotos(getSession());
    const wrap = $('ai-clarified-wrap');
    if (wrap) {
      if (list.length) wrap.classList.remove('hidden');
      else wrap.classList.add('hidden');
    }
    fillClarifiedGallery('ai-clarified-gallery', {
      countId: 'clarified-count-intake',
      emptyHtml: '',
    });
  }

  function fillWideGalleryCompact(galleryId) {
    const gallery = $(galleryId);
    if (!gallery) return;
    const list = listWidePhotos(getSession());
    const items = buildWideLightboxItems();
    fillPhotoGallery(gallery, list, {
      removable: false,
      className: 'wide-photo-thumb',
      ariaPrefix: 'Abrir original',
      emptyHtml: '<p class="session-photos-empty">Sem fotos originais.</p>',
      onOpen: (idx, el) => openPhotoLightbox(items, idx, el),
    });
  }

  function renderSessionPhotoStrips() {
    const session = getSession();
    const hasWide = listWidePhotos(session).length > 0;
    const hasClar = listClarifiedPhotos(session).length > 0;
    const stripG = $('session-photos-strip-guide');
    if (stripG) stripG.classList.toggle('hidden', !hasWide && !hasClar);
    fillWideGalleryCompact('guide-wide-gallery');
    fillClarifiedGallery('guide-clarified-gallery', {
      emptyHtml: hasWide
        ? '<div class="session-photos-empty session-photos-empty-action"><p>Ainda sem sugestão da IA para estas fotos.</p><button type="button" class="secondary" data-action="run-ai-pipeline">Analisar fotos agora</button></div>'
        : '',
    });
    $('guide-clarified-group')?.classList.toggle('hidden', !hasClar && !hasWide);
    const stripR = $('session-photos-strip-review');
    if (stripR) stripR.classList.toggle('hidden', !hasWide && !hasClar);
    fillWideGalleryCompact('review-wide-gallery');
    fillClarifiedGallery('review-clarified-gallery', {
      emptyHtml: hasWide
        ? '<div class="session-photos-empty session-photos-empty-action"><p>Ainda sem sugestão da IA para estas fotos.</p><button type="button" class="secondary" data-action="run-ai-pipeline">Analisar fotos agora</button></div>'
        : '',
    });
    $('review-clarified-group')?.classList.toggle('hidden', !hasClar && !hasWide);
  }

  function renderStepAttachments(stepId) {
    const wrap = $('step-attachments-wrap');
    const gallery = $('step-photo-gallery');
    const countEl = $('step-att-count');
    const maxEl = $('step-att-max');
    if (!wrap || !gallery) return;
    wrap.classList.remove('hidden');
    if (maxEl) maxEl.textContent = String(MAX_STEP_ATTACHMENTS);
    const list = normalizeAttachments(getSession().measures[stepId]?.attachments);
    if (countEl) countEl.textContent = `${list.length}/${MAX_STEP_ATTACHMENTS}`;
    const items = list.map((p, i) => ({
      src: p.dataUrl,
      caption: `Anexo ${i + 1} da etapa · ${p.fileName}`,
    }));
    fillPhotoGallery(gallery, list, {
      removable: true,
      className: 'step-photo-thumb',
      ariaPrefix: 'Foto da etapa',
      emptyHtml:
        '<p class="step-photo-empty">Nenhuma foto nesta etapa ainda. Use “+ Anexar foto(s)” para croqui ou ângulos.</p>',
      onOpen: (idx, el) =>
        openPhotoLightbox(items, idx, el, {
          onAnnotate: (index) => onAnnotateStepAttachment(stepId, index),
        }),
      onRemove: (id) => {
        store.setState({ session: removeStepAttachment(getSession(), stepId, id) });
        api.persist();
        renderStepAttachments(stepId);
      },
    });
  }

  function onAnnotateStepAttachment(stepId, index) {
    const list = normalizeAttachments(getSession().measures[stepId]?.attachments);
    const attachment = list[index];
    if (!attachment) return;
    openPhotoAnnotator(attachment.dataUrl, {
      onSave: (annotatedDataUrl) => {
        void onStepAttachmentAnnotated(stepId, attachment, annotatedDataUrl);
      },
      onCancel: () => {},
    });
  }

  async function onStepAttachmentAnnotated(stepId, sourceAttachment, annotatedDataUrl) {
    const compressed = await compressPhotoDataUrl(annotatedDataUrl);
    const msg = $('measure-msg');
    if (!compressed.ok) {
      if (msg) {
        msg.className = 'alert error';
        msg.textContent = compressed.warning || 'Nao foi possivel salvar a marcacao.';
        msg.classList.remove('hidden');
      }
      return;
    }
    const res = addStepAttachment(getSession(), stepId, {
      dataUrl: compressed.dataUrl,
      fileName: `${sourceAttachment.fileName || 'foto'} (anotada)`,
    });
    if (!res.ok) {
      if (msg) {
        msg.className = 'alert error';
        msg.textContent = res.reason || 'Nao foi possivel salvar a marcacao.';
        msg.classList.remove('hidden');
      }
      return;
    }
    store.setState({ session: res.session });
    api.persist();
    renderStepAttachments(stepId);
    if (msg) {
      msg.className = 'alert success';
      msg.textContent = 'Foto anotada salva como nova foto.';
      msg.classList.remove('hidden');
    }
  }

  async function onAddStepPhotos(files) {
    const step = stepsForSession(getSession())[store.getState().stepIndex];
    if (!step || !files?.length) return;
    const msg = $('measure-msg');
    if (msg) {
      msg.className = 'alert';
      msg.textContent = 'Otimizando e anexando foto(s)…';
      msg.classList.remove('hidden');
    }
    let added = 0;
    for (const file of Array.from(files)) {
      const r = await readAndCompressImageFile(file);
      if (!r.ok) continue;
      const res = addStepAttachment(getSession(), step.id, {
        dataUrl: r.dataUrl,
        fileName: r.fileName,
      });
      if (!res.ok) break;
      store.setState({ session: res.session });
      added += 1;
    }
    api.persist();
    if (msg && added > 0) {
      msg.className = 'alert success';
      msg.textContent = `${added} foto(s) anexada(s) a “${step.title}”.`;
    }
    renderStepAttachments(step.id);
    const input = /** @type {HTMLInputElement|null} */ ($('step-photo-input'));
    if (input) input.value = '';
  }

  return {
    buildWideLightboxItems,
    buildClarifiedLightboxItems,
    renderWidePhotoGallery,
    fillClarifiedGallery,
    renderClarifiedGalleries,
    fillWideGalleryCompact,
    renderSessionPhotoStrips,
    renderStepAttachments,
    onAddStepPhotos,
  };
}
