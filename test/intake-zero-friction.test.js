/**
 * X01/X02/X03 — Escopo em duas faixas, glossário e alvos ≥44 px.
 * Source asserts always run; Playwright covers hit targets when Chromium works.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
import { openIntakeAdjustLater } from './helpers/intakeAdjustLater.js';
import { gotoOrigin } from './helpers/uiActions.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'index.html'), 'utf8');
const css = readFileSync(join(root, 'css/styles.css'), 'utf8');

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

describe('Escopo zero-friction (source)', () => {
  it('tem faixa obrigatória, Ajustar depois fechado e CTA único', () => {
    assert.match(html, /id="intake-adjust-later"/);
    assert.match(html, /Obrigatório para medir/);
    assert.match(html, />Ajustar depois</);
    assert.doesNotMatch(html, /id="intake-adjust-later"[^>]*\sopen/);
    const startCount = (html.match(/id="btn-start"/g) || []).length;
    assert.equal(startCount, 1);
    const startIdx = html.indexOf('id="btn-start"');
    const adjustIdx = html.indexOf('id="intake-adjust-later"');
    assert.ok(startIdx > 0 && adjustIdx > startIdx, 'CTA antes de Ajustar depois');
  });

  it('notas do local ficam em Ajustar depois; identidade é #room-name na faixa obrigatória', () => {
    const laterAt = html.indexOf('id="intake-adjust-later"');
    const required = html.slice(0, laterAt);
    const later = html.slice(laterAt);
    assert.match(required, /id="room-name"/);
    assert.doesNotMatch(required, /id="description"/);
    assert.match(later, /id="description"/);
    assert.match(later, /id="surveyor"/);
  });

  it('glossário Obra › Cômodo › Objectivo; coleta geral não diz cômodo no rótulo work', () => {
    assert.match(html, /info-library[\s\S]*Obra › Cômodo › Objectivo/);
    assert.match(html, /info-intake-intro[\s\S]*Obra › Cômodo › Objectivo/);
    assert.doesNotMatch(html, /info-library[\s\S]*Obra\/projeto/);
    assert.doesNotMatch(html, /<label for="new-env-project">Obra \/ projeto</);
    assert.match(html, /Coleta geral do imóvel/);
    assert.match(
      readFileSync(join(root, 'js/app/shell/surveyProjectUi.js'), 'utf8'),
      /Nome desta coleta/
    );
  });

  it('Medir/Pro e × da galeria declaram alvo ≥44 px', () => {
    const mode = css.match(/\.guide-mode-btn\s*\{[^}]+\}/);
    const remove = css.match(/\.wide-photo-remove\s*\{[^}]+\}/);
    assert.ok(mode, '.guide-mode-btn no CSS');
    assert.ok(remove, '.wide-photo-remove no CSS');
    assert.match(mode[0], /min-height:\s*44px/);
    assert.match(remove[0], /min-height:\s*44px/);
    assert.match(remove[0], /min-width:\s*44px/);
  });
});

describe('Escopo zero-friction (390×844)', () => {
  it('alvos ≥44 px, Ajustar depois fechado, rótulo work sem cômodo', async () => {
    const browser = await chromium.launch({ headless: true });
    const server = createAsbuildoServer();
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      await page.addInitScript(() => localStorage.setItem('asbuildo_onboarding_done_v1', '1'));
      await gotoOrigin(page, 'http://127.0.0.1:' + server.address().port);
      assert.equal(await page.locator('#intake-adjust-later').evaluate((el) => el.open), false);
      const library = await page.locator('#info-library').textContent();
      const intro = await page.locator('#info-intake-intro').textContent();
      assert.match(library, /Obra › Cômodo › Objectivo/);
      assert.doesNotMatch(library, /Obra\/projeto/);
      assert.match(intro, /Obra › Cômodo › Objectivo/);
      await page.selectOption('#location-kind', 'work');
      const nameLabel = await page.locator('label[for="room-name"]').textContent();
      assert.doesNotMatch(nameLabel, /cômodo/i);
      await page.fill('#room-name', 'Coleta geral');
      await page.setInputFiles('#photo-input', {
        name: 'room.png',
        mimeType: 'image/png',
        buffer: PNG,
      });
      await page.waitForFunction(() =>
        document.querySelector('#wide-photo-count')?.textContent?.includes('1')
      );
      const removeHit = await page
        .locator('#wide-photo-gallery .wide-photo-remove')
        .first()
        .evaluate((el) => {
          const b = el.getBoundingClientRect();
          return { w: b.width, h: b.height };
        });
      assert.ok(removeHit.h >= 44, `× da galeria ${removeHit.h}px`);
      assert.ok(removeHit.w >= 44, `× da galeria largura ${removeHit.w}px`);
      await openIntakeAdjustLater(page);
      const modeHits = await page.evaluate(() =>
        ['btn-capture-mode-list', 'btn-capture-mode-pro'].map((id) => {
          const b = document.getElementById(id).getBoundingClientRect();
          return { id, h: b.height, w: b.width };
        })
      );
      for (const hit of modeHits) {
        assert.ok(hit.h >= 44, `${hit.id} altura ${hit.h}px`);
      }
    } finally {
      await browser.close();
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
