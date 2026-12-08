// @ts-check
import { removeOriginalReviewed, openAssistedReplacement } from '../../ui/photoManagementDialog.js';
import { reorderWidePhoto } from '../../domain/sessionPhotos.js';
/**
 * Galerias de fotos (wide / clarified / strips / anexos de etapa).
 */

import {
  listWidePhotos,
  listClarifiedPhotos,
  bindWidePhotoToStep,
  removeClarifiedPhoto,
  removeStepAttachment,
  normalizeAttachments,
  MAX_WIDE_PHOTOS,
  MAX_STEP_ATTACHMENTS,
} from '../../domain/session.js';
import { readAndCompressImageFile } from '../../domain/photo.js';
import { fillPhotoGallery } from '../../ui/photoThumbs.js';
import { openPhotoLightbox } from '../../ui/lightboxController.js';
import { openPhotoOverlayEditor } from '../../ui/photoOverlayEditor.js';
import {
  resolveActiveGuideStep,
  resolveAuxiliaryGuideStep,
  stepsForSession,
} from '../sessionHelpers.js';
import { createMeasurementPhotoController } from '../controllers/measurementPhotoController.js';
import { openMeasurementPhotoEditor } from '../../ui/measurementPhotoEditor.js';
import {
  buildMeasurementPhotoBackup,
  composeMeasurementPhoto,
  downloadMeasurementBlob,
} from '../adapters/measurementPhotoExportAdapter.js';
import { isTauriNativeRuntime } from '../adapters/tauriNativeBridge.js';
import { prepareLegacyMedia } from '../adapters/legacyMediaAdapter.js';
import { addPhotoDimension, resolveDimensionBinding } from '../../domain/photoDimensions.js';
import { listBindablePhotoTargets } from '../../domain/surveyDocument.js';
import { buildFieldPhotoGuidance } from '../../domain/fieldPhotoGuidance.js';
import { systemHtml, systemText, systemError, uiText } from '../../domain/uiSystemText.js';

/**
 * @param {import('./domShell.js').ShellApi} api — bag mutável do shell (métodos resolvidos em tempo de chamada)
 * @param {{ deferInitialResume?: boolean }} [opts]
 */
export function createPhotoGalleries(api, opts = {}) {
  const { $, store, getSession } = api;
  const tr = (text) => systemText(text, getSession().settings?.locale);
  const html = (strings, ...values) =>
    systemHtml(getSession().settings?.locale)(strings, ...values);
  /** @type {{sessionId:string,measureId:string,caption:string}|null} */
  let captureContext = null;
  const photoController = createMeasurementPhotoController({
    getSession,
    loadSession: (id) => api.ctx?.storage?.loadSessionById(id),
    network: api.ctx?.network,
    getWipeEpoch: () => store.getState().wipeEpoch || 0,
    saveSession: (next) => {
      if (getSession().id !== next.id) {
        if (!api.ctx?.storage?.loadSessionById(next.id))
          throw new Error('Sessão de origem removida.');
        return api.ctx.storage.upsertSessionInLibrary(next);
      }
      const previous = getSession();
      store.setState({ session: next });
      const result = api.persist();
      if (result?.ok === false) store.setState({ session: previous });
      return result;
    },
  });
  function resumePendingPhotos() {
    void photoController.resumePending().catch(() => {});
  }
  globalThis.addEventListener?.('online', () => {
    resumePendingPhotos();
  });
  if (!opts.deferInitialResume) resumePendingPhotos();
  const galleryUrls = [];
  function revokeGalleryUrls() {
    for (const url of galleryUrls) URL.revokeObjectURL(url);
    galleryUrls.length = 0;
  }
  store.subscribe((state, previous) => {
    if (state.session.stage !== 'guided_measure' || state.session.id !== previous.session.id) {
      revokeGalleryUrls();
    }
    if (
      state.session.stage !== 'guided_measure' ||
      state.session.id !== previous.session.id ||
      state.session.currentStepId !== previous.session.currentStepId ||
      state.stepIndex !== previous.stepIndex ||
      state.guideListSubview !== previous.guideListSubview
    ) {
      captureContext = null;
    }
  });
  function showGalleryError(error) {
    const stage = getSession()?.stage;
    const msg =
      (stage === 'guided_measure'
        ? $('measure-msg')
        : stage === 'review'
          ? $('copy-msg')
          : $('intake-session-msg')) ||
      $('intake-session-msg') ||
      $('measure-msg') ||
      $('copy-msg');
    if (!msg) return;
    msg.className = 'alert error';
    msg.textContent = systemError(
      error instanceof Error ? error.message : String(error),
      getSession()?.settings?.locale
    );
    msg.classList.remove('hidden');
  }
  function findGuideStepById(session, stepId) {
    return (
      stepsForSession(session).find((item) => item.id === stepId) ||
      resolveAuxiliaryGuideStep(stepId) ||
      undefined
    );
  }
  function isCurrentCollection(sessionId, stepId) {
    const state = store.getState();
    const activeStep = resolveActiveGuideStep(state.session, state.stepIndex);
    return (
      state.session.id === sessionId &&
      (activeStep?.id === stepId || state.session.currentStepId === stepId) &&
      state.session.stage === 'guided_measure' &&
      state.guideListSubview === 'form'
    );
  }
  let uploadRevision = 0;
  // Fotos também podem documentar uma coleta incompleta. Só confirmamos aqui
  // um trio completo; o mesmo validador usado na navegação decide seu estado.
  function syncCompleteReadings() {
    if (
      ['r1', 'r2', 'r3'].every((id) => /** @type {HTMLInputElement|null} */ ($(id))?.value?.trim())
    )
      api.autoSaveCurrentMeasureIfNeeded?.();
  }
  function captureStepPhotoContext(openPicker) {
    const step = resolveActiveGuideStep(getSession(), store.getState().stepIndex);
    captureContext = step
      ? { sessionId: getSession().id, measureId: step.id, caption: step.title || step.id }
      : null;
    // File input activation must precede potentially slow synchronous storage.
    // The handler still commits readings before the user's selected file is processed.
    openPicker?.();
    syncCompleteReadings();
  }
  async function editMeasurementPhoto(photoId, opener) {
    syncCompleteReadings();
    let unsubscribe = () => {};
    const originId = getSession().id;
    const originStepId = getSession().currentStepId;
    try {
      const editor = await openMeasurementPhotoEditor({
        photoId,
        getSession,
        controller: photoController,
        onGenerate: (id) => photoController.generate(id),
        onCorrectMeasure: (id) => api.openGuideAtStepId(id),
        onDownload: downloadMeasurementBlob,
        onCompose: composeMeasurementPhoto,
        onBuildBackup: buildMeasurementPhotoBackup,
        opener,
        onClose: () => {
          unsubscribe();
          const step =
            resolveActiveGuideStep(getSession(), store.getState().stepIndex) ||
            (originStepId ? findGuideStepById(getSession(), originStepId) : undefined);
          if (step) renderStepAttachments(step.id);
        },
      });
      if (getSession().id !== originId) {
        editor.close();
        return;
      }
      unsubscribe = store.subscribe((state) => {
        if (state.session.id !== originId) editor.close();
        else editor.refresh();
      });
    } catch (error) {
      const msg = $('measure-msg');
      if (msg && isCurrentCollection(originId, originStepId)) {
        msg.textContent = systemError(
          error instanceof Error ? error.message : String(error),
          getSession().settings?.locale
        );
        msg.classList.remove('hidden');
      }
    }
  }

  document.addEventListener('click', (ev) => {
    const t = /** @type {HTMLElement} */ (ev.target);
    const btn = t?.closest?.('[data-action="run-ai-pipeline"]');
    if (btn) {
      ev.preventDefault();
      void api.onAiPipeline?.();
    }
  });

  function buildWideLightboxItems() {
    return listWidePhotos(getSession()).map((p, i) => ({
      src: p.dataUrl,
      fileName: p.fileName,
      caption: `Original ${i + 1} · ${p.fileName} · anti-horário`,
      id: p.id,
      kind: 'wide',
    }));
  }

  function buildClarifiedLightboxItems() {
    return listClarifiedPhotos(getSession()).map((p, i) => ({
      src: p.dataUrl,
      fileName: p.fileName,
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
    const status = $('photo-lightbox-bind-status');
    const describe = (stepId) => {
      const target = targets.find((row) => row.id === stepId);
      return target
        ? `Conta na cobertura de “${target.title}”. Não preenche a medida.`
        : 'Foto geral do cômodo. Não aponta um ponto do roteiro.';
    };
    const rootOption = document.createElement('option');
    rootOption.value = '';
    rootOption.textContent = tr('O cômodo inteiro');
    const targetOptions = targets.slice(0, 80).map((target) => {
      const opt = document.createElement('option');
      opt.value = String(target.id ?? '');
      opt.textContent = String(target.title ?? '');
      opt.selected = target.id === current;
      return opt;
    });
    sel.replaceChildren(rootOption, ...targetOptions);
    sel.value = current && targetOptions.some((opt) => opt.value === current) ? current : '';
    if (status) status.textContent = describe(current);
    sel.onchange = () => {
      const stepId = sel.value || null;
      store.setState({
        session: bindWidePhotoToStep(getSession(), photo.id, stepId),
      });
      if (status) status.textContent = describe(stepId || '');
      persistAndSyncPhotos();
    };
  }

  async function removeOriginal(id) {
    const photo = listWidePhotos(getSession()).find((p) => p.id === id);
    if (!photo) return false;
    try {
      const removed = await removeOriginalReviewed({
        photo,
        getSession,
        saveSession: photoController.save,
      });
      if (removed) {
        refreshPhotoSurfaces();
        void api.library?.pushActiveToSync?.({ includePhoto: true });
      }
      return Boolean(removed);
    } catch (error) {
      showGalleryError(error);
      return false;
    }
  }
  function lightboxHandlersForKind(kind) {
    return {
      confirmRemove: kind !== 'wide',
      onDownload: isTauriNativeRuntime() ? downloadMeasurementBlob : undefined,
      onIndexChange: kind === 'wide' ? (index) => syncPhotoBindSelect(index) : undefined,
      onAnnotate: (index) => {
        if (kind === 'wide') onAnnotateWidePhoto(index);
        else onAnnotateClarifiedPhoto(index);
      },
      onRemove: (_index, item) => {
        if (!item?.id) return false;
        if (kind === 'wide') {
          return removeOriginal(item.id);
        }
        store.setState({ session: removeClarifiedPhoto(getSession(), item.id) });
        persistAndSyncPhotos();
        refreshPhotoSurfaces();
        return true;
      },
    };
  }

  const galleryFlags = () =>
    Object.fromEntries(
      Object.entries(getSession().photoOverlays || {}).map(([id, o]) => [id, o.library || {}])
    );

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
      flags: galleryFlags(),
      onManage: (id) => {
        const photo = listWidePhotos(getSession()).find((p) => p.id === id);
        if (photo) void editGalleryOverlay(photo);
      },
      ariaPrefix: tr('Abrir foto'),
      emptyHtml: html`<p class="step-photo-empty">Nenhuma foto ainda.</p>`,
      onMove: async (id, targetId) => {
        try {
          await photoController.save(reorderWidePhoto(getSession(), id, targetId));
          refreshPhotoSurfaces();
        } catch (error) {
          showGalleryError(error);
        }
      },
      onOpen: (idx, el) => {
        openPhotoLightbox(items, idx, el, lightboxHandlersForKind('wide'));
        syncPhotoBindSelect(idx);
      },
      onRemove: (id) => {
        void removeOriginal(id);
      },
    });
  }

  function onAnnotateWidePhoto(index) {
    const photo = listWidePhotos(getSession())[index];
    if (photo) void editGalleryOverlay(photo);
  }
  function onAnnotateClarifiedPhoto(index) {
    const photo = listClarifiedPhotos(getSession())[index];
    if (photo) void editGalleryOverlay(photo, true);
  }
  async function editGalleryOverlay(photo, isAi = false) {
    let unsubscribe = () => {};
    const originId = getSession().id;
    const original = isAi
      ? listWidePhotos(getSession()).find((p) => p.id === photo.sourceImageId)
      : null;
    try {
      const editor = await openPhotoOverlayEditor({
        imageId: photo.id,
        src: photo.dataUrl,
        originalSrc: original?.dataUrl || null,
        originalImageId: original?.id || null,
        isAi,
        onDownload: isTauriNativeRuntime() ? downloadMeasurementBlob : undefined,
        onReplace: isAi
          ? undefined
          : () =>
              openAssistedReplacement({
                photo,
                getSession,
                saveSession: photoController.save,
                writerId: photoController.writerId,
                onPrepareLegacy: prepareLegacyMedia,
                onDone: refreshPhotoSurfaces,
              }),
        getSession,
        writerId: photoController.writerId,
        saveSession: photoController.save,
        onClose: () => {
          unsubscribe();
          refreshPhotoSurfaces();
        },
      });
      if (getSession().id !== originId) {
        editor.close();
        return;
      }
      unsubscribe = store.subscribe(() => editor.refresh());
    } catch (error) {
      showGalleryError(error);
    }
  }
  function fillClarifiedGallery(galleryId, opts = {}) {
    const gallery = $(galleryId);
    if (!gallery) return;
    const list = listClarifiedPhotos(getSession());
    const countEl = opts.countId ? $(opts.countId) : null;
    if (countEl)
      countEl.textContent = list.length
        ? `${list.length} ${uiText('croqui(s)', 'sketch(es)', getSession().settings?.locale)}`
        : '';
    const items = buildClarifiedLightboxItems();
    fillPhotoGallery(gallery, list, {
      removable: true,
      className: 'wide-photo-thumb ai-clarified-thumb',
      flags: galleryFlags(),
      onManage: (id) => {
        const photo = listClarifiedPhotos(getSession()).find((p) => p.id === id);
        if (photo) void editGalleryOverlay(photo, true);
      },
      ariaPrefix: tr('Abrir croqui Imagine'),
      emptyHtml:
        opts.emptyHtml !== undefined
          ? opts.emptyHtml
          : html`<p class="session-photos-empty">
              Ainda sem croqui Imagine. Rode “Analisar fotos…” no início.
            </p>`,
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
      ariaPrefix: tr('Abrir original'),
      emptyHtml: html`<p class="session-photos-empty">Sem fotos originais.</p>`,
      onOpen: (idx, el) => {
        openPhotoLightbox(items, idx, el, lightboxHandlersForKind('wide'));
        syncPhotoBindSelect(idx);
      },
      onRemove: (id) => {
        void removeOriginal(id);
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
        ? html`<div class="session-photos-empty session-photos-empty-action">
            <p>Ainda sem sugestão da IA para estas fotos.</p>
            <button type="button" class="secondary" data-action="run-ai-pipeline">
              Analisar fotos agora
            </button>
          </div>`
        : '',
    });
    $('guide-clarified-group')?.classList.toggle('hidden', !hasClar && !hasWide);
    const regenBtn = $('btn-guide-regenerate-imagine');
    if (regenBtn) {
      const showRegen = hasWide && hasClar;
      regenBtn.hidden = !showRegen;
      regenBtn.classList.toggle('hidden', !showRegen);
    }
    const stripR = $('session-photos-strip-review');
    if (stripR) stripR.classList.toggle('hidden', !hasWide && !hasClar);
    const stripCountR = $('review-photos-strip-count');
    if (stripCountR) {
      stripCountR.textContent = `(${listWidePhotos(session).length + listClarifiedPhotos(session).length})`;
    }
    fillWideGalleryCompact('review-wide-gallery');
    fillClarifiedGallery('review-clarified-gallery', {
      emptyHtml: hasWide
        ? html`<div class="session-photos-empty session-photos-empty-action">
            <p>Ainda sem sugestão da IA para estas fotos.</p>
            <button type="button" class="secondary" data-action="run-ai-pipeline">
              Analisar fotos agora
            </button>
          </div>`
        : '',
    });
    $('review-clarified-group')?.classList.toggle('hidden', !hasClar && !hasWide);
  }

  function renderFieldPhotoGuidance(stepId, attachmentCount, dimensionCount) {
    const host = $('step-photo-guidance');
    if (!host) return;
    const step = findGuideStepById(getSession(), stepId);
    const plan = buildFieldPhotoGuidance({
      step,
      entry: getSession().measures[stepId],
      attachmentCount,
      dimensionCount,
    });
    host.replaceChildren();
    host.dataset.tone = plan.tone;
    const title = document.createElement('strong');
    title.textContent = plan.title;
    const list = document.createElement('ul');
    for (const shot of plan.shots) {
      const item = document.createElement('li');
      item.textContent = shot;
      list.append(item);
    }
    const status = document.createElement('p');
    status.className = 'field-photo-status';
    status.textContent = plan.status;
    host.append(title, list, status);
  }

  function renderStepAttachments(stepId) {
    const wrap = $('step-attachments-wrap');
    const gallery = $('step-photo-gallery');
    const countEl = $('step-att-count');
    const maxEl = $('step-att-max');
    if (!wrap || !gallery) return;
    wrap.classList.remove('hidden');
    const originSessionId = getSession().id;
    let recover = /** @type {HTMLButtonElement|null} */ (
      wrap.querySelector('[data-recover-photos]')
    );
    const loc = getSession().settings?.locale;
    if (!recover) {
      recover = document.createElement('button');
      recover.type = 'button';
      recover.className = 'secondary btn-compact photo-recover-btn';
      recover.dataset.recoverPhotos = 'true';
      wrap.append(recover);
    } else {
      recover.className = 'secondary btn-compact photo-recover-btn';
    }
    recover.textContent = loc === 'en-US' ? 'Recover pending photos' : 'Recuperar fotos pendentes';
    recover.disabled = false;
    recover.onclick = async () => {
      recover.disabled = true;
      try {
        const n = await photoController.recover(originSessionId);
        if (!isCurrentCollection(originSessionId, stepId)) return;
        renderStepAttachments(stepId);
        const curLoc = getSession().settings?.locale;
        recover.textContent = n
          ? curLoc === 'en-US'
            ? 'Photos recovered'
            : 'Fotos recuperadas'
          : curLoc === 'en-US'
            ? 'No pending recordings'
            : 'Nenhuma gravação pendente';
      } catch (error) {
        if (isCurrentCollection(originSessionId, stepId))
          recover.textContent = systemError(
            error instanceof Error ? error.message : String(error),
            getSession().settings?.locale
          );
      } finally {
        if (isCurrentCollection(originSessionId, stepId)) recover.disabled = false;
      }
    };
    if (maxEl) maxEl.textContent = String(MAX_STEP_ATTACHMENTS);
    revokeGalleryUrls();
    const list = normalizeAttachments(getSession().measures[stepId]?.attachments);
    if (countEl) countEl.textContent = `${list.length}/${MAX_STEP_ATTACHMENTS}`;
    const photoIds = new Set(
      list.map((attachment) => attachment.measurementPhotoId).filter(Boolean)
    );
    for (const photo of Object.values(getSession().measurementPhotos || {})) {
      if (!photo?.deleted && photo.ownerStepId === stepId) photoIds.add(photo.id);
    }
    let dimensionCount = 0;
    for (const dimension of Object.values(getSession().photoDimensions || {})) {
      if (dimension.deleted || dimension.binding.measureId !== stepId) continue;
      photoIds.add(dimension.photoId);
      if (Object.keys(dimension.placementsByBaseId || {}).length) dimensionCount += 1;
    }
    renderFieldPhotoGuidance(stepId, list.length, dimensionCount);
    const items = list.map((p, i) => ({
      src: p.dataUrl,
      fileName: p.fileName,
      caption: `Anexo ${i + 1} da etapa · ${p.fileName}`,
      id: p.id,
      kind: 'attachment',
    }));
    fillPhotoGallery(gallery, list, {
      removable: true,
      className: 'step-photo-thumb',
      ariaPrefix: 'Foto da etapa',
      emptyHtml: '<p class="step-photo-empty">Nenhuma foto nesta etapa.</p>',
      onOpen: (idx, el) => {
        if (list[idx]?.measurementPhotoId) {
          void editMeasurementPhoto(list[idx].measurementPhotoId, el);
          return;
        }
        openPhotoLightbox(items, idx, el, {
          onDownload: isTauriNativeRuntime() ? downloadMeasurementBlob : undefined,
          onAnnotate: (index) => onAnnotateStepAttachment(stepId, index),
          onRemove: (_index, item) => {
            if (!item?.id || !isCurrentCollection(originSessionId, stepId)) return;
            store.setState({ session: removeStepAttachment(getSession(), stepId, item.id) });
            persistAndSyncPhotos();
            renderStepAttachments(stepId);
          },
        });
      },
      onRemove: (id) => {
        if (!isCurrentCollection(originSessionId, stepId)) return;
        store.setState({ session: removeStepAttachment(getSession(), stepId, id) });
        persistAndSyncPhotos();
        renderStepAttachments(stepId);
      },
    });
    for (const photoId of photoIds) {
      if (!photoId) continue;
      const p = getSession().measurementPhotos?.[photoId];
      if (!p || p.deleted) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'step-photo-thumb measurement-photo-thumb';
      button.setAttribute('aria-label', 'Abrir foto cotada');
      const badge = document.createElement('span');
      badge.className = 'measurement-photo-badge';
      badge.textContent = 'Cotar';
      button.append(badge);
      button.onclick = () => void editMeasurementPhoto(photoId, button);
      gallery.append(button);
      void photoController.media
        .getAsset(originSessionId, p.activeBaseId)
        .then((asset) => {
          if (
            !asset ||
            (button.isConnected === false && button.parentNode !== gallery) ||
            button.parentNode !== gallery ||
            getSession().id !== originSessionId
          )
            return;
          const url = URL.createObjectURL(asset.blob);
          galleryUrls.push(url);
          const image = document.createElement('img');
          image.src = url;
          image.alt = 'Foto da etapa · cotas editáveis';
          button.prepend(image);
        })
        .catch(() => {
          badge.textContent = 'Imagem indisponível';
        });
    }
  }

  async function onAnnotateStepAttachment(stepId, index) {
    const sessionId = getSession().id;
    const step = findGuideStepById(getSession(), stepId);
    const attachment = normalizeAttachments(getSession().measures[stepId]?.attachments)[index];
    if (!attachment) return;
    try {
      const photoId =
        attachment.measurementPhotoId ||
        (await photoController.capture({
          sessionId,
          measureId: stepId,
          dataUrl: attachment.dataUrl,
          fileName: attachment.fileName,
          attachmentId: attachment.id,
          caption: step?.title || stepId,
        }));
      if (isCurrentCollection(sessionId, stepId))
        await editMeasurementPhoto(photoId, document.activeElement);
    } catch (error) {
      const msg = $('measure-msg');
      if (msg) {
        msg.textContent = systemError(
          error instanceof Error ? error.message : String(error),
          getSession().settings?.locale
        );
        msg.classList.remove('hidden');
      }
    }
  }

  async function onAddStepPhotos(files) {
    let context = captureContext;
    const revision = ++uploadRevision;
    captureContext = null;
    if (
      !context &&
      getSession().stage === 'guided_measure' &&
      store.getState().guideListSubview === 'form'
    ) {
      const liveStep = resolveActiveGuideStep(getSession(), store.getState().stepIndex);
      if (liveStep) {
        context = {
          sessionId: getSession().id,
          measureId: liveStep.id,
          caption: liveStep.title || liveStep.id,
        };
      }
    }
    if (!context || !files?.length) return;
    const startWipe = store.getState().wipeEpoch || 0;
    const sameSession = () =>
      revision === uploadRevision &&
      (store.getState().wipeEpoch || 0) === startWipe &&
      getSession().id === context.sessionId;
    const current = () =>
      sameSession() && isCurrentCollection(context.sessionId, context.measureId);
    const msg = $('measure-msg');
    if (msg && current()) {
      msg.className = 'alert';
      msg.textContent = 'Salvando foto…';
      msg.classList.remove('hidden');
    }
    const savedNames = [];
    try {
      for (const file of Array.from(files)) {
        if (file.size > 16 * 1024 * 1024)
          throw new Error('Foto acima de 16 MiB. Reduza o arquivo antes de importar.');
        const result = await readAndCompressImageFile(file, {
          maxEdge: 4096,
          quality: 0.92,
          maxChars: Math.floor((16 * 1024 * 1024) / 3) * 4,
          maxBytes: 16 * 1024 * 1024,
        });
        if (!sameSession()) return;
        if (!result.ok) throw new Error(result.error || 'Não foi possível ler a imagem.');
        const photoId = await photoController.capture({
          ...context,
          dataUrl: result.dataUrl,
          fileName: result.fileName,
        });
        if (!sameSession()) return;
        savedNames.push(result.fileName || file.name || 'foto');
        const binding = { measureId: context.measureId, valueKind: 'asBuilt' };
        if (sameSession() && resolveDimensionBinding(getSession(), binding).ok) {
          const added = addPhotoDimension(getSession(), photoId, binding, photoController.writerId);
          await photoController.save(added.session);
        }
      }
      if (!current()) return;
      const reference = `Foto desta etapa · ${savedNames.join(', ')}`.slice(0, 300);
      let referenceFilled = false;
      if (current()) {
        for (const id of ['unmeasured-evidence', 'sink-note-evidence']) {
          const input = /** @type {HTMLInputElement|null} */ ($(id));
          if (!input || input.value.trim() || input.closest('.hidden')) continue;
          input.value = reference;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          referenceFilled = true;
        }
      }
      if (msg && current()) {
        msg.className = 'alert success';
        // Confirma o evento concluído. A disponibilidade das cotas é resolvida
        // pelo editor contra a medida atual, sem manter instruções obsoletas.
        msg.textContent = referenceFilled
          ? 'Foto salva e vinculada. A referência da restrição foi preenchida; confira antes de registrar.'
          : 'Foto salva. Abra para editar e adicionar cotas.';
      }
    } catch (error) {
      if (msg && current()) {
        msg.className = 'alert error';
        msg.textContent = systemError(
          error instanceof Error ? error.message : String(error),
          getSession().settings?.locale
        );
      }
    } finally {
      if (current()) renderStepAttachments(context.measureId);
      for (const id of ['step-photo-input', 'step-photo-input-gallery']) {
        const input = $(id);
        if (input && revision === uploadRevision && !captureContext)
          /** @type {HTMLInputElement} */ (input).value = '';
      }
    }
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
    captureStepPhotoContext,
    resumePendingPhotos,
  };
}
