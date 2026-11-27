use std::fs;
use std::path::PathBuf;

fn main() {
    let manifest_dir =
        PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").unwrap_or_else(|_| ".".into()));
    let dist_dir = manifest_dir.join("..").join("dist-tauri");
    if !dist_dir.join("index.html").is_file() {
        let _ = fs::create_dir_all(&dist_dir);
        let _ = fs::write(
            dist_dir.join("index.html"),
            "<!doctype html><title>Asbuildo</title>",
        );
    }
    let target_os = std::env::var("CARGO_CFG_TARGET_OS");
    if target_os.as_deref() == Ok("android") {
        println!("cargo:rustc-link-arg-cdylib=-Wl,-z,max-page-size=16384");
        println!("cargo:rustc-link-arg-cdylib=-Wl,-z,common-page-size=16384");
    }
    let is_win_msvc = target_os.as_deref() == Ok("windows")
        && std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("msvc");
    if is_win_msvc {
        println!("cargo:rustc-link-arg=/MANIFEST:EMBED");
        println!(
            "cargo:rustc-link-arg=/MANIFESTDEPENDENCY:type='win32' name='Microsoft.Windows.Common-Controls' version='6.0.0.0' processorArchitecture='*' publicKeyToken='6595b64144ccf1df' language='*'"
        );
    }
    tauri_build::build();
    if is_win_msvc {
        // `--bin` already receives `resource.lib` (with RT_MANIFEST ID 1) via `tauri_build::build()`;
        // disabling `/MANIFEST:EMBED` on bins avoids CVT1100 while keeping Common-Controls v6 on `--lib` tests.
        println!("cargo:rustc-link-arg-bins=/MANIFEST:NO");
    }
}
