/**
 * PLANO-VIGENTE §5 — C1–C8 / U4 / U6. Drive APIs shipped.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  speechToReading,
  fillNextEmptyReading,
  clearLastFilledReading,
} from '../js/domain/voiceInput.js';
import { createProjectSettings } from '../js/domain/settings.js';
import {
  LASER_UNIT_MM_ENUM,
  measureReadingFromDatapoints,
  laserUnitIsKnownMm,
} from '../js/domain/laserReading.js';
import {
  hasVoiceCloudConsent,
  grantVoiceCloudConsent,
  parseTuyaBleCredentialsPaste,
  VOICE_CLOUD_CONSENT_KEY,
} from '../js/domain/privacy.js';
import { analyzePerimeterClosure, formatGuidePerimeterHint } from '../js/domain/perimeter.js';
import { buildFloorPlanLayout, L_SHAPE_MAX_FIT_ERROR_MM } from '../js/domain/floorPlanLayout.js';
import {
  createSession,
  recordTripleMeasure,
  reviewTabTargetFromStage,
  setDesignMeasure,
  setWidePhoto,
} from '../js/domain/session.js';
import { setSurveyQuantity } from '../js/domain/sessionScope.js';
import { mergeSessionBodies, unionProSequence } from '../js/domain/sessionMerge.js';
import { addProWall, undoLastProItem } from '../js/domain/proSequence.js';
import { exportCadBimJson, exportHumanReport, exportMeasuresCsv } from '../js/domain/export.js';
import { getMeasureSteps } from '../js/domain/guide.js';
import { computeDesignDelta } from '../js/domain/designCompare.js';
import { GUIDE_STEP_IMAGES } from '../js/domain/guideImages.js';
import { isLoopbackHttpHost } from '../scripts/dev-server.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const MM = createProjectSettings({ unit: 'mm' });

describe('C1 — voz só preenche após confirmação (fillNextEmptyReading)', () => {
  it('speechToReading sozinho não escolhe o slot — fill só com fieldText confirmado', () => {
    const parsed = speechToReading('2650', MM);
    assert.equal(parsed.ok, true);
    const before = { r1: '', r2: '', r3: '' };
    assert.equal(before.r1, '');
    const filled = fillNextEmptyReading(before, parsed.ok ? parsed.fieldText : '');
    assert.equal(filled.ok, true);
    assert.equal(filled.filled, 'r1');
    assert.equal(filled.r1, '2650');
    assert.equal(filled.r2, '');
  });

  it('não preenche se o trio já está cheio', () => {
    const r = fillNextEmptyReading({ r1: '1', r2: '2', r3: '3' }, '2650');
    assert.equal(r.ok, false);
    assert.equal(r.r1, '1');
  });

  it('handler de voz só grava no Confirmar (pendingVoiceHit)', () => {
    const handlers = readFileSync(join(root, 'js/app/shell/guideHandlers.js'), 'utf8');
    assert.match(handlers, /pendingVoiceHit = \{ mm: hit\.mm/);
    assert.match(handlers, /function onVoiceConfirmDom/);
    assert.match(handlers, /fillNextEmptyReading/);
    assert.doesNotMatch(
      handlers.slice(handlers.indexOf('rec.onresult'), handlers.indexOf('rec.start')),
      /target\.value = hit\.fieldText/
    );
  });
});

describe('C4 — limpar última leitura do trio', () => {
  it('apaga r3, depois r2, sem inventar r1', () => {
    const a = clearLastFilledReading({ r1: '1000', r2: '1001', r3: '1002' });
    assert.equal(a.ok, true);
    assert.equal(a.cleared, 'r3');
    assert.equal(a.r1, '1000');
    assert.equal(a.r3, '');
    const b = clearLastFilledReading({ r1: '1000', r2: '1001', r3: '' });
    assert.equal(b.cleared, 'r2');
    assert.equal(b.r1, '1000');
  });

  it('trio vazio não inventa valor', () => {
    const r = clearLastFilledReading({ r1: '', r2: '', r3: '' });
    assert.equal(r.ok, false);
  });
});

describe('C8 — DP 8 que não é mm é recusado', () => {
  it('enum conhecido 0x76 passa', () => {
    assert.equal(laserUnitIsKnownMm(LASER_UNIT_MM_ENUM).ok, true);
    const r = measureReadingFromDatapoints([
      { id: 8, value: LASER_UNIT_MM_ENUM },
      { id: 9, value: 2383 },
    ]);
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.mm, 2383);
  });

  it('DP 8 desconhecido recusa mesmo com DP 9 válido', () => {
    const r = measureReadingFromDatapoints([
      { id: 8, value: 1 },
      { id: 9, value: 2383 },
    ]);
    assert.equal(r.ok, false);
    assert.match(r.reason, /mm/i);
  });

  it('lote só com DP 9 (sem DP 8) continua mm', () => {
    const r = measureReadingFromDatapoints([{ id: 9, value: 2047 }]);
    assert.equal(r.ok, true);
  });
});

describe('U3 — consentimento de voz na nuvem', () => {
  it('grant/has no storage injetado', () => {
    const map = {};
    const store = {
      getItem: (k) => (k in map ? map[k] : null),
      setItem: (k, v) => {
        map[k] = String(v);
      },
      removeItem: (k) => {
        delete map[k];
      },
      key: (i) => Object.keys(map)[i] ?? null,
      get length() {
        return Object.keys(map).length;
      },
    };
    assert.equal(hasVoiceCloudConsent(store), false);
    assert.equal(grantVoiceCloudConsent(store).ok, true);
    assert.equal(hasVoiceCloudConsent(store), true);
    assert.ok(map[VOICE_CLOUD_CONSENT_KEY]);
  });
});

describe('C2 — perímetro no guia usa analyzePerimeterClosure', () => {
  it('hint some com 0 paredes; aparece com paredes medidas', () => {
    const empty = formatGuidePerimeterHint(createSession({ profileId: 'generic' }));
    assert.equal(empty.show, false);
    let s = createSession({ profileId: 'generic' });
    s = recordTripleMeasure(s, 'wall_1_length', 4000, 4000, 4000).session;
    s = recordTripleMeasure(s, 'wall_2_length', 3000, 3000, 3000).session;
    const hint = formatGuidePerimeterHint(s);
    assert.equal(hint.show, true);
    assert.equal(hint.text, analyzePerimeterClosure(s).summaryLine);
  });
});

describe('C3 — L com residual alto não publica planta boa', () => {
  it('6 paredes incoerentes acima do limite recusam e sugerem Pro', () => {
    let s = createSession({ profileId: 'generic' });
    s = setSurveyQuantity(s, 'wall', 6);
    const lens = [4000, 2000, 1500, 1000, 2500, 5000];
    for (let i = 0; i < 6; i++) {
      s = recordTripleMeasure(s, `wall_${i + 1}_length`, lens[i], lens[i], lens[i]).session;
    }
    const layout = buildFloorPlanLayout(s);
    assert.equal(layout.ok, true);
    assert.notEqual(layout.shape, 'l-shape');
    assert.ok(layout.fitErrorMm > L_SHAPE_MAX_FIT_ERROR_MM);
    assert.equal(layout.nudgePro, true);
  });
});

describe('C5 — merge Pro por id (união)', () => {
  it('duas abas com paredes distintas unem a sequência', () => {
    const a = [{ kind: 'wall', id: 'w1', order: 1, lengthMeasureId: 'pro_wall_1_length' }];
    const b = [
      { kind: 'wall', id: 'w1', order: 1, lengthMeasureId: 'pro_wall_1_length' },
      { kind: 'wall', id: 'w2', order: 2, lengthMeasureId: 'pro_wall_2_length' },
    ];
    const u = unionProSequence(a, b, 'other');
    assert.deepEqual(
      u.map((x) => x.id),
      ['w1', 'w2']
    );
    const sessA = { ...createSession(), id: 'same', proSequence: a };
    const sessB = { ...createSession(), id: 'same', proSequence: b };
    const merged = mergeSessionBodies(sessA, sessB, { preferOnTie: 'other' });
    assert.ok(merged.session.proSequence.some((it) => it.id === 'w2'));
    assert.ok(merged.session.proSequence.some((it) => it.id === 'w1'));
  });

  it('Desfazer no writer não ressuscita a parede do storage', () => {
    let live = { ...createSession(), id: 'same', guideViewMode: 'pro' };
    live = addProWall(live).session;
    live = addProWall(live).session;
    const stored = JSON.parse(JSON.stringify(live));
    const undone = undoLastProItem(live);
    assert.equal(undone.ok, true);
    const merged = mergeSessionBodies(stored, undone.session, { preferOnTie: 'other' });
    assert.equal(merged.session.proSequence.length, 1);
    assert.equal(merged.session.proSequence[0].id, live.proSequence[0].id);
    assert.ok(merged.session.proSequenceRemovedIds.includes(stored.proSequence[1].id));
  });
});

describe('C6 — aba Revisar no Escopo respeita prontidão do levantamento (F-06)', () => {
  it('reviewTabTargetFromStage vai direto para review quando pronto e para guided_measure quando falta escopo', () => {
    assert.equal(reviewTabTargetFromStage('intake'), 'guided_measure');
    const emptySession = createSession({ profileId: 'essential' });
    emptySession.roomName = '';
    assert.equal(reviewTabTargetFromStage('intake', emptySession), 'guided_measure');
    let readySession = createSession({ profileId: 'essential' });
    readySession.roomName = 'Sala';
    readySession = setWidePhoto(
      readySession,
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'sala.png'
    );
    assert.equal(reviewTabTargetFromStage('intake', readySession), 'review');
    assert.equal(reviewTabTargetFromStage('guided_measure'), 'review');
    assert.equal(reviewTabTargetFromStage('review'), 'review');
  });

  it('onStageTabDom usa reviewTabTargetFromStage(stage, getSession())', () => {
    const shell = readFileSync(join(root, 'js/app/shell/domShell.js'), 'utf8');
    assert.match(
      shell,
      /reviewTabTargetFromStage\(stage,\s*getSession\(\)\)\s*===\s*'guided_measure'/
    );
    assert.match(shell, /api\.onStartGuide/);
  });
});

describe('C7 — JSON CAD emite pending para step sem entry', () => {
  it('wall no escopo sem medida vira status pending', () => {
    const s = createSession({ profileId: 'essential' });
    const steps = getMeasureSteps(s.surveyScope);
    const json = exportCadBimJson(s, steps);
    assert.equal(json.measures.wall_1_length.status, 'pending');
    assert.equal(json.measures.wall_1_length.as_built_mm, null);
    const csv = exportMeasuresCsv(s, steps);
    assert.match(csv, /wall_1_length,.*,pending,/);
  });
});

describe('U4 — relatório humano sem [id] cru', () => {
  it('título sim, id só no CSV', () => {
    let s = createSession({ profileId: 'essential' });
    s = recordTripleMeasure(s, 'wall_1_length', 3000, 3000, 3000).session;
    const steps = getMeasureSteps(s.surveyScope);
    const human = exportHumanReport(s, steps);
    assert.doesNotMatch(human, /\[wall_1_length\]/);
    assert.match(human, /Parede|comprimento/i);
    assert.match(exportMeasuresCsv(s, steps), /wall_1_length/);
  });
});

describe('U6 — Δ projeto×as-built não compara faces diferentes', () => {
  it('setDesignMeasure (Int default) + trio Ext → comparable false', () => {
    let s = createSession({
      profileId: 'essential',
      settings: { unit: 'mm', designToleranceMm: 5 },
    });
    s = setDesignMeasure(s, 'wall_1_length', 800);
    assert.equal(s.measures.wall_1_length.designMm, 800);
    assert.equal(s.measures.wall_1_length.designFace, 'int');
    const { session } = recordTripleMeasure(s, 'wall_1_length', 810, 810, 810, '', undefined, {
      face: 'ext',
    });
    const entry = session.measures.wall_1_length;
    assert.equal(entry.face, 'ext');
    assert.equal(entry.designFace, 'int');
    const mix = computeDesignDelta(entry, 5);
    assert.equal(mix.comparable, false);
    assert.equal(mix.deltaMm, null);
    const restamp = setDesignMeasure(session, 'wall_1_length', 800);
    assert.equal(restamp.measures.wall_1_length.designFace, 'int');
    const sameFace = recordTripleMeasure(
      setDesignMeasure(createSession({ profileId: 'essential' }), 'wall_1_length', 800),
      'wall_1_length',
      810,
      810,
      810
    ).session.measures.wall_1_length;
    const same = computeDesignDelta(sameFace, 5);
    assert.equal(sameFace.face, 'int');
    assert.equal(same.comparable, true);
    assert.equal(same.deltaMm, 10);
  });
});

describe('U5 — coifa tem SVG próprio', () => {
  it('hood_1_width aponta para hood_width.svg em disco', () => {
    const rel = GUIDE_STEP_IMAGES.hood_1_width;
    assert.match(rel, /hood_width\.svg$/);
    assert.equal(existsSync(join(root, rel)), true);
    const svg = readFileSync(join(root, rel), 'utf8');
    assert.match(svg, /Coifa/i);
    assert.doesNotMatch(svg, /Fogão/);
  });
});

describe('U1 / OP02 — shell íntegro no SW', () => {
  it('HTML e módulos permanecem na build instalada até ativação completa', () => {
    const sw = readFileSync(join(root, 'sw.js'), 'utf8');
    assert.match(sw, /cache\.match\(INDEX_URL\)/);
    assert.match(sw, /crypto\.subtle\.digest\('SHA-256'/);
    assert.doesNotMatch(sw.slice(sw.indexOf('async function navigationResponse')), /cache\.put\(/);
  });
});

describe('U7 — paste de chaves Tuya no aparelho', () => {
  it('parseTuyaBleCredentialsPaste aceita JSON válido', () => {
    const c = parseTuyaBleCredentialsPaste(
      JSON.stringify({ uuid: 'abc123', localKey: '123456', deviceId: 'dev1' })
    );
    assert.ok(c);
    assert.equal(c.uuid, 'abc123');
    assert.equal(parseTuyaBleCredentialsPaste('nope'), null);
  });

  it('isLoopbackHttpHost recusa Host Tailscale (GET credentials 403)', () => {
    assert.equal(isLoopbackHttpHost('localhost:5173'), true);
    assert.equal(isLoopbackHttpHost('127.0.0.1:5173'), true);
    assert.equal(isLoopbackHttpHost('estacao-pc.tailnet.ts.net'), false);
    assert.equal(isLoopbackHttpHost('danie-pc.tailxyz.ts.net'), false);
  });
});

describe('U2 / UI-06 — idioma de campo documentado', () => {
  it('GUIA-DE-CAMPO e DOCUMENTACAO dizem que sistema e voz seguem PT/EN', () => {
    const guia = readFileSync(join(root, 'docs/GUIA-DE-CAMPO.md'), 'utf8');
    const doc = readFileSync(join(root, 'docs/DOCUMENTACAO.md'), 'utf8');
    for (const text of [guia, doc]) {
      assert.match(text, /reconhecimento de voz seguem o locale \*\*pt-BR\*\* ou \*\*en-US\*\*/);
      assert.doesNotMatch(
        text,
        /pt-BR\*\* mesmo com locale en-US|Chrome de campo \(voz \/ trena \/ Pro\) é pt-BR/
      );
    }
  });
});
