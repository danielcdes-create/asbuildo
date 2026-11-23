/**
 * Auditoria de fluidez (2026-07-31): trocar de ambiente não limpava
 * lastAiAnalysis/lastAiSuggestedScope nem o botão "Aplicar sugestão" —
 * clicar Aplicar no ambiente NOVO aplicaria a sugestão de IA do ambiente
 * ANTERIOR nele (vazamento entre ambientes, mesma classe do achado já
 * corrigido pro anotador de fotos). Mocka /api/ai/pipeline via page.route
 * — não faz chamada real à xAI.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
import { openIntakeAdjustLater } from './helpers/intakeAdjustLater.js';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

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

describe('Vazamento de sugestão de IA entre ambientes — correção pós-auditoria 2026-07-31 (Playwright)', () => {
  let browser;
  let server;
  let origin;

  before(async () => {
    browser = await chromium.launch({ headless: true });
    server = createAsbuildoServer({ sessionToken: 'ai-leak-secret' });
    origin = await listen(server);
  });

  after(async () => {
    await browser?.close();
    await closeServer(server);
  });

  it('sair do ambiente com sugestão de IA pendente reseta o botão "Aplicar sugestão" no ambiente seguinte', async () => {
    const page = await browser.newPage();
    try {
      // Mock local do pipeline de IA — evita chamada real à xAI (custo/rede).
      await page.route('**/api/ai/pipeline', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            clarified: [],
            analysis: {
              summary: 'Cozinha com pia, geladeira e pilar estrutural.',
              confidence: 0.8,
              elements: { pillar: { present: true, count: 1 } },
              omitModules: [],
            },
            suggestedScope: {
              profileId: 'kitchen',
              modules: ['sink', 'fridge', 'pillar'],
            },
          }),
        })
      );
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.fill('#room-name', 'Room A com sugestao de IA');
      await page.setInputFiles('#photo-input', {
        name: 'room.png',
        mimeType: 'image/png',
        buffer: PNG,
      });
      await page.waitForFunction(() =>
        document.querySelector('#wide-photo-count')?.textContent?.includes('1')
      );
      await openIntakeAdjustLater(page);
      await page.click('#ai-scope-panel > summary');
      await page.click('#btn-ai-pipeline');
      await page.locator('dialog.app-modal[open] [data-modal-action="confirm"]').click();
      await page.waitForFunction(
        () => document.getElementById('btn-ai-apply')?.disabled === false,
        { timeout: 5000 }
      );
      const applyReadyBefore = await page.evaluate(() => {
        const btn = document.getElementById('btn-ai-apply');
        return { disabled: btn.disabled, hasSecondary: btn.classList.contains('secondary') };
      });
      assert.equal(applyReadyBefore.disabled, false);
      assert.equal(applyReadyBefore.hasSecondary, false);

      // Sai SEM aplicar a sugestão — cria um ambiente novo (mesmo caminho
      // real: "+ Novo ambiente" → diálogo de nome → renderIntake()).
      const { createNewEnvironment } = await import('./helpers/uiActions.js');
      await createNewEnvironment(page, 'Ambiente seguinte E2E');

      const applyReadyAfter = await page.evaluate(() => {
        const btn = document.getElementById('btn-ai-apply');
        return { disabled: btn.disabled, hasSecondary: btn.classList.contains('secondary') };
      });
      // Ambiente novo: nenhuma sugestão pendente é dele — botão tem que
      // voltar ao estado neutro (desabilitado, cinza), não ficar "pronto"
      // com a sugestão do ambiente anterior. Desabilitado = o usuário
      // sequer consegue clicar (Playwright também recusa), então isso já
      // impede na raiz o cenário de aplicar a sugestão errada.
      assert.equal(applyReadyAfter.disabled, true);
      assert.equal(applyReadyAfter.hasSecondary, true);
    } finally {
      await page.close();
    }
  });
});
