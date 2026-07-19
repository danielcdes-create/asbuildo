import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'index.html'), 'utf8');
const app = readFileSync(join(root, 'js/app.js'), 'utf8');

/** Campos de preenchimento que devem ter title= (tooltip nativo no hover). */
const FIELD_IDS = [
  'photo-input',
  'description',
  'surveyor',
  'cfg-unit',
  'cfg-precision',
  'cfg-locale',
  'cfg-object-order',
  'cfg-room-order',
  'tolerance',
  'r1',
  'r2',
  'r3',
  'measure-notes',
  'free-notes',
  'slope-p1',
  'slope-p2',
  'slope-L',
  'slope-dir',
  'export-mode',
  'export-text',
];

describe('tooltips orientativos (title) nos campos', () => {
  for (const id of FIELD_IDS) {
    it(`#${id} tem atributo title com texto útil`, () => {
      // aceita title em qualquer ordem de atributos no mesmo elemento
      const re = new RegExp(`id="${id}"[^>]*title="[^"]{20,}"|title="[^"]{20,}"[^>]*id="${id}"`);
      assert.match(html, re, `campo #${id} precisa de title descritivo no HTML`);
    });
  }

  it('app.js atualiza title das 3 leituras conforme a etapa', () => {
    assert.match(app, /\$\('r1'\)\.title/);
    assert.match(app, /\$\('r2'\)\.title/);
    assert.match(app, /\$\('r3'\)\.title/);
    assert.match(app, /Leitura 1 de 3|MESMO vão|MESMO lugar/);
  });

  it('textos de tooltip usam linguagem simples (sem jargão excessivo nos campos principais)', () => {
    assert.match(html, /foto de longe|cômodo inteiro/i);
    assert.match(html, /3 vezes|medir de novo/i);
    assert.match(html, /chão|piso/i);
  });
});
