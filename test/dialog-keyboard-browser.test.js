import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

describe('Diálogos de criação — teclado e retorno ao fluxo', () => {
  let browser;
  let server;
  let origin;

  before(async () => {
    server = createAsbuildoServer({ sessionToken: 'dialog-keyboard' });
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    origin = `http://127.0.0.1:${address.port}`;
    browser = await chromium.launch({ headless: true });
  });

  after(async () => {
    await browser?.close();
    if (server?.listening) {
      await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
  });

  async function openFixture() {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.route(`${origin}/dialog-fixture`, (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><html><head><style>.hidden { display: none; }</style></head>
          <body style="overflow: auto !important">
            <header><button id="btn-open-home">Início</button></header>
            <main id="app-main"><section id="old-screen"><h2>Ambientes</h2>
              <button id="opener">Nova obra</button></section>
              <section id="new-screen" hidden><h2 id="new-heading">Novo cômodo</h2></section>
            </main>
            <aside id="preserved" inert="preservado" aria-hidden="false">Fundo</aside>
            <div id="project" class="hidden" role="dialog" aria-modal="true" hidden>
              <button id="project-help">Ajuda</button><input id="project-name">
              <button id="disabled" disabled>Indisponível</button>
              <button id="invisible" style="visibility:hidden">Oculto</button>
              <button id="continue">Continuar</button>
            </div>
            <div id="room" class="hidden" role="dialog" aria-modal="true" hidden>
              <input id="room-name"><button id="create">Criar cômodo</button>
            </div>
            <div id="empty" class="hidden" role="dialog" aria-modal="true" hidden>Informação</div>
          </body></html>`,
      })
    );
    await page.goto(`${origin}/dialog-fixture`);
    await page.evaluate(async () => {
      const { createDialogController } = await import('/js/ui/dialogController.js');
      const dialogs = createDialogController(document);
      const project = document.getElementById('project');
      const room = document.getElementById('room');
      let canceled = 0;
      const cancel = (dialog) => {
        canceled += 1;
        document.body.dataset.canceled = String(canceled);
        dialogs.close(dialog);
      };
      document.getElementById('opener').onclick = () =>
        dialogs.show(project, {
          initialFocus: document.getElementById('project-name'),
          onCancel: () => cancel(project),
        });
      document.getElementById('continue').onclick = () => {
        dialogs.close(project);
        dialogs.show(room, {
          initialFocus: document.getElementById('room-name'),
          onCancel: () => cancel(room),
        });
      };
      document.getElementById('create').onclick = () => {
        document.getElementById('old-screen').hidden = true;
        document.getElementById('new-screen').hidden = false;
        dialogs.close(room);
      };
      document.getElementById('btn-open-home').onclick = () =>
        dialogs.show(document.getElementById('empty'));
    });
    return { context, page };
  }

  it('mantém Tab no diálogo, fecha com Escape e restaura foco, inert e overflow existentes', async () => {
    const { context, page } = await openFixture();
    try {
      await page.locator('#opener').click();
      assert.equal(await page.evaluate(() => document.activeElement.id), 'project-name');
      assert.equal(await page.locator('#app-main').evaluate((el) => el.inert), true);
      assert.equal(await page.locator('body').evaluate((el) => el.style.overflow), 'hidden');
      await page.locator('#continue').focus();
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'project-help');
      await page.keyboard.press('Shift+Tab');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'continue');
      await page.keyboard.press('Shift+Tab');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'project-name');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#project').isHidden(), true);
      assert.equal(await page.evaluate(() => document.activeElement.id), 'opener');
      assert.equal(await page.locator('body').getAttribute('data-canceled'), '1');
      assert.equal(await page.locator('#app-main').getAttribute('inert'), null);
      assert.equal(await page.locator('#preserved').getAttribute('inert'), 'preservado');
      assert.equal(await page.locator('#preserved').getAttribute('aria-hidden'), 'false');
      assert.equal(await page.locator('body').evaluate((el) => el.style.overflow), 'auto');
      assert.equal(
        await page.locator('body').evaluate((el) => el.style.getPropertyPriority('overflow')),
        'important'
      );
    } finally {
      await context.close();
    }
  });

  it('obra → cômodo mantém o retorno ao acionador, e a criação foca a tela nova', async () => {
    const { context, page } = await openFixture();
    try {
      await page.locator('#opener').click();
      await page.locator('#continue').click();
      assert.equal(await page.locator('#project').isHidden(), true);
      assert.equal(await page.evaluate(() => document.activeElement.id), 'room-name');
      await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'opener');
      assert.equal(await page.locator('#app-main').getAttribute('inert'), null);

      await page.locator('#opener').click();
      await page.locator('#continue').click();
      await page.locator('#create').click();
      assert.equal(await page.locator('#room').isHidden(), true);
      assert.equal(await page.evaluate(() => document.activeElement.id), 'new-heading');
      assert.equal(await page.locator('#new-heading').getAttribute('tabindex'), '-1');
      await page.locator('#btn-open-home').focus();
      assert.equal(await page.locator('#new-heading').getAttribute('tabindex'), null);
      assert.equal(await page.locator('#preserved').getAttribute('inert'), 'preservado');
    } finally {
      await context.close();
    }
  });

  it('um diálogo sem controles mantém o foco e restaura seu tabindex ao fechar', async () => {
    const { context, page } = await openFixture();
    try {
      await page.locator('#btn-open-home').click();
      assert.equal(await page.evaluate(() => document.activeElement.id), 'empty');
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'empty');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#empty').getAttribute('tabindex'), null);
      assert.equal(await page.evaluate(() => document.activeElement.id), 'btn-open-home');
    } finally {
      await context.close();
    }
  });

  it('onboarding real fecha com Escape e registra a mesma dispensa de Agora não', async () => {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !document.body.hasAttribute('data-app-loading'));
      const dialog = page.locator('#onboarding-dialog');
      if (await dialog.isHidden()) {
        await page.locator('#btn-onboarding-open').click();
      }
      await dialog.waitFor({ state: 'visible' });
      assert.equal(await page.evaluate(() => document.activeElement.id), 'onboarding-unit');
      assert.equal(await page.locator('#app-main').evaluate((el) => el.inert), true);
      await page.locator('#btn-onboarding-start').focus();
      await page.keyboard.press('Tab');
      assert.equal(
        await page
          .locator('#onboarding-dialog .info-tip-btn')
          .evaluate((el) => el === document.activeElement),
        true
      );
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#onboarding-dialog').isHidden(), true);
      assert.equal(await page.locator('#app-main').getAttribute('inert'), null);
      assert.equal(
        await page.evaluate(async () => {
          const { hasOnboardingCompleted } = await import('/js/domain/fieldPrefs.js');
          return hasOnboardingCompleted();
        }),
        true
      );
      assert.equal(
        await page.evaluate(() => document.activeElement.getClientRects().length > 0),
        true
      );
    } finally {
      await context.close();
    }
  });

  it('Voltar no Android fecha o diálogo sem consumir a rota anterior', async () => {
    const context = await browser.newContext({
      serviceWorkers: 'block',
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();
    const androidBackConsumed = () =>
      page.evaluate(
        () => !window.dispatchEvent(new Event('asbuildo:android-back', { cancelable: true }))
      );
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !document.body.hasAttribute('data-app-loading'));
      await page.locator('#btn-onboarding-open').click();
      await page.locator('#onboarding-dialog').waitFor({ state: 'visible' });
      const initialUrl = page.url();
      assert.equal(await androidBackConsumed(), true);
      assert.equal(await page.locator('#onboarding-dialog').isHidden(), true);
      assert.equal(page.url(), initialUrl);

      await page.evaluate(() => {
        const outer = document.createElement('dialog');
        outer.id = 'back-test-outer';
        const inner = document.createElement('dialog');
        inner.id = 'back-test-inner';
        inner.addEventListener('cancel', (event) => event.preventDefault(), { once: true });
        document.body.append(outer, inner);
        outer.showModal();
        inner.showModal();
      });
      assert.equal(await androidBackConsumed(), true);
      assert.equal(await page.locator('#back-test-inner[open]').count(), 1);
      assert.equal(await page.locator('#back-test-outer[open]').count(), 1);
      assert.equal(await androidBackConsumed(), true);
      assert.equal(await page.locator('#back-test-inner[open]').count(), 0);
      assert.equal(await page.locator('#back-test-outer[open]').count(), 1);
      assert.equal(await androidBackConsumed(), true);
      assert.equal(await page.locator('#back-test-outer[open]').count(), 0);

      await page.locator('#btn-open-home').click();
      await page.locator('#btn-new-project').click();
      assert.equal(await page.locator('#new-project-dialog').isVisible(), true);
      const homeUrl = page.url();
      const historyLength = await page.evaluate(() => window.history.length);
      assert.equal(await androidBackConsumed(), true);
      assert.equal(await page.locator('#new-project-dialog').isHidden(), true);
      assert.equal(page.url(), homeUrl);
      assert.equal(await page.evaluate(() => window.history.length), historyLength);
      assert.equal(await androidBackConsumed(), false);
      await page.goBack();
      assert.equal(page.url(), initialUrl);
    } finally {
      await context.close();
    }
  });

  it('uma rota para ambiente indisponível não altera o estágio do ambiente ativo', async () => {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    try {
      await page.goto(`${origin}/#/room/ambiente-inexistente/review/export`, {
        waitUntil: 'domcontentloaded',
      });
      await page.waitForURL(/#\/room\/[^/]+\/scope$/);
      assert.doesNotMatch(page.url(), /ambiente-inexistente/);
      assert.equal(await page.locator('#panel-review').isHidden(), true);
    } finally {
      await context.close();
    }
  });

  it('a renderização inicial preserva uma rota direta para Ajustes', async () => {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    try {
      await page.goto(`${origin}/#/settings`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !document.body.hasAttribute('data-app-loading'));
      assert.equal(new URL(page.url()).hash, '#/settings');
      assert.equal(await page.locator('#panel-settings').isVisible(), true);
    } finally {
      await context.close();
    }
  });

  it('fluxo real limpa obra cancelada, aceita backdrop e mantém foco ao criar no celular', async () => {
    const context = await browser.newContext({
      serviceWorkers: 'block',
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.locator('#btn-open-home').click();
      await page.locator('#btn-new-project').click();
      await page.locator('#new-project-name').fill('Obra cancelada');
      await page.locator('#new-project-name').press('Enter');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'new-env-name');
      await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'btn-new-project');

      await page.locator('#btn-new-environment').click();
      assert.doesNotMatch(await page.locator('#new-env-project').textContent(), /Obra cancelada/);
      await page
        .locator('#new-env-dialog .app-dialog-backdrop')
        .click({ position: { x: 2, y: 2 } });
      assert.equal(await page.locator('#new-env-dialog').isHidden(), true);
      assert.equal(await page.evaluate(() => document.activeElement.id), 'btn-new-environment');

      await page.locator('#btn-new-environment').click();
      await page.locator('#new-env-name').fill('Cozinha teclado');
      await page.locator('#btn-new-env-confirm').click();
      assert.equal(await page.locator('#new-env-dialog').isHidden(), true);
      assert.equal(
        await page.locator('#panel-intake').evaluate((el) => el.contains(document.activeElement)),
        true
      );
      await page.locator('#btn-intake-new-project').click();
      assert.equal(await page.evaluate(() => document.activeElement.id), 'new-project-name');
      await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'btn-intake-new-project');
      assert.equal(await page.locator('#app-main').getAttribute('inert'), null);
    } finally {
      await context.close();
    }
  });

  it('Escape e Cancelar apagam obra sem cômodo e conservam obra que já tem cômodo', async () => {
    const context = await browser.newContext({
      serviceWorkers: 'block',
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.locator('#btn-open-home').click();
      await page.locator('#btn-new-project').click();
      await page.locator('#new-project-name').fill('Casa com cômodo');
      await page.locator('#new-project-name').press('Enter');
      await page.locator('#new-env-name').fill('Cozinha da casa');
      await page.locator('#btn-new-env-confirm').click();
      await page.waitForSelector('#panel-intake:not(.hidden)');

      await page.locator('#btn-open-home').click();
      const houseWork = page.locator('.library-project-group', { hasText: 'Casa com cômodo' });
      await houseWork.locator('.library-card-menu-btn').click();
      await houseWork.locator('.library-add-room-to-project').click();
      assert.equal(await page.evaluate(() => document.activeElement.id), 'new-env-name');
      await page.keyboard.press('Escape');
      await page.locator('#btn-new-environment').click();
      assert.match(await page.locator('#new-env-project').textContent(), /Casa com cômodo/);
      await page.locator('#btn-new-env-cancel').click();

      await page.locator('#btn-new-project').click();
      await page.locator('#new-project-name').fill('Obra pelo botão');
      await page.locator('#new-project-name').press('Enter');
      await page.locator('#btn-new-env-cancel').click();
      await page.locator('#btn-new-environment').click();
      const options = await page.locator('#new-env-project').textContent();
      assert.doesNotMatch(options, /Obra pelo botão/);
      assert.match(options, /Casa com cômodo/);
    } finally {
      await context.close();
    }
  });

  it('Cômodo numa obra vazia já existente não a apaga no Escape nem no Cancelar', async () => {
    const context = await browser.newContext({
      serviceWorkers: 'block',
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.locator('#btn-open-home').click();
      await page.locator('#btn-new-project').click();
      await page.locator('#new-project-name').fill('Obra vazia guardada');
      await page.locator('#new-project-name').press('Enter');
      await page.locator('#new-env-name').fill('Sala temporária');
      await page.locator('#btn-new-env-confirm').click();
      await page.waitForSelector('#panel-intake:not(.hidden)');

      await page.locator('#btn-open-home').click();
      await page
        .locator('.library-card-nav.library-open-work', { hasText: 'Obra vazia guardada' })
        .click();
      const room = page.locator('.library-card', { hasText: 'Sala temporária' });
      await room.locator('.library-card-menu-btn').click();
      await room.locator('.library-del').click();
      await page.locator('dialog.app-modal[open] [data-modal-action="confirm"]').click();
      await page.locator('#btn-home-back').click();

      const kept = page.locator('.library-project-group', { hasText: 'Obra vazia guardada' });
      await kept.locator('.library-card-menu-btn').click();
      await kept.locator('.library-delete-project').waitFor();
      await kept.locator('.library-add-room-to-project').click();
      assert.equal(await page.evaluate(() => document.activeElement.id), 'new-env-name');
      await page.keyboard.press('Escape');
      await page.locator('#btn-new-environment').click();
      assert.match(await page.locator('#new-env-project').textContent(), /Obra vazia guardada/);
      await page.locator('#btn-new-env-cancel').click();

      await kept.locator('.library-card-menu-btn').click();
      await kept.locator('.library-add-room-to-project').click();
      await page.locator('#btn-new-env-cancel').click();
      await page.locator('#btn-new-environment').click();
      assert.match(await page.locator('#new-env-project').textContent(), /Obra vazia guardada/);
      await page.locator('#btn-new-env-cancel').click();
      await kept.locator('.library-card-menu-btn').click();
      assert.equal(await kept.locator('.library-delete-project').count(), 1);
    } finally {
      await context.close();
    }
  });
});
