use crate::{
    error::AppError,
    routes::{extract_peer_ip, no_store_json, read_json_body, AppState},
    security::{
        has_proxy_forwarding_headers, is_allowed_general_peer, is_loopback_http_host,
        is_tailscale_host, is_trusted_tailscale_user_request_with_policy, session_cookie_ok_ring,
        sync_token_from_headers, sync_token_matches,
    },
    services::xai::XaiError,
};
use asbuildo_core::{
    ai::{merge_analysis_into_scope, normalize_profile_hint},
    media::{
        image_validation_message, inspect_image_data_url, strip_image_metadata_checked,
        MAX_SAFE_IMAGE_BYTES,
    },
    MAX_WIDE_PHOTOS,
};
use axum::{
    body::Body,
    extract::{Path as AxumPath, Query, Request, State},
    http::{header, HeaderMap, Method, StatusCode},
    response::Response,
};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashSet;
use std::sync::Arc;
use std::time::Duration;

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JobQuery {
    pub session_id: Option<String>,
}

pub fn enforce_ai_or_session_network_gate(
    state: &AppState,
    peer_ip: std::net::IpAddr,
    headers: &HeaderMap,
) -> Result<(), AppError> {
    if headers.contains_key("tailscale-funnel-request") {
        return Err(AppError::forbidden(
            "Acesso público via Tailscale Funnel bloqueado.",
        ));
    }
    if !is_allowed_general_peer(peer_ip, state.config.lan_mode) {
        return Err(AppError::forbidden(
            "Recurso disponível somente na própria máquina.",
        ));
    }
    let host = headers.get(header::HOST).and_then(|v| v.to_str().ok());
    let direct_unproxied_loopback = crate::security::is_loopback_ip(peer_ip)
        && is_loopback_http_host(host)
        && !has_proxy_forwarding_headers(headers);
    let requires_identity_or_token = !state.config.lan_mode
        || has_proxy_forwarding_headers(headers)
        || is_tailscale_host(host)
        || headers.contains_key("tailscale-user-login")
        || (!state.config.tailscale_allowed_users.is_empty() && !direct_unproxied_loopback);
    if requires_identity_or_token
        && !direct_unproxied_loopback
        && !is_trusted_tailscale_user_request_with_policy(
            peer_ip,
            headers,
            state.config.tailscale_host.as_deref(),
            &state.config.tailscale_allowed_users,
        )
        && !sync_token_matches(&sync_token_from_headers(headers), &state.config.sync_token)
    {
        return Err(AppError::forbidden(
            "IA pelo Tailscale exige o token de sync (⚙ Ajustes → Sincronização).",
        ));
    }
    Ok(())
}

fn enforce_ai_session_and_rate_limit(
    state: &AppState,
    peer_ip: std::net::IpAddr,
    headers: &HeaderMap,
    is_job_poll: bool,
) -> Result<(), AppError> {
    enforce_ai_or_session_network_gate(state, peer_ip, headers)?;
    if !session_cookie_ok_ring(headers, &state.session_ring) {
        return Err(AppError::unauthorized(
            "Sessão local ausente ou expirada. Reabra o Asbuildo.",
        ));
    }
    let current_tok = state.session_ring.current();
    let subject = crate::security::rate_limit_subject_key_verified(
        peer_ip,
        headers,
        &current_tok,
        state.config.tailscale_host.as_deref(),
        &state.config.tailscale_allowed_users,
    );
    let bucket_key = format!("{subject}:{}", if is_job_poll { "poll" } else { "main" });
    if let Err(retry_secs) = state.rate_limiter.check(&bucket_key, is_job_poll) {
        return Err(AppError::rate_limited(
            retry_secs,
            "Muitas requisições locais. Aguarde e tente novamente.",
        ));
    }
    Ok(())
}

fn require_json_content_type_exact(headers: &HeaderMap) -> Result<(), AppError> {
    let ct = headers
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .split(';')
        .next()
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase();
    if ct != "application/json" {
        return Err(AppError::unsupported_media_type(
            "Use Content-Type: application/json.",
        ));
    }
    Ok(())
}

fn require_json_content_type_prefix(headers: &HeaderMap) -> Result<(), AppError> {
    let ct = headers
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    if !ct.to_ascii_lowercase().starts_with("application/json") {
        return Err(AppError::unsupported_media_type("Use application/json."));
    }
    Ok(())
}

fn require_safe_request_images(raw: Option<&Value>) -> Result<Vec<String>, AppError> {
    let Some(arr) = raw.and_then(Value::as_array) else {
        return Err(AppError::bad_request_code(
            "INVALID_IMAGE",
            "Envie ao menos uma imagem incorporada.",
        ));
    };
    if arr.is_empty() {
        return Err(AppError::bad_request_code(
            "INVALID_IMAGE",
            "Envie ao menos uma imagem incorporada.",
        ));
    }
    let mut unique_vals = Vec::new();
    let mut seen = HashSet::new();
    for item in arr {
        let Some(s) = item.as_str() else {
            return Err(AppError::bad_request_code(
                "INVALID_IMAGE",
                "Imagem inválida. Use somente JPEG, PNG, WebP ou GIF em data URL base64 válida.",
            ));
        };
        if seen.insert(s.to_string()) {
            unique_vals.push(s);
        }
    }
    if unique_vals.len() > MAX_WIDE_PHOTOS {
        return Err(AppError::bad_request_code(
            "TOO_MANY_IMAGES",
            format!("No máximo {MAX_WIDE_PHOTOS} imagens por análise."),
        ));
    }

    let mut cleaned = Vec::with_capacity(unique_vals.len());
    for raw_img in unique_vals {
        let inspected = inspect_image_data_url(raw_img, MAX_SAFE_IMAGE_BYTES).map_err(|e| {
            AppError::bad_request_code("INVALID_IMAGE", image_validation_message(&e))
        })?;
        let (stripped_url, _) = strip_image_metadata_checked(&inspected.data_url)
            .map_err(|e| AppError::bad_request_code("INVALID_IMAGE", e.to_string()))?;
        cleaned.push(stripped_url);
    }
    Ok(cleaned)
}

fn validate_diagnostics_value(val: &Value, depth: usize, nodes: &mut usize) -> bool {
    if depth > 12 {
        return false;
    }
    *nodes += 1;
    if *nodes > 1500 {
        return false;
    }
    match val {
        Value::Null | Value::Bool(_) => true,
        Value::Number(n) => n.as_f64().is_some_and(f64::is_finite),
        Value::String(s) => s.len() <= 8000,
        Value::Array(arr) => {
            arr.len() <= 200
                && arr
                    .iter()
                    .all(|item| validate_diagnostics_value(item, depth + 1, nodes))
        }
        Value::Object(map) => {
            map.len() <= 120
                && map.iter().all(|(k, v)| {
                    !k.is_empty()
                        && k.len() <= 120
                        && validate_diagnostics_value(v, depth + 1, nodes)
                })
        }
    }
}

fn map_xai_error(err: XaiError) -> AppError {
    match err.code {
        Some("INVALID_IMAGE") => AppError::bad_request_code("INVALID_IMAGE", err.message),
        Some("INVALID_PROFILE_HINT") => {
            AppError::bad_request_code("INVALID_PROFILE_HINT", err.message)
        }
        Some("XAI_NOT_CONFIGURED") => AppError::coded(
            StatusCode::SERVICE_UNAVAILABLE,
            "XAI_NOT_CONFIGURED",
            err.message,
        ),
        Some("XAI_BASE_URL_NOT_ALLOWED") => AppError::coded(
            StatusCode::SERVICE_UNAVAILABLE,
            "XAI_BASE_URL_NOT_ALLOWED",
            err.message,
        ),
        Some("AI_TIMEOUT") => AppError::gateway_timeout("AI_TIMEOUT", err.message),
        Some(other) => AppError::coded(StatusCode::INTERNAL_SERVER_ERROR, other, err.message),
        None => AppError::status_msg(StatusCode::INTERNAL_SERVER_ERROR, err.message),
    }
}

pub async fn get_ai_status(
    State(state): State<Arc<AppState>>,
    req: Request,
) -> Result<Response, AppError> {
    let peer_ip = extract_peer_ip(&req);
    enforce_ai_session_and_rate_limit(&state, peer_ip, req.headers(), false)?;

    let cfg = &state.config.xai;
    let mut obj = json!({
        "configured": cfg.configured,
        "endpoint": if cfg.custom_base_url { "custom-https" } else { "xai-default" },
        "chatModel": cfg.chat_model,
        "imageModel": cfg.image_model,
        "message": if cfg.configured {
            "xAI configurado (chave presente no servidor)."
        } else {
            "XAI_API_KEY ausente — use perfil/módulos manuais."
        },
    });
    if let Some(warn) = &cfg.config_warning {
        obj["warning"] = json!(warn);
    }
    Ok(no_store_json(StatusCode::OK, obj))
}

pub async fn post_ai_clarify(
    State(state): State<Arc<AppState>>,
    req: Request,
) -> Result<Response, AppError> {
    let peer_ip = extract_peer_ip(&req);
    let headers = req.headers().clone();
    enforce_ai_session_and_rate_limit(&state, peer_ip, &headers, false)?;
    let _permit = state
        .ai_gate
        .try_acquire()
        .ok_or_else(|| AppError::rate_limited(1, "Limite de análises simultâneas atingido."))?;

    require_json_content_type_exact(&headers)?;
    let body = read_json_body(
        req.into_body(),
        &headers,
        state.ai_body_max_bytes,
        Duration::from_millis(state.body_timeout_ms),
    )
    .await?;

    let candidate = body
        .get("dataUrl")
        .filter(|v| !v.is_null() && v.as_str() != Some(""))
        .or_else(|| body.get("image"))
        .cloned()
        .unwrap_or(Value::Null);
    let imgs = require_safe_request_images(Some(&json!([candidate])))?;

    let fut = state
        .xai_client
        .clarify_photo_to_line_drawing(&state.config.xai, &imgs[0], None);
    let mut res = tokio::time::timeout(Duration::from_millis(state.upstream_timeout_ms), fut)
        .await
        .map_err(|_| AppError::gateway_timeout("AI_TIMEOUT", "Tempo limite da xAI excedido."))?
        .map_err(map_xai_error)?;

    if let Some(obj) = res.as_object_mut() {
        obj.insert("ok".into(), json!(true));
    }
    Ok(no_store_json(StatusCode::OK, res))
}

pub async fn post_ai_analyze(
    State(state): State<Arc<AppState>>,
    req: Request,
) -> Result<Response, AppError> {
    let peer_ip = extract_peer_ip(&req);
    let headers = req.headers().clone();
    enforce_ai_session_and_rate_limit(&state, peer_ip, &headers, false)?;
    let _permit = state
        .ai_gate
        .try_acquire()
        .ok_or_else(|| AppError::rate_limited(1, "Limite de análises simultâneas atingido."))?;

    require_json_content_type_exact(&headers)?;
    let body = read_json_body(
        req.into_body(),
        &headers,
        state.ai_body_max_bytes,
        Duration::from_millis(state.body_timeout_ms),
    )
    .await?;

    let raw_imgs = body.get("images").or_else(|| body.get("dataUrls"));
    let imgs = require_safe_request_images(raw_imgs)?;
    let hint = normalize_profile_hint(body.get("profileHint"))?;

    let fut =
        state
            .xai_client
            .analyze_line_drawings_for_scope(&state.config.xai, &imgs, hint.as_deref());
    let mut res = tokio::time::timeout(Duration::from_millis(state.upstream_timeout_ms), fut)
        .await
        .map_err(|_| AppError::gateway_timeout("AI_TIMEOUT", "Tempo limite da xAI excedido."))?
        .map_err(map_xai_error)?;

    if let Some(obj) = res.as_object_mut() {
        obj.insert("ok".into(), json!(true));
    }
    Ok(no_store_json(StatusCode::OK, res))
}

pub async fn post_ai_diagnostics(
    State(state): State<Arc<AppState>>,
    req: Request,
) -> Result<Response, AppError> {
    let peer_ip = extract_peer_ip(&req);
    let headers = req.headers().clone();
    enforce_ai_session_and_rate_limit(&state, peer_ip, &headers, false)?;
    let _permit = state
        .ai_gate
        .try_acquire()
        .ok_or_else(|| AppError::rate_limited(1, "Limite de análises simultâneas atingido."))?;

    require_json_content_type_exact(&headers)?;
    let body = read_json_body(
        req.into_body(),
        &headers,
        256 * 1024,
        Duration::from_millis(state.body_timeout_ms),
    )
    .await?;

    let payload = body
        .get("diagnostics")
        .or_else(|| body.get("payload"))
        .unwrap_or(&body);
    let mut node_count = 0usize;
    if !payload.is_object() || !validate_diagnostics_value(payload, 0, &mut node_count) {
        return Err(AppError::bad_request_code(
            "INVALID_DIAGNOSTICS_PAYLOAD",
            "Payload determinístico de diagnóstico inválido.",
        ));
    }

    let fut = state
        .xai_client
        .synthesize_technical_diagnostics(&state.config.xai, payload);
    let mut res = tokio::time::timeout(Duration::from_millis(state.upstream_timeout_ms), fut)
        .await
        .map_err(|_| AppError::gateway_timeout("AI_TIMEOUT", "Tempo limite da xAI excedido."))?
        .map_err(map_xai_error)?;

    if let Some(obj) = res.as_object_mut() {
        obj.insert("ok".into(), json!(true));
    }
    Ok(no_store_json(StatusCode::OK, res))
}

pub async fn post_ai_pipeline(
    State(state): State<Arc<AppState>>,
    req: Request,
) -> Result<Response, AppError> {
    let peer_ip = extract_peer_ip(&req);
    let headers = req.headers().clone();
    enforce_ai_session_and_rate_limit(&state, peer_ip, &headers, false)?;
    let _permit = state
        .ai_gate
        .try_acquire()
        .ok_or_else(|| AppError::rate_limited(1, "Limite de análises simultâneas atingido."))?;

    require_json_content_type_exact(&headers)?;
    let body = read_json_body(
        req.into_body(),
        &headers,
        state.ai_body_max_bytes,
        Duration::from_millis(state.body_timeout_ms),
    )
    .await?;

    let supplied_val = body
        .get("images")
        .or_else(|| body.get("dataUrls"))
        .cloned()
        .unwrap_or_else(|| json!([]));
    let Some(supplied_arr) = supplied_val.as_array() else {
        return Err(AppError::bad_request_code(
            "INVALID_IMAGE",
            "images deve ser uma lista.",
        ));
    };

    let mut combined = Vec::new();
    if let Some(wp) = body
        .get("widePhoto")
        .filter(|v| !v.is_null() && v.as_str() != Some(""))
    {
        combined.push(wp.clone());
    }
    combined.extend(supplied_arr.iter().cloned());

    let unique = require_safe_request_images(Some(&Value::Array(combined)))?;
    let hint = normalize_profile_hint(body.get("profileHint"))?;
    let skip_imagine = body
        .get("skipImagine")
        .and_then(Value::as_bool)
        .unwrap_or(false);

    let fut = state.xai_client.run_photo_scope_pipeline(
        &state.config.xai,
        &unique,
        hint.as_deref(),
        skip_imagine,
    );
    let mut res = tokio::time::timeout(Duration::from_millis(state.upstream_timeout_ms), fut)
        .await
        .map_err(|_| AppError::gateway_timeout("AI_TIMEOUT", "Tempo limite da xAI excedido."))?;

    let is_ok = res.get("ok").and_then(Value::as_bool) == Some(true);
    if is_ok && res.get("analysis").is_some_and(Value::is_object) {
        let analysis = res["analysis"].clone();
        let apply_profile = body
            .get("applyProfile")
            .and_then(Value::as_bool)
            .unwrap_or(false);
        let suggested_scope = match body.get("currentScope").filter(|v| !v.is_null()) {
            Some(cur) => merge_analysis_into_scope(Some(cur), &analysis, apply_profile),
            None => merge_analysis_into_scope(None, &analysis, true),
        };
        res["suggestedScope"] = suggested_scope;
    }

    let status = if is_ok {
        StatusCode::OK
    } else {
        match res.get("code").and_then(Value::as_str) {
            Some("INVALID_IMAGE" | "INVALID_PROFILE_HINT") => StatusCode::BAD_REQUEST,
            _ => StatusCode::BAD_GATEWAY,
        }
    };
    Ok(no_store_json(status, res))
}

pub async fn create_measurement_photo_job(
    State(state): State<Arc<AppState>>,
    req: Request,
) -> Result<Response, AppError> {
    let peer_ip = extract_peer_ip(&req);
    let headers = req.headers().clone();
    enforce_ai_session_and_rate_limit(&state, peer_ip, &headers, false)?;
    require_json_content_type_prefix(&headers)?;

    let (body, mut job) = {
        let _upload_permit = state.media_upload_gate.lock().await;
        let body = read_json_body(
            req.into_body(),
            &headers,
            crate::routes::sync::ASSET_UPLOAD_MAX_BYTES,
            Duration::from_millis(state.body_timeout_ms),
        )
        .await?;
        let job = state.photo_jobs.create(&body, &state.config.xai).await?;
        (body, job)
    };
    let _ = body;
    if let Some(obj) = job.as_object_mut() {
        obj.insert("ok".into(), json!(true));
    }
    Ok(no_store_json(StatusCode::ACCEPTED, job))
}

pub async fn handle_measurement_photo_job_by_id(
    State(state): State<Arc<AppState>>,
    AxumPath(request_id): AxumPath<String>,
    Query(query): Query<JobQuery>,
    req: Request,
) -> Result<Response, AppError> {
    let peer_ip = extract_peer_ip(&req);
    let method = req.method().clone();
    let is_poll = method == Method::GET;
    enforce_ai_session_and_rate_limit(&state, peer_ip, req.headers(), is_poll)?;

    let sid = query.session_id.as_deref().unwrap_or("");
    match method {
        Method::DELETE => {
            let cancelled = state.photo_jobs.cancel(sid, &request_id).await?;
            let mut out = json!({ "ok": true });
            if let Some(Value::Object(map)) = cancelled {
                if let Some(obj) = out.as_object_mut() {
                    for (k, v) in map {
                        obj.insert(k, v);
                    }
                }
            }
            Ok(no_store_json(StatusCode::OK, out))
        }
        Method::GET => {
            let mut job = state
                .photo_jobs
                .get(sid, &request_id, &state.config.xai)
                .await?;
            if let Some(obj) = job.as_object_mut() {
                obj.insert("ok".into(), json!(true));
            }
            Ok(no_store_json(StatusCode::OK, job))
        }
        _ => Err(AppError::status_msg(
            StatusCode::METHOD_NOT_ALLOWED,
            "Method not allowed",
        )),
    }
}

pub async fn ack_measurement_photo_job(
    State(state): State<Arc<AppState>>,
    AxumPath(request_id): AxumPath<String>,
    Query(query): Query<JobQuery>,
    req: Request,
) -> Result<Response, AppError> {
    let peer_ip = extract_peer_ip(&req);
    let headers = req.headers().clone();
    enforce_ai_session_and_rate_limit(&state, peer_ip, &headers, false)?;

    let mut sid = query.session_id.unwrap_or_default();
    if sid.is_empty() {
        let body = read_json_body(
            req.into_body(),
            &headers,
            4096,
            Duration::from_millis(state.body_timeout_ms),
        )
        .await
        .unwrap_or_else(|_| json!({}));
        if let Some(s) = body.get("sessionId").and_then(Value::as_str) {
            sid = s.to_string();
        }
    }
    let mut job = state.photo_jobs.ack(&sid, &request_id).await?;
    if let Some(obj) = job.as_object_mut() {
        obj.insert("ok".into(), json!(true));
    }
    Ok(no_store_json(StatusCode::OK, job))
}

pub async fn get_measurement_photo_job_result(
    State(state): State<Arc<AppState>>,
    AxumPath(request_id): AxumPath<String>,
    Query(query): Query<JobQuery>,
    req: Request,
) -> Result<Response, AppError> {
    let peer_ip = extract_peer_ip(&req);
    enforce_ai_session_and_rate_limit(&state, peer_ip, req.headers(), true)?;

    let sid = query.session_id.as_deref().unwrap_or("");
    let res = state.photo_jobs.result(sid, &request_id).await?;

    Ok(Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, res.mime)
        .header(header::CACHE_CONTROL, "no-store")
        .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff")
        .header(header::CONTENT_LENGTH, res.bytes.len().to_string())
        .body(Body::from(res.bytes))
        .unwrap())
}

pub async fn ai_fallback(
    State(state): State<Arc<AppState>>,
    req: Request,
) -> Result<Response, AppError> {
    let peer_ip = extract_peer_ip(&req);
    enforce_ai_session_and_rate_limit(&state, peer_ip, req.headers(), false)?;
    if req.method() != Method::POST {
        return Err(AppError::status_msg(
            StatusCode::METHOD_NOT_ALLOWED,
            "Method not allowed",
        ));
    }
    Err(AppError::not_found("API route not found"))
}
