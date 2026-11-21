/**
 * Auditoria Integral de UX/UI e Arquitetura de Navegação — Fase 2 & 3 (Captura Automatizada)
 * Executa percurso real completo no Asbuildo em Desktop (1440x900) e Mobile (390x844),
 * capturando telas, estados condicionais, menus, modais, editores vetoriais, temas e i18n,
 * além de telemetria de layout, densidade cognitiva, alvos de toque, console e rede.
 *
 * Isolamento total: usa porta efêmera 127.0.0.1:0 + syncStore em os.tmpdir() (removido ao final)
 * + interceptação de /api/ai/* com dados sintéticos determinísticos (zero mutação em produção).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../../scripts/dev-server.mjs';
import { createSyncStore } from '../../scripts/sync-store.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const AUDIT_DIR = __dirname;
const SCREENSHOTS_DIR = path.join(AUDIT_DIR, 'screenshots');
const TEST_SYNC_TOKEN = 'ux-audit-safe-token-2026-isolated';

const VIEWPORTS = [
  { key: 'desktop', label: '1440x900', width: 1440, height: 900 },
  { key: 'mobile', label: '390x844', width: 390, height: 844 },
];

/**
 * Gera PNG sintético realista (perspectiva arquitetônica de ambiente / parede / croqui)
 * via canvas do próprio navegador para upload não sensível.
 */
async function generateSyntheticImages(page) {
  return page.evaluate(() => {
    function makeRoomPng(variant) {
      const c = document.createElement('canvas');
      c.width = 960;
      c.height = 640;
      const ctx = c.getContext('2d');
      if (variant === 'sketch') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, 960, 640);
        ctx.strokeStyle = '#1b2430';
        ctx.lineWidth = 3;
      } else {
        const grad = ctx.createLinearGradient(0, 0, 0, 640);
        grad.addColorStop(0, variant === 'wall2' ? '#d8e2ec' : '#e6dfd5');
        grad.addColorStop(0.72, variant === 'wall2' ? '#bcccdc' : '#d3c7b8');
        grad.addColorStop(0.73, '#8c7a6b');
        grad.addColorStop(1, '#6e5d4f');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 960, 640);
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 3;
      }
      // Room perspective lines
      ctx.strokeRect(110, 70, 740, 410);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(110, 70);
      ctx.moveTo(960, 0);
      ctx.lineTo(850, 70);
      ctx.moveTo(0, 640);
      ctx.lineTo(110, 480);
      ctx.moveTo(960, 640);
      ctx.lineTo(850, 480);
      ctx.stroke();

      if (variant !== 'wall2') {
        // Window + Countertop + Sink
        ctx.fillStyle = variant === 'sketch' ? '#ffffff' : '#bae6fd';
        ctx.fillRect(360, 130, 240, 140);
        ctx.strokeRect(360, 130, 240, 140);
        ctx.beginPath();
        ctx.moveTo(480, 130);
        ctx.lineTo(480, 270);
        ctx.stroke();

        ctx.fillStyle = variant === 'sketch' ? '#f8fafc' : '#cbd5e1';
        ctx.fillRect(150, 320, 660, 160);
        ctx.strokeRect(150, 320, 660, 160);
        // Cabinet doors
        for (let x = 280; x < 800; x += 135) {
          ctx.beginPath();
          ctx.moveTo(x, 345);
          ctx.lineTo(x, 480);
          ctx.stroke();
        }
      } else {
        // Door + Pillar + Electrical outlets
        ctx.fillStyle = '#92400e';
        ctx.fillRect(190, 140, 140, 340);
        ctx.strokeRect(190, 140, 140, 340);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(720, 70, 90, 410);
        ctx.strokeRect(720, 70, 90, 410);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(520, 370, 26, 18);
        ctx.strokeRect(520, 370, 26, 18);
      }

      // Label stamp (synthetic test marker)
      ctx.fillStyle = variant === 'sketch' ? '#0f172a' : 'rgba(15, 20, 25, 0.78)';
      ctx.fillRect(125, 85, 310, 34);
      ctx.fillStyle = variant === 'sketch' ? '#ffffff' : '#f8fafc';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText(
        variant === 'sketch'
          ? 'CROQUI SINTETICO IA - PAREDE P1'
          : variant === 'wall2'
            ? 'FOTO SINTETICA P2 - ENTRADA / PILAR'
            : 'FOTO SINTETICA P1 - BANCADA / JANELA',
        136,
        107
      );
      return c.toDataURL('image/jpeg', 0.88);
    }

    return {
      wide1: makeRoomPng('wall1'),
      wide2: makeRoomPng('wall2'),
      sketch1: makeRoomPng('sketch'),
    };
  });
}

function dataUrlToBuffer(dataUrl) {
  const base64 = dataUrl.split(',')[1] || '';
  return Buffer.from(base64, 'base64');
}

/**
 * Coleta métricas reais de UX/UI, layout, densidade, acessibilidade e ergonomia na tela atual.
 */
async function collectDomTelemetry(page) {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const docEl = document.documentElement;
    const scrollWidth = docEl.scrollWidth;
    const scrollHeight = Math.max(docEl.scrollHeight, document.body?.scrollHeight || 0);
    const hasHorizontalOverflow = scrollWidth > vw + 1;

    const isVisible = (el) => {
      if (!el || !(el instanceof HTMLElement)) return false;
      if (el.hidden || el.closest('[hidden], .hidden')) return false;
      const st = window.getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0)
        return false;
      const r = el.getBoundingClientRect();
      return r.width > 1 && r.height > 1;
    };

    const openDialog = Array.from(
      document.querySelectorAll('dialog[open], [role="dialog"][aria-modal="true"]')
    ).find((el) => isVisible(el));

    const activeRoot =
      openDialog ||
      Array.from(document.querySelectorAll('main > section.card')).find((el) => isVisible(el)) ||
      document.body;

    const rootRect = activeRoot.getBoundingClientRect();
    const horizontalFillRatio = Number(Math.min(1, rootRect.width / vw).toFixed(3));

    const interactives = Array.from(
      activeRoot.querySelectorAll(
        'button, a[href], input:not([type="hidden"]):not(.sr-only), select, textarea, summary, [role="button"], [role="tab"]'
      )
    ).filter((el) => isVisible(el) && !el.classList.contains('sr-only'));

    const infoTips = Array.from(activeRoot.querySelectorAll('button.info-tip-btn')).filter((el) =>
      isVisible(el)
    );
    const openDetails = Array.from(activeRoot.querySelectorAll('details[open]')).filter((el) =>
      isVisible(el)
    );
    const closedDetails = Array.from(activeRoot.querySelectorAll('details:not([open])')).filter(
      (el) => isVisible(el)
    );

    const undersized44 = [];
    const undersized24 = [];
    for (const el of interactives) {
      if (el.classList.contains('info-tip-btn')) continue; // has ::before -0.4rem hit expansion (~40px)
      const r = el.getBoundingClientRect();
      const label = (
        el.getAttribute('aria-label') ||
        el.textContent ||
        el.getAttribute('id') ||
        el.tagName
      )
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 48);
      if (r.width < 44 || r.height < 44) {
        undersized44.push({
          tag: el.tagName.toLowerCase(),
          id: el.id || null,
          label,
          w: Math.round(r.width),
          h: Math.round(r.height),
        });
      }
      if (r.width < 24 || r.height < 24) {
        undersized24.push({
          tag: el.tagName.toLowerCase(),
          id: el.id || null,
          label,
          w: Math.round(r.width),
          h: Math.round(r.height),
        });
      }
    }

    const tablesOverflowing = Array.from(activeRoot.querySelectorAll('.table-wrap')).filter((wrap) => {
      if (!isVisible(wrap)) return false;
      const tbl = wrap.querySelector('table');
      return tbl ? tbl.scrollWidth > wrap.clientWidth + 2 : false;
    }).length;

    const topbarRect = document.getElementById('app-topbar')?.getBoundingClientRect();
    const fixedBars = ['scope-sticky-footer', 'field-action-bar', 'pro-action-bar']
      .map((id) => document.getElementById(id))
      .filter((el) => el && isVisible(el))
      .map((el) => ({ id: el.id, h: Math.round(el.getBoundingClientRect().height) }));

    return {
      url: window.location.pathname + window.location.search + window.location.hash,
      bodyView: document.body.dataset.view || '',
      sunMode: document.body.classList.contains('sun-mode'),
      expertMode: document.body.classList.contains('expert-mode'),
      focusedProjectMode: document.body.classList.contains('focused-survey-project'),
      viewportWidth: vw,
      viewportHeight: vh,
      scrollWidth,
      scrollHeight,
      foldMultiple: Number((scrollHeight / vh).toFixed(2)),
      hasHorizontalOverflow,
      activeContainerWidth: Math.round(rootRect.width),
      horizontalFillRatio,
      wastedDesktopSpacePct: Math.round((1 - horizontalFillRatio) * 100),
      topbarHeightPx: topbarRect ? Math.round(topbarRect.height) : 0,
      fixedBottomBars: fixedBars,
      interactiveCount: interactives.length,
      infoTipCount: infoTips.length,
      openDetailsCount: openDetails.length,
      closedDetailsCount: closedDetails.length,
      undersizedTouch44Count: undersized44.length,
      undersizedTouch44Sample: undersized44.slice(0, 6),
      undersizedWcag24Count: undersized24.length,
      undersizedWcag24Sample: undersized24.slice(0, 6),
      tablesHorizontalScrollCount: tablesOverflowing,
    };
  });
}

function csvEscape(val) {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

async function runViewportPass(browser, baseUrl, vp) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    locale: 'pt-BR',
  });
  const page = await context.newPage();

  const consoleLogs = [];
  const pageErrors = [];
  const failedRequests = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.type() === 'warning') {
      consoleLogs.push({ type: msg.type(), text: msg.text() });
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message || String(err));
  });
  page.on('requestfailed', (req) => {
    failedRequests.push({
      url: req.url(),
      method: req.method(),
      reason: req.failure()?.errorText || 'failed',
    });
  });

  // Synthetic deterministic AI proxy routes (no external xAI call, no .env leak)
  let syntheticSketchDataUrl = '';
  await context.route('**/api/ai/status', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json; charset=utf-8',
      body: JSON.stringify({
        configured: true,
        endpoint: 'xai-default',
        chatModel: 'grok-4.7',
        imageModel: 'grok-imagine-image-2.0',
        message: 'xAI configurado (ambiente isolado de auditoria UX).',
      }),
    });
  });

  await context.route('**/api/ai/pipeline', async (route) => {
    const reqBody = JSON.parse(route.request().postData() || '{}');
    const images = Array.isArray(reqBody.images) ? reqBody.images : [];
    await route.fulfill({
      status: 200,
      contentType: 'application/json; charset=utf-8',
      body: JSON.stringify({
        ok: true,
        clarified: images.map((_, idx) => ({
          dataUrl: syntheticSketchDataUrl || images[idx],
          fileName: `croqui-imagine-${idx + 1}.jpg`,
        })),
        analysis: {
          schemaVersion: 1,
          summary:
            'Ambiente de cozinha com bancada úmida, janela sobre pia, ponto de geladeira, torre quente e tomadas na parede principal.',
          confidence: 0.91,
          elements: {
            fridge: { present: true, count: 1 },
            stove: { present: true, count: 1 },
            countertop: { present: true, count: 2 },
            outlet: { present: true, count: 4 },
            pillar: { present: true, count: 1 },
          },
          omitModules: ['curtains'],
        },
      }),
    });
  });

  const records = [];
  let logCursor = 0;
  let errCursor = 0;
  let netCursor = 0;

  async function captureState({
    id,
    module,
    pageName,
    state,
    virtualRoute,
    purpose,
    fullPage = true,
  }) {
    await page.waitForTimeout(120);
    const modDir = path.join(SCREENSHOTS_DIR, module);
    fs.mkdirSync(modDir, { recursive: true });
    const fileName = `${pageName}__${state}__${vp.key}.png`;
    const absPath = path.join(modDir, fileName);
    const relPath = `screenshots/${module}/${fileName}`;

    await page.screenshot({ path: absPath, fullPage });
    const dom = await collectDomTelemetry(page);
    const newLogs = consoleLogs.slice(logCursor);
    const newErrs = pageErrors.slice(errCursor);
    const newFailed = failedRequests.slice(netCursor);
    logCursor = consoleLogs.length;
    errCursor = pageErrors.length;
    netCursor = failedRequests.length;

    records.push({
      id: `${id}__${vp.key}`,
      baseId: id,
      module,
      page: pageName,
      state,
      route: virtualRoute,
      viewport: vp.label,
      viewportKey: vp.key,
      purpose,
      screenshot: relPath,
      status: 'CAPTURED',
      fullPage,
      telemetry: dom,
      consoleIssues: newLogs,
      pageErrors: newErrs,
      networkFailures: newFailed,
    });
  }

  // ---------------------------------------------------------------------------
  // BOOT & SYNTHETIC ASSETS
  // ---------------------------------------------------------------------------
  await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
  await page.waitForSelector('body:not([data-app-loading])');
  const imgs = await generateSyntheticImages(page);
  syntheticSketchDataUrl = imgs.sketch1;
  const wide1Buf = dataUrlToBuffer(imgs.wide1);
  const wide2Buf = dataUrlToBuffer(imgs.wide2);

  // ---------------------------------------------------------------------------
  // MÓDULO 00: ONBOARDING & BANNERS DE SISTEMA
  // ---------------------------------------------------------------------------
  await captureState({
    id: 'S01',
    module: '00-onboarding-banners',
    pageName: 'intake',
    state: '01-first-run-onboarding-banner',
    virtualRoute: '/ [view=intake, firstRun=true]',
    purpose: 'Primeira execução com banner não-bloqueante de preferências iniciais e Escopo vazio',
  });

  await page.click('#btn-onboarding-open');
  await page.waitForSelector('#onboarding-dialog:not(.hidden)');
  await captureState({
    id: 'S02',
    module: '00-onboarding-banners',
    pageName: 'onboarding-dialog',
    state: '02-preferences-modal',
    virtualRoute: '/ [dialog=onboarding-dialog]',
    purpose: 'Modal de onboarding com 4 preferências rápidas (unidade, tolerância, chapa e fita)',
    fullPage: false,
  });
  await page.click('#btn-onboarding-start');
  await page.waitForSelector('#onboarding-dialog.hidden', { state: 'attached' });

  // Trigger offline banner + expert mode suggestion banner state for inspection
  await context.setOffline(true);
  await page.evaluate(() => {
    window.dispatchEvent(new Event('offline'));
    const exp = document.getElementById('expert-mode-suggest-banner');
    if (exp) {
      exp.classList.remove('hidden');
      exp.removeAttribute('hidden');
    }
  });
  await captureState({
    id: 'S03',
    module: '00-onboarding-banners',
    pageName: 'banners',
    state: '03-offline-and-expert-suggest',
    virtualRoute: '/ [banners=offline+expert-suggest]',
    purpose: 'Banners globais de operação offline e sugestão automática de Modo Experiente',
    fullPage: false,
  });
  await context.setOffline(false);
  await page.evaluate(() => {
    window.dispatchEvent(new Event('online'));
    const exp = document.getElementById('expert-mode-suggest-banner');
    if (exp) {
      exp.classList.add('hidden');
      exp.setAttribute('hidden', '');
    }
  });

  // ---------------------------------------------------------------------------
  // MÓDULO 01: HOME / BIBLIOTECA (OBRAS › CÔMODOS › PROJETOS & SYNC)
  // ---------------------------------------------------------------------------
  await page.click('#btn-open-home');
  await page.waitForSelector('#panel-home:not(.hidden)');
  await captureState({
    id: 'S04',
    module: '01-home-library',
    pageName: 'home',
    state: '01-empty-state',
    virtualRoute: '/ [view=home, entries=0]',
    purpose: 'Tela Obras e cômodos em estado vazio (ilustração + passo a passo + painel Sync)',
  });

  // Modal Nova Obra + erro de validação vazio
  await page.click('#btn-new-project');
  await page.waitForSelector('#new-project-dialog:not(.hidden)');
  await page.click('#btn-new-project-confirm'); // dispara erro de nome obrigatório
  await captureState({
    id: 'S05',
    module: '01-home-library',
    pageName: 'new-project-dialog',
    state: '02-modal-and-validation',
    virtualRoute: '/ [view=home, dialog=new-project-dialog]',
    purpose: 'Modal Nova obra com estado de erro de validação ao confirmar sem nome',
    fullPage: false,
  });

  // Preencher Obra "Residencial Aurora - Apt 802" -> encadeia modal Novo Cômodo
  await page.fill('#new-project-name', 'Residencial Aurora - Apt 802');
  await page.click('#btn-new-project-confirm');
  await page.waitForSelector('#new-env-dialog:not(.hidden)');
  await page.click('.new-env-chip[data-name="Banheiro"]');
  await page.selectOption('#new-env-kind', 'sink');
  await page.fill('#new-env-project-name', 'Gabinete sob bancada');
  await captureState({
    id: 'S06',
    module: '01-home-library',
    pageName: 'new-env-dialog',
    state: '03-modal-with-project-kind',
    virtualRoute: '/ [dialog=new-env-dialog, kind=sink]',
    purpose: 'Modal Novo cômodo encadeado à Obra com chips rápidos e Primeiro Projeto selecionado',
    fullPage: false,
  });
  await page.click('#btn-new-env-confirm');
  await page.waitForSelector('#panel-intake:not(.hidden)');

  // Criar mais ambientes para popular a hierarquia (Obra 2 + Coleta Geral + Cozinha Gourmet principal)
  await page.click('#btn-open-home');
  await page.waitForSelector('#panel-home:not(.hidden)');
  await page.click('#btn-new-project');
  await page.fill('#new-project-name', 'Casa Jardim Botânico');
  await page.click('#btn-new-project-confirm');
  await page.waitForSelector('#new-env-dialog:not(.hidden)');
  await page.fill('#new-env-name', 'Sala Estar Integrada');
  await page.selectOption('#new-env-kind', 'curtain');
  await page.fill('#new-env-project-name', 'Cortineiro Varanda');
  await page.click('#btn-new-env-confirm');
  await page.waitForSelector('#panel-intake:not(.hidden)');

  // Criar Cômodo principal "Cozinha Gourmet" na Obra "Residencial Aurora - Apt 802"
  await page.click('#btn-open-home');
  await page.waitForSelector('#panel-home:not(.hidden)');
  const auroraVal = await page.evaluate(() => {
    const sel = document.getElementById('new-env-project');
    return sel ? sel.value : '';
  });
  await page.click('#btn-new-environment');
  await page.waitForSelector('#new-env-dialog:not(.hidden)');
  await page.evaluate(() => {
    const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById('new-env-project'));
    if (!sel) return;
    const opt = Array.from(sel.options).find((o) => o.textContent?.includes('Aurora'));
    if (opt) sel.value = opt.value;
  });
  await page.fill('#new-env-name', 'Cozinha Gourmet');
  await page.selectOption('#new-env-kind', 'room');
  await page.click('#btn-new-env-confirm');
  await page.waitForSelector('#panel-intake:not(.hidden)');
  void auroraVal;

  // ---------------------------------------------------------------------------
  // MÓDULO 02: ESCOPO / INTAKE (GATE, ABRANGÊNCIA, PROJETOS, INTERVENÇÃO, IA)
  // ---------------------------------------------------------------------------
  // Testar Gate obrigatório (sem foto ainda -> clicar Continuar a medir gera erro)
  await page.click('#btn-start');
  await captureState({
    id: 'S10',
    module: '02-intake-scope',
    pageName: 'intake',
    state: '01-gate-validation-error',
    virtualRoute: '/ [view=intake, error=missing-photo]',
    purpose: 'Bloqueio do gate de Escopo ao tentar iniciar medição sem foto ampla obrigatória',
  });

  // Alternar Abrangência para "Imóvel inteiro" + Estratégia "Fila de ambientes isolados"
  await page.click('#scope-extent-work');
  await page.click('#scope-group-queue');
  await captureState({
    id: 'S11',
    module: '02-intake-scope',
    pageName: 'intake',
    state: '02-property-extent-strategy',
    virtualRoute: '/ [view=intake, extent=work, strategy=room_queue]',
    purpose: 'Escopo configurado como Imóvel inteiro exibindo Estratégia e fila de cômodos da obra',
  });
  // Voltar para Cômodo isolado e restaurar nome "Cozinha Gourmet"
  await page.click('#scope-extent-room');
  await page.fill('#room-name', 'Cozinha Gourmet');

  // Anexar 2 fotos amplas sintéticas
  await page.setInputFiles('#photo-input-gallery', [
    { name: 'p1-bancada-janela.jpg', mimeType: 'image/jpeg', buffer: wide1Buf },
    { name: 'p2-entrada-pilar.jpg', mimeType: 'image/jpeg', buffer: wide2Buf },
  ]);
  await page.waitForFunction(
    () => document.querySelectorAll('#wide-photo-gallery .wide-photo-thumb').length === 2
  );

  // Definir responsável + adicionar projetos específicos (Parede e Cortina) neste cômodo
  await page.evaluate(() => {
    const d = /** @type {HTMLDetailsElement|null} */ (
      document.getElementById('intake-adjust-later')
    );
    if (d) d.open = true;
  });
  await page.fill('#surveyor', 'Arq. Marina Costa');
  await page.evaluate(() => {
    const d = /** @type {HTMLDetailsElement|null} */ (
      document.getElementById('intake-adjust-later')
    );
    if (d) d.open = false;
    window.scrollTo(0, 0);
  });

  // Abrir <details id="survey-project-create"> para mostrar formulário de criação de projeto
  await page.evaluate(() => {
    const d = /** @type {HTMLDetailsElement|null} */ (
      document.getElementById('survey-project-create')
    );
    if (d) d.open = true;
  });
  await captureState({
    id: 'S12',
    module: '02-intake-scope',
    pageName: 'intake',
    state: '03-populated-room-and-projects',
    virtualRoute: '/ [view=intake, project=whole, photos=2]',
    purpose: 'Escopo preenchido com responsável, obra, projetos do local, 2 fotos amplas e barra fixa',
  });

  // Criar projeto "Parede da Bancada" (kind=wall) para inspecionar o formulário de Intervenção de 10 campos
  await page.selectOption('#survey-project-kind', 'wall');
  await page.fill('#survey-project-new-name', 'Parede da Bancada');
  await page.click('#survey-project-add');
  await page.waitForSelector('#lev-placement');
  await page.selectOption('#lev-placement', 'cavity');
  await page.selectOption('#lev-sides', 'fit');
  await page.selectOption('#lev-top', 'fit');
  await page.selectOption('#lev-bb-present', 'yes');
  await page.selectOption('#lev-bb-inter', 'yes');
  await page.click('[data-count-target="survey-project-openings"][data-count-delta="1"]');
  await page.click('[data-count-target="survey-project-obstacles"][data-count-delta="1"]');
  await captureState({
    id: 'S13',
    module: '02-intake-scope',
    pageName: 'intake',
    state: '04-focused-wall-intervention',
    virtualRoute: '/ [view=intake, projectKind=wall]',
    purpose: 'Editor de projeto Parede ou trecho com questionário adaptativo de 10 campos de intervenção',
  });

  // Criar projeto "Cortina da Janela" (kind=curtain) para inspecionar Forro e Cortineiro
  await page.evaluate(() => {
    const d = /** @type {HTMLDetailsElement|null} */ (
      document.getElementById('survey-project-create')
    );
    if (d) d.open = true;
  });
  await page.selectOption('#survey-project-kind', 'curtain');
  await page.fill('#survey-project-new-name', 'Cortina da Janela');
  await page.click('#survey-project-add');
  await page.waitForSelector('#survey-project-ceiling');
  await page.selectOption('#survey-project-ceiling', 'recess');
  await page.selectOption('#survey-project-mounting', 'ceiling');
  await captureState({
    id: 'S14',
    module: '02-intake-scope',
    pageName: 'intake',
    state: '05-focused-curtain-ceiling',
    virtualRoute: '/ [view=intake, projectKind=curtain]',
    purpose: 'Editor de projeto Cortina de tecido com opções de forro/cortineiro e verificação de instalação',
  });

  // Retomar "Levantamento completo" (whole) para inspecionar "Ajustar depois" completo + IA de escopo
  await page.click('.survey-project-open[data-project-id="whole"]');
  await page.evaluate(() => {
    for (const id of [
      'intake-adjust-later',
      'survey-document-panel',
      'custom-profile-options',
      'scope-advanced',
    ]) {
      const el = /** @type {HTMLDetailsElement|null} */ (document.getElementById(id));
      if (el) el.open = true;
    }
  });
  await page.selectOption('#survey-type', 'final');
  await page.selectOption('#work-floor', 'subfloor'); // exibe espessura prevista do piso acabado
  await page.fill('#finished-floor-thickness', '14');
  await page.click('label[for="pending-finish-stone"]');
  await page.selectOption('#cfg-profile', 'kitchen'); // exibe smart nudge Cozinha isolada <-> integrada
  await page.fill(
    '#description',
    'Cozinha gourmet com bancada em granito São Gabriel, cuba dupla e janela voltada para leste.'
  );
  await captureState({
    id: 'S15',
    module: '02-intake-scope',
    pageName: 'intake',
    state: '06-adjust-later-document-and-modules',
    virtualRoute: '/ [view=intake, adjustLater=open, profile=kitchen]',
    purpose: 'Seção Ajustar depois expandida: documento da visita, contrapiso, perfil c/ smart nudge, módulos e croqui SVG',
  });

  // Executar IA de escopo (com auto-aceite do confirm() de consentimento) e abrir painel de diff
  await page.evaluate(() => {
    const ai = /** @type {HTMLDetailsElement|null} */ (document.getElementById('ai-scope-panel'));
    if (ai) ai.open = true;
    const adv = /** @type {HTMLDetailsElement|null} */ (document.getElementById('scope-advanced'));
    if (adv) adv.open = false;
  });
  page.once('dialog', (dlg) => dlg.accept());
  await page.click('#btn-ai-pipeline');
  await page.waitForFunction(() => {
    const btn = /** @type {HTMLButtonElement|null} */ (document.getElementById('btn-ai-apply'));
    return Boolean(btn && !btn.disabled);
  });
  await page.click('#btn-ai-apply');
  await page.waitForSelector('#ai-diff-panel:not(.hidden)');
  await page.evaluate(() => {
    document.getElementById('ai-scope-panel')?.scrollIntoView({ block: 'start' });
  });
  await captureState({
    id: 'S16',
    module: '02-intake-scope',
    pageName: 'intake',
    state: '07-ai-scope-suggestions-diff',
    virtualRoute: '/ [view=intake, aiDiff=open]',
    purpose: 'Painel IA de Escopo após análise: diff seletivo de sugestões + galeria de croquis Imagine',
  });

  // Voltar rapidamente à Home para capturar a hierarquia populada, menu ⋯ e Sync!
  await page.click('#btn-open-home');
  await page.waitForSelector('#panel-home:not(.hidden)');
  // Concluir um projeto secundário e arquivar outro na Home para demonstrar todos os badges de ciclo de vida
  await page.evaluate(() => {
    const completeBtn = /** @type {HTMLButtonElement|null} */ (
      document.querySelector('.library-complete-survey')
    );
    completeBtn?.click();
  });
  await captureState({
    id: 'S07',
    module: '01-home-library',
    pageName: 'home',
    state: '04-populated-hierarchy',
    virtualRoute: '/ [view=home, obras=2, rooms=3]',
    purpose: 'Home populada com múltiplas Obras, Cômodos e Projetos em estados Iniciado / Concluído',
  });

  // Abrir menu "⋯" do primeiro card
  await page.click('.library-card-menu-btn');
  await captureState({
    id: 'S08',
    module: '01-home-library',
    pageName: 'home',
    state: '05-card-overflow-menu',
    virtualRoute: '/ [view=home, cardMenu=open]',
    purpose: 'Menu de ações secundárias (⋯) do card de cômodo aberto (Renomear, Mover de obra, Excluir)',
    fullPage: false,
  });
  await page.keyboard.press('Escape');

  // Expandir Sync (Atlas / LAN) e testar token isolado
  await page.fill('#sync-token', TEST_SYNC_TOKEN);
  await page.click('#btn-sync-status');
  await page.waitForFunction(() =>
    Boolean(document.getElementById('sync-status')?.textContent?.trim())
  );
  await page.evaluate(() => {
    const det = /** @type {HTMLDetailsElement|null} */ (
      document.querySelector('.sync-manual-details')
    );
    if (det) det.open = true;
    document.getElementById('sync-lan-panel')?.scrollIntoView({ block: 'start' });
  });
  await captureState({
    id: 'S09',
    module: '01-home-library',
    pageName: 'home',
    state: '06-sync-panel-expanded',
    virtualRoute: '/ [view=home, sync=expanded]',
    purpose: 'Painel Sync autenticado com token de teste e transferência manual (Enviar/Puxar) expandida',
    fullPage: false,
  });

  // Retornar ao cômodo ativo (Cozinha Gourmet) e entrar em 2 · Medir!
  await page.click('#btn-home-back');
  await page.waitForSelector('#panel-intake:not(.hidden)');

  // ---------------------------------------------------------------------------
  // MÓDULO 03: COLETA / GUIA DE MEDIDAS (PRO, PAREDE AVULSA, CATÁLOGO, FORMULÁRIO)
  // ---------------------------------------------------------------------------
  await page.click('#btn-start');
  await page.waitForSelector('#panel-guide:not(.hidden)');
  await captureState({
    id: 'S17',
    module: '03-guide-measure',
    pageName: 'guide-pro',
    state: '01-empty-sequence',
    virtualRoute: '/ [view=guided_measure, project=whole, walls=0]',
    purpose: 'Tela 2 · Medir (Levantamento completo) inicial: 0 paredes, coach + barra fixa inferior Pro',
  });

  // Etapa de preparação / convenção com campos de datum e croqui SVG (abrir details.free-guide-prep recolhido no Pro)
  await page.evaluate(() => {
    const prep = /** @type {HTMLDetailsElement|null} */ (
      document.querySelector('details.free-guide-prep')
    );
    if (prep) prep.open = true;
  });
  await page.click('.free-guide-row[data-step-id="setup_survey_convention"]');
  await page.waitForSelector('#guide-step-view:not(.hidden)');
  await page.fill('#free-notes', 'Origem marcada com fita crepe azul no batente esquerdo da entrada.');
  if (await page.locator('#datum-origin-note:visible').count()) {
    await page.fill('#datum-origin-note', 'Batente interno esquerdo da porta de entrada');
    await page.fill('#datum-level-label', 'NPA Porcelanato existente');
    await page.fill('#datum-level-mm', '0');
  }
  await captureState({
    id: 'S23',
    module: '03-guide-measure',
    pageName: 'guide-step',
    state: '07-note-convention-datum',
    virtualRoute: '/ [view=guided_measure, subview=form, step=setup_survey_convention]',
    purpose: 'Etapa de preparação Convenção de levantamento com notas, datum de nível e croqui P1…N',
  });
  await page.click('#btn-step-top-back');
  await page.waitForSelector('#pro-guide-view:not(.hidden)');

  // Adicionar Parede 1 -> abre formulário de medida da Parede 1
  await page.click('#pro-btn-add-wall');
  await page.waitForSelector('#guide-step-view:not(.hidden)');
  await page.fill('#r1', '3420');
  await page.fill('#r2', '3422');
  await page.fill('#r3', '3421');
  await page.click('#inst-d9');
  await page.fill('#design-mm', '3400');
  await page.fill('#measure-notes', 'Parede da bancada principal; revestimento cerâmico até o teto.');
  await page.click('#btn-field-confirm');
  // Avança para o Turn Picker da Parede 1!
  const stillInForm = await page.evaluate(
    () => !document.getElementById('guide-step-view')?.classList.contains('hidden')
  );
  if (!stillInForm) {
    await page.click('[data-turn-other]');
    await captureState({
      id: 'S19',
      module: '03-guide-measure',
      pageName: 'guide-pro',
      state: '03-corner-turn-picker',
      virtualRoute: '/ [view=guided_measure, proPending=turn]',
      purpose: 'Picker pós-parede no Modo Profissional: detalhes da parede, elementos e escolha de giro/ângulo',
    });
    await page.click('.pro-turn-default'); // À esquerda (90°)
  }

  // Medir Pé-direito padrão (vive dentro de details#pro-room-summary recolhido!) para habilitar elevações e capturar o formulário OK com didática aberta!
  await page.evaluate(() => {
    const sum = /** @type {HTMLDetailsElement|null} */ (
      document.getElementById('pro-room-summary')
    );
    if (sum) sum.open = true;
  });
  await page.click('[data-edit-id="pro_ceiling_height_default"]');
  await page.waitForSelector('#guide-step-view:not(.hidden)');
  await page.fill('#r1', '2620');
  await page.fill('#r2', '2622');
  await page.fill('#r3', '2621');
  await page.click('#inst-d9');
  await page.fill('#design-mm', '2600');
  await page.click('#btn-field-confirm');
  await page.waitForSelector('#pro-guide-view:not(.hidden)');
  await page.evaluate(() => {
    const sum = /** @type {HTMLDetailsElement|null} */ (
      document.getElementById('pro-room-summary')
    );
    if (sum) sum.open = true;
  });
  await page.click('[data-edit-id="pro_ceiling_height_default"]');
  await page.waitForSelector('#guide-step-view:not(.hidden)');
  await page.evaluate(() => {
    const infoBtn = document.getElementById('btn-step-info');
    if (infoBtn && infoBtn.getAttribute('aria-expanded') !== 'true') infoBtn.click();
    const undBtn = document.getElementById('btn-step-understand');
    if (undBtn && undBtn.getAttribute('aria-expanded') !== 'true') undBtn.click();
    const laserDet = /** @type {HTMLDetailsElement|null} */ (
      document.querySelector('details.laser-remote-capabilities')
    );
    if (laserDet) laserDet.open = true;
    window.scrollTo(0, 0);
  });
  await captureState({
    id: 'S24',
    module: '03-guide-measure',
    pageName: 'guide-step',
    state: '08-measure-ok-didactic-open',
    virtualRoute: '/ [view=guided_measure, subview=form, status=ok]',
    purpose: 'Formulário de medida confirmado (as-built + seguro) com painel didático, D9 Pro remoto e barra de polegar',
  });
  await page.click('#btn-step-top-back');
  await page.waitForSelector('#pro-guide-view:not(.hidden)');

  // Se S19 ainda não foi capturado (caso tenha continuado no form), garantimos captura ao editar giro
  if (!records.some((r) => r.baseId === 'S19')) {
    await page.click('[data-edit-turn]');
    await page.click('[data-turn-other]');
    await captureState({
      id: 'S19',
      module: '03-guide-measure',
      pageName: 'guide-pro',
      state: '03-corner-turn-picker',
      virtualRoute: '/ [view=guided_measure, proPending=turn]',
      purpose: 'Picker pós-parede no Modo Profissional: detalhes da parede, elementos e escolha de giro/ângulo',
    });
    await page.click('.pro-turn-default');
  }

  // Capturar Opening Type Picker (+ Abertura)
  await page.click('#pro-btn-add-opening');
  await page.evaluate(() => {
    const tech = /** @type {HTMLDetailsElement|null} */ (
      document.querySelector('details.pro-technical-elements')
    );
    if (tech) tech.open = true;
  });
  await captureState({
    id: 'S18',
    module: '03-guide-measure',
    pageName: 'guide-pro',
    state: '02-opening-type-picker',
    virtualRoute: '/ [view=guided_measure, proPending=openingType]',
    purpose: 'Picker de adição de abertura/elemento hospedado na parede (Porta, Janela, Nicho, Pia, Pontos técnicos)',
  });
  await page.click('.pro-picker-cancel'); // cancelar picker por um instante para completar as 4 paredes via domínio/UI

  // Popular paredes 2, 3, 4 + Janela + Porta + Pia + Rebaixo + Spread Recollect + Unmeasured para ter um ambiente completo realista!
  await page.click('#pro-btn-add-wall'); // Parede 2
  await page.waitForSelector('#guide-step-view:not(.hidden)');
  await page.fill('#r1', '2850');
  await page.fill('#r2', '2851');
  await page.fill('#r3', '2850');
  await page.click('#btn-field-confirm');
  await page.click('.pro-turn-default'); // 90 esq

  await page.click('#pro-btn-add-wall'); // Parede 3
  await page.waitForSelector('#guide-step-view:not(.hidden)');
  await page.fill('#r1', '3422');
  await page.fill('#r2', '3420');
  await page.fill('#r3', '3421');
  await page.click('#btn-field-confirm');
  await page.click('.pro-turn-default'); // 90 esq

  await page.click('#pro-btn-add-wall'); // Parede 4
  await page.waitForSelector('#guide-step-view:not(.hidden)');
  await page.fill('#r1', '2848');
  await page.fill('#r2', '2850');
  await page.fill('#r3', '2849');
  await page.click('#btn-field-confirm');
  await page.click('.pro-turn-continue'); // voltar ao resumo

  // Fechar perímetro!
  await page.click('#pro-btn-toggle-close');

  async function ensureProRoomOverview() {
    if (
      await page.evaluate(
        () => !document.getElementById('guide-step-view')?.classList.contains('hidden')
      )
    ) {
      await page.click('#btn-step-top-back');
    }
    await page.evaluate(() => {
      const summaryBack = /** @type {HTMLElement|null} */ (
        document.querySelector('[data-pro-summary], .pro-picker-cancel')
      );
      summaryBack?.click();
    });
    await page.waitForSelector('#pro-action-bar:not(.hidden)');
  }

  // Adicionar Janela e Pia na Parede 1 e ligar Rebaixo de teto + Prumo na Parede 1
  await page.evaluate(() => {
    const dropBtn = /** @type {HTMLButtonElement|null} */ (
      document.querySelector('[data-wall-detail="ceilingDrop"][data-wall-id="prow_1"]')
    );
    dropBtn?.click();
  });
  if (
    await page.evaluate(
      () => !document.getElementById('guide-step-view')?.classList.contains('hidden')
    )
  ) {
    await page.fill('#r1', '180');
    await page.fill('#r2', '182');
    await page.fill('#r3', '181');
    await page.click('#btn-field-confirm');
  }
  await ensureProRoomOverview();

  // Adicionar Pia/tanque na Parede 1 para mostrar #sink-assembly no percurso e #sink-review-report na Revisão
  await page.click('#pro-btn-add-opening');
  await page.click('[data-type="sink"]');
  if (await page.locator('[data-host-wall-id="prow_1"]').count()) {
    await page.click('[data-host-wall-id="prow_1"]');
  }
  await ensureProRoomOverview();

  // Adicionar Janela na Parede 1
  await page.click('#pro-btn-add-opening');
  await page.click('[data-type="window"]');
  if (await page.locator('[data-host-wall-id="prow_1"]').count()) {
    await page.click('[data-host-wall-id="prow_1"]');
  }
  await ensureProRoomOverview();
  // Expandir "+ Adicionar elemento" na lista de Outras medidas e abrir um ponto repeat (ex. Tomada ou Pilar)
  await page.evaluate(() => {
    const addDet = /** @type {HTMLDetailsElement|null} */ (
      document.querySelector('details.free-guide-add')
    );
    if (addDet) addDet.open = true;
    const sinkDet = /** @type {HTMLDetailsElement|null} */ (
      document.querySelector('.sink-assembly details')
    );
    if (sinkDet) sinkDet.open = true;
    const summaryDet = /** @type {HTMLDetailsElement|null} */ (
      document.getElementById('pro-room-summary')
    );
    if (summaryDet) summaryDet.open = true;
    window.scrollTo(0, 0);
  });

  await captureState({
    id: 'S20',
    module: '03-guide-measure',
    pageName: 'guide-pro',
    state: '04-populated-percurso-and-sink',
    virtualRoute: '/ [view=guided_measure, project=whole, walls=4, closed=true]',
    purpose: 'Percurso Profissional completo (4 paredes fechadas, planta 2D ao vivo, elevação, conjunto de pia e outras medidas)',
  });

  // Abrir ponto de repetição (ex.: tomada) para capturar RECOLLECT (spread alto + válvula Aceitar assim mesmo)
  await page.evaluate(() => {
    const addDet = /** @type {HTMLDetailsElement|null} */ (
      document.querySelector('details.free-guide-add')
    );
    if (addDet) addDet.open = true;
    const addOutlet = /** @type {HTMLButtonElement|null} */ (
      document.querySelector('.free-guide-add-row[data-count-key="outlet"], .free-guide-add-row')
    );
    addOutlet?.click();
  });
  if (
    await page.evaluate(() =>
      Boolean(document.getElementById('guide-step-view')?.classList.contains('hidden'))
    )
  ) {
    await page.evaluate(() => {
      document
        .querySelectorAll('#free-guide-list details.free-guide-section, #pro-guide-view details')
        .forEach((d) => (/** @type {HTMLDetailsElement} */ (d).open = true));
    });
    const anyStep = page.locator('#free-guide-list .free-guide-row:visible, [data-edit-id]:visible').first();
    await anyStep.click();
  }
  await page.waitForSelector('#guide-step-view:not(.hidden)');
  await page.fill('#r1', '1100');
  await page.fill('#r2', '1124');
  await page.fill('#r3', '1102');
  await page.click('#inst-d9');
  await page.click('#btn-field-confirm'); // Repeat spread = 24mm > 5mm -> bloqueia em RECOLLECT na própria etapa!
  await captureState({
    id: 'S25',
    module: '03-guide-measure',
    pageName: 'guide-step',
    state: '09-measure-recollect-spread-warn',
    virtualRoute: '/ [view=guided_measure, subview=form, status=recollect]',
    purpose: 'Estado de divergência (Spread > tolerância): alerta de recoleta + botão válvula de escape Aceitar assim mesmo',
  });
  // Usar "Aceitar assim mesmo" para registrar ressalva auditável na Revisão!
  const acceptSpread = page.locator('#btn-accept-spread:not(.hidden)');
  if (await acceptSpread.count()) {
    await acceptSpread.click();
  }
  await ensureProRoomOverview();

  // Abrir outro ponto para demonstrar NÃO MEDIDO (restrição documentada) + Anexo de Foto Cotada na etapa!
  await page.evaluate(() => {
    const addDet = /** @type {HTMLDetailsElement|null} */ (
      document.querySelector('details.free-guide-add')
    );
    if (addDet) addDet.open = true;
    const addPillar = /** @type {HTMLButtonElement|null} */ (
      document.querySelector('.free-guide-add-row[data-count-key="pillar"], .free-guide-add-row')
    );
    addPillar?.click();
  });
  if (
    await page.evaluate(() =>
      Boolean(document.getElementById('guide-step-view')?.classList.contains('hidden'))
    )
  ) {
    await page.evaluate(() => {
      document
        .querySelectorAll('#free-guide-list details.free-guide-section, #pro-guide-view details')
        .forEach((d) => (/** @type {HTMLDetailsElement} */ (d).open = true));
    });
    await page.locator('#free-guide-list .free-guide-row:visible, [data-edit-id]:visible').first().click();
  }
  const unmeasuredStepId = await page.evaluate(() => {
    const box = document.getElementById('final-box');
    return box?.dataset.measureId || '';
  });
  await page.waitForSelector('#guide-step-view:not(.hidden)');
  // Anexar foto na etapa (cria measurementPhoto no IndexedDB + botão Cotar!)
  await page.evaluate(() => {
    const infoAtt = document.querySelector('button[aria-controls="info-step-att"]');
    if (infoAtt && infoAtt.getAttribute('aria-expanded') !== 'true')
      /** @type {HTMLElement} */ (infoAtt).click();
  });
  // Precisamos acionar captureStepPhotoContext antes de setInputFiles em #step-photo-input-gallery
  await page.evaluate(() => {
    // clicar no botão dispara captureStepPhotoContext; interceptamos click no input oculto sem abrir OS picker
    const inp = document.getElementById('step-photo-input-gallery');
    if (inp) inp.addEventListener('click', (e) => e.preventDefault(), { once: true });
    document.getElementById('btn-step-photo-gallery')?.click();
  });
  await page.setInputFiles('#step-photo-input-gallery', [
    { name: 'detalhe-restricao-ponto.jpg', mimeType: 'image/jpeg', buffer: wide1Buf },
  ]);
  await page.waitForSelector('#step-photo-gallery .step-photo-thumb');

  // Clicar N/A -> NÃO MEDIDO · acesso impedido para mostrar #na-reason-chips + #unmeasured-form
  await page.click('#btn-measure-na');
  await page.click('[data-na-reason="inaccessible"]');
  await page.fill('#unmeasured-reason', 'Tubulação e registro ocultos atrás do gabinete fixo existente.');
  await captureState({
    id: 'S26',
    module: '03-guide-measure',
    pageName: 'guide-step',
    state: '10-measure-unmeasured-and-photos',
    virtualRoute: '/ [view=guided_measure, subview=form, status=unmeasured]',
    purpose: 'Fluxo N/A e NÃO MEDIDO (documentação de restrição + orientação de enquadramento + foto anexada na etapa)',
  });
  await page.click('#btn-save-unmeasured');

  // Aproveitar a foto da etapa recém-salva para abrir e capturar o Editor de Foto Cotada (dialog.measurement-photo-editor)!
  // Reabrir a etapa caso tenha voltado para a lista:
  if (
    await page.evaluate(() =>
      Boolean(document.getElementById('guide-step-view')?.classList.contains('hidden'))
    )
  ) {
    await page.evaluate((sid) => {
      document
        .querySelectorAll('#free-guide-list details.free-guide-section, #pro-guide-view details')
        .forEach((d) => (/** @type {HTMLDetailsElement} */ (d).open = true));
      const row = sid
        ? document.querySelector(`.free-guide-row[data-step-id="${sid}"], [data-edit-id="${sid}"]`)
        : document.querySelector('#free-guide-list .free-guide-row, [data-edit-id]');
      /** @type {HTMLElement|null} */ (row)?.click();
    }, unmeasuredStepId);
    await page.waitForSelector('#guide-step-view:not(.hidden)');
  }
  const quoteThumb = page.locator('#step-photo-gallery .measurement-photo-thumb').first();
  if (await quoteThumb.count()) {
    await quoteThumb.click();
    await page.waitForSelector('dialog.measurement-photo-editor[open]');
    // Adicionar uma cota vinculada à Parede 1 para mostrar a linha de cota A-B sobre a foto!
    const addDimBtn = page.locator('dialog.measurement-photo-editor button[data-action-label="Adicionar cota"]');
    if (await addDimBtn.count()) {
      await addDimBtn.click();
      await page.waitForTimeout(150);
    }
    await captureState({
      id: 'S34',
      module: '05-media-editors',
      pageName: 'measurement-photo-editor',
      state: '04-quoted-photo-dialog',
      virtualRoute: '/ [dialog=measurement-photo-editor]',
      purpose: 'Editor tela cheia de Foto Cotada (vínculo com medidas as-built/seguro e alças A–B vetoriais)',
      fullPage: false,
    });
    await page.click('dialog.measurement-photo-editor button[data-action-label="Fechar"]');
    await page.waitForSelector('dialog.measurement-photo-editor[open]', { state: 'detached' });
  }

  // Testar também as outras 2 variantes de 2 · Medir: Parede avulsa (focusedProWallView) e Projeto de catálogo (Cortina -> freeGuideView)!
  await page.click('#badge-intake');
  await page.waitForSelector('#panel-intake:not(.hidden)');
  // Abrir projeto Parede da Bancada
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('.survey-project-open'));
    const wallBtn = btns.find((b) => b.textContent?.includes('Parede da Bancada'));
    /** @type {HTMLElement|undefined} */ (wallBtn)?.click();
  });
  await page.click('#btn-start');
  await page.waitForSelector('#pro-focused-wall');
  await captureState({
    id: 'S21',
    module: '03-guide-measure',
    pageName: 'guide-wall',
    state: '05-focused-single-wall',
    virtualRoute: '/ [view=guided_measure, projectKind=wall]',
    purpose: 'Coleta focada de Parede avulsa (vista frontal do trecho + 4 categorias adaptativas colapsáveis)',
  });

  // Abrir projeto Cortina da Janela
  await page.click('#badge-intake');
  await page.waitForSelector('#panel-intake:not(.hidden)');
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('.survey-project-open'));
    const curBtn = btns.find((b) => b.textContent?.includes('Cortina da Janela'));
    /** @type {HTMLElement|undefined} */ (curBtn)?.click();
  });
  await page.click('#btn-start');
  await page.waitForSelector('#panel-guide:not(.hidden)');
  await captureState({
    id: 'S22',
    module: '03-guide-measure',
    pageName: 'guide-target',
    state: '06-focused-catalog-list',
    virtualRoute: '/ [view=guided_measure, projectKind=curtain]',
    purpose: 'Coleta focada por lista de seções para projetos específicos (Cortina, Persiana, Nicho, Pia)',
  });

  // Voltar ao Levantamento completo ("whole") para capturar Mídia/Editores e as 4 Abas da Revisão!
  await page.click('#badge-intake');
  await page.waitForSelector('#panel-intake:not(.hidden)');
  await page.click('.survey-project-open[data-project-id="whole"]');

  // ---------------------------------------------------------------------------
  // MÓDULO 05: MÍDIA, LIGHTBOX, GESTÃO DE EXCLUSÃO & EDITOR VETORIAL / CALIBRAÇÃO
  // ---------------------------------------------------------------------------
  // 1) Lightbox de foto ampla com seletor "Esta foto documenta"
  await page.locator('#wide-photo-gallery .wide-photo-open').first().click();
  await page.waitForSelector('#photo-lightbox:not(.hidden)');
  await captureState({
    id: 'S31',
    module: '05-media-editors',
    pageName: 'lightbox',
    state: '01-wide-photo-modal',
    virtualRoute: '/ [dialog=photo-lightbox, kind=wide]',
    purpose: 'Lightbox de foto ampla com navegação, vínculo de cobertura fotográfica e ações Baixar / Anotar / Excluir',
    fullPage: false,
  });

  // 2) Abrir Editor Vetorial / Calibração (dialog.photo-overlay-editor) clicando em ✎ Anotar no Lightbox!
  await page.click('#photo-lightbox-annotate');
  await page.waitForSelector('dialog.photo-overlay-editor[open]');
  await captureState({
    id: 'S33',
    module: '05-media-editors',
    pageName: 'photo-overlay-editor',
    state: '03-vector-calibration-dialog',
    virtualRoute: '/ [dialog=photo-overlay-editor]',
    purpose: 'Editor de campo em tela cheia (Mão, Pino, Seta, Cota, Caixa, Recorte, Calibração 2/4 cantos e Ajustes)',
    fullPage: false,
  });
  // Fechar photo-overlay-editor (botão rotulado "Concluir" em photoOverlayEditor.js:267)
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('dialog.photo-overlay-editor button'));
    const closeBtn = btns.find((b) => /^(Concluir|Fechar|Done|Close)$/i.test((b.textContent || '').trim()));
    /** @type {HTMLElement|undefined} */ (closeBtn)?.click();
  });
  await page.waitForSelector('dialog.photo-overlay-editor[open]', { state: 'detached' });
  // Fechar lightbox se ainda aberto
  await page.evaluate(() => {
    const lb = document.getElementById('photo-lightbox');
    if (lb && !lb.classList.contains('hidden')) {
      /** @type {HTMLElement|null} */ (lb.querySelector('[data-lightbox-close]'))?.click();
    }
  });

  // 3) Abrir Diálogo de Gestão de Exclusão de Original com Croquis (dialog.photo-management-dialog)
  await page.locator('#wide-photo-gallery .wide-photo-remove').first().click();
  await page.waitForSelector('dialog.photo-management-dialog[open]');
  await captureState({
    id: 'S32',
    module: '05-media-editors',
    pageName: 'photo-management-dialog',
    state: '02-delete-original-review-modal',
    virtualRoute: '/ [dialog=photo-management-dialog]',
    purpose: 'Diálogo protetor ao excluir foto original vinculada a croquis Imagine (preservar ou excluir filhos)',
    fullPage: false,
  });
  // Cancelar para preservar todas as fotos!
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('dialog.photo-management-dialog button'));
    const cancelBtn = btns.find((b) => /Cancelar|Cancel/i.test(b.textContent || ''));
    /** @type {HTMLElement|undefined} */ (cancelBtn)?.click();
  });
  await page.waitForSelector('dialog.photo-management-dialog[open]', { state: 'detached' });

  // ---------------------------------------------------------------------------
  // MÓDULO 04: REVISÃO & EXPORTAÇÃO (4 ABAS: CONFERÊNCIA, DESENHOS, MEDIDAS, EXPORTAR)
  // ---------------------------------------------------------------------------
  // Nota de auditoria (domShell.js:665): clicar em #badge-review a partir de 1·Escopo
  // redireciona silenciosamente para 2·Medir (reviewTabTargetFromStage('intake') === 'guided_measure'),
  // exigindo um segundo clique em #badge-review para efetivamente abrir 3·Revisar!
  await page.click('#badge-review');
  if (await page.evaluate(() => document.body.dataset.view !== 'review')) {
    await page.click('#badge-review');
  }
  await page.waitForSelector('#panel-review:not(.hidden)');

  // Aba 1: Conferência (Pendências, Cobertura Fotográfica, O que falta, Ofício, Critérios Técnicos)
  await page.click('#review-tab-check');
  await captureState({
    id: 'S27',
    module: '04-review-export',
    pageName: 'review',
    state: '01-tab-check-pendencies',
    virtualRoute: '/ [view=review, tab=check]',
    purpose: 'Revisão · Aba Conferência: pendências, cobertura fotográfica, checklist de etapas e completude de ofício',
  });

  // Criar Nova versão do levantamento (#btn-survey-revision) para gerar snapshot real na Central de Recuperação!
  await page.click('#btn-survey-revision');

  // Aba 2: Desenhos (Planta 2D à escala, Vista Frontal, Vista de Perfil, Layout Espacial, Intervenções)
  await page.click('#review-tab-drawings');
  // Cadastrar uma Intervenção (Armário) no painel #planning-zones-panel para mostrar cálculo de vão controlante!
  await page.evaluate(() => {
    const det = /** @type {HTMLDetailsElement|null} */ (
      document.querySelector('#planning-zones-panel details')
    );
    if (det) det.open = true;
  });
  const zoneLabelInput = page.locator('#planning-zones-panel input[type="text"]').first();
  if (await zoneLabelInput.count()) {
    await zoneLabelInput.fill('Bancada Inferior Cozinha');
    const firstCb = page.locator('#planning-zones-panel input[type="checkbox"]').first();
    if (await firstCb.count()) await firstCb.check();
    const saveZoneBtn = page.locator('#planning-zones-panel button').filter({ hasText: /Salvar|Adicionar/i }).first();
    if (await saveZoneBtn.count()) await saveZoneBtn.click();
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await captureState({
    id: 'S28',
    module: '04-review-export',
    pageName: 'review',
    state: '02-tab-drawings-plan-elevations',
    virtualRoute: '/ [view=review, tab=drawings]',
    purpose: 'Revisão · Aba Desenhos: planta 2D à escala, elevações frontal/perfil, áreas/forro e intervenções',
  });

  // Aba 3: Medidas (Tabela 10 colunas, Pia, Interferências, Esquadro, LxPxA, Auditoria, Piso, Prumo, Inclinação)
  await page.click('#review-tab-measures');
  await page.evaluate(() => window.scrollTo(0, 0));
  await captureState({
    id: 'S29',
    module: '04-review-export',
    pageName: 'review',
    state: '03-tab-measures-tables-slopes',
    virtualRoute: '/ [view=review, tab=measures]',
    purpose: 'Revisão · Aba Medidas: tabela de 10 colunas, relatório da pia, interferências, auditoria e inclinação',
  });

  // Aba 4: Exportar (Menu Exportar sessão aberto, Relatório ilustrado PDF + Assinatura, CAD/BIM/DXF/CSV)
  await page.click('#review-tab-export');
  await page.fill('#signature-signer-name', 'Cliente: Henrique Almeida');
  // Desenhar assinatura sintética no canvas
  await page.evaluate(() => {
    const c = /** @type {HTMLCanvasElement|null} */ (
      document.getElementById('signature-pad-canvas')
    );
    if (!c) return;
    const r = c.getBoundingClientRect();
    const mk = (type, x, y) =>
      new PointerEvent(type, {
        bubbles: true,
        clientX: r.left + x,
        clientY: r.top + y,
        pointerId: 1,
        isPrimary: true,
      });
    c.dispatchEvent(mk('pointerdown', 40, 90));
    c.dispatchEvent(mk('pointermove', 110, 55));
    c.dispatchEvent(mk('pointermove', 180, 105));
    c.dispatchEvent(mk('pointermove', 260, 70));
    c.dispatchEvent(mk('pointerup', 260, 70));
    window.scrollTo(0, 0);
  });
  await page.click('#btn-export-session-toggle');
  await captureState({
    id: 'S30',
    module: '04-review-export',
    pageName: 'review',
    state: '04-tab-export-pdf-cad',
    virtualRoute: '/ [view=review, tab=export, exportMenu=open]',
    purpose: 'Revisão · Aba Exportar: menu de arquivo de sessão, relatório PDF com assinatura e exportação CAD/DXF/CSV',
  });
  await page.keyboard.press('Escape');

  // ---------------------------------------------------------------------------
  // MÓDULO 06: AJUSTES, PRIVACIDADE, RECUPERAÇÃO (DIFF), MODO SOL, I18N & AJUDA
  // ---------------------------------------------------------------------------
  // Alterar uma medida rápida antes de abrir Ajustes para que "Comparar" (Modo Revisita) mostre diff real!
  await page.click('#badge-guide');
  await page.waitForSelector('#panel-guide:not(.hidden)');
  await page.evaluate(() => {
    const sum = /** @type {HTMLDetailsElement|null} */ (
      document.getElementById('pro-room-summary')
    );
    if (sum) sum.open = true;
  });
  await page.click('[data-edit-id="pro_ceiling_height_default"]');
  await page.waitForSelector('#guide-step-view:not(.hidden)');
  await page.fill('#r1', '2614');
  await page.fill('#r2', '2615');
  await page.fill('#r3', '2615');
  await page.click('#btn-field-confirm');

  // Abrir Ajustes (⚙)
  await page.click('#btn-open-settings');
  await page.waitForSelector('#panel-settings:not(.hidden)');
  await captureState({
    id: 'S35',
    module: '06-settings-help',
    pageName: 'settings',
    state: '01-standards-and-privacy',
    virtualRoute: '/ [view=settings, section=top]',
    purpose: 'Tela Ajustes: padrões SI/ABNT, parâmetros de marcenaria, Central de privacidade, Campo/tela, Backup e Recuperação',
  });

  // Acionar Comparar no snapshot na Central de Recuperação + abrir Glossário + abrir menu Exportar sessão de Ajustes
  await page.evaluate(() => {
    const cmp = /** @type {HTMLButtonElement|null} */ (document.querySelector('.recovery-compare'));
    cmp?.click();
    const gloss = /** @type {HTMLDetailsElement|null} */ (
      document.querySelector('details.settings-glossary-details')
    );
    if (gloss) gloss.open = true;
    document.getElementById('settings-data-backup')?.scrollIntoView({ block: 'start' });
  });
  await page.click('#btn-export-session-toggle-intake');
  await captureState({
    id: 'S36',
    module: '06-settings-help',
    pageName: 'settings',
    state: '02-backup-recovery-revisit-diff',
    virtualRoute: '/ [view=settings, recoveryDiff=open, glossary=open]',
    purpose: 'Dados e Backup, Central de Recuperação com tabela de diff do Modo Revisita e Glossário expandido',
    fullPage: false,
  });
  await page.keyboard.press('Escape');

  // Ativar Modo Sol (alto contraste para luz direta de obra) e capturar Guia Profissional em Modo Sol!
  await page.check('#cfg-sun-mode');
  await page.click('#btn-settings-back');
  await page.waitForSelector('#panel-guide:not(.hidden)');
  await captureState({
    id: 'S37',
    module: '06-settings-help',
    pageName: 'theme',
    state: '03-sun-mode-high-contrast',
    virtualRoute: '/ [view=guided_measure, theme=sun-mode]',
    purpose: 'Modo Sol ativo (tema claro de alto contraste + fonte 1.15rem + paleta solar nos desenhos SVG)',
  });

  // Desligar Modo Sol e ativar Locale en-US para validar cobertura bilíngue!
  await page.click('#btn-open-settings');
  await page.waitForSelector('#panel-settings:not(.hidden)');
  await page.uncheck('#cfg-sun-mode');
  await page.selectOption('#cfg-locale', 'en-US');
  await page.click('#btn-settings-back');
  await page.click('#badge-intake');
  await page.waitForSelector('#panel-intake:not(.hidden)');
  await captureState({
    id: 'S38',
    module: '06-settings-help',
    pageName: 'i18n',
    state: '04-english-locale',
    virtualRoute: '/ [view=intake, locale=en-US]',
    purpose: 'Interface com locale en-US ativo no Escopo para inspeção de consistência bilíngue e strings residuais',
  });

  // Voltar para pt-BR e abrir o Drawer Global de Ajuda (?) com busca ativa e tópico aberto
  await page.click('#btn-open-settings');
  await page.selectOption('#cfg-locale', 'pt-BR');
  await page.click('#btn-settings-back');
  await page.click('#btn-open-help');
  await page.waitForSelector('#help-drawer:not(.hidden)');
  const helpSearch = page.locator('#help-drawer .help-search-row input');
  if (await helpSearch.count()) {
    await helpSearch.fill('calibr');
  }
  await page.evaluate(() => {
    const firstVisibleTopic = Array.from(
      document.querySelectorAll('#help-drawer details.help-topic')
    ).find((el) => !el.hasAttribute('hidden'));
    if (firstVisibleTopic) /** @type {HTMLDetailsElement} */ (firstVisibleTopic).open = true;
  });
  await captureState({
    id: 'S39',
    module: '06-settings-help',
    pageName: 'help-drawer',
    state: '05-manual-and-search',
    virtualRoute: '/ [dialog=help-drawer, search=calibr]',
    purpose: 'Drawer global de Ajuda (?) com filtro de busca instantânea e tópico do manual expandido',
    fullPage: false,
  });

  await context.close();
  return {
    viewport: vp,
    records,
    totalConsoleLogs: consoleLogs,
    totalPageErrors: pageErrors,
    totalFailedRequests: failedRequests,
  };
}

async function main() {
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
  const tmpSyncDir = fs.mkdtempSync(path.join(os.tmpdir(), 'asbuildo-ux-audit-sync-'));
  const syncStore = createSyncStore(tmpSyncDir);
  const server = createAsbuildoServer({
    lanMode: false,
    syncLanMode: false,
    syncToken: TEST_SYNC_TOKEN,
    syncStore,
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = /** @type {import('node:net').AddressInfo} */ (server.address());
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  console.log(`[ux-audit] Isolated Asbuildo test server listening on ${baseUrl}`);

  const browser = await chromium.launch({ headless: true });
  try {
    const passes = [];
    for (const vp of VIEWPORTS) {
      console.log(`[ux-audit] Running full user journey for viewport: ${vp.key} (${vp.label})...`);
      const result = await runViewportPass(browser, baseUrl, vp);
      passes.push(result);
      console.log(
        `[ux-audit] Completed ${vp.key}: ${result.records.length} captures, ` +
          `${result.totalPageErrors.length} pageErrors, ${result.totalConsoleLogs.length} console warnings/errors.`
      );
    }

    const allCaptured = passes.flatMap((p) => p.records);
    // Sort by baseId then desktop before mobile
    allCaptured.sort((a, b) =>
      a.baseId === b.baseId
        ? a.viewportKey === 'desktop'
          ? -1
          : 1
        : a.baseId.localeCompare(b.baseId)
    );

    // Document explicitly validated inaccessible / retired / hardware-gated surfaces
    const inaccessibleSurfaces = [
      {
        id: 'INA01__all',
        module: '05-media-editors',
        page: 'photo-annotator',
        state: 'retired-raster-annotator-dom',
        route: '/#photo-annotator [DOM órfão em index.html:305-382]',
        viewport: 'all',
        purpose:
          'Antigo editor raster (#photo-annotator) permanece no HTML estático, mas wirePhotoAnnotator() é no-op desde o schema 8 (substituído por photoOverlayEditor)',
        screenshot: '',
        status: 'INACCESSIBLE_RETIRED_DOM',
      },
      {
        id: 'INA02__all',
        module: '02-intake-scope',
        page: 'scope-strategy-focus',
        state: 'retired-room-focus-chips',
        route: '/#scope-strategy-focus [oculto por scopeFunnelUi.js:79]',
        viewport: 'all',
        purpose:
          'Grupo de botões Foco do cômodo (Parede/Perímetro/Nicho) permanece em index.html:654-692, mas setHidden(focus, true) o oculta permanentemente em runtime',
        screenshot: '',
        status: 'INACCESSIBLE_RETIRED_DOM',
      },
      {
        id: 'INA03__all',
        module: '03-guide-measure',
        page: 'guide-mode-toggle',
        state: 'retired-mode-segmented-control',
        route: '/#guide-mode-toggle-wrap [oculto por guideHandlers.js:453]',
        viewport: 'all',
        purpose:
          'Containers de alternância Medir vs Profissional (#guide-mode-toggle-wrap / #guide-mode-badge) e regras CSS associadas permanecem no código, porém desativados (isPro=true fixo)',
        screenshot: '',
        status: 'INACCESSIBLE_RETIRED_DOM',
      },
      {
        id: 'INA04__all',
        module: '00-onboarding-banners',
        page: 'file-protocol-banner',
        state: 'file-protocol-warning',
        route: 'file:///index.html [#file-protocol-banner]',
        viewport: 'all',
        purpose:
          'Banner exibido apenas quando aberto via protocolo file:// sem servidor HTTP (fora do fluxo suportado)',
        screenshot: '',
        status: 'INACCESSIBLE_PROTOCOL_GUARD',
      },
      {
        id: 'INA05__all',
        module: '03-guide-measure',
        page: 'ble-tuya-d9-pairing',
        state: 'hardware-web-bluetooth-picker',
        route: '/ [Web Bluetooth navigator.bluetooth.requestDevice]',
        viewport: 'all',
        purpose:
          'Seletor nativo do Chrome e leitura ao vivo GATT 0xA201/0x1910 exigem trena física Mileseey D9 Pro pareada via BLE',
        screenshot: '',
        status: 'INACCESSIBLE_HARDWARE_REQUIRED',
      },
      {
        id: 'INA06__all',
        module: '03-guide-measure',
        page: 'web-speech-voice-input',
        state: 'browser-speech-recognition-active',
        route: '/ [Web Speech API SpeechRecognition]',
        viewport: 'all',
        purpose:
          'Captura de voz (#btn-voice-reading) fica oculta no Chromium headless por ausência de SpeechRecognition / microfone físico',
        screenshot: '',
        status: 'INACCESSIBLE_BROWSER_CAPABILITY',
      },
    ];

    // Save raw JSON telemetry for analysis and visual-catalog.html generation
    const telemetryOut = {
      generatedAt: new Date().toISOString(),
      appVersion: '1.2.0',
      viewports: VIEWPORTS,
      summary: {
        capturedCount: allCaptured.length,
        distinctScreensStates: new Set(allCaptured.map((r) => r.baseId)).size,
        inaccessibleDocumentedCount: inaccessibleSurfaces.length,
        totalPageErrors: passes.reduce((acc, p) => acc + p.totalPageErrors.length, 0),
        totalConsoleIssues: passes.reduce((acc, p) => acc + p.totalConsoleLogs.length, 0),
        totalNetworkFailures: passes.reduce((acc, p) => acc + p.totalFailedRequests.length, 0),
        horizontalOverflowCount: allCaptured.filter((r) => r.telemetry.hasHorizontalOverflow)
          .length,
      },
      captured: allCaptured,
      inaccessible: inaccessibleSurfaces,
    };

    fs.writeFileSync(
      path.join(AUDIT_DIR, 'raw-telemetry.json'),
      JSON.stringify(telemetryOut, null, 2),
      'utf8'
    );

    // Build screen-inventory.csv
    const csvHeaders = [
      'id',
      'route',
      'module',
      'page',
      'state',
      'viewport',
      'purpose',
      'screenshot',
      'status',
      'scroll_height_px',
      'fold_multiple',
      'horizontal_overflow',
      'interactive_controls',
      'info_tips_visible',
      'undersized_touch_44px',
      'desktop_unused_width_pct',
      'console_errors',
    ];
    const csvRows = [csvHeaders.join(',')];
    for (const r of allCaptured) {
      csvRows.push(
        [
          r.id,
          r.route,
          r.module,
          r.page,
          r.state,
          r.viewport,
          r.purpose,
          r.screenshot,
          r.status,
          r.telemetry.scrollHeight,
          r.telemetry.foldMultiple,
          r.telemetry.hasHorizontalOverflow ? 'true' : 'false',
          r.telemetry.interactiveCount,
          r.telemetry.infoTipCount,
          r.telemetry.undersizedTouch44Count,
          r.viewportKey === 'desktop' ? r.telemetry.wastedDesktopSpacePct : 0,
          r.pageErrors.length + r.consoleIssues.filter((c) => c.type === 'error').length,
        ]
          .map(csvEscape)
          .join(',')
      );
    }
    for (const ina of inaccessibleSurfaces) {
      csvRows.push(
        [
          ina.id,
          ina.route,
          ina.module,
          ina.page,
          ina.state,
          ina.viewport,
          ina.purpose,
          ina.screenshot,
          ina.status,
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          0,
        ]
          .map(csvEscape)
          .join(',')
      );
    }
    fs.writeFileSync(path.join(AUDIT_DIR, 'screen-inventory.csv'), csvRows.join('\n') + '\n', 'utf8');
    console.log(
      `[ux-audit] Wrote raw-telemetry.json and screen-inventory.csv (${allCaptured.length} captured + ${inaccessibleSurfaces.length} inaccessible documented).`
    );
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpSyncDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[ux-audit] FATAL:', err);
  process.exitCode = 1;
});
