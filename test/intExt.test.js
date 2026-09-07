import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  faceAppliesToMeasure,
  defaultFaceForMeasure,
  normalizeFace,
  faceSymbol,
  FACE_INT,
  FACE_EXT,
} from '../js/domain/intExt.js';
import {
  createSession,
  recordTripleMeasure,
  hydrateSession,
  goToReview,
  runSessionAudit,
} from '../js/domain/session.js';
import { formatLabeledMeasure } from '../js/domain/dimensions.js';
import { createProjectSettings } from '../js/domain/settings.js';

describe('Int / Ext (Lint / Lext)', () => {
  it('aplica a paredes, larguras, portas, janelas; não a pé-direito nem prumo', () => {
    assert.equal(faceAppliesToMeasure('wall_1_length'), true);
    assert.equal(faceAppliesToMeasure('width_1'), true);
    assert.equal(faceAppliesToMeasure('door_1_width'), true);
    assert.equal(faceAppliesToMeasure('window_1_width'), true);
    assert.equal(faceAppliesToMeasure('diagonal_1'), true);
    assert.equal(faceAppliesToMeasure('floor_level_1_L'), true);
    assert.equal(faceAppliesToMeasure('fridge_1_width'), true);
    assert.equal(faceAppliesToMeasure('counter_1_length'), true);

    assert.equal(faceAppliesToMeasure('pro_wall_1_length'), true);
    assert.equal(faceAppliesToMeasure('pro_door_1_width'), true);
    assert.equal(faceAppliesToMeasure('pro_door_1_diagonal_1'), true);
    assert.equal(defaultFaceForMeasure('pro_wall_1_length'), FACE_INT);
    assert.equal(faceAppliesToMeasure('pro_ceiling_height_default'), false);

    assert.equal(faceAppliesToMeasure('ceiling_corner_1'), false);
    assert.equal(faceAppliesToMeasure('wall_plumb_1_delta_x'), false);
    assert.equal(faceAppliesToMeasure('floor_level_1_h1'), false);
    assert.equal(faceAppliesToMeasure('baseboard_1_height'), false);
    assert.equal(faceAppliesToMeasure('baseboard_height'), false); // legado
    assert.equal(faceAppliesToMeasure('outlet_1_height'), false);
    // alturas NPA de móvel/bancada: sem face
    assert.equal(faceAppliesToMeasure('counter_1_height'), false);
    assert.equal(faceAppliesToMeasure('fridge_1_height'), false);
    assert.equal(faceAppliesToMeasure('sink_1_height'), false);

    // F3.b — cotas de vão/planta pedem face; alturas NPA e drops não
    assert.equal(faceAppliesToMeasure('niche_1_width'), true);
    assert.equal(faceAppliesToMeasure('niche_1_height'), true);
    assert.equal(faceAppliesToMeasure('niche_1_depth'), true);
    assert.equal(faceAppliesToMeasure('niche_1_floor_height'), false);
    assert.equal(faceAppliesToMeasure('cabinet_run_1_width_top'), true);
    assert.equal(faceAppliesToMeasure('cabinet_run_1_depth_clear'), true);
    assert.equal(faceAppliesToMeasure('cabinet_run_1_diagonal_1'), true);
    assert.equal(faceAppliesToMeasure('cabinet_run_1_height_left'), false);
    assert.equal(faceAppliesToMeasure('beam_1_width'), true);
    assert.equal(faceAppliesToMeasure('beam_1_drop'), false);
    assert.equal(faceAppliesToMeasure('cornice_1_projection'), true);
    assert.equal(faceAppliesToMeasure('cornice_1_drop'), false);
    assert.equal(faceAppliesToMeasure('threshold_1_width'), true);
    assert.equal(faceAppliesToMeasure('threshold_1_height'), false);
    assert.equal(faceAppliesToMeasure('ac_unit_1_width'), true);
    assert.equal(faceAppliesToMeasure('ac_unit_1_height_npa'), false);
    assert.equal(faceAppliesToMeasure('shaft_1_to_corner'), true);
    assert.equal(faceAppliesToMeasure('panel_1_width'), true);
    assert.equal(faceAppliesToMeasure('panel_1_height_npa'), false);
    assert.equal(defaultFaceForMeasure('niche_1_width'), 'int');
    assert.equal(defaultFaceForMeasure('cabinet_run_1_width_mid'), 'int');

    assert.equal(faceAppliesToMeasure('hood_1_width'), true);
    assert.equal(faceAppliesToMeasure('hood_1_depth'), true);
    assert.equal(faceAppliesToMeasure('hood_1_base_h'), false);
    assert.equal(faceAppliesToMeasure('railing_1_length'), true);
    assert.equal(faceAppliesToMeasure('railing_1_thickness'), true);
    assert.equal(faceAppliesToMeasure('railing_1_height'), false);
    assert.equal(defaultFaceForMeasure('hood_1_width'), 'int');
    assert.equal(defaultFaceForMeasure('railing_1_length'), 'int');
  });

  it('padrão é Int (Lint/Cint)', () => {
    assert.equal(defaultFaceForMeasure('wall_1_length'), FACE_INT);
    assert.equal(defaultFaceForMeasure('door_1_width'), FACE_INT);
    assert.equal(faceSymbol(FACE_INT, { role: 'width' }), 'Lint');
    assert.equal(faceSymbol(FACE_INT, { role: 'length' }), 'Cint');
    assert.equal(faceSymbol(FACE_EXT, { role: 'width' }), 'Lext');
  });

  it('normalizeFace aceita aliases', () => {
    assert.equal(normalizeFace('Lint'), FACE_INT);
    assert.equal(normalizeFace('Lext'), FACE_EXT);
    assert.equal(normalizeFace('interno'), FACE_INT);
  });

  it('recordTripleMeasure grava face e exporta no label', () => {
    let s = createSession();
    s = recordTripleMeasure(s, 'wall_1_length', 3000, 3000, 3000, '', undefined, {
      face: 'ext',
    }).session;
    assert.equal(s.measures.wall_1_length.face, 'ext');
    s = recordTripleMeasure(s, 'door_1_width', 800, 800, 800).session;
    assert.equal(s.measures.door_1_width.face, 'int');

    const lab = formatLabeledMeasure('door_1_width', 800, createProjectSettings(), { face: 'int' });
    assert.match(lab, /Lint/);

    let p = createSession();
    p = recordTripleMeasure(p, 'pro_wall_1_length', 3000, 3000, 3000, '', undefined, {
      face: 'ext',
    }).session;
    assert.equal(p.measures.pro_wall_1_length.face, 'ext');
  });

  it('pé-direito não grava face', () => {
    let s = createSession();
    s = recordTripleMeasure(s, 'ceiling_corner_1', 2700, 2700, 2700).session;
    assert.equal(s.measures.ceiling_corner_1.face, null);
  });
});

describe('auditoria e auto-correção', () => {
  it('hydrate migra alias e preenche face padrão', () => {
    const h = hydrateSession({
      id: 'aud',
      stage: 'review',
      widePhotoDataUrl: 'data:image/png;base64,xx',
      basicDescription: 'teste auditoria',
      measures: {
        wall_A_length: { id: 'wall_A_length', asBuiltMm: 4000, status: 'ok', minMm: 3999 },
        door_width: { id: 'door_width', asBuiltMm: 800, status: 'ok' },
      },
      surveyScope: { profileId: 'generic', modules: { core: true, door: true } },
    });
    assert.ok(h.measures.wall_1_length);
    assert.equal(h.measures.wall_A_length, undefined);
    assert.equal(h.measures.wall_1_length.face, 'int');
    assert.equal(h.measures.door_1_width.asBuiltMm, 800);
    assert.equal(h.measures.door_1_width.face, 'int');
    // safeMm preenchido a partir de min
    assert.equal(h.measures.wall_1_length.safeMm, 3999);
  });

  it('N/A com número é limpo na auditoria e face permanece null', () => {
    const h = hydrateSession({
      id: 'na',
      stage: 'intake',
      measures: {
        baseboard_height: {
          id: 'baseboard_height',
          notApplicable: true,
          status: 'absent',
          asBuiltMm: 100,
          reading1: 100,
        },
        door_1_width: {
          id: 'door_1_width',
          notApplicable: true,
          status: 'absent',
          face: 'int',
          asBuiltMm: 800,
        },
      },
    });
    // legado migra para baseboard_1_height
    const bb = h.measures.baseboard_1_height || h.measures.baseboard_height;
    assert.ok(bb);
    assert.equal(bb.asBuiltMm, null);
    assert.equal(bb.notApplicable, true);
    assert.equal(h.measures.door_1_width.face, null);
    assert.equal(h.measures.door_1_width.asBuiltMm, null);
  });

  it('goToReview roda auditoria', () => {
    let s = createSession();
    s = {
      ...s,
      widePhotoDataUrl: 'data:image/png;base64,x',
      basicDescription: 'sala com 1 porta',
      stage: 'guided_measure',
      measures: {
        wall_A_length: { id: 'wall_A_length', asBuiltMm: 3500, status: 'ok' },
      },
    };
    s = goToReview(s);
    assert.equal(s.stage, 'review');
    assert.ok(s.measures.wall_1_length);
    assert.ok(Array.isArray(s.auditLog));
    assert.ok(s.auditLog.length > 0);
  });

  it('runSessionAudit reporta par de piso incompleto', () => {
    let s = createSession();
    s = recordTripleMeasure(s, 'floor_level_1_h1', 10, 10, 10).session;
    const r = runSessionAudit(s);
    assert.ok(r.findings.some((f) => f.code === 'floor_pair_incomplete'));
  });
});
