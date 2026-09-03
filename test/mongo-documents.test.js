/**
 * Mapeamento sessão ↔ documentos Mongo (fotos fora do body).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, recordTripleMeasure, addWidePhoto } from '../js/domain/session.js';
import {
  isSafeMongoId,
  joinSessionFromMongo,
  libraryFromSessionDocs,
  splitSessionForMongo,
} from '../scripts/mongo-documents.mjs';

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('mongo-documents', () => {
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

    const { sessionDoc, media, entry } = splitSessionForMongo(session, {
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
});
