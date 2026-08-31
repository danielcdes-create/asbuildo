"""Decifra ty_trena_laser.txt com as chaves do .env e imprime os DPs.

Usa os frames ja remontados do dump (secao 5), sem tshark. Cada sessao BLE
tem srand novo — a session_key e resetada na fronteira de sessao.

    python _decode_dump.py
"""

from __future__ import annotations

import re
import sys
from collections import defaultdict
from pathlib import Path
from struct import unpack

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from decode_btsnoop import (  # noqa: E402
    TuyaBLECode,
    TuyaBLEDataPointType,
    TuyaSession,
    calc_crc16,
    describe,
    extract_datapoints,
    load_env,
    scan_raw_for_distance,
)

DUMP = HERE / "ty_trena_laser.txt"

SECTION = re.compile(
    r"^Session\s+(\d+)\s+(phone → device|device → phone)",
    re.MULTILINE,
)
MSG = re.compile(
    r"\[(\d+)\]\s+(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d+)\s+BRT"
    r".*?enc_len=(\d+).*?"
    r"IV=([0-9a-f]+)\s+CT\(\d+B\)=([0-9a-f]+)",
    re.IGNORECASE | re.DOTALL,
)


def parse_dump(text: str) -> list[dict]:
    # Recorta so a secao 5 (frames remontados). O log ATT bruto da secao 6
    # tem os mesmos bytes fragmentados e so poluiria.
    start = text.find("5. TUYA BLE AIR FRAMES")
    end = text.find("6. CHRONOLOGICAL ATT LOG")
    if start < 0:
        body = text
    else:
        body = text[start:end if end > start else None]

    out: list[dict] = []
    parts = re.split(r"(?=^Session\s+\d+\s+)", body, flags=re.MULTILINE)
    for part in parts:
        header = SECTION.search(part)
        if not header:
            continue
        session_n = int(header.group(1))
        direction = "app->dev" if "phone" in header.group(2) and header.group(2).startswith("phone") else "dev->app"
        for match in MSG.finditer(part):
            idx, stamp, enc_len, iv, ct = match.groups()
            head = match.group(0).split("\n", 1)[0]
            flag = 4 if "login_key" in head else 5
            message = bytes([flag]) + bytes.fromhex(iv) + bytes.fromhex(ct)
            out.append(
                {
                    "session": session_n,
                    "idx": int(idx),
                    "stamp": stamp,
                    "direction": direction,
                    "message": message,
                    "enc_len": int(enc_len),
                }
            )
    out.sort(key=lambda item: (item["stamp"], item["session"], item["idx"]))
    return out


def main() -> int:
    env = load_env(HERE / ".env")
    local_key = env.get("TUYA_LOCAL_KEY")
    if not local_key:
        print("TUYA_LOCAL_KEY vazio no .env")
        return 1

    session = TuyaSession(local_key)
    messages = parse_dump(DUMP.read_text(encoding="utf-8"))
    print(f"{len(messages)} mensagem(ns) remontada(s) em {DUMP.name}\n")

    decrypted = 0
    garbage = 0
    dp_values: dict[int, list] = defaultdict(list)
    last_session = None

    for item in messages:
        if item["session"] != last_session:
            last_session = item["session"]
            # Cada sessao BLE tem srand novo. Sem isso a session_key da
            # sessao 1 quebra a sessao 2.
            session.session_key = None
            session.auth_key = None
            print(f"\n===== SESSAO {last_session} =====")

        result = session.decrypt(item["message"])
        stamp = item["stamp"]
        direction = item["direction"]
        if result is None:
            print(f"[{stamp}] {direction}  <sem chave ainda>")
            continue
        security_flag, raw = result
        if len(raw) < 12 or unpack(">H", raw[10:12])[0] + 12 > len(raw):
            garbage += 1
            print(f"[{stamp}] {direction}  lixo apos decifrar")
            continue
        seq_num, response_to, raw_code, length = unpack(">IIHH", raw[:12])
        end = length + 12
        if len(raw) > end + 1:
            (frame_crc,) = unpack(">H", raw[end : end + 2])
            if calc_crc16(raw[:end]) != frame_crc:
                garbage += 1
                print(f"[{stamp}] {direction}  CRC nao bate")
                continue
        data = raw[12:end]
        try:
            code = TuyaBLECode(raw_code)
            code_name = code.name
        except ValueError:
            code = None
            code_name = f"0x{raw_code:04x}"

        decrypted += 1
        print(
            f"[{stamp}] {direction}  {code_name:<26} "
            f"seq={seq_num} resp_to={response_to} len={length} sec=0x{security_flag:02x}"
        )

        if code == TuyaBLECode.FUN_SENDER_DEVICE_INFO and response_to != 0:
            session.absorb_device_info(data)
            if session.session_key:
                print(
                    f"            session_key ok  "
                    f"fw={data[0]}.{data[1]} proto={data[2]}.{data[3]} "
                    f"hw={data[12]}.{data[13]} bound={data[5]} flags={data[4]}"
                )

        if code is None or "DP" not in code.name:
            if data and code not in (
                TuyaBLECode.FUN_SENDER_DEVICE_INFO,
                TuyaBLECode.FUN_SENDER_PAIR,
                TuyaBLECode.FUN_SENDER_DEVICE_STATUS,
                TuyaBLECode.FUN_RECEIVE_TIME1_REQ,
                TuyaBLECode.FUN_RECEIVE_TIME2_REQ,
            ):
                print(f"            payload {data.hex()}")
            elif code == TuyaBLECode.FUN_SENDER_PAIR and len(data) == 1:
                print(f"            pair_result={data[0]}")
            continue

        points = extract_datapoints(data)
        if not points:
            print(f"            (DP vazio/nao parseado) {data.hex()}")
            continue
        for dp_id, dp_type, value_parsed in points:
            dp_values[dp_id].append(value_parsed)
            if dp_type in (TuyaBLEDataPointType.DT_VALUE, TuyaBLEDataPointType.DT_ENUM):
                shown = describe(value_parsed)
            elif dp_type in (TuyaBLEDataPointType.DT_RAW, TuyaBLEDataPointType.DT_BITMAP):
                shown = value_parsed.hex()
            else:
                shown = repr(value_parsed)
            print(f"            DP {dp_id:>3}  {dp_type.name:<10} {shown}")
            if dp_type == TuyaBLEDataPointType.DT_RAW:
                for line in scan_raw_for_distance(value_parsed):
                    print(line)

    print(f"\n{decrypted} decifrada(s); {garbage} lixo.")
    if not dp_values:
        print("Nenhum datapoint.")
        return 0

    print("\nDPs vistos:")
    for dp_id in sorted(dp_values):
        values = dp_values[dp_id]
        distinct = {v.hex() if isinstance(v, bytes) else v for v in values}
        flag = "  <<< MUDA" if len(distinct) > 1 else ""
        print(f"    DP {dp_id:>3}  {len(values):>3} amostra(s), {len(distinct)} valor(es){flag}")
        preview = [v.hex() if isinstance(v, bytes) else v for v in values]
        print(f"             {preview}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
