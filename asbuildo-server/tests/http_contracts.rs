use asbuildo_core::{
    ai::{XaiConfig, PINNED_XAI_BASE_URL, PINNED_XAI_CHAT_MODEL, PINNED_XAI_IMAGE_MODEL},
    validate_health_payload, APP_VERSION,
};
use asbuildo_server::{
    config::AppConfig,
    db::MongoStore,
    disk_store::DiskStore,
    routes::{build_router, AppState, AppStateOptions, TestPeerIp},
    security::SESSION_COOKIE_NAME,
    services::xai::XaiClient,
    store::SyncBackend,
};
use axum::{
    body::Body,
    http::{header, Method, Request, StatusCode},
    routing::post,
    Json, Router,
};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::net::{IpAddr, Ipv4Addr};
use std::path::PathBuf;
use tempfile::tempdir;
use tower::ServiceExt;

const TINY_PNG_B64: &str =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

fn tiny_png_data_url() -> String {
    format!("data:image/png;base64,{TINY_PNG_B64}")
}

fn test_config(sync_dir: PathBuf, sync_token: &str, lan_mode: bool) -> AppConfig {
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let root_dir = manifest_dir.parent().unwrap().to_path_buf();
    let sync_enabled = sync_token.len() >= 16;
    AppConfig {
        root_dir,
        host: "127.0.0.1".to_string(),
        port: 0,
        lan_mode,
        sync_lan_mode: lan_mode || sync_enabled,
        sync_token: sync_token.to_string(),
        sync_enabled,
        sync_dir,
        apk_dir: None,
        tailscale_serve: false,
        mongo_uri: None,
        mongo_direct_uri: None,
        mongo_db: "asbuildo_test".to_string(),
        allow_disk_fallback: false,
        xai: XaiConfig {
            api_key: Some("xai-test-key-for-mock".to_string()),
            base_url: PINNED_XAI_BASE_URL.to_string(),
            chat_model: PINNED_XAI_CHAT_MODEL.to_string(),
            image_model: PINNED_XAI_IMAGE_MODEL.to_string(),
            configured: true,
            schema_version: 1,
            custom_base_url: false,
            config_warning: None,
        },
    }
}

async fn read_json(res: axum::response::Response) -> (StatusCode, Value) {
    let status = res.status();
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    let val = serde_json::from_slice::<Value>(&bytes).unwrap_or_else(|_| json!({}));
    (status, val)
}

#[tokio::test]
async fn health_webapk_navigation_and_static_allowlist_contracts() {
    let dir = tempdir().unwrap();
    let cfg = test_config(
        dir.path().to_path_buf(),
        "0123456789abcdef0123456789abcdef",
        false,
    );
    let state = AppState::new(
        cfg,
        AppStateOptions {
            session_token: Some("tok_fixed_12345".to_string()),
            sync_store: Some(SyncBackend::Disk(DiskStore::new(dir.path()))),
            ..AppStateOptions::default()
        },
    );
    let app = build_router(state);

    // 1. /api/health returns valid deterministic signature + syncAuthRequired=true when unauthenticated
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::GET)
                .uri("/api/health")
                .header(header::HOST, "127.0.0.1:5173")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert!(res.headers().contains_key(header::CONTENT_SECURITY_POLICY));
    assert!(res.headers().contains_key("x-request-id"));
    assert_eq!(
        res.headers()
            .get("x-asbuildo-store")
            .and_then(|v| v.to_str().ok()),
        Some("disk")
    );
    let (status, body) = read_json(res).await;
    assert_eq!(status, StatusCode::OK);
    assert!(validate_health_payload(&body));
    assert_eq!(body["syncAuthRequired"], true);

    // 2. WebAPK top-level navigation with Sec-Fetch-Site: cross-site + Mode: navigate + Dest: empty succeeds and sets cookie
    let nav_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::GET)
                .uri("/")
                .header(header::HOST, "127.0.0.1:5173")
                .header("sec-fetch-site", "cross-site")
                .header("sec-fetch-mode", "navigate")
                .header("sec-fetch-dest", "empty")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(nav_res.status(), StatusCode::OK);
    assert!(nav_res
        .headers()
        .get(header::SET_COOKIE)
        .unwrap()
        .to_str()
        .unwrap()
        .contains(SESSION_COOKIE_NAME));

    // 3. Cross-site XHR/fetch is blocked with 403
    let csrf_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::GET)
                .uri("/api/health")
                .header(header::HOST, "127.0.0.1:5173")
                .header("sec-fetch-site", "cross-site")
                .header("sec-fetch-mode", "cors")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(csrf_res.status(), StatusCode::FORBIDDEN);

    // 4. Public IP peer is blocked even with syncLanMode
    let mut pub_req = Request::builder()
        .method(Method::GET)
        .uri("/api/health")
        .header(header::HOST, "127.0.0.1:5173")
        .body(Body::empty())
        .unwrap();
    pub_req
        .extensions_mut()
        .insert(TestPeerIp(IpAddr::V4(Ipv4Addr::new(198, 199, 65, 103))));
    let pub_res = app.clone().oneshot(pub_req).await.unwrap();
    assert_eq!(pub_res.status(), StatusCode::FORBIDDEN);

    // 5. Sensitive repo files are never served over HTTP
    for blocked in [
        "/.env",
        "/package.json",
        "/Cargo.toml",
        "/scripts/dev-server.mjs",
    ] {
        let r = app
            .clone()
            .oneshot(
                Request::builder()
                    .method(Method::GET)
                    .uri(blocked)
                    .header(header::HOST, "127.0.0.1:5173")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(r.status(), StatusCode::NOT_FOUND, "should block {blocked}");
    }
}

#[tokio::test]
async fn sync_api_crud_occ_tailscale_and_unreachable_mongo_sanitization() {
    let dir = tempdir().unwrap();
    let token = "sync_secret_token_1234567890";
    let cfg = test_config(dir.path().to_path_buf(), token, false);
    let state = AppState::new(
        cfg.clone(),
        AppStateOptions {
            session_token: Some("sess_tok_abc".to_string()),
            sync_store: Some(SyncBackend::Disk(DiskStore::new(dir.path()))),
            ..AppStateOptions::default()
        },
    );
    let app = build_router(state);

    // Unauthorized without token
    let unauth = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::GET)
                .uri("/api/sync/status")
                .header(header::HOST, "127.0.0.1:5173")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(unauth.status(), StatusCode::UNAUTHORIZED);

    // Tailscale Serve authenticated request succeeds without sync token
    let (ts_status, ts_body) = read_json(
        app.clone()
            .oneshot(
                Request::builder()
                    .method(Method::GET)
                    .uri("/api/sync/status")
                    .header(header::HOST, "vps.tailnet.ts.net")
                    .header("tailscale-user-login", "daniel@example.com")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap(),
    )
    .await;
    assert_eq!(ts_status, StatusCode::OK);
    assert_eq!(ts_body["sessionAuth"], true);
    assert_eq!(ts_body["appVersion"], APP_VERSION);

    // PUT session, OCC conflict, GET session, DELETE session -> 410 GONE
    let put_body = json!({
        "id": "room_kitchen_01",
        "sessionSchemaVersion": 10,
        "expectedServerRevision": 0,
        "roomName": "Cozinha Gourmet",
        "projectName": "Apto 402",
        "stage": "measure",
        "measures": {
            "wall_1_length": { "asBuiltMm": 3450, "status": "ok" }
        }
    });
    let (p_status, p_json) = read_json(
        app.clone()
            .oneshot(
                Request::builder()
                    .method(Method::PUT)
                    .uri("/api/sync/sessions/room_kitchen_01")
                    .header(header::HOST, "127.0.0.1:5173")
                    .header("x-asbuildo-sync-token", token)
                    .header(header::CONTENT_TYPE, "application/json")
                    .body(Body::from(put_body.to_string()))
                    .unwrap(),
            )
            .await
            .unwrap(),
    )
    .await;
    assert_eq!(p_status, StatusCode::OK);
    assert_eq!(p_json["serverRevision"], 1);
    assert!(
        p_json.get("measurementMediaAvailability").is_some(),
        "PUT /api/sync/sessions/:id must return measurementMediaAvailability"
    );

    // Unreachable local MongoDB returns sanitized 503 DATABASE_UNAVAILABLE without leaking URI
    let unreachable = MongoStore::unreachable_local_for_tests("asbuildo_test").await;
    let mongo_state = AppState::new(
        cfg,
        AppStateOptions {
            sync_store: Some(SyncBackend::Mongo(unreachable)),
            ..AppStateOptions::default()
        },
    );
    let mongo_app = build_router(mongo_state);
    let (mh_status, mh_json) = read_json(
        mongo_app
            .clone()
            .oneshot(
                Request::builder()
                    .method(Method::GET)
                    .uri("/api/health")
                    .header(header::HOST, "127.0.0.1:5173")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap(),
    )
    .await;
    assert_eq!(mh_status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(mh_json["code"], "DATABASE_UNAVAILABLE");

    let (m_status, m_json) = read_json(
        mongo_app
            .oneshot(
                Request::builder()
                    .method(Method::GET)
                    .uri("/api/sync/library")
                    .header(header::HOST, "127.0.0.1:5173")
                    .header("x-asbuildo-sync-token", token)
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap(),
    )
    .await;
    assert_eq!(m_status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(m_json["code"], "DATABASE_UNAVAILABLE");
    assert!(!m_json["error"].as_str().unwrap_or("").contains("127.0.0.1"));
}

#[tokio::test]
async fn ai_pipeline_and_measurement_photo_jobs_against_mock_xai() {
    // Start a tiny local mock xAI HTTP server
    let mock_xai = Router::new()
        .route(
            "/v1/images/edits",
            post(|| async {
                Json(json!({
                    "model": "grok-imagine-image-2.0",
                    "data": [{ "b64_json": TINY_PNG_B64, "mime_type": "image/png" }]
                }))
            }),
        )
        .route(
            "/v1/responses",
            post(|| async {
                let analysis_json = json!({
                    "summary": "Cozinha detectada com bancada e 1 janela.",
                    "confidence": 0.92,
                    "elements": {
                        "counter": { "present": true, "count": 1, "notes": "" },
                        "window": { "present": true, "count": 1, "notes": "" }
                    },
                    "omitModules": [],
                    "suggestedProfileId": "kitchen"
                });
                Json(json!({
                    "output": [{
                        "type": "message",
                        "content": [{
                            "type": "output_text",
                            "text": analysis_json.to_string()
                        }]
                    }]
                }))
            }),
        );

    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let mock_addr = listener.local_addr().unwrap();
    tokio::spawn(async move {
        let _ = axum::serve(listener, mock_xai).await;
    });

    let dir = tempdir().unwrap();
    let cfg = test_config(
        dir.path().to_path_buf(),
        "sync_secret_token_1234567890",
        false,
    );
    let xai_client = XaiClient::with_test_base_url(format!("http://{mock_addr}/v1"));
    let state = AppState::new(
        cfg,
        AppStateOptions {
            session_token: Some("ai_cookie_tok".to_string()),
            sync_store: Some(SyncBackend::Disk(DiskStore::new(dir.path()))),
            xai_client: Some(xai_client),
            ..AppStateOptions::default()
        },
    );
    let app = build_router(state);
    let cookie_hdr = format!("{SESSION_COOKIE_NAME}=ai_cookie_tok");

    // 1. /api/ai/pipeline
    let pipe_req = json!({
        "images": [tiny_png_data_url()],
        "applyProfile": true
    });
    let (status, body) = read_json(
        app.clone()
            .oneshot(
                Request::builder()
                    .method(Method::POST)
                    .uri("/api/ai/pipeline")
                    .header(header::HOST, "127.0.0.1:5173")
                    .header(header::COOKIE, &cookie_hdr)
                    .header(header::CONTENT_TYPE, "application/json")
                    .body(Body::from(pipe_req.to_string()))
                    .unwrap(),
            )
            .await
            .unwrap(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["ok"], true);
    assert_eq!(body["suggestedScope"]["profileId"], "kitchen");
    assert_eq!(body["suggestedScope"]["modules"]["window"], true);

    // 2. /api/ai/measurement-photo-jobs lifecycle (202 -> ready -> binary PNG result)
    use base64::Engine as _;
    let png_bytes = base64::engine::general_purpose::STANDARD
        .decode(TINY_PNG_B64)
        .unwrap();
    let sha_hex = {
        let d = Sha256::digest(&png_bytes);
        d.iter().map(|b| format!("{b:02x}")).collect::<String>()
    };

    let job_req = json!({
        "sessionId": "sess_job_01",
        "requestId": "req_job_001",
        "photoId": "photo_001",
        "sourceAssetId": "asset_001",
        "sourceSha256": sha_hex,
        "sourceDataUrl": tiny_png_data_url(),
    });

    let (j_status, j_body) = read_json(
        app.clone()
            .oneshot(
                Request::builder()
                    .method(Method::POST)
                    .uri("/api/ai/measurement-photo-jobs")
                    .header(header::HOST, "127.0.0.1:5173")
                    .header(header::COOKIE, &cookie_hdr)
                    .header(header::CONTENT_TYPE, "application/json")
                    .body(Body::from(job_req.to_string()))
                    .unwrap(),
            )
            .await
            .unwrap(),
    )
    .await;
    assert_eq!(j_status, StatusCode::ACCEPTED);
    assert_eq!(j_body["ok"], true);

    let mut ready = false;
    for _ in 0..40 {
        let (_, poll_body) = read_json(
            app.clone()
                .oneshot(
                    Request::builder()
                        .method(Method::GET)
                        .uri("/api/ai/measurement-photo-jobs/req_job_001?sessionId=sess_job_01")
                        .header(header::HOST, "127.0.0.1:5173")
                        .header(header::COOKIE, &cookie_hdr)
                        .body(Body::empty())
                        .unwrap(),
                )
                .await
                .unwrap(),
        )
        .await;
        if poll_body["state"] == "ready" {
            ready = true;
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(25)).await;
    }
    assert!(ready, "measurement photo job should transition to ready");

    let bin_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::GET)
                .uri("/api/ai/measurement-photo-jobs/req_job_001/result?sessionId=sess_job_01")
                .header(header::HOST, "127.0.0.1:5173")
                .header(header::COOKIE, &cookie_hdr)
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(bin_res.status(), StatusCode::OK);
    assert_eq!(
        bin_res.headers().get(header::CONTENT_TYPE).unwrap(),
        "image/png"
    );
    let out_bytes = bin_res.into_body().collect().await.unwrap().to_bytes();
    assert_eq!(out_bytes.as_ref(), png_bytes.as_slice());

    // 3. Large (> 1.1 MiB) measurement photo + IDs with `:` and `.` succeed (AUD-07)
    let mut large_png = Vec::with_capacity(png_bytes.len() + 1_150_000);
    // Insert a valid PNG zTXt/ancillary chunk before IEND so magic + IHDR dimensions remain valid
    let iend_pos = png_bytes.len() - 12;
    large_png.extend_from_slice(&png_bytes[..iend_pos]);
    let pad_len: u32 = 1_150_000;
    large_png.extend_from_slice(&pad_len.to_be_bytes());
    large_png.extend_from_slice(b"caSH"); // ancillary safe-to-copy chunk
    large_png.extend(std::iter::repeat_n(0x41_u8, pad_len as usize));
    large_png.extend_from_slice(&[0_u8; 4]); // CRC placeholder
    large_png.extend_from_slice(&png_bytes[iend_pos..]);
    let large_sha = {
        let d = Sha256::digest(&large_png);
        d.iter().map(|b| format!("{b:02x}")).collect::<String>()
    };
    let large_durl = format!(
        "data:image/png;base64,{}",
        base64::engine::general_purpose::STANDARD.encode(&large_png)
    );
    let large_job_req = json!({
        "sessionId": "sess_job_01",
        "requestId": "req_large:v1.0",
        "photoId": "mp_cam:2026.11",
        "sourceAssetId": "ma_cam:2026.11",
        "sourceSha256": large_sha,
        "sourceDataUrl": large_durl,
    });
    let (lj_status, lj_body) = read_json(
        app.clone()
            .oneshot(
                Request::builder()
                    .method(Method::POST)
                    .uri("/api/ai/measurement-photo-jobs")
                    .header(header::HOST, "127.0.0.1:5173")
                    .header(header::COOKIE, &cookie_hdr)
                    .header(header::CONTENT_TYPE, "application/json")
                    .body(Body::from(large_job_req.to_string()))
                    .unwrap(),
            )
            .await
            .unwrap(),
    )
    .await;
    assert_eq!(lj_status, StatusCode::ACCEPTED, "got body: {lj_body}");
    assert_eq!(lj_body["ok"], true);
}

#[tokio::test]
async fn ota_apk_and_exe_routes_verify_sha256_and_block_tampered_binaries() {
    let dir = tempdir().unwrap();
    let ota_dir = dir.path().join("ota");
    std::fs::create_dir_all(&ota_dir).unwrap();

    let cfg = test_config(
        dir.path().to_path_buf(),
        "sync_secret_token_1234567890",
        false,
    );
    let state = AppState::new(
        cfg,
        AppStateOptions {
            ota_dir: Some(ota_dir.clone()),
            ..AppStateOptions::default()
        },
    );
    let app = build_router(state);

    // 1. Before publishing OTA artifacts -> 404
    let (s404, _) = read_json(
        app.clone()
            .oneshot(
                Request::builder()
                    .method(Method::GET)
                    .uri("/api/apk/info")
                    .header(header::HOST, "127.0.0.1:5173")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap(),
    )
    .await;
    assert_eq!(s404, StatusCode::NOT_FOUND);

    // 2. Publish verified APK + apk-info.json -> 200 OK on /api/apk/info, /api/v1/apk/info, and /apk
    let apk_bytes = b"PK\x03\x04asbuildo-tauri-android-arm64-apk";
    let apk_sha = asbuildo_core::ota::sha256_hex_lower(apk_bytes);
    std::fs::write(ota_dir.join("asbuildo-arm64.apk"), apk_bytes).unwrap();
    std::fs::write(
        ota_dir.join("apk-info.json"),
        json!({
            "version_code": 20100,
            "version_name": "2.1.0",
            "size_bytes": apk_bytes.len(),
            "sha256": apk_sha,
            "signer_sha256": "11223344556677889900AABBCCDDEEFF11223344556677889900AABBCCDDEEFF",
            "download_path": "/apk"
        })
        .to_string(),
    )
    .unwrap();

    let (info_status, info_json) = read_json(
        app.clone()
            .oneshot(
                Request::builder()
                    .method(Method::GET)
                    .uri("/api/v1/apk/info")
                    .header(header::HOST, "127.0.0.1:5173")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap(),
    )
    .await;
    assert_eq!(info_status, StatusCode::OK);
    assert_eq!(info_json["version_code"], 20100);
    assert_eq!(info_json["sha256"], apk_sha);
    assert_eq!(info_json["sha256_checksum"], apk_sha);

    let dl_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::GET)
                .uri("/apk")
                .header(header::HOST, "127.0.0.1:5173")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(dl_res.status(), StatusCode::OK);
    assert_eq!(
        dl_res.headers().get(header::CONTENT_TYPE).unwrap(),
        "application/vnd.android.package-archive"
    );
    let dl_bytes = dl_res.into_body().collect().await.unwrap().to_bytes();
    assert_eq!(dl_bytes.as_ref(), apk_bytes);

    // 3. Tamper APK bytes -> 503 SERVICE_UNAVAILABLE
    std::fs::write(ota_dir.join("asbuildo-arm64.apk"), b"PK\x03\x04corrupted").unwrap();
    let (tamper_status, _) = read_json(
        app.oneshot(
            Request::builder()
                .method(Method::GET)
                .uri("/apk")
                .header(header::HOST, "127.0.0.1:5173")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap(),
    )
    .await;
    assert_eq!(tamper_status, StatusCode::SERVICE_UNAVAILABLE);
}
