/** Durable private journal. Uncertain sends are never submitted a second time. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { inspectImageDataUrl } from '../js/domain/mediaPolicy.js';
import { isPhotoId, MAX_MEASUREMENT_IMAGE_BYTES } from '../js/domain/measurementPhotos.js';
import { clarifyMeasurementPhotoToLineDrawing } from '../js/domain/xaiClient.js';

const MAX_MEASUREMENT_PIXELS = 16_000_000;

const safeSession = (value) => typeof value === 'string' && /^[A-Za-z0-9._-]{6,80}$/.test(value);
const safeStem = (rid) =>
  /^[A-Za-z0-9._-]{1,80}$/.test(rid) && !rid.includes('..')
    ? rid
    : `${rid.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 24)}_${hash(rid).slice(0, 24)}`;
const hash = (value) => createHash('sha256').update(value).digest('hex');
const JOB_TTL_MS = 86_400_000;

function decodeBase64DataUrl(dataUrl) {
  const comma = String(dataUrl || '').indexOf(',');
  return Buffer.from(comma >= 0 ? dataUrl.slice(comma + 1) : '', 'base64');
}

export function rasterDimensions(bytes, mime) {
  if (mime === 'image/webp' && bytes.toString('ascii', 8, 12) === 'WEBP') {
    for (let p = 12; p + 8 <= bytes.length;) {
      const kind = bytes.toString('ascii', p, p + 4),
        length = bytes.readUInt32LE(p + 4),
        s = p + 8;
      if (s + length > bytes.length) break;
      if (kind === 'VP8X' && length >= 10)
        return { width: 1 + bytes.readUIntLE(s + 4, 3), height: 1 + bytes.readUIntLE(s + 7, 3) };
      if (kind === 'VP8L' && length >= 5 && bytes[s] === 0x2f) {
        const bits = bytes.readUInt32LE(s + 1);
        return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >>> 14) & 0x3fff) };
      }
      if (kind === 'VP8 ' && length >= 10 && bytes.toString('hex', s + 3, s + 6) === '9d012a')
        return {
          width: bytes.readUInt16LE(s + 6) & 0x3fff,
          height: bytes.readUInt16LE(s + 8) & 0x3fff,
        };
      p = s + length + (length % 2);
    }
  }
  if (mime === 'image/png' && bytes.length >= 24)
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  if (mime === 'image/jpeg') {
    let pos = 2;
    while (pos + 9 < bytes.length) {
      if (bytes[pos] !== 255) break;
      const marker = bytes[pos + 1],
        length = bytes.readUInt16BE(pos + 2);
      if ([192, 193, 194].includes(marker))
        return { width: bytes.readUInt16BE(pos + 7), height: bytes.readUInt16BE(pos + 5) };
      if (length < 2) break;
      pos += length + 2;
    }
  }
  throw new Error('Formato/dimensões do raster não suportados.');
}

function clientErr(message, status = 400) {
  return Object.assign(new Error(message), { status, expose: true });
}

export function createMeasurementPhotoJobs(rootDir, options = {}) {
  const root = path.resolve(rootDir),
    running = new Map(),
    queuedArgs = new Map(),
    maxConcurrent = Math.max(1, Number(options.maxConcurrent) || 2);
  let queue = Promise.resolve();
  const locked = (fn) => {
    const task = queue.then(fn);
    queue = task.catch(() => {});
    return task;
  };
  const provider = options.provider || clarifyMeasurementPhotoToLineDrawing;
  const filename = (sid, rid, suffix) => {
    if (!safeSession(sid) || !isPhotoId(rid)) throw clientErr('ID de job inválido.', 400);
    return path.join(root, `${sid}.${safeStem(rid)}.${suffix}`);
  };
  async function write(job) {
    const file = filename(job.sessionId, job.requestId, 'json'),
      temp = file + '.' + randomUUID() + '.tmp';
    await fs.writeFile(temp, JSON.stringify(job));
    await fs.rename(temp, file);
    if (options.saveJournal) await options.saveJournal(job);
  }
  async function read(sid, rid) {
    filename(sid, rid, 'json');
    if (options.loadJournal) {
      const stored = await options.loadJournal(sid, rid);
      if (stored) return stored;
    }
    try {
      return JSON.parse(await fs.readFile(filename(sid, rid, 'json'), 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }
  async function removeRasters(job, suffixes = ['source', 'result']) {
    await Promise.all(
      suffixes.map((suffix) =>
        fs.unlink(filename(job.sessionId, job.requestId, suffix)).catch((error) => {
          if (error.code !== 'ENOENT') throw error;
        })
      )
    );
  }
  const deleted = async (sid) => options.isDeleted && (await options.isDeleted(sid));
  const publicJob = (j) => ({
    requestId: j.requestId,
    sessionId: j.sessionId,
    photoId: j.photoId,
    sourceSha256: j.sourceSha256,
    state: j.state,
    modelRequested: j.modelRequested,
    modelReturned: j.modelReturned,
    promptVersion: 'measurement-line-drawing-v1',
    error: j.error || null,
  });

  function drainNextQueued() {
    if (running.size >= maxConcurrent) return;
    for (const [key, entry] of queuedArgs.entries()) {
      if (running.size >= maxConcurrent) break;
      if (running.has(key)) continue;
      queuedArgs.delete(key);
      start(entry.job, entry.clientOpts);
    }
  }

  function start(job, clientOpts) {
    const key = job.sessionId + ':' + job.requestId;
    if (running.has(key)) return;
    if (running.size >= maxConcurrent || options.canStartUpstream?.() === false) {
      queuedArgs.set(key, { job, clientOpts });
      return;
    }
    options.onUpstreamStart?.();
    running.set(key, true);
    // execute catches and journals failures; a journal I/O failure leaves sending for safe recovery.
    void execute(job, clientOpts)
      .catch(() => {})
      .finally(() => {
        running.delete(key);
        options.onUpstreamEnd?.();
        drainNextQueued();
      });
  }

  async function execute(job, clientOpts) {
    try {
      const allowed = await locked(async () => {
        const latest = await read(job.sessionId, job.requestId);
        if (latest?.state !== 'queued') return false;
        if (await deleted(job.sessionId)) {
          job.state = 'cancelled';
          await write(job);
          await removeRasters(job);
          return false;
        }
        job.state = 'sending';
        job.updatedAt = new Date().toISOString();
        await write(job);
        return true;
      });
      if (!allowed) return;
      const source = await fs.readFile(filename(job.sessionId, job.requestId, 'source'));
      const controller = new AbortController(),
        timeout = setTimeout(() => controller.abort(), 120000);
      timeout.unref?.();
      let result;
      try {
        const fetchImpl = clientOpts.fetchImpl || fetch;
        result = await provider(`data:${job.mime};base64,${source.toString('base64')}`, {
          ...clientOpts,
          fetchImpl: (url, init) => fetchImpl(url, { ...init, signal: controller.signal }),
        });
      } finally {
        clearTimeout(timeout);
      }
      const inspected = inspectImageDataUrl(result.dataUrl, { maxBytes: 12 * 1024 * 1024 });
      if (!inspected.ok) throw new Error('Raster inválido.');
      const bytes = decodeBase64DataUrl(result.dataUrl),
        dimensions = rasterDimensions(bytes, inspected.mime);
      if (
        !dimensions.width ||
        !dimensions.height ||
        dimensions.width * dimensions.height > 16000000
      )
        throw new Error('Raster acima de 16 megapixels.');
      await locked(async () => {
        const latest = await read(job.sessionId, job.requestId);
        if (latest?.state === 'cancelled' || (await deleted(job.sessionId))) {
          job.state = 'cancelled';
          await write(job);
          await removeRasters(job);
          return;
        }
        await fs.writeFile(filename(job.sessionId, job.requestId, 'result'), bytes);
        Object.assign(job, {
          state: 'ready',
          resultMime: inspected.mime,
          modelRequested: result.modelRequested,
          modelReturned: result.modelReturned,
          updatedAt: new Date().toISOString(),
        });
        await write(job);
        await removeRasters(job, ['source']);
      });
    } catch (error) {
      await locked(async () => {
        const latest = await read(job.sessionId, job.requestId);
        if (latest?.state === 'cancelled') return;
        job.state = ['XAI_EDIT_REJECTED', 'XAI_NOT_CONFIGURED'].includes(error.code)
          ? 'failed'
          : 'outcome_unknown';
        job.error = 'A geração não foi concluída. Consulte o estado antes de tentar outra geração.';
        job.updatedAt = new Date().toISOString();
        await write(job);
        await removeRasters(job, ['source']);
      });
    }
  }

  async function status(sid, rid, clientOpts) {
    const j = await read(sid, rid);
    if (!j) throw clientErr('Job não encontrado.', 404);
    if (await deleted(sid)) {
      j.state = 'cancelled';
      await write(j);
      await removeRasters(j);
      throw clientErr('Sessão excluída.', 410);
    }
    if (j.state === 'sending' && !running.has(sid + ':' + rid)) {
      j.state = 'outcome_unknown';
      j.updatedAt = new Date().toISOString();
      await write(j);
      await removeRasters(jobFromRecord(j, sid, rid), ['source']);
    }
    if (j.state === 'queued') start(j, clientOpts);
    if (j.state === 'ready' && Date.now() - Date.parse(j.updatedAt) > JOB_TTL_MS) {
      j.state = 'expired';
      await write(j);
      await removeRasters(j);
    }
    return j;
  }

  function jobFromRecord(j, sid, rid) {
    return {
      ...j,
      sessionId: j.sessionId || sid,
      requestId: j.requestId || rid,
    };
  }

  async function purgeSession(sid) {
    if (!safeSession(sid)) return;
    let names = [];
    try {
      names = await fs.readdir(root);
    } catch (error) {
      if (error.code === 'ENOENT') return;
      throw error;
    }
    const prefix = `${sid}.`;
    for (const name of names) {
      if (!name.startsWith(prefix)) continue;
      await fs.unlink(path.join(root, name)).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
      });
    }
    for (const key of queuedArgs.keys()) {
      if (key.startsWith(`${sid}:`)) queuedArgs.delete(key);
    }
  }

  return {
    purgeSession: (sid) => locked(() => purgeSession(sid)),
    create(body, clientOpts = {}) {
      return locked(async () => {
        await fs.mkdir(root, { recursive: true });
        if (!safeSession(body?.sessionId)) throw clientErr('Identidade do job inválida.', 400);
        for (const field of ['requestId', 'photoId', 'sourceAssetId'])
          if (!isPhotoId(body?.[field])) throw clientErr('Identidade do job inválida.', 400);
        if (await deleted(body.sessionId)) throw clientErr('Sessão excluída.', 410);
        const inspected = inspectImageDataUrl(body.sourceDataUrl, {
          maxBytes: MAX_MEASUREMENT_IMAGE_BYTES,
        });
        if (!inspected.ok) throw clientErr('Imagem de origem inválida.', 400);
        const bytes = decodeBase64DataUrl(body.sourceDataUrl);
        const dims = rasterDimensions(bytes, inspected.mime);
        if (
          !dims ||
          dims.width < 1 ||
          dims.height < 1 ||
          dims.width * dims.height > MAX_MEASUREMENT_PIXELS
        )
          throw clientErr('Dimensões de imagem inválidas.', 400);
        if (hash(bytes) !== body.sourceSha256) throw clientErr('Hash de origem divergente.', 400);
        const parameterHash = hash(
          JSON.stringify([
            body.sessionId,
            body.photoId,
            body.sourceAssetId,
            body.sourceSha256,
            'measurement-line-drawing-v1',
          ])
        );
        const existing = await read(body.sessionId, body.requestId);
        if (existing) {
          if (existing.parameterHash !== parameterHash)
            throw clientErr('Request ID reutilizado com outra origem.', 409);
          return publicJob(await status(body.sessionId, body.requestId, clientOpts));
        }
        const nowMs = Date.now();
        for (const name of await fs.readdir(root)) {
          if (!name.endsWith('.json')) continue;
          let j;
          try {
            j = JSON.parse(await fs.readFile(path.join(root, name), 'utf8'));
          } catch {
            continue;
          }
          if (!j || typeof j !== 'object') continue;
          const jobKey = `${j.sessionId}:${j.requestId}`;
          if (
            j.state === 'sending' &&
            !running.has(jobKey) &&
            safeSession(j.sessionId) &&
            isPhotoId(j.requestId)
          ) {
            j.state = 'outcome_unknown';
            j.updatedAt = new Date().toISOString();
            await write(j).catch(() => {});
            await removeRasters(j, ['source']).catch(() => {});
          }
          if (
            j.state === 'ready' &&
            nowMs - (Date.parse(j.updatedAt || '') || 0) > JOB_TTL_MS &&
            safeSession(j.sessionId) &&
            isPhotoId(j.requestId)
          ) {
            j.state = 'expired';
            await write(j).catch(() => {});
            await removeRasters(j).catch(() => {});
          }
          if (
            j.sessionId === body.sessionId &&
            j.photoId === body.photoId &&
            ['queued', 'sending'].includes(j.state)
          )
            throw clientErr('Já existe uma geração pendente para esta foto.', 409);
        }
        if (running.size >= maxConcurrent) throw clientErr('Aguarde a geração em andamento.', 429);
        const job = {
          sessionId: body.sessionId,
          requestId: body.requestId,
          photoId: body.photoId,
          sourceAssetId: body.sourceAssetId,
          sourceSha256: body.sourceSha256,
          parameterHash,
          mime: inspected.mime,
          state: 'queued',
          updatedAt: new Date().toISOString(),
        };
        await fs.writeFile(filename(job.sessionId, job.requestId, 'source'), bytes, { flag: 'wx' });
        await write(job);
        start(job, clientOpts);
        return publicJob(job);
      });
    },
    get(sid, rid, clientOpts = {}) {
      return locked(async () => publicJob(await status(sid, rid, clientOpts)));
    },
    result(sid, rid) {
      return locked(async () => {
        const j = await status(sid, rid, {});
        if (j.state !== 'ready') throw clientErr('Resultado indisponível.', 409);
        return { mime: j.resultMime, bytes: await fs.readFile(filename(sid, rid, 'result')) };
      });
    },
    cancel(sid, rid) {
      return locked(async () => {
        const j = await read(sid, rid);
        if (!j) return;
        queuedArgs.delete(`${sid}:${rid}`);
        j.state = 'cancelled';
        await write(j);
        await removeRasters(j);
        return publicJob(j);
      });
    },
  };
}
