// @ts-check
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
import {
  createSession,
  hydrateSession,
  recordTripleMeasure,
  patchMeasureMeta,
  setWidePhoto,
  setBasicDescription,
  addSlope,
} from '../js/domain/session.js';
import {
  addSurveyProject,
  beginSurveyProject,
  updateSurveyProject,
  selectSurveyProject,
  applyInterventionPreset,
} from '../js/domain/surveyProjects.js';
import { saveSessionToLibrary } from '../js/domain/sessionLibrary.js';
import { approveSessionForFabrication } from '../js/domain/geometricIntelligence.js';
import { buildIllustratedReportHtml } from '../js/domain/export.js';
import { measureStepsForSession } from '../js/app/sessionHelpers.js';
import { addProWall, toggleProWallDetail, closeProSequence } from '../js/domain/proSequence.js';

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAEUlEQVR42mNk+M9QzwAEjDAGACBbAv8T73xAAAAAAElFTkSuQmCC';

function buildSeedStorage(session, extra = {}) {
  const map = new Map();
  const fakeStore = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    get length() {
      return map.size;
    },
    key: (idx) => Array.from(map.keys())[idx] ?? null,
  };
  const res = saveSessionToLibrary(session, fakeStore);
  assert.equal(res.ok, true);
  for (const [k, v] of Object.entries(extra)) map.set(k, String(v));
  return Array.from(map.entries());
}

function buildRichRoomSession() {
  let s = createSession({ profileId: 'kitchen_service' });
  s.roomName = 'Cozinha Auditoria E2E';
  s.surveyorName = 'Eng. QA Browser';
  s.surveyType = 'final';
  s.workCondition = { floor: 'finished', pendingFinishes: [], notes: '' };
  s.finishedFloorStatus = 'existing';
  s.datum = {
    originNote: 'Canto inferior esquerdo no NPA',
    originPhotoId: null,
    levelMarkMm: 0,
    levelMarkLabel: 'NPA',
  };
  s = setBasicDescription(s, 'Levantamento E2E completo');
  s = setWidePhoto(s, TINY_PNG);
  s.settings = { ...(s.settings || {}), clearanceMm: 10, clearanceSpecified: true };
  s = beginSurveyProject(s, 'room', 'Cozinha Completa');
  s = addProWall(s).session;
  s = addProWall(s).session;
  s = addProWall(s).session;
  s = addProWall(s).session;
  const w1 = s.proSequence.find((it) => it.kind === 'wall')?.id;
  if (w1) {
    s = toggleProWallDetail(s, w1, 'plumb', true);
    s = toggleProWallDetail(s, w1, 'baseboard', true);
  }
  s = closeProSequence(s);
  for (const st of measureStepsForSession(s)) {
    if (st.kind !== 'measure') continue;
    const bare = st.id;
    let v = 1200;
    if (/len|length|width/.test(bare)) v = 2400;
    if (/height|ceiling/.test(bare)) v = 2650;
    if (/baseboard.*height/.test(bare)) v = 100;
    if (/baseboard.*thickness/.test(bare)) v = 15;
    if (/plumb_delta/.test(bare) || /delta_x/.test(bare)) v = 8;
    if (/plumb_height|_height/.test(bare) && /plumb/.test(bare)) v = 2400;
    if (/floor_level.*h1/.test(bare)) v = 1500;
    if (/floor_level.*h2/.test(bare)) v = 1505;
    if (/floor_level.*_L/.test(bare)) v = 2400;
    s = recordTripleMeasure(s, st.id, v, v, v, '', undefined, { instrument: 'd9' }).session;
    if (/plumb_delta|delta_x/.test(bare)) {
      s = patchMeasureMeta(s, st.id, { plumbDirection: 'in', plumbBaseHeightMm: 2400 });
    }
  }
  for (const [id, v] of [
    ['pro_wall_1_len', 3000],
    ['pro_wall_2_len', 2400],
    ['pro_wall_3_len', 3000],
    ['pro_wall_4_len', 2400],
  ]) {
    s = recordTripleMeasure(s, id, v, v, v, '', undefined, { instrument: 'd9' }).session;
  }
  const sl = addSlope(s, {
    point1Id: 'p1',
    point2Id: 'p2',
    point1Label: 'Canto A',
    point2Label: 'Canto B',
    h1Mm: 2650,
    h2Mm: 2635,
    lengthMm: 3000,
    directionNote: 'Caimento leve',
  });
  if (sl.ok) s = sl.session;
  s = hydrateSession(s);
  const app = approveSessionForFabrication(s, {
    responsible: 'Eng. QA Browser',
    justification: 'Aprovação E2E',
  });
  return app.ok ? app.session : s;
}

describe('v2.2.5 — Auditoria Visual, Temas, SVG, Mobile e Ciclo de Vida (Playwright)', () => {
  /** @type {import('node:http').Server} */
  let server;
  let origin = '';
  /** @type {import('playwright').Browser} */
  let browser;

  before(async () => {
    server = createAsbuildoServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = /** @type {import('node:net').AddressInfo} */ (server.address()).port;
    origin = `http://127.0.0.1:${port}/`;
    browser = await chromium.launch({ headless: true });
  });

  after(async () => {
    await browser?.close();
    await new Promise((resolve) => server?.close(resolve));
  });

  it('P1-13 + P1-14 + P2-09: zero overflow, alvos >= 44x44px e contraste AA em 320px/390px/1440px × Escuro/Claro/Modo sol × PT/EN', async () => {
    const base = buildRichRoomSession();
    const themes = [
      { name: 'dark', themeMode: 'dark', sunMode: false },
      { name: 'light', themeMode: 'light', sunMode: false },
      { name: 'sun', themeMode: 'light', sunMode: true },
    ];
    const viewports = [
      { width: 320, height: 844, mobile: true },
      { width: 390, height: 844, mobile: true },
      { width: 1440, height: 900, mobile: false },
    ];

    for (const locale of ['pt-BR', 'en-US']) {
      for (const th of themes) {
        const sess = globalThis.structuredClone(base);
        sess.settings = { ...(sess.settings || {}), locale };
        const seed = buildSeedStorage(sess, {
          asbuildo_onboarding_done_v1: '1',
          asbuildo_theme_mode_v1: th.themeMode,
          ...(th.sunMode ? { asbuildo_sun_mode_v1: '1' } : {}),
          asbuildo_field_prefs_v1: JSON.stringify({
            themeMode: th.themeMode,
            sunMode: th.sunMode,
            expertMode: false,
            wakeLock: false,
          }),
        });

        const ctx = await browser.newContext({ viewport: { width: 320, height: 844 } });
        const page = await ctx.newPage();
        const errors = [];
        page.on('console', (m) => {
          if (m.type() === 'error') errors.push(m.text());
        });
        page.on('pageerror', (e) => errors.push(String(e)));

        await page.addInitScript((entries) => {
          if (sessionStorage.getItem('__v225_seeded') === '1') return;
          sessionStorage.setItem('__v225_seeded', '1');
          for (const [k, v] of entries) localStorage.setItem(k, v);
        }, seed);

        await page.goto(origin, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => !document.body.hasAttribute('data-app-loading'));

        for (const vp of viewports) {
          await page.setViewportSize({ width: vp.width, height: vp.height });
          await page.click('#badge-intake');
          await page.waitForSelector('#panel-intake:not(.hidden)');

          // Check Intake + Topbar context button at 320px
          const intakeCheck = await page.evaluate(
            ({ mobile }) => {
              const overflow = document.documentElement.scrollWidth - window.innerWidth;
              const ctxBtn = document
                .getElementById('btn-open-home-context')
                ?.getBoundingClientRect();
              const orderEl = document.querySelector('.wide-photo-order');
              const removeEl = document.querySelector('.wide-photo-remove');
              const orderColor = orderEl ? window.getComputedStyle(orderEl).color : '';
              const removeBox = removeEl ? removeEl.getBoundingClientRect() : null;
              const titles = document.querySelectorAll('[title]').length;
              return {
                overflow,
                ctxW: ctxBtn ? ctxBtn.width : 0,
                ctxH: ctxBtn ? ctxBtn.height : 0,
                orderColor,
                removeW: removeBox ? removeBox.width : 44,
                removeH: removeBox ? removeBox.height : 44,
                titles,
                mobile,
              };
            },
            { mobile: vp.mobile }
          );
          assert.ok(
            intakeCheck.overflow <= 1,
            `Overflow em Intake (${locale}/${th.name}/${vp.width}): ${intakeCheck.overflow}`
          );
          assert.equal(intakeCheck.titles, 0);
          if (vp.width === 320) {
            assert.ok(
              intakeCheck.ctxW >= 200 && intakeCheck.ctxH >= 43.5,
              `#btn-open-home-context esmagado em 320px: ${intakeCheck.ctxW}x${intakeCheck.ctxH}`
            );
          }
          if (intakeCheck.orderColor) {
            assert.equal(intakeCheck.orderColor, 'rgb(255, 255, 255)');
          }
          assert.ok(intakeCheck.removeW >= 43.5 && intakeCheck.removeH >= 43.5);

          // Check Settings active theme button contrast
          await page.click('#btn-open-settings');
          await page.waitForSelector('#panel-settings:not(.hidden)');
          const settingsCheck = await page.evaluate(() => {
            const activeBtn = document.querySelector('.theme-mode-btn[aria-checked="true"]');
            const fg = activeBtn ? window.getComputedStyle(activeBtn).color : '';
            const infoBtn = document.querySelector('#panel-settings .info-tip-btn');
            const infoBox = infoBtn ? infoBtn.getBoundingClientRect() : { width: 44, height: 44 };
            return {
              fg,
              infoW: infoBox.width,
              infoH: infoBox.height,
              overflow: document.documentElement.scrollWidth - window.innerWidth,
            };
          });
          assert.equal(
            settingsCheck.fg,
            'rgb(255, 255, 255)',
            `Botão ativo de tema perdeu texto branco em ${th.name}`
          );
          assert.ok(settingsCheck.infoW >= 43.5 && settingsCheck.infoH >= 43.5);
          assert.ok(settingsCheck.overflow <= 1);
          await page.click('#btn-settings-back');
        }
        assert.equal(errors.length, 0, `Erros de console: ${errors.join('; ')}`);
        await ctx.close();
      }
    }
  });

  it('P1-12 + P2-08: zero colisões de texto SVG nas elevações/perfil e zero colunas PDF 100% vazias', async () => {
    let wallSess = buildRichRoomSession();
    wallSess = addSurveyProject(wallSess, { name: 'Painel TV Sala', kind: 'wall' });
    wallSess = applyInterventionPreset(wallSess, 'tv_panel');
    wallSess = updateSurveyProject(wallSess, { ceiling: 'lining', electricalCount: 2 });
    for (const st of measureStepsForSession(wallSess)) {
      if (st.kind !== 'measure') continue;
      const bare = st.id.split('::')[1] || st.id;
      if (bare.endsWith('function')) continue;
      let v = 1200;
      if (/width/.test(bare)) v = 2400;
      if (/height/.test(bare)) v = 2500;
      if (/electrical_1_(x|position)/.test(bare)) v = 1200;
      if (/electrical_1_(y|height)/.test(bare)) v = 2420; // Perto do topo ("Teto")!
      if (/electrical_2_(x|position)/.test(bare)) v = 1200;
      if (/electrical_2_(y|height)/.test(bare)) v = 1250; // Perto do centro ("Parede")!
      wallSess = recordTripleMeasure(wallSess, st.id, v, v, v, '', undefined, {
        instrument: 'd9',
      }).session;
    }

    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    const html = buildIllustratedReportHtml(wallSess, measureStepsForSession(wallSess), {
      includeFloorPlan: true,
      includePhoto: false,
    });
    await page.setContent(html, { waitUntil: 'load' });

    const audit = await page.evaluate(() => {
      const overlaps = [];
      document.querySelectorAll('svg').forEach((svg, idx) => {
        const texts = Array.from(svg.querySelectorAll('text'))
          .map((t) => ({ text: (t.textContent || '').trim(), r: t.getBoundingClientRect() }))
          .filter((t) => t.text && t.r.width > 0 && t.r.height > 0);
        for (let i = 0; i < texts.length; i++) {
          for (let j = i + 1; j < texts.length; j++) {
            const a = texts[i].r;
            const b = texts[j].r;
            const ix = Math.min(a.right, b.right) - Math.max(a.left, b.left);
            const iy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
            if (ix > 3 && iy > 3) {
              overlaps.push({ svg: idx, a: texts[i].text, b: texts[j].text });
            }
          }
        }
      });

      const emptyCols = [];
      document.querySelectorAll('table').forEach((tbl, tIdx) => {
        const ths = Array.from(tbl.querySelectorAll('thead th')).map((th) =>
          (th.textContent || '').trim()
        );
        const rows = Array.from(tbl.querySelectorAll('tbody tr'));
        if (!ths.length || !rows.length) return;
        for (let c = 0; c < ths.length; c++) {
          const allBlank = rows.every((r) => (r.children[c]?.textContent || '').trim() === '');
          const allDashDerived =
            ths[c] !== 'Projeto' &&
            rows.every((r) => {
              const v = (r.children[c]?.textContent || '').trim();
              return v === '' || v === '—' || v === '-';
            });
          if (allBlank || allDashDerived) emptyCols.push({ tIdx, header: ths[c] });
        }
      });
      return { overlaps, emptyCols };
    });

    assert.deepEqual(audit.overlaps, []);
    assert.deepEqual(audit.emptyCols, []);
    await ctx.close();
  });

  it('P1-10 + P2-07: exibe feedback em #copy-msg após troca de projeto e oferece Desfazer ao remover inclinação', async () => {
    let s = buildRichRoomSession();
    const roomProjId = 'whole';
    s = addSurveyProject(s, { name: 'Painel Extra', kind: 'wall' });
    const wallProjId = s.activeProjectId;
    s = selectSurveyProject(s, roomProjId);

    const seed = buildSeedStorage(s, { asbuildo_onboarding_done_v1: '1' });
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      acceptDownloads: true,
    });
    const page = await ctx.newPage();
    await page.addInitScript((entries) => {
      if (sessionStorage.getItem('__v225_lc') === '1') return;
      sessionStorage.setItem('__v225_lc', '1');
      for (const [k, v] of entries) localStorage.setItem(k, v);
    }, seed);

    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !document.body.hasAttribute('data-app-loading'));

    // Vai para 3 · Revisar, aplica busca na tabela e troca de projeto no mesmo cômodo
    await page.click('#badge-review');
    await page.waitForSelector('#panel-review:not(.hidden)');
    await page.click('#review-tab-measures');
    await page.evaluate(() => {
      document.querySelectorAll('#review-group-measures details').forEach((d) => {
        /** @type {HTMLDetailsElement} */ (d).open = true;
      });
    });
    await page.fill('#review-table-search', 'Parede 1');

    // Troca para Painel Extra e volta para Cômodo Completo via Home (Projetos do cômodo)
    await page.click('#btn-open-home-context');
    await page.waitForSelector('#panel-home:not(.hidden)');
    await page.click(`.library-open-survey[data-project-id="${wallProjId}"]`);
    await page.click('#btn-open-home-context');
    await page.waitForSelector('#panel-home:not(.hidden)');
    await page.click(`.library-open-survey[data-project-id="${roomProjId}"]`);
    await page.click('#badge-review');
    await page.click('#review-tab-measures');
    await page.evaluate(() => {
      document.querySelectorAll('#review-group-measures details').forEach((d) => {
        /** @type {HTMLDetailsElement} */ (d).open = true;
      });
    });
    const searchAfterSwitch = await page.inputValue('#review-table-search');
    assert.equal(searchAfterSwitch, '');

    // Remove inclinação -> toast Desfazer aparece e restaura ao clicar
    await page.evaluate(() => {
      document.querySelectorAll('#ceiling-slope-section details').forEach((d) => {
        /** @type {HTMLDetailsElement} */ (d).open = true;
      });
    });
    const beforeSlopes = await page.locator('.slope-del').count();
    assert.equal(beforeSlopes, 1);
    await page.click('.slope-del');
    await page.waitForSelector('#toast-host:not(.hidden) .app-toast-undo');
    await page.click('#toast-host .app-toast-undo');
    const afterUndoSlopes = await page.locator('.slope-del').count();
    assert.equal(afterUndoSlopes, 1);

    // Exporta pacote ZIP após troca de projeto -> #copy-msg fica visível!
    await page.click('#review-tab-export');
    await page.evaluate(() => {
      document.querySelectorAll('#review-group-export details').forEach((d) => {
        /** @type {HTMLDetailsElement} */ (d).open = true;
      });
    });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btn-survey-pack')]);
    assert.ok(dl.suggestedFilename().endsWith('.zip'));
    const copyMsgVisible = await page.evaluate(() => {
      const el = document.getElementById('copy-msg');
      return Boolean(
        el && !el.classList.contains('hidden') && (el.textContent || '').trim().length > 0
      );
    });
    assert.equal(copyMsgVisible, true);

    await ctx.close();
  });
});
