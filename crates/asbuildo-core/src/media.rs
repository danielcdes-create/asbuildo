use crate::{is_forbidden_key, DomainError, LOCAL_MEDIA_PREFIX};
use base64::{engine::general_purpose::STANDARD as B64_STD, Engine as _};
use chrono::DateTime;
use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};
use std::sync::OnceLock;

pub const MAX_SAFE_IMAGE_BYTES: usize = 750_000;
pub const MAX_MEASUREMENT_IMAGE_BYTES: usize = 16 * 1024 * 1024;
pub const MAX_MEASUREMENT_PIXELS: u64 = 16_000_000;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InspectedImage {
    pub data_url: String,
    pub mime: String,
    pub byte_length: usize,
    pub bytes: Vec<u8>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ImageInspectFailure {
    NotDataUrl,
    UnsupportedMime,
    InvalidBase64,
    EmptyPayload,
    MimeMismatch,
    ImageTooLarge(usize),
}

pub fn image_validation_message(err: &ImageInspectFailure) -> &'static str {
    match err {
        ImageInspectFailure::ImageTooLarge(_) => "Imagem excede o limite de 750000 bytes.",
        _ => "Imagem inválida. Use somente JPEG, PNG, WebP ou GIF em data URL base64 válida.",
    }
}

pub fn is_local_media_ref(val: &str) -> bool {
    val.starts_with(LOCAL_MEDIA_PREFIX)
}

pub fn is_safe_image_data_url(val: &str) -> bool {
    inspect_image_data_url(val, MAX_SAFE_IMAGE_BYTES).is_ok()
}

pub fn is_stored_image_payload(val: &str) -> bool {
    is_safe_image_data_url(val) || is_local_media_ref(val)
}

pub fn inspect_image_data_url(
    raw: &str,
    max_bytes: usize,
) -> Result<InspectedImage, ImageInspectFailure> {
    let trimmed = raw.trim();
    let Some(rest) = trimmed
        .strip_prefix("data:")
        .or_else(|| trimmed.strip_prefix("DATA:"))
    else {
        return Err(ImageInspectFailure::NotDataUrl);
    };
    let Some((header_part, payload)) = rest.split_once(',') else {
        return Err(ImageInspectFailure::NotDataUrl);
    };
    let Some((mime_raw, encoding)) = header_part.split_once(';') else {
        return Err(ImageInspectFailure::NotDataUrl);
    };
    if !encoding.eq_ignore_ascii_case("base64") {
        return Err(ImageInspectFailure::NotDataUrl);
    }
    let mime = match mime_raw.trim().to_ascii_lowercase().as_str() {
        "image/jpeg" | "image/jpg" => "image/jpeg",
        "image/png" => "image/png",
        "image/webp" => "image/webp",
        "image/gif" => "image/gif",
        _ => return Err(ImageInspectFailure::UnsupportedMime),
    };
    if payload.is_empty() {
        return Err(ImageInspectFailure::EmptyPayload);
    }
    if !payload.is_ascii()
        || payload.len() % 4 != 0
        || payload.as_bytes()[..payload.len().saturating_sub(2)].contains(&b'=')
        || (payload.ends_with("==") && payload.len() < 4)
    {
        return Err(ImageInspectFailure::InvalidBase64);
    }
    let padding = if payload.ends_with("==") {
        2
    } else if payload.ends_with('=') {
        1
    } else {
        0
    };
    let expected_len = (payload.len() / 4) * 3 - padding;
    if expected_len > max_bytes {
        return Err(ImageInspectFailure::ImageTooLarge(expected_len));
    }
    let bytes = B64_STD
        .decode(payload.as_bytes())
        .map_err(|_| ImageInspectFailure::InvalidBase64)?;
    if bytes.is_empty() {
        return Err(ImageInspectFailure::EmptyPayload);
    }
    if bytes.len() > max_bytes {
        return Err(ImageInspectFailure::ImageTooLarge(bytes.len()));
    }
    if !matches_magic_bytes(mime, &bytes) {
        return Err(ImageInspectFailure::MimeMismatch);
    }
    Ok(InspectedImage {
        data_url: format!("data:{mime};base64,{payload}"),
        mime: mime.to_string(),
        byte_length: bytes.len(),
        bytes,
    })
}

fn matches_magic_bytes(mime: &str, bytes: &[u8]) -> bool {
    match mime {
        "image/jpeg" => bytes.len() >= 3 && bytes[0..3] == [0xFF, 0xD8, 0xFF],
        "image/png" => {
            bytes.len() >= 8 && bytes[0..8] == [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]
        }
        "image/gif" => bytes.len() >= 6 && (&bytes[0..6] == b"GIF87a" || &bytes[0..6] == b"GIF89a"),
        "image/webp" => bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP",
        _ => false,
    }
}

pub fn raster_dimensions(bytes: &[u8], mime: &str) -> Result<(u32, u32), DomainError> {
    if mime == "image/png" && bytes.len() >= 24 && matches_magic_bytes("image/png", bytes) {
        let w = u32::from_be_bytes([bytes[16], bytes[17], bytes[18], bytes[19]]);
        let h = u32::from_be_bytes([bytes[20], bytes[21], bytes[22], bytes[23]]);
        if w > 0 && h > 0 {
            return Ok((w, h));
        }
    } else if mime == "image/jpeg" && matches_magic_bytes("image/jpeg", bytes) {
        let mut pos = 2usize;
        while pos + 9 < bytes.len() {
            if bytes[pos] != 0xFF {
                break;
            }
            let marker = bytes[pos + 1];
            let len = u16::from_be_bytes([bytes[pos + 2], bytes[pos + 3]]) as usize;
            if matches!(marker, 192..=194) {
                let h = u16::from_be_bytes([bytes[pos + 5], bytes[pos + 6]]) as u32;
                let w = u16::from_be_bytes([bytes[pos + 7], bytes[pos + 8]]) as u32;
                if w > 0 && h > 0 {
                    return Ok((w, h));
                }
            }
            if len < 2 {
                break;
            }
            pos += len + 2;
        }
    } else if mime == "image/webp" && matches_magic_bytes("image/webp", bytes) {
        let mut p = 12usize;
        while p + 8 <= bytes.len() {
            let kind = &bytes[p..p + 4];
            let len = u32::from_le_bytes([bytes[p + 4], bytes[p + 5], bytes[p + 6], bytes[p + 7]])
                as usize;
            let s = p + 8;
            if s + len > bytes.len() {
                break;
            }
            if kind == b"VP8X" && len >= 10 {
                let w = 1 + u32::from_le_bytes([bytes[s + 4], bytes[s + 5], bytes[s + 6], 0]);
                let h = 1 + u32::from_le_bytes([bytes[s + 7], bytes[s + 8], bytes[s + 9], 0]);
                return Ok((w, h));
            }
            if kind == b"VP8L" && len >= 5 && bytes[s] == 0x2F {
                let bits =
                    u32::from_le_bytes([bytes[s + 1], bytes[s + 2], bytes[s + 3], bytes[s + 4]]);
                let w = 1 + (bits & 0x3FFF);
                let h = 1 + ((bits >> 14) & 0x3FFF);
                return Ok((w, h));
            }
            if kind == b"VP8 " && len >= 10 && bytes[s + 3..s + 6] == [0x9D, 0x01, 0x2A] {
                let w = (u16::from_le_bytes([bytes[s + 6], bytes[s + 7]]) & 0x3FFF) as u32;
                let h = (u16::from_le_bytes([bytes[s + 8], bytes[s + 9]]) & 0x3FFF) as u32;
                return Ok((w, h));
            }
            p = s + len + (len % 2);
        }
    } else if mime == "image/gif" && bytes.len() >= 10 && matches_magic_bytes("image/gif", bytes) {
        let w = u16::from_le_bytes([bytes[6], bytes[7]]) as u32;
        let h = u16::from_le_bytes([bytes[8], bytes[9]]) as u32;
        if w > 0 && h > 0 {
            return Ok((w, h));
        }
    }
    Err(DomainError::bad_request(
        "INVALID_IMAGE",
        "Formato/dimensões do raster não suportados.",
    ))
}

pub fn strip_image_metadata_checked(data_url: &str) -> Result<(String, bool), DomainError> {
    let inspected = inspect_image_data_url(data_url, MAX_MEASUREMENT_IMAGE_BYTES)
        .map_err(|e| DomainError::bad_request("INVALID_IMAGE", image_validation_message(&e)))?;
    let parsed = match inspected.mime.as_str() {
        "image/jpeg" => strip_jpeg_app_segments(&inspected.bytes),
        "image/png" => strip_png_metadata_chunks(&inspected.bytes),
        "image/webp" => strip_webp_metadata_chunks(&inspected.bytes),
        "image/gif" => strip_gif_metadata_extensions(&inspected.bytes),
        _ => return Ok((inspected.data_url, false)),
    };
    let Some((cleaned, stripped)) = parsed else {
        return Err(DomainError::bad_request(
            "INVALID_IMAGE",
            "Estrutura da imagem truncada ou corrompida ao remover metadados.",
        ));
    };
    if !stripped {
        return Ok((inspected.data_url, false));
    }
    if raster_dimensions(&cleaned, &inspected.mime).is_err() {
        return Err(DomainError::bad_request(
            "INVALID_IMAGE",
            "Imagem inválida após remoção de metadados.",
        ));
    }
    let encoded = B64_STD.encode(&cleaned);
    Ok((format!("data:{};base64,{encoded}", inspected.mime), true))
}

pub fn strip_image_metadata_from_data_url(data_url: &str) -> (String, bool) {
    strip_image_metadata_checked(data_url).unwrap_or_default()
}

fn strip_jpeg_app_segments(bytes: &[u8]) -> Option<(Vec<u8>, bool)> {
    if bytes.len() < 4 || bytes[0..2] != [0xFF, 0xD8] {
        return None;
    }
    let mut out = Vec::with_capacity(bytes.len());
    out.extend_from_slice(&[0xFF, 0xD8]);
    let mut i = 2usize;
    let mut stripped = false;
    while i < bytes.len() {
        if bytes[i] != 0xFF {
            return None;
        }
        let mut marker_idx = i + 1;
        while marker_idx < bytes.len() && bytes[marker_idx] == 0xFF {
            marker_idx += 1;
        }
        if marker_idx >= bytes.len() {
            return None;
        }
        let marker = bytes[marker_idx];
        if marker == 0xD9 {
            out.extend_from_slice(&[0xFF, 0xD9]);
            if marker_idx + 1 < bytes.len() {
                stripped = true;
            }
            return Some((out, stripped));
        }
        if marker == 0x01 || (0xD0..=0xD7).contains(&marker) {
            out.extend_from_slice(&bytes[i..=marker_idx]);
            i = marker_idx + 1;
            continue;
        }
        if marker_idx + 2 >= bytes.len() {
            return None;
        }
        let seg_len = u16::from_be_bytes([bytes[marker_idx + 1], bytes[marker_idx + 2]]) as usize;
        if seg_len < 2 || marker_idx + 1 + seg_len > bytes.len() {
            return None;
        }
        let next = marker_idx + 1 + seg_len;
        if marker == 0xDA {
            out.extend_from_slice(&bytes[i..next]);
            let mut scan = next;
            let mut next_marker_pos: Option<usize> = None;
            while scan < bytes.len() {
                if bytes[scan] != 0xFF {
                    scan += 1;
                    continue;
                }
                let ff_start = scan;
                scan += 1;
                while scan < bytes.len() && bytes[scan] == 0xFF {
                    scan += 1;
                }
                if scan >= bytes.len() {
                    return None;
                }
                let m = bytes[scan];
                if m == 0x00 || (0xD0..=0xD7).contains(&m) {
                    scan += 1;
                    continue;
                }
                next_marker_pos = Some(ff_start);
                break;
            }
            let mpos = next_marker_pos?;
            out.extend_from_slice(&bytes[next..mpos]);
            i = mpos;
            continue;
        }
        if (0xE1..=0xEF).contains(&marker) || marker == 0xFE {
            stripped = true;
        } else {
            out.extend_from_slice(&bytes[i..next]);
        }
        i = next;
    }
    None
}

fn strip_png_metadata_chunks(bytes: &[u8]) -> Option<(Vec<u8>, bool)> {
    if bytes.len() < 8 || !matches_magic_bytes("image/png", bytes) {
        return None;
    }
    let mut out = Vec::with_capacity(bytes.len());
    out.extend_from_slice(&bytes[0..8]);
    let mut i = 8usize;
    let mut stripped = false;
    let mut saw_iend = false;
    while i + 12 <= bytes.len() {
        let len = u32::from_be_bytes([bytes[i], bytes[i + 1], bytes[i + 2], bytes[i + 3]]) as usize;
        let kind = &bytes[i + 4..i + 8];
        let total = 12usize.checked_add(len)?;
        if i + total > bytes.len() {
            return None;
        }
        if matches!(
            kind,
            b"eXIf" | b"tEXt" | b"zTXt" | b"iTXt" | b"tIME" | b"caBX"
        ) {
            stripped = true;
        } else {
            out.extend_from_slice(&bytes[i..i + total]);
        }
        i += total;
        if kind == b"IEND" {
            saw_iend = true;
            if i < bytes.len() {
                stripped = true;
            }
            break;
        }
    }
    if !saw_iend {
        return None;
    }
    Some((out, stripped))
}

fn strip_webp_metadata_chunks(bytes: &[u8]) -> Option<(Vec<u8>, bool)> {
    if bytes.len() < 12 || !matches_magic_bytes("image/webp", bytes) {
        return None;
    }
    let mut out = Vec::with_capacity(bytes.len());
    out.extend_from_slice(&bytes[0..12]);
    let mut i = 12usize;
    let mut stripped = false;
    let mut vp8x_flags_offset: Option<usize> = None;

    while i < bytes.len() {
        if i + 8 > bytes.len() {
            return None;
        }
        let fourcc = &bytes[i..i + 4];
        let size =
            u32::from_le_bytes([bytes[i + 4], bytes[i + 5], bytes[i + 6], bytes[i + 7]]) as usize;
        let padded = size.checked_add(size % 2)?;
        if i.checked_add(8)?.checked_add(padded)? > bytes.len() {
            return None;
        }
        if matches!(fourcc, b"EXIF" | b"XMP ") {
            stripped = true;
        } else {
            if fourcc == b"VP8X" && size >= 10 {
                vp8x_flags_offset = Some(out.len() + 8);
            }
            out.extend_from_slice(&bytes[i..i + 8 + padded]);
        }
        i += 8 + padded;
    }

    if stripped {
        if let Some(off) = vp8x_flags_offset {
            out[off] &= !0x0C;
        }
        let riff_len = (out.len() - 8) as u32;
        out[4..8].copy_from_slice(&riff_len.to_le_bytes());
    }
    Some((out, stripped))
}

fn skip_gif_sub_blocks(bytes: &[u8], mut pos: usize) -> Option<usize> {
    while pos < bytes.len() {
        let block_len = bytes[pos] as usize;
        pos += 1;
        if block_len == 0 {
            return Some(pos);
        }
        if pos + block_len > bytes.len() {
            return None;
        }
        pos += block_len;
    }
    None
}

fn strip_gif_metadata_extensions(bytes: &[u8]) -> Option<(Vec<u8>, bool)> {
    if bytes.len() < 14 || !matches_magic_bytes("image/gif", bytes) {
        return None;
    }
    let mut pos = 13usize;
    let packed = bytes[10];
    if (packed & 0x80) != 0 {
        let gct_bytes = 3usize << ((packed & 0x07) + 1);
        if pos + gct_bytes > bytes.len() {
            return None;
        }
        pos += gct_bytes;
    }
    let mut out = Vec::with_capacity(bytes.len());
    out.extend_from_slice(&bytes[0..pos]);
    let mut stripped = false;

    while pos < bytes.len() {
        let introducer = bytes[pos];
        if introducer == 0x3B {
            out.push(0x3B);
            if pos + 1 < bytes.len() {
                stripped = true;
            }
            return Some((out, stripped));
        }
        if introducer == 0x21 {
            if pos + 2 > bytes.len() {
                return None;
            }
            let label = bytes[pos + 1];
            let next = skip_gif_sub_blocks(bytes, pos + 2)?;
            let keep = if label == 0xFE {
                false
            } else if label == 0xFF {
                pos + 14 <= next
                    && bytes[pos + 2] == 11
                    && matches!(&bytes[pos + 3..pos + 14], b"NETSCAPE2.0" | b"ANIMEXTS1.0")
            } else {
                true
            };
            if keep {
                out.extend_from_slice(&bytes[pos..next]);
            } else {
                stripped = true;
            }
            pos = next;
            continue;
        }
        if introducer == 0x2C {
            if pos + 10 > bytes.len() {
                return None;
            }
            let local_packed = bytes[pos + 9];
            let mut after_desc = pos + 10;
            if (local_packed & 0x80) != 0 {
                let lct_bytes = 3usize << ((local_packed & 0x07) + 1);
                if after_desc + lct_bytes > bytes.len() {
                    return None;
                }
                after_desc += lct_bytes;
            }
            if after_desc >= bytes.len() {
                return None;
            }
            let next = skip_gif_sub_blocks(bytes, after_desc + 1)?;
            out.extend_from_slice(&bytes[pos..next]);
            pos = next;
            continue;
        }
        return None;
    }
    None
}

pub fn raster_content_hash(data_url: &str) -> String {
    let payload = match data_url.split_once(',') {
        Some((_, b64)) => b64,
        None => data_url,
    };
    let mut hashes: [u32; 4] = [2_166_136_261, 2_246_822_507, 3_266_489_909, 668_265_263];
    for code_unit in payload.encode_utf16() {
        let c = code_unit as u32;
        for (j, h) in hashes.iter_mut().enumerate() {
            let prime = 16_777_619_u32.wrapping_add((2 * j) as u32);
            *h = (*h ^ c).wrapping_mul(prime);
        }
    }
    format!(
        "{:08x}{:08x}{:08x}{:08x}",
        hashes[0],
        hashes[2 - 1],
        hashes[2],
        hashes[3]
    )
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    digest.iter().map(|b| format!("{b:02x}")).collect()
}

pub fn stable_photo_json(value: &Value, depth: usize) -> String {
    if depth > 64 {
        return "null".to_string();
    }
    match value {
        Value::Null | Value::Bool(_) | Value::Number(_) | Value::String(_) => {
            serde_json::to_string(value).unwrap_or_else(|_| "null".to_string())
        }
        Value::Array(items) => {
            let parts: Vec<String> = items
                .iter()
                .map(|v| stable_photo_json(v, depth + 1))
                .collect();
            format!("[{}]", parts.join(","))
        }
        Value::Object(map) => {
            let mut keys: Vec<&String> = map
                .keys()
                .filter(|k| !is_forbidden_key(k.as_str()))
                .collect();
            keys.sort();
            let parts: Vec<String> = keys
                .into_iter()
                .map(|k| {
                    let key_json = serde_json::to_string(k).unwrap_or_else(|_| "\"\"".to_string());
                    format!("{key_json}:{}", stable_photo_json(&map[k], depth + 1))
                })
                .collect();
            format!("{{{}}}", parts.join(","))
        }
    }
}

pub fn is_photo_id(raw: &str) -> bool {
    static RE: OnceLock<Regex> = OnceLock::new();
    raw != "."
        && raw != ".."
        && !is_forbidden_key(raw)
        && RE
            .get_or_init(|| Regex::new(r"^[A-Za-z0-9._:-]{1,160}$").unwrap())
            .is_match(raw)
}

/// Converte um `asset_id` válido (`is_photo_id`) em um nome base seguro para sistemas de arquivos
/// Windows NTFS e Linux (sem `:` ou comprimentos > 80 caracteres).
pub fn safe_asset_file_stem(asset_id: &str) -> String {
    if asset_id.len() <= 80 && !asset_id.contains(':') {
        return asset_id.to_string();
    }
    let prefix: String = asset_id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
        .take(40)
        .collect();
    let digest = &crate::ota::sha256_hex_lower(asset_id.as_bytes())[..16];
    format!("{prefix}_{digest}")
}

pub fn is_strict_utc_millis(raw: &str) -> bool {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$").unwrap())
        .is_match(raw)
        && DateTime::parse_from_rfc3339(raw).is_ok()
}

pub fn is_sha256_hex(raw: &str) -> bool {
    raw.len() == 64 && raw.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidatedMeasurementAsset {
    pub asset: Value,
    pub data_url: String,
    pub sha256: String,
    pub byte_length: usize,
    pub content_type: String,
    pub kind: String,
    #[serde(skip)]
    pub decoded_bytes: Vec<u8>,
}

pub fn normalize_measurement_asset(raw: &Value) -> Result<Value, DomainError> {
    let fail = |msg: &str| DomainError::bad_request("INVALID_MEASUREMENT_PHOTO", msg);
    let obj = raw
        .as_object()
        .ok_or_else(|| fail("Contrato de fotos inválido: asset"))?;
    let id = obj
        .get("id")
        .and_then(Value::as_str)
        .filter(|s| is_photo_id(s))
        .ok_or_else(|| fail("Contrato de fotos inválido: asset.id"))?;
    let photo_id = obj
        .get("photoId")
        .and_then(Value::as_str)
        .filter(|s| is_photo_id(s))
        .ok_or_else(|| fail("Contrato de fotos inválido: asset.photoId"))?;
    let kind = obj
        .get("kind")
        .and_then(Value::as_str)
        .filter(|s| matches!(*s, "original" | "imagine"))
        .ok_or_else(|| fail("Contrato de fotos inválido: asset.kind"))?;
    let mime = obj
        .get("mime")
        .and_then(Value::as_str)
        .filter(|s| matches!(*s, "image/jpeg" | "image/png" | "image/webp"))
        .ok_or_else(|| fail("Contrato de fotos inválido: asset.mime"))?;
    let width = obj
        .get("width")
        .and_then(Value::as_u64)
        .filter(|&w| w > 0 && w <= 32_000)
        .ok_or_else(|| fail("Contrato de fotos inválido: asset.width"))?;
    let height = obj
        .get("height")
        .and_then(Value::as_u64)
        .filter(|&h| h > 0 && h <= 32_000 && width * h <= MAX_MEASUREMENT_PIXELS)
        .ok_or_else(|| fail("Contrato de fotos inválido: asset.height"))?;
    let byte_length = obj
        .get("byteLength")
        .and_then(Value::as_u64)
        .filter(|&b| b > 0 && (b as usize) <= MAX_MEASUREMENT_IMAGE_BYTES)
        .ok_or_else(|| fail("Contrato de fotos inválido: asset.byteLength"))?;
    let sha256 = obj
        .get("sha256")
        .and_then(Value::as_str)
        .filter(|s| is_sha256_hex(s))
        .ok_or_else(|| fail("Contrato de fotos inválido: asset.sha256"))?;
    let created_at = obj
        .get("createdAt")
        .and_then(Value::as_str)
        .filter(|s| is_strict_utc_millis(s))
        .ok_or_else(|| fail("Contrato de fotos inválido: asset.createdAt"))?;

    let mut out = Map::new();
    out.insert("id".into(), json!(id));
    out.insert("photoId".into(), json!(photo_id));
    out.insert("kind".into(), json!(kind));
    out.insert("mime".into(), json!(mime));
    out.insert("width".into(), json!(width));
    out.insert("height".into(), json!(height));
    out.insert("byteLength".into(), json!(byte_length));
    out.insert("sha256".into(), json!(sha256));
    out.insert("createdAt".into(), json!(created_at));

    if kind == "imagine" {
        let gen = obj
            .get("generation")
            .and_then(Value::as_object)
            .ok_or_else(|| fail("Contrato de fotos inválido: asset.generation"))?;
        let req_id = gen
            .get("requestId")
            .and_then(Value::as_str)
            .filter(|s| is_photo_id(s))
            .ok_or_else(|| fail("Contrato de fotos inválido: generation.requestId"))?;
        let src_id = gen
            .get("sourceAssetId")
            .and_then(Value::as_str)
            .filter(|s| is_photo_id(s))
            .ok_or_else(|| fail("Contrato de fotos inválido: generation.sourceAssetId"))?;
        let src_sha = gen
            .get("sourceSha256")
            .and_then(Value::as_str)
            .filter(|s| is_sha256_hex(s))
            .ok_or_else(|| fail("Contrato de fotos inválido: generation.sourceSha256"))?;
        if gen.get("provider").and_then(Value::as_str) != Some("xai") {
            return Err(fail("Contrato de fotos inválido: generation.provider"));
        }
        if gen.get("promptVersion").and_then(Value::as_str) != Some("measurement-line-drawing-v1") {
            return Err(fail("Contrato de fotos inválido: generation.promptVersion"));
        }
        let model_req = gen
            .get("modelRequested")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty() && s.len() <= 100)
            .ok_or_else(|| fail("Contrato de fotos inválido: generation.modelRequested"))?;
        let model_ret = match gen.get("modelReturned") {
            None | Some(Value::Null) => Value::Null,
            Some(Value::String(s)) if !s.is_empty() && s.len() <= 100 => Value::String(s.clone()),
            _ => return Err(fail("Contrato de fotos inválido: generation.modelReturned")),
        };
        out.insert(
            "generation".into(),
            json!({
                "requestId": req_id,
                "sourceAssetId": src_id,
                "sourceSha256": src_sha,
                "provider": "xai",
                "modelRequested": model_req,
                "modelReturned": model_ret,
                "promptVersion": "measurement-line-drawing-v1",
            }),
        );
    }

    Ok(Value::Object(out))
}

pub fn validate_measurement_asset_upload(
    session_id: &str,
    asset_id: &str,
    body: &Value,
) -> Result<ValidatedMeasurementAsset, DomainError> {
    if !crate::session::is_safe_session_id(session_id)
        || !is_photo_id(asset_id)
        || body.get("id").and_then(Value::as_str) != Some(asset_id)
    {
        return Err(DomainError::bad_request(
            "INVALID_ASSET_ID",
            "Identidade do asset inválida.",
        ));
    }
    let asset = normalize_measurement_asset(body)?;
    let raw_durl = body.get("dataUrl").and_then(Value::as_str).ok_or_else(|| {
        DomainError::bad_request("INVALID_IMAGE", "Raster inválido ou acima de 16 MiB.")
    })?;
    let inspected =
        inspect_image_data_url(raw_durl, MAX_MEASUREMENT_IMAGE_BYTES).map_err(|_| {
            DomainError::bad_request("INVALID_IMAGE", "Raster inválido ou acima de 16 MiB.")
        })?;
    let actual_sha = sha256_hex(&inspected.bytes);
    let (w, h) = raster_dimensions(&inspected.bytes, &inspected.mime)?;

    let expected_sha = asset["sha256"].as_str().unwrap_or("");
    let expected_mime = asset["mime"].as_str().unwrap_or("");
    let expected_len = asset["byteLength"].as_u64().unwrap_or(0) as usize;
    let expected_w = asset["width"].as_u64().unwrap_or(0) as u32;
    let expected_h = asset["height"].as_u64().unwrap_or(0) as u32;

    if actual_sha != expected_sha
        || inspected.mime != expected_mime
        || inspected.byte_length != expected_len
        || w != expected_w
        || h != expected_h
    {
        return Err(DomainError::bad_request(
            "ASSET_HASH_MISMATCH",
            "Hash ou metadados do asset divergentes.",
        ));
    }

    let media_kind = if asset["kind"].as_str() == Some("original") {
        "measurementOriginal"
    } else {
        "measurementImagine"
    };
    Ok(ValidatedMeasurementAsset {
        asset,
        data_url: inspected.data_url,
        sha256: actual_sha,
        byte_length: inspected.byte_length,
        content_type: inspected.mime,
        kind: media_kind.to_string(),
        decoded_bytes: inspected.bytes,
    })
}

pub fn dominates_photo_version(a: &Value, b: &Value) -> bool {
    let va = a.get("vector").and_then(Value::as_object);
    let vb = b.get("vector").and_then(Value::as_object);
    let (Some(va), Some(vb)) = (va, vb) else {
        return false;
    };
    let mut keys: BTreeSet<&String> = va.keys().chain(vb.keys()).collect();
    keys.retain(|k| !is_forbidden_key(k.as_str()));
    let mut strictly_greater = false;
    for k in keys {
        let av = va.get(k).and_then(Value::as_i64).unwrap_or(0);
        let bv = vb.get(k).and_then(Value::as_i64).unwrap_or(0);
        if av < bv {
            return false;
        }
        if av > bv {
            strictly_greater = true;
        }
    }
    strictly_greater
}

fn merge_entity_maps(
    left: Option<&Map<String, Value>>,
    right: Option<&Map<String, Value>>,
) -> (Map<String, Value>, Map<String, Value>) {
    let mut entities = Map::new();
    let mut conflicts = Map::new();
    let mut ids = BTreeSet::new();
    if let Some(l) = left {
        ids.extend(l.keys().filter(|k| !is_forbidden_key(k)).cloned());
    }
    if let Some(r) = right {
        ids.extend(r.keys().filter(|k| !is_forbidden_key(k)).cloned());
    }

    for id in ids {
        let a = left.and_then(|m| m.get(&id));
        let b = right.and_then(|m| m.get(&id));
        match (a, b) {
            (Some(v), None) | (None, Some(v)) => {
                entities.insert(id, v.clone());
            }
            (Some(va), Some(vb)) => {
                if stable_photo_json(va, 0) == stable_photo_json(vb, 0) {
                    entities.insert(id, va.clone());
                    continue;
                }
                let del_a = va.get("deleted").and_then(Value::as_bool).unwrap_or(false);
                let del_b = vb.get("deleted").and_then(Value::as_bool).unwrap_or(false);
                let deleted = del_a || del_b;
                let ver_a = va.get("version").unwrap_or(&Value::Null);
                let ver_b = vb.get("version").unwrap_or(&Value::Null);

                if (!deleted || (del_a && del_b)) && dominates_photo_version(ver_a, ver_b) {
                    entities.insert(id, va.clone());
                    continue;
                }
                if (!deleted || (del_a && del_b)) && dominates_photo_version(ver_b, ver_a) {
                    entities.insert(id, vb.clone());
                    continue;
                }

                let mut variants = [va.clone(), vb.clone()];
                variants.sort_by(|x, y| {
                    let kx = stable_photo_json(
                        &json!([x["version"]["writerId"], x["version"]["opId"], x]),
                        0,
                    );
                    let ky = stable_photo_json(
                        &json!([y["version"]["writerId"], y["version"]["opId"], y]),
                        0,
                    );
                    kx.cmp(&ky)
                });
                let winner = if deleted {
                    variants
                        .iter()
                        .find(|v| v.get("deleted").and_then(Value::as_bool) == Some(true))
                        .cloned()
                        .unwrap_or_else(|| variants[1].clone())
                } else {
                    variants[1].clone()
                };
                let op0 = variants[0]["version"]["opId"].as_str().unwrap_or("op0");
                let op1 = variants[1]["version"]["opId"].as_str().unwrap_or("op1");
                let cid = format!("conflict_{id}_{op0}_{op1}");
                conflicts.insert(
                    cid.clone(),
                    json!({
                        "id": cid,
                        "entityId": id,
                        "variants": variants,
                    }),
                );
                entities.insert(id, winner);
            }
            (None, None) => {}
        }
    }
    (entities, conflicts)
}

pub fn merge_measurement_photo_state(
    prev: Option<&Value>,
    incoming: &Value,
) -> Result<Map<String, Value>, DomainError> {
    let (mut photos, photo_conflicts) = merge_entity_maps(
        prev.and_then(|p| p.get("measurementPhotos"))
            .and_then(Value::as_object),
        incoming.get("measurementPhotos").and_then(Value::as_object),
    );
    let (mut dims, dim_conflicts) = merge_entity_maps(
        prev.and_then(|p| p.get("photoDimensions"))
            .and_then(Value::as_object),
        incoming.get("photoDimensions").and_then(Value::as_object),
    );

    let mut removed_by_photo: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
    for (pid, pval) in &mut photos {
        let mut removed = BTreeSet::new();
        for src in [
            prev.and_then(|p| p.get("measurementPhotos"))
                .and_then(|m| m.get(pid)),
            incoming.get("measurementPhotos").and_then(|m| m.get(pid)),
        ]
        .into_iter()
        .flatten()
        {
            if let Some(arr) = src.get("removedBaseIds").and_then(Value::as_array) {
                for r in arr.iter().filter_map(Value::as_str) {
                    removed.insert(r.to_string());
                }
            }
        }
        if let Some(pobj) = pval.as_object_mut() {
            let orig = pobj
                .get("originalAssetId")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            removed.remove(&orig);
            if let Some(base_arr) = pobj.get("baseIds").and_then(Value::as_array) {
                let filtered: Vec<Value> = base_arr
                    .iter()
                    .filter_map(Value::as_str)
                    .filter(|b| !removed.contains(*b))
                    .map(|s| Value::String(s.to_string()))
                    .collect();
                pobj.insert("baseIds".into(), Value::Array(filtered));
            }
            let active = pobj
                .get("activeBaseId")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            if removed.contains(&active) && !orig.is_empty() {
                pobj.insert("activeBaseId".into(), Value::String(orig));
            }
            if !removed.is_empty() {
                pobj.insert(
                    "removedBaseIds".into(),
                    Value::Array(removed.iter().cloned().map(Value::String).collect()),
                );
            }
        }
        removed_by_photo.insert(pid.clone(), removed);
    }

    for dval in dims.values_mut() {
        if let Some(dobj) = dval.as_object_mut() {
            let pid = dobj
                .get("photoId")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            if let Some(removed) = removed_by_photo.get(&pid) {
                if !removed.is_empty() {
                    if let Some(placements) = dobj
                        .get_mut("placementsByBaseId")
                        .and_then(Value::as_object_mut)
                    {
                        placements.retain(|k, _| !removed.contains(k));
                    }
                }
            }
        }
    }

    let mut assets = Map::new();
    if let Some(pa) = prev
        .and_then(|p| p.get("measurementPhotoAssets"))
        .and_then(Value::as_object)
    {
        for (k, v) in pa {
            if !is_forbidden_key(k) {
                assets.insert(k.clone(), v.clone());
            }
        }
    }
    if let Some(ia) = incoming
        .get("measurementPhotoAssets")
        .and_then(Value::as_object)
    {
        for (k, v) in ia {
            if is_forbidden_key(k) {
                continue;
            }
            if let Some(existing) = assets.get(k) {
                if stable_photo_json(existing, 0) != stable_photo_json(v, 0) {
                    return Err(DomainError::conflict(
                        "ASSET_ID_CONFLICT",
                        "ASSET_ID_CONFLICT",
                    ));
                }
            } else {
                assets.insert(k.clone(), v.clone());
            }
        }
    }

    let mut all_conflicts = Map::new();
    for src in [
        prev.and_then(|p| p.get("photoDimensionConflicts"))
            .and_then(Value::as_object),
        incoming
            .get("photoDimensionConflicts")
            .and_then(Value::as_object),
        Some(&photo_conflicts),
        Some(&dim_conflicts),
    ]
    .into_iter()
    .flatten()
    {
        for (cid, cval) in src {
            if is_forbidden_key(cid) {
                continue;
            }
            let eid = cval.get("entityId").and_then(Value::as_str).unwrap_or("");
            let current_entity = dims.get(eid).or_else(|| photos.get(eid));
            let resolved = match (
                current_entity.and_then(|e| e.get("version")),
                cval.get("variants").and_then(Value::as_array),
            ) {
                (Some(cur_ver), Some(vars)) if !vars.is_empty() => vars.iter().all(|v| {
                    v.get("version")
                        .is_some_and(|vv| dominates_photo_version(cur_ver, vv))
                }),
                _ => false,
            };
            if !resolved {
                all_conflicts.insert(cid.clone(), cval.clone());
            }
        }
    }

    let mut out = Map::new();
    out.insert("measurementPhotos".into(), Value::Object(photos));
    out.insert("measurementPhotoAssets".into(), Value::Object(assets));
    out.insert("photoDimensions".into(), Value::Object(dims));
    out.insert(
        "photoDimensionConflicts".into(),
        Value::Object(all_conflicts),
    );
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    const TINY_PNG: &str = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

    #[test]
    fn inspects_png_and_extracts_dimensions() {
        let info = inspect_image_data_url(TINY_PNG, MAX_SAFE_IMAGE_BYTES).unwrap();
        assert_eq!(info.mime, "image/png");
        assert_eq!(raster_dimensions(&info.bytes, &info.mime).unwrap(), (1, 1));
    }

    #[test]
    fn strips_png_text_chunk_losslessly() {
        let info = inspect_image_data_url(TINY_PNG, MAX_SAFE_IMAGE_BYTES).unwrap();
        let mut with_meta = Vec::new();
        with_meta.extend_from_slice(&info.bytes[..33]);
        let payload = b"Author\0Daniel";
        with_meta.extend_from_slice(&(payload.len() as u32).to_be_bytes());
        with_meta.extend_from_slice(b"tEXt");
        with_meta.extend_from_slice(payload);
        with_meta.extend_from_slice(&[0, 0, 0, 0]);
        with_meta.extend_from_slice(&info.bytes[33..]);
        let durl = format!("data:image/png;base64,{}", B64_STD.encode(&with_meta));

        let (cleaned_durl, stripped) = strip_image_metadata_from_data_url(&durl);
        assert!(stripped);
        assert_eq!(cleaned_durl, TINY_PNG);
    }

    #[test]
    fn is_photo_id_blocks_dot_segments_and_allows_colon_asset_upload() {
        assert!(!is_photo_id("."));
        assert!(!is_photo_id(".."));
        assert!(!is_photo_id("__proto__"));
        assert!(!is_photo_id("a/b"));
        assert!(!is_photo_id("a\\b"));
        assert!(is_photo_id("ma_cam:2026.11"));

        let info = inspect_image_data_url(TINY_PNG, MAX_SAFE_IMAGE_BYTES).unwrap();
        let sha = sha256_hex(&info.bytes);
        let body = serde_json::json!({
            "id": "ma_cam:2026.11",
            "photoId": "mp_cam:2026.11",
            "kind": "original",
            "mime": "image/png",
            "width": 1,
            "height": 1,
            "byteLength": info.byte_length,
            "sha256": sha,
            "createdAt": "2026-11-22T12:00:00.000Z",
            "dataUrl": TINY_PNG,
        });
        let validated =
            validate_measurement_asset_upload("sess_valid_01", "ma_cam:2026.11", &body).unwrap();
        assert_eq!(validated.sha256, sha);
        assert_eq!(validated.kind, "measurementOriginal");
        assert!(!safe_asset_file_stem("ma_cam:2026.11").contains(':'));
    }
}
