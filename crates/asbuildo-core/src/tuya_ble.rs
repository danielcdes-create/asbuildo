//! Protocolo Tuya BLE + Mileseey D9 Pro em Rust puro (`asbuildo-core`).
//!
//! Confirmado em ensaio físico no D9 Pro (firmware 4.2 / protocolo 3.3 / hw 1.0):
//! - AES-128-CBC com padding zero até múltiplo de 16 bytes (sem PKCS#7)
//! - `login_key = MD5(local_key[..6])`
//! - `session_key = MD5(local_key[..6] || srand)`
//! - `CRC16-Modbus` (polinômio `0xA001`, init `0xFFFF`)
//! - DP 8 = `unit_switch` (`0x76` / `118` = `mm`), DP 9 = `dis_current` (`1..=200000` mm), DP 10 = ciclo remoto

use crate::ai::parse_dot_env;
use serde::{Deserialize, Serialize};

pub const TUYA_BLE_ADV_UUID: u16 = 0xA201;
pub const TUYA_BLE_GATT_UUID: u16 = 0x1910;
pub const TUYA_BLE_NOTIFY_UUID: u16 = 0x2B10;
pub const TUYA_BLE_WRITE_UUID: u16 = 0x2B11;
pub const TUYA_BLE_GATT_MTU: usize = 20;

pub const SECURITY_AUTH: u8 = 0x01;
pub const SECURITY_LOGIN: u8 = 0x04;
pub const SECURITY_SESSION: u8 = 0x05;

pub const LASER_DP_UNIT: u8 = 8;
pub const LASER_DP_DISTANCE: u8 = 9;
pub const LASER_DP_LASER: u8 = 10;
pub const LASER_UNIT_MM_ENUM: i64 = 0x76; // 118
pub const DIS_CURRENT_MIN_MM: i64 = 0;
pub const DIS_CURRENT_MAX_MM: i64 = 200_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u16)]
pub enum TuyaBleCode {
    DeviceInfo = 0x0000,
    Pair = 0x0001,
    Dps = 0x0002,
    DeviceStatus = 0x0003,
    ReceiveDp = 0x8001,
    ReceiveTimeDp = 0x8003,
    Time1Req = 0x8011,
    Time2Req = 0x8012,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[repr(u8)]
pub enum TuyaDpType {
    Raw = 0,
    Bool = 1,
    Value = 2,
    String = 3,
    Enum = 4,
    Bitmap = 5,
}

impl TuyaDpType {
    pub fn from_u8(v: u8) -> Option<Self> {
        match v {
            0 => Some(Self::Raw),
            1 => Some(Self::Bool),
            2 => Some(Self::Value),
            3 => Some(Self::String),
            4 => Some(Self::Enum),
            5 => Some(Self::Bitmap),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", content = "value", rename_all = "camelCase")]
pub enum TuyaDpValue {
    Bytes(Vec<u8>),
    Bool(bool),
    Int(i64),
    Text(String),
    Enum(u8),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TuyaDatapoint {
    pub id: u8,
    pub dp_type: u8,
    pub value: TuyaDpValue,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TuyaBleFrame {
    pub seq: u32,
    pub response_to: u32,
    pub code: u16,
    pub data: Vec<u8>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TuyaDeviceInfo {
    pub fw: String,
    pub proto: String,
    pub flags: u8,
    pub bound: bool,
    pub srand: [u8; 6],
    pub hw: String,
    pub auth_key: [u8; 32],
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct D9CommandProfile {
    pub id: &'static str,
    pub evidence_id: &'static str,
    pub firmware: &'static str,
    pub protocol: &'static str,
    pub hardware: &'static str,
    pub preparation_ms: u64,
    pub ack_timeout_ms: u64,
    pub measurement_timeout_ms: u64,
}

pub const D9_COMMAND_PROFILE: D9CommandProfile = D9CommandProfile {
    id: "d9-tuya-4.2-3.3-1.0",
    evidence_id: "d9-field-2026-09-13-ten-cycles",
    firmware: "4.2",
    protocol: "3.3",
    hardware: "1.0",
    preparation_ms: 8_000,
    ack_timeout_ms: 12_000,
    measurement_timeout_ms: 3_000,
};

pub fn verified_d9_profile(
    firmware: Option<&str>,
    protocol: Option<&str>,
    hardware: Option<&str>,
) -> Option<&'static D9CommandProfile> {
    if firmware == Some(D9_COMMAND_PROFILE.firmware)
        && protocol == Some(D9_COMMAND_PROFILE.protocol)
        && hardware == Some(D9_COMMAND_PROFILE.hardware)
    {
        Some(&D9_COMMAND_PROFILE)
    } else {
        None
    }
}

#[derive(Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TuyaCredentials {
    pub uuid: String,
    pub local_key: String,
    pub device_id: String,
    #[serde(default)]
    pub address: String,
    #[serde(default)]
    pub category: String,
    #[serde(default)]
    pub product_id: String,
    #[serde(default)]
    pub configured: bool,
}

impl std::fmt::Debug for TuyaCredentials {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let masked_key = if self.local_key.is_empty() {
            ""
        } else {
            "[REDACTED]"
        };
        f.debug_struct("TuyaCredentials")
            .field("uuid", &self.uuid)
            .field("local_key", &masked_key)
            .field("device_id", &self.device_id)
            .field("address", &self.address)
            .field("category", &self.category)
            .field("product_id", &self.product_id)
            .field("configured", &self.configured)
            .finish()
    }
}

impl TuyaCredentials {
    pub fn normalize(mut self) -> Option<Self> {
        self.uuid = self.uuid.trim().to_string();
        self.local_key = self.local_key.trim().to_string();
        self.device_id = self.device_id.trim().to_string();
        self.address = self.address.trim().to_string();
        self.category = self.category.trim().to_string();
        self.product_id = self.product_id.trim().to_string();
        if self.uuid.is_empty() || self.local_key.len() < 6 || self.device_id.is_empty() {
            return None;
        }
        self.configured = true;
        Some(self)
    }
}

pub fn parse_tuya_credentials_env(env_text: &str) -> TuyaCredentials {
    let parsed = parse_dot_env(env_text);
    let get = |k: &str| {
        parsed
            .get(k)
            .map(|s| s.trim().to_string())
            .unwrap_or_default()
    };
    let uuid = get("TUYA_UUID");
    let local_key = get("TUYA_LOCAL_KEY");
    let device_id = get("TUYA_DEVICE_ID");
    let configured = !uuid.is_empty() && local_key.len() >= 6 && !device_id.is_empty();
    TuyaCredentials {
        uuid,
        local_key,
        device_id,
        address: get("TUYA_ADDRESS"),
        category: get("TUYA_CATEGORY"),
        product_id: get("TUYA_PRODUCT_ID"),
        configured,
    }
}

pub fn local_key_prefix(local_key: &str) -> Result<[u8; 6], &'static str> {
    let bytes = local_key.as_bytes();
    if bytes.len() < 6 {
        return Err("local_key precisa de pelo menos 6 bytes");
    }
    let mut out = [0u8; 6];
    out.copy_from_slice(&bytes[..6]);
    Ok(out)
}

pub fn derive_login_key(local_key: &str) -> Result<[u8; 16], &'static str> {
    let prefix = local_key_prefix(local_key)?;
    Ok(md5_bytes(&prefix))
}

pub fn derive_session_key(local_key: &str, srand: &[u8]) -> Result<[u8; 16], &'static str> {
    let prefix = local_key_prefix(local_key)?;
    let mut joined = Vec::with_capacity(prefix.len() + srand.len());
    joined.extend_from_slice(&prefix);
    joined.extend_from_slice(srand);
    Ok(md5_bytes(&joined))
}

pub fn crc16_modbus(data: &[u8]) -> u16 {
    let mut crc: u16 = 0xFFFF;
    for &byte in data {
        crc ^= u16::from(byte);
        for _ in 0..8 {
            let bit = crc & 1;
            crc >>= 1;
            if bit != 0 {
                crc ^= 0xA001;
            }
        }
    }
    crc
}

pub fn pack_varint(value: u32) -> Result<Vec<u8>, &'static str> {
    if value > 0x0FFF_FFFF {
        return Err("varint fora da faixa Tuya BLE");
    }
    let mut out = Vec::with_capacity(4);
    let mut n = value;
    loop {
        let mut curr = (n & 0x7F) as u8;
        n >>= 7;
        if n != 0 {
            curr |= 0x80;
        }
        out.push(curr);
        if n == 0 {
            break;
        }
    }
    Ok(out)
}

pub fn unpack_varint(data: &[u8], start: usize) -> Option<(u32, usize)> {
    let mut result: u32 = 0;
    let mut offset: usize = 0;
    while offset < 5 {
        let pos = start + offset;
        if pos >= data.len() {
            return None;
        }
        let curr = data[pos];
        result |= u32::from(curr & 0x7F) << (offset * 7);
        offset += 1;
        if (curr & 0x80) == 0 {
            break;
        }
    }
    if offset > 4 {
        return None;
    }
    Some((result, start + offset))
}

pub fn pack_frame(frame: &TuyaBleFrame) -> Result<Vec<u8>, &'static str> {
    if frame.data.len() > u16::MAX as usize {
        return Err("payload Tuya BLE excede 65535 bytes");
    }
    let mut body = Vec::with_capacity(14 + frame.data.len() + 16);
    body.extend_from_slice(&frame.seq.to_be_bytes());
    body.extend_from_slice(&frame.response_to.to_be_bytes());
    body.extend_from_slice(&frame.code.to_be_bytes());
    body.extend_from_slice(&(frame.data.len() as u16).to_be_bytes());
    body.extend_from_slice(&frame.data);
    let crc = crc16_modbus(&body);
    body.extend_from_slice(&crc.to_be_bytes());
    let pad = (16 - (body.len() % 16)) % 16;
    if pad > 0 {
        body.resize(body.len() + pad, 0u8);
    }
    Ok(body)
}

pub fn unpack_frame(raw: &[u8]) -> Option<TuyaBleFrame> {
    if raw.len() < 14 {
        return None;
    }
    let length = u16::from_be_bytes([raw[10], raw[11]]) as usize;
    let end = 12 + length;
    if end + 2 > raw.len() {
        return None;
    }
    let frame_crc = u16::from_be_bytes([raw[end], raw[end + 1]]);
    if crc16_modbus(&raw[..end]) != frame_crc {
        return None;
    }
    Some(TuyaBleFrame {
        seq: u32::from_be_bytes([raw[0], raw[1], raw[2], raw[3]]),
        response_to: u32::from_be_bytes([raw[4], raw[5], raw[6], raw[7]]),
        code: u16::from_be_bytes([raw[8], raw[9]]),
        data: raw[12..end].to_vec(),
    })
}

pub fn encrypt_wire(
    plaintext: &[u8],
    key: &[u8; 16],
    iv: &[u8; 16],
    flag: u8,
) -> Result<Vec<u8>, &'static str> {
    let ct = aes128_cbc_encrypt(key, iv, plaintext)?;
    let mut out = Vec::with_capacity(1 + 16 + ct.len());
    out.push(flag);
    out.extend_from_slice(iv);
    out.extend_from_slice(&ct);
    Ok(out)
}

pub fn decrypt_wire(message: &[u8], key: &[u8; 16]) -> Option<Vec<u8>> {
    if message.len() < 33 || !(message.len() - 17).is_multiple_of(16) {
        return None;
    }
    let mut iv = [0u8; 16];
    iv.copy_from_slice(&message[1..17]);
    aes128_cbc_decrypt(key, &iv, &message[17..]).ok()
}

pub fn fragment_gatt(encrypted: &[u8], protocol_version: u8, mtu: usize) -> Vec<Vec<u8>> {
    let mtu = mtu.max(4);
    let mut packets = Vec::new();
    let mut packet_num: u32 = 0;
    let mut pos = 0usize;
    while pos < encrypted.len() {
        let num = pack_varint(packet_num).unwrap_or_else(|_| vec![0]);
        let mut header = num;
        if packet_num == 0 {
            let total = pack_varint(encrypted.len() as u32).unwrap_or_else(|_| vec![0]);
            header.extend_from_slice(&total);
            header.push((protocol_version << 4) & 0xF0);
        }
        let take = mtu.saturating_sub(header.len()).max(1);
        let end = (pos + take).min(encrypted.len());
        let mut pkt = Vec::with_capacity(header.len() + (end - pos));
        pkt.extend_from_slice(&header);
        pkt.extend_from_slice(&encrypted[pos..end]);
        packets.push(pkt);
        pos = end;
        packet_num += 1;
    }
    packets
}

fn looks_tuya_length(n: u32) -> bool {
    (33..=4096).contains(&n) && (n - 17).is_multiple_of(16)
}

#[derive(Debug, Default, Clone)]
pub struct GattReassembler {
    buffer: Vec<u8>,
    expected_length: usize,
    expected_packet: u32,
    active: bool,
}

impl GattReassembler {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn feed(&mut self, data: &[u8]) -> Option<Vec<u8>> {
        let (packet_num, mut pos) = unpack_varint(data, 0)?;
        if packet_num == 0 {
            let (total, next_pos) = unpack_varint(data, pos)?;
            if !looks_tuya_length(total) || next_pos >= data.len() {
                self.active = false;
                return None;
            }
            pos = next_pos + 1; // protocol version byte
            self.buffer.clear();
            self.expected_length = total as usize;
            self.expected_packet = 1;
            self.active = true;
        } else if !self.active || packet_num != self.expected_packet {
            self.active = false;
            return None;
        } else {
            self.expected_packet += 1;
        }

        if pos > data.len() {
            self.active = false;
            return None;
        }
        self.buffer.extend_from_slice(&data[pos..]);
        if self.buffer.len() > self.expected_length {
            self.active = false;
            self.buffer.clear();
            return None;
        }
        if self.buffer.len() == self.expected_length {
            self.active = false;
            return Some(std::mem::take(&mut self.buffer));
        }
        None
    }
}

#[derive(Debug, Clone)]
pub struct TuyaBleSession {
    local_key: String,
    login_key: [u8; 16],
    session_key: Option<[u8; 16]>,
    auth_key: Option<[u8; 16]>,
    paired: bool,
}

impl TuyaBleSession {
    pub fn new(local_key: &str) -> Result<Self, &'static str> {
        let login_key = derive_login_key(local_key)?;
        Ok(Self {
            local_key: local_key.to_string(),
            login_key,
            session_key: None,
            auth_key: None,
            paired: false,
        })
    }

    pub fn has_session_key(&self) -> bool {
        self.session_key.is_some()
    }

    pub fn is_paired(&self) -> bool {
        self.paired
    }

    /// Trava monotonicamente a sessão no nível `SECURITY_SESSION` (`0x05`) após `PairResp` válido,
    /// bloqueando downgrade para `login_key` (`0x04`) ou replay de `DeviceInfo` (`0x0000`).
    pub fn mark_paired(&mut self) -> Result<(), &'static str> {
        if self.session_key.is_none() {
            return Err("session_key ausente ao consolidar pareamento Tuya BLE");
        }
        self.paired = true;
        Ok(())
    }

    fn key_for_flag(&self, flag: u8) -> Option<[u8; 16]> {
        if self.paired && flag != SECURITY_SESSION {
            return None;
        }
        match flag {
            SECURITY_LOGIN => Some(self.login_key),
            SECURITY_SESSION => self.session_key,
            SECURITY_AUTH => self.auth_key,
            _ => None,
        }
    }

    pub fn absorb_device_info(&mut self, data: &[u8]) -> Option<TuyaDeviceInfo> {
        if self.paired {
            return None;
        }
        let info = parse_device_info(data)?;
        let sk = derive_session_key(&self.local_key, &info.srand).ok()?;
        self.session_key = Some(sk);
        let mut ak = [0u8; 16];
        ak.copy_from_slice(&info.auth_key[..16]);
        self.auth_key = Some(ak);
        Some(info)
    }

    pub fn decrypt_message(&mut self, message: &[u8]) -> Option<(u8, TuyaBleFrame)> {
        let &flag = message.first()?;
        if self.paired && flag != SECURITY_SESSION {
            return None;
        }
        let key = self.key_for_flag(flag)?;
        let plain = decrypt_wire(message, &key)?;
        let frame = unpack_frame(&plain)?;
        if frame.code == TuyaBleCode::DeviceInfo as u16 {
            if self.paired {
                return None;
            }
            if frame.response_to != 0 {
                self.absorb_device_info(&frame.data)?;
            }
        }
        Some((flag, frame))
    }

    pub fn encrypt_frame(
        &self,
        frame: &TuyaBleFrame,
        iv: &[u8; 16],
    ) -> Result<Vec<u8>, &'static str> {
        if self.paired && frame.code == TuyaBleCode::DeviceInfo as u16 {
            return Err("sessão Tuya BLE já pareada bloqueia renegociação DEVICE_INFO");
        }
        let flag = if frame.code == TuyaBleCode::DeviceInfo as u16 {
            SECURITY_LOGIN
        } else {
            SECURITY_SESSION
        };
        let key = self
            .key_for_flag(flag)
            .ok_or("session_key ainda não derivada")?;
        let plain = pack_frame(frame)?;
        encrypt_wire(&plain, &key, iv, flag)
    }
}

pub fn parse_device_info(data: &[u8]) -> Option<TuyaDeviceInfo> {
    if data.len() < 46 {
        return None;
    }
    let mut srand = [0u8; 6];
    srand.copy_from_slice(&data[6..12]);
    let mut auth_key = [0u8; 32];
    auth_key.copy_from_slice(&data[14..46]);
    Some(TuyaDeviceInfo {
        fw: format!("{}.{}", data[0], data[1]),
        proto: format!("{}.{}", data[2], data[3]),
        flags: data[4],
        bound: data[5] != 0,
        srand,
        hw: format!("{}.{}", data[12], data[13]),
        auth_key,
    })
}

pub fn build_pairing_payload(creds: &TuyaCredentials) -> Result<[u8; 44], &'static str> {
    let uuid = creds.uuid.as_bytes();
    let prefix = local_key_prefix(&creds.local_key)?;
    let device_id = creds.device_id.as_bytes();
    let total = uuid.len() + prefix.len() + device_id.len();
    if total > 44 {
        return Err("payload de PAIR excede 44 bytes");
    }
    let mut out = [0u8; 44];
    let mut pos = 0;
    for part in [uuid, prefix.as_slice(), device_id] {
        out[pos..pos + part.len()].copy_from_slice(part);
        pos += part.len();
    }
    Ok(out)
}

/// Resposta a `TIME1_REQ` (`0x8011`): ASCII ms + int16 BE do fuso em centésimos de hora (UTC-3 -> -300).
pub fn build_time1_payload(now_ms: i64, timezone_offset_minutes_west: i32) -> Vec<u8> {
    let ascii = now_ms.to_string();
    let hundredths = ((-timezone_offset_minutes_west * 100) as f64 / 60.0).round() as i16;
    let mut out = Vec::with_capacity(ascii.len() + 2);
    out.extend_from_slice(ascii.as_bytes());
    out.extend_from_slice(&hundredths.to_be_bytes());
    out
}

/// Resposta a `TIME2_REQ` (`0x8012`): struct binária de 10 bytes `[0, year%100, month, day, hour, min, sec, weekday(1..=7), tz_hi, tz_lo]`.
#[allow(clippy::too_many_arguments)]
pub fn build_time2_payload(
    year: i32,
    month: u8,
    day: u8,
    hour: u8,
    minute: u8,
    second: u8,
    weekday_mon1_to_sun7: u8,
    timezone_offset_minutes_west: i32,
) -> Vec<u8> {
    let hundredths = ((-timezone_offset_minutes_west * 100) as f64 / 60.0).round() as i16;
    let tz = hundredths.to_be_bytes();
    vec![
        0u8,
        (year.rem_euclid(100)) as u8,
        month,
        day,
        hour,
        minute,
        second,
        weekday_mon1_to_sun7.clamp(1, 7),
        tz[0],
        tz[1],
    ]
}

pub fn parse_datapoints(data: &[u8]) -> Result<Vec<TuyaDatapoint>, String> {
    let mut out = Vec::new();
    let mut pos = 0usize;
    while pos < data.len() {
        if data.len() - pos < 3 {
            return Err("DP truncado".to_string());
        }
        let id = data[pos];
        let raw_type = data[pos + 1];
        let dp_type = TuyaDpType::from_u8(raw_type)
            .ok_or_else(|| format!("tipo de DP inválido: {raw_type}"))?;
        let data_len = data[pos + 2] as usize;
        pos += 3;
        let end = pos + data_len;
        if end > data.len() {
            return Err("DP declara mais bytes do que existem".to_string());
        }
        let raw_val = &data[pos..end];
        let value = match dp_type {
            TuyaDpType::Raw | TuyaDpType::Bitmap => TuyaDpValue::Bytes(raw_val.to_vec()),
            TuyaDpType::Bool => {
                if data_len != 1 || raw_val[0] > 1 {
                    return Err("DP BOOL inválido".to_string());
                }
                TuyaDpValue::Bool(raw_val[0] != 0)
            }
            TuyaDpType::Value => {
                if data_len != 4 {
                    return Err("DP VALUE exige quatro bytes".to_string());
                }
                let v = i32::from_be_bytes([raw_val[0], raw_val[1], raw_val[2], raw_val[3]]);
                TuyaDpValue::Int(i64::from(v))
            }
            TuyaDpType::Enum => {
                if data_len != 1 {
                    return Err("DP ENUM inválido".to_string());
                }
                TuyaDpValue::Enum(raw_val[0])
            }
            TuyaDpType::String => TuyaDpValue::Text(String::from_utf8_lossy(raw_val).to_string()),
        };
        out.push(TuyaDatapoint {
            id,
            dp_type: raw_type,
            value,
        });
        pos = end;
    }
    Ok(out)
}

pub fn pack_datapoint(id: u8, dp_type: TuyaDpType, value: &TuyaDpValue) -> Result<Vec<u8>, String> {
    let raw: Vec<u8> = match (dp_type, value) {
        (TuyaDpType::Bool, TuyaDpValue::Bool(b)) => vec![u8::from(*b)],
        (TuyaDpType::Value, TuyaDpValue::Int(n)) => (*n as i32).to_be_bytes().to_vec(),
        (TuyaDpType::Enum, TuyaDpValue::Enum(e)) => vec![*e],
        (TuyaDpType::String, TuyaDpValue::Text(s)) => s.as_bytes().to_vec(),
        (TuyaDpType::Raw | TuyaDpType::Bitmap, TuyaDpValue::Bytes(b)) => b.clone(),
        _ => return Err("combinação incompatível de tipo/valor de DP".to_string()),
    };
    if raw.len() > 255 {
        return Err("DP payload excede 255 bytes".to_string());
    }
    let mut out = Vec::with_capacity(3 + raw.len());
    out.push(id);
    out.push(dp_type as u8);
    out.push(raw.len() as u8);
    out.extend_from_slice(&raw);
    Ok(out)
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LaserDatapointSummary {
    pub distance_mm: Option<i64>,
    pub laser_on: Option<bool>,
    pub unit_raw: Option<i64>,
}

pub fn summarize_laser_datapoints(points: &[TuyaDatapoint]) -> LaserDatapointSummary {
    let mut distance_mm = None;
    let mut laser_on = None;
    let mut unit_raw = None;
    for point in points {
        if point.id == LASER_DP_DISTANCE && point.dp_type == TuyaDpType::Value as u8 {
            if let TuyaDpValue::Int(v) = point.value {
                if (DIS_CURRENT_MIN_MM..=DIS_CURRENT_MAX_MM).contains(&v) {
                    distance_mm = Some(v);
                }
            }
        } else if point.id == LASER_DP_LASER && point.dp_type == TuyaDpType::Bool as u8 {
            if let TuyaDpValue::Bool(b) = point.value {
                laser_on = Some(b);
            }
        } else if point.id == LASER_DP_UNIT {
            match point.value {
                TuyaDpValue::Enum(e) => unit_raw = Some(i64::from(e)),
                TuyaDpValue::Int(n) => unit_raw = Some(n),
                _ => {}
            }
        }
    }
    LaserDatapointSummary {
        distance_mm,
        laser_on,
        unit_raw,
    }
}

pub fn measure_reading_from_datapoints(
    points: &[TuyaDatapoint],
    cached_unit_raw: Option<i64>,
) -> Result<i64, String> {
    let summary = summarize_laser_datapoints(points);
    let effective_unit = summary.unit_raw.or(cached_unit_raw);
    if let Some(u) = effective_unit {
        if u != LASER_UNIT_MM_ENUM {
            return Err(format!(
                "Trena não está em mm (DP 8 = {u}). Volte o aparelho para milímetros — o app não converte ft/inch."
            ));
        }
    }
    let Some(mm) = summary.distance_mm else {
        return Err("Lote sem DP 9 (dis_current).".to_string());
    };
    if mm <= 0 {
        return Err("Trena ainda sem medida (0 mm).".to_string());
    }
    Ok(mm)
}

// --- RFC 1321 MD5 (sem dependências externas para manter musl enxuto) -------

const MD5_S: [u32; 64] = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9,
    14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15,
    21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

const MD5_K: [u32; 64] = [
    0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee, 0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501,
    0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be, 0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821,
    0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa, 0xd62f105d, 0x02441453, 0xd8a1e681, 0xe7d3fbc8,
    0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed, 0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
    0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c, 0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70,
    0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05, 0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
    0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039, 0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
    0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1, 0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391,
];

pub fn md5_bytes(bytes: &[u8]) -> [u8; 16] {
    let bit_len = (bytes.len() as u64) * 8;
    let padded_len = (bytes.len() + 1 + 8).div_ceil(64) * 64;
    let mut buf = vec![0u8; padded_len];
    buf[..bytes.len()].copy_from_slice(bytes);
    buf[bytes.len()] = 0x80;
    buf[padded_len - 8..].copy_from_slice(&bit_len.to_le_bytes());

    let mut a0: u32 = 0x67452301;
    let mut b0: u32 = 0xefcdab89;
    let mut c0: u32 = 0x98badcfe;
    let mut d0: u32 = 0x10325476;
    let mut w = [0u32; 16];

    let (blocks, _) = buf.as_chunks::<64>();
    for chunk in blocks {
        for (i, word) in w.iter_mut().enumerate() {
            let off = i * 4;
            *word =
                u32::from_le_bytes([chunk[off], chunk[off + 1], chunk[off + 2], chunk[off + 3]]);
        }
        let mut a = a0;
        let mut b = b0;
        let mut c = c0;
        let mut d = d0;
        for i in 0..64 {
            let (f, g) = if i < 16 {
                ((b & c) | (!b & d), i)
            } else if i < 32 {
                ((d & b) | (!d & c), (5 * i + 1) % 16)
            } else if i < 48 {
                (b ^ c ^ d, (3 * i + 5) % 16)
            } else {
                (c ^ (b | !d), (7 * i) % 16)
            };
            let sum = a.wrapping_add(f).wrapping_add(MD5_K[i]).wrapping_add(w[g]);
            a = d;
            d = c;
            c = b;
            b = b.wrapping_add(sum.rotate_left(MD5_S[i]));
        }
        a0 = a0.wrapping_add(a);
        b0 = b0.wrapping_add(b);
        c0 = c0.wrapping_add(c);
        d0 = d0.wrapping_add(d);
    }

    let mut out = [0u8; 16];
    out[0..4].copy_from_slice(&a0.to_le_bytes());
    out[4..8].copy_from_slice(&b0.to_le_bytes());
    out[8..12].copy_from_slice(&c0.to_le_bytes());
    out[12..16].copy_from_slice(&d0.to_le_bytes());
    out
}

// --- AES-128-CBC com padding zero (idêntico a js/domain/tuyaBle.js) ---------

const AES_SBOX: [u8; 256] = [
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
];

const AES_RCON: [u8; 11] = [
    0x00, 0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36,
];

const fn build_inv_sbox() -> [u8; 256] {
    let mut inv = [0u8; 256];
    let mut i = 0usize;
    while i < 256 {
        inv[AES_SBOX[i] as usize] = i as u8;
        i += 1;
    }
    inv
}

const AES_INV_SBOX: [u8; 256] = build_inv_sbox();

pub fn aes128_cbc_encrypt(
    key: &[u8; 16],
    iv: &[u8; 16],
    data: &[u8],
) -> Result<Vec<u8>, &'static str> {
    let (blocks, remainder) = data.as_chunks::<16>();
    if blocks.is_empty() || !remainder.is_empty() {
        return Err("AES-CBC exige dados múltiplos de 16 bytes");
    }
    let round_keys = expand_key(key);
    let mut out = vec![0u8; data.len()];
    let mut prev = *iv;
    for (idx, chunk) in blocks.iter().enumerate() {
        let mut block = [0u8; 16];
        for i in 0..16 {
            block[i] = chunk[i] ^ prev[i];
        }
        encrypt_block(&mut block, &round_keys);
        out[idx * 16..(idx + 1) * 16].copy_from_slice(&block);
        prev = block;
    }
    Ok(out)
}

pub fn aes128_cbc_decrypt(
    key: &[u8; 16],
    iv: &[u8; 16],
    data: &[u8],
) -> Result<Vec<u8>, &'static str> {
    let (blocks, remainder) = data.as_chunks::<16>();
    if blocks.is_empty() || !remainder.is_empty() {
        return Err("AES-CBC exige dados múltiplos de 16 bytes");
    }
    let round_keys = expand_key(key);
    let mut out = vec![0u8; data.len()];
    let mut prev = *iv;
    for (idx, &cipher) in blocks.iter().enumerate() {
        let mut block = cipher;
        decrypt_block(&mut block, &round_keys);
        for i in 0..16 {
            out[idx * 16 + i] = block[i] ^ prev[i];
        }
        prev = cipher;
    }
    Ok(out)
}

fn expand_key(key: &[u8; 16]) -> [u8; 176] {
    let mut w = [0u8; 176];
    w[..16].copy_from_slice(key);
    let mut temp = [0u8; 4];
    for i in 4..44 {
        temp.copy_from_slice(&w[(i - 1) * 4..i * 4]);
        if i % 4 == 0 {
            let t0 = temp[0];
            temp[0] = AES_SBOX[temp[1] as usize] ^ AES_RCON[i / 4];
            temp[1] = AES_SBOX[temp[2] as usize];
            temp[2] = AES_SBOX[temp[3] as usize];
            temp[3] = AES_SBOX[t0 as usize];
        }
        for j in 0..4 {
            w[i * 4 + j] = w[(i - 4) * 4 + j] ^ temp[j];
        }
    }
    w
}

fn encrypt_block(state: &mut [u8; 16], round_keys: &[u8; 176]) {
    add_round_key(state, round_keys, 0);
    for round in 1..10 {
        sub_bytes(state, &AES_SBOX);
        shift_rows(state);
        mix_columns(state);
        add_round_key(state, round_keys, round);
    }
    sub_bytes(state, &AES_SBOX);
    shift_rows(state);
    add_round_key(state, round_keys, 10);
}

fn decrypt_block(state: &mut [u8; 16], round_keys: &[u8; 176]) {
    add_round_key(state, round_keys, 10);
    inv_shift_rows(state);
    sub_bytes(state, &AES_INV_SBOX);
    for round in (1..=9).rev() {
        add_round_key(state, round_keys, round);
        inv_mix_columns(state);
        inv_shift_rows(state);
        sub_bytes(state, &AES_INV_SBOX);
    }
    add_round_key(state, round_keys, 0);
}

fn sub_bytes(state: &mut [u8; 16], box_table: &[u8; 256]) {
    for b in state.iter_mut() {
        *b = box_table[*b as usize];
    }
}

fn shift_rows(s: &mut [u8; 16]) {
    let t = s[1];
    s[1] = s[5];
    s[5] = s[9];
    s[9] = s[13];
    s[13] = t;

    s.swap(2, 10);
    s.swap(6, 14);

    let t3 = s[15];
    s[15] = s[11];
    s[11] = s[7];
    s[7] = s[3];
    s[3] = t3;
}

fn inv_shift_rows(s: &mut [u8; 16]) {
    let t = s[13];
    s[13] = s[9];
    s[9] = s[5];
    s[5] = s[1];
    s[1] = t;

    s.swap(2, 10);
    s.swap(6, 14);

    let t3 = s[3];
    s[3] = s[7];
    s[7] = s[11];
    s[11] = s[15];
    s[15] = t3;
}

fn xtime(x: u8) -> u8 {
    (x << 1) ^ if (x & 0x80) != 0 { 0x1b } else { 0x00 }
}

fn gf_mul(mut a: u8, mut b: u8) -> u8 {
    let mut p = 0u8;
    for _ in 0..8 {
        if (b & 1) != 0 {
            p ^= a;
        }
        let hi = a & 0x80;
        a <<= 1;
        if hi != 0 {
            a ^= 0x1b;
        }
        b >>= 1;
    }
    p
}

fn mix_columns(s: &mut [u8; 16]) {
    for c in 0..4 {
        let i = c * 4;
        let a0 = s[i];
        let a1 = s[i + 1];
        let a2 = s[i + 2];
        let a3 = s[i + 3];
        let all = a0 ^ a1 ^ a2 ^ a3;
        s[i] ^= all ^ xtime(a0 ^ a1);
        s[i + 1] ^= all ^ xtime(a1 ^ a2);
        s[i + 2] ^= all ^ xtime(a2 ^ a3);
        s[i + 3] ^= all ^ xtime(a3 ^ a0);
    }
}

fn inv_mix_columns(s: &mut [u8; 16]) {
    for c in 0..4 {
        let i = c * 4;
        let a0 = s[i];
        let a1 = s[i + 1];
        let a2 = s[i + 2];
        let a3 = s[i + 3];
        s[i] = gf_mul(a0, 14) ^ gf_mul(a1, 11) ^ gf_mul(a2, 13) ^ gf_mul(a3, 9);
        s[i + 1] = gf_mul(a0, 9) ^ gf_mul(a1, 14) ^ gf_mul(a2, 11) ^ gf_mul(a3, 13);
        s[i + 2] = gf_mul(a0, 13) ^ gf_mul(a1, 9) ^ gf_mul(a2, 14) ^ gf_mul(a3, 11);
        s[i + 3] = gf_mul(a0, 11) ^ gf_mul(a1, 13) ^ gf_mul(a2, 9) ^ gf_mul(a3, 14);
    }
}

fn add_round_key(state: &mut [u8; 16], round_keys: &[u8; 176], round: usize) {
    let off = round * 16;
    for i in 0..16 {
        state[i] ^= round_keys[off + i];
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn md5_rfc1321_vectors() {
        let hex = |b: [u8; 16]| b.iter().map(|x| format!("{x:02x}")).collect::<String>();
        assert_eq!(hex(md5_bytes(b"")), "d41d8cd98f00b204e9800998ecf8427e");
        assert_eq!(hex(md5_bytes(b"abc")), "900150983cd24fb0d6963f7d28e17f72");
        assert_eq!(
            hex(md5_bytes(b"message digest")),
            "f96b697d7cb7938d525a2f31aaf161d0"
        );
    }

    #[test]
    fn tuya_ble_session_handshake_gatt_reassembly_and_d9_reading() {
        let local_key = "123456abcdef9999";
        let mut client = TuyaBleSession::new(local_key).unwrap();
        let iv = [7u8; 16];

        // 1. Client encrypts DEVICE_INFO request with login_key
        let req = TuyaBleFrame {
            seq: 1,
            response_to: 0,
            code: TuyaBleCode::DeviceInfo as u16,
            data: Vec::new(),
        };
        let wire = client.encrypt_frame(&req, &iv).unwrap();
        assert_eq!(wire[0], SECURITY_LOGIN);

        // Fragment & reassemble over 20-byte BLE GATT MTU
        let fragments = fragment_gatt(&wire, 2, TUYA_BLE_GATT_MTU);
        assert!(fragments.iter().all(|p| p.len() <= TUYA_BLE_GATT_MTU));
        let mut reasm = GattReassembler::new();
        let mut assembled = None;
        for f in fragments {
            assembled = reasm.feed(&f);
        }
        assert_eq!(assembled.unwrap(), wire);

        // 2. Simulate D9 Pro DEVICE_INFO response (fw 4.2, proto 3.3, hw 1.0)
        let mut info_data = vec![0u8; 46];
        info_data[0] = 4;
        info_data[1] = 2;
        info_data[2] = 3;
        info_data[3] = 3;
        info_data[5] = 1;
        info_data[6..12].copy_from_slice(b"SRAND!");
        info_data[12] = 1;
        info_data[13] = 0;

        let login_key = derive_login_key(local_key).unwrap();
        let resp_frame = TuyaBleFrame {
            seq: 10,
            response_to: 1,
            code: TuyaBleCode::DeviceInfo as u16,
            data: info_data,
        };
        let resp_wire = encrypt_wire(
            &pack_frame(&resp_frame).unwrap(),
            &login_key,
            &iv,
            SECURITY_LOGIN,
        )
        .unwrap();
        let (_, decoded) = client.decrypt_message(&resp_wire).unwrap();
        assert!(client.has_session_key());
        let parsed_info = parse_device_info(&decoded.data).unwrap();
        assert!(verified_d9_profile(
            Some(&parsed_info.fw),
            Some(&parsed_info.proto),
            Some(&parsed_info.hw),
        )
        .is_some());

        // 3. Datapoints: DP8=118 (mm) + DP9=2645 (mm)
        let mut dp_bytes = pack_datapoint(
            LASER_DP_UNIT,
            TuyaDpType::Enum,
            &TuyaDpValue::Enum(LASER_UNIT_MM_ENUM as u8),
        )
        .unwrap();
        dp_bytes.extend_from_slice(
            &pack_datapoint(
                LASER_DP_DISTANCE,
                TuyaDpType::Value,
                &TuyaDpValue::Int(2645),
            )
            .unwrap(),
        );
        let points = parse_datapoints(&dp_bytes).unwrap();
        assert_eq!(
            measure_reading_from_datapoints(&points, None).unwrap(),
            2645
        );

        // Non-mm unit (ft/in) must be rejected
        let bad_points = parse_datapoints(
            &pack_datapoint(LASER_DP_UNIT, TuyaDpType::Enum, &TuyaDpValue::Enum(1)).unwrap(),
        )
        .unwrap();
        assert!(measure_reading_from_datapoints(&bad_points, None).is_err());

        // ASB-2026-11: Once mark_paired() succeeds, reject 0x04 login_key downgrade and DeviceInfo replay
        client.mark_paired().unwrap();
        assert!(client.is_paired());
        let session_key = derive_session_key(local_key, b"SRAND!").unwrap();

        // Valid 0x05 ReceiveDp frame succeeds
        let ok_dp_frame = TuyaBleFrame {
            seq: 11,
            response_to: 0,
            code: TuyaBleCode::ReceiveDp as u16,
            data: dp_bytes.clone(),
        };
        let ok_dp_wire = encrypt_wire(
            &pack_frame(&ok_dp_frame).unwrap(),
            &session_key,
            &iv,
            SECURITY_SESSION,
        )
        .unwrap();
        assert!(client.decrypt_message(&ok_dp_wire).is_some());

        // 0x04 downgrade frame encrypted with login_key MUST be rejected
        let downgrade_wire = encrypt_wire(
            &pack_frame(&ok_dp_frame).unwrap(),
            &login_key,
            &iv,
            SECURITY_LOGIN,
        )
        .unwrap();
        assert!(
            client.decrypt_message(&downgrade_wire).is_none(),
            "ASB-2026-11: post-pair 0x04 login_key downgrade must be rejected"
        );

        // Post-pair DeviceInfo (even under 0x05 session_key) MUST be rejected and must NOT overwrite session_key
        let mut forged_info = vec![0u8; 46];
        forged_info[6..12].copy_from_slice(b"ATTACK");
        let replay_info_frame = TuyaBleFrame {
            seq: 12,
            response_to: 1,
            code: TuyaBleCode::DeviceInfo as u16,
            data: forged_info,
        };
        let replay_info_wire = encrypt_wire(
            &pack_frame(&replay_info_frame).unwrap(),
            &session_key,
            &iv,
            SECURITY_SESSION,
        )
        .unwrap();
        assert!(
            client.decrypt_message(&replay_info_wire).is_none(),
            "ASB-2026-11: post-pair DeviceInfo replay must be rejected"
        );
        // Original session_key remains intact
        assert!(client.decrypt_message(&ok_dp_wire).is_some());
    }
}
