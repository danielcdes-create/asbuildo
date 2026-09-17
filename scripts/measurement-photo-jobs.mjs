/** Durable private journal. Uncertain sends are never submitted a second time. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { inspectImageDataUrl } from '../js/domain/mediaPolicy.js';
import { clarifyMeasurementPhotoToLineDrawing } from '../js/domain/xaiClient.js';
const safe = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{6,80}$/.test(value);
const hash = (value) => createHash('sha256').update(value).digest('hex');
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
export function createMeasurementPhotoJobs(rootDir, options = {}) {
  const root = path.resolve(rootDir),
    running = new Map();
  let queue = Promise.resolve();
  const locked = (fn) => {
    const task = queue.then(fn);
    queue = task.catch(() => {});
    return task;
  };
  const provider = options.provider || clarifyMeasurementPhotoToLineDrawing;
  const filename = (sid, rid, suffix) => {
    if (!safe(sid) || !safe(rid)) throw new Error('ID de job inválido.');
    return path.join(root, `${sid}.${rid}.${suffix}`);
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
  async function removeRasters(job) {
    await Promise.all(
      ['source', 'result'].map((suffix) =>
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
  function start(job, clientOpts) {
    const key = job.sessionId + ':' + job.requestId;
    if (running.has(key) || running.size >= 2) return;
    running.set(key, true);
    // execute catches and journals failures; a journal I/O failure leaves sending for safe recovery.
    void execute(job, clientOpts)
      .catch(() => {})
      .finally(() => running.delete(key));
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
      const bytes = Buffer.from(result.dataUrl.split(',')[1], 'base64'),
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
        await fs.unlink(filename(job.sessionId, job.requestId, 'source')).catch(() => {});
      });
    } catch (error) {
      await locked(async () => {
        const latest = await read(job.sessionId, job.requestId);
        if (latest?.state === 'cancelled') return;
        job.state = ['XAI_EDIT_REJECTED', 'XAI_NOT_CONFIGURED'].includes(error.code)
          ? 'failed'
          : 'outcome_unknown';
        job.error = 'A geração não foi concluída. Consulte o estado antes de tentar outra geração.';
        await write(job);
      });
    }
  }
  async function status(sid, rid, clientOpts) {
    const j = await read(sid, rid);
    if (!j) throw Object.assign(new Error('Job não encontrado.'), { status: 404 });
    if (await deleted(sid)) {
      j.state = 'cancelled';
      await write(j);
      await removeRasters(j);
      throw Object.assign(new Error('Sessão excluída.'), { status: 410 });
    }
    if (j.state === 'sending' && !running.has(sid + ':' + rid)) {
      j.state = 'outcome_unknown';
      await write(j);
    }
    if (j.state === 'queued') start(j, clientOpts);
    if (j.state === 'ready' && Date.now() - Date.parse(j.updatedAt) > 86400000) {
      j.state = 'expired';
      await write(j);
      await removeRasters(j);
    }
    return j;
  }
  return {
    create(body, clientOpts = {}) {
      return locked(async () => {
        await fs.mkdir(root, { recursive: true });
        for (const field of ['sessionId', 'requestId', 'photoId', 'sourceAssetId'])
          if (!safe(body[field])) throw new Error('Identidade do job inválida.');
        if (await deleted(body.sessionId))
          throw Object.assign(new Error('Sessão excluída.'), { status: 410 });
        const inspected = inspectImageDataUrl(body.sourceDataUrl);
        if (!inspected.ok) throw new Error('Imagem de origem inválida.');
        const bytes = Buffer.from(body.sourceDataUrl.split(',')[1], 'base64');
        if (hash(bytes) !== body.sourceSha256) throw new Error('Hash de origem divergente.');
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
            throw Object.assign(new Error('Request ID reutilizado com outra origem.'), {
              status: 409,
            });
          return publicJob(await status(body.sessionId, body.requestId, clientOpts));
        }
        for (const name of await fs.readdir(root)) {
          if (!name.endsWith('.json')) continue;
          const j = JSON.parse(await fs.readFile(path.join(root, name), 'utf8'));
          if (
            j.sessionId === body.sessionId &&
            j.photoId === body.photoId &&
            ['queued', 'sending'].includes(j.state)
          )
            throw Object.assign(new Error('Já existe uma geração pendente para esta foto.'), {
              status: 409,
            });
        }
        if (running.size >= 2)
          throw Object.assign(new Error('Aguarde a geração em andamento.'), { status: 429 });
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
        if (j.state !== 'ready')
          throw Object.assign(new Error('Resultado indisponível.'), { status: 409 });
        return { mime: j.resultMime, bytes: await fs.readFile(filename(sid, rid, 'result')) };
      });
    },
    cancel(sid, rid) {
      return locked(async () => {
        const j = await read(sid, rid);
        if (!j) return;
        j.state = 'cancelled';
        await write(j);
        await removeRasters(j);
        return publicJob(j);
      });
    },
  };
}
