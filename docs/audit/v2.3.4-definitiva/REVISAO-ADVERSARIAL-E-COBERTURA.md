# Revisão Adversarial, Matriz de Cobertura e Limitações (`v2.3.4`)

Este documento consolida a **Fase 1** (varredura exaustiva nos 6 eixos) e a **Fase 2** (revisão cética/adversarial independente com PoCs em Node, deduplicação por causa-raiz e recalibração de severidades) sobre `HEAD 409c7cb3fb653fcf8a37b000ca4b1f4b1272dd80`.

---

## 1. Matriz de Cobertura dos 6 Eixos (100% dos Subsistemas)

| Eixo | Subsistemas / Arquivos Auditados | Áreas Verificadas Sem Defeito | Achados / Refutações |
| :--- | :--- | :--- | :--- |
| **1. Metrologia, Geometria, Aprovação e Exports** | `38` arquivos (`js/domain/`: `validationEngine.js`, `documentState.js`, `surveyProjects.js`, `export.js`, `units.js`, `consensus.js`, `cutList.js`, `surveyZip.js`, `measureConflicts.js`, `measureAvailability.js`, `geometricIntelligence.js`, `plumb.js`, `audit.js`, `session*.js`, `planningZones.js`, `rigidBody.js`, `nicheReport.js`, `openingSquare.js`, `openingControl.js`, `designCompare.js`, `wallFrame.js`, `wallPosition.js`, `proSequence.js`, `spatialLayout.js`, `floorPlan*.js`, `proPlanView.js`, `proElevationView.js`, `sinkAssembly*.js`, `interventionChecklist.js`; `js/ui/reviewView.js`; `js/app/shell/{reviewUi,libraryUi,surveyProjectUi,guideHandlers}.js`; `crates/asbuildo-core/src/{session,measure_ids}.rs`) | Papéis geométricos JS (`geometricRoleForMeasureId`), `effectiveSafeMm` JS, quantização `0,1 mm`, `cutList` TXT/PDF (`ASB-04`, `ASB-05`), `surveyZip` (`ASB-2026-28`), `plumb`/`audit` (`ASB-06`, `ASB-2026-17`), DXF `ANSI_1252` (`ASB-2026-18`), isolamento de fotos e exportação de projetos arquivados (`ASB-09`, `ASB-10`, `ASB-11`), paridade `_sink_..._[xz]` e `level_*` em Rust. | `ASB-24-01`, `ASB-24-02`, `ASB-24-06`, `ASB-24-12` + `REF-24-04` |
| **2. Persistência, Offline-First, Sync ACID e Concorrência** | `js/domain/{session,sessionFile,sessionHistory,sessionLibrary,sessionSync,sessionMerge,sessionReconciliation,syncTombstones,measureConflicts,evidencePhotoMerge,photoDimensionMerge,storageQuota,surveyProjects,documentState,validationEngine,measureIds}.js`; `js/app/adapters/{storageAdapter,networkAdapter,measurementMediaAdapter,measurementPhotoTransfer,measurementPhotoExportAdapter,legacyMediaAdapter,tauriNativeBridge}.js`; `js/app/controllers/{libraryController,measurementPhotoController,privacyAiController}.js`; `js/app/shell/{domShell,libraryUi}.js`; `asbuildo-server/src/{db,mongo_docs,disk_store,main}.rs`; `asbuildo-server/src/routes/{mod,sync,ai}.rs`; `asbuildo-server/src/services/photo_jobs.rs`; `crates/asbuildo-core/src/{session,local_store,media,measure_ids,profiles}.rs`; `scripts/{mongo-store,mongo-documents,sync-store,measurement-assets,measurement-media-chunks,measurement-photo-jobs,ensure-mongo,audit-mongo}.mjs` | `SESSION_SCHEMA_VERSION = 10`; `applyDeletedMedia` em `wide`/`clarified`/`attachment`/`legacyWide`/`measurement*`; `409 VERSION_CONFLICT` (`?includePhoto=1` + `withSessionCookieRefresh`); `410 SESSION_DELETED` recuperável; `onStorageSync` preservando `stage`/`currentStepId`/`intakeDirtyFields`; atomicidade `DiskStore::put_session` (`.json` antes de `.meta`, `unlink` pós-journal); `DiskStore::ping_ready` sem lock de 16 MiB; `get_session_tx` filtro/projeção + `media_download_gate`; `MAX_SNAPSHOTS = 8` (local) / `32` (disco); `projects_room_sessionId`. | `ASB-24-03`, `ASB-24-04`, `ASB-24-06`, `ASB-24-07`, `ASB-24-10`, `ASB-24-11`, `ASB-24-30` + `REF-24-03` |
| **3. Segurança, Privacidade, Proxy IA e Cadeia OTA** | `asbuildo-server/src/{security,config,error,main}.rs`, `routes/{mod,ai,sync,static_pwa,ota}.rs`, `services/{xai,photo_jobs,tailscale}.rs`, `{db,mongo_docs,disk_store}.rs`; `scripts/{dev-server,measurement-photo-jobs}.mjs`; `crates/asbuildo-core/src/{ai,media,ota,tuya_ble,local_store,session}.rs`; `src-tauri/src/{lib,http_bridge}.rs`; `AndroidManifest.xml`, `AsbuildoAndroidBridge.kt`; `scripts/{build-windows,build-android}.ps1`, `.dockerignore`; `js/domain/{aiConfig,aiPrompts,aiScope,xaiClient,privacy,mediaPolicy,photo,technicalDiagnostics,photoManagement,sessionFile,surveyProjects,export}.js`; `js/app/{store,createAppContext,adapters/*,controllers/*,shell/*}.js`; `js/ui/reviewView.js` | Redação de segredos em `Debug`/`AppConfig` e IPC (`hasSyncToken`/`localKey`); `security_gate_middleware` (`Host` + `Origin`/`Sec-Fetch-*`); `/api/tuya-ble/credentials` loopback estrito; validação Tailscale (`>= 4` labels, `X-Forwarded-For` loopback/CGNAT, allowlists); `strip_image_metadata_checked` *fail-closed* no Rust; JSON Schema e `</` + Regra 5 em `xai.rs`/`xaiClient.js`; OTA RSA-4096 PKCS#1 v1.5 SHA-256 sem fallback + cache por identidade + `EphemeralKeySet`; `escapeHtml(wallLabel)` (`reviewView.js:1129`). | `ASB-24-08`, `ASB-24-09`, `ASB-24-10`, `ASB-24-20`, `ASB-24-21`, `ASB-24-22` |
| **4. Apps Nativos (Tauri v2 Windows/Android), BLE D9 Pro e PWA** | `src-tauri/src/{main,lib,http_bridge,ble_engine,winrt_ble}.rs`; `src-tauri/capabilities/default.json`; `src-tauri/tauri.conf.json`; `src-tauri/gen/android/app/{build.gradle.kts,proguard-rules.pro}`; `AndroidManifest.xml`, `file_paths.xml`, `colors.xml`, `themes.xml`, `MainActivity.kt`, `AsbuildoAndroidBridge.kt`, `RustWebChromeClient.kt`; `crates/asbuildo-core/src/*`; `js/domain/{tuyaBle,d9CommandProfile}.js`; `js/app/adapters/{tauriNativeBridge,laserAdapter,measurementMediaAdapter,legacyMediaAdapter,fileAdapter}.js`; `sw.js`, `sw-precache.js`, `js/app/shell/pwa.js`; `scripts/{build-pwa,stage-tauri-dist}.mjs`, `scripts/{build-android,build-windows}.ps1`, `start-asbuildo.bat`, `LICENSE`, `THIRD_PARTY_NOTICES.md` | Capabilities restritas (`core:default`), `enforce_report_window_csp`, `MAX_BRIDGE_RESPONSE_BYTES = 32 MiB`, `asbuildo_export_file` em `exports/`; BLE D9 Pro (`mark_paired`/`0x04`, descoberta MAC 3 níveis, `ReceiveTimeDp < 13B`, `seen_frames <= 4096`, retry GATT Android, `waitForMeasure` ouvindo desconexão); Android `allowBackup="false"`, `FileProvider` `<external-files-path>`, `<queries>` `IMAGE_CAPTURE`, `clearPrivateCaches`, insets/IME sem loop fullscreen, splash `#FF0F1419`; `sw.js` `scopePath`, `lazyIntegrity` SHA-256 `heic-to.js` + LGPL-3.0 §4, `pwa.js` `readinessLease` + `inert`, `nativeKvMemoryCache` pós-wipe (`ASB-26`). | `ASB-24-04`, `ASB-24-06`, `ASB-24-07`, `ASB-24-13`, `ASB-24-23`, `ASB-24-24` + `PEND-01..03` |
| **5. Fluxo de Campo, UI/UX, Acessibilidade e i18n** | `42` arquivos (`index.html`, `css/styles.css`, `js/themeBoot.js`, `js/app.js`, `js/app/controllers/*`, `js/app/shell/*`, `js/ui/*`, `js/domain/{i18n*,uiSystemText,surveyProjectI18n,textLimits,fieldPrefs}.js`, `js/app/adapters/fieldEffectsAdapter.js`) | Boot sem flash de 4 temas (`themeBoot.js`), saída de `Modo Sol` (`fieldPrefs.js:196`), contraste WCAG `Modo Sol` (`>= 5.17:1`) e Tema Claro (`REF-24-01`), `intakeDraftController`, `fieldConfirmGuard`, `guideMeasuresController` (rollback em falha), `captureUnsavedDomDrafts`/`restoreUnsavedDomDrafts`, `onRedoMeasureDom`/`onPositionReferenceChange` invalidando rascunho (`Complemento v2.3.4`), `302/302` `data-i18n` e `0` `aria-label` sem `data-i18n-attr`, foco em `.review-design-input`, modais `inert`/`Escape` e `toast.js` com geração. | `ASB-24-12`, `ASB-24-14`, `ASB-24-15`, `ASB-24-16`, `ASB-24-17`, `ASB-24-23`, `ASB-24-25` + `REF-24-01`, `REF-24-02`, `TalkBack físico` |
| **6. Arquitetura, Higiene, Testes, CI/CD, VPS e Docs** | `183` arquivos JS/SW via AST `espree` + Tarjan SCC; `eslint.config.js`, `jsconfig*.json`; `264` arquivos `test/*.test.js` + `test/python/*.py`; `.github/workflows/ci.yml`, `Dockerfile`, `docker-compose.yml`, `.dockerignore`, `package*.json`, `Cargo.toml`/`Cargo.lock`, `src-tauri/Cargo.*`, `scripts/*`, `start-asbuildo.bat`, `tools/tuya-recon/requirements.txt`, `LICENSE`, `THIRD_PARTY_NOTICES.md`, `docs/*`, `nota_tecnica_deploy_vps.md` | **0 ciclos ESM (SCCs)** em `183` arquivos (`0` violações `domain -> ui/app` ou `ui -> app`), `183/183` com `// @ts-check`, `fieldEffectsAdapter` instalado; `0` testes sem asserção ou tautológicos; LPT `run-tests.mjs` 100%; Actions pinadas por SHA 40 hex + `--locked` + job `android-kotlin` no CI; `Dockerfile` `HOST=127.0.0.1` + `USER asbuildo`; `build-vps-package.py` aborta em worktree suja + `build.rs` rastreia `asbuildo-core`/`.git/index`; `requirements.txt` pinado `==`; `.dockerignore` protege `tuya-recon`; `start-asbuildo.bat` valida `PORT`. | `ASB-24-05`, `ASB-24-18`, `ASB-24-19`, `ASB-24-26`, `ASB-24-27`, `ASB-24-28`, `ASB-24-29`, `ASB-24-31` |

---

## 2. Rastreabilidade Fase 1 (`35` Candidatos) → Fase 2 (`31` Achados + `4` Refutações)

- **`CAND-E1-01`** → **`ASB-24-01`** (`P1`, Reproduzido)
- **`CAND-E1-02` + `CAND-E2-03` (parte metrológica) + `CAND-E4-02`** → **`ASB-24-06`** (`P2`, recalibrado em `REF-24-04`)
- **`CAND-E1-03`** → **`ASB-24-02`** (`P1`, Reproduzido)
- **`CAND-E1-04`** → **`ASB-24-12`** (`P2`, Reproduzido)
- **`CAND-E2-01`** → **`ASB-24-03`** (`P1`, Reproduzido)
- **`CAND-E2-02` + `CAND-E4-03`** → **`ASB-24-04`** (`P1`, Reproduzido)
- **`CAND-E2-03` (parte projetos) + `CAND-E4-01`** → **`ASB-24-07`** (`P2` + subitem mitigado em `REF-24-03`)
- **`CAND-E2-04` + `CAND-E3-03`** → **`ASB-24-10`** (`P2`)
- **`CAND-E2-05`** → **`ASB-24-11`** (`P2`)
- **`CAND-E2-06`** → **`ASB-24-30`** (`P3`, Reproduzido)
- **`CAND-E3-01`** → **`ASB-24-08`** (`P2`)
- **`CAND-E3-02`** → **`ASB-24-09`** (`P2`)
- **`CAND-E3-04`** → **`ASB-24-20`** (`P3`, Reproduzido)
- **`CAND-E3-05`** → **`ASB-24-21`** (`P3`)
- **`CAND-E3-06`** → **`ASB-24-22`** (`P3`)
- **`CAND-E4-04`** → **`ASB-24-13`** (`P2`)
- **`CAND-E4-05`** → **`ASB-24-23`** (`P3`)
- **`CAND-E4-06`** → **`ASB-24-24`** (`P3`)
- **`CAND-E5-01`** → **`ASB-24-14`** (`P2`, Reproduzido + precisão em `REF-24-02`)
- **`CAND-E5-02`** → **`ASB-24-15`** (`P2`)
- **`CAND-E5-03`** → **`ASB-24-16`** (`P2`, Reproduzido)
- **`CAND-E5-04`** → **`ASB-24-17`** (`P2`, Reproduzido)
- **`CAND-E5-05`** → **`ASB-24-25`** (`P3`) + **`REF-24-01`** (subitem WCAG refutado)
- **`CAND-E6-01`** → **`ASB-24-05`** (`P1` de Pipeline CI/CD, Reproduzido)
- **`CAND-E6-02`** → **`ASB-24-18`** (`P2`)
- **`CAND-E6-03`** → **`ASB-24-19`** (`P2`, Reproduzido)
- **`CAND-E6-04`** → **`ASB-24-26`** (`P3`)
- **`CAND-E6-05`** → **`ASB-24-27`** (`P3` — ajustado ao estado pós-limpeza da Fase 3)
- **`CAND-E6-06`** → **`ASB-24-28`** (`P3`)
- **`CAND-E6-07`** → **`ASB-24-29`** (`P3`)
- **`CAND-E6-08`** → **`ASB-24-31`** (`P4`)

---

## 3. Hipóteses Refutadas e Recalibradas (`REF-24-01`..`REF-24-04`)

| ID | Candidato Original | Hipótese Testada | Veredito Adversarial e Prova (`arquivo:linha` / PoC) |
| :--- | :--- | :--- | :--- |
| **`REF-24-01`** | `CAND-E5-05` (subitem WCAG tema Claro) | Badges `in_progress` e `provenance` no tema `light` teriam contrastes `4.37:1` e `4.49:1` (`< 4.5:1`). | **REFUTADA.** Em `css/styles.css:2018, 2035, 8145, 8221`, `--warn` (`#8a5200`) sobre `color-mix(in srgb, #8a5200 16%/14%, #eef2f6)` dá no cálculo sRGB exato **`4.51:1`** (`in_progress`) e **`4.67:1`** (`provenance`) — ambos **`>= 4.5:1` (WCAG 2.1 AA)**. |
| **`REF-24-02`** | `CAND-E5-01` (subitem silêncio de erro) | Em falha de `persist()`, *"nenhuma mensagem de erro/backup é exibida"*. | **REFUTADA no shell DOM.** `api.persist()` (`js/app/shell/domShell.js:534-540`) dispara `banners.showStorageError(...)`, `refreshStorageQuotaBanners()` e `setSaveStatus('error')`. Mantido como defeito válido o **não-rollback do `store`** e a emissão de navegação/toast de sucesso (`ASB-24-14`). |
| **`REF-24-03`** | `CAND-E4-01` (subitem `list_survey_projects`) | `list_survey_projects` (`crates/asbuildo-core/src/session.rs:978`) exporia projetos focados com `status: "not_started"`. | **MITIGADA pós-hidratação.** `normalize_survey_projects` (`session.rs:899-908`) força `status = "started"` (ou superior) para todo projeto com `id != "whole"`. Mantidos os demais subitens de `ASB-24-07`. |
| **`REF-24-04`** | `CAND-E1-02` (severidade `P1`) | `effective_safe_mm` divergente em `session.rs:1876` teria impacto direto `P1` em produção. | **RECALIBRADA (`P1 -> P2` em `ASB-24-06`).** `effective_safe_mm` tem chamadores apenas em testes Rust (`session.rs`, `http_contracts.rs`), nunca em produção. Em produção roda apenas `hydrate_session` (`mongo_docs.rs:258`, `disk_store.rs:669`, `local_store.rs:395`), enquanto `effectiveSafeMm` JS governa UI e exports. |

*(Adicionalmente, as 17 refutações históricas `REF-01..05` e `REF-R2-01..12` permanecem válidas na `v2.3.4`.)*

---

## 4. Limitações de Hardware Físico, Ambiente e Cobertura Residual

1. **Equipamento físico ausente (`PEND-02` / `Hardware v2.3.3`):** Não havia smartphone Android físico via `adb`, trena física **Mileseey D9 Pro (BLE)** nem leitor de tela **TalkBack** / **impressora nativa física** disponíveis na estação durante a auditoria. Toda a lógica JNI/Kotlin/WinRT/Tuya foi verificada estaticamente e pelos testes unitários Rust/JS de protocolo.
2. **Certificado comercial externo (`PEND-01`):** A assinatura Authenticode EV/OV do instalador Windows (`.exe`) depende de certificado comercial/HSM externo (o canal OTA próprio já usa RSA-4096 `manifest_signature`).
3. **Minificação R8 Android (`PEND-03`):** `isMinifyEnabled = false` em `src-tauri/gen/android/app/build.gradle.kts:64` segue intencionalmente desabilitado aguardando smoke em aparelho físico BLE.
4. **Operação não-destrutiva & disciplina de CPU (`AGENTS.md` §2):** Nenhuma escrita foi executada em VPS de produção, API xAI ou MongoDB Atlas; a suíte Playwright E2E completa (`~265` testes / `~40 min`) é delegada ao CI conforme `AGENTS.md` §2; e `cargo-audit`/`cargo-deny` não estavam instalados no ambiente local.
