"""Build a clean, byte-for-byte deterministic deployment package for Asbuildo VPS deployment (Rust static musl runtime).
Does not include .env, credentials, tests, dev-only scripts or node_modules.
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import io
import json
import os
from pathlib import Path
import re
import subprocess
import tarfile

MUSL_BIN_REL = Path('target/x86_64-unknown-linux-musl/release/asbuildo-server')
MUSL_MANIFEST_REL = Path('target/x86_64-unknown-linux-musl/release/asbuildo-server.manifest.json')
EXPECTED_MUSL_TARGET = 'x86_64-unknown-linux-musl'
STAMP_RE = re.compile(rb'ASBUILDO_BUILD_STAMP:(\{[^\x00\r\n]{1,512}?\}):END')


def _git_provenance(root: Path) -> tuple[str, bool] | None:
    if not (root / '.git').exists():
        return None
    head = subprocess.run(
        ['git', '-C', str(root), 'rev-parse', 'HEAD'],
        capture_output=True,
        text=True,
        check=False,
    )
    status = subprocess.run(
        ['git', '-C', str(root), 'status', '--porcelain'],
        capture_output=True,
        text=True,
        check=False,
    )
    if head.returncode != 0 or status.returncode != 0 or not head.stdout.strip():
        raise ValueError(f'Unable to verify Git HEAD/status provenance in {root}.')
    return head.stdout.strip(), bool(status.stdout.strip())


def _git_clean_commit(root: Path) -> str | None:
    prov = _git_provenance(root)
    if prov is None:
        return None
    head_sha, is_dirty = prov
    return '' if is_dirty else head_sha


def _verify_musl_binary_provenance(
    root: Path,
    pkg_version: str,
    *,
    allow_dirty: bool = False,
) -> dict:
    musl_bin = root / MUSL_BIN_REL
    if not musl_bin.is_file():
        raise FileNotFoundError(
            f'Missing static Linux musl binary at {MUSL_BIN_REL.as_posix()}. '
            'Run `cargo zigbuild --release -p asbuildo-server --target x86_64-unknown-linux-musl` first.'
        )

    raw_bytes = musl_bin.read_bytes()
    if len(raw_bytes) < 64 or raw_bytes[:4] != b'\x7fELF':
        raise ValueError(f'{MUSL_BIN_REL.as_posix()} is not a valid ELF executable.')
    ei_class = raw_bytes[4]
    ei_data = raw_bytes[5]
    e_machine = int.from_bytes(raw_bytes[18:20], 'little')
    if ei_class != 2 or ei_data != 1 or e_machine != 62:
        raise ValueError(
            f'{MUSL_BIN_REL.as_posix()} is not an x86_64 little-endian ELF binary (class={ei_class}, machine={e_machine}).'
        )

    matches = STAMP_RE.findall(raw_bytes)
    if not matches:
        raise ValueError(
            f'{MUSL_BIN_REL.as_posix()} is missing embedded ASBUILDO_BUILD_STAMP provenance. '
            'Rebuild with `cargo zigbuild --release -p asbuildo-server --target x86_64-unknown-linux-musl`.'
        )
    stamps = []
    for m in matches:
        try:
            stamps.append(json.loads(m.decode('utf-8')))
        except Exception as exc:
            raise ValueError(f'Corrupt ASBUILDO_BUILD_STAMP in {MUSL_BIN_REL.as_posix()}: {exc}') from exc

    stamp = stamps[0]
    bin_ver = str(stamp.get('version') or '').strip()
    bin_target = str(stamp.get('target') or '').strip()
    bin_commit = str(stamp.get('commit') or '').strip()
    if bin_ver != pkg_version:
        raise ValueError(
            f'Stale musl binary version mismatch: package.json={pkg_version!r} vs binary={bin_ver!r}. '
            'Rebuild `asbuildo-server` for x86_64-unknown-linux-musl.'
        )
    if bin_target != EXPECTED_MUSL_TARGET:
        raise ValueError(
            f'Unexpected musl binary target: expected {EXPECTED_MUSL_TARGET!r}, got {bin_target!r}.'
        )

    prov = _git_provenance(root)
    expected_commit: str | None = None
    if prov is not None:
        head_sha, is_dirty = prov
        if is_dirty and not allow_dirty:
            raise ValueError(
                'Dirty Git worktree detected before VPS packaging. '
                'Commit all modifications and rebuild `asbuildo-server` for x86_64-unknown-linux-musl '
                '(or pass --allow-dirty for local dev testing only).'
            )
        if not is_dirty:
            expected_commit = head_sha
            if bin_commit != expected_commit:
                raise ValueError(
                    f'Stale musl binary commit mismatch: HEAD={expected_commit!r} vs binary={bin_commit!r}. '
                    'Rebuild `asbuildo-server` after committing.'
                )
        elif bin_commit not in ('', head_sha):
            raise ValueError(
                f'Stale musl binary commit mismatch on dirty worktree: HEAD={head_sha!r} vs binary={bin_commit!r}.'
            )

    bin_sha256 = hashlib.sha256(raw_bytes).hexdigest()
    manifest_path = root / MUSL_MANIFEST_REL
    if manifest_path.is_file():
        existing_manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
        # If an explicit cross-build manifest exists and matches the binary's sha256, enforce its metadata;
        # if the binary was freshly recompiled, overwrite the manifest below ONLY after embedded stamp passed!
        if existing_manifest.get('sha256') == bin_sha256:
            if existing_manifest.get('version') != pkg_version:
                raise ValueError(
                    f'Musl manifest version mismatch: {existing_manifest.get("version")!r} != {pkg_version!r}'
                )
            if existing_manifest.get('target') != EXPECTED_MUSL_TARGET:
                raise ValueError(
                    f'Musl manifest target mismatch: {existing_manifest.get("target")!r} != {EXPECTED_MUSL_TARGET!r}'
                )
            if (
                expected_commit
                and existing_manifest.get('source_commit')
                and existing_manifest.get('source_commit') != expected_commit
            ):
                raise ValueError(
                    f'Musl manifest commit mismatch: {existing_manifest.get("source_commit")!r} != {expected_commit!r}'
                )

    manifest_data = {
        'version': pkg_version,
        'target': EXPECTED_MUSL_TARGET,
        'source_commit': bin_commit,
        'sha256': bin_sha256,
        'size_bytes': len(raw_bytes),
    }
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text(json.dumps(manifest_data, indent=2) + '\n', encoding='utf-8')
    return manifest_data


def _semver_to_version_code(version: str) -> int:
    clean = version.strip().lstrip('vV').split('-', 1)[0].split('+', 1)[0]
    parts = clean.split('.')
    if len(parts) != 3 or not all(p.isdigit() for p in parts):
        raise ValueError(f'Invalid semver version: {version!r}')
    major, minor, patch = (int(p) for p in parts)
    return major * 10_000 + minor * 100 + patch


def _verify_release_gates(root: Path, *, allow_dirty: bool = False) -> str:
    pkg = json.loads((root / 'package.json').read_text(encoding='utf-8'))
    pkg_version = str(pkg.get('version') or '').strip()
    if not pkg_version:
        raise ValueError('package.json version is empty.')
    expected_version_code = _semver_to_version_code(pkg_version)

    cargo_toml = (root / 'Cargo.toml').read_text(encoding='utf-8')
    cargo_match = re.search(r'^version\s*=\s*"([^"]+)"', cargo_toml, flags=re.MULTILINE)
    cargo_version = cargo_match.group(1).strip() if cargo_match else ''
    if cargo_version != pkg_version:
        raise ValueError(
            f'Version mismatch: package.json={pkg_version!r} vs Cargo.toml={cargo_version!r}'
        )

    app_ver_src = (root / 'js' / 'domain' / 'appVersion.js').read_text(encoding='utf-8')
    match = re.search(r"APP_VERSION\s*=\s*['\"]([^'\"]+)['\"]", app_ver_src)
    client_version = match.group(1).strip() if match else ''
    if client_version != pkg_version:
        raise ValueError(
            f'Version mismatch: package.json={pkg_version!r} vs js/domain/appVersion.js={client_version!r}'
        )

    index_html = (root / 'index.html').read_text(encoding='utf-8')
    expected_badge = f'v{pkg_version}'
    for elem_id in ('topbar-app-version', 'sync-app-version', 'settings-app-version'):
        pat = rf'id="{re.escape(elem_id)}"[^>]*>[^<]*{re.escape(expected_badge)}<'
        if not re.search(pat, index_html):
            raise ValueError(
                f'index.html #{elem_id} does not contain {expected_badge!r}. Update index.html before packing.'
            )
    if not re.search(rf'<footer[^>]*class="app-footer"[^>]*>[^<]*{re.escape(expected_badge)}<', index_html):
        raise ValueError(
            f'index.html .app-footer does not contain {expected_badge!r}. Update index.html before packing.'
        )

    tauri_conf_path = root / 'src-tauri' / 'tauri.conf.json'
    if tauri_conf_path.is_file():
        tauri_conf = json.loads(tauri_conf_path.read_text(encoding='utf-8'))
        tauri_ver = str(tauri_conf.get('version') or '').strip()
        if tauri_ver != pkg_version:
            raise ValueError(
                f'Version mismatch: package.json={pkg_version!r} vs src-tauri/tauri.conf.json={tauri_ver!r}'
            )
        android_code = tauri_conf.get('bundle', {}).get('android', {}).get('versionCode')
        if android_code is not None and int(android_code) != expected_version_code:
            raise ValueError(
                f'VersionCode mismatch: expected {expected_version_code} for {pkg_version!r}, '
                f'got src-tauri/tauri.conf.json bundle.android.versionCode={android_code!r}'
            )

    tauri_cargo_path = root / 'src-tauri' / 'Cargo.toml'
    if tauri_cargo_path.is_file():
        tauri_cargo = tauri_cargo_path.read_text(encoding='utf-8')
        tm = re.search(r'^version\s*=\s*"([^"]+)"', tauri_cargo, flags=re.MULTILINE)
        tauri_cargo_ver = tm.group(1).strip() if tm else ''
        if tauri_cargo_ver != pkg_version:
            raise ValueError(
                f'Version mismatch: package.json={pkg_version!r} vs src-tauri/Cargo.toml={tauri_cargo_ver!r}'
            )

    bat_path = root / 'start-asbuildo.bat'
    if bat_path.is_file():
        bat_src = bat_path.read_text(encoding='utf-8')
        if expected_badge not in bat_src:
            raise ValueError(
                f'start-asbuildo.bat does not reference {expected_badge!r}. Update start-asbuildo.bat before packing.'
            )

    _verify_musl_binary_provenance(root, pkg_version, allow_dirty=allow_dirty)

    host_bin_win = root / 'target' / 'release' / 'asbuildo-server.exe'
    host_bin_unix = root / 'target' / 'release' / 'asbuildo-server'
    if host_bin_win.is_file():
        pwa_cmd = [str(host_bin_win), '--build-pwa', '--check']
    elif host_bin_unix.is_file():
        pwa_cmd = [str(host_bin_unix), '--build-pwa', '--check']
    else:
        pwa_cmd = ['node', 'scripts/build-pwa.mjs', '--check']

    pwa_check = subprocess.run(
        pwa_cmd,
        cwd=root,
        capture_output=True,
        text=True,
        check=False,
    )
    if pwa_check.returncode != 0:
        detail = (pwa_check.stderr or pwa_check.stdout or '').strip()
        raise RuntimeError(
            f'PWA precache manifest check failed ({detail}). Run `npm run format && .\\target\\release\\asbuildo-server.exe --build-pwa` first.'
        )
    return pkg_version


def build_package(
    output: Path,
    *,
    force: bool = False,
    root: Path | None = None,
    allow_dirty: bool = False,
) -> dict:
    root = root.resolve() if root is not None else Path(__file__).resolve().parents[1]
    version = _verify_release_gates(root, allow_dirty=allow_dirty)

    top_files = [
        'index.html',
        'manifest.webmanifest',
        'asbuildo.ico',
        'sw.js',
        'sw-precache.js',
        'Dockerfile',
        'docker-compose.yml',
        '.dockerignore',
        'LICENSE',
        'THIRD_PARTY_NOTICES.md',
    ]

    entries = [root / f for f in top_files if (root / f).is_file()]
    entries.append(root / MUSL_BIN_REL)
    if (root / MUSL_MANIFEST_REL).is_file():
        entries.append(root / MUSL_MANIFEST_REL)

    excluded_rel = {'js/domain/xaiClient.js', 'js/ui/photoAnnotator.js'}
    for d in ('css', 'js', 'assets'):
        for path in (root / d).rglob('*'):
            if path.is_file():
                if path.suffix in {'.pyc', '.pyo', '.swp'} or '__pycache__' in path.parts:
                    continue
                if path.relative_to(root).as_posix() in excluded_rel:
                    continue
                entries.append(path)

    entries = sorted(set(entries), key=lambda p: p.relative_to(root).as_posix())

    for source in entries:
        if source.is_symlink() or not source.is_file():
            raise ValueError(f'Missing or linked source: {source.relative_to(root)}')

    if output.exists() and not force:
        raise FileExistsError(f'Output already exists: {output} (pass --force to overwrite)')

    output.parent.mkdir(parents=True, exist_ok=True)
    temp_output = output.with_name(f'{output.name}.{os.getpid()}.tmp')

    total_bytes = 0
    try:
        with temp_output.open('wb') as raw_stream:
            with gzip.GzipFile(filename='', mode='wb', fileobj=raw_stream, mtime=0) as gz_stream:
                with tarfile.open(fileobj=gz_stream, mode='w') as archive:
                    for source in entries:
                        arcname = source.relative_to(root).as_posix()
                        data = source.read_bytes()
                        info = tarfile.TarInfo(name=arcname)
                        info.size = len(data)
                        info.mtime = 0
                        info.uid = 0
                        info.gid = 0
                        info.uname = ''
                        info.gname = ''
                        info.mode = 0o755 if arcname == MUSL_BIN_REL.as_posix() else 0o644
                        total_bytes += len(data)
                        archive.addfile(info, io.BytesIO(data))
        os.replace(temp_output, output)
    finally:
        if temp_output.exists():
            temp_output.unlink(missing_ok=True)

    with output.open('rb') as stream:
        digest = hashlib.file_digest(stream, 'sha256').hexdigest()

    return {
        'path': str(output.resolve()),
        'version': version,
        'runtime': 'rust-x86_64-unknown-linux-musl',
        'files': len(entries),
        'uncompressed_bytes': total_bytes,
        'package_bytes': output.stat().st_size,
        'sha256': digest,
    }


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('--force', action='store_true', help='Overwrite existing output package')
    parser.add_argument(
        '--allow-dirty',
        action='store_true',
        help='Allow packaging from a dirty Git worktree (local dev verification only)',
    )
    parsed = parser.parse_args()
    result = build_package(parsed.output, force=parsed.force, allow_dirty=parsed.allow_dirty)
    print(json.dumps(result, indent=2, ensure_ascii=False))
