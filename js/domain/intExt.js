// @ts-check
/**
 * Faces de medição: Interno (Int / Lint) vs Externo (Ext / Lext).
 *
 * Convenção marcenaria / as-built residencial:
 * - Int (Lint, Cint, Pint, Aint…): face a face ACABADA de dentro (vão livre).
 * - Ext (Lext…): face externa / fachada / contorno externo.
 * - null: não se aplica (pé-direito, prumo Δx, rodapé altura, tomadas,
 *   alturas de móvel/bancada a partir do NPA, etc.).
 *
 * Padrão do app: cotas de planta e vãos = Int.
 *
 * defaultFaceForMeasure() abaixo consulta js/domain/elementCatalog.js (fonte
 * de verdade por-dim para os 13 tipos de elemento) quando quem chama não
 * passa stepMeta.defaultFace explicitamente (ex.: sessionMeasures.js,
 * audit.js chamam com só o id). Isso NÃO decide se Int/Ext "se aplica" a um
 * id — faceAppliesToMeasure (regex por id, abaixo) continua sendo a única
 * responsável por essa decisão para wall/width/diagonal/custom/pé-direito e
 * para os 13 tipos de elemento igualmente; o catálogo só entra depois, como
 * fonte do VALOR (int vs ext) quando a face já se aplica. Ver brief F2
 * resolução 24 e item 3.7 da API.
 */

/** @typedef {'int'|'ext'|null} MeasureFace */

export const FACE_INT = /** @type {const} */ ('int');
export const FACE_EXT = /** @type {const} */ ('ext');

// Leaf module dentro de js/domain/ — nenhuma dependência de js/app/ ou js/ui/.
// elementCatalog.js é o catálogo dirigido por dados dos 13 tipos de elemento
// (door/window/pillar/ceiling_drop/counter/fridge/stove/sink/mep/baseboard/
// floor_level/wall_plumb/curtain); aliasado para não colidir com o
// defaultFaceForMeasure(measureId, stepMeta) já exportado por este arquivo.
import { defaultFaceForMeasure as catalogDefaultFaceForMeasure } from './elementCatalog.js';

/**
 * @type {Record<string, { id: string, short: string, label: string, symbol: string, hint: string }>}
 */
export const FACE_DEFS = {
  int: {
    id: 'int',
    short: 'Int',
    label: 'Interno (Int)',
    symbol: 'Lint / Cint',
    hint: 'Face a face de DENTRO do ambiente (acabamento). Padrão da marcenaria: o móvel “enxerga” a cota interna. Ex.: comprimento entre cantos internos = Cint; largura livre = Lint.',
  },
  ext: {
    id: 'ext',
    short: 'Ext',
    label: 'Externo (Ext)',
    symbol: 'Lext / Cext',
    hint: 'Face EXTERNA ou lado de fora do vão (fachada, peitoril externo, alvenaria bruta, contorno externo de esquadria). Só use se o projeto pedir cota de fora.',
  },
};

/**
 * Medidas em que Int/Ext faz sentido (planta, aberturas, dimensões em planta de objetos).
 * Alturas NPA→tampo/topo de móvel NÃO pedem face (só vão de porta/janela e peitoril).
 * @param {string} measureId
 * @returns {boolean}
 */
/**
 * IDs Pro (`pro_wall_1_length`) usam a mesma regra de face que o catálogo.
 * @param {string} measureId
 */
export function catalogFaceMeasureId(measureId) {
  const id = String(measureId || '');
  return id.startsWith('pro_') ? id.slice(4) : id;
}

export function faceAppliesToMeasure(measureId) {
  const rawId = String(measureId || '');
  const focusedMatch = rawId.match(/^target_[a-zA-Z0-9_-]+(?:::|_)(.+)$/);
  if (focusedMatch) {
    const field = focusedMatch[1];
    return (
      /^(?:width|depth)_[123]$/.test(field) ||
      /^back_depth_(?:lower|upper)_(?:left|center|right)$/.test(field) ||
      /^recess_(?:length|width|depth)_[123]$/.test(field) ||
      /^diagonal_[ab]$/.test(field) ||
      /^opening_\d+_(?:width|height)$/.test(field)
    );
  }
  const id = catalogFaceMeasureId(rawId);
  if (!id) return false;

  // Explicitamente sem face
  if (
    /^(ceiling_|wall_plumb_|baseboard_|outlet_|switch_|safety_|setup_|esquadro|tile_note|extras_intro|water_point|ceiling_sampling|ceiling_extremes|ceiling_slope|floor_level_intro|wall_plumb_intro|custom_)/.test(
      id
    )
  ) {
    return false;
  }
  if (/drop_depth|height_useful|near_pillar|wall_mid/.test(id)) {
    return false;
  }
  // Cotas de nível de piso (h1/h2) absolutas
  if (/^floor_level_\d+_h[12]$/.test(id)) return false;
  // L horizontal do par de piso = planta → Int
  if (/^floor_level_\d+_L$/.test(id)) return true;

  // Alturas de móvel/bancada/cuba a partir do NPA: sem face
  if (/^(counter|fridge|sink)_\d+_height$/.test(id)) return false;

  // Planta e diagonais
  if (/^(wall_|width_|pillar_|diagonal_)/.test(id)) return true;

  // Aberturas (inclui peitoril e alturas de vão — lado Int vs Ext importa)
  if (/^(door_|window_)/.test(id)) return true;

  // Cortina/persiana: vão e laterais (Int/Ext); queda/trilho/folga sem face de vão
  if (/^curtain_\d+_(opening_width|opening_height|side_left|side_right)$/.test(id)) return true;
  if (/^curtain_/.test(id)) return false;

  // Objetos em planta (L/P, não altura)
  if (/^(counter|fridge|stove|sink)_\d+_(length|depth|width|outer)$/.test(id)) {
    return true;
  }

  // F3.b — tipos novos: face Int/Ext nas cotas de vão/planta (alinha com
  // defaultFace do elementCatalog; alturas NPA e drops sem face).
  if (/^niche_\d+_(width|height|depth)$/.test(id)) return true;
  if (/^cabinet_run_\d+_(width_top|width_mid|width_bottom|depth_clear|diagonal_[12])$/.test(id))
    return true;
  if (/^beam_\d+_(width|to_wall)$/.test(id)) return true;
  if (/^cornice_\d+_projection$/.test(id)) return true;
  if (/^threshold_\d+_(width|depth)$/.test(id)) return true;
  if (/^ac_unit_\d+_(width|depth)$/.test(id)) return true;
  if (/^shaft_\d+_(width|depth|to_corner)$/.test(id)) return true;
  if (/^panel_\d+_(width|height)$/.test(id)) return true;

  // F4 (2026-08-06) — mesmo padrão: face Int/Ext nas cotas de vão/planta;
  // alturas NPA e notas ficam sem face.
  if (/^appliance_column_\d+_(width|depth)$/.test(id)) return true;
  if (/^washer_\d+_(width|depth)$/.test(id)) return true;
  if (/^stair_\d+_(width|depth)$/.test(id)) return true;
  if (/^shower_box_\d+_(width|depth)$/.test(id)) return true;
  if (/^hood_\d+_(width|depth)$/.test(id)) return true;
  if (/^railing_\d+_(length|thickness)$/.test(id)) return true;

  return false;
}

/**
 * Face padrão (marcenaria: quase tudo Int).
 *
 * Ordem de resolução:
 * 1) stepMeta.defaultFace explícito (quem chama já tem o GuideStep/dim à
 *    mão — ex.: js/ui/guideView.js passa { defaultFace: step.defaultFace }).
 * 2) Quando não há stepMeta explícito e o id é um dos 13 tipos de elemento
 *    dirigidos por catálogo (door/window/pillar/ceiling_drop/counter/fridge/
 *    stove/sink/mep/baseboard/floor_level/wall_plumb/curtain), consulta
 *    elementCatalog.js's defaultFaceForMeasure(measureId) — mesma fonte de
 *    verdade usada por guide.js para gerar o GuideStep.defaultFace. Ids fora
 *    do catálogo (wall_, width_, diagonal_, custom_, pé-direito etc.) não
 *    têm entrada no catálogo, então esta consulta é um no-op para eles e o
 *    comportamento permanece 100% o de antes.
 * 3) Heurística legada por regex (sufixo _ext / "external" / "fachada").
 *
 * faceAppliesToMeasure() continua sendo a única responsável por decidir SE a
 * face se aplica a um id — o catálogo só entra depois disso, como fonte do
 * VALOR (int vs ext). Ver brief F2 resolução 24.
 * @param {string} measureId
 * @param {{ defaultFace?: MeasureFace }} [stepMeta]
 * @returns {MeasureFace}
 */
export function defaultFaceForMeasure(measureId, stepMeta = {}) {
  if (stepMeta.defaultFace === FACE_INT || stepMeta.defaultFace === FACE_EXT) {
    return stepMeta.defaultFace;
  }
  if (!faceAppliesToMeasure(measureId)) return null;
  const catalogId = catalogFaceMeasureId(measureId);
  const catalogFace =
    catalogDefaultFaceForMeasure(measureId) || catalogDefaultFaceForMeasure(catalogId);
  if (catalogFace === FACE_INT || catalogFace === FACE_EXT) {
    return catalogFace;
  }
  if (/_ext$|external|fachada/i.test(measureId) || /_ext$|external|fachada/i.test(catalogId))
    return FACE_EXT;
  return FACE_INT;
}

/**
 * @param {unknown} raw
 * @returns {MeasureFace}
 */
export function normalizeFace(raw) {
  if (
    raw === FACE_INT ||
    raw === 'internal' ||
    raw === 'interno' ||
    raw === 'Lint' ||
    raw === 'lint'
  ) {
    return FACE_INT;
  }
  if (
    raw === FACE_EXT ||
    raw === 'external' ||
    raw === 'externo' ||
    raw === 'Lext' ||
    raw === 'lext'
  ) {
    return FACE_EXT;
  }
  return null;
}

/**
 * Rótulo curto: "Lint", "Lext", "Cint"…
 * @param {MeasureFace} face
 * @param {{ role?: string }} [opts]
 */
export function faceSymbol(face, opts = {}) {
  if (face === FACE_INT) {
    if (opts.role === 'width') return 'Lint';
    if (opts.role === 'depth') return 'Pint';
    if (opts.role === 'height') return 'Aint';
    if (opts.role === 'length') return 'Cint';
    if (opts.role === 'diagonal') return 'Dint';
    return 'Int';
  }
  if (face === FACE_EXT) {
    if (opts.role === 'width') return 'Lext';
    if (opts.role === 'depth') return 'Pext';
    if (opts.role === 'height') return 'Aext';
    if (opts.role === 'length') return 'Cext';
    if (opts.role === 'diagonal') return 'Dext';
    return 'Ext';
  }
  return '';
}
