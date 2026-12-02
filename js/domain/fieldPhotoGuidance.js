// @ts-check
const fold = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const GUIDES = Object.freeze({
  sink: {
    label: 'Pia e componentes',
    recommendedCount: 2,
    shots: [
      'Uma vista frontal que mostre o conjunto e suas referências na parede.',
      'Uma vista inferior ou lateral que revele cuba, sifão, apoios, conexões e espaço de acesso.',
    ],
  },
  opening: {
    label: 'Vão e abertura',
    recommendedCount: 2,
    shots: [
      'Uma vista frontal com as quatro bordas, o piso ou canto de origem e a trena visíveis.',
      'Uma vista lateral ou de detalhe para mostrar profundidade, peitoril, batente e interferências.',
    ],
  },
  position: {
    label: 'Posição de ponto',
    recommendedCount: 1,
    shots: [
      'Mostre juntos a origem e o destino da medida, com a borda ou o centro usado como referência.',
      'Se houver profundidade ou obstáculo, acrescente uma vista lateral próxima.',
    ],
  },
  surface: {
    label: 'Parede, piso ou teto',
    recommendedCount: 1,
    shots: [
      'Enquadre os dois extremos medidos e mantenha a origem identificável na mesma vista.',
      'Para diagonal, nível ou prumo, mostre também o instrumento e os pontos de apoio.',
    ],
  },
  finish: {
    label: 'Material e acabamento',
    recommendedCount: 2,
    shots: [
      'Uma vista de contexto para localizar o acabamento no ambiente.',
      'Um detalhe próximo, em foco e com escala, mostrando encontro, espessura ou dano relevante.',
    ],
  },
  general: {
    label: 'Evidência da etapa',
    recommendedCount: 1,
    shots: [
      'Registre uma vista de contexto com o item, a referência da medida e o entorno identificáveis.',
      'Acrescente um detalhe quando uma borda, conexão ou restrição não ficar legível na primeira foto.',
    ],
  },
});

function family(step) {
  const text = fold(`${step?.id || ''} ${step?.title || ''} ${step?.how || ''}`);
  if (
    /sink|sifao|cuba|pia|bancada|pedra|shaft|frontao|guarnicao|saia|mao francesa|support/.test(text)
  )
    return 'sink';
  if (/window|door|opening|niche|curtain|blind|janela|porta|vao|nicho|cortina|persiana/.test(text))
    return 'opening';
  if (
    /position|posicao|tomada|interruptor|painel|quadro|conexao|registro|ponto|furo|_x\b|_y\b|_z\b/.test(
      text
    )
  )
    return 'position';
  if (
    /wall|parede|ceiling|teto|forro|floor|piso|diagonal|plumb|prumo|nivel|slope|inclinacao/.test(
      text
    )
  )
    return 'surface';
  if (/finish|material|acabamento|revestimento|pintura|rodape|moldura/.test(text)) return 'finish';
  return 'general';
}

/**
 * Suggests field evidence without inferring measurements or claiming that a photo proves geometry.
 * @param {{step?:{id?:string,title?:string,how?:string}|null,entry?:Record<string,any>|null,attachmentCount?:number,dimensionCount?:number}} input
 */
export function buildFieldPhotoGuidance({
  step,
  entry = null,
  attachmentCount = 0,
  dimensionCount = 0,
} = {}) {
  const kind = family(step),
    guide = GUIDES[kind],
    photos = Math.max(0, Number(attachmentCount) || 0),
    dimensions = Math.max(0, Number(dimensionCount) || 0);
  let tone = 'neutral';
  let status = `Sem foto vinculada. Antes de sair, confira se a etapa precisa de evidência visual.`;
  if (entry?.status === 'unmeasured') {
    tone = 'warn';
    status =
      'NÃO MEDIDO: fotografe a restrição, mostre o ponto inacessível e identifique esta foto no motivo registrado.';
  } else if (photos) {
    tone = photos >= guide.recommendedCount ? 'ok' : 'warn';
    status = `${photos} ${photos === 1 ? 'foto vinculada' : 'fotos vinculadas'}`;
    if (dimensions)
      status += ` · ${dimensions} ${dimensions === 1 ? 'cota editável' : 'cotas editáveis'}`;
    status +=
      photos >= guide.recommendedCount
        ? '. Cobertura visual recomendada atingida; confira nitidez e referências.'
        : `. Cobertura parcial: considere mais ${guide.recommendedCount - photos} vista.`;
  }
  return {
    kind,
    title: `Foto recomendada · ${guide.label}`,
    recommendedCount: guide.recommendedCount,
    shots: [...guide.shots],
    status,
    tone,
  };
}
