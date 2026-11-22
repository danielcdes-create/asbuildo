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
    tauri_build::build()
}
