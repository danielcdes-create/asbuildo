//! Persistência local atômica em disco nativo (`AppLocalData`) para Tauri v2 (Windows `.exe` + Android `.apk`).
//! Garante escrita write-temp-fsync-rename sem depender da volatilidade de armazenamento de navegador.

use crate::{
    media::{is_photo_id, raster_dimensions, safe_asset_file_stem},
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
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc, Mutex,
};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use uuid::Uuid;

pub const DEFAULT_VPS_TAILSCALE_URL: &str = "https://seu-servidor.tailnet.ts.net";

fn is_session_kv_key(key: &str) -> bool {
    key.starts_with("asbuildo_sess_") || key == "asbuildo_session_v1"
}

fn is_valid_native_asset_id(asset_id: &str) -> bool {
    is_photo_id(asset_id)
}

/// Valida estritamente a origem base do servidor nativo (`https://<host>[:port]` ou `http://` apenas em loopback exato).
pub fn normalize_allowed_native_server_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Ok(DEFAULT_VPS_TAILSCALE_URL.to_string());
    }
    if trimmed.contains('@')
        || trimmed.contains('?')
        || trimmed.contains('#')
        || trimmed.contains('\\')
        || trimmed.bytes().any(|b| b.is_ascii_whitespace())
    {
        return Err(
            "URL do servidor contém credenciais, query ou caracteres inválidos.".to_string(),
        );
    }
    let (scheme, rest) = if let Some(r) = trimmed.strip_prefix("https://") {
        ("https", r)
    } else if let Some(r) = trimmed.strip_prefix("http://") {
        ("http", r)
    } else {
        return Err(
            "URL do servidor deve usar https:// (Tailscale) ou http://127.0.0.1 em loopback."
                .to_string(),
        );
    };
    if rest.is_empty() || rest.contains('/') {
        return Err("Informe apenas a origem do servidor (sem subcaminho).".to_string());
    }
    let (host, port_opt) = if let Some(after_bracket) = rest.strip_prefix('[') {
        let Some((ipv6_host, tail)) = after_bracket.split_once(']') else {
            return Err("Host IPv6 inválido na URL do servidor.".to_string());
        };
        let port = if let Some(p_str) = tail.strip_prefix(':') {
            let p: u16 = p_str
                .parse()
                .map_err(|_| "Porta inválida na URL do servidor.".to_string())?;
            if p == 0 {
                return Err("Porta inválida na URL do servidor.".to_string());
            }
            Some(p)
        } else if tail.is_empty() {
            None
        } else {
            return Err("Autoridade inválida na URL do servidor.".to_string());
        };
        (format!("[{}]", ipv6_host.to_ascii_lowercase()), port)
    } else if let Some((h, p_str)) = rest.split_once(':') {
        if p_str.contains(':') {
            return Err("Host IPv6 deve estar entre colchetes.".to_string());
        }
        let p: u16 = p_str
            .parse()
            .map_err(|_| "Porta inválida na URL do servidor.".to_string())?;
        if p == 0 {
            return Err("Porta inválida na URL do servidor.".to_string());
        }
        (h.to_ascii_lowercase(), Some(p))
    } else {
        (rest.to_ascii_lowercase(), None)
    };

    if host.is_empty()
        || (!host.starts_with('[')
            && !host
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-')))
    {
        return Err("Hostname inválido na URL do servidor.".to_string());
    }

    if scheme == "http" && !matches!(host.as_str(), "127.0.0.1" | "localhost" | "[::1]") {
        return Err(
            "Conexões HTTP sem TLS são permitidas exclusivamente em loopback (127.0.0.1, localhost ou [::1])."
                .to_string(),
        );
    }

    Ok(match port_opt {
        Some(p) => format!("{scheme}://{host}:{p}"),
        None => format!("{scheme}://{host}"),
    })
}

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
    wipe_generation: Arc<AtomicU64>,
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
            wipe_generation: Arc::new(AtomicU64::new(0)),
        })
    }

    pub fn wipe_generation(&self) -> u64 {
        self.wipe_generation.load(Ordering::SeqCst)
    }

    /// Incrementa imediatamente a geração de limpeza antes de qualquer etapa assíncrona (como desconexão BLE),
    /// invalidando gravações concorrentes que já estavam em voo.
    pub fn begin_wipe(&self) -> u64 {
        self.wipe_generation.fetch_add(1, Ordering::SeqCst) + 1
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
        let mut last_err = None;
        for attempt in 0..4 {
            match fs::rename(&tmp, target) {
                Ok(()) => return Ok(()),
                Err(e) => {
                    last_err = Some(e);
                    if attempt < 3 {
                        std::thread::sleep(Duration::from_millis(15));
                    }
                }
            }
        }
        let _ = fs::remove_file(&tmp);
        Err(format!(
            "Falha ao promover gravação atômica em {}: {}",
            target.display(),
            last_err.map(|e| e.to_string()).unwrap_or_default()
        ))
    }

    fn remove_file_verified(path: &Path) -> Result<(), String> {
        match fs::remove_file(path) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
            Err(e) => {
                return Err(format!(
                    "Falha ao remover arquivo privado {}: {e}",
                    path.display()
                ))
            }
        }
        if path.exists() {
            return Err(format!(
                "Arquivo privado permaneceu no disco após remoção: {}",
                path.display()
            ));
        }
        Ok(())
    }

    fn remove_dir_verified(path: &Path) -> Result<(), String> {
        match fs::remove_dir_all(path) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
            Err(e) => {
                return Err(format!(
                    "Falha ao remover diretório privado {}: {e}",
                    path.display()
                ))
            }
        }
        if path.exists() {
            return Err(format!(
                "Diretório privado permaneceu no disco após remoção: {}",
                path.display()
            ));
        }
        Ok(())
    }

    fn ensure_empty_dir(path: &Path) -> Result<(), String> {
        fs::create_dir_all(path)
            .map_err(|e| format!("Falha ao recriar diretório {}: {e}", path.display()))?;
        let mut iter = fs::read_dir(path)
            .map_err(|e| format!("Falha ao verificar diretório {}: {e}", path.display()))?;
        if iter.next().is_some() {
            return Err(format!(
                "Diretório privado {} ainda contém entradas remanescentes após limpeza.",
                path.display()
            ));
        }
        Ok(())
    }

    fn quarantine_corrupt_kv(&self, kv_file: &Path, raw_bytes: &[u8]) -> Result<PathBuf, String> {
        if let Ok(entries) = fs::read_dir(&self.root) {
            for entry in entries.flatten() {
                let name = entry.file_name();
                if name.to_string_lossy().starts_with("kv_store.json.corrupt.") {
                    if let Ok(existing) = fs::read(entry.path()) {
                        if existing == raw_bytes {
                            return Ok(entry.path());
                        }
                    }
                }
            }
        }
        let ts = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let backup = self
            .root
            .join(format!("kv_store.json.corrupt.{ts}.{}.bak", Uuid::new_v4()));
        fs::copy(kv_file, &backup).map_err(|e| {
            format!(
                "kv_store.json corrompido e falha ao gravar cópia de recuperação em {}: {e}",
                backup.display()
            )
        })?;
        Ok(backup)
    }

    fn read_kv_unlocked(&self) -> Result<BTreeMap<String, String>, String> {
        let kv_file = self.kv_path();
        let raw_bytes = match fs::read(&kv_file) {
            Ok(bytes) => bytes,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(BTreeMap::new()),
            Err(e) => {
                return Err(format!(
                "Falha de E/S ao ler kv_store.json (mutação bloqueada para preservar dados): {e}"
            ))
            }
        };
        let Ok(raw) = std::str::from_utf8(&raw_bytes) else {
            let backup = self.quarantine_corrupt_kv(&kv_file, &raw_bytes)?;
            return Err(format!(
                "kv_store.json contém UTF-8 inválido; cópia preservada em {} e mutações bloqueadas.",
                backup.display()
            ));
        };
        match serde_json::from_str::<BTreeMap<String, String>>(raw) {
            Ok(map) => Ok(map),
            Err(parse_err) => {
                let backup = self.quarantine_corrupt_kv(&kv_file, &raw_bytes)?;
                Err(format!(
                    "kv_store.json corrompido ({parse_err}); cópia de recuperação preservada em {} e mutações bloqueadas.",
                    backup.display()
                ))
            }
        }
    }

    fn write_kv_unlocked(&self, map: &BTreeMap<String, String>) -> Result<(), String> {
        let bytes = serde_json::to_vec_pretty(map)
            .map_err(|e| format!("Falha ao serializar kv_store: {e}"))?;
        Self::atomic_write_bytes(&self.kv_path(), &bytes)
    }

    /// Lê todo o mapa KV persistido no disco nativo para hidratar o shell imediatamente antes do boot.
    pub fn load_all_kv(&self) -> Result<BTreeMap<String, String>, String> {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        self.read_kv_unlocked()
    }

    /// Grava uma chave KV. Para chaves de sessão (`asbuildo_sess_*` / `asbuildo_session_v1*`), valida o JSON e
    /// garante integridade estrutural via `asbuildo_core::session::hydrate_session` sem descartar campos extras da UI.
    pub fn set_kv(&self, key: &str, value: &str) -> Result<(), String> {
        let start_gen = self.wipe_generation.load(Ordering::SeqCst);
        self.set_kv_if_unwiped(key, value, start_gen)
    }

    pub fn set_kv_if_unwiped(
        &self,
        key: &str,
        value: &str,
        expected_generation: u64,
    ) -> Result<(), String> {
        if key.is_empty() || key.len() > 256 {
            return Err("Chave de armazenamento inválida.".to_string());
        }
        if is_session_kv_key(key) {
            let parsed: Value = serde_json::from_str(value)
                .map_err(|e| format!("JSON de sessão inválido recusado pelo asbuildo-core: {e}"))?;
            let cleaned = clean_object_deep(&parsed, 0);
            hydrate_session(&cleaned).map_err(|e| format!("Sessão inválida recusada: {e}"))?;
        }
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        if self.wipe_generation.load(Ordering::SeqCst) != expected_generation {
            return Err(
                "Gravação KV abortada: limpeza de privacidade ocorreu em paralelo.".to_string(),
            );
        }
        let mut map = self.read_kv_unlocked()?;
        map.insert(key.to_string(), value.to_string());
        self.write_kv_unlocked(&map)
    }

    pub fn set_kv_batch(&self, entries: BTreeMap<String, String>) -> Result<(), String> {
        let start_gen = self.wipe_generation.load(Ordering::SeqCst);
        self.set_kv_batch_if_unwiped(entries, start_gen)
    }

    pub fn set_kv_batch_if_unwiped(
        &self,
        entries: BTreeMap<String, String>,
        expected_generation: u64,
    ) -> Result<(), String> {
        let mut validated = Vec::with_capacity(entries.len());
        for (k, v) in entries {
            if k.is_empty() || k.len() > 256 {
                continue;
            }
            if is_session_kv_key(&k) {
                let Ok(parsed) = serde_json::from_str::<Value>(&v) else {
                    continue;
                };
                let cleaned = clean_object_deep(&parsed, 0);
                if hydrate_session(&cleaned).is_err() {
                    continue;
                }
            }
            validated.push((k, v));
        }
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        if self.wipe_generation.load(Ordering::SeqCst) != expected_generation {
            return Err(
                "Gravação em lote KV abortada: limpeza de privacidade ocorreu em paralelo."
                    .to_string(),
            );
        }
        let mut map = self.read_kv_unlocked()?;
        for (k, v) in validated {
            map.insert(k, v);
        }
        self.write_kv_unlocked(&map)
    }

    pub fn remove_kv(&self, key: &str) -> Result<(), String> {
        let start_gen = self.wipe_generation.load(Ordering::SeqCst);
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        if self.wipe_generation.load(Ordering::SeqCst) != start_gen {
            return Err(
                "Remoção KV abortada: limpeza de privacidade ocorreu em paralelo.".to_string(),
            );
        }
        let mut map = self.read_kv_unlocked()?;
        if map.remove(key).is_some() {
            self.write_kv_unlocked(&map)?;
        }
        Ok(())
    }

    /// Limpa apenas o mapa KV (`kv_store.json`), preservando mídias binárias e `native_config.json`.
    pub fn clear_kv_only(&self) -> Result<(), String> {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        self.write_kv_unlocked(&BTreeMap::new())
    }

    /// Limpa apenas mídias de medição e `sync-bases`, preservando `kv_store.json` e `native_config.json`.
    pub fn clear_media_only(&self) -> Result<(), String> {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let assets_dir = self.root.join("measurement-assets");
        let bases_dir = self.root.join("sync-bases");
        Self::remove_dir_verified(&assets_dir)?;
        Self::remove_dir_verified(&bases_dir)?;
        Self::ensure_empty_dir(&assets_dir)?;
        Self::ensure_empty_dir(&bases_dir)?;
        Ok(())
    }

    pub fn clear_all_data(&self) -> Result<(), String> {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        self.wipe_generation.fetch_add(1, Ordering::SeqCst);
        match fs::read_dir(&self.root) {
            Ok(entries) => {
                for entry_res in entries {
                    let entry = entry_res.map_err(|e| {
                        format!(
                            "Falha ao enumerar pasta privada {}: {e}",
                            self.root.display()
                        )
                    })?;
                    let path = entry.path();
                    let ft = entry.file_type().map_err(|e| {
                        format!(
                            "Falha ao inspecionar entrada privada {}: {e}",
                            path.display()
                        )
                    })?;
                    if ft.is_dir() {
                        Self::remove_dir_verified(&path)?;
                    } else {
                        Self::remove_file_verified(&path)?;
                    }
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => {
                return Err(format!(
                    "Falha ao abrir pasta privada {} para limpeza: {e}",
                    self.root.display()
                ))
            }
        }
        Self::remove_file_verified(&self.kv_path())?;
        Self::remove_file_verified(&self.config_path())?;
        let assets_dir = self.root.join("measurement-assets");
        let bases_dir = self.root.join("sync-bases");
        Self::remove_dir_verified(&assets_dir)?;
        Self::remove_dir_verified(&bases_dir)?;
        if self.root.exists() {
            let mut rem = fs::read_dir(&self.root).map_err(|e| {
                format!(
                    "Falha ao confirmar esvaziamento de {}: {e}",
                    self.root.display()
                )
            })?;
            if let Some(leftover) = rem.next() {
                let name = leftover
                    .map(|e| e.path().display().to_string())
                    .unwrap_or_else(|e| e.to_string());
                return Err(format!(
                    "Limpeza total incompleta: dado privado remanescente em {name}"
                ));
            }
        }
        Self::ensure_empty_dir(&assets_dir)?;
        Self::ensure_empty_dir(&bases_dir)?;
        Ok(())
    }

    pub fn load_config(&self) -> NativeClientConfig {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let Ok(raw) = fs::read_to_string(self.config_path()) else {
            return NativeClientConfig::default();
        };
        let mut cfg = serde_json::from_str::<NativeClientConfig>(&raw).unwrap_or_default();
        cfg.server_url = normalize_allowed_native_server_url(&cfg.server_url)
            .unwrap_or_else(|_| DEFAULT_VPS_TAILSCALE_URL.to_string());
        cfg
    }

    pub fn save_config(&self, config: NativeClientConfig) -> Result<NativeClientConfig, String> {
        let start_gen = self.wipe_generation.load(Ordering::SeqCst);
        self.save_config_if_unwiped(config, start_gen)
    }

    pub fn save_config_if_unwiped(
        &self,
        mut config: NativeClientConfig,
        expected_generation: u64,
    ) -> Result<NativeClientConfig, String> {
        config.server_url = normalize_allowed_native_server_url(&config.server_url)?;
        config.sync_token = config.sync_token.trim().to_string();
        config.tuya_credentials = config.tuya_credentials.and_then(TuyaCredentials::normalize);

        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        if self.wipe_generation.load(Ordering::SeqCst) != expected_generation {
            return Err(
                "Gravação de configuração abortada: limpeza de privacidade ocorreu em paralelo."
                    .to_string(),
            );
        }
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
        let start_gen = self.wipe_generation.load(Ordering::SeqCst);
        self.put_media_asset_if_unwiped(session_id, asset_id, mime_type, base64_bytes, start_gen)
    }

    pub fn put_media_asset_if_unwiped(
        &self,
        session_id: &str,
        asset_id: &str,
        mime_type: &str,
        base64_bytes: &str,
        expected_generation: u64,
    ) -> Result<StoredMediaAssetMeta, String> {
        if !is_valid_native_asset_id(asset_id) {
            return Err("ID de asset inválido.".to_string());
        }
        let dir = self.asset_dir(session_id)?;
        let stem = safe_asset_file_stem(asset_id);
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
            "image/gif" => "image/gif",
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

        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        if self.wipe_generation.load(Ordering::SeqCst) != expected_generation {
            return Err(
                "Gravação de mídia abortada: limpeza de privacidade ocorreu em paralelo."
                    .to_string(),
            );
        }
        let bin_path = dir.join(format!("{stem}.bin"));
        let meta_path = dir.join(format!("{stem}.meta.json"));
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
        if !is_valid_native_asset_id(asset_id) {
            return Err("ID de asset inválido.".to_string());
        }
        let dir = self.asset_dir(session_id)?;
        let stem = safe_asset_file_stem(asset_id);
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let bin_path = dir.join(format!("{stem}.bin"));
        let meta_path = dir.join(format!("{stem}.meta.json"));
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
        if !is_valid_native_asset_id(asset_id) {
            return Err("ID de asset inválido.".to_string());
        }
        let dir = self.asset_dir(session_id)?;
        let stem = safe_asset_file_stem(asset_id);
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let _ = fs::remove_file(dir.join(format!("{stem}.bin")));
        let _ = fs::remove_file(dir.join(format!("{stem}.meta.json")));
        Ok(())
    }

    pub fn delete_session_assets(&self, session_id: &str) -> Result<(), String> {
        let dir = self.asset_dir(session_id)?;
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let _ = fs::remove_dir_all(dir);
        Ok(())
    }

    pub fn put_sync_base(
        &self,
        session_id: &str,
        session: &Value,
        server_revision: i64,
    ) -> Result<(), String> {
        let start_gen = self.wipe_generation.load(Ordering::SeqCst);
        self.put_sync_base_if_unwiped(session_id, session, server_revision, start_gen)
    }

    pub fn put_sync_base_if_unwiped(
        &self,
        session_id: &str,
        session: &Value,
        server_revision: i64,
        expected_generation: u64,
    ) -> Result<(), String> {
        let path = self.sync_base_path(session_id)?;
        let payload = json!({
            "sessionId": session_id,
            "session": clean_object_deep(session, 0),
            "serverRevision": server_revision,
        });
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        if self.wipe_generation.load(Ordering::SeqCst) != expected_generation {
            return Err(
                "Gravação de syncBase abortada: limpeza de privacidade ocorreu em paralelo."
                    .to_string(),
            );
        }
        let bytes = serde_json::to_vec(&payload)
            .map_err(|e| format!("Falha ao serializar sync base: {e}"))?;
        Self::atomic_write_bytes(&path, &bytes)
    }

    pub fn get_sync_base(&self, session_id: &str) -> Result<Option<Value>, String> {
        let path = self.sync_base_path(session_id)?;
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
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
                "asbuildo_sess_001",
                r#"{"id":"sess_001","roomName":"Cozinha","measures":{}}"#,
            )
            .unwrap();
        assert!(store.set_kv("asbuildo_session_v1", "{not-json").is_err());

        let all = store.load_all_kv().unwrap();
        assert!(all.contains_key("asbuildo_sess_001"));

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

        // Reject "." and ".." asset IDs
        assert!(store
            .put_media_asset("sess_001", ".", "image/png", png_b64)
            .is_err());
        assert!(store
            .put_media_asset("sess_001", "..", "image/png", png_b64)
            .is_err());

        // Real session key `asbuildo_sess_*`, colon asset IDs, GIF media, URL prefix attacks, and full privacy wipe
        assert!(store.set_kv("asbuildo_sess_bad", "{invalid-json").is_err());
        store
            .set_kv(
                "asbuildo_sess_002",
                r#"{"id":"sess_002","roomName":"Sala","measures":{}}"#,
            )
            .unwrap();

        let gif_b64 = "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
        store
            .put_media_asset("sess_002", "wall_1:photo_01", "image/gif", gif_b64)
            .unwrap();
        assert!(store
            .get_media_asset("sess_002", "wall_1:photo_01")
            .unwrap()
            .is_some());

        // clear_media_only wipes media & sync-bases WITHOUT deleting KV sessions or native_config.json
        store
            .put_sync_base("sess_002", &json!({"id": "sess_002"}), 3)
            .unwrap();
        store
            .save_config(NativeClientConfig {
                server_url: "https://vps.tailnet.ts.net".to_string(),
                sync_token: "0123456789abcdef0123456789abcdef".to_string(),
                tuya_credentials: None,
            })
            .unwrap();
        store.clear_media_only().unwrap();
        assert!(store
            .get_media_asset("sess_002", "wall_1:photo_01")
            .unwrap()
            .is_none());
        assert!(store.get_sync_base("sess_002").unwrap().is_none());
        assert!(store
            .load_all_kv()
            .unwrap()
            .contains_key("asbuildo_sess_002"));
        assert_eq!(
            store.load_config().sync_token,
            "0123456789abcdef0123456789abcdef"
        );

        // clear_kv_only wipes KV WITHOUT deleting media or native_config.json
        store
            .put_media_asset("sess_002", "wall_1:photo_01", "image/gif", gif_b64)
            .unwrap();
        store.clear_kv_only().unwrap();
        assert!(store.load_all_kv().unwrap().is_empty());
        assert!(store
            .get_media_asset("sess_002", "wall_1:photo_01")
            .unwrap()
            .is_some());
        assert_eq!(
            store.load_config().sync_token,
            "0123456789abcdef0123456789abcdef"
        );

        // AUD-11: Corrupt kv_store.json is quarantined into a .corrupt.*.bak file AND blocks blind overwrite
        fs::write(tmp.join("kv_store.json"), b"{corrupt-kv-json").unwrap();
        assert!(store.load_all_kv().is_err());
        assert!(store.set_kv("asbuildo_pref_theme", "dark").is_err());
        let mut batch = BTreeMap::new();
        batch.insert("asbuildo_pref_theme".to_string(), "dark".to_string());
        assert!(store.set_kv_batch(batch).is_err());
        assert!(store.remove_kv("asbuildo_sess_002").is_err());
        // Original corrupt file is preserved untouched!
        assert_eq!(
            fs::read(tmp.join("kv_store.json")).unwrap(),
            b"{corrupt-kv-json"
        );
        let backups: Vec<_> = fs::read_dir(&tmp)
            .unwrap()
            .filter_map(Result::ok)
            .filter(|e| {
                e.file_name()
                    .to_string_lossy()
                    .starts_with("kv_store.json.corrupt.")
            })
            .collect();
        assert_eq!(backups.len(), 1);

        // AUD-11: Non-NotFound read I/O error (e.g. kv_store.json temporarily unreadable / directory collision) blocks mutation
        let io_err_dir = std::env::temp_dir().join(format!("asbuildo-kv-ioerr-{}", Uuid::new_v4()));
        let io_store = NativeLocalStore::new(&io_err_dir).unwrap();
        // Absent kv_store.json initializes empty
        assert!(io_store.load_all_kv().unwrap().is_empty());
        // Make kv_store.json a directory so fs::read fails with non-NotFound I/O error
        fs::create_dir_all(io_err_dir.join("kv_store.json")).unwrap();
        assert!(io_store.load_all_kv().is_err());
        assert!(io_store.set_kv("asbuildo_pref", "1").is_err());
        let _ = fs::remove_dir_all(&io_err_dir);

        assert!(normalize_allowed_native_server_url("http://127.0.0.1.evil.example").is_err());
        assert!(normalize_allowed_native_server_url("http://localhost@evil.example").is_err());
        assert_eq!(
            normalize_allowed_native_server_url("http://127.0.0.1:5173/").unwrap(),
            "http://127.0.0.1:5173"
        );

        store
            .save_config(NativeClientConfig {
                server_url: "https://vps.tailnet.ts.net".to_string(),
                sync_token: "0123456789abcdef0123456789abcdef".to_string(),
                tuya_credentials: Some(TuyaCredentials {
                    uuid: "uuid_1".to_string(),
                    local_key: "1234567890abcdef".to_string(),
                    device_id: "dev_1".to_string(),
                    configured: true,
                    ..Default::default()
                }),
            })
            .unwrap();

        // AUD-08: Simulated removal error causes clear_all_data to fail instead of confirming success
        #[cfg(windows)]
        {
            use std::os::windows::fs::OpenOptionsExt;
            let locked_path = tmp.join("locked_private_secret.json");
            fs::write(&locked_path, b"secret").unwrap();
            let _exclusive_handle = fs::OpenOptions::new()
                .read(true)
                .share_mode(0)
                .open(&locked_path)
                .unwrap();
            assert!(
                store.clear_all_data().is_err(),
                "clear_all_data must propagate removal failure"
            );
        }

        // Once unlocked, clear_all_data removes everything INCLUDING kv_store.json.corrupt.*.bak backups
        let pre_wipe_gen = store.wipe_generation();
        store.clear_all_data().unwrap();
        assert!(store.wipe_generation() > pre_wipe_gen);
        assert!(
            store
                .save_config_if_unwiped(
                    NativeClientConfig {
                        server_url: "https://vps.tailnet.ts.net".to_string(),
                        sync_token: "stale_token_from_inflight_call".to_string(),
                        tuya_credentials: None,
                    },
                    pre_wipe_gen,
                )
                .is_err(),
            "AUDIT-09: stale in-flight save_config_if_unwiped must not resurrect native_config after wipe"
        );
        assert!(
            store
                .set_kv_if_unwiped(
                    "asbuildo_sess_002",
                    r#"{"id":"sess_002","roomName":"Sala","measures":{}}"#,
                    pre_wipe_gen,
                )
                .is_err(),
            "ASB-2026-07: stale in-flight set_kv_if_unwiped must not resurrect KV session after wipe"
        );
        assert!(
            store
                .put_media_asset_if_unwiped("sess_002", "asset_001", "image/png", png_b64, pre_wipe_gen)
                .is_err(),
            "ASB-2026-07: stale in-flight put_media_asset_if_unwiped must not resurrect media after wipe"
        );
        assert!(
            store
                .put_sync_base_if_unwiped("sess_002", &json!({"id": "sess_002"}), 1, pre_wipe_gen)
                .is_err(),
            "ASB-2026-07: stale in-flight put_sync_base_if_unwiped must not resurrect sync base after wipe"
        );
        assert!(store.load_all_kv().unwrap().is_empty());
        let remaining_backups: Vec<_> = fs::read_dir(&tmp)
            .unwrap()
            .filter_map(Result::ok)
            .filter(|e| {
                e.file_name()
                    .to_string_lossy()
                    .starts_with("kv_store.json.corrupt.")
            })
            .collect();
        assert!(
            remaining_backups.is_empty(),
            "AUD-08: corrupt recovery backups must be wiped by clear_all_data"
        );
        assert!(store
            .get_media_asset("sess_002", "wall_1:photo_01")
            .unwrap()
            .is_none());
        let wiped_cfg = store.load_config();
        assert!(wiped_cfg.sync_token.is_empty());
        assert!(wiped_cfg.tuya_credentials.is_none());

        let _ = fs::remove_dir_all(&tmp);
    }
}
