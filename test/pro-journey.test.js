import { drawingColor } from '../js/domain/drawingPalette.js';
import { renderProGuideView } from '../js/ui/proGuideView.js';
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, setGuideViewMode, recordTripleMeasure } from '../js/domain/session.js';
import {
  addProWall,
  addProOpening,
  toggleProWallDetail,
  normalizeProSequence,
  wallDetailMeasureIds,
  stepsFromProSequence,
  walkProSequence,
} from '../js/domain/proSequence.js';
import { generateProWallElevationSvg } from '../js/domain/proElevationView.js';
import { createAppStore } from '../js/app/store.js';
import { createProSequenceController } from '../js/app/controllers/proSequenceController.js';
import { auditAndRepairSession } from '../js/domain/audit.js';
import { exportMeasuresCsv } from '../js/domain/export.js';

function fixture() {
  const wall = addProWall(setGuideViewMode(createSession({ profileId: 'essential' }), 'pro'));
  let session = toggleProWallDetail(wall.session, wall.item.id, 'baseboard', true);
  const values = {
    pro_wall_1_length: 4000,
    pro_ceiling_height_default: 2800,
    pro_wall_1_baseboard_start: 0,
    pro_wall_1_baseboard_end: 3500,
    pro_wall_1_baseboard_height: 100,
    pro_wall_1_baseboard_thickness: 15,
  };
  for (const [id, value] of Object.entries(values)) {
    const result = recordTripleMeasure(session, id, value, value, value);
    assert.ok(result.result.ok, id);
    session = result.session;
  }
  return session;
}
it('rodapé parcial mantém posições no reload, nas etapas, no SVG e no CSV', () => {
  const session = fixture();
  const wall = normalizeProSequence(JSON.parse(JSON.stringify(session.proSequence)))[0];
  assert.equal(wall.baseboard.startMeasureId, 'pro_wall_1_baseboard_start');
  assert.equal(wallDetailMeasureIds(wall, 'baseboard').length, 4);
  const steps = stepsFromProSequence(session);
  assert.ok(steps.some((step) => step.id === wall.baseboard.endMeasureId));
  const svg = generateProWallElevationSvg(session, wall, walkProSequence(session));
  assert.match(svg, /class="pev-baseboard"/);
  assert.match(svg, new RegExp('fill="' + drawingColor('baseboard') + '"'));
  assert.match(svg, /3\.500/);
  assert.match(exportMeasuresCsv(session, steps), /pro_wall_1_baseboard_end,[^\n]*,3500,/);
});
it('rodapé legado não ganha posições inventadas', () => {
  const session = fixture();
  delete session.proSequence[0].baseboard.startMeasureId;
  delete session.proSequence[0].baseboard.endMeasureId;
  const wall = normalizeProSequence(session.proSequence)[0];
  assert.equal(wallDetailMeasureIds(wall, 'baseboard').length, 2);
  assert.doesNotMatch(
    generateProWallElevationSvg(session, wall, walkProSequence(session)),
    /class="pev-baseboard"/
  );
});
it('rodapé fora da parede é sinalizado na revisão e desenha a parte que cabe', () => {
  let session = fixture();
  session = recordTripleMeasure(session, 'pro_wall_1_baseboard_end', 5000, 5000, 5000).session;
  const audit = auditAndRepairSession(session);
  assert.ok(audit.findings.some((f) => f.code === 'PRO_BASEBOARD_EXTENT'));
  const svg = generateProWallElevationSvg(
    session,
    session.proSequence[0],
    walkProSequence(session)
  );
  assert.match(svg, /class="pev-baseboard" data-baseboard-clipped="true"/);
  assert.match(svg, /desenhado até 4\.000 mm \(ultrapassa a parede\)/);
});
it('editar janela ou rodapé retorna à parede, referência retorna ao resumo', () => {
  let session = fixture();
  const opening = addProOpening(session, 'window', session.proSequence[0].id);
  session = opening.session;
  const store = createAppStore({ session });
  const controller = createProSequenceController(store, {
    persist: () => ({ ok: true }),
    openGuideAtStepId: () => ({ ok: true }),
  });
  for (const id of [opening.item.dimMeasureIds.opening_height, 'pro_wall_1_baseboard_end']) {
    controller.onEditField(id);
    assert.equal(controller.onProStepConfirmed(id).nextAction, 'turn');
    assert.equal(store.getState().proPendingAction.wallItemId, session.proSequence[0].id);
  }
  controller.onEditField('pro_ceiling_height_default');
  assert.equal(controller.onProStepConfirmed('pro_ceiling_height_default').nextAction, 'menu');
});

it('rodapé desenhado desconta uma porta com posição e largura medidas', () => {
  let session = fixture();
  const opening = addProOpening(session, 'door', session.proSequence[0].id);
  session = opening.session;
  for (const [id, mm] of [
    [opening.item.offsetMeasureId, 1000],
    [opening.item.dimMeasureIds.width, 800],
  ]) {
    session = recordTripleMeasure(session, id, mm, mm, mm).session;
  }
  const svg = generateProWallElevationSvg(
    session,
    session.proSequence[0],
    walkProSequence(session)
  );
  assert.equal((svg.match(/class="pev-baseboard"/g) || []).length, 2);
});
it('cartão oferece todas as cotas da janela e conferência oferece revisão', () => {
  const original = fixture();
  const opening = addProOpening(original, 'window', original.proSequence[0].id);
  const host = { innerHTML: '', querySelectorAll: () => [], querySelector: () => null };
  renderProGuideView({
    $: () => host,
    session: opening.session,
    pendingAction: null,
    walk: walkProSequence(opening.session),
    fmt: (mm) => String(mm),
    fmtArea: String,
    escapeHtml: (text) => String(text).replaceAll('<', '&lt;'),
  });
  for (const id of Object.values(opening.item.dimMeasureIds)) {
    assert.ok(host.innerHTML.includes('data-edit-id="' + id + '"'));
  }
  for (const id of wallDetailMeasureIds(original.proSequence[0], 'baseboard')) {
    assert.ok(host.innerHTML.includes('data-edit-id="' + id + '"'));
  }
  assert.match(host.innerHTML, /Cotas desta parede/);
  assert.match(host.innerHTML, /data-pro-review/);
  assert.match(host.innerHTML, /class="pro-resume-next" data-edit-id=/);
  assert.match(host.innerHTML, /id="pro-measure-progress"/);
  assert.match(host.innerHTML, /Inserir parede a seguir/);
  assert.match(host.innerHTML, /Elementos com medidas pendentes/);
  assert.ok(host.innerHTML.includes('medida(s) para conferir'));
});

it('retomar elemento pula medidas já salvas e volta à mesma parede ao concluir', () => {
  const opening = addProOpening(fixture(), 'sink', 'prow_1');
  let session = opening.session;
  session = recordTripleMeasure(session, opening.item.offsetMeasureId, 500, 500, 500).session;
  const store = createAppStore({ session });
  const opened = [];
  const controller = createProSequenceController(store, {
    persist: () => ({ ok: true }),
    openGuideAtStepId: (id) => {
      opened.push(id);
      return { ok: true };
    },
  });
  controller.onResumeElement(opening.item.id);
  assert.equal(opened[0], opening.item.endOffsetMeasureId);
  assert.ok(!store.getState().proActiveCreationQueue.includes(opening.item.offsetMeasureId));
  let result;
  while (store.getState().proActiveCreationQueue?.length)
    result = controller.onProStepConfirmed(store.getState().proActiveCreationQueue[0]);
  assert.equal(result.nextAction, 'turn');
  assert.equal(store.getState().proPendingAction.wallItemId, 'prow_1');
});
