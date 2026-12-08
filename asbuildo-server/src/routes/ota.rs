use crate::{
    error::AppError,
    routes::{no_store_json, AppState},
};
use asbuildo_core::ota::{
    build_ota_info_json, parse_ota_manifest_json, verify_binary_digest_against_manifest,
    verify_ota_manifest_signature, OtaReleaseManifest, OtaRsaVerifierKey,
    REFERENCE_PROD_SIGNER_SHA256,
};
use axum::{
    body::Body,
    extract::{Request, State},
    http::{header, Method, StatusCode},
    response::Response,
};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::SystemTime;
use tokio::fs::File;
use tokio::io::{AsyncReadExt, AsyncSeekExt, SeekFrom};
use tokio::sync::Semaphore;

const STREAM_CHUNK_BYTES: usize = 64 * 1024;

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
struct OtaCacheKey {
    manifest_path: PathBuf,
    manifest: ArtifactMetadata,
    binary_path: PathBuf,
    binary: ArtifactMetadata,
    default_download_path: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
struct ArtifactMetadata {
    len: u64,
    modified: Option<SystemTime>,
    created: Option<SystemTime>,
    #[cfg(unix)]
    identity: (u64, u64, i64, i64),
}

impl From<std::fs::Metadata> for ArtifactMetadata {
    fn from(meta: std::fs::Metadata) -> Self {
        #[cfg(unix)]
        use std::os::unix::fs::MetadataExt;
        Self {
            len: meta.len(),
            modified: meta.modified().ok(),
            created: meta.created().ok(),
            #[cfg(unix)]
            identity: (meta.dev(), meta.ino(), meta.ctime(), meta.ctime_nsec()),
        }
    }
}

fn ota_manifest_cache() -> &'static Mutex<HashMap<OtaCacheKey, OtaReleaseManifest>> {
    static CACHE: OnceLock<Mutex<HashMap<OtaCacheKey, OtaReleaseManifest>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn ota_verify_semaphore() -> &'static Semaphore {
    static SEM: OnceLock<Semaphore> = OnceLock::new();
    SEM.get_or_init(|| Semaphore::new(2))
}

fn candidate_ota_dirs(state: &AppState) -> Vec<PathBuf> {
    if let Some(explicit) = &state.ota_dir {
        return vec![explicit.clone()];
    }
    let mut dirs = Vec::new();
    if let Some(cfg_dir) = state
        .config
        .apk_dir
        .as_ref()
        .filter(|p| !p.as_os_str().is_empty())
    {
        dirs.push(cfg_dir.clone());
    } else if let Ok(env_dir) = std::env::var("ASBUILDO_APK_DIR") {
        let trimmed = env_dir.trim();
        if !trimmed.is_empty() {
            dirs.push(PathBuf::from(trimmed));
        }
    }
    dirs.push(state.config.root_dir.join("apk"));
    dirs.push(state.config.root_dir.join("artifacts"));
    dirs
}

async fn resolve_verified_artifact(
    dirs: &[PathBuf],
    binary_names: &[&str],
    manifest_names: &[&str],
    default_download_path: &str,
    artifact_kind: &str,
) -> Result<(File, OtaReleaseManifest), AppError> {
    let mut found_any_manifest = false;
    let mut last_integrity_error: Option<String> = None;

    for dir in dirs {
        let Some((mut manifest_file, mpath, mmeta)) = open_artifact(dir, manifest_names).await
        else {
            continue;
        };
        found_any_manifest = true;

        let Some((mut binary, bpath, bmeta)) = open_artifact(dir, binary_names).await else {
            last_integrity_error =
                Some("Pacote binário OTA ausente para o manifesto publicado.".to_string());
            break;
        };

        let cache_key = OtaCacheKey {
            manifest_path: mpath,
            manifest: mmeta,
            binary_path: bpath,
            binary: bmeta,
            default_download_path: default_download_path.to_string(),
        };

        if let Ok(guard) = ota_manifest_cache().lock() {
            if let Some(cached) = guard.get(&cache_key) {
                return Ok((binary, cached.clone()));
            }
        }

        let _permit = ota_verify_semaphore()
            .acquire()
            .await
            .map_err(|_| AppError::service_unavailable("Verificação OTA indisponível."))?;

        if let Ok(guard) = ota_manifest_cache().lock() {
            if let Some(cached) = guard.get(&cache_key) {
                return Ok((binary, cached.clone()));
            }
        }

        let mut raw_manifest = String::new();
        manifest_file
            .read_to_string(&mut raw_manifest)
            .await
            .map_err(|_| AppError::service_unavailable("Manifesto OTA indisponível."))?;
        let parsed = match parse_ota_manifest_json(&raw_manifest, default_download_path) {
            Ok(p) => p,
            Err(e) => {
                last_integrity_error = Some(e);
                break;
            }
        };

        let claims_prod_signer = parsed
            .signer_sha256
            .as_deref()
            .is_some_and(|s| s.eq_ignore_ascii_case(REFERENCE_PROD_SIGNER_SHA256));
        if claims_prod_signer
            || (parsed.manifest_signature.is_some() && parsed.signer_sha256.is_none())
        {
            if let Err(sig_err) = verify_ota_manifest_signature(
                artifact_kind,
                &parsed,
                &OtaRsaVerifierKey::pinned_production(),
            ) {
                last_integrity_error = Some(sig_err);
                break;
            }
        }

        if parsed.size_bytes > 0 && cache_key.binary.len != parsed.size_bytes {
            last_integrity_error = Some(format!(
                "Tamanho do binário OTA ({}) difere do manifesto ({}).",
                cache_key.binary.len, parsed.size_bytes
            ));
            break;
        }

        let (size, sha256) = read_binary_digest(&mut binary)
            .await
            .map_err(|_| AppError::service_unavailable("Falha ao ler binário OTA."))?;
        let inspected = binary
            .metadata()
            .await
            .map(ArtifactMetadata::from)
            .map_err(|_| AppError::service_unavailable("Falha ao inspecionar binário OTA."))?;
        if inspected != cache_key.binary {
            last_integrity_error = Some("Binário OTA mudou durante a verificação.".to_string());
            break;
        }
        match verify_binary_digest_against_manifest(size, sha256, &parsed) {
            Ok(verified) => {
                binary.seek(SeekFrom::Start(0)).await.map_err(|_| {
                    AppError::service_unavailable("Falha ao reposicionar binário OTA.")
                })?;
                if let Ok(mut guard) = ota_manifest_cache().lock() {
                    if guard.len() >= 16 {
                        guard.clear();
                    }
                    guard.insert(cache_key, verified.clone());
                }
                return Ok((binary, verified));
            }
            Err(err) => {
                last_integrity_error = Some(err);
                break;
            }
        }
    }

    if let Some(err) = last_integrity_error {
        return Err(AppError::service_unavailable(&err));
    }
    if found_any_manifest {
        return Err(AppError::service_unavailable(
            "Pacote OTA indisponível ou inválido.",
        ));
    }
    Err(AppError::not_found(
        "Pacote OTA ainda não publicado neste servidor.",
    ))
}

async fn open_artifact(dir: &Path, names: &[&str]) -> Option<(File, PathBuf, ArtifactMetadata)> {
    for name in names {
        let path = dir.join(name);
        if !tokio::fs::metadata(&path)
            .await
            .is_ok_and(|meta| meta.is_file())
        {
            continue;
        }
        if let Ok(file) = File::open(&path).await {
            if let Ok(metadata) = file.metadata().await {
                if metadata.is_file() {
                    return Some((file, path, metadata.into()));
                }
            }
        }
    }
    None
}

async fn read_binary_digest(file: &mut File) -> std::io::Result<(u64, String)> {
    let mut digest = Sha256::new();
    let mut size = 0;
    let mut buffer = vec![0; STREAM_CHUNK_BYTES];
    loop {
        let bytes_read = file.read(&mut buffer).await?;
        if bytes_read == 0 {
            break;
        }
        digest.update(&buffer[..bytes_read]);
        size += bytes_read as u64;
    }
    Ok((size, format!("{:x}", digest.finalize())))
}

fn stream_file_body(file: File, len: u64) -> Body {
    let stream = futures::stream::try_unfold(file.take(len), |mut f| async move {
        let mut buf = vec![0u8; STREAM_CHUNK_BYTES];
        let size = f.read(&mut buf).await?;
        if size == 0 {
            return Ok::<_, std::io::Error>(None);
        }
        buf.truncate(size);
        Ok(Some((buf, f)))
    });
    Body::from_stream(stream)
}

pub async fn get_apk_info(
    State(state): State<Arc<AppState>>,
    req: Request,
) -> Result<Response, AppError> {
    if req.method() != Method::GET && req.method() != Method::HEAD {
        return Err(AppError::status_msg(
            StatusCode::METHOD_NOT_ALLOWED,
            "Method not allowed",
        ));
    }
    let dirs = candidate_ota_dirs(&state);
    let (_file, verified) = resolve_verified_artifact(
        &dirs,
        &["asbuildo-arm64.apk", "asbuildo.apk", "app-release.apk"],
        &["apk-info.json", "asbuildo-arm64.manifest.json"],
        "/apk",
        "android-apk",
    )
    .await?;
    let payload = build_ota_info_json(&verified, "android-apk");
    if req.method() == Method::HEAD {
        let serialized = serde_json::to_vec(&payload).unwrap_or_default();
        return Ok(Response::builder()
            .status(StatusCode::OK)
            .header(header::CONTENT_TYPE, "application/json; charset=utf-8")
            .header(header::CACHE_CONTROL, "no-store")
            .header(header::CONTENT_LENGTH, serialized.len().to_string())
            .body(Body::empty())
            .unwrap());
    }
    Ok(no_store_json(StatusCode::OK, payload))
}

pub async fn download_apk(
    State(state): State<Arc<AppState>>,
    req: Request,
) -> Result<Response, AppError> {
    let method = req.method().clone();
    if method != Method::GET && method != Method::HEAD {
        return Err(AppError::status_msg(
            StatusCode::METHOD_NOT_ALLOWED,
            "Method not allowed",
        ));
    }
    let dirs = candidate_ota_dirs(&state);
    let (file, verified) = resolve_verified_artifact(
        &dirs,
        &["asbuildo-arm64.apk", "asbuildo.apk", "app-release.apk"],
        &["apk-info.json", "asbuildo-arm64.manifest.json"],
        "/apk",
        "android-apk",
    )
    .await?;

    let filename = format!("asbuildo-{}.apk", verified.version_name);
    let builder = Response::builder()
        .status(StatusCode::OK)
        .header(
            header::CONTENT_TYPE,
            "application/vnd.android.package-archive",
        )
        .header(
            header::CONTENT_DISPOSITION,
            format!("attachment; filename=\"{filename}\""),
        )
        .header(header::CACHE_CONTROL, "no-store")
        .header("x-content-sha256", &verified.sha256);

    if method == Method::HEAD {
        return Ok(builder
            .header(header::CONTENT_LENGTH, verified.size_bytes.to_string())
            .body(Body::empty())
            .unwrap());
    }
    Ok(builder
        .header(header::CONTENT_LENGTH, verified.size_bytes.to_string())
        .body(stream_file_body(file, verified.size_bytes))
        .unwrap())
}

pub async fn get_exe_info(
    State(state): State<Arc<AppState>>,
    req: Request,
) -> Result<Response, AppError> {
    if req.method() != Method::GET && req.method() != Method::HEAD {
        return Err(AppError::status_msg(
            StatusCode::METHOD_NOT_ALLOWED,
            "Method not allowed",
        ));
    }
    let dirs = candidate_ota_dirs(&state);
    let (_file, verified) = resolve_verified_artifact(
        &dirs,
        &["asbuildo-windows-x64.exe", "asbuildo.exe"],
        &["exe-info.json", "asbuildo-windows-x64.manifest.json"],
        "/exe",
        "windows-exe",
    )
    .await?;
    let payload = build_ota_info_json(&verified, "windows-exe");
    if req.method() == Method::HEAD {
        let serialized = serde_json::to_vec(&payload).unwrap_or_default();
        return Ok(Response::builder()
            .status(StatusCode::OK)
            .header(header::CONTENT_TYPE, "application/json; charset=utf-8")
            .header(header::CACHE_CONTROL, "no-store")
            .header(header::CONTENT_LENGTH, serialized.len().to_string())
            .body(Body::empty())
            .unwrap());
    }
    Ok(no_store_json(StatusCode::OK, payload))
}

pub async fn download_exe(
    State(state): State<Arc<AppState>>,
    req: Request,
) -> Result<Response, AppError> {
    let method = req.method().clone();
    if method != Method::GET && method != Method::HEAD {
        return Err(AppError::status_msg(
            StatusCode::METHOD_NOT_ALLOWED,
            "Method not allowed",
        ));
    }
    let dirs = candidate_ota_dirs(&state);
    let (file, verified) = resolve_verified_artifact(
        &dirs,
        &["asbuildo-windows-x64.exe", "asbuildo.exe"],
        &["exe-info.json", "asbuildo-windows-x64.manifest.json"],
        "/exe",
        "windows-exe",
    )
    .await?;

    let filename = format!("asbuildo-windows-x64-{}.exe", verified.version_name);
    let builder = Response::builder()
        .status(StatusCode::OK)
        .header(
            header::CONTENT_TYPE,
            "application/vnd.microsoft.portable-executable",
        )
        .header(
            header::CONTENT_DISPOSITION,
            format!("attachment; filename=\"{filename}\""),
        )
        .header(header::CACHE_CONTROL, "no-store")
        .header("x-content-sha256", &verified.sha256);

    if method == Method::HEAD {
        return Ok(builder
            .header(header::CONTENT_LENGTH, verified.size_bytes.to_string())
            .body(Body::empty())
            .unwrap());
    }
    Ok(builder
        .header(header::CONTENT_LENGTH, verified.size_bytes.to_string())
        .body(stream_file_body(file, verified.size_bytes))
        .unwrap())
}

#[cfg(test)]
mod tests {
    use super::*;
    use http_body_util::BodyExt;

    #[tokio::test]
    async fn ota_stream_keeps_the_open_file_when_the_release_is_replaced() {
        let dir = tempfile::tempdir().unwrap();
        let binary = dir.path().join("asbuildo.apk");
        let original = b"signed release";
        std::fs::write(&binary, original).unwrap();
        std::fs::write(
            dir.path().join("apk-info.json"),
            serde_json::json!({
                "version_name": "2.1.7",
                "version_code": 20107,
                "size_bytes": original.len(),
                "sha256": asbuildo_core::ota::sha256_hex_lower(original),
            })
            .to_string(),
        )
        .unwrap();
        let (open_file, manifest) = resolve_verified_artifact(
            &[dir.path().to_path_buf()],
            &["asbuildo.apk"],
            &["apk-info.json"],
            "/apk",
            "android-apk",
        )
        .await
        .unwrap();

        std::fs::rename(&binary, dir.path().join("previous.apk")).unwrap();
        std::fs::write(&binary, b"newer release!").unwrap();
        let body = stream_file_body(open_file, manifest.size_bytes);
        assert_eq!(body.collect().await.unwrap().to_bytes().as_ref(), original);
    }
}
