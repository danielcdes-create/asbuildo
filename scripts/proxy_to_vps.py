"""Relay transparente local (Windows PC) para o Asbuildo na VPS.
Mantem a porta local aberta no loopback (127.0.0.1:5173) apontando para a VPS via SSH.
Evita duplicacao de processos locais (split-brain) no Atlas.

Configuracao via ambiente ou .env local:
  ASBUILDO_VPS_SSH   (ex.: asbuildo@meu-servidor.ts.net)
  ou ASBUILDO_VPS_HOST (+ ASBUILDO_VPS_USER opcional, padrao: asbuildo)
"""
from __future__ import annotations

import os
from pathlib import Path
import signal
import socket
import subprocess
import sys
import time


def _read_local_dotenv(env_file: Path | None = None) -> dict[str, str]:
    if os.environ.get('ASBUILDO_NO_DOTENV', '').strip() == '1':
        return {}
    target_file = env_file if env_file is not None else (Path(__file__).resolve().parents[1] / '.env')
    values: dict[str, str] = {}
    if not target_file.is_file():
        return values
    try:
        for raw_line in target_file.read_text(encoding='utf-8').splitlines():
            line = raw_line.strip()
            if not line or line.startswith('#'):
                continue
            if line.startswith('export '):
                line = line[7:].strip()
            if '=' not in line:
                continue
            key, val = line.split('=', 1)
            key = key.strip()
            val = val.strip()
            if len(val) >= 2 and val[0] == val[-1] and val[0] in {'"', "'"}:
                val = val[1:-1]
            elif ' #' in val:
                val = val.split(' #', 1)[0].strip()
            values[key] = val
    except OSError:
        pass
    return values


def _cfg(dotenv: dict[str, str], name: str, default: str = '') -> str:
    if name in os.environ:
        val = os.environ[name].strip()
        return val if val else default
    return (dotenv.get(name) or default).strip()


def _port_in_use(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(0.5)
        return sock.connect_ex(('127.0.0.1', port)) == 0


def _terminate_child(proc: subprocess.Popen | None) -> None:
    if proc is None or proc.poll() is not None:
        return
    proc.terminate()
    try:
        proc.wait(timeout=3)
    except subprocess.TimeoutExpired:
        proc.kill()
        proc.wait(timeout=2)


def _parse_port(raw: str, label: str) -> int | None:
    try:
        port = int(raw)
    except ValueError:
        print(
            f'[asbuildo-relay] Porta {label} invalida ({raw!r}). Informe um inteiro entre 1 e 65535.',
            file=sys.stderr,
        )
        return None
    if not (1 <= port <= 65535):
        print(
            f'[asbuildo-relay] Porta {label} fora da faixa permitida ({port}). Use 1..65535.',
            file=sys.stderr,
        )
        return None
    return port


def _is_valid_ssh_target(target: str) -> bool:
    if not target or target.startswith('-') or any(ch.isspace() for ch in target):
        return False
    forbidden = {'\x7f', ';', '|', '&', '`', '$', '(', ')', '<', '>', '\\', '"', "'"}
    if not all(ord(ch) >= 32 and ch not in forbidden for ch in target):
        return False
    if '@' in target:
        if target.count('@') != 1:
            return False
        user, host = target.split('@', 1)
        if not user or not host or user.startswith('-') or host.startswith('-'):
            return False
    return True


def main(argv: list[str] | None = None) -> int:
    args = argv if argv is not None else sys.argv[1:]
    check_only = '--check-config' in args
    dotenv = _read_local_dotenv()
    ssh_target = _cfg(dotenv, 'ASBUILDO_VPS_SSH')
    if not ssh_target:
        host = _cfg(dotenv, 'ASBUILDO_VPS_HOST')
        user = _cfg(dotenv, 'ASBUILDO_VPS_USER', 'asbuildo')
        if host:
            ssh_target = f'{user}@{host}' if user else host

    if not ssh_target:
        print(
            '[asbuildo-relay] Destino SSH nao configurado. Defina ASBUILDO_VPS_SSH '
            '(ex.: usuario@seu-no.ts.net) no .env ou nas variaveis de ambiente.',
            file=sys.stderr,
        )
        return 1

    if not _is_valid_ssh_target(ssh_target):
        print(
            f'[asbuildo-relay] Destino SSH recusado ({ssh_target!r}). '
            'Nao inicie com "-" nem inclua espacos ou metacaracteres.',
            file=sys.stderr,
        )
        return 1

    local_port = _parse_port(_cfg(dotenv, 'ASBUILDO_LOCAL_PORT', '5173'), 'local')
    remote_port = _parse_port(_cfg(dotenv, 'ASBUILDO_REMOTE_PORT', '5173'), 'remota')
    if local_port is None or remote_port is None:
        return 1

    if check_only:
        return 0

    if _port_in_use(local_port):
        print(
            f'[asbuildo-relay] Porta local 127.0.0.1:{local_port} ja esta em uso.',
            file=sys.stderr,
        )
        return 1

    cmd = [
        'ssh',
        '-o',
        'BatchMode=yes',
        '-o',
        'StrictHostKeyChecking=accept-new',
        '-o',
        'ServerAliveInterval=30',
        '-o',
        'ServerAliveCountMax=3',
        '-o',
        'ExitOnForwardFailure=yes',
        '-N',
        '-L',
        f'127.0.0.1:{local_port}:127.0.0.1:{remote_port}',
        '--',
        ssh_target,
    ]

    proc: subprocess.Popen | None = None

    def _handle_stop(_signum: int, _frame: object) -> None:
        _terminate_child(proc)
        raise KeyboardInterrupt

    signal.signal(signal.SIGINT, _handle_stop)
    if hasattr(signal, 'SIGTERM'):
        signal.signal(signal.SIGTERM, _handle_stop)
    if hasattr(signal, 'SIGBREAK'):
        signal.signal(signal.SIGBREAK, _handle_stop)

    print(
        f'[asbuildo-relay] Iniciando tunel seguro para {ssh_target} '
        f'(127.0.0.1:{local_port} -> 127.0.0.1:{remote_port})...'
    )
    backoff = 3.0
    fast_failures = 0
    try:
        while True:
            if _port_in_use(local_port):
                print(
                    f'[asbuildo-relay] Porta local 127.0.0.1:{local_port} assumida por outro processo. Encerrando relay.',
                    file=sys.stderr,
                )
                return 1
            started = time.monotonic()
            try:
                proc = subprocess.Popen(cmd)
            except FileNotFoundError:
                print(
                    '[asbuildo-relay] Cliente OpenSSH ("ssh") nao encontrado no PATH.',
                    file=sys.stderr,
                )
                return 1
            try:
                exit_code = proc.wait()
            finally:
                _terminate_child(proc)
            elapsed = time.monotonic() - started
            if elapsed >= 30.0:
                backoff = 3.0
                fast_failures = 0
            elif exit_code == 255 and elapsed < 5.0:
                fast_failures += 1
                if fast_failures >= 5:
                    print(
                        '[asbuildo-relay] 5 falhas rapidas consecutivas no SSH (verifique chave/autenticacao ou Tailscale). Abortando.',
                        file=sys.stderr,
                    )
                    return 1
            print(f'[asbuildo-relay] Conexao encerrada. Reconectando em {int(backoff)}s...')
            time.sleep(backoff)
            backoff = min(30.0, backoff * 2.0)
    except KeyboardInterrupt:
        _terminate_child(proc)
        print('\n[asbuildo-relay] Encerrado pelo usuario.')
        return 0


if __name__ == '__main__':
    raise SystemExit(main())
