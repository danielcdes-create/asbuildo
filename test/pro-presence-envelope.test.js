/**
 * Envelope Pro vs extras: pé-direito/rebaixo na parede; viga ≠ gesso.
 * Achado de campo 2026-09-07 (área de serviço: 3 alturas + rebaixo na janela).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSession, OPTIONAL_UNTIL_OPTIN_KINDS } from '../js/domain/session.js';
import { addProWall } from '../js/domain/proSequence.js';
import { ELEMENT_TYPE_SPECS, buildImageMap } from '../js/domain/elementCatalog.js';
import {
  presenceQuestionFor,
  preferredPresenceStepId,
  sessionHasProWall,
  PRO_PRESENCE_COUNT_KEYS,
} from '../js/ui/freeGuideView.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('presença Pro — envelope vs extra', () => {
  it('sem parede Pro não pergunta Tem X?', () => {
    const s = createSession({ profileId: 'generic' });
    assert.equal(sessionHasProWall(s), false);
  });

  it('depois da primeira parede a presença pode aparecer', () => {
    const s = addProWall(createSession({ profileId: 'generic' })).session;
    assert.equal(sessionHasProWall(s), true);
  });

  it('mesa, tapete, desnível e instalações entram no envelope Tem X?', () => {
    for (const kind of ['table', 'rug', 'floor_pair', 'outlet']) {
      assert.equal(OPTIONAL_UNTIL_OPTIN_KINDS.has(kind), true, kind);
      assert.equal(PRO_PRESENCE_COUNT_KEYS.has(kind), true, kind);
    }
    assert.match(presenceQuestionFor('table'), /mesa/i);
    assert.match(presenceQuestionFor('rug'), /tapete/i);
    assert.match(presenceQuestionFor('floor_pair'), /desnível|piso/i);
    assert.match(presenceQuestionFor('outlet'), /tomada/i);
    assert.equal(PRO_PRESENCE_COUNT_KEYS.has('custom'), false);
  });

  it('viga não se confunde com forro de gesso na pergunta', () => {
    assert.match(presenceQuestionFor('beam'), /concreto|aço/i);
    assert.match(presenceQuestionFor('beam'), /gesso/i);
    assert.doesNotMatch(presenceQuestionFor('beam'), /aparentes neste cômodo/i);
  });

  it('Sim em viga abre a queda, não a largura de seção', () => {
    const sections = [
      {
        section: 'B',
        items: [
          { id: 'beam_1_width', kind: 'missing' },
          { id: 'beam_1_drop', kind: 'missing' },
          { id: 'beam_1_to_wall', kind: 'missing' },
        ],
      },
    ];
    assert.equal(preferredPresenceStepId('beam', sections, 'beam_1_width'), 'beam_1_drop');
    assert.equal(preferredPresenceStepId('pillar', sections, 'pillar_1_width'), 'pillar_1_width');
  });

  it('CSS: checkbox de acabamento não herda width 100%', () => {
    const css = readFileSync(join(root, 'css/styles.css'), 'utf8');
    assert.match(css, /input:not\(\[type='checkbox'\]\):not\(\[type='radio'\]\)/);
    assert.match(css, /\.pending-finishes input\[type='checkbox'\][\s\S]{0,180}width:\s*1\.25rem/);
    assert.match(css, /#panel-guide\.is-collecting \.step-image[\s\S]{0,120}width:\s*100%/);
    assert.doesNotMatch(css, /#panel-guide\.is-collecting \.step-image[\s\S]{0,80}width:\s*auto/);
  });

  it('ilustração de viga não reusa SVG de pilar', () => {
    const beam = ELEMENT_TYPE_SPECS.find((t) => t.typeId === 'beam');
    assert.ok(beam);
    const images = beam.components[0].dims.map((d) => d.image);
    assert.deepEqual(images, [
      'assets/guide/beam_width.svg',
      'assets/guide/beam_drop.svg',
      'assets/guide/beam_to_wall.svg',
    ]);
    for (const img of images) {
      assert.doesNotMatch(img, /pillar/);
      assert.ok(readFileSync(join(root, img), 'utf8').length > 80);
      assert.match(readFileSync(join(root, img), 'utf8'), /viga/i);
      assert.doesNotMatch(readFileSync(join(root, img), 'utf8'), /Pilar/);
    }
    const map = buildImageMap();
    assert.equal(map.beam_1_width, 'assets/guide/beam_width.svg');
    assert.equal(map.beam_1_drop, 'assets/guide/beam_drop.svg');
  });
});
