"""AUD-26 regression tests for tools/tuya-recon/_fetch_cloud_keys.py device selection."""
from __future__ import annotations

import importlib.util
import os
from pathlib import Path
import unittest
from unittest.mock import patch


def _load_tuya_module():
    root = Path(__file__).resolve().parents[2]
    mod_path = root / 'tools' / 'tuya-recon' / '_fetch_cloud_keys.py'
    spec = importlib.util.spec_from_file_location('tuya_fetch_cloud_keys', mod_path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class TuyaFetchCloudKeysSelectionTest(unittest.TestCase):
    def setUp(self) -> None:
        self.mod = _load_tuya_module()
        self.devices = [
            {
                'id': 'dev_a',
                'name': 'Trena Laser Sala A',
                'uuid': 'uuid-trena-a',
                'mac': 'AA:BB:CC:DD:EE:01',
                'key': 'secret_a_12345678',
                'category': 'jcy',
            },
            {
                'id': 'dev_b',
                'name': 'Equipamento Medicao B',
                'uuid': 'uuid-trena-b',
                'mac': 'AA:BB:CC:DD:EE:02',
                'key': 'secret_b_12345678',
                'category': 'jcy',
            },
        ]

    def test_aud26_expected_uuid_selects_second_device_despite_first_name_heuristic(self) -> None:
        with patch.dict(
            os.environ,
            {'TUYA_EXPECTED_UUID': 'uuid-trena-b', 'TUYA_EXPECTED_MAC': ''},
            clear=False,
        ):
            chosen = self.mod.pick_device(self.devices)
            self.assertIsNotNone(chosen)
            self.assertEqual(chosen['id'], 'dev_b')
            self.assertEqual(chosen['uuid'], 'uuid-trena-b')

    def test_aud26_expected_uuid_mismatch_refuses_even_single_device(self) -> None:
        with patch.dict(
            os.environ,
            {'TUYA_EXPECTED_UUID': 'uuid-inexistente', 'TUYA_EXPECTED_MAC': ''},
            clear=False,
        ):
            self.assertIsNone(self.mod.pick_device([self.devices[0]]))
            with (
                patch.object(self.mod, 'load_cfg', return_value={'apiRegion': 'us'}),
                patch.object(self.mod, 'try_region', return_value=([self.devices[0]], {})),
                patch.object(self.mod, 'write_env') as mock_write,
            ):
                with self.assertRaises(SystemExit):
                    self.mod.main()
                mock_write.assert_not_called()

    def test_aud26_conflicting_uuid_and_mac_aborts_before_writing(self) -> None:
        with patch.dict(
            os.environ,
            {
                'TUYA_EXPECTED_UUID': 'uuid-trena-a',
                'TUYA_EXPECTED_MAC': 'AA-BB-CC-DD-EE-02',
            },
            clear=False,
        ):
            self.assertIsNone(self.mod.pick_device(self.devices))
            with (
                patch.object(self.mod, 'load_cfg', return_value={'apiRegion': 'us'}),
                patch.object(self.mod, 'try_region', return_value=(self.devices, {})),
                patch.object(self.mod, 'write_env') as mock_write,
            ):
                with self.assertRaises(SystemExit):
                    self.mod.main()
                mock_write.assert_not_called()

    def test_aud26_ambiguous_devices_without_explicit_id_returns_none(self) -> None:
        ambiguous = [
            {'id': 'd1', 'name': 'Trena 1', 'uuid': 'u1', 'mac': '11:22:33:44:55:01'},
            {'id': 'd2', 'name': 'Trena 2', 'uuid': 'u2', 'mac': '11:22:33:44:55:02'},
        ]
        with patch.dict(
            os.environ,
            {'TUYA_EXPECTED_UUID': '', 'TUYA_EXPECTED_MAC': ''},
            clear=False,
        ):
            self.assertIsNone(self.mod.pick_device(ambiguous))


if __name__ == '__main__':
    unittest.main()
