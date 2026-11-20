import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSession,
  hydrateSession,
  migrateSessionSchema,
  recordTripleMeasure,
} from '../js/domain/session.js';
import { buildSessionFile, parseSessionFile } from '../js/domain/sessionFile.js';
import { mergeSessionBodies } from '../js/domain/sessionMerge.js';
import {
  entryFromSession,
  saveSessionToLibrary,
  loadSessionById,
  loadLibrary,
} from '../js/domain/sessionLibrary.js';
import { addProWall } from '../js/domain/proSequence.js';
import {
  activeSurveyProject,
  addSurveyProject,
  beginSurveyProject,
  selectSurveyProject,
  updateSurveyProject,
  archiveSurveyProject,
  restoreSurveyProject,
  listSurveyProjects,
  projectLifecycleStatus,
  isRealSurveyProject,
  completeSurveyProject,
  reopenSurveyProject,
  canUseProfessionalProject,
} from '../js/domain/surveyProjects.js';

const room = () => ({ ...createSession(), roomName: 'Suíte', workId: 'obra_1', workName: '2304' });
const wall = () => addSurveyProject(room(), { name: 'Parede da TV', kind: 'wall' });
const storageFixture = () => {
  const data = new Map();
  return {
    get length() {
      return data.size;
    },
    key: (index) => [...data.keys()][index] ?? null,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
};

test('automatic whole is compatible physical storage, never an initiated project just by selection', () => {
  const original = room();
  const session = selectSurveyProject(
    { ...original, currentStepId: 'wall_1_length', widePhotos: [{ id: 'photo_1', dataUrl: '' }] },
    'whole'
  );
  assert.equal(activeSurveyProject(session).id, 'whole');
  assert.equal(projectLifecycleStatus(session), 'not_started');
  assert.equal(isRealSurveyProject(session), false);
  assert.deepEqual(listSurveyProjects(session), []);
  assert.equal(entryFromSession(session).surveyProjectCount, 0);
  assert.deepEqual(entryFromSession(session).surveyProjects, []);
  assert.throws(() => completeSurveyProject(session), /iniciado/);
});

test('creation creates one real target each time and full survey is explicitly started only once', () => {
  let session = wall();
  const first = session.activeProjectId;
  assert.equal(projectLifecycleStatus(session), 'started');
  assert.equal(listSurveyProjects(session).length, 1);
  session = addSurveyProject(session, { name: 'Parede da entrada', kind: 'wall' });
  assert.notEqual(session.activeProjectId, first);
  assert.equal(listSurveyProjects(session).length, 2);
  session = addSurveyProject(session, { name: 'Levantamento da suíte', kind: 'room' });
  assert.equal(session.activeProjectId, 'whole');
  assert.equal(projectLifecycleStatus(session), 'started');
  assert.equal(listSurveyProjects(session).length, 3);
  assert.ok(activeSurveyProject(session).startedAt);
  assert.throws(
    () => addSurveyProject(session, { name: 'Outro levantamento', kind: 'room' }),
    /já foi iniciado/
  );
  assert.equal(
    beginSurveyProject(session, 'room').surveyProjects.length,
    session.surveyProjects.length
  );
});

test('legacy genuine projects and physical whole evidence survive conservative schema 9 migration', () => {
  const original = wall();
  const id = original.activeProjectId;
  const legacy = {
    ...original,
    sessionSchemaVersion: 9,
    surveyProjects: original.surveyProjects.map((p) => ({
      id: p.id,
      kind: p.kind,
      name: p.name,
      updatedAt: p.updatedAt,
    })),
  };
  const migrated = migrateSessionSchema(legacy).session;
  assert.equal(migrated.sessionSchemaVersion, 10);
  assert.equal(migrated.activeProjectId, id);
  assert.equal(listSurveyProjects(migrated).length, 1);
  assert.equal(projectLifecycleStatus(migrated, 'whole'), 'not_started');
  const recorded = recordTripleMeasure(legacy, 'wall_1_length', 3000, 3001, 3000).session;
  const physical = hydrateSession(recorded);
  assert.equal(projectLifecycleStatus(physical, 'whole'), 'in_progress');
  assert.equal(listSurveyProjects(physical).length, 2);
  assert.equal(
    physical.measures.wall_1_length.asBuiltMm,
    recorded.measures.wall_1_length.asBuiltMm
  );
});

test('legacy explicitly named full surveys migrate as started while automatic and explicit placeholders stay hidden', () => {
  const name = 'Levantamento marcenaria 2304';
  const legacy = {
    ...room(),
    sessionSchemaVersion: 9,
    surveyProjects: [{ id: 'whole', kind: 'room', name, updatedAt: '2026-10-05T12:00:00.000Z' }],
    widePhotos: [{ id: 'photo_1', dataUrl: '' }],
  };
  const migrated = hydrateSession(legacy);
  assert.equal(migrated.sessionSchemaVersion, 10);
  assert.equal(activeSurveyProject(migrated).name, name);
  assert.equal(projectLifecycleStatus(migrated), 'started');
  assert.deepEqual(
    listSurveyProjects(migrated).map((project) => project.id),
    ['whole']
  );
  assert.equal(entryFromSession(migrated).surveyProjectCount, 1);
  assert.deepEqual(migrated.measures, {});

  const parsed = parseSessionFile(JSON.stringify(buildSessionFile(migrated)));
  assert.equal(parsed.ok, true);
  assert.deepEqual(activeSurveyProject(parsed.session), activeSurveyProject(migrated));
  assert.equal(entryFromSession(parsed.session).surveyProjectCount, 1);

  for (const automaticName of ['Levantamento completo', '']) {
    const automatic = hydrateSession({
      ...legacy,
      surveyProjects: [{ ...legacy.surveyProjects[0], name: automaticName }],
    });
    assert.equal(projectLifecycleStatus(automatic), 'not_started');
    assert.equal(listSurveyProjects(automatic).length, 0);
    assert.equal(entryFromSession(automatic).surveyProjectCount, 0);
  }
  const placeholder = hydrateSession({
    ...legacy,
    sessionSchemaVersion: 10,
    surveyProjects: [{ ...legacy.surveyProjects[0], status: 'not_started' }],
  });
  assert.equal(activeSurveyProject(placeholder).name, name);
  assert.equal(projectLifecycleStatus(placeholder), 'not_started');
  assert.equal(listSurveyProjects(placeholder).length, 0);
  assert.equal(entryFromSession(placeholder).surveyProjectCount, 0);
});

test('recording a target changes only its process state and never completes by percentage', () => {
  let session = wall();
  const id = session.activeProjectId;
  session = recordTripleMeasure(session, `target_${id}::width_1`, 1000, 1000, 1000).session;
  assert.equal(projectLifecycleStatus(session), 'in_progress');
  assert.equal(projectLifecycleStatus(session, 'whole'), 'not_started');
  session = completeSurveyProject(session);
  assert.equal(projectLifecycleStatus(session), 'completed');
  assert.ok(activeSurveyProject(session).completedAt);
  assert.equal(listSurveyProjects(session, { status: 'completed' }).length, 1);
  const reopened = reopenSurveyProject(session);
  assert.equal(projectLifecycleStatus(reopened), 'in_progress');
  assert.equal(activeSurveyProject(reopened).completedAt, activeSurveyProject(session).completedAt);
  assert.equal(listSurveyProjects(reopened, { status: 'completed' }).length, 0);
});

test('completion persists in hydration, file round trip, local storage and index', () => {
  let session = wall();
  const field = `target_${session.activeProjectId}::width_1`;
  session = recordTripleMeasure(session, field, 1000, 1001, 1000).session;
  session = completeSurveyProject(hydrateSession(session));
  const originalProject = activeSurveyProject(session);
  const parsed = parseSessionFile(JSON.stringify(buildSessionFile(session)));
  assert.equal(parsed.ok, true);
  assert.equal(projectLifecycleStatus(parsed.session), 'completed');
  assert.equal(activeSurveyProject(parsed.session).completedAt, originalProject.completedAt);
  const store = storageFixture();
  assert.equal(saveSessionToLibrary(session, store).ok, true);
  const loaded = loadSessionById(session.id, store);
  assert.equal(projectLifecycleStatus(loaded), 'completed');
  const entry = loadLibrary(store).entries[0];
  assert.equal(entry.surveyProjectCount, 1);
  assert.equal(entry.surveyProjects[0].status, 'completed');
  assert.equal(loaded.measures[field].asBuiltMm, session.measures[field].asBuiltMm);
});

test('changed completed observations or configuration reopen while navigation and rename preserve conclusion', () => {
  let session = wall();
  const field = `target_${session.activeProjectId}::width_1`;
  session = recordTripleMeasure(session, field, 1000, 1000, 1000).session;
  session = completeSurveyProject(hydrateSession(session));
  assert.equal(
    projectLifecycleStatus(
      updateSurveyProject(session, {
        name: 'Parede norte',
        currentStepId: field,
        guideViewMode: 'pro',
      })
    ),
    'completed'
  );
  assert.equal(
    projectLifecycleStatus(updateSurveyProject(session, { notes: 'Referência corrigida' })),
    'in_progress'
  );
  const changed = recordTripleMeasure(session, field, 1010, 1010, 1010).session;
  assert.equal(projectLifecycleStatus(changed), 'in_progress');
  assert.equal(changed.measures[field].asBuiltMm, 1010);
});

test('stale rename cannot undo explicit completion; changed stale notes do reopen the result', () => {
  const base = hydrateSession(wall());
  const completed = completeSurveyProject(base);
  const rename = updateSurveyProject(base, { name: 'Parede norte' });
  rename.surveyProjects = rename.surveyProjects.map((p) =>
    p.id === rename.activeProjectId
      ? {
          ...p,
          updatedAt: new Date(
            Date.parse(activeSurveyProject(completed).updatedAt) + 1000
          ).toISOString(),
        }
      : p
  );
  for (const merged of [
    mergeSessionBodies(completed, rename).session,
    mergeSessionBodies(rename, completed).session,
  ]) {
    assert.equal(activeSurveyProject(merged).name, 'Parede norte');
    assert.equal(projectLifecycleStatus(merged), 'completed');
  }
  const notes = updateSurveyProject(rename, { notes: 'Referência alterada' });
  assert.equal(projectLifecycleStatus(mergeSessionBodies(completed, notes).session), 'in_progress');
  const reopened = reopenSurveyProject(completed);
  assert.equal(
    projectLifecycleStatus(mergeSessionBodies(reopened, completed).session),
    'in_progress'
  );
});

test('archiving all focused projects creates no replacement work and restoration preserves lifecycle', () => {
  let session = completeSurveyProject(wall());
  const id = session.activeProjectId;
  const readings = session.measures;
  session = archiveSurveyProject(session, id);
  assert.equal(session.activeProjectId, 'whole');
  assert.equal(projectLifecycleStatus(session), 'not_started');
  assert.equal(listSurveyProjects(session).length, 0);
  assert.equal(listSurveyProjects(session, { includeArchived: true })[0].status, 'completed');
  assert.deepEqual(session.measures, readings);
  session = restoreSurveyProject(session, id);
  assert.equal(listSurveyProjects(session)[0].id, id);
  assert.equal(projectLifecycleStatus(session, id), 'completed');
});

test('Professional wall mode persists per real wall with target identities and independent room sequence', () => {
  let session = wall();
  const id = session.activeProjectId;
  session = updateSurveyProject(session, {
    guideViewMode: 'pro',
    currentStepId: `target_${id}::height_1`,
  });
  session = selectSurveyProject(
    { ...session, guideViewMode: 'pro', currentStepId: `target_${id}::height_1` },
    'whole'
  );
  assert.equal(canUseProfessionalProject(session), true);
  session = selectSurveyProject(session, id);
  assert.equal(session.guideViewMode, 'pro');
  assert.equal(session.currentStepId, `target_${id}::height_1`);
  assert.equal(canUseProfessionalProject(session), true);
  session = addSurveyProject(session, { name: 'Nicho', kind: 'niche' });
  assert.equal(canUseProfessionalProject(session), false);
});

test('full Professional conclusion survives project switching and reopens after sequence change', () => {
  let session = beginSurveyProject(room(), 'room');
  session = addProWall(session).session;
  session = completeSurveyProject(hydrateSession(session));
  assert.equal(projectLifecycleStatus(session), 'completed');
  const whole = session;
  session = addSurveyProject(session, { name: 'Parede sul', kind: 'wall' });
  assert.equal(projectLifecycleStatus(session, 'whole'), 'completed');
  session = selectSurveyProject(session, 'whole');
  assert.equal(projectLifecycleStatus(session), 'completed');
  assert.equal(projectLifecycleStatus(addProWall(whole).session), 'in_progress');
});

test('starting the selected full survey retains the chosen Professional capture mode and step', () => {
  const session = beginSurveyProject(
    { ...room(), guideViewMode: 'pro', currentStepId: 'wall_1_length' },
    'room'
  );
  assert.equal(projectLifecycleStatus(session), 'started');
  assert.equal(session.guideViewMode, 'pro');
  assert.equal(session.currentStepId, 'wall_1_length');
  assert.equal(activeSurveyProject(session).guideViewMode, 'pro');
});

test('archiving the active Professional wall preserves each sibling capture mode, step and observations', () => {
  for (const wholeMode of ['list', 'pro']) {
    let session = beginSurveyProject(room(), 'room');
    session = recordTripleMeasure(session, 'wall_1_length', 3000, 3000, 3000).session;
    session = { ...session, guideViewMode: wholeMode, currentStepId: 'wall_1_length' };
    session = addSurveyProject(session, { name: 'Parede da TV', kind: 'wall' });
    const first = session.activeProjectId;
    const firstStep = `target_${first}::width_1`;
    session = recordTripleMeasure(session, firstStep, 1000, 1000, 1000).session;
    session = { ...session, guideViewMode: 'pro', currentStepId: firstStep };
    session = addSurveyProject(session, { name: 'Parede da entrada', kind: 'wall' });
    const second = session.activeProjectId;
    const secondStep = `target_${second}::height_1`;
    session = recordTripleMeasure(session, secondStep, 2000, 2000, 2000).session;
    session = { ...session, guideViewMode: 'list', currentStepId: secondStep };
    session = selectSurveyProject(session, first);
    const wholeBefore = session.surveyProjects.find((p) => p.id === 'whole');
    const secondBefore = session.surveyProjects.find((p) => p.id === second);
    const observations = globalThis.structuredClone(session.measures);
    session = archiveSurveyProject(session, first);
    assert.equal(session.activeProjectId, 'whole');
    assert.equal(session.guideViewMode, 'pro');
    assert.equal(session.currentStepId, 'wall_1_length');
    assert.deepEqual(
      session.surveyProjects.find((p) => p.id === 'whole'),
      wholeBefore
    );
    assert.deepEqual(
      session.surveyProjects.find((p) => p.id === second),
      secondBefore
    );
    assert.deepEqual(session.measures, observations);
    const archived = session.surveyProjects.find((p) => p.id === first);
    assert.equal(archived.archived, true);
    assert.equal(archived.guideViewMode, 'pro');
    assert.equal(archived.currentStepId, firstStep);
    session = selectSurveyProject(restoreSurveyProject(session, first), first);
    assert.equal(session.guideViewMode, 'pro');
    assert.equal(session.currentStepId, firstStep);
    assert.deepEqual(session.measures, observations);
  }
});
