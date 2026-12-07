pub mod ai;
pub mod ota;
pub mod static_pwa;
pub mod sync;

use crate::{
    config::{read_tuya_recon_credentials, AppConfig},
    error::AppError,
    security::{
        apply_security_headers, has_proxy_forwarding_headers, is_allowed_general_peer,
        is_allowed_http_host, is_https_request, is_loopback_http_host, is_loopback_ip,
        is_same_origin_method_request, is_trusted_tailscale_user_request_with_policy,
        session_cookie_value, AiConcurrencyGate, RateLimiter, SessionTokenRing, AI_BODY_MAX_BYTES,
        AI_BODY_TIMEOUT_MS, AI_MAX_CONCURRENT_DEFAULT, AI_RATE_LIMIT_DEFAULT, AI_RATE_WINDOW_SECS,
        AI_UPSTREAM_TIMEOUT_MS,
    },
    services::{photo_jobs::MeasurementPhotoJobs, xai::XaiClient},
    store::SyncBackend,
};
use asbuildo_core::{build_health_payload, APP_VERSION};
use axum::{
    body::Body,
    extract::{ConnectInfo, Request, State},
    http::{header, HeaderMap, HeaderValue, Method, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{any, get},
    Router,
};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::{Mutex as AsyncMutex, Semaphore};
use tower_http::trace::TraceLayer;
use uuid::Uuid;

#[derive(Debug, Clone, Copy)]
pub struct TestPeerIp(pub IpAddr);

pub struct AppState {
    pub config: AppConfig,
    pub session_token: String,
    pub session_ring: SessionTokenRing,
    pub sync_store: Option<SyncBackend>,
    pub ota_dir: Option<std::path::PathBuf>,
    pub xai_client: XaiClient,
    pub photo_jobs: MeasurementPhotoJobs,
    pub ai_gate: Arc<AiConcurrencyGate>,
    pub rate_limiter: RateLimiter,
    pub sync_auth_limiter: RateLimiter,
    pub media_upload_gate: AsyncMutex<()>,
    pub media_download_gate: Semaphore,
    pub ai_body_max_bytes: usize,
    pub body_timeout_ms: u64,
    pub upstream_timeout_ms: u64,
}

pub struct AppStateOptions {
    pub session_token: Option<String>,
    pub sync_store: Option<SyncBackend>,
    pub ota_dir: Option<std::path::PathBuf>,
    pub xai_client: Option<XaiClient>,
    pub photo_jobs: Option<MeasurementPhotoJobs>,
    pub max_concurrent: usize,
    pub rate_limit: u32,
    pub rate_window: Duration,
    pub ai_body_max_bytes: usize,
    pub body_timeout_ms: u64,
    pub upstream_timeout_ms: u64,
}

impl Default for AppStateOptions {
    fn default() -> Self {
        Self {
            session_token: None,
            sync_store: None,
            ota_dir: None,
            xai_client: None,
            photo_jobs: None,
            max_concurrent: AI_MAX_CONCURRENT_DEFAULT,
            rate_limit: AI_RATE_LIMIT_DEFAULT,
            rate_window: Duration::from_secs(AI_RATE_WINDOW_SECS),
            ai_body_max_bytes: AI_BODY_MAX_BYTES,
            body_timeout_ms: AI_BODY_TIMEOUT_MS,
            upstream_timeout_ms: AI_UPSTREAM_TIMEOUT_MS,
        }
    }
}

impl AppState {
    pub fn new(config: AppConfig, opts: AppStateOptions) -> Arc<Self> {
        let session_ring = SessionTokenRing::new(opts.session_token);
        let session_token = session_ring.current();
        let ai_gate = Arc::new(AiConcurrencyGate::new(opts.max_concurrent));
        let xai_client = opts.xai_client.unwrap_or_default();
        let upstream_timeout_ms = if opts.upstream_timeout_ms == AI_UPSTREAM_TIMEOUT_MS {
            config
                .xai_http_timeout_ms
                .unwrap_or(AI_UPSTREAM_TIMEOUT_MS)
                .max(1)
        } else {
            opts.upstream_timeout_ms.max(1)
        };
        let jobs_dir = config.sync_dir.join("measurement-photo-jobs");
        let photo_jobs = opts.photo_jobs.unwrap_or_else(|| {
            MeasurementPhotoJobs::with_timeout(
                jobs_dir,
                opts.max_concurrent.min(1),
                ai_gate.clone(),
                opts.sync_store.clone(),
                xai_client.clone(),
                upstream_timeout_ms,
            )
        });

        Arc::new(Self {
            config,
            session_token,
            session_ring,
            sync_store: opts.sync_store,
            ota_dir: opts.ota_dir,
            xai_client,
            photo_jobs,
            ai_gate,
            rate_limiter: RateLimiter::new(opts.rate_limit, opts.rate_window),
            sync_auth_limiter: RateLimiter::new(opts.rate_limit, opts.rate_window),
            media_upload_gate: AsyncMutex::new(()),
            media_download_gate: Semaphore::new(2),
            ai_body_max_bytes: opts.ai_body_max_bytes.max(1),
            body_timeout_ms: opts.body_timeout_ms.max(1),
            upstream_timeout_ms,
        })
    }
}

pub fn extract_peer_ip(req: &Request) -> IpAddr {
    if let Some(TestPeerIp(ip)) = req.extensions().get::<TestPeerIp>() {
        return *ip;
    }
    if let Some(ConnectInfo(addr)) = req.extensions().get::<ConnectInfo<SocketAddr>>() {
        return addr.ip();
    }
    IpAddr::V4(Ipv4Addr::LOCALHOST)
}

pub fn no_store_json(status: StatusCode, payload: Value) -> Response {
    let bytes = serde_json::to_vec(&payload).unwrap_or_else(|_| b"{}".to_vec());
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, "application/json; charset=utf-8")
        .header(header::CACHE_CONTROL, "no-store")
        .header(header::CONTENT_LENGTH, bytes.len().to_string())
        .body(Body::from(bytes))
        .unwrap()
}

pub async fn read_json_body(
    mut body: Body,
    headers: &HeaderMap,
    max_bytes: usize,
    timeout: Duration,
) -> Result<Value, AppError> {
    if let Some(cl_val) = headers.get(header::CONTENT_LENGTH) {
        let cl_str = cl_val.to_str().unwrap_or("");
        let Ok(declared) = cl_str.trim().parse::<usize>() else {
            return Err(AppError::bad_request_code(
                "INVALID_CONTENT_LENGTH",
                "Content-Length inválido.",
            ));
        };
        if declared > max_bytes {
            return Err(AppError::payload_too_large(max_bytes));
        }
    }

    let collect_fut = async {
        let mut buf = Vec::new();
        while let Some(frame_res) = body.frame().await {
            let frame = frame_res
                .map_err(|_| AppError::bad_request_code("BODY_ABORTED", "Upload interrompido."))?;
            if let Ok(data) = frame.into_data() {
                if buf.len() + data.len() > max_bytes {
                    return Err(AppError::payload_too_large(max_bytes));
                }
                buf.extend_from_slice(&data);
            }
        }
        Ok::<Vec<u8>, AppError>(buf)
    };

    let bytes = tokio::time::timeout(timeout, collect_fut)
        .await
        .map_err(|_| {
            AppError::coded(
                StatusCode::REQUEST_TIMEOUT,
                "BODY_TIMEOUT",
                "Tempo excedido ao receber o corpo.",
            )
        })??;

    if bytes.is_empty() {
        return Ok(json!({}));
    }

    serde_json::from_slice::<Value>(&bytes)
        .map_err(|_| AppError::bad_request_code("INVALID_JSON", "JSON inválido."))
}

fn sanitize_request_id(raw: Option<&HeaderValue>) -> String {
    if let Some(val) = raw.and_then(|h| h.to_str().ok()) {
        let trimmed = val.trim();
        if (8..=64).contains(&trimmed.len())
            && trimmed
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
        {
            return trimmed.to_string();
        }
    }
    Uuid::new_v4().to_string()
}

async fn security_gate_middleware(
    State(state): State<Arc<AppState>>,
    mut req: Request,
    next: Next,
) -> Response {
    let request_id = sanitize_request_id(req.headers().get("x-request-id"));
    if let Ok(hv) = HeaderValue::from_str(&request_id) {
        req.headers_mut().insert("x-request-id", hv);
    }

    let attach_headers = |res: &mut Response| {
        apply_security_headers(res.headers_mut());
        if let Ok(hv) = HeaderValue::from_str(&request_id) {
            res.headers_mut().insert("x-request-id", hv);
        }
    };

    if req.headers().contains_key("tailscale-funnel-request") {
        let mut res =
            AppError::forbidden("Acesso público via Tailscale Funnel bloqueado.").into_response();
        attach_headers(&mut res);
        return res;
    }
    let peer_ip = extract_peer_ip(&req);
    if !is_allowed_general_peer(peer_ip, state.config.sync_lan_mode) {
        let mut res =
            AppError::forbidden("Asbuildo aceita somente conexões locais.").into_response();
        attach_headers(&mut res);
        return res;
    }
    let host_header = req
        .headers()
        .get(header::HOST)
        .and_then(|v| v.to_str().ok());
    if !is_allowed_http_host(host_header, state.config.sync_lan_mode, &state.config.host) {
        let mut res = AppError::forbidden("Host não permitido.").into_response();
        attach_headers(&mut res);
        return res;
    }
    if !is_same_origin_method_request(req.method(), req.headers()) {
        let mut res = AppError::forbidden("Origem não permitida.").into_response();
        attach_headers(&mut res);
        return res;
    }
    if req.method() == Method::OPTIONS {
        let mut res = Response::builder()
            .status(StatusCode::NO_CONTENT)
            .body(Body::empty())
            .unwrap();
        attach_headers(&mut res);
        return res;
    }

    let mut res = next.run(req).await;
    attach_headers(&mut res);
    res
}

async fn handle_health(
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

    let store_kind = state
        .sync_store
        .as_ref()
        .map(SyncBackend::kind)
        .unwrap_or("none");
    if let Some(store) = state.sync_store.as_ref() {
        let healthy = tokio::time::timeout(Duration::from_secs(2), store.ping_ready())
            .await
            .unwrap_or(false);
        if !healthy {
            tracing::error!(store = store_kind, "Healthcheck store ping failed");
            let err_body = json!({
                "ok": false,
                "app": "asbuildo",
                "version": APP_VERSION,
                "code": "DATABASE_UNAVAILABLE",
                "error": "Armazenamento de sincronização indisponível."
            });
            let bytes = serde_json::to_vec(&err_body).unwrap_or_else(|_| b"{}".to_vec());
            return Ok(Response::builder()
                .status(StatusCode::SERVICE_UNAVAILABLE)
                .header(header::CONTENT_TYPE, "application/json; charset=utf-8")
                .header(header::CACHE_CONTROL, "no-store")
                .header("x-asbuildo-store", store_kind)
                .header("x-asbuildo-store-healthy", "false")
                .header(header::CONTENT_LENGTH, bytes.len().to_string())
                .body(if method == Method::HEAD {
                    Body::empty()
                } else {
                    Body::from(bytes)
                })
                .unwrap());
        }
    }

    let peer_ip = extract_peer_ip(&req);
    let host_raw = req
        .headers()
        .get(header::HOST)
        .and_then(|v| v.to_str().ok());
    let direct_loopback_session_eligible = state.config.lan_mode
        && is_loopback_ip(peer_ip)
        && is_loopback_http_host(host_raw)
        && !has_proxy_forwarding_headers(req.headers());
    let sync_auth_required = state.config.sync_enabled
        && !direct_loopback_session_eligible
        && !is_trusted_tailscale_user_request_with_policy(
            peer_ip,
            req.headers(),
            state.config.tailscale_host.as_deref(),
            &state.config.tailscale_allowed_users,
        );
    let payload = build_health_payload(APP_VERSION, Some(sync_auth_required));
    let bytes = serde_json::to_vec(&payload).unwrap_or_else(|_| b"{}".to_vec());
    let disk_fallback = state.config.mongo_uri.is_some() && store_kind == "disk";

    let mut builder = Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "application/json; charset=utf-8")
        .header(header::CACHE_CONTROL, "no-store")
        .header("x-asbuildo-store", store_kind)
        .header("x-asbuildo-store-healthy", "true")
        .header(header::CONTENT_LENGTH, bytes.len().to_string());
    if disk_fallback {
        builder = builder.header("x-asbuildo-disk-fallback", "true");
    }

    if method == Method::HEAD {
        return Ok(builder.body(Body::empty()).unwrap());
    }

    Ok(builder.body(Body::from(bytes)).unwrap())
}

async fn handle_session(
    State(state): State<Arc<AppState>>,
    req: Request,
) -> Result<Response, AppError> {
    let peer_ip = extract_peer_ip(&req);
    ai::enforce_ai_or_session_network_gate(&state, peer_ip, req.headers())?;
    if req.method() != Method::GET {
        return Err(AppError::status_msg(
            StatusCode::METHOD_NOT_ALLOWED,
            "Method not allowed",
        ));
    }
    let tok = state.session_ring.current();
    let cookie = session_cookie_value(&tok, is_https_request(req.headers()));
    let mut res = no_store_json(StatusCode::OK, json!({ "ok": true }));
    if let Ok(hv) = HeaderValue::from_str(&cookie) {
        res.headers_mut().insert(header::SET_COOKIE, hv);
    }
    Ok(res)
}

async fn handle_tuya_credentials(
    State(state): State<Arc<AppState>>,
    req: Request,
) -> Result<Response, AppError> {
    if req.method() != Method::GET {
        return Err(AppError::status_msg(
            StatusCode::METHOD_NOT_ALLOWED,
            "Method not allowed",
        ));
    }
    let peer_ip = extract_peer_ip(&req);
    let headers = req.headers();
    let host = headers.get(header::HOST).and_then(|v| v.to_str().ok());

    if !is_loopback_ip(peer_ip)
        || !is_loopback_http_host(host)
        || has_proxy_forwarding_headers(headers)
    {
        return Err(AppError::forbidden(
            "Chaves da trena só no próprio PC (localhost).",
        ));
    }

    let creds = read_tuya_recon_credentials(&state.config.root_dir);
    if !creds.configured {
        return Err(AppError::not_found(
            "Sem .env em tools/tuya-recon. Rode _fetch_cloud_keys.py.",
        ));
    }

    Ok(no_store_json(
        StatusCode::OK,
        json!({
            "uuid": creds.uuid,
            "localKey": creds.local_key,
            "deviceId": creds.device_id,
            "address": creds.address,
            "category": creds.category,
            "productId": creds.product_id,
        }),
    ))
}

async fn unknown_api_route(req: Request) -> Result<Response, AppError> {
    if req.method() != Method::POST {
        return Err(AppError::status_msg(
            StatusCode::METHOD_NOT_ALLOWED,
            "Method not allowed",
        ));
    }
    Err(AppError::not_found("API route not found"))
}

pub fn build_router(state: Arc<AppState>) -> Router {
    Router::new()
        .route("/api/health", any(handle_health))
        .route("/api/session", any(handle_session))
        .route("/api/tuya-ble/credentials", any(handle_tuya_credentials))
        // OTA Distribution (Android APK + Windows EXE)
        .route("/api/apk/info", any(ota::get_apk_info))
        .route("/api/v1/apk/info", any(ota::get_apk_info))
        .route("/apk", any(ota::download_apk))
        .route("/asbuildo.apk", any(ota::download_apk))
        .route("/api/exe/info", any(ota::get_exe_info))
        .route("/exe", any(ota::download_exe))
        .route("/asbuildo.exe", any(ota::download_exe))
        // Sync API
        .route("/api/sync/status", get(sync::get_sync_status))
        .route(
            "/api/sync/tuya-ble-credentials",
            any(sync::get_sync_tuya_credentials),
        )
        .route("/api/sync/library", get(sync::get_sync_library))
        .route("/api/sync/snapshots", get(sync::get_sync_snapshots))
        .route(
            "/api/sync/snapshots/:snap_id",
            any(sync::handle_sync_snapshot_by_id),
        )
        .route("/api/sync/catalog", any(sync::handle_sync_catalog))
        .route(
            "/api/sync/sessions/:session_id/measurement-assets/:asset_id",
            any(sync::handle_sync_measurement_asset),
        )
        .route(
            "/api/sync/sessions/:session_id",
            any(sync::handle_sync_session_by_id),
        )
        .route("/api/sync/*rest", any(sync::sync_fallback))
        // AI Proxy & Measurement Photo Jobs
        .route("/api/ai/status", get(ai::get_ai_status))
        .route("/api/ai/clarify", axum::routing::post(ai::post_ai_clarify))
        .route("/api/ai/analyze", axum::routing::post(ai::post_ai_analyze))
        .route(
            "/api/ai/pipeline",
            axum::routing::post(ai::post_ai_pipeline),
        )
        .route(
            "/api/ai/diagnostics",
            axum::routing::post(ai::post_ai_diagnostics),
        )
        .route(
            "/api/ai/measurement-photo-jobs",
            axum::routing::post(ai::create_measurement_photo_job),
        )
        .route(
            "/api/ai/measurement-photo-jobs/:request_id/ack",
            axum::routing::post(ai::ack_measurement_photo_job),
        )
        .route(
            "/api/ai/measurement-photo-jobs/:request_id/result",
            get(ai::get_measurement_photo_job_result),
        )
        .route(
            "/api/ai/measurement-photo-jobs/:request_id",
            any(ai::handle_measurement_photo_job_by_id),
        )
        .route("/api/ai/*rest", any(ai::ai_fallback))
        .route("/api/*rest", any(unknown_api_route))
        .fallback(static_pwa::handle_static_pwa)
        .layer(
            TraceLayer::new_for_http().make_span_with(|request: &Request<_>| {
                let req_id = request
                    .headers()
                    .get("x-request-id")
                    .and_then(|v| v.to_str().ok())
                    .unwrap_or("-");
                tracing::info_span!(
                    "http_request",
                    method = %request.method(),
                    path = %request.uri().path(),
                    request_id = %req_id
                )
            }),
        )
        .layer(middleware::from_fn_with_state(
            state.clone(),
            security_gate_middleware,
        ))
        .with_state(state)
}
