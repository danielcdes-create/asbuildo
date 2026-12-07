import * as nodeFs from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkPrecacheManifest } from './build-pwa.mjs';

export const MANDATORY_STAGE_FILES = ['index.html', 'manifest.webmanifest', 'asbuildo.ico'];
export const OPTIONAL_STAGE_FILES = ['LICENSE', 'THIRD_PARTY_NOTICES.md'];
export const MANDATORY_STAGE_DIRS = ['css', 'js', 'assets'];
/** Server/Node-only or test-only shims never loaded by the browser ESM graph (`js/app.js`). */
export const EXCLUDED_STAGE_REL_PATHS = new Set([
  'js/domain/xaiClient.js',
  'js/ui/photoAnnotator.js',
]);

/**
 * Sincroniza `dist-tauri` em 3 fases estritas:
 * 1) Inventário completo e leitura em memória de todas as entradas obrigatórias (sem descartar erros);
 * 2) Gravação incremental dos arquivos novos/alterados;
 * 3) Expurgo (`pruneStaleEntries`) SOMENTE após 100% do inventário e das cópias concluírem com sucesso.
 *
 * @param {{
 *   root?: string,
 *   outDir?: string,
 *   fsImpl?: typeof nodeFs,
 *   skipPrecacheCheck?: boolean,
 * }} [opts]
 */
export async function stageTauriDist(opts = {}) {
  const fsImpl = opts.fsImpl || nodeFs;
  const root = opts.root ? resolve(opts.root) : join(dirname(fileURLToPath(import.meta.url)), '..');
  const outDir = opts.outDir ? resolve(opts.outDir) : join(root, 'dist-tauri');

  if (!opts.skipPrecacheCheck) {
    await checkPrecacheManifest({ root });
  }

  /** @type {Array<{ rel: string, buf: Buffer }>} */
  const inventory = [];
  const expected = new Set();

  /**
   * @param {string} srcDir
   */
  function collectDirectory(srcDir) {
    for (const entry of fsImpl.readdirSync(srcDir, { withFileTypes: true })) {
      const srcPath = join(srcDir, entry.name);
      if (entry.isDirectory()) {
        collectDirectory(srcPath);
      } else if (entry.isFile()) {
        const rel = relative(root, srcPath).split('\\').join('/');
        if (EXCLUDED_STAGE_REL_PATHS.has(rel)) continue;
        const buf = fsImpl.readFileSync(srcPath);
        expected.add(rel);
        inventory.push({ rel, buf });
      }
    }
  }

  // Fase 1: leitura obrigatória integral antes de alterar ou remover qualquer destino
  for (const file of MANDATORY_STAGE_FILES) {
    const src = join(root, file);
    const st = fsImpl.statSync(src);
    if (!st.isFile()) {
      throw new Error(`Arquivo obrigatório de staging inválido: ${src}`);
    }
    const buf = fsImpl.readFileSync(src);
    expected.add(file);
    inventory.push({ rel: file, buf });
  }

  for (const file of OPTIONAL_STAGE_FILES) {
    const src = join(root, file);
    try {
      const st = fsImpl.statSync(src);
      if (st.isFile()) {
        const buf = fsImpl.readFileSync(src);
        expected.add(file);
        inventory.push({ rel: file, buf });
      }
    } catch (err) {
      if (/** @type {any} */ (err)?.code && /** @type {any} */ (err).code !== 'ENOENT') {
        throw err;
      }
    }
  }

  for (const dir of MANDATORY_STAGE_DIRS) {
    const src = join(root, dir);
    const st = fsImpl.statSync(src);
    if (!st.isDirectory()) {
      throw new Error(`Diretório obrigatório de staging inválido: ${src}`);
    }
    collectDirectory(src);
  }

  // Fase 2: escrita incremental somente após o inventário completo estar íntegro
  fsImpl.mkdirSync(outDir, { recursive: true });
  let written = 0;
  for (const { rel, buf } of inventory) {
    const dest = join(outDir, rel);
    let unchanged = false;
    try {
      const st = fsImpl.statSync(dest);
      if (st.isFile() && st.size === buf.byteLength) {
        const dstBuf = fsImpl.readFileSync(dest);
        if (buf.equals(dstBuf)) unchanged = true;
      }
    } catch (err) {
      if (/** @type {any} */ (err)?.code && /** @type {any} */ (err).code !== 'ENOENT') {
        throw err;
      }
    }
    if (!unchanged) {
      fsImpl.mkdirSync(dirname(dest), { recursive: true });
      fsImpl.writeFileSync(dest, buf);
      written += 1;
    }
  }

  // Fase 3: expurgo de obsoletos exclusivamente após leitura e cópia completas
  /**
   * @param {string} currentOutDir
   * @returns {number}
   */
  function pruneStaleEntries(currentOutDir) {
    let removed = 0;
    for (const entry of fsImpl.readdirSync(currentOutDir, { withFileTypes: true })) {
      const full = join(currentOutDir, entry.name);
      const rel = relative(outDir, full).split('\\').join('/');
      if (entry.isDirectory()) {
        removed += pruneStaleEntries(full);
        if (fsImpl.readdirSync(full).length === 0) {
          fsImpl.rmSync(full, { recursive: true, force: true });
        }
      } else if (!expected.has(rel)) {
        fsImpl.rmSync(full, { force: true });
        removed += 1;
      }
    }
    return removed;
  }

  const pruned = pruneStaleEntries(outDir);
  return { total: expected.size, written, pruned, root, outDir };
}

const isMain =
  Boolean(process.argv[1]) &&
  resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();

if (isMain) {
  const res = await stageTauriDist();
  console.log(
    `[tauri] dist-tauri sincronizado incrementalmente (${res.total} ativos, ${res.written} atualizados, ${res.pruned} removidos) a partir de ${res.root}`
  );
}
