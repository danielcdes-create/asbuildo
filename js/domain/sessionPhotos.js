// @ts-check
import { newPhotoId } from './measurementPhotos.js';
/**
 * Fotos da sessão: fotos amplas (intake) + croquis Imagine (pós-IA).
 * Extraído de session.js (achado baixo "god module" da auditoria 2026-07-25).
 */

import { isLocalMediaRef } from './localMediaCodec.js';
import { isSafeImageDataUrl } from './mediaPolicy.js';
import { PINNED_XAI_IMAGE_MODEL } from './aiConfig.js';
import { SCOPE_LINE_DRAWING_PROMPT_VERSION } from './aiPrompts.js';

/**
 * Hash determinístico do raster (payload do data URL) — sync, browser e Node.
 * @param {string|null|undefined} dataUrl
 * @returns {string}
 */
export function rasterContentHash(dataUrl) {
  const payload = String(dataUrl || '');
  const comma = payload.indexOf(',');
  const body = comma >= 0 ? payload.slice(comma + 1) : payload;
  const hashes = [2166136261, 2246822507, 3266489909, 668265263];
  for (let i = 0; i < body.length; i++)
    for (let j = 0; j < hashes.length; j++)
      hashes[j] = Math.imul(hashes[j] ^ body.charCodeAt(i), 16777619 + 2 * j);
  return hashes.map((h) => (h >>> 0).toString(16).padStart(8, '0')).join('');
}

/**
 * Croqui Imagine rastreável mesmo sem bytes (keepPhotoMeta / reimport).
 * @param {unknown} photo
 */
export function hasDurableImagineRef(photo) {
  if (!photo || typeof photo !== 'object') return false;
  const g = /** @type {{ generation?: unknown, resultHash?: unknown }} */ (photo).generation;
  const hash = /** @type {{ resultHash?: unknown }} */ (photo).resultHash;
  return (
    g &&
    typeof g === 'object' &&
    /** @type {{ provider?: unknown }} */ (g).provider === 'xai' &&
    typeof (/** @type {{ promptVersion?: unknown }} */ (g).promptVersion) === 'string' &&
    /** @type {{ promptVersion: string }} */ (g).promptVersion.length > 0 &&
    typeof hash === 'string' &&
    /^[a-f0-9]{8,64}$/.test(hash)
  );
}

/**
 * @param {string} dataUrl
 * @param {{ modelRequested?: string|null, promptVersion?: string, createdAt?: string }} [meta]
 */
function imagineGenerationRecord(dataUrl, meta = {}) {
  const createdAt =
    typeof meta.createdAt === 'string' && meta.createdAt
      ? meta.createdAt
      : new Date().toISOString();
  return {
    generation: {
      provider: /** @type {const} */ ('xai'),
      promptVersion: meta.promptVersion || SCOPE_LINE_DRAWING_PROMPT_VERSION,
      modelRequested: meta.modelRequested || PINNED_XAI_IMAGE_MODEL,
      createdAt,
    },
    resultHash: rasterContentHash(dataUrl),
  };
}

export function isStoredImagePayload(value) {
  return isSafeImageDataUrl(value) || isLocalMediaRef(value);
}

/** Máximo de fotos amplas no intake (ordem anti-horária recomendada). */
export const MAX_WIDE_PHOTOS = 5;

/**
 * Normaliza lista de fotos amplas (migra legado `widePhotoDataUrl` se necessário).
 * @param {Partial<import('./session.js').Session>|null|undefined} session
 * @returns {import('./session.js').WidePhoto[]}
 */
export function normalizeWidePhotos(session) {
  /** @type {import('./session.js').WidePhoto[]} */
  const out = [];
  const seen = new Set();
  const raw = session?.widePhotos;
  if (Array.isArray(raw)) {
    for (const a of raw) {
      if (!a || typeof a !== 'object') continue;
      const dataUrlRaw = /** @type {{ dataUrl?: unknown }} */ (a).dataUrl;
      if (!isStoredImagePayload(dataUrlRaw)) continue;
      const dataUrl = /** @type {string} */ (dataUrlRaw);
      if (seen.has(dataUrl)) continue;
      seen.add(dataUrl);
      out.push({
        id:
          typeof (/** @type {{ id?: unknown }} */ (a).id) === 'string' &&
          /** @type {{ id: string }} */ (a).id
            ? /** @type {{ id: string }} */ (a).id
            : `wide_${out.length + 1}`,
        dataUrl,
        fileName:
          typeof (/** @type {{ fileName?: unknown }} */ (a).fileName) === 'string'
            ? /** @type {{ fileName: string }} */ (a).fileName
            : `foto-${out.length + 1}.jpg`,
        addedAt:
          typeof (/** @type {{ addedAt?: unknown }} */ (a).addedAt) === 'string'
            ? /** @type {{ addedAt: string }} */ (a).addedAt
            : new Date().toISOString(),
        stepId:
          typeof (/** @type {{ stepId?: unknown }} */ (a).stepId) === 'string' &&
          /** @type {{ stepId: string }} */ (a).stepId.trim()
            ? /** @type {{ stepId: string }} */ (a).stepId.trim()
            : null,
      });
      if (out.length >= MAX_WIDE_PHOTOS) break;
    }
  }
  // Legado: uma única widePhotoDataUrl
  if (out.length === 0 && session && isStoredImagePayload(session.widePhotoDataUrl)) {
    out.push({
      id: 'wide_legacy',
      dataUrl: /** @type {string} */ (session.widePhotoDataUrl),
      fileName: session.widePhotoName || 'foto-ampla.jpg',
      addedAt: session.createdAt || new Date().toISOString(),
    });
  }
  return out;
}

/**
 * Sincroniza widePhotos → widePhotoDataUrl (primeira = evidência principal).
 * Exportada (não só interna) porque `session.js` também precisa dela em
 * `hydrateSession`.
 * @param {import('./session.js').Session} session
 * @param {import('./session.js').WidePhoto[]} photos
 * @returns {import('./session.js').Session}
 */
export function withWidePhotos(session, photos) {
  const list = photos.slice(0, MAX_WIDE_PHOTOS);
  const first = list.find((p) => session.photoOverlays?.[p.id]?.library?.cover) || list[0] || null;
  return {
    ...session,
    widePhotos: list,
    widePhotoDataUrl: first?.dataUrl || null,
    widePhotoName: first?.fileName || null,
  };
}

/**
 * @param {import('./session.js').Session} session
 * @returns {import('./session.js').WidePhoto[]}
 */
export function listWidePhotos(session) {
  return normalizeWidePhotos(session);
}

/**
 * Data URLs das fotos amplas (ordem de captura = anti-horário recomendado).
 * @param {import('./session.js').Session} session
 * @returns {string[]}
 */
export function listWidePhotoDataUrls(session) {
  return listWidePhotos(session).map((p) => p.dataUrl);
}

/**
 * Anexa foto ampla (até MAX_WIDE_PHOTOS). Ordem: 1ª, 2ª… no sentido anti-horário.
 * @param {import('./session.js').Session} session
 * @param {{ dataUrl: string, fileName?: string }} photo
 * @returns {{ ok: true, session: import('./session.js').Session } | { ok: false, session: import('./session.js').Session, reason: string }}
 */
export function addWidePhoto(session, photo) {
  const list = normalizeWidePhotos(session);
  if (list.length >= MAX_WIDE_PHOTOS) {
    return {
      ok: false,
      session,
      reason: `No máximo ${MAX_WIDE_PHOTOS} fotos amplas. Remova uma antes de anexar outra.`,
    };
  }
  if (!isSafeImageDataUrl(photo?.dataUrl)) {
    return {
      ok: false,
      session,
      reason: 'Foto inválida (use JPEG/PNG/WebP/GIF — data:image).',
    };
  }
  if (list.some((p) => p.dataUrl === photo.dataUrl)) {
    return { ok: true, session: withWidePhotos(session, list) };
  }
  const next = [
    ...list,
    {
      id: `wide_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      dataUrl: photo.dataUrl,
      fileName: photo.fileName || `foto-${list.length + 1}.jpg`,
      addedAt: new Date().toISOString(),
    },
  ];
  return { ok: true, session: withWidePhotos(session, next) };
}

/**
 * Remove uma foto ampla por id.
 * @param {import('./session.js').Session} session
 * @param {string} photoId
 * @returns {import('./session.js').Session}
 */
export function removeWidePhoto(session, photoId) {
  const list = normalizeWidePhotos(session).filter((p) => p.id !== photoId);
  return {
    ...withWidePhotos(session, list),
    clarifiedPhotos: normalizeClarifiedPhotos(session),
    mediaTombstones: [...(session.mediaTombstones || []), { kind: 'wide', id: photoId }],
  };
}

/**
 * Amarra (ou desamarra) uma foto ampla a um ponto do guia.
 * @param {import('./session.js').Session} session
 * @param {string} photoId
 * @param {string|null} stepId
 * @returns {import('./session.js').Session}
 */
export function bindWidePhotoToStep(session, photoId, stepId) {
  const list = normalizeWidePhotos(session).map((p) =>
    p.id === photoId
      ? { ...p, stepId: typeof stepId === 'string' && stepId.trim() ? stepId.trim() : null }
      : p
  );
  return withWidePhotos(session, list);
}

/**
 * Define a(s) foto(s) ampla(s) — API legada: uma foto substitui a lista.
 * Preferir `addWidePhoto` para várias (até MAX_WIDE_PHOTOS).
 * Só aceita data URL de imagem (`data:image…`).
 * @param {import('./session.js').Session} session
 * @param {string} dataUrl
 * @param {string|null} [fileName]
 * @returns {import('./session.js').Session}
 */
export function setWidePhoto(session, dataUrl, fileName = null) {
  const ok = isSafeImageDataUrl(dataUrl);
  if (!ok) {
    return withWidePhotos(session, []);
  }
  return withWidePhotos(session, [
    {
      id: `wide_${Date.now()}`,
      dataUrl,
      fileName: fileName || 'foto-ampla.jpg',
      addedAt: new Date().toISOString(),
    },
  ]);
}

/**
 * Pelo menos uma foto ampla válida (data:image…), via widePhotos ou legado.
 * @param {import('./session.js').Session} session
 * @returns {boolean}
 */
export function hasWidePhoto(session) {
  if (!session) return false;
  if (listWidePhotos(session).length > 0) return true;
  return isStoredImagePayload(session.widePhotoDataUrl);
}

/**
 * Croquis pós-Imagine persistidos (visíveis a qualquer momento).
 * @param {Partial<import('./session.js').Session>|null|undefined} session
 * @returns {import('./session.js').ClarifiedPhoto[]}
 */
export function normalizeClarifiedPhotos(session) {
  /** @type {import('./session.js').ClarifiedPhoto[]} */
  const out = [];
  const raw = session?.clarifiedPhotos;
  if (!Array.isArray(raw)) return out;
  for (const a of raw) {
    if (!a || typeof a !== 'object') continue;
    const dataUrlRaw = /** @type {{ dataUrl?: unknown }} */ (a).dataUrl;
    const keepBytes = isStoredImagePayload(dataUrlRaw);
    if (!keepBytes && !hasDurableImagineRef(a)) continue;
    const dataUrl = keepBytes ? /** @type {string} */ (dataUrlRaw) : '';
    const sourceIndex = Number(/** @type {{ sourceIndex?: unknown }} */ (a).sourceIndex);
    const addedAt =
      typeof (/** @type {{ addedAt?: unknown }} */ (a).addedAt) === 'string'
        ? /** @type {{ addedAt: string }} */ (a).addedAt
        : new Date().toISOString();
    const g = /** @type {{ generation?: Record<string, unknown> }} */ (a).generation;
    const generation = hasDurableImagineRef(a)
      ? {
          provider: /** @type {const} */ ('xai'),
          promptVersion: String(g?.promptVersion || SCOPE_LINE_DRAWING_PROMPT_VERSION),
          modelRequested:
            typeof g?.modelRequested === 'string' ? g.modelRequested : PINNED_XAI_IMAGE_MODEL,
          createdAt: typeof g?.createdAt === 'string' ? g.createdAt : addedAt,
        }
      : keepBytes
        ? imagineGenerationRecord(dataUrl, { createdAt: addedAt }).generation
        : undefined;
    const resultHash = hasDurableImagineRef(a)
      ? String(/** @type {{ resultHash: string }} */ (a).resultHash)
      : keepBytes
        ? rasterContentHash(dataUrl)
        : undefined;
    out.push({
      id:
        typeof (/** @type {{ id?: unknown }} */ (a).id) === 'string' &&
        /** @type {{ id: string }} */ (a).id
          ? /** @type {{ id: string }} */ (a).id
          : `clar_${out.length + 1}`,
      dataUrl,
      sourceIndex: Number.isFinite(sourceIndex) ? sourceIndex : out.length,
      sourceImageId:
        typeof a.sourceImageId === 'string'
          ? a.sourceImageId
          : normalizeWidePhotos(session)[
              Number.isSafeInteger(sourceIndex) && sourceIndex >= 0 ? sourceIndex : out.length
            ]?.id || null,
      fileName:
        typeof (/** @type {{ fileName?: unknown }} */ (a).fileName) === 'string'
          ? /** @type {{ fileName: string }} */ (a).fileName
          : `croqui-imagine-${out.length + 1}.jpg`,
      addedAt,
      ...(generation ? { generation } : {}),
      ...(resultHash ? { resultHash } : {}),
    });
    if (out.length >= MAX_WIDE_PHOTOS) break;
  }
  return out;
}

/**
 * @param {import('./session.js').Session} session
 * @returns {import('./session.js').ClarifiedPhoto[]}
 */
export function listClarifiedPhotos(session) {
  return normalizeClarifiedPhotos(session);
}

/**
 * Grava croquis Imagine do pipeline (substitui a lista).
 * @param {import('./session.js').Session} session
 * @param {{ dataUrl?: string|null, url?: string|null, sourceIndex?: number, sourceImageId?: string }[]} clarified
 * @returns {import('./session.js').Session}
 */
export function setClarifiedPhotosFromPipeline(session, clarified) {
  /** @type {import('./session.js').ClarifiedPhoto[]} */
  const list = normalizeClarifiedPhotos(session).filter((p) => session.photoOverlays?.[p.id]);
  const arr = Array.isArray(clarified) ? clarified : [];
  const incoming = arr.filter((c) => isSafeImageDataUrl(c?.dataUrl));
  if (list.length + incoming.length > MAX_WIDE_PHOTOS)
    throw new Error(
      'Croquis com anotações preservados. Descarte uma versão antes de gerar mais croquis.'
    );
  for (let i = 0; i < arr.length; i++) {
    const c = arr[i];
    const dataUrl = isSafeImageDataUrl(c?.dataUrl) ? /** @type {string} */ (c.dataUrl) : null;
    if (!dataUrl) continue;
    const addedAt = new Date().toISOString();
    list.push({
      id: newPhotoId('clar'),
      dataUrl,
      sourceIndex: Number.isFinite(Number(c.sourceIndex)) ? Number(c.sourceIndex) : i,
      sourceImageId:
        c.sourceImageId ||
        normalizeWidePhotos(session)[
          typeof c.sourceIndex === 'number' && Number.isSafeInteger(c.sourceIndex)
            ? c.sourceIndex
            : i
        ]?.id ||
        null,
      fileName: `croqui-imagine-${list.length + 1}.jpg`,
      addedAt,
      ...imagineGenerationRecord(dataUrl, { createdAt: addedAt }),
    });
    if (list.length >= MAX_WIDE_PHOTOS) break;
  }
  return { ...session, clarifiedPhotos: list };
}

/**
 * Acrescenta um croqui Imagine (anotação salva como nova foto).
 * @param {import('./session.js').Session} session
 * @param {{ dataUrl: string, fileName?: string, sourceIndex?: number }} photo
 * @returns {{ ok: true, session: import('./session.js').Session }|{ ok: false, reason: string }}
 */
export function addClarifiedPhoto(session, photo) {
  if (!isSafeImageDataUrl(photo?.dataUrl)) {
    return { ok: false, reason: 'Croqui inválido.' };
  }
  const list = normalizeClarifiedPhotos(session);
  if (list.length >= MAX_WIDE_PHOTOS) {
    return { ok: false, reason: `Máximo de ${MAX_WIDE_PHOTOS} croquis.` };
  }
  const addedAt = new Date().toISOString();
  const next = [
    ...list,
    {
      id: `clar_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      dataUrl: photo.dataUrl,
      sourceIndex: Number.isFinite(Number(photo.sourceIndex))
        ? Number(photo.sourceIndex)
        : list.length,
      fileName: photo.fileName || `croqui-imagine-${list.length + 1}.jpg`,
      addedAt,
      ...imagineGenerationRecord(photo.dataUrl, { createdAt: addedAt }),
    },
  ];
  return { ok: true, session: { ...session, clarifiedPhotos: next } };
}

/**
 * Remove um croqui Imagine por id.
 * @param {import('./session.js').Session} session
 * @param {string} photoId
 * @returns {import('./session.js').Session}
 */
export function removeClarifiedPhoto(session, photoId) {
  const list = normalizeClarifiedPhotos(session).filter((p) => p.id !== photoId);
  return {
    ...session,
    clarifiedPhotos: list,
    mediaTombstones: [...(session.mediaTombstones || []), { kind: 'clarified', id: photoId }],
  };
}

/** Reordering changes presentation only: child references and overlays retain stable IDs. */
export function reorderWidePhoto(session, photoId, targetId) {
  const list = normalizeWidePhotos(session),
    from = list.findIndex((p) => p.id === photoId),
    to = list.findIndex((p) => p.id === targetId);
  if (from < 0 || to < 0 || from === to) return session;
  const clarifiedPhotos = normalizeClarifiedPhotos(session);
  const [photo] = list.splice(from, 1);
  list.splice(to, 0, photo);
  return { ...withWidePhotos(session, list), clarifiedPhotos };
}
