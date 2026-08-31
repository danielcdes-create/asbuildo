/**
 * Protocolo Tuya BLE (domínio). Vetores sintéticos gerados com pycryptodome
 * (mesma AES-CBC zero-pad da lib vendorizada) + DPs em claro da captura
 * 2026-08-30 (ty_medidas_decifradas.txt / ty_trena_laser.txt). Sem local_key
 * real e sem rádio.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  TuyaBleCode,
  TuyaDpType,
  aesCbcDecrypt,
  aesCbcEncrypt,
  buildPairingPayload,
  buildTime1Payload,
  crc16Modbus,
  createReassembler,
  createTuyaBleSession,
  decryptWire,
  deriveLoginKey,
  deriveSessionKey,
  encryptWire,
  fragmentGatt,
  fromHex,
  md5,
  packDatapoint,
  packFrame,
  packVarint,
  parseDatapoints,
  parseDeviceInfo,
  toHex,
  unpackFrame,
  unpackVarint,
} from '../js/domain/tuyaBle.js';

const LOCAL_KEY = 'abcdef1234567890';
const LOGIN_KEY = fromHex('e80b5017098950fc58aad83c8c14978e');
const SESSION_KEY = fromHex('1c798d579ec68cdbcd50d1249eb81048');
const SRAND = fromHex('aabbccddeeff');

describe('md5 / crc16 — vetores conhecidos', () => {
  it('MD5("") RFC 1321', () => {
    assert.equal(toHex(md5(new Uint8Array())), 'd41d8cd98f00b204e9800998ecf8427e');
  });

  it('MD5("abcdef") = login_key do local_key de teste', () => {
    assert.equal(toHex(md5(new TextEncoder().encode('abcdef'))), toHex(LOGIN_KEY));
    assert.equal(toHex(deriveLoginKey(LOCAL_KEY)), toHex(LOGIN_KEY));
  });

  it('session_key = MD5(local_key[:6] + srand)', () => {
    assert.equal(toHex(deriveSessionKey(LOCAL_KEY, SRAND)), toHex(SESSION_KEY));
  });

  it('CRC16 do DEVICE_INFO vazio (seq=1) = 0x9269', () => {
    const header = fromHex('000000010000000000000000');
    assert.equal(crc16Modbus(header), 0x9269);
  });
});

describe('DPs em claro da captura 2026-08-30', () => {
  it('0902040000094f → DP 9 = 2383 mm (2.383 m)', () => {
    const [dp] = parseDatapoints(fromHex('0902040000094f'));
    assert.equal(dp.id, 9);
    assert.equal(dp.type, TuyaDpType.VALUE);
    assert.equal(dp.value, 2383);
  });

  it('0902040000070c → 1804 mm (segunda medida da sessão 2)', () => {
    assert.equal(parseDatapoints(fromHex('0902040000070c'))[0].value, 1804);
  });

  it('0a010101 → DP 10 laser ON; 0a010100 → OFF', () => {
    assert.equal(parseDatapoints(fromHex('0a010101'))[0].value, true);
    assert.equal(parseDatapoints(fromHex('0a010100'))[0].value, false);
    assert.equal(parseDatapoints(fromHex('0a010101'))[0].id, 10);
  });

  it('08040176 → DP 8 unit_switch enum 0x76', () => {
    const [dp] = parseDatapoints(fromHex('08040176'));
    assert.equal(dp.id, 8);
    assert.equal(dp.type, TuyaDpType.ENUM);
    assert.equal(dp.value, 0x76);
  });

  it('packDatapoint roundtrip do DP 9 da captura', () => {
    const packed = packDatapoint(9, TuyaDpType.VALUE, 2383);
    assert.equal(toHex(packed), '0902040000094f');
  });
});

describe('frame + AES-CBC zero-pad (vetor pycryptodome)', () => {
  const DEVINFO_REQ_PLAIN = fromHex('00000001000000000000000092690000');
  const DEVINFO_REQ_WIRE = fromHex(
    '0400112233445566778899aabbccddeeffff9d9c254b68b30e3cad5844f5abca37'
  );
  const IV = fromHex('00112233445566778899aabbccddeeff');

  it('packFrame do DEVICE_INFO vazio bate o plaintext Python', () => {
    assert.equal(
      toHex(packFrame({ seq: 1, code: TuyaBleCode.DEVICE_INFO })),
      toHex(DEVINFO_REQ_PLAIN)
    );
  });

  it('encryptWire com IV fixo bate o ciphertext Python', () => {
    const wire = encryptWire(DEVINFO_REQ_PLAIN, LOGIN_KEY, IV, 0x04);
    assert.equal(toHex(wire), toHex(DEVINFO_REQ_WIRE));
  });

  it('decryptWire recupera o frame e o CRC fecha', () => {
    const plain = decryptWire(DEVINFO_REQ_WIRE, LOGIN_KEY);
    assert.ok(plain);
    const frame = unpackFrame(plain);
    assert.ok(frame);
    assert.equal(frame.seq, 1);
    assert.equal(frame.code, TuyaBleCode.DEVICE_INFO);
    assert.equal(frame.data.length, 0);
  });

  it('chave errada não passa no CRC', () => {
    const junk = decryptWire(DEVINFO_REQ_WIRE, SESSION_KEY);
    assert.ok(junk);
    assert.equal(unpackFrame(junk), null);
  });

  it('AES roundtrip 32 B', () => {
    const data = new Uint8Array(32);
    for (let i = 0; i < 32; i++) data[i] = i;
    const iv = new Uint8Array(16).fill(7);
    const ct = aesCbcEncrypt(LOGIN_KEY, iv, data);
    assert.equal(toHex(aesCbcDecrypt(LOGIN_KEY, iv, ct)), toHex(data));
  });
});

describe('GATT fragmentação / remontagem', () => {
  const WIRE = fromHex('0400112233445566778899aabbccddeeffff9d9c254b68b30e3cad5844f5abca37');

  it('fragmento 0 do DEVICE_INFO req (33 B, proto 2) bate o Python', () => {
    const [frag0, frag1] = fragmentGatt(WIRE, 2);
    assert.equal(toHex(frag0), '0021200400112233445566778899aabbccddeeff');
    assert.equal(frag0.length, 20);
    assert.equal(toHex(frag1), '01ff9d9c254b68b30e3cad5844f5abca37');
  });

  it('reassembler junta os dois fragmentos na mensagem original', () => {
    const re = createReassembler();
    const [frag0, frag1] = fragmentGatt(WIRE, 2);
    assert.equal(re.feed(frag0), null);
    const full = re.feed(frag1);
    assert.ok(full);
    assert.equal(toHex(full), toHex(WIRE));
  });

  it('reassembler recusa fragmento fora de ordem', () => {
    const re = createReassembler();
    const [, frag1] = fragmentGatt(WIRE, 2);
    assert.equal(re.feed(frag1), null);
  });

  it('remontar DEVICE_INFO resposta 129 B (7 fragmentos, proto 3)', () => {
    const wire = fromHex(
      '04ffeeddccbbaa99887766554433221100098a92edd51fb1f04f03bf347a478687' +
        'ba51f4f75c2edd8558bcab47c5387f267936448db778ab56bb33ecc3b9933f02' +
        'f8cf97de1c6a432c3d6abb8a6834d1e00062b0a9f576906bd71a146742d227f2' +
        'bdb0ad3c011e106128eba7f5df757a990a59eff603ecad102d5c1a81fdf6e4c7'
    );
    assert.equal(wire.length, 129);
    const frags = fragmentGatt(wire, 3);
    assert.equal(frags.length, 7);
    const re = createReassembler();
    let got = null;
    for (const frag of frags) got = re.feed(frag);
    assert.ok(got);
    assert.equal(toHex(got), toHex(wire));
  });
});

describe('sessão: DEVICE_INFO → session_key → DP 9', () => {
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

  it('parseDeviceInfo lê fw/proto/srand/bound como no D9 Pro', () => {
    const session = createTuyaBleSession(LOCAL_KEY);
    const msg = session.decryptMessage(DEVINFO_RSP);
    assert.ok(msg);
    const info = parseDeviceInfo(msg.frame.data);
    assert.ok(info);
    assert.equal(info.fw, '4.2');
    assert.equal(info.proto, '3.3');
    assert.equal(info.hw, '1.0');
    assert.equal(info.bound, true);
    assert.equal(toHex(info.srand), toHex(SRAND));
    assert.equal(toHex(session.sessionKey || new Uint8Array()), toHex(SESSION_KEY));
  });

  it('depois do DEVICE_INFO, RECEIVE_DP decifra 2383 mm', () => {
    const session = createTuyaBleSession(LOCAL_KEY);
    assert.ok(session.decryptMessage(DEVINFO_RSP));
    const msg = session.decryptMessage(DP9_WIRE);
    assert.ok(msg);
    assert.equal(msg.frame.code, TuyaBleCode.RECEIVE_DP);
    assert.equal(msg.frame.seq, 5);
    const [dp] = parseDatapoints(msg.frame.data);
    assert.equal(dp.id, 9);
    assert.equal(dp.value, 2383);
  });

  it('RECEIVE_DP antes do DEVICE_INFO não decifra (sem session_key)', () => {
    const session = createTuyaBleSession(LOCAL_KEY);
    assert.equal(session.decryptMessage(DP9_WIRE), null);
  });

  it('encryptFrame RECEIVE_DP com IV fixo bate o vetor Python', () => {
    const session = createTuyaBleSession(LOCAL_KEY);
    assert.ok(session.decryptMessage(DEVINFO_RSP));
    const wire = session.encryptFrame({
      seq: 5,
      code: TuyaBleCode.RECEIVE_DP,
      data: fromHex('0902040000094f'),
      iv: fromHex('0102030405060708090a0b0c0d0e0f10'),
    });
    assert.equal(toHex(wire), toHex(DP9_WIRE));
  });
});

describe('erros de formato', () => {
  it('fromHex recusa comprimento ímpar', () => {
    assert.throws(() => fromHex('abc'), /ímpar/);
  });

  it('local_key curto recusa', () => {
    assert.throws(() => deriveLoginKey('abc'), /6 caracteres/);
  });

  it('unpackFrame recusa CRC quebrado e buffer curto', () => {
    assert.equal(unpackFrame(new Uint8Array(8)), null);
    const good = packFrame({ seq: 1, code: TuyaBleCode.DEVICE_STATUS });
    good[0] ^= 0xff;
    assert.equal(unpackFrame(good), null);
  });

  it('parseDatapoints recusa tipo inválido e length estourada', () => {
    assert.throws(() => parseDatapoints(fromHex('01060101')), /tipo/);
    assert.throws(() => parseDatapoints(fromHex('090204000009')), /mais bytes/);
  });

  it('decryptWire recusa mensagem curta', () => {
    assert.equal(decryptWire(new Uint8Array(16), LOGIN_KEY), null);
  });

  it('encryptFrame sem session_key estoura', () => {
    const session = createTuyaBleSession(LOCAL_KEY);
    assert.throws(
      () =>
        session.encryptFrame({
          seq: 2,
          code: TuyaBleCode.PAIR,
          iv: new Uint8Array(16),
        }),
      /session_key/
    );
  });

  it('packDatapoint bool / enum / string', () => {
    assert.equal(toHex(packDatapoint(10, TuyaDpType.BOOL, true)), '0a010101');
    assert.equal(toHex(packDatapoint(8, TuyaDpType.ENUM, 0x76)), '08040176');
    assert.equal(parseDatapoints(packDatapoint(3, TuyaDpType.STRING, 'TY'))[0].value, 'TY');
  });
});

describe('TIME1 payload', () => {
  it('UTC-3 (offset 180 min) → -300 em int16 BE após o ASCII dos ms', () => {
    const payload = buildTime1Payload(1700000000000, 180);
    assert.equal(new TextDecoder().decode(payload.subarray(0, 13)), '1700000000000');
    assert.equal(payload[13], 0xfe);
    assert.equal(payload[14], 0xd4);
  });
});

describe('PAIR payload e varint', () => {
  it('uuid + local_key[:6] + device_id, 44 B', () => {
    const payload = buildPairingPayload({
      uuid: 'aa8bd016432767c8',
      localKey: LOCAL_KEY,
      deviceId: '0123456789abcdef',
    });
    assert.equal(payload.length, 44);
    assert.equal(
      toHex(payload),
      '6161386264303136343332373637633861626364656630313233343536373839616263646566000000000000'
    );
  });

  it('varint 33 = 0x21; varint 129 = 0x81 0x01', () => {
    assert.equal(toHex(packVarint(33)), '21');
    assert.equal(toHex(packVarint(129)), '8101');
    assert.deepEqual(unpackVarint(fromHex('8101'), 0), { value: 129, next: 2 });
  });
});
