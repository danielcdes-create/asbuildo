/**
 * Mapeamento sessão ↔ documentos Mongo (fotos fora do body).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSession,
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
} from '../js/domain/proSequence.js';
import {
  isSafeMongoId,
  mediaDocId,
  joinSessionFromMongo,
  libraryFromSessionDocs,
  rawSessionFromSyncBody,
  splitSessionForMongo,
} from '../scripts/mongo-documents.mjs';

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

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
    assert.equal(joined.measures.wall_1_length.asBuiltMm, 3000);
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
    assert.equal(sessionDoc.schemaVersion, 5);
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
