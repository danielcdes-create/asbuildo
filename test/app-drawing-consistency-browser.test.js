import { test } from 'node:test';
import { testScreenshotPath } from './helpers/screenshotPath.js';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

test('ordem da revisão, temas isolados e cotas afastadas em retângulos e L nos dois modos', async () => {
  const server = createAsbuildoServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
    await page.route('**/js/app.js', (route) =>
      route.fulfill({ contentType: 'application/javascript', body: '' })
    );
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    const order = await page.evaluate(() => {
      const before = (a, b) =>
        !!(
          document.getElementById(a).compareDocumentPosition(document.getElementById(b)) &
          window.Node.DOCUMENT_POSITION_FOLLOWING
        );
      return [
        before('free-guide-prerequisites', 'pro-guide-view'),
        before('free-guide-prerequisites', 'free-guide-list'),
        before('trade-completeness', 'planning-zones-panel'),
        before('missing-checklist', 'floor-plan-panel'),
        before('trade-completeness', 'export-mode'),
      ];
    });
    assert.ok(
      order.every(Boolean),
      'preparação e requisitos devem preceder coleta, planejamento e exportação'
    );
    const results = await page.evaluate(async () => {
      const { createSession, recordTripleMeasure } = await import('/js/domain/session.js');
      const { setSurveyQuantity } = await import('/js/domain/sessionScope.js');
      const { buildFloorPlanLayout } = await import('/js/domain/floorPlanLayout.js');
      const { generateFloorPlanSvg, unavailableSvg } = await import('/js/domain/floorPlanView.js');
      const { generateSurveySketchSvg } = await import('/js/domain/surveySketch.js');
      const { drawingColor, drawingTheme } = await import('/js/domain/drawingPalette.js');
      const { buildIllustratedReportHtml } = await import('/js/domain/export.js');
      const { getMeasureSteps } = await import('/js/domain/guide.js');
      const cases = [];
      document.body.innerHTML = '<main id="fixtures" style="width:100%;max-width:390px"></main>';
      for (const [name, lengths] of [
        ['retangulo', [4000, 3000, 4000, 3000]],
        ['L', [5000, 2000, 2000, 2000, 3000, 4000]],
      ]) {
        let s = setSurveyQuantity(createSession({ profileId: 'generic' }), 'wall', lengths.length);
        lengths.forEach((v, i) => {
          s = recordTripleMeasure(s, `wall_${i + 1}_length`, v, v, v).session;
        });
        const layout = buildFloorPlanLayout(s);
        if (!layout.ok) throw Error(layout.reason);
        for (const theme of ['dark', 'sun']) {
          const id = name + '-' + theme;
          document
            .getElementById('fixtures')
            .insertAdjacentHTML(
              'beforeend',
              `<div id="${id}">${generateFloorPlanSvg(layout, [], { theme })}${generateSurveySketchSvg(s.surveyScope, { theme, idPrefix: id })}</div>`
            );
          cases.push({ id, theme });
        }
        const report = buildIllustratedReportHtml(s, getMeasureSteps(s.surveyScope));
        if (
          !report.includes('Legenda de cores dos desenhos') ||
          !report.includes('data-drawing-theme="sun"')
        )
          throw Error('relatório sem legenda/tema de impressão');
      }
      document
        .getElementById('fixtures')
        .insertAdjacentHTML('beforeend', unavailableSvg('Sem medidas', { theme: 'sun' }));
      const rgb = (hex) =>
        'rgb(' + [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ') + ')';
      return cases.map(({ id, theme }) => {
        const root = document.getElementById(id),
          room = root.querySelector('.fp-room');
        const pts = [...room.points].map((p) => ({ x: p.x, y: p.y }));
        const labels = [...root.querySelectorAll('.fp-label')];
        const clear = labels.every((el, i) => {
          const raw = el.getBBox();
          const m = el.transform?.baseVal?.consolidate?.()?.matrix;
          let b = raw;
          if (m) {
            const corners = [
              [raw.x, raw.y],
              [raw.x + raw.width, raw.y],
              [raw.x, raw.y + raw.height],
              [raw.x + raw.width, raw.y + raw.height],
            ].map(([px, py]) => ({
              x: m.a * px + m.c * py + m.e,
              y: m.b * px + m.d * py + m.f,
            }));
            const xs = corners.map((p) => p.x);
            const ys = corners.map((p) => p.y);
            const minX = Math.min(...xs);
            const minY = Math.min(...ys);
            b = {
              x: minX,
              y: minY,
              width: Math.max(...xs) - minX,
              height: Math.max(...ys) - minY,
            };
          }
          const a = pts[i],
            c = pts[(i + 1) % pts.length];
          return Math.abs(a.y - c.y) < 0.1
            ? b.y + b.height < a.y - 2 || b.y > a.y + 2
            : b.x + b.width < a.x - 2 || b.x > a.x + 2;
        });
        const entry = root.querySelector('.sk-entry').getBBox();
        const skPts = [...root.querySelector('.sk-room').points];
        const entryClear = entry.y > Math.max(...skPts.map((p) => p.y)) + 2;
        return {
          id,
          clear: clear && entryClear,
          colors:
            window.getComputedStyle(room).stroke === rgb(drawingColor('wall', theme)) &&
            window.getComputedStyle(root.querySelector('.sk-room')).stroke ===
              rgb(drawingColor('wall', theme)) &&
            window.getComputedStyle(root.querySelector('.fp-bg')).fill ===
              rgb(drawingTheme(theme).bg),
          halo: labels.every((el) => window.getComputedStyle(el).strokeWidth === '5px'),
        };
      });
    });
    for (const r of results) {
      assert.ok(r.clear, r.id + ' cota toca parede');
      assert.ok(r.colors, r.id + ' paleta divergente');
      assert.ok(r.halo, r.id + ' texto sem halo');
    }
    await page.screenshot({
      path: testScreenshotPath('artifacts/consistencia-app-plantas.png'),
      fullPage: true,
    });
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
