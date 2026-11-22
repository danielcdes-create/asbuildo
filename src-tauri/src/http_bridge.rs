use asbuildo_core::{
    local_store::NativeLocalStore,
    ota::{parse_ota_manifest_json, verify_binary_against_manifest, version_code_from_semver},
    tuya_ble::{parse_tuya_credentials_env, TuyaCredentials},
    validate_health_payload, APP_VERSION,
};
use base64::{engine::general_purpose::STANDARD as B64_STD, Engine as _};
use reqwest::{Method, Url};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;
use uuid::Uuid;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeHttpRequest {
    pub url: String,
    #[serde(default = "default_method")]
    pub method: String,
    #[serde(default)]
    pub headers: BTreeMap<String, String>,
    #[serde(default)]
    pub body_base64: Option<String>,
    #[serde(default = "default_timeout_ms")]
    pub timeout_ms: u64,
}

fn default_method() -> String {
    "GET".to_string()
}

fn default_timeout_ms() -> u64 {
    30_000
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeHttpResponse {
    pub status: u16,
    pub ok: bool,
    pub headers: BTreeMap<String, String>,
    pub body_base64: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OtaCheckResult {
    pub ok: bool,
    pub available: bool,
    pub update_available: bool,
    pub current_version_name: String,
    pub current_version_code: i64,
    pub remote_version_name: Option<String>,
    pub remote_version_code: Option<i64>,
    pub size_bytes: Option<u64>,
    pub sha256: Option<String>,
    pub signer_sha256: Option<String>,
    pub published_at: Option<String>,
    pub server_url: String,
    pub error: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OtaStagedApk {
    pub file_name: String,
    pub full_path: String,
    pub version_name: String,
    pub version_code: i64,
    pub size_bytes: u64,
    pub sha256: String,
}

#[derive(Clone)]
pub struct NativeHttpBridge {
    client: reqwest::Client,
    store: Arc<NativeLocalStore>,
}

impl NativeHttpBridge {
    pub fn new(store: Arc<NativeLocalStore>) -> Result<Self, String> {
        let client = reqwest::Client::builder()
            .cookie_store(true)
            .user_agent(format!("Asbuildo-Native/{APP_VERSION} (Tauri-v2; Rust)"))
            .connect_timeout(Duration::from_secs(12))
            .build()
            .map_err(|e| format!("Falha ao inicializar cliente HTTPS Rust: {e}"))?;
        Ok(Self { client, store })
    }

    pub fn resolve_url(&self, raw_url: &str) -> Result<(Url, String), String> {
        let cfg = self.store.load_config();
        let base = cfg.server_url.trim_end_matches('/').to_string();
        let trimmed = raw_url.trim();
        let full = if trimmed.starts_with("https://")
            || trimmed.starts_with("http://127.0.0.1")
            || trimmed.starts_with("http://localhost")
        {
            trimmed.to_string()
        } else if trimmed.starts_with('/') {
            format!("{base}{trimmed}")
        } else {
            format!("{base}/{trimmed}")
        };
        let parsed = Url::parse(&full).map_err(|e| format!("URL inválida ({full}): {e}"))?;
        Ok((parsed, cfg.sync_token))
    }

    pub async fn execute(&self, req: NativeHttpRequest) -> Result<NativeHttpResponse, String> {
        let (url, configured_token) = self.resolve_url(&req.url)?;
        let method = Method::from_bytes(req.method.trim().to_ascii_uppercase().as_bytes())
            .map_err(|_| format!("Método HTTP inválido: {}", req.method))?;

        let timeout = Duration::from_millis(req.timeout_ms.clamp(1_000, 300_000));
        let mut builder = self.client.request(method, url.clone()).timeout(timeout);

        let mut has_sync_token_hdr = false;
        for (k, v) in &req.headers {
            let lower = k.to_ascii_lowercase();
            // Nunca encaminha cabeçalhos de CORS de WebView para preservar autenticação nativa no servidor Rust
            if matches!(
                lower.as_str(),
                "origin"
                    | "referer"
                    | "host"
                    | "sec-fetch-site"
                    | "sec-fetch-mode"
                    | "sec-fetch-dest"
            ) {
                continue;
            }
            if lower == "x-asbuildo-sync-token" || lower == "authorization" {
                has_sync_token_hdr = true;
            }
            builder = builder.header(k.as_str(), v.as_str());
        }

        if !has_sync_token_hdr && !configured_token.is_empty() {
            builder = builder
                .header("X-Asbuildo-Sync-Token", &configured_token)
                .header("Authorization", format!("Bearer {configured_token}"));
        }

        if let Some(b64) = req.body_base64 {
            if !b64.is_empty() {
                let raw = B64_STD
                    .decode(b64.as_bytes())
                    .map_err(|_| "Corpo base64 inválido na ponte HTTP nativa.".to_string())?;
                builder = builder.body(raw);
            }
        }

        let resp = builder.send().await.map_err(|e| {
            format!(
                "Falha de conexão com o servidor Asbuildo ({}): {e}",
                url.host_str().unwrap_or("VPS")
            )
        })?;

        let status = resp.status().as_u16();
        let ok = resp.status().is_success();
        let mut out_headers = BTreeMap::new();
        for (name, val) in resp.headers() {
            if let Ok(s) = val.to_str() {
                out_headers.insert(name.as_str().to_ascii_lowercase(), s.to_string());
            }
        }

        let bytes = resp
            .bytes()
            .await
            .map_err(|e| format!("Falha ao ler resposta HTTP: {e}"))?;

        if ok && url.path() == "/api/health" {
            if let Ok(val) = serde_json::from_slice::<Value>(&bytes) {
                if !validate_health_payload(&val) {
                    return Err("Assinatura criptográfica /api/health inválida: o servidor remoto não é o Asbuildo autêntico.".to_string());
                }
            }
        }

        Ok(NativeHttpResponse {
            status,
            ok,
            headers: out_headers,
            body_base64: B64_STD.encode(&bytes),
        })
    }

    /// Resolve credenciais Tuya BLE da trena D9 Pro:
    /// 1) Configuração nativa persistida (`AppLocalData`)
    /// 2) `.env` local em `tools/tuya-recon/.env` (quando executado na estação Windows `gbp360`)
    /// 3) Rota autenticada Tailscale/Token `GET /api/sync/tuya-ble-credentials` na VPS (persiste localmente após sucesso)
    pub async fn resolve_tuya_credentials(&self) -> Option<TuyaCredentials> {
        let mut cfg = self.store.load_config();
        if let Some(saved) = cfg
            .tuya_credentials
            .clone()
            .and_then(TuyaCredentials::normalize)
        {
            return Some(saved);
        }

        for candidate in candidate_local_tuya_env_paths() {
            if let Ok(raw) = fs::read_to_string(&candidate) {
                let parsed = parse_tuya_credentials_env(&raw);
                if let Some(valid) = parsed.normalize() {
                    cfg.tuya_credentials = Some(valid.clone());
                    let _ = self.store.save_config(cfg);
                    return Some(valid);
                }
            }
        }

        for endpoint in [
            "/api/sync/tuya-ble-credentials",
            "/api/tuya-ble/credentials",
        ] {
            let Ok((url, token)) = self.resolve_url(endpoint) else {
                continue;
            };
            let mut req = self.client.get(url).timeout(Duration::from_secs(6));
            if !token.is_empty() {
                req = req
                    .header("X-Asbuildo-Sync-Token", &token)
                    .header("Authorization", format!("Bearer {token}"));
            }
            let Ok(resp) = req.send().await else {
                continue;
            };
            if !resp.status().is_success() {
                continue;
            }
            if let Ok(creds) = resp.json::<TuyaCredentials>().await {
                if let Some(valid) = creds.normalize() {
                    cfg.tuya_credentials = Some(valid.clone());
                    let _ = self.store.save_config(cfg);
                    return Some(valid);
                }
            }
        }

        None
    }

    pub async fn check_ota_update(&self) -> OtaCheckResult {
        let cfg = self.store.load_config();
        let current_code = version_code_from_semver(APP_VERSION);
        let (url, token) = match self.resolve_url("/api/apk/info") {
            Ok(v) => v,
            Err(e) => {
                return OtaCheckResult {
                    ok: false,
                    available: false,
                    update_available: false,
                    current_version_name: APP_VERSION.to_string(),
                    current_version_code: current_code,
                    remote_version_name: None,
                    remote_version_code: None,
                    size_bytes: None,
                    sha256: None,
                    signer_sha256: None,
                    published_at: None,
                    server_url: cfg.server_url,
                    error: Some(e),
                };
            }
        };

        let mut req = self.client.get(url).timeout(Duration::from_secs(15));
        if !token.is_empty() {
            req = req
                .header("X-Asbuildo-Sync-Token", &token)
                .header("Authorization", format!("Bearer {token}"));
        }

        let resp = match req.send().await {
            Ok(r) => r,
            Err(e) => {
                return OtaCheckResult {
                    ok: false,
                    available: false,
                    update_available: false,
                    current_version_name: APP_VERSION.to_string(),
                    current_version_code: current_code,
                    remote_version_name: None,
                    remote_version_code: None,
                    size_bytes: None,
                    sha256: None,
                    signer_sha256: None,
                    published_at: None,
                    server_url: cfg.server_url,
                    error: Some(format!("Servidor OTA inacessível via Tailscale: {e}")),
                };
            }
        };

        if resp.status().as_u16() == 404 {
            return OtaCheckResult {
                ok: true,
                available: false,
                update_available: false,
                current_version_name: APP_VERSION.to_string(),
                current_version_code: current_code,
                remote_version_name: None,
                remote_version_code: None,
                size_bytes: None,
                sha256: None,
                signer_sha256: None,
                published_at: None,
                server_url: cfg.server_url,
                error: None,
            };
        }

        let text = match resp.text().await {
            Ok(t) => t,
            Err(e) => {
                return OtaCheckResult {
                    ok: false,
                    available: false,
                    update_available: false,
                    current_version_name: APP_VERSION.to_string(),
                    current_version_code: current_code,
                    remote_version_name: None,
                    remote_version_code: None,
                    size_bytes: None,
                    sha256: None,
                    signer_sha256: None,
                    published_at: None,
                    server_url: cfg.server_url,
                    error: Some(format!("Resposta OTA inválida: {e}")),
                };
            }
        };

        match parse_ota_manifest_json(&text, "/apk") {
            Ok(manifest) => OtaCheckResult {
                ok: true,
                available: true,
                update_available: manifest.version_code > current_code,
                current_version_name: APP_VERSION.to_string(),
                current_version_code: current_code,
                remote_version_name: Some(manifest.version_name),
                remote_version_code: Some(manifest.version_code),
                size_bytes: Some(manifest.size_bytes),
                sha256: Some(manifest.sha256),
                signer_sha256: manifest.signer_sha256,
                published_at: manifest.published_at,
                server_url: cfg.server_url,
                error: None,
            },
            Err(e) => OtaCheckResult {
                ok: false,
                available: false,
                update_available: false,
                current_version_name: APP_VERSION.to_string(),
                current_version_code: current_code,
                remote_version_name: None,
                remote_version_code: None,
                size_bytes: None,
                sha256: None,
                signer_sha256: None,
                published_at: None,
                server_url: cfg.server_url,
                error: Some(e),
            },
        }
    }

    pub async fn download_verified_ota_apk(
        &self,
        cache_dir: &Path,
    ) -> Result<OtaStagedApk, String> {
        let (info_url, token) = self.resolve_url("/api/apk/info")?;
        let mut info_req = self.client.get(info_url).timeout(Duration::from_secs(15));
        if !token.is_empty() {
            info_req = info_req
                .header("X-Asbuildo-Sync-Token", &token)
                .header("Authorization", format!("Bearer {token}"));
        }
        let info_resp = info_req
            .send()
            .await
            .map_err(|e| format!("Falha ao consultar manifesto OTA: {e}"))?;
        if !info_resp.status().is_success() {
            return Err(format!(
                "Manifesto OTA indisponível (HTTP {}).",
                info_resp.status().as_u16()
            ));
        }
        let info_text = info_resp
            .text()
            .await
            .map_err(|e| format!("Falha ao ler manifesto OTA: {e}"))?;
        let manifest = parse_ota_manifest_json(&info_text, "/apk")?;

        let (dl_url, _) = self.resolve_url(&manifest.download_path)?;
        let mut dl_req = self.client.get(dl_url).timeout(Duration::from_secs(180));
        if !token.is_empty() {
            dl_req = dl_req
                .header("X-Asbuildo-Sync-Token", &token)
                .header("Authorization", format!("Bearer {token}"));
        }
        let dl_resp = dl_req
            .send()
            .await
            .map_err(|e| format!("Falha ao baixar pacote APK OTA: {e}"))?;
        if !dl_resp.status().is_success() {
            return Err(format!(
                "Download do APK falhou (HTTP {}).",
                dl_resp.status().as_u16()
            ));
        }
        let apk_bytes = dl_resp
            .bytes()
            .await
            .map_err(|e| format!("Download do APK interrompido: {e}"))?;

        let verified = verify_binary_against_manifest(&apk_bytes, &manifest)?;

        let ota_dir = cache_dir.join("ota");
        fs::create_dir_all(&ota_dir).map_err(|e| format!("Falha ao preparar cache OTA: {e}"))?;
        let file_name = format!("asbuildo-{}.apk", verified.version_name);
        let target = ota_dir.join(&file_name);
        let tmp = ota_dir.join(format!("{file_name}.{}.tmp", Uuid::new_v4()));
        {
            let mut f =
                File::create(&tmp).map_err(|e| format!("Falha ao gravar APK temporário: {e}"))?;
            f.write_all(&apk_bytes)
                .map_err(|e| format!("Falha ao escrever bytes do APK: {e}"))?;
            let _ = f.sync_all();
        }
        fs::rename(&tmp, &target).map_err(|e| {
            let _ = fs::remove_file(&tmp);
            format!("Falha ao finalizar arquivo APK verificado: {e}")
        })?;

        Ok(OtaStagedApk {
            file_name,
            full_path: target.to_string_lossy().to_string(),
            version_name: verified.version_name,
            version_code: verified.version_code,
            size_bytes: verified.size_bytes,
            sha256: verified.sha256,
        })
    }
}

fn candidate_local_tuya_env_paths() -> Vec<PathBuf> {
    let mut out = Vec::new();
    if let Ok(cwd) = std::env::current_dir() {
        out.push(cwd.join("tools").join("tuya-recon").join(".env"));
        if let Some(parent) = cwd.parent() {
            out.push(parent.join("tools").join("tuya-recon").join(".env"));
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        let mut cur = exe.parent();
        for _ in 0..5 {
            if let Some(dir) = cur {
                out.push(dir.join("tools").join("tuya-recon").join(".env"));
                cur = dir.parent();
            }
        }
    }
    out
}
