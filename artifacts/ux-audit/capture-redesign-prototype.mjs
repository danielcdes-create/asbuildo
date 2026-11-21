/**
 * Captura os wireframes/protótipos navegáveis da Proposta de Redesenho (Fase 5)
 * em Desktop (1440x900) e Mobile (390x844) a partir de `redesign-prototype.html`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const protoUrl = pathToFileURL(path.join(__dirname, 'redesign-prototype.html')).href;
const outDir = path.join(__dirname, 'screenshots', '07-redesign-proposal');

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  try {
    for (const vp of [
      { key: 'desktop', width: 1440, height: 900 },
      { key: 'mobile', width: 390, height: 844 },
    ]) {
      const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
      await page.goto(protoUrl);
      await page.evaluate(() => document.body.classList.add('screenshot-mode'));
      for (const screen of ['home', 'intake', 'measure', 'review']) {
        await page.evaluate((s) => window.showScreen(s), screen);
        await page.waitForTimeout(80);
        await page.screenshot({
          path: path.join(outDir, `proposal-${screen}__redesign__${vp.key}.png`),
          fullPage: true,
        });
      }
      await page.close();
    }
    console.log('[ux-audit] Captured 8 redesign prototype screenshots in screenshots/07-redesign-proposal/');
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
