import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSession,
  hydrateSession,
  recordTripleMeasure,
  setGuideViewMode,
} from '../js/domain/session.js';
import {
  addSurveyProject,
  beginSurveyProject,
  projectMeasureId,
  selectSurveyProject,
} from '../js/domain/surveyProjects.js';
import { addProWall, toggleProWallDetail } from '../js/domain/proSequence.js';
import { auditAndRepairSession } from '../js/domain/audit.js';
import { measureStepsForSession, stepsForSession } from '../js/app/sessionHelpers.js';
import { focusedProWallHtml } from '../js/ui/focusedProWallView.js';
import { updateGuideProgress } from '../js/ui/guideView.js';
import { renderHelpContent } from '../js/ui/helpView.js';
import {
  renderFloorPlanPanel,
  renderPerimeterPanel,
  renderProElevationsPanel,
  renderProfileElevationsPanel,
} from '../js/ui/reviewPanels.js';

const escapeHtml = (value) =>
  String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
const wallHtml = (session) =>
  focusedProWallHtml({
    session,
    $: () => null,
    escapeHtml,
    fmt: (mm) => `${mm} mm`,
    onOpenMeasure() {},
    onReview() {},
  });

function seedSiblingRoom() {
  let session = beginSurveyProject(createSession(), 'room');
  session = setGuideViewMode(session, 'pro');
  const wall = addProWall(session);
  session = recordTripleMeasure(wall.session, wall.item.lengthMeasureId, 9000, 9000, 9000).session;
  session = recordTripleMeasure(session, 'pro_ceiling_height_default', 4200, 4200, 4200).session;
  return { session, roomWall: wall.item };
}

test('single wall Professional mode survives selection and hydration with only its own field IDs', () => {
  const { session: room, roomWall } = seedSiblingRoom();
  let first = addSurveyProject(room, { kind: 'wall', name: 'Parede da cama' });
  const firstId = first.activeProjectId;
  first = setGuideViewMode(first, 'pro');
  const widthId = projectMeasureId(firstId, 'width_1');
  first = recordTripleMeasure(first, widthId, 3000, 3001, 3000).session;
  first = { ...first, currentStepId: widthId };
  let sibling = addSurveyProject(first, { kind: 'wall', name: 'Parede da TV' });
  sibling = setGuideViewMode(sibling, 'pro');
  sibling = recordTripleMeasure(
    sibling,
    projectMeasureId(sibling.activeProjectId, 'width_1'),
    1500,
    1500,
    1500
  ).session;
  const restored = hydrateSession(selectSurveyProject(sibling, firstId));
  assert.equal(restored.guideViewMode, 'pro');
  assert.equal(restored.currentStepId, widthId);
  assert.equal(restored.measures[widthId].asBuiltMm, 3000.3);
  assert.equal(restored.measures[roomWall.lengthMeasureId].asBuiltMm, 9000);
  assert.deepEqual(restored.proSequence, room.proSequence);
  assert.ok(stepsForSession(restored).every((step) => step.id.startsWith(`target_${firstId}::`)));
  assert.ok(
    measureStepsForSession(restored).every((step) => step.id.startsWith(`target_${firstId}::`))
  );
  const html = wallHtml(restored);
  assert.match(html, /pro-focused-wall/);
  assert.match(html, /Parede da cama/);
  assert.match(html, /3000.3 mm/);
  assert.doesNotMatch(html, /9000|1500|Fechar perímetro|Primeira parede|Próxima parede/);
});

test('single wall review draws the wall project and hides the room perimeter', () => {
  const { session: room } = seedSiblingRoom();
  let wall = setGuideViewMode(
    addSurveyProject(room, { kind: 'wall', name: 'Parede frontal' }),
    'pro'
  );
  const id = wall.activeProjectId;
  for (const [field, value] of [
    ['width_1', 3100],
    ['height_1', 2700],
    ['back_depth_lower_left', 400],
  ])
    wall = recordTripleMeasure(wall, projectMeasureId(id, field), value, value, value).session;
  const host = () => ({
    innerHTML: '',
    hiddenClasses: new Set(),
    classList: {
      add(name) {
        this.hidden = name;
      },
      remove() {},
    },
    removeAttribute() {},
    ownerDocument: {
      getElementById() {
        return null;
      },
    },
  });
  const plan = host(),
    front = host(),
    profile = host(),
    perimeter = host();
  renderFloorPlanPanel(plan, wall, measureStepsForSession(wall));
  renderProElevationsPanel(front, wall);
  renderProfileElevationsPanel(profile, wall);
  renderPerimeterPanel(perimeter, wall);
  assert.match(front.innerHTML, /3[.,]?100/);
  assert.match(front.innerHTML, /2[.,]?700/);
  assert.match(profile.innerHTML, /400/);
  for (const panel of [plan, front, profile])
    assert.doesNotMatch(panel.innerHTML, /9[.,]?000|4[.,]?200/);
  assert.equal(perimeter.innerHTML, '');
  assert.equal(perimeter.classList.hidden, 'hidden');
});

test('a room route warning remains on its room survey instead of becoming a single wall defect', () => {
  const seeded = seedSiblingRoom();
  let room = toggleProWallDetail(seeded.session, seeded.roomWall.id, 'baseboard', true);
  const baseboard = room.proSequence.find((item) => item.id === seeded.roomWall.id).baseboard;
  for (const [id, value] of [
    [baseboard.startMeasureId, 500],
    [baseboard.endMeasureId, 300],
  ])
    room = recordTripleMeasure(room, id, value, value, value).session;
  assert.ok(
    auditAndRepairSession(room, { autoFix: false }).findings.some(
      (finding) => finding.code === 'PRO_BASEBOARD_EXTENT'
    )
  );
  const focused = setGuideViewMode(
    addSurveyProject(room, { kind: 'wall', name: 'Parede independente' }),
    'pro'
  );
  const audited = auditAndRepairSession(focused, { autoFix: false });
  assert.ok(!audited.findings.some((finding) => finding.code === 'PRO_BASEBOARD_EXTENT'));
  assert.deepEqual(audited.session.proSequence, room.proSequence);
  assert.equal(audited.session.measures[baseboard.startMeasureId].asBuiltMm, 500);
  assert.equal(audited.session.measures[baseboard.endMeasureId].asBuiltMm, 300);
  const measureMode = auditAndRepairSession(setGuideViewMode(focused, 'list'), { autoFix: false });
  assert.equal(measureMode.session.guideViewMode, 'pro');
  assert.ok(!measureMode.findings.some((finding) => finding.code === 'orphan_measure'));
});

test('undefined measurement scope is announced in PT/EN and restores measured progress once defined', () => {
  for (const locale of ['pt-BR', 'en-US']) {
    const attributes = {};
    const nodes = {
      'progress-label': { textContent: '' },
      'progress-bar': { style: { width: '' } },
      'progress-bar-wrap': {
        setAttribute(name, value) {
          attributes[name] = value;
        },
        removeAttribute(name) {
          delete attributes[name];
        },
      },
      'progress-live': { textContent: '' },
    };
    const $ = (id) => nodes[id] || null;
    updateGuideProgress($, {
      done: 2,
      total: 4,
      measured: 1,
      na: 1,
      profileId: 'essential',
      locale,
    });
    assert.equal(attributes['aria-valuenow'], '50');
    updateGuideProgress($, { done: 0, total: 0, profileId: 'essential', locale });
    const expected =
      locale === 'en-US'
        ? 'Measurement scope still needs to be defined.'
        : 'Escopo de medidas ainda a definir.';
    assert.equal(nodes['progress-label'].textContent, expected);
    assert.equal(attributes['aria-valuetext'], expected);
    assert.equal(nodes['progress-live'].textContent, expected);
    assert.ok(!Object.hasOwn(attributes, 'aria-valuenow'));
    assert.equal(nodes['progress-bar'].style.width, '0%');
    nodes['progress-live'].textContent = '';
    updateGuideProgress($, { done: 0, total: 0, profileId: 'essential', locale });
    assert.equal(nodes['progress-live'].textContent, '');
    updateGuideProgress($, {
      done: 2,
      total: 4,
      measured: 1,
      na: 1,
      profileId: 'essential',
      locale,
    });
    assert.equal(attributes['aria-valuenow'], '50');
    assert.equal(nodes['progress-bar'].style.width, '50%');
    assert.match(nodes['progress-label'].textContent, /1 (de|of) 4/);
    assert.match(nodes['progress-label'].textContent, /1 N\/A/);
    assert.match(nodes['progress-live'].textContent, /1 (de|of) 4/);
  }
});

test('help explains a single wall without a capture-mode menu', () => {
  const help = {
    innerHTML: '',
    querySelector() {
      return { value: '', hidden: false, textContent: '', addEventListener() {}, focus() {} };
    },
    querySelectorAll() {
      return [{ textContent: '', hidden: false, open: false }];
    },
  };
  renderHelpContent(help, 'pt-BR');
  assert.match(help.innerHTML, /Parede avulsa, nicho, pia, cortina e persiana/);
  assert.match(help.innerHTML, /sem exigir o perímetro do cômodo/);
  assert.doesNotMatch(help.innerHTML, /Como você vai medir|Sair do Profissional|escolha Medir/);
  renderHelpContent(help, 'en-US');
  assert.match(help.innerHTML, /single wall/);
  assert.match(help.innerHTML, /without requiring the room perimeter/);
  assert.doesNotMatch(help.innerHTML, /Choose an available mode|switch between Measure/);
});
