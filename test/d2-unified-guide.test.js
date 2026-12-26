/**
 * Captura única em Profissional. `wizard` e `list` hidratam para `pro`
 * e não há menu de modo na interface.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import {
  createSession,
  hydrateSession,
  setGuideViewMode,
  normalizeGuideViewMode,
} from '../js/domain/session.js';
import { createSessionWithFirstRunDefaults } from '../js/app/sessionHelpers.js';
import { normalizeProjectState } from '../js/domain/surveyProjects.js';
import { getStepById } from '../js/domain/guide.js';
import { localizeGuideStep } from '../js/domain/i18n.js';

/** Frases que ainda ofereceriam um menu de modo de coleta. */
const CAPTURE_MODE_CHOICE =
  /2 cards|dois cartões|Como você vai medir|\*\*como medir\*\*|Qual modo escolher|escolha Medir ou Profissional|Medir \/ Profissional|Sair do \*\*Profissional\*\*|Default: sessão nova → Medir|badge \+ Alterar/i;

/** Texto visível do PDF. A fonte do guia é um subconjunto; o leitor usa o ToUnicode. */
function extractPdfText(pdfPath) {
  return execFileSync(
    'python',
    [
      '-X',
      'utf8',
      '-c',
      'import fitz,sys; doc=fitz.open(sys.argv[1]); print("\\n".join(page.get_text() for page in doc))',
      pdfPath,
    ],
    { encoding: 'utf8' }
  );
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('captura profissional única', () => {
  it('normalizeGuideViewMode grava só pro', () => {
    const s = createSession();
    assert.equal(normalizeGuideViewMode('wizard', s), 'pro');
    assert.equal(normalizeGuideViewMode('list', s), 'pro');
    assert.equal(normalizeGuideViewMode('pro', s), 'pro');
    assert.equal(normalizeGuideViewMode('xyz', s), 'pro');
    assert.equal(normalizeGuideViewMode(undefined, s), 'pro');
  });

  it('setGuideViewMode ignora wizard e não cria percurso', () => {
    const before = createSession();
    const s = setGuideViewMode(before, 'wizard');
    assert.equal(s.guideViewMode, 'pro');
    assert.deepEqual(s.proSequence, before.proSequence);
    assert.deepEqual(s.measures, before.measures);
  });

  it('hydrateSession promove wizard, list e legado sem campo para pro', () => {
    const fromWizard = hydrateSession({
      ...createSession(),
      guideViewMode: 'wizard',
    });
    assert.equal(fromWizard.guideViewMode, 'pro');
    assert.deepEqual(fromWizard.proSequence, []);
    const legacy = { ...createSession() };
    delete legacy.guideViewMode;
    assert.equal(hydrateSession(legacy).guideViewMode, 'pro');
    assert.equal(
      hydrateSession({ ...createSession(), guideViewMode: 'nope' }).guideViewMode,
      'pro'
    );
    assert.equal(hydrateSession({ ...createSession(), guideViewMode: 'pro' }).guideViewMode, 'pro');
    assert.equal(
      hydrateSession({ ...createSession(), guideViewMode: 'list' }).guideViewMode,
      'pro'
    );
  });

  it('createSession e first-run nascem em pro', () => {
    assert.equal(createSession().guideViewMode, 'pro');
    assert.equal(createSessionWithFirstRunDefaults().guideViewMode, 'pro');
    assert.equal(createSessionWithFirstRunDefaults({ getItem: () => null }).guideViewMode, 'pro');
  });

  it('UI não oferece menu Medir / Profissional nem Guiado', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    assert.doesNotMatch(html, /id="btn-capture-mode-list"/);
    assert.doesNotMatch(html, /id="btn-capture-mode-pro"/);
    assert.doesNotMatch(html, /id="btn-capture-mode-wizard"/);
    assert.doesNotMatch(html, /id="btn-guide-mode-wizard"/);
    assert.doesNotMatch(html, /id="new-env-mode-wizard"/);
    assert.doesNotMatch(html, /id="new-env-mode-list"/);
    assert.doesNotMatch(html, /id="new-env-mode-pro"/);
    assert.doesNotMatch(html, /Como você vai medir/);
    assert.doesNotMatch(html, /Guiado ⟷ Lista livre/);
    assert.match(html, /id="new-env-kind"/);
  });

  it('normalizeProjectState grava pro no registro do projeto', () => {
    const state = normalizeProjectState({
      surveyProjects: [
        { id: 'whole', kind: 'room', name: 'Levantamento', guideViewMode: 'wizard' },
      ],
      activeProjectId: 'whole',
    });
    assert.equal(state.surveyProjects[0].guideViewMode, 'pro');
  });

  it('ajuda e guia de campo não mandam escolher outro modo', () => {
    const help = readFileSync(join(root, 'js/ui/helpView.js'), 'utf8');
    const guia = readFileSync(join(root, 'docs/GUIA-DE-CAMPO.md'), 'utf8');
    const pdf = extractPdfText(join(root, 'docs/GUIA-DE-CAMPO.pdf'));
    assert.doesNotMatch(help, /escolha Medir ou Profissional|Sair do Profissional|use Alterar/i);
    assert.doesNotMatch(guia, CAPTURE_MODE_CHOICE);
    assert.match(guia, /primeiro projeto/);
    assert.match(guia, /não pede modo de coleta/);
    assert.ok(pdf.length > 500, 'o PDF do guia precisa ter texto extraível');
    assert.doesNotMatch(
      pdf,
      /2 cards|dois cartões|Como você vai medir|Qual modo escolher|escolha Medir ou Profissional|Medir \/ Profissional|Sair do Profissional|sessão nova → Medir|badge \+ Alterar/i
    );
    assert.match(pdf, /primeiro projeto/);
    assert.match(pdf, /não pede modo de coleta/);
  });

  it('a convenção entregue não ensina Guiado, Lista ou Medir como modo', () => {
    const raw = getStepById('setup_survey_convention');
    assert.ok(raw);
    for (const locale of ['pt-BR', 'en-US']) {
      const step = localizeGuideStep(raw, locale);
      const shipped = [step.why, step.how, step.toolTip].join('\n');
      assert.match(shipped, locale === 'pt-BR' ? /ordem do percurso/ : /route order/);
      assert.match(shipped, locale === 'pt-BR' ? /ângulo real/ : /actual angle/);
      assert.doesNotMatch(
        shipped,
        /Guiado|Lista livre|\bLista\b|modo Medir|\bMedir\b|Modo Profissional/
      );
    }
  });
});
