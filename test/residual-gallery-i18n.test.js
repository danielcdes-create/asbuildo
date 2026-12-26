/**
 * Residual audit: gallery DOM safety + i18n chrome + AI proxy status messages.
 */
import { describe, it } from 'node:test';
import { readAppWiringSource } from './helpers/appWiringSource.js';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  isSafeGalleryDataUrl,
  createPhotoThumbElement,
  fillPhotoGallery,
  galleryBuilderSourceHint,
} from '../js/ui/photoThumbs.js';
import {
  t,
  normalizeUiLocale,
  applyChromeI18n,
  formatAiProxyStatusMessage,
  UI_STRINGS,
} from '../js/domain/i18n.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const FAKE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/** Minimal Document mock for createElement path (no browser). */
function mockDocument() {
  /** @type {any[]} */
  const nodes = [];
  function el(tag) {
    /** @type {any} */
    const node = {
      tagName: String(tag).toUpperCase(),
      className: '',
      tabIndex: 0,
      textContent: '',
      src: '',
      alt: '',
      type: '',
      children: /** @type {any[]} */ ([]),
      attrs: /** @type {Record<string,string>} */ ({}),
      listeners: /** @type {Record<string, Function[]>} */ ({}),
      setAttribute(k, v) {
        this.attrs[k] = String(v);
      },
      getAttribute(k) {
        return this.attrs[k] ?? null;
      },
      appendChild(c) {
        this.children.push(c);
        c.parent = this;
        return c;
      },
      classList: {
        add(value) {
          node.className = `${node.className} ${value}`.trim();
        },
      },
      addEventListener(type, fn) {
        (this.listeners[type] = this.listeners[type] || []).push(fn);
      },
      querySelectorAll(sel) {
        const out = [];
        const walk = (n) => {
          if (sel.includes('wide-photo-remove') && n.className?.includes('wide-photo-remove')) {
            out.push(n);
          }
          if (sel.includes('step-att-remove') && n.className?.includes('step-att-remove')) {
            out.push(n);
          }
          for (const c of n.children || []) walk(c);
        };
        walk(this);
        return out;
      },
      closest(sel) {
        if (sel.includes('wide-photo-remove') && this.className?.includes('remove')) return this;
        return null;
      },
    };
    nodes.push(node);
    return node;
  }
  return {
    createElement: el,
    nodes,
  };
}

describe('L-gallery: safe DOM photo thumbs', () => {
  it('isSafeGalleryDataUrl rejects non-image and svg', () => {
    assert.equal(isSafeGalleryDataUrl(FAKE), true);
    assert.equal(isSafeGalleryDataUrl('https://evil.example/x.png'), false);
    assert.equal(isSafeGalleryDataUrl('data:image/svg+xml;base64,PHN2Zy8+'), false);
    assert.equal(isSafeGalleryDataUrl('javascript:alert(1)'), false);
  });

  it('createPhotoThumbElement sets img.src as property (not HTML string)', () => {
    const doc = mockDocument();
    const thumb = createPhotoThumbElement(
      {
        dataUrl: FAKE,
        fileName: 'x.png',
        id: 'w1',
        order: 1,
        removable: true,
        lbIndex: 0,
      },
      { document: /** @type {any} */ (doc) }
    );
    assert.ok(thumb);
    const opener = thumb.children.find((c) => c.className === 'wide-photo-open') || thumb;
    const img = (opener.children || thumb.children).find((c) => c.tagName === 'IMG');
    assert.ok(img);
    assert.equal(img.src, FAKE);
    // outer structure never stringified with dataUrl
    assert.equal(galleryBuilderSourceHint(), 'createElement+img.src');
  });

  it('fillPhotoGallery does not use dataUrl in empty state; attaches DOM thumbs', () => {
    const doc = mockDocument();
    const gallery = doc.createElement('div');
    gallery.ownerDocument = doc;
    gallery.replaceChildren = function () {
      this.children = [];
    };
    gallery.appendChild = function (c) {
      this.children.push(c);
      return c;
    };
    const r = fillPhotoGallery(gallery, [{ dataUrl: FAKE, fileName: 'a.png', id: '1' }], {
      document: /** @type {any} */ (doc),
      removable: true,
    });
    assert.equal(r.mode, 'dom');
    assert.equal(r.count, 1);
    assert.equal(gallery.children.length, 1);
  });

  it('photo order uses explicit left and right buttons and hides them for a single photo', () => {
    const doc = mockDocument();
    const gallery = doc.createElement('div');
    gallery.ownerDocument = doc;
    gallery.replaceChildren = function () {
      this.children = [];
    };
    gallery.appendChild = function (child) {
      this.children.push(child);
      return child;
    };
    const moves = [];
    fillPhotoGallery(
      gallery,
      [
        { dataUrl: FAKE, fileName: 'a.png', id: '1' },
        { dataUrl: FAKE, fileName: 'b.png', id: '2' },
        { dataUrl: FAKE, fileName: 'c.png', id: '3' },
      ],
      {
        document: /** @type {any} */ (doc),
        onMove: (id, targetId) => moves.push([id, targetId]),
      }
    );
    const firstControls = gallery.children[0].children.find(
      (child) => child.className === 'photo-reorder-controls'
    );
    assert.ok(firstControls);
    assert.equal(firstControls.children[0].disabled, true);
    assert.equal(firstControls.children[1].disabled, false);
    firstControls.children[1].listeners.click[0]({ preventDefault() {}, stopPropagation() {} });
    assert.deepEqual(moves, [['1', '2']]);

    gallery.replaceChildren();
    fillPhotoGallery(gallery, [{ dataUrl: FAKE, fileName: 'a.png', id: '1' }], {
      document: /** @type {any} */ (doc),
      onMove: () => {},
    });
    assert.equal(
      gallery.children[0].children.some((child) => child.className === 'photo-reorder-controls'),
      false
    );
  });

  it('shipped app/gallery source does not concatenate dataUrl into innerHTML templates', () => {
    const app = readAppWiringSource(root);
    const thumbs = readFileSync(join(root, 'js/ui/photoThumbs.js'), 'utf8');
    assert.match(app, /from ['"][./]*ui\/photoThumbs\.js['"]/);
    assert.match(app, /fillPhotoGallery|createPhotoThumbElement/);
    // classic anti-pattern: img src="${...dataUrl
    assert.doesNotMatch(app, /innerHTML\s*=\s*[\s\S]{0,200}dataUrl/);
    assert.doesNotMatch(app, /src="\$\{[^}]*dataUrl/);
    assert.match(thumbs, /createElement\(['"]img['"]\)/);
    assert.match(thumbs, /img\.src\s*=/);
    assert.ok(existsSync(join(root, 'js/ui/photoThumbs.js')));
  });
});

describe('D-C3 i18n chrome en-US', () => {
  it('normalizeUiLocale e t()', () => {
    assert.equal(normalizeUiLocale('en-US'), 'en-US');
    assert.equal(normalizeUiLocale('pt-BR'), 'pt-BR');
    assert.equal(normalizeUiLocale('xx'), 'pt-BR');
    assert.match(t('heading.review', 'pt-BR'), /Revisar/);
    assert.match(t('heading.review', 'en-US'), /Review/i);
    assert.match(t('ai.cta', 'en-US'), /Analyze photos/i);
    assert.match(t('label.description', 'en-US'), /description/i);
    assert.match(t('badge.intake', 'en-US'), /Scope/i);
  });

  it('UI_STRINGS cobre conjunto contratado do plano', () => {
    const required = [
      'badge.intake',
      'badge.guide',
      'badge.review',
      'heading.intake',
      'heading.guide',
      'heading.review',
      'label.photos',
      'label.description',
      'ai.cta',
      'ai.status.unreachable',
      'ai.status.noKey',
      'library.heading',
      'privacy.heading',
      'recovery.heading',
      'glossary.npa.term',
      'report.title',
      'guide.progress',
    ];
    for (const k of required) {
      assert.ok(UI_STRINGS[k], k);
      assert.ok(UI_STRINGS[k]['pt-BR']);
      assert.ok(UI_STRINGS[k]['en-US']);
    }
  });

  it('applyChromeI18n atualiza nós data-i18n', () => {
    const nodes = [];
    const root = {
      querySelectorAll(sel) {
        if (sel === '[data-i18n]') return nodes;
        return [];
      },
    };
    const el = {
      tagName: 'H2',
      textContent: '',
      attrs: {},
      getAttribute(k) {
        return k === 'data-i18n' ? 'heading.review' : (this.attrs[k] ?? null);
      },
      setAttribute(k, v) {
        this.attrs[k] = String(v);
      },
      removeAttribute(k) {
        delete this.attrs[k];
      },
      hasAttribute() {
        return false;
      },
    };
    nodes.push(el);
    const n = applyChromeI18n(/** @type {any} */ (root), 'en-US');
    assert.equal(n, 1);
    assert.match(el.textContent, /Review/i);
  });

  it('HTML tem data-i18n no chrome contratado', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    assert.match(html, /data-i18n="heading\.review"/);
    assert.match(html, /data-i18n="heading\.intake"/);
    assert.match(html, /data-i18n="label\.description"/);
    assert.match(html, /data-i18n="ai\.cta"/);
    assert.match(html, /data-i18n="badge\.intake"/);
  });

  it('aria-label do HTML usa data-i18n-attr (I18N-RT residual)', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    assert.match(html, /data-i18n="aria\.lightboxClose"/);
    assert.match(html, /data-i18n="help\.description"/);
    assert.match(html, /data-i18n="aria\.guideNav"/);
    for (const key of [
      'aria.documentPoint',
      'aria.recentWorks',
      'help.scopeExtent',
      'aria.scopeExtent',
      'aria.quickPlaceNames',
      'aria.propertyGrouping',
    ]) {
      assert.match(html, new RegExp(`data-i18n="${key}"`));
    }
    const wired = (html.match(/data-i18n-attr="aria-label"/g) || []).length;
    assert.ok(wired >= 33, `esperava ≥33 aria i18n, veio ${wired}`);
    const bare = [...html.matchAll(/<[^>]*\baria-label="([^"]+)"[^>]*>/g)].filter(
      (m) => !/\bdata-i18n-attr="[^"]*\baria-label\b[^"]*"/.test(m[0])
    );
    assert.equal(bare.length, 0, `aria-label sem data-i18n: ${bare.map((m) => m[1]).join(' | ')}`);
  });

  it('guideHandlers, libraryUi e aiHandlers usam t() para mensagens PT', () => {
    const guide = readFileSync(join(root, 'js/app/shell/guideHandlers.js'), 'utf8');
    const library = readFileSync(join(root, 'js/app/shell/libraryUi.js'), 'utf8');
    const ai = readFileSync(join(root, 'js/app/shell/aiHandlers.js'), 'utf8');
    assert.match(guide, /from ['"]\.\.\/\.\.\/domain\/i18n\.js['"]/);
    assert.match(guide, /guide\.msg\.markedAbsent/);
    const finalReading = readFileSync(join(root, 'js/app/shell/guideFinalReading.js'), 'utf8');
    assert.match(finalReading, /guide\.final\.absentTitle/);
    assert.match(library, /from ['"]\.\.\/\.\.\/domain\/i18n\.js['"]/);
    assert.match(library, /library\.(msg\.envNameRequired|prompt\.envName|confirm\.newEnv)/);
    assert.match(library, /library\.meta\.empty/);
    assert.match(ai, /from ['"]\.\.\/\.\.\/domain\/i18n\.js['"]/);
    assert.match(ai, /ai\.privacy\.consentOn/);
    assert.match(ai, /privacy\.clearConfirm/);
    assert.doesNotMatch(guide, /N\/A — elemento ausente/);
    assert.doesNotMatch(library, /Nenhum ambiente salvo ainda/);
    assert.doesNotMatch(ai, /Consentimento ativo:/);
    assert.doesNotMatch(ai, /Otimizando foto\(s\)/);
    const privacyCtrl = readFileSync(
      join(root, 'js/app/controllers/privacyAiController.js'),
      'utf8'
    );
    const sessionLib = readFileSync(join(root, 'js/domain/sessionLibrary.js'), 'utf8');
    assert.match(privacyCtrl, /ai\.apply\.confirm/);
    assert.match(privacyCtrl, /ai\.consent\.dialog/);
    assert.doesNotMatch(privacyCtrl, /APLICAR SUGESTÃO DA IA/);
    assert.match(sessionLib, /photo\.persist\.ok/);
    assert.doesNotMatch(sessionLib, /Foto registrada \(otimizada/);
  });
});

describe('AI proxy status messaging', () => {
  it('formatAiProxyStatusMessage distingue unreachable / no key / ready', () => {
    const u = formatAiProxyStatusMessage({ reachable: false }, 'pt-BR');
    assert.match(u, /npm start|não alcançado/i);
    const k = formatAiProxyStatusMessage({ reachable: true, configured: false }, 'pt-BR');
    assert.match(k, /\.env|chave|módulos manuais/i);
    const r = formatAiProxyStatusMessage(
      {
        reachable: true,
        configured: true,
        chatModel: 'grok-x',
        imageModel: 'imagine',
        widePhotoCount: 2,
        maxWide: 5,
      },
      'pt-BR'
    );
    assert.match(r, /pronta|pronta|IA/i);
    assert.match(r, /2\/5/);
    const en = formatAiProxyStatusMessage({ reachable: false }, 'en-US');
    assert.match(en, /unreachable|npm start/i);
  });

  it('formatAiProxyStatusMessage: lanBlocked usa mensagem específica, não a genérica de "servidor não alcançado" (achado uso real no celular)', () => {
    // Modo LAN: o servidor FOI alcançado (403 do gate loopback-only em
    // /api/ai/*), então a mensagem genérica "use npm start" é enganosa —
    // o servidor já está rodando, só essa rota é bloqueada por segurança.
    const pt = formatAiProxyStatusMessage({ reachable: false, lanBlocked: true }, 'pt-BR');
    assert.match(pt, /computador|npm start/i);
    assert.doesNotMatch(pt, /não alcançado/i);
    const en = formatAiProxyStatusMessage({ reachable: false, lanBlocked: true }, 'en-US');
    assert.match(en, /computer|npm start/i);
    assert.doesNotMatch(en, /unreachable/i);
  });

  it('en-US noKey ignora message PT do /api/ai/status (path real do app)', () => {
    // dev-server envia: 'XAI_API_KEY ausente — use perfil/módulos manuais.'
    const serverPt = 'XAI_API_KEY ausente — use perfil/módulos manuais.';
    const en = formatAiProxyStatusMessage(
      {
        reachable: true,
        configured: false,
        message: serverPt,
        widePhotoCount: 0,
        maxWide: 5,
      },
      'en-US'
    );
    assert.match(en, /API key missing|Manual modules OK|\.env/i);
    assert.doesNotMatch(en, /ausente|módulos manuais/i);
    // pt-BR continua em português mesmo se message for outro texto
    const pt = formatAiProxyStatusMessage(
      { reachable: true, configured: false, message: serverPt },
      'pt-BR'
    );
    assert.match(pt, /\.env|chave|módulos manuais/i);
  });

  it('app usa formatAiProxyStatusMessage no refreshAiStatus', () => {
    const app = readAppWiringSource(root);
    assert.match(app, /formatAiProxyStatusMessage/);
    assert.match(app, /\/api\/ai\/status/);
  });
});
