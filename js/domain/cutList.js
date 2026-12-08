// @ts-check
/**
 * F5 — Lista de corte e ficha de instalação a partir de planningZones (F4).
 * Domínio puro: sem DOM, sem localStorage, sem import de app/ui.
 *
 * Material: quantidades sempre arredondadas para cima (nunca subestimar compra).
 */

import {
  computeZoneFit,
  normalizePlanningZones,
  executablePlanningZones,
  createPlanningZone,
} from './planningZones.js';
import {
  createProjectSettings,
  DEFAULT_MATERIAL_THICKNESS_MM,
  DEFAULT_EDGE_BAND_MM,
  DEFAULT_CLEARANCE_MM,
} from './settings.js';

/**
 * @typedef {object} CutPiece
 * @property {string} id
 * @property {string} zoneId
 * @property {string} zoneLabel
 * @property {string} label - rótulo da peça (pt-BR)
 * @property {number|null} widthMm
 * @property {number|null} heightMm
 * @property {number|null} depthMm
 * @property {number} qty
 * @property {number} thicknessMm
 * @property {number} areaM2 - área de chapa desta linha (já × qty), antes do ceil global
 * @property {number} edgeBandM - m lineares de fita desta linha (já × qty), antes do ceil global
 * @property {string} kind - kind da zona de origem
 */

/**
 * @typedef {object} CutListWarning
 * @property {string} code
 * @property {'info'|'warn'|'error'} severity
 * @property {string} message
 */

/**
 * @typedef {object} CutList
 * @property {CutPiece[]} pieces
 * @property {{ sheetAreaM2: number, edgeBandM: number }} totals
 * @property {CutListWarning[]} warnings
 * @property {number} materialThicknessMm
 * @property {number} edgeBandMm
 * @property {number} clearanceMm
 */

/** Intervalo típico entre suportes de trilho de cortina (mm). */
export const CURTAIN_SUPPORT_SPACING_MM = 600;

/** Espessura típica do painel de fundo (costas) em MDF/HDF fino (mm). */
export const BACK_PANEL_THICKNESS_MM = 6;

/**
 * Arredonda quantidade contínua para cima com `decimals` casas (nunca subestima).
 * @param {number} value
 * @param {number} [decimals=2]
 * @returns {number}
 */
export function ceilMaterial(value, decimals = 2) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0;
  const f = 10 ** Math.max(0, Math.floor(decimals));
  return Math.ceil(value * f - Number.EPSILON) / f;
}

/**
 * @param {unknown} n
 * @returns {number|null}
 */
function positiveMm(n) {
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return null;
  return n;
}

/**
 * @param {Partial<import('./planningZones.js').PlanningZone>|null|undefined} zone
 * @returns {string}
 */
function zoneLabelOf(zone) {
  const lab = zone && typeof zone.label === 'string' ? zone.label.trim() : '';
  if (lab) return lab;
  /** @type {Record<string, string>} */
  const kindLabels = {
    cabinet: 'Armário',
    curtain: 'Cortina/persiana',
    ceiling: 'Rebaixo/teto',
    generic: 'Genérica',
  };
  return kindLabels[/** @type {string} */ (zone?.kind || '')] || 'Zona';
}

/**
 * Resolve espessura / fita / folga a partir de opts e settings da sessão.
 * Rejeita negativos (retorna ok:false + warning).
 * @param {import('./planningZones.js').SessionLike|null|undefined} session
 * @param {{
 *   materialThicknessMm?: number,
 *   edgeBandMm?: number,
 *   clearanceMm?: number,
 * }} [opts]
 * @returns {{
 *   ok: boolean,
 *   materialThicknessMm: number,
 *   edgeBandMm: number,
 *   clearanceMm: number,
 *   warnings: CutListWarning[],
 * }}
 */
function resolveMaterialOpts(session, opts = {}) {
  /** @type {CutListWarning[]} */
  const warnings = [];
  const settings = createProjectSettings(
    session && typeof session === 'object' && /** @type {any} */ (session).settings
      ? /** @type {any} */ (session).settings
      : {}
  );

  /**
   * @param {unknown} raw
   * @param {number} fallback
   * @param {string} label
   * @param {string} code
   */
  function pickNonNeg(raw, fallback, label, code) {
    if (raw == null) return fallback;
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
      warnings.push({
        code,
        severity: 'warn',
        message: `${label} inválida — usando padrão ${fallback} mm.`,
      });
      return fallback;
    }
    if (raw < 0) {
      warnings.push({
        code,
        severity: 'error',
        message: `${label} negativa (${raw} mm) rejeitada — lista de corte vazia.`,
      });
      return NaN;
    }
    return raw;
  }

  const materialThicknessMm = pickNonNeg(
    opts.materialThicknessMm ?? settings.materialThicknessMm,
    DEFAULT_MATERIAL_THICKNESS_MM,
    'Espessura de material',
    'negative_thickness'
  );
  const edgeBandMm = pickNonNeg(
    opts.edgeBandMm ?? settings.edgeBandMm,
    DEFAULT_EDGE_BAND_MM,
    'Espessura da fita de borda',
    'negative_edge_band'
  );
  const clearanceMm = pickNonNeg(
    opts.clearanceMm ?? settings.clearanceMm,
    DEFAULT_CLEARANCE_MM,
    'Folga global',
    'negative_clearance'
  );

  const ok =
    Number.isFinite(materialThicknessMm) &&
    Number.isFinite(edgeBandMm) &&
    Number.isFinite(clearanceMm);

  return {
    ok,
    materialThicknessMm: ok ? materialThicknessMm : DEFAULT_MATERIAL_THICKNESS_MM,
    edgeBandMm: ok ? edgeBandMm : DEFAULT_EDGE_BAND_MM,
    clearanceMm: ok ? clearanceMm : DEFAULT_CLEARANCE_MM,
    warnings,
  };
}

/**
 * Área de face retangular em m² (w×h em mm).
 * @param {number|null} wMm
 * @param {number|null} hMm
 * @param {number} [qty=1]
 */
function faceAreaM2(wMm, hMm, qty = 1) {
  if (wMm == null || hMm == null || wMm <= 0 || hMm <= 0) return 0;
  return (wMm * hMm * qty) / 1_000_000;
}

/**
 * Perímetro de face retangular em m (todos os 4 lados) × qty.
 * @param {number|null} wMm
 * @param {number|null} hMm
 * @param {number} [qty=1]
 */
function facePerimeterM(wMm, hMm, qty = 1) {
  if (wMm == null || hMm == null || wMm <= 0 || hMm <= 0) return 0;
  return ((2 * (wMm + hMm)) / 1000) * qty;
}

/**
 * Monta peças de corte a partir de uma zona + fit.
 * @param {import('./planningZones.js').PlanningZone} zone
 * @param {import('./planningZones.js').ZoneFit} fit
 * @param {number} thicknessMm
 * @param {number} clearanceMm
 * @returns {{ pieces: CutPiece[], warnings: CutListWarning[] }}
 */
function piecesFromZone(zone, fit, thicknessMm, clearanceMm, explicitGlobalClearance = false) {
  /** @type {CutPiece[]} */
  const pieces = [];
  /** @type {CutListWarning[]} */
  const warnings = [];
  const zLabel = zoneLabelOf(zone);
  const kind = zone.kind || 'generic';
  const rec = fit.recommended || {};
  const rawClr = clearanceMm > 0 ? clearanceMm : 0;
  // Evita subtrair `settings.clearanceMm` duas vezes quando `computeZoneFit` já descontou folgas da zona.
  const zoneHasWidthClearance = (zone?.clearances?.sideMm ?? 0) > 0;
  const zoneHasHeightClearance =
    (zone?.clearances?.topMm ?? 0) > 0 || (zone?.clearances?.floorClearanceMm ?? 0) > 0;
  const clrW = explicitGlobalClearance || !zoneHasWidthClearance ? rawClr : 0;
  const clrH = explicitGlobalClearance || !zoneHasHeightClearance ? rawClr : 0;

  /**
   * @param {string} pieceKey
   * @param {string} label
   * @param {number|null} widthMm
   * @param {number|null} heightMm
   * @param {number|null} [depthMm]
   * @param {number} [qty=1]
   */
  function pushPiece(pieceKey, label, widthMm, heightMm, depthMm = null, qty = 1) {
    const w = positiveMm(widthMm != null && clrW > 0 ? widthMm - clrW : widthMm);
    const h = positiveMm(heightMm != null && clrH > 0 ? heightMm - clrH : heightMm);
    const d = positiveMm(depthMm);
    // Pula se dimensões principais ausentes/N/A
    if (w == null && h == null) return;
    // Para área usa o melhor par disponível (w×h, w×d, h×d)
    let areaW = w;
    let areaH = h;
    if (areaW == null || areaH == null) {
      if (w != null && d != null) {
        areaW = w;
        areaH = d;
      } else if (h != null && d != null) {
        areaW = h;
        areaH = d;
      }
    }
    const q = qty > 0 ? Math.ceil(qty) : 1;
    const areaM2 = faceAreaM2(areaW, areaH, q);
    const edgeBandM = facePerimeterM(areaW, areaH, q);
    pieces.push({
      id: `${zone.id}__${pieceKey}`,
      zoneId: zone.id,
      zoneLabel: zLabel,
      label,
      widthMm: w,
      heightMm: h,
      depthMm: d,
      qty: q,
      thicknessMm,
      areaM2,
      edgeBandM,
      kind,
    });
  }

  if (kind === 'cabinet') {
    const w = positiveMm(rec.widthMm);
    const h = positiveMm(rec.heightMm);
    const d = positiveMm(rec.depthMm);
    if (w == null && h == null && d == null) {
      warnings.push({
        code: 'zone_no_dims',
        severity: 'info',
        message: `Zona [${zLabel}]: sem dimensões recomendadas (N/A ou ausentes) — nenhuma peça gerada.`,
      });
      return { pieces, warnings };
    }
    // Componentes típicos de caixa quando há L×A×P; senão uma peça com as cotas disponíveis.
    // A folga global `clr` reduz o envelope frontal L×A de encaixe, sem encurtar a profundidade `d` do móvel.
    if (w != null && h != null && d != null) {
      const boxW = positiveMm(clrW > 0 ? w - clrW : w);
      const boxH = positiveMm(clrH > 0 ? h - clrH : h);
      const pushRaw = (
        pieceKey,
        label,
        pW,
        pH,
        pD,
        qty,
        pieceThickness = thicknessMm,
        applyEdgeBand = true
      ) => {
        if (pW == null && pH == null) return;
        const q = qty > 0 ? Math.ceil(qty) : 1;
        pieces.push({
          id: `${zone.id}__${pieceKey}`,
          zoneId: zone.id,
          zoneLabel: zLabel,
          label,
          widthMm: pW,
          heightMm: pH,
          depthMm: positiveMm(pD),
          qty: q,
          thicknessMm: pieceThickness,
          areaM2: faceAreaM2(pW, pH, q),
          edgeBandM: applyEdgeBand ? facePerimeterM(pW, pH, q) : 0,
          kind,
        });
      };
      if (boxW != null && boxH != null) {
        const innerW = positiveMm(boxW - 2 * thicknessMm);
        const backThickness =
          thicknessMm > 0 ? Math.min(BACK_PANEL_THICKNESS_MM, thicknessMm) : thicknessMm;
        pushRaw('laterais', `Laterais — ${zLabel}`, d, boxH, thicknessMm, 2);
        if (innerW != null) {
          pushRaw('base_tampo', `Base e tampo — ${zLabel}`, innerW, d, thicknessMm, 2);
        } else {
          warnings.push({
            code: 'cabinet_width_below_thickness',
            severity: 'warn',
            message: `Zona [${zLabel}]: largura externa (${boxW} mm) menor ou igual a 2× espessura (${2 * thicknessMm} mm) — base/tampo internos omitidos.`,
          });
        }
        pushRaw(
          'costas',
          `Costas (fundo) — ${zLabel}`,
          boxW,
          boxH,
          backThickness,
          1,
          backThickness,
          false
        );
      }
    } else {
      pushPiece('corpo', `Corpo — ${zLabel}`, w, h, d, 1);
    }
  } else if (kind === 'curtain') {
    const track = positiveMm(rec.trackWidthMm ?? rec.widthMm);
    const drop = positiveMm(rec.dropMm ?? rec.heightMm);
    if (track == null && drop == null) {
      warnings.push({
        code: 'zone_no_dims',
        severity: 'info',
        message: `Zona [${zLabel}]: sem trilho/queda recomendados — nenhuma peça gerada.`,
      });
      return { pieces, warnings };
    }
    if (track != null) {
      const wTrack = positiveMm(clrW > 0 ? track - clrW : track);
      if (wTrack != null) {
        pieces.push({
          id: `${zone.id}__trilho`,
          zoneId: zone.id,
          zoneLabel: zLabel,
          label: `Trilho — ${zLabel}`,
          widthMm: wTrack,
          heightMm: positiveMm(thicknessMm),
          depthMm: null,
          qty: 1,
          thicknessMm,
          areaM2: 0,
          edgeBandM: 0,
          kind,
        });
      }
    }
    if (track != null && drop != null) {
      const wFabric = positiveMm(clrW > 0 ? track - clrW : track);
      const hFabric = positiveMm(clrH > 0 ? drop - clrH : drop);
      if (wFabric != null && hFabric != null) {
        pieces.push({
          id: `${zone.id}__tecido`,
          zoneId: zone.id,
          zoneLabel: zLabel,
          label: `Painel/tecido — ${zLabel}`,
          widthMm: wFabric,
          heightMm: hFabric,
          depthMm: null,
          qty: 1,
          thicknessMm,
          areaM2: 0,
          edgeBandM: 0,
          kind,
        });
      }
    }
  } else if (kind === 'ceiling') {
    // Rebaixo: se houver largura/profundidade controlantes, gera painel
    const w = positiveMm(fit.controllingWidthMm ?? rec.widthMm);
    const d = positiveMm(fit.controllingDepthMm ?? rec.depthMm);
    if (w != null && d != null) {
      pushPiece('painel', `Painel de rebaixo — ${zLabel}`, w, d, thicknessMm, 1);
    } else {
      warnings.push({
        code: 'zone_no_panel_dims',
        severity: 'info',
        message: `Zona [${zLabel}]: rebaixo sem largura×profundidade — sem peça de chapa (ver ficha de instalação).`,
      });
    }
  } else {
    // generic
    const w = positiveMm(rec.widthMm);
    const h = positiveMm(rec.heightMm);
    const d = positiveMm(rec.depthMm);
    if (w == null && h == null && d == null) {
      warnings.push({
        code: 'zone_no_dims',
        severity: 'info',
        message: `Zona [${zLabel}]: sem dimensões — nenhuma peça gerada.`,
      });
      return { pieces, warnings };
    }
    pushPiece('peca', `Peça — ${zLabel}`, w, h, d, 1);
  }

  return { pieces, warnings };
}

/**
 * Constrói lista de corte a partir das zonas de projeto (F4).
 * @param {import('./planningZones.js').SessionLike|null|undefined} session
 * @param {import('./planningZones.js').PlanningZone[]|null|undefined} [zones]
 * @param {{
 *   materialThicknessMm?: number,
 *   edgeBandMm?: number,
 *   clearanceMm?: number,
 * }} [opts]
 * @returns {CutList}
 */
export function buildCutList(session, zones, opts = {}) {
  const mat = resolveMaterialOpts(session, opts);
  /** @type {CutListWarning[]} */
  const warnings = [...mat.warnings];

  if (!mat.ok) {
    return {
      pieces: [],
      totals: { sheetAreaM2: 0, edgeBandM: 0 },
      warnings,
      materialThicknessMm: mat.materialThicknessMm,
      edgeBandMm: mat.edgeBandMm,
      clearanceMm: mat.clearanceMm,
    };
  }

  const zoneList = zones != null ? normalizePlanningZones(zones) : executablePlanningZones(session);
  const explicitGlobalClearance = opts.clearanceMm != null;

  /** @type {CutPiece[]} */
  const pieces = [];

  if (zoneList.length === 0) {
    warnings.push({
      code: 'empty_zones',
      severity: 'info',
      message: 'Nenhuma zona de projeto — lista de corte vazia. Crie zonas na revisão (F4).',
    });
  }

  for (const zone of zoneList) {
    const fit = computeZoneFit(session, zone);
    // Propaga avisos relevantes do fit (folga negativa já tratada no fit)
    for (const w of fit.warnings || []) {
      if (w.code === 'negative_clearance') {
        warnings.push({
          code: 'negative_clearance',
          severity: 'error',
          message: `Zona [${zoneLabelOf(zone)}]: ${w.message}`,
        });
      }
    }
    // Se a zona tem folga raw negativa, ainda assim gera peças (fit já zerou) —
    // mas se opts.clearanceMm for negativo já retornamos vazio acima.
    const built = piecesFromZone(
      zone,
      fit,
      mat.materialThicknessMm,
      mat.clearanceMm,
      explicitGlobalClearance
    );
    pieces.push(...built.pieces);
    warnings.push(...built.warnings);
  }

  let rawArea = 0;
  let rawEdge = 0;
  for (const p of pieces) {
    rawArea += p.areaM2;
    rawEdge += p.edgeBandM;
  }

  return {
    pieces,
    totals: {
      sheetAreaM2: ceilMaterial(rawArea, 2),
      edgeBandM: ceilMaterial(rawEdge, 2),
    },
    warnings,
    materialThicknessMm: mat.materialThicknessMm,
    edgeBandMm: mat.edgeBandMm,
    clearanceMm: mat.clearanceMm,
  };
}

/**
 * Texto legível da lista de corte (pt-BR).
 * @param {CutList} cutList
 * @param {(mm: number|null|undefined) => string} [fmt]
 * @returns {string}
 */
export function formatCutListText(cutList, fmt) {
  const formatMm = typeof fmt === 'function' ? fmt : (mm) => (mm == null ? '—' : `${mm} mm`);

  const lines = [
    '=== Lista de corte (estimativa) ===',
    `Espessura de chapa: ${formatMm(cutList.materialThicknessMm)}`,
    `Fita de borda (ref.): ${formatMm(cutList.edgeBandMm)}`,
    cutList.clearanceMm > 0 ? `Folga global aplicada: ${formatMm(cutList.clearanceMm)}` : null,
    '',
  ].filter((x) => x != null);

  if (!cutList.pieces.length) {
    lines.push('(nenhuma peça — associe medidas às zonas de projeto ou confira avisos)');
  } else {
    lines.push('Peças:');
    let i = 1;
    for (const p of cutList.pieces) {
      const dims = [
        p.widthMm != null ? `L ${formatMm(p.widthMm)}` : null,
        p.heightMm != null ? `A ${formatMm(p.heightMm)}` : null,
        p.depthMm != null ? `P ${formatMm(p.depthMm)}` : null,
      ]
        .filter(Boolean)
        .join(' × ');
      lines.push(
        `  ${i}. [${p.qty}×] ${p.label}${dims ? ` — ${dims}` : ''} · esp. ${formatMm(p.thicknessMm)}`
      );
      i += 1;
    }
  }

  lines.push(
    '',
    'Totais de material (sempre arredondados para cima):',
    `  Área de chapa: ${cutList.totals.sheetAreaM2} m²`,
    `  Fita de borda: ${cutList.totals.edgeBandM} m`,
    ''
  );

  if (cutList.warnings?.length) {
    lines.push('Avisos:');
    for (const w of cutList.warnings) {
      const tag = w.severity === 'error' ? '✗' : w.severity === 'warn' ? '⚠' : '·';
      lines.push(`  ${tag} ${w.message}`);
    }
    lines.push('');
  }

  lines.push(
    'Nota: estimativa a partir das zonas de projeto; não inclui otimização de corte (nesting) nem sobras de fábrica.'
  );
  return lines.join('\n');
}

/**
 * Estima número de suportes de trilho (sempre para cima).
 * @param {number|null|undefined} trackWidthMm
 * @param {number} [spacingMm=CURTAIN_SUPPORT_SPACING_MM]
 * @returns {number|null}
 */
export function estimateCurtainSupports(trackWidthMm, spacingMm = CURTAIN_SUPPORT_SPACING_MM) {
  if (typeof trackWidthMm !== 'number' || !Number.isFinite(trackWidthMm) || trackWidthMm <= 0) {
    return null;
  }
  const sp =
    typeof spacingMm === 'number' && Number.isFinite(spacingMm) && spacingMm > 0
      ? spacingMm
      : CURTAIN_SUPPORT_SPACING_MM;
  // extremos + intermediários: ceil(L/sp) + 1
  return Math.ceil(trackWidthMm / sp) + 1;
}

/**
 * Ficha de instalação — uma seção por zona (pt-BR).
 * @param {import('./planningZones.js').SessionLike|null|undefined} session
 * @param {import('./planningZones.js').PlanningZone[]|null|undefined} [zones]
 * @param {(mm: number|null|undefined) => string} [fmt]
 * @returns {string}
 */
export function formatInstallSheetText(session, zones, fmt) {
  const formatMm = typeof fmt === 'function' ? fmt : (mm) => (mm == null ? '—' : `${mm} mm`);

  const zoneList = zones != null ? normalizePlanningZones(zones) : executablePlanningZones(session);

  const lines = ['=== Fichas de instalação (por zona de projeto) ===', ''];

  if (zoneList.length === 0) {
    lines.push('(nenhuma zona de projeto)');
    return lines.join('\n');
  }

  /** @type {Record<string, string>} */
  const kindLabels = {
    cabinet: 'Armário',
    curtain: 'Cortina/persiana',
    ceiling: 'Rebaixo/teto',
    generic: 'Genérica',
  };

  for (const raw of zoneList) {
    const zone = createPlanningZone(raw);
    const fit = computeZoneFit(session, zone);
    const rec = fit.recommended || {};
    const kind = zone.kind || 'generic';
    const kindLabel = kindLabels[kind] || kind;
    const label = zoneLabelOf(zone);

    lines.push(`--- ${label} (${kindLabel}) ---`);

    if (kind === 'curtain') {
      const track = rec.trackWidthMm ?? rec.widthMm;
      const drop = rec.dropMm ?? rec.heightMm;
      const supports = estimateCurtainSupports(track);
      const fixH =
        fit.controllingHeightMm != null ? fit.controllingHeightMm : drop != null ? drop : null;
      lines.push(`  Largura do trilho: ${formatMm(track)}`);
      lines.push(
        `  Suportes (estimativa a cada ${CURTAIN_SUPPORT_SPACING_MM} mm): ${
          supports != null ? `${supports} un.` : '—'
        }`
      );
      lines.push(`  Altura de fixação (ref. vão/pé-direito): ${formatMm(fixH)}`);
      lines.push(`  Queda (drop) do tecido: ${formatMm(drop)}`);
      lines.push(
        `  Folga de profundidade (vão): ${formatMm(fit.controllingDepthMm ?? rec.depthMm)}`
      );
    } else if (kind === 'cabinet') {
      lines.push(`  Vão controlante (L): ${formatMm(fit.controllingWidthMm)}`);
      lines.push(`  Vão controlante (A): ${formatMm(fit.controllingHeightMm)}`);
      lines.push(`  Vão controlante (P): ${formatMm(fit.controllingDepthMm)}`);
      if (fit.plumbLossMm != null) {
        lines.push(`  Desconto de prumo: ${formatMm(fit.plumbLossMm)}`);
      }
      lines.push(`  Calço de piso: ${formatMm(fit.floorShimMm)}`);
      lines.push(
        `  Peça recomendada: L ${formatMm(rec.widthMm)} × A ${formatMm(rec.heightMm)} × P ${formatMm(rec.depthMm)}`
      );
      if (fit.widthSpreadMm != null) {
        lines.push(`  Variação de largura (spread): ${formatMm(fit.widthSpreadMm)}`);
      }
      if (zone.obstacleIds?.length) {
        lines.push(`  Obstáculos associados: ${zone.obstacleIds.join(', ')}`);
      } else {
        lines.push('  Obstáculos associados: (nenhum)');
      }
    } else if (kind === 'ceiling') {
      lines.push(
        `  Pé-direito final sob rebaixo: ${formatMm(rec.finalCeilingHeightMm ?? rec.heightMm)}`
      );
      lines.push(
        `  Altura útil sob sanca (p/ armário alto): ${formatMm(rec.usableCabinetHeightMm)}`
      );
      lines.push(`  Queda do rebaixo (ref.): ${formatMm(rec.dropMm)}`);
      if (zone.clearances?.minFinalHeightMm != null) {
        lines.push(`  Limite de atenção (config.): ${formatMm(zone.clearances.minFinalHeightMm)}`);
      }
    } else {
      // generic — números derivados
      lines.push(`  Largura controlante: ${formatMm(fit.controllingWidthMm)}`);
      lines.push(`  Altura controlante: ${formatMm(fit.controllingHeightMm)}`);
      lines.push(`  Profundidade controlante: ${formatMm(fit.controllingDepthMm)}`);
      lines.push(
        `  Recomendado: L ${formatMm(rec.widthMm)} × A ${formatMm(rec.heightMm)} × P ${formatMm(rec.depthMm)}`
      );
      if (fit.plumbLossMm != null) lines.push(`  Desconto de prumo: ${formatMm(fit.plumbLossMm)}`);
      if (fit.floorShimMm != null) lines.push(`  Calço de piso: ${formatMm(fit.floorShimMm)}`);
    }

    if (zone.notes && String(zone.notes).trim()) {
      lines.push(`  Notas: ${String(zone.notes).trim()}`);
    }
    if (fit.warnings?.length) {
      lines.push('  Avisos da zona:');
      for (const w of fit.warnings) {
        const tag = w.severity === 'warn' ? '⚠' : '·';
        lines.push(`    ${tag} ${w.message}`);
      }
    }
    lines.push('');
  }

  return lines.join('\n').trimEnd() + '\n';
}
