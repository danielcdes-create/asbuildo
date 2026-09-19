/**
 * D2: Guiado e Lista livre unificados em Medir (`list`).
 * wizard é alias legado; Profissional permanece paralelo.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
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

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('D2 Medir unificado', () => {
  it('normalizeGuideViewMode mapeia wizard e lixo para list; pro sobrevive', () => {
    const s = createSession();
    assert.equal(normalizeGuideViewMode('wizard', s), 'list');
    assert.equal(normalizeGuideViewMode('list', s), 'list');
    assert.equal(normalizeGuideViewMode('pro', s), 'pro');
    assert.equal(normalizeGuideViewMode('xyz', s), 'list');
    assert.equal(normalizeGuideViewMode(undefined, s), 'list');
  });

  it('setGuideViewMode(wizard) grava list', () => {
    const s = setGuideViewMode(createSession(), 'wizard');
    assert.equal(s.guideViewMode, 'list');
  });

  it('hydrateSession promove wizard e legado sem campo para list', () => {
    const fromWizard = hydrateSession({
      ...createSession(),
      guideViewMode: 'wizard',
    });
    assert.equal(fromWizard.guideViewMode, 'list');
    const legacy = { ...createSession() };
    delete legacy.guideViewMode;
    assert.equal(hydrateSession(legacy).guideViewMode, 'list');
    assert.equal(
      hydrateSession({ ...createSession(), guideViewMode: 'nope' }).guideViewMode,
      'list'
    );
    assert.equal(hydrateSession({ ...createSession(), guideViewMode: 'pro' }).guideViewMode, 'pro');
  });

  it('createSession e first-run nascem em list', () => {
    assert.equal(createSession().guideViewMode, 'list');
    assert.equal(createSessionWithFirstRunDefaults().guideViewMode, 'list');
    assert.equal(createSessionWithFirstRunDefaults({ getItem: () => null }).guideViewMode, 'list');
  });

  it('UI de captura tem Medir e Profissional, sem toggle Guiado ⟷ Lista', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    assert.match(html, /id="btn-capture-mode-list"/);
    assert.match(html, /id="btn-capture-mode-pro"/);
    assert.doesNotMatch(html, /id="btn-capture-mode-wizard"/);
    assert.doesNotMatch(html, /id="btn-guide-mode-wizard"/);
    assert.doesNotMatch(html, /id="new-env-mode-wizard"/);
    assert.match(html, /id="new-env-mode-list"/);
    const listCard = html.slice(
      html.indexOf('id="new-env-mode-list"'),
      html.indexOf('id="new-env-mode-pro"')
    );
    assert.match(listCard, />Medir</);
    assert.doesNotMatch(html, /Guiado ⟷ Lista livre/);
  });

  it('normalizeProjectState não reexporta wizard no registro do projeto', () => {
    const state = normalizeProjectState({
      surveyProjects: [
        { id: 'whole', kind: 'room', name: 'Levantamento', guideViewMode: 'wizard' },
      ],
      activeProjectId: 'whole',
    });
    assert.equal(state.surveyProjects[0].guideViewMode, 'list');
  });

  it('DOCUMENTACAO viva descreve Medir/Profissional, não o diagrama Guiado/Lista/Pro', () => {
    const doc = readFileSync(join(root, 'docs/DOCUMENTACAO.md'), 'utf8');
    const flow = doc.slice(doc.indexOf('0. HOME'), doc.indexOf('### Gate obrigatório'));
    assert.doesNotMatch(flow, /Guiado\/Lista\/Pro/);
    assert.match(flow, /Medir \/ Pro/);
    assert.match(doc, /Nos dois modos,/);
  });
});
