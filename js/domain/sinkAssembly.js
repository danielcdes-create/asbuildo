// @ts-check
/**
 * Field collection for an existing sink assembly. All dimensions are actual
 * readings, never cabinet design values. This module deliberately has no
 * runtime dependency on the session, guide or Pro sequence modules.
 *
 * @typedef {'present'|'absent'|'unknown'} SinkPresence
 * @typedef {{id:string,kind:string,ordinal:number}} SinkComponent
 * @typedef {{version:1,openingId:string,presence:Record<string,SinkPresence>,components:SinkComponent[],nextOrdinal:Record<string,number>,removedIds:string[]}} SinkAssembly
 * @typedef {{key:string,label:string,how:string,axis:'X'|'Y'|'Z'|null,role:string,fromNPA:boolean,kind:'measure'|'note',evidence:boolean}} SinkField
 */

import { AXIS_CONVENTION } from './coordinateAxes.js';
import { WALL_FRONT_CONVENTION } from './wallFrame.js';
import { isSafeImageDataUrl } from './mediaPolicy.js';
import { isLocalMediaRef } from './localMediaCodec.js';
import { measureEvidenceIssues, withPublicationMeasures } from './measureAvailability.js';

export const SINK_REFERENCE_HELP =
  'Olhando a pia de frente: X cresce da borda esquerda da pedra para a direita; Y sobe do piso acabado de referência do projeto (o mesmo NPA/datum do levantamento); Z sai da face acabada da parede do fundo. Para peças, registre a borda esquerda, a base e o fundo. Centros de furos e conexões são identificados como CENTRO. A posição da pedra na parede é coletada à parte: X na parede = X da pedra na parede + X local da peça. Y mantém o zero no piso e Z na parede. Z negativo indica embutimento. O percurso só numera as paredes.';

const measure = (key, label, axis, how, role = 'length', fromNPA = false) => ({
  key,
  label,
  axis,
  how,
  role,
  fromNPA,
  kind: 'measure',
  evidence: false,
});
const note = (key, label, how, evidence = false) => ({
  key,
  label,
  axis: null,
  how,
  role: evidence ? 'evidence' : 'note',
  fromNPA: false,
  kind: 'note',
  evidence,
});
const evidence = (key = 'photo', label = 'Foto e identificação', how = '') =>
  note(
    key,
    label,
    `${how} Anexe a foto com escala e identificação da peça, ou indique uma foto/ponto de evidência já registrado. Nas notas, identifique o que a imagem mostra.`,
    true
  );

function boxFields(center = false, free = false) {
  const edge = center ? 'CENTRO do componente' : 'borda esquerda do componente';
  return [
    measure(
      'x',
      `X · ${center ? 'centro' : 'borda esquerda'}`,
      'X',
      `Da borda ESQUERDA da pedra até ${edge}, horizontalmente. Zero é válido; valor negativo significa à esquerda da pedra.`,
      'position'
    ),
    measure(
      'y',
      `Y · ${center ? 'centro' : 'base'}`,
      'Y',
      `Do piso acabado até ${center ? 'o CENTRO' : 'o ponto MAIS BAIXO'} do ${free ? 'espaço livre' : 'componente'}.`,
      'position',
      true
    ),
    measure(
      'z',
      `Z · ${center ? 'centro' : 'fundo'}`,
      'Z',
      `Da face acabada da parede do fundo até ${center ? 'o CENTRO' : 'o limite TRASEIRO'} do ${free ? 'espaço livre' : 'componente'}, perpendicular à parede. Zero significa encostado; Z negativo indica um limite embutido atrás da face da parede.`,
      'position'
    ),
    measure(
      'width',
      `Largura X${free ? ' livre' : ' externa'}`,
      'X',
      `Meça de esquerda a direita a ${free ? 'largura desobstruída' : 'maior largura ocupada, incluindo saliências e fixações'}.`,
      'width'
    ),
    measure(
      'height',
      `Altura Y${free ? ' livre' : ' externa'}`,
      'Y',
      `Meça de baixo para cima a ${free ? 'altura desobstruída' : 'altura total ocupada, do ponto mais baixo ao mais alto'}.`,
      'height'
    ),
    measure(
      'depth',
      `Profundidade Z${free ? ' livre' : ' externa'}`,
      'Z',
      `Meça do fundo para a frente a ${free ? 'profundidade desobstruída' : 'profundidade total ocupada, incluindo conexões e saliências'}.`,
      'depth'
    ),
  ];
}

const connectionCenterFields = () => [
  measure(
    'center_x',
    'Conexão · centro X',
    'X',
    'Da borda esquerda da pedra até o CENTRO da conexão/caixa identificada. Este centro não é a borda da envoltória.',
    'position'
  ),
  measure(
    'center_y',
    'Conexão · centro Y',
    'Y',
    'Do piso acabado até o CENTRO da conexão/caixa identificada.',
    'position',
    true
  ),
  measure(
    'center_z',
    'Conexão · centro Z',
    'Z',
    'Da parede do fundo até o CENTRO da conexão/caixa identificada.',
    'position'
  ),
];

const STONE_FIELDS = [
  note(
    'context',
    'Referências e condição da pedra',
    'Identifique parede do fundo, formato (reto ou trecho de L/U), material, acabamento e condição observada. Este conjunto representa UMA pedra/trecho reto. Para L/U, cadastre outro conjunto para cada trecho e identifique a junção nas notas; uma largura não descreve os retornos. Marque a origem no croqui. Registre emendas, quinas, balanços e folgas junto às paredes/vizinhos, com medidas extras se necessário.'
  ),
  measure(
    'wall_x',
    'X da pedra · parede → borda esquerda',
    'X',
    'Olhando a parede de frente pelo interior, meça do canto ESQUERDO da parede até a borda ESQUERDA da pedra. Esta é a ligação entre a origem da parede e a origem local do conjunto.',
    'position'
  ),
  measure(
    'z',
    'Z da pedra · parede → fundo',
    'Z',
    'Da face acabada da parede do fundo até a borda traseira da pedra. Zero é válido se estiver encostada.',
    'position'
  ),
  measure(
    'width',
    'Comprimento total da pedra · X',
    'X',
    'Da extremidade esquerda à direita da pedra. Inclua as bordas externas; identifique cada trecho quando houver retorno.',
    'width'
  ),
  measure(
    'depth',
    'Profundidade total da pedra · Z',
    'Z',
    'Da borda traseira à borda frontal da pedra. Não confunda com o corpo da cuba.',
    'depth'
  ),
  measure(
    'thickness',
    'Espessura real da pedra',
    'Y',
    'Meça a espessura da chapa em trecho acessível. Não use a altura da saia como espessura.',
    'height'
  ),
  ...['left', 'center', 'right'].map((side, i) =>
    measure(
      `top_${side}`,
      `Piso → topo · ${['esquerda', 'centro', 'direita'][i]}`,
      'Y',
      `Do piso acabado até a face superior da pedra, no ${['lado esquerdo', 'centro', 'lado direito'][i]}. Use o mesmo datum de nível do projeto nas três posições. Repita no MESMO ponto; os três locais têm registros separados para preservar o desnível.`,
      'height',
      true
    )
  ),
  measure(
    'underside',
    'Piso → face inferior da pedra',
    'Y',
    'Do piso acabado até a face inferior da chapa, no centro. Não meça até a cuba, saia ou suporte; cada um tem seu próprio registro.',
    'height',
    true
  ),
  evidence('photo_front', 'Foto frontal da pia', 'Mostre o conjunto inteiro e a origem X.'),
  evidence(
    'photo_top',
    'Foto superior da pedra',
    'Mostre cuba, bordas, furos e encontro com a parede.'
  ),
  evidence(
    'photo_under',
    'Foto geral sob a pia',
    'Mostre cuba, sifão, shaft, suportes, pontos e acessos sem pressupor que estão livres.'
  ),
];

const TYPE_DEFINITIONS = [
  {
    kind: 'stone',
    label: 'Pedra / tampo',
    prefix: 'PED',
    multiple: false,
    description: 'Chapa horizontal; meça a espessura real, sem somar a saia.',
    fields: STONE_FIELDS,
  },
  {
    kind: 'basin',
    label: 'Cuba',
    prefix: 'CB',
    multiple: true,
    description: 'Recipiente da pia, incluindo o corpo que ocupa espaço por baixo.',
    fields: [
      ...boxFields(),
      measure(
        'inner_width',
        'Largura interna da cuba · X',
        'X',
        'Entre faces internas esquerda e direita; não equivale ao recorte da pedra.',
        'width'
      ),
      measure(
        'inner_depth',
        'Profundidade interna da cuba · Z',
        'Z',
        'Entre as faces internas traseira e frontal.',
        'depth'
      ),
      measure(
        'inner_height',
        'Altura interna da cuba · Y',
        'Y',
        'Do fundo interno à borda superior da cuba, na vertical.',
        'height'
      ),
      measure(
        'cutout_width',
        'Recorte na pedra · largura X',
        'X',
        'Meça SOMENTE se o recorte real estiver acessível. Não use a largura externa da cuba. Se oculto, registre NÃO MEDIDO, motivo e evidência.',
        'width'
      ),
      measure(
        'cutout_depth',
        'Recorte na pedra · profundidade Z',
        'Z',
        'Meça SOMENTE a abertura real acessível na pedra; nunca estime pelo corpo da cuba.',
        'depth'
      ),
      measure(
        'drain_x',
        'Válvula da cuba · centro X',
        'X',
        'Da borda esquerda da pedra até o CENTRO da válvula de saída da cuba.',
        'position'
      ),
      measure(
        'drain_y',
        'Válvula da cuba · centro Y',
        'Y',
        'Do piso acabado até o CENTRO da conexão de saída da cuba.',
        'position',
        true
      ),
      measure(
        'drain_z',
        'Válvula da cuba · centro Z',
        'Z',
        'Da parede do fundo até o CENTRO da conexão de saída da cuba.',
        'position'
      ),
      measure(
        'drain_diameter',
        'Diâmetro medido da saída',
        null,
        'Registre o diâmetro efetivamente medido e identifique nas notas se é interno ou externo. Não deduza pela aparência.'
      ),
      note(
        'details',
        'Tipo, recorte e encontros da cuba',
        'Informe tipo (embutida, sobreposta, integrada ou outra), modelo visível, formato/cantos, borda de apoio, extravasor e condição. Identifique restrições para medir recorte e folgas até pedra, saia ou outras cubas.'
      ),
      evidence(
        'photo',
        'Fotos superior e inferior da cuba',
        'Identifique a mesma cuba nas duas vistas e destaque a saída.'
      ),
    ],
  },
  {
    kind: 'backsplash',
    label: 'Frontão',
    prefix: 'FR',
    multiple: true,
    description: 'Pedra vertical contra a parede, ACIMA do tampo; não é saia nem guarnição.',
    fields: [
      ...boxFields(),
      note(
        'details',
        'Encontros e retornos do frontão',
        'Identifique parede/trecho, retorno lateral, juntas, folgas e condição. Mantenha os eixos da parede de referência: X lateral, Y altura, Z profundidade. No frontão do fundo, a espessura ocupa Z; no retorno lateral, ocupa X e o comprimento acompanha Z. Meça cada trecho separadamente, olhando na mesma direção da pia.'
      ),
      evidence(),
    ],
  },
  {
    kind: 'rim',
    label: 'Guarnição / borda elevada',
    prefix: 'GU',
    multiple: true,
    description: 'Borda que sobe ACIMA do tampo para conter água; identifique cada lado.',
    fields: [
      ...boxFields(),
      note(
        'details',
        'Lado e perfil da guarnição',
        'Identifique lado frontal, traseiro, esquerdo ou direito, perfil e encontro. Cadastre cada trecho; mantenha X/Y/Z fixos mesmo numa peça lateral.'
      ),
      evidence(),
    ],
  },
  {
    kind: 'apron',
    label: 'Saia da pedra',
    prefix: 'SA',
    multiple: true,
    description: 'Faixa vertical que desce ABAIXO do tampo, na frente ou na lateral.',
    fields: [
      ...boxFields(),
      note(
        'details',
        'Lado, espessura e recuo da saia',
        'Identifique o lado e as emendas. Registre folgas internas e recuo em relação à borda da pedra; o volume medido inclui toda a faixa. Não trate a altura da saia como espessura da chapa.'
      ),
      evidence(),
    ],
  },
  {
    kind: 'faucet',
    label: 'Torneira / furo',
    prefix: 'TO',
    multiple: true,
    description: 'Torneira e seu furo; o centro do furo é medido separado do volume da peça.',
    fields: [
      ...boxFields(),
      measure(
        'hole_x',
        'Furo · centro X',
        'X',
        'Da borda esquerda da pedra até o CENTRO do furo.',
        'position'
      ),
      measure(
        'hole_y',
        'Furo · centro Y',
        'Y',
        'Do piso acabado até o CENTRO do furo na superfície que recebe a torneira.',
        'position',
        true
      ),
      measure(
        'hole_z',
        'Furo · centro Z',
        'Z',
        'Da parede do fundo até o CENTRO do furo.',
        'position'
      ),
      measure(
        'hole_diameter',
        'Diâmetro do furo acessível',
        null,
        'Meça a abertura real se acessível. Se a torneira esconder o furo, registre NÃO MEDIDO com motivo/evidência; não deduza do corpo da torneira.'
      ),
      note(
        'details',
        'Tipo, fixação e furos adicionais',
        'Informe torneira de parede ou de mesa, tipo e fixação observável. Cadastre cada torneira/furo separadamente; identifique furos sem peça e ocupação sob o tampo.'
      ),
      evidence(),
    ],
  },
  {
    kind: 'siphon',
    label: 'Sifão e tubulação aparente',
    prefix: 'SI',
    multiple: true,
    description: 'Volume total ocupado sob a cuba, incluindo curvas e conexões.',
    fields: [
      ...boxFields(),
      note(
        'details',
        'Trajeto e acesso ao sifão',
        'Descreva trajeto, conexões, pontos rígidos/flexíveis e acesso à desmontagem. Meça o volume na posição encontrada. Identifique a saída da cuba e o ponto de esgoto associados; não estime o trajeto oculto.'
      ),
      evidence(
        'photo',
        'Foto do sifão e conexões',
        'Mostre todo o percurso visível e os limites do volume medido.'
      ),
    ],
  },
  {
    kind: 'shaft',
    label: 'Shaft / fechamento técnico',
    prefix: 'SH',
    multiple: true,
    description: 'Caixa, prumada ou fechamento que ocupa espaço e pode exigir acesso.',
    fields: [
      ...boxFields(),
      note(
        'details',
        'Fechamento e inspeção do shaft',
        'Descreva material, irregularidades, tampa de inspeção e faces acessíveis. Meça a envoltória externa, sem pressupor dimensões internas ou do trecho oculto.'
      ),
      evidence(),
    ],
  },
  {
    kind: 'water',
    label: 'Água / registro / conexão',
    prefix: 'AG',
    multiple: true,
    description: 'Cada ponto de água fria/quente e registro, identificado individualmente.',
    fields: [
      ...boxFields(),
      ...connectionCenterFields(),
      measure(
        'diameter',
        'Diâmetro medido da conexão',
        null,
        'Identifique qual conexão e se o diâmetro é interno ou externo. Marca nominal visível deve ir nas notas, sem virar medida.'
      ),
      note(
        'details',
        'Água, conexões e acesso',
        'Identifique fria/quente, registro, conexão e mangueira, condição aparente e o espaço necessário para acessar o ponto. A envoltória externa e o CENTRO da conexão têm registros separados.'
      ),
      evidence(),
    ],
  },
  {
    kind: 'sewer',
    label: 'Ponto de esgoto',
    prefix: 'ES',
    multiple: true,
    description: 'Saída no piso/parede, medida pelo centro e com sua projeção real.',
    fields: [
      ...boxFields(),
      ...connectionCenterFields(),
      measure(
        'diameter',
        'Diâmetro medido do esgoto',
        null,
        'Meça o diâmetro acessível e indique interno/externo. Não deduza pelo sifão conectado.'
      ),
      note(
        'details',
        'Superfície e conexão do esgoto',
        'Informe se está no piso ou na parede e a conexão com o sifão. Registre condição observável e acesso; dimensões incluem conexões aparentes.'
      ),
      evidence(),
    ],
  },
  {
    kind: 'gas',
    label: 'Gás / registro',
    prefix: 'GA',
    multiple: true,
    description: 'Ponto ou registro existente e sua envoltória, sem intervenções.',
    fields: [
      ...boxFields(),
      ...connectionCenterFields(),
      note(
        'details',
        'Identificação e acesso ao gás',
        'Identifique o ponto e a projeção do registro/conexões na posição observada. Registre acessibilidade e elementos próximos; não desconecte nem manobre para coletar medidas.'
      ),
      evidence(),
    ],
  },
  {
    kind: 'outlet',
    label: 'Tomada / caixa elétrica',
    prefix: 'EL',
    multiple: true,
    description: 'Caixa, placa, plugue e projeções presentes sob ou junto à pia.',
    fields: [
      ...boxFields(),
      ...connectionCenterFields(),
      note(
        'details',
        'Placa, plugue e acesso',
        'Identifique cada ponto e se a envoltória inclui plugue conectado. Registre acesso e posição aparente; não abra a caixa para medir.'
      ),
      evidence(),
    ],
  },
  {
    kind: 'bracket',
    label: 'Mão-francesa / grapa',
    prefix: 'MF',
    multiple: true,
    description:
      'Cadastre MF-01, MF-02… da ESQUERDA para a DIREITA; cada suporte tem medidas próprias.',
    fields: [
      ...boxFields(),
      measure(
        'arm_horizontal',
        'Braço horizontal · alcance Z',
        'Z',
        'Da fixação traseira à ponta do braço sob a pedra. Meça cada suporte separadamente.',
        'depth'
      ),
      measure(
        'arm_vertical',
        'Braço vertical · altura Y',
        'Y',
        'Do extremo inferior ao superior do braço junto à parede.',
        'height'
      ),
      measure(
        'section_width',
        'Largura da seção do suporte',
        null,
        'Meça a largura da seção do perfil/chapa; identifique o trecho nas notas.'
      ),
      measure(
        'section_thickness',
        'Espessura da seção do suporte',
        null,
        'Meça somente a espessura acessível do perfil/chapa. Não estime por foto ou pela largura.'
      ),
      note(
        'details',
        'Tipo, fixação e folgas do suporte',
        'Identifique material, perfil, diagonal/reforço e fixações/calços visíveis, condição observada e folgas até borda da pedra, saia, cuba e sifão. Inclua saliências no volume externo; anote medidas extras de interferências. Não conclua capacidade estrutural.'
      ),
      evidence(
        'photo_front',
        'MF · foto frontal com escala',
        'Mostre identificação MF e a posição da fixação.'
      ),
      evidence(
        'photo_side',
        'MF · foto lateral com escala',
        'Mostre braços, reforço, ponto mais baixo e alcance sob a pedra.'
      ),
    ],
  },
  {
    kind: 'support',
    label: 'Outro apoio / pé / base',
    prefix: 'AP',
    multiple: true,
    description: 'Outros apoios físicos, além das mãos-francesas; um registro por peça.',
    fields: [
      ...boxFields(),
      note(
        'details',
        'Tipo de apoio e condição',
        'Identifique pé, alvenaria, base, rodapé ou outro apoio, material e condição observada. Registre contato com piso/pedra e folgas; não faça avaliação de capacidade estrutural.'
      ),
      evidence(),
    ],
  },
  {
    kind: 'access',
    label: 'Espaço livre / acesso',
    prefix: 'AC',
    multiple: true,
    description:
      'Vão livre efetivamente medido para inspeção/manutenção; não é dimensão de armário.',
    fields: [
      ...boxFields(false, true),
      note(
        'details',
        'Finalidade e limites do acesso',
        'Identifique o que precisa ser acessado, as faces que limitam o vão e obstáculos móveis/fixos. Meça o espaço existente; não transforme essa medida em dimensão de projeto de armário.'
      ),
      evidence(),
    ],
  },
];

/** Ordered presence groups and their collection fields. */
export const SINK_COMPONENT_TYPES = TYPE_DEFINITIONS;
const typeOf = (kind) => TYPE_DEFINITIONS.find((type) => type.kind === kind);
const presenceOf = (value) =>
  ['present', 'absent', 'unknown'].includes(value) ? value : 'unknown';
const componentId = (kind, ordinal) => `${kind}_${ordinal}`;
const labelOf = (component) =>
  `${typeOf(component.kind)?.prefix || component.kind}-${String(component.ordinal).padStart(2, '0')}`;

/** @returns {SinkAssembly} */
export function createSinkAssembly(openingId) {
  return {
    version: 1,
    openingId: String(openingId),
    presence: Object.fromEntries(
      TYPE_DEFINITIONS.map(({ kind }) => [kind, kind === 'stone' ? 'present' : 'unknown'])
    ),
    components: [{ id: 'stone_1', kind: 'stone', ordinal: 1 }],
    nextOrdinal: Object.fromEntries(
      TYPE_DEFINITIONS.map(({ kind }) => [kind, kind === 'stone' ? 2 : 1])
    ),
    removedIds: [],
  };
}

/** Whitelist persisted fields. Missing/disabled data stays absent, not auto-enabled. */
export function normalizeSinkAssembly(raw, openingId) {
  if (!raw || typeof raw !== 'object' || raw.version !== 1) return null;
  const normalized = createSinkAssembly(openingId);
  normalized.components = [];
  normalized.removedIds = Array.isArray(raw.removedIds)
    ? [
        ...new Set(
          raw.removedIds.filter(
            (id) =>
              typeof id === 'string' &&
              TYPE_DEFINITIONS.some(({ kind }) => new RegExp(`^${kind}_[1-9]\\d*$`).test(id))
          )
        ),
      ]
    : [];
  for (const { kind } of TYPE_DEFINITIONS) {
    normalized.presence[kind] = kind === 'stone' ? 'present' : presenceOf(raw.presence?.[kind]);
    const items = Array.isArray(raw.components) ? raw.components : [];
    for (const item of items) {
      if (!item || item.kind !== kind || !Number.isSafeInteger(item.ordinal) || item.ordinal < 1)
        continue;
      const id = componentId(kind, item.ordinal);
      if (
        item.id !== id ||
        normalized.removedIds.includes(id) ||
        normalized.components.some((c) => c.id === id)
      )
        continue;
      if (!typeOf(kind)?.multiple && normalized.components.some((c) => c.kind === kind)) continue;
      normalized.components.push({ id, kind, ordinal: item.ordinal });
    }
    const maxUsed = Math.max(
      0,
      ...normalized.components.filter((c) => c.kind === kind).map((c) => c.ordinal),
      ...normalized.removedIds
        .filter((id) => id.startsWith(`${kind}_`))
        .map((id) => Number(id.slice(kind.length + 1)))
    );
    const next = raw.nextOrdinal?.[kind];
    normalized.nextOrdinal[kind] = Math.max(
      maxUsed + 1,
      Number.isSafeInteger(next) && next > 0 ? next : 1
    );
    if (
      normalized.presence[kind] === 'present' &&
      !normalized.components.some((c) => c.kind === kind)
    ) {
      const ordinal = normalized.nextOrdinal[kind]++;
      normalized.components.push({ id: componentId(kind, ordinal), kind, ordinal });
    }
  }
  return normalized;
}

export function configureSinkComponent(assembly, kind, presence) {
  if (
    !typeOf(kind) ||
    !['present', 'absent', 'unknown'].includes(presence) ||
    (kind === 'stone' && presence !== 'present')
  )
    return assembly;
  const next = { ...assembly, presence: { ...assembly.presence, [kind]: presence } };
  return presence === 'present' && !next.components.some((c) => c.kind === kind)
    ? addSinkComponent(next, kind)
    : next;
}

export function addSinkComponent(assembly, kind) {
  const kindDef = typeOf(kind);
  if (!kindDef) return assembly;
  if (!kindDef.multiple && assembly.components.some((c) => c.kind === kind)) return assembly;
  const ordinal = assembly.nextOrdinal[kind] || 1;
  return {
    ...assembly,
    presence: { ...assembly.presence, [kind]: 'present' },
    components: [...assembly.components, { id: componentId(kind, ordinal), kind, ordinal }],
    nextOrdinal: { ...assembly.nextOrdinal, [kind]: ordinal + 1 },
  };
}

export function removeSinkComponent(assembly, id) {
  const component = assembly.components.find((c) => c.id === id);
  if (
    !component ||
    (component.kind === 'stone' &&
      assembly.components.filter((c) => c.kind === 'stone').length === 1)
  )
    return assembly;
  const components = assembly.components.filter((c) => c.id !== id);
  return {
    ...assembly,
    components,
    removedIds: [...new Set([...(assembly.removedIds || []), id])],
    presence: {
      ...assembly.presence,
      [component.kind]: components.some((c) => c.kind === component.kind)
        ? assembly.presence[component.kind]
        : 'unknown',
    },
  };
}

function activeComponents(opening) {
  const assembly = opening?.sinkAssembly;
  return assembly
    ? TYPE_DEFINITIONS.flatMap(({ kind }) =>
        assembly.presence[kind] === 'present'
          ? assembly.components.filter((c) => c.kind === kind).sort((a, b) => a.ordinal - b.ordinal)
          : []
      )
    : [];
}

/** @returns {import('./guide.js').GuideStep[]} */
export function sinkAssemblySteps(opening) {
  return activeComponents(opening).flatMap((component) => {
    const type = typeOf(component.kind);
    if (!type) return [];
    return type.fields.map(
      (field) =>
        /** @type {import('./guide.js').GuideStep} */ ({
          id: `${opening.id}_sink_${component.id}_${field.key}`,
          section: `Pia · ${type.label}`,
          kind: /** @type {import('./guide.js').StepKind} */ (field.kind),
          title: `${labelOf(component)} · ${field.label}`,
          why: type.description,
          how: `${field.how}${field.kind === 'measure' ? ' Faça 3 leituras no mesmo ponto. Se não conseguir medir, registre NÃO MEDIDO, motivo e foto/ponto que comprove a restrição.' : ''}`,
          toolTip:
            field.kind === 'measure'
              ? 'Use trena, laser ou instrumento adequado ao trecho. Registre apenas leitura real; foto e valor de projeto não substituem medição.'
              : 'Anote observações verificadas e vincule evidência identificável.',
          unit: field.kind === 'measure' ? 'mm' : null,
          required: true,
          sinkComponentId: component.id,
          sinkComponentKind: component.kind,
          sinkFieldKey: field.key,
          sinkRole: field.role,
          measurementReference: SINK_REFERENCE_HELP,
        })
    );
  });
}

/** Includes note/evidence IDs, so removing the assembly can clear every record. */
export function sinkAssemblyMeasureIds(opening) {
  if (!opening?.sinkAssembly) return [];
  const assembly = opening.sinkAssembly;
  const ids = new Set([
    ...assembly.components.map((component) => component.id),
    ...(assembly.removedIds || []),
  ]);
  return [...ids].flatMap((id) => {
    const type = TYPE_DEFINITIONS.find(({ kind }) => new RegExp(`^${kind}_[1-9]\\d*$`).test(id));
    return (type?.fields || []).map((field) => `${opening.id}_sink_${id}_${field.key}`);
  });
}

function fieldFromId(id) {
  if (typeof id !== 'string') return null;
  for (const type of TYPE_DEFINITIONS) {
    const match = id.match(new RegExp(`_sink_${type.kind}_([1-9]\\d*)_(.+)$`));
    if (!match) continue;
    const field = type.fields.find((f) => f.key === match[2]);
    return field ? { type, field, ordinal: Number(match[1]) } : null;
  }
  return null;
}

export function sinkAssemblyMeasureRole(id) {
  const found = fieldFromId(id);
  if (!found || found.field.kind !== 'measure') return null;
  const { field } = found;
  return {
    role: field.role,
    geometricRole:
      field.role === 'position'
        ? 'position'
        : /(?:^|_)(?:underside|inner|cutout)(?:_|$)/.test(field.key) || found.type.kind === 'access'
          ? 'clearance'
          : [
                'width',
                'height',
                'depth',
                'thickness',
                'arm_horizontal',
                'arm_vertical',
                'section_width',
                'section_thickness',
              ].includes(field.key)
            ? 'obstacle_extent'
            : 'other',
    label: field.label,
    axis: field.axis,
    fromNPA: field.fromNPA,
    group: 'sink_assembly',
  };
}

export function sinkMeasurementReference(id) {
  const found = fieldFromId(id);
  return found
    ? {
        title: found.field.label,
        text: `${SINK_REFERENCE_HELP} ${found.field.how}`,
        axis: found.field.axis,
      }
    : null;
}

function nonblank(value) {
  return typeof value === 'string' && value.trim().length > 0;
}
function evidenceOf(entry) {
  const attachments = Array.isArray(entry?.attachments)
    ? entry.attachments.filter(
        (a) =>
          a &&
          nonblank(a.id) &&
          (isSafeImageDataUrl(a.dataUrl) ||
            isLocalMediaRef(a.dataUrl) ||
            (typeof a.measurementPhotoId === 'string' &&
              /^[A-Za-z0-9._-]{1,160}$/.test(a.measurementPhotoId)))
      )
    : [];
  return { attachments, evidenceRef: nonblank(entry?.evidenceRef) ? entry.evidenceRef.trim() : '' };
}

function summarizeField(step, entry) {
  const evidence = evidenceOf(entry);
  const hasEvidence = evidence.attachments.length > 0 || Boolean(evidence.evidenceRef);
  const base = {
    id: step.id,
    title: step.title,
    kind: step.kind,
    fieldKey: step.sinkFieldKey,
    componentId: step.sinkComponentId,
    componentKind: step.sinkComponentKind,
    mm: null,
    notes: entry?.notes || '',
    reason: '',
    ...evidence,
    status: 'pending',
    issue: '',
  };
  if (entry?.status === 'unmeasured') {
    base.status = 'unmeasured';
    base.reason = nonblank(entry.unmeasuredReason) ? entry.unmeasuredReason.trim() : '';
    if (!base.reason || !hasEvidence)
      base.issue = 'NÃO MEDIDO exige motivo e foto/ponto de evidência.';
    return base;
  }
  if (!entry || entry.notApplicable || entry.status === 'absent') {
    if (entry?.notApplicable || entry?.status === 'absent')
      base.issue =
        'Peça presente: registre a medida ou NÃO MEDIDO. Ausência é definida no componente.';
    return base;
  }
  if (
    entry.measureLater ||
    entry.status === 'later' ||
    entry.status !== 'ok' ||
    entry.needsRecollect ||
    entry.evidenceIssues?.length ||
    measureEvidenceIssues(entry).length
  )
    return base;
  if (step.kind === 'note') {
    if (nonblank(entry.notes) && (step.sinkRole !== 'evidence' || hasEvidence))
      base.status = 'measured';
    else
      base.issue =
        step.sinkRole === 'evidence'
          ? 'Identifique a vista nas notas e vincule foto/ponto de evidência.'
          : 'Registre a definição e a condição observada.';
    return base;
  }
  const readings = [entry.reading1, entry.reading2, entry.reading3];
  if (!readings.every((v) => typeof v === 'number' && Number.isFinite(v))) return base;
  const sinkRoleInfo = sinkAssemblyMeasureRole(step.id);
  const canonicalMm = [entry.asBuiltMm, entry.finalMm].find(
    (v) => typeof v === 'number' && Number.isFinite(v)
  );
  const conservativeMax =
    sinkRoleInfo?.geometricRole === 'obstacle_extent'
      ? Math.max(
          .../** @type {number[]} */ (readings),
          typeof entry.maxMm === 'number' && Number.isFinite(entry.maxMm) ? entry.maxMm : -Infinity,
          canonicalMm ?? -Infinity
        )
      : null;
  const mm =
    conservativeMax != null && Number.isFinite(conservativeMax) ? conservativeMax : canonicalMm;
  if (mm == null || (step.sinkRole !== 'position' && mm <= 0)) return base;
  if (step.sinkRole === 'position' && sinkRoleInfo?.axis === 'Y' && mm < 0) {
    base.issue =
      'Y usa o piso de referência e cresce para cima. Confira a cota negativa e o datum utilizado.';
    return base;
  }
  base.status = 'measured';
  base.mm = mm;
  return base;
}

/** Bounding envelope of measured surfaces; it does not assert a solid box. */
function measuredBounds(kind, values) {
  const x = kind === 'stone' ? 0 : values.x;
  const y = kind === 'stone' ? values.underside : values.y;
  const z = values.z;
  const height = kind === 'stone' ? values.thickness : values.height;
  const width = values.width;
  const depth = values.depth;
  if (
    ![x, y, z, height, width, depth].every((v) => typeof v === 'number' && Number.isFinite(v)) ||
    [height, width, depth].some((v) => v <= 0)
  )
    return null;
  return { minX: x, minY: y, minZ: z, maxX: x + width, maxY: y + height, maxZ: z + depth };
}

function geometryFindings(groups, openingId, tolerance) {
  const issues = [];
  const observations = [];
  const components = groups.flatMap((g) => g.components);
  const stone = components.find((c) => c.kind === 'stone');
  if (stone) {
    const v = stone.values;
    if (
      [v.top_center, v.underside, v.thickness].every(Number.isFinite) &&
      Math.abs(v.top_center - v.underside - v.thickness) > tolerance
    )
      issues.push({
        id: openingId + '_sink_' + stone.id + '_underside',
        title: stone.label + ' · topo, face inferior e espessura',
        message:
          'A altura do topo no centro menos a altura da face inferior não confere com a espessura medida. Confira se as três medidas usam o mesmo piso e o mesmo trecho da chapa, sem incluir a saia.',
      });
  }
  for (const basin of components.filter((c) => c.kind === 'basin')) {
    for (const axis of ['width', 'height', 'depth']) {
      const inner = basin.values['inner_' + axis];
      const outer = basin.values[axis];
      if (Number.isFinite(inner) && Number.isFinite(outer) && inner > outer + tolerance)
        issues.push({
          id: openingId + '_sink_' + basin.id + '_inner_' + axis,
          title: basin.label + ' · dimensão interna/externa',
          message:
            'A dimensão interna supera a externa no mesmo eixo. Confira as faces medidas; recorte, corpo externo e vão interno são medidas diferentes.',
        });
    }
  }
  const obstacles = components.filter(
    (c) => ['bracket', 'support', 'shaft'].includes(c.kind) && c.bounds
  );
  const installations = components.filter(
    (c) => ['basin', 'siphon', 'water', 'sewer', 'gas', 'outlet'].includes(c.kind) && c.bounds
  );
  for (const obstacle of obstacles) {
    if (
      stone?.values.underside != null &&
      ['bracket', 'support'].includes(obstacle.kind) &&
      obstacle.bounds.maxY > stone.values.underside + tolerance
    )
      observations.push({
        id: openingId + '_sink_' + obstacle.id + '_height',
        title: obstacle.label + ' · encontro com a pedra',
        message:
          'A envoltória medida sobe além da face inferior da chapa no centro. Confira o ponto de encontro e registre o detalhe; o formato real pode ocupar apenas parte dessa envoltória.',
      });
    for (const installation of installations) {
      const a = obstacle.bounds;
      const b = installation.bounds;
      if (
        Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX) > tolerance &&
        Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY) > tolerance &&
        Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ) > tolerance
      )
        observations.push({
          id: openingId + '_sink_' + obstacle.id + '_x',
          title: obstacle.label + ' / ' + installation.label,
          message:
            'As envoltórias medidas se sobrepõem. Confira a folga real e fotografe o encontro; a sobreposição das caixas não confirma colisão entre as peças.',
        });
    }
  }
  return { issues, observations };
}

/** A precision survey is complete only with actual measurements and evidence. */
export function sinkAssemblySummary(session, opening) {
  const pubSession = withPublicationMeasures(session);
  const assembly = opening?.sinkAssembly;
  const steps = sinkAssemblySteps(opening);
  const fields = steps.map((step) => summarizeField(step, pubSession?.measures?.[step.id]));
  const groups = TYPE_DEFINITIONS.map((type) => ({
    kind: type.kind,
    label: type.label,
    description: type.description,
    presence: assembly?.presence[type.kind] || 'unknown',
    components: activeComponents(opening)
      .filter((c) => c.kind === type.kind)
      .map((component) => {
        const componentFields = fields.filter((f) => f.componentId === component.id);
        const values = Object.fromEntries(
          componentFields.filter((f) => f.kind === 'measure').map((f) => [f.fieldKey, f.mm])
        );
        return {
          ...component,
          label: labelOf(component),
          fields: componentFields,
          values,
          bounds: measuredBounds(component.kind, values),
          complete: componentFields.every((f) => f.status === 'measured'),
        };
      }),
  }));
  const pending = fields.filter((f) => f.status === 'pending');
  const unmeasured = fields.filter((f) => f.status === 'unmeasured');
  const presencePending = groups
    .filter((g) => g.presence === 'unknown')
    .map((g) => ({ kind: g.kind, title: `${g.label} · confirmar presença`, status: 'pending' }));
  const issues = fields
    .filter((f) => f.issue)
    .map((f) => ({ id: f.id, title: f.title, message: f.issue }));
  const tolerance =
    typeof session?.toleranceMm === 'number' &&
    Number.isFinite(session.toleranceMm) &&
    session.toleranceMm >= 0
      ? session.toleranceMm
      : 5;
  const geometry = geometryFindings(groups, opening?.id || '', tolerance);
  issues.push(...geometry.issues);
  const brackets = groups.find((g) => g.kind === 'bracket')?.components || [];
  for (let i = 1; i < brackets.length; i++) {
    const previous = brackets[i - 1];
    const current = brackets[i];
    if (
      previous.values.x != null &&
      current.values.x != null &&
      previous.values.x > current.values.x
    )
      issues.push({
        id: `${opening.id}_sink_${current.id}_x`,
        title: `${previous.label} / ${current.label}`,
        message:
          'A numeração das mãos-francesas deve seguir da esquerda para a direita. Confira a identificação e as medidas X; os registros não foram renumerados.',
      });
  }
  if (
    assembly &&
    Array.isArray(session?.proSequence) &&
    !session.proSequence.some((w) => w.kind === 'wall' && w.id === opening?.hostWallId)
  )
    issues.push({
      id: fields[0]?.id || '',
      title: 'Parede de referência do conjunto',
      message:
        'A parede vinculada não foi encontrada no levantamento. Confira a associação antes de usar as coordenadas do conjunto.',
    });
  const complete =
    Boolean(assembly) &&
    pending.length === 0 &&
    unmeasured.length === 0 &&
    presencePending.length === 0 &&
    issues.length === 0;
  return {
    openingId: opening?.id || '',
    hostWallId: opening?.hostWallId || '',
    reference: SINK_REFERENCE_HELP,
    axisConvention: AXIS_CONVENTION,
    horizontalConvention: WALL_FRONT_CONVENTION,
    coordinateReference: sinkCoordinateReference(opening),
    status: complete ? 'complete' : 'incomplete',
    complete,
    groups,
    fields,
    pending,
    unmeasured,
    presencePending,
    issues,
    observations: geometry.observations,
    counts: {
      total: fields.length,
      measured: fields.filter((f) => f.status === 'measured').length,
      pending: pending.length,
      unmeasured: unmeasured.length,
      presencePending: presencePending.length,
    },
  };
}

/** Explicit reference frames used by collection, drawings and exports. */
export function sinkCoordinateReference(opening) {
  return {
    axisConvention: AXIS_CONVENTION,
    horizontalConvention: WALL_FRONT_CONVENTION,
    hostWallId: opening?.hostWallId || null,
    wall: {
      xOrigin: 'interior_front_left',
      yOrigin: 'reference_floor',
      zOrigin: 'finished_wall_face',
    },
    assembly: {
      xOrigin: 'stone_left_edge',
      yOrigin: 'reference_floor',
      zOrigin: 'finished_wall_face',
    },
    positiveDirections: { x: 'left_to_right', y: 'up', z: 'into_room' },
    wallXMeasureId:
      opening?.id && opening.sinkAssembly?.components.find((c) => c.kind === 'stone')
        ? `${opening.id}_sink_${opening.sinkAssembly.components.find((c) => c.kind === 'stone').id}_wall_x`
        : null,
    toWall: { x: 'stone_wall_x + local_x', y: 'local_y', z: 'local_z' },
    unit: 'mm',
  };
}

/** Convert a measured component envelope from the assembly to the owner wall.
 * Only X has a local origin in the stone; Y and Z already use floor and wall.
 * @param {{bounds?:{minX:number,minY:number,minZ:number,maxX:number,maxY:number,maxZ:number}|null}} component
 * @param {number|null|undefined} stoneWallX
 */
export function sinkComponentWallBounds(component, stoneWallX) {
  const bounds = component.bounds;
  if (!bounds || typeof stoneWallX !== 'number' || !Number.isFinite(stoneWallX)) return null;
  return { ...bounds, minX: stoneWallX + bounds.minX, maxX: stoneWallX + bounds.maxX };
}
