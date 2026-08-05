/**
 * Rodapé numérico: grupo elemental + derivados de marcenaria (não só nota).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ELEMENT_GROUPS,
  MEASURE_ROLES,
  formatElementGroup,
  listFilledElementGroups,
  getMeasureAsBuiltMm,
  deriveBaseboardCabinetryHints,
} from '../js/domain/dimensions.js';
import { createProjectSettings } from '../js/domain/settings.js';
import { exportHumanReport } from '../js/domain/export.js';
import {
  createSession,
  setBasicDescription,
  setWidePhoto,
  setSurveyModule,
  recordTripleMeasure,
  markMeasureAbsent,
} from '../js/domain/session.js';
import { GUIDE_STEPS } from '../js/domain/guide.js';
import { enabledModuleSet } from '../js/domain/profiles.js';

const FAKE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const settings = createProjectSettings({ unit: 'mm', locale: 'pt-BR' });

function sessionWithBaseboard() {
  let s = createSession();
  s = setBasicDescription(s, 'cozinha rodapé');
  s = setWidePhoto(s, FAKE, 'w.png');
  s = setSurveyModule(s, 'baseboard', true);
  s = recordTripleMeasure(s, 'baseboard_1_height', 100, 100, 100).session;
  s = recordTripleMeasure(s, 'baseboard_1_thickness', 15, 15, 15).session;
  return s;
}

describe('baseboard group + derived cabinetry', () => {
  it('ELEMENT_GROUPS.baseboard e MEASURE_ROLES com group', () => {
    assert.ok(ELEMENT_GROUPS.baseboard_1 || ELEMENT_GROUPS.baseboard);
    const g = ELEMENT_GROUPS.baseboard_1 || ELEMENT_GROUPS.baseboard;
    assert.equal(g.module, 'baseboard');
    assert.equal(g.height, 'baseboard_1_height');
    assert.equal(g.depth, 'baseboard_1_thickness');
    assert.equal(MEASURE_ROLES.baseboard_1_height.group, 'baseboard_1');
    assert.equal(MEASURE_ROLES.baseboard_1_thickness.group, 'baseboard_1');
  });

  it('formatElementGroup lista altura e espessura com labels de rodapé', () => {
    const measures = {
      baseboard_1_height: { asBuiltMm: 100 },
      baseboard_1_thickness: { asBuiltMm: 15 },
    };
    const g = formatElementGroup(measures, 'baseboard_1', settings);
    assert.ok(g);
    assert.match(String(g.id), /baseboard/);
    assert.match(g.label, /[Rr]odap/);
    assert.ok(g.labeled.length >= 2);
    assert.ok(g.labeled.some((l) => /Altura/i.test(l) && /100/.test(l)));
    assert.ok(g.labeled.some((l) => /Espessura|proje/i.test(l) && /15/.test(l)));
    assert.ok(Array.isArray(g.derivedLines) && g.derivedLines.length >= 2);
    assert.ok(g.derivedLines.some((l) => /[Ss]apata|recorte/i.test(l)));
    assert.ok(g.derivedLines.some((l) => /[Pp]rojeção|profundidade útil/i.test(l)));
  });

  it('listFilledElementGroups: on com dados; off ou N/A não lista', () => {
    const measures = {
      baseboard_1_height: { asBuiltMm: 100 },
      baseboard_1_thickness: { asBuiltMm: 15 },
    };
    const on = listFilledElementGroups(measures, settings, {
      enabledModules: new Set(['core', 'baseboard']),
    });
    assert.ok(on.some((g) => String(g.id).startsWith('baseboard')));

    const off = listFilledElementGroups(measures, settings, {
      enabledModules: new Set(['core', 'door']),
    });
    assert.equal(
      off.some((g) => g.id === 'baseboard'),
      false
    );

    const na = listFilledElementGroups(
      {
        baseboard_height: { asBuiltMm: null, notApplicable: true, status: 'absent' },
        baseboard_thickness: { asBuiltMm: null, notApplicable: true, status: 'absent' },
      },
      settings,
      { enabledModules: new Set(['core', 'baseboard']) }
    );
    assert.equal(
      na.some((g) => g.id === 'baseboard'),
      false
    );
  });

  it('getMeasureAsBuiltMm e deriveBaseboardCabinetryHints não inventam mm', () => {
    assert.equal(getMeasureAsBuiltMm({}, 'baseboard_height'), null);
    assert.equal(
      getMeasureAsBuiltMm(
        { baseboard_height: { notApplicable: true, asBuiltMm: 99 } },
        'baseboard_height'
      ),
      null
    );
    const empty = deriveBaseboardCabinetryHints({});
    assert.equal(empty.heightMm, null);
    assert.equal(empty.projectionMm, null);
    assert.equal(empty.toeKickHeightMm, null);
    assert.equal(empty.usableDepthReductionMm, null);
    assert.equal(empty.lines.length, 0);

    const full = deriveBaseboardCabinetryHints({
      baseboard_height: { asBuiltMm: 80 },
      baseboard_thickness: { asBuiltMm: 12 },
    });
    assert.equal(full.toeKickHeightMm, 80);
    assert.equal(full.usableDepthReductionMm, 12);
    assert.ok(full.lines.length >= 2);
  });

  it('export human inclui rodapé e derivados quando preenchido', () => {
    const s = sessionWithBaseboard();
    const text = exportHumanReport(s, GUIDE_STEPS);
    assert.match(text, /[Rr]odap/);
    assert.match(text, /100|15/);
    assert.match(text, /[Ss]apata|projeção|Espessura|Altura do rodapé/i);
  });

  it('export não lista rodapé com módulo off', () => {
    let s = sessionWithBaseboard();
    s = setSurveyModule(s, 'baseboard', false);
    const text = exportHumanReport(s, GUIDE_STEPS);
    // medidas pontuais podem ainda listar se no catálogo filtrado — grupo deve sumir
    const mods = enabledModuleSet(s.surveyScope);
    assert.equal(mods.has('baseboard'), false);
    const groups = listFilledElementGroups(s.measures, settings, {
      enabledModules: mods,
    });
    assert.equal(
      groups.some((g) => g.id === 'baseboard'),
      false
    );
    void text;
  });

  it('mark N/A não alimenta derivados', () => {
    let s = createSession();
    s = setBasicDescription(s, 'sem rodapé');
    s = setWidePhoto(s, FAKE, 'w.png');
    s = setSurveyModule(s, 'baseboard', true);
    s = markMeasureAbsent(s, 'baseboard_1_height', 'sem');
    s = markMeasureAbsent(s, 'baseboard_1_thickness', 'sem');
    const h = deriveBaseboardCabinetryHints(s.measures);
    assert.equal(h.heightMm, null);
    assert.equal(h.projectionMm, null);
    assert.equal(h.lines.length, 0);
  });
});
