import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';

import { createSyncStore } from '../scripts/sync-store.mjs';
import { createMeasurementPhotoJobs } from '../scripts/measurement-photo-jobs.mjs';
import { createSession, runSessionAudit, recordTripleMeasure } from '../js/domain/session.js';
import { buildSessionFile } from '../js/domain/sessionFile.js';
import { exportMeasuresCsv, exportDxfR12 } from '../js/domain/export.js';
import { homography, project } from '../js/domain/photoGeometry.js';
import {
  parseDatapoints,
  packDatapoint,
  TuyaDpType,
  createReassembler,
} from '../js/domain/tuyaBle.js';
import { systemHtml } from '../js/domain/uiSystemText.js';
import { guideEnFromPt } from '../js/domain/i18n-guide-en.js';
import { infoTipPair } from '../js/ui/infoTips.js';
import { createOnlineSyncGate } from '../js/app/controllers/onlineSyncGate.js';
import { createLaserRemoteController } from '../js/app/controllers/laserRemoteController.js';
import { readSettingsFromForm } from '../js/app/sessionHelpers.js';
import {
  strategySetForExtent,
  strategyOptionsForExtent,
  showsFinishedFloorThickness,
  scopeStrategyPatch,
  keepRoomChecklist,
} from '../js/domain/scopeFunnel.js';

const PNG_2X2_A =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR42mNk+M9QzwAEjDAGACCKAgX+4kS4AAAAAElFTkSuQmCC';
const PNG_2X2_B =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR42mP8z8BQzwAEjDAGACnKAgW4v12jAAAAAElFTkSuQmCC';

function assetPayloadFromDataUrl(id, dataUrl) {
  const bytes = Buffer.from(dataUrl.split(',')[1], 'base64');
  return {
    id,
    photoId: 'photo_valid_001',
    kind: 'original',
    mime: 'image/png',
    width: 2,
    height: 2,
    byteLength: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    createdAt: '2026-11-20T00:00:00.000Z',
    dataUrl,
  };
}

describe('Auditoria Adversarial 2026-11-20 — Regressões Críticas e Altas', () => {
  it('sync-store rejeita path traversal, bloqueia conflito de hash 409 e isola jornal corrompido em quarentena', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'asbuildo-adv-sync-'));
    try {
      const store = createSyncStore(tmp);
      const sess = createSession();
      sess.roomName = 'Sala Cofre';

      const putOk = await store.putSession({
        ...buildSessionFile(sess),
        expectedServerRevision: 0,
      });
      assert.equal(putOk.ok, true, putOk.error);

      const payloadA = assetPayloadFromDataUrl('asset_valid_001', PNG_2X2_A);
      const payloadB = assetPayloadFromDataUrl('asset_valid_001', PNG_2X2_B);

      const badTraversal = await store.putMeasurementAsset(sess.id, '../escape_asset', payloadA);
      assert.equal(badTraversal.ok, false);
      assert.equal(badTraversal.status, 400);

      const asset1 = await store.putMeasurementAsset(sess.id, 'asset_valid_001', payloadA);
      assert.equal(asset1.ok, true);

      const assetConflict = await store.putMeasurementAsset(sess.id, 'asset_valid_001', payloadB);
      assert.equal(assetConflict.ok, false);
      assert.equal(assetConflict.status, 409);

      await fs.writeFile(path.join(tmp, 'session-commit-journal.json'), '{corrupted-json', 'utf8');
      const healedPut = await store.putSession({
        ...buildSessionFile({ ...sess, roomName: 'Sala Cofre Recuperada' }),
        expectedServerRevision: 1,
      });
      assert.equal(healedPut.ok, true);
      const files = await fs.readdir(tmp);
      assert.ok(files.some((f) => f.startsWith('session-commit-journal.json.corrupt.')));
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('measurement-photo-jobs marca job órfão em estado sending como outcome_unknown sem reenviar cobrança incerta', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'asbuildo-adv-jobs-'));
    let providerCalls = 0;
    try {
      const sessionId = 'sess_orphan_job_01';
      const requestId = 'req_orphan_job_01';
      await fs.writeFile(
        path.join(tmp, `${sessionId}.${requestId}.json`),
        JSON.stringify({
          requestId,
          sessionId,
          photoId: 'photo_001',
          sourceSha256: 'b'.repeat(64),
          state: 'sending',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          bodyHash: 'a'.repeat(64),
        }),
        'utf8'
      );

      const jobs = createMeasurementPhotoJobs(tmp, {
        provider: async () => {
          providerCalls += 1;
          throw new Error('should_never_be_called');
        },
      });
      const status = await jobs.get(sessionId, requestId);
      assert.equal(status.state, 'outcome_unknown');
      assert.equal(providerCalls, 0);
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('runSessionAudit preserva status recollect em leituras divergentes sem promover asBuiltMm inválido', () => {
    let session = createSession();
    const rec = recordTripleMeasure(session, 'pro_ceiling_height_default', 2600, 2600, 2650);
    session = rec.session;
    assert.equal(session.measures.pro_ceiling_height_default.status, 'recollect');
    assert.equal(session.measures.pro_ceiling_height_default.needsRecollect, true);
    assert.equal(session.measures.pro_ceiling_height_default.asBuiltMm, null);

    const audited = runSessionAudit(session);
    const after = audited.session.measures.pro_ceiling_height_default;
    assert.equal(after.status, 'recollect');
    assert.equal(after.needsRecollect, true);
    assert.equal(after.asBuiltMm, null);
  });

  it('exportMeasuresCsv e exportDxfR12 neutralizam injeção de fórmulas e quebras de linha de controle', () => {
    let session = createSession();
    session.roomName = 'Sala\r\n0\nEOF';
    session = recordTripleMeasure(session, 'pro_ceiling_height_default', 2700, 2700, 2700).session;
    session.measures.pro_ceiling_height_default.notes = "  =CMD|'/C calc'!A0\r\nLinha2";
    const steps = [
      {
        id: 'pro_ceiling_height_default',
        kind: 'measure',
        section: 'Pé-direito',
        title: '\t@SUM(1,2)',
      },
    ];

    const csv = exportMeasuresCsv(session, steps);
    assert.doesNotMatch(csv, /(?:^|,)"?=CMD/m);
    assert.doesNotMatch(csv, /(?:^|,)"?\t@SUM/m);
    assert.match(csv, /'  =CMD/);

    const dxf = exportDxfR12(session, steps);
    const eofMatches = dxf.match(/^EOF$/gm) || [];
    assert.equal(eofMatches.length, 1, 'DXF deve conter exatamente um marcador EOF final');
  });

  it('homography preserva orientação canônica nos 4 cantos e project rejeita ponto atrás da câmera', () => {
    const src = [
      { u: 0.1, v: 0.85 },
      { u: 0.9, v: 0.82 },
      { u: 0.82, v: 0.15 },
      { u: 0.18, v: 0.18 },
    ];
    const dst = [
      { u: 0, v: 0 },
      { u: 3000, v: 0 },
      { u: 3000, v: 2600 },
      { u: 0, v: 2600 },
    ];
    const H = homography(src, dst);
    for (let i = 0; i < 4; i++) {
      const p = project(H, src[i]);
      assert.ok(Math.abs(p.u - dst[i].u) < 1e-3);
      assert.ok(Math.abs(p.v - dst[i].v) < 1e-3);
    }
    assert.throws(
      () => project([1, 0, 0, 0, 1, 0, 1, 0, -1], { u: 0.5, v: 0 }),
      /horizonte|plano/i
    );
  });

  it('tuyaBle rejeita datapoints malformados/truncados e varints inválidos no reassembler', () => {
    const valid = packDatapoint(9, TuyaDpType.VALUE, 2450);
    const parsed = parseDatapoints(valid);
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].value, 2450);

    // VALUE com 2 bytes em vez de 4
    assert.throws(
      () => parseDatapoints(Uint8Array.of(9, TuyaDpType.VALUE, 2, 0x09, 0x92)),
      /quatro bytes/i
    );
    // BOOL com valor > 1
    assert.throws(() => parseDatapoints(Uint8Array.of(1, TuyaDpType.BOOL, 1, 2)), /BOOL inválido/i);
    // Declara mais bytes do que o buffer possui
    assert.throws(() => parseDatapoints(Uint8Array.of(9, TuyaDpType.RAW, 10, 1, 2)), /mais bytes/i);

    const reassembler = createReassembler();
    // Varint de 6 bytes com bit de continuação infinito
    assert.equal(reassembler.feed(Uint8Array.of(0x80, 0x80, 0x80, 0x80, 0x80, 0x01)), null);
  });

  it('systemHtml preserva atributos HTML, guideEnFromPt respeita fronteira de palavra e infoTipPair escapa atributos', () => {
    const htmlEn = systemHtml('en-US');
    const rendered = htmlEn`<div data-label="Parede 1" class="card">Nenhum ponto para comparar.</div>`;
    assert.match(rendered, /data-label="Parede 1"/);
    assert.match(rendered, /No points to compare\./);

    const enStep = guideEnFromPt('Quarto intimo lateral');
    assert.doesNotMatch(enStep, /Intimo/);

    const tip = infoTipPair('tip-"xss\'<1>', 'Ajuda "especial" <x>', '<p>Corpo</p>');
    assert.doesNotMatch(tip.btn, /aria-controls="tip-"xss/);
    assert.match(tip.btn, /&quot;xss&#39;&lt;1&gt;/);
    assert.match(tip.btn, /aria-label="Ajuda &quot;especial&quot; &lt;x&gt;"/);
  });

  it('onlineSyncGate drena chamadas enfileiradas mesmo após falha da execução em voo', async () => {
    let callCount = 0;
    const seenPhotos = [];
    let releaseFirst;
    const firstGate = new Promise((_, reject) => {
      releaseFirst = reject;
    });

    const gate = createOnlineSyncGate(async ({ includePhoto }) => {
      callCount += 1;
      seenPhotos.push(includePhoto);
      if (callCount === 1) return firstGate;
      return { ok: true, run: callCount, includePhoto };
    });

    const p1 = gate.syncOnlineNow({ includePhoto: false });
    const p2 = gate.syncOnlineNow({ includePhoto: true });
    releaseFirst(new Error('network_blip'));

    await assert.rejects(p1, /network_blip/);
    const res2 = await p2;
    assert.deepEqual(res2, { ok: true, run: 2, includePhoto: true });
    assert.deepEqual(seenPhotos, [false, true]);
  });

  it('laserRemoteController libera Promise pendente imediatamente ao cancelar sem vazar timer', async () => {
    const statuses = [];
    const ctrl = createLaserRemoteController({
      laser: {
        isConnected: () => true,
        getDeviceState: () => ({ requiresReconnect: false, unitRaw: 118 }),
        getCapabilities: () => ({ triggerSingleMeasure: 'verified' }),
        cancelAcquisition: () => {},
        triggerSingleMeasure: () => new Promise(() => {}), // nunca resolve sozinho
      },
      getContext: () => ({
        sessionId: 's1',
        measureId: 'pro_wall_1_length',
        slot: 'reading1',
        draftRevisionId: 'rev1',
        physicalContextFingerprint: 'fp1',
        connectionEpoch: 'ep1',
        reference: { mode: 'rear', source: 'userConfirmed', confirmedAt: '2026-11-20T00:00:00Z' },
      }),
      applyReading: () => {},
      onStatus: (msg) => statuses.push(msg),
      onChanged: () => {},
    });

    const pending = ctrl.measure();
    assert.equal(ctrl.isBusy(), true);
    ctrl.cancel('Cancelado pelo operador.');
    await pending;
    assert.equal(ctrl.isBusy(), false);
    assert.ok(statuses.some((s) => s.includes('Cancelado pelo operador.')));
  });

  it('readSettingsFromForm preserva zero explícito e ignora string vazia sem coagir para 0', () => {
    const emptyMap = {
      tolerance: { value: '' },
      'cfg-material-thickness': { value: '' },
      'cfg-edge-band': { value: '   ' },
    };
    const fromEmpty = readSettingsFromForm((id) => emptyMap[id] || null);
    assert.equal(fromEmpty.toleranceMm, 5);
    assert.equal(fromEmpty.materialThicknessMm, undefined);
    assert.equal(fromEmpty.edgeBandMm, undefined);

    const zeroMap = {
      tolerance: { value: '0' },
      'cfg-material-thickness': { value: '0' },
      'cfg-edge-band': { value: '0' },
    };
    const fromZero = readSettingsFromForm((id) => zeroMap[id] || null);
    assert.equal(fromZero.toleranceMm, 0);
    assert.equal(fromZero.materialThicknessMm, 0);
    assert.equal(fromZero.edgeBandMm, 0);
  });

  it('scopeFunnel preserva estratégias de obra/cômodo e checklist deduplicado sem mutar sessões', () => {
    assert.equal(strategySetForExtent('work'), 'grouping');
    assert.equal(strategySetForExtent('room'), 'focus');
    assert.equal(strategySetForExtent('invalid'), 'none');
    assert.deepEqual(strategyOptionsForExtent('work'), ['room_queue', 'continuous_plan']);
    assert.deepEqual(strategyOptionsForExtent('room'), ['wall', 'perimeter', 'niche']);
    assert.deepEqual(strategyOptionsForExtent(null), []);
    assert.equal(showsFinishedFloorThickness('subfloor'), true);
    assert.equal(showsFinishedFloorThickness('existing'), false);
    assert.equal(scopeStrategyPatch('work', 'room_queue')?.guideViewMode, 'pro');
    assert.equal(scopeStrategyPatch('room', 'wall')?.projectKind, 'wall');
    assert.equal(scopeStrategyPatch('room', 'unknown'), null);
    assert.equal(scopeStrategyPatch('other', 'wall'), null);
    const checklist = keepRoomChecklist(
      [
        { id: 'r1', title: 'Sala' },
        { id: 'r1', title: 'Duplicada' },
      ],
      { id: 'r2', roomName: 'Cozinha' }
    );
    assert.deepEqual(checklist.rooms, [
      { id: 'r1', title: 'Sala' },
      { id: 'r2', title: 'Cozinha' },
    ]);
    assert.equal(checklist.merged, false);
  });
});
