import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

test('manual do app e documentos vigentes concordam sobre fotos inteligentes', () => {
  const sources = {
    help: read('js/ui/helpView.js'),
    readme: read('README.md'),
    field: read('docs/GUIA-DE-CAMPO.md'),
    manual: read('docs/DOCUMENTACAO.md'),
    pdfSource: read('scripts/gen-guia-campo-pdf.py'),
  };
  for (const [name, text] of Object.entries(sources)) {
    assert.match(text, /Cobertura fotográfica/i, `${name}: falta cobertura fotográfica`);
    assert.match(text, /Voltar ao original/i, `${name}: falta reset ao nível zero`);
    assert.match(text, /(4 cantos|quatro cantos)/i, `${name}: falta calibração da parede`);
    assert.match(
      text,
      /(não (valida|preenche|substitui)|nunca preenche)/i,
      `${name}: falta limite de precisão`
    );
  }
});

test('guia e documentação distinguem armazenamento de sessão e mídia', () => {
  for (const path of ['README.md', 'docs/GUIA-DE-CAMPO.md', 'docs/DOCUMENTACAO.md']) {
    const text = read(path);
    assert.match(text, /localStorage/);
    assert.match(text, /IndexedDB/);
  }
});

test('documentos vigentes não repetem o contrato raster substituído', () => {
  for (const path of ['README.md', 'docs/GUIA-DE-CAMPO.md']) {
    const text = read(path);
    assert.doesNotMatch(text, /Anotar[^\n]{0,120}vira (?:uma )?foto nova/i);
  }
});
