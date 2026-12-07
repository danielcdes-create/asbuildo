# 04 — Evidências de Validação Experimental, Gates e Reprodução Segura

- **Projeto:** Asbuildo (`v2.2.6`, commit `271c35199fc00ffd93f09591467ed7f24d76104d`, branch `master`)
- **Data da Execução:** `2026-12-07`
- **Ambiente Verificado:** Windows (`win32`), Node.js `v24.14.0`, npm `11.9.0`, `rustc 1.93.1 (01f6ddf75 2026-02-11)`, `cargo 1.93.1`, Python `3.14.3`
- **Política de Execução:**
  - **Zero modificações em código-fonte** (`git diff` nos arquivos rastreados permaneceu `0 bytes` durante toda a auditoria).
  - **Zero operações destrutivas ou mutações em banco de dados** (toda interação com o MongoDB Atlas `asbuildo` foi estritamente somente-leitura via `find`/`countDocuments`/`listCollections`/`$documents` in-memory).
  - **Zero contenção de CPU no Windows** (todos os comandos `npm`, `cargo` e `Playwright` foram executados em sequência estrita conforme `AGENTS.md` §1–§4).

---

## 1. Matriz de Comandos e Gates Automatizados Executados

| # | Gate / Comando Executado | Escopo | Duração | Status | Resultado Observado |
| :-: | :--- | :--- | :---: | :---: | :--- |
| 1 | `npm audit --json` | Árvore `package-lock.json` | `< 2s` | **WARN (1 Low)** | `1` vulnerabilidade **Low**: `minimatch@11.0.9` (`GHSA-3924-r96c-gp9w`, `CWE-1321`, CVSS `3.7`, `fixAvailable: true`) → `ASB-2026-24` |
| 2 | `npm run check:fast` | `pwa:check`, `eslint`, `prettier`, `typecheck:checkJs`, `test:py` | `3,03s` | **PASS (5/5)** | `pwa:check` (`0,17s`), `eslint` (`3,02s`), `prettier` (`1,45s`), `checkJs` em `177` arquivos `@ts-check` (`0,60s`), `test:py` (`2,72s`) |
| 3 | `npm run audit` | Catálogo metrológico e contratos de etapas | `< 2s` | **PASS** | `FAIL=0 WARN=0 INFO=2` (`587` etapas auditadas, `528` medidas) |
| 4 | `npm run review` | Revisão estrutural estática do repositório | `< 2s` | **PASS** | `FAIL=0 WARN=0 OK=71` |
| 5 | `npm run probe` | Integridade do bundle, grafo UI/Domínio e tamanho `app.js` | `< 2s` | **PASS** | `65/65` verificações aprovadas (`101` módulos `js/domain`, `36` módulos `js/ui`, `app.js = 3.390 bytes`) |
| 6 | `npm run test:unit` | Suíte unitária Node (`test/*.test.js` não-E2E) | `~28s` | **PASS** | `183` arquivos de teste executados em `4` workers isolados, `0` falhas |
| 7 | `npm run coverage` | Instrumentação V8 (`c8`) sobre `js/domain/**` | `~35s` | **PASS** | Statements **94,76%** (`54.556/57.567`), Branches **81,12%** (`14.890/18.355`), Functions **98,16%** (`2.138/2.178`), Lines **94,76%** |
| 8 | `cargo fmt --all -- --check` | Formatação workspace Rust servidor/core | `< 2s` | **PASS** | `0` divergências em `crates/asbuildo-core` e `asbuildo-server` |
| 9 | `cargo clippy --workspace --all-targets -- -D warnings` | Lint estático Rust servidor/core + testes | `~18s` | **PASS** | `0` warnings em todos os targets |
| 10 | `cargo test --workspace` | Testes unitários e contratos HTTP/Mongo Rust | `~14s` | **PASS (51/51)** | `19` (`asbuildo-core`) + `22` (`asbuildo-server` lib) + `8` (`http_contracts`) + `2` (`mongo_topologies`) = **51/51 OK** |
| 11 | `node scripts/stage-tauri-dist.mjs` | Staging read-check de ativos para `dist-tauri/` | `< 2s` | **PASS** | `233` ativos verificados (`0` alterados) |
| 12 | `cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check` | Formatação Rust desktop/mobile Tauri | `< 2s` | **PASS** | `0` divergências em `src-tauri/` |
| 13 | `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings` | Lint estático Tauri (`ble_engine`, `tuya_crypto`, `http_bridge`, `local_store`) | `~16s` | **PASS** | `0` warnings |
| 14 | `cargo test --manifest-path src-tauri/Cargo.toml --lib` | Testes criptográficos/protocolo Tuya BLE e store nativo | `~4s` | **PASS (4/4)** | **4/4 OK** (totalizando **55/55 testes Rust aprovados**) |
| 15 | `node --test --test-concurrency=1 test/rust-server-e2e.test.js test/security-privacy-e2e.test.js test/adversarial-audit-browser.test.js` | Playwright Chromium contra `target\debug\asbuildo-server.exe` | `38,2s` | **PASS (5/5)** | `E2E_EXIT=0`, `5/5` fluxos E2E de servidor Rust, privacidade e auditoria browser aprovados |
| 16 | `node scripts/audit-mongo.mjs` | Auditoria somente-leitura no MongoDB Atlas (`asbuildo`) | `~3s` | **FAIL (`EXIT=1`)** | `"ok": false`, **5 achados reais** na sessão `sess_1795354942748_twvtc4v` (`4` `measurement_asset_pending` + `1` `missing_media` em `clarified`) → `ASB-2026-13`, `ASB-2026-14` |
| 17 | `.\target\debug\asbuildo-server.exe --audit-mongo` | Auditoria somente-leitura do binário Rust no mesmo banco Atlas | `~3s` | **FAIL (`EXIT=1`)** | `"ok": false`, **apenas 4 achados** (`4` `measurement_asset_pending`), **omitindo o `missing_media` de `clarifiedPhotos`** → prova real em produção de `ASB-2026-13`! |

---

## 2. Análise Detalhada de Cobertura (`c8`) e Avaliação Crítica da Suíte de Testes

### 2.1. Métricas Reais de Cobertura (`npm run coverage`)

O gate `scripts/coverage-gate.mjs` instrumentou `101` módulos em `js/domain/**` durante a execução de `182` arquivos unitários (`255` arquivos totais de teste inventariados no repositório):

- **Statements / Lines:** `94,76%` (`54.556 / 57.567`)
- **Branches:** `81,12%` (`14.890 / 18.355`)
- **Functions:** `98,16%` (`2.138 / 2.178`)

**Módulos de `js/domain/` com menor cobertura de branches observada:**
1. `js/domain/textLimits.js` — **50,00%** branches
2. `js/domain/sessionSlopes.js` — **53,12%** branches
3. `js/domain/sessionHistory.js` — **55,96%** branches
4. `js/domain/voiceInput.js` — **58,46%** branches
5. `js/domain/spatialLayout.js` — **59,92%** branches (contém `unionCeilingPanels` → `ASB-2026-15`)
6. `js/domain/surveySketch.js` — **60,00%** branches
7. `js/domain/privacy.js` — **63,10%** branches
8. `js/domain/sessionLibrary.js` — **63,69%** branches
9. `js/domain/technicalDiagnostics.js` — **64,82%** branches
10. `js/domain/fieldPrefs.js` — **65,11%** branches (`68,35%` lines — efeitos diretos de DOM/WebAudio → `ASB-2026-25`)

### 2.2. Por que `183` arquivos unitários, `55` testes Rust e `94,76%` de cobertura não detectaram os achados `P0` e `P1`?

A auditoria avaliou criticamente a qualidade dos testes existentes (conforme Seção 7.2 do plano) e identificou **5 causas estruturais concretas**:

1. **Exclusão integral de `js/app/**` (`22.067` LOC) e `js/ui/**` (`15.420` LOC) do `c8` (`ASB-2026-25`):**
   - `scripts/coverage-gate.mjs:223` restringe `include: ['js/domain/**']`. Os controladores de sincronização (`libraryController.js` — `ASB-2026-05`, `ASB-2026-15`), o gerenciador de estado/wipe (`state.js`, `privacyHandlers.js`, `tauriNativeBridge.js` — `ASB-2026-07`), os handlers de mutação da UI sobre sessão congelada (`guideHandlers.js`, `reviewUi.js` — `ASB-2026-01`) e as views HTML (`reviewView.js` — `ASB-2026-08`) possuem **0% de cobertura instrumentada no gate `npm run coverage`**.
2. **Testes de segurança acoplados ao `dev-server.mjs` Node em modo `lanMode: false` (`ASB-2026-02`, `ASB-2026-25`):**
   - `test/adversarial-audit-2026-12-04.test.js` (`AUDIT-04`) validou o endurecimento Tailscale apenas contra o servidor Node de desenvolvimento com `lanMode: false` e sem realizar `GET /` prévio para obter `asbuildo_ai_session`. Nenhum teste em `asbuildo-server/tests/http_contracts.rs` exercitou a combinação real de produção `ASBUILDO_ALLOW_LAN=1` + `ASBUILDO_TAILSCALE_ALLOWED_USERS` + cookie `asbuildo_ai_session`.
3. **Mocks de MongoDB sem motor `$jsonSchema` (`ASB-2026-13`, `ASB-2026-23`, `ASB-2026-25`):**
   - Tanto `fakeSchemaDb` (`test/mongo-schema.test.js`) quanto `MockMongoServer` (`asbuildo-server/tests/mongo_topologies.rs`) simulam coleções em memória sem avaliar o validador `$jsonSchema` nas escritas, e os testes roundtrip de `clarifiedPhotos` sempre passavam `mediaDocs` preenchido (`includePhoto=true`), ocultando o descarte de `generation`/`resultHash` quando `mediaDocs = []`.
4. **Testes de invariantes em caminho feliz de projeto único:**
   - Os testes de aprovação de fabricação validavam mutações diretas via `recordTripleMeasure` no projeto ativo, mas nunca testavam mutação via `setSessionSettings`, mutação de `datum`/`workCondition` enquanto outro projeto da mesma sessão estava selecionado (`POC-DOM-02`), ou `mergeSessionBodies` multi-aba sobre sessão `frozen` (`SPLIT-BRAIN MERGE`).
5. **Ausência de testes de orçamento de memória sob `mem_limit: 192m`:**
   - Os testes de `MeasurementPhotoJobs` usavam PNGs sintéticos de 4×4 pixels (~100 bytes), jamais exercitando buffers reais de 12–16 MiB sob concorrência de `MAX_CONCURRENT_JOBS = 2` dentro do limite de container de 192 MiB (`ASB-2026-03`).

---

## 3. Evidências Somente-Leitura no Banco MongoDB Atlas (`asbuildo`)

Duas auditorias oficiais somente-leitura e uma agregação puramente em memória (`$documents` → `$match`, zero leituras de documentos privados e zero escritas) foram executadas:

### 3.1. Divergência Real Observada entre `audit-mongo.mjs` e `asbuildo-server --audit-mongo`

- **Contagens de documentos no banco `asbuildo`:**
  - `projects`: `4` · `sessions`: `1` (`278.859` bytes BSON) · `media`: `1` (`159.840` bytes BSON) · `mediaChunks`: `0` · `snapshots`: `24` · `catalog`: `1` · `sessionTombstones`: `30` · `sessionMutationGuards`: `12` · `measurementPhotoJobs`: `0`.
- **Saída de `node scripts/audit-mongo.mjs` (`EXIT=1`, `"ok": false`):**
  - Reportou **5 findings** na sessão `sess_1795354942748_twvtc4v`:
    - `4 × measurement_asset_pending` (`ma_*`, enviados pelo auto-sync enxuto sem raster → `ASB-2026-14`);
    - `1 × missing_media` para `kind: "clarified"`, `id: "clar_4b2cb49f-c6a6-4320-a52e-975e97710ada"` (`croqui-imagine-1.jpg`).
- **Saída de `.\target\debug\asbuildo-server.exe --audit-mongo` (`EXIT=1`, `"ok": false`):**
  - Reportou **apenas 4 findings** (`4 × measurement_asset_pending`), **omitindo silenciosamente o `missing_media` de `clar_4b2cb49f-c6a6-4320-a52e-975e97710ada`** porque `split_session_for_mongo` havia descartado `generation` e `resultHash` do stub e `join_session_from_mongo` → `hydrate_session` apagou `clarifiedPhotos` antes que `audit_mongo` verificasse a coleção `media` (`ASB-2026-13`).

### 3.2. Verificação Experimental Somente-Leitura de `multipleOf: 0.1` no Motor Real do MongoDB Atlas

Hipótese testada: se representações binárias IEEE-754 BSON Double de décimos de milímetro (`0.3`, `2450.1`, `2450.7`) violariam `$jsonSchema` `multipleOf: 0.1` no MongoDB Atlas, versus valores fora da grade de `0,1 mm` (`designMm: 1000.25`, `asBuiltMm: 1002.37`).

Executado `db.aggregate([{ $documents: cleanDocs }, { $match: VALIDATORS.sessions }, { $project: { _id: 1 } }])` em memória no servidor Atlas:

```json
{
  "tenth_2450_7":       { "verdict": "ACCEPTED",     "asBuiltMm": 2450.7,  "safeMm": 2450.7, "designMm": null },
  "tenth_0_3":          { "verdict": "ACCEPTED",     "asBuiltMm": 0.3,     "safeMm": 0.3,    "designMm": null },
  "safeMm_1000_06":     { "verdict": "ACCEPTED",     "asBuiltMm": 1000.1,  "safeMm": 1000.1, "designMm": null },
  "designMm_1000_25":   { "verdict": "REJECTED_121", "asBuiltMm": 1000,    "safeMm": 1000,   "designMm": 1000.25 },
  "raw_control_1002_37":{ "verdict": "REJECTED_121", "asBuiltMm": 1002.37, "safeMm": 2450.7, "designMm": null }
}
```

- **Conclusão científica:**
  1. A hipótese de falha em décimos IEEE-754 (`0.3`, `2450.7`) foi **refutada experimentalmente (`REF-01`)**: o motor MongoDB Atlas avalia `multipleOf` usando a representação decimal curta do `NumberDouble`.
  2. Em contrapartida, `designMm: 1000.25` (preservado por `normalizeDesignMm` e `hydrateSession` em `POC-DOM-06`) foi **confirmado como `REJECTED_121`** pelo validador real do Atlas (`ASB-2026-23`).

---

## 4. Provas de Conceito (PoCs) Isoladas Reproduzidas sem Modificar o Repositório

Todos os scripts de reprodução foram executados fora da árvore do projeto (em diretório `scratch/` temporário de auditoria), importando os módulos reais e testando o binário `asbuildo-server.exe` em subbloco efêmero com `DiskStore` temporário:

| ID do PoC | Achado Vinculado | Evidência Sintética Reproduzida (Saída Real) | Veredito |
| :--- | :---: | :--- | :---: |
| `POC-DOM-02` | `ASB-2026-01` | Trocar projeto ativo para `'whole'`, alterar `workCondition.floor = 'subfloor'` e `datum.originNote` e voltar ao projeto aprovado preservou `documentStatus: "frozen"` e `technicalReviewStatus: "approved_for_declared_purpose"` sob contrapiso alterado | **CONFIRMADO** |
| `POC-DOM-03` | `ASB-2026-01` | `setSessionSettings(frozenSession, { clearanceMm: 40, materialThicknessMm: 25 })` reduziu `suggestedWidthMm` de `2390 mm` para `2360 mm` (`cutPiecesChanged: true`) mantendo `documentStatus: "frozen"` e `fabricationApproval != null` | **CONFIRMADO** |
| `SPLIT-BRAIN MERGE` | `ASB-2026-01` | `mergeSessionBodies` multi-aba alterou `width_1` de `1800 mm` para `1720 mm` mantendo `documentStatus: "frozen"`: `exportHumanReport` omits selo (`humanTxtHasAprovadaParaFabricacao: false`, `readinessBlockers: ["review_changed_since_approval"]`), enquanto `evaluateSession.publication.status === "approved_for_fabrication"` (estampado no PDF/JSON!) | **CONFIRMADO** |
| `POC-B1-TAILSCALE-BYPASS` | `ASB-2026-02` | `asbuildo-server.exe` com `ASBUILDO_ALLOW_LAN=1`, `ASBUILDO_SYNC_TOKEN` configurado e `ASBUILDO_TAILSCALE_ALLOWED_USERS=admin@corp.ts.net`: `PUT /api/sync/sessions/...` sem cookie → `401`; após `GET /` (`200` + `Set-Cookie: asbuildo_ai_session`) + `Tailscale-User-Login: attacker@evil.ts.net` + `X-Forwarded-For: 203.0.113.9` → **`200 OK`** (escrita e `GET /api/sync/library` autorizados!) | **CONFIRMADO** |
| `POC-DOM-05` | `ASB-2026-04` | Prumo `[4, 8, 12]` (`recordedMm: 4`, `maxMagnitudeMm: 12`): `computeFocusedRigidBody` computou `plumbLossMm: 4` em vez de `12` (subestimação não-conservadora de `8 mm` no vão livre do móvel) | **CONFIRMADO** |
| `POC-SYNC-05` | `ASB-2026-06` | `mergeStoredSessionMedia(incomingWithoutWindow, prevWithWindowAndPhoto, { prune: false, merge: true })` ressuscitou `merged.measures.pro_window_1_width.asBuiltMm === 1200` mesmo após `delete incoming.measures.pro_window_1_width` e `proSequenceRemovedIds: ['proo_window_1']` | **CONFIRMADO** |
| `POC-FE-01` | `ASB-2026-08` | `renderWallPlumbPanelDom` (`js/ui/reviewView.js:244, 281`) injeta `activeSurveyProject(session).name` sem `escapeHtml(...)` dentro de `<div class="plumb-title">Desaprumo ${wallLabel}</div>` (XSS bloqueado pela CSP de `index.html`, mas HTML/CSS injection + DOM Clobbering ativos) | **CONFIRMADO** |
| `DB-SYNC-04 CLARIFIED` | `ASB-2026-13` | `splitSessionForMongo` produziu `stubKeys: ["id","fileName","addedAt","sourceIndex","sourceImageId"]`, `hasGeneration: false`, `hasResultHash: false` | **CONFIRMADO** |
| `DB-SYNC-06 CEILING` | `ASB-2026-15` | `reconcileSessionRevision(base, localEdited220, remoteUnchanged150)` reverteu `ceilingPanels[0].label` de `"Forro Editado Local"` para `"Forro Base"` (`lostLocalEdit: true`) | **CONFIRMADO** |
| `POC-DOM-04` | `ASB-2026-16` | `hydrateSession` no JS sobrescreveu `baseboard_1_height.safeMm = 75` (calculado pelo Rust como `MAX` de `[70, 75, 72]`) de volta para `70` (`MIN`) | **CONFIRMADO** |
| `POC-EXP-10` | `ASB-2026-18` | `exportDxfR12` com `$ACADVER = AC1009` + `$DWGCODEPAGE = ANSI_1252` decodificado como `windows-1252` produziu `[wall_1_length] Parede 1 â€” comprimento (Cint / perÃ­metro): projeto=3010 as-built=3000 Î”=-10 ! mm` | **CONFIRMADO** |
| `POC-VPS-DIRTY-BYPASS` | `ASB-2026-20` | `_verify_musl_binary_provenance` rejeitou binário ELF `musl` de commit antigo com árvore limpa (`rejectedWhenClean: true`), mas **aceitou o mesmo binário obsoleto** assim que `app.js` foi editado sem commit (`acceptedStaleBinaryWhenDirty: true`) | **CONFIRMADO** |
| `POC-SEC-FQDN` | `ASB-2026-22` | `isPrivateOrLocalHostname('localhost.') === false` e `isPrivateOrLocalHostname('nas.local.') === false` | **CONFIRMADO** |
| `POC-DOM-06` | `ASB-2026-23` | `normalizeDesignMm('1000,25') === 1000.25`, preservado por `hydrateSession` e rejeitado com erro `121` pelo `$jsonSchema` real do MongoDB Atlas | **CONFIRMADO** |

---

## 5. Limitações Experimentais Declaradas com Transparência

Em estrita observância às diretrizes de segurança operacional e não-destrutividade desta auditoria:

1. **Hardware físico Bluetooth BLE (Tuya D9) e dispositivo físico Android:** Não havia trena física Tuya D9 nem smartphone Android conectado via ADB ao host durante a auditoria. Os achados `ASB-2026-11` (criptografia/scanner BLE) e `ASB-2026-07` / `ASB-2026-09` (bridge Tauri/Android) foram validados por **evidência estática conclusiva** linha a linha em `src-tauri/src/{tuya_crypto.rs,ble_engine.rs,local_store.rs,http_bridge.rs,lib.rs}` e `AsbuildoAndroidBridge.kt` + execução dos `4/4` testes unitários de protocolo em `src-tauri`.
2. **Container Linux com `mem_limit: 192m` e VPS de Produção:** Nenhum teste de estresse de memória ou tráfego foi disparado contra a VPS real nem contra a API paga da xAI. O orçamento de memória de `ASB-2026-03` (`~193,3 MiB` por worker `MeasurementPhotoJobs` vs `192 MiB` do `docker-compose.yml:11`) foi demonstrado matematicamente a partir das alocações simultâneas exatas em `asbuildo-server/src/photo_jobs.rs` e `services/xai.rs`.
3. **Mutação em MongoDB Atlas:** Nenhuma escrita (`insert`, `update`, `delete`, `createIndex` ou `collMod`) foi executada no banco `asbuildo` configurado no `.env`; todas as validações contra o Atlas foram 100% somente-leitura.
