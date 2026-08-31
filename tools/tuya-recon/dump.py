"""
Fase 2 — conecta no D9 Pro com as chaves da nuvem Tuya e imprime TODO
datapoint que mudar.

Gate 2 PASSOU em 2026-08-30: o PC leu MEASURE ao vivo. Schema confirmado:

    DP  8  unit_switch  enum     (observado 0x76)
    DP  9  dis_current  value    mm  (scale 3, unidade m)  ← a medida
    DP 10  laser        bool     True no MEASURE

Pre-requisitos:
    1. .env nesta pasta (veja .env.example). Rode _fetch_cloud_keys.py se
       o local_key girou depois de um re-pareamento.
    2. vendor/ha_tuya_ble clonado; dump.py extrai vendor/tuya_ble sozinho.
    3. pip install -r requirements.txt

Uso:
    python dump.py [segundos]     # padrao 120

Celular com Bluetooth DESLIGADO, trena ligada com LINK. Aperte MEASURE.
Cada disparo imprime  DP 9  dis_current  NNNN mm = X.XXX m

initialize() so carrega credenciais. O handshake BLE e o despejo inicial
de DPs acontecem em update() (FUN_SENDER_DEVICE_STATUS) — nao pule.
"""

import asyncio
import sys
from datetime import datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent
VENDOR = HERE / "vendor"
CLONE_PACKAGE = VENDOR / "ha_tuya_ble" / "custom_components" / "tuya_ble" / "tuya_ble"

# ATENCAO: NAO coloque .../custom_components/tuya_ble no sys.path. Aquela pasta
# tem arquivos de plataforma do Home Assistant chamados select.py, sensor.py,
# switch.py... que SOMBREIAM a stdlib — o asyncio importa `select` e pega o
# arquivo errado, quebrando tudo de um jeito confuso. So o pacote interno
# (vendor/tuya_ble) entra no path.
if not (VENDOR / "tuya_ble").is_dir() and CLONE_PACKAGE.is_dir():
    import shutil

    print(f"Extraindo pacote isolado -> {VENDOR / 'tuya_ble'}")
    shutil.copytree(CLONE_PACKAGE, VENDOR / "tuya_ble")

if (VENDOR / "tuya_ble").is_dir():
    sys.path.insert(0, str(VENDOR))

try:
    from bleak import BleakScanner
except ImportError:
    sys.exit("bleak nao instalado. Rode: pip install -r requirements.txt")

try:
    from tuya_ble import (  # type: ignore[attr-defined]
        AbstaractTuyaBLEDeviceManager,
        TuyaBLEDevice,
        TuyaBLEDeviceCredentials,
    )
except ImportError:
    try:
        from tuya_ble.manager import (  # type: ignore[import-not-found]
            AbstaractTuyaBLEDeviceManager,
            TuyaBLEDeviceCredentials,
        )
        from tuya_ble.tuya_ble import TuyaBLEDevice  # type: ignore[import-not-found]
    except ImportError:
        sys.exit(
            "Lib tuya_ble nao encontrada. Rode, nesta pasta:\n"
            "  git clone --depth 1 https://github.com/PlusPlus-ua/ha_tuya_ble"
            " vendor/ha_tuya_ble\n"
            "  pip install -r requirements.txt\n"
            "(o proprio dump.py extrai o pacote isolado para vendor/tuya_ble)"
        )


def load_env(path: Path) -> dict[str, str]:
    """Parser de .env minimo — evita dependencia so pra ler 5 chaves."""
    values: dict[str, str] = {}
    if not path.is_file():
        return values
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, raw = line.partition("=")
        values[key.strip()] = raw.strip().strip("'\"")
    return values


class StaticCredentials(AbstaractTuyaBLEDeviceManager):
    """Devolve sempre as chaves do .env — sem nuvem, sem cache."""

    def __init__(self, credentials: TuyaBLEDeviceCredentials) -> None:
        self._credentials = credentials

    async def get_device_credentials(
        self,
        address: str,
        force_update: bool = False,
        save_data: bool = False,
    ) -> TuyaBLEDeviceCredentials | None:
        return self._credentials


# Schema da nuvem Tuya (categoria cjy, confirmado na captura de 2026-08-30):
#   DP 8  unit_switch  enum  ft/inch/cm/mm
#   DP 9  dis_current  value  unit=m scale=3  → inteiro em mm
#   DP 10 (nao documentado na spec) bool  — laser on/off, sobe True no MEASURE
DP_LABEL = {
    8: "unit_switch",
    9: "dis_current",
    10: "laser",
}


def describe(dp_id: int, value: object) -> str:
    """Mostra o inteiro ja na escala certa quando o DP e conhecido."""
    if dp_id == 9 and isinstance(value, int) and not isinstance(value, bool):
        return f"{value} mm  = {value / 1000:.3f} m"
    if dp_id == 10:
        return "ON" if value else "OFF"
    if not isinstance(value, int) or isinstance(value, bool):
        return repr(value)
    return (
        f"{value}   (se mm: {value / 1000:.3f} m | "
        f"se 0,1 mm: {value / 10000:.4f} m | "
        f"se cm: {value / 100:.2f} m)"
    )


async def main(seconds: float) -> int:
    env = load_env(HERE / ".env")
    missing = [
        key
        for key in ("TUYA_ADDRESS", "TUYA_UUID", "TUYA_LOCAL_KEY", "TUYA_DEVICE_ID")
        if not env.get(key)
    ]
    if missing:
        env_path = HERE / ".env"
        print(f"Faltando no .env: {', '.join(missing)}")
        if env_path.is_file():
            print(f"O arquivo ja existe — so falta preencher os campos vazios:\n  {env_path}")
        else:
            print(f"Crie o arquivo copiando o modelo:\n  copy .env.example .env")
        return 1

    credentials = TuyaBLEDeviceCredentials(
        uuid=env["TUYA_UUID"],
        local_key=env["TUYA_LOCAL_KEY"],
        device_id=env["TUYA_DEVICE_ID"],
        category=env.get("TUYA_CATEGORY", ""),
        product_id=env.get("TUYA_PRODUCT_ID", ""),
        device_name="D9 Pro",
        product_model=None,
        product_name=None,
    )

    address = env["TUYA_ADDRESS"]
    print(f"Procurando {address}… (trena ligada, LINK ativo, celular sem Bluetooth)")
    ble_device = await BleakScanner.find_device_by_address(address, timeout=20.0)
    if ble_device is None:
        print("Nao achei o aparelho. Aperte MEASURE pra acordar e tente de novo.")
        return 1

    device = TuyaBLEDevice(StaticCredentials(credentials), ble_device)
    seen: set[int] = set()

    def on_change(datapoints: list) -> None:
        stamp = datetime.now().strftime("%H:%M:%S.%f")[:-3]
        for point in datapoints:
            flag = "  <<< DP NOVO" if point.id not in seen else ""
            seen.add(point.id)
            type_name = getattr(point.type, "name", point.type)
            label = DP_LABEL.get(point.id, "")
            name = f"{label:<12}" if label else "            "
            print(
                f"[{stamp}] DP {point.id:>3}  {name} {type_name:<10} "
                f"{describe(point.id, point.value)}{flag}"
            )

    device.register_callback(on_change)

    print("Carregando credenciais…")
    await device.initialize()
    print("Pareando (handshake cifrado + pedido de status)…")
    # initialize() so carrega o .env. A conexao BLE, o DEVICE_INFO, o PAIR
    # e o despejo inicial de DPs acontecem no primeiro send — update() e esse
    # send (FUN_SENDER_DEVICE_STATUS), igual a integracao do Home Assistant.
    await device.update()
    print("Conectado.\n")
    print(">>> APERTE MEASURE em distancias CONHECIDAS e crescentes.")
    print(">>> Anote o valor da tela a cada disparo.\n")

    try:
        await asyncio.sleep(seconds)
    finally:
        try:
            await device.stop()
        except Exception:  # noqa: BLE001 - encerramento best-effort
            pass

    print(f"\nDPs distintos vistos: {sorted(seen) or 'nenhum'}")
    if seen:
        print(
            "Cruze com os valores da tela. DP 9 (dis_current) em mm e a medida;\n"
            "DP 10 (laser) vai a ON no MEASURE. Schema em README.md."
        )
    else:
        print(
            "Nenhum DP. Antes de concluir, confirme que o handshake passou\n"
            "(sem erro acima) — se pareou e mesmo assim nao emite nada, a medida\n"
            "nao viaja como datapoint."
        )
    return 0


if __name__ == "__main__":
    argument = sys.argv[1] if len(sys.argv) > 1 else "120"
    try:
        raise SystemExit(asyncio.run(main(float(argument))))
    except KeyboardInterrupt:
        print("\nEncerrado.")
