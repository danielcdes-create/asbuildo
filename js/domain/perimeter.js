// @ts-check
/**
 * Fechamento de perímetro (D-G1): opostos e soma de paredes vs larguras.
 * Só usa asBuiltMm reais — não inventa cotas.
 */
import { wallQuantity } from './profiles.js';
import { publishableMeasure } from './measureAvailability.js';

/**
 * Slots canônicos P1…Pn, preservando gaps em vez de comprimir o array.
 * @param {import('./session.js').Session|null|undefined} session
 * @returns {{ n: number, id: string, mm: number|null, absent: boolean, missing: boolean }[]}
 */
export function listWallSlots(session) {
  const measures = session?.measures || {};
  const expected = wallQuantity(session?.surveyScope);
  const slots = [];
  for (let n = 1; n <= expected; n++) {
    const id = `wall_${n}_length`;
    const measure = measures[id];
    const absent = Boolean(measure?.notApplicable || measure?.status === 'absent');
    const mm =
      !absent &&
      Boolean(publishableMeasure(session, id)) &&
      !measure?.needsRecollect &&
      measure?.asBuiltMm != null &&
      Number.isFinite(measure.asBuiltMm) &&
      measure.asBuiltMm > 0
        ? measure.asBuiltMm
        : null;
    slots.push({
      n,
      id,
      mm,
      absent,
      missing: mm == null && !absent,
    });
  }
  return slots;
}

/**
 * @param {import('./session.js').Session|null|undefined} session
 * @returns {{ id: string, mm: number }[]}
 */
export function listWallLengthsAsBuilt(session) {
  return listWallSlots(session)
    .filter((slot) => slot.mm != null)
    .map((slot) => ({ id: slot.id, mm: /** @type {number} */ (slot.mm) }));
}

/**
 * @param {import('./session.js').Session|null|undefined} session
 * @returns {{ id: string, mm: number }[]}
 */
function listWidthSpansAsBuilt(session) {
  /** @type {{ id: string, mm: number }[]} */
  const out = [];
  for (let n = 1; n <= 3; n++) {
    const id = `width_${n}`;
    const m = publishableMeasure(session, id);
    if (!m || m.notApplicable || m.status === 'absent') continue;
    if (m.asBuiltMm == null || !Number.isFinite(m.asBuiltMm)) continue;
    out.push({ id, mm: m.asBuiltMm });
  }
  return out;
}

/**
 * Analisa consistência geométrica básica do perímetro.
 * @param {import('./session.js').Session|null|undefined} session
 * @param {{ toleranceMm?: number }} [opts]
 * @returns {{
 *   ok: boolean,
 *   wallCount: number,
 *   expectedWallCount: number,
 *   topologyComplete: boolean,
 *   missingWallIds: string[],
 *   walls: { id: string, mm: number }[],
 *   widths: { id: string, mm: number }[],
 *   oppositePairs: { a: string, b: string, aMm: number, bMm: number, deltaMm: number, ok: boolean }[],
 *   sumWallsMm: number|null,
 *   sumWidthsMm: number|null,
 *   widthVsOpposite: { widthId: string, wallId: string, widthMm: number, wallMm: number, deltaMm: number, ok: boolean }[],
 *   alerts: { severity: 'warn'|'info', code: string, message: string }[],
 *   summaryLine: string,
 * }}
 */
export function analyzePerimeterClosure(session, opts = {}) {
  const baseTol = Number.isFinite(Number(session?.toleranceMm)) ? Number(session?.toleranceMm) : 5;
  const toleranceMm =
    typeof opts.toleranceMm === 'number' &&
    Number.isFinite(opts.toleranceMm) &&
    opts.toleranceMm >= 0
      ? opts.toleranceMm
      : Math.max(15, baseTol * 3);

  const wallSlots = listWallSlots(session);
  const walls = wallSlots
    .filter((slot) => slot.mm != null)
    .map((slot) => ({ id: slot.id, mm: /** @type {number} */ (slot.mm) }));
  const widths = listWidthSpansAsBuilt(session);
  const wallCount = walls.length;
  const expectedWallCount = wallSlots.length;
  const missingWallIds = wallSlots.filter((slot) => slot.mm == null).map((slot) => slot.id);
  const topologyComplete = missingWallIds.length === 0;
  const sumWallsMm = walls.length ? walls.reduce((s, w) => s + w.mm, 0) : null;
  const sumWidthsMm = widths.length ? widths.reduce((s, w) => s + w.mm, 0) : null;

  /** @type {{ a: string, b: string, aMm: number, bMm: number, deltaMm: number, ok: boolean }[]} */
  const oppositePairs = [];
  /** @type {{ severity: 'warn'|'info', code: string, message: string }[]} */
  const alerts = [];

  if (!topologyComplete && wallCount > 0) {
    alerts.push({
      severity: 'info',
      code: 'wall_topology_incomplete',
      message: `Topologia incompleta: ${wallCount}/${expectedWallCount} paredes válidas. Faltam ${missingWallIds
        .map((id) => id.replace('wall_', 'P').replace('_length', ''))
        .join(', ')}; gaps não são comprimidos.`,
    });
  }

  // Opostos: usa os números canônicos do polígono declarado, nunca índices densos.
  // A checagem geométrica de "parede oposta" (índice n vs n+metade) só é válida
  // para um retângulo simples (4 paredes: wall1‖wall3, wall2‖wall4). Para 6+
  // paredes (ex. ambiente em L, caso de uso citado no hint de profiles.js), o
  // mesmo pareamento por índice compara lados perpendiculares — não opostos —
  // e gerava falso-positivo 'warn' sistemático (achado #1 da auditoria
  // 2026-07-25). Por isso só emitimos alerta 'warn' de inconsistência quando
  // a topologia é o retângulo de 4 paredes; para polígonos maiores, os pares
  // continuam calculados (dado informativo), mas sem virar alerta de erro.
  if (expectedWallCount >= 4 && expectedWallCount % 2 === 0) {
    const half = expectedWallCount / 2;
    const reliableOppositeTopology = expectedWallCount === 4;
    for (let n = 1; n <= half; n++) {
      const aSlot = wallSlots[n - 1];
      const bSlot = wallSlots[n - 1 + half];
      if (aSlot?.mm == null || bSlot?.mm == null) continue;
      const a = { id: aSlot.id, mm: aSlot.mm };
      const b = { id: bSlot.id, mm: bSlot.mm };
      const deltaMm = Math.abs(a.mm - b.mm);
      const pairOk = deltaMm <= toleranceMm;
      oppositePairs.push({
        a: a.id,
        b: b.id,
        aMm: a.mm,
        bMm: b.mm,
        deltaMm,
        ok: pairOk,
      });
      if (!pairOk && reliableOppositeTopology) {
        alerts.push({
          severity: 'warn',
          code: 'opposite_walls',
          message: `Paredes opostas ${a.id.replace('wall_', 'P').replace('_length', '')} (${a.mm} mm) e ${b.id.replace('wall_', 'P').replace('_length', '')} (${b.mm} mm) diferem ${deltaMm} mm (tol. ${toleranceMm} mm).`,
        });
      }
    }
    if (!reliableOppositeTopology && topologyComplete) {
      alerts.push({
        severity: 'info',
        code: 'non_rectangular_polygon',
        message: `Polígono com ${expectedWallCount} paredes (ex.: ambiente em L) — sem checagem automática de paredes opostas para esta topologia; confira as medidas manualmente.`,
      });
    }
  } else if (expectedWallCount % 2 === 1 && topologyComplete) {
    alerts.push({
      severity: 'info',
      code: 'odd_wall_polygon',
      message: `Polígono com ${expectedWallCount} paredes não possui pares opostos exatos.`,
    });
  } else if (wallCount > 0 && expectedWallCount < 4) {
    alerts.push({
      severity: 'info',
      code: 'few_walls',
      message: `Só ${wallCount} parede(s) com as-built — opostos exigem 4+ paredes no polígono.`,
    });
  }

  // Largura(s) vs paredes “transversais”: width_1 ≈ wall_2 e wall_4 em retângulo típico
  /** @type {{ widthId: string, wallId: string, widthMm: number, wallMm: number, deltaMm: number, ok: boolean }[]} */
  const widthVsOpposite = [];
  if (widths.length && expectedWallCount === 4) {
    const w1 = widths.find((width) => width.id === 'width_1') || widths[0];
    const transverseSlots = [wallSlots[1], wallSlots[3]].filter((slot) => slot?.mm != null);
    for (const slot of transverseSlots) {
      const wall = {
        id: slot.id,
        mm: /** @type {number} */ (slot.mm),
      };
      const deltaMm = Math.abs(w1.mm - wall.mm);
      const pairOk = deltaMm <= toleranceMm * 2; // um pouco mais folga (orientação)
      widthVsOpposite.push({
        widthId: w1.id,
        wallId: wall.id,
        widthMm: w1.mm,
        wallMm: wall.mm,
        deltaMm,
        ok: pairOk,
      });
      if (!pairOk) {
        alerts.push({
          severity: 'warn',
          code: 'width_vs_wall',
          message: `Largura ${w1.id} (${w1.mm} mm) vs ${wall.id} (${wall.mm} mm): Δ ${deltaMm} mm — confira se medem o mesmo vão.`,
        });
      }
    }
  }

  const warnCount = alerts.filter((a) => a.severity === 'warn').length;
  const ok = warnCount === 0 && topologyComplete;
  let summaryLine;
  if (wallCount === 0) {
    summaryLine = 'Nenhuma parede com as-built ainda — meça P1…Pn no guia.';
  } else if (!topologyComplete) {
    summaryLine = `Perímetro incompleto (${wallCount}/${expectedWallCount} paredes); nenhuma oposição é inferida através de gaps.`;
  } else if (warnCount === 0) {
    summaryLine =
      expectedWallCount === 4
        ? `Perímetro consistente (${expectedWallCount} paredes; opostos dentro de ${toleranceMm} mm).`
        : expectedWallCount % 2 === 1
          ? `Perímetro completo (${expectedWallCount} paredes; sem oposição exata em polígono ímpar).`
          : expectedWallCount > 4
            ? `Perímetro completo (${expectedWallCount} paredes; polígono não retangular — sem checagem automática de opostos).`
            : `${wallCount} parede(s) medidas — complete o perímetro para checar opostos.`;
  } else {
    summaryLine = `Atenção: ${warnCount} inconsistência(s) de perímetro (tol. ${toleranceMm} mm).`;
  }

  return {
    ok,
    wallCount,
    expectedWallCount,
    topologyComplete,
    missingWallIds,
    walls,
    widths,
    oppositePairs,
    sumWallsMm,
    sumWidthsMm,
    widthVsOpposite,
    alerts,
    summaryLine,
  };
}

/**
 * Card do guia (C2): o mesmo `analyzePerimeterClosure` da revisão.
 * @param {import('./session.js').Session|null|undefined} session
 * @returns {{ show: boolean, ok: boolean, text: string, alerts: { severity: string, message: string }[] }}
 */
export function formatGuidePerimeterHint(session) {
  const report = analyzePerimeterClosure(session);
  if (!report.wallCount) return { show: false, ok: true, text: '', alerts: [] };
  const warn = report.alerts.filter((a) => a.severity === 'warn');
  return {
    show: true,
    ok: Boolean(report.ok && warn.length === 0),
    text: report.summaryLine,
    alerts: report.alerts,
  };
}
