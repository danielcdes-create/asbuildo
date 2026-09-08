/**
 * Percurso Pro: abertura (janela/porta) fica dentro da parede anfitriã.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, recordTripleMeasure, setGuideViewMode } from '../js/domain/session.js';
import { addProWall, addProOpening, walkProSequence } from '../js/domain/proSequence.js';
import { renderProGuideView } from '../js/ui/proGuideView.js';

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmt(mm) {
  return mm == null ? 'pendente' : `${mm} mm`;
}

function renderHost(session) {
  const host = {
    innerHTML: '',
    querySelectorAll() {
      return [];
    },
    querySelector() {
      return null;
    },
    scrollIntoView() {},
  };
  const noop = () => {};
  renderProGuideView({
    $: (id) => (id === 'pro-guide-view' ? host : null),
    session,
    escapeHtml,
    fmt,
    fmtArea: () => '',
    pendingAction: null,
    walk: walkProSequence(session),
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
    onFinishOpen: noop,
    onEditField: noop,
  });
  return host.innerHTML;
}

describe('percurso Pro — abertura aninhada na parede', () => {
  it('Janela fica dentro do bloco da Parede 2, não como irmã no topo', () => {
    let s = setGuideViewMode(createSession({ profileId: 'essential' }), 'pro');
    const wall1 = addProWall(s);
    s = wall1.session;
    s = recordTripleMeasure(s, wall1.item.lengthMeasureId, 4000, 4000, 4000).session;
    const wall2 = addProWall(s);
    s = wall2.session;
    s = recordTripleMeasure(s, wall2.item.lengthMeasureId, 3000, 3000, 3000).session;
    const opening = addProOpening(s, 'window', wall2.item.id);
    assert.equal(opening.ok, true);
    s = opening.session;

    const html = renderHost(s);
    assert.match(html, /class="pro-wall-openings"/);
    assert.match(html, /pro-item-wall[\s\S]*Janela 1/);
    const withoutNested = html.replace(/<ul class="pro-wall-openings"[\s\S]*?<\/ul>/g, '');
    assert.doesNotMatch(withoutNested, /pro-item-opening/);
    assert.doesNotMatch(withoutNested, />Janela 1</);
    assert.match(withoutNested, />Parede 1</);
    assert.match(withoutNested, />Parede 2</);
  });

  it('Porta, nicho e cortina também aninham na anfitriã', () => {
    let s = setGuideViewMode(createSession({ profileId: 'essential' }), 'pro');
    const wall = addProWall(s);
    s = wall.session;
    for (const typeId of ['door', 'niche', 'curtain']) {
      const r = addProOpening(s, typeId, wall.item.id);
      assert.equal(r.ok, true);
      s = r.session;
    }
    const html = renderHost(s);
    assert.match(html, /Porta 1/);
    assert.match(html, /Nicho 1/);
    assert.match(html, /Cortina\/persiana 1/);
    const withoutNested = html.replace(/<ul class="pro-wall-openings"[\s\S]*?<\/ul>/g, '');
    assert.doesNotMatch(withoutNested, /pro-item-opening/);
  });
});
