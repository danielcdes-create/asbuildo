// @ts-check
/**
 * Zonas de projeto (F4) — amarra medidas as-built a uma intervenção pretendida
 * e devolve números de execução (vão controlante, calço, desconto de prumo, folgas).
 *
 * Domínio puro: sem DOM, sem localStorage, sem import de app/ui.
 */

import { roundMm } from './consensus.js';
import { computeWallPlumb, computeFloorLevelness } from './plumb.js';
import { isStepActive } from './profiles.js';

/**
 * @typedef {'cabinet'|'curtain'|'ceiling'|'generic'} PlanningZoneKind
 *
 * @typedef {object} ZoneClearances
 * @property {number} sideMm
 * @property {number} topMm
 * @property {number} backMm
 * @property {number} [floorClearanceMm]  cortina: folga do piso
 * @property {number} [minFinalHeightMm]  teto: limite de atenção (pé-direito final)
 * @property {number} [dropMm]            rebaixo declarado (quando não há medida de queda)
 *
 * @typedef {object} PlanningZone
 * @property {string} id
 * @property {PlanningZoneKind} kind
 * @property {string} label
 * @property {string[]} widthIds
 * @property {string[]} heightIds
 * @property {string[]} depthIds
 * @property {string|null} plumbRef
 * @property {string|null} floorPairRef
 * @property {string[]} obstacleIds
 * @property {ZoneClearances} clearances
 * @property {string} notes
 * @property {string|null} [updatedAt]
 *
 * @typedef {object} ZoneWarning
 * @property {string} code
 * @property {'info'|'warn'} severity
 * @property {string} message
 *
 * @typedef {object} ZoneFit
 * @property {number|null} controllingWidthMm
 * @property {number|null} controllingHeightMm
 * @property {number|null} controllingDepthMm
 * @property {number|null} widthSpreadMm
 * @property {number|null} plumbLossMm
 * @property {number|null} floorShimMm
 * @property {{ widthMm: number|null, heightMm: number|null, depthMm: number|null, trackWidthMm?: number|null, dropMm?: number|null, finalCeilingHeightMm?: number|null, usableCabinetHeightMm?: number|null }} recommended
 * @property {ZoneWarning[]} warnings
 */

/** Folgas padrão por tipo (mm). Tudo configurável via zone.clearances / opts. */
export const DEFAULT_CLEARANCES = Object.freeze({
  cabinet: Object.freeze({ sideMm: 5, topMm: 10, backMm: 5 }),
  curtain: Object.freeze({ sideMm: 150, topMm: 0, backMm: 50, floorClearanceMm: 15 }),
  ceiling: Object.freeze({ sideMm: 0, topMm: 0, backMm: 0, minFinalHeightMm: 2400, dropMm: 0 }),
  generic: Object.freeze({ sideMm: 0, topMm: 0, backMm: 0 }),
});

/** Acima deste spread entre larguras ⇒ aviso de painel de arremate. */
export const WIDTH_SPREAD_WARN_MM = 10;

const KINDS = new Set(['cabinet', 'curtain', 'ceiling', 'generic']);

/**
 * @param {unknown} n
 * @param {number} [fallback=0]
 * @returns {number}
 */
function nonNegMm(n, fallback = 0) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return fallback;
  return n < 0 ? 0 : n;
}

/**
 * @param {unknown} arr
 * @returns {string[]}
 */
function stringIdList(arr) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  const seen = new Set();
  for (const x of arr) {
    if (typeof x !== 'string') continue;
    const id = x.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * @param {unknown} raw
 * @param {PlanningZoneKind} kind
 * @returns {ZoneClearances}
 */
function normalizeClearances(raw, kind) {
  const base = DEFAULT_CLEARANCES[kind] || DEFAULT_CLEARANCES.generic;
  const src = raw && typeof raw === 'object' ? /** @type {Record<string, unknown>} */ (raw) : {};
  /** @type {ZoneClearances} */
  const out = {
    sideMm: nonNegMm(src.sideMm, base.sideMm),
    topMm: nonNegMm(src.topMm, base.topMm),
    backMm: nonNegMm(src.backMm, base.backMm),
  };
  if (kind === 'curtain' || 'floorClearanceMm' in base || 'floorClearanceMm' in src) {
    out.floorClearanceMm = nonNegMm(
      src.floorClearanceMm,
      /** @type {{ floorClearanceMm?: number }} */ (base).floorClearanceMm ?? 15
    );
  }
  if (kind === 'ceiling' || 'minFinalHeightMm' in base || 'minFinalHeightMm' in src) {
    out.minFinalHeightMm = nonNegMm(
      src.minFinalHeightMm,
      /** @type {{ minFinalHeightMm?: number }} */ (base).minFinalHeightMm ?? 2400
    );
    out.dropMm = nonNegMm(src.dropMm, /** @type {{ dropMm?: number }} */ (base).dropMm ?? 0);
  }
  return out;
}

/**
 * @param {Partial<PlanningZone> & { kind?: string, label?: string }} [opts]
 * @returns {PlanningZone}
 */
export function createPlanningZone(opts = {}) {
  const kindRaw = typeof opts.kind === 'string' ? opts.kind : 'generic';
  /** @type {PlanningZoneKind} */
  const kind = KINDS.has(kindRaw) ? /** @type {PlanningZoneKind} */ (kindRaw) : 'generic';
  const id =
    typeof opts.id === 'string' && opts.id.trim()
      ? opts.id.trim()
      : `zone_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  return {
    id,
    kind,
    label: typeof opts.label === 'string' ? opts.label.trim() : '',
    widthIds: stringIdList(opts.widthIds),
    heightIds: stringIdList(opts.heightIds),
    depthIds: stringIdList(opts.depthIds),
    plumbRef:
      typeof opts.plumbRef === 'string' && opts.plumbRef.trim() ? opts.plumbRef.trim() : null,
    floorPairRef:
      typeof opts.floorPairRef === 'string' && opts.floorPairRef.trim()
        ? opts.floorPairRef.trim()
        : null,
    obstacleIds: stringIdList(opts.obstacleIds),
    clearances: normalizeClearances(opts.clearances, kind),
    notes: typeof opts.notes === 'string' ? opts.notes : '',
    updatedAt:
      typeof opts.updatedAt === 'string' && opts.updatedAt.trim()
        ? opts.updatedAt.trim()
        : new Date().toISOString(),
  };
}

/**
 * Normaliza lista de zonas (ids únicos, campos tipados). Não remove refs órfãs
 * — isso é papel de audit.js (zone_orphan_measure).
 * @param {unknown} raw
 * @returns {PlanningZone[]}
 */
export function normalizePlanningZones(raw) {
  if (!Array.isArray(raw)) return [];
  /** @type {PlanningZone[]} */
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const z = createPlanningZone(/** @type {Partial<PlanningZone>} */ (item));
    if (seen.has(z.id)) continue;
    seen.add(z.id);
    out.push(z);
  }
  return out;
}

/**
 * União multi-aba por id. Mesmo id ⇒ vence updatedAt mais recente.
 * @param {PlanningZone[]|null|undefined} a
 * @param {PlanningZone[]|null|undefined} b
 * @returns {PlanningZone[]}
 */
export function unionPlanningZones(a, b) {
  /** @type {Map<string, PlanningZone>} */
  const map = new Map();
  for (const z of [...(a || []), ...(b || [])]) {
    if (!z || typeof z !== 'object' || !z.id) continue;
    const prev = map.get(z.id);
    if (!prev) {
      map.set(z.id, z);
      continue;
    }
    const ta = Date.parse(prev.updatedAt || '') || 0;
    const tb = Date.parse(z.updatedAt || '') || 0;
    map.set(z.id, tb >= ta ? z : prev);
  }
  return [...map.values()];
}

/**
 * @typedef {{ measures?: Record<string, any>, surveyScope?: any, planningZones?: any }} SessionLike
 */

/**
 * safeMm de uma medida; null se N/A, recoleta sem valor, ou ausente.
 * @param {any} m
 * @returns {number|null}
 */
function measureSafeMm(m) {
  if (!m || typeof m !== 'object') return null;
  if (m.notApplicable || m.status === 'absent') return null;
  if (m.needsRecollect || m.status === 'recollect' || m.measureLater || m.status === 'later') {
    return null;
  }
  if (typeof m.safeMm === 'number' && Number.isFinite(m.safeMm) && m.safeMm >= 0) {
    return m.safeMm;
  }
  // fallback: minMm / asBuiltMm se safeMm não preenchido (dados legados)
  if (typeof m.minMm === 'number' && Number.isFinite(m.minMm) && m.minMm >= 0) return m.minMm;
  if (typeof m.asBuiltMm === 'number' && Number.isFinite(m.asBuiltMm) && m.asBuiltMm >= 0) {
    return m.asBuiltMm;
  }
  return null;
}

/**
 * @param {SessionLike|null|undefined} session
 * @param {string[]} ids
 * @returns {number[]}
 */
function collectSafeValues(session, ids) {
  const measures =
    session?.measures && typeof session.measures === 'object' ? session.measures : {};
  /** @type {number[]} */
  const vals = [];
  for (const id of ids || []) {
    const v = measureSafeMm(measures[id]);
    if (v != null) vals.push(v);
  }
  return vals;
}

/**
 * Resolve wall_plumb_N a partir de plumbRef ('wall_plumb_1' ou id de Δx).
 * @param {SessionLike|null|undefined} session
 * @param {string|null} plumbRef
 * @returns {{ deltaXMm: number, heightMm: number }|null}
 */
function resolvePlumb(session, plumbRef) {
  if (!plumbRef || typeof plumbRef !== 'string') return null;
  const measures = session?.measures || {};
  /** @type {number|null} */
  let n = null;
  const m1 = plumbRef.match(/^wall_plumb_(\d+)(?:_delta_x|_height)?$/);
  if (m1) n = Number(m1[1]);
  else if (/^\d+$/.test(plumbRef)) n = Number(plumbRef);
  if (n == null || !Number.isFinite(n)) return null;
  const dx = measures[`wall_plumb_${n}_delta_x`];
  const H = measures[`wall_plumb_${n}_height`];
  const dxMm = measureSafeMm(dx) ?? (typeof dx?.asBuiltMm === 'number' ? dx.asBuiltMm : null);
  const hMm = measureSafeMm(H) ?? (typeof H?.asBuiltMm === 'number' ? H.asBuiltMm : null);
  if (dxMm == null || hMm == null || hMm <= 0) return null;
  return { deltaXMm: dxMm, heightMm: hMm };
}

/**
 * Resolve floor_level_N a partir de floorPairRef.
 * @param {SessionLike|null|undefined} session
 * @param {string|null} floorPairRef
 * @returns {{ h1Mm: number, h2Mm: number, lengthMm: number }|null}
 */
function resolveFloorPair(session, floorPairRef) {
  if (!floorPairRef || typeof floorPairRef !== 'string') return null;
  const measures = session?.measures || {};
  /** @type {number|null} */
  let n = null;
  const m1 = floorPairRef.match(/^floor_level_(\d+)(?:_h1|_h2|_L)?$/);
  if (m1) n = Number(m1[1]);
  else if (/^\d+$/.test(floorPairRef)) n = Number(floorPairRef);
  if (n == null || !Number.isFinite(n)) return null;
  const h1 = measures[`floor_level_${n}_h1`];
  const h2 = measures[`floor_level_${n}_h2`];
  const L = measures[`floor_level_${n}_L`];
  const h1Mm = measureSafeMm(h1) ?? (typeof h1?.asBuiltMm === 'number' ? h1.asBuiltMm : null);
  const h2Mm = measureSafeMm(h2) ?? (typeof h2?.asBuiltMm === 'number' ? h2.asBuiltMm : null);
  const lengthMm = measureSafeMm(L) ?? (typeof L?.asBuiltMm === 'number' ? L.asBuiltMm : null);
  if (h1Mm == null || h2Mm == null || lengthMm == null || lengthMm <= 0) return null;
  return { h1Mm, h2Mm, lengthMm };
}

/**
 * Calcula fit da zona a partir de medidas já coletadas.
 * @param {SessionLike|null|undefined} session
 * @param {Partial<PlanningZone>|PlanningZone|null|undefined} zone
 * @param {{
 *   spreadWarnMm?: number,
 *   pieceHeightMm?: number|null,
 *   clearances?: Partial<ZoneClearances>,
 *   trackProjectionMm?: number|null,
 * }} [opts]
 * @returns {ZoneFit}
 */
export function computeZoneFit(session, zone, opts = {}) {
  /** @type {ZoneWarning[]} */
  const warnings = [];
  const kindRaw = zone && typeof zone.kind === 'string' ? zone.kind : 'generic';
  /** @type {PlanningZoneKind} */
  const kind = KINDS.has(kindRaw) ? /** @type {PlanningZoneKind} */ (kindRaw) : 'generic';

  const baseClear = normalizeClearances(
    {
      ...(zone?.clearances || {}),
      ...(opts.clearances || {}),
    },
    kind
  );
  // Rejeita folgas negativas (já normalizadas para 0) — avisa se o raw era negativo
  /** @type {Record<string, unknown>} */
  const rawClear = /** @type {any} */ (zone?.clearances) || {};
  for (const key of /** @type {const} */ (['sideMm', 'topMm', 'backMm'])) {
    const v = rawClear[key];
    if (typeof v === 'number' && Number.isFinite(v) && v < 0) {
      warnings.push({
        code: 'negative_clearance',
        severity: 'warn',
        message: `Folga ${key} negativa (${v} mm) ignorada — usando 0 mm.`,
      });
    }
  }

  const widthIds = stringIdList(zone?.widthIds);
  const heightIds = stringIdList(zone?.heightIds);
  const depthIds = stringIdList(zone?.depthIds);

  const widthVals = collectSafeValues(session, widthIds);
  const heightVals = collectSafeValues(session, heightIds);
  const depthVals = collectSafeValues(session, depthIds);

  /** @type {number|null} */
  const controllingWidthMm = widthVals.length ? Math.min(...widthVals) : null;
  /** @type {number|null} */
  const controllingHeightMm = heightVals.length ? Math.min(...heightVals) : null;
  /** @type {number|null} */
  const controllingDepthMm = depthVals.length ? Math.min(...depthVals) : null;

  if (widthIds.length > 0 && widthVals.length === 0) {
    warnings.push({
      code: 'no_width_data',
      severity: 'warn',
      message: 'Sem dado de largura (todas N/A, recoleta ou ausentes).',
    });
  }
  if (heightIds.length > 0 && heightVals.length === 0) {
    warnings.push({
      code: 'no_height_data',
      severity: 'info',
      message: 'Sem dado de altura (todas N/A, recoleta ou ausentes).',
    });
  }

  /** @type {number|null} */
  let widthSpreadMm = null;
  if (widthVals.length >= 2) {
    widthSpreadMm = roundMm(Math.max(...widthVals) - Math.min(...widthVals));
    const thr =
      typeof opts.spreadWarnMm === 'number' && Number.isFinite(opts.spreadWarnMm)
        ? opts.spreadWarnMm
        : WIDTH_SPREAD_WARN_MM;
    if (widthSpreadMm > thr) {
      warnings.push({
        code: 'walls_not_parallel',
        severity: 'warn',
        message: `Paredes não paralelas (variação ${widthSpreadMm} mm): prever painel de arremate de ~${widthSpreadMm} mm.`,
      });
    }
  }

  // Prumo: plumbLossMm = |Δx| × (alturaDaPeça / H)
  /** @type {number|null} */
  let plumbLossMm = null;
  const plumb = resolvePlumb(session, zone?.plumbRef ?? null);
  if (plumb) {
    const wr = computeWallPlumb(plumb.deltaXMm, plumb.heightMm);
    if (wr.ok && wr.deltaXMm != null && wr.heightMm != null && wr.heightMm > 0) {
      const pieceH =
        typeof opts.pieceHeightMm === 'number' &&
        Number.isFinite(opts.pieceHeightMm) &&
        opts.pieceHeightMm > 0
          ? opts.pieceHeightMm
          : controllingHeightMm != null && controllingHeightMm > 0
            ? controllingHeightMm
            : wr.heightMm;
      plumbLossMm = roundMm(Math.abs(wr.deltaXMm) * (pieceH / wr.heightMm));
    }
  }

  // Piso: calço = Δh do par referenciado
  /** @type {number|null} */
  let floorShimMm = null;
  const floor = resolveFloorPair(session, zone?.floorPairRef ?? null);
  if (floor) {
    const fr = computeFloorLevelness(floor.h1Mm, floor.h2Mm, floor.lengthMm);
    if (fr.ok && typeof fr.deltaHMm === 'number') {
      floorShimMm = fr.deltaHMm;
    }
  }

  const side = baseClear.sideMm;
  const top = baseClear.topMm;
  const plumbLoss = plumbLossMm ?? 0;
  const floorShim = floorShimMm ?? 0;

  /** @type {ZoneFit['recommended']} */
  const recommended = {
    widthMm: null,
    heightMm: null,
    depthMm: null,
  };

  if (kind === 'cabinet' || kind === 'generic') {
    if (controllingWidthMm != null) {
      recommended.widthMm = roundMm(controllingWidthMm - 2 * side - plumbLoss);
    }
    if (controllingHeightMm != null) {
      recommended.heightMm = roundMm(controllingHeightMm - top - floorShim);
    }
    if (controllingDepthMm != null) {
      recommended.depthMm = roundMm(controllingDepthMm - baseClear.backMm);
    }
  }

  if (kind === 'curtain') {
    // trackWidth = vão + transbordo L + R; usa curtain_N_side_left/right se medidos
    const measures = session?.measures || {};
    let leftOverhang = side;
    let rightOverhang = side;
    for (const id of widthIds) {
      const mLeft = String(id).match(/^curtain_(\d+)_/);
      if (mLeft) {
        const n = mLeft[1];
        const L = measureSafeMm(measures[`curtain_${n}_side_left`]);
        const R = measureSafeMm(measures[`curtain_${n}_side_right`]);
        if (L != null) leftOverhang = L;
        if (R != null) rightOverhang = R;
      }
    }
    // Também aceita sides já listados em widthIds? Prefer explicit side measures
    if (controllingWidthMm != null) {
      recommended.trackWidthMm = roundMm(controllingWidthMm + leftOverhang + rightOverhang);
      recommended.widthMm = recommended.trackWidthMm;
    }
    const floorClr = baseClear.floorClearanceMm ?? 15;
    if (controllingHeightMm != null) {
      recommended.dropMm = roundMm(controllingHeightMm - floorClr);
      recommended.heightMm = recommended.dropMm;
    }
    // Folga de profundidade vs projeção do trilho
    if (controllingDepthMm != null) {
      recommended.depthMm = controllingDepthMm;
      const proj =
        typeof opts.trackProjectionMm === 'number' && Number.isFinite(opts.trackProjectionMm)
          ? opts.trackProjectionMm
          : baseClear.backMm;
      if (proj > 0 && controllingDepthMm < proj) {
        warnings.push({
          code: 'curtain_depth_insufficient',
          severity: 'warn',
          message: `Folga de profundidade ${controllingDepthMm} mm insuficiente para projeção do trilho ${proj} mm.`,
        });
      }
    }
  }

  if (kind === 'ceiling') {
    // finalCeilingHeight = min(pés-direitos) − queda do rebaixo
    const drop =
      typeof baseClear.dropMm === 'number' && baseClear.dropMm > 0
        ? baseClear.dropMm
        : heightVals.length >= 2
          ? roundMm(Math.max(...heightVals) - Math.min(...heightVals))
          : 0;
    if (controllingHeightMm != null) {
      // controllingHeight já é o min; se heightIds são pés-direitos, queda pode vir de clearances.dropMm
      const finalH = roundMm(controllingHeightMm - (baseClear.dropMm ?? 0));
      recommended.finalCeilingHeightMm = finalH;
      recommended.heightMm = finalH;
      const minFinal = baseClear.minFinalHeightMm ?? 2400;
      if (finalH < minFinal) {
        warnings.push({
          code: 'ceiling_below_attention',
          severity: 'info',
          message: `Pé-direito final ${finalH} mm abaixo do limite de atenção (${minFinal} mm) — valor configurável, não é veredito normativo.`,
        });
      }
      // Altura útil sob sanca para armário alto ≈ final − top clearance
      recommended.usableCabinetHeightMm = roundMm(finalH - top);
    } else if (drop > 0 && heightVals.length) {
      const finalH = roundMm(Math.min(...heightVals) - drop);
      recommended.finalCeilingHeightMm = finalH;
      recommended.heightMm = finalH;
    }
  }

  // Obstáculos: avisa se a cota (altura/posição) do obstáculo cai na faixa da zona
  const obstacleIds = stringIdList(zone?.obstacleIds);
  const measures = session?.measures || {};
  const zoneHMin = 0;
  const zoneHMax =
    controllingHeightMm != null
      ? controllingHeightMm
      : recommended.heightMm != null
        ? recommended.heightMm
        : null;
  for (const oid of obstacleIds) {
    const m = measures[oid];
    const val = measureSafeMm(m) ?? (typeof m?.asBuiltMm === 'number' ? m.asBuiltMm : null);
    if (val == null) {
      warnings.push({
        code: 'obstacle_no_data',
        severity: 'info',
        message: `Obstáculo [${oid}] sem medida numérica — confira no local.`,
      });
      continue;
    }
    // Heurística: se há faixa de altura da zona e a cota está dentro, avisa
    if (zoneHMax != null && val >= zoneHMin && val <= zoneHMax + 50) {
      warnings.push({
        code: 'obstacle_in_zone',
        severity: 'warn',
        message: `Obstáculo [${oid}] com cota ${val} mm na faixa da zona — prever recorte/desvio.`,
      });
    } else if (zoneHMax == null) {
      warnings.push({
        code: 'obstacle_listed',
        severity: 'info',
        message: `Obstáculo [${oid}] listado na zona (cota ${val} mm).`,
      });
    }
    // ac_unit / beam na faixa do trilho (cortina)
    if (kind === 'curtain' && /ac_unit|beam|split|viga/i.test(oid)) {
      warnings.push({
        code: 'curtain_track_obstacle',
        severity: 'warn',
        message: `Possível obstáculo na faixa do trilho: [${oid}].`,
      });
    }
  }

  if (
    controllingWidthMm == null &&
    controllingHeightMm == null &&
    controllingDepthMm == null &&
    widthIds.length === 0 &&
    heightIds.length === 0 &&
    depthIds.length === 0
  ) {
    warnings.push({
      code: 'zone_empty',
      severity: 'info',
      message: 'Zona sem medidas associadas — associe larguras/alturas/profundidades já coletadas.',
    });
  }

  return {
    controllingWidthMm,
    controllingHeightMm,
    controllingDepthMm,
    widthSpreadMm,
    plumbLossMm,
    floorShimMm,
    recommended,
    warnings,
  };
}

/**
 * Relatório textual em pt-BR. `fmt` é injetado (não importa units.js).
 * @param {Partial<PlanningZone>|null|undefined} zone
 * @param {ZoneFit} fit
 * @param {(mm: number|null|undefined) => string} fmt
 * @returns {string}
 */
export function formatZoneReport(zone, fit, fmt) {
  const label =
    (zone && typeof zone.label === 'string' && zone.label.trim()) || (zone && zone.kind) || 'Zona';
  /** @type {Record<string, string>} */
  const kindLabels = {
    cabinet: 'Armário',
    curtain: 'Cortina/persiana',
    ceiling: 'Rebaixo/teto',
    generic: 'Genérica',
  };
  const kindLabel =
    kindLabels[/** @type {string} */ (zone?.kind || '')] || String(zone?.kind || '');
  const lines = [
    `Zona de projeto — ${label} (${kindLabel})`,
    `  Largura controlante: ${fit.controllingWidthMm != null ? fmt(fit.controllingWidthMm) : '—'}`,
    `  Altura controlante: ${fit.controllingHeightMm != null ? fmt(fit.controllingHeightMm) : '—'}`,
    `  Profundidade controlante: ${fit.controllingDepthMm != null ? fmt(fit.controllingDepthMm) : '—'}`,
  ];
  if (fit.widthSpreadMm != null) {
    lines.push(`  Variação de largura (spread): ${fmt(fit.widthSpreadMm)}`);
  }
  if (fit.plumbLossMm != null) {
    lines.push(`  Desconto de prumo: ${fmt(fit.plumbLossMm)}`);
  }
  if (fit.floorShimMm != null) {
    lines.push(`  Calço de piso: ${fmt(fit.floorShimMm)}`);
  }
  const rec = fit.recommended || {};
  if (rec.trackWidthMm != null) {
    lines.push(`  Trilho recomendado: ${fmt(rec.trackWidthMm)}`);
  } else if (rec.widthMm != null) {
    lines.push(`  Largura recomendada da peça: ${fmt(rec.widthMm)}`);
  }
  if (rec.dropMm != null) {
    lines.push(`  Queda (drop) recomendada: ${fmt(rec.dropMm)}`);
  } else if (rec.heightMm != null && zone?.kind !== 'ceiling') {
    lines.push(`  Altura recomendada da peça: ${fmt(rec.heightMm)}`);
  }
  if (rec.finalCeilingHeightMm != null) {
    lines.push(`  Pé-direito final sob rebaixo: ${fmt(rec.finalCeilingHeightMm)}`);
  }
  if (rec.usableCabinetHeightMm != null) {
    lines.push(`  Altura útil p/ armário alto sob sanca: ${fmt(rec.usableCabinetHeightMm)}`);
  }
  if (rec.depthMm != null) {
    lines.push(`  Profundidade recomendada: ${fmt(rec.depthMm)}`);
  }
  if (Array.isArray(fit.warnings) && fit.warnings.length) {
    lines.push('  Avisos:');
    for (const w of fit.warnings) {
      const tag = w.severity === 'warn' ? '⚠' : '·';
      lines.push(`    ${tag} ${w.message}`);
    }
  }
  return lines.join('\n');
}

/**
 * Remove refs de medida inexistentes ou fora do escopo (audit).
 * Mantém a zona; devolve zonas + findings zone_orphan_measure.
 * @param {PlanningZone[]} zones
 * @param {SessionLike|null|undefined} session
 * @param {{ autoFix?: boolean }} [opts]
 * @returns {{ zones: PlanningZone[], findings: import('./audit.js').AuditFinding[] }}
 */
export function stripOrphanZoneMeasureRefs(zones, session, opts = {}) {
  const autoFix = opts.autoFix !== false;
  const measures =
    session?.measures && typeof session.measures === 'object' ? session.measures : {};
  const scope = session?.surveyScope;
  /** @type {import('./audit.js').AuditFinding[]} */
  const findings = [];
  /** @type {PlanningZone[]} */
  const out = [];

  /**
   * @param {string} id
   * @returns {boolean} true se a ref deve ser removida
   */
  function isOrphan(id) {
    if (!id) return true;
    // Medida inexistente no corpo
    if (!(id in measures) && !isPlumbOrFloorRef(id)) return true;
    // Fora do escopo (módulo off / qtd menor) — só se for step de catálogo
    if (scope && !isPlumbOrFloorRef(id)) {
      try {
        if (!isStepActive(id, scope)) return true;
      } catch {
        // id desconhecido no mapa de módulos: se não está em measures, já tratado
      }
    }
    return false;
  }

  for (const raw of zones || []) {
    if (!raw || typeof raw !== 'object') continue;
    const z = createPlanningZone(raw);
    /** @type {string[]} */
    const stripped = [];

    /**
     * @param {string[]} ids
     * @returns {string[]}
     */
    function filterIds(ids) {
      /** @type {string[]} */
      const keep = [];
      for (const id of ids) {
        if (isOrphan(id)) stripped.push(id);
        else keep.push(id);
      }
      return keep;
    }

    const widthIds = filterIds(z.widthIds);
    const heightIds = filterIds(z.heightIds);
    const depthIds = filterIds(z.depthIds);
    const obstacleIds = filterIds(z.obstacleIds);

    let plumbRef = z.plumbRef;
    if (plumbRef && isOrphanPlumbRef(plumbRef, measures, scope)) {
      stripped.push(plumbRef);
      plumbRef = null;
    }
    let floorPairRef = z.floorPairRef;
    if (floorPairRef && isOrphanFloorRef(floorPairRef, measures, scope)) {
      stripped.push(floorPairRef);
      floorPairRef = null;
    }

    if (stripped.length) {
      findings.push({
        code: 'zone_orphan_measure',
        severity: 'info',
        message: `Zona [${z.id}] ${z.label || ''}: removidas refs órfãs/fora do escopo: ${stripped.join(', ')}.`,
        fixed: autoFix,
        detail: stripped.join(','),
      });
    }

    if (autoFix || stripped.length === 0) {
      out.push({
        ...z,
        widthIds: autoFix ? widthIds : z.widthIds,
        heightIds: autoFix ? heightIds : z.heightIds,
        depthIds: autoFix ? depthIds : z.depthIds,
        obstacleIds: autoFix ? obstacleIds : z.obstacleIds,
        plumbRef: autoFix ? plumbRef : z.plumbRef,
        floorPairRef: autoFix ? floorPairRef : z.floorPairRef,
      });
    } else {
      out.push(z);
    }
  }
  return { zones: out, findings };
}

/**
 * @param {string} id
 */
function isPlumbOrFloorRef(id) {
  return (
    /^wall_plumb_\d+$/.test(id) ||
    /^floor_level_\d+$/.test(id) ||
    /^wall_plumb_\d+_(delta_x|height)$/.test(id) ||
    /^floor_level_\d+_(h1|h2|L)$/.test(id)
  );
}

/**
 * @param {string} ref
 * @param {Record<string, unknown>} measures
 * @param {object|undefined} scope
 */
function isOrphanPlumbRef(ref, measures, scope) {
  const m = String(ref).match(/^wall_plumb_(\d+)/);
  if (!m) return true;
  const n = m[1];
  const dxId = `wall_plumb_${n}_delta_x`;
  const hId = `wall_plumb_${n}_height`;
  if (!(dxId in measures) && !(hId in measures) && !(ref in measures)) return true;
  if (scope) {
    try {
      if (!isStepActive(dxId, scope) && !isStepActive(hId, scope)) return true;
    } catch {
      /* ignore */
    }
  }
  return false;
}

/**
 * @param {string} ref
 * @param {Record<string, unknown>} measures
 * @param {object|undefined} scope
 */
function isOrphanFloorRef(ref, measures, scope) {
  const m = String(ref).match(/^floor_level_(\d+)/);
  if (!m) return true;
  const n = m[1];
  const ids = [`floor_level_${n}_h1`, `floor_level_${n}_h2`, `floor_level_${n}_L`];
  if (!ids.some((id) => id in measures) && !(ref in measures)) return true;
  if (scope) {
    try {
      if (!ids.some((id) => isStepActive(id, scope))) return true;
    } catch {
      /* ignore */
    }
  }
  return false;
}
