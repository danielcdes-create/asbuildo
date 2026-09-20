/**
 * D-S1 cota · D-G1 perímetro · D-S3 snapshots · D-S4 merge import · D-AI1 pins
 */
import { describe, it } from 'node:test';
import { readAppWiringSource } from './helpers/appWiringSource.js';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  estimateAsbuildoStorage,
  evaluateStoragePressure,
  formatStorageBytes,
  STORAGE_SOFT_BYTES,
  STORAGE_HARD_BYTES,
  LIBRARY_KEY,
  SESSION_PREFIX,
} from '../js/domain/storageQuota.js';
import { listWallLengthsAsBuilt, analyzePerimeterClosure } from '../js/domain/perimeter.js';
import {
  pushSessionSnapshot,
  listSessionSnapshots,
  restoreSessionSnapshot,
  mergeSnapshotLists,
  SNAPSHOTS_KEY,
  MAX_SNAPSHOTS,
} from '../js/domain/sessionHistory.js';
import { mergeImportedSession, entryFromSession } from '../js/domain/sessionLibrary.js';
import {
  createSession,
  recordTripleMeasure,
  setBasicDescription,
  setWidePhoto,
  setSurveyQuantity,
  markMeasureAbsent,
  recordStepNote,
} from '../js/domain/session.js';
import {
  getXaiConfig,
  PINNED_XAI_CHAT_MODEL,
  PINNED_XAI_IMAGE_MODEL,
  SCOPE_ANALYSIS_SCHEMA_VERSION,
} from '../js/domain/aiConfig.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const FAKE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function mockStorage(seed = {}) {
  /** @type {Record<string, string>} */
  const map = { ...seed };
  return {
    getItem: (k) => (k in map ? map[k] : null),
    setItem: (k, v) => {
      map[k] = String(v);
    },
    removeItem: (k) => {
      delete map[k];
    },
    key: (i) => Object.keys(map)[i] ?? null,
    get length() {
      return Object.keys(map).length;
    },
  };
}

describe('D-S1 storageQuota', () => {
  it('estimateAsbuildoStorage soma só chaves asbuildo', () => {
    const store = mockStorage({
      [LIBRARY_KEY]: '{"entries":[]}',
      [`${SESSION_PREFIX}abc`]: '{"id":"abc"}',
      unrelated: 'x'.repeat(10000),
    });
    const est = estimateAsbuildoStorage(store);
    assert.ok(est.keys >= 2);
    assert.ok(est.bytes > 0);
    assert.ok(!est.breakdown.some((b) => b.key === 'unrelated'));
  });

  it('evaluateStoragePressure soft e hard', () => {
    const ok = evaluateStoragePressure(1000);
    assert.equal(ok.level, 'ok');
    const soft = evaluateStoragePressure(STORAGE_SOFT_BYTES);
    assert.equal(soft.level, 'soft');
    assert.ok(soft.message.length > 10);
    assert.ok(soft.actions.length >= 1);
    const hard = evaluateStoragePressure(STORAGE_HARD_BYTES);
    assert.equal(hard.level, 'hard');
    assert.match(hard.message, /esgotado|quase/i);
  });

  it('formatStorageBytes', () => {
    assert.equal(formatStorageBytes(500), '500 B');
    assert.match(formatStorageBytes(2048), /KB/);
    assert.match(formatStorageBytes(3 * 1024 * 1024), /MB/);
  });

  it('UI e app wirem banner de cota', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    assert.match(html, /id="storage-quota-banner"/);
    assert.match(html, /id="storage-quota-banner-review"/);
    const app = readAppWiringSource(root);
    assert.match(app, /renderStorageQuotaBanner|refreshStorageQuotaBanners/);
    assert.match(app, /evaluateStoragePressure/);
    assert.ok(existsSync(join(root, 'js/ui/reviewPanels.js')));
    assert.ok(existsSync(join(root, 'js/domain/storageQuota.js')));
  });
});

describe('D-G1 perimeter', () => {
  it('listWallLengthsAsBuilt ignora N/A e sem asBuilt', () => {
    let s = createSession({ profileId: 'essential' });
    s = recordTripleMeasure(s, 'wall_1_length', 4000, 4000, 4000).session;
    s = recordTripleMeasure(s, 'wall_2_length', 3000, 3000, 3000).session;
    const walls = listWallLengthsAsBuilt(s);
    assert.equal(walls.length, 2);
    assert.equal(walls[0].mm, 4000);
  });

  it('opostos 4 paredes: alerta se delta > tol', () => {
    let s = createSession({ profileId: 'essential' });
    s = { ...s, toleranceMm: 10 };
    s = recordTripleMeasure(s, 'wall_1_length', 4000, 4000, 4000).session;
    s = recordTripleMeasure(s, 'wall_2_length', 3000, 3000, 3000).session;
    s = recordTripleMeasure(s, 'wall_3_length', 4100, 4100, 4100).session; // vs wall1 Δ100
    s = recordTripleMeasure(s, 'wall_4_length', 3000, 3000, 3000).session;
    const report = analyzePerimeterClosure(s, { toleranceMm: 10 });
    assert.equal(report.wallCount, 4);
    assert.equal(report.oppositePairs.length, 2);
    assert.ok(report.alerts.some((a) => a.code === 'opposite_walls'));
    assert.equal(report.ok, false);
  });

  it('opostos consistentes → ok', () => {
    let s = createSession({ profileId: 'essential' });
    s = recordTripleMeasure(s, 'wall_1_length', 4000, 4000, 4000).session;
    s = recordTripleMeasure(s, 'wall_2_length', 3000, 3000, 3000).session;
    s = recordTripleMeasure(s, 'wall_3_length', 4000, 4000, 4000).session;
    s = recordTripleMeasure(s, 'wall_4_length', 3000, 3000, 3000).session;
    const report = analyzePerimeterClosure(s, { toleranceMm: 10 });
    assert.equal(report.ok, true);
    assert.equal(report.alerts.filter((a) => a.severity === 'warn').length, 0);
    assert.match(report.summaryLine, /consistente/i);
  });

  it('gap P4 nunca comprime P2↔P5 como opostos', () => {
    let s = createSession({ profileId: 'essential' });
    s = recordTripleMeasure(s, 'wall_1_length', 4000, 4000, 4000).session;
    s = recordTripleMeasure(s, 'wall_2_length', 3000, 3000, 3000).session;
    s = recordTripleMeasure(s, 'wall_3_length', 4000, 4000, 4000).session;
    s = recordTripleMeasure(s, 'wall_5_length', 4500, 4500, 4500).session;
    const report = analyzePerimeterClosure(s);
    assert.equal(report.expectedWallCount, 4);
    assert.equal(report.topologyComplete, false);
    assert.deepEqual(report.missingWallIds, ['wall_4_length']);
    assert.ok(
      report.oppositePairs.some((pair) => pair.a === 'wall_1_length' && pair.b === 'wall_3_length')
    );
    assert.ok(
      !report.oppositePairs.some((pair) => pair.a === 'wall_2_length' && pair.b === 'wall_5_length')
    );
    assert.equal(report.ok, false);
  });

  it('polígono de 6 lados usa pares canônicos mesmo com inserção embaralhada', () => {
    let s = createSession({ profileId: 'generic' });
    s = setSurveyQuantity(s, 'wall', 6);
    for (const n of [6, 2, 4, 1, 5, 3]) {
      s = recordTripleMeasure(s, `wall_${n}_length`, 1000 + n, 1000 + n, 1000 + n).session;
    }
    const report = analyzePerimeterClosure(s, { toleranceMm: 10 });
    assert.equal(report.topologyComplete, true);
    assert.deepEqual(
      report.oppositePairs.map((pair) => [pair.a, pair.b]),
      [
        ['wall_1_length', 'wall_4_length'],
        ['wall_2_length', 'wall_5_length'],
        ['wall_3_length', 'wall_6_length'],
      ]
    );
  });

  it('ambiente em L com 6 paredes não gera falso-positivo "opostos" (achado #1 auditoria 2026-07-25)', () => {
    let s = createSession({ profileId: 'generic' });
    s = setSurveyQuantity(s, 'wall', 6);
    // Comprimentos plausíveis de um L: lados alternam H/V, então o
    // pareamento por índice (n vs n+3) compara lados perpendiculares —
    // nunca deveria virar alerta de inconsistência 'warn'.
    const lengths = [4000, 3000, 4000, 2000, 2000, 1000];
    for (let i = 0; i < lengths.length; i++) {
      const n = i + 1;
      s = recordTripleMeasure(s, `wall_${n}_length`, lengths[i], lengths[i], lengths[i]).session;
    }
    const report = analyzePerimeterClosure(s, { toleranceMm: 10 });
    assert.equal(report.topologyComplete, true);
    assert.equal(
      report.alerts.some((a) => a.code === 'opposite_walls'),
      false,
      'não deve gerar warn de "paredes opostas" para polígono em L (topologia não confiável)'
    );
    assert.ok(
      report.alerts.some((a) => a.code === 'non_rectangular_polygon' && a.severity === 'info'),
      'deve informar que a checagem automática de opostos não se aplica a este polígono'
    );
    assert.equal(report.ok, true);
    assert.match(report.summaryLine, /não retangular/i);
  });

  it('retângulo de 4 paredes continua gerando "opostos" warn normalmente (sem regressão)', () => {
    let s = createSession({ profileId: 'essential' });
    s = recordTripleMeasure(s, 'wall_1_length', 4000, 4000, 4000).session;
    s = recordTripleMeasure(s, 'wall_2_length', 3000, 3000, 3000).session;
    s = recordTripleMeasure(s, 'wall_3_length', 4200, 4200, 4200).session; // Δ200 vs wall_1
    s = recordTripleMeasure(s, 'wall_4_length', 3000, 3000, 3000).session;
    const report = analyzePerimeterClosure(s, { toleranceMm: 10 });
    assert.ok(report.alerts.some((a) => a.code === 'opposite_walls'));
    assert.equal(report.ok, false);
  });

  it('N/A mantém slot topológico incompleto', () => {
    let s = createSession({ profileId: 'essential' });
    s = recordTripleMeasure(s, 'wall_1_length', 4000, 4000, 4000).session;
    s = recordTripleMeasure(s, 'wall_2_length', 3000, 3000, 3000).session;
    s = recordTripleMeasure(s, 'wall_3_length', 4000, 4000, 4000).session;
    s = markMeasureAbsent(s, 'wall_4_length', 'parede não coletada');
    const report = analyzePerimeterClosure(s);
    assert.equal(report.topologyComplete, false);
    assert.deepEqual(report.missingWallIds, ['wall_4_length']);
  });

  it('HTML tem #perimeter-panel e reviewView renderiza', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    assert.match(html, /id="perimeter-panel"/);
    // D-P6: painel de perímetro na reviewView (não no monólito app)
    const review = readFileSync(join(root, 'js/ui/reviewView.js'), 'utf8');
    assert.match(review, /renderPerimeterPanel/);
    const app = readAppWiringSource(root);
    assert.match(app, /renderReviewStage/);
  });
});

describe('D-S3 sessionHistory', () => {
  it('push + list + restore sem data:image', () => {
    const store = mockStorage();
    let s = createSession();
    s = setBasicDescription(s, 'Cozinha teste snapshot');
    s = setWidePhoto(s, FAKE);
    s = recordTripleMeasure(s, 'wall_1_length', 3500, 3500, 3500).session;
    const r = pushSessionSnapshot(s, { reason: 'test', store });
    assert.equal(r.ok, true);
    assert.ok(r.snapshot?.id);
    const items = listSessionSnapshots(store);
    assert.equal(items.length, 1);
    assert.equal(items[0].reason, 'test');
    // lean: sem data URLs grandes
    const raw = store.getItem(SNAPSHOTS_KEY) || '';
    assert.ok(!raw.includes('data:image'));
    const restored = restoreSessionSnapshot(r.snapshot.id, store);
    assert.ok(restored);
    assert.equal(restored.measures.wall_1_length.asBuiltMm, 3500);
  });

  it('título do snapshot usa roomName (identidade), não o perfil', () => {
    const store = mockStorage();
    const s = { ...createSession(), roomName: 'Ambiente recovery E2E' };
    const r = pushSessionSnapshot(s, { reason: 'new-environment', store });
    assert.equal(r.ok, true);
    assert.equal(r.snapshot.title, 'Ambiente recovery E2E');
  });

  it('mergeSnapshotLists une por id e não perde o snapshot do outro lado', () => {
    const a = {
      id: 'snap_aaaaaa_11111',
      savedAt: '2026-09-05T10:00:00.000Z',
      sessionId: 'sess_a',
      session: { id: 'sess_a' },
    };
    const b = {
      id: 'snap_bbbbbb_22222',
      savedAt: '2026-09-05T11:00:00.000Z',
      sessionId: 'sess_b',
      session: { id: 'sess_b' },
    };
    const u = mergeSnapshotLists([a], [b]);
    assert.equal(u.length, 2);
    assert.ok(u.some((s) => s.id === a.id));
    assert.ok(u.some((s) => s.id === b.id));
  });

  it('measureCount igual entre Biblioteca (entryFromSession) e Central de recuperação (pushSessionSnapshot) — achado baixo auditoria 2026-07-25', () => {
    let s = createSession();
    s = setBasicDescription(s, 'Cozinha contagem');
    s = recordTripleMeasure(s, 'wall_1_length', 3000, 3000, 3000).session;
    s = markMeasureAbsent(s, 'wall_2_length', 'sem parede 2');
    // etapa só com nota (sem asBuiltMm/N/A) — antes era contada pela Central
    // de recuperação mas NÃO pela Biblioteca, gerando números diferentes
    // pra mesma sessão nas duas telas.
    s = recordStepNote(s, 'setup_photos', 'nota livre sem medida');

    const libraryEntry = entryFromSession(s);
    const store = mockStorage();
    const snap = pushSessionSnapshot(s, { reason: 'test', store });
    assert.equal(snap.ok, true);
    assert.equal(snap.snapshot.measureCount, libraryEntry.measureCount);
    assert.equal(libraryEntry.measureCount, 2); // wall_1 (número) + wall_2 (N/A); nota não conta
  });

  it('cap MAX_SNAPSHOTS', () => {
    const store = mockStorage();
    for (let i = 0; i < MAX_SNAPSHOTS + 3; i++) {
      let s = createSession();
      s = setBasicDescription(s, `snap ${i}`);
      pushSessionSnapshot(s, { reason: 'cap', store });
    }
    assert.equal(listSessionSnapshots(store).length, MAX_SNAPSHOTS);
  });

  it('app chama pushSessionSnapshot em Novo ambiente', () => {
    const app = readAppWiringSource(root);
    assert.match(app, /pushSessionSnapshot/);
    assert.match(app, /before_new_environment/);
  });
});

describe('D-S4 mergeImportedSession', () => {
  it('une medidas do import no ambiente aberto', () => {
    let cur = createSession();
    cur = setBasicDescription(cur, 'Aberto');
    cur = recordTripleMeasure(cur, 'wall_1_length', 4000, 4000, 4000).session;

    let imp = createSession();
    imp = setBasicDescription(imp, 'Arquivo');
    imp = recordTripleMeasure(imp, 'wall_2_length', 3000, 3000, 3000).session;

    const { session: merged, merge } = mergeImportedSession(cur, imp);
    assert.equal(merged.id, cur.id);
    assert.equal(merged.measures.wall_1_length.asBuiltMm, 4000);
    assert.equal(merged.measures.wall_2_length.asBuiltMm, 3000);
    assert.ok(merge);
  });

  it('UI tem modos explícitos de importação', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    assert.match(html, /id="import-mode-intake"/);
    assert.match(html, /id="import-mode-review"/);
    assert.match(html, /value="new"[^>]*selected/);
    assert.match(html, /value="replace"/);
    assert.match(html, /value="merge"/);
    const app = readAppWiringSource(root);
    assert.match(app, /mergeImportedSession/);
    assert.match(app, /replaceSessionInLibrary/);
    assert.match(app, /importSessionAsNew/);
    assert.match(app, /summarizeImportDiff/);
  });
});

describe('D-AI1 pins + D-P6 extract', () => {
  it('getXaiConfig pina modelos e schemaVersion', () => {
    const cfg = getXaiConfig({});
    assert.equal(cfg.chatModel, PINNED_XAI_CHAT_MODEL);
    assert.equal(cfg.imageModel, PINNED_XAI_IMAGE_MODEL);
    assert.equal(cfg.schemaVersion, SCOPE_ANALYSIS_SCHEMA_VERSION);
    assert.equal(cfg.baseUrl, 'https://api.x.ai/v1');
  });

  it('override env respeitado', () => {
    const cfg = getXaiConfig({ XAI_CHAT_MODEL: 'custom-chat', XAI_IMAGE_MODEL: 'custom-img' });
    assert.equal(cfg.chatModel, 'custom-chat');
    assert.equal(cfg.imageModel, 'custom-img');
  });

  it('xaiClient reexporta pins; infoTips extraído', () => {
    const xai = readFileSync(join(root, 'js/domain/xaiClient.js'), 'utf8');
    assert.match(xai, /SCOPE_ANALYSIS_SCHEMA_VERSION/);
    assert.match(xai, /schemaVersion/);
    assert.ok(existsSync(join(root, 'js/ui/infoTips.js')));
    const app = readAppWiringSource(root);
    assert.match(app, /from ['"][./]*ui\/infoTips\.js['"]/);
    assert.match(app, /from ['"][./]*ui\/reviewPanels\.js['"]/);
    // não deve redefinir wireInfoTips localmente
    assert.doesNotMatch(app, /function wireInfoTips\s*\(/);
  });
});
