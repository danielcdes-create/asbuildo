import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSessionFile,
  serializeSessionFile,
  parseSessionFile,
  sessionFileName,
  SESSION_FILE_FORMAT,
  sessionListsMediaMeta,
  shouldPruneStoredMedia,
  mergeStoredSessionMedia,
} from '../js/domain/sessionFile.js';
import {
  createSession,
  recordTripleMeasure,
  setBasicDescription,
  setWidePhoto,
  addWidePhoto,
} from '../js/domain/session.js';

const FAKE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('arquivo de sessão JSON', () => {
  it('buildSessionFile tem formato versionado e omite mídia por padrão', () => {
    let s = createSession();
    s = setBasicDescription(s, 'Cozinha teste');
    s = setWidePhoto(s, FAKE, 'foto.png');
    s = recordTripleMeasure(s, 'wall_1_length', 3000, 3000, 3000).session;
    const file = buildSessionFile(s);
    assert.equal(file.format, SESSION_FILE_FORMAT);
    assert.equal(file.app, 'asbuildo');
    assert.ok(file.exportedAt);
    assert.equal(file.session.id, s.id);
    assert.equal(file.session.measures.wall_1_length.asBuiltMm, 3000);
    assert.equal(file.session.widePhotoDataUrl, null);
  });

  it('buildSessionFile inclui mídia somente com opt-in explícito', () => {
    let s = createSession();
    s = setWidePhoto(s, FAKE, 'x.png');
    const file = buildSessionFile(s, { includePhoto: true });
    assert.equal(file.session.widePhotoDataUrl, FAKE);
  });

  it('parseSessionFile reimporta round-trip', () => {
    let s = createSession({ profileId: 'kitchen_service' });
    s = setBasicDescription(s, 'Área serviço');
    s = recordTripleMeasure(s, 'door_1_width', 800, 800, 800, '', undefined, {
      face: 'int',
    }).session;
    const text = serializeSessionFile(s);
    const parsed = parseSessionFile(text);
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    assert.equal(parsed.session.basicDescription, 'Área serviço');
    assert.equal(parsed.session.measures.door_1_width.asBuiltMm, 800);
    assert.equal(parsed.session.measures.door_1_width.face, 'int');
    assert.equal(parsed.session.surveyScope.profileId, 'kitchen_service');
  });

  it('parseSessionFile aceita sessão crua (localStorage)', () => {
    const s = createSession();
    const parsed = parseSessionFile(JSON.stringify(s));
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    assert.equal(parsed.session.id, s.id);
  });

  it('rejeita envelope e sessão crua sem ID sem inventar identidade', () => {
    const envelope = parseSessionFile({
      format: SESSION_FILE_FORMAT,
      session: { stage: 'intake', measures: {}, basicDescription: 'sem id' },
    });
    assert.equal(envelope.ok, false);
    assert.match(envelope.error, /sem ID|identidade/i);

    const raw = parseSessionFile({
      stage: 'intake',
      measures: {},
      basicDescription: 'sem id',
    });
    assert.equal(raw.ok, false);
    assert.match(raw.error, /sem ID|identidade/i);
  });

  it('rejeita export CAD/BIM como sessão', () => {
    const bad = parseSessionFile(JSON.stringify({ format: 'asbuildo-cad-bim-v1', measures: {} }));
    assert.equal(bad.ok, false);
    assert.match(bad.error, /CAD\/BIM|sessão/i);
  });

  it('sessionFileName é seguro para filesystem', () => {
    let s = createSession();
    s = setBasicDescription(s, 'Sala / quarto!!');
    const name = sessionFileName(s);
    assert.match(name, /^asbuildo-sessao_/);
    assert.match(name, /\.json$/);
    assert.doesNotMatch(name, /[\\/:*?"<>|]/);
  });

  it('keepPhotoMeta: stubs restauram bytes; lista vazia sem prune não apaga', () => {
    let s = createSession();
    s = addWidePhoto(s, { dataUrl: FAKE, fileName: 'a.png' }).session;
    const id = s.widePhotos[0].id;
    const stubs = buildSessionFile(s, { includePhoto: false, keepPhotoMeta: true }).session;
    assert.equal(sessionListsMediaMeta(stubs), true);
    assert.equal(shouldPruneStoredMedia(stubs), true);
    const restored = mergeStoredSessionMedia(stubs, s, { prune: true });
    assert.equal(restored.widePhotos[0].id, id);
    assert.equal(restored.widePhotos[0].dataUrl, FAKE);

    const empty = { ...stubs, widePhotos: [], clarifiedPhotos: [], measures: s.measures };
    assert.equal(sessionListsMediaMeta(empty), false);
    assert.equal(shouldPruneStoredMedia(empty), false);
    assert.equal(shouldPruneStoredMedia(empty, { pruneMedia: true }), true);
    const kept = mergeStoredSessionMedia(empty, s, { prune: false });
    assert.equal(kept.widePhotos.length, 1);
    assert.equal(kept.widePhotos[0].dataUrl, FAKE);
  });
});
