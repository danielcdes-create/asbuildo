use asbuildo_core::{
    local_store::NativeLocalStore,
    ota::{
        is_safe_ota_version_name, parse_ota_manifest_json, verify_client_ota_binary_strict,
        version_code_from_semver,
    },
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
    pub signer_sha256: Option<String>,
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
    /// 2) `.env` local em `tools/tuya-recon/.env` (quando executado na estação Windows local)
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

        match parse_ota_manifest_json(&text, default_dl_path) {
            Ok(manifest) => {
                if manifest.size_bytes == 0 || manifest.sha256.len() != 64 {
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
                        error: Some(
                            "Manifesto OTA incompleto (sem SHA-256 ou tamanho).".to_string(),
                        ),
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
        let manifest = parse_ota_manifest_json(&info_text, default_dl_path)?;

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
        let mut dl_req = self.client.get(dl_url).timeout(Duration::from_secs(180));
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
        let apk_bytes = dl_resp
            .bytes()
            .await
            .map_err(|e| format!("Download do pacote OTA interrompido: {e}"))?;

        let verified = verify_client_ota_binary_strict(&apk_bytes, &manifest)?;
        if !is_safe_ota_version_name(&verified.version_name) {
            return Err("version_name inválido bloqueado na gravação OTA.".to_string());
        }

        let ota_dir = cache_dir.join("ota");
        fs::create_dir_all(&ota_dir).map_err(|e| format!("Falha ao preparar cache OTA: {e}"))?;
        let file_name = format!("asbuildo-{}.{ext}", verified.version_name);
        if file_name.contains('/') || file_name.contains('\\') || file_name.contains("..") {
            return Err("Nome de arquivo OTA inválido.".to_string());
        }
        let target = ota_dir.join(&file_name);
        if target.parent() != Some(ota_dir.as_path()) {
            return Err("Caminho OTA fora do diretório seguro.".to_string());
        }
        let tmp = ota_dir.join(format!("{file_name}.{}.tmp", Uuid::new_v4()));
        {
            let mut f =
                File::create(&tmp).map_err(|e| format!("Falha ao gravar OTA temporário: {e}"))?;
            f.write_all(&apk_bytes)
                .map_err(|e| format!("Falha ao escrever bytes OTA: {e}"))?;
            let _ = f.sync_all();
        }
        fs::rename(&tmp, &target).map_err(|e| {
            let _ = fs::remove_file(&tmp);
            format!("Falha ao finalizar arquivo OTA verificado: {e}")
        })?;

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

#[cfg(test)]
mod tests {
    use super::*;
    use asbuildo_core::local_store::NativeClientConfig;

    #[test]
    fn resolve_url_enforces_strict_same_origin_and_blocks_ssrf_and_prefix_spoofing() {
        let tmp = std::env::temp_dir().join(format!("asbuildo-http-test-{}", Uuid::new_v4()));
        let store = Arc::new(NativeLocalStore::new(&tmp).unwrap());
        store
            .save_config(NativeClientConfig {
                server_url: "https://vps.tailnet.ts.net".to_string(),
                sync_token: "0123456789abcdef0123456789abcdef".to_string(),
                tuya_credentials: None,
            })
            .unwrap();
        let bridge = NativeHttpBridge::new(store.clone()).unwrap();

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

        // Block external HTTPS exfiltration, local port SSRF, protocol-relative URLs, and prefix spoofing
        assert!(bridge.resolve_url("https://evil.example/steal").is_err());
        assert!(bridge
            .resolve_url("http://127.0.0.1:8080/internal")
            .is_err());
        assert!(bridge
            .resolve_url("http://127.0.0.1.evil.example/api")
            .is_err());
        assert!(bridge
            .resolve_url("https://user:pass@vps.tailnet.ts.net/api")
            .is_err());
        assert!(bridge.resolve_url("//evil.example/api").is_err());

        let _ = fs::remove_dir_all(&tmp);
    }

    #[tokio::test]
    async fn download_verified_ota_apk_blocks_downgrade_toctou_and_stages_valid_upgrade() {
        use sha2::{Digest, Sha256};
        use std::io::{Read, Write};
        use std::net::TcpListener;

        let binary_payload = b"MZ-verified-ota-upgrade-payload";
        let sha_hex = format!("{:x}", Sha256::digest(binary_payload));
        let info_path = if cfg!(target_os = "windows") {
            "/api/exe/info"
        } else {
            "/api/apk/info"
        };
        let dl_path = if cfg!(target_os = "windows") {
            "/exe"
        } else {
            "/apk"
        };

        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();

        // Spawn tiny single-purpose HTTP responder for 4 sequential test cases
        let sha_clone = sha_hex.clone();
        let server_thread = std::thread::spawn(move || {
            let responses = vec![
                // 1) Downgrade (version_code 10000 <= current)
                format!(
                    r#"{{"version_name":"1.0.0","version_code":10000,"size_bytes":{},"sha256":"{}","download_path":"{}"}}"#,
                    binary_payload.len(),
                    sha_clone,
                    dl_path
                )
                .into_bytes(),
                // 2) Path traversal version_name
                format!(
                    r#"{{"version_name":"../../evil","version_code":99999,"size_bytes":{},"sha256":"{}","download_path":"{}"}}"#,
                    binary_payload.len(),
                    sha_clone,
                    dl_path
                )
                .into_bytes(),
                // 3) TOCTOU mismatch (manifest valid 9.9.9, but caller pinned another sha256)
                format!(
                    r#"{{"version_name":"9.9.9","version_code":90909,"size_bytes":{},"sha256":"{}","download_path":"{}"}}"#,
                    binary_payload.len(),
                    sha_clone,
                    dl_path
                )
                .into_bytes(),
                // 4a) Valid upgrade manifest
                format!(
                    r#"{{"version_name":"9.9.9","version_code":90909,"size_bytes":{},"sha256":"{}","signer_sha256":"AA","download_path":"{}"}}"#,
                    binary_payload.len(),
                    sha_clone,
                    dl_path
                )
                .into_bytes(),
                // 4b) Valid upgrade binary
                binary_payload.to_vec(),
            ];

            for body in responses {
                let (mut stream, _) = listener.accept().unwrap();
                let mut req_buf = [0_u8; 2048];
                let _ = stream.read(&mut req_buf);
                let header = format!(
                    "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                    body.len()
                );
                stream.write_all(header.as_bytes()).unwrap();
                stream.write_all(&body).unwrap();
                let _ = stream.flush();
            }
            let _ = info_path;
        });

        let tmp = std::env::temp_dir().join(format!("asbuildo-ota-test-{}", Uuid::new_v4()));
        let cache = tmp.join("cache");
        let store = Arc::new(NativeLocalStore::new(&tmp).unwrap());
        store
            .save_config(NativeClientConfig {
                server_url: format!("http://127.0.0.1:{port}"),
                sync_token: "0123456789abcdef0123456789abcdef".to_string(),
                tuya_credentials: None,
            })
            .unwrap();
        let bridge = NativeHttpBridge::new(store).unwrap();

        // 1) Downgrade rejected
        let err_down = bridge
            .download_verified_ota_apk(&cache, None, None)
            .await
            .unwrap_err();
        assert!(err_down.contains("Downgrade"), "got: {err_down}");

        // 2) Path traversal rejected
        let err_trav = bridge
            .download_verified_ota_apk(&cache, None, None)
            .await
            .unwrap_err();
        assert!(err_trav.contains("version_name"), "got: {err_trav}");

        // 3) TOCTOU hash mismatch rejected
        let wrong_sha = "0".repeat(64);
        let err_toctou = bridge
            .download_verified_ota_apk(&cache, Some(&wrong_sha), Some(90909))
            .await
            .unwrap_err();
        assert!(err_toctou.contains("TOCTOU"), "got: {err_toctou}");

        // 4) Valid pinned upgrade succeeds
        let staged = bridge
            .download_verified_ota_apk(&cache, Some(&sha_hex), Some(90909))
            .await
            .unwrap();
        assert_eq!(staged.version_code, 90909);
        assert_eq!(staged.sha256, sha_hex);
        assert!(Path::new(&staged.full_path).is_file());

        server_thread.join().unwrap();
        let _ = fs::remove_dir_all(&tmp);
    }
}
