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
    // Só vale se o resto da fala NÃO tiver mais quantidade nenhuma. O Chrome
    // pt-BR faz conversão parcial de número falado ("dois metros e sessenta e
    // cinco" → "2 metros e 65"), e pegar só o primeiro número gravaria 2.000
    // mm em vez de 2.650 — valor plausível e errado, o pior tipo de defeito
    // aqui. Pior ainda: o erro é determinístico, então as 3 leituras saem
    // idênticas, o spread dá 0 e a rede de segurança do consenso não pega.
    // Achado da revisão adversarial (2026-08-05).
    const at = m.index ?? raw.indexOf(m[0]);
    const rest = (raw.slice(0, at) + raw.slice(at + m[0].length)).trim();
    if (!hasLeftoverQuantity(rest)) {
      const candidate = m[2] ? `${m[1]} ${m[2]}` : m[1];
      const attempt = parseUserLinear(candidate, settings || {});
      if (attempt.ok && attempt.mm != null) {
        return { ok: true, mm: attempt.mm, fieldText: candidate };
      }
    }
    return {
      ok: false,
      reason: `Entendi “${transcript}”, mas sobrou número na frase — repita falando só a medida (ex.: “2650”).`,
    };
  }
  return { ok: false, reason: `Não entendi “${transcript}” como medida — fale só o número.` };
}

/** Palavras de quantidade em pt-BR que sobrando na frase invalidam o recorte. */
const NUMBER_WORDS =
  /\b(um|uma|dois|duas|tr[êe]s|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|catorze|quatorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento|duzentos|trezentos|quatrocentos|quinhentos|seiscentos|setecentos|oitocentos|novecentos|mil|milh[õo]es|milh[ãa]o|meio|meia)\b/;

/**
 * Sobrou quantidade (dígito ou número por extenso) fora do trecho casado?
 * @param {string} rest
 * @returns {boolean}
 */
function hasLeftoverQuantity(rest) {
  if (!rest) return false;
  return /\d/.test(rest) || NUMBER_WORDS.test(rest);
}

/**
 * Preenche a primeira leitura vazia só depois da confirmação (C1).
 * @param {{ r1?: string, r2?: string, r3?: string }} readings
 * @param {string} fieldText
 * @returns {{ ok: true, r1: string, r2: string, r3: string, filled: 'r1'|'r2'|'r3' }
 *          | { ok: false, reason: string, r1: string, r2: string, r3: string }}
 */
export function fillNextEmptyReading(readings, fieldText) {
  const r1 = String(readings?.r1 ?? '');
  const r2 = String(readings?.r2 ?? '');
  const r3 = String(readings?.r3 ?? '');
  const text = String(fieldText ?? '').trim();
  if (!text) return { ok: false, reason: 'empty', r1, r2, r3 };
  if (!r1.trim()) return { ok: true, r1: text, r2, r3, filled: 'r1' };
  if (!r2.trim()) return { ok: true, r1, r2: text, r3, filled: 'r2' };
  if (!r3.trim()) return { ok: true, r1, r2, r3: text, filled: 'r3' };
  return { ok: false, reason: 'full', r1, r2, r3 };
}

/**
 * Apaga só a última leitura preenchida do trio (C4). Não toca as-built gravado.
 * @param {{ r1?: string, r2?: string, r3?: string }} readings
 */
export function clearLastFilledReading(readings) {
  const r1 = String(readings?.r1 ?? '');
  const r2 = String(readings?.r2 ?? '');
  const r3 = String(readings?.r3 ?? '');
  if (r3.trim()) return { ok: true, r1, r2, r3: '', cleared: /** @type {const} */ ('r3') };
  if (r2.trim()) return { ok: true, r1, r2: '', r3, cleared: /** @type {const} */ ('r2') };
  if (r1.trim()) return { ok: true, r1: '', r2, r3, cleared: /** @type {const} */ ('r1') };
  return { ok: false, reason: 'empty', r1, r2, r3 };
}
