import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFieldPhotoGuidance } from '../js/domain/fieldPhotoGuidance.js';

test('orienta enquadramentos específicos para vão, posição e conjunto da pia', () => {
  const opening = buildFieldPhotoGuidance({
    step: { id: 'window_1_width', title: 'Largura da janela' },
    attachmentCount: 0,
  });
  assert.equal(opening.kind, 'opening');
  assert.match(opening.shots.join(' '), /frontal/i);
  assert.match(opening.shots.join(' '), /profundidade|lateral/i);

  const position = buildFieldPhotoGuidance({
    step: { id: 'outlet_1_position_x', title: 'Posição X da tomada' },
    attachmentCount: 0,
  });
  assert.equal(position.kind, 'position');
  assert.match(position.shots.join(' '), /origem.*destino/i);

  const sink = buildFieldPhotoGuidance({
    step: { id: 'kitchen_sink_siphon_position', title: 'Sifão da pia' },
    attachmentCount: 0,
  });
  assert.equal(sink.kind, 'sink');
  assert.match(sink.shots.join(' '), /inferior|baixo/i);
});

test('prioriza restrição NÃO MEDIDO e reconhece evidência já vinculada', () => {
  const blocked = buildFieldPhotoGuidance({
    step: { id: 'niche_1_depth', title: 'Profundidade do nicho' },
    entry: { status: 'unmeasured', unmeasuredReason: 'fundo fechado' },
    attachmentCount: 0,
  });
  assert.equal(blocked.tone, 'warn');
  assert.match(blocked.status, /fotografe a restrição/i);

  const covered = buildFieldPhotoGuidance({
    step: { id: 'wall_1_length', title: 'Parede 1' },
    entry: { status: 'ok' },
    attachmentCount: 2,
    dimensionCount: 1,
  });
  assert.equal(covered.tone, 'ok');
  assert.match(covered.status, /2 fotos vinculadas/i);
  assert.match(covered.status, /1 cota editável/i);
});

test('mantém orientação genérica segura quando a etapa não tem família conhecida', () => {
  const result = buildFieldPhotoGuidance({
    step: { id: 'custom_note', title: 'Detalhe especial' },
    attachmentCount: 0,
  });
  assert.equal(result.kind, 'general');
  assert.equal(result.recommendedCount, 1);
  assert.match(result.shots[0], /contexto/i);
  assert.doesNotMatch(result.status, /concluída/i);
});
