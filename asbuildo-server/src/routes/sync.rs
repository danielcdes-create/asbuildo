use crate::{
    error::AppError,
    routes::{extract_peer_ip, no_store_json, read_json_body, AppState},
    security::{resolve_sync_authorization_with_ring, SyncAuthMode, AI_BODY_TIMEOUT_MS},
    store::{PutSessionOpts, SyncBackend, SYNC_BODY_MAX_BYTES, SYNC_BODY_MAX_BYTES_MEDIA},
};
use asbuildo_core::{
    session::{is_safe_session_id, normalize_deleted_media, parse_session_file_value},
    APP_VERSION,
};
use axum::{
    body::Body,
    extract::{Path as AxumPath, Query, Request, State},
    http::{HeaderMap, Method, StatusCode},
    response::Response,
};
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::Arc;
use std::time::Duration;

pub const ASSET_UPLOAD_MAX_BYTES: usize = (16 * 1024 * 1024_usize).div_ceil(3) * 4 + 16_384;

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncQuery {
    pub include_photo: Option<String>,
}

impl SyncQuery {
    pub fn include_photo_flag(&self) -> bool {
        matches!(self.include_photo.as_deref(), Some("1" | "true"))
    }
}

fn sync_unauth_discriminator(peer_ip: std::net::IpAddr, headers: &HeaderMap) -> String {
    if !crate::security::is_loopback_ip(peer_ip) {
        return format!("sync_unauth:{peer_ip}");
    }
    if let Some(xff) = headers
        .get("x-forwarded-for")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.split(',').next())
        .map(str::trim)
        .filter(|s| !s.is_empty() && s.len() <= 64)
    {
        return format!("sync_unauth:{peer_ip}:xff:{xff}");
    }
    if let Some(login) = headers
        .get("tailscale-user-login")
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .filter(|s| !s.is_empty() && s.len() <= 120)
    {
        return format!("sync_unauth:{peer_ip}:ts:{login}");
    }
    format!("sync_unauth:{peer_ip}")
}

fn enforce_sync_unauth_rate_limit(
    state: &AppState,
    peer_ip: std::net::IpAddr,
    headers: &HeaderMap,
) -> Result<(), AppError> {
    let key = sync_unauth_discriminator(peer_ip, headers);
    if let Err(retry_secs) = state.sync_auth_limiter.check(&key, false) {
        return Err(AppError::rate_limited(
            retry_secs,
            "Muitas tentativas de autenticação de sync. Aguarde e tente novamente.",
        ));
    }
    Ok(())
}

fn require_sync_store_and_auth<'a>(
    state: &'a AppState,
    peer_ip: std::net::IpAddr,
    headers: &HeaderMap,
) -> Result<(&'a SyncBackend, SyncAuthMode), AppError> {
    if !state.config.sync_enabled {
        return Err(AppError::service_unavailable(
            "Sync desligado. Defina ASBUILDO_SYNC_TOKEN (≥ 16 caracteres) no .env.",
        ));
    }
    let Some(store) = state.sync_store.as_ref() else {
        return Err(AppError::service_unavailable(
            "Sync desligado. Defina ASBUILDO_SYNC_TOKEN (≥ 16 caracteres) no .env.",
        ));
    };
    let Some(mode) = resolve_sync_authorization_with_ring(
        peer_ip,
        headers,
        &state.config.sync_token,
        state.config.lan_mode,
        &state.session_ring,
        state.config.tailscale_host.as_deref(),
        &state.config.tailscale_allowed_users,
    ) else {
        enforce_sync_unauth_rate_limit(state, peer_ip, headers)?;
        return Err(AppError::unauthorized("Token de sync ausente ou inválido."));
    };
    Ok((store, mode))
}

pub async fn get_sync_status(
    State(state): State<Arc<AppState>>,
    req: Request,
) -> Result<Response, AppError> {
    let peer_ip = extract_peer_ip(&req);
    let headers = req.headers();

    if !state.config.sync_enabled {
        return Ok(no_store_json(
            StatusCode::OK,
            json!({
                "ok": true,
                "syncEnabled": false,
                "appVersion": APP_VERSION,
                "lanMode": state.config.lan_mode,
                "entryCount": 0,
                "listenHint": "Defina ASBUILDO_SYNC_TOKEN (≥ 16 caracteres) no .env do PC.",
            }),
        ));
    }

    let Some(mode) = resolve_sync_authorization_with_ring(
        peer_ip,
        headers,
        &state.config.sync_token,
        state.config.lan_mode,
        &state.session_ring,
        state.config.tailscale_host.as_deref(),
        &state.config.tailscale_allowed_users,
    ) else {
        enforce_sync_unauth_rate_limit(&state, peer_ip, headers)?;
        return Err(AppError::unauthorized("Token de sync ausente ou inválido."));
    };

    let mut entry_count = 0usize;
    let store_kind = state
        .sync_store
        .as_ref()
        .map(SyncBackend::kind)
        .unwrap_or("none");
    let disk_fallback_active = state.config.mongo_uri.is_some() && store_kind == "disk";
    if let Some(store) = state.sync_store.as_ref() {
        let lib = store.read_library().await?;
        entry_count = lib
            .get("entries")
            .and_then(Value::as_array)
            .map(Vec::len)
            .unwrap_or(0);
    }

    let session_auth = mode != SyncAuthMode::Token;
    let hint = if disk_fallback_active {
        "Contingência ativa em disco local (.asbuildo-data/); reimporte ao restaurar o MongoDB."
    } else if session_auth {
        "Conectado ao Atlas automaticamente (sessão segura / Tailscale)."
    } else {
        "Pronto para enviar/puxar ambientes neste PC."
    };

    Ok(no_store_json(
        StatusCode::OK,
        json!({
            "ok": true,
            "syncEnabled": true,
            "sessionAuth": session_auth,
            "appVersion": APP_VERSION,
            "lanMode": state.config.sync_lan_mode,
            "entryCount": entry_count,
            "storeKind": store_kind,
            "diskFallbackActive": disk_fallback_active,
            "listenHint": hint,
        }),
    ))
}

pub async fn get_sync_library(
    State(state): State<Arc<AppState>>,
    req: Request,
) -> Result<Response, AppError> {
    let peer_ip = extract_peer_ip(&req);
    let (store, _) = require_sync_store_and_auth(&state, peer_ip, req.headers())?;
    let library = store.read_library().await?;
    let mut projects_by_id = std::collections::BTreeMap::<String, Value>::new();
    if let Some(cat_projects) = library.get("projects").and_then(Value::as_array) {
        for p in cat_projects {
            let Some(pid) = p
                .get("id")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
            else {
                continue;
            };
            let pname = p
                .get("name")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .unwrap_or(pid);
            let mut item = json!({
                "id": pid,
                "name": pname,
                "roomCount": 0_u64,
                "updatedAt": "",
            });
            if let Some(arch) = p.get("archived").and_then(Value::as_bool) {
                if let Some(obj) = item.as_object_mut() {
                    obj.insert("archived".into(), json!(arch));
                }
            }
            projects_by_id.insert(pid.to_string(), item);
        }
    }
    if let Some(entries) = library.get("entries").and_then(Value::as_array) {
        for e in entries {
            let Some(pid) = e
                .get("projectId")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
            else {
                continue;
            };
            let pname = e
                .get("projectName")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
                .unwrap_or(pid);
            let upd = e.get("updatedAt").and_then(Value::as_str).unwrap_or("");
            let item = projects_by_id.entry(pid.to_string()).or_insert_with(|| {
                json!({
                    "id": pid,
                    "name": pname,
                    "roomCount": 0_u64,
                    "updatedAt": upd,
                })
            });
            if let Some(obj) = item.as_object_mut() {
                let c = obj.get("roomCount").and_then(Value::as_u64).unwrap_or(0) + 1;
                obj.insert("roomCount".into(), json!(c));
                if obj.get("updatedAt").and_then(Value::as_str).unwrap_or("") < upd {
                    obj.insert("updatedAt".into(), json!(upd));
                }
            }
        }
    }
    let projects: Vec<Value> = projects_by_id.into_values().collect();
    Ok(no_store_json(
        StatusCode::OK,
        json!({ "ok": true, "library": library, "projects": projects }),
    ))
}

pub async fn get_sync_snapshots(
    State(state): State<Arc<AppState>>,
    req: Request,
) -> Result<Response, AppError> {
    let peer_ip = extract_peer_ip(&req);
    let (store, _) = require_sync_store_and_auth(&state, peer_ip, req.headers())?;
    let items = store.list_snapshots().await?;
    Ok(no_store_json(
        StatusCode::OK,
        json!({ "ok": true, "items": items }),
    ))
}

pub async fn handle_sync_snapshot_by_id(
    State(state): State<Arc<AppState>>,
    AxumPath(snap_id): AxumPath<String>,
    req: Request,
) -> Result<Response, AppError> {
    let peer_ip = extract_peer_ip(&req);
    let method = req.method().clone();
    let headers = req.headers().clone();
    let (store, _) = require_sync_store_and_auth(&state, peer_ip, &headers)?;

    match method {
        Method::DELETE => {
            let del = store.delete_snapshot(&snap_id).await?;
            Ok(no_store_json(
                StatusCode::OK,
                json!({ "ok": true, "id": del["id"] }),
            ))
        }
        Method::PUT => {
            let body = read_json_body(
                req.into_body(),
                &headers,
                SYNC_BODY_MAX_BYTES,
                Duration::from_millis(state.body_timeout_ms),
            )
            .await?;
            if !is_safe_session_id(&snap_id)
                || body.get("id").and_then(Value::as_str) != Some(snap_id.as_str())
            {
                return Err(AppError::bad_request("ID da URL e do snapshot não batem."));
            }
            let put = store.put_snapshot(&body).await?;
            Ok(no_store_json(
                StatusCode::OK,
                json!({ "ok": true, "id": put["id"] }),
            ))
        }
        _ => Err(AppError::status_msg(
            StatusCode::METHOD_NOT_ALLOWED,
            "Method not allowed",
        )),
    }
}

pub async fn handle_sync_catalog(
    State(state): State<Arc<AppState>>,
    req: Request,
) -> Result<Response, AppError> {
    let peer_ip = extract_peer_ip(&req);
    let method = req.method().clone();
    let headers = req.headers().clone();
    let (store, _) = require_sync_store_and_auth(&state, peer_ip, &headers)?;

    match method {
        Method::GET => {
            let items = store.get_catalog().await?;
            Ok(no_store_json(
                StatusCode::OK,
                json!({ "ok": true, "items": items }),
            ))
        }
        Method::PUT => {
            let body = read_json_body(
                req.into_body(),
                &headers,
                256 * 1024,
                Duration::from_millis(state.body_timeout_ms),
            )
            .await?;
            let normalized_body = if body.is_object() { body } else { json!({}) };
            let items = store.put_catalog(&normalized_body).await?;
            Ok(no_store_json(
                StatusCode::OK,
                json!({ "ok": true, "items": items }),
            ))
        }
        _ => Err(AppError::status_msg(
            StatusCode::METHOD_NOT_ALLOWED,
            "Method not allowed",
        )),
    }
}

pub async fn handle_sync_session_by_id(
    State(state): State<Arc<AppState>>,
    AxumPath(session_id): AxumPath<String>,
    Query(query): Query<SyncQuery>,
    req: Request,
) -> Result<Response, AppError> {
    let peer_ip = extract_peer_ip(&req);
    let method = req.method().clone();
    let headers = req.headers().clone();
    let include_photo = query.include_photo_flag();
    let (store, _) = require_sync_store_and_auth(&state, peer_ip, &headers)?;

    match method {
        Method::GET => {
            let _permit = if include_photo {
                Some(
                    state
                        .media_download_gate
                        .acquire()
                        .await
                        .map_err(|_| AppError::service_unavailable("Servidor encerrando."))?,
                )
            } else {
                None
            };
            let mut env = store.get_session(&session_id, include_photo).await?;
            if let Some(obj) = env.as_object_mut() {
                obj.insert("ok".into(), json!(true));
            }
            Ok(no_store_json(StatusCode::OK, env))
        }
        Method::DELETE => {
            let del = store.delete_session(&session_id).await?;
            let _ = state.photo_jobs.purge_session(&session_id).await;
            Ok(no_store_json(
                StatusCode::OK,
                json!({ "ok": true, "id": del["id"] }),
            ))
        }
        Method::PUT => {
            let body_stream: Body = req.into_body();
            let timeout = Duration::from_millis(state.body_timeout_ms);
            let max_bytes = if include_photo {
                SYNC_BODY_MAX_BYTES_MEDIA
            } else {
                SYNC_BODY_MAX_BYTES
            };
            let _gate = if include_photo {
                Some(state.media_upload_gate.lock().await)
            } else {
                None
            };
            let body = read_json_body(body_stream, &headers, max_bytes, timeout).await?;
            let parsed = parse_session_file_value(&body)?;
            let body_sid = parsed.get("id").and_then(Value::as_str).unwrap_or("");
            if !is_safe_session_id(&session_id) || body_sid != session_id {
                return Err(AppError::bad_request("ID da URL e da sessão não batem."));
            }
            let opts = PutSessionOpts {
                library_meta: body.get("libraryMeta").cloned(),
                prune_media: include_photo,
                media_sync_mode: body
                    .get("mediaSyncMode")
                    .and_then(Value::as_str)
                    .filter(|&m| m == "merge")
                    .map(str::to_string),
                deleted_media: normalize_deleted_media(body.get("deletedMedia")),
            };

            let put = store.put_session(&body, opts).await?;

            Ok(no_store_json(
                StatusCode::OK,
                json!({
                    "ok": true,
                    "id": put["id"],
                    "entry": put["entry"],
                    "serverRevision": put["serverRevision"],
                    "measurementMediaAvailability": put["measurementMediaAvailability"],
                }),
            ))
        }
        _ => Err(AppError::status_msg(
            StatusCode::METHOD_NOT_ALLOWED,
            "Method not allowed",
        )),
    }
}

pub async fn handle_sync_measurement_asset(
    State(state): State<Arc<AppState>>,
    AxumPath((session_id, asset_id)): AxumPath<(String, String)>,
    req: Request,
) -> Result<Response, AppError> {
    let peer_ip = extract_peer_ip(&req);
    let method = req.method().clone();
    let headers = req.headers().clone();
    let (store, _) = require_sync_store_and_auth(&state, peer_ip, &headers)?;

    match method {
        Method::PUT => {
            let _gate = state.media_upload_gate.lock().await;
            let body = read_json_body(
                req.into_body(),
                &headers,
                ASSET_UPLOAD_MAX_BYTES,
                Duration::from_millis(AI_BODY_TIMEOUT_MS),
            )
            .await?;
            let res = store
                .put_measurement_asset(&session_id, &asset_id, &body)
                .await?;
            Ok(no_store_json(StatusCode::OK, res))
        }
        Method::GET => {
            let _dl_permit =
                tokio::time::timeout(Duration::from_secs(30), state.media_download_gate.acquire())
                    .await
                    .map_err(|_| {
                        AppError::rate_limited(1, "Downloads de mídia simultâneos em limite.")
                    })?
                    .map_err(|_| {
                        AppError::service_unavailable("Semáforo de mídia indisponível.")
                    })?;
            let res = store.get_measurement_asset(&session_id, &asset_id).await?;
            Ok(no_store_json(StatusCode::OK, res))
        }
        _ => Err(AppError::status_msg(
            StatusCode::METHOD_NOT_ALLOWED,
            "Method not allowed",
        )),
    }
}

pub async fn get_sync_tuya_credentials(
    State(state): State<Arc<AppState>>,
    req: Request,
) -> Result<Response, AppError> {
    if req.method() != Method::GET {
        return Err(AppError::status_msg(
            StatusCode::METHOD_NOT_ALLOWED,
            "Method not allowed",
        ));
    }
    if !state.config.sync_enabled {
        return Err(AppError::service_unavailable(
            "Sync desligado. Defina ASBUILDO_SYNC_TOKEN (≥ 16 caracteres) no .env.",
        ));
    }
    let peer_ip = extract_peer_ip(&req);
    let headers = req.headers();
    let Some(mode) = resolve_sync_authorization_with_ring(
        peer_ip,
        headers,
        &state.config.sync_token,
        false, // nunca autoriza por cookie de LAN aberta; exige Tailscale Serve autenticado ou Token de Sync
        &state.session_ring,
        state.config.tailscale_host.as_deref(),
        &state.config.tailscale_allowed_users,
    ) else {
        enforce_sync_unauth_rate_limit(&state, peer_ip, headers)?;
        return Err(AppError::unauthorized(
            "Token de sync ou identidade Tailscale ausente.",
        ));
    };
    if !matches!(mode, SyncAuthMode::Tailscale | SyncAuthMode::Token) {
        return Err(AppError::unauthorized(
            "Autorização insuficiente para credenciais da trena.",
        ));
    }
    let creds = crate::config::read_tuya_recon_credentials(&state.config.root_dir);
    if !creds.configured {
        return Err(AppError::not_found(
            "Credenciais da trena D9 Pro não configuradas em tools/tuya-recon/.env.",
        ));
    }
    Ok(no_store_json(
        StatusCode::OK,
        json!({
            "ok": true,
            "uuid": creds.uuid,
            "localKey": creds.local_key,
            "deviceId": creds.device_id,
            "address": creds.address,
            "category": creds.category,
            "productId": creds.product_id,
        }),
    ))
}

pub async fn sync_fallback(
    State(state): State<Arc<AppState>>,
    req: Request,
) -> Result<Response, AppError> {
    let peer_ip = extract_peer_ip(&req);
    let _ = require_sync_store_and_auth(&state, peer_ip, req.headers())?;
    Err(AppError::not_found("Rota de sync desconhecida."))
}
