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


def build_package(output: Path, *, force: bool = False) -> dict:
    root = Path(__file__).resolve().parents[1]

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
