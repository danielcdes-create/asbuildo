// @ts-check
/**
 * Captura de assinatura informal (confirmação do cliente) em canvas.
 *
 * NÃO é uma assinatura digital certificada — apenas um traço de tinta
 * desenhado com ponteiro/dedo/mouse, incorporado como PNG em relatórios
 * imprimíveis. Estado é efêmero (em memória do canvas), nunca persistido
 * em sessão/storage por este módulo.
 */

import { isSafeImageDataUrl } from '../domain/mediaPolicy.js';

const INK_COLOR = '#1a2332';
const INK_WIDTH = 2.5;
const BACKGROUND_COLOR = '#fff';

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {HTMLCanvasElement} canvas
 */
function paintWhiteBackground(ctx, canvas) {
  ctx.fillStyle = BACKGROUND_COLOR;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

/**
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
 * Componente de assinatura desenhável em canvas (finger/mouse), efêmero.
 * @param {{ canvas: HTMLCanvasElement }} opts
 * @returns {{ clear: () => void, isEmpty: () => boolean, toDataUrl: () => string|null, destroy: () => void }}
 */
export function createSignaturePad({ canvas }) {
  const ctx = canvas.getContext('2d');
  let isEmptyFlag = true;
  let isDrawing = false;
  /** @type {number|null} */
  let activePointerId = null;

  if (ctx) {
    ctx.lineWidth = INK_WIDTH;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK_COLOR;
    paintWhiteBackground(ctx, canvas);
  }

  /**
   * @param {PointerEvent} event
   */
  function handlePointerDown(event) {
    if (!ctx) return;
    event.preventDefault();
    isDrawing = true;
    activePointerId = event.pointerId;
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      /* pointer capture indisponível — segue sem ela */
    }
    const { x, y } = pointFromEvent(canvas, event);
    ctx.beginPath();
    ctx.moveTo(x, y);
    // Ponto isolado (clique sem arrasto) ainda deve marcar tinta visível.
    ctx.lineTo(x, y);
    ctx.stroke();
    isEmptyFlag = false;
  }

  /**
   * @param {PointerEvent} event
   */
  function handlePointerMove(event) {
    if (!ctx || !isDrawing) return;
    if (activePointerId !== null && event.pointerId !== activePointerId) return;
    event.preventDefault();
    const { x, y } = pointFromEvent(canvas, event);
    ctx.lineTo(x, y);
    ctx.stroke();
    isEmptyFlag = false;
  }

  /**
   * @param {PointerEvent} event
   */
  function releasePointer(event) {
    if (activePointerId !== null && event.pointerId === activePointerId) {
      try {
        canvas.releasePointerCapture(event.pointerId);
      } catch {
        /* já liberado ou inválido — ignora */
      }
      activePointerId = null;
    }
    isDrawing = false;
  }

  /**
   * @param {PointerEvent} event
   */
  function handlePointerUp(event) {
    if (!ctx) return;
    event.preventDefault();
    releasePointer(event);
  }

  /**
   * @param {PointerEvent} event
   */
  function handlePointerCancel(event) {
    if (!ctx) return;
    event.preventDefault();
    releasePointer(event);
  }

  /**
   * @param {PointerEvent} event
   */
  function handlePointerLeave(event) {
    if (!ctx) return;
    // Não finaliza o traço: pointer capture mantém o desenho ativo mesmo
    // que o ponteiro saia temporariamente dos limites do canvas.
    if (activePointerId !== null && event.pointerId !== activePointerId) return;
  }

  canvas.addEventListener('pointerdown', handlePointerDown);
  canvas.addEventListener('pointermove', handlePointerMove);
  canvas.addEventListener('pointerup', handlePointerUp);
  canvas.addEventListener('pointercancel', handlePointerCancel);
  canvas.addEventListener('pointerleave', handlePointerLeave);

  function clear() {
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      paintWhiteBackground(ctx, canvas);
    }
    isEmptyFlag = true;
  }

  /**
   * @returns {boolean}
   */
  function isEmpty() {
    return isEmptyFlag;
  }

  /**
   * @returns {string|null}
   */
  function toDataUrl() {
    if (isEmpty() || !ctx) return null;
    const dataUrl = canvas.toDataURL('image/png');
    return isSafeImageDataUrl(dataUrl) ? dataUrl : null;
  }

  function destroy() {
    canvas.removeEventListener('pointerdown', handlePointerDown);
    canvas.removeEventListener('pointermove', handlePointerMove);
    canvas.removeEventListener('pointerup', handlePointerUp);
    canvas.removeEventListener('pointercancel', handlePointerCancel);
    canvas.removeEventListener('pointerleave', handlePointerLeave);
    isDrawing = false;
    activePointerId = null;
  }

  return { clear, isEmpty, toDataUrl, destroy };
}
