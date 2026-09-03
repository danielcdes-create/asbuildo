/**
 * Fotos amplas multi (até 5) + orientação anti-horária + pipeline.
 */
import { describe, it } from 'node:test';
import { readAppWiringSource } from './helpers/appWiringSource.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createSession,
  setWidePhoto,
  addWidePhoto,
  removeWidePhoto,
  listWidePhotos,
  listWidePhotoDataUrls,
  listClarifiedPhotos,
  setClarifiedPhotosFromPipeline,
  addClarifiedPhoto,
  removeClarifiedPhoto,
  hasWidePhoto,
  hydrateSession,
  MAX_WIDE_PHOTOS,
  canAccessMeasureGuide,
  setBasicDescription,
} from '../js/domain/session.js';
import {
  stripSessionPhoto,
  leanMirrorSession,
  saveSessionToLibrary,
  loadSessionById,
} from '../js/domain/sessionLibrary.js';
import {
  buildAnalysisUserPrompt,
  buildAnalysisSystemPrompt,
  LINE_DRAWING_PROMPT,
} from '../js/domain/aiPrompts.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);
const FAKE = (n) =>
  `data:image/png;base64,${Buffer.concat([BASE_PNG, Buffer.from(String(n))]).toString('base64')}`;

function mockStorage() {
  /** @type {Map<string, string>} */
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(String(k), String(v)),
    removeItem: (k) => m.delete(k),
  };
}

describe('wide photos multi (até 5)', () => {
  it('MAX_WIDE_PHOTOS = 5; add até o limite', () => {
    assert.equal(MAX_WIDE_PHOTOS, 5);
    let s = createSession();
    for (let i = 0; i < 5; i++) {
      const r = addWidePhoto(s, { dataUrl: FAKE(String(i)), fileName: `f${i}.jpg` });
      assert.equal(r.ok, true, `add ${i}`);
      s = r.session;
    }
    assert.equal(listWidePhotos(s).length, 5);
    assert.equal(hasWidePhoto(s), true);
    const fail = addWidePhoto(s, { dataUrl: FAKE('x'), fileName: 'x.jpg' });
    assert.equal(fail.ok, false);
    assert.match(fail.reason, /máximo|5/i);
  });

  it('setWidePhoto legado vira lista de 1; hydrate migra widePhotoDataUrl', () => {
    const s = setWidePhoto(createSession(), FAKE('1'), 'a.jpg');
    assert.equal(listWidePhotos(s).length, 1);
    assert.equal(s.widePhotoDataUrl, FAKE('1'));

    const legacy = {
      id: 'sess_x',
      createdAt: new Date().toISOString(),
      stage: 'intake',
      widePhotoDataUrl: FAKE('leg'),
      widePhotoName: 'old.jpg',
      basicDescription: 'x',
    };
    const h = hydrateSession(legacy);
    assert.equal(listWidePhotos(h).length, 1);
    assert.equal(h.widePhotos[0].dataUrl, FAKE('leg'));
  });

  it('removeWidePhoto e listWidePhotoDataUrls preservam ordem', () => {
    let s = createSession();
    for (let i = 0; i < 3; i++) {
      s = addWidePhoto(s, { dataUrl: FAKE(String(i)), fileName: `f${i}.jpg` }).session;
    }
    const urls = listWidePhotoDataUrls(s);
    assert.deepEqual(urls, [FAKE('0'), FAKE('1'), FAKE('2')]);
    const id1 = listWidePhotos(s)[1].id;
    s = removeWidePhoto(s, id1);
    assert.deepEqual(listWidePhotoDataUrls(s), [FAKE('0'), FAKE('2')]);
    assert.equal(s.widePhotoDataUrl, FAKE('0'));
  });

  it('save após removeWidePhoto não reintroduz a foto (merge não faz união)', () => {
    // Repro: mensagem “removida” + galeria ainda com a foto — save merge OR de fotos
    const store = mockStorage();
    let s = createSession();
    s = setBasicDescription(s, 'fotos');
    s = addWidePhoto(s, { dataUrl: FAKE('a'), fileName: 'a.jpg' }).session;
    s = addWidePhoto(s, { dataUrl: FAKE('b'), fileName: 'b.jpg' }).session;
    const r1 = saveSessionToLibrary(s, store);
    assert.equal(r1.ok, true);
    assert.equal(listWidePhotos(r1.session).length, 2);

    const idB = listWidePhotos(r1.session).find((p) => p.dataUrl === FAKE('b'))?.id;
    assert.ok(idB);
    s = removeWidePhoto(r1.session, idB);
    assert.equal(listWidePhotos(s).length, 1);

    const r2 = saveSessionToLibrary(s, store);
    assert.equal(r2.ok, true);
    assert.equal(listWidePhotos(r2.session).length, 1, 'writer remove must survive save merge');
    assert.deepEqual(listWidePhotoDataUrls(r2.session), [FAKE('a')]);
    const loaded = loadSessionById(s.id, store);
    assert.equal(listWidePhotos(loaded).length, 1);
    assert.equal(listWidePhotoDataUrls(loaded)[0], FAKE('a'));
  });

  it('strip e lean mirror limpam widePhotos', () => {
    let s = addWidePhoto(createSession(), { dataUrl: FAKE('1') }).session;
    s = stripSessionPhoto(s);
    assert.equal(listWidePhotos(s).length, 0);
    assert.equal(hasWidePhoto(s), false);

    s = addWidePhoto(createSession(), { dataUrl: FAKE('2') }).session;
    const lean = leanMirrorSession(s);
    assert.equal(lean.widePhotoDataUrl, null);
    assert.deepEqual(lean.widePhotos || [], []);
  });

  it('gate do guia aceita multi-foto', () => {
    let s = createSession();
    s = setBasicDescription(s, 'Cozinha com 4 paredes');
    assert.equal(canAccessMeasureGuide(s), false);
    s = addWidePhoto(s, { dataUrl: FAKE('a') }).session;
    s = addWidePhoto(s, { dataUrl: FAKE('b') }).session;
    assert.equal(canAccessMeasureGuide(s), true);
  });
});

describe('prompts multi anti-horário + Imagine', () => {
  it('LINE_DRAWING_PROMPT mantém croqui as-built B&W', () => {
    assert.match(LINE_DRAWING_PROMPT, /black-and-white|line drawing|as-built/i);
  });

  it('análise pede ordem anti-horária e merge multi-vista', () => {
    const sys = buildAnalysisSystemPrompt();
    assert.match(sys, /ANTI-CLOCKWISE|counter-clockwise|anti-clockwise/i);
    const user = buildAnalysisUserPrompt({ imageCount: 4, profileHint: 'kitchen_service' });
    assert.match(user, /4/);
    assert.match(user, /ANTI-CLOCKWISE|anti-clockwise|anti-hor/i);
  });
});

describe('croquis Imagine persistidos + lightbox', () => {
  it('setClarifiedPhotosFromPipeline grava e hydrate restaura', () => {
    let s = createSession();
    s = setClarifiedPhotosFromPipeline(s, [
      { dataUrl: FAKE('c0'), sourceIndex: 0 },
      { dataUrl: FAKE('c1'), sourceIndex: 1 },
    ]);
    assert.equal(listClarifiedPhotos(s).length, 2);
    const h = hydrateSession(JSON.parse(JSON.stringify(s)));
    assert.equal(listClarifiedPhotos(h).length, 2);
    assert.equal(listClarifiedPhotos(h)[1].dataUrl, FAKE('c1'));
  });

  it('ignora url sem data:image no pipeline', () => {
    let s = createSession();
    s = setClarifiedPhotosFromPipeline(s, [
      { dataUrl: null, url: 'https://x.test/a.png', sourceIndex: 0 },
      { dataUrl: FAKE('ok'), sourceIndex: 1 },
    ]);
    assert.equal(listClarifiedPhotos(s).length, 1);
  });
});

describe('UI wiring multi-foto', () => {
  it('index e app expõem galeria e limite 5', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    const app = readAppWiringSource(root);
    assert.match(html, /multiple/);
    assert.match(html, /wide-photo-gallery|anti-hor/i);
    assert.match(html, /até 5|1 a 5/i);
    assert.match(app, /MAX_WIDE_PHOTOS|addWidePhoto/);
    assert.match(app, /renderWidePhotoGallery/);
    assert.match(app, /images:\s*photos/);
  });

  it('lightbox e faixas de croqui em guia/revisão', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    const app = readAppWiringSource(root);
    const css = readFileSync(join(root, 'css/styles.css'), 'utf8');
    assert.match(html, /id="photo-lightbox"/);
    assert.match(html, /session-photos-strip-guide/);
    assert.match(html, /session-photos-strip-review/);
    assert.match(html, /guide-clarified-gallery|review-clarified-gallery/);
    // caminho relativo não importa (domShell.js/photoGalleries.js importam
    // direto agora — js/app.js parou de reexportar sem uso; achado baixo
    // da auditoria 2026-07-25), só que o wiring exista em algum lugar real.
    assert.match(app, /from ['"][./]*ui\/lightboxController\.js['"]/);
    assert.match(app, /openPhotoLightbox/);
    assert.match(app, /setClarifiedPhotosFromPipeline/);
    assert.match(app, /renderSessionPhotoStrips/);
    assert.match(css, /\.photo-lightbox\b/);
  });

  it('croqui Imagine pode ser acrescentado, anotado como novo e excluído', () => {
    let s = createSession();
    s = setClarifiedPhotosFromPipeline(s, [
      { dataUrl: FAKE('c0'), sourceIndex: 0 },
      { dataUrl: FAKE('c1'), sourceIndex: 1 },
    ]);
    assert.equal(listClarifiedPhotos(s).length, 2);
    const added = addClarifiedPhoto(s, {
      dataUrl: FAKE('c2'),
      fileName: 'croqui-imagine-2.jpg (anotado)',
    });
    assert.equal(added.ok, true);
    s = added.session;
    assert.equal(listClarifiedPhotos(s).length, 3);
    const id0 = listClarifiedPhotos(s)[0].id;
    s = removeClarifiedPhoto(s, id0);
    assert.equal(listClarifiedPhotos(s).length, 2);
    assert.equal(
      listClarifiedPhotos(s).some((p) => p.fileName.includes('anotado')),
      true
    );
  });

  it('guia/pro: lightbox de originais e croquis liga Anotar e Excluir', () => {
    const galleries = readFileSync(join(root, 'js/app/shell/photoGalleries.js'), 'utf8');
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    const css = readFileSync(join(root, 'css/styles.css'), 'utf8');
    assert.match(galleries, /lightboxHandlersForKind\('wide'\)/);
    assert.match(galleries, /lightboxHandlersForKind\('clarified'\)/);
    assert.match(galleries, /onAnnotateClarifiedPhoto/);
    assert.match(galleries, /removeClarifiedPhoto/);
    assert.match(galleries, /persistAndSyncPhotos/);
    assert.match(galleries, /pushActiveToSync\?\.\(\{\s*includePhoto:\s*true\s*\}\)/);
    assert.match(html, /id="photo-lightbox-delete"/);
    assert.match(css, /\.photo-lightbox \[hidden\]/);
  });
});
