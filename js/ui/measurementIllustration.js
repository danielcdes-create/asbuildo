// @ts-check
import { uiText } from '../domain/uiSystemText.js';

/** @typedef {NonNullable<ReturnType<typeof import('../domain/measurementGuidance.js').measurementGuidance>>} Guidance */

const escape = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[c]
  );

const line = (x1, y1, x2, y2, cls = 'guide-outline') =>
  `<line class="${cls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
const rect = (x, y, w, h, cls = 'guide-solid') =>
  `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
const path = (d, cls = 'guide-outline') => `<path class="${cls}" d="${d}"/>`;
const dot = (x, y, r = 3) => `<circle class="guide-point" cx="${x}" cy="${y}" r="${r}"/>`;
const label = (x, y, value) =>
  `<text x="${x}" y="${y}" text-anchor="middle">${escape(value)}</text>`;

// Arrowheads are local geometry so diagrams can coexist without duplicate SVG IDs.
function dimension(x1, y1, x2, y2) {
  const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
  const tip = (x, y, rotation) =>
    `<path class="guide-arrow" transform="translate(${x} ${y}) rotate(${rotation})" d="M0 0 L9 -4 L9 4 Z"/>`;
  return line(x1, y1, x2, y2, 'guide-dimension') + tip(x1, y1, angle) + tip(x2, y2, angle + 180);
}

function horizontal(x1, x2, y, a = y, b = a) {
  return (
    line(x1, a, x1, y, 'guide-reference') +
    line(x2, b, x2, y, 'guide-reference') +
    dot(x1, a) +
    dot(x2, b) +
    dimension(x1, y, x2, y)
  );
}

function vertical(y1, y2, x, a = x, b = a) {
  return (
    line(a, y1, x, y1, 'guide-reference') +
    line(b, y2, x, y2, 'guide-reference') +
    dot(a, y1) +
    dot(b, y2) +
    dimension(x, y1, x, y2)
  );
}

const POINTS =
  /^(outlet|switch|gas_valve|water_valve|water_tap|water_point|gas_point|drain|hole|faucet|water|gas|sewer|pipe_pt)$/;
const OPENINGS =
  /^(door|window|curtain|blind|opening|niche|cabinet_run|appliance_column|washer|shower_box)$/;

/** @type {Record<string, [string, string]>} */
const OBJECTS = {
  room: ['ambiente', 'room'],
  wall: ['parede', 'wall'],
  door: ['porta', 'door'],
  window: ['janela', 'window'],
  pillar: ['pilar', 'column'],
  ceiling_drop: ['forro rebaixado', 'lowered ceiling'],
  counter: ['bancada', 'counter'],
  fridge: ['geladeira', 'fridge'],
  stove: ['fogão', 'stove'],
  sink: ['pia', 'sink'],
  outlet: ['tomada', 'outlet'],
  switch: ['interruptor', 'switch'],
  panel: ['quadro elétrico', 'electrical panel'],
  electrical_panel: ['quadro elétrico', 'electrical panel'],
  baseboard: ['rodapé', 'baseboard'],
  floor_level: ['piso', 'floor'],
  wall_plumb: ['parede', 'wall'],
  curtain: ['cortina', 'curtain'],
  blind: ['persiana', 'blind'],
  niche: ['nicho', 'recess'],
  cabinet_run: ['vão do móvel', 'cabinet opening'],
  beam: ['viga', 'beam'],
  cornice: ['sanca', 'cove'],
  threshold: ['soleira', 'threshold'],
  ac_unit: ['ar-condicionado', 'AC unit'],
  shaft: ['prumada', 'shaft'],
  appliance_column: ['torre de eletros', 'appliance tower'],
  washer: ['vão da lavadora', 'washer opening'],
  hood: ['coifa', 'hood'],
  railing: ['guarda-corpo', 'railing'],
  stair: ['vão sob a escada', 'space under stairs'],
  shower_box: ['box', 'shower enclosure'],
  table: ['mesa', 'table'],
  rug: ['tapete', 'rug'],
  custom: ['medida livre', 'custom measurement'],
  segment: ['trecho da parede', 'wall segment'],
  opening: ['porta / janela', 'door / window'],
  obstacle: ['obstáculo', 'obstruction'],
  bowl: ['cuba', 'basin'],
  basin: ['cuba', 'basin'],
  trap: ['sifão', 'trap'],
  siphon: ['sifão', 'trap'],
  pipe: ['tubulação', 'pipework'],
  pipe_pt: ['tubo', 'pipe'],
  support: ['apoio', 'support'],
  stone: ['pedra', 'slab'],
  backsplash: ['frontão', 'backsplash'],
  rim: ['borda elevada', 'raised rim'],
  apron: ['saia da pedra', 'apron'],
  faucet: ['torneira', 'faucet'],
  water: ['conexão de água', 'water connection'],
  sewer: ['saída de esgoto', 'sewer outlet'],
  gas: ['registro de gás', 'gas valve'],
  bracket: ['mão-francesa', 'bracket'],
  access: ['espaço livre', 'clear space'],
  gas_valve: ['registro de gás', 'gas valve'],
  water_valve: ['registro de água', 'water valve'],
  water_tap: ['torneira', 'tap'],
  water_point: ['ponto de água', 'water point'],
  gas_point: ['ponto de gás', 'gas point'],
  drain: ['saída', 'drain'],
  hole: ['furo da torneira', 'tap hole'],
  other: ['elemento', 'element'],
};

/** @param {string} o @param {number} l @param {number} t @param {number} r @param {number} b @param {boolean} profile */
function objectShape(o, l, t, r, b, profile) {
  const w = r - l,
    h = b - t,
    cx = (l + r) / 2,
    cy = (t + b) / 2;
  if (profile) {
    if (/^(bowl|basin|sink)$/.test(o))
      return path(
        `M${l},${t} H${r} V${b - 10} Q${r},${b} ${r - 12},${b} H${l + 12} Q${l},${b} ${l},${b - 10} Z`,
        'guide-solid'
      );
    if (OPENINGS.test(o)) return path(`M${l} ${t + 8} V${t} H${r} V${b} H${l} V${b - 8}`);
    if (o === 'bracket') return path(`M${l} ${t} H${r} L${l} ${b} Z`, 'guide-solid');
    return rect(l, t, w, h, o === 'access' ? 'guide-reference' : 'guide-solid');
  }
  if (o === 'switch') return rect(l, t, w, h) + rect(cx - 8, cy - 10, 16, 20, 'guide-outline');
  if (o === 'outlet')
    return (
      rect(l, t, w, h) +
      [cx - 6, cx + 6]
        .map((x) => `<circle class="guide-outline" cx="${x}" cy="${cy}" r="2.4"/>`)
        .join('')
    );
  if (POINTS.test(o))
    return `<circle class="guide-solid" cx="${cx}" cy="${cy}" r="${Math.min(w, h) / 2}"/>`;
  if (o === 'door')
    return (
      path(`M${l} ${b} V${t} H${r} V${b}`) +
      path(`M${l - 5} ${b} V${t - 5} H${r + 5} V${b}`) +
      line(r - 22, cy, r - 11, cy)
    );
  if (/^(window|blind|curtain|opening|shower_box)$/.test(o))
    return (
      rect(l, t, w, h, 'guide-outline') + line(cx, t, cx, b) + line(l, cy, r, cy, 'guide-reference')
    );
  if (/^(niche|cabinet_run|appliance_column|washer|segment|access)$/.test(o))
    return rect(l, t, w, h, 'guide-reference');
  if (/^(counter|stone|table)$/.test(o))
    return (
      rect(l, t, w, h) +
      (o === 'stone' ? '' : line(l + 13, b, l + 13, 177) + line(r - 13, b, r - 13, 177))
    );
  if (o === 'railing') return line(l, t, r, t) + [l, cx, r].map((x) => line(x, t, x, b)).join('');
  if (o === 'stair')
    return path(`M${l} ${b - 14} H${l + w / 3} V${b - 28} H${l + (w * 2) / 3} V${t} H${r}`);
  if (/^(trap|siphon|pipe)$/.test(o))
    return path(`M${l + 14} ${t} V${cy} Q${l + 14} ${b} ${cx} ${b} T${r - 14} ${cy} H${r}`);
  if (/^(bowl|basin|sink)$/.test(o))
    return path(`M${l} ${t} H${r} L${r - 12} ${b} H${l + 12} Z`, 'guide-solid');
  if (o === 'bracket') return path(`M${l} ${t} H${r} L${l} ${b} Z`, 'guide-solid');
  if (o === 'fridge')
    return rect(l, t, w, h) + line(l, t + h / 3, r, t + h / 3) + line(r - 15, cy, r - 15, cy + 18);
  if (o === 'ac_unit' || o === 'hood') return rect(l, t, w, h) + line(l + 8, b - 7, r - 8, b - 7);
  return rect(l, t, w, h);
}

/** @param {Guidance} g @param {string} [locale] */
export function guidanceDiagram(g, locale = 'pt-BR') {
  const say = (pt, en) => uiText(pt, en, locale);
  const { object: o, geometry: k, station: n, reference, anchor, face, spatialFamily } = g;
  const name = say(...(OBJECTS[o] || OBJECTS.other));
  const floor = say('Piso acabado', 'Finished floor');
  const ceiling = say('Teto alto', 'Upper ceiling');
  const wall = say('Face da parede', 'Wall face');
  const left = say('Canto esquerdo', 'Left corner');
  const right = say('Canto direito', 'Right corner');
  const center = say('Centro', 'Center');
  const front = say('Borda da frente', 'Front edge');
  const rear = say('Borda de trás', 'Back edge');
  const base = say('Borda de baixo', 'Bottom edge');
  const top = say('Borda de cima', 'Top edge');
  const opening = say('Plano da abertura', 'Opening plane');
  const interior = say('Interior do ambiente', 'Room interior');
  let view = say('Vista de frente', 'Front view');
  let caution = say(
    'Mantenha a trena alinhada com a cota azul.',
    'Keep the tape aligned with the blue dimension.'
  );
  let instruction;
  const measure = (a, b) => say(`Meça de “${a}” até “${b}”.`, `Measure from “${a}” to “${b}”.`);
  let svg;
  // Shared coordinate system in elevation and section.
  const L = 34,
    R = 326,
    F = 179,
    C = 36;
  let [l, t, r, b] = POINTS.test(o)
    ? [170, 87, 202, 119]
    : o === 'wall'
      ? [L, C, R, F]
      : o === 'segment'
        ? [105, C, 250, F]
        : o === 'baseboard' || o === 'threshold' || o === 'rug'
          ? [119, 155, 258, F]
          : o === 'door' || o === 'shower_box' || o === 'fridge' || o === 'railing'
            ? [113, 55, 252, F]
            : /^(ceiling_drop|beam|cornice)$/.test(o)
              ? [116, C, 249, 73]
              : /^(counter|stone|table)$/.test(o)
                ? [110, 100, 255, 115]
                : o === 'ac_unit' || o === 'hood'
                  ? [114, 61, 254, 89]
                  : [112, 66, 251, 150];
  if (k === 'top-gap' && o === 'window') t = 79;
  if (k === 'floor-center' && o === 'drain') [l, t, r, b] = [164, 126, 198, 160];
  if (k === 'mount-width' && reference === 'unknown') {
    caution = say(
      'Defina o tipo de montagem antes de comparar as medidas.',
      'Decide how it will mount before comparing dimensions.'
    );
  }
  if (face === 'ext' && /^(window|door|curtain|opening)$/.test(o)) {
    l -= 10;
    t -= 7;
    r += 10;
    if (b < F) b += 7;
  }
  const cx = (l + r) / 2,
    cy = (t + b) / 2;
  const elevation = () => path(`M${L} ${F} V${C} H${R} V${F} Z`, 'guide-envelope');
  const stationX = (i) => [null, l + 14, cx, r - 14][i] ?? cx;
  const stationY = (i) => [null, b - 12, cy, t + 12][i] ?? cy;
  const shape = () => objectShape(o, l, t, r, b, false);
  const plan = () => {
    view = say('Vista de cima', 'Top view');
  };
  const side = () => {
    view = say('Vista de lado', 'Side view');
  };

  if (k === 'slab-thickness') {
    side();
    svg =
      rect(77, 82, 175, 36) +
      path('M77 118 V154 H96 V118 M104 118 V173 H224 V118', 'guide-reference') +
      vertical(82, 118, 277, 252) +
      label(165, 69, say('Tampo', 'Countertop')) +
      label(164, 197, say('Armário e saia fora da cota', 'Cabinet and apron outside dimension'));
    instruction = measure(
      say('Face superior do tampo', 'Top of countertop'),
      say('Face inferior do tampo', 'Underside of countertop')
    );
    caution = say(
      'Escolha um trecho acessível da chapa, sem incluir a saia ou o armário.',
      'Choose an accessible part of the slab, excluding the apron and cabinet.'
    );
  } else if (k === 'inner-width' || k === 'inner-height') {
    view = say('Corte da cuba', 'Basin section');
    svg =
      path(
        'M65 69 H88 Q95 138 122 147 H237 Q265 138 272 69 H295 V82 H283 Q275 151 240 162 H119 Q85 151 77 82 H65 Z',
        'guide-solid'
      ) +
      line(88, 69, 272, 69, 'guide-reference') +
      (k === 'inner-width' ? horizontal(88, 272, 49, 69) : vertical(147, 69, 180)) +
      label(180, 189, say('Interior da cuba', 'Basin interior'));
    instruction =
      k === 'inner-width'
        ? measure(
            say('Face interna esquerda', 'Inside left face'),
            say('Face interna direita', 'Inside right face')
          )
        : measure(
            say('Fundo interno da cuba', 'Inside bottom of basin'),
            say('Borda superior da cuba', 'Upper rim of basin')
          );
    caution = say('Use as superfícies internas da cuba.', 'Use the basin’s inside surfaces.');
  } else if (k === 'left-gap' || k === 'right-gap') {
    const toLeft = k === 'left-gap';
    const edge = toLeft ? l : r;
    const limit = toLeft ? L + 35 : R - 35;
    svg =
      elevation() +
      shape() +
      rect(toLeft ? limit - 24 : limit, 86, 24, 69) +
      horizontal(edge, limit, 132) +
      label((edge + limit) / 2, 62, say('Vão livre', 'Clear space')) +
      label(toLeft ? L + 38 : R - 38, 202, say('Limite lateral', 'Side limit'));
    instruction = measure(
      toLeft
        ? say('Borda esquerda do vão', 'Left edge of the opening')
        : say('Borda direita do vão', 'Right edge of the opening'),
      say('Primeiro limite lateral', 'First side limit')
    );
    caution = say(
      'Considere a parede, o painel ou o obstáculo mais próximo desse lado.',
      'Use the nearest wall, panel or obstruction on that side.'
    );
  } else if (k === 'floor-end') {
    const hem = 151;
    svg =
      elevation() +
      line(l - 10, t, r + 10, t, 'guide-envelope') +
      rect(l, t, r - l, hem - t) +
      [l + 24, cx, r - 24].map((x) => line(x, t, x, hem, 'guide-reference')).join('') +
      vertical(F, hem, r + 27, r + 27, r) +
      label(cx, t - 12, say('Trilho', 'Track')) +
      label(cx, hem - 13, say('Bainha desejada', 'Desired hem')) +
      label(180, F + 21, floor);
    instruction = measure(floor, say('Altura desejada da bainha', 'Desired hem height'));
    caution = say(
      'Anote onde a bainha deve terminar: piso, soleira ou peitoril.',
      'Note where the hem should end: floor, threshold or sill.'
    );
  } else if (o === 'stair' && k === 'floor-bottom') {
    const lowStep = 138;
    svg =
      path(`M47 ${lowStep} H128 V107 H203 V75 H278 V49 H326`, 'guide-envelope') +
      line(34, F, 326, F, 'guide-envelope') +
      vertical(F, lowStep, 91) +
      label(104, 94, say('Degrau mais baixo útil', 'Lowest usable tread')) +
      label(180, F + 21, floor);
    instruction = measure(
      floor,
      say(
        'Face inferior do degrau no ponto útil mais baixo',
        'Underside of the tread at the lowest usable point'
      )
    );
  } else if (k === 'ceiling-station') {
    const refStr = reference || '';
    const isCorner = refStr.startsWith('corner_');
    const isWall = refStr.startsWith('wall_mid_');
    const isPillar = refStr === 'near_pillar';
    const region = isCorner
      ? say('Canto ', 'Corner ') + refStr.slice('corner_'.length)
      : isWall
        ? say('Meio da parede ', 'Wall midpoint ') + refStr.slice('wall_mid_'.length)
        : isPillar
          ? say('Junto ao pilar', 'Next to the column')
          : say('Centro do ambiente', 'Room center');
    const [x, y] = isCorner ? [210, 143] : isWall ? [259, 143] : [259, 108];
    view = say('Corte e localização em planta', 'Section and location on plan');
    svg =
      line(32, 64, 157, 64, 'guide-envelope') +
      line(32, 155, 157, 155, 'guide-envelope') +
      vertical(155, 64, 94) +
      label(94, 48, say('Teto acabado', 'Finished ceiling')) +
      label(94, 176, floor) +
      rect(191, 64, 137, 91, 'guide-envelope') +
      (isPillar ? rect(244, 78, 30, 17) : '') +
      label(260, 48, say('Vista de cima', 'Top view')) +
      line(x - 11, y, x + 11, y, 'guide-reference') +
      [-11, 0, 11].map((delta) => dot(x + delta, y, 2.8)).join('') +
      label(260, 176, region);
    instruction = measure(floor, say('Teto acabado', 'Finished ceiling'));
    caution = say(
      `Faça três leituras verticais em pontos próximos, na região “${region}”. Use a numeração do seu croqui.`,
      `Take three vertical readings at nearby points in the “${region}” area. Follow your sketch’s numbering.`
    );
  } else if (k === 'span' || k === 'ceiling-height') {
    svg = elevation();
    if (k === 'span') {
      const ys = spatialFamily ? [154, 111, 68] : [111];
      svg += ys
        .map(
          (y, i) => horizontal(L, R, y) + (spatialFamily ? label(180, y - 8, 'L' + (i + 1)) : '')
        )
        .join('');
      instruction = measure(left, right);
    } else {
      const segment = o === 'segment';
      if (segment) svg += rect(l, C, r - l, F - C, 'guide-reference');
      const xs = n ? [stationX(n)] : spatialFamily ? [82, 180, 278] : [180];
      svg += xs
        .map(
          (x, i) =>
            vertical(F, C, x) + (spatialFamily && !n ? label(x + 16, 106, 'L' + (i + 1)) : '')
        )
        .join('');
      svg += label(180, F + 19, floor) + label(180, C - 12, ceiling);
      instruction = measure(floor, ceiling);
    }
  } else if (/^(plumb|plumb-height)$/.test(k)) {
    side();
    const origins = k === 'plumb' ? [84, 242] : [169];
    svg = origins
      .map((x, i) => {
        const end = x + (i ? -38 : 38);
        return (
          line(x, 53, x, 168, 'guide-reference') +
          line(x, 164, end, 61) +
          line(x - 45, 164, x + 85, 164) +
          (k === 'plumb' ? horizontal(x, end, 61) : vertical(164, 61, x - 36, x, end)) +
          label(
            x + 16,
            187,
            k === 'plumb'
              ? i
                ? say('Para fora', 'Outward')
                : say('Para dentro', 'Inward')
              : reference === 'floor'
                ? floor
                : say('Base do trecho', 'Section base')
          ) +
          (k === 'plumb' ? label(x + 16, 211, interior + ' →') : '')
        );
      })
      .join('');
    instruction =
      k === 'plumb'
        ? say(
            'Alinhe o fio de prumo ou laser na vertical e meça o afastamento horizontal da parede.',
            'Set up a plumb line or vertical laser and measure the horizontal gap to the wall.'
          )
        : say(
            'Meça da base do trecho até a altura onde leu o afastamento.',
            'Measure from the section base up to the point where you read the gap.'
          );
    caution = say(
      'Use a mesma referência vertical em todas as leituras.',
      'Keep the same vertical reference for every reading.'
    );
  } else if (/^(level-|support-level)/.test(k)) {
    side();
    const run = k === 'level-run';
    if (run) {
      plan();
      svg =
        rect(42, 46, 277, 138, 'guide-envelope') +
        dimension(100, 151, 262, 77) +
        dot(100, 151) +
        dot(262, 77) +
        label(84, 162, 'A') +
        label(278, 76, 'B');
      instruction = say(
        'Meça em linha reta no piso, do ponto A ao ponto B.',
        'Measure in a straight line on the floor from A to B.'
      );
      caution = say(
        'Use as mesmas marcas das leituras de nível.',
        'Use the same marks as the level readings.'
      );
    } else {
      const supports = k === 'support-level';
      const xs = supports ? [72, 145, 220, 290] : [90, 267];
      const floorAt = (x) => 167 - ((x - 37) * 35) / (322 - 37);
      svg =
        line(37, 63, 322, 63, 'guide-reference') +
        path('M37 167 L322 132') +
        label(180, 47, say('Referência horizontal comum', 'Common level line'));
      svg += xs
        .map(
          (x, i) =>
            (supports || i === Number(k === 'level-b')
              ? vertical(63, floorAt(x), x)
              : line(x, 63, x, floorAt(x), 'guide-reference')) +
            label(x, floorAt(x) + 26, supports ? 'A' + (i + 1) : i ? 'B' : 'A')
        )
        .join('');
      instruction = supports
        ? say(
            'Leia a altura do piso em cada apoio usando a mesma linha de nível.',
            'Read the floor level at each support using one level line.'
          )
        : say(
            `Leia o nível no piso no ponto ${k === 'level-a' ? 'A' : 'B'}.`,
            `Read the floor level at point ${k === 'level-a' ? 'A' : 'B'}.`
          );
      caution = say(
        'Conserve a referência para comparar os pontos.',
        'Keep the reference fixed when comparing points.'
      );
    }
  } else if (/^(corner-|diagonal-)/.test(k)) {
    const corner = k.startsWith('corner-');
    if (o === 'room' || corner) plan();
    if (corner) {
      const points = { O: [76, 165], A: [274, 165], B: [133, 65] };
      const [a, b] = k.slice(-2).toUpperCase().split('');
      svg =
        path('M133 65 L76 165 H274') +
        line(133, 65, 274, 165, 'guide-reference') +
        dimension(...points[a], ...points[b]) +
        Object.entries(points)
          .map(([key, [x, y]]) => dot(x, y) + label(x - 12, y + 20, key))
          .join('');
      instruction = measure(a, b);
      caution = say(
        'Mantenha os mesmos pontos A e B nas três cotas do canto.',
        'Keep A and B fixed for all three corner dimensions.'
      );
    } else {
      if (o === 'room' || o === 'wall') [l, t, r, b] = [76, 47, 279, 170];
      const second = k.endsWith('2');
      const [x1, x2] = second ? [r, l] : [l, r];
      svg =
        rect(l, t, r - l, b - t, 'guide-outline') +
        line(x2, b, x1, t, 'guide-reference') +
        dimension(x1, b, x2, t) +
        dot(x1, b) +
        dot(x2, t) +
        label(x1, b + 19, 'A') +
        label(x2, t - 12, 'B');
      instruction = second
        ? measure(
            say('Canto inferior direito', 'Bottom right corner'),
            say('Canto superior esquerdo', 'Top left corner')
          )
        : measure(
            say('Canto inferior esquerdo', 'Bottom left corner'),
            say('Canto superior direito', 'Top right corner')
          );
      caution = say(
        'Mantenha os mesmos quatro cantos para a outra diagonal.',
        'Use the same four corners for the other diagonal.'
      );
    }
  } else if (/^(grid-gap|back-depth|straightedge)$/.test(k)) {
    side();
    const grid = k === 'grid-gap';
    const back = k === 'back-depth';
    const datum = back
      ? opening
      : grid
        ? say('Plano de referência', 'Reference plane')
        : say('Régua reta', 'Straightedge');
    svg =
      line(237, 42, 237, 169, grid || back ? 'guide-reference' : 'guide-outline') +
      path('M237 42 Q195 72 195 117 Q195 147 237 169') +
      horizontal(195, 237, 117) +
      label(247, 191, datum);
    if (n) {
      const rows = grid ? 3 : 2;
      const row = grid ? Math.floor((n - 1) / 3) : Number(reference === 'lower');
      const col = (n - 1) % 3;
      svg +=
        rect(43, 65, 102, rows * 33, 'guide-outline') +
        rect(43 + 34 * col, 65 + 33 * row, 34, 33, 'guide-highlight') +
        [1, 2].map((i) => line(43 + 34 * i, 65, 43 + 34 * i, 65 + rows * 33)).join('') +
        Array.from({ length: rows - 1 }, (_, i) => line(43, 98 + 33 * i, 145, 98 + 33 * i)).join(
          ''
        );
    }
    instruction = back
      ? measure(opening, say('Fundo onde o móvel encosta', 'Back where the cabinet sits'))
      : grid
        ? say(
            'Meça do plano de referência à parede no ponto marcado.',
            'Measure from the reference plane to the wall at the marked cell.'
          )
        : say(
            'Encoste a régua reta e meça a maior folga entre a régua e a superfície.',
            'Place a straightedge on the surface and measure the largest gap.'
          );
    caution = grid
      ? say(
          'Mantenha o mesmo plano em toda a grade 3 × 3.',
          'Use the same plane across the 3 × 3 grid.'
        )
      : say(
          'Meça a folga no ponto indicado, perpendicularmente à referência.',
          'Measure the gap at the marked point, perpendicular to the reference.'
        );
  } else if (/^(custom|identify)$/.test(k)) {
    if (k === 'identify') {
      svg =
        objectShape('outlet', 70, 76, 128, 133, false) +
        objectShape('switch', 152, 76, 210, 133, false) +
        objectShape('water_point', 233, 76, 291, 133, false) +
        label(99, 160, say('Tomada', 'Outlet')) +
        label(181, 160, say('Interruptor', 'Switch')) +
        label(262, 160, say('Outro ponto', 'Other point'));
      instruction = say(
        'Identifique a função do ponto nas notas.',
        'Identify the point’s function in the notes.'
      );
      caution = say(
        'Se não souber a função, registre “não identificada”.',
        'If the function is unknown, record “unidentified”.'
      );
    } else {
      svg =
        dot(76, 154) +
        dot(284, 75) +
        dimension(76, 154, 284, 75) +
        label(76, 179, say('Início escolhido', 'Chosen start')) +
        label(284, 54, say('Fim escolhido', 'Chosen end'));
      instruction = say(
        'Dê um nome à medida e defina dois pontos antes de medir.',
        'Name the measurement and choose two endpoints before measuring.'
      );
      caution = say(
        'Repita as três leituras entre os mesmos pontos e descreva a direção nas notas.',
        'Repeat all three readings between the same endpoints and record the direction.'
      );
    }
  } else if (/^(diameter|section-)/.test(k)) {
    view = say('Vista da seção', 'Section view');
    svg =
      k === 'diameter'
        ? `<circle class="guide-outline" cx="180" cy="105" r="48"/>` +
          dimension(132, 105, 228, 105) +
          dot(180, 105) +
          label(180, 175, say('Seção da abertura ou conexão', 'Opening or fitting section'))
        : rect(109, 83, 142, 43) +
          (k === 'section-width' ? horizontal(109, 251, 151, 126) : vertical(126, 83, 279, 251));
    instruction =
      k === 'diameter'
        ? say(
            'Meça de borda a borda passando pelo centro.',
            'Measure from edge to edge through the center.'
          )
        : say(
            'Meça a seção acessível do perfil, na direção azul.',
            'Measure the accessible cross-section of the profile in the blue direction.'
          );
    caution =
      k === 'diameter' && reference === 'hole_diameter'
        ? say(
            'Se a torneira encobrir o furo, registre como não medido.',
            'If the tap hides the hole, record it as unmeasured.'
          )
        : say(
            'Identifique nas notas as bordas que você usou.',
            'Identify the edges you used in the notes.'
          );
  } else if (k === 'cutout-width' || k === 'cutout-depth') {
    plan();
    const width = k === 'cutout-width';
    // The cutout is a void in the slab. Opposite winding keeps the void unfilled.
    svg =
      path('M55 48 H305 V173 H55 Z M112 73 V149 H248 V73 Z', 'guide-solid') +
      (width ? horizontal(112, 248, 111) : vertical(73, 149, 180)) +
      label(180, 30, say('Recorte na pedra', 'Cutout in slab')) +
      label(180, 201, say('Frente da pedra', 'Front of slab'));
    instruction = width
      ? say(
          'Meça entre as bordas esquerda e direita do recorte na pedra.',
          'Measure between the left and right edges of the cutout in the slab.'
        )
      : say(
          'Meça entre as bordas traseira e frontal do recorte na pedra.',
          'Measure between the back and front edges of the cutout in the slab.'
        );
    caution = say(
      'Se o recorte estiver oculto, registre a cota como não medida.',
      'If the cutout is hidden, record the dimension as unmeasured.'
    );
  } else if (k === 'inner-depth' && o === 'basin') {
    plan();
    const insideRear = say('Face interna de trás', 'Inside back face');
    const insideFront = say('Face interna da frente', 'Inside front face');
    svg =
      rect(72, 48, 216, 130, 'guide-outline') +
      path(
        'M116 76 H244 Q263 76 263 95 V136 Q263 154 244 154 H116 Q97 154 97 136 V95 Q97 76 116 76 Z'
      ) +
      vertical(76, 154, 180) +
      label(180, 31, insideRear) +
      label(180, 202, insideFront);
    instruction = measure(insideRear, insideFront);
  } else if (k === 'swing-projection') {
    plan();
    svg =
      path('M34 65 H112 M216 65 H326', 'guide-envelope') +
      line(112, 65, 216, 65, 'guide-reference') +
      path('M216 65 A104 104 0 0 1 112 169', 'guide-reference') +
      line(112, 65, 112, 169) +
      vertical(65, 169, 242, 216, 112) +
      label(180, 42, opening) +
      label(180, 203, interior);
    instruction = measure(
      opening,
      say('Maior avanço da folha aberta', 'Farthest reach of the open leaf')
    );
    caution = say(
      'Use a maior projeção real para dentro do ambiente.',
      'Use the greatest actual projection into the room.'
    );
  } else if (/^(plan-|room-width|recess-(length|width)|.+-plan|side-clearance|wall-gap)/.test(k)) {
    plan();
    const isRoom = k === 'room-width';
    const recess = k.startsWith('recess-');
    svg = rect(L, C, R - L, F - C, 'guide-envelope');
    if (isRoom) {
      const x = [null, 88, 180, 270][n ?? 0] || 180;
      const outward = face === 'ext' ? 7 : 0;
      if (outward)
        svg += rect(
          L - outward,
          C - outward,
          R - L + 2 * outward,
          F - C + 2 * outward,
          'guide-outline'
        );
      const xs = spatialFamily ? [x - 21, x, x + 21] : [x];
      svg += xs.map((p) => vertical(F + outward, C - outward, p)).join('');
      instruction = say(
        'Meça de uma parede à outra, perpendicularmente, na zona indicada.',
        'Measure perpendicularly between the walls in the marked zone.'
      );
    } else {
      if (recess || /^(ceiling_drop|beam|table|rug)$/.test(o)) {
        l = 75;
        t = 59;
        r = k === 'plan-length-round' ? 249 : 285;
        b = 155;
      }
      svg += objectShape(o, l, t, r, b, true);
      if (k === 'plan-left') {
        svg += horizontal(L, l, 52, C, t);
        instruction = measure(
          left,
          say('Borda esquerda do pano', 'Left edge of the ceiling panel')
        );
        caution = say(
          'Informe zero se a borda do pano coincidir com o início da parede.',
          'Enter zero if the panel edge aligns with the start of the wall.'
        );
      } else if (k === 'plan-length' || k === 'plan-length-round' || k === 'recess-length') {
        const y =
          k === 'recess-length'
            ? ([null, b - 12, (t + b) / 2, t + 12][n ?? 0] ?? (t + b) / 2)
            : (t + b) / 2;
        svg += horizontal(l, r, y);
        instruction = say(
          'Meça entre as extremidades no sentido do comprimento.',
          'Measure between the two ends along the length.'
        );
        if (k === 'plan-length-round') {
          svg +=
            `<circle class="guide-outline" cx="301" cy="112" r="17"/>` +
            dimension(284, 112, 318, 112);
          caution = say(
            'Se for redondo, meça de borda a borda passando pelo centro.',
            'If round, measure from edge to edge through the center.'
          );
        }
      } else if (k === 'plan-width' || k === 'recess-width') {
        const x = n ? [null, l + 20, (l + r) / 2, r - 20][n] : (l + r) / 2;
        svg += vertical(t, b, x);
        instruction = say(
          'Meça a largura de borda a borda, atravessando o comprimento.',
          'Measure the width edge to edge across the length.'
        );
      } else if (k === 'wall-gap') {
        svg += vertical(C, t, 180);
        instruction = measure(wall, say('Borda mais próxima', 'Nearest edge'));
      } else {
        const fromRight = k === 'right-gap-plan' || k === 'side-clearance';
        svg += horizontal(fromRight ? r : L, fromRight ? R : l, cy);
        instruction = say(
          'Meça da face do elemento até o limite do lado indicado.',
          'Measure from the object to the boundary on the indicated side.'
        );
        if (k === 'side-clearance')
          caution = say(
            'Escolha o menor espaço livre de passagem.',
            'Choose the narrowest clear passage.'
          );
      }
    }
    svg += label(
      180,
      204,
      isRoom
        ? say('Zona ', 'Zone ') + n
        : k.startsWith('recess-')
          ? say('Frente do cortineiro', 'Front of curtain recess')
          : interior
    );
  } else if (k === 'front-clearance') {
    side();
    const treatment = o === 'curtain' || o === 'blind';
    const run = o === 'cabinet_run';
    const datum = treatment ? say('Plano do trilho', 'Track plane') : wall;
    const limit = run
      ? say('Limite livre à frente', 'Clear limit ahead')
      : say('Face mais próxima do obstáculo', 'Nearest face of the obstruction');
    const x = treatment ? 115 : 76;
    svg =
      line(L, F, R, F) +
      line(76, 45, 76, F, 'guide-envelope') +
      (treatment ? line(x, 49, x, 164, 'guide-reference') : '') +
      rect(256, 79, 50, 68) +
      horizontal(x, 256, 113) +
      label(x, 29, datum) +
      label(271, 65, run ? say('Limite livre', 'Clear limit') : say('Obstáculo', 'Obstruction')) +
      label(180, 204, interior + ' →');
    instruction = measure(
      treatment ? say('Parede ou plano do trilho', 'Wall or track plane') : datum,
      limit
    );
    caution = treatment
      ? say(
          'Anote se a origem foi a face da parede ou o plano do trilho.',
          'Record whether you used the wall face or the track plane.'
        )
      : say(
          'Anote o que limita a folga e a direção da medida.',
          'Record the limit and measurement direction.'
        );
  } else if (k === 'reveal') {
    side();
    const threshold = o === 'threshold';
    const inside = say('Face interna', 'Inside face');
    const outside = say('Face externa', 'Outside face');
    svg = threshold
      ? rect(105, 135, 150, 20) +
        path('M37 155 H105 M255 155 H323', 'guide-envelope') +
        horizontal(105, 255, 184, 145)
      : rect(105, 52, 150, 36) +
        (o === 'window' ? rect(105, 143, 150, 30) : line(37, F, 323, F)) +
        line(105, 88, 105, 143, 'guide-reference') +
        line(255, 88, 255, 143, 'guide-reference') +
        horizontal(105, 255, 115);
    svg += label(105, threshold ? 117 : 35, inside) + label(255, threshold ? 117 : 35, outside);
    instruction = measure(inside, outside);
    if (threshold)
      caution = say(
        'Meça a própria soleira no sentido da passagem.',
        'Measure the threshold itself along the direction of travel.'
      );
  } else if (/^(depth|inner-depth|wall-(front|back|center)|mount-depth|position-z)/.test(k)) {
    side();
    const behind = reference === 'behind';
    const plate = k === 'wall-front' && /^(outlet|switch)$/.test(o);
    const origin = behind ? 280 : plate ? 134 : 76;
    const startsAtWall = /^(wall-|position-z)/.test(k);
    const signed = k.endsWith('-signed');
    const cavity = k === 'inner-depth' || k === 'mount-depth';
    const x1 = startsAtWall ? origin : cavity ? r : l;
    const x2 =
      k === 'wall-back' || k === 'wall-back-signed' || cavity
        ? l
        : k === 'wall-center-signed'
          ? cx
          : k === 'position-z'
            ? { min: l, center: cx, max: r }[anchor] || cx
            : plate
              ? origin + 29
              : r;
    const from = startsAtWall
      ? k === 'position-z' && behind
        ? say('Face da parede, lado embutido', 'Wall face, recessed side')
        : wall
      : cavity
        ? opening
        : rear;
    const to =
      k === 'wall-back' || k === 'wall-back-signed'
        ? rear
        : k === 'wall-center-signed'
          ? center
          : k === 'position-z'
            ? { min: rear, center, max: front }[anchor] || center
            : cavity
              ? say('Fundo do vão', 'Back of opening')
              : front;
    const attached = /^(baseboard|ceiling_drop|cornice|hood|ac_unit|shaft|outlet|switch)$/.test(o);
    const profileLeft = k === 'wall-front' && attached ? origin : l;
    const profile = cavity
      ? path(`M${r} ${t} H${l} V${b} H${r}`, 'guide-envelope') +
        line(r, t, r, b, 'guide-reference') +
        label(r, 59, opening)
      : objectShape(o, profileLeft, t, plate ? x2 : r, b, true);
    svg =
      line(34, F, 326, F) +
      (startsAtWall ? line(origin, 43, origin, F) : '') +
      profile +
      horizontal(x1, x2, 194, cy) +
      label(180, 220, behind ? say('← Lado embutido', '← Recessed side') : interior + ' →');
    instruction = measure(from, to);
    if (k === 'position-z')
      caution = behind
        ? say(
            'Com a referência embutida selecionada, informe a distância como valor positivo.',
            'With the recessed reference selected, enter the distance as a positive value.'
          )
        : say(
            'Informe zero se o alvo escolhido encostar na parede.',
            'Enter zero if the selected target touches the wall.'
          );
    if (
      (k === 'depth' && spatialFamily === 'span') ||
      (k === 'wall-front' && spatialFamily === 'span')
    ) {
      plan();
      svg =
        line(34, C, 326, C) +
        rect(72, C, 213, 120) +
        [96, 180, 261]
          .map((x, i) => vertical(C, 156, x) + label(x + 14, 97, 'L' + (i + 1)))
          .join('') +
        label(180, 199, interior + ' ↓');
    }
    if (signed) {
      caution = say(
        'Use zero se encostar na parede e valor negativo se o alvo estiver embutido.',
        'Enter zero if the target touches the wall and a negative value if recessed.'
      );
      svg += label(180, 24, say('Embutido (−)   |   Ambiente (+)', 'Recessed (−)   |   Room (+)'));
    }
  } else if (k === 'mount-choice-width' || k === 'mount-choice-height') {
    const width = k === 'mount-choice-width';
    svg =
      rect(35, 47, 130, 119, 'guide-envelope') +
      rect(68, 74, 64, 68, 'guide-outline') +
      (width ? horizontal(68, 132, 109) : vertical(142, 74, 100)) +
      label(100, 192, say('Dentro do vão', 'Inside the opening')) +
      rect(195, 47, 130, 119, 'guide-envelope') +
      rect(228, 74, 64, 68, 'guide-outline') +
      (width ? horizontal(208, 312, 107) : vertical(166, 47, 212)) +
      label(260, 192, say('Fora / no teto', 'Outside / ceiling mount'));
    instruction = width
      ? say(
          'Para montagem interna, meça o vão. Para montagem externa ou no teto, meça a largura desejada.',
          'For an inside mount, measure the opening. For an outside or ceiling mount, measure the desired width.'
        )
      : say(
          'Para montagem interna, meça a altura do vão. Para montagem externa ou no teto, meça do piso ao teto.',
          'For an inside mount, measure the opening height. For an outside or ceiling mount, measure from the floor to the ceiling.'
        );
    caution = say(
      'Defina a montagem antes de registrar esta medida.',
      'Choose the mounting type before recording this measurement.'
    );
  } else if (k === 'recess-drop') {
    side();
    svg =
      path('M35 118 H110 V55 H258 V118 H325', 'guide-envelope') +
      line(110, 118, 258, 118, 'guide-reference') +
      vertical(118, 55, 181) +
      label(179, 42, say('Fundo do cortineiro', 'Top of curtain recess')) +
      label(180, 145, say('Face inferior do forro', 'Underside of lining'));
    instruction = say(
      'Meça para cima, da face inferior do forro até o fundo do cortineiro.',
      'Measure upward from the lining underside to the top of the recess.'
    );
    caution = say(
      'Faça a leitura na posição indicada pelo título da medida.',
      'Take the reading at the station named in the measurement title.'
    );
  } else if (
    /^(?:width(?:-(?:low|mid|high))?|height|mount-width|left-(?:offset|center)|far-offset|opposite-gap|stone-(?:x|center-x)|position-[xy]|floor-(?:base|center|bottom|fixing|top(?:-(?:left|center|right))?)|drop|top-gap|underside-corner|body-drop)$/.test(
      k
    )
  ) {
    // Elevations share the same anchors for offsets, dimensions and clear opening profiles.
    const mirror = reference === 'right' && /offset|opposite-gap/.test(k);
    const endsAtRight = k === 'position-x' && reference === 'end';
    const width = k.startsWith('width') || k === 'mount-width';
    const offset =
      /^(left-(offset|center)|far-offset|opposite-gap|stone-(x|center-x)|position-x)$/.test(k);
    svg =
      elevation() +
      (mirror ? `<g transform="translate(360 0) scale(-1 1)">${shape()}</g>` : shape()) +
      label(180, F + 21, floor);
    if (width || offset) {
      const centered = /center/.test(k) || (k === 'position-x' && anchor === 'center');
      const sideGap = k === 'opposite-gap';
      const stone = k.startsWith('stone-');
      const x1 = width
        ? k === 'mount-width'
          ? l - 24
          : l
        : sideGap
          ? r
          : stone
            ? 82
            : endsAtRight
              ? R
              : L;
      const x2 = width
        ? k === 'mount-width'
          ? r + 24
          : r
        : sideGap
          ? R
          : centered
            ? cx
            : k === 'far-offset' || (k === 'position-x' && anchor === 'max')
              ? r
              : l;
      const y = k === 'width-high' ? t + 12 : k === 'width-low' ? b - 12 : n ? stationY(n) : cy;
      const samples =
        spatialFamily === 'opening-width' || spatialFamily === 'wall-length'
          ? [b - 12, cy, t + 12]
          : [y];
      if (stone) {
        svg +=
          line(82, 53, 82, F, 'guide-reference') +
          label(85, 23, say('Borda da pedra', 'Slab edge'));
        caution = say(
          'Se o alvo estiver à esquerda da pedra, registre a distância com sinal negativo.',
          'If the target lies left of the slab edge, record a negative distance.'
        );
      }
      if (mirror) {
        svg += `<g transform="translate(360 0) scale(-1 1)">${samples.map((p) => horizontal(x1, x2, p)).join('')}</g>`;
      } else {
        svg += samples.map((p) => horizontal(x1, x2, p)).join('');
      }
      if (width) {
        instruction =
          k === 'mount-width'
            ? measure(
                say('Limite desejado à esquerda', 'Desired left limit'),
                say('Limite desejado à direita', 'Desired right limit')
              )
            : measure(say('Borda esquerda', 'Left edge'), say('Borda direita', 'Right edge'));
      } else {
        const a = stone
          ? say('Borda esquerda da pedra', 'Left edge of slab')
          : mirror || endsAtRight
            ? right
            : left;
        const target = centered
          ? center
          : k === 'far-offset' || (k === 'position-x' && anchor === 'max') || mirror
            ? say('Borda direita', 'Right edge')
            : say('Borda esquerda', 'Left edge');
        instruction = sideGap
          ? measure(
              mirror ? say('Borda esquerda', 'Left edge') : say('Borda direita', 'Right edge'),
              mirror ? left : right
            )
          : measure(a, k === 'far-offset' && mirror ? say('Borda esquerda', 'Left edge') : target);
        if (centered && !stone)
          caution = say(
            'Alinhe a leitura ao centro, sem usar a borda.',
            'Align with the center of the point.'
          );
      }
    } else {
      const height = k === 'height';
      const drop = k === 'drop';
      const fromCeiling = k === 'position-y' && reference === 'ceiling';
      const centerPoint = k === 'floor-center' || (k === 'position-y' && anchor === 'center');
      const overOpening = k === 'top-gap' && o === 'window';
      const y1 = height
        ? b
        : k === 'body-drop'
          ? t
          : drop || fromCeiling
            ? C
            : k === 'top-gap'
              ? t
              : F;
      const y2 =
        height || k.startsWith('floor-top')
          ? t
          : drop
            ? b
            : k === 'top-gap'
              ? overOpening
                ? C + 20
                : C
              : centerPoint
                ? cy
                : k === 'floor-fixing'
                  ? t
                  : k === 'position-y' && anchor === 'max'
                    ? t
                    : b;
      const position = n || { 'floor-top-left': 1, 'floor-top-center': 2, 'floor-top-right': 3 }[k];
      const xs = position
        ? [stationX(position)]
        : overOpening
          ? [cx]
          : spatialFamily === 'opening-height' || spatialFamily === 'span'
            ? [l + 14, cx, r - 14]
            : [l - 19];
      if (overOpening) svg += rect(l - 26, C, r - l + 52, y2 - C);
      svg += xs
        .map((x) =>
          vertical(
            y1,
            y2,
            x,
            height || drop ? Math.max(l, x) : x,
            centerPoint ? cx : Math.max(l, x)
          )
        )
        .join('');
      const a = y1 === F ? floor : y1 === C ? ceiling : k === 'top-gap' ? top : base;
      const z =
        drop || k === 'floor-bottom'
          ? say('Face inferior', 'Underside')
          : k === 'top-gap'
            ? say('Teto ou forro acima', 'Ceiling or lining above')
            : centerPoint
              ? center
              : k === 'floor-fixing'
                ? say('Ponto de fixação', 'Mounting point')
                : y2 === t
                  ? top
                  : base;
      instruction = measure(a, z);
      if (centerPoint) {
        svg += dot(cx, cy) + (y1 === F ? rect(L, F - 12, l - L - 23, 12) : '');
        caution = say(
          'Alinhe ao centro do ponto. Use o piso acabado quando ele for a origem.',
          'Align with the center. Use the finished floor when it is the origin.'
        );
      }
      if (fromCeiling || drop || k === 'top-gap')
        svg += label(
          180,
          C - 13,
          k === 'top-gap' ? say('Teto ou forro', 'Ceiling or lining') : ceiling
        );
      if (overOpening)
        caution = say(
          'Se houver forro rebaixado acima do vão, use a face inferior mais baixa do gesso.',
          'If there is a lowered ceiling above the opening, use the lowest underside of the lining.'
        );
      if (k === 'floor-fixing' && /^(curtain|blind)$/.test(o)) {
        svg += line(l - 10, t, r + 10, t, 'guide-reference') + dot(cx, t);
        caution = say(
          'Mire o ponto de fixação na parede ou no teto, conforme a instalação.',
          'Use the mounting point on the wall or ceiling, as installed.'
        );
      }
      if (k === 'floor-top' && o === 'baseboard')
        caution = say(
          'Apoie a trena no piso acabado, junto ao rodapé.',
          'Rest the tape on the finished floor beside the baseboard.'
        );
      if (k === 'height' && o === 'door')
        instruction = measure(
          floor,
          say('Face inferior do batente superior', 'Underside of the head jamb')
        );
      if (k === 'height' && /^(curtain|window)$/.test(o))
        instruction = measure(
          say('Base do vão', 'Bottom of the opening'),
          say('Topo do vão', 'Top of the opening')
        );
      if (k === 'body-drop') {
        instruction = say(
          'Meça da borda superior da pia até o ponto mais baixo do corpo da cuba.',
          'Measure from the upper rim to the lowest point of the basin body.'
        );
        caution = say(
          'Deixe sifão e tubulação fora desta leitura.',
          'Keep the trap and piping out of this reading.'
        );
      }
      if (centerPoint && !fromCeiling && (o === 'outlet' || o === 'switch')) {
        instruction = say(
          'Meça do piso acabado até o centro do ponto elétrico.',
          'Measure from the finished floor to the center of the electrical point.'
        );
        caution = say(
          'Comece no piso, abaixo do rodapé, e mire no centro da placa.',
          'Start at floor level below the baseboard and aim at the center of the plate.'
        );
      }
      if (k === 'drop')
        caution = say(
          'Use o teto alto como origem da queda.',
          'Use the upper ceiling as the origin of the drop.'
        );
      if (k === 'underside-corner') {
        const corners = [
          [261, 147],
          [314, 147],
          [314, 97],
          [261, 97],
        ];
        svg =
          elevation() +
          rect(l, C, r - l, b - C) +
          vertical(F, b, cx) +
          rect(261, 97, 53, 50, 'guide-reference') +
          corners
            .map(
              ([x, y], i) =>
                label(x, y + (i < 2 ? 19 : -10), 'C' + (i + 1)) + (i + 1 === n ? dot(x, y, 4) : '')
            )
            .join('') +
          label(183, 199, floor);
        instruction = measure(floor, say('Face inferior no canto ', 'Underside at corner ') + n);
        caution = say(
          'Colete uma altura própria para cada canto existente.',
          'Take a separate height at each existing corner.'
        );
      }
    }
  } else {
    throw new Error('Geometria de orientação desconhecida: ' + k);
  }
  if (spatialFamily && k !== 'ceiling-station')
    caution +=
      ' ' +
      say(
        'Faça as leituras nas três posições indicadas no formulário.',
        'Use the three locations shown in the form.'
      );
  if (n && /^(recess-drop|inner-depth|mount-depth)$/.test(k)) {
    svg += label(180, 26, say('Posição ', 'Station ') + n);
  }
  if (o === 'pipe_pt' && n) {
    svg +=
      path('M226 47 H248 V28 H286 V64 H312', 'guide-reference') +
      [
        [248, 47],
        [286, 28],
        [286, 64],
      ]
        .map(([x, y], i) => (n === i + 1 ? dot(x, y, 5) : dot(x, y, 2)))
        .join('');
  }
  if (face === 'ext') view += say(' · lado externo', ' · outside face');
  return {
    name,
    view,
    instruction,
    caution,
    markup: `<svg class="measurement-diagram" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 234" role="img" aria-label="${escape(`${view} · ${name}. ${instruction}`)}" data-geometry="${escape(k)}"><title>${escape(name)}</title>${svg}</svg>`,
  };
}

/** @param {ReturnType<typeof guidanceDiagram>} diagram @param {string} [locale] */
export function measurementIllustration(diagram, locale) {
  const caption = uiText('Esquema', 'Diagram', locale);
  return `<figure class="measurement-illustration">${diagram.markup}<figcaption>${escape(diagram.name)} · ${escape(diagram.view)} · ${escape(caption)}</figcaption></figure>`;
}
