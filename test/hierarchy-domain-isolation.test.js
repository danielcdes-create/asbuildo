import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, hydrateSession, recordTripleMeasure } from '../js/domain/session.js';
import {
  activeSurveyProject,
  addSurveyProject,
  archiveSurveyProject,
  beginSurveyProject,
  completeSurveyProject,
  countSurveyProjectMeasures,
  deleteSurveyProject,
  duplicateSurveyProject,
  isRealSurveyProject,
  listSurveyProjects,
  projectLifecycleStatus,
  projectMeasureId,
  projectSteps,
  reopenSurveyProject,
  restoreSurveyProject,
  selectSurveyProject,
  transferSurveyProjectBetweenRooms,
  updateSurveyProject,
} from '../js/domain/surveyProjects.js';
import {
  archiveLibraryProject,
  deleteLibraryProjectCascade,
  deleteSessionFromLibrary,
  ensureLibraryProject,
  groupEntriesByProject,
  inspectLibraryRoomImpact,
  inspectLibraryWorkImpact,
  listProjects,
  loadLibrary,
  loadSessionById,
  renameLibraryProject,
  saveSessionToLibrary,
  setLibraryEntryProject,
  updateLibraryEntryRoom,
} from '../js/domain/sessionLibrary.js';
import { loadDeletedSessionIds } from '../js/domain/sessionSync.js';
import { mergeSessionBodies } from '../js/domain/sessionMerge.js';
import { reconcileSessionRevision } from '../js/domain/sessionReconciliation.js';
import { exportCadBimJson, exportHumanReport } from '../js/domain/export.js';
import { splitSessionForMongo, joinSessionFromMongo } from '../scripts/mongo-documents.mjs';
import { parseAppHash, formatAppHash } from '../js/app/shell/hashRouter.js';
import { measureStepsForSession } from '../js/app/sessionHelpers.js';

function createMockStorage() {
  /** @type {Record<string, string>} */
  const map = {};
  return {
    map,
    getItem: (k) => (k in map ? map[k] : null),
    setItem: (k, v) => {
      map[k] = String(v);
    },
    removeItem: (k) => {
      delete map[k];
    },
    clear: () => {
      for (const k of Object.keys(map)) delete map[k];
    },
    key: (i) => Object.keys(map)[i] ?? null,
    get length() {
      return Object.keys(map).length;
    },
  };
}

describe('Hierarquia Obra -> Cômodo -> Projeto de coleta -> Medições (§13.1 & §13.2)', () => {
  it('13.1 cria obra vazia e cômodo sem projetos, preservando invariantes de domínio', () => {
    const storage = createMockStorage();
    const afterWork = ensureLibraryProject('work_2304', '2304', storage);
    assert.equal(afterWork.projects?.length, 1);
    assert.equal(afterWork.entries.length, 0);

    const works = listProjects(afterWork);
    assert.deepEqual(works, [{ id: 'work_2304', name: '2304', count: 0, archived: false }]);

    const groups = groupEntriesByProject(afterWork.entries, {
      noProjectLabel: 'Avulsos',
      projects: afterWork.projects,
    });
    assert.equal(groups.length, 1);
    assert.equal(groups[0].projectId, 'work_2304');
    assert.equal(groups[0].entries.length, 0);

    // Cômodo criado dentro da obra sem nenhum projeto de coleta iniciado
    const room = {
      ...createSession(),
      id: 'room_suite',
      roomName: 'Suíte Master',
      workId: 'work_2304',
      workName: '2304',
    };
    assert.equal(isRealSurveyProject(room), false);
    assert.deepEqual(listSurveyProjects(room, { includeArchived: true }), []);

    const saved = saveSessionToLibrary(room, storage);
    assert.equal(saved.ok, true);
    const loaded = loadSessionById('room_suite', storage);
    assert.equal(loaded?.workId, 'work_2304');
    assert.equal(loaded?.roomName, 'Suíte Master');
    assert.equal(isRealSurveyProject(loaded), false);
    assert.deepEqual(listSurveyProjects(loaded, { includeArchived: true }), []);
  });

  it('13.2 garante isolamento estrito entre múltiplos projetos no mesmo cômodo', () => {
    let room = {
      ...createSession(),
      id: 'room_suite',
      roomName: 'Suíte',
      workId: 'work_2304',
      workName: '2304',
    };
    room = addSurveyProject(room, { name: 'Painel TV Suíte', kind: 'wall' });
    const p1Id = activeSurveyProject(room).id;
    const p1Step = projectSteps(room)[0].id;
    room = recordTripleMeasure(room, p1Step, 2400, 2402, 2401).session;

    room = addSurveyProject(room, { name: 'Guarda-roupa planejado', kind: 'niche' });
    const p2Id = activeSurveyProject(room).id;
    const p2Step = projectSteps(room)[0].id;
    room = recordTripleMeasure(room, p2Step, 1850, 1850, 1851).session;

    assert.notEqual(p1Id, p2Id);
    assert.notEqual(p1Step, p2Step);

    // 1. Alterar medição de P1 não modifica P2
    room = selectSurveyProject(room, p1Id);
    room = recordTripleMeasure(room, p1Step, 2410, 2410, 2410).session;
    assert.equal(room.measures[p1Step].asBuiltMm, 2410);
    assert.equal(room.measures[p2Step].asBuiltMm, 1850.3);

    // 2. Alterar escopo de P1 não modifica escopo de P2
    room = updateSurveyProject(room, { openingCount: 2, obstacleCount: 3 });
    assert.equal(room.surveyProjects.find((p) => p.id === p1Id)?.openingCount, 2);
    assert.equal(room.surveyProjects.find((p) => p.id === p2Id)?.openingCount, 0);

    // 3. Concluir P1 não conclui P2
    room = completeSurveyProject(room, p1Id);
    assert.equal(projectLifecycleStatus(room, p1Id), 'completed');
    assert.equal(projectLifecycleStatus(room, p2Id), 'in_progress');

    // Reabrir P1 funciona sem afetar P2
    room = reopenSurveyProject(room, p1Id);
    assert.equal(projectLifecycleStatus(room, p1Id), 'in_progress');

    // 4. Exportar relatório de P2 contém apenas P2
    const scopedP2 = selectSurveyProject(room, p2Id);
    const reportP2 = exportHumanReport(scopedP2, measureStepsForSession(scopedP2));
    assert.match(reportP2, /Guarda-roupa planejado/);
    assert.doesNotMatch(reportP2, /2410/);
    const cadP2 = exportCadBimJson(scopedP2, measureStepsForSession(scopedP2));
    assert.equal(Object.hasOwn(cadP2.measures, p1Step), false);
    assert.equal(Object.hasOwn(cadP2.measures, p2Step), true);

    // 5. Excluir P1 não exclui medições de P2 nem auto-seleciona P2 arbitrariamente
    const afterDelete = deleteSurveyProject(selectSurveyProject(room, p1Id), p1Id);
    assert.equal(
      afterDelete.surveyProjects.some((p) => p.id === p1Id),
      false
    );
    assert.equal(afterDelete.measures[p1Step], undefined);
    assert.equal(afterDelete.measures[p2Step]?.asBuiltMm, 1850.3);
    assert.equal(isRealSurveyProject(afterDelete), false);
    assert.ok(afterDelete.surveyProjectRemovedIds?.includes(p1Id));
  });

  it('13.1 duplica projeto distinguindo escopo limpo vs cópia de medições', () => {
    let room = addSurveyProject(
      { ...createSession(), id: 'r_dup', roomName: 'Cozinha' },
      { name: 'Bancada Norte', kind: 'wall' }
    );
    const srcId = activeSurveyProject(room).id;
    room = updateSurveyProject(room, { openingCount: 1, notes: 'Granito preto' });
    const step0 = projectSteps(room)[0].id;
    room = recordTripleMeasure(room, step0, 3100, 3100, 3102).session;

    const configOnly = duplicateSurveyProject(room, srcId, {
      name: 'Bancada Sul',
      includeMeasures: false,
    });
    const copyConfigId = activeSurveyProject(configOnly).id;
    assert.notEqual(copyConfigId, srcId);
    assert.equal(activeSurveyProject(configOnly).openingCount, 1);
    assert.equal(activeSurveyProject(configOnly).notes, 'Granito preto');
    assert.equal(countSurveyProjectMeasures(configOnly, copyConfigId).measureCount, 0);
    assert.equal(countSurveyProjectMeasures(configOnly, srcId).measureCount, 1);

    const withMeasures = duplicateSurveyProject(room, srcId, {
      name: 'Bancada Leste',
      includeMeasures: true,
    });
    const copyMeasId = activeSurveyProject(withMeasures).id;
    assert.equal(countSurveyProjectMeasures(withMeasures, copyMeasId).measureCount, 1);
    const copiedStep0 = projectSteps(withMeasures)[0].id;
    assert.equal(withMeasures.measures[copiedStep0]?.asBuiltMm, 3100.7);
  });

  it('13.1 move projeto entre cômodos exigindo confirmação com medidas e registrando proveniência + tombstone', () => {
    let sourceRoom = addSurveyProject(
      {
        ...createSession(),
        id: 'room_a',
        roomName: 'Suíte Casal',
        workId: 'w1',
        workName: '2304',
      },
      { name: 'Cortina Blackout', kind: 'curtain' }
    );
    const pid = activeSurveyProject(sourceRoom).id;
    const step0 = projectSteps(sourceRoom)[0].id;
    sourceRoom = recordTripleMeasure(sourceRoom, step0, 2200, 2200, 2200).session;

    const targetRoom = {
      ...createSession(),
      id: 'room_b',
      roomName: 'Quarto Hóspedes',
      workId: 'w1',
      workName: '2304',
    };

    // Sem confirmação explícita quando há medições -> requer confirmação explícita
    const blocked = transferSurveyProjectBetweenRooms(sourceRoom, targetRoom, pid, {
      confirmedWithMeasures: false,
    });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.requiresConfirmation, true);
    assert.equal(blocked.measureCount, 1);

    const moved = transferSurveyProjectBetweenRooms(sourceRoom, targetRoom, pid, {
      confirmedWithMeasures: true,
    });
    assert.equal(
      moved.sourceSession.surveyProjects.some((p) => p.id === pid),
      false
    );
    assert.ok(moved.sourceSession.surveyProjectRemovedIds?.includes(pid));
    assert.equal(moved.sourceSession.measures[step0], undefined);
    assert.equal(isRealSurveyProject(moved.sourceSession), false);

    const inTarget = moved.targetSession.surveyProjects.find((p) => p.id === pid);
    assert.ok(inTarget);
    assert.equal(inTarget.movedFrom?.sourceSessionId, 'room_a');
    assert.equal(inTarget.movedFrom?.sourceRoomName, 'Suíte Casal');
    const targetStep0 = projectMeasureId(pid, step0.split('::')[1]);
    assert.equal(moved.targetSession.measures[targetStep0]?.asBuiltMm, 2200);
  });

  it('13.1 renomeia, edita tipologia, move cômodo, arquiva e exclui obra em cascata com rollback atômico', () => {
    const storage = createMockStorage();
    ensureLibraryProject('w_2304', '2304', storage);
    ensureLibraryProject('w_2305', '2305', storage);

    let r1 = addSurveyProject(
      { ...createSession(), id: 'rm_1', roomName: 'Sala', workId: 'w_2304', workName: '2304' },
      { name: 'Painel Sala', kind: 'wall' }
    );
    r1 = recordTripleMeasure(r1, projectSteps(r1)[0].id, 3000, 3000, 3000).session;
    saveSessionToLibrary(r1, storage);

    const r2 = beginSurveyProject(
      { ...createSession(), id: 'rm_2', roomName: 'Cozinha', workId: 'w_2304', workName: '2304' },
      'room'
    );
    saveSessionToLibrary(r2, storage);

    // Renomear obra atualiza catálogo, índice e corpo salvo
    renameLibraryProject('w_2304', 'Apto 2304', storage);
    assert.equal(loadSessionById('rm_1', storage)?.workName, 'Apto 2304');

    // Editar cômodo (nome, tipologia e abrangência) preserva ID e projetos
    updateLibraryEntryRoom(
      'rm_1',
      { title: 'Living Integrado', profileId: 'living', locationKind: 'work', archived: true },
      storage
    );
    const libAfterEdit = loadLibrary(storage);
    const entry1 = libAfterEdit.entries.find((e) => e.id === 'rm_1');
    assert.equal(entry1?.title, 'Living Integrado');
    assert.equal(entry1?.profileId, 'living');
    assert.equal(entry1?.locationKind, 'work');
    assert.equal(entry1?.archived, true);
    updateLibraryEntryRoom('rm_1', { archived: false }, storage);

    // Mover cômodo para outra obra e depois para Avulso preserva surveyProjects
    setLibraryEntryProject('rm_1', 'w_2305', '2305', storage);
    assert.equal(loadLibrary(storage).entries.find((e) => e.id === 'rm_1')?.surveyProjectCount, 1);
    setLibraryEntryProject('rm_1', null, null, storage);
    const looseEntry = loadLibrary(storage).entries.find((e) => e.id === 'rm_1');
    assert.equal(looseEntry?.projectId, undefined);
    assert.equal(looseEntry?.surveyProjectCount, 1);
    setLibraryEntryProject('rm_1', 'w_2304', 'Apto 2304', storage);

    // Arquivar e restaurar obra
    archiveLibraryProject('w_2305', true, storage);
    assert.equal(
      listProjects(loadLibrary(storage), { includeArchived: false }).some((w) => w.id === 'w_2305'),
      false
    );
    assert.equal(
      listProjects(loadLibrary(storage), { includeArchived: true }).some((w) => w.id === 'w_2305'),
      true
    );
    archiveLibraryProject('w_2305', false, storage);

    // Impacto de exclusão proporcional
    const roomImpact = inspectLibraryRoomImpact('rm_1', storage);
    assert.equal(roomImpact.projectCount, 1);
    assert.equal(roomImpact.measureCount, 1);

    const workImpact = inspectLibraryWorkImpact('w_2304', storage);
    assert.equal(workImpact.roomCount, 2);
    assert.equal(workImpact.projectCount, 2);

    // Falha de armazenamento no meio da exclusão em cascata faz rollback completo
    const failingStorage = {
      ...storage,
      setItem: (k, v) => {
        if (k === 'asbuildo_library_v1') throw new Error('Quota simulada');
        storage.setItem(k, v);
      },
    };
    const failedCascade = deleteLibraryProjectCascade('w_2304', failingStorage);
    assert.equal(failedCascade.ok, false);
    assert.ok(loadSessionById('rm_1', storage));
    assert.ok(loadSessionById('rm_2', storage));

    // Exclusão em cascata bem-sucedida remove cômodos + obra e grava tombstones de sync
    const okCascade = deleteLibraryProjectCascade('w_2304', storage);
    assert.equal(okCascade.ok, true);
    assert.deepEqual(okCascade.deletedRoomIds.sort(), ['rm_1', 'rm_2']);
    assert.equal(loadSessionById('rm_1', storage), null);
    assert.equal(loadSessionById('rm_2', storage), null);
    const deletedIds = loadDeletedSessionIds(storage);
    assert.ok(deletedIds.includes('rm_1'));
    assert.ok(deletedIds.includes('rm_2'));
    assert.equal(
      loadLibrary(storage).projects?.some((w) => w.id === 'w_2304'),
      false
    );

    // Excluir cômodo individual
    const r3 = { ...createSession(), id: 'rm_3', roomName: 'Varanda', workId: 'w_2305' };
    saveSessionToLibrary(r3, storage);
    deleteSessionFromLibrary('rm_3', storage);
    assert.equal(loadSessionById('rm_3', storage), null);
  });

  it('13.1 preserva tombstones de projeto em sync, reconciliação concorrente e MongoDB split/join', () => {
    let base = addSurveyProject(
      { ...createSession(), id: 'sync_room', roomName: 'Sala' },
      { name: 'Painel Antigo', kind: 'wall' }
    );
    const deletedPid = activeSurveyProject(base).id;
    const deletedStep = projectSteps(base)[0].id;
    base = recordTripleMeasure(base, deletedStep, 1900, 1900, 1900).session;
    base = addSurveyProject(base, { name: 'Painel Mantido', kind: 'wall' });
    const keptPid = activeSurveyProject(base).id;
    const keptStep = projectSteps(base)[0].id;
    base = recordTripleMeasure(base, keptStep, 2500, 2500, 2500).session;

    const staleReplica = hydrateSession(JSON.parse(JSON.stringify(base)));
    const afterLocalDelete = deleteSurveyProject(base, deletedPid);

    // Merge com réplica desatualizada não ressuscita o projeto excluído nem suas medidas
    const merged = mergeSessionBodies(staleReplica, afterLocalDelete);
    assert.equal(
      merged.session.surveyProjects.some((p) => p.id === deletedPid),
      false
    );
    assert.equal(merged.session.measures[deletedStep], undefined);
    assert.equal(merged.session.measures[keptStep]?.asBuiltMm, 2500);

    // Reconciliação de revisão entre abas/dispositivos também respeita o tombstone
    const reconciled = reconcileSessionRevision(staleReplica, afterLocalDelete, staleReplica);
    assert.equal(
      reconciled.surveyProjects.some((p) => p.id === deletedPid),
      false
    );
    assert.equal(reconciled.measures[deletedStep], undefined);
    assert.equal(reconciled.measures[keptStep]?.asBuiltMm, 2500);

    // MongoDB split/join preserva tombstones e proveniência movedFrom
    const withProvenance = {
      ...afterLocalDelete,
      surveyProjects: afterLocalDelete.surveyProjects.map((p) =>
        p.id === keptPid
          ? {
              ...p,
              movedFrom: {
                sourceSessionId: 'old_room',
                sourceRoomName: 'Quarto Antigo',
                sourceProjectId: keptPid,
                movedAt: '2026-11-29T12:00:00.000Z',
              },
            }
          : p
      ),
    };
    const { sessionDoc, measurementDocs } = splitSessionForMongo(withProvenance);
    const roundTripped = hydrateSession(joinSessionFromMongo(sessionDoc, measurementDocs));
    assert.ok(roundTripped.surveyProjectRemovedIds?.includes(deletedPid));
    assert.equal(
      roundTripped.surveyProjects.find((p) => p.id === keptPid)?.movedFrom?.sourceRoomName,
      'Quarto Antigo'
    );

    // Arquivar e restaurar projeto preserva todas as medidas
    const archived = archiveSurveyProject(roundTripped, keptPid);
    assert.equal(listSurveyProjects(archived, { includeArchived: false }).length, 0);
    const restored = restoreSurveyProject(archived, keptPid);
    assert.equal(listSurveyProjects(restored, { includeArchived: false }).length, 1);
    assert.equal(restored.measures[keptStep]?.asBuiltMm, 2500);
  });

  it('excluir Levantamento completo (whole) não ressuscita ao salvar na biblioteca, reconciliar ou sincronizar com réplica remota', () => {
    const storage = createMockStorage();
    let suite = beginSurveyProject(
      {
        ...createSession(),
        id: 'sess_suite_2304',
        roomName: 'Suíte',
        proSequence: [{ id: 'pro_wall_1', kind: 'wall', order: 1 }],
      },
      'room',
      'Levantamento completo'
    );
    suite = recordTripleMeasure(suite, 'wall_1_length', 3400, 3400, 3400).session;
    suite = addSurveyProject(suite, { name: 'Painel TV Suíte', kind: 'wall' });
    const tvPid = activeSurveyProject(suite).id;
    const tvStep = projectSteps(suite)[0].id;
    suite = recordTripleMeasure(suite, tvStep, 2420, 2420, 2420).session;

    const initialSave = saveSessionToLibrary(suite, storage);
    assert.equal(initialSave.ok, true);
    const baseline = hydrateSession(JSON.parse(JSON.stringify(initialSave.session)));
    const staleVpsCopy = hydrateSession(JSON.parse(JSON.stringify(initialSave.session)));
    assert.equal(listSurveyProjects(baseline, { includeArchived: true }).length, 2);

    // Usuário está com Painel TV Suíte aberto e exclui Levantamento completo ("whole")
    const afterDelete = deleteSurveyProject(baseline, 'whole');
    assert.ok(afterDelete.surveyProjectRemovedIds?.includes('whole'));
    assert.ok(afterDelete.wholeResetAt);

    // Simula exatamente libraryController.persist(): reconcileSessionRevision(baseline, session, stored) + saveSessionToLibrary
    const storedBefore = loadSessionById('sess_suite_2304', storage);
    const afterPersistReconcile = reconcileSessionRevision(baseline, afterDelete, storedBefore);
    const savedAfterDelete = saveSessionToLibrary(afterPersistReconcile, storage);
    assert.equal(savedAfterDelete.ok, true);
    assert.deepEqual(
      listSurveyProjects(savedAfterDelete.session, { includeArchived: true }).map((p) => p.id),
      [tvPid]
    );
    assert.equal(savedAfterDelete.session.measures.wall_1_length, undefined);
    assert.equal(savedAfterDelete.session.proSequence.length, 0);
    assert.equal(savedAfterDelete.session.measures[tvStep]?.asBuiltMm, 2420);

    // Simula syncOnlineNow reconciliando contra cópia antiga ainda armazenada na VPS/MongoDB
    const afterVpsReconcile = reconcileSessionRevision(
      savedAfterDelete.session,
      savedAfterDelete.session,
      staleVpsCopy
    );
    assert.deepEqual(
      listSurveyProjects(afterVpsReconcile, { includeArchived: true }).map((p) => p.id),
      [tvPid]
    );
    assert.equal(afterVpsReconcile.measures.wall_1_length, undefined);
    assert.equal(afterVpsReconcile.measures[tvStep]?.asBuiltMm, 2420);

    // Split/join MongoDB mantém o estado limpo sem ressuscitar "whole"
    const { sessionDoc, measurementDocs } = splitSessionForMongo(afterVpsReconcile);
    const fromMongo = hydrateSession(joinSessionFromMongo(sessionDoc, measurementDocs));
    assert.deepEqual(
      listSurveyProjects(fromMongo, { includeArchived: true }).map((p) => p.id),
      [tvPid]
    );

    // Iniciar um NOVO Levantamento completo depois da exclusão não ressuscita medidas antigas da réplica obsoleta
    let restarted = addSurveyProject(fromMongo, { name: 'Levantamento completo', kind: 'room' });
    restarted = recordTripleMeasure(restarted, 'wall_2_length', 4100, 4100, 4100).session;
    const mergedRestart = mergeSessionBodies(staleVpsCopy, restarted).session;
    assert.equal(mergedRestart.measures.wall_1_length, undefined);
    assert.equal(mergedRestart.measures.wall_2_length?.asBuiltMm, 4100);
    assert.equal(mergedRestart.measures[tvStep]?.asBuiltMm, 2420);
  });

  it('13.1 parseia e formata rotas progressivas Obra -> Cômodo -> Projetos', () => {
    assert.deepEqual(parseAppHash('#/projects'), { view: 'projects', homeLevel: 'works' });
    assert.deepEqual(parseAppHash('#/projects/work/obra_2304'), {
      view: 'projects',
      homeLevel: 'rooms',
      workId: 'obra_2304',
    });
    assert.deepEqual(parseAppHash('#/projects/work/obra_2304/room/rm_suite'), {
      view: 'projects',
      homeLevel: 'projects',
      workId: 'obra_2304',
      roomId: 'rm_suite',
    });
    assert.deepEqual(parseAppHash('#/projects/loose/room/rm_avulso'), {
      view: 'projects',
      homeLevel: 'projects',
      workId: '',
      roomId: 'rm_avulso',
    });

    assert.equal(
      formatAppHash({
        view: 'projects',
        homeLevel: 'projects',
        workId: 'obra_2304',
        roomId: 'rm_suite',
      }),
      '#/projects/work/obra_2304/room/rm_suite'
    );
    assert.equal(
      formatAppHash({ view: 'projects', homeLevel: 'rooms', workId: '' }),
      '#/projects/loose'
    );
  });
});
