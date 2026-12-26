import { test } from 'node:test';
import { testScreenshotPath } from './helpers/screenshotPath.js';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

test('cores por categoria coincidem na planta, elevação e contatos de piso/teto', async () => {
  const server = createAsbuildoServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 760, height: 1000 } });
    await page.route('**/js/app.js', (route) =>
      route.fulfill({ contentType: 'application/javascript', body: '' })
    );
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    for (const theme of ['dark', 'sun']) {
      const checks = await page.evaluate(async (theme) => {
        const { createSession, recordTripleMeasure } = await import('/js/domain/session.js');
        const { addProWall, addProOpening, toggleProWallDetail, walkProSequence } =
          await import('/js/domain/proSequence.js');
        const { buildSpatialElements } = await import('/js/domain/spatialElements.js');
        const { generateProFloorPlanSvg } = await import('/js/domain/proPlanView.js');
        const { generateProWallElevationSvg } = await import('/js/domain/proElevationView.js');
        const { surfaceContactsSvg } = await import('/js/ui/spatialElementsView.js');
        const { drawingColor } = await import('/js/domain/drawingPalette.js');
        const { drawingLegendHtml } = await import('/js/ui/drawingLegend.js');
        const { installBrowserFieldEffectsAdapter } =
          await import('/js/app/adapters/fieldEffectsAdapter.js');
        installBrowserFieldEffectsAdapter();
        let s = createSession({ profileId: 'generic' });
        const measure = (id, v) => {
          s = recordTripleMeasure(s, id, v, v, v).session;
        };
        for (const mm of [4000, 3000, 4000, 3000]) {
          const a = addProWall(s);
          s = a.session;
          measure(a.item.lengthMeasureId, mm);
        }
        measure('pro_ceiling_height_default', 2700);
        for (const [type, values] of [
          ['door', { offset: 100, width: 800, height: 2100 }],
          ['window', { offset: 1800, width: 900, sill_height: 900, opening_height: 1100 }],
          ['outlet', { x: 3200, y: 300, z: 0 }],
          ['water_point', { x: 3500, y: 600, z: 0 }],
        ]) {
          const a = addProOpening(s, type, 'prow_1');
          s = a.session;
          for (const [key, v] of Object.entries(values))
            measure(
              key === 'offset'
                ? a.item.offsetMeasureId
                : a.item.position3d?.[key]?.measureId || a.item.dimMeasureIds[key],
              v
            );
        }
        for (const [detail, values] of [
          ['baseboard', { start: 0, end: 4000, height: 100, thickness: 20 }],
          ['ceilingDrop', { start: 0, end: 4000, depth: 200, projection: 400 }],
        ]) {
          s = toggleProWallDetail(s, 'prow_1', detail, true);
          const d = s.proSequence[0][detail];
          for (const [key, v] of Object.entries(values)) measure(d[key + 'MeasureId'], v);
        }
        const walk = walkProSequence(s),
          spatial = buildSpatialElements(s);
        document.body.classList.toggle('sun-mode', theme === 'sun');
        document.body.innerHTML =
          '<main style="max-width:740px;margin:0 auto"><h2>Cores dos desenhos</h2>' +
          drawingLegendHtml() +
          '<div id="plan">' +
          generateProFloorPlanSvg(walk, { width: 720, height: 400, theme, spatial }) +
          '</div><div id="elevation">' +
          generateProWallElevationSvg(s, s.proSequence[0], walk, {
            width: 720,
            height: 350,
            theme,
            includeLegend: false,
          }) +
          '</div><div style="display:flex"><div id="floor">' +
          surfaceContactsSvg({ session: s, walk, spatial }, 'floor') +
          '</div><div id="ceiling">' +
          surfaceContactsSvg({ session: s, walk, spatial }, 'ceiling') +
          '</div></div></main>';
        document.querySelector('details').open = true;
        const svg = (id) => document.getElementById(id).innerHTML;
        const results = [];
        for (const type of ['door', 'window', 'outlet', 'water_point', 'baseboard', 'ceiling']) {
          results.push([
            type,
            svg('plan').includes(drawingColor(type, theme)),
            svg('elevation').includes(drawingColor(type, theme)),
          ]);
        }
        results.push([
          'floor-baseboard',
          svg('floor').includes(drawingColor('baseboard', theme)),
          true,
        ]);
        results.push([
          'ceiling-gypsum',
          svg('ceiling').includes(drawingColor('ceiling', theme)),
          true,
        ]);
        return results;
      }, theme);
      assert.ok(
        checks.every((c) => c[1] && c[2]),
        JSON.stringify(checks)
      );
      await page.screenshot({
        path: testScreenshotPath(`artifacts/paleta-desenhos-${theme}.png`),
        fullPage: true,
      });
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
