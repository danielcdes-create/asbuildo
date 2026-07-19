import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getAllSteps } from '../js/domain/guide.js';
import { GUIDE_STEP_IMAGES } from '../js/domain/guideImages.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('ilustrações do guia (assets SVG)', () => {
  it('arquivos referenciados existem no disco', () => {
    const paths = new Set(Object.values(GUIDE_STEP_IMAGES));
    for (const rel of paths) {
      const full = join(root, rel);
      assert.equal(existsSync(full), true, `faltando ${rel}`);
      const body = readFileSync(full, 'utf8');
      assert.match(body, /<svg/i);
    }
  });

  it('todas as etapas do guia têm imagem e o arquivo existe', () => {
    for (const s of getAllSteps()) {
      assert.ok(s.image, s.id);
      assert.equal(existsSync(join(root, s.image)), true, s.image);
    }
  });
});
