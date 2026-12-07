use crate::{
    routes::{extract_peer_ip, AppState},
    security::{
        has_proxy_forwarding_headers, is_allowed_general_peer, is_https_request, is_tailscale_host,
        is_trusted_tailscale_user_request_with_policy, session_cookie_value,
    },
};
use axum::{
    body::Body,
    extract::{Request, State},
    http::{header, HeaderValue, Method, StatusCode},
    response::Response,
};
use std::path::Path;
use std::sync::Arc;

const PUBLIC_STATIC_FILES: &[&str] = &[
    "/index.html",
    "/manifest.webmanifest",
    "/asbuildo.ico",
    "/sw.js",
    "/sw-precache.js",
];

const PUBLIC_STATIC_PREFIXES: &[&str] = &["/css/", "/js/", "/assets/"];

pub fn is_public_static_path(url_path: &str) -> bool {
    if !url_path.starts_with('/') || url_path.contains('\0') || url_path.contains('\\') {
        return false;
    }
    if url_path == "/" {
        return true;
    }
    let mut segments = url_path.split('/').filter(|s| !s.is_empty());
    if segments.any(|seg| seg == "." || seg == ".." || seg.starts_with('.')) {
        return false;
    }
    if PUBLIC_STATIC_FILES.contains(&url_path) {
        return true;
    }
    PUBLIC_STATIC_PREFIXES
        .iter()
        .any(|prefix| url_path.starts_with(prefix))
}

pub fn decode_uri_component(input: &str) -> Option<String> {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            if i + 2 >= bytes.len() {
                return None;
            }
            let hi = (bytes[i + 1] as char).to_digit(16)?;
            let lo = (bytes[i + 2] as char).to_digit(16)?;
            out.push(((hi << 4) | lo) as u8);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

fn mime_for_ext(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("html") => "text/html; charset=utf-8",
        Some("js" | "mjs") => "text/javascript; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("json") => "application/json",
        Some("webmanifest") => "application/manifest+json",
        Some("svg") => "image/svg+xml",
        Some("png") => "image/png",
        Some("jpg" | "jpeg") => "image/jpeg",
        Some("ico") => "image/x-icon",
        Some("woff2") => "font/woff2",
        _ => "application/octet-stream",
    }
}

fn text_response(status: StatusCode, msg: &'static str) -> Response {
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, "text/plain; charset=utf-8")
        .header(header::CONTENT_LENGTH, msg.len().to_string())
        .body(Body::from(msg))
        .unwrap()
}

pub async fn handle_static_pwa(State(state): State<Arc<AppState>>, req: Request) -> Response {
    let method = req.method().clone();
    if method != Method::GET && method != Method::HEAD {
        return text_response(StatusCode::METHOD_NOT_ALLOWED, "Method not allowed");
    }

    let peer_ip = extract_peer_ip(&req);
    let uri = req.uri().clone();
    let headers = req.headers().clone();

    let raw_path = uri.path();
    let Some(decoded) = decode_uri_component(raw_path) else {
        return text_response(StatusCode::BAD_REQUEST, "Bad path encoding");
    };

    if !is_public_static_path(&decoded) {
        return text_response(StatusCode::NOT_FOUND, "Not found");
    }

    let issue_cookie = (decoded == "/" || decoded == "/index.html") && {
        let host = headers.get(header::HOST).and_then(|v| v.to_str().ok());
        let has_funnel = headers.contains_key("tailscale-funnel-request");
        let has_ts_login = headers.contains_key("tailscale-user-login");
        let ts_trusted = is_trusted_tailscale_user_request_with_policy(
            peer_ip,
            &headers,
            state.config.tailscale_host.as_deref(),
            &state.config.tailscale_allowed_users,
        );
        let pinned_ts_policy = !state.config.tailscale_allowed_users.is_empty()
            && (is_tailscale_host(host) || has_proxy_forwarding_headers(&headers));
        !has_funnel
            && is_allowed_general_peer(peer_ip, state.config.sync_lan_mode)
            && (!has_ts_login || ts_trusted)
            && (!pinned_ts_policy || ts_trusted)
    };
    let target_rel = if decoded == "/" {
        "index.html"
    } else {
        decoded.trim_start_matches('/')
    };

    let Ok(root_real) = tokio::fs::canonicalize(&state.config.root_dir).await else {
        return text_response(StatusCode::NOT_FOUND, "Not found");
    };

    let candidate = state
        .config
        .root_dir
        .join(target_rel.replace('/', std::path::MAIN_SEPARATOR_STR));

    let Ok(meta) = tokio::fs::metadata(&candidate).await else {
        return text_response(StatusCode::NOT_FOUND, "Not found");
    };
    if !meta.is_file() {
        return text_response(StatusCode::NOT_FOUND, "Not found");
    }

    let Ok(real_path) = tokio::fs::canonicalize(&candidate).await else {
        return text_response(StatusCode::NOT_FOUND, "Not found");
    };

    if !real_path.starts_with(&root_real) || real_path == root_real {
        return text_response(StatusCode::NOT_FOUND, "Not found");
    }

    let mime = mime_for_ext(&real_path);
    let mut builder = Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, mime)
        .header(header::CACHE_CONTROL, "no-cache");

    if issue_cookie {
        let tok = state.session_ring.current();
        let cookie = session_cookie_value(&tok, is_https_request(&headers));
        if let Ok(hv) = HeaderValue::from_str(&cookie) {
            builder = builder.header(header::SET_COOKIE, hv);
        }
    }

    if method == Method::HEAD {
        return builder
            .header(header::CONTENT_LENGTH, meta.len().to_string())
            .body(Body::empty())
            .unwrap();
    }

    let Ok(data) = tokio::fs::read(&real_path).await else {
        return text_response(StatusCode::NOT_FOUND, "Not found");
    };

    builder
        .header(header::CONTENT_LENGTH, data.len().to_string())
        .body(Body::from(data))
        .unwrap()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn static_allowlist_blocks_sensitive_files_and_dot_segments() {
        assert!(is_public_static_path("/"));
        assert!(is_public_static_path("/index.html"));
        assert!(is_public_static_path("/js/app.js"));
        assert!(is_public_static_path("/css/styles.css"));
        assert!(is_public_static_path("/assets/icon-192.png"));

        assert!(!is_public_static_path("/.env"));
        assert!(!is_public_static_path("/package.json"));
        assert!(!is_public_static_path("/Cargo.toml"));
        assert!(!is_public_static_path("/scripts/dev-server.mjs"));
        assert!(!is_public_static_path("/js/../.env"));
        assert!(!is_public_static_path("/js/.hidden.js"));
        assert!(!is_public_static_path("/js\\app.js"));
    }
}
