import { describe, it } from 'node:test';
import { readAppWiringSource } from './helpers/appWiringSource.js';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { QTY_UI, MODULE_DEFS } from '../js/domain/profiles.js';
import { settingsTooltip } from '../js/domain/settings.js';
import { createProjectSettings } from '../js/domain/settings.js';
import { wireInfoTips } from '../js/ui/infoTips.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'index.html'), 'utf8');
const app = readAppWiringSource(root);
const css = readFileSync(join(root, 'css/styles.css'), 'utf8');

/** Campos de intake/settings que devem ter ajuda no padrão “i” (não title nativo). */
const LABEL_INFO_FIELDS = [
  'description',
  'cfg-profile',
  'surveyor',
  'cfg-unit',
  'cfg-precision',
  'cfg-locale',
  'cfg-object-order',
  'cfg-room-order',
  'tolerance',
  'cfg-material-thickness',
  'cfg-edge-band',
];

describe('ajuda no padrão “i” (sem tooltip nativo title)', () => {
  it('index.html não usa title= (tooltips antigos removidos)', () => {
    assert.doesNotMatch(html, /\stitle="/, 'não deve restar title= nativo no HTML');
  });

  it('campos de formulário do intake têm painel info-lbl-*', () => {
    for (const id of LABEL_INFO_FIELDS) {
      assert.match(
        html,
        new RegExp(`id="info-lbl-${id}"|aria-controls="info-lbl-${id}"`),
        `campo ${id} precisa de info-tip (info-lbl-${id})`
      );
    }
  });

  it('botão info-tip-btn presente; sem title no botão i', () => {
    assert.match(html, /class="info-tip-btn"/);
    assert.doesNotMatch(html, /info-tip-btn[^>]*\stitle="/);
    assert.match(css, /\.info-tip-btn/);
    assert.match(app, /wireInfoTips|makeInfoTipBtn/);
  });

  it('módulos: sem title em row/qty/i', () => {
    assert.doesNotMatch(app, /row\.title\s*=\s*def\.hint/);
    assert.doesNotMatch(app, /qtySel\.title\s*=/);
    assert.doesNotMatch(app, /btn\.title\s*=\s*(title|ariaLabel|navTip)/);
  });

  it('leituras usam aria-label (não title nativo)', () => {
    assert.match(app, /setAttribute\(\s*['"]aria-label['"]/);
    assert.doesNotMatch(app, /\$\('r1'\)\.title\s*=/);
    assert.doesNotMatch(app, /\$\('r2'\)\.title\s*=/);
    assert.doesNotMatch(app, /\$\('r3'\)\.title\s*=/);
  });

  it('textos de ajuda do produto continuam no HTML/painéis', () => {
    assert.match(html, /foto|cômodo|anti-horár/i);
    assert.match(html, /3 leituras|as-built|NPA/i);
    assert.match(html, /Paredes|Larguras|info-modules|info-scope/i);
  });

  it('QTY_UI e MODULE_DEFS mantêm textos longos para painéis i', () => {
    assert.equal(QTY_UI.wall.label, 'Paredes');
    assert.ok(QTY_UI.wall.title.length >= 40);
    assert.ok(QTY_UI.wall.shortHelp?.length >= 35);
    for (const [id, def] of Object.entries(MODULE_DEFS)) {
      assert.ok(def.hint && def.hint.length >= 80, `${id} hint curto`);
    }
  });

  it('settingsTooltip alimenta painel settings (não title nativo)', () => {
    const t = settingsTooltip(createProjectSettings());
    assert.ok(t.length >= 60);
    assert.match(t, /digite|recoleta|NPA|mm/i);
    // D-P6: painel alimentado em intakeView
    const intake = readFileSync(join(root, 'js/ui/intakeView.js'), 'utf8');
    assert.match(intake, /settings-tooltip/);
    assert.match(intake, /settingsTooltip/);
  });

  it('par no piso e prumo documentados', () => {
    assert.match(QTY_UI.floor_pair.shortHelp, /dois pontos|2 pontos|chão/i);
    assert.match(QTY_UI.wall_plumb.shortHelp, /parede|cai|em pé/i);
    assert.match(html, /Par no piso|dois pontos no chão|2 pontos no chão|prumo|cai/i);
  });

  it('face Int/Ext e N/A documentados no HTML', () => {
    assert.match(html, /face-int|Int[\s\S]{0,80}dentro|Lint/i);
    assert.match(html, /face-ext|Ext[\s\S]{0,80}fora|fachada/i);
    assert.match(html, /btn-measure-na|N\/A/);
  });

  it('library usa aria-label (não title) em Abrir/renomear/apagar', () => {
    assert.match(app, /class="[^"]*\blibrary-open"[^>]*aria-label=/);
    assert.doesNotMatch(app, /library-open[^>]*title=/);
  });

  it('hints do Escopo que tinham “i” + texto já aberto ficam só no painel', () => {
    assert.doesNotMatch(html, /id="capture-mode-summary"/);
    assert.doesNotMatch(
      html,
      /id="btn-capture-mode-list"|id="btn-capture-mode-pro"|Como você vai medir/
    );
    assert.match(html, /id="ai-scope-status"[^>]*\bhidden\b/);
    assert.match(html, /id="info-lbl-cfg-profile"[\s\S]*?id="profile-desc"/);
    assert.match(html, /id="info-scope"[\s\S]*?id="scope-summary"/);
    const sketch = html.slice(
      html.indexOf('id="info-survey-sketch"'),
      html.indexOf('id="survey-sketch"')
    );
    assert.match(sketch, /\bhidden\b/);
    assert.match(sketch, /exemplo da convenção/);
    assert.match(sketch, /definidos durante o percurso/);
    assert.doesNotMatch(sketch, /Modo Profissional|como medir|Guiado|Lista livre|\bMedir\b/);
    assert.match(html, /id="info-readings"[\s\S]*?id="unit-legend-guide"/);
    assert.match(html, /id="info-review-table"[\s\S]*?id="unit-legend-review"/);
    assert.match(
      html,
      /id="reading-tools"[\s\S]*?id="btn-voice-reading"[\s\S]*?id="btn-clear-last-reading"[\s\S]*?id="btn-laser-reading"/
    );
  });

  it('instruções estáticas de ajuda no HTML ficam em info-tip-panel (não help-rule solto)', () => {
    const allowIds = new Set([
      'library-meta',
      'sync-status',
      'cfg-profile-related',
      'voice-reading-msg',
      'laser-reading-msg',
      'live-method',
      'review-pendencies-summary',
      'missing-checklist-summary',
      'privacy-status',
      'wake-lock-status',
      'storage-meter-text',
      'suggest-l-slope',
      'glossary-intake',
      'glossary-guide',
      'glossary-help',
    ]);
    // Closed disclosure bodies are intentionally not visible hints.
    const stripped = html
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<details(?![^>]*\bopen\b)[^>]*>[\s\S]*?<\/details>/g, '');
    const tags = [
      ...stripped.matchAll(/<([a-z][a-z0-9]*)([^>]*class="[^"]*\bhelp-rule\b[^"]*"[^>]*)>/gi),
    ];
    const leftover = [];
    for (const m of tags) {
      const attrs = m[2];
      if (/\binfo-tip-panel\b/.test(attrs)) continue;
      if (/\bhidden\b/.test(attrs) || /\bclass="[^"]*\bhidden\b/.test(attrs)) continue;
      if (/role="status"/.test(attrs)) continue;
      const idm = attrs.match(/\bid="([^"]+)"/);
      const id = idm ? idm[1] : '';
      if (id && allowIds.has(id)) continue;
      leftover.push(id || attrs.trim().slice(0, 80));
    }
    assert.deepEqual(leftover, [], `help-rule visível sem ser “i”: ${leftover.join(' | ')}`);
  });

  it('módulos de UI e shell não geram atributos title= nativos nem cursor: help', () => {
    const dirs = [join(root, 'js/ui'), join(root, 'js/app/shell')];
    const offenders = [];
    for (const dir of dirs) {
      for (const file of readdirSync(dir)) {
        if (!file.endsWith('.js')) continue;
        const src = readFileSync(join(dir, file), 'utf8');
        if (/\stitle=|\.title\s*=|setAttribute\(\s*['"]title['"]/.test(src)) {
          offenders.push(file);
        }
      }
    }
    assert.deepEqual(offenders, [], `title= nativo encontrado em: ${offenders.join(', ')}`);
    assert.doesNotMatch(css, /cursor:\s*help/, 'não deve restar cursor: help no CSS');
  });

  it('wireInfoTips garante um único painel aberto por vez e fecha ao clicar fora ou pressionar Escape', () => {
    function makeNode(id, classes = []) {
      const set = new Set(classes);
      const attrs = new Map();
      const listeners = new Map();
      return {
        id,
        classList: {
          add: (...cs) => cs.forEach((c) => set.add(c)),
          remove: (...cs) => cs.forEach((c) => set.delete(c)),
          contains: (c) => set.has(c),
          toggle: (c, force) => {
            const next = force === undefined ? !set.has(c) : Boolean(force);
            if (next) set.add(c);
            else set.delete(c);
            return next;
          },
        },
        setAttribute: (k, v) => attrs.set(k, String(v)),
        getAttribute: (k) => attrs.get(k) ?? null,
        removeAttribute: (k) => attrs.delete(k),
        hasAttribute: (k) => attrs.has(k),
        closest: () => null,
        addEventListener: (type, fn) => {
          const list = listeners.get(type) || [];
          list.push(fn);
          listeners.set(type, list);
        },
        dispatch: (type, ev) => {
          for (const fn of listeners.get(type) || []) fn(ev);
        },
      };
    }

    const panelA = makeNode('tip-a', ['info-tip-panel', 'hidden']);
    panelA.setAttribute('hidden', '');
    const panelB = makeNode('tip-b', ['info-tip-panel', 'hidden']);
    panelB.setAttribute('hidden', '');

    const prevHTMLElement = globalThis.HTMLElement;
    class MockHTMLElement {}
    globalThis.HTMLElement = /** @type {any} */ (MockHTMLElement);
    try {
      const btnA = Object.assign(new MockHTMLElement(), makeNode('btn-a', ['info-tip-btn']));
      btnA.setAttribute('aria-controls', 'tip-a');
      btnA.setAttribute('aria-expanded', 'false');
      btnA.closest = (sel) => (sel === '.info-tip-btn' ? btnA : null);

      const btnB = Object.assign(new MockHTMLElement(), makeNode('btn-b', ['info-tip-btn']));
      btnB.setAttribute('aria-controls', 'tip-b');
      btnB.setAttribute('aria-expanded', 'false');
      btnB.closest = (sel) => (sel === '.info-tip-btn' ? btnB : null);

      const outside = Object.assign(new MockHTMLElement(), makeNode('outside', []));
      outside.closest = () => null;

      const doc = makeNode('doc');
      doc.getElementById = (id) => (id === 'tip-a' ? panelA : id === 'tip-b' ? panelB : null);
      doc.querySelectorAll = (sel) => {
        if (sel === '.info-tip-panel') return [panelA, panelB];
        if (sel.includes('tip-a')) return [btnA];
        if (sel.includes('tip-b')) return [btnB];
        return [];
      };

      wireInfoTips(/** @type {any} */ (doc));

      // Abre A
      doc.dispatch('click', {
        target: btnA,
        preventDefault() {},
        stopPropagation() {},
      });
      assert.equal(panelA.classList.contains('hidden'), false);
      assert.equal(btnA.getAttribute('aria-expanded'), 'true');

      // Abre B -> fecha A automaticamente
      doc.dispatch('click', {
        target: btnB,
        preventDefault() {},
        stopPropagation() {},
      });
      assert.equal(panelA.classList.contains('hidden'), true);
      assert.equal(btnA.getAttribute('aria-expanded'), 'false');
      assert.equal(panelB.classList.contains('hidden'), false);
      assert.equal(btnB.getAttribute('aria-expanded'), 'true');

      // Clique fora -> fecha B
      doc.dispatch('click', {
        target: outside,
        preventDefault() {},
        stopPropagation() {},
      });
      assert.equal(panelB.classList.contains('hidden'), true);
      assert.equal(btnB.getAttribute('aria-expanded'), 'false');

      // Reabre A e fecha com Escape
      doc.dispatch('click', {
        target: btnA,
        preventDefault() {},
        stopPropagation() {},
      });
      assert.equal(panelA.classList.contains('hidden'), false);
      doc.dispatch('keydown', { key: 'Escape' });
      assert.equal(panelA.classList.contains('hidden'), true);
      assert.equal(btnA.getAttribute('aria-expanded'), 'false');
    } finally {
      globalThis.HTMLElement = prevHTMLElement;
    }
  });

  it('nenhum info-tip-panel estático fica separado do botão “i” por inputs, figuras ou formulários', () => {
    const btnRe = /<button\b[^>]*class="[^"]*\binfo-tip-btn\b[^"]*"[^>]*>/g;
    for (const m of html.matchAll(btnRe)) {
      const ctrl = m[0].match(/aria-controls="([^"]+)"/)?.[1];
      assert.ok(ctrl, `botão sem aria-controls: ${m[0]}`);
      const panelIdx = html.indexOf(`id="${ctrl}"`);
      assert.ok(panelIdx > m.index, `painel #${ctrl} deve vir após o botão acionador`);
      const between = html.slice(m.index + m[0].length, panelIdx);
      assert.doesNotMatch(
        between,
        /<(?:input|select|textarea|figure)\b|id="measure-origin-reference"|id="unmeasured-form"/,
        `painel #${ctrl} está destacado do botão “i” por controles intermediários`
      );
    }
  });

  it('todos os <input> em index.html e js/ui/*.js declaram type= explícito e CSS cobre temas/mobile', () => {
    const checkInputs = (src, label) => {
      for (const m of src.matchAll(/<input\b[^>]*>/g)) {
        assert.match(m[0], /\btype=['"][^'"]+['"]/, `${label} possui <input> sem type=: ${m[0]}`);
      }
    };
    checkInputs(html, 'index.html');
    const uiDir = join(root, 'js', 'ui');
    for (const file of readdirSync(uiDir)) {
      if (!file.endsWith('.js')) continue;
      checkInputs(readFileSync(join(uiDir, file), 'utf8'), `js/ui/${file}`);
    }
    assert.match(
      css,
      /#panel-guide\.is-collecting\s*>\s*#info-guide-mode\s*\{\s*order:\s*-2;/,
      '#info-guide-mode deve permanecer junto ao cabeçalho 2 · Medir na coleta mobile'
    );
    assert.match(
      css,
      /body\.sun-mode\s+button\.info-tip-btn\[aria-expanded='true'\]/,
      'Modo Sol deve preservar contraste do botão “i” expandido'
    );
    assert.ok(
      html.indexOf('id="measure-trade-extras"') > html.indexOf('id="r3"'),
      '#measure-trade-extras deve ficar abaixo das 3 leituras (#r1..#r3)'
    );
  });
});
