// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  createSession,
  discardMeasureReadings,
  hydrateSession,
  patchMeasureMeta,
  recordTripleMeasure,
  runSessionAudit,
  setMeasureInstrument,
} from '../js/domain/session.js';
import {
  activeSurveyProject,
  projectMeasureId,
  projectSteps,
  updateSurveyProject,
} from '../js/domain/surveyProjects.js';
import { updateProjectSettings } from '../js/domain/settings.js';
import {
  approveSessionForFabrication,
  buildGeometricIntelligenceReport,
} from '../js/domain/geometricIntelligence.js';
import {
  attachAiDiagnosticsToSession,
  buildAiDiagnosticsPromptPayload,
  buildTechnicalDiagnostics,
  sanitizeAiSynthesisText,
} from '../js/domain/technicalDiagnostics.js';
import {
  collectRuleResults,
  effectiveSafeMm,
  resolveCanonicalMeasurement,
  validateStationCoordinate,
} from '../js/domain/validationEngine.js';
import {
  buildIllustratedReportHtml,
  buildSurveyPackText,
  exportCadBimJson,
  exportCadBimText,
  exportHumanReport,
  exportMeasuresCsv,
  formatReportDateDisplay,
} from '../js/domain/export.js';
import { buildSurveyZip } from '../js/domain/surveyZip.js';
import { reassignMeasurementPhotoStep } from '../js/domain/measurementPhotos.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RAW_FIXTURE = JSON.parse(
  readFileSync(join(__dirname, 'fixtures/painel-tv-suite-2304.json'), 'utf8')
);

function parseCsvRows(csvText) {
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
  const headers = lines[0].split(',');
  return lines.slice(1).map((line) => {
    /** @type {string[]} */
    const cols = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        cols.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    cols.push(cur);
    /** @type {Record<string, string>} */
    const row = {};
    headers.forEach((h, idx) => {
      row[h] = cols[idx] ?? '';
    });
    return row;
  });
}

describe('Auditoria v2.2.2 — Bloco A: Persistência, instrumento, limpeza e coordenadas', () => {
  it('Item 2: validateStationCoordinate detecta width_3 > menor altura e height_2 fora da faixa central ou ordem invertida', () => {
    const s = hydrateSession(globalThis.structuredClone(RAW_FIXTURE));
    const p = activeSurveyProject(s);
    const w3Id = projectMeasureId(p, 'width_3');
    const h1Id = projectMeasureId(p, 'height_1');
    const h2Id = projectMeasureId(p, 'height_2');

    // width_3 = 2619 mm acima da menor altura (2617 mm)
    const w3Check = validateStationCoordinate(s, w3Id, 2619);
    assert.equal(w3Check.ok, false);
    assert.match(w3Check.warning || '', /2619/);
    assert.match(w3Check.warning || '', /2617/);

    // height_2 = 70 mm na zona de borda esquerda
    const h2Check = validateStationCoordinate(s, h2Id, 70);
    assert.equal(h2Check.ok, false);
    assert.match(h2Check.warning || '', /faixa central/i);

    // Na fixture original height_2 vazou stationMm=70; testar height_1=80 contra height_2=70 já acusa inversão!
    assert.equal(validateStationCoordinate(s, h1Id, 80).ok, false);
    const cleanedH2 = patchMeasureMeta(s, h2Id, { stationMm: null });
    assert.equal(validateStationCoordinate(cleanedH2, h1Id, 80).ok, true);
    const withH2 = patchMeasureMeta(cleanedH2, h2Id, { stationMm: 1200 });
    const invCheck = validateStationCoordinate(withH2, h1Id, 1300);
    assert.equal(invCheck.ok, false);
    assert.match(invCheck.warning || '', /invertida ou duplicada/i);
  });

  it('Item 3: campos opcionais do prumo (effectiveHeightMm, positionXMm, startHeightMm, endHeightMm, direction) persistem e saem no JSON/CSV', () => {
    let s = hydrateSession(globalThis.structuredClone(RAW_FIXTURE));
    const p = activeSurveyProject(s);
    const plumbId = projectMeasureId(p, 'plumb');

    s = recordTripleMeasure(s, plumbId, 11, 11, 11, 'Parede tem uma leve torção', undefined, {
      instrument: 'tape',
      plumbDirection: 'in',
      plumbPositionXMm: 1210,
      plumbStartHeightMm: 100,
      plumbEndHeightMm: 2500,
    }).session;

    const steps = projectSteps(s) || [];
    const cadJson = exportCadBimJson(s, steps);
    const csvRows = parseCsvRows(exportMeasuresCsv(s, steps));
    const plumbJson = cadJson.measures[plumbId];
    const plumbCsv = csvRows.find((r) => r.id === plumbId);
    const geoPlumb = cadJson.geometric_intelligence.plumb.items.find(
      (it) => it.measureId === plumbId
    );

    assert.equal(plumbJson.instrument, 'tape');
    assert.equal(plumbJson.plumb_direction, 'in');
    assert.equal(plumbJson.plumb_signed_mm, 11);
    assert.equal(plumbJson.plumb_effective_height_mm, 2400);
    assert.equal(plumbJson.plumb_position_x_mm, 1210);
    assert.equal(plumbJson.plumb_start_height_mm, 100);
    assert.equal(plumbJson.plumb_end_height_mm, 2500);
    assert.equal(plumbCsv?.plumb_direction, 'in');
    assert.equal(plumbCsv?.plumb_effective_height_mm, '2400');
    assert.equal(geoPlumb?.effectiveHeightMm, 2400);
    assert.equal(geoPlumb?.positionXMm, 1210);
    assert.equal(geoPlumb?.startHeightMm, 100);
    assert.equal(geoPlumb?.endHeightMm, 2500);
  });

  it('Item 4: lastInstrument persiste na sessão e setMeasureInstrument sincroniza acquisitionCriterion evitando metrological_status not_evaluated', () => {
    let s = hydrateSession(globalThis.structuredClone(RAW_FIXTURE));
    const p = activeSurveyProject(s);
    const ePosId = projectMeasureId(p, 'electrical_position');

    // Grava inicialmente sem instrumento (simulando digitação manual antiga)
    s = recordTripleMeasure(s, ePosId, 510, 510, 510, '', undefined, {
      instrument: null,
      stationMm: 650,
    }).session;
    const beforeRm = resolveCanonicalMeasurement(s, ePosId);
    assert.equal(beforeRm.statuses.metrological_status, 'not_evaluated');

    // Volta à etapa e seleciona o instrumento sem precisar redigitar r1..r3
    s = setMeasureInstrument(s, ePosId, 'd9');
    assert.equal(s.lastInstrument, 'd9');
    assert.equal(s.measures[ePosId].instrument, 'd9');
    assert.equal(s.measures[ePosId].acquisitionCriterion?.instrument, 'd9');
    const afterRm = resolveCanonicalMeasurement(s, ePosId);
    assert.equal(afterRm.statuses.metrological_status, 'acceptable');
  });

  it('Item 5 & Item 12: limpar leituras zera adoption_method/adoption_reason/instrument e não dispara rectangle_diagonal_hypothesis', () => {
    let s = hydrateSession(globalThis.structuredClone(RAW_FIXTURE));
    const p = activeSurveyProject(s);
    const diagAId = projectMeasureId(p, 'diagonal_a');
    const diagBId = projectMeasureId(p, 'diagonal_b');

    // Simula medidas com outlier seguido de limpeza / resíduo órfão
    s = recordTripleMeasure(s, diagAId, 3560, 3560, 3565, '', undefined, {
      instrument: 'd9',
    }).session;
    s = recordTripleMeasure(s, diagBId, 3558, 3558, 3563, '', undefined, {
      instrument: 'd9',
    }).session;
    s = discardMeasureReadings(s, diagAId);
    s = discardMeasureReadings(s, diagBId);

    // Injeta resíduo legado para validar higienização de auditoria + exportação
    const corrupted = {
      ...s,
      measures: {
        ...s.measures,
        [diagAId]: {
          ...s.measures[diagAId],
          instrument: 'd9',
          adoptionMethod: 'median',
          adoptionReason: 'mediana por outlier claro',
        },
      },
    };
    const audited = runSessionAudit(corrupted).session;
    const steps = projectSteps(audited) || [];
    const cadJson = exportCadBimJson(audited, steps);
    const csvRows = parseCsvRows(exportMeasuresCsv(audited, steps));

    for (const id of [diagAId, diagBId]) {
      assert.equal(cadJson.measures[id].status, 'not_collected');
      assert.deepEqual(cadJson.measures[id].readings_mm, [null, null, null]);
      assert.equal(cadJson.measures[id].instrument, null);
      assert.equal(cadJson.measures[id].adoption_method, null);
      assert.equal(cadJson.measures[id].adoption_reason, null);
      assert.equal(cadJson.measures[id].adopted_value_mm, null);
      const csvRow = csvRows.find((r) => r.id === id);
      assert.equal(csvRow?.instrument, '');
    }

    const rules = collectRuleResults(audited);
    assert.equal(
      rules.some((r) => r.ruleId === 'rectangle_diagonal_hypothesis'),
      false,
      'rectangle_diagonal_hypothesis não deve disparar quando diagonais estão not_collected'
    );
  });

  it('Item 6: reassignMeasurementPhotoStep move foto vinculada por engano de plumb para setup_photos removendo cota automática não confirmada', () => {
    let s = hydrateSession(globalThis.structuredClone(RAW_FIXTURE));
    const p = activeSurveyProject(s);
    const plumbId = projectMeasureId(p, 'plumb');
    const nowIso = '2026-12-05T14:00:00.000Z';
    const photoId = 'mp_test_plumb_floor';
    const baseId = 'ma_test_plumb_floor';
    s = {
      ...s,
      measurementPhotoAssets: {
        [baseId]: {
          id: baseId,
          kind: 'original',
          mime: 'image/jpeg',
          width: 800,
          height: 600,
          byteSize: 1024,
          sha256: 'a'.repeat(64),
          createdAt: nowIso,
        },
      },
      measurementPhotos: {
        [photoId]: {
          id: photoId,
          ownerStepId: plumbId,
          relatedElementId: null,
          relatedWallId: null,
          originalAssetId: baseId,
          activeBaseId: baseId,
          baseIds: [baseId],
          caption: 'Desvio de prumo',
          createdAt: nowIso,
          version: { vector: { dev1: 1 }, writerId: 'dev1', opId: 'op_1' },
          deleted: false,
        },
      },
      photoDimensions: {
        dim_auto_1: {
          id: 'dim_auto_1',
          kind: 'linear',
          photoId,
          binding: { measureId: plumbId, valueKind: 'asBuilt' },
          placementsByBaseId: {
            [baseId]: {
              a: { u: 0.2, v: 0.5 },
              b: { u: 0.8, v: 0.5 },
              offsetN: 0.08,
              labelPosition: null,
              confirmed: false,
              confirmedAt: null,
              bindingFingerprint: '',
            },
          },
          version: { vector: { dev1: 1 }, writerId: 'dev1', opId: 'op_2' },
          deleted: false,
        },
      },
      measures: {
        ...s.measures,
        [plumbId]: {
          ...s.measures[plumbId],
          attachments: [
            {
              id: 'att_1',
              measurementPhotoId: photoId,
              fileName: 'piso.jpg',
              addedAt: nowIso,
            },
          ],
        },
      },
    };

    const moved = reassignMeasurementPhotoStep(s, photoId, 'setup_photos', {
      caption: 'Vista geral do piso',
      writerId: 'dev1',
    });
    assert.equal(moved.measurementPhotos[photoId].ownerStepId, 'setup_photos');
    assert.equal(moved.measurementPhotos[photoId].caption, 'Vista geral do piso');
    assert.equal(moved.measures[plumbId].attachments.length, 0);
    assert.equal(moved.measures.setup_photos.attachments.length, 1);
    assert.equal(moved.photoDimensions.dim_auto_1.deleted, true);
  });
});

describe('Auditoria v2.2.2 — Bloco B: Integridade de CSV, TXT, JSON e ZIP', () => {
  it('Itens 7, 8, 9, 10 e 11: ZIP contém medidas.csv íntegro, cad-bim.txt sem corte, safe_mm conservador, sinal/direção do prumo e wall_plumbs preenchido', async () => {
    let s = hydrateSession(globalThis.structuredClone(RAW_FIXTURE));
    const p = activeSurveyProject(s);
    const plumbId = projectMeasureId(p, 'plumb');
    const bbHeightId = projectMeasureId(p, 'baseboard_height');

    // Simula exatamente o pacote auditado: baseboard_height [70, 72, 71] e plumb [11, 11, 11] dir='in' sem H
    s = recordTripleMeasure(s, bbHeightId, 70, 72, 71, '', undefined, {
      instrument: 'tape',
    }).session;
    s = recordTripleMeasure(s, plumbId, 11, 11, 11, 'Leve torção', undefined, {
      instrument: 'tape',
      plumbDirection: 'in',
    }).session;

    const steps = projectSteps(s) || [];
    const csv = exportMeasuresCsv(s, steps);
    const cadTxt = exportCadBimText(s, steps);
    const humanTxt = exportHumanReport(s, steps);
    const packTxt = buildSurveyPackText(s, steps);
    const cadJson = exportCadBimJson(s, steps);

    // Item 7: CSV não-vazio com todas as 39 medidas + ZIP contíguo válido
    const csvRows = parseCsvRows(csv);
    assert.equal(csvRows.length, 39);
    const zipBlob = buildSurveyZip([
      { name: 'relatorio.txt', text: humanTxt },
      { name: 'medidas.csv', text: csv },
      { name: 'cad-bim.txt', text: cadTxt },
      { name: 'cad-bim.json', text: JSON.stringify(cadJson, null, 2) },
      { name: 'conferencia-do-levantamento.txt', text: packTxt },
    ]);
    const zipBuf = Buffer.from(await zipBlob.arrayBuffer());
    assert.ok(zipBuf.byteLength > 30_000);
    // Verifica que medidas.csv no ZIP possui tamanho real > 10 KB
    const csvMarkerIdx = zipBuf.indexOf(Buffer.from('medidas.csv', 'utf8'));
    assert.ok(csvMarkerIdx >= 30);
    const csvCompSize = zipBuf.readUInt32LE(csvMarkerIdx - 12);
    assert.equal(csvCompSize, Buffer.byteLength(csv, 'utf8'));
    assert.ok(csvCompSize > 10_000);

    // Item 8: cad-bim.txt termina com # end_of_cad_bim + \n e popula # wall_plumb_panels e # wall_baseboards_pro
    assert.ok(cadTxt.endsWith('# end_of_cad_bim\n'));
    assert.match(cadTxt, /# wall_plumb_panels\n# target_plumb_1:/);
    assert.match(cadTxt, /signed_delta_z_mm=\+11; max_abs_mm=11; direction=in \(avanço \+Z\)/);
    assert.match(cadTxt, /# wall_baseboards_pro\n# target_baseboard_1: height_mm=72;/);

    // Item 9: safe / safe_mm = 72 para baseboard_height (obstacle_extent)
    assert.equal(effectiveSafeMm(s.measures[bbHeightId], bbHeightId), 72);
    assert.equal(cadJson.measures[bbHeightId].safe_mm, 72);
    assert.equal(cadJson.measures[bbHeightId].legacy_min_mm, 70);
    assert.equal(cadJson.measures[bbHeightId].conservative_reference.valueMm, 72);
    const bbCsv = csvRows.find((r) => r.id === bbHeightId);
    assert.equal(bbCsv?.safe_mm, '72');
    const bbCadLine = cadTxt.split('\n').find((l) => l.startsWith(`${bbHeightId} |`));
    assert.ok(bbCadLine);
    assert.equal(bbCadLine.split(' | ')[9], '72');

    // Item 10: sinal (+) e direção (avanço +Z) presentes em relatorio.txt, conferencia e cad-bim.txt
    assert.match(humanTxt, /\+11 mm[\s\S]*?avanço \+Z/);
    assert.match(packTxt, /\+11 mm[\s\S]*?avanço \+Z/);
    const plumbCadLine = cadTxt.split('\n').find((l) => l.startsWith(`${plumbId} |`));
    assert.ok(plumbCadLine);
    assert.equal(plumbCadLine.split(' | ')[5], '+11');
    assert.match(plumbCadLine, /PLUMB_DIR=in\(\+Z\)/);

    // Item 11: wall_plumbs coerente com quantities_confirmed.wall_plumb === 1
    assert.equal(cadJson.validation.quantities_confirmed.wall_plumb, 1);
    assert.equal(cadJson.wall_plumbs.length, 1);
    assert.equal(cadJson.wall_plumbs[0].source, 'target');
    assert.equal(cadJson.wall_plumbs[0].signed_delta_z_mm, 11);
    assert.equal(cadJson.wall_plumbs[0].max_magnitude_mm, 11);
    assert.equal(cadJson.wall_plumbs[0].direction, 'in');
    assert.equal(cadJson.wall_baseboards.length, 1);
    assert.equal(cadJson.wall_baseboards[0].height_mm, 72);
  });
});

describe('Auditoria v2.2.2 — Bloco C: Aprovação, Síntese IA em pt-BR e PDF', () => {
  it('Item 13: createProjectSettings não promove clearanceMm=0 silenciosamente, forro futuro bloqueia fabricação e aprovação sem lista de corte explicita condicionantes', () => {
    const fresh = createSession();
    const rehydrated = hydrateSession(fresh);
    assert.equal(rehydrated.settings.clearanceSpecified, false);
    const updated = updateProjectSettings(rehydrated.settings, { precisionMm: 0.5 });
    assert.equal(updated.clearanceSpecified, false);
    const withExplicitZero = updateProjectSettings(updated, { clearanceMm: 0 });
    assert.equal(withExplicitZero.clearanceSpecified, true);

    // Forro futuro ('planned') bloqueia aptidão para fabricação
    const s = hydrateSession(globalThis.structuredClone(RAW_FIXTURE));
    s.datum = {
      originNote: 'Canto inferior esquerdo no piso acabado',
      originPhotoId: null,
      levelMarkMm: 0,
      levelMarkLabel: 'NPA',
    };
    const plannedCeilingSession = updateSurveyProject(s, { ceiling: 'planned' });
    const plannedGeo = buildGeometricIntelligenceReport(plannedCeilingSession);
    assert.ok(
      plannedGeo.readiness.blockers.some((b) => b.code === 'pending_dimensional_finishes'),
      'Forro previsto (planned) deve bloquear aprovação para fabricação'
    );

    // Quando aprovado com ceiling='unknown', folga 0 mm e lista de corte vazia, expõe condicionantes explícitas
    const approved = approveSessionForFabrication(s, {
      responsible: 'Eng. Auditoria',
      justification: 'Liberação do envelope as-built para detalhamento executivo.',
    });
    assert.equal(approved.ok, true);
    const steps = projectSteps(approved.session) || [];
    const html = buildIllustratedReportHtml(approved.session, steps);
    const cadJson = exportCadBimJson(approved.session, steps);
    assert.equal(
      cadJson.geometric_intelligence.readiness.approvalScope,
      'as_built_envelope_for_detailing'
    );
    assert.ok(cadJson.geometric_intelligence.readiness.conditions.length >= 3);
    assert.equal(
      cadJson.geometric_intelligence.envelopes.validatedForInstallation.fitMode,
      'requires_executive_detailing'
    );
    assert.match(html, /Escopo liberado:/);
    assert.match(html, /Folga global configurada em 0 mm/);
    assert.match(html, /Condição de forro ainda não conferida/);
    assert.match(html, /Lista de corte não elaborada nesta revisão/);
    assert.doesNotMatch(html, /Sem bloqueios ativos de liberação\./);
  });

  it('Item 14: sanitizeAiSynthesisText e buildAiDiagnosticsPromptPayload eliminam chaves internas e termos em inglês', () => {
    const rawPolluted =
      'Survey preliminar apresenta fabricationReadiness.status "apt" com zero blockers, mas guaranteesRectangularFit false, reconstrução underdetermined, fabricationClearanceMm 0, installationClearanceMm 0, minCavityDepthMm nulo e 20 etapas not_yet_collected.';
    const clean = sanitizeAiSynthesisText(rawPolluted);
    for (const forbidden of [
      'Survey',
      'fabricationReadiness',
      'blockers',
      'guaranteesRectangularFit',
      'underdetermined',
      'fabricationClearanceMm',
      'installationClearanceMm',
      'minCavityDepthMm',
      'not_yet_collected',
    ]) {
      assert.ok(!clean.includes(forbidden), `Termo proibido vazou: ${forbidden} -> ${clean}`);
    }
    assert.match(clean, /Levantamento preliminar/);
    assert.match(clean, /sem garantia direta de encaixe retangular/);
    assert.match(clean, /não coletadas/);

    let s = hydrateSession(globalThis.structuredClone(RAW_FIXTURE));
    const steps = projectSteps(s) || [];
    const diagBefore = buildTechnicalDiagnostics(s, steps);
    const payloadStr = JSON.stringify(buildAiDiagnosticsPromptPayload(diagBefore, s));
    assert.doesNotMatch(payloadStr, /"guaranteesRectangularFit"/);
    assert.doesNotMatch(payloadStr, /"minCavityDepthMm":null/);
    assert.doesNotMatch(payloadStr, /"not_yet_collected"/);

    s = attachAiDiagnosticsToSession(s, diagBefore, {
      executiveSummary: rawPolluted,
      fieldActionItems: ['Revisar etapas not_yet_collected no Survey preliminar'],
      fabricationGuidance:
        'Definir installationClearanceMm antes do corte pois guaranteesRectangularFit false.',
      limitationsNote: 'Status underdetermined sem diagonais.',
    });
    const html = buildIllustratedReportHtml(s, steps);
    assert.doesNotMatch(
      html,
      /guaranteesRectangularFit|not_yet_collected|installationClearanceMm|Survey preliminar/
    );
  });

  it('Item 15: PDF padroniza datas locais (Início da coleta vs. Emissão da revisão), omite coluna U95 vazia, protege Teto e numera Ponto elétrico 1', () => {
    const s = hydrateSession(globalThis.structuredClone(RAW_FIXTURE));
    const steps = projectSteps(s) || [];
    const html = buildIllustratedReportHtml(s, steps, { includeFloorPlan: true });
    const cadJson = exportCadBimJson(s, steps);

    // 15a: Rótulos claros e fuso local com offset UTC explícito
    const expectedStart = formatReportDateDisplay(s.createdAt, 'pt-BR');
    assert.match(html, /<strong>Início da coleta:<\/strong>/);
    assert.match(html, /<strong>Emissão da revisão:<\/strong>/);
    assert.ok(html.includes(expectedStart));
    assert.doesNotMatch(html, /13:42 UTC(?!\+|−|-)/);

    // 15b: .views-stack em bloco com break-inside: avoid e margem superior folgada para "Teto"
    assert.match(html, /\.views-stack \{ display: block;/);
    assert.match(html, /max-height: 190mm;[^}]*break-inside: avoid/);
    const tetoMatch = html.match(/<text[^>]*>Teto<\/text>/);
    assert.ok(tetoMatch, 'Rótulo Teto presente no SVG de elevação frontal');
    const yMatch = tetoMatch[0].match(/\by="([\d.]+)"/);
    assert.ok(
      yMatch && Number(yMatch[1]) >= 95,
      `Posição Y de Teto com folga superior: ${yMatch?.[1]}`
    );

    // 15c: Coluna U95 omitida quando todas as medidas têm uncertainty_status === 'not_evaluated'
    assert.doesNotMatch(html, /<th>Incerteza est\. \(U95\)<\/th>/);
    assert.match(html, /Incerteza expandida \(U95\): não avaliada nesta revisão/);

    // 15d: Ponto elétrico 1 numerado uniformemente em steps, display JSON e tabela PDF
    const p = activeSurveyProject(s);
    const e1PosId = projectMeasureId(p, 'electrical_position');
    const e2PosId = projectMeasureId(p, 'electrical_2_position');
    assert.match(cadJson.measures[e1PosId].display || '', /^Ponto elétrico 1 — /);
    assert.match(cadJson.measures[e2PosId].display || '', /^Ponto elétrico 2 — /);
    assert.doesNotMatch(html, /Ponto elétrico — /);
    assert.match(html, /Ponto elétrico 1 — posição horizontal/);
  });
});
