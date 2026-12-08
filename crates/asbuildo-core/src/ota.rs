//! Contrato de distribuição OTA verificada por SHA-256 + assinatura assimétrica RSA-SHA256 pinada (Android `.apk` e Windows `.exe`).
//! Compatível simultaneamente com os esquemas OTA do SpamShield BR e do Financial Twin.

use crate::APP_NAME;
use base64::{engine::general_purpose::STANDARD as B64_STD, Engine as _};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

/// Impressão digital SHA-256 do certificado público oficial de release do Asbuildo (`asbuildo-release.jks`).
pub const REFERENCE_PROD_SIGNER_SHA256: &str =
    "6622465EDC3FA762CE71A854BEE64735D5913190D55C3055AE784A121D59900B";

/// Módulo público RSA-4096 (`e = 65537`) do certificado oficial de release (`6622465EDC3FA762...`).
pub const PINNED_PROD_OTA_RSA_MODULUS_B64: &str =
    "smkaTlU851Xq3DKn9Ni/GqaRb5nAhFc39EpZS1AQPw51u3DXNTFSFzc07WkqsZjG/WAGgGRkSBjDE7TA3xRTGVokMcoDeYojcM5IIcelh9iDArrwrb/en+5ysf1N6IqssISLI6HYPzglYoNDTf7m1/MnvonwmAhHjjjoSV7B6o7NQBru+N5t4sjN+WmdLWAlO9Xt/R06dSJjQpVA8DFYHbJgbHlvF5ez4l02ICuLTSFu+AxopWx9ATL4/e+yAJVmjl4hdMgjm/GoAw1PoY6Tst6WIms67+Ub/VsLXAXl0H/SCrs9CaCuIfP369vZeOEzh6bmR8cMlFG9fJ8JGx9XlMEm5HF40Ltv/vkL8rQg6q6ELhCKnUoFc27hBzqBxB+dwaRIxr3ImuhCjnahukTUHajSPNC0DhPmNx0fkr8kfNp/VTBmzaERz8VFaMpUJ+wMiPMqvj7f7/NbzUz8QM7fOyM/2Lw45GbsHeZIjj3OpXebsBM3AJ466JklzdUYecl6j0Er1Nvc0omi9moJBtyYfC8QCx07L+KR8qqUgyx4zn3zi+TjzgfLhrIOcDEXweheWAUkVC6xewc0nCYkmsis8iqOvOilYrOa1ZhpqVsIFdr26vIMWzWgWPzNIKK05sgYyb5VkU0yCR6EvK6fXKWstOuQgH4TzA4UnW3/uEg51BU=";

/// Prefixo DER `DigestInfo` exato para SHA-256 segundo RFC 8017 §9.2 (`EMSA-PKCS1-v1_5`).
const RSA_PKCS1_SHA256_DER_PREFIX: [u8; 19] = [
    0x30, 0x31, 0x30, 0x0d, 0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, 0x01, 0x05,
    0x00, 0x04, 0x20,
];

#[derive(Debug, Clone)]
pub struct OtaRsaVerifierKey {
    pub modulus_b64: String,
    pub expected_signer_sha256: Option<String>,
}

impl OtaRsaVerifierKey {
    pub fn pinned_production() -> Self {
        Self {
            modulus_b64: PINNED_PROD_OTA_RSA_MODULUS_B64.to_string(),
            expected_signer_sha256: Some(REFERENCE_PROD_SIGNER_SHA256.to_string()),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct OtaReleaseManifest {
    pub version_code: i64,
    pub version_name: String,
    pub size_bytes: u64,
    pub sha256: String,
    #[serde(default)]
    pub signer_sha256: Option<String>,
    #[serde(default)]
    pub manifest_signature: Option<String>,
    #[serde(default)]
    pub published_at: Option<String>,
    #[serde(default)]
    pub source_commit: Option<String>,
    #[serde(default)]
    pub download_path: String,
}

pub fn sha256_hex_lower(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    let mut out = String::with_capacity(64);
    for b in digest {
        out.push_str(&format!("{b:02x}"));
    }
    out
}

pub fn is_safe_ota_version_name(raw: &str) -> bool {
    let trimmed = raw.trim();
    !trimmed.is_empty()
        && trimmed.len() <= 40
        && !trimmed.starts_with('.')
        && !trimmed.ends_with('.')
        && !trimmed.contains("..")
        && trimmed
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-' | b'+'))
}

pub fn parse_ota_manifest_json(
    raw_json: &str,
    default_download_path: &str,
) -> Result<OtaReleaseManifest, String> {
    let trimmed = raw_json.trim_start_matches('\u{feff}').trim();
    let val: Value =
        serde_json::from_str(trimmed).map_err(|e| format!("Manifesto OTA inválido: {e}"))?;

    let (code, name) = if val.get("version_code").is_some()
        || val.get("sha256").is_some()
        || val.get("sha256_checksum").is_some()
    {
        (
            val.get("version_code").and_then(Value::as_i64),
            val.get("version_name").and_then(Value::as_str),
        )
    } else if let Some([el]) = val
        .get("elements")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
    {
        (
            el.get("versionCode").and_then(Value::as_i64),
            el.get("versionName").and_then(Value::as_str),
        )
    } else {
        return Err("Manifesto OTA sem version_code / version_name.".to_string());
    };

    let version_code = code
        .filter(|c| *c > 0)
        .ok_or("version_code ausente ou inválido.")?;
    let version_name = name
        .map(str::trim)
        .filter(|s| is_safe_ota_version_name(s))
        .ok_or("version_name ausente ou contém caracteres proibidos.")?
        .to_string();

    let raw_sha_field = val.get("sha256").or_else(|| val.get("sha256_checksum"));
    let sha256 = match raw_sha_field {
        None | Some(Value::Null) => String::new(),
        Some(Value::String(s)) if s.trim().is_empty() => String::new(),
        Some(Value::String(s)) => {
            let low = s.trim().to_ascii_lowercase();
            if low.len() == 64 && low.bytes().all(|b| b.is_ascii_hexdigit()) {
                low
            } else {
                return Err("Campo sha256 inválido no manifesto OTA (esperado 64 hex).".to_string());
            }
        }
        _ => return Err("Campo sha256 inválido no manifesto OTA.".to_string()),
    };

    let size_bytes = val.get("size_bytes").and_then(Value::as_u64).unwrap_or(0);
    let signer_sha256 = match val.get("signer_sha256") {
        None | Some(Value::Null) => None,
        Some(Value::String(s)) if s.trim().is_empty() => None,
        Some(Value::String(s)) => {
            let up = s.trim().to_ascii_uppercase();
            if up.len() == 64 && up.bytes().all(|b| b.is_ascii_hexdigit()) {
                Some(up)
            } else {
                return Err(
                    "Campo signer_sha256 inválido no manifesto OTA (esperado 64 hex).".to_string(),
                );
            }
        }
        _ => return Err("Campo signer_sha256 inválido no manifesto OTA.".to_string()),
    };
    let manifest_signature = match val.get("manifest_signature") {
        None | Some(Value::Null) => None,
        Some(Value::String(s)) if s.trim().is_empty() => None,
        Some(Value::String(s)) => {
            let trimmed_sig = s.trim();
            let decoded = B64_STD.decode(trimmed_sig.as_bytes()).map_err(|_| {
                "Campo manifest_signature inválido no manifesto OTA (esperado Base64).".to_string()
            })?;
            if !(64..=1024).contains(&decoded.len()) {
                return Err(
                    "Campo manifest_signature com comprimento inválido no manifesto OTA."
                        .to_string(),
                );
            }
            Some(trimmed_sig.to_string())
        }
        _ => return Err("Campo manifest_signature inválido no manifesto OTA.".to_string()),
    };
    let published_at = val
        .get("published_at")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);
    let source_commit = val
        .get("source_commit")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);
    let download_path = val
        .get("download_path")
        .or_else(|| val.get("download_url"))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(default_download_path)
        .to_string();

    Ok(OtaReleaseManifest {
        version_code,
        version_name,
        size_bytes,
        sha256,
        signer_sha256,
        manifest_signature,
        published_at,
        source_commit,
        download_path,
    })
}

#[cfg(test)]
pub fn verify_binary_against_manifest(
    binary_bytes: &[u8],
    manifest: &OtaReleaseManifest,
) -> Result<OtaReleaseManifest, String> {
    verify_binary_digest_against_manifest(
        binary_bytes.len() as u64,
        sha256_hex_lower(binary_bytes),
        manifest,
    )
}

pub fn verify_binary_digest_against_manifest(
    actual_size: u64,
    actual_sha: String,
    manifest: &OtaReleaseManifest,
) -> Result<OtaReleaseManifest, String> {
    if actual_size == 0 {
        return Err("Binário OTA está vazio.".to_string());
    }
    if manifest.sha256.len() != 64 || !manifest.sha256.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("Manifesto OTA sem checksum SHA-256 obrigatório.".to_string());
    }
    if manifest.size_bytes > 0 && manifest.size_bytes != actual_size {
        return Err(format!(
            "Divergência de tamanho OTA: manifesto declara {} bytes, arquivo tem {} bytes.",
            manifest.size_bytes, actual_size
        ));
    }
    if manifest.sha256 != actual_sha {
        return Err(
            "Divergência criptográfica SHA-256 entre o binário e o manifesto OTA.".to_string(),
        );
    }
    let mut verified = manifest.clone();
    verified.size_bytes = actual_size;
    verified.sha256 = actual_sha;
    Ok(verified)
}

/// Verificação estrita no cliente nativo: exige obrigatoriamente `size_bytes > 0` e `sha256` (64 hex)
/// presentes no manifesto remoto, impedindo bypass quando o manifesto omite hash.
#[cfg(test)]
pub fn verify_client_ota_binary_strict(
    binary_bytes: &[u8],
    manifest: &OtaReleaseManifest,
) -> Result<OtaReleaseManifest, String> {
    if !is_safe_ota_version_name(&manifest.version_name) {
        return Err("version_name inválido no manifesto OTA.".to_string());
    }
    if manifest.size_bytes == 0 {
        return Err("Manifesto OTA sem size_bytes válido.".to_string());
    }
    if manifest.sha256.len() != 64 || !manifest.sha256.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("Manifesto OTA sem checksum SHA-256 obrigatório.".to_string());
    }
    verify_binary_against_manifest(binary_bytes, manifest)
}

pub fn build_ota_info_json(manifest: &OtaReleaseManifest, artifact_kind: &str) -> Value {
    let mut map = json!({
        "ok": true,
        "available": true,
        "app": APP_NAME,
        "artifact": artifact_kind,
        "version_code": manifest.version_code,
        "version_name": manifest.version_name,
        "size_bytes": manifest.size_bytes,
        "sha256": manifest.sha256,
        "sha256_checksum": manifest.sha256,
        "download_path": manifest.download_path,
        "download_url": manifest.download_path,
    });
    if let Some(obj) = map.as_object_mut() {
        if let Some(sig) = &manifest.signer_sha256 {
            obj.insert("signer_sha256".to_string(), json!(sig));
        }
        if let Some(msig) = &manifest.manifest_signature {
            obj.insert("manifest_signature".to_string(), json!(msig));
        }
        if let Some(pub_at) = &manifest.published_at {
            obj.insert("published_at".to_string(), json!(pub_at));
        }
        if let Some(commit) = &manifest.source_commit {
            obj.insert("source_commit".to_string(), json!(commit));
        }
    }
    map
}

pub fn canonical_ota_signing_payload(artifact_kind: &str, manifest: &OtaReleaseManifest) -> String {
    let signer = manifest
        .signer_sha256
        .as_deref()
        .unwrap_or("")
        .trim()
        .to_ascii_uppercase();
    format!(
        "asbuildo-ota-v1\nartifact={}\nversion_code={}\nversion_name={}\nsize_bytes={}\nsha256={}\nsigner_sha256={}",
        artifact_kind.trim(),
        manifest.version_code,
        manifest.version_name.trim(),
        manifest.size_bytes,
        manifest.sha256.trim().to_ascii_lowercase(),
        signer,
    )
}

fn limbs_ge(a: &[u64], b: &[u64]) -> bool {
    for i in (0..a.len()).rev() {
        if a[i] != b[i] {
            return a[i] > b[i];
        }
    }
    true
}

fn limbs_sub_in_place(a: &mut [u64], b: &[u64]) {
    let mut borrow: u128 = 0;
    for i in 0..a.len() {
        let ai = a[i] as u128;
        let bi = (b[i] as u128) + borrow;
        if ai >= bi {
            a[i] = (ai - bi) as u64;
            borrow = 0;
        } else {
            a[i] = ((1_u128 << 64) + ai - bi) as u64;
            borrow = 1;
        }
    }
}

fn limbs_add_mod(a: &[u64], b: &[u64], modulus: &[u64]) -> Vec<u64> {
    let mut out = vec![0_u64; modulus.len()];
    let mut carry: u128 = 0;
    for i in 0..modulus.len() {
        let sum = (a[i] as u128) + (b[i] as u128) + carry;
        out[i] = sum as u64;
        carry = sum >> 64;
    }
    if carry != 0 || limbs_ge(&out, modulus) {
        limbs_sub_in_place(&mut out, modulus);
    }
    out
}

fn limbs_mul_mod(a: &[u64], b_be_bytes: &[u8], modulus: &[u64]) -> Vec<u64> {
    let mut acc = vec![0_u64; modulus.len()];
    for &byte in b_be_bytes {
        for shift in (0..8).rev() {
            acc = limbs_add_mod(&acc, &acc, modulus);
            if ((byte >> shift) & 1) == 1 {
                acc = limbs_add_mod(&acc, a, modulus);
            }
        }
    }
    acc
}

fn be_bytes_to_le_limbs(be: &[u8], limb_count: usize) -> Vec<u64> {
    let mut out = vec![0_u64; limb_count];
    for (idx, &byte) in be.iter().rev().enumerate() {
        let limb_idx = idx / 8;
        let byte_shift = (idx % 8) * 8;
        out[limb_idx] |= (byte as u64) << byte_shift;
    }
    out
}

fn le_limbs_to_be_bytes(limbs: &[u64], byte_len: usize) -> Vec<u8> {
    let mut out = vec![0_u8; byte_len];
    for idx in 0..byte_len {
        let limb_idx = idx / 8;
        let byte_shift = (idx % 8) * 8;
        out[byte_len - 1 - idx] = ((limbs[limb_idx] >> byte_shift) & 0xFF) as u8;
    }
    out
}

/// Verifica assinatura RSA-2048..8192 (`e = 65537`) com `EMSA-PKCS1-v1_5` SHA-256 (RFC 8017 §9.2)
/// comparando todos os `k` bytes do bloco codificado sem parsing ASN.1 dinâmico.
pub fn verify_rsa_pkcs1_sha256(
    modulus_be: &[u8],
    message: &[u8],
    signature_be: &[u8],
) -> Result<(), String> {
    let k = modulus_be.len();
    if !(256..=1024).contains(&k) || !k.is_multiple_of(8) {
        return Err("Chave pública RSA OTA inválida (esperado 2048..8192 bits).".to_string());
    }
    if (modulus_be[0] & 0x80) == 0 || (modulus_be[k - 1] & 1) == 0 {
        return Err("Módulo RSA OTA malformado.".to_string());
    }
    if signature_be.len() != k {
        return Err("Comprimento da assinatura RSA OTA diverge da chave pública.".to_string());
    }
    if signature_be >= modulus_be || signature_be.iter().all(|&b| b == 0) {
        return Err("Representante da assinatura RSA OTA fora do intervalo [1, n-1].".to_string());
    }

    let limb_count = k / 8;
    let mod_limbs = be_bytes_to_le_limbs(modulus_be, limb_count);
    let sig_limbs = be_bytes_to_le_limbs(signature_be, limb_count);

    // e = 65537 = 2^16 + 1: 16 elevações ao quadrado mod n + 1 multiplicação por s mod n
    let mut cur = sig_limbs;
    for _ in 0..16 {
        let cur_be = le_limbs_to_be_bytes(&cur, k);
        cur = limbs_mul_mod(&cur, &cur_be, &mod_limbs);
    }
    let final_limbs = limbs_mul_mod(&cur, signature_be, &mod_limbs);
    let actual_em = le_limbs_to_be_bytes(&final_limbs, k);

    // Monta EM determinístico RFC 8017: 0x00 || 0x01 || PS (0xFF * ps_len) || 0x00 || DER_PREFIX || SHA256(message)
    let digest = Sha256::digest(message);
    let t_len = RSA_PKCS1_SHA256_DER_PREFIX.len() + digest.len();
    let ps_len = k
        .checked_sub(3 + t_len)
        .filter(|&len| len >= 8)
        .ok_or_else(|| "Módulo RSA insuficiente para EMSA-PKCS1-v1_5.".to_string())?;
    let mut expected_em = Vec::with_capacity(k);
    expected_em.push(0x00);
    expected_em.push(0x01);
    expected_em.resize(2 + ps_len, 0xFF);
    expected_em.push(0x00);
    expected_em.extend_from_slice(&RSA_PKCS1_SHA256_DER_PREFIX);
    expected_em.extend_from_slice(&digest);

    let mut diff: u8 = 0;
    for (a, b) in actual_em.iter().zip(expected_em.iter()) {
        diff |= a ^ b;
    }
    if diff != 0 {
        return Err("Assinatura criptográfica RSA-SHA256 do manifesto OTA inválida.".to_string());
    }
    Ok(())
}

pub fn verify_ota_manifest_signature(
    artifact_kind: &str,
    manifest: &OtaReleaseManifest,
    verifier: &OtaRsaVerifierKey,
) -> Result<(), String> {
    if manifest.size_bytes == 0 || manifest.sha256.len() != 64 {
        return Err(
            "Manifesto OTA sem tamanho ou SHA-256 válido para verificação de assinatura."
                .to_string(),
        );
    }
    let Some(sig_b64) = manifest
        .manifest_signature
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    else {
        return Err(format!(
            "Manifesto OTA ({artifact_kind}) não possui assinatura criptográfica (manifest_signature ausente)."
        ));
    };
    let Some(actual_signer) = manifest
        .signer_sha256
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    else {
        return Err(format!(
            "Manifesto OTA ({artifact_kind}) sem signer_sha256 do certificado emissor."
        ));
    };
    if let Some(expected_signer) = verifier
        .expected_signer_sha256
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        if !actual_signer.eq_ignore_ascii_case(expected_signer) {
            return Err(format!(
                "Certificado do manifesto OTA ({actual_signer}) diverge da chave pública pinada ({expected_signer})."
            ));
        }
    }

    let modulus_be = B64_STD
        .decode(verifier.modulus_b64.trim().as_bytes())
        .map_err(|_| "Chave pública OTA pinada inválida.".to_string())?;
    let sig_be = B64_STD
        .decode(sig_b64.as_bytes())
        .map_err(|_| "Assinatura Base64 do manifesto OTA inválida.".to_string())?;
    let canonical = canonical_ota_signing_payload(artifact_kind, manifest);
    verify_rsa_pkcs1_sha256(&modulus_be, canonical.as_bytes(), &sig_be)
}

/// Converte versão semântica `X.Y.Z` no `versionCode` monotônico padrão (`X*10000 + Y*100 + Z` ou explícito).
pub fn version_code_from_semver(version: &str) -> i64 {
    let parts: Vec<i64> = version
        .trim()
        .trim_start_matches(['v', 'V'])
        .split(['.', '-'])
        .take(3)
        .map(|p| p.parse::<i64>().unwrap_or(0))
        .collect();
    let major = parts.first().copied().unwrap_or(2);
    let minor = parts.get(1).copied().unwrap_or(0);
    let patch = parts.get(2).copied().unwrap_or(0);
    major * 10_000 + minor * 100 + patch
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ota_manifest_verifies_hash_and_detects_tampering() {
        let fake_apk = b"PK\x03\x04asbuildo-native-apk-payload";
        let sha = sha256_hex_lower(fake_apk);
        let valid_signer = "6622465EDC3FA762CE71A854BEE64735D5913190D55C3055AE784A121D59900B";
        let raw = json!({
            "version_code": 20100,
            "version_name": "2.1.0",
            "size_bytes": fake_apk.len(),
            "sha256": sha.to_ascii_uppercase(),
            "signer_sha256": valid_signer.to_ascii_lowercase(),
            "download_path": "/apk"
        })
        .to_string();

        let parsed = parse_ota_manifest_json(&raw, "/apk").unwrap();
        assert_eq!(parsed.signer_sha256.as_deref(), Some(valid_signer));
        let verified = verify_binary_against_manifest(fake_apk, &parsed).unwrap();
        let info = build_ota_info_json(&verified, "android-apk");
        assert_eq!(info["sha256"], sha);
        assert_eq!(info["sha256_checksum"], sha);
        assert_eq!(info["signer_sha256"], valid_signer);
        assert_eq!(info["version_code"], 20100);

        let mut corrupted = fake_apk.to_vec();
        corrupted[5] ^= 0xFF;
        assert!(verify_binary_against_manifest(&corrupted, &parsed).is_err());
        assert!(verify_client_ota_binary_strict(fake_apk, &parsed).is_ok());

        // Reject path traversal in version_name and missing sha256 in strict client verification
        for bad_version in [
            "../../files/native_config.json",
            "..\\..\\evil",
            "2.1.2/rc1",
            ".hidden",
            "trailing.",
            "2.1.2\0apk",
            "",
            &"a".repeat(41),
        ] {
            let bad_manifest = json!({
                "version_code": 20102,
                "version_name": bad_version,
                "size_bytes": fake_apk.len(),
                "sha256": sha,
            })
            .to_string();
            assert!(
                parse_ota_manifest_json(&bad_manifest, "/apk").is_err(),
                "should reject version_name {bad_version:?}"
            );
        }

        // Reject malformed sha256 or signer_sha256
        for bad_sha in ["abc", &"g".repeat(64), &"a".repeat(63), &"a".repeat(65)] {
            let raw_bad_sha = json!({
                "version_code": 20102,
                "version_name": "2.1.2",
                "size_bytes": fake_apk.len(),
                "sha256": bad_sha,
            })
            .to_string();
            assert!(parse_ota_manifest_json(&raw_bad_sha, "/apk").is_err());

            let raw_bad_signer = json!({
                "version_code": 20102,
                "version_name": "2.1.2",
                "size_bytes": fake_apk.len(),
                "sha256": sha,
                "signer_sha256": bad_sha,
            })
            .to_string();
            assert!(parse_ota_manifest_json(&raw_bad_signer, "/apk").is_err());
        }

        let missing_sha = OtaReleaseManifest {
            version_code: 20102,
            version_name: "2.1.2".to_string(),
            size_bytes: fake_apk.len() as u64,
            sha256: String::new(),
            signer_sha256: None,
            manifest_signature: None,
            published_at: None,
            source_commit: None,
            download_path: "/apk".to_string(),
        };
        assert!(verify_client_ota_binary_strict(fake_apk, &missing_sha).is_err());

        let zero_size = OtaReleaseManifest {
            size_bytes: 0,
            sha256: sha.clone(),
            ..missing_sha
        };
        assert!(verify_client_ota_binary_strict(fake_apk, &zero_size).is_err());
        assert!(verify_binary_against_manifest(b"", &parsed).is_err());

        assert_eq!(version_code_from_semver("2.1.2"), 20102);
        assert_eq!(version_code_from_semver("v2.1.2"), 20102);
        assert_eq!(version_code_from_semver("V2.1.2-rc1"), 20102);
    }

    #[test]
    fn windows_ota_manifest_rsa_sha256_signature_verifies_and_rejects_tampering() {
        let payload = b"MZ-verified-ota-upgrade-payload";
        let sha_hex = sha256_hex_lower(payload);
        let test_signer = "11223344556677889900AABBCCDDEEFF11223344556677889900AABBCCDDEEFF";
        let test_mod_b64 = "mnGgRNIXb0YL0jbXEeTtwbDV6cL9Yf30HEMHqP9GNqYluBoMyHiv6Dzwt78E33zt15eWd1GA8CZM5VYQPeT4tkr86XUSyinEvA+OF4fIRVQ73RWtrOa5Ci+Rj2SwLDzGwYK9o5ihIf0qogiTCVtAl8X85o7NoeClUTImYVR8R25QebinBfM7IPSF78xxdTcvIXNGq3AMlwsZyYVx4Y32ExikI0wjUZFVzY9D2OE4v09ojLKyTe9Ur06NfaJmoTwFa4WcGYejk6Ey/LX75skgpg9MZsrAXYAx6TVrCegQohUnFa/Lyaj9EzdyH+7A87XIrpZgcZ147EvxDpGTdvjH9Q==";
        let test_sig_b64 = "FJVvXAMAloAxoTvRUP4v6twYfWEI9EncKFFlI9gCjlRLdq6B2dLUrP8hFucfAUd4r9aZjef5lR+36lJs7LRcjFWrPLHlaL1lpVK5P8+Se63CSdpNce4cWDxxe9q5wuGd9Q2HlBTmBionSHt1j8M/wK9hyug6IgAUpZoY27BxuaX8v3+ikrrUOX6tzjFdlavvVmDS0jXjHQnQtVr4XiQuZvi+Kj9rJEKh4zjJs7NMO370/X1AISyVIlvmH3BWZITTO4CAf6QRglYWkd+IYzvwTSTrHK5CV6/5wpu1wBEmuQ5nWVDGYnWDG8O5j0zwZunXedxyJlq/eJ2xeUXUiWqU4w==";

        let verifier = OtaRsaVerifierKey {
            modulus_b64: test_mod_b64.to_string(),
            expected_signer_sha256: Some(test_signer.to_string()),
        };
        let manifest = parse_ota_manifest_json(
            &json!({
                "version_code": 90909,
                "version_name": "9.9.9",
                "size_bytes": payload.len(),
                "sha256": sha_hex,
                "signer_sha256": test_signer,
                "manifest_signature": test_sig_b64,
                "download_path": "/exe"
            })
            .to_string(),
            "/exe",
        )
        .unwrap();

        verify_ota_manifest_signature("windows-exe", &manifest, &verifier).unwrap();

        // Cross-artifact replay (android-apk vs windows-exe) must fail
        assert!(verify_ota_manifest_signature("android-apk", &manifest, &verifier).is_err());

        // Unsigned manifest must fail
        let mut unsigned = manifest.clone();
        unsigned.manifest_signature = None;
        assert!(verify_ota_manifest_signature("windows-exe", &unsigned, &verifier).is_err());

        // Tampered sha256 or version_code must fail
        let mut tampered_sha = manifest.clone();
        tampered_sha.sha256 = "0".repeat(64);
        assert!(verify_ota_manifest_signature("windows-exe", &tampered_sha, &verifier).is_err());

        // Pinned production key must reject test signer
        assert!(verify_ota_manifest_signature(
            "windows-exe",
            &manifest,
            &OtaRsaVerifierKey::pinned_production()
        )
        .is_err());
    }
}
