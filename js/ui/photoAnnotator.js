// @ts-check
/**
 * Anotador de foto em canvas (seta / círculo / texto curto) para marcar
 * ambiguidade direto sobre uma foto de campo já capturada
 * (ex.: "a tomada é aqui", "o desnível de piso é neste canto").
 *
 * NÃO é uma ferramenta de desenho livre: apenas 3 formas simples, sem
 * camadas e sem histórico de undo multi-nível (só "desfazer última forma").
 * Mesma convenção de overlay full-screen do lightbox (lightboxController.js):
 * módulo com estado no nível do módulo, getXElements(doc) e wireX idempotente.
 */

/** Cor de traço/preenchimento das anotações (vermelho sólido, visível em campo). */
const STROKE_COLOR = '#ff3b30';
/** Espessura de traço das formas (px, espaço de coordenadas do canvas). */
const LINE_WIDTH = 4;
/** Fonte do texto curto (bold, tamanho legível). */
const TEXT_FONT = 'bold 20px sans-serif';
/** Tamanho em px usado para dimensionar a caixa de fundo do texto. */
const TEXT_SIZE = 20;
/** Fundo semi-opaco atrás do texto, para legibilidade sobre fotos "cheias". */
const TEXT_BG_COLOR = 'rgba(255, 255, 255, 0.85)';
/** Padding (px) da caixa de fundo do texto ao redor do texto medido. */
const TEXT_PADDING_X = 6;
const TEXT_PADDING_Y = 4;
/** Lado maior máximo (px) do canvas de trabalho ao carregar a foto. */
const MAX_WORKING_EDGE = 900;

/**
 * @typedef {{ type: 'arrow', x1: number, y1: number, x2: number, y2: number }} ArrowShape
 * @typedef {{ type: 'circle', cx: number, cy: number, r: number }} CircleShape
 * @typedef {{ type: 'text', x: number, y: number, text: string }} TextShape
 * @typedef {ArrowShape|CircleShape|TextShape} AnnotatorShape
 * @typedef {'arrow'|'circle'|'text'} AnnotatorTool
 */

/** @type {AnnotatorShape[]} Formas já confirmadas (commit). */
let shapes = [];
/** @type {AnnotatorShape|null} Forma em progresso (preview ao arrastar), nunca persistida. */
let previewShape = null;
/** @type {AnnotatorTool} Ferramenta ativa; 'arrow' é o padrão inicial. */
let currentTool = 'arrow';
/** @type {HTMLImageElement|null} Foto-base carregada, redesenhada a cada frame. */
let baseImage = null;
/** @type {((annotatedDataUrl: string) => void)|null} */
let onSaveCb = null;
/** @type {(() => void)|null} */
let onCancelCb = null;

let isDrawing = false;
/** @type {number|null} */
let activePointerId = null;
/** @type {{ x: number, y: number }|null} */
let startPoint = null;

/**
 * @param {Document} [doc]
 */
function getPhotoAnnotatorElements(doc = document) {
  return {
    box: doc.getElementById('photo-annotator'),
    canvas: /** @type {HTMLCanvasElement|null} */ (doc.getElementById('photo-annotator-canvas')),
    toolArrow: /** @type {HTMLButtonElement|null} */ (doc.getElementById('pa-tool-arrow')),
    toolCircle: /** @type {HTMLButtonElement|null} */ (doc.getElementById('pa-tool-circle')),
    toolText: /** @type {HTMLButtonElement|null} */ (doc.getElementById('pa-tool-text')),
    undoBtn: /** @type {HTMLButtonElement|null} */ (doc.getElementById('pa-undo')),
    saveBtn: /** @type {HTMLButtonElement|null} */ (doc.getElementById('pa-save')),
    cancelBtn: /** @type {HTMLButtonElement|null} */ (doc.getElementById('pa-cancel')),
  };
}

/**
 * Pontos das duas "asas" de uma ponta de seta, do ponto (fromX,fromY) até
 * (toX,toY). Função pura (sem canvas/DOM) — usada tanto pelo preview ao
 * arrastar quanto pelo desenho final da forma commitada.
 * @param {number} fromX
 * @param {number} fromY
 * @param {number} toX
 * @param {number} toY
 * @param {number} [headLength] Comprimento das asas em px (espaço do canvas).
 * @param {number} [headAngleRad] Meio-ângulo (rad) entre a haste e cada asa.
 * @returns {{ wing1: { x: number, y: number }, wing2: { x: number, y: number } }}
 */
export function computeArrowHeadPoints(
  fromX,
  fromY,
  toX,
  toY,
  headLength = 14,
  headAngleRad = Math.PI / 7
) {
  const angle = Math.atan2(toY - fromY, toX - fromX);
  return {
    wing1: {
      x: toX - headLength * Math.cos(angle - headAngleRad),
      y: toY - headLength * Math.sin(angle - headAngleRad),
    },
    wing2: {
      x: toX - headLength * Math.cos(angle + headAngleRad),
      y: toY - headLength * Math.sin(angle + headAngleRad),
    },
  };
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {ArrowShape} shape
 */
function drawArrowShape(ctx, shape) {
  ctx.strokeStyle = STROKE_COLOR;
  ctx.fillStyle = STROKE_COLOR;
  ctx.lineWidth = LINE_WIDTH;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(shape.x1, shape.y1);
  ctx.lineTo(shape.x2, shape.y2);
  ctx.stroke();

  const { wing1, wing2 } = computeArrowHeadPoints(shape.x1, shape.y1, shape.x2, shape.y2);
  ctx.beginPath();
  ctx.moveTo(shape.x2, shape.y2);
  ctx.lineTo(wing1.x, wing1.y);
  ctx.lineTo(wing2.x, wing2.y);
  ctx.closePath();
  ctx.fill();
}

/**
 * Círculo: pointerdown marca o CENTRO; a distância até o ponteiro durante o
 * arrasto define o raio (não é um retângulo por cantos).
 * @param {CanvasRenderingContext2D} ctx
 * @param {CircleShape} shape
 */
function drawCircleShape(ctx, shape) {
  ctx.strokeStyle = STROKE_COLOR;
  ctx.lineWidth = LINE_WIDTH;
  ctx.beginPath();
  ctx.arc(shape.cx, shape.cy, Math.max(1, shape.r), 0, Math.PI * 2);
  ctx.stroke();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {TextShape} shape
 */
function drawTextShape(ctx, shape) {
  ctx.font = TEXT_FONT;
  ctx.textBaseline = 'top';
  const metrics = ctx.measureText(shape.text);
  const boxW = metrics.width + TEXT_PADDING_X * 2;
  const boxH = TEXT_SIZE + TEXT_PADDING_Y * 2;
  ctx.fillStyle = TEXT_BG_COLOR;
  ctx.fillRect(shape.x - TEXT_PADDING_X, shape.y - TEXT_PADDING_Y, boxW, boxH);
  ctx.fillStyle = STROKE_COLOR;
  ctx.fillText(shape.text, shape.x, shape.y);
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {AnnotatorShape} shape
 */
function drawShape(ctx, shape) {
  if (shape.type === 'arrow') drawArrowShape(ctx, shape);
  else if (shape.type === 'circle') drawCircleShape(ctx, shape);
  else if (shape.type === 'text') drawTextShape(ctx, shape);
}

/**
 * Redesenha tudo do zero: imagem-base, formas já commitadas, e por fim o
 * preview em progresso (se houver). O canvas não tem camada vetorial
 * persistente, então cada frame precisa redesenhar a pilha inteira — do
 * contrário previews antigos "borram" a imagem.
 */
function redraw() {
  const { canvas } = getPhotoAnnotatorElements();
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (baseImage) {
    ctx.drawImage(baseImage, 0, 0, canvas.width, canvas.height);
  }
  for (const shape of shapes) drawShape(ctx, shape);
  if (previewShape) drawShape(ctx, previewShape);
}

/**
 * @param {ReturnType<typeof getPhotoAnnotatorElements>} [elsArg]
 */
function updateToolButtons(elsArg) {
  const els = elsArg || getPhotoAnnotatorElements();
  /** @type {[AnnotatorTool, HTMLButtonElement|null][]} */
  const entries = [
    ['arrow', els.toolArrow],
    ['circle', els.toolCircle],
    ['text', els.toolText],
  ];
  for (const [tool, btn] of entries) {
    if (!btn) continue;
    const active = tool === currentTool;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
}

/**
 * @param {AnnotatorTool} tool
 */
function setActiveTool(tool) {
  currentTool = tool;
  updateToolButtons();
}

/**
 * Converte coordenadas do evento de ponteiro (espaço da página) para o
 * espaço de coordenadas do canvas (que pode estar escalado via CSS).
 * @param {HTMLCanvasElement} canvas
 * @param {PointerEvent} event
 * @returns {{ x: number, y: number }}
 */
function pointFromEvent(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = rect.width > 0 ? canvas.width / rect.width : 1;
  const scaleY = rect.height > 0 ? canvas.height / rect.height : 1;
  return {
    x: (event.clientX - rect.left) * scaleX,
    y: (event.clientY - rect.top) * scaleY,
  };
}

/**
 * @param {PointerEvent} event
 */
function handlePointerDown(event) {
  const { canvas } = getPhotoAnnotatorElements();
  if (!canvas || !canvas.getContext('2d')) return;
  const point = pointFromEvent(canvas, event);

  if (currentTool === 'text') {
    const raw = prompt('Texto da marcacao (curto):');
    const text = (raw || '').trim();
    if (text) {
      shapes.push({ type: 'text', x: point.x, y: point.y, text });
      redraw();
    }
    return;
  }

  event.preventDefault();
  isDrawing = true;
  activePointerId = event.pointerId;
  try {
    canvas.setPointerCapture(event.pointerId);
  } catch {
    /* pointer capture indisponível — segue sem ela */
  }
  startPoint = point;
  if (currentTool === 'arrow') {
    previewShape = { type: 'arrow', x1: point.x, y1: point.y, x2: point.x, y2: point.y };
  } else if (currentTool === 'circle') {
    previewShape = { type: 'circle', cx: point.x, cy: point.y, r: 0 };
  }
  redraw();
}

/**
 * @param {PointerEvent} event
 */
function handlePointerMove(event) {
  if (!isDrawing || !startPoint) return;
  if (activePointerId !== null && event.pointerId !== activePointerId) return;
  const { canvas } = getPhotoAnnotatorElements();
  if (!canvas) return;
  event.preventDefault();
  const point = pointFromEvent(canvas, event);
  if (currentTool === 'arrow') {
    previewShape = {
      type: 'arrow',
      x1: startPoint.x,
      y1: startPoint.y,
      x2: point.x,
      y2: point.y,
    };
  } else if (currentTool === 'circle') {
    const r = Math.hypot(point.x - startPoint.x, point.y - startPoint.y);
    previewShape = { type: 'circle', cx: startPoint.x, cy: startPoint.y, r };
  }
  redraw();
}

function finishStroke() {
  const { canvas } = getPhotoAnnotatorElements();
  if (canvas && activePointerId !== null) {
    try {
      canvas.releasePointerCapture(activePointerId);
    } catch {
      /* já liberado ou inválido — ignora */
    }
  }
  isDrawing = false;
  activePointerId = null;
  startPoint = null;
}

/**
 * @param {PointerEvent} event
 */
function handlePointerUp(event) {
  if (!isDrawing) return;
  event.preventDefault();
  if (previewShape && (previewShape.type === 'arrow' || previewShape.type === 'circle')) {
    shapes.push(previewShape);
  }
  previewShape = null;
  finishStroke();
  redraw();
}

function handlePointerCancel() {
  if (!isDrawing) return;
  previewShape = null;
  finishStroke();
  redraw();
}

/**
 * Abre o anotador com a foto informada. Carrega `dataUrl` numa Image e,
 * assim que pronta, desenha no #photo-annotator-canvas redimensionada para
 * caber em no máximo MAX_WORKING_EDGE px no lado maior — as dimensões
 * width/height do próprio canvas ficam com o tamanho escalado, para que
 * canvas.toDataURL() no save produza uma imagem final consistente (não
 * cortada nem esticada).
 * @param {string} dataUrl Foto de origem (data URL de imagem já validada pelo chamador).
 * @param {{ onSave?: (annotatedDataUrl: string) => void, onCancel?: () => void }} [callbacks]
 */
export function openPhotoAnnotator(dataUrl, callbacks = {}) {
  if (!dataUrl || typeof dataUrl !== 'string') return;
  const els = getPhotoAnnotatorElements();
  if (!els.box || !els.canvas) return;

  onSaveCb = typeof callbacks.onSave === 'function' ? callbacks.onSave : null;
  onCancelCb = typeof callbacks.onCancel === 'function' ? callbacks.onCancel : null;
  shapes = [];
  previewShape = null;
  currentTool = 'arrow';
  baseImage = null;
  isDrawing = false;
  activePointerId = null;
  startPoint = null;
  updateToolButtons(els);

  const img = new Image();
  img.onload = () => {
    const { canvas } = getPhotoAnnotatorElements();
    if (!canvas) return;
    const naturalW = img.naturalWidth || img.width || 1;
    const naturalH = img.naturalHeight || img.height || 1;
    const scale = Math.min(1, MAX_WORKING_EDGE / Math.max(naturalW, naturalH));
    canvas.width = Math.max(1, Math.round(naturalW * scale));
    canvas.height = Math.max(1, Math.round(naturalH * scale));
    baseImage = img;
    redraw();
  };
  // Defensivo: o chamador já valida a data URL antes de chegar aqui, mas se
  // a decodificação falhar mesmo assim, fecha em vez de deixar o editor
  // aberto e travado com o canvas em branco e nenhum retorno pro usuário.
  img.onerror = () => {
    closePhotoAnnotator();
  };
  img.src = dataUrl;

  els.box.hidden = false;
  els.box.classList.remove('hidden');
}

/**
 * Fecha o overlay (sem salvar) e limpa todo o estado do módulo — formas,
 * callbacks, e a ferramenta ativa volta para 'arrow' (padrão da próxima
 * abertura).
 */
export function closePhotoAnnotator() {
  const els = getPhotoAnnotatorElements();
  if (els.box) {
    els.box.classList.add('hidden');
    els.box.hidden = true;
  }
  shapes = [];
  previewShape = null;
  currentTool = 'arrow';
  baseImage = null;
  onSaveCb = null;
  onCancelCb = null;
  isDrawing = false;
  activePointerId = null;
  startPoint = null;
  updateToolButtons(els);
}

/**
 * Fiação (idempotente) da toolbar, do canvas e do Escape. Chamar uma única
 * vez a partir da composição do app (js/app) — seguro chamar mais de uma
 * vez, novas chamadas são no-op.
 * @param {Document} [root]
 */
export function wirePhotoAnnotator(root = document) {
  if (/** @type {any} */ (root).__asbuildoPhotoAnnotator) return;
  /** @type {any} */ (root).__asbuildoPhotoAnnotator = true;

  const els = getPhotoAnnotatorElements(root);

  els.toolArrow?.addEventListener('click', () => setActiveTool('arrow'));
  els.toolCircle?.addEventListener('click', () => setActiveTool('circle'));
  els.toolText?.addEventListener('click', () => setActiveTool('text'));

  els.undoBtn?.addEventListener('click', () => {
    if (!shapes.length) return;
    shapes.pop();
    redraw();
  });

  els.saveBtn?.addEventListener('click', () => {
    const { canvas } = getPhotoAnnotatorElements(root);
    if (!canvas) {
      closePhotoAnnotator();
      return;
    }
    let dataUrl = '';
    try {
      dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    } catch {
      dataUrl = '';
    }
    const cb = onSaveCb;
    if (dataUrl && cb) cb(dataUrl);
    closePhotoAnnotator();
  });

  const cancel = () => {
    onCancelCb?.();
    closePhotoAnnotator();
  };

  const closeTriggers = new Set([
    els.cancelBtn,
    ...root.querySelectorAll('[data-annotator-close]'),
  ]);
  closeTriggers.forEach((el) => {
    el?.addEventListener('click', cancel);
  });

  if (els.canvas) {
    els.canvas.addEventListener('pointerdown', handlePointerDown);
    els.canvas.addEventListener('pointermove', handlePointerMove);
    els.canvas.addEventListener('pointerup', handlePointerUp);
    els.canvas.addEventListener('pointercancel', handlePointerCancel);
  }

  root.addEventListener('keydown', (ev) => {
    const box = root.getElementById('photo-annotator');
    if (!box || box.hidden || box.classList.contains('hidden')) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      cancel();
    }
  });
}
