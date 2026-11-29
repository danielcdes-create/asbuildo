import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSlope,
  pickMaxDeltaHeightPair,
  computeMaxSlopeFromPoints,
  formatSlopeReport,
  NOTABLE_SLOPE_PERCENT,
  HIGH_SLOPE_PERCENT,
} from '../js/domain/slope.js';
import {
  createSession,
  setWidePhoto,
  setBasicDescription,
  recordTripleMeasure,
  addSlope,
  listCeilingHeights,
  exportSummaryText,
} from '../js/domain/session.js';
import { getMeasureSteps } from '../js/domain/guide.js';

const FAKE_PHOTO =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('computeSlope — fórmulas as-built residencial', () => {
  it('exemplo numérico do guia: 265,0 cm e 263,2 cm em L=300 cm → 0,6% · 1:167 · ~0,34°', () => {
    // 2650 mm e 2632 mm, L = 3000 mm
    const r = computeSlope(2650, 2632, 3000);
    assert.equal(r.ok, true);
    assert.equal(r.deltaHMm, 18);
    assert.equal(r.percent, 0.6);
    assert.equal(r.ratioX, 167);
    assert.equal(r.ratioLabel, '1:167');
    assert.equal(r.degrees, 0.34);
    assert.equal(r.whichHigher, 'h1_higher');
    assert.equal(r.isNotable, true); // ≥ 0,5%
    assert.equal(r.isHigh, false);
  });

  it('ordem h1/h2 só inverte whichHigher, não % nem razão', () => {
    const a = computeSlope(2650, 2632, 3000);
    const b = computeSlope(2632, 2650, 3000);
    assert.equal(a.percent, b.percent);
    assert.equal(a.ratioX, b.ratioX);
    assert.equal(a.degrees, b.degrees);
    assert.equal(a.whichHigher, 'h1_higher');
    assert.equal(b.whichHigher, 'h2_higher');
  });

  it('nível (Δh = 0) → 0% e razão especial', () => {
    const r = computeSlope(2700, 2700, 2000);
    assert.equal(r.ok, true);
    assert.equal(r.percent, 0);
    assert.equal(r.degrees, 0);
    assert.equal(r.isLevel, true);
    assert.match(r.ratioLabel, /nível/i);
  });

  it('L inválido ou alturas faltando → falha', () => {
    assert.equal(computeSlope(1000, 1000, 0).ok, false);
    assert.equal(computeSlope('', 1000, 1000).ok, false);
  });

  it('aceita strings com vírgula (cm convertidos pelo usuário para mm)', () => {
    const r = computeSlope('2650,0', '2632,0', '3000');
    assert.equal(r.ok, true);
    assert.equal(r.percent, 0.6);
  });

  it('≥ 1% marca isHigh', () => {
    // Δh=30 mm, L=2000 → 1.5%
    const r = computeSlope(2700, 2670, 2000);
    assert.equal(r.percent, 1.5);
    assert.equal(r.isHigh, true);
    assert.ok(r.percent >= HIGH_SLOPE_PERCENT);
  });
});

describe('pickMaxDeltaHeightPair / computeMaxSlopeFromPoints', () => {
  it('escolhe maior e menor altura', () => {
    const pair = pickMaxDeltaHeightPair([
      { id: 'a', heightMm: 2650 },
      { id: 'b', heightMm: 2630 },
      { id: 'c', heightMm: 2640 },
    ]);
    assert.equal(pair.ok, true);
    assert.equal(pair.high.id, 'a');
    assert.equal(pair.low.id, 'b');
    assert.equal(pair.deltaHMm, 20);
  });

  it('inclinação máxima com L entre extremos', () => {
    const r = computeMaxSlopeFromPoints(
      [
        { id: 'a', label: 'Canto A', heightMm: 2650 },
        { id: 'b', label: 'Canto B', heightMm: 2632 },
      ],
      3000
    );
    assert.equal(r.ok, true);
    assert.equal(r.percent, 0.6);
    assert.equal(r.highId, 'a');
    assert.equal(r.lowId, 'b');
  });
});

describe('formatSlopeReport', () => {
  it('inclui %, razão, graus e direção', () => {
    const r = computeSlope(2650, 2632, 3000);
    const text = formatSlopeReport(r, {
      point1Label: 'Canto A',
      point2Label: 'Canto B',
      directionNote: 'desce em direção à janela',
    });
    assert.match(text, /0\.6%/);
    assert.match(text, /1:167/);
    assert.match(text, /0\.34/);
    assert.match(text, /janela/);
    assert.match(text, /0,5%|detalhe/i);
  });
});

describe('session addSlope + listCeilingHeights', () => {
  it('lista pé-direitos aceitos e grava inclinação no export', () => {
    let s = createSession({ toleranceMm: 5 });
    s = setWidePhoto(s, FAKE_PHOTO);
    s = setBasicDescription(s, 'Cozinha teste inclinação');
    s = recordTripleMeasure(s, 'ceiling_corner_1', 2650, 2650, 2650).session;
    s = recordTripleMeasure(s, 'ceiling_corner_2', 2632, 2632, 2632).session;

    const pts = listCeilingHeights(s, getMeasureSteps());
    assert.ok(pts.length >= 2);
    assert.ok(pts.some((p) => p.id === 'ceiling_corner_1' && p.heightMm === 2650));

    const added = addSlope(s, {
      point1Id: 'ceiling_corner_1',
      point2Id: 'ceiling_corner_2',
      point1Label: 'Pé-direito — canto 1',
      point2Label: 'Pé-direito — canto 2',
      h1Mm: 2650,
      h2Mm: 2632,
      lengthMm: 3000,
      directionNote: 'desce de A para B',
    });
    assert.equal(added.ok, true);
    assert.equal(added.entry.percent, 0.6);
    assert.equal(added.session.slopes.length, 1);

    const text = exportSummaryText(added.session, getMeasureSteps());
    assert.match(text, /Inclinações/);
    assert.match(text, /0\.6%/);
    assert.match(text, /1:167/);
    assert.ok(NOTABLE_SLOPE_PERCENT === 0.5);
  });

  it('AUD-07: removeSlope persiste após saveSessionToLibrary e preserva adição simultânea com ID distinto', async () => {
    const { removeSlope } = await import('../js/domain/session.js');
    const { saveSessionToLibrary, loadSessionById } =
      await import('../js/domain/sessionLibrary.js');
    const { reconcileSessionRevision } = await import('../js/domain/sessionReconciliation.js');
    const map = new Map();
    const store = /** @type {any} */ ({
      get length() {
        return map.size;
      },
      key: (i) => [...map.keys()][i] ?? null,
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(String(k), String(v)),
      removeItem: (k) => map.delete(String(k)),
    });

    let s = createSession({ toleranceMm: 5 });
    s = setBasicDescription(s, 'Sala inclinação AUD-07');
    s = recordTripleMeasure(s, 'ceiling_corner_1', 2650, 2650, 2650).session;
    s = recordTripleMeasure(s, 'ceiling_corner_2', 2630, 2630, 2630).session;
    const added1 = addSlope(s, {
      point1Id: 'ceiling_corner_1',
      point2Id: 'ceiling_corner_2',
      h1Mm: 2650,
      h2Mm: 2630,
      lengthMm: 4000,
    });
    assert.equal(added1.ok, true);
    const saved1 = saveSessionToLibrary(added1.session, store);
    assert.equal(saved1.ok, true);
    assert.equal(loadSessionById(s.id, store).slopes.length, 1);

    // Remover em uma única aba e salvar novamente: não pode reaparecer!
    const afterDelete = removeSlope(saved1.session, added1.entry.id);
    assert.equal(afterDelete.slopes.length, 0);
    const saved2 = saveSessionToLibrary(afterDelete, store);
    assert.equal(saved2.ok, true);
    const reloaded = loadSessionById(s.id, store);
    assert.equal(reloaded.slopes.length, 0);

    // Outra aba/aparelho adicionou simultaneamente outro caimento com ID distinto
    const addedConcurrent = addSlope(saved1.session, {
      point1Id: 'ceiling_corner_1',
      point2Id: 'ceiling_corner_2',
      h1Mm: 2650,
      h2Mm: 2620,
      lengthMm: 3000,
    });
    assert.equal(addedConcurrent.ok, true);
    const reconciled = reconcileSessionRevision(
      saved1.session,
      afterDelete,
      addedConcurrent.session
    );
    assert.deepEqual(
      reconciled.slopes.map((x) => x.id),
      [addedConcurrent.entry.id]
    );
  });
});
