# Consolidação 100% Rastreável do Legado (`docs/audit/` → `v2.3.4`)

Este ledger audita **100%** dos itens registrados nas 4 auditorias anteriores (`2026-12-04.md`, `2026-12-07/`, `2026-12-07-v2.3.0/`, `REMEDIACAO-v2.3.3.md`), classificando cada um frente ao código vigente na `v2.3.4` (`409c7cb`) exclusivamente em um dos quatro destinos canônicos:
1. **`Encerrado e confirmado na v2.3.4`**
2. **`Migrado para ASB-24-XX`**
3. **`Regrediu -> ASB-24-XX`**
4. **`Mantido em Pendências Externas/Hardware`**

---

## 1. Resumo Quantitativo de Consolidação

| Fonte Legada | Total de Itens | Encerrado | Migrado (`ASB-24-*`) | Regrediu (`ASB-24-*`) | Externo/Hardware |
| :--- | :-: | :-: | :-: | :-: | :-: |
| `docs/audit/2026-12-04.md` (`AUDIT-01..22` + `PEND-01..03`) | **25** | 20 | 1 | 1 | 3 (`PEND-01`, `PEND-02`, `PEND-03` R8) |
| `docs/audit/2026-12-07/` (`ASB-2026-01..28`) | **28** | 17 | 9 | 2 | 0 *(cobertos em `PEND-01..03`)* |
| `docs/audit/2026-12-07-v2.3.0/` (`ASB-2026-R2-01..24`) | **24** | 15 | 8 | 1 | 0 *(limitações na Seção 4 de Cobertura)* |
| `docs/audit/REMEDIACAO-v2.3.3.md` (`ASB-01..30` + `Compl. v2.3.4` + `Hardware v2.3.3`) | **32** | 28 | 3 | 0 | 1 (`Hardware v2.3.3`) |
| **Total Consolidado** | **109** | **80** | **21** | **4** | **4** |

*(Nota: A soma reflete a classificação primária de cada uma das `109` linhas individuais; as 17 refutações históricas `REF-01..05` e `REF-R2-01..12` constam como linhas informativas extras encerradas nas Seções 3 e 4. Itens compostos como `AUDIT-17`, `AUDIT-22`, `PEND-03`, `ASB-2026-24` e `ASB-2026-28` têm todos os seus subcomponentes detalhados nas tabelas abaixo.)*

---

## 2. De `docs/audit/2026-12-04.md` (`v2.2.0` — `25` itens)

| ID Legado | Tema Original | Classificação Final na `v2.3.4` | Evidência / Destino |
| :--- | :--- | :--- | :--- |
| `AUDIT-01` | Reconciliação `409` sem `?includePhoto=1` | **Encerrado e confirmado na v2.3.4** | `js/app/adapters/networkAdapter.js:426-441`; `js/app/controllers/libraryController.js:1192-1231`. |
| `AUDIT-02` | Loop infinito de re-upload e sobrescrita `failed` em `resumePending` | **Encerrado e confirmado na v2.3.4** | `js/app/controllers/measurementPhotoController.js`; `js/app/shell/photoGalleries.js:50-55`. |
| `AUDIT-03` | DNS Rebinding (`Host`) e `Sec-Fetch-Mode: navigate` | **Encerrado e confirmado na v2.3.4** | `asbuildo-server/src/security.rs:190-335`; `routes/mod.rs`; `scripts/dev-server.mjs:1795-1801`. |
| `AUDIT-04` | Validação permissiva Tailscale (`Host`, `X-Forwarded-For`, allowlists) | **Encerrado e confirmado na v2.3.4** | `asbuildo-server/src/security.rs:170-187`; `asbuildo-server/src/config.rs`. |
| `AUDIT-05` | OOM em `MeasurementPhotoJobs` sob `mem_limit` | **Encerrado e confirmado na v2.3.4** | `docker-compose.yml:7` (`384m`); `photo_jobs.rs` (`256 MiB`); `routes/mod.rs` (`max_concurrent.min(1)`). |
| `AUDIT-06` | Deadlock `409` pós-restart e leak de `.result` | **Encerrado e confirmado na v2.3.4** | `asbuildo-server/src/services/photo_jobs.rs:344-565, 920-957`; `measurement-photo-jobs.mjs:555-580`. |
| `AUDIT-07` | Corrupção referencial `projects.rooms` (`rooms.id` vs `rooms.sessionId`) | **Encerrado e confirmado na v2.3.4** | `asbuildo-server/src/db.rs:641-648, 1951`; `scripts/mongo-store.mjs:452`; `ensure-mongo.mjs:354`. |
| `AUDIT-08` | Diagnóstico IA: consentimento, `loadSyncToken()`, anti-injection, Regra `(5)` | **Encerrado e confirmado na v2.3.4** | `js/app/shell/reviewUi.js:1622-1677`; `asbuildo-server/src/services/xai.rs:703-755`; `xaiClient.js:566-573`. |
| `AUDIT-09` | Android `allowBackup=false`, `syncToken` `camelCase`, `wipe_generation` | **Encerrado e confirmado na v2.3.4** | `AndroidManifest.xml:31-32`; `src-tauri/src/lib.rs:208`; `crates/asbuildo-core/src/local_store.rs`. |
| `AUDIT-10` | `wipeEpoch` em sync, `setup_photos`, contraste WCAG Modo Sol | **Encerrado e confirmado na v2.3.4** | `aiHandlers.js:625-655`; `guideView.js:169`; `css/styles.css:2054-2161, 8219-8280, 8537-8549`. |
| `AUDIT-11` | Evasão `RateLimiter` por cookie múltiplo, teto 2048 e rate-limit `/api/sync/*` | **Migrado para `ASB-24-09`** | Cookie/teto encerrados (`security.rs:480-496, 658-669`); `sync_unauth_discriminator` aceita headers proxy em loopback. |
| `AUDIT-12` | Remoção EXIF antes da xAI e bloqueio `syncExcluded` | **Encerrado e confirmado na v2.3.4** | `xai.rs:536`; `xaiClient.js:449`; `photoManagement.js:58-95`. |
| `AUDIT-13` | BSON `catalog`, projeção `put_session`, índices MongoDB | **Encerrado e confirmado na v2.3.4** | `profiles.rs:442-594`; `db.rs:641-705, 1055-1063`. |
| `AUDIT-14` | Colisão NTFS, `:` em `assetId`, snapshots leves em disco | **Encerrado e confirmado na v2.3.4** | `disk_store.rs:582, 1021`; `sync-store.mjs:417, 672`; `media.rs:1080-1093`. |
| `AUDIT-15` | Relatório CSP/capabilities Tauri, limite 32 MiB HTTP bridge, ProGuard | **Encerrado e confirmado na v2.3.4** | `src-tauri/capabilities/default.json`; `lib.rs:451`; `http_bridge.rs:26`; `proguard-rules.pro:23-25`. |
| `AUDIT-16` | `hashRouter`, `onStorageSync`, `blob:` leak, `toast` cross-session, `xaiClient` timeout | **Encerrado e confirmado na v2.3.4** | `hashRouter.js:244-291`; `domShell.js:1700-1713`; `photoGalleries.js:75-89`; `toast.js:20-59`. |
| `AUDIT-17` | Double-submit, `promptDialog`, `applyChromeI18n` em botões OTA e `.photo-lightbox-close` `< 44px` | **Regrediu -> `ASB-24-15`** *(e `.photo-lightbox-close` -> **`Migrado para ASB-24-25`**)* | Double-submit e `promptDialog` encerrados; `applyChromeI18n()` volta a sobrescrever `#native-runtime-badge`/`#btn-ota-install`/`#btn-native-fullscreen` (`ASB-24-15`) e `.photo-lightbox-close` segue `40px` (`ASB-24-25`). |
| `AUDIT-18` | Sanitização erros xAI, `IpAddr` SSRF, `.result` atômico, OTA `sha256` | **Encerrado e confirmado na v2.3.4** | `ai.rs:225-305`; `xai.rs`; `photo_jobs.rs`; `ota.rs`. |
| `AUDIT-19` | Pinagem GitHub Actions por SHA e filtro `event == "push"` | **Encerrado e confirmado na v2.3.4** | `.github/workflows/ci.yml` (`uses:` pinados a SHAs 40 hex; `.event == "push"` na linha 93). |
| `AUDIT-20` | Escopo `/api` do SW, handshake multi-aba `pwa.js`, `blob:` 60s, `.bat` | **Encerrado e confirmado na v2.3.4** | `sw.js:253-256`; `pwa.js:28, 180-226`; `fileAdapter.js:94, 137`. |
| `AUDIT-21` | `publish = false`, `LICENSE`, `CHANGELOG`, `architecture`, `runbook`, ADRs | **Encerrado e confirmado na v2.3.4** | `Cargo.toml` (`publish = false`); `LICENSE`; `CHANGELOG.md`; `docs/adr/0001..0004`. *(Drifts recentes em `ASB-24-26`.)* |
| `AUDIT-22` | Ciclos ESM, `@ts-check` gradual, R8 Android e EV/OV Windows | **Encerrado e confirmado na v2.3.4** *(ESM e `@ts-check`; subitens R8/EV-OV externos rastreados em `PEND-03`/`PEND-01`)* | `0` SCCs ESM e `183/183` `@ts-check`; R8 e EV/OV em `PEND-03`/`PEND-01`. |
| `PEND-01` | Assinatura Authenticode EV/OV para `asbuildo-windows-x64.exe` | **Mantido em Pendências Externas/Hardware** | Canal OTA já assinado com RSA-4096; EV/OV depende de certificado comercial externo. |
| `PEND-02` | Smoke físico em dispositivo Android via ADB + D9 Pro | **Mantido em Pendências Externas/Hardware** | Requer smartphone Android físico e laser D9 Pro conectados. |
| `PEND-03` | R8 (`isMinifyEnabled = true`) e `@ts-check` nos 65 arquivos restantes | **Mantido em Pendências Externas/Hardware** *(R8)* / **`Encerrado`** *(`@ts-check` 183/183)* / **Migrado para `ASB-24-28`** *(`jsconfig.check.json`)* | `183/183` arquivos usam `// @ts-check`; `jsconfig.check.json` ainda tem `"checkJs": false` (`ASB-24-28`); R8 aguarda validação física BLE (`build.gradle.kts:64`). |

---

## 3. De `docs/audit/2026-12-07/` (`v2.2.6` — `28` itens + `5` refutações)

| ID Legado | Tema Original | Classificação Final na `v2.3.4` | Evidência / Destino |
| :--- | :--- | :--- | :--- |
| `ASB-2026-01` | Violação `frozen` e *split-brain* `APROVADA PARA FABRICAÇÃO` | **Migrado para `ASB-24-02` e `ASB-24-17`** | Envelope, `setSessionSettings` e unificação PDF/TXT/JSON encerrados; restam `circulationParams` no merge (`ASB-24-02`) e bloqueio/confirmação na UI (`ASB-24-17`). |
| `ASB-2026-02` | Bypass de Tailscale/SyncToken via `asbuildo_ai_session` com `ALLOW_LAN=1` | **Encerrado e confirmado na v2.3.4** | `routes/ai.rs:37-71`; `dev-server.mjs:1808-1845`; `security.rs`. *(Higiene menor em `GET /` registrada em `ASB-24-22`.)* |
| `ASB-2026-03` | Exaustão de RAM (OOM `192m`) em `MeasurementPhotoJobs` / download / xAI | **Encerrado e confirmado na v2.3.4** | `docker-compose.yml:7` (`384m`), `media_upload_gate`, `media_download_gate`, stream `xai.rs` e `xaiClient.js`. |
| `ASB-2026-04` | Uso de `reading1` em `needsRecollect` e subestimação de `plumbLossMm` | **Encerrado e confirmado na v2.3.4** | `validationEngine.js:904-920`; `rigidBody.js:50-56`. |
| `ASB-2026-05` | Auto-sync em `409` sem `?includePhoto=1` | **Encerrado e confirmado na v2.3.4** | `networkAdapter.js:426-441, 463-465`. |
| `ASB-2026-06` | Ressurreição de medidas excluídas em `mergeStoredSessionMedia` | **Encerrado e confirmado na v2.3.4** | `crates/asbuildo-core/src/session.rs:514-516`; `js/domain/sessionFile.js:250-303`. |
| `ASB-2026-07` | Ressurreição pós-wipe em `NativeLocalStore` e JS (`prepareLegacyMedia`/sync) | **Migrado para `ASB-24-04`** | `NativeLocalStore` (`wipe_generation`) e IDB (`mediaWipeEpoch`) encerrados; corridas JS em `networkAdapter`, `libraryController` e `domShell` seguem abertas (`ASB-24-04`). |
| `ASB-2026-08` | Stored HTML injection via `wallLabel` em `renderWallPlumbPanelDom` | **Encerrado e confirmado na v2.3.4** | `js/ui/reviewView.js:1129` (`escapeHtml(wallLabel)`). |
| `ASB-2026-09` | Exfiltração de `ASBUILDO_SYNC_TOKEN` ao trocar `serverUrl` nativo | **Encerrado e confirmado na v2.3.4** | `src-tauri/src/lib.rs:205-272`; `http_bridge.rs:1125` (`probe_unauthenticated_server_health`). |
| `ASB-2026-10` | Canal OTA Windows `.exe` sem assinatura assimétrica | **Encerrado e confirmado na v2.3.4** | `build-windows.ps1:50-92` + `ota.rs` (RSA-4096 `manifest_signature`). *(EV/OV externo em `PEND-01`.)* |
| `ASB-2026-11` | Segurança e robustez BLE D9 Pro (`0x04` pós-pair, MAC tier 3) | **Encerrado e confirmado na v2.3.4** | `tuya_ble.rs` (`mark_paired`); `winrt_ble.rs`; `tauriNativeBridge.js:1090-1105`; `AsbuildoAndroidBridge.kt`. |
| `ASB-2026-12` | Fila `MeasurementPhotoJobs` (`/ack`, retenção disco, cota, sweep) | **Migrado para `ASB-24-10`** | `/ack` servidor e cota Rust encerrados; cliente não chama `/ack`, `ready_deadlines` é removido antes do sweep e Node não aplica cota `256 MiB`. |
| `ASB-2026-13` | `split_session_for_mongo` descartando `generation`/`resultHash` | **Encerrado e confirmado na v2.3.4** | `mongo_docs.rs:178-193`; `mongo-documents.mjs:165-171`; `db.rs:1066-1097`. |
| `ASB-2026-14` | Órfãos `measurementOriginal`/`Imagine` sob `merge` + `E11000` | **Migrado para `ASB-24-03`** | Corrigido no Rust (`db.rs`/`disk_store.rs`), **ainda aberto nos espelhos Node** (`mongo-store.mjs`/`sync-store.mjs`). |
| `ASB-2026-15` | `reconcileSessionRevision` descartando `ceilingPanels`/`proSequence` | **Encerrado e confirmado na v2.3.4** | `sessionReconciliation.js:116-195`; `evidencePhotoMerge.js:112`; `libraryController.js:1233-1244`. |
| `ASB-2026-16` | Ping-pong `entry.safeMm` Rust vs JS e `effectiveSafeMm` | **Migrado para `ASB-24-06`** | JS encerrado (`sessionMeasures.js`, `guideHandlers.js`); `crates/asbuildo-core/src/session.rs` ainda grava `safeMm` em `needsRecollect` sem `spreadAccepted`. |
| `ASB-2026-17` | Inversão de `geometricRole` e subestimação de `mm/m` em prumo/rodapé | **Encerrado e confirmado na v2.3.4** | `validationEngine.js:169-250`; `wallPosition.js`; `audit.js:1060-1155`; `plumb.js:45-135`. |
| `ASB-2026-18` | Mojibake UTF-8 no exportador DXF R12 (`ANSI_1252`) | **Encerrado e confirmado na v2.3.4** | `export.js:2487-2543` (`encodeAnsi1252Bytes`); `reviewUi.js:595`. |
| `ASB-2026-19` | Divergências de hidratação e biblioteca Rust vs JS | **Migrado para `ASB-24-07`** | `locationKind`/`archived`/`serverRevision` encerrados; `normalize_survey_projects` em `session.rs` mantém drift. |
| `ASB-2026-20` | `build-vps-package.py` em worktree suja e `build.rs` sem `asbuildo-core` | **Encerrado e confirmado na v2.3.4** | `build-vps-package.py:101-118`; `asbuildo-server/build.rs:9-13`. |
| `ASB-2026-21` | Redistribuição LGPL-3.0 `heic-to.js` e download eager 3 MB | **Encerrado e confirmado na v2.3.4** | `LICENSE`; `THIRD_PARTY_NOTICES.md`; `sw.js:24-27, 76-97`; `build-pwa.mjs:121-158`. |
| `ASB-2026-22` | Endurecimento em profundidade (IA, rede, rate-limit, parser EXIF) | **Migrado para `ASB-24-20`** | SSRF, `</`, schema, Funnel e Rust `media.rs` encerrados; parser JS em `photo.js` continua *fail-open* em imagens truncadas. |
| `ASB-2026-23` | `clearanceMm` em `cutList`, `analyzeFlatnessGrid`, CCW, CSV `#`, `normalizeDesignMm` | **Encerrado e confirmado na v2.3.4** | `cutList.js:225-279`; `openingControl.js`; `wallFrame.js:50-75`; `export.js:1174-1186`; `designCompare.js:21-35`. |
| `ASB-2026-24` | `Dockerfile` `HOST`, `roomCount >200`, `snapshots`, `ping_ready`, Kotlin CI, `npm audit` | **Regrediu -> `ASB-24-05`** *(para `npm audit`; demais subitens **Encerrados**)* | `Dockerfile:54,72`, `db.rs:1410`, `disk_store.rs:941`, `.bat:44`, `ci.yml:495-532` encerrados; `npm audit` volta a falhar por `mongodb`/`semver` em `devDependencies`. |
| `ASB-2026-25` | Ciclos ESM `js/domain`, `fieldPrefs`, `photoAnnotator`, `c8`, `pack-audit-bundle` | **Migrado para `ASB-24-19`, `ASB-24-28` e `ASB-24-29`** | `0` SCCs ESM e `fieldEffectsAdapter` encerrados; `pack-audit-bundle.mjs` (`ASB-24-19`), `testGlobals`/`fieldPrefs` (`ASB-24-28`) e `photoAnnotator.js` (`ASB-24-29`) pendentes. |
| `ASB-2026-26` | `asbuildo_export_file`, CSP relatório Tauri, `ReceiveTimeDp < 13B`, `waitForMeasure` | **Encerrado e confirmado na v2.3.4** | `src-tauri/src/lib.rs:451,463`; `ble_engine.rs:574-575`; `laserAdapter.js:830`. |
| `ASB-2026-27` | Divergências documentais em `MODELO-DADOS-MONGODB`, `D-S5`, `architecture` | **Migrado para `ASB-24-26`** | `D-S5` e `architecture` corrigidos; `MODELO-DADOS-MONGODB.md:88` e versões pós-v2.3.2 divergem (`ASB-24-26`). |
| `ASB-2026-28` | `surveyZip`, `unlink`, `Cargo.lock`, `requirements.txt`, `.dockerignore`, `SessionTokenRing`, `snapshots_savedAt` | **Regrediu -> `ASB-24-08`** *(`SessionTokenRing`)* / **Migrado para `ASB-24-11` e `ASB-24-31`** *(`snapshots_savedAt` e `Cargo.lock`)* | `surveyZip.js`, `requirements.txt`, `.dockerignore` e `sync-store.mjs` (`putSession`/`deleteSession`) **Encerrados**; `SessionTokenRing` regrediu (`ASB-24-08`), `snapshots_savedAt` (`ASB-24-11`) e `Cargo.lock` (`ASB-24-31`) abertos. |
| `REF-01..05` | `multipleOf: 0.1` Atlas, timing-safe, `http_bridge` redirect, OTA Android, `tuya-recon`/DXF/XSS | **Encerrado e confirmado na v2.3.4** | Permanecem válidos e confirmados sem regressão. |

---

## 4. De `docs/audit/2026-12-07-v2.3.0/` (`v2.3.0` — `24` itens + `12` refutações)

| ID Legado | Tema Original | Classificação Final na `v2.3.4` | Evidência / Destino |
| :--- | :--- | :--- | :--- |
| `ASB-2026-R2-01` | Invalidação de `frozen`, `planningZones` focadas em `fab1_*`, `technically_verified` | **Migrado para `ASB-24-02`** | Zonas focadas e `technically_verified` corrigidos (`documentState.js:647-749`, `export.js:1941-1946`); `circulationParams` ausente em `computeFabricationContentSignature` (`ASB-24-02`). |
| `ASB-2026-R2-02` | `washer_N_*`, vazamento `safe_mm` em `recollect` e salto rodapé | **Encerrado e confirmado na v2.3.4** *(no JS; drift Rust em `ASB-24-06`)* | `validationEngine.js:419-424`; `geometricIntelligence.js:1597-1602`. |
| `ASB-2026-R2-03` | Hidratação Rust (`_sink_..._[xz]`, `level_*`, `proo_sink_*`, `effective_safe_mm`) | **Migrado para `ASB-24-06`** | `_sink_..._[xz]`, `level_*` e `proo_sink_*` corrigidos; `effective_safe_mm`, `hydrate_session` e `is_obstacle_extent_measure_id` mantêm drift. |
| `ASB-2026-R2-04` | Crash 3-vias com `:`, precisão `0,1 mm`, outliers `0,24 mm` | **Encerrado e confirmado na v2.3.4** | `measurementPhotos.js:276`; `consensus.js:103,165-177`; `units.js:337-340`. |
| `ASB-2026-R2-05` | Câmera Android (`FileProvider`, `<queries>`, limpeza `DIRECTORY_PICTURES`) | **Encerrado e confirmado na v2.3.4** | `file_paths.xml`; `AndroidManifest.xml:26`; `AsbuildoAndroidBridge.kt:957-963`; `MainActivity.kt:76,383`. |
| `ASB-2026-R2-06` | Perda de leituras/rascunhos ao alternar tema | **Encerrado e confirmado na v2.3.4** | `domShell.js:938-1051` (`captureUnsavedDomDrafts`/`restoreUnsavedDomDrafts`). |
| `ASB-2026-R2-07` | Vazamento de fotos de projetos irmãos/excluídos no PDF A4 | **Encerrado e confirmado na v2.3.4** | `surveyProjects.js:1301-1365`; `reviewUi.js:893-915`; `export.js:3301-3317`. |
| `ASB-2026-R2-08` | OOM em `GET ?includePhoto=1` sob `384m` | **Encerrado e confirmado na v2.3.4** | `db.rs:1299-1340`; `mongo-store.mjs:193-216`; `routes/sync.rs` (`media_download_gate`). |
| `ASB-2026-R2-09` | Ressurreição pós-wipe / troca de cômodo em callbacks assíncronos e `localKey` | **Migrado para `ASB-24-21`** | `localKey`, `toast.js`, `surveyProjectUi.js` e `privacyAiController.js` encerrados; `synthesize-ai-diagnostics` (`reviewUi.js:1619-1680`) sem guarda de época (`ASB-24-21`). |
| `ASB-2026-R2-10` | 5 regressões UI Breeze (`Modo sol`, Escopo, Preview A4, foco, `clearances`) | **Encerrado e confirmado na v2.3.4** | `fieldPrefs.js:196`; `surveyProjectUi.js:116-148`; `export.js:3533`; `reviewView.js:750-798`; `reviewUi.js:720-745`. |
| `ASB-2026-R2-11` | Safe-area / IME Android e loop `resize -> enforceFullscreen()` | **Encerrado e confirmado na v2.3.4** | `MainActivity.kt:398-445`; `tauriNativeBridge.js:343-345`; `css/styles.css`. |
| `ASB-2026-R2-12` | Calibração overlay `0,1 mm`, zonas ao excluir `whole`, `measureConflicts` órfãos | **Encerrado e confirmado na v2.3.4** | `photoOverlay.js`; `surveyProjects.js`; `proSequence.js`; `spatialLayout.js`. |
| `ASB-2026-R2-13` | Divergências DXF/CAD TXT/JSON/Pack/Niche Report e prumo em zonas | **Encerrado e confirmado na v2.3.4** | `export.js:1363,1391,1673,2063,3172`; `nicheReport.js`; `rigidBody.js`; `planningZones.js`. |
| `ASB-2026-R2-14` | `committed` com arquivo ausente e unlink pré-journal em `DiskStore` | **Encerrado e confirmado na v2.3.4** | `disk_store.rs:371-393,790-810`; `sync-store.mjs:159-175,535-549`. |
| `ASB-2026-R2-15` | Curto-circuito `1 >= 1` em `PhotoJobManager` e `.js` vs `.mjs` | **Encerrado e confirmado na v2.3.4** | `photo_jobs.rs:1278`; `measurement-photo-jobs.mjs:690`. |
| `ASB-2026-R2-16` | Materialização em `--audit-mongo`, lacunas Rust, `totalRoomCount`, tombstones | **Migrado para `ASB-24-11`** | `db.rs` usa stream em `media` e `totalRoomCount` zera, mas `audit-mongo.mjs` materializa RAM, `db.rs` omite 7 checagens e tombstones não têm teto. |
| `ASB-2026-R2-17` | `apk-info.json` assinado, `ota.rs` sem fallback, `EphemeralKeySet` | **Encerrado e confirmado na v2.3.4** | `build-android.ps1:352-360`; `build-windows.ps1:50-58`; `ota.rs:91-201`; `AsbuildoAndroidBridge.kt:719-733`. |
| `ASB-2026-R2-18` | Concorrência BLE `connect_lock` + `expected_epoch`, `seen_frames`, retry GATT | **Encerrado e confirmado na v2.3.4** | `ble_engine.rs:160,269,593-597,666,971`; `AsbuildoAndroidBridge.kt:565,612-625`. *(Corrida BLE vs wipe nova em `ASB-24-13`.)* |
| `ASB-2026-R2-19` | `</` e timeout `xaiClient`, schema `dev-server`, `RateLimiter`, `SessionTokenRing` | **Regrediu -> `ASB-24-08`** | `xaiClient`, `dev-server` e `RateLimiter` encerrados; `SessionTokenRing` (`security.rs:437-477`) perdeu a janela de graça de `previous`. |
| `ASB-2026-R2-20` | Acessibilidade, `#photo-lightbox`, `.sr-only`, `#btn-backup-download`, `en-US` | **Migrado para `ASB-24-16`** | Acessibilidade modal e botões encerrados; lacunas `en-US` em `index.html`, `helpView.js` e views permanecem. |
| `ASB-2026-R2-21` | `enforce_report_window_csp`, cookie jar pós-wipe, `has_proxy_forwarding_headers` | **Encerrado e confirmado na v2.3.4** | `lib.rs:140,260,423-457`; `AsbuildoAndroidBridge.kt:943-951`; `security.rs:180-187`. |
| `ASB-2026-R2-22` | `docker-compose.yml` `.env`, `%PORT%` `.bat`, `--locked` CI, splash Android | **Migrado para `ASB-24-18`** | `.bat`, `--locked` e splash `#FF0F1419` encerrados; `docker-compose.yml:10-16` ainda sobrepõe `.env`. |
| `ASB-2026-R2-23` | Deriva documental pós-v2.3.0 e `RangeError` em `resolveMeasureConflict` | **Migrado para `ASB-24-26`** | `resolveMeasureConflict` (`measureConflicts.js:141-148`) encerrado; deriva documental pós-v2.3.2 em `ASB-24-26`. |
| `ASB-2026-R2-24` | Cobertura `c8` em `js/app`/`js/ui` e reconciliação granular de config | **Migrado para `ASB-24-30` e `ASB-24-31`** | `settings`/`datum`/`workCondition` encerrados; `surveyScope` fora de `GRANULAR_OBJECT_KEYS` (`ASB-24-30`) e `c8` padrão só em `js/domain` (`ASB-24-31`). |
| `REF-R2-01..12` | 12 hipóteses refutadas na auditoria v2.3.0 | **Encerrado e confirmado na v2.3.4** | Mitigações mantidas íntegras na `v2.3.4`. |

---

## 5. De `docs/audit/REMEDIACAO-v2.3.3.md` (`v2.3.3` + `Complemento v2.3.4` — `32` itens)

| ID Legado | Tema Original | Classificação Final na `v2.3.4` | Evidência / Destino |
| :--- | :--- | :--- | :--- |
| `ASB-01` | Assinatura fabricação inclui zonas e geometria compartilhada | **Migrado para `ASB-24-02`** | Zonas e geometria compartilhada presentes (`documentState.js:647-749`); `circulationParams` omitido em `computeFabricationContentSignature`. |
| `ASB-02` | Documentos indicam aprovação limitada ao envelope e responsável | **Encerrado e confirmado na v2.3.4** | `geometricIntelligence.js:2140-2320`; `export.js:2580-2620`; `cutList.js:390-420`. |
| `ASB-03` | Aprovação grava evidência e avaliação no snapshot da revisão | **Encerrado e confirmado na v2.3.4** | `geometricIntelligence.js:2300-2335`; `documentState.js:380-460`. |
| `ASB-04` | Lista de corte usa precisão canônica em `mm`/`cm`/`m` | **Encerrado e confirmado na v2.3.4** | `cutList.js:350-480`; `test/audit-v233-domain.test.js:126-137`. |
| `ASB-05` | TXT e PDF aplicam mesma política de folgas à lista de corte | **Encerrado e confirmado na v2.3.4** | `export.js:2650-2690, 3240-3270`; `test/audit-v233-domain.test.js:138-145`. |
| `ASB-06` | Prumo de projeto focado usa altura medida + sentido | **Encerrado e confirmado na v2.3.4** | `plumb.js:45-95`; `planningZones.js:765-810`; `audit.js:1100-1150`. |
| `ASB-07` | Recoleta omite referência segura sem exceção registrada | **Migrado para `ASB-24-06`** | JS (`validationEngine.js:419`) encerrado; `crates/asbuildo-core/src/session.rs:1214-1234, 1912-1917` omite checagem de `spreadAccepted`. |
| `ASB-08` | Painel técnico de pendências consulta etapas aplicáveis | **Encerrado e confirmado na v2.3.4** | `measureField.js`; `reviewView.js:230-310`; `export.js:420-465`. |
| `ASB-09` | Exportação de projeto arquivado consulta escopo do selecionado | **Encerrado e confirmado na v2.3.4** | `libraryUi.js:560-574, 1040-1058` (`scopeSessionToProjectForExport`). |
| `ASB-10` | CAD JSON publica apenas conflitos do escopo exportado | **Encerrado e confirmado na v2.3.4** | `export.js:1828-1834`. *(Vazamento irmão em `quantities_confirmed` registrado em `ASB-24-01`.)* |
| `ASB-11` | Situação publicada usa estado vigente e data histórica | **Encerrado e confirmado na v2.3.4** | `surveyProjects.js:905-935, 1950-2020`; `export.js:1836-1842`. |
| `ASB-12` | Base pós-conflito e recuperação local em `410` | **Encerrado e confirmado na v2.3.4** | `networkAdapter.js:552-555`; `libraryController.js:919-975, 1192-1228`. |
| `ASB-13` | Substituição pós-conciliação grava obra no corpo e índice | **Encerrado e confirmado na v2.3.4** | `networkAdapter.js:478-519`; `libraryController.js:1192-1215`. |
| `ASB-14` | Merge filtra observações pré-`wholeResetAt` individualmente | **Encerrado e confirmado na v2.3.4** | `sessionReconciliation.js`; `sessionMerge.js`. |
| `ASB-15` | Movimentação com variantes pendentes bloqueada até resolução | **Encerrado e confirmado na v2.3.4** | `surveyProjects.js:1623-1790`; `libraryController.js:2031-2043`. |
| `ASB-16` | Movimentação exige originais disponíveis e verificados | **Encerrado e confirmado na v2.3.4** | `libraryController.js:2045-2069`; `measurementPhotoTransfer.js:294-335`. |
| `ASB-17` | Duplicação atribui novas IDs, copia bytes e confirma pós-gravação | **Encerrado e confirmado na v2.3.4** | `surveyProjects.js:1441-1515`; `libraryUi.js:881-960`. |
| `ASB-18` | Merge aplica `surveyProjectRemovedIds` às novas fotos cotadas | **Encerrado e confirmado na v2.3.4** | `surveyProjects.js:371-395`; `sessionReconciliation.js`. |
| `ASB-19` | Retenção 24h de uploads temporários (`addedAt`) no servidor | **Migrado para `ASB-24-10`** | Implementado no MongoDB (`db.rs:2482-2514`, `mongo-store.mjs:698-715`), mas ausente em disco (`DiskStore` e `sync-store.mjs`). |
| `ASB-20` | Backup parcial permite ausências declaradas validando presentes | **Encerrado e confirmado na v2.3.4** | `measurementPhotoExportAdapter.js:1-188`. |
| `ASB-21` | Marcadores de exclusão de snapshot preservam autoridade e corpo Mongo | **Encerrado e confirmado na v2.3.4** | `sessionHistory.js`; `db.rs:2253-2315`; `mongo-store.mjs:629-656`. |
| `ASB-22` | Cancelamento do diálogo IA aborta diagnóstico e informa dados | **Encerrado e confirmado na v2.3.4** | `reviewUi.js:1622-1641`. |
| `ASB-23` | Aplicar sugestão mantém croqui; filtro cobre cópias legadas | **Encerrado e confirmado na v2.3.4** | `photoManagement.js:78-95`. |
| `ASB-24` | Pipeline associa resultado aos IDs submetidos respeitando exclusão | **Encerrado e confirmado na v2.3.4** | `privacyAiController.js:358-371`. |
| `ASB-25` | Falha ao persistir croquis impede sucesso e reverte memória | **Encerrado e confirmado na v2.3.4** | `privacyAiController.js:372-379`. |
| `ASB-26` | Limpeza ponte Tauri esvazia `nativeKvMemoryCache` sem espaço WebView | **Encerrado e confirmado na v2.3.4** | `tauriNativeBridge.js:265-317, 445-473`; `lib.rs:132`; `test/audit-v233-native.test.js`. |
| `ASB-27` | Seleção de idioma atualiza sessão antes de repintar Ajustes | **Encerrado e confirmado na v2.3.4** | `domShell.js:1866-1884`. |
| `ASB-28` | Leituras em edição usam rascunho local sem alterar confirmada | **Encerrado e confirmado na v2.3.4** | `guideHandlers.js:2179-2258`. |
| `ASB-29` | Invalidação de síntese IA desatualizada pós-assinatura | **Encerrado e confirmado na v2.3.4** | `technicalDiagnostics.js:704-720`. |
| `ASB-30` | Servidor Rust valida assinaturas dos manifestos APK e EXE | **Encerrado e confirmado na v2.3.4** | `asbuildo-server/src/routes/ota.rs:146-152`. |
| `Compl. v2.3.4` | Rascunho invalidado em `Refazer`/referência, vínculo revisão, ZIP/envelope | **Encerrado e confirmado na v2.3.4** | `guideHandlers.js:336, 343, 2141, 2179-2258`; `export.js`; `surveyZip.js`. |
| `Hardware v2.3.3` | Execução física com D9 Pro, `TalkBack` e impressão nativa | **Mantido em Pendências Externas/Hardware** | Exige equipamento físico correspondente (alinhado com `PEND-02`). |
