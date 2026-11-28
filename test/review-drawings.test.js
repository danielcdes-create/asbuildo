/**
 * Revisão: planta / frontal / perfil a partir do as-built, no percurso
 * profissional, numa sessão legada hidratada e em cada tipo de projeto.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSession, hydrateSession, recordTripleMeasure } from '../js/domain/session.js';
import { addProWall, walkProSequence } from '../js/domain/proSequence.js';
import {
  PLAN_EMPTY_REASON,
  buildFloorPlanLayout,
  resolveProjectEnvelope,
} from '../js/domain/floorPlanLayout.js';
import { generateFloorPlanSvg } from '../js/domain/floorPlanView.js';
import { generateProFloorPlanSvg } from '../js/domain/proPlanView.js';
import {
  CATALOG_FRONT_EMPTY_REASON,
  CATALOG_PROFILE_EMPTY_REASON,
  generateCatalogProfileSvg,
  generateCatalogWallElevationSvg,
  generateProWallProfileSvg,
  resolveReviewCeilingHeightMm,
  resolveReviewDrawingEnvelope,
} from '../js/domain/proElevationView.js';
import {
  renderFloorPlanPanel,
  renderProElevationsPanel,
  renderProfileElevationsPanel,
} from '../js/ui/reviewPanels.js';
import { addSurveyProject, PROJECT_KINDS, projectMeasureId } from '../js/domain/surveyProjects.js';
import { getMeasureSteps } from '../js/domain/guide.js';

const DRAW = /<(polygon|path|line)\b/i;
const OLD_PLAN_EMPTY = /Faltam paredes opostas suficientes para fechar o retângulo/;
const OLD_FRONT_EMPTY = /Vista frontal: falta comprimento da parede e pé-direito/;
const OLD_PROFILE_EMPTY = /Vista de perfil: falta âncora do vão/;
const SCRATCH = (process.env.ASBUILDO_REVIEW_SCRATCH || '').trim();
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function fakeHost() {
  const classes = new Set();
  const attrs = {};
  return {
    innerHTML: '',
    classList: {
      add(name) {
        classes.add(name);
      },
      remove(name) {
        classes.delete(name);
      },
      contains(name) {
        return classes.has(name);
      },
    },
    removeAttribute(name) {
      delete attrs[name];
    },
    ownerDocument: {
      getElementById() {
        return null;
      },
    },
  };
}

function paint(session) {
  const plan = fakeHost();
  const front = fakeHost();
  const profile = fakeHost();
  renderFloorPlanPanel(plan, session, getMeasureSteps(session.surveyScope));
  renderProElevationsPanel(front, session);
  renderProfileElevationsPanel(profile, session);
  return { plan: plan.innerHTML, front: front.innerHTML, profile: profile.innerHTML };
}

function log(name, value) {
  if (!SCRATCH) return;
  mkdirSync(SCRATCH, { recursive: true });
  writeFileSync(
    join(SCRATCH, name),
    typeof value === 'string' ? value : JSON.stringify(value, null, 2),
    'utf8'
  );
}

function asLegacyProfessional(session, storedMode) {
  const opened = hydrateSession({ ...session, guideViewMode: storedMode });
  if (opened.guideViewMode !== 'pro') throw new Error('legado não abriu em profissional');
  if ((opened.proSequence || []).some((item) => item && item.kind === 'wall')) {
    throw new Error('legado sintetizou parede');
  }
  return opened;
}

function withWalls(lengths) {
  let s = createSession({ profileId: 'generic' });
  for (let i = 0; i < lengths.length; i++) {
    const mm = lengths[i];
    if (mm == null) continue;
    s = recordTripleMeasure(s, `wall_${i + 1}_length`, mm, mm, mm).session;
  }
  const opened = asLegacyProfessional(s, 'list');
  for (let i = 0; i < lengths.length; i++) {
    const mm = lengths[i];
    if (mm == null) continue;
    if (opened.measures[`wall_${i + 1}_length`]?.asBuiltMm !== mm) {
      throw new Error('leitura legada não permaneceu');
    }
  }
  return opened;
}

function focused(kind, { length = 1800, height = 2600, depth = 600 } = {}) {
  let s = addSurveyProject(createSession({ profileId: 'essential' }), {
    name: PROJECT_KINDS[kind],
    kind,
  });
  const p = s.surveyProjects.find((row) => row.kind === kind);
  if (length != null) {
    s = recordTripleMeasure(s, projectMeasureId(p, 'width_1'), length, length, length).session;
  }
  if (height != null) {
    s = recordTripleMeasure(s, projectMeasureId(p, 'height_1'), height, height, height).session;
  }
  if (depth != null) {
    if (kind === 'curtain') {
      s = recordTripleMeasure(s, projectMeasureId(p, 'clearance'), depth, depth, depth).session;
    } else if (kind === 'wall') {
      s = recordTripleMeasure(
        s,
        projectMeasureId(p, 'back_depth_lower_left'),
        depth,
        depth,
        depth
      ).session;
    } else if (['niche', 'sink', 'blind'].includes(kind)) {
      s = recordTripleMeasure(s, projectMeasureId(p, 'depth_1'), depth, depth, depth).session;
    }
  }
  return asLegacyProfessional(s, 'wizard');
}

const report = [];

describe('Revisão — desenhos as-built do percurso, do legado e do projeto', () => {
  it('legado com 4 comprimentos: planta, frontal e perfil com primitiva, sem empty antigo', () => {
    let s = withWalls([4000, 3000, 4000, 3000]);
    s = recordTripleMeasure(s, 'ceiling_center', 2700, 2700, 2700).session;
    const layout = buildFloorPlanLayout(s);
    assert.equal(layout.ok, true);
    const html = paint(s);
    assert.match(html.plan, DRAW);
    assert.match(html.front, DRAW);
    assert.match(html.profile, DRAW);
    assert.doesNotMatch(html.plan, OLD_PLAN_EMPTY);
    assert.doesNotMatch(html.front, OLD_FRONT_EMPTY);
    assert.doesNotMatch(html.profile, OLD_PROFILE_EMPTY);
    report.push({ case: 'legacy-4', planOk: layout.ok, shape: layout.shape });
  });

  it('legado com 1 comprimento desenha o trecho; 2 comprimentos e pé-direito fecham frontal e perfil', () => {
    const one = withWalls([4000]);
    const oneHtml = paint(one);
    assert.match(oneHtml.plan, DRAW);
    assert.doesNotMatch(oneHtml.plan, OLD_PLAN_EMPTY);
    let two = withWalls([4000, 3000]);
    two = recordTripleMeasure(two, 'ceiling_center', 2600, 2600, 2600).session;
    const twoHtml = paint(two);
    assert.match(twoHtml.plan, DRAW);
    assert.match(twoHtml.front, DRAW);
    assert.match(twoHtml.profile, DRAW);
    assert.doesNotMatch(twoHtml.profile, OLD_PROFILE_EMPTY);
    report.push({ case: 'legacy-1-2', onePlan: /line|polygon|path/i.test(oneHtml.plan) });
  });

  it('percurso profissional: planta do walk, frontal e perfil', () => {
    let s = createSession({ profileId: 'essential' });
    assert.equal(s.guideViewMode, 'pro');
    const w1 = addProWall(s);
    s = recordTripleMeasure(w1.session, w1.item.lengthMeasureId, 4000, 4000, 4000).session;
    const w2 = addProWall(s);
    s = recordTripleMeasure(w2.session, w2.item.lengthMeasureId, 3000, 3000, 3000).session;
    s = recordTripleMeasure(s, 'pro_ceiling_height_default', 2700, 2700, 2700).session;
    const walk = walkProSequence(s);
    const planSvg = generateProFloorPlanSvg(walk);
    assert.match(planSvg, DRAW);
    const html = paint(s);
    assert.match(html.plan, DRAW);
    assert.match(html.front, DRAW);
    assert.match(html.profile, DRAW);
    const profileSvg = generateProWallProfileSvg(s, s.proSequence[0], walk);
    assert.match(profileSvg, DRAW);
    report.push({ case: 'pro-path', walls: walk.wallSegments.length });
  });

  for (const kind of Object.keys(PROJECT_KINDS).filter((k) => k !== 'room')) {
    it(`projeto ${kind}: envelope L×H×Z gera planta, frontal e perfil`, () => {
      const s = focused(kind);
      const env = resolveReviewDrawingEnvelope(s);
      assert.equal(env.lengthMm, 1800);
      assert.equal(env.heightMm, 2600);
      assert.equal(env.depthMm, 600);
      const html = paint(s);
      assert.match(html.plan, DRAW);
      assert.match(html.front, DRAW);
      assert.match(html.profile, DRAW);
      assert.doesNotMatch(html.plan, OLD_PLAN_EMPTY);
      assert.doesNotMatch(html.front, OLD_FRONT_EMPTY);
      assert.doesNotMatch(html.profile, OLD_PROFILE_EMPTY);
      report.push({ case: `focused-${kind}`, env });
    });
  }

  it('room kind (levantamento completo) também desenha com 4 paredes', () => {
    let s = withWalls([3500, 2800, 3500, 2800]);
    s = recordTripleMeasure(s, 'ceiling_center', 2500, 2500, 2500).session;
    const html = paint(s);
    assert.match(html.plan, DRAW);
    assert.match(html.front, DRAW);
    assert.match(html.profile, DRAW);
  });
});

describe('Revisão — negativos sem inventar mm', () => {
  it('sem comprimento de planta: empty, sem polígono fabricado', () => {
    const s = createSession({ profileId: 'essential' });
    const layout = buildFloorPlanLayout(s);
    assert.equal(layout.ok, false);
    assert.equal(layout.reason, PLAN_EMPTY_REASON);
    const svg = generateFloorPlanSvg(layout);
    assert.doesNotMatch(svg, DRAW);
    const html = paint(s);
    assert.doesNotMatch(html.plan, DRAW);
  });

  it('sem altura: frontal empty; com L+H desenha', () => {
    const s = withWalls([4000]);
    assert.equal(resolveReviewCeilingHeightMm(s), null);
    const html = paint(s);
    assert.doesNotMatch(html.front, DRAW);
    assert.match(html.front, new RegExp(CATALOG_FRONT_EMPTY_REASON.slice(0, 24)));
    const svg = generateCatalogWallElevationSvg({ n: 1, mm: 4000 }, null);
    assert.doesNotMatch(svg, DRAW);
  });

  it('sem profundidade/Z: perfil empty; com H+Z desenha', () => {
    let s = withWalls([4000]);
    s = recordTripleMeasure(s, 'ceiling_center', 2700, 2700, 2700).session;
    const html = paint(s);
    assert.doesNotMatch(html.profile, DRAW);
    assert.match(html.profile, new RegExp(CATALOG_PROFILE_EMPTY_REASON.slice(0, 24)));
    const drawn = generateCatalogProfileSvg({ heightMm: 2700, depthMm: 3000, label: 'Ambiente' });
    assert.match(drawn, DRAW);
    assert.match(drawn, />Piso</);
    assert.match(drawn, />Parede</);
    assert.match(drawn, />Teto</);
    const front = generateCatalogWallElevationSvg({ n: 1, mm: 4000 }, 2700);
    assert.match(front, />Piso</);
    assert.match(front, />Parede</);
    assert.match(front, />Teto</);
    const empty = generateCatalogProfileSvg({ heightMm: 2700, depthMm: null, label: 'Ambiente' });
    assert.doesNotMatch(empty, DRAW);
  });

  it('projeto focado sem mm: empty em todos os eixos', () => {
    const s = addSurveyProject(createSession({ profileId: 'essential' }), {
      name: 'Nicho vazio',
      kind: 'niche',
    });
    const env = resolveProjectEnvelope(s);
    assert.equal(env.lengthMm, null);
    assert.equal(env.heightMm, null);
    assert.equal(env.depthMm, null);
    const html = paint(s);
    assert.doesNotMatch(html.plan, DRAW);
    assert.doesNotMatch(html.front, DRAW);
    assert.doesNotMatch(html.profile, DRAW);
  });

  it('parede sobreposta com apenas projeção de rodapé (11,5 mm) NUNCA gera planta 2D falsa (ex.: 2420 × 12 mm)', () => {
    let s = addSurveyProject(createSession({ profileId: 'living' }), {
      name: 'Painel TV Suíte',
      kind: 'wall',
    });
    const p = s.surveyProjects.find((row) => row.kind === 'wall');
    s = recordTripleMeasure(s, projectMeasureId(p, 'width_1'), 2420, 2420, 2420).session;
    s = recordTripleMeasure(s, projectMeasureId(p, 'height_1'), 2617, 2617, 2617).session;
    s = recordTripleMeasure(s, projectMeasureId(p, 'baseboard_depth'), 11.5, 11.5, 11.5).session;
    const env = resolveProjectEnvelope(s);
    assert.equal(env.lengthMm, 2420);
    assert.equal(env.heightMm, 2617);
    assert.equal(env.depthMm, null);
    const layout = buildFloorPlanLayout(s);
    assert.notEqual(layout.shape, 'envelope');
    assert.equal(layout.ok ? layout.boundsMm.height : 0, 0);
    const html = paint(s);
    assert.doesNotMatch(html.plan, DRAW);
    assert.match(html.plan, /data-wall-plan-dispensed="1"/);
    assert.match(html.front, DRAW);
    assert.match(html.profile, /data-schematic-z-profile="1"/);
  });
});

describe('Revisão — hosts de desenho no HTML/CSS', () => {
  it('hosts existem e CSS de focado não os esconde', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    assert.match(html, /id="floor-plan-panel"[^>]*data-review-drawing="plan"/);
    assert.match(html, /id="pro-elevations-panel"[^>]*data-review-drawing="front"/);
    assert.match(html, /id="review-profile-elevations"[^>]*data-review-drawing="profile"/);
    const css = readFileSync(join(root, 'css/styles.css'), 'utf8');
    assert.doesNotMatch(css, /\.focused-survey-project #floor-plan-panel/);
    assert.doesNotMatch(css, /\.focused-survey-project #pro-elevations-panel/);
    assert.doesNotMatch(css, /\.focused-survey-project #review-profile-elevations/);
  });
});

it('grava evidência unitária no scratch', () => {
  log('review-drawings-cases.log', { cases: report, empty: PLAN_EMPTY_REASON });
  assert.ok(report.length >= 6);
});
