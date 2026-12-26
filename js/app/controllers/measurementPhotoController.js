// @ts-check
import {
  getDefaultMeasurementMediaAdapter,
  dataUrlToBlob,
  inspectMeasurementBlob,
  sha256Bytes,
} from '../adapters/measurementMediaAdapter.js';
import {
  newPhotoId,
  isPhotoId,
  normalizeMeasurementPhotoState,
} from '../../domain/measurementPhotos.js';
import { nextPhotoVersion } from '../../domain/photoDimensionMerge.js';
import {
  normalizeAttachments,
  emptyMeasureEntry,
  MAX_STEP_ATTACHMENTS,
} from '../../domain/sessionMeasures.js';
import { createNetworkAdapter } from '../adapters/networkAdapter.js';
import { hasAiPhotoConsent } from '../../domain/privacy.js';
import { loadSyncToken } from '../../domain/sessionSync.js';
import { compressPhotoDataUrl } from '../../domain/photo.js';
import { blobToDataUrl } from '../adapters/measurementMediaAdapter.js';
import { resolveCanonicalMeasureId } from '../../domain/measureIds.js';

export function measurementPhotoWriterId() {
  try {
    const key = 'asbuildo_photo_writer_v1',
      saved = globalThis.localStorage?.getItem(key);
    if (typeof saved === 'string' && isPhotoId(saved)) return saved;
    const id = newPhotoId('device');
    globalThis.localStorage?.setItem(key, id);
    return id;
  } catch {
    return newPhotoId('device');
  }
}

/** Context is captured by the caller before opening the picker; never resolved after an await. */
/** @param {{getSession:Function,loadSession?:Function|null,saveSession:Function,media?:any,network?:any,getWipeEpoch?:()=>number,pollIntervalMs?:number,maxPollMs?:number,writerId?:string}} options */
export function createMeasurementPhotoController({
  getSession,
  loadSession = null,
  saveSession,
  media = getDefaultMeasurementMediaAdapter(),
  network: injectedNetwork = null,
  getWipeEpoch = () => 0,
  pollIntervalMs = 4000,
  maxPollMs = 120000,
  writerId = measurementPhotoWriterId(),
}) {
  const generations = new Map();
  const current = (sessionId) => {
    const active = getSession();
    const session = active?.id === sessionId ? active : loadSession?.(sessionId);
    if (session?.id !== sessionId)
      throw new Error(
        'A sessão mudou. A foto original permanece recuperável; abra o cômodo de origem para tentar novamente.'
      );
    return session;
  };
  async function save(next) {
    normalizeMeasurementPhotoState(next);
    const result = await saveSession(next);
    if (result?.ok === false) throw new Error(result.error || 'Não foi possível salvar a foto.');
    return result;
  }
  // Rebase after storage awaits: publishing a photo must not restore an old route or readings.
  function commitPhoto(sessionId, photo, asset, reference, attachmentId) {
    const session = current(sessionId);
    if (session.measurementPhotos[photo.id]) return;
    const previous = session.measures[photo.ownerStepId] || emptyMeasureEntry(photo.ownerStepId);
    const attachments = normalizeAttachments(previous.attachments);
    if (!attachmentId && attachments.length >= MAX_STEP_ATTACHMENTS)
      throw new Error('Limite de seis fotos nesta etapa.');
    return save({
      ...session,
      measurementPhotos: { ...session.measurementPhotos, [photo.id]: photo },
      measurementPhotoAssets: { ...session.measurementPhotoAssets, [asset.id]: asset },
      measures: {
        ...session.measures,
        [photo.ownerStepId]: {
          ...previous,
          attachments: attachmentId
            ? attachments.map((a) => (a.id === attachmentId ? reference : a))
            : [...attachments, reference],
        },
      },
    });
  }
  return {
    media,
    writerId,
    save,
    async recover(sessionId) {
      let recovered = 0;
      for (const journal of await media.listJournals(sessionId)) {
        if (journal.state === 'committed' || !journal.assetId || !journal.ownerStepId) continue;
        const session = current(sessionId);
        if (session.measurementPhotos[journal.id]) {
          await media.putJournal({ ...journal, state: 'committed' });
          continue;
        }
        const stored = await media.getAsset(sessionId, journal.assetId);
        if (!stored) continue;
        const previous =
          session.measures[journal.ownerStepId] || emptyMeasureEntry(journal.ownerStepId);
        if (!journal.photo)
          journal.photo = {
            id: journal.id,
            ownerStepId: journal.ownerStepId,
            relatedElementId: null,
            relatedWallId: previous.hostWallId || null,
            originalAssetId: stored.id,
            activeBaseId: stored.id,
            baseIds: [stored.id],
            caption: '',
            createdAt: stored.createdAt,
            version: nextPhotoVersion(null, writerId, newPhotoId('op')),
            deleted: false,
          };
        if (!journal.reference)
          journal.reference = {
            id: journal.attachmentId || newPhotoId('att'),
            measurementPhotoId: journal.id,
            dataUrl: '',
            fileName: journal.fileName || 'Foto recuperada',
            addedAt: stored.createdAt,
          };
        const attachments = normalizeAttachments(previous.attachments);
        if (!journal.attachmentId && attachments.length >= MAX_STEP_ATTACHMENTS) continue;
        const { blob: _blob, sessionId: _namespace, ...asset } = stored;
        await commitPhoto(sessionId, journal.photo, asset, journal.reference, journal.attachmentId);
        await media.putJournal({ ...journal, state: 'committed' });
        recovered++;
      }
      return recovered;
    },
    async resumePending() {
      if (!globalThis.navigator?.onLine || !hasAiPhotoConsent()) return;
      const startWipe = getWipeEpoch();
      for (const intent of await media.listIntents()) {
        if (getWipeEpoch() !== startWipe) return;
        if (!['queued_offline', 'queued', 'sending', 'running', 'ready'].includes(intent.state))
          continue;
        try {
          await this.generate(intent.id, intent.sessionId);
        } catch (error) {
          if (getWipeEpoch() !== startWipe) return;
          const msg = error instanceof Error ? error.message : String(error);
          const latestIntent = await media.getIntent(intent.sessionId, intent.id).catch(() => null);
          if (
            latestIntent &&
            !['failed', 'cancelled', 'ready_for_review', 'outcome_unknown', 'expired'].includes(
              latestIntent.state
            )
          ) {
            await media.putIntent({ ...latestIntent, error: msg }).catch(() => {});
          }
        }
      }
    },
    generate(photoId, originSessionId = getSession().id) {
      const key = originSessionId + ':' + photoId;
      if (generations.has(key)) return generations.get(key);
      const task = this.generateForOrigin(photoId, originSessionId).finally(() =>
        generations.delete(key)
      );
      generations.set(key, task);
      return task;
    },
    async generateForOrigin(photoId, originSessionId) {
      if (!hasAiPhotoConsent())
        throw new Error(
          'Autorize o envio de fotos na Central de privacidade antes de gerar o croqui.'
        );
      const sessionId = originSessionId,
        sessSnap = current(sessionId),
        photo = sessSnap.measurementPhotos[photoId];
      const markPermanentIntentFailure = async (reason) => {
        const prev = await media.getIntent(sessionId, photoId).catch(() => null);
        if (prev && !['failed', 'cancelled', 'ready_for_review'].includes(prev.state)) {
          await media.putIntent({ ...prev, state: 'failed', error: reason }).catch(() => {});
        }
      };
      if (!photo || photo.deleted) {
        await markPermanentIntentFailure('Foto removida.');
        throw new Error('Foto removida.');
      }
      const isSyncExcluded = Boolean(
        photo.syncExcluded ||
        sessSnap.photoOverlays?.[photoId]?.library?.syncExcluded ||
        sessSnap.photoOverlays?.[photo.originalAssetId]?.library?.syncExcluded
      );
      if (isSyncExcluded) {
        await markPermanentIntentFailure(
          'Foto marcada como somente neste aparelho (excluída de envio externo).'
        );
        throw new Error('Foto marcada como somente neste aparelho (excluída de envio externo).');
      }
      const previousIntent = await media.getIntent(sessionId, photoId);
      const previouslyApplied =
        previousIntent &&
        current(sessionId).measurementPhotoAssets['ma_' + previousIntent.requestId];
      if (previouslyApplied && previousIntent.state !== 'ready_for_review') {
        await media.putIntent({ ...previousIntent, state: 'ready_for_review' });
        return previouslyApplied.id;
      }
      if (photo.baseIds.length >= 3) {
        await markPermanentIntentFailure('Esta foto já possui duas versões Imagine.');
        throw new Error('Esta foto já possui duas versões Imagine.');
      }
      const startWipe = getWipeEpoch();
      const ensureNotWiped = () => {
        if (getWipeEpoch() !== startWipe)
          throw new Error('Operação cancelada após limpeza de dados locais.');
      };
      const asset = current(sessionId).measurementPhotoAssets[photo.originalAssetId];
      const stored = await media.getAsset(sessionId, asset.id);
      ensureNotWiped();
      if (!stored) throw new Error('Original indisponível.');
      const network = injectedNetwork || createNetworkAdapter(),
        token = loadSyncToken();
      let intent = await media.getIntent(sessionId, photoId);
      ensureNotWiped();
      if (!intent || ['failed', 'cancelled', 'ready_for_review'].includes(intent.state))
        intent = {
          id: photoId,
          sessionId,
          requestId: newPhotoId('req'),
          sourceSha256: asset.sha256,
          state: 'queued',
        };
      await media.putIntent(intent);
      if (!navigator.onLine) {
        await media.putIntent({ ...intent, state: 'queued_offline' });
        throw new Error(
          'Croqui pendente de conexão. A intenção será retomada com autorização e conexão válidas.'
        );
      }
      if (!hasAiPhotoConsent()) throw new Error('Consentimento revogado.');
      await network.fetchDevSession({ token });
      ensureNotWiped();
      const response = await network.createMeasurementPhotoJob(
        {
          sessionId,
          photoId,
          requestId: intent.requestId,
          sourceAssetId: asset.id,
          sourceSha256: asset.sha256,
          sourceDataUrl: await blobToDataUrl(stored.blob),
        },
        token
      );
      ensureNotWiped();
      let job = await response.json().catch(() => ({}));
      if (!response.ok) {
        const errMsg = job.error || 'Falha ao iniciar geração.';
        if (
          response.status >= 400 &&
          response.status < 500 &&
          response.status !== 408 &&
          response.status !== 429
        ) {
          await media.putIntent({ ...intent, state: 'failed', error: errMsg }).catch(() => {});
        }
        throw new Error(errMsg);
      }
      const pollDeadline = Date.now() + maxPollMs;
      while (['queued', 'sending', 'running'].includes(job.state)) {
        if (Date.now() > pollDeadline) {
          throw new Error('Tempo limite aguardando o croqui da foto.');
        }
        await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
        ensureNotWiped();
        if (!hasAiPhotoConsent() || current(sessionId).measurementPhotos[photoId]?.deleted) {
          await network.cancelMeasurementPhotoJob(sessionId, intent.requestId, token);
          throw new Error(
            'Aplicação do croqui cancelada por mudança de contexto ou consentimento.'
          );
        }
        const poll = await network.getMeasurementPhotoJob(sessionId, intent.requestId, token);
        ensureNotWiped();
        job = await poll.json().catch(() => ({}));
        if (!poll.ok) {
          const pollMsg = job.error || 'Falha ao consultar croqui.';
          if (poll.status === 404 || poll.status === 410) {
            await media.putIntent({ ...intent, state: 'failed', error: pollMsg }).catch(() => {});
          }
          throw new Error(pollMsg);
        }
        await media.putIntent({ ...intent, state: job.state });
      }
      ensureNotWiped();
      await media.putIntent({ ...intent, state: job.state });
      if (job.state !== 'ready')
        throw new Error(
          job.error || 'Resultado da geração: ' + job.state + '. Não houve reenvio automático.'
        );
      const result = await network.getMeasurementPhotoJobResult(sessionId, intent.requestId, token);
      ensureNotWiped();
      if (!result.ok) throw new Error('Resultado indisponível. Tente consultar novamente.');
      const normalized = await compressPhotoDataUrl(await blobToDataUrl(await result.blob()));
      ensureNotWiped();
      if (!normalized.ok) throw new Error('Não foi possível normalizar o croqui.');
      const blob = dataUrlToBlob(normalized.dataUrl),
        info = await inspectMeasurementBlob(blob),
        id = 'ma_' + intent.requestId;
      const applied = current(sessionId).measurementPhotoAssets[id];
      const finish = async () => {
        ensureNotWiped();
        await media.putIntent({ ...intent, state: 'ready_for_review' });
        ensureNotWiped();
        try {
          await network.ackMeasurementPhotoJob?.(sessionId, intent.requestId, token);
        } catch {
          // O croqui já foi gravado. A retenção do servidor serve como contingência.
        }
        return id;
      };
      if (applied) {
        return finish();
      }
      const derived = {
        ...info,
        id,
        photoId,
        kind: 'imagine',
        createdAt: new Date().toISOString(),
        generation: {
          requestId: intent.requestId,
          sourceAssetId: asset.id,
          sourceSha256: asset.sha256,
          provider: 'xai',
          modelRequested: job.modelRequested,
          modelReturned: job.modelReturned,
          promptVersion: 'measurement-line-drawing-v1',
        },
      };
      ensureNotWiped();
      await media.putAsset(sessionId, derived, blob);
      ensureNotWiped();
      const session = current(sessionId),
        latest = session.measurementPhotos[photoId];
      if (!hasAiPhotoConsent() || !latest || latest.deleted)
        throw new Error('Croqui não aplicado: consentimento ou foto removidos.');
      const dimensions = { ...session.photoDimensions };
      for (const d of Object.values(dimensions))
        if (!d.deleted && d.photoId === photoId && d.placementsByBaseId[asset.id])
          dimensions[d.id] = {
            ...d,
            placementsByBaseId: {
              ...d.placementsByBaseId,
              [id]: { ...d.placementsByBaseId[asset.id], confirmed: false, confirmedAt: null },
            },
            version: nextPhotoVersion(d.version, writerId, newPhotoId('op')),
          };
      await save({
        ...session,
        measurementPhotoAssets: { ...session.measurementPhotoAssets, [id]: derived },
        measurementPhotos: {
          ...session.measurementPhotos,
          [photoId]: {
            ...latest,
            baseIds: [...latest.baseIds, id],
            version: nextPhotoVersion(latest.version, writerId, newPhotoId('op')),
          },
        },
        photoDimensions: dimensions,
      });
      return finish();
    },
    /** @param {{sessionId:string,measureId:string,dataUrl:string,fileName:string,attachmentId?:string|null,caption?:string}} options */
    async capture({ sessionId, measureId, dataUrl, fileName, attachmentId = null, caption = '' }) {
      const startWipe = getWipeEpoch();
      const ensureNotWiped = () => {
        if (getWipeEpoch() !== startWipe)
          throw new Error('Operação cancelada após limpeza de dados locais.');
      };
      const ownerStepId = resolveCanonicalMeasureId(measureId);
      const identity = attachmentId
        ? await sha256Bytes(
            new TextEncoder().encode(JSON.stringify([sessionId, ownerStepId, attachmentId]))
          )
        : globalThis.crypto.randomUUID();
      ensureNotWiped();
      const photoId = `mp_${identity}`,
        assetId = `ma_${identity}`;
      if (current(sessionId).measurementPhotos?.[photoId]) return photoId;
      const blob = dataUrlToBlob(dataUrl),
        info = await inspectMeasurementBlob(blob),
        now = attachmentId
          ? current(sessionId).measures[ownerStepId]?.attachments?.find(
              (a) => a.id === attachmentId
            )?.addedAt || new Date(0).toISOString()
          : new Date().toISOString();
      ensureNotWiped();
      const asset = { ...info, id: assetId, photoId, kind: 'original', createdAt: now };
      const duplicate = Object.values(current(sessionId).measurementPhotos || {}).find(
        (p) =>
          !p.deleted &&
          p.ownerStepId === ownerStepId &&
          current(sessionId).measurementPhotoAssets[p.originalAssetId]?.sha256 === info.sha256
      );
      if (duplicate && !attachmentId) return duplicate.id;
      await media.putAsset(sessionId, asset, blob);
      ensureNotWiped();
      const journal = {
        sessionId,
        id: photoId,
        state: 'asset_saved',
        assetId,
        attachmentId,
        ownerStepId,
        fileName,
      };
      await media.putJournal(journal);
      ensureNotWiped();
      const session = current(sessionId),
        previous = session.measures[ownerStepId] || emptyMeasureEntry(ownerStepId);
      const attachments = normalizeAttachments(previous.attachments);
      if (!attachmentId && attachments.length >= MAX_STEP_ATTACHMENTS)
        throw new Error('Limite de seis fotos nesta etapa.');
      const reference = {
        id: attachmentId || newPhotoId('att'),
        measurementPhotoId: photoId,
        dataUrl: '',
        fileName,
        addedAt: attachments.find((a) => a.id === attachmentId)?.addedAt || now,
      };
      const next = {
        ...session,
        measurementPhotos: {
          ...session.measurementPhotos,
          [photoId]: {
            id: photoId,
            ownerStepId,
            relatedElementId: null,
            relatedWallId: previous.hostWallId || null,
            originalAssetId: assetId,
            activeBaseId: assetId,
            baseIds: [assetId],
            caption: String(caption || '')
              .trim()
              .slice(0, 200),
            createdAt: now,
            version: nextPhotoVersion(
              null,
              attachmentId ? 'migration_v1' : writerId,
              attachmentId ? 'op_' + identity : newPhotoId('op')
            ),
            deleted: false,
          },
        },
        measurementPhotoAssets: { ...session.measurementPhotoAssets, [assetId]: asset },
        measures: {
          ...session.measures,
          [ownerStepId]: {
            ...previous,
            attachments: attachmentId
              ? attachments.map((a) => (a.id === attachmentId ? reference : a))
              : [...attachments, reference],
          },
        },
      };
      await media.putJournal({ ...journal, photo: next.measurementPhotos[photoId], reference });
      await commitPhoto(sessionId, next.measurementPhotos[photoId], asset, reference, attachmentId);
      await media.putJournal({ ...journal, state: 'committed' });
      return photoId;
    },
  };
}
