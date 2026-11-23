import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

function pdfGuideSource() {
  const generator = read('scripts/gen-guia-campo-pdf.py');
  // The PDF now shares the actual Markdown source instead of maintaining a
  // duplicate literal document inside Python. Keep the source wiring guarded.
  assert.match(generator, /SOURCE = ROOT \/ "docs" \/ "GUIA-DE-CAMPO\.md"/);
  assert.match(generator, /def build\(source_path: Path = SOURCE/);
  assert.match(generator, /markdown = (?:SOURCE|source_path)\.read_text\(encoding="utf-8"\)/);
  assert.match(generator, /guide_flowables\(markdown\)/);
  return read('docs/GUIA-DE-CAMPO.md');
}

test('manual do app e documentos vigentes concordam sobre fotos inteligentes', () => {
  const sources = {
    help: read('js/ui/helpView.js'),
    readme: read('README.md'),
    field: read('docs/GUIA-DE-CAMPO.md'),
    manual: read('docs/DOCUMENTACAO.md'),
    pdfSource: pdfGuideSource(),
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

test('GUIA e ajuda descrevem Escopo em duas faixas e Falta vs Atenção', () => {
  const field = read('docs/GUIA-DE-CAMPO.md');
  const help = read('js/ui/helpView.js');
  const pdfSrc = pdfGuideSource();
  for (const [name, text] of [
    ['guia', field],
    ['help', help],
    ['pdf', pdfSrc],
  ]) {
    assert.match(text, /Ajustar depois/, `${name}: falta Ajustar depois`);
  }
  assert.match(field, /Obrigatório para medir/);
  assert.match(pdfSrc, /Obrigatório para medir/);
  assert.match(help, /faixa obrigatória/);
  assert.match(field, /\*\*Falta\*\* \(vermelho\).*Atenção/s);
  assert.match(help, /Falta.*vermelho/s);
  assert.match(help, /Atenção.*amarelo/s);
  assert.match(pdfSrc, /\*\*Falta\*\* \(vermelho\)/);
});

test('README e DOCUMENTACAO não congelam contagem velha de módulos domain/ui', () => {
  const domain = readdirSync(join(root, 'js/domain')).filter((f) => f.endsWith('.js')).length;
  const ui = readdirSync(join(root, 'js/ui')).filter((f) => f.endsWith('.js')).length;
  const readme = read('README.md');
  const manual = read('docs/DOCUMENTACAO.md');
  assert.doesNotMatch(readme, /55 módulos de lógica pura/);
  assert.doesNotMatch(manual, /por isso 55 arquivos de `js\/domain\/`/);
  assert.doesNotMatch(manual, /views puras \(15 arquivos\)/);
  assert.match(readme, new RegExp(`${domain} módulos`));
  assert.match(manual, new RegExp(`${domain} (arquivos|módulos)`));
  assert.match(manual, new RegExp(`${ui} arquivos`));
});
