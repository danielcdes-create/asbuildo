/**
 * F4 — Zonas de projeto (planningZones).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CLEARANCES,
  WIDTH_SPREAD_WARN_MM,
  createPlanningZone,
  normalizePlanningZones,
  computeZoneFit,
  formatZoneReport,
  unionPlanningZones,
  stripOrphanZoneMeasureRefs,
} from '../js/domain/planningZones.js';
import {
  SESSION_SCHEMA_VERSION,
  createSession,
  migrateSessionSchema,
  hydrateSession,
} from '../js/domain/session.js';
import { mergeSessionBodies } from '../js/domain/sessionMerge.js';
import { auditAndRepairSession } from '../js/domain/audit.js';
import {
  exportHumanReport,
  exportCadBimJson,
  buildIllustratedReportHtml,
} from '../js/domain/export.js';
import { getMeasureSteps } from '../js/domain/guide.js';
import { createSurveyScope } from '../js/domain/profiles.js';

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

function sessionWithMeasures(measures, extras = {}) {
  const s = createSession();
  return {
    ...s,
    measures,
    surveyScope: createSurveyScope('complete'),
    ...extras,
  };
}

describe('planningZones — create / normalize / union', () => {
  it('DEFAULT_CLEARANCES cobre cabinet/curtain/ceiling/generic', () => {
    for (const k of ['cabinet', 'curtain', 'ceiling', 'generic']) {
      assert.ok(DEFAULT_CLEARANCES[k]);
      assert.equal(typeof DEFAULT_CLEARANCES[k].sideMm, 'number');
      assert.equal(typeof DEFAULT_CLEARANCES[k].topMm, 'number');
      assert.equal(typeof DEFAULT_CLEARANCES[k].backMm, 'number');
    }
  });

  it('createPlanningZone gera id e clearances por kind', () => {
    const z = createPlanningZone({ kind: 'cabinet', label: 'Armário da suíte' });
    assert.match(z.id, /^zone_/);
    assert.equal(z.kind, 'cabinet');
    assert.equal(z.label, 'Armário da suíte');
    assert.equal(z.clearances.sideMm, DEFAULT_CLEARANCES.cabinet.sideMm);
    assert.deepEqual(z.widthIds, []);
  });

  it('normalizePlanningZones dedupe por id e rejeita lixo não-objeto', () => {
    const a = createPlanningZone({ id: 'zone_a', label: 'A' });
    const b = createPlanningZone({ id: 'zone_a', label: 'A2' });
    const c = createPlanningZone({ id: 'zone_c', label: 'C' });
    const out = normalizePlanningZones([null, a, 'x', b, c, 42, undefined]);
    assert.equal(out.length, 2);
    assert.equal(out[0].id, 'zone_a');
    assert.equal(out[0].label, 'A'); // primeiro id vence
    assert.equal(out[1].id, 'zone_c');
  });

  it('unionPlanningZones por id; updatedAt mais recente vence', () => {
    const older = createPlanningZone({
      id: 'zone_1',
      label: 'velho',
      updatedAt: '2020-01-01T00:00:00.000Z',
    });
    const newer = createPlanningZone({
      id: 'zone_1',
      label: 'novo',
      updatedAt: '2024-06-01T00:00:00.000Z',
    });
    const other = createPlanningZone({ id: 'zone_2', label: 'B' });
    const u = unionPlanningZones([older], [newer, other]);
    assert.equal(u.length, 2);
    const z1 = u.find((z) => z.id === 'zone_1');
    assert.equal(z1?.label, 'novo');
  });

  it('folgas negativas são zeradas e geram aviso no fit', () => {
    const z = createPlanningZone({
      kind: 'cabinet',
      clearances: { sideMm: -3, topMm: 10, backMm: 5 },
      widthIds: ['wall_1_length'],
    });
    assert.equal(z.clearances.sideMm, 0);
    const session = sessionWithMeasures({
      wall_1_length: mkMeasure('wall_1_length', 2000),
    });
    // createPlanningZone já normaliza para 0; recolocamos raw negativo no clearances
    // para o aviso de computeZoneFit
    const fit = computeZoneFit(session, {
      ...z,
      clearances: { sideMm: -3, topMm: 10, backMm: 5 },
    });
    assert.ok(fit.warnings.some((w) => w.code === 'negative_clearance'));
  });
});

describe('computeZoneFit — regras de cálculo', () => {
  it('largura controlante é o mínimo (safeMm), não a média', () => {
    const session = sessionWithMeasures({
      wall_1_length: mkMeasure('wall_1_length', 2410),
      wall_2_length: mkMeasure('wall_2_length', 2395),
      wall_3_length: mkMeasure('wall_3_length', 2400),
    });
    // force different safe vs asBuilt to prove safeMm wins
    session.measures.wall_1_length = mkMeasure('wall_1_length', 2410, {
      reading2: 2420,
      reading3: 2430,
      maxMm: 2430,
      asBuiltMm: 2420,
      safeMm: 2410,
      meanMm: 2420,
      medianMm: 2420,
      finalMm: 2420,
      spreadMm: 20,
    });
    session.measures.wall_2_length = mkMeasure('wall_2_length', 2395, {
      reading2: 2405,
      reading3: 2415,
      maxMm: 2415,
      asBuiltMm: 2405,
      safeMm: 2395,
      meanMm: 2405,
      medianMm: 2405,
      finalMm: 2405,
      spreadMm: 20,
    });
    const z = createPlanningZone({
      kind: 'cabinet',
      label: 'Armário da suíte',
      widthIds: ['wall_1_length', 'wall_2_length', 'wall_3_length'],
    });
    const fit = computeZoneFit(session, z);
    assert.equal(fit.controllingWidthMm, 2395);
    assert.notEqual(fit.controllingWidthMm, 2405); // não é média nem asBuilt
  });

  it('safeMm de recolecta não controla a zona', () => {
    const session = sessionWithMeasures({
      wall_1_length: mkMeasure('wall_1_length', 2400),
      wall_2_length: mkMeasure('wall_2_length', 2550, {
        asBuiltMm: null,
        safeMm: 2550,
        needsRecollect: true,
        status: 'recollect',
      }),
    });
    const z = createPlanningZone({
      kind: 'cabinet',
      widthIds: ['wall_1_length', 'wall_2_length'],
    });
    const fit = computeZoneFit(session, z);
    assert.equal(fit.controllingWidthMm, 2400);
  });

  it('spread acima do limiar gera aviso de arremate', () => {
    const session = sessionWithMeasures({
      a: mkMeasure('a', 2000),
      b: mkMeasure('b', 2015), // spread 15 > 10
    });
    const z = createPlanningZone({ kind: 'cabinet', widthIds: ['a', 'b'] });
    const fit = computeZoneFit(session, z);
    assert.equal(fit.widthSpreadMm, 15);
    assert.ok(fit.widthSpreadMm > WIDTH_SPREAD_WARN_MM);
    const w = fit.warnings.find((x) => x.code === 'walls_not_parallel');
    assert.ok(w);
    assert.match(w.message, /arremate/i);
  });

  it('prumo desconta proporcionalmente à altura da peça', () => {
    // Δx=10 mm em H=2500 mm; peça 2000 mm → plumbLoss = 10 * (2000/2500) = 8
    const session = sessionWithMeasures({
      wall_1_length: mkMeasure('wall_1_length', 2000),
      wall_plumb_1_delta_x: mkMeasure('wall_plumb_1_delta_x', 10),
      wall_plumb_1_height: mkMeasure('wall_plumb_1_height', 2500),
      cab_h: mkMeasure('cab_h', 2000),
    });
    const z = createPlanningZone({
      kind: 'cabinet',
      widthIds: ['wall_1_length'],
      heightIds: ['cab_h'],
      plumbRef: 'wall_plumb_1',
    });
    const fit = computeZoneFit(session, z);
    assert.equal(fit.plumbLossMm, 8);
    // recommended.width = 2000 - 2*5 - 8 = 1982
    assert.equal(fit.recommended.widthMm, 2000 - 2 * DEFAULT_CLEARANCES.cabinet.sideMm - 8);
  });

  it('desnível vira calço (floorShimMm)', () => {
    const session = sessionWithMeasures({
      cab_h: mkMeasure('cab_h', 2200),
      floor_level_1_h1: mkMeasure('floor_level_1_h1', 0),
      floor_level_1_h2: mkMeasure('floor_level_1_h2', 12),
      floor_level_1_L: mkMeasure('floor_level_1_L', 3000),
    });
    const z = createPlanningZone({
      kind: 'cabinet',
      heightIds: ['cab_h'],
      floorPairRef: 'floor_level_1',
    });
    const fit = computeZoneFit(session, z);
    assert.equal(fit.floorShimMm, 12);
    assert.equal(fit.recommended.heightMm, 2200 - DEFAULT_CLEARANCES.cabinet.topMm - 12);
  });

  it('zona sem nenhuma medida associada não lança e devolve null em tudo', () => {
    const session = sessionWithMeasures({});
    const z = createPlanningZone({ kind: 'generic', label: 'Vazia' });
    const fit = computeZoneFit(session, z);
    assert.equal(fit.controllingWidthMm, null);
    assert.equal(fit.controllingHeightMm, null);
    assert.equal(fit.controllingDepthMm, null);
    assert.equal(fit.widthSpreadMm, null);
    assert.equal(fit.plumbLossMm, null);
    assert.equal(fit.floorShimMm, null);
    assert.ok(fit.warnings.some((w) => w.code === 'zone_empty'));
  });

  it('N/A em toda a largura ⇒ controllingWidthMm null e aviso sem dado', () => {
    const session = sessionWithMeasures({
      wall_1_length: mkMeasure('wall_1_length', 0, {
        asBuiltMm: null,
        safeMm: null,
        notApplicable: true,
        status: 'absent',
      }),
    });
    const z = createPlanningZone({ kind: 'cabinet', widthIds: ['wall_1_length'] });
    const fit = computeZoneFit(session, z);
    assert.equal(fit.controllingWidthMm, null);
    assert.ok(fit.warnings.some((w) => w.code === 'no_width_data'));
  });

  it('obstáculo fora da faixa não gera aviso obstacle_in_zone', () => {
    const session = sessionWithMeasures({
      wall_1_length: mkMeasure('wall_1_length', 2000),
      cab_h: mkMeasure('cab_h', 800),
      outlet_1_height: mkMeasure('outlet_1_height', 2500), // bem acima da zona
    });
    const z = createPlanningZone({
      kind: 'cabinet',
      widthIds: ['wall_1_length'],
      heightIds: ['cab_h'],
      obstacleIds: ['outlet_1_height'],
    });
    const fit = computeZoneFit(session, z);
    assert.ok(!fit.warnings.some((w) => w.code === 'obstacle_in_zone'));
  });

  it('obstáculo dentro da faixa gera aviso', () => {
    const session = sessionWithMeasures({
      wall_1_length: mkMeasure('wall_1_length', 2000),
      cab_h: mkMeasure('cab_h', 2200),
      outlet_1_height: mkMeasure('outlet_1_height', 1150),
    });
    const z = createPlanningZone({
      kind: 'cabinet',
      widthIds: ['wall_1_length'],
      heightIds: ['cab_h'],
      obstacleIds: ['outlet_1_height'],
    });
    const fit = computeZoneFit(session, z);
    assert.ok(fit.warnings.some((w) => w.code === 'obstacle_in_zone'));
  });

  it('formatZoneReport em pt-BR com fmt injetado', () => {
    const session = sessionWithMeasures({
      wall_1_length: mkMeasure('wall_1_length', 2000),
    });
    const z = createPlanningZone({
      kind: 'cabinet',
      label: 'Armário da suíte',
      widthIds: ['wall_1_length'],
    });
    const fit = computeZoneFit(session, z);
    const txt = formatZoneReport(z, fit, (mm) => `${mm} mm`);
    assert.match(txt, /Armário da suíte/);
    assert.match(txt, /Largura controlante/);
    assert.match(txt, /2000 mm/);
  });
});

describe('schema v3 + audit + merge', () => {
  it('createSession seed planningZones: []', () => {
    const s = createSession();
    assert.deepEqual(s.planningZones, []);
    assert.equal(s.sessionSchemaVersion, SESSION_SCHEMA_VERSION);
  });

  it('migrateSessionSchema v2→v3 acrescenta planningZones; idempotente', () => {
    const raw = {
      id: 'sess_v2',
      sessionSchemaVersion: 2,
      measures: {},
      slopes: [],
    };
    const first = migrateSessionSchema(raw);
    assert.equal(first.to, SESSION_SCHEMA_VERSION);
    assert.ok(Array.isArray(first.session.planningZones));
    assert.ok(first.findings.some((f) => f.code === 'schema_migrated_v3'));
    const second = migrateSessionSchema(first.session);
    assert.equal(second.from, SESSION_SCHEMA_VERSION);
    assert.equal(second.to, SESSION_SCHEMA_VERSION);
    assert.ok(!second.findings.some((f) => f.code === 'schema_migrated_v3'));
    assert.deepEqual(second.session.planningZones, first.session.planningZones);
  });

  it('hydrateSession normaliza planningZones', () => {
    const z = createPlanningZone({ id: 'zone_h', label: 'X', kind: 'cabinet' });
    const s = hydrateSession({
      id: 'sess_h',
      basicDescription: 'Suíte',
      planningZones: [z, null, { id: 'zone_h', label: 'dup' }],
      measures: {},
    });
    assert.equal(s.sessionSchemaVersion, SESSION_SCHEMA_VERSION);
    assert.equal(s.planningZones.length, 1);
    assert.equal(s.planningZones[0].id, 'zone_h');
  });

  it('audit zone_orphan_measure remove ref fora do escopo e mantém zona', () => {
    const z = createPlanningZone({
      id: 'zone_o',
      label: 'Com órfã',
      widthIds: ['wall_1_length', 'ghost_measure_xyz'],
      heightIds: ['missing_h'],
    });
    const s = sessionWithMeasures(
      {
        wall_1_length: mkMeasure('wall_1_length', 2000),
      },
      { planningZones: [z] }
    );
    // scope sem wall module? wall is core — ghost_measure_xyz doesn't exist
    const audited = auditAndRepairSession(s, { autoFix: true });
    assert.ok(audited.findings.some((f) => f.code === 'zone_orphan_measure' && f.fixed));
    const zones = audited.session.planningZones;
    assert.equal(zones.length, 1);
    assert.deepEqual(zones[0].widthIds, ['wall_1_length']);
    assert.deepEqual(zones[0].heightIds, []);
  });

  it('stripOrphanZoneMeasureRefs isola a lógica de limpeza', () => {
    const z = createPlanningZone({
      id: 'zone_s',
      widthIds: ['exists', 'nope'],
    });
    const session = sessionWithMeasures({ exists: mkMeasure('exists', 100) });
    const { zones, findings } = stripOrphanZoneMeasureRefs([z], session, { autoFix: true });
    assert.equal(findings.length, 1);
    assert.equal(findings[0].code, 'zone_orphan_measure');
    assert.deepEqual(zones[0].widthIds, ['exists']);
  });

  it('mergeSessionBodies une planningZones por id', () => {
    const z1 = createPlanningZone({
      id: 'zone_m',
      label: 'base',
      updatedAt: '2020-01-01T00:00:00.000Z',
    });
    const z1b = createPlanningZone({
      id: 'zone_m',
      label: 'other',
      updatedAt: '2025-01-01T00:00:00.000Z',
    });
    const z2 = createPlanningZone({ id: 'zone_only_other', label: 'B' });
    const base = { ...createSession(), planningZones: [z1] };
    const other = { ...createSession(), id: base.id, planningZones: [z1b, z2] };
    const merged = mergeSessionBodies(base, other);
    const ids = merged.session.planningZones.map((z) => z.id).sort();
    assert.deepEqual(ids, ['zone_m', 'zone_only_other'].sort());
    const zm = merged.session.planningZones.find((z) => z.id === 'zone_m');
    assert.equal(zm?.label, 'other');
  });
});

describe('export — zonas de projeto', () => {
  it('relatório humano e JSON CAD incluem zonas; ilustrado tem seção', () => {
    const session = sessionWithMeasures({
      wall_1_length: mkMeasure('wall_1_length', 2410),
    });
    const z = createPlanningZone({
      kind: 'cabinet',
      label: 'Armário da suíte',
      widthIds: ['wall_1_length'],
    });
    session.planningZones = [z];
    const steps = getMeasureSteps();
    const human = exportHumanReport(session, steps);
    assert.match(human, /Zonas de projeto/);
    assert.match(human, /Armário da suíte/);
    const json = exportCadBimJson(session, steps);
    assert.ok(Array.isArray(json.planning_zones));
    assert.equal(json.planning_zones[0].label, 'Armário da suíte');
    assert.equal(json.planning_zones[0].fit.controlling_width_mm, 2410);
    const html = buildIllustratedReportHtml(session, steps, { includePhoto: false });
    assert.match(html, /Zonas de projeto/);
    assert.match(html, /Armário da suíte/);
  });

  it('AUD-07: removePlanningZone persiste após saveSessionToLibrary e preserva adição simultânea com ID distinto', async () => {
    const { removePlanningZone } = await import('../js/domain/planningZones.js');
    const { saveSessionToLibrary, loadSessionById } =
      await import('../js/domain/sessionLibrary.js');
    const { reconcileSessionRevision } = await import('../js/domain/sessionReconciliation.js');
    const map = new Map();
    const store = /** @type {any} */ ({
      get length() {
        return map.size;
      },
      key: (i) => [...map.keys()][i] ?? null,
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(String(k), String(v)),
      removeItem: (k) => map.delete(String(k)),
    });

    const z1 = createPlanningZone({ id: 'zone_del_1', kind: 'cabinet', label: 'Armário 1' });
    const initial = sessionWithMeasures(
      { wall_1_length: mkMeasure('wall_1_length', 2400) },
      { basicDescription: 'Quarto AUD-07', planningZones: [z1] }
    );
    const saved1 = saveSessionToLibrary(initial, store);
    assert.equal(saved1.ok, true);
    assert.equal(loadSessionById(initial.id, store).planningZones.length, 1);

    // Remover em uma única aba e salvar novamente: não pode reaparecer!
    const afterDelete = removePlanningZone(saved1.session, 'zone_del_1');
    assert.equal(afterDelete.planningZones.length, 0);
    const saved2 = saveSessionToLibrary(afterDelete, store);
    assert.equal(saved2.ok, true);
    assert.equal(loadSessionById(initial.id, store).planningZones.length, 0);

    // Outra aba adicionou simultaneamente uma zona com ID distinto (zone_add_2)
    const z2 = createPlanningZone({ id: 'zone_add_2', kind: 'curtain', label: 'Cortineiro' });
    const concurrentOther = {
      ...saved1.session,
      planningZones: [...saved1.session.planningZones, z2],
    };
    const reconciled = reconcileSessionRevision(saved1.session, afterDelete, concurrentOther);
    assert.deepEqual(
      reconciled.planningZones.map((z) => z.id),
      ['zone_add_2']
    );
  });
});
