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
  const scoped = { ...session, guideViewMode: session.guideViewMode || 'pro' };
  renderFreeGuideList({
    $: (id) => (id === 'free-guide-list' ? host : null),
    session: scoped,
    steps: () => getAllSteps(scoped.surveyScope),
    measureSteps: () => getMeasureSteps(scoped.surveyScope),
    fmt: (mm) => (mm == null ? '' : `${mm}`),
    escapeHtml,
    onOpenStep: () => {},
    proMode: true,
  });
  return host.innerHTML;
}

describe('lista Pro — boundPhoto e extras opcionais na UI', () => {
  it('anexo em Fotos gerais e croqui tira FALTA da foto amarrada', () => {
    let s = setGuideViewMode(createSession({ profileId: 'living' }), 'pro');
    s = addProWall(s).session;
    const wide = addWidePhoto(s, { dataUrl: jpeg, fileName: 'ampla.jpg' });
    assert.equal(wide.ok, true);
    s = wide.session;
    const before = renderList(s);
    assert.match(before, /Pelo menos uma foto ampla amarrada/);
    assert.match(before, /Falta/i);
    const att = addStepAttachment(s, 'setup_photos', { dataUrl: jpeg, fileName: 'croqui.jpg' });
    assert.equal(att.ok, true);
    const after = renderList(att.session);
    assert.doesNotMatch(after, /Pelo menos uma foto ampla amarrada/);
  });

  it('sem opt-in, mesa/tapete/desnível/tomada não aparecem como Pendente', () => {
    let s = setGuideViewMode(createSession({ profileId: 'living' }), 'pro');
    s = addProWall(s).session;
    const html = renderList(s);
    assert.doesNotMatch(html, /tag-missing[\s\S]{0,80}Mesa 1/);
    assert.doesNotMatch(html, /Pendente[\s\S]{0,120}Mesa 1/);
    assert.doesNotMatch(html, /Pendente[\s\S]{0,120}Tapete 1/);
    assert.doesNotMatch(html, /Pendente[\s\S]{0,80}Par no piso/);
    assert.doesNotMatch(html, /Pendente[\s\S]{0,80}Tomada 1/);
    assert.match(html, /Tem mesa/);
    assert.match(html, /Tem tapete/);
    assert.match(html, /desnível de piso/i);
    assert.match(html, /tomadas/i);
    const steps = getMeasureSteps(s.surveyScope);
    const tableId = steps.find((st) => parseCountableStep(st.id)?.kind === 'table')?.id;
    assert.ok(tableId);
    s = optIntoSurveyKind(s, 'table');
    const opted = renderList(s);
    assert.match(opted, /Mesa 1/);
    assert.match(opted, /Pendente/);
  });
});
