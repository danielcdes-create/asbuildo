// @ts-check
/**
 * Leitura de medida por voz (item 7 do PLANO-MELHORIAS-FUTURAS / F6 do
 * PLANO-NOVATOS-ROBUSTEZ-EFETIVIDADE): só a parte DETERMINÍSTICA — texto
 * reconhecido → leitura preenchível. O reconhecimento em si (Web Speech API)
 * fica na camada app; nenhuma lógica de parsing numérico nova aqui — tudo
 * delega em parseUserLinear (pt-BR, vírgula decimal, sufixo mm/cm/m).
 */

import { parseUserLinear } from './units.js';

/** Palavras de unidade faladas → sufixo que parseUserLinear entende. */
const UNIT_WORDS = /** @type {[RegExp, string][]} */ ([
  [/mil[ií]metros?/gi, 'mm'],
  [/cent[ií]metros?/gi, 'cm'],
  [/\bmetros?\b/gi, 'm'],
]);

/**
 * Converte o texto do reconhecimento de voz numa leitura aceitável pelos
 * campos r1/r2/r3. Chrome pt-BR devolve números falados como dígitos
 * ("dois mil seiscentos e cinquenta" → "2650"), então o caminho comum é
 * direto; o resto é normalizar palavra de unidade e isolar o primeiro
 * número quando vier texto em volta.
 * @param {string} transcript
 * @param {import('./settings.js').ProjectSettings} [settings]
 * @returns {{ ok: true, mm: number, fieldText: string }
 *          | { ok: false, reason: string }}
 */
export function speechToReading(transcript, settings) {
  let raw = String(transcript || '')
    .trim()
    .toLowerCase();
  if (!raw) return { ok: false, reason: 'Nada foi reconhecido — tente de novo.' };
  for (const [re, unit] of UNIT_WORDS) raw = raw.replace(re, ` ${unit} `);
  raw = raw.replace(/\s+/g, ' ').trim();

  const direct = parseUserLinear(raw, settings || {});
  if (direct.ok && direct.mm != null) {
    return { ok: true, mm: direct.mm, fieldText: raw };
  }

  // Texto em volta ("é 2650 mm certinho") — isola primeiro número + unidade.
  const m = raw.match(/(\d+(?:[.,]\d+)?)\s*(mm|cm|m)?\b/);
  if (m) {
    const candidate = m[2] ? `${m[1]} ${m[2]}` : m[1];
    const attempt = parseUserLinear(candidate, settings || {});
    if (attempt.ok && attempt.mm != null) {
      return { ok: true, mm: attempt.mm, fieldText: candidate };
    }
  }
  return { ok: false, reason: `Não entendi “${transcript}” como medida — fale só o número.` };
}
