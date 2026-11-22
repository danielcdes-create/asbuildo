# Engenharia reversa do Mileseey D9 Pro (Tuya BLE)

Objetivo: o Asbuildo preencher `r1/r2/r3` sozinho quando você aperta MEASURE
na trena. Esta pasta é o laboratório (recon, chaves, capturas). O app já usa
o resultado.

> **Status (2026-08-31):** Gates 0–2, Fase 3 e Fase 4 **fechados**. Trena no
> PWA (Chrome do PC **e** Chrome/WebAPK do S23) e nativa nos apps Tauri v2 (`v2.1.2`). HTTPS =
> `https://estacao-pc.tailnet.ts.net` (Tailscale Serve). Um toque em
> **📡 Trena** deixa a escuta ligada; cada MEASURE preenche o próximo
> `r1/r2/r3`. O protocolo continua em `js/domain/tuyaBle.js` e `crates/asbuildo-core/src/tuya_ble.rs` (lint, teste,
> coverage e precache).

---

## Resultado (leia isto primeiro)

O D9 Pro é um Tuya BLE de prateleira, categoria **`cjy`** (trena laser),
product id de nuvem **`xvs52x15`**. O botão MEASURE emite dois DPs:

| DP | Código | Tipo | Valor | Significado |
| -- | ------ | ---- | ----- | ----------- |
| 8 | `unit_switch` | enum `ft/inch/cm/mm` | `0x76` (118) nas duas sessões | unidade. Não mudou. A spec da nuvem lista o range; o byte ao vivo não é 0–3 |
| **9** | **`dis_current`** | **value, unit `m`, scale 3** | **inteiro em mm** | **a medida.** `2383` → **2.383 m** |
| 10 | (fora da spec da nuvem) | bool | `True` no MEASURE / laser ligado | o Smart Life também **escreve** este DP para ligar/desligar o laser |

Faixa oficial do DP 9: `min=0 max=200000` → 0 a 200 m, passo 1 mm.

Quatro caminhos independentes chegaram no mesmo schema:

1. **Captura HCI do Smart Life** (30/08/2026 ~12:33–12:37 BRT), decifrada
   offline com a `local_key` da nuvem — 80/80 mensagens, 0 lixo.
2. **`dump.py` no PC** (30/08/2026 ~21:56 BRT) — handshake + 9 MEASURE ao vivo.
3. **Asbuildo no Chrome do PC** (`http://localhost:5173`, botão **📡 Trena**) —
   confirmado 30/08: MEASURE preenche `r1/r2/r3`.
4. **Asbuildo no Chrome / WebAPK do celular** (`https://estacao-pc.tailnet.ts.net`)
   — confirmado 31/08: mesmo botão, escuta contínua.

Números: [`ty_medidas_decifradas.txt`](ty_medidas_decifradas.txt). Dump ATT
bruto da captura: [`ty_trena_laser.txt`](ty_trena_laser.txt) +
[`ty_att_frames.csv`](ty_att_frames.csv).

### Como usar no Asbuildo

PC:

1. Force-stop Smart Life e desligue o Bluetooth do celular.
2. Trena ligada, **LINK**, colada no PC.
3. `npm start` (ou o atalho **Asbuildo** na área de trabalho /
   `start-asbuildo.bat` — janela visível, não feche) → Chrome em **`http://localhost:5173`**
   (não o IP `192.168.x.x`).
4. No guia, etapa de medida → **📡 Trena** uma vez (chooser **TY**) →
   MEASURE, MEASURE, MEASURE. A escuta fica ligada nas etapas seguintes.
   Toque de novo no botão só para pausar.

Celular (HTTPS — **confirmado 2026-08-31** neste PC):

1. Tailscale no PC e no telefone, mesma conta. Serve habilitado na tailnet.
2. `npm start` imprime **`https://<seu-pc>.ts.net`**
   (`tailscale serve --bg 5173`).
3. Chrome do celular, Tailscale ligado, **essa** URL (não o `192.168`).
   Instalar app (WebAPK) por essa origem. Origem nova = reinstalar o WebAPK.
4. Mesmo botão **📡 Trena**: um toque liga; cada MEASURE preenche o próximo
   campo vazio. Continua nas etapas seguintes até pausar ou desconectar.
5. **Não use `tailscale funnel`.** Sem Tailscale: `adb reverse tcp:5173 tcp:5173`
   e `http://localhost:5173` no telefone.

Chaves: `GET /api/tuya-ble/credentials` exige socket **e** `Host` de loopback
(`localhost` / `127.0.0.1`). `Host: *.ts.net` (Serve) e peer de LAN HTTP levam
**403**. No celular, use chaves já gravadas em `localStorage` (`asbuildo_tuya_ble_v1`)
após um bootstrap no PC, ou cole o `.env` do recon no aparelho. Saem na limpeza
da Central de Privacidade.

---

## Identidade do aparelho

Confirmado por anúncio BLE, GATT, captura HCI e nuvem Tuya — os quatro batem.

| Campo | Valor |
| ----- | ----- |
| Nome GAP | `TY` |
| BD_ADDR | `DC:23:52:71:90:FF` (público; nunca RPA nesta captura) |
| OUI | `dc:23:52` (módulo Tuya) |
| Chip | LMP 4.2, RivieraWaves `0x0060`, sub 1035 |
| PHY | só LE 1M (sem 2M/Coded) |
| Company ID | `0x07D0` (Shenzhen Tuya) |
| Categoria nuvem | `cjy` |
| Product id nuvem | `xvs52x15` |
| PID no anúncio (service data `0xA201` type 0) | `c3e2931925a9d461` (8 bytes, não ASCII) |
| UUID Tuya | `aa8bd016432767c8` — decifrado do anúncio **e** devolvido pela nuvem |
| Firmware / protocolo / hardware | 4.2 / 3.3 / 1.0 (dentro do `DEVICE_INFO`) |
| Bound | sim (`pair_result=2`, flag de anúncio `0x82`) |

**Falso positivo:** outros aparelhos Tuya no prédio também anunciam `TY` +
`0xA201`. A trena é **só** o MAC acima, RSSI colada no PC típico −40…−70 dBm.
Vizinhos vistos no mesmo scan: `F8:17:2D:44:23:DE` (rssi −84) etc. Ignore.

GATT (idêntico nas duas sessões HCI e no `explore`):

```
ADV       0xA201     só no anúncio (filtro do requestDevice / scan)
SERVICE   0x1910     o GATT de verdade  handles 0x0008..0x000D
WRITE     0x2B11     handle 0x000A   Write + Write Cmd
NOTIFY    0x2B10     handle 0x000C   Notify; CCCD 0x000D
```

tshark/Wireshark rotulam `0x2B10`/`0x2B11` como *Temperature Range/Statistics*
porque o SIG reusou esses UUIDs depois. **Não é termômetro.** Não há bateria
GATT (`0x180F` ausente). SMP / LL encryption: zero — a cripto é só a de
aplicação Tuya.

MTU = 23 (sem Exchange MTU) → fragmento GATT de no máximo 20 B.

---

## Como capturar ao vivo no PC

Pré-requisito: `.env` preenchido (já está nesta máquina; ver Fase 1).

1. Force-stop o Smart Life e **desligue o Bluetooth do celular**. BLE aceita
   uma conexão por vez.
2. Ligue a trena, habilite **LINK**, deixe colada no PC. Ela dorme em segundos
   — aperte MEASURE para acordar se o scan não achar.
3. Nesta pasta:

```powershell
.\.venv\Scripts\python.exe dump.py 180
```

4. Aperte MEASURE. Cada disparo imprime:

```
[21:56:38.284] DP  10  laser        DT_BOOL    ON
[21:56:38.324] DP   9  dis_current  DT_VALUE   2047 mm  = 2.047 m
```

Armadilha da lib: `TuyaBLEDevice.initialize()` **só carrega o `.env`**. A
conexão BLE, o `DEVICE_INFO`, o `PAIR` e o despejo inicial de DPs acontecem no
primeiro `send`. O `dump.py` chama `update()` (`FUN_SENDER_DEVICE_STATUS`)
depois do `initialize()`, igual à integração Home Assistant. Sem isso o script
imprime "Conectado" e não recebe DP nenhum.

---

## Schema dos datapoints (prova)

### Fio (depois de decifrar)

```
id(1) | type(1) | len(1) | value
type: 0=raw 1=bool 2=value 3=string 4=enum 5=bitmap
value DT_VALUE: i32 big-endian
```

Exemplos reais da captura (sessão 2, já decifrados):

```
08040176           DP 8  ENUM  1 B  = 0x76
0902040000094f     DP 9  VALUE 4 B  = 0x0000094F = 2383 mm = 2.383 m
0a010101           DP 10 BOOL  1 B  = 1 (laser ON)
0a010100           DP 10 BOOL  1 B  = 0 (laser OFF)
```

### Spec da nuvem (`GET /v1.1/devices/{id}/specifications`)

```json
{
  "category": "cjy",
  "functions": [
    { "code": "unit_switch", "dp_id": 8, "type": "Enum",
      "values": "{\"range\":[\"ft\",\"inch\",\"cm\",\"mm\"]}" }
  ],
  "status": [
    { "code": "unit_switch", "dp_id": 8, "type": "Enum",
      "values": "{\"range\":[\"ft\",\"inch\",\"cm\",\"mm\"]}" },
    { "code": "dis_current", "dp_id": 9, "type": "Integer",
      "values": "{\"unit\":\"m\",\"min\":0,\"max\":200000,\"scale\":3,\"step\":1}" }
  ]
}
```

O DP 10 **não vem nessa spec**. Foi visto no ar: o aparelho reporta e o Smart
Life escreve. Trate como `laser` bool.

### Semântica do MEASURE

O botão físico **não espera o app perguntar**. Sequência típica, ~40 ms:

1. `FUN_RECEIVE_DP` espontâneo, DP 10 = `True`
2. `FUN_RECEIVE_DP` espontâneo, DP 9 = distância em mm
3. o app (ou o `dump.py`) só ACKa (`FUN_RECEIVE_DP` resp, payload `00`)

O Smart Life, entre medidas, às vezes manda `FUN_SENDER_DPS` com DP 10 `False`
(apaga o laser) e depois `True` (acende) antes do próximo disparo. O Asbuildo
não precisa fazer isso: o botão da trena já acende e mede.

---

## Evidência

### A. Captura Smart Life — 2026-08-30 12:33–12:37 BRT

Fonte: btsnoop HCI do Android (`ty_trena_laser.txt` é o dump completo).
Duas sessões no `dc:23:52:71:90:ff`:

- Sessão 1 handle `0x000F` ~30 s — só handshake + estado inicial (DP 9 = 0).
- Sessão 2 handle `0x0012` ~131 s — 7 MEASURE.

Handshake (os dois iguais, ~1 s):

```
app  W DEVICE_INFO   flag 0x04  enc_len 33     login_key
dev  N DEVICE_INFO   flag 0x04  enc_len 129    srand + auth_key
app  W PAIR          flag 0x05  enc_len 81     uuid + local_key[:6] + device_id
dev  N PAIR          flag 0x05  enc_len 33     result=2 (já bound)
dev  N TIME1_REQ
app  W DEVICE_STATUS
dev  N RECEIVE_DP    DP 8, 9=0, 10=OFF
```

App fala protocolo v2 no ar (`hdr 0x20`); aparelho fala v3 (`0x30`…`0x3F` e
volta). A lib vendorizada trata os dois.

Decifrado com `_decode_dump.py` + `.env`: 80 mensagens, 0 CRC ruim.
Distancias sessão 2: 2.383, 1.804, 2.147, 2.574, 2.730, 2.015, 1.976 m.

### B. `dump.py` ao vivo — 2026-08-30 21:56–21:58 BRT

Handshake no rádio do PC (bleak 3.0.2 / WinRT). Estado inicial
`DP 8=118, DP 9=0, DP 10=OFF`, depois 9 MEASURE:

2.047, 2.255, 2.637, 3.259, 3.890, 3.825, 3.147, 8.004, 4.800 m.

Isso fecha o risco "a lib não fala bleak 3": o pareamento funcionou.

---

## Arquivos desta pasta

| Arquivo | Papel |
| ------- | ----- |
| `recon.py` | Fase 0: `scan` / `watch` / `explore` / `sniff` — sem chave |
| `dump.py` | Fase 2: conecta com o `.env` e imprime DPs ao vivo |
| `decode_btsnoop.py` | Fase 2b: decifra `.log` / `.pcapng` via tshark |
| `_decode_dump.py` | Decifra `ty_trena_laser.txt` (frames já remontados, sem tshark) |
| `_fetch_cloud_keys.py` | Puxa uuid / local_key / device_id da nuvem → `.env` |
| `.env` / `.env.example` | Credenciais. `.env` é gitignorado |
| `tinytuya.json` | API Key/Secret da nuvem. Gitignorado. **Não** use `apiDeviceID: "scan"` |
| `ty_trena_laser.txt` | Dump HCI completo da sessão Smart Life (cifrado + metadados) |
| `ty_att_frames.csv` | Mesma sessão, um PDU ATT por linha |
| `ty_medidas_decifradas.txt` | DPs em claro das duas provas |
| `vendor/tuya_ble/` | Pacote interno extraído (CRC, AES, codes). É o que entra no `sys.path` |
| `vendor/ha_tuya_ble/` | Clone do `PlusPlus-ua/ha_tuya_ble` (referência) |
| `vendor/btsnoop_hci.log` | Captura antiga (12/08). Superada pela de 30/08 |

---

## Setup (uma vez)

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
git clone --depth 1 https://github.com/PlusPlus-ua/ha_tuya_ble vendor/ha_tuya_ble
```

Validado em Python 3.14.3 + bleak 3.0.2 (wheels `cp314` nativas, Windows/WinRT)
+ tinytuya 1.20.0 + pycryptodome. `.venv/` é gitignorado.

> **Não** coloque `vendor/ha_tuya_ble/custom_components/tuya_ble` no
> `sys.path`. Tem `select.py` / `sensor.py` / `switch.py` que sombreiam a
> stdlib e quebram o `asyncio` com `No module named 'homeassistant'`. O
> `dump.py` extrai só o pacote interno para `vendor/tuya_ble/`.

---

## Fase 0 — Recon (feito)

```powershell
.\.venv\Scripts\python.exe recon.py scan 15
.\.venv\Scripts\python.exe recon.py watch 180
.\.venv\Scripts\python.exe recon.py explore DC:23:52:71:90:FF
.\.venv\Scripts\python.exe recon.py sniff   DC:23:52:71:90:FF 90
```

Gate 0: `explore` lista `0x2B10` (notify) e `0x2B11` (write). Passou em
2026-08-09 e de novo na captura de 30/08. `sniff` sem autenticar não recebe
DP — esperado: o firmware só emite depois do pareamento.

---

## Fase 1 — Chaves da nuvem (feito nesta máquina)

O handshake precisa de `uuid`, `local_key` e `device_id`. Caminho manual:

1. Parear o D9 Pro no **Smart Life**.
2. <https://iot.tuya.com> → Cloud → Create Cloud Project (Data Center = o da
   conta Smart Life; **América Ocidental / `us`** para conta feita no Brasil).
3. Devices → Link App Account → QR → Smart Life aba Me → scan.
4. Devices → All Devices → D9 Pro → anotar Device ID, UUID, Local Key.

Caminho que usamos: `_fetch_cloud_keys.py` lê `tinytuya.json` e grava o `.env`.

Armadilhas:

- O wizard do tinytuya deixa `apiDeviceID: "scan"`. Com isso a lib tenta
  `GET /devices/scan` e devolve lista vazia. O script zera esse campo e usa
  `/v1.0/iot-01/associated-users/devices`.
- O trial da API dura ~1 mês.
- **`local_key` muda a cada re-pareamento** no Smart Life. Se o `dump.py`
  decifrar lixo, rode `_fetch_cloud_keys.py` de novo.
- UUID do anúncio (`aa8bd016432767c8`) é o teste de sanidade: tem que bater
  com o `uuid` da nuvem.

`.env` e `tinytuya.json` são gitignorados. Não cole chave em README, commit
nem issue.

---

## Fase 2 / 2b — já fechadas

`dump.py` (ao vivo) e `decode_btsnoop.py` / `_decode_dump.py` (offline) são
os dois leitores. Os dois viram o DP 9 mexer com a medida.

Decodificar a captura de 30/08 de novo:

```powershell
.\.venv\Scripts\python.exe _decode_dump.py
.\.venv\Scripts\python.exe decode_btsnoop.py caminho\btsnoop_hci.log
```

`decode_btsnoop.py --no-decrypt` ainda serve para timing sem chave.

Capturar HCI novo (se precisar):

- Wireshark no Windows **não** captura BLE (Npcap sem interface Bluetooth).
- Fonte boa: snoop HCI do Android. Ligar o log, **desligar e religar o
  Bluetooth**, só então abrir o Smart Life. O `srand` só viaja no
  `DEVICE_INFO` do começo da sessão; capturar no meio = nada decifra.
- Puxar: `adb bugreport`, extrair `FS/data/misc/bluetooth/logs/btsnoop_hci.log`.

---

## Fase 3 — Portar para o Asbuildo (**feita no Chrome do PC**)

Camadas (`js/app/*` → `js/ui/*` → `js/domain/*`, mão única).

AES-CBC com padding zero (WebCrypto PKCS#7 quebraria o Tuya); MD5 e CRC16 puros.

| Arquivo | Camada | Estado | Papel |
| ------- | ------ | ------ | ----- |
| `js/domain/tuyaBle.js` | domain | **feito** | Frame, AES-CBC zero-pad, MD5, CRC16, fragmentação GATT, parse de DP |
| `js/domain/laserReading.js` | domain | **feito** | DP 9 → mm + faixa 0…200000; 0 mm não preenche r1/r2/r3 |
| `test/tuya-ble-protocol.test.js` | test | **feito** | Vetores pycryptodome + DPs em claro de `ty_medidas_decifradas.txt` |
| `test/laser-reading.test.js` | test | **feito** | 2383 mm da captura HCI e 2047/8004 mm do dump.py ao vivo |
| `js/app/adapters/laserAdapter.js` | app | **feito** | Web Bluetooth + sessão Tuya. `subscribeMeasures` (escuta contínua). Chaves: localStorage ou `GET /api/tuya-ble/credentials` (loopback, lê o `.env` desta pasta) |
| `js/app/shell/guideHandlers.js` | app | **feito** | Botão **📡 Trena**: um toque liga a escuta; cada MEASURE preenche o próximo `r1/r2/r3` vazio (e a etapa seguinte). Toque de novo pausa. |

Já verificado, ainda vale:

- Blocklist Web Bluetooth: `0xA201`, `0x1910`, `0x2B10`, `0x2B11` **não**
  estão bloqueados (registro WebBluetoothCG, 2026-08-09).
- `requestDevice` tem que filtrar `0xA201` **e** pedir `0x1910` em
  `optionalServices`, senão `getPrimaryService` estoura `SecurityError`:

```js
navigator.bluetooth.requestDevice({
  filters: [{ services: [0xa201] }],
  optionalServices: [0x1910],
});
```

- WebCrypto tem AES-CBC, **não tem MD5**. `login_key` / `session_key` são MD5.
  MD5 puro em JS no domain (~40 linhas).
- CRC16 Modbus (~15 linhas), também domain.
- Botão feature-detected (`if (!navigator.bluetooth) esconder`).
- `local_key` é segredo de aparelho: chave `asbuildo_tuya_ble_v1`, limpa com
  o resto na Central de Privacidade.
- `Permissions-Policy: bluetooth=(self)` no dev-server (senão o Chrome barra
  igual fez com o microfone).

Vetores de teste prontos: os hex em `ty_trena_laser.txt` (cifrado) e os DPs
em claro em `ty_medidas_decifradas.txt`. Um `node:test` que monta o frame
`0902040000094f` e lê 2383 mm fecha o domain sem rádio.

---

## Fase 4 — HTTPS no celular (**feita e confirmada no S23, 2026-08-31**)

Web Bluetooth exige *secure context*. `http://192.168.x.x:5173` não é —
`navigator.bluetooth` nem existe. Voz e trena explicam isso no próprio botão.

O Node **não** fala HTTPS. O Tailscale Serve termina TLS e faz proxy para
`http://127.0.0.1:<porta>`:

| Peça | Onde |
| ---- | ---- |
| `tailscale serve --bg <porta>` no `npm start` | `enableTailscaleHttpsProxy` em `scripts/dev-server.mjs` |
| `Origin: https://….ts.net` aceito se o Host for o mesmo | `isSameOriginRequest` (antes só comparava `http://${host}`) |
| Cookie `Secure` só nesse caso | `sessionCookieValue({ secure })` + `isHttpsRequest` |
| `ASBUILDO_TAILSCALE_SERVE=0` | desliga o proxy no start |
| Testes | `test/dev-server-security.test.js` |

Neste PC: Tailscale instalado, Serve da tailnet ligado. `npm start` imprime
a URL `https://<seu-pc>.ts.net`. WebAPK instalado pelo Chrome nessa origem:
tela cheia + **📡 Trena**. O atalho da área de trabalho religa o Serve.

**Não use `tailscale funnel`** (URL pública). Serve = só a sua tailnet.

---

## Protocolo no ar (confirmado no D9 Pro)

Fonte: lib `PlusPlus-ua/ha_tuya_ble` + captura 30/08.

```
frame     seq(4 BE) | response_to(4 BE) | cmd(2 BE) | len(2 BE) | data | crc16(2)
          pad até múltiplo de 16
wire      security_flag(1) | iv(16) | AES-128-CBC(key, iv, frame)
          0x04 = login_key = MD5(local_key[:6].encode())     # só DEVICE_INFO
          0x05 = session_key = MD5(local_key[:6].encode() + srand)

DEVICE_INFO resposta (84 B de data nesta trena):
          ver_fw(2) proto(2) flags(1) bound(1) srand(6) hw(2) auth_key(32) …

comandos  0x0000 DEVICE_INFO
          0x0001 PAIR          payload 44 B: uuid + local_key[:6] + device_id
          0x0002 DPS           (app → aparelho; usamos p/ DP 10 no Smart Life)
          0x0003 DEVICE_STATUS
          0x8001 RECEIVE_DP    (aparelho → app; é aqui que a medida chega)
          0x8011 TIME1_REQ
```

Fragmentação GATT, MTU 20: frag 0 = `varint(0) | varint(total) |
byte(protocol_ver<<4) | dados`; frags seguintes = `varint(n) | dados`.

Não há UART `55 AA` no ar. Isso é MCU↔módulo, abaixo do BLE.

---

## Linha do tempo

| Data | O que fechou |
| ---- | ------------ |
| 2026-08-09 | Gate 0: scan/explore confirma `0xA201` / `0x1910` / `0x2B10` / `0x2B11`. MAC `DC:23:52:71:90:FF` |
| 2026-08-12 | Captura antiga (`vendor/btsnoop_hci.log`): handshake + 4 eventos espontâneos no timing do MEASURE, ainda cifrados |
| 2026-08-30 12:33 | Nova captura HCI com handshake completo (`ty_trena_laser.txt`) |
| 2026-08-30 | Fase 1: `_fetch_cloud_keys.py` puxa D9 Pro (`cjy` / `xvs52x15` / UUID bate) |
| 2026-08-30 | Fase 2b: 80/80 mensagens decifradas. DP 9 = `dis_current` em mm |
| 2026-08-30 21:56 | Fase 2: `dump.py` no PC lê 9 MEASURE ao vivo. **Gate 2 fechado** |
| 2026-08-30 | Fase 3: `tuyaBle.js` + `laserReading.js` + `laserAdapter.js` + botão **📡 Trena**. Confirmado no Chrome do PC |
| 2026-08-30 | Fase 4 (código): `npm start` liga Tailscale Serve; `isSameOriginRequest` aceita `https://*.ts.net` |
| 2026-08-31 | Fase 4 (campo): Tailscale no PC + S23; Serve em `https://estacao-pc.tailnet.ts.net`; WebAPK + MEASURE no Chrome do telefone |
| 2026-08-31 | Escuta contínua: um toque em **📡 Trena** (`subscribeMeasures`); cada MEASURE preenche o próximo `r1/r2/r3` |

Estimativa original (~55–60% de ler a medida) está obsoleta. PC e celular
medem. Sem Tailscale no telefone, o fallback continua `adb reverse`.
