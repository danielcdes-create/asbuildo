// @ts-check
import { sinkAssemblySummary, sinkAssemblySteps, sinkComponentWallBounds } from './sinkAssembly.js';
import { guideCatalogEnglish } from './guideEnglishCatalog.js';
import { localizeGuideStep } from './i18n.js';
import { uiText } from './uiSystemText.js';

function translatedSinkTitle(title, locale) {
  const delimiter = ' · ';
  const split = title.indexOf(delimiter);
  const field = split === -1 ? title : title.slice(split + delimiter.length);
  const translated = guideCatalogEnglish(field);
  return translated
    ? uiText(
        title,
        title.slice(0, split === -1 ? 0 : split + delimiter.length) + translated,
        locale
      )
    : title;
}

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
  const locale = session.settings?.locale;
  const tr = (pt, en) => uiText(pt, en, locale);
  const tech = (pt) => tr(pt, guideCatalogEnglish(pt) ?? pt);
  return sinkAssemblyReports(session)
    .map(({ opening, report }) => {
      const steps = sinkAssemblySteps(opening).map((step) => localizeGuideStep(step, locale));
      const status = report.complete ? tr('COMPLETO', 'COMPLETE') : tr('INCOMPLETO', 'INCOMPLETE');
      const rows = report.groups
        .map((g) => {
          if (g.presence !== 'present')
            return `<tr><td>${e(tech(g.label))}</td><td colspan="3">${g.presence === 'absent' ? tr('NÃO EXISTE', 'ABSENT') : tr('PENDENTE · confirmar presença no local', 'PENDING · confirm presence on site')}</td></tr>`;
          return g.components
            .map(
              (c) =>
                `<tr><th colspan="4">${e(c.label)} · ${e(tech(g.label))}</th></tr>${c.fields.map((f) => `<tr><td>${e(translatedSinkTitle(f.title, locale))}</td><td>${f.status === 'measured' ? (f.mm == null ? tr('Registrado', 'Recorded') : e(fmt(f.mm))) : f.status === 'unmeasured' ? tr('NÃO MEDIDO', 'NOT MEASURED') : tr('PENDENTE', 'PENDING')}</td><td>${e(f.notes || f.reason || '')}${f.reason && f.notes ? '<br>' + e(f.reason) : ''}</td><td>${e([f.evidenceRef, ...f.attachments.map((a) => a.id + ' · ' + a.fileName)].filter(Boolean).join('; '))}</td></tr>`).join('')}`
            )
            .join('');
        })
        .join('');
      const pending = [...report.pending, ...report.unmeasured];
      return `<section class="sink-report card review-collapsible"><details class="review-collapsible-details" data-review-section="sink-report-${opening.order}"><summary class="review-collapsible-summary"><h3>${tr('Pia', 'Sink')} ${opening.order} · ${tr('coleta', 'survey')} ${status}</h3> <span class="free-guide-section-count">(${report.counts.measured}/${report.counts.total})</span></summary><div class="review-collapsible-body"><p>${e(tech(report.reference))}</p><p>${report.counts.measured} ${tr('de', 'of')} ${report.counts.total} ${tr('registros medidos/documentados', 'measured or documented records')} · ${report.counts.unmeasured} ${tr('não medidos', 'not measured')} · ${report.counts.presencePending} ${tr('presenças a verificar', 'presence checks pending')}.</p><details><summary>${tr('Ficha de campo por componente', 'Field records by component')}</summary><div class="table-wrap"><table><thead><tr><th>${tr('Peça / medida', 'Part / measurement')}</th><th>${tr('Registro', 'Record')}</th><th>${tr('Condição / motivo', 'Condition / reason')}</th><th>${tr('Evidência', 'Evidence')}</th></tr></thead><tbody>${rows}</tbody></table></div></details>
    ${report.issues.length ? `<ul>${report.issues.map((i) => `<li>${e(tech(i.title))}: ${e(i.message)}</li>`).join('')}</ul>` : ''}
    ${report.observations?.length ? `<p>${e(report.observations.map((o) => (typeof o === 'string' ? o : o.message)).join(' · '))}</p>` : ''}
    ${pending.length ? `<details><summary>${tr('O que falta medir ou documentar', 'Measurements or records still needed')} (${pending.length})</summary><ul>${pending.map((f) => `<li><strong>${e(translatedSinkTitle(f.title, locale))}</strong>: ${e(f.reason || f.issue || tr('Sem registro concluído.', 'No completed record.'))}<br>${e(steps.find((s) => s.id === f.id)?.how || '')}</li>`).join('')}</ul></details>` : ''}</div></details></section>`;
    })
    .join('');
}
export function sinkAssembliesReportText(session, fmt) {
  const locale = session.settings?.locale;
  const tr = (pt, en) => uiText(pt, en, locale);
  const tech = (pt) => tr(pt, guideCatalogEnglish(pt) ?? pt);
  return exportSinkAssemblies(session)
    .map((report) => {
      const lines = [
        `${tr('Pia', 'Sink')} ${report.order} · ${report.status === 'complete' ? tr('COMPLETO', 'COMPLETE') : tr('INCOMPLETO', 'INCOMPLETE')}`,
        tech(report.reference),
      ];
      for (const group of report.groups) {
        lines.push(
          tech(group.label) +
            ': ' +
            (group.presence === 'absent'
              ? tr('NÃO EXISTE', 'ABSENT')
              : group.presence === 'unknown'
                ? tr('PENDENTE · confirmar presença', 'PENDING · confirm presence')
                : tr('EXISTE', 'PRESENT'))
        );
        for (const component of group.components) {
          lines.push('  ' + component.label);
          for (const field of component.fields)
            lines.push(
              '    ' +
                translatedSinkTitle(field.title, locale) +
                ': ' +
                (field.status === 'measured'
                  ? field.mm == null
                    ? tr('REGISTRADO', 'RECORDED')
                    : fmt(field.mm)
                  : field.status === 'unmeasured'
                    ? tr('NÃO MEDIDO', 'NOT MEASURED')
                    : tr('PENDENTE', 'PENDING')) +
                (field.notes ? ' · ' + field.notes : '') +
                (field.unmeasuredReason
                  ? tr(' · motivo: ', ' · reason: ') + field.unmeasuredReason
                  : '') +
                (field.evidenceRef || field.evidence.length
                  ? tr(' · evidência: ', ' · evidence: ') +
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
