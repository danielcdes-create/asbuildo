import assert from 'node:assert/strict';
import { test } from 'node:test';
import { guidanceDiagram } from '../js/ui/measurementIllustration.js';
import { guidanceInventory } from '../scripts/measurement-guidance-inventory.mjs';

const rows = guidanceInventory();

function diagramFor(id, locale) {
  const guidance = rows.find((row) => row.step.id === id)?.guidance;
  assert.ok(guidance, id);
  return guidanceDiagram(guidance, locale);
}

function shapeCoordinates(diagram, tag, className) {
  const shape = new RegExp(`<${tag} class="${className}" ([^>]+)`, 'g');
  return Array.from(diagram.markup.matchAll(shape), ([, attributes]) =>
    Object.fromEntries(
      Array.from(attributes.matchAll(/(\w+)="(-?\d+(?:\.\d+)?)"/g), ([, name, value]) => [
        name,
        Number(value),
      ])
    )
  );
}

function dimension(diagram) {
  const lines = shapeCoordinates(diagram, 'line', 'guide-dimension');
  assert.equal(lines.length, 1, diagram.instruction);
  return lines[0];
}

test('o inventário usa os produtores reais e cobre toda variante enumerada', () => {
  assert.ok(rows.some((r) => r.step.id === 'target_inventario_wall::electrical_12_plate_height'));
  assert.ok(rows.some((r) => r.step.id === 'imported_corner_4' && r.guidance?.station === 4));
  assert.ok(rows.some((r) => r.guidance?.reference === 'behind' && r.guidance?.anchor === 'max'));
  assert.ok(
    rows.some(
      (r) => r.step.id.startsWith('pro_ceiling_panel_') && r.guidance?.geometry === 'wall-back'
    )
  );
  for (const { step, guidance } of rows) {
    assert.ok(guidance, step.id);
    const diagram = guidanceDiagram(guidance);
    assert.ok(diagram.instruction && diagram.caution && diagram.name, step.id);
    assert.doesNotMatch(diagram.markup, /NaN|Infinity|undefined/, step.id);
    assert.match(diagram.markup, /guide-dimension|Outro ponto/, step.id);
  }
  const height = diagramFor('outlet_1_height');
  assert.match(height.instruction, /piso acabado.*centro/i);
  assert.match(height.markup, /x1="151" y1="179" x2="151" y2="103"/);
  const plumb = diagramFor('wall_plumb_1_delta_x');
  assert.match(plumb.markup, /Para dentro.*Para fora/);
  assert.equal((plumb.markup.match(/guide-dimension/g) || []).length, 2);
  const inner = diagramFor('niche_1_depth');
  assert.match(inner.instruction, /Plano da abertura.*Fundo do vão/);
  for (const [id, x1, x2] of [
    ['diagonal_1', 76, 279],
    ['diagonal_2', 279, 76],
  ]) {
    assert.ok(
      diagramFor(id).markup.includes(
        `class="guide-dimension" x1="${x1}" y1="170" x2="${x2}" y2="47"`
      )
    );
  }
});

test('largura e profundidade usam o mesmo recorte real e os eixos corretos', () => {
  const width = diagramFor('proo_sink_1_sink_basin_1_cutout_width');
  const depth = diagramFor('proo_sink_1_sink_basin_1_cutout_depth');
  for (const diagram of [width, depth]) {
    assert.equal(diagram.view, 'Vista de cima');
    assert.match(
      diagram.markup,
      /class="guide-solid" d="M55 48 H305 V173 H55 Z M112 73 V149 H248 V73 Z"/
    );
    assert.match(diagram.caution, /recorte.*oculto.*não medida/i);
  }
  assert.match(width.instruction, /esquerda e direita do recorte/);
  assert.match(depth.instruction, /traseira e frontal do recorte/);
  assert.deepEqual(dimension(width), { x1: 112, y1: 111, x2: 248, y2: 111 });
  assert.deepEqual(dimension(depth), { x1: 180, y1: 73, x2: 180, y2: 149 });
  const english = diagramFor('proo_sink_1_sink_basin_1_cutout_depth', 'en-US');
  assert.equal(english.view, 'Top view');
  assert.match(english.instruction, /back and front edges of the cutout in the slab/);
});

test('folgas chegam à face mais próxima, com origem de parede ou trilho conforme a etapa', () => {
  const wall = diagramFor('target_inventario_wall::clearance_front');
  const track = diagramFor('curtain_1_depth_clearance');
  const cabinet = diagramFor('cabinet_run_1_depth_clear');
  assert.match(wall.instruction, /Face da parede.*Face mais próxima do obstáculo/);
  assert.match(track.instruction, /Parede ou plano do trilho.*Face mais próxima do obstáculo/);
  assert.match(cabinet.instruction, /Face da parede.*Limite livre à frente/);
  for (const diagram of [wall, track, cabinet]) {
    const [wallLine] = shapeCoordinates(diagram, 'line', 'guide-envelope');
    const [firstReference] = shapeCoordinates(diagram, 'line', 'guide-reference');
    const [obstacle] = shapeCoordinates(diagram, 'rect', 'guide-solid');
    const arrow = dimension(diagram);
    const origin = diagram === track ? firstReference.x1 : wallLine.x1;
    if (diagram === track) assert.ok(origin > wallLine.x1);
    assert.equal(arrow.x1, origin);
    assert.equal(arrow.x2, obstacle.x);
    assert.equal(arrow.y1, arrow.y2);
    assert.ok(arrow.y2 > obstacle.y && arrow.y2 < obstacle.y + obstacle.height);
  }
});

test('projeção da porta parte do plano do vão e termina no alcance da folha aberta', () => {
  const diagram = diagramFor('target_inventario_niche::opening_1_projection');
  const [leaf] = shapeCoordinates(diagram, 'line', 'guide-outline');
  const arrow = dimension(diagram);
  const reach = Math.abs(leaf.y2 - leaf.y1);
  assert.equal(diagram.view, 'Vista de cima');
  assert.match(diagram.instruction, /Plano da abertura.*Maior avanço da folha aberta/);
  assert.match(diagram.markup, new RegExp(`A${reach} ${reach} 0 0 1 ${leaf.x2} ${leaf.y2}`));
  assert.equal(arrow.y1, leaf.y1);
  assert.equal(arrow.y2, leaf.y2);
  assert.equal(arrow.x1, arrow.x2);
});

test('cotas internas da cuba e espessura do tampo alcançam as superfícies de leitura', () => {
  const basin = 'proo_sink_1_sink_basin_1_';
  const width = diagramFor(basin + 'inner_width');
  const height = diagramFor(basin + 'inner_height');
  const depth = diagramFor(basin + 'inner_depth');
  assert.match(width.instruction, /Face interna esquerda.*Face interna direita/);
  assert.match(height.instruction, /Fundo interno da cuba.*Borda superior da cuba/);
  assert.match(depth.instruction, /Face interna de trás.*Face interna da frente/);
  assert.deepEqual(dimension(width), { x1: 88, y1: 49, x2: 272, y2: 49 });
  assert.deepEqual(dimension(height), { x1: 180, y1: 147, x2: 180, y2: 69 });
  assert.deepEqual(dimension(depth), { x1: 180, y1: 76, x2: 180, y2: 154 });

  const slab = diagramFor('pro_counter_1_slab_thickness');
  const [surface] = shapeCoordinates(slab, 'rect', 'guide-solid');
  const arrow = dimension(slab);
  assert.match(slab.instruction, /Face superior do tampo.*Face inferior do tampo/);
  assert.equal(arrow.y1, surface.y);
  assert.equal(arrow.y2, surface.y + surface.height);
});

test('bainha e altura sob a escada usam piso acabado e o alvo indicado', () => {
  const curtain = diagramFor('curtain_1_drop_height');
  const [fabric] = shapeCoordinates(curtain, 'rect', 'guide-solid');
  const hem = dimension(curtain);
  assert.match(curtain.instruction, /Piso acabado.*Altura desejada da bainha/);
  assert.equal(hem.y1, 179);
  assert.equal(hem.y2, fabric.y + fabric.height);

  const stair = diagramFor('stair_1_height_low');
  const [floor] = shapeCoordinates(stair, 'line', 'guide-envelope');
  const opening = dimension(stair);
  assert.match(stair.instruction, /Piso acabado.*Face inferior do degrau no ponto útil mais baixo/);
  assert.match(stair.markup, new RegExp(`M47 ${opening.y2} H128 V`));
  assert.ok(opening.x2 >= 47 && opening.x2 <= 128);
  assert.equal(opening.y1, floor.y1);
});

test('folgas laterais terminam no limite de cada lado e o pé-direito identifica a região', () => {
  for (const side of ['left', 'right']) {
    const diagram = diagramFor(`target_inventario_curtain::retraction_${side}`);
    const [obstacle] = shapeCoordinates(diagram, 'rect', 'guide-solid');
    const [opening] = shapeCoordinates(diagram, 'rect', 'guide-outline');
    const arrow = dimension(diagram);
    assert.match(diagram.instruction, /Borda .* do vão.*Primeiro limite lateral/);
    assert.equal(arrow.x1, side === 'left' ? opening.x : opening.x + opening.width);
    assert.equal(arrow.x2, side === 'left' ? obstacle.x + obstacle.width : obstacle.x);
  }

  for (const [id, region] of [
    ['ceiling_corner_4', 'Canto 4'],
    ['ceiling_wall_mid_4', 'Meio da parede 4'],
    ['ceiling_center', 'Centro do ambiente'],
    ['ceiling_near_pillar', 'Junto ao pilar'],
  ]) {
    const diagram = diagramFor(id);
    assert.match(diagram.markup, /Vista de cima/);
    assert.ok(diagram.markup.includes(`>${region}<`));
    assert.match(diagram.caution, /pontos próximos.*numeração do seu croqui/);
    const points = shapeCoordinates(diagram, 'circle', 'guide-point');
    assert.equal(points.filter(({ r }) => r === 2.8).length, 3);
  }
});
