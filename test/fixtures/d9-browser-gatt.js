import {
  TuyaBleCode,
  TuyaDpType,
  createReassembler,
  createTuyaBleSession,
  fragmentGatt,
  fromHex,
  packDatapoint,
} from '../../js/domain/tuyaBle.js';

// Public, synthetic credentials and device-info vector shared with the protocol tests.
export const CREDS = {
  uuid: 'aa8bd016432767c8',
  localKey: 'abcdef1234567890',
  deviceId: '0123456789abcdef',
};
const DEVICE_INFO = fromHex(
  '04ffeeddccbbaa99887766554433221100098a92edd51fb1f04f03bf347a478687' +
    'ba51f4f75c2edd8558bcab47c5387f267936448db778ab56bb33ecc3b9933f02' +
    'f8cf97de1c6a432c3d6abb8a6834d1e00062b0a9f576906bd71a146742d227f2' +
    'bdb0ad3c011e106128eba7f5df757a990a59eff603ecad102d5c1a81fdf6e4c7'
);

/** Simulates only the peripheral: production encryption, adapter and browser timers stay real. */
export function createFakeD9Bluetooth() {
  const callbacks = new Set();
  const reassembler = createReassembler();
  const peripheral = createTuyaBleSession(CREDS.localKey);
  peripheral.decryptMessage(DEVICE_INFO);
  const commands = [];
  let step = 0;
  let nextSeq = 20;

  function emit(wire) {
    for (const fragment of fragmentGatt(wire, 3)) {
      const bytes = new Uint8Array(fragment);
      const event = { target: { value: new DataView(bytes.buffer) } };
      for (const callback of callbacks) callback(event);
    }
  }
  function respond(code, data, responseTo = 0, seq = nextSeq++) {
    emit(
      peripheral.encryptFrame({
        seq,
        responseTo,
        code,
        data,
        iv: new Uint8Array(16).fill(9),
      })
    );
  }
  function dp(id, type, value) {
    respond(TuyaBleCode.RECEIVE_DP, packDatapoint(id, type, value));
  }
  const writeCharacteristic = {
    async writeValueWithoutResponse(bytes) {
      const wire = reassembler.feed(bytes);
      if (!wire) return;
      if (step === 0) {
        step = 1;
        emit(DEVICE_INFO);
        return;
      }
      const frame = peripheral.decryptMessage(wire)?.frame;
      if (step === 1) {
        if (frame?.code !== TuyaBleCode.PAIR || !frame.data?.length) return;
        step = 2;
        respond(TuyaBleCode.PAIR, Uint8Array.of(2), frame.seq, 2);
        return;
      }
      if (step === 2) {
        if (frame?.code !== TuyaBleCode.DEVICE_STATUS) return;
        step = 3;
        dp(8, TuyaDpType.ENUM, 118);
        respond(TuyaBleCode.DEVICE_STATUS, Uint8Array.of(0), frame.seq);
        return;
      }
      if (frame?.code !== TuyaBleCode.DPS || frame.responseTo !== 0) return;
      const value = frame.data[3] === 1;
      commands.push(value);
      respond(TuyaBleCode.DPS, Uint8Array.of(0), frame.seq);
      dp(10, TuyaDpType.BOOL, value);
      if (!value) {
        dp(10, TuyaDpType.BOOL, true);
        dp(9, TuyaDpType.VALUE, 2133);
      }
    },
  };
  const disconnectListeners = new Set();
  const notifyCharacteristic = {
    addEventListener: (_event, callback) => callbacks.add(callback),
    removeEventListener: (_event, callback) => callbacks.delete(callback),
    startNotifications: async () => {},
  };
  const service = {
    getCharacteristic: async (uuid) =>
      String(uuid).includes('2b10') ? notifyCharacteristic : writeCharacteristic,
  };
  const device = {
    gatt: {
      connect: async () => {
        step = 0;
        nextSeq = 20;
        return { getPrimaryService: async () => service };
      },
      disconnect: () => {
        for (const fn of [...disconnectListeners]) fn({});
      },
    },
    addEventListener: (event, callback) => {
      if (event === 'gattserverdisconnected') disconnectListeners.add(callback);
    },
    removeEventListener: (event, callback) => {
      if (event === 'gattserverdisconnected') disconnectListeners.delete(callback);
    },
  };
  return {
    requestDevice: async () => device,
    commands,
    listenerCount: () => callbacks.size,
    disconnectListenerCount: () => disconnectListeners.size,
  };
}
