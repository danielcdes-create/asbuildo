"""
Recon Fase 0 do Mileseey D9 Pro — responde 3 perguntas SEM precisar de chave.

Gate 0 passou (2026-08-09 e de novo 2026-08-30): o D9 Pro e
DC:23:52:71:90:FF, perfil Tuya padrao 0xA201/0x1910/0x2B10/0x2B11.
Gate 2 tambem passou — a medida e o DP 9; use dump.py para ler ao vivo.
Este script continua util para achar a trena (watch/scan) e confirmar GATT.

  1. O aparelho anuncia o serviço Tuya BLE (0xA201)?
  2. As características 0x2B10 (notify) e 0x2B11 (write) existem?
  3. Ele MANDA bytes quando voce aperta MEASURE?  <-- o gate que importa

Se (3) der bytes, a medida trafega por BLE em tempo real e o unico obstaculo
restante e a criptografia (que e conhecida). Se nao vier nada, o app le a
medida por outro caminho e o plano muda.

Uso:
    python recon.py scan
    python recon.py watch   [segundos]
    python recon.py explore <MAC>
    python recon.py sniff   <MAC>   [segundos]

`watch` e o modo de caca: varredura continua que avisa na hora em que um
aparelho novo aparece. Trena a laser dorme em segundos, entao o jeito de
pegar e deixar o watch rodando e ficar apertando MEASURE com ela colada
no PC. Sinal forte (> -70 dBm) sai marcado [PERTO].

IMPORTANTE antes de rodar:
  - Ligue o D9 Pro e habilite LINK no menu de configuracoes.
  - FECHE / force-stop o app Smart Life no celular e desligue o Bluetooth do
    celular. BLE aceita uma conexao por vez; se o celular estiver grudado,
    o PC nao conecta.

Ferramenta exploratoria — nao faz parte do app e nao entra em gate nenhum.
"""

import asyncio
import sys
from datetime import datetime

from bleak import BleakClient, BleakScanner

TUYA_SERVICE = "0000a201-0000-1000-8000-00805f9b34fb"
CHAR_NOTIFY = "00002b10-0000-1000-8000-00805f9b34fb"
CHAR_WRITE = "00002b11-0000-1000-8000-00805f9b34fb"

# Device Information Service (0x180A) — padrao GATT. Se o aparelho expuser,
# da pra ler "Mileseey" / "D9 Pro" em texto e acabar com a duvida de qual MAC
# e a trena.
DEVICE_INFO_CHARS = {
    "00002a29-0000-1000-8000-00805f9b34fb": "fabricante",
    "00002a24-0000-1000-8000-00805f9b34fb": "modelo",
    "00002a25-0000-1000-8000-00805f9b34fb": "n/serie",
    "00002a26-0000-1000-8000-00805f9b34fb": "firmware",
    "00002a27-0000-1000-8000-00805f9b34fb": "hardware",
    "00002a28-0000-1000-8000-00805f9b34fb": "software",
}


def _hex(data: bytes) -> str:
    return " ".join(f"{b:02x}" for b in data)


async def cmd_scan(timeout: float = 12.0) -> None:
    print(f"Varrendo BLE por {timeout:.0f}s… (D9 Pro ligado, LINK habilitado)\n")
    found = await BleakScanner.discover(timeout=timeout, return_adv=True)

    if not found:
        print("Nada encontrado. Bluetooth do PC ligado? D9 Pro com LINK ativo?")
        return

    ranked = sorted(found.values(), key=lambda pair: pair[1].rssi, reverse=True)
    for device, adv in ranked:
        uuids = [u.lower() for u in (adv.service_uuids or [])]
        is_tuya = TUYA_SERVICE in uuids or any(u.startswith("0000a201") for u in uuids)
        mark = "  <<< TUYA BLE" if is_tuya else ""
        name = adv.local_name or device.name or "(sem nome)"

        print(f"{device.address}  rssi={adv.rssi:>4}  {name}{mark}")
        if uuids:
            print(f"    services: {', '.join(uuids)}")
        for company, payload in (adv.manufacturer_data or {}).items():
            print(f"    manufacturer 0x{company:04x}: {_hex(payload)}")
        for uuid, payload in (adv.service_data or {}).items():
            print(f"    service_data {uuid}: {_hex(payload)}")

    print(
        "\nProcure a linha marcada TUYA BLE. Se o D9 Pro aparecer sem 0xA201,\n"
        "ele nao usa a stack Tuya padrao — anote os UUIDs que ele anuncia."
    )


async def cmd_watch(seconds: float = 180.0) -> None:
    """Varredura continua: avisa quando um aparelho aparece ou se aproxima.

    Serve pra caçar um aparelho que dorme sozinho — deixe rodando e vá
    apertando o botao dele. Nao filtra por Tuya de proposito: se a trena
    anunciar outro perfil, ela ainda aparece aqui.
    """
    best: dict[str, int] = {}

    def on_detect(device, adv) -> None:
        rssi = adv.rssi
        previous = best.get(device.address)
        # So imprime novidade real: aparelho inedito ou que ficou bem mais
        # perto. Sem isso o terminal vira cachoeira e a linha que importa passa
        # despercebida.
        if previous is not None and rssi <= previous + 8:
            return
        best[device.address] = max(rssi, previous if previous is not None else rssi)

        uuids = [u.lower() for u in (adv.service_uuids or [])]
        tags = ""
        if any(u.startswith("0000a201") for u in uuids):
            tags += "  <<< TUYA"
        if rssi > -70:
            tags += "  [PERTO]"
        label = "NOVO" if previous is None else "MAIS PERTO"
        name = adv.local_name or device.name or "(sem nome)"
        stamp = datetime.now().strftime("%H:%M:%S")

        print(f"[{stamp}] {label:<10} {device.address}  rssi={rssi:>4}  {name}{tags}")
        if uuids:
            print(f"             services: {', '.join(uuids)}")
        for company, payload in (adv.manufacturer_data or {}).items():
            print(f"             manufacturer 0x{company:04x}: {_hex(payload)}")

    print(
        f"Vigiando por {seconds:.0f}s.\n"
        ">>> Segure o D9 Pro COLADO no PC, habilite LINK e fique apertando\n"
        ">>> MEASURE a cada 3-4s pra ele nao dormir. Procure [PERTO].\n"
        "(Ctrl+C encerra)\n"
    )
    async with BleakScanner(detection_callback=on_detect):
        try:
            await asyncio.sleep(seconds)
        except asyncio.CancelledError:
            pass

    close = sorted((r, a) for a, r in best.items() if r > -70)
    print(f"\n{len(best)} aparelho(s) vistos; {len(close)} com sinal forte (> -70 dBm).")
    for rssi, address in reversed(close):
        print(f"    {address}  rssi={rssi}")
    if not close:
        print(
            "Nenhum sinal forte. A trena nao chegou a anunciar — confira se LINK\n"
            "esta ativo e se o Bluetooth do celular esta mesmo desligado\n"
            "(pareada e conectada, ela para de anunciar)."
        )


async def cmd_explore(address: str) -> None:
    print(f"Conectando em {address}…")
    async with BleakClient(address, timeout=20.0) as client:
        print(f"Conectado. MTU={getattr(client, 'mtu_size', '?')}\n")

        has_notify = has_write = False
        readable: list[tuple[str, str]] = []
        for service in client.services:
            print(f"service {service.uuid}  ({service.description})")
            for char in service.characteristics:
                props = ",".join(char.properties)
                print(f"    char {char.uuid}  [{props}]")
                uuid = char.uuid.lower()
                if uuid == CHAR_NOTIFY:
                    has_notify = True
                if uuid == CHAR_WRITE:
                    has_write = True
                if uuid in DEVICE_INFO_CHARS and "read" in char.properties:
                    readable.append((uuid, char.uuid))

        if readable:
            print("\nIdentificacao do aparelho:")
            for uuid, original in readable:
                try:
                    raw = await client.read_gatt_char(original)
                except Exception as err:  # noqa: BLE001 - leitura best-effort
                    print(f"    {DEVICE_INFO_CHARS[uuid]:<12} <falhou: {err}>")
                    continue
                text = raw.decode("utf-8", errors="replace").strip("\x00").strip()
                print(f"    {DEVICE_INFO_CHARS[uuid]:<12} {text or _hex(raw)}")

        print()
        print(f"0x2B10 notify presente: {has_notify}")
        print(f"0x2B11 write  presente: {has_write}")
        if has_notify and has_write:
            print("\nPerfil Tuya BLE padrao confirmado. Rode agora:  python recon.py sniff " + address)
        else:
            print("\nNao e o perfil Tuya padrao. Anote a lista acima antes de seguir.")


async def cmd_sniff(address: str, seconds: float = 90.0) -> None:
    packets: list[bytes] = []

    def on_notify(_sender, data: bytearray) -> None:
        stamp = datetime.now().strftime("%H:%M:%S.%f")[:-3]
        packets.append(bytes(data))
        print(f"[{stamp}] {len(data):>3}B  {_hex(data)}")

    print(f"Conectando em {address}…")
    async with BleakClient(address, timeout=20.0) as client:
        await client.start_notify(CHAR_NOTIFY, on_notify)
        print(
            "\nEscutando 0x2B10.\n"
            ">>> APERTE O BOTAO MEASURE NO D9 PRO VARIAS VEZES, em distancias\n"
            ">>> diferentes. Anote no papel cada valor que aparecer na tela dele.\n"
        )
        try:
            await asyncio.sleep(seconds)
        finally:
            try:
                await client.stop_notify(CHAR_NOTIFY)
            except Exception:  # noqa: BLE001 - encerramento best-effort
                pass

    print(f"\n{len(packets)} pacote(s) recebido(s).")
    if packets:
        print(
            "VERDE. A medida trafega por BLE. O que sobra e so a cripto Tuya,\n"
            "que e conhecida — passe pra Fase 1 (pegar o local_key)."
        )
    else:
        print(
            "Nenhum byte sem autenticar. Isso e ESPERADO na maioria dos casos:\n"
            "o firmware Tuya so emite datapoints depois do pareamento cifrado.\n"
            "Nao e reprovacao — so significa que o gate real e a Fase 2."
        )


def main() -> int:
    args = sys.argv[1:]
    if not args:
        print(__doc__)
        return 1

    cmd, rest = args[0], args[1:]
    if cmd == "scan":
        asyncio.run(cmd_scan(float(rest[0]) if rest else 12.0))
    elif cmd == "watch":
        try:
            asyncio.run(cmd_watch(float(rest[0]) if rest else 180.0))
        except KeyboardInterrupt:
            print("\nEncerrado.")
    elif cmd == "explore" and rest:
        asyncio.run(cmd_explore(rest[0]))
    elif cmd == "sniff" and rest:
        asyncio.run(cmd_sniff(rest[0], float(rest[1]) if len(rest) > 1 else 90.0))
    else:
        print(__doc__)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
