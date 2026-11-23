/**
 * Mega auditoria exaustiva Asbuildo — exit 1 se houver FAIL crítico.
 */
import { GUIDE_STEPS, getMeasureSteps } from '../js/domain/guide.js';
import {
  createSurveyScope,
  isStepActive,
  STEP_MODULES,
  parseCountableStep,
  MODULE_IDS,
  PROFILES,
  COUNTABLE_KINDS,
  MODULE_DEFS,
} from '../js/domain/profiles.js';
import { faceAppliesToMeasure } from '../js/domain/intExt.js';
import { MEASURE_ROLES, ELEMENT_GROUPS } from '../js/domain/dimensions.js';
import { MEASURE_ID_ALIASES, resolveCanonicalMeasureId } from '../js/domain/measureIds.js';
import { getStepImage } from '../js/domain/guideImages.js';
import { STORAGE_KEY, serializeSessionFile, parseSessionFile } from '../js/domain/sessionFile.js';
import { readAppWiringSource } from '../test/helpers/appWiringSource.js';
import {
  LIBRARY_KEY,
  saveSessionToLibrary,
  renameLibraryEntry,
  loadLibrary,
  loadSessionById,
  bootstrapLibrary,
  deleteSessionFromLibrary,
  setActiveSessionId,
} from '../js/domain/sessionLibrary.js';
import { compressPhotoDataUrlPure } from '../js/domain/photo.js';
import {
  createSession,
  recordTripleMeasure,
  markMeasureAbsent,
  runSessionAudit,
  setBasicDescription,
  setWidePhoto,
  hydrateSession,
} from '../js/domain/session.js';
import { exportHumanReport, exportCadBimJson } from '../js/domain/export.js';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runRecoveryContractChecks } from './recovery-contracts.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SAFE_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const F = [];
const fail = (s) => F.push({ sev: 'FAIL', s });
const warn = (s) => F.push({ sev: 'WARN', s });
const info = (s) => F.push({ sev: 'INFO', s });

function mock() {
  const m = {};
  return {
    getItem: (k) => (k in m ? m[k] : null),
    setItem: (k, v) => {
      m[k] = String(v);
    },
    removeItem: (k) => {
      delete m[k];
    },
    key: (i) => Object.keys(m)[i] ?? null,
    get length() {
      return Object.keys(m).length;
    },
  };
}

// —— 1. Catálogo ——
const seen = new Set();
for (const s of GUIDE_STEPS) {
  if (seen.has(s.id)) fail(`dup step ${s.id}`);
  seen.add(s.id);
  if (!STEP_MODULES[s.id]) fail(`no STEP_MODULES ${s.id}`);
  const img = getStepImage(s.id);
  if (!img) fail(`no image map ${s.id}`);
  else if (!existsSync(join(root, img))) fail(`missing image file ${img}`);
}
const measures = GUIDE_STEPS.filter((s) => s.kind === 'measure');
info(`catalog steps=${GUIDE_STEPS.length} measures=${measures.length}`);

// —— 2. Face / roles ——
let missingFace = 0;
let missingRole = 0;
for (const s of measures) {
  const applies = faceAppliesToMeasure(s.id);
  if (applies && !s.defaultFace) {
    missingFace++;
    warn(`missing defaultFace ${s.id}`);
  }
  if (!applies && s.defaultFace) warn(`defaultFace on non-face step ${s.id}`);
  if (!MEASURE_ROLES[s.id]) {
    missingRole++;
    warn(`no MEASURE_ROLE ${s.id}`);
  }
}
info(`face gaps defaultFace=${missingFace} roles=${missingRole}`);

// —— 3. parse wall vs plumb ——
if (parseCountableStep('wall_plumb_1_delta_x')?.kind !== 'wall_plumb') {
  fail('wall_plumb parse broken');
}
if (parseCountableStep('wall_1_length')?.kind !== 'wall') fail('wall parse broken');

// —— 4. Perfis ——
for (const [pid, p] of Object.entries(PROFILES)) {
  for (const m of p.modules) {
    if (!MODULE_IDS.includes(m)) fail(`${pid} bad module ${m}`);
  }
  if (getMeasureSteps(createSurveyScope(pid)).length < 5) fail(`${pid} too few measures`);
}
const g = createSurveyScope('generic');
if (g.quantities.wall !== 4) fail('wall default not 4');
if (isStepActive('fridge_1_width', g)) fail('generic has fridge');
if (!isStepActive('floor_level_1_h1', g)) fail('generic missing floor');
if (!isStepActive('wall_plumb_1_delta_x', g)) fail('generic missing plumb');
if (isStepActive('wall_5_length', g)) fail('wall 5 active with qty 4');

// —— 5. Aliases ——
const mids = new Set(measures.map((s) => s.id));
for (const [o, n] of Object.entries(MEASURE_ID_ALIASES)) {
  if (resolveCanonicalMeasureId(o) !== n) fail(`resolve ${o}`);
  if (!mids.has(n) && !MEASURE_ROLES[n]) warn(`alias target obscure ${o}->${n}`);
}

// —— 6. ELEMENT_GROUPS ——
for (const [k, eg] of Object.entries(ELEMENT_GROUPS)) {
  for (const dim of ['width', 'depth', 'height', 'length']) {
    if (eg[dim] && !mids.has(eg[dim])) fail(`group ${k} bad ${eg[dim]}`);
  }
}

// —— 7. MODULE countKeys ——
for (const d of Object.values(MODULE_DEFS)) {
  const keys = d.countKeys || (d.countKey ? [d.countKey] : []);
  for (const k of keys) {
    if (!COUNTABLE_KINDS[k]) fail(`countKey unknown ${d.id}.${k}`);
  }
}

// —— 8. Library rename durable ——
{
  const store = mock();
  let s = setBasicDescription(createSession(), 'Desc original');
  s = recordTripleMeasure(s, 'wall_1_length', 3000, 3000, 3000).session;
  saveSessionToLibrary(s, store);
  renameLibraryEntry(s.id, 'Apelido X', store);
  s = recordTripleMeasure(s, 'wall_1_length', 3010, 3010, 3010).session;
  saveSessionToLibrary(s, store);
  const t = loadLibrary(store).entries.find((e) => e.id === s.id)?.title;
  if (t !== 'Apelido X') fail(`rename not durable: ${t}`);
  const body = loadSessionById(s.id, store);
  if (body.measures.wall_1_length.asBuiltMm !== 3010) fail('body lost measure after rename save');
}

// —— 9. Multi session isolate ——
{
  const store = mock();
  let a = setBasicDescription(createSession(), 'A');
  a = recordTripleMeasure(a, 'diagonal_1', 4000, 4000, 4000).session;
  saveSessionToLibrary(a, store);
  const b = setBasicDescription(createSession(), 'B');
  saveSessionToLibrary(b, store);
  if (loadLibrary(store).entries.length !== 2) fail('not 2 entries');
  if (!loadSessionById(a.id, store)?.measures.diagonal_1) fail('A wiped by B');
  deleteSessionFromLibrary(b.id, store);
  if (loadSessionById(b.id, store)) fail('B not deleted');
  setActiveSessionId(a.id, store);
  if (loadLibrary(store).activeId !== a.id) fail('active not A');
}

// —— 10. Legacy migrate ——
{
  const store = mock();
  const sess = mock();
  const s = setBasicDescription(createSession(), 'Legado');
  store.setItem(STORAGE_KEY, JSON.stringify(s));
  const boot = bootstrapLibrary({ local: store, session: sess });
  if (!boot.migrated && !boot.session) fail('legacy bootstrap empty');
  if (boot.session && boot.session.basicDescription !== 'Legado') {
    fail(`legacy bootstrap lost basicDescription: ${boot.session.basicDescription}`);
  }
  if (!store.getItem(LIBRARY_KEY) && boot.session) warn('no library key after boot with session');
}

// —— 11. N/A face + numbers ——
{
  let s2 = markMeasureAbsent(createSession(), 'door_1_width', 'n/a');
  s2 = {
    ...s2,
    measures: {
      ...s2.measures,
      door_1_width: { ...s2.measures.door_1_width, face: 'ext', asBuiltMm: 1 },
    },
  };
  const a = runSessionAudit(s2);
  if (a.session.measures.door_1_width.face != null) fail('N/A still has face');
  if (a.session.measures.door_1_width.asBuiltMm != null) fail('N/A still has number');
}

// —— 12. Hydrate alias ——
{
  const h = hydrateSession({
    id: 'h',
    stage: 'intake',
    measures: { wall_A_length: { id: 'wall_A_length', asBuiltMm: 1, status: 'ok', minMm: 1 } },
    surveyScope: { profileId: 'generic' },
  });
  if (!h.measures.wall_1_length) fail('hydrate no wall_1');
  if (h.measures.wall_A_length) fail('hydrate kept wall_A');
}

// —— 13. Photo pure ——
{
  const bytes = Buffer.alloc(150000);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes);
  const huge = `data:image/png;base64,${bytes.toString('base64')}`;
  const ph = compressPhotoDataUrlPure(huge, { maxChars: 50000 });
  if (ph.ok || ph.dataUrl) fail('photo pure must reject when safe compression is unavailable');
  const bad = compressPhotoDataUrlPure('nope');
  if (bad.ok !== false) fail('photo pure should reject non-image');
}

// —— 14. Export scope ——
{
  let s3 = createSession({ profileId: 'generic' });
  s3 = setBasicDescription(s3, 'exp');
  s3 = setWidePhoto(s3, SAFE_PNG_DATA_URL);
  s3 = recordTripleMeasure(s3, 'wall_1_length', 2000, 2000, 2000).session;
  const steps = getMeasureSteps(s3.surveyScope);
  const human = exportHumanReport(s3, steps);
  if (/fridge_1_width/.test(human)) fail('export lists fridge on generic');
  if (!/Parede 1|comprimento/i.test(human)) fail('export missing wall');
  if (/\[wall_1_length\]/.test(human)) fail('human report leaked raw id');
  if (!/ANTI-HORÁR|anti-horár|Int|Lint|convenção|Convenção/i.test(human)) {
    warn('export missing convention/face language');
  }
  const json = exportCadBimJson(s3, steps);
  if (!json.measures?.wall_1_length) fail('json missing wall');
  if (!json.survey_scope) fail('json no survey_scope');
  if (!Array.isArray(json.floor_level_pairs)) fail('json no floor_level_pairs');
  if (!Array.isArray(json.wall_plumbs)) fail('json no wall_plumbs');
}

// —— 15. Session file roundtrip ——
{
  let s = createSession();
  s = setBasicDescription(s, 'Roundtrip');
  s = recordTripleMeasure(s, 'door_1_width', 800, 800, 800, '', undefined, { face: 'int' }).session;
  const text = serializeSessionFile(s);
  const p = parseSessionFile(text);
  if (!p.ok) fail('parse session file');
  else {
    if (p.session.measures.door_1_width.asBuiltMm !== 800) fail('roundtrip measure');
    if (p.session.measures.door_1_width.face !== 'int') fail('roundtrip face');
  }
}

// —— 16. App / HTML wiring (D-P6: shell + views) ——
const app = readAppWiringSource(root);
const uiShell = [
  app,
  readFileSync(join(root, 'js/ui/intakeView.js'), 'utf8'),
  readFileSync(join(root, 'js/ui/guideView.js'), 'utf8'),
  readFileSync(join(root, 'js/ui/reviewView.js'), 'utf8'),
].join('\n');
const html = readFileSync(join(root, 'index.html'), 'utf8');
const readme = readFileSync(join(root, 'README.md'), 'utf8');
for (const needle of [
  'saveSessionToLibrary',
  'bootstrapLibrary',
  'readAndCompressImageFile',
  'escapeHtml',
  'e?.face',
  'createLaserAdapter',
]) {
  if (!uiShell.includes(needle)) fail(`app/ui missing ${needle}`);
}
if (
  !app.includes('renderIntakeStage') ||
  !app.includes('renderGuideStage') ||
  !app.includes('renderReviewStage')
) {
  fail('D-P6 stage views not wired in app.js');
}
if (!html.includes('id="library-list"')) fail('html no library-list');
if (!html.includes('btn-new-environment')) fail('html no new env btn');
if (!html.includes('btn-laser-reading')) fail('html no laser button');
const serverSrc = readFileSync(join(root, 'scripts/dev-server.mjs'), 'utf8');
if (!serverSrc.includes('/api/tuya-ble/credentials'))
  fail('dev-server missing tuya credentials route');
if (!/otimizada|comprimida|redimension/i.test(html + readme)) {
  fail('docs/ui missing photo optimization copy');
}
if (!/Biblioteca|library/i.test(html + readme)) fail('docs/ui missing library copy');
if (!/escapeHtml\(sl\.directionNote/.test(app) || !/escapeHtml\(sl\.point1Label/.test(app)) {
  fail('slope table user fields not escaped');
}

// library item titles escaped
if (!/escapeHtml\(e\.title\)/.test(app)) fail('library title not escaped');

// —— 17. innerHTML without escape near user notes in final-box — notes use escapeHtml
if (!/escapeHtml\(entry\.notes\)/.test(uiShell)) warn('entry.notes escape check weak');

// report
for (const result of await runRecoveryContractChecks()) {
  if (!result.ok) fail(`recovery ${result.name}: ${result.detail}`);
}
const fails = F.filter((x) => x.sev === 'FAIL');
const warns = F.filter((x) => x.sev === 'WARN');
const infos = F.filter((x) => x.sev === 'INFO');
for (const x of F) console.log(`${x.sev}: ${x.s}`);
console.log('---');
console.log(`TOTAL FAIL=${fails.length} WARN=${warns.length} INFO=${infos.length}`);
if (fails.length) process.exit(1);
console.log('MEGA AUDIT OK');
