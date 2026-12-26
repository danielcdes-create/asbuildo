/**
 * Fase 1 UI/UX — Ajustes fora do fluxo, chip de padrões, progresso, autosave, nome.
 * Exercita funções/DOM shipped (sem reimplementar a UI no teste).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { createSession, setSessionSettings, setBasicDescription } from '../js/domain/session.js';
import { createProjectSettings, formatStandardsChip } from '../js/domain/settings.js';
import { deriveSessionTitle } from '../js/domain/sessionLibrary.js';
import { formatGuideProgress, t } from '../js/domain/i18n.js';
import { updateGuideProgress } from '../js/ui/guideView.js';
import { fillSettingsFormFromSession, renderStandardsChip } from '../js/ui/intakeView.js';
import { recordStepNote } from '../js/domain/session.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'index.html'), 'utf8');
const guideView = readFileSync(join(root, 'js/ui/guideView.js'), 'utf8');
const domShell = readFileSync(join(root, 'js/app/shell/domShell.js'), 'utf8');
const libraryUi = readFileSync(join(root, 'js/app/shell/libraryUi.js'), 'utf8');
const guideHandlers = readFileSync(join(root, 'js/app/shell/guideHandlers.js'), 'utf8');

/**
 * Extrai o painel de intake (home/escopo) sem o painel de Ajustes.
 * @param {string} source
 */
function intakePanelHtml(source) {
  const start = source.indexOf('id="panel-intake"');
  const end = source.indexOf('id="panel-guide"');
  assert.ok(start >= 0 && end > start, 'painel intake e guide devem existir');
  return source.slice(start, end);
}

/**
 * @param {string} source
 */
function settingsPanelHtml(source) {
  const start = source.indexOf('id="panel-settings"');
  assert.ok(start >= 0, 'painel Ajustes deve existir');
  return source.slice(start);
}

describe('UI Fase 1 — Ajustes fora do Levantamento', () => {
  it('painel Ajustes existe com controles globais editáveis', () => {
    const settings = settingsPanelHtml(html);
    assert.match(html, /id="panel-settings"/);
    assert.match(html, /id="btn-open-settings"/);
    assert.match(settings, /id="cfg-unit"/);
    assert.match(settings, /id="cfg-precision"/);
    assert.match(settings, /id="tolerance"/);
    assert.match(settings, /id="cfg-material-thickness"/);
    assert.match(settings, /id="cfg-edge-band"/);
    assert.match(settings, /id="privacy-center"/);
    assert.match(settings, /id="recovery-center"/);
    assert.match(settings, /id="glossary-settings"/);
  });

  it('Escopo/Levantamento (panel-intake) não tem campos editáveis de config global', () => {
    const intake = intakePanelHtml(html);
    assert.doesNotMatch(intake, /id="cfg-unit"/);
    assert.doesNotMatch(intake, /id="cfg-precision"/);
    assert.doesNotMatch(intake, /id="tolerance"/);
    assert.doesNotMatch(intake, /id="cfg-material-thickness"/);
    assert.doesNotMatch(intake, /id="cfg-edge-band"/);
    assert.doesNotMatch(intake, /id="cfg-locale"/);
    assert.doesNotMatch(intake, /id="cfg-object-order"/);
    assert.doesNotMatch(intake, /id="privacy-center"/);
    assert.doesNotMatch(intake, /id="btn-clear-all-data"/);
    // Chip somente-leitura + atalho para Ajustes
    assert.match(intake, /id="standards-chip"/);
    assert.match(intake, /id="standards-chip-text"/);
    assert.match(intake, /id="btn-open-settings-from-chip"/);
  });

  it('formatStandardsChip reflete settings reais (função shipped)', () => {
    const chip = formatStandardsChip(
      createProjectSettings({
        unit: 'mm',
        precisionMm: 1,
        objectDimOrder: 'LPA',
        toleranceMm: 5,
        materialThicknessMm: 18,
        edgeBandMm: 0.4,
      }),
      { locale: 'pt-BR' }
    );
    assert.match(chip, /mm/);
    assert.match(chip, /1 mm/);
    assert.match(chip, /L×P×A/);
    assert.match(chip, /tol\.\s*5 mm/);
    assert.match(chip, /chapa 18/);
    assert.match(chip, /fita 0,4/);
  });

  it('renderStandardsChip + fillSettingsFormFromSession usam DOM shipped', () => {
    /** @type {Record<string, any>} */
    const nodes = {
      tolerance: { value: '' },
      'cfg-unit': { value: '' },
      'cfg-precision': { value: '' },
      'cfg-locale': { value: '' },
      'cfg-object-order': { value: '' },
      'cfg-room-order': { value: '' },
      'cfg-material-thickness': { value: '' },
      'cfg-edge-band': { value: '' },
      'settings-tooltip': { textContent: '' },
      'standards-chip-text': { textContent: '' },
      'standards-chip-label': { textContent: '' },
      'btn-open-settings-from-chip': { textContent: '' },
    };
    const $ = (id) => nodes[id] || null;
    let session = createSession();
    session = setSessionSettings(session, {
      unit: 'cm',
      precisionMm: 5,
      toleranceMm: 8,
      materialThicknessMm: 15,
      edgeBandMm: 1,
      objectDimOrder: 'CLA',
    });
    fillSettingsFormFromSession($, session);
    assert.equal(nodes['cfg-unit'].value, 'cm');
    assert.equal(nodes['cfg-precision'].value, '5');
    assert.equal(nodes.tolerance.value, '8');
    assert.equal(nodes['cfg-material-thickness'].value, '15');
    renderStandardsChip($, session);
    assert.match(nodes['standards-chip-text'].textContent, /cm/);
    assert.match(nodes['standards-chip-text'].textContent, /5 mm/);
    assert.match(nodes['standards-chip-text'].textContent, /tol\.\s*8 mm/);
    assert.match(nodes['standards-chip-text'].textContent, /chapa 15/);
    assert.ok(nodes['btn-open-settings-from-chip'].textContent.length > 0);
  });
});

describe('UI Fase 1 — barra de topo e progresso de pontos', () => {
  it('index.html tem barra fixa com ambiente, progresso e ✓ salvo', () => {
    assert.match(html, /id="app-topbar"/);
    assert.match(html, /id="topbar-env-name"/);
    assert.match(html, /id="topbar-progress-text"/);
    assert.match(html, /id="topbar-save-status"/);
    assert.match(html, /✓ salvo|chrome\.saveStatus\.saved/);
    assert.match(domShell, /updateAppChrome/);
    assert.match(domShell, /setSaveStatus/);
    assert.match(domShell, /measureProgressForSession/);
    assert.match(domShell, /deriveSessionTitle/);
  });

  it('microcopy de progresso não usa Resolvidas (medidas ou N/A)', () => {
    const label = formatGuideProgress({ done: 0, total: 25, profileId: 'essential' }, 'pt-BR');
    assert.match(label, /Concluídos 0 de 25/);
    assert.doesNotMatch(label, /Resolvidas \(medidas ou N\/A\)/);
    assert.match(
      t('guide.progress.aria', 'pt-BR', { done: '0', total: '25', pct: '0' }),
      /pontos de medida/
    );
  });

  it('updateGuideProgress usa contagem de pontos e string Concluídos', () => {
    /** @type {Record<string, any>} */
    const nodes = {
      'progress-label': { textContent: '' },
      'progress-bar': { style: { width: '' } },
      'progress-bar-wrap': {
        attrs: {},
        setAttribute(k, v) {
          this.attrs[k] = v;
        },
        getAttribute(k) {
          return this.attrs[k] ?? null;
        },
      },
      'progress-live': { textContent: '' },
    };
    updateGuideProgress((id) => nodes[id] || null, {
      done: 12,
      total: 25,
      profileId: 'kitchen_service',
    });
    assert.match(nodes['progress-label'].textContent, /Concluídos 12 de 25/);
    assert.equal(nodes['progress-bar'].style.width, '48%');
  });

  it('cabeçalho de etapa separa ponto de medida vs preparação (não Etapa k de roteiro total)', () => {
    assert.match(guideView, /guide\.pointCounter/);
    assert.match(guideView, /guide\.prepCounter/);
    assert.match(guideView, /kind === ['"]measure['"]/);
    // nextBtn nunca recebe o rótulo "Ir à revisão" (só guide.nextStep)
    assert.doesNotMatch(guideView, /textContent\s*=\s*[^;]*Ir à revisão/);
    assert.match(guideView, /guide\.nextStep/);
    assert.equal(
      t('guide.pointCounter', 'pt-BR', { section: 'Paredes', current: '7', total: '25' }),
      'Paredes · ponto 7 de 25'
    );
  });
});

describe('UI Fase 1 — autosave e navegação', () => {
  it('HTML não tem botão Salvar anotação; shell usa queueNoteAutosave', () => {
    assert.doesNotMatch(html, /id="btn-save-note"/);
    assert.doesNotMatch(html, /Salvar anotação/);
    assert.doesNotMatch(html, /Sai do guia sem apagar medidas/i);
    assert.match(domShell, /queueNoteAutosave/);
    assert.match(domShell, /free-notes.*input|queueNoteAutosave/);
    const readingDraft = readFileSync(join(root, 'js/app/shell/guideReadingDraft.js'), 'utf8');
    assert.match(readingDraft, /function queueNoteAutosave\(/);
  });

  it('recordStepNote (caminho de persist das anotações) grava sem botão', () => {
    let session = createSession();
    session = recordStepNote(session, 'setup_safety', 'capacete ok');
    assert.equal(session.measures.setup_safety?.notes, 'capacete ok');
  });

  it('Ir à revisão permanece botão separado; next não vira Ir à revisão', () => {
    assert.match(html, /id="btn-to-review"/);
    assert.match(html, /id="btn-next"/);
    assert.doesNotMatch(guideView, /textContent\s*=\s*[^;]*Ir à revisão/);
    assert.match(guideView, /nextBtn\.textContent = t\('guide\.nextStep'/);
    // Shell shipped: não esconde #btn-to-review no último passo do Guiado
    // (antes: isLastWizardStep → hidden; next desabilitado = sem saída).
    assert.doesNotMatch(guideHandlers, /isLastWizardStep/);
    assert.match(guideHandlers, /btn-to-review[\s\S]{0,80}remove\(\s*['"]hidden['"]\s*\)/);
  });
});

describe('UI Fase 1 — novo ambiente com nome obrigatório', () => {
  it('diálogo de nome + chips no HTML; createNewEnvironmentWithName no shell', () => {
    assert.match(html, /id="new-env-dialog"/);
    assert.match(html, /id="new-env-name"/);
    assert.match(html, /new-env-chip/);
    assert.match(html, /data-name="Cozinha"/);
    assert.match(libraryUi, /createNewEnvironmentWithName/);
    assert.match(libraryUi, /name_required|envNameRequired|basicDescription/);
    assert.match(domShell, /openNewEnvironmentDialog/);
  });

  it('deriveSessionTitle + createSession: perfil essential não vira nome', () => {
    const s = createSession({ profileId: 'essential' });
    assert.equal(deriveSessionTitle(s), 'Sem nome');
    const named = setBasicDescription(s, 'Banheiro suíte');
    assert.equal(deriveSessionTitle(named), 'Banheiro suíte');
  });
});
