import { it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSession,
  recordTripleMeasure,
  recordStepNote,
  markMeasureUnmeasured,
  buildMissingChecklist,
  hydrateSession,
} from '../js/domain/session.js';
import {
  addProWall,
  addProOpening,
  stepsFromProSequence,
  openingMeasureQueue,
  isProSequenceItemStepId,
} from '../js/domain/proSequence.js';
import {
  createSinkAssembly,
  configureSinkComponent,
  SINK_COMPONENT_TYPES,
  sinkAssemblySteps,
  sinkAssemblySummary,
} from '../js/domain/sinkAssembly.js';
import {
  exportCadBimJson,
  exportMeasuresCsv,
  exportHumanReport,
  buildIllustratedReportHtml,
} from '../js/domain/export.js';
import { createAppStore } from '../js/app/store.js';
import { createProSequenceController } from '../js/app/controllers/proSequenceController.js';
import { reconcileSessionRevision } from '../js/domain/sessionReconciliation.js';

function fixture() {
  let session = addProWall(createSession({ profileId: 'essential' })).session;
  session = recordTripleMeasure(session, 'pro_wall_1_length', 3000, 3000, 3000).session;
  const added = addProOpening(session, 'sink', 'prow_1');
  const opening = { ...added.item, sinkAssembly: createSinkAssembly(added.item.id) };
  return {
    ...added.session,
    guideViewMode: 'pro',
    proSequence: added.session.proSequence.map((it) => (it.id === opening.id ? opening : it)),
  };
}
const sink = (s) => s.proSequence.find((it) => it.typeId === 'sink');

it('mantém removido um suporte de pia remedido em outra aba antes da sincronização', () => {
  const store = createAppStore({ session: fixture() });
  const controller = createProSequenceController(store, { persist: () => ({ ok: true }) });
  const id = sink(store.getState().session).id;
  controller.onSinkAction(id, 'add', 'bracket');
  const withBracket = store.getState().session;
  const step = sinkAssemblySteps(sink(withBracket)).find(
    (row) => row.kind === 'measure' && row.sinkComponentId === 'bracket_1'
  );
  const base = recordTripleMeasure(withBracket, step.id, 300, 300, 300).session;
  store.setState({ session: base });
  controller.onSinkAction(id, 'remove', 'bracket', 'bracket_1');
  const local = store.getState().session;
  const remote = recordTripleMeasure(base, step.id, 320, 320, 320).session;
  const merged = reconcileSessionRevision(base, local, remote);
  assert.deepEqual(sink(merged).sinkAssembly.removedIds, ['bracket_1']);
  assert.equal(merged.measures[step.id], undefined);
});

function measureStone(session) {
  const values = {
    wall_x: 113,
    z: 0,
    width: 1800,
    depth: 600,
    thickness: 30,
    top_left: 900,
    top_center: 900,
    top_right: 900,
    underside: 870,
  };
  for (const step of sinkAssemblySteps(sink(session)))
    if (step.kind === 'measure')
      session = recordTripleMeasure(
        session,
        step.id,
        values[step.sinkFieldKey],
        values[step.sinkFieldKey],
        values[step.sinkFieldKey]
      ).session;
  return session;
}
it('sink precision steps survive hydration and replace only the simple sink queue', () => {
  const session = fixture();
  const opening = sink(session);
  const steps = stepsFromProSequence(session);
  assert.deepEqual(
    openingMeasureQueue(opening),
    sinkAssemblySteps(opening).map((s) => s.id)
  );
  assert(!steps.some((s) => s.id === opening.offsetMeasureId));
  assert(steps.some((s) => s.id === 'pro_wall_1_length'));
  for (const step of sinkAssemblySteps(opening)) assert(isProSequenceItemStepId(step.id));
  const restored = hydrateSession(JSON.parse(JSON.stringify(session)));
  assert.deepEqual(
    restored.proSequence.find((it) => it.id === opening.id).sinkAssembly,
    opening.sinkAssembly
  );
});
it('precision completion requires presence and photo evidence beyond finished numerical steps', () => {
  let session = measureStone(fixture());
  let numeric = stepsFromProSequence(session).filter((s) => s.kind === 'measure');
  assert.equal(buildMissingChecklist(session, numeric).complete, false);
  assert(buildMissingChecklist(session, numeric).actionItems.some((i) => /presença/.test(i.title)));
  let opening = sink(session);
  let assembly = opening.sinkAssembly;
  for (const spec of SINK_COMPONENT_TYPES)
    if (spec.kind !== 'stone') assembly = configureSinkComponent(assembly, spec.kind, 'absent');
  opening = { ...opening, sinkAssembly: assembly };
  session = {
    ...session,
    proSequence: session.proSequence.map((it) => (it.id === opening.id ? opening : it)),
  };
  for (const step of sinkAssemblySteps(opening).filter((s) => s.kind === 'note')) {
    session = recordStepNote(session, step.id, 'Condição observada, vista identificada.');
    session.measures[step.id].evidenceRef = 'Foto 01, detalhe A';
  }
  numeric = stepsFromProSequence(session).filter((s) => s.kind === 'measure');
  assert.equal(sinkAssemblySummary(session, opening).complete, true);
  const orphan = {
    ...session,
    proSequence: session.proSequence.filter((it) => it.kind !== 'wall'),
  };
  assert.equal(sinkAssemblySummary(orphan, opening).complete, false);
  assert.match(
    sinkAssemblySummary(orphan, opening)
      .issues.map((i) => i.message)
      .join(' '),
    /parede vinculada não foi encontrada/
  );
  assert.equal(buildMissingChecklist(session, numeric).complete, true);
  const photo = sinkAssemblySteps(opening).find((s) => s.sinkFieldKey === 'photo_under');
  session.measures[photo.id].evidenceRef = '';
  assert.equal(buildMissingChecklist(session, numeric).complete, false);
});
it('exports preserve restriction, evidence and explicit absence without inventing a measurement', () => {
  let session = fixture();
  const opening = sink(session);
  const step = sinkAssemblySteps(opening).find((s) => s.sinkFieldKey === 'thickness');
  session = markMeasureUnmeasured(
    session,
    step.id,
    'Borda oculta <restrição>',
    'Foto 3, ponto A'
  ).session;
  const steps = stepsFromProSequence(session);
  const json = exportCadBimJson(session, steps);
  assert.equal(json.measures[step.id].status, 'unmeasured');
  assert.equal(json.measures[step.id].as_built_mm, null);
  assert.equal(json.sink_assemblies[0].status, 'incomplete');
  assert.equal(
    json.sink_assemblies[0].groups.find((g) => g.kind === 'bracket').presence,
    'unknown'
  );
  const csv = exportMeasuresCsv(session, steps);
  assert.match(csv, /unmeasured_reason/);
  assert.match(csv, /Borda oculta <restrição>/);
  assert.match(exportHumanReport(session, steps), /NÃO MEDIDO/);
  const html = buildIllustratedReportHtml(session, steps, { includePhoto: true });
  assert.match(html, /Borda oculta &lt;restrição&gt;/);
  assert(!html.includes('Borda oculta <restrição>'));
  assert.match(html, /Pia 1 · coleta INCOMPLETO/);
});
it('new Pro sinks open assembly overview and continue includes note evidence still missing', () => {
  const session = addProWall(createSession({ profileId: 'essential' })).session;
  const store = createAppStore({ session, guideViewMode: 'pro' });
  let opened = null;
  const controller = createProSequenceController(store, {
    persist: () => ({ ok: true }),
    openGuideAtStepId: (id) => {
      opened = id;
      return { ok: true };
    },
  });
  controller.onHostWallChosen('sink', 'prow_1');
  const opening = sink(store.getState().session);
  assert(opening.sinkAssembly);
  assert.equal(opened, null);
  const steps = sinkAssemblySteps(opening);
  const context = steps.find((s) => s.kind === 'note');
  store.setState({ session: recordStepNote(store.getState().session, context.id, '') });
  controller.onSinkAction(opening.id, 'collect', 'stone', 'stone_1');
  assert.equal(opened, context.id);
});
