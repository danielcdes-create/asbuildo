import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  toMm,
  fromMm,
  roundToPrecision,
  parseUserLinear,
  formatLinear,
  formatNumber,
  formatArea,
  unitLegend,
  parseTripleToMm,
  normalizeDecimalString,
} from '../js/domain/units.js';
import {
  createProjectSettings,
  validateProjectSettings,
  OBJECT_DIM_ORDERS,
} from '../js/domain/settings.js';
import {
  formatObjectBox,
  formatLabeledMeasure,
  formatTripleStats,
  formatElementGroup,
  getMeasureAsBuiltMm,
} from '../js/domain/dimensions.js';
import { exportCadBimText, exportCadBimJson, exportHumanReport } from '../js/domain/export.js';
import {
  createSession,
  setWidePhoto,
  setBasicDescription,
  recordTripleMeasure,
  setSessionSettings,
} from '../js/domain/session.js';
import { getMeasureSteps } from '../js/domain/guide.js';

const FAKE_PHOTO =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('units SI — conversão e arredondamento', () => {
  it('toMm / fromMm mm cm m', () => {
    assert.equal(toMm(1, 'm'), 1000);
    assert.equal(toMm(1, 'cm'), 10);
    assert.equal(toMm(5, 'mm'), 5);
    assert.equal(fromMm(2650, 'cm'), 265);
    assert.equal(fromMm(3000, 'm'), 3);
  });

  it('roundToPrecision 1 / 5 / 10 mm', () => {
    assert.equal(roundToPrecision(1003, 1), 1003);
    assert.equal(roundToPrecision(1003, 5), 1005);
    assert.equal(roundToPrecision(1003, 10), 1000);
  });

  it('parseUserLinear com sufixo e locale pt-BR', () => {
    const a = parseUserLinear('265,0 cm', { defaultUnit: 'mm', locale: 'pt-BR' });
    assert.equal(a.ok, true);
    assert.equal(a.mm, 2650);
    assert.equal(a.unitMismatch, true);

    const b = parseUserLinear('2,65 m', { defaultUnit: 'mm', locale: 'pt-BR' });
    assert.equal(b.ok, true);
    assert.equal(b.mm, 2650);

    const c = parseUserLinear(800, { defaultUnit: 'mm' });
    assert.equal(c.ok, true);
    assert.equal(c.mm, 800);
    assert.equal(c.unitFromInput, false);
  });

  it('parseUserLinear en-US com ponto', () => {
    const r = parseUserLinear('2.65 m', { defaultUnit: 'mm', locale: 'en-US' });
    assert.equal(r.ok, true);
    assert.equal(r.mm, 2650);
  });

  it('valor vazio falha (não aceita “sem unidade” vazia)', () => {
    const r = parseUserLinear('', { defaultUnit: 'mm' });
    assert.equal(r.ok, false);
  });

  it('formatLinear pt-BR com vírgula em metros', () => {
    const s = formatLinear(2650, { unit: 'm', locale: 'pt-BR' });
    assert.match(s, /2,65/);
    assert.match(s, /m/);
  });

  it('formatNumber en-US com ponto', () => {
    assert.match(formatNumber(2.65, 'en-US'), /2\.65/);
  });

  it('formatArea m²', () => {
    assert.match(formatArea(3.5, 'pt-BR'), /m²/);
  });

  it('normalizeDecimalString pt-BR milhar (unit mm, default)', () => {
    assert.equal(normalizeDecimalString('1.234,5', 'pt-BR'), '1234.5');
    assert.equal(normalizeDecimalString('2.650', 'pt-BR'), '2650');
    assert.equal(normalizeDecimalString('1.234.567', 'pt-BR'), '1234567');
  });

  it('normalizeDecimalString pt-BR: ponto é decimal (não milhar) em cm/m — bug 1000x', () => {
    // Achado #4 da auditoria 2026-07-25: em unidade 'm', "2.653" é o jeito
    // natural de digitar 2,653 m (precisão de mm) — não deve virar "2653".
    assert.equal(normalizeDecimalString('2.653', 'pt-BR', 'm'), '2.653');
    assert.equal(normalizeDecimalString('2.650', 'pt-BR', 'cm'), '2.650');
    // Em mm o mesmo padrão continua sendo interpretado como milhar.
    assert.equal(normalizeDecimalString('2.650', 'pt-BR', 'mm'), '2650');
  });

  it('parseUserLinear pt-BR unidade m: "2.653" é 2,653 m (2653 mm), não 2653 m', () => {
    const r = parseUserLinear('2.653', { defaultUnit: 'm', locale: 'pt-BR' });
    assert.equal(r.ok, true);
    assert.equal(r.unit, 'm');
    assert.equal(r.valueInUnit, 2.653);
    assert.equal(r.mm, 2653);
  });

  it('parseUserLinear pt-BR sufixo "m" explícito: "2.650m" é 2,65 m, não 2650 m', () => {
    const r = parseUserLinear('2.650m', { defaultUnit: 'mm', locale: 'pt-BR' });
    assert.equal(r.ok, true);
    assert.equal(r.unit, 'm');
    assert.equal(r.mm, 2650);
  });

  it('parseUserLinear pt-BR unidade mm sem sufixo: "2.650" continua 2650 mm (comportamento preservado)', () => {
    const r = parseUserLinear('2.650', { defaultUnit: 'mm', locale: 'pt-BR' });
    assert.equal(r.ok, true);
    assert.equal(r.unit, 'mm');
    assert.equal(r.mm, 2650);
  });

  it('parseUserLinear pt-BR unidade mm assinada: "-1.250" e "+1.250" preservam milhar (-1250 / +1250 mm)', () => {
    const neg = parseUserLinear('-1.250', {
      defaultUnit: 'mm',
      locale: 'pt-BR',
      allowNegative: true,
    });
    assert.equal(neg.ok, true);
    assert.equal(neg.mm, -1250);
    const pos = parseUserLinear('+1.250', {
      defaultUnit: 'mm',
      locale: 'pt-BR',
      allowNegative: true,
    });
    assert.equal(pos.ok, true);
    assert.equal(pos.mm, 1250);
  });

  it('parseTripleToMm com unidade do projeto cm', () => {
    const r = parseTripleToMm('100', '100,5', '99,5', { unit: 'cm', locale: 'pt-BR' });
    assert.equal(r.ok, true);
    assert.equal(r.mm[0], 1000);
    assert.equal(r.mm[1], 1005);
    assert.equal(r.mm[2], 995);
  });

  it('unitLegend menciona mm e NPA', () => {
    const leg = unitLegend({ unit: 'mm', precisionMm: 1, locale: 'pt-BR' });
    assert.match(leg, /mm/);
    assert.match(leg, /NPA/);
  });
});

describe('settings de projeto', () => {
  it('defaults: mm, precisão 1, LPA, tolerância', () => {
    const s = createProjectSettings();
    assert.equal(s.unit, 'mm');
    assert.equal(s.precisionMm, 1);
    assert.equal(s.objectDimOrder, 'LPA');
    assert.equal(s.heightsFromNPA, true);
    assert.equal(s.exportUnit, 'mm');
    assert.ok(OBJECT_DIM_ORDERS.LPA.keys.includes('width'));
  });

  it('validateProjectSettings rejeita unidade inválida', () => {
    const errs = validateProjectSettings({ unit: /** @type {any} */ ('inch') });
    assert.ok(errs.length > 0);
  });
});

describe('dimensions — L×P×A e labels', () => {
  it('formatObjectBox LPA com × e labels', () => {
    const settings = createProjectSettings({ unit: 'mm', locale: 'pt-BR' });
    const box = formatObjectBox({ widthMm: 800, depthMm: 600, heightMm: 2100 }, settings, {
      order: 'LPA',
      frontFace: 'portas',
    });
    assert.match(box.compact, /×/);
    assert.match(box.compact, /800/);
    assert.match(box.compact, /600/);
    // pt-BR pode formatar 2100 como 2.100
    assert.match(box.compact, /2100|2\.100/);
    assert.ok(box.labeled.some((l) => /Largura/i.test(l)));
    assert.ok(box.labeled.some((l) => /Profundidade/i.test(l)));
    assert.ok(box.labeled.some((l) => /Altura/i.test(l)));
    assert.match(box.legend, /Largura × Profundidade × Altura|L × P × A/i);
  });

  it('altura do vão da janela não leva tag [NPA] (peitoril → verga)', () => {
    const settings = createProjectSettings();
    const opening = formatLabeledMeasure('window_1_opening_height', 1200, settings);
    assert.match(opening, /Altura vão Janela 1/);
    assert.doesNotMatch(opening, /\[NPA\]/);
    const sill = formatLabeledMeasure('window_1_sill_height', 1100, settings);
    assert.match(sill, /\[NPA\]/);
  });

  it('altura do vão da cortina não leva tag [NPA] (vão, não NPA→verga)', () => {
    const settings = createProjectSettings();
    const opening = formatLabeledMeasure('curtain_1_opening_height', 2100, settings);
    assert.doesNotMatch(opening, /\[NPA\]/);
    const drop = formatLabeledMeasure('curtain_1_drop_height', 2500, settings);
    assert.match(drop, /\[NPA\]/);
  });

  it('formatLabeledMeasure nunca é só número solto', () => {
    const settings = createProjectSettings();
    const t = formatLabeledMeasure('fridge_1_width', 800, settings);
    assert.match(t, /Largura/);
    assert.match(t, /800/);
    assert.match(t, /mm/);
    // alias legado também resolve
    const legacy = formatLabeledMeasure('fridge_width', 800, settings);
    assert.match(legacy, /Largura/);
  });

  it('formatLabeledMeasure aceita labelOverride/axisWord (achado médio #9 auditoria 2026-07-25)', () => {
    // dimensions.js fica livre do catálogo i18n de propósito — a localização
    // de MEASURE_ROLES.label/"eixo" é injetada por quem chama.
    const settings = createProjectSettings();
    const en = formatLabeledMeasure('wall_1_length', 3000, settings, {
      labelOverride: 'Wall 1 length',
      axisWord: 'axis',
    });
    assert.match(en, /^Wall 1 length \(axis X\):/);
    assert.doesNotMatch(en, /Comprimento|eixo/i);
    // sem override, comportamento pt-BR original é preservado
    const pt = formatLabeledMeasure('wall_1_length', 3000, settings);
    assert.match(pt, /^Comprimento Parede 1 \(eixo X\):/);
  });

  it('formatTripleStats inclui média mín máx', () => {
    const settings = createProjectSettings();
    const t = formatTripleStats(
      { asBuiltMm: 1000, meanMm: 1000, minMm: 999, maxMm: 1001, safeMm: 999, medianMm: 1000 },
      settings
    );
    assert.match(t, /média/);
    assert.match(t, /mín/);
    assert.match(t, /máx/);
  });

  it('getMeasureAsBuiltMm ignora needsRecollect=true mesmo com asBuiltMm residual (achado médio #1 auditoria 2026-07-25)', () => {
    const measures = {
      fridge_1_width: { asBuiltMm: 800, notApplicable: false, status: 'ok' },
      fridge_1_depth: {
        asBuiltMm: 650,
        notApplicable: false,
        status: 'recollect',
        needsRecollect: true,
      },
    };
    assert.equal(getMeasureAsBuiltMm(measures, 'fridge_1_width'), 800);
    assert.equal(getMeasureAsBuiltMm(measures, 'fridge_1_depth'), null);
    assert.equal(getMeasureAsBuiltMm(measures, 'missing_id'), null);
  });
});

describe('export CAD/BIM e sessão com unidades', () => {
  it('recordTripleMeasure interpreta cm do projeto e grava mm', () => {
    let s = createSession({
      settings: { unit: 'cm', locale: 'pt-BR', toleranceMm: 5, precisionMm: 1 },
    });
    s = setWidePhoto(s, FAKE_PHOTO);
    s = setBasicDescription(s, 'Teste unidades');
    const r = recordTripleMeasure(s, 'wall_1_length', '200', '200', '200');
    assert.equal(r.result.ok, true);
    assert.equal(r.session.measures.wall_1_length.asBuiltMm, 2000);
  });

  it('alerta unitMismatch quando sufixo difere do projeto', () => {
    let s = createSession({ settings: { unit: 'mm', toleranceMm: 5 } });
    s = setWidePhoto(s, FAKE_PHOTO);
    s = setBasicDescription(s, 'x');
    const r = recordTripleMeasure(s, 'wall_1_length', '2 m', '2 m', '2 m');
    assert.equal(r.result.ok, true);
    assert.equal(r.session.measures.wall_1_length.asBuiltMm, 2000);
    assert.ok(r.warnings.some((w) => /difere|convertido/i.test(w)));
  });

  it('export CAD/BIM em mm com legenda e labels', () => {
    let s = createSession({
      profileId: 'kitchen_service',
      settings: { unit: 'mm', exportUnit: 'mm', locale: 'pt-BR' },
    });
    s = setWidePhoto(s, FAKE_PHOTO);
    s = setBasicDescription(s, 'Cozinha CAD');
    s = recordTripleMeasure(s, 'fridge_1_width', 800, 800, 800).session;
    s = recordTripleMeasure(s, 'fridge_1_depth', 600, 600, 600).session;
    s = recordTripleMeasure(s, 'fridge_1_height', 2100, 2100, 2100).session;

    const steps = getMeasureSteps(s.surveyScope);
    const text = exportCadBimText(s, steps);
    assert.match(text, /canonical_storage=mm/);
    assert.match(text, /fridge_1_width/);
    assert.match(text, /800/);

    const json = exportCadBimJson(s, steps);
    assert.equal(json.measures.fridge_1_width.as_built_mm, 800);
    assert.equal(json.measures.fridge_1_width.unit_storage, 'mm');
    assert.ok(
      json.standards.some(
        (x) =>
          typeof x === 'object' &&
          /mm/i.test(x.note || '') &&
          /não constitui declaração de conformidade/i.test(x.note || '')
      )
    );

    const human = exportHumanReport(s, steps);
    assert.match(human, /Geladeira|Largura|×/);
    assert.match(human, /NPA|SI|mm/i);
    // achado baixo da auditoria 2026-07-25: rodape/extras faltavam na linha
    // de resumo de quantidades (só 15 dos 17 COUNTABLE_KINDS apareciam).
    assert.match(human, /rodape=/);
    assert.match(human, /extras=/);

    const group = formatElementGroup(s.measures, 'fridge', s.settings);
    assert.match(group.compact, /800/);
    assert.match(group.compact, /×/);
  });

  it('exportCadBimText/Json não lançam com steps/measures ausentes (achado baixo auditoria 2026-07-25)', () => {
    const s = createSession({ profileId: 'essential' });
    assert.doesNotThrow(() => exportCadBimText(s, null));
    assert.doesNotThrow(() => exportCadBimText(s, undefined));
    assert.doesNotThrow(() => exportCadBimJson(s, null));
    const withoutMeasures = { ...s, measures: undefined };
    const steps = getMeasureSteps(s.surveyScope);
    assert.doesNotThrow(() => exportCadBimJson(withoutMeasures, steps));
  });

  it('setSessionSettings altera unidade e tolerância', () => {
    let s = createSession();
    s = setSessionSettings(s, { unit: 'cm', toleranceMm: 3, precisionMm: 5 });
    assert.equal(s.settings.unit, 'cm');
    assert.equal(s.toleranceMm, 3);
    assert.equal(s.settings.precisionMm, 5);
  });
});
