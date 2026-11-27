import { GUIDE_STEPS } from '../js/domain/guide.js';
import { faceAppliesToMeasure } from '../js/domain/intExt.js';
import { measurementGuidance } from '../js/domain/measurementGuidance.js';
import {
  addProOpening,
  addProWall,
  configureProPosition,
  enableProElementSize,
  enableWindowTopGap,
  PRO_OPENING_TYPE_IDS,
  stepsFromProSequence,
  toggleProWallDetail,
} from '../js/domain/proSequence.js';
import { createSession } from '../js/domain/session.js';
import {
  addSinkComponent,
  createSinkAssembly,
  SINK_COMPONENT_TYPES,
} from '../js/domain/sinkAssembly.js';
import {
  addCeilingPanel,
  addProWallSegment,
  addSpatialSector,
  positionCeilingPanel,
  stepsFromSpatialLayout,
  toggleCeilingPanelDetail,
  toggleProWallSegmentDetail,
} from '../js/domain/spatialLayout.js';
import { PROJECT_KINDS, projectSteps } from '../js/domain/surveyProjects.js';
import {
  POSITION_ANCHORS,
  POSITION_AXIS_ORDER,
  POSITION_REFERENCES,
} from '../js/domain/wallPosition.js';

/**
 * Uses the application's producers to exercise all conditional branches. Ordinal
 * instances of unbounded Pro entities share a schema, tested with both origins
 * and with stored IDs diverging from the current order.
 */
export function guidanceInventory() {
  const rows = [];
  const seen = new Set();
  const collect = (source, steps) => {
    for (const step of steps) {
      if (step.kind !== 'measure') continue;
      for (const face of faceAppliesToMeasure(step.id) ? ['int', 'ext'] : ['int']) {
        const signature = JSON.stringify([
          step.id,
          step.guidanceKey,
          step.guidanceVariant || '',
          step.guidanceAnchor,
          face,
        ]);
        if (seen.has(signature)) continue;
        seen.add(signature);
        rows.push({ source, step, face, guidance: measurementGuidance(step, face) });
      }
    }
  };

  collect('Catálogo', GUIDE_STEPS);

  let pro = addProWall(createSession({ profileId: 'generic' })).session;
  const wallId = pro.proSequence[0].id;
  for (const detail of ['height', 'plumb', 'ceilingDrop', 'baseboard']) {
    pro = toggleProWallDetail(pro, wallId, detail, true);
  }
  for (const type of PRO_OPENING_TYPE_IDS) {
    const result = addProOpening(pro, type, wallId);
    if (!result.ok) throw new Error('Não foi possível criar o elemento ' + type);
    pro = result.session;
    const id = pro.proSequence.at(-1).id;
    pro = configureProPosition(pro, id).session;
    const size = enableProElementSize(pro, id);
    if (size.ok) pro = size.session;
    if (type === 'window') pro = enableWindowTopGap(pro, id).session;
  }
  collect('Profissional', stepsFromProSequence(pro));
  for (const item of pro.proSequence) {
    const details = item.kind === 'wall' ? ['ceilingDrop', 'baseboard'] : [null];
    for (const detail of details) {
      for (const axis of POSITION_AXIS_ORDER) {
        for (const reference of Object.keys(POSITION_REFERENCES[axis])) {
          for (const anchor of Object.keys(POSITION_ANCHORS[axis])) {
            const variant = configureProPosition(pro, item.id, detail, axis, { reference, anchor });
            if (!variant.ok) throw new Error('Posição inválida ' + item.id);
            const related = new Set(variant.ids);
            collect(
              'Posição ajustável',
              stepsFromProSequence(variant.session).filter((s) => related.has(s.id))
            );
          }
        }
      }
    }
  }

  const imported = {
    ...pro,
    proSequence: pro.proSequence.map((item) =>
      item.kind === 'wall'
        ? {
            ...item,
            lengthMeasureId: 'imported_wall_length',
            baseboard: { ...item.baseboard, horizontalOrigin: 'right' },
            ceilingDrop: {
              ...item.ceilingDrop,
              horizontalOrigin: 'right',
              undersideCornerMeasureIds: [1, 2, 3, 4].map((n) => 'imported_corner_' + n),
            },
          }
        : { ...item, horizontalOrigin: 'right' }
    ),
  };
  collect('Profissional', stepsFromProSequence(imported));

  let spatial = addSpatialSector(pro, 'Setor de teste').session;
  spatial = addProWallSegment(spatial, wallId).session;
  const segmentId = spatial.proSequence[0].segments[0].id;
  for (const detail of ['height', 'ceilingDrop']) {
    spatial = toggleProWallSegmentDetail(spatial, wallId, segmentId, detail, true);
  }
  const panel = addCeilingPanel(spatial);
  spatial = positionCeilingPanel(panel.session, panel.panel.id, wallId);
  for (const detail of ['drop', 'height']) {
    spatial = toggleCeilingPanelDetail(spatial, panel.panel.id, detail, true);
  }
  collect('Setores, trechos e forro', stepsFromSpatialLayout(spatial));

  const sink = pro.proSequence.find((item) => item.typeId === 'sink');
  let sinkAssembly = createSinkAssembly(sink.id);
  for (const { kind } of SINK_COMPONENT_TYPES) {
    if (kind !== 'stone') sinkAssembly = addSinkComponent(sinkAssembly, kind);
  }
  const assembly = stepsFromProSequence({ ...pro, proSequence: [{ ...sink, sinkAssembly }] });
  collect(
    'Conjunto da pia',
    assembly.filter((step) => step.sinkComponentKind)
  );

  for (const [kind, name] of Object.entries(PROJECT_KINDS)) {
    if (kind === 'room') continue;
    const treatment = kind === 'curtain' || kind === 'blind';
    for (const mounting of treatment ? ['unknown', 'inside', 'outside', 'ceiling'] : ['unknown']) {
      for (const ceiling of treatment ? ['none', 'lining', 'recess'] : ['none']) {
        collect(
          'Projeto focado',
          projectSteps(
            { measures: {} },
            {
              id: 'inventario_' + kind,
              kind,
              name,
              mounting,
              ceiling,
              openingCount: 12,
              obstacleCount: 12,
              electricalCount: 12,
              intervention: { electrical: 'yes' },
            }
          )
        );
      }
    }
  }
  return rows;
}
