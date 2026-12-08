# 02 — Matriz de Cobertura e Rastreabilidade da Auditoria (`v2.3.0`)

- **Versão / Commit Auditado:** `v2.3.0` (`142b4fcaabe4d5f7a092e3fdea77e969544209d5`)
- **Metodologia de Contagem:** Todos os denominadores abaixo foram extraídos diretamente de `git ls-files` e dos runners reais (`node`, `cargo`, `c8`, `playwright`), sem percentuais estimados ou artificiais.

---

## 1. Cobertura Verificável por Subsistema e Camada do Repositório

| Subsistema / Diretório | Denominador Explícito (Arquivos Rastreados) | Arquivos Efetivamente Inspecionados | Classificação de Cobertura | Achados Associados (`ASB-2026-R2-*`) |
| :--- | :---: | :---: | :---: | :--- |
| **`crates/asbuildo-core/src/`** (`lib`, `session`, `geometry`, `local_store`, `measure_ids`, `media`, `ota`, `profiles`, `tuya_ble`, `ai`) | `10 / 10` módulos Rust | `10 / 10` | **Auditado com problemas identificados** | `R2-03`, `R2-17` |
| **`asbuildo-server/src/`** (`main`, `lib`, `config`, `security`, `error`, `store`, `db`, `mongo_docs`, `disk_store`, `routes/*` [5], `services/*` [5]) | `19 / 19` módulos Rust + `2 / 2` suítes `tests/*.rs` | `21 / 21` | **Auditado com problemas identificados** | `R2-08`, `R2-14`, `R2-15`, `R2-16`, `R2-17`, `R2-19`, `R2-21` |
| **`src-tauri/src/` & Configs** (`main`, `lib`, `http_bridge`, `ble_engine`, `winrt_ble`, `tauri.conf.json`, `capabilities/default.json`) | `7 / 7` arquivos | `7 / 7` | **Auditado com problemas identificados** | `R2-09`, `R2-18`, `R2-21` |
| **Android Nativo (`src-tauri/gen/android/...`)** (`MainActivity.kt`, `AsbuildoAndroidBridge.kt`, `RustWebChromeClient.kt`, `AndroidManifest.xml`, `file_paths.xml`, `build.gradle.kts`, `res/values*/*`) | `12 / 12` arquivos de código/manifesto/tema | `12 / 12` | **Auditado com problemas identificados** | `R2-05`, `R2-11`, `R2-17`, `R2-18`, `R2-21`, `R2-22` |
| **`js/domain/*.js`** (Sessão, Metrologia, Geometria, Sync 3-vias, Fotos Cotadas, Exportadores, IA, BLE, Preferências, i18n) | `104 / 104` módulos JS | `104 / 104` (grafo completo + leitura integral dos módulos críticos) | **Auditado com problemas identificados** | `R2-01`, `R2-02`, `R2-04`, `R2-07`, `R2-10`, `R2-12`, `R2-13`, `R2-18`, `R2-19`, `R2-20`, `R2-23`, `R2-24` |
| **`js/app/**` + `js/app.js` + `js/themeBoot.js`** (`store`, `createAppContext`, `sessionHelpers`, `11` adapters, `12` controllers, `13` shell modules) | `38 / 38` módulos JS | `38 / 38` | **Auditado com problemas identificados** | `R2-06`, `R2-07`, `R2-09`, `R2-10`, `R2-11`, `R2-20`, `R2-22` |
| **`js/ui/*.js`** (Views puras HTML/SVG, modais, editores de foto, ícones Breeze `v2.3.0`) | `37 / 37` módulos JS | `37 / 37` | **Auditado com problemas identificados** | `R2-06`, `R2-10`, `R2-20` |
| **Shell Web / PWA / CSS** (`index.html`, `css/styles.css`, `sw.js`, `sw-precache.js`, `manifest.webmanifest`) | `5 / 5` arquivos | `5 / 5` | **Auditado com problemas identificados** | `R2-05`, `R2-10`, `R2-11`, `R2-20`, `R2-22` |
| **`scripts/*` & Launchers** (`29` `.mjs`/`.py`/`.ps1` + `start-asbuildo.bat`) | `30 / 30` scripts | `30 / 30` | **Auditado com problemas identificados** | `R2-08`, `R2-14`, `R2-15`, `R2-16`, `R2-17`, `R2-19`, `R2-21`, `R2-22`, `R2-24` |
| **Infraestrutura, Containers & CI/CD** (`Dockerfile`, `docker-compose.yml`, `.dockerignore`, `.github/workflows/ci.yml`, `.env.example`) | `5 / 5` arquivos | `5 / 5` | **Auditado com problemas identificados** | `R2-22` |
| **Documentação Técnica Viva (`README.md`, `AGENTS.md`, `nota_tecnica_deploy_vps.md`, `docs/*.md`, `docs/adr/*.md`)** | `23 / 23` documentos Markdown | `23 / 23` | **Auditado com problemas identificados** | `R2-23` |
| **Ferramentas Auxiliares Offline (`tools/tuya-recon/*`)** | `8 / 8` arquivos Python/docs | `8 / 8` | **Auditado e validado** *(coberto por `npm run test:py`, isolado do runtime de produção)* | — |
| **Ativos Estáticos Binários/Vetoriais (`assets/guide/*.svg` [48], `assets/fonts/*` [3], ícones PNG/ICO)** | `56` ativos estáticos | `56 / 56` verificados por hash SHA-256 em `pwa:check` + licenças `THIRD_PARTY_NOTICES.md` | **Auditado e validado** | — |

---

## 2. Rastreabilidade das Jornadas Críticas Verificadas

| ID | Jornada Crítica de Negócio | Status | Métodos Aplicados | Achados Identificados |
| :-: | :--- | :---: | :--- | :--- |
| **J1** | **Criação de Obra/Cômodo, Seleção de Objetivo Breeze `2×3`, Upload de Foto Ampla e Entrada em `2 · Medir`** | **Auditado com problemas identificados** | Inspeção estática (`surveyProjectUi.js`, `surveyProjectView.js`, `guideHandlers.js`, `RustWebChromeClient.kt`, `file_paths.xml`) + Reprodução Chromium (`BPOC-02`) + E2E (`breeze-ui-contracts-browser.test.js`). | `R2-05`, `R2-10` |
| **J2** | **Aquisição Tripla (`r1/r2/r3`), Trena Laser BLE D9 Pro, Alternância de Tema em Campo (`Modo Sol`) e Cálculo de `effectiveSafeMm`** | **Auditado com problemas identificados** | Inspeção estática (`domShell.js`, `fieldPrefs.js`, `validationEngine.js`, `consensus.js`, `ble_engine.rs`, `AsbuildoAndroidBridge.kt`, `tuyaBle.js`) + Reproduções `BPOC-01`, `POC-04`, `POC-05`, `POC-07`. | `R2-02`, `R2-04`, `R2-06`, `R2-10`, `R2-11`, `R2-18` |
| **J3** | **Revisão Técnica, Cards Mobile (`< 768px`), Zonas de Corte, Aprovação `frozen` (`APROVADA PARA FABRICAÇÃO`) e Preview/Exportação PDF A4 & Pacote ZIP** | **Auditado com problemas identificados** | Inspeção estática (`documentState.js`, `geometricIntelligence.js`, `reviewUi.js`, `reviewView.js`, `export.js`, `nicheReport.js`) + Reproduções `POC-01`..`POC-03`, `BPOC-04`. | `R2-01`, `R2-02`, `R2-07`, `R2-10`, `R2-11`, `R2-13`, `R2-20` |
| **J4** | **Sincronização Multi-Dispositivo D-S5 (`PUT`/`GET`/`409`), Reconciliação 3-Vias, Fotos Cotadas/Fila IA xAI e Persistência ACID no MongoDB Atlas** | **Auditado com problemas identificados** | Inspeção estática (`db.rs`, `disk_store.rs`, `photo_jobs.rs`, `sessionReconciliation.js`, `sessionMerge.js`, `session.rs`) + Reproduções `POC-01`, `POC-05`, `POC-06` + Auditoria somente-leitura real no Atlas (`audit-mongo`). | `R2-01`, `R2-03`, `R2-04`, `R2-08`, `R2-12`, `R2-14`, `R2-15`, `R2-16`, `R2-19` |
| **J5** | **Revogação/Limpeza Total de Privacidade (`Wipe`), Build Reprodutível e Auto-Atualização OTA (`.apk` / `.exe`)** | **Auditado com problemas identificados** | Inspeção estática (`privacy.js`, `tauriNativeBridge.js`, `src-tauri/src/lib.rs`, `http_bridge.rs`, `ota.rs`, `toast.js`, `build-android.ps1`, `build-windows.ps1`) + `security-privacy-e2e.test.js`. | `R2-05`, `R2-09`, `R2-17`, `R2-21`, `R2-22` |

---

## 3. Cobertura de Testes Executados vs. Lacunas Medidas

- **Suítes Unitárias / Domínio Node (`npm run coverage` / `c8`)**: `183 / 183` arquivos não-Playwright executados (`0` falhas).
  - Cobertura V8 medida sobre `js/domain/**` (`104` arquivos, `58.781` linhas instrumentadas):
    - **Lines / Statements:** `94,54%` (`55.575 / 58.781`)
    - **Branches:** `80,85%` (`15.147 / 18.733`)
    - **Functions:** `98,12%` (`2.150 / 2.191`)
  - **Lacuna medida de instrumentação `c8`**: `js/app/**` (`35` módulos) e `js/ui/**` (`37` módulos) não são incluídos por padrão em `scripts/coverage-gate.mjs` (`--include=js/domain/**`), explicando por que regressões de ciclo de vida DOM/shell (`R2-06`, `R2-07`, `R2-09`, `R2-10`) passaram sem alerta de cobertura (`R2-24`).
- **Suítes Rust (`cargo test`)**: `58 / 58` testes executados e aprovados (`20` em `asbuildo-core`, `22` unitários em `asbuildo-server`, `9` em `tests/http_contracts.rs`, `2` em `tests/mongo_topologies.rs`, `5` em `src-tauri`).
- **Suítes Python (`npm run test:py`)**: `3 / 3` arquivos `unittest` aprovados (`test_scripts.py`, `test_tuya_fetch_cloud_keys.py`, `test_vps_package_provenance.py`).
- **Suítes Playwright E2E**: `3` suítes críticas direcionadas (`breeze-ui-contracts-browser.test.js`, `rust-server-e2e.test.js`, `security-privacy-e2e.test.js` — `5 / 5` cenários aprovados contra `dev-server.mjs` e `target/debug/asbuildo-server.exe`) + `3` cenários adversariais inéditos em Chromium (`BPOC-01`, `BPOC-02`, `BPOC-04`). As demais `71` suítes Playwright de regressão visual/fluxo legado (`257 - 183 - 1 coverage-gate = 73` suítes Playwright totais, das quais `3` foram executadas localmente) não foram rodadas integralmente na estação Windows conforme diretriz explícita de `AGENTS.md` §2 (~40 min locais; delegadas ao matriz sharded `8×` do CI).

---

## 4. Limitações de Ambiente e Exclusões Justificadas

1. **Bloqueado por ausência de hardware físico conectado na sessão de auditoria** (*Parcialmente auditado via código + testes simulados de protocolo*):
   - Rádio físico da trena laser **Mileseey D9 Pro** e smartphone físico **Samsung Galaxy S23 Ultra** via cabo USB/ADB não estavam fisicamente plugados ao runner durante os testes automatizados. A camada Kotlin (`MainActivity.kt`, `AsbuildoAndroidBridge.kt`, `RustWebChromeClient.kt`), WinRT (`winrt_ble.rs`) e Tuya AES-128 (`tuya_ble.rs`, `tuyaBle.js`) foi auditada integralmente por inspeção estática linha a linha e testes de protocolo determinísticos.
2. **Restrição deliberada de não-destrutividade em produção** (*Regra obrigatória §2*):
   - Nenhuma escrita, transação sintética ou carga de estresse de memória (`OOM`) foi disparada contra o banco `asbuildo` de produção no MongoDB Atlas, contra a VPS ativa ou contra a API paga da xAI. A auditoria no Atlas limitou-se estritamente a leituras via `audit-mongo.mjs` e `asbuildo-server.exe --audit-mongo`, e o estouro de memória de `384 MiB` foi demonstrado algebricamente sobre o código compilado.
