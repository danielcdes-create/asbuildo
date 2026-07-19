/**
 * Exportação de as-built para relatório e CAD/BIM.
 * Preferência: mm canônicos + legenda de unidades + labels explícitos.
 */

import { formatLinear, unitLegend } from './units.js';
import { formatTripleStats, listFilledElementGroups, formatLabeledMeasure, getMeasureRole } from './dimensions.js';
import { settingsTooltip, createProjectSettings } from './settings.js';
import { formatSlopeReport } from './slope.js';
import { enabledModuleSet, normalizeSurveyScope } from './profiles.js';

/**
 * @param {import('./session.js').Session} session
 * @returns {import('./settings.js').ProjectSettings}
 */
function settingsOf(session) {
  if (session?.settings && typeof session.settings === 'object') {
    return createProjectSettings(session.settings);
  }
  return createProjectSettings({ toleranceMm: session?.toleranceMm });
}

/**
 * @param {import('./session.js').Session} session
 * @param {import('./guide.js').GuideStep[]} steps
 */
function groupOpts(session, steps) {
  const allowed = new Set(
    (steps || []).filter((s) => s.kind === 'measure').map((s) => s.id)
  );
  const scope = normalizeSurveyScope(session.surveyScope);
  return {
    allowedMeasureIds: allowed,
    enabledModules: enabledModuleSet(scope),
  };
}

/**
 * Relatório humano (pt-BR) com formatação do projeto.
 * @param {import('./session.js').Session} session
 * @param {import('./guide.js').GuideStep[]} steps
 * @returns {string}
 */
export function exportHumanReport(session, steps) {
  const s = settingsOf(session);
  const scope = normalizeSurveyScope(session.surveyScope);
  const modList = Object.entries(scope.modules)
    .filter(([, on]) => on)
    .map(([id]) => id)
    .join(', ');
  const q = scope.quantities || {};
  const qtyLine = `Quantidades: portas=${q.door ?? 1}, janelas=${q.window ?? 1}, rebaixos=${q.ceiling_drop ?? 1}`;
  const lines = [
    'ASBUILDO — Relatório de as-built',
    `Sessão: ${session.id}`,
    `Data: ${session.createdAt}`,
    `Responsável: ${session.surveyorName || '(não informado)'}`,
    `Descrição: ${session.basicDescription}`,
    `Perfil do levantamento: ${scope.profileId}`,
    `Módulos ativos: ${modList}`,
    qtyLine,
    'Nota: a foto é evidência/contexto; lista = perfil+módulos+quantidades (Porta 1, Janela 2… são elementos distintos no croqui).',
    '',
    unitLegend(s),
    settingsTooltip(s),
    '',
    s.conventionsNote,
    '',
    '--- Medidas pontuais do escopo (rótulos explícitos) ---',
    '',
  ];

  const measureSteps = (steps || []).filter((step) => step.kind === 'measure');
  if (measureSteps.length === 0) {
    lines.push('(nenhuma medida no escopo ativo — confira perfil/módulos)');
  }

  for (const step of measureSteps) {
    const m = session.measures?.[step.id];
    const role = getMeasureRole(step.id);
    const title =
      m?.customLabel && String(m.customLabel).trim()
        ? String(m.customLabel).trim()
        : step.title;
    if (!m) {
      lines.push(`- [${step.id}] ${title}: (não coletada)`);
      continue;
    }
    if (m.notApplicable || m.status === 'absent') {
      lines.push(`- [${step.id}] ${title}: AUSENTE / N/A (elemento não existe neste trecho)`);
      if (m.notes) lines.push(`  Notas: ${m.notes}`);
      continue;
    }
    if (m.needsRecollect || m.asBuiltMm == null) {
      const band =
        m.minMm != null
          ? ` intervalo ${formatLinear(m.minMm, s)} – ${formatLinear(m.maxMm, s)}`
          : '';
      lines.push(`- [${step.id}] ${title}: RECOLETA NECESSÁRIA${band}`);
    } else {
      lines.push(`- [${step.id}] ${title}`);
      if (m.customLabel) {
        lines.push(
          `  Valor: ${formatLinear(m.asBuiltMm, s)} (medida extra nomeada pelo usuário)`
        );
      } else {
        lines.push(`  ${formatLabeledMeasure(step.id, m.asBuiltMm, s)}`);
      }
      lines.push(`  ${formatTripleStats(m, s)}`);
      if (role.fromNPA && s.heightsFromNPA) {
        lines.push('  Referência vertical: NPA (nível do piso acabado)');
      }
    }
    if (m.notes) lines.push(`  Notas: ${m.notes}`);
  }

  lines.push('', '--- Elementos (L × P × A / C × L × A) ---', '');
  const groups = listFilledElementGroups(session.measures || {}, s, groupOpts(session, steps));
  if (groups.length === 0) {
    lines.push('(nenhum grupo tridimensional no escopo com dados)');
  } else {
    for (const g of groups) {
      lines.push(`${g.label}: ${g.compact}`);
      for (const lab of g.labeled) lines.push(`  · ${lab}`);
      lines.push(`  ${g.legend}`);
      if (g.frontNote) lines.push(`  Orientação: ${g.frontNote}`);
    }
  }

  lines.push('', '--- Inclinações de pé-direito ---', '');
  const slopes = session.slopes || [];
  if (slopes.length === 0) {
    lines.push('(nenhuma)');
  } else {
    for (const sl of slopes) {
      lines.push(
        formatSlopeReport(
          {
            ok: true,
            h1Mm: sl.h1Mm,
            h2Mm: sl.h2Mm,
            lengthMm: sl.lengthMm,
            deltaHMm: sl.deltaHMm,
            percent: sl.percent,
            ratioLabel: sl.ratioLabel,
            degrees: sl.degrees,
            whichHigher: sl.whichHigher,
            isLevel: sl.deltaHMm === 0,
            isNotable: sl.isNotable,
            isHigh: sl.isHigh,
          },
          {
            point1Label: sl.point1Label,
            point2Label: sl.point2Label,
            directionNote: sl.directionNote,
          }
        ),
        ''
      );
    }
  }

  return lines.join('\n');
}

/**
 * Export orientado a CAD/BIM: valores em mm (ou exportUnit), CSV-like + JSON header.
 * @param {import('./session.js').Session} session
 * @param {import('./guide.js').GuideStep[]} steps
 * @returns {string}
 */
export function exportCadBimText(session, steps) {
  const s = settingsOf(session);
  const unit = s.exportUnit || 'mm';
  const lines = [
    '# ASBUILDO CAD/BIM export',
    `# ${unitLegend({ ...s, unit })}`,
    `# canonical_storage=mm; display_unit=${s.unit}; export_unit=${unit}; precision_mm=${s.precisionMm}`,
    `# locale=${s.locale}; object_order=${s.objectDimOrder}; room_order=${s.roomDimOrder}`,
    `# axes: X=${s.axisXLabel}; Y=${s.axisYLabel}; Z=${s.axisZLabel}`,
    `# height_datum=${s.heightsFromNPA ? 'NPA' : 'custom'}`,
    `# session=${session.id}; created=${session.createdAt}`,
    '# format: id | label | role | axis | as_built | min | max | mean | safe | unit | notes',
    '',
  ];

  for (const step of steps) {
    if (step.kind !== 'measure') continue;
    const m = session.measures?.[step.id];
    const role = getMeasureRole(step.id);
    if (!m) continue;
    if (m.notApplicable || m.status === 'absent') {
      const label = (m.customLabel || step.title).replace(/\|/g, '/');
      lines.push(
        [step.id, label, role.role, role.axis || '', '', '', '', '', '', unit, 'N/A absent'].join(
          ' | '
        )
      );
      continue;
    }
    if (m.asBuiltMm == null) continue;
    const fmt = (mm) =>
      formatLinear(mm, {
        unit,
        locale: 'en-US', // CAD: ponto decimal, sem ambiguidade
        precisionMm: s.precisionMm,
        showUnit: false,
      });
    const notes = (m.notes || '').replace(/\|/g, '/');
    const label = (m.customLabel || step.title).replace(/\|/g, '/');
    lines.push(
      [
        step.id,
        label,
        role.role,
        role.axis || '',
        fmt(m.asBuiltMm),
        m.minMm != null ? fmt(m.minMm) : '',
        m.maxMm != null ? fmt(m.maxMm) : '',
        m.meanMm != null ? fmt(m.meanMm) : '',
        m.safeMm != null ? fmt(m.safeMm) : '',
        unit,
        notes,
      ].join(' | ')
    );
  }

  lines.push('', '# element_boxes');
  for (const g of listFilledElementGroups(
    session.measures || {},
    { ...s, unit },
    groupOpts(session, steps)
  )) {
    lines.push(`# ${g.id}: ${g.compact} // ${g.labeled.join('; ')}`);
  }

  lines.push('', '# slopes_percent_degrees');
  for (const sl of session.slopes || []) {
    lines.push(
      `# ${sl.point1Id}->${sl.point2Id}: delta_mm=${sl.deltaHMm}; i_percent=${sl.percent}; ratio=${sl.ratioLabel}; deg=${sl.degrees}; dir=${sl.directionNote || ''}`
    );
  }

  return lines.join('\n');
}

/**
 * Export JSON estruturado (máquina + CAD).
 * @param {import('./session.js').Session} session
 * @param {import('./guide.js').GuideStep[]} steps
 * @returns {object}
 */
export function exportCadBimJson(session, steps) {
  const s = settingsOf(session);
  const measures = {};
  for (const step of steps) {
    if (step.kind !== 'measure') continue;
    const m = session.measures[step.id];
    if (!m) continue;
    const role = getMeasureRole(step.id);
    const title =
      m.customLabel && String(m.customLabel).trim()
        ? String(m.customLabel).trim()
        : step.title;
    measures[step.id] = {
      title,
      catalog_title: step.title,
      custom_label: m.customLabel || null,
      role: role.role,
      axis: role.axis,
      fromNPA: role.fromNPA && s.heightsFromNPA,
      unit_storage: 'mm',
      readings_mm: [m.reading1, m.reading2, m.reading3],
      as_built_mm: m.asBuiltMm,
      mean_mm: m.meanMm,
      min_mm: m.minMm,
      max_mm: m.maxMm,
      median_mm: m.medianMm,
      safe_mm: m.safeMm,
      needs_recollect: m.needsRecollect,
      not_applicable: Boolean(m.notApplicable),
      status: m.status || (m.notApplicable ? 'absent' : m.asBuiltMm != null ? 'ok' : 'pending'),
      notes: m.notes || '',
      display: m.notApplicable
        ? 'AUSENTE / N/A'
        : m.asBuiltMm != null
          ? m.customLabel
            ? `${title}: ${formatLinear(m.asBuiltMm, s)}`
            : formatLabeledMeasure(step.id, m.asBuiltMm, s)
          : null,
    };
  }

  return {
    format: 'asbuildo-cad-bim-v1',
    standards: [
      'SI/Inmetro',
      'ABNT NBR 6492:2021',
      'ABNT NBR 17068 / ISO 129 (cotagem)',
      'BIM as-built best practices',
    ],
    session_id: session.id,
    created_at: session.createdAt,
    description: session.basicDescription,
    settings: s,
    unit_legend: unitLegend(s),
    measures,
    element_groups: listFilledElementGroups(session.measures || {}, s, groupOpts(session, steps)),
    slopes: session.slopes || [],
    survey_scope: normalizeSurveyScope(session.surveyScope),
  };
}
