import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawingCategory, drawingColor, DRAWING_CATEGORIES } from '../js/domain/drawingPalette.js';
import { PRO_OPENING_TYPE_IDS } from '../js/domain/proSequence.js';
import { SINK_COMPONENT_TYPES } from '../js/domain/sinkAssembly.js';

test('cada tipo técnico e componente da pia tem categoria compartilhada entre vistas', () => {
  for (const type of PRO_OPENING_TYPE_IDS.filter((t) => t !== 'other'))
    assert.notEqual(drawingCategory(type), 'other', type);
  for (const spec of SINK_COMPONENT_TYPES.filter((s) => s.kind !== 'access'))
    assert.notEqual(drawingCategory('sink_' + spec.kind), 'other', spec.kind);
  for (const theme of ['dark', 'sun']) {
    assert.equal(drawingColor('outlet', theme), drawingColor('electrical_panel', theme));
    assert.equal(drawingColor('water_point', theme), drawingColor('sink_siphon', theme));
    assert.equal(drawingColor('ceiling_drop', theme), drawingColor('ceiling_panel', theme));
    assert.notEqual(drawingColor('baseboard', theme), drawingColor('door', theme));
    assert.equal(
      new Set(Object.keys(DRAWING_CATEGORIES).map((key) => drawingColor(key, theme))).size,
      Object.keys(DRAWING_CATEGORIES).length
    );
  }
});
