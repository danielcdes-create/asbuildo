import { describe, it } from 'node:test';
import { readAppWiringSource } from './helpers/appWiringSource.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { updateGuideProgress } from '../js/ui/guideView.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'index.html'), 'utf8');
const app = readAppWiringSource(root);
const guideView = readFileSync(join(root, 'js/ui/guideView.js'), 'utf8');

describe('progresso e info-tips do guia (A11Y-02)', () => {
  it('index.html expõe progressbar acessível e região live', () => {
    assert.match(html, /id="progress-bar-wrap"[\s\S]*role="progressbar"/);
    assert.match(html, /aria-valuemin="0"/);
    assert.match(html, /aria-valuemax="100"/);
    assert.match(html, /aria-valuenow="0"/);
    assert.match(html, /aria-valuetext="/);
    assert.match(html, /id="progress-live"[\s\S]*aria-live="polite"/);
    assert.match(html, /id="progress-bar" aria-hidden="true"/);
  });

  it('info-tips do guia têm aria-label nomeado', () => {
    const guideTips = [
      ['info-photos-guide', 'help.photosGuide'],
      ['info-readings', 'help.readings'],
      ['face-hint', 'help.face'],
      ['na-hint', 'help.measureNa'],
      ['info-step-att', 'help.stepPhotos'],
    ];
    for (const [controls, key] of guideTips) {
      assert.match(
        html,
        new RegExp(
          `aria-controls="${controls}"[\\s\\S]{0,160}data-i18n="${key}"[\\s\\S]{0,80}data-i18n-attr="aria-label"`,
          'i'
        ),
        `info-tip ${controls} precisa de data-i18n=${key}`
      );
    }
  });

  it('guideView sincroniza progressbar e anuncia mudanças', () => {
    assert.match(guideView, /updateGuideProgress/);
    assert.match(guideView, /aria-valuenow/);
    assert.match(guideView, /progress-live/);
    assert.match(guideView, /setAttribute\(\s*['"]aria-label['"]/);
    assert.match(guideView, /guide\.pointCounter/);
    assert.match(guideView, /guide\.prepCounter/);
    // Não reusa "Etapa k de M" do roteiro inteiro no contador de progresso de pontos
    assert.doesNotMatch(guideView, /stepLabel = t\('guide\.stepCounter'/);
  });

  it('updateGuideProgress atualiza estado via callback $', () => {
    /** @type {Record<string, any>} */
    const nodes = {
      'progress-label': { textContent: '' },
      'progress-bar': { style: { width: '' } },
      'progress-bar-wrap': {
        attrs: /** @type {Record<string, string>} */ ({}),
        setAttribute(k, v) {
          this.attrs[k] = v;
        },
        getAttribute(k) {
          return this.attrs[k] ?? null;
        },
      },
      'progress-live': { textContent: '' },
    };
    const $ = (id) => nodes[id] || null;
    updateGuideProgress($, { done: 2, total: 10, profileId: 'essential' });
    assert.match(nodes['progress-label'].textContent, /Concluídos 2 de 10/);
    assert.doesNotMatch(nodes['progress-label'].textContent, /Resolvidas \(medidas ou N\/A\)/);
    assert.equal(nodes['progress-bar'].style.width, '20%');
    assert.equal(nodes['progress-bar-wrap'].getAttribute('aria-valuenow'), '20');
    assert.match(nodes['progress-bar-wrap'].getAttribute('aria-valuetext') || '', /2 de 10/);
    assert.match(nodes['progress-live'].textContent, /2 de 10/);

    nodes['progress-live'].textContent = '';
    updateGuideProgress($, { done: 2, total: 10, profileId: 'essential' });
    assert.equal(nodes['progress-live'].textContent, '');
    updateGuideProgress($, { done: 3, total: 10, profileId: 'essential' });
    assert.match(nodes['progress-live'].textContent, /3 de 10/);
  });

  it('lightbox extraído para módulo dedicado', () => {
    assert.match(app, /lightboxController\.js/);
    assert.match(app, /wirePhotoLightbox/);
    // implementação vive no controller; o shell só importa
    assert.match(app, /export function openPhotoLightbox/);
    const shell = readFileSync(join(root, 'js/app/shell/domShell.js'), 'utf8');
    assert.doesNotMatch(shell, /function openPhotoLightbox\s*\(/);
    assert.doesNotMatch(shell, /function closePhotoLightbox\s*\(/);
  });
});

describe('Modo Profissional — a11y do picker e do chip de modo (achados P0-2/P3-1/P3-4 da auditoria de UX)', () => {
  const proGuideView = readFileSync(join(root, 'js/ui/proGuideView.js'), 'utf8');
  const guideHandlers = readFileSync(join(root, 'js/app/shell/guideHandlers.js'), 'utf8');

  it('index.html tem #guide-mode-badge escondido por padrão, dentro do cabeçalho do guia', () => {
    assert.match(html, /id="guide-mode-badge" class="guide-mode-badge hidden"/);
  });

  it('renderGuidePanel mantém #guide-mode-badge oculto na captura única Profissional', () => {
    assert.match(guideHandlers, /guide-mode-badge/);
    assert.match(guideHandlers, /modeBadge\.classList\.add\('hidden'\)/);
    assert.match(guideHandlers, /modeBadge\.hidden = true/);
  });

  it('troca de medida começa no topo sem foco automático no campo', () => {
    assert.match(guideHandlers, /function pinCollectField/);
    assert.match(guideHandlers, /api\.scrollToTop\(\)/);
    assert.doesNotMatch(guideHandlers, /setTimeout\(\s*\(\)\s*=>\s*\{[^}]*r1el\.focus\(\)/s);
  });

  it('renderProGuideView delega ao shell o início da página', () => {
    assert.doesNotMatch(proGuideView, /host\.scrollIntoView\(/);
    assert.match(proGuideView, /focusTarget\.focus\(\{ preventScroll: true \}\)/);
    // Achado P0-2: o app inteiro segue a regra de não usar setTimeout pra
    // foco (corrida sob carga, ver js/app/shell/guideHandlers.js) — o
    // scroll+foco do picker precisa ser síncrono, não adiado.
    assert.doesNotMatch(proGuideView, /setTimeout\(\s*\(\)\s*=>\s*{[^}]*\.focus\(\)/s);
  });

  it('pickers do Modo Profissional usam role="group" com heading associado (aria-labelledby)', () => {
    const pickerBlocks = proGuideView.match(/<div class="pro-picker(?:\s[^"]*)?"[^>]*>/g) || [];
    assert.ok(pickerBlocks.length >= 3, 'esperava os 3 pickers (tipo/parede-anfitriã/ângulo)');
    for (const block of pickerBlocks) {
      assert.match(block, /role="group"/);
      assert.match(block, /aria-labelledby="pro-picker-heading"/);
    }
  });
});
