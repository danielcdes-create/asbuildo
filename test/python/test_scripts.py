"""Automated unit & integration suite for Asbuildo operational Python scripts:
- scripts/proxy_to_vps.py
- scripts/build-vps-package.py
- scripts/gen-guia-campo-pdf.py
"""
from __future__ import annotations

import importlib.util
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tarfile
import tempfile
import unittest
from unittest import mock

REPO_ROOT = Path(__file__).resolve().parents[2]


def _load_script_module(module_name: str, rel_path: str):
    script_path = REPO_ROOT / rel_path
    spec = importlib.util.spec_from_file_location(module_name, script_path)
    if spec is None or spec.loader is None:
        raise RuntimeError(f'Unable to load spec for {script_path}')
    mod = importlib.util.module_from_spec(spec)
    sys.modules[module_name] = mod
    spec.loader.exec_module(mod)
    return mod


proxy_to_vps = _load_script_module('asbuildo_proxy_to_vps', 'scripts/proxy_to_vps.py')
build_vps_pkg = _load_script_module('asbuildo_build_vps_pkg', 'scripts/build-vps-package.py')

try:
    import reportlab  # noqa: F401

    HAS_REPORTLAB = True
except ImportError:
    HAS_REPORTLAB = False

gen_guia_pdf = (
    _load_script_module('asbuildo_gen_guia_pdf', 'scripts/gen-guia-campo-pdf.py')
    if HAS_REPORTLAB
    else None
)


class ProxyToVpsTests(unittest.TestCase):
    def test_ssh_target_validation_blocks_flag_and_shell_injection(self) -> None:
        valid_targets = [
            'asbuildo@meu-servidor.tailnet.ts.net',
            'vps.tailnet.ts.net',
            'deploy_user@100.64.0.42',
        ]
        for target in valid_targets:
            with self.subTest(target=target):
                self.assertTrue(proxy_to_vps._is_valid_ssh_target(target))

        invalid_targets = [
            '',
            '-oProxyCommand=calc.exe',
            '--help',
            'user@-oProxyCommand=sh',
            '-baduser@vps.ts.net',
            '@vps.ts.net',
            'user@',
            'a@b@c',
            'user@vps.ts.net -L 9999:127.0.0.1:22',
            'user@vps.ts.net;id',
            'user@vps.ts.net|cat',
            'user@vps.ts.net`whoami`',
            'user@$HOME',
            'user@vps"quote',
            "user@vps'quote",
            'user@vps\nnewline',
        ]
        for target in invalid_targets:
            with self.subTest(target=target):
                self.assertFalse(proxy_to_vps._is_valid_ssh_target(target))

    def test_dotenv_parsing_and_no_dotenv_override(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            env_file = Path(tmp) / '.env'
            env_file.write_text(
                '# comment\n'
                'export ASBUILDO_VPS_SSH="operador@vps.tailnet.ts.net"\n'
                'ASBUILDO_LOCAL_PORT=5173 # inline comment\n'
                "QUOTED_SINGLE='valor # literal'\n",
                encoding='utf-8',
            )
            with mock.patch.dict(os.environ, {}, clear=False):
                os.environ.pop('ASBUILDO_NO_DOTENV', None)
                parsed = proxy_to_vps._read_local_dotenv(env_file)
                self.assertEqual(parsed['ASBUILDO_VPS_SSH'], 'operador@vps.tailnet.ts.net')
                self.assertEqual(parsed['ASBUILDO_LOCAL_PORT'], '5173')
                self.assertEqual(parsed['QUOTED_SINGLE'], 'valor # literal')

            with mock.patch.dict(os.environ, {'ASBUILDO_NO_DOTENV': '1'}, clear=False):
                self.assertEqual(proxy_to_vps._read_local_dotenv(env_file), {})

            # Explicit empty env var falls back to default instead of leaking .env
            with mock.patch.dict(os.environ, {'ASBUILDO_VPS_SSH': ''}, clear=False):
                self.assertEqual(
                    proxy_to_vps._cfg({'ASBUILDO_VPS_SSH': 'from_dotenv@ts.net'}, 'ASBUILDO_VPS_SSH'),
                    '',
                )

    def test_port_bounds_and_check_config_mode(self) -> None:
        with mock.patch('sys.stderr', new_callable=io.StringIO):
            self.assertEqual(proxy_to_vps._parse_port('5173', 'local'), 5173)
            self.assertEqual(proxy_to_vps._parse_port('1', 'local'), 1)
            self.assertEqual(proxy_to_vps._parse_port('65535', 'local'), 65535)
            self.assertIsNone(proxy_to_vps._parse_port('0', 'local'))
            self.assertIsNone(proxy_to_vps._parse_port('65536', 'local'))
            self.assertIsNone(proxy_to_vps._parse_port('not-a-port', 'local'))

        with mock.patch.dict(
            os.environ,
            {
                'ASBUILDO_NO_DOTENV': '1',
                'ASBUILDO_VPS_SSH': 'asbuildo@vps.tailnet.ts.net',
                'ASBUILDO_LOCAL_PORT': '5173',
                'ASBUILDO_REMOTE_PORT': '5173',
            },
            clear=True,
        ):
            self.assertEqual(proxy_to_vps.main(['--check-config']), 0)

        with mock.patch.dict(os.environ, {'ASBUILDO_NO_DOTENV': '1'}, clear=True):
            with mock.patch('sys.stderr', new_callable=io.StringIO):
                self.assertEqual(proxy_to_vps.main(['--check-config']), 1)

    def test_missing_ssh_binary_and_rapid_255_failure_circuit_breaker(self) -> None:
        env = {
            'ASBUILDO_NO_DOTENV': '1',
            'ASBUILDO_VPS_SSH': 'asbuildo@vps.tailnet.ts.net',
            'ASBUILDO_LOCAL_PORT': '55173',
            'ASBUILDO_REMOTE_PORT': '5173',
        }
        with (
            mock.patch.dict(os.environ, env, clear=True),
            mock.patch.object(proxy_to_vps, '_port_in_use', return_value=False),
            mock.patch('subprocess.Popen', side_effect=FileNotFoundError('ssh missing')),
            mock.patch('sys.stderr', new_callable=io.StringIO) as err_buf,
            mock.patch('sys.stdout', new_callable=io.StringIO),
        ):
            rc = proxy_to_vps.main([])
            self.assertEqual(rc, 1)
            self.assertIn('OpenSSH', err_buf.getvalue())

        captured_cmds: list[list[str]] = []

        class FakeProc:
            def poll(self):
                return 255

            def wait(self, timeout=None):
                return 255

            def terminate(self):
                pass

            def kill(self):
                pass

        def fake_popen(cmd):
            captured_cmds.append(list(cmd))
            return FakeProc()

        with (
            mock.patch.dict(os.environ, env, clear=True),
            mock.patch.object(proxy_to_vps, '_port_in_use', return_value=False),
            mock.patch('subprocess.Popen', side_effect=fake_popen),
            mock.patch('time.sleep'),
            mock.patch('sys.stderr', new_callable=io.StringIO) as err_buf2,
            mock.patch('sys.stdout', new_callable=io.StringIO),
        ):
            rc2 = proxy_to_vps.main([])
            self.assertEqual(rc2, 1)
            self.assertEqual(len(captured_cmds), 5)
            # `--` option terminator must immediately precede the SSH destination
            self.assertEqual(captured_cmds[0][-2:], ['--', 'asbuildo@vps.tailnet.ts.net'])
            self.assertIn('5 falhas rapidas', err_buf2.getvalue())


class BuildVpsPackageTests(unittest.TestCase):
    def _populate_synthetic_repo(self, root: Path, version: str = '2.1.2') -> None:
        (root / 'js' / 'domain').mkdir(parents=True, exist_ok=True)
        (root / 'css').mkdir(parents=True, exist_ok=True)
        (root / 'assets').mkdir(parents=True, exist_ok=True)
        (root / 'src-tauri').mkdir(parents=True, exist_ok=True)
        musl_path = root / build_vps_pkg.MUSL_BIN_REL
        musl_path.parent.mkdir(parents=True, exist_ok=True)

        (root / 'package.json').write_text(json.dumps({'name': 'asbuildo', 'version': version}), encoding='utf-8')
        (root / 'Cargo.toml').write_text(f'[workspace.package]\nversion = "{version}"\n', encoding='utf-8')
        (root / 'js' / 'domain' / 'appVersion.js').write_text(
            f"export const APP_VERSION = '{version}';\n", encoding='utf-8'
        )
        (root / 'index.html').write_text(
            f'<!doctype html><html><body>'
            f'<span id="topbar-app-version">v{version}</span>'
            f'<p id="sync-app-version">Versão v{version}</p>'
            f'<p id="settings-app-version">Versão v{version}</p>'
            f'<footer class="app-footer">Asbuildo v{version}</footer>'
            f'</body></html>',
            encoding='utf-8',
        )
        vcode = build_vps_pkg._semver_to_version_code(version)
        (root / 'src-tauri' / 'tauri.conf.json').write_text(
            json.dumps({'version': version, 'bundle': {'android': {'versionCode': vcode}}}),
            encoding='utf-8',
        )
        (root / 'src-tauri' / 'Cargo.toml').write_text(
            f'[package]\nname = "asbuildo-tauri"\nversion = "{version}"\n', encoding='utf-8'
        )
        (root / 'start-asbuildo.bat').write_text(f'@echo off\necho Asbuildo v{version}\n', encoding='utf-8')
        (root / 'manifest.webmanifest').write_text('{"name":"Asbuildo"}', encoding='utf-8')
        (root / 'sw.js').write_text('// sw\n', encoding='utf-8')
        (root / 'sw-precache.js').write_text('// precache\n', encoding='utf-8')
        (root / 'css' / 'styles.css').write_text('body { margin: 0; }\n', encoding='utf-8')
        (root / 'assets' / 'logo.svg').write_text('<svg></svg>\n', encoding='utf-8')
        # Ephemeral bytecode that must never enter deterministic tarball
        (root / 'js' / '__pycache__').mkdir(parents=True, exist_ok=True)
        (root / 'js' / '__pycache__' / 'junk.pyc').write_bytes(b'junk')
        elf_hdr = bytearray(64)
        elf_hdr[0:4] = b'\x7fELF'
        elf_hdr[4] = 2
        elf_hdr[5] = 1
        elf_hdr[6] = 1
        elf_hdr[18:20] = (62).to_bytes(2, 'little')
        stamp_bytes = json.dumps(
            {'version': version, 'commit': '', 'target': 'x86_64-unknown-linux-musl'},
            separators=(',', ':'),
        ).encode('utf-8')
        musl_path.write_bytes(
            bytes(elf_hdr) + b'\x00ASBUILDO_BUILD_STAMP:' + stamp_bytes + b':END\x00'
        )

    def test_deterministic_tarball_and_version_drift_gates(self) -> None:
        self.assertEqual(build_vps_pkg._semver_to_version_code('2.1.2'), 20102)
        self.assertEqual(build_vps_pkg._semver_to_version_code('v2.10.5-rc.1'), 21005)

        ok_proc = subprocess.CompletedProcess(args=['pwa'], returncode=0, stdout='ok', stderr='')
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / 'repo'
            out_a = Path(tmp) / 'out-a.tar.gz'
            out_b = Path(tmp) / 'out-b.tar.gz'
            self._populate_synthetic_repo(root, '2.1.2')

            with mock.patch('subprocess.run', return_value=ok_proc):
                res_a = build_vps_pkg.build_package(out_a, force=True, root=root)
                res_b = build_vps_pkg.build_package(out_b, force=True, root=root)

            self.assertEqual(res_a['sha256'], res_b['sha256'])
            self.assertEqual(out_a.read_bytes(), out_b.read_bytes())

            with tarfile.open(out_a, 'r:gz') as tf:
                names = tf.getnames()
                self.assertIn(build_vps_pkg.MUSL_BIN_REL.as_posix(), names)
                self.assertFalse(any('__pycache__' in n or n.endswith('.pyc') for n in names))
                bin_member = tf.getmember(build_vps_pkg.MUSL_BIN_REL.as_posix())
                self.assertEqual(bin_member.mode, 0o755)

            # Without --force, existing output raises FileExistsError
            with mock.patch('subprocess.run', return_value=ok_proc):
                with self.assertRaises(FileExistsError):
                    build_vps_pkg.build_package(out_a, force=False, root=root)

            # Stale secondary badge in index.html (#settings-app-version) is caught
            (root / 'index.html').write_text(
                (root / 'index.html').read_text(encoding='utf-8').replace(
                    'id="settings-app-version">Versão v2.1.2<',
                    'id="settings-app-version">Versão v2.1.1<',
                ),
                encoding='utf-8',
            )
            with mock.patch('subprocess.run', return_value=ok_proc):
                with self.assertRaisesRegex(ValueError, 'settings-app-version'):
                    build_vps_pkg.build_package(out_a, force=True, root=root)

            # Restore index.html, corrupt android.versionCode in tauri.conf.json
            self._populate_synthetic_repo(root, '2.1.2')
            (root / 'src-tauri' / 'tauri.conf.json').write_text(
                json.dumps({'version': '2.1.2', 'bundle': {'android': {'versionCode': 20100}}}),
                encoding='utf-8',
            )
            with mock.patch('subprocess.run', return_value=ok_proc):
                with self.assertRaisesRegex(ValueError, 'VersionCode mismatch'):
                    build_vps_pkg.build_package(out_a, force=True, root=root)

            # Failing PWA manifest check raises RuntimeError
            self._populate_synthetic_repo(root, '2.1.2')
            fail_proc = subprocess.CompletedProcess(args=['pwa'], returncode=1, stdout='', stderr='drift')
            with mock.patch('subprocess.run', return_value=fail_proc):
                with self.assertRaisesRegex(RuntimeError, 'PWA precache manifest check failed'):
                    build_vps_pkg.build_package(out_a, force=True, root=root)


@unittest.skipUnless(HAS_REPORTLAB, 'reportlab not installed in this Python environment')
class GenGuiaCampoPdfTests(unittest.TestCase):
    def test_empty_table_resilience_inconsistent_columns_and_pdf_generation(self) -> None:
        assert gen_guia_pdf is not None
        # Separator-only markdown table must not crash with IndexError
        flowables = gen_guia_pdf.guide_flowables(
            '# Título\n\n## Seção 1\n\n| --- | --- |\n\n- [ ] Item de checagem\n'
        )
        self.assertGreaterEqual(len(flowables), 2)

        # Inconsistent table cells raise ValueError
        with self.assertRaises(ValueError):
            gen_guia_pdf.guide_flowables('| Col A | Col B |\n| --- | --- |\n| 1 | 2 | 3 |\n')

        # Full PDF build into isolated temporary directory
        with tempfile.TemporaryDirectory() as tmp:
            src_md = Path(tmp) / 'GUIA-TESTE.md'
            out_pdf = Path(tmp) / 'out' / 'GUIA-TESTE.pdf'
            src_md.write_text(
                '# Guia\n\n## Coleta\n\nTexto com `código` e **negrito** e [link](https://example.com).\n\n'
                '| Campo | Regra |\n| --- | --- |\n| Parede | 3 leituras |\n',
                encoding='utf-8',
            )
            with mock.patch('sys.stdout', new_callable=io.StringIO):
                gen_guia_pdf.build(source_path=src_md, out_path=out_pdf)
            self.assertTrue(out_pdf.is_file())
            pdf_bytes = out_pdf.read_bytes()
            self.assertTrue(pdf_bytes.startswith(b'%PDF-'))


if __name__ == '__main__':
    unittest.main()
