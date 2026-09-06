/**
 * Convergência auditoria × catálogo × export × coleta (reproduz o pré-fix).
 * Drive: auditAndRepairSession, listWallPlumbResults, exportHumanReport,
 * exportCadBimJson, getMeasureRole — APIs shipped.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSession,
  recordTripleMeasure,
  markMeasureLater,
  hydrateSession,
  setSurveyQuantity,
  setSurveyModule,
  exportSummaryText,
} from '../js/domain/session.js';
import { getMeasureSteps } from '../js/domain/guide.js';
import {
  auditAndRepairSession,
  listFloorLevelResults,
  listWallPlumbResults,
} from '../js/domain/audit.js';
import {
  exportCadBimJson,
  exportCadBimText,
  exportHumanReport,
  exportMeasuresCsv,
  buildIllustratedReportHtml,
} from '../js/domain/export.js';
import { getMeasureRole, formatLabeledMeasure } from '../js/domain/dimensions.js';
import { createProjectSettings } from '../js/domain/settings.js';
import { COUNTABLE_KINDS } from '../js/domain/profiles.js';
import { renderReviewStage } from '../js/ui/reviewView.js';

const FAKE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('audit later não vira recoleta no hydrate', () => {
  it('markMeasureLater com r1 leftover sobrevive a autoFix', () => {
    let s = createSession({ profileId: 'essential' });
    s = recordTripleMeasure(s, 'wall_1_length', 3200, 3201, 3199).session;
    s = markMeasureLater(s, 'wall_1_length', 'voltar depois do almoço');
    assert.equal(s.measures.wall_1_length.status, 'later');
    assert.equal(s.measures.wall_1_length.measureLater, true);
    assert.equal(s.measures.wall_1_length.asBuiltMm, null);
    assert.equal(s.measures.wall_1_length.reading1, 3200);

    const audited = auditAndRepairSession(s, { autoFix: true });
    const e = audited.session.measures.wall_1_length;
    assert.equal(e.status, 'later');
    assert.equal(e.measureLater, true);
    assert.equal(e.needsRecollect, false);
    assert.equal(e.reading1, 3200);
    assert.equal(e.asBuiltMm, null);

    const steps = getMeasureSteps(audited.session.surveyScope);
    const human = exportHumanReport(audited.session, steps);
    assert.match(human, /MEDIR DEPOIS/i);
    assert.doesNotMatch(human, /\[wall_1_length\].*RECOLETA NECESSÁRIA/);

    const cad = exportCadBimText(audited.session, steps);
    const wallCad = cad.split('\n').find((line) => line.includes('wall_1_length'));
    assert.ok(wallCad, cad.slice(0, 400));
    assert.match(wallCad, /LATER/i);
    assert.doesNotMatch(wallCad, /RECOLLECT/);

    const html = buildIllustratedReportHtml(audited.session, steps);
    assert.match(html, /Medir depois/i);
    assert.doesNotMatch(html, /\[wall_1_length\]/);

    const csv = exportMeasuresCsv(audited.session, steps);
    const wallCsv = csv.split('\n').find((line) => line.startsWith('wall_1_length,')) || '';
    assert.match(wallCsv, /,later,/);
    assert.doesNotMatch(wallCsv, /,recollect,/);

    const json = exportCadBimJson(audited.session, steps);
    assert.equal(json.measures.wall_1_length.status, 'later');
  });
});

describe('auditoria usa teto do catálogo (não 3 hardcoded)', () => {
  it('par piso 4 incompleto gera floor_pair_incomplete', () => {
    assert.ok(COUNTABLE_KINDS.floor_pair.max >= 4);
    let s = createSession({ profileId: 'generic' });
    s = setSurveyModule(s, 'floor_levelness', true);
    s = setSurveyQuantity(s, 'floor_pair', 4);
    s = recordTripleMeasure(s, 'floor_level_4_h1', 0, 0, 0).session;
    const audited = auditAndRepairSession(s, { autoFix: true });
    assert.ok(
      audited.findings.some(
        (f) => f.code === 'floor_pair_incomplete' && String(f.message).includes('4')
      ),
      JSON.stringify(audited.findings.map((f) => f.code))
    );
    const floors = listFloorLevelResults(s.measures);
    assert.ok(floors.length >= 4);
    assert.equal(floors[3].n, 4);
    assert.equal(floors[3].complete, false);
  });

  it('desaprumo catálogo 4 incompleto gera plumb_incomplete', () => {
    assert.ok(COUNTABLE_KINDS.wall_plumb.max >= 4);
    let s = createSession({ profileId: 'generic' });
    s = setSurveyModule(s, 'wall_plumb', true);
    s = setSurveyQuantity(s, 'wall_plumb', 4);
    s = recordTripleMeasure(s, 'wall_plumb_4_delta_x', 6, 6, 6).session;
    const audited = auditAndRepairSession(s, { autoFix: true });
    assert.ok(
      audited.findings.some(
        (f) => f.code === 'plumb_incomplete' && String(f.message).includes('4')
      ),
      JSON.stringify(audited.findings.map((f) => `${f.code}:${f.message}`))
    );
  });
});

describe('gate de auditoria usa identidade viva (roomName), não notas', () => {
  it('review com roomName + foto ampla e notas vazias NÃO emite gate_incomplete', () => {
    const s = hydrateSession({
      stage: 'review',
      roomName: 'Cozinha',
      basicDescription: '',
      widePhotos: [{ id: 'w1', dataUrl: FAKE, fileName: 'a.jpg' }],
      measures: {},
    });
    assert.ok(!s.auditLog.some((f) => f.code === 'gate_incomplete'), JSON.stringify(s.auditLog));
  });

  it('review sem nome e sem descrição emite gate_incomplete', () => {
    const s = hydrateSession({
      stage: 'review',
      roomName: '',
      basicDescription: '',
      widePhotos: [{ id: 'w1', dataUrl: FAKE, fileName: 'a.jpg' }],
      measures: {},
    });
    assert.ok(s.auditLog.some((f) => f.code === 'gate_incomplete'));
  });
});

describe('Pro plumb entra na lista e no export', () => {
  it('listWallPlumbResults lê pro_wall_N_plumb_*', () => {
    const measures = {
      pro_wall_2_plumb_delta_x: { asBuiltMm: 5, notes: 'cai p/ dentro' },
      pro_wall_2_plumb_height: { asBuiltMm: 2800 },
    };
    const rows = listWallPlumbResults(measures, 1);
    const pro = rows.find((r) => r.source === 'pro' && r.n === 2);
    assert.ok(pro);
    assert.equal(pro.complete, true);
    assert.equal(pro.deltaXMm, 5);
    assert.ok(pro.result?.ok);
  });

  it('JSON CAD inclui wall_plumbs Pro mesmo com módulo wall_plumb off', () => {
    let s = createSession({ profileId: 'generic' });
    s = setSurveyModule(s, 'wall_plumb', false);
    s = {
      ...s,
      guideViewMode: 'pro',
      measures: {
        ...s.measures,
        pro_wall_1_plumb_delta_x: {
          id: 'pro_wall_1_plumb_delta_x',
          asBuiltMm: 4,
          notes: '',
        },
        pro_wall_1_plumb_height: {
          id: 'pro_wall_1_plumb_height',
          asBuiltMm: 2700,
        },
      },
    };
    const json = exportCadBimJson(s, []);
    assert.ok(
      json.wall_plumbs.some((p) => p.source === 'pro' && p.n === 1 && p.delta_x_mm === 4),
      JSON.stringify(json.wall_plumbs)
    );
    const text = exportSummaryText(s, []);
    assert.match(text, /Parede 1|desaprumo|mm\/m/i);
  });

  it('revisão mostra seção de prumo Pro com módulo wall_plumb off', () => {
    let s = createSession({ profileId: 'generic' });
    s = setSurveyModule(s, 'wall_plumb', false);
    s = {
      ...s,
      guideViewMode: 'pro',
      settings: createProjectSettings(s.settings),
      measures: {
        ...s.measures,
        pro_wall_1_plumb_delta_x: { id: 'pro_wall_1_plumb_delta_x', asBuiltMm: 4, notes: '' },
        pro_wall_1_plumb_height: { id: 'pro_wall_1_plumb_height', asBuiltMm: 2700 },
      },
    };
    assert.equal(s.surveyScope.modules.wall_plumb, false);

    const section = mockEl();
    section.classList.add('hidden');
    const panel = mockEl();
    const nodes = {
      'wall-plumb-section': section,
      'wall-plumb-panel': panel,
    };
    const $ = (id) => nodes[id] || null;
    renderReviewStage({
      $,
      session: s,
      escapeHtml: (str) => String(str),
      fmt: (mm) => String(mm ?? ''),
      ensureSettings: () => {},
      ensureScope: () => {},
      measureSteps: () => [],
      refreshStorageQuotaBanners: () => {},
      renderMissingChecklist: () => {},
      renderAuditPanel: () => {},
      renderSlopeUi: () => {},
      buildExportText: () => '',
      renderSessionPhotoStrips: () => {},
    });
    assert.equal(section.classList.contains('hidden'), false);
    assert.match(panel.innerHTML, /Parede 1/);
    assert.match(panel.innerHTML, /Desaprumo Parede 1/);
  });
});

function mockEl() {
  const classes = new Set();
  return {
    className: '',
    classList: {
      toggle(name, force) {
        if (force) classes.add(name);
        else classes.delete(name);
      },
      contains(name) {
        return classes.has(name);
      },
      add(name) {
        classes.add(name);
      },
      remove(name) {
        classes.delete(name);
      },
    },
    textContent: '',
    innerHTML: '',
    setAttribute() {},
    value: '',
  };
}

describe('altura do vão da cortina não leva tag [NPA]', () => {
  it('getMeasureRole + formatLabeledMeasure: vão ≠ NPA→verga', () => {
    const role = getMeasureRole('curtain_1_opening_height');
    assert.equal(role.fromNPA, false);
    const settings = createProjectSettings();
    const labeled = formatLabeledMeasure('curtain_1_opening_height', 2100, settings);
    assert.doesNotMatch(labeled, /\[NPA\]/);
    const drop = formatLabeledMeasure('curtain_1_drop_height', 2500, settings);
    assert.match(drop, /\[NPA\]/);
  });
});
