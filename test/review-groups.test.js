/**
 * Revisão em grupos, vocabulário de campo e desenhos do percurso ou do legado.
 * Drive: HTML enviado, reviewGroups, reviewPanels, planningZonesView, spatialLayoutView.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSession, hydrateSession, recordTripleMeasure } from '../js/domain/session.js';
import { addProWall, walkProSequence } from '../js/domain/proSequence.js';
import {
  generateCatalogWallElevationSvg,
  generateProWallProfileSvg,
  resolveReviewCeilingHeightMm,
} from '../js/domain/proElevationView.js';
import { renderProElevationsPanel, renderProfileElevationsPanel } from '../js/ui/reviewPanels.js';
import { renderPlanningZonesPanel, emptyPlanningZoneDraft } from '../js/ui/planningZonesView.js';
import { renderSpatialLayoutPanel } from '../js/ui/spatialLayoutView.js';
import { REVIEW_GROUPS, normalizeReviewGroup } from '../js/ui/reviewGroups.js';
import { t } from '../js/domain/i18n.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'index.html'), 'utf8');
const reviewHtml = html.slice(
  html.indexOf('id="panel-review"'),
  html.indexOf('id="panel-settings"')
);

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
      toggle(name, force) {
        if (force) classes.add(name);
        else classes.delete(name);
      },
    },
    removeAttribute(name) {
      delete attrs[name];
    },
    setAttribute(name, value) {
      attrs[name] = value;
    },
    getAttribute(name) {
      return attrs[name] ?? null;
    },
    querySelectorAll() {
      return [];
    },
    querySelector() {
      return null;
    },
  };
}

describe('Revisão — grupos no HTML enviado', () => {
  it('tem tablist e os quatro grupos do critério', () => {
    assert.match(html, /id="review-group-nav"[^>]*role="tablist"/);
    for (const id of REVIEW_GROUPS) {
      assert.match(html, new RegExp(`data-review-group-tab="${id}"`));
      assert.match(html, new RegExp(`data-review-group-panel="${id}"`));
      assert.match(html, new RegExp(`id="review-group-${id}"`));
    }
    assert.deepEqual([...REVIEW_GROUPS], ['check', 'drawings', 'measures', 'export']);
    assert.equal(normalizeReviewGroup('nope'), 'check');
  });

  it('hosts de planta, vista frontal e vista de perfil existem sempre', () => {
    assert.match(html, /id="floor-plan-panel"[^>]*data-review-drawing="plan"/);
    assert.match(html, /id="pro-elevations-panel"[^>]*data-review-drawing="front"/);
    assert.match(html, /id="review-profile-elevations"[^>]*data-review-drawing="profile"/);
    assert.match(html, /heading\.review\.frontElevation/);
    assert.match(html, /heading\.review\.profileElevation/);
  });
});

describe('Revisão — vocabulário visível', () => {
  it('chrome da Revisão não usa Zona(s) de projeto nem Setor(es) espaciais', () => {
    assert.doesNotMatch(reviewHtml, /Zonas? de projeto/i);
    assert.doesNotMatch(reviewHtml, /Setores? espaciais/i);
    assert.match(reviewHtml, /Intervenções/);
    assert.match(reviewHtml, /Área do cômodo/);
    for (const loc of ['pt-BR', 'en-US']) {
      const chrome = [
        t('heading.review.interventions', loc),
        t('heading.review.spatialLayout', loc),
        t('help.planningZones', loc),
        t('help.spatialLayout', loc),
        t('review.group.check', loc),
        t('review.group.drawings', loc),
      ].join('\n');
      assert.doesNotMatch(chrome, /Zonas? de projeto/i);
      assert.doesNotMatch(chrome, /Setores? espaciais/i);
    }
  });

  it('painéis de intervenção e área do cômodo usam vocabulário de campo', () => {
    const zones = fakeHost();
    renderPlanningZonesPanel(zones, {
      session: createSession(),
      measureSteps: [],
      fmt: (mm) => String(mm ?? ''),
      escapeHtml: (s) => String(s),
      draft: emptyPlanningZoneDraft(),
      onDraftChange() {},
      onSave() {},
      onDelete() {},
      onEdit() {},
      onCancelEdit() {},
    });
    assert.doesNotMatch(zones.innerHTML, /Zonas? de projeto/i);
    assert.match(zones.innerHTML, /intervenção/i);

    const spatial = fakeHost();
    const spatialSession = createSession({ profileId: 'generic' });
    assert.equal(spatialSession.guideViewMode, 'pro');
    renderSpatialLayoutPanel(spatial, {
      session: spatialSession,
      escapeHtml: (s) => String(s),
      onSession() {},
    });
    assert.doesNotMatch(spatial.innerHTML, /Setores? espaciais/i);
    assert.match(spatial.innerHTML, /Áreas do cômodo/);

    const help = readFileSync(join(root, 'js/ui/helpView.js'), 'utf8');
    assert.doesNotMatch(help, /Zonas? de projeto/i);
    assert.doesNotMatch(help, /Setores? espaciais/i);
  });
});

describe('Revisão — desenhos do percurso e do legado', () => {
  it('legado sem âncora abre em profissional: frontal e perfil visíveis, sem hospedagem', () => {
    const s = hydrateSession({
      ...createSession({ profileId: 'essential' }),
      guideViewMode: 'wizard',
    });
    assert.equal(s.guideViewMode, 'pro');
    assert.deepEqual(s.proSequence, []);
    const front = fakeHost();
    const profile = fakeHost();
    renderProElevationsPanel(front, s);
    renderProfileElevationsPanel(profile, s);
    assert.equal(front.classList.contains('hidden'), false);
    assert.equal(profile.classList.contains('hidden'), false);
    assert.match(front.innerHTML, /falta comprimento e altura/);
    assert.match(profile.innerHTML, /falta profundidade/);
    assert.doesNotMatch(front.innerHTML, /data-elevation-element/);
    assert.doesNotMatch(profile.innerHTML, /data-profile-element/);
    assert.doesNotMatch(profile.innerHTML, /<polygon/);
  });

  it('legado com comprimento e pé-direito: frontal desenha; perfil empty sem Z', () => {
    let s = createSession({ profileId: 'essential' });
    s = recordTripleMeasure(s, 'wall_1_length', 4000, 4000, 4000).session;
    s = recordTripleMeasure(s, 'ceiling_center', 2700, 2700, 2700).session;
    s = hydrateSession({ ...s, guideViewMode: 'list' });
    assert.equal(s.guideViewMode, 'pro');
    assert.equal(s.proSequence.filter((item) => item.kind === 'wall').length, 0);
    assert.equal(s.measures.wall_1_length.asBuiltMm, 4000);
    assert.equal(s.measures.ceiling_center.asBuiltMm, 2700);
    assert.equal(resolveReviewCeilingHeightMm(s), 2700);
    const front = fakeHost();
    const profile = fakeHost();
    renderProElevationsPanel(front, s);
    renderProfileElevationsPanel(profile, s);
    assert.match(front.innerHTML, /data-catalog-front="1"/);
    assert.match(front.innerHTML, /<polygon/);
    assert.match(front.innerHTML, /data-catalog-opening-unplaced="1"/);
    assert.match(front.innerHTML, /vão sem parede hospedeira não fica posicionado/);
    assert.doesNotMatch(front.innerHTML, /modo Medir|Guiado|Lista livre/);
    assert.doesNotMatch(front.innerHTML, /data-elevation-element/);
    assert.match(profile.innerHTML, /falta profundidade/);
    assert.doesNotMatch(profile.innerHTML, /data-profile-element/);
    assert.doesNotMatch(profile.innerHTML, /âncora do vão/);
  });

  it('legado com dois comprimentos e pé-direito: perfil desenha H×Z do cômodo', () => {
    let s = createSession({ profileId: 'essential' });
    s = recordTripleMeasure(s, 'wall_1_length', 4000, 4000, 4000).session;
    s = recordTripleMeasure(s, 'wall_2_length', 3000, 3000, 3000).session;
    s = recordTripleMeasure(s, 'ceiling_center', 2700, 2700, 2700).session;
    s = hydrateSession({ ...s, guideViewMode: 'list' });
    assert.equal(s.guideViewMode, 'pro');
    assert.equal(s.proSequence.filter((item) => item.kind === 'wall').length, 0);
    assert.equal(s.measures.wall_2_length.asBuiltMm, 3000);
    const profile = fakeHost();
    renderProfileElevationsPanel(profile, s);
    assert.match(profile.innerHTML, /<(polygon|path|line)\b/);
    assert.doesNotMatch(profile.innerHTML, /âncora do vão/);
  });

  it('percurso com parede medida: frontal e perfil não ficam hidden', () => {
    let s = createSession({ profileId: 'essential' });
    assert.equal(s.guideViewMode, 'pro');
    const wall = addProWall(s);
    s = recordTripleMeasure(wall.session, wall.item.lengthMeasureId, 4000, 4000, 4000).session;
    const wall2 = addProWall(s);
    s = recordTripleMeasure(wall2.session, wall2.item.lengthMeasureId, 3000, 3000, 3000).session;
    s = recordTripleMeasure(s, 'pro_ceiling_height_default', 2700, 2700, 2700).session;
    const front = fakeHost();
    const profile = fakeHost();
    renderProElevationsPanel(front, s);
    renderProfileElevationsPanel(profile, s);
    assert.equal(front.classList.contains('hidden'), false);
    assert.equal(profile.classList.contains('hidden'), false);
    assert.match(front.innerHTML, /<polygon/);
    assert.match(profile.innerHTML, /data-profile-elevation="1"/);
    const svg = generateProWallProfileSvg(s, s.proSequence[0], walkProSequence(s));
    assert.match(svg, /Vista de perfil/);
    assert.doesNotMatch(svg, /data-profile-element/);
  });

  it('catálogo sem mm não fabrica parede', () => {
    const svg = generateCatalogWallElevationSvg({ n: 1, mm: null }, 2700);
    assert.match(svg, /falta comprimento medido/);
    assert.doesNotMatch(svg, /<polygon/);
  });

  it('CSS não esconde planta/elevações em projeto focado', () => {
    const css = readFileSync(join(root, 'css/styles.css'), 'utf8');
    assert.doesNotMatch(css, /\.focused-survey-project #floor-plan-panel/);
    assert.doesNotMatch(css, /\.focused-survey-project #pro-elevations-panel/);
    assert.doesNotMatch(css, /\.focused-survey-project #review-profile-elevations/);
  });
});
