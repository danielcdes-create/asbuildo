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
  createReassembler,
  createTuyaBleSession,
  fragmentGatt,
  parseDatapoints,
} from '../../domain/tuyaBle.js';
import { isNewLaserMeasure, measureReadingFromDatapoints } from '../../domain/laserReading.js';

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
 * }} opts
 */
export function createTuyaBleLink(opts) {
  const session = opts.session;
  const write = opts.write;
  const protocolVersion = opts.protocolVersion ?? 2;
  const now = opts.now ?? (() => new Date());
  const randomIv =
    opts.randomIv ??
    (() => {
      const iv = new Uint8Array(16);
      globalThis.crypto.getRandomValues(iv);
      return iv;
    });

  let seq = 1;
  const incoming = createReassembler();
  /** @type {{ pred: (frame: TuyaBleFrame) => boolean, resolve: (frame: TuyaBleFrame) => void, reject: (err: Error) => void, timer: ReturnType<typeof setTimeout> }[]} */
  const waiters = [];
  /** @type {((points: ReturnType<typeof parseDatapoints>) => void)[]} */
  const dpListeners = [];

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
      clearTimeout(waiter.timer);
      waiter.resolve(frame);
    }
  }

  /**
   * @param {(frame: TuyaBleFrame) => boolean} pred
   * @param {number} timeoutMs
   */
  function waitForFrame(pred, timeoutMs) {
    return new Promise((resolve, reject) => {
      const waiter = {
        pred,
        resolve,
        reject,
        timer: setTimeout(() => {
          const idx = waiters.indexOf(waiter);
          if (idx >= 0) waiters.splice(idx, 1);
          reject(new Error('Tempo esgotado no handshake Tuya BLE.'));
        }, timeoutMs),
      };
      waiters.push(waiter);
    });
  }

  /**
   * @param {{ seq: number, responseTo?: number, code: number, data?: Uint8Array }} frame
   */
  async function sendFrame(frame) {
    const wire = session.encryptFrame({
      ...frame,
      iv: randomIv(),
    });
    for (const frag of fragmentGatt(wire, protocolVersion)) {
      await write(frag);
    }
  }

  /**
   * @param {number} code
   * @param {Uint8Array} [data]
   * @param {number} [timeoutMs]
   */
  async function request(code, data = new Uint8Array(0), timeoutMs = 15000) {
    const seqNum = nextSeq();
    const pending = waitForFrame((frame) => frame.responseTo === seqNum, timeoutMs);
    await sendFrame({ seq: seqNum, code, data });
    return pending;
  }

  /**
   * @param {TuyaBleFrame} frame
   */
  async function handleIncoming(frame) {
    if (frame.code === TuyaBleCode.TIME1_REQ && frame.responseTo === 0) {
      const date = now();
      await sendFrame({
        seq: nextSeq(),
        responseTo: frame.seq,
        code: TuyaBleCode.TIME1_REQ,
        data: buildTime1Payload(date.getTime(), date.getTimezoneOffset()),
      });
    }
    if (frame.code === TuyaBleCode.RECEIVE_DP && frame.responseTo === 0) {
      let points = [];
      try {
        points = parseDatapoints(frame.data);
      } catch {
        points = [];
      }
      for (const fn of dpListeners) fn(points);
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
    async feed(bytes) {
      const message = incoming.feed(bytes);
      if (!message) return;
      const decoded = session.decryptMessage(message);
      if (!decoded) return;
      await handleIncoming(decoded.frame);
    },
    /**
     * @param {(points: ReturnType<typeof parseDatapoints>) => void} fn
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
      await request(TuyaBleCode.DEVICE_INFO);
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
      try {
        await request(TuyaBleCode.DEVICE_STATUS, new Uint8Array(0), 5000);
      } catch {
        // O D9 Pro às vezes só empurra RECEIVE_DP; o handshake já tem session_key.
      }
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

  /** @type {null | { device: any, link: ReturnType<typeof createTuyaBleLink>, lastMm: number | null }} */
  let conn = null;
  /** @type {(() => void)[]} */
  const disconnectListeners = [];

  function notifyDisconnected() {
    for (const fn of disconnectListeners.slice()) fn();
  }

  /**
   * @returns {Promise<import('../../domain/privacy.js').TuyaBleCredentials | null>}
   */
  async function resolveCredentials() {
    const stored = loadTuyaBleCredentials(storage);
    if (stored) return stored;
    if (!fetchFn) return null;
    try {
      const res = await fetchFn('/api/tuya-ble/credentials', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!res.ok) return null;
      const body = await res.json();
      const creds = normalizeTuyaBleCredentials(body);
      if (creds) saveTuyaBleCredentials(creds, storage);
      return creds;
    } catch {
      return null;
    }
  }

  return {
    isAvailable: () => isBluetoothAvailable({ bluetooth }),

    resolveCredentials,

    isConnected: () => Boolean(conn),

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
      if (!bluetooth || typeof bluetooth.requestDevice !== 'function') {
        throw new Error('Web Bluetooth indisponível neste navegador.');
      }
      const normalized = normalizeTuyaBleCredentials(creds);
      if (!normalized) throw new Error('Credenciais Tuya BLE incompletas.');
      const device = await bluetooth.requestDevice({
        filters: [{ services: [TUYA_BLE_ADV_UUID_STR] }],
        optionalServices: [TUYA_BLE_GATT_UUID_STR],
      });
      const server = await device.gatt.connect();
      const service = await server.getPrimaryService(TUYA_BLE_GATT_UUID_STR);
      const notifyChar = await service.getCharacteristic(TUYA_BLE_NOTIFY_UUID_STR);
      const writeChar = await service.getCharacteristic(TUYA_BLE_WRITE_UUID_STR);
      const session = createTuyaBleSession(normalized.localKey);
      const link = createTuyaBleLink({
        session,
        randomIv: deps.randomIv,
        now: deps.now,
        write: async (bytes) => {
          if (typeof writeChar.writeValueWithoutResponse === 'function') {
            await writeChar.writeValueWithoutResponse(bytes);
          } else {
            await writeChar.writeValue(bytes);
          }
        },
      });
      notifyChar.addEventListener('characteristicvaluechanged', (ev) => {
        const dv = /** @type {DataView} */ (ev.target.value);
        const copy = new Uint8Array(dv.byteLength);
        copy.set(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength));
        void link.feed(copy);
      });
      await notifyChar.startNotifications();
      device.addEventListener('gattserverdisconnected', () => {
        if (conn?.device !== device) return;
        conn = null;
        notifyDisconnected();
      });
      await link.handshake(normalized);
      conn = { device, link, lastMm: null };
      return conn;
    },

    /**
     * Fica escutando MEASURE (DP 9 > 0). Não desliga após a primeira leitura.
     * @param {(reading: { ok: true, mm: number }) => void} fn
     * @returns {() => void}
     */
    subscribeMeasures(fn) {
      const current = conn;
      if (!current) throw new Error('Trena não conectada.');
      return current.link.onDatapoints((points) => {
        const reading = measureReadingFromDatapoints(points);
        if (!reading.ok) return;
        if (!isNewLaserMeasure(current.lastMm, reading.mm)) return;
        current.lastMm = reading.mm;
        fn(reading);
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
        const timer = setTimeout(() => {
          off();
          reject(new Error('Nenhuma medida chegou. Aperte MEASURE na trena.'));
        }, timeoutMs);
        try {
          off = this.subscribeMeasures((reading) => {
            off();
            clearTimeout(timer);
            resolve(reading);
          });
        } catch (err) {
          clearTimeout(timer);
          reject(err);
        }
      });
    },
  };
}
