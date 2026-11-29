use crate::security::is_private_lan_ip;
use regex::Regex;
use std::collections::BTreeSet;
use std::env;
use std::net::{IpAddr, UdpSocket};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::OnceLock;
use std::time::Duration;
use tokio::process::Command as TokioCommand;

pub const DEFAULT_TAILSCALE_CMD_TIMEOUT: Duration = Duration::from_secs(5);

#[derive(Debug, Clone)]
pub struct TailscaleResult {
    pub ok: bool,
    pub url: String,
    pub reason: Option<&'static str>,
    pub detail: String,
}

async fn run_cmd_bounded(
    program: &Path,
    args: &[&str],
    timeout: Duration,
) -> Result<std::process::Output, &'static str> {
    let mut cmd = TokioCommand::new(program);
    cmd.args(args)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .kill_on_drop(true);
    let child = cmd.spawn().map_err(|_| "spawn-failed")?;
    match tokio::time::timeout(timeout, child.wait_with_output()).await {
        Ok(Ok(out)) => Ok(out),
        Ok(Err(_)) => Err("exec-failed"),
        Err(_) => Err("timeout"),
    }
}

pub async fn resolve_tailscale_bin_async(timeout: Duration) -> Option<PathBuf> {
    let finder = if cfg!(windows) {
        Path::new("where")
    } else {
        Path::new("which")
    };
    if let Ok(out) = run_cmd_bounded(finder, &["tailscale"], timeout).await {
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

pub fn serve_status_confirms_port(status_text: &str, port: u16) -> bool {
    let port_str = port.to_string();
    let patterns = [
        format!("127.0.0.1:{port_str}"),
        format!("localhost:{port_str}"),
        format!("[::1]:{port_str}"),
    ];
    status_text.lines().any(|line| {
        let lower = line.to_ascii_lowercase();
        patterns.iter().any(|pat| {
            if let Some(idx) = lower.find(pat.as_str()) {
                let after = lower.as_bytes().get(idx + pat.len()).copied();
                !after.is_some_and(|b| b.is_ascii_digit())
            } else {
                false
            }
        })
    })
}

pub async fn enable_tailscale_https_proxy_async(
    port: u16,
    bin_override: Option<PathBuf>,
    cmd_timeout: Duration,
) -> TailscaleResult {
    let bin = match bin_override {
        Some(b) => Some(b),
        None => resolve_tailscale_bin_async(cmd_timeout).await,
    };
    let Some(bin) = bin else {
        return TailscaleResult {
            ok: false,
            url: String::new(),
            reason: Some("not-installed"),
            detail: String::new(),
        };
    };

    let port_arg = port.to_string();
    let res = match run_cmd_bounded(&bin, &["serve", "--bg", &port_arg], cmd_timeout).await {
        Ok(out) => out,
        Err("timeout") => {
            return TailscaleResult {
                ok: false,
                url: String::new(),
                reason: Some("timeout"),
                detail: "Subprocesso tailscale serve excedeu o tempo limite.".to_string(),
            };
        }
        Err(_) => {
            return TailscaleResult {
                ok: false,
                url: String::new(),
                reason: Some("serve-failed"),
                detail: "Falha ao executar tailscale serve.".to_string(),
            };
        }
    };

    let combined = format!(
        "{}\n{}",
        String::from_utf8_lossy(&res.stdout),
        String::from_utf8_lossy(&res.stderr)
    );
    if !res.status.success() {
        return TailscaleResult {
            ok: false,
            url: String::new(),
            reason: Some("serve-failed"),
            detail: combined.trim().chars().take(400).collect(),
        };
    }

    let status_out = match run_cmd_bounded(&bin, &["serve", "status"], cmd_timeout).await {
        Ok(out) if out.status.success() => format!(
            "{}\n{}",
            String::from_utf8_lossy(&out.stdout),
            String::from_utf8_lossy(&out.stderr)
        ),
        Ok(out) => {
            let err_txt = format!(
                "{}\n{}",
                String::from_utf8_lossy(&out.stdout),
                String::from_utf8_lossy(&out.stderr)
            );
            return TailscaleResult {
                ok: false,
                url: String::new(),
                reason: Some("serve-status-failed"),
                detail: err_txt.trim().chars().take(400).collect(),
            };
        }
        Err("timeout") => {
            return TailscaleResult {
                ok: false,
                url: String::new(),
                reason: Some("timeout"),
                detail: "Subprocesso tailscale serve status excedeu o tempo limite.".to_string(),
            };
        }
        Err(_) => String::new(),
    };

    let verified_text = format!("{combined}\n{status_out}");
    let url = extract_ts_url(&status_out)
        .or_else(|| extract_ts_url(&combined))
        .unwrap_or_default();

    if url.is_empty() || !serve_status_confirms_port(&verified_text, port) {
        return TailscaleResult {
            ok: false,
            url: String::new(),
            reason: Some("serve-not-confirmed"),
            detail: verified_text.trim().chars().take(400).collect(),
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

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::tempdir;

    #[test]
    fn serve_status_confirms_exact_loopback_port_and_rejects_dns_only_or_prefix_port() {
        let valid =
            "https://estacao.tail123.ts.net (tailnet only)\n|-- / proxy http://127.0.0.1:5173\n";
        assert!(serve_status_confirms_port(valid, 5173));
        assert!(!serve_status_confirms_port(valid, 517));
        let other_port = "https://estacao.tail123.ts.net\n|-- / proxy http://127.0.0.1:51730\n";
        assert!(!serve_status_confirms_port(other_port, 5173));
        let dns_only = "https://estacao.tail123.ts.net\nNo serve config\n";
        assert!(!serve_status_confirms_port(dns_only, 5173));
    }

    #[tokio::test]
    async fn aud25_tailscale_proxy_enforces_timeout_and_refuses_unconfirmed_forwarding() {
        let dir = tempdir().unwrap();

        // 1. Hung/slow daemon script is terminated within bounded timeout
        let slow_bin = if cfg!(windows) {
            let p = dir.path().join("mock-ts-hang.cmd");
            fs::write(&p, "@echo off\r\nping -n 10 127.0.0.1 >nul\r\n").unwrap();
            p
        } else {
            let p = dir.path().join("mock-ts-hang.sh");
            fs::write(&p, "#!/bin/sh\nsleep 10\n").unwrap();
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let mut perms = fs::metadata(&p).unwrap().permissions();
                perms.set_mode(0o755);
                fs::set_permissions(&p, perms).unwrap();
            }
            p
        };

        let start = std::time::Instant::now();
        let timed_out =
            enable_tailscale_https_proxy_async(5173, Some(slow_bin), Duration::from_millis(250))
                .await;
        assert!(!timed_out.ok);
        assert_eq!(timed_out.reason, Some("timeout"));
        assert!(
            start.elapsed() < Duration::from_secs(4),
            "hung subprocess must be killed promptly on timeout"
        );

        // 2. Output prints `.ts.net` hostname without active port forwarding -> ok: false
        let unforwarded_bin = if cfg!(windows) {
            let p = dir.path().join("mock-ts-unforwarded.cmd");
            fs::write(
                &p,
                "@echo off\r\necho https://pc.tail99.ts.net\r\necho No serve config\r\nexit /b 0\r\n",
            )
            .unwrap();
            p
        } else {
            let p = dir.path().join("mock-ts-unforwarded.sh");
            fs::write(
                &p,
                "#!/bin/sh\necho https://pc.tail99.ts.net\necho No serve config\nexit 0\n",
            )
            .unwrap();
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let mut perms = fs::metadata(&p).unwrap().permissions();
                perms.set_mode(0o755);
                fs::set_permissions(&p, perms).unwrap();
            }
            p
        };
        let unforwarded =
            enable_tailscale_https_proxy_async(5173, Some(unforwarded_bin), Duration::from_secs(2))
                .await;
        assert!(!unforwarded.ok);
        assert_eq!(unforwarded.reason, Some("serve-not-confirmed"));

        // 3. Confirmed serve forwarding for exact port -> ok: true
        let ok_bin = if cfg!(windows) {
            let p = dir.path().join("mock-ts-ok.cmd");
            fs::write(
                &p,
                "@echo off\r\necho https://pc.tail99.ts.net\r\necho proxy http://127.0.0.1:5173\r\nexit /b 0\r\n",
            )
            .unwrap();
            p
        } else {
            let p = dir.path().join("mock-ts-ok.sh");
            fs::write(
                &p,
                "#!/bin/sh\necho https://pc.tail99.ts.net\necho proxy http://127.0.0.1:5173\nexit 0\n",
            )
            .unwrap();
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let mut perms = fs::metadata(&p).unwrap().permissions();
                perms.set_mode(0o755);
                fs::set_permissions(&p, perms).unwrap();
            }
            p
        };
        let confirmed =
            enable_tailscale_https_proxy_async(5173, Some(ok_bin), Duration::from_secs(2)).await;
        assert!(confirmed.ok);
        assert_eq!(confirmed.url, "https://pc.tail99.ts.net");
    }
}
