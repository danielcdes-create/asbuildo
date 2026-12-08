# 00 — Descoberta, Contextualização Funcional e Mapeamento Arquitetural (`v2.3.0`)

- **Projeto Auditado:** **Asbuildo** — Plataforma Offline-First de Levantamento Dimensional *As-Built* para Marcenaria de Precisão, Design de Interiores e Engenharia Civil
- **Versão Auditada:** `2.3.0` (`versionCode: 20300`)
- **Commit Auditado (`HEAD`):** `142b4fcaabe4d5f7a092e3fdea77e969544209d5` (branch `master`)
- **Data da Avaliação:** `2026-12-07` (`22:31`–`23:30` `-03:00`)
- **Integridade da Fase de Auditoria:** `0` bytes modificados em código-fonte rastreado · `0` mutações em banco de dados · `0` segredos expostos · Relatórios históricos `docs/audit/2026-12-04.md` e `docs/audit/2026-12-07/` preservados intactos.

---

## 1. Identificação Exata da Stack Tecnológica (Evidenciada por Manifests e Lockfiles)

### 1.1. Linguagens e Runtimes Efetivamente Utilizados

| Camada | Linguagem / Runtime | Versão no Manifesto / CI | Versão no Ambiente Auditado | Papel Real no Sistema |
| :--- | :--- | :--- | :--- | :--- |
| **Frontend / Domínio Cliente** | JavaScript ESM (`"type": "module"`, `@ts-check` JSDoc) + HTML5 + CSS3 | Node `>=20.19` (`package.json`), TypeScript `7.0.2` (`devDependency`) | Node `v24.14.0`, npm `11.9.0` | SPA sem bundler e sem framework reativo externo; `178` módulos JS (`104` `js/domain/`, `37` `js/ui/`, `35` `js/app/`, `js/app.js`, `js/themeBoot.js`) + `sw.js`. |
| **Núcleo & Servidor Produção** | Rust (`edition = "2021"`) | Rust `1.85+` (`Cargo.toml`), `x86_64-unknown-linux-musl` | `rustc 1.93.1 (01f6ddf75 2026-02-11)`, `cargo 1.93.1` | `crates/asbuildo-core` (domínio espelhado em Rust) + `asbuildo-server` (servidor HTTP Axum/Tokio estático em produção na VPS). |
| **Apps Nativos Desktop & Mobile** | Rust (Tauri v2) + Kotlin (Android `compileSdk/targetSdk 36`, `minSdk 26`) | `tauri = "2"`, `@tauri-apps/cli ^2.12.6`, Gradle `9.6.1` | `rustc 1.93.1` + Kotlin Android SDK 36 | `src-tauri` (`.exe` Windows `x86_64` com WinRT BLE + `.apk` Android `arm64-v8a` com GATT BLE nativo, `PrintManager`, `FileProvider` e tela cheia imersiva). |
| **Automação, Empacotamento & Ferramentas** | Python 3 + PowerShell | Python `3.12` no CI (`ci.yml`) | Python `3.14.3`, PowerShell `pwsh` | `scripts/build-vps-package.py`, `scripts/proxy_to_vps.py`, `scripts/gen-guia-campo-pdf.py`, `tools/tuya-recon/*.py`, `scripts/build-android.ps1`, `scripts/build-windows.ps1`. |

### 1.2. Dependências Diretas, Transitivas Relevantes e Diferenciação Uso Real vs. Legado/Dev

1. **Workspace Rust de Produção (`Cargo.toml`, `Cargo.lock`)**:
   - `asbuildo-core`: `serde 1.0`, `serde_json 1.0`, `sha2 0.10`, `base64 0.22`, `chrono 0.4`, `regex 1.11`, `thiserror 1.0`, `uuid 1.10`. *(Zero dependências de rede ou banco — núcleo determinístico puro).*
   - `asbuildo-server`: `axum 0.7` (`json`), `tokio 1.40` (`full`), `mongodb 3.1` (driver oficial Rust com `ClientSession` ACID), `bson 2.13`, `reqwest 0.12` (`rustls-tls`, `json`, `stream`, `default-features = false` — zero OpenSSL dinâmico), `tower-http 0.6` (`trace`), `http-body-util 0.1`, `tracing 0.1`, `tracing-subscriber 0.3`.
2. **Workspace Nativo Tauri (`src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`)**:
   - `tauri 2`, `reqwest 0.12` (`cookies`, `json`, `rustls-tls`), `tokio 1.40`, `asbuildo-core`; no Windows: `windows 0.58` (`Devices_Bluetooth`, `GenericAttributeProfile`, `Advertisement`, `Storage_Streams`) e `rfd 0.15` (diálogos nativos de arquivo).
3. **Ecossistema Node.js (`package.json`, `package-lock.json`)**:
   - **Zero `dependencies` de runtime em produção** (o container `alpine:3.21` em produção não instala Node.js).
   - `devDependencies`: `@tauri-apps/cli ^2.12.6`, `@types/node 20.19.0`, `c8 10.1.3`, `eslint ^10.15.0`, `eslint-config-prettier ^10.1.8`, `heic-to 1.5.2` (também copiado como bundle vendorizado `assets/vendor/heic-to.js` sob `LGPL-3.0` para decodificação opcional de fotos `.heic`/`.heif` no cliente), `mongodb ^6.21.0` (usado por `scripts/dev-server.mjs`, `ensure-mongo.mjs`, `audit-mongo.mjs` e testes de integração), `playwright ^1.61.1`, `prettier ^3.9.6`, `typescript ^7.0.2`.
   - **Diferenciação Produção vs. Fallback Dev**: `scripts/dev-server.mjs` + `scripts/mongo-store.mjs` + `scripts/sync-store.mjs` constituem o servidor HTTP Node legado/auxiliar usado pelas suítes de teste rápido (`test/*.test.js`), enquanto `asbuildo-server` (Rust) é o binário exclusivo de produção e também validado em `test/rust-server-e2e.test.js` e `asbuildo-server/tests/*.rs`.

### 1.3. Persistência, Autenticação, Estado, Filas, Observabilidade e IA

- **Persistência Multi-Camada**:
  1. **Cliente Browser / PWA**: `window.localStorage` (`asbuildo_library`, `asbuildo_session_<id>`, tombstones e preferências `asbuildo_*`) + `IndexedDB` (`asbuildo_measurement_media_v1` para originais/croquis binários de fotos cotadas e bases ancestrais de sync 3-vias).
  2. **Cliente Nativo Tauri (Windows/Android)**: `NativeLocalStore` (`crates/asbuildo-core/src/local_store.rs`) gravando atomicamente `kv_store.json` (espelhando `localStorage` via fila FIFO em `tauriNativeBridge.js`), `measurement-assets/`, `sync-bases/` e `native_config.json` (URL do servidor + `sync_token` + credenciais BLE Tuya).
  3. **Servidor Primário (`MONGO_URI` configurada)**: **MongoDB Atlas** (`mongodb 3.1` Rust / `mongodb ^6.21.0` Node), database `asbuildo` (ou `asbuildo_*`), **DDL v7** com `$jsonSchema` (`validationLevel: moderate`, `validationAction: error`) em **9 coleções**: `projects`, `sessions`, `media`, `mediaChunks` (blocos de `4 MiB` até `12 MiB` raw / `16 MiB` envelope), `snapshots`, `catalog`, `sessionTombstones`, `sessionMutationGuards` (TTL 7 dias) e `measurementPhotoJobs`, operando sob transações ACID (`ReadConcern::snapshot`, `WriteConcern::majority`) e controle otimista `expectedServerRevision` (`409 VERSION_CONFLICT`).
  4. **Servidor Fallback Local (`MONGO_URI` ausente)**: `DiskStore` (`asbuildo-server/src/disk_store.rs`) em `.asbuildo-data/` com journal `session-commit-journal.json`. Quando `MONGO_URI` está presente, o servidor faz *fail-fast* no boot caso o Atlas esteja inacessível (prevenindo *split-brain*, exceto se `ASBUILDO_ALLOW_DISK_FALLBACK=1`).
- **Autenticação e Autorização (Modelo Pessoal / Equipe Privada sem Contas Multi-Tenant)**:
  - Isolamento de rede por socket (`peer_ip` loopback, LAN RFC 1918 opt-in via `ASBUILDO_ALLOW_LAN=1`, ou proxy local `Tailscale Serve` com `Tailscale-User-Login` e bloqueio estrito de `Tailscale-Funnel-Request`).
  - Cookie de sessão local `asbuildo_ai_session` (`HttpOnly; SameSite=Strict`, `Secure` sob HTTPS/Tailscale) gerenciado por `SessionTokenRing` (rotação 24h + janela de graça 8h).
  - Token compartilhado `ASBUILDO_SYNC_TOKEN` (`>= 16` caracteres, comparado em tempo constante via SHA-256) exigido em `X-Asbuildo-Sync-Token` ou `Authorization: Bearer` fora de loopback direto ou Tailscale Serve autenticado.
- **Processamento Assíncrono, Cache e Filas**:
  - `PhotoJobManager` (`asbuildo-server/src/services/photo_jobs.rs`): fila durável em disco + journal MongoDB (`measurementPhotoJobs`) para geração assíncrona de croquis técnicos via xAI Imagine, protegida por semáforos `ai_gate`, `media_upload_gate` e `media_download_gate`.
  - Cache em memória de manifestos OTA verificados por `(dev, ino, ctime, mtime, len)` + SHA-256 (`asbuildo-server/src/routes/ota.rs`).
  - Service Worker PWA (`sw.js` + `sw-precache.js`) com verificação criptográfica SHA-256 de todos os ativos na instalação e protocolo coordenado de lease multi-aba (`PREPARE_UPDATE` / `UPDATE_READY`).
- **Integrações com Inteligência Artificial (`xAI API`)**:
  - `XAI_MODEL=grok-4.7` (`/v1/responses` com `strict: true` `json_schema`): sugestão consultiva de escopo a partir de fotos amplas (`/api/ai/vision`, `/api/ai/sketch`, `/api/ai/pipeline` — nunca autoaplica módulos nem inventa milímetros) e síntese executiva em pt-BR de diagnósticos determinísticos (`/api/ai/diagnostics`).
  - `XAI_IMAGE_MODEL=grok-imagine-image-2.0` (`/v1/images/edits`): conversão opcional de foto cotada (após remoção de metadados EXIF/PNG `tEXt`) em croqui técnico sem escala metrológica.
- **Observabilidade**:
  - `tracing` + `tower_http::trace::TraceLayer` com correlação por `X-Request-Id`, endpoint assinado `GET /api/health` (`x-asbuildo-store-healthy`, `x-asbuildo-disk-fallback`), CLI `--health-check` no `HEALTHCHECK` do Docker e auditores `--audit-mongo` / `scripts/audit-mongo.mjs`.

---

## 2. Levantamento Documental e Divergências Detectadas

Foram inspecionados `README.md`, `AGENTS.md`, `CHANGELOG.md`, `nota_tecnica_deploy_vps.md`, `docs/README.md`, `docs/DOCUMENTACAO.md`, `docs/CONTRATOS-OPERACIONAIS.md`, `docs/HIERARQUIA-PROJETOS.md`, `docs/MODELO-DADOS-MONGODB.md`, `docs/D-S5-SYNC-LAN.md`, `docs/NT-ASB-VALIDACAO-001.md`, `docs/architecture.md`, `docs/runbook.md`, `docs/adr/0001..0004.md`, `docs/GUIA-DE-CAMPO.md` e os relatórios anteriores `docs/audit/2026-12-04.md` e `docs/audit/2026-12-07/*`.

**Divergências concretas entre documentação e implementação observadas no commit `142b4fc`:**
1. **Deriva de versão e contagens pós-`v2.3.0`**: Enquanto `package.json`, `Cargo.toml`, `src-tauri/tauri.conf.json` (`20300`), `README.md` e `docs/DOCUMENTACAO.md` (§64) foram atualizados para `v2.3.0` (`37` views em `js/ui/` após inclusão de `js/ui/icons.js`), os documentos normativos `docs/README.md`, `docs/CONTRATOS-OPERACIONAIS.md`, `docs/architecture.md` (que ainda declara `36 Views Puras`), `docs/runbook.md`, `docs/MODELO-DADOS-MONGODB.md` e `nota_tecnica_deploy_vps.md` permaneceram congelados em `v2.2.7` (`20207`).
2. **Orçamento de RAM do Container (`384m` vs `192m`)**: `docker-compose.yml:7` e `docs/architecture.md:27` configuram `mem_limit: 384m`, porém `docs/runbook.md:86` e `nota_tecnica_deploy_vps.md:33, 145` continuam instruindo a operação sob `mem_limit: 192m`.
3. **Contrato de `4 modos de tema` (`v2.3.0`) vs. `CONTRATOS-OPERACIONAIS.md` (linha 25)**: O commit `v2.3.0` e `test/breeze-ui-contracts-browser.test.js` anunciam 4 modos de tema (`Escuro`, `Claro`, `Modo Sol AAA`, `Sistema`), mas `fieldPrefs.js` mantém apenas 3 valores em `THEME_MODES` (`['system', 'light', 'dark']`) combinados a uma flag booleana `SUN_MODE_KEY` cuja transição `Modo Sol -> Claro` falha em desativar `SUN_MODE_KEY`.
4. **Contrato de isolamento de chaves BLE na WebView (`src-tauri/src/lib.rs:210` vs `280`)**: O comentário e contrato em `asbuildo_get_native_config` afirmam *"Nunca expõe syncToken nem local_key em texto plano no IPC da WebView"*, mas `asbuildo_ble_resolve_credentials` retorna `local_key` em texto plano via IPC e `tauriNativeBridge.js` grava-a em `window.localStorage`.

---

## 3. Compreensão Funcional, Entidades e Invariantes de Negócio

- **Problema Resolvido**: Guiar operadores leigos ou técnicos em obra na coleta dimensional *as-built* de alta confiabilidade (usando trena laser BLE Mileseey D9 Pro + trena manual de 5 m) para fabricação sob medida sem retrabalho de marcenaria, marmoraria, serralheria, gesso e cortinas/persianas.
- **Hierarquia de Entidades (Schema de Sessão v10 / Mongo DDL v7)**:
  - **Obra (`Work` / coleção Mongo `projects`)**: pasta do cliente/imóvel (`workId`/`workName`).
  - **Cômodo ou Coleta Geral (`Session` / coleção Mongo `sessions`)**: unidade espacial (`locationKind: 'room' | 'work'`), contendo fotos amplas (`1..5`), convenção geométrica (`datum`, condição de contrapiso/piso acabado, tipo de visita) e geometria compartilhada.
  - **Projeto de Coleta (`SurveyProject` em `session.surveyProjects`)**: trabalho com identidade e ciclo de vida próprios (`started` → `in_progress` → `completed`, além de `archived`), tipado em uma de **6 tipologias imutáveis**: `room` (`whole`, levantamento completo Pro de paredes/ângulos/aberturas), `wall` (parede avulsa Pro), `niche` (nicho/vão), `sink` (armário sob pia), `curtain` (cortina) e `blind` (persiana).
  - **Medida (`MeasureEntry` em `session.measures`)**: 3 leituras físicas (`reading1..3` em `mm`, grade canônica `0,1 mm`), estatísticas (`asBuiltMm` média ou mediana com outlier, `minMm`, `maxMm`, `spreadMm`), instrumento (`laser` tolerância `5 mm` / `tape` tolerância `15 mm`), status (`ok`, `recollect`, `na`, `unmeasured`, `later`), exceção auditada (`spreadAccepted` mantendo regra técnica `DG08` em `fail`) e conflitos de sync (`measureConflicts`).
  - **Zonas de Planejamento / Lista de Corte (`PlanningZone`)**, **Fotos Cotadas (`measurementPhotos` + `measurementPhotoAssets` + `photoDimensions` + `photoOverlays`)** e **Estado Documental por Projeto (`docRevisionState`: `draft` vs `frozen` / `APROVADA PARA FABRICAÇÃO` assinado por `fabricationApproval.contentSignature`)**.
- **Invariantes Críticos de Negócio**:
  1. **Unidade e Conservadorismo Geométrico**: Armazenamento interno sempre em `mm` (`multipleOf: 0.1`); vãos livres (`clearance`) adotam o **mínimo observado**, corpos/interferências (`obstacle_extent`) adotam o **máximo observado**, desvios (`plumb`) adotam a **maior magnitude com sinal**, e leituras reprovadas (`recollect`) ou em conflito (`measureConflicts`) **jamais** podem publicar valores adotados/seguros para corte.
  2. **Imutabilidade Pós-Aprovação Técnica (`frozen`)**: Qualquer mutação semântica nas medidas, referências, configurações dimensionais, escopo, paredes, inclinações ou zonas do projeto aprovado deve invalidar o congelamento, arquivar snapshot da revisão anterior, incrementar `surveyRevision` e impedir emissão de `APROVADA PARA FABRICAÇÃO` / `technically_verified: true`.
  3. **Integridade Offline-First & Sync ACID**: Persistência local precede atualização de UI; sync multi-dispositivo exige OCC (`expectedServerRevision`), merge 3-vias contra `syncBase` ancestral sem perda silenciosa e tombstones monotônicos.
  4. **IA Estritamente Consultiva e Privacidade**: Nenhum milímetro vem de visão computacional; envio à xAI exige consentimento explícito; arquivos/sync `"sem fotos"` nunca trafegam rasters; `"Limpar todos os dados locais"` não deixa resíduos ressuscitáveis.

---

## 4. Mapa Arquitetural, Fronteiras de Confiança e Superfícies de Ataque

```
[Trena BLE D9 Pro] <--(GATT 0x1910 / Tuya AES-128)--> [Clientes: PWA Browser | Tauri Windows .exe | Tauri Android .apk]
   (Fronteira BLE: quadros RF não confiáveis)              │  js/app/* (Shell, Controllers, Adapters, IPC/JNI Bridge)
                                                           │  js/ui/*  (37 Views HTML/SVG puras + Breeze Icons)
                                                           ▼  js/domain/* (104 Módulos Puros, DAG 0 ciclos runtime)
                                                           │
            HTTPS (:443 Tailscale Serve) / HTTP (:5173 Loopback ou LAN opt-in) + Cookie HttpOnly / SyncToken
   ================ FRONTEIRA DE REDE / BORDA DO SERVIDOR (Host Gate + CSRF + RateLimiter + Semáforos RAM) ================
                                                           ▼
                                       [asbuildo-server (Rust Axum · musl · 384m RAM)]
                                        ├── crates/asbuildo-core (Hidratação v10, Geometria, Mídia, OTA, Tuya)
                                        ├── routes/{sync, ai, ota, static_pwa}
                                        └── services/{photo_jobs, xai, tailscale, pwa_builder}
                                             │                                   │
                         TLS 1.3 + ACID Snapshot/Majority            TLS 1.3 + Strict JSON Schema + Sem EXIF
                                             ▼                                   ▼
                                  [MongoDB Atlas (DDL v7)]            [API Externa xAI (Grok 4.7 / Imagine 2.0)]
```

- **Pontos Únicos de Falha (SPOFs) e Operações Críticas**:
  1. Container `asbuildo-server` na VPS (`1 vCPU / 956 MiB RAM host / mem_limit: 384m` coexistindo com outros 2 serviços): qualquer materialização não paginada de Base64/BSON em RAM derruba sync, OTA e proxy IA simultaneamente.
  2. Portão metrológico e assinatura `computeFabricationContentSignature`: última barreira contra fabricação de peças com medidas alteradas ou interferências físicas não descontadas.
  3. Ponte híbrida WebView ↔ Tauri IPC (`withGlobalTauri: true`) ↔ Kotlin `@JavascriptInterface` (`__ASBUILDO_ANDROID__`): governa armazenamento nativo, câmera `FileProvider`, Bluetooth GATT, impressão A4 e auto-atualização OTA.
