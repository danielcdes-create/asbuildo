# Nota Técnica de Engenharia e Operações: Implantação em Produção (VPS Cloud + Tailscale Mesh)

**Documento:** `NT-OPS-2026-001` (Rev. 4 — Tri-Serviço: SpamShield BR + Financial Twin + Asbuildo)  
**Projetos:**
- **SpamShield BR** (`spamshield-server` & Distribuição OTA `v1.2.9` Build `13`)
- **Financial Digital Twin** (`financial-twin-server` & Distribuição OTA `v1.20.82` Build `128`)  
- **Asbuildo** (`asbuildo-server` Rust `musl` `v2.3.1` + Aplicativo Nativo Tauri v2 `.exe` Windows & `.apk` Android OTA Build `20301` — Full Screen Imersivo + Zero Chrome)  
**Data:** 8 de Dezembro de 2026 (Rev. 28 — `asbuildo` `v2.3.1`: Design System Breeze `v2.3.0` + Auditoria técnica exaustiva `ASB-2026-R2-01`..`ASB-2026-R2-24`, OTA Android+Windows assinado RSA-4096, proteção OOM `384m`, câmera nativa Android, isolamento de épocas/wipe e metrologia conservadora)  
**Status:** Produção Ativa (`ONLINE` — Coexistência Tri-Container)  

Para a configuração vigente do Asbuildo, consulte o [runbook operacional](docs/runbook.md). A revisão abaixo registra a implantação de 8 de dezembro de 2026.

---

## 1. Sumário Executivo

Esta Nota Técnica documenta a arquitetura de compilação, empacotamento em containers isolados e implantação em nuvem dos três backends de produção: **SpamShield BR (`spamshield-server`)**, **Financial Digital Twin (`financial-twin-server`)** e **Asbuildo (`asbuildo-server`)**, operando de forma concorrente e estável na mesma instância VPS Linux de recursos estritamente restritos (**1 vCPU / 1 GB RAM**).

1. **SpamShield BR (`spamshield-server`):** Compilação cruzada estática no host Windows (`x86_64-pc-windows-msvc` ➔ `x86_64-unknown-linux-musl`) utilizando **Zig (`0.13.0`)** e **Rustls**, empacotado em imagem `alpine:3.20` (`34,5 MB`).
2. **Financial Digital Twin (`financial-twin-server`):** Empacotamento determinístico da árvore de fontes FastAPI/Uvicorn/PyMongo via `Build-OraclePackage.py` (`76 arquivos`), execução em container `python:3.12-slim` com `uvloop`/`httptools`, migração integral de comprovantes (`data/media`) e relocação auditada/reversível de caminhos absolutos Windows ➔ Linux (`/app/data/media/<sha256>`) no MongoDB Atlas (`financas`).
3. **Asbuildo (`asbuildo-server` `v2.3.1` em Rust):** Workspace Rust (`crates/asbuildo-core` + `asbuildo-server` com `axum 0.7`, `tokio`, `mongodb 3.1` com transações ACID `ClientSession` e `reqwest` `rustls-tls`), compilado estaticamente via `cargo zigbuild --release -p asbuildo-server --target x86_64-unknown-linux-musl` e empacotado via `scripts/build-vps-package.py` em container `alpine:3.21` sem runtime Node.js, com healthcheck nativo `/app/asbuildo-server --health-check` (incluindo verificação de prontidão do MongoDB), persistência local (`/app/.asbuildo-data`) e banco MongoDB Atlas (`asbuildo` DDL v7).

> [!IMPORTANT]
> **Resultado Operacional Consolidado em Produção (Tri-Serviço):** Os três servidores operam simultaneamente na VPS utilizando no total apenas **322 MiB de RAM usada no host (633 MiB disponíveis de 956 MiB)**:
> - `spamshield-server`: **3,02 MiB RAM (0,32%)** | Porta `:8080` (Tailscale TCP Proxy)
> - `financial-twin-server`: **68,7 MiB RAM (7,19%)** | Porta `:8443` (Tailscale HTTPS Serve Proxy ➔ `:8000`)
> - `asbuildo-server` (`v2.3.1` Rust `musl`): **3,25 MiB RAM (0,34%)** | Porta `:443` (Tailscale HTTPS Serve Proxy `https://seu-servidor.tailnet.ts.net/` ➔ `127.0.0.1:5173`, redução de **97% de RAM** frente aos `109,9 MiB` do runtime legado em Node.js 22)

---

## 2. Diagnóstico de Pré-Implantação e Decisões de Arquitetura

### 2.1. Restrições Identificadas e Soluções Adotadas
1. **Hardware da VPS Alvo:** Instância Linux (`vps-prod`) com **1 vCPU** e **956 MiB de RAM física**.
   - Para o **SpamShield (Rust)** e **Asbuildo (`asbuildo-server` Rust `musl`)**: compilação estática local via `cargo-zigbuild` evitando sobrecarga da CPU da VPS, streaming em chunks de 64 KiB, consultas projetadas de mídia e cache de manifestos OTA verificados para manter uso de RAM constante sob `mem_limit: 384m`.
   - Para o **Financial Twin (Python 3.12 / FastAPI)**: dependências travadas (`requirements.lock.txt`) em worker único assíncrono (`uvloop` + `httptools`).
2. **Segurança de Transporte Exigida pelos Clientes e Roteamento Tailscale Mesh:**
   - **SpamShieldApp (Android):** Opera sobre TCP/HTTP em `:8080` validado por `TailscaleCleartext.kt`.
   - **Financial Twin (React Native / Android):** Exige estritamente `https:` (`utils/authState.ts`), roteado via Tailscale HTTPS na porta `8443` (`https://seu-servidor.tailnet.ts.net:8443` ➔ `http://127.0.0.1:8000`).
   - **Asbuildo (Apps Nativos Tauri v2 / PWA / WebAPK):** Exige Contexto Seguro (HTTPS) na malha Tailscale (`https://seu-servidor.tailnet.ts.net/` ➔ `http://127.0.0.1:5173`).
3. **Prevenção de Dupla Escrita (*Split-Brain*) e Retrocompatibilidade de Clientes:**
   - No servidor (`asbuildo-server`), quando `MONGO_URI` está configurada, falha de conexão no boot encerra o processo com código de erro (fail-fast, recuperado por `restart: unless-stopped`), impedindo queda silenciosa para `.asbuildo-data/`.
   - Na estação Windows local, `scripts/proxy_to_vps.py` e `start-asbuildo.bat` abrem o aplicativo nativo ou estabelecem túnel SSH loopback ➔ VPS (`127.0.0.1:5173`), garantindo zero risco de *split-brain* no banco `asbuildo` do Atlas.
4. **Proteção de Borda e Bloqueio de Acessos Externos Não Autorizados:**
   - O portão `is_allowed_general_peer` + bind de porta `127.0.0.1:5173:5173` rejeita imediatamente qualquer tentativa de acesso direto pela internet pública (`eth0`). O acesso ao app é restrito exclusivamente aos nós autorizados da rede privada Tailscale.

---

## 3. Especificações dos Ambientes (Topologia de Referência Anonimizada — RFC 5737 / RFC 6598)

### 3.1. Máquina de Build (Host Local)
| Parâmetro | Especificação |
| :--- | :--- |
| **Sistema Operacional** | Windows (`x86_64-pc-windows-msvc`) |
| **Toolchain Rust** | `rustc 1.93+` + `Zig 0.13.0` + `cargo-zigbuild` (`x86_64-unknown-linux-musl`) + Tauri v2 |
| **Toolchain Mobile** | `Android SDK 36` + `NDK 27` (`arm64-v8a`) |
| **Toolchain Frontend / QA** | `Node.js 22+` + `npm` + Playwright + Python 3.12 |

### 3.2. Servidor de Produção (VPS Cloud)
| Parâmetro | Especificação |
| :--- | :--- |
| **Hostname (Exemplo)** | `vps-prod` |
| **Sistema Operacional** | Ubuntu LTS (`x86_64`) |
| **CPU / Memória / Swap** | 1 vCPU / 956 MiB RAM / 2,0 GiB Swap |
| **IPv4 Público Exemplo (RFC 5737)** | `203.0.113.10` |
| **IPv6 Público Exemplo (RFC 3849)** | `2001:db8::10` |
| **Engine de Containers** | Docker Engine + Docker Compose v2+ |

### 3.3. Topologia da Rede Privada (Tailscale Tailnet — Placeholders)
| Nó / Dispositivo | Papel na Arquitetura | IPv4 Tailscale (RFC 6598) | MagicDNS FQDN (Placeholder) |
| :--- | :--- | :--- | :--- |
| `vps-prod` | **Servidor Produção (VPS)** | `100.64.0.10` | `seu-servidor.tailnet.ts.net` |
| `cliente-android` | **Cliente Edge Android (Campo)** | `100.64.0.11` | `cliente-android.tailnet.ts.net` |
| `estacao-pc` | **Estação de Build & Desktop (PC)**| `100.64.0.12` | `estacao-pc.tailnet.ts.net` |

---

## 4. Arquitetura Consolidada de Compilação e Implantação

```mermaid
flowchart LR
    subgraph PC["Estação Windows (estacao-pc)"]
        SS_SRC["SpamShield Rust\n(cargo-zigbuild musl)"]
        FIN_SRC["Financial Twin\n(FastAPI + APK)"]
        ASB_SRC["Asbuildo Rust v2.3.1\n(cargo-zigbuild musl + build-vps-package.py)"]
        PC_RELAY["Launcher / Relay Windows\n(start-asbuildo.bat & proxy_to_vps.py)"]
    end

    subgraph VPS["VPS Ubuntu LTS (203.0.113.10 / 100.64.0.10)"]
        TS_8080["Tailscale Serve TCP :8080\n(➔ 127.0.0.1:8080)"]
        TS_8443["Tailscale Serve HTTPS :8443\n(➔ 127.0.0.1:8000)"]
        TS_443["Tailscale Serve HTTPS :443\n(➔ 127.0.0.1:5173)"]

        subgraph DOCKER_SS["Container: spamshield-server (alpine:3.20)"]
            SRV_SS["/app/spamshield-server\n(:8080)"]
        end

        subgraph DOCKER_FIN["Container: financial-twin-server (python:3.12-slim)"]
            SRV_FIN["Uvicorn + FastAPI + PyMongo\n(:8000)"]
            VOL_MEDIA["Volume Persistente\n(/app/data/media)"]
            VOL_APK["Volume OTA Read-Only\n(/app/apk)"]
        end

        subgraph DOCKER_ASB["Container: asbuildo-server (alpine:3.21)"]
            SRV_ASB["/app/asbuildo-server (Rust Axum v2.3.1)\n(network_mode: host | 127.0.0.1:5173 | musl estático)"]
            VOL_ASB["Volume Persistente\n(/app/.asbuildo-data)"]
            VOL_TUYA["Credenciais Trena BLE\n(/app/tools/tuya-recon:ro)"]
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
        PHONE["Dispositivo Android\n(cliente-android)"]
        XAI_API["xAI API (Grok 4.7 / Imagine 2.0)"]
    end

    SS_SRC -- "SCP / SSH" --> DOCKER_SS
    FIN_SRC -- "SCP / SSH" --> DOCKER_FIN
    ASB_SRC -- "SCP / SSH" --> DOCKER_ASB
    PC_RELAY -- "SSH Tunnel :5173" --> SRV_ASB
    SRV_SS -- "TLS 1.3" --> MONGO
    SRV_FIN -- "TLS 1.3" --> MONGO
    SRV_ASB -- "TLS 1.3 (DDL v7 ACID)" --> MONGO
    SRV_ASB -- "HTTPS Proxy" --> XAI_API
    PHONE -- "HTTP :8080 (SpamShield)" --> TS_8080
    PHONE -- "HTTPS :8443 (Financial Twin)" --> TS_8443
    PHONE -- "HTTPS :443 (Asbuildo)" --> TS_443
```

---

## 5. Estrutura e Configuração do Asbuildo na VPS (`/opt/asbuildo`)

```text
/opt/asbuildo/
├── .dockerignore         # Exclusão de testes, fontes Rust/Node e caches
├── .env                  # Segredos, XAI_API_KEY, ASBUILDO_SYNC_TOKEN e MONGO_URI (asbuildo)
├── Dockerfile            # Imagem alpine:3.21 + ca-certificates + tzdata + binário estático musl
├── docker-compose.yml    # Container asbuildo-server (network_mode: host, HOST=127.0.0.1:5173, mem_limit 384m)
├── index.html            # Shell unificado Tauri v2 + PWA da aplicação (v2.3.1)
├── manifest.webmanifest  # Manifesto PWA / WebAPK com temas e ícones
├── asbuildo.ico          # Favicon e atalho
├── sw.js / sw-precache.js# Service Worker com cache offline verificado por SHA-256
├── target/x86_64-unknown-linux-musl/release/asbuildo-server # Binário ELF estático Rust
├── css/                  # Folhas de estilo
├── js/                   # Domínio (104 módulos), UI (37 views), adapters (38 módulos app), controllers e shell
├── assets/               # Vetores, ícones e ilustrações visuais de medição
├── apk/                  # Volume OTA Read-Only montado em /app/apk (:ro)
│   ├── asbuildo-arm64.apk
│   ├── apk-info.json
│   ├── asbuildo-arm64.manifest.json
│   ├── asbuildo-windows-x64.exe
│   ├── exe-info.json
│   └── asbuildo-windows-x64.manifest.json
├── data/                 # Volume persistente montado em /app/.asbuildo-data (chown 1000:1000)
└── tools/
    └── tuya-recon/       # Pasta opcional montada em /app/tools/tuya-recon (:ro, leitura para UID 1000)
```

#### `Dockerfile` (`/opt/asbuildo/Dockerfile`)
```dockerfile
FROM alpine:3.21 AS runtime-base
RUN apk add --no-cache ca-certificates tzdata && \
    adduser -D -u 1000 asbuildo && \
    mkdir -p /app/.asbuildo-data /app/tools/tuya-recon /app/apk && \
    chown -R asbuildo:asbuildo /app/.asbuildo-data /app/tools/tuya-recon /app/apk
WORKDIR /app

FROM runtime-base AS runtime
COPY assets/ ./assets/
COPY css/ ./css/
COPY manifest.webmanifest asbuildo.ico sw.js ./
COPY js/ ./js/
COPY index.html sw-precache.js ./
COPY --chmod=0755 target/x86_64-unknown-linux-musl/release/asbuildo-server /app/asbuildo-server
USER asbuildo
EXPOSE 5173
ENV PORT=5173 \
    HOST=127.0.0.1 \
    ASBUILDO_TAILSCALE_SERVE=0 \
    RUST_LOG=info
HEALTHCHECK --interval=30s --timeout=15s --start-period=15s --retries=3 \
  CMD ["/app/asbuildo-server", "--health-check"]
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
    mem_limit: 384m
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
      - ./tools/tuya-recon:/app/tools/tuya-recon:ro
      - ./apk:/app/apk:ro
```

### Roteamento Consolidado do Tailscale Serve na VPS (`tailscale serve status`)
```text
|-- tcp://seu-servidor.tailnet.ts.net:8080 (tailnet only)
|--> tcp://127.0.0.1:8080

https://seu-servidor.tailnet.ts.net (tailnet only)
|-- / proxy http://127.0.0.1:5173

https://seu-servidor.tailnet.ts.net:8443 (tailnet only)
|-- / proxy http://127.0.0.1:8000
```

---

## 6. Métricas de Desempenho, Integridade e Validação

| Métrica / Parâmetro | SpamShield BR (`spamshield`) | Financial Twin (`financial-twin`) | Asbuildo (`asbuildo` `v2.3.1`) |
| :--- | :--- | :--- | :--- |
| **Tecnologia / Runtime** | Rust (`musl` estático) | Python 3.12 (`uvloop`) | Rust (`musl` estático, `axum` + `mongodb` ACID) |
| **Tamanho da Imagem Docker** | `34,5 MB` (`9,7 MB` comprimida) | `398 MB` (`99,2 MB` comprimida) | `42,6 MB` (`11,6 MB` comprimida) |
| **Consumo de RAM (Container)**| **`3,02 MiB`** (**`0,32%`**) | **`68,74 MiB`** (**`7,19%`**) | **`3,25 MiB`** (**`0,34%`**) |
| **Banco de Dados MongoDB Atlas**| `spam_shield_db` | `financas` | `asbuildo` (DDL v7 íntegro) |
| **Porta de Roteamento Tailscale**| TCP `:8080` (Tailnet Proxy) | HTTPS `:8443` (TLS Tailnet) | HTTPS `:443` (TLS Tailnet) |
| **Status de Saúde (Docker)** | `healthy` / `Up` | `Up` | `Up (healthy)` (`X-Asbuildo-Store-Healthy: true`) |

### Provas de Validação das Rotas do Asbuildo na VPS (`https://seu-servidor.tailnet.ts.net/`)

1. **Validação Criptográfica de Saúde (`GET /api/health`):**
   ```bash
   curl -s -i https://seu-servidor.tailnet.ts.net/api/health
   ```
   * **Status:** `HTTP/2 200 OK` (ou `503 DATABASE_UNAVAILABLE` caso o MongoDB fique inacessível)
   * **Headers de Diagnóstico:** `X-Request-Id`, `X-Asbuildo-Store: mongo`, `X-Asbuildo-Store-Healthy: true`
   * **Payload:**
     ```json
     {
       "ok": true,
       "app": "asbuildo",
       "version": "2.3.1",
       "signature": "FmSBQPLvbZKj4aae7wXgiwNy59rD1k4HIwLdfy2KMYs",
       "syncAuthRequired": false
     }
     ```

2. **Bloqueio de IP Público Externo (`http://203.0.113.10:5173/api/health`):**
   * Porta `5173` vinculada exclusivamente a `127.0.0.1` no host + filtro `is_allowed_general_peer` (`403 Forbidden`).

---

## 7. Procedimento Operacional Padrão (Runbook de Atualização `v2.3.1`)

> [!WARNING]
> **Regras Invioláveis de Publicação do Asbuildo:**
> 1. **Bump de Versão Visível em Paridade Completa:** Incremente simultaneamente `Cargo.toml`, `src-tauri/Cargo.toml`, `package.json`, `package-lock.json`, `js/domain/appVersion.js` (`APP_VERSION`), `src-tauri/tauri.conf.json` (`version` + `bundle.android.versionCode`), `start-asbuildo.bat`, `README.md`, `docs/DOCUMENTACAO.md` e os selos de `index.html`, commitando antes dos builds finais para preencher `source_commit` nos manifestos OTA (verificado automaticamente por `scripts/build-vps-package.py`).
> 2. **Ordem Estrita `format` ➔ `pwa:build` ➔ `check:fast`:** Rode `npm run format` antes de `npm run pwa:build` (paridade byte a byte com `--build-pwa`, sem exigir compilação prévia do binário Windows host apenas para gerar o manifesto).
> 3. **Push Explícito de Branch e Tag:** Use `git push origin master && git push origin vX.Y.Z` (tags leves não sobem com `--follow-tags`); o workflow `.github/workflows/ci.yml` reaproveita o artefato `asbuildo-vps-release` já aprovado quando uma tag `v*.*.*` é publicada sobre um commit SHA validado.
> 4. **Extração com `tar -mxzf` e Permissões UID 1000 na VPS:** Extraia com `tar -mxzf` e assegure `mkdir -p data apk tools/tuya-recon && chown -R 1000:1000 data`.
> 5. **Assinatura Persistente Android OTA (`<PASTA_PAI>/.asbuildo-release-keys/`):** `scripts/build-android.ps1` sincroniza `dist-tauri` incrementalmente (preservando `mtime`), usa cache paralelo do Gradle, alinha em 16 KiB (`zipalign -P 16 -f 4`), assina via `env:ASBUILDO_KEYSTORE_PASSWORD` e valida `signer_sha256` contra rotação acidental.

```powershell
# 1. Formatar, regerar precache PWA (em milissegundos) e rodar gates estáticos rápidos em paralelo
cd <REPO_ROOT>\asbuildo
npm run format
cargo fmt --all
cargo fmt --manifest-path src-tauri/Cargo.toml --all
npm run pwa:build
npm run check:fast

# 2. Compilar binário estático Linux musl (ThinLTO paralelo) para a VPS
cargo zigbuild --release -p asbuildo-server --target x86_64-unknown-linux-musl

# 3. Compilar executável nativo Windows (.exe) e APK Android assinado (.apk) via Tauri v2 (staging incremental)
powershell -ExecutionPolicy Bypass -File scripts/build-windows.ps1
powershell -ExecutionPolicy Bypass -File scripts/build-android.ps1

# 4. Gerar pacote determinístico do servidor (ou baixar artefato verificado do CI) e implantar na VPS
npm run vps:pack
scp deploy\packages\asbuildo-vps-latest.tar.gz root@seu-servidor.tailnet.ts.net:/opt/asbuildo/package.tar.gz
ssh root@seu-servidor.tailnet.ts.net "cd /opt/asbuildo && mkdir -p data apk tools/tuya-recon && chown -R 1000:1000 data && tar -mxzf package.tar.gz && rm -f package.tar.gz && docker compose up -d --build"

# 5. Publicar pacotes OTA verificados (.apk + .exe + manifestos SHA-256) na VPS
scp artifacts\asbuildo-arm64.apk artifacts\apk-info.json artifacts\asbuildo-arm64.manifest.json artifacts\asbuildo-windows-x64.exe artifacts\exe-info.json artifacts\asbuildo-windows-x64.manifest.json root@seu-servidor.tailnet.ts.net:/opt/asbuildo/apk/

# 6. Validar saúde criptográfica, manifesto OTA e status do container
ssh root@seu-servidor.tailnet.ts.net "docker ps -f name=asbuildo-server && curl -s https://seu-servidor.tailnet.ts.net/api/health && echo '' && curl -s https://seu-servidor.tailnet.ts.net/api/apk/info"
```
