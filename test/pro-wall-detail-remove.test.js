/**
 * Extras por parede: remover prumo/rebaixo/rodapé; rodapé no chip; abertura removível.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSession, recordTripleMeasure, setGuideViewMode } from '../js/domain/session.js';
import {
  addProWall,
  addProOpening,
  toggleProWallDetail,
  removeProOpening,
  stepsFromProSequence,
  wallDetailFromMeasureId,
  walkProSequence,
} from '../js/domain/proSequence.js';
import { createAppStore } from '../js/app/store.js';
import { createProSequenceController } from '../js/app/controllers/proSequenceController.js';
import { renderProGuideView } from '../js/ui/proGuideView.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('extras da parede — remover e rodapé', () => {
  it('wallDetailFromMeasureId reconhece extras e ignora comprimento', () => {
    assert.deepEqual(wallDetailFromMeasureId('pro_wall_2_height'), {
      order: 2,
      detail: 'height',
    });
    assert.deepEqual(wallDetailFromMeasureId('pro_wall_1_plumb_delta_x'), {
      order: 1,
      detail: 'plumb',
    });
    assert.deepEqual(wallDetailFromMeasureId('pro_wall_3_baseboard_height'), {
      order: 3,
      detail: 'baseboard',
    });
    assert.equal(wallDetailFromMeasureId('pro_wall_1_length'), null);
  });

  it('desligar prumo some da sequência, apaga as medidas e para de pedir', () => {
    let s = createSession({ profileId: 'essential' });
    s = setGuideViewMode(s, 'pro');
    const wall = addProWall(s);
    s = toggleProWallDetail(wall.session, wall.item.id, 'plumb', true);
    s = recordTripleMeasure(s, 'pro_wall_1_plumb_delta_x', 3, 3, 3).session;
    assert.ok(stepsFromProSequence(s).some((st) => st.id === 'pro_wall_1_plumb_delta_x'));
    s = toggleProWallDetail(s, wall.item.id, 'plumb', false);
    assert.equal(s.proSequence[0].plumb, null);
    assert.equal(s.measures['pro_wall_1_plumb_delta_x'], undefined);
    assert.ok(!stepsFromProSequence(s).some((st) => st.id === 'pro_wall_1_plumb_delta_x'));
  });

  it('rodapé é extra por parede, não do cômodo inteiro', () => {
    let s = createSession({ profileId: 'essential' });
    s = setGuideViewMode(s, 'pro');
    const w1 = addProWall(s);
    s = toggleProWallDetail(w1.session, w1.item.id, 'baseboard', true);
    const w2 = addProWall(s);
    s = w2.session;
    assert.ok(s.proSequence[0].baseboard);
    assert.equal(s.proSequence[1].baseboard, null);
    assert.ok(stepsFromProSequence(s).some((st) => st.id === 'pro_wall_1_baseboard_height'));
    assert.ok(!stepsFromProSequence(s).some((st) => st.id === 'pro_wall_2_baseboard_height'));
  });

  it('janela no meio da sequência pode ser removida sem desfazer as paredes seguintes', () => {
    let s = createSession({ profileId: 'essential' });
    s = setGuideViewMode(s, 'pro');
    const w1 = addProWall(s);
    const win = addProOpening(w1.session, 'window', w1.item.id);
    const w2 = addProWall(win.session);
    s = w2.session;
    assert.equal(s.proSequence.length, 3);
    const r = removeProOpening(s, win.item.id);
    assert.equal(r.ok, true);
    assert.equal(r.session.proSequence.length, 2);
    assert.deepEqual(
      r.session.proSequence.map((it) => it.kind),
      ['wall', 'wall']
    );
  });

  it('controller: desligar extra limpa a fila de criação', () => {
    const store = createAppStore({ session: createSession({ profileId: 'essential' }) });
    const opened = [];
    const proSeq = createProSequenceController(store, {
      persist: () => ({ ok: true }),
      openGuideAtStepId: (id) => {
        opened.push(id);
        return { ok: true };
      },
    });
    proSeq.onAddWall();
    const wallId = store.getState().session.proSequence[0].id;
    store.setState({ proPendingAction: { kind: 'turn', wallItemId: wallId } });
    proSeq.onToggleWallDetail(wallId, 'plumb', true);
    assert.equal(store.getState().proPendingAction, null, 'coleta de detalhe sai do picker');
    assert.ok(store.getState().proActiveCreationQueue?.includes('pro_wall_1_plumb_delta_x'));
    proSeq.onToggleWallDetail(wallId, 'plumb', false);
    assert.equal(store.getState().proActiveCreationQueue, null);
    assert.equal(store.getState().guideListSubview, 'menu');
    assert.equal(store.getState().session.proSequence[0].plumb, null);
  });

  it('timeline da parede oferece porta/janela na própria face', () => {
    const src = readFileSync(join(root, 'js/ui/proGuideView.js'), 'utf8');
    assert.match(src, /data-opening-on-wall="\$\{typeId\}"/);
    assert.match(src, /data-wall-id="\$\{escapeHtml\(wall\.id\)\}"/);
    assert.match(src, /data-wall-id="\$\{escapeHtml\(wallItemId\)\}"/);
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    assert.match(html, /id="btn-remove-wall-extra"/);
  });

  it('picker de virada renderiza chips de extra e abertura sem lançar', () => {
    const host = {
      innerHTML: '',
      scrollIntoView() {},
      querySelector() {
        return { focus() {}, addEventListener() {} };
      },
      querySelectorAll() {
        return [];
      },
    };
    let s = createSession({ profileId: 'essential' });
    s = setGuideViewMode(s, 'pro');
    const wall = addProWall(s);
    s = wall.session;
    const noop = () => {};
    renderProGuideView({
      $: (id) => (id === 'pro-guide-view' ? host : null),
      session: s,
      escapeHtml: (x) => String(x),
      fmt: (mm) => `${mm} mm`,
      fmtArea: (m2) => String(m2),
      pendingAction: { kind: 'turn', wallItemId: wall.item.id },
      walk: walkProSequence(s),
      onAddWall: noop,
      onAddOpeningStart: noop,
      onOpeningTypeChosen: noop,
      onCancelPendingAction: noop,
      onHostWallChosen: noop,
      onOpeningOnWall: noop,
      onTurnChosen: noop,
      onEditTurn: noop,
      onToggleWallDetail: noop,
      onRemoveOpening: noop,
      onUndoLast: noop,
      onCloseSequence: noop,
      onReopenSequence: noop,
      onEditField: noop,
    });
    assert.match(host.innerHTML, /pro-turn-picker/);
    assert.match(host.innerHTML, /Porta nesta parede/);
    assert.match(host.innerHTML, /\+ Pé-direito desta parede/);
    assert.match(host.innerHTML, /\+ Rodapé/);
    assert.ok(host.innerHTML.includes(`data-wall-id="${wall.item.id}"`));
  });

  it('controller: extra da parede volta ao picker da mesma face', () => {
    const store = createAppStore({ session: createSession({ profileId: 'essential' }) });
    const proSeq = createProSequenceController(store, {
      persist: () => ({ ok: true }),
      openGuideAtStepId: () => ({ ok: true }),
    });
    proSeq.onAddWall();
    const wallId = store.getState().session.proSequence[0].id;
    proSeq.onToggleWallDetail(wallId, 'height', true);
    const r = proSeq.onProStepConfirmed('pro_wall_1_height');
    assert.equal(r.nextAction, 'turn');
    assert.deepEqual(store.getState().proPendingAction, { kind: 'turn', wallItemId: wallId });
  });

  it('controller: remover abertura no picker da anfitriã permanece na parede', () => {
    const store = createAppStore({ session: createSession({ profileId: 'essential' }) });
    const proSeq = createProSequenceController(store, {
      persist: () => ({ ok: true }),
      openGuideAtStepId: () => ({ ok: true }),
    });
    proSeq.onAddWall();
    const wallId = store.getState().session.proSequence[0].id;
    proSeq.onHostWallChosen('door', wallId);
    const openingId = store.getState().session.proSequence.find((it) => it.kind === 'opening').id;
    store.setState({ proPendingAction: { kind: 'turn', wallItemId: wallId } });
    const r = proSeq.onRemoveOpening(openingId);
    assert.equal(r.ok, true);
    assert.deepEqual(store.getState().proPendingAction, { kind: 'turn', wallItemId: wallId });
    assert.equal(
      store.getState().session.proSequence.filter((it) => it.kind === 'opening').length,
      0
    );
  });
});
