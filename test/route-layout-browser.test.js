import { test } from 'node:test';
import { testScreenshotPath } from './helpers/screenshotPath.js';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

test('percurso completo: catálogo e etapas profissionais em celular e desktop', async () => {
  const server = createAsbuildoServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/js/app.js', (route) =>
      route.fulfill({ contentType: 'application/javascript', body: '' })
    );
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.evaluate(async () => {
      const { GUIDE_STEPS } = await import('/js/domain/guide.js');
      const { createSession, recordTripleMeasure } = await import('/js/domain/session.js');
      const {
        addProWall,
        addProOpening,
        toggleProWallDetail,
        PRO_OPENING_TYPE_IDS,
        stepsFromProSequence,
      } = await import('/js/domain/proSequence.js');
      const { createSinkAssembly, configureSinkComponent, SINK_COMPONENT_TYPES } =
        await import('/js/domain/sinkAssembly.js');
      const { renderGuideStage } = await import('/js/ui/guideView.js');
      const { wireInfoTips } = await import('/js/ui/infoTips.js');
      let pro = addProWall(createSession({ profileId: 'generic' })).session;
      for (const detail of ['height', 'ceilingDrop', 'baseboard', 'plumb'])
        pro = toggleProWallDetail(pro, 'prow_1', detail, true);
      for (const type of PRO_OPENING_TYPE_IDS) pro = addProOpening(pro, type, 'prow_1').session;
      pro.proSequence = pro.proSequence.map((item) => {
        if (item.typeId !== 'sink') return item;
        let assembly = createSinkAssembly(item.id);
        for (const spec of SINK_COMPONENT_TYPES)
          assembly = configureSinkComponent(assembly, spec.kind, 'present');
        return { ...item, sinkAssembly: assembly };
      });
      pro.guideViewMode = 'pro';
      const normal = createSession({ profileId: 'generic' });
      const entries = [
        ...['pro'].flatMap((mode) => GUIDE_STEPS.map((step) => ({ mode, step, session: normal }))),
        ...stepsFromProSequence(pro).map((step) => ({ mode: 'pro', step, session: pro })),
      ];
      const $ = (id) => document.getElementById(id);
      const noop = () => {};
      $('panel-intake').classList.add('hidden');
      $('panel-intake').setAttribute('hidden', '');
      $('panel-guide').classList.remove('hidden');
      $('panel-guide').removeAttribute('hidden');
      $('guide-step-view').classList.remove('hidden');
      $('guide-step-view').removeAttribute('hidden');
      wireInfoTips(document);
      window.routeAudit = {
        entries,
        render(index, measured = false) {
          const { mode, step, session: original } = entries[index];
          let session = {
            ...original,
            guideViewMode: mode,
            stage: 'guided_measure',
            currentStepId: step.id,
          };
          if (measured && step.kind === 'measure')
            session = recordTripleMeasure(session, step.id, 250, 250, 250).session;
          renderGuideStage({
            $,
            session,
            stepIndex: 0,
            setStepIndex: noop,
            fmt: (mm) => (mm == null ? '—' : mm + ' mm'),
            escapeHtml: (str) =>
              String(str).replace(
                /[&<>"']/g,
                (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
              ),
            displayReadingInWorkUnit: (v) => (v == null ? '' : String(v)),
            steps: () => [step],
            measureSteps: () => (step.kind === 'measure' ? [step] : []),
            measureProgress: () => ({ done: measured ? 1 : 0, total: 1 }),
            ensureSettings: noop,
            ensureScope: noop,
            persist: noop,
            persistCurrentStepFromIndex: noop,
            setStageVisibility: noop,
            renderFinalBox: noop,
            renderStepAttachments: noop,
            renderSessionPhotoStrips: noop,
            renderSurveySketch: noop,
            clampCurrentStepId: (s) => s,
            setCurrentStepId: (s, id) => ({ ...s, currentStepId: id }),
            canContinueSurvey: () => true,
            displayMeasureTitle: (s) => s.title,
            hideStepNav: true,
          });
        },
      };
    });
    const report = [];
    for (const width of [390, 1100]) {
      await page.setViewportSize({ width, height: 844 });
      report.push(
        ...(await page.evaluate(() => {
          const findings = [];
          const visible = (el) => !!el && el.getClientRects().length > 0;
          for (let i = 0; i < window.routeAudit.entries.length; i++) {
            const { step, mode } = window.routeAudit.entries[i];
            for (const measured of [false, true]) {
              window.routeAudit.render(i, measured);
              const issues = [];
              if (document.getElementById('step-title').textContent !== step.title)
                issues.push('title');
              if (visible(document.getElementById('info-step-didactic'))) issues.push('help-open');
              if (step.kind === 'measure') {
                for (const id of ['r1', 'r2', 'r3']) {
                  const el = document.getElementById(id);
                  if (!visible(el) || el.getBoundingClientRect().height < 44) issues.push(id);
                  if (measured && el.value !== '250') issues.push(id + '-value');
                }
                if (!visible(document.getElementById('btn-field-confirm')))
                  issues.push('confirm-hidden');
                if (document.querySelector('#measure-origin-reference details[open]'))
                  issues.push('reference-open');
              }
              if (document.documentElement.scrollWidth > window.innerWidth) issues.push('overflow');
              findings.push({ id: step.id, mode, width: window.innerWidth, measured, issues });
            }
          }
          return findings;
        }))
      );
    }
    if (process.env.ASBUILDO_UPDATE_SCREENSHOTS === '1') {
      writeFileSync('artifacts/revisao-percurso-etapas.json', JSON.stringify(report, null, 2));
    }
    const failures = report.filter((r) => r.issues.length);
    assert.deepEqual(failures, []);
    await page.setViewportSize({ width: 390, height: 844 });
    for (const [label, fragment] of [
      ['janela', 'pro_window_1'],
      ['piso', 'floor_level_1'],
      ['tomada', 'pro_outlet_1_position_x'],
      ['pia', '_sink_stone_1_width'],
    ]) {
      const found = await page.evaluate((fragment) => {
        const index = window.routeAudit.entries.findIndex((e) => e.step.id.includes(fragment));
        if (index < 0) return false;
        window.routeAudit.render(index);
        document.getElementById('measure-form').scrollIntoView({ block: 'start' });
        return true;
      }, fragment);
      assert.equal(found, true, `fragmento de percurso ausente: ${label} (${fragment})`);
      await page.screenshot({
        path: testScreenshotPath(`artifacts/percurso-${label}-mobile.png`),
      });
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
