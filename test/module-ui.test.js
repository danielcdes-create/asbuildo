/**
 * UI de módulos + painéis “i” — regressões de layout e wiring (shipped source).
 */
import { describe, it } from 'node:test';
import { readAppWiringSource } from './helpers/appWiringSource.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MODULE_DEFS, MODULE_IDS, COUNTABLE_KINDS } from '../js/domain/profiles.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = readAppWiringSource(root);
const css = readFileSync(join(root, 'css/styles.css'), 'utf8');
const html = readFileSync(join(root, 'index.html'), 'utf8');

describe('module UI — bloco único + quantidades + info-tip', () => {
  it('renderScopeControls monta module-check-top + module-check-panels', () => {
    assert.match(app, /function renderScopeControls/);
    assert.match(app, /module-check-top/);
    assert.match(app, /module-check-panels/);
    assert.match(app, /makeInfoTipBtn/);
    // painel de hint no bloco de painéis (info-tip)
    assert.match(app, /panels\.appendChild\(hintPanel\)/);
    assert.match(app, /qty-hint-/);
    assert.match(app, /tQtyTitle/);
  });

  it('CSS: divisória só entre módulos; qty-group sem border-top', () => {
    const qtyRule = css.match(/\.module-qty-group\s*\{[^}]+\}/);
    assert.ok(qtyRule, 'regra .module-qty-group');
    assert.doesNotMatch(
      qtyRule[0],
      /border-top\s*:/,
      'qty-group não pode ter border-top (parte o módulo)'
    );
    assert.match(css, /\.module-check\s*\{[^}]*border-bottom\s*:\s*1px\s+solid/s);
    assert.match(css, /\.module-check:last-child/);
    // sem propriedade órfã após }
    assert.doesNotMatch(css, /\}\s*\n\s*flex-wrap\s*:/);
  });

  it('info-tip wiring global (wireInfoTips + botões no HTML)', () => {
    // D-P6: wireInfoTips extraído para js/ui/infoTips.js (import real fica
    // em domShell.js hoje, não em js/app.js — path não importa aqui).
    assert.match(app, /from ['"][./]*ui\/infoTips\.js['"]/);
    assert.match(app, /wireInfoTips\(document\)/);
    assert.match(html, /class="info-tip-btn"/);
    assert.match(html, /aria-controls="info-intake-intro"/);
    assert.match(css, /\.info-tip-btn/);
    assert.match(css, /\.info-tip-panel/);
  });

  it('módulos contáveis têm countKey(s) em COUNTABLE_KINDS; fixos têm fixedGuideLabel', () => {
    const fixed = ['slope', 'finishes'];
    for (const id of fixed) {
      const def = MODULE_DEFS[id];
      assert.ok(def, id);
      assert.equal(def.countKey, undefined, `${id} sem countKey`);
      assert.ok(def.fixedGuideLabel, `${id} fixedGuideLabel`);
    }
    // Rodapé: multi-trecho (quantidade)
    assert.equal(MODULE_DEFS.baseboard.countKey, 'baseboard');
    assert.ok(COUNTABLE_KINDS.baseboard);
    assert.equal(MODULE_DEFS.extras.countKey, 'custom');
    assert.ok(COUNTABLE_KINDS.custom);
    assert.equal(COUNTABLE_KINDS.custom.max, 10);

    const withQty = ['core', 'door', 'window', 'pillar', 'counter', 'extras', 'baseboard'];
    for (const id of withQty) {
      const def = MODULE_DEFS[id];
      const keys = def.countKeys || (def.countKey ? [def.countKey] : []);
      assert.ok(keys.length >= 1, `${id} deve ter quantidade`);
      for (const k of keys) {
        assert.ok(COUNTABLE_KINDS[k], `${id} countKey ${k} em COUNTABLE_KINDS`);
      }
    }
    assert.match(app, /if \(!COUNTABLE_KINDS\[countKey\]\) continue/);
    assert.match(app, /module-fixed-label|fixedGuideLabel/);
    assert.ok(MODULE_IDS.includes('baseboard'));
    assert.ok(MODULE_IDS.includes('window'));
  });

  it('HTML module-checks presente no intake', () => {
    assert.match(html, /id="module-checks"/);
    assert.match(html, /id="module-fieldset"/);
  });

  it('CSS: toda custom property var(--x...) usada tem uma declaração --x: correspondente (achado médio #6 auditoria 2026-07-25)', () => {
    const used = new Set([...css.matchAll(/var\(--([a-zA-Z0-9-]+)/g)].map((m) => m[1]));
    const declared = new Set([...css.matchAll(/^\s*--([a-zA-Z0-9-]+)\s*:/gm)].map((m) => m[1]));
    const undeclared = [...used].filter((name) => !declared.has(name));
    assert.deepEqual(
      undeclared,
      [],
      `custom properties usadas mas nunca declaradas: ${undeclared.join(', ')}`
    );
    assert.ok(declared.has('card'), '--card precisa estar declarada');
  });

  it('CSS: banner multi-aba/PWA e tags do checklist não usam mais cores de tema claro hardcoded (achado baixo auditoria 2026-07-25)', () => {
    const lightThemeHexes = ['#fef3c7', '#92400e', '#e0e7ff', '#3730a3', '#fee2e2', '#991b1b'];
    for (const hex of lightThemeHexes) {
      assert.doesNotMatch(css, new RegExp(hex, 'i'), `cor de tema claro residual: ${hex}`);
    }
  });
});
