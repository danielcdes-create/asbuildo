use crate::{
    error::AppError,
    routes::{no_store_json, AppState},
};
use asbuildo_core::ota::{
    build_ota_info_json, parse_ota_manifest_json, verify_binary_against_manifest,
    OtaReleaseManifest,
};
use axum::{
    body::Body,
    extract::{Request, State},
    http::{header, Method, StatusCode},
    response::Response,
};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::UNIX_EPOCH;
use tokio::io::AsyncReadExt;
use tokio::sync::Semaphore;

const STREAM_CHUNK_BYTES: usize = 64 * 1024;

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
struct OtaCacheKey {
    manifest_path: PathBuf,
    manifest_len: u64,
    manifest_mtime_ns: u128,
    binary_path: PathBuf,
    binary_len: u64,
    binary_mtime_ns: u128,
    default_download_path: String,
}

fn ota_manifest_cache() -> &'static Mutex<HashMap<OtaCacheKey, OtaReleaseManifest>> {
    static CACHE: OnceLock<Mutex<HashMap<OtaCacheKey, OtaReleaseManifest>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn ota_verify_semaphore() -> &'static Semaphore {
    static SEM: OnceLock<Semaphore> = OnceLock::new();
    SEM.get_or_init(|| Semaphore::new(2))
}

fn mtime_nanos(meta: &std::fs::Metadata) -> u128 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_nanos())
        .unwrap_or(0)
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
) -> Result<(PathBuf, OtaReleaseManifest), AppError> {
    let mut found_any_manifest = false;
    let mut last_integrity_error: Option<String> = None;

    for dir in dirs {
        let mut manifest_entry: Option<(PathBuf, std::fs::Metadata)> = None;
        for mname in manifest_names {
            let p = dir.join(mname);
            if let Ok(meta) = tokio::fs::metadata(&p).await {
                if meta.is_file() {
                    manifest_entry = Some((p, meta));
                    break;
                }
            }
        }
        let Some((mpath, mmeta)) = manifest_entry else {
            continue;
        };
        found_any_manifest = true;

        let mut binary_entry: Option<(PathBuf, std::fs::Metadata)> = None;
        for bname in binary_names {
            let p: PathBuf = Path::new(dir).join(bname);
            if let Ok(meta) = tokio::fs::metadata(&p).await {
                if meta.is_file() {
                    binary_entry = Some((p, meta));
                    break;
                }
            }
        }
        let Some((bpath, bmeta)) = binary_entry else {
            last_integrity_error =
                Some("Pacote binário OTA ausente para o manifesto publicado.".to_string());
            continue;
        };

        let cache_key = OtaCacheKey {
            manifest_path: mpath.clone(),
            manifest_len: mmeta.len(),
            manifest_mtime_ns: mtime_nanos(&mmeta),
            binary_path: bpath.clone(),
            binary_len: bmeta.len(),
            binary_mtime_ns: mtime_nanos(&bmeta),
            default_download_path: default_download_path.to_string(),
        };

        if let Ok(guard) = ota_manifest_cache().lock() {
            if let Some(cached) = guard.get(&cache_key) {
                return Ok((bpath, cached.clone()));
            }
        }

        let _permit = ota_verify_semaphore()
            .acquire()
            .await
            .map_err(|_| AppError::service_unavailable("Verificação OTA indisponível."))?;

        if let Ok(guard) = ota_manifest_cache().lock() {
            if let Some(cached) = guard.get(&cache_key) {
                return Ok((bpath, cached.clone()));
            }
        }

        let raw_manifest = tokio::fs::read_to_string(&mpath)
            .await
            .map_err(|_| AppError::service_unavailable("Manifesto OTA indisponível."))?;
        let parsed = match parse_ota_manifest_json(&raw_manifest, default_download_path) {
            Ok(p) => p,
            Err(e) => {
                last_integrity_error = Some(e);
                continue;
            }
        };

        if parsed.size_bytes > 0 && bmeta.len() != parsed.size_bytes {
            last_integrity_error = Some(format!(
                "Tamanho do binário OTA ({}) difere do manifesto ({}).",
                bmeta.len(),
                parsed.size_bytes
            ));
            continue;
        }

        let bytes = tokio::fs::read(&bpath)
            .await
            .map_err(|_| AppError::service_unavailable("Falha ao ler binário OTA."))?;
        match verify_binary_against_manifest(&bytes, &parsed) {
            Ok(verified) => {
                if let Ok(mut guard) = ota_manifest_cache().lock() {
                    if guard.len() >= 16 {
                        guard.clear();
                    }
                    guard.insert(cache_key, verified.clone());
                }
                return Ok((bpath, verified));
            }
            Err(err) => {
                last_integrity_error = Some(err);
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

async fn stream_file_body(path: &Path) -> Result<(u64, Body), AppError> {
    let file = tokio::fs::File::open(path)
        .await
        .map_err(|_| AppError::service_unavailable("Falha ao abrir binário OTA."))?;
    let meta = file
        .metadata()
        .await
        .map_err(|_| AppError::service_unavailable("Falha ao inspecionar binário OTA."))?;
    let len = meta.len();
    let stream = futures::stream::unfold(file, |mut f| async move {
        let mut buf = vec![0u8; STREAM_CHUNK_BYTES];
        match f.read(&mut buf).await {
            Ok(0) => None,
            Ok(n) => {
                buf.truncate(n);
                Some((Ok::<Vec<u8>, std::io::Error>(buf), f))
            }
            Err(e) => Some((Err(e), f)),
        }
    });
    Ok((len, Body::from_stream(stream)))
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
    let (_bpath, verified) = resolve_verified_artifact(
        &dirs,
        &["asbuildo-arm64.apk", "asbuildo.apk", "app-release.apk"],
        &[
            "apk-info.json",
            "asbuildo-arm64.manifest.json",
            "output-metadata.json",
        ],
        "/apk",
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
    let (bpath, verified) = resolve_verified_artifact(
        &dirs,
        &["asbuildo-arm64.apk", "asbuildo.apk", "app-release.apk"],
        &[
            "apk-info.json",
            "asbuildo-arm64.manifest.json",
            "output-metadata.json",
        ],
        "/apk",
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
    let (len, stream_body) = stream_file_body(&bpath).await?;
    Ok(builder
        .header(header::CONTENT_LENGTH, len.to_string())
        .body(stream_body)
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
    let (_bpath, verified) = resolve_verified_artifact(
        &dirs,
        &["asbuildo-windows-x64.exe", "asbuildo.exe"],
        &["exe-info.json", "asbuildo-windows-x64.manifest.json"],
        "/exe",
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
    let (bpath, verified) = resolve_verified_artifact(
        &dirs,
        &["asbuildo-windows-x64.exe", "asbuildo.exe"],
        &["exe-info.json", "asbuildo-windows-x64.manifest.json"],
        "/exe",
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
    let (len, stream_body) = stream_file_body(&bpath).await?;
    Ok(builder
        .header(header::CONTENT_LENGTH, len.to_string())
        .body(stream_body)
        .unwrap())
}
