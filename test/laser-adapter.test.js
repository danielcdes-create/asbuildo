/**
 * Adapter BLE: handshake Tuya + MEASURE, com GATT falso.
 * Reusa os vetores pycryptodome de tuya-ble-protocol.test.js.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  TuyaBleCode,
  packDatapoint,
  TuyaDpType,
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

function createFakeBluetooth(options = {}) {
  /** @type {((ev: { target: { value: DataView } }) => void)[]} */
  const notifyFns = [];
  const writeRe = createReassembler();
  const peripheral = createTuyaBleSession(LOCAL_KEY);
  peripheral.decryptMessage(DEVINFO_RSP);
  let step = 0;
  let nextDeviceSeq = 20;
  const commands = [];
  const protocols = [];
  const disconnectFns = [];
  let deviceInfoWire = DEVINFO_RSP;
  if (options.firmware) {
    const frame = peripheral.decryptMessage(DEVINFO_RSP).frame;
    frame.data[0] = options.firmware[0];
    frame.data[1] = options.firmware[1];
    deviceInfoWire = peripheral.encryptFrame({ ...frame, iv: new Uint8Array(16).fill(8) });
  }

  function emitFrame(code, data, responseTo = 0, seq = nextDeviceSeq++) {
    emit(peripheral.encryptFrame({ seq, code, data, responseTo, iv: new Uint8Array(16).fill(9) }));
  }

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
      if (u8[0] === 0) protocols.push(u8[2] >> 4);
      const msg = writeRe.feed(u8);
      if (!msg) return;
      if (step === 0) {
        step = 1;
        emit(deviceInfoWire, 3);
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
        if (options.initialUnit !== null)
          emitFrame(
            TuyaBleCode.RECEIVE_DP,
            packDatapoint(8, TuyaDpType.ENUM, options.initialUnit ?? 118)
          );
        const decoded = peripheral.decryptMessage(msg);
        const wire = peripheral.encryptFrame({
          seq: 4,
          responseTo: decoded?.frame.seq ?? 3,
          code: TuyaBleCode.DPS,
          data: Uint8Array.of(0),
          iv: new Uint8Array(16).fill(4),
        });
        emit(wire, 3);
        return;
      }
      const decoded = peripheral.decryptMessage(msg)?.frame;
      if (decoded?.code !== TuyaBleCode.DPS || decoded.responseTo !== 0) return;
      const value = decoded.data[3] === 1;
      commands.push(value);
      const ack = () =>
        emitFrame(TuyaBleCode.DPS, options.ackData ?? Uint8Array.of(0), decoded.seq);
      const dp = (on) => emitFrame(TuyaBleCode.RECEIVE_DP, packDatapoint(10, TuyaDpType.BOOL, on));
      const distance = (mm = 2133, seq = undefined, unit = 118) =>
        emitFrame(
          TuyaBleCode.RECEIVE_DP,
          Uint8Array.from([
            ...packDatapoint(8, TuyaDpType.ENUM, unit),
            ...packDatapoint(9, TuyaDpType.VALUE, mm),
          ]),
          0,
          seq
        );
      if (options.onCommand) {
        options.onCommand({ value, ack, dp, distance });
        return;
      }
      ack();
      dp(value);
      if (!value) {
        dp(true);
        distance();
      }
    },
  };

  const notifyChar = {
    addEventListener: (_ev, fn) => notifyFns.push(fn),
    removeEventListener: (_ev, fn) => {
      const i = notifyFns.indexOf(fn);
      if (i >= 0) notifyFns.splice(i, 1);
    },
    startNotifications: async () => {},
  };

  const service = {
    getCharacteristic: async (/** @type {string} */ uuid) =>
      String(uuid).includes('2b10') ? notifyChar : writeChar,
  };
  const server = { getPrimaryService: async () => service };
  const device = {
    gatt: {
      connect: async () => {
        step = 0;
        nextDeviceSeq = 20;
        return server;
      },
      disconnect: () => {},
    },
    addEventListener: (_ev, fn) => disconnectFns.push(fn),
    removeEventListener: (_ev, fn) => {
      const i = disconnectFns.indexOf(fn);
      if (i >= 0) disconnectFns.splice(i, 1);
    },
  };

  return {
    requestDevice: async () => device,
    commands,
    protocols,
    disconnect: () => {
      for (const fn of [...disconnectFns]) fn();
    },
    listenerCount: () => notifyFns.length,
    emitMeasure: () => emit(DP9_WIRE, 3),
    emitDp10(seq, value) {
      emit(
        peripheral.encryptFrame({
          seq,
          responseTo: 0,
          code: TuyaBleCode.RECEIVE_DP,
          data: packDatapoint(10, TuyaDpType.BOOL, value),
          iv: new Uint8Array(16).fill(7),
        }),
        3
      );
    },
    emitDistance(seq, mm, unit = null) {
      const chunks = [
        ...(unit === null ? [] : [...packDatapoint(8, TuyaDpType.ENUM, unit)]),
        ...packDatapoint(9, TuyaDpType.VALUE, mm),
      ];
      emit(
        peripheral.encryptFrame({
          seq,
          responseTo: 0,
          code: TuyaBleCode.RECEIVE_DP,
          data: Uint8Array.from(chunks),
          iv: new Uint8Array(16).fill(7),
        }),
        3
      );
    },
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
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.deepEqual(got, [2383]);
    off();
    fake.emitMeasure();
    assert.deepEqual(got, [2383]);
  });

  it('três frames independentes iguais preenchem três leituras; replay não preenche outra', async () => {
    const fake = createFakeBluetooth(),
      adapter = createLaserAdapter({ bluetooth: fake, randomIv: () => new Uint8Array(16).fill(1) });
    await adapter.connect(CREDS);
    const got = [];
    adapter.subscribeMeasures((reading) => got.push(reading));
    fake.emitDistance(101, 2383, 118);
    fake.emitDistance(102, 2383);
    fake.emitDistance(103, 2383);
    fake.emitDistance(103, 2383);
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.deepEqual(
      got.map((r) => r.mm),
      [2383, 2383, 2383]
    );
    assert.equal(new Set(got.map((r) => r.eventId)).size, 3);
    assert.equal(adapter.getCapabilities().triggerSingleMeasure, 'verified');
    await assert.rejects(adapter.triggerSingleMeasure(), /operação inválido/);
  });
  it('unidade desconhecida permanece desconhecida nos próximos lotes', async () => {
    const fake = createFakeBluetooth(),
      adapter = createLaserAdapter({ bluetooth: fake, randomIv: () => new Uint8Array(16).fill(1) });
    await adapter.connect(CREDS);
    const got = [];
    adapter.subscribeMeasures((reading) => got.push(reading.mm));
    fake.emitDistance(201, 2383, 12);
    fake.emitDistance(202, 2383);
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.deepEqual(got, []);
    fake.emitDistance(203, 2383, 118);
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.deepEqual(got, [2383]);
  });
  it('DP10 não certifica emissão física; só o perfil habilita aquisição', async () => {
    const fake = createFakeBluetooth();
    const adapter = createLaserAdapter({
      bluetooth: fake,
      randomIv: () => new Uint8Array(16).fill(1),
    });
    await adapter.connect(CREDS);
    const states = [];
    adapter.subscribeDeviceState((state) => states.push(state.observedLaserState));
    fake.emitDp10(301, true);
    fake.emitDp10(302, false);
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(states.length, 3);
    assert.deepEqual(states, ['unknown', 'unknown', 'unknown']);
    assert.equal(adapter.getCapabilities().setLaserEmission, 'unverified');
    assert.equal(adapter.getCapabilities().triggerSingleMeasure, 'verified');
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

describe('D9 Pro — receita remota verificada', () => {
  const flush = () => new Promise((resolve) => setTimeout(resolve, 10));
  function createClock() {
    const preparation = [];
    return {
      setTimeout(fn, ms) {
        const id = setTimeout(fn, ms === 8000 ? 10000 : Math.min(ms, 150));
        id.unref();
        if (ms === 8000) preparation.push({ id, fn });
        return id;
      },
      clearTimeout,
      async prepare() {
        for (let i = 0; !preparation.length && i < 10; i++) await flush();
        assert.ok(preparation.length, 'preparation starts only after ACK');
        const item = preparation.shift();
        clearTimeout(item.id);
        item.fn();
        await flush();
      },
    };
  }
  async function setup(options = {}) {
    const fake = createFakeBluetooth(options),
      timers = createClock();
    const adapter = createLaserAdapter({
      bluetooth: fake,
      timers,
      randomIv: () => new Uint8Array(16).fill(1),
    });
    await adapter.connect(CREDS);
    return { fake, adapter, timers };
  }

  it('habilita o tuple comprovado e entrega dois valores iguais como operações distintas', async () => {
    const { fake, adapter, timers } = await setup();
    const physical = [];
    adapter.subscribeMeasures((reading) => physical.push(reading));
    const caps = adapter.getCapabilities();
    assert.equal(caps.triggerSingleMeasure, 'verified');
    assert.equal(caps.firmware, '4.2');
    assert.equal(caps.protocol, '3.3');
    assert.equal(caps.hardware, '1.0');
    assert.ok(caps.evidenceId);
    const first = adapter.triggerSingleMeasure({ operationId: 'op1' });
    await flush();
    assert.deepEqual(fake.commands, [true]);
    await assert.rejects(adapter.triggerSingleMeasure({ operationId: 'parallel' }), /andamento/);
    await timers.prepare();
    const a = await first;
    const second = adapter.triggerSingleMeasure({ operationId: 'op2' });
    await timers.prepare();
    const b = await second;
    assert.equal(a.mm, 2133);
    assert.equal(b.mm, 2133);
    assert.equal(a.trigger, 'app');
    assert.equal(a.classification, 'measurement');
    assert.equal(a.correlation, 'verified-cycle');
    assert.equal(a.operationId, 'op1');
    assert.equal(a.capabilityEvidenceId, caps.evidenceId);
    assert.notEqual(a.eventId, b.eventId);
    assert.equal(a.connectionEpoch, adapter.getDeviceState().connectionEpoch);
    assert.deepEqual(fake.commands, [true, false, true, false]);
    assert.equal(fake.protocols[0], 2);
    assert.ok(
      fake.protocols.slice(1).every((p) => p === 3),
      'writes use negotiated protocol 3 after DEVICE_INFO'
    );
    await assert.rejects(adapter.triggerSingleMeasure({ operationId: 'op1' }), /já foi executada/);
    assert.deepEqual(physical, []);
    fake.emitDistance(b.frameSeq, 2133, 118);
    await flush();
    assert.deepEqual(physical, [], 'replayed result cannot fill a physical slot');
    await adapter.disconnect();
    assert.equal(fake.listenerCount(), 0);
    assert.equal(adapter.getCapabilities().triggerSingleMeasure, 'unverified');
  });

  it('firmware desconhecido mantém o comando bloqueado sem escrever', async () => {
    const { fake, adapter } = await setup({ firmware: [4, 3] });
    assert.equal(adapter.getCapabilities().triggerSingleMeasure, 'unverified');
    await assert.rejects(
      adapter.triggerSingleMeasure({ operationId: 'op1' }),
      /receita comprovada/
    );
    assert.deepEqual(fake.commands, []);
    await adapter.disconnect();
  });

  it('unidade ausente bloqueia TX e unidade alterada durante ciclo bloqueia a leitura', async () => {
    const unknown = await setup({ initialUnit: null });
    await assert.rejects(
      unknown.adapter.triggerSingleMeasure({ operationId: 'no-unit' }),
      /milímetros/
    );
    assert.deepEqual(unknown.fake.commands, []);
    await unknown.adapter.disconnect();
    const { adapter, timers } = await setup({
      onCommand: ({ value, ack, dp, distance }) => {
        ack();
        dp(value);
        if (!value) {
          dp(true);
          distance(2133, undefined, 12);
        }
      },
    });
    const rejected = assert.rejects(
      adapter.triggerSingleMeasure({ operationId: 'changed-unit' }),
      /unidade válida/
    );
    await timers.prepare();
    await rejected;
    assert.equal(adapter.getDeviceState().requiresReconnect, true);
    await adapter.disconnect();
  });

  it('cancelar no preparo impede DP10 falso e coloca leituras tardias em quarentena', async () => {
    const { fake, adapter } = await setup();
    const physical = [];
    adapter.subscribeMeasures((r) => physical.push(r));
    const pending = adapter.triggerSingleMeasure({ operationId: 'cancelled' });
    const rejected = assert.rejects(pending, /cancelada/);
    await flush();
    const result = adapter.cancelAcquisition();
    await rejected;
    assert.equal(result.physicalStopConfirmed, false);
    assert.deepEqual(fake.commands, [true]);
    assert.equal(adapter.getDeviceState().requiresReconnect, true);
    fake.emitDistance(500, 2133, 118);
    await flush();
    assert.deepEqual(physical, []);
    await assert.rejects(adapter.triggerSingleMeasure({ operationId: 'retry' }), /Reconecte/);
    await adapter.disconnect();
  });

  it('AbortSignal cancelado antes do envio não escreve; durante preparo cancela localmente', async () => {
    const { fake, adapter } = await setup();
    const already = AbortSignal.abort();
    await assert.rejects(
      adapter.triggerSingleMeasure({ operationId: 'abort0', signal: already }),
      /cancelada/
    );
    assert.deepEqual(fake.commands, []);
    const abort = new AbortController();
    const pending = adapter.triggerSingleMeasure({ operationId: 'abort1', signal: abort.signal });
    const rejected = assert.rejects(pending, /cancelada/);
    await flush();
    abort.abort();
    await rejected;
    assert.deepEqual(fake.commands, [true]);
    await adapter.disconnect();
  });

  it('ACK sem DP9 termina em timeout sem redisparo e exige reconexão', async () => {
    const { fake, adapter, timers } = await setup({
      onCommand: ({ value, ack, dp }) => {
        ack();
        dp(value);
      },
    });
    const pending = adapter.triggerSingleMeasure({ operationId: 'timeout' });
    const rejected = assert.rejects(pending, /Nenhuma medida/);
    await timers.prepare();
    await new Promise((resolve) => setTimeout(resolve, 180));
    await rejected;
    assert.deepEqual(fake.commands, [true, false]);
    assert.equal(adapter.getDeviceState().requiresReconnect, true);
    await adapter.disconnect();
  });

  it('DP9 sem ACK do comando de aquisição é ambíguo e não preenche', async () => {
    const { adapter, timers } = await setup({
      onCommand: ({ value, ack, dp, distance }) => {
        if (value) {
          ack();
          dp(true);
        } else {
          dp(false);
          dp(true);
          distance();
        }
      },
    });
    const physical = [];
    adapter.subscribeMeasures((r) => physical.push(r));
    const rejected = assert.rejects(
      adapter.triggerSingleMeasure({ operationId: 'missing-ack' }),
      /fora do ciclo/
    );
    await timers.prepare();
    await rejected;
    assert.deepEqual(physical, []);
    await adapter.disconnect();
  });

  it('ACK e DP9 sem falso→verdadeiro não comprovam uma aquisição remota', async () => {
    const { adapter, timers } = await setup({
      onCommand: ({ value, ack, dp, distance }) => {
        ack();
        if (value) dp(true);
        else distance();
      },
    });
    const rejected = assert.rejects(
      adapter.triggerSingleMeasure({ operationId: 'no-signature' }),
      /sem assinatura/
    );
    await timers.prepare();
    await rejected;
    assert.equal(adapter.getDeviceState().requiresReconnect, true);
    await adapter.disconnect();
  });

  it('sequência antiga não observada não pode ser usada como resultado novo', async () => {
    const { adapter, timers } = await setup({
      onCommand: ({ value, ack, dp, distance }) => {
        ack();
        dp(value);
        if (!value) {
          dp(true);
          distance(2133, 8);
        }
      },
    });
    const rejected = assert.rejects(
      adapter.triggerSingleMeasure({ operationId: 'old-seq' }),
      /Sequência/
    );
    await timers.prepare();
    await rejected;
    await adapter.disconnect();
  });

  it('desconexão durante preparo rejeita operação e remove observadores GATT', async () => {
    const { adapter, fake } = await setup();
    const rejected = assert.rejects(
      adapter.triggerSingleMeasure({ operationId: 'disconnect' }),
      /desconectada/
    );
    await flush();
    fake.disconnect();
    await rejected;
    assert.equal(adapter.isConnected(), false);
    assert.equal(fake.listenerCount(), 0);
    assert.deepEqual(fake.commands, [true]);
  });

  it('aceita ACK DPS vazio, compatível com o transporte observado', async () => {
    const { adapter, timers } = await setup({ ackData: new Uint8Array() });
    const pending = adapter.triggerSingleMeasure({ operationId: 'empty-ack' });
    await timers.prepare();
    assert.equal((await pending).mm, 2133);
    await adapter.disconnect();
  });

  it('reconexão cria outro epoch e permite ciclo novo depois do cancelamento', async () => {
    const { adapter, timers } = await setup();
    const epoch = adapter.getDeviceState().connectionEpoch;
    const rejected = assert.rejects(
      adapter.triggerSingleMeasure({ operationId: 'cancel-reconnect' }),
      /cancelada/
    );
    await flush();
    adapter.cancelAcquisition();
    await rejected;
    await adapter.disconnect();
    await adapter.connect(CREDS);
    assert.notEqual(adapter.getDeviceState().connectionEpoch, epoch);
    assert.equal(adapter.getDeviceState().requiresReconnect, false);
    // Discard the cancelled callback kept only by the test clock's inspection queue.
    await timers.prepare();
    const pending = adapter.triggerSingleMeasure({ operationId: 'after-reconnect' });
    await timers.prepare();
    assert.equal((await pending).connectionEpoch, adapter.getDeviceState().connectionEpoch);
    await adapter.disconnect();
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
      getAttribute: (k) => attrs[k] ?? null,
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
      session: {
        ...createSession({ profileId: 'essential' }),
        guideViewMode: 'list',
        stage: 'guided_measure',
      },
      guideListSubview: 'form',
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
