import { createLaserAcquisitionController } from '../js/app/controllers/laserAcquisitionController.js';
/**
 * Revisão estrutural final pós-mudanças.
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runRecoveryContractChecks } from './recovery-contracts.mjs';
import { GUIDE_STEPS, getMeasureSteps } from '../js/domain/guide.js';
import {
  createSurveyScope,
  setQuantity,
  isStepActive,
  STEP_MODULES,
  ceilingCornerCount,
  wallQuantity,
} from '../js/domain/profiles.js';
import {
  saveSessionToLibrary,
  messageAfterPhotoPersist,
  shouldReconcileStorageKey,
  reconcileLibraryFromStorage,
  LIBRARY_KEY,
  sessionStorageKey,
} from '../js/domain/sessionLibrary.js';
import {
  createSession,
  recordTripleMeasure,
  setBasicDescription,
  setWidePhoto,
  setCurrentStepId,
  hasWidePhoto,
  hydrateSession,
  markMeasureAbsent,
  runSessionAudit,
} from '../js/domain/session.js';
import { compressPhotoDataUrlPure } from '../js/domain/photo.js';
import { serializeSessionFile, parseSessionFile } from '../js/domain/sessionFile.js';
import { exportHumanReport, exportMeasuresCsv } from '../js/domain/export.js';
import { leanMirrorSession } from '../js/domain/sessionLibrary.js';
import { mergeSessionBodies } from '../js/domain/sessionMerge.js';
import { mergeAnalysisIntoScope } from '../js/domain/aiScope.js';
import { readAppWiringSource } from '../test/helpers/appWiringSource.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SAFE_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const findings = [];
const fail = (s) => findings.push(['FAIL', s]);
const warn = (s) => findings.push(['WARN', s]);
const ok = (s) => findings.push(['OK', s]);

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

const app = readAppWiringSource(root);
const uiShell = [
  app,
  readFileSync(join(root, 'js/ui/intakeView.js'), 'utf8'),
  readFileSync(join(root, 'js/ui/guideView.js'), 'utf8'),
  readFileSync(join(root, 'js/ui/reviewView.js'), 'utf8'),
].join('\n');
const html = readFileSync(join(root, 'index.html'), 'utf8');
const readme = readFileSync(join(root, 'README.md'), 'utf8');

// wiring (app shell + D-P6 views)
for (const [needle, label] of [
  ['saveSessionToLibrary', 'library save'],
  ['bootstrapLibrary', 'library boot'],
  ['readAndCompressImageFile', 'photo compress'],
  ['messageAfterPhotoPersist', 'photo msg'],
  ['shouldReconcileStorageKey', 'multi-tab key'],
  ['reconcileLibraryFromStorage', 'multi-tab reconcile'],
  ["addEventListener('storage'", 'storage listener'],
  ['escapeHtml(formatTripleStats', 'stats escape'],
  ['escapeHtml(sl.directionNote', 'slope XSS'],
  ["e?.face === 'int'", 'review face'],
  ['setCurrentStepId', 'step id persist'],
  ['restoreStepIndexFromSession', 'step id restore'],
  ['openGuideAtStepId', 'checklist deep-link'],
  ['showMultiTabBanner', 'multi-tab banner'],
  ['dismissMultiTabBanner', 'multi-tab dismiss'],
  ['shouldAutoRunAiPipeline', 'auto-IA opt-in'],
  ['serviceWorker.register', 'PWA SW register'],
  ['exportMeasuresCsv', 'csv export'],
  ['generateSurveySketchSvg', 'croqui svg'],
  ['renderIntakeStage', 'D-P6 intake view'],
  ['renderGuideStage', 'D-P6 guide view'],
  ['renderReviewStage', 'D-P6 review view'],
  ['createLaserAdapter', 'laser adapter'],
]) {
  if (!uiShell.includes(needle)) fail(`app/ui missing: ${label} (${needle})`);
  else ok(`app: ${label}`);
}

for (const id of [
  'library-list',
  'btn-new-environment',
  'intake-session-msg',
  'session-file-msg',
  'face-wrap',
  'multi-tab-banner',
  'multi-tab-banner-dismiss',
  'ai-auto-pipeline',
  'survey-sketch',
  'missing-checklist',
  'wide-photo-gallery',
  'photo-lightbox',
  'btn-laser-reading',
]) {
  if (!html.includes(id)) fail(`html missing ${id}`);
  else ok(`html ${id}`);
}

if (html.includes('id="photo-preview"') || html.includes('id="review-photo"')) {
  fail('dead photo preview IDs still present');
} else ok('dead photo preview IDs removed');

if (existsSync(join(root, 'manifest.webmanifest')) && existsSync(join(root, 'sw.js'))) {
  ok('PWA manifest + sw.js present');
} else fail('PWA manifest or sw.js missing');

if (existsSync(join(root, 'js/domain/sessionMerge.js'))) ok('sessionMerge.js present');
else fail('sessionMerge.js missing');
if (
  app.includes('mergeSessionBodies') ||
  /localSession:\s*(session|state\.session)/.test(app) ||
  app.includes('hadMeasureMerge')
) {
  ok('app multi-tab merge wiring');
} else fail('app missing multi-tab merge wiring');

if (!html.includes('value="csv"')) fail('html missing csv export option');
else ok('html csv export option');

const srv = existsSync(join(root, 'scripts/dev-server.mjs'))
  ? readFileSync(join(root, 'scripts/dev-server.mjs'), 'utf8')
  : '';
if (srv && /Allow-Origin['"]\s*,\s*['"]\*/.test(srv)) fail('dev-server CORS is *');
else if (srv) ok('dev-server CORS not open *');
if (srv && /localhost|127\.0\.0\.1/.test(srv)) ok('dev-server localhost CORS');
if (existsSync(join(root, '.github/workflows/ci.yml'))) ok('ci workflow present');
else warn('ci workflow missing');

if (!/reconcil|multi-aba|storage/i.test(html + readme)) warn('docs multi-tab weak');
else ok('docs multi-tab');
if (!/cota|sem a foto|otimizada/i.test(html + readme)) warn('docs quota weak');
else ok('docs quota/photo');

// catalog integrity
const seen = new Set();
for (const s of GUIDE_STEPS) {
  if (seen.has(s.id)) fail(`dup ${s.id}`);
  seen.add(s.id);
  if (!STEP_MODULES[s.id]) fail(`no module ${s.id}`);
}
ok(`catalog ${GUIDE_STEPS.length} steps unique + modules`);

// ceiling scale runtime
let scope = createSurveyScope('generic');
if (wallQuantity(scope) !== 4) fail('default wall not 4');
if (isStepActive('ceiling_corner_5', scope)) fail('corner 5 active at wall=4');
scope = setQuantity(scope, 'wall', 6);
if (ceilingCornerCount(scope) !== 6) fail('corner count not 6');
if (!isStepActive('ceiling_corner_6', scope)) fail('corner 6 inactive at wall=6');
if (!isStepActive('ceiling_wall_mid_6', scope)) fail('mid 6 inactive at wall=6');
const mids = getMeasureSteps(scope).filter((s) => s.id.startsWith('ceiling_wall_mid_'));
if (mids.length !== 6) fail(`expected 6 wall mids got ${mids.length}`);
ok('ceiling scales wall 4→6');

// library + photo message
const store = mock();
let s = setBasicDescription(createSession(), 'Rev');
s = setWidePhoto(s, SAFE_PNG_DATA_URL, 'x.png');
s = recordTripleMeasure(s, 'wall_1_length', 2000, 2000, 2000).session;
const saved = saveSessionToLibrary(s, store);
if (!saved.ok) fail('save library');
const msg = messageAfterPhotoPersist(
  { ok: true, warning: 'foto removida', photoStripped: true },
  { hasPhoto: false }
);
if (msg.kind !== 'warn') fail('photo msg should warn');
if (/^Foto registrada/i.test(msg.text)) fail('photo msg forced success');
ok('library save + photo msg');

// multi-tab keys
if (!shouldReconcileStorageKey(LIBRARY_KEY)) fail('reconcile library key');
if (!shouldReconcileStorageKey(sessionStorageKey('z'))) fail('reconcile sess key');
if (shouldReconcileStorageKey('other')) fail('reconcile noise key');
const rec = reconcileLibraryFromStorage({ local: store }, { currentSessionId: s.id });
if (rec.session?.id !== s.id) fail('reconcile lost session');
ok('multi-tab reconcile');

// N/A face
let na = markMeasureAbsent(createSession(), 'door_1_width', 'x');
na = {
  ...na,
  measures: {
    ...na.measures,
    door_1_width: { ...na.measures.door_1_width, face: 'int', asBuiltMm: 1 },
  },
};
const aud = runSessionAudit(na);
if (aud.session.measures.door_1_width.face != null) fail('N/A face not cleared');
if (aud.session.measures.door_1_width.asBuiltMm != null) fail('N/A number not cleared');
ok('audit N/A face+number');

const acquisitionTarget = {
  sessionId: 'review',
  measureId: 'wall_1_length',
  slot: 'reading1',
  draftRevisionId: 'draft',
  physicalContextFingerprint: 'int',
  connectionEpoch: 'epoch',
  operationId: 'operation',
};
let applied = 0;
const acquisition = createLaserAcquisitionController({
  getContext: () => acquisitionTarget,
  applyReading: () => applied++,
});
acquisition.reserve(acquisitionTarget);
const event = {
  operationId: 'operation',
  classification: 'measurement',
  correlation: 'verified-cycle',
  connectionEpoch: 'epoch',
  mm: 3000,
};
acquisition.accept(event);
acquisition.accept(event);
if (applied !== 1) fail('laser duplicate semantics');
else ok('laser duplicate semantics');

// photo pure
const photoBytes = Buffer.alloc(75000);
Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(photoBytes);
const ph = compressPhotoDataUrlPure(`data:image/png;base64,${photoBytes.toString('base64')}`, {
  maxChars: 10000,
});
if (ph.ok || ph.compressed || ph.dataUrl) fail('photo refuses undecodable compression');
else ok('photo refuses undecodable compression');

// session file
const text = serializeSessionFile(s);
const parsed = parseSessionFile(text);
if (!parsed.ok || parsed.session.measures.wall_1_length?.asBuiltMm !== 2000) {
  fail('session file roundtrip');
} else ok('session file roundtrip');

// export generic no fridge
const human = exportHumanReport(s, getMeasureSteps(s.surveyScope));
if (/fridge_1_width/.test(human)) fail('export fridge on generic');
else ok('export scope filter');

// field hardening runtime
let stepS = setCurrentStepId(s, 'wall_1_length');
stepS = hydrateSession(JSON.parse(JSON.stringify(stepS)));
if (stepS.currentStepId !== 'wall_1_length') fail('hydrate lost currentStepId');
else ok('currentStepId hydrate');

if (hasWidePhoto({ widePhotoDataUrl: 'https://x.test/a.jpg' })) fail('hasWidePhoto http');
if (hasWidePhoto(setWidePhoto(createSession(), 'blob:x'))) fail('setWidePhoto non-data');
else ok('hasWidePhoto data:image gate');

const lean = leanMirrorSession(s);
if (lean.widePhotoDataUrl != null) fail('lean mirror still has photo');
else ok('lean mirror strips photo');

const kitchen = createSurveyScope('kitchen_service');
const sparse = mergeAnalysisIntoScope(kitchen, { elements: { door: { count: 2 } } });
if (!sparse.modules.door || sparse.quantities.door !== 2) fail('sparse AI door count');
if (!sparse.modules.counter) fail('sparse AI forceOff counter');
else ok('AI sparse merge evidence-based');

const csv = exportMeasuresCsv(s, getMeasureSteps(s.surveyScope));
if (!/^id,title,status/.test(csv) || !csv.includes('wall_1_length')) fail('csv export shape');
else ok('csv export shape');

// multi-tab measure merge
{
  let a = { ...s };
  a = recordTripleMeasure(a, 'wall_1_length', 3000, 3000, 3000).session;
  let b = {
    ...createSession(),
    id: a.id,
    basicDescription: a.basicDescription,
    widePhotoDataUrl: a.widePhotoDataUrl,
    widePhotos: a.widePhotos,
  };
  b = recordTripleMeasure(b, 'door_1_width', 800, 800, 800).session;
  const mm = mergeSessionBodies(a, b);
  if (mm.session.measures.wall_1_length?.asBuiltMm !== 3000) fail('merge lost wall');
  else if (mm.session.measures.door_1_width?.asBuiltMm !== 800) fail('merge lost door');
  else ok('session measure merge union');
}

// domain file count
const domains = readdirSync(join(root, 'js/domain')).filter((f) => f.endsWith('.js'));
ok(`domain modules (${domains.length}): ${domains.sort().join(', ')}`);

for (const result of await runRecoveryContractChecks()) {
  if (result.ok) ok(`recovery ${result.name}`);
  else fail(`recovery ${result.name}: ${result.detail}`);
}
const fails = findings.filter((x) => x[0] === 'FAIL');
const warns = findings.filter((x) => x[0] === 'WARN');
const oks = findings.filter((x) => x[0] === 'OK');
for (const [sev, m] of findings) console.log(`${sev}: ${m}`);
console.log('---');
console.log(`SUMMARY FAIL=${fails.length} WARN=${warns.length} OK=${oks.length}`);
if (fails.length) process.exit(1);
console.log('FINAL REVIEW OK');
