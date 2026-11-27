/**
 * PLANO-VALIDACAO-CAMPO-A11Y.md §1 — gate automático de campo: viewport de
 * celular real + toque, do intake à revisão, com teclado e ARIA nos pontos
 * críticos. Não substitui a validação humana com leitor de tela (checklist em
 * docs/VALIDACAO-CAMPO-A11Y.md) — trava a regressão do que dá para automatizar.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

/** Galaxy S23 Ultra é o aparelho real de campo; 390×844 é o formato do plano. */
const MOBILE = {
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 3,
  userAgent: devices['Pixel 5'].userAgent,
};

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return `http://127.0.0.1:${address.port}`;
}

async function closeServer(server) {
  if (!server.listening) return;
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

/** “i” de ajuda tem de ser círculo — min-height de fileiras de botão não pode ovalizar. */
async function assertInfoTipsCircular(page, onde) {
  const ovais = await page.evaluate(() =>
    [...document.querySelectorAll('button.info-tip-btn')]
      .filter((el) => {
        if (el.closest('.hidden, [hidden]')) return false;
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return false;
        return Math.abs(r.width - r.height) > 2;
      })
      .map((el) => {
        const r = el.getBoundingClientRect();
        return `${el.getAttribute('aria-controls') || '?'} ${Math.round(r.width)}×${Math.round(r.height)}`;
      })
  );
  assert.deepEqual(ovais, [], `${onde}: botões i ovais: ${ovais.join('; ')}`);
}

/** Nenhum scroll horizontal: em campo, o polegar rola só na vertical. */
async function assertNoHorizontalOverflow(page, onde) {
  const over = await page.evaluate(() => {
    const doc = document.documentElement;
    return {
      scrollWidth: doc.scrollWidth,
      clientWidth: doc.clientWidth,
      culpados: [...document.querySelectorAll('body *')]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.right > doc.clientWidth + 2;
        })
        .slice(0, 5)
        .map((el) => el.tagName + (el.id ? '#' + el.id : '.' + String(el.className).slice(0, 30))),
    };
  });
  assert.ok(
    over.scrollWidth <= over.clientWidth + 2,
    `${onde}: overflow horizontal (${over.scrollWidth} > ${over.clientWidth}) — ${over.culpados.join(', ')}`
  );
}

describe('A11Y/campo — viewport de celular, toque e teclado (Playwright)', () => {
  let browser;
  let server;
  let origin;

  before(async () => {
    browser = await chromium.launch({ headless: true });
    server = createAsbuildoServer({ sessionToken: 'a11y-mobile-secret' });
    origin = await listen(server);
  });

  after(async () => {
    await browser?.close();
    await closeServer(server);
  });

  it('intake → guia → revisão em 390×844: sem overflow horizontal em nenhum estágio', async () => {
    const page = await browser.newPage(MOBILE);
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await assertNoHorizontalOverflow(page, 'intake');
      await assertInfoTipsCircular(page, 'intake');

      await page.fill('#room-name', 'A11Y campo');
      await page.setInputFiles('#photo-input', {
        name: 'room.png',
        mimeType: 'image/png',
        buffer: PNG,
      });
      await page.waitForFunction(() =>
        document.querySelector('#wide-photo-count')?.textContent?.includes('1')
      );
      await page.click('#btn-start');
      await page.waitForSelector('#panel-guide:not(.hidden)', { timeout: 10000 });
      await assertNoHorizontalOverflow(page, 'guia');
      await assertInfoTipsCircular(page, 'guia');

      await page.click('#btn-to-review');
      await page.waitForSelector('#panel-review:not(.hidden)', { timeout: 10000 });
      await assertNoHorizontalOverflow(page, 'revisão');
      await assertInfoTipsCircular(page, 'revisão');

      await page.click('#btn-open-settings');
      await page.waitForSelector('#panel-settings:not(.hidden)', { timeout: 10000 });
      await assertNoHorizontalOverflow(page, 'ajustes');
      await assertInfoTipsCircular(page, 'ajustes');
    } finally {
      await page.close();
    }
  });

  it('formulário de medida: labels ligados, teclado decimal e alvos ≥44 px', async () => {
    const page = await browser.newPage(MOBILE);
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.fill('#room-name', 'A11Y campo');
      await page.setInputFiles('#photo-input', {
        name: 'room.png',
        mimeType: 'image/png',
        buffer: PNG,
      });
      await page.waitForFunction(() =>
        document.querySelector('#wide-photo-count')?.textContent?.includes('1')
      );
      await page.click('#btn-start');
      await page.waitForSelector('#panel-guide:not(.hidden)', { timeout: 10000 });
      await page.click('#pro-btn-add-wall');
      await page.waitForSelector('#r1', { timeout: 10000 });
      assert.equal(await page.isVisible('#r1'), true);

      const campos = await page.evaluate(() =>
        ['r1', 'r2', 'r3'].map((id) => {
          const el = document.getElementById(id);
          const lab = document.querySelector(`label[for="${id}"]`);
          return {
            id,
            temLabel: Boolean(lab?.textContent?.trim()) || Boolean(el?.getAttribute('aria-label')),
            inputmode: el?.getAttribute('inputmode'),
            altura: Math.round(el.getBoundingClientRect().height),
          };
        })
      );
      for (const c of campos) {
        assert.ok(c.temLabel, `${c.id} precisa de label ou aria-label`);
        assert.equal(c.inputmode, 'decimal', `${c.id} deve abrir teclado numérico`);
        assert.ok(c.altura >= 44, `${c.id} com ${c.altura}px (mínimo 44)`);
      }

      // Alvos de toque da barra de ação fixa (o que o polegar usa o tempo todo).
      const barra = await page.evaluate(() =>
        [...document.querySelectorAll('#field-action-bar button')]
          .filter((b) => b.getBoundingClientRect().width > 0)
          .map((b) => ({ id: b.id, h: Math.round(b.getBoundingClientRect().height) }))
      );
      assert.ok(barra.length > 0, 'barra de ação de campo visível no guia');
      for (const b of barra) {
        assert.ok(b.h >= 44, `${b.id} com ${b.h}px (mínimo 44)`);
      }

      // S23/PWA: N/A e Refazer alinhados; o “i” da row não vira oval
      // (min-height 48px da row não pode vencer o círculo).
      const naRow = await page.evaluate(() => {
        const box = (el) => {
          const b = el.getBoundingClientRect();
          return {
            w: Math.round(b.width),
            h: Math.round(b.height),
            top: Math.round(b.top),
          };
        };
        const na = document.getElementById('btn-measure-na');
        const redo = document.getElementById('btn-measure-redo');
        const tip = document.querySelector('.measure-na-row .info-tip-btn');
        return {
          na: na ? box(na) : null,
          redo: redo ? box(redo) : null,
          tip: tip ? box(tip) : null,
        };
      });
      assert.ok(naRow.na && naRow.redo && naRow.tip, 'row N/A + Refazer + i visível');
      assert.ok(
        Math.abs(naRow.na.top - naRow.redo.top) <= 2,
        `N/A e Refazer desalinhados (top ${naRow.na.top} vs ${naRow.redo.top})`
      );
      assert.ok(
        Math.abs(naRow.tip.w - naRow.tip.h) <= 2,
        `i da row N/A oval ${naRow.tip.w}×${naRow.tip.h}`
      );
    } finally {
      await page.close();
    }
  });

  it('progresso do guia é anunciável (role=progressbar com valores) e Escape fecha o info-tip', async () => {
    const page = await browser.newPage(MOBILE);
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.fill('#room-name', 'A11Y campo');
      await page.setInputFiles('#photo-input', {
        name: 'room.png',
        mimeType: 'image/png',
        buffer: PNG,
      });
      await page.waitForFunction(() =>
        document.querySelector('#wide-photo-count')?.textContent?.includes('1')
      );
      await page.click('#btn-start');
      await page.waitForSelector('#panel-guide:not(.hidden)', { timeout: 10000 });
      await page.click('#pro-btn-add-wall');
      await page.waitForSelector('#guide-step-view:not(.hidden)', { timeout: 10000 });

      const prog = await page.evaluate(() => {
        const el = document.querySelector('[role="progressbar"]');
        if (!el) return null;
        return {
          now: el.getAttribute('aria-valuenow'),
          min: el.getAttribute('aria-valuemin'),
          max: el.getAttribute('aria-valuemax'),
        };
      });
      assert.ok(prog, 'guia expõe role=progressbar');
      assert.ok(prog.now != null && prog.max != null, 'progressbar com aria-valuenow/max');

      // Info-tip: abre por toque e fecha por Escape (mão única, sem mouse).
      const tip = page.locator('#panel-guide .info-tip-btn:visible').first();
      await tip.click();
      const alvo = await tip.getAttribute('aria-controls');
      await page.waitForFunction(
        (id) => !document.getElementById(id)?.classList.contains('hidden'),
        alvo
      );
      await page.keyboard.press('Escape');
      await page.waitForFunction(
        (id) => document.getElementById(id)?.classList.contains('hidden'),
        alvo
      );
    } finally {
      await page.close();
    }
  });

  it('tabela de medidas da revisão rola dentro do próprio container, não empurra a página', async () => {
    const page = await browser.newPage(MOBILE);
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.fill('#room-name', 'A11Y campo revisão');
      await page.setInputFiles('#photo-input', {
        name: 'room.png',
        mimeType: 'image/png',
        buffer: PNG,
      });
      await page.waitForFunction(() =>
        document.querySelector('#wide-photo-count')?.textContent?.includes('1')
      );
      await page.click('#btn-start');
      await page.waitForSelector('#panel-guide:not(.hidden)', { timeout: 10000 });
      await page.click('#btn-to-review');
      await page.waitForSelector('#panel-review:not(.hidden)', { timeout: 10000 });

      const wrap = await page.evaluate(() => {
        const t = document.querySelector('#panel-review table');
        if (!t) return null;
        const box = t.closest('.table-wrap') || t.parentElement;
        const cs = box ? window.getComputedStyle(box) : null;
        return { temWrap: Boolean(box), overflowX: cs?.overflowX };
      });
      assert.ok(wrap?.temWrap, 'tabela dentro de um container');
      assert.ok(
        ['auto', 'scroll'].includes(wrap.overflowX),
        `container da tabela deve rolar sozinho (overflow-x: ${wrap.overflowX})`
      );
      await assertNoHorizontalOverflow(page, 'revisão com tabela');
    } finally {
      await page.close();
    }
  });

  it('interferências futuras são pílulas de múltipla escolha com alvo ≥44 px', async () => {
    const page = await browser.newPage(MOBILE);
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => {
        const later = document.getElementById('intake-adjust-later');
        if (later) later.open = true;
        const panel = document.getElementById('survey-document-panel');
        if (panel) panel.open = true;
      });
      const chips = page.locator('#pending-finish-chips .filter-chip');
      assert.equal(await chips.count(), 5);
      const layout = await page.evaluate(() => {
        const grid = document.getElementById('pending-finish-chips');
        const cs = window.getComputedStyle(grid);
        return {
          direction: cs.flexDirection,
          wrap: cs.flexWrap,
          heights: [...grid.querySelectorAll('.filter-chip')].map((el) =>
            Math.round(el.getBoundingClientRect().height)
          ),
        };
      });
      assert.equal(layout.direction, 'row');
      assert.equal(layout.wrap, 'wrap');
      for (const height of layout.heights) {
        assert.ok(height >= 44, `pílula com ${height}px`);
      }
      await chips.nth(0).click();
      await chips.nth(2).click();
      assert.equal(await page.locator('#pending-finish-floor_finish').isChecked(), true);
      assert.equal(await page.locator('#pending-finish-electrical').isChecked(), true);
      assert.equal(await page.locator('#pending-finish-stone').isChecked(), false);
      await assertNoHorizontalOverflow(page, 'pílulas do escopo');
    } finally {
      await page.close();
    }
  });

  it('ilustração da etapa usa a largura do card (não fica espremida à esquerda)', async () => {
    const page = await browser.newPage(MOBILE);
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.fill('#room-name', 'A11Y ilustração');
      await page.setInputFiles('#photo-input', {
        name: 'room.png',
        mimeType: 'image/png',
        buffer: PNG,
      });
      await page.waitForFunction(() =>
        document.querySelector('#wide-photo-count')?.textContent?.includes('1')
      );
      await page.click('#btn-start');
      await page.waitForSelector('#panel-guide:not(.hidden)', { timeout: 10000 });
      await page.locator('.free-guide-add').evaluate((el) => {
        el.open = true;
      });
      await page.locator('.free-guide-add-row[data-count-key="pillar"]').click();
      await page.waitForSelector('#guide-step-view:not(.hidden)');
      assert.equal(await page.locator('.measurement-diagram').count(), 0);
      await page.click('#btn-step-info');
      await page.waitForSelector('#info-step-didactic .measurement-diagram');
      const geo = await page.evaluate(() => {
        const wrap = document.querySelector('.measurement-illustration');
        const img = document.querySelector('.measurement-diagram');
        const wr = wrap.getBoundingClientRect();
        const ir = img.getBoundingClientRect();
        return {
          wrapW: wr.width,
          imgW: ir.width,
          imgH: ir.height,
          collecting: document.getElementById('panel-guide')?.classList.contains('is-collecting'),
        };
      });
      assert.ok(geo.imgW > 200, `ilustração estreita demais (${Math.round(geo.imgW)}px)`);
      assert.ok(
        geo.imgW / geo.wrapW >= 0.85,
        `ilustração ${Math.round(geo.imgW)}px vs card ${Math.round(geo.wrapW)}px`
      );
      assert.ok(geo.imgH >= 100, `ilustração baixa demais (${Math.round(geo.imgH)}px)`);
    } finally {
      await page.close();
    }
  });
});
