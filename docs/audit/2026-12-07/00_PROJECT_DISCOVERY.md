# 00 — Descoberta, Stack, Arquitetura e Contextualização do Projeto

- **Projeto:** Asbuildo (`asbuildo`)
- **Versão Auditada:** `2.2.6` (`versionCode: 20206`)
- **Commit Auditado (`HEAD`):** `271c35199fc00ffd93f09591467ed7f24d76104d` (branch `master`, árvore de trabalho limpa no início da auditoria)
- **Data da Avaliação:** `2026-12-07`
- **Ambiente de Auditoria:** Windows (`win32`, `x86_64-pc-windows-msvc`), Node.js `v24.14.0`, npm `11.9.0`, Rust `rustc 1.93.1 (01f6ddf75 2026-02-11)`, Cargo `1.93.1`, Python `3.14.3`
- **Modo de Execução:** Somente leitura sobre o código-fonte e dados de produção (zero mutações em arquivos rastreados pelo Git e zero escritas no banco `asbuildo`).

---

## 1. Identificação Completa da Stack Tecnológica (Baseada em Evidências)

### 1.1. Linguagens e Runtimes Efetivamente Utilizados

| Camada | Linguagem / Padrão | Versão Declarada / Verificada | Evidência no Repositório | Papel Real no Sistema |
| :--- | :--- | :--- | :--- | :--- |
| Núcleo Metrológico & Frontend PWA | JavaScript (ES2022 Modules, sem bundler, `// @ts-check` JSDoc) | ES2022 (`TypeScript 7.0.2` apenas para checagem estática `--noEmit`) | `package.json`, `jsconfig.json`, `jsconfig.check.json`, `js/**/*.js` (`176` módulos + `sw.js`) | Lógica metrológica pura (`js/domain/`), 36 views HTML/SVG (`js/ui/`), shell/controllers/adapters (`js/app/`) e Service Worker (`sw.js`). |
| Interface & Estilos | HTML5 + CSS3 Custom Properties | HTML5 / CSS3 (`185 KB` HTML, `171,8 KB` CSS) | `index.html`, `css/styles.css`, `manifest.webmanifest` | Shell SPA/PWA unificado com temas `Sistema`/`Claro`/`Escuro` e `Modo Sol` de alto contraste em obra. |
| Servidor de Produção & Core Compartilhado | Rust (Edition 2021) | Workspace `2.2.6` (`rustc >= 1.85`, auditado em `1.93.1`; target prod `x86_64-unknown-linux-musl`) | `Cargo.toml`, `Cargo.lock` (`298` crates), `crates/asbuildo-core/`, `asbuildo-server/` | Servidor HTTP estático `asbuildo-server` (`11.945` LOC em 19 arquivos `.rs`) e crate `asbuildo-core` (`7.298` LOC em 10 arquivos `.rs`). |
| Aplicativos Nativos Desktop & Mobile | Rust (Tauri v2) + Kotlin (Android) | Tauri CLI `^2.12.6`, `tauri = "2"`, Android `minSdk 26` / `compileSdk 36` / `targetSdk 36` (`arm64-v8a`), Windows `x64` (`windows = "0.58"`) | `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock` (`540` crates), `src-tauri/tauri.conf.json`, `src-tauri/gen/android/app/src/main/java/com/asbuildo/app/*.kt` | Executável desktop `asbuildo-windows-x64.exe` (WinRT BLE GATT + `rfd`) e APK assinado `asbuildo-arm64.apk` (`AsbuildoAndroidBridge.kt`, BLE GATT, `MediaStore`, `PrintManager`, OTA). |
| Servidor de Desenvolvimento, Gates & Migração Mongo | Node.js ESM (`.mjs`) | `>= 20.19` (CI: `20.19` e `22`; host: `24.14.0`) | `package.json`, `scripts/*.mjs` (`26` scripts, `10.917` LOC junto com `.py`/`.ps1`) | Servidor espelho `scripts/dev-server.mjs`, DDL/auditoria MongoDB (`ensure-mongo.mjs`, `audit-mongo.mjs`), orquestração de testes, coverage `c8` e staging PWA/Tauri. |
| Automação de Release, PDF & Recon BLE | Python 3 + PowerShell + Batch | Python `3.12+` (CI `3.12`, host `3.14.3`), PowerShell (`pwsh`) | `scripts/build-vps-package.py`, `scripts/proxy_to_vps.py`, `scripts/gen-guia-campo-pdf.py`, `scripts/build-android.ps1`, `scripts/build-windows.ps1`, `start-asbuildo.bat`, `tools/tuya-recon/*.py` | Pacote determinístico VPS `.tar.gz`, relay SSH anti-*split-brain*, geração do `GUIA-DE-CAMPO.pdf`, builds OTA assinados e engenharia reversa offline da trena BLE Tuya. |

### 1.2. Frameworks, Drivers, Persistência e Dependências

- **Backend Rust (`asbuildo-server`):** `axum 0.7` (roteamento HTTP/JSON), `tokio 1.40` (runtime assíncrono multi-thread), `tower-http 0.6` (`TraceLayer`), `mongodb 3.1` + `bson 2.13` (driver oficial assíncrono com transações ACID `ClientSession`), `reqwest 0.12` com `rustls-tls` (zero OpenSSL), `sha2 0.10`, `base64 0.22`, `regex 1.11`, `chrono 0.4`, `uuid 1.10`, `tracing 0.1`. **Não utiliza ORM/ODM** (modelagem documental BSON direta com validadores `$jsonSchema` DDL v7).
- **Persistência Multi-Camada:**
  1. **Cliente Web/PWA:** `localStorage` (índice `asbuildo_library`, corpos enxutos de sessão, preferências, tombstones e token de sync) + `IndexedDB` (`asbuildo_measurement_media_v1` para blobs de fotos cotadas até 16 MiB, legado e `syncBases`) + `Cache Storage` (Service Worker `sw.js` verificado por SHA-256).
  2. **Cliente Nativo Tauri (Windows/Android):** `NativeLocalStore` (`crates/asbuildo-core/src/local_store.rs`) em `AppLocalData` (`kv_store.json` atômico com quarentena `.corrupt.*.bak`, `native_config.json`, `measurement-assets/` e `sync-bases/`).
  3. **Servidor Remoto Primário:** **MongoDB Atlas** (database `asbuildo`, revisão DDL **v7**, 9 coleções: `projects`, `sessions`, `media`, `mediaChunks`, `snapshots`, `catalog`, `sessionTombstones`, `sessionMutationGuards`, `measurementPhotoJobs`, política `validationLevel: moderate`, `validationAction: error`, transações `ReadConcern::snapshot` + `WriteConcern::majority`).
  4. **Contingência / Desenvolvimento Local sem `MONGO_URI`:** `DiskStore` (`asbuildo-server/src/disk_store.rs` e `scripts/sync-store.mjs`) em `.asbuildo-data/` com `write-journal.json` e escrita *write-temp-fsync-rename*.
- **Dependências Frontend/NPM (`package.json` + `package-lock.json`):**
  - **Zero dependências NPM de runtime no servidor de produção** (`Dockerfile` `alpine:3.21` roda apenas o ELF estático `asbuildo-server`).
  - **Única biblioteca de terceiros vendorizada no browser:** `heic-to@1.5.2` (`assets/vendor/heic-to.js`, `2,99 MB`, licença **LGPL-3.0**, carregada sob demanda em `js/domain/heicPhoto.js` para converter fotos `.heic`/`.heif` de iOS, mas precacheada integralmente em `sw-precache.js`).
  - **DevDependencies (`174` pacotes no `package-lock.json`):** `@tauri-apps/cli ^2.12.6`, `playwright ^1.61.1`, `mongodb ^6.21.0`, `eslint ^10.15.0`, `prettier ^3.9.6`, `typescript ^7.0.2`, `c8 10.1.3`, `@types/node 20.19.0`.
- **Integrações Externas e IA:**
  - **API xAI (`https://api.x.ai/v1`):** `grok-4.7` (`/v1/responses` com `json_schema` `strict: true` e `store: false` para triagem visual de escopo e síntese executiva de diagnóstico técnico em `pt-BR`) e `grok-imagine-image-2.0` (`/v1/images/edits` para conversão de fotos amplas e fotos cotadas em croquis arquitetônicos sem escala metrológica, operado via fila durável `MeasurementPhotoJobs`).
  - **Tailscale Serve (`tailscaled`):** proxy reverso TLS na malha privada (`*.ts.net` $\rightarrow$ `127.0.0.1:5173`), injetando `Tailscale-User-Login`.
  - **Hardware BLE GATT:** trena a laser **Mileseey D9 Pro** sobre protocolo criptografado Tuya BLE (`0x1910` / `0x2B10` / `0x2B11`, AES-128-CBC + MD5 + CRC16-Modbus, datapoint `DP 9` em milímetros).

### 1.3. Diferenciação entre Código Ativo, Legado de Paridade e Código Residual

- **Produção ativa:** `asbuildo-server` (Rust), `crates/asbuildo-core` (Rust), `src-tauri` + Kotlin Android, `index.html`, `css/styles.css`, `sw.js`, `sw-precache.js`, `175` dos `177` módulos JS (`js/app.js`, `js/themeBoot.js`, `js/app/**`, `js/ui/**`, `js/domain/**`).
- **Espelho Node.js de desenvolvimento/testes (não empacotado para produção VPS/Tauri):** `scripts/dev-server.mjs`, `scripts/mongo-store.mjs`, `scripts/sync-store.mjs`, `scripts/measurement-photo-jobs.mjs` e `js/domain/xaiClient.js` (excluído explicitamente em `scripts/build-vps-package.py:258` e `scripts/stage-tauri-dist.mjs:10`).
- **Shim residual órfão do grafo do browser:** `js/ui/photoAnnotator.js` (23 linhas, aposentado no schema 8, inalcançável a partir de `js/app.js`, mantido apenas para testes legados e excluído nos scripts de staging).
- **Ferramental offline de laboratório (não executado pelo produto):** `tools/tuya-recon/*.py` (scripts CLI de captura/decodificação BLE e consulta de `local_key` na nuvem Tuya).

---

## 2. Levantamento Documental e Divergências Detectadas

Foram localizados e analisados `26` documentos em `docs/` (incluindo `CONTRATOS-OPERACIONAIS.md`, `DOCUMENTACAO.md`, `architecture.md`, `runbook.md`, `HIERARQUIA-PROJETOS.md`, `MODELO-DADOS-MONGODB.md`, `D-S5-SYNC-LAN.md`, `GUIA-DE-CAMPO.md`, `NT-ASB-VALIDACAO-001.md`, ADRs `0001`–`0004` e o relatório anterior `docs/audit/2026-12-04.md`), além de `README.md`, `AGENTS.md`, `CHANGELOG.md`, `nota_tecnica_deploy_vps.md`, `LICENSE` e `.env.example`.

**Principais divergências comprovadas entre documentação e implementação:**
1. **`docs/runbook.md:9` vs `scripts/build-vps-package.py:38-41, 91-96`:** o runbook afirma que `build-vps-package.py` bloqueia árvores Git sujas por padrão; na prática, uma árvore suja faz `_git_clean_commit()` retornar `''`, desativando silenciosamente a validação de commit `HEAD` do binário `musl`.
2. **`docs/architecture.md:93-94, 146` vs `asbuildo-server/src/routes/mod.rs:483-495`:** o diagrama de sequência e a máquina de estados especificam `POST /api/ai/measurement-photo-jobs/:requestId/ack` (`ready -> acknowledged`, removendo `.result`); a rota não existe no servidor, o cliente nunca a chama e o validador MongoDB DDL v7 proíbe o estado `"acknowledged"`.
3. **`docs/DOCUMENTACAO.md:521` & `.env.example:33-38, 51-55` vs `asbuildo-server/src/security.rs:441-446`:** a documentação afirma que `ASBUILDO_ALLOW_LAN=1` libera apenas estáticos, `/api/health`, `/api/session` e `/api/ai/*`, exigindo `ASBUILDO_SYNC_TOKEN` (ou identidade Tailscale) para `/api/sync/*`; no código, `lan_mode == true` combinado ao cookie `asbuildo_ai_session` emitido em `GET /` concede `SyncAuthMode::Session` em `/api/sync/*` sem token e contorna `ASBUILDO_TAILSCALE_ALLOWED_USERS`.
4. **`docs/adr/0001-offline-first-canonical-domain.md:12` vs `js/domain/fieldPrefs.js` & `eslint.config.js:121-128`:** o ADR 0001 estabelece que `js/domain/` não acessa DOM, `window` ou `localStorage`, mas `fieldPrefs.js` manipula diretamente `document`, `window.AudioContext`, `navigator.wakeLock` e `window.__ASBUILDO_ANDROID__`, enquanto `eslint.config.js` concede `browserGlobals` a `js/domain/**/*.js`.
5. **`docs/MODELO-DADOS-MONGODB.md:11-21` & `docs/D-S5-SYNC-LAN.md:78`:** omitem os índices DDL v7 adicionados na `v2.2.0` (`projects_room_sessionId`, `snapshots_active_saved` e o índice TTL `guard_updatedAt_ttl` em `sessionMutationGuards`) e citam 5 coleções em `D-S5-SYNC-LAN.md` em vez das 9 coleções vigentes.
6. **`docs/audit/2026-12-04.md:150`:** registra apenas um ciclo leve `sessionLibrary.js ↔ sessionSync.js` em `js/domain/`, quando a análise completa de componentes fortemente conexos (Tarjan SCC) comprova **3 ciclos ESM envolvendo 17 módulos** (incluindo um mega-SCC de 12 módulos centrais).

---

## 3. Compreensão Funcional, Entidades e Invariantes de Negócio

### 3.1. Problema Resolvido e Usuários
O Asbuildo guia levantamentos dimensionais *as-built* em campo (obras residenciais/comerciais frequentemente sem internet) para **marcenaria sob medida, marmoraria, arquitetura de interiores e instalações** (6 tipologias: `room` levantamento completo, `wall` parede/painel MDF/TV, `niche` nicho/armário embutido, `sink` gabinete sob pia, `curtain` cortina e `blind` persiana), operado tanto por leigos guiados quanto por medidores/projetistas usando trena manual (5 m) e trena a laser BLE (Mileseey D9 Pro).

### 3.2. Hierarquia de Entidades e Dados Críticos
- **Obra (`workId` / coleção `projects` no Mongo):** agrupa os locais/cômodos de um cliente/imóvel (resumo derivado até 200 cômodos).
- **Cômodo / Local (`Session`, schema v10 / coleção `sessions` no Mongo):** unidade de persistência e sincronização (`serverRevision`), contendo metadados documentais (`datum`, `workCondition`, `surveyType`), geometria compartilhada (`proSequence`, `slopes`, `ceilingPanels`, `spatialSectors`), `widePhotos`/`clarifiedPhotos`, `measures` e `surveyProjects[]`.
- **Projeto de Coleta (`SurveyProject` dentro de `session.surveyProjects`):** trabalho isolado (`whole` ou projetos focados `target_<projectId>::<field>`) com ciclo de vida (`not_started` | `started` | `in_progress` | `completed`), configuração de intervenção e estado próprio de revisão documental (`docRevisionState`: `surveyRevision`, `documentStatus`, `technicalReviewStatus`, `fabricationApproval`, `frozenSnapshot`, `documentRevisions`).
- **Medida (`MeasureEntry`):** 3 leituras físicas (`reading1..3`), estatísticas (`asBuiltMm`, `minMm`, `maxMm`, `spreadMm`), valor seguro (`safeMm` / `effectiveSafeMm`), instrumento (`d9` tol. 5 mm / `tape` tol. 15 mm), exceções de spread, `designMm`, `stationMm`, `attachments` e variantes de conflito (`measureConflicts`).
- **Mídia (`media` + `mediaChunks` no Mongo / `IndexedDB` / `measurement-assets/`):** fotos amplas, croquis Imagine e originais/croquis de fotos cotadas (inline até 750 KB; fatiados em `mediaChunks` até 16 MiB com verificação SHA-256) + camadas vetoriais não-destrutivas (`photoOverlays`).

### 3.3. Invariantes Críticos de Negócio Investigados
1. **Determinismo Metrológico:** nenhuma medida em mm pode ser inventada, preenchida ou alterada por IA ou estimativa fotográfica.
2. **Direcionalidade do Valor Conservador (`effectiveSafeMm`):** vãos livres (`clearance`) usam o **mínimo** observado; obstáculos/ocupações (`obstacle_extent`) usam o **máximo** observado; desvios geométricos (`geometric_deviation` como prumo) usam a **maior magnitude** (`max(|r1|, |r2|, |r3|)`).
3. **Imutabilidade Pós-Aprovação de Fabricação (`frozen`):** uma vez assinado o selo `APROVADA PARA FABRICAÇÃO` (`documentStatus: 'frozen'`), qualquer alteração em medidas, folgas, espessura de chapa, zonas de corte, condição de piso/contrapiso, datum ou escopo **deve invalidar imediatamente** a aprovação e reabrir o documento, e todos os artefatos exportados (`PDF`, `relatorio.txt`, `cad-bim.json`, `medidas.csv`, `DXF`) devem concordar 1:1 sobre a aptidão.
4. **Atomicidade e Convergência Sem Perda Silenciosa no Sync (D-S5):** conflitos concorrentes (`409 VERSION_CONFLICT`) devem reconciliar em 3 vias contra `syncBase` preservando fotos, anexos, edições disjuntas e tombstones, sem ressuscitar itens excluídos.
5. **Garantia de Expurgo de Privacidade:** acionar "Limpar todos os dados locais" deve eliminar irrevogavelmente sessões, fotos, caches e credenciais locais, impedindo que operações assíncronas em voo regravem dados após o wipe.

---

## 4. Mapeamento Arquitetural, Fronteiras de Confiança e Superfícies de Ataque

```mermaid
flowchart TB
    subgraph UntrustedInputs["Superfícies de Entrada Não Confiáveis"]
        JSON_IN["Importação .json / Backup\n(Textos, HTML em nomes, floats sub-0.1mm, imagens malformadas)"]
        BLE_AIR["Rádio BLE 2.4 GHz em Obra\n(Vizinhos Tuya 0xA201 / Replay frames 0x04/0x05)"]
        NET_LAN["Rede Local / Tailscale / Proxies Loopback\n(Headers Host, X-Forwarded-*, Tailscale-*, Cookies)"]
        XAI_OUT["Respostas Externas API xAI\n(JSON LLM, Refusals, Imagens Base64, Mensagens de Erro)"]
    end

    subgraph ClientBoundary["Fronteira Cliente (PWA Browser / Tauri WebView + Rust/Kotlin)"]
        UI_DOM["Views & Shell (js/ui + js/app)\nCSP script-src 'self'; style-src 'unsafe-inline'"]
        DOM_CORE["Domínio Metrológico (js/domain)\n101 módulos ES2022"]
        TAURI_IPC["Ponte Nativa Tauri IPC + AsbuildoAndroidBridge\nNativeLocalStore + NativeHttpBridge + BLE Engine"]
        UI_DOM --> DOM_CORE
        UI_DOM <--> TAURI_IPC
    end

    subgraph ServerBoundary["Fronteira Servidor VPS / PC (asbuildo-server Rust · mem_limit 192m)"]
        SEC_GATE["Middleware HTTP & Auth\nHost Gate + Same-Origin + RateLimiter (2048) + SyncAuth"]
        RUST_CORE["crates/asbuildo-core\nhydrate_session v10 + media stripper + OTA"]
        PHOTO_Q["MeasurementPhotoJobs\nactive-jobs.json + .source/.result + Workers (max 2)"]
        SEC_GATE --> RUST_CORE
        SEC_GATE --> PHOTO_Q
    end

    subgraph PersistenceExternal["Persistência & Serviços Externos"]
        MONGO[("MongoDB Atlas (asbuildo)\nDDL v7 · 9 Coleções · Snapshot/Majority ACID")]
        DISK[("DiskStore (.asbuildo-data)\nwrite-journal.json + fsync")]
        OTA_FS[("Volume OTA (/app/apk:ro)\n.apk assinado + .exe sem Authenticode")]
    end

    JSON_IN --> UI_DOM
    BLE_AIR <--> TAURI_IPC
    NET_LAN --> SEC_GATE
    TAURI_IPC <-->|"HTTPS / Bearer SyncToken"| SEC_GATE
    UI_DOM <-->|"HTTPS / Cookie HttpOnly"| SEC_GATE
    RUST_CORE <--> MONGO
    RUST_CORE <--> DISK
    SEC_GATE --> OTA_FS
    PHOTO_Q <--> XAI_OUT
```

### Pontos Únicos de Falha (SPOFs) e Fronteiras Críticas Identificadas
1. **Orçamento restrito de memória na VPS (`mem_limit: 192m` em instância compartilhada de 1 GB RAM):** picos transitórios de alocação em upload/download/processamento de rasters Base64 de 16 MiB acionam `SIGKILL` (OOM) imediato do container inteiro.
2. **Conflito de confiança no socket loopback (`127.0.0.1`):** na arquitetura Tailscale Serve / SSH Relay / Host Network Docker, conexões locais legítimas, usuários convidados na tailnet, Tailscale Funnel e outros processos locais chegam todos com `peer_ip == 127.0.0.1`, tornando a distinção rigorosa de headers e modos (`lan_mode` vs `Tailscale` vs `Token`) uma fronteira crítica de segurança.
3. **Dupla implementação de hidratação e servidor (`js/domain/*` + `scripts/*.mjs` vs `crates/asbuildo-core` + `asbuildo-server`):** qualquer assimetria entre JS e Rust gera *state drift*, perda silenciosa de campos em roundtrip ou divergência de auditoria.
