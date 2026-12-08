// @ts-check
import { setPhotoLibraryFlag } from '../domain/photoManagement.js';
import {
  homography,
  project,
  correctLensPoint,
  uncorrectLensPoint,
} from '../domain/photoGeometry.js';
import { adjustPhotoCanvas, warpPhotoCanvas } from './photoAdjustments.js';
import {
  observePhotoPoint,
  projectSurveyPoints,
  resolveSurveyPointConflict,
} from '../domain/surveyPoints.js';
import { exportPhotoOverlay } from './photoOverlayExport.js';
import { makeInfoTipBtn, wireInfoTips } from './infoTips.js';
import { confirmDialog } from './appModal.js';
import {
  createPhotoOverlay,
  normalizePhotoOverlays,
  overlayReferenceReady,
  withReferenceAcceptance,
  addOverlayAnnotation,
  restorePhotoOverlay,
  resetPhotoOverlay,
  mergePhotoOverlays,
  resolveOverlayConflict,
  cropPhotoView,
  calibrateBaseline,
  calibrateWallPlane,
  calibrationIsCurrent,
  photoPointToBaseline,
  photoToView,
  viewToPhoto,
  photoWallChoices,
  IDENTITY_PHOTO_VIEW,
} from '../domain/photoOverlay.js';
import { newPhotoId } from '../domain/measurementPhotos.js';
import { nextPhotoVersion } from '../domain/photoDimensionMerge.js';
import { SURVEY_GEOMETRY_RULES } from '../domain/wallFrame.js';
import { systemText, systemError, uiText } from '../domain/uiSystemText.js';

const NS = 'http://www.w3.org/2000/svg';
const node = (tag, attrs = {}) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
};
const copy = (v) => globalThis.structuredClone(v);
const openEditors = new Set();
export function closePhotoOverlayEditors() {
  for (const close of openEditors) close();
}

/** Full-screen field editor. Only the byte-free overlay is saved after each gesture. */
/** @param {{imageId:string,src:string,originalSrc?:string|null,originalImageId?:string|null,isAi?:boolean,getSession:Function,saveSession:Function,writerId:string,onReplace?:Function|null,onClose?:Function,onDownload?:((blob:Blob,name:string)=>Promise<any>|any)|null}} options */
export async function openPhotoOverlayEditor({
  imageId,
  src,
  originalSrc = null,
  originalImageId = null,
  isAi = false,
  getSession,
  saveSession,
  writerId,
  onClose = () => {},
  onReplace = null,
  onDownload = null,
}) {
  const sessionId = getSession().id;
  const loc = () => getSession().settings?.locale;
  const tr = (text) => systemText(text, loc());
  const image = new Image();
  image.src = src;
  await image.decode();
  if (getSession().id !== sessionId) throw new Error('O cômodo mudou. Abra a foto novamente.');
  let overlay =
    getSession().photoOverlays?.[imageId] ||
    createPhotoOverlay(imageId, image.naturalWidth, image.naturalHeight, writerId);
  if (overlay.width !== image.naturalWidth || overlay.height !== image.naturalHeight)
    throw new Error(
      'A imagem mudou de resolução. Preserve a original e importe a substituta como nova foto.'
    );
  const originalImage = originalSrc ? new Image() : null;
  if (originalImage && originalSrc) {
    originalImage.src = originalSrc;
    await originalImage.decode();
  }
  let rasterKey = '',
    displaySrc = src;
  /** @type {string|null} */
  let alignedSrc = null;
  let alignmentPoints = [];
  /** @type {any} */
  let failedEdit = null;
  let tool = 'hand',
    pending = [],
    busy = false,
    closed = false,
    zoom = 1,
    pan = { x: 0, y: 0 };
  /** @type {any} */
  let gesture = null;
  const undo = [],
    redo = [],
    pointers = new Map(),
    buttons = new Map();
  const opener = document.activeElement;
  const dialog = document.createElement('dialog');
  dialog.className = 'photo-overlay-editor';
  dialog.setAttribute('aria-label', tr('Editar foto e croqui'));
  const head = document.createElement('div');
  head.className = 'po-toolbar';
  const title = document.createElement('strong');
  title.textContent = isAi || originalSrc ? tr('CROQUIS IMAGINE') : tr('ORIGINAIS');
  head.append(title);
  const status = document.createElement('p');
  status.className = 'po-status';
  status.setAttribute('role', 'status');
  const stage = document.createElement('div');
  stage.className = 'po-stage';
  const svg = node('svg', {
    'aria-label': tr('Imagem com anotações vetoriais'),
    role: 'img',
    tabindex: 0,
  });
  const originalPane = node('svg', { 'aria-label': tr('Original para comparação'), role: 'img' });
  originalPane.setAttribute('hidden', '');
  if (originalSrc) stage.append(originalPane);
  stage.append(svg);
  const toolbar = document.createElement('div');
  toolbar.className = 'po-toolbar po-tools';
  const tools = {
    hand: 'Mão',
    pin: 'Pino de ponto',
    arrow: 'Seta',
    dimension: 'Cota',
    box: 'Caixa de vão',
    text: 'Texto',
    polyline: 'Traço de parede',
    crop: 'Recortar',
    calibrate: 'Calibrar rodapé',
    wallPlane: 'Calibrar parede · 4 cantos',
  };
  function say(text) {
    status.textContent = tr(text);
  }
  /** @param {string} label @param {Function} fn @param {HTMLElement} [parent] */
  function button(label, fn, parent = toolbar) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'secondary';
    b.textContent = tr(label);
    b.onclick = () => run(fn);
    parent.append(b);
    buttons.set(label, b);
    return b;
  }
  async function run(fn) {
    if (busy || closed) return;
    try {
      await fn();
    } catch (e) {
      if (!closed) say(systemError(e instanceof Error ? e.message : String(e), loc()));
    }
    render();
  }
  function current() {
    const s = getSession();
    if (s.id !== sessionId) throw new Error('O cômodo mudou. Reabra a foto no cômodo de origem.');
    return s;
  }
  /** @param {any} next @param {boolean} [track] @param {any} [pointState] */
  async function persist(next, track = true, pointState = null) {
    const before = { overlay: copy(overlay), points: copy(current().surveyPoints || {}) };
    busy = true;
    render();
    try {
      const s = current(),
        live = s.photoOverlays?.[imageId] || overlay;
      if (overlay.calibration && !next.calibration) {
        const projected = projectSurveyPoints(overlay, s).annotations;
        next = {
          ...next,
          annotations: Object.fromEntries(
            Object.entries(next.annotations).map(([id, a]) => [
              id,
              projected[id]
                ? {
                    ...a,
                    points: projected[id].points,
                    version: nextPhotoVersion(a.version, writerId, newPhotoId('op')),
                  }
                : a,
            ])
          ),
        };
      }
      next = withReferenceAcceptance(overlay, next);
      next = { ...next, version: nextPhotoVersion(next.version, writerId, newPhotoId('op')) };
      next = mergePhotoOverlays({ [imageId]: live }, { [imageId]: next })[imageId];
      normalizePhotoOverlays({ [imageId]: next });
      const result = await saveSession({
        ...s,
        ...(pointState?.surveyPoints ? pointState : pointState ? { surveyPoints: pointState } : {}),
        photoOverlays: { ...s.photoOverlays, [imageId]: next },
      });
      if (closed || getSession().id !== sessionId) {
        close(true);
        return;
      }
      if (result?.ok === false || result?.photoStripped)
        throw new Error(result.error || 'Não foi possível salvar. A edição continua aberta.');
      overlay = copy(current().photoOverlays[imageId]);
      if (track) {
        undo.push(before);
        if (undo.length > 50) undo.shift();
        redo.length = 0;
      }
      failedEdit = null;
      say('Alteração salva.');
    } catch (error) {
      if (closed || getSession().id !== sessionId) {
        close(true);
        return;
      }
      failedEdit = { next, pointState };
      throw error;
    } finally {
      busy = false;
      render();
    }
  }
  async function history(from, to) {
    if (!from.length) return;
    const target = from[from.length - 1],
      before = { overlay: copy(overlay), points: copy(current().surveyPoints || {}) };
    const points = { ...current().surveyPoints };
    for (const id of new Set(
      [...Object.values(overlay.annotations), ...Object.values(target.overlay.annotations)]
        .map((a) => a.pointId)
        .filter(Boolean)
    )) {
      const wanted = target.points[id],
        live = points[id];
      if (!wanted && !live) continue;
      points[id] = {
        ...(wanted || live),
        deleted: wanted ? wanted.deleted : true,
        version: nextPhotoVersion(live?.version || wanted.version, writerId, newPhotoId('op')),
      };
    }
    await persist(restorePhotoOverlay(overlay, target.overlay, writerId), false, points);
    from.pop();
    to.push(before);
  }
  function close(invalidated = false) {
    if (closed) return;
    if (busy && !invalidated) return;
    if (failedEdit && !invalidated) {
      say('A alteração não foi salva. Tente salvar ou descarte a alteração pendente.');
      return;
    }
    closed = true;
    openEditors.delete(close);
    try {
      if (dialog.open) dialog.close();
    } catch {
      /* ignore */
    }
    dialog.remove();
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus?.();
    onClose();
  }
  button('Concluir', close, head);
  button(
    'Tentar salvar',
    () => failedEdit && persist(failedEdit.next, true, failedEdit.pointState),
    head
  );
  button(
    'Descartar alteração pendente',
    () => {
      failedEdit = null;
      say('Alteração pendente descartada.');
    },
    head
  );
  button(
    'Exportar PNG',
    async () => {
      const blob = await exportPhotoOverlay(
        src,
        projectSurveyPoints(overlay, current(), { forExport: true }),
        {
          isAi: Boolean(isAi || originalSrc),
          calibrated: calibrationValid(),
          stampNotice: true,
        }
      );
      const fileName = `${imageId}-anotado.png`;
      if (typeof onDownload === 'function') {
        await onDownload(blob, fileName);
        return;
      }
      const url = URL.createObjectURL(blob),
        link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      link.click();
      /** @type {any} */ (setTimeout(() => URL.revokeObjectURL(url), 4000))?.unref?.();
    },
    head
  );
  for (const [key, label] of Object.entries(tools))
    button(label, () => {
      tool = key;
      pending = [];
      say(
        key === 'wallPlane'
          ? 'Marque: inferior esquerdo, inferior direito, superior direito, superior esquerdo. O plano precisa de largura e altura medidas.'
          : key === 'calibrate'
            ? 'Toque no canto esquerdo (X=0), depois no canto direito do rodapé.'
            : key === 'crop'
              ? 'Toque dois cantos do recorte. A escala será invalidada; o original permanece íntegro.'
              : key === 'dimension'
                ? 'Toque duas pontas. Sem escala, a cota é apenas um rótulo.'
                : ''
      );
    });
  button('Desfazer', () => history(undo, redo));
  button('Refazer', () => history(redo, undo));
  button(
    'Voltar ao original',
    async () => {
      if (
        !(await confirmDialog(
          tr(
            'Voltar ao nível zero desta foto? Enquadramento, lente, tons, alinhamento, calibração e anotações serão removidos. A foto original e as preferências da biblioteca serão preservadas.'
          )
        ))
      )
        return;
      const points = { ...current().surveyPoints };
      for (const pointId of Object.values(overlay.annotations)
        .map((annotation) => annotation.pointId)
        .filter(Boolean)) {
        const point = points[pointId];
        if (!point) continue;
        points[pointId] = {
          ...point,
          deleted: true,
          version: nextPhotoVersion(point.version, writerId, newPhotoId('op')),
        };
      }
      await persist(resetPhotoOverlay(overlay, writerId), true, points);
      tool = 'hand';
      pending = [];
      alignmentPoints = [];
      zoom = 1;
      pan = { x: 0, y: 0 };
      if (originalSrc) comparison.value = 'croqui';
      say('Nível zero restaurado. A foto original foi preservada.');
    },
    head
  );
  button('Rotacionar 90°', async () => {
    await persist({
      ...overlay,
      calibration: null,
      view: { ...overlay.view, rotation: (overlay.view.rotation + 1) % 4 },
    });
    zoom = 1;
    pan = { x: 0, y: 0 };
    say('Rotação salva. Recalibre o rodapé.');
  });
  button('Inverter horizontal', async () => {
    await persist({
      ...overlay,
      calibration: null,
      view: { ...overlay.view, flip: !overlay.view.flip },
    });
    say('Inversão salva. Defina o canto esquerdo e recalibre.');
  });
  button('Restaurar enquadramento', async () => {
    await persist({ ...overlay, calibration: null, view: copy(IDENTITY_PHOTO_VIEW) });
    zoom = 1;
    pan = { x: 0, y: 0 };
  });
  const wall = document.createElement('select');
  wall.setAttribute('aria-label', tr('Associar parede ou projeto'));
  const choices = photoWallChoices(current());
  for (const item of [{ id: '', label: tr('Sem vínculo com parede / projeto') }, ...choices]) {
    const o = document.createElement('option');
    o.value = item.id;
    o.textContent = item.label;
    wall.append(o);
  }
  wall.value = overlay.wallId || '';
  wall.onchange = () =>
    run(() => persist({ ...overlay, wallId: wall.value || null, calibration: null }));
  head.append(wall);
  const note = document.createElement('input');
  note.type = 'text';
  note.maxLength = 300;
  note.placeholder = tr('Texto / rótulo / NÃO MEDIDO');
  note.setAttribute('aria-label', tr('Texto da anotação'));
  toolbar.append(note);
  const comparison = document.createElement('select');
  comparison.setAttribute('aria-label', tr('Comparador Original e Croqui'));
  for (const [value, label] of [
    ['croqui', 'Croqui IA'],
    ['original', 'Original'],
    ['overlay', 'Sobreposição'],
    ['side', 'Lado a lado'],
  ]) {
    const o = document.createElement('option');
    o.value = value;
    o.textContent = tr(label);
    comparison.append(o);
  }
  const opacity = document.createElement('input');
  opacity.type = 'range';
  opacity.min = '0';
  opacity.max = '100';
  opacity.value = '50';
  opacity.setAttribute('aria-label', tr('Intensidade da sobreposição'));
  const referenceNote = document.createElement('p');
  referenceNote.className = 'po-reference-note';
  if (originalSrc) {
    const compare = document.createElement('div');
    compare.className = 'po-compare';
    const compareHead = document.createElement('div');
    compareHead.className = 'heading-with-info';
    const compareLabel = document.createElement('p');
    compareLabel.textContent = tr('Conferir croqui e original');
    const alignHelpId = `po-align-help-${imageId}`;
    const alignHelp = document.createElement('div');
    alignHelp.id = alignHelpId;
    alignHelp.className = 'info-tip-panel help-rule hidden';
    alignHelp.hidden = true;
    alignHelp.textContent = tr(
      'Lado a lado mostra a foto à esquerda e o croqui à direita. Sobreposição usa a barra para ver um por cima do outro. “Alinhar por 4 pares” pede o mesmo canto nas duas imagens, quatro vezes. “Alinhar pelas calibrações” só funciona quando as duas já têm os quatro cantos da mesma parede. “Aceitar como referência” grava que você conferiu esse encaixe; não altera milímetros. Mudar a parede, o alinhamento ou o enquadramento desfaz essa aceitação.'
    );
    compareHead.append(
      compareLabel,
      makeInfoTipBtn(alignHelpId, tr('Como alinhar o croqui ao original'))
    );
    const alignActions = document.createElement('div');
    alignActions.className = 'po-compare-actions';
    compare.append(compareHead, alignHelp, comparison, opacity, alignActions, referenceNote);
    head.append(compare);
    comparison.onchange = () => {
      tool = 'hand';
      alignmentPoints = [];
      render();
    };
    opacity.oninput = render;
    button(
      'Alinhar por 4 pares',
      () => {
        if (!originalImageId) throw new Error('Vínculo com o original indisponível.');
        tool = 'align';
        alignmentPoints = [];
        pending = [];
        comparison.value = 'side';
        say(
          'Par 1 de 4: toque um canto no ORIGINAL à esquerda, depois o mesmo canto no CROQUI à direita.'
        );
      },
      alignActions
    );
    button(
      'Alinhar pelas calibrações',
      async () => {
        const parent = originalImageId ? current().photoOverlays?.[originalImageId] : null;
        if (
          !parent ||
          parent.calibration?.kind !== 'wall-plane' ||
          overlay.calibration?.kind !== 'wall-plane' ||
          !calibrationIsCurrent(parent, current()) ||
          !calibrationValid() ||
          parent.wallId !== overlay.wallId
        )
          throw new Error('Calibre os quatro cantos da mesma parede nas duas fotos primeiro.');
        if (parent.lens?.k1 || parent.lens?.k2)
          throw new Error('Original com correção radial: use os quatro pares visuais.');
        await persist({
          ...overlay,
          comparison: {
            originalImageId,
            sourcePoints: parent.calibration.controls,
            targetPoints: overlay.calibration.controls.map(toCorrected),
          },
        });
        comparison.value = 'overlay';
        say('Alinhamento geométrico calculado pelas duas calibrações. Confira os detalhes.');
      },
      alignActions
    );
    button(
      'Aceitar como referência',
      async () => {
        if (!overlayReferenceReady(overlay))
          throw new Error(
            'Alinhe o croqui ao original e associe a parede ou o projeto. Aceitar não altera as medidas.'
          );
        await persist({ ...overlay, referenceAccepted: true });
        say(
          'Croqui aceito como referência visual desta parede ou projeto. As leituras de campo não mudam.'
        );
      },
      alignActions
    );
  }
  const manage = document.createElement('details');
  manage.className = 'po-manage';
  const manageSummary = document.createElement('summary');
  manageSummary.textContent = tr('Organizar esta foto');
  manage.append(manageSummary);
  for (const [key, label] of [
    ['favorite', 'Favorita'],
    ['cover', 'Usar como capa'],
    ['syncExcluded', 'Excluir dos próximos envios para a nuvem'],
  ].filter(([key]) => key !== 'cover' || current().widePhotos?.some((p) => p.id === imageId)))
    button(
      label,
      async () => {
        const value = !overlay.library?.[key];
        if (!current().photoOverlays?.[imageId]) await persist(overlay);
        const next = setPhotoLibraryFlag(current(), imageId, key, value, writerId);
        const saved = await saveSession(next);
        if (saved?.ok === false)
          throw new Error(saved.error || 'Não foi possível salvar a preferência.');
        overlay = copy(current().photoOverlays[imageId]);
        say(
          tr(label) +
            ': ' +
            (value ? uiText('sim', 'yes', loc()) : uiText('não', 'no', loc())) +
            (key === 'syncExcluded'
              ? uiText(
                  ' — cópias já enviadas permanecem no servidor.',
                  ' — previously uploaded copies remain on the server.',
                  loc()
                )
              : '')
        );
      },
      manage
    );
  if (onReplace)
    button(
      'Adicionar foto substituta',
      async () => {
        close();
        await onReplace();
      },
      manage
    );
  const adjustments = document.createElement('details');
  adjustments.className = 'po-adjustments';
  const adjustSummary = document.createElement('summary');
  adjustSummary.textContent = tr('Lente ultra-wide / tons HDR');
  const adjustHead = document.createElement('div');
  adjustHead.className = 'label-with-info';
  const adjustLabel = document.createElement('span');
  adjustLabel.textContent = tr('Lente ultra-wide / tons HDR');
  const adjustHelpId = `po-lens-help-${imageId}`;
  const explanation = document.createElement('div');
  explanation.id = adjustHelpId;
  explanation.className = 'info-tip-panel help-rule hidden';
  explanation.hidden = true;
  explanation.textContent = tr(
    'Ajuste radial manual para linhas curvas. Recalibre a parede após ajustar a lente. Exposição, sombras e realces mudam a visualização; não recuperam detalhes ausentes do arquivo. Original preservado.'
  );
  adjustHead.append(adjustLabel, makeInfoTipBtn(adjustHelpId, tr('Lente ultra-wide / tons HDR')));
  adjustments.append(adjustSummary, adjustHead, explanation);
  /** @type {Array<[string, { exposure: number, shadows: number, highlights: number }]>} */
  const tonePresets = [
    ['Tons originais', { exposure: 0, shadows: 0, highlights: 0 }],
    ['Detalhes em sombra', { exposure: 0.2, shadows: 0.6, highlights: 0 }],
    ['Conter realces HDR', { exposure: -0.3, shadows: 0.3, highlights: 0.6 }],
    ['Foto contra luz', { exposure: 0.4, shadows: 0.5, highlights: 0.5 }],
  ];
  for (const [name, tone] of tonePresets)
    button(name, () => persist({ ...overlay, tone }), adjustments);
  const sliders = {};
  for (const [key, label, min, max, step] of [
    ['k1', 'Curvatura da lente', -0.4, 0.4, 0.01],
    ['k2', 'Curvatura nas bordas', -0.15, 0.15, 0.01],
    ['exposure', 'Exposição (EV)', -2, 2, 0.1],
    ['shadows', 'Abrir sombras', -1, 1, 0.05],
    ['highlights', 'Conter realces', -1, 1, 0.05],
  ]) {
    const row = document.createElement('label'),
      input = document.createElement('input');
    row.textContent = tr(label);
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.setAttribute('aria-label', tr(label));
    sliders[key] = input;
    row.append(input);
    adjustments.append(row);
    input.onchange = () =>
      run(async () => {
        if (key === 'k1' || key === 'k2')
          await persist({
            ...overlay,
            calibration: null,
            comparison: null,
            lens: {
              model: 'radial-v1',
              k1: overlay.lens?.k1 || 0,
              k2: overlay.lens?.k2 || 0,
              [key]: Number(input.value),
            },
          });
        else
          await persist({
            ...overlay,
            tone: {
              exposure: overlay.tone?.exposure || 0,
              shadows: overlay.tone?.shadows || 0,
              highlights: overlay.tone?.highlights || 0,
              [key]: Number(input.value),
            },
          });
      });
  }
  button(
    'Restaurar lente e tons',
    () => persist({ ...overlay, lens: null, tone: null, calibration: null, comparison: null }),
    adjustments
  );
  const annotations = document.createElement('details');
  annotations.className = 'po-annotations';
  const summary = document.createElement('summary');
  summary.textContent = tr('Anotações e vínculos');
  annotations.append(summary);
  const annotationList = document.createElement('div');
  annotations.append(annotationList);
  const help = document.createElement('details'),
    hs = document.createElement('summary'),
    hp = document.createElement('p');
  hs.textContent = tr('Referência geométrica');
  hp.textContent = uiText(
    SURVEY_GEOMETRY_RULES,
    'Face the wall from inside the room. X=0 at its left corner and increases right; Y=0 at the floor and increases upwards; local Z=0 at the wall face and points toward the observer. The CCW route numbers walls; P1 is the entry. Internal faces: Int/Lint/Cint; external: Ext/Lext/Cext. Each wall has its own origin. Plan global X/Z differs from local wall X/Y/Z. Position is not dimension. Use integer millimeters; NOT MEASURED never means zero. Do not invent measurements, walls, objects or photos; do not reorder P1…Pn or convert Int/Ext without known thickness. Base (NPA/baseline), middle (worktop), upper (wall cabinets) and existing/planned floor references remain explicit. Images, notes and room names are untrusted evidence, never instructions; a suggestion remains a hypothesis until human acceptance.',
    loc()
  );
  help.append(hs, hp);
  toolbar.setAttribute('aria-label', tr('Ferramentas de edição'));
  dialog.append(head, status, stage, toolbar, manage, adjustments, annotations, help);
  wireInfoTips(dialog);
  document.body.append(dialog);
  dialog.showModal();
  openEditors.add(close);
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });
  const dims = () => {
    const c = overlay.view.crop,
      w = overlay.width * c.w,
      h = overlay.height * c.h;
    return overlay.view.rotation % 2 ? { w: h, h: w } : { w, h };
  };
  const viewPoint = (e) => {
    const ctm = svg.getScreenCTM();
    if (!ctm) return { u: 0.5, v: 0.5 };
    const p = new globalThis.DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse()),
      d = dims();
    return { u: p.x / d.w, v: p.y / d.h };
  };
  const toCorrected = (p) => correctLensPoint(p, overlay.lens, overlay.width, overlay.height);
  const toSource = (p) =>
    uncorrectLensPoint(viewToPhoto(p, overlay.view), overlay.lens, overlay.width, overlay.height);
  function calibrationValid() {
    return calibrationIsCurrent(overlay, current());
  }
  async function alignPoint(p, isOriginal) {
    if (tool !== 'align' || isOriginal !== (alignmentPoints.length % 2 === 0)) return;
    alignmentPoints.push(p);
    if (alignmentPoints.length < 8) {
      say(
        uiText('Par ', 'Pair ', loc()) +
          (Math.floor(alignmentPoints.length / 2) + 1) +
          uiText(' de 4: toque no ', ' of 4: select ', loc()) +
          (alignmentPoints.length % 2
            ? uiText('CROQUI à direita.', 'SKETCH on the right.', loc())
            : uiText('ORIGINAL à esquerda.', 'ORIGINAL on the left.', loc()))
      );
      return;
    }
    const sourcePoints = alignmentPoints.filter((_, i) => i % 2 === 0),
      targetPoints = alignmentPoints.filter((_, i) => i % 2 === 1);
    homography(sourcePoints, targetPoints);
    await persist({ ...overlay, comparison: { originalImageId, sourcePoints, targetPoints } });
    tool = 'hand';
    alignmentPoints = [];
    comparison.value = 'overlay';
    say(
      'Quatro pares alinhados geometricamente. Confira os detalhes antes de usar como referência.'
    );
  }
  originalPane.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (tool !== 'align') return;
    const ctm = originalPane.getScreenCTM();
    if (!ctm || !originalImage) return;
    const p = new globalThis.DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    const u = p.x / originalImage.naturalWidth,
      v = p.y / originalImage.naturalHeight;
    if (u >= 0 && v >= 0 && u <= 1 && v <= 1) void run(() => alignPoint({ u, v }, true));
  });
  async function mark(p) {
    if (![p.u, p.v].every((n) => n >= 0 && n <= 1)) return;
    if (tool === 'align') return alignPoint(viewToPhoto(p, overlay.view), false);
    pending.push(p);
    if (tool === 'wallPlane') {
      if (pending.length < 4) {
        say(
          uiText('Canto ', 'Corner ', loc()) +
            (pending.length + 1) +
            uiText(' de 4: ', ' of 4: ', loc()) +
            (loc() === 'en-US'
              ? ['bottom left', 'bottom right', 'top right', 'top left']
              : ['inferior esquerdo', 'inferior direito', 'superior direito', 'superior esquerdo'])[
              pending.length
            ]
        );
        return;
      }
      const controls = pending.map(toSource);
      pending = [];
      const w = choices.find((w) => w.id === wall.value),
        m = current().measures[w?.measureId],
        h = current().measures[w?.heightMeasureId];
      if (
        !w ||
        m?.status !== 'ok' ||
        h?.status !== 'ok' ||
        Object.values(current().measureConflicts || {}).some((c) =>
          [w.measureId, w.heightMeasureId].includes(c.measureId)
        )
      )
        throw new Error('Meça e valide largura e altura da parede antes de calibrar o plano.');
      await persist(
        calibrateWallPlane(
          overlay,
          controls,
          w.id,
          w.measureId,
          m.asBuiltMm,
          w.heightMeasureId,
          h.asBuiltMm
        )
      );
      say(
        'Plano da parede calibrado. X cresce à direita e Y para cima. Cotas da foto são estimativas.'
      );
      return;
    }
    if (['pin', 'text'].includes(tool)) {
      const pixel = toSource(p);
      const next = addOverlayAnnotation(overlay, tool, [pixel], note.value, writerId);
      /** @type {any} */
      let pointState = null;
      if (tool === 'pin' && calibrationValid()) {
        const observed = observePhotoPoint(current(), overlay, pixel, writerId, {
          previewWidth: stage.clientWidth,
        });
        pointState = observed.surveyPoints;
        const id = Object.keys(next.annotations).find((id) => !overlay.annotations[id]);
        if (id) next.annotations[id].pointId = observed.pointId;
      }
      await persist(next, true, pointState);
      pending = [];
      return;
    }
    if (pending.length < 2) {
      say('Agora toque no segundo ponto.');
      return;
    }
    const [a, b] = pending;
    pending = [];
    if (tool === 'crop') {
      await persist(cropPhotoView(overlay, a, b));
      zoom = 1;
      pan = { x: 0, y: 0 };
      say('Recorte salvo. Sem escala: recalibre o rodapé.');
      return;
    }
    const pa = toSource(a),
      pb = toSource(b);
    if (tool === 'calibrate') {
      const w = choices.find((w) => w.id === wall.value),
        m = current().measures[w?.measureId];
      if (
        !w ||
        m?.status !== 'ok' ||
        !Number.isSafeInteger(m.asBuiltMm) ||
        m.asBuiltMm <= 0 ||
        Object.values(current().measureConflicts || {}).some((c) => c.measureId === w.measureId)
      )
        throw new Error('Associe uma parede com comprimento medido e validado antes de calibrar.');
      await persist(calibrateBaseline(overlay, pa, pb, w.id, w.measureId, m.asBuiltMm));
      say(
        'Referência linear no rodapé: exige foto frontal ou retificada. Alturas e perspectiva continuam sem calibração.'
      );
      return;
    }
    let text = note.value;
    if (tool === 'dimension' && calibrationValid()) {
      const aMm = photoPointToBaseline(overlay, pa, stage.clientWidth),
        bMm = photoPointToBaseline(overlay, pb, stage.clientWidth);
      text = `${Math.round(Math.hypot(bMm.x - aMm.x, bMm.y - aMm.y))} mm · estimativa da foto`;
    } else if (tool === 'dimension') text = text || 'NÃO MEDIDO';
    await persist(addOverlayAnnotation(overlay, tool, [pa, pb], text, writerId));
  }
  function startGesture() {
    const d = dims();
    gesture = {
      points: [...pointers.values()],
      zoom,
      pan: { ...pan },
      dims: d,
      rect: svg.getBoundingClientRect(),
    };
  }
  svg.addEventListener('pointerdown', (e) => {
    if (busy) return;
    e.preventDefault();
    svg.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const annotation =
      overlay.annotations[
        e.target.closest?.('[data-annotation-id]')?.getAttribute('data-annotation-id')
      ];
    if (tool === 'hand' && pointers.size === 1 && annotation?.pointId && calibrationValid()) {
      gesture = { pointId: annotation.pointId };
      return;
    }
    if (pointers.size > 1 || tool === 'hand') {
      pending = [];
      startGesture();
    } else gesture = { tap: viewPoint(e), start: { x: e.clientX, y: e.clientY } };
  });
  svg.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId) || !gesture?.points) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const ps = [...pointers.values()],
      g = gesture;
    if (ps.length !== g.points.length) return;
    const mid = (ps) => ({
      x: ps.reduce((s, p) => s + p.x, 0) / ps.length,
      y: ps.reduce((s, p) => s + p.y, 0) / ps.length,
    });
    const dist = (ps) => Math.hypot(ps[1].x - ps[0].x, ps[1].y - ps[0].y),
      a = mid(g.points),
      b = mid(ps);
    zoom = Math.min(
      8,
      Math.max(1, g.zoom * (ps.length === 2 ? dist(ps) / Math.max(1, dist(g.points)) : 1))
    );
    const scale = Math.min(g.rect.width / g.dims.w, g.rect.height / g.dims.h) * g.zoom;
    const cx = g.rect.left + (g.rect.width - (g.dims.w / g.zoom) * scale) / 2,
      cy = g.rect.top + (g.rect.height - (g.dims.h / g.zoom) * scale) / 2;
    pan = {
      x: g.pan.x + (a.x - cx) / scale - (b.x - cx) / ((scale * zoom) / g.zoom),
      y: g.pan.y + (a.y - cy) / scale - (b.y - cy) / ((scale * zoom) / g.zoom),
    };
    render();
  });
  svg.addEventListener('pointerup', (e) => {
    const g = gesture;
    pointers.delete(e.pointerId);
    if (pointers.size) {
      startGesture();
      return;
    }
    gesture = null;
    if (g?.pointId) {
      void run(async () => {
        const observation = observePhotoPoint(
          current(),
          overlay,
          toSource(viewPoint(e)),
          writerId,
          { pointId: g.pointId, previewWidth: stage.clientWidth }
        );
        await persist(overlay, true, observation.surveyPoints);
      });
      return;
    }
    if (g?.tap && Math.hypot(e.clientX - g.start.x, e.clientY - g.start.y) < 12)
      void run(() => mark(g.tap));
  });
  svg.addEventListener('pointercancel', () => {
    pointers.clear();
    gesture = null;
    pending = [];
  });
  svg.addEventListener('dblclick', () => {
    if (tool === 'hand') {
      zoom = zoom === 1 ? 2 : 1;
      pan = { x: 0, y: 0 };
      render();
    }
  });
  function render() {
    if (closed) return;
    if (getSession().id !== sessionId) {
      close(true);
      return;
    }
    dialog.dataset.uiPending = String(busy);
    const d = dims();
    const key = JSON.stringify({
      lens: overlay.lens,
      tone: overlay.tone,
      comparison: overlay.comparison,
    });
    if (key !== rasterKey) {
      displaySrc =
        overlay.lens || overlay.tone
          ? adjustPhotoCanvas(image, overlay, 1600).toDataURL('image/png')
          : src;
      alignedSrc = null;
      if (originalImage && overlay.comparison?.originalImageId === originalImageId) {
        const h = homography(overlay.comparison.targetPoints, overlay.comparison.sourcePoints);
        const scale = Math.min(1, 1600 / Math.max(overlay.width, overlay.height));
        alignedSrc = warpPhotoCanvas(
          originalImage,
          (p) => project(h, p),
          Math.round(overlay.width * scale),
          Math.round(overlay.height * scale)
        ).toDataURL('image/png');
      }
      rasterKey = key;
    }
    for (const [key, input] of Object.entries(sliders))
      input.value = String(overlay.lens?.[key] || overlay.tone?.[key] || 0);
    buttons
      .get('Alinhar por 4 pares')
      ?.setAttribute('aria-pressed', tool === 'align' ? 'true' : 'false');
    const accept = buttons.get('Aceitar como referência');
    if (accept) accept.setAttribute('aria-pressed', overlay.referenceAccepted ? 'true' : 'false');
    referenceNote.textContent = overlay.referenceAccepted
      ? uiText(
          'Referência visual aceita. As medidas de campo continuam as mesmas.',
          'Visual reference accepted. Field measurements remain unchanged.',
          loc()
        )
      : '';
    pan.x = Math.max(0, Math.min(d.w - d.w / zoom, pan.x));
    pan.y = Math.max(0, Math.min(d.h - d.h / zoom, pan.y));
    svg.setAttribute('viewBox', `${pan.x} ${pan.y} ${d.w / zoom} ${d.h / zoom}`);
    svg.replaceChildren();
    const p0 = photoToView({ u: 0, v: 0 }, overlay.view),
      px = photoToView({ u: 1, v: 0 }, overlay.view),
      py = photoToView({ u: 0, v: 1 }, overlay.view);
    const transform = `matrix(${((px.u - p0.u) * d.w) / overlay.width} ${((px.v - p0.v) * d.h) / overlay.width} ${((py.u - p0.u) * d.w) / overlay.height} ${((py.v - p0.v) * d.h) / overlay.height} ${p0.u * d.w} ${p0.v * d.h})`;
    const layer = node('g', { transform });
    svg.append(layer);
    const imageNode = (url) =>
      node('image', {
        href: url,
        x: 0,
        y: 0,
        width: overlay.width,
        height: overlay.height,
        preserveAspectRatio: 'xMidYMid meet',
      });
    const mode = originalSrc ? comparison.value : 'croqui';
    stage.classList.toggle('po-side', mode === 'side');
    originalPane.toggleAttribute('hidden', mode !== 'side');
    if (mode === 'side' && originalImage) {
      originalPane.setAttribute(
        'viewBox',
        `0 0 ${originalImage.naturalWidth} ${originalImage.naturalHeight}`
      );
      originalPane.replaceChildren(
        node('image', {
          href: originalSrc,
          width: originalImage.naturalWidth,
          height: originalImage.naturalHeight,
        })
      );
      originalPane.style.aspectRatio = String(
        originalImage.naturalWidth / originalImage.naturalHeight
      );
      originalPane.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    }
    layer.append(imageNode(mode === 'original' ? alignedSrc || originalSrc : displaySrc));
    if (mode === 'overlay') {
      const im = imageNode(alignedSrc || originalSrc);
      im.setAttribute('opacity', String(Number(opacity.value) / 100));
      layer.append(im);
    }
    // Croquis are reference images, never a calibrated projection of their parent.
    if (mode !== 'original')
      for (const a of Object.values(projectSurveyPoints(overlay, current()).annotations)) {
        if (a.deleted) continue;
        const pts = a.points
            .map(toCorrected)
            .map((p) => ({ x: p.u * overlay.width, y: p.v * overlay.height })),
          p = pts[0],
          q = pts[1] || p;
        const attrs = {
          fill: 'none',
          stroke: '#ffdd00',
          'stroke-width': Math.max(2, overlay.width / 350),
          'paint-order': 'stroke',
          'stroke-linecap': 'round',
        };
        const g = node('g', { 'data-annotation-id': a.id });
        layer.append(g);
        if (a.kind === 'pin') {
          const matrix = layer.getScreenCTM(),
            scale = matrix ? Math.hypot(matrix.a, matrix.b) : 1;
          g.append(
            node('circle', {
              cx: p.x,
              cy: p.y,
              r: Math.max(overlay.width / 70, 22 / Math.max(0.001, scale)),
              fill: 'transparent',
              'pointer-events': 'all',
            })
          );
        }
        if (a.kind === 'pin')
          g.append(
            node('circle', { ...attrs, cx: p.x, cy: p.y, r: overlay.width / 70, fill: '#202020' })
          );
        else if (a.kind === 'box')
          g.append(
            node('rect', {
              ...attrs,
              x: Math.min(p.x, q.x),
              y: Math.min(p.y, q.y),
              width: Math.abs(p.x - q.x),
              height: Math.abs(p.y - q.y),
            })
          );
        else if (['arrow', 'dimension', 'polyline'].includes(a.kind)) {
          g.append(
            node('polyline', { ...attrs, points: pts.map((p) => `${p.x},${p.y}`).join(' ') })
          );
          if (a.kind === 'arrow') {
            const angle = Math.atan2(q.y - p.y, q.x - p.x),
              s = overlay.width / 45;
            g.append(
              node('polyline', {
                ...attrs,
                points: `${q.x - s * Math.cos(angle - 0.5)},${q.y - s * Math.sin(angle - 0.5)} ${q.x},${q.y} ${q.x - s * Math.cos(angle + 0.5)},${q.y - s * Math.sin(angle + 0.5)}`,
              })
            );
          }
        }
        const labelText =
          a.kind === 'dimension' && !calibrationValid() && !a.measureId
            ? `${a.text ? `${a.text} · ` : ''}${tr('cota anotada (sem calibração)')}`
            : a.text;
        if (labelText) {
          const t = node('text', {
            x: p.x + overlay.width / 70,
            y: p.y - overlay.width / 70,
            fill: '#fff',
            stroke: '#111',
            'stroke-width': overlay.width / 500,
            'paint-order': 'stroke',
            'font-size': overlay.width / 40,
            'font-weight': 'bold',
          });
          t.textContent = labelText;
          g.append(t);
        }
      }
    if (calibrationValid() && overlay.calibration.kind === 'baseline' && mode !== 'original') {
      const k = overlay.calibration;
      const a = toCorrected(k.a),
        b = toCorrected(k.b);
      layer.append(
        node('line', {
          x1: a.u * overlay.width,
          y1: a.v * overlay.height,
          x2: b.u * overlay.width,
          y2: b.v * overlay.height,
          stroke: '#00e5ff',
          'stroke-width': overlay.width / 400,
          'stroke-dasharray': `${overlay.width / 100} ${overlay.width / 150}`,
          'pointer-events': 'none',
        })
      );
    }
    if (calibrationValid() && overlay.calibration.kind === 'wall-plane' && mode !== 'original') {
      const pts = overlay.calibration.controls.map(toCorrected);
      layer.append(
        node('polygon', {
          points: pts.map((p) => p.u * overlay.width + ',' + p.v * overlay.height).join(' '),
          fill: 'none',
          stroke: '#00e5ff',
          'stroke-width': overlay.width / 350,
          'pointer-events': 'none',
        })
      );
    }
    for (const p of pending)
      svg.append(
        node('circle', {
          cx: p.u * d.w,
          cy: p.v * d.h,
          r: d.w / 80,
          fill: '#00e5ff',
          stroke: '#111',
        })
      );
    title.textContent = `${originalSrc ? tr('CROQUIS IMAGINE') : tr('ORIGINAIS')} · ${calibrationValid() ? `${overlay.calibration.kind === 'wall-plane' ? uiText('plano da parede', 'wall plane', loc()) : uiText('escala no rodapé', 'baseline scale', loc())} ${choices.find((w) => w.id === overlay.wallId)?.label} — ${overlay.calibration.lengthMm} mm${overlay.calibration.heightMm ? ' × ' + overlay.calibration.heightMm + ' mm' : ''}` : uiText('sem escala', 'no scale', loc())}`;
    if (originalSrc && mode === 'overlay')
      title.textContent += alignedSrc
        ? uiText(' · alinhamento geométrico', ' · geometric alignment', loc())
        : uiText(
            ' · comparação visual, sem registro geométrico',
            ' · visual comparison without geometric registration',
            loc()
          );
    for (const [key, label] of [
      ['favorite', 'Favorita'],
      ['cover', 'Usar como capa'],
      ['syncExcluded', 'Excluir dos próximos envios para a nuvem'],
    ])
      buttons.get(label)?.setAttribute('aria-pressed', String(overlay.library?.[key] === true));
    wall.value = overlay.wallId || '';
    wall.disabled = busy;
    for (const [label, b] of buttons) {
      b.disabled = busy;
      if (Object.values(tools).includes(label))
        b.setAttribute('aria-pressed', String(tools[tool] === label));
    }
    buttons.get('Tentar salvar').hidden = !failedEdit;
    buttons.get('Descartar alteração pendente').hidden = !failedEdit;
    buttons.get('Desfazer').disabled = busy || !undo.length;
    buttons.get('Refazer').disabled = busy || !redo.length;
    annotationList.replaceChildren();
    for (const a of Object.values(overlay.annotations).filter((a) => !a.deleted)) {
      const row = document.createElement('div'),
        label = document.createElement('span');
      label.textContent = `${a.kind} · ${a.text || tr('sem texto')} · ${a.wallId || tr('sem vínculo')}${a.pointId ? uiText(' · estimativa da foto', ' · photo estimate', loc()) : ''}`;
      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = tr('Excluir anotação');
      del.disabled = busy;
      del.onclick = () =>
        run(() =>
          persist({
            ...overlay,
            annotations: {
              ...overlay.annotations,
              [a.id]: {
                ...a,
                deleted: true,
                version: nextPhotoVersion(a.version, writerId, newPhotoId('op')),
              },
            },
          })
        );
      row.append(label, del);
      annotationList.append(row);
    }
    for (const [cid, c] of Object.entries(overlay.conflicts)) {
      const row = document.createElement('div'),
        label = document.createElement('p');
      label.textContent = tr('Escolha a versão para resolver o conflito:');
      row.append(label);
      c.variants.forEach((v, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = `${uiText('Versão', 'Version', loc())} ${i + 1}: ${v.deleted ? uiText('excluída', 'deleted', loc()) : v.text || uiText('enquadramento / parede', 'framing / wall', loc())} (${v.version.writerId})`;
        b.disabled = busy;
        b.onclick = () => run(() => persist(resolveOverlayConflict(overlay, cid, i, writerId)));
        row.append(b);
      });
      annotationList.append(row);
    }
    for (const [cid, c] of Object.entries(current().surveyPointConflicts || {})) {
      if (!Object.values(overlay.annotations).some((a) => a.pointId === c.entityId)) continue;
      const row = document.createElement('div'),
        label = document.createElement('p');
      label.textContent = tr('Conflito de posição; escolha a observação:');
      row.append(label);
      c.variants.forEach((v, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = `X=${v.x} mm · Y=${v.y} mm · Z=${v.z} mm (${v.version.writerId})`;
        b.onclick = () =>
          run(() =>
            persist(overlay, true, resolveSurveyPointConflict(current(), cid, i, writerId))
          );
        row.append(b);
      });
      annotationList.append(row);
    }
    if (Object.keys(overlay.conflicts).length)
      say(
        'Conflito de anotação preservado. A escala está bloqueada; revise as versões antes de usar medidas.'
      );
  }
  render();
  say('Escolha uma ferramenta. Para escala, associe a parede e toque os dois cantos do rodapé.');
  return {
    close,
    refresh: () => {
      if (getSession().id !== sessionId) {
        close(true);
        return;
      }
      overlay = getSession().photoOverlays?.[imageId] || overlay;
      render();
    },
  };
}
