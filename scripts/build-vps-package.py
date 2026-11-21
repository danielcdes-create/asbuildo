"""Build a clean, byte-for-byte deterministic source deployment package for Asbuildo VPS deployment.
Does not include .env, credentials, tests, dev-only scripts or node_modules.
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tarfile

RUNTIME_SCRIPTS = {
    'check-health.mjs',
    'dev-server.mjs',
    'ensure-mongo.mjs',
    'measurement-assets.mjs',
    'measurement-media-chunks.mjs',
    'measurement-photo-jobs.mjs',
    'mongo-client.mjs',
    'mongo-documents.mjs',
    'mongo-store.mjs',
    'sync-store.mjs',
}


def _verify_release_gates(root: Path) -> str:
    pkg = json.loads((root / 'package.json').read_text(encoding='utf-8'))
    pkg_version = str(pkg.get('version') or '').strip()
    if not pkg_version:
        raise ValueError('package.json version is empty.')

    app_ver_src = (root / 'js' / 'domain' / 'appVersion.js').read_text(encoding='utf-8')
    match = re.search(r"APP_VERSION\s*=\s*['\"]([^'\"]+)['\"]", app_ver_src)
    client_version = match.group(1).strip() if match else ''
    if client_version != pkg_version:
        raise ValueError(
            f'Version mismatch: package.json={pkg_version!r} vs js/domain/appVersion.js={client_version!r}'
        )

    index_html = (root / 'index.html').read_text(encoding='utf-8')
    expected_badge = f'v{pkg_version}'
    if f'id="topbar-app-version"' not in index_html or expected_badge not in index_html:
        raise ValueError(
            f'index.html #topbar-app-version does not contain {expected_badge!r}. Update index.html before packing.'
        )

    pwa_check = subprocess.run(
        ['node', 'scripts/build-pwa.mjs', '--check'],
        cwd=root,
        capture_output=True,
        text=True,
        check=False,
    )
    if pwa_check.returncode != 0:
        detail = (pwa_check.stderr or pwa_check.stdout or '').strip()
        raise RuntimeError(
            f'PWA precache manifest check failed ({detail}). Run `npm run format && npm run pwa:build` first.'
        )
    return pkg_version


def build_package(output: Path, *, force: bool = False) -> dict:
    root = Path(__file__).resolve().parents[1]
    version = _verify_release_gates(root)

    top_files = [
        'package.json',
        'package-lock.json',
        'index.html',
        'manifest.webmanifest',
        'asbuildo.ico',
        'sw.js',
        'sw-precache.js',
        'Dockerfile',
        'docker-compose.yml',
        '.dockerignore',
    ]

    entries = [root / f for f in top_files if (root / f).is_file()]

    for d in ('css', 'js', 'assets'):
        for path in (root / d).rglob('*'):
            if path.is_file():
                if path.suffix in {'.pyc', '.pyo', '.swp'} or '__pycache__' in path.parts:
                    continue
                entries.append(path)

    for script_name in sorted(RUNTIME_SCRIPTS):
        script_path = root / 'scripts' / script_name
        if not script_path.is_file():
            raise FileNotFoundError(f'Missing required runtime script: scripts/{script_name}')
        entries.append(script_path)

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
                        info.mode = 0o644
                        total_bytes += len(data)
                        import io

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
        'files': len(entries),
        'uncompressed_bytes': total_bytes,
        'package_bytes': output.stat().st_size,
        'sha256': digest,
    }


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('--force', action='store_true', help='Overwrite existing output package')
    parsed = parser.parse_args()
    result = build_package(parsed.output, force=parsed.force)
    print(json.dumps(result, indent=2, ensure_ascii=False))
