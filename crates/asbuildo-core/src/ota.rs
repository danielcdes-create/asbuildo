//! Contrato de distribuição OTA verificada por SHA-256 (Android `.apk` e Windows `.exe`).
//! Compatível simultaneamente com os esquemas OTA do SpamShield BR e do Financial Twin.

use crate::APP_NAME;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct OtaReleaseManifest {
    pub version_code: i64,
    pub version_name: String,
    pub size_bytes: u64,
    pub sha256: String,
    #[serde(default)]
    pub signer_sha256: Option<String>,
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
        if let Some(pub_at) = &manifest.published_at {
            obj.insert("published_at".to_string(), json!(pub_at));
        }
        if let Some(commit) = &manifest.source_commit {
            obj.insert("source_commit".to_string(), json!(commit));
        }
    }
    map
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
}
