import { drawingLegendListHtml } from '../domain/drawingPalette.js';
import { contextHelpHtml } from './contextHelp.js';
export function drawingLegendHtml() {
  return contextHelpHtml('Legenda de cores dos desenhos', drawingLegendListHtml());
}
