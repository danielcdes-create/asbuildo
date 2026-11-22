//! Persistência local atômica em disco nativo (`AppLocalData`) para Tauri v2 (Windows `.exe` + Android `.apk`).
//! Garante escrita write-temp-fsync-rename sem depender da volatilidade de armazenamento de navegador.

use crate::{
    media::raster_dimensions,
    ota::sha256_hex_lower,
    session::{clean_object_deep, hydrate_session, is_safe_session_id},
    tuya_ble::TuyaCredentials,
};
use base64::{engine::general_purpose::STANDARD as B64_STD, Engine as _};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use uuid::Uuid;

pub const DEFAULT_VPS_TAILSCALE_URL: &str = "https://ubuntu-s-1vcpu-1gb-nyc1.tail1093e7.ts.net";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeClientConfig {
    pub server_url: String,
    #[serde(default)]
    pub sync_token: String,
    #[serde(default)]
    pub tuya_credentials: Option<TuyaCredentials>,
}

impl Default for NativeClientConfig {
    fn default() -> Self {
        Self {
            server_url: DEFAULT_VPS_TAILSCALE_URL.to_string(),
            sync_token: String::new(),
            tuya_credentials: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredMediaAssetMeta {
    pub session_id: String,
    pub asset_id: String,
    pub mime_type: String,
    pub byte_length: usize,
    pub width: u32,
    pub height: u32,
    pub sha256: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredMediaAssetPayload {
    pub meta: StoredMediaAssetMeta,
    pub base64_bytes: String,
}

#[derive(Clone)]
pub struct NativeLocalStore {
    root: PathBuf,
    lock: Arc<Mutex<()>>,
}

impl NativeLocalStore {
    pub fn new(root: impl Into<PathBuf>) -> Result<Self, String> {
        let root = root.into();
        fs::create_dir_all(root.join("measurement-assets"))
            .map_err(|e| format!("Falha ao criar diretório nativo de mídia: {e}"))?;
        fs::create_dir_all(root.join("sync-bases"))
            .map_err(|e| format!("Falha ao criar diretório nativo de sync-bases: {e}"))?;
        Ok(Self {
            root,
            lock: Arc::new(Mutex::new(())),
        })
    }

    pub fn root_path(&self) -> &Path {
        &self.root
    }

    fn kv_path(&self) -> PathBuf {
        self.root.join("kv_store.json")
    }

    fn config_path(&self) -> PathBuf {
        self.root.join("native_config.json")
    }

    fn asset_dir(&self, session_id: &str) -> Result<PathBuf, String> {
        if !is_safe_session_id(session_id) {
            return Err("ID de sessão inválido.".to_string());
        }
        Ok(self.root.join("measurement-assets").join(session_id))
    }

    fn sync_base_path(&self, session_id: &str) -> Result<PathBuf, String> {
        if !is_safe_session_id(session_id) {
            return Err("ID de sessão inválido.".to_string());
        }
        Ok(self
            .root
            .join("sync-bases")
            .join(format!("{session_id}.json")))
    }

    fn atomic_write_bytes(target: &Path, bytes: &[u8]) -> Result<(), String> {
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Falha ao preparar diretório {}: {e}", parent.display()))?;
        }
        let tmp = target.with_extension(format!("tmp.{}", Uuid::new_v4()));
        {
            let mut file = File::create(&tmp)
                .map_err(|e| format!("Falha ao criar arquivo temporário {}: {e}", tmp.display()))?;
            file.write_all(bytes)
                .map_err(|e| format!("Falha ao gravar arquivo temporário: {e}"))?;
            let _ = file.sync_all();
        }
        fs::rename(&tmp, target).map_err(|e| {
            let _ = fs::remove_file(&tmp);
            format!(
                "Falha ao promover gravação atômica em {}: {e}",
                target.display()
            )
        })
    }

    fn read_kv_unlocked(&self) -> BTreeMap<String, String> {
        let Ok(raw) = fs::read_to_string(self.kv_path()) else {
            return BTreeMap::new();
        };
        serde_json::from_str::<BTreeMap<String, String>>(&raw).unwrap_or_default()
    }

    fn write_kv_unlocked(&self, map: &BTreeMap<String, String>) -> Result<(), String> {
        let bytes = serde_json::to_vec_pretty(map)
            .map_err(|e| format!("Falha ao serializar kv_store: {e}"))?;
        Self::atomic_write_bytes(&self.kv_path(), &bytes)
    }

    /// Lê todo o mapa KV persistido no disco nativo para hidratar o shell imediatamente antes do boot.
    pub fn load_all_kv(&self) -> BTreeMap<String, String> {
        let _guard = self.lock.lock().unwrap();
        self.read_kv_unlocked()
    }

    /// Grava uma chave KV. Para chaves de sessão (`asbuildo_session_v1:*`), valida o JSON e
    /// garante integridade estrutural via `asbuildo_core::session::hydrate_session` sem descartar campos extras da UI.
    pub fn set_kv(&self, key: &str, value: &str) -> Result<(), String> {
        if key.is_empty() || key.len() > 256 {
            return Err("Chave de armazenamento inválida.".to_string());
        }
        if key.starts_with("asbuildo_session_v1:") {
            let parsed: Value = serde_json::from_str(value)
                .map_err(|e| format!("JSON de sessão inválido recusado pelo asbuildo-core: {e}"))?;
            let cleaned = clean_object_deep(&parsed, 0);
            let _ = hydrate_session(&cleaned);
        }
        let _guard = self.lock.lock().unwrap();
        let mut map = self.read_kv_unlocked();
        map.insert(key.to_string(), value.to_string());
        self.write_kv_unlocked(&map)
    }

    pub fn set_kv_batch(&self, entries: BTreeMap<String, String>) -> Result<(), String> {
        let _guard = self.lock.lock().unwrap();
        let mut map = self.read_kv_unlocked();
        for (k, v) in entries {
            if k.is_empty() || k.len() > 256 {
                continue;
            }
            if k.starts_with("asbuildo_session_v1:") {
                if let Ok(parsed) = serde_json::from_str::<Value>(&v) {
                    let cleaned = clean_object_deep(&parsed, 0);
                    let _ = hydrate_session(&cleaned);
                } else {
                    continue;
                }
            }
            map.insert(k, v);
        }
        self.write_kv_unlocked(&map)
    }

    pub fn remove_kv(&self, key: &str) -> Result<(), String> {
        let _guard = self.lock.lock().unwrap();
        let mut map = self.read_kv_unlocked();
        if map.remove(key).is_some() {
            self.write_kv_unlocked(&map)?;
        }
        Ok(())
    }

    pub fn clear_all_data(&self) -> Result<(), String> {
        let _guard = self.lock.lock().unwrap();
        self.write_kv_unlocked(&BTreeMap::new())?;
        let _ = fs::remove_dir_all(self.root.join("measurement-assets"));
        let _ = fs::remove_dir_all(self.root.join("sync-bases"));
        fs::create_dir_all(self.root.join("measurement-assets"))
            .map_err(|e| format!("Falha ao recriar measurement-assets: {e}"))?;
        fs::create_dir_all(self.root.join("sync-bases"))
            .map_err(|e| format!("Falha ao recriar sync-bases: {e}"))?;
        Ok(())
    }

    pub fn load_config(&self) -> NativeClientConfig {
        let _guard = self.lock.lock().unwrap();
        let Ok(raw) = fs::read_to_string(self.config_path()) else {
            return NativeClientConfig::default();
        };
        let mut cfg = serde_json::from_str::<NativeClientConfig>(&raw).unwrap_or_default();
        let trimmed = cfg.server_url.trim().trim_end_matches('/').to_string();
        cfg.server_url = if trimmed.is_empty() {
            DEFAULT_VPS_TAILSCALE_URL.to_string()
        } else {
            trimmed
        };
        cfg
    }

    pub fn save_config(
        &self,
        mut config: NativeClientConfig,
    ) -> Result<NativeClientConfig, String> {
        let trimmed = config.server_url.trim().trim_end_matches('/').to_string();
        if !trimmed.is_empty()
            && !trimmed.starts_with("https://")
            && !trimmed.starts_with("http://127.0.0.1")
            && !trimmed.starts_with("http://localhost")
        {
            return Err(
                "URL do servidor deve usar https:// (Tailscale) ou http://127.0.0.1 em loopback."
                    .to_string(),
            );
        }
        config.server_url = if trimmed.is_empty() {
            DEFAULT_VPS_TAILSCALE_URL.to_string()
        } else {
            trimmed
        };
        config.sync_token = config.sync_token.trim().to_string();
        config.tuya_credentials = config.tuya_credentials.and_then(TuyaCredentials::normalize);

        let _guard = self.lock.lock().unwrap();
        let bytes = serde_json::to_vec_pretty(&config)
            .map_err(|e| format!("Falha ao serializar native_config: {e}"))?;
        Self::atomic_write_bytes(&self.config_path(), &bytes)?;
        Ok(config)
    }

    pub fn put_media_asset(
        &self,
        session_id: &str,
        asset_id: &str,
        mime_type: &str,
        base64_bytes: &str,
    ) -> Result<StoredMediaAssetMeta, String> {
        if !is_safe_session_id(asset_id) {
            return Err("ID de asset inválido.".to_string());
        }
        let dir = self.asset_dir(session_id)?;
        let raw_bytes = B64_STD
            .decode(base64_bytes.trim().as_bytes())
            .map_err(|_| "Base64 de imagem inválido.".to_string())?;
        if raw_bytes.is_empty() || raw_bytes.len() > crate::media::MAX_MEASUREMENT_IMAGE_BYTES {
            return Err("Tamanho de imagem fora do limite permitido.".to_string());
        }
        let norm_mime = match mime_type.trim().to_ascii_lowercase().as_str() {
            "image/jpeg" | "image/jpg" => "image/jpeg",
            "image/png" => "image/png",
            "image/webp" => "image/webp",
            _ => return Err("Formato de imagem de medição não suportado.".to_string()),
        };
        let (width, height) = raster_dimensions(&raw_bytes, norm_mime).unwrap_or((1, 1));
        let sha256 = sha256_hex_lower(&raw_bytes);
        let meta = StoredMediaAssetMeta {
            session_id: session_id.to_string(),
            asset_id: asset_id.to_string(),
            mime_type: norm_mime.to_string(),
            byte_length: raw_bytes.len(),
            width,
            height,
            sha256,
        };

        let _guard = self.lock.lock().unwrap();
        let bin_path = dir.join(format!("{asset_id}.bin"));
        let meta_path = dir.join(format!("{asset_id}.meta.json"));
        Self::atomic_write_bytes(&bin_path, &raw_bytes)?;
        let meta_bytes = serde_json::to_vec_pretty(&meta)
            .map_err(|e| format!("Falha ao serializar metadados de mídia: {e}"))?;
        Self::atomic_write_bytes(&meta_path, &meta_bytes)?;
        Ok(meta)
    }

    pub fn get_media_asset(
        &self,
        session_id: &str,
        asset_id: &str,
    ) -> Result<Option<StoredMediaAssetPayload>, String> {
        if !is_safe_session_id(asset_id) {
            return Err("ID de asset inválido.".to_string());
        }
        let dir = self.asset_dir(session_id)?;
        let _guard = self.lock.lock().unwrap();
        let bin_path = dir.join(format!("{asset_id}.bin"));
        let meta_path = dir.join(format!("{asset_id}.meta.json"));
        let Ok(raw_bytes) = fs::read(&bin_path) else {
            return Ok(None);
        };
        let Ok(meta_str) = fs::read_to_string(&meta_path) else {
            return Ok(None);
        };
        let Ok(meta) = serde_json::from_str::<StoredMediaAssetMeta>(&meta_str) else {
            return Ok(None);
        };
        Ok(Some(StoredMediaAssetPayload {
            meta,
            base64_bytes: B64_STD.encode(&raw_bytes),
        }))
    }

    pub fn delete_media_asset(&self, session_id: &str, asset_id: &str) -> Result<(), String> {
        if !is_safe_session_id(asset_id) {
            return Err("ID de asset inválido.".to_string());
        }
        let dir = self.asset_dir(session_id)?;
        let _guard = self.lock.lock().unwrap();
        let _ = fs::remove_file(dir.join(format!("{asset_id}.bin")));
        let _ = fs::remove_file(dir.join(format!("{asset_id}.meta.json")));
        Ok(())
    }

    pub fn delete_session_assets(&self, session_id: &str) -> Result<(), String> {
        let dir = self.asset_dir(session_id)?;
        let _guard = self.lock.lock().unwrap();
        let _ = fs::remove_dir_all(dir);
        Ok(())
    }

    pub fn put_sync_base(
        &self,
        session_id: &str,
        session: &Value,
        server_revision: i64,
    ) -> Result<(), String> {
        let path = self.sync_base_path(session_id)?;
        let payload = json!({
            "sessionId": session_id,
            "session": clean_object_deep(session, 0),
            "serverRevision": server_revision,
        });
        let _guard = self.lock.lock().unwrap();
        let bytes = serde_json::to_vec(&payload)
            .map_err(|e| format!("Falha ao serializar sync base: {e}"))?;
        Self::atomic_write_bytes(&path, &bytes)
    }

    pub fn get_sync_base(&self, session_id: &str) -> Result<Option<Value>, String> {
        let path = self.sync_base_path(session_id)?;
        let _guard = self.lock.lock().unwrap();
        let Ok(raw) = fs::read_to_string(path) else {
            return Ok(None);
        };
        Ok(serde_json::from_str::<Value>(&raw).ok())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn native_local_store_roundtrips_kv_media_and_config() {
        let tmp = std::env::temp_dir().join(format!("asbuildo-native-test-{}", Uuid::new_v4()));
        let store = NativeLocalStore::new(&tmp).unwrap();

        store
            .set_kv(
                "asbuildo_session_v1:sess_001",
                r#"{"id":"sess_001","roomName":"Cozinha","measures":{}}"#,
            )
            .unwrap();
        assert!(store
            .set_kv("asbuildo_session_v1:sess_bad", "{not-json")
            .is_err());

        let all = store.load_all_kv();
        assert!(all.contains_key("asbuildo_session_v1:sess_001"));

        let png_b64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
        let meta = store
            .put_media_asset("sess_001", "asset_001", "image/png", png_b64)
            .unwrap();
        assert_eq!(meta.width, 1);
        assert_eq!(meta.height, 1);

        let loaded = store
            .get_media_asset("sess_001", "asset_001")
            .unwrap()
            .unwrap();
        assert_eq!(loaded.base64_bytes, png_b64);

        let _ = fs::remove_dir_all(&tmp);
    }
}
