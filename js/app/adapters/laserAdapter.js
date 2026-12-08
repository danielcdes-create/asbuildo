// @ts-check
/**
 * Único lugar que toca `navigator.bluetooth`. Reusa `createTuyaBleSession`
 * do domain. Credenciais: argumento, localStorage, ou GET
 * `/api/tuya-ble/credentials` (só loopback, lê o .env do recon).
 */

import {
  TUYA_BLE_ADV_UUID,
  TUYA_BLE_GATT_UUID,
  TUYA_BLE_NOTIFY_UUID,
  TUYA_BLE_WRITE_UUID,
  TuyaBleCode,
  buildPairingPayload,
  buildTime1Payload,
  buildTime2Payload,
  createReassembler,
  createTuyaBleSession,
  fragmentGatt,
  parseDatapoints,
  parseDeviceInfo,
  packDatapoint,
  TuyaDpType,
} from '../../domain/tuyaBle.js';
import { verifiedD9Profile } from '../../domain/d9CommandProfile.js';

// Native browser timers require the Window receiver when stored as object methods.
const DEFAULT_TIMERS = {
  setTimeout: globalThis.setTimeout.bind(globalThis),
  clearTimeout: globalThis.clearTimeout.bind(globalThis),
};
import {
  measureReadingFromDatapoints,
  summarizeLaserDatapoints,
} from '../../domain/laserReading.js';

/**
 * @typedef {{ bluetooth?: { requestDevice?: Function } | null }} NavWithBluetooth
 * @typedef {{ seq: number, responseTo: number, code: number, data: Uint8Array }} TuyaBleFrame
 */
import {
  loadTuyaBleCredentials,
  normalizeTuyaBleCredentials,
  saveTuyaBleCredentials,
} from '../../domain/privacy.js';

/**
 * @param {number} n
 * @returns {string}
 */
export function bluetoothUuid16(n) {
  return `0000${n.toString(16).padStart(4, '0')}-0000-1000-8000-00805f9b34fb`;
}

export const TUYA_BLE_ADV_UUID_STR = bluetoothUuid16(TUYA_BLE_ADV_UUID);
export const TUYA_BLE_GATT_UUID_STR = bluetoothUuid16(TUYA_BLE_GATT_UUID);
export const TUYA_BLE_NOTIFY_UUID_STR = bluetoothUuid16(TUYA_BLE_NOTIFY_UUID);
export const TUYA_BLE_WRITE_UUID_STR = bluetoothUuid16(TUYA_BLE_WRITE_UUID);

/**
 * @param {{ bluetooth?: { requestDevice?: Function } | null }} [nav]
 */
export function isBluetoothAvailable(nav) {
  const fallback =
    typeof navigator !== 'undefined' ? /** @type {NavWithBluetooth} */ (navigator) : undefined;
  const bt = nav?.bluetooth ?? fallback?.bluetooth ?? null;
  return typeof bt?.requestDevice === 'function';
}

/**
 * @param {{
 *   session: ReturnType<typeof createTuyaBleSession>,
 *   write: (bytes: Uint8Array) => Promise<void>,
 *   randomIv?: () => Uint8Array,
 *   now?: () => Date,
 *   protocolVersion?: number,
 *   timers?: { setTimeout: typeof setTimeout, clearTimeout: typeof clearTimeout },
 * }} opts
 */
export function createTuyaBleLink(opts) {
  const session = opts.session;
  const write = opts.write;
  let protocolVersion = opts.protocolVersion ?? 2;
  const now = opts.now ?? (() => new Date());
  const timers = opts.timers ?? DEFAULT_TIMERS;
  const randomIv =
    opts.randomIv ??
    (() => {
      const iv = new Uint8Array(16);
      globalThis.crypto.getRandomValues(iv);
      return iv;
    });

  let seq = 1;
  const incoming = createReassembler();
  /** @type {{ pred: (frame: TuyaBleFrame) => boolean, resolve: (frame: TuyaBleFrame) => void, reject: (err: Error) => void, timer: ReturnType<typeof setTimeout>, onFrame?: Function }[]} */
  const waiters = [];
  /** @type {((points: ReturnType<typeof parseDatapoints>, frame: any) => void)[]} */
  const dpListeners = [];
  let writeQueue = Promise.resolve();
  let receiveQueue = Promise.resolve();
  let closed = false;
  const seenFrames = new Map();
  const diagnostics = [];
  /** @type {number|null} */
  let unitRaw = null;
  const observedLaserState = 'unknown';
  let handshakeComplete = false;
  /** @type {{ firmware: string, protocol: string, hardware: string } | null} */
  let deviceInfo = null;
  let latestFrameSeq = 0;
  const diagnose = (error) => {
    for (const fn of diagnostics) {
      try {
        fn(error);
      } catch {
        /* independent observers */
      }
    }
  };

  function nextSeq() {
    const n = seq;
    seq += 1;
    return n;
  }

  /**
   * @param {TuyaBleFrame} frame
   */
  function settleWaiters(frame) {
    for (let i = waiters.length - 1; i >= 0; i--) {
      if (!waiters[i].pred(frame)) continue;
      const waiter = waiters[i];
      waiters.splice(i, 1);
      timers.clearTimeout(waiter.timer);
      waiter.onFrame?.(frame);
      waiter.resolve(frame);
    }
  }

  /**
   * @param {(frame: TuyaBleFrame) => boolean} pred
   * @param {number} timeoutMs
   * @param {Function | undefined} [onFrame]
   */
  function waitForFrame(pred, timeoutMs, onFrame = undefined) {
    return new Promise((resolve, reject) => {
      const waiter = {
        pred,
        resolve,
        reject,
        onFrame,
        timer: timers.setTimeout(() => {
          const idx = waiters.indexOf(waiter);
          if (idx >= 0) waiters.splice(idx, 1);
          reject(new Error('Tempo esgotado aguardando resposta Tuya BLE.'));
        }, timeoutMs),
      };
      waiters.push(waiter);
    });
  }

  /**
   * @param {{ seq: number, responseTo?: number, code: number, data?: Uint8Array }} frame
   * @param {Function | undefined} [beforeWrite]
   */
  function sendFrame(frame, beforeWrite = undefined) {
    const pending = writeQueue.then(async () => {
      if (closed) throw new Error('Conexão BLE encerrada.');
      beforeWrite?.({ seq: frame.seq, latestFrameSeq });
      const wire = session.encryptFrame({ ...frame, iv: randomIv() });
      for (const fragment of fragmentGatt(wire, protocolVersion)) await write(fragment);
    });
    writeQueue = pending.catch(() => {});
    return pending;
  }

  /**
   * @param {number} code
   * @param {Uint8Array} [data]
   * @param {number} [timeoutMs]
   * @param {{ beforeWrite?: Function, onAcknowledged?: Function } | undefined} [hooks]
   */
  async function request(code, data = new Uint8Array(0), timeoutMs = 15000, hooks = undefined) {
    const seqNum = nextSeq();
    const pending = waitForFrame(
      (frame) => frame.responseTo === seqNum && (!hooks || frame.code === code),
      timeoutMs,
      hooks?.onAcknowledged
    );
    // Attach a rejection handler before writing: failure cannot leave an unhandled waiter.
    void pending.catch(() => {});
    try {
      await sendFrame({ seq: seqNum, code, data }, hooks?.beforeWrite);
    } catch (error) {
      const i = waiters.findIndex((w) =>
        w.pred({ responseTo: seqNum, seq: 0, code, data: new Uint8Array() })
      );
      if (i >= 0) {
        const [w] = waiters.splice(i, 1);
        timers.clearTimeout(w.timer);
        w.reject(error instanceof Error ? error : new Error(String(error)));
      }
      throw error;
    }
    return pending;
  }

  /**
   * @param {TuyaBleFrame} frame
   */
  async function handleIncoming(frame) {
    latestFrameSeq = Math.max(latestFrameSeq, frame.seq);
    if (frame.code === TuyaBleCode.TIME1_REQ && frame.responseTo === 0) {
      const date = now();
      await sendFrame({
        seq: nextSeq(),
        responseTo: frame.seq,
        code: TuyaBleCode.TIME1_REQ,
        data: buildTime1Payload(date.getTime(), date.getTimezoneOffset()),
      });
    } else if (frame.code === TuyaBleCode.TIME2_REQ && frame.responseTo === 0) {
      const date = now();
      await sendFrame({
        seq: nextSeq(),
        responseTo: frame.seq,
        code: TuyaBleCode.TIME2_REQ,
        data: buildTime2Payload(date, date.getTimezoneOffset()),
      });
    }
    if (frame.code === TuyaBleCode.RECEIVE_DP && frame.responseTo === 0) {
      let points;
      try {
        points = parseDatapoints(frame.data);
      } catch (error) {
        points = [];
        diagnose(error);
      }
      const summary = summarizeLaserDatapoints(points);
      if (summary.unitRaw !== null) unitRaw = summary.unitRaw;
      // Field trial (D9 firmware 4.2): DP10 false can precede acquisition and
      // does not confirm the physical beam is off. Keep emission unverified.
      const key = frame.seq + ':' + frame.code;
      const payload = Array.from(frame.data).join(',');
      const seen = seenFrames.get(key);
      const classification =
        seen !== undefined ? 'duplicate' : handshakeComplete ? 'measurement' : 'status';
      if (seen !== undefined && seen !== payload)
        diagnose(new Error('Sequência BLE repetida com payload divergente.'));
      seenFrames.set(key, payload);
      if (seenFrames.size > 4096) {
        closed = true;
        diagnose(new Error('Renove a conexão BLE para manter a identidade dos eventos.'));
      }
      for (const fn of dpListeners) {
        try {
          fn(points, { ...frame, unitRaw, observedLaserState, classification });
        } catch (error) {
          diagnose(error);
        }
      }
      await sendFrame({
        seq: nextSeq(),
        responseTo: frame.seq,
        code: TuyaBleCode.RECEIVE_DP,
        data: new Uint8Array(0),
      });
    }
    settleWaiters(frame);
  }

  return {
    /**
     * @param {Uint8Array} bytes
     */
    feed(bytes) {
      const copy = bytes.slice();
      const pending = receiveQueue.then(async () => {
        if (closed) return;
        const message = incoming.feed(copy);
        if (!message) return;
        const decoded = session.decryptMessage(message);
        if (!decoded) throw new Error('Frame BLE inválido.');
        await handleIncoming(decoded.frame);
      });
      receiveQueue = pending.catch(diagnose);
      return pending;
    },
    close() {
      closed = true;
      for (const w of waiters.splice(0)) {
        timers.clearTimeout(w.timer);
        w.reject(new Error('Trena desconectada.'));
      }
    },
    onDiagnostic(fn) {
      diagnostics.push(fn);
      return () => {
        const i = diagnostics.indexOf(fn);
        if (i >= 0) diagnostics.splice(i, 1);
      };
    },
    getDeviceState() {
      return {
        observedLaserState: closed ? 'unknown' : observedLaserState,
        unitRaw,
        ...(deviceInfo || {}),
      };
    },
    sendDp10(value, hooks) {
      return request(
        TuyaBleCode.DPS,
        packDatapoint(10, TuyaDpType.BOOL, value),
        hooks.timeoutMs,
        hooks
      );
    },

    /**
     * @param {(points: ReturnType<typeof parseDatapoints>, frame: any) => void} fn
     * @returns {() => void}
     */
    onDatapoints(fn) {
      dpListeners.push(fn);
      return () => {
        const i = dpListeners.indexOf(fn);
        if (i >= 0) dpListeners.splice(i, 1);
      };
    },
    /**
     * @param {{ uuid: string, localKey: string, deviceId: string }} creds
     */
    async handshake(creds) {
      const infoFrame = await request(TuyaBleCode.DEVICE_INFO);
      const info = parseDeviceInfo(infoFrame.data);
      deviceInfo = info ? { firmware: info.fw, protocol: info.proto, hardware: info.hw } : null;
      // Match the Python transport used in the field trial after DEVICE_INFO.
      if (info && [2, 3].includes(Number(info.proto.split('.')[0])))
        protocolVersion = Number(info.proto.split('.')[0]);
      if (!session.sessionKey) {
        throw new Error('DEVICE_INFO não entregou session_key.');
      }
      const pair = await request(
        TuyaBleCode.PAIR,
        buildPairingPayload({
          uuid: creds.uuid,
          localKey: creds.localKey,
          deviceId: creds.deviceId,
        })
      );
      const result = pair.data?.[0];
      if (result !== 0 && result !== 2) {
        throw new Error(`Pareamento Tuya recusado (código ${result}).`);
      }
      session.markPaired();
      try {
        await request(TuyaBleCode.DEVICE_STATUS, new Uint8Array(0), 5000);
      } catch {
        // Reconsulta única caso o primeiro pedido pós-PAIR atrase; o D9 Pro às vezes só empurra RECEIVE_DP.
        try {
          await request(TuyaBleCode.DEVICE_STATUS, new Uint8Array(0), 2500);
        } catch {
          /* handshake já tem session_key */
        }
      }
      handshakeComplete = true;
    },
  };
}

/**
 * @param {{
 *   bluetooth?: { requestDevice: Function } | null,
 *   fetch?: typeof fetch,
 *   localStorage?: Storage | null,
 *   randomIv?: () => Uint8Array,
 *   now?: () => Date,
 *   timers?: { setTimeout: typeof setTimeout, clearTimeout: typeof clearTimeout },
 * }} [deps]
 */
export function createLaserAdapter(deps = {}) {
  const bluetooth =
    deps.bluetooth ??
    (typeof navigator !== 'undefined'
      ? /** @type {NavWithBluetooth} */ (navigator).bluetooth
      : null);
  const fetchFn = deps.fetch ?? (typeof fetch === 'function' ? fetch : null);
  const storage = deps.localStorage;
  const timers = deps.timers ?? DEFAULT_TIMERS;

  /** @type {any} */
  let conn = null;
  /** @type {any} */
  let active = null;
  /** @type {(() => void)[]} */
  const disconnectListeners = [];
  const stateListeners = new Set();

  const deviceState = () => ({
    requestedLaserState: null,
    ...(conn?.link.getDeviceState() || { observedLaserState: 'unknown', unitRaw: null }),
    lastUnitError: conn?.lastUnitError ?? null,
    connectionEpoch: conn?.epoch ?? null,
    requiresReconnect: conn?.requiresReconnect ?? false,
    acquisitionPhase: active?.phase ?? 'idle',
  });
  const publishState = () => {
    for (const fn of stateListeners) {
      try {
        fn(deviceState());
      } catch {
        /* independent observers */
      }
    }
  };
  const capabilities = () => {
    const info = conn?.link.getDeviceState();
    const profile = verifiedD9Profile(info);
    return {
      receiveDistance: 'verified',
      setLaserEmission: 'unverified',
      triggerSingleMeasure: profile ? 'verified' : 'unverified',
      remoteReference: 'unverified',
      protocolProfileId: profile?.id ?? 'd9-tuya-v1',
      evidenceId: profile?.evidenceId ?? null,
      firmware: info?.firmware ?? null,
      protocol: info?.protocol ?? null,
      hardware: info?.hardware ?? null,
    };
  };
  function failAcquisition(error) {
    const operation = active;
    if (!operation) return;
    operation.current.requiresReconnect = true;
    active = null;
    operation.cleanup();
    operation.reject(error);
    publishState();
  }
  function readingEvent(current, points, frame) {
    const reading = measureReadingFromDatapoints([
      ...points,
      ...(frame.unitRaw === null ? [] : [{ id: 8, value: frame.unitRaw }]),
    ]);
    if (!reading.ok) {
      const hasDistance = points.some((p) => p.id === 9 && Number(p.value) > 0);
      if (hasDistance && frame.unitRaw != null && frame.unitRaw !== 118) {
        current.lastUnitError = reading.reason;
        publishState();
      }
      return null;
    }
    if (current.lastUnitError) {
      current.lastUnitError = null;
      publishState();
    }
    return {
      ...reading,
      eventId: current.epoch + ':' + frame.seq + ':' + frame.code,
      connectionEpoch: current.epoch,
      frameSeq: frame.seq,
      trigger: 'unknown',
      classification: 'measurement',
      receivedAt: (deps.now?.() ?? new Date()).toISOString(),
      unitEvidence: { dpId: 9, rawValue: reading.mm, dp8Raw: frame.unitRaw, canonicalUnit: 'mm' },
    };
  }

  function observeAcquisition(current, points, frame) {
    const operation = active;
    if (!operation || operation.current !== current || frame.classification !== 'measurement')
      return;
    current.remoteFrames.add(frame.seq);
    const distance = points.some((point) => point.id === 9 && Number(point.value) > 0);
    const state = points.find((point) => point.id === 10)?.value;
    if (operation.phase !== 'awaiting_measurement' || !operation.acknowledged) {
      if (distance) failAcquisition(new Error('Leitura fora do ciclo remoto. Reconecte a trena.'));
      return;
    }
    if (frame.seq <= operation.lastSeq) {
      if (distance) failAcquisition(new Error('Sequência de leitura ambígua. Reconecte a trena.'));
      return;
    }
    operation.lastSeq = frame.seq;
    if (state === false && operation.signature === 0) operation.signature = 1;
    else if (state === true && operation.signature === 1) operation.signature = 2;
    else if (typeof state === 'boolean') {
      failAcquisition(new Error('Resposta fora da receita verificada. Reconecte a trena.'));
      return;
    }
    if (!distance) return;
    const reading = readingEvent(current, points, frame);
    if (operation.signature !== 2 || !reading || frame.unitRaw !== 118) {
      failAcquisition(new Error('Leitura sem assinatura ou unidade válida. Reconecte a trena.'));
      return;
    }
    active = null;
    operation.cleanup();
    operation.resolve({
      ...reading,
      trigger: 'app',
      operationId: operation.id,
      correlation: 'verified-cycle',
      protocolProfileId: operation.profile.id,
      capabilityEvidenceId: operation.profile.evidenceId,
      capabilityEvidence: { ...capabilities() },
      firmware: operation.profile.firmware,
      instrumentModel: 'Mileseey D9 Pro',
    });
    publishState();
  }

  function notifyDisconnected() {
    failAcquisition(new Error('Trena desconectada durante a aquisição.'));
    publishState();
    for (const fn of disconnectListeners.slice()) fn();
  }

  /**
   * @returns {Promise<import('../../domain/privacy.js').TuyaBleCredentials | null>}
   */
  async function resolveCredentials() {
    const stored = loadTuyaBleCredentials(storage);
    if (stored) return stored;
    if (!fetchFn) return null;
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? timers.setTimeout(() => ctrl.abort(), 5000) : null;
    try {
      const res = await fetchFn('/api/tuya-ble/credentials', {
        credentials: 'same-origin',
        cache: 'no-store',
        ...(ctrl ? { signal: ctrl.signal } : {}),
      });
      if (!res.ok) return null;
      const body = await res.json();
      const creds = normalizeTuyaBleCredentials(body);
      if (creds) saveTuyaBleCredentials(creds, storage);
      return creds;
    } catch {
      return null;
    } finally {
      if (timer !== null) timers.clearTimeout(timer);
    }
  }

  /** @type {Promise<any>|null} */
  let inflightConnect = null;

  return {
    isAvailable: () => isBluetoothAvailable({ bluetooth }),

    resolveCredentials,

    isConnected: () => Boolean(conn),
    subscribeDeviceState(fn) {
      stateListeners.add(fn);
      fn(this.getDeviceState());
      return () => stateListeners.delete(fn);
    },
    subscribeReadingEvents(fn) {
      return this.subscribeMeasures(fn);
    },
    getCapabilities: capabilities,
    getDeviceState: deviceState,
    async setLaserEmission() {
      throw new Error('Controle de emissão aguarda ensaio físico documentado.');
    },
    /** @param {{ operationId?: string, signal?: AbortSignal }} [options] */
    async triggerSingleMeasure({ operationId, signal } = {}) {
      const current = conn;
      const profile = verifiedD9Profile(current?.link.getDeviceState());
      if (!profile) throw new Error('Disparo remoto exige firmware com receita comprovada.');
      if (current.link.getDeviceState().unitRaw !== 118)
        throw new Error('Aguarde a unidade em milímetros confirmada pela trena.');
      if (current.requiresReconnect)
        throw new Error('Reconecte a trena após a aquisição interrompida.');
      if (active) throw new Error('Uma aquisição já está em andamento.');
      if (typeof operationId !== 'string' || !/^[A-Za-z0-9._:-]{1,160}$/.test(operationId))
        throw new Error('Identificador da operação inválido.');
      if (current.usedOperationIds.has(operationId))
        throw new Error('Esta operação já foi executada. Crie uma nova aquisição.');
      if (signal?.aborted) throw new Error('Aquisição cancelada.');
      current.usedOperationIds.add(operationId);
      return new Promise((resolve, reject) => {
        /** @type {any} */
        const operation = {
          id: operationId,
          current,
          profile,
          resolve,
          reject,
          phase: 'preparing',
          acknowledged: false,
          signature: 0,
          lastSeq: 0,
          timer: null,
          cleanup: () => {
            timers.clearTimeout(operation.timer);
            signal?.removeEventListener('abort', cancel);
          },
        };
        const cancel = () => failAcquisition(new Error('Aquisição cancelada; reconecte a trena.'));
        active = operation;
        signal?.addEventListener('abort', cancel, { once: true });
        publishState();
        const ensureActive = () => {
          if (active !== operation || conn !== current || signal?.aborted)
            throw new Error('Aquisição interrompida.');
        };
        const acknowledge = (frame) => {
          // The Tuya transport acknowledges DPS with empty data or a zero result.
          if (frame.data.length > 1 || (frame.data.length === 1 && frame.data[0] !== 0)) {
            if (active === operation)
              failAcquisition(new Error('Comando remoto recusado; reconecte a trena.'));
            return;
          }
          if (active === operation && operation.phase === 'awaiting_measurement')
            operation.acknowledged = true;
        };
        const acquire = async () => {
          ensureActive();
          operation.phase = 'awaiting_measurement';
          publishState();
          await current.link.sendDp10(false, {
            timeoutMs: profile.ackTimeoutMs,
            beforeWrite: ({ latestFrameSeq }) => {
              ensureActive();
              operation.lastSeq = latestFrameSeq;
              operation.timer = timers.setTimeout(() => {
                if (active === operation)
                  failAcquisition(
                    new Error('Nenhuma medida chegou no ciclo remoto. Reconecte a trena.')
                  );
              }, profile.measurementTimeoutMs);
            },
            onAcknowledged: acknowledge,
          });
        };
        void current.link
          .sendDp10(true, {
            timeoutMs: profile.ackTimeoutMs,
            beforeWrite: ensureActive,
            onAcknowledged: acknowledge,
          })
          .then(() => {
            ensureActive();
            operation.timer = timers.setTimeout(() => {
              void acquire().catch((error) => {
                if (active === operation) failAcquisition(error);
              });
            }, profile.preparationMs);
          })
          .catch((error) => {
            if (active === operation) failAcquisition(error);
          });
      });
    },
    cancelAcquisition() {
      // The caller may reject a just-resolved result after its target changed.
      if (conn) conn.requiresReconnect = true;
      failAcquisition(new Error('Aquisição cancelada; reconecte a trena.'));
      publishState();
      return { cancelled: true, physicalStopConfirmed: false };
    },

    /**
     * @param {() => void} fn
     * @returns {() => void}
     */
    onDisconnected(fn) {
      disconnectListeners.push(fn);
      return () => {
        const i = disconnectListeners.indexOf(fn);
        if (i >= 0) disconnectListeners.splice(i, 1);
      };
    },

    async disconnect() {
      const current = conn;
      const wasConnected = Boolean(current);
      conn = null;
      current?.cleanup?.();
      current?.link.close();
      try {
        current?.device?.gatt?.disconnect?.();
      } catch {
        // best-effort
      }
      if (wasConnected) notifyDisconnected();
    },

    /**
     * @param {import('../../domain/privacy.js').TuyaBleCredentials} creds
     */
    async connect(creds) {
      if (conn) return conn;
      if (inflightConnect) return inflightConnect;
      if (!bluetooth || typeof bluetooth.requestDevice !== 'function') {
        throw new Error('Web Bluetooth indisponível neste navegador.');
      }
      const requestDevice = bluetooth.requestDevice.bind(bluetooth);
      const normalized = normalizeTuyaBleCredentials(creds);
      if (!normalized) throw new Error('Credenciais Tuya BLE incompletas.');
      inflightConnect = (async () => {
        const device = await requestDevice({
          filters: [{ services: [TUYA_BLE_ADV_UUID_STR] }],
          optionalServices: [TUYA_BLE_GATT_UUID_STR],
        });
        const server = await device.gatt.connect();
        /** @type {any} */
        let notifyChar = null;
        /** @type {any} */
        let writeChar = null;
        try {
          const service = await server.getPrimaryService(TUYA_BLE_GATT_UUID_STR);
          notifyChar = await service.getCharacteristic(TUYA_BLE_NOTIFY_UUID_STR);
          writeChar = await service.getCharacteristic(TUYA_BLE_WRITE_UUID_STR);
        } catch (err) {
          try {
            device.gatt?.disconnect?.();
          } catch {
            /* best-effort */
          }
          throw err;
        }
        const session = createTuyaBleSession(normalized.localKey);
        const link = createTuyaBleLink({
          session,
          randomIv: deps.randomIv,
          now: deps.now,
          timers: deps.timers,
          write: async (bytes) => {
            if (typeof writeChar.writeValueWithoutResponse === 'function') {
              await writeChar.writeValueWithoutResponse(bytes);
            } else {
              await writeChar.writeValue(bytes);
            }
          },
        });
        link.onDatapoints((points, frame) => {
          if (conn?.link === link) observeAcquisition(conn, points, frame);
          publishState();
        });
        const onNotification = (ev) => {
          const dv = /** @type {DataView|null|undefined} */ (ev?.target?.value);
          if (!dv || typeof dv.byteLength !== 'number') return;
          const copy = new Uint8Array(dv.byteLength);
          copy.set(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength));
          void link.feed(copy).catch(() => {});
        };
        let handshakeActive = true;
        const onDisconnect = () => {
          if (handshakeActive) {
            link.close();
            return;
          }
          if (conn?.device !== device) return;
          conn.cleanup();
          conn?.link.close();
          conn = null;
          notifyDisconnected();
        };
        device.addEventListener('gattserverdisconnected', onDisconnect);
        const cleanup = () => {
          notifyChar?.removeEventListener?.('characteristicvaluechanged', onNotification);
          device.removeEventListener?.('gattserverdisconnected', onDisconnect);
        };
        try {
          notifyChar.addEventListener('characteristicvaluechanged', onNotification);
          await notifyChar.startNotifications();
          await link.handshake(normalized);
          handshakeActive = false;
        } catch (error) {
          handshakeActive = false;
          cleanup();
          link.close();
          try {
            device.gatt?.disconnect?.();
          } catch {
            /* best-effort */
          }
          throw error;
        }
        conn = {
          device,
          link,
          epoch: globalThis.crypto.randomUUID(),
          cleanup,
          requiresReconnect: false,
          remoteFrames: new Set(),
          usedOperationIds: new Set(),
        };
        publishState();
        return conn;
      })();
      try {
        return await inflightConnect;
      } finally {
        inflightConnect = null;
      }
    },

    /**
     * Fica escutando MEASURE (DP 9 > 0). Não desliga após a primeira leitura.
     * @param {(reading: { ok: true, mm: number, eventId?: string, connectionEpoch?: string, frameSeq?: number, trigger?: string, receivedAt?: string, unitEvidence?: any }) => void} fn
     * @returns {() => void}
     */
    subscribeMeasures(fn) {
      const current = conn;
      if (!current) throw new Error('Trena não conectada.');
      return current.link.onDatapoints((points, frame) => {
        if (
          conn !== current ||
          frame.classification !== 'measurement' ||
          active ||
          current.requiresReconnect ||
          current.remoteFrames.has(frame.seq)
        )
          return;
        const reading = readingEvent(current, points, frame);
        if (reading) fn(reading);
      });
    },

    /**
     * @param {{ timeoutMs?: number }} [opts]
     * @returns {Promise<{ ok: true, mm: number }>}
     */
    async waitForMeasure(opts = {}) {
      const timeoutMs = opts.timeoutMs ?? 90000;
      return new Promise((resolve, reject) => {
        /** @type {() => void} */
        let off = () => {};
        /** @type {() => void} */
        let offDisconnect = () => {};
        const cleanupAll = () => {
          off();
          offDisconnect();
          timers.clearTimeout(timer);
        };
        const timer = timers.setTimeout(() => {
          cleanupAll();
          reject(new Error('Nenhuma medida chegou. Aperte MEASURE na trena.'));
        }, timeoutMs);
        offDisconnect = this.onDisconnected(() => {
          cleanupAll();
          reject(new Error('Trena desconectada durante a espera por medida.'));
        });
        try {
          off = this.subscribeMeasures((reading) => {
            cleanupAll();
            resolve(reading);
          });
        } catch (err) {
          cleanupAll();
          reject(err);
        }
      });
    },
  };
}
