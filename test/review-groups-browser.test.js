/**
 * Gating da Revisão reorganizada: grupos navegáveis, vocabulário, desenhos
 * nos três modos. Sobe o dev-server real e o index.html enviado.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
import { testScreenshotDir } from './helpers/screenshotPath.js';

const SCRATCH =
  process.env.ASBUILDO_REVIEW_SCRATCH || testScreenshotDir('artifacts/review-groups-scratch');

function save(name, text) {
  try {
    mkdirSync(SCRATCH, { recursive: true });
    writeFileSync(join(SCRATCH, name), text, 'utf8');
  } catch {
    /* scratch is best-effort evidence */
  }
}

let sharedServer = null;
let sharedBrowser = null;
let sharedOrigin = '';

before(async () => {
  sharedServer = createAsbuildoServer();
  await new Promise((resolve) => sharedServer.listen(0, '127.0.0.1', resolve));
  sharedOrigin = `http://127.0.0.1:${sharedServer.address().port}/`;
  sharedBrowser = await chromium.launch({ headless: true });
});

after(async () => {
  if (sharedBrowser) await sharedBrowser.close();
  if (sharedServer?.listening) await new Promise((resolve) => sharedServer.close(resolve));
});

async function withPage(run) {
  const context = await sharedBrowser.newContext({
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'block',
  });
  try {
    const page = await context.newPage();
    await page.goto(sharedOrigin);
    await page.evaluate(() => {
      document.getElementById('onboarding-dialog')?.classList.add('hidden');
      document.getElementById('onboarding-dialog')?.setAttribute('hidden', '');
      document.body?.removeAttribute('inert');
    });
    await run(page, sharedBrowser);
  } catch (err) {
    if (/Executable doesn't exist|browserType\.launch|EPERM/i.test(String(err))) {
      save('playwright-unavailable.log', String(err?.stack || err));
    }
    throw err;
  } finally {
    await context.close();
  }
}

test('revisão navega entre grupos; só o ativo fica no fluxo principal', async () => {
  await withPage(async (page) => {
    await page.evaluate(() => {
      document.getElementById('panel-intake')?.classList.add('hidden');
      const review = document.getElementById('panel-review');
      review.classList.remove('hidden');
      review.removeAttribute('hidden');
    });
    const { REVIEW_GROUPS } = await page.evaluate(async () => {
      const mod = await import('/js/ui/reviewGroups.js');
      mod.wireReviewGroupNav(document.getElementById('panel-review'));
      return { REVIEW_GROUPS: [...mod.REVIEW_GROUPS] };
    });
    assert.deepEqual(REVIEW_GROUPS, ['check', 'drawings', 'measures', 'export']);

    const snapshot = async () =>
      page.evaluate(() => {
        const vis = (id) => {
          const el = document.getElementById(id);
          if (!el) return { exists: false };
          const cs = globalThis.getComputedStyle(el);
          return {
            exists: true,
            hiddenAttr: el.hasAttribute('hidden'),
            hiddenClass: el.classList.contains('hidden'),
            display: cs.display,
          };
        };
        return {
          group: document.getElementById('panel-review')?.getAttribute('data-review-group'),
          check: vis('review-group-check'),
          drawings: vis('review-group-drawings'),
          measures: vis('review-group-measures'),
          export: vis('review-group-export'),
          pendencies: vis('review-pendencies'),
          floorPlan: vis('floor-plan-panel'),
          table: vis('review-measures-table'),
          sessionFile: vis('btn-download-session') ? vis('review-group-export') : null,
        };
      });

    let state = await snapshot();
    assert.equal(state.group, 'check');
    assert.notEqual(state.check.display, 'none');
    assert.equal(state.drawings.display, 'none');
    assert.equal(state.measures.display, 'none');
    assert.equal(state.export.display, 'none');
    assert.equal(await page.locator('#review-pendencies').isVisible(), true);
    assert.equal(await page.locator('#floor-plan-panel').isVisible(), false);
    assert.equal(await page.locator('#review-measures-table').isVisible(), false);

    for (const id of ['drawings', 'measures', 'export', 'check']) {
      await page.click(`[data-review-group-tab="${id}"]`);
      state = await snapshot();
      assert.equal(state.group, id);
      const visCount = ['check', 'drawings', 'measures', 'export'].filter(
        (g) => state[g].display !== 'none'
      );
      assert.deepEqual(visCount, [id], `grupo visível deveria ser só ${id}`);
    }
    assert.equal(await page.locator('#floor-plan-panel').isVisible(), false);
    await page.click('#review-tab-drawings');
    assert.equal(await page.locator('#floor-plan-panel').isVisible(), true);
    assert.equal(await page.locator('#review-pendencies').isVisible(), false);

    await page.screenshot({ path: join(SCRATCH, 'review-groups.png') });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.screenshot({ path: join(SCRATCH, 'review-groups-desktop.png') });
    save('review-groups.log', JSON.stringify(state, null, 2));
  });
});

test('planta, frontal e perfil no percurso e no legado; sem âncora não finge hospedagem', async () => {
  await withPage(async (page) => {
    const report = await page.evaluate(async () => {
      const { createSession, hydrateSession, recordTripleMeasure } =
        await import('/js/domain/session.js');
      const { addProWall } = await import('/js/domain/proSequence.js');
      const { renderFloorPlanPanel, renderProElevationsPanel, renderProfileElevationsPanel } =
        await import('/js/ui/reviewPanels.js');
      const { getMeasureSteps } = await import('/js/domain/guide.js');

      document.getElementById('panel-review')?.classList.remove('hidden');
      const { wireReviewGroupNav, setActiveReviewGroup } = await import('/js/ui/reviewGroups.js');
      const panel = document.getElementById('panel-review');
      wireReviewGroupNav(panel);
      setActiveReviewGroup(panel, 'drawings');

      const hosts = () => ({
        plan: document.getElementById('floor-plan-panel'),
        front: document.getElementById('pro-elevations-panel'),
        profile: document.getElementById('review-profile-elevations'),
      });

      function paint(session) {
        const h = hosts();
        renderFloorPlanPanel(h.plan, session, getMeasureSteps(session.surveyScope));
        renderProElevationsPanel(h.front, session);
        renderProfileElevationsPanel(h.profile, session);
        const cs = (el) => globalThis.getComputedStyle(el).display;
        return {
          planExists: Boolean(h.plan),
          frontExists: Boolean(h.front),
          profileExists: Boolean(h.profile),
          planDisplay: cs(h.plan),
          frontDisplay: cs(h.front),
          profileDisplay: cs(h.profile),
          frontHidden: h.front.classList.contains('hidden'),
          profileHidden: h.profile.classList.contains('hidden'),
          frontHtml: h.front.innerHTML,
          profileHtml: h.profile.innerHTML,
          fakeOpening: Boolean(
            h.front.querySelector('[data-elevation-element]') ||
            h.profile.querySelector('[data-profile-element]')
          ),
        };
      }

      const emptyLegacySession = hydrateSession({
        ...createSession({ profileId: 'essential' }),
        guideViewMode: 'wizard',
      });
      const emptyLegacy = {
        ...paint(emptyLegacySession),
        guideViewMode: emptyLegacySession.guideViewMode,
        proWalls: (emptyLegacySession.proSequence || []).filter((item) => item.kind === 'wall')
          .length,
      };

      let measured = createSession({ profileId: 'essential' });
      measured = recordTripleMeasure(measured, 'wall_1_length', 4000, 4000, 4000).session;
      measured = recordTripleMeasure(measured, 'wall_2_length', 3000, 3000, 3000).session;
      measured = recordTripleMeasure(measured, 'ceiling_center', 2700, 2700, 2700).session;
      measured = hydrateSession({ ...measured, guideViewMode: 'list' });
      const measuredLegacy = {
        ...paint(measured),
        guideViewMode: measured.guideViewMode,
        proWalls: (measured.proSequence || []).filter((item) => item.kind === 'wall').length,
        wallMm: measured.measures.wall_1_length.asBuiltMm,
        ceilingMm: measured.measures.ceiling_center.asBuiltMm,
      };

      let pro = createSession({ profileId: 'essential' });
      const wall = addProWall(pro);
      pro = recordTripleMeasure(wall.session, wall.item.lengthMeasureId, 3200, 3200, 3200).session;
      pro = recordTripleMeasure(pro, 'pro_ceiling_height_default', 2600, 2600, 2600).session;
      const proWalk = {
        ...paint(pro),
        guideViewMode: pro.guideViewMode,
        proWalls: (pro.proSequence || []).filter((item) => item.kind === 'wall').length,
      };

      return { emptyLegacy, measuredLegacy, proWalk };
    });

    for (const name of ['emptyLegacy', 'measuredLegacy', 'proWalk']) {
      const r = report[name];
      assert.equal(r.guideViewMode, 'pro', name);
      assert.equal(r.planExists, true, name);
      assert.equal(r.frontExists, true, name);
      assert.equal(r.profileExists, true, name);
      assert.equal(r.frontHidden, false, name);
      assert.equal(r.profileHidden, false, name);
      assert.notEqual(r.frontDisplay, 'none', name);
      assert.notEqual(r.profileDisplay, 'none', name);
    }
    assert.equal(report.emptyLegacy.proWalls, 0);
    assert.match(report.emptyLegacy.profileHtml, /profundidade \(Z\)|altura medida/);
    assert.doesNotMatch(report.emptyLegacy.profileHtml, /âncora do vão/);
    assert.equal(report.emptyLegacy.fakeOpening, false);
    assert.equal(report.measuredLegacy.proWalls, 0);
    assert.equal(report.measuredLegacy.wallMm, 4000);
    assert.equal(report.measuredLegacy.ceilingMm, 2700);
    assert.match(report.measuredLegacy.frontHtml, /data-catalog-front|polygon/i);
    assert.match(report.measuredLegacy.profileHtml, /<(polygon|path|line)/i);
    assert.equal(report.measuredLegacy.fakeOpening, false);
    assert.equal(report.proWalk.proWalls, 1);
    assert.match(report.proWalk.frontHtml, /<polygon/);
    assert.match(report.proWalk.profileHtml, /perfil/i);
    save('review-drawings-modes.log', JSON.stringify(report, null, 2));
  });
});

test('títulos visíveis da Revisão não dizem Zona de projeto nem Setor espacial', async () => {
  await withPage(async (page) => {
    const texts = await page.evaluate(async () => {
      const { applyChromeI18n } = await import('/js/domain/i18n.js');
      const { renderPlanningZonesPanel, emptyPlanningZoneDraft } =
        await import('/js/ui/planningZonesView.js');
      const { renderSpatialLayoutPanel } = await import('/js/ui/spatialLayoutView.js');
      const { createSession } = await import('/js/domain/session.js');
      document.getElementById('panel-review')?.classList.remove('hidden');
      const { wireReviewGroupNav, setActiveReviewGroup } = await import('/js/ui/reviewGroups.js');
      const panel = document.getElementById('panel-review');
      wireReviewGroupNav(panel);
      setActiveReviewGroup(panel, 'drawings');
      applyChromeI18n(panel, 'pt-BR');
      const session = createSession({ profileId: 'generic' });
      renderPlanningZonesPanel(document.getElementById('planning-zones-panel'), {
        session,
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
      renderSpatialLayoutPanel(document.getElementById('spatial-layout-panel'), {
        session,
        escapeHtml: (s) => String(s),
        onSession() {},
      });
      const visible = [];
      panel
        .querySelectorAll('h2, h3, strong, [data-review-group-tab], .help-rule, legend, label')
        .forEach((el) => {
          if (el.closest('[hidden]')) return;
          const t = (el.textContent || '').trim();
          if (t) visible.push(t);
        });
      applyChromeI18n(panel, 'en-US');
      const enHeadings = [...panel.querySelectorAll('h3[data-i18n], [data-review-group-tab]')]
        .map((el) => (el.textContent || '').trim())
        .filter(Boolean);
      return { visible, enHeadings };
    });
    const blob = texts.visible.join('\n') + '\n' + texts.enHeadings.join('\n');
    assert.doesNotMatch(blob, /Zonas? de projeto/i);
    assert.doesNotMatch(blob, /Setores? espaciais/i);
    save('review-vocab.log', blob);
  });
});

test('projeto focado: hosts de desenho permanecem no fluxo e recebem SVG', async () => {
  await withPage(async (page) => {
    const report = await page.evaluate(async () => {
      const { createSession, recordTripleMeasure } = await import('/js/domain/session.js');
      const { addSurveyProject, projectMeasureId } = await import('/js/domain/surveyProjects.js');
      const { renderFloorPlanPanel, renderProElevationsPanel, renderProfileElevationsPanel } =
        await import('/js/ui/reviewPanels.js');
      const { getMeasureSteps } = await import('/js/domain/guide.js');
      const { wireReviewGroupNav, setActiveReviewGroup } = await import('/js/ui/reviewGroups.js');
      document.body.classList.add('focused-survey-project');
      document.getElementById('panel-review')?.classList.remove('hidden');
      const panel = document.getElementById('panel-review');
      wireReviewGroupNav(panel);
      setActiveReviewGroup(panel, 'drawings');
      let s = addSurveyProject(createSession({ profileId: 'essential' }), {
        name: 'Nicho suíte',
        kind: 'niche',
      });
      const p = s.surveyProjects.find((row) => row.kind === 'niche');
      s = recordTripleMeasure(s, projectMeasureId(p, 'width_1'), 1800, 1800, 1800).session;
      s = recordTripleMeasure(s, projectMeasureId(p, 'height_1'), 2600, 2600, 2600).session;
      s = recordTripleMeasure(s, projectMeasureId(p, 'depth_1'), 600, 600, 600).session;
      const plan = document.getElementById('floor-plan-panel');
      const front = document.getElementById('pro-elevations-panel');
      const profile = document.getElementById('review-profile-elevations');
      renderFloorPlanPanel(plan, s, getMeasureSteps(s.surveyScope));
      renderProElevationsPanel(front, s);
      renderProfileElevationsPanel(profile, s);
      const vis = (el) => globalThis.getComputedStyle(el).display;
      return {
        planDisplay: vis(plan),
        frontDisplay: vis(front),
        profileDisplay: vis(profile),
        planHasSvg: Boolean(plan.querySelector('svg')),
        frontHasSvg: Boolean(front.querySelector('svg')),
        profileHasSvg: Boolean(profile.querySelector('svg')),
        planDraw: /<(polygon|path|line)\b/i.test(plan.innerHTML),
        frontDraw: /<(polygon|path|line)\b/i.test(front.innerHTML),
        profileDraw: /<(polygon|path|line)\b/i.test(profile.innerHTML),
      };
    });
    assert.notEqual(report.planDisplay, 'none');
    assert.notEqual(report.frontDisplay, 'none');
    assert.notEqual(report.profileDisplay, 'none');
    assert.equal(report.planHasSvg, true);
    assert.equal(report.frontHasSvg, true);
    assert.equal(report.profileHasSvg, true);
    assert.equal(report.planDraw, true);
    assert.equal(report.frontDraw, true);
    assert.equal(report.profileDraw, true);
    save('review-focused-hosts.log', JSON.stringify(report, null, 2));
  });
});

test('Revisão 390×844: sem overflow, SVG com proporção do viewBox, abas ≥44 px', async () => {
  await withPage(async (page) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(async () => {
      const { createSession, hydrateSession, recordTripleMeasure } =
        await import('/js/domain/session.js');
      const { renderFloorPlanPanel, renderProElevationsPanel, renderProfileElevationsPanel } =
        await import('/js/ui/reviewPanels.js');
      const { getMeasureSteps } = await import('/js/domain/guide.js');
      const { wireReviewGroupNav, setActiveReviewGroup } = await import('/js/ui/reviewGroups.js');
      document.getElementById('panel-intake')?.classList.add('hidden');
      const review = document.getElementById('panel-review');
      review.classList.remove('hidden');
      review.removeAttribute('hidden');
      const panel = document.getElementById('panel-review');
      wireReviewGroupNav(panel);
      setActiveReviewGroup(panel, 'drawings');
      let s = createSession({ profileId: 'essential' });
      s = recordTripleMeasure(s, 'wall_1_length', 4000, 4000, 4000).session;
      s = recordTripleMeasure(s, 'wall_2_length', 3000, 3000, 3000).session;
      s = recordTripleMeasure(s, 'ceiling_center', 2700, 2700, 2700).session;
      s = hydrateSession(s);
      renderFloorPlanPanel(
        document.getElementById('floor-plan-panel'),
        s,
        getMeasureSteps(s.surveyScope)
      );
      renderProElevationsPanel(document.getElementById('pro-elevations-panel'), s);
      renderProfileElevationsPanel(document.getElementById('review-profile-elevations'), s);
    });
    const metrics = await page.evaluate(() => {
      const doc = document.documentElement;
      const tabs = [...document.querySelectorAll('[data-review-group-tab]')].map((el) => {
        const r = el.getBoundingClientRect();
        return { id: el.id, w: r.width, h: r.height, visible: r.width > 0 && r.height > 0 };
      });
      const svgs = [...document.querySelectorAll('#review-group-drawings svg')].map((svg) => {
        const vb = svg.viewBox.baseVal;
        const r = svg.getBoundingClientRect();
        return {
          w: r.width,
          h: r.height,
          vbW: vb.width,
          vbH: vb.height,
          ratio: r.height > 0 ? r.width / r.height : null,
          vbRatio: vb.height > 0 ? vb.width / vb.height : null,
        };
      });
      return {
        scrollWidth: doc.scrollWidth,
        clientWidth: doc.clientWidth,
        tabs,
        svgs,
      };
    });
    assert.ok(
      metrics.scrollWidth <= metrics.clientWidth + 2,
      `overflow ${metrics.scrollWidth} > ${metrics.clientWidth}`
    );
    assert.equal(metrics.tabs.length, 4);
    for (const tab of metrics.tabs) {
      assert.equal(tab.visible, true, tab.id);
      assert.ok(tab.w >= 44 && tab.h >= 44, `${tab.id} ${tab.w}×${tab.h}`);
    }
    assert.ok(metrics.svgs.length >= 1);
    for (const svg of metrics.svgs) {
      assert.ok(svg.ratio != null && svg.vbRatio != null);
      assert.ok(
        Math.abs(svg.ratio - svg.vbRatio) < 0.08,
        `SVG ratio ${svg.ratio} vs viewBox ${svg.vbRatio}`
      );
    }
    await page.screenshot({ path: join(SCRATCH, 'review-mobile.png') });
    save('review-mobile.log', JSON.stringify(metrics, null, 2));
  });
});
