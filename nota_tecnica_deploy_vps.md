# Nota Técnica de Engenharia e Operações: Implantação em Produção (VPS Cloud + Tailscale Mesh)

**Documento:** `NT-OPS-2026-001` (Rev. 3 — Tri-Serviço: SpamShield BR + Financial Twin + Asbuildo)  
**Projetos:**
- **SpamShield BR** (`spamshield-server` & Distribuição OTA `v1.2.9` Build `13`)
- **Financial Digital Twin** (`financial-twin-server` & Distribuição OTA `v1.20.82` Build `128`)  
- **Asbuildo** (`asbuildo-server` Rust `musl` `v2.1.1` + Aplicativo Nativo Tauri v2 `.exe` Windows & `.apk` Android OTA Build `20101` — Full Screen Imersivo + Zero Chrome)  
**Data:** 22 de Novembro de 2026 (Rev. 11 — `asbuildo` `v2.1.1`: Full Screen imersivo nativo no Android/One UI 9 + Windows, injeção de insets do recorte da câmera no Galaxy S23 Ultra, eliminação de vazios inferiores e distribuição OTA `20101` na VPS)  
**Status:** Produção Ativa (`ONLINE` — Coexistência Tri-Container)  

---

## 1. Sumário Executivo

Esta Nota Técnica documenta a arquitetura de compilação, empacotamento em containers isolados e implantação em nuvem dos três backends de produção: **SpamShield BR (`spamshield-server`)**, **Financial Digital Twin (`financial-twin-server`)** e **Asbuildo (`asbuildo-server`)**, operando de forma concorrente e estável na mesma instância VPS Linux de recursos estritamente restritos (**1 vCPU / 1 GB RAM**).

1. **SpamShield BR (`spamshield-server`):** Compilação cruzada estática no host Windows (`x86_64-pc-windows-msvc` ➔ `x86_64-unknown-linux-musl`) utilizando **Zig (`0.13.0`)** e **Rustls**, empacotado em imagem `alpine:3.20` (`34,5 MB`).
2. **Financial Digital Twin (`financial-twin-server`):** Empacotamento determinístico da árvore de fontes FastAPI/Uvicorn/PyMongo via `Build-OraclePackage.py` (`76 arquivos`), execução em container `python:3.12-slim` com `uvloop`/`httptools`, migração integral de comprovantes (`data/media`) e relocação auditada/reversível de caminhos absolutos Windows ➔ Linux (`/app/data/media/<sha256>`) no MongoDB Atlas (`financas`).
3. **Asbuildo (`asbuildo-server` v2.0.0 em Rust):** Migrado de Node.js 22 para workspace Rust (`crates/asbuildo-core` + `asbuildo-server` com `axum 0.7`, `tokio`, `mongodb 3.1` e `reqwest` `rustls-tls`), compilado estaticamente via `cargo zigbuild --release --target x86_64-unknown-linux-musl` e empacotado via `scripts/build-vps-package.py` em container `alpine:3.20` sem runtime Node.js, com healthcheck nativo `/app/asbuildo-server --health-check 5173 127.0.0.1`, persistência local (`/app/.asbuildo-data`) e banco MongoDB Atlas (`asbuildo` DDL v7).

> [!IMPORTANT]
> **Resultado Operacional Consolidado em Produção (Tri-Serviço):** Os três servidores operam simultaneamente na VPS utilizando no total apenas **322 MiB de RAM usada no host (633 MiB disponíveis de 956 MiB)**:
> - `spamshield-server`: **3,02 MiB RAM (0,32%)** | Porta `:8080` (Tailscale TCP Proxy)
> - `financial-twin-server`: **68,7 MiB RAM (7,19%)** | Porta `:8443` (Tailscale HTTPS Serve Proxy ➔ `:8000`)
> - `asbuildo-server` (`v2.0.0` Rust `musl`): **3,25 MiB RAM (0,34%)** | Porta `:443` (Tailscale HTTPS Serve Proxy `https://ubuntu-s-1vcpu-1gb-nyc1.tail1093e7.ts.net/` ➔ `:5173`, redução de **97% de RAM** frente aos `109,9 MiB` do runtime anterior em Node.js 22)

---

## 2. Diagnóstico de Pré-Implantação e Decisões de Arquitetura

### 2.1. Restrições Identificadas e Soluções Adotadas
1. **Hardware da VPS Alvo:** Instância DigitalOcean (`ubuntu-s-1vcpu-1gb-nyc1`) com **1 vCPU** e **956 MiB de RAM física**.
   - Para o **SpamShield (Rust)**: compilação estática local via `cargo-zigbuild` evitando sobrecarga da CPU da VPS.
   - Para o **Financial Twin (Python 3.12 / FastAPI)**: dependências travadas (`requirements.lock.txt`) em worker único assíncrono (`uvloop` + `httptools`).
   - Para o **Asbuildo (Node.js 22 / PWA)**: isolamento de build (`npm ci --omit=dev`), limitador de memória GC (`--max-old-space-size=128`) mantendo consumo em ~109 MiB estáveis sem vazamento de memória.
2. **Segurança de Transporte Exigida pelos Clientes e Roteamento Tailscale Mesh:**
   - **SpamShieldApp (Android):** Opera sobre TCP/HTTP em `:8080` validado por `TailscaleCleartext.kt`.
   - **Financial Twin (React Native / Android):** Exige estritamente `https:` (`utils/authState.ts`), roteado via Tailscale HTTPS na porta `8443` (`https://ubuntu-s-1vcpu-1gb-nyc1.tail1093e7.ts.net:8443` ➔ `http://127.0.0.1:8000`).
   - **Asbuildo (PWA / WebAPK / Web Bluetooth):** Exige Contexto Seguro (HTTPS) para APIs críticas do navegador (Web Bluetooth para a trena D9 Pro, Service Worker PWA, Web Speech e cookies `Secure`). Configurado no Tailscale Serve na porta HTTPS padrão `443` (`https://ubuntu-s-1vcpu-1gb-nyc1.tail1093e7.ts.net/` ➔ `http://127.0.0.1:5173`).
3. **Prevenção de Dupla Escrita (*Split-Brain*) e Retrocompatibilidade de Clientes:**
   - Para o **Financial Twin**, o relay assíncrono `proxy_to_vps.py` (`127.0.0.1:8000`) e o proxy `gbp360:8443` foram apontados diretamente para a VPS, evitando erro 502 em clientes legados.
   - Para o **Asbuildo**, implementou-se o `scripts/proxy_to_vps.py` e atualizou-se o atalho de campo `start-asbuildo.bat` no PC Windows (`gbp360`). Quando acionado, o atalho estabelece um túnel transparente loopback ➔ VPS, permitindo que navegadores locais usem `http://127.0.0.1:5173/` sem subir um segundo servidor Node local, garantindo zero risco de split-brain no banco `asbuildo` do Atlas.
4. **Proteção de Borda e Bloqueio de Acessos Externos Não Autorizados:**
   - O portão `isAllowedGeneralPeer(remoteAddress, syncLanMode)` do Asbuildo rejeita imediatamente com **HTTP 403 Forbidden** qualquer conexão direta proveniente da internet pública (`eth0`). O acesso ao app é restrito exclusivamente aos nós autorizados da rede privada Tailscale.

---

## 3. Especificações dos Ambientes (Dados Reais Levantados)

### 3.1. Máquina de Build (Host Local)
| Parâmetro | Especificação |
| :--- | :--- |
| **Sistema Operacional** | Windows (`x86_64-pc-windows-msvc`) |
| **Toolchain Rust (SpamShield)** | `rustc 1.93.1` + `Zig 0.13.0` + `cargo-zigbuild v0.24.0` (`x86_64-unknown-linux-musl`) |
| **Toolchain Python / Mobile (Financial)** | `Python 3.12` + `Expo / React Native` + `Android SDK 36` (`arm64-v8a`) |
| **Toolchain Node / PWA (Asbuildo)** | `Node.js v24.14.0` + `npm 11.9.0` + Python de Empacotamento |

### 3.2. Servidor de Produção (VPS Cloud)
| Parâmetro | Especificação |
| :--- | :--- |
| **Provedor / Hostname** | DigitalOcean NYC1 — `ubuntu-s-1vcpu-1gb-nyc1` |
| **Sistema Operacional** | Ubuntu 26.04.1 LTS (GNU/Linux `7.0.0-42-generic x86_64`) |
| **CPU / Memória / Swap** | 1 vCPU / 956 MiB RAM (571 MiB disponíveis com os três serviços ativos) / 2,0 GiB Swap |
| **Armazenamento (`/dev/vda1`)** | 24 GB SSD (6,7 GB em uso — **29% ocupado**, 17 GB livres) |
| **IPv4 Público (`eth0`)** | `198.199.65.103` |
| **IPv6 Público (`eth0`)** | `2604:a880:400:d1:0:5:4ed1:a001` |
| **Engine de Containers** | Docker Engine `v29.9.2` (build `a82e528`) + Docker Compose `v5.6.1` |

### 3.3. Topologia da Rede Privada (Tailscale Tailnet)
| Nó / Dispositivo | Papel na Arquitetura | IPv4 Tailscale (CGNAT) | MagicDNS FQDN |
| :--- | :--- | :--- | :--- |
| `ubuntu-s-1vcpu-1gb-nyc1` | **Servidor Produção (VPS)** | `100.101.23.111` | `ubuntu-s-1vcpu-1gb-nyc1.tail1093e7.ts.net` |
| `s23-ultra-de-daniel` | **Cliente Edge Android (Campo)** | `100.77.79.105` | `s23-ultra-de-daniel.tail1093e7.ts.net` |
| `gbp360` | **Estação de Build & Desktop (PC)**| `100.83.253.15` | `gbp360.tail1093e7.ts.net` |

---

## 4. Arquitetura Consolidada de Compilação e Implantação

```mermaid
flowchart LR
    subgraph PC["Estação Windows (gbp360)"]
        SS_SRC["SpamShield Rust\n(cargo-zigbuild musl)"]
        FIN_SRC["Financial Twin\n(FastAPI + APK v1.20.82)"]
        ASB_SRC["Asbuildo Rust v2.0.0\n(cargo-zigbuild musl + build-vps-package.py)"]
        PC_RELAY["Relay Compatibilidade Windows\n(start-asbuildo.bat & proxy_to_vps.py)"]
    end

    subgraph VPS["VPS Ubuntu 26.04 LTS (198.199.65.103 / 100.101.23.111)"]
        TS_8080["Tailscale Serve TCP :8080\n(➔ 127.0.0.1:8080)"]
        TS_8443["Tailscale Serve HTTPS :8443\n(➔ 127.0.0.1:8000)"]
        TS_443["Tailscale Serve HTTPS :443\n(➔ 127.0.0.1:5173)"]

        subgraph DOCKER_SS["Container: spamshield-server (alpine:3.20)"]
            SRV_SS["/app/spamshield-server\n(RAM: 3,0 MiB | :8080)"]
        end

        subgraph DOCKER_FIN["Container: financial-twin-server (python:3.12-slim)"]
            SRV_FIN["Uvicorn + FastAPI + PyMongo\n(RAM: 68,7 MiB | :8000)"]
            VOL_MEDIA["Volume Persistente\n(/app/data/media)"]
            VOL_APK["Volume OTA Read-Only\n(/app/apk)"]
        end

        subgraph DOCKER_ASB["Container: asbuildo-server (alpine:3.20)"]
            SRV_ASB["/app/asbuildo-server (Rust Axum)\n(:5173 | musl estático)"]
            VOL_ASB["Volume Persistente\n(/app/.asbuildo-data)"]
            VOL_TUYA["Credenciais Trena BLE\n(/app/tools/tuya-recon/.env:ro)"]
        end

        TS_8080 --> SRV_SS
        TS_8443 --> SRV_FIN
        TS_443 --> SRV_ASB
        VOL_MEDIA <--> SRV_FIN
        VOL_APK -.-> SRV_FIN
        VOL_ASB <--> SRV_ASB
        VOL_TUYA -.-> SRV_ASB
    end

    subgraph CLOUD["Persistência e Borda"]
        MONGO[("MongoDB Atlas\n(spam_shield_db / financas / asbuildo)")]
        PHONE["Galaxy S23 Ultra\n(s23-ultra-de-daniel)"]
        XAI_API["xAI API (Grok-4 / Imagine)"]
    end

    SS_SRC -- "SCP / SSH" --> DOCKER_SS
    FIN_SRC -- "SCP / SSH" --> DOCKER_FIN
    ASB_SRC -- "SCP / SSH" --> DOCKER_ASB
    PC_RELAY -- "SSH Tunnel :5173" --> SRV_ASB
    SRV_SS -- "TLS 1.3" --> MONGO
    SRV_FIN -- "TLS 1.3" --> MONGO
    SRV_ASB -- "TLS 1.3 (DDL v7)" --> MONGO
    SRV_ASB -- "HTTPS Proxy" --> XAI_API
    PHONE -- "HTTP :8080 (SpamShield)" --> TS_8080
    PHONE -- "HTTPS :8443 (Financial Twin)" --> TS_8443
    PHONE -- "HTTPS :443 (Asbuildo PWA)" --> TS_443
```

---

## 5. Estrutura e Configuração dos Serviços na VPS

### 5.1. Serviço 1: SpamShield BR (`/opt/spamshield`)
```text
/opt/spamshield/
├── .env                  # Segredos e URI MongoDB (spam_shield_db)
├── Dockerfile            # Imagem alpine:3.20 + ca-certificates + tzdata
├── docker-compose.yml    # Container spamshield-server (:8080)
├── spamshield-server     # Binário ELF estático (x86_64-unknown-linux-musl)
└── apk/
    ├── app-debug.apk         # Pacote Android v1.2.9 (Build 13)
    └── output-metadata.json
```

### 5.2. Serviço 2: Financial Digital Twin (`/opt/financial-twin`)
```text
/opt/financial-twin/
├── .env                  # Segredos de produção, JWT_SECRET, XAI_API_KEY e URI MongoDB (financas)
├── Dockerfile            # Imagem python:3.12-slim + dependências travadas (requirements.lock.txt)
├── docker-compose.yml    # Container financial-twin-server (8000:8000)
├── backend/              # Código-fonte FastAPI/PyMongo (76 arquivos)
├── data/
│   └── media/            # Comprovantes/extratos endereçados por SHA-256
└── apk/
    ├── financial-twin-arm64.apk           # Pacote Android v1.20.82 (Build 128)
    ├── financial-twin-arm64.manifest.json # Manifesto verificado (SHA-256 + tamanho)
    └── apk-info.json                      # Metadados OTA
```

### 5.3. Serviço 3: Asbuildo (`/opt/asbuildo`)
```text
/opt/asbuildo/
├── .dockerignore         # Exclusão de testes, fontes Rust/Node e caches
├── .env                  # Segredos, XAI_API_KEY, ASBUILDO_SYNC_TOKEN e URI MongoDB (asbuildo)
├── Dockerfile            # Imagem alpine:3.20 + ca-certificates + tzdata + binário estático musl
├── docker-compose.yml    # Container asbuildo-server (:5173, mem_limit 192m) + healthcheck nativo
├── index.html            # Shell unificado Tauri v2 + PWA da aplicação (v2.1.1)
├── manifest.webmanifest  # Manifesto PWA / WebAPK com temas e ícones
├── asbuildo.ico          # Favicon e atalho
├── sw.js / sw-precache.js# Service Worker com cache offline verificado por SHA-256 (224 assets)
├── target/x86_64-unknown-linux-musl/release/asbuildo-server # Binário ELF estático Rust
├── css/                  # Folhas de estilo (Full Screen flex 100dvh + --safe-* + Dark/Modo Sol WCAG)
├── js/                   # Domínio, tauriNativeBridge.js, Hash Router, <dialog class="app-modal">, BLE e sync
├── assets/               # Vetores, ícones e ilustrações visuais de medição
├── apk/                  # Volume OTA Read-Only montado em /app/apk (:ro)
│   ├── asbuildo-arm64.apk               # APK Android assinado v2.1.1 (versionCode 20101)
│   ├── apk-info.json                    # Manifesto OTA Android (SHA-256 + signer_sha256)
│   ├── asbuildo-arm64.manifest.json
│   ├── asbuildo-windows-x64.exe         # Executável nativo Windows x64 v2.1.1
│   ├── exe-info.json                    # Manifesto OTA Windows (SHA-256 + size_bytes)
│   └── asbuildo-windows-x64.manifest.json
├── data/                 # Volume persistente montado em /app/.asbuildo-data
│   ├── library.json
│   ├── measurement-assets/
│   ├── measurement-photo-jobs/
│   └── session-tombstones/
└── tools/
    └── tuya-recon/
        └── .env          # Credenciais seguras da trena Mileseey D9 Pro (modo 0600)
```

#### `Dockerfile` (`/opt/asbuildo/Dockerfile`)
```dockerfile
FROM alpine:3.20
RUN apk add --no-cache ca-certificates tzdata && \
    adduser -D -u 1000 asbuildo
WORKDIR /app
COPY target/x86_64-unknown-linux-musl/release/asbuildo-server /app/asbuildo-server
COPY index.html manifest.webmanifest asbuildo.ico sw.js sw-precache.js ./
COPY css/ ./css/
COPY js/ ./js/
COPY assets/ ./assets/
RUN chmod +x /app/asbuildo-server && \
    mkdir -p /app/.asbuildo-data /app/tools/tuya-recon /app/apk && \
    chown -R asbuildo:asbuildo /app/.asbuildo-data /app/tools/tuya-recon /app/apk
USER asbuildo
EXPOSE 5173
ENV PORT=5173
ENV HOST=127.0.0.1
ENV ASBUILDO_TAILSCALE_SERVE=0
ENV RUST_LOG=info
HEALTHCHECK --interval=30s --timeout=15s --start-period=15s --retries=3 \
  CMD ["/app/asbuildo-server", "--health-check", "5173", "127.0.0.1"]
ENTRYPOINT ["/app/asbuildo-server"]
```

#### `docker-compose.yml` (`/opt/asbuildo/docker-compose.yml`)
```yaml
services:
  asbuildo:
    build: .
    container_name: asbuildo-server
    restart: unless-stopped
    network_mode: "host"
    mem_limit: 192m
    security_opt:
      - no-new-privileges:true
    environment:
      HOST: "127.0.0.1"
      PORT: "5173"
      ASBUILDO_TAILSCALE_SERVE: "0"
      RUST_LOG: "info"
    env_file:
      - .env
    volumes:
      - ./data:/app/.asbuildo-data
      - ./tools/tuya-recon/.env:/app/tools/tuya-recon/.env:ro
      - ./apk:/app/apk:ro
```

#### 5.3.1. Arquitetura Nativa Tauri v2 e Full Screen Imersivo (`v2.1.0` ➔ `v2.1.1`)
- **Núcleo compartilhado `crates/asbuildo-core`:** expandido com `tuya_ble.rs` (criptografia Tuya BLE v3 MD5 + AES-128-CBC + CRC16-Modbus, fragmentação/remontagem GATT 20 B, validação de datapoints DP8 `118` mm / DP9 / DP10 e disparo remoto `D9_COMMAND_PROFILE`), `local_store.rs` (`NativeLocalStore` atômico em `AppLocalData` para `kv_store.json`, `measurement-assets/` e `sync-bases/`) e `ota.rs` (verificação estrita de manifesto, tamanho e SHA-256).
- **Aplicativo Nativo Windows (`src-tauri/` ➔ `asbuildo-windows-x64.exe`):** inicializa em **Full Screen** (`"fullscreen": true`, alternável por `F11` / comando `asbuildo_toggle_fullscreen`), utiliza transporte BLE GATT nativo via **WinRT (`windows 0.58`)** sem Web Bluetooth, HTTP via `reqwest` (`rustls-tls`) direto na malha Tailscale e diálogo nativo `rfd`.
- **Aplicativo Nativo Android (`src-tauri/gen/android/` ➔ `asbuildo-arm64.apk`, `compileSdk = 36`, `targetSdk = 36`):**
  - `MainActivity.kt` aplica **Full Screen imersivo real** (`WindowCompat.setDecorFitsSystemWindows(window, false)`, `LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS` e `WindowInsetsControllerCompat.hide(WindowInsetsCompat.Type.systemBars())` com `BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE`), eliminando a sobreposição com relógio, bateria e alertas da One UI 9 (Android 17).
  - `ViewCompat.setOnApplyWindowInsetsListener` lê o recorte físico da câmera (`displayCutout`, ex.: furo central do Samsung Galaxy S23 Ultra), barras visíveis eventuais e teclado (`ime`), redimensiona o `paddingBottom` da `WebView` quando o teclado abre e injeta `--native-safe-top/bottom/left/right` em pixels CSS via `AsbuildoAndroidBridge.kt` + `tauriNativeBridge.js`.
  - Layout flexível `min-height: 100dvh` em `css/styles.css` elimina os `168+ CSS px` de espaço vazio na base da tela, mantendo compatibilidade integral com as barras fixas de `1 · Escopo` e `2 · Medir`.

### 5.4. Roteamento Consolidado do Tailscale Serve na VPS (`tailscale serve status`)
```text
|-- tcp://ubuntu-s-1vcpu-1gb-nyc1.tail1093e7.ts.net:8080 (tailnet only)
|-- tcp://100.101.23.111:8080
|-- tcp://[fd7a:115c:a1e0::cc33:1770]:8080
|--> tcp://127.0.0.1:8080

https://ubuntu-s-1vcpu-1gb-nyc1.tail1093e7.ts.net (tailnet only)
|-- / proxy http://127.0.0.1:5173

https://ubuntu-s-1vcpu-1gb-nyc1.tail1093e7.ts.net:8443 (tailnet only)
|-- / proxy http://127.0.0.1:8000
```

---

## 6. Métricas de Desempenho, Integridade e Validação

### 6.1. Auditoria de Artefatos e Consumo Consolidado (`docker stats`)

| Métrica / Parâmetro | SpamShield BR (`spamshield`) | Financial Twin (`financial-twin`) | Asbuildo (`asbuildo` `v2.0.0`) |
| :--- | :--- | :--- | :--- |
| **Tecnologia / Runtime** | Rust (`musl` estático) | Python 3.12 (`uvloop`) | Rust (`musl` estático, `axum` + `mongodb`) |
| **Tamanho da Imagem Docker** | `34,5 MB` (`9,7 MB` comprimida) | `398 MB` (`99,2 MB` comprimida) | `42,6 MB` (`11,6 MB` comprimida) |
| **Consumo de RAM (Container)**| **`3,02 MiB`** (**`0,32%`**) | **`68,74 MiB`** (**`7,19%`**) | **`3,25 MiB`** (**`0,34%`**) |
| **Consumo de CPU (Estável)** | **`0,04%`** (3 PIDs) | **`0,39%`** (14 PIDs) | **`0,07%`** (5 PIDs) |
| **Banco de Dados MongoDB Atlas**| `spam_shield_db` | `financas` | `asbuildo` (DDL v7 íntegro) |
| **Porta de Roteamento Tailscale**| TCP `:8080` (Tailnet Proxy) | HTTPS `:8443` (TLS Tailnet) | HTTPS `:443` (TLS Tailnet) |
| **Status de Saúde (Docker)** | `healthy` / `Up` | `Up` | `Up (healthy)` |

### 6.2. Provas de Validação das Rotas do Asbuildo na VPS (`https://ubuntu-s-1vcpu-1gb-nyc1.tail1093e7.ts.net/`)

1. **Validação Criptográfica de Saúde (`GET /api/health`):**
   ```bash
   curl -s -i https://ubuntu-s-1vcpu-1gb-nyc1.tail1093e7.ts.net/api/health
   ```
   * **Status:** `HTTP/2 200 OK`
   * **Assinatura Determinística:** `2ki6pF4oGzHAhxdq1brlt0eXSF8daT6fzIqzySrm_Ac`
   * **Payload:**
     ```json
     {
       "ok": true,
       "app": "asbuildo",
       "version": "2.0.3",
       "signature": "2ki6pF4oGzHAhxdq1brlt0eXSF8daT6fzIqzySrm_Ac",
       "syncAuthRequired": false
     }
     ```

2. **Entrega de Shell PWA e Ativação de Sessão Segura (`GET /`):**
   * **Status:** `HTTP/2 200 OK`
   * **Content-Length:** `159.760 bytes`
   * **Cookie de Sessão:** `asbuildo_ai_session=...; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800; Secure`
   * **Permissions-Policy:** `camera=(self), geolocation=(), microphone=(self), bluetooth=(self), payment=(), usb=()` *(Permite Web Bluetooth da trena D9 Pro sem warnings)*.

3. **Verificação de Autorização de Sync D-S5 (`GET /api/sync/status` & `GET /api/sync/catalog`):**
   * Sem token e fora de Tailscale/sessão autenticada: `HTTP 401 Unauthorized` (`{"ok":false,"error":"Token de sync ausente ou inválido."}`)
   * Via **Tailscale Serve (`tailnet only`, header `Tailscale-User-Login` injetado pelo `tailscaled`, recusando `Tailscale-Funnel-Request`)** ou sessão autenticada `HttpOnly; SameSite=Strict` em modo confiável (`ASBUILDO_ALLOW_LAN=1`): `HTTP/2 200 OK` (`"sessionAuth": true`) — sincroniza automaticamente no celular/WebAPK sem exigir colar token manualmente.
   * Com `X-Asbuildo-Sync-Token` / `Bearer`: `HTTP/2 200 OK` (mantido para LAN tradicional e scripts CLI).

4. **Modelos e Governança xAI (`/opt/asbuildo/.env`):**
   * `XAI_BASE_URL=https://api.x.ai/v1`
   * `XAI_MODEL=grok-4.7` (via `POST /v1/responses` com `store: false`, `reasoning: { effort: "low" }`, visão `input_image` e `text.format` `json_schema` estrito — mesmo contrato operacional do Cogniva `api-rust-core`)
   * `XAI_IMAGE_MODEL=grok-imagine-image-2.0` (`POST /v1/images/edits` com `image: { url, type: "image_url" }` para geração de croqui técnico linear B&W)
   * Em falhas do endpoint Imagine, o pipeline de escopo usa a foto original apenas para o modelo de visão, **nunca** persistindo a foto crua em `session.clarifiedPhotos` (`Croquis Imagine`).

4. **Bloqueio de IP Público Externo (`http://198.199.65.103:5173/api/health`):**
   * `HTTP/1.1 403 Forbidden` (`{"ok":false,"error":"Asbuildo aceita somente conexões locais."}`)

---

## 7. Procedimento Operacional Padrão (Runbooks de Atualização)

### 7.1. Atualização do Financial Digital Twin (`financial-twin-server` + APK OTA)
```powershell
# 1. Empacotar o código-fonte do backend no Windows
cd C:\Users\danie\FIN\financial-app
$pkg = "deploy\packages\financial-twin-vps-$(Get-Date -Format 'yyyyMMdd-HHmmss').tar.gz"
.\.venv\Scripts\python.exe scripts\Build-OraclePackage.py --output $pkg

# 2. Transferir e extrair o pacote na VPS, reconstruindo o container
scp $pkg root@198.199.65.103:/opt/financial-twin/package.tar.gz
ssh root@198.199.65.103 "cd /opt/financial-twin && tar -xzf package.tar.gz && rm -f package.tar.gz && docker compose up -d --build"

# 3. (Opcional) Compilar e publicar novo APK Android apontando para a VPS
cd C:\Users\danie\FIN\financial-app\mobile
.\scripts\build-android.ps1 -NoPush
scp artifacts\financial-twin-arm64.apk artifacts\financial-twin-arm64.manifest.json artifacts\apk-info.json root@198.199.65.103:/opt/financial-twin/apk/
```

### 7.2. Atualização do SpamShield BR (`spamshield-server` + APK OTA)
```powershell
# 1. Compilar o servidor Rust no Windows visando Linux estático (musl)
cd C:\Users\danie\spamshield\spamshield-server
cargo zigbuild --release --target x86_64-unknown-linux-musl

# 2. Transferir o novo executável Linux para a VPS e reiniciar o container
scp target/x86_64-unknown-linux-musl/release/spamshield-server root@198.199.65.103:/opt/spamshield/
ssh root@198.199.65.103 "cd /opt/spamshield && docker compose up -d --build"
```

### 7.3. Atualização do Asbuildo (`asbuildo-server` Rust `musl` + Tauri v2 `.exe` Windows + `.apk` Android OTA `v2.1.1`)

> [!WARNING]
> **Regras Invioláveis de Publicação do Asbuildo (Prevenção de Regressões em Produção):**
> 1. **Bump de Versão Visível em Paridade Quíntupla:** Toda publicação para campo deve incrementar a versão semântica simultaneamente em `Cargo.toml` (`[workspace.package].version`), `package.json`, `js/domain/appVersion.js` (`APP_VERSION`), `src-tauri/tauri.conf.json` (`version` + `bundle.android.versionCode`) e nos selos iniciais de `index.html` (`#topbar-app-version`, `#sync-app-version`, `#settings-app-version`, `.app-footer`).
> 2. **Ordem Estrita `format` ➔ `--build-pwa` ➔ `--build-pwa --check`:** **Sempre** rode `npm run format` antes de `./target/release/asbuildo-server --build-pwa`. O empacotador `scripts/build-vps-package.py` trava automaticamente caso `--build-pwa --check`, o binário `musl` ou a paridade de versão falhem.
> 3. **Extração com `tar -mxzf` na VPS (Cache `mtime=0` do Docker BuildKit):** **Sempre** extraia com `tar -mxzf` para atualizar os timestamps no host antes do `docker compose up -d --build`.
> 4. **Assinatura Persistente Android OTA (`C:\Users\danie\.asbuildo-release-keys\`):** O script `scripts/build-android.ps1` assina o `asbuildo-arm64.apk` com certificado RSA 4096 bits persistente (`Signer SHA-256: 6622465EDC3FA762CE71A854BEE64735D5913190D55C3055AE784A121D59900B`) e bloqueia rotações acidentais de certificado. Na VPS, `/opt/asbuildo/apk` é montado `:ro` em `/app/apk`, e as rotas `/api/apk/info`, `/api/v1/apk/info`, `/apk`, `/api/exe/info` e `/exe` validam criptograficamente tamanho e SHA-256 antes de servir os pacotes.

#### Artefatos Nativos Publicados (`v2.1.1` — Build `20101`)
| Artefato | Caminho Local / Rota OTA Tailscale | Tamanho | SHA-256 Verificado |
| :--- | :--- | :--- | :--- |
| **Android APK Nativo (`arm64-v8a`)** | `artifacts/asbuildo-arm64.apk` ➔ `https://ubuntu-s-1vcpu-1gb-nyc1.tail1093e7.ts.net/apk` | `15.063.324 B` (`14,4 MiB`) | `84b90fe84609d0a611cc92263e3b45a28d0041e4ba4ef85d8e20c029ba6f547d` |
| **Windows EXE Nativo (`x86_64`)** | `artifacts/asbuildo-windows-x64.exe` ➔ `https://ubuntu-s-1vcpu-1gb-nyc1.tail1093e7.ts.net/exe` | `9.453.056 B` (`9,0 MiB`) | `124726615a005bbfafffa1d9452a70aab9d7397bbf3d63a24bd1864ddc6387c8` |
| **Servidor Linux Estático (`musl`)** | `/opt/asbuildo` (`asbuildo-server` em `alpine:3.20`) | `4,77 MiB RAM` | `GET /api/health` sig `FmSBQPLvbZKj4aae7wXgiwNy59rD1k4HIwLdfy2KMYs` |

```powershell
# 1. Atualizar versão (Cargo.toml + package.json + js/domain/appVersion.js + src-tauri/tauri.conf.json + index.html), formatar e compilar binários Rust
cd C:\Users\danie\asbuildo
npm run format
cargo fmt --all
cargo fmt --manifest-path src-tauri/Cargo.toml --all
cargo build --release -p asbuildo-server
$env:PATH = "C:\Users\danie\.zig\zig-windows-x86_64-0.13.0;$env:PATH"
cargo zigbuild --release -p asbuildo-server --target x86_64-unknown-linux-musl

# 2. Gerar e validar sw-precache.js + qualidade estática
.\target\release\asbuildo-server.exe --build-pwa
.\target\release\asbuildo-server.exe --build-pwa --check
npm run lint
npm run typecheck

# 3. Compilar executável nativo Windows (.exe) e APK Android assinado (.apk) via Tauri v2
powershell -ExecutionPolicy Bypass -File scripts/build-windows.ps1
powershell -ExecutionPolicy Bypass -File scripts/build-android.ps1

# 4. Gerar pacote determinístico do servidor e implantar na VPS
npm run vps:pack
scp deploy\packages\asbuildo-vps-latest.tar.gz root@198.199.65.103:/opt/asbuildo/package.tar.gz
ssh root@198.199.65.103 "cd /opt/asbuildo && mkdir -p apk && tar -mxzf package.tar.gz && rm -f package.tar.gz && docker compose up -d --build"

# 5. Publicar pacotes OTA verificados (.apk + .exe + manifestos SHA-256) na VPS
scp artifacts\asbuildo-arm64.apk artifacts\apk-info.json artifacts\asbuildo-arm64.manifest.json artifacts\asbuildo-windows-x64.exe artifacts\exe-info.json artifacts\asbuildo-windows-x64.manifest.json root@198.199.65.103:/opt/asbuildo/apk/

# 6. Validar saúde criptográfica, manifesto OTA e status do container
ssh root@198.199.65.103 "docker ps -f name=asbuildo-server && curl -s https://ubuntu-s-1vcpu-1gb-nyc1.tail1093e7.ts.net/api/health && echo '' && curl -s https://ubuntu-s-1vcpu-1gb-nyc1.tail1093e7.ts.net/api/apk/info"
```
