"""
Fase 2b — decodifica uma captura de Bluetooth (btsnoop do Android, pcapng do
nRF Sniffer ou do btvs.exe) e imprime os datapoints do D9 Pro.

Gate 2 ja passou (2026-08-30): a captura ty_trena_laser.txt decifrou o DP 9
(dis_current, mm). Este script continua util pra capturas novas.

Para o dump de 30/08 (frames ja remontados, sem tshark) use _decode_dump.py.

Uso:
    python decode_btsnoop.py btsnoop_hci.log
    python decode_btsnoop.py captura.pcapng --no-decrypt
    python decode_btsnoop.py btsnoop_hci.log --tshark "C:\\...\\tshark.exe"

Sem --no-decrypt ele le as chaves do .env (mesmo arquivo do dump.py).
Com --no-decrypt roda sem chave nenhuma e mostra so o enquadramento e o
TIMING — o que ja responde metade do Gate 2 (existe trafego quando aperto
MEASURE? sim/nao).

Pre-requisitos:
    - Wireshark instalado (usa o tshark que vem junto).
    - A lib vendorizada, igual ao dump.py:
        git clone --depth 1 https://github.com/PlusPlus-ua/ha_tuya_ble \
            vendor/ha_tuya_ble
      Daqui sai o CRC16, o varint, os codigos de comando e os tipos de DP —
      nada de reimplementar protocolo.

ARMADILHA QUE INVALIDA A CAPTURA: a session_key sai do srand, que so trafega
na resposta do DEVICE_INFO, no inicio da conexao. Se voce ligou o log com o
Smart Life JA conectado, esse quadro nao esta na captura e nada de DP
decifra. Ligue o log, desligue e religue o Bluetooth do celular, e SO ENTAO
abra o app.

Ferramenta exploratoria — nao faz parte do app e nao entra em gate nenhum.
"""

import argparse
import hashlib
import shutil
import subprocess
import sys
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from struct import unpack

HERE = Path(__file__).resolve().parent
VENDOR = HERE / "vendor"
CLONE_PACKAGE = VENDOR / "ha_tuya_ble" / "custom_components" / "tuya_ble" / "tuya_ble"

# Mesma armadilha documentada no dump.py: a pasta custom_components/tuya_ble
# tem select.py / sensor.py / switch.py que sombreiam a stdlib. So o pacote
# interno entra no sys.path.
if not (VENDOR / "tuya_ble").is_dir() and CLONE_PACKAGE.is_dir():
    print(f"Extraindo pacote isolado -> {VENDOR / 'tuya_ble'}")
    shutil.copytree(CLONE_PACKAGE, VENDOR / "tuya_ble")

if (VENDOR / "tuya_ble").is_dir():
    sys.path.insert(0, str(VENDOR))

try:
    from Crypto.Cipher import AES
    from tuya_ble.const import TuyaBLECode, TuyaBLEDataPointType
    from tuya_ble.tuya_ble import TuyaBLEDevice
except ImportError as err:
    sys.exit(
        f"Falta a stack vendorizada ({err}). Nesta pasta:\n"
        "  git clone --depth 1 https://github.com/PlusPlus-ua/ha_tuya_ble"
        " vendor/ha_tuya_ble\n"
        "  .\\.venv\\Scripts\\python.exe -m pip install -r requirements.txt"
    )

# Reaproveitados da lib — sao staticmethods puros, sem estado de conexao.
calc_crc16 = TuyaBLEDevice._calc_crc16
unpack_varint = TuyaBLEDevice._unpack_int

# btatt.opcode: os quatro que carregam payload de aplicacao.
OPCODE_DIRECTION = {
    0x1B: "dev->app",  # Handle Value Notification (0x2B10)
    0x1D: "dev->app",  # Handle Value Indication
    0x12: "app->dev",  # Write Request
    0x52: "app->dev",  # Write Command (0x2B11)
}

# Escrito como OR em vez de `in {…}` de proposito: a sintaxe de conjunto
# mudou entre versoes do Wireshark, o OR funciona em todas.
TSHARK_FILTER = " || ".join(f"btatt.opcode == 0x{code:02x}" for code in OPCODE_DIRECTION)

# Faixa plausivel pra uma trena a laser, em milimetros (5 cm a 100 m). Serve
# pra garimpar a medida dentro de um DT_RAW opaco sem afogar o terminal.
PLAUSIBLE_MM = (50, 100_000)

# Se o aparelho falou ate meio segundo depois de o app pedir, e resposta.
SOLICITED_WINDOW = 0.5
# Mensagens do aparelho a menos de 1 s uma da outra sao o mesmo evento fisico.
EVENT_WINDOW = 1.0
# security_flag(1) + iv(16) + um bloco AES(16) = so cabe cabecalho e CRC.
# Mensagem deste tamanho tem payload ZERO: e ack/resposta vazia, nunca um
# comando. Confundir ack com pedido faz todo push virar "solicitado".
EMPTY_MESSAGE_BYTES = 33


def load_env(path: Path) -> dict[str, str]:
    """Parser de .env minimo — mesmo do dump.py, sem dependencia extra."""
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


def describe(value: int) -> str:
    """Mostra o inteiro em varias escalas — a que bater com a tela e a certa."""
    return (
        f"{value}   (se mm: {value / 1000:.3f} m | "
        f"se 0,1 mm: {value / 10000:.4f} m | "
        f"se cm: {value / 100:.2f} m)"
    )


def scan_raw_for_distance(blob: bytes) -> list[str]:
    """Garimpa um DT_RAW opaco atras de algo que pareca uma distancia.

    O README ja preve este caso: se o DP for RAW, a medida e so um numero
    dentro do blob. Aqui varremos janelas de 2 a 4 bytes (big e little
    endian) e reportamos so as que caem na faixa de uma trena — o resto e
    ruido de contador, bateria e checksum.
    """
    hits: list[str] = []
    for width in (2, 3, 4):
        for offset in range(0, len(blob) - width + 1):
            window = blob[offset : offset + width]
            for endian in ("big", "little"):
                value = int.from_bytes(window, endian)
                # Uma linha por janela, com as escalas plausiveis juntas —
                # duas linhas pro mesmo offset so atrapalha a leitura.
                readings = [
                    f"se {unit}: {value / scale / 1000:.3f} m"
                    for scale, unit in ((1, "mm"), (10, "0,1 mm"))
                    if PLAUSIBLE_MM[0] <= value / scale <= PLAUSIBLE_MM[1]
                ]
                if readings:
                    hits.append(
                        f"        off {offset:>2} {width}B {endian:<6} "
                        f"{value:>10}  {' | '.join(readings)}"
                    )
    return hits[:12]


def parse_datapoints(data: bytes, start_pos: int) -> tuple[list[tuple], int]:
    """id(1) | type(1) | len(1) | value — mesmo layout do _parse_datapoints_v3.

    Reexpresso aqui (e nao reaproveitado) porque o metodo da lib e ligado a
    uma instancia de TuyaBLEDevice: ele muta self._datapoints e dispara
    callbacks. Este e puro: recebe bytes, devolve lista.
    """
    out: list[tuple] = []
    pos = start_pos
    while len(data) - pos >= 4:
        dp_id = data[pos]
        pos += 1
        raw_type = data[pos]
        if raw_type > TuyaBLEDataPointType.DT_BITMAP.value:
            raise ValueError(f"tipo de DP invalido: {raw_type}")
        dp_type = TuyaBLEDataPointType(raw_type)
        pos += 1
        data_len = data[pos]
        pos += 1
        end_pos = pos + data_len
        if end_pos > len(data):
            raise ValueError("DP declara mais bytes do que existem")
        raw_value = data[pos:end_pos]

        match dp_type:
            case TuyaBLEDataPointType.DT_RAW | TuyaBLEDataPointType.DT_BITMAP:
                value = raw_value
            case TuyaBLEDataPointType.DT_BOOL:
                value = int.from_bytes(raw_value, "big") != 0
            case TuyaBLEDataPointType.DT_VALUE | TuyaBLEDataPointType.DT_ENUM:
                value = int.from_bytes(raw_value, "big", signed=True)
            case TuyaBLEDataPointType.DT_STRING:
                value = raw_value.decode("utf-8", errors="replace")

        out.append((dp_id, dp_type, value))
        pos = end_pos
    return out, pos


def parse_timestamp(data: bytes, start_pos: int) -> tuple[float, int]:
    """Espelha _parse_timestamp da lib: tipo 0 = ASCII ms, tipo 1 = uint32 s."""
    pos = start_pos
    if pos >= len(data):
        raise ValueError("timestamp truncado")
    time_type = data[pos]
    pos += 1
    if time_type == 0:
        end_pos = pos + 13
        if end_pos > len(data):
            raise ValueError("timestamp truncado")
        return int(data[pos:end_pos].decode()) / 1000, end_pos
    if time_type == 1:
        end_pos = pos + 4
        if end_pos > len(data):
            raise ValueError("timestamp truncado")
        return float(int.from_bytes(data[pos:end_pos], "big")), end_pos
    raise ValueError(f"tipo de timestamp desconhecido: {time_type}")


def extract_datapoints(data: bytes) -> list[tuple]:
    """Acha o offset onde os DPs comecam, testando os layouts conhecidos.

    A lib fixa um offset por codigo, mas a versao dela do FUN_RECEIVE_SIGN_DP
    comeca em 2 (byte de flags entra como id de DP) e os codigos _V4 nem sao
    tratados. Numa captura offline sai mais barato testar os offsets
    plausiveis e ficar com o que consome o buffer inteiro do que adivinhar.
    """
    candidates: list[int] = [0, 2, 3]
    # Layouts com timestamp na frente: descobre onde ele termina.
    for base in (0, 3):
        try:
            _, after = parse_timestamp(data, base)
            candidates.append(after)
        except (ValueError, UnicodeDecodeError):
            pass

    best: list[tuple] = []
    for start in dict.fromkeys(candidates):  # dedup preservando ordem
        try:
            points, end = parse_datapoints(data, start)
        except (ValueError, UnicodeDecodeError):
            continue
        # Parse "limpo" = consumiu tudo menos o resto que nem cabe num DP.
        if points and len(data) - end < 4:
            return points
        if len(points) > len(best):
            best = points
    return best


class Reassembler:
    """Remonta os fragmentos GATT de UM sentido de UMA characteristic.

    Fragmento 0:  varint(0) | varint(total) | byte(versao<<4) | dados
    Fragmento n:  varint(n) | dados

    Mesma logica do _notification_handler da lib, mas sem estado de conexao e
    tolerante a lixo: numa captura chega tudo, inclusive trafego de outros
    servicos, entao o fragmento 0 so e aceito se tiver assinatura de Tuya.
    """

    def __init__(self) -> None:
        self._buffer = bytearray()
        self._expected_length = 0
        self._expected_packet = 0
        self.active = False

    @staticmethod
    def _looks_tuya(total_length: int) -> bool:
        # A mensagem cifrada e security_flag(1) + iv(16) + N blocos AES de 16.
        return 33 <= total_length <= 4096 and (total_length - 17) % 16 == 0

    def feed(self, data: bytes) -> bytes | None:
        """Devolve a mensagem completa quando fecha; None enquanto junta."""
        try:
            packet_num, pos = unpack_varint(data, 0)
        except Exception:  # noqa: BLE001 - fragmento ilegivel, so descarta
            return None

        if packet_num == 0:
            try:
                total_length, pos = unpack_varint(data, pos)
            except Exception:  # noqa: BLE001
                return None
            if not self._looks_tuya(total_length):
                self.active = False
                return None
            pos += 1  # byte de versao do protocolo
            self._buffer = bytearray()
            self._expected_length = total_length
            self._expected_packet = 1
            self.active = True
        elif not self.active or packet_num != self._expected_packet:
            # Fragmento fora de ordem (captura perdeu pacote, tipico do
            # sniffer OTA). Melhor largar a mensagem do que decifrar lixo.
            self.active = False
            return None
        else:
            self._expected_packet += 1

        self._buffer += data[pos:]

        if len(self._buffer) > self._expected_length:
            self.active = False
            return None
        if len(self._buffer) == self._expected_length:
            self.active = False
            return bytes(self._buffer)
        return None


class TuyaSession:
    """Guarda as chaves e decifra. Ordem cronologica importa: a session_key
    so existe depois que a resposta do DEVICE_INFO passa na captura."""

    def __init__(self, local_key: str | None) -> None:
        self.local_key6 = local_key[:6].encode() if local_key else None
        self.login_key = hashlib.md5(self.local_key6).digest() if self.local_key6 else None
        self.session_key: bytes | None = None
        self.auth_key: bytes | None = None
        self.missing_session_key = 0

    def key_for(self, security_flag: int) -> bytes | None:
        return {1: self.auth_key, 4: self.login_key, 5: self.session_key}.get(security_flag)

    def absorb_device_info(self, data: bytes) -> None:
        """srand nos bytes 6..12, auth_key nos 14..46 — igual a lib."""
        if len(data) < 46 or not self.local_key6:
            return
        srand = data[6:12]
        self.session_key = hashlib.md5(self.local_key6 + srand).digest()
        self.auth_key = data[14:46]

    def decrypt(self, message: bytes) -> tuple[int, bytes] | None:
        security_flag = message[0]
        key = self.key_for(security_flag)
        if key is None:
            if security_flag == 5:
                self.missing_session_key += 1
            return None
        iv = message[1:17]
        return security_flag, AES.new(key, AES.MODE_CBC, iv).decrypt(message[17:])


def summarize_timeline(traffic: list[tuple[float, str, int]]) -> None:
    """Separa o que o aparelho falou SOZINHO do que foi resposta ao app.

    E isto que torna o modo sem chave conclusivo. O app fica conversando com
    a trena o tempo todo (polling), e no meio dessa conversa uma mensagem a
    mais nao quer dizer nada. O que importa e quando o aparelho fala sem ter
    sido perguntado: e ai que ALGO aconteceu nele — plausivelmente o MEASURE.

    Separar pedido de ack precisa dos DOIS criterios juntos, porque cada um
    sozinho erra para um lado:

    - so pelo tamanho: o ack vazio de um push faz o push SEGUINTE parecer
      resposta, e o evento some da lista;
    - so pela posicao: um pedido de verdade que caia logo depois de um push
      passa por ack, e o evento aparece inflado.

    Ack e o que esta vazio E vem depois de o aparelho falar. Mensagem com
    payload e sempre pedido; mensagem vazia sem push antes tambem e (o
    DEVICE_INFO pede com payload zero).
    """
    device_times = [t for t, direction, _ in traffic if direction == "dev->app"]
    # Do lado do aparelho, mensagem vazia e ack: nao carrega medida nenhuma.
    pushes = [
        t
        for t, direction, size in traffic
        if direction == "dev->app" and size > EMPTY_MESSAGE_BYTES
    ]
    requests = [
        t
        for t, direction, size in traffic
        if direction == "app->dev"
        and (
            size > EMPTY_MESSAGE_BYTES
            or not any(0 < t - d <= SOLICITED_WINDOW for d in device_times)
        )
    ]
    if not pushes:
        return

    spontaneous = [
        t
        for t in pushes
        if not any(0 < t - w <= SOLICITED_WINDOW for w in requests)
    ]

    events: list[list[float]] = []
    for t in spontaneous:
        if events and t - events[-1][-1] <= EVENT_WINDOW:
            events[-1].append(t)
        else:
            events.append([t])

    print(
        f"\nDas {len(pushes)} mensagem(ns) COM dados vindas do aparelho, "
        f"{len(pushes) - len(spontaneous)} foram\nresposta a um pedido do app e "
        f"{len(spontaneous)} foram espontaneas, em {len(events)} evento(s):"
    )
    start = traffic[0][0]
    for group in events:
        span = (group[-1] - group[0]) * 1000
        print(f"    t+{group[0] - start:7.3f}s   {len(group)} mensagem(ns) em {span:.0f} ms")
    if len(events) > 1:
        gaps = [events[i + 1][0] - events[i][-1] for i in range(len(events) - 1)]
        print(f"    intervalos: {', '.join(f'{g:.1f}s' for g in gaps)}")
    print(
        "\nO primeiro evento logo apos o pareamento costuma ser o despejo de estado\n"
        "inicial. Os demais sao o que interessa: confira se batem com os apertos."
    )


def find_tshark(override: str | None) -> str:
    if override:
        return override
    found = shutil.which("tshark")
    if found:
        return found
    for candidate in (
        r"C:\Program Files\Wireshark\tshark.exe",
        r"C:\Program Files (x86)\Wireshark\tshark.exe",
    ):
        if Path(candidate).is_file():
            return candidate
    sys.exit(
        "tshark nao encontrado. Instale o Wireshark ou passe o caminho:\n"
        '  --tshark "C:\\Program Files\\Wireshark\\tshark.exe"'
    )


def run_tshark(
    tshark: str,
    capture: Path,
    fields: list[str],
    display_filter: str,
    required: bool = True,
) -> list[list[str]]:
    command = [tshark, "-r", str(capture), "-Y", display_filter, "-T", "fields", "-E", "separator=|"]
    for field in fields:
        command += ["-e", field]
    result = subprocess.run(command, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if result.returncode != 0:
        if not required:
            # Nomes de campo mudam entre versoes do Wireshark; passo opcional
            # nao pode derrubar a decodificacao inteira.
            return []
        sys.exit(f"tshark falhou:\n{result.stderr.strip()}")
    rows = []
    for line in result.stdout.splitlines():
        if line.strip():
            rows.append(line.split("|"))
    return rows


def normalize_uuid(raw: str) -> str:
    """btatt.uuid128 sai em little-endian e sem hifens — devolve a forma
    canonica (00002b10-0000-1000-8000-00805f9b34fb)."""
    text = raw.replace("-", "").replace(":", "").strip().lower()
    if len(text) != 32:
        return text
    try:
        big_endian = bytes.fromhex(text)[::-1].hex()
    except ValueError:
        return text
    return (
        f"{big_endian[0:8]}-{big_endian[8:12]}-{big_endian[12:16]}-"
        f"{big_endian[16:20]}-{big_endian[20:32]}"
    )


def report_handles(tshark: str, capture: Path) -> None:
    """Best-effort: mostra o mapa handle -> UUID achado na descoberta GATT.

    E aqui que da pra confirmar o Gate 0 pela sessao do app de verdade: se
    0x2B10 e 0x2B11 aparecem, o D9 Pro roda a stack Tuya padrao.
    """
    # Nao use btatt.characteristic_uuid16/128: apesar do nome, sao campos
    # GERADOS que o Wireshark pendura em cada handle como contexto ("de qual
    # characteristic este handle faz parte"), e nao o UUID declarado no
    # registro. O UUID de verdade e btatt.uuid128 — em little-endian.
    rows = run_tshark(
        tshark,
        capture,
        ["btatt.handle", "btatt.uuid128"],
        "btatt.opcode == 0x09",
        required=False,
    )
    mapping: dict[str, str] = {}
    for row in rows:
        handles = [h for h in (row[0] if len(row) > 0 else "").split(",") if h]
        uuids = [u for u in (row[1] if len(row) > 1 else "").split(",") if u]
        if not handles or not uuids:
            continue
        # Cada characteristic gasta DOIS btatt.handle (declaracao e valor)
        # para um unico UUID. O que interessa e o de valor — o segundo do par.
        if len(handles) == 2 * len(uuids):
            handles = handles[1::2]
        for handle, uuid in zip(handles, uuids):
            mapping.setdefault(handle, normalize_uuid(uuid))

    if not mapping:
        return
    interesting = {h: u for h, u in mapping.items() if u.startswith(("00002b10", "00002b11"))}
    print("Descoberta GATT na captura:")
    if interesting:
        for handle, uuid in sorted(interesting.items()):
            role = "notify (0x2B10)" if uuid.startswith("00002b10") else "write (0x2B11)"
            print(f"    handle {handle} = {uuid}   <<< {role}")
        print("    Perfil Tuya BLE padrao confirmado pela sessao do proprio app.\n")
    else:
        print(
            f"    {len(mapping)} characteristic(s) vistas, nenhuma 0x2B10/0x2B11.\n"
            "    A descoberta pode ter ficado fora da janela de captura (o Android\n"
            "    cacheia o GATT). Nao e reprovacao do Gate 0 por si so.\n"
        )


def parse_hex(value: str) -> bytes:
    cleaned = value.replace(":", "").replace(" ", "").strip()
    if not cleaned:
        return b""
    try:
        return bytes.fromhex(cleaned)
    except ValueError:
        return b""


def parse_opcode(value: str) -> int | None:
    """tshark imprime opcode ora decimal, ora 0x-hex, dependendo da versao."""
    text = value.strip()
    if not text:
        return None
    if text.lower().startswith("0x"):
        try:
            return int(text, 16)
        except ValueError:
            return None
    for base in (10, 16):
        try:
            candidate = int(text, base)
        except ValueError:
            continue
        if candidate in OPCODE_DIRECTION:
            return candidate
    return None


def stamp_of(epoch: str) -> str:
    try:
        return datetime.fromtimestamp(float(epoch)).strftime("%H:%M:%S.%f")[:-3]
    except (ValueError, OSError):
        return "--:--:--.---"


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Decodifica captura Bluetooth do D9 Pro (Tuya BLE) e imprime os DPs."
    )
    parser.add_argument("capture", type=Path, help="btsnoop_hci.log, .pcap ou .pcapng")
    parser.add_argument("--tshark", help="caminho do tshark.exe, se nao estiver no PATH")
    parser.add_argument(
        "--no-decrypt",
        action="store_true",
        help="so enquadramento e timing, sem precisar do .env",
    )
    parser.add_argument(
        "--show-raw",
        action="store_true",
        help="imprime tambem o hex cifrado de cada mensagem",
    )
    parser.add_argument(
        "--env",
        type=Path,
        default=HERE / ".env",
        help="arquivo de chaves alternativo (padrao: .env desta pasta)",
    )
    args = parser.parse_args()

    if not args.capture.is_file():
        print(f"Arquivo nao encontrado: {args.capture}")
        return 1

    tshark = find_tshark(args.tshark)

    session = TuyaSession(None)
    if not args.no_decrypt:
        env = load_env(args.env)
        local_key = env.get("TUYA_LOCAL_KEY")
        if not local_key:
            print(
                f"TUYA_LOCAL_KEY vazio em {args.env}. Preencha (Fase 1 do README) ou\n"
                "rode com --no-decrypt pra ver so o enquadramento e o timing."
            )
            return 1
        session = TuyaSession(local_key)

    print(f"Lendo {args.capture.name} via {tshark}\n")
    report_handles(tshark, args.capture)

    rows = run_tshark(
        tshark,
        args.capture,
        ["frame.number", "frame.time_epoch", "btatt.opcode", "btatt.handle", "btatt.value"],
        TSHARK_FILTER,
    )
    if not rows:
        print(
            "Nenhum pacote ATT com payload na captura.\n"
            "Confira se o log e mesmo da sessao com a trena (e se o snoop HCI\n"
            "estava ligado ANTES de o Smart Life conectar)."
        )
        return 1

    streams: dict[tuple[str, str], Reassembler] = defaultdict(Reassembler)
    messages = 0
    decrypted = 0
    garbage = 0
    dp_values: dict[int, list] = defaultdict(list)
    traffic: list[tuple[float, str, int]] = []

    for row in rows:
        if len(row) < 5:
            continue
        number, epoch, opcodes, handles, values = row[:5]
        # Um frame pode carregar mais de um PDU ATT; o tshark junta os
        # valores repetidos com virgula.
        for opcode_text, handle, value in zip(opcodes.split(","), handles.split(","), values.split(",")):
            opcode = parse_opcode(opcode_text)
            if opcode is None:
                continue
            direction = OPCODE_DIRECTION[opcode]
            payload = parse_hex(value)
            if not payload:
                continue

            message = streams[(direction, handle)].feed(payload)
            if message is None:
                continue

            messages += 1
            stamp = stamp_of(epoch)
            try:
                traffic.append((float(epoch), direction, len(message)))
            except ValueError:
                pass

            if args.show_raw:
                print(f"[{stamp}] #{number} {direction} cifrado {message.hex()}")

            if args.no_decrypt:
                print(
                    f"[{stamp}] #{number:>6}  {direction}  mensagem Tuya de "
                    f"{len(message)}B (cifrada)"
                )
                continue

            result = session.decrypt(message)
            if result is None:
                print(f"[{stamp}] #{number:>6}  {direction}  <sem chave ainda>")
                continue

            security_flag, raw = result
            # Chave errada nao da erro de AES: ela produz lixo. O header
            # incoerente e a UNICA pista, entao ele precisa ser barulhento —
            # pular calado aqui faz o usuario culpar a captura.
            if len(raw) < 12 or unpack(">H", raw[10:12])[0] + 12 > len(raw):
                garbage += 1
                print(f"[{stamp}] #{number:>6}  {direction}  lixo apos decifrar")
                continue
            seq_num, response_to, raw_code, length = unpack(">IIHH", raw[:12])
            end = length + 12
            if len(raw) > end + 1:
                (frame_crc,) = unpack(">H", raw[end : end + 2])
                if calc_crc16(raw[:end]) != frame_crc:
                    garbage += 1
                    print(f"[{stamp}] #{number:>6}  {direction}  CRC nao bate")
                    continue
            data = raw[12:end]

            try:
                code = TuyaBLECode(raw_code)
            except ValueError:
                print(f"[{stamp}] #{number:>6}  {direction}  codigo desconhecido 0x{raw_code:04x}")
                continue

            decrypted += 1
            print(
                f"[{stamp}] #{number:>6}  {direction}  {code.name:<26} "
                f"seq={seq_num} resp_to={response_to} len={length} sec=0x{security_flag:02x}"
            )

            if code == TuyaBLECode.FUN_SENDER_DEVICE_INFO and response_to != 0:
                session.absorb_device_info(data)
                if session.session_key:
                    print("            session_key derivada — daqui pra frente decifra tudo.")

            if "DP" not in code.name:
                continue

            for dp_id, dp_type, value_parsed in extract_datapoints(data):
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

    print(f"\n{messages} mensagem(ns) Tuya remontada(s); {decrypted} decifrada(s).")

    if args.no_decrypt:
        by_direction = defaultdict(int)
        for _, direction, _ in traffic:
            by_direction[direction] += 1
        for direction, count in sorted(by_direction.items()):
            print(f"    {direction}: {count}")
        summarize_timeline(traffic)
        print(
            "\nCruze os horarios com os que voce anotou ao apertar MEASURE. Batendo,\n"
            "o canal existe e o que falta e so a chave: preencha o .env (Fase 1) e\n"
            "rode de novo sem --no-decrypt."
        )
        return 0

    # Os dois sintomas se parecem no terminal mas tem causas opostas, entao a
    # ordem importa: lixo apos decifrar acusa a chave, e nesse caso a falta de
    # session_key e consequencia, nao causa.
    if garbage:
        print(
            f"\n{garbage} mensagem(ns) decifraram como lixo. Sinal classico de TUYA_LOCAL_KEY\n"
            "errado — lembre que ele MUDA toda vez que o aparelho e re-pareado no\n"
            "Smart Life. Pegue o valor atual em iot.tuya.com (Fase 1 do README)."
        )
    elif session.missing_session_key:
        print(
            f"\n{session.missing_session_key} mensagem(ns) ficaram sem decifrar por falta de\n"
            "session_key. Quase sempre e a captura ter comecado no meio da sessao:\n"
            "o srand so passa na resposta do DEVICE_INFO. Ligue o snoop HCI, desligue\n"
            "e religue o Bluetooth do celular, e SO ENTAO abra o Smart Life."
        )

    if not dp_values:
        if decrypted == 0:
            # Sem nada decifrado nao da pra concluir coisa alguma sobre o
            # Gate 2 — o problema esta na captura ou na chave, nao na trena.
            print("Nada foi decifrado, entao esta captura nao diz nada sobre o Gate 2.")
        else:
            print(
                "Nenhum datapoint. O handshake decifrou mas DP nenhum trafega:\n"
                "a medida nao viaja como datapoint — e o Gate 2 reprova."
            )
        return 0

    print("\nDPs vistos (o que MUDA junto com a medida e o candidato):")
    for dp_id in sorted(dp_values):
        values = dp_values[dp_id]
        distinct = {v.hex() if isinstance(v, bytes) else v for v in values}
        flag = "  <<< MUDA" if len(distinct) > 1 else ""
        print(f"    DP {dp_id:>3}  {len(values):>3} amostra(s), {len(distinct)} valor(es) distinto(s){flag}")
        if len(distinct) > 1:
            preview = [v.hex() if isinstance(v, bytes) else v for v in values[:8]]
            print(f"             {preview}")

    print(
        "\nCruze com os valores que voce anotou da tela. Um DP acompanhando a\n"
        "medida = GATE 2 PASSOU."
    )
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except KeyboardInterrupt:
        print("\nEncerrado.")
