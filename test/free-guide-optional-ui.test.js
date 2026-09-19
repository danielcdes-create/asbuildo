/**
 * Lista Pro: boundPhoto na conferência; extras sem PENDENTE até opt-in.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSession,
  addStepAttachment,
  addWidePhoto,
  optIntoSurveyKind,
  setGuideViewMode,
} from '../js/domain/session.js';
import { addProWall } from '../js/domain/proSequence.js';
import { getMeasureSteps, getAllSteps } from '../js/domain/guide.js';
import { renderFreeGuideList } from '../js/ui/freeGuideView.js';
import { parseCountableStep } from '../js/domain/profiles.js';
import { addSurveyProject } from '../js/domain/surveyProjects.js';
import { measureStepsForSession, stepsForSession } from '../js/app/sessionHelpers.js';

const jpeg = `data:image/jpeg;base64,${Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
  0x00, 0x01, 0x00, 0x00, 0xff, 0xd9,
]).toString('base64')}`;

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderList(session) {
  const host = {
    innerHTML: '',
    querySelectorAll() {
      return [];
    },
  };
  const prerequisites = {
    innerHTML: '',
    querySelectorAll() {
      return [];
    },
  };
  const scoped = { ...session, guideViewMode: session.guideViewMode || 'pro' };
  renderFreeGuideList({
    $: (id) => {
      if (id === 'free-guide-list') return host;
      if (id === 'free-guide-prerequisites') return prerequisites;
      return null;
    },
    session: scoped,
    steps: () => getAllSteps(scoped.surveyScope),
    measureSteps: () => getMeasureSteps(scoped.surveyScope),
    fmt: (mm) => (mm == null ? '' : `${mm}`),
    escapeHtml,
    onOpenStep: () => {},
    proMode: true,
  });
  return { measures: host.innerHTML, prerequisites: prerequisites.innerHTML };
}

describe('lista Pro — boundPhoto e extras opcionais na UI', () => {
  it('anexo em Fotos gerais e croqui preserva a conferência de fotos', () => {
    let s = setGuideViewMode(createSession({ profileId: 'living' }), 'pro');
    s = addProWall(s).session;
    const wide = addWidePhoto(s, { dataUrl: jpeg, fileName: 'ampla.jpg' });
    assert.equal(wide.ok, true);
    s = wide.session;
    const before = renderList(s);
    assert.match(before.prerequisites, /Fotos gerais e croqui/);
    const att = addStepAttachment(s, 'setup_photos', { dataUrl: jpeg, fileName: 'croqui.jpg' });
    assert.equal(att.ok, true);
    const after = renderList(att.session);
    assert.match(after.prerequisites, /Fotos gerais e croqui/);
    assert.doesNotMatch(after.prerequisites, /Obrigatório para planejar/);
  });

  it('sem opt-in, mesa/tapete/desnível/tomada não aparecem como Pendente', () => {
    let s = setGuideViewMode(createSession({ profileId: 'living' }), 'pro');
    s = addProWall(s).session;
    const html = renderList(s);
    assert.doesNotMatch(html.measures, /tag-missing[\s\S]{0,80}Mesa 1/);
    assert.doesNotMatch(html.measures, /Pendente[\s\S]{0,120}Mesa 1/);
    assert.doesNotMatch(html.measures, /Pendente[\s\S]{0,120}Tapete 1/);
    assert.doesNotMatch(html.measures, /Pendente[\s\S]{0,80}Par no piso/);
    assert.doesNotMatch(html.measures, /Pendente[\s\S]{0,80}Tomada 1/);
    assert.doesNotMatch(html.measures, /Tem mesa/);
    assert.doesNotMatch(html.measures, /Tem tapete/);
    const steps = getMeasureSteps(s.surveyScope);
    const tableId = steps.find((st) => parseCountableStep(st.id)?.kind === 'table')?.id;
    assert.ok(tableId);
    s = optIntoSurveyKind(s, 'table');
    const opted = renderList(s);
    assert.match(opted.measures, /Mesa 1/);
    assert.match(opted.measures, /Pendente/);
  });

  it('projeto focado não mostra conferência de Escopo na lista de Medir', () => {
    const s = addSurveyProject(createSession(), { name: 'Nicho da suíte', kind: 'niche' });
    const host = {
      innerHTML: '',
      querySelectorAll() {
        return [];
      },
    };
    const prerequisites = {
      innerHTML: '',
      querySelectorAll() {
        return [];
      },
    };
    renderFreeGuideList({
      $: (id) => {
        if (id === 'free-guide-list') return host;
        if (id === 'free-guide-prerequisites') return prerequisites;
        return null;
      },
      session: s,
      steps: () => stepsForSession(s),
      measureSteps: () => measureStepsForSession(s),
      fmt: (mm) => (mm == null ? '' : `${mm}`),
      escapeHtml,
      onOpenStep: () => {},
    });
    assert.doesNotMatch(prerequisites.innerHTML, /Obrigatório para planejar/);
    assert.doesNotMatch(prerequisites.innerHTML, /Tipo de medição/);
    assert.doesNotMatch(prerequisites.innerHTML, /Estado do piso/);
    assert.doesNotMatch(prerequisites.innerHTML, /Limites e origem/);
    assert.doesNotMatch(prerequisites.innerHTML, /Largura disponível/);
    assert.doesNotMatch(prerequisites.innerHTML, /Profundidade livre/);
    assert.match(host.innerHTML, /Largura disponível/);
    assert.match(host.innerHTML, /Nicho/);
  });

  it('mostra preparação antes da área de outras medidas, sem lista de Escopo', () => {
    let s = setGuideViewMode(createSession({ profileId: 'living' }), 'pro');
    s = addProWall(s).session;
    const rendered = renderList(s);
    assert.doesNotMatch(rendered.prerequisites, /Obrigatório para planejar/);
    assert.match(rendered.prerequisites, /Preparação e segurança/);
    assert.doesNotMatch(rendered.measures, /Obrigatório para planejar|Preparação e segurança/);
  });
});
