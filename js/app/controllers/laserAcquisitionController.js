// @ts-check
/** Logical single-acquisition router, independent of the physical command recipe. */
export function createLaserAcquisitionController({
  getContext,
  applyReading,
  now = () => Date.now(),
}) {
  /** @type {any} */
  let reservation = null;
  const completed = new Set();
  let quarantine = false;
  return {
    reserve(target) {
      if (reservation) throw new Error('Já existe uma aquisição pendente.');
      if (typeof target?.operationId !== 'string' || !target.operationId.trim())
        throw new Error('Identidade de aquisição inválida.');
      const current = getContext();
      for (const k of [
        'sessionId',
        'measureId',
        'slot',
        'draftRevisionId',
        'physicalContextFingerprint',
        'connectionEpoch',
      ])
        if (!target[k] || target[k] !== current[k]) throw new Error('Alvo de aquisição inválido.');
      if (completed.has(target.operationId)) throw new Error('Operação já encerrada.');
      reservation = { ...target, requestedAt: now(), state: 'reserved' };
      return { ...reservation };
    },
    markSent(operationId) {
      if (reservation?.operationId === operationId) reservation.state = 'awaiting_measurement';
    },
    accept(event) {
      if (
        !reservation ||
        event.operationId !== reservation.operationId ||
        event.classification !== 'measurement' ||
        event.correlation !== 'verified-cycle'
      )
        return { applied: false, orphaned: quarantine };
      const target = reservation;
      const current = getContext();
      reservation = null;
      completed.add(target.operationId);
      if (
        event.connectionEpoch !== target.connectionEpoch ||
        !Number.isSafeInteger(event.mm) ||
        event.mm <= 0 ||
        current.reason ||
        [
          'sessionId',
          'measureId',
          'slot',
          'draftRevisionId',
          'physicalContextFingerprint',
          'connectionEpoch',
        ].some((k) => target[k] !== current[k])
      ) {
        quarantine = true;
        return { applied: false, orphaned: true };
      }
      applyReading({ ...target }, event);
      return { applied: true };
    },
    cancel() {
      if (reservation) {
        completed.add(reservation.operationId);
        reservation = null;
        quarantine = true;
      }
      return { physicalStopConfirmed: false };
    },
    expire(timeoutMs) {
      if (reservation && now() - reservation.requestedAt >= timeoutMs) {
        this.cancel();
        return true;
      }
      return false;
    },
    getState() {
      return reservation ? { ...reservation } : { state: 'idle', quarantine };
    },
  };
}
