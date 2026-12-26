// @ts-check
import { isFocusedProject, projectReportContext, projectSteps } from './surveyProjects.js';
import { getMeasureRole } from './dimensions.js';
import { computeDesignDelta } from './designCompare.js';
import { buildFloorPlanLayout } from './floorPlanLayout.js';
import { evaluateFabricationReadiness } from './geometricIntelligence.js';
import { walkProSequence, OPENING_WALL_RUN_MM } from './proSequence.js';
import { wallFaceFrame } from './wallFrame.js';
import { selectViewsForSession } from './proElevationView.js';
import { publicationSession, settingsOf } from './exportReportSupport.js';

/**
 * @param {number} n
 */
function dxfCoord(n) {
  if (!Number.isFinite(n)) return '0';
  return String(Math.round(n * 10) / 10);
}

/**
 * As-built publicado para desenho. N/A, recoleta e conflito (já anulado) não contam.
 * @param {import('./session.js').Session} session
 * @param {string} measureId
 * @returns {number|null}
 */
function publishedPlanMm(session, measureId) {
  const measure = session?.measures?.[measureId];
  if (!measure) return null;
  if (measure.notApplicable || measure.status === 'absent' || measure.needsRecollect) return null;
  if (typeof measure.notes === 'string' && measure.notes.startsWith('CONFLITO / CONFLICT:'))
    return null;
  return measure.asBuiltMm != null && Number.isFinite(measure.asBuiltMm) ? measure.asBuiltMm : null;
}

/**
 * @param {string} line
 * @param {import('./session.js').MeasureEntry|null|undefined} measure
 */
function dxfTextWithSpreadRestriction(line, measure) {
  if (!measure || !(measure.spreadAccepted || measure.repeatRuleStatus === 'fail')) return line;
  const restriction =
    measure.spreadException && typeof measure.spreadException.remainingRestriction === 'string'
      ? measure.spreadException.remainingRestriction.trim()
      : '';
  if (!restriction) return line;
  return `${line} | ${restriction}`;
}

/**
 * Segmentos LINE da planta à escala (mm). Pro usa o walk real; Medir usa o
 * mesmo layout da SVG. Não inventa mm nem posiciona vão Medir sem geometria.
 * @param {import('./session.js').Session} session
 * @returns {{ layer: string, x1: number, y1: number, x2: number, y2: number, label: string|null, mx: number, my: number }[]}
 */
function collectDxfPlanLines(session) {
  /** @type {{ layer: string, x1: number, y1: number, x2: number, y2: number, label: string|null, mx: number, my: number }[]} */
  const lines = [];
  const proWalls = isFocusedProject(session)
    ? []
    : (session.proSequence || []).filter((it) => it.kind === 'wall');
  if (proWalls.length) {
    const walk = walkProSequence(session);
    for (const seg of walk.wallSegments) {
      if (seg.positionKnown === false) continue;
      lines.push({
        layer: 'WALLS',
        x1: seg.from.x,
        y1: seg.from.y,
        x2: seg.to.x,
        y2: seg.to.y,
        label: `P${seg.order} ${Math.round(seg.mm)} mm`,
        mx: seg.midpoint.x,
        my: seg.midpoint.y,
      });
    }
    for (const op of walk.openings) {
      if (!op.point) continue;
      const width =
        op.dimsMm.width ?? op.dimsMm.opening_width ?? op.dimsMm.outer ?? op.dimsMm.length;
      if (width == null || !Number.isFinite(width) || width <= 0) continue;
      const host = walk.wallSegments.find(
        (seg) => seg.id === op.hostWallId && seg.positionKnown !== false
      );
      if (!host) continue;
      // Intervalo fora da anfitriã não vira LINE. O aviso do walk permanece.
      if (
        op.offsetMm == null ||
        !Number.isFinite(op.offsetMm) ||
        op.offsetMm < -OPENING_WALL_RUN_MM ||
        op.offsetMm + width - host.mm > OPENING_WALL_RUN_MM
      ) {
        continue;
      }
      const { along } = wallFaceFrame(host, walk.routeIsCcw);
      lines.push({
        layer: 'OPENINGS',
        x1: op.point.x,
        y1: op.point.y,
        x2: op.point.x + along.dx * width,
        y2: op.point.y + along.dy * width,
        label: null,
        mx: op.point.x,
        my: op.point.y,
      });
    }
    return lines;
  }
  const layout = buildFloorPlanLayout(session);
  if (!layout.ok || !Array.isArray(layout.walls)) return lines;
  for (const wall of layout.walls) {
    const catalog = typeof wall.id === 'string' && /^wall_\d+_length$/.test(wall.id);
    const mm = catalog ? publishedPlanMm(session, wall.id) : wall.mm;
    if (mm == null || !Number.isFinite(mm)) continue;
    lines.push({
      layer: 'WALLS',
      x1: wall.from.x,
      y1: wall.from.y,
      x2: wall.to.x,
      y2: wall.to.y,
      label: `P${wall.n} ${Math.round(mm)} mm`,
      mx: wall.midpoint.x,
      my: wall.midpoint.y,
    });
  }
  return lines;
}

/**
 * Indica se a planta horizontal 2D está explicitamente dispensada para o escopo ativo (§14 / §21.2),
 * evitando exportar `planta.dxf` contraditório no pacote de paredes/painéis sobrepostos sem cavidade.
 * @param {import('./session.js').Session|null|undefined} session
 * @returns {boolean}
 */
export function isHorizontalFloorPlanDispensed(session) {
  if (!session || !isFocusedProject(session)) return false;
  const selected = selectViewsForSession(session);
  const floorView = selected.views.find((v) => v.id === 'floor_plan');
  return Boolean(floorView && !floorView.applicable && floorView.role === 'dispensed');
}

/**
 * DXF R12 ASCII — planta LINE em mm (X=planta X, Y=planta Z) + lista TEXT de cotas.
 * Só desenha arestas já medidas; não fecha trapézio como retângulo nem inventa vão.
 * @param {import('./session.js').Session} session
 * @param {import('./guide.js').GuideStep[]} steps
 * @returns {string}
 */
export function exportDxfR12(session, steps) {
  session = publicationSession(session);
  if (isFocusedProject(session) || !steps || !steps.length) {
    steps = projectSteps(session) || steps;
  }
  const s = settingsOf(session);
  const designTol = s.designToleranceMm ?? 5;
  /** @type {string[]} */
  const entities = [];
  const sanitizeDxfR12Text = (raw) => {
    const text = String(raw || '')
      .replace(/[\r\n\t\x00-\x1f\x7f]+/g, ' ')
      .replace(/[\u0394\u2206]/g, 'Delta')
      .replace(/[\u2013\u2014\u2212]/g, '-')
      .replace(/\u2192/g, '->')
      .replace(/\u2190/g, '<-')
      .replace(/\u2194/g, '<->')
      .replace(/[\u00b7\u2022\u2219]/g, '.')
      .replace(/\u00b1/g, '+/-')
      .replace(/[\u201c\u201d]/g, '"')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/\u2026/g, '...')
      .replace(/\u2264/g, '<=')
      .replace(/\u2265/g, '>=')
      .replace(/\u2260/g, '!=');
    let out = '';
    const cp1252ExtraSet = new Set([
      0x20ac, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039,
      0x0152, 0x017d, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122,
      0x0161, 0x203a, 0x0153, 0x017e, 0x0178,
    ]);
    for (const ch of text) {
      const cp = ch.codePointAt(0) || 0;
      if ((cp >= 0x20 && cp <= 0x7e) || (cp >= 0xa0 && cp <= 0xff) || cp1252ExtraSet.has(cp)) {
        out += ch;
      } else {
        const stripped = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        for (const asc of stripped) {
          const acp = asc.codePointAt(0) || 0;
          out +=
            (acp >= 0x20 && acp <= 0x7e) || (acp >= 0xa0 && acp <= 0xff) || cp1252ExtraSet.has(acp)
              ? asc
              : '?';
        }
      }
    }
    return out.slice(0, 250);
  };
  const pushText = (x, y, height, layer, content) => {
    const safe = sanitizeDxfR12Text(content);
    entities.push(
      '0',
      'TEXT',
      '8',
      layer,
      '10',
      dxfCoord(x),
      '20',
      dxfCoord(y),
      '30',
      '0.0',
      '40',
      String(height),
      '1',
      safe
    );
  };
  const pushLine = (x1, y1, x2, y2, layer) => {
    entities.push(
      '0',
      'LINE',
      '8',
      layer,
      '10',
      dxfCoord(x1),
      '20',
      dxfCoord(y1),
      '30',
      '0.0',
      '11',
      dxfCoord(x2),
      '21',
      dxfCoord(y2),
      '31',
      '0.0'
    );
  };

  const planLines = collectDxfPlanLines(session);
  let minX = planLines.length ? Infinity : 0,
    maxX = planLines.length ? -Infinity : 0,
    maxY = planLines.length ? -Infinity : 0;
  for (const ln of planLines) {
    minX = Math.min(minX, ln.x1, ln.x2);
    maxX = Math.max(maxX, ln.x1, ln.x2);
    maxY = Math.max(maxY, ln.y1, ln.y2);
  }
  for (const ln of planLines) {
    pushLine(ln.x1, ln.y1, ln.x2, ln.y2, ln.layer);
    if (ln.label) pushText(ln.mx, ln.my + 80, 80, 'PLAN', ln.label);
  }

  const scheduleX = planLines.length ? maxX + 800 : 0;
  const titleY = planLines.length ? maxY + 400 : 0;
  const dxfProjCtx = projectReportContext(session);
  const dxfFabGate = evaluateFabricationReadiness(session);
  pushText(
    planLines.length ? minX : 0,
    titleY,
    120,
    'TITLE',
    `ASBUILDO DXF planta LINE mm · Obra: ${session.workName || 'Avulso'} · Ambiente: ${session.roomName || session.id || ''} · Projeto: ${dxfProjCtx.projectName} · v${session.surveyRevision ?? 1}`.trim()
  );
  pushText(
    planLines.length ? minX : 0,
    titleY - 180,
    100,
    'TITLE',
    `Fabricacao: ${dxfFabGate.aptForFabrication ? 'APROVADA PARA FABRICACAO' : `NAO APTA PARA FABRICACAO (${dxfFabGate.blockers.length} bloqueio(s))`}`
  );
  pushText(
    planLines.length ? minX : 0,
    titleY - 360,
    100,
    'TITLE',
    `Eixos: X=${s.axisXLabel}; Y=${s.axisYLabel}; Z=${s.axisZLabel}`
  );
  if (planLines.length)
    pushText(
      minX,
      titleY - 540,
      80,
      'TITLE',
      'Planta: DXF X = planta X; DXF Y = planta Z. Cotas TEXT à direita.'
    );

  let row = planLines.length ? 0 : 2;
  for (const step of steps || []) {
    if (step.kind !== 'measure') continue;
    const m = session.measures?.[step.id];
    if (!m) continue;
    const role = getMeasureRole(step.id);
    const layer =
      role.role === 'height'
        ? 'HEIGHT'
        : role.role === 'width' || role.role === 'depth' || role.role === 'length'
          ? 'PLAN'
          : 'ASBUILT';
    const title =
      m.customLabel && String(m.customLabel).trim()
        ? String(m.customLabel).trim()
        : step.title || step.id;
    const delta = computeDesignDelta(m, designTol);
    let line;
    if (m.notApplicable || m.status === 'absent') {
      line = `[${step.id}] ${title}: N/A`;
    } else if (m.notes?.startsWith('CONFLITO / CONFLICT:') || m.evidenceIssues?.length) {
      line = `[${step.id}] ${title}: (sem as-built) | ${m.notes}`;
    } else if (m.asBuiltMm == null) {
      line = `[${step.id}] ${title}: (sem as-built)`;
    } else if (delta.comparable) {
      const flag = delta.exceedsTolerance ? ' !' : '';
      line = `[${step.id}] ${title}: projeto=${delta.designMm} as-built=${m.asBuiltMm} Delta=${delta.deltaMm}${flag} mm`;
    } else {
      line = `[${step.id}] ${title}: as-built=${m.asBuiltMm} mm`;
    }
    if (
      typeof m.notes === 'string' &&
      m.notes.trim() &&
      !m.notes.startsWith('CONFLITO / CONFLICT:')
    ) {
      line += ` | nota=${m.notes.replace(/[\r\n]+/g, ' ').trim()}`;
    }
    line = dxfTextWithSpreadRestriction(line, m);
    const y = planLines.length ? maxY - row * 250 : -row * 250;
    pushText(scheduleX, y, 100, layer, line);
    row += 1;
  }

  const parts = [
    '0',
    'SECTION',
    '2',
    'HEADER',
    '9',
    '$ACADVER',
    '1',
    'AC1009',
    '9',
    '$DWGCODEPAGE',
    '3',
    'ANSI_1252',
    '9',
    '$INSUNITS',
    '70',
    '4',
    '9',
    '$MEASUREMENT',
    '70',
    '1',
    '0',
    'ENDSEC',
    '0',
    'SECTION',
    '2',
    'TABLES',
    '0',
    'TABLE',
    '2',
    'LAYER',
    '70',
    '7',
    '0',
    'LAYER',
    '2',
    '0',
    '70',
    '0',
    '62',
    '7',
    '6',
    'CONTINUOUS',
    '0',
    'LAYER',
    '2',
    'ASBUILT',
    '70',
    '0',
    '62',
    '3',
    '6',
    'CONTINUOUS',
    '0',
    'LAYER',
    '2',
    'PLAN',
    '70',
    '0',
    '62',
    '5',
    '6',
    'CONTINUOUS',
    '0',
    'LAYER',
    '2',
    'HEIGHT',
    '70',
    '0',
    '62',
    '1',
    '6',
    'CONTINUOUS',
    '0',
    'LAYER',
    '2',
    'TITLE',
    '70',
    '0',
    '62',
    '7',
    '6',
    'CONTINUOUS',
    '0',
    'LAYER',
    '2',
    'WALLS',
    '70',
    '0',
    '62',
    '7',
    '6',
    'CONTINUOUS',
    '0',
    'LAYER',
    '2',
    'OPENINGS',
    '70',
    '0',
    '62',
    '4',
    '6',
    'CONTINUOUS',
    '0',
    'ENDTAB',
    '0',
    'ENDSEC',
    '0',
    'SECTION',
    '2',
    'ENTITIES',
    ...entities,
    '0',
    'ENDSEC',
    '0',
    'EOF',
  ];
  return parts.join('\n') + '\n';
}

/**
 * Codifica texto DXF R12 em bytes single-byte compatíveis com `$DWGCODEPAGE = ANSI_1252`
 * (Windows-1252 / ISO-8859-1), evitando Mojibake UTF-8 em leitores AutoCAD R12 / QCAD / BricsCAD.
 * @param {string} text
 * @returns {Uint8Array}
 */
export function encodeAnsi1252Bytes(text) {
  const src = String(text ?? '');
  /** @type {Record<number, number>} */
  const cp1252Extras = {
    0x20ac: 0x80,
    0x201a: 0x82,
    0x0192: 0x83,
    0x201e: 0x84,
    0x2026: 0x85,
    0x2020: 0x86,
    0x2021: 0x87,
    0x02c6: 0x88,
    0x2030: 0x89,
    0x0160: 0x8a,
    0x2039: 0x8b,
    0x0152: 0x8c,
    0x017d: 0x8e,
    0x2018: 0x91,
    0x2019: 0x92,
    0x201c: 0x93,
    0x201d: 0x94,
    0x2022: 0x95,
    0x2013: 0x96,
    0x2014: 0x97,
    0x02dc: 0x98,
    0x2122: 0x99,
    0x0161: 0x9a,
    0x203a: 0x9b,
    0x0153: 0x9c,
    0x017e: 0x9e,
    0x0178: 0x9f,
  };
  /** @type {number[]} */
  const bytes = [];
  for (const ch of src) {
    const cp = ch.codePointAt(0) || 0;
    if (cp <= 0x7f || (cp >= 0xa0 && cp <= 0xff)) {
      bytes.push(cp);
    } else if (Object.prototype.hasOwnProperty.call(cp1252Extras, cp)) {
      bytes.push(cp1252Extras[cp]);
    } else {
      const stripped = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      for (const asc of stripped) {
        const acp = asc.codePointAt(0) || 0;
        bytes.push(acp <= 0x7f || (acp >= 0xa0 && acp <= 0xff) ? acp : 0x3f);
      }
    }
  }
  return new Uint8Array(bytes);
}
