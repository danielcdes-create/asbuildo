// @ts-check
import { sinkAssemblySummary, sinkAssemblySteps, sinkComponentWallBounds } from './sinkAssembly.js';

export function sinkAssemblyReports(session) {
  return (session.proSequence || [])
    .filter((it) => it.kind === 'opening' && it.typeId === 'sink' && it.sinkAssembly)
    .map((it) => ({ opening: it, report: sinkAssemblySummary(session, it) }));
}

export function exportSinkAssemblies(session) {
  return sinkAssemblyReports(session).map(({ opening, report }) => ({
    openingId: opening.id,
    hostWallId: opening.hostWallId,
    order: opening.order,
    axisConvention: report.axisConvention,
    reference: report.reference,
    coordinateReference: report.coordinateReference,
    unit: 'mm',
    status: report.status,
    groups: report.groups.map((g) => ({
      kind: g.kind,
      label: g.label,
      presence: g.presence,
      components: g.components.map((c) => ({
        id: c.id,
        label: c.label,
        complete: c.complete,
        bounds: c.bounds,
        wallBounds: sinkComponentWallBounds(
          c,
          report.groups.find((g) => g.kind === 'stone')?.components[0]?.values.wall_x
        ),
        fields: c.fields.map((f) => ({
          id: f.id,
          key: f.fieldKey,
          title: f.title,
          status: f.status,
          mm: f.mm,
          notes: f.notes,
          unmeasuredReason: f.reason,
          evidenceRef: f.evidenceRef,
          evidence: f.attachments.map((a) => ({ id: a.id, fileName: a.fileName })),
          readings: session.measures[f.id]
            ? [
                session.measures[f.id].reading1,
                session.measures[f.id].reading2,
                session.measures[f.id].reading3,
              ]
            : [],
        })),
      })),
    })),
    pending: report.pending.map((f) => f.id),
    unmeasured: report.unmeasured.map((f) => f.id),
    presencePending: report.presencePending,
    issues: report.issues,
    observations: report.observations || [],
  }));
}

export function sinkAssembliesReportHtml(session, e, fmt) {
  return sinkAssemblyReports(session)
    .map(({ opening, report }) => {
      const steps = sinkAssemblySteps(opening);
      const status = report.complete ? 'COMPLETO' : 'INCOMPLETO';
      const rows = report.groups
        .map((g) => {
          if (g.presence !== 'present')
            return `<tr><td>${e(g.label)}</td><td colspan="3">${g.presence === 'absent' ? 'NÃO EXISTE' : 'PENDENTE · confirmar presença no local'}</td></tr>`;
          return g.components
            .map(
              (c) =>
                `<tr><th colspan="4">${e(c.label)} · ${e(g.label)}</th></tr>${c.fields.map((f) => `<tr><td>${e(f.title)}</td><td>${f.status === 'measured' ? (f.mm == null ? 'Registrado' : e(fmt(f.mm))) : f.status === 'unmeasured' ? 'NÃO MEDIDO' : 'PENDENTE'}</td><td>${e(f.notes || f.reason || '')}${f.reason && f.notes ? '<br>' + e(f.reason) : ''}</td><td>${e([f.evidenceRef, ...f.attachments.map((a) => a.id + ' · ' + a.fileName)].filter(Boolean).join('; '))}</td></tr>`).join('')}`
            )
            .join('');
        })
        .join('');
      const pending = [...report.pending, ...report.unmeasured];
      return `<section class="sink-report card review-collapsible"><details class="review-collapsible-details" data-review-section="sink-report-${opening.order}"><summary class="review-collapsible-summary"><h3>Pia ${opening.order} · coleta ${status}</h3> <span class="free-guide-section-count">(${report.counts.measured}/${report.counts.total})</span></summary><div class="review-collapsible-body"><p>${e(report.reference)}</p><p>${report.counts.measured} de ${report.counts.total} registros medidos/documentados · ${report.counts.unmeasured} não medidos · ${report.counts.presencePending} presenças a verificar.</p><details><summary>Ficha de campo por componente</summary><div class="table-wrap"><table><thead><tr><th>Peça / medida</th><th>Registro</th><th>Condição / motivo</th><th>Evidência</th></tr></thead><tbody>${rows}</tbody></table></div></details>
    ${report.issues.length ? `<ul>${report.issues.map((i) => `<li>${e(i.title)}: ${e(i.message)}</li>`).join('')}</ul>` : ''}
    ${report.observations?.length ? `<p>${e(report.observations.map((o) => (typeof o === 'string' ? o : o.message)).join(' · '))}</p>` : ''}
    ${pending.length ? `<details><summary>O que falta medir ou documentar (${pending.length})</summary><ul>${pending.map((f) => `<li><strong>${e(f.title)}</strong>: ${e(f.reason || f.issue || 'Sem registro concluído.')}<br>${e(steps.find((s) => s.id === f.id)?.how || '')}</li>`).join('')}</ul></details>` : ''}</div></details></section>`;
    })
    .join('');
}
export function sinkAssembliesReportText(session, fmt) {
  return exportSinkAssemblies(session)
    .map((report) => {
      const lines = [
        `Pia ${report.order} · ${report.status === 'complete' ? 'COMPLETO' : 'INCOMPLETO'}`,
        report.reference,
      ];
      for (const group of report.groups) {
        lines.push(
          group.label +
            ': ' +
            (group.presence === 'absent'
              ? 'NÃO EXISTE'
              : group.presence === 'unknown'
                ? 'PENDENTE · confirmar presença'
                : 'EXISTE')
        );
        for (const component of group.components) {
          lines.push('  ' + component.label);
          for (const field of component.fields)
            lines.push(
              '    ' +
                field.title +
                ': ' +
                (field.status === 'measured'
                  ? field.mm == null
                    ? 'REGISTRADO'
                    : fmt(field.mm)
                  : field.status === 'unmeasured'
                    ? 'NÃO MEDIDO'
                    : 'PENDENTE') +
                (field.notes ? ' · ' + field.notes : '') +
                (field.unmeasuredReason ? ' · motivo: ' + field.unmeasuredReason : '') +
                (field.evidenceRef || field.evidence.length
                  ? ' · evidência: ' +
                    [field.evidenceRef, ...field.evidence.map((a) => a.id + ' · ' + a.fileName)]
                      .filter(Boolean)
                      .join('; ')
                  : '')
            );
        }
      }
      for (const finding of [...report.issues, ...report.observations])
        lines.push(finding.title + ': ' + finding.message);
      return lines.join('\n');
    })
    .join('\n\n');
}
