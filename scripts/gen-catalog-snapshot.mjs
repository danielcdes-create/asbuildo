/**
 * Gera o snapshot congelado do catálogo pré-refactor (F2 — elementCatalog.js).
 * Dump da GUIDE_STEPS bruta, MEASURE_ROLES, COUNTABLE_KINDS (serializado) e
 * inferModuleFromId por id — a rede de segurança para a extração
 * byte-a-byte descrita em docs/arquivo/PLANO-EVOLUCAO-PLANEJAMENTO.md (F2).
 *
 * Uso único: gerar test/fixtures/guide-catalog.snapshot.json a partir do
 * código ATUAL (antes do refactor). Depois de gerado, o fixture fica
 * CONGELADO — não rode este script de novo salvo instrução explícita para
 * regenerar a partir de um catálogo que mudou de propósito (não para
 * "consertar" uma falha do refactor).
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { GUIDE_STEPS } from '../js/domain/guide.js';
import { MEASURE_ROLES } from '../js/domain/dimensions.js';
import { COUNTABLE_KINDS, inferModuleFromId } from '../js/domain/profiles.js';

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'test', 'fixtures');
mkdirSync(outDir, { recursive: true });
const outFile = join(outDir, 'guide-catalog.snapshot.json');

// (a) GUIDE_STEPS bruta, sem filtro de escopo, cada campo tal como está.
const guideSteps = GUIDE_STEPS.map((s) => ({ ...s }));

// (b) MEASURE_ROLES completo.
const measureRoles = { ...MEASURE_ROLES };

// (c) COUNTABLE_KINDS serializado: idPattern -> .source, label -> amostras.
const countableKinds = {};
for (const [kind, def] of Object.entries(COUNTABLE_KINDS)) {
  countableKinds[kind] = {
    max: def.max,
    idPatternSource: def.idPattern.source,
    label1: def.label(1),
    label2: def.label(2),
  };
}

// (d) inferModuleFromId por id do catálogo bruto.
const moduleByStepId = {};
for (const s of GUIDE_STEPS) {
  moduleByStepId[s.id] = inferModuleFromId(s.id);
}

const snapshot = { guideSteps, measureRoles, countableKinds, moduleByStepId };

writeFileSync(outFile, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
console.log(`Snapshot escrito em ${outFile}`);
console.log(`  guideSteps: ${guideSteps.length}`);
console.log(`  measureRoles: ${Object.keys(measureRoles).length}`);
console.log(`  countableKinds: ${Object.keys(countableKinds).length}`);
console.log(`  moduleByStepId: ${Object.keys(moduleByStepId).length}`);
