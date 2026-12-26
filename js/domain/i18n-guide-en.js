// @ts-check
import { guideCatalogEnglish } from './guideEnglishCatalog.js';

/**
 * Consulta o catálogo em inglês e mantém a tradução de rótulos gerados fora dele.
 * Preserva lexicon NPA / Int / Ext / Lint / Lext / Aint / Dint e IDs técnicos.
 */

/** Tokens técnicos que nunca devem ser traduzidos literalmente. */
export const GUIDE_LEXICON = [
  'NPA',
  'Lint',
  'Lext',
  'Aint',
  'Cint',
  'Cext',
  'Dint',
  'Int',
  'Ext',
  'N/A',
  'D9 Pro',
  'CAD/BIM',
  'mm',
  '1:X',
  'θ',
  'i%',
  'Δh',
  'Δx',
];

/**
 * @param {string} s
 * @returns {string}
 */
function capitalizeFirst(s) {
  return s.length ? s[0].toUpperCase() + s.slice(1) : s;
}

/**
 * @param {string} pt
 * @returns {string}
 */
export function guideEnFromPt(pt) {
  if (!pt) return pt;
  if (pt === 'Origem das medidas e início do percurso')
    return 'Measurement origin and start of the route';
  // Match whole authored titles before preserving their technical symbols.
  const roomDiagonal = /^Diagonal ([12]) do ambiente \(Dint\)$/.exec(pt);
  if (roomDiagonal) return `Room diagonal ${roomDiagonal[1]} (Dint)`;
  const catalog = guideCatalogEnglish(pt);
  if (catalog) return catalog;
  /** @type {string[]} */
  const vault = [];
  const seal = (token) => {
    const i = vault.length;
    vault.push(token);
    return `\x00${i}\x00`;
  };

  let s = String(pt);
  for (const tok of GUIDE_LEXICON) {
    s = s.replace(new RegExp(tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), () => seal(tok));
  }

  /** Frases compostas (ordem: mais longas primeiro). */
  const phrases = [
    ['Posição ', 'Position '],
    ['zona ', 'zone '],
    ['canto ', 'corner '],
    ['Calçado e piso', 'Footwear and floor'],
    ['Pets, escada e objetos', 'Pets, ladder and objects'],
    ['Fotos gerais e croqui', 'General photos and sketch'],
    ['Convenção de levantamento (ordem padrão)', 'Survey convention (default order)'],
    ['Ponto de origem', 'Origin point'],
    ['Plano de amostragem do pé-direito', 'Ceiling height sampling plan'],
    ['Pé-direito — centro do ambiente', 'Ceiling height — room center'],
    ['Pé-direito — próximo ao pilar (se houver)', 'Ceiling height — near pillar (if any)'],
    [
      'Registrar maior e menor pé-direito observados',
      'Record highest and lowest ceiling height observed',
    ],
    ['Como calcular a inclinação do pé-direito', 'How to calculate ceiling slope'],
    ['Diagonal 1 do ambiente (Dint)', 'Room diagonal 1 (Dint)'],
    ['Diagonal 2 do ambiente (Dint)', 'Room diagonal 2 (Dint)'],
    ['diagonal 1 do vão', 'opening diagonal 1'],
    ['diagonal 2 do vão', 'opening diagonal 2'],
    ['Não substitui as diagonais do ambiente', 'Does not replace the room diagonals'],
    ['não substitui as diagonais do ambiente', 'does not replace the room diagonals'],
    ['Prova de esquadro', 'Square-proof'],
    ['prova de esquadro', 'square-proof'],
    ['fora de esquadro', 'out of square'],
    ['Medidas aceitas', 'Accepted measures'],
    ['Resolvidas (medidas ou N/A)', 'Resolved (measures or N/A)'],
    ['Concluídos', 'Completed'],
    ['Por quê:', 'Why:'],
    ['Como:', 'How:'],
    ['Ferramenta:', 'Tool:'],
    ['Segurança', 'Safety'],
    ['Preparação', 'Setup'],
    ['Planta baixa / Esquadro', 'Floor plan / Squareness'],
    ['Alturas', 'Heights'],
    ['Aberturas', 'Openings'],
    ['Cortinas / persianas', 'Curtains / blinds'],
    ['Desnível de piso', 'Floor levelness'],
    ['Prumo da parede', 'Wall plumb'],
    ['Rodapé', 'Baseboard'],
    ['Instalações', 'Installations'],
    ['Acabamentos', 'Finishes'],
    ['anti-horário', 'counter-clockwise'],
    ['ANTI-HORÁRIO', 'COUNTER-CLOCKWISE'],
    ['piso acabado', 'finished floor'],
    ['vão livre', 'clear opening'],
    ['batente', 'jamb'],
    ['peitoril', 'sill'],
    ['verga', 'lintel'],
    ['pé-direito', 'ceiling height'],
    ['croqui', 'sketch'],
    ['trena de 5 m', '5 m tape measure'],
    ['3 leituras', '3 readings'],
    ['recoleta', 're-measure'],
    ['N/A e siga', 'N/A and continue'],
    ['anote', 'note'],
    ['Meça', 'Measure'],
    ['marque', 'mark'],
    ['Use ', 'Use '],
    ['Porta ', 'Door '],
    ['Janela ', 'Window '],
    ['Parede ', 'Wall '],
    ['Pilar ', 'Pillar '],
    ['Bancada ', 'Counter '],
    ['Geladeira ', 'Fridge '],
    ['Fogão ', 'Stove '],
    ['Pia/tanque ', 'Sink '],
    ['Tomada ', 'Outlet '],
    ['Interruptor ', 'Switch '],
    ['Ponto elétrico ', 'Electrical point '],
    ['Rebaixo ', 'Ceiling drop '],
    ['Cortina/persiana ', 'Curtain/blind '],
    ['Rodapé ', 'Baseboard '],
    ['Par no piso ', 'Floor pair '],
    ['Prumo parede ', 'Wall plumb '],
    ['Largura zona ', 'Width zone '],
    [' — ', ' — '],
    ['largura do vão', 'opening width'],
    ['altura do vão', 'opening height'],
    ['distância até canto/pilar', 'distance to corner/pillar'],
    ['distância até canto', 'distance to corner'],
    ['altura do peitoril', 'sill height'],
    ['altura da abertura', 'opening height'],
    ['largura da abertura', 'opening width'],
    ['comprimento', 'length'],
    ['profundidade', 'depth'],
    ['altura', 'height'],
    ['espessura da alvenaria / revel', 'masonry / reveal thickness'],
    ['espessura da alvenaria / peitoril', 'masonry / sill thickness'],
    ['espessura', 'thickness'],
    ['alvenaria', 'masonry'],
    ['observações', 'notes'],
    ['tipo e observações', 'type and notes'],
    ['folga de profundidade', 'depth clearance'],
    ['lateral esquerda livre', 'free left side'],
    ['lateral direita livre', 'free right side'],
    ['elemento não existe', 'element does not exist'],
    ['não coletada', 'not collected'],
    ['REColeTA NECESSÁRIA', 'RE-MEASURE REQUIRED'],
    // Gaps reais encontrados rodando o tradutor contra os 158 títulos do
    // guia (achado médio #7 da auditoria 2026-07-25):
    ['Largura do espaço', 'Space width'],
    ['distância à parede adjacente', 'distance to adjacent wall'],
    ['lado A', 'side A'],
    ['lado B', 'side B'],
    ['vão livre de circulação', 'clear circulation opening'],
    ['amostra', 'sample'],
    ['projeção', 'projection'],
    ['o que é um “par” (2 pontos no chão)', 'what is a “pair” (2 points on the floor)'],
    ['distância no chão (L)', 'floor distance (L)'],
    [
      'se a parede “cai” (não é “pano de prato”)',
      'if the wall “leans” (it’s not a “flat surface”)',
    ],
    ['Pontos de água, esgoto e gás (descritivo)', 'Water, sewage and gas points (descriptive)'],
    ['o que medir (vão + laterais + folga)', 'what to measure (opening + sides + clearance)'],
    ['do trilho / fixação', 'track / mount'],
    ['Conferir esquadro e consistência', 'Check squareness and consistency'],
    ['Medidas extras (o que não está no checklist)', 'Extra measures (not in the checklist)'],
    ['perímetro', 'perimeter'],
    ['obstáculo', 'obstacle'],
    ['parede', 'wall'],
    // Descrições de perfil (profiles.js) — achado médio #11 da auditoria
    // 2026-07-25 (E2E pegou resíduo pt-BR na descrição do perfil essencial
    // depois que o catálogo passou a ser consultado de verdade — achado #8).
    ['larguras', 'widths'],
    ['diagonais', 'diagonals'],
    ['cortinas/persianas', 'curtains/blinds'],
    ['portas/janelas', 'doors/windows'],
    ['portas e janelas', 'doors and windows'],
    ['bancada/cuba', 'counter/sink'],
    ['desnível de piso/parede', 'floor/wall levelness'],
    ['Desníveis', 'Level differences'],
    ['eletros', 'appliances'],
    ['cortinas', 'curtains'],
    ['acabamentos', 'finishes'],
    ['ligue o que precisar nos módulos', 'turn on what you need in the modules'],
    ['extras e acabamentos ficam desligados', 'extras and finishes are turned off'],
    ['desníveis', 'level differences'],
    ['Núcleo', 'Core'],
    ['Quantidades ajustáveis', 'Adjustable quantities'],
    ['Completo', 'Complete'],
    ['bancada', 'counter'],
    ['tanque', 'tank'],
    ['aberturas', 'openings'],
    ['trilho, laterais, folga', 'track, sides, clearance'],
    ['off por padrão', 'off by default'],
    ['rodapé', 'baseboard'],
    ['rebaixo', 'drop'],
    ['pilar', 'pillar'],
    ['etc.', 'etc.'],
    // F3.b — tipos novos (títulos e descrições de perfil)
    ['corrida de armário', 'cabinet run'],
    ['Corrida de armário', 'Cabinet run'],
    ['Corrida ', 'Cabinet run '],
    ['largura no topo (vão)', 'width at top (opening)'],
    ['largura no meio (vão)', 'width at mid (opening)'],
    ['largura na base (vão)', 'width at bottom (opening)'],
    ['altura útil à esquerda (NPA → topo)', 'useful height on the left (NPA → top)'],
    ['altura útil à direita (NPA → topo)', 'useful height on the right (NPA → top)'],
    ['profundidade livre', 'free depth'],
    ['Nicho ', 'Niche '],
    ['largura interna (Lint)', 'internal width (Lint)'],
    ['altura interna', 'internal height'],
    ['profundidade interna', 'internal depth'],
    ['altura da base ao piso (NPA)', 'base height from floor (NPA)'],
    ['Viga ', 'Beam '],
    ['largura (seção)', 'width (section)'],
    ['queda do teto (drop)', 'drop from ceiling'],
    ['distância à parede de referência', 'distance to reference wall'],
    ['Sanca ', 'Cornice '],
    ['projeção horizontal', 'horizontal projection'],
    ['queda / altura da moldura', 'drop / molding height'],
    ['Soleira ', 'Threshold '],
    ['altura do degrau', 'step height'],
    ['profundidade / espessura', 'depth / thickness'],
    ['Split/AC ', 'AC unit '],
    ['largura do aparelho', 'unit width'],
    ['profundidade / projeção', 'depth / projection'],
    ['folga até o teto', 'clearance to ceiling'],
    ['Prumada ', 'Shaft '],
    ['largura aparente', 'apparent width'],
    ['distância ao canto', 'distance to corner'],
    ['Quadro elétrico ', 'Electrical panel '],
    ['altura da caixa', 'box height'],
    ['largura', 'width'],
    ['elétrico', 'electrical'],
    ['caixa', 'box'],
    ['útil', 'useful'],
    ['à esquerda', 'on the left'],
    ['à direita', 'on the right'],
    ['vão', 'opening'],
    ['nichos', 'niches'],
    ['nicho', 'niche'],
    ['armário', 'cabinet'],
    ['prumada', 'shaft'],
    ['prumadas', 'shafts'],
    ['splits', 'AC units'],
    ['split', 'AC unit'],
    // 2026-08-06 — F3/F4 (PLANO-PERFIS-MODOS-ELEMENTOS.md): perfis e
    // tipos novos (cozinha isolada/integrada, área de serviço, coifa,
    // máquina de lavar) introduziram estas palavras pela 1ª vez nas
    // descrições de perfil / títulos de etapa — gaps reais achados rodando
    // guideEnFromPt contra os textos novos (mesmo método da auditoria
    // 2026-07-25 que gerou a lista acima).
    ['saída de duto', 'duct outlet'],
    ['área', 'area'],
    ['serviço', 'service'],
    ['máquina', 'washer'],
    ['fogão', 'stove'],
    ['não', 'not'],
    ['até', 'up to'],
    // 2026-09-07 — interiores (mesa, tapete, gesso como projeto)
    ['Mesa ', 'Table '],
    ['Tapete ', 'Rug '],
    ['comprimento do tampo', 'top length'],
    ['largura do tampo', 'top width'],
    ['altura do tampo (NPA)', 'top height (NPA)'],
    ['circulação ao redor', 'clearance around'],
    ['circulação', 'circulation'],
    ['comprimento em planta', 'length in plan'],
    ['largura em planta', 'width in plan'],
    ['em planta', 'in plan'],
    ['tamanho em planta', 'size in plan'],
    ['trilho no forro', 'track in the soffit'],
    ['forro de gesso', 'plaster ceiling'],
    ['Projeto de teto', 'Ceiling project'],
    ['Projeto de cortinas/persianas', 'Curtains/blinds project'],
    ['Rebaixo / forro de gesso', 'Ceiling drop / plaster'],
    ['Cortinas / persianas (projeto)', 'Curtains / blinds (project)'],
    ['não para marcenaria', 'not for cabinetry'],
    ['Perfil para o forro', 'Profile for the soffit'],
    [' Sem corrida de armário', ' Without a cabinet run'],
    ['Coluna de fornos ', 'Oven column '],
    ['Máquina de lavar ', 'Washer '],
    ['Coifa ', 'Range hood '],
    ['Guarda-corpo ', 'Railing '],
    ['Escada ', 'Stair '],
    ['Box ', 'Shower box '],
    ['pilares', 'pillars'],
    ['vigas', 'beams'],
    ['paredes', 'walls'],
    ['portas', 'doors'],
    ['janelas', 'windows'],
    ['mesas', 'tables'],
    ['tapetes', 'rugs'],
    ['tapete', 'rug'],
    ['mesa', 'table'],
    ['gesso', 'plaster'],
  ];

  // Frases mais longas primeiro e seladas no cofre para impedir re-substituição
  // e corrupção de substrings dentro de outras palavras (ex. "caixa" em "encaixar").
  /** @type {[RegExp, string][]} */
  const expandedRules = [];
  const rawPairs = /** @type {[string, string][]} */ ([]);
  for (const [from, to] of phrases) {
    rawPairs.push([from, to]);
    const capFrom = capitalizeFirst(from);
    if (capFrom !== from) rawPairs.push([capFrom, capitalizeFirst(to)]);
  }
  rawPairs.sort((a, b) => b[0].length - a[0].length);
  for (const [from, to] of rawPairs) {
    const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const leftBound = /^[\p{L}\p{N}]/u.test(from) ? '(?<![\\p{L}\\p{N}])' : '';
    const rightBound = /[\p{L}\p{N}]$/u.test(from) ? '(?![\\p{L}\\p{N}])' : '';
    expandedRules.push([new RegExp(`${leftBound}${escaped}${rightBound}`, 'gu'), to]);
  }

  for (const [re, to] of expandedRules) {
    s = s.replace(re, () => seal(to));
  }

  s = s.replace(/\x00(\d+)\x00/g, (_, i) => vault[Number(i)] ?? '');
  return s;
}
