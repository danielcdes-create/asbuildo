// @ts-check
/**
 * Protocolo Tuya BLE (domínio puro). Sem `navigator.bluetooth`.
 *
 * Confirmado no D9 Pro (2026-08-30): AES-128-CBC com padding zero (não PKCS#7),
 * login_key = MD5(local_key[:6]), session_key = MD5(local_key[:6] + srand).
 * WebCrypto AES-CBC exige PKCS#7 e quebraria os frames — AES e MD5 são puros.
 */

export const TUYA_BLE_ADV_UUID = 0xa201;
export const TUYA_BLE_GATT_UUID = 0x1910;
export const TUYA_BLE_NOTIFY_UUID = 0x2b10;
export const TUYA_BLE_WRITE_UUID = 0x2b11;
export const TUYA_BLE_GATT_MTU = 20;

export const TuyaBleCode = Object.freeze({
  DEVICE_INFO: 0x0000,
  PAIR: 0x0001,
  DPS: 0x0002,
  DEVICE_STATUS: 0x0003,
  RECEIVE_DP: 0x8001,
  RECEIVE_TIME_DP: 0x8003,
  TIME1_REQ: 0x8011,
  TIME2_REQ: 0x8012,
});

export const TuyaDpType = Object.freeze({
  RAW: 0,
  BOOL: 1,
  VALUE: 2,
  STRING: 3,
  ENUM: 4,
  BITMAP: 5,
});

export const SECURITY_LOGIN = 0x04;
export const SECURITY_SESSION = 0x05;

/**
 * @param {string} hex
 * @returns {Uint8Array}
 */
export function fromHex(hex) {
  const cleaned = String(hex).replace(/\s+/g, '');
  if (cleaned.length % 2 !== 0) throw new Error('hex de comprimento ímpar');
  const out = new Uint8Array(cleaned.length / 2);
  for (let i = 0; i < out.length; i++) {
    const byte = Number.parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
    if (!Number.isFinite(byte)) throw new Error('hex inválido');
    out[i] = byte;
  }
  return out;
}

/**
 * @param {Uint8Array} bytes
 * @returns {string}
 */
export function toHex(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
  return out;
}

/**
 * @param {string} localKey
 * @returns {Uint8Array}
 */
export function localKeyPrefix(localKey) {
  const text = String(localKey || '');
  if (text.length < 6) throw new Error('local_key precisa de pelo menos 6 caracteres');
  return new TextEncoder().encode(text.slice(0, 6));
}

/** @param {string} localKey */
export function deriveLoginKey(localKey) {
  return md5(localKeyPrefix(localKey));
}

/**
 * @param {string} localKey
 * @param {Uint8Array} srand
 */
export function deriveSessionKey(localKey, srand) {
  const prefix = localKeyPrefix(localKey);
  const joined = new Uint8Array(prefix.length + srand.length);
  joined.set(prefix, 0);
  joined.set(srand, prefix.length);
  return md5(joined);
}

/**
 * CRC16-Modbus (polinômio 0xA001, init 0xFFFF) — igual à lib tuya_ble.
 * @param {Uint8Array} data
 * @returns {number}
 */
export function crc16Modbus(data) {
  let crc = 0xffff;
  for (let i = 0; i < data.length; i++) {
    crc ^= data[i] & 255;
    for (let b = 0; b < 8; b++) {
      const bit = crc & 1;
      crc >>= 1;
      if (bit) crc ^= 0xa001;
    }
  }
  return crc;
}

/**
 * @param {number} value
 * @returns {Uint8Array}
 */
export function packVarint(value) {
  if (!Number.isInteger(value) || value < 0 || value > 0x0fffffff)
    throw new Error('varint inválido');
  const bytes = [];
  let n = value >>> 0;
  while (true) {
    let curr = n & 0x7f;
    n >>>= 7;
    if (n !== 0) curr |= 0x80;
    bytes.push(curr);
    if (n === 0) break;
  }
  return Uint8Array.from(bytes);
}

/**
 * @param {Uint8Array} data
 * @param {number} start
 * @returns {{ value: number, next: number } | null}
 */
export function unpackVarint(data, start) {
  let result = 0;
  let offset = 0;
  while (offset < 5) {
    const pos = start + offset;
    if (pos >= data.length) return null;
    const curr = data[pos];
    result |= (curr & 0x7f) << (offset * 7);
    offset += 1;
    if ((curr & 0x80) === 0) break;
  }
  if (offset > 4) return null;
  return { value: result, next: start + offset };
}

/**
 * seq(4) | response_to(4) | code(2) | len(2) | data | crc16(2) | pad 0 até 16
 * @param {{ seq: number, responseTo?: number, code: number, data?: Uint8Array }} frame
 * @returns {Uint8Array}
 */
export function packFrame(frame) {
  const data = frame.data || new Uint8Array(0);
  const body = new Uint8Array(12 + data.length);
  writeU32be(body, 0, frame.seq);
  writeU32be(body, 4, frame.responseTo || 0);
  writeU16be(body, 8, frame.code);
  writeU16be(body, 10, data.length);
  body.set(data, 12);
  const withCrc = new Uint8Array(body.length + 2);
  withCrc.set(body, 0);
  writeU16be(withCrc, body.length, crc16Modbus(body));
  const pad = (16 - (withCrc.length % 16)) % 16;
  if (pad === 0) return withCrc;
  const padded = new Uint8Array(withCrc.length + pad);
  padded.set(withCrc, 0);
  return padded;
}

/**
 * @param {Uint8Array} raw
 * @returns {{ seq: number, responseTo: number, code: number, data: Uint8Array } | null}
 */
export function unpackFrame(raw) {
  if (raw.length < 14) return null;
  const length = readU16be(raw, 10);
  const end = 12 + length;
  if (end + 2 > raw.length) return null;
  const frameCrc = readU16be(raw, end);
  if (crc16Modbus(raw.subarray(0, end)) !== frameCrc) return null;
  return {
    seq: readU32be(raw, 0),
    responseTo: readU32be(raw, 4),
    code: readU16be(raw, 8),
    data: raw.slice(12, end),
  };
}

/**
 * @param {Uint8Array} plaintext already padded
 * @param {Uint8Array} key
 * @param {Uint8Array} iv
 * @param {number} flag
 */
export function encryptWire(plaintext, key, iv, flag) {
  const ct = aesCbcEncrypt(key, iv, plaintext);
  const out = new Uint8Array(1 + iv.length + ct.length);
  out[0] = flag;
  out.set(iv, 1);
  out.set(ct, 17);
  return out;
}

/**
 * @param {Uint8Array} message flag|iv|ct
 * @param {Uint8Array} key
 * @returns {Uint8Array | null}
 */
export function decryptWire(message, key) {
  if (message.length < 33 || (message.length - 17) % 16 !== 0) return null;
  const iv = message.subarray(1, 17);
  const ct = message.subarray(17);
  return aesCbcDecrypt(key, iv, ct);
}

/**
 * @param {Uint8Array} encrypted flag|iv|ct
 * @param {number} [protocolVersion] nibble alta do byte de versão (app=2, aparelho=3)
 * @param {number} [mtu]
 * @returns {Uint8Array[]}
 */
export function fragmentGatt(encrypted, protocolVersion = 2, mtu = TUYA_BLE_GATT_MTU) {
  /** @type {Uint8Array[]} */
  const packets = [];
  let packetNum = 0;
  let pos = 0;
  while (pos < encrypted.length) {
    const num = packVarint(packetNum);
    /** @type {Uint8Array} */
    let header = num;
    if (packetNum === 0) {
      const total = packVarint(encrypted.length);
      header = concatBytes(num, total, Uint8Array.of((protocolVersion << 4) & 0xf0));
    }
    const take = Math.max(1, mtu - header.length);
    const part = encrypted.subarray(pos, pos + take);
    packets.push(concatBytes(header, part));
    pos += part.length;
    packetNum += 1;
  }
  return packets;
}

/**
 * Remonta um sentido (write ou notify). `feed` devolve a mensagem completa
 * (flag|iv|ct) ou null enquanto junta / se o fragmento for lixo.
 */
export function createReassembler() {
  /** @type {Uint8Array} */
  let buffer = new Uint8Array(0);
  let expectedLength = 0;
  let expectedPacket = 0;
  let active = false;

  return {
    /**
     * @param {Uint8Array} data
     * @returns {Uint8Array | null}
     */
    feed(data) {
      const packet = unpackVarint(data, 0);
      if (!packet) {
        active = false;
        return null;
      }
      let pos = packet.next;
      if (packet.value === 0) {
        const total = unpackVarint(data, pos);
        if (!total) {
          active = false;
          return null;
        }
        if (!looksTuyaLength(total.value) || total.next >= data.length) {
          active = false;
          return null;
        }
        pos = total.next + 1; // byte de versão
        buffer = new Uint8Array(0);
        expectedLength = total.value;
        expectedPacket = 1;
        active = true;
      } else if (!active || packet.value !== expectedPacket) {
        active = false;
        return null;
      } else {
        expectedPacket += 1;
      }
      buffer = concatBytes(buffer, data.subarray(pos));
      if (buffer.length > expectedLength) {
        active = false;
        return null;
      }
      if (buffer.length === expectedLength) {
        active = false;
        const complete = buffer;
        buffer = new Uint8Array(0);
        return complete;
      }
      return null;
    },
  };
}

/**
 * @param {Uint8Array} data
 * @returns {{ id: number, type: number, value: number | boolean | string | Uint8Array }[]}
 */
export function parseDatapoints(data) {
  /** @type {{ id: number, type: number, value: number | boolean | string | Uint8Array }[]} */
  const out = [];
  let pos = 0;
  while (pos < data.length) {
    if (data.length - pos < 3) throw new Error('DP truncado');
    const id = data[pos];
    pos += 1;
    const rawType = data[pos];
    if (rawType > TuyaDpType.BITMAP) throw new Error(`tipo de DP inválido: ${rawType}`);
    pos += 1;
    const dataLen = data[pos];
    pos += 1;
    const end = pos + dataLen;
    if (end > data.length) throw new Error('DP declara mais bytes do que existem');
    const rawValue = data.subarray(pos, end);
    if (rawType === TuyaDpType.VALUE && dataLen !== 4)
      throw new Error('DP VALUE exige quatro bytes');
    if (rawType === TuyaDpType.BOOL && (dataLen !== 1 || rawValue[0] > 1))
      throw new Error('DP BOOL inválido');
    if (rawType === TuyaDpType.ENUM && dataLen !== 1) throw new Error('DP ENUM inválido');
    out.push({ id, type: rawType, value: decodeDpValue(rawType, rawValue) });
    pos = end;
  }
  return out;
}

/**
 * @param {number} id
 * @param {number} type
 * @param {number | boolean | string | Uint8Array} value
 * @returns {Uint8Array}
 */
export function packDatapoint(id, type, value) {
  const raw = encodeDpValue(type, value);
  if (raw.length > 255) throw new RangeError('DP payload excede 255 bytes');
  const out = new Uint8Array(3 + raw.length);
  out[0] = id;
  out[1] = type;
  out[2] = raw.length;
  out.set(raw, 3);
  return out;
}

/**
 * @param {Uint8Array} data
 * @returns {{ fw: string, proto: string, flags: number, bound: boolean, srand: Uint8Array, hw: string, authKey: Uint8Array } | null}
 */
export function parseDeviceInfo(data) {
  if (data.length < 46) return null;
  return {
    fw: `${data[0]}.${data[1]}`,
    proto: `${data[2]}.${data[3]}`,
    flags: data[4],
    bound: data[5] !== 0,
    srand: data.slice(6, 12),
    hw: `${data[12]}.${data[13]}`,
    authKey: data.slice(14, 46),
  };
}

/**
 * uuid + local_key[:6] + device_id, zero-pad 44 B — FUN_SENDER_PAIR.
 * @param {{ uuid: string, localKey: string, deviceId: string }} creds
 */
export function buildPairingPayload(creds) {
  const uuid = new TextEncoder().encode(creds.uuid);
  const prefix = localKeyPrefix(creds.localKey);
  const deviceId = new TextEncoder().encode(creds.deviceId);
  const out = new Uint8Array(44);
  let pos = 0;
  for (const part of [uuid, prefix, deviceId]) {
    if (pos + part.length > 44) throw new Error('payload de PAIR excede 44 B');
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

/**
 * @param {string} localKey
 */
/**
 * Resposta a FUN_RECEIVE_TIME1_REQ: ASCII ms + int16 BE do fuso em
 * centésimos de hora (UTC-3 → -300). Espelha a lib Python
 * `-int(time.timezone / 36)`.
 * @param {number} [nowMs]
 * @param {number} [timezoneOffsetMin] `Date#getTimezoneOffset` (minutos a oeste de UTC)
 */
export function buildTime1Payload(nowMs = Date.now(), timezoneOffsetMin) {
  const offset =
    typeof timezoneOffsetMin === 'number' ? timezoneOffsetMin : new Date(nowMs).getTimezoneOffset();
  const ascii = new TextEncoder().encode(String(nowMs));
  const hundredths = Math.round((-offset * 100) / 60);
  const out = new Uint8Array(ascii.length + 2);
  out.set(ascii, 0);
  writeU16be(out, ascii.length, hundredths & 0xffff);
  return out;
}

/**
 * Resposta a FUN_RECEIVE_TIME2_REQ (0x8012): struct binária de 10 bytes
 * `[0, year%100, month(1..12), day(1..31), hour, min, sec, weekday(1=Seg..7=Dom), tz_hi, tz_lo]`.
 * @param {Date | number} [dateInput]
 * @param {number} [timezoneOffsetMin]
 */
export function buildTime2Payload(dateInput = new Date(), timezoneOffsetMin) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const offset = typeof timezoneOffsetMin === 'number' ? timezoneOffsetMin : d.getTimezoneOffset();
  const hundredths = Math.round((-offset * 100) / 60);
  const jsDay = d.getDay();
  const isoWeekday = jsDay === 0 ? 7 : jsDay;
  const out = new Uint8Array(10);
  out[0] = 0;
  out[1] = ((d.getFullYear() % 100) + 100) % 100;
  out[2] = d.getMonth() + 1;
  out[3] = d.getDate();
  out[4] = d.getHours();
  out[5] = d.getMinutes();
  out[6] = d.getSeconds();
  out[7] = isoWeekday;
  writeU16be(out, 8, hundredths & 0xffff);
  return out;
}

/**
 * @param {string} localKey
 */
export function createTuyaBleSession(localKey) {
  const loginKey = deriveLoginKey(localKey);
  /** @type {Uint8Array | null} */
  let sessionKey = null;
  /** @type {Uint8Array | null} */
  let authKey = null;
  let paired = false;

  return {
    loginKey,
    get sessionKey() {
      return sessionKey;
    },
    get authKey() {
      return authKey;
    },
    get paired() {
      return paired;
    },
    /**
     * Trava monotonicamente a sessão no nível SECURITY_SESSION (0x05) após PairResp válido,
     * bloqueando downgrade para loginKey (0x04) ou replay de DEVICE_INFO (0x0000).
     */
    markPaired() {
      if (!sessionKey) {
        throw new Error('session_key ausente ao consolidar pareamento Tuya BLE');
      }
      paired = true;
    },
    /**
     * @param {number} flag
     * @returns {Uint8Array | null}
     */
    keyForFlag(flag) {
      if (paired && flag !== SECURITY_SESSION) return null;
      if (flag === SECURITY_LOGIN) return loginKey;
      if (flag === SECURITY_SESSION) return sessionKey;
      if (flag === 1) return authKey;
      return null;
    },
    /** @param {Uint8Array} data */
    absorbDeviceInfo(data) {
      if (paired) return false;
      const info = parseDeviceInfo(data);
      if (!info) return false;
      sessionKey = deriveSessionKey(localKey, info.srand);
      authKey = info.authKey;
      return true;
    },
    /**
     * @param {Uint8Array} message
     * @returns {{ flag: number, frame: NonNullable<ReturnType<typeof unpackFrame>> } | null}
     */
    decryptMessage(message) {
      const flag = message[0];
      if (paired && flag !== SECURITY_SESSION) return null;
      const key = this.keyForFlag(flag);
      if (!key) return null;
      const plain = decryptWire(message, key);
      if (!plain) return null;
      const frame = unpackFrame(plain);
      if (!frame) return null;
      if (frame.code === TuyaBleCode.DEVICE_INFO) {
        if (paired) return null;
        if (frame.responseTo !== 0) {
          if (!this.absorbDeviceInfo(frame.data)) return null;
        }
      }
      return { flag, frame };
    },
    /**
     * @param {{ seq: number, responseTo?: number, code: number, data?: Uint8Array, iv: Uint8Array }} opts
     */
    encryptFrame(opts) {
      if (paired && opts.code === TuyaBleCode.DEVICE_INFO) {
        throw new Error('sessão Tuya BLE já pareada bloqueia renegociação DEVICE_INFO');
      }
      const flag = opts.code === TuyaBleCode.DEVICE_INFO ? SECURITY_LOGIN : SECURITY_SESSION;
      const key = this.keyForFlag(flag);
      if (!key) throw new Error('session_key ainda não derivada');
      const plain = packFrame(opts);
      return encryptWire(plain, key, opts.iv, flag);
    },
  };
}

/**
 * @param {number} n
 * @returns {boolean}
 */
function looksTuyaLength(n) {
  return n >= 33 && n <= 4096 && (n - 17) % 16 === 0;
}

/**
 * @param {number} type
 * @param {Uint8Array} raw
 */
function decodeDpValue(type, raw) {
  switch (type) {
    case TuyaDpType.RAW:
    case TuyaDpType.BITMAP:
      return raw.slice();
    case TuyaDpType.BOOL:
      return signedBe(raw) !== 0;
    case TuyaDpType.VALUE:
      return signedBe(raw);
    case TuyaDpType.ENUM:
      return raw.length ? raw[0] : 0;
    case TuyaDpType.STRING:
      return new TextDecoder().decode(raw);
    default:
      throw new Error(`tipo de DP inválido: ${type}`);
  }
}

/**
 * @param {number} type
 * @param {number | boolean | string | Uint8Array} value
 */
function encodeDpValue(type, value) {
  switch (type) {
    case TuyaDpType.RAW:
    case TuyaDpType.BITMAP:
      return value instanceof Uint8Array ? value : fromHex(String(value));
    case TuyaDpType.BOOL:
      return Uint8Array.of(value ? 1 : 0);
    case TuyaDpType.VALUE:
      return u32be(/** @type {number} */ (value));
    case TuyaDpType.ENUM: {
      const n = Number(value);
      if (!Number.isInteger(n) || n < 0 || n > 255) throw new RangeError('DP ENUM inválido');
      return Uint8Array.of(n);
    }
    case TuyaDpType.STRING:
      return new TextEncoder().encode(String(value));
    default:
      throw new Error(`tipo de DP inválido: ${type}`);
  }
}

/** @param {Uint8Array} raw */
function signedBe(raw) {
  if (raw.length === 0) return 0;
  if (raw.length === 4) {
    const u = readU32be(raw, 0);
    return u > 0x7fffffff ? u - 0x100000000 : u;
  }
  let n = 0;
  for (let i = 0; i < raw.length; i++) n = (n << 8) | raw[i];
  const bits = raw.length * 8;
  const sign = 1 << (bits - 1);
  if (n & sign) n -= 2 ** bits;
  return n;
}

/** @param {number} n */
function u32be(n) {
  const out = new Uint8Array(4);
  writeU32be(out, 0, n);
  return out;
}

/** @param {Uint8Array} buf @param {number} offset @param {number} value */
function writeU16be(buf, offset, value) {
  buf[offset] = (value >>> 8) & 0xff;
  buf[offset + 1] = value & 0xff;
}

/** @param {Uint8Array} buf @param {number} offset @param {number} value */
function writeU32be(buf, offset, value) {
  buf[offset] = (value >>> 24) & 0xff;
  buf[offset + 1] = (value >>> 16) & 0xff;
  buf[offset + 2] = (value >>> 8) & 0xff;
  buf[offset + 3] = value & 0xff;
}

/** @param {Uint8Array} buf @param {number} offset */
function readU16be(buf, offset) {
  return ((buf[offset] << 8) | buf[offset + 1]) >>> 0;
}

/** @param {Uint8Array} buf @param {number} offset */
function readU32be(buf, offset) {
  return (
    ((buf[offset] << 24) | (buf[offset + 1] << 16) | (buf[offset + 2] << 8) | buf[offset + 3]) >>> 0
  );
}

/** @param {...Uint8Array} parts */
function concatBytes(...parts) {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

// --- MD5 (RFC 1321) -------------------------------------------------------

/**
 * @param {Uint8Array} bytes
 * @returns {Uint8Array} 16 bytes
 */
export function md5(bytes) {
  const orig = bytes;
  const bitLen = orig.length * 8;
  const withOne = orig.length + 1;
  const paddedLen = ((withOne + 8 + 63) & ~63) >>> 0;
  const buf = new Uint8Array(paddedLen);
  buf.set(orig, 0);
  buf[orig.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, bitLen >>> 0, true);
  view.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000), true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;
  const w = new Uint32Array(16);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, true);
    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;
    for (let i = 0; i < 64; i++) {
      let f;
      let g;
      if (i < 16) {
        f = (b & c) | (~b & d);
        g = i;
      } else if (i < 32) {
        f = (d & b) | (~d & c);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        f = b ^ c ^ d;
        g = (3 * i + 5) % 16;
      } else {
        f = c ^ (b | ~d);
        g = (7 * i) % 16;
      }
      const sum = (a + f + MD5_K[i] + w[g]) >>> 0;
      a = d;
      d = c;
      c = b;
      b = (b + rotl32(sum, MD5_S[i])) >>> 0;
    }
    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);
  return out;
}

const MD5_S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14,
  20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6,
  10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

const MD5_K = new Uint32Array(64);
for (let i = 0; i < 64; i++) MD5_K[i] = Math.floor(2 ** 32 * Math.abs(Math.sin(i + 1))) >>> 0;

/** @param {number} x @param {number} n */
function rotl32(x, n) {
  return ((x << n) | (x >>> (32 - n))) >>> 0;
}

// --- AES-128-CBC, padding zero (sem PKCS#7) --------------------------------

const AES_SBOX = new Uint8Array([
  0x63, 0x7c, 0x77, 0x7b, 0xf2, 0x6b, 0x6f, 0xc5, 0x30, 0x01, 0x67, 0x2b, 0xfe, 0xd7, 0xab, 0x76,
  0xca, 0x82, 0xc9, 0x7d, 0xfa, 0x59, 0x47, 0xf0, 0xad, 0xd4, 0xa2, 0xaf, 0x9c, 0xa4, 0x72, 0xc0,
  0xb7, 0xfd, 0x93, 0x26, 0x36, 0x3f, 0xf7, 0xcc, 0x34, 0xa5, 0xe5, 0xf1, 0x71, 0xd8, 0x31, 0x15,
  0x04, 0xc7, 0x23, 0xc3, 0x18, 0x96, 0x05, 0x9a, 0x07, 0x12, 0x80, 0xe2, 0xeb, 0x27, 0xb2, 0x75,
  0x09, 0x83, 0x2c, 0x1a, 0x1b, 0x6e, 0x5a, 0xa0, 0x52, 0x3b, 0xd6, 0xb3, 0x29, 0xe3, 0x2f, 0x84,
  0x53, 0xd1, 0x00, 0xed, 0x20, 0xfc, 0xb1, 0x5b, 0x6a, 0xcb, 0xbe, 0x39, 0x4a, 0x4c, 0x58, 0xcf,
  0xd0, 0xef, 0xaa, 0xfb, 0x43, 0x4d, 0x33, 0x85, 0x45, 0xf9, 0x02, 0x7f, 0x50, 0x3c, 0x9f, 0xa8,
  0x51, 0xa3, 0x40, 0x8f, 0x92, 0x9d, 0x38, 0xf5, 0xbc, 0xb6, 0xda, 0x21, 0x10, 0xff, 0xf3, 0xd2,
  0xcd, 0x0c, 0x13, 0xec, 0x5f, 0x97, 0x44, 0x17, 0xc4, 0xa7, 0x7e, 0x3d, 0x64, 0x5d, 0x19, 0x73,
  0x60, 0x81, 0x4f, 0xdc, 0x22, 0x2a, 0x90, 0x88, 0x46, 0xee, 0xb8, 0x14, 0xde, 0x5e, 0x0b, 0xdb,
  0xe0, 0x32, 0x3a, 0x0a, 0x49, 0x06, 0x24, 0x5c, 0xc2, 0xd3, 0xac, 0x62, 0x91, 0x95, 0xe4, 0x79,
  0xe7, 0xc8, 0x37, 0x6d, 0x8d, 0xd5, 0x4e, 0xa9, 0x6c, 0x56, 0xf4, 0xea, 0x65, 0x7a, 0xae, 0x08,
  0xba, 0x78, 0x25, 0x2e, 0x1c, 0xa6, 0xb4, 0xc6, 0xe8, 0xdd, 0x74, 0x1f, 0x4b, 0xbd, 0x8b, 0x8a,
  0x70, 0x3e, 0xb5, 0x66, 0x48, 0x03, 0xf6, 0x0e, 0x61, 0x35, 0x57, 0xb9, 0x86, 0xc1, 0x1d, 0x9e,
  0xe1, 0xf8, 0x98, 0x11, 0x69, 0xd9, 0x8e, 0x94, 0x9b, 0x1e, 0x87, 0xe9, 0xce, 0x55, 0x28, 0xdf,
  0x8c, 0xa1, 0x89, 0x0d, 0xbf, 0xe6, 0x42, 0x68, 0x41, 0x99, 0x2d, 0x0f, 0xb0, 0x54, 0xbb, 0x16,
]);

const AES_INV_SBOX = new Uint8Array(256);
for (let i = 0; i < 256; i++) AES_INV_SBOX[AES_SBOX[i]] = i;

const AES_RCON = new Uint8Array([0x00, 0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36]);

/**
 * @param {Uint8Array} key 16 bytes
 * @param {Uint8Array} iv 16 bytes
 * @param {Uint8Array} data múltiplo de 16
 */
export function aesCbcEncrypt(key, iv, data) {
  if (key.length !== 16 || iv.length !== 16 || data.length % 16 !== 0) {
    throw new Error('AES-CBC: key/iv 16 B e dados múltiplos de 16');
  }
  const roundKeys = expandKey(key);
  const out = new Uint8Array(data.length);
  const prev = new Uint8Array(iv);
  const block = new Uint8Array(16);
  for (let off = 0; off < data.length; off += 16) {
    for (let i = 0; i < 16; i++) block[i] = data[off + i] ^ prev[i];
    encryptBlock(block, roundKeys);
    out.set(block, off);
    prev.set(block);
  }
  return out;
}

/**
 * @param {Uint8Array} key
 * @param {Uint8Array} iv
 * @param {Uint8Array} data
 */
export function aesCbcDecrypt(key, iv, data) {
  if (key.length !== 16 || iv.length !== 16 || data.length % 16 !== 0) {
    throw new Error('AES-CBC: key/iv 16 B e dados múltiplos de 16');
  }
  const roundKeys = expandKey(key);
  const out = new Uint8Array(data.length);
  const prev = new Uint8Array(iv);
  const block = new Uint8Array(16);
  const cipher = new Uint8Array(16);
  for (let off = 0; off < data.length; off += 16) {
    cipher.set(data.subarray(off, off + 16));
    block.set(cipher);
    decryptBlock(block, roundKeys);
    for (let i = 0; i < 16; i++) out[off + i] = block[i] ^ prev[i];
    prev.set(cipher);
  }
  return out;
}

/** @param {Uint8Array} key */
function expandKey(key) {
  const w = new Uint8Array(176);
  w.set(key, 0);
  const temp = new Uint8Array(4);
  for (let i = 4; i < 44; i++) {
    temp.set(w.subarray((i - 1) * 4, i * 4));
    if (i % 4 === 0) {
      const t0 = temp[0];
      temp[0] = AES_SBOX[temp[1]] ^ AES_RCON[i / 4];
      temp[1] = AES_SBOX[temp[2]];
      temp[2] = AES_SBOX[temp[3]];
      temp[3] = AES_SBOX[t0];
    }
    for (let j = 0; j < 4; j++) w[i * 4 + j] = w[(i - 4) * 4 + j] ^ temp[j];
  }
  return w;
}

/** @param {Uint8Array} state @param {Uint8Array} roundKeys */
function encryptBlock(state, roundKeys) {
  addRoundKey(state, roundKeys, 0);
  for (let round = 1; round < 10; round++) {
    subBytes(state, AES_SBOX);
    shiftRows(state);
    mixColumns(state);
    addRoundKey(state, roundKeys, round);
  }
  subBytes(state, AES_SBOX);
  shiftRows(state);
  addRoundKey(state, roundKeys, 10);
}

/** @param {Uint8Array} state @param {Uint8Array} roundKeys */
function decryptBlock(state, roundKeys) {
  addRoundKey(state, roundKeys, 10);
  invShiftRows(state);
  subBytes(state, AES_INV_SBOX);
  for (let round = 9; round >= 1; round--) {
    addRoundKey(state, roundKeys, round);
    invMixColumns(state);
    invShiftRows(state);
    subBytes(state, AES_INV_SBOX);
  }
  addRoundKey(state, roundKeys, 0);
}

/** @param {Uint8Array} state @param {Uint8Array} box */
function subBytes(state, box) {
  for (let i = 0; i < 16; i++) state[i] = box[state[i]];
}

/** @param {Uint8Array} s */
function shiftRows(s) {
  let t = s[1];
  s[1] = s[5];
  s[5] = s[9];
  s[9] = s[13];
  s[13] = t;
  t = s[2];
  s[2] = s[10];
  s[10] = t;
  t = s[6];
  s[6] = s[14];
  s[14] = t;
  t = s[15];
  s[15] = s[11];
  s[11] = s[7];
  s[7] = s[3];
  s[3] = t;
}

/** @param {Uint8Array} s */
function invShiftRows(s) {
  let t = s[13];
  s[13] = s[9];
  s[9] = s[5];
  s[5] = s[1];
  s[1] = t;
  t = s[2];
  s[2] = s[10];
  s[10] = t;
  t = s[6];
  s[6] = s[14];
  s[14] = t;
  t = s[3];
  s[3] = s[7];
  s[7] = s[11];
  s[11] = s[15];
  s[15] = t;
}

/** @param {Uint8Array} s */
function mixColumns(s) {
  for (let c = 0; c < 4; c++) {
    const i = c * 4;
    const a0 = s[i];
    const a1 = s[i + 1];
    const a2 = s[i + 2];
    const a3 = s[i + 3];
    s[i] = xtime(a0) ^ xtime(a1) ^ a1 ^ a2 ^ a3;
    s[i + 1] = a0 ^ xtime(a1) ^ xtime(a2) ^ a2 ^ a3;
    s[i + 2] = a0 ^ a1 ^ xtime(a2) ^ xtime(a3) ^ a3;
    s[i + 3] = xtime(a0) ^ a0 ^ a1 ^ a2 ^ xtime(a3);
  }
}

/** @param {Uint8Array} s */
function invMixColumns(s) {
  for (let c = 0; c < 4; c++) {
    const i = c * 4;
    const a0 = s[i];
    const a1 = s[i + 1];
    const a2 = s[i + 2];
    const a3 = s[i + 3];
    s[i] = mul(a0, 14) ^ mul(a1, 11) ^ mul(a2, 13) ^ mul(a3, 9);
    s[i + 1] = mul(a0, 9) ^ mul(a1, 14) ^ mul(a2, 11) ^ mul(a3, 13);
    s[i + 2] = mul(a0, 13) ^ mul(a1, 9) ^ mul(a2, 14) ^ mul(a3, 11);
    s[i + 3] = mul(a0, 11) ^ mul(a1, 13) ^ mul(a2, 9) ^ mul(a3, 14);
  }
}

/** @param {Uint8Array} state @param {Uint8Array} roundKeys @param {number} round */
function addRoundKey(state, roundKeys, round) {
  const off = round * 16;
  for (let i = 0; i < 16; i++) state[i] ^= roundKeys[off + i];
}

/** @param {number} a */
function xtime(a) {
  return ((a << 1) ^ (a & 0x80 ? 0x1b : 0)) & 0xff;
}

/** @param {number} a @param {number} b */
function mul(a, b) {
  let p = 0;
  let aa = a;
  let bb = b;
  for (let i = 0; i < 8; i++) {
    if (bb & 1) p ^= aa;
    aa = xtime(aa);
    bb >>= 1;
  }
  return p;
}
