// @ts-check
/**
 * Corpo rígido do projeto focado. Não importa planningZones (ciclo com a auditoria).
 */
import { roundMm } from './consensus.js';
import { activeSurveyProject, projectMeasureId } from './surveyProjects.js';
import { synthesizeProjectAxes } from './openingControl.js';
import { evaluatePlumbContext, evaluateUncertainty } from './validationEngine.js';

/**
 * Mínimo das estações, menos folga esquerda, folga direita, perda de prumo e calço.
 * Incerteza só entra com modelo nomeado e estado `evaluated`.
 * @param {import('./session.js').Session|null|undefined} session
 * @param {{ leftMm?: number, rightMm?: number, topMm?: number, backMm?: number, floorShimMm?: number, plumbLossMm?: number }} [opts]
 */
export function computeFocusedRigidBody(session, opts = {}) {
  const project = session ? activeSurveyProject(session) : null;
  if (!project || project.kind === 'room') return { ok: false, reason: 'sem_projeto_focado' };
  if (
    Object.values(opts).some(
      (value) =>
        value != null && (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
    )
  ) {
    return {
      ok: false,
      reason: 'folgas_invalidas',
      bodyWidthMm: null,
      bodyHeightMm: null,
      bodyDepthMm: null,
    };
  }
  const axes = synthesizeProjectAxes(session, project);
  const num = (value, fallback) =>
    typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  const leftMm = num(opts.leftMm, 0);
  const rightMm = num(opts.rightMm, 0);
  const topMm = num(opts.topMm, 0);
  const backMm = num(opts.backMm, 0);
  const floorShimMm = num(opts.floorShimMm, 0);
  const plumbId = projectMeasureId(project, 'plumb');
  const plumbMeasure = session?.measures?.[plumbId];
  const plumb = plumbMeasure
    ? evaluatePlumbContext(plumbMeasure, { session, measureId: plumbId })
    : null;
  let plumbLossMm = num(opts.plumbLossMm, 0);
  if (
    opts.plumbLossMm == null &&
    plumb &&
    !plumb.dependentsPending &&
    plumb.baseHeightMm != null &&
    plumb.baseHeightMm > 0
  ) {
    const pieceH =
      axes.height?.minMm != null && axes.height.minMm > 0 ? axes.height.minMm : plumb.baseHeightMm;
    const conservativePlumbMm =
      typeof plumb.maxMagnitudeMm === 'number' && Number.isFinite(plumb.maxMagnitudeMm)
        ? Math.abs(plumb.maxMagnitudeMm)
        : Math.abs(plumb.recordedMm || 0);
    plumbLossMm = roundMm(conservativePlumbMm * (pieceH / plumb.baseHeightMm));
  }
  const depthCandidates = [axes.depth?.minMm, axes.backDepth?.minMm].filter(
    (n) => typeof n === 'number'
  );
  const controllingDepthMm = depthCandidates.length ? Math.min(...depthCandidates) : null;
  const controlling = axes.width?.stations.find((row) => row.name === axes.width?.minStation);
  const entry = controlling
    ? session?.measures?.[projectMeasureId(project, controlling.field)]
    : null;
  const uncertainty = evaluateUncertainty(entry || {});
  const uncertaintySubtractedMm =
    uncertainty.uncertaintyStatus === 'evaluated' && uncertainty.combinedUncertaintyMm != null
      ? uncertainty.combinedUncertaintyMm
      : 0;
  const controllingWidthMm = axes.width?.minMm ?? null;
  const bodyWidthMm =
    controllingWidthMm == null
      ? null
      : roundMm(controllingWidthMm - leftMm - rightMm - plumbLossMm - uncertaintySubtractedMm);
  const bodyHeightMm =
    axes.height?.minMm == null ? null : roundMm(axes.height.minMm - topMm - floorShimMm);
  const bodyDepthMm = controllingDepthMm == null ? null : roundMm(controllingDepthMm - backMm);
  const trimMm = axes.width && bodyWidthMm != null ? roundMm(axes.width.maxMm - bodyWidthMm) : null;
  if ([bodyWidthMm, bodyHeightMm, bodyDepthMm].some((value) => value != null && value <= 0)) {
    return {
      ok: false,
      reason: 'corpo_nao_cabe',
      bodyWidthMm: null,
      bodyHeightMm: null,
      bodyDepthMm: null,
    };
  }
  /** @type {{ code: string, message: string }[]} */
  const warnings = [];
  if (axes.width && axes.width.variationMm > 0 && trimMm != null) {
    warnings.push({
      code: 'walls_not_parallel',
      message: `Paredes não paralelas (variação ${axes.width.variationMm} mm): prever painel de arremate de ~${trimMm} mm.`,
    });
  }
  return {
    ok: true,
    controllingWidthMm,
    controllingHeightMm: axes.height?.minMm ?? null,
    controllingDepthMm,
    bodyWidthMm,
    bodyHeightMm,
    bodyDepthMm,
    trimMm,
    leftMm,
    rightMm,
    topMm,
    backMm,
    plumbLossMm,
    floorShimMm,
    uncertaintyStatus: uncertainty.uncertaintyStatus,
    uncertaintySubtractedMm,
    warnings,
  };
}
