import assert from 'node:assert/strict';
import { before, after, describe, it } from 'node:test';
import { chromium } from 'playwright';
import { speechToReading } from '../js/domain/voiceInput.js';
import {
  startRecoveryUiServer,
  openRecoveryUiPage,
  seedRecoveryUiSession,
} from './helpers/recoveryUi20261006.js';

describe('UI-06 e OP03: idiomas, callbacks e limpeza parcial', { timeout: 240000 }, () => {
  let server, browser;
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
  async function scenario(run) {
    const fixture = await openRecoveryUiPage(browser, server.origin);
    try {
      await seedRecoveryUiSession(fixture.page);
      await fixture.page.click('#btn-open-settings');
      await fixture.page.selectOption('#cfg-locale', 'en-US');
      await fixture.page.click('#btn-settings-back');
      await run(fixture);
    } finally {
      await fixture.context.close();
    }
  }

  it('UI-06: números falados em inglês convergem em mm sem aceitar duas quantidades', () => {
    const settings = { unit: 'mm', locale: 'en-US' };
    assert.equal(speechToReading('two thousand six hundred fifty millimeters', settings).mm, 2650);
    assert.equal(speechToReading('one point two meters', settings).mm, 1200);
    assert.equal(speechToReading('twenty-five centimeters', settings).mm, 250);
    assert.equal(speechToReading('one two meters', settings).ok, false);
    assert.equal(speechToReading('2 meters and 65', settings).ok, false);
  });

  it('UI-06: editor inglês conserva a anotação portuguesa do usuário', () =>
    scenario(async ({ page, errors }) => {
      await page.evaluate(async () => {
        const { openPhotoOverlayEditor } = await import('/js/ui/photoOverlayEditor.js');
        const { createPhotoOverlay, addOverlayAnnotation } =
          await import('/js/domain/photoOverlay.js');
        const { ctx, ui } = window.recoveryUi;
        const session = ctx.store.getState().session;
        const photo = session.widePhotos[0];
        const overlay = addOverlayAnnotation(
          createPhotoOverlay(photo.id, 400, 300, 'synthetic'),
          'text',
          [{ u: 0.2, v: 0.2 }],
          'Parede não medida — texto do usuário',
          'synthetic'
        );
        ctx.store.setState({ session: { ...session, photoOverlays: { [photo.id]: overlay } } });
        await openPhotoOverlayEditor({
          imageId: photo.id,
          src: photo.dataUrl,
          getSession: () => ctx.store.getState().session,
          writerId: 'synthetic',
          saveSession: async (next) => {
            ctx.store.setState({ session: next });
            return ui.persist();
          },
        });
      });
      assert.equal(await page.getByRole('button', { name: 'Rotate 90°', exact: true }).count(), 1);
      await page.getByRole('button', { name: 'Rotate 90°', exact: true }).click();
      await page.waitForFunction(() =>
        document.querySelector('.po-status')?.textContent.includes('Rotation saved')
      );
      const text = await page.locator('.photo-overlay-editor').innerText();
      assert.match(text, /Parede não medida — texto do usuário/);
      assert.doesNotMatch(
        text,
        /Ferramentas|Anotações|Organizar esta foto|sem escala|Concluir|Rotação salva/
      );
      await page.getByRole('button', { name: 'Done', exact: true }).click();
      assert.deepEqual(errors, []);
    }));

  it('UI-06: substituição e exclusão apresentam escolhas em inglês', () =>
    scenario(async ({ page, errors }) => {
      await page.evaluate(async () => {
        const { openAssistedReplacement } = await import('/js/ui/photoManagementDialog.js');
        const { ctx, ui } = window.recoveryUi;
        openAssistedReplacement({
          photo: ctx.store.getState().session.widePhotos[0],
          getSession: () => ctx.store.getState().session,
          saveSession: async (s) => {
            ctx.store.setState({ session: s });
            return ui.persist();
          },
          writerId: 'synthetic',
        });
      });
      assert.equal(
        await page
          .getByRole('button', { name: 'Confirm replacement and preserve original', exact: true })
          .count(),
        1
      );
      assert.doesNotMatch(
        await page.locator('.photo-management-dialog').innerText(),
        /Adicionar|Cancelar|calibração|anotações/
      );
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      await page.evaluate(async () => {
        const { chooseOriginalDeletion } = await import('/js/ui/photoManagementDialog.js');
        const s = window.recoveryUi.ctx.store.getState().session;
        window.recoveryDeletion = chooseOriginalDeletion(s, s.widePhotos[0]);
      });
      assert.equal(
        await page
          .getByRole('button', { name: 'Delete original and keep sketches', exact: true })
          .count(),
        1
      );
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      assert.equal(await page.evaluate(() => window.recoveryDeletion), null);
      assert.deepEqual(errors, []);
    }));

  it('UI-06: voz usa locale inglês e confirmação explícita antes de preencher', () =>
    scenario(async ({ page, errors }) => {
      await page.evaluate(async () => {
        const { grantVoiceCloudConsent } = await import('/js/domain/privacy.js');
        grantVoiceCloudConsent();
        window.SpeechRecognition = class {
          start() {
            window.recoveryRecognition = this;
          }
          abort() {}
        };
        window.recoveryUi.ui.openGuideAtStepId('pro_ceiling_height_default');
      });
      await page.click('#btn-voice-reading');
      await page.waitForFunction(() => window.recoveryRecognition);
      assert.equal(await page.evaluate(() => window.recoveryRecognition.lang), 'en-US');
      await page.evaluate(() =>
        window.recoveryRecognition.onresult({
          results: [[{ transcript: 'two thousand six hundred fifty millimeters' }]],
        })
      );
      assert.match(await page.locator('#voice-reading-msg').innerText(), /Recognized/);
      assert.equal(await page.locator('#r1').inputValue(), '');
      await page.click('#btn-voice-confirm');
      assert.equal(
        await page.evaluate(async () => {
          const { parseUserLinear } = await import('/js/domain/units.js');
          return parseUserLinear(
            document.querySelector('#r1').value,
            window.recoveryUi.ctx.store.getState().session.settings
          ).mm;
        }),
        2650
      );
      assert.match(await page.locator('#voice-reading-msg').innerText(), /Reading confirmed/);
      assert.deepEqual(errors, []);
    }));

  it('UI-06: revisão conserva descrição e localiza os quatro grupos', () =>
    scenario(async ({ page, errors }) => {
      const description = await page.evaluate(
        () => window.recoveryUi.ctx.store.getState().session.basicDescription
      );
      await page.evaluate(() =>
        window.recoveryUi.ui.openGuideAtStepId('pro_ceiling_height_default')
      );
      await page.click('#badge-review');
      for (const id of ['check', 'drawings', 'measures', 'export']) {
        await page.click(`#review-tab-${id}`);
        assert.equal(await page.locator('#review-desc').innerText(), description);
        assert.doesNotMatch(
          await page.locator('#panel-review').innerText(),
          /Nenhum|Nenhuma|Faltam|Responsável vazio|Descrição:|Pendências|Nova versão do levantamento|Medição|sem leitura|Sem paredes/
        );
      }
      assert.deepEqual(errors, []);
    }));

  it('UI-06 biblioteca: objetivos e ações em inglês preservam nomes portugueses do usuário', () =>
    scenario(async ({ page, errors }) => {
      const fixture = await page.evaluate(async () => {
        const { beginSurveyProject, archiveSurveyProject, selectSurveyProject } =
          await import('/js/domain/surveyProjects.js');
        const { ctx, ui } = window.recoveryUi;
        let session = ctx.store.getState().session;
        const names = {
          niche: 'Nicho para guarda-roupa',
          wall: 'Parede ou trecho',
          sink: 'Armário sob a pia',
          curtain: 'Cortina de tecido',
          blind: 'Persiana da suíte — não mudar',
        };
        const ids = {};
        for (const [kind, name] of Object.entries(names)) {
          session = beginSurveyProject(session, kind, name);
          ids[kind] = session.activeProjectId;
        }
        const { wall: wallId, blind: blindId } = ids;
        session = archiveSurveyProject(session, blindId);
        session = selectSurveyProject(session, 'whole');
        ctx.store.setState({ session });
        if (!ui.persist().ok) throw new Error('Synthetic project fixture could not be saved');
        ui.renderIntake();
        return { wallId, blindId, ids, names, description: session.basicDescription };
      });
      await page.click('#btn-open-home');
      const card = page.locator('.library-card.active');
      assert.equal(await card.locator('.library-archive-survey').first().innerText(), 'Archive');
      assert.equal(await card.locator('.library-restore-survey').innerText(), 'Restore');
      assert.equal(await card.locator('.library-add-survey').innerText(), '+ New project');
      assert.match(
        await card.locator('.library-survey-projects').getAttribute('aria-label'),
        /^Projects at /
      );
      assert.deepEqual(await card.locator('.library-survey-kind').allTextContents(), [
        'Wardrobe niche',
        'Wall or section',
        'Under-sink cabinet',
        'Fabric curtain',
        'Window blind',
      ]);
      assert.equal(
        await card.locator(`[data-project-id="${fixture.wallId}"].library-open-survey`).innerText(),
        fixture.names.wall
      );
      assert.equal(
        await card
          .locator(`[data-project-id="${fixture.blindId}"].library-open-survey`)
          .innerText(),
        `${fixture.names.blind} (archived)`
      );
      for (const [kind, id] of Object.entries(fixture.ids)) {
        const name = await card
          .locator(`[data-project-id="${id}"].library-open-survey`)
          .innerText();
        assert.equal(name, `${fixture.names[kind]}${kind === 'blind' ? ' (archived)' : ''}`);
      }
      assert.equal(await card.locator('.library-open-survey[data-project-id="whole"]').count(), 0);
      assert.match(await card.locator('.library-card-meta').innerText(), /4 survey projects/);
      assert.match(await card.locator('.library-card-meta').innerText(), /edited just now/);
      await card.locator(`[data-project-id="${fixture.wallId}"].library-archive-survey`).click();
      const archiveMsg = await page
        .locator('dialog.app-modal[open]')
        .getAttribute('data-modal-message');
      assert.match(archiveMsg, /^Archive “Parede ou trecho”\?/);
      await page.locator('dialog.app-modal[open] [data-modal-action="confirm"]').click();
      await card.locator(`[data-project-id="${fixture.wallId}"].library-restore-survey`).click();
      assert.equal(
        await card.locator(`[data-project-id="${fixture.wallId}"].library-open-survey`).innerText(),
        fixture.names.wall
      );
      assert.equal(
        await page.evaluate(() => window.recoveryUi.ctx.store.getState().session.basicDescription),
        fixture.description
      );
      assert.deepEqual(errors, []);
    }));

  it('UI-06 biblioteca: mover e renomear localizam prompts e mantêm obra e descrição do usuário', () =>
    scenario(async ({ page, errors }) => {
      const original = await page.evaluate(() => ({
        id: window.recoveryUi.ctx.store.getState().session.id,
        description: window.recoveryUi.ctx.store.getState().session.basicDescription,
      }));
      await page.click('#btn-open-home');
      const card = page.locator(`.library-card[data-id="${original.id}"]`);
      await card.locator('.library-card-menu-btn').click();
      await card.locator('.library-move-project').click();
      assert.match(
        await page.locator('dialog.app-modal[open]').getAttribute('data-modal-message'),
        /^Move.*project/i
      );
      await page.locator('dialog.app-modal[open] .app-modal-input').fill('N');
      await page.locator('dialog.app-modal[open] [data-modal-action="confirm"]').click();
      assert.match(
        await page.locator('dialog.app-modal[open]').getAttribute('data-modal-message'),
        /New project|New property/
      );
      await page
        .locator('dialog.app-modal[open] .app-modal-input')
        .fill('Obra da suíte — não traduzir');
      await page.locator('dialog.app-modal[open] [data-modal-action="confirm"]').click();
      assert.equal(
        await page.locator('.library-project-name').innerText(),
        'Obra da suíte — não traduzir'
      );
      assert.equal(await page.locator('.library-rename-project').innerText(), 'Rename');
      assert.equal(await page.locator('.library-export-project').innerText(), 'Export');
      await card.locator('.library-card-menu-btn').click();
      assert.match(await card.locator('.library-del').innerText(), /Delete/);
      await card.locator('.library-rename').click();
      assert.equal(
        await page.locator('dialog.app-modal[open]').getAttribute('data-modal-message'),
        'Room name:'
      );
      await page.locator('dialog.app-modal[open] .app-modal-input').fill('Sala do João');
      await page.locator('dialog.app-modal[open] [data-modal-action="confirm"]').click();
      const final = await page.evaluate(async (id) => {
        const { loadSessionById } = await import('/js/domain/sessionLibrary.js');
        return {
          memory: window.recoveryUi.ctx.store.getState().session,
          saved: loadSessionById(id),
        };
      }, original.id);
      for (const value of [final.memory, final.saved]) {
        assert.equal(value.roomName, 'Sala do João');
        assert.equal(value.workName, 'Obra da suíte — não traduzir');
        assert.equal(value.basicDescription, original.description);
      }
      assert.deepEqual(errors, []);
    }));

  it('UI-06 biblioteca: nova obra/cômodo e recuperação mantêm idioma e dados portugueses', () =>
    scenario(async ({ page, errors }) => {
      const original = await page.evaluate(() => ({
        id: window.recoveryUi.ctx.store.getState().session.id,
        description: window.recoveryUi.ctx.store.getState().session.basicDescription,
      }));
      await page.evaluate(async () => {
        const { pushSessionSnapshot } = await import('/js/domain/sessionHistory.js');
        const result = pushSessionSnapshot(window.recoveryUi.ctx.store.getState().session, {
          reason: 'manual',
          description: 'Antes de abrir um novo ambiente',
        });
        if (!result.ok) throw new Error('Synthetic customized snapshot could not be saved');
      });
      await page.click('#btn-open-home');
      await page.click('#btn-new-project');
      assert.equal(
        await page.locator('#new-project-heading').innerText(),
        'New property / project'
      );
      await page.click('#btn-new-project-confirm');
      assert.match(
        await page.locator('#new-project-error').innerText(),
        /^Enter the property name/
      );
      await page.fill('#new-project-name', 'Casa do João — não traduzir');
      await page.click('#btn-new-project-confirm');
      assert.equal(await page.locator('#new-env-name').getAttribute('placeholder'), 'E.g. Kitchen');
      const dialogText = await page.locator('#new-env-dialog').innerText();
      assert.doesNotMatch(
        dialogText,
        /Nome do cômodo|Criar cômodo|Como você vai medir|Cortina de tecido|Armário sob a pia|Levantamento completo|Medir|Profissional/
      );
      assert.equal(
        await page.locator('#new-env-project option:checked').innerText(),
        'Casa do João — não traduzir'
      );
      await page.locator('.new-env-chip[data-name="Cozinha"]').click();
      assert.equal(await page.locator('#new-env-name').inputValue(), 'Kitchen');
      await page.fill('#new-env-name', '');
      await page.click('#btn-new-env-confirm');
      assert.equal(await page.locator('#new-env-error').innerText(), 'Enter a name for the room.');
      await page.fill('#new-env-name', 'Quarto da avó — não traduzir');
      await page.click('#btn-new-env-confirm');
      await page.locator('#new-env-dialog').waitFor({ state: 'hidden' });
      const state = await page.evaluate(async (id) => {
        const { loadSessionById } = await import('/js/domain/sessionLibrary.js');
        return {
          current: window.recoveryUi.ctx.store.getState().session,
          old: loadSessionById(id),
        };
      }, original.id);
      assert.equal(state.current.settings.locale, 'en-US');
      assert.equal(state.current.roomName, 'Quarto da avó — não traduzir');
      assert.equal(state.current.workName, 'Casa do João — não traduzir');
      assert.equal(state.old.basicDescription, original.description);
      await page.click('#btn-open-settings');
      const recovery = page.locator('#recovery-center');
      assert.equal(await recovery.locator('.recovery-item').count(), 2);
      assert.deepEqual(
        (await recovery.locator('.recovery-restore').allTextContents()).map((text) => text.trim()),
        ['Restore as new', 'Restore as new']
      );
      assert.deepEqual(
        (await recovery.locator('.recovery-compare').allTextContents()).map((text) => text.trim()),
        ['Compare with current', 'Compare with current']
      );
      assert.deepEqual(
        (await recovery.locator('.recovery-delete').allTextContents()).map((text) => text.trim()),
        ['Delete', 'Delete']
      );
      const rows = (await recovery.locator('.recovery-item-meta').allTextContents()).map((text) =>
        text.replace(/\s+/g, ' ').trim()
      );
      assert.match(rows[0], /Reason: Before opening a new room/);
      assert.match(rows[1], /Reason: Manual snapshot/);
      for (const row of rows) assert.match(row, /Description: Antes de abrir um novo ambiente/);
      assert.equal(
        await page.locator('#btn-backup-download').innerText(),
        'Download backup (all rooms)'
      );
      assert.equal(
        await page.locator('label:has(#backup-include-media)').innerText(),
        'Include photos'
      );
      assert.equal(await page.locator('#btn-backup-restore').innerText(), 'Restore backup…');
      await page.click('[aria-controls="info-recovery"]');
      assert.doesNotMatch(
        await page.locator('#info-recovery').innerText(),
        /guardados|Restaurar|ambientes|sobrescrito/
      );
      const download = page.waitForEvent('download');
      await page.click('#btn-backup-download');
      await download;
      assert.match(
        await page.locator('#backup-msg').innerText(),
        /^Backup with 2 room\(s\) downloaded/
      );
      await page.locator('#backup-restore-input').setInputFiles({
        name: 'invalid-synthetic-backup.json',
        mimeType: 'application/json',
        buffer: Buffer.from('{}'),
      });
      await page.locator('#backup-msg.error').waitFor();
      assert.doesNotMatch(
        await page.locator('#backup-msg').innerText(),
        /Não|Falha|arquivo|ambiente/
      );
      await recovery.locator('.recovery-restore').first().click();
      assert.match(
        await page.locator('dialog.app-modal[open]').getAttribute('data-modal-message'),
        /^Restore this snapshot as a NEW/
      );
      await page.locator('dialog.app-modal[open] [data-modal-action="cancel"]').click();
      await recovery.locator('.recovery-delete').first().click();
      assert.match(
        await page.locator('dialog.app-modal[open]').getAttribute('data-modal-message'),
        /^Delete this snapshot/
      );
      await page.locator('dialog.app-modal[open] [data-modal-action="cancel"]').click();
      await page.click('#btn-reindex-library');
      assert.match(
        await page.locator('dialog.app-modal[open]').getAttribute('data-modal-message'),
        /^Reindex library/
      );
      await page.locator('dialog.app-modal[open] [data-modal-action="cancel"]').click();
      assert.deepEqual(errors, []);
    }));

  it('OP03 caller: falha IDB não ressuscita cômodo apagado nem debounce pendente', () =>
    scenario(async ({ page, errors }) => {
      const oldId = await page.evaluate(() => window.recoveryUi.ctx.store.getState().session.id);
      await page.evaluate(() => (document.querySelector('#intake-adjust-later').open = true));
      await page.clock.install();
      await page.fill('#description', 'Rascunho sintético pendente');
      await page.evaluate(() => {
        window.indexedDB.deleteDatabase = () => {
          const request = {};
          window.queueMicrotask(() => request.onblocked?.());
          return request;
        };
      });
      await page.click('#btn-open-settings');
      await page.click('#btn-clear-all-data');
      await page.locator('dialog.app-modal[open] .app-modal-input').fill('ASBUILDO');
      await page.locator('dialog.app-modal[open] [data-modal-action="confirm"]').click();
      await page.waitForFunction(() =>
        document.querySelector('#privacy-status')?.textContent.includes('Cleanup is incomplete')
      );
      await page.clock.runFor(1500);
      const state = await page.evaluate(async (id) => {
        const { sessionStorageKey } = await import('/js/domain/sessionLibrary.js');
        return {
          current: window.recoveryUi.ctx.store.getState().session.id,
          body: localStorage.getItem(sessionStorageKey(id)),
          success: document.querySelector('#privacy-status').classList.contains('success'),
        };
      }, oldId);
      assert.notEqual(state.current, oldId);
      assert.equal(state.body, null);
      assert.equal(state.success, false);
      assert.deepEqual(errors, []);
    }));
});
