# Plano de remediação da auditoria v2.3.4

## Situação das entregas

A v2.3.5 entregou o conjunto inicial de correções das ondas 0 a 2. A v2.3.6 concluiu os três itens de desenvolvimento que ainda estavam parciais. A implementação por achado está na [matriz de remediação](./REMEDIACAO.md).

| Achado | Fechamento na v2.3.6 |
| --- | --- |
| `ASB-24-16` | Tradução em inglês dos textos técnicos do guia e dos fluxos de posicionamento, contatos e coleta da pia, com siglas e referências de medida preservadas. |
| `ASB-24-29` | Os nove módulos indicados na auditoria foram divididos por responsabilidade e ficaram abaixo de 2.300 linhas. |
| `ASB-24-31` | Núcleo, servidor e Tauri reunidos no mesmo workspace Cargo, com um `Cargo.lock` e `reqwest 0.13.5`. A cobertura por camada e a verificação do grafo completo já estavam disponíveis na v2.3.5. |

A v2.3.6 foi publicada no commit `70d2cbb`. Passaram o CI completo, 2.060 testes unitários, 62 testes Rust e 46 testes direcionados de navegador e servidor. A VPS foi atualizada com backup prévio. Os hashes do APK e do EXE foram conferidos no GitHub e no canal OTA. [Release v2.3.6](https://github.com/danielcdes-create/asbuildo/releases/tag/v2.3.6) · [CI do commit](https://github.com/danielcdes-create/asbuildo/actions/runs/52024414069)

A v2.3.7 foi publicada para Android em 27/12/2026. O APK arm64 com R8 (`versionCode` 20307) foi gerado a partir do commit `2c953bc`. O APK e os dois manifestos Android foram conferidos no GitHub e no OTA. O servidor da VPS foi atualizado para a v2.3.7 com o pacote do mesmo commit. O executável Windows distribuído segue na v2.3.6. [Release Android v2.3.7](https://github.com/danielcdes-create/asbuildo/releases/tag/v2.3.7) · [CI da tag](https://github.com/danielcdes-create/asbuildo/actions/runs/52134485449)

O trabalho pendente está na [onda 3](#onda-3--pendências-externas). As tabelas das ondas 0 a 2 registram o escopo e os gates das entregas anteriores.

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
| 9 | **`ASB-24-11`** | `scripts/audit-mongo.mjs` (cursores streaming), `asbuildo-server/src/db.rs` (7 checagens em `audit_mongo`, teto/TTL para tombstones em `deleteSnapshot`, revisão do índice `snapshots_savedAt`), `ensure-mongo.mjs:375` | Médio | O índice `snapshots_savedAt` foi mantido para a ordenação global com filtro `$ne`. A entrega validou a auditoria e os índices MongoDB. |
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

## Onda 3 — Pendências externas

| Pendência | Próxima ação | Evidência de encerramento |
| --- | --- | --- |
| `PEND-01` · Authenticode | Emitir e provisionar o certificado EV/OV. O build oficial já integra a assinatura. Gerar e assinar o EXE x64 da v2.3.7, gerar o manifesto OTA a partir do EXE assinado e publicar no GitHub e no OTA. [Runbook](../../runbook.md#1-pré-requisitos-e-verificação-pré-deploy) | O EXE retorna `Valid` em `Get-AuthenticodeSignature` com o certificado esperado e o carimbo de tempo. Os downloads do GitHub e do OTA têm o mesmo SHA-256 e tamanho registrados no manifesto. |
| `PEND-02` · Homologação física Android | Concluída em 27/12/2026 com o APK oficial v2.3.6 no Galaxy S23 Ultra. | Coleta e reconexão BLE, navegação com TalkBack e geração de PDF pelo serviço nativo de impressão verificadas. |
| `PEND-03` · R8 | Concluída. APK oficial v2.3.7 com R8 e a [regra de preservação para o Jackson](../../../src-tauri/gen/android/app/proguard-rules.pro) publicado no GitHub e no OTA. | No Galaxy S23 Ultra, o APK oficial abriu e recebeu 1.408 mm na primeira conexão e 1.597 mm após reconectar à D9 Pro, ambos iguais ao visor. Os downloads do GitHub e do OTA conferem com o SHA-256 do build oficial. |
| Servidor VPS | Concluído em 27/12/2026. O pacote Linux musl v2.3.7 do CI foi promovido após o backup da implantação anterior. | `/api/health` confirmou a v2.3.7 com armazenamento saudável. `--ensure-mongo` confirmou as nove coleções e `--audit-mongo` retornou `ok: true`, zero falhas e quatro avisos preexistentes de fotos pendentes. Os downloads OTA do APK v2.3.7 e do EXE v2.3.6 foram conferidos pelo SHA-256 via HTTPS. |

O pacote do CI para `x86_64-unknown-linux-musl` foi conferido pelo SHA-256 `e99d6aabacc8ed958e68b88341b6469dc9bd4501dbb3a44c9d07f7568db3cc84`. O binário em execução corresponde ao pacote do commit `2c953bc`, com SHA-256 `23d75a70ce235ef354fc50ee1917be248e269b1800ff1a5bbbc4e8f722dfbbed`. O backup `server-v2.3.7-20261227T162852Z-1f31b0` preserva os arquivos da implantação anterior, a imagem Docker v2.3.6 e os seis arquivos OTA vigentes. [Pacote do CI](https://github.com/danielcdes-create/asbuildo/actions/runs/52133964240#artifacts)

A auditoria em produção deixou de reportar a ausência histórica do `croqui-imagine-1.jpg` da sessão Suíte, obra 2304, após a atualização do servidor. A exceção vale quando o documento de mídia correspondente está ausente na base `asbuildo`. A foto de origem, os metadados e as anotações do croqui permanecem disponíveis. [Procedimento de auditoria](../../runbook.md)

### Homologação Android em 27/12/2026

- **APK de referência.** v2.3.6 (`versionCode` 20306), commit `70d2cbb`, no Galaxy S23 Ultra (`SM-S918B`). O SHA-256 medido no aparelho correspondeu ao APK oficial `3b6c4030b08f60f19dad0931ce4fab22be99a93ef3bb14abef475db4a22b1c12`.
- **BLE com Mileseey D9 Pro.** A leitura de 1.951 mm coincidiu com o visor. O app detectou o desligamento da trena e voltou a receber leituras após religar e reconectar. A primeira leitura após a reconexão apresentou diferença de 3 mm entre o app (1.686 mm) e o visor informado (1.689 mm). Na repetição com a trena apoiada e um único acionamento, app e visor mostraram 1.462 mm.
- **TalkBack.** O operador ouviu o anúncio da aba **2 · Medir** e abriu a tela com o gesto de ativação. A aba selecionada foi confirmada no aparelho e a configuração anterior foi restaurada.
- **Impressão nativa.** O relatório abriu no serviço de impressão do Android. **Salvar como PDF** gerou um arquivo de sete páginas. A impressora física cadastrada estava indisponível na execução.
- **R8.** O primeiro APK minificado encerrou na inicialização com `NoSuchMethodException` em `SerializationFeature.values()`, chamado por reflexão durante a inicialização do Jackson pelo Tauri. No checkout isolado da v2.3.6, preservamos `values()` e `valueOf(String)` nos enums `com.fasterxml.jackson.**`. A candidata revisada manteve a biblioteca nativa do APK oficial byte a byte, usou o mesmo certificado e teve a minificação confirmada pelo `mapping.txt` do R8. No mesmo Galaxy e com a mesma D9 Pro, app e visor coincidiram em 1.468 mm antes de desligar a trena e em 1.417 mm após reconectar. SHA-256 da candidata revisada `b2a35f5594a5c1b9f7eea3119d0c39a2e2ea08a642ccfd206ed81916acb944b7`.
- **Candidata R8 v2.3.7.** O build oficial Android gerou um APK arm64 (`versionCode` 20307) a partir do commit isolado `10568e76c56333112d0245215c75c81eca89b1f3`. Versão, certificado, alinhamento e minificação foram verificados. O APK instalado no Galaxy correspondeu ao SHA-256 `b0f1d706a55848e552e566617404e2a53b2ca2a52b9c289fbfd3bcc81da6f0c0`. O app abriu e recebeu 1.421 mm por BLE, detectou o desligamento da D9 Pro e recebeu 1.885 mm após religar a trena e reconectar. Os dois valores coincidiram com o visor. O rollback do Android restaurou o APK oficial v2.3.6, com SHA-256 conferido no aparelho.
- **APK oficial v2.3.7 com R8.** O Galaxy abriu o APK do commit `2c953bc` e permaneceu com a versão oficial instalada. O arquivo de 13.904.453 bytes apresentou o mesmo SHA-256 no aparelho, no download da Release e no OTA. SHA-256 `805a902b9c1927471fcd52499498a60f246397adc317f971dcab669db273ee87`.
