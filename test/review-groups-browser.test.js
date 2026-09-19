/**
 * Gating da Revisão reorganizada: grupos navegáveis, vocabulário, desenhos
 * nos três modos. Sobe o dev-server real e o index.html enviado.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

const SCRATCH =
  process.env.ASBUILDO_REVIEW_SCRATCH ||
  'C:\\Users\\danie\\AppData\\Local\\Temp\\grok-goal-ac30c621e57d\\implementer';

function save(name, text) {
  try {
    mkdirSync(SCRATCH, { recursive: true });
    writeFileSync(`${SCRATCH}/${name}`, text, 'utf8');
  } catch {
    /* scratch is best-effort evidence */
  }
}

async function withPage(run) {
  const server = createAsbuildoServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.evaluate(() => {
      document.getElementById('onboarding-dialog')?.classList.add('hidden');
      document.getElementById('onboarding-dialog')?.setAttribute('hidden', '');
      document.body?.removeAttribute('inert');
    });
    await run(page, browser);
  } catch (err) {
    if (/Executable doesn't exist|browserType\.launch|EPERM/i.test(String(err))) {
      save('playwright-unavailable.log', String(err?.stack || err));
    }
    throw err;
  } finally {
    if (browser) await browser.close();
    await new Promise((resolve) => server.close(resolve));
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

test('planta + frontal + perfil nos três modos; Guiado sem âncora não finge hospedagem', async () => {
  await withPage(async (page) => {
    const report = await page.evaluate(async () => {
      const { createSession, recordTripleMeasure } = await import('/js/domain/session.js');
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

      const wizard = createSession({ profileId: 'essential' });
      wizard.guideViewMode = 'wizard';
      const wizardEmpty = paint(wizard);

      let list = createSession({ profileId: 'essential' });
      list.guideViewMode = 'list';
      list = recordTripleMeasure(list, 'wall_1_length', 4000, 4000, 4000).session;
      list = recordTripleMeasure(list, 'ceiling_center', 2700, 2700, 2700).session;
      const listPainted = paint(list);

      let pro = createSession({ profileId: 'essential' });
      pro.guideViewMode = 'pro';
      const wall = addProWall(pro);
      pro = recordTripleMeasure(wall.session, wall.item.lengthMeasureId, 3200, 3200, 3200).session;
      pro = recordTripleMeasure(pro, 'pro_ceiling_height_default', 2600, 2600, 2600).session;
      const proPainted = paint(pro);

      return { wizardEmpty, listPainted, proPainted };
    });

    for (const mode of ['wizardEmpty', 'listPainted', 'proPainted']) {
      const r = report[mode];
      assert.equal(r.planExists, true, mode);
      assert.equal(r.frontExists, true, mode);
      assert.equal(r.profileExists, true, mode);
      assert.equal(r.frontHidden, false, mode);
      assert.equal(r.profileHidden, false, mode);
      assert.notEqual(r.frontDisplay, 'none', mode);
      assert.notEqual(r.profileDisplay, 'none', mode);
    }
    assert.match(report.wizardEmpty.profileHtml, /não é amarrado à parede|âncora do vão/);
    assert.equal(report.wizardEmpty.fakeOpening, false);
    assert.match(report.listPainted.frontHtml, /data-catalog-front|polygon/i);
    assert.equal(report.listPainted.fakeOpening, false);
    assert.match(report.proPainted.frontHtml, /<polygon/);
    assert.match(report.proPainted.profileHtml, /perfil/i);
    save('review-drawings-modes.log', JSON.stringify(report, null, 2));
  });
});

test('títulos visíveis da Revisão não dizem Zona de projeto nem Setor espacial', async () => {
  await withPage(async (page) => {
    const texts = await page.evaluate(async () => {
      const { applyChromeI18n } = await import('/js/domain/i18n.js');
      const { renderPlanningZonesPanel, emptyPlanningZoneDraft } = await import(
        '/js/ui/planningZonesView.js'
      );
      const { renderSpatialLayoutPanel } = await import('/js/ui/spatialLayoutView.js');
      const { createSession } = await import('/js/domain/session.js');
      document.getElementById('panel-review')?.classList.remove('hidden');
      const { wireReviewGroupNav, setActiveReviewGroup } = await import('/js/ui/reviewGroups.js');
      const panel = document.getElementById('panel-review');
      wireReviewGroupNav(panel);
      setActiveReviewGroup(panel, 'drawings');
      applyChromeI18n(panel, 'pt-BR');
      const session = createSession({ profileId: 'generic' });
      session.guideViewMode = 'pro';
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
      panel.querySelectorAll('h2, h3, strong, [data-review-group-tab], .help-rule, legend, label').forEach(
        (el) => {
          if (el.closest('[hidden]')) return;
          const t = (el.textContent || '').trim();
          if (t) visible.push(t);
        }
      );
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
