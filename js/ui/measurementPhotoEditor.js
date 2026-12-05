// @ts-check
import { measurementPhotoText } from '../domain/i18n.js';
import { confirmDialog } from './appModal.js';
import { openPhotoOverlayEditor } from './photoOverlayEditor.js';
import {
  addPhotoDimension,
  initialDimensionPlacement,
  updatePhotoDimension,
  setDimensionPlacement,
  dimensionMeasureGroups,
  resolveDimensionBinding,
  dimensionPresentation,
} from '../domain/photoDimensions.js';
import { resolveMeasureConflict } from '../domain/measureConflicts.js';
import { newPhotoId, reassignMeasurementPhotoStep } from '../domain/measurementPhotos.js';
import { nextPhotoVersion, resolvePhotoEntityConflict } from '../domain/photoDimensionMerge.js';
import { linearDimensionGeometry, clientToPhotoPoint } from '../domain/photoDimensionGeometry.js';

const NS = 'http://www.w3.org/2000/svg';
const svgNode = (tag, attrs = {}) => {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
};
const copy = (value) => JSON.parse(JSON.stringify(value));
const cssEscape = (value) => {
  const str = String(value ?? '');
  return typeof globalThis.CSS?.escape === 'function'
    ? globalThis.CSS.escape(str)
    : str.replace(/["\\]/g, '\\$&');
};

/** @param {{photoId:string,getSession:Function,controller:any,opener?:any,onClose?:Function,onGenerate?:Function|null,onCorrectMeasure?:Function|null,onDownload?:Function|null,onCompose?:Function|null,onBuildBackup?:Function|null}} options */
export async function openMeasurementPhotoEditor({
  photoId,
  getSession,
  controller,
  opener,
  onClose = () => {},
  onGenerate = null,
  onCorrectMeasure = null,
  onDownload = null,
  onCompose = null,
  onBuildBackup = null,
}) {
  const tr = (text) => measurementPhotoText(text, getSession().settings.locale);
  const sessionId = getSession().id;
  let session = getSession(),
    photo = session.measurementPhotos[photoId];
  if (!photo || photo.deleted) throw new Error('Foto removida.');
  let baseId = photo.activeBaseId;
  /** @type {string|null} */
  let selected = null;
  /** @type {string|null} */
  let url = null;
  let closed = false,
    busy = false,
    generating = false,
    dragMode = 'auto';
  /** @type {any} */
  let picking = null;
  let selectorTouched = false,
    imageAvailable = false,
    loadSequence = 0;
  /** @type {any} */
  let gesture = null;
  const undo = [],
    redo = [];
  /** @type {string|null} */
  let view = null;
  /** @type {any} */
  let viewportGesture = null;
  /** @type {{ close: (invalidated?: boolean) => void, refresh: () => void }|null} */
  let childOverlayEditor = null;
  const pointers = new Map();
  function startViewportGesture() {
    gesture = null;
    const asset = current().measurementPhotoAssets?.[baseId];
    const ctm = svg.getScreenCTM();
    if (!asset || !ctm) return;
    viewportGesture = {
      view: (view || `0 0 ${asset.width} ${asset.height}`).split(' ').map(Number),
      points: [...pointers.values()],
      inverse: ctm.inverse(),
    };
  }
  function moveViewport() {
    const initial = viewportGesture,
      points = [...pointers.values()];
    if (!initial || points.length !== initial.points.length) return;
    const asset = current().measurementPhotoAssets?.[baseId];
    if (!asset) return;
    const [x, y, w] = initial.view;
    const middle = (ps) => ({
      x: ps.reduce((sum, p) => sum + p.x, 0) / ps.length,
      y: ps.reduce((sum, p) => sum + p.y, 0) / ps.length,
    });
    const a = middle(initial.points),
      b = middle(points),
      toPhoto = (p) => new globalThis.DOMPoint(p.x, p.y).matrixTransform(initial.inverse);
    const anchor = toPhoto(a),
      target = toPhoto(b);
    const distance = (ps) => Math.hypot(ps[1].x - ps[0].x, ps[1].y - ps[0].y);
    const factor =
      points.length === 2
        ? Math.max(1, distance(initial.points)) / Math.max(1, distance(points))
        : 1;
    const nw = Math.max(asset.width / 8, Math.min(asset.width, w * factor)),
      nh = (nw * asset.height) / asset.width,
      r = nw / w;
    view = `${Math.max(0, Math.min(asset.width - nw, anchor.x - (target.x - x) * r))} ${Math.max(0, Math.min(asset.height - nh, anchor.y - (target.y - y) * r))} ${nw} ${nh}`;
    render();
  }
  const dialog = document.createElement('dialog');
  dialog.className = 'measurement-photo-editor';
  dialog.setAttribute('aria-label', tr('Foto cotada'));
  const controls = new Map();
  const toolbar = document.createElement('div');
  toolbar.className = 'measurement-photo-toolbar';
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  const list = document.createElement('div');
  list.className = 'measurement-photo-list';
  list.setAttribute('aria-label', tr('Cotas da foto'));
  const guidance = document.createElement('p');
  guidance.className = 'measurement-photo-guidance';
  const chooser = document.createElement('div');
  chooser.className = 'measurement-photo-chooser';
  const selectedInfo = document.createElement('p');
  selectedInfo.className = 'measurement-photo-selection';
  const tools = document.createElement('div');
  tools.className = 'measurement-photo-toolbar measurement-photo-tools';
  const svg = svgNode('svg', {
    role: 'img',
    'aria-label': tr('Foto com cotas editáveis'),
    tabindex: 0,
  });
  const stage = document.createElement('div');
  stage.className = 'measurement-photo-stage';
  stage.append(svg);
  const selector = document.createElement('select');
  selector.setAttribute('aria-label', tr('Medida para adicionar'));
  const valueKind = document.createElement('select');
  valueKind.setAttribute('aria-label', tr('Tipo de valor'));
  for (const [value, label] of [
    ['asBuilt', 'As-built'],
    ['safe', 'Seguro'],
  ]) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = tr(label);
    valueKind.append(option);
  }
  async function perform(action) {
    if (busy || closed) return;
    busy = true;
    updateControls();
    try {
      return await action();
    } catch (error) {
      if (!closed) status.textContent = tr(error instanceof Error ? error.message : String(error));
    } finally {
      busy = false;
      if (!closed) render();
    }
  }
  function button(label, action, parent = toolbar) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'secondary';
    b.dataset.actionLabel = label;
    b.textContent = tr(label);
    b.addEventListener('click', () => (label === 'Fechar' ? close() : void perform(action)));
    parent.append(b);
    if (parent !== list) controls.set(label, b);
    return b;
  }
  function current() {
    const latest = getSession();
    if (latest.id !== sessionId) throw new Error('Abra novamente o cômodo de origem.');
    return latest;
  }
  /**
   * @param {any} next
   * @param {any} [before]
   * @param {string | null} [afterId]
   * @param {boolean} [track]
   */
  async function commit(next, before = null, afterId = null, track = true) {
    {
      await controller.save(next);
      session = current();
      if (track && afterId) {
        undo.push({ before, after: copy(session.photoDimensions[afterId]) });
        if (undo.length > 50) undo.shift();
        redo.length = 0;
      }
      status.textContent = tr('Alteração salva.');
      render();
    }
  }
  async function edit(patch) {
    if (!selected) return;
    session = current();
    const before = copy(session.photoDimensions[selected]);
    await commit(
      updatePhotoDimension(session, selected, patch, controller.writerId),
      before,
      selected
    );
  }
  async function history(from, to, backwards) {
    const item = from.pop();
    if (!item) return;
    const target = backwards ? item.before : item.after;
    session = current();
    let id = item.liveId || item.after.id;
    const existing = session.photoDimensions[id];
    let next;
    if (!target || target.deleted)
      next =
        existing && !existing.deleted
          ? updatePhotoDimension(session, id, { deleted: true }, controller.writerId)
          : session;
    else if (!existing || existing.deleted) {
      id = newPhotoId('dim');
      const restored = {
        ...target,
        id,
        deleted: false,
        version: nextPhotoVersion(existing?.version, controller.writerId, newPhotoId('op')),
      };
      next = { ...session, photoDimensions: { ...session.photoDimensions, [id]: restored } };
    } else
      next = updatePhotoDimension(
        session,
        id,
        { binding: target.binding, placementsByBaseId: target.placementsByBaseId },
        controller.writerId
      );
    try {
      await commit(next, null, null, false);
      item.liveId = id;
      selected = id;
      to.push(item);
      render();
    } catch (error) {
      from.push(item);
      throw error;
    }
  }
  button('Fechar', close);
  button('Anotar / recortar / calibrar', async () => {
    const asset = await controller.media.getAsset(sessionId, baseId);
    if (!asset?.blob) throw new Error('Imagem indisponível. Sincronize as fotos.');
    const p = current().measurementPhotos[photoId];
    const original =
      baseId !== p.originalAssetId
        ? await controller.media.getAsset(sessionId, p.originalAssetId)
        : null;
    const overlayUrl = URL.createObjectURL(asset.blob),
      originalUrl = original?.blob ? URL.createObjectURL(original.blob) : null;
    try {
      childOverlayEditor = await openPhotoOverlayEditor({
        imageId: baseId,
        src: overlayUrl,
        originalSrc: originalUrl,
        originalImageId: p.originalAssetId,
        isAi: baseId !== p.originalAssetId,
        getSession,
        saveSession: controller.save,
        writerId: controller.writerId,
        onClose: () => {
          childOverlayEditor = null;
          URL.revokeObjectURL(overlayUrl);
          if (originalUrl) URL.revokeObjectURL(originalUrl);
          if (!closed) render();
        },
      });
    } catch (error) {
      childOverlayEditor = null;
      URL.revokeObjectURL(overlayUrl);
      if (originalUrl) URL.revokeObjectURL(originalUrl);
      throw error;
    }
  });
  const measureLabel = document.createElement('label');
  measureLabel.textContent = tr('Medida para adicionar');
  measureLabel.append(selector);
  const kindLabel = document.createElement('label');
  kindLabel.textContent = tr('Tipo de valor');
  kindLabel.append(valueKind);
  chooser.append(measureLabel, kindLabel);
  button('Adicionar cota', async () => {
    session = current();
    const result = addPhotoDimension(
      session,
      photoId,
      { measureId: selector.value, valueKind: valueKind.value },
      controller.writerId,
      baseId
    );
    selected = result.dimension.id;
    selectorTouched = false;
    await commit(result.session, null, selected);
    dragMode = 'auto';
    status.textContent = tr('Cota adicionada. Arraste A e B ou use Marcar 2 pontos.');
  });
  button('Desfazer', () => history(undo, redo, true));
  button('Refazer', () => history(redo, undo, false));
  button('Confirmar posição', async () => {
    if (!selected) return;
    session = current();
    const d = session.photoDimensions[selected],
      p = d.placementsByBaseId[baseId];
    if (!p) throw new Error('Posicione esta cota na imagem atual.');
    const asset = session.measurementPhotoAssets[baseId];
    if (!linearDimensionGeometry(p, asset.width, asset.height))
      throw new Error('Posicione as pontas dentro da imagem.');
    await commit(
      setDimensionPlacement(
        session,
        selected,
        baseId,
        { ...p, confirmed: true },
        controller.writerId
      ),
      copy(d),
      selected
    );
    picking = null;
    selectNextUnusedMeasure();
    status.textContent = tr(
      'Posição confirmada e salva. Escolha outra medida e toque em Adicionar cota, ou Concluir edição quando terminar.'
    );
  });
  button('Concluir edição', () => close(true));
  button('Excluir cota', () => edit({ deleted: true }));
  button('Duplicar', async () => {
    if (!selected) return;
    session = current();
    const source = session.photoDimensions[selected];
    const result = addPhotoDimension(session, photoId, source.binding, controller.writerId, baseId);
    selected = result.dimension.id;
    const placement = copy(
      source.placementsByBaseId[baseId] || result.dimension.placementsByBaseId[baseId]
    );
    placement.confirmed = false;
    placement.confirmedAt = null;
    const asset = session.measurementPhotoAssets[baseId];
    const shifted = copy(placement);
    for (const p of [shifted.a, shifted.b, shifted.labelPosition].filter(Boolean)) p.v += 0.06;
    await commit(
      setDimensionPlacement(
        result.session,
        selected,
        baseId,
        linearDimensionGeometry(shifted, asset.width, asset.height) ? shifted : placement,
        controller.writerId
      ),
      null,
      selected
    );
  });
  button('Trocar vínculo', async () => {
    const binding = { measureId: selector.value, valueKind: valueKind.value };
    const resolved = resolveDimensionBinding(current(), binding);
    if (!resolved.ok) throw new Error(resolved.reason);
    if (!selected) return;
    const placements = Object.fromEntries(
      Object.entries(current().photoDimensions[selected].placementsByBaseId).map(([k, p]) => [
        k,
        { ...p, confirmed: false, confirmedAt: null },
      ])
    );
    await edit({ binding, placementsByBaseId: placements });
  });
  if (onCorrectMeasure)
    button('Corrigir medida', () => {
      const id = selected
        ? current().photoDimensions[selected].binding.measureId
        : current().measurementPhotos[photoId].ownerStepId;
      close(true);
      onCorrectMeasure(id);
    });
  button('Baixar imagem cotada', async () =>
    offerDownload(
      await onCompose?.(current(), photoId, controller.media, { baseId }),
      'foto_cotada.png'
    )
  );
  button('Baixar JPEG cotado', async () =>
    offerDownload(
      await onCompose?.(current(), photoId, controller.media, {
        format: 'image/jpeg',
        baseId,
      }),
      'foto_cotada.jpg'
    )
  );
  button('Exportar somente cotas válidas', async () =>
    offerDownload(
      await onCompose?.(current(), photoId, controller.media, {
        validOnly: true,
        baseId,
      }),
      'foto_cotada_validas.png'
    )
  );
  button('Backup editável completo', async () =>
    offerDownload(
      new Blob([JSON.stringify(await onBuildBackup?.(current(), controller.media))], {
        type: 'application/json',
      }),
      'sessao_com_fotos.json'
    )
  );
  if (onGenerate)
    button('Gerar croqui com Imagine', async () => {
      generating = true;
      updateControls();
      status.textContent = tr('Gerando croqui… Continue a coleta se desejar.');
      let nextBase;
      try {
        nextBase = await onGenerate(photoId);
      } finally {
        generating = false;
      }
      if (!closed) {
        baseId = nextBase;
        await loadBase();
        status.textContent = tr(
          'Confira o croqui com o original e reposicione as cotas antes de usar.'
        );
      }
    });
  if (onCorrectMeasure)
    button(
      'Coletar/validar medida',
      () => {
        const id = current().measurementPhotos[photoId].ownerStepId;
        close(true);
        onCorrectMeasure(id);
      },
      chooser
    );
  const baseSelect = document.createElement('select');
  baseSelect.setAttribute('aria-label', tr('Original ou croqui'));
  toolbar.append(baseSelect);
  baseSelect.onchange = () =>
    void perform(async () => {
      baseId = baseSelect.value;
      gesture = null;
      picking = null;
      await loadBase();
    });
  button('Excluir foto do cômodo', async () => {
    if (
      !(await confirmDialog(
        tr('Excluir esta foto do cômodo? As cotas desta foto também saem. Não dá para desfazer.')
      ))
    )
      return;
    session = current();
    const photo = session.measurementPhotos[photoId];
    let next = {
      ...session,
      measurementPhotos: {
        ...session.measurementPhotos,
        [photoId]: {
          ...photo,
          deleted: true,
          version: nextPhotoVersion(photo.version, controller.writerId, newPhotoId('op')),
        },
      },
    };
    for (const d of Object.values(next.photoDimensions))
      if (d.photoId === photoId && !d.deleted)
        next = updatePhotoDimension(next, d.id, { deleted: true }, controller.writerId);
    next.measures = Object.fromEntries(
      Object.entries(next.measures).map(([id, e]) => [
        id,
        { ...e, attachments: e.attachments.filter((a) => a.measurementPhotoId !== photoId) },
      ])
    );
    await commit(next);
    close(true);
  });
  button('Excluir versão do croqui', async () => {
    session = current();
    const p = session.measurementPhotos[photoId];
    if (baseId === p.originalAssetId)
      throw new Error('O original é preservado. Escolha uma versão do croqui.');
    if (!(await confirmDialog(tr('Excluir esta versão do croqui? O original permanece.')))) return;
    const removed = baseId;
    const next = {
      ...session,
      measurementPhotos: {
        ...session.measurementPhotos,
        [photoId]: {
          ...p,
          baseIds: p.baseIds.filter((id) => id !== removed),
          removedBaseIds: [...new Set([...(p.removedBaseIds || []), removed])],
          activeBaseId: p.activeBaseId === removed ? p.originalAssetId : p.activeBaseId,
          version: nextPhotoVersion(p.version, controller.writerId, newPhotoId('op')),
        },
      },
      photoDimensions: { ...session.photoDimensions },
    };
    for (const [id, d] of Object.entries(next.photoDimensions))
      if (d.photoId === photoId) {
        const placements = { ...d.placementsByBaseId };
        delete placements[removed];
        next.photoDimensions[id] = {
          ...d,
          placementsByBaseId: placements,
          version: nextPhotoVersion(d.version, controller.writerId, newPhotoId('op')),
        };
      }
    baseId = p.originalAssetId;
    await commit(next);
    await loadBase();
  });
  button('Usar este fundo', async () => {
    session = current();
    const p = session.measurementPhotos[photoId];
    if (p.activeBaseId === baseId) {
      status.textContent = tr('Este fundo já é o usado na miniatura.');
      return;
    }
    await commit({
      ...session,
      measurementPhotos: {
        ...session.measurementPhotos,
        [photoId]: {
          ...p,
          activeBaseId: baseId,
          version: nextPhotoVersion(p.version, controller.writerId, newPhotoId('op')),
        },
      },
    });
    status.textContent = tr('Fundo da miniatura atualizado.');
  });
  button(
    'Posicionar nesta imagem',
    async () => {
      if (!selected) return;
      const d = current().photoDimensions[selected];
      await commit(
        setDimensionPlacement(
          current(),
          selected,
          baseId,
          initialDimensionPlacement(current(), d.binding, photoId, baseId),
          controller.writerId
        ),
        copy(d),
        selected
      );
    },
    tools
  );
  for (const [label, mode] of [
    ['Mover pontas', 'auto'],
    ['Mover cota', 'line'],
    ['Mover texto', 'label'],
    ['Afastar linha', 'offset'],
  ])
    button(
      label,
      () => {
        dragMode = mode;
        picking = null;
        render();
      },
      tools
    );
  button(
    'Marcar 2 pontos',
    () => {
      picking = { id: selected, first: null };
      gesture = null;
      render();
    },
    tools
  );
  button(
    'Ajustar imagem',
    () => {
      view = null;
      gesture = null;
      picking = null;
      render();
    },
    tools
  );
  const details = document.createElement('details');
  details.className = 'measurement-photo-options';
  const summary = document.createElement('summary');
  summary.textContent = tr('Vínculo, fundo e arquivos');
  details.append(summary);
  const extras = document.createElement('div');
  extras.className = 'measurement-photo-toolbar measurement-photo-extra';
  details.append(extras);
  const quick = document.createElement('div');
  quick.className = 'measurement-photo-toolbar measurement-photo-quick';
  for (const node of [...toolbar.children]) {
    const label = /** @type {HTMLElement} */ (node).dataset?.actionLabel || '';
    if (['Confirmar posição', 'Concluir edição', 'Excluir cota', 'Duplicar'].includes(label))
      quick.append(node);
    else if (label === 'Adicionar cota' || label === 'Trocar vínculo') chooser.append(node);
    else if (!['Fechar', 'Desfazer', 'Refazer'].includes(label)) extras.append(node);
  }
  const ownerStepSelect = document.createElement('select');
  ownerStepSelect.setAttribute('aria-label', tr('Etapa vinculada'));
  ownerStepSelect.addEventListener(
    'change',
    () =>
      void perform(async () => {
        const targetStepId = ownerStepSelect.value;
        if (!targetStepId) return;
        const optLabel = ownerStepSelect.selectedOptions?.[0]?.textContent?.trim() || targetStepId;
        const next = reassignMeasurementPhotoStep(current(), photoId, targetStepId, {
          caption: optLabel,
          writerId: controller.writerId,
        });
        await commit(next, null, null, false);
        status.textContent = tr('Etapa vinculada da foto atualizada.');
      })
  );
  const ownerStepLabel = document.createElement('label');
  ownerStepLabel.textContent = tr('Etapa vinculada');
  ownerStepLabel.append(ownerStepSelect);
  const baseLabel = document.createElement('label');
  baseLabel.textContent = tr('Original ou croqui');
  baseLabel.append(baseSelect);
  extras.prepend(ownerStepLabel, baseLabel);
  const saveLink = document.createElement('a');
  saveLink.className = 'measurement-photo-save';
  saveLink.hidden = true;
  saveLink.rel = 'noopener';
  extras.append(saveLink);
  function offerDownload(blob, name) {
    if (saveLink.href.startsWith('blob:')) URL.revokeObjectURL(saveLink.href);
    const url = URL.createObjectURL(blob);
    saveLink.href = url;
    saveLink.download = name;
    saveLink.textContent = `${tr('Toque para guardar')} ${name}`;
    saveLink.hidden = false;
    if (typeof onDownload === 'function') onDownload(blob, name);
    status.textContent = tr(
      'Arquivo pronto. Se o download não começou, toque em «Toque para guardar».'
    );
  }
  controls.get('Adicionar cota').classList.remove('secondary');
  controls.get('Confirmar posição').classList.remove('secondary');
  const header = document.createElement('div');
  header.className = 'measurement-photo-header';
  header.append(toolbar, chooser, guidance);
  dialog.append(header, tools, stage, selectedInfo, quick, status, list, details);
  document.body.append(dialog);
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    if (gesture || viewportGesture || picking) {
      gesture = null;
      viewportGesture = null;
      picking = null;
      render();
    } else close();
  });
  function close(force = false) {
    if (closed) return;
    if (busy && !generating && !force) {
      status.textContent = tr('Aguarde a gravação antes de fechar.');
      return;
    }
    closed = true;
    gesture = null;
    if (childOverlayEditor) {
      const child = childOverlayEditor;
      childOverlayEditor = null;
      try {
        child.close(true);
      } catch {
        /* ignore */
      }
    }
    if (url) URL.revokeObjectURL(url);
    if (saveLink.href.startsWith('blob:')) URL.revokeObjectURL(saveLink.href);
    try {
      if (dialog.open) dialog.close();
    } catch {
      /* ignore */
    }
    dialog.remove();
    opener?.focus?.({ preventScroll: true });
    onClose();
  }
  function selectNextUnusedMeasure() {
    const used = new Set(
      Object.values(current().photoDimensions)
        .filter((d) => d.photoId === photoId && !d.deleted)
        .map((d) => d.binding.measureId)
    );
    const next = [...selector.options].map((o) => o.value).find((id) => id && !used.has(id));
    if (next) selector.value = next;
    selectorTouched = false;
    updateControls();
  }
  function updateControls() {
    if (closed) return;
    const session = current(),
      photo = session.measurementPhotos[photoId];
    if (!photo || photo.deleted) return;
    const dimension = selected ? session.photoDimensions[selected] : null;
    const placement = dimension?.placementsByBaseId[baseId];
    const hasMeasures = [...selector.options].some((option) => option.value);
    const asset = session.measurementPhotoAssets?.[baseId];
    const positioned =
      asset && placement && linearDimensionGeometry(placement, asset.width, asset.height);
    const presentation = dimension ? dimensionPresentation(session, dimension, baseId) : null;
    const live = Object.values(session.photoDimensions).filter(
      (d) => d.photoId === photoId && !d.deleted
    );
    for (const [label, control] of controls) {
      let enabled = true;
      if (label === 'Fechar') enabled = !busy || generating;
      else if (busy) enabled = false;
      else if (label === 'Adicionar cota' || label === 'Trocar vínculo')
        enabled = imageAvailable && hasMeasures && (label !== 'Trocar vínculo' || !!dimension);
      else if (label === 'Desfazer') enabled = undo.length > 0;
      else if (label === 'Refazer') enabled = redo.length > 0;
      else if (
        [
          'Confirmar posição',
          'Mover pontas',
          'Mover cota',
          'Mover texto',
          'Afastar linha',
          'Marcar 2 pontos',
        ].includes(label)
      )
        enabled = Boolean(
          imageAvailable &&
          !!positioned &&
          (label !== 'Confirmar posição' ||
            (presentation?.binding.ok && !placement.confirmed && !picking))
        );
      else if (['Excluir cota', 'Duplicar'].includes(label)) enabled = !!dimension;
      else if (label === 'Posicionar nesta imagem')
        enabled = imageAvailable && !!dimension && !placement;
      else if (label.startsWith('Baixar') || label === 'Exportar somente cotas válidas')
        enabled = imageAvailable && live.length > 0;
      else if (label === 'Excluir versão do croqui') enabled = baseId !== photo.originalAssetId;
      else if (label === 'Anotar / recortar / calibrar') enabled = imageAvailable;
      else if (label === 'Gerar croqui com Imagine')
        enabled = imageAvailable && photo.baseIds.length < 3 && !generating;
      else if (label === 'Usar este fundo')
        enabled = imageAvailable && baseId !== photo.activeBaseId;
      else if (label === 'Corrigir medida' || label === 'Coletar/validar medida') enabled = !busy;
      control.disabled = !enabled;
    }
    controls.get('Confirmar posição').textContent = tr(
      placement?.confirmed ? 'Posição confirmada' : 'Confirmar posição'
    );
    controls.get('Posicionar nesta imagem').hidden = !dimension || !!placement;
    if (controls.has('Coletar/validar medida'))
      controls.get('Coletar/validar medida').hidden = hasMeasures;
    if (controls.has('Trocar vínculo')) {
      const sameBinding =
        !!dimension &&
        selector.value === dimension.binding.measureId &&
        valueKind.value === dimension.binding.valueKind;
      controls.get('Trocar vínculo').hidden = !dimension || sameBinding || !selectorTouched;
    }
    for (const [label, mode] of [
      ['Mover pontas', 'auto'],
      ['Mover cota', 'line'],
      ['Mover texto', 'label'],
      ['Afastar linha', 'offset'],
    ])
      controls.get(label).setAttribute('aria-pressed', String(dragMode === mode && !picking));
    controls.get('Marcar 2 pontos').setAttribute('aria-pressed', String(!!picking));
    selector.disabled = busy || !hasMeasures;
    valueKind.disabled = busy;
    ownerStepSelect.disabled = busy;
    baseSelect.disabled = busy;
    selectedInfo.textContent = presentation
      ? presentation.binding.title +
        ' · ' +
        (presentation.binding.ok ? presentation.binding.label : tr('Medida indisponível')) +
        ' · ' +
        tr(presentation.state)
      : tr('Nenhuma cota selecionada.');
    guidance.textContent = !hasMeasures
      ? tr(
          'Ainda não há medidas validadas para cotar. Conclua as 3 leituras e confirme cada ponto (ou N/A); depois volte a esta foto.'
        )
      : picking
        ? tr(picking.first ? 'Toque na segunda ponta da cota.' : 'Toque na primeira ponta da cota.')
        : !dimension
          ? tr(
              'Escolha uma medida e toque em Adicionar cota. O valor vem da coleta, não dos pixels.'
            )
          : !placement
            ? tr(
                'Esta cota ainda não foi posicionada neste fundo. Toque em Posicionar nesta imagem.'
              )
            : placement.confirmed
              ? tr(
                  'Posição confirmada. Pode adicionar outra cota nesta foto ou toque em Concluir edição quando terminar.'
                )
              : tr(
                  'Arraste A e B até os limites medidos e confirme. Use as ferramentas para mover a linha ou o texto. A imagem não tem escala.'
                );
    tools.hidden = !dimension;
    quick.hidden = !dimension && !live.length;
    selectedInfo.hidden = !dimension;
    stage.setAttribute('aria-busy', String(!imageAvailable));
  }
  function render() {
    if (closed) return;
    session = current();
    photo = session.measurementPhotos[photoId];
    if (!photo || photo.deleted) {
      close(true);
      return;
    }
    if (!photo.baseIds.includes(baseId)) {
      baseId = photo.activeBaseId;
      void loadBase().catch((error) => {
        status.textContent = error.message;
      });
      return;
    }
    const dimensions = Object.values(session.photoDimensions).filter(
      (d) => !d.deleted && d.photoId === photoId
    );
    if (!dimensions.some((d) => d.id === selected)) selected = dimensions[0]?.id || null;
    const asset = session.measurementPhotoAssets?.[baseId];
    if (!asset) {
      svg.replaceChildren();
      updateControls();
      return;
    }
    svg.replaceChildren();
    svg.setAttribute('viewBox', view || `0 0 ${asset.width} ${asset.height}`);
    if (url) svg.append(svgNode('image', { href: url, width: asset.width, height: asset.height }));
    const previous = selector.value;
    selector.replaceChildren();
    for (const [index, steps] of dimensionMeasureGroups(session, photo).entries()) {
      const group = document.createElement('optgroup');
      group.label = tr(
        ['Elemento relacionado', 'Mesma parede', 'Todas as medidas deste cômodo'][index]
      );
      for (const step of steps) {
        const binding = resolveDimensionBinding(session, {
          measureId: step.id,
          valueKind: valueKind.value,
        });
        if (!binding.ok) continue;
        const option = document.createElement('option');
        option.value = step.id;
        option.textContent = `${binding.title} · ${binding.label}${binding.face ? ' · ' + binding.face : ''}`;
        group.append(option);
      }
      if (group.children.length) selector.append(group);
    }
    if (!selector.options.length) {
      const option = document.createElement('option');
      option.value = '';
      option.textContent = tr('Nenhuma medida validada');
      selector.append(option);
    }
    if ([...selector.options].some((o) => o.value === previous)) selector.value = previous;
    updateControls();
    baseSelect.replaceChildren();
    for (const id of photo.baseIds) {
      const option = document.createElement('option');
      option.value = id;
      option.textContent = tr(id === photo.originalAssetId ? 'Original' : 'Croqui · conferir');
      baseSelect.append(option);
    }
    baseSelect.value = baseId;
    ownerStepSelect.replaceChildren();
    const seenOwnerSteps = new Set();
    const addOwnerOpt = (stepId, labelText) => {
      if (!stepId || seenOwnerSteps.has(stepId)) return;
      seenOwnerSteps.add(stepId);
      const opt = document.createElement('option');
      opt.value = stepId;
      opt.textContent = labelText;
      ownerStepSelect.append(opt);
    };
    addOwnerOpt('setup_photos', tr('Vista geral / ambiente (sem etapa específica)'));
    for (const steps of dimensionMeasureGroups(session, photo)) {
      for (const st of steps) {
        addOwnerOpt(st.id, st.title || st.id);
      }
    }
    if (!seenOwnerSteps.has(photo.ownerStepId)) {
      addOwnerOpt(photo.ownerStepId, photo.caption || photo.ownerStepId);
    }
    ownerStepSelect.value = photo.ownerStepId;
    list.replaceChildren();
    for (const [key, c] of Object.entries(session.measureConflicts || {}))
      for (let i = 0; i < 2; i++)
        button(
          'Medida em conflito: ' +
            c.measureId +
            ' · revisão ' +
            (i + 1) +
            ' · ' +
            [c.variants[i].reading1, c.variants[i].reading2, c.variants[i].reading3].join(' / ') +
            ' mm',
          () => commit(resolveMeasureConflict(current(), key, i)),
          list
        );
    for (const [key, c] of Object.entries(session.photoDimensionConflicts || {}))
      if (c.entityId === photoId || session.photoDimensions[c.entityId]?.photoId === photoId) {
        for (let i = 0; i < 2; i++)
          button(
            'Conflito: usar variante ' + (i + 1) + ' · ' + c.variants[i].version.writerId,
            () => commit(resolvePhotoEntityConflict(current(), key, i, controller.writerId)),
            list
          );
      }
    for (const d of Object.values(session.photoDimensions).filter(
      (d) => !d.deleted && d.photoId === photoId
    )) {
      const state = dimensionPresentation(session, d, baseId),
        p = gesture?.id === d.id ? gesture.preview : state.placement;
      const entry = button(
        `${state.binding.title}: ${state.binding.ok ? state.binding.label : '—'} · ${tr(state.state)}`,
        () => {
          selected = d.id;
          picking = null;
          selector.value = d.binding.measureId;
          selectorTouched = false;
          render();
        },
        list
      );
      entry.setAttribute('aria-pressed', String(selected === d.id));
      const g = linearDimensionGeometry(p, asset.width, asset.height);
      if (!g) continue;
      const group = svgNode('g', { 'data-dimension': d.id });
      for (const [a, b] of g.lines) {
        group.append(
          svgNode('line', {
            x1: a.x,
            y1: a.y,
            x2: b.x,
            y2: b.y,
            stroke: '#171717',
            'stroke-width': 6,
            'vector-effect': 'non-scaling-stroke',
          })
        );
        group.append(
          svgNode('line', {
            x1: a.x,
            y1: a.y,
            x2: b.x,
            y2: b.y,
            stroke: '#FFD400',
            'stroke-width': 3,
            'vector-effect': 'non-scaling-stroke',
            'data-handle': 'line',
          })
        );
      }
      for (const [a, b] of g.lines)
        group.append(
          svgNode('line', {
            x1: a.x,
            y1: a.y,
            x2: b.x,
            y2: b.y,
            stroke: 'transparent',
            'stroke-width': 44,
            'vector-effect': 'non-scaling-stroke',
            'data-handle': 'line',
          })
        );
      for (const arrow of g.arrows)
        group.append(
          svgNode('polygon', {
            points: arrow.map((p) => `${p.x},${p.y}`).join(' '),
            fill: '#FFD400',
            stroke: '#171717',
          })
        );
      const text = svgNode('text', {
        x: g.label.x,
        y: g.label.y,
        fill: '#FFD400',
        stroke: '#171717',
        'stroke-width': 3,
        'paint-order': 'stroke',
        'text-anchor': 'middle',
        'dominant-baseline': 'middle',
        'font-size': Math.max(asset.width * 0.018, 16 * screenUnit()),
        'font-weight': 'bold',
        'data-handle': 'label',
        tabindex: 0,
        role: 'button',
        'aria-label': tr('Arrastar texto da cota'),
      });
      text.textContent = state.binding.ok ? state.binding.label : tr('Medida indisponível');
      group.append(text);
      if (selected === d.id)
        for (const [handle, point] of /** @type {Array<[string, { x: number, y: number }]>} */ ([
          ['a', g.a],
          ['b', g.b],
          ...(dragMode === 'offset'
            ? [
                /** @type {[string, { x: number, y: number }]} */ ([
                  'offset',
                  { x: (g.start.x + g.end.x) / 2, y: (g.start.y + g.end.y) / 2 },
                ]),
              ]
            : []),
        ])) {
          const circle = svgNode('circle', {
            cx: point.x,
            cy: point.y,
            r: 22 * screenUnit(),
            fill: 'transparent',
            stroke: '#fff',
            'stroke-width': 2,
            'vector-effect': 'non-scaling-stroke',
            tabindex: 0,
            role: 'button',
            'aria-label': tr('Mover ponto') + ' ' + handle.toUpperCase(),
            'data-handle': handle,
          });
          group.append(circle);
          const dot = svgNode('circle', {
            cx: point.x,
            cy: point.y,
            r: 6 * screenUnit(),
            fill: '#1b72d1',
            stroke: 'white',
            'stroke-width': 2,
            'vector-effect': 'non-scaling-stroke',
            'pointer-events': 'none',
          });
          group.append(dot);
          const label = svgNode('text', {
            x: point.x,
            y: point.y - 28 * screenUnit(),
            fill: 'white',
            stroke: '#171717',
            'stroke-width': 3,
            'paint-order': 'stroke',
            'font-size': 14 * screenUnit(),
            'text-anchor': 'middle',
            'pointer-events': 'none',
          });
          label.textContent = handle.toUpperCase();
          group.append(label);
        }
      svg.append(group);
    }
  }
  function screenUnit() {
    const matrix = svg.getScreenCTM();
    return matrix ? 1 / Math.hypot(matrix.a, matrix.b) : 1;
  }
  selector.onchange = () => {
    selectorTouched = true;
    updateControls();
  };
  valueKind.onchange = () => {
    selectorTouched = true;
    render();
  };
  async function loadBase() {
    const sequence = ++loadSequence,
      requestedBase = baseId;
    if (url) URL.revokeObjectURL(url);
    url = null;
    imageAvailable = false;
    view = null;
    render();
    dialog.scrollTop = 0;
    list.scrollTop = 0;
    const stored = await controller.media.getAsset(sessionId, requestedBase);
    if (closed || sequence !== loadSequence || requestedBase !== baseId) return;
    if (stored) {
      const candidate = URL.createObjectURL(stored.blob);
      const image = new Image();
      image.src = candidate;
      try {
        await image.decode();
      } catch (error) {
        URL.revokeObjectURL(candidate);
        throw error;
      }
      if (closed || sequence !== loadSequence) {
        URL.revokeObjectURL(candidate);
        return;
      }
      url = candidate;
      imageAvailable = true;
    } else status.textContent = tr('Imagem ainda não disponível neste aparelho.');
    render();
  }
  svg.addEventListener('pointerdown', (event) => {
    if (busy || !imageAvailable) return;
    if (picking) {
      const asset = current().measurementPhotoAssets[baseId];
      const point = clientToPhotoPoint(
        svg,
        event.clientX,
        event.clientY,
        asset.width,
        asset.height
      );
      if (!picking.first) {
        picking.first = point;
        updateControls();
      } else {
        const d = current().photoDimensions[picking.id];
        const p = {
          ...initialDimensionPlacement(current(), d.binding),
          a: picking.first,
          b: point,
          offsetN: 0,
        };
        if (!linearDimensionGeometry(p, asset.width, asset.height)) {
          status.textContent = tr('Escolha dois pontos distintos.');
          return;
        }
        picking = null;
        void perform(() =>
          commit(
            setDimensionPlacement(current(), d.id, baseId, p, controller.writerId),
            copy(d),
            d.id
          )
        );
      }
      event.preventDefault();
      return;
    }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    svg.setPointerCapture(event.pointerId);
    if (pointers.size > 1) {
      startViewportGesture();
      event.preventDefault();
      render();
      return;
    }
    const group = event.target.closest('[data-dimension]');
    if (!group) {
      startViewportGesture();
      event.preventDefault();
      return;
    }
    selected = group.getAttribute('data-dimension');
    if (!selected) return;
    const d = current().photoDimensions[selected],
      asset = current().measurementPhotoAssets[baseId];
    const p = d.placementsByBaseId[baseId];
    if (!p) {
      render();
      return;
    }
    gesture = {
      id: selected,
      pointer: event.pointerId,
      start: clientToPhotoPoint(svg, event.clientX, event.clientY, asset.width, asset.height),
      before: copy(d),
      preview: copy(p),
      handle: dragMode === 'auto' ? event.target.getAttribute('data-handle') || 'line' : dragMode,
    };
    svg.setPointerCapture(event.pointerId);
    event.preventDefault();
    render();
  });
  svg.addEventListener('pointermove', (event) => {
    if (pointers.has(event.pointerId))
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (viewportGesture) {
      moveViewport();
      return;
    }
    if (!gesture || gesture.pointer !== event.pointerId) return;
    const asset = current().measurementPhotoAssets[baseId],
      p = clientToPhotoPoint(svg, event.clientX, event.clientY, asset.width, asset.height),
      original = gesture.before.placementsByBaseId[baseId];
    if (!p || !gesture.start) return;
    const next = copy(original),
      du = p.u - gesture.start.u,
      dv = p.v - gesture.start.v;
    if (['a', 'b'].includes(gesture.handle)) next[gesture.handle] = p;
    else if (gesture.handle === 'label') next.labelPosition = p;
    else if (gesture.handle === 'offset') {
      const g = linearDimensionGeometry(original, asset.width, asset.height);
      if (g)
        next.offsetN =
          original.offsetN +
          (du * asset.width * g.normal.x + dv * asset.height * g.normal.y) /
            Math.max(asset.width, asset.height);
    } else {
      next.a = { u: original.a.u + du, v: original.a.v + dv };
      next.b = { u: original.b.u + du, v: original.b.v + dv };
      if (original.labelPosition)
        next.labelPosition = { u: original.labelPosition.u + du, v: original.labelPosition.v + dv };
    }
    if (
      [next.a, next.b, next.labelPosition]
        .filter(Boolean)
        .some((p) => p.u < 0 || p.u > 1 || p.v < 0 || p.v > 1) ||
      !linearDimensionGeometry(next, asset.width, asset.height)
    )
      return;
    next.confirmed = false;
    next.confirmedAt = null;
    gesture.preview = next;
    render();
  });
  svg.addEventListener('pointerup', async (event) => {
    pointers.delete(event.pointerId);
    if (viewportGesture) {
      viewportGesture = null;
      pointers.clear();
      return;
    }
    if (!gesture || gesture.pointer !== event.pointerId) return;
    const g = gesture;
    gesture = null;
    if (JSON.stringify(g.preview) !== JSON.stringify(g.before.placementsByBaseId[baseId]))
      await perform(() =>
        commit(
          setDimensionPlacement(current(), g.id, baseId, g.preview, controller.writerId),
          g.before,
          g.id
        )
      );
    else render();
  });
  svg.addEventListener('pointercancel', () => {
    pointers.clear();
    viewportGesture = null;
    gesture = null;
    render();
  });
  svg.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      gesture = null;
      const asset = current().measurementPhotoAssets[baseId];
      const [x, y, w, h] = (view || `0 0 ${asset.width} ${asset.height}`).split(' ').map(Number);
      const factor = event.deltaY > 0 ? 1.15 : 1 / 1.15;
      const nw = Math.max(asset.width / 8, Math.min(asset.width, w * factor)),
        nh = (nw * asset.height) / asset.width;
      view = `${Math.max(0, Math.min(asset.width - nw, x + (w - nw) / 2))} ${Math.max(0, Math.min(asset.height - nh, y + (h - nh) / 2))} ${nw} ${nh}`;
      render();
    },
    { passive: false }
  );
  svg.addEventListener('keydown', async (event) => {
    if (event.key === 'Escape') {
      if (gesture || viewportGesture || picking) {
        event.preventDefault();
        event.stopPropagation();
      }
      pointers.clear();
      picking = null;
      viewportGesture = null;
      gesture = null;
      render();
      return;
    }
    if (!selected || busy) return;
    if (event.key === 'Delete') {
      event.preventDefault();
      await perform(() => edit({ deleted: true }));
      return;
    }
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
      event.key
    ];
    if (!delta) return;
    event.preventDefault();
    const asset = current().measurementPhotoAssets[baseId],
      d = current().photoDimensions[selected],
      p = d.placementsByBaseId[baseId] ? copy(d.placementsByBaseId[baseId]) : null;
    if (!p) return;
    const handle = dragMode === 'auto' ? event.target.getAttribute('data-handle') || 'a' : dragMode;
    const dx = delta[0] * (event.shiftKey ? 10 : 1),
      dy = delta[1] * (event.shiftKey ? 10 : 1);
    const geometry = linearDimensionGeometry(p, asset.width, asset.height);
    if (!geometry) return;
    if (handle === 'offset')
      p.offsetN +=
        (dx * geometry.normal.x + dy * geometry.normal.y) / Math.max(asset.width, asset.height);
    else if (handle === 'line') {
      for (const point of [p.a, p.b, p.labelPosition].filter(Boolean)) {
        point.u += dx / asset.width;
        point.v += dy / asset.height;
      }
    } else {
      const key = handle === 'label' ? 'labelPosition' : handle;
      if (!p[key])
        p[key] = { u: geometry.label.x / asset.width, v: geometry.label.y / asset.height };
      p[key].u = Math.max(0, Math.min(1, p[key].u + dx / asset.width));
      p[key].v = Math.max(0, Math.min(1, p[key].v + dy / asset.height));
    }
    try {
      p.confirmed = false;
      p.confirmedAt = null;
      await perform(() =>
        commit(
          setDimensionPlacement(current(), selected, baseId, p, controller.writerId),
          copy(d),
          selected
        )
      );
      svg
        .querySelector(
          '[data-dimension="' + cssEscape(selected) + '"] [data-handle="' + cssEscape(handle) + '"]'
        )
        ?.focus({ preventScroll: true });
    } catch (error) {
      status.textContent = tr(error instanceof Error ? error.message : String(error));
    }
  });
  dialog.showModal();
  status.textContent = '';
  try {
    await loadBase();
  } catch (error) {
    close();
    throw error;
  }
  return { close: () => close(true), refresh: render };
}
