# Plano de Remediação Priorizado (`v2.3.4` → próxima release)

Organizado em 4 ondas por **risco × esforço**, respeitando integralmente a ordem sequencial de gates e regras de build em `AGENTS.md`.

---

## Onda 0 — Correções Críticas de Dados, Privacidade, Exportação e CI (`P1`)

| Ordem | Achado | Escopo / Arquivos Alvo | Esforço | Dependências de Build / Schema / Gates |
| :-: | :--- | :--- | :-: | :--- |
| 1 | **`ASB-24-01`** | `js/domain/validationEngine.js:1265-1370, 1986-2004` (`reportedQuantities` e `existingSemanticSections` filtrarem `session.measures` por escopo ativo) | Baixo | Sem mudança de schema/DDL; exige **`npm run pwa:build`** (módulo JS servido ao PWA/Tauri) + `npm run check:fast` + `npm run test:unit` + `npm run coverage` (altera `js/domain/`). |
| 2 | **`ASB-24-02`** | `js/domain/documentState.js:750-766` (incluir `circulationParams` em `computeFabricationContentSignature`) | Baixo | Sem mudança de schema/DDL (mantém prefixo `fab1_`, podendo reabrir aprovações antigas cujo `circulationParams` difira); exige **`npm run pwa:build`** + `npm run coverage` + `npm run test:unit`. |
| 3 | **`ASB-24-03`** | `scripts/mongo-store.mjs:348, 406-412, 679-684` e `scripts/sync-store.mjs:490, 539-549` (aplicar `applyDeletedMedia` antes/depois de `mergeMeasurementPhotoState` e buscar `{ sessionId, assetId }` em `putMeasurementAsset`) | Baixo | Sem mudança de schema/DDL nem `pwa:build`; validar com `npm run check:fast` e `npm run test:unit` (`test/sync-store.test.js`, `test/mongo-store.test.js`). |
| 4 | **`ASB-24-04`** | `js/app/adapters/networkAdapter.js:428, 526, 552-558`, `js/app/controllers/libraryController.js:788-790, 1311-1313, 1743-1745, 1835-1896`, `js/app/shell/domShell.js:1708` (captura de `wipeEpoch` antes de `putSyncSession` e guarda `isWiped()` antes de `prepareLegacyMedia` e nos laços de `syncSnapshots`) | Baixo | Sem mudança de schema; exige **`npm run pwa:build`** + `npm run check:fast` + `npm run test:unit`. |
| 5 | **`ASB-24-05`** | `package.json`, `package-lock.json` (atualizar `mongodb` em `devDependencies` para `^7.9.0`/`^8.x` e `semver`) | Baixo | Validar compatibilidade dos scripts `scripts/mongo-*.mjs` e rodar `npm audit --audit-level=moderate` (`exit 0`) + `npm run test:unit`. |

---

## Onda 1 — Paridade Rust↔JS, Segurança de Sessão/Rate-Limit, UX de Campo e Infra (`P2`)

| Ordem | Achado | Escopo / Arquivos Alvo | Esforço | Dependências de Build / Schema / Gates |
| :-: | :--- | :--- | :-: | :--- |
| 6 | **`ASB-24-06`** + **`ASB-24-07`** | `crates/asbuildo-core/src/session.rs` (`hydrate_session`, `effective_safe_mm`, `is_obstacle_extent_measure_id`, `normalize_survey_projects` + `completionSignature` + `openingCount` + poda `measureConflicts`) | Médio | Sem mudança de schema Mongo/JSON; exige **`cargo clippy --workspace --all-targets -- -D warnings`**, `cargo test --workspace`, **`cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`** e rebuild de `asbuildo-server` (`musl`), `.apk` e `.exe` (em sequência). |
| 7 | **`ASB-24-08`** + **`ASB-24-09`** | `asbuildo-server/src/security.rs:437-477` (`SessionTokenRing` janela de graça real); `asbuildo-server/src/routes/sync.rs:38-58` e `scripts/dev-server.mjs:1955-1967` (`sync_unauth_discriminator` sem confiar em headers proxy em loopback) | Baixo | Exige `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace` (`http_contracts`) e rebuild `asbuildo-server` (`musl`). |
| 8 | **`ASB-24-10`** | `js/app/adapters/networkAdapter.js`, `measurementPhotoController.js:318-360` (`/ack` após `save`); `photo_jobs.rs:888-906`, `measurement-photo-jobs.mjs` (`ready_deadlines` pós-exclusão + cota `256 MiB`); `disk_store.rs`, `sync-store.mjs` (GC `staged > 24h`) | Médio | Exige **`npm run pwa:build`**, `cargo test --workspace` e rebuild `asbuildo-server` (`musl`). |
| 9 | **`ASB-24-11`** | `scripts/audit-mongo.mjs` (cursores streaming), `asbuildo-server/src/db.rs` (7 checagens em `audit_mongo`, teto/TTL para tombstones em `deleteSnapshot`, remoção de índice redundante `snapshots_savedAt`), `ensure-mongo.mjs:375` | Médio | Envolve remoção de índice (`snapshots_savedAt` via `ensure-mongo`/Atlas sem alterar DDL v7 de documentos); exige `cargo test --workspace` e rebuild `asbuildo-server`. |
| 10 | **`ASB-24-12`** | `js/ui/reviewView.js:217`, `js/domain/export.js:908, 3473` (`formatLinear(mm, { ...s, applyPrecision: false, preserveSubMm: true })`) | Baixo | Exige **`npm run pwa:build`**, `npm run coverage` (`js/domain/export.js`) e `npm run check:fast`. |
| 11 | **`ASB-24-13`** | `src-tauri/src/lib.rs:132, 324`, `src-tauri/src/ble_engine.rs:269-360, 971` (`ble_wipe_epoch: AtomicU64`) | Baixo | Exige `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`, `cargo test --manifest-path src-tauri/Cargo.toml --lib` e rebuild `.exe` / `.apk`. |
| 12 | **`ASB-24-14`** | `js/app/controllers/proSequenceController.js`, `guideHandlers.js`, `scopeControls.js`, `reviewUi.js` (rollback do `store` em `persist()?.ok === false`) | Médio | Exige **`npm run pwa:build`**, `npm run check:fast`, `npm run test:unit` e Playwright direcionado. |
| 13 | **`ASB-24-15`** + **`ASB-24-16`** + **`ASB-24-17`** | `index.html`, `domShell.js`, `reviewUi.js`, `uiSystemText.js`, `helpView.js`, views `wallPositionView`/`sinkAssemblyView`/`spatialElementsView`/`photoThumbs`/`surveyProjectView`, e trava/confirmação de edição sob `documentStatus === 'frozen'` | Médio-Alto | Exige **`npm run pwa:build`**, `npm run check:fast` (validar `residual-gallery-i18n.test.js`!), `npm run test:unit` e Playwright direcionado (revisão/i18n/breeze). *(Se editar `docs/GUIA-DE-CAMPO.md`, rodar `npm run gen:guia-campo-pdf`.)* |
| 14 | **`ASB-24-18`** + **`ASB-24-19`** | `docker-compose.yml:10-16` (remover overrides de `.env` em `environment:`); `scripts/pack-audit-bundle.mjs` (corrigir 5 caminhos + incluir `ota.rs`/`mongo_docs.rs`/`winrt_ble.rs` + falhar se `missing.length > 0`) | Baixo | Sem impacto de código de app; validar `docker compose config` e `node scripts/pack-audit-bundle.mjs --no-zip`. |

---

## Onda 2 — Hardening, Higiene de UI/Privacidade, Docs e Tipos (`P3`)

| Ordem | Achado | Escopo / Arquivos Alvo | Esforço | Dependências |
| :-: | :--- | :--- | :-: | :--- |
| 15 | **`ASB-24-20`** + **`ASB-24-21`** + **`ASB-24-22`** | `js/domain/photo.js` (`stripImageMetadataChecked` *fail-closed* + `dev-server.mjs`); `reviewUi.js:1619-1680` (`wipeEpoch`/`sessionEpoch` em `synthesize-ai-diagnostics`); `static_pwa.rs` / `dev-server.mjs` (`issue_cookie` alinhado a `enforce_ai_or_session_network_gate`) | Baixo-Médio | `npm run pwa:build`, `npm run coverage`, `cargo test --workspace`. |
| 16 | **`ASB-24-23`** + **`ASB-24-24`** + **`ASB-24-25`** | `css/styles.css:1577-1580, 6036-6058` (sticky `--safe-top`/`--safe-bottom`, `.photo-lightbox-close` `44px`); `photo.js:709-778` (`sweepAndroidCameraTmp`); `index.html:1893` + `sessionMeasures.js:454` (`maxlength="500"` em `#free-notes`) | Baixo | `npm run format`, **`npm run pwa:build`**, `npm run check:fast`, `npm run coverage`. |
| 17 | **`ASB-24-26`** + **`ASB-24-27`** | `docs/MODELO-DADOS-MONGODB.md:88`, `docs/adr/0002-*.md:11`, `CHANGELOG.md`, `docs/DOCUMENTACAO.md`, `docs/runbook.md`, `nota_tecnica_deploy_vps.md`, `README.md`, `docs/README.md`, `docs/CONTRATOS-OPERACIONAIS.md` | Baixo | Se editar `docs/GUIA-DE-CAMPO.md`, executar obrigatoriamente **`npm run gen:guia-campo-pdf`**. |
| 18 | **`ASB-24-28`** + **`ASB-24-29`** | `jsconfig.check.json` (`"checkJs": true`), `eslint.config.js` (reduzir `testGlobals`), `fieldPrefs.js` (remover fallbacks globais), remoção de `photoAnnotator.js` / `test/photo-annotator.test.js` / `_git_clean_commit` | Médio | `npm run check:fast`, `npm run probe`, `npm run test:unit`, `npm run coverage`. |
| 19 | **`ASB-24-30`** | `js/domain/sessionReconciliation.js:186` (`surveyScope` granular controlado) + `libraryController.js:2045-2078` (limpeza de assets copiados no rollback de `moveProjectBetweenRooms`) | Baixo | `npm run pwa:build`, `npm run coverage`, `npm run test:unit`. |

---

## Onda 3 — Oportunidades e Pendências Externas/Hardware (`P4` & `PEND-*`)

- **`ASB-24-31` (`P4`):** Relatório informativo de cobertura `js/app` e `js/ui` em `coverage-gate.mjs --scope=all`, checagem acíclica completa no `exhaustive-probe.mjs` e convergência coordenada de `Cargo.lock` ↔ `src-tauri/Cargo.lock`.
- **`PEND-01` (Externo):** Provisionar certificado **Authenticode EV/OV** para `asbuildo-windows-x64.exe` e integrá-lo em `scripts/build-windows.ps1`.
- **`PEND-02` + `TalkBack físico` (Hardware):** Executar checklist físico em smartphone Android via `adb`, laser **Mileseey D9 Pro**, **TalkBack** e impressão nativa (incluindo verificação de `PEND-03`: ativar `isMinifyEnabled = true` em `src-tauri/gen/android/app/build.gradle.kts:64` e testar BLE pós-R8).
