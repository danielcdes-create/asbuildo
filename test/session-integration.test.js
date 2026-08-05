/**
 * Integração real: biblioteca + arquivo de sessão (funções shipped).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  serializeSessionFile,
  parseSessionFile,
  buildSessionFile,
} from '../js/domain/sessionFile.js';
import { saveSessionToLibrary, loadSessionById, loadLibrary } from '../js/domain/sessionLibrary.js';
import {
  createSession,
  recordTripleMeasure,
  setBasicDescription,
  setWidePhoto,
  markMeasureAbsent,
  hydrateSession,
  runSessionAudit,
} from '../js/domain/session.js';

function mockStorage() {
  /** @type {Record<string, string>} */
  const map = {};
  return {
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

const FAKE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('session file ↔ library integration', () => {
  it('serialize → parse preserva medidas e descrição', () => {
    let s = createSession({ profileId: 'generic' });
    s = setBasicDescription(s, 'Banheiro suite');
    s = setWidePhoto(s, FAKE, 'w.png');
    s = recordTripleMeasure(s, 'door_1_width', 700, 700, 700, '', undefined, {
      face: 'int',
    }).session;

    const text = serializeSessionFile(s, { includePhoto: true });
    const parsed = parseSessionFile(text);
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    assert.equal(parsed.session.basicDescription, 'Banheiro suite');
    assert.equal(parsed.session.measures.door_1_width.asBuiltMm, 700);
    assert.equal(parsed.session.measures.door_1_width.face, 'int');
    assert.ok(parsed.session.widePhotoDataUrl);
  });

  it('serialize sem foto omite data URL', () => {
    let s = createSession();
    s = setWidePhoto(s, FAKE, 'x.png');
    const file = buildSessionFile(s, { includePhoto: false });
    assert.equal(file.session.widePhotoDataUrl, null);
    const parsed = parseSessionFile(JSON.stringify(file));
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    assert.equal(parsed.session.widePhotoDataUrl, null);
  });

  it('import path: parse + saveSessionToLibrary ativa e indexa', () => {
    const store = mockStorage();
    let existing = createSession();
    existing = setBasicDescription(existing, 'Já existia');
    saveSessionToLibrary(existing, store);

    let incoming = createSession({ profileId: 'kitchen_service' });
    incoming = setBasicDescription(incoming, 'Importado cozinha');
    incoming = recordTripleMeasure(incoming, 'fridge_1_width', 800, 800, 800).session;
    const text = serializeSessionFile(incoming);
    const parsed = parseSessionFile(text);
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    const saved = saveSessionToLibrary(parsed.session, store);
    assert.equal(saved.ok, true);
    assert.equal(saved.library.activeId, incoming.id);
    assert.ok(saved.library.entries.some((e) => e.id === incoming.id));
    assert.ok(saved.library.entries.some((e) => e.id === existing.id));

    const loaded = loadSessionById(incoming.id, store);
    assert.equal(loaded.measures.fridge_1_width.asBuiltMm, 800);
    assert.equal(loaded.basicDescription, 'Importado cozinha');
  });

  it('criar novo ambiente não apaga o anterior na library', () => {
    const store = mockStorage();
    let a = setBasicDescription(createSession(), 'Ambiente A');
    a = recordTripleMeasure(a, 'wall_1_length', 3000, 3000, 3000).session;
    saveSessionToLibrary(a, store);

    const b = setBasicDescription(createSession(), 'Ambiente B');
    saveSessionToLibrary(b, store);

    const lib = loadLibrary(store);
    assert.equal(lib.entries.length, 2);
    const stillA = loadSessionById(a.id, store);
    assert.equal(stillA.measures.wall_1_length.asBuiltMm, 3000);
  });
});

describe('auditoria pós-library (N/A face, ids)', () => {
  it('N/A após audit mantém face null', () => {
    let s = createSession();
    s = markMeasureAbsent(s, 'door_1_width', 'sem porta');
    // força face suja como storage antigo
    s = {
      ...s,
      measures: {
        ...s.measures,
        door_1_width: { ...s.measures.door_1_width, face: 'int', asBuiltMm: 999 },
      },
    };
    const audited = runSessionAudit(s);
    assert.equal(audited.session.measures.door_1_width.face, null);
    assert.equal(audited.session.measures.door_1_width.asBuiltMm, null);
    assert.equal(audited.session.measures.door_1_width.notApplicable, true);
  });

  it('hydrateSession migra wall_A e preenche face Int', () => {
    const h = hydrateSession({
      id: 'h1',
      stage: 'intake',
      measures: {
        wall_A_length: { id: 'wall_A_length', asBuiltMm: 4100, status: 'ok', minMm: 4100 },
      },
      surveyScope: { profileId: 'generic' },
    });
    assert.ok(h.measures.wall_1_length);
    assert.equal(h.measures.wall_A_length, undefined);
    assert.equal(h.measures.wall_1_length.face, 'int');
  });
});
