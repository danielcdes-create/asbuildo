use crate::security::is_private_lan_ip;
use regex::Regex;
use serde_json::Value;
use std::collections::BTreeSet;
use std::env;
use std::net::{IpAddr, UdpSocket};
use std::path::PathBuf;
use std::process::Command;
use std::sync::OnceLock;

#[derive(Debug, Clone)]
pub struct TailscaleResult {
    pub ok: bool,
    pub url: String,
    pub reason: Option<&'static str>,
    pub detail: String,
}

pub fn resolve_tailscale_bin() -> Option<PathBuf> {
    let finder = if cfg!(windows) { "where" } else { "which" };
    if let Ok(out) = Command::new(finder).arg("tailscale").output() {
        if out.status.success() {
            let stdout = String::from_utf8_lossy(&out.stdout);
            if let Some(first) = stdout
                .lines()
                .map(str::trim)
                .find(|s| !s.is_empty())
                .map(PathBuf::from)
                .filter(|p| p.is_file())
            {
                return Some(first);
            }
        }
    }
    if cfg!(windows) {
        if let Ok(pf) = env::var("ProgramFiles") {
            let candidate = PathBuf::from(pf).join("Tailscale").join("tailscale.exe");
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    None
}

fn extract_ts_url(text: &str) -> Option<String> {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"(?i)https://[a-z0-9._-]+\.ts\.net(?::\d+)?").unwrap())
        .find(text)
        .map(|m| m.as_str().to_string())
}

pub fn enable_tailscale_https_proxy(port: u16) -> TailscaleResult {
    let Some(bin) = resolve_tailscale_bin() else {
        return TailscaleResult {
            ok: false,
            url: String::new(),
            reason: Some("not-installed"),
            detail: String::new(),
        };
    };

    let Ok(res) = Command::new(&bin)
        .args(["serve", "--bg", &port.to_string()])
        .output()
    else {
        return TailscaleResult {
            ok: false,
            url: String::new(),
            reason: Some("serve-failed"),
            detail: "Falha ao executar tailscale serve.".to_string(),
        };
    };

    let combined = format!(
        "{}\n{}",
        String::from_utf8_lossy(&res.stdout),
        String::from_utf8_lossy(&res.stderr)
    );
    let mut url = extract_ts_url(&combined).unwrap_or_default();

    if url.is_empty() {
        if let Ok(st) = Command::new(&bin).args(["serve", "status"]).output() {
            let st_text = format!(
                "{}\n{}",
                String::from_utf8_lossy(&st.stdout),
                String::from_utf8_lossy(&st.stderr)
            );
            url = extract_ts_url(&st_text).unwrap_or_default();
        }
    }

    if url.is_empty() {
        if let Ok(js) = Command::new(&bin).args(["status", "--json"]).output() {
            if let Ok(parsed) = serde_json::from_slice::<Value>(&js.stdout) {
                if let Some(dns) = parsed
                    .get("Self")
                    .and_then(|s| s.get("DNSName"))
                    .and_then(Value::as_str)
                    .map(|s| s.trim_end_matches('.').trim())
                    .filter(|s| s.ends_with(".ts.net"))
                {
                    url = format!("https://{dns}");
                }
            }
        }
    }

    if !res.status.success() && url.is_empty() {
        return TailscaleResult {
            ok: false,
            url: String::new(),
            reason: Some("serve-failed"),
            detail: combined.trim().chars().take(400).collect(),
        };
    }

    TailscaleResult {
        ok: true,
        url,
        reason: None,
        detail: combined.trim().chars().take(200).collect(),
    }
}

/// Discovers RFC 1918 / link-local IPv4 addresses on local interfaces without C FFI.
pub fn list_lan_addresses() -> Vec<String> {
    let mut found = BTreeSet::new();

    if let Ok(sock) = UdpSocket::bind("0.0.0.0:0") {
        if sock.connect("192.168.0.1:80").is_ok() {
            if let Ok(local) = sock.local_addr() {
                if let IpAddr::V4(v4) = local.ip() {
                    if !v4.is_loopback() && is_private_lan_ip(IpAddr::V4(v4)) {
                        found.insert(v4.to_string());
                    }
                }
            }
        }
    }

    static IPV4_RE: OnceLock<Regex> = OnceLock::new();
    let re = IPV4_RE.get_or_init(|| Regex::new(r"\b(\d{1,3}(?:\.\d{1,3}){3})\b").unwrap());

    let cmd_out = if cfg!(windows) {
        Command::new("ipconfig").output().ok()
    } else {
        Command::new("ip").args(["-o", "-4", "addr"]).output().ok()
    };

    if let Some(out) = cmd_out {
        let text = String::from_utf8_lossy(&out.stdout);
        for line in text.lines() {
            let lower = line.to_ascii_lowercase();
            if lower.contains("gateway")
                || lower.contains("máscara")
                || lower.contains("mask")
                || lower.contains("brd ")
            {
                let target_slice = if let Some((before_brd, _)) = line.split_once("brd ") {
                    before_brd
                } else if lower.contains("gateway")
                    || lower.contains("mask")
                    || lower.contains("máscara")
                {
                    continue;
                } else {
                    line
                };
                for cap in re.captures_iter(target_slice) {
                    if let Ok(v4) = cap[1].parse::<std::net::Ipv4Addr>() {
                        let oct = v4.octets();
                        if !v4.is_loopback() && oct[3] != 255 && is_private_lan_ip(IpAddr::V4(v4)) {
                            found.insert(v4.to_string());
                        }
                    }
                }
                continue;
            }
            for cap in re.captures_iter(line) {
                if let Ok(v4) = cap[1].parse::<std::net::Ipv4Addr>() {
                    let oct = v4.octets();
                    if !v4.is_loopback() && oct[3] != 255 && is_private_lan_ip(IpAddr::V4(v4)) {
                        found.insert(v4.to_string());
                    }
                }
            }
        }
    }

    found.into_iter().collect()
}
