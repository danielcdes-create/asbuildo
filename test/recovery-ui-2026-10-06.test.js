import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { chromium } from 'playwright';
import {
  startRecoveryUiServer,
  openRecoveryUiPage,
  seedRecoveryUiSession,
  settleRecoveryUi,
  openRecoveryAiDiff,
  recoveryUiPillarState,
} from './helpers/recoveryUi20261006.js';

describe(
  'Auditoria UI-01–UI-07 e DG08: contratos de recuperação corretos',
  { timeout: 240000 },
  () => {
    let browser;
    let server;
    before(async () => {
      server = await startRecoveryUiServer();
      browser = await chromium.launch({ headless: true });
    });
    after(async () => {
      try {
        await browser?.close();
      } finally {
        await server?.close();
      }
    });

    async function scenario(run, width = 390) {
      const fixture = await openRecoveryUiPage(browser, server.origin, width);
      try {
        await seedRecoveryUiSession(fixture.page);
        await run(fixture);
      } finally {
        await fixture.context.close();
      }
    }

    it('UI-01 positivo: sugestão só é consumida depois de memória e biblioteca convergirem', () =>
      scenario(async ({ page, errors }) => {
        await openRecoveryAiDiff(page);
        const beforeState = await recoveryUiPillarState(page);
        await page.click('#btn-ai-diff-apply');
        const afterState = await recoveryUiPillarState(page);
        assert.equal(afterState.memory, beforeState.memory + 1);
        assert.equal(afterState.persisted, afterState.memory);
        assert.equal(afterState.success, true);
        assert.equal(afterState.suggestionConsumed, true);
        assert.deepEqual(errors, []);
      }));

    it('UI-01 quota: falha de persistência mantém memória, biblioteca e sugestão recuperáveis', () =>
      scenario(async ({ page, errors }) => {
        await openRecoveryAiDiff(page);
        const beforeState = await recoveryUiPillarState(page);
        await page.evaluate(() => {
          const native = window.Storage.prototype.setItem;
          window.Storage.prototype.setItem = function (key, value) {
            if (this === localStorage)
              throw new window.DOMException('Synthetic storage quota', 'QuotaExceededError');
            return native.call(this, key, value);
          };
        });
        await page.click('#btn-ai-diff-apply');
        const state = await recoveryUiPillarState(page);
        assert.deepEqual(
          { memory: state.memory, persisted: state.persisted },
          { memory: beforeState.memory, persisted: beforeState.persisted },
          'UI-01: a sugestão não pode ficar aplicada apenas em memória após falha de ACK'
        );
        assert.equal(state.success, false, 'UI-01: uma falha não pode ser anunciada como sucesso');
        assert.equal(state.suggestionConsumed, false, 'UI-01: conservar a proposta para retry');
        assert.deepEqual(errors, []);
      }));

    it('UI-02 seleção concorrente: a última foto escolhida vence a leitura antiga atrasada', () =>
      scenario(async ({ page, errors }) => {
        const files = await page.evaluate(async () => {
          const { openAssistedReplacement } = await import('/js/ui/photoManagementDialog.js');
          const { ctx, ui } = window.recoveryUi;
          const session = ctx.store.getState().session;
          window.recoveryReplacement = { saved: false, reads: [], decodeJobs: [] };
          openAssistedReplacement({
            photo: session.widePhotos[0],
            getSession: () => ctx.store.getState().session,
            writerId: 'synthetic-recovery-ui',
            saveSession: async (next) => {
              ctx.store.setState({ session: next });
              return ui.persist();
            },
            onDone: () => {
              window.recoveryReplacement.saved = true;
            },
          });
          const nativeDecode = window.HTMLImageElement.prototype.decode;
          window.HTMLImageElement.prototype.decode = function () {
            const job = nativeDecode.call(this);
            window.recoveryReplacement.decodeJobs.push(job);
            return job;
          };
          const nativeRead = FileReader.prototype.readAsDataURL;
          FileReader.prototype.readAsDataURL = function (file) {
            if (file.name !== 'slow-a.png') return nativeRead.call(this, file);
            const onLoad = this.onload;
            this.onload = async (event) => {
              try {
                await onLoad.call(this, event);
              } finally {
                window.recoveryReplacement.oldReadFinished = true;
              }
            };
            window.recoveryReplacement.releaseOldRead = () => nativeRead.call(this, file);
          };
          const png = (width, height, color) => {
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const paint = canvas.getContext('2d');
            paint.fillStyle = color;
            paint.fillRect(0, 0, width, height);
            return canvas.toDataURL().split(',')[1];
          };
          return { a: png(31, 29, 'red'), b: png(43, 37, 'blue') };
        });
        const input = page.locator('.photo-management-dialog input[type=file]');
        await input.setInputFiles({
          name: 'slow-a.png',
          mimeType: 'image/png',
          buffer: Buffer.from(files.a, 'base64'),
        });
        await page.waitForFunction(() => window.recoveryReplacement.releaseOldRead);
        await input.setInputFiles({
          name: 'fast-b.png',
          mimeType: 'image/png',
          buffer: Buffer.from(files.b, 'base64'),
        });
        await page.waitForFunction(
          () =>
            document.querySelector('.replacement-preview img:last-child')?.naturalWidth === 43 &&
            ![...document.querySelectorAll('.photo-management-dialog button')].find((button) =>
              button.textContent.startsWith('Confirmar substituta')
            )?.disabled
        );
        await page.evaluate(() => window.recoveryReplacement.releaseOldRead());
        await page.waitForFunction(() => window.recoveryReplacement.oldReadFinished);
        await page.evaluate(async () => {
          let completed = 0;
          const jobs = window.recoveryReplacement.decodeJobs;
          while (completed < jobs.length) {
            const pending = jobs.slice(completed);
            completed = jobs.length;
            await Promise.all(pending);
            await Promise.resolve();
          }
        });
        await settleRecoveryUi(page);
        await page
          .getByRole('button', { name: 'Confirmar substituta e preservar original' })
          .click();
        await page.waitForFunction(() => window.recoveryReplacement.saved);
        const saved = await page.evaluate(() => {
          const photos = window.recoveryUi.ctx.store.getState().session.widePhotos;
          return photos
            .filter((photo) => photo.id !== 'photo_recovery_synthetic')
            .map((photo) => photo.fileName);
        });
        assert.deepEqual(saved, ['fast-b.png'], 'UI-02: não salvar a seleção A substituída por B');
        assert.deepEqual(errors, []);
      }));

    it('UI-03 editor: trocar sessão durante save encerra o modal sem bloquear o novo cômodo', () =>
      scenario(async ({ page, errors }) => {
        await page.evaluate(async () => {
          const { openPhotoOverlayEditor } = await import('/js/ui/photoOverlayEditor.js');
          const { ctx } = window.recoveryUi;
          const session = ctx.store.getState().session;
          window.recoveryOverlay = {};
          const editor = await openPhotoOverlayEditor({
            imageId: session.widePhotos[0].id,
            src: session.widePhotos[0].dataUrl,
            getSession: () => ctx.store.getState().session,
            writerId: 'synthetic-recovery-ui',
            saveSession: () =>
              new Promise((resolve) => {
                window.recoveryOverlay.releaseSave = () => resolve({ ok: true });
              }),
          });
          ctx.store.subscribe(() => editor.refresh());
        });
        await page.getByRole('button', { name: 'Rotacionar 90°', exact: true }).click();
        await page.waitForFunction(() => window.recoveryOverlay.releaseSave);
        await page.evaluate(async () => {
          const { createSession } = await import('/js/domain/session.js');
          const session = createSession();
          session.roomName = 'Outra sessão sintética';
          window.recoveryUi.ctx.store.setState({ session });
          window.recoveryOverlay.releaseSave();
        });
        await settleRecoveryUi(page);
        assert.equal(
          await page.locator('.photo-overlay-editor[open]').count(),
          0,
          'UI-03: uma sessão invalidada não pode deixar o editor modal aberto e desabilitado'
        );
        assert.deepEqual(errors, [], 'UI-03: ACK tardio não pode renderizar contra a nova sessão');
      }));

    it('UI-04 BLE: pausar a conexão pendente impede escuta e preenchimento tardios', () =>
      scenario(async ({ page, errors }) => {
        await page.evaluate(() => {
          const { ctx, ui } = window.recoveryUi;
          const laser = ctx.laser;
          window.recoveryBle = { connections: 0, subscriptions: 0 };
          laser.isAvailable = () => true;
          laser.isConnected = () => false;
          laser.resolveCredentials = () =>
            new Promise((resolve) => {
              window.recoveryBle.releaseCredentials = () =>
                resolve({ uuid: 'synthetic', localKey: 'synthetic', deviceId: 'synthetic' });
            });
          laser.connect = async () => {
            window.recoveryBle.connections++;
          };
          laser.subscribeMeasures = (callback) => {
            window.recoveryBle.callback = callback;
            window.recoveryBle.subscriptions++;
            return () => {
              window.recoveryBle.subscriptions--;
            };
          };
          const opened = ui.openGuideAtStepId('pro_ceiling_height_default');
          if (!opened?.ok) throw new Error('UI-04: o pé-direito padrão não abriu o formulário');
        });
        await page.click('#btn-laser-reading');
        await page.waitForFunction(() => window.recoveryBle.releaseCredentials);
        await page.click('#btn-laser-reading');
        assert.equal(
          await page.locator('#btn-laser-reading').getAttribute('aria-pressed'),
          'false'
        );
        await page.evaluate(() => window.recoveryBle.releaseCredentials());
        await settleRecoveryUi(page);
        await page.evaluate(() =>
          window.recoveryBle.callback?.({ ok: true, mm: 1234, trigger: 'unknown' })
        );
        const state = await page.evaluate(() => ({
          subscriptions: window.recoveryBle.subscriptions,
          r1: document.querySelector('#r1').value,
          pressed: document.querySelector('#btn-laser-reading').getAttribute('aria-pressed'),
        }));
        assert.deepEqual(
          state,
          { subscriptions: 0, r1: '', pressed: 'false' },
          'UI-04: pausa deve invalidar a intenção pendente, não apenas o botão'
        );
        assert.deepEqual(errors, []);
      }));

    it('UI-05 Pro vazio: Review não anuncia coleta completa sem qualquer parede ou ponto', () =>
      scenario(async ({ page, errors }) => {
        await page.click('#btn-start');
        await page.waitForSelector('#panel-guide:not(.hidden)');
        await page.click('#badge-review');
        await page.waitForSelector('#panel-review:not(.hidden)');
        const status = await page.locator('#review-pendencies-summary').innerText();
        assert.doesNotMatch(
          status,
          /coleta completa|complete collection|Nenhuma pendência/i,
          'UI-05: vazio não é uma entrega final completa'
        );
        assert.match(
          await page.locator('#missing-checklist-summary').innerText(),
          /nenhum|sem|no measurement/i
        );
        assert.deepEqual(errors, []);
      }));

    it('UI-06 positivo: português mantém o idioma e os rótulos de revisão coerentes', () =>
      scenario(async ({ page, errors }) => {
        await page.evaluate(() => {
          const opened = window.recoveryUi.ui.openGuideAtStepId('pro_ceiling_height_default');
          if (!opened?.ok) throw new Error('UI-06: o pé-direito padrão não abriu o formulário');
        });
        await page.click('#badge-review');
        assert.equal(await page.locator('html').getAttribute('lang'), 'pt-BR');
        assert.equal(await page.getByRole('tab', { name: 'Conferência', exact: true }).count(), 1);
        assert.equal(
          await page.getByRole('heading', { name: 'Pendências', exact: true }).count(),
          1
        );
        await page.click('#btn-open-home');
        await page.locator('.library-card-nav.library-open-work').first().click();
        const card = page.locator('.library-card.active');
        assert.equal(
          await card.locator('.library-open').getAttribute('aria-label'),
          'Abrir projetos de Sala sintética UI'
        );
        assert.equal(await card.locator('.library-open').getAttribute('title'), null);
        await card.locator('.library-card-menu-btn').click();
        assert.match(await card.locator('.library-rename').innerText(), /Editar nome e tipologia/);
        assert.match(await card.locator('.library-del').innerText(), /Excluir cômodo/);
        assert.deepEqual(errors, []);
      }));

    it('UI-06 en-US: não expõe textos de sistema portugueses dentro da revisão inglesa', () =>
      scenario(async ({ page, errors }) => {
        await page.evaluate(() => {
          const opened = window.recoveryUi.ui.openGuideAtStepId('pro_ceiling_height_default');
          if (!opened?.ok) throw new Error('UI-06: o pé-direito padrão não abriu o formulário');
        });
        await page.click('#badge-review');
        await page.click('#btn-open-settings');
        await page.selectOption('#cfg-locale', 'en-US');
        await page.click('#btn-settings-back');
        assert.equal(await page.locator('html').getAttribute('lang'), 'en-US');
        assert.equal(await page.getByRole('tab', { name: 'Check', exact: true }).count(), 1);
        const systemText = await page.locator('#panel-review').innerText();
        assert.doesNotMatch(
          systemText,
          /Descrição:|Pendências|Nenhuma pendência|Faltam \d|Responsável vazio|Nova versão do levantamento/,
          'UI-06: o contrato en-US precisa incluir estados e instruções de sistema'
        );
        await page.click('#btn-open-home');
        await page.locator('.library-card-nav.library-open-work').first().click();
        const card = page.locator('.library-card.active');
        assert.equal(
          await card.locator('.library-open').getAttribute('aria-label'),
          'Open projects of Sala sintética UI'
        );
        assert.equal(await card.locator('.library-open').getAttribute('title'), null);
        await card.locator('.library-card-menu-btn').click();
        assert.match(await card.locator('.library-rename').innerText(), /Edit name and typology/);
        assert.match(await card.locator('.library-del').innerText(), /Delete room/);
        assert.deepEqual(errors, []);
      }));

    it('UI-07 mover ativo: memória, biblioteca, corpo e breadcrumb convergem imediatamente', () =>
      scenario(async ({ page, errors }) => {
        await page.click('#btn-open-home');
        await page.waitForSelector('#panel-home:not(.hidden)');
        await page.locator('.library-card-nav.library-open-work').first().click();
        await page.locator('.library-card.active .library-card-menu-btn').click();
        const projectName = 'Obra sintética UI-07';
        await page.locator('.library-card.active .library-move-project').click();
        await page.waitForSelector('dialog.app-modal[open]');
        await page
          .locator('dialog.app-modal[open] select[name="targetWorkId"]')
          .selectOption('__new__');
        await page.locator('dialog.app-modal[open] input[name="newWorkName"]').fill(projectName);
        await page.locator('dialog.app-modal[open] [data-modal-action="confirm"]').click();
        const state = await page.evaluate(async () => {
          const { loadSessionById } = await import('/js/domain/sessionLibrary.js');
          const { ctx } = window.recoveryUi;
          const s = ctx.store.getState().session;
          return {
            memory: s.workName || null,
            persisted: loadSessionById(s.id).workName || null,
            library:
              ctx.store.getState().library.entries.find((entry) => entry.id === s.id).projectName ||
              null,
            breadcrumb: document.querySelector('#topbar-project-name').textContent,
          };
        });
        assert.deepEqual(
          state,
          {
            memory: projectName,
            persisted: projectName,
            library: projectName,
            breadcrumb: projectName,
          },
          'UI-07: todas as formas de mover devem atualizar o mesmo contexto ativo'
        );
        assert.deepEqual(errors, []);
      }));

    it('DG08 UI: aquisição da trena e critério técnico legado de 5 mm são distinguíveis na revisão', () =>
      scenario(async ({ page, errors }) => {
        await page.evaluate(async () => {
          const { createSession, recordTripleMeasure, setSurveyModule, setSurveyQuantity } =
            await import('/js/domain/session.js');
          const { ctx, ui } = window.recoveryUi;
          const original = ctx.store.getState().session;
          let session = createSession({
            profileId: 'generic',
            surveyorName: 'Synthetic acceptance surveyor',
          });
          session.roomName = 'Porta sintética DG08';
          session.basicDescription = original.basicDescription;
          session.widePhotos = original.widePhotos;
          session.datum = { originNote: 'Synthetic physical zero' };
          session = setSurveyModule(session, 'door', true);
          session = setSurveyQuantity(session, 'door', 1);
          // Porta de catálogo só permanece no funil profissional quando já
          // há leitura. A trena e o critério de 5 mm são exercidos na UI.
          session = recordTripleMeasure(session, 'door_1_thickness', 100, 100, 100).session;
          ctx.store.setState({ session });
          if (!ui.persist().ok) throw new Error('DG08: fixture could not be persisted');
          ui.renderIntake();
          ui.setStageVisibility();
          const opened = ui.openGuideAtStepId('door_1_thickness');
          if (!opened?.ok) throw new Error('DG08: a espessura da porta não abriu o formulário');
        });
        await page.click('#inst-tape');
        await page.fill('#r1', '140');
        await page.fill('#r2', '150');
        await page.fill('#r3', '145');
        const collectionText = await page.locator('#live-spread').innerText();
        assert.match(collectionText, /10\s*mm/);
        assert.match(collectionText, /15/, 'DG08: aquisição identifica o limite de 15 mm da trena');
        await page.click('#btn-field-confirm');
        await page.waitForFunction(
          () =>
            window.recoveryUi.ctx.store.getState().session.measures.door_1_thickness?.status ===
            'ok'
        );
        const domain = await page.evaluate(async () => {
          const { evaluateSession, canApproveTechnicalReview } =
            await import('/js/domain/session.js');
          const session = window.recoveryUi.ctx.store.getState().session;
          const rule = evaluateSession(session).rules.find(
            (item) =>
              item.ruleId === 'repeat_amplitude' && item.inputIds.includes('door_1_thickness')
          );
          return {
            instrument: session.measures.door_1_thickness.instrument,
            ruleStatus: rule.status,
            criterion: rule.criterion,
            technicalApproved: canApproveTechnicalReview(session).ok,
          };
        });
        assert.equal(domain.instrument, 'tape');
        assert.equal(domain.ruleStatus, 'fail', 'DG08: preservar a regra técnica legada de 5 mm');
        assert.match(domain.criterion, /5\s*mm/);
        assert.equal(domain.technicalApproved, false);
        await page.click('#badge-review');
        await page.waitForSelector('#panel-review:not(.hidden)');
        await page.click('#trade-completeness > details > summary');
        const checkText = await page.locator('#panel-review').innerText();
        await page.click('#review-tab-measures');
        const measureText = await page.locator('#panel-review').innerText();
        const reviewText = `${checkText}\n${measureText}`;
        assert.equal(
          /(?:^|[^\d])5\s*mm(?:[^\d]|$)/.test(reviewText),
          true,
          'DG08: Review deve expor o limiar técnico de 5 mm quando a aquisição aceita spread de 10 mm'
        );
        assert.equal(
          /legad/i.test(reviewText),
          true,
          'DG08: identificar o critério técnico como legado para distingui-lo da tolerância da trena'
        );
        assert.deepEqual(errors, []);
      }));

    for (const width of [390, 1440]) {
      it(`UI-07 positivo: Home, menus, novo cômodo e ajuda preservam foco em ${width}px`, () =>
        scenario(async ({ page, errors }) => {
          await page.click('#btn-open-home');
          await page.locator('.library-card-nav.library-open-work').first().click();
          const trigger = page.locator('.library-card.active .library-card-menu-btn');
          await trigger.focus();
          await page.keyboard.press('Enter');
          await page.keyboard.press('ArrowDown');
          await page.keyboard.press('ArrowDown');
          await page.keyboard.press('ArrowDown');
          assert.equal(
            await page
              .locator('.library-card.active .library-move-project')
              .evaluate((element) => element === document.activeElement),
            true
          );
          await page.keyboard.press('Escape');
          assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
          assert.equal(
            await trigger.evaluate((element) => element === document.activeElement),
            true
          );
          await page.click('#btn-new-environment');
          assert.equal(
            await page
              .locator('#new-env-name')
              .evaluate((element) => element === document.activeElement),
            true
          );
          await page.fill('#new-env-name', 'Cômodo UI-07 positivo');
          await page.click('#btn-new-env-confirm');
          await page.waitForSelector('#panel-intake:not(.hidden)');
          assert.equal(
            await page
              .locator('#intake-heading')
              .evaluate((element) => element === document.activeElement),
            true
          );
          await page.click('#btn-open-home');
          await page.locator('.library-card-nav.library-open-work').first().click();
          assert.equal(await page.locator('.library-card').count(), 2);
          await page.click('#btn-open-help');
          await page.keyboard.press('Escape');
          assert.equal(await page.locator('#help-drawer').isVisible(), false);
          assert.equal(
            await page
              .locator('#btn-open-help')
              .evaluate((element) => element === document.activeElement),
            true
          );
          const geometry = await page.evaluate(() => ({
            width: window.innerWidth,
            scrollWidth: document.documentElement.scrollWidth,
          }));
          assert.equal(geometry.scrollWidth, geometry.width);
          assert.deepEqual(errors, []);
        }, width));
    }
  }
);
