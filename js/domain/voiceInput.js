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
  [/\bmillimet(?:er|re)s?\b/gi, 'mm'],
  [/\bcentimet(?:er|re)s?\b/gi, 'cm'],
  [/\bmet(?:er|re)s?\b/gi, 'm'],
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
    .replace(/[.?!,;]+$/g, '')
    .trim()
    .toLowerCase();
  if (!raw) return { ok: false, reason: 'Nada foi reconhecido — tente de novo.' };
  for (const [re, unit] of UNIT_WORDS) raw = raw.replace(re, ` ${unit} `);
  raw = raw.replace(/\s+/g, ' ').trim();
  if (settings?.locale === 'en-US') raw = englishNumberReading(raw) || raw;
  else raw = portugueseNumberReading(raw) || raw;

  const direct = parseUserLinear(raw, settings || {});
  if (direct.ok && direct.mm != null) {
    return { ok: true, mm: direct.mm, fieldText: raw };
  }

  // Texto em volta ("é 2650 mm certinho" ou "é 2.650 mm") — isola primeiro número + unidade.
  const m = raw.match(/(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)\s*(mm|cm|m)?\b/);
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
  return (
    /\d/.test(rest) ||
    NUMBER_WORDS.test(rest) ||
    /\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|half)\b/.test(
      rest
    )
  );
}

const EN_SMALL = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
];
const EN_TENS = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};
function englishGroup(tokens) {
  if (!tokens.length) return null;
  if (tokens.length === 1 && EN_SMALL.includes(tokens[0])) return EN_SMALL.indexOf(tokens[0]);
  if (EN_TENS[tokens[0]] && tokens.length <= 2) {
    const tail = tokens.length === 1 ? 0 : EN_SMALL.indexOf(tokens[1]);
    return tail >= 0 && tail < 10 ? EN_TENS[tokens[0]] + tail : null;
  }
  const lead = EN_SMALL.indexOf(tokens[0]);
  if (lead > 0 && lead < 10 && tokens[1] === 'hundred') {
    const tail = tokens.slice(2).filter((word) => word !== 'and');
    const remainder = tail.length ? englishGroup(tail) : 0;
    return remainder != null && remainder < 100 ? lead * 100 + remainder : null;
  }
  return null;
}
/** Only a complete number phrase is converted; mixed or ambiguous quantities are rejected. */
function englishNumberReading(raw) {
  const match = /^([a-z -]+?)(?:\s+(mm|cm|m))?$/.exec(raw);
  if (!match) return null;
  const parts = match[1].replace(/-/g, ' ').split(/\s+/);
  const point = parts.indexOf('point');
  const integer = point < 0 ? parts : parts.slice(0, point);
  const thousand = integer.indexOf('thousand');
  let value;
  if (thousand >= 0) {
    const lead = englishGroup(integer.slice(0, thousand));
    const tail = integer.slice(thousand + 1);
    if (tail[0] === 'and') tail.shift();
    const remainder = tail.length ? englishGroup(tail) : 0;
    if (lead == null || lead === 0 || remainder == null || remainder >= 1000) return null;
    value = lead * 1000 + remainder;
  } else value = englishGroup(integer);
  if (value == null) return null;
  let number = String(value);
  if (point >= 0) {
    const decimal = parts.slice(point + 1).map((word) => EN_SMALL.indexOf(word));
    if (!decimal.length || decimal.some((digit) => digit < 0 || digit > 9)) return null;
    number += '.' + decimal.join('');
  }
  return number + (match[2] ? ' ' + match[2] : '');
}

/** @type {Record<string, number>} */
const PT_UNITS = {
  zero: 0,
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  três: 3,
  tres: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
  sete: 7,
  oito: 8,
  nove: 9,
  dez: 10,
  onze: 11,
  doze: 12,
  treze: 13,
  catorze: 14,
  quatorze: 14,
  quinze: 15,
  dezesseis: 16,
  dezessete: 17,
  dezoito: 18,
  dezenove: 19,
};
/** @type {Record<string, number>} */
const PT_TENS = {
  vinte: 20,
  trinta: 30,
  quarenta: 40,
  cinquenta: 50,
  sessenta: 60,
  setenta: 70,
  oitenta: 80,
  noventa: 90,
};
/** @type {Record<string, number>} */
const PT_HUNDREDS = {
  cem: 100,
  cento: 100,
  duzentos: 200,
  duzentas: 200,
  trezentos: 300,
  trezentas: 300,
  quatrocentos: 400,
  quatrocentas: 400,
  quinhentos: 500,
  quinhentas: 500,
  seiscentos: 600,
  seiscentas: 600,
  setecentos: 700,
  setecentas: 700,
  oitocentos: 800,
  oitocentas: 800,
  novecentos: 900,
  novecentas: 900,
};

/**
 * @param {string[]} tokens
 * @returns {number|null}
 */
function portugueseGroup(tokens) {
  const words = tokens.filter((w) => w !== 'e');
  if (!words.length) return null;
  let idx = 0;
  let sum = 0;
  if (Object.prototype.hasOwnProperty.call(PT_HUNDREDS, words[idx])) {
    const hWord = words[idx];
    if (hWord === 'cem' && words.length > 1) return null;
    if (hWord === 'cento' && words.length === 1) return null;
    sum += PT_HUNDREDS[hWord];
    idx += 1;
  }
  if (idx < words.length && Object.prototype.hasOwnProperty.call(PT_TENS, words[idx])) {
    sum += PT_TENS[words[idx]];
    idx += 1;
    if (idx < words.length) {
      if (!Object.prototype.hasOwnProperty.call(PT_UNITS, words[idx]) || PT_UNITS[words[idx]] >= 10)
        return null;
      sum += PT_UNITS[words[idx]];
      idx += 1;
    }
  } else if (idx < words.length && Object.prototype.hasOwnProperty.call(PT_UNITS, words[idx])) {
    sum += PT_UNITS[words[idx]];
    idx += 1;
  }
  return idx === words.length ? sum : null;
}

/**
 * Converte frase numérica completa em pt-BR (sem dígitos misturados) para dígitos + unidade.
 * Ex.: "dois mil seiscentos e cinquenta mm" → "2650 mm". Frases mistas ou ambíguas retornam null.
 * @param {string} raw
 * @returns {string|null}
 */
function portugueseNumberReading(raw) {
  if (/\d/.test(raw)) return null;
  const match = /^([a-záàâãéêíóôõúç -]+?)(?:\s+(mm|cm|m))?$/.exec(raw);
  if (!match) return null;
  const parts = match[1].replace(/-/g, ' ').trim().split(/\s+/);
  const commaIdx = parts.findIndex((w) => w === 'vírgula' || w === 'virgula' || w === 'ponto');
  const intParts = commaIdx < 0 ? parts : parts.slice(0, commaIdx);
  const milIdx = intParts.indexOf('mil');
  /** @type {number|null} */
  let intVal = null;
  if (milIdx >= 0) {
    const leadTokens = intParts.slice(0, milIdx);
    const lead = leadTokens.length === 0 ? 1 : portugueseGroup(leadTokens);
    const tailTokens = intParts.slice(milIdx + 1);
    const remainder = tailTokens.length === 0 ? 0 : portugueseGroup(tailTokens);
    if (lead == null || lead <= 0 || remainder == null || remainder >= 1000) return null;
    intVal = lead * 1000 + remainder;
  } else {
    intVal = portugueseGroup(intParts);
  }
  if (intVal == null) return null;
  let numStr = String(intVal);
  if (commaIdx >= 0) {
    const decWords = parts.slice(commaIdx + 1);
    if (!decWords.length) return null;
    if (
      decWords.every((w) => Object.prototype.hasOwnProperty.call(PT_UNITS, w) && PT_UNITS[w] < 10)
    ) {
      numStr += ',' + decWords.map((w) => String(PT_UNITS[w])).join('');
    } else {
      const decGroup = portugueseGroup(decWords);
      if (decGroup == null || decGroup < 0 || decGroup >= 100) return null;
      numStr += ',' + String(decGroup);
    }
  }
  return numStr + (match[2] ? ' ' + match[2] : '');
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
