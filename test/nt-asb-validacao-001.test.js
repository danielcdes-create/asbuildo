/**
 * NT-ASB-VALIDACAO-001 T01–T20 — chama funções de domínio enviadas, sem reimplementar.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  hydrateSession,
  createSession,
  recordTripleMeasure,
  acceptSpreadMeasure,
  setSurveyModule,
} from '../js/domain/session.js';
import { applyAnalysisToSession } from '../js/domain/aiScope.js';
import { exportCadBimJson, exportHumanReport } from '../js/domain/export.js';
import { stepsForSession } from '../js/app/sessionHelpers.js';
import { parseUserLinear } from '../js/domain/units.js';
import {
  incrementSurveyRevision,
  patchSurveyDocument,
  buildTradeCompleteness,
} from '../js/domain/surveyDocument.js';
import { createReviewUi } from '../js/app/shell/reviewUi.js';
import {
  evaluateSession,
  evaluateRepeatRule,
  evaluateRectangleDiagonalHypothesis,
  evaluateQuadrilateralConsistency,
  evaluatePlumbContext,
  intersectAxisIntervals,
  evaluateAlignedEnvelope,
  evaluateInterference,
  reportedQuantities,
  conservativeReferenceMm,
  canApproveTechnicalReview,
  approveTechnicalReview,
  applyAiWithoutTouchingObservations,
  mergeEditConflictExplicit,
  evaluateUncertainty,
  DIAGNOSTIC_MAP,
  LEGACY_REPEAT_CRITERION_MM,
  publishedFinishedHeightMm,
  projectDerivationStatus,
} from '../js/domain/validationEngine.js';

function reviewHarness(session) {
  const classSet = new Set();
  const wrap = {
    classList: {
      toggle(name, on) {
        if (on) classSet.add(name);
        else classSet.delete(name);
      },
      contains(name) {
        return classSet.has(name);
      },
    },
  };
  const summary = { textContent: '' };
  const list = { innerHTML: '', querySelectorAll: () => [] };
  const $ = (id) => {
    if (id === 'trade-completeness-summary') return summary;
    if (id === 'trade-completeness-list') return list;
    if (id === 'trade-completeness') return wrap;
    return null;
  };
  let current = session;
  const store = {
    subscribe() {},
    getState: () => ({ session: current }),
    setState(patch) {
      if (patch && patch.session) current = patch.session;
    },
  };
  const api = {
    $,
    store,
    getSession: () => current,
    escapeHtml: (s) => String(s ?? ''),
    fmt: (n) => String(n),
    persist() {},
    updateAppChrome() {},
    syncEnsure: () => current,
    guide: { openGuideAtStepId: () => ({ ok: true }) },
    setStageVisibility() {},
    prepareLeaveMeasure: () => ({ blocked: false }),
  };
  return { ui: createReviewUi(api), wrap, getSession: () => current, summary };
}

const FIXTURE = JSON.parse(
  readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), 'fixtures/nt-asb-2304-synthetic.json'),
    'utf8'
  )
);

function load2304() {
  assert.match(FIXTURE._fixture, /SYNTHETIC/);
  const originalWidth = JSON.parse(JSON.stringify(FIXTURE.measures['target_nicho_2304_width_2']));
  const session = hydrateSession(FIXTURE);
  return { session, originalWidth, fixture: FIXTURE };
}

function syntheticRepeat(session, id, a, b, c) {
  return recordTripleMeasure(session, id, a, b, c, '', undefined, {
    instrument: 'd9',
  }).session;
}

describe('NT-ASB-VALIDACAO-001 T01–T20', () => {
  it('T01: import 2304 preserves summaries; evaluation does not auto-approve', () => {
    const { session, originalWidth } = load2304();
    const stored = session.measures['target_nicho_2304::width_2'];
    assert.equal(stored.asBuiltMm, originalWidth.asBuiltMm);
    assert.equal(stored.meanMm, originalWidth.meanMm);
    assert.equal(stored.reading1, null);
    assert.equal(stored.reading2, null);
    assert.equal(stored.reading3, null);
    const ev = evaluateSession(session);
    assert.equal(ev.process.technicallyVerified, false);
    assert.equal(ev.process.fabricationReady, false);
    assert.equal(ev.publication.verified, false);
    assert.notEqual(ev.process.technicalReview, 'approved_for_declared_purpose');
    assert.equal(canApproveTechnicalReview(session).ok, false);
    for (const id of Object.keys(DIAGNOSTIC_MAP)) {
      assert.ok(
        ['entrada', 'armazenamento', 'configuração', 'cálculo', 'relatório'].some((c) =>
          DIAGNOSTIC_MAP[id].causeClass.includes(c)
        )
      );
    }
  });

  it('T02: amplitudes 6/11/9 stay fail after exception; amplitude unchanged', () => {
    let s = createSession({ settings: { toleranceMm: 5 } });
    s = syntheticRepeat(s, 'outlet_1_height', 1100, 1100, 1106);
    const before = s.measures.outlet_1_height;
    assert.equal(before.spreadMm, 6);
    assert.equal(evaluateRepeatRule(before).status, 'fail');
    const accepted = acceptSpreadMeasure(s, 'outlet_1_height', {
      reason: 'obra irregular neste ponto',
      responsible: 'danie',
      purpose: 'continuar_coleta',
      remainingRestriction: 'não fabricar sem recoleta',
    });
    assert.equal(accepted.ok, true);
    const e = accepted.session.measures.outlet_1_height;
    assert.equal(e.spreadMm, 6);
    assert.deepEqual([e.reading1, e.reading2, e.reading3], [1100, 1100, 1106]);
    assert.equal(evaluateRepeatRule(e).status, 'fail');
    assert.equal(e.spreadException.ruleStatus, 'fail');
    assert.notEqual(e.spreadException.ruleStatus, 'pass');
    assert.equal(e.spreadAccepted, true);
    const s11 = syntheticRepeat(
      createSession({ settings: { toleranceMm: 5 } }),
      'outlet_1_height',
      1000,
      1000,
      1011
    );
    assert.equal(s11.measures.outlet_1_height.spreadMm, 11);
    const s9 = syntheticRepeat(
      createSession({ settings: { toleranceMm: 5 } }),
      'outlet_1_height',
      1000,
      1000,
      1009
    );
    assert.equal(s9.measures.outlet_1_height.spreadMm, 9);
    assert.equal(LEGACY_REPEAT_CRITERION_MM, 5);
  });

  it('T03: baixo/meio/alto are distinct positions', () => {
    let s = createSession();
    s = {
      ...s,
      ...hydrateSession({
        ...s,
        activeProjectId: 'nicho_2304',
        surveyProjects: [
          ...(s.surveyProjects || []),
          { id: 'nicho_2304', name: 'Nicho', kind: 'niche', ceiling: 'none' },
        ],
      }),
    };
    s = hydrateSession({
      ...createSession(),
      activeProjectId: 'nicho_2304',
      surveyProjects: [
        { id: 'whole', name: 'Levantamento completo', kind: 'room' },
        { id: 'nicho_2304', name: 'Nicho', kind: 'niche', ceiling: 'none' },
      ],
    });
    s = recordTripleMeasure(s, 'target_nicho_2304_width_1', 2160, 2161, 2160).session;
    s = recordTripleMeasure(s, 'target_nicho_2304_width_2', 2155, 2156, 2155).session;
    s = recordTripleMeasure(s, 'target_nicho_2304_width_3', 2148, 2149, 2148).session;
    const low = evaluateRepeatRule(s.measures.target_nicho_2304_width_1);
    const mid = evaluateRepeatRule(s.measures.target_nicho_2304_width_2);
    const high = evaluateRepeatRule(s.measures.target_nicho_2304_width_3);
    assert.equal(s.measures.target_nicho_2304_width_1.spreadMm, 1);
    assert.equal(s.measures.target_nicho_2304_width_2.spreadMm, 1);
    assert.notEqual(
      s.measures.target_nicho_2304_width_1.asBuiltMm,
      s.measures.target_nicho_2304_width_3.asBuiltMm
    );
    assert.equal(low.status, 'pass');
    assert.equal(mid.status, 'pass');
    assert.equal(high.status, 'pass');
  });

  it('T04: adopted 2160 vs mean 2158.7 is not an error', () => {
    const { session } = load2304();
    const m = session.measures['target_nicho_2304::width_2'];
    assert.equal(m.asBuiltMm, 2160);
    assert.equal(m.meanMm, 2158.7);
    const ev = evaluateSession(session);
    const adoption = ev.rules.find((r) => r.ruleId === 'adoption_provenance');
    assert.ok(adoption);
    assert.equal(adoption.status, 'insufficient_data');
    assert.notEqual(adoption.status, 'fail');
    assert.match(adoption.message, /não é erro/i);
  });

  it('T05: baseboard conservative occupancy is max 11 mm, not min 9', () => {
    const { session } = load2304();
    const m = session.measures['target_nicho_2304::baseboard_depth'];
    const cons = conservativeReferenceMm(m, 'obstacle_extent');
    assert.equal(cons.kind, 'max_observed');
    assert.equal(cons.valueMm, 11);
    assert.notEqual(cons.valueMm, 9);
    const report = exportHumanReport(session, stepsForSession(session));
    assert.match(report, /máximo observado 11/);
    assert.doesNotMatch(report, /conservadora de ocupação = máximo observado 9/);
  });

  it('T06: rectangle hypothesis + insufficient_data without points/plane', () => {
    const r = evaluateRectangleDiagonalHypothesis({
      widthMm: 2160,
      heightMm: 2610,
      d1Mm: 3311,
      d2Mm: 3301,
      pointsConfirmed: false,
      planeConfirmed: false,
    });
    assert.equal(r.hypothesis, 'rectangle');
    assert.equal(r.status, 'insufficient_data');
    assert.ok(Math.abs(r.deltas.rectangleHypotenuseMm - Math.sqrt(2160 ** 2 + 2610 ** 2)) < 1e-6);
    const { session } = load2304();
    const ev = evaluateSession(session);
    const hyp = ev.rules.find((x) => x.ruleId === 'rectangle_diagonal_hypothesis');
    assert.equal(hyp.status, 'insufficient_data');
  });

  it('T07: consistent irregular quadrilateral is not rejected for not being a rectangle', () => {
    const r = evaluateQuadrilateralConsistency({
      sidesMm: [2160, 2610, 2140, 2590],
      diagonalsMm: [3311, 3301],
    });
    assert.equal(r.status, 'pass');
    assert.equal(r.isRectangleHypothesis, false);
    assert.match(r.message, /não rejeitado por não ser retângulo/i);
  });

  it('T08: plumb 45 mm without direction/base keeps value; dependents pending', () => {
    const { session } = load2304();
    const r = evaluatePlumbContext(session.measures['target_nicho_2304::plumb'], {
      session,
      measureId: 'target_nicho_2304::plumb',
    });
    assert.equal(r.recordedMm, 45);
    assert.equal(r.dependentsPending, true);
    assert.equal(r.subtractedFromWidthMm, null);
    assert.equal(r.status, 'insufficient_data');
    assert.equal(r.baseHeightMm, null);
    assert.notEqual(r.baseHeightMm, 2610);
    const json = exportCadBimJson(session, stepsForSession(session));
    const plumbRule = json.validation.rules.find((row) => row.ruleId === 'plumb_context');
    assert.equal(plumbRule.baseHeightMm, null);
    assert.notEqual(plumbRule.baseHeightMm, 2610);
  });

  it('T09: intersection of [0,2160] [20,2180] [45,2205] is 2115 mm', () => {
    const intervals = [
      [0, 2160],
      [20, 2180],
      [45, 2205],
    ];
    const hit = intersectAxisIntervals(intervals);
    assert.equal(hit.widthMm, 2115);
    assert.deepEqual([hit.start, hit.end], [45, 2160]);
    const env = evaluateAlignedEnvelope(intervals);
    assert.equal(env.minWidthMm, 2160);
    assert.equal(env.alignedEnvelopeMm, 2115);
    assert.notEqual(env.alignedEnvelopeMm, 2160);
  });

  it('T10: confirmed pipe without dimensions is a pendency; no invented mm', () => {
    const { session } = load2304();
    const r = evaluateInterference(session.interferences[0]);
    assert.equal(r.pendingFit, true);
    assert.equal(r.inventedFromSketch, false);
    assert.equal(r.status, 'insufficient_data');
    const ev = evaluateSession(session);
    assert.ok(ev.pendencies.some((p) => /interferência/i.test(p.message)));
  });

  it('T11: nicho does not report fridge/stove/sink as existing', () => {
    const { session } = load2304();
    const q = reportedQuantities(session);
    assert.equal(q.fridge.confirmed, 0);
    assert.equal(q.stove.confirmed, 0);
    assert.equal(q.sink.confirmed, 0);
    const report = exportHumanReport(session, stepsForSession(session));
    assert.match(report, /gelad=0/);
    assert.match(report, /fogão=0/);
    assert.match(report, /cubas=0/);
    const json = exportCadBimJson(session, stepsForSession(session));
    assert.equal(json.validation.quantities_confirmed.fridge, 0);
    assert.equal(json.validation.quantities_confirmed.stove, 0);
    assert.equal(json.validation.quantities_confirmed.sink, 0);
  });

  it('T12: existing diagonals remain visible with module off', () => {
    const { session } = load2304();
    const off = setSurveyModule(session, 'wall_plumb', false);
    const report = exportHumanReport(off, stepsForSession(off));
    assert.match(report, /3\.?311/);
    assert.match(report, /3\.?301/);
    assert.match(report, /verificação incompleta|hipótese retangular|Diagonal/);
    assert.doesNotMatch(report, /nenhuma diagonal registrada/);
  });

  it('T13: pt-BR conversion and 0.4 mm round-trip', () => {
    const a = parseUserLinear('2.162 mm', { defaultUnit: 'mm', locale: 'pt-BR' });
    assert.equal(a.ok, true);
    assert.equal(a.mm, 2162);
    const b = parseUserLinear('2,162 m', { defaultUnit: 'mm', locale: 'pt-BR' });
    assert.equal(b.ok, true);
    assert.equal(b.mm, 2162);
    const c = parseUserLinear('0,4 mm', { defaultUnit: 'mm', locale: 'pt-BR' });
    assert.equal(c.ok, true);
    assert.equal(c.mm, 0.4);
    let s = recordTripleMeasure(
      createSession(),
      'outlet_1_height',
      '0,4 mm',
      '0,4 mm',
      '0,4 mm'
    ).session;
    s = hydrateSession(s);
    assert.equal(s.measures.outlet_1_height.reading1, 0.4);
    assert.equal(s.measures.outlet_1_height.asBuiltMm, 0.4);
  });

  it('T14: 80 mm floor thickness is not subtracted from finished-floor heights', () => {
    const { session } = load2304();
    const published = publishedFinishedHeightMm(2610, session);
    assert.equal(published, 2610);
    assert.notEqual(published, 2530);
    const report = exportHumanReport(session, stepsForSession(session));
    assert.match(report, /não descontada/);
  });

  it('T15: chapa 118 and folga 0 are not silently rewritten', () => {
    const { session } = load2304();
    const d = projectDerivationStatus(session);
    assert.equal(d.materialThicknessMm, 118);
    assert.equal(d.thicknessRewrittenToDefault, false);
    assert.equal(d.thicknessNeedsReview, true);
    assert.equal(d.clearanceDefined, true);
    assert.equal(d.clearanceMm, 0);
    const report = exportHumanReport(session, stepsForSession(session));
    assert.match(report, /Chapa: 118/);
    assert.doesNotMatch(report, /Chapa: 18 mm/);
  });

  it('T16: three equal readings → amplitude 0 and incerteza não avaliada', () => {
    const s = recordTripleMeasure(createSession(), 'outlet_1_height', 1000, 1000, 1000).session;
    const u = evaluateUncertainty(s.measures.outlet_1_height);
    assert.equal(u.amplitudeMm, 0);
    assert.equal(u.uncertaintyStatus, 'not_evaluated');
    assert.equal(u.label, 'incerteza não avaliada');
    const report = exportHumanReport(s, [
      { id: 'outlet_1_height', kind: 'measure', title: 'Tomada 1' },
    ]);
    assert.match(report, /incerteza não avaliada/);
  });

  it('T17: datum/reading change after issued report creates new revision and keeps previous', () => {
    const { session } = load2304();
    const steps = stepsForSession(session);
    const harness = reviewHarness(session);
    harness.ui.onSurveyRevisionDom();
    const issued = harness.getSession();
    assert.ok(issued.frozenSnapshot?.reportText);
    assert.match(issued.frozenSnapshot.reportText, /2304/);
    assert.ok(issued.frozenSnapshot.json);
    const prevId = issued.frozenRevisionId;
    const prevReport = issued.frozenSnapshot.reportText;
    const patched = patchSurveyDocument(issued, {
      datum: { originNote: 'batente marcado após emissão' },
    });
    assert.equal(patched.frozenRevisionId, null);
    assert.equal(patched.documentStatus, 'draft');
    const kept = patched.documentRevisions.find((r) => r.id === prevId);
    assert.ok(kept);
    assert.equal(kept.snapshot.reportText, prevReport);
    const reissued = incrementSurveyRevision(session, {
      snapshot: { reportText: exportHumanReport(session, steps) },
    });
    const measured = recordTripleMeasure(
      reissued,
      'target_nicho_2304_width_1',
      2160,
      2160,
      2160
    ).session;
    assert.equal(measured.frozenRevisionId, null);
    assert.ok(measured.documentRevisions.some((r) => r.snapshot?.reportText));
  });

  it('T18: domain/API block equals UI block', () => {
    const { session } = load2304();
    const domain = canApproveTechnicalReview(session);
    const api = approveTechnicalReview(session, { purpose: 'fabricação' });
    const trade = buildTradeCompleteness(session, stepsForSession(session));
    assert.equal(domain.ok, false);
    assert.equal(api.ok, false);
    assert.equal(trade.planningReady, false);
    assert.equal(trade.items.find((it) => it.id === 'technical_review')?.ok, false);
    const harness = reviewHarness(session);
    harness.ui.renderTradeCompleteness();
    assert.equal(harness.wrap.classList.contains('complete'), false);
    assert.equal(domain.reason, api.reason);
    assert.equal(domain.reason, 'critical_pending');

    let spread = recordTripleMeasure(
      createSession({ settings: { toleranceMm: 5 } }),
      'outlet_1_height',
      1100,
      1130,
      1095
    ).session;
    spread = acceptSpreadMeasure(spread, 'outlet_1_height', {
      reason: 'obra irregular',
      responsible: 'danie',
      purpose: 'continuar_coleta',
      remainingRestriction: 'regra permanece fail',
    }).session;
    assert.equal(spread.measures.outlet_1_height.status, 'ok');
    assert.equal(evaluateRepeatRule(spread.measures.outlet_1_height).status, 'fail');
    assert.equal(canApproveTechnicalReview(spread).ok, false);
    assert.equal(
      buildTradeCompleteness(spread, [{ id: 'outlet_1_height', kind: 'measure', title: 'Tomada' }])
        .planningReady,
      false
    );
    const spreadUi = reviewHarness(spread);
    spreadUi.ui.renderTradeCompleteness();
    assert.equal(spreadUi.wrap.classList.contains('complete'), false);
  });

  it('T19: human report and JSON share revision, states, limitations', () => {
    const { session } = load2304();
    const steps = stepsForSession(session);
    const report = exportHumanReport(session, steps);
    const json = exportCadBimJson(session, steps);
    const ev = evaluateSession(session);
    assert.equal(json.validation.revision_id, ev.revisionId);
    assert.match(report, new RegExp(ev.revisionId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.equal(json.technically_verified, false);
    assert.equal(json.fabrication_ready, false);
    assert.match(report, /não implica verificado/);
    assert.match(report, /não apta para fabricação|não tecnicamente verificada/);
    assert.equal(json.validation.process.collection, ev.process.collection);
    assert.equal(json.validation.publication.verified, false);
    assert.ok(json.validation.pendencies.length > 0);
    assert.match(report, /Pendências de verificação/);
  });

  it('T20: AI failure and edit conflict preserve manual collection', () => {
    const { session } = load2304();
    const blocked = applyAiWithoutTouchingObservations(session, {
      overwriteObservations: true,
    });
    assert.equal(blocked.ok, false);
    const ok = applyAiWithoutTouchingObservations(session, { summary: 'sugestão' });
    assert.equal(ok.ok, true);
    assert.equal(ok.session.measures['target_nicho_2304::width_2'].asBuiltMm, 2160);
    const ai = applyAnalysisToSession(session, {
      summary: 'possível interferência',
      confidence: 0.2,
      elements: {},
      omitModules: [],
      suggestedProfileId: null,
    });
    assert.equal(ai.session.measures['target_nicho_2304::width_2'].asBuiltMm, 2160);
    const base = recordTripleMeasure(createSession(), 'outlet_1_height', 1000, 1000, 1000).session;
    const local = recordTripleMeasure(base, 'outlet_1_height', 1000, 1001, 1000).session;
    const remote = recordTripleMeasure(base, 'outlet_1_height', 1100, 1100, 1100).session;
    const merged = mergeEditConflictExplicit(base, local, remote);
    assert.equal(merged.explicit, true);
    assert.ok(Object.keys(merged.conflicts || {}).length > 0);
  });
});
