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
const JOB_DISK_CAPACITY_BYTES = 256 * 1024 * 1024;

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
    activeByPhoto = new Map(),
    readyDeadlines = new Map(),
    maxConcurrent = Math.max(1, Number(options.maxConcurrent) || 2);
  let initialized = false;
  let fsReadCount = 0;
  let queue = Promise.resolve();
  const locked = (fn) => {
    const task = queue.then(fn);
    queue = task.catch(() => {});
    return task;
  };
  const provider = options.provider || clarifyMeasurementPhotoToLineDrawing;
  const activeIndexFile = () => path.join(root, 'active-jobs.json');
  const sessionDir = (sid) => {
    if (!safeSession(sid)) throw clientErr('ID de job inválido.', 400);
    const prefix = sid.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
    return path.join(root, 'sessions', `${prefix}_${hash(sid).slice(0, 32)}`);
  };
  const filename = (sid, rid, suffix) => {
    if (!safeSession(sid) || !isPhotoId(rid)) throw clientErr('ID de job inválido.', 400);
    return path.join(sessionDir(sid), `${safeStem(rid)}.${suffix}`);
  };
  const legacyFilename = (sid, rid, suffix) => {
    if (!safeSession(sid) || !isPhotoId(rid)) throw clientErr('ID de job inválido.', 400);
    return path.join(root, `${sid}.${safeStem(rid)}.${suffix}`);
  };
  async function trackedReadFile(targetPath, enc) {
    fsReadCount += 1;
    return enc ? fs.readFile(targetPath, enc) : fs.readFile(targetPath);
  }
  async function persistActiveIndex() {
    await fs.mkdir(root, { recursive: true });
    const entries = [...activeByPhoto.entries()].map(([photoKey, requestId]) => {
      const sep = photoKey.indexOf('\0');
      return {
        sessionId: photoKey.slice(0, sep),
        photoId: photoKey.slice(sep + 1),
        requestId,
      };
    });
    const ready = [...readyDeadlines.entries()].map(([readyKey, updatedAtMs]) => {
      const sep = readyKey.indexOf('\0');
      return {
        sessionId: readyKey.slice(0, sep),
        requestId: readyKey.slice(sep + 1),
        updatedAtEpoch: Math.floor(updatedAtMs / 1000),
      };
    });
    const file = activeIndexFile(),
      temp = `${file}.${randomUUID()}.tmp`;
    await fs.writeFile(temp, JSON.stringify({ entries, hasReadyIndex: true, ready }));
    await fs.rename(temp, file);
  }
  async function syncJobIndex(job) {
    const pKey = `${job.sessionId}\0${job.photoId}`;
    const rKey = `${job.sessionId}\0${job.requestId}`;
    let indexChanged = false;
    if (job.state === 'queued' || job.state === 'sending') {
      if (activeByPhoto.get(pKey) !== job.requestId) {
        activeByPhoto.set(pKey, job.requestId);
        indexChanged = true;
      }
      if (readyDeadlines.delete(rKey)) indexChanged = true;
    } else {
      if (activeByPhoto.get(pKey) === job.requestId) {
        activeByPhoto.delete(pKey);
        indexChanged = true;
      }
      if (job.state === 'ready') {
        const tsMs = Date.parse(job.updatedAt || '') || Date.now();
        if (readyDeadlines.get(rKey) !== tsMs) {
          readyDeadlines.set(rKey, tsMs);
          indexChanged = true;
        }
      } else if (readyDeadlines.delete(rKey)) {
        indexChanged = true;
      }
    }
    if (indexChanged) {
      await persistActiveIndex().catch(() => {});
    }
  }
  async function ensureIndexInitialized() {
    if (initialized) return;
    initialized = true;
    await fs.mkdir(root, { recursive: true });
    try {
      const raw = JSON.parse(await trackedReadFile(activeIndexFile(), 'utf8'));
      if (Array.isArray(raw?.entries)) {
        let dirty = false;
        for (const item of raw.entries) {
          if (
            !safeSession(item?.sessionId) ||
            !isPhotoId(item?.photoId) ||
            !isPhotoId(item?.requestId)
          ) {
            dirty = true;
            continue;
          }
          const j = await read(item.sessionId, item.requestId).catch(() => null);
          if (!j) {
            dirty = true;
            continue;
          }
          if (j.state === 'sending' && !running.has(`${j.sessionId}:${j.requestId}`)) {
            j.state = 'outcome_unknown';
            j.updatedAt = new Date().toISOString();
            await write(j).catch(() => {});
            await removeRasters(jobFromRecord(j, item.sessionId, item.requestId), ['source']).catch(
              () => {}
            );
            dirty = true;
          } else if (j.state === 'queued') {
            activeByPhoto.set(`${item.sessionId}\0${item.photoId}`, item.requestId);
          } else {
            dirty = true;
            if (j.state === 'ready') {
              readyDeadlines.set(
                `${item.sessionId}\0${item.requestId}`,
                Date.parse(j.updatedAt || '') || Date.now()
              );
            }
          }
        }
        if (raw.hasReadyIndex && Array.isArray(raw.ready)) {
          for (const r of raw.ready) {
            if (safeSession(r?.sessionId) && isPhotoId(r?.requestId)) {
              const epochMs = Number(r.updatedAtEpoch || 0) * 1000 || Date.now();
              readyDeadlines.set(`${r.sessionId}\0${r.requestId}`, epochMs);
            } else {
              dirty = true;
            }
          }
        } else {
          dirty = true;
          const scanDirs = [root];
          try {
            const subdirs = await fs.readdir(path.join(root, 'sessions'), { withFileTypes: true });
            for (const entry of subdirs) {
              if (entry.isDirectory()) scanDirs.push(path.join(root, 'sessions', entry.name));
            }
          } catch {
            /* no sessions dir yet */
          }
          for (const dirPath of scanDirs) {
            const names = await fs.readdir(dirPath).catch(() => []);
            for (const name of names) {
              if (!name.endsWith('.result')) continue;
              try {
                const jsonFile = path.join(dirPath, `${name.slice(0, -'.result'.length)}.json`);
                const j = JSON.parse(await trackedReadFile(jsonFile, 'utf8'));
                if (j?.state === 'ready' && safeSession(j.sessionId) && isPhotoId(j.requestId)) {
                  readyDeadlines.set(
                    `${j.sessionId}\0${j.requestId}`,
                    Date.parse(j.updatedAt || '') || Date.now()
                  );
                }
              } catch {
                /* ignore unreadable file */
              }
            }
          }
        }
        if (dirty) await persistActiveIndex().catch(() => {});
        return;
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    // One-time migration when active-jobs.json does not exist yet
    const scanDirs = [root];
    try {
      const subdirs = await fs.readdir(path.join(root, 'sessions'), { withFileTypes: true });
      for (const entry of subdirs) {
        if (entry.isDirectory()) scanDirs.push(path.join(root, 'sessions', entry.name));
      }
    } catch {
      /* no sessions dir yet */
    }
    for (const dirPath of scanDirs) {
      let names;
      try {
        names = await fs.readdir(dirPath);
      } catch {
        continue;
      }
      for (const name of names) {
        if (!name.endsWith('.json') || name === 'active-jobs.json') continue;
        try {
          const j = JSON.parse(await trackedReadFile(path.join(dirPath, name), 'utf8'));
          if (!j || !safeSession(j.sessionId) || !isPhotoId(j.requestId)) continue;
          if (j.state === 'sending' && !running.has(`${j.sessionId}:${j.requestId}`)) {
            j.state = 'outcome_unknown';
            j.updatedAt = new Date().toISOString();
            await write(j).catch(() => {});
            await removeRasters(j, ['source']).catch(() => {});
          } else if (j.state === 'queued' && isPhotoId(j.photoId)) {
            activeByPhoto.set(`${j.sessionId}\0${j.photoId}`, j.requestId);
          } else if (j.state === 'ready') {
            readyDeadlines.set(
              `${j.sessionId}\0${j.requestId}`,
              Date.parse(j.updatedAt || '') || Date.now()
            );
          }
        } catch {
          /* ignore unreadable file */
        }
      }
    }
    await persistActiveIndex().catch(() => {});
  }
  async function writeIntent(intent) {
    const sdir = sessionDir(intent.sessionId);
    await fs.mkdir(sdir, { recursive: true });
    const file = filename(intent.sessionId, intent.requestId, 'intent'),
      temp = `${file}.${randomUUID()}.tmp`;
    await fs.writeFile(temp, JSON.stringify(intent));
    await fs.rename(temp, file);
  }
  async function readIntent(sid, rid) {
    try {
      return JSON.parse(await trackedReadFile(filename(sid, rid, 'intent'), 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }
  async function clearIntentAndSourceTemps(sid, rid) {
    await fs.unlink(filename(sid, rid, 'intent')).catch(() => {});
    const sdir = sessionDir(sid);
    const stemPrefix = `${safeStem(rid)}.source.`;
    try {
      const names = await fs.readdir(sdir);
      for (const name of names) {
        if (name.startsWith(stemPrefix) && name.endsWith('.tmp')) {
          await fs.unlink(path.join(sdir, name)).catch(() => {});
        }
      }
    } catch {
      /* ignore missing sdir */
    }
  }
  async function write(job) {
    await fs.mkdir(sessionDir(job.sessionId), { recursive: true });
    const file = filename(job.sessionId, job.requestId, 'json'),
      temp = file + '.' + randomUUID() + '.tmp';
    await fs.writeFile(temp, JSON.stringify(job));
    await fs.rename(temp, file);
    try {
      const legacyJson = JSON.parse(
        await trackedReadFile(legacyFilename(job.sessionId, job.requestId, 'json'), 'utf8')
      );
      if (legacyJson?.sessionId === job.sessionId && legacyJson?.requestId === job.requestId) {
        await fs.unlink(legacyFilename(job.sessionId, job.requestId, 'json')).catch(() => {});
      }
    } catch {
      /* no legacy json to clean */
    }
    if (options.saveJournal) await options.saveJournal(job);
    await syncJobIndex(job);
  }
  async function read(sid, rid) {
    filename(sid, rid, 'json');
    if (options.loadJournal) {
      const stored = await options.loadJournal(sid, rid);
      if (stored && stored.sessionId === sid && stored.requestId === rid) return stored;
    }
    try {
      return JSON.parse(await trackedReadFile(filename(sid, rid, 'json'), 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    try {
      const legacy = JSON.parse(await trackedReadFile(legacyFilename(sid, rid, 'json'), 'utf8'));
      return legacy?.sessionId === sid && legacy?.requestId === rid ? legacy : null;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    // Reconcile recoverable intent if source bytes were already promoted before interruption (AUD-15)
    const intent = await readIntent(sid, rid);
    if (intent && intent.sessionId === sid && intent.requestId === rid) {
      try {
        const srcBytes = await trackedReadFile(filename(sid, rid, 'source'));
        if (hash(srcBytes) === intent.sourceSha256) {
          const recovered = { ...intent, state: 'queued', updatedAt: new Date().toISOString() };
          await write(recovered);
          await clearIntentAndSourceTemps(sid, rid);
          return recovered;
        }
      } catch {
        /* source not promoted yet; POST create retry will complete it */
      }
    }
    return null;
  }
  async function readRaster(sid, rid, suffix) {
    try {
      return await trackedReadFile(filename(sid, rid, suffix));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return await trackedReadFile(legacyFilename(sid, rid, suffix));
    }
  }
  async function removeRasters(job, suffixes = ['source', 'result']) {
    let legacyForeign = false;
    try {
      const legacy = JSON.parse(
        await fs.readFile(legacyFilename(job.sessionId, job.requestId, 'json'), 'utf8')
      );
      legacyForeign = legacy?.sessionId !== job.sessionId || legacy?.requestId !== job.requestId;
    } catch {
      legacyForeign = false;
    }
    await Promise.all(
      suffixes.flatMap((suffix) => {
        const ops = [
          fs.unlink(filename(job.sessionId, job.requestId, suffix)).catch((error) => {
            if (error.code !== 'ENOENT') throw error;
          }),
        ];
        if (!legacyForeign) {
          ops.push(
            fs.unlink(legacyFilename(job.sessionId, job.requestId, suffix)).catch((error) => {
              if (error.code !== 'ENOENT') throw error;
            })
          );
        }
        return ops;
      })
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
      const source = await readRaster(job.sessionId, job.requestId, 'source');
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
        await enforceRasterQuota(bytes.length);
        await fs.mkdir(sessionDir(job.sessionId), { recursive: true });
        const resFile = filename(job.sessionId, job.requestId, 'result');
        const tmpRes = `${resFile}.${randomUUID()}.tmp`;
        await fs.writeFile(tmpRes, bytes);
        await fs.rename(tmpRes, resFile);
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

  async function expireReadyRaster(key) {
    const [sid, rid] = key.split('\0');
    const job = await read(sid, rid);
    await removeRasters(jobFromRecord(job || {}, sid, rid));
    if (job?.state === 'ready') {
      job.state = 'expired';
      await write(job);
    }
    readyDeadlines.delete(key);
    return job?.state === 'expired';
  }

  async function rasterBytesOnDisk(dir, includeSessions = false) {
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
      return [];
    });
    let bytes = 0;
    for (const entry of entries) {
      const entryPath = path.join(dir, entry.name);
      if (entry.isDirectory() && includeSessions && entry.name === 'sessions') {
        for (const room of await fs.readdir(entryPath, { withFileTypes: true })) {
          if (room.isDirectory()) bytes += await rasterBytesOnDisk(path.join(entryPath, room.name));
        }
      } else if (entry.isFile() && /\.(?:source|result)(?:\.[^.]+\.tmp)?$/.test(entry.name)) {
        bytes += (await fs.stat(entryPath)).size;
      }
    }
    return bytes;
  }

  async function enforceRasterQuota(incomingBytes) {
    let used = await rasterBytesOnDisk(root, true);
    if (used + incomingBytes <= JOB_DISK_CAPACITY_BYTES) return;
    for (const [key] of [...readyDeadlines].sort((a, b) => a[1] - b[1])) {
      try {
        await expireReadyRaster(key);
      } catch {
        continue;
      }
      used = await rasterBytesOnDisk(root, true);
      if (used + incomingBytes <= JOB_DISK_CAPACITY_BYTES) return;
    }
    throw clientErr('Cota temporária de armazenamento de fotos da fila atingida.', 429);
  }

  async function sweepExpiredBatch(maxBatch = 8) {
    await ensureIndexInitialized();
    const nowMs = Date.now();
    const candidates = [];
    for (const [rKey, ts] of readyDeadlines.entries()) {
      if (nowMs - ts > JOB_TTL_MS) {
        candidates.push(rKey);
        if (candidates.length >= maxBatch) break;
      }
    }
    let expiredCount = 0;
    for (const rKey of candidates) {
      try {
        if (await expireReadyRaster(rKey)) expiredCount += 1;
      } catch {
        /* ignore missing/unreadable record */
      }
    }
    return expiredCount;
  }

  async function purgeSession(sid) {
    if (!safeSession(sid)) return;
    let activeChanged = false;
    for (const key of [...activeByPhoto.keys()]) {
      if (key.startsWith(`${sid}\0`)) {
        activeByPhoto.delete(key);
        activeChanged = true;
      }
    }
    for (const key of [...readyDeadlines.keys()]) {
      if (key.startsWith(`${sid}\0`)) readyDeadlines.delete(key);
    }
    if (activeChanged && initialized) {
      await persistActiveIndex().catch(() => {});
    }
    await fs.rm(sessionDir(sid), { recursive: true, force: true }).catch(() => {});
    let names;
    try {
      names = await fs.readdir(root);
    } catch (error) {
      if (error.code === 'ENOENT') return;
      throw error;
    }
    for (const name of names) {
      if (!name.endsWith('.json') || name === 'active-jobs.json') continue;
      let rec;
      try {
        rec = JSON.parse(await trackedReadFile(path.join(root, name), 'utf8'));
      } catch {
        continue;
      }
      if (rec?.sessionId === sid && isPhotoId(rec?.requestId)) {
        for (const suffix of ['source', 'result', 'json']) {
          await fs.unlink(legacyFilename(rec.sessionId, rec.requestId, suffix)).catch((error) => {
            if (error.code !== 'ENOENT') throw error;
          });
        }
      }
    }
    for (const key of queuedArgs.keys()) {
      if (key.startsWith(`${sid}:`)) queuedArgs.delete(key);
    }
  }

  return {
    fsReadCount: () => fsReadCount,
    sweepExpiredBatch: (maxBatch = 8) => locked(() => sweepExpiredBatch(maxBatch)),
    purgeSession: (sid) => locked(() => purgeSession(sid)),
    create(body, clientOpts = {}) {
      return locked(async () => {
        await ensureIndexInitialized();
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
        const intent = await readIntent(body.sessionId, body.requestId);
        if (intent && intent.parameterHash !== parameterHash) {
          throw clientErr('Request ID reutilizado com outra origem.', 409);
        }

        // O(1) active-by-photo check (AUD-24): never scan historical completed jobs
        const pKey = `${body.sessionId}\0${body.photoId}`;
        const activeRid = activeByPhoto.get(pKey);
        if (activeRid && activeRid !== body.requestId) {
          try {
            const activeRec = await status(body.sessionId, activeRid, clientOpts);
            if (activeRec.state === 'queued' || activeRec.state === 'sending') {
              throw clientErr('Já existe uma geração pendente para esta foto.', 409);
            }
          } catch (err) {
            if (err?.status === 409) throw err;
          }
          activeByPhoto.delete(pKey);
          await persistActiveIndex().catch(() => {});
        }

        if (running.size + queuedArgs.size >= maxConcurrent * 2)
          throw clientErr('Aguarde a geração em andamento.', 429);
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
        const sdir = sessionDir(body.sessionId);
        await fs.mkdir(sdir, { recursive: true });
        const srcFile = filename(job.sessionId, job.requestId, 'source');
        let reuseExistingSource = false;
        try {
          const existingBytes = await trackedReadFile(srcFile);
          if (existingBytes.length > 0 && hash(existingBytes) !== body.sourceSha256) {
            throw clientErr('Request ID reutilizado com outra origem.', 409);
          }
          if (existingBytes.length > 0) reuseExistingSource = true;
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }

        if (!reuseExistingSource) await enforceRasterQuota(bytes.length);
        // 1. Persist recoverable intent before promoting `.source` (AUD-15)
        await writeIntent(job);
        const stemPrefix = `${safeStem(job.requestId)}.source.`;
        const names = await fs.readdir(sdir).catch(() => []);
        for (const name of names) {
          if (name.startsWith(stemPrefix) && name.endsWith('.tmp')) {
            await fs.unlink(path.join(sdir, name)).catch(() => {});
          }
        }
        // 2. Promote `.source` atomically if not already verified on disk
        if (!reuseExistingSource) {
          const tmpSrc = `${srcFile}.${randomUUID()}.tmp`;
          await fs.writeFile(tmpSrc, bytes);
          await fs.rename(tmpSrc, srcFile);
        }
        // 3. Commit durable `.json` record and clear temporary intent
        await write(job);
        await clearIntentAndSourceTemps(job.sessionId, job.requestId);
        start(job, clientOpts);
        void locked(() => sweepExpiredBatch(8)).catch(() => {});
        return publicJob(job);
      });
    },
    get(sid, rid, clientOpts = {}) {
      return locked(async () => {
        await ensureIndexInitialized();
        return publicJob(await status(sid, rid, clientOpts));
      });
    },
    result(sid, rid) {
      return locked(async () => {
        await ensureIndexInitialized();
        const j = await status(sid, rid, {});
        if (j.state !== 'ready') throw clientErr('Resultado indisponível.', 409);
        return { mime: j.resultMime, bytes: await readRaster(sid, rid, 'result') };
      });
    },
    cancel(sid, rid) {
      return locked(async () => {
        await ensureIndexInitialized();
        const j = await read(sid, rid);
        if (!j) return;
        queuedArgs.delete(`${sid}:${rid}`);
        j.state = 'cancelled';
        await write(j);
        await clearIntentAndSourceTemps(sid, rid);
        await removeRasters(j);
        return publicJob(j);
      });
    },
    ack(sid, rid) {
      return locked(async () => {
        await ensureIndexInitialized();
        const j = await read(sid, rid);
        if (!j) throw clientErr('Job não encontrado.', 404);
        if (j.state === 'acknowledged') return publicJob(j);
        if (j.state !== 'ready' && j.state !== 'expired') {
          throw clientErr('Job ainda não concluído para confirmação (/ack).', 409);
        }
        j.state = 'acknowledged';
        j.updatedAt = new Date().toISOString();
        readyDeadlines.delete(`${sid}\0${rid}`);
        await write(j);
        await removeRasters(j, ['result', 'source']);
        await persistActiveIndex().catch(() => {});
        return publicJob(j);
      });
    },
  };
}
