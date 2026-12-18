import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
import { addWidePhoto, createSession, recordTripleMeasure } from '../js/domain/session.js';
import { addSurveyProject, projectMeasureId } from '../js/domain/surveyProjects.js';
import { saveSessionToLibrary } from '../js/domain/sessionLibrary.js';
import { bytes, mem } from './helpers/audit-v233-scene.js';

test('ASB-22 e 27: cancelar o diagnóstico e manter o idioma escolhido', async () => {
  const server = createAsbuildoServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true });
  try {
    const origin = `http://127.0.0.1:${server.address().port}`;
    let session = addSurveyProject(
      { ...createSession(), roomName: 'Sala sintética' },
      {
        kind: 'wall',
        name: 'Parede sintética',
      }
    );
    const width = projectMeasureId(session.activeProjectId, 'width_1');
    session = recordTripleMeasure(session, width, 1000, 1000, 1000).session;
    session = addWidePhoto(session, {
      fileName: 'foto.png',
      dataUrl: 'data:image/png;base64,' + bytes.toString('base64'),
    }).session;
    session = { ...session, stage: 'review' };
    const storage = mem();
    saveSessionToLibrary(session, storage);
    const entries = Array.from({ length: storage.length }, (_, i) => {
      const key = storage.key(i);
      return [key, storage.getItem(key)];
    });
    const page = await browser.newPage({ serviceWorkers: 'block' });
    let sent = 0;
    await page.route('**/api/ai/diagnostics', (route) => {
      sent++;
      return route.fulfill({ json: { ok: false } });
    });
    await page.addInitScript((seed) => {
      if (localStorage.getItem('asbuildo_onboarding_done_v1')) return;
      localStorage.setItem('asbuildo_onboarding_done_v1', '1');
      for (const [key, value] of seed) localStorage.setItem(key, value);
    }, entries);
    await page.goto(`${origin}/#/room/${session.id}/review/check`);
    await page.waitForSelector('#panel-review:not(.hidden)');
    await page.click('#review-tab-measures');
    await page.click('#review-measures-section summary');
    await page.click('#btn-review-synthesis');
    await page.waitForSelector('dialog[open] .app-modal-cancel');
    await page.click('dialog[open] .app-modal-cancel');
    await page.waitForFunction(() =>
      document.getElementById('ai-diagnostics-msg')?.textContent?.includes('cancelado')
    );
    assert.equal(sent, 0);
    await page.click('#btn-open-settings');
    await page.selectOption('#cfg-locale', 'en-US');
    await page.click('#btn-settings-back');
    await page.reload();
    await page.waitForSelector('#panel-review:not(.hidden)');
    assert.match(await page.textContent('#review-heading'), /Review/);
  } finally {
    await browser.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('ASB-09: o TXT baixado de um nicho arquivado contém o nicho', async () => {
  const { archiveSurveyProject, beginSurveyProject } =
    await import('../js/domain/surveyProjects.js');
  const { addProWall } = await import('../js/domain/proSequence.js');
  let session = beginSurveyProject(
    { ...createSession(), roomName: 'Sala' },
    'room',
    'Levantamento geral'
  );
  const wall = addProWall(session);
  session = recordTripleMeasure(wall.session, wall.item.lengthMeasureId, 3333, 3333, 3333).session;
  session = addSurveyProject(session, { kind: 'niche', name: 'Nicho arquivado' });
  const id = session.activeProjectId;
  session = recordTripleMeasure(session, projectMeasureId(id, 'width_1'), 1711, 1711, 1711).session;
  session = archiveSurveyProject(session, id);
  const storage = mem();
  saveSessionToLibrary(session, storage);
  const entries = Array.from({ length: storage.length }, (_, i) => [
    storage.key(i),
    storage.getItem(storage.key(i)),
  ]);
  const server = createAsbuildoServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ acceptDownloads: true, serviceWorkers: 'block' });
    await page.addInitScript((seed) => {
      localStorage.setItem('asbuildo_onboarding_done_v1', '1');
      for (const [key, value] of seed) localStorage.setItem(key, value);
    }, entries);
    await page.goto(`http://127.0.0.1:${server.address().port}/#/room/${session.id}/scope`);
    await page.click('#btn-open-home-context');
    await page.selectOption('#library-status-filter', 'archived');
    const card = page.locator(`.library-survey-project[data-project-id="${id}"]`);
    await card.locator('.library-card-menu-btn').click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      card.locator('.library-export-survey').click(),
    ]);
    const { readFile } = await import('node:fs/promises');
    const txt = await readFile(await download.path(), 'utf8');
    assert.match(txt, /Cômodo: Sala · Projeto: Nicho arquivado/);
    assert.match(txt, /1[.,]?711(?:[,.]0)? mm/);
    assert.doesNotMatch(txt, /Projeto: Levantamento geral/);
    const shared = txt.indexOf('Referências compartilhadas do local');
    assert.ok(shared >= 0);
    assert.doesNotMatch(txt.slice(0, shared), /3[.]333 mm/);
    assert.match(txt.slice(shared), /Parede 1: 3[.]333 mm/);
  } finally {
    await browser.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
