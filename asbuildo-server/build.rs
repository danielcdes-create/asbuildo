use std::env;
use std::path::PathBuf;
use std::process::Command;

fn main() {
    println!("cargo:rerun-if-changed=Cargo.toml");
    println!("cargo:rerun-if-changed=src");
    println!("cargo:rerun-if-changed=../Cargo.toml");
    println!("cargo:rerun-if-changed=../crates/asbuildo-core/Cargo.toml");
    println!("cargo:rerun-if-changed=../crates/asbuildo-core/src");
    println!("cargo:rerun-if-changed=../.git/HEAD");
    println!("cargo:rerun-if-changed=../.git/index");
    println!("cargo:rerun-if-changed=../.git/refs/heads");

    let pkg_version = env::var("CARGO_PKG_VERSION").unwrap_or_else(|_| "0.0.0".to_string());
    let target = env::var("TARGET").unwrap_or_else(|_| "unknown".to_string());

    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap_or_else(|_| ".".into()));
    let repo_root = manifest_dir.parent().unwrap_or(&manifest_dir);

    let head_sha = Command::new("git")
        .arg("-C")
        .arg(repo_root)
        .args(["rev-parse", "HEAD"])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_default();

    let dirty = Command::new("git")
        .arg("-C")
        .arg(repo_root)
        .args(["status", "--porcelain"])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| !String::from_utf8_lossy(&o.stdout).trim().is_empty())
        .unwrap_or(false);

    let commit_stamp = if head_sha.is_empty() || dirty {
        String::new()
    } else {
        head_sha
    };

    println!("cargo:rustc-env=ASBUILDO_BUILD_VERSION={pkg_version}");
    println!("cargo:rustc-env=ASBUILDO_BUILD_TARGET={target}");
    println!("cargo:rustc-env=ASBUILDO_BUILD_COMMIT={commit_stamp}");
}
