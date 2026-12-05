// @ts-check
/** One user gesture reserves one field before any asynchronous BLE operation. */
import { createLaserAcquisitionController } from './laserAcquisitionController.js';

const targetKeys = [
  'sessionId',
  'measureId',
  'slot',
  'draftRevisionId',
  'physicalContextFingerprint',
  'connectionEpoch',
];
export function createLaserRemoteController({
  laser,
  getContext,
  applyReading,
  onStatus,
  onChanged,
}) {
  /** @type {any} */
  let active = null;
  let applying = false;
  const router = createLaserAcquisitionController({
    getContext,
    applyReading(target, event) {
      applying = true;
      try {
        applyReading(target, event);
      } finally {
        applying = false;
      }
    },
  });
  const sameTarget = (target) => {
    const current = getContext();
    return !current.reason && targetKeys.every((key) => current[key] === target[key]);
  };
  function cancel(message = 'Aquisição cancelada. Reconecte a trena antes de medir novamente.') {
    if (!active || applying) return;
    active.cancelled = true;
    if (active.timer) {
      clearInterval(active.timer);
      active.timer = null;
    }
    router.cancel();
    active.abort.abort();
    laser.cancelAcquisition?.();
    onStatus(message);
    onChanged();
  }
  function checkContext() {
    if (active && !applying && !active.cancelled && !sameTarget(active.target))
      cancel('O destino da leitura mudou. Aquisição cancelada; reconecte a trena.');
  }
  return {
    isBusy: () => Boolean(active),
    cancel,
    checkContext,
    async measure() {
      if (active) return;
      const target = getContext();
      if (target.reason) {
        onStatus(target.reason);
        return;
      }
      if (!laser.isConnected?.()) {
        onStatus('Conecte a trena pelo botão 📡 Trena.');
        return;
      }
      if (laser.getDeviceState?.().requiresReconnect) {
        onStatus('Reconecte a trena pelo botão 📡 Trena antes de medir novamente.');
        return;
      }
      if (laser.getCapabilities?.().triggerSingleMeasure !== 'verified') {
        onStatus('Este firmware não possui uma receita de medição verificada.');
        return;
      }
      if (laser.getDeviceState?.().unitRaw !== 118) {
        onStatus('Aguarde a unidade da trena e confira milímetros no visor.');
        return;
      }
      const operationId = 'lop_' + globalThis.crypto.randomUUID();
      router.reserve({ ...target, operationId });
      /** @type {any} */
      const operation = { target, abort: new AbortController(), cancelled: false, timer: null };
      active = operation;
      const timer = setInterval(checkContext, 100);
      /** @type {any} */ (timer)?.unref?.();
      operation.timer = timer;
      onStatus('Medindo… mantenha a trena imóvel, sem apertar seus botões (cerca de 9 s).');
      onChanged();
      try {
        router.markSent(operationId);
        const reading = await new Promise((resolve, reject) => {
          const onAbort = () => reject(new Error('Aquisição cancelada.'));
          if (operation.abort.signal.aborted) {
            onAbort();
            return;
          }
          operation.abort.signal.addEventListener('abort', onAbort, { once: true });
          Promise.resolve(
            laser.triggerSingleMeasure({
              operationId,
              signal: operation.abort.signal,
            })
          ).then(
            (res) => {
              operation.abort.signal.removeEventListener('abort', onAbort);
              resolve(res);
            },
            (err) => {
              operation.abort.signal.removeEventListener('abort', onAbort);
              reject(err);
            }
          );
        });
        if (operation.cancelled) return;
        const result = router.accept({ ...reading, reference: target.reference });
        if (!result.applied) {
          router.cancel();
          laser.cancelAcquisition?.();
          onStatus(
            'Leitura sem vínculo com o campo reservado. Reconecte a trena para tentar novamente.'
          );
        }
      } catch (error) {
        router.cancel();
        if (!operation.cancelled) {
          laser.cancelAcquisition?.();
          onStatus(
            error instanceof Error ? error.message : 'Não foi possível concluir a aquisição.'
          );
        }
      } finally {
        clearInterval(timer);
        active = null;
        onChanged();
      }
    },
  };
}
