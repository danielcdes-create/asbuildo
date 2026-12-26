# Catálogo de Achados — Asbuildo `v2.3.4` (`409c7cb`)

Todos os achados abaixo foram submetidos à **Fase 2 (Revisão Cética Adversarial Independente)**, deduplicados por causa-raiz e validados contra `docs/CONTRATOS-OPERACIONAIS.md`.

---

## Severidade `P1` — Alto (`5` achados, 100% reproduzidos)

### `ASB-24-01`
- **Severidade:** `P1` Alto | **Confiança:** `[Reproduzido]` | **Origem:** `[Novo]` | **Eixo:** 1
- **Localização:** `js/domain/validationEngine.js:1265-1370` (`reportedQuantities`), `js/domain/validationEngine.js:1986-2004` (`existingSemanticSections`), consumidos em `js/domain/export.js:481-482, 782, 815-835, 1915`.
- **Contrato / Invariante violado:** Isolamento multi-projeto nas exportações (`docs/CONTRATOS-OPERACIONAIS.md`: *"Cada projeto iniciado tem ID, nome, objetivo, medidas e situação próprios"*).
- **Cenário concreto & PoC:**
  - `reportedQuantities(session)` e `existingSemanticSections(session)` iteram todo `session.measures` sem filtrar `id` pelo escopo ativo (`whole` vs `target_<activeId>`).
  - **PoC (`node --input-type=module`):** Em sessão com `Nicho A` (`width_1=1200`, `baseboard_height=80`, `plumb=6`, `diagonal_a=2200`) e projeto ativo `Cortina B` (`curtain`, apenas `width_1=1800`):
    - `exportCadBimJson(s).validation.quantities_confirmed` retornou `{"wall":0,"width":2,"door":0,"window":0,"pillar":0,"ceiling_drop":0,"floor_pair":0,"wall_plumb":1,"curtain":0,...,"baseboard":1,"custom":0}` (contabilizou entidades do `Nicho A`).
    - `exportHumanReport(s)` em `Cortina B` imprimiu `target_<nicheId>::plumb` na seção de desaprumo (`repB leaks niche plumb id: true`).
- **Impacto prático:** Relatórios TXT e arquivos `cad-bim.json` de um projeto focado contaminam quantitativos e seções de desaprumo/diagonais com medições de outros projetos do mesmo cômodo.
- **Correção mínima recomendada:** Filtrar `session.measures` pelo escopo ativo dentro de `reportedQuantities` e `existingSemanticSections` (aceitar apenas `target_<activeId>::*` / `target_<activeId>_*` quando focado; excluir `target_*` quando `whole`).
- **Teste recomendado:** Regressão em `test/` garantindo que `exportCadBimJson` e `exportHumanReport` de projeto focado não contabilizem nem imprimam medidas/prumos de projetos irmãos.

---

### `ASB-24-02`
- **Severidade:** `P1` Alto | **Confiança:** `[Reproduzido]` | **Origem:** `[Legado Aberto: ASB-2026-01, ASB-2026-R2-01, ASB-01]` | **Eixo:** 1
- **Localização:** `js/domain/documentState.js:750-766` (`projectSummary` dentro de `computeFabricationContentSignature`) vs `js/domain/surveyProjects.js:689, 705` (`structuralKeys`).
- **Contrato / Invariante violado:** Invariante de congelamento (`ASB-01`, `docs/CONTRATOS-OPERACIONAIS.md`: alterações estruturais/geométricas em projeto congelado devem invalidar a assinatura e reabrir a revisão).
- **Cenário concreto & PoC:**
  - Embora `updateSurveyProject` liste `circulationParams` em `structuralKeys`, a reconciliação 3-vias (`reconcileFrozenProjectsAfterMerge` em `documentState.js:814-913`) depende exclusivamente de `computeFabricationContentSignature`. Como `projectSummary` (`L750-766`) omite `circulationParams`, divergências de circulação frontal passam despercebidas no merge.
  - **PoC (`node --input-type=module`):** Projeto `sink` congelado (`documentStatus: 'frozen'`), com `circulationParams` alterado na réplica para `{ minRequiredCirculationMm: 1200, remainingSpaceMm: 450, meetsRequirement: false }` e reconciliado via `reconcileFrozenProjectsAfterMerge(mutated, [frozen], 'session_merge')`:
    - `sigEqual: true`, `reconciled docStatus: frozen`, `still frozen: true`.
- **Impacto prático:** Em reconciliação multi-dispositivo/sync, alteração crítica que torna a circulação frontal reprovada mantém o selo `frozen` na revisão consolidada.
- **Correção mínima recomendada:** Incluir `circulationParams: projRec.circulationParams ?? null` em `projectSummary` dentro de `computeFabricationContentSignature` (`js/domain/documentState.js:762`).
- **Teste recomendado:** Teste unitário em `test/` provando invalidação de `computeFabricationContentSignature` e rebaixamento `frozen -> draft` em `reconcileFrozenProjectsAfterMerge` quando `circulationParams` muda.

---

### `ASB-24-03`
- **Severidade:** `P1` Alto | **Confiança:** `[Reproduzido]` | **Origem:** `[Legado Aberto: ASB-2026-14]` | **Eixo:** 2
- **Localização:** `scripts/mongo-store.mjs:348, 406-412, 679-684`; `scripts/sync-store.mjs:490, 539-549` *(backend Rust em `asbuildo-server/src/db.rs:1770-1778, 2418` e `disk_store.rs:656-667` já corrigido)*.
- **Contrato / Invariante violado:** `ASB-2026-14` / `docs/CONTRATOS-OPERACIONAIS.md` (tombstones irreversíveis de mídia) e paridade ACID Rust ↔ Node.
- **Cenário concreto & PoC:**
  - Quando um `PUT /api/sync/sessions/:id` remove foto cotada (`deletedMedia` com `kind: 'measurementOriginal'`/`'measurementImagine'`), `mongo-store.mjs:348` e `sync-store.mjs:490` passam `prev?.body`/`previous` sem aplicar `applyDeletedMedia` para `mergeMeasurementPhotoState` e não re-aplicam `applyDeletedMedia` após o merge. Os assets/linhas de mídia são removidos do disco/coleção `media`, mas o corpo de `sessions` ressuscita `mp_1` e `asset_1` com status eterno `pending`.
  - Além disso, `mongo-store.mjs:680` (`putMeasurementAsset`) consulta `{ _id: row._id }` em vez de `{ sessionId, assetId }`, falhando com erro bruto `E11000` (HTTP `500`) em vez de `409 Conflict` se houver mudança de `kind`.
  - **PoC (`node --input-type=module`):**
    - `sync-store.mjs`: `r1: true, r2: true, asset_1 resurrected: true, mp_1 resurrected: true, avail: {"asset_1":"pending"}`
    - `mongo-store.mjs`: `mr1: true, mr2: true, asset_1 resurrected: true, mp_1 resurrected: true, avail: {"asset_1":"pending"}`
- **Impacto prático:** Ressurreição silenciosa de fotos cotadas excluídas, assets fantasmas `pending` permanentes e erro `500` em `putMeasurementAsset` quando o ambiente/teste utiliza os adaptadores Node.
- **Correção mínima recomendada:** Aplicar `applyDeletedMedia` com todos os tombstones antes e depois de `mergeMeasurementPhotoState` em `mongo-store.mjs` e `sync-store.mjs`; alterar `media.findOne` em `mongo-store.mjs:680` para `{ sessionId, assetId }` espelhando `db.rs:2418-2429`.
- **Teste recomendado:** Regressões em `test/sync-store.test.js` e `test/mongo-store.test.js` cobrindo exclusão de `measurementOriginal`/`measurementImagine` sob `merge` e colisão `(sessionId, assetId)` com `kind` distinto (`409`).

---

### `ASB-24-04`
- **Severidade:** `P1` Alto | **Confiança:** `[Reproduzido]` | **Origem:** `[Legado Aberto: ASB-2026-07]` | **Eixos:** 2, 4
- **Localização:** `js/app/adapters/networkAdapter.js:428, 526, 552-558`; `js/app/controllers/libraryController.js:788-790, 1311-1313, 1743-1745, 1835-1896`; `js/app/shell/domShell.js:1708`.
- **Contrato / Invariante violado:** `ASB-2026-07` / `docs/CONTRATOS-OPERACIONAIS.md` (*Limpeza de privacidade*: limpeza total é soberana sobre tarefas em voo).
- **Cenário concreto & PoC:**
  1. `putSyncSession` (`networkAdapter.js:428, 526`) não captura `wipeEpoch` antes do `PUT`. Se o operador acionar limpeza total enquanto a requisição está em trânsito, a resposta `200 OK` chama `await bases.putSyncBase(id, fullLocalSession, ...)` (`L554`), que lê a nova época já pós-wipe e regrava a sessão inteira em `syncBases` (IndexedDB e `sync-bases/*.json` no Tauri): `[PoC E2-02] syncBases size after wipe: 1, has wiped session: true`.
  2. Em `libraryController.js:788-790, 1311-1313, 1743-1745, 1895` (`importLibraryBackup`, `pullSessionById`, `pullFromSync`, `syncSnapshots`) e `domShell.js:1708`, `await prepareLegacyMedia(...)` é executado antes ou sem guarda `isWiped()`, gravando ativos legados após o wipe sob a nova época: `[PoC E4-03] isWiped: true, putLegacyAsset calls post-wipe: 1`.
  3. Nos laços de `syncSnapshots` (`libraryController.js:1835-1894`), não há checagem `isWiped()` após cada `await`.
- **Impacto prático:** Ressurreição silenciosa de levantamentos e fotos em armazenamento local e nativo após o usuário confirmar a limpeza total de privacidade.
- **Correção mínima recomendada:** Capturar `startEpoch = getMediaWipeEpoch()` no início de `putSyncSession` e abortar antes de `bases.putSyncBase` / `photoTransfer.acknowledge` se divergir; mover `if (isWiped()) return ...` para **antes** de cada `prepareLegacyMedia(...)`, entre iterações de `syncSnapshots` e no listener `storage` de `domShell.js:1708`.
- **Teste recomendado:** Testes de corrida assíncrona em `test/` simulando `wipe()` durante `PUT` em trânsito e durante `sanitizeSessionMedia` antes de `prepareLegacyMedia`.

---

### `ASB-24-05`
- **Severidade:** `P1` Alto (Pipeline CI/CD; impacto nulo em runtime de produção) | **Confiança:** `[Reproduzido]` | **Origem:** `[Regressão: ASB-2026-24]` | **Eixo:** 6
- **Localização:** `.github/workflows/ci.yml:178, 555-583`, `package.json:51`, `package-lock.json`.
- **Contrato / Invariante violado:** Integridade do pipeline CI/CD (`release-gate` exige `static-smoke == success`).
- **Cenário concreto & PoC:**
  - `npm audit --omit=dev` retorna `0` vulnerabilidades (não há impacto de runtime no servidor Rust nem no frontend PWA).
  - Porém, `.github/workflows/ci.yml:178` executa `npm audit --audit-level=moderate` sem `--omit=dev`. Na linha de base (`npm audit --json`), retorna **`exit 1`** por `mongodb@6.21.0` (`critical` `GHSA-qmhq-mh7j-xr7c`, `high` `GHSA-77w5-j825-v4qm`, `moderate` `GHSA-c5cf-gf4q-92vj`) e `semver` (`moderate` `GHSA-rfgr-cjwv-66j6`) em `devDependencies`.
- **Impacto prático:** Todo push ou tag de release falha no job `static-smoke` e bloqueia o `release-gate` no GitHub Actions.
- **Correção mínima recomendada:** Atualizar `mongodb` em `devDependencies` (`package.json`) para `^7.9.0` (ou `^8.x` compatível com `scripts/mongo-*.mjs`) e atualizar `semver` no `package-lock.json`, verificando `npm audit --audit-level=moderate` com saída `0`.
- **Teste recomendado:** `npm audit --audit-level=moderate` + `npm run test:unit` nos testes Mongo (`test/mongo-*.test.js`).

---

## Severidade `P2` — Médio (`14` achados)

### `ASB-24-06`
- **Severidade:** `P2` Médio *(recalibrado `P1 -> P2` em `REF-24-04`)* | **Confiança:** `[Estático Conclusivo]` | **Origem:** `[Legado Aberto: ASB-2026-16, ASB-2026-R2-03, ASB-07]` | **Eixos:** 1, 2, 4
- **Localização:** `crates/asbuildo-core/src/session.rs:1214-1265` (`hydrate_session`), `1876-1957` (`effective_safe_mm`), `2007-2165` (`is_obstacle_extent_measure_id`).
- **Contrato / Invariante violado:** Paridade `crates/asbuildo-core` ↔ `js/domain/` e contrato `ASB-07` (`safeMm` em recoleta sem exceção).
- **Cenário concreto:** (1) `hydrate_session` (executada em produção em `PUT /api/sync/sessions/:id` e `local_store.rs`) grava `safeMm = floor_tenth_mm(min_mm)` em `needs_recollect && has_all_readings` mesmo sem `spreadAccepted: true`, enquanto JS `sessionMeasures.js:1540` preserva `null`; (2) `effective_safe_mm` (sem chamadores fora de testes hoje) ignora `spreadAccepted`, usa `fallback_ref` quando `safeMm == null` e ignora `geometricRole` explícito; (3) `is_obstacle_extent_measure_id` omite `sink_\d+_outer`, `(drain|gas_valve|water_valve|water_tap|other)_\d+_*`, `pro_(drain_point|gas_valve|water_valve|water_tap|other)_\d+_*`, `pro_counter_\d+_slab_thickness`, tokens de `sinkAssembly.js:788` (`backsplash`, `rim`, `apron`, `faucet`, `obstacle`, `wall_support`, `drain_point`, `water_point`, `thickness`) e testa `id.starts_with(...)` em vez de `field.starts_with(...)` em `2033, 2037, 2129, 2132` (quebrando `target_<pid>::pro_*`).
- **Impacto prático:** Materialização prematura de `safeMm` no banco durante sync em recoletas reprovadas e divergência metrológica latente em `asbuildo-core`.
- **Correção mínima recomendada:** Exigir `spreadAccepted == true` em `hydrate_session` e `effective_safe_mm`; respeitar `geometricRole` e `safeMm != null`; normalizar prefixos em `is_obstacle_extent_measure_id` sobre `field` e cobrir todos os padrões faltantes.
- **Teste recomendado:** Vetores de paridade cruzada JS ↔ `cargo test` cobrindo `needsRecollect` sem `spreadAccepted`, `target_<pid>::pro_*` e todos os subtipos de pia/obstáculos.

---

### `ASB-24-07`
- **Severidade:** `P2` Médio | **Confiança:** `[Estático Conclusivo]` | **Origem:** `[Legado Aberto: ASB-2026-19]` | **Eixos:** 2, 4
- **Localização:** `crates/asbuildo-core/src/session.rs:744-964, 1844-1848` vs `js/domain/surveyProjects.js:75-165, 390-420`.
- **Contrato / Invariante violado:** Paridade 1:1 `asbuildo-core` ↔ `js/domain` na hidratação de projetos.
- **Cenário concreto:** (1) `normalize_survey_projects` (`L902-915`) aceita `raw_status == "completed"` sem recalcular `completionSignature` nem rebaixar para `in_progress` quando alterado; (2) `L869` usa `openingCount > 0` para promover projetos focados (`curtain`/`blind` iniciam com `openingCount: 1`), enquanto JS restringe a `kind === 'room'`; (3) `has_room_evidence`/`has_proj_evidence` e `measure_entry_has_evidence` omitem `notes`, `measureConflicts`, `evidenceRef`, `attachments` e `hydrate_session` não poda `measureConflicts` de `surveyProjectRemovedIds`/`wholeResetAt`.
- **Impacto prático:** Transição indevida `started -> in_progress` no sync de `curtain`/`blind`, falha de reabertura em projetos concluídos editados e persistência de conflitos de projetos excluídos.
- **Correção mínima recomendada:** Espelhar cálculo de `completionSignature`, restringir `openingCount > 0` a `is_whole`, incluir campos faltantes de evidência e podar `measureConflicts` excluídos em `session.rs`.
- **Teste recomendado:** Vetores cruzados JS ↔ Rust para ciclo de vida de projetos `curtain`/`blind`, edição pós-`completed` e `surveyProjectRemovedIds`.

---

### `ASB-24-08`
- **Severidade:** `P2` Médio | **Confiança:** `[Estático Conclusivo]` | **Origem:** `[Regressão: ASB-2026-R2-19, ASB-2026-28]` | **Eixo:** 3
- **Localização:** `asbuildo-server/src/security.rs:437-477` (`SessionTokenRing::current` e `matches`).
- **Contrato / Invariante violado:** `ASB-2026-R2-19` — janela de graça na rotação de `asbuildo_ai_session` a cada `28_800 s` (8h).
- **Cenário concreto:** Em `current()` (`L437-452`), após entrar no ramo `now.duration_since(st.rotated_at) >= 28_800`, define `prev_issued_at = st.rotated_at` (`L440`) e testa `if now.duration_since(prev_issued_at) < 28_800` (`L442`) — condição sempre falsa, zerando `st.previous = None` em 100% das rotações. Em `matches()` (`L461-465`), atribui `st.previous = None` diretamente.
- **Impacto prático:** Clientes com aba aberta há `>= 8h` perdem autorização instantaneamente na rotação, gerando `401` em `/api/sync/*` sob `SyncAuthMode::Session` e reinício de bucket no `RateLimiter`.
- **Correção mínima recomendada:** Unificar rotação em `rotate_if_needed_locked(&mut st, now)`, gravando `st.previous = Some((old, now))` (instante da rotação) e expirando pela duração da janela de graça.
- **Teste recomendado:** Teste unitário Rust avançando `Instant`/`MockClock` em `>= 28_800 s` verificando que `previous` permanece válido durante a janela de graça e expira após.

---

### `ASB-24-09`
- **Severidade:** `P2` Médio | **Confiança:** `[Estático Conclusivo]` | **Origem:** `[Legado Aberto: AUDIT-11]` | **Eixo:** 3
- **Localização:** `asbuildo-server/src/routes/sync.rs:38-58` (`sync_unauth_discriminator`); `scripts/dev-server.mjs:1955-1967` (`checkSyncUnauthRateLimit`).
- **Contrato / Invariante violado:** `AUDIT-11` / proteção anti-força-bruta em `ASBUILDO_SYNC_TOKEN` e paridade com `rate_limit_subject_key_verified_with_ring` (`security.rs:765-799`).
- **Cenário concreto:** Quando `peer_ip` é loopback, ambas as funções aceitam `x-forwarded-for` / `tailscale-user-login` como chave do bucket sem verificar `is_tailscale_host(host)` nem `is_trusted_tailscale_user_request_with_policy`. Variar `X-Forwarded-For` a cada tentativa em loopback evita o `429` e esgota os `2048` slots do `RateLimiter` (ou cresce `syncUnauthBuckets` sem teto no Node).
- **Impacto prático:** Bypass do rate limiter contra força bruta local/via proxy não confiável de `ASBUILDO_SYNC_TOKEN`.
- **Correção mínima recomendada:** Aplicar o mesmo critério de `rate_limit_subject_key_verified_with_ring` em `sync_unauth_discriminator` e `checkSyncUnauthRateLimit`, e impor teto em `syncUnauthBuckets` no Node.
- **Teste recomendado:** Contrato HTTP em `http_contracts.rs` enviando `X-Forwarded-For` variável em `Host: 127.0.0.1` e exigindo bloqueio `429` no mesmo bucket.

---

### `ASB-24-10`
- **Severidade:** `P2` Médio | **Confiança:** `[Estático Conclusivo]` | **Origem:** `[Legado Aberto: ASB-2026-12, ASB-19]` | **Eixos:** 2, 3
- **Localização:** `js/app/adapters/networkAdapter.js:247-299`; `js/app/controllers/measurementPhotoController.js:318-360`; `asbuildo-server/src/services/photo_jobs.rs:888-906, 936-949`; `scripts/measurement-photo-jobs.mjs:572-588`; `asbuildo-server/src/disk_store.rs:1127-1185`; `scripts/sync-store.mjs:813-835`.
- **Contrato / Invariante violado:** `ASB-2026-12` (retenção de disco na fila `PhotoJobManager`) e `ASB-19` (GC 24h de mídia `staged`).
- **Cenário concreto:** (1) Cliente nunca chama `POST /api/ai/measurement-photo-jobs/:request_id/ack` após gravar o croqui; (2) `sweep_expired_batch` / `sweepExpiredBatch` apagam `ready_deadlines` antes de confirmar `remove_rasters` e `write_record` (deixando rasters órfãos em erro transitório de I/O) e Node omite cota global de `256 MiB`; (3) `DiskStore` e `sync-store.mjs` não gravam `addedAt` nem podam assets `staged > 24h` (só Mongo faz).
- **Impacto prático:** Retenção desnecessária de rasters de até `28 MiB`/job e acúmulo sem teto de uploads `staged` abandonados nos backends em disco.
- **Correção mínima recomendada:** Adicionar `ackMeasurementPhotoJob` no `networkAdapter.js` e invocá-lo após `save(...)` em `measurementPhotoController.js:358`; atualizar `ready_deadlines` só após remoção/gravação bem-sucedida; portar cota `256 MiB` para Node e GC `staged > 24h` para `DiskStore`/`sync-store.mjs`.
- **Teste recomendado:** Testes de ciclo de vida de job com `/ack` no cliente e poda de `staged > 24h` em `DiskStore`/`sync-store.mjs`.

---

### `ASB-24-11`
- **Severidade:** `P2` Médio | **Confiança:** `[Estático Conclusivo]` | **Origem:** `[Legado Aberto: ASB-2026-R2-16, ASB-2026-28]` | **Eixo:** 2
- **Localização:** `scripts/audit-mongo.mjs:174-200, 223, 265, 352, 370, 424`; `asbuildo-server/src/db.rs:696-703, 885-1100, 2253-2315`; `scripts/mongo-store.mjs:629-656`; `scripts/ensure-mongo.mjs:375`.
- **Contrato / Invariante violado:** `ASB-2026-R2-16`, `docker-compose.yml:7` (`mem_limit: 384m`) e higiene de índices (`ASB-2026-28`).
- **Cenário concreto:** (1) `scripts/audit-mongo.mjs:193-198` materializa `sessions` (com `body` inteiro), `projects` e `snapshots` via `.toArray()`; (2) `db.rs::audit_mongo` omite 7 checagens presentes no auditor Node (`unreferenced_media`, `project_room_summary_mismatch`, `media_size_mismatch`, `embedded_conflict_media`, `session_id_mismatch`, `session_stage_mismatch`, `session_version_mismatch`); (3) `deleteSnapshot` cria tombstones permanentes em `snapshots` sem teto/TTL mesmo para IDs nunca existentes (`!previous`), e o índice redundante `snapshots_savedAt` permanece junto a `snapshots_active_saved`.
- **Impacto prático:** Risco de OOM no `audit-mongo.mjs`, cegueira parcial de `--audit-mongo` no Rust e crescimento ilimitado de `snapshots` por deletes repetidos.
- **Correção mínima recomendada:** Usar cursores streaming com projeções enxutas em `audit-mongo.mjs`; portar as 7 checagens para `db.rs::audit_mongo`; limitar/expirar tombstones de `deleteSnapshot` para IDs inexistentes e remover `snapshots_savedAt` redundante.
- **Teste recomendado:** Teste comparativo entre `audit-mongo.mjs` e `asbuildo-server --audit-mongo` cobrindo as 7 anomalias e teto de tombstones em `deleteSnapshot`.

---

### `ASB-24-12`
- **Severidade:** `P2` Médio | **Confiança:** `[Reproduzido]` | **Origem:** `[Novo]` | **Eixos:** 1, 5
- **Localização:** `js/ui/reviewView.js:217`; `js/domain/export.js:908, 3473`.
- **Contrato / Invariante violado:** `docs/CONTRATOS-OPERACIONAIS.md` (*Valor seguro*: leituras brutas e estatísticas observadas permanecem exatas sem arredondamento de grade).
- **Cenário concreto & PoC:** `reviewView.js:217` fixa `(mm) => String(mm) + ' mm'` ignorando `unit`/`locale`, enquanto `exportHumanReport` (`export.js:908`) e `buildIllustratedReportHtml` (`export.js:3473`) aplicam `precisionMm` sobre dimensões observadas do Conjunto da Pia (`sinkAssembliesReport*`).
  - **PoC (`node --input-type=module`):** Sessão em `cm`, `precisionMm: 10`, espessura real `24 mm` (`2,4 cm`): `[PoC E1-04] txtHas2cm: true, uiHas24mm: true, pdfHas2cm: true` (perda de `4 mm` frente a `2,4 cm` da tabela principal do mesmo PDF).
- **Impacto prático:** Valores e unidades conflitantes entre a tela Revisão (`24 mm`), tabela principal do PDF (`2,4 cm`) e detalhamento da pia (`2 cm`).
- **Correção mínima recomendada:** Formatar em `reviewView.js:217`, `export.js:908` e `export.js:3473` com `(mm) => formatLinear(mm, { ...s, applyPrecision: false, preserveSubMm: true })`.
- **Teste recomendado:** Teste de paridade UI/TXT/PDF em `cm` + `precisionMm: 10` para conjunto da pia.

---

### `ASB-24-13`
- **Severidade:** `P2` Médio | **Confiança:** `[Estático Conclusivo]` | **Origem:** `[Novo]` | **Eixo:** 4
- **Localização:** `src-tauri/src/lib.rs:132, 324`; `src-tauri/src/ble_engine.rs:269-360, 971`.
- **Contrato / Invariante violado:** Limpeza total de privacidade (`asbuildo_privacy_wipe_all`) deve encerrar conexões BLE ativas ou em estabelecimento e impedir `ble-state` conectado pós-wipe.
- **Cenário concreto:** `connect_windows_or_prepare_android` (`ble_engine.rs:269`) aguarda até ~12 s em `WinRtBleConnection::connect_d9(...)` enquanto `self.inner` ainda é `None`. Se `asbuildo_privacy_wipe_all` chamar `state.ble.disconnect(&app).await` durante o scan, `disconnect_with_sink` encontra `None` e retorna; ao finalizar o scan, `self.inner` é populado e a conexão conclui handshake pós-wipe.
- **Impacto prático:** Sessão BLE GATT ativa em memória e evento de conexão emitido após confirmação de limpeza total.
- **Correção mínima recomendada:** Adicionar `ble_wipe_epoch: AtomicU64` incrementado no `disconnect`/wipe e checado após `connect_d9(...)`, fechando imediatamente a conexão se a época mudou.
- **Teste recomendado:** Teste unitário Rust em `ble_engine.rs` simulando incremento de época durante janela de conexão.

---

### `ASB-24-14`
- **Severidade:** `P2` Médio *(precisado em `REF-24-02`)* | **Confiança:** `[Reproduzido]` | **Origem:** `[Novo]` | **Eixo:** 5
- **Localização:** `js/app/controllers/proSequenceController.js:44-53, 59-70, 74-80, 98-130, 213-250, 261-265, 274-298, 304-322, 324-350, 352-379, 382-402`; `js/app/shell/guideHandlers.js:2324-2335, 2656-2658`; `js/app/shell/scopeControls.js:187-196, 206-219, 294-298`; `js/app/shell/reviewUi.js:1779-1848, 1946-1953`.
- **Contrato / Invariante violado:** `docs/CONTRATOS-OPERACIONAIS.md` (*Navegação*: ações de campo/revisão *"só mudam a UI após persistência bem-sucedida; falha reverte o store e pede retry/export"*).
- **Cenário concreto & PoC:** Embora `api.persist()` no shell DOM exiba o banner de erro (`REF-24-02`), os 14 mutadores de `proSequenceController.js`, `onInstrumentChipDom`, `onTradeExtraChangeDom`, `scopeControls.js` e `keepAlertReference` / `discardAlertMeasure` / `onAddSlope` em `reviewUi.js` não revertem `store` quando `persist()` retorna `{ ok: false }` e ainda executam navegação / toasts de sucesso.
  - **PoC (`node --input-type=module`):** `ctrl.onAddWall()` com `persist: () => ({ ok: false, error: 'QuotaExceededError' })` resultou em: `proSequence.length after failed persist: 1`, `navigated: pro_wall_1_length`.
- **Impacto prático:** UI e memória avançam exibindo parede/inclinação/alerta mantido como salvo mesmo com falha de gravação, perdendo alterações ao recarregar.
- **Correção mínima recomendada:** Salvar `previous = getSession()` antes da mutação e restaurar `store.setState({ session: previous })` quando `persist()?.ok === false`, abortando navegação e toasts de sucesso.
- **Teste recomendado:** Testes unitários dos controladores simulando `persist: () => ({ ok: false })` exigindo rollback integral do store.

---

### `ASB-24-15`
- **Severidade:** `P2` Médio | **Confiança:** `[Estático Conclusivo]` | **Origem:** `[Regressão: AUDIT-17]` | **Eixo:** 5
- **Localização:** `index.html:3398-3448`; `js/domain/i18n.js:2003-2023`; `js/app/shell/domShell.js:1363, 1412-1467, 1761, 1828`; `js/app/shell/reviewUi.js:1881`.
- **Contrato / Invariante violado:** `AUDIT-17` / coerência de rótulos dinâmicos nativos Windows/Android em Ajustes.
- **Cenário concreto:** `wireNativeOtaSettings()` (`domShell.js:1761`) preenche `#native-runtime-badge`, `#btn-ota-install` e `#btn-native-fullscreen` conforme o runtime real. Porém, `renderIntake` (`domShell.js:1363`), `renderReview` (`reviewUi.js:1881`) e mudança em `#cfg-locale` (`domShell.js:1828`) invocam `applyChromeI18n()`, que sobrescreve todo `[data-i18n]` com o texto estático genérico (revertendo botão `.exe` para *"Baixar e instalar APK verificado"* e badge para *"verificando ambiente…"*).
- **Impacto prático:** Rótulos errados de plataforma/OTA em Ajustes nos apps nativos Windows e Android após navegar ou trocar idioma.
- **Correção mínima recomendada:** Remover `data-i18n` dos 3 elementos dinâmicos ou re-invocar `syncNativeOtaLabels(locale)` imediatamente após `applyChromeI18n()`.
- **Teste recomendado:** Teste em `test/` simulando runtime Windows nativo -> `renderReview()`/`applyChromeI18n()` e verificando preservação do texto `.exe`.

---

### `ASB-24-16`
- **Severidade:** `P2` Médio | **Confiança:** `[Reproduzido]` | **Origem:** `[Legado Aberto: ASB-2026-R2-20]` | **Eixo:** 5
- **Localização:** `index.html:1626, 1634, 1642, 1989` vs `js/domain/uiSystemText.js`; `js/ui/helpView.js:8-347`; `js/ui/{wallPositionView,sinkAssemblyView,spatialElementsView,photoThumbs}.js`; `js/ui/surveyProjectView.js:146-148`; `js/app/shell/{guideHandlers,scopeControls,surveyProjectUi}.js`.
- **Contrato / Invariante violado:** `docs/CONTRATOS-OPERACIONAIS.md` (*Idioma*: suporte consistente PT-BR/EN-US em controles de sistema e campo).
- **Cenário concreto & PoC:**
  - **PoC (`node --input-type=module`):** `systemText('Traseira', 'en-US') -> 'Traseira'`, `'Dianteira' -> 'Dianteira'`, `'Tripé' -> 'Tripé'`, `'Foto geral do ambiente' -> 'Foto geral do ambiente'`.
  - Os `24/24` tópicos de `helpView.js` chamam `systemText(...)` sem entrada `en-US` em `uiSystemText.js`, e as views de posição 3D, pia, contatos compartilhados e miniaturas permanecem em português.
- **Impacto prático:** Operadores configurados para `en-US` recebem botões da trena D9, ajuda e telas técnicas em português.
- **Correção mínima recomendada:** Completar `uiSystemText.js` para as 4 strings de `index.html` e tópicos de `helpView.js`, aplicando `uiText`/`systemText`/`tr` nas views e handlers listados.
- **Teste recomendado:** Gate automatizado verificando cobertura `en-US` para 100% dos `data-system-text` de `index.html` e chaves de `helpView.js`.

---

### `ASB-24-17`
- **Severidade:** `P2` Médio | **Confiança:** `[Reproduzido]` | **Origem:** `[Legado Aberto: ASB-2026-01]` | **Eixo:** 5
- **Localização:** `js/app/shell/guideHandlers.js:1395-1450, 2111-2156, 2656-2658`; `js/app/shell/reviewUi.js:300-310, 385-408, 686-699, 735-790, 1775-1848`; `js/ui/reviewView.js:730-755`; `js/ui/reviewPanels.js:109-125`.
- **Contrato / Invariante violado:** Recomendação de UX registrada em `ASB-2026-01` (*"bloquear edição direta na UI sem reabertura explícita"*).
- **Cenário concreto & PoC:** Quando `documentStatus === 'frozen'`, nenhum controle de edição em `2 · Medir` ou `3 · Revisar` é bloqueado nem dispara confirmação prévia. O primeiro toque altera o dado e revoga o congelamento silenciosamente (embora o domínio preserve o snapshot histórico e remova a aprovação, evitando fabricação com selo falso — calibrando em `P2`).
  - **PoC (`node --input-type=module`):** `[PoC E5-04] before: frozen, after setDesignMeasure: draft, fabricationApproval: null`.
- **Impacto prático:** Toque acidental durante consulta de um levantamento congelado revoga a aprovação sem confirmação do responsável.
- **Correção mínima recomendada:** Bloquear controles de mutação em modo somente leitura enquanto `documentStatus === 'frozen'` ou interceptar com `confirmDialog` exigindo reabertura explícita (`onReopenSurveyRevisionDom()`).
- **Teste recomendado:** Teste Playwright/UI garantindo que `frozen` exija confirmação antes de mutar medida/zona/cota nominal.

---

### `ASB-24-18`
- **Severidade:** `P2` Médio | **Confiança:** `[Estático Conclusivo]` | **Origem:** `[Legado Aberto: ASB-2026-R2-22]` | **Eixo:** 6
- **Localização:** `docker-compose.yml:10-16`.
- **Contrato / Invariante violado:** Precedência de configuração (`ASB-2026-R2-22`, `docs/runbook.md`).
- **Cenário concreto:** `docker-compose.yml` define `environment:` (`PORT: "${PORT:-5173}"`, `ASBUILDO_TAILSCALE_SERVE: "${ASBUILDO_TAILSCALE_SERVE:-0}"`, `RUST_LOG: "${RUST_LOG:-info}"`) ao lado de `env_file: - .env`. No Docker Compose, `environment:` tem precedência sobre `env_file` e injeta os defaults do shell do host, ignorando valores configurados em `.env`.
- **Impacto prático:** Alterações de `PORT`, `RUST_LOG` ou `ASBUILDO_TAILSCALE_SERVE` no `.env` da VPS são silenciosamente ignoradas ao subir o container.
- **Correção mínima recomendada:** Remover `PORT`, `ASBUILDO_TAILSCALE_SERVE` e `RUST_LOG` do bloco `environment:` mantendo os defaults no `Dockerfile` / código Rust e a configuração no `.env`.
- **Teste recomendado:** Teste estático / `docker compose config` com `.env` customizado verificando ausência de sobrescrita.

---

### `ASB-24-19`
- **Severidade:** `P2` Médio | **Confiança:** `[Reproduzido]` | **Origem:** `[Legado Aberto: ASB-2026-25]` | **Eixo:** 6
- **Localização:** `scripts/pack-audit-bundle.mjs:52, 60-63, 316-320`.
- **Contrato / Invariante violado:** Fidelidade de empacotamento em `npm run audit:pack` (`ASB-2026-25`).
- **Cenário concreto & PoC:** `node --input-type=module` confirmou `exists = false` para 5 entradas em `SECURITY`: `asbuildo-server/src/photo_jobs.rs` (movido para `services/photo_jobs.rs`), `src-tauri/src/local_store.rs` (`crates/asbuildo-core/src/local_store.rs`), `src-tauri/src/tuya_crypto.rs` (`crates/asbuildo-core/src/tuya_ble.rs`), `.../com/asbuildo/field/AsbuildoAndroidBridge.kt` (`com/asbuildo/app/...`) e `.../com/asbuildo/field/MainActivity.kt` (`com/asbuildo/app/...`), além da omissão de `ota.rs`, `mongo_docs.rs`, `crates/asbuildo-core/src/ota.rs` e `winrt_ble.rs`. O script apenas loga `missingFiles` sem falhar.
- **Impacto prático:** Pacotes gerados por `npm run audit:pack` omitem arquivos críticos de segurança e BLE.
- **Correção mínima recomendada:** Corrigir os 5 caminhos, adicionar os 4 arquivos de segurança faltantes e abortar com código `!= 0` quando `missing.length > 0`.
- **Teste recomendado:** Teste em `test/` executando validação de existência de todas as listas de `pack-audit-bundle.mjs` (ou `--dry-run`).

---

## Severidade `P3` — Baixo (`11` achados)

### `ASB-24-20`
- **Severidade:** `P3` Baixo | **Confiança:** `[Reproduzido]` | **Origem:** `[Legado Aberto: ASB-2026-22]` | **Eixo:** 3
- **Localização:** `js/domain/photo.js:103-170, 338-384, 455-466`; `scripts/dev-server.mjs:839`.
- **Contrato / Invariante violado:** `ASB-2026-22` / paridade *fail-closed* com `crates/asbuildo-core/src/media.rs:199-224`.
- **Cenário concreto & PoC:** O servidor Rust de produção bloqueia imagens truncadas na borda HTTP via `strip_image_metadata_checked`. Porém, no cliente (`compressPhotoDataUrl <= 750 KB`) e no `dev-server.mjs:839`, parsers de `js/domain/photo.js` falham aberto em segmentos/chunks truncados (`[PoC E3-04 truncated tEXt] stripped: false, still contains GPS: true`).
- **Impacto prático:** Permanência de metadados em imagens corrompidas no fluxo local ou em desenvolvimento com `dev-server.mjs`.
- **Correção mínima recomendada:** Adicionar `stripImageMetadataChecked(dataUrl)` estrito (*fail-closed*) alinhado a `media.rs` para `compressPhotoDataUrl`, `xaiClient.js` e `dev-server.mjs`.
- **Teste recomendado:** Teste unitário com JPEG/PNG truncado contendo metadados exigindo rejeição em modo estrito.

### `ASB-24-21`
- **Severidade:** `P3` Baixo | **Confiança:** `[Estático Conclusivo]` | **Origem:** `[Legado Aberto: ASB-2026-R2-09]` | **Eixo:** 3
- **Localização:** `js/app/shell/reviewUi.js:1619-1680` (`[data-action="synthesize-ai-diagnostics"]`) vs `js/app/shell/aiHandlers.js:643-650`.
- **Contrato / Invariante violado:** `docs/CONTRATOS-OPERACIONAIS.md` (*Assíncronos* e *Limpeza de privacidade*) e `ASB-2026-R2-09`.
- **Cenário concreto:** Após `await ensureAiPhotoConsent` e `await fetchAiDiagnostics`, o callback checa apenas `latest.id === current.id` e `inputHash`, omitindo `wipeEpoch`, `wipeInProgress` e `sessionEpoch`. Sob falha parcial de wipe restaurando `retained` com o mesmo `id` (ou troca e retorno rápido de cômodo), o resultado IA é gravado no estado pós-wipe.
- **Impacto prático:** Anexação indevida de síntese IA em voo após tentativa parcial de limpeza ou reabertura de sessão.
- **Correção mínima recomendada:** Capturar `originSessionEpoch` e `originWipeEpoch` no início do clique e abortar se mudarem ou se `wipeInProgress` estiver ativo.
- **Teste recomendado:** Teste unitário do handler verificando descarte quando `wipeEpoch` ou `sessionEpoch` mudam durante `fetchAiDiagnostics`.

### `ASB-24-22`
- **Severidade:** `P3` Baixo | **Confiança:** `[Estático Conclusivo]` | **Origem:** `[Novo]` | **Eixo:** 3
- **Localização:** `asbuildo-server/src/routes/static_pwa.rs:106-123`; `scripts/dev-server.mjs:2017-2029` vs `asbuildo-server/src/routes/ai.rs:37-71`.
- **Contrato / Invariante violado:** Defesa em profundidade de `ASB-2026-02` (emissão de cookie restrita à fronteira de rede autorizada para IA).
- **Cenário concreto:** `issue_cookie` em `static_pwa.rs:119` checa `sync_lan_mode` (e `dev-server.mjs:2024` não checa `lanMode`), emitindo `Set-Cookie: asbuildo_ai_session` em `GET /` mesmo com `ASBUILDO_ALLOW_LAN=0`. As rotas de API continuam bloqueando na própria camada (`enforce_ai_or_session_network_gate`).
- **Impacto prático:** Emissão desnecessária do cookie local fora da fronteira IA (sem bypass direto de API).
- **Correção mínima recomendada:** Alinhar `issue_cookie` e `shouldIssueCookie` ao predicado estrito de `enforce_ai_or_session_network_gate`.
- **Teste recomendado:** Contrato HTTP garantindo ausência de `Set-Cookie` em `GET /` quando `ASBUILDO_ALLOW_LAN=0` em cliente LAN.

### `ASB-24-23`
- **Severidade:** `P3` Baixo | **Confiança:** `[Estático Conclusivo]` | **Origem:** `[Novo]` | **Eixos:** 4, 5
- **Localização:** `css/styles.css:6036-6058` vs `css/styles.css:9132-9140`.
- **Contrato / Invariante violado:** `ASB-2026-R2-11` (insets `edgeToEdge` Android em editores em tela cheia).
- **Cenário concreto:** `.measurement-photo-header` usa `top: -12px` e `.measurement-photo-quick` usa `bottom: -12px`, porém `.measurement-photo-editor[open]` (`L9133-9139`) usa `padding: calc(0.75rem + var(--safe-top)) ... calc(0.75rem + var(--safe-bottom))`, criando uma faixa transparente equivalente a `var(--safe-top)`/`var(--safe-bottom)` ao rolar.
- **Impacto prático:** Vazamento visual de conteúdo rolado atrás da barra sticky sob o recorte/status bar no Android.
- **Correção mínima recomendada:** Usar `top: calc(-0.75rem - var(--safe-top))` e `bottom: calc(-0.75rem - var(--safe-bottom))`.
- **Teste recomendado:** Inspeção visual / Playwright mobile com `--safe-top: 32px` no editor de foto aberto.

### `ASB-24-24`
- **Severidade:** `P3` Baixo | **Confiança:** `[Estático Conclusivo]` | **Origem:** `[Novo]` | **Eixo:** 4
- **Localização:** `js/domain/photo.js:709-726, 778`; `src-tauri/gen/android/app/src/main/java/com/asbuildo/app/MainActivity.kt:79, 383`.
- **Contrato / Invariante violado:** Higiene imediata de arquivos temporários de captura (`ASB-2026-R2-05`).
- **Cenário concreto:** `sweepAndroidCameraTmp()` é invocada apenas em `reader.onload` (`L722`), não em `reader.onerror` (`L778`) nem na rejeição pré-leitura (`L711`).
- **Impacto prático:** Baixo — em erro de leitura/validação, o arquivo `JPEG_*.jpg` permanece na pasta privada `DIRECTORY_PICTURES` até o próximo `onResume` (> 5 min) ou `onCreate`.
- **Correção mínima recomendada:** Chamar `sweepAndroidCameraTmp()` também em `reader.onerror` e nas rejeições iniciais.
- **Teste recomendado:** Teste unitário em `photo.js` verificando chamada de `sweepCameraTempFiles()` em `onerror` e MIME inválido.

### `ASB-24-25`
- **Severidade:** `P3` Baixo | **Confiança:** `[Estático Conclusivo]` | **Origem:** `[Legado Aberto: AUDIT-17]` | **Eixo:** 5
- **Localização:** `css/styles.css:1577-1580` (`.photo-lightbox-close`); `index.html:1893` (`#free-notes`); `js/domain/sessionMeasures.js:454` (`recordStepNote`). *(Subitem WCAG de tema Claro refutado em `REF-24-01`.)*
- **Contrato / Invariante violado:** `docs/CONTRATOS-OPERACIONAIS.md` (alvos `>= 44 px` e alinhamento de `maxlength` com `textLimits.js`).
- **Cenário concreto:** `.photo-lightbox-close` possui `width: 2.5rem; height: 2.5rem` (`40px × 40px`); `#free-notes` não possui `maxlength="500"` e `recordStepNote` grava `notes: notes || ''` sem `clampSurveyText(..., MEASURE_NOTES_MAX)`.
- **Impacto prático:** Área de toque 4 px abaixo do mínimo no lightbox e possibilidade de digitação sem teto no campo de notas livres.
- **Correção mínima recomendada:** Ajustar `.photo-lightbox-close` para `min-width: 44px; min-height: 44px; width: 2.75rem; height: 2.75rem;` e adicionar `maxlength="500"` em `#free-notes` + `clampSurveyText` em `recordStepNote`.
- **Teste recomendado:** Verificação em `test/lint-gate.test.js` (ou `text-limits.test.js`) e `breeze-ui-contracts-browser.test.js`.

### `ASB-24-26`
- **Severidade:** `P3` Baixo | **Confiança:** `[Estático Conclusivo]` | **Origem:** `[Legado Aberto: ASB-2026-27, ASB-2026-R2-23]` | **Eixo:** 6
- **Localização:** `docs/MODELO-DADOS-MONGODB.md:3,18,88`; `CHANGELOG.md:1-8`; `docs/README.md:3`; `docs/CONTRATOS-OPERACIONAIS.md:1`; `docs/architecture.md:1`; `docs/runbook.md:1,60,62`; `docs/adr/0002-rust-axum-musl-and-acid-mongo-sync.md:11` (`mem_limit: 192m` vs `384m`); `nota_tecnica_deploy_vps.md`; `README.md:176,213` (`177` vs `183` `@ts-check`); `docs/DOCUMENTACAO.md:1244-1246`.
- **Contrato / Invariante violado:** Sincronização documental (`AGENTS.md` §5.1) e coerência interna.
- **Cenário concreto:** `MODELO-DADOS-MONGODB.md:88` afirma que *"não há TTL nem descarte automático dos registros antigos"* em `snapshots`, contradizendo a linha `18` (*"retenção podada até 40 ativos"*); diversos documentos não históricos mantêm versões `v2.3.1`/`v2.3.2` ou `mem_limit: 192m` / `177` módulos.
- **Impacto prático:** Risco de consulta a procedimentos ou contagens defasadas durante deploy/operação.
- **Correção mínima recomendada:** Corrigir `MODELO-DADOS-MONGODB.md:88`, atualizar `adr/0002` (`384m`), `CHANGELOG.md`, `runbook.md`, `nota_tecnica_deploy_vps.md`, `README.md`, `docs/README.md`, `CONTRATOS-OPERACIONAIS.md` e `DOCUMENTACAO.md` para `v2.3.4` (`183` `@ts-check`).
- **Teste recomendado:** Inspeção documental pré-release (`AGENTS.md` §5.1).

### `ASB-24-27`
- **Severidade:** `P3` Baixo | **Confiança:** `[Estático Conclusivo]` | **Origem:** `[Novo]` | **Eixo:** 6
- **Localização:** `CHANGELOG.md:156` (`docs/audit/2026-12-04.md`), `docs/DOCUMENTACAO.md:1151, 1228, 1246` (`docs/audit/2026-12-04.md`, `docs/audit/2026-12-07-v2.3.0/`, `audit/REMEDIACAO-v2.3.3.md`). *(Nota: as referências em `README.md:37`, `docs/README.md:35-36` e `scripts/pack-audit-bundle.mjs:42` foram atualizadas para `docs/audit/v2.3.4-definitiva/` na Fase 3 desta auditoria.)*
- **Contrato / Invariante violado:** Integridade de links internos após consolidação de `docs/audit/`.
- **Cenário concreto:** Com a remoção dos 4 relatórios anteriores em `docs/audit/` (preservados no histórico Git e consolidados em [`CONSOLIDACAO-LEGADO.md`](./CONSOLIDACAO-LEGADO.md)), esses 4 apontamentos em `CHANGELOG.md` e `docs/DOCUMENTACAO.md` permanecem como links históricos quebrados para arquivos arquivados.
- **Impacto prático:** Leitores clicando nos links das seções históricas `[2.2.0]` / `56` / `65` / `67` recebem `404` no navegador/editor até eventual atualização editorial.
- **Correção mínima recomendada:** Em próximo ciclo editorial, apontar os links das seções `56`/`65`/`67` em `docs/DOCUMENTACAO.md` para `audit/v2.3.4-definitiva/CONSOLIDACAO-LEGADO.md` (ou marcar como referência histórica Git), preservando o registro histórico de `CHANGELOG.md`.
- **Teste recomendado:** Link checker Markdown no CI.

### `ASB-24-28`
- **Severidade:** `P3` Baixo | **Confiança:** `[Estático Conclusivo]` | **Origem:** `[Legado Aberto: PEND-03, ASB-2026-25]` | **Eixo:** 6
- **Localização:** `jsconfig.check.json:4,9,11`; `eslint.config.js:133-146`; `js/domain/fieldPrefs.js:234,274,294,419,463,492`.
- **Contrato / Invariante violado:** Fronteira estrita `domain` sem globais de navegador/Node (ADR `0001`) e tipagem sem opt-out silencioso.
- **Cenário concreto:** `jsconfig.check.json` mantém `"checkJs": false` e exclui `scripts/` e `test/`; `eslint.config.js:133-146` aplica `testGlobals` sobre `js/domain/{aiConfig,heicPhoto,photo,xaiClient}.js`; `fieldPrefs.js` ainda retém fallbacks diretos a `globalThis.window`/`document`.
- **Impacto prático:** Permite introdução inadvertida de dependência de DOM/Node nesses 4 módulos de domínio.
- **Correção mínima recomendada:** Ativar `"checkJs": true` em `jsconfig.check.json`, restringir `testGlobals` nos 4 módulos em `eslint.config.js` e remover os fallbacks legados em `fieldPrefs.js`.
- **Teste recomendado:** `npm run check:fast` após endurecer `jsconfig.check.json` e `eslint.config.js`.

### `ASB-24-29`
- **Severidade:** `P3` Baixo | **Confiança:** `[Estático Conclusivo]` | **Origem:** `[Legado Aberto: ASB-2026-25]` | **Eixo:** 6
- **Localização:** `js/ui/photoAnnotator.js:1-23` + `test/photo-annotator.test.js`; `scripts/build-vps-package.py:42-47` (`_git_clean_commit`); `111` exports órfãos e god-files `> 2.300` linhas (`export.js` 3578, `elementCatalog.js` 3093, `guideHandlers.js` 3088, `validationEngine.js` 2890, `libraryUi.js` 2853, `proSequence.js` 2806, `surveyProjects.js` 2598, `geometricIntelligence.js` 2356, `domShell.js` 2343).
- **Contrato / Invariante violado:** Higiene estrutural e manutenibilidade (`ASB-2026-25`).
- **Cenário concreto:** `js/ui/photoAnnotator.js` sobrevive apenas como stub aposentado no schema 8 para manter `test/photo-annotator.test.js` verde; `_git_clean_commit` não tem chamadores.
- **Impacto prático:** Ruído cognitivo e custo de manutenção em módulos críticos extensos.
- **Correção mínima recomendada:** Remover `js/ui/photoAnnotator.js`, `test/photo-annotator.test.js` e `_git_clean_commit`; fatiar gradualmente os módulos `> 2.300` linhas.
- **Teste recomendado:** `npm run probe` + `npm run check:fast` após remoção de código morto.

### `ASB-24-30`
- **Severidade:** `P3` Baixo | **Confiança:** `[Reproduzido]` | **Origem:** `[Legado Aberto: ASB-2026-R2-24]` | **Eixo:** 2
- **Localização:** `js/domain/sessionReconciliation.js:186-226`; `js/app/controllers/libraryController.js:2045-2078`.
- **Contrato / Invariante violado:** `ASB-2026-R2-24` (`surveyScope` granular) e limpeza de rollback em movimentação de projeto.
- **Cenário concreto & PoC:** (1) `GRANULAR_OBJECT_KEYS` exclui `surveyScope`: `[PoC E2-06] surveyScope profileId: essential door: 3` mostra perda de `profileId: 'kitchen'` local quando remoto edita apenas `quantities.door`; (2) se `replaceSessionInLibrary(transfer.targetSession)` falhar em `moveProjectBetweenRooms`, assets recém-copiados no namespace destino não são apagados no rollback.
- **Impacto prático:** Sobrescrita de subcampo disjunto de `surveyScope` em edição concorrente e eventuais blobs órfãos em falha rara de transferência.
- **Correção mínima recomendada:** Avaliar merge granular seguro para subchaves disjuntas de `surveyScope` em `sessionReconciliation.js:186` e rastrear `transferredAssetIds` para exclusão no `catch` de `moveProjectBetweenRooms`.
- **Teste recomendado:** Testes de reconciliação concorrente em `surveyScope` e rollback de falha de gravação em `moveProjectBetweenRooms`.

---

## Severidade `P4` — Oportunidade (`1` achado)

### `ASB-24-31`
- **Severidade:** `P4` Oportunidade | **Confiança:** `[Estático Conclusivo]` | **Origem:** `[Legado Aberto: ASB-2026-R2-24, ASB-2026-28]` | **Eixo:** 6
- **Localização:** `scripts/coverage-gate.mjs:225-232, 391-409`; `scripts/exhaustive-probe.mjs:21-38`; `Cargo.lock` vs `src-tauri/Cargo.lock`.
- **Cenário concreto:** (1) `npm run coverage` instrumenta apenas `js/domain/**` por padrão (com `--scope=all` falharia os pisos atuais por `js/app`/`js/ui` rodarem em Chromium); (2) `exhaustive-probe.mjs` checa ciclos via regex apenas em `js/domain/`; (3) os dois `Cargo.lock` divergem em `24` crates comuns (dupla major de `reqwest` `0.12.28` + `0.13.5` em `src-tauri/Cargo.lock`).
- **Impacto prático:** Sem defeito funcional; melhoria de observabilidade de testes, guarda DAG completa e tempo/tamanho de compilação Rust.
- **Correção mínima recomendada:** Emitir relatório informativo separado de `js/app`/`js/ui` em `coverage-gate.mjs --scope=all`, estender a checagem acíclica de `exhaustive-probe.mjs` a `js/ui/` e `js/app/`, e convergir `Cargo.lock` coordenadamente.
