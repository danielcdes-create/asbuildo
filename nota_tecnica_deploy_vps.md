# Nota Técnica de Engenharia e Operações: Implantação em Produção (VPS Cloud + Tailscale Mesh)

**Documento:** `NT-OPS-2026-001` (Rev. 3 — Tri-Serviço: SpamShield BR + Financial Twin + Asbuildo)  
**Projetos:**
- **SpamShield BR** (`spamshield-server` & Distribuição OTA `v1.2.9` Build `13`)
- **Financial Digital Twin** (`financial-twin-server` & Distribuição OTA `v1.20.82` Build `128`)  
- **Asbuildo** (`asbuildo-server` & PWA `v1.0.0` — Guia de As-Built para Marcenaria de Precisão)  
**Data:** 29 de Outubro de 2026  
**Status:** Produção Ativa (`ONLINE` — Coexistência Tri-Container)  

---

## 1. Sumário Executivo

Esta Nota Técnica documenta a arquitetura de compilação, empacotamento em containers isolados e implantação em nuvem dos três backends de produção: **SpamShield BR (`spamshield-server`)**, **Financial Digital Twin (`financial-twin-server`)** e **Asbuildo (`asbuildo-server`)**, operando de forma concorrente e estável na mesma instância VPS Linux de recursos estritamente restritos (**1 vCPU / 1 GB RAM**).

1. **SpamShield BR (`spamshield-server`):** Compilação cruzada estática no host Windows (`x86_64-pc-windows-msvc` ➔ `x86_64-unknown-linux-musl`) utilizando **Zig (`0.13.0`)** e **Rustls**, empacotado em imagem `alpine:3.20` (`34,5 MB`).
2. **Financial Digital Twin (`financial-twin-server`):** Empacotamento determinístico da árvore de fontes FastAPI/Uvicorn/PyMongo via `Build-OraclePackage.py` (`76 arquivos`), execução em container `python:3.12-slim` com `uvloop`/`httptools`, migração integral de comprovantes (`data/media`) e relocação auditada/reversível de caminhos absolutos Windows ➔ Linux (`/app/data/media/<sha256>`) no MongoDB Atlas (`financas`).
3. **Asbuildo (`asbuildo-server`):** Empacotamento determinístico via `scripts/build-vps-package.py` (`254 arquivos`, `1,65 MB` comprimido), execução em container `node:22-alpine` (`239 MB` total / `61,7 MB` comprimida) com dependências estritamente de produção (`npm ci --omit=dev`), limitação ativa de heap Node (`--max-old-space-size=128`), healthcheck Docker integrado validando assinatura criptográfica via `scripts/check-health.mjs`, persistência em volume local (`/app/.asbuildo-data`) e banco MongoDB Atlas (`asbuildo` DDL v7).

> [!IMPORTANT]
> **Resultado Operacional Consolidado em Produção (Tri-Serviço):** Os três servidores operam simultaneamente na VPS utilizando no total apenas **384 MiB de RAM usada no host (571 MiB disponíveis de 956 MiB)**:
> - `spamshield-server`: **3,02 MiB RAM (0,32%)** | Porta `:8080` (Tailscale TCP Proxy)
> - `financial-twin-server`: **68,7 MiB RAM (7,19%)** | Porta `:8443` (Tailscale HTTPS Serve Proxy ➔ `:8000`)
> - `asbuildo-server`: **109,9 MiB RAM (11,49%)** | Porta `:443` (Tailscale HTTPS Serve Proxy `https://ubuntu-s-1vcpu-1gb-nyc1.tail1093e7.ts.net/` ➔ `:5173`)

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
        ASB_SRC["Asbuildo Node.js\n(scripts/build-vps-package.py)"]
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

        subgraph DOCKER_ASB["Container: asbuildo-server (node:22-alpine)"]
            SRV_ASB["Node 22 + Dev-Server + xAI\n(RAM: 109,9 MiB | :5173)"]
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
├── .dockerignore         # Exclusão de testes, node_modules e caches
├── .env                  # Segredos, XAI_API_KEY, ASBUILDO_SYNC_TOKEN e URI MongoDB (asbuildo)
├── Dockerfile            # Imagem node:22-alpine + ca-certificates + tzdata + npm ci --omit=dev
├── docker-compose.yml    # Container asbuildo-server (5173:5173) + healthcheck
├── index.html            # PWA Shell da aplicação
├── manifest.webmanifest  # Manifesto PWA com temas e ícones
├── asbuildo.ico          # Favicon e atalho
├── sw.js / sw-precache.js# Service Worker com cache offline de 220 assets
├── package.json          # Dependências travadas (heic-to + mongodb)
├── package-lock.json
├── css/                  # Folhas de estilo da interface guiada
├── js/                   # Camada de domínio, cálculo de esquadro, bluetooth e sync
├── assets/               # Vetores e ilustrações visuais de medição
├── scripts/              # Runtime dev-server, check-health e mongo-store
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
FROM node:22-alpine
RUN apk add --no-cache ca-certificates tzdata
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY index.html manifest.webmanifest asbuildo.ico sw.js sw-precache.js ./
COPY css/ ./css/
COPY js/ ./js/
COPY assets/ ./assets/
COPY scripts/dev-server.mjs \
     scripts/check-health.mjs \
     scripts/ensure-mongo.mjs \
     scripts/measurement-assets.mjs \
     scripts/measurement-media-chunks.mjs \
     scripts/measurement-photo-jobs.mjs \
     scripts/mongo-client.mjs \
     scripts/mongo-documents.mjs \
     scripts/mongo-store.mjs \
     scripts/sync-store.mjs \
     ./scripts/
RUN mkdir -p /app/.asbuildo-data /app/tools/tuya-recon && \
    chown -R node:node /app/.asbuildo-data /app/tools/tuya-recon
USER node
EXPOSE 5173
ENV NODE_ENV=production
ENV PORT=5173
ENV HOST=127.0.0.1
ENV ASBUILDO_TAILSCALE_SERVE=0
HEALTHCHECK --interval=30s --timeout=15s --start-period=45s --retries=3 \
  CMD node scripts/check-health.mjs 5173 127.0.0.1 || exit 1
ENTRYPOINT ["node", "--max-old-space-size=256", "scripts/dev-server.mjs"]
```

#### `docker-compose.yml` (`/opt/asbuildo/docker-compose.yml`)
```yaml
services:
  asbuildo:
    build: .
    container_name: asbuildo-server
    restart: unless-stopped
    network_mode: "host"
    mem_limit: 320m
    security_opt:
      - no-new-privileges:true
    environment:
      HOST: "127.0.0.1"
      PORT: "5173"
      ASBUILDO_TAILSCALE_SERVE: "0"
    env_file:
      - .env
    volumes:
      - ./data:/app/.asbuildo-data
      - ./tools/tuya-recon/.env:/app/tools/tuya-recon/.env:ro
```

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

| Métrica / Parâmetro | SpamShield BR (`spamshield`) | Financial Twin (`financial-twin`) | Asbuildo (`asbuildo`) |
| :--- | :--- | :--- | :--- |
| **Tecnologia / Runtime** | Rust (`musl` estático) | Python 3.12 (`uvloop`) | Node.js 22 Alpine (V8 `128MB`) |
| **Tamanho da Imagem Docker** | `34,5 MB` (`9,7 MB` comprimida) | `398 MB` (`99,2 MB` comprimida) | `239 MB` (`61,7 MB` comprimida) |
| **Consumo de RAM (Container)**| **`3,02 MiB`** (**`0,32%`**) | **`68,74 MiB`** (**`7,19%`**) | **`109,9 MiB`** (**`11,49%`**) |
| **Consumo de CPU (Estável)** | **`0,04%`** (3 PIDs) | **`0,39%`** (14 PIDs) | **`0,16%`** (11 PIDs) |
| **Banco de Dados MongoDB Atlas**| `spam_shield_db` | `financas` | `asbuildo` (DDL v7 íntegro) |
| **Porta de Roteamento Tailscale**| TCP `:8080` (Tailnet Proxy) | HTTPS `:8443` (TLS Tailnet) | HTTPS `:443` (TLS Tailnet) |
| **Status de Saúde (Docker)** | `healthy` / `Up` | `Up` | `Up (healthy)` |

### 6.2. Provas de Validação das Rotas do Asbuildo na VPS (`https://ubuntu-s-1vcpu-1gb-nyc1.tail1093e7.ts.net/`)

1. **Validação Criptográfica de Saúde (`GET /api/health`):**
   ```bash
   curl -s -i https://ubuntu-s-1vcpu-1gb-nyc1.tail1093e7.ts.net/api/health
   ```
   * **Status:** `HTTP/2 200 OK`
   * **Assinatura Determinística:** `lXtaTnPw-BlEI-Vh-xVUVktTwZnQIZ8t487961XQsXA`
   * **Payload:**
     ```json
     {
       "ok": true,
       "app": "asbuildo",
       "version": "1.0.0",
       "signature": "lXtaTnPw-BlEI-Vh-xVUVktTwZnQIZ8t487961XQsXA"
     }
     ```

2. **Entrega de Shell PWA e Ativação de Sessão Segura (`GET /`):**
   * **Status:** `HTTP/2 200 OK`
   * **Content-Length:** `159.760 bytes`
   * **Cookie de Sessão:** `asbuildo_ai_session=...; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800; Secure`
   * **Permissions-Policy:** `camera=(self), geolocation=(), microphone=(self), bluetooth=(self), payment=(), usb=()` *(Permite Web Bluetooth da trena D9 Pro sem warnings)*.

3. **Verificação de Autorização de Sync D-S5 (`GET /api/sync/catalog`):**
   * Sem token: `HTTP/2 401 Unauthorized` (`{"ok":false,"error":"Token de sync ausente ou inválido."}`)
   * Com `X-Asbuildo-Sync-Token`: `HTTP/2 200 OK` (`{"ok":true,"items":[]}`)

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

### 7.3. Atualização do Asbuildo (`asbuildo-server` + PWA)
```powershell
# 1. Gerar pacote determinístico limpo no Windows
cd C:\Users\danie\asbuildo
$pkg = "deploy\packages\asbuildo-vps-$(Get-Date -Format 'yyyyMMdd-HHmmss').tar.gz"
python scripts\build-vps-package.py --output $pkg

# 2. Transferir para a VPS e reconstruir o container
scp $pkg root@198.199.65.103:/opt/asbuildo/package.tar.gz
ssh root@198.199.65.103 "cd /opt/asbuildo && tar -xzf package.tar.gz && rm -f package.tar.gz && docker compose up -d --build"

# 3. Validar a integridade e saúde do serviço
ssh root@198.199.65.103 "docker ps -f name=asbuildo-server && curl -s -i https://ubuntu-s-1vcpu-1gb-nyc1.tail1093e7.ts.net/api/health"
```
