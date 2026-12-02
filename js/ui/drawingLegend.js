// @ts-check
import { drawingLegendListHtml } from '../domain/drawingPalette.js';
import { contextHelpHtml } from './contextHelp.js';
import { systemText } from '../domain/uiSystemText.js';
export function drawingLegendHtml(locale) {
  return contextHelpHtml(
    systemText('Legenda de cores dos desenhos', locale),
    drawingLegendListHtml('dark', locale)
  );
}
