import { describe, it } from 'node:test';
import { readAppWiringSource } from './helpers/appWiringSource.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { QTY_UI, MODULE_DEFS } from '../js/domain/profiles.js';
import { settingsTooltip } from '../js/domain/settings.js';
import { createProjectSettings } from '../js/domain/settings.js';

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
      'glossary-settings',
      'glossary-help',
      'help-drawer-intro',
      'new-env-kind-help',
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
});
