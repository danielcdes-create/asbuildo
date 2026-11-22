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
use std::path::{Path, PathBuf};
use std::sync::Arc;

fn candidate_ota_dirs(state: &AppState) -> Vec<PathBuf> {
    if let Some(explicit) = &state.ota_dir {
        return vec![explicit.clone()];
    }
    let mut dirs = Vec::new();
    if let Ok(env_dir) = std::env::var("ASBUILDO_APK_DIR") {
        let trimmed = env_dir.trim();
        if !trimmed.is_empty() {
            dirs.push(PathBuf::from(trimmed));
        }
    }
    dirs.push(state.config.root_dir.join("apk"));
    dirs.push(state.config.root_dir.join("artifacts"));
    dirs
}

async fn load_verified_artifact(
    dirs: &[PathBuf],
    binary_names: &[&str],
    manifest_names: &[&str],
    default_download_path: &str,
) -> Result<(Vec<u8>, OtaReleaseManifest), AppError> {
    let mut found_any_manifest = false;
    let mut last_integrity_error: Option<String> = None;

    for dir in dirs {
        let mut manifest_path: Option<PathBuf> = None;
        for mname in manifest_names {
            let p = dir.join(mname);
            if tokio::fs::metadata(&p).await.is_ok_and(|m| m.is_file()) {
                manifest_path = Some(p);
                break;
            }
        }
        let Some(mpath) = manifest_path else {
            continue;
        };
        found_any_manifest = true;

        let raw_manifest = tokio::fs::read_to_string(&mpath)
            .await
            .map_err(|_| AppError::service_unavailable("Manifesto OTA indisponível."))?;
        let parsed = parse_ota_manifest_json(&raw_manifest, default_download_path)
            .map_err(|e| AppError::service_unavailable(&e))?;

        let mut binary_path: Option<PathBuf> = None;
        for bname in binary_names {
            let p: PathBuf = Path::new(dir).join(bname);
            if tokio::fs::metadata(&p).await.is_ok_and(|m| m.is_file()) {
                binary_path = Some(p);
                break;
            }
        }
        let Some(bpath) = binary_path else {
            last_integrity_error =
                Some("Pacote binário OTA ausente para o manifesto publicado.".to_string());
            continue;
        };

        let bytes = tokio::fs::read(&bpath)
            .await
            .map_err(|_| AppError::service_unavailable("Falha ao ler binário OTA."))?;
        match verify_binary_against_manifest(&bytes, &parsed) {
            Ok(verified) => return Ok((bytes, verified)),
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
    let (_bytes, verified) = load_verified_artifact(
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
    let (bytes, verified) = load_verified_artifact(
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
        .header("x-content-sha256", &verified.sha256)
        .header(header::CONTENT_LENGTH, bytes.len().to_string());

    if method == Method::HEAD {
        return Ok(builder.body(Body::empty()).unwrap());
    }
    Ok(builder.body(Body::from(bytes)).unwrap())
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
    let (_bytes, verified) = load_verified_artifact(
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
    let (bytes, verified) = load_verified_artifact(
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
        .header("x-content-sha256", &verified.sha256)
        .header(header::CONTENT_LENGTH, bytes.len().to_string());

    if method == Method::HEAD {
        return Ok(builder.body(Body::empty()).unwrap());
    }
    Ok(builder.body(Body::from(bytes)).unwrap())
}
