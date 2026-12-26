/**
 * Gera o manifesto de precache a partir do grafo ESM real da aplicação.
 *
 * Uso:
 *   node scripts/build-pwa.mjs
 *   node scripts/build-pwa.mjs --check
 *   node scripts/build-pwa.mjs --root <diretório>
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function cliValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : null;
}

function toPosix(relativePath) {
  return relativePath.split(path.sep).join('/');
}

async function isFile(filePath) {
  try {
    return (await fs.stat(filePath)).isFile();
  } catch {
    return false;
  }
}

/**
 * @param {string} directory
 * @returns {Promise<string[]>}
 */
async function listFilesRecursive(directory) {
  if (!(await isFile(directory))) {
    try {
      const entries = await fs.readdir(directory, { withFileTypes: true });
      const nested = await Promise.all(
        entries
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((entry) => {
            const absolute = path.join(directory, entry.name);
            return entry.isDirectory()
              ? listFilesRecursive(absolute)
              : entry.isFile()
                ? [absolute]
                : [];
          })
      );
      return nested.flat();
    } catch {
      return [];
    }
  }
  return [directory];
}

function stripJsComments(source) {
  return String(source || '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1 ');
}

/**
 * @param {string} source
 * @returns {string[]}
 */
export function localModuleSpecifiers(source) {
  const cleaned = stripJsComments(source);
  const specs = new Set();
  const staticImport = /\b(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  const dynamicImport = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  for (const expression of [staticImport, dynamicImport]) {
    let match;
    while ((match = expression.exec(cleaned))) {
      if (match[1]?.startsWith('.')) specs.add(match[1]);
    }
  }
  return [...specs];
}

/**
 * @param {string} root
 * @param {string} entryRelative
 * @param {Map<string, Buffer>} byteCache
 */
async function collectEsmGraph(root, entryRelative, byteCache) {
  const collected = new Set();
  const queue = [path.resolve(root, entryRelative)];
  while (queue.length) {
    const batch = [];
    while (queue.length) {
      const candidate = queue.shift();
      if (candidate && !collected.has(candidate)) {
        collected.add(candidate);
        batch.push(candidate);
      }
    }
    const loaded = await Promise.all(
      batch.map(async (filePath) => {
        try {
          const buf = await fs.readFile(filePath);
          byteCache.set(filePath, buf);
          return { filePath, source: buf.toString('utf8') };
        } catch {
          throw new Error(`Import ESM não encontrado: ${path.relative(root, filePath)}`);
        }
      })
    );
    for (const { filePath, source } of loaded) {
      for (const specifier of localModuleSpecifiers(source)) {
        const resolved = path.resolve(path.dirname(filePath), specifier);
        const candidate = path.extname(resolved) ? resolved : `${resolved}.js`;
        if (!candidate.startsWith(`${root}${path.sep}`)) {
          throw new Error(`Import fora da raiz pública: ${specifier}`);
        }
        if (!collected.has(candidate)) queue.push(candidate);
      }
    }
  }
  return collected;
}

const LAZY_VENDOR_REL_PATHS = new Set(['assets/vendor/heic-to.js']);

/**
 * @param {{ root?: string }} [opts]
 */
export async function buildPrecacheManifest(opts = {}) {
  const root = path.resolve(opts.root || SCRIPT_ROOT);
  /** @type {Map<string, Buffer>} */
  const byteCache = new Map();
  const readCached = async (absolute) => {
    let buf = byteCache.get(absolute);
    if (!buf) {
      buf = await fs.readFile(absolute);
      byteCache.set(absolute, buf);
    }
    return buf;
  };
  const files = new Set(await collectEsmGraph(root, path.join('js', 'app.js'), byteCache));
  for (const relative of ['index.html', path.join('css', 'styles.css'), 'manifest.webmanifest']) {
    const absolute = path.resolve(root, relative);
    if (!(await isFile(absolute))) {
      throw new Error(`Asset obrigatório ausente: ${relative}`);
    }
    files.add(absolute);
  }
  const themeBootAbs = path.resolve(root, 'js', 'themeBoot.js');
  if (await isFile(themeBootAbs)) {
    files.add(themeBootAbs);
  }
  /** @type {Set<string>} */
  const lazyFiles = new Set();
  for (const asset of await listFilesRecursive(path.resolve(root, 'assets'))) {
    const lowerName = path.basename(asset).toLowerCase();
    if (lowerName.endsWith('.md') || lowerName.endsWith('.license') || lowerName.endsWith('.d.ts'))
      continue;
    const relPosix = toPosix(path.relative(root, asset));
    if (LAZY_VENDOR_REL_PATHS.has(relPosix)) {
      files.delete(asset);
      lazyFiles.add(asset);
      continue;
    }
    files.add(asset);
  }

  const relativeFiles = [...files]
    .map((absolute) => toPosix(path.relative(root, absolute)))
    .sort((a, b) => a.localeCompare(b));
  const relativeLazyFiles = [...lazyFiles]
    .map((absolute) => toPosix(path.relative(root, absolute)))
    .sort((a, b) => a.localeCompare(b));

  await Promise.all(
    [...relativeFiles, ...relativeLazyFiles, 'sw.js'].map(async (relative) => {
      const absolute = path.resolve(root, relative);
      try {
        await readCached(absolute);
      } catch {
        // sw.js opcional em diretórios sintéticos
      }
    })
  );

  const hash = crypto.createHash('sha256');
  for (const relative of [...relativeFiles, ...relativeLazyFiles, 'sw.js']) {
    const absolute = path.resolve(root, relative);
    const buf = byteCache.get(absolute);
    if (!buf) continue;
    hash.update(relative);
    hash.update('\0');
    hash.update(buf);
    hash.update('\0');
  }
  const version = hash.digest('hex').slice(0, 16);
  const assets = relativeFiles.map((relative) => `./${relative}`);
  const lazyAssets = relativeLazyFiles.map((relative) => `./${relative}`);
  const integrity = Object.fromEntries(
    await Promise.all(
      relativeFiles.map(async (relative) => [
        `./${relative}`,
        crypto
          .createHash('sha256')
          .update(await readCached(path.resolve(root, relative)))
          .digest('hex'),
      ])
    )
  );
  const lazyIntegrity = Object.fromEntries(
    await Promise.all(
      relativeLazyFiles.map(async (relative) => [
        `./${relative}`,
        crypto
          .createHash('sha256')
          .update(await readCached(path.resolve(root, relative)))
          .digest('hex'),
      ])
    )
  );
  const source = [
    '/* Arquivo gerado por scripts/build-pwa.mjs. Não edite manualmente. */',
    'self.__ASBUILDO_PRECACHE = Object.freeze({',
    `  version: '${version}',`,
    '  assets: Object.freeze([',
    ...assets.map((asset) => `    ${JSON.stringify(asset)},`),
    '  ]),',
    '  integrity: Object.freeze({',
    ...Object.entries(integrity).map(
      ([asset, digest]) => `    ${JSON.stringify(asset)}: ${JSON.stringify(digest)},`
    ),
    '  }),',
    '  lazyAssets: Object.freeze([',
    ...lazyAssets.map((asset) => `    ${JSON.stringify(asset)},`),
    '  ]),',
    '  lazyIntegrity: Object.freeze({',
    ...Object.entries(lazyIntegrity).map(
      ([asset, digest]) => `    ${JSON.stringify(asset)}: ${JSON.stringify(digest)},`
    ),
    '  }),',
    '});',
    '',
  ].join('\n');
  return { root, version, assets, integrity, lazyAssets, lazyIntegrity, source };
}

export async function checkPrecacheManifest({ root = SCRIPT_ROOT } = {}) {
  const built = await buildPrecacheManifest({ root: path.resolve(root) });
  const output = path.join(built.root, 'sw-precache.js');
  const current = await fs.readFile(output, 'utf8').catch(() => '');
  if (current !== built.source) {
    throw new Error('[pwa] sw-precache.js desatualizado. Execute: npm run pwa:build');
  }
  return built;
}

async function main() {
  const rootArg = cliValue('--root');
  const targetRoot = rootArg ? path.resolve(rootArg) : SCRIPT_ROOT;
  if (process.argv.includes('--check')) {
    try {
      const built = await checkPrecacheManifest({ root: targetRoot });
      console.log(`[pwa] manifesto OK: ${built.version} (${built.assets.length} assets)`);
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    }
    return;
  }
  const built = await buildPrecacheManifest({ root: targetRoot });
  const output = path.join(built.root, 'sw-precache.js');
  await fs.writeFile(output, built.source, 'utf8');
  console.log(
    `[pwa] gerado ${path.relative(built.root, output)}: ${built.version} (${built.assets.length} assets)`
  );
}

const isMain =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isMain) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
