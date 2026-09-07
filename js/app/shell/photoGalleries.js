// @ts-check
/**
 * Galerias de fotos (wide / clarified / strips / anexos de etapa).
 */

import {
  listWidePhotos,
  listClarifiedPhotos,
  addWidePhoto,
  removeWidePhoto,
  bindWidePhotoToStep,
  addClarifiedPhoto,
  removeClarifiedPhoto,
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
import { listBindablePhotoTargets } from '../../domain/surveyDocument.js';

/**
 * @param {import('./domShell.js').ShellApi} api — bag mutável do shell (métodos resolvidos em tempo de chamada)
 */
export function createPhotoGalleries(api) {
  const { $, store, getSession } = api;

  document.addEventListener('click', (ev) => {
    const t = /** @type {HTMLElement} */ (ev.target);
    const btn = t?.closest?.('[data-action="run-ai-pipeline"]');
    if (btn) {
      ev.preventDefault();
      void api.onAiPipeline?.();
      return;
    }
    const stripHead = t?.closest?.('#session-photos-strip-guide .session-photos-strip-head');
    if (stripHead && !t.closest?.('.info-tip-btn, .info-tip-panel')) {
      const strip = stripHead.closest('.session-photos-strip');
      const panel = $('panel-guide');
      if (panel?.classList.contains('is-collecting') && strip) {
        strip.classList.toggle('is-expanded');
      }
    }
  });

  function buildWideLightboxItems() {
    return listWidePhotos(getSession()).map((p, i) => ({
      src: p.dataUrl,
      caption: `Original ${i + 1} · ${p.fileName} · anti-horário`,
      id: p.id,
      kind: 'wide',
    }));
  }

  function buildClarifiedLightboxItems() {
    return listClarifiedPhotos(getSession()).map((p, i) => ({
      src: p.dataUrl,
      caption: `Croqui Imagine ${i + 1} · ${p.fileName}`,
      id: p.id,
      kind: 'clarified',
    }));
  }

  function refreshPhotoSurfaces() {
    renderWidePhotoGallery();
    renderClarifiedGalleries();
    renderSessionPhotoStrips();
    void api.refreshAiStatus?.();
  }

  function persistAndSyncPhotos() {
    api.persist({ online: false });
    void api.library?.pushActiveToSync?.({ includePhoto: true });
  }

  /**
   * @param {number} photoIndex
   */
  function syncPhotoBindSelect(photoIndex) {
    const wrap = $('photo-lightbox-bind-wrap');
    const sel = /** @type {HTMLSelectElement|null} */ ($('photo-lightbox-bind'));
    if (!wrap || !sel) return;
    const photos = listWidePhotos(getSession());
    const photo = photos[photoIndex];
    if (!photo) {
      wrap.classList.add('hidden');
      return;
    }
    wrap.classList.remove('hidden');
    const targets = listBindablePhotoTargets(stepsForSession(getSession()));
    const current = photo.stepId || '';
    sel.innerHTML = `<option value="">Cômodo (sem ponto)</option>${targets
      .slice(0, 80)
      .map(
        (t) =>
          `<option value="${String(t.id).replace(/"/g, '&quot;')}"${t.id === current ? ' selected' : ''}>${String(t.title).replace(/</g, '&lt;')}</option>`
      )
      .join('')}`;
    sel.onchange = () => {
      store.setState({
        session: bindWidePhotoToStep(getSession(), photo.id, sel.value || null),
      });
      persistAndSyncPhotos();
    };
  }

  function lightboxHandlersForKind(kind) {
    return {
      onAnnotate: (index) => {
        if (kind === 'wide') onAnnotateWidePhoto(index);
        else onAnnotateClarifiedPhoto(index);
      },
      onRemove: (_index, item) => {
        if (!item?.id) return;
        if (kind === 'wide') {
          store.setState({ session: removeWidePhoto(getSession(), item.id) });
        } else {
          store.setState({ session: removeClarifiedPhoto(getSession(), item.id) });
        }
        persistAndSyncPhotos();
        refreshPhotoSurfaces();
      },
    };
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
      emptyHtml: '<p class="step-photo-empty">Nenhuma foto ainda.</p>',
      onOpen: (idx, el) => {
        openPhotoLightbox(items, idx, el, lightboxHandlersForKind('wide'));
        syncPhotoBindSelect(idx);
      },
      onRemove: (id) => {
        store.setState({ session: removeWidePhoto(getSession(), id) });
        persistAndSyncPhotos();
        refreshPhotoSurfaces();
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
    persistAndSyncPhotos();
    refreshPhotoSurfaces();
    if (msg) {
      msg.className = 'alert success';
      msg.textContent = 'Foto anotada salva como nova foto.';
      msg.classList.remove('hidden');
    }
  }

  function onAnnotateClarifiedPhoto(index) {
    const photo = listClarifiedPhotos(getSession())[index];
    if (!photo) return;
    openPhotoAnnotator(photo.dataUrl, {
      onSave: (annotatedDataUrl) => {
        void onClarifiedPhotoAnnotated(photo, annotatedDataUrl);
      },
      onCancel: () => {},
    });
  }

  async function onClarifiedPhotoAnnotated(sourcePhoto, annotatedDataUrl) {
    const compressed = await compressPhotoDataUrl(annotatedDataUrl);
    const msg = $('intake-session-msg') || $('measure-msg');
    if (!compressed.ok) {
      if (msg) {
        msg.className = 'alert error';
        msg.textContent = compressed.warning || 'Não foi possível salvar a marcação.';
        msg.classList.remove('hidden');
      }
      return;
    }
    const res = addClarifiedPhoto(getSession(), {
      dataUrl: compressed.dataUrl,
      fileName: `${sourcePhoto.fileName || 'croqui'} (anotado)`,
      sourceIndex: sourcePhoto.sourceIndex,
    });
    if (!res.ok) {
      if (msg) {
        msg.className = 'alert error';
        msg.textContent = res.reason || 'Não foi possível salvar a marcação.';
        msg.classList.remove('hidden');
      }
      return;
    }
    store.setState({ session: res.session });
    persistAndSyncPhotos();
    refreshPhotoSurfaces();
    if (msg) {
      msg.className = 'alert success';
      msg.textContent = 'Croqui anotado salvo como nova foto.';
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
      removable: true,
      className: 'wide-photo-thumb ai-clarified-thumb',
      ariaPrefix: 'Abrir croqui Imagine',
      emptyHtml:
        opts.emptyHtml !== undefined
          ? opts.emptyHtml
          : '<p class="session-photos-empty">Ainda sem croqui Imagine. Rode “Analisar fotos…” no início.</p>',
      onOpen: (idx, el) => {
        $('photo-lightbox-bind-wrap')?.classList.add('hidden');
        openPhotoLightbox(items, idx, el, lightboxHandlersForKind('clarified'));
      },
      onRemove: (id) => {
        store.setState({ session: removeClarifiedPhoto(getSession(), id) });
        persistAndSyncPhotos();
        refreshPhotoSurfaces();
      },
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
      removable: true,
      className: 'wide-photo-thumb',
      ariaPrefix: 'Abrir original',
      emptyHtml: '<p class="session-photos-empty">Sem fotos originais.</p>',
      onOpen: (idx, el) => {
        openPhotoLightbox(items, idx, el, lightboxHandlersForKind('wide'));
        syncPhotoBindSelect(idx);
      },
      onRemove: (id) => {
        store.setState({ session: removeWidePhoto(getSession(), id) });
        persistAndSyncPhotos();
        refreshPhotoSurfaces();
      },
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
      id: p.id,
      kind: 'attachment',
    }));
    fillPhotoGallery(gallery, list, {
      removable: true,
      className: 'step-photo-thumb',
      ariaPrefix: 'Foto da etapa',
      emptyHtml: '<p class="step-photo-empty">Nenhuma foto nesta etapa.</p>',
      onOpen: (idx, el) =>
        openPhotoLightbox(items, idx, el, {
          onAnnotate: (index) => onAnnotateStepAttachment(stepId, index),
          onRemove: (_index, item) => {
            if (!item?.id) return;
            store.setState({ session: removeStepAttachment(getSession(), stepId, item.id) });
            persistAndSyncPhotos();
            renderStepAttachments(stepId);
          },
        }),
      onRemove: (id) => {
        store.setState({ session: removeStepAttachment(getSession(), stepId, id) });
        persistAndSyncPhotos();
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
    persistAndSyncPhotos();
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
    persistAndSyncPhotos();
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
