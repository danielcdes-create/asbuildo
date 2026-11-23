import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildHealthPayload } from '../../scripts/dev-server.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webmanifest': 'application/manifest+json',
};

/** Static-only harness: no .env, development-server startup, database or external APIs. */
export async function startRecoveryUiServer() {
  const server = http.createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
    try {
      if (pathname === '/api/health') {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(buildHealthPayload(undefined, { syncAuthRequired: false })));
        return;
      }
      if (pathname.startsWith('/api/')) {
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            ok: true,
            syncEnabled: false,
            configured: false,
            enabled: false,
            available: false,
          })
        );
        return;
      }
      const relative = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).slice(1);
      if (!/^(index\.html$|js\/|css\/|assets\/|manifest\.webmanifest$)/.test(relative)) {
        res.writeHead(404);
        res.end();
        return;
      }
      const filename = path.resolve(ROOT, relative);
      if (!filename.startsWith(path.resolve(ROOT) + path.sep)) throw new Error('Invalid path');
      let contents = await readFile(filename);
      if (relative === 'js/app.js') {
        // Keep the original composition root and expose only its existing objects for inspection.
        contents = Buffer.from(contents.toString() + '\nwindow.recoveryUi = { ctx, ui };\n');
      }
      res.setHeader('Content-Type', MIME[path.extname(filename)] || 'application/octet-stream');
      res.end(contents);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    async close() {
      if (server.listening) await new Promise((resolve) => server.close(resolve));
    },
  };
}

/** Every case has its own localStorage, IndexedDB and mocked API context. */
export async function openRecoveryUiPage(browser, origin, width = 390) {
  const context = await browser.newContext({
    viewport: { width, height: 844 },
    serviceWorkers: 'block',
  });
  try {
    await context.route('**/*', (route) => {
      if (
        route
          .request()
          .url()
          .startsWith(origin + '/')
      )
        return route.continue();
      return route.abort();
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(
      () => window.recoveryUi && !document.body.hasAttribute('data-app-loading'),
      { timeout: 60000 }
    );
    return { context, page, errors };
  } catch (error) {
    await context.close();
    throw error;
  }
}

export async function seedRecoveryUiSession(page) {
  return page.evaluate(async () => {
    const { createSession } = await import('/js/domain/session.js');
    const { markOnboardingCompleted } = await import('/js/domain/fieldPrefs.js');
    markOnboardingCompleted();
    const session = createSession();
    session.roomName = 'Sala sintética UI';
    session.basicDescription = 'Ambiente sintético para regressões da auditoria';
    const canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 300;
    const paint = canvas.getContext('2d');
    paint.fillStyle = 'white';
    paint.fillRect(0, 0, 400, 300);
    paint.fillStyle = 'red';
    paint.fillRect(30, 30, 340, 240);
    session.widePhotos = [
      {
        id: 'photo_recovery_synthetic',
        dataUrl: canvas.toDataURL(),
        fileName: 'original-synthetic.png',
        addedAt: session.createdAt,
      },
    ];
    const { ctx, ui } = window.recoveryUi;
    ctx.store.setState({ session });
    const saved = ui.persist();
    if (!saved.ok) throw new Error(saved.error || 'Synthetic session could not be saved');
    ui.renderIntake();
    ui.setStageVisibility();
    return session.id;
  });
}

/** Rendering/microtask barrier, rather than a duration-dependent sleep. */
export async function settleRecoveryUi(page) {
  await page.evaluate(async () => {
    await Promise.resolve();
    await new Promise((resolve) => window.requestAnimationFrame(resolve));
  });
}

export async function openRecoveryAiDiff(page) {
  await page.evaluate(() => {
    document.querySelector('#intake-adjust-later').open = true;
    const { ctx } = window.recoveryUi;
    const session = ctx.store.getState().session;
    const suggested = globalThis.structuredClone(session.surveyScope);
    suggested.quantities.pillar = (suggested.quantities.pillar || 0) + 1;
    ctx.privacyAi.onAiPipeline = async () => {
      ctx.store.setState({ lastAiSuggestedScope: suggested, lastAiAnalysis: null });
      return { ok: true, canApply: true };
    };
  });
  await page.click('#ai-scope-panel > summary');
  await page.click('#btn-ai-pipeline');
  await page.click('#btn-ai-apply');
  await page.waitForSelector('#ai-diff-panel:not(.hidden)');
}

export async function recoveryUiPillarState(page) {
  return page.evaluate(async () => {
    const { loadSessionById } = await import('/js/domain/sessionLibrary.js');
    const state = window.recoveryUi.ctx.store.getState();
    return {
      memory: state.session.surveyScope.quantities.pillar,
      persisted: loadSessionById(state.session.id).surveyScope.quantities.pillar,
      success: document.querySelector('#ai-scope-status').classList.contains('success'),
      message: document.querySelector('#ai-scope-status').textContent,
      error: state.lastStorageError,
      suggestionConsumed: document.querySelector('#btn-ai-apply').disabled,
    };
  });
}
