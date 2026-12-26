// @ts-check
import {
  DOOR_SPEC,
  WINDOW_SPEC,
  PILLAR_SPEC,
  CEILING_DROP_SPEC,
  BASEBOARD_SPEC,
  FLOOR_LEVEL_SPEC,
  WALL_PLUMB_SPEC,
  BEAM_SPEC,
  CORNICE_SPEC,
  THRESHOLD_SPEC,
  RAILING_SPEC,
  STAIR_SPEC,
  SHOWER_BOX_SPEC,
} from './elementCatalogStructure.js';
import {
  COUNTER_SPEC,
  FRIDGE_SPEC,
  STOVE_SPEC,
  SINK_SPEC,
  MEP_SPEC,
  CURTAIN_SPEC,
  NICHE_SPEC,
  CABINET_RUN_SPEC,
  AC_UNIT_SPEC,
  SHAFT_SPEC,
  APPLIANCE_COLUMN_SPEC,
  WASHER_SPEC,
  HOOD_SPEC,
  TABLE_SPEC,
  RUG_SPEC,
} from './elementCatalogFixtures.js';

/** @typedef {import('./elementCatalogShared.js').ElementTypeSpec} ElementTypeSpec */
/** @typedef {import('./elementCatalogShared.js').ElementDimSpec} ElementDimSpec */
/** @typedef {import('./elementCatalogShared.js').GuideStepLike} GuideStepLike */

/**
 * Ordem canônica (arbitrária, mas fixa — ver brief F2 caveat C3).
 * F3.b acrescenta niche, cabinet_run, beam, cornice, threshold, ac_unit, shaft
 * (panel é componente de mep). 2026-08-06 acrescenta appliance_column, washer,
 * hood, railing, stair, shower_box (PLANO-PERFIS-MODOS-ELEMENTOS.md F4).
 * 2026-09-07 acrescenta table e rug (interiores).
 * @type {ElementTypeSpec[]}
 */
const ELEMENT_TYPE_SPECS = [
  DOOR_SPEC,
  WINDOW_SPEC,
  PILLAR_SPEC,
  CEILING_DROP_SPEC,
  COUNTER_SPEC,
  FRIDGE_SPEC,
  STOVE_SPEC,
  SINK_SPEC,
  MEP_SPEC,
  BASEBOARD_SPEC,
  FLOOR_LEVEL_SPEC,
  WALL_PLUMB_SPEC,
  CURTAIN_SPEC,
  NICHE_SPEC,
  CABINET_RUN_SPEC,
  BEAM_SPEC,
  CORNICE_SPEC,
  THRESHOLD_SPEC,
  AC_UNIT_SPEC,
  SHAFT_SPEC,
  APPLIANCE_COLUMN_SPEC,
  WASHER_SPEC,
  HOOD_SPEC,
  RAILING_SPEC,
  STAIR_SPEC,
  SHOWER_BOX_SPEC,
  TABLE_SPEC,
  RUG_SPEC,
];

/** @type {Record<string, ElementTypeSpec>} */
const SPECS_BY_TYPE_ID = {};

for (const spec of ELEMENT_TYPE_SPECS) {
  SPECS_BY_TYPE_ID[spec.typeId] = spec;
}

/**
 * Monta um GuideStep-shaped a partir de um dim + instância n. Nunca inclui
 * `module` nem `image` (resoluções 32/33 do brief F2 — quem adiciona essas
 * chaves é guide.js/profiles.js, depois de ligar este catálogo).
 * @param {ElementTypeSpec} typeSpec
 * @param {ElementDimSpec} dim
 * @param {number} n
 * @param {string} id
 * @returns {import('./guide.js').GuideStep}
 */
function buildDimStep(typeSpec, dim, n, id) {
  /** @type {import('./guide.js').GuideStep} */
  const step = {
    id,
    section: dim.sectionOverride || typeSpec.defaultSection || '',
    kind: dim.kind,
    title: dim.title(n),
    why: dim.why(n),
    how: dim.how(n),
    toolTip: dim.toolTip(n),
    unit: dim.kind === 'measure' ? 'mm' : null,
    required: dim.required(n),
  };
  if (dim.defaultFace) step.defaultFace = dim.defaultFace;
  return step;
}

/**
 * Gera as etapas (GuideStep-shaped) de um dos 13 tipos canônicos.
 * @param {string} typeId
 * @returns {import('./guide.js').GuideStep[]}
 */
export function buildStepsForType(typeId) {
  const spec = SPECS_BY_TYPE_ID[typeId];
  if (!spec) return [];

  /** @type {import('./guide.js').GuideStep[]} */
  const out = [];
  for (const fixed of spec.fixedSteps) {
    if (fixed.position === 'before')
      out.push(/** @type {import('./guide.js').GuideStep} */ ({ ...fixed.step }));
  }

  if (spec.components.length > 1) {
    // Multi-componente (só mep hoje): intercala outlet_N / switch_N por instância.
    const maxInstances = Math.max(...spec.components.map((c) => c.maxInstances));
    for (let n = 1; n <= maxInstances; n++) {
      for (const component of spec.components) {
        if (n > component.maxInstances) continue;
        for (const dim of component.dims) {
          out.push(buildDimStep(spec, dim, n, `${component.componentId}_${n}_${dim.dimKey}`));
        }
      }
    }
  } else {
    const component = spec.components[0];
    for (let n = 1; n <= component.maxInstances; n++) {
      for (const dim of component.dims) {
        out.push(buildDimStep(spec, dim, n, `${component.componentId}_${n}_${dim.dimKey}`));
      }
    }
  }

  for (const fixed of spec.fixedSteps) {
    if (fixed.position === 'after')
      out.push(/** @type {import('./guide.js').GuideStep} */ ({ ...fixed.step }));
  }

  return out;
}

/**
 * Variante de buildStepsForType() para consumidores que precisam de um
 * namespace de id próprio (Modo Profissional: `pro_<typeId>_<order>_<dimKey>`
 * em vez de `<componentId>_<n>_<dimKey>`) e/ou querem excluir dims
 * específicos (ex.: a dimensão de posicionamento antiga de uma porta,
 * substituída pelo deslocamento na parede-anfitriã). Só cobre tipos de
 * componente único (todo tipo hoje exceto mep) — `n` alimenta os geradores
 * de texto (title(n)/why(n)/…) tal qual buildStepsForType() já faz.
 * @param {string} typeId
 * @param {number} n
 * @param {(dimKey: string) => string} idFor
 * @param {{ excludeDimKeys?: string[] }} [opts]
 * @returns {{ dimKey: string, step: GuideStepLike }[]}
 */
export function buildDimStepsForInstance(typeId, n, idFor, opts = {}) {
  const spec = SPECS_BY_TYPE_ID[typeId];
  const component = spec?.components?.[0];
  if (!spec || !component) return [];
  const exclude = new Set(opts.excludeDimKeys || []);
  const out = [];
  for (const dim of component.dims) {
    if (exclude.has(dim.dimKey)) continue;
    out.push({ dimKey: dim.dimKey, step: buildDimStep(spec, dim, n, idFor(dim.dimKey)) });
  }
  return out;
}

/**
 * Concatenação de buildStepsForType() para os 13 tipos, na ordem canônica
 * (não é a ordem usada em guide.js's GUIDE_STEPS — ver brief F2 resolução 31).
 * @returns {import('./guide.js').GuideStep[]}
 */
function buildAllElementSteps() {
  /** @type {import('./guide.js').GuideStep[]} */
  const out = [];
  for (const spec of ELEMENT_TYPE_SPECS) {
    out.push(...buildStepsForType(spec.typeId));
  }
  return out;
}

/**
 * Papéis dimensionais (dimensions.js MEASURE_ROLES) de todo dim "measure"
 * gerado pelos 13 tipos. Pula dims "note" (ex.: curtain_N_notes) e fixedSteps.
 * @returns {Record<string, { role: string, label: string, axis: 'X'|'Y'|'Z'|null, fromNPA: boolean, group?: string }>}
 */
export function buildMeasureRoles() {
  /** @type {Record<string, { role: string, label: string, axis: 'X'|'Y'|'Z'|null, fromNPA: boolean, group?: string }>} */
  const roles = {};
  for (const spec of ELEMENT_TYPE_SPECS) {
    for (const component of spec.components) {
      for (let n = 1; n <= component.maxInstances; n++) {
        for (const dim of component.dims) {
          if (dim.kind !== 'measure') continue;
          const id = `${component.componentId}_${n}_${dim.dimKey}`;
          /** @type {{ role: string, label: string, axis: 'X'|'Y'|'Z'|null, fromNPA: boolean, group?: string }} */
          const entry = {
            role: dim.measureRole || '',
            label: dim.measureLabel ? dim.measureLabel(n) : id,
            axis: dim.measureAxis ?? null,
            fromNPA: Boolean(dim.measureFromNPA),
          };
          const group = dim.measureRoleGroup ? dim.measureRoleGroup(n) : undefined;
          if (group !== undefined) entry.group = group;
          roles[id] = entry;
        }
      }
    }
  }
  return roles;
}

/**
 * COUNTABLE_KINDS (profiles.js) para os 14 componentes dos 13 tipos.
 * idPattern é derivado de componentId (id prefix), não de countKey — ver
 * resolução 9 do brief F2 (ex.: floor_pair usa idPattern ^floor_level_(\d+)_).
 * @returns {Record<string, { max: number, idPattern: RegExp, label: (n: number) => string }>}
 */
export function buildCountableKinds() {
  /** @type {Record<string, { max: number, idPattern: RegExp, label: (n: number) => string }>} */
  const kinds = {};
  for (const spec of ELEMENT_TYPE_SPECS) {
    for (const component of spec.components) {
      kinds[component.countKey] = {
        max: component.maxInstances,
        idPattern: new RegExp(`^${component.componentId}_(\\d+)_`),
        label: component.countLabel,
      };
    }
  }
  return kinds;
}

/**
 * Mapa id de etapa → caminho do SVG (guideImages.js's GUIDE_STEP_IMAGES),
 * para todo id gerado pelos 13 tipos (dims "measure"/"note" via
 * ElementDimSpec.image, e fixedSteps via FixedStepSpec.image — o `image` de
 * FixedStepSpec é irmão de `step`, nunca lido de dentro de `step`, então
 * nunca aparece no GuideStep bruto devolvido por buildStepsForType()).
 * Entradas sem `image` definido no spec são simplesmente omitidas — quem
 * chama decide o fallback (guideImages.js's getStepImage usa `|| null`).
 * @returns {Record<string, string>}
 */
export function buildImageMap() {
  /** @type {Record<string, string>} */
  const map = {};
  for (const spec of ELEMENT_TYPE_SPECS) {
    for (const fixed of spec.fixedSteps) {
      if (fixed.image) map[fixed.step.id] = fixed.image;
    }
    for (const component of spec.components) {
      for (let n = 1; n <= component.maxInstances; n++) {
        for (const dim of component.dims) {
          if (dim.image) map[`${component.componentId}_${n}_${dim.dimKey}`] = dim.image;
        }
      }
    }
  }
  return map;
}

/**
 * Lista ordenada { prefix, moduleId } — uma por componente (14 entradas, na
 * ordem canônica de ELEMENT_TYPE_SPECS). prefix é sempre componentId + "_"
 * (ex.: "outlet_", "floor_level_"). Usada por profiles.js's
 * inferModuleFromId como primeira tentativa (prefix match), antes do
 * fallback hardcoded para ids fora do sistema de catálogo de elementos
 * (wall_, width_, custom_, ceiling_ genérico, tile_note, water_point_note,
 * prefixos alternativos "mortos" countertop_/tank_, etc.).
 * @returns {{ prefix: string, moduleId: string }[]}
 */
export function buildModuleIdPrefixes() {
  const out = [];
  for (const spec of ELEMENT_TYPE_SPECS) {
    for (const component of spec.components) {
      out.push({ prefix: `${component.componentId}_`, moduleId: spec.moduleId });
    }
  }
  return out;
}

/**
 * ELEMENT_TO_MODULE (aiScope.js) para os 14 componentes dos 13 tipos — mep
 * contribui 2 chaves ("outlet"/"switch"), nunca uma chave "mep" combinada.
 * @returns {Record<string, string>}
 */
export function buildAiElementToModule() {
  /** @type {Record<string, string>} */
  const out = {};
  for (const spec of ELEMENT_TYPE_SPECS) {
    if (spec.typeId === 'mep') {
      for (const component of spec.components) {
        out[component.countKey] = spec.moduleId;
      }
      continue;
    }
    const key = spec.aiElementKey || spec.typeId;
    out[key] = spec.moduleId;
  }
  return out;
}

/**
 * ELEMENT_TO_QTY (aiScope.js) — mesmas chaves de buildAiElementToModule(),
 * exceto tipos com excludeFromAiQty (só baseboard hoje).
 * @returns {Record<string, string>}
 */
export function buildAiElementToQty() {
  /** @type {Record<string, string>} */
  const out = {};
  for (const spec of ELEMENT_TYPE_SPECS) {
    if (spec.typeId === 'mep') {
      for (const component of spec.components) {
        out[component.countKey] = component.countKey;
      }
      continue;
    }
    if (spec.excludeFromAiQty) continue;
    const key = spec.aiElementKey || spec.typeId;
    out[key] = spec.components[0].countKey;
  }
  return out;
}

/**
 * Lookup estreito: defaultFace literal do dim que gerou `measureId`, ou
 * undefined se o id não vem de nenhum dos 13 tipos, ou se o dim não declara
 * defaultFace. NÃO decide se Int/Ext "se aplica" ao id — isso continua sendo
 * responsabilidade exclusiva de intExt.js (ver resolução 24 do brief F2).
 * @type {Map<string, 'int'|'ext'>}
 */
const DEFAULT_FACE_BY_ID = new Map();

for (const step of buildAllElementSteps()) {
  if (step.defaultFace) DEFAULT_FACE_BY_ID.set(step.id, step.defaultFace);
}

/**
 * @param {string} measureId
 * @returns {'int'|'ext'|undefined}
 */
export function defaultFaceForMeasure(measureId) {
  return DEFAULT_FACE_BY_ID.get(measureId);
}

/** Registro interno (uso em testes deste módulo) — não é API pública dos consumidores. */
export { ELEMENT_TYPE_SPECS };
