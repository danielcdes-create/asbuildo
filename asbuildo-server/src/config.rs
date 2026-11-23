use asbuildo_core::ai::{get_xai_config, parse_dot_env, XaiConfig};
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::env;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

pub const DEFAULT_SYNC_DIR: &str = ".asbuildo-data";
pub const SYNC_TOKEN_MIN_LENGTH: usize = 16;
pub const MONGO_DB_DEFAULT: &str = "asbuildo";

#[derive(Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TuyaCredentials {
    pub uuid: String,
    #[serde(skip_serializing)]
    pub local_key: String,
    pub device_id: String,
    pub address: String,
    pub category: String,
    pub product_id: String,
    pub configured: bool,
}

impl std::fmt::Debug for TuyaCredentials {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let masked = if self.local_key.is_empty() {
            ""
        } else {
            "[REDACTED]"
        };
        f.debug_struct("TuyaCredentials")
            .field("uuid", &self.uuid)
            .field("local_key", &masked)
            .field("device_id", &self.device_id)
            .field("address", &self.address)
            .field("category", &self.category)
            .field("product_id", &self.product_id)
            .field("configured", &self.configured)
            .finish()
    }
}

#[derive(Clone)]
pub struct AppConfig {
    pub root_dir: PathBuf,
    pub host: String,
    pub port: u16,
    pub lan_mode: bool,
    pub sync_lan_mode: bool,
    pub sync_token: String,
    pub sync_enabled: bool,
    pub sync_dir: PathBuf,
    pub apk_dir: Option<PathBuf>,
    pub tailscale_serve: bool,
    pub mongo_uri: Option<String>,
    pub mongo_direct_uri: Option<String>,
    pub mongo_db: String,
    pub allow_disk_fallback: bool,
    pub xai: XaiConfig,
}

impl std::fmt::Debug for AppConfig {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let masked_token = if self.sync_token.is_empty() {
            ""
        } else {
            "[REDACTED]"
        };
        f.debug_struct("AppConfig")
            .field("root_dir", &self.root_dir)
            .field("host", &self.host)
            .field("port", &self.port)
            .field("lan_mode", &self.lan_mode)
            .field("sync_lan_mode", &self.sync_lan_mode)
            .field("sync_token", &masked_token)
            .field("sync_enabled", &self.sync_enabled)
            .field("sync_dir", &self.sync_dir)
            .field("apk_dir", &self.apk_dir)
            .field("tailscale_serve", &self.tailscale_serve)
            .field("mongo_uri", &self.mongo_uri.as_ref().map(|_| "[REDACTED]"))
            .field(
                "mongo_direct_uri",
                &self.mongo_direct_uri.as_ref().map(|_| "[REDACTED]"),
            )
            .field("mongo_db", &self.mongo_db)
            .field("allow_disk_fallback", &self.allow_disk_fallback)
            .field("xai", &self.xai)
            .finish()
    }
}

pub fn normalize_sync_token(raw: Option<&str>) -> String {
    let trimmed = raw.unwrap_or("").trim();
    if trimmed.len() >= SYNC_TOKEN_MIN_LENGTH {
        trimmed.to_string()
    } else {
        String::new()
    }
}

pub fn resolve_asbuildo_db_name(raw: Option<&str>) -> Result<String, &'static str> {
    static RE: OnceLock<Regex> = OnceLock::new();
    let name = raw
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(MONGO_DB_DEFAULT);
    if name.len() > 63
        || !RE
            .get_or_init(|| Regex::new(r"^asbuildo(?:[_-][a-z0-9][a-z0-9_-]*)?$").unwrap())
            .is_match(name)
    {
        return Err("Database recusado. Use asbuildo ou um ambiente asbuildo_* / asbuildo-*.");
    }
    Ok(name.to_string())
}

/// Relative-safe root discovery: never embeds machine-specific user paths.
pub fn discover_project_root(configured: Option<&str>) -> PathBuf {
    if let Some(raw) = configured.map(str::trim).filter(|s| !s.is_empty()) {
        return PathBuf::from(raw);
    }
    let cwd = env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
    if cwd.join("index.html").is_file() {
        return cwd;
    }
    if let Some(parent) = cwd.parent() {
        if parent.join("index.html").is_file() {
            return parent.to_path_buf();
        }
    }
    cwd
}

pub fn resolve_sync_dir(root_dir: &Path, configured: Option<&str>) -> PathBuf {
    let raw = configured
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(DEFAULT_SYNC_DIR);
    let candidate = PathBuf::from(raw);
    if candidate.is_absolute() {
        candidate
    } else {
        root_dir.join(candidate)
    }
}

pub fn read_tuya_recon_credentials(root_dir: &Path) -> TuyaCredentials {
    let env_path = root_dir.join("tools").join("tuya-recon").join(".env");
    let Ok(text) = std::fs::read_to_string(env_path) else {
        return TuyaCredentials {
            uuid: String::new(),
            local_key: String::new(),
            device_id: String::new(),
            address: String::new(),
            category: String::new(),
            product_id: String::new(),
            configured: false,
        };
    };
    let parsed = parse_dot_env(&text);
    let get = |k: &str| {
        parsed
            .get(k)
            .map(|s| s.trim().to_string())
            .unwrap_or_default()
    };
    let uuid = get("TUYA_UUID");
    let local_key = get("TUYA_LOCAL_KEY");
    let device_id = get("TUYA_DEVICE_ID");
    let configured = !uuid.is_empty() && !local_key.is_empty() && !device_id.is_empty();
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

impl AppConfig {
    pub fn from_env() -> Result<Self, String> {
        let root_dir = discover_project_root(env::var("ASBUILDO_ROOT").ok().as_deref());

        let mut merged_env: HashMap<String, String> = env::vars().collect();
        let skip_dotenv = merged_env
            .get("ASBUILDO_NO_DOTENV")
            .map(|s| s.trim() == "1")
            .unwrap_or(false);
        let mut candidates = Vec::new();
        if let Some(custom_env) = merged_env.get("ASBUILDO_XAI_ENV_FILE").cloned() {
            if !custom_env.trim().is_empty() {
                candidates.push(PathBuf::from(custom_env));
            }
        }
        if !skip_dotenv {
            candidates.push(root_dir.join(".env"));
        }

        for path in candidates {
            if let Ok(text) = std::fs::read_to_string(&path) {
                for (k, v) in parse_dot_env(&text) {
                    merged_env.entry(k).or_insert(v);
                }
            }
        }

        let port = merged_env
            .get("PORT")
            .and_then(|s| s.trim().parse::<u16>().ok())
            .unwrap_or(5173);

        let lan_mode = merged_env
            .get("ASBUILDO_ALLOW_LAN")
            .map(|s| s.trim() == "1")
            .unwrap_or(false);

        let sync_token =
            normalize_sync_token(merged_env.get("ASBUILDO_SYNC_TOKEN").map(String::as_str));
        let sync_enabled = !sync_token.is_empty();
        let sync_lan_mode = lan_mode || sync_enabled;

        let default_host = if sync_lan_mode {
            "0.0.0.0"
        } else {
            "127.0.0.1"
        };
        let host = merged_env
            .get("HOST")
            .map(|s| s.trim())
            .filter(|s| !s.is_empty())
            .unwrap_or(default_host)
            .to_string();

        if !sync_lan_mode && !crate::security::is_loopback_host(&host) {
            return Err(format!(
                "HOST não permitido: {host}. O Asbuildo é local-only; use 127.0.0.1, localhost ou ::1 (ou ative ASBUILDO_ALLOW_LAN=1 / ASBUILDO_SYNC_TOKEN)."
            ));
        }

        let sync_dir = resolve_sync_dir(
            &root_dir,
            merged_env.get("ASBUILDO_SYNC_DIR").map(String::as_str),
        );

        let apk_dir = merged_env
            .get("ASBUILDO_APK_DIR")
            .map(|s| s.trim())
            .filter(|s| !s.is_empty())
            .map(|raw| {
                let candidate = PathBuf::from(raw);
                if candidate.is_absolute() {
                    candidate
                } else {
                    root_dir.join(candidate)
                }
            });

        let tailscale_serve = merged_env
            .get("ASBUILDO_TAILSCALE_SERVE")
            .map(|s| s.trim() != "0")
            .unwrap_or(true);

        let mongo_uri = merged_env
            .get("MONGO_URI")
            .or_else(|| merged_env.get("MONGODB_URI"))
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());

        let mongo_direct_uri = merged_env
            .get("MONGO_DIRECT_URI")
            .or_else(|| merged_env.get("MONGODB_DIRECT_URI"))
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());

        let mongo_db = resolve_asbuildo_db_name(
            merged_env
                .get("MONGO_DB")
                .or_else(|| merged_env.get("MONGODB_DB_NAME"))
                .map(String::as_str),
        )
        .map_err(str::to_string)?;

        let allow_disk_fallback = merged_env
            .get("ASBUILDO_ALLOW_DISK_FALLBACK")
            .map(|s| s.trim() == "1")
            .unwrap_or(false);

        let xai = get_xai_config(&merged_env);

        Ok(Self {
            root_dir,
            host,
            port,
            lan_mode,
            sync_lan_mode,
            sync_token,
            sync_enabled,
            sync_dir,
            apk_dir,
            tailscale_serve,
            mongo_uri,
            mongo_direct_uri,
            mongo_db,
            allow_disk_fallback,
            xai,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn debug_redacts_all_secrets_in_config_xai_and_tuya_credentials() {
        let xai = XaiConfig {
            api_key: Some("xai-super-secret-api-key-999".to_string()),
            base_url: "https://api.x.ai/v1".to_string(),
            chat_model: "grok-4.7".to_string(),
            image_model: "grok-imagine-image-2.0".to_string(),
            configured: true,
            schema_version: 1,
            custom_base_url: false,
            config_warning: None,
        };
        let cfg = AppConfig {
            root_dir: PathBuf::from("."),
            host: "127.0.0.1".to_string(),
            port: 5173,
            lan_mode: false,
            sync_lan_mode: true,
            sync_token: "sync-secret-token-value-123456".to_string(),
            sync_enabled: true,
            sync_dir: PathBuf::from(".asbuildo-data"),
            apk_dir: None,
            tailscale_serve: false,
            mongo_uri: Some(
                "mongodb+srv://admin:ultra_secret_pw@cluster0.exemplo.mongodb.net/".to_string(),
            ),
            mongo_direct_uri: Some("mongodb://admin:ultra_secret_pw@host:27017/".to_string()),
            mongo_db: "asbuildo".to_string(),
            allow_disk_fallback: false,
            xai: xai.clone(),
        };
        let server_tuya = TuyaCredentials {
            uuid: "u1".to_string(),
            local_key: "tuya_secret_local_key".to_string(),
            device_id: "d1".to_string(),
            address: "".to_string(),
            category: "ce".to_string(),
            product_id: "p1".to_string(),
            configured: true,
        };
        let core_tuya = asbuildo_core::tuya_ble::TuyaCredentials {
            uuid: "u1".to_string(),
            local_key: "core_secret_local_key".to_string(),
            device_id: "d1".to_string(),
            address: "".to_string(),
            category: "ce".to_string(),
            product_id: "p1".to_string(),
            configured: true,
        };

        let dbg_cfg = format!("{cfg:?}");
        assert!(dbg_cfg.contains("[REDACTED]"));
        assert!(!dbg_cfg.contains("xai-super-secret-api-key-999"));
        assert!(!dbg_cfg.contains("sync-secret-token-value-123456"));
        assert!(!dbg_cfg.contains("ultra_secret_pw"));

        let json_xai = serde_json::to_string(&xai).unwrap();
        assert!(!json_xai.contains("xai-super-secret-api-key-999"));

        assert!(!format!("{server_tuya:?}").contains("tuya_secret_local_key"));
        assert!(!format!("{core_tuya:?}").contains("core_secret_local_key"));
    }

    #[test]
    fn db_name_rejects_foreign_databases_and_accepts_asbuildo_family() {
        assert_eq!(resolve_asbuildo_db_name(None).unwrap(), "asbuildo");
        assert_eq!(
            resolve_asbuildo_db_name(Some("asbuildo_test")).unwrap(),
            "asbuildo_test"
        );
        assert_eq!(
            resolve_asbuildo_db_name(Some("asbuildo-staging")).unwrap(),
            "asbuildo-staging"
        );
        assert!(resolve_asbuildo_db_name(Some("aic_cruzeiro")).is_err());
        assert!(resolve_asbuildo_db_name(Some("spam_shield_db")).is_err());
        assert!(resolve_asbuildo_db_name(Some("financas")).is_err());
    }

    #[test]
    fn sync_dir_resolution_never_embeds_machine_home() {
        let rel = resolve_sync_dir(Path::new("."), None);
        let rendered = rel.display().to_string();
        assert!(rel.is_relative());
        assert!(!rendered.contains("AppData"));
        assert!(!rendered.contains("C:\\Users"));
    }

    #[test]
    fn read_tuya_recon_credentials_parses_valid_env_and_handles_missing_file() {
        let tmp = std::env::temp_dir().join(format!("asbuildo-cfg-{}", uuid::Uuid::new_v4()));
        let missing = read_tuya_recon_credentials(&tmp);
        assert!(!missing.configured);

        let recon_dir = tmp.join("tools").join("tuya-recon");
        std::fs::create_dir_all(&recon_dir).unwrap();
        std::fs::write(
            recon_dir.join(".env"),
            "TUYA_UUID=\"uuid_test_01\"\nTUYA_LOCAL_KEY='0123456789abcdef'\nTUYA_DEVICE_ID=dev_test_01\nTUYA_ADDRESS=DC:23:4D:AA:BB:CC\n",
        )
        .unwrap();
        let loaded = read_tuya_recon_credentials(&tmp);
        assert!(loaded.configured);
        assert_eq!(loaded.uuid, "uuid_test_01");
        assert_eq!(loaded.local_key, "0123456789abcdef");
        assert_eq!(loaded.device_id, "dev_test_01");
        let _ = std::fs::remove_dir_all(&tmp);
    }
}
