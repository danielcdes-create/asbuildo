// @ts-check
import {
  buildMeasurementPhotoBackup,
  downloadMeasurementBlob,
} from './measurementPhotoExportAdapter.js';
import { getDefaultMeasurementMediaAdapter } from './measurementMediaAdapter.js';
import { isTauriNativeRuntime, tauriExportBlob } from './tauriNativeBridge.js';
/**
 * Adaptador de ficheiros (import/export de sessão).
 */

import {
  serializeSessionFile,
  sessionFileName,
  parseSessionFile,
  serializeLibraryBackup,
  libraryBackupFileName,
  parseLibraryBackup,
} from '../../domain/sessionFile.js';

/** Teto de import (IMP-SIZE): evita DoS de memória no FileReader. */
export const MAX_SESSION_IMPORT_BYTES = 150 * 1024 * 1024;

/**
 * @param {number} maxBytes
 * @returns {string}
 */
export function sessionImportTooLargeMessage(maxBytes = MAX_SESSION_IMPORT_BYTES) {
  const maxMb = Math.round(maxBytes / (1024 * 1024));
  return `Arquivo muito grande (máx. ${maxMb} MB). Exporte sem fotos ou reduza a mídia.`;
}

/**
 * @param {{ document?: Document }} [deps]
 */
export function createFileAdapter(deps = {}) {
  const doc = deps.document ?? globalThis.document;

  return {
    serializeSessionFile,
    sessionFileName,
    parseSessionFile,
    parseLibraryBackup,
    MAX_SESSION_IMPORT_BYTES,

    /**
     * Backup da biblioteca inteira (F4.1) — mesmo mecanismo de download do
     * arquivo de sessão única.
     * @param {import('../../domain/session.js').Session[]} sessions
     * @param {{ includeMedia?: boolean, entriesById?: Record<string, any>, allowPartial?: boolean }} [opts]
     */
    downloadLibraryBackup(sessions, opts = {}) {
      if (
        opts.includeMedia &&
        sessions.some((s) => Object.keys(s.measurementPhotoAssets || {}).length)
      )
        return (async () => {
          const body = JSON.parse(serializeLibraryBackup(sessions, opts)),
            media = getDefaultMeasurementMediaAdapter();
          body.measurementMediaAssets = [];
          const missingIds = [];
          for (const session of sessions) {
            const envelope = await buildMeasurementPhotoBackup(session, media, {
              allowPartial: opts.allowPartial === true,
            });
            body.measurementMediaAssets.push(...envelope.measurementMediaAssets);
            if (Array.isArray(envelope.missingMeasurementAssetIds)) {
              missingIds.push(...envelope.missingMeasurementAssetIds);
            }
          }
          if (missingIds.length) body.missingMeasurementAssetIds = missingIds;
          const blob = new Blob([JSON.stringify(body)], { type: 'application/json' });
          if (blob.size > MAX_SESSION_IMPORT_BYTES)
            throw new Error('Backup acima do limite de importação de 150 MiB.');
          return await downloadMeasurementBlob(blob, libraryBackupFileName());
        })().catch((error) => ({ ok: false, error: error.message }));
      try {
        const text = serializeLibraryBackup(sessions, opts);
        const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
        if (!deps.document && isTauriNativeRuntime()) {
          return tauriExportBlob(blob, libraryBackupFileName()).catch((e) => ({
            ok: false,
            error: e instanceof Error ? e.message : 'Falha ao gerar backup',
          }));
        }
        const url = URL.createObjectURL(blob);
        const a = doc.createElement('a');
        a.href = url;
        a.download = libraryBackupFileName();
        a.rel = 'noopener';
        doc.body.appendChild(a);
        a.click();
        a.remove();
        /** @type {any} */ (setTimeout(() => URL.revokeObjectURL(url), 60_000))?.unref?.();
        return { ok: true };
      } catch (e) {
        return {
          ok: false,
          error: e instanceof Error ? e.message : 'Falha ao gerar backup',
        };
      }
    },

    /**
     * @param {import('../../domain/session.js').Session} session
     * @param {{ includePhoto?: boolean, allowPartial?: boolean }} [opts]
     */
    downloadSessionFile(session, opts = {}) {
      if (opts.includePhoto && Object.keys(session.measurementPhotoAssets || {}).length)
        return buildMeasurementPhotoBackup(session, getDefaultMeasurementMediaAdapter(), {
          allowPartial: opts.allowPartial === true,
        })
          .then((body) =>
            downloadMeasurementBlob(
              new Blob([JSON.stringify(body)], { type: 'application/json' }),
              sessionFileName(session)
            )
          )
          .catch((error) => ({ ok: false, error: error.message }));
      try {
        const text = serializeSessionFile(session, opts);
        const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
        if (!deps.document && isTauriNativeRuntime()) {
          return tauriExportBlob(blob, sessionFileName(session)).catch((e) => ({
            ok: false,
            error: e instanceof Error ? e.message : 'Falha ao gerar arquivo',
          }));
        }
        const url = URL.createObjectURL(blob);
        const a = doc.createElement('a');
        a.href = url;
        a.download = sessionFileName(session);
        a.rel = 'noopener';
        doc.body.appendChild(a);
        a.click();
        a.remove();
        /** @type {any} */ (setTimeout(() => URL.revokeObjectURL(url), 60_000))?.unref?.();
        return { ok: true };
      } catch (e) {
        return {
          ok: false,
          error: e instanceof Error ? e.message : 'Falha ao gerar arquivo',
        };
      }
    },

    /**
     * @param {File} file
     * @returns {Promise<{ ok: boolean, text?: string, error?: string }>}
     */
    readTextFile(file) {
      return new Promise((resolve) => {
        if (!file) {
          resolve({ ok: false, error: 'Nenhum arquivo selecionado.' });
          return;
        }
        const size = Number(file.size);
        if (Number.isFinite(size) && size > MAX_SESSION_IMPORT_BYTES) {
          resolve({
            ok: false,
            error: sessionImportTooLargeMessage(MAX_SESSION_IMPORT_BYTES),
          });
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          const text = String(reader.result || '');
          // Defesa se size estiver ausente/errado no ambiente de teste.
          if (text.length > MAX_SESSION_IMPORT_BYTES) {
            resolve({
              ok: false,
              error: sessionImportTooLargeMessage(MAX_SESSION_IMPORT_BYTES),
            });
            return;
          }
          resolve({ ok: true, text });
        };
        reader.onerror = () => resolve({ ok: false, error: 'Não foi possível ler o arquivo.' });
        reader.readAsText(file, 'utf-8');
      });
    },
  };
}
