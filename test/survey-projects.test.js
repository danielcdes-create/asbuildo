import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSession,
  hydrateSession,
  recordTripleMeasure,
  addWidePhoto,
} from '../js/domain/session.js';
import {
  activeSurveyProject,
  addSurveyProject,
  archiveSurveyProject,
  beginSurveyProject,
  selectSurveyProject,
  restoreSurveyProject,
  updateSurveyProject,
  applyIntervention,
  projectSteps,
  projectReviewWarnings,
  sharedMeasurementSignature,
  normalizeProjectState,
} from '../js/domain/surveyProjects.js';
import { mergeSessionBodies } from '../js/domain/sessionMerge.js';
import { buildSessionFile, parseSessionFile } from '../js/domain/sessionFile.js';
import { exportCadBimJson, exportHumanReport } from '../js/domain/export.js';
import { splitSessionForMongo, joinSessionFromMongo } from '../scripts/mongo-documents.mjs';
import { photoWallChoices } from '../js/domain/photoOverlay.js';
import { stepsForSession } from '../js/app/sessionHelpers.js';
import { buildTradeCompleteness } from '../js/domain/surveyDocument.js';
import {
  saveSessionToLibrary,
  loadSessionById,
  setLibraryEntryProject,
  loadLibrary,
} from '../js/domain/sessionLibrary.js';

test('first purpose choice opens a focused project without waiting for a second entry', () => {
  const s = createSession();
  assert.equal(activeSurveyProject(s).kind, 'room');
  const curtain = beginSurveyProject(s, 'curtain');
  assert.equal(activeSurveyProject(curtain).kind, 'curtain');
  assert.equal(activeSurveyProject(curtain).name, 'Cortina de tecido');
  assert.equal(
    curtain.surveyProjects.some((p) => p.id === 'whole'),
    true
  );
  const back = beginSurveyProject(curtain, 'room');
  assert.equal(activeSurveyProject(back).id, 'whole');
});

test('two named targets have independent readings; rename, reload, export and Mongo preserve ownership', () => {
  let s = addSurveyProject(
    { ...createSession(), roomName: 'Suíte', workId: 'obra_1', workName: '2304' },
    { name: 'Nicho esquerdo', kind: 'niche' }
  );
  const first = activeSurveyProject(s).id,
    field = projectSteps(s)[0].id;
  s = recordTripleMeasure(s, field, 1200, 1201, 1200).session;
  s = addSurveyProject(s, { name: 'Nicho direito', kind: 'niche' });
  assert.notEqual(projectSteps(s)[0].id, field);
  assert.equal(s.measures[projectSteps(s)[0].id], undefined);
  const json = exportCadBimJson(s, stepsForSession(s));
  assert.equal(Object.hasOwn(json.measures, field), false);
  s = selectSurveyProject(s, first);
  s = updateSurveyProject(s, { name: 'Guarda-roupa', kind: 'sink', id: 'bad' });
  assert.equal(activeSurveyProject(s).kind, 'niche');
  assert.equal(projectSteps(s)[0].id, field);
  s = hydrateSession(s);
  const parsed = parseSessionFile(JSON.stringify(buildSessionFile(s)));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.session.activeProjectId, first);
  assert.equal(parsed.session.measures[field].asBuiltMm, s.measures[field].asBuiltMm);
  const split = splitSessionForMongo(s);
  const joined = joinSessionFromMongo(split.sessionDoc, split.media);
  assert.equal(joined.activeProjectId, first);
  assert.equal(split.sessionDoc.projectId, 'obra_1');
  assert.match(exportHumanReport(s, stepsForSession(s)), /2304.*Suíte.*Guarda-roupa/);
  assert.equal(photoWallChoices(s).find((w) => w.id === `target_${first}`).measureId, field);
});

test('concurrent project creation survives merge; archive and stale writes never resurrect it', () => {
  const base = createSession();
  const a = addSurveyProject(base, { name: 'Cortina', kind: 'curtain' });
  const b = addSurveyProject(base, { name: 'Pia', kind: 'sink' });
  const merged = mergeSessionBodies(a, b).session;
  assert.equal(merged.surveyProjects.length, 3);
  const archived = updateSurveyProject(a, { archived: true });
  const restored = mergeSessionBodies(archived, a).session;
  assert.equal(restored.surveyProjects.find((p) => p.id === a.activeProjectId).archived, true);
  assert.equal(restored.activeProjectId, 'whole');
  assert.throws(() => selectSurveyProject(restored, a.activeProjectId));
  assert.throws(() => selectSurveyProject(restored, 'another-room-project'));
  const reopened = restoreSurveyProject(restored, a.activeProjectId);
  assert.equal(
    mergeSessionBodies(reopened, restored).session.surveyProjects.find(
      (p) => p.id === a.activeProjectId
    ).archived,
    false
  );
});

test('ceiling cases generate only actual field measurements; future dimensions are notes', () => {
  let s = addSurveyProject(createSession(), { name: 'Cortina da sala', kind: 'curtain' });
  assert.ok(projectReviewWarnings(s).some((w) => /forro/.test(w)));
  for (const ceiling of ['none', 'lining', 'recess', 'planned']) {
    s = updateSurveyProject(s, { ceiling });
    const ids = projectSteps(s).map((s) => s.id);
    assert.equal(
      ids.some((id) => id.includes('::recess_')),
      ceiling === 'recess'
    );
    assert.equal(
      ids.some((id) => id.includes('::lining_height')),
      ['lining', 'recess'].includes(ceiling)
    );
    assert.equal(Object.keys(s.measures).length, 0);
  }
  s = updateSurveyProject(s, { openingCount: 2, obstacleCount: 1 });
  assert.ok(projectSteps(s).some((s) => s.id.endsWith('opening_2_projection')));
  assert.ok(projectSteps(s).some((s) => s.id.endsWith('obstacle_1_x')));
  assert.equal(
    projectSteps(s).some((s) => /^wall_\d/.test(s.id)),
    false
  );
});

test('shared measurements stay single and invalidate each project acknowledgement', () => {
  let s = addSurveyProject(createSession(), { name: 'Persiana', kind: 'blind' });
  s = recordTripleMeasure(s, 'wall_1_length', 3000, 3000, 3000).session;
  s = updateSurveyProject(s, { reviewedShared: sharedMeasurementSignature(s) });
  assert.equal(
    projectReviewWarnings(s).some((w) => /compartilhadas/.test(w)),
    false
  );
  s = recordTripleMeasure(s, 'wall_1_length', 3005, 3005, 3005).session;
  assert.equal(
    projectReviewWarnings(s).some((w) => /compartilhadas/.test(w)),
    true
  );
  assert.equal(normalizeProjectState({ ...s, locationKind: 'work' }).locationKind, 'work');
});

test('library grouping and portable work identity survive move and ungroup', () => {
  const data = new Map();
  const storage = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
    removeItem: (k) => data.delete(k),
  };
  let s = addSurveyProject(createSession(), { name: 'Parede da TV', kind: 'wall' });
  assert.equal(saveSessionToLibrary(s, storage).ok, true);
  setLibraryEntryProject(s.id, 'obra_1', 'Casa', storage);
  s = loadSessionById(s.id, storage);
  assert.equal(s.workId, 'obra_1');
  assert.equal(saveSessionToLibrary(s, storage).ok, true);
  assert.equal(loadLibrary(storage).entries[0].surveyProjectCount, 1);
  setLibraryEntryProject(s.id, null, null, storage);
  assert.equal(saveSessionToLibrary(s, storage).ok, true);
  assert.equal(loadSessionById(s.id, storage).workId, null);
});

test('focused completion checks only its target and field references, not the whole room', () => {
  let s = addSurveyProject(createSession(), { name: 'Persiana do escritório', kind: 'blind' });
  s = updateSurveyProject(s, {
    notes:
      'Piso acabado, limite esquerdo do vão. Fixação na alvenaria conferida; comando à direita; acesso livre.',
    ceiling: 'none',
    mounting: 'inside',
    installationVerified: true,
  });
  // A change of mounting resets verification; acknowledge the final configuration.
  s = updateSurveyProject(s, { installationVerified: true });
  s = {
    ...s,
    surveyType: 'check',
    workCondition: { floor: 'finished', pendingFinishes: [], notes: '' },
    widePhotoDataUrl:
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  };
  assert.equal(buildTradeCompleteness(s).complete, false);
  for (const step of projectSteps(s)) s = recordTripleMeasure(s, step.id, 1000, 1000, 1000).session;
  assert.equal(buildTradeCompleteness(s).complete, true);
  assert.equal(s.measures.wall_1_length, undefined);
  s = updateSurveyProject(s, { ceiling: 'recess' });
  assert.equal(activeSurveyProject(s).installationVerified, false);
  assert.equal(buildTradeCompleteness(s).complete, false);
  assert.equal(hydrateSession({ ...s, guideViewMode: 'pro' }).guideViewMode, 'pro');
  assert.equal(hydrateSession({ ...s, guideViewMode: 'list' }).guideViewMode, 'pro');
  assert.equal(hydrateSession({ ...s, guideViewMode: 'list' }).measures.wall_1_length, undefined);
});

test('diagonais e terceira estação do alvo são recomendáveis, não bloqueiam ofício', () => {
  let s = addSurveyProject(createSession(), { name: 'Nicho guarda-roupa', kind: 'niche' });
  s = updateSurveyProject(s, {
    notes: 'Piso acabado, limite esquerdo. Origem no canto.',
  });
  s = {
    ...s,
    surveyType: 'check',
    workCondition: { floor: 'finished', pendingFinishes: [], notes: '' },
  };
  const jpeg = `data:image/jpeg;base64,${Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
    0x00, 0x01, 0x00, 0x00, 0xff, 0xd9,
  ]).toString('base64')}`;
  const added = addWidePhoto(s, { dataUrl: jpeg, fileName: 'ampla.jpg' });
  assert.equal(added.ok, true);
  s = added.session;
  s = applyIntervention(s, {
    placement: 'cavity',
    installMethod: 'adjustable',
    electrical: 'no',
    components: [
      {
        id: 'box',
        role: 'other',
        support: 'wall',
        edges: { left: 'near', right: 'near', top: 'fit', base: 'near' },
      },
    ],
    baseboard: { present: 'yes', action: 'keep', interference: 'yes' },
  });
  const skip =
    /(?:_|::)(3|plumb|diagonal_[ab]|flatness_[1-9]|clearance_front|support_level|surface_regularity|pipe_pt_[1-3]_(x|y|width|depth))$/;
  for (const step of projectSteps(s)) {
    if (skip.test(step.id)) {
      assert.equal(step.required, false, step.id);
      continue;
    }
    assert.equal(step.required, true, step.id);
    s = recordTripleMeasure(s, step.id, 1000, 1000, 1000).session;
  }
  const trade = buildTradeCompleteness(s);
  assert.equal(trade.complete, true);
  const diag = trade.items.find((it) => /Diagonal inferior esquerda/.test(it.title));
  assert.equal(diag?.ok, false);
  assert.equal(diag?.required, false);
  const alto = trade.items.find((it) => it.title === 'Largura disponível — alto');
  assert.equal(alto?.ok, false);
  assert.equal(alto?.required, false);
});

test('arquivar um projeto preserva cômodo, obra, irmãos e leituras', () => {
  let s = addSurveyProject(
    { ...createSession(), roomName: 'Suíte', workId: 'obra_1', workName: 'Casa' },
    { name: 'Nicho esquerdo', kind: 'niche' }
  );
  const left = s.activeProjectId;
  const leftField = projectSteps(s)[0].id;
  s = recordTripleMeasure(s, leftField, 800, 801, 800).session;
  s = addSurveyProject(s, { name: 'Nicho direito', kind: 'niche' });
  const right = s.activeProjectId;
  const rightField = projectSteps(s)[0].id;
  s = recordTripleMeasure(s, rightField, 900, 901, 900).session;
  const archivedLeft = archiveSurveyProject(s, left);
  assert.equal(archivedLeft.id, s.id);
  assert.equal(archivedLeft.roomName, 'Suíte');
  assert.equal(archivedLeft.workId, 'obra_1');
  assert.equal(archivedLeft.workName, 'Casa');
  assert.equal(archivedLeft.activeProjectId, right);
  assert.equal(archivedLeft.surveyProjects.length, 3);
  assert.equal(archivedLeft.surveyProjects.find((p) => p.id === left).archived, true);
  assert.equal(archivedLeft.surveyProjects.find((p) => p.id === right).archived, false);
  assert.equal(archivedLeft.surveyProjects.find((p) => p.id === 'whole').archived, false);
  assert.equal(archivedLeft.measures[leftField].asBuiltMm, s.measures[leftField].asBuiltMm);
  assert.equal(archivedLeft.measures[rightField].asBuiltMm, s.measures[rightField].asBuiltMm);
  assert.throws(() => archiveSurveyProject(archivedLeft, 'whole'), /levantamento completo/);
  const archivedRight = archiveSurveyProject(archivedLeft, right);
  assert.equal(archivedRight.activeProjectId, 'whole');
  assert.equal(archivedRight.roomName, 'Suíte');
  assert.equal(archivedRight.workId, 'obra_1');
  assert.equal(archivedRight.surveyProjects.length, 3);
  assert.ok(archivedRight.measures[rightField]);
  const data = new Map();
  const storage = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
    removeItem: (k) => data.delete(k),
  };
  assert.equal(saveSessionToLibrary(archivedRight, storage).ok, true);
  setLibraryEntryProject(archivedRight.id, 'obra_1', 'Casa', storage);
  const entry = loadLibrary(storage).entries.find((row) => row.id === archivedRight.id);
  assert.equal(entry.projectId, 'obra_1');
  assert.equal(entry.surveyProjectCount, 0);
  assert.equal(entry.surveyProjects.length, 2);
  assert.equal(entry.surveyProjects.find((p) => p.id === left).archived, true);
  assert.equal(
    entry.surveyProjects.some((p) => p.id === 'whole'),
    false
  );
  const stored = loadSessionById(archivedRight.id, storage);
  assert.equal(stored.roomName, 'Suíte');
  assert.equal(stored.workId, 'obra_1');
  assert.equal(stored.surveyProjects.filter((p) => !p.archived).length, 1);
  assert.equal(
    loadLibrary(storage).projects.some((p) => p.id === 'obra_1'),
    true
  );
});
