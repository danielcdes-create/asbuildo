use regex::Regex;
use sha2::{Digest, Sha256};
use std::collections::{HashSet, VecDeque};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

#[derive(Debug, Clone)]
pub struct PrecacheManifest {
    pub root: PathBuf,
    pub version: String,
    pub assets: Vec<String>,
    pub source: String,
}

fn to_posix(rel: &Path) -> String {
    rel.components()
        .map(|c| c.as_os_str().to_string_lossy().to_string())
        .collect::<Vec<_>>()
        .join("/")
}

/// Unicode Collation Algorithm (UCA / `String.prototype.localeCompare` default)
/// sort key for ASCII/UTF-8 POSIX asset paths, matching Node's `a.localeCompare(b)`.
fn uca_sort_key(s: &str) -> (Vec<u16>, Vec<u8>) {
    let mut primary = Vec::with_capacity(s.len());
    let mut tertiary = Vec::with_capacity(s.len());
    for ch in s.chars() {
        let (p, t) = match ch {
            '_' => (1u16, 0u8),
            '-' => (2, 0),
            ',' => (3, 0),
            ';' => (4, 0),
            ':' => (5, 0),
            '!' => (6, 0),
            '?' => (7, 0),
            '.' => (8, 0),
            '\'' => (9, 0),
            '"' => (10, 0),
            '(' => (11, 0),
            ')' => (12, 0),
            '[' => (13, 0),
            ']' => (14, 0),
            '{' => (15, 0),
            '}' => (16, 0),
            '@' => (17, 0),
            '*' => (18, 0),
            '/' => (19, 0),
            '\\' => (20, 0),
            '&' => (21, 0),
            '#' => (22, 0),
            '%' => (23, 0),
            '+' => (24, 0),
            '<' => (25, 0),
            '=' => (26, 0),
            '>' => (27, 0),
            '|' => (28, 0),
            '~' => (29, 0),
            '$' => (30, 0),
            '0'..='9' => (40 + (ch as u16 - b'0' as u16), 0),
            'a'..='z' => (60 + (ch as u16 - b'a' as u16), 0),
            'A'..='Z' => (60 + (ch.to_ascii_lowercase() as u16 - b'a' as u16), 1),
            other => (
                200 + (other.to_lowercase().next().unwrap_or(other) as u16),
                u8::from(other.is_uppercase()),
            ),
        };
        primary.push(p);
        tertiary.push(t);
    }
    (primary, tertiary)
}

fn strip_js_comments(source: &str) -> String {
    static BLOCK_RE: OnceLock<Regex> = OnceLock::new();
    static LINE_RE: OnceLock<Regex> = OnceLock::new();
    let without_blocks = BLOCK_RE
        .get_or_init(|| Regex::new(r"(?s)/\*.*?\*/").unwrap())
        .replace_all(source, " ");
    LINE_RE
        .get_or_init(|| Regex::new(r"(?m)(^|[^:\\])//.*$").unwrap())
        .replace_all(&without_blocks, "$1 ")
        .into_owned()
}

pub fn local_module_specifiers(source: &str) -> Vec<String> {
    static STATIC_RE_SINGLE: OnceLock<Regex> = OnceLock::new();
    static STATIC_RE_DOUBLE: OnceLock<Regex> = OnceLock::new();
    static DYN_RE_SINGLE: OnceLock<Regex> = OnceLock::new();
    static DYN_RE_DOUBLE: OnceLock<Regex> = OnceLock::new();

    let cleaned = strip_js_comments(source);
    let mut seen = HashSet::new();
    let mut specs = Vec::new();

    let patterns = [
        STATIC_RE_SINGLE.get_or_init(|| {
            Regex::new(r#"\b(?:import|export)\s+(?:[^'"]*?\s+from\s+)?'([^']+)'"#).unwrap()
        }),
        STATIC_RE_DOUBLE.get_or_init(|| {
            Regex::new(r#"\b(?:import|export)\s+(?:[^'"]*?\s+from\s+)?"([^"]+)""#).unwrap()
        }),
        DYN_RE_SINGLE.get_or_init(|| Regex::new(r#"\bimport\s*\(\s*'([^']+)'\s*\)"#).unwrap()),
        DYN_RE_DOUBLE.get_or_init(|| Regex::new(r#"\bimport\s*\(\s*"([^"]+)"\s*\)"#).unwrap()),
    ];

    for re in patterns {
        for cap in re.captures_iter(&cleaned) {
            if let Some(m) = cap.get(1) {
                let s = m.as_str();
                if s.starts_with('.') && seen.insert(s.to_string()) {
                    specs.push(s.to_string());
                }
            }
        }
    }
    specs
}

fn normalize_lexical_path(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for comp in path.components() {
        match comp {
            std::path::Component::CurDir => {}
            std::path::Component::ParentDir => {
                out.pop();
            }
            other => out.push(other.as_os_str()),
        }
    }
    out
}

fn collect_esm_graph(root: &Path, entry_rel: &Path) -> Result<HashSet<PathBuf>, String> {
    let root_norm = normalize_lexical_path(root);
    let mut collected = HashSet::new();
    let mut queue = VecDeque::new();
    queue.push_back(normalize_lexical_path(&root_norm.join(entry_rel)));

    while let Some(file_path) = queue.pop_front() {
        if collected.contains(&file_path) {
            continue;
        }
        if !file_path.is_file() {
            let rel = file_path.strip_prefix(&root_norm).unwrap_or(&file_path);
            return Err(format!("Import ESM não encontrado: {}", rel.display()));
        }
        collected.insert(file_path.clone());
        let source = fs::read_to_string(&file_path)
            .map_err(|e| format!("Falha ao ler {}: {e}", file_path.display()))?;
        let parent = file_path.parent().unwrap_or(&root_norm);

        for spec in local_module_specifiers(&source) {
            let joined = normalize_lexical_path(&parent.join(&spec));
            let candidate = if joined.extension().is_some() {
                joined
            } else {
                let mut p = joined.into_os_string();
                p.push(".js");
                PathBuf::from(p)
            };
            if !candidate.starts_with(&root_norm) {
                return Err(format!("Import fora da raiz pública: {spec}"));
            }
            queue.push_back(candidate);
        }
    }
    Ok(collected)
}

fn list_files_recursive(dir: &Path) -> Vec<PathBuf> {
    if dir.is_file() {
        return vec![dir.to_path_buf()];
    }
    let Ok(rd) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut entries: Vec<_> = rd.filter_map(Result::ok).collect();
    entries.sort_by_key(|e| uca_sort_key(&e.file_name().to_string_lossy()));
    let mut out = Vec::new();
    for entry in entries {
        let p = entry.path();
        if p.is_dir() {
            out.extend(list_files_recursive(&p));
        } else if p.is_file() {
            out.push(normalize_lexical_path(&p));
        }
    }
    out
}

fn hex_sha256(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let digest = Sha256::digest(bytes);
    let mut out = String::with_capacity(64);
    for &b in digest.as_slice() {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0x0f) as usize] as char);
    }
    out
}

pub fn build_precache_manifest(root: &Path) -> Result<PrecacheManifest, String> {
    let root_norm = normalize_lexical_path(root);
    let mut files = collect_esm_graph(&root_norm, &Path::new("js").join("app.js"))?;

    for rel in [
        PathBuf::from("index.html"),
        Path::new("css").join("styles.css"),
        Path::new("js").join("themeBoot.js"),
        PathBuf::from("manifest.webmanifest"),
    ] {
        let abs = normalize_lexical_path(&root_norm.join(&rel));
        if !abs.is_file() {
            return Err(format!("Asset obrigatório ausente: {}", rel.display()));
        }
        files.insert(abs);
    }

    let mut lazy_files = HashSet::new();
    for asset in list_files_recursive(&root_norm.join("assets")) {
        let skip = asset
            .file_name()
            .and_then(|s| s.to_str())
            .map(|name| {
                let lower = name.to_ascii_lowercase();
                lower.ends_with(".md") || lower.ends_with(".license") || lower.ends_with(".d.ts")
            })
            .unwrap_or(false);
        if skip {
            continue;
        }
        let rel_posix = asset
            .strip_prefix(&root_norm)
            .ok()
            .map(to_posix)
            .unwrap_or_default();
        if rel_posix == "assets/vendor/heic-to.js" {
            files.remove(&asset);
            lazy_files.insert(asset);
            continue;
        }
        files.insert(asset);
    }

    let mut relative_files: Vec<String> = files
        .into_iter()
        .filter_map(|abs| abs.strip_prefix(&root_norm).ok().map(to_posix))
        .collect();
    relative_files.sort_by_key(|s| uca_sort_key(s));

    let mut relative_lazy_files: Vec<String> = lazy_files
        .into_iter()
        .filter_map(|abs| abs.strip_prefix(&root_norm).ok().map(to_posix))
        .collect();
    relative_lazy_files.sort_by_key(|s| uca_sort_key(s));

    let mut version_hasher = Sha256::new();
    for rel in relative_files
        .iter()
        .map(String::as_str)
        .chain(relative_lazy_files.iter().map(String::as_str))
        .chain(std::iter::once("sw.js"))
    {
        let abs = root_norm.join(rel.replace('/', std::path::MAIN_SEPARATOR_STR));
        if !abs.is_file() {
            continue;
        }
        let bytes = fs::read(&abs).map_err(|e| format!("Falha ao ler {rel}: {e}"))?;
        version_hasher.update(rel.as_bytes());
        version_hasher.update([0u8]);
        version_hasher.update(&bytes);
        version_hasher.update([0u8]);
    }
    let full_version_hex = {
        const HEX: &[u8; 16] = b"0123456789abcdef";
        let digest = version_hasher.finalize();
        let mut s = String::with_capacity(64);
        for &b in digest.as_slice() {
            s.push(HEX[(b >> 4) as usize] as char);
            s.push(HEX[(b & 0x0f) as usize] as char);
        }
        s
    };
    let version = full_version_hex[..16].to_string();

    let assets: Vec<String> = relative_files.iter().map(|r| format!("./{r}")).collect();
    let lazy_assets: Vec<String> = relative_lazy_files
        .iter()
        .map(|r| format!("./{r}"))
        .collect();
    let mut integrity_lines = Vec::with_capacity(relative_files.len());
    for rel in &relative_files {
        let abs = root_norm.join(rel.replace('/', std::path::MAIN_SEPARATOR_STR));
        let bytes = fs::read(&abs).map_err(|e| format!("Falha ao ler {rel}: {e}"))?;
        let digest = hex_sha256(&bytes);
        let key_json = serde_json::to_string(&format!("./{rel}")).unwrap();
        let dig_json = serde_json::to_string(&digest).unwrap();
        integrity_lines.push(format!("    {key_json}: {dig_json},"));
    }
    let mut lazy_integrity_lines = Vec::with_capacity(relative_lazy_files.len());
    for rel in &relative_lazy_files {
        let abs = root_norm.join(rel.replace('/', std::path::MAIN_SEPARATOR_STR));
        let bytes = fs::read(&abs).map_err(|e| format!("Falha ao ler {rel}: {e}"))?;
        let digest = hex_sha256(&bytes);
        let key_json = serde_json::to_string(&format!("./{rel}")).unwrap();
        let dig_json = serde_json::to_string(&digest).unwrap();
        lazy_integrity_lines.push(format!("    {key_json}: {dig_json},"));
    }

    let mut lines = Vec::with_capacity(
        assets.len() + integrity_lines.len() + lazy_assets.len() + lazy_integrity_lines.len() + 16,
    );
    lines
        .push("/* Arquivo gerado por scripts/build-pwa.mjs. Não edite manualmente. */".to_string());
    lines.push("self.__ASBUILDO_PRECACHE = Object.freeze({".to_string());
    lines.push(format!("  version: '{version}',"));
    lines.push("  assets: Object.freeze([".to_string());
    for a in &assets {
        lines.push(format!("    {},", serde_json::to_string(a).unwrap()));
    }
    lines.push("  ]),".to_string());
    lines.push("  integrity: Object.freeze({".to_string());
    lines.extend(integrity_lines);
    lines.push("  }),".to_string());
    lines.push("  lazyAssets: Object.freeze([".to_string());
    for a in &lazy_assets {
        lines.push(format!("    {},", serde_json::to_string(a).unwrap()));
    }
    lines.push("  ]),".to_string());
    lines.push("  lazyIntegrity: Object.freeze({".to_string());
    lines.extend(lazy_integrity_lines);
    lines.push("  }),".to_string());
    lines.push("});".to_string());
    lines.push(String::new());

    Ok(PrecacheManifest {
        root: root_norm,
        version,
        assets,
        source: lines.join("\n"),
    })
}

pub fn run_pwa_cli(root: &Path, check_only: bool) -> Result<(), String> {
    let built = build_precache_manifest(root)?;
    let output = built.root.join("sw-precache.js");
    if check_only {
        let current = fs::read_to_string(&output).unwrap_or_default();
        if current != built.source {
            return Err(
                "[pwa] sw-precache.js desatualizado. Execute: npm run pwa:build".to_string(),
            );
        }
        println!(
            "[pwa] manifesto OK: {} ({} assets)",
            built.version,
            built.assets.len()
        );
        return Ok(());
    }
    fs::write(&output, &built.source)
        .map_err(|e| format!("Falha ao gravar sw-precache.js: {e}"))?;
    println!(
        "[pwa] gerado sw-precache.js: {} ({} assets)",
        built.version,
        built.assets.len()
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rust_pwa_builder_matches_existing_sw_precache_exact_format_and_hash() {
        let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
        let repo_root = manifest_dir.parent().unwrap();
        let existing = fs::read_to_string(repo_root.join("sw-precache.js")).unwrap();
        let built = build_precache_manifest(repo_root).unwrap();
        assert_eq!(built.source, existing);
    }
}
