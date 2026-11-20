"""Puxa uuid/local_key/device_id da nuvem Tuya e grava no .env.

Le tinytuya.json (gitignorado). Ignora apiDeviceID="scan" — esse placeholder
do wizard faz a lib consultar /devices/scan e voltar vazia.

Nao imprime segredos — so nome, categoria e se cada campo veio preenchido.
UUID do anuncio (aa8bd016432767c8) e o teste de sanidade.

    python _fetch_cloud_keys.py
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import tinytuya

HERE = Path(__file__).resolve().parent
CFG_PATH = HERE / "tinytuya.json"
ENV_PATH = HERE / ".env"
EXPECTED_UUID = os.environ.get("TUYA_EXPECTED_UUID", "").strip().lower()
EXPECTED_MAC = os.environ.get("TUYA_EXPECTED_MAC", "").strip().upper().replace(":", "")

# Brasil: conta Smart Life costuma cair em us (America Ocidental).
# Tentamos as regioes comuns se a primeira vier vazia.
REGIONS = ("us", "eu", "us-e", "eu-w", "in", "cn", "az")


def load_cfg() -> dict:
    cfg = json.loads(CFG_PATH.read_text(encoding="utf-8"))
    missing = [k for k in ("apiKey", "apiSecret", "apiRegion") if not cfg.get(k)]
    if missing:
        sys.exit(f"tinytuya.json incompleto: {missing}")
    return cfg


def summarize(dev: dict) -> str:
    name = dev.get("name") or dev.get("customName") or "?"
    cat = dev.get("category") or "?"
    pid = dev.get("productId") or dev.get("product_id") or "?"
    mac = dev.get("mac") or dev.get("mac_addr") or ""
    uuid = str(dev.get("uuid") or "")
    has_key = bool(dev.get("key") or dev.get("local_key") or dev.get("localKey"))
    has_id = bool(dev.get("id") or dev.get("devId") or dev.get("device_id"))
    uuid_match = bool(EXPECTED_UUID and uuid.lower() == EXPECTED_UUID)
    return (
        f"  name={name!r}  cat={cat}  pid={pid}  mac={mac or '-'}  "
        f"id={'yes' if has_id else 'NO'}  key={'yes' if has_key else 'NO'}  "
        f"uuid={'MATCH' if uuid_match else ('yes' if uuid else 'NO')}"
    )


def pick_device(devices: list[dict]) -> dict | None:
    if not devices:
        return None
    for dev in devices:
        uuid = str(dev.get("uuid") or "").lower()
        mac = str(dev.get("mac") or dev.get("mac_addr") or "").upper().replace(":", "")
        name = str(dev.get("name") or "").lower()
        if EXPECTED_UUID and uuid == EXPECTED_UUID:
            return dev
        if EXPECTED_MAC and mac == EXPECTED_MAC:
            return dev
        if "d9" in name or "trena" in name or "laser" in name or "mile" in name:
            return dev
    if len(devices) == 1:
        return devices[0]
    return None


def cloud_for(cfg: dict, region: str) -> tinytuya.Cloud:
    # "scan" e placeholder do wizard tinytuya — se passar isso, a lib
    # tenta GET /devices/scan e devolve erro sem aparelho nenhum.
    cloud = tinytuya.Cloud(
        apiRegion=region,
        apiKey=cfg["apiKey"],
        apiSecret=cfg["apiSecret"],
        apiDeviceID="",
    )
    cloud.use_old_device_list = False
    return cloud


def try_region(cfg: dict, region: str) -> tuple[list[dict], dict | None]:
    try:
        cloud = cloud_for(cfg, region)
    except Exception as err:  # noqa: BLE001
        print(f"regiao {region}: init falhou {type(err).__name__}: {err}")
        return [], None
    if cloud.error:
        err = cloud.error if isinstance(cloud.error, dict) else {"msg": str(cloud.error)}
        print(
            f"regiao {region}: token falhou code={err.get('code') or err.get('Err')} "
            f"msg={err.get('msg') or err.get('Error')}"
        )
        return [], err if isinstance(err, dict) else None
    try:
        raw = cloud.getdevices(verbose=True)
    except Exception as err:  # noqa: BLE001
        print(f"regiao {region}: erro {type(err).__name__}: {err}")
        return [], None
    if not isinstance(raw, dict):
        print(f"regiao {region}: tipo inesperado {type(raw).__name__}")
        return [], None
    devices = raw.get("result")
    if not isinstance(devices, list):
        print(
            f"regiao {region}: sem lista  success={raw.get('success')} "
            f"code={raw.get('code')} msg={raw.get('msg')} keys={list(raw)}"
        )
        return [], raw
    print(f"regiao {region}: {len(devices)} aparelho(s)")
    for dev in devices:
        print(summarize(dev))
    return devices, raw


def write_env(dev: dict) -> None:
    device_id = str(dev.get("id") or dev.get("devId") or dev.get("device_id") or "")
    uuid = str(dev.get("uuid") or "")
    local_key = str(dev.get("key") or dev.get("local_key") or dev.get("localKey") or "")
    category = str(dev.get("category") or "")
    product_id = str(dev.get("productId") or dev.get("product_id") or "")

    if not (device_id and uuid and local_key):
        sys.exit(
            "Aparelho veio incompleto da nuvem "
            f"(id={'yes' if device_id else 'NO'}, "
            f"uuid={'yes' if uuid else 'NO'}, "
            f"key={'yes' if local_key else 'NO'})."
        )

    raw_mac = str(dev.get("mac") or dev.get("mac_addr") or os.environ.get("TUYA_EXPECTED_MAC") or "").strip().upper()
    if len(raw_mac) == 12 and ":" not in raw_mac:
        raw_mac = ":".join(raw_mac[i : i + 2] for i in range(0, 12, 2))

    text = (
        "# Preenchido por _fetch_cloud_keys.py a partir da nuvem Tuya.\n"
        "# Segredo. Nao versionar.\n"
        "\n"
        f"TUYA_ADDRESS={raw_mac}\n"
        f"TUYA_UUID={uuid}\n"
        f"TUYA_LOCAL_KEY={local_key}\n"
        f"TUYA_DEVICE_ID={device_id}\n"
        f"TUYA_CATEGORY={category}\n"
        f"TUYA_PRODUCT_ID={product_id}\n"
    )
    ENV_PATH.write_text(text, encoding="utf-8")
    try:
        os.chmod(ENV_PATH, 0o600)
    except OSError:
        pass
    print(
        f"\n.env gravado. uuid_len={len(uuid)} key_len={len(local_key)} "
        f"id_len={len(device_id)} cat={category or '-'} pid={product_id or '-'}"
    )


def main() -> int:
    cfg = load_cfg()
    preferred = cfg.get("apiRegion") or "us"
    regions = [preferred] + [r for r in REGIONS if r != preferred]

    last_raw = None
    for region in regions:
        devices, raw = try_region(cfg, region)
        last_raw = raw
        if devices:
            chosen = pick_device(devices)
            if not chosen:
                sys.exit(
                    "Mais de um aparelho encontrado na conta Tuya sem correspondencia univoca. "
                    "Defina TUYA_EXPECTED_UUID ou TUYA_EXPECTED_MAC."
                )
            print(f"\nescolhido: {summarize(chosen)}")
            write_env(chosen)
            return 0

    print(
        "\nNenhum aparelho na nuvem. Conta Smart Life provavelmente nao esta "
        "vinculada ao projeto Cloud (Devices -> Link App Account), ou o trial "
        "expirou."
    )
    if last_raw:
        print(f"ultima resposta: code={last_raw.get('code')} msg={last_raw.get('msg')}")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
