// @ts-check
/**
 * Bloco legível do nicho. Só imprime o que a redução devolveu.
 */
import { roundMm } from './consensus.js';
import { activeSurveyProject, projectMeasureId } from './surveyProjects.js';
import { synthesizeProjectAxes } from './openingControl.js';
import {
  evaluatePlumbContext,
  evaluateUncertainty,
  listInterferencesFromSession,
} from './validationEngine.js';
import { computeFocusedRigidBody } from './rigidBody.js';

/**
 * @param {import('./session.js').Session} session
 * @returns {string}
 */
export function formatNicheReport(session) {
  const project = activeSurveyProject(session);
  if (!project || project.kind !== 'niche') return '';
  const axes = synthesizeProjectAxes(session, project);
  const lines = ['Nicho — síntese do vão'];
  const axisLabel = { width: 'Largura', height: 'Altura', depth: 'Profundidade' };
  for (const key of /** @type {const} */ (['width', 'height', 'depth'])) {
    const axis = axes[key];
    if (!axis) continue;
    lines.push(
      `${axisLabel[key]}: mínimo ${axis.minMm} mm na estação ${axis.minStation}; máximo ${axis.maxMm} mm; variação ${axis.variationMm} mm.`
    );
    for (const station of axis.stations) {
      lines.push(`  ${station.name}: ${station.asBuiltMm} mm`);
    }
  }
  if (axes.backDepth) {
    lines.push(
      `Fundo: mínimo ${axes.backDepth.minMm} mm em ${axes.backDepth.minStation}; máximo ${axes.backDepth.maxMm} mm; variação ${axes.backDepth.variationMm} mm.`
    );
    for (const station of axes.backDepth.stations) {
      lines.push(`  ${station.name}: ${station.asBuiltMm} mm`);
    }
  }
  const plumbId = projectMeasureId(project, 'plumb');
  const legacyPlumbId = `target_${project.id}_plumb`;
  const plumb = session.measures?.[plumbId] || session.measures?.[legacyPlumbId];
  if (plumb) {
    const ctx = evaluatePlumbContext(plumb, { session, measureId: plumbId });
    if (ctx.publicationText) lines.push(`Prumo: ${ctx.publicationText}`);
  }
  const interferences = listInterferencesFromSession(session).filter(
    (row) =>
      row.confirmed ||
      row.widthMm != null ||
      row.depthMm != null ||
      (Array.isArray(row.points) && row.points.length > 1)
  );
  if (interferences.length) {
    lines.push('Interferências registradas:');
    for (const row of interferences) {
      const trail = Array.isArray(row.points) ? ` trajetória de ${row.points.length} pontos` : '';
      const size = [
        row.widthMm != null ? `largura ocupada ${row.widthMm} mm` : '',
        row.depthMm != null ? `profundidade ocupada ${row.depthMm} mm` : '',
      ]
        .filter(Boolean)
        .join(', ');
      lines.push(`  ${row.id}${trail}${size ? ` — ${size}` : ''}`);
    }
  }
  const grids = (session.referenceGrids || []).filter(
    (grid) => !grid.projectId || grid.projectId === project.id
  );
  if (grids.length) {
    for (const grid of grids) {
      lines.push(`Planicidade pico a pico: ${grid.peakToPeakMm} mm.`);
      const plane = (session.referencePlanes || []).find((row) => row.gridId === grid.id);
      if (!plane) continue;
      lines.push(
        `Resíduo da grade: máximo para fora ${plane.maxAboveMm} mm, máximo para dentro ${plane.maxBelowMm} mm, pico a pico dos resíduos ${plane.peakToPeakMm} mm.`
      );
    }
  }
  const settings =
    session?.settings && typeof session.settings === 'object' ? session.settings : {};
  const clearanceDefined =
    settings.clearanceSpecified === true &&
    typeof settings.clearanceMm === 'number' &&
    Number.isFinite(settings.clearanceMm) &&
    settings.clearanceMm >= 0;
  const totalClr = clearanceDefined ? /** @type {number} */ (settings.clearanceMm) : 0;
  const leftClr = roundMm(totalClr / 2);
  const rightClr = roundMm(totalClr - leftClr);
  const body = computeFocusedRigidBody(session, {
    leftMm: leftClr,
    rightMm: rightClr,
    topMm: roundMm(totalClr),
  });
  if (body.ok && body.bodyWidthMm != null) {
    const uSub =
      body.uncertaintySubtractedMm != null && body.uncertaintySubtractedMm > 0
        ? ` − incerteza ${body.uncertaintySubtractedMm} mm`
        : '';
    const clrNote = clearanceDefined
      ? ''
      : ' [folga total de instalação não definida — referência sem desconto de folga]';
    lines.push(
      `Corpo rígido: largura ${body.bodyWidthMm} mm (mínimo ${body.controllingWidthMm} mm − folga esquerda ${body.leftMm} mm − folga direita ${body.rightMm} mm − perda de prumo ${body.plumbLossMm} mm${uSub})${clrNote}.`
    );
    if (body.bodyHeightMm != null) {
      lines.push(
        `Corpo rígido: altura ${body.bodyHeightMm} mm (mínimo ${body.controllingHeightMm} mm − folga superior ${body.topMm} mm − calço de piso ${body.floorShimMm} mm${uSub})${clrNote}.`
      );
    }
    if (body.trimMm != null) {
      lines.push(
        `Arremate: ${body.trimMm} mm entre o máximo das estações e o corpo rígido. Não aumenta o corpo.`
      );
    }
  }
  const widthAxis = axes.width;
  const controllingStation = widthAxis?.stations.find((row) => row.name === widthAxis.minStation);
  const widthEntry = controllingStation
    ? session.measures?.[projectMeasureId(project, controllingStation.field)] ||
      session.measures?.[`target_${project.id}_${controllingStation.field}`]
    : null;
  const uncertainty = evaluateUncertainty(widthEntry || {});
  if (uncertainty.uncertaintyStatus === 'evaluated' && uncertainty.combinedUncertaintyMm != null) {
    const grade = uncertainty.grade ? `, grau ${uncertainty.grade}` : '';
    lines.push(`±U ${uncertainty.combinedUncertaintyMm} mm (${uncertainty.label}${grade}).`);
  }
  return lines.join('\n');
}
