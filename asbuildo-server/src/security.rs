use axum::http::{header, HeaderMap, HeaderName, HeaderValue, Method};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::sync::{
    atomic::{AtomicUsize, Ordering},
    Mutex,
};
use std::time::{Duration, Instant};

pub const SESSION_COOKIE_NAME: &str = "asbuildo_ai_session";
pub const AI_BODY_MAX_BYTES: usize = 5 * 1024 * 1024;
pub const AI_BODY_TIMEOUT_MS: u64 = 30_000;
pub const AI_UPSTREAM_TIMEOUT_MS: u64 = 180_000;
pub const AI_MAX_CONCURRENT_DEFAULT: usize = 2;
pub const AI_RATE_LIMIT_DEFAULT: u32 = 30;
pub const AI_RATE_WINDOW_SECS: u64 = 60;

pub const CSP_VALUE: &str = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";
pub const PERMISSIONS_POLICY_VALUE: &str =
    "camera=(self), geolocation=(), microphone=(self), bluetooth=(self), payment=(), usb=()";

pub fn apply_security_headers(headers: &mut HeaderMap) {
    headers.insert(
        header::CONTENT_SECURITY_POLICY,
        HeaderValue::from_static(CSP_VALUE),
    );
    headers.insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    headers.insert(
        header::REFERRER_POLICY,
        HeaderValue::from_static("no-referrer"),
    );
    headers.insert(header::X_FRAME_OPTIONS, HeaderValue::from_static("DENY"));
    headers.insert(
        HeaderName::from_static("permissions-policy"),
        HeaderValue::from_static(PERMISSIONS_POLICY_VALUE),
    );
}

pub fn generate_session_token() -> String {
    let mut bytes = [0u8; 32];
    let u1 = uuid::Uuid::new_v4();
    let u2 = uuid::Uuid::new_v4();
    bytes[..16].copy_from_slice(u1.as_bytes());
    bytes[16..].copy_from_slice(u2.as_bytes());
    let digest = Sha256::digest(bytes);
    URL_SAFE_NO_PAD.encode(digest)
}

pub fn is_loopback_host(raw: &str) -> bool {
    let host = raw
        .trim()
        .to_ascii_lowercase()
        .trim_start_matches('[')
        .trim_end_matches(']')
        .to_string();
    matches!(host.as_str(), "localhost" | "127.0.0.1" | "::1")
}

pub fn extract_hostname_from_authority(authority: &str) -> Option<String> {
    let trimmed = authority.trim().to_ascii_lowercase();
    if trimmed.is_empty()
        || trimmed
            .bytes()
            .any(|b| b.is_ascii_whitespace() || matches!(b, b'@' | b'/' | b'\\' | b'?' | b'#'))
    {
        return None;
    }
    if let Ok(url) = reqwest::Url::parse(&format!("http://{trimmed}")) {
        return url.host_str().map(|h| {
            h.trim_start_matches('[')
                .trim_end_matches(']')
                .to_ascii_lowercase()
        });
    }
    None
}

pub fn is_loopback_http_host(host_header: Option<&str>) -> bool {
    host_header
        .and_then(extract_hostname_from_authority)
        .is_some_and(|h| is_loopback_host(&h))
}

pub fn is_loopback_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => v4.is_loopback(),
        IpAddr::V6(v6) => {
            v6.is_loopback() || v6.to_ipv4_mapped().is_some_and(|v4| v4.is_loopback())
        }
    }
}

/// RFC 1918 IPv4 + link-local + IPv6 ULA/link-local, explicitly excluding Tailscale IPv6 `fd7a:115c::/32` and CGNAT `100.64.0.0/10`.
pub fn is_private_lan_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => is_private_lan_v4(v4),
        IpAddr::V6(v6) => {
            if let Some(mapped) = v6.to_ipv4_mapped() {
                return is_private_lan_v4(mapped);
            }
            is_private_lan_v6(v6)
        }
    }
}

fn is_private_lan_v4(v4: Ipv4Addr) -> bool {
    let [a, b, _, _] = v4.octets();
    a == 10
        || (a == 192 && b == 168)
        || (a == 172 && (16..=31).contains(&b))
        || (a == 169 && b == 254)
}

fn is_private_lan_v6(v6: Ipv6Addr) -> bool {
    let segs = v6.segments();
    if segs[0] & 0xffc0 == 0xfe80 {
        return true; // fe80::/10 link-local
    }
    // Exclude Tailscale IPv6 fd7a:115c:...
    if segs[0] == 0xfd7a && segs[1] == 0x115c {
        return false;
    }
    (segs[0] & 0xfe00) == 0xfc00 // fc00::/7 ULA
}

pub fn is_allowed_general_peer(peer_ip: IpAddr, lan_mode: bool) -> bool {
    is_loopback_ip(peer_ip) || (lan_mode && is_private_lan_ip(peer_ip))
}

pub fn is_tailscale_peer_ip(ip: IpAddr) -> bool {
    if is_loopback_ip(ip) {
        return true;
    }
    match ip {
        IpAddr::V4(v4) => {
            let [a, b, _, _] = v4.octets();
            a == 100 && (64..=127).contains(&b)
        }
        IpAddr::V6(v6) => {
            if let Some(mapped) = v6.to_ipv4_mapped() {
                let [a, b, _, _] = mapped.octets();
                return a == 100 && (64..=127).contains(&b);
            }
            let segs = v6.segments();
            segs[0] == 0xfd7a && segs[1] == 0x115c
        }
    }
}

fn is_valid_dns_label(label: &str) -> bool {
    !label.is_empty()
        && label.len() <= 63
        && !label.starts_with('-')
        && !label.ends_with('-')
        && label
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

pub fn is_tailscale_host(host_header: Option<&str>) -> bool {
    let Some(host) = host_header.and_then(extract_hostname_from_authority) else {
        return false;
    };
    if !host.ends_with(".ts.net") || host.len() > 253 {
        return false;
    }
    let labels: Vec<&str> = host.split('.').collect();
    // MagicDNS FQDN requires `<node>.<tailnet>.ts.net` (>= 4 valid labels).
    labels.len() >= 4
        && labels[labels.len() - 2] == "ts"
        && labels[labels.len() - 1] == "net"
        && labels.iter().copied().all(is_valid_dns_label)
}

pub fn has_proxy_forwarding_headers(headers: &HeaderMap) -> bool {
    headers.contains_key("tailscale-funnel-request")
        || headers.contains_key("tailscale-user-login")
        || headers.contains_key("forwarded")
        || headers.contains_key("x-forwarded-for")
        || headers.contains_key("x-forwarded-host")
        || headers.contains_key("x-forwarded-proto")
        || headers.contains_key("x-real-ip")
}

pub fn is_allowed_http_host(
    host_header: Option<&str>,
    sync_lan_mode: bool,
    configured_host: &str,
) -> bool {
    let Some(raw) = host_header.map(str::trim).filter(|s| !s.is_empty()) else {
        return false;
    };
    let Some(host) = extract_hostname_from_authority(raw) else {
        return false;
    };
    if is_loopback_host(&host) || is_tailscale_host(Some(raw)) {
        return true;
    }
    let cfg_host = configured_host
        .trim()
        .trim_start_matches('[')
        .trim_end_matches(']');
    if !cfg_host.is_empty()
        && !matches!(cfg_host, "0.0.0.0" | "::")
        && host.eq_ignore_ascii_case(cfg_host)
    {
        return true;
    }
    if sync_lan_mode {
        if let Ok(ip) = host.parse::<IpAddr>() {
            return is_loopback_ip(ip) || is_private_lan_ip(ip);
        }
    }
    false
}

pub fn is_trusted_tailscale_user_request_with_policy(
    peer_ip: IpAddr,
    headers: &HeaderMap,
    expected_host: Option<&str>,
    allowed_users: &[String],
) -> bool {
    if !is_loopback_ip(peer_ip) {
        return false;
    }
    let host_raw = headers.get(header::HOST).and_then(|v| v.to_str().ok());
    if !is_tailscale_host(host_raw) {
        return false;
    }
    if let Some(exp) = expected_host.map(str::trim).filter(|s| !s.is_empty()) {
        let Some(actual_host) = host_raw.and_then(extract_hostname_from_authority) else {
            return false;
        };
        if !actual_host.eq_ignore_ascii_case(exp) {
            return false;
        }
    }
    if headers.contains_key("tailscale-funnel-request") {
        return false;
    }
    for val in headers.get_all("x-forwarded-for") {
        let Ok(raw_xff) = val.to_str() else {
            return false;
        };
        for hop in raw_xff.split(',').map(str::trim).filter(|s| !s.is_empty()) {
            let Ok(ip) = hop.parse::<IpAddr>() else {
                return false;
            };
            if !is_tailscale_peer_ip(ip) {
                return false;
            }
        }
    }
    let Some(login) = headers
        .get("tailscale-user-login")
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .filter(|s| {
            !s.is_empty()
                && s.len() <= 254
                && !s
                    .bytes()
                    .any(|b| b.is_ascii_control() || b.is_ascii_whitespace())
        })
    else {
        return false;
    };
    allowed_users.is_empty() || allowed_users.iter().any(|u| u.eq_ignore_ascii_case(login))
}

pub fn is_trusted_tailscale_user_request(peer_ip: IpAddr, headers: &HeaderMap) -> bool {
    is_trusted_tailscale_user_request_with_policy(peer_ip, headers, None, &[])
}

pub fn is_https_request(headers: &HeaderMap) -> bool {
    if headers
        .get(header::ORIGIN)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|o| o.starts_with("https://"))
    {
        return true;
    }
    if headers
        .get("x-forwarded-proto")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.split(',').next())
        .is_some_and(|p| p.trim().eq_ignore_ascii_case("https"))
    {
        return true;
    }
    is_tailscale_host(headers.get(header::HOST).and_then(|v| v.to_str().ok()))
}

pub fn is_same_origin_method_request(method: &Method, headers: &HeaderMap) -> bool {
    let origin = headers
        .get(header::ORIGIN)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    let site = headers
        .get("sec-fetch-site")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_ascii_lowercase();
    let mode = headers
        .get("sec-fetch-mode")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_ascii_lowercase();
    let is_top_level_navigation =
        mode == "navigate" && matches!(*method, Method::GET | Method::HEAD);

    if !site.is_empty() && site != "same-origin" && site != "none" && !is_top_level_navigation {
        return false;
    }
    if origin.is_empty() {
        return true;
    }
    let Ok(parsed) = reqwest::Url::parse(origin) else {
        return false;
    };
    if !matches!(parsed.scheme(), "http" | "https") {
        return false;
    }
    let host_header = headers
        .get(header::HOST)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    let parsed_authority = match parsed.port() {
        Some(port) => format!("{}:{port}", parsed.host_str().unwrap_or("")),
        None => parsed.host_str().unwrap_or("").to_string(),
    };
    parsed_authority.eq_ignore_ascii_case(host_header.trim())
}

pub fn is_same_origin_request(headers: &HeaderMap) -> bool {
    is_same_origin_method_request(&Method::GET, headers)
}

pub fn session_cookie_value(token: &str, secure: bool) -> String {
    if secure {
        format!(
            "{SESSION_COOKIE_NAME}={token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800; Secure"
        )
    } else {
        format!("{SESSION_COOKIE_NAME}={token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800")
    }
}

fn constant_time_eq_bytes(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

pub fn constant_time_str_eq(got: &str, expected: &str) -> bool {
    let ha = Sha256::digest(got.as_bytes());
    let hb = Sha256::digest(expected.as_bytes());
    constant_time_eq_bytes(&ha, &hb) && got.len() == expected.len()
}

pub fn sync_token_from_headers(headers: &HeaderMap) -> String {
    if let Some(custom) = headers
        .get("x-asbuildo-sync-token")
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        return custom.to_string();
    }
    if let Some(auth) = headers
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
    {
        let trimmed = auth.trim();
        let bytes = trimmed.as_bytes();
        if bytes.len() > 7 && bytes[..7].eq_ignore_ascii_case(b"bearer ") {
            if let Ok(rest) = std::str::from_utf8(&bytes[7..]) {
                let tok = rest.split_whitespace().next().unwrap_or("").trim();
                return tok.to_string();
            }
        }
    }
    String::new()
}

pub fn sync_token_matches(got: &str, expected: &str) -> bool {
    if expected.len() < 16 || got.is_empty() {
        return false;
    }
    constant_time_str_eq(got, expected)
}

const SESSION_TOKEN_ROTATION_SECS: u64 = 28_800;
const SESSION_TOKEN_GRACE_SECS: u64 = 300;

#[derive(Debug)]
struct RotatingSessionState {
    current: String,
    previous: Option<(String, Instant)>,
    rotated_at: Instant,
    pinned: bool,
}

#[derive(Debug)]
pub struct SessionTokenRing {
    inner: Mutex<RotatingSessionState>,
}

impl SessionTokenRing {
    pub fn new(pinned_override: Option<String>) -> Self {
        let now = Instant::now();
        match pinned_override.filter(|s| !s.trim().is_empty()) {
            Some(tok) => Self {
                inner: Mutex::new(RotatingSessionState {
                    current: tok,
                    previous: None,
                    rotated_at: now,
                    pinned: true,
                }),
            },
            None => Self {
                inner: Mutex::new(RotatingSessionState {
                    current: generate_session_token(),
                    previous: None,
                    rotated_at: now,
                    pinned: false,
                }),
            },
        }
    }

    fn rotate_if_needed(st: &mut RotatingSessionState, now: Instant) {
        if st.pinned {
            return;
        }
        let elapsed = now.duration_since(st.rotated_at);
        let rotation = Duration::from_secs(SESSION_TOKEN_ROTATION_SECS);
        let grace = Duration::from_secs(SESSION_TOKEN_GRACE_SECS);
        if elapsed >= rotation {
            let old = std::mem::replace(&mut st.current, generate_session_token());
            let expires_at = st.rotated_at + rotation + grace;
            st.previous = (now < expires_at).then_some((old, expires_at));
            st.rotated_at = now;
        }
        if st
            .previous
            .as_ref()
            .is_some_and(|(_, expires)| now >= *expires)
        {
            st.previous = None;
        }
    }

    pub fn current(&self) -> String {
        let mut st = self.inner.lock().unwrap();
        Self::rotate_if_needed(&mut st, Instant::now());
        st.current.clone()
    }

    pub fn matches(&self, got: &str) -> bool {
        if got.is_empty() {
            return false;
        }
        let mut st = self.inner.lock().unwrap();
        Self::rotate_if_needed(&mut st, Instant::now());
        if constant_time_str_eq(got, &st.current) {
            return true;
        }
        if let Some((ref prev_tok, _)) = st.previous {
            return constant_time_str_eq(got, prev_tok);
        }
        false
    }
    pub fn extract_matching_cookie(&self, headers: &HeaderMap) -> Option<String> {
        let prefix = format!("{SESSION_COOKIE_NAME}=");
        for val in headers.get_all(header::COOKIE) {
            let Ok(raw) = val.to_str() else {
                continue;
            };
            for part in raw.split(';') {
                let trimmed = part.trim();
                if let Some(got) = trimmed.strip_prefix(&prefix) {
                    if !got.is_empty() && self.matches(got) {
                        return Some(got.to_string());
                    }
                }
            }
        }
        None
    }
}

pub fn session_cookie_ok_ring(headers: &HeaderMap, ring: &SessionTokenRing) -> bool {
    ring.extract_matching_cookie(headers).is_some()
}

pub fn session_cookie_ok(headers: &HeaderMap, expected_token: &str) -> bool {
    if expected_token.is_empty() {
        return false;
    }
    let prefix = format!("{SESSION_COOKIE_NAME}=");
    for val in headers.get_all(header::COOKIE) {
        let Ok(raw) = val.to_str() else {
            continue;
        };
        for part in raw.split(';') {
            let trimmed = part.trim();
            if let Some(got) = trimmed.strip_prefix(&prefix) {
                if !got.is_empty() && constant_time_str_eq(got, expected_token) {
                    return true;
                }
            }
        }
    }
    false
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SyncAuthMode {
    Token,
    Tailscale,
    Session,
}

pub fn resolve_sync_authorization_with_policy(
    peer_ip: IpAddr,
    headers: &HeaderMap,
    sync_token: &str,
    lan_mode: bool,
    session_token: &str,
    expected_ts_host: Option<&str>,
    allowed_ts_users: &[String],
) -> Option<SyncAuthMode> {
    if headers.contains_key("tailscale-funnel-request") {
        return None;
    }
    if sync_token_matches(&sync_token_from_headers(headers), sync_token) {
        return Some(SyncAuthMode::Token);
    }
    if is_trusted_tailscale_user_request_with_policy(
        peer_ip,
        headers,
        expected_ts_host,
        allowed_ts_users,
    ) {
        return Some(SyncAuthMode::Tailscale);
    }
    let host_raw = headers.get(header::HOST).and_then(|v| v.to_str().ok());
    if lan_mode
        && is_loopback_ip(peer_ip)
        && is_loopback_http_host(host_raw)
        && !has_proxy_forwarding_headers(headers)
        && session_cookie_ok(headers, session_token)
    {
        return Some(SyncAuthMode::Session);
    }
    None
}

pub fn resolve_sync_authorization_with_ring(
    peer_ip: IpAddr,
    headers: &HeaderMap,
    sync_token: &str,
    lan_mode: bool,
    session_ring: &SessionTokenRing,
    expected_ts_host: Option<&str>,
    allowed_ts_users: &[String],
) -> Option<SyncAuthMode> {
    if headers.contains_key("tailscale-funnel-request") {
        return None;
    }
    if sync_token_matches(&sync_token_from_headers(headers), sync_token) {
        return Some(SyncAuthMode::Token);
    }
    if is_trusted_tailscale_user_request_with_policy(
        peer_ip,
        headers,
        expected_ts_host,
        allowed_ts_users,
    ) {
        return Some(SyncAuthMode::Tailscale);
    }
    let host_raw = headers.get(header::HOST).and_then(|v| v.to_str().ok());
    if lan_mode
        && is_loopback_ip(peer_ip)
        && is_loopback_http_host(host_raw)
        && !has_proxy_forwarding_headers(headers)
        && session_cookie_ok_ring(headers, session_ring)
    {
        return Some(SyncAuthMode::Session);
    }
    None
}

pub fn resolve_sync_authorization(
    peer_ip: IpAddr,
    headers: &HeaderMap,
    sync_token: &str,
    lan_mode: bool,
    session_token: &str,
) -> Option<SyncAuthMode> {
    resolve_sync_authorization_with_policy(
        peer_ip,
        headers,
        sync_token,
        lan_mode,
        session_token,
        None,
        &[],
    )
}

#[derive(Debug)]
struct Bucket {
    started_at: Instant,
    count: u32,
}

#[derive(Debug)]
pub struct RateLimiter {
    window: Duration,
    limit: u32,
    buckets: Mutex<HashMap<String, Bucket>>,
}

impl RateLimiter {
    pub fn new(limit: u32, window: Duration) -> Self {
        Self {
            window,
            limit: limit.max(1),
            buckets: Mutex::new(HashMap::new()),
        }
    }

    pub fn check(&self, key: &str, is_poll: bool) -> Result<(), u64> {
        let mut map = self.buckets.lock().unwrap();
        let now = Instant::now();
        if map.len() > 256 {
            let win = self.window;
            map.retain(|_, b| now.duration_since(b.started_at) < win);
        }
        let max_allowed = if is_poll {
            self.limit.max(240)
        } else {
            self.limit
        };
        if map.len() >= 2048 && !map.contains_key(key) {
            // AF-21: Evict unblocked low-count buckets first so an attacker flooding random keys
            // cannot evict an actively rate-limited bucket.
            let candidate = map
                .iter()
                .filter(|(_, b)| b.count < max_allowed)
                .min_by_key(|(_, b)| (b.count, b.started_at))
                .or_else(|| map.iter().min_by_key(|(_, b)| b.started_at))
                .map(|(k, _)| k.clone());
            if let Some(evict_key) = candidate {
                map.remove(&evict_key);
            }
        }
        let entry = map.entry(key.to_string()).or_insert_with(|| Bucket {
            started_at: now,
            count: 0,
        });
        let elapsed = now.duration_since(entry.started_at);
        if elapsed >= self.window {
            entry.started_at = now;
            entry.count = 0;
        }
        entry.count += 1;
        if entry.count > max_allowed {
            let rem = self
                .window
                .saturating_sub(now.duration_since(entry.started_at));
            let retry = rem.as_secs().max(1);
            Err(retry)
        } else {
            Ok(())
        }
    }
}

#[derive(Debug)]
pub struct AiConcurrencyGate {
    max_concurrent: usize,
    active: AtomicUsize,
}

pub struct AiPermit<'a> {
    gate: &'a AiConcurrencyGate,
}

impl Drop for AiPermit<'_> {
    fn drop(&mut self) {
        self.gate.active.fetch_sub(1, Ordering::SeqCst);
    }
}

pub struct OwnedAiPermit {
    gate: std::sync::Arc<AiConcurrencyGate>,
}

impl Drop for OwnedAiPermit {
    fn drop(&mut self) {
        self.gate.active.fetch_sub(1, Ordering::SeqCst);
    }
}

impl AiConcurrencyGate {
    pub fn new(max_concurrent: usize) -> Self {
        Self {
            max_concurrent: max_concurrent.max(1),
            active: AtomicUsize::new(0),
        }
    }

    pub fn try_acquire(&self) -> Option<AiPermit<'_>> {
        let mut cur = self.active.load(Ordering::SeqCst);
        loop {
            if cur >= self.max_concurrent {
                return None;
            }
            match self
                .active
                .compare_exchange(cur, cur + 1, Ordering::SeqCst, Ordering::SeqCst)
            {
                Ok(_) => return Some(AiPermit { gate: self }),
                Err(actual) => cur = actual,
            }
        }
    }

    pub fn try_acquire_owned(self: &std::sync::Arc<Self>) -> Option<OwnedAiPermit> {
        let mut cur = self.active.load(Ordering::SeqCst);
        loop {
            if cur >= self.max_concurrent {
                return None;
            }
            match self
                .active
                .compare_exchange(cur, cur + 1, Ordering::SeqCst, Ordering::SeqCst)
            {
                Ok(_) => return Some(OwnedAiPermit { gate: self.clone() }),
                Err(actual) => cur = actual,
            }
        }
    }

    pub fn can_start(&self) -> bool {
        self.active.load(Ordering::SeqCst) < self.max_concurrent
    }
}

pub fn rate_limit_subject_key_verified_with_ring(
    peer_ip: IpAddr,
    headers: &HeaderMap,
    session_ring: &SessionTokenRing,
    expected_ts_host: Option<&str>,
    allowed_ts_users: &[String],
) -> String {
    if is_trusted_tailscale_user_request_with_policy(
        peer_ip,
        headers,
        expected_ts_host,
        allowed_ts_users,
    ) {
        if let Some(login) = headers
            .get("tailscale-user-login")
            .and_then(|v| v.to_str().ok())
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            return format!("ts:{login}");
        }
    }
    if is_loopback_ip(peer_ip) {
        if let Some(matched_tok) = session_ring.extract_matching_cookie(headers) {
            let digest = Sha256::digest(matched_tok.as_bytes());
            return format!(
                "{peer_ip}:{:02x}{:02x}{:02x}{:02x}",
                digest[0], digest[1], digest[2], digest[3]
            );
        }
    }
    peer_ip.to_string()
}

pub fn rate_limit_subject_key_verified(
    peer_ip: IpAddr,
    headers: &HeaderMap,
    expected_session_token: &str,
    expected_ts_host: Option<&str>,
    allowed_ts_users: &[String],
) -> String {
    if is_trusted_tailscale_user_request_with_policy(
        peer_ip,
        headers,
        expected_ts_host,
        allowed_ts_users,
    ) {
        if let Some(login) = headers
            .get("tailscale-user-login")
            .and_then(|v| v.to_str().ok())
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            return format!("ts:{login}");
        }
    }
    if is_loopback_ip(peer_ip) && session_cookie_ok(headers, expected_session_token) {
        let digest = Sha256::digest(expected_session_token.as_bytes());
        return format!(
            "{peer_ip}:{:02x}{:02x}{:02x}{:02x}",
            digest[0], digest[1], digest[2], digest[3]
        );
    }
    peer_ip.to_string()
}

pub fn rate_limit_subject_key(peer_ip: IpAddr, headers: &HeaderMap) -> String {
    rate_limit_subject_key_verified(peer_ip, headers, "", None, &[])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rotation_retains_the_previous_session_until_the_grace_deadline() {
        let ring = SessionTokenRing::new(None);
        let mut state = ring.inner.lock().unwrap();
        let previous = state.current.clone();
        let rotation = state.rotated_at + Duration::from_secs(SESSION_TOKEN_ROTATION_SECS);
        SessionTokenRing::rotate_if_needed(&mut state, rotation);
        assert_ne!(state.current, previous);
        assert_eq!(
            state.previous.as_ref().map(|(token, _)| token),
            Some(&previous)
        );
        SessionTokenRing::rotate_if_needed(
            &mut state,
            rotation + Duration::from_secs(SESSION_TOKEN_GRACE_SECS),
        );
        assert!(state.previous.is_none());
    }

    #[test]
    fn webapk_cross_site_navigate_is_allowed_while_fetch_is_blocked() {
        let mut nav = HeaderMap::new();
        nav.insert("sec-fetch-site", "cross-site".parse().unwrap());
        nav.insert("sec-fetch-mode", "navigate".parse().unwrap());
        nav.insert("sec-fetch-dest", "empty".parse().unwrap());
        assert!(is_same_origin_request(&nav));

        let mut xfetch = HeaderMap::new();
        xfetch.insert("sec-fetch-site", "cross-site".parse().unwrap());
        xfetch.insert("sec-fetch-mode", "cors".parse().unwrap());
        assert!(!is_same_origin_request(&xfetch));
    }

    #[test]
    fn tailscale_auth_requires_loopback_ts_host_user_login_and_no_funnel() {
        let lo = IpAddr::V4(Ipv4Addr::LOCALHOST);
        let pub_ip = IpAddr::V4(Ipv4Addr::new(203, 0, 113, 10));
        let mut h = HeaderMap::new();
        h.insert(header::HOST, "seu-servidor.tailnet.ts.net".parse().unwrap());
        h.insert(
            "tailscale-user-login",
            "usuario@example.com".parse().unwrap(),
        );
        assert!(is_trusted_tailscale_user_request(lo, &h));
        assert!(!is_trusted_tailscale_user_request(pub_ip, &h));
        assert_eq!(rate_limit_subject_key(lo, &h), "ts:usuario@example.com");

        h.insert("tailscale-funnel-request", "?1".parse().unwrap());
        assert!(!is_trusted_tailscale_user_request(lo, &h));
    }

    #[test]
    fn peer_gate_rejects_public_and_cgnat_ips_even_in_lan_mode() {
        let lo = IpAddr::V4(Ipv4Addr::LOCALHOST);
        let lan = IpAddr::V4(Ipv4Addr::new(192, 168, 1, 50));
        let cgnat = IpAddr::V4(Ipv4Addr::new(100, 101, 23, 111));
        let public = IpAddr::V4(Ipv4Addr::new(203, 0, 113, 10));

        assert!(is_allowed_general_peer(lo, false));
        assert!(!is_allowed_general_peer(lan, false));
        assert!(is_allowed_general_peer(lan, true));
        assert!(!is_allowed_general_peer(cgnat, true));
        assert!(!is_allowed_general_peer(public, true));
    }

    #[test]
    fn rate_limit_subject_key_handles_ipv4_mapped_loopback_cookie_and_ai_concurrency_gate() {
        let mapped_lo: IpAddr = "::ffff:127.0.0.1".parse().unwrap();
        let mut h = HeaderMap::new();
        h.insert(
            header::COOKIE,
            format!("{SESSION_COOKIE_NAME}=tok_alpha; other=1")
                .parse()
                .unwrap(),
        );
        let key_a = rate_limit_subject_key_verified(mapped_lo, &h, "tok_alpha", None, &[]);
        assert!(
            key_a.starts_with("::ffff:127.0.0.1:") && key_a.len() > "::ffff:127.0.0.1:".len(),
            "IPv4-mapped loopback must isolate rate limit buckets per verified cookie: {key_a}"
        );

        let mut h_multi = HeaderMap::new();
        h_multi.insert(
            header::COOKIE,
            format!("{SESSION_COOKIE_NAME}=nonce_spoof; {SESSION_COOKIE_NAME}=tok_alpha")
                .parse()
                .unwrap(),
        );
        assert_eq!(
            rate_limit_subject_key_verified(mapped_lo, &h_multi, "tok_alpha", None, &[]),
            key_a
        );

        let mut h2 = HeaderMap::new();
        h2.insert(
            header::COOKIE,
            format!("{SESSION_COOKIE_NAME}=tok_beta").parse().unwrap(),
        );
        let key_b = rate_limit_subject_key_verified(mapped_lo, &h2, "tok_beta", None, &[]);
        assert_ne!(key_a, key_b);

        let gate = std::sync::Arc::new(AiConcurrencyGate::new(2));
        assert!(gate.can_start());
        let p1 = gate.try_acquire_owned().expect("first permit");
        let p2 = gate.try_acquire().expect("second permit");
        assert!(!gate.can_start());
        assert!(gate.try_acquire_owned().is_none());
        drop(p2);
        assert!(gate.can_start());
        let p3 = gate.try_acquire_owned().expect("third permit after drop");
        drop(p1);
        drop(p3);
        assert!(gate.can_start());
    }

    #[test]
    fn rate_limiter_evicts_oldest_bucket_at_cap_and_proxy_headers_include_tailscale_login() {
        let mut h_ts = HeaderMap::new();
        h_ts.insert("tailscale-user-login", "user@tailnet".parse().unwrap());
        assert!(has_proxy_forwarding_headers(&h_ts));

        let limiter = RateLimiter::new(2, Duration::from_secs(60));
        for idx in 0..2050 {
            assert!(
                limiter.check(&format!("peer_key_{idx}"), false).is_ok(),
                "bucket {idx} must be admitted after LRU eviction"
            );
        }
    }
}
