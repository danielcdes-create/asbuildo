// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  createSession,
  hydrateSession,
  recordTripleMeasure,
  setDesignMeasure,
  patchMeasureMeta,
  discardMeasureReadings,
  setSurveyModule,
  setSurveyQuantity,
  runSessionAudit,
} from '../js/domain/session.js';
import { measureStepsForSession } from '../js/app/sessionHelpers.js';
import { acknowledgeReviewAlert, listReviewAlerts } from '../js/domain/measureField.js';
import { WALL_PLUMB_LIMIT_ABS_MM, WALL_PLUMB_LIMIT_MM_PER_M } from '../js/domain/plumb.js';
import { resolveCanonicalMeasurement } from '../js/domain/validationEngine.js';
import { buildTechnicalDiagnostics } from '../js/domain/technicalDiagnostics.js';
import { buildGeometricIntelligenceReport } from '../js/domain/geometricIntelligence.js';
import { analyzePerimeterClosure } from '../js/domain/perimeter.js';
import { buildSessionFile, parseSessionFile } from '../js/domain/sessionFile.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PAINEL_FIXTURE = JSON.parse(
  readFileSync(join(__dirname, 'fixtures/painel-tv-suite-2304.json'), 'utf8')
);

describe('v2.2.3 — Recalibração de tolerâncias e Manter referência na Revisão', () => {
  it('Desvio de prumo de 11 mm (Painel TV Suíte real) fica dentro da referência prática (≤ 15 mm / ≤ 5 mm/m) sem gerar Alerta, mantendo nota técnica de ajuste', () => {
    assert.equal(WALL_PLUMB_LIMIT_MM_PER_M, 5);
    assert.equal(WALL_PLUMB_LIMIT_ABS_MM, 15);

    let session = hydrateSession(PAINEL_FIXTURE);
    const pid = session.activeProjectId;
    const plumbId = `target_${pid}::plumb`;

    session = recordTripleMeasure(
      session,
      plumbId,
      11,
      11,
      11,
      'Parede tem uma leve torção.',
      undefined,
      {
        instrument: 'tape',
        plumbDirection: 'in',
        plumbBaseHeightMm: 2617,
      }
    ).session;

    const steps = measureStepsForSession(session);
    const plumbStep = steps.find((s) => s.id === plumbId);
    const rm = resolveCanonicalMeasurement(session, plumbId, plumbStep);
    assert.equal(rm.statuses.conformity_status, 'conformant');

    const alerts = listReviewAlerts(session, steps);
    assert.equal(
      alerts.some((a) => a.id === plumbId),
      false,
      '11 mm em 2.617 mm (4,2 mm/m) não deve gerar alerta de fora da referência'
    );

    const geo = buildGeometricIntelligenceReport(session, steps);
    assert.ok(
      geo.plumb.primary?.implications.some((imp) => /11/.test(imp.text)),
      'Mesmo sem alerta de erro, a inteligência geométrica orienta compensação/arremate para > 5 mm'
    );
  });

  it('Desvio de prumo severo (> 15 mm ou > 5 mm/m) continua gerando alerta com mensagem dimensional coerente', () => {
    let session = hydrateSession(PAINEL_FIXTURE);
    const pid = session.activeProjectId;
    const plumbId = `target_${pid}::plumb`;

    // 18 mm sem H efetivo -> > 15 mm
    session = recordTripleMeasure(session, plumbId, 18, 18, 18, '', undefined, {
      instrument: 'tape',
      plumbDirection: 'out',
      plumbBaseHeightMm: null,
    }).session;
    const steps = measureStepsForSession(session);
    assert.equal(
      listReviewAlerts(session, steps).some(
        (a) => a.id === plumbId && a.kind === 'out_of_reference'
      ),
      true
    );
    const auditNoH = runSessionAudit(session);
    const findingNoH = auditNoH.findings.find((f) => f.code === 'plumb_out_of_limit');
    assert.ok(findingNoH);
    assert.match(findingNoH.message, /18 mm — acima da ref\. 15 mm/);
    assert.doesNotMatch(findingNoH.message, /mm\/m/);

    // 12 mm em H = 2000 mm -> 6 mm/m (> 5 mm/m mesmo com magnitude <= 15 mm)
    session = recordTripleMeasure(session, plumbId, 12, 12, 12, '', undefined, {
      instrument: 'tape',
      plumbDirection: 'out',
      plumbBaseHeightMm: 2000,
    }).session;
    assert.equal(
      listReviewAlerts(session, steps).some(
        (a) => a.id === plumbId && a.kind === 'out_of_reference'
      ),
      true
    );
  });

  it('Porta residencial existente de 600 ou 700 mm não gera falso alerta out_of_reference sem designMm', () => {
    let session = createSession({ profileId: 'generic' });
    session = setSurveyModule(session, 'openings', true);
    session = setSurveyQuantity(session, 'door', 1);
    session = recordTripleMeasure(session, 'door_1_width', 700, 700, 700, '', undefined, {
      instrument: 'd9',
    }).session;

    const steps = measureStepsForSession(session);
    const rm = resolveCanonicalMeasurement(
      session,
      'door_1_width',
      steps.find((s) => s.id === 'door_1_width')
    );
    assert.equal(rm.statuses.conformity_status, 'no_reference');
    assert.equal(
      listReviewAlerts(session, steps).some((a) => a.id === 'door_1_width'),
      false
    );

    // Se o usuário informar cota de projeto explícita (ex.: 800 mm), aí sim design_delta atua
    session = setDesignMeasure(session, 'door_1_width', 800);
    assert.equal(
      listReviewAlerts(session, steps).some(
        (a) => a.id === 'door_1_width' && a.kind === 'design_delta'
      ),
      true
    );
  });

  it('acknowledgeReviewAlert ("Manter referência") resolve out_of_reference, recollect/spread_accepted e design_delta sem poluir notes, sobrevive a reload e reseta ao remedir', () => {
    let session = hydrateSession(PAINEL_FIXTURE);
    const pid = session.activeProjectId;
    const plumbId = `target_${pid}::plumb`; // no fixture = 26 mm (> 15 mm -> out_of_reference)
    const diagId = `target_${pid}::diagonal_a`;
    const widthId = `target_${pid}::width_1`;

    // 1. Prepara 3 tipos de alerta: out_of_reference (plumb=26), recollect (diag spread=9), design_delta (width_1 vs 2500)
    session = patchMeasureMeta(session, plumbId, { notes: 'Nota original intacta' });
    session = recordTripleMeasure(session, diagId, 3480, 3489, 3482, 'Nota diag', undefined, {
      instrument: 'd9',
    }).session;
    session = setDesignMeasure(session, widthId, 2500);

    const steps = measureStepsForSession(session);
    assert.equal(listReviewAlerts(session, steps).length, 3);

    // 2. Manter referência em out_of_reference: some de Alertas sem tocar em notes
    const ackPlumb = acknowledgeReviewAlert(session, plumbId, steps);
    assert.equal(ackPlumb.ok, true);
    session = ackPlumb.session;
    assert.equal(session.measures[plumbId].notes, 'Nota original intacta');
    assert.equal(listReviewAlerts(session, steps).length, 2);

    // 3. Manter referência em recollect: aceita spread (mediana) E já reconhece spread_accepted em 1 clique
    const ackDiag = acknowledgeReviewAlert(session, diagId, steps);
    assert.equal(ackDiag.ok, true);
    session = ackDiag.session;
    assert.equal(session.measures[diagId].spreadAccepted, true);
    assert.equal(session.measures[diagId].notes, 'Nota diag');
    assert.equal(listReviewAlerts(session, steps).length, 1);

    // 4. Manter referência em design_delta: zera Alertas
    const ackWidth = acknowledgeReviewAlert(session, widthId, steps);
    assert.equal(ackWidth.ok, true);
    session = ackWidth.session;
    assert.deepEqual(listReviewAlerts(session, steps), []);

    // 5. Sobrevive a serialização/hidratação de arquivo de sessão
    const parsed = parseSessionFile(JSON.stringify(buildSessionFile(session)));
    assert.equal(parsed.ok, true);
    assert.deepEqual(listReviewAlerts(parsed.session, steps), []);

    // 6. Editar nota não reativa o alerta, mas remedir ou mudar designMm reativa!
    session = patchMeasureMeta(session, plumbId, { notes: 'Nota atualizada depois' });
    assert.deepEqual(listReviewAlerts(session, steps), []);

    session = recordTripleMeasure(session, plumbId, 28, 28, 28, 'Nova coleta', undefined, {
      instrument: 'tape',
      plumbDirection: 'in',
    }).session;
    assert.equal(
      listReviewAlerts(session, steps).some((a) => a.id === plumbId),
      true,
      'Nova leitura fora da referência deve reativar o alerta automaticamente'
    );

    session = setDesignMeasure(session, widthId, 2550);
    assert.equal(
      listReviewAlerts(session, steps).some((a) => a.id === widthId),
      true,
      'Alterar cota de projeto deve reativar o alerta de delta'
    );

    session = discardMeasureReadings(session, plumbId);
    assert.equal(session.measures[plumbId].alertAcknowledgedSignature, null);
  });

  it('Diagnósticos de afunilamento, altura, planicidade e fechamento de perímetro ignoram ruído normal (≤ 5 mm / ≤ 15 mm)', () => {
    let session = hydrateSession(PAINEL_FIXTURE);
    const pid = session.activeProjectId;

    // Larguras variando apenas 4 mm (2420..2424) e alturas variando 4 mm (2617..2621) -> sem dim_width_taper / dim_height_variation
    session = recordTripleMeasure(
      session,
      `target_${pid}::width_1`,
      2420,
      2420,
      2420,
      '',
      undefined,
      {
        instrument: 'd9',
      }
    ).session;
    session = recordTripleMeasure(
      session,
      `target_${pid}::width_2`,
      2422,
      2422,
      2422,
      '',
      undefined,
      {
        instrument: 'd9',
      }
    ).session;
    session = recordTripleMeasure(
      session,
      `target_${pid}::width_3`,
      2424,
      2424,
      2424,
      '',
      undefined,
      {
        instrument: 'd9',
      }
    ).session;
    session = recordTripleMeasure(
      session,
      `target_${pid}::height_1`,
      2617,
      2617,
      2617,
      '',
      undefined,
      {
        instrument: 'd9',
      }
    ).session;
    session = recordTripleMeasure(
      session,
      `target_${pid}::height_2`,
      2619,
      2619,
      2619,
      '',
      undefined,
      {
        instrument: 'd9',
      }
    ).session;
    session = recordTripleMeasure(
      session,
      `target_${pid}::height_3`,
      2621,
      2621,
      2621,
      '',
      undefined,
      {
        instrument: 'd9',
      }
    ).session;

    // Malha 3x3 com ondulação leve de 4 mm (0..4 mm) -> sem geo_surface_flatness
    for (let i = 1; i <= 9; i++) {
      const z = i === 5 ? 4 : 0;
      session = recordTripleMeasure(
        session,
        `target_${pid}::flatness_${i}`,
        z,
        z,
        z,
        '',
        undefined,
        {
          instrument: 'tape',
        }
      ).session;
    }

    const diag = buildTechnicalDiagnostics(session, measureStepsForSession(session));
    assert.equal(
      diag.findings.some((f) => f.finding_id === 'dim_width_taper'),
      false
    );
    assert.equal(
      diag.findings.some((f) => f.finding_id === 'dim_height_variation'),
      false
    );
    assert.equal(
      diag.findings.some((f) => f.finding_id === 'geo_surface_flatness'),
      false
    );

    // Fechamento de perímetro retangular com diferença normal de reboco (12 mm <= 15 mm) -> ok: true
    let room = createSession({ profileId: 'essential' });
    room = recordTripleMeasure(room, 'wall_1_length', 4000, 4000, 4000).session;
    room = recordTripleMeasure(room, 'wall_2_length', 3000, 3000, 3000).session;
    room = recordTripleMeasure(room, 'wall_3_length', 4012, 4012, 4012).session;
    room = recordTripleMeasure(room, 'wall_4_length', 3008, 3008, 3008).session;
    const perim = analyzePerimeterClosure(room);
    assert.equal(perim.ok, true);
    assert.equal(
      perim.alerts.some((a) => a.code === 'opposite_walls'),
      false
    );
  });
});
