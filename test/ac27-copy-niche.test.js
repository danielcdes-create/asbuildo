/**
 * AC27-03 e AC27-07: a ajuda usa o mesmo rótulo Recomendável da parede,
 * e a estratégia de nicho não confirma cavidade.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { t } from '../js/domain/i18n.js';
import { scopeStrategyPatch } from '../js/domain/scopeFunnel.js';
import { collectionPresentation } from '../js/domain/interventionChecklist.js';
import { createSession } from '../js/domain/session.js';
import {
  activeSurveyProject,
  applyInterventionPreset,
  beginSurveyProject,
  projectSteps,
} from '../js/domain/surveyProjects.js';
import { renderHelpContent } from '../js/ui/helpView.js';

const root = join(import.meta.dirname, '..');

function helpHost() {
  return {
    innerHTML: '',
    querySelector() {
      return { value: '', hidden: false, textContent: '', addEventListener() {}, focus() {} };
    },
    querySelectorAll() {
      return [{ textContent: '', hidden: false, open: false }];
    },
  };
}

test('ajuda e rótulo do nicho separam recomendável de vão', () => {
  const help = helpHost();
  renderHelpContent(help, 'pt-BR');
  assert.match(help.innerHTML, /Em parede ou nicho, o recomendável vazio[\s\S]{0,240}Recomendável/);
  assert.match(help.innerHTML, /nicho para guarda-roupa/);
  assert.doesNotMatch(help.innerHTML, /Vão \/ nicho/);
  assert.doesNotMatch(help.innerHTML, /Opening \/ niche/);

  const pt = t('scope.focus.niche', 'pt-BR');
  const en = t('scope.focus.niche', 'en-US');
  assert.equal(pt, 'Nicho para guarda-roupa');
  assert.equal(en, 'Wardrobe niche');
  assert.notEqual(pt, 'Vão / nicho');
  assert.notEqual(en, 'Opening / niche');

  const page = readFileSync(join(root, 'index.html'), 'utf8');
  assert.match(page, /value="niche"\s+data-i18n="scope\.focus\.niche">Nicho para guarda-roupa/);
  assert.doesNotMatch(page, /Vão \/ nicho/);
  assert.doesNotMatch(page, /Opening \/ niche/);

  let wall = beginSurveyProject(createSession(), 'wall');
  wall = applyInterventionPreset(wall, 'tv_panel');
  const recommended = projectSteps(wall).find((step) => step.id.endsWith('::clearance_front'));
  const optionalDiag = projectSteps(wall).find((step) => step.id.endsWith('::diagonal_a'));
  assert.equal(collectionPresentation(recommended, 'missing').label, 'Recomendável');
  assert.equal(collectionPresentation(optionalDiag, 'missing').label, 'Opcional');
  assert.match(help.innerHTML, new RegExp(collectionPresentation(recommended, 'missing').label));
});

test('estratégia de nicho grava o kind e deixa o fundo por confirmar', () => {
  const patch = scopeStrategyPatch('room', 'niche');
  assert.equal(patch.projectKind, 'niche');
  assert.equal(patch.locationKind, 'room');
  assert.equal(Object.hasOwn(patch, 'placement'), false);
  assert.notEqual(patch.placement, 'cavity');

  const session = beginSurveyProject(createSession(), patch.projectKind);
  const project = activeSurveyProject(session);
  assert.equal(project.kind, 'niche');
  assert.notEqual(project.intervention?.placement, 'cavity');

  const steps = projectSteps(session);
  const backs = steps.filter((step) => step.id.includes('back_depth'));
  assert.equal(backs.filter((step) => step.required).length, 0);
  const lower = steps.find((step) => step.id.endsWith('::back_depth_lower_left'));
  assert.equal(lower.required, false);
  assert.equal(lower.resolvedRequirement, 'confirm');
});
