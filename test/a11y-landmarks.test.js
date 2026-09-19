/**
 * PLANO-VALIDACAO-CAMPO-A11Y.md §2 — smoke de landmarks/rótulos: leitura
 * estática do index.html (rápido, roda sem browser) garantindo que a
 * estrutura que um leitor de tela usa para navegar não regrida.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'index.html'), 'utf8');

/** Atributos de uma tag pelo id, sem parser de DOM (o projeto não usa jsdom). */
function tagById(id) {
  const re = new RegExp(`<([a-z0-9]+)([^>]*\\bid="${id}"[^>]*)>`, 'i');
  const m = html.match(re);
  return m ? { tag: m[1].toLowerCase(), attrs: m[2] } : null;
}

describe('A11Y — landmarks e rótulos do documento', () => {
  it('tem <main> e as três seções de estágio rotuladas por heading', () => {
    assert.match(html, /<main\b/, 'landmark main');
    for (const [panel, heading] of [
      ['panel-intake', 'intake-heading'],
      ['panel-guide', 'guide-heading'],
      ['panel-review', 'review-heading'],
    ]) {
      const el = tagById(panel);
      assert.ok(el, `${panel} existe`);
      assert.match(
        el.attrs,
        new RegExp(`aria-labelledby="${heading}"`),
        `${panel} deve apontar para ${heading}`
      );
      assert.match(html, new RegExp(`id="${heading}"`), `${heading} existe`);
    }
  });

  it('as abas de estágio formam uma tablist navegável', () => {
    assert.match(html, /role="tablist"/, 'tablist dos estágios');
    const tabs = html.match(/role="tab"/g) || [];
    assert.ok(tabs.length >= 3, `esperado ao menos 3 tabs, achei ${tabs.length}`);
    assert.match(html, /id="badge-intake"[^>]*aria-controls="panel-intake"/);
    assert.match(html, /id="badge-guide"[^>]*aria-controls="panel-guide"/);
    assert.match(html, /id="badge-review"[^>]*aria-controls="panel-review"/);
  });

  it('todo input de texto/número do formulário de medida tem label[for] ou aria-label', () => {
    const semRotulo = [];
    for (const id of ['r1', 'r2', 'r3', 'design-mm', 'measure-notes', 'description']) {
      const el = tagById(id);
      if (!el) continue;
      const temLabelFor = new RegExp(`<label[^>]*for="${id}"`, 'i').test(html);
      const temAria = /aria-label(?:ledby)?=/.test(el.attrs);
      if (!temLabelFor && !temAria) semRotulo.push(id);
    }
    assert.deepEqual(semRotulo, [], `campos sem rótulo acessível: ${semRotulo.join(', ')}`);
  });

  it('botões-ícone "i" declaram aria-label e aria-controls (não são "botão" mudo)', () => {
    const tips = html.match(/<button[^>]*class="[^"]*info-tip-btn[^"]*"[^>]*>/g) || [];
    assert.ok(tips.length > 5, `esperado vários info-tips, achei ${tips.length}`);
    const semNome = tips.filter((t) => !/aria-label=|data-i18n-attr="aria-label"/.test(t));
    assert.equal(semNome.length, 0, `info-tips sem nome acessível: ${semNome.length}`);
    const semControls = tips.filter((t) => !/aria-controls=/.test(t));
    assert.equal(semControls.length, 0, `info-tips sem aria-controls: ${semControls.length}`);
  });

  it('regiões que mudam sozinhas são anunciadas (role=status/alert)', () => {
    for (const id of ['measure-msg', 'backup-msg', 'backup-reminder', 'multi-tab-banner']) {
      const el = tagById(id);
      if (!el) continue;
      assert.match(
        el.attrs,
        /role="(status|alert)"|aria-live=/,
        `${id} muda sozinho e precisa ser anunciado`
      );
    }
  });

  it('diálogos declaram role/aria-modal e têm saída (não prendem o usuário)', () => {
    for (const id of ['onboarding-dialog', 'new-env-dialog', 'new-project-dialog']) {
      const el = tagById(id);
      if (!el) continue;
      assert.match(el.attrs, /role="dialog"/, `${id} com role=dialog`);
      assert.match(el.attrs, /aria-modal="true"/, `${id} com aria-modal`);
    }
    // Saída explícita do onboarding (achado da revisão adversarial 2026-08-05:
    // o diálogo só tinha "Começar" e prendia quem não quisesse configurar).
    assert.match(html, /id="btn-onboarding-cancel"/, 'onboarding tem botão de saída');
  });

  it('tem skip link, h1 e painéis de estágio como tabpanel', () => {
    assert.match(html, /class="skip-link"[^>]*href="#app-main"/);
    assert.match(html, /<h1\b[^>]*>\s*Asbuildo\s*<\/h1>/);
    for (const id of ['panel-intake', 'panel-guide', 'panel-review']) {
      const el = tagById(id);
      assert.ok(el, id);
      assert.match(el.attrs, /role="tabpanel"/, `${id} tabpanel`);
    }
  });

  it('rótulo do papel da medida não mora no info-tip escondido', () => {
    const roleIdx = html.indexOf('id="measure-role-label"');
    const tipIdx = html.indexOf('id="info-readings"');
    assert.ok(roleIdx > 0 && tipIdx > 0);
    assert.ok(roleIdx < tipIdx, 'measure-role-label deve vir antes do painel de ajuda');
  });

  it('alias sr-only de confirmar não entra na ordem de tabulação', () => {
    const el = tagById('btn-save-measure');
    assert.ok(el);
    assert.match(el.attrs, /tabindex="-1"/);
    assert.match(el.attrs, /aria-hidden="true"/);
  });

  it('mensagens de import/PDF/cópia são anunciadas', () => {
    for (const id of [
      'home-session-msg',
      'intake-session-msg',
      'session-file-msg',
      'report-pdf-msg',
      'copy-msg',
      'slope-msg',
    ]) {
      const el = tagById(id);
      assert.ok(el, id);
      assert.match(el.attrs, /role="(status|alert)"|aria-live=/, id);
    }
  });

  it('boot declara estado de carregamento visível', () => {
    assert.match(html, /data-app-loading/);
    assert.match(html, /class="app-loading-status"/);
    assert.match(html, /<noscript>/);
  });
});
