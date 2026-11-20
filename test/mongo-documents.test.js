/**
 * Mapeamento sessão ↔ documentos Mongo (fotos fora do body).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSession,
  hydrateSession,
  recordStepNote,
  markMeasureUnmeasured,
  recordTripleMeasure,
  addWidePhoto,
  setGuideViewMode,
  setSurveyModule,
} from '../js/domain/session.js';
import {
  addProWall,
  addProOpening,
  setProWallTurn,
  closeProSequence,
  toggleProWallDetail,
  configureProPosition,
  enableProElementSize,
} from '../js/domain/proSequence.js';
import {
  isSafeMongoId,
  mediaDocId,
  joinSessionFromMongo,
  libraryFromSessionDocs,
  rawSessionFromSyncBody,
  splitSessionForMongo,
  mediaReferenceIds,
  snapshotToMongoDoc,
  snapshotFromMongoDoc,
  projectDocFromSessions,
} from '../scripts/mongo-documents.mjs';

import { buildSessionFile } from '../js/domain/sessionFile.js';
import {
  createSinkAssembly,
  configureSinkComponent,
  sinkAssemblySteps,
} from '../js/domain/sinkAssembly.js';
import {
  addSpatialSector,
  assignWallSector,
  addCeilingPanel,
  addProWallSegment,
} from '../js/domain/spatialLayout.js';
import { buildSpatialElements } from '../js/domain/spatialElements.js';

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const TINY_PNG_B =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP4z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const STAMP = '2026-09-10T12:00:00.000Z';
const photo = (id, dataUrl = TINY_PNG) => ({ id, dataUrl, fileName: 'foto.png', addedAt: STAMP });

function mediaSession(id = 'sess_media_integrity') {
  let session = { ...createSession(), id, roomName: 'Mídia de campo' };
  session = recordTripleMeasure(session, 'wall_1_length', 3000, 3000, 3000).session;
  return {
    ...session,
    widePhotos: [photo('wide_a'), photo('wide_b', TINY_PNG_B)],
    clarifiedPhotos: [
      { ...photo('clar_a'), sourceIndex: 0 },
      { ...photo('clar_b', TINY_PNG_B), sourceIndex: 1 },
    ],
    measures: {
      ...session.measures,
      wall_1_length: {
        ...session.measures.wall_1_length,
        attachments: [photo('att_a'), photo('att_b', TINY_PNG_B)],
      },
    },
  };
}

describe('mongo-documents', () => {
  it('mediaDocId não trunca session id longo até colidir', () => {
    const sid = `sess_${'a'.repeat(70)}`;
    const a = mediaDocId(sid, 'wide', 'wide_1');
    const b = mediaDocId(sid, 'wide', 'wide_2');
    assert.ok(a.length <= 80);
    assert.ok(b.length <= 80);
    assert.notEqual(a, b);
  });

  it('isSafeMongoId recusa traversal e aceita id de sessão', () => {
    assert.equal(isSafeMongoId('sess_1234567890_abcdefg'), true);
    assert.equal(isSafeMongoId('../etc/passwd'), false);
    assert.equal(isSafeMongoId('abc'), false);
  });

  it('split zera raster em measureConflicts e não deixa data:image no body', () => {
    let session = createSession();
    session = { ...session, id: 'sess_conflict_raster_x12', roomName: 'Conflito raster' };
    session = recordTripleMeasure(session, 'wall_1_length', 3000, 3000, 3000).session;
    const jpeg =
      'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAn/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAGAA//Z';
    const measured = session.measures.wall_1_length;
    session = {
      ...session,
      measureConflicts: {
        wall_1_length: {
          id: 'wall_1_length',
          measureId: 'wall_1_length',
          variants: [
            {
              ...measured,
              attachments: [{ id: 'att_conflict_a', dataUrl: jpeg, fileName: 'a.jpg' }],
            },
            {
              ...measured,
              attachments: [{ id: 'att_conflict_b', dataUrl: TINY_PNG, fileName: 'b.png' }],
            },
          ],
        },
      },
    };
    assert.match(JSON.stringify(session.measureConflicts), /data:image/);
    const { sessionDoc } = splitSessionForMongo(session, { title: 'Conflito raster' });
    const bodyJson = JSON.stringify(sessionDoc.body);
    assert.doesNotMatch(bodyJson, /data:image/);
    const variants = sessionDoc.body.measureConflicts.wall_1_length.variants;
    assert.equal(variants.length, 2);
    for (const variant of variants) {
      for (const row of variant.attachments || []) {
        assert.equal(row.dataUrl, '');
      }
    }
  });

  it('split tira data:image do body; join reconstitui medidas e foto', () => {
    let session = createSession();
    session = { ...session, roomName: 'Cozinha Mongo', basicDescription: 'Casa Silva' };
    session = recordTripleMeasure(session, 'wall_1_length', 3000, 3001, 3000).session;
    const withPhoto = addWidePhoto(session, { dataUrl: TINY_PNG, fileName: 'foto.png' });
    assert.equal(withPhoto.ok, true);
    session = withPhoto.session;
    session = {
      ...session,
      measures: {
        ...session.measures,
        wall_1_length: {
          ...session.measures.wall_1_length,
          attachments: [
            {
              id: 'att1',
              dataUrl: TINY_PNG,
              fileName: 'detalhe.png',
              addedAt: new Date().toISOString(),
            },
          ],
        },
      },
    };

    const { sessionDoc, media, entry, referencedMediaIds } = splitSessionForMongo(session, {
      title: 'Cozinha Mongo',
      projectId: 'proj_silva_casa',
      projectName: 'Casa Silva',
    });
    assert.equal(sessionDoc._id, session.id);
    assert.equal(sessionDoc.projectId, 'proj_silva_casa');
    assert.equal(sessionDoc.hasPhoto, true);
    assert.doesNotMatch(JSON.stringify(sessionDoc.body), /data:image/);
    assert.ok(media.length >= 2);
    assert.equal(entry.projectName, 'Casa Silva');

    const joined = joinSessionFromMongo(sessionDoc, media);
    assert.equal(joined.id, session.id);
    assert.equal(joined.measures.wall_1_length.asBuiltMm, session.measures.wall_1_length.asBuiltMm);
    assert.match(joined.widePhotos[0].dataUrl, /^data:image\/png/);
    assert.match(joined.measures.wall_1_length.attachments[0].dataUrl, /^data:image\/png/);
    assert.ok(referencedMediaIds.length >= 2);
  });

  it('rawSessionFromSyncBody preserva stubs keepPhotoMeta que o hydrate descartaria', () => {
    const stubs = {
      id: 'sess_1234567890_abcdefg',
      widePhotos: [{ id: 'wide_1', dataUrl: '', fileName: 'a.png (anotada)' }],
    };
    const hydrated = { id: 'sess_1234567890_abcdefg', widePhotos: [] };
    const raw = rawSessionFromSyncBody(
      { format: 'asbuildo-session-v1', session: stubs },
      /** @type {any} */ (hydrated)
    );
    assert.equal(raw.widePhotos.length, 1);
    assert.equal(raw.widePhotos[0].id, 'wide_1');
    const split = splitSessionForMongo(raw, { title: 'stubs' });
    assert.equal(split.media.length, 0);
    assert.equal(split.referencedMediaIds.length, 1);
  });

  it('keepPhotoMeta: ids ficam no body mesmo sem dataUrl', () => {
    let session = createSession();
    session = addWidePhoto(session, { dataUrl: TINY_PNG, fileName: 'foto.png' }).session;
    const stubs = session.widePhotos.map((p) => ({ ...p, dataUrl: '' }));
    const split = splitSessionForMongo(
      { ...session, widePhotos: stubs },
      { title: session.roomName }
    );
    assert.equal(split.media.length, 0);
    assert.equal(split.referencedMediaIds.length, 1);
    assert.equal(split.sessionDoc.body.widePhotos[0].id, session.widePhotos[0].id);
  });

  it('libraryFromSessionDocs ordena por updatedAt e omite activeId órfão', () => {
    const lib = libraryFromSessionDocs(
      [
        {
          _id: 'sess_aaaaaa',
          title: 'A',
          roomName: 'A',
          stage: 'intake',
          measureCount: 0,
          hasPhoto: false,
          updatedAt: new Date('2026-01-01'),
          body: { surveyScope: { profileId: 'generic' } },
        },
        {
          _id: 'sess_bbbbbb',
          title: 'B',
          roomName: 'B',
          stage: 'review',
          measureCount: 2,
          hasPhoto: true,
          updatedAt: new Date('2026-06-01'),
          body: { surveyScope: { profileId: 'kitchen' } },
        },
      ],
      'sess_missing'
    );
    assert.equal(lib.activeId, null);
    assert.equal(lib.entries[0].id, 'sess_bbbbbb');
    assert.equal(lib.entries[0].hasPhoto, true);
  });

  it('roundtrip Pro: paredes, canto à direita, abertura e perímetro fechado sobrevivem split/join', () => {
    let session = createSession({ profileId: 'generic' });
    session = setGuideViewMode(session, 'pro');
    const w1 = addProWall(session);
    session = recordTripleMeasure(w1.session, w1.item.lengthMeasureId, 4000, 4000, 4000).session;
    session = setProWallTurn(session, w1.item.id, 90, 'right');
    const w2 = addProWall(session);
    session = recordTripleMeasure(w2.session, w2.item.lengthMeasureId, 3000, 3000, 3000).session;
    const opening = addProOpening(session, 'door', w1.item.id);
    assert.equal(opening.ok, true);
    session = recordTripleMeasure(
      opening.session,
      opening.item.offsetMeasureId,
      500,
      500,
      500
    ).session;
    session = closeProSequence(session);

    const { sessionDoc, media } = splitSessionForMongo(session, { title: 'Suíte Pro' });
    assert.equal(sessionDoc.guideViewMode, 'pro');
    assert.equal(sessionDoc.schemaVersion, 10);
    assert.equal(sessionDoc.body.proSequence.length, 3);
    assert.equal(sessionDoc.body.proSequenceClosed, true);

    const joined = joinSessionFromMongo(sessionDoc, media);
    assert.equal(joined.guideViewMode, 'pro');
    assert.equal(joined.proSequenceClosed, true);
    assert.equal(joined.proSequence.length, 3);
    const wall = joined.proSequence.find((it) => it.kind === 'wall' && it.order === 1);
    assert.equal(wall.turnDirection, 'right');
    assert.equal(wall.turnDeg, 90);
    const door = joined.proSequence.find((it) => it.kind === 'opening');
    assert.equal(door.typeId, 'door');
    assert.equal(door.hostWallId, w1.item.id);
    assert.equal(joined.measures[w1.item.lengthMeasureId].asBuiltMm, 4000);
  });

  it('roundtrip: módulo pilar desligado (Não tem) sobrevive à hidratação Mongo', () => {
    let session = createSession({ profileId: 'generic' });
    session = setGuideViewMode(session, 'pro');
    session = setSurveyModule(session, 'pillar', false);
    assert.equal(session.surveyScope.modules.pillar, false);
    const { sessionDoc, media } = splitSessionForMongo(session, { title: 'Sem pilar' });
    assert.equal(sessionDoc.body.surveyScope.modules.pillar, false);
    const joined = joinSessionFromMongo(sessionDoc, media);
    assert.equal(joined.surveyScope.modules.pillar, false);
  });
});

describe('mongo-documents — integridade de mídia e schema', () => {
  it('IDs com hash reconstituem exatamente fotos, croquis e anexos com nomes iguais', () => {
    const original = mediaSession('sess_' + 'a'.repeat(70));
    const snapshot = JSON.stringify(original);
    const split = splitSessionForMongo(original);
    assert.equal(split.media.length, 6);
    assert.equal(new Set(split.media.map((row) => row._id)).size, 6);
    assert(split.media.every((row) => row._id.length <= 80));
    for (const row of split.media) {
      assert.equal(row.byteLength, Buffer.from(row.dataUrl.split(',')[1], 'base64').length);
    }
    const restored = joinSessionFromMongo(split.sessionDoc, split.media);
    assert.deepEqual(
      restored.widePhotos.map((row) => row.dataUrl),
      [TINY_PNG, TINY_PNG_B]
    );
    assert.deepEqual(
      restored.clarifiedPhotos.map((row) => row.dataUrl),
      [TINY_PNG, TINY_PNG_B]
    );
    assert.deepEqual(
      restored.measures.wall_1_length.attachments.map((row) => row.dataUrl),
      [TINY_PNG, TINY_PNG_B]
    );
    assert.equal(JSON.stringify(original), snapshot, 'split/join não mutam a sessão');
  });

  it('resumo da obra usa o createdAt mais antigo entre os cômodos', () => {
    const project = projectDocFromSessions('proj_age_order', 'Obra', [
      {
        _id: 'sess_new_room',
        projectId: 'proj_age_order',
        createdAt: new Date('2026-01-02T00:00:00.000Z'),
        updatedAt: new Date('2026-01-02T00:00:00.000Z'),
        title: 'Novo',
        roomName: 'Novo',
        stage: 'intake',
        measureCount: 0,
        hasPhoto: false,
      },
      {
        _id: 'sess_old_room',
        projectId: 'proj_age_order',
        createdAt: new Date('2025-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-03T00:00:00.000Z'),
        title: 'Antigo',
        roomName: 'Antigo',
        stage: 'intake',
        measureCount: 1,
        hasPhoto: false,
      },
    ]);
    assert.equal(project.createdAt.toISOString(), '2025-01-01T00:00:00.000Z');
    assert.equal(project.rooms[0].sessionId, 'sess_old_room');
    assert.equal(project.roomCount, 2);
  });

  it('anexos com mesmo ID em medidas diferentes não compartilham documento Mongo', () => {
    let session = mediaSession();
    session = recordTripleMeasure(session, 'wall_2_length', 2000, 2000, 2000).session;
    session.measures.wall_1_length.attachments = [photo('att_shared')];
    session.measures.wall_2_length.attachments = [photo('att_shared', TINY_PNG_B)];
    const split = splitSessionForMongo(session);
    const attachments = split.media.filter((row) => row.kind === 'attachment');
    assert.equal(attachments.length, 2);
    assert.notEqual(attachments[0]._id, attachments[1]._id);
    const restored = joinSessionFromMongo(split.sessionDoc, attachments);
    assert.equal(restored.measures.wall_1_length.attachments[0].dataUrl, TINY_PNG);
    assert.equal(restored.measures.wall_2_length.attachments[0].dataUrl, TINY_PNG_B);
  });

  it('anexo legado com hash continua acessível e seu ID é alternativa de prune, não requisito adicional', () => {
    const session = mediaSession('sess_' + 'z'.repeat(70));
    const split = splitSessionForMongo(session);
    const legacyMedia = split.media.map((row) =>
      row.kind === 'attachment'
        ? {
            ...row,
            _id: mediaDocId(session.id, 'att', row.dataUrl === TINY_PNG ? 'att_a' : 'att_b'),
          }
        : row
    );
    const restored = joinSessionFromMongo(split.sessionDoc, legacyMedia);
    assert.equal(restored.measures.wall_1_length.attachments[1].dataUrl, TINY_PNG_B);
    const stubs = splitSessionForMongo(split.sessionDoc.body);
    assert.equal(stubs.media.length, 0);
    assert.equal(stubs.mediaReferenceGroups.length, 6);
    const identities = mediaReferenceIds(session.id, {
      kind: 'attachment',
      id: 'att_a',
      stepId: 'wall_1_length',
    });
    assert(stubs.referencedMediaIds.includes(identities[0]));
    assert(!stubs.referencedMediaIds.includes(identities[1]));
    assert(stubs.legacyReferencedMediaIds.includes(identities[1]));
    assert(
      stubs.mediaReferenceGroups.some(
        (group) => group.length === 2 && group.includes(identities[1])
      )
    );
  });

  it('join sem fotos conserva stubs e um novo split não perde nenhuma referência', () => {
    const initial = splitSessionForMongo(mediaSession());
    const noBytes = joinSessionFromMongo(initial.sessionDoc);
    assert.equal(noBytes.widePhotos.length, 2);
    assert.equal(noBytes.clarifiedPhotos.length, 2);
    assert.equal(noBytes.measures.wall_1_length.attachments.length, 2);
    assert.doesNotMatch(JSON.stringify(noBytes), /data:image/);
    const again = splitSessionForMongo(noBytes);
    assert.equal(again.media.length, 0);
    assert.deepEqual(again.referencedMediaIds, initial.referencedMediaIds);
    assert.equal(again.sessionDoc.hasPhoto, true);
    assert(
      !again.sessionDoc.body.auditLog.some((row) => row.code === 'unsafe_attachment_stripped')
    );
  });

  it('referências não aceitam outra sessão, etapa, tipo ou mídia identificada apenas pelo nome', () => {
    const split = splitSessionForMongo(mediaSession());
    const altered = split.media.map((row) => {
      if (row.kind === 'wide') return { ...row, sessionId: 'sess_someone_else' };
      if (row.kind === 'clarified') return { ...row, kind: 'wide' };
      return { ...row, stepId: 'wall_2_length' };
    });
    altered.push({ ...split.media[0], _id: 'unknown_media_id', fileName: 'foto.png' });
    const restored = joinSessionFromMongo(split.sessionDoc, altered);
    assert(restored.widePhotos.every((row) => row.dataUrl === ''));
    assert(restored.clarifiedPhotos.every((row) => row.dataUrl === ''));
    assert(restored.measures.wall_1_length.attachments.every((row) => row.dataUrl === ''));
  });

  it('metadados atuais prevalecem sobre nome e vínculo de parede de uma mídia antiga', () => {
    const split = splitSessionForMongo(mediaSession());
    split.sessionDoc.body.widePhotos[0].fileName = 'renomeada.png';
    split.sessionDoc.body.widePhotos[0].stepId = null;
    const stale = split.media.map((row) => ({
      ...row,
      fileName: 'nome-antigo.png',
      stepId: row.kind === 'wide' ? 'wall_4_length' : row.stepId,
    }));
    const restored = joinSessionFromMongo(split.sessionDoc, stale);
    assert.equal(restored.widePhotos[0].fileName, 'renomeada.png');
    assert.equal(restored.widePhotos[0].stepId, null);
  });

  it('split mantém a migração de aliases e projeto em vez de recolocar medidas cruas', () => {
    const session = mediaSession();
    const entry = session.measures.wall_1_length;
    const legacy = {
      ...session,
      sessionSchemaVersion: 0,
      measures: {
        wall_A_length: {
          ...entry,
          id: 'wall_A_length',
          designMm: undefined,
          projectMm: 2800,
          attachments: [photo('att_legacy', '')],
        },
      },
    };
    const split = splitSessionForMongo(legacy);
    assert.equal(split.sessionDoc.body.measures.wall_A_length, undefined);
    assert.equal(split.sessionDoc.body.measures.wall_1_length.designMm, 2800);
    assert.equal(split.sessionDoc.body.measures.wall_1_length.attachments[0].id, 'att_legacy');
    assert.equal(split.sessionDoc.measureCount, 1);
  });

  it('coleções malformadas e mídia insegura não derrubam split/join nem viram stubs válidos', () => {
    const session = mediaSession();
    session.widePhotos = 'invalid';
    session.clarifiedPhotos = [
      { ...photo('unsafe'), dataUrl: 'https://example.invalid/photo.png' },
    ];
    session.measures.wall_1_length.attachments = { id: 'not-an-array' };
    const split = splitSessionForMongo(session);
    assert.equal(split.media.length, 0);
    assert.equal(split.referencedMediaIds.length, 0);
    const restored = joinSessionFromMongo(split.sessionDoc, {});
    assert.equal(restored.measures.wall_1_length.asBuiltMm, 3000);
    assert.deepEqual(restored.measures.wall_1_length.attachments, []);
    for (const bad of [null, [], {}, { id: '../unsafe' }])
      assert.throws(() => splitSessionForMongo(bad), /ID/);
    assert.equal(joinSessionFromMongo({ _id: session.id, body: [] }), null);
    assert.equal(joinSessionFromMongo({ _id: 'bad', body: {} }), null);
  });

  it('IDs repetidos com imagens diferentes são recusados antes de qualquer gravação', () => {
    const session = mediaSession();
    session.widePhotos = [photo('same_id'), photo('same_id', TINY_PNG_B)];
    assert.throws(() => splitSessionForMongo(session), /ID de mídia repetido/);
  });

  it('sourceIndex recebe somente inteiro não negativo ou null', () => {
    for (const value of [-1, 1.5, Infinity, NaN, '2', null, 0, 2]) {
      const session = mediaSession();
      session.clarifiedPhotos = [{ ...photo('clar_index'), sourceIndex: value }];
      const split = splitSessionForMongo(session);
      const row = split.media.find((media) => media.kind === 'clarified');
      assert.equal(row.sourceIndex, Number.isSafeInteger(value) && value >= 0 ? value : null);
    }
  });

  it('snapshot valida identidade, deriva quantidade e guarda estado normalizado sem bytes', () => {
    const session = mediaSession();
    const source = {
      id: 'snapshot_integrity',
      sessionId: session.id,
      savedAt: STAMP,
      measureCount: -4.5,
      session,
    };
    const snapshot = snapshotToMongoDoc(source);
    assert.equal(snapshot.measureCount, 1);
    assert.equal(snapshot.session.id, session.id);
    assert.equal(snapshot.session.measures.wall_1_length.asBuiltMm, 3000);
    assert.doesNotMatch(JSON.stringify(snapshot), /data:image/);
    const restored = snapshotFromMongoDoc(snapshot);
    assert.equal(restored.sessionId, session.id);
    assert.equal(restored.measureCount, 1);
    for (const bad of [
      { ...source, sessionId: 'sess_wrong_owner' },
      { ...source, session: {} },
      { ...source, session: [] },
      { ...source, id: '../bad' },
    ])
      assert.equal(snapshotToMongoDoc(bad), null);
    assert.equal(snapshotFromMongoDoc({ ...snapshot, sessionId: 'sess_wrong_owner' }), null);
  });
});

it('roundtrip completo preserva origem, pia, posição XYZ e elementos compartilhados sem achatar o modelo', () => {
  let session = setGuideViewMode(createSession({ profileId: 'generic' }), 'pro');
  for (const length of [4000, 3000, 4000, 3000]) {
    const added = addProWall(session);
    session = recordTripleMeasure(
      added.session,
      added.item.lengthMeasureId,
      length,
      length,
      length
    ).session;
    session = setProWallTurn(session, added.item.id, 90, 'left');
  }
  session = closeProSequence(session);
  session = recordTripleMeasure(session, 'pro_ceiling_height_default', 2600, 2600, 2600).session;
  session = toggleProWallDetail(session, 'prow_2', 'ceilingDrop', true);
  for (const [field, value] of Object.entries({
    start: 0,
    end: 3000,
    depth: 250,
    projection: 400,
  })) {
    session = recordTripleMeasure(
      session,
      'pro_wall_2_ceiling_drop_' + field,
      value,
      value,
      value
    ).session;
  }
  session = addProOpening(session, 'shaft', 'prow_2').session;
  session = enableProElementSize(session, 'proo_shaft_1').session;
  session = configureProPosition(session, 'proo_shaft_1', null, 'x', {
    reference: 'end',
    anchor: 'max',
  }).session;
  for (const [field, value] of Object.entries({
    position_x: 0,
    position_y: 0,
    position_z: 0,
    width: 500,
    height: 2600,
    depth: 300,
  })) {
    session = recordTripleMeasure(session, 'pro_shaft_1_' + field, value, value, value).session;
  }
  const addedSink = addProOpening(session, 'sink', 'prow_1');
  let assembly = createSinkAssembly(addedSink.item.id);
  assembly = configureSinkComponent(assembly, 'basin', 'present');
  assembly = configureSinkComponent(assembly, 'bracket', 'absent');
  const sink = { ...addedSink.item, sinkAssembly: assembly };
  session = {
    ...addedSink.session,
    proSequence: addedSink.session.proSequence.map((item) => (item.id === sink.id ? sink : item)),
  };
  const sinkFields = sinkAssemblySteps(sink);
  const width = sinkFields.find((step) => step.sinkFieldKey === 'width');
  const depth = sinkFields.find((step) => step.sinkFieldKey === 'z');
  const hidden = sinkFields.find((step) => step.sinkFieldKey === 'thickness');
  const evidence = sinkFields.find((step) => step.kind === 'note');
  session = recordTripleMeasure(session, width.id, 1800, 1801, 1799, 'Pedra existente').session;
  session = recordTripleMeasure(session, depth.id, -10, -10, -10).session;
  session = markMeasureUnmeasured(
    session,
    hidden.id,
    'Borda inacessível',
    'Foto 1, ponto A'
  ).session;
  session = recordStepNote(session, evidence.id, 'Foto com escala da fixação');
  session.measures[evidence.id].attachments = [photo('sink_evidence')];
  session.measures[evidence.id].evidenceRef = 'Foto 1, ponto A';
  const sector = addSpatialSector(session, 'Área molhada');
  session = assignWallSector(sector.session, 'prow_1', sector.sector.id);
  session = addProWallSegment(session, 'prow_1').session;
  session = addCeilingPanel(session, {
    label: 'Forro compartilhado',
    hostFaceIds: ['prow_1', 'prow_2'],
  }).session;
  session = {
    ...session,
    datum: { originNote: 'Batente da entrada', levelMarkLabel: 'Fita azul', levelMarkMm: 1200 },
    surveyRevision: 3,
    surveyType: 'final',
    finishedFloorThicknessMm: 15,
    finishedFloorStatus: 'installed',
    currentStepId: hidden.id,
    widePhotos: [{ ...photo('wide_reference', TINY_PNG_B), stepId: width.id }],
  };
  const expected = hydrateSession(session);
  const split = splitSessionForMongo(session);
  const restored = joinSessionFromMongo(split.sessionDoc, split.media);
  for (const field of Object.keys(expected).filter((key) => key !== 'auditLog')) {
    assert.deepEqual(restored[field], expected[field], 'campo preservado: ' + field);
  }
  assert.equal(restored.measures[depth.id].asBuiltMm, -10);
  assert.equal(restored.measures[hidden.id].status, 'unmeasured');
  assert.equal(restored.measures[hidden.id].evidenceRef, 'Foto 1, ponto A');
  assert.deepEqual(buildSpatialElements(restored), buildSpatialElements(expected));
  const envelope = buildSessionFile(restored, { includePhoto: false, keepPhotoMeta: true });
  const resplit = splitSessionForMongo(envelope.session);
  assert.equal(resplit.media.length, 0);
  assert.deepEqual(resplit.sessionDoc.body.proSequence, split.sessionDoc.body.proSequence);
  assert.equal(resplit.sessionDoc.body.measures[evidence.id].attachments[0].id, 'sink_evidence');
});

it('foto ampla legada preserva referência sem bytes e migra quando os bytes estão disponíveis', () => {
  const session = {
    ...createSession(),
    id: 'sess_legacy_photo',
    widePhotos: [],
    widePhotoDataUrl: '',
    widePhotoName: 'legada.png',
  };
  const split = splitSessionForMongo(session);
  const [id] = mediaReferenceIds(session.id, { kind: 'legacyWide', id: 'wide_legacy' });
  assert.deepEqual(split.referencedMediaIds, [id]);
  assert.equal(split.sessionDoc.hasPhoto, true);
  const stub = joinSessionFromMongo(split.sessionDoc);
  assert.equal(stub.widePhotoDataUrl, '');
  assert.equal(stub.widePhotoName, 'legada.png');
  assert.deepEqual(splitSessionForMongo(stub).referencedMediaIds, [id]);
  const full = joinSessionFromMongo(split.sessionDoc, [
    {
      _id: id,
      sessionId: session.id,
      kind: 'legacyWide',
      dataUrl: TINY_PNG,
      fileName: 'legada.png',
    },
  ]);
  assert.equal(full.widePhotos[0].dataUrl, TINY_PNG);
  assert.equal(full.widePhotoDataUrl, TINY_PNG);
  assert.equal(splitSessionForMongo(full).media[0].kind, 'wide');
});

it('helper de identidade aceita somente referências completas dos tipos suportados', () => {
  assert.deepEqual(mediaReferenceIds('bad', { kind: 'wide', id: 'wide_a' }), []);
  assert.deepEqual(mediaReferenceIds('sess_helper', { kind: 'attachment', id: 'att_a' }), []);
  assert.deepEqual(mediaReferenceIds('sess_helper', { kind: 'unknown', id: 'x' }), []);
  assert.deepEqual(mediaReferenceIds('sess_helper', { kind: 'wide', id: '' }), []);
  assert.deepEqual(mediaReferenceIds('sess_helper', { kind: 'wide', id: 'wide_a' }), [
    mediaDocId('sess_helper', 'wide', 'wide_a'),
  ]);
});
