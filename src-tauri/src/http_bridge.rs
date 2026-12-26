use asbuildo_core::{
    local_store::{normalize_allowed_native_server_url, NativeLocalStore},
    ota::{
        parse_ota_manifest_json, verify_binary_digest_against_manifest,
        verify_ota_manifest_signature, version_code_from_semver, OtaReleaseManifest,
        OtaRsaVerifierKey,
    },
    tuya_ble::{parse_tuya_credentials_env, TuyaCredentials},
    validate_health_payload, APP_VERSION,
};
use base64::{engine::general_purpose::STANDARD as B64_STD, Engine as _};
use reqwest::{redirect::Policy, Method, Url};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, RwLock};
use std::time::Duration;
use tokio::{fs as async_fs, io::AsyncWriteExt};
use uuid::Uuid;

const MAX_OTA_MANIFEST_BYTES: u64 = 64 * 1024;
const MAX_OTA_BINARY_BYTES: u64 = 256 * 1024 * 1024;
const MAX_BRIDGE_RESPONSE_BYTES: usize = 32 * 1024 * 1024;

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
    pub signer_sha256: Option<String>,
}

#[derive(Clone)]
pub struct NativeHttpBridge {
    client: Arc<RwLock<reqwest::Client>>,
    store: Arc<NativeLocalStore>,
    ota_verifier_key: OtaRsaVerifierKey,
}

fn build_native_reqwest_client() -> Result<reqwest::Client, String> {
    let redirect_limit = Policy::limited(10);
    asbuildo_core::http_client::client_builder()
        .cookie_store(true)
        .user_agent(format!("Asbuildo-Native/{APP_VERSION} (Tauri-v2; Rust)"))
        .connect_timeout(Duration::from_secs(12))
        .redirect(Policy::custom(move |attempt| {
            if attempt
                .previous()
                .first()
                .is_some_and(|initial| initial.origin() != attempt.url().origin())
            {
                attempt.stop()
            } else {
                redirect_limit.redirect(attempt)
            }
        }))
        .build()
        .map_err(|e| format!("Falha ao inicializar cliente HTTPS Rust: {e}"))
}

impl NativeHttpBridge {
    pub fn new(store: Arc<NativeLocalStore>) -> Result<Self, String> {
        let client = build_native_reqwest_client()?;
        Ok(Self {
            client: Arc::new(RwLock::new(client)),
            store,
            ota_verifier_key: OtaRsaVerifierKey::pinned_production(),
        })
    }

    fn http_client(&self) -> Result<reqwest::Client, String> {
        self.client
            .read()
            .map(|g| g.clone())
            .map_err(|_| "Estado do cliente HTTPS nativo corrompido.".to_string())
    }

    /// Recria o cliente HTTP descartando integralmente o cookie jar em memória (ex.: após wipe ou troca de Origin).
    pub fn reset_cookie_store(&self) -> Result<(), String> {
        let fresh = build_native_reqwest_client()?;
        let mut guard = self
            .client
            .write()
            .map_err(|_| "Estado do cliente HTTPS nativo corrompido.".to_string())?;
        *guard = fresh;
        Ok(())
    }

    #[cfg(test)]
    pub fn with_ota_verifier_key_for_test(mut self, key: OtaRsaVerifierKey) -> Self {
        self.ota_verifier_key = key;
        self
    }

    /// Sonda `GET <candidate_origin>/api/health` SEM credenciais (`Authorization` / `X-Asbuildo-Sync-Token` / cookies)
    /// antes de aceitar troca de `serverUrl`, impedindo exfiltração do `syncToken` anterior para um coletor malicioso.
    pub async fn probe_unauthenticated_server_health(
        &self,
        candidate_server_url: &str,
    ) -> Result<String, String> {
        let normalized = normalize_allowed_native_server_url(candidate_server_url)?;
        let health_url = Url::parse(&format!("{normalized}/api/health"))
            .map_err(|e| format!("URL de sondagem /api/health inválida: {e}"))?;
        let probe_client = asbuildo_core::http_client::client_builder()
            .redirect(Policy::none())
            .connect_timeout(Duration::from_secs(8))
            .user_agent(format!("Asbuildo-Native/{APP_VERSION} (HealthProbe)"))
            .build()
            .map_err(|e| format!("Falha ao preparar cliente de sondagem TLS: {e}"))?;

        let mut resp = probe_client
            .get(health_url)
            .timeout(Duration::from_secs(10))
            .send()
            .await
            .map_err(|e| {
                format!("Não foi possível validar /api/health no novo servidor ({normalized}): {e}")
            })?;
        if !resp.status().is_success() {
            return Err(format!(
                "Novo servidor recusou /api/health sem credenciais (HTTP {}).",
                resp.status().as_u16()
            ));
        }
        let mut bytes = Vec::new();
        while let Some(chunk) = resp
            .chunk()
            .await
            .map_err(|e| format!("Falha ao ler /api/health do novo servidor: {e}"))?
        {
            if bytes.len().saturating_add(chunk.len()) > 64 * 1024 {
                return Err(
                    "Resposta /api/health excede o limite de segurança (64 KiB).".to_string(),
                );
            }
            bytes.extend_from_slice(&chunk);
        }
        let val: Value = serde_json::from_slice(&bytes).map_err(|_| {
            "Resposta /api/health do novo servidor não é JSON válido (possível portal cativo ou coletor impostor)."
                .to_string()
        })?;
        if !validate_health_payload(&val) {
            return Err(
                "Assinatura /api/health inválida: o novo endereço não é um servidor Asbuildo autêntico."
                    .to_string(),
            );
        }
        Ok(normalized)
    }

    pub fn resolve_url(&self, raw_url: &str) -> Result<(Url, String), String> {
        let cfg = self.store.load_config();
        let base_str = cfg.server_url.trim().trim_end_matches('/');
        let base_url = Url::parse(base_str)
            .map_err(|e| format!("URL base do servidor inválida ({base_str}): {e}"))?;
        if !matches!(base_url.scheme(), "https" | "http")
            || !base_url.username().is_empty()
            || base_url.password().is_some()
            || base_url.host_str().is_none()
        {
            return Err("URL base do servidor rejeitada pela política de segurança.".to_string());
        }
        if base_url.scheme() == "http"
            && !matches!(
                base_url.host_str(),
                Some("127.0.0.1" | "localhost" | "[::1]")
            )
        {
            return Err("HTTP sem TLS permitido apenas em loopback local.".to_string());
        }

        let trimmed = raw_url.trim();
        if trimmed.is_empty() {
            return Err("URL de destino vazia.".to_string());
        }

        let parsed = if trimmed.starts_with("https://") || trimmed.starts_with("http://") {
            Url::parse(trimmed).map_err(|e| format!("URL inválida ({trimmed}): {e}"))?
        } else if trimmed.starts_with('/') && !trimmed.starts_with("//") {
            Url::parse(&format!("{base_str}{trimmed}"))
                .map_err(|e| format!("Caminho relativo inválido ({trimmed}): {e}"))?
        } else {
            return Err(
                "URL bloqueada: use caminho iniciado por '/' ou a origem configurada.".to_string(),
            );
        };

        if !parsed.username().is_empty() || parsed.password().is_some() {
            return Err("Credenciais embutidas na URL não são permitidas.".to_string());
        }

        let same_origin = parsed.scheme() == base_url.scheme()
            && parsed.host_str() == base_url.host_str()
            && parsed.port_or_known_default() == base_url.port_or_known_default();
        if !same_origin {
            return Err(format!(
                "Origem HTTP bloqueada pela política nativa ({} != {}).",
                parsed.origin().ascii_serialization(),
                base_url.origin().ascii_serialization()
            ));
        }

        Ok((parsed, cfg.sync_token))
    }

    pub async fn execute(&self, req: NativeHttpRequest) -> Result<NativeHttpResponse, String> {
        let (url, configured_token) = self.resolve_url(&req.url)?;
        let method = Method::from_bytes(req.method.trim().to_ascii_uppercase().as_bytes())
            .map_err(|_| format!("Método HTTP inválido: {}", req.method))?;

        let timeout = Duration::from_millis(req.timeout_ms.clamp(1_000, 300_000));
        let client = self.http_client()?;
        let mut builder = client.request(method, url.clone()).timeout(timeout);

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

        let mut resp = builder.send().await.map_err(|e| {
            format!(
                "Falha de conexão com o servidor Asbuildo ({}): {e}",
                url.host_str().unwrap_or("VPS")
            )
        })?;

        if resp
            .content_length()
            .is_some_and(|len| len > MAX_BRIDGE_RESPONSE_BYTES as u64)
        {
            return Err("Resposta HTTP excede o limite de 32 MiB da ponte nativa.".to_string());
        }

        let status = resp.status().as_u16();
        let ok = resp.status().is_success();
        let mut out_headers = BTreeMap::new();
        for (name, val) in resp.headers() {
            if let Ok(s) = val.to_str() {
                out_headers.insert(name.as_str().to_ascii_lowercase(), s.to_string());
            }
        }

        let mut bytes = Vec::new();
        while let Some(chunk) = resp
            .chunk()
            .await
            .map_err(|e| format!("Falha ao ler resposta HTTP: {e}"))?
        {
            if bytes.len().saturating_add(chunk.len()) > MAX_BRIDGE_RESPONSE_BYTES {
                return Err("Resposta HTTP excede o limite de 32 MiB da ponte nativa.".to_string());
            }
            bytes.extend_from_slice(&chunk);
        }

        if ok && url.path() == "/api/health" {
            let val: Value = serde_json::from_slice(&bytes).map_err(|_| {
                "Resposta /api/health não é JSON válido (possível portal cativo ou proxy impostor)."
                    .to_string()
            })?;
            if !validate_health_payload(&val) {
                return Err("Assinatura criptográfica /api/health inválida: o servidor remoto não é o Asbuildo autêntico.".to_string());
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
    /// 2) `.env` local em `tools/tuya-recon/.env` (quando executado na estação Windows local)
    /// 3) Rota autenticada Tailscale/Token `GET /api/sync/tuya-ble-credentials` na VPS (persiste localmente após sucesso)
    pub async fn resolve_tuya_credentials(&self) -> Option<TuyaCredentials> {
        let initial_gen = self.store.wipe_generation();
        let cfg = self.store.load_config();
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
                    let mut latest = self.store.load_config();
                    latest.tuya_credentials = Some(valid.clone());
                    let _ = self.store.save_config_if_unwiped(latest, initial_gen);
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
            let Ok(client) = self.http_client() else {
                continue;
            };
            let mut req = client.get(url).timeout(Duration::from_secs(6));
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
                    let mut latest = self.store.load_config();
                    latest.tuya_credentials = Some(valid.clone());
                    let _ = self.store.save_config_if_unwiped(latest, initial_gen);
                    return Some(valid);
                }
            }
        }

        None
    }

    pub async fn check_ota_update(&self) -> OtaCheckResult {
        let cfg = self.store.load_config();
        let current_code = version_code_from_semver(APP_VERSION);
        let (info_endpoint, default_dl_path) = if cfg!(target_os = "windows") {
            ("/api/exe/info", "/exe")
        } else {
            ("/api/apk/info", "/apk")
        };
        let (url, token) = match self.resolve_url(info_endpoint) {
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

        let client = match self.http_client() {
            Ok(c) => c,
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
        let mut req = client.get(url).timeout(Duration::from_secs(15));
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

        if !resp.status().is_success() {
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
                error: Some(format!(
                    "Servidor OTA recusou a consulta (HTTP {}).",
                    resp.status().as_u16()
                )),
            };
        }

        match read_ota_manifest(resp, default_dl_path).await {
            Ok(manifest) => {
                let artifact_kind = if info_endpoint == "/api/exe/info" {
                    "windows-exe"
                } else {
                    "android-apk"
                };
                if let Err(sig_err) =
                    verify_ota_manifest_signature(artifact_kind, &manifest, &self.ota_verifier_key)
                {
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
                        error: Some(sig_err),
                    };
                }
                OtaCheckResult {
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
                }
            }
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
        expected_sha256: Option<&str>,
        expected_version_code: Option<i64>,
    ) -> Result<OtaStagedApk, String> {
        let current_code = version_code_from_semver(APP_VERSION);
        let (info_endpoint, default_dl_path, ext) = if cfg!(target_os = "windows") {
            ("/api/exe/info", "/exe", "exe")
        } else {
            ("/api/apk/info", "/apk", "apk")
        };
        let (info_url, token) = self.resolve_url(info_endpoint)?;
        let ota_origin = info_url.origin();
        let client = self.http_client()?;
        let mut info_req = client.get(info_url).timeout(Duration::from_secs(15));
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
        let manifest = read_ota_manifest(info_resp, default_dl_path).await?;
        let artifact_kind = if info_endpoint == "/api/exe/info" {
            "windows-exe"
        } else {
            "android-apk"
        };
        verify_ota_manifest_signature(artifact_kind, &manifest, &self.ota_verifier_key)?;

        if manifest.version_code <= current_code {
            return Err(format!(
                "Downgrade ou reinstalação recusada: versão remota ({}) não é mais nova que a instalada ({}).",
                manifest.version_code, current_code
            ));
        }
        if let Some(exp_code) = expected_version_code {
            if manifest.version_code != exp_code {
                return Err(
                    "Manifesto OTA mudou entre a consulta e o download (TOCTOU bloqueado)."
                        .to_string(),
                );
            }
        }
        if let Some(exp_sha) = expected_sha256.map(str::trim).filter(|s| !s.is_empty()) {
            if !manifest.sha256.eq_ignore_ascii_case(exp_sha) {
                return Err(
                    "Hash SHA-256 do manifesto mudou entre a consulta e o download (TOCTOU bloqueado)."
                        .to_string(),
                );
            }
        }

        let (dl_url, _) = self.resolve_url(&manifest.download_path)?;
        if dl_url.origin() != ota_origin {
            return Err("O servidor de atualização mudou durante a consulta OTA.".to_string());
        }
        let mut dl_req = client.get(dl_url).timeout(Duration::from_secs(180));
        if !token.is_empty() {
            dl_req = dl_req
                .header("X-Asbuildo-Sync-Token", &token)
                .header("Authorization", format!("Bearer {token}"));
        }
        let dl_resp = dl_req
            .send()
            .await
            .map_err(|e| format!("Falha ao baixar pacote OTA: {e}"))?;
        if !dl_resp.status().is_success() {
            return Err(format!(
                "Download do pacote OTA falhou (HTTP {}).",
                dl_resp.status().as_u16()
            ));
        }
        let ota_dir = cache_dir.join("ota");
        async_fs::create_dir_all(&ota_dir)
            .await
            .map_err(|e| format!("Falha ao preparar cache OTA: {e}"))?;
        let file_name = format!("asbuildo-{}.{ext}", manifest.version_name);
        let target = ota_dir.join(&file_name);
        let tmp = ota_dir.join(format!("{file_name}.{}.tmp", Uuid::new_v4()));
        let staged = async {
            let verified = stream_ota_binary(dl_resp, &manifest, &tmp, ext == "exe").await?;
            async_fs::rename(&tmp, &target)
                .await
                .map_err(|e| format!("Falha ao finalizar arquivo OTA verificado: {e}"))?;
            Ok::<_, String>(verified)
        }
        .await;
        if staged.is_err() {
            let _ = async_fs::remove_file(&tmp).await;
        }
        let verified = staged?;

        Ok(OtaStagedApk {
            file_name,
            full_path: target.to_string_lossy().to_string(),
            version_name: verified.version_name,
            version_code: verified.version_code,
            size_bytes: verified.size_bytes,
            sha256: verified.sha256,
            signer_sha256: verified.signer_sha256,
        })
    }
}

async fn read_ota_manifest(
    mut response: reqwest::Response,
    default_download_path: &str,
) -> Result<OtaReleaseManifest, String> {
    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|e| format!("Falha ao ler manifesto OTA: {e}"))?
    {
        if (bytes.len() as u64).saturating_add(chunk.len() as u64) > MAX_OTA_MANIFEST_BYTES {
            return Err("Manifesto OTA excede o tamanho permitido.".to_string());
        }
        bytes.extend_from_slice(&chunk);
    }
    let text =
        std::str::from_utf8(&bytes).map_err(|e| format!("Manifesto OTA não está em UTF-8: {e}"))?;
    let manifest = parse_ota_manifest_json(text, default_download_path)?;
    if manifest.size_bytes == 0 || manifest.sha256.is_empty() {
        return Err("Manifesto OTA incompleto (sem SHA-256 ou tamanho).".to_string());
    }
    if manifest.size_bytes > MAX_OTA_BINARY_BYTES {
        return Err("Pacote OTA excede o tamanho permitido.".to_string());
    }
    Ok(manifest)
}

async fn stream_ota_binary(
    mut response: reqwest::Response,
    manifest: &OtaReleaseManifest,
    temporary_path: &Path,
    require_pe_header: bool,
) -> Result<OtaReleaseManifest, String> {
    if response
        .content_length()
        .is_some_and(|len| len != manifest.size_bytes)
    {
        return Err("Divergência de tamanho OTA entre resposta HTTP e manifesto.".to_string());
    }
    let mut file = async_fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(temporary_path)
        .await
        .map_err(|e| format!("Falha ao gravar OTA temporário: {e}"))?;
    let mut digest = Sha256::new();
    let mut size = 0_u64;
    let mut head_bytes = Vec::with_capacity(2);
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|e| format!("Download do pacote OTA interrompido: {e}"))?
    {
        if head_bytes.len() < 2 {
            let need = (2 - head_bytes.len()).min(chunk.len());
            head_bytes.extend_from_slice(&chunk[..need]);
        }
        size = size.saturating_add(chunk.len() as u64);
        if size > manifest.size_bytes {
            return Err("Divergência de tamanho OTA durante o download.".to_string());
        }
        digest.update(&chunk);
        file.write_all(&chunk)
            .await
            .map_err(|e| format!("Falha ao escrever bytes OTA: {e}"))?;
    }
    if require_pe_header && head_bytes.as_slice() != b"MZ" {
        return Err("Binário OTA Windows inválido (assinatura PE 'MZ' ausente).".to_string());
    }
    let verified =
        verify_binary_digest_against_manifest(size, format!("{:x}", digest.finalize()), manifest)?;
    file.sync_all()
        .await
        .map_err(|e| format!("Falha ao sincronizar cache OTA: {e}"))?;
    Ok(verified)
}

fn candidate_local_tuya_env_paths() -> Vec<PathBuf> {
    if !(cfg!(debug_assertions)
        || std::env::var("ASBUILDO_DEV_TUYA_RECON").ok().as_deref() == Some("1"))
    {
        return Vec::new();
    }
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

#[cfg(test)]
mod tests {
    use super::*;
    use asbuildo_core::{build_health_payload, local_store::NativeClientConfig};
    use serde_json::json;
    use sha2::{Digest, Sha256};
    use std::sync::atomic::{AtomicUsize, Ordering};
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    #[test]
    fn resolve_url_enforces_strict_same_origin_and_blocks_ssrf_and_prefix_spoofing() {
        let tmp = std::env::temp_dir().join(format!("asbuildo-http-test-{}", Uuid::new_v4()));
        let store = Arc::new(NativeLocalStore::new(&tmp).unwrap());

        // Empty target URL and non-HTTPS remote URL are rejected cleanly
        let default_bridge = NativeHttpBridge::new(store.clone()).unwrap();
        assert!(default_bridge.resolve_url("").is_err());
        assert!(default_bridge
            .resolve_url("relative/without/slash")
            .is_err());

        assert!(
            store
                .save_config(NativeClientConfig {
                    server_url: "http://vps.tailnet.ts.net".to_string(),
                    sync_token: "0123456789abcdef0123456789abcdef".to_string(),
                    tuya_credentials: None,
                })
                .is_err()
                || default_bridge.resolve_url("/api/health").is_err()
        );

        store
            .save_config(NativeClientConfig {
                server_url: "https://vps.tailnet.ts.net".to_string(),
                sync_token: "0123456789abcdef0123456789abcdef".to_string(),
                tuya_credentials: None,
            })
            .unwrap();
        let bridge = NativeHttpBridge::new(store).unwrap();

        let (ok_rel, tok) = bridge.resolve_url("/api/sync/status").unwrap();
        assert_eq!(
            ok_rel.as_str(),
            "https://vps.tailnet.ts.net/api/sync/status"
        );
        assert_eq!(tok, "0123456789abcdef0123456789abcdef");

        let (ok_abs, _) = bridge
            .resolve_url("https://vps.tailnet.ts.net/api/health")
            .unwrap();
        assert_eq!(ok_abs.as_str(), "https://vps.tailnet.ts.net/api/health");

        // Block external HTTPS exfiltration, local port SSRF, protocol-relative URLs, and prefix/userinfo spoofing
        assert!(bridge.resolve_url("https://evil.example/steal").is_err());
        assert!(bridge
            .resolve_url("http://127.0.0.1:8080/internal")
            .is_err());
        assert!(bridge
            .resolve_url("http://127.0.0.1.evil.example/api")
            .is_err());
        assert!(bridge
            .resolve_url("http://localhost.evil.example/api")
            .is_err());
        assert!(bridge
            .resolve_url("https://vps.tailnet.ts.net.evil.example/api")
            .is_err());
        assert!(bridge
            .resolve_url("https://user:pass@vps.tailnet.ts.net/api")
            .is_err());
        assert!(bridge.resolve_url("//evil.example/api").is_err());

        let _ = fs::remove_dir_all(&tmp);
    }

    #[tokio::test]
    async fn execute_health_check_ota_update_and_download_verified_ota_enforce_security_invariants()
    {
        let binary_payload = b"MZ-verified-ota-upgrade-payload";
        let sha_hex = format!("{:x}", Sha256::digest(binary_payload));
        let valid_signer = "11223344556677889900AABBCCDDEEFF11223344556677889900AABBCCDDEEFF";
        let test_mod_b64 = "sEU5QyetCAibHl37gwYlMBfReNKJg9Ppvc5WNXBwRj/3Rnb6HCZh8DaT4HSVwSephF74Jijzpu5WeRgbHR+b36fOJG0Fe5ihuFjZUi/o9zFADBX6t8rK6ESYBHbFEGI+pKbCeSfXJXVyjwjcOvZ2jEnlIVt4veXcWY9wd+4/8eQoOeoDlCW7hkWXOsqKTFrul2x0Gsf6KRnxagZH8zme7ZDdDh08D6z6njeTH0+MOc61nkUZmeWsSqPYnyJh2N8pdUub9oTCk4Q2Kua6fd94m/JxU/aWt7bwvub8vpjc2lcWQcTg+B5aaG+Ed79k8XX3JMQ8WnfJVJLU/W1IetXd3Q==";
        let valid_exe_sig = "UObBe7GyqO9FZN7mNJURC4nAegJae8FWFrAsPixwadeTP3b+Q8hBWGrwhILkgJsvZdUtvlEh1Grcb7DG+8/OAByvhOYAyLXO3kopUPPqvaz0g9LzppdPEuZCSl3usr+hvw841ad/V+ALpSsoWwdGYyZcdvsKMimuT3raQOSio1mhOhVckXN6rYP25sqiIEFmQ8sOHzKgFnpCqbUj/dJzF/pmtufVxPawihLgenOGbnUihsYPio0hU/ghda2Oy8Ml0B6shYZJHSbFhjvvvB2U1b0atr6OJssJQwK8HwtacV//i9GLmx4jnyJZ4msNGz+LmA2ZyycIWlnH0jEqfjrQ/Q==";
        let valid_apk_sig = "rfoXtyVvPZTrjJnjN1KQGAU9ywHG6lHdsmkTffL+r4g/s9gwzyzLT2zxlIg8ySTi9Q02phZshzMgs5FL3dvn0h7G0EpS80MtIFZBkUU+e/UZNMd0qY1kNRxHOHQDzXLayHHk/CBA0nJhC6bZdVHBpUBWMtCGzvRfTABMUUrGDZSHKJkRavfPmXb1DoHliKZ6FJGgVPt1y6W13LcFM9tb6N0snXFpbkegAFVyUlKjLv0orWhYYs7HtrYHHFuqqePJ1PrW6fo3fJ5oYwNJ6nb79t3tTzp55Gcq+kVjHnZY+aFCy755BruvJx5mfMvKF+8ii0QvDOpsrfGZneS5Rp3O4w==";
        let valid_manifest_sig = if cfg!(target_os = "windows") {
            valid_exe_sig
        } else {
            valid_apk_sig
        };
        let expected_token = "0123456789abcdef0123456789abcdef";
        let dl_path = if cfg!(target_os = "windows") {
            "/exe"
        } else {
            "/apk"
        };

        let mode = Arc::new(AtomicUsize::new(0));
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();

        let mode_srv = mode.clone();
        let sha_srv = sha_hex.clone();
        let server_task = tokio::spawn(async move {
            loop {
                let Ok((mut socket, _)) = listener.accept().await else {
                    break;
                };
                let cur_mode = mode_srv.load(Ordering::SeqCst);
                let sha_c = sha_srv.clone();
                tokio::spawn(async move {
                    let mut buf = vec![0_u8; 8192];
                    let n = socket.read(&mut buf).await.unwrap_or(0);
                    let raw_req = String::from_utf8_lossy(&buf[..n]);
                    let first_line = raw_req.lines().next().unwrap_or("");
                    let path = first_line.split_whitespace().nth(1).unwrap_or("/");
                    let req_lower = raw_req.to_ascii_lowercase();
                    let has_valid_sync_hdr = req_lower
                        .contains(&format!("x-asbuildo-sync-token: {expected_token}"))
                        && req_lower.contains(&format!("authorization: bearer {expected_token}"));

                    let (status_line, content_type, body): (&str, &str, Vec<u8>) =
                        if path == "/api/health" && cur_mode == 25 {
                            if has_valid_sync_hdr
                                || req_lower.contains("authorization:")
                                || req_lower.contains("x-asbuildo-sync-token:")
                            {
                                (
                                    "HTTP/1.1 500 Internal Server Error",
                                    "application/json",
                                    br#"{"ok":false,"error":"probe leaked auth token!"}"#.to_vec(),
                                )
                            } else {
                                let genuine = build_health_payload(APP_VERSION, Some(true));
                                (
                                    "HTTP/1.1 200 OK",
                                    "application/json",
                                    serde_json::to_vec(&genuine).unwrap(),
                                )
                            }
                        } else if !has_valid_sync_hdr {
                            (
                                "HTTP/1.1 401 Unauthorized",
                                "application/json",
                                br#"{"ok":false,"error":"missing sync token"}"#.to_vec(),
                            )
                        } else if path == "/api/health" {
                            match cur_mode {
                                // Captive portal HTML returning 200 OK (BUG-04 regression)
                                0 => (
                                    "HTTP/1.1 200 OK",
                                    "text/html",
                                    b"<html><body>Captive Portal Login</body></html>".to_vec(),
                                ),
                                // Forged JSON health without valid signature
                                1 => (
                                    "HTTP/1.1 200 OK",
                                    "application/json",
                                    br#"{"ok":true,"app":"impostor"}"#.to_vec(),
                                ),
                                // Authentic Asbuildo health payload
                                _ => {
                                    let genuine = build_health_payload(APP_VERSION, Some(true));
                                    (
                                        "HTTP/1.1 200 OK",
                                        "application/json",
                                        serde_json::to_vec(&genuine).unwrap(),
                                    )
                                }
                            }
                        } else if path == "/api/exe/info" || path == "/api/apk/info" {
                            match cur_mode {
                                10 => (
                                    "HTTP/1.1 404 Not Found",
                                    "application/json",
                                    br#"{"ok":false}"#.to_vec(),
                                ),
                                11 => (
                                    "HTTP/1.1 401 Unauthorized",
                                    "application/json",
                                    br#"{"ok":false}"#.to_vec(),
                                ),
                                // Downgrade (signed structure check precedes version check on Windows, so include signature with wrong version -> signature mismatch or downgrade)
                                20 => (
                                    "HTTP/1.1 200 OK",
                                    "application/json",
                                    json!({
                                        "version_name": "9.9.9",
                                        "version_code": 10000,
                                        "size_bytes": binary_payload.len(),
                                        "sha256": sha_c,
                                        "signer_sha256": valid_signer,
                                        "manifest_signature": valid_manifest_sig,
                                        "download_path": dl_path
                                    })
                                    .to_string()
                                    .into_bytes(),
                                ),
                                // Path traversal version_name
                                21 => (
                                    "HTTP/1.1 200 OK",
                                    "application/json",
                                    json!({
                                        "version_name": "../../evil",
                                        "version_code": 99999,
                                        "size_bytes": binary_payload.len(),
                                        "sha256": sha_c,
                                        "signer_sha256": valid_signer,
                                        "manifest_signature": valid_manifest_sig,
                                        "download_path": dl_path
                                    })
                                    .to_string()
                                    .into_bytes(),
                                ),
                                // ASB-2026-10: Unsigned Windows OTA manifest
                                23 => (
                                    "HTTP/1.1 200 OK",
                                    "application/json",
                                    json!({
                                        "version_name": "9.9.9",
                                        "version_code": 90909,
                                        "size_bytes": binary_payload.len(),
                                        "sha256": sha_c,
                                        "signer_sha256": valid_signer,
                                        "download_path": dl_path
                                    })
                                    .to_string()
                                    .into_bytes(),
                                ),
                                // Valid 9.9.9 manifest (signed for matching artifact, or cross-artifact in mode 24)
                                _ => {
                                    let sig_to_use = if cur_mode == 24 {
                                        if path == "/api/exe/info" {
                                            valid_apk_sig
                                        } else {
                                            valid_exe_sig
                                        }
                                    } else if path == "/api/exe/info" {
                                        valid_exe_sig
                                    } else {
                                        valid_apk_sig
                                    };
                                    let obj = json!({
                                        "version_name": "9.9.9",
                                        "version_code": 90909,
                                        "size_bytes": binary_payload.len(),
                                        "sha256": sha_c,
                                        "signer_sha256": valid_signer,
                                        "manifest_signature": sig_to_use,
                                        "download_path": dl_path
                                    });
                                    (
                                        "HTTP/1.1 200 OK",
                                        "application/json",
                                        obj.to_string().into_bytes(),
                                    )
                                }
                            }
                        } else if path == dl_path {
                            if cur_mode == 22 {
                                (
                                    "HTTP/1.1 200 OK",
                                    "application/octet-stream",
                                    b"MZ-tampered-bytes-on-the-wire!!".to_vec(),
                                )
                            } else {
                                (
                                    "HTTP/1.1 200 OK",
                                    "application/octet-stream",
                                    binary_payload.to_vec(),
                                )
                            }
                        } else {
                            (
                                "HTTP/1.1 404 Not Found",
                                "text/plain",
                                b"not found".to_vec(),
                            )
                        };

                    let resp = format!(
                        "{status_line}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                        body.len()
                    );
                    let _ = socket.write_all(resp.as_bytes()).await;
                    let _ = socket.write_all(&body).await;
                    let _ = socket.flush().await;
                });
            }
        });

        let tmp = std::env::temp_dir().join(format!("asbuildo-ota-test-{}", Uuid::new_v4()));
        let cache = tmp.join("cache");
        let store = Arc::new(NativeLocalStore::new(&tmp).unwrap());
        store
            .save_config(NativeClientConfig {
                server_url: format!("http://127.0.0.1:{port}"),
                sync_token: expected_token.to_string(),
                tuya_credentials: None,
            })
            .unwrap();
        let bridge = NativeHttpBridge::new(store)
            .unwrap()
            .with_ota_verifier_key_for_test(OtaRsaVerifierKey {
                modulus_b64: test_mod_b64.to_string(),
                expected_signer_sha256: Some(valid_signer.to_string()),
            });

        // ASB-2026-09: Unauthenticated health probe must succeed WITHOUT leaking sync token
        mode.store(25, Ordering::SeqCst);
        let probed = bridge
            .probe_unauthenticated_server_health(&format!("http://127.0.0.1:{port}"))
            .await
            .unwrap();
        assert_eq!(probed, format!("http://127.0.0.1:{port}"));

        // A) /api/health rejects non-JSON HTML captive portal (BUG-04) and forged JSON, accepts genuine
        mode.store(0, Ordering::SeqCst);
        let html_err = bridge
            .execute(NativeHttpRequest {
                url: "/api/health".to_string(),
                method: "GET".to_string(),
                headers: BTreeMap::new(),
                body_base64: None,
                timeout_ms: 5_000,
            })
            .await
            .unwrap_err();
        assert!(html_err.contains("JSON"), "got: {html_err}");

        mode.store(1, Ordering::SeqCst);
        let sig_err = bridge
            .execute(NativeHttpRequest {
                url: "/api/health".to_string(),
                method: "GET".to_string(),
                headers: BTreeMap::new(),
                body_base64: None,
                timeout_ms: 5_000,
            })
            .await
            .unwrap_err();
        assert!(sig_err.contains("Assinatura"), "got: {sig_err}");

        mode.store(2, Ordering::SeqCst);
        let ok_health = bridge
            .execute(NativeHttpRequest {
                url: "/api/health".to_string(),
                method: "GET".to_string(),
                headers: BTreeMap::new(),
                body_base64: None,
                timeout_ms: 5_000,
            })
            .await
            .unwrap();
        assert_eq!(ok_health.status, 200);
        assert!(ok_health.ok);

        // B) check_ota_update handles 404 (not published), 401, and 200 upgrade available
        mode.store(10, Ordering::SeqCst);
        let chk_404 = bridge.check_ota_update().await;
        assert!(chk_404.ok && !chk_404.available && !chk_404.update_available);

        mode.store(11, Ordering::SeqCst);
        let chk_401 = bridge.check_ota_update().await;
        assert!(!chk_401.ok);

        mode.store(30, Ordering::SeqCst);
        let chk_200 = bridge.check_ota_update().await;
        assert!(chk_200.ok && chk_200.available && chk_200.update_available);
        assert_eq!(chk_200.remote_version_code, Some(90909));
        assert_eq!(chk_200.signer_sha256.as_deref(), Some(valid_signer));

        mode.store(24, Ordering::SeqCst);
        let chk_cross_sig = bridge.check_ota_update().await;
        assert!(
            !chk_cross_sig.ok,
            "ASB-2026-R2-17: cross-artifact signature must fail closed on all platforms"
        );

        mode.store(23, Ordering::SeqCst);
        let chk_unsigned = bridge.check_ota_update().await;
        assert!(
            !chk_unsigned.ok,
            "AF-20 / ASB-2026-10: unsigned OTA manifest check must fail closed on Windows and Android"
        );
        let err_unsigned = bridge
            .download_verified_ota_apk(&cache, None, None)
            .await
            .unwrap_err();
        assert!(
            err_unsigned.contains("manifest_signature"),
            "got: {err_unsigned}"
        );

        mode.store(20, Ordering::SeqCst);
        let err_down = bridge
            .download_verified_ota_apk(&cache, None, None)
            .await
            .unwrap_err();
        assert!(
            err_down.contains("Downgrade") || err_down.contains("Assinatura"),
            "got: {err_down}"
        );

        mode.store(21, Ordering::SeqCst);
        let err_trav = bridge
            .download_verified_ota_apk(&cache, None, None)
            .await
            .unwrap_err();
        assert!(err_trav.contains("version_name"), "got: {err_trav}");

        mode.store(22, Ordering::SeqCst);
        let err_tamper = bridge
            .download_verified_ota_apk(&cache, Some(&sha_hex), Some(90909))
            .await
            .unwrap_err();
        assert!(err_tamper.contains("SHA-256"), "got: {err_tamper}");

        mode.store(30, Ordering::SeqCst);
        let wrong_sha = "0".repeat(64);
        let err_toctou = bridge
            .download_verified_ota_apk(&cache, Some(&wrong_sha), Some(90909))
            .await
            .unwrap_err();
        assert!(err_toctou.contains("TOCTOU"), "got: {err_toctou}");

        let staged = bridge
            .download_verified_ota_apk(&cache, Some(&sha_hex), Some(90909))
            .await
            .unwrap();
        assert_eq!(staged.version_code, 90909);
        assert_eq!(staged.sha256, sha_hex);
        assert_eq!(staged.signer_sha256.as_deref(), Some(valid_signer));
        assert!(Path::new(&staged.full_path).is_file());

        server_task.abort();
        let _ = fs::remove_dir_all(&tmp);
    }
}
