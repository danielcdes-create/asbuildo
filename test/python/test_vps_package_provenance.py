"""AUD-21 regression tests for VPS musl binary provenance verification."""
from __future__ import annotations

import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import unittest


def _load_vps_pack_module():
    root = Path(__file__).resolve().parents[2]
    mod_path = root / 'scripts' / 'build-vps-package.py'
    spec = importlib.util.spec_from_file_location('build_vps_package', mod_path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _fake_x86_64_elf(stamp: dict | None) -> bytes:
    header = bytearray(64)
    header[0:4] = b'\x7fELF'
    header[4] = 2  # ELFCLASS64
    header[5] = 1  # ELFDATA2LSB
    header[6] = 1  # EV_CURRENT
    header[18:20] = (62).to_bytes(2, 'little')  # EM_X86_64
    body = b''
    if stamp is not None:
        payload = json.dumps(stamp, separators=(',', ':')).encode('utf-8')
        body = b'\x00ASBUILDO_BUILD_STAMP:' + payload + b':END\x00'
    return bytes(header) + body


class VpsPackageProvenanceTest(unittest.TestCase):
    def setUp(self) -> None:
        self.mod = _load_vps_pack_module()

    def test_aud21_rejects_stale_version_missing_stamp_and_commit_mismatch_then_accepts_valid(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            subprocess.run(['git', 'init'], cwd=root, check=True, capture_output=True)
            subprocess.run(
                ['git', 'config', 'user.email', 'ci@asbuildo.test'],
                cwd=root,
                check=True,
                capture_output=True,
            )
            subprocess.run(
                ['git', 'config', 'user.name', 'Asbuildo CI'],
                cwd=root,
                check=True,
                capture_output=True,
            )
            (root / 'README.md').write_text('init\n', encoding='utf-8')
            subprocess.run(['git', 'add', 'README.md'], cwd=root, check=True, capture_output=True)
            subprocess.run(
                ['git', 'commit', '-m', 'init'],
                cwd=root,
                check=True,
                capture_output=True,
            )
            head_sha = subprocess.run(
                ['git', 'rev-parse', 'HEAD'],
                cwd=root,
                check=True,
                capture_output=True,
                text=True,
            ).stdout.strip()
            # Ensure target/ is ignored so git worktree stays clean
            (root / '.gitignore').write_text('target/\n', encoding='utf-8')
            subprocess.run(['git', 'add', '.gitignore'], cwd=root, check=True, capture_output=True)
            subprocess.run(
                ['git', 'commit', '-m', 'ignore target'],
                cwd=root,
                check=True,
                capture_output=True,
            )
            clean_head = subprocess.run(
                ['git', 'rev-parse', 'HEAD'],
                cwd=root,
                check=True,
                capture_output=True,
                text=True,
            ).stdout.strip()

            musl_path = root / self.mod.MUSL_BIN_REL
            musl_path.parent.mkdir(parents=True, exist_ok=True)

            # 1. Missing embedded stamp -> rejected
            musl_path.write_bytes(_fake_x86_64_elf(None))
            with self.assertRaisesRegex(ValueError, 'missing embedded ASBUILDO_BUILD_STAMP'):
                self.mod._verify_musl_binary_provenance(root, '2.1.12')

            # 2. Stale binary from previous version -> rejected
            musl_path.write_bytes(
                _fake_x86_64_elf(
                    {
                        'version': '2.1.11',
                        'commit': clean_head,
                        'target': 'x86_64-unknown-linux-musl',
                    }
                )
            )
            with self.assertRaisesRegex(ValueError, 'Stale musl binary version mismatch'):
                self.mod._verify_musl_binary_provenance(root, '2.1.12')

            # 3. Stale commit from previous HEAD -> rejected
            musl_path.write_bytes(
                _fake_x86_64_elf(
                    {
                        'version': '2.1.12',
                        'commit': head_sha,
                        'target': 'x86_64-unknown-linux-musl',
                    }
                )
            )
            with self.assertRaisesRegex(ValueError, 'Stale musl binary commit mismatch'):
                self.mod._verify_musl_binary_provenance(root, '2.1.12')

            # 4. Matching version, target, and clean HEAD -> accepted & manifest written
            musl_path.write_bytes(
                _fake_x86_64_elf(
                    {
                        'version': '2.1.12',
                        'commit': clean_head,
                        'target': 'x86_64-unknown-linux-musl',
                    }
                )
            )
            manifest = self.mod._verify_musl_binary_provenance(root, '2.1.12')
            self.assertEqual(manifest['version'], '2.1.12')
            self.assertEqual(manifest['source_commit'], clean_head)
            manifest_file = root / self.mod.MUSL_MANIFEST_REL
            self.assertTrue(manifest_file.is_file())

            # 5. ASB-2026-20: Dirty Git worktree MUST fail closed by default instead of skipping commit verification!
            (root / 'README.md').write_text('dirty uncommitted edit\n', encoding='utf-8')
            with self.assertRaisesRegex(ValueError, 'Dirty Git worktree detected'):
                self.mod._verify_musl_binary_provenance(root, '2.1.12')

            # Explicit allow_dirty=True accepts matching HEAD or empty dirty stamp, but STILL rejects stale previous HEAD
            dirty_manifest = self.mod._verify_musl_binary_provenance(
                root, '2.1.12', allow_dirty=True
            )
            self.assertEqual(dirty_manifest['version'], '2.1.12')
            musl_path.write_bytes(
                _fake_x86_64_elf(
                    {
                        'version': '2.1.12',
                        'commit': head_sha,
                        'target': 'x86_64-unknown-linux-musl',
                    }
                )
            )
            with self.assertRaisesRegex(ValueError, 'Stale musl binary commit mismatch'):
                self.mod._verify_musl_binary_provenance(root, '2.1.12', allow_dirty=True)


if __name__ == '__main__':
    unittest.main()
