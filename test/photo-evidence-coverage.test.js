import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../js/domain/session.js';
import { buildPhotoEvidenceCoverage } from '../js/domain/photoEvidenceCoverage.js';

test('cobertura distingue restrição sem prova, recomendação e etapa coberta', () => {
  const session = createSession();
  session.measures = {
    blocked: { status: 'unmeasured', attachments: [], evidenceRef: 'sem acesso' },
    door: { status: 'ok', asBuiltMm: 800, attachments: [] },
    sink: {
      status: 'ok',
      asBuiltMm: 1200,
      attachments: [
        { id: 'a1', measurementPhotoId: 'mp_1', fileName: 'frente.jpg', dataUrl: '', addedAt: '' },
        { id: 'a2', measurementPhotoId: 'mp_2', fileName: 'lado.jpg', dataUrl: '', addedAt: '' },
      ],
    },
  };
  const report = buildPhotoEvidenceCoverage(session, [
    { id: 'blocked', title: 'Ponto inacessível' },
    { id: 'door', title: 'Largura da porta' },
    { id: 'sink', title: 'Pia e sifão' },
  ]);
  assert.deepEqual(
    { required: report.required, recommended: report.recommended, covered: report.covered },
    { required: 1, recommended: 1, covered: 1 }
  );
  assert.equal(report.rows.find((row) => row.stepId === 'blocked').state, 'required');
  assert.equal(report.rows.find((row) => row.stepId === 'door').recommendedCount, 2);
});

test('foto ampla ligada ao ponto entra na cobertura desse ponto', () => {
  const session = createSession();
  session.measures = {
    blocked: { status: 'unmeasured', attachments: [], evidenceRef: 'sem acesso' },
  };
  session.widePhotos = [
    {
      id: 'wide_1',
      dataUrl:
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      fileName: 'ampla.png',
      addedAt: '',
      stepId: 'blocked',
    },
  ];
  const report = buildPhotoEvidenceCoverage(session, [
    { id: 'blocked', title: 'Ponto inacessível' },
  ]);
  assert.equal(report.required, 0);
  assert.equal(report.rows.find((row) => row.stepId === 'blocked')?.photoCount, 1);
});

test('etapa geral pendente não vira ruído na revisão', () => {
  const session = createSession();
  session.measures.note = { status: 'pending', attachments: [] };
  assert.equal(
    buildPhotoEvidenceCoverage(session, [{ id: 'note', title: 'Observação' }]).rows.length,
    0
  );
});
