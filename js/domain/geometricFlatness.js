// @ts-check
// @ts-nocheck
import { roundMm } from './consensus.js';
import { activeSurveyProject, projectMeasureId } from './surveyProjects.js';
import { synthesizeProjectAxes } from './openingControl.js';
import { withPublicationMeasures } from './measureAvailability.js';
import { resolveCanonicalMeasurement } from './validationEngine.js';
import { finiteNum, round2, escapeXml } from './geometricNumeric.js';

// ============================================================================
// §11. Avaliação inteligente da planicidade + Mapa SVG divergente
// ============================================================================
function solveLinear3x3(matrix, vector) {
  const rows = matrix.map((r, i) => [...r, vector[i]]);
  for (let col = 0; col < 3; col++) {
    let pivot = col;
    for (let row = col + 1; row < 3; row++) {
      if (Math.abs(rows[row][col]) > Math.abs(rows[pivot][col])) pivot = row;
    }
    if (Math.abs(rows[pivot][col]) < 1e-9) return null;
    if (pivot !== col) {
      const tmp = rows[col];
      rows[col] = rows[pivot];
      rows[pivot] = tmp;
    }
    const scale = rows[col][col];
    for (let k = col; k < 4; k++) rows[col][k] /= scale;
    for (let row = 0; row < 3; row++) {
      if (row === col) continue;
      const factor = rows[row][col];
      for (let k = col; k < 4; k++) rows[row][k] -= factor * rows[col][k];
    }
  }
  return [rows[0][3], rows[1][3], rows[2][3]];
}

const ROW_NAMES = ['Superior', 'Centro', 'Inferior'];

const COL_NAMES = ['Esquerda', 'Centro', 'Direita'];

/**
 * Avalia a malha espacial de planicidade (3×3 ou configurável) e separa
 * método de plano comum vs. régua local, bem como inclinação global vs. resíduo (§11).
 * @param {object|null|undefined} session
 * @param {object|null|undefined} [projectOverride]
 */
export function analyzeFlatnessGrid(session, projectOverride = null) {
  const pub = session ? withPublicationMeasures(session) : null;
  const project = projectOverride || (pub ? activeSurveyProject(pub) : null);
  if (!project || (project.kind !== 'wall' && project.kind !== 'niche')) {
    return {
      applicable: false,
      status: 'not_applicable',
      rows: 3,
      cols: 3,
      cells: [],
      measuredCount: 0,
      totalCells: 9,
      completenessPct: 0,
      referencePlaneMethod: null,
      straightedgeMethod: null,
      methodsCombined: false,
    };
  }

  const rows = Math.max(2, Math.min(6, Math.floor(Number(project.flatnessGridRows) || 3)));
  const cols = Math.max(2, Math.min(6, Math.floor(Number(project.flatnessGridCols) || 3)));
  const totalCells = rows * cols;
  const axes = synthesizeProjectAxes(pub, project);
  const refWidthMm = axes.width?.minMm ?? null;
  const refHeightMm = axes.height?.minMm ?? null;

  const cells = [];
  let index = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      index += 1;
      const fieldKey =
        rows === 3 && cols === 3 ? `flatness_${index}` : `flatness_${r + 1}_${c + 1}`;
      const id = projectMeasureId(project, fieldKey);
      const legacyId = `target_${project.id}_${fieldKey}`;
      const entry = pub?.measures?.[id] || pub?.measures?.[legacyId] || null;
      const resolved = resolveCanonicalMeasurement(session, entry ? entry.id || id : id);
      const valMm = resolved.representative.valueMm;
      const fracX = cols === 1 ? 0.5 : 0.1 + (0.8 * c) / (cols - 1);
      // Linha 1 (r=0) = Superior (Y alto), Linha rows-1 = Inferior (Y baixo)
      const fracY = rows === 1 ? 0.5 : 0.9 - (0.8 * r) / (rows - 1);
      const xMm =
        finiteNum(entry?.stationXMm) ?? (refWidthMm != null ? roundMm(refWidthMm * fracX) : null);
      const yMm =
        finiteNum(entry?.stationYMm) ?? (refHeightMm != null ? roundMm(refHeightMm * fracY) : null);
      const rowLabel = rows === 3 ? ROW_NAMES[r] : `Linha ${r + 1}`;
      const colLabel = cols === 3 ? COL_NAMES[c] : `Coluna ${c + 1}`;
      cells.push({
        cellIndex: index,
        row: r + 1,
        col: c + 1,
        rowLabel,
        colLabel,
        regionName: `${rowLabel} · ${colLabel}`,
        measureId: id,
        xMm,
        yMm,
        normX: round2(fracX),
        normY: round2(fracY),
        zDeviationMm: valMm,
        direction:
          valMm == null
            ? null
            : valMm > 0
              ? 'advance_to_room'
              : valMm < 0
                ? 'recess_from_ref'
                : 'on_reference',
        status: valMm != null ? 'measured' : resolved.statuses.collection_status,
        interpolated: false,
      });
    }
  }

  const measuredCells = cells.filter((c) => c.zDeviationMm != null);
  const measuredCount = measuredCells.length;
  const completenessPct = roundMm((measuredCount / totalCells) * 100);

  // Método 2 (independente): régua / desempenadeira local (`surface_regularity`)
  const surfId = projectMeasureId(project, 'surface_regularity');
  const surfResolved = resolveCanonicalMeasurement(session, surfId);
  const straightedgeMaxGapMm =
    surfResolved.conservative.valueMm ?? surfResolved.representative.valueMm;

  let planeFit = null;
  if (measuredCount >= 3) {
    // Ajuste z = a*u + b*v + c onde u (mm ou índice X) e v (mm ou índice Y, +Y para cima a partir do piso)
    const usePhysicalCoords = refWidthMm != null && refHeightMm != null;
    const pts = measuredCells
      .map((cell) => ({
        cell,
        u: usePhysicalCoords ? cell.xMm : cell.col,
        v: usePhysicalCoords ? cell.yMm : rows - cell.row + 1,
        z: cell.zDeviationMm,
      }))
      .filter((p) => Number.isFinite(p.u) && Number.isFinite(p.v) && Number.isFinite(p.z));
    if (pts.length >= 3) {
      const nPts = pts.length;
      const meanU = pts.reduce((acc, p) => acc + p.u, 0) / nPts;
      const meanV = pts.reduce((acc, p) => acc + p.v, 0) / nPts;
      const maxAbsDu = Math.max(...pts.map((p) => Math.abs(p.u - meanU)), 0);
      const maxAbsDv = Math.max(...pts.map((p) => Math.abs(p.v - meanV)), 0);
      // Exige extensão não degenerada em ambos os eixos antes de ajustar um plano 2D
      const minSpan = usePhysicalCoords ? 25 : 0.25;
      if (maxAbsDu >= minSpan && maxAbsDv >= minSpan) {
        let suu = 0,
          suv = 0,
          su = 0,
          svv = 0,
          sv = 0,
          suz = 0,
          svz = 0,
          sz = 0;
        for (const p of pts) {
          const un = (p.u - meanU) / maxAbsDu;
          const vn = (p.v - meanV) / maxAbsDv;
          suu += un * un;
          suv += un * vn;
          su += un;
          svv += vn * vn;
          sv += vn;
          suz += un * p.z;
          svz += vn * p.z;
          sz += p.z;
        }
        // Determinante de correlação 2D: rejeita estações colineares/quase colineares (ex.: 3 pontos na mesma linha)
        const det2D = suu * svv - suv * suv;
        const wellConditioned = det2D > 1e-3 * Math.max(suu * svv, 1e-6);
        const solvedNorm = wellConditioned
          ? solveLinear3x3(
              [
                [suu, suv, su],
                [suv, svv, sv],
                [su, sv, nPts],
              ],
              [suz, svz, sz]
            )
          : null;
        if (solvedNorm) {
          const [aNorm, bNorm, cNorm] = solvedNorm;
          const a = aNorm / maxAbsDu;
          const b = bNorm / maxAbsDv;
          const c = cNorm - a * meanU - b * meanV;
          const residualByCell = {};
          const resValues = [];
          for (const p of pts) {
            const res = roundMm(p.z - (a * p.u + b * p.v + c));
            residualByCell[p.cell.cellIndex] = res;
            resValues.push({ cell: p.cell, residualMm: res });
          }
          const maxRes = Math.max(...resValues.map((r) => r.residualMm));
          const minRes = Math.min(...resValues.map((r) => r.residualMm));
          const residualAmplitudeMm = roundMm(maxRes - minRes);
          const tiltXMmPerM = usePhysicalCoords ? round2(a * 1000) : null;
          const tiltYMmPerM = usePhysicalCoords ? round2(b * 1000) : null;
          const rawAmp = roundMm(
            Math.max(...measuredCells.map((m) => m.zDeviationMm)) -
              Math.min(...measuredCells.map((m) => m.zDeviationMm))
          );
          const isTiltedButPlanar = rawAmp > 6 && residualAmplitudeMm <= 3;
          planeFit = {
            coordinateBasis: usePhysicalCoords ? 'physical_mm' : 'grid_index',
            yAxisPositiveDirection: 'up',
            tiltXMmPerM,
            tiltYMmPerM,
            tiltYTopToBottomMmPerM: tiltYMmPerM != null ? round2(-tiltYMmPerM) : null,
            residualByCell,
            maxPositiveResidualMm: roundMm(Math.max(0, maxRes)),
            maxNegativeResidualMm: roundMm(Math.min(0, minRes)),
            residualAmplitudeMm,
            isTiltedButPlanar,
            interpretationPtBr: isTiltedButPlanar
              ? `Superfície aproximadamente plana (resíduo ${residualAmplitudeMm} mm), porém inclinada globalmente em relação ao plano de referência (amplitude bruta ${rawAmp} mm).`
              : `Desvio residual de planicidade pico a pico de ${residualAmplitudeMm} mm após descontar inclinação global.`,
          };
        }
      }
    }
  }

  let referencePlaneStats = null;
  if (measuredCount >= 1) {
    const zs = measuredCells.map((c) => c.zDeviationMm);
    const maxZ = Math.max(...zs);
    const minZ = Math.min(...zs);
    const critical = measuredCells
      .slice()
      .sort((a, b) => Math.abs(b.zDeviationMm) - Math.abs(a.zDeviationMm))
      .slice(0, 2)
      .map((c) => `${c.regionName} (${c.zDeviationMm > 0 ? '+' : ''}${c.zDeviationMm} mm)`);
    referencePlaneStats = {
      referencePlaneId: `ref_plane_${project.id}`,
      method: 'reference_plane',
      maxPositiveMm: maxZ > 0 ? maxZ : 0,
      maxNegativeMm: minZ < 0 ? minZ : 0,
      minObservedMm: minZ,
      maxObservedMm: maxZ,
      amplitudeMm: measuredCount >= 2 ? roundMm(maxZ - minZ) : null,
      criticalRegions: critical,
      planeFit,
    };
  }

  const status =
    measuredCount === totalCells
      ? 'complete_grid'
      : measuredCount >= 3
        ? 'partial_grid'
        : straightedgeMaxGapMm != null
          ? 'local_straightedge_only'
          : measuredCount > 0
            ? 'insufficient_points'
            : 'not_evaluated';

  return {
    applicable: true,
    status,
    evaluated: measuredCount >= 3 || straightedgeMaxGapMm != null,
    rows,
    cols,
    totalCells,
    measuredCount,
    completenessPct,
    cells,
    referencePlaneMethod: referencePlaneStats,
    straightedgeMethod:
      straightedgeMaxGapMm != null
        ? {
            measureId: surfId,
            method: 'local_straightedge',
            maxLocalIrregularityMm: straightedgeMaxGapMm,
            notePtBr:
              'Avaliação local por régua/desempenadeira — não combinada com o mapa espacial de plano comum.',
          }
        : null,
    methodsCombined: false,
  };
}

/**
 * Gera mapa gráfico vetorial SVG de planicidade com cores divergentes e legenda em mm (§11.4).
 * Diferencia estritamente células medidas de células pendentes (zero interpolação fictícia).
 * @param {ReturnType<typeof analyzeFlatnessGrid>} flatness
 * @param {{ width?: number, height?: number, theme?: 'sun'|'dark', title?: string }} [opts]
 */
export function generateFlatnessHeatmapSvg(flatness, opts = {}) {
  const W = opts.width || 440;
  const H = opts.height || 290;
  const theme = opts.theme === 'dark' ? 'dark' : 'sun';
  const bg = theme === 'dark' ? '#131922' : '#ffffff';
  const fg = theme === 'dark' ? '#e5edf5' : '#1a202c';
  const muted = theme === 'dark' ? '#94a3b8' : '#64748b';
  const border = theme === 'dark' ? '#334155' : '#cbd5e1';

  if (!flatness || !flatness.applicable) {
    return `<svg data-flatness-map="empty" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} 90" width="100%" role="img" aria-label="Mapa de planicidade não aplicável"><rect width="${W}" height="90" rx="8" fill="${bg}" stroke="${border}"/><text x="${W / 2}" y="48" text-anchor="middle" fill="${muted}" font-size="12" font-family="Segoe UI,system-ui,sans-serif">Mapa de planicidade não aplicável a esta tipologia.</text></svg>`;
  }

  const rows = flatness.rows || 3;
  const cols = flatness.cols || 3;
  const padLeft = 82;
  const padTop = 58;
  const gridW = W - padLeft - 24;
  const gridH = H - padTop - 62;
  const cellW = gridW / cols;
  const cellH = gridH / rows;

  const measuredAbs = flatness.cells
    .filter((c) => c.zDeviationMm != null)
    .map((c) => Math.abs(c.zDeviationMm));
  const scaleMax = Math.max(10, ...(measuredAbs.length ? measuredAbs : [10]));

  function cellFill(z) {
    if (z == null) return theme === 'dark' ? '#1e293b' : '#f8fafc';
    if (Math.abs(z) < 0.05) return theme === 'dark' ? '#1e3a2f' : '#ecfdf5';
    const ratio = Math.min(1, Math.abs(z) / scaleMax);
    if (z > 0) {
      // Avanço em direção ao ambiente (+): âmbar / vermelho suave
      const alpha = (0.18 + 0.52 * ratio).toFixed(2);
      return `rgba(217, 119, 6, ${alpha})`;
    }
    // Recuo em relação à referência (-): azul divergente
    const alpha = (0.18 + 0.52 * ratio).toFixed(2);
    return `rgba(37, 99, 235, ${alpha})`;
  }

  const colHeaders = Array.from({ length: cols }, (_, c) => {
    const label = cols === 3 ? COL_NAMES[c].toUpperCase() : `COL ${c + 1}`;
    const cx = padLeft + c * cellW + cellW / 2;
    return `<text x="${cx.toFixed(1)}" y="${padTop - 8}" text-anchor="middle" fill="${muted}" font-size="10" font-weight="700" font-family="Segoe UI,system-ui,sans-serif">${escapeXml(label)}</text>`;
  }).join('');

  const rowHeaders = Array.from({ length: rows }, (_, r) => {
    const label = rows === 3 ? ROW_NAMES[r].toUpperCase() : `LIN ${r + 1}`;
    const cy = padTop + r * cellH + cellH / 2 + 4;
    return `<text x="${padLeft - 8}" y="${cy.toFixed(1)}" text-anchor="end" fill="${muted}" font-size="10" font-weight="700" font-family="Segoe UI,system-ui,sans-serif">${escapeXml(label)}</text>`;
  }).join('');

  const cellsSvg = flatness.cells
    .map((cell) => {
      const x = padLeft + (cell.col - 1) * cellW + 3;
      const y = padTop + (cell.row - 1) * cellH + 3;
      const w = Math.max(10, cellW - 6);
      const h = Math.max(10, cellH - 6);
      const z = cell.zDeviationMm;
      const dash = z == null ? ' stroke-dasharray="4 3"' : '';
      const valText = z == null ? 'Pendente' : z > 0 ? `+${z} mm` : z === 0 ? '0 mm' : `${z} mm`;
      const res = flatness.referencePlaneMethod?.planeFit?.residualByCell?.[cell.cellIndex];
      const subText =
        z == null
          ? 'sem observação'
          : res != null
            ? `resíduo ${res > 0 ? '+' : ''}${res} mm`
            : cell.xMm != null && cell.yMm != null
              ? `(${Math.round(cell.xMm)}; ${Math.round(cell.yMm)})`
              : 'observado';
      return `<g data-flatness-cell="${cell.cellIndex}" data-step-id="${escapeXml(cell.measureId)}">
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="6" fill="${cellFill(z)}" stroke="${border}" stroke-width="1.5"${dash}/>
        <text x="${(x + w / 2).toFixed(1)}" y="${(y + h / 2 - 2).toFixed(1)}" text-anchor="middle" fill="${z == null ? muted : fg}" font-size="${z == null ? '11' : '13'}" font-weight="700" font-family="Segoe UI,system-ui,sans-serif">${escapeXml(valText)}</text>
        <text x="${(x + w / 2).toFixed(1)}" y="${(y + h / 2 + 13).toFixed(1)}" text-anchor="middle" fill="${muted}" font-size="9.5" font-family="Segoe UI,system-ui,sans-serif">${escapeXml(subText)}</text>
      </g>`;
    })
    .join('');

  const title = opts.title || 'Mapa de Planicidade (malha espacial observada — sem interpolação)';
  const subtitle =
    flatness.measuredCount === 0
      ? `Planicidade em malha não avaliada (0/${flatness.totalCells} pontos medidos)`
      : `Completude: ${flatness.measuredCount}/${flatness.totalCells} pontos (${flatness.completenessPct}%) · Amplitude: ${flatness.referencePlaneMethod?.amplitudeMm ?? '—'} mm`;

  const legendY = H - 34;
  return `<svg data-flatness-map="grid" data-drawing-theme="${theme}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${escapeXml(title)}: ${escapeXml(subtitle)}">
    <rect width="${W}" height="${H}" rx="10" fill="${bg}" stroke="${border}"/>
    <text x="${W / 2}" y="20" text-anchor="middle" fill="${fg}" font-size="13.5" font-weight="700" font-family="Segoe UI,system-ui,sans-serif">${escapeXml(title)}</text>
    <text x="${W / 2}" y="37" text-anchor="middle" fill="${muted}" font-size="10.5" font-family="Segoe UI,system-ui,sans-serif">${escapeXml(subtitle)}</text>
    ${colHeaders}
    ${rowHeaders}
    ${cellsSvg}
    <g transform="translate(16, ${legendY})" font-family="Segoe UI,system-ui,sans-serif" font-size="9.5" fill="${muted}">
      <rect x="0" y="0" width="12" height="12" rx="2" fill="rgba(37, 99, 235, 0.45)" stroke="${border}"/>
      <text x="16" y="10">−mm Recuo</text>
      <rect x="86" y="0" width="12" height="12" rx="2" fill="${theme === 'dark' ? '#1e3a2f' : '#ecfdf5'}" stroke="${border}"/>
      <text x="102" y="10">0 Referência</text>
      <rect x="180" y="0" width="12" height="12" rx="2" fill="rgba(217, 119, 6, 0.45)" stroke="${border}"/>
      <text x="196" y="10">+mm Avanço ao ambiente</text>
      <rect x="328" y="0" width="12" height="12" rx="2" fill="${theme === 'dark' ? '#1e293b' : '#f8fafc'}" stroke="${border}" stroke-dasharray="3 2"/>
      <text x="344" y="10">Pendente</text>
    </g>
  </svg>`;
}
