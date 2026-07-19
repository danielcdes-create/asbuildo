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
import { createProjectSettings, validateProjectSettings, OBJECT_DIM_ORDERS } from '../js/domain/settings.js';
import {
  formatObjectBox,
  formatLabeledMeasure,
  formatTripleStats,
  formatElementGroup,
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

const FAKE_PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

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

  it('normalizeDecimalString pt-BR milhar', () => {
    assert.equal(normalizeDecimalString('1.234,5', 'pt-BR'), '1234.5');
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
    const box = formatObjectBox(
      { widthMm: 800, depthMm: 600, heightMm: 2100 },
      settings,
      { order: 'LPA', frontFace: 'portas' }
    );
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

  it('formatLabeledMeasure nunca é só número solto', () => {
    const settings = createProjectSettings();
    const t = formatLabeledMeasure('fridge_width', 800, settings);
    assert.match(t, /Largura/);
    assert.match(t, /800/);
    assert.match(t, /mm/);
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
});

describe('export CAD/BIM e sessão com unidades', () => {
  it('recordTripleMeasure interpreta cm do projeto e grava mm', () => {
    let s = createSession({
      settings: { unit: 'cm', locale: 'pt-BR', toleranceMm: 5, precisionMm: 1 },
    });
    s = setWidePhoto(s, FAKE_PHOTO);
    s = setBasicDescription(s, 'Teste unidades');
    const r = recordTripleMeasure(s, 'wall_A_length', '200', '200', '200');
    assert.equal(r.result.ok, true);
    assert.equal(r.session.measures.wall_A_length.asBuiltMm, 2000);
  });

  it('alerta unitMismatch quando sufixo difere do projeto', () => {
    let s = createSession({ settings: { unit: 'mm', toleranceMm: 5 } });
    s = setWidePhoto(s, FAKE_PHOTO);
    s = setBasicDescription(s, 'x');
    const r = recordTripleMeasure(s, 'wall_A_length', '2 m', '2 m', '2 m');
    assert.equal(r.result.ok, true);
    assert.equal(r.session.measures.wall_A_length.asBuiltMm, 2000);
    assert.ok(r.warnings.some((w) => /difere|convertido/i.test(w)));
  });

  it('export CAD/BIM em mm com legenda e labels', () => {
    let s = createSession({ settings: { unit: 'mm', exportUnit: 'mm', locale: 'pt-BR' } });
    s = setWidePhoto(s, FAKE_PHOTO);
    s = setBasicDescription(s, 'Cozinha CAD');
    s = recordTripleMeasure(s, 'fridge_width', 800, 800, 800).session;
    s = recordTripleMeasure(s, 'fridge_depth', 600, 600, 600).session;
    s = recordTripleMeasure(s, 'fridge_height', 2100, 2100, 2100).session;

    const text = exportCadBimText(s, getMeasureSteps());
    assert.match(text, /canonical_storage=mm/);
    assert.match(text, /fridge_width/);
    assert.match(text, /800/);

    const json = exportCadBimJson(s, getMeasureSteps());
    assert.equal(json.measures.fridge_width.as_built_mm, 800);
    assert.equal(json.measures.fridge_width.unit_storage, 'mm');
    assert.ok(json.standards.some((x) => /NBR 6492/i.test(x)));

    const human = exportHumanReport(s, getMeasureSteps());
    assert.match(human, /Geladeira|Largura|×/);
    assert.match(human, /NPA|SI|mm/i);

    const group = formatElementGroup(s.measures, 'fridge', s.settings);
    assert.match(group.compact, /800/);
    assert.match(group.compact, /×/);
  });

  it('setSessionSettings altera unidade e tolerância', () => {
    let s = createSession();
    s = setSessionSettings(s, { unit: 'cm', toleranceMm: 3, precisionMm: 5 });
    assert.equal(s.settings.unit, 'cm');
    assert.equal(s.toleranceMm, 3);
    assert.equal(s.settings.precisionMm, 5);
  });
});
