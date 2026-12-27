/**
 * Empacota ficheiros de alto sinal para auditoria independente (outro LLM / revisor).
 *
 * Uso:
 *   npm run audit:pack
 *   node scripts/pack-audit-bundle.mjs
 *   node scripts/pack-audit-bundle.mjs --profile security
 *   node scripts/pack-audit-bundle.mjs --profile architecture
 *   node scripts/pack-audit-bundle.mjs --out path/to/dir
 *   node scripts/pack-audit-bundle.mjs --no-zip
 *
 * Saída padrão: dist/audit-bundle/ (+ .zip no mesmo diretório pai, se possível)
 * Nunca inclui .env, node_modules, coverage ou fotos de sessão.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** @typedef {'full'|'security'|'architecture'} Profile */

/** Contexto + gates */
const CONTEXT = [
  'README.md',
  'LICENSE',
  'CHANGELOG.md',
  'AGENTS.md',
  'package.json',
  'Cargo.toml',
  '.env.example',
  '.github/workflows/ci.yml',
  'docs/README.md',
  'docs/architecture.md',
  'docs/runbook.md',
  'docs/DOCUMENTACAO.md',
  'docs/CONTRATOS-OPERACIONAIS.md',
  'docs/D-S5-SYNC-LAN.md',
  'docs/VALIDACAO-CAMPO-A11Y.md',
  'docs/GUIA-DE-CAMPO.md',
  'docs/audit/v2.3.4-definitiva/README.md',
  'docs/audit/v2.3.4-definitiva/ACHADOS.md',
  'docs/audit/v2.3.4-definitiva/CONSOLIDACAO-LEGADO.md',
  'docs/audit/v2.3.4-definitiva/PLANO-REMEDIACAO.md',
  'docs/audit/v2.3.4-definitiva/REMEDIACAO.md',
  'docs/audit/v2.3.4-definitiva/REVISAO-ADVERSARIAL-E-COBERTURA.md',
  'docs/audit/v2.3.4-definitiva/findings.json',
];

/** Superfície de ataque / rede / mídia (inclui produção Rust, Tauri e Android Kotlin) */
const SECURITY = [
  'asbuildo-server/src/security.rs',
  'asbuildo-server/src/routes/mod.rs',
  'asbuildo-server/src/routes/sync.rs',
  'asbuildo-server/src/routes/ai.rs',
  'asbuildo-server/src/services/xai.rs',
  'asbuildo-server/src/services/photo_jobs.rs',
  'asbuildo-server/src/routes/ota.rs',
  'asbuildo-server/src/db.rs',
  'asbuildo-server/src/audit-accepted-missing-media.json',
  'asbuildo-server/src/mongo_docs.rs',
  'asbuildo-server/src/disk_store.rs',
  'crates/asbuildo-core/src/ai.rs',
  'crates/asbuildo-core/src/media.rs',
  'src-tauri/src/lib.rs',
  'src-tauri/src/http_bridge.rs',
  'crates/asbuildo-core/src/local_store.rs',
  'crates/asbuildo-core/src/ota.rs',
  'crates/asbuildo-core/src/tuya_ble.rs',
  'src-tauri/src/ble_engine.rs',
  'src-tauri/src/winrt_ble.rs',
  'src-tauri/gen/android/app/src/main/java/com/asbuildo/app/AsbuildoAndroidBridge.kt',
  'src-tauri/gen/android/app/src/main/java/com/asbuildo/app/MainActivity.kt',
  'scripts/dev-server.mjs',
  'js/domain/aiConfig.js',
  'js/domain/xaiClient.js',
  'js/domain/aiPrompts.js',
  'js/domain/aiScope.js',
  'js/domain/mediaPolicy.js',
  'js/domain/photo.js',
  'js/domain/privacy.js',
  'js/domain/tuyaBle.js',
  'js/domain/laserReading.js',
  'js/app/adapters/laserAdapter.js',
  'js/domain/sessionFile.js',
  'js/domain/sessionSync.js',
  'scripts/sync-store.mjs',
  'scripts/mongo-store.mjs',
  'scripts/mongo-documents.mjs',
  'scripts/measurement-assets.mjs',
  'scripts/measurement-media-chunks.mjs',
  'scripts/measurement-photo-jobs.mjs',
  'scripts/ensure-mongo.mjs',
  'scripts/audit-mongo.mjs',
  'Dockerfile',
  'docker-compose.yml',
  '.dockerignore',
  'scripts/build-vps-package.py',
  'scripts/proxy_to_vps.py',
  'js/app/adapters/networkAdapter.js',
  'js/app/adapters/fileAdapter.js',
  'js/app/controllers/privacyAiController.js',
  'js/app/controllers/libraryController.js',
  'js/ui/photoThumbs.js',
  'sw.js',
  'manifest.webmanifest',
  'test/dev-server-security.test.js',
  'test/sync-store.test.js',
  'test/session-sync.test.js',
  'test/security-privacy.test.js',
  'test/security-privacy-e2e.test.js',
  'test/photo.test.js',
  'test/pwa-offline.test.js',
  'test/debt-clearance.test.js',
  'test/laser-adapter.test.js',
  'test/laser-reading.test.js',
  'test/tuya-ble-protocol.test.js',
];

/** Núcleo de dados + composição */
const ARCHITECTURE = [
  'Cargo.toml',
  'Cargo.lock',
  'src-tauri/Cargo.toml',
  'crates/asbuildo-core/src/http_client.rs',
  'crates/asbuildo-core/src/lib.rs',
  'crates/asbuildo-core/src/session.rs',
  'asbuildo-server/src/main.rs',
  'asbuildo-server/src/routes/mod.rs',
  'asbuildo-server/src/db.rs',
  'src-tauri/src/lib.rs',
  'js/app.js',
  'js/app/store.js',
  'js/app/createAppContext.js',
  'js/app/shell/domShell.js',
  'js/app/shell/nativeOtaSettings.js',
  'js/app/shell/aiHandlers.js',
  'js/app/shell/libraryUi.js',
  'js/app/shell/libraryRecovery.js',
  'js/app/shell/librarySyncUi.js',
  'js/app/shell/guideHandlers.js',
  'js/app/shell/guideFinalReading.js',
  'js/app/shell/guideProActions.js',
  'js/app/shell/guideReadingDraft.js',
  'js/app/adapters/storageAdapter.js',
  'js/app/adapters/tauriNativeBridge.js',
  'js/domain/session.js',
  'js/domain/sessionLibrary.js',
  'js/domain/sessionMerge.js',
  'js/domain/sessionSync.js',
  'scripts/sync-store.mjs',
  'scripts/mongo-store.mjs',
  'scripts/mongo-documents.mjs',
  'scripts/measurement-assets.mjs',
  'scripts/measurement-media-chunks.mjs',
  'scripts/measurement-photo-jobs.mjs',
  'scripts/ensure-mongo.mjs',
  'scripts/audit-mongo.mjs',
  'Dockerfile',
  'docker-compose.yml',
  '.dockerignore',
  'scripts/build-vps-package.py',
  'scripts/proxy_to_vps.py',
  'docs/MODELO-DADOS-MONGODB.md',
  'js/domain/sessionHistory.js',
  'js/domain/guide.js',
  'js/domain/export.js',
  'js/domain/exportDxf.js',
  'js/domain/exportIllustratedReport.js',
  'js/domain/exportReportSupport.js',
  'js/domain/elementCatalog.js',
  'js/domain/elementCatalogFixtures.js',
  'js/domain/elementCatalogShared.js',
  'js/domain/elementCatalogStructure.js',
  'js/domain/geometricIntelligence.js',
  'js/domain/geometricFlatness.js',
  'js/domain/geometricNumeric.js',
  'js/domain/proSequence.js',
  'js/domain/proSequenceGeometry.js',
  'js/domain/proSequenceGeometrySupport.js',
  'js/domain/surveyProjects.js',
  'js/domain/surveyProjectState.js',
  'js/domain/surveyProjectSteps.js',
  'js/domain/validationEngine.js',
  'js/domain/canonicalMeasurement.js',
  'js/domain/measurementEvaluation.js',
  'js/domain/audit.js',
  'js/domain/designCompare.js',
  'js/domain/settings.js',
  'js/domain/i18n.js',
  'js/domain/i18n-guide-en.js',
  'js/domain/guideEnglishCatalog.js',
  'test/arch-controllers.test.js',
  'test/session-integration.test.js',
  'test/sessionFile.test.js',
];

/**
 * @param {Profile} profile
 * @returns {string[]}
 */
function filesForProfile(profile) {
  if (profile === 'security') return unique([...CONTEXT, ...SECURITY]);
  if (profile === 'architecture') return unique([...CONTEXT, ...ARCHITECTURE]);
  return unique([...CONTEXT, ...SECURITY, ...ARCHITECTURE]);
}

/** @param {string[]} list */
function unique(list) {
  return [...new Set(list)];
}

function cliFlag(name) {
  return process.argv.includes(name);
}

function cliValue(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : null;
}

/**
 * @param {string} relative
 */
async function exists(relative) {
  try {
    await fs.access(path.join(ROOT, relative));
    return true;
  } catch {
    return false;
  }
}

/**
 * @param {string} outDir
 * @param {string[]} files
 * @param {Profile} profile
 */
async function writeBrief(outDir, files, profile) {
  const body = `# Pacote de auditoria independente — Asbuildo

Perfil: **${profile}**  
Gerado: ${new Date().toISOString()}  
Origem: \`npm run audit:pack\`

## Briefing para o revisor / LLM

Faça uma auditoria **independente** (não assuma que a auditoria interna está correta).

Entregue:
1. Veredito (APTO / APTO COM RESSALVAS / NÃO APTO)
2. Achados Critical / High / Medium / Low / Info com ficheiro:linha
3. Trust boundaries: import de sessão, localStorage/AppLocalData, proxy IA, sync MongoDB/disco, OTA assinada, service worker, EXIF/GPS
4. XSS / injecção no DOM
5. Inconsistências vs \`docs/CONTRATOS-OPERACIONAIS.md\` e \`docs/DOCUMENTACAO.md\`
6. O que **não** reabrir como dívida (fora de escopo consciente: mm só por visão/IA, BIM IFC completo, multi-usuário realtime CRDT, FF/FL ASTM)

## Restrições do produto

- App de campo as-built residencial (trena / laser D9 Pro); cotas em mm **não** vêm só de visão/IA
- Servidor Rust (\`asbuildo-server\`) + apps nativos Tauri v2 (\`.exe\` Windows / \`.apk\` Android): loopback/Tailscale Serve + cookie de sessão / sync token; chave xAI só no servidor
- Export de sessão omite fotos por padrão

## Conteúdo deste pacote

${files.map((f) => `- \`${f}\``).join('\n')}

## Fora do pacote (de propósito)

- \`.env\` / segredos
- \`node_modules/\`, \`coverage/\`
- Histórico antigo de auditorias (exceto a final + ciclo 2)
- Assets binários / fotos de sessão
`;
  await fs.writeFile(path.join(outDir, 'AUDIT-BRIEF.md'), body, 'utf8');
}

/**
 * @param {string} outDir
 * @param {string[]} copied
 * @param {string[]} missing
 */
async function writeManifest(outDir, copied, missing) {
  const lines = [
    '# MANIFEST',
    '',
    `copied=${copied.length}`,
    `missing=${missing.length}`,
    '',
    '## Copiados',
    ...copied.map((f) => `- ${f}`),
  ];
  if (missing.length) {
    lines.push('', '## Em falta (ignorados)', ...missing.map((f) => `- ${f}`));
  }
  await fs.writeFile(path.join(outDir, 'MANIFEST.md'), lines.join('\n') + '\n', 'utf8');
}

/**
 * @param {string} folder
 * @param {string} zipPath
 */
function tryZip(folder, zipPath) {
  if (process.platform === 'win32') {
    const ps = spawnSync(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `if (Test-Path -LiteralPath '${zipPath.replace(/'/g, "''")}') { Remove-Item -LiteralPath '${zipPath.replace(/'/g, "''")}' -Force }; Compress-Archive -Path '${folder.replace(/'/g, "''")}\\*' -DestinationPath '${zipPath.replace(/'/g, "''")}' -Force`,
      ],
      { encoding: 'utf8' }
    );
    return ps.status === 0;
  }
  const tar = spawnSync('tar', ['-a', '-cf', zipPath, '-C', folder, '.'], {
    encoding: 'utf8',
  });
  if (tar.status === 0) return true;
  const zip = spawnSync('zip', ['-r', zipPath, '.'], {
    cwd: folder,
    encoding: 'utf8',
  });
  return zip.status === 0;
}

async function main() {
  const profile = /** @type {Profile} */ (cliValue('--profile') || 'full');
  if (!['full', 'security', 'architecture'].includes(profile)) {
    console.error('Perfil inválido. Use: full | security | architecture');
    process.exit(1);
  }

  const outDir = path.resolve(
    ROOT,
    cliValue('--out') || path.join('dist', `audit-bundle-${profile}`)
  );
  const wantZip = !cliFlag('--no-zip');
  const wanted = filesForProfile(profile);
  const paths = await Promise.all(wanted.map(async (rel) => ({ rel, found: await exists(rel) })));
  const missing = paths.filter(({ found }) => !found).map(({ rel }) => rel);
  if (missing.length) throw new Error(`Arquivos obrigatórios ausentes:\n${missing.join('\n')}`);

  await fs.rm(outDir, { recursive: true, force: true });
  await fs.mkdir(outDir, { recursive: true });

  /** @type {string[]} */
  const copied = [];

  for (const rel of wanted) {
    const dest = path.join(outDir, rel);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.copyFile(path.join(ROOT, rel), dest);
    copied.push(rel);
  }

  await writeBrief(outDir, copied, profile);
  await writeManifest(outDir, copied, missing);

  let zipPath = null;
  if (wantZip) {
    zipPath = `${outDir}.zip`;
    const ok = tryZip(outDir, zipPath);
    if (!ok) {
      console.warn('[audit:pack] zip falhou — pasta pronta em', outDir);
      zipPath = null;
    }
  }

  console.log(
    JSON.stringify(
      {
        profile,
        outDir,
        zip: zipPath,
        copied: copied.length,
        missing: missing.length,
        missingFiles: missing,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
