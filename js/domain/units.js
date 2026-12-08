// @ts-check
/**
 * Unidades SI e formatação numérica (ABNT / ISO / Inmetro).
 *
 * Armazenamento canônico linear: milímetros (mm) — preferencial CAD/BIM e
 * desenhos técnicos (alinhado a práticas ABNT NBR 6492 e cotagem ISO 129).
 *
 * Unidades de trabalho: mm | cm | m
 * Áreas: m² · Volumes: m³
 * Locale: pt-BR (vírgula) | en-US (ponto)
 */

/** @typedef {'mm'|'cm'|'m'} LinearUnit */
/** @typedef {'pt-BR'|'en-US'} AppLocale */
/** @typedef {1|5|10} PrecisionMm — 1 mm | 5 mm | 1 cm */

/** Fatores para converter unidade → mm. */
const TO_MM = {
  mm: 1,
  cm: 10,
  m: 1000,
};

/** Precisões de arredondamento permitidas (mm). */
export const PRECISION_OPTIONS_MM = /** @type {const} */ ([1, 5, 10]);

/**
 * Detecta locale preferido do ambiente (navegador/Node).
 * @returns {AppLocale}
 */
export function detectLocale() {
  try {
    const nav = /** @type {any} */ (globalThis).navigator;
    const loc =
      (nav && nav.language) ||
      (typeof Intl !== 'undefined' && Intl.DateTimeFormat().resolvedOptions().locale) ||
      'pt-BR';
    if (String(loc).toLowerCase().startsWith('en')) return 'en-US';
    return 'pt-BR';
  } catch {
    return 'pt-BR';
  }
}

/**
 * @param {unknown} unit
 * @returns {unit is LinearUnit}
 */
export function isLinearUnit(unit) {
  return unit === 'mm' || unit === 'cm' || unit === 'm';
}

/**
 * Converte valor na unidade dada para mm canônicos.
 * @param {number} value
 * @param {LinearUnit} unit
 * @returns {number}
 */
export function toMm(value, unit) {
  if (!Number.isFinite(value)) return NaN;
  const u = isLinearUnit(unit) ? unit : 'mm';
  return value * TO_MM[u];
}

/**
 * Converte mm canônicos para a unidade de trabalho.
 * @param {number} mm
 * @param {LinearUnit} unit
 * @returns {number}
 */
export function fromMm(mm, unit) {
  if (!Number.isFinite(mm)) return NaN;
  const u = isLinearUnit(unit) ? unit : 'mm';
  return mm / TO_MM[u];
}

/**
 * Converte as-built mm → string para input de leitura na unidade de trabalho.
 * Deve combinar com parseUserLinear(defaultUnit=unit) no save (D-G2 suggest-L).
 * @param {number|null|undefined} mm
 * @param {{ unit?: LinearUnit, locale?: AppLocale }} [opts]
 * @returns {string}
 */
export function formatWorkUnitInput(mm, opts = {}) {
  if (typeof mm !== 'number' || !Number.isFinite(mm)) return '';
  const unit = isLinearUnit(opts.unit) ? opts.unit : 'mm';
  const locale = opts.locale === 'en-US' ? 'en-US' : 'pt-BR';
  const v = fromMm(mm, unit);
  if (!Number.isFinite(v)) return '';
  if (locale === 'pt-BR' && !Number.isInteger(v)) {
    return String(v).replace('.', ',');
  }
  return String(v);
}

/**
 * Arredonda valor em mm para a precisão do projeto (1, 5 ou 10 mm).
 * @param {number} mm
 * @param {number} [precisionMm=1]
 * @returns {number}
 */
export function roundToPrecision(mm, precisionMm = 1) {
  if (!Number.isFinite(mm)) return NaN;
  const p = precisionMm === 5 || precisionMm === 10 || precisionMm === 1 ? precisionMm : 1;
  return Math.round(mm / p) * p;
}

/**
 * Quantização inteira direcionalmente conservadora (§8):
 * - Espaços disponíveis (`clearance`): arredonda para baixo (nunca infla vão).
 * - Obstáculos e desvios (`obstacle_extent`, `geometric_deviation`): arredonda para cima.
 * - Coordenadas / demais (`position`, `other`): arredondamento convencional.
 * @param {number} mm
 * @param {string|null|undefined} role
 * @param {number} [precisionMm=1]
 * @returns {number}
 */
export function quantizeConservativeMm(mm, role, precisionMm = 1) {
  if (!Number.isFinite(mm)) return NaN;
  const p = precisionMm === 5 || precisionMm === 10 || precisionMm === 1 ? precisionMm : 1;
  const eps = 1e-9;
  if (role === 'clearance') {
    const q = Math.floor((mm + eps) / p) * p;
    return Object.is(q, -0) ? 0 : q;
  }
  if (role === 'obstacle_extent' || role === 'geometric_deviation') {
    const sign = mm < 0 ? -1 : 1;
    const q = sign * Math.ceil((Math.abs(mm) - eps) / p) * p;
    return Object.is(q, -0) ? 0 : q;
  }
  const q = Math.round(mm / p) * p;
  return Object.is(q, -0) ? 0 : q;
}

/**
 * Normaliza string numérica conforme locale (pt-BR: 1.234,56 ou 1234,56).
 *
 * A heurística de "ponto = milhar" só é aplicada quando `unit` é 'mm' — a
 * única unidade onde um inteiro grande sem decimais (ex. "2.650" → 2650mm)
 * é o padrão comum. Em 'cm'/'m' o mesmo formato ("2.653" m) é o jeito mais
 * natural de digitar precisão de mm com ponto decimal (achado #4 da
 * auditoria 2026-07-25: sem essa distinção, "2.653" m virava 2653 m).
 * @param {string} raw
 * @param {AppLocale} [locale='pt-BR']
 * @param {LinearUnit} [unit='mm']
 * @returns {string} forma com ponto decimal para Number()
 */
export function normalizeDecimalString(raw, locale = 'pt-BR', unit = 'mm') {
  let s = String(raw).trim();
  if (!s) return '';
  // Only full groups of three (never leading 0) may be separated by spaces. Never turn “1 2” into 12 or “0 500” into 500.
  if (/\s/.test(s)) {
    if (!/^[+-]?[1-9]\d{0,2}(?:[\s]\d{3})+(?:[.,]\d+)?$/.test(s)) return 'NaN';
    s = s.replace(/\s/g, '');
  }
  if (locale === 'en-US') {
    if (s.includes(',') && s.includes('.')) {
      if (!/^[+-]?[1-9]\d{0,2}(,\d{3})+\.\d+$/.test(s)) return 'NaN';
      return s.replace(/,/g, '');
    }
    if (s.includes(',')) {
      // Em m/cm, vírgula única sem ponto vem de teclado decimal pt-BR ("2,650" m = 2,65 m, nunca 2650 m).
      if ((unit === 'm' || unit === 'cm') && /^[+-]?\d+,\d+$/.test(s)) {
        return s.replace(',', '.');
      }
      if (unit === 'mm' && /^[+-]?[1-9]\d{0,2}(,\d{3})+$/.test(s)) {
        return s.replace(/,/g, '');
      }
      return 'NaN';
    }
    return s;
  }
  // pt-BR: se tem vírgula e ponto, ponto = milhar (sem zero à esquerda), vírgula = decimal
  if (s.includes(',') && s.includes('.')) {
    if (!/^[+-]?[1-9]\d{0,2}(\.\d{3})+,\d+$/.test(s)) return 'NaN';
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (s.includes(',')) {
    if (!/^[+-]?\d+,\d+$/.test(s)) return 'NaN';
    s = s.replace(',', '.');
  } else if (unit === 'mm' && /^[+-]?[1-9]\d{0,2}(\.\d{3})+$/.test(s)) {
    // milhar sem vírgula decimal: 2.650 → 2650; -1.250 → -1250; 1.234.567 → 1234567
    // "0.500" / "-0.500" têm zero à esquerda e permanecem decimais (0,5 mm / -0,5 mm).
    s = s.replace(/\./g, '');
  }
  // ponto com 1–2 dígitos ou zero à esquerda (ex. 2.65, 0.500) permanece decimal
  return s;
}

/**
 * Extrai número e unidade opcional de entrada do usuário.
 * Exemplos: "2650", "265,0 cm", "2.65 m", "800mm"
 *
 * @param {unknown} input
 * @param {{ defaultUnit?: LinearUnit, unit?: LinearUnit, locale?: AppLocale, allowNegative?: boolean }} [opts]
 * @returns {{
 *   ok: true,
 *   valueInUnit: number,
 *   unit: LinearUnit,
 *   mm: number,
 *   exactMm?: number,
 *   unitFromInput: boolean,
 *   unitMismatch: boolean,
 *   warning: string|null,
 * } | {
 *   ok: false,
 *   reason: string,
 *   valueInUnit: null,
 *   unit: null,
 *   mm: null,
 *   unitFromInput: false,
 *   unitMismatch: false,
 *   warning: null,
 * }}
 */
export function parseUserLinear(input, opts = {}) {
  // Aceita defaultUnit ou unit (ProjectSettings usa unit)
  const defaultUnit = isLinearUnit(opts.defaultUnit)
    ? opts.defaultUnit
    : isLinearUnit(opts.unit)
      ? opts.unit
      : 'mm';
  const locale = opts.locale === 'en-US' ? 'en-US' : 'pt-BR';

  if (input === null || input === undefined || input === '') {
    return {
      ok: false,
      reason:
        'Valor vazio: informe um número com unidade de trabalho do projeto (ou sufixo mm/cm/m).',
      valueInUnit: null,
      unit: null,
      mm: null,
      unitFromInput: false,
      unitMismatch: false,
      warning: null,
    };
  }

  if (typeof input === 'number') {
    if (!Number.isFinite(input) || (!opts.allowNegative && input < 0)) {
      return {
        ok: false,
        reason: 'Número inválido (use valor ≥ 0).',
        valueInUnit: null,
        unit: null,
        mm: null,
        unitFromInput: false,
        unitMismatch: false,
        warning: null,
      };
    }
    const exactMm = toMm(input, defaultUnit);
    const mm = canonicalInputMm(exactMm);
    if (!Number.isFinite(mm) || Math.abs(mm) > MAX_SAFE_LINEAR_MM) return invalidLength();
    return {
      ok: true,
      valueInUnit: input,
      unit: defaultUnit,
      mm,
      exactMm,
      unitFromInput: false,
      unitMismatch: false,
      warning: null,
    };
  }

  const text = String(input).trim();
  const match = text.match(/^([+-]?[\d.,\s]+)\s*(mm|cm|m|m²|m2|m³|m3)?$/i);
  if (!match) {
    return {
      ok: false,
      reason:
        'Formato inválido. Use número e, se quiser, unidade (mm, cm ou m). Ex.: 2650 ou 265,0 cm.',
      valueInUnit: null,
      unit: null,
      mm: null,
      unitFromInput: false,
      unitMismatch: false,
      warning: null,
    };
  }

  let unit = defaultUnit;
  let unitFromInput = false;
  const suf = match[2] ? match[2].toLowerCase() : null;
  if (suf === 'm2' || suf === 'm²' || suf === 'm3' || suf === 'm³') {
    return {
      ok: false,
      reason: 'Área/volume não são aceitos em campo linear. Use mm, cm ou m.',
      valueInUnit: null,
      unit: null,
      mm: null,
      unitFromInput: false,
      unitMismatch: false,
      warning: null,
    };
  }
  if (suf === 'mm' || suf === 'cm' || suf === 'm') {
    unit = suf;
    unitFromInput = true;
  }

  // A unidade (sufixo digitado ou padrão do projeto) precisa ser conhecida
  // ANTES de normalizar o número — só assim a heurística de milhar de
  // normalizeDecimalString sabe se "2.653" é 2653 (mm) ou 2,653 (cm/m).
  const numStr = normalizeDecimalString(match[1], locale, unit);
  const n = Number(numStr);
  if (!Number.isFinite(n) || (!opts.allowNegative && n < 0)) {
    return {
      ok: false,
      reason: 'Número inválido (use valor ≥ 0).',
      valueInUnit: null,
      unit: null,
      mm: null,
      unitFromInput: false,
      unitMismatch: false,
      warning: null,
    };
  }

  /** @type {string|null} */
  let warning = null;
  const unitMismatch = unitFromInput && unit !== defaultUnit;
  if (unitMismatch) {
    warning = `Unidade digitada (${unit}) difere da unidade do projeto (${defaultUnit}); valor convertido para mm canônicos.`;
  }
  if (!unitFromInput) {
    // Projeto sempre define a unidade — valor nu é interpretado na unidade padrão (nunca “sem unidade”).
    warning = null;
  }
  if (
    !warning &&
    locale === 'pt-BR' &&
    unit === 'mm' &&
    /^[+-]?[1-9]\d{0,2}\.\d{3}$/.test(match[1].trim())
  ) {
    warning =
      'Ponto interpretado como separador de milhar em mm (ex.: 1.500 → 1500 mm). Para fração de milímetro, use vírgula.';
  }

  const exactMm = toMm(n, unit);
  const mm = canonicalInputMm(exactMm);
  if (!Number.isFinite(mm) || Math.abs(mm) > MAX_SAFE_LINEAR_MM) return invalidLength();
  return {
    ok: true,
    valueInUnit: n,
    unit,
    mm,
    exactMm,
    unitFromInput,
    unitMismatch,
    warning,
  };
}

export const MAX_SAFE_LINEAR_MM = 900_719_925_474_099;

/** Grade canônica de armazenamento: 0,1 mm (frações como 0,4 mm). Arredondamento de exibição não entra aqui. */
export function canonicalInputMm(value) {
  if (!Number.isFinite(value)) return NaN;
  const r = Math.round(value * 10) / 10;
  return Object.is(r, -0) ? 0 : r;
}
/**
 * @returns {{
 *   ok: false,
 *   reason: string,
 *   valueInUnit: null,
 *   unit: null,
 *   mm: null,
 *   unitFromInput: false,
 *   unitMismatch: false,
 *   warning: null,
 * }}
 */
function invalidLength() {
  return {
    ok: false,
    reason: 'Comprimento fora do intervalo seguro de milímetros.',
    valueInUnit: null,
    unit: null,
    mm: null,
    unitFromInput: false,
    unitMismatch: false,
    warning: null,
  };
}

/**
 * Formata número conforme locale (sem unidade).
 * @param {number} value
 * @param {AppLocale} [locale='pt-BR']
 * @param {{ maxFractionDigits?: number, minFractionDigits?: number }} [opts]
 * @returns {string}
 */
export function formatNumber(value, locale = 'pt-BR', opts = {}) {
  if (!Number.isFinite(value)) return '—';
  const loc = locale === 'en-US' ? 'en-US' : 'pt-BR';
  const max = typeof opts.maxFractionDigits === 'number' ? opts.maxFractionDigits : 3;
  const min = typeof opts.minFractionDigits === 'number' ? opts.minFractionDigits : 0;
  return new Intl.NumberFormat(loc, {
    maximumFractionDigits: max,
    minimumFractionDigits: min,
    useGrouping: true,
  }).format(value);
}

/**
 * Formata comprimento a partir de mm canônicos.
 * @param {number} mm
 * @param {{
 *   unit?: LinearUnit,
 *   locale?: AppLocale,
 *   precisionMm?: number,
 *   showUnit?: boolean,
 *   applyPrecision?: boolean,
 *   preserveSubMm?: boolean,
 *   conservativeRole?: string|null,
 * }} [opts]
 * @returns {string}
 */
export function formatLinear(mm, opts = {}) {
  if (!Number.isFinite(mm)) return '—';
  const unit = isLinearUnit(opts.unit) ? opts.unit : 'mm';
  const locale = opts.locale === 'en-US' ? 'en-US' : 'pt-BR';
  const showUnit = opts.showUnit !== false;
  let v = mm;
  const skipGridForSubMm =
    Boolean(opts.preserveSubMm) &&
    !opts.conservativeRole &&
    (opts.precisionMm == null || opts.precisionMm === 1);
  if (opts.applyPrecision !== false && opts.precisionMm && !skipGridForSubMm) {
    v = opts.conservativeRole
      ? quantizeConservativeMm(v, opts.conservativeRole, opts.precisionMm)
      : roundToPrecision(v, opts.precisionMm);
  }
  const display = fromMm(v, unit);
  // mm: 0 casas (ou 1 casa quando preserveSubMm ativo); cm: até 1; m: até 3
  const maxFrac = unit === 'mm' ? (opts.preserveSubMm ? 1 : 0) : unit === 'cm' ? 1 : 3;
  const num = formatNumber(display, locale, { maxFractionDigits: maxFrac });
  return showUnit ? `${num} ${unit}` : num;
}

/**
 * Formata referência conservadora preservando precisão canônica e quantização
 * conservadora explícita sem perder o caráter conservador (§8).
 * @param {number|null|undefined} mm
 * @param {string|null|undefined} role
 * @param {{
 *   unit?: LinearUnit,
 *   locale?: AppLocale,
 *   precisionMm?: number,
 *   quantizeDisplay?: boolean,
 * }} [opts]
 * @returns {{ exactMm: number|null, quantizedMm: number|null, exactText: string, quantizedText: string, text: string }}
 */
export function formatConservativeLinear(mm, role, opts = {}) {
  if (typeof mm !== 'number' || !Number.isFinite(mm)) {
    return {
      exactMm: null,
      quantizedMm: null,
      exactText: '—',
      quantizedText: '—',
      text: '—',
    };
  }
  const prec = opts.precisionMm || 1;
  const effectiveRole = role || 'other';
  const quantizedMm = quantizeConservativeMm(mm, effectiveRole, prec);
  const exactText = formatLinear(mm, {
    ...opts,
    applyPrecision: false,
    preserveSubMm: !Number.isInteger(mm),
  });
  const quantizedText = formatLinear(mm, {
    ...opts,
    precisionMm: prec,
    applyPrecision: true,
    conservativeRole: effectiveRole,
  });
  return {
    exactMm: mm,
    quantizedMm,
    exactText,
    quantizedText,
    text: opts.quantizeDisplay ? quantizedText : exactText,
  };
}

/**
 * Política explícita de armazenamento, apresentação e quantização (§8).
 * @param {{ unit?: LinearUnit, precisionMm?: number, locale?: AppLocale }} [settings]
 */
export function roundingPolicySummary(settings = {}) {
  const unit = settings?.unit || 'mm';
  const prec = settings?.precisionMm ?? 1;
  const locale = settings?.locale === 'en-US' ? 'en-US' : 'pt-BR';
  if (locale === 'en-US') {
    return `Canonical storage: 0.1 mm. Display grid: ${prec} mm (${unit}). Conservative integer quantization: available spaces round down (floor), obstacles/deviations round up (ceil), coordinates round nearest.`;
  }
  return `Armazenamento canônico: 0,1 mm (sem arredondar cálculos intermediários). Grade de apresentação: ${prec} mm (${unit}). Quantização conservadora: espaços disponíveis arredondam para baixo (piso inteiro), obstáculos/desvios para cima (teto inteiro) e coordenadas pelo critério convencional.`;
}

/**
 * Formata área em m².
 * @param {number} m2
 * @param {AppLocale} [locale='pt-BR']
 * @returns {string}
 */
export function formatArea(m2, locale = 'pt-BR') {
  if (!Number.isFinite(m2)) return '—';
  return `${formatNumber(m2, locale, { maxFractionDigits: 3 })} m²`;
}

/**
 * Legenda global de unidades do projeto (UI / export).
 * @param {{ unit: LinearUnit, precisionMm: number, locale: AppLocale }} settings
 * @returns {string}
 */
export function unitLegend(settings) {
  const unit = settings?.unit || 'mm';
  const prec = settings?.precisionMm ?? 1;
  const locale = settings?.locale === 'en-US' ? 'en-US' : 'pt-BR';
  if (locale === 'en-US') {
    return `All linear dimensions in ${unit} (SI). Canonical/statistical storage: mm (0.1 mm resolution; conservative/display grid: ${prec} mm). Areas in m², volumes in m³.`;
  }
  return `Todas as dimensões lineares em ${unit} (SI). Armazenamento estatístico/canônico: mm (resolução de 0,1 mm; grade conservadora/apresentação: ${prec} mm). Áreas em m², volumes em m³. Referência de alturas: NPA (nível do piso acabado).`;
}

/**
 * Converte 3 leituras de entrada do usuário para mm (com avisos).
 * @param {unknown} a
 * @param {unknown} b
 * @param {unknown} c
 * @param {{ defaultUnit?: LinearUnit, unit?: LinearUnit, locale?: AppLocale, allowNegative?: boolean }} [settingsLike]
 * @returns {{ ok: true, mm: [number, number, number], exactMm: [number, number, number], warnings: string[] } | { ok: false, reason: string, mm: null, warnings: string[] }}
 */
export function parseTripleToMm(a, b, c, settingsLike = {}) {
  const opts = {
    defaultUnit: settingsLike.defaultUnit || settingsLike.unit || 'mm',
    locale: settingsLike.locale || 'pt-BR',
    allowNegative: Boolean(settingsLike.allowNegative),
  };
  const ra = parseUserLinear(a, opts);
  const rb = parseUserLinear(b, opts);
  const rc = parseUserLinear(c, opts);
  const warnings = [];
  for (const r of [ra, rb, rc]) {
    if (r.ok && r.warning) warnings.push(r.warning);
  }
  if (!ra.ok || !rb.ok || !rc.ok) {
    return {
      ok: false,
      reason:
        (!ra.ok && ra.reason) ||
        (!rb.ok && rb.reason) ||
        (!rc.ok && rc.reason) ||
        'Leituras inválidas.',
      mm: null,
      warnings,
    };
  }
  return {
    ok: true,
    mm: [ra.mm, rb.mm, rc.mm],
    exactMm: [ra.exactMm ?? ra.mm, rb.exactMm ?? rb.mm, rc.exactMm ?? rc.mm],
    warnings: [...new Set(warnings)],
  };
}
