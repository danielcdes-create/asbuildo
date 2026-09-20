import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildFieldPhotoGuidance } from '../js/domain/fieldPhotoGuidance.js';

const root = join(import.meta.dirname, '..');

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

test('Foto recomendada fica dentro do i de Fotos desta etapa', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  const att = html.indexOf('id="info-step-att"');
  const guide = html.indexOf('id="step-photo-guidance"');
  const attEnd = html.indexOf('</div>', guide);
  assert.ok(att > 0 && guide > att && attEnd > guide);
  assert.ok(html.lastIndexOf('id="info-step-att"', guide) === att);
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
