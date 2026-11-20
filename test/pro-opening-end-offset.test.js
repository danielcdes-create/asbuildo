/**
 * Abertura hospedada: trecho do outro lado até o outro canto da parede.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createSession,
  recordTripleMeasure,
  hydrateSession,
  setGuideViewMode,
  patchMeasureMeta,
} from '../js/domain/session.js';
import {
  addProWall,
  addProOpening,
  openingMeasureQueue,
  listOpeningWallRuns,
  OPENING_WALL_RUN_MM,
  stepsFromProSequence,
} from '../js/domain/proSequence.js';
import { getStepImage } from '../js/domain/guideImages.js';
import { sampleModeForMeasureId } from '../js/domain/sampleStrategy.js';
import { getMeasureRole } from '../js/domain/dimensions.js';
import { auditAndRepairSession } from '../js/domain/audit.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('abertura — trecho até o outro canto', () => {
  it('janela/porta/nicho/cortina ganham end_offset na fila, depois do início', () => {
    let s = createSession({ profileId: 'essential' });
    s = setGuideViewMode(s, 'pro');
    const wall = addProWall(s);
    s = wall.session;
    for (const type of ['window', 'door', 'niche', 'curtain']) {
      const r = addProOpening(s, type, wall.item.id);
      assert.equal(r.ok, true, type);
      assert.equal(r.item.endOffsetMeasureId, `pro_${type}_1_end_offset`);
      const q = openingMeasureQueue(r.item);
      assert.equal(q[0], r.item.offsetMeasureId);
      assert.equal(q[1], r.item.endOffsetMeasureId);
    }
  });

  it('hydrate de sessão antiga sem endOffsetMeasureId preenche o id', () => {
    let s = createSession({ profileId: 'essential' });
    s = setGuideViewMode(s, 'pro');
    const wall = addProWall(s);
    const win = addProOpening(wall.session, 'window', wall.item.id);
    const raw = JSON.parse(JSON.stringify(win.session));
    const opRaw = raw.proSequence.find((it) => it.kind === 'opening');
    delete opRaw.endOffsetMeasureId;
    const h = hydrateSession(raw);
    const op = h.proSequence.find((it) => it.kind === 'opening');
    assert.equal(op.endOffsetMeasureId, 'pro_window_1_end_offset');
    assert.ok(stepsFromProSequence(h).some((st) => st.id === 'pro_window_1_end_offset'));
  });

  it('vão maior que a hospedeira falha sem endOffset e não apaga as leituras', () => {
    let s = createSession({ profileId: 'essential' });
    s = setGuideViewMode(s, 'pro');
    const wall = addProWall(s);
    s = recordTripleMeasure(wall.session, wall.item.lengthMeasureId, 1500, 1500, 1500).session;
    const door = addProOpening(s, 'door', wall.item.id);
    s = door.session;
    s = recordTripleMeasure(s, door.item.offsetMeasureId, 100, 100, 100).session;
    s = recordTripleMeasure(s, door.item.dimMeasureIds.width, 2000, 2000, 2000).session;
    const runs = listOpeningWallRuns(s);
    assert.equal(runs.length, 1);
    assert.equal(runs[0].ok, false);
    assert.ok(Math.abs(runs[0].deltaMm) > OPENING_WALL_RUN_MM);
    assert.equal(s.measures[door.item.dimMeasureIds.width].asBuiltMm, 2000);
    assert.equal(s.measures[door.item.offsetMeasureId].asBuiltMm, 100);
    const audited = auditAndRepairSession(s);
    assert.ok(
      audited.findings.some((f) => f.code === 'opening_wall_run' && f.severity === 'error')
    );
    assert.equal(audited.session.measures[door.item.dimMeasureIds.width].asBuiltMm, 2000);
  });

  it('Medir: hostWallId + wall_N_length recusa vão maior que a hospedeira', () => {
    let s = createSession({ profileId: 'essential' });
    s = recordTripleMeasure(s, 'wall_1_length', 1500, 1500, 1500).session;
    s = recordTripleMeasure(s, 'door_1_width', 2000, 2000, 2000).session;
    s = patchMeasureMeta(s, 'door_1_width', { hostWallId: 'wall_1_length' });
    s = recordTripleMeasure(s, 'door_1_to_corner', 100, 100, 100).session;
    const runs = listOpeningWallRuns(s);
    assert.equal(runs.length, 1);
    assert.equal(runs[0].ok, false);
    assert.equal(runs[0].widthMm, 2000);
    assert.equal(runs[0].wallMm, 1500);
    const audited = auditAndRepairSession(s);
    assert.ok(
      audited.findings.some((f) => f.code === 'opening_wall_run' && f.severity === 'error')
    );
    assert.equal(s.measures.door_1_width.asBuiltMm, 2000);
    assert.equal(s.measures.wall_1_length.asBuiltMm, 1500);
  });

  it('início + vão + trecho final fecha a parede; Δ grande avisa e não inventa', () => {
    let s = createSession({ profileId: 'essential' });
    s = setGuideViewMode(s, 'pro');
    const wall = addProWall(s);
    s = recordTripleMeasure(wall.session, wall.item.lengthMeasureId, 4000, 4000, 4000).session;
    const win = addProOpening(s, 'window', wall.item.id);
    s = win.session;
    s = recordTripleMeasure(s, win.item.offsetMeasureId, 236, 236, 236).session;
    s = recordTripleMeasure(s, win.item.dimMeasureIds.width, 1440, 1440, 1440).session;
    s = recordTripleMeasure(s, win.item.endOffsetMeasureId, 2324, 2324, 2324).session;
    const ok = listOpeningWallRuns(s);
    assert.equal(ok.length, 1);
    assert.equal(ok[0].ok, true);
    assert.equal(ok[0].sumMm, 4000);

    s = recordTripleMeasure(s, win.item.endOffsetMeasureId, 100, 100, 100).session;
    const bad = listOpeningWallRuns(s);
    assert.equal(bad[0].ok, false);
    assert.ok(Math.abs(bad[0].deltaMm) > OPENING_WALL_RUN_MM);
    const audited = auditAndRepairSession(s);
    assert.ok(audited.findings.some((f) => f.code === 'opening_wall_run'));
    assert.equal(s.measures[win.item.endOffsetMeasureId].asBuiltMm, 100);
  });

  it('ilustração e papel da cota existem', () => {
    const img = getStepImage('pro_window_1_end_offset');
    assert.equal(img, 'assets/guide/opening_end_offset.svg');
    assert.ok(existsSync(join(root, img)));
    assert.match(readFileSync(join(root, img), 'utf8'), /outro canto/i);
    const role = getMeasureRole('pro_window_1_end_offset');
    assert.equal(role.axis, 'X');
    assert.match(role.label, /outro canto/i);
    assert.equal(sampleModeForMeasureId('pro_window_1_end_offset'), 'spatial');
  });
});
