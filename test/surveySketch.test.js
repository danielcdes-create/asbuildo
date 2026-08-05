/**
 * Croqui SVG numerado (D-P2).
 */
import { describe, it } from 'node:test';
import { readAppWiringSource } from './helpers/appWiringSource.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getSurveySketchMeta,
  polygonVertices,
  generateSurveySketchSvg,
  surveySketchDataUrl,
  wallEdgesCcwFromEntry,
} from '../js/domain/surveySketch.js';
import {
  createEssentialScope,
  createSurveyScope,
  setModuleEnabled,
  setQuantity,
} from '../js/domain/profiles.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('surveySketch domain (D-P2)', () => {
  it('getSurveySketchMeta lê paredes/portas/janelas do escopo', () => {
    let scope = createEssentialScope();
    scope = setQuantity(scope, 'wall', 6);
    scope = setQuantity(scope, 'door', 2);
    scope = setQuantity(scope, 'window', 3);
    const meta = getSurveySketchMeta(scope);
    assert.equal(meta.walls, 6);
    assert.equal(meta.doors, 2);
    assert.equal(meta.windows, 3);
    assert.equal(meta.profileId, 'essential');
  });

  it('getSurveySketchMeta zera portas/janelas se módulo off', () => {
    let scope = createSurveyScope('generic');
    scope = setModuleEnabled(scope, 'door', false);
    scope = setModuleEnabled(scope, 'window', false);
    const meta = getSurveySketchMeta(scope);
    assert.equal(meta.doors, 0);
    assert.equal(meta.windows, 0);
    assert.ok(meta.walls >= 3);
  });

  it('polygonVertices gera n pontos e fecha em n lados', () => {
    const pts = polygonVertices(4, 100, 100, 50, 40);
    assert.equal(pts.length, 4);
    for (const p of pts) {
      assert.ok(Number.isFinite(p.x));
      assert.ok(Number.isFinite(p.y));
    }
    const pts6 = polygonVertices(6, 0, 0, 10, 10);
    assert.equal(pts6.length, 6);
  });

  it('polygonVertices clampa n inválido', () => {
    assert.equal(polygonVertices(2, 0, 0, 1, 1).length, 3);
    assert.equal(polygonVertices(99, 0, 0, 1, 1).length, 6); // MAX_WALLS
  });

  it('generateSurveySketchSvg tem P1…N, ENTRADA, CCW e contagem de paredes', () => {
    const scope = setQuantity(createEssentialScope(), 'wall', 5);
    const svg = generateSurveySketchSvg(scope, { idPrefix: 't' });
    assert.match(svg, /<svg\b/);
    assert.match(svg, /ENTRADA/);
    assert.match(svg, /CCW/);
    assert.match(svg, /anti-hor/);
    assert.match(svg, /Parede 1…5/);
    for (let i = 1; i <= 5; i++) {
      assert.match(svg, new RegExp(`>P${i}<`));
    }
    assert.doesNotMatch(svg, />P6</);
    assert.match(svg, /id="t-arrow"/);
    assert.match(svg, /marker-end: url\(#t-arrow\)/);
    // fragment injectável (sem XML declaration)
    assert.doesNotMatch(svg, /<\?xml/);
  });

  it('rótulo "P1" (entrada) não colide com "ENTRADA" — achado do usuário no celular (sketch overlap)', () => {
    // Antes do fix, a posição de "P1" e a de "ENTRADA" vinham de duas
    // fórmulas independentes que coincidiam a só 6 unidades de distância —
    // texto 13px + 11px bold sobrepondo visualmente (mais perceptível em
    // telas pequenas). Cobre 3..6 paredes (todas as topologias suportadas).
    for (let n = 3; n <= 6; n++) {
      const scope = setQuantity(createEssentialScope(), 'wall', n);
      const svg = generateSurveySketchSvg(scope, { idPrefix: `ov${n}` });
      const p1Match = svg.match(/<text x="[\d.]+" y="([\d.]+)"[^>]*>P1<\/text>/);
      const entradaMatch = svg.match(/<text class="sk-entry" x="[\d.]+" y="([\d.]+)"/);
      assert.ok(p1Match, `n=${n}: rótulo P1 não encontrado`);
      assert.ok(entradaMatch, `n=${n}: ENTRADA não encontrado`);
      const p1Y = Number(p1Match[1]);
      const entradaY = Number(entradaMatch[1]);
      assert.ok(
        entradaY - p1Y >= 18,
        `n=${n}: gap entre P1 (y=${p1Y}) e ENTRADA (y=${entradaY}) é só ${entradaY - p1Y}, esperado ≥18`
      );
    }
  });

  it('SVG 4 paredes tem porta(s)/janela(s) no caption se módulos on', () => {
    const scope = createEssentialScope();
    const svg = generateSurveySketchSvg(scope);
    assert.match(svg, /1 porta/);
    assert.match(svg, /1 janela/);
  });

  it('SVG sem módulo porta/janela anota “sem módulo”', () => {
    let scope = createEssentialScope();
    scope = setModuleEnabled(scope, 'door', false);
    scope = setModuleEnabled(scope, 'window', false);
    const svg = generateSurveySketchSvg(scope);
    assert.match(svg, /sem módulo porta/);
    assert.match(svg, /sem módulo janela/);
  });

  it('generateSurveySketchSvg é determinístico', () => {
    const scope = createEssentialScope();
    const a = generateSurveySketchSvg(scope, { idPrefix: 'x' });
    const b = generateSurveySketchSvg(scope, { idPrefix: 'x' });
    assert.equal(a, b);
  });

  it('wallEdgesCcwFromEntry: P2 a leste da entrada (CCW planta)', () => {
    const n = 4;
    const verts = polygonVertices(n, 160, 142, 96, 84);
    const mid = (i) => {
      const a = verts[i];
      const b = verts[(i + 1) % n];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };
    let entry = 0;
    let maxY = -Infinity;
    for (let i = 0; i < n; i++) {
      if (mid(i).y > maxY) {
        maxY = mid(i).y;
        entry = i;
      }
    }
    const order = wallEdgesCcwFromEntry(n, entry);
    assert.equal(order[0], entry);
    assert.ok(mid(order[1]).x > mid(order[0]).x, 'P2 à direita (leste)');
  });

  it('surveySketchDataUrl é data:image/svg+xml', () => {
    const url = surveySketchDataUrl(createEssentialScope());
    assert.match(url, /^data:image\/svg\+xml/);
    assert.ok(url.includes('ENTRADA') || decodeURIComponent(url).includes('ENTRADA'));
  });
});

describe('surveySketch UI wiring', () => {
  it('index.html tem containers de croqui no intake e no guia', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    assert.match(html, /id="survey-sketch"/);
    assert.match(html, /id="survey-sketch-wrap"/);
    assert.match(html, /id="guide-survey-sketch"/);
    assert.match(html, /id="guide-survey-sketch-wrap"/);
    assert.match(html, /Croqui da convenção/i);
  });

  it('app.js importa e renderiza croqui no scope e na convenção', () => {
    const app = readAppWiringSource(root);
    assert.match(app, /generateSurveySketchSvg/);
    assert.match(app, /surveySketch\.js['"]/);
    assert.match(app, /renderSurveySketch/);
    assert.match(app, /survey-sketch/);
    // D-P6: convenção no guia fica em guideView
    const guide = readFileSync(join(root, 'js/ui/guideView.js'), 'utf8');
    assert.match(guide, /setup_survey_convention/);
    assert.match(guide, /guide-survey-sketch/);
  });

  it('styles.css define .survey-sketch', () => {
    const css = readFileSync(join(root, 'css/styles.css'), 'utf8');
    assert.match(css, /\.survey-sketch\b/);
    assert.match(css, /\.survey-sketch-wrap\b/);
  });
});
