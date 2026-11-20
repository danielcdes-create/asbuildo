/**
 * Captura única: Profissional. Criar, hidratar e o setter antigo não gravam
 * outro modo e não sintetizam percurso nem milímetros.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSession,
  hydrateSession,
  recordTripleMeasure,
  setGuideViewMode,
} from '../js/domain/session.js';
import { createSessionWithFirstRunDefaults } from '../js/app/sessionHelpers.js';
import { stepsForSession } from '../js/app/sessionHelpers.js';
import {
  addSurveyProject,
  archiveSurveyProject,
  selectSurveyProject,
} from '../js/domain/surveyProjects.js';
import { scopeStrategyPatch } from '../js/domain/scopeFunnel.js';
import { buildFloorPlanLayout, resolveProjectEnvelope } from '../js/domain/floorPlanLayout.js';

const PHOTO =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('captura só profissional', () => {
  it('sessão nova nasce em pro, sem parede e sem milímetro', () => {
    const fresh = createSession();
    const first = createSessionWithFirstRunDefaults();
    assert.equal(fresh.guideViewMode, 'pro');
    assert.equal(first.guideViewMode, 'pro');
    assert.deepEqual(fresh.proSequence, []);
    assert.equal(fresh.proSequenceClosed, false);
    assert.equal(fresh.proSequenceOpen, false);
    assert.deepEqual(fresh.measures, {});
    assert.ok(!stepsForSession(fresh).some((step) => step.id === 'wall_1_length'));
  });

  for (const rawMode of ['list', 'wizard', undefined, 'professional', 'nope']) {
    it(`hidrata ${String(rawMode)} como pro sem sintetizar percurso`, () => {
      let source = createSession({ profileId: 'essential' });
      source = recordTripleMeasure(source, 'wall_1_length', 3333, 3334, 3332).session;
      source = addSurveyProject(source, { kind: 'niche', name: 'Nicho antigo' });
      const beforeWalls = source.proSequence.filter((item) => item.kind === 'wall').length;
      const beforeAngles = source.proSequence.filter((item) => item.kind === 'turn').length;
      const nicheId = source.activeProjectId;
      const stored = {
        ...source,
        guideViewMode: rawMode,
        widePhotoDataUrl: PHOTO,
        widePhotoName: 'sala.png',
        notes: 'não mexer',
      };
      if (rawMode === undefined) delete stored.guideViewMode;
      const hydrated = hydrateSession(stored);
      assert.equal(hydrated.guideViewMode, 'pro');
      assert.equal(hydrated.measures.wall_1_length.asBuiltMm, 3333);
      assert.equal(hydrated.widePhotoDataUrl, PHOTO);
      assert.equal(hydrated.notes, 'não mexer');
      assert.equal(hydrated.proSequence.filter((item) => item.kind === 'wall').length, beforeWalls);
      assert.equal(
        hydrated.proSequence.filter((item) => item.kind === 'turn').length,
        beforeAngles
      );
      assert.ok(hydrated.surveyProjects.some((project) => project.id === nicheId));
      assert.equal(hydrated.surveyProjects.find((project) => project.id === nicheId).kind, 'niche');
    });
  }

  it('setter, seleção e estratégia não gravam list nem wizard', () => {
    let session = createSession();
    session = setGuideViewMode(session, 'list');
    session = setGuideViewMode(session, 'wizard');
    assert.equal(session.guideViewMode, 'pro');
    assert.deepEqual(session.proSequence, []);
    session = addSurveyProject(session, { kind: 'blind', name: 'Persiana' });
    const blindId = session.activeProjectId;
    session = selectSurveyProject(session, 'whole');
    assert.equal(session.guideViewMode, 'pro');
    session = selectSurveyProject(session, blindId);
    assert.equal(session.guideViewMode, 'pro');
    session = archiveSurveyProject(session, blindId);
    assert.equal(session.guideViewMode, 'pro');
    assert.equal(scopeStrategyPatch('work', 'room_queue').guideViewMode, 'pro');
    assert.equal(scopeStrategyPatch('work', 'continuous_plan').guideViewMode, 'pro');
    assert.equal(scopeStrategyPatch('room', 'niche').guideViewMode, null);
  });

  it('pilar fora do percurso e nicho focado aceitam três leituras sem inventar o eixo que falta', () => {
    let room = createSession({ profileId: 'kitchen_service' });
    const pillar = stepsForSession(room).find((step) => step.id === 'pillar_1_width');
    assert.ok(pillar);
    room = recordTripleMeasure(room, pillar.id, 400, 401, 399).session;
    assert.equal(room.guideViewMode, 'pro');
    assert.equal(room.measures.pillar_1_width.asBuiltMm, 400);
    assert.equal(room.proSequence.length, 0);

    let niche = addSurveyProject(createSession({ profileId: 'essential' }), {
      kind: 'niche',
      name: 'Nicho do guarda-roupa',
    });
    const width = stepsForSession(niche).find((step) => step.id.endsWith('::width_1'));
    assert.ok(width);
    niche = recordTripleMeasure(niche, width.id, 900, 900, 900).session;
    const envelope = resolveProjectEnvelope(niche);
    const layout = buildFloorPlanLayout(niche);
    assert.equal(envelope.lengthMm, 900);
    assert.equal(envelope.depthMm, null);
    assert.equal(envelope.heightMm, null);
    assert.equal(niche.proSequence.length, 0);
    const published = JSON.stringify(layout);
    assert.equal(published.includes('901'), false);
    assert.equal(published.includes('"mm":0'), false);
  });
});
