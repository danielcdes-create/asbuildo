# 04 — Evidências Experimentais, Validação Executada e Avaliação da Suíte de Testes (`v2.3.0`)

- **Versão / Commit Auditado:** `2.3.0` (`142b4fcaabe4d5f7a092e3fdea77e969544209d5`)
- **Ambiente de Execução:** Windows (`win32 x86_64`), `Node.js v24.14.0`, `npm 11.9.0`, `rustc 1.93.1 (01f6ddf75 2026-02-11)`, `cargo 1.93.1`, `Python 3.14.3`, `Playwright Chromium 1.61.1`.
- **Disciplina Operacional:** Todos os comandos foram executados **estritamente em sequência** (zero contenção de CPU entre `cargo`, `c8` e `Playwright`), com **`0` bytes modificados no código-fonte** (`git status --short` vazio ao final de todos os experimentos) e **`0` escritas em bancos de dados**.

---

## 1. Registro Verificável dos Gates e Suítes Executados

| # | Comando Efetivamente Executado | Código de Saída | Resultado & Métricas Reais |
| :-: | :--- | :---: | :--- |
| **1** | `npm audit --json` | `0` | **`0` vulnerabilidades** (`info: 0, low: 0, moderate: 0, high: 0, critical: 0` em `174` pacotes auditados; `minimatch` atualizado via override `^11.0.10`). |
| **2** | `npm run check:fast` | `0` | **`5/5` gates aprovados em `1,85s`**: `pwa:check` (`0,20s`), `lint` ESLint `--max-warnings 0` (`0,92s`), `format:check` Prettier (`1,22s`), `typecheck:checkJs` TypeScript estrito (`0,36s`) e `test:py` Python unittest (`1,82s`). |
| **3** | `npm run audit` (`scripts/mega-audit.mjs`) | `0` | **`FAIL=0 WARN=0 INFO=2`** (`587` etapas no catálogo, `528` medidas, `0` lacunas de face/papel). |
| **4** | `npm run review` (`scripts/final-review.mjs`) | `0` | **`FAIL=0 WARN=0 OK=71`** (`104` módulos `js/domain/`, contratos `DG05`, `DG08`, `DG10`, `A-DG02` e `OP03` aprovados). |
| **5** | `npm run probe` (`scripts/exhaustive-probe.mjs`) | `0` | **`66/66` probes aprovados** (`domainCount: 104`, `uiCount: 37`, `guideSteps: 587`). |
| **6** | `npm run coverage` (`c8` sobre `183` suítes unitárias) | `0` | **`183` arquivos aprovados (`0` falhas)** · `js/domain/**`: **Lines `94,54%`** (`55.575/58.781`), **Branches `80,85%`** (`15.147/18.733`), **Functions `98,12%`** (`2.150/2.191`). Nenhum arquivo abaixo do piso `50/35/40`. |
| **7** | `cargo fmt --all -- --check` | `0` | Formatação 100% conforme no workspace Rust (`asbuildo-core` + `asbuildo-server`). |
| **8** | `cargo clippy --workspace --all-targets -- -D warnings` | `0` | **`0` warnings** em todos os targets (lib, bin, unit tests e integration tests). |
| **9** | `cargo test --workspace` | `0` | **`53/53` testes aprovados (`0` falhas)**: `20` em `asbuildo-core`, `22` unitários em `asbuildo-server`, `9` em `tests/http_contracts.rs` e `2` em `tests/mongo_topologies.rs`. |
| **10** | `cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check` | `0` | Formatação 100% conforme no workspace nativo Tauri v2. |
| **11** | `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings` | `0` | **`0` warnings** no app nativo `asbuildo-tauri`. |
| **12** | `cargo test --manifest-path src-tauri/Cargo.toml --lib` | `0` | **`5/5` testes aprovados** (sanitização de arquivo/CSP, handshake BLE, limpeza de caches privados com arquivo bloqueado no Windows, SSRF/same-origin e verificação RSA/SHA-256 OTA). |
| **13** | `node --test --test-concurrency=1 test/breeze-ui-contracts-browser.test.js test/rust-server-e2e.test.js test/security-privacy-e2e.test.js` *(com `ASBUILDO_SERVER_BIN=target\debug\asbuildo-server.exe`)* | `0` | **`5/5` cenários Playwright E2E reais aprovados em `28,98s`** (Design System Breeze `v2.3.0` `412x915` S23 Ultra, binário Rust `asbuildo-server` Desktop/Mobile/OTA/SW e privacidade/consentimento IA). |
| **14** | `node scripts/audit-mongo.mjs` *(100% somente-leitura)* | `1` *(evidência real)* | Conectou ao banco `asbuildo` no Atlas (`9` coleções DDL v7, `0` documentos inválidos contra `$jsonSchema`), reportando `1` `missing_media` histórico (`clar_4b2cb49f-c6a6-4320-a52e-975e97710ada` em `sess_1795354942748_twvtc4v`). |
| **15** | `target\debug\asbuildo-server.exe --audit-mongo` *(100% somente-leitura)* | `1` *(evidência real)* | Paridade confirmada com o auditor Node na detecção do `missing_media` `clar_4b2cb49f...` + `4` avisos não fatais `measurement_asset_pending` (`expectedSchemaRevision: 7`). |

---

## 2. Provas de Conceito (PoCs) Adversariais Executadas Sem Tocar na Árvore do Projeto

Para evitar falsos positivos teóricos, foram executados scripts isolados fora do repositório (apenas leitura de módulos ESM e instância HTTP efêmera em memória em `127.0.0.1:0`), reproduzindo empiricamente os defeitos abaixo:

### 2.1. Reproduções de Domínio, Metrologia e Sincronização 3-Vias (Node.js)

1. **`POC-01` (`ASB-2026-R2-01` — Ressurreição de `docRevisionState.documentStatus: "frozen"` após `reconcileSessionRevision`)**:
   - *Experimento:* `base` com nicho `900 mm` (`draft`); `remote` aprova e congela em `900 mm` (`frozen`); `local` altera `width_1` para `880 mm` (`draft`).
   - *Resultado medido:* `rec = reconcileSessionRevision(base, local, remote)` produziu `rec.measures[mid].asBuiltMm === 880` mantendo `activeSurveyProject(rec).docRevisionState.documentStatus === "frozen"`.
2. **`POC-02` (`ASB-2026-R2-01` — `planningZones` focadas invisíveis em `computeFabricationContentSignature` + mutadores sem invalidação)**:
   - *Experimento:* Alterar `clearances.left` e `clearances.right` de `10 mm` para `45 mm` em zona de projeto `niche` hidratado; aplicar `setSurveyQuantity(w, 'wall', 6)`, `addProWall(w)` e `addSlope(w, ...)` sobre sessão congelada.
   - *Resultado medido:* `sigBeforeClearanceChange === sigAfterClearanceChange === "fab1_5cbf2dd88987b7fe"` (`signaturesIdentical: true`), e `afterScopeStatus === afterProWallStatus === afterSlopeStatus === "frozen"`.
3. **`POC-03` (`ASB-2026-R2-02` — Salto de `+100 mm` em `suggestedHeightMm` com rodapé interferente quando diagonais opcionais são omitidas)**:
   - *Experimento:* Nicho `1000 × 2500 × 500 mm`, `baseboard_height = 100 mm` (`present: 'yes', action: 'keep', interference: 'yes'`), `clearanceMm = 10 mm`.
   - *Resultado medido:* `suggestedHeightWithoutDiagonalsMm: 2490` vs `suggestedHeightWithDiagonalsMm: 2390` (`collisionDeltaMm: 100`).
4. **`POC-04` (`ASB-2026-R2-02` — `washer_1_width` classificada como `obstacle_extent` e leitura reprovada `recollect` publicando `safeMm`)**:
   - *Experimento:* `recordTripleMeasure(s, 'washer_1_width', 602, 608, 615)` e `recordTripleMeasure(s, 'wall_1_length', 1000, 1000, 1080)`.
   - *Resultado medido:* `{ washerRole: "obstacle_extent", washerSafeMm: 615 }` (em vez de `602`) e `{ rejectedStatus: "recollect", rejectedAsBuiltMm: null, leakedRejectedSafeMm: 1000 }`.
5. **`POC-05` (`ASB-2026-R2-04` — Centésimos `1000.26` sobrevivendo a `finalizeTriple` + `hydrateSession` e quarentena falsa de outlier `1000.24`)**:
   - *Experimento:* Hidratar `[1000.26, 1000.30, 1000.34]` e `[1000.24, 1000.24, 1020.0]` (`spreadAccepted: true`).
   - *Resultado medido:* `hydratedSafeMmWithHundredths: 1000.26` (fora de `multipleOf: 0.1`) e `outlierQuarantineIssues: [..., "asBuiltMm diverge do método median"]`.
6. **`POC-06` (`ASB-2026-R2-04`, `R2-07`, `R2-12` — Crash de merge 3-vias com `:`, perda de `planningZones` focadas ao excluir `whole` e vazamento de `measurementPhotos` ao excluir projeto focado)**:
   - *Resultado medido:* `colonMergeCrash: "Contrato de fotos inválido: conflict"`, `focusedZonesRemainingAfterWholeDelete: 0` e `deletedProjectPhotoStillPresent: true`.
7. **`POC-07` (`ASB-2026-R2-10` — Armadilha de estado `Modo Sol -> Claro`)**:
   - *Resultado medido:* `{ themeModeWhileSunActiveFromDark: "dark", sunModeAfterSelectingLight: true }`.

### 2.2. Reproduções Reais em Navegador (Playwright Chromium Headless `412x915`)

1. **`BPOC-01` (`ASB-2026-R2-06` — `#btn-theme-toggle` apaga leituras em andamento em `2 · Medir`)**:
   - *Resultado medido:* `beforeToggle: { r1: "2450", r2: "2451" }` → clique em `#btn-theme-toggle` → `afterToggle: { r1: "", r2: "" }` (`reproduced: true`).
2. **`BPOC-02` (`ASB-2026-R2-10` — Upload de foto ampla em `1 · Escopo` apaga card de objetivo Breeze e nome do novo projeto)**:
   - *Resultado medido:* `beforePhoto: { kind: "niche", name: "Nicho Suite Master" }` → upload em `#photo-input` → `afterPhoto: { kind: "room", name: "" }` (`reproduced: true`).
3. **`BPOC-04` (`ASB-2026-R2-10` — Edição de `.review-design-input` destrói o foco ativo para `BODY`)**:
   - *Resultado medido:* `{ found: true, activeBefore: "INPUT", activeAfter: "BODY" }` (`reproduced: true`).

---

## 3. Avaliação Crítica da Qualidade dos Próprios Testes Existentes

A suíte existente é extensa (`257` arquivos JS + `58` testes Rust + `3` suítes Python) e possui excelentes testes de contrato em várias áreas, porém a auditoria identificou **quatro padrões concretos de ponto cego nos testes** que permitiram que todos os gates passassem com `0` falhas apesar dos 24 achados:

1. **Testes E2E de "Caminho Feliz Sequencial" em `test/breeze-ui-contracts-browser.test.js` (`v2.3.0`)**:
   - Nas linhas `72–80`, o teste clicou no card `niche`, mas **clicou de volta no card `room` antes de fazer upload da foto** (`L87`), mascarando `BPOC-02`!
   - Nas linhas `158–183`, o teste confirmou a medida (`#btn-field-confirm`) **antes** de testar a troca de temas, jamais alternando o tema com `#r1/#r2` preenchidos e não salvos (`BPOC-01`)!
   - Nas linhas `170–183`, o teste mudou para `light`, marcou `#cfg-sun-mode` e depois **desmarcou manualmente `#cfg-sun-mode`** antes de testar os botões de tema, ocultando a armadilha `setThemeMode('light')` (`POC-07`)!
   - Nas linhas `247–263`, o teste verificou apenas se `frame.srcdoc` continha `'<!doctype html>'`, sem interagir com o botão `"Imprimir / Salvar como PDF"` renderizado dentro da folha A4 (`ASB-2026-R2-10`).
2. **Exclusão de `js/app/**` e `js/ui/**` do Gate Padrão de Cobertura `c8` (`scripts/coverage-gate.mjs:225`)**:
   - Módulos complexos de orquestração como `domShell.js` (`2.097` linhas), `reviewUi.js` (`1.806` linhas), `tauriNativeBridge.js` (`1.158` linhas) e `guideHandlers.js` (`2.917` linhas) não sofrem cobrança de piso de cobertura em `npm run coverage`, deixando callbacks de toast/modal/tema sem verificação de época.
3. **Ausência de Testes Diferenciais Cruzados (`js/domain` ↔ `crates/asbuildo-core`) para Subdomínios Avançados**:
   - `crates/asbuildo-core/src/session.rs` testa `hydrate_session` em paredes/obstáculos básicos, mas não executa vetores compartilhados com o Node para `proo_sink_*` com coordenadas negativas, `level_*` e migração de `pointFunction` (`ASB-2026-R2-03`).
4. **Mocks de Runtime Mobile sem Exercitar `FileProvider` Real do Android (`test/tauri-native-bridge.test.js`)**:
   - Os testes da ponte nativa simulam `window.__ASBUILDO_ANDROID__` em Node, não detectando a ausência de `<external-files-path>` em `res/xml/file_paths.xml` frente ao `RustWebChromeClient.kt` gerado pelo Tauri Android (`ASB-2026-R2-05`).

---

## 4. Limitações Experimentais Registradas

1. Nenhum dispositivo Android físico ou trena física Mileseey D9 Pro esteve conectado por USB/BLE durante esta execução automatizada; as validações de hardware/JNI basearam-se na análise estática completa do código Kotlin/WinRT/Tuya e nas suítes determinísticas de protocolo.
2. Nenhuma operação de escrita ou teste de carga de memória (`384 MiB`) foi executada contra o cluster MongoDB Atlas de produção (`asbuildo`) ou contra a VPS ativa, preservando 100% da integridade operacional do ambiente produtivo.
