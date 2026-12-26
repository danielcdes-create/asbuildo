mod ble_engine;
mod http_bridge;
#[cfg(target_os = "windows")]
mod winrt_ble;

use asbuildo_core::{
    local_store::{
        normalize_allowed_native_server_url, NativeLocalStore, StoredMediaAssetMeta,
        StoredMediaAssetPayload, DEFAULT_VPS_TAILSCALE_URL,
    },
    ota::version_code_from_semver,
    tuya_ble::TuyaCredentials,
    APP_VERSION,
};
use base64::{engine::general_purpose::STANDARD as B64_STD, Engine as _};
use ble_engine::{BleDeviceStatePayload, NativeBleEngine};
use http_bridge::{
    NativeHttpBridge, NativeHttpRequest, NativeHttpResponse, OtaCheckResult, OtaStagedApk,
};
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::fs;
use std::sync::Arc;
#[cfg(not(mobile))]
use tauri::{window::Color, Theme, WebviewUrl, WebviewWindowBuilder};
use tauri::{AppHandle, Manager, State};
#[cfg(not(mobile))]
use uuid::Uuid;

pub struct TauriAppState {
    pub store: Arc<NativeLocalStore>,
    pub http: NativeHttpBridge,
    pub ble: NativeBleEngine,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeInfo {
    pub platform: &'static str,
    pub arch: &'static str,
    pub app_version: &'static str,
    pub version_code: i64,
    pub server_url: String,
    pub sync_token_configured: bool,
    pub ble_available: bool,
    pub native_store_path: String,
}

#[tauri::command]
fn asbuildo_runtime_info(state: State<'_, TauriAppState>) -> RuntimeInfo {
    let cfg = state.store.load_config();
    RuntimeInfo {
        platform: std::env::consts::OS,
        arch: std::env::consts::ARCH,
        app_version: APP_VERSION,
        version_code: version_code_from_semver(APP_VERSION),
        server_url: cfg.server_url,
        sync_token_configured: !cfg.sync_token.is_empty(),
        ble_available: true,
        native_store_path: state.store.root_path().to_string_lossy().to_string(),
    }
}

#[tauri::command]
fn asbuildo_storage_bootstrap(
    state: State<'_, TauriAppState>,
) -> Result<BTreeMap<String, String>, String> {
    state.store.load_all_kv()
}

#[tauri::command]
fn asbuildo_storage_set(
    state: State<'_, TauriAppState>,
    key: String,
    value: String,
) -> Result<(), String> {
    state.store.set_kv(&key, &value)
}

#[tauri::command]
fn asbuildo_storage_set_batch(
    state: State<'_, TauriAppState>,
    entries: BTreeMap<String, String>,
) -> Result<(), String> {
    state.store.set_kv_batch(entries)
}

#[tauri::command]
fn asbuildo_storage_remove(state: State<'_, TauriAppState>, key: String) -> Result<(), String> {
    state.store.remove_kv(&key)
}

#[tauri::command]
fn asbuildo_storage_clear(state: State<'_, TauriAppState>) -> Result<(), String> {
    state.store.clear_kv_only()
}

#[tauri::command]
fn asbuildo_media_clear_all(state: State<'_, TauriAppState>) -> Result<(), String> {
    state.store.clear_media_only()
}

pub fn wipe_private_cache_dirs(cache_dir: &std::path::Path) -> Result<(), String> {
    for sub in ["ota", "reports", "exports"] {
        let target = cache_dir.join(sub);
        match fs::remove_dir_all(&target) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => continue,
            Err(e) => match fs::remove_file(&target) {
                Ok(()) => {}
                Err(fe) if fe.kind() == std::io::ErrorKind::NotFound => continue,
                Err(_) => {
                    return Err(format!(
                        "Falha ao remover cache privado {}: {e}",
                        target.display()
                    ))
                }
            },
        }
        if target.exists() {
            return Err(format!(
                "Cache privado permaneceu após remoção: {}",
                target.display()
            ));
        }
    }
    Ok(())
}

#[tauri::command]
async fn asbuildo_privacy_wipe_all(
    app: AppHandle,
    state: State<'_, TauriAppState>,
) -> Result<Value, String> {
    state.store.begin_wipe();
    state.ble.disconnect(&app).await;
    state.store.clear_all_data()?;
    state.http.reset_cookie_store()?;
    let cache_dir = app
        .path()
        .app_cache_dir()
        .map_err(|e| format!("Falha ao resolver diretório de cache privado: {e}"))?;
    wipe_private_cache_dirs(&cache_dir)?;
    Ok(json!({ "ok": true }))
}

#[tauri::command]
fn asbuildo_media_put_asset(
    state: State<'_, TauriAppState>,
    session_id: String,
    asset_id: String,
    mime_type: String,
    base64_bytes: String,
) -> Result<StoredMediaAssetMeta, String> {
    state
        .store
        .put_media_asset(&session_id, &asset_id, &mime_type, &base64_bytes)
}

#[tauri::command]
fn asbuildo_media_get_asset(
    state: State<'_, TauriAppState>,
    session_id: String,
    asset_id: String,
) -> Result<Option<StoredMediaAssetPayload>, String> {
    state.store.get_media_asset(&session_id, &asset_id)
}

#[tauri::command]
fn asbuildo_media_delete_asset(
    state: State<'_, TauriAppState>,
    session_id: String,
    asset_id: String,
) -> Result<(), String> {
    state.store.delete_media_asset(&session_id, &asset_id)
}

#[tauri::command]
fn asbuildo_media_delete_session_assets(
    state: State<'_, TauriAppState>,
    session_id: String,
) -> Result<(), String> {
    state.store.delete_session_assets(&session_id)
}

#[tauri::command]
fn asbuildo_media_put_sync_base(
    state: State<'_, TauriAppState>,
    session_id: String,
    session: Value,
    server_revision: i64,
) -> Result<(), String> {
    state
        .store
        .put_sync_base(&session_id, &session, server_revision)
}

#[tauri::command]
fn asbuildo_media_get_sync_base(
    state: State<'_, TauriAppState>,
    session_id: String,
) -> Result<Option<Value>, String> {
    state.store.get_sync_base(&session_id)
}

#[tauri::command]
fn asbuildo_get_native_config(state: State<'_, TauriAppState>) -> Value {
    let mut cfg = state.store.load_config();
    let has_token = !cfg.sync_token.trim().is_empty();
    // ASB-2026-09: Nunca expõe syncToken nem local_key em texto plano no IPC da WebView
    if let Some(creds) = cfg.tuya_credentials.as_mut() {
        creds.local_key = String::new();
    }
    json!({
        "serverUrl": cfg.server_url,
        "hasSyncToken": has_token,
        "syncTokenConfigured": has_token,
        "tuyaCredentials": cfg.tuya_credentials,
    })
}

#[tauri::command]
async fn asbuildo_set_native_config(
    state: State<'_, TauriAppState>,
    server_url: Option<String>,
    sync_token: Option<String>,
) -> Result<Value, String> {
    let start_gen = state.store.wipe_generation();
    let mut current = state.store.load_config();
    let mut origin_changed = false;
    let mut token_cleared = false;

    if let Some(url) = server_url {
        let trimmed = url.trim();
        let normalized_new = if trimmed.is_empty() {
            DEFAULT_VPS_TAILSCALE_URL.to_string()
        } else {
            normalize_allowed_native_server_url(trimmed)?
        };
        let normalized_old = normalize_allowed_native_server_url(&current.server_url)
            .unwrap_or_else(|_| DEFAULT_VPS_TAILSCALE_URL.to_string());
        if normalized_new != normalized_old {
            origin_changed = true;
            if normalized_new != DEFAULT_VPS_TAILSCALE_URL {
                state
                    .http
                    .probe_unauthenticated_server_health(&normalized_new)
                    .await?;
            }
            current.server_url = normalized_new;
        }
    }

    let mut token_changed = false;
    if let Some(tok) = sync_token {
        if current.sync_token != tok {
            token_changed = true;
        }
        current.sync_token = tok;
    } else if origin_changed && !current.sync_token.is_empty() {
        // ASB-2026-09: Nunca reaproveita o ASBUILDO_SYNC_TOKEN do servidor anterior ao mudar de Origin
        current.sync_token.clear();
        token_cleared = true;
        token_changed = true;
    }

    let saved = state.store.save_config_if_unwiped(current, start_gen)?;
    if origin_changed || token_changed {
        let _ = state.http.reset_cookie_store();
    }
    let has_token = !saved.sync_token.is_empty();
    Ok(json!({
        "ok": true,
        "serverUrl": saved.server_url,
        "hasSyncToken": has_token,
        "syncTokenConfigured": has_token,
        "tokenCleared": token_cleared,
    }))
}

#[tauri::command]
async fn asbuildo_http_request(
    state: State<'_, TauriAppState>,
    request: NativeHttpRequest,
) -> Result<NativeHttpResponse, String> {
    state.http.execute(request).await
}

#[tauri::command]
async fn asbuildo_ble_resolve_credentials(
    state: State<'_, TauriAppState>,
) -> Result<Option<TuyaCredentials>, String> {
    let mut resolved = state.http.resolve_tuya_credentials().await;
    // ASB-2026-R2-09: Mantém `local_key` estritamente no NativeLocalStore em Rust, sem expor texto plano na WebView
    if let Some(creds) = resolved.as_mut() {
        creds.local_key = String::new();
        creds.configured = true;
    }
    Ok(resolved)
}

#[tauri::command]
fn asbuildo_ble_save_credentials(
    state: State<'_, TauriAppState>,
    mut credentials: TuyaCredentials,
) -> Result<Value, String> {
    let start_gen = state.store.wipe_generation();
    let mut cfg = state.store.load_config();
    if credentials.local_key.trim().is_empty() {
        if let Some(existing) = cfg.tuya_credentials.as_ref() {
            credentials.local_key = existing.local_key.clone();
        }
    }
    let valid = credentials
        .normalize()
        .ok_or_else(|| "Credenciais Tuya BLE inválidas.".to_string())?;
    cfg.tuya_credentials = Some(valid);
    state.store.save_config_if_unwiped(cfg, start_gen)?;
    Ok(json!({ "ok": true }))
}

#[tauri::command]
async fn asbuildo_ble_connect(
    app: AppHandle,
    state: State<'_, TauriAppState>,
    mut credentials: TuyaCredentials,
    android_bridge_ready: Option<bool>,
) -> Result<BleDeviceStatePayload, String> {
    let generation = state.ble.connect_generation();
    if credentials.local_key.trim().is_empty() {
        let cfg = state.store.load_config();
        if let Some(existing) = cfg.tuya_credentials {
            credentials.local_key = existing.local_key;
        } else if let Some(resolved) = state.http.resolve_tuya_credentials().await {
            credentials.local_key = resolved.local_key;
        }
    }
    state
        .ble
        .connect_windows_or_prepare_android(
            app,
            credentials,
            android_bridge_ready.unwrap_or(false),
            generation,
        )
        .await
}

#[tauri::command]
async fn asbuildo_ble_disconnect(
    app: AppHandle,
    state: State<'_, TauriAppState>,
) -> Result<(), String> {
    state.ble.disconnect(&app).await;
    Ok(())
}

#[tauri::command]
async fn asbuildo_ble_get_state(
    state: State<'_, TauriAppState>,
) -> Result<BleDeviceStatePayload, String> {
    Ok(state.ble.get_state().await)
}

#[tauri::command]
async fn asbuildo_ble_trigger_single_measure(
    app: AppHandle,
    state: State<'_, TauriAppState>,
    operation_id: String,
) -> Result<Value, String> {
    state.ble.trigger_single_measure(&app, operation_id).await
}

#[tauri::command]
async fn asbuildo_ble_cancel_acquisition(
    app: AppHandle,
    state: State<'_, TauriAppState>,
) -> Result<Value, String> {
    Ok(state.ble.cancel_acquisition(&app).await)
}

#[tauri::command]
async fn asbuildo_ble_feed_raw_notify(
    app: AppHandle,
    state: State<'_, TauriAppState>,
    base64_chunk: String,
) -> Result<(), String> {
    let bytes = B64_STD
        .decode(base64_chunk.trim().as_bytes())
        .map_err(|_| "Pacote BLE base64 inválido.".to_string())?;
    state.ble.feed_incoming_bytes(&app, &bytes).await
}

#[tauri::command]
async fn asbuildo_ble_notify_raw_disconnected(
    app: AppHandle,
    state: State<'_, TauriAppState>,
    expected_epoch: Option<String>,
) -> Result<(), String> {
    state
        .ble
        .handle_transport_disconnected_for_epoch(&app, expected_epoch.as_deref())
        .await;
    Ok(())
}

fn sanitize_export_file_name(file_name: &str) -> String {
    let mapped: String = file_name
        .chars()
        .map(|c| {
            if c.is_control() || matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') {
                '_'
            } else {
                c
            }
        })
        .collect();
    let trimmed = mapped.trim().trim_start_matches('.').trim();
    if trimmed.is_empty() || trimmed.chars().all(|c| c == '.') {
        "asbuildo-export.dat".to_string()
    } else {
        trimmed.to_string()
    }
}

const REPORT_WINDOW_CSP_META: &str = "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src 'none'; connect-src 'none'; script-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'\">";

fn find_head_open_tag_end(html: &str) -> Option<usize> {
    let bytes = html.as_bytes();
    let mut i = 0usize;
    while i < bytes.len() {
        if i + 4 <= bytes.len() && &bytes[i..i + 4] == b"<!--" {
            if let Some(end_rel) = html[i + 4..].find("-->") {
                i += 4 + end_rel + 3;
                continue;
            }
            return None;
        }
        if i + 5 < bytes.len() && bytes[i..i + 5].eq_ignore_ascii_case(b"<head") {
            let next_b = bytes[i + 5];
            if next_b == b'>' {
                return Some(i + 6);
            }
            if next_b.is_ascii_whitespace() {
                if let Some(close_rel) = html[i + 5..].find('>') {
                    return Some(i + 5 + close_rel + 1);
                }
                return None;
            }
        }
        i += 1;
    }
    None
}

fn enforce_report_window_csp(html: &str) -> String {
    if let Some(insert_at) = find_head_open_tag_end(html) {
        let mut out = String::with_capacity(html.len() + REPORT_WINDOW_CSP_META.len() + 2);
        out.push_str(&html[..insert_at]);
        out.push_str(REPORT_WINDOW_CSP_META);
        out.push_str(&html[insert_at..]);
        return out;
    }
    format!("<head>{REPORT_WINDOW_CSP_META}</head>{html}")
}

#[tauri::command]
async fn asbuildo_export_file(
    app: AppHandle,
    file_name: String,
    base64_data: String,
) -> Result<Value, String> {
    let safe_name = sanitize_export_file_name(&file_name);

    let bytes = B64_STD
        .decode(base64_data.trim().as_bytes())
        .map_err(|_| "Conteúdo de exportação base64 inválido.".to_string())?;
    if bytes.is_empty() {
        return Err("Conteúdo de exportação vazio (0 bytes).".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        let _ = &app;
        let picked = tokio::task::spawn_blocking(move || {
            rfd::FileDialog::new().set_file_name(&safe_name).save_file()
        })
        .await
        .map_err(|e| format!("Falha ao abrir diálogo Salvar do Windows: {e}"))?;

        let Some(target) = picked else {
            return Ok(json!({ "ok": false, "cancelled": true }));
        };
        fs::write(&target, &bytes)
            .map_err(|e| format!("Falha ao gravar arquivo em {}: {e}", target.display()))?;
        Ok(json!({
            "ok": true,
            "path": target.to_string_lossy().to_string(),
        }))
    }

    #[cfg(not(target_os = "windows"))]
    {
        let base_dir = app
            .path()
            .app_local_data_dir()
            .map_err(|e| format!("Diretório privado de exportação indisponível: {e}"))?
            .join("exports");
        fs::create_dir_all(&base_dir)
            .map_err(|e| format!("Falha ao preparar pasta privada de exportação: {e}"))?;
        let target = base_dir.join(&safe_name);
        fs::write(&target, &bytes).map_err(|e| format!("Falha ao gravar arquivo: {e}"))?;
        Ok(json!({
            "ok": true,
            "path": target.to_string_lossy().to_string(),
        }))
    }
}

#[tauri::command]
async fn asbuildo_open_report_window(
    app: AppHandle,
    title: String,
    html: String,
) -> Result<Value, String> {
    #[cfg(not(mobile))]
    {
        let hardened_html = enforce_report_window_csp(&html);
        let label = format!("report-{}", Uuid::new_v4().simple());
        let blank_url =
            tauri::Url::parse("about:blank").map_err(|e| format!("URL inválida: {e}"))?;
        let win = WebviewWindowBuilder::new(&app, &label, WebviewUrl::External(blank_url))
            .title(if title.trim().is_empty() {
                "Asbuildo — Relatório Ilustrado"
            } else {
                title.trim()
            })
            .inner_size(1120.0, 860.0)
            .build()
            .map_err(|e| format!("Falha ao abrir janela nativa do relatório: {e}"))?;

        let render_js = format!(
            "(function(){{document.open();document.write({});document.close();var b=document.querySelector('button.no-print');if(b){{b.addEventListener('click',function(){{window.print();}});}}var printed=false;var doPrint=function(){{if(printed)return;printed=true;requestAnimationFrame(function(){{window.print();}});}};var imgs=Array.prototype.slice.call(document.images||[]);var waits=imgs.map(function(img){{if(img.complete){{return img.decode?img.decode().catch(function(){{}}):Promise.resolve();}}return new Promise(function(res){{var done=function(){{if(img.decode){{img.decode().then(res,res);}}else{{res();}}}};img.addEventListener('load',done,{{once:true}});img.addEventListener('error',res,{{once:true}});}});}});setTimeout(doPrint,1800);Promise.all(waits).then(function(){{setTimeout(doPrint,80);}},doPrint);}})();",
            serde_json::to_string(&hardened_html).unwrap_or_else(|_| "\"\"".to_string())
        );
        win.eval(&render_js)
            .map_err(|e| format!("Falha ao renderizar relatório ilustrado: {e}"))?;

        Ok(json!({
            "ok": true,
            "windowLabel": label,
        }))
    }

    #[cfg(mobile)]
    {
        let _ = (&app, &title, &html);
        Err("No Android use a ponte nativa PrintManager.".to_string())
    }
}

#[tauri::command]
async fn asbuildo_ota_check(state: State<'_, TauriAppState>) -> Result<OtaCheckResult, String> {
    Ok(state.http.check_ota_update().await)
}

#[tauri::command]
async fn asbuildo_ota_stage_apk(
    app: AppHandle,
    state: State<'_, TauriAppState>,
    expected_sha256: Option<String>,
    expected_version_code: Option<i64>,
) -> Result<OtaStagedApk, String> {
    let cache_dir = app
        .path()
        .app_cache_dir()
        .map_err(|e| format!("Diretório de cache indisponível: {e}"))?;
    let mut staged = state
        .http
        .download_verified_ota_apk(
            &cache_dir,
            expected_sha256.as_deref(),
            expected_version_code,
        )
        .await?;

    #[cfg(target_os = "windows")]
    if let Ok(dl_dir) = app.path().download_dir() {
        fs::create_dir_all(&dl_dir)
            .map_err(|e| format!("Falha ao preparar pasta Downloads para OTA: {e}"))?;
        let dest = dl_dir.join(format!("asbuildo-windows-x64-{}.exe", staged.version_name));
        let part = dl_dir.join(format!(
            ".asbuildo-windows-x64-{}.{}.part",
            staged.version_name,
            Uuid::new_v4().simple()
        ));
        if let Err(e) = fs::copy(&staged.full_path, &part) {
            let _ = fs::remove_file(&part);
            return Err(format!(
                "Falha ao gravar instalador temporário verificado em Downloads: {e}"
            ));
        }
        if let Err(e) = fs::rename(&part, &dest) {
            let _ = fs::remove_file(&part);
            return Err(format!(
                "Falha ao promover instalador verificado em Downloads: {e}"
            ));
        }
        staged.full_path = dest.to_string_lossy().to_string();
    }

    Ok(staged)
}

#[tauri::command]
fn asbuildo_toggle_fullscreen(app: AppHandle, force: Option<bool>) -> Result<bool, String> {
    #[cfg(not(mobile))]
    {
        let win = app
            .get_webview_window("main")
            .ok_or_else(|| "Janela principal não encontrada.".to_string())?;
        let current = win.is_fullscreen().unwrap_or(false);
        let next = force.unwrap_or(!current);
        win.set_fullscreen(next)
            .map_err(|e| format!("Falha ao alternar tela cheia: {e}"))?;
        Ok(next)
    }

    #[cfg(mobile)]
    {
        let _ = (&app, force);
        Ok(true)
    }
}

#[cfg(not(mobile))]
fn apply_desktop_window_theme(window: &tauri::WebviewWindow, mode: &str, sun_mode: bool) {
    let target_theme = if sun_mode || mode == "light" {
        Some(Theme::Light)
    } else if mode == "dark" {
        Some(Theme::Dark)
    } else {
        None
    };
    let _ = window.set_theme(target_theme);
    let effective_light = if sun_mode || mode == "light" {
        true
    } else if mode == "dark" {
        false
    } else {
        matches!(window.theme(), Ok(Theme::Light))
    };
    let bg = if sun_mode {
        Color(255, 255, 255, 255)
    } else if effective_light {
        Color(248, 250, 252, 255)
    } else {
        Color(15, 20, 25, 255)
    };
    let _ = window.set_background_color(Some(bg));
}

#[tauri::command]
fn asbuildo_set_window_theme(app: AppHandle, mode: String, sun_mode: bool) -> Result<(), String> {
    #[cfg(not(mobile))]
    {
        if let Some(window) = app.get_webview_window("main") {
            apply_desktop_window_theme(&window, mode.trim(), sun_mode);
        }
    }
    #[cfg(mobile)]
    {
        let _ = (&app, &mode, sun_mode);
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let data_dir = app
                .path()
                .app_local_data_dir()
                .expect("falha ao resolver diretório AppLocalData do Asbuildo");
            let store = Arc::new(
                NativeLocalStore::new(data_dir)
                    .expect("falha ao inicializar NativeLocalStore do asbuildo-core"),
            );
            #[cfg(not(mobile))]
            if let Ok(kv) = store.load_all_kv() {
                let sun_mode = kv
                    .get("asbuildo_sun_mode_v1")
                    .map(|v| v == "1")
                    .unwrap_or(false);
                let mode = kv
                    .get("asbuildo_theme_mode_v1")
                    .map(String::as_str)
                    .filter(|m| matches!(*m, "system" | "light" | "dark"))
                    .unwrap_or(if sun_mode { "light" } else { "dark" });
                if let Some(window) = app.get_webview_window("main") {
                    apply_desktop_window_theme(&window, mode, sun_mode);
                }
            }
            let http = NativeHttpBridge::new(store.clone())
                .expect("falha ao inicializar NativeHttpBridge");
            let ble = NativeBleEngine::new();
            app.manage(TauriAppState { store, http, ble });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            asbuildo_runtime_info,
            asbuildo_storage_bootstrap,
            asbuildo_storage_set,
            asbuildo_storage_set_batch,
            asbuildo_storage_remove,
            asbuildo_storage_clear,
            asbuildo_media_clear_all,
            asbuildo_privacy_wipe_all,
            asbuildo_media_put_asset,
            asbuildo_media_get_asset,
            asbuildo_media_delete_asset,
            asbuildo_media_delete_session_assets,
            asbuildo_media_put_sync_base,
            asbuildo_media_get_sync_base,
            asbuildo_get_native_config,
            asbuildo_set_native_config,
            asbuildo_http_request,
            asbuildo_ble_resolve_credentials,
            asbuildo_ble_save_credentials,
            asbuildo_ble_connect,
            asbuildo_ble_disconnect,
            asbuildo_ble_get_state,
            asbuildo_ble_trigger_single_measure,
            asbuildo_ble_cancel_acquisition,
            asbuildo_ble_feed_raw_notify,
            asbuildo_ble_notify_raw_disconnected,
            asbuildo_export_file,
            asbuildo_open_report_window,
            asbuildo_ota_check,
            asbuildo_ota_stage_apk,
            asbuildo_toggle_fullscreen,
            asbuildo_set_window_theme,
        ])
        .run(tauri::generate_context!())
        .expect("falha ao iniciar aplicativo nativo Asbuildo");
}

#[cfg(test)]
mod tests {
    use super::{enforce_report_window_csp, sanitize_export_file_name, wipe_private_cache_dirs};
    use std::fs;
    use uuid::Uuid;

    #[test]
    fn sanitize_export_file_name_blocks_dotfiles_and_enforces_report_csp() {
        assert_eq!(sanitize_export_file_name(".bashrc"), "bashrc");
        assert_eq!(sanitize_export_file_name("..."), "asbuildo-export.dat");
        assert_eq!(
            sanitize_export_file_name("..\\.ssh\\authorized_keys"),
            "_.ssh_authorized_keys"
        );
        let with_head = enforce_report_window_csp(
            "<!doctype html><html><head><title>R</title></head><body>ok</body></html>",
        );
        assert!(with_head.contains("http-equiv=\"Content-Security-Policy\""));
        assert!(
            with_head.find("Content-Security-Policy").unwrap() < with_head.find("<title>").unwrap()
        );
        let without_head = enforce_report_window_csp("<body>plain</body>");
        assert!(without_head.starts_with("<head><meta http-equiv=\"Content-Security-Policy\""));

        // ASB-2026-R2-21: <header> and <!-- <head> --> must never hijack CSP <head> injection
        let header_only =
            enforce_report_window_csp("<body><header>Relatório</header><main>ok</main></body>");
        assert!(header_only.starts_with("<head><meta http-equiv=\"Content-Security-Policy\""));
        let commented_head = enforce_report_window_csp(
            "<!-- <head> --><HEAD lang=\"pt\"><title>Ok</title></HEAD><body></body>",
        );
        assert!(
            commented_head.find("Content-Security-Policy").unwrap()
                > commented_head.find("<HEAD lang=\"pt\">").unwrap()
        );
    }

    #[test]
    fn wipe_private_cache_dirs_removes_ota_reports_and_exports_and_propagates_errors() {
        let tmp = std::env::temp_dir().join(format!("asbuildo-cache-wipe-{}", Uuid::new_v4()));
        fs::create_dir_all(tmp.join("ota")).unwrap();
        fs::create_dir_all(tmp.join("reports")).unwrap();
        fs::create_dir_all(tmp.join("exports")).unwrap();
        fs::write(tmp.join("ota").join("staged.apk"), b"apk").unwrap();
        fs::write(tmp.join("reports").join("r.html"), b"html").unwrap();
        fs::write(tmp.join("exports").join("b.json"), b"json").unwrap();

        // Missing cache dirs are treated as success
        let empty_tmp =
            std::env::temp_dir().join(format!("asbuildo-cache-empty-{}", Uuid::new_v4()));
        wipe_private_cache_dirs(&empty_tmp).unwrap();

        #[cfg(windows)]
        {
            use std::os::windows::fs::OpenOptionsExt;
            let locked = tmp.join("reports").join("r.html");
            let _lock = fs::OpenOptions::new()
                .read(true)
                .share_mode(0)
                .open(&locked)
                .unwrap();
            assert!(wipe_private_cache_dirs(&tmp).is_err());
        }

        wipe_private_cache_dirs(&tmp).unwrap();
        assert!(!tmp.join("ota").exists());
        assert!(!tmp.join("reports").exists());
        assert!(!tmp.join("exports").exists());
        let _ = fs::remove_dir_all(&tmp);
    }
}
