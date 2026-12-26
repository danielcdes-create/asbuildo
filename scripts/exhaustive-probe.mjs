/**
 * Probe de integridade pós-auditoria (domain + wiring).
 * node scripts/exhaustive-probe.mjs
 */
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runRecoveryContractChecks } from './recovery-contracts.mjs';
import { readAppWiringSource } from '../test/helpers/appWiringSource.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);

const results = [];
function check(name, cond, detail = '') {
  results.push({ name, ok: Boolean(cond), detail: cond ? 'ok' : detail || 'fail' });
}

const domain = readdirSync('js/domain').filter((f) => f.endsWith('.js'));
const ui = readdirSync('js/ui').filter((f) => f.endsWith('.js'));

function jsFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = posix.join(dir, entry.name);
    return entry.isDirectory() ? jsFiles(file) : entry.name.endsWith('.js') ? [file] : [];
  });
}

// O grafo estático inclui imports e re-exports entre as camadas.
{
  const modules = new Set(['js/app.js', ...['js/domain', 'js/ui', 'js/app'].flatMap(jsFiles)]);
  /** @type {Record<string, string[]>} */
  const edges = {};
  for (const file of modules) {
    const raw = readFileSync(file, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '');
    const deps = new Set();
    const importRe = /\b(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"](\.{1,2}\/[^'"]+\.js)['"]/g;
    let m;
    while ((m = importRe.exec(raw)) !== null) {
      const target = posix.join(posix.dirname(file), m[1]);
      if (modules.has(target)) deps.add(target);
    }
    edges[file] = [...deps].sort();
  }
  /** @type {Record<string, number>} */
  const idx = {};
  /** @type {Record<string, number>} */
  const low = {};
  /** @type {string[]} */
  const stack = [];
  const onStack = new Set();
  /** @type {string[][]} */
  const cycles = [];
  let counter = 0;
  const dfs = (/** @type {string} */ v) => {
    idx[v] = low[v] = counter++;
    stack.push(v);
    onStack.add(v);
    for (const w of edges[v] || []) {
      if (idx[w] === undefined) {
        dfs(w);
        low[v] = Math.min(low[v], low[w]);
      } else if (onStack.has(w)) {
        low[v] = Math.min(low[v], idx[w]);
      }
    }
    if (low[v] === idx[v]) {
      const comp = [];
      while (true) {
        const w = /** @type {string} */ (stack.pop());
        onStack.delete(w);
        comp.push(w);
        if (w === v) break;
      }
      if (comp.length > 1 || (edges[v] || []).includes(v)) {
        cycles.push(comp.sort());
      }
    }
  };
  for (const file of modules) {
    if (idx[file] === undefined) dfs(file);
  }
  check(
    'js/app + js/domain + js/ui acyclic DAG (0 circular SCCs)',
    cycles.length === 0,
    cycles.map((c) => c.join(' <-> ')).join(' | ')
  );
}
const importFail = [];
for (const f of [...domain.map((d) => `../js/domain/${d}`), ...ui.map((u) => `../js/ui/${u}`)]) {
  try {
    await import(f);
  } catch (e) {
    importFail.push(`${f}: ${e instanceof Error ? e.message : e}`);
  }
}
check('import all domain+ui', importFail.length === 0, importFail.join('; '));

const app = readAppWiringSource(root);
check('D-P6 intake', app.includes('renderIntakeStage'));
check('D-P6 guide', app.includes('renderGuideStage'));
check('D-P6 review', app.includes('renderReviewStage'));
check('no local wireInfoTips fn', !app.includes('function wireInfoTips'));
check('fillDescription wiring', app.includes('fillDescription'));
check('formatWorkUnitInput import', app.includes('formatWorkUnitInput'));

const html = readFileSync('index.html', 'utf8');
for (const id of [
  'description',
  'btn-ai-pipeline',
  'module-checks',
  'library-list',
  'perimeter-panel',
  'room-box-review',
  'glossary-guide',
  'suggest-l-panel',
  'floor-pair-preview',
  'import-mode-intake',
  'import-mode-review',
  'storage-quota-banner',
  'btn-laser-reading',
]) {
  check(`html#${id}`, html.includes(`id="${id}"`));
}
check('createLaserAdapter wired', app.includes('createLaserAdapter'));
check(
  'tuya credentials route',
  readFileSync('scripts/dev-server.mjs', 'utf8').includes('/api/tuya-ble/credentials') &&
    readFileSync('asbuildo-server/src/routes/mod.rs', 'utf8').includes(
      '/api/sync/tuya-ble-credentials'
    )
);

for (const a of ['floor_level.svg', 'wall_plumb.svg', 'curtain.svg', 'baseboard_height.svg']) {
  check(`svg ${a}`, existsSync(join('assets/guide', a)));
}

const {
  createSession,
  recordTripleMeasure,
  setBasicDescription,
  setWidePhoto,
  setSurveyModule,
  setSurveyQuantity,
  addWidePhoto,
  removeWidePhoto,
} = await import('../js/domain/session.js');
const { finalizeTriple } = await import('../js/domain/consensus.js');
const { mergeSessionBodies } = await import('../js/domain/sessionMerge.js');
const { leanMirrorSession } = await import('../js/domain/sessionLibrary.js');
const { applyAnalysisToSession, descriptionFromAnalysis } = await import('../js/domain/aiScope.js');
const { COUNTABLE_KINDS, MODULE_DEFS, isStepActive } = await import('../js/domain/profiles.js');
const { suggestHorizontalLFromWalls, formatRoomBox, previewFloorPairLevelness } =
  await import('../js/domain/geometryHints.js');
const { analyzePerimeterClosure } = await import('../js/domain/perimeter.js');
const { formatWorkUnitInput, parseUserLinear } = await import('../js/domain/units.js');
const { getStepImage } = await import('../js/domain/guideImages.js');
const { resolveCanonicalMeasureId } = await import('../js/domain/measureIds.js');
const { GUIDE_STEPS } = await import('../js/domain/guide.js');

const FAKE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const t = finalizeTriple(1000, 1000, 1000, 5);
check('finalizeTriple', t.ok && t.asBuiltMm === 1000, JSON.stringify(t));

let s = createSession({ profileId: 'kitchen_service' });
s = setBasicDescription(s, '');
s = setWidePhoto(s, FAKE);
for (const [id, v] of [
  ['wall_1_length', 4000],
  ['wall_2_length', 3000],
  ['wall_3_length', 4000],
  ['wall_4_length', 3000],
]) {
  s = recordTripleMeasure(s, id, v, v, v).session;
}
check('perimeter', analyzePerimeterClosure(s, { toleranceMm: 10 }).ok);
check('suggestL', suggestHorizontalLFromWalls(s).primaryMm === 4000);
check('roomBox', formatRoomBox(s, { roomDimOrder: 'CL' }).ok);
check('workUnit cm', formatWorkUnitInput(4000, { unit: 'cm' }) === '400');
check('parse cm', parseUserLinear('400', { defaultUnit: 'cm' }).mm === 4000);

check(
  'bb countable',
  Boolean(COUNTABLE_KINDS.baseboard) && MODULE_DEFS.baseboard.countKey === 'baseboard'
);
check(
  'bb steps',
  GUIDE_STEPS.some((x) => x.id === 'baseboard_1_height') &&
    GUIDE_STEPS.some((x) => x.id === 'baseboard_intro')
);
check('bb alias', resolveCanonicalMeasureId('baseboard_height') === 'baseboard_1_height');
s = setSurveyModule(s, 'baseboard', true);
s = setSurveyQuantity(s, 'baseboard', 2);
check(
  'bb qty2 active',
  isStepActive('baseboard_2_height', s.surveyScope) &&
    !isStepActive('baseboard_3_height', s.surveyScope)
);

s = recordTripleMeasure(s, 'floor_level_1_h1', 0, 0, 0).session;
s = recordTripleMeasure(s, 'floor_level_1_h2', 10, 10, 10).session;
s = recordTripleMeasure(s, 'floor_level_1_L', 2000, 2000, 2000).session;
check('floor preview', previewFloorPairLevelness(s, 1).complete);

let a = createSession();
a = recordTripleMeasure(a, 'wall_1_length', 5000, 5000, 5000).session;
let b = { ...createSession(), id: a.id };
b = recordTripleMeasure(b, 'wall_2_length', 2000, 2000, 2000).session;
const m = mergeSessionBodies(a, b, { preferOnTie: 'other', preferStage: 'base' });
check('merge union', Boolean(m.session.measures.wall_1_length && m.session.measures.wall_2_length));
check(
  'preferStage',
  mergeSessionBodies({ ...a, stage: 'intake' }, { ...a, stage: 'review' }, { preferStage: 'base' })
    .session.stage === 'intake'
);

let ph = addWidePhoto(createSession(), { dataUrl: FAKE }).session;
ph = removeWidePhoto(ph, ph.widePhotos[0].id);
check('photo remove', (ph.widePhotos || []).length === 0);
check('lean no image', !JSON.stringify(leanMirrorSession(s)).includes('data:image'));

const analysis = {
  summary: 'Cozinha com pia e 1 porta.',
  confidence: 0.8,
  elements: {
    door: { present: true, count: 1 },
    wall: { present: true, count: 4 },
    width: { present: true, count: 1 },
  },
  omitModules: [],
};
const filled = applyAnalysisToSession(createSession(), analysis);
check(
  'AI fill desc empty',
  filled.descriptionFilled && /Cozinha/.test(filled.session.basicDescription)
);
const kept = applyAnalysisToSession(setBasicDescription(createSession(), 'manual'), analysis);
check('AI keep user desc', !kept.descriptionFilled && kept.session.basicDescription === 'manual');
check('descFromAnalysis', descriptionFromAnalysis(analysis).includes('Cozinha'));

check('img floor', getStepImage('floor_level_intro')?.includes('floor_level'));
check('img plumb', getStepImage('wall_plumb_intro')?.includes('wall_plumb'));
check('img curtain', getStepImage('curtain_intro')?.includes('curtain'));

const rootAppSize = statSync('js/app.js').size;
const shellSize = existsSync('js/app/shell/domShell.js')
  ? statSync('js/app/shell/domShell.js').size
  : 0;
const wiringSize = app.length;
check('app composition root slim', rootAppSize > 500 && rootAppSize < 40000, String(rootAppSize));
check(
  'app wiring size sane',
  wiringSize > 20000 && wiringSize < 1250000 && shellSize > 10000,
  `wiring=${wiringSize};shell=${shellSize}`
);
// XSS: user notes escaped in final-box
check('XSS notes escape', app.includes('escapeHtml(entry.notes)'));
check('XSS formatTripleStats', app.includes('escapeHtml(formatTripleStats'));
check('XSS library title', app.includes('escapeHtml(e.title)'));

// guideView uses renderGuideStep callback not globalThis
const guide = readFileSync('js/ui/guideView.js', 'utf8');
check('guide nav callback', guide.includes('ctx.renderGuideStep'));
check('no globalThis guide nav', !guide.includes('__asbuildoRenderGuideStep'));

// suggest-L uses work unit
check('suggest L formatWorkUnit', guide.includes('formatWorkUnitInput'));
const review = readFileSync('js/ui/reviewView.js', 'utf8');
check('slope L formatWorkUnit', review.includes('formatWorkUnitInput'));

for (const result of await runRecoveryContractChecks())
  check(`recovery ${result.name}`, result.ok, result.detail);
const failed = results.filter((r) => !r.ok);
console.log(
  JSON.stringify(
    {
      total: results.length,
      pass: results.filter((r) => r.ok).length,
      fail: failed.length,
      failed,
      domainCount: domain.length,
      uiCount: ui.length,
      guideSteps: GUIDE_STEPS.length,
      appBytes: rootAppSize,
      wiringBytes: wiringSize,
      shellBytes: shellSize,
    },
    null,
    2
  )
);
process.exit(failed.length ? 1 : 0);
