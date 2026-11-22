import { before, after, it } from 'node:test';
import { testScreenshotPath } from './helpers/screenshotPath.js';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
import { gotoOrigin } from './helpers/uiActions.js';
import { createSession, recordTripleMeasure } from '../js/domain/session.js';
import { addProWall, addProOpening, closeProSequence } from '../js/domain/proSequence.js';

const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const SINK = 'proo_sink_1';
const PREFIX = `${SINK}_sink_`;
let browser, server, origin;
before(async () => {
  browser = await chromium.launch({ headless: true });
  server = createAsbuildoServer({ sessionToken: 'sink-collection-test' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = 'http://127.0.0.1:' + server.address().port;
});
after(async () => {
  await browser?.close();
  if (server) await new Promise((resolve) => server.close(resolve));
});
const measured = (s, id, mm) => recordTripleMeasure(s, id, mm, mm, mm).session;
function fixture() {
  let session = createSession({ profileId: 'generic' });
  for (const [i, mm] of [4000, 3000, 4000, 3000].entries()) {
    session = addProWall(session).session;
    session = measured(session, `pro_wall_${i + 1}_length`, mm);
  }
  session = measured(session, 'pro_ceiling_height_default', 2600);
  session = addProOpening(session, 'sink', 'prow_1').session;
  for (const [key, mm] of Object.entries({
    offset: 113,
    outer: 1200,
    height: 900,
    body_height: 180,
  })) {
    session = measured(session, `pro_sink_1_${key}`, mm);
  }
  return {
    ...closeProSequence(session),
    guideViewMode: 'pro',
    stage: 'guided_measure',
    roomName: 'Pia E2E',
    basicDescription: 'Pia existente com dois suportes e recorte oculto',
    widePhotoDataUrl: PNG,
    widePhotoName: 'room.png',
  };
}
async function reveal(locator) {
  await locator.evaluate((el) => {
    for (let p = el.parentElement; p; p = p.parentElement)
      if (p.tagName === 'DETAILS') p.open = true;
  });
}
async function importFixture(page) {
  await gotoOrigin(page, origin);
  await page.setInputFiles('#session-file-input', {
    name: 'pia.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ format: 'asbuildo-session-v1', session: fixture() })),
  });
  await page.waitForSelector('#pro-guide-view:not(.hidden)');
  const enable = page.locator(`[data-sink-action="enable"][data-sink-id="${SINK}"]`);
  await reveal(enable);
  await enable.click();
  await page.waitForSelector(`[data-sink-assembly="${SINK}"]`);
}
async function savedSession(page) {
  return page.evaluate(() => {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith('asbuildo_sess_')) continue;
      const session = JSON.parse(localStorage.getItem(key));
      if (session.roomName === 'Pia E2E') return session;
    }
    return null;
  });
}
async function setPresence(page, kind, state) {
  const select = page.locator(`[data-sink-presence="${kind}"]`);
  await reveal(select);
  await select.selectOption(state);
}
async function openField(page, id) {
  const button = page.locator(`[data-shared-edit="${id}"]`).first();
  await reveal(button);
  await button.click();
  await page.waitForSelector('#guide-step-view:not(.hidden)');
}
async function backToSequence(page) {
  await page.waitForSelector('#pro-guide-view:not(.hidden)');
  if (await page.locator('.pro-turn-continue').isVisible())
    await page.locator('.pro-turn-continue').click();
}
async function recordField(page, id, mm) {
  await openField(page, id);
  for (const input of ['r1', 'r2', 'r3']) await page.fill('#' + input, String(mm));
  assert.ok(
    (await page.locator('#live-measure-preview').innerText()).includes(mm.toLocaleString('pt-BR'))
  );
  await page.click('#btn-field-confirm');
  await backToSequence(page);
  assert.equal((await savedSession(page)).measures[id].asBuiltMm, mm);
}

it('pia no celular: mantém etapa aberta ao confirmar presença e criar suportes individuais', async () => {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  page.setDefaultTimeout(10000);
  try {
    await importFixture(page);
    await setPresence(page, 'bracket', 'present');
    const stage = page
      .locator('.sink-stage')
      .filter({ has: page.locator('[data-sink-presence="bracket"]') });
    assert.equal(
      await stage.evaluate((el) => el.open),
      true,
      'confirmar presença mantém a etapa aberta'
    );
    const add = page.locator('[data-sink-action="add"][data-sink-kind="bracket"]');
    await add.click();
    assert.equal(
      await stage.evaluate((el) => el.open),
      true,
      'adicionar outro suporte mantém etapa aberta'
    );
    assert.equal(await stage.locator('.sink-component').count(), 2);
    assert.match(await stage.innerText(), /MF-01/);
    assert.match(await stage.innerText(), /MF-02/);
  } finally {
    await page.close();
  }
});

it('pia no celular: referências XYZ, NÃO MEDIDO com evidência e notas persistem sem resolver pendências', async () => {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(10000);
  try {
    await importFixture(page);
    await setPresence(page, 'bracket', 'present');
    const add = page.locator('[data-sink-action="add"][data-sink-kind="bracket"]');
    await reveal(add);
    await add.click();
    await setPresence(page, 'shaft', 'absent');
    await recordField(page, `${PREFIX}bracket_1_x`, -113);
    await recordField(page, `${PREFIX}bracket_1_y`, 720);
    await recordField(page, `${PREFIX}bracket_1_z`, 0);
    await recordField(page, `${PREFIX}bracket_2_x`, 980);

    const context = `${PREFIX}stone_1_context`;
    await openField(page, context);
    await page.fill(
      '#free-notes',
      'Pedra reta de granito; origem na borda esquerda. Piso acabado.'
    );
    await page.fill('#sink-note-evidence', 'Foto 01, ponto A: origem na pedra');
    await page.click('#btn-sink-note-continue');
    await backToSequence(page);
    assert.match((await savedSession(page)).measures[context].notes, /origem na borda esquerda/);
    assert.equal(
      (await savedSession(page)).measures[context].evidenceRef,
      'Foto 01, ponto A: origem na pedra'
    );

    await setPresence(page, 'basin', 'present');
    const cutout = `${PREFIX}basin_1_cutout_width`;
    await openField(page, cutout);
    await page.click('#btn-measure-na');
    await page.click('[data-na-reason="inaccessible"]');
    await page.click('#btn-save-unmeasured');
    assert.match(await page.locator('#measure-msg').innerText(), /Informe por que/i);
    await page.fill('#unmeasured-reason', 'Recorte oculto pela cuba fixada');
    await page.click('#btn-save-unmeasured');
    assert.match(await page.locator('#measure-msg').innerText(), /foto|evidência/i);
    assert.notEqual((await savedSession(page)).measures[cutout]?.status, 'unmeasured');
    await page.fill('#unmeasured-evidence', 'Foto 03, detalhe A: borda sob a cuba');
    await page.click('#btn-save-unmeasured');
    assert.match(await page.locator('#final-box').innerText(), /NÃO MEDIDO/);
    let entry = (await savedSession(page)).measures[cutout];
    assert.equal(entry.status, 'unmeasured');
    assert.equal(entry.notApplicable, false);
    assert.equal(entry.asBuiltMm, null);
    assert.equal(entry.unmeasuredReason, 'Recorte oculto pela cuba fixada');
    assert.equal(entry.evidenceRef, 'Foto 03, detalhe A: borda sob a cuba');
    await page.click('#btn-field-confirm');
    await backToSequence(page);

    await page.reload();
    await page.waitForSelector('#pro-guide-view:not(.hidden)');
    const state = await savedSession(page);
    entry = state.measures[cutout];
    assert.equal(entry.status, 'unmeasured');
    assert.equal(entry.notApplicable, false);
    const assembly = state.proSequence.find((item) => item.id === SINK).sinkAssembly;
    assert.equal(assembly.presence.shaft, 'absent');
    assert.equal(assembly.presence.bracket, 'present');
    assert.equal(assembly.components.filter((item) => item.kind === 'bracket').length, 2);
    assert.equal(
      state.measures.pro_sink_1_offset.asBuiltMm,
      113,
      'medida original não foi alterada'
    );
    assert.equal(state.measures[`${PREFIX}bracket_1_x`].asBuiltMm, -113);
    assert.equal(state.measures[`${PREFIX}bracket_2_x`].asBuiltMm, 980);
    assert.equal(state.measures[context].evidenceRef, 'Foto 01, ponto A: origem na pedra');
    const collection = page.locator(`[data-sink-assembly="${SINK}"]`);
    await reveal(collection);
    assert.equal(await collection.locator('.sink-status').innerText(), 'INCOMPLETO');
    const wall = page.locator('#pro-wall-1');
    await wall.evaluate((el) => {
      el.open = true;
    });
    await collection.screenshot({
      path: testScreenshotPath('artifacts/pia-coleta-detalhada.png'),
      style: '#app-topbar,#pro-action-bar,#field-action-bar{visibility:hidden!important}',
    });
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      'sem rolagem horizontal no celular'
    );
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
});

it('pia no celular: alinhamento da pedra e do frontão usa a parede atual sem reaproveitar a coleta antiga', async () => {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  page.setDefaultTimeout(10000);
  try {
    await importFixture(page);
    const reference = page.locator('.sink-wall-reference');
    assert.match(await reference.innerText(), /Vinculado à Parede 1/);
    const help = page.locator('.sink-reference');
    assert.equal(await help.getAttribute('open'), null);
    await help.locator('summary').click();
    assert.match(await help.innerText(), /X na parede = posição da pedra \+ X local/);
    const itemSummary = page.locator(`[data-item-id="${SINK}"] > summary`);
    assert.match(await itemSummary.innerText(), /pendente/);
    assert(!/113 mm/.test(await itemSummary.innerText()), 'não reutiliza posição antiga');
    for (const kind of ['backsplash', 'rim', 'apron']) await setPresence(page, kind, 'present');
    await recordField(page, `${PREFIX}stone_1_wall_x`, 213);
    for (const [key, value] of Object.entries({
      x: 30,
      y: 900,
      z: 0,
      width: 1100,
      height: 200,
      depth: 20,
    }))
      await recordField(page, `${PREFIX}backsplash_1_${key}`, value);
    const front = page.locator(`[data-sink-expand="${SINK}-backsplash_1"]`);
    await reveal(front.locator('.sink-wall-bounds'));
    assert.match(
      await front.innerText(),
      /Na Parede 1: X 243 mm → 1.343 mm; Y 900 mm → 1.100 mm; Z 0 mm → 20 mm/
    );
    assert.match(await itemSummary.innerText(), /213 mm/);
    await recordField(page, `${PREFIX}backsplash_1_z`, -10);
    await reveal(front.locator('.sink-wall-bounds'));
    assert.match(await front.innerText(), /Z -10 mm → 10 mm/);
    assert.equal(
      (await page.locator(`[data-shared-source="${SINK}:sink:backsplash_1"]`).count()) > 0,
      true
    );
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true
    );
    await reference.screenshot({
      path: testScreenshotPath('artifacts/pia-vinculo-parede.png'),
      style: '#app-topbar,#pro-action-bar,#field-action-bar{visibility:hidden!important}',
    });
  } finally {
    await page.close();
  }
});
