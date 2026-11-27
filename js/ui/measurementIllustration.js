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
      path(`M${l + 5} ${b} V${t + 5} H${r - 5} V${b}`) +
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
  let instruction = '';
  const measure = (a, b) => say(`Meça de “${a}” até “${b}”.`, `Measure from “${a}” to “${b}”.`);
  let svg = '';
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

  if (k === 'span' || k === 'ceiling-height' || k === 'ceiling-station') {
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
      if (k === 'ceiling-station') {
        const marker =
          reference === 'center'
            ? say('Centro do cômodo', 'Room center')
            : reference === 'near_pillar'
              ? say('Junto ao pilar', 'Next to the column')
              : reference
                  ?.replace('wall_mid_', say('Meio da parede ', 'Wall midpoint '))
                  .replace('corner_', say('Canto ', 'Corner '));
        caution = say(
          `Faça as leituras junto ao ponto indicado: ${marker}.`,
          `Take the readings at the indicated location: ${marker}.`
        );
        svg += label(180, 220, marker);
      }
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
      const ys = supports ? [163, 154, 146, 137] : [160.5, 139];
      svg =
        line(37, 63, 322, 63, 'guide-reference') +
        path('M37 167 L322 132') +
        label(180, 47, say('Referência horizontal comum', 'Common level line'));
      svg += xs
        .map(
          (x, i) =>
            (supports || i === Number(k === 'level-b')
              ? vertical(63, ys[i], x)
              : line(x, 63, x, ys[i], 'guide-reference')) +
            label(x, ys[i] + 26, supports ? 'A' + (i + 1) : i ? 'B' : 'A')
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
  } else if (
    /^(plan-|room-width|recess-(length|width)|.+-plan|side-clearance|wall-gap|swing-projection)/.test(
      k
    )
  ) {
    plan();
    const isRoom = k === 'room-width';
    const recess = k.startsWith('recess-');
    svg = rect(L, C, R - L, F - C, 'guide-envelope');
    if (isRoom) {
      const x = [null, 88, 180, 270][n] || 180;
      svg +=
        (face === 'ext'
          ? rect(L - 7, C - 7, R - L + 14, F - C + 14, 'guide-outline') + vertical(F + 7, C - 7, x)
          : vertical(F, C, x)) + label(x + 25, 114, say('Zona ', 'Zone ') + n);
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
      if (
        k === 'plan-length' ||
        k === 'plan-length-round' ||
        k === 'recess-length' ||
        k === 'plan-left'
      ) {
        const y = k === 'recess-length' ? [null, b - 12, (t + b) / 2, t + 12][n] : (t + b) / 2;
        svg += horizontal(k === 'plan-left' ? L : l, k === 'plan-left' ? l : r, y);
        instruction =
          k === 'plan-left'
            ? measure(left, say('Borda esquerda do pano', 'Left edge of the ceiling panel'))
            : say(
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
      } else if (k === 'swing-projection') {
        svg +=
          path('M112 66 H226 M112 66 V166 M226 66 A100 100 0 0 1 112 166', 'guide-reference') +
          vertical(66, 166, 156, 112);
        instruction = measure(
          say('Plano da abertura', 'Opening plane'),
          say('Maior avanço da folha aberta', 'Farthest reach of the open leaf')
        );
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
      k.startsWith('recess-') ? say('Frente do cortineiro', 'Front of curtain recess') : interior
    );
  } else if (
    /^(depth|inner-depth|cutout-depth|wall-(front|back|center)|reveal|front-clearance|mount-depth|position-z)/.test(
      k
    )
  ) {
    side();
    const behind = reference === 'behind';
    const origin = behind ? 280 : 76;
    const startsAtWall = /^(wall-|front-clearance|position-z)/.test(k);
    const clear = k === 'front-clearance';
    const isReveal = k === 'reveal';
    const signed = k.endsWith('-signed');
    const inner = /^(inner-depth|cutout-depth|mount-depth)$/.test(k);
    const cutout = k === 'cutout-depth';
    const cavity = inner && o !== 'basin';
    const innerStart = cavity ? r : l + 12;
    const innerEnd = cavity ? l : r - 12;
    const x1 = startsAtWall ? origin : isReveal ? 105 : inner ? innerStart : l;
    const x2 = clear
      ? 281
      : k === 'wall-back' || k === 'wall-back-signed'
        ? l
        : k === 'wall-center-signed'
          ? cx
          : k === 'position-z'
            ? { min: l, center: cx, max: r }[anchor] || cx
            : isReveal
              ? 229
              : inner
                ? innerEnd
                : r;
    const from = startsAtWall
      ? k === 'position-z' && behind
        ? say('Face da parede, lado embutido', 'Wall face, recessed side')
        : wall
      : isReveal
        ? say('Face interna', 'Inside face')
        : inner
          ? opening
          : rear;
    const to = clear
      ? say('Face mais próxima do obstáculo', 'Nearest face of the obstruction')
      : isReveal
        ? say('Face externa', 'Outside face')
        : k === 'wall-back' || k === 'wall-back-signed'
          ? rear
          : k === 'wall-center-signed'
            ? center
            : k === 'position-z'
              ? { min: rear, center, max: front }[anchor] || center
              : inner
                ? say('Fundo do vão', 'Back of opening')
                : front;
    const inWall = o === 'baseboard' || /^(ceiling_drop|beam|cornice)$/.test(o);
    const profileLeft = k === 'wall-front' && inWall ? origin : l;
    const clearSymbol = clear ? rect(281, 85, 34, 64) : '';
    const slabY = 94;
    let profile = clear ? '' : objectShape(o, profileLeft, t, r, b, true);
    if (isReveal) profile = rect(105, 51, 124, 62) + rect(105, 130, 124, 16);
    if (cutout) {
      profile =
        rect(62, slabY, x1 - 62, 14) +
        rect(x2, slabY, 314 - x2, 14) +
        label(180, 64, say('Abertura na pedra', 'Cutout in slab'));
    } else if (cavity) {
      profile =
        path(`M${r} ${t} H${l} V${b} H${r}`, 'guide-envelope') +
        line(r, t, r, b, 'guide-reference') +
        label(r, 59, opening);
    } else if (inner) {
      profile += path(`M${x1} ${t} V${b - 8} H${x2} V${t}`, 'guide-outline');
    }
    svg =
      line(34, F, 326, F) +
      (startsAtWall ? line(origin, 43, origin, F) : '') +
      profile +
      clearSymbol +
      horizontal(x1, x2, 194, cutout ? slabY + 7 : cy) +
      label(
        180,
        220,
        behind ? say('Lado embutido', 'Recessed side') : isReveal ? name : interior + ' →'
      );
    instruction = measure(from, to);
    if (k === 'position-z' && !behind)
      caution = say(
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
        label(180, 199, interior + ' →');
    }
    if (signed) {
      caution = say(
        'Use zero se encostar na parede e valor negativo se o alvo estiver embutido.',
        'Enter zero if the target touches the wall and a negative value if recessed.'
      );
      svg += label(180, 24, say('Embutido (−)   |   Ambiente (+)', 'Recessed (−)   |   Room (+)'));
    } else if (k === 'cutout-depth') {
      caution = say(
        'Meça apenas o recorte visível na pedra.',
        'Measure only the visible cutout in the slab.'
      );
    }
    if (cutout)
      instruction = say(
        'Meça entre as bordas da abertura na pedra, da frente para trás.',
        'Measure between the cutout edges from front to back.'
      );
    if (k === 'inner-depth' && o === 'basin') {
      instruction = measure(
        say('Face interna de trás', 'Inside back face'),
        say('Face interna da frente', 'Inside front face')
      );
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
    /^(?:width(?:-(?:low|mid|high))?|height|inner-(?:width|height)|cutout-width|mount-width|left-(?:offset|center|gap)|right-gap|far-offset|opposite-gap|stone-(?:x|center-x)|position-[xy]|floor-(?:base|center|bottom|fixing|end|top(?:-(?:left|center|right))?)|drop|top-gap|underside-corner|body-drop)$/.test(
      k
    )
  ) {
    // Elevations share the same anchors for offsets, dimensions and clear opening profiles.
    const mirror = reference === 'right' && /offset|opposite-gap/.test(k);
    const endsAtRight = k === 'position-x' && reference === 'end';
    const width =
      /^(width($|-)|mount-width|inner-width|cutout-width)$/.test(k) ||
      /^width-(low|mid|high)$/.test(k);
    const offset =
      /^(left-(offset|center|gap)|right-gap|far-offset|opposite-gap|stone-(x|center-x)|position-x)$/.test(
        k
      );
    svg =
      elevation() +
      (mirror ? `<g transform="translate(360 0) scale(-1 1)">${shape()}</g>` : shape()) +
      label(180, F + 21, floor);
    if (width || offset) {
      const centered = /center/.test(k) || (k === 'position-x' && anchor === 'center');
      const sideGap = k === 'right-gap' || k === 'opposite-gap';
      const stone = k.startsWith('stone-');
      const inset = k === 'inner-width' ? 10 : k === 'cutout-width' ? -9 : 0;
      const x1 = width
        ? k === 'mount-width'
          ? l - 24
          : l + inset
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
          : r - inset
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
      if (inset) svg += rect(l + inset, t + 4, r - l - 2 * inset, b - t - 8, 'guide-reference');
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
        if (k === 'cutout-width')
          caution = say(
            'Use o recorte acessível na pedra.',
            'Use the accessible cutout in the slab.'
          );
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
          : k === 'left-gap'
            ? measure(say('Borda esquerda', 'Left edge'), left)
            : measure(
                a,
                k === 'far-offset' && mirror ? say('Borda esquerda', 'Left edge') : target
              );
        if (centered && !stone)
          caution = say(
            'Alinhe a leitura ao centro, sem usar a borda.',
            'Align with the center of the point.'
          );
      }
    } else {
      const height = k === 'height' || k === 'inner-height';
      const drop = k === 'drop';
      const fromCeiling = k === 'position-y' && reference === 'ceiling';
      const centerPoint = k === 'floor-center' || (k === 'position-y' && anchor === 'center');
      const insideHeight = k === 'inner-height';
      const y1 = height
        ? b - (insideHeight ? 7 : 0)
        : k === 'body-drop'
          ? t
          : drop || fromCeiling
            ? C
            : k === 'top-gap'
              ? t
              : F;
      let y2 =
        height || k.startsWith('floor-top')
          ? t
          : drop
            ? b
            : k === 'top-gap'
              ? C
              : centerPoint
                ? cy
                : k === 'floor-fixing'
                  ? t
                  : k === 'floor-end'
                    ? b
                    : k === 'position-y' && anchor === 'max'
                      ? t
                      : b;
      if (o === 'stair' && k === 'floor-bottom') y2 = b - 14;
      if (k === 'floor-end' && y2 === F) y2 = F - 10;
      const position = n || { 'floor-top-left': 1, 'floor-top-center': 2, 'floor-top-right': 3 }[k];
      const xs = position
        ? [stationX(position)]
        : spatialFamily === 'opening-height' || spatialFamily === 'span'
          ? [l + 14, cx, r - 14]
          : [l - 19];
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
      const a = insideHeight
        ? say('Fundo interno da cuba', 'Inside bottom of basin')
        : y1 === F
          ? floor
          : y1 === C
            ? ceiling
            : k === 'top-gap'
              ? top
              : base;
      const z = insideHeight
        ? say('Borda superior da cuba', 'Upper rim of basin')
        : drop || k === 'floor-bottom'
          ? say('Face inferior', 'Underside')
          : k === 'top-gap'
            ? say('Teto ou forro acima', 'Ceiling or lining above')
            : centerPoint
              ? center
              : k === 'floor-fixing'
                ? say('Ponto de fixação', 'Mounting point')
                : k === 'floor-end'
                  ? say('Marca de término', 'Desired end mark')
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
      if (k === 'floor-fixing' && /^(curtain|blind)$/.test(o)) {
        svg += line(l - 10, t, r + 10, t, 'guide-reference') + dot(cx, t);
        caution = say(
          'Mire o ponto de fixação na parede ou no teto, conforme a instalação.',
          'Use the mounting point on the wall or ceiling, as installed.'
        );
      }
      if (k === 'floor-end') svg += line(l - 13, y2, r + 13, y2, 'guide-reference') + dot(cx, y2);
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
          [257, 140],
          [305, 140],
          [305, 101],
          [257, 101],
        ];
        svg =
          elevation() +
          rect(l, C, r - l, b - C) +
          vertical(F, b, cx) +
          rect(247, 94, 69, 55, 'guide-reference') +
          corners
            .map(([x, y], i) => label(x, y, 'C' + (i + 1)) + (i + 1 === n ? dot(x, y - 14) : ''))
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
