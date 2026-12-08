# Arquitetura de Sistema — Asbuildo (`v2.3.2`)

Documento de referência arquitetural consolidado para engenharia, auditoria de segurança e operações SRE. Complementa [DOCUMENTACAO.md](./DOCUMENTACAO.md) e [CONTRATOS-OPERACIONAIS.md](./CONTRATOS-OPERACIONAIS.md).

---

## 1. Visão Geral e Fronteiras de Camadas

O Asbuildo opera sob arquitetura **offline-first determinística** com fronteiras estritas de dependência unidirecional no cliente (`js/app/* -> js/ui/* -> js/domain/*`, zero imports reversos) e núcleo espelhado em Rust (`crates/asbuildo-core`) compartilhado entre o servidor de borda/nuvem (`asbuildo-server`, binário estático `musl`) e os aplicativos nativos desktop/mobile (`src-tauri`, Tauri v2).

```mermaid
flowchart LR
    subgraph Clients["Clientes de Campo (Offline-First)"]
        PWA["PWA / WebAPK\n(sw.js + IndexedDB + localStorage)"]
        WIN["App Nativo Windows (.exe)\n(Tauri v2 + WinRT BLE + NativeLocalStore)"]
        AND["App Nativo Android (.apk)\n(Tauri v2 + Kotlin GATT BLE + NativeLocalStore)"]
        D9["Trena Laser Mileseey D9 Pro\n(BLE GATT 0x1910 / Tuya AES-128)"]
    end

    subgraph FrontendLayers["Grafo ESM Cliente (DAG Acíclico · Sem Bundler)"]
        APP["js/app/*\n(Shell, Router, Controllers, Adapters)"]
        UI["js/ui/*\n(37 Views Puras HTML/SVG)"]
        DOM["js/domain/*\n(104 Módulos Puros Metrológicos · Zero DOM)"]
        APP --> UI --> DOM
    end

    subgraph EdgeVPS["VPS Linux (alpine:3.21 · mem_limit 384m)"]
        TS["Tailscale Serve HTTPS :443\n(Identidade Tailnet / TLS)"]
        SRV["asbuildo-server (Rust Axum)\nHost Gate + CSRF + RateLimiter"]
        CORE["crates/asbuildo-core\n(Schema v10, Geometria, Mídia, OTA)"]
        JOBS["MeasurementPhotoJobs\n(Fila Durável + Semáforo Memória)"]
        SRV --> CORE
        SRV --> JOBS
    end

    subgraph External["Serviços Externos"]
        ATLAS[("MongoDB Atlas (asbuildo)\nDDL v7 · 9 Coleções · ACID Snapshot")]
        XAI["API xAI (HTTPS)\ngrok-4.7 & grok-imagine-image-2.0"]
    end

    D9 <-->|"BLE 4.x / Tuya DP 9 (mm)"| WIN
    D9 <-->|"BLE 4.x / Tuya DP 9 (mm)"| AND
    D9 <-->|"Web Bluetooth"| PWA
    PWA --> FrontendLayers
    WIN --> FrontendLayers
    AND --> FrontendLayers
    PWA <-->|"HTTPS Same-Origin"| TS
    WIN <-->|"NativeHttpBridge (rustls)"| TS
    AND <-->|"NativeHttpBridge (rustls)"| TS
    TS -->|"127.0.0.1:5173"| SRV
    SRV <-->|"ClientSession ACID"| ATLAS
    SRV -->|"Sem EXIF + JSON Schema Estrito"| XAI
    JOBS -->|"Croqui Arquitetônico"| XAI
```

---

## 2. Fluxo de IA/LLM e Fila Durável de Fotos Cotadas (xAI)

Toda comunicação com a API xAI ocorre exclusivamente no servidor (`XAI_API_KEY` jamais chega ao cliente). As medidas em milímetros são **sempre** determinadas pelas leituras físicas (`r1/r2/r3`); os modelos LLM atuam apenas como copilotos consultivos sob validação rígida de schema e consentimento explícito (`privacy.js`).

```mermaid
sequenceDiagram
    autonumber
    actor U as Operador em Campo
    participant C as Cliente (PWA / Tauri)
    participant S as asbuildo-server (Axum)
    participant Q as MeasurementPhotoJobs (Disco/Mongo)
    participant X as API xAI (grok-4.7 / Imagine)

    Note over U,C: 1. Síntese Executiva de Diagnóstico Técnico
    U->>C: Clica "Gerar síntese executiva (IA)"
    C->>C: Exige ensureAiPhotoConsent() + anonimiza obra/ambiente/projeto por padrão + trava aiDiagBusy
    C->>S: POST /api/ai/diagnostics (256 KiB máx., Cookie HttpOnly / SyncToken)
    S->>S: Valida Host, Same-Origin, RateLimit e ai_gate
    S->>X: POST /v1/responses (System anti-injection + strict json_schema)
    X-->>S: JSON estruturado (ou refusal)
    S->>S: Trunca campos (<=2400 chars, <=12 itens) + sanitiza erros
    S-->>C: 200 OK { executiveSummary, fieldActionItems, ... }

    Note over U,X: 2. Conversão Assíncrona de Foto Cotada em Croqui (Imagine)
    U->>C: Solicita croqui arquitetônico da foto (não syncExcluded)
    C->>S: POST /api/ai/measurement-photo-jobs (sourceDataUrl <= 16 MiB)
    S->>S: Adquire media_upload_gate + valida cota da fila (<= max*2)
    S->>Q: Grava .source + estado "queued" em active-jobs.json
    S-->>C: 202 Accepted { requestId, state: "queued" }
    Q->>Q: Remove EXIF/tEXt (strip_image_metadata_from_data_url)
    Q->>X: POST /v1/images/edits (grok-imagine-image-2.0)
    X-->>Q: Imagem PNG/JPEG sem escala metrológica
    Q->>Q: Grava .result.tmp -> rename atômico .result + remove .source
    C->>S: GET /api/ai/measurement-photo-jobs/:requestId
    S-->>C: 200 OK { state: "ready", dataUrl }
    C->>S: POST /api/ai/measurement-photo-jobs/:requestId/ack
    Q->>Q: Remove .result e finaliza para "acknowledged"
```

---

## 3. Fluxo de Sincronização Multi-Dispositivo e Transações ACID (MongoDB)

O protocolo D-S5 combina armazenamento local resiliente (`localStorage` + `IndexedDB` ou `NativeLocalStore` atômico em Rust) com controle de concorrência otimista (`expectedServerRevision`) e transações multi-documento (`ReadConcern::snapshot`, `WriteConcern::majority`) sobre as 9 coleções DDL v7 do database `asbuildo`.

```mermaid
sequenceDiagram
    autonumber
    participant A as Aparelho A (Cliente)
    participant S as asbuildo-server (MongoStore)
    participant M as MongoDB Atlas (Replica Set)

    A->>S: PUT /api/sync/sessions/:id (expectedServerRevision: R, clientMutationId, includePhoto: true)
    S->>M: start_transaction(snapshot, majority)
    S->>M: Verifica sessionTombstones (:id) -> 410 se excluída
    S->>M: Lê sessions (:id) + media hashes projetados
    alt serverRevision remoto == R
        S->>M: Divide rasters (media + mediaChunks <= 2 MiB) sem data:image no body
        S->>M: Atualiza sessions (R+1), projects (rooms.sessionId) e sessionMutationGuards
        S->>M: commitTransaction (com retry idempotente em UnknownTransactionCommitResult)
        S-->>A: 200 OK { serverRevision: R+1, reconciledSession }
        A->>A: acceptSyncBase(id, reconciledSession, R+1)
    else serverRevision remoto != R (Conflito Concorrente)
        S->>M: abortTransaction
        S-->>A: 409 VERSION_CONFLICT { currentServerRevision }
        A->>S: GET /api/sync/sessions/:id?includePhoto=1 (preserva fotos remotas!)
        S-->>A: 200 OK { envelope remoto completo }
        A->>A: reconcileSessionRevision (3-way merge contra syncBase ancestral)
        A->>S: PUT /api/sync/sessions/:id (expectedServerRevision: R_novo, mediaSyncMode: "merge")
        S-->>A: 200 OK { serverRevision: R_novo+1, reconciledSession }
    end
```

---

## 4. Máquinas de Estado Críticas

### 4.1. Ciclo de Vida de Jobs de Fotos Cotadas (`MeasurementPhotoJobs`)

```mermaid
stateDiagram-v2
    [*] --> queued: POST /measurement-photo-jobs
    queued --> sending: Worker adquire ai_gate + lê .source
    queued --> cancelled: POST /cancel
    sending --> ready: xAI retorna croqui (.result atômico, .source removido)
    sending --> failed: Erro 4xx/5xx xAI (.source removido)
    sending --> cancelled: Cancelado em voo (.source removido)
    sending --> outcome_unknown: Crash/Restart do servidor durante envio (.source removido)
    ready --> acknowledged: POST /ack (.result removido)
    ready --> expired: TTL expirado em sweep (.result removido)
    failed --> [*]
    cancelled --> [*]
    outcome_unknown --> [*]
    acknowledged --> [*]
    expired --> [*]
```

### 4.2. Portão de Revisão Técnica e Liberação para Fabricação

```mermaid
stateDiagram-v2
    [*] --> draft: Coleta iniciada (1 · Escopo / 2 · Medir)
    draft --> blocked: Pendência obrigatória, conflito ativo ou vão > parede + 15mm
    blocked --> pending_approval: Todas as medidas obrigatórias OK (opcionais não bloqueiam)
    draft --> pending_approval: Coleta obrigatória 100% concluída sem bloqueadores
    pending_approval --> apt_frozen: Aprovação técnica assinada (document = frozen)
    apt_frozen --> pending_approval: Edição em qualquer leitura (r1/r2/r3), datum, face ou escopo
    apt_frozen --> apt_frozen: Transição administrativa / síntese executiva IA (digest preservado)
```
