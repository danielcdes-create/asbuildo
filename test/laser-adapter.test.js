/**
 * Adapter BLE: handshake Tuya + MEASURE, com GATT falso.
 * Reusa os vetores pycryptodome de tuya-ble-protocol.test.js.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  TuyaBleCode,
  createReassembler,
  createTuyaBleSession,
  fragmentGatt,
  fromHex,
} from '../js/domain/tuyaBle.js';
import { createLaserAdapter, isBluetoothAvailable } from '../js/app/adapters/laserAdapter.js';
import { createSession } from '../js/domain/session.js';
import { createAppStore } from '../js/app/store.js';
import { createGuideHandlers } from '../js/app/shell/guideHandlers.js';

const LOCAL_KEY = 'abcdef1234567890';
const CREDS = {
  uuid: 'aa8bd016432767c8',
  localKey: LOCAL_KEY,
  deviceId: '0123456789abcdef',
};
const DEVINFO_RSP = fromHex(
  '04ffeeddccbbaa99887766554433221100098a92edd51fb1f04f03bf347a478687' +
    'ba51f4f75c2edd8558bcab47c5387f267936448db778ab56bb33ecc3b9933f02' +
    'f8cf97de1c6a432c3d6abb8a6834d1e00062b0a9f576906bd71a146742d227f2' +
    'bdb0ad3c011e106128eba7f5df757a990a59eff603ecad102d5c1a81fdf6e4c7'
);
const DP9_WIRE = fromHex(
  '050102030405060708090a0b0c0d0e0f1026fdaff5b2632adf958493766c4f3760' +
    '71f4c847e217398fc7e2bdb785b380d5'
);

function createFakeBluetooth() {
  /** @type {((ev: { target: { value: DataView } }) => void)[]} */
  const notifyFns = [];
  const writeRe = createReassembler();
  const peripheral = createTuyaBleSession(LOCAL_KEY);
  peripheral.decryptMessage(DEVINFO_RSP);
  let step = 0;

  function emit(wire, proto = 3) {
    for (const frag of fragmentGatt(wire, proto)) {
      const copy = new Uint8Array(frag);
      const value = new DataView(copy.buffer);
      for (const fn of notifyFns) fn({ target: { value } });
    }
  }

  const writeChar = {
    writeValueWithoutResponse: async (/** @type {Uint8Array} */ bytes) => {
      const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
      const msg = writeRe.feed(u8);
      if (!msg) return;
      if (step === 0) {
        step = 1;
        emit(DEVINFO_RSP, 3);
        return;
      }
      if (step === 1) {
        step = 2;
        const decoded = peripheral.decryptMessage(msg);
        const wire = peripheral.encryptFrame({
          seq: 2,
          responseTo: decoded?.frame.seq ?? 2,
          code: TuyaBleCode.PAIR,
          data: Uint8Array.of(2),
          iv: new Uint8Array(16).fill(3),
        });
        emit(wire, 3);
        return;
      }
      if (step === 2) {
        step = 3;
        const decoded = peripheral.decryptMessage(msg);
        const wire = peripheral.encryptFrame({
          seq: 4,
          responseTo: decoded?.frame.seq ?? 3,
          code: TuyaBleCode.DPS,
          data: Uint8Array.of(0),
          iv: new Uint8Array(16).fill(4),
        });
        emit(wire, 3);
      }
    },
  };

  const notifyChar = {
    addEventListener: (_ev, fn) => notifyFns.push(fn),
    startNotifications: async () => {},
  };

  const service = {
    getCharacteristic: async (/** @type {string} */ uuid) =>
      String(uuid).includes('2b10') ? notifyChar : writeChar,
  };
  const server = { getPrimaryService: async () => service };
  const device = {
    gatt: { connect: async () => server, disconnect: () => {} },
    addEventListener: () => {},
  };

  return {
    requestDevice: async () => device,
    emitMeasure: () => emit(DP9_WIRE, 3),
  };
}

describe('createLaserAdapter — handshake + MEASURE', () => {
  it('isBluetoothAvailable segue requestDevice', () => {
    assert.equal(isBluetoothAvailable({ bluetooth: null }), false);
    assert.equal(isBluetoothAvailable({ bluetooth: { requestDevice: async () => ({}) } }), true);
  });

  it('conecta, espera MEASURE e devolve 2383 mm', async () => {
    const fake = createFakeBluetooth();
    const adapter = createLaserAdapter({
      bluetooth: fake,
      randomIv: () => new Uint8Array(16).fill(1),
    });
    await adapter.connect(CREDS);
    const pending = adapter.waitForMeasure({ timeoutMs: 2000 });
    fake.emitMeasure();
    const reading = await pending;
    assert.equal(reading.ok, true);
    assert.equal(reading.mm, 2383);
  });

  it('subscribeMeasures entrega vários MEASURE sem desligar', async () => {
    const fake = createFakeBluetooth();
    const adapter = createLaserAdapter({
      bluetooth: fake,
      randomIv: () => new Uint8Array(16).fill(1),
    });
    await adapter.connect(CREDS);
    const got = [];
    const off = adapter.subscribeMeasures((reading) => got.push(reading.mm));
    fake.emitMeasure();
    fake.emitMeasure();
    fake.emitMeasure();
    assert.deepEqual(got, [2383]);
    off();
    fake.emitMeasure();
    assert.deepEqual(got, [2383]);
  });

  it('resolveCredentials usa localStorage e não chama a rede', async () => {
    const calls = [];
    const store = {
      getItem: () =>
        JSON.stringify({ uuid: CREDS.uuid, localKey: CREDS.localKey, deviceId: CREDS.deviceId }),
      setItem: () => {},
      removeItem: () => {},
    };
    const adapter = createLaserAdapter({
      localStorage: /** @type {any} */ (store),
      fetch: async (url) => {
        calls.push(url);
        throw new Error('não deveria buscar');
      },
    });
    const creds = await adapter.resolveCredentials();
    assert.equal(creds?.uuid, CREDS.uuid);
    assert.equal(calls.length, 0);
  });
});

describe('guia — botão Trena preenche r1', () => {
  /** @param {string} id */
  function el(id) {
    const classes = new Set(['hidden']);
    const attrs = /** @type {Record<string, string>} */ ({});
    return {
      id,
      textContent: '',
      value: '',
      classList: {
        add: (/** @type {string[]} */ ...c) => c.forEach((x) => classes.add(x)),
        remove: (/** @type {string[]} */ ...c) => c.forEach((x) => classes.delete(x)),
        toggle: (/** @type {string} */ c, /** @type {boolean} */ force) => {
          if (force) classes.add(c);
          else classes.delete(c);
        },
        contains: (/** @type {string} */ c) => classes.has(c),
      },
      setAttribute: (k, v) => {
        attrs[k] = String(v);
      },
      dispatchEvent: () => {},
      _classes: classes,
    };
  }

  it('origem insegura explica HTTPS/localhost e não chama connect', async () => {
    const nodes = {
      'laser-reading-msg': el('laser-reading-msg'),
      'btn-laser-reading': el('btn-laser-reading'),
      r1: el('r1'),
      r2: el('r2'),
      r3: el('r3'),
    };
    const prevWindow = globalThis.window;
    globalThis.window = /** @type {any} */ ({ isSecureContext: false });
    let connected = false;
    const store = createAppStore({ session: createSession({ profileId: 'essential' }) });
    const handlers = createGuideHandlers({
      $: (id) => nodes[id] || null,
      store,
      getSession: () => store.getState().session,
      escapeHtml: (s) => String(s ?? ''),
      fmt: (mm) => `${mm} mm`,
      persist: () => ({ ok: true }),
      guide: {},
      intakeDraft: {},
      laser: {
        isAvailable: () => true,
        connect: async () => {
          connected = true;
        },
        resolveCredentials: async () => CREDS,
        waitForMeasure: async () => ({ ok: true, mm: 2383 }),
      },
    });
    await handlers.onLaserReadingDom();
    globalThis.window = prevWindow;
    assert.match(nodes['laser-reading-msg'].textContent, /origem segura/i);
    assert.equal(connected, false);
  });

  it('um toque escuta: 3 MEASURE preenchem r1 r2 r3; o 4º não sobrescreve', async () => {
    const nodes = {
      'laser-reading-msg': el('laser-reading-msg'),
      'btn-laser-reading': el('btn-laser-reading'),
      r1: el('r1'),
      r2: el('r2'),
      r3: el('r3'),
    };
    const prevWindow = globalThis.window;
    globalThis.window = /** @type {any} */ ({ isSecureContext: true });
    const store = createAppStore({
      session: { ...createSession({ profileId: 'essential' }), guideViewMode: 'wizard' },
    });
    /** @type {null | ((r: { ok: true, mm: number }) => void)} */
    let deliver = null;
    let unsubCount = 0;
    const handlers = createGuideHandlers({
      $: (id) => nodes[id] || null,
      store,
      getSession: () => store.getState().session,
      escapeHtml: (s) => String(s ?? ''),
      fmt: (mm) => `${mm} mm`,
      persist: () => ({ ok: true }),
      guide: {},
      intakeDraft: {},
      laser: {
        isAvailable: () => true,
        resolveCredentials: async () => CREDS,
        connect: async () => {},
        isConnected: () => true,
        subscribeMeasures: (fn) => {
          deliver = fn;
          return () => {
            unsubCount += 1;
            deliver = null;
          };
        },
      },
    });
    await handlers.onLaserReadingDom();
    assert.match(nodes['btn-laser-reading'].textContent, /ligada/i);
    assert.equal(typeof deliver, 'function');
    deliver?.({ ok: true, mm: 2047 });
    deliver?.({ ok: true, mm: 2255 });
    deliver?.({ ok: true, mm: 2637 });
    assert.equal(nodes.r1.value, '2047');
    assert.equal(nodes.r2.value, '2255');
    assert.equal(nodes.r3.value, '2637');
    deliver?.({ ok: true, mm: 9999 });
    assert.equal(nodes.r1.value, '2047');
    assert.equal(nodes.r3.value, '2637');
    assert.match(nodes['laser-reading-msg'].textContent, /3\/3/);

    await handlers.onLaserReadingDom();
    assert.equal(unsubCount, 1);
    assert.match(nodes['laser-reading-msg'].textContent, /pausa/i);
    assert.equal(nodes['btn-laser-reading'].textContent.trim(), '📡 Trena');
    globalThis.window = prevWindow;
  });

  it('MEASURE no menu Lista livre não preenche r1/r2/r3 invisíveis', async () => {
    const nodes = {
      'laser-reading-msg': el('laser-reading-msg'),
      'btn-laser-reading': el('btn-laser-reading'),
      r1: el('r1'),
      r2: el('r2'),
      r3: el('r3'),
      'measure-form': el('measure-form'),
      'guide-step-view': el('guide-step-view'),
    };
    nodes['guide-step-view'].classList.add('hidden');
    const prevWindow = globalThis.window;
    globalThis.window = /** @type {any} */ ({ isSecureContext: true });
    const store = createAppStore({
      session: { ...createSession({ profileId: 'essential' }), guideViewMode: 'list' },
      guideListSubview: 'menu',
    });
    /** @type {null | ((r: { ok: true, mm: number }) => void)} */
    let deliver = null;
    const handlers = createGuideHandlers({
      $: (id) => nodes[id] || null,
      store,
      getSession: () => store.getState().session,
      escapeHtml: (s) => String(s ?? ''),
      fmt: (mm) => `${mm} mm`,
      persist: () => ({ ok: true }),
      guide: {},
      intakeDraft: {},
      laser: {
        isAvailable: () => true,
        resolveCredentials: async () => CREDS,
        connect: async () => {},
        isConnected: () => true,
        subscribeMeasures: (fn) => {
          deliver = fn;
          return () => {};
        },
      },
    });
    await handlers.onLaserReadingDom();
    deliver?.({ ok: true, mm: 2047 });
    assert.equal(nodes.r1.value, '');
    assert.match(nodes['laser-reading-msg'].textContent, /abra uma etapa/i);
    globalThis.window = prevWindow;
  });
});
