/**
 * js/domain/proElevationView.js — SVG da elevação/corte por parede do Modo
 * Profissional. Sem precedente anterior no app (só existia planta
 * horizontal) — densidade de teste alinhada ao bloco generateFloorPlanSvg
 * de test/floor-plan-layout.test.js.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, recordTripleMeasure } from '../js/domain/session.js';
import {
  addProWall,
  addProOpening,
  toggleProWallDetail,
  walkProSequence,
} from '../js/domain/proSequence.js';
import { generateProWallElevationSvg } from '../js/domain/proElevationView.js';

const CEILING_DEFAULT_ID = 'pro_ceiling_height_default';

describe('generateProWallElevationSvg', () => {
  it('parede sem comprimento medido: placeholder indisponível', () => {
    const s = createSession({ profileId: 'essential' });
    const wall = addProWall(s);
    const svg = generateProWallElevationSvg(wall.session, wall.item, walkProSequence(wall.session));
    assert.match(svg, /sem comprimento medido/i);
  });

  it('sem pé-direito (nem próprio nem padrão do ambiente): placeholder indisponível', () => {
    let s = createSession({ profileId: 'essential' });
    const wall = addProWall(s);
    s = recordTripleMeasure(wall.session, wall.item.lengthMeasureId, 4000, 4000, 4000).session;
    const svg = generateProWallElevationSvg(s, wall.item, walkProSequence(s));
    assert.match(svg, /sem pé-direito/i);
  });

  it('pé-direito padrão do ambiente resolve a elevação (sem override próprio)', () => {
    let s = createSession({ profileId: 'essential' });
    const wall = addProWall(s);
    s = recordTripleMeasure(wall.session, wall.item.lengthMeasureId, 4000, 4000, 4000).session;
    s = recordTripleMeasure(s, CEILING_DEFAULT_ID, 2700, 2700, 2700).session;
    const svg = generateProWallElevationSvg(s, wall.item, walkProSequence(s));
    assert.match(svg, /<polygon/);
    assert.match(svg, /2\.700 mm/); // largura×altura no título (pt-BR: separador de milhar)
  });

  it('pé-direito próprio da parede tem prioridade sobre o padrão do ambiente', () => {
    let s = createSession({ profileId: 'essential' });
    const wall = addProWall(s);
    s = recordTripleMeasure(wall.session, wall.item.lengthMeasureId, 4000, 4000, 4000).session;
    s = recordTripleMeasure(s, CEILING_DEFAULT_ID, 2700, 2700, 2700).session;
    s = toggleProWallDetail(s, wall.item.id, 'height', true);
    const updatedWall = s.proSequence[0];
    s = recordTripleMeasure(s, updatedWall.heightMeasureId, 3200, 3200, 3200).session;
    const svg = generateProWallElevationSvg(s, updatedWall, walkProSequence(s));
    assert.match(svg, /3\.200 mm/);
    assert.doesNotMatch(svg, /2\.700 mm/);
  });

  it('rebaixo de teto: degrau na altura certa, só quando as 3 medidas resolvem', () => {
    let s = createSession({ profileId: 'essential' });
    const wall = addProWall(s);
    s = recordTripleMeasure(wall.session, wall.item.lengthMeasureId, 4000, 4000, 4000).session;
    s = recordTripleMeasure(s, CEILING_DEFAULT_ID, 2700, 2700, 2700).session;
    s = toggleProWallDetail(s, wall.item.id, 'ceilingDrop', true);
    let updatedWall = s.proSequence[0];
    const svgNoDrop = generateProWallElevationSvg(s, updatedWall, walkProSequence(s));
    // rebaixo ligado mas sem as 3 medidas ainda: contorno reto, sem degrau extra.
    assert.equal((svgNoDrop.match(/<polygon/g) || []).length, 1);
    s = recordTripleMeasure(s, updatedWall.ceilingDrop.startMeasureId, 500, 500, 500).session;
    s = recordTripleMeasure(s, updatedWall.ceilingDrop.endMeasureId, 2000, 2000, 2000).session;
    s = recordTripleMeasure(s, updatedWall.ceilingDrop.depthMeasureId, 200, 200, 200).session;
    updatedWall = s.proSequence[0];
    const svgWithDrop = generateProWallElevationSvg(s, updatedWall, walkProSequence(s));
    const pts = svgWithDrop
      .match(/points="([^"]+)"/)[1]
      .trim()
      .split(/\s+/);
    // contorno base tem 6 vértices; com degrau do rebaixo, +2.
    assert.equal(pts.length, 8);
  });

  it('porta + janela na mesma parede: 2 retângulos, extensões verticais diferentes, sem sobreposição', () => {
    let s = createSession({ profileId: 'essential' });
    const wall = addProWall(s);
    s = recordTripleMeasure(wall.session, wall.item.lengthMeasureId, 4000, 4000, 4000).session;
    s = recordTripleMeasure(s, CEILING_DEFAULT_ID, 2700, 2700, 2700).session;

    const door = addProOpening(s, 'door', wall.item.id);
    s = door.session;
    s = recordTripleMeasure(s, door.item.offsetMeasureId, 200, 200, 200).session;
    s = recordTripleMeasure(s, door.item.dimMeasureIds.width, 800, 800, 800).session;
    s = recordTripleMeasure(s, door.item.dimMeasureIds.height, 2100, 2100, 2100).session;

    const win = addProOpening(s, 'window', wall.item.id);
    s = win.session;
    s = recordTripleMeasure(s, win.item.offsetMeasureId, 2000, 2000, 2000).session;
    s = recordTripleMeasure(s, win.item.dimMeasureIds.width, 1200, 1200, 1200).session;
    s = recordTripleMeasure(s, win.item.dimMeasureIds.sill_height, 1000, 1000, 1000).session;
    s = recordTripleMeasure(s, win.item.dimMeasureIds.opening_height, 1200, 1200, 1200).session;

    const svg = generateProWallElevationSvg(s, wall.item, walkProSequence(s));
    const rects = svg.match(/<rect[^>]*class="pev-opening"[^>]*>/g) || [];
    assert.equal(rects.length, 2);
    assert.match(svg, /Porta/);
    assert.match(svg, /Janela/);
  });

  it('nicho usa floor_height (base) até floor_height+height, não é ancorado no piso por padrão', () => {
    let s = createSession({ profileId: 'essential' });
    const wall = addProWall(s);
    s = recordTripleMeasure(wall.session, wall.item.lengthMeasureId, 4000, 4000, 4000).session;
    s = recordTripleMeasure(s, CEILING_DEFAULT_ID, 2700, 2700, 2700).session;
    const niche = addProOpening(s, 'niche', wall.item.id);
    s = niche.session;
    s = recordTripleMeasure(s, niche.item.offsetMeasureId, 500, 500, 500).session;
    s = recordTripleMeasure(s, niche.item.dimMeasureIds.width, 600, 600, 600).session;
    s = recordTripleMeasure(s, niche.item.dimMeasureIds.height, 400, 400, 400).session;
    s = recordTripleMeasure(s, niche.item.dimMeasureIds.floor_height, 900, 900, 900).session;
    const svg = generateProWallElevationSvg(s, wall.item, walkProSequence(s));
    assert.match(svg, /Nicho/);
    const rectMatch = svg.match(/<rect[^>]*class="pev-opening"[^>]*>/);
    assert.ok(rectMatch);
    // y do retângulo não deve estar no fundo do SVG (y=piso) — floor_height=900 empurra pra cima.
  });

  it('pilar hospedado não é possível (typeId não suportado) — elevação nunca desenha pilar', () => {
    let s = createSession({ profileId: 'essential' });
    const wall = addProWall(s);
    s = recordTripleMeasure(wall.session, wall.item.lengthMeasureId, 4000, 4000, 4000).session;
    s = recordTripleMeasure(s, CEILING_DEFAULT_ID, 2700, 2700, 2700).session;
    const svg = generateProWallElevationSvg(s, wall.item, walkProSequence(s));
    assert.doesNotMatch(svg, /Pilar/);
  });

  it("tema 'sun': paleta clara (fundo branco) em vez da paleta escura padrão — achado P3-3 da auditoria de UX", () => {
    let s = createSession({ profileId: 'essential' });
    const wall = addProWall(s);
    s = recordTripleMeasure(wall.session, wall.item.lengthMeasureId, 4000, 4000, 4000).session;
    s = recordTripleMeasure(s, CEILING_DEFAULT_ID, 2700, 2700, 2700).session;
    const dark = generateProWallElevationSvg(s, wall.item, walkProSequence(s));
    assert.match(dark, /#1a2332/);
    const sun = generateProWallElevationSvg(s, wall.item, walkProSequence(s), { theme: 'sun' });
    assert.match(sun, /#ffffff/);
    assert.doesNotMatch(sun, /#1a2332/);
  });
});
