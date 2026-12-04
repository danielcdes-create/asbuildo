/**
 * Auditoria relatório × sessão: status de prumo, órfãos de projeto focado,
 * i18n do PDF, dedupe de raster e croqui Imagine persistido (schema v9).
 * Drive as APIs enviadas — não reimplementa status/orphan/i18n/dedupe.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { buildIllustratedReportHtml } from '../js/domain/export.js';
import {
  createSession,
  hydrateSession,
  recordTripleMeasure,
  acceptSpreadMeasure,
  patchMeasureMeta,
  addStepAttachment,
  setClarifiedPhotosFromPipeline,
} from '../js/domain/session.js';
import { auditAndRepairSession } from '../js/domain/audit.js';
import { addSurveyProject, beginSurveyProject, projectSteps } from '../js/domain/surveyProjects.js';
import { isPlumbDeviationMeasureId, plumbMeasureCollectsMinPosition } from '../js/domain/plumb.js';
import { buildSessionFile } from '../js/domain/sessionFile.js';
import { formatSurveyDocumentHeader } from '../js/domain/surveyDocument.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const TINY_PNG_PAYLOAD_FRAGMENT = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk';
const TINY_GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

function nicheSession() {
  return addSurveyProject(
    createSession({
      profileId: 'essential',
      settings: { locale: 'pt-BR', unit: 'mm', precisionMm: 1 },
    }),
    { name: 'Nicho para guarda-roupa', kind: 'niche' }
  );
}

function plumbStepId(session) {
  const step = (projectSteps(session) || []).find((st) => st.id.endsWith('::plumb'));
  assert.ok(step, 'projeto nicho deve ter passo Desvio de prumo');
  return step.id;
}

describe('prumo — proveniência e faixa', () => {
  it('trio 45/45/45 sem instrument/plumbDirection não publica OK', () => {
    let s = nicheSession();
    const id = plumbStepId(s);
    s = recordTripleMeasure(s, id, 45, 45, 45).session;
    assert.equal(s.measures[id].asBuiltMm, 45);
    assert.equal(s.measures[id].safeMm, 45);
    assert.equal(s.measures[id].spreadMm, 0);
    assert.equal(s.measures[id].instrument, null);
    assert.equal(s.measures[id].plumbDirection, null);
    const html = buildIllustratedReportHtml(s, projectSteps(s));
    const row = html.match(/<tr[^>]*><td>Desvio de prumo<\/td>[\s\S]*?<\/tr>/);
    assert.ok(row, 'linha Desvio de prumo no relatório');
    assert.doesNotMatch(row[0], />OK</);
    assert.doesNotMatch(row[0], /OK \(spread aceito\)/);
    assert.match(row[0], /Conferir proveniência/);
  });

  it('mesmo trio com instrumento + direção ainda calcula 45 mm; fora da faixa não é OK limpo', () => {
    let s = nicheSession();
    const id = plumbStepId(s);
    const heightId = (projectSteps(s) || []).find((st) => st.id.endsWith('::height_1'))?.id;
    s = recordTripleMeasure(s, heightId, 2610, 2610, 2610).session;
    s = recordTripleMeasure(s, id, 45, 45, 45, '', undefined, {
      instrument: 'd9',
      plumbDirection: 'in',
      minPosition: 'mid',
    }).session;
    assert.equal(s.measures[id].asBuiltMm, 45);
    assert.equal(s.measures[id].safeMm, 45);
    assert.equal(s.measures[id].instrument, 'd9');
    assert.equal(s.measures[id].plumbDirection, 'in');
    const html = buildIllustratedReportHtml(s, projectSteps(s));
    const row = html.match(/<tr[^>]*><td>Desvio de prumo<\/td>[\s\S]*?<\/tr>/);
    assert.ok(row);
    assert.match(row[0], /45 mm/);
    assert.doesNotMatch(row[0], />OK</);
    assert.match(row[0], /Fora da ref/);
  });

  it('capture extras do prumo focado grava plumbDirection e minPosition', () => {
    let s = nicheSession();
    const id = plumbStepId(s);
    assert.equal(isPlumbDeviationMeasureId(id), true);
    assert.equal(plumbMeasureCollectsMinPosition(id), true);
    s = recordTripleMeasure(s, id, 8, 8, 8, '', undefined, {
      instrument: 'tape',
      plumbDirection: 'out',
      minPosition: 'top',
    }).session;
    assert.equal(s.measures[id].plumbDirection, 'out');
    assert.equal(s.measures[id].minPosition, 'top');
    s = patchMeasureMeta(s, id, { plumbDirection: 'in', minPosition: 'bottom' });
    assert.equal(s.measures[id].plumbDirection, 'in');
    assert.equal(s.measures[id].minPosition, 'bottom');
    const guideView = readFileSync(join(ROOT, 'js/ui/guideView.js'), 'utf8');
    assert.match(guideView, /isPlumbDeviationMeasureId/);
    assert.match(guideView, /plumbMeasureCollectsMinPosition/);
    assert.match(guideView, /plumb-min-position/);
    const handlers = readFileSync(join(ROOT, 'js/app/shell/guideHandlers.js'), 'utf8');
    assert.match(handlers, /plumb-min-position/);
    assert.match(handlers, /minPosition/);
  });
});

describe('projeto focado — sem orphan_measure falso', () => {
  it('nicho ativo com target_* e modules.niche false não gera orphan_measure; id lixo ainda gera', () => {
    let s = beginSurveyProject(createSession({ profileId: 'essential' }), 'niche', 'Nicho suíte');
    assert.equal(s.surveyScope.modules.niche, false);
    const steps = projectSteps(s);
    assert.ok(steps.length >= 13);
    for (const st of steps) s = recordTripleMeasure(s, st.id, 1000, 1000, 1000).session;
    assert.equal(s.surveyScope.modules.niche, false);
    const audited = auditAndRepairSession(s);
    const targetIds = new Set(steps.map((st) => st.id));
    const orphans = audited.findings.filter((f) => f.code === 'orphan_measure');
    assert.equal(
      orphans.filter((f) => [...targetIds].some((id) => f.message.includes(id))).length,
      0,
      orphans.map((f) => f.message).join(' | ')
    );
    s = {
      ...s,
      measures: {
        ...s.measures,
        totally_unknown_id_xyz: { id: 'totally_unknown_id_xyz', asBuiltMm: 100 },
      },
    };
    const again = auditAndRepairSession(s);
    assert.ok(
      again.findings.some((f) => f.code === 'orphan_measure' && /totally_unknown/.test(f.message))
    );
  });
});

describe('i18n do relatório ilustrado', () => {
  it('perfil essential vira Essencial; existing não sai cru nem como previsto; notas têm rótulo', () => {
    let s = nicheSession();
    s = {
      ...s,
      surveyScope: { ...s.surveyScope, profileId: 'essential' },
      finishedFloorThicknessMm: 80,
      finishedFloorStatus: 'existing',
      workCondition: { floor: 'finished', pendingFinishes: [], notes: '' },
    };
    s = {
      ...s,
      surveyProjects: s.surveyProjects.map((p) =>
        p.id === s.activeProjectId ? { ...p, notes: 'Standard.' } : p
      ),
    };
    const html = buildIllustratedReportHtml(s, projectSteps(s));
    assert.match(html, /Essencial/);
    assert.doesNotMatch(html, /Perfil:\s*essential/);
    assert.match(html, /piso existente|existente/i);
    assert.doesNotMatch(html, /existing/);
    const header = formatSurveyDocumentHeader(s);
    assert.doesNotMatch(header, /previsto/);
    assert.doesNotMatch(header, /existing/);
    assert.match(html, /Notas do projeto/);
    assert.match(html, /Standard\./);
  });
});

describe('dedupe de raster no relatório', () => {
  it('mesmo sha256/payload não imprime a imagem crua uma terceira vez com nome de arquivo', () => {
    let s = nicheSession();
    const steps = projectSteps(s);
    const width1 = steps.find((st) => st.id.endsWith('::width_1'));
    const width2 = steps.find((st) => st.id.endsWith('::width_2'));
    s = recordTripleMeasure(s, width1.id, 800, 800, 800).session;
    s = recordTripleMeasure(s, width2.id, 805, 805, 805).session;
    s = addStepAttachment(s, width1.id, { dataUrl: TINY_PNG, fileName: 'baixo.png' }).session;
    s = addStepAttachment(s, width2.id, { dataUrl: TINY_PNG, fileName: 'meio.png' }).session;
    s = {
      ...s,
      widePhotos: [
        {
          id: 'w_dup',
          dataUrl: TINY_PNG,
          fileName: '1001653922.png',
          addedAt: new Date().toISOString(),
        },
      ],
    };
    const html = buildIllustratedReportHtml(s, steps, {
      includePhoto: true,
      measurementCompositions: [{ id: 'comp_raw', dataUrl: TINY_PNG, caption: 'meio anotado' }],
    });
    const n = html.split(TINY_PNG_PAYLOAD_FRAGMENT).length - 1;
    assert.ok(n >= 1);
    assert.ok(n <= 2, `raster cru repetido ${n} vezes`);
    assert.doesNotMatch(html, /<figcaption>\s*1001653922\.png\s*<\/figcaption>/);
  });

  it('derivativo distinto (overlay) continua ao lado do original', () => {
    let s = nicheSession();
    const steps = projectSteps(s);
    const width1 = steps.find((st) => st.id.endsWith('::width_1'));
    s = recordTripleMeasure(s, width1.id, 800, 800, 800).session;
    s = addStepAttachment(s, width1.id, { dataUrl: TINY_PNG, fileName: 'baixo.png' }).session;
    const html = buildIllustratedReportHtml(s, steps, {
      includePhoto: true,
      measurementCompositions: [{ id: 'comp_overlay', dataUrl: TINY_GIF, caption: 'overlay' }],
    });
    assert.ok(html.includes(TINY_PNG_PAYLOAD_FRAGMENT));
    assert.ok(html.includes('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'));
  });
});

describe('croqui Imagine — referência v9', () => {
  it('pipeline grava id + generation + hash e hydrate sem bytes ainda conhece o asset', () => {
    let s = createSession({ settings: { locale: 'pt-BR', unit: 'mm', precisionMm: 1 } });
    s = setClarifiedPhotosFromPipeline(s, [{ dataUrl: TINY_PNG, sourceIndex: 0 }]);
    const croqui = s.clarifiedPhotos[0];
    assert.ok(croqui.id);
    assert.equal(croqui.generation.provider, 'xai');
    assert.ok(croqui.generation.promptVersion);
    assert.ok(croqui.generation.createdAt);
    assert.ok(croqui.resultHash);
    assert.match(croqui.fileName, /croqui-imagine/);
    const file = buildSessionFile(s, { keepPhotoMeta: true });
    const hydrated = hydrateSession(file.session);
    const kept = hydrated.clarifiedPhotos.find((p) => p.id === croqui.id);
    assert.ok(kept, 'croqui deve sobreviver ao hydrate sem raster');
    assert.equal(kept.generation.provider, 'xai');
    assert.equal(kept.generation.promptVersion, croqui.generation.promptVersion);
    assert.equal(kept.resultHash, croqui.resultHash);
    const html = buildIllustratedReportHtml(s, [], { includePhoto: true });
    assert.ok(html.includes(TINY_PNG_PAYLOAD_FRAGMENT) || html.includes(croqui.id));
  });
});

describe('§7 regressão — mapeamentos que não devem mudar', () => {
  it('asBuilt→As-built, safe→Seguro, spread aceito, designMm nulo → —, data continua createdAt', () => {
    let s = nicheSession();
    const width = (projectSteps(s) || []).find((st) => st.id.endsWith('::width_3'));
    s = recordTripleMeasure(s, width.id, 1000, 1000, 1020).session;
    const accepted = acceptSpreadMeasure(s, width.id);
    assert.equal(accepted.ok, true);
    s = accepted.session;
    assert.equal(s.measures[width.id].spreadAccepted, true);
    assert.equal(s.measures[width.id].designMm, null);
    const html = buildIllustratedReportHtml(s, projectSteps(s));
    assert.match(html, /<th>Valor representativo<\/th>/);
    assert.match(html, /<th>Referência conservadora<\/th>/);
    assert.match(html, /OK \(spread aceito\)/);
    const tableRow = html.match(/<tr class="warn">[\s\S]*?OK \(spread aceito\)<\/td><\/tr>/);
    assert.ok(tableRow);
    assert.match(tableRow[0], />—</);
    const d = new Date(s.createdAt);
    const pad = (n) => String(n).padStart(2, '0');
    const expectedDatePt = `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
    assert.match(
      html,
      new RegExp(`Data:</strong> ${expectedDatePt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`)
    );
    assert.match(html, /Relatório gerado localmente pelo Asbuildo em /);
  });
});
