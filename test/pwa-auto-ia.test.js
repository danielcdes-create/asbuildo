/**
 * Residual audit: multi-tab dismiss, dead HTML cleanup, auto-IA opt-in, PWA shell.
 */
import { describe, it } from 'node:test';
import { readAppWiringSource } from './helpers/appWiringSource.js';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('multi-tab banner dismiss (D-S2 UX)', () => {
  it('HTML tem texto + botão dismiss; app re-mostra e dispensa', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    const app = readAppWiringSource(root);
    assert.match(html, /id="multi-tab-banner"/);
    assert.match(html, /id="multi-tab-banner-dismiss"/);
    assert.match(html, /id="multi-tab-banner-text"/);
    assert.match(app, /function showMultiTabBanner/);
    assert.match(app, /function dismissMultiTabBanner/);
    assert.match(app, /multi-tab-banner-dismiss/);
    // re-show path still on storage reconcile
    assert.match(app, /showMultiTabBanner\(/);
    assert.match(app, /onStorageSync|reconcileLibraryFromStorage/);
  });
});

describe('dead photo preview IDs removed', () => {
  it('sem #photo-preview / #ai-clarified-preview / #review-photo; galerias vivas', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    assert.doesNotMatch(html, /id="photo-preview"/);
    assert.doesNotMatch(html, /id="ai-clarified-preview"/);
    assert.doesNotMatch(html, /id="review-photo"/);
    assert.match(html, /id="wide-photo-gallery"/);
    assert.match(html, /id="ai-clarified-gallery"/);
    assert.match(html, /id="photo-lightbox"/);
    const app = readAppWiringSource(root);
    assert.doesNotMatch(app, /\$\(['"]photo-preview['"]\)/);
    assert.doesNotMatch(app, /\$\(['"]review-photo['"]\)/);
    assert.doesNotMatch(app, /\$\(['"]ai-clarified-preview['"]\)/);
  });
});

describe('auto-IA opt-in (D-P7)', () => {
  it('checkbox default off; autoexecuta análise sem autoaplicar escopo', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    const app = readAppWiringSource(root);
    assert.match(html, /id="ai-auto-pipeline"/);
    assert.match(html, /opt-in|automaticamente/i);
    // default: no checked attribute on checkbox
    assert.doesNotMatch(html, /id="ai-auto-pipeline"[^>]*checked/);
    assert.match(app, /shouldAutoRunAiPipeline/);
    assert.match(app, /isAiAutoPipelineEnabled/);
    assert.match(app, /aiProxyAvailable/);
    assert.match(app, /AI_AUTO_PREF_KEY|asbuildo_ai_auto_pipeline/);
    // real path: after photo add, gated auto-run
    assert.match(app, /added > 0 && shouldAutoRunAiPipeline\(\)/);
    assert.match(app, /void onAiPipeline\(\)/);
    assert.match(app, /diffSurveyScopes/);
    // string real vive no catálogo i18n (js/domain/i18n.js), fora do agregado
    // de wiring — js/app.js tinha um comentário-âncora só pra essa string
    // "passar" no teste sem o texto existir de verdade ali (achado baixo
    // da auditoria 2026-07-25, removido).
    const i18n = readFileSync(join(root, 'js/domain/i18n.js'), 'utf8');
    assert.match(i18n, /Sugestão ainda NÃO aplicada/);
    assert.doesNotMatch(app, /applyAiSuggestedScope\(\{\s*auto:\s*true/);
    assert.match(app, /confirmed:\s*true/);
  });
});

describe('PWA shell (D-P5)', () => {
  it('manifest + SW existem e estão ligados; SW não cacheia /api/', () => {
    assert.ok(existsSync(join(root, 'manifest.webmanifest')));
    assert.ok(existsSync(join(root, 'sw.js')));
    assert.ok(existsSync(join(root, 'assets/icon-192.png')));
    assert.ok(existsSync(join(root, 'assets/icon-512.png')));
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    const app = readAppWiringSource(root);
    const sw = readFileSync(join(root, 'sw.js'), 'utf8');
    const man = readFileSync(join(root, 'manifest.webmanifest'), 'utf8');
    assert.match(html, /rel="manifest"/);
    assert.match(html, /manifest\.webmanifest/);
    assert.match(app, /serviceWorker\.register/);
    assert.match(app, /sw\.js/);
    assert.match(sw, /\/api\//);
    assert.match(sw, /pathname\.includes\(['"]\/api\//);
    assert.match(man, /"name"/);
    assert.match(man, /start_url/);
    assert.match(man, /icon-192|icon-512/);
  });
});

describe('docs residual backlog accuracy', () => {
  it('DIVIDAS marca PWA e auto-IA; D-S2 merge e D-P6 split ainda dívida se incompletos', () => {
    const debt = readFileSync(join(root, 'docs/DIVIDAS-RESIDUAIS.md'), 'utf8');
    assert.match(debt, /D-P5|PWA|service worker/i);
    assert.match(debt, /D-P7|auto|IA/i);
    // full measure merge still debt
    assert.match(debt, /D-S2|last-write|multi-aba/i);
  });
});
