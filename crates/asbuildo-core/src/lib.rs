pub mod ai;
pub mod geometry;
#[cfg(feature = "http-client")]
pub mod http_client;
pub mod local_store;
pub mod measure_ids;
pub mod media;
pub mod ota;
pub mod profiles;
pub mod session;
pub mod tuya_ble;

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use thiserror::Error;

pub const APP_NAME: &str = "asbuildo";
pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");
pub const SESSION_SCHEMA_VERSION: u32 = 10;
pub const MAX_WIDE_PHOTOS: usize = 5;
pub const MAX_STEP_ATTACHMENTS: usize = 6;
pub const LOCAL_MEDIA_PREFIX: &str = "asbuildo-media-v1:";
pub const FORBIDDEN_KEYS: [&str; 3] = ["__proto__", "constructor", "prototype"];

#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum DomainError {
    #[error("{message}")]
    Code {
        code: &'static str,
        message: String,
        status: u16,
    },
}

impl DomainError {
    pub fn bad_request(code: &'static str, message: impl Into<String>) -> Self {
        Self::Code {
            code,
            message: message.into(),
            status: 400,
        }
    }

    pub fn conflict(code: &'static str, message: impl Into<String>) -> Self {
        Self::Code {
            code,
            message: message.into(),
            status: 409,
        }
    }

    pub fn upgrade_required(message: impl Into<String>) -> Self {
        Self::Code {
            code: "CLIENT_UPGRADE_REQUIRED",
            message: message.into(),
            status: 409,
        }
    }

    pub fn code(&self) -> &'static str {
        match self {
            Self::Code { code, .. } => code,
        }
    }

    pub fn status(&self) -> u16 {
        match self {
            Self::Code { status, .. } => *status,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HealthPayload {
    pub ok: bool,
    pub app: String,
    pub version: String,
    pub signature: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sync_auth_required: Option<bool>,
}

/// Deterministic SHA-256 base64url signature proving the port belongs to Asbuildo.
pub fn compute_health_signature(app: &str, version: &str) -> String {
    let digest = Sha256::digest(format!("{app}:{version}:health").as_bytes());
    URL_SAFE_NO_PAD.encode(digest)
}

pub fn build_health_payload(version: &str, sync_auth_required: Option<bool>) -> HealthPayload {
    HealthPayload {
        ok: true,
        app: APP_NAME.to_string(),
        version: version.to_string(),
        signature: compute_health_signature(APP_NAME, version),
        sync_auth_required,
    }
}

pub fn validate_health_payload(payload: &Value) -> bool {
    let Some(obj) = payload.as_object() else {
        return false;
    };
    if obj.get("ok").and_then(Value::as_bool) != Some(true) {
        return false;
    }
    if obj.get("app").and_then(Value::as_str) != Some(APP_NAME) {
        return false;
    }
    let Some(version) = obj
        .get("version")
        .and_then(Value::as_str)
        .filter(|v| !v.trim().is_empty())
    else {
        return false;
    };
    let Some(sig) = obj
        .get("signature")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
    else {
        return false;
    };
    sig == compute_health_signature(APP_NAME, version)
}

pub fn is_forbidden_key(key: &str) -> bool {
    FORBIDDEN_KEYS.contains(&key)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn health_signature_roundtrip_and_tamper_detection() {
        let payload = build_health_payload("2.0.0", Some(true));
        let val = serde_json::to_value(&payload).unwrap();
        assert!(validate_health_payload(&val));

        let mut tampered = val.clone();
        tampered["version"] = json!("2.0.1");
        assert!(!validate_health_payload(&tampered));
    }

    #[test]
    fn legacy_1_2_0_signature_matches_node_reference() {
        assert_eq!(
            compute_health_signature("asbuildo", "1.2.0"),
            "ytR49HJM8QZB2ZU_uaBN1ZZcv1XNmxg4xCRc9vMbSdk"
        );
    }
}
