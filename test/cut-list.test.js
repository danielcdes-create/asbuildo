/**
 * F5 — Lista de corte + ficha de instalação (cutList.js).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCutList,
  formatCutListText,
  formatInstallSheetText,
  ceilMaterial,
  estimateCurtainSupports,
  CURTAIN_SUPPORT_SPACING_MM,
} from '../js/domain/cutList.js';
import { createPlanningZone } from '../js/domain/planningZones.js';
import { createSession } from '../js/domain/session.js';
import { createSurveyScope } from '../js/domain/profiles.js';
import {
  createProjectSettings,
  validateProjectSettings,
  DEFAULT_MATERIAL_THICKNESS_MM,
  DEFAULT_EDGE_BAND_MM,
} from '../js/domain/settings.js';
import {
  exportCutListText,
  exportInstallSheetsText,
  buildIllustratedReportHtml,
} from '../js/domain/export.js';
import { getMeasureSteps } from '../js/domain/guide.js';

/**
 * @param {string} id
 * @param {number} safeMm
 * @param {Partial<object>} [extra]
 */
function mkMeasure(id, safeMm, extra = {}) {
  return {
    id,
    reading1: safeMm,
    reading2: safeMm,
    reading3: safeMm,
    minMm: safeMm,
    maxMm: safeMm,
    meanMm: safeMm,
    medianMm: safeMm,
    asBuiltMm: safeMm,
    safeMm,
    finalMm: safeMm,
    spreadMm: 0,
    needsRecollect: false,
    notApplicable: false,
    status: 'ok',
    notes: '',
    customLabel: null,
    face: 'na',
    attachments: [],
    ...extra,
  };
}

/**
 * @param {Record<string, object>} measures
 * @param {object} [extras]
 */
function sessionWithMeasures(measures, extras = {}) {
  const s = createSession({
    settings: { locale: 'pt-BR', unit: 'mm', precisionMm: 1 },
  });
  return {
    ...s,
    measures,
    surveyScope: createSurveyScope('complete'),
    ...extras,
  };
}

describe('ceilMaterial — sempre para cima', () => {
  it('ceil de área fracionária', () => {
    assert.equal(ceilMaterial(1.001, 2), 1.01);
    assert.equal(ceilMaterial(0.001, 2), 0.01);
    assert.equal(ceilMaterial(2, 2), 2);
  });

  it('zero / inválido → 0', () => {
    assert.equal(ceilMaterial(0), 0);
    assert.equal(ceilMaterial(-1), 0);
    assert.equal(ceilMaterial(NaN), 0);
  });
});

describe('buildCutList — zonas vazias / N/A', () => {
  it('sem zonas → pieces vazio + aviso empty_zones', () => {
    const session = sessionWithMeasures({});
    const list = buildCutList(session, []);
    assert.equal(list.pieces.length, 0);
    assert.equal(list.totals.sheetAreaM2, 0);
    assert.equal(list.totals.edgeBandM, 0);
    assert.ok(list.warnings.some((w) => w.code === 'empty_zones'));
  });

  it('zona com medidas N/A → sem peça (pula dimensões nulas)', () => {
    const session = sessionWithMeasures({
      wall_1_length: mkMeasure('wall_1_length', 0, {
        asBuiltMm: null,
        safeMm: null,
        notApplicable: true,
        status: 'absent',
      }),
    });
    const z = createPlanningZone({
      kind: 'cabinet',
      label: 'Armário N/A',
      widthIds: ['wall_1_length'],
    });
    const list = buildCutList(session, [z]);
    assert.equal(list.pieces.length, 0);
    assert.ok(list.warnings.some((w) => w.code === 'zone_no_dims'));
  });

  it('defaults de material normalizados (settings ausentes)', () => {
    const session = sessionWithMeasures({});
    const list = buildCutList(session, []);
    assert.equal(list.materialThicknessMm, DEFAULT_MATERIAL_THICKNESS_MM);
    assert.equal(list.edgeBandMm, DEFAULT_EDGE_BAND_MM);
  });
});

describe('buildCutList — rejeita negativos', () => {
  it('espessura negativa → lista vazia + warning error', () => {
    const session = sessionWithMeasures({
      a: mkMeasure('a', 2000),
      b: mkMeasure('b', 2100),
      c: mkMeasure('c', 600),
    });
    const z = createPlanningZone({
      kind: 'cabinet',
      label: 'Armário',
      widthIds: ['a'],
      heightIds: ['b'],
      depthIds: ['c'],
    });
    const list = buildCutList(session, [z], { materialThicknessMm: -18 });
    assert.equal(list.pieces.length, 0);
    const w = list.warnings.find((x) => x.code === 'negative_thickness');
    assert.ok(w);
    assert.equal(w.severity, 'error');
    assert.match(w.message, /negativ/i);
  });

  it('folga global negativa → lista vazia + warning error', () => {
    const session = sessionWithMeasures({
      a: mkMeasure('a', 2000),
    });
    const z = createPlanningZone({ kind: 'generic', widthIds: ['a'] });
    const list = buildCutList(session, [z], { clearanceMm: -5 });
    assert.equal(list.pieces.length, 0);
    const w = list.warnings.find((x) => x.code === 'negative_clearance');
    assert.ok(w);
    assert.equal(w.severity, 'error');
  });
});

describe('buildCutList — armário a partir do fit', () => {
  it('zona cabinet com L×A×P gera peças com cotas do recommended', () => {
    // controlling 2000/2100/600; side 5, top 10, back 5 → rec 1990 × 2090 × 595
    const session = sessionWithMeasures({
      wall_w: mkMeasure('wall_w', 2000),
      wall_h: mkMeasure('wall_h', 2100),
      wall_d: mkMeasure('wall_d', 600),
    });
    const z = createPlanningZone({
      kind: 'cabinet',
      label: 'Armário da suíte',
      widthIds: ['wall_w'],
      heightIds: ['wall_h'],
      depthIds: ['wall_d'],
    });
    const list = buildCutList(session, [z]);
    assert.ok(list.pieces.length >= 1, 'deve gerar ao menos uma peça');
    // laterais 2×, base/tampo 2×, costas 1×
    assert.equal(list.pieces.length, 3);
    const laterais = list.pieces.find((p) => p.id.endsWith('__laterais'));
    assert.ok(laterais);
    assert.equal(laterais.qty, 2);
    assert.equal(laterais.widthMm, 595); // depth recommended
    assert.equal(laterais.heightMm, 2090); // height recommended
    assert.match(laterais.label, /Laterais/i);
    assert.match(laterais.label, /Armário da suíte/);

    const base = list.pieces.find((p) => p.id.endsWith('__base_tampo'));
    assert.ok(base);
    assert.equal(base.qty, 2);
    assert.equal(base.widthMm, 1954); // 1990 - 2*18 (encaixe interno entre laterais)
    assert.equal(base.heightMm, 595);

    const costas = list.pieces.find((p) => p.id.endsWith('__costas'));
    assert.ok(costas);
    assert.equal(costas.widthMm, 1990);
    assert.equal(costas.heightMm, 2090);
    assert.equal(costas.thicknessMm, 6);
    assert.equal(costas.edgeBandM, 0);
  });

  it('só largura (sem A/P) → peça corpo única', () => {
    const session = sessionWithMeasures({
      wall_w: mkMeasure('wall_w', 1800),
    });
    const z = createPlanningZone({
      kind: 'cabinet',
      label: 'Só largura',
      widthIds: ['wall_w'],
    });
    const list = buildCutList(session, [z]);
    assert.equal(list.pieces.length, 1);
    assert.ok(list.pieces[0].id.endsWith('__corpo'));
    assert.equal(list.pieces[0].widthMm, 1790); // 1800 - 2*5
  });
});

describe('buildCutList — ceil de material', () => {
  it('totais de área e fita são ceil (nunca subestimam)', () => {
    const session = sessionWithMeasures({
      w: mkMeasure('w', 1000),
      h: mkMeasure('h', 1000),
      d: mkMeasure('d', 500),
    });
    // recommended: 990 × 990 × 495
    const z = createPlanningZone({
      kind: 'cabinet',
      widthIds: ['w'],
      heightIds: ['h'],
      depthIds: ['d'],
    });
    const list = buildCutList(session, [z]);
    // raw area > 0; totals devem ser >= soma das áreas e com no máx 2 casas
    let raw = 0;
    for (const p of list.pieces) raw += p.areaM2;
    assert.ok(raw > 0);
    assert.ok(list.totals.sheetAreaM2 >= raw - 1e-9);
    // ceil: se raw não for exato em 2 casas, total sobe
    assert.equal(list.totals.sheetAreaM2, ceilMaterial(raw, 2));
    assert.equal(
      list.totals.edgeBandM,
      ceilMaterial(
        list.pieces.reduce((s, p) => s + p.edgeBandM, 0),
        2
      )
    );
  });

  it('área minúscula ainda arredonda para 0,01 m²', () => {
    // peça 10×10 mm = 0.0001 m² → ceil 0.01
    const session = sessionWithMeasures({
      w: mkMeasure('w', 20), // rec width 10 after side 5*2
      h: mkMeasure('h', 20), // rec height 10 after top 10
    });
    const z = createPlanningZone({
      kind: 'cabinet',
      widthIds: ['w'],
      heightIds: ['h'],
    });
    const list = buildCutList(session, [z]);
    assert.ok(list.pieces.length >= 1);
    assert.ok(list.totals.sheetAreaM2 >= 0.01 || list.pieces[0].areaM2 === 0);
    // 10×10 mm = 0.0001 → ceil 0.01
    if (list.pieces[0].areaM2 > 0) {
      assert.equal(list.totals.sheetAreaM2, 0.01);
    }
  });
});

describe('formatCutListText / formatInstallSheetText', () => {
  it('texto da lista em pt-BR com totais', () => {
    const session = sessionWithMeasures({
      w: mkMeasure('w', 2000),
      h: mkMeasure('h', 2100),
      d: mkMeasure('d', 600),
    });
    const z = createPlanningZone({
      kind: 'cabinet',
      label: 'Cozinha',
      widthIds: ['w'],
      heightIds: ['h'],
      depthIds: ['d'],
    });
    const list = buildCutList(session, [z]);
    const text = formatCutListText(list, (mm) => (mm == null ? '—' : `${mm} mm`));
    assert.match(text, /Lista de corte/i);
    assert.match(text, /Área de chapa/i);
    assert.match(text, /Fita de borda/i);
    assert.match(text, /Cozinha/);
    assert.match(text, /m²/);
  });

  it('ficha de instalação — seções por kind (cabinet / curtain / ceiling / generic)', () => {
    const session = sessionWithMeasures({
      w: mkMeasure('w', 2000),
      h: mkMeasure('h', 2500),
      d: mkMeasure('d', 80),
      floor_level_1_h1: mkMeasure('floor_level_1_h1', 0),
      floor_level_1_h2: mkMeasure('floor_level_1_h2', 8),
      floor_level_1_L: mkMeasure('floor_level_1_L', 2000),
      ceiling_h: mkMeasure('ceiling_h', 2700),
    });
    const zones = [
      createPlanningZone({
        kind: 'cabinet',
        label: 'Armário A',
        widthIds: ['w'],
        heightIds: ['h'],
        depthIds: ['d'],
        floorPairRef: 'floor_level_1',
        obstacleIds: ['outlet_1_height'],
      }),
      createPlanningZone({
        kind: 'curtain',
        label: 'Cortina sala',
        widthIds: ['w'],
        heightIds: ['h'],
        depthIds: ['d'],
      }),
      createPlanningZone({
        kind: 'ceiling',
        label: 'Sanca',
        heightIds: ['ceiling_h'],
        clearances: { dropMm: 150, minFinalHeightMm: 2400 },
      }),
      createPlanningZone({
        kind: 'generic',
        label: 'Nicho',
        widthIds: ['w'],
        heightIds: ['h'],
      }),
    ];
    const text = formatInstallSheetText(session, zones, (mm) => (mm == null ? '—' : `${mm} mm`));
    assert.match(text, /Fichas de instalação/i);
    assert.match(text, /Armário A/);
    assert.match(text, /Vão controlante/i);
    assert.match(text, /Calço de piso/i);
    assert.match(text, /Cortina sala/);
    assert.match(text, /Largura do trilho/i);
    assert.match(text, /Suportes/i);
    assert.match(text, /Sanca/);
    assert.match(text, /Pé-direito final/i);
    assert.match(text, /Nicho/);
    assert.match(text, /Recomendado/i);
  });

  it('estimateCurtainSupports arredonda para cima', () => {
    assert.equal(estimateCurtainSupports(1200, 600), 3); // ceil(2)+1
    assert.equal(estimateCurtainSupports(1201, 600), 4); // ceil(2.001)+1
    assert.equal(estimateCurtainSupports(null), null);
    assert.equal(CURTAIN_SUPPORT_SPACING_MM, 600);
  });
});

describe('settings — materialThicknessMm / edgeBandMm / clearanceMm', () => {
  it('createProjectSettings normaliza campos ausentes (sem schema bump)', () => {
    const s = createProjectSettings({});
    assert.equal(s.materialThicknessMm, 18);
    assert.equal(s.edgeBandMm, 0.4);
    assert.equal(s.clearanceMm, 0);
  });

  it('createProjectSettings ignora negativos e usa default', () => {
    const s = createProjectSettings({
      materialThicknessMm: -1,
      edgeBandMm: -0.5,
      clearanceMm: -2,
    });
    assert.equal(s.materialThicknessMm, 18);
    assert.equal(s.edgeBandMm, 0.4);
    assert.equal(s.clearanceMm, 0);
  });

  it('validateProjectSettings rejeita negativos', () => {
    const errs = validateProjectSettings({
      materialThicknessMm: -1,
      edgeBandMm: -0.4,
      clearanceMm: -3,
    });
    assert.ok(errs.some((e) => /Espessura de material/i.test(e)));
    assert.ok(errs.some((e) => /fita de borda/i.test(e)));
    assert.ok(errs.some((e) => /Folga global/i.test(e)));
  });
});

describe('export — cutlist / install / relatório ilustrado', () => {
  it('exportCutListText e exportInstallSheetsText geram texto pt-BR', () => {
    let session = sessionWithMeasures({
      w: mkMeasure('w', 2000),
      h: mkMeasure('h', 2100),
      d: mkMeasure('d', 600),
    });
    const z = createPlanningZone({
      id: 'zone_export',
      kind: 'cabinet',
      label: 'Exportável',
      widthIds: ['w'],
      heightIds: ['h'],
      depthIds: ['d'],
    });
    session = { ...session, planningZones: [z] };
    const cut = exportCutListText(session);
    assert.match(cut, /Lista de corte/i);
    assert.match(cut, /Exportável/);
    const install = exportInstallSheetsText(session);
    assert.match(install, /Fichas de instalação/i);
    assert.match(install, /Exportável/);
  });

  it('relatório ilustrado: cut list / install só com opt-in', () => {
    let session = sessionWithMeasures({
      w: mkMeasure('w', 2000),
      h: mkMeasure('h', 2100),
      d: mkMeasure('d', 600),
    });
    session = {
      ...session,
      planningZones: [
        createPlanningZone({
          kind: 'cabinet',
          label: 'Opt-in zona',
          widthIds: ['w'],
          heightIds: ['h'],
          depthIds: ['d'],
        }),
      ],
    };
    const steps = getMeasureSteps(session.surveyScope);
    const htmlOff = buildIllustratedReportHtml(session, steps, {
      includeCutList: false,
      includeInstallSheets: false,
    });
    assert.ok(!htmlOff.includes('<h2>Lista de corte</h2>'));
    assert.ok(!htmlOff.includes('<h2>Fichas de instalação</h2>'));

    const htmlOn = buildIllustratedReportHtml(session, steps, {
      includeCutList: true,
      includeInstallSheets: true,
    });
    assert.ok(htmlOn.includes('<h2>Lista de corte</h2>'));
    assert.ok(htmlOn.includes('<h2>Fichas de instalação</h2>'));
    assert.ok(htmlOn.includes('Opt-in zona'));
  });
});
