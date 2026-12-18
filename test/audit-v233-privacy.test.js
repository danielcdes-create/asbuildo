import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAppStore } from '../js/app/store.js';
import { createSession, addWidePhoto, addStepAttachment } from '../js/domain/session.js';
import { setPhotoLibraryFlag, sessionForPhotoSync } from '../js/domain/photoManagement.js';
import { createPhotoOverlay } from '../js/domain/photoOverlay.js';
import { buildSessionFile } from '../js/domain/sessionFile.js';
import { createPrivacyAiController } from '../js/app/controllers/privacyAiController.js';
const data = new Map(),
  ls = { getItem: (k) => data.get(k) || null, setItem: (k, v) => data.set(k, v) };
const [A, B, C] = [
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFAAAABQCAIAAAABc2X6AAAAe0lEQVR4nO3PMQ0AMQDEsM5F8vwRdnoMGc5SAMTnfmeq/gAYGBgYGBh4pv4AGBgYGBgYeKb+ABgYGBgYGHim/gAYGBgYGBh4pv4AGBgYGBgYeKb+ABgYGBgYGHim/gAYGBgYGBh4pv4AGBgYGBgYeKb+ABgYGBgY+P7gB1wG4j1xk+IJAAAAAElFTkSuQmCC',
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFAAAABQCAIAAAABc2X6AAAAeklEQVR4nO3PQQ3AMADEsMIZziLvaxjyOEsBEJ/7nan6A2BgYGBgYOCZ+gNgYGBgYGDgmfoDYGBgYGBg4Jn6A2BgYGBgYOCZ+gNgYGBgYGDgmfoDYGBgYGBg4Jn6A2BgYGBgYOCZ+gNgYGBgYGDgmfoDYGBgYGDg+4MfsXia8ZyIrZkAAAAASUVORK5CYII=',
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFAAAABQCAIAAAABc2X6AAAAeklEQVR4nO3PQQ3AMADEsMIZf4LtaxjyOEsBEJ/7nan6A2BgYGBgYOCZ+gNgYGBgYGDgmfoDYGBgYGBg4Jn6A2BgYGBgYOCZ+gNgYGBgYGDgmfoDYGBgYGBg4Jn6A2BgYGBgYOCZ+gNgYGBgYGDgmfoDYGBgYGDg+4Mfn9XQpeU4HmUAAAAASUVORK5CYII=',
];

function hide(s, id) {
  s.photoOverlays = { ...s.photoOverlays, [id]: createPhotoOverlay(id, 80, 80, 'user_a') };
  return setPhotoLibraryFlag(s, id, 'syncExcluded', true, 'user_a');
}
for (const excluded of [true, false])
  test('ASB-23 a 25: linhagem e persistência de croquis, falha = ' + excluded, async () => {
    let s = createSession();
    for (const [i, d] of [A, B].entries())
      s = addWidePhoto(s, { dataUrl: d, fileName: i + '.png' }).session;
    const [a] = s.widePhotos.map((p) => p.id);

    if (excluded) s = hide(s, a);
    const store = createAppStore({ session: s });
    const c = createPrivacyAiController(store, {
      localStorage: ls,
      navigator: { onLine: true },
      confirm: () => true,
      persist: () => ({ ok: !excluded, error: 'QUOTA' }),
      network: {
        fetchAiPipeline: async ({ images, currentScope }) => {
          assert.deepEqual(images, excluded ? [B] : [A, B]);
          return {
            status: 200,
            ok: true,
            json: async () => ({
              ok: true,
              analysis: { summary: 'test' },
              suggestedScope: currentScope,
              clarified: [{ dataUrl: C, sourceIndex: 0 }],
            }),
          };
        },
      },
    });
    const r = await c.onAiPipeline();
    if (excluded) {
      assert.equal(r.ok, false);
      assert.equal(store.getState().session.clarifiedPhotos.length, 0);
      return;
    }
    assert.equal(r.ok, true);
    assert.equal(store.getState().session.clarifiedPhotos[0].sourceImageId, a);
    assert.equal(c.applyAiSuggestedScope({ confirmed: true }).ok, true);
    s = store.getState().session;
    const id = s.clarifiedPhotos[0].id;
    // Modelo legado que já copiava o raster como outro anexo.
    s = addStepAttachment(s, 'setup_photos', { dataUrl: C, fileName: 'croqui.png' }).session;
    const envelope = buildSessionFile(sessionForPhotoSync(hide(s, id)), { includePhoto: true });
    assert.equal(JSON.stringify(envelope).includes(C), false);
  });
