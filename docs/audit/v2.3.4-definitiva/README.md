# Auditoria Técnica, Funcional, de Segurança, Arquitetura e Produto — Asbuildo `v2.3.4` (Definitiva)

- **Versão auditada:** `v2.3.4` (`versionCode: 20304`, Schema `10`, MongoDB DDL `7`)
- **Commit `HEAD` de referência:** `409c7cb3fb653fcf8a37b000ca4b1f4b1272dd80` (`master`)
- **Data de consolidação:** `2026-12-26`
- **Escopo:** Fonte única da verdade pós-consolidação integral de `docs/audit/2026-12-04.md`, `docs/audit/2026-12-07/`, `docs/audit/2026-12-07-v2.3.0/` e `docs/audit/REMEDIACAO-v2.3.3.md`, auditada em 4 fases (Linha de Base Factual → 6 Especialistas em Paralelo → Revisão Cética Adversarial + PoCs → Consolidação Canônica).

---

## 1. Sumário Executivo

A base `v2.3.4` apresenta **maturidade elevada** nos fluxos centrais: **`0` achados `P0` (Críticos)**, 100% dos gates automáticos verdes na linha de base (`check:fast`, `test:unit` com 190 suítes, `audit`, `review`, `probe`, `npm audit --omit=dev` zerado, `cargo clippy` com 0 warnings, `cargo test --workspace` `54/54` e `src-tauri` `5/5`), zero ciclos ESM em `183` arquivos JS (`100%` `@ts-check`) e endurecimento sólido da fronteira HTTP/Tailscale/OTA no servidor Rust.

Contudo, a auditoria identificou **31 achados canônicos (`ASB-24-01`..`ASB-24-31`)**:
- **`0` `P0` (Crítico)**
- **`5` `P1` (Alto)** — todos **reproduzidos experimentalmente** (`4` de produto/dados/privacidade/espelho Node + `1` bloqueador de pipeline CI/CD em `devDependencies`)
- **`14` `P2` (Médio)**
- **`11` `P3` (Baixo)**
- **`1` `P4` (Oportunidade)**
- **`4` hipóteses/subitens refutados ou recalibrados (`REF-24-01`..`04`)** e **`4` pendências externas/hardware** (`PEND-01`, `PEND-02`, `PEND-03` R8 e validação física `TalkBack` / impressão nativa).

Dos **109** registros individuais catalogados nas 4 auditorias anteriores (`AUDIT-01..22`, `PEND-01..03`, `ASB-2026-01..28`, `ASB-2026-R2-01..24`, `ASB-01..30`, `Complemento v2.3.4` e `Hardware v2.3.3`), **100% estão rastreados** em [`CONSOLIDACAO-LEGADO.md`](./CONSOLIDACAO-LEGADO.md).

---

## 2. Saúde por Eixo

| Eixo | Escopo | Saúde | Resumo Factual |
| :--- | :--- | :---: | :--- |
| **1. Metrologia, Geometria, Aprovação e Exports** | `js/domain/`, `crates/asbuildo-core`, UI Revisão ↔ CSV/DXF/CAD/PDF/ZIP/SVG | **Amarelo** | Núcleo de cálculo, cutList, prumo e ZIP íntegros; **2 `P1`** (`ASB-24-01` vazamento cross-project em `reportedQuantities`/`existingSemanticSections`; `ASB-24-02` omissão de `circulationParams` na assinatura `frozen`) + **`2 P2`** (`ASB-24-06` drift Rust, `ASB-24-12` unidade/precisão no relatório da pia). |
| **2. Persistência, Offline-First, Sync ACID e Concorrência** | IndexedDB, `sessionReconciliation`, Mongo DDL 7, `DiskStore`, espelhos Node, `PhotoJobManager` | **Amarelo** | Backend Rust (`db.rs`/`disk_store.rs`) e OCC `409`/`410` sólidos; **2 `P1`** (`ASB-24-03` ressurreição de fotos excluídas nos espelhos Node `mongo-store.mjs`/`sync-store.mjs`; `ASB-24-04` corrida pós-wipe em `putSyncSession`/`prepareLegacyMedia`) + **`3 P2`** + **`1 P3`**. |
| **3. Segurança, Privacidade, Proxy IA (xAI) e Cadeia OTA** | `security.rs`, `routes/*`, `services/*`, `dev-server.mjs`, `xaiClient.js`, RSA-4096 OTA | **Verde-Amarelo** | Nenhum `P0`/`P1`; fronteira HTTP/Host/Tailscale/SSRF/RSA-4096 OTA íntegra; **`2 P2`** (`ASB-24-08` janela de graça de `SessionTokenRing`; `ASB-24-09` `sync_unauth_discriminator` em loopback) + **`3 P3`** (`ASB-24-20`, `ASB-24-21`, `ASB-24-22`). |
| **4. Apps Nativos (Tauri v2 Windows/Android), BLE D9 Pro e PWA** | `src-tauri/`, `AsbuildoAndroidBridge.kt`, `MainActivity.kt`, `asbuildo-core`, `tuyaBle.js`, `sw.js` | **Amarelo** | Protocolo BLE D9 Pro, câmera `FileProvider`, `allowBackup=false`, `heic-to` lazy SHA-256 e OTA nativos conformes; compartilha **`P1` `ASB-24-04`** (`prepareLegacyMedia` pós-wipe), **`3 P2`** (`ASB-24-06`, `ASB-24-07`, `ASB-24-13` BLE vs wipe) + **`2 P3`** + pendências físicas `PEND-01..03`. |
| **5. Fluxo de Campo, UI/UX, Acessibilidade e i18n** | `index.html`, `css/styles.css`, `themeBoot.js`, `controllers/`, `shell/`, `js/ui/`, `i18n*.js` | **Amarelo** | Temas sem flash, contraste `Modo Sol` e tema Claro OK (`REF-24-01`), rascunhos de leitura v2.3.4 e modais OK; **`4 P2`** (`ASB-24-14` rollback em falha de `persist()`, `ASB-24-15` clobber `applyChromeI18n`, `ASB-24-16` lacunas `en-US`, `ASB-24-17` edição UI sem confirmação em `frozen`) + **`1 P3`** (`ASB-24-25`). |
| **6. Arquitetura, Higiene, Testes, CI/CD e Deploy VPS** | Grafo ESM, `@ts-check`, `test/`, `.github/workflows/ci.yml`, Docker, `scripts/`, `docs/` | **Amarelo** | `0` ciclos ESM em `183` arquivos e `100%` `@ts-check`; **`1 P1` de pipeline CI** (`ASB-24-05` `npm audit` com `mongodb` Critical em `devDependencies`), **`2 P2`** (`ASB-24-18` `docker-compose.yml` sobrepondo `.env`, `ASB-24-19` `pack-audit-bundle.mjs`), **`4 P3`** + **`1 P4`**. |

---

## 3. Evidências Fatuais da Linha de Base (`409c7cb`)

Executado estritamente em sequência pelo Coordenador (zero contenção de CPU entre Node e Rust):

| Comando | Exit | Resultado Real |
| :--- | :-: | :--- |
| `npm run check:fast` | `0` | `5/5 GATES OK` em `28.04s` (`pwa:check` 0.40s, `lint` 24.52s, `format:check` 28.01s, `typecheck:checkJs` 4.01s, `test:py` 7.64s) |
| `npm run test:unit` | `0` | `190` arquivos executados em `4` workers (`0` falhas, `1m21s`) |
| `npm run audit` | `0` | `TOTAL FAIL=0 WARN=0 INFO=2` (`steps=587, measures=528, defaultFace=0, roles=0`) |
| `npm run review` | `0` | `SUMMARY FAIL=0 WARN=0 OK=71` (`104` módulos `js/domain`) |
| `npm run probe` | `0` | `total=66, pass=66, fail=0` (`domainCount=104, uiCount=37, guideSteps=587`) |
| `npm audit --omit=dev` | `0` | `found 0 vulnerabilities` (`prod: 1`) |
| `npm audit --json` (incl. `devDependencies`) | `1` | `2` vulnerabilidades em `devDependencies`: `mongodb@6.21.0` (`Critical` / `High` / `Moderate`) + `semver` (`Moderate`) → **`ASB-24-05`** |
| `cargo clippy --workspace --all-targets -- -D warnings` | `0` | `0` warnings (`asbuildo-core` + `asbuildo-server`, `3m29s`) |
| `cargo test --workspace` | `0` | `54/54` aprovados (`20` `asbuildo-core` + `23` `asbuildo-server` lib + `9` `http_contracts` + `2` `mongo_topologies`, `3m57s`) |
| `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings` | `0` | `0` warnings (`asbuildo-tauri`, `4m07s`) |
| `cargo test --manifest-path src-tauri/Cargo.toml --lib` | `0` | `5/5` aprovados (`2m58s`) |
| `cargo audit` / `cargo deny` | N/A | Ferramentas não instaladas no ambiente local |

*(Após a criação deste dossiê, remoção dos relatórios antigos e atualização restrita de referências na Fase 3, `npm run check:fast` foi re-executado e confirmado 100% verde na árvore final.)*

---

## 4. Top Riscos e Tabela-Índice Consolidada (`ASB-24-01`..`ASB-24-31`)

### Top 5 Riscos Prioritários (`P1`)
1. **`ASB-24-01` (`P1`):** `reportedQuantities` e `existingSemanticSections` não filtram `session.measures` por projeto ativo, vazando quantitativos e prumos de projetos irmãos para `exportCadBimJson` e `exportHumanReport`.
2. **`ASB-24-02` (`P1`):** `computeFabricationContentSignature` omite `circulationParams`, preservando selo `documentStatus: 'frozen'` após merge/reconciliação com alteração crítica de circulação frontal.
3. **`ASB-24-03` (`P1`):** Espelhos Node (`scripts/mongo-store.mjs` e `scripts/sync-store.mjs`) ressuscitam fotos cotadas excluídas (`measurementPhotoAssets`/`measurementPhotos`) após `mergeMeasurementPhotoState`, além de `putMeasurementAsset` consultar `{ _id }` causando `E11000`.
4. **`ASB-24-04` (`P1`):** Corrida pós-wipe em `networkAdapter.putSyncSession` (regrava `syncBases` pós-wipe), `libraryController.js` e `domShell.js:1708` (`prepareLegacyMedia` antes/sem `isWiped()`), mais loops em `syncSnapshots`.
5. **`ASB-24-05` (`P1` CI/CD):** `npm audit --audit-level=moderate` no `ci.yml:178` falha (`exit 1`) devido a `mongodb@6.21.0` e `semver` em `devDependencies`, bloqueando o `release-gate` automático.

### Índice Completo de Achados

| ID | Sev | Confiança | Origem | Eixo(s) | Título Resumido | Onda |
| :--- | :-: | :--- | :--- | :-: | :--- | :-: |
| [`ASB-24-01`](./ACHADOS.md#asb-24-01) | `P1` | Reproduzido | Novo | 1 | Vazamento cross-project em `reportedQuantities` e `existingSemanticSections` (`exportCadBimJson`/`exportHumanReport`) | 0 |
| [`ASB-24-02`](./ACHADOS.md#asb-24-02) | `P1` | Reproduzido | Legado Aberto | 1 | `computeFabricationContentSignature` omite `circulationParams` preservando `frozen` pós-merge | 0 |
| [`ASB-24-03`](./ACHADOS.md#asb-24-03) | `P1` | Reproduzido | Legado Aberto | 2 | Espelhos Node (`mongo-store.mjs`/`sync-store.mjs`) ressuscitam fotos cotadas excluídas e causam `E11000` | 0 |
| [`ASB-24-04`](./ACHADOS.md#asb-24-04) | `P1` | Reproduzido | Legado Aberto | 2, 4 | Corrida pós-wipe em `putSyncSession`, `prepareLegacyMedia` e loops de `syncSnapshots` | 0 |
| [`ASB-24-05`](./ACHADOS.md#asb-24-05) | `P1` | Reproduzido | Regressão | 6 | `npm audit --audit-level=moderate` falha no CI por `mongodb`/`semver` em `devDependencies` | 0 |
| [`ASB-24-06`](./ACHADOS.md#asb-24-06) | `P2` | Estático Conclusivo | Legado Aberto | 1, 2, 4 | Drift metrológico em `asbuildo-core/src/session.rs` (`hydrate_session`, `effective_safe_mm`, `is_obstacle_extent_measure_id`) | 1 |
| [`ASB-24-07`](./ACHADOS.md#asb-24-07) | `P2` | Estático Conclusivo | Legado Aberto | 2, 4 | Drift de ciclo de vida e evidência em `normalize_survey_projects` (`session.rs`) | 1 |
| [`ASB-24-08`](./ACHADOS.md#asb-24-08) | `P2` | Estático Conclusivo | Regressão | 3 | Janela de graça de `SessionTokenRing` matematicamente inalcançável na rotação | 1 |
| [`ASB-24-09`](./ACHADOS.md#asb-24-09) | `P2` | Estático Conclusivo | Legado Aberto | 3 | `sync_unauth_discriminator` / `checkSyncUnauthRateLimit` confiam em headers proxy sem validar Tailscale em loopback | 1 |
| [`ASB-24-10`](./ACHADOS.md#asb-24-10) | `P2` | Estático Conclusivo | Legado Aberto | 2, 3 | `/ack` de jobs nunca chamado pelo cliente; remoção prematura de `ready_deadlines`; GC `staged` ausente em disco | 1 |
| [`ASB-24-11`](./ACHADOS.md#asb-24-11) | `P2` | Estático Conclusivo | Legado Aberto | 2 | Materialização em RAM em `audit-mongo.mjs`, 7 checagens ausentes em Rust e tombstones/índice de `snapshots` | 1 |
| [`ASB-24-12`](./ACHADOS.md#asb-24-12) | `P2` | Reproduzido | Novo | 1, 5 | Relatório do Conjunto da Pia diverge em unidade (`mm` na UI) e arredondamento destrutivo (`precisionMm` em TXT/PDF) | 1 |
| [`ASB-24-13`](./ACHADOS.md#asb-24-13) | `P2` | Estático Conclusivo | Novo | 4 | Corrida entre varredura BLE (`asbuildo_ble_connect`) e limpeza total (`asbuildo_privacy_wipe_all`) no Tauri | 1 |
| [`ASB-24-14`](./ACHADOS.md#asb-24-14) | `P2` | Reproduzido | Novo | 5 | 14 mutadores em `proSequenceController`, `guideHandlers`, `scopeControls` e `reviewUi` não revertem `store` quando `persist()` falha | 1 |
| [`ASB-24-15`](./ACHADOS.md#asb-24-15) | `P2` | Estático Conclusivo | Regressão | 5 | `applyChromeI18n()` sobrescreve rótulos dinâmicos nativos/OTA após `wireNativeOtaSettings()` | 1 |
| [`ASB-24-16`](./ACHADOS.md#asb-24-16) | `P2` | Reproduzido | Legado Aberto | 5 | Cobertura `en-US` incompleta em `index.html`, `helpView.js` (24/24) e views de campo/Pro | 1 |
| [`ASB-24-17`](./ACHADOS.md#asb-24-17) | `P2` | Reproduzido | Legado Aberto | 5 | UI não bloqueia nem pede confirmação antes de editar e invalidar documento `frozen` | 1 |
| [`ASB-24-18`](./ACHADOS.md#asb-24-18) | `P2` | Estático Conclusivo | Legado Aberto | 6 | `docker-compose.yml` sobrescreve variáveis de `.env` com defaults via `environment:` | 1 |
| [`ASB-24-19`](./ACHADOS.md#asb-24-19) | `P2` | Reproduzido | Legado Aberto | 6 | `scripts/pack-audit-bundle.mjs` referencia 5 caminhos inexistentes e omite erro | 1 |
| [`ASB-24-20`](./ACHADOS.md#asb-24-20) | `P3` | Reproduzido | Legado Aberto | 3 | `stripImageMetadataFromDataUrl` em JS opera *fail-open* em imagens truncadas | 2 |
| [`ASB-24-21`](./ACHADOS.md#asb-24-21) | `P3` | Estático Conclusivo | Legado Aberto | 3 | `synthesize-ai-diagnostics` em `reviewUi.js` omite guarda `wipeEpoch`/`sessionEpoch` pós-`await` | 2 |
| [`ASB-24-22`](./ACHADOS.md#asb-24-22) | `P3` | Estático Conclusivo | Novo | 3 | `GET /` emite cookie `asbuildo_ai_session` fora da política estrita de `enforce_ai_or_session_network_gate` | 2 |
| [`ASB-24-23`](./ACHADOS.md#asb-24-23) | `P3` | Estático Conclusivo | Novo | 4, 5 | Offsets sticky `-12px` no editor de foto cotada desalinhados de `--safe-top`/`--safe-bottom` | 2 |
| [`ASB-24-24`](./ACHADOS.md#asb-24-24) | `P3` | Estático Conclusivo | Novo | 4 | Limpeza `sweepAndroidCameraTmp()` omitida em `FileReader.onerror` e rejeição pré-leitura | 2 |
| [`ASB-24-25`](./ACHADOS.md#asb-24-25) | `P3` | Estático Conclusivo | Legado Aberto | 5 | `.photo-lightbox-close` com `40px` (`< 44px`) e `#free-notes` sem `maxlength` | 2 |
| [`ASB-24-26`](./ACHADOS.md#asb-24-26) | `P3` | Estático Conclusivo | Legado Aberto | 6 | Deriva documental pós-v2.3.1/v2.3.2 e contradição sobre retenção de `snapshots` em `MODELO-DADOS-MONGODB.md:88` | 2 |
| [`ASB-24-27`](./ACHADOS.md#asb-24-27) | `P3` | Estático Conclusivo | Novo | 6 | Referências históricas a relatórios antigos de `docs/audit/` em `CHANGELOG.md` e `docs/DOCUMENTACAO.md` | 2 |
| [`ASB-24-28`](./ACHADOS.md#asb-24-28) | `P3` | Estático Conclusivo | Legado Aberto | 6 | `jsconfig.check.json` com `"checkJs": false`, `testGlobals` em 4 módulos `domain` e fallbacks globais em `fieldPrefs.js` | 2 |
| [`ASB-24-29`](./ACHADOS.md#asb-24-29) | `P3` | Estático Conclusivo | Legado Aberto | 6 | Código morto (`photoAnnotator.js`, `_git_clean_commit`, 111 exports) e god-files `> 2.300` linhas | 2 |
| [`ASB-24-30`](./ACHADOS.md#asb-24-30) | `P3` | Reproduzido | Legado Aberto | 2 | `surveyScope` sem merge granular por subchave e órfãos de mídia no rollback de `moveProjectBetweenRooms` | 2 |
| [`ASB-24-31`](./ACHADOS.md#asb-24-31) | `P4` | Estático Conclusivo | Legado Aberto | 6 | Cobertura `c8` padrão restrita a `js/domain/**`, checagem acíclica parcial no `probe` e drift entre `Cargo.lock` | 3 |

---

## 5. Estrutura deste Dossiê

- [`README.md`](./README.md) — Sumário executivo, saúde por eixo, evidências dos gates e tabela-índice.
- [`ACHADOS.md`](./ACHADOS.md) — Catálogo técnico completo `ASB-24-01`..`ASB-24-31` com evidências, PoCs, invariantes e correções mínimas.
- [`CONSOLIDACAO-LEGADO.md`](./CONSOLIDACAO-LEGADO.md) — Ledger 100% rastreável de todos os itens das auditorias anteriores (`2026-12-04.md`, `2026-12-07/`, `2026-12-07-v2.3.0/`, `REMEDIACAO-v2.3.3.md`).
- [`REVISAO-ADVERSARIAL-E-COBERTURA.md`](./REVISAO-ADVERSARIAL-E-COBERTURA.md) — Matriz de cobertura dos 6 eixos, áreas verificadas sem defeito, hipóteses refutadas (`REF-24-01..04`) e limitações físicas/hardware.
- [`PLANO-REMEDIACAO.md`](./PLANO-REMEDIACAO.md) — Ondas 0/1/2/3 priorizadas por risco × esforço e dependências de build/gates.
- [`REMEDIACAO.md`](./REMEDIACAO.md) — Mudanças e pendências apuradas após a linha de base.
- [`findings.json`](./findings.json) — Espelho estruturado legível por máquina.
