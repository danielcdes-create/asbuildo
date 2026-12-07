# 03 — Registro Detalhado dos Achados da Auditoria Técnica e Adversarial

- **Projeto:** Asbuildo (`v2.2.6`, commit `271c35199fc00ffd93f09591467ed7f24d76104d`)
- **Data da Avaliação:** `2026-12-07`
- **Escala de Severidade:** `P0` (Crítico) · `P1` (Alto) · `P2` (Médio) · `P3` (Baixo) · `P4` (Oportunidade)
- **Escala de Confiança (Independente da Severidade):** `Confirmado por reprodução` · `Confirmado por evidência estática conclusiva` · `Fortemente sustentado por evidências` · `Hipótese pendente de validação` · `Refutado` (registrados em `05_ADVERSARIAL_REVIEW.md`)

---

## Sumário Consolidado dos Achados Deduplicados (`28` Achados)

| ID | Sev. | Confiança | Categoria | Título Resumido |
| :--- | :---: | :--- | :--- | :--- |
| `ASB-2026-01` | **P0** | Confirmado por reprodução | Lógica Funcional & Integridade de Fabricação | Quebra da invariante de congelamento (`frozen`), edição livre via UI pós-assinatura e *split-brain* do selo `APROVADA PARA FABRICAÇÃO` entre PDF, TXT e JSON |
| `ASB-2026-02` | **P1** | Confirmado por reprodução | Segurança (AuthN / AuthZ / HTTP) | Bypass de `ASBUILDO_TAILSCALE_ALLOWED_USERS`, `ASBUILDO_TAILSCALE_HOST`, `X-Forwarded-For`, `Tailscale-Funnel-Request` e `ASBUILDO_SYNC_TOKEN` via `asbuildo_ai_session` quando `ASBUILDO_ALLOW_LAN=1` |
| `ASB-2026-03` | **P1** | Confirmado por evidência estática conclusiva | Performance, Memória & Resiliência | Exaustão de memória (OOM-Kill sob `mem_limit: 192m`) em `MeasurementPhotoJobs` (`~193,3 MiB`/worker), `GET .../measurement-assets/:id` sem semáforo (`~101 MiB`/req) e `res.text()` ilimitado em `XaiClient::post_json` |
| `ASB-2026-04` | **P1** | Confirmado por reprodução | Metrologia & Geometria | Uso de `reading1` de medida reprovada (`needsRecollect: true`) em `evaluatePlumbContext` e subestimação não-conservadora de `plumbLossMm` (`recordedMm` vs `maxMagnitudeMm`) em `computeFocusedRigidBody` |
| `ASB-2026-05` | **P1** | Confirmado por evidência estática conclusiva | Sincronização & Integridade de Dados | Auto-sync em conflito `409 VERSION_CONFLICT` busca sessão remota sem `?includePhoto=1`, apagando `measures[*].attachments` locais e omitindo mídias remotas após avançar `acceptSyncBase` |
| `ASB-2026-06` | **P1** | Confirmado por reprodução | Persistência & Sincronização | Ressurreição de medidas inteiras excluídas (`proSequence`, `ceilingPanels`, medidas descartadas) em `merge_preserved_session_media` / `mergeStoredSessionMedia` quando possuíam anexo fotográfico |
| `ASB-2026-07` | **P1** | Confirmado por evidência estática conclusiva | Privacidade, Estado & Tauri Nativo | Ressurreição pós-wipe de fotos, `syncBases`, IndexedDB e tombstones por ausência de `wipe_generation` em `NativeLocalStore`, escritas `void` fora da fila serial e `prepareLegacyMedia` antes de `isWiped()` |
| `ASB-2026-08` | **P2** | Confirmado por reprodução | Segurança Frontend (CWE-79) | Stored HTML/CSS Injection e DOM Clobbering via nome de projeto focado não escapado (`wallLabel`) em `renderWallPlumbPanelDom` |
| `ASB-2026-09` | **P2** | Confirmado por evidência estática conclusiva | Segurança Tauri & Segredos | Exfiltração de `ASBUILDO_SYNC_TOKEN` ao trocar `serverUrl` nativo antes de validar `/api/health` assinado e exposição do token em claro no IPC `asbuildo_get_native_config` |
| `ASB-2026-10` | **P2** | Confirmado por evidência estática conclusiva | Segurança OTA & Supply Chain | Canal OTA Windows (`.exe`) sem assinatura criptográfica assimétrica (Authenticode ou Ed25519 pinada), validando apenas SHA-256 servido pela mesma origem |
| `ASB-2026-11` | **P2** | Confirmado por evidência estática conclusiva | Segurança de Rádio BLE GATT | Regressão criptográfica pós-handshake (`0x04` + replay `DeviceInfo` zero-knowledge) em `TuyaBleSession` e scanner BLE priorizando vizinho Tuya com sobrescrita prematura do MAC salvo no Android |
| `ASB-2026-12` | **P2** | Confirmado por evidência estática conclusiva | Resiliência & Fila Assíncrona IA | Fila `MeasurementPhotoJobs`: ausência de `/ack` e cota global de disco (`24h`), vazamento permanente de `.result` em `sweep_expired_batch`, split-brain Disco↔Mongo rebaixando `"ready"` para `"outcome_unknown"` e ressurreição pós-`purge_session` |
| `ASB-2026-13` | **P2** | Confirmado por reprodução | Banco de Dados (MongoDB) | `split_session_for_mongo` descarta `generation` e `resultHash` de `clarifiedPhotos`, zerando `clarifiedPhotos: []` em leituras sem foto e cegando `asbuildo-server --audit-mongo` para `missing_media` real |
| `ASB-2026-14` | **P2** | Confirmado por reprodução | Banco de Dados (MongoDB) & Mídia | Órfãos permanentes `measurementOriginal`/`measurementImagine` sob `mediaSyncMode: 'merge'`, falha `EXIT=1` em `--audit-mongo` pós-auto-sync padrão e erro `E11000` (HTTP 500) ao mudar `kind` do mesmo `assetId` |
| `ASB-2026-15` | **P2** | Confirmado por reprodução | Sincronização & Merge 3-Vias | `reconcileSessionRevision` descarta edições locais em `ceilingPanels` e `proSequence` concorrente, usa LWW bruto em `docRevisionState` e trava sync permanentemente com erro falso quando união de fotos > 5 |
| `ASB-2026-16` | **P2** | Confirmado por reprodução | Metrologia & Paridade Rust-JS | Ping-pong `entry.safeMm` entre Rust (`MAX` para obstáculos e sinal preservado) e JS (`Math.min` incondicional), estampando cota não-conservadora em fotos (`valueKind: 'safe'`) e banner do guia |
| `ASB-2026-17` | **P2** | Confirmado por evidência estática conclusiva | Metrologia & Geometria | Classificação invertida de `geometricRole` (`'clearance'`/`'other'` em vez de `'obstacle_extent'`/`'position'`) e subestimação de `mm/m` em `listWallPlumbResults` e rodapés Pro |
| `ASB-2026-18` | **P2** | Confirmado por reprodução | Exportação CAD/BIM | Corrupção de caracteres (Mojibake) no exportador DXF R12 (`exportDxfR12`): bytes UTF-8 e glifos não-CP1252 (`Δ`, `—`, `→`, acentos) emitidos sob `$ACADVER = AC1009` e `$DWGCODEPAGE = ANSI_1252` |
| `ASB-2026-19` | **P2** | Confirmado por evidência estática conclusiva | Paridade Rust-JS | Divergências de hidratação e biblioteca entre Rust e JS (`project_has_evidence`, `completionSignature`, migração `target_<proj>_<field>`, omissão de `locationKind`/`archived` e `serverRevision` no store Node) |
| `ASB-2026-20` | **P2** | Confirmado por reprodução | Build, Deploy & Proveniência | `scripts/build-vps-package.py` desativa silenciosamente a verificação de commit do binário `musl` quando a árvore Git está suja (contradizendo `docs/runbook.md:9`) e `asbuildo-server/build.rs` não rastreia `asbuildo-core` |
| `ASB-2026-21` | **P2** | Confirmado por evidência estática conclusiva | Licenciamento & Performance PWA | Redistribuição estática de `assets/vendor/heic-to.js` (`2,99 MB`, `LGPL-3.0`) em binários proprietários (`LICENSE` All Rights Reserved `.exe`/`.apk`) sem conformidade §4 e download eager de 3 MB no precache PWA |
| `ASB-2026-22` | **P3** | Confirmado por reprodução | Segurança em Profundidade & IA | Escape de `</deterministic_diagnostics_json>` e falta de schema de entrada em `/api/ai/diagnostics`, reflexão de erro upstream, bypass `0177.0.0.1`/`0x7f000001`/`localhost.` em `XAI_BASE_URL`, fail-open não-UTF8, `RateLimiter` único, parser EXIF fail-open em importação e falta de bloqueio global Funnel |
| `ASB-2026-23` | **P3** | Confirmado por reprodução | Geometria & Exportações | Desconto de `clearanceMm` na profundidade de chapas em `cutList.js`, instabilidade quase-colinear e inversão de sinal $+Y$ em `analyzeFlatnessGrid` vs `fitReferencePlane`, `routeIsCounterClockwise` em 1 parede, rodapé `#` não-RFC4180 em `medidas.csv` e `normalizeDesignMm` (`1e-3`) no store Node |
| `ASB-2026-24` | **P3** | Confirmado por evidência estática conclusiva | Operações, Infra, CI/CD & Deps | `Dockerfile` `ENV HOST=0.0.0.0`, truncamento `>200` cômodos em `projects`, crescimento BSON/snapshots sem poda no Mongo, assimetria de auditores Mongo, desvios no `dev-server.mjs`, `PORT=5173` fixo em `start-asbuildo.bat`, ausência de job Kotlin no CI e `minimatch` `GHSA-3924-r96c-gp9w` (Low) |
| `ASB-2026-25` | **P3** | Confirmado por evidência estática conclusiva | Arquitetura & Qualidade de Testes | 3 ciclos ESM em `js/domain/` (incluindo mega-SCC de 12 módulos), acesso direto a DOM/WebAudio em `fieldPrefs.js` com `browserGlobals` no ESLint (contrariando ADR 0001) e lacunas de mocks/cobertura (`AUDIT-04` só `lanMode: false`, mocks Mongo sem `$jsonSchema`, `c8` só em `js/domain/**`, `pack-audit-bundle.mjs` sem Rust/Kotlin) |
| `ASB-2026-26` | **P3** | Confirmado por evidência estática conclusiva | Defesa em Profundidade Tauri/BLE | Fallback `app_local_data_dir()` em `asbuildo_export_file`, ausência de imposição Rust de CSP em `asbuildo_open_report_window`, frame `ReceiveTimeDp < 13B` em `ble_engine.rs` e drift `readSingleMeasure` vs `waitForMeasure` |
| `ASB-2026-27` | **P4** | Confirmado por evidência estática conclusiva | Documentação Técnica | Desatualização pontual em `docs/MODELO-DADOS-MONGODB.md` (3 índices omitidos), `docs/D-S5-SYNC-LAN.md` (5 vs 9 coleções), `docs/architecture.md` (rota `/ack` inexistente) e `docs/audit/2026-12-04.md` (ciclos ESM) |
| `ASB-2026-28` | **P4** | Confirmado por evidência estática conclusiva | Higiene & Manutenibilidade | Sanitização defensiva de `entry.name`/ZIP32 em `buildSurveyZip`, propagação de erro `unlink(journalPath)` em `sync-store.mjs`, convergência dos dois `Cargo.lock` (24 crates com drift), pinagem de `tools/tuya-recon/requirements.txt`, rotação de `session_token` e índice redundante `snapshots_savedAt` |

---

## Detalhamento Completo dos Achados (Estrutura Obrigatória de 19 Campos)

---

### `ASB-2026-01` — Quebra da invariante de congelamento (`frozen`), edição livre via UI pós-assinatura e *split-brain* do selo `APROVADA PARA FABRICAÇÃO` entre PDF, TXT e JSON

- **Identificador único:** `ASB-2026-01`
- **Título:** Violação da invariante de congelamento (`frozen`), mutação livre de lista de corte/configurações pós-assinatura e *split-brain* do selo `APROVADA PARA FABRICAÇÃO` entre artefatos exportados
- **Categoria:** Lógica Funcional, Regras de Negócio & Integridade de Dados
- **Severidade:** **P0 — Crítico**
- **Nível de confiança:** Confirmado por reprodução
- **Arquivo, função e linha:**
  - `js/domain/sessionStages.js` — `setSessionSettings` (`89–96`)
  - `js/domain/planningZones.js` — `addPlanningZone`, `updatePlanningZone`, `removePlanningZone` (`603–681`)
  - `js/domain/surveyProjects.js` — `syncActiveProjectDocState` (`410–426`), `applyIntervention` / `updateSurveyProject` / `adjustFocusedProjectCount` (`588–686`), `selectSurveyProject` (`688–719`), `moveSurveyProjectToSession` (`1253`)
  - `js/domain/surveyDocument.js` — `patchSurveyDocument` (`441–491`), `invalidateFrozenDocument` (`497–532`)
  - `js/domain/proSequence.js` (`194–723`, `2561–2604`), `js/domain/sessionSlopes.js` (`47–120`), `js/domain/sessionScope.js` (`1–80`)
  - `js/domain/sessionMerge.js` — `mergeSessionBodies` (`609–742`)
  - `js/domain/sessionLibrary.js` — `importSessionAsNew` (`821–850`) e `js/domain/sessionHistory.js` — `restoreSnapshotAsNewEnvironment` (`350–381`)
  - `js/domain/validationEngine.js` — `evaluateSession` (`2625–2662`) vs `js/domain/geometricIntelligence.js` — `evaluateFabricationReadiness` (`1910–2075`)
  - `js/app/shell/reviewUi.js` (`296`, `382`, `641–733`) e `js/app/shell/domShell.js` (`898`, `1869`)
- **Comportamento esperado:** Quando um levantamento/projeto é formalmente assinado e congelado (`documentStatus: 'frozen'`, `technicalReviewStatus: 'approved_for_declared_purpose'`, `fabricationApproval` preenchido), a interface deve bloquear mutações diretas até que o usuário acione explicitamente `"Nova revisão (vN+1)"`, qualquer mutação programática/compartilhada/merge que altere geometria, medidas, folgas, espessura de chapa, zonas de corte ou condições de piso/datum deve invalidar imediatamente todos os projetos `frozen` afetados, ambientes clonados com novo ID devem iniciar em `draft`, e `PDF`, `relatorio.txt` e `cad-bim.json` jamais podem divergir sobre `APROVADA PARA FABRICAÇÃO`.
- **Comportamento observado:**
  1. **Zero bloqueio na UI e mutadores sem `invalidateFrozenDocument`:** apenas 2 pontos da UI leem `frozen` (`reviewUi.js:296, 382` e `reviewPanels.js:88-89`, só para rotular o botão `Nova revisão`). Com o documento `frozen`, o usuário edita livremente `cfg-material-thickness` (`18 mm -> 25 mm`) em `⚙ Ajustes`, cria/edita/exclui `planningZones` diretamente na aba `3 · Revisar`, altera `settings.clearanceMm` ou adiciona etapas obrigatórias, **modificando as dimensões das peças da Lista de Corte (`buildCutList`) e `suggestedWidthMm` enquanto mantém `documentStatus: 'frozen'` e o selo `APROVADA PARA FABRICAÇÃO` assinado com nome e data anteriores tanto no PDF quanto no `relatorio.txt`**.
  2. **Vazamento entre projetos irmãos + *Split-Brain* entre exportadores:** se o usuário aprova um projeto focado `pid`, seleciona `'whole'` no dropdown, altera o estado compartilhado da obra para contrapiso inacabado (`workCondition: { floor: 'subfloor', pendingFinishes: ['floor_finish'] }`) e volta para `pid`, `selectSurveyProject` restaura `documentStatus: 'frozen'` de `pid.docRevisionState`. Como `evaluateSession` (`validationEngine.js:2659`) ignora `workCondition` e etapas nunca tocadas, **`relatorio.txt` estampa `"aprovada para fabricação"`, o PDF estampa `"NÃO APTA PARA FABRICAÇÃO"`, e o próprio `cad-bim.json` contradiz a si mesmo (`validation.process.fabricationReady: true` vs `fabrication_ready: false`)**.
  3. **Merge multi-aba e clonagem de identidade:** `mergeSessionBodies` preserva `documentStatus: 'frozen'` e `technicalReviewStatus: 'approved_for_declared_purpose'` ao incorporar medidas editadas em outra aba (`aptForFabrication: false` com documento ainda `frozen`), e `importSessionAsNew` / `restoreSnapshotAsNewEnvironment` copiam `documentStatus: 'frozen'` e `frozenRevisionId: 'frozen_<idAntigo>_1'` para uma nova sessão `sess_novo`.
- **Evidência técnica:** Reprodução experimental registrada em `04_VALIDATION_EVIDENCE.md`:
  - `[CHECK-DOM-03-SETTINGS]`: projeto `sink` aprovado com `suggestedWidthMm = 1790 mm` $\rightarrow$ `setSessionSettings(..., { clearanceMm: 40, materialThicknessMm: 25 })` $\rightarrow$ `suggestedWidthMm = 1760 mm` (`-30 mm`), `documentStatus: "frozen"`, `aptForFabrication: true`, `txtHasAprovada: true`, `htmlHasAprovada: true`.
  - `[CHECK-DOM-02-CROSS]`: troca `pid -> whole`, `patchSurveyDocument` com `floor: "subfloor"`, retorno a `pid` $\rightarrow$ `documentStatus: "frozen"`, `aptForFabrication: false` (`blockers: ["pending_dimensional_finishes"]`), **`txtHasAprovada: true`** vs **`htmlHasAprovada: false`**.
- **Causa raiz:** (1) Invalidação de congelamento implementada por lista opt-in incompleta (apenas 5 módulos chamam `invalidateFrozenDocument`), sem barreira central no `store`/domínio nem bloqueio de controles na UI; (2) `invalidateFrozenDocument` limpa apenas o topo do `activeProjectId`, deixando `surveyProjects[i != active].docRevisionState` congelado após mutação de dados globais do cômodo; (3) coexistência de duas lógicas independentes de aptidão (`evaluateSession` em `validationEngine.js:2625` vs `evaluateFabricationReadiness` em `geometricIntelligence.js:1910`).
- **Condições necessárias para ocorrência:** Qualquer levantamento aprovado para fabricação em que o usuário ajuste espessura/zonas/configurações na Revisão/Ajustes, edite dados compartilhados do cômodo em outro projeto da mesma sessão, receba merge multi-aba ou restaure snapshot como novo ambiente.
- **Procedimento seguro de reprodução:** Executar em Node isolado (sem tocar no banco) a sequência `approveSessionForFabrication` seguida de `setSessionSettings` ou `selectSurveyProject(s, 'whole') -> patchSurveyDocument(s, { workCondition: { floor: 'subfloor', pendingFinishes: ['floor_finish'] } }) -> selectSurveyProject(s, pid)` e comparar `exportHumanReport`, `exportCadBimJson` e `buildIllustratedReportHtml`.
- **Impacto funcional:** Produção física de peças de marcenaria/marmoraria com dimensões alteradas não revisadas ou sobre contrapiso inacabado amparada por relatório/JSON atestando aprovação formal de fabricação.
- **Impacto sobre segurança e integridade dos dados:** Quebra crítica de não-repúdio e integridade documental da assinatura técnica (`fabricationApproval`), gerando artefatos mutuamente contraditórios dentro do mesmo pacote ZIP.
- **Probabilidade ou exposição estimada:** **Alta** — os controles de Zonas de Planejamento ficam na própria aba `3 · Revisar` ao lado do cartão de aprovação e permanecem habilitados após congelar.
- **Recomendação de correção:**
  1. Unificar a decisão de publicação: `evaluateSession` (`validationEngine.js:2625`) deve derivar `fabricationReady` e `publication.status = 'approved_for_fabrication'` estritamente de `evaluateFabricationReadiness(session).aptForFabrication === true` e de um **digest canônico imutável** cobrindo medidas aplicáveis, `datum`, `workCondition`, `settings` (`clearanceMm`, `materialThicknessMm`, `edgeBandMm`), `planningZones`, `slopes`, `proSequence` e parâmetros do projeto gravado no momento do `approveSessionForFabrication`.
  2. Fazer `invalidateFrozenDocument` invalidar todos os `surveyProjects[*].docRevisionState` congelados quando campos compartilhados do cômodo mudarem (e invocá-lo em todos os mutadores de `settings`, `planningZones`, `slopes`, `proSequence`, `surveyProjects`, `sessionScope` e `mergeSessionBodies` quando o digest aprovado mudar).
  3. Desabilitar edições na UI quando `activeProject` estiver `frozen` (exigindo clique explícito em `"Nova revisão"`), e limpar `documentStatus`/`fabricationApproval`/`frozenRevisionId` em `importSessionAsNew`.
- **Componentes potencialmente afetados pela correção:** `js/domain/geometricIntelligence.js`, `js/domain/validationEngine.js`, `js/domain/surveyDocument.js`, `js/domain/surveyProjects.js`, `js/domain/sessionStages.js`, `js/domain/planningZones.js`, `js/domain/sessionMerge.js`, `js/domain/sessionLibrary.js`, `js/app/shell/reviewUi.js`, `js/app/shell/domShell.js`.
- **Estratégia de validação pós-correção:** Testes unitários garantindo que toda mutação pós-aprovação (incluindo `setSessionSettings`, `planningZones`, troca `whole <-> pid` e `mergeSessionBodies`) derruba `documentStatus` para `'draft'` e mantém `PDF`, `TXT` e `JSON` 100% concordantes, além de teste Playwright verificando bloqueio de inputs na UI congelada.
- **Referência técnica aplicável:** `docs/CONTRATOS-OPERACIONAIS.md` (Linhas 18 e 49 — *Estados do processo* e *Revisão técnica*), CWE-345 (Insufficient Verification of Data Authenticity).

---

### `ASB-2026-02` — Bypass de `ASBUILDO_TAILSCALE_ALLOWED_USERS`, `ASBUILDO_TAILSCALE_HOST`, `X-Forwarded-For`, `Tailscale-Funnel-Request` e `ASBUILDO_SYNC_TOKEN` via `asbuildo_ai_session` quando `ASBUILDO_ALLOW_LAN=1`

- **Identificador único:** `ASB-2026-02`
- **Título:** Bypass das políticas de endurecimento Tailscale/Proxy e de autenticação `ASBUILDO_SYNC_TOKEN` via emissão incondicional do cookie `asbuildo_ai_session` quando `ASBUILDO_ALLOW_LAN=1`
- **Categoria:** Segurança da Aplicação (Autenticação, Autorização & Fronteira de Rede)
- **Severidade:** **P1 — Alto** (`CVSS:3.1/AV:A/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H` — **8.8 High** na tailnet/LAN; `CVSS:3.1/AV:N/AC:H/PR:N/UI:N/S:U/C:N/I:L/A:H` — **6.5 Medium** em Funnel público sobre `/api/ai/*`)
- **Nível de confiança:** Confirmado por reprodução
- **Arquivo, função e linha:**
  - `asbuildo-server/src/routes/static_pwa.rs` — `handle_static_pwa` (`150–155`)
  - `asbuildo-server/src/routes/ai.rs` — `enforce_ai_or_session_network_gate` (`37–63`)
  - `asbuildo-server/src/security.rs` — `resolve_sync_authorization_with_policy` (`421–448`)
  - `asbuildo-server/src/routes/mod.rs` — `security_gate_middleware` (`221–271`), `handle_health` (`321–328`)
  - `scripts/dev-server.mjs` (`1511–1531`, `1664–1685`, `1730–1731`, `1835–1838`)
- **Comportamento esperado:** Requisições encaminhadas por proxy local em loopback (`Host: *.ts.net`, `Tailscale-*` ou `X-Forwarded-*`) devem obedecer estritamente a `ASBUILDO_TAILSCALE_ALLOWED_USERS`, `ASBUILDO_TAILSCALE_HOST`, bloqueio de `Tailscale-Funnel-Request` e rejeição de `X-Forwarded-For` externo mesmo quando `ASBUILDO_ALLOW_LAN=1` está habilitado para a Wi-Fi local; e `ASBUILDO_ALLOW_LAN=1` não deve dispensar `ASBUILDO_SYNC_TOKEN` nas rotas `/api/sync/*` para dispositivos da LAN sem token, conforme documentado em `.env.example:33-38, 51-55` e `docs/DOCUMENTACAO.md:521`.
- **Comportamento observado:**
  1. `GET /` (`static_pwa.rs:150-155`) emite `Set-Cookie: asbuildo_ai_session=<token>` incondicionalmente sem verificar `enforce_ai_or_session_network_gate`.
  2. Em `routes/ai.rs:48`, `!state.config.lan_mode` curto-circuita toda a checagem de Tailscale/Funnel quando `ASBUILDO_ALLOW_LAN=1`: como `tailscaled` conecta de `127.0.0.1`, até requisições públicas com `Tailscale-Funnel-Request: ?1` obtêm o cookie e consomem `/api/ai/*` (`XAI_API_KEY`).
  3. Em `security.rs:433-446`, quando `is_trusted_tailscale_user_request_with_policy` falha (usuário Tailscale convidado fora de `ASBUILDO_TAILSCALE_ALLOWED_USERS`, `Host` fora de `ASBUILDO_TAILSCALE_HOST` ou proxy local com `X-Forwarded-For` externo), o código cai no fallback `if lan_mode && !headers.contains_key("tailscale-funnel-request") && session_cookie_ok(...)` e concede `SyncAuthMode::Session` com acesso total de leitura, gravação e exclusão a `/api/sync/*` (e qualquer vizinho na Wi-Fi LAN também acessa `/api/sync/*` sem possuir `ASBUILDO_SYNC_TOKEN`).
- **Evidência técnica:** Reproduzido ao vivo em `[POC-B1-TAILSCALE-BYPASS]` (`04_VALIDATION_EVIDENCE.md`): servidor instanciado com `lanMode: true`, `syncToken` de 32 chars e `tailscaleAllowedUsers: ['owner@corp.com']`; requisição com `Host: vps.tailnet.ts.net` e `Tailscale-User-Login: intruder@evil.org` recebeu `200 OK` + `Set-Cookie: asbuildo_ai_session` em `GET /` e **`200 OK` com a biblioteca completa em `GET /api/sync/library`**. *(Nota de escopo: na VPS padrão onde `ASBUILDO_ALLOW_LAN` não é definido, o vetor está inativo; na estação PC local onde `.env` define `ASBUILDO_ALLOW_LAN=1` e `ASBUILDO_TAILSCALE_SERVE=1` é o default, o vetor está ativo).*
- **Causa raiz:** Ausência de separação entre requisições diretas de LAN/loopback e requisições intermediadas por proxy em `127.0.0.1` (`is_tailscale_host(Host)` / headers `tailscale-*` / `x-forwarded-*`), somada à sobrecarga de `lan_mode` para conceder `SyncAuthMode::Session` sem token.
- **Condições necessárias para ocorrência:** `ASBUILDO_ALLOW_LAN=1` ativo no servidor (configuração recomendada para uso Wi-Fi em `README.md:130` e presente nas chaves detectadas do `.env` local).
- **Procedimento seguro de reprodução:** Iniciar servidor de teste isolado em loopback com `lanMode=true` e `tailscaleAllowedUsers=['admin@exemplo.com']`, requisitar `GET /` com `Host: node.tailnet.ts.net` e `Tailscale-User-Login: visitante@outro.com` e usar o cookie retornado em `GET /api/sync/library`.
- **Impacto funcional:** Quebra de isolamento de controle de acesso na tailnet compartilhada e na LAN Wi-Fi.
- **Impacto sobre segurança e integridade dos dados:** Leitura, modificação ou exclusão não autorizada de obras, levantamentos e fotos em `/api/sync/*` (MongoDB Atlas / disco) e consumo da cota `XAI_API_KEY` em `/api/ai/*` (Nota: `TUYA_LOCAL_KEY` permanece protegida porque `routes/sync.rs:399` força `lan_mode = false`).
- **Probabilidade ou exposição estimada:** **Média-Alta** em estações PC usando `ASBUILDO_ALLOW_LAN=1` + Tailscale Serve simultaneamente; **Baixa** na VPS padrão (`ALLOW_LAN=0`).
- **Recomendação de correção:**
  1. Rejeitar `tailscale-funnel-request` globalmente em `security_gate_middleware` (`routes/mod.rs:239`).
  2. Se a requisição contiver `is_tailscale_host(Host)` ou qualquer header `tailscale-*` / `x-forwarded-*` / `forwarded`, **proibir** o fallback `lan_mode` tanto em `enforce_ai_or_session_network_gate` quanto em `resolve_sync_authorization_with_policy` (exigindo aprovação explícita de `is_trusted_tailscale_user_request_with_policy` ou `SyncAuthMode::Token`), e condicionar `Set-Cookie` em `static_pwa.rs:150` ao mesmo gate de `/api/session`.
  3. Remover `SyncAuthMode::Session` para peers não-loopback sem Tailscale quando `ASBUILDO_SYNC_TOKEN` estiver configurado (ou exigir opt-in separado explícito se desejado).
- **Componentes potencialmente afetados pela correção:** `asbuildo-server/src/security.rs`, `asbuildo-server/src/routes/{mod,ai,static_pwa}.rs`, `scripts/dev-server.mjs`, `asbuildo-server/tests/http_contracts.rs`, `test/dev-server-security.test.js`.
- **Estratégia de validação pós-correção:** Testes de integração em Rust (`http_contracts.rs`) e Node com `lanMode = true` + `tailscaleAllowedUsers = ['owner@corp.com']` validando `403`/`401` após `GET /` para `intruder@evil.org`, `X-Forwarded-For: 203.0.113.9` e `Tailscale-Funnel-Request: ?1`.
- **Referência técnica aplicável:** OWASP API Security Top 10:2023 (`API2:2023 Broken Authentication`, `API5:2023 Broken Function Level Authorization`), CWE-287, CWE-863.

---

### `ASB-2026-03` — Exaustão de memória (OOM-Kill sob `mem_limit: 192m`) em `MeasurementPhotoJobs`, `GET .../measurement-assets/:id` e `XaiClient::post_json`

- **Identificador único:** `ASB-2026-03`
- **Título:** Exaustão de memória (OOM-Kill do container sob `mem_limit: 192m`) por retenção de buffers multi-MB através de `.await` em `MeasurementPhotoJobs` (`~193,3 MiB` em 1 worker), `GET .../measurement-assets/:assetId` sem semáforo (`~101 MiB`/req) e `res.text()` ilimitado
- **Categoria:** Performance, Escalabilidade & Resiliência (Backend / Gerenciamento de Memória)
- **Severidade:** **P1 — Alto** (`CVSS:3.1/AV:A/AC:L/PR:L/UI:N/S:U/C:N/I:N/A:H` — **5.7 Medium**)
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `docker-compose.yml` (`7`: `mem_limit: 192m`)
  - `asbuildo-server/src/services/photo_jobs.rs` — `MeasurementPhotoJobs::new` (`194–201`), `execute_job` (`826–853`), `create` (`999–1070`)
  - `asbuildo-server/src/services/xai.rs` — `post_json` (`185`), `clarify_measurement_photo_to_line_drawing` (`531–623`)
  - `asbuildo-server/src/routes/sync.rs` — `handle_sync_snapshot_by_id` (`199–206`), `handle_sync_session_by_id` (`295–305`), `handle_sync_measurement_asset` (`367–370`)
  - `asbuildo-server/src/db.rs` — `get_measurement_asset_tx` (`2226–2264`)
- **Comportamento esperado:** Sob o limite rígido de produção `mem_limit: 192m`, cada operação de mídia até `16 MiB` (`MAX_MEASUREMENT_IMAGE_BYTES`) deve liberar buffers intermediários antes de pontos `.await` e serializar tanto uploads quanto downloads/workers pesados para manter o pico agregado de RSS seguramente abaixo de `150 MiB`.
- **Comportamento observado:**
  1. **Worker Imagine (`~193,33 MiB` líquidos em UM único worker, até 2 simultâneos):** Para uma foto de `16 MiB` e retorno de `12 MiB`, `execute_job` (`photo_jobs.rs:827-836`) mantém `src_bytes` (`16,00 MiB`) e `b64` (`21,33 MiB`) vivos no estado do `Future` durante o `.await` de 120s, somados à `data_url` na closure (`21,33 MiB`), ao `inspected` #1 (`37,33 MiB`) e `body: Value` (`21,33 MiB`) em `xai.rs:531-552` (total **`117,33 MiB` de buffers de entrada mortos** — o `let inspected = ...` na linha `611` apenas sombreia o identificador em Rust **sem executar `Drop` no `inspected` da linha `531`**!). Ao somar `buf` (`16 MiB`), `parsed` (`16 MiB`), `candidate` (`16 MiB`) e `inspected` #2 (`28 MiB`) na linha `612`, **1 único worker aloca `193,33 MiB` simultâneos** (e `AI_MAX_CONCURRENT_DEFAULT = 2` permite 2 workers + 1 upload concorrente!).
  2. **Download de foto cotada sem semáforo (`~101 MiB` por `GET`):** `GET /api/sync/sessions/:id/measurement-assets/:asset_id` (`routes/sync.rs:367-370`) não adquire `state.media_upload_gate`; `get_measurement_asset_tx` (`db.rs:2226-2264`) mantém simultaneamente `durl` (`21,33 MiB`), `durl.clone()` (`21,33 MiB`), `ValidatedMeasurementAsset` (`37,33 MiB`, retido através de `tx_find_one.await`) e o JSON serializado (`21,33 MiB`). Dois `GET` paralelos durante `pullFromSync` estouram `192m`.
  3. **Demais leituras sem cota/gate:** `photo_jobs::create` (`photo_jobs.rs:999` vs `1070`) decodifica `37,33 MiB` antes de checar o limite da fila; `XaiClient::post_json` (`xai.rs:185`) chama `res.text().await` sem teto de bytes; e `PUT` de sessão (`includePhoto=false`, `8 MiB`) / snapshot (`8 MiB`) não usam `media_upload_gate`.
- **Evidência técnica:** Contabilização determinística dos escopos léxicos através dos pontos `.await` em `photo_jobs.rs:827-852`, `xai.rs:531-623` e `db.rs:2226-2264` confrontada com `docker-compose.yml:7` (`mem_limit: 192m`).
- **Causa raiz:** Retenção involuntária de vetores e strings Base64 multi-MB em variáveis locais vivas através de `.await` no compilador Rust + falta de `drop(...)` explícito + ausência de `media_upload_gate` nas rotas `GET` de assets e nos workers de background.
- **Condições necessárias para ocorrência:** Uso de fotos cotadas próximas ao limite suportado (`10–16 MiB`, comum em câmeras de 48–200 MP com `maxEdge: 4096`) em container com `mem_limit: 192m`, ou download simultâneo de 2 fotos grandes no pull de sincronização.
- **Procedimento seguro de reprodução:** Em container Docker local com `--memory=192m`, submeter 1–2 jobs `POST /api/ai/measurement-photo-jobs` com JPEG sintético válido de `15,5 MiB` contra mock local de `/v1/images/edits` retornando PNG Base64 de `11,5 MiB` (ou disparar 2 `GET .../measurement-assets/:id` simultâneos de `15,5 MiB`) e observar `OOMKilled: true` no `docker inspect`.
- **Impacto funcional:** Queda abrupta (`SIGKILL`) do servidor durante geração de croqui ou sincronização de fotos, interrompendo todas as requisições concorrentes.
- **Impacto sobre segurança e integridade dos dados:** Negação de serviço (DoS acidental ou intencional) e transição de jobs em voo para `outcome_unknown` após reinício do container.
- **Probabilidade ou exposição estimada:** **Média-Alta** em campo ao sincronizar ou gerar croquis de fotos de alta resolução na VPS de 1 GB RAM.
- **Recomendação de correção:**
  1. Em `photo_jobs.rs:827-836` e `xai.rs:531-615`, aplicar `drop(src_bytes)`, `drop(b64)`, extrair os bytes sanitizados descartando `inspected` #1 **antes** de montar `body`, serializar `body` em `Vec<u8>` e executar `drop(body)` **antes** de `.send().await` (reduzindo o pico do worker de `~193 MiB` para `< 60 MiB`), além de checar `running_count()` antes de `inspect_image_data_url` em `photo_jobs::create` e limitar `AI_MAX_CONCURRENT_DEFAULT` de Imagine sob `192m` ou compartilhar `media_upload_gate`.
  2. Adquirir `media_upload_gate` (ou retornar stream binário direto em vez de Base64 clonado 4× em JSON) em `GET .../measurement-assets/:asset_id`, eliminando `durl.clone()` e `drop(verified.decoded_bytes)` antes do `.await` em `db.rs:2247`.
  3. Substituir `res.text().await` em `XaiClient::post_json` (`xai.rs:185`) por leitura em stream limitada (ex.: `2 MiB`).
- **Componentes potencialmente afetados pela correção:** `asbuildo-server/src/services/{photo_jobs,xai}.rs`, `asbuildo-server/src/routes/sync.rs`, `asbuildo-server/src/db.rs`.
- **Estratégia de validação pós-correção:** Teste de estresse em container `--memory=192m` com 4 jobs concorrentes de `16 MiB` + 4 downloads concorrentes de `16 MiB`, monitorando `memory.peak` no cgroup (`< 140 MiB`).
- **Referência técnica aplicável:** OWASP API Security Top 10:2023 (`API4:2023 Unrestricted Resource Consumption`), CWE-400, CWE-770.

---

### `ASB-2026-04` — Uso de `reading1` de medida reprovada (`needsRecollect: true`) em `evaluatePlumbContext` e subestimação de `plumbLossMm` em `computeFocusedRigidBody`

- **Identificador único:** `ASB-2026-04`
- **Título:** `evaluatePlumbContext` consome `reading1` de medida reprovada (`needsRecollect: true`) e `computeFocusedRigidBody` usa `recordedMm` em vez de `maxMagnitudeMm`, subestimando a perda por desaprumo de módulos rígidos em nichos
- **Categoria:** Lógica Funcional, Metrologia & Geometria
- **Severidade:** **P1 — Alto**
- **Nível de confiança:** Confirmado por reprodução
- **Arquivo, função e linha:**
  - `js/domain/validationEngine.js` — `evaluatePlumbContext` (`944–980`)
  - `js/domain/rigidBody.js` — `computeFocusedRigidBody` (`43–57`, `75`)
  - `js/domain/nicheReport.js` — `formatNicheReport` (`93–108`)
  - `js/domain/export.js` — `exportHumanReport` (`469`)
- **Comportamento esperado:** (1) Medidas reprovadas em recoleta (`needsRecollect: true` / `asBuiltMm == null` sem exceção de spread aceita) jamais devem fornecer milímetros ativos para cálculos de corpo rígido (`dependentsPending` deve ser `true`); (2) para medidas válidas de desaprumo (`geometric_deviation`), o desconto conservador de encaixe rígido (`plumbLossMm`) deve usar `maxMagnitudeMm = max(|r1|, |r2|, |r3|)` conforme o contrato `CONTRATOS-OPERACIONAIS.md` (Linhas 16 e 50).
- **Comportamento observado:**
  1. Em `validationEngine.js:944`, `evaluatePlumbContext` não verifica `measure.needsRecollect` nem `measure.status` e avalia `const recordedMm = finiteMm(measure?.asBuiltMm) ?? finiteMm(measure?.reading1);`. Quando o operador coleta um trio disperso como `[4, 8, 12] mm` (`spread = 8 > 5`, reprovado com `needsRecollect: true` e `asBuiltMm: null`), `evaluatePlumbContext` captura **`reading1 = 4 mm`**, reporta `status: 'pass'` e `dependentsPending: false`!
  2. Em `rigidBody.js:56`, `computeFocusedRigidBody` calcula `plumbLossMm = roundMm(Math.abs(plumb.recordedMm || 0) * (pieceH / plumb.baseHeightMm))` usando `recordedMm` (`4 mm` no caso reprovado, ou a média `8 mm` se o spread for aceito, ou `0 mm` se leituras assinadas simétricas tiverem média zero) em vez de `plumb.maxMagnitudeMm` (`12 mm`), superestimando `bodyWidthMm` em até **`8 mm`** no `formatNicheReport` publicado em `relatorio.txt` e nos snapshots congelados.
- **Evidência técnica:** Reproduzido em `POC-DOM-05` (`04_VALIDATION_EVIDENCE.md`): para `target_<pid>::plumb` com `[4, 8, 12] mm` e `plumbBaseHeightMm = 2600 mm` em nicho de `2400 × 2600 mm`, `computeFocusedRigidBody` retornou `ok: true`, `recordedMm: 4`, `maxMagnitudeMm: 12`, `plumbLossMmComputed: 4` (erro não-conservador de `8 mm`, `bodyWidthMm = 2396 mm` em vez de `2388 mm`).
- **Causa raiz:** Fallback `?? finiteMm(measure?.reading1)` sem guarda de publicabilidade (`isMeasurePublishable` / `!measure.needsRecollect`) em `evaluatePlumbContext`, combinado ao uso de `plumb.recordedMm` em vez de `plumb.maxMagnitudeMm` em `rigidBody.js:56`.
- **Condições necessárias para ocorrência:** Projeto focado `niche` com medição de prumo apresentando dispersão entre as 3 leituras (seja pendente de recoleta, dentro da tolerância da trena de 15 mm, ou com spread aceito).
- **Procedimento seguro de reprodução:** Criar sessão `niche` com `width_1..2 = 2400`, `height_1..2 = 2600`, gravar `recordTripleMeasure(s, plumbId, 4, 8, 12)` com `plumbDirection: 'in', plumbBaseHeightMm: 2600` e inspecionar `computeFocusedRigidBody(s)` e `formatNicheReport(s)`.
- **Impacto funcional:** Armário/módulo rígido fabricado pelo `bodyWidthMm` do relatório de nicho pode travar fisicamente na montagem por falta de folga para absorver o desaprumo máximo real da parede.
- **Impacto sobre segurança e integridade dos dados:** Violação direta de dois contratos normativos (`CONTRATOS-OPERACIONAIS.md`: *"estatísticas incompatíveis retiram os números das conclusões ativas"* e *"desvios geométricos usam a maior magnitude"*).
- **Probabilidade ou exposição estimada:** **Alta** em obras reais com alvenaria fora de prumo medida com trena manual (tolerância `15 mm`, onde `[4, 8, 12]` passa direto como `ok` com `recordedMm = 8` vs `maxMagnitudeMm = 12`).
- **Recomendação de correção:** Em `evaluatePlumbContext` (`validationEngine.js:944`), exigir medida publicável (`!measure.needsRecollect && !measure.notApplicable && measure.asBuiltMm != null`) antes de publicar `recordedMm`/`maxMagnitudeMm`; em `computeFocusedRigidBody` (`rigidBody.js:56`), substituir `Math.abs(plumb.recordedMm || 0)` por `plumb.maxMagnitudeMm ?? Math.abs(plumb.recordedMm || 0)` (e marcar `dependentsPending` se o prumo estiver em recoleta/conflito).
- **Componentes potencialmente afetados pela correção:** `js/domain/validationEngine.js`, `js/domain/rigidBody.js`, `js/domain/nicheReport.js`, `test/nt-asb-validacao-001.test.js`.
- **Estratégia de validação pós-correção:** Testes unitários para `[4, 8, 12]` sob laser (`needsRecollect: true` $\rightarrow$ prumo não aplicado como válido) e sob trena (`tolerance 15 mm` $\rightarrow$ `plumbLossMm === 12 mm`).
- **Referência técnica aplicável:** `docs/NT-ASB-VALIDACAO-001.md` (`D04` e `D05`), `docs/CONTRATOS-OPERACIONAIS.md` (Linhas 16 e 50).

---

### `ASB-2026-05` — Auto-sync em conflito `409 VERSION_CONFLICT` busca sessão remota sem `?includePhoto=1`, apagando anexos locais e omitindo mídias remotas

- **Identificador único:** `ASB-2026-05`
- **Título:** Regressão incompleta de `AUDIT-01` no auto-sync (`includePhoto: false`): conflito `409 VERSION_CONFLICT` faz `GET` sem `?includePhoto=1`, apagando `measures[*].attachments` locais e perdendo mídias remotas após avançar `acceptSyncBase`
- **Categoria:** Sincronização Distribuída & Integridade de Dados
- **Severidade:** **P1 — Alto**
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `js/app/adapters/networkAdapter.js` — `putSyncSession` (`401`, `420–480`)
  - `js/app/controllers/libraryController.js` — `syncAllPendingToServer` / `pushActiveToSync` (`1482–1565`)
  - `js/domain/measureConflicts.js` — `mergeMeasureRevisions` (`73–77`)
  - `crates/asbuildo-core/src/session.rs` — `build_session_file` (`1374–1379`)
- **Comportamento esperado:** Em qualquer conflito concorrente `409 VERSION_CONFLICT` (inclusive durante o auto-sync padrão de fundo onde `includePhoto === false`), o cliente deve preservar 100% dos anexos fotográficos locais (`measures[*].attachments`) e das fotos/ativos adicionados por outros dispositivos antes de confirmar a nova revisão em `acceptSyncBase`.
- **Comportamento observado:**
  1. Em `networkAdapter.js:401`, `const q = includePhoto ? '?includePhoto=1' : '';` define `q = ''` em todos os auto-syncs (`includePhoto = false`). Na linha `426`, ao receber `409 VERSION_CONFLICT`, o cliente busca `GET /api/sync/sessions/${id}${q}` **sem `?includePhoto=1`**.
  2. O servidor (`build_session_file(&session, false, false)`) retorna `received.session` com `widePhotos: []`, `clarifiedPhotos: []` e `measures[*].attachments: []` (sem `keepPhotoMeta`).
  3. Na 1ª reconciliação (`networkAdapter.js:468`), `reconciledSession` fica com todos os anexos legados zerados (`[]`). Na 2ª reconciliação (`libraryController.js:1530-1536`), `mergeMeasureRevisions` (`measureConflicts.js:74`) compara `local` (`a`, que tem `[att_1]` intocado, logo `equivalent(a, ancestor) === true`) contra `body.reconciledSession` (`b`, com `attachments: []`): a regra `if (equivalent(a, ancestor)) return { entry: cloneEntry(b) }` **interpreta a ausência de bytes como exclusão remota e apaga silenciosamente todos os `measures[*].attachments` legados locais do aparelho**!
  4. Simultaneamente, qualquer `widePhoto`, `clarifiedPhoto` ou `measurementPhotoAsset` enviado pelo outro dispositivo fica ausente localmente (pois `photoTransfer.pull` na linha `466` só roda `if (includePhoto)`), mas `acceptSyncBase` (`libraryController.js:1560`) marca a revisão `R+1` como sincronizada.
- **Evidência técnica:** Código verificado em `networkAdapter.js:401, 426, 465-472`, `libraryController.js:1482-1564` e `measureConflicts.js:73-77` (a correção anterior `AUDIT-01` cobriu apenas chamadas com `includePhoto: true`).
- **Causa raiz:** Reuso da query string `q` (`''` quando `includePhoto === false`) no `GET` de recuperação de conflito `409` combinado à ausência de `?keepPhotoMeta=1` / `?includePhoto=1` no `GET` do servidor.
- **Condições necessárias para ocorrência:** Dois aparelhos editando o mesmo cômodo com auto-sync ativo (comportamento padrão de campo com checkbox "Incluir fotos" desligado) gerando `409 VERSION_CONFLICT`.
- **Procedimento seguro de reprodução:** Contra instância local em diretório temporário, gravar sessão rev 1 com anexo em `wall_1_length`; atualizar `wall_2_length` pelo cliente B (rev 2); no cliente A (ainda na base rev 1), editar `wall_3_length` e chamar `putSyncSession(..., { includePhoto: false })`; verificar que `wall_1_length.attachments` local foi esvaziado para `[]`.
- **Impacto funcional:** Desaparecimento silencioso de fotos anexadas às etapas no aparelho de campo e não recebimento de fotos tiradas por outro operador no mesmo cômodo.
- **Impacto sobre segurança e integridade dos dados:** Perda silenciosa de dados de mídia no armazenamento local (`localStorage`/`syncBases`) durante resolução automática de conflito OCC.
- **Probabilidade ou exposição estimada:** **Alta** em operação multi-dispositivo (celular + PC/tablet), pois todo auto-sync usa `includePhoto: false`.
- **Recomendação de correção:** Em `networkAdapter.js:426`, forçar sempre `?includePhoto=1` no `GET` disparado dentro do ramo `409 VERSION_CONFLICT` (ou adicionar suporte a `?keepPhotoMeta=1` no servidor preservando metadados sem trafegar bytes, reidratando os bytes locais existentes antes de `mergeMeasureRevisions` e enfileirando download pendente das novas mídias remotas).
- **Componentes potencialmente afetados pela correção:** `js/app/adapters/networkAdapter.js`, `js/app/controllers/libraryController.js`, `js/domain/measureConflicts.js`.
- **Estratégia de validação pós-correção:** Estender o teste `AUDIT-01` em `test/adversarial-audit-2026-12-04.test.js` com `includePhoto: false` no `putSyncSession` conflitante, exigindo preservação integral de `measures[*].attachments` locais e das fotos remotas.
- **Referência técnica aplicável:** `docs/CONTRATOS-OPERACIONAIS.md` (Linhas 14 e 46 — *Concorrência* e *Base de sync*).

---

### `ASB-2026-06` — Ressurreição de medidas inteiras excluídas em `merge_preserved_session_media` / `mergeStoredSessionMedia` quando possuíam anexo fotográfico

- **Identificador único:** `ASB-2026-06`
- **Título:** `merge_preserved_session_media` (Rust) e `mergeStoredSessionMedia` (JS) ressuscitam `MeasureEntry` inteiros excluídos (`proSequence`, `ceilingPanels`, medidas descartadas e chaves legadas) se possuíam anexo na revisão anterior
- **Categoria:** Persistência, Sincronização & Integridade de Dados
- **Severidade:** **P1 — Alto**
- **Nível de confiança:** Confirmado por reprodução
- **Arquivo, função e linha:**
  - `crates/asbuildo-core/src/session.rs` — `merge_preserved_session_media` (`477–500`), `is_measure_tombstoned_by_project` (`536–549`)
  - `js/domain/sessionFile.js` — `mergeStoredSessionMedia` (`240–265`)
  - `scripts/sync-store.mjs` (`430–440`) e `scripts/mongo-store.mjs`
- **Comportamento esperado:** Preservar bytes de mídia sob `mediaSyncMode: 'merge'` nunca deve recriar entradas de medidas (`asBuiltMm`, leituras, status `"ok"`) que foram intencionalmente removidas de `session.measures` pelo cliente (ex.: remoção de abertura/parede Pro, painel de forro ou descarte de medida).
- **Comportamento observado:** Como o cliente envia sempre `mediaSyncMode: 'merge'`, quando uma medida `step_id` deixa de existir em `next_m` (ex.: `removeProOpening` apaga `pro_window_1_width` e grava `proo_window_1` em `proSequenceRemovedIds` sem emitir `deletedMedia` para os anexos daquela medida), `crates/asbuildo-core/src/session.rs:490-497` verifica apenas `is_measure_tombstoned_by_project` (que só olha `surveyProjectRemovedIds` com separador `::`, ignorando `proSequenceRemovedIds`, `ceilingPanelRemovedIds`, descartes e chaves legadas `target_<proj>_<field>`), clona `prev_obj` inteiro (`asBuiltMm: 1200`, `status: "ok"`) e o reinsere em `next_m`. `hydrate_session` em seguida **não** remove a medida, persistindo a medida fantasma no MongoDB/`DiskStore` e devolvendo-a ao cliente.
- **Evidência técnica:** Reproduzido em `POC-SYNC-05` (`04_VALIDATION_EVIDENCE.md`): `pro_window_1_width` (`1200 mm` + `att_w1`) deletada de `incoming.measures` com `incoming.proSequenceRemovedIds = ['proo_window_1']` foi integralmente ressuscitada (`resurrectedMeasure: true, resurrectedAsBuiltMm: 1200`).
- **Causa raiz:** A rotina de preservação de mídia restaura o `MeasureEntry` completo quando a chave desaparece de `next.measures`, em vez de preservar anexos apenas para medidas que continuam existindo em `next.measures`.
- **Condições necessárias para ocorrência:** Qualquer abertura Pro, parede Pro, detalhe de parede, painel de forro ou medida individual que tenha recebido foto/anexo antes de ser excluída e sincronizada.
- **Procedimento seguro de reprodução:** Chamar `mergeStoredSessionMedia(incomingSemMedida, prevComMedidaEAnexo, { prune: false, merge: true })` (ou `PUT /api/sync/sessions/:id` com `mediaSyncMode: "merge"`) e verificar `session.measures.pro_window_1_width`.
- **Impacto funcional:** Vãos/elementos excluídos pelo medidor reaparecem nas medições e exportações após sincronizar.
- **Impacto sobre segurança e integridade dos dados:** Violação do contrato de tombstones e corrupção silenciosa do mapa `session.measures` no banco central.
- **Probabilidade ou exposição estimada:** **Média-Alta** em levantamentos no Modo Profissional com registro fotográfico por elemento.
- **Recomendação de correção:** Em `crates/asbuildo-core/src/session.rs:490` e `js/domain/sessionFile.js:252`, **não** reinserir `prev_obj` quando `!next_m.contains_key(step_id)` (preservar anexos remotos apenas quando a medida existe em `next_m` com `attachments` sem bytes), além de filtrar `proSequenceRemovedIds` e `ceilingPanelRemovedIds` em `hydrate_session` (Rust e JS) e emitir `deletedMedia` ao remover itens com anexos.
- **Componentes potencialmente afetados pela correção:** `crates/asbuildo-core/src/session.rs`, `js/domain/sessionFile.js`, `js/domain/session.js`, `js/domain/proSequence.js`.
- **Estratégia de validação pós-correção:** Teste unitário em Rust e Node provando que excluir `pro_window_1` com anexo e fazer `PUT` (`mediaSyncMode: 'merge'`) remove definitivamente `pro_window_1_*` e limpa seu documento em `media`.
- **Referência técnica aplicável:** `docs/CONTRATOS-OPERACIONAIS.md` (Linha 47 — *Exclusão*), CWE-459 (Incomplete Cleanup).

---

### `ASB-2026-07` — Ressurreição pós-wipe de fotos, `syncBases`, IndexedDB e tombstones nos apps Tauri e PWA

- **Identificador único:** `ASB-2026-07`
- **Título:** Quebra da garantia de expurgo total na Central de Privacidade: escritas nativas `void` sem `wipe_generation` em `NativeLocalStore`, `prepareLegacyMedia` antes de `isWiped()` recriando IndexedDB e `syncSnapshots` sem guarda de wipe
- **Categoria:** Segurança, Privacidade & Gerenciamento de Estado (Tauri Nativo / Frontend)
- **Severidade:** **P1 — Alto** (`CVSS:3.1/AV:L/AC:H/PR:N/UI:R/S:U/C:H/I:L/A:N` — **5.3 Medium**)
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `crates/asbuildo-core/src/local_store.rs` — `set_kv` (`226–240`, `371`), `set_kv_batch` (`387`), `put_media_asset` (`544–589`), `put_sync_base` (`638–654`) vs `save_config_if_unwiped` (`522–542`) e `wipe_all_local_data` (`762–805`)
  - `js/app/adapters/measurementMediaAdapter.js` — `putAsset` (`168–174`), `putLegacyAsset` (`216–227`), `putSyncBase` (`253–264`)
  - `js/app/controllers/libraryController.js` — `importLibraryBackup` (`770`), `pullSessionById` (`1255`), `pullFromSync` (`1641`), `flushDeletedSnapshot` (`1704–1706`), `syncSnapshots` (`1734–1786`)
  - `js/app.js` — `migrateLegacyMediaStorage` (`41–51`)
- **Comportamento esperado:** Após o usuário confirmar *"Limpar todos os dados locais"* (`ASBUILDO`), nenhuma operação assíncrona iniciada antes do wipe pode recriar fotos em `AppLocalData`, reabrir/popular o banco IndexedDB deletado, gravar `syncBases` ou continuar enviando snapshots pré-wipe.
- **Comportamento observado:**
  1. Em `local_store.rs`, `wipe_all_local_data` incrementa `self.wipe_generation`, mas **somente** `save_config_if_unwiped` lê esse contador; `put_media_asset`, `put_sync_base`, `set_kv` e `set_kv_batch` gravam incondicionalmente em disco.
  2. Em `measurementMediaAdapter.js:169, 217, 254`, as gravações nativas disparam `void blobToRawBase64(blob).then((b64) => tauriInvoke('asbuildo_media_put_asset', ...))` **fora da fila FIFO `enqueueStorageMutation` e sem checar `wipeEpoch`** (inclusive a partir de `migrateLegacyMediaStorage` no boot, cujo `Promise.race` de 8s em `js/app.js:41` não cancela a migração em fundo). Se o wipe ocorrer durante a codificação Base64 de uma foto grande, `.bin` e `.meta.json` são recriados em `AppLocalData/measurement-assets/` após o término do wipe.
  3. Em `libraryController.js:770, 1255, 1641, 1785`, `await prepareLegacyMedia(...)` é chamado **na linha anterior** a `if (isWiped())`, reabrindo e populando o banco IndexedDB `asbuildo_measurement_media_v1` recém-apagado caso um pull/import estivesse em voo.
  4. Em `libraryController.js:1704-1771`, `syncSnapshots` não verifica `isWiped()` no loop de upload nem antes de `recordSnapshotDeletion` em respostas `410`.
- **Evidência técnica:** Comparação direta entre `save_config_if_unwiped` (`local_store.rs:532`) e `put_media_asset` (`local_store.rs:581`, sem `expected_generation`), e ordem das linhas `1641` (`await prepareLegacyMedia`) vs `1642` (`if (isWiped())`) em `libraryController.js`.
- **Causa raiz:** Cobertura parcial da barreira transacional `wipeEpoch` / `wipe_generation` introduzida na `v2.2.0` (`AUDIT-09`/`AUDIT-10`), que protegeu `native_config.json` e `pushActiveToSync`, mas deixou de fora os adaptadores de mídia binária e `syncSnapshots`.
- **Condições necessárias para ocorrência:** Usuário acionar limpeza de privacidade enquanto há captura/migração de foto pesada ou sincronização/pull em segundo plano.
- **Procedimento seguro de reprodução:** Iniciar `putAsset` com Blob de 12 MiB (ou simular latência em `blobToRawBase64` / `pullFromSync`), executar `onPrivacyClearAll` antes da resolução da Promise e verificar arquivos residuais em `AppLocalData/measurement-assets/` e registros no IndexedDB.
- **Impacto funcional:** Dados que o usuário acredita terem sido apagados permanecem no dispositivo (ou continuam subindo via `syncSnapshots`).
- **Impacto sobre segurança e integridade dos dados:** Retenção indevida de fotografias de interiores de imóveis de clientes após expurgo explícito de privacidade (LGPD / contrato de privacidade do produto).
- **Probabilidade ou exposição estimada:** **Média** (condicionada a concorrência com I/O de mídia ou rede em andamento, como logo após abrir o app ou capturar fotos em lote).
- **Recomendação de correção:**
  1. Exigir `expected_wipe_generation: u64` em todos os comandos mutáveis do `NativeLocalStore` (`set_kv`, `set_kv_batch`, `put_media_asset`, `put_sync_base`), encadeando todas as chamadas IPC de mídia na mesma fila serial de `tauriNativeBridge.js` com verificação de `wipeEpoch` antes e depois de `blobToRawBase64`.
  2. Mover `if (isWiped()) return ...;` para **antes** de `await prepareLegacyMedia(...)` nas 4 funções de `libraryController.js` e adicionar checagens `if (isWiped())` dentro de `syncSnapshots` e `flushDeletedSnapshot`.
- **Componentes potencialmente afetados pela correção:** `crates/asbuildo-core/src/local_store.rs`, `src-tauri/src/lib.rs`, `js/app/adapters/{tauriNativeBridge,measurementMediaAdapter}.js`, `js/app/controllers/libraryController.js`.
- **Estratégia de validação pós-correção:** Testes unitários em `crates/asbuildo-core` (`put_media_asset` com geração anterior ao `wipe_all_local_data` deve falhar sem escrever em disco) e em `test/adversarial-audit-*.test.js` cobrindo `prepareLegacyMedia` e `syncSnapshots` concorrentes ao wipe.
- **Referência técnica aplicável:** `docs/CONTRATOS-OPERACIONAIS.md` (Linhas 19 e 55 — *Privacidade* e *Limpeza de privacidade*), CWE-367 (TOCTOU Race Condition), CWE-212 (Improper Removal of Sensitive Information).

---

### `ASB-2026-08` — Stored HTML/CSS Injection e DOM Clobbering via nome de projeto focado em `renderWallPlumbPanelDom`

- **Identificador único:** `ASB-2026-08`
- **Título:** Stored HTML/CSS Injection e DOM Clobbering na aba `3 · Revisar` via `activeSurveyProject(session).name` não escapado em `renderWallPlumbPanelDom`
- **Categoria:** Segurança da Aplicação & Frontend (CWE-79 / Injeção DOM)
- **Severidade:** **P2 — Médio** (`CVSS:3.1/AV:N/AC:L/PR:N/UI:R/S:U/C:L/I:L/A:N` — **5.4 Medium**; execução de JS inline bloqueada pela CSP `script-src 'self'`)
- **Nível de confiança:** Confirmado por reprodução
- **Arquivo, função e linha:**
  - `js/ui/reviewView.js` — `renderWallPlumbPanelDom` (`1051–1072`, especificamente linhas `1059` e `1066`)
  - `js/domain/surveyProjects.js` — `clean` / `normalizeProjectState` (`42`, `291`)
- **Comportamento esperado:** Todo texto controlado pelo usuário ou proveniente de arquivos `.json` importados / sincronizados deve passar por `escapeHtml(...)` antes de ser concatenado em `innerHTML`.
- **Comportamento observado:** Em `js/ui/reviewView.js:1058-1066`, quando `row.source === 'target'` (projeto focado `wall` ou `niche` com desaprumo completo `Δx + H`), `wallLabel` recebe `activeSurveyProject(session).name` (que aceita `<`, `>`, `"`, `'` até 80/160 caracteres) e é interpolado cru em `<div class="plumb-title">Desaprumo ${wallLabel}</div>` dentro de `panel.innerHTML`. Embora `script-src 'self'` no `asbuildo-server` e no Tauri bloqueie `<script>` e `onerror=`, a CSP permite `style-src 'self' 'unsafe-inline'` e `img-src 'self' data: blob:`, viabilizando sobreposição visual arbitraria (*UI spoofing* do selo de aprovação na tela de Revisão) e *DOM Clobbering* (`id="..."` / `data-action="..."`) sobre seletores consultados globalmente pelos controllers (além de Stored XSS completo se aberto em servidor estático de desenvolvimento sem header CSP).
- **Evidência técnica:** Confirmado em `POC-FE-01` (`04_VALIDATION_EVIDENCE.md`) e inspeção direta da linha `1066`:
  ```js
  return `<div class="plumb-card${flag ? ' flag' : ''}">
    <div class="plumb-title">Desaprumo ${wallLabel}</div>
  ```
- **Causa raiz:** Omissão pontual de `escapeHtml(wallLabel)` ao estender `renderWallPlumbPanelDom` de rótulos numéricos fixos (`Parede N` / `Pano N`) para nomes livres de projetos focados (`row.source === 'target'`).
- **Condições necessárias para ocorrência:** Sessão com projeto focado (`wall` ou `niche`), leitura de prumo completa (`Δx` + altura base `H`) e `project.name` contendo marcação HTML (via digitação, arquivo `.asbuildo.json` compartilhado ou Sync).
- **Procedimento seguro de reprodução:** Criar projeto `niche` com nome `<span id="fake-seal" style="color:green">APROVADO</span>`, preencher prumo + `plumbBaseHeightMm` e abrir a aba `3 · Revisar`.
- **Impacto funcional:** Corrupção de layout ou falsificação visual de elementos da interface na tela de Revisão quando o nome do projeto contém `<` ou `>`.
- **Impacto sobre segurança e integridade dos dados:** Injeção persistente de HTML/CSS e sombreamento de IDs do DOM na superfície principal de conferência técnica.
- **Probabilidade ou exposição estimada:** **Média** ao abrir arquivos `.json` de terceiros ou sincronizar ambientes externos.
- **Recomendação de correção:** Alterar a linha `1066` de `js/ui/reviewView.js` para `<div class="plumb-title">Desaprumo ${escapeHtml(wallLabel)}</div>`.
- **Componentes potencialmente afetados pela correção:** `js/ui/reviewView.js` (e regeneração de `sw-precache.js` via `npm run pwa:build`).
- **Estratégia de validação pós-correção:** Teste unitário/browser verificando que `<img src=x onerror=alert(1)>` no nome do projeto focado aparece escapado como `&lt;img...` em `#wall-plumb-panel`.
- **Referência técnica aplicável:** OWASP Top 10:2021 (`A03:2021 Injection`), OWASP ASVS `V5.3.3`, CWE-79.

---

### `ASB-2026-09` — Exfiltração de `ASBUILDO_SYNC_TOKEN` ao trocar `serverUrl` nativo antes de validar `/api/health` e exposição em claro no IPC

- **Identificador único:** `ASB-2026-09`
- **Título:** Envio automático de `ASBUILDO_SYNC_TOKEN` para `serverUrl` não verificado ao alterar servidor nos apps nativos Tauri e retorno do token em claro em `asbuildo_get_native_config`
- **Categoria:** Segurança da Aplicação (Tauri Nativo / Gestão de Credenciais)
- **Severidade:** **P2 — Médio** (`CVSS:3.1/AV:N/AC:H/PR:N/UI:R/S:C/C:H/I:N/A:N` — **5.8 Medium**)
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `js/app/shell/domShell.js` — listener `saveUrlBtn` (`1271–1289`)
  - `src-tauri/src/lib.rs` — `asbuildo_get_native_config` (`205–212`), `asbuildo_set_native_config` (`215–235`)
  - `src-tauri/src/http_bridge.rs` — `apply_sync_auth_headers` (`196–207`), `execute` (`251–259`), `request_json` (`268–317`)
- **Comportamento esperado:** Quando o usuário altera `serverUrl` para uma nova origem (`scheme://host:port`), o aplicativo não deve herdar nem enviar o `ASBUILDO_SYNC_TOKEN` da origem anterior sem confirmação explícita e sem antes validar criptograficamente `/api/health` (`validate_health_payload`) **sem** cabeçalhos de autenticação; além disso, `asbuildo_get_native_config` deve mascarar `sync_token` assim como já mascara `tuya_credentials.local_key`.
- **Comportamento observado:**
  1. Em `domShell.js:1276-1287`, clicar em *"Salvar servidor"* lê `existingToken` e o regrava junto com a nova `nextUrl`, disparando imediatamente `void api.refreshAiStatus()` (`GET /api/ai/status`).
  2. No lado Rust, mesmo quando `sync_token` não é reenviado, `asbuildo_set_native_config` (`lib.rs:220-229`) preserva `current.sync_token` ao trocar `server_url`, e `NativeHttpBridge` (`http_bridge.rs:201-205`) anexa `X-Asbuildo-Sync-Token` e `Authorization: Bearer <token>` em **todas** as requisições — inclusive em `/api/health` antes de verificar `validate_health_payload`!
  3. `asbuildo_get_native_config` (`lib.rs:205-212`) zera `local_key`, mas devolve `sync_token` completo em claro ao WebView (`withGlobalTauri: true`).
- **Evidência técnica:** Leitura cruzada de `domShell.js:1275-1288`, `src-tauri/src/lib.rs:205-235` e `src-tauri/src/http_bridge.rs:196-260`.
- **Causa raiz:** Ausência de vinculação por origem (`Origin`) para `sync_token` em `NativeClientConfig` e injeção incondicional de headers de autenticação antes do handshake de autenticidade `/api/health`.
- **Condições necessárias para ocorrência:** Usuário do app Windows/Android digitar URL HTTPS com erro de digitação (typosquatting) ou URL fornecida por terceiro malicioso em `⚙ Ajustes` tendo um `syncToken` previamente salvo.
- **Procedimento seguro de reprodução:** Configurar `syncToken` em servidor local A, alterar `serverUrl` em Ajustes para um servidor HTTPS mock B sem endpoint Asbuildo válido e observar o recebimento imediato de `Authorization: Bearer <token>` e `X-Asbuildo-Sync-Token` nos headers da primeira requisição em B.
- **Impacto funcional:** Comprometimento silencioso do segredo compartilhado de sincronização.
- **Impacto sobre segurança e integridade dos dados:** Se o servidor real estiver acessível ao atacante (ex.: exposto ou na mesma rede), o token vazado permite acesso completo às rotas `/api/sync/*` (inclusive `/api/sync/tuya-ble-credentials`).
- **Probabilidade ou exposição estimada:** **Baixa-Média** (exige interação do usuário alterando `serverUrl` para domínio HTTPS externo).
- **Recomendação de correção:** (1) Em `asbuildo_set_native_config` e `domShell.js`, limpar `sync_token` sempre que a origem (`Url::origin()`) de `server_url` mudar (a menos que o usuário informe explicitamente um novo token no mesmo ato); (2) nunca enviar `Authorization`/`X-Asbuildo-Sync-Token` para `/api/health` e exigir preflight `/api/health` assinado válido antes do primeiro envio autenticado a uma origem; (3) retornar apenas `sync_token_configured: bool` em `asbuildo_get_native_config`.
- **Componentes potencialmente afetados pela correção:** `src-tauri/src/lib.rs`, `src-tauri/src/http_bridge.rs`, `crates/asbuildo-core/src/local_store.rs`, `js/app/shell/domShell.js`, `js/app/adapters/tauriNativeBridge.js`.
- **Estratégia de validação pós-correção:** Teste unitário em `src-tauri/src/http_bridge.rs` garantindo que trocar `server_url` para nova origem limpa o token anterior e que `/api/health` jamais recebe header `X-Asbuildo-Sync-Token`.
- **Referência técnica aplicável:** OWASP ASVS `V2.10` / `V14.2`, CWE-522 (Insufficiently Protected Credentials).

---

### `ASB-2026-10` — Canal OTA Windows (`.exe`) sem assinatura criptográfica assimétrica (Authenticode ou Ed25519 pinada)

- **Identificador único:** `ASB-2026-10`
- **Título:** Canal de atualização OTA Windows valida apenas hash SHA-256 servido pela mesma origem HTTPS, sem assinatura criptográfica offline (Ed25519/Minisign ou Authenticode)
- **Categoria:** Segurança & Cadeia de Suprimentos / Atualização OTA
- **Severidade:** **P2 — Médio** (`CVSS:3.1/AV:N/AC:H/PR:H/UI:R/S:C/C:H/I:H/A:H` — **7.6 High** em caso de comprometimento da VPS; calibrado em P2 pelas mitigações de transporte Tailscale e ausência de auto-execução)
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `scripts/build-windows.ps1` (`73–92`)
  - `crates/asbuildo-core/src/ota.rs` — `validate_exe_ota_manifest` (`212–288`)
  - `src-tauri/src/http_bridge.rs` — `download_ota_exe` (`458–562`)
  - `src-tauri/src/lib.rs` — `asbuildo_reveal_ota_exe` (`451–482`)
- **Comportamento esperado:** Assim como o canal OTA Android verifica criptograficamente o certificado RSA-4096 do APK contra o certificado instalado e contra a impressão digital pinada (`6622465E...900B`), o canal OTA Windows deve verificar uma assinatura assimétrica offline cuja chave privada resida exclusivamente na estação de build (ex.: assinatura Ed25519 verificada por chave pública compilada em `asbuildo-core` e/ou Authenticode OV/EV), impedindo que o servidor VPS sozinho possa forjar uma atualização válida.
- **Comportamento observado:** `build-windows.ps1` gera `exe-info.json` contendo apenas `sha256` e `size_bytes`, sem assinatura assimétrica; `download_ota_exe` (`http_bridge.rs:536-545`) confere apenas os magic bytes `MZ`, tamanho e igualdade com o `sha256` declarado pelo próprio `/api/exe/info` remoto, copiando em seguida o `.exe` para `Downloads` e abrindo o Explorer para execução pelo usuário. *(Documentado parcialmente como `PEND-01` para Authenticode em `docs/audit/2026-12-04.md:190`, porém sem assinatura Ed25519 gratuita no protocolo OTA).*
- **Evidência técnica:** `crates/asbuildo-core/src/ota.rs:212-288` e `src-tauri/src/http_bridge.rs:536-545`.
- **Causa raiz:** Dependência exclusiva de hash simétrico (`SHA-256`) hospedado no mesmo servidor de distribuição do binário, sem separação criptográfica entre *quem constrói* (estação de release) e *quem hospeda* (VPS).
- **Condições necessárias para ocorrência:** Comprometimento do diretório `/opt/asbuildo/apk/` na VPS (ou redirecionamento para `serverUrl` malicioso pelo usuário) + clique do operador no `.exe` revelado em `Downloads`.
- **Procedimento seguro de reprodução:** Em servidor local de teste, servir um binário PE arbitrário (`MZ...`) em `/exe` com seu respectivo SHA-256 em `/api/exe/info` (`version_code: 99999`) e observar `download_ota_exe` aceitar e promover o arquivo.
- **Impacto funcional:** Risco de execução de binário não autenticado pela chave de engenharia e alertas do Windows SmartScreen em máquinas de clientes/equipe.
- **Impacto sobre segurança e integridade dos dados:** Execução remota de código (RCE) na estação Windows caso a VPS seja comprometida.
- **Probabilidade ou exposição estimada:** **Baixa** (canal restrito à malha privada Tailscale e sem auto-execução silenciosa).
- **Recomendação de correção:** Independentemente da aquisição futura de certificado Authenticode OV/EV (`PEND-01`), adicionar imediatamente **assinatura Ed25519 offline** (ex.: crate `ed25519-dalek` ou formato Minisign, chave privada em `..\.asbuildo-release-keys\` ao lado do `.jks` Android e chave pública de 32 bytes pinada em `crates/asbuildo-core/src/ota.rs`), tornando `signature_ed25519` obrigatório em `exe-info.json` e `apk-info.json`.
- **Componentes potencialmente afetados pela correção:** `crates/asbuildo-core/src/ota.rs`, `src-tauri/src/http_bridge.rs`, `scripts/build-windows.ps1`, `scripts/build-android.ps1`.
- **Estratégia de validação pós-correção:** Teste unitário em `crates/asbuildo-core/src/ota.rs` rejeitando manifesto com SHA-256 válido mas assinatura Ed25519 ausente ou assinada por chave diferente da pinada.
- **Referência técnica aplicável:** OWASP Top 10:2021 (`A08:2021 Software and Data Integrity Failures`), Tauri v2 Updater Signing Model, CWE-494 (Download of Code Without Integrity Check).

---

### `ASB-2026-11` — Regressão criptográfica pós-handshake (`0x04` + replay `DeviceInfo`) em `TuyaBleSession` e captura prematura de vizinho Tuya no scanner BLE

- **Identificador único:** `ASB-2026-11`
- **Título:** `TuyaBleSession::decrypt_message` aceita downgrade `SECURITY_LOGIN` (`0x04`) e rekeying `DeviceInfo` não solicitado pós-handshake (permitindo replay zero-knowledge de medidas), e scanner BLE conecta/sobrescreve MAC salvo com periférico Tuya vizinho
- **Categoria:** Segurança de Protocolo BLE & Integração de Hardware
- **Severidade:** **P2 — Médio** (`CVSS:3.1/AV:A/AC:H/PR:N/UI:N/S:U/C:L/I:H/A:L` — **6.4 Medium**)
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `crates/asbuildo-core/src/tuya_ble.rs` — `TuyaBleSession::decrypt_message` (`464–492`) e espelho JS `js/domain/tuyaBle.js`
  - `src-tauri/gen/android/app/src/main/java/com/asbuildo/app/AsbuildoAndroidBridge.kt` — `onScanResult` (`285–290`), `pumpWriteQueue` / `onCharacteristicWrite` (`505–518`, `552–577`)
  - `src-tauri/src/winrt_ble.rs` — `find_device_address` (`260–281`)
  - `js/app/adapters/tauriNativeBridge.js` — `connect` (`916–935`)
- **Comportamento esperado:** (1) Uma vez concluído o handshake (`paired == true` e `session_key` `0x05` estabelecida), `TuyaBleSession` deve rejeitar frames com `security_flag != 0x05` e recusar `DeviceInfo` cujo `response_to` não corresponda a uma requisição `DEVICE_INFO` pendente; (2) quando `creds.address` (MAC) está configurado, o scanner BLE deve filtrar prioritariamente pelo MAC exato (usando UUID Tuya genérico `0xA201`/`0x1910` apenas em fallback após timeout ou pareamento novo), e jamais sobrescrever `creds.address` em `native_config.json` antes do sucesso criptográfico de `PAIR_REQ`.
- **Comportamento observado:**
  1. **Replay BLE zero-knowledge:** `decrypt_message` (`tuya_ble.rs:464-492`) aceita `security_flag == 0x04` (`login_key = MD5(local_key[..6])` estática) a qualquer momento e chama `self.absorb_device_info(&frame.data)` sempre que vê `DeviceInfo` com `response_to != 0`. Um atacante em alcance BLE (sem conhecer `local_key`!) que capture no ar o `DeviceInfo` (`0x04`, `srand_1`) e um `ReceiveDp` (`0x05`) da Sessão #1 pode retransmitir o `DeviceInfo` na Sessão #2 (forçando o Asbuildo a regredir `session_key` para `MD5(local_key[..6] || srand_1)`) seguido da sequência `ReceiveDp` antiga, injetando uma medida falsa!
  2. **Captura de vizinho Tuya + corrupção do MAC salvo:** Tanto `winrt_ble.rs:265` quanto `AsbuildoAndroidBridge.kt:286` conectam no **primeiro** anúncio que case `macMatches || matchesUuid || matchesHint`. Como lâmpadas, fechaduras e sensores Tuya em obras anunciam o mesmo Service Data `0xA201` (cenário real documentado em `tools/tuya-recon/README.md:94-96`), se um vizinho anunciar antes da trena, o scanner conecta nele — e no Android, `tauriNativeBridge.js:924-935` **sobrescreve imediatamente `creds.address` em `localStorage` e `native_config.json` com o MAC do vizinho antes mesmo de `asbuildo_ble_connect` validar a `local_key`**!
  3. **Descarte silencioso na fila GATT Android (`AsbuildoAndroidBridge.kt:505-518, 552-577`):** falha ou timeout de 5s em `writeCharacteristic` executa `writeQueue.clear()` sem notificar erro ao motor Rust.
- **Evidência técnica:** `crates/asbuildo-core/src/tuya_ble.rs:464-492`, `AsbuildoAndroidBridge.kt:285-290` e `js/app/adapters/tauriNativeBridge.js:916-935`.
- **Causa raiz:** Máquina de estados de sessão BLE sem bloqueio de transição reversa pós-`Paired` e predicado booleano `OR` no scanner BLE unido à persistência prematura do MAC descoberto.
- **Condições necessárias para ocorrência:** Presença de outros dispositivos IoT Tuya BLE (`0xA201`) no imóvel durante a medição (muito comum em apartamentos automatizados) ou adversário em proximidade RF.
- **Procedimento seguro de reprodução:** Teste unitário em `crates/asbuildo-core/src/tuya_ble.rs` alimentando uma `TuyaBleSession` já pareada (`srand_2`) com o frame `DeviceInfo` cifrado da sessão anterior (`srand_1`) seguido de pacote `0x05` antigo e observando a aceitação do frame.
- **Impacto funcional:** Falha recorrente de conexão da trena D9 Pro em imóveis com dispositivos smart home Tuya, exigindo reconfiguração manual do MAC, ou travamento silencioso de disparo remoto no Android.
- **Impacto sobre segurança e integridade dos dados:** Possibilidade teórica de injeção por replay RF de leitura dimensional antiga e sobrescrita da configuração `native_config.json` com MAC incorreto.
- **Probabilidade ou exposição estimada:** **Alta** para interferência com dispositivos smart home Tuya vizinhos em obras residenciais; **Baixa** para ataque ativo de replay RF.
- **Recomendação de correção:** (1) Em `TuyaBleSession` (Rust e JS), rejeitar `security_flag != 0x05` após `session_key.is_some()` e aceitar `DeviceInfo` somente enquanto `awaiting_device_info_seq == Some(frame.response_to)`; (2) quando `creds.address` estiver preenchido, escanear exclusivamente pelo MAC configurado nos primeiros segundos e só persistir um novo MAC **após** o evento `paired` criptograficamente autenticado; (3) propagar erro de escrita GATT do Kotlin para `asbuildo_ble_notify_raw_disconnected`/erro de operação no Rust.
- **Componentes potencialmente afetados pela correção:** `crates/asbuildo-core/src/tuya_ble.rs`, `js/domain/tuyaBle.js`, `src-tauri/src/winrt_ble.rs`, `AsbuildoAndroidBridge.kt`, `js/app/adapters/tauriNativeBridge.js`.
- **Estratégia de validação pós-correção:** Testes unitários de anti-downgrade/anti-replay em `tuya_ble.rs` e `test/tuya-ble-protocol.test.js` + teste de unidade em `test/tauri-native-bridge.test.js` garantindo que falha de handshake não sobrescreve `creds.address`.
- **Referência técnica aplicável:** Bluetooth Core Specification (GATT Security), CWE-294 (Authentication Bypass by Capture-replay), CWE-757 (Selection of Less-Secure Algorithm During Negotiation).

---

### `ASB-2026-12` — Falhas de ciclo de vida, retenção de disco e *split-brain* Disco↔MongoDB na fila `MeasurementPhotoJobs`

- **Identificador único:** `ASB-2026-12`
- **Título:** Fila `MeasurementPhotoJobs`: ausência de rota `/ack` e cota global de disco (`24h`), vazamento permanente de `.result` em `sweep_expired_batch`, *split-brain* Disco↔MongoDB rebaixando job `"ready"` pago para `"outcome_unknown"` e ressurreição pós-`purge_session`
- **Categoria:** Resiliência, Persistência & Processamento Assíncrono (IA)
- **Severidade:** **P2 — Médio**
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `asbuildo-server/src/services/photo_jobs.rs` (`313–353`, `556–617`, `708–718`, `865–923`, `943–948`, `1206–1211`)
  - `asbuildo-server/src/routes/mod.rs` (`484–495`) e `asbuildo-server/src/mongo_docs.rs` (`1041`)
  - `scripts/measurement-photo-jobs.mjs` (`312–347`, `508`, `565–597`)
  - `js/app/controllers/measurementPhotoController.js` (`300–363`) vs `docs/architecture.md` (`93–94`, `146`)
- **Comportamento esperado:** Assim que o cliente baixa e persiste o croqui gerado (`GET .../result`), o arquivo temporário `.result` (até `12 MiB`) deve ser confirmado/removido (conforme `POST .../ack` documentado em `docs/architecture.md:93`), o diretório de fila deve possuir cota máxima global de disco, falhas transitórias do MongoDB não devem descartar resultados já gravados em disco nem órfã-los fora de `ready_deadlines`, e sessões excluídas (`purge_session`) não devem ter arquivos recriados por workers atrasados.
- **Comportamento observado:**
  1. **Sem `/ack` nem cota global de disco:** a rota `/ack` não existe; todo `.result` fica retido por `24h` (`JOB_TTL_SECS = 86_400`), permitindo acumular gigabytes em `.asbuildo-data/measurement-photo-jobs/` (`<= 30 jobs/min × 12 MiB = 360 MiB/min`), enquanto `<rid>.json` e documentos em `measurementPhotoJobs` (sem índice TTL) nunca são expurgados.
  2. **Vazamento eterno em `sweep_expired_batch` (`photo_jobs.rs:709`):** `idx.ready_deadlines.remove(&(sid, rid))` executa **antes** de `read_record` e `remove_rasters`; se `read_record` falhar transitoriamente (ex.: blip de rede no Atlas), a chave sai de `ready_deadlines` e o arquivo `.result` de 12 MiB jamais volta a ser varrido.
  3. **Split-brain Disco vs MongoDB (`photo_jobs.rs:565-609, 888, 943`):** `write_record_raw` grava `"ready"` em disco antes de `store.save_photo_job_journal`, enquanto `read_record` lê o MongoDB **primeiro**! Em `execute_job:888`, `let _ = self.write_record(...)` ignora falha do MongoDB e apaga `.source`; o MongoDB continua em `"sending"`, e no próximo `GET` do cliente `status_locked:943` vê `"sending"` sem worker ativo e **sobrescreve o job já pago e pronto em disco para `"outcome_unknown"`** (deixando ainda `<rid>.result` órfão, pois a linha `947` só remove `&["source"]`).
  4. **Corrida com `purge_session` (`photo_jobs.rs:867, 899, 1209`):** o ramo `Err` de `execute_job` não checa `is_deleted`, recriando `<rid>.json` de sessão já excluída, e `persist_active_index` não usa `sync_all()` (`fsync`).
- **Evidência técnica:** `asbuildo-server/src/services/photo_jobs.rs:565-609, 708-718, 880-922, 943-948`.
- **Causa raiz:** Ordem não-transacional entre remoção de índice em memória, escrita em disco local sem `fsync` e journal remoto no MongoDB com precedência invertida na leitura (`Mongo -> Disco`).
- **Condições necessárias para ocorrência:** Uso contínuo de geração de croquis Imagine na VPS (acúmulo de disco em 24h) ou oscilação momentânea de rede VPS↔MongoDB Atlas no instante de conclusão/expiração de um job.
- **Procedimento seguro de reprodução:** Teste unitário em `photo_jobs.rs` injetando `Err` único em `save_photo_job_journal` durante a transição `sending -> ready` e consultando `status()`: o job pronto regride para `outcome_unknown` e `.result` permanece órfão.
- **Impacto funcional:** Perda de croqui já gerado e faturado na xAI (forçando o usuário a gerar novamente) e potencial esgotamento de disco na VPS.
- **Impacto sobre segurança e integridade dos dados:** Retenção prolongada desnecessária (`24h` em vez de efêmera pós-download) de imagens de clientes no disco da VPS e inconsistência entre disco e banco.
- **Probabilidade ou exposição estimada:** **Média**.
- **Recomendação de correção:** (1) Implementar `POST /api/ai/measurement-photo-jobs/:requestId/ack` no servidor (adicionando `"acknowledged"` ao enum DDL v7 ou removendo `.result` imediatamente mantendo `state: "ready"` com `resultConsumed: true`) e chamá-lo no cliente após persistir no IndexedDB, além de impor teto global de bytes em disco (ex.: `256 MiB`); (2) em `sweep_expired_batch`, só remover de `ready_deadlines` **após** `remove_rasters` concluir; (3) em `read_record`/`status_locked`, se o MongoDB reportar `"sending"` mas o arquivo local `<rid>.json` + `<rid>.result` já estiver em `"ready"`, reconciliar o MongoDB para `"ready"` em vez de destruir para `"outcome_unknown"`; (4) checar `is_deleted` antes de `write_record` em todos os ramos de `execute_job` e adicionar índice TTL de 7 dias em `measurementPhotoJobs`.
- **Componentes potencialmente afetados pela correção:** `asbuildo-server/src/services/photo_jobs.rs`, `asbuildo-server/src/routes/{mod,ai}.rs`, `asbuildo-server/src/mongo_docs.rs`, `scripts/{ensure-mongo,measurement-photo-jobs}.mjs`, `js/app/controllers/measurementPhotoController.js`.
- **Estratégia de validação pós-correção:** Testes unitários cobrindo `/ack`, cota de disco, falha injetada no journal MongoDB preservando `"ready"` e falha em `read_record` durante sweep mantendo o item em `ready_deadlines`.
- **Referência técnica aplicável:** `docs/architecture.md` (§2 e §4.1), CWE-404 (Improper Resource Shutdown or Release).

---

### `ASB-2026-13` — `split_session_for_mongo` descarta `generation` e `resultHash` de `clarifiedPhotos`, omitindo croquis e cegando `--audit-mongo` em Rust

- **Identificador único:** `ASB-2026-13`
- **Título:** `split_session_for_mongo` / `splitSessionForMongo` remove `generation` e `resultHash` de `clarifiedPhotos`, fazendo `get_session(..., false)` zerar `clarifiedPhotos: []` e ocultando `missing_media` real de `asbuildo-server --audit-mongo`
- **Categoria:** Banco de Dados (MongoDB) & Integridade de Dados
- **Severidade:** **P2 — Médio**
- **Nível de confiança:** Confirmado por reprodução
- **Arquivo, função e linha:**
  - `asbuildo-server/src/mongo_docs.rs` — `extract_photo_list` (`166–180`), `join_session_from_mongo` (`570–573`, `609`)
  - `scripts/mongo-documents.mjs` — `extractPhotoList` (`159–175`)
  - `crates/asbuildo-core/src/session.rs` — `hydrate_session` (`1124–1135`)
  - `asbuildo-server/src/db.rs` — `audit_mongo` (`875–920`)
- **Comportamento esperado:** Os metadados de proveniência IA (`generation: { provider: 'xai', modelRequested, promptVersion, createdAt }` e `resultHash`) de `clarifiedPhotos` devem ser preservados integralmente em `sessions.body.clarifiedPhotos` no MongoDB, permitindo que leituras sem bytes (`includePhoto = false`) mantenham as referências duráveis e que o auditor Rust detecte eventuais rasters ausentes na coleção `media`.
- **Comportamento observado:** `extract_photo_list` copia apenas 6 chaves fixas (`id`, `dataUrl: ""`, `fileName`, `addedAt`, `sourceIndex`, `sourceImageId`), descartando `generation` e `resultHash`. Quando `join_session_from_mongo` roda com `include_photo = false`, passa stubs com `dataUrl: ""` e sem `generation`/`resultHash` para `hydrate_session` (`crates/asbuildo-core/src/session.rs:1124-1135`), onde `has_durable` avalia para `false` e **descarta 100% de `clarifiedPhotos` (`[]`)**!
- **Evidência técnica:** Duplamente confirmado na Fase V (`04_VALIDATION_EVIDENCE.md`):
  1. Em `[DB-SYNC-04 CLARIFIED STUB]`: `hasGeneration: false, hasResultHash: false`.
  2. **Em dados reais somente-leitura no banco `asbuildo` do Atlas:** para `sess_1795354942748_twvtc4v`, `node scripts/audit-mongo.mjs` detectou `missing_media` em `clar_4b2cb49f-c6a6-4320-a52e-975e97710ada` (`croqui-imagine-1.jpg`), enquanto `asbuildo-server.exe --audit-mongo` **omitiu completamente esse achado** porque sua própria hidratação apagou o stub antes de auditar `media`!
- **Causa raiz:** Lista fechada de propriedades em `extract_photo_list` desatualizada em relação ao contrato de proveniência de `hydrate_session` (`generation` + `resultHash`).
- **Condições necessárias para ocorrência:** Qualquer sessão contendo croqui `clarifiedPhotos` sincronizada com MongoDB Atlas.
- **Procedimento seguro de reprodução:** Chamar `splitSessionForMongo` sobre uma sessão com `clarifiedPhotos[0]` contendo `generation` e `resultHash`, seguido de `joinSessionFromMongo(doc, [])`, e verificar `clarifiedPhotos.length === 0`.
- **Impacto funcional:** Perda irreversível dos metadados de modelo/prompt xAI dos croquis salvos no MongoDB, desaparecimento da lista de croquis em leituras enxutas (`includePhoto=false`) e ponto cego no `--audit-mongo` do binário de produção.
- **Impacto sobre segurança e integridade dos dados:** Violação do contrato de rastreabilidade de conteúdo gerado por IA (`ADR 0003` / `CONTRATOS-OPERACIONAIS.md` Linha 58 — *"Dados reais / proveniência de croquis IA"*).
- **Probabilidade ou exposição estimada:** **100% (Determinístico)** para toda sessão com `clarifiedPhotos` gravada no MongoDB.
- **Recomendação de correção:** Preservar `generation` e `resultHash` nos stubs de `clarifiedPhotos` tanto em `asbuildo-server/src/mongo_docs.rs:166-180` quanto em `scripts/mongo-documents.mjs:159-175` (verificando compatibilidade com o validador `$jsonSchema` de `clarifiedPhotos` em ambos), e auditar os descritores brutos de `session_doc.body` antes de `hydrate_session` em `db.rs:audit_mongo`.
- **Componentes potencialmente afetados pela correção:** `asbuildo-server/src/mongo_docs.rs`, `asbuildo-server/src/db.rs`, `scripts/mongo-documents.mjs`, `scripts/ensure-mongo.mjs`.
- **Estratégia de validação pós-correção:** Teste roundtrip `split_and_join_session` com `media_docs = []` exigindo preservação de `clarifiedPhotos[0].generation` e `resultHash`, e paridade exata de saída entre `--audit-mongo` e `audit-mongo.mjs`.
- **Referência técnica aplicável:** `docs/adr/0003-hybrid-deterministic-and-llm-diagnostics.md`, `docs/CONTRATOS-OPERACIONAIS.md` (Linha 58).

---

### `ASB-2026-14` — Órfãos permanentes `measurementOriginal`/`measurementImagine` sob `mediaSyncMode: 'merge'`, falha `EXIT=1` em `--audit-mongo` pós-auto-sync padrão e erro `E11000` (HTTP 500)

- **Identificador único:** `ASB-2026-14`
- **Título:** Ativos `measurementOriginal`/`measurementImagine` removidos nunca são podados sob `mediaSyncMode: 'merge'`, `--audit-mongo` falha (`EXIT=1`) após auto-sync normal sem fotos e reutilização de `assetId` com outro `kind` causa `E11000` (HTTP 500)
- **Categoria:** Banco de Dados (MongoDB) & Persistência de Mídia
- **Severidade:** **P2 — Médio**
- **Nível de confiança:** Confirmado por reprodução
- **Arquivo, função e linha:**
  - `crates/asbuildo-core/src/session.rs` — `normalize_deleted_media` (`106–119`)
  - `js/domain/sessionFile.js` — `normalizeDeletedMedia` (`40–54`)
  - `asbuildo-server/src/db.rs` — `audit_mongo` (`905–930`), `put_session_tx` (`1465–1531`), `put_measurement_asset_tx` (`2066–2142`)
  - `scripts/audit-mongo.mjs` (`289–330`) e `docs/runbook.md` (`43`, `77–83`)
- **Comportamento esperado:** (1) Exclusão de fotos cotadas/croquis deve propagar tombstones de mídia para limpar `media` e `mediaChunks` (até 16 MiB por foto) mesmo sob `mediaSyncMode: 'merge'`; (2) `asbuildo-server --audit-mongo` e `audit-mongo.mjs` devem distinguir claramente estado normal de sincronização enxuta (`measurement_asset_pending` deliberado quando `includePhoto=false`, conforme `docs/MODELO-DADOS-MONGODB.md:150`) de corrupção real de banco, sem quebrar o gate de deploy da VPS (`docs/runbook.md:43`); (3) conflito de `assetId` entre `kind` distintos deve retornar `409 Conflict` e nunca `500 Internal Server Error`.
- **Comportamento observado:**
  1. `normalize_deleted_media` rejeita `"measurementOriginal"` e `"measurementImagine"` (`session.rs:111`), e `prune` em `db.rs:1465` é sempre `false` quando `mediaSyncMode == "merge"` (enviado em 100% dos syncs do cliente), deixando ativos excluídos eternamente órfãos em `media`, `mediaChunks` e `DiskStore` (fazendo `audit-mongo.mjs:328` falhar com `unreferenced_media`).
  2. **Comprovado no banco `asbuildo` real (somente-leitura):** a única sessão ativa no Atlas (`sess_1795354942748_twvtc4v`), sincronizada pelo auto-sync normal do app (`includePhoto: false`), possui 4 `measurement_asset_pending` e 1 `clarified` sem raster enviado, fazendo **ambos `asbuildo-server --audit-mongo` e `node scripts/audit-mongo.mjs` falharem com `"ok": false` e `EXIT=1`** — o que bloqueia ou gera falso alarme no passo obrigatório `docker compose run --rm asbuildo /app/asbuildo-server --audit-mongo` do runbook de deploy (`docs/runbook.md:43`)!
  3. Em `put_measurement_asset_tx` (`db.rs:2066, 2077`), a busca prévia filtra `_id = "{session_id}:{kind}:{asset_id}"`, mas o índice único parcial em `media` é `{ sessionId: 1, assetId: 1 }` (sem `kind`), disparando `E11000 DuplicateKey` não tratado (**HTTP 500**) se o mesmo `assetId` for enviado com outro `kind`.
- **Evidência técnica:** Saída real de `asbuildo-server.exe --audit-mongo` (`RUST_AUDIT_MONGO_EXIT=1`) e `node scripts/audit-mongo.mjs` (`MONGO_AUDIT_EXIT=1`) registrada em `04_VALIDATION_EVIDENCE.md`.
- **Causa raiz:** Exclusão dos tipos modernos de mídia em `normalize_deleted_media`, ausência de flag de envio enxuto (`photoSyncDeferred` / `availability: 'pending'`) no auditor do servidor e filtro por `_id` composto em vez da chave do índice único `(sessionId, assetId)` em `put_measurement_asset_tx`.
- **Condições necessárias para ocorrência:** Operação cotidiana do app em campo com auto-sync ligado (`includePhoto: false`) ou exclusão de foto cotada em sessão já sincronizada.
- **Procedimento seguro de reprodução:** Executar `.\target\debug\asbuildo-server.exe --audit-mongo` em modo somente-leitura após qualquer auto-sync de sessão com fotos cotadas pendentes de upload.
- **Impacto funcional:** Vazamento permanente de armazenamento no MongoDB Atlas (`media`/`mediaChunks`) e falha sistemática (`exit 1`) da ferramenta de auditoria operacional durante deploys.
- **Impacto sobre segurança e integridade dos dados:** Retenção no banco em nuvem de fotos cotadas já excluídas pelo usuário no cliente (violação de retenção/privacidade) e erro 500 não tratado.
- **Probabilidade ou exposição estimada:** **Alta (Já presente no banco atual)**.
- **Recomendação de correção:** (1) Aceitar `"measurementOriginal"` e `"measurementImagine"` (ou `assetId` de `measurementPhotoAssets` removidos) em `normalize_deleted_media` e registrar a exclusão no cliente ao apagar foto cotada/projeto, removendo documentos em `media` e `mediaChunks`; (2) consultar `{ sessionId, assetId }` em `put_measurement_asset_tx` retornando `409` se `kind` ou `sha256` divergir; (3) classificar `measurement_asset_pending` como `warning` informativo (não-bloqueante para integridade estrutural DDL/transacional, ou controlado por `--strict-media`) em `--audit-mongo`.
- **Componentes potencialmente afetados pela correção:** `crates/asbuildo-core/src/session.rs`, `js/domain/sessionFile.js`, `js/domain/measurementPhotos.js`, `asbuildo-server/src/db.rs`, `asbuildo-server/src/disk_store.rs`, `scripts/audit-mongo.mjs`.
- **Estratégia de validação pós-correção:** Teste de integração enviando asset de 1 MiB (`chunks-v1`), excluindo a foto cotada na sessão e fazendo `PUT` com `mediaSyncMode: 'merge'`, comprovando `0` documentos residuais em `media` e `mediaChunks`.
- **Referência técnica aplicável:** `docs/MODELO-DADOS-MONGODB.md` (§Validação e auditoria), `docs/runbook.md` (§2 e §4.2), CWE-459.


---

### `ASB-2026-15` — `reconcileSessionRevision` descarta edições locais em `ceilingPanels` e `proSequence` concorrente, usa LWW bruto em `docRevisionState` e trava sync permanentemente com erro falso quando união de fotos > 5

- **Identificador único:** `ASB-2026-15`
- **Título:** Perda silenciosa de edições locais em `ceilingPanels`, `proSequence` e `docRevisionState` durante reconciliação 3-vias e bloqueio permanente de sincronização com mensagem falsa de rede quando união de fotos excede 5
- **Categoria:** Sincronização Multi-Dispositivo & Merge 3-Vias
- **Severidade:** **P2 — Médio**
- **Nível de confiança:** Confirmado por reprodução
- **Arquivo, função e linha:**
  - `js/domain/sessionReconciliation.js` — `PROTECTED_RECONCILE_KEYS` (`38`), `reconcileSessionRevision` (`131–160`)
  - `js/domain/sessionMerge.js` — `mergeSessionBodies` (`655–700`)
  - `js/domain/spatialLayout.js` — `unionCeilingPanels` (`437–443`)
  - `js/domain/surveyProjects.js` — `mergeProjectState` (`1350–1377`)
  - `js/domain/evidencePhotoMerge.js` — `mergeEvidencePhotos` (`109–112`)
  - `js/app/controllers/libraryController.js` — `catch` de sincronização (`1186`, `1572`)
- **Comportamento esperado:** (1) Na reconciliação 3-vias `(base, local, remote)` após `409 VERSION_CONFLICT`, qualquer coleção que sofreu mutação apenas em `local` (`ceilingPanels`, parede A de `proSequence`, `docRevisionState` de um projeto cujo `notes` mudou em outro dispositivo) deve preservar a alteração local; (2) quando a soma de `widePhotos` ou `clarifiedPhotos` distintas entre `local` e `remote` ultrapassar `MAX_WIDE_PHOTOS` (`5`), o sistema deve exibir conflito de negócio explícito para escolha do usuário (ou reter as 5 mais recentes com aviso auditável), sem mascarar o erro como falha de rede Tailscale.
- **Comportamento observado:**
  1. `ceilingPanels` consta em `PROTECTED_RECONCILE_KEYS` (`sessionReconciliation.js:38`), mas `reconcileSessionRevision` não aplica `reconcileEntityListById` sobre `ceilingPanels`; delega a `mergeSessionBodies(remote, local, { preferOnTie: 'other' })` -> `unionCeilingPanels(remote, local)` (`spatialLayout.js:437`), onde `remote` vence incondicionalmente por `id` mesmo quando `remote` jamais tocou em `ceilingPanels`.
  2. Para `proSequence`, quando `local` edita a Parede 1 e `remote` edita a Parede 2 concorrentemente, `reconcileProSequence` cai no ramo `else` e `mergeProSequence(remote, local, 'other')` escolhe `remote` por ausência de `updatedAt` nos segmentos, descartando a edição local da Parede 1.
  3. `mergeProjectState` (`surveyProjects.js:1355`) escolhe o objeto `SurveyProject` inteiro por `p.updatedAt` escalar: editar apenas `notes` no dispositivo B sobrescreve uma revisão `docRevisionState` / `documentRevisions` recém-emitida no dispositivo A.
  4. Se o dispositivo A adiciona 3 `widePhotos` offline e o dispositivo B adiciona 3 `widePhotos` diferentes, `mergeEvidencePhotos` (`evidencePhotoMerge.js:110`) lança `Error('Conflito de sincronização: mais de 5 fotos amplas...')` síncrono. Os blocos `catch` de `libraryController.js:1186, 1572` capturam a exceção e reportam ao usuário **`'Servidor de sync não alcançado (atalho Asbuildo / Tailscale).'`**, travando permanentemente a sincronização daquele cômodo.
- **Evidência técnica:** Reproduzido em `adversarial_pocs_2.mjs` (`[DB-SYNC-06 CEILING PANELS]`):
  ```json
  {
    "localEditedLabel": "Forro Editado Local",
    "remoteUnchangedLabel": "Forro Base",
    "reconciledLabel": "Forro Base",
    "lostLocalEdit": true
  }
  ```
- **Causa raiz:** Inclusão de `ceilingPanels` em `PROTECTED_RECONCILE_KEYS` sem handler 3-vias dedicado, ausência de merge por elemento/campo em `proSequence` e `SurveyProject`, e `try/catch` genérico em `libraryController.js` tratando qualquer exceção de domínio como erro de transporte HTTP.
- **Condições necessárias para ocorrência:** Conflito `409 VERSION_CONFLICT` entre dois dispositivos (ex.: celular em campo + desktop no escritório) operando sobre a mesma sessão.
- **Procedimento seguro de reprodução:** Executar `reconcileSessionRevision(base, local, remote)` onde `base` e `remote` possuem `ceilingPanels: [{ id: 'cp_1', label: 'Forro Base', dropMm: 150 }]` e `local` editou para `dropMm: 220`, verificando que o resultado reverte silenciosamente para `150`.
- **Impacto funcional:** Perda silenciosa de geometria de forro rebaixado, segmentos Pro ou estado documental de projeto, além de travamento permanente de sync com diagnóstico enganoso quando há > 5 fotos somadas.
- **Impacto sobre segurança e integridade dos dados:** Corrupção silenciosa por regressão de estado em resolução automática de conflito OCC.
- **Probabilidade ou exposição estimada:** **Média** (ocorre em fluxos multi-dispositivo offline-first).
- **Recomendação de correção:** (1) Aplicar `reconcileEntityListById` para `ceilingPanels` e para os itens `proSequence` por `id` de segmento/abertura comparando contra `base`; (2) mesclar `SurveyProject` campo a campo contra `base` (preservando `docRevisionState` com maior `currentRevision` / união de `documentRevisions`); (3) tipar o erro de estouro de `MAX_WIDE_PHOTOS` (`code = 'PHOTO_LIMIT_CONFLICT'`) e exibi-lo explicitamente na UI de biblioteca sem rotulá-lo como falha de rede.
- **Componentes potencialmente afetados pela correção:** `js/domain/sessionReconciliation.js`, `js/domain/sessionMerge.js`, `js/domain/spatialLayout.js`, `js/domain/surveyProjects.js`, `js/domain/evidencePhotoMerge.js`, `js/app/controllers/libraryController.js`.
- **Estratégia de validação pós-correção:** Testes unitários 3-vias em `test/session-reconciliation.test.js` cobrindo edição unilateral de `ceilingPanels`, edição concorrente de paredes distintas em `proSequence`, edição concorrente `notes` vs `docRevisionState` e conflito de > 5 `widePhotos`.
- **Referência técnica aplicável:** `docs/D-S5-SYNC-LAN.md`, `docs/CONTRATOS-OPERACIONAIS.md`.

---

### `ASB-2026-16` — Ping-pong `entry.safeMm` entre Rust (`MAX` para obstáculos e sinal preservado) e JS (`Math.min` incondicional), estampando cota não-conservadora em fotos (`valueKind: 'safe'`) e banner do guia

- **Identificador único:** `ASB-2026-16`
- **Título:** Divergência canônica de `entry.safeMm` entre `asbuildo-core` (Rust) e `js/domain` causa oscilação perpétua de estado (`MAX` ↔ `MIN`) e estampa valor não-conservador em fotos cotadas (`valueKind === 'safe'`) e no banner de captura do guia
- **Categoria:** Metrologia, Paridade Rust-JS & Integridade de Exportação Visual
- **Severidade:** **P2 — Médio** *(recalibrado de P1 para P2 na Fase VI porque relatórios textuais/CSV/JSON principais usam `effectiveSafeMm`, restringindo o defeito funcional direto às fotos cotadas `photoDimensions.js:77`, ao banner `guideHandlers.js:1018` e ao drift de sync Rust↔JS)*
- **Nível de confiança:** Confirmado por reprodução
- **Arquivo, função e linha:**
  - `js/domain/sessionMeasures.js` — `normalizeCanonicalMeasureFields` (`823`), `computeTripleStats` (`1527–1533`)
  - `js/domain/audit.js` — `auditAndRepairSession` (`547`, `588–620`)
  - `js/domain/export.js` — `publicationSession` (`183`)
  - `js/domain/photoDimensions.js` — `resolveDimensionDisplayMm` (`77`)
  - `js/app/shell/guideHandlers.js` — feedback de captura (`1018`)
  - `crates/asbuildo-core/src/session.rs` — `is_obstacle_extent_measure_id` / `compute_triple_stats` / `hydrate_session` (`995–1023`, `1624–1661`)
- **Comportamento esperado:** Rust e JS devem computar exatamente o mesmo valor para `entry.safeMm` (e o mesmo catálogo de `obstacle_extent`), e qualquer consumidor visual (`photoDimensions.js`, `guideHandlers.js`) deve exibir a referência conservadora correta (`MAX` para saliências/obstáculos que invadem o vão, `MIN` para vãos livres, e maior magnitude para desvios com sinal).
- **Comportamento observado:**
  1. Em Rust (`crates/asbuildo-core/src/session.rs:1014-1020`), `hydrate_session` grava `entry.safeMm = MAX` para medidas de obstáculo (ex.: `baseboard_1_height` com leituras `[70, 75, 72]` recebe `safeMm = 75`) e preserva sinal/magnitude em desvios (`[-6, -7, -8]` -> `-7` / magnitude conservadora).
  2. Ao baixar essa sessão no cliente JS, `hydrateSession` (`sessionMeasures.js:823`) e `auditAndRepairSession` (`audit.js:547, 606`) tratam `75 > 70` como anomalia `safe_exceeds_min` e esmagam `entry.safeMm` de volta para `Math.min(...)` (`70 mm`)! No próximo `PUT /api/sync/sessions/:id`, o Rust recalcula `75 mm`, criando ping-pong perpétuo de estado.
  3. Em `js/domain/photoDimensions.js:77` (`const raw = valueKind === 'safe' ? entry.safeMm : entry.asBuiltMm;`) e `js/app/shell/guideHandlers.js:1018`, o código lê `entry.safeMm` bruto em vez de `effectiveSafeMm(id, entry)`: uma cota fotográfica configurada como `"seguro"` sobre um rodapé ou saliência `[70, 75, 72]` estampa **`70 mm`** (o menor valor medido, que causaria interferência física de 5 mm na montagem!) em vez de **`75 mm`**.
  4. Adicionalmente, `is_obstacle_extent_measure_id` no Rust (`session.rs:1624-1661`) omite famílias presentes em `validationEngine.js:188-242` (`ac_unit_*`, `shaft_*`, `hood_*`, `fridge_*`, `washer_*`, `panel_*`, `sink_*_outer`, `(door|window|railing)_*_thickness`, `beam_*`, `pipe_pt_[1-3]_*`).
- **Evidência técnica:** Reproduzido em `POC-DOM-04` (`poc_results.json`):
  ```json
  { "rustSafeMm": 75, "jsHydratedSafeMm": 70 }
  ```
- **Causa raiz:** Migração incompleta da semântica de `safeMm`: o domínio JS introduziu `effectiveSafeMm(measureId, entry)` como camada derivada mantendo `entry.safeMm = Math.min` no objeto persistido, enquanto o port Rust gravou a semântica contextual diretamente em `entry.safeMm` com uma tabela parcial de regexes, e `photoDimensions.js` continuou lendo `entry.safeMm` bruto.
- **Condições necessárias para ocorrência:** Qualquer medida de saliência/obstáculo com dispersão entre as 3 leituras sincronizada com `asbuildo-server` ou exibida em foto cotada com `valueKind: 'safe'`.
- **Procedimento seguro de reprodução:** Hidratar no JS uma sessão com `baseboard_1_height` `[70, 75, 72]` vinda do servidor Rust (`safeMm: 75`), observar redução para `70` e renderizar etiqueta de foto cotada com `valueKind: 'safe'`.
- **Impacto funcional:** Cota "segura" invertida (não-conservadora) estampada em pranchas de fotos cotadas e mutação espúria do JSON a cada ciclo Rust ↔ JS.
- **Impacto sobre segurança e integridade dos dados:** Violação de determinismo cross-runtime (`asbuildo-core` vs `js/domain`) e risco de interferência mecânica se o marceneiro guiar recorte de rodapé/obstáculo pela foto cotada.
- **Probabilidade ou exposição estimada:** **Alta** em sessões com obstáculos medidos em tripla leitura.
- **Recomendação de correção:** Unificar a definição canônica entre JS e Rust: usar `effectiveSafeMm(measureId, entry)` em `photoDimensions.js:77` e `guideHandlers.js:1018`, alinhar a tabela completa de papéis geométricos (`geometricRole`) entre `js/domain/validationEngine.js` e `crates/asbuildo-core/src/session.rs` (idealmente gerada/testada por fixture JSON compartilhada em `test/rust-parity-fixtures.test.js`), e adotar a mesma regra canônica para `entry.safeMm` em ambos os runtimes.
- **Componentes potencialmente afetados pela correção:** `js/domain/photoDimensions.js`, `js/app/shell/guideHandlers.js`, `js/domain/sessionMeasures.js`, `js/domain/audit.js`, `crates/asbuildo-core/src/session.rs`, `test/rust-parity-fixtures.test.js`.
- **Estratégia de validação pós-correção:** Adicionar vetores de obstáculos (`baseboard_1_height`, `ac_unit_1_height`, `beam_1_drop`) e desvios negativos (`plumb`, `flatness_*`) em `test/rust-parity-fixtures.test.js` exigindo igualdade bit-a-bit de `hydrateSession(s)` e `hydrate_session(s)`, mais teste unitário em `photoDimensions.test.js` para `valueKind: 'safe'` em obstáculo.
- **Referência técnica aplicável:** `docs/METODOLOGIA-E-FONTES.md` (conservadorismo Assimétrico Vão vs. Obstáculo).

---

### `ASB-2026-17` — Classificação invertida de `geometricRole` (`'clearance'`/`'other'` em vez de `'obstacle_extent'`/`'position'`) e subestimação de `mm/m` em `listWallPlumbResults` e rodapés Pro

- **Identificador único:** `ASB-2026-17`
- **Título:** Erros de classificação de `geometricRole` em `validationEngine.js` e `sinkAssembly.js`, uso de `asBuiltMm` em vez de `maxMm` em rodapés Pro e cantoneiras de pia, e cálculo não-conservador de `mm/m` em `listWallPlumbResults` / `evaluatePlumbPublication`
- **Categoria:** Metrologia, Geometria 3D & Regras de Negócio
- **Severidade:** **P2 — Médio**
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `js/domain/validationEngine.js` — `measureGeometricRole` (`188–242`, esp. `206`, `218`)
  - `js/domain/wallPosition.js` — `WALL_TECHNICAL_TYPES` (`9–21`)
  - `js/domain/sinkAssembly.js` — `sinkAssemblyMeasureRole` (`777–796`), `summarizeField` (`878`)
  - `js/domain/proSequence.js` — `listProWallBaseboards` (`798–805`)
  - `js/domain/audit.js` — `listWallPlumbResults` (`1265–1285`)
  - `js/domain/plumb.js` — `evaluatePlumbPublication` (`118–135`)
- **Comportamento esperado:** (1) Todo diâmetro/envelope de interferência física (`drain`, `gas_valve`, `water_valve`, `water_tap`, `ac_unit_*_height`, `shaft_*_height`, `pipe_pt_4+*`, cantoneiras `bracket` sob pia e rodapés Pro) deve usar o envelope máximo (`MAX` / `'obstacle_extent'`); (2) coordenadas `_position_[xyz]` de rebaixo de teto devem ser classificadas como `'position'` (mediana); (3) todos os avaliadores de desaprumo (`listWallPlumbResults`, `evaluatePlumbPublication` e `evaluatePlumbContext`) devem calcular `mm/m` sobre a mesma magnitude conservadora (`maxMagnitudeMm`).
- **Comportamento observado:**
  1. `validationEngine.js:218` testa `(?:...|drain_point)_\d+_(?:width|height|diameter)`, mas `WALL_TECHNICAL_TYPES` (`wallPosition.js:9-21`) gera IDs `drain`, `gas_valve`, `water_valve`, `water_tap`, `other` (nunca `drain_point`), e `ac_unit`/`shaft` só casam `width|depth` (omitindo `height`, além de `pipe_pt_4+`): essas medidas caem no fallback `'clearance'` (`MIN` em vez de `MAX`)!
  2. `validationEngine.js:206` testa `/ceiling_drop/` **antes** da checagem `_position_[xyz]` (`linha 229`), classificando `pro_wall_N_ceiling_drop_position_x/y/z` como `'obstacle_extent'` (`MAX`) em vez de `'position'`.
  3. Em `sinkAssembly.js:786`, `sinkAssemblyMeasureRole` classifica os componentes estruturais `bracket` (`arm_horizontal`, `arm_vertical`, `section_width`, `section_thickness`) como `'other'` (`conservativeReferenceMm = null`), e `summarizeField` (`sinkAssembly.js:878`) constrói as caixas de colisão 3D do sifão/válvulas/engates/cantoneiras sob a pia usando `entry.asBuiltMm` (mediana) em vez de `maxMm`.
  4. `listProWallBaseboards` (`proSequence.js:800`) usa `resolveMm` (`asBuiltMm`) em vez de `resolveMaxMm` para altura e espessura de rodapés na elevação Pro.
  5. `listWallPlumbResults` (`audit.js:1272`) e `evaluatePlumbPublication` (`plumb.js:123`) calculam a taxa `mm/m` a partir de `Math.abs(entry.asBuiltMm)` em vez de `maxMagnitudeMm`: uma parede de `2400 mm` com leituras de prumo `[8, 11, 15]` (`asBuiltMm = 11 -> 4,58 mm/m`, `maxMagnitudeMm = 15 -> 6,25 mm/m > 5,0 mm/m`) é sinalizada como severa pela inteligência geométrica, mas **omite o alerta `> 5 mm/m`** na tabela de desaprumo dos relatórios exportados e do resumo de revisão!
- **Evidência técnica:** Inspeção cruzada direta entre `wallPosition.js:9-21` e `validationEngine.js:206, 218`, `sinkAssembly.js:786, 878`, `proSequence.js:800` e `audit.js:1272` vs `validationEngine.js:465`.
- **Causa raiz:** Regexes de classificação escritas manualmente em múltiplos módulos independentes sem fonte única da verdade no catálogo de passos (`stepCatalog.js`).
- **Condições necessárias para ocorrência:** Coleta com dispersão entre as 3 leituras em pontos hidráulicos/gás, AC/shaft, cantoneiras de pia, rodapés Pro ou desaprumo limítrofe a `5 mm/m`.
- **Procedimento seguro de reprodução:** Consultar `measureGeometricRole('drain_1_diameter')` (retorna `'clearance'` em vez de `'obstacle_extent'`), `measureGeometricRole('pro_wall_1_ceiling_drop_position_x')` (retorna `'obstacle_extent'` em vez de `'position'`) e `listWallPlumbResults` para parede `2400 mm` com prumo `[8, 11, 15]` (omite `exceedsThreshold`).
- **Impacto funcional:** Subestimação de caixas de interferência sob pia e pontos técnicos na parede, deslocamento de origem de sanca Pro e inconsistência de alertas `> 5 mm/m` entre painéis da própria aplicação.
- **Impacto sobre segurança e integridade dos dados:** Inconsistência metrológica interna entre módulos de validação, visualização 2D/3D e relatórios exportados.
- **Probabilidade ou exposição estimada:** **Média-Alta** em levantamentos Pro de cozinhas e banheiros.
- **Recomendação de correção:** (1) Mover a checagem `_position_[xyz]$` para antes de `obstacle_extent` em `measureGeometricRole` e incluir todos os tipos de `WALL_TECHNICAL_TYPES` (`drain`, `gas_valve`, `water_valve`, `water_tap`, `other`), `ac_unit_*_height`, `shaft_*_height` e `pipe_pt_\d+`; (2) classificar dimensões físicas de `bracket` em `sinkAssemblyMeasureRole` como `'obstacle'` e usar `conservativeMm` (`maxMm`) nas caixas de colisão de `sinkAssembly.js:878` e em `listProWallBaseboards`; (3) unificar `listWallPlumbResults` e `evaluatePlumbPublication` para usar `maxMagnitudeMm` de `evaluatePlumbContext`.
- **Componentes potencialmente afetados pela correção:** `js/domain/validationEngine.js`, `js/domain/sinkAssembly.js`, `js/domain/proSequence.js`, `js/domain/audit.js`, `js/domain/plumb.js`.
- **Estratégia de validação pós-correção:** Testes parametrizados iterando sobre todos os 528 IDs de medidas geráveis pelo catálogo e verificando `measureGeometricRole` esperado, mais teste de consistência `listWallPlumbResults` vs `evaluatePlumbContext` em leituras dispersas `[8, 11, 15]`.
- **Referência técnica aplicável:** `docs/METODOLOGIA-E-FONTES.md`, ABNT NBR 15575 / tolerâncias de prumo `5 mm/m`.

---

### `ASB-2026-18` — Corrupção de caracteres (Mojibake) no exportador DXF R12 (`exportDxfR12`): bytes UTF-8 e glifos não-CP1252 (`Δ`, `—`, `→`, acentos) emitidos sob `$ACADVER = AC1009` e `$DWGCODEPAGE = ANSI_1252`

- **Identificador único:** `ASB-2026-18`
- **Título:** Exportador CAD `exportDxfR12` declara cabeçalho AutoCAD R12 (`AC1009` + `ANSI_1252`), mas grava bytes UTF-8 com glifos fora da tabela Windows-1252 (`Δ`, `→`) e acentos multibyte, corrompendo cotas e textos no AutoCAD/ QCAD/ BricsCAD
- **Categoria:** Exportações Técnicas CAD/BIM & Interoperabilidade
- **Severidade:** **P2 — Médio**
- **Nível de confiança:** Confirmado por reprodução
- **Arquivo, função e linha:**
  - `js/domain/export.js` — `exportDxfR12` (`2093–2110`, `2169`, `2184`, `2213`, `2229–2235`)
  - `js/domain/surveyZip.js` — `utf8` (`49`)
  - `js/app/shell/reviewUi.js` — download `.dxf` via `Blob` UTF-8 (`442`, `534`)
- **Comportamento esperado:** Um arquivo DXF com `$ACADVER = AC1009` e `$DWGCODEPAGE = ANSI_1252` deve conter exclusivamente bytes válidos na página de código declarada (ou ASCII puro / escapes Unicode CAD `\U+XXXX`, substituindo `Δ` por `Delta` exatamente como o próprio projeto já faz no PDF em `sanitizePdfDeltaGlyphs`), garantindo legibilidade integral das cotas e legendas em softwares CAD.
- **Comportamento observado:** `exportDxfR12` emite `$ACADVER = AC1009` e `$DWGCODEPAGE = ANSI_1252` (`export.js:2102-2106`), porém interpola diretamente textos UTF-8 contendo `Δ=` (`U+0394`, inexistente em Windows-1252), `—` (`U+2014`), `→` (`U+2192`), `·` (`U+00B7`) e palavras acentuadas em português (`Suíte`, `perímetro`, `vão`), serializados em UTF-8 tanto no download avulso (`new Blob([text])`) quanto no pacote ZIP (`TextEncoder().encode`). Leitores CAD R12 que respeitam `$DWGCODEPAGE = ANSI_1252` exibem *Mojibake* severo em todas as legendas do desenho.
- **Evidência técnica:** Reproduzido experimentalmente em `POC-EXP-10` (`poc_results.json`):
  ```text
  [wall_1_length] Parede 1 â€” comprimento (Cint / perÃ­metro): projeto=3010 as-built=3000 Î”=-10 ! mm
  ```
- **Causa raiz:** Conflito entre declaração de formato legado pré-Unicode (`AC1009` / AutoCAD R12, que não usa UTF-8 nativo como `AC1021` / AutoCAD 2007+) e serialização UTF-8 do navegador sem normalização de glifos.
- **Condições necessárias para ocorrência:** Qualquer exportação `.dxf` (avulsa ou dentro do pacote `.zip` de obra) contendo acentos em português, desvios `Δ=` ou travessões `—` (presentes por padrão nas strings do `exportDxfR12`).
- **Procedimento seguro de reprodução:** Chamar `exportDxfR12(session, steps)` em sessão com `roomName: 'Suíte Master'` e `designMm` preenchido, decodificar os bytes resultantes como `windows-1252` (comportamento padrão R12) ou abrir no AutoCAD/TrueView/QCAD.
- **Impacto funcional:** Textos, nomes de ambientes e anotações de desvio (`Δ=`) corrompidos nas pranchas CAD entregues a arquitetos e projetistas.
- **Impacto sobre segurança e integridade dos dados:** Degradação de legibilidade de cotas técnicas em artefato oficial de engenharia.
- **Probabilidade ou exposição estimada:** **100% (Determinístico)** em toda exportação DXF em português.
- **Recomendação de correção:** Aplicar sanitização dedicada `sanitizeDxfR12Text(str)` em `dxfText(...)` substituindo `Δ` por `Delta `, `—`/`–` por `-`, `→` por `->`, `·` por `.`, `±` por `+/-` e normalizando ou codificando caracteres acentuados de forma compatível com R12 ASCII/CP1252 (ou codificando os bytes do arquivo `.dxf` efetivamente em `Windows-1252` após substituir glifos fora de CP1252 como `Δ` e `→`).
- **Componentes potencialmente afetados pela correção:** `js/domain/export.js`, `js/domain/surveyZip.js`, `js/app/shell/reviewUi.js`, `test/export-formats.test.js`.
- **Estratégia de validação pós-correção:** Teste unitário em `test/export-formats.test.js` verificando que `exportDxfR12` não emite nenhum codepoint fora do conjunto seguro e que todos os rótulos permanecem íntegros sob decodificação `windows-1252`.
- **Referência técnica aplicável:** Autodesk AutoCAD R12 (`AC1009`) DXF Reference (`$DWGCODEPAGE`).

---

### `ASB-2026-19` — Divergências de hidratação e biblioteca entre Rust e JS (`project_has_evidence`, `completionSignature`, migração `target_<proj>_<field>`, omissão de `locationKind`/`archived` e `serverRevision` no store Node)

- **Identificador único:** `ASB-2026-19`
- **Título:** Assimetria de regras de negócio entre `crates/asbuildo-core` (Rust), `js/domain` e `scripts/sync-store.mjs` rebaixa status de projetos, mantém projetos modificados como `"completed"` e omite metadados na listagem da biblioteca
- **Categoria:** Arquitetura Cross-Runtime & Paridade Funcional Rust-JS
- **Severidade:** **P2 — Médio**
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `crates/asbuildo-core/src/session.rs` — `project_has_evidence` (`641–656`), `hydrate_survey_projects` (`737–825`), `list_survey_projects` (`922`), `hydrate_session` (`985–1064`), `entry_from_session` (`1512–1611`)
  - `asbuildo-server/src/mongo_docs.rs` — `library_entry_from_session_doc` (`612–701`)
  - `js/domain/surveyProjects.js` (`176–218`, `449–475`, `530–562`, `918`)
  - `scripts/sync-store.mjs` (`467–472`)
- **Comportamento esperado:** `hydrate_session` (Rust) e `hydrateSession` (JS) devem produzir transições idênticas de ciclo de vida de `SurveyProject`, migrações legadas idênticas e projeções de `GET /api/sync/library` completas em todos os backends (Rust Mongo, Rust Disco e Node Disco).
- **Comportamento observado:**
  1. `project_has_evidence` no Rust (`session.rs:641-656`) ignora `notes`, `designMm`, leituras parciais `reading1..3`, `stationMm`, `obstacleCount`, `electricalCount`, `reviewedShared`, `installationVerified` e não preserva `status == "later"`: um projeto recém-planejado no escritório com notas técnicas, cotas de projeto (`designMm`) ou marcado como `"later"` é rebaixado pelo servidor Rust para `"not_started"` ao ser salvo via `PUT`!
  2. Ao contrário do JS (`surveyProjects.js:458-464`), o Rust nunca verifica `completionSignature`: se uma sessão com projeto `"completed"` sofre adição de vão/obstáculo ou edição via API, o Rust mantém `status = "completed"` com etapas obrigatórias em aberto.
  3. `list_survey_projects` no Rust (`session.rs:922`) oculta projetos arquivados cujo status seja `"not_started"` (divergindo de `surveyProjects.js:918`, que inclui qualquer `p.archived`).
  4. O Rust não executa a migração legada de chaves `target_<proj>_<field>` (underscore simples) para `target_<proj>::<field>` (`surveyProjects.js:176-218`) nem rebaixa medidas `electrical_*_function` com `pointFunction` vazio (`session.rs:1110-1114`).
  5. `entry_from_session` (`session.rs:1557`) e `library_entry_from_session_doc` (`mongo_docs.rs:677`) omitem `locationKind` e `archived` nos resumos de projetos retornados por `GET /api/sync/library`, degradando filtros e badges da biblioteca antes da abertura individual da sessão.
  6. O store em disco Node (`scripts/sync-store.mjs:467-472`) não grava `serverRevision` em `library.json`, retornando `serverRevision: null` em `GET /api/sync/library` no modo `npm run dev` local sem Mongo.
- **Evidência técnica:** Comparação linha a linha entre `crates/asbuildo-core/src/session.rs:641-825, 1512-1611` e `js/domain/surveyProjects.js:176-562, 918`.
- **Causa raiz:** Evolução incremental de `surveyProjects.js` no frontend sem espelhamento integral no port `crates/asbuildo-core/src/session.rs` e cobertura limitada das fixtures de `test/rust-parity-fixtures.test.js`.
- **Condições necessárias para ocorrência:** Sincronizar com `asbuildo-server` projetos em planejamento (`notes`/`designMm`/`"later"`), projetos arquivados não iniciados, arquivos JSON legados ou consultar a tela de Biblioteca remota.
- **Procedimento seguro de reprodução:** Enviar via `PUT /api/sync/sessions/:id` uma sessão com projeto contendo `notes: "Verificar prumada"` e `status: "in_progress"` (sem `asBuiltMm` ainda) ou `status: "later"`, e observar no retorno do servidor Rust que `status` foi sobrescrito para `"not_started"`.
- **Impacto funcional:** Regressão inesperada de status de projetos planejados/adiados durante sincronização e ausência de badges `archived`/`locationKind` na listagem remota.
- **Impacto sobre segurança e integridade dos dados:** Mutação não intencional de metadados de fluxo de trabalho pelo servidor durante persistência.
- **Probabilidade ou exposição estimada:** **Média-Alta** em preparação pré-campo (pré-cadastro de obras e cotas de projeto).
- **Recomendação de correção:** Portar para `crates/asbuildo-core/src/session.rs` os critérios completos de `projectHasEvidence`, preservação de `"later"`, verificação de `completionSignature`, migração `target_<proj>_<field>` -> `::`, inclusão de `locationKind` e `archived` nos resumos da biblioteca (`session.rs` e `mongo_docs.rs`) e persistir `serverRevision` em `scripts/sync-store.mjs`.
- **Componentes potencialmente afetados pela correção:** `crates/asbuildo-core/src/session.rs`, `asbuildo-server/src/mongo_docs.rs`, `scripts/sync-store.mjs`, `test/rust-parity-fixtures.test.js`.
- **Estratégia de validação pós-correção:** Expandir `test/rust-parity-fixtures.test.js` com fixtures cobrindo todos os estados de `SurveyProject` (`later`, `in_progress` só com `designMm`/`notes`, `completed` invalidado por nova medida, arquivado `not_started` e chave legada `target_p1_width_1`).
- **Referência técnica aplicável:** `docs/CONTRATOS-OPERACIONAIS.md`, `test/rust-parity-fixtures.test.js`.

---

### `ASB-2026-20` — `scripts/build-vps-package.py` desativa silenciosamente a verificação de commit do binário `musl` quando a árvore Git está suja (contradizendo `docs/runbook.md:9`) e `asbuildo-server/build.rs` não rastreia `asbuildo-core`

- **Identificador único:** `ASB-2026-20`
- **Título:** Bypass silencioso de proveniência em `scripts/build-vps-package.py` quando há arquivos modificados no Git (empacotando binário `musl` obsoleto de commit anterior) e carimbo `ASBUILDO_BUILD_COMMIT` defasado quando apenas `asbuildo-core` muda
- **Categoria:** Build, Deploy, CI/CD & Proveniência de Artefatos
- **Severidade:** **P2 — Médio**
- **Nível de confiança:** Confirmado por reprodução
- **Arquivo, função e linha:**
  - `scripts/build-vps-package.py` — `_git_clean_commit` (`23–43`), `_verify_musl_binary_provenance` (`91–96`, `113–120`)
  - `asbuildo-server/build.rs` (`6–11`, `29–43`)
  - `docs/runbook.md` (`9`)
- **Comportamento esperado:** Conforme documentado expressamente em `docs/runbook.md:9` (*"bloqueia worktree Git sujo por padrão"*, em simetria com `scripts/build-android.ps1` e `scripts/build-windows.ps1`), `npm run vps:pack` (`scripts/build-vps-package.py`) deve abortar imediatamente com erro se `git status --porcelain` não estiver vazio (salvo flag explícita de desenvolvimento), jamais desativando a validação de que o binário ELF `x86_64-unknown-linux-musl` corresponde ao `HEAD` e aos ativos estáticos empacotados.
- **Comportamento observado:**
  1. Em `scripts/build-vps-package.py:23-43`, `_git_clean_commit(root)` retorna string vazia `''` quando há qualquer arquivo modificado ou não rastreado no repositório. Em seguida, `_verify_musl_binary_provenance` faz `if expected_commit and stamp_commit != expected_commit:` (`linhas 92 e 114`). Como `''` é *falsy* em Python, **sujar a worktree desliga silenciosamente a checagem de commit do binário Linux**, permitindo empacotar em `artifacts/asbuildo-vps.zip` um binário `asbuildo-server` antigo (de semanas atrás, desde que de mesma `version`) junto com JS/HTML não commitados!
  2. Em `asbuildo-server/build.rs:6-11`, os gatilhos `cargo:rerun-if-changed` monitoram apenas `Cargo.toml`, `src` locais, `.git/HEAD` e `.git/refs/heads`, omitindo `../crates/asbuildo-core` e `.git/index`: se o desenvolvedor alterar `crates/asbuildo-core` ou limpar/sujar a worktree sem mudar `HEAD`, o Cargo reutiliza o `OUT_DIR` antigo do `build.rs` e embute um `ASBUILDO_BUILD_COMMIT` obsoleto no binário `asbuildo-server`.
- **Evidência técnica:** Reproduzido experimentalmente em repositório Git temporário isolado (`poc_vps_pack.py`):
  ```json
  {
    "rejectedWhenClean": true,
    "acceptedStaleBinaryWhenDirty": true,
    "headCommit": "31e39cb419ec2aa7df4435376253c61e3cc088c5",
    "staleBinaryCommitAccepted": "ec30965ca76471f497d31e53fd9cc280d7e30510"
  }
  ```
- **Causa raiz:** Tratamento de retorno vazio `''` de `_git_clean_commit` como "pular validação" em vez de "falhar por worktree suja" em `_verify_musl_binary_provenance`, somado à lista incompleta de `rerun-if-changed` em `asbuildo-server/build.rs`.
- **Condições necessárias para ocorrência:** Operador executar `npm run vps:pack` com qualquer arquivo editado/untracked na worktree esquecendo de recompilar `cargo zigbuild --release --target x86_64-unknown-linux-musl`.
- **Procedimento seguro de reprodução:** Executar `poc_vps_pack.py` em diretório temporário: com árvore limpa, `_verify_musl_binary_provenance` rejeita o ELF antigo (`ValueError`); ao sujar `app.js`, a mesma função aceita o ELF antigo sem erro.
- **Impacto funcional:** Deploy acidental em produção (VPS) de pacote híbrido com frontend novo e servidor Rust antigo (ou código não commitado sem rastreabilidade Git).
- **Impacto sobre segurança e integridade dos dados:** Quebra da cadeia de proveniência de release exigida pelo runbook e pelas diretrizes operacionais do projeto.
- **Probabilidade ou exposição estimada:** **Média** durante hotfixes manuais sob pressão operacional.
- **Recomendação de correção:** (1) Em `scripts/build-vps-package.py`, falhar imediatamente com `ValueError('Worktree Git suja — faça commit antes de empacotar para VPS (ou passe --allow-dirty explicitamente para teste local)')` quando `git status --porcelain` não for vazio, e mesmo sob `--allow-dirty` exigir que `stamp_commit == git rev-parse HEAD` (ou `'dirty'`); (2) adicionar `println!("cargo:rerun-if-changed=../crates/asbuildo-core/src");`, `../crates/asbuildo-core/Cargo.toml` e `.git/index` em `asbuildo-server/build.rs`.
- **Componentes potencialmente afetados pela correção:** `scripts/build-vps-package.py`, `asbuildo-server/build.rs`, `test/test_vps_scripts.py`.
- **Estratégia de validação pós-correção:** Adicionar caso de teste em `test/test_vps_scripts.py` garantindo que `build-vps-package.py` lança `ValueError` em worktree suja por padrão.
- **Referência técnica aplicável:** `docs/runbook.md` (Linha 9), `AGENTS.md` (§5.2), SLSA Build Provenance.

---

### `ASB-2026-21` — Redistribuição estática de `assets/vendor/heic-to.js` (`2,99 MB`, `LGPL-3.0`) em binários proprietários (`LICENSE` All Rights Reserved `.exe`/`.apk`) sem conformidade §4 e download eager de 3 MB no precache PWA

- **Identificador único:** `ASB-2026-21`
- **Título:** Conflito de conformidade `GNU LGPL-3.0` na redistribuição estática de `heic-to` (`libheif`) dentro dos binários proprietários `asbuildo-windows-x64.exe` e `asbuildo-arm64.apk` e sobrecarga de `2,99 MB` (~75% do bundle) no precache inicial do Service Worker
- **Categoria:** Conformidade Legal / Supply Chain & Performance de Rede PWA
- **Severidade:** **P2 — Médio**
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `LICENSE` (`1–11`)
  - `assets/vendor/heic-to.js` (`2.995.463` bytes) e `assets/vendor/heic-to.LICENSE` (`1–165`)
  - `assets/vendor/README.md` (`5`)
  - `scripts/build-pwa.mjs` (`154–158`) e `sw-precache.js`
  - `scripts/stage-tauri-dist.mjs` (`7`) e `scripts/build-vps-package.py` (`259`)
  - `js/domain/heicPhoto.js` (carregamento dinâmico sob demanda)
- **Comportamento esperado:** (1) Ao distribuir binários compilados fechados (`.exe`, `.apk`) e aplicação web proprietária (*"Todos os direitos reservados / All Rights Reserved"*) contendo biblioteca `GNU LGPL-3.0` (`libheif` via `heic-to@1.5.2`), todos os requisitos da seção 4 da `LGPL-3.0` devem ser atendidos (aviso proeminente de uso e licença na documentação/UI, texto completo da `GNU GPL-3.0` junto ao suplemento `LGPL-3.0`, oferta/link do Corresponding Source de `heic-to`/`libheif` e mecanismo que permita ao usuário substituir o módulo LGPL ou carregamento externo desacoplado); (2) um codec WebAssembly/ASM de `2,99 MB` usado exclusivamente quando um usuário importa arquivo `.heic` do iOS não deve bloquear ou consumir 75% da banda de instalação inicial do Service Worker em conexões móveis 3G/4G de obra.
- **Comportamento observado:**
  1. `LICENSE` na raiz declara `"Todos os direitos reservados / All Rights Reserved"` sem menção a componentes de terceiros nem arquivo `THIRD_PARTY_NOTICES.md` exibido no app/instalador; `assets/vendor/heic-to.LICENSE` contém apenas o texto suplementar de 165 linhas da `LGPL-3.0` sem o texto base obrigatório da `GNU GPL-3.0` (exigido pela `LGPL-3.0` §4b, pois a LGPL-3.0 é formalmente um conjunto de permissões adicionais sobre a GPL-3.0); e `stage-tauri-dist.mjs` embute estaticamente `assets/vendor/heic-to.js` dentro dos binários monolíticos `.exe` e `.apk` publicados em GitHub Releases públicas (`/releases`) e nos endpoints `/apk` e `/exe`, sem mecanismo documentado de substituição do componente LGPL (§4d).
  2. `scripts/build-pwa.mjs:154-158` inclui `assets/vendor/heic-to.js` (`2.995.463` bytes) na lista `PRECACHE_URLS` instalada de forma *eager* (`cache.addAll`) na ativação inicial do Service Worker (`sw.js`), embora `js/domain/heicPhoto.js` só importe esse bundle sob demanda ao detectar `.heic`/`.heif`.
- **Evidência técnica:** Verificação direta de `LICENSE:1-11`, tamanho de `assets/vendor/heic-to.js` (`2.995.463` bytes vs ~1,0 MB de todo o restante do JS/CSS/HTML do PWA somados), `assets/vendor/heic-to.LICENSE` (165 linhas sem GPL-3.0) e inclusão em `sw-precache.js`.
- **Causa raiz:** Vendorização direta de `heic-to` para suporte offline a fotos HEIC sem revisão jurídica das cláusulas de distribuição binária da `LGPL-3.0` e inclusão indiscriminada de `assets/vendor/**` no precache eager do SW.
- **Condições necessárias para ocorrência:** Distribuição pública/comercial dos artefatos `.apk`/`.exe` no GitHub Releases ou entrega a clientes terceiros (risco de conformidade LGPL-3.0) e primeiro acesso PWA em rede móvel de campo (custo de banda de 3 MB).
- **Procedimento seguro de reprodução:** Inspecionar `LICENSE`, `assets/vendor/heic-to.LICENSE`, `sw-precache.js` e o manifesto de assets empacotados por `scripts/stage-tauri-dist.mjs`.
- **Impacto funcional:** Instalação inicial do PWA ~4× mais pesada em redes móveis instáveis de canteiro de obras.
- **Impacto sobre segurança e integridade dos dados:** Exposição jurídica de compliance Open Source (`LGPL-3.0`) na distribuição pública dos executáveis fechados.
- **Probabilidade ou exposição estimada:** **Alta** (artefatos já publicados via GitHub Releases conforme checklist de release).
- **Recomendação de correção:** (1) Para eliminar ou cumprir integralmente o risco `LGPL-3.0`: no Android/iOS/macOS moderno ou via API nativa Tauri/Android (`ImageDecoder` / `BitmapFactory` do Android 9+ decodifica HEIC nativamente no SO sem `libheif`!), delegar conversão HEIC à ponte nativa nos binários `.apk`/`.exe` (removendo `heic-to.js` dos binários fechados) **ou** adicionar `THIRD_PARTY_NOTICES.md` + tela "Licenças de Terceiros" na UI + texto integral da `GPL-3.0` + link/oferta do fonte de `heic-to@1.5.2`/`libheif` + carregamento de `heic-to.js` como arquivo externo substituível ao lado do binário; (2) mover `assets/vendor/heic-to.js` do precache *eager* (`cache.addAll` bloqueante na instalação) para cache *lazy* / background pós-ativação no `sw.js`.
- **Componentes potencialmente afetados pela correção:** `LICENSE`, `THIRD_PARTY_NOTICES.md`, `assets/vendor/heic-to.LICENSE`, `scripts/build-pwa.mjs`, `sw.js`, `scripts/stage-tauri-dist.mjs`, `js/domain/heicPhoto.js`.
- **Estratégia de validação pós-correção:** Conferir presença de `GPL-3.0` + `LGPL-3.0` + aviso de terceiros na UI/pacote (ou remoção de `heic-to.js` de `dist-tauri/`) e medir payload de `install` inicial do `sw.js` (< 1,2 MB).
- **Referência técnica aplicável:** GNU Lesser General Public License v3.0 (§4 Combined Works), Web.dev Service Worker Precaching Best Practices.


---

### `ASB-2026-22` — Escape de `</deterministic_diagnostics_json>` e falta de schema de entrada em `/api/ai/diagnostics`, reflexão de erro upstream, bypass `0177.0.0.1`/`0x7f000001`/`localhost.` em `XAI_BASE_URL`, fail-open não-UTF8, `RateLimiter` único, parser EXIF fail-open em importação e falta de bloqueio global Funnel

- **Identificador único:** `ASB-2026-22`
- **Título:** Endurecimento de defesa em profundidade (IA, rede, rate-limit e privacidade EXIF): delimitação XML em `/api/ai/diagnostics`, vazamento de mensagem upstream, validação IP octal/hex/FQDN em `XAI_BASE_URL`, fail-open de cabeçalhos não-UTF8, `RateLimiter` compartilhado, parser EXIF fail-open em importação JSON e bloqueio global de Tailscale Funnel
- **Categoria:** Segurança da Aplicação (Defesa em Profundidade) & Integração IA
- **Severidade:** **P3 — Baixo** *(recalibrado na Fase VI porque cada item possui pré-condição administrativa ou mitigação parcial no fluxo padrão de UI)*
- **Nível de confiança:** Confirmado por reprodução
- **Arquivo, função e linha:**
  - `asbuildo-server/src/routes/ai.rs` (`185`, `318–335`) e `asbuildo-server/src/services/xai.rs` (`194–203`, `559`, `645–648`)
  - `crates/asbuildo-core/src/ai.rs` (`239–315`) e `js/domain/aiConfig.js` (`33–70`)
  - `asbuildo-server/src/security.rs` (`185–187`, `493–499`) e `asbuildo-server/src/routes/mod.rs` (`245–253`, `384–400`)
  - `crates/asbuildo-core/src/media.rs` (`195–332`), `js/domain/photo.js` (`21–218`, `465–466`) e `asbuildo-server/src/photo_jobs.rs` (`835`)
- **Comportamento esperado:** Controles de segurança em profundidade devem operar em modo *fail-closed* para todas as representações sintáticas equivalentes (FQDNs com ponto final, IPs em octal/hexadecimal, cabeçalhos HTTP duplicados ou não-UTF8, arquivos de imagem truncados/UltraHDR/GIF), isolar cotas de rate-limiting entre subsistemas autenticados e não-autenticados, sanitizar delimitadores XML antes de enviar ao LLM e bloquear `Tailscale-Funnel-Request` globalmente em todas as rotas.
- **Comportamento observado:**
  1. `POST /api/ai/diagnostics` (`routes/ai.rs:318-335`) aceita qualquer `serde_json::Map` arbitrário de até 256 KiB sem validar schema de diagnóstico e `xai.rs:645-648` embute `serde_json::to_string` puro dentro de `<deterministic_diagnostics_json>...</deterministic_diagnostics_json>` sem escapar `</deterministic_diagnostics_json>` (`<\/`), permitindo escape da tag XML de contexto.
  2. `xai.rs:196` reflete literalmente `data.error.message` retornado pelo provedor upstream no corpo HTTP 500 entregue ao cliente.
  3. `is_private_or_local_hostname` (`crates/asbuildo-core/src/ai.rs:239-277` e `js/domain/aiConfig.js:33-70`) aceita notações IPv4 alternativas (`0177.0.0.1`, `0x7f000001`, `127.1`) e FQDNs locais terminados em ponto (`localhost.`, `nas.local.`).
  4. `is_allowed_http_host(None, ...)` (`security.rs:185`) retorna `true` na ausência de `Host` (HTTP/1.0), e `handle_tuya_credentials` (`routes/mod.rs:384`) usa `headers.get("x-forwarded-for").and_then(|v| v.to_str().ok())` (ignorando cabeçalhos duplicados ou bytes não-UTF8, em contraste com `has_proxy_forwarding_headers` em `security.rs:422`).
  5. Um único `RateLimiter` global de `2048` chaves (`routes/mod.rs:247`, janela de 60s) é compartilhado entre `sync_unauth` e `/api/ai/*`, permitindo que 2048 requisições com chaves distintas esgotem a tabela e provoquem `429` transversal (DoS de disponibilidade).
  6. `strip_image_metadata_from_data_url` (`media.rs:195-332`, `photo.js:21-218`) interrompe a varredura JPEG no 1º marcador `SOS` (preservando XMP/GainMap secundário de JPEGs UltraHDR Android 14+), retorna os bytes originais com GPS intacto em modo *fail-open* se um PNG/WebP tiver bytes extras truncados sem `IEND` (`if !saw_iend { return raw.to_vec(); }`), e não sanitiza blocos XMP/Comment de `GIF89a` (mitigado na captura normal por câmera via `<canvas>` em `photoGalleries.js:756`, porém atingível via importação JSON `photo.js:466` ou API direta).
  7. `photo_jobs.rs:835` fixa timeout de `120s` ignorando `XAI_HTTP_TIMEOUT_MS`; e `security_gate_middleware` não bloqueia `tailscale-funnel-request` globalmente (expondo `/`, `/api/health`, `/apk` e `/exe` caso o operador habilite Tailscale Funnel por engano).
- **Evidência técnica:** Reproduzido `POC-SEC-FQDN` (`isPrivateOrLocalHostname('localhost.') === false`, `isPrivateOrLocalHostname('nas.local.') === false`) e inspeção estática das linhas citadas.
- **Causa raiz:** Validações manuais por string/prefixo em vez de normalização canônica de hostname/IP e modos *fail-open* pontuais em parsers defensivos.
- **Condições necessárias para ocorrência:** Importação de JSON com imagem artesanal/UltraHDR, configuração de `XAI_BASE_URL` não-padrão, tráfego HTTP malformado ou ativação acidental de Tailscale Funnel.
- **Procedimento seguro de reprodução:** Executar `isPrivateOrLocalHostname('localhost.')` em `js/domain/aiConfig.js` (retorna `false`) ou enviar `"</deterministic_diagnostics_json>"` em campo texto de `/api/ai/diagnostics`.
- **Impacto funcional:** Risco de `429` cruzado sob inundação de buckets de rate-limit e timeout fixo não ajustável em jobs de foto.
- **Impacto sobre segurança e integridade dos dados:** Escape de delimitador de prompt LLM, retenção residual de metadados em imagens importadas malformadas e exposição de metadados de build se Funnel for ligado.
- **Probabilidade ou exposição estimada:** **Baixa**.
- **Recomendação de correção:** (1) Escapar `<` como `\u003c` no JSON injetado em tags XML do prompt LLM, validar tamanho/chaves de `/api/ai/diagnostics` e sanitizar mensagens 500 upstream; (2) remover trailing dots (`.trim_end_matches('.')`) e rejeitar qualquer hostname numérico octal/hexadecimal em `ai.rs` e `aiConfig.js`; (3) rejeitar `Host` ausente, reutilizar `has_proxy_forwarding_headers(headers)` em `handle_tuya_credentials` e rejeitar `tailscale-funnel-request` globalmente em `security_gate_middleware`; (4) separar instâncias de `RateLimiter` por escopo (`ai` vs `sync_unauth`); (5) falhar fechado (`Err`) em imagens truncadas sem `IEND`/trailer válido em `strip_image_metadata` e usar `config.xai_timeout_ms` em `photo_jobs.rs`.
- **Componentes potencialmente afetados pela correção:** `asbuildo-server/src/routes/ai.rs`, `asbuildo-server/src/services/xai.rs`, `crates/asbuildo-core/src/ai.rs`, `js/domain/aiConfig.js`, `asbuildo-server/src/security.rs`, `asbuildo-server/src/routes/mod.rs`, `crates/asbuildo-core/src/media.rs`, `js/domain/photo.js`, `asbuildo-server/src/photo_jobs.rs`.
- **Estratégia de validação pós-correção:** Testes unitários cobrindo `localhost.`, `0177.0.0.1`, escape `\u003c/deterministic_diagnostics_json>`, PNG truncado com chunk `eXIf` (deve falhar fechado), duplicata de `X-Forwarded-For` não-UTF8 em `/api/sync/tuya-ble-credentials` e bloqueio `403` de `Tailscale-Funnel-Request` em `/api/health` e `/apk`.
- **Referência técnica aplicável:** OWASP ASVS v4.0 (V1.5, V5.1, V13.2), CWE-116, CWE-200, CWE-636, CWE-918.

---

### `ASB-2026-23` — Desconto de `clearanceMm` na profundidade de chapas em `cutList.js`, instabilidade quase-colinear e inversão de sinal $+Y$ em `analyzeFlatnessGrid` vs `fitReferencePlane`, `routeIsCounterClockwise` em 1 parede, rodapé `#` não-RFC4180 em `medidas.csv` e `normalizeDesignMm` (`1e-3`) no store Node

- **Identificador único:** `ASB-2026-23`
- **Título:** Defeitos algorítmicos secundários em geometria e exportação: desconto indevido de `clearanceMm` na profundidade em `cutList.js`, condicionamento numérico e convenção de eixo $Y$ entre `analyzeFlatnessGrid` e `fitReferencePlane`, orientação `routeIsCounterClockwise` com 1 parede, rodapés `#` com vírgula crua em `exportMeasuresCsv` e arredondamento `1e-3` de `designMm` no store Mongo Node
- **Categoria:** Lógica Funcional, Geometria & Exportações
- **Severidade:** **P3 — Baixo**
- **Nível de confiança:** Confirmado por reprodução
- **Arquivo, função e linha:**
  - `js/domain/cutList.js` — `pushPiece` (`225–228`), `cabinet` (`275–279`)
  - `js/domain/geometricIntelligence.js` — `analyzeFlatnessGrid` / `solve3x3` (`305–327`, `378`, `423–458`)
  - `js/domain/openingControl.js` — `fitReferencePlane` (`202–284`)
  - `js/domain/wallFrame.js` — `routeIsCounterClockwise` (`41–61`)
  - `js/domain/export.js` — `exportMeasuresCsv` (`984`, `1120–1126`)
  - `js/domain/designCompare.js` — `normalizeDesignMm` (`34–38`)
- **Comportamento esperado:** (1) Na lista preliminar de corte (`cutList.js`), `clearanceMm` (folga lateral/vertical de encaixe no vão) não deve encurtar a profundidade `d` das chapas laterais e de base/tampo (e a base/tampo interna deve considerar `2 * thicknessMm` conforme convenção construtiva documentada); (2) `analyzeFlatnessGrid` deve normalizar coordenadas antes de `solve3x3` (rejeitando pontos quase colineares por número de condição/área mínima do triângulo) e usar convenção de sinal de eixo $Y$ consistente com `fitReferencePlane`; (3) `routeIsCounterClockwise` em rota aberta de 1 parede com `turnDirection === 'right'` deve respeitar o sentido horário declarado; (4) `exportMeasuresCsv` deve produzir CSV compatível com parsers RFC 4180 estritos; (5) `normalizeDesignMm` deve arredondar para `0,1 mm` como todas as demais cotas lineares.
- **Comportamento observado:**
  1. `cutList.js:276-277` passa a profundidade `d` nos parâmetros `widthMm`/`heightMm` de `pushPiece('laterais', ..., d, h, ...)` e `pushPiece('base_tampo', ..., w, d, ...)`, fazendo `pushPiece` (`linhas 226-227`) subtrair `clearanceMm` da profundidade `d` do móvel.
  2. `analyzeFlatnessGrid` (`geometricIntelligence.js:423-458`) monta a matriz normal $3\times 3$ diretamente em $\text{mm}^2$ (entradas na ordem de $10^7$) mas testa pivô singular contra `< 1e-9`, aceitando estações quase colineares com amplificação arbitrária de `tiltYMmPerM`, além de adotar $+Y$ para cima enquanto `fitReferencePlane` (`openingControl.js:211`) adota $+y$ para baixo (invertendo o sinal do coeficiente vertical `b`).
  3. `routeIsCounterClockwise(session)` (`wallFrame.js:60`) retorna `twiceArea >= 0` (`true`, anti-horário) sempre que há apenas 1 parede medida (`twiceArea == 0`), mesmo com `turnDirection: 'right'`, invertendo `wallFaceFrame` assim que a 2ª parede horária é medida (`twiceArea < 0` -> `false`).
  4. `exportMeasuresCsv` (`export.js:1120-1126`) anexa linhas finais iniciadas por `# ` contendo vírgulas não escapadas de `unitLegend` (em número diferente das 19 colunas do cabeçalho), quebrando leitores RFC 4180 sem `comment='#'` (Excel PowerQuery, DuckDB, `pandas.read_csv` padrão).
  5. `normalizeDesignMm` (`designCompare.js:37`) arredonda para `1e-3` (`1000.25`) em vez de `0.1`: mitigado na digitação UI (`parseUserLinear`) e no servidor Rust (`round_tenth_mm`), mas confirmado via `$match` real no MongoDB Atlas (`[MONGO-ATLAS-READONLY-VALIDATOR]`: `designMm_1000_25 -> REJECTED_121`) caso sincronizado pelo store Node (`scripts/mongo-store.mjs`) a partir de JSON importado.
- **Evidência técnica:** Reproduzido `POC-DOM-06` (`hydratedDesignMm: 1000.25`) + `[MONGO-ATLAS-READONLY-VALIDATOR]` (`designMm_1000_25: "REJECTED_121"`) e inspeção estática direta das funções listadas.
- **Causa raiz:** Sobrecarga posicional de parâmetros em `pushPiece`, ausência de centralização/escala na matriz normal $3\times 3$, caso degenerado `twiceArea === 0` em Shoelace com 1 aresta, comentários estilo shell em CSV e constante `* 1000 / 1000` em `normalizeDesignMm`.
- **Condições necessárias para ocorrência:** Uso da Lista de Corte com `clearanceMm > 0`, malha de planeza com 3 pontos alinhados horizontalmente, rota Pro com 1 parede horária, abertura de `medidas.csv` em parser estrito ou importação JSON com centésimos de mm em `designMm` no servidor Node.
- **Procedimento seguro de reprodução:** Chamar `normalizeDesignMm('1000,25')` (retorna `1000.25`) e validar contra `VALIDATORS.sessions` no Atlas (`REJECTED_121`), ou chamar `buildCutList` para zona `cabinet` `1000 x 2000 x 600` com `clearanceMm: 20` (gera profundidade `580 mm` nas laterais e base/tampo).
- **Impacto funcional:** Profundidade reduzida na prévia de corte, possível falha de importação de `medidas.csv` em BI/planilhas e inversão temporária de frame na 1ª parede Pro.
- **Impacto sobre segurança e integridade dos dados:** Baixo (restrito a cálculos derivados auxiliares e formatação CSV).
- **Probabilidade ou exposição estimada:** **Média**.
- **Recomendação de correção:** (1) Em `cutList.js`, aplicar `clearanceMm` apenas sobre as dimensões externas de encaixe no vão (`w` e `h` da caixa) antes de derivar as peças, preservando `d` intacto; (2) centralizar e adimensionalizar coordenadas em `analyzeFlatnessGrid` (`(x - cx) / scale`), exigir colinearidade mínima (`det / trace^3 > 1e-6`) e documentar/unificar o eixo $Y$ com `openingControl.js`; (3) em `routeIsCounterClockwise`, quando `twiceArea === 0`, inferir orientação pelo primeiro `turnDirection` não nulo (`'right' -> false`); (4) colocar metadados de rodapé em colunas CSV devidamente escapadas entre aspas (ou arquivo `.txt` separado no ZIP); (5) alterar `normalizeDesignMm` em `designCompare.js:37` para `Math.round(n * 10) / 10`.
- **Componentes potencialmente afetados pela correção:** `js/domain/cutList.js`, `js/domain/geometricIntelligence.js`, `js/domain/wallFrame.js`, `js/domain/export.js`, `js/domain/designCompare.js`.
- **Estratégia de validação pós-correção:** Testes unitários dedicados para `buildCutList` (verificando `laterais.widthMm === d`), `analyzeFlatnessGrid` com 3 pontos colineares (deve recusar ajuste de plano 2D), `routeIsCounterClockwise` com 1 parede `right`, parse RFC 4180 estrito de `exportMeasuresCsv` sem erros de contagem de colunas e `normalizeDesignMm('1000,25') === 1000.3`.
- **Referência técnica aplicável:** RFC 4180 (CSV Format), Golub & Van Loan (*Matrix Computations* — condicionamento de equações normais).

---

### `ASB-2026-24` — `Dockerfile` `ENV HOST=0.0.0.0`, truncamento `>200` cômodos em `projects`, crescimento BSON/snapshots sem poda no Mongo, assimetria de auditores Mongo, desvios no `dev-server.mjs`, `PORT=5173` fixo em `start-asbuildo.bat`, ausência de job Kotlin no CI e `minimatch` `GHSA-3924-r96c-gp9w` (Low)

- **Identificador único:** `ASB-2026-24`
- **Título:** Débitos operacionais, escalabilidade MongoDB, paridade `dev-server.mjs`, CI Android Kotlin e dependência dev: `Dockerfile` `HOST=0.0.0.0`, limite de `200` cômodos em `projects`, retenção ilimitada em coleções Mongo, `DiskStore::ping_ready` sob mutex global, `PORT=5173` fixo em `.bat`, falta de compilação Kotlin no CI e advisory baixo em `minimatch`
- **Categoria:** Operações, Infraestrutura, Banco de Dados, CI/CD & Dependências
- **Severidade:** **P3 — Baixo**
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `Dockerfile` (`55`, `73`) e `start-asbuildo.bat` (`6`, `42`, `97`)
  - `asbuildo-server/src/mongo_docs.rs` (`762–768`), `asbuildo-server/src/db.rs` (`779–1094`, `1228–1237`, `1633–1677`) e `asbuildo-server/src/disk_store.rs` (`924–936`)
  - `scripts/dev-server.mjs` (`424–459`, `1125–1446`, `1618–1620`, `1796–1802`, `1981–1989`) e `js/domain/xaiClient.js` (`458–472`)
  - `.github/workflows/ci.yml` (`510–541`), `scripts/build-android.ps1` (`181–182`) e `package-lock.json` (`minimatch@11.0.9`)
- **Comportamento esperado:** Defaults seguros em container standalone (`HOST=127.0.0.1`), contadores e listas consistentes em obras grandes (`>200` cômodos), política de retenção/poda em coleções MongoDB, `ping_ready` sem bloqueio por escrita longa em disco, paridade entre `dev-server.mjs` e `asbuildo-server`, compilação contínua do código Kotlin Android no GitHub Actions e `0` vulnerabilidades no `npm audit`.
- **Comportamento observado:**
  1. `Dockerfile:55` define `ENV HOST=0.0.0.0` (sobrescrito em produção pelo `docker-compose.yml` para `127.0.0.1`), fazendo um `docker run` avulso falhar no boot sem token ou expor `0.0.0.0` se executado com `--network host` e token.
  2. Em `mongo_docs.rs:762-768`, obras com `>200` sessões truncam `projects.rooms` em `200` e gravam `roomCount: 200`, divergindo da contagem real em `sessions` (quebrando `audit-mongo.mjs`), enquanto `rebuild_one_project_tx` (`db.rs:1633`) não filtra `sessionTombstones` e `read_library` (`db.rs:1228`) executa leituras multi-coleção sem sessão de leitura consistente.
  3. `documentRevisions` cresce sem limite (duplicado na raiz da sessão e em `surveyProjects[*].docRevisionState`) em direção à trava de `15 MiB` BSON, e no backend MongoDB não há TTL/poda automática para `snapshots`, `sessionTombstones` ou `measurementPhotoJobs` expirados (ao contrário do `DiskStore`, que retém no máximo `40` snapshots por sessão).
  4. `DiskStore::ping_ready` (`disk_store.rs:924`) disputa o mesmo `Mutex<()>` global das escritas `fsync` de ativos de 16 MiB com timeout de `1500 ms` (`/api/health/ready` pode retornar `503` transitório durante upload em HDD/I/O lento), e há assimetria de checagens entre `asbuildo-server --audit-mongo` (verifica DDL `$jsonSchema`, mas pula `projects`, `snapshots` e SHA-256 de chunks) e `scripts/audit-mongo.mjs` (verifica `projects`, `snapshots` e SHA-256, mas pula drift de DDL).
  5. No `scripts/dev-server.mjs` (apenas dev local): `xaiClient.js:458` não passa `redirect: 'error'` no `fetch` (ao contrário do Rust `Policy::none()`), `resolveTailscaleIdentity` executa `spawnSync('tailscale', ...)` bloqueando o event loop por até 30s no boot, o store de `measurementPhotoJobs` usa `.asbuildo-data` fixo ignorando `ASBUILDO_DATA_DIR`, e faltam rotas `/api/apk/info`, `/api/exe/info` e `/api/sync/tuya-ble-credentials`.
  6. `start-asbuildo.bat:6, 42` fixa `PORT=5173` ignorando `ASBUILDO_LOCAL_PORT` do `.env`; `.github/workflows/ci.yml` valida Rust/Tauri mas nunca compila o projeto Gradle/Kotlin Android (`MainActivity.kt`, `AsbuildoAndroidBridge.kt`), e `build-android.ps1:181` passa `-storepass` via linha de comando apenas no modo raro `-InitNewKeystore`.
  7. `npm audit --json` reportou 1 vulnerabilidade **Low** em dependência transitiva de desenvolvimento: `minimatch@11.0.9` (`GHSA-3924-r96c-gp9w`, `CWE-1321`, CVSS `3.7`, `fixAvailable: true`).
- **Evidência técnica:** Saída real de `npm audit --json` e inspeção direta dos arquivos listados.
- **Causa raiz:** Evolução focada no caminho principal de produção (`docker-compose.yml` + `asbuildo-server` + obras de até dezenas de cômodos) deixando lacunas secundárias nos utilitários auxiliares e limites de longo prazo.
- **Condições necessárias para ocorrência:** Obras corporativas/hospitalares com `>200` ambientes, operação prolongada por meses no MongoDB Atlas Free/M0 (`512 MB`), execução de `docker run` fora do Compose ou alteração futura em Kotlin sem build Android local.
- **Procedimento seguro de reprodução:** Executar `npm audit --json` (retorna `GHSA-3924-r96c-gp9w`) ou inspecionar `Dockerfile:55` e `.github/workflows/ci.yml`.
- **Impacto funcional:** Acúmulo gradual de armazenamento no Atlas, possível falso `503` em `/api/health/ready` no modo disco sob escrita pesada e detecção tardia de erros de compilação Kotlin apenas no momento de release local.
- **Impacto sobre segurança e integridade dos dados:** Baixo.
- **Probabilidade ou exposição estimada:** **Baixa a Média** (crescimento de `snapshots` no Atlas é cumulativo ao longo do tempo).
- **Recomendação de correção:** (1) Alterar `Dockerfile` para `ENV HOST=127.0.0.1` (deixando `docker-compose` ou operador sobrescrever explicitamente quando necessário); (2) gravar `roomCount` real antes do truncamento de `rooms` (ou elevar cap / paginar) e filtrar tombstones em `rebuild_one_project_tx`; (3) aplicar retenção de `MAX_SNAPSHOTS_PER_SESSION` (`40`) e TTL em `measurementPhotoJobs`/`sessionTombstones` antigos também no MongoDB, além de limitar histórico inline de `documentRevisions`; (4) usar `RwLock` ou leitura `ping_ready` sem lock exclusivo de escrita em `DiskStore` e convergir checagens de `--audit-mongo` e `audit-mongo.mjs`; (5) adicionar `redirect: 'error'` em `js/domain/xaiClient.js:458`, respeitar `ASBUILDO_LOCAL_PORT` em `start-asbuildo.bat`, adicionar job `./gradlew compileReleaseKotlin` (ou `assembleDebug`) no CI quando `src-tauri/gen/android` mudar e atualizar `minimatch` (`npm audit fix`).
- **Componentes potencialmente afetados pela correção:** `Dockerfile`, `asbuildo-server/src/mongo_docs.rs`, `asbuildo-server/src/db.rs`, `asbuildo-server/src/disk_store.rs`, `js/domain/xaiClient.js`, `scripts/dev-server.mjs`, `start-asbuildo.bat`, `.github/workflows/ci.yml`, `package-lock.json`.
- **Estratégia de validação pós-correção:** `npm audit` retornando `0` vulnerabilidades, teste de integração Mongo podando snapshots acima de 40 e job Android Kotlin verde no CI.
- **Referência técnica aplicável:** CIS Docker Benchmark, MongoDB Schema Design Best Practices (Bounded Arrays & TTL), `GHSA-3924-r96c-gp9w`.

---

### `ASB-2026-25` — 3 ciclos ESM em `js/domain/` (incluindo mega-SCC de 12 módulos), acesso direto a DOM/WebAudio em `fieldPrefs.js` com `browserGlobals` no ESLint (contrariando ADR 0001) e lacunas de mocks/cobertura (`AUDIT-04` só `lanMode: false`, mocks Mongo sem `$jsonSchema`, `c8` só em `js/domain/**`, `pack-audit-bundle.mjs` sem Rust/Kotlin)

- **Identificador único:** `ASB-2026-25`
- **Título:** Erosão de fronteiras arquiteturais (3 ciclos de dependência circular em `js/domain/` e acesso a DOM/WebAudio em `fieldPrefs.js`) e pontos cegos estruturais na suíte de testes e empacotamento de auditoria
- **Categoria:** Arquitetura Estrutural & Qualidade da Suíte de Testes (QA)
- **Severidade:** **P3 — Baixo**
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `js/domain/**` — 17 módulos em 3 componentes fortemente conexos (SCCs)
  - `js/domain/fieldPrefs.js` (`20`, `165–220`, `311–365`) e `eslint.config.js` (`121–128`)
  - `js/ui/photoAnnotator.js` (`1–145`)
  - `test/adversarial-audit-2026-12-04.test.js` (`67–160`), `test/mongo-schema.test.js` (`14–45`) e `asbuildo-server/tests/mongo_topologies.rs` (`850–930`)
  - `scripts/coverage-gate.mjs` (`223`) e `scripts/pack-audit-bundle.mjs` (`46–91`)
- **Comportamento esperado:** (1) Conforme `ADR 0001` e `docs/audit/2026-12-04.md:150`, `js/domain/` deve ser um DAG puro livre de dependências circulares e sem acesso direto a `window`/`document`/`navigator` (fiscalizado pelo ESLint sem `browserGlobals`); (2) testes de regressão de segurança e banco devem exercitar o binário Rust real nos modos de produção (`allow_lan: true` + cookie de sessão) e validadores `$jsonSchema` reais, e o gate de cobertura/bundle de segurança deve abranger `js/app/`, `js/ui/` e o código Rust/Kotlin.
- **Comportamento observado:**
  1. A decomposição de Tarjan sobre o grafo real de imports ESM (`228` arquivos JS) identificou **3 ciclos circulares (SCCs) envolvendo 17 módulos em `js/domain/`**:
     - **Mega-SCC de 12 módulos:** `audit.js`, `floorPlanLayout.js`, `guide.js`, `measureConflicts.js`, `planningZones.js`, `proElevationModel.js`, `proSequence.js`, `sessionMeasures.js`, `spatialElements.js`, `spatialLayout.js`, `surveyDocument.js`, `validationEngine.js`;
     - **SCC de 3 módulos:** `export.js` ↔ `session.js` ↔ `sessionFile.js`;
     - **SCC de 2 módulos:** `sessionLibrary.js` ↔ `sessionSync.js`.
  2. `js/domain/fieldPrefs.js` manipula diretamente `document.documentElement`, `window.AudioContext`, `navigator.vibrate`, `navigator.wakeLock` e `window.__ASBUILDO_ANDROID__` mantendo singleton mutável `let wakeLockSentinel`, enquanto `eslint.config.js:125` injeta `...browserGlobals` em `js/domain/**/*.js`, deixando de fiscalizar o `ADR 0001`. Além disso, `js/ui/photoAnnotator.js` é código morto no grafo do browser (importado apenas por seu próprio teste unitário).
  3. **Pontos cegos da suíte de testes explicam diretamente por que achados P0/P1 escaparam dos 183 testes existentes:**
     - `test/adversarial-audit-2026-12-04.test.js:67-160` (`AUDIT-04`) testou apenas o `dev-server.mjs` Node com `lanMode: false` e sem adquirir cookie em `GET /` — ocultando `ASB-2026-02` no servidor Rust real com `ASBUILDO_ALLOW_LAN=1`!
     - `fakeSchemaDb` (`test/mongo-schema.test.js`) e `MockMongoServer` (`asbuildo-server/tests/mongo_topologies.rs`) não avaliam `$jsonSchema` nos comandos `insert`/`update`, ocultando violações reais de schema (`ASB-2026-13`, `designMm: 1000.25`).
     - `scripts/coverage-gate.mjs:223` mede `c8` apenas em `js/domain/**` (`101` arquivos), deixando `0%` de cobertura instrumentada de linhas/branches sobre `js/app/**` (`38` arquivos, `22.067` LOC — onde residiam `ASB-2026-01` parte UI, `ASB-2026-05` e `ASB-2026-07`) e `js/ui/**` (`36` arquivos, `15.420` LOC — onde residia `ASB-2026-08`).
     - `scripts/pack-audit-bundle.mjs:46-91` (`--profile security`) inclui apenas 10 arquivos JS/docs, omitindo 100% do servidor Rust de produção (`asbuildo-server/src/security.rs`, `routes/*.rs`) e da bridge nativa (`src-tauri/`, Kotlin).
- **Evidência técnica:** Grafo estático de imports (`analyze_graph.py`), execução de `npm run coverage` e inspeção direta dos testes citados.
- **Causa raiz:** Crescimento rápido do domínio (de ~80 para 101 módulos) com re-exports cruzados, concessão permissiva de `browserGlobals` no ESLint e testes de integração baseados em mocks leves de armazenamento.
- **Condições necessárias para ocorrência:** Refatorações futuras que introduzam avaliação top-level em qualquer um dos 17 módulos cíclicos (`ReferenceError: Cannot access ... before initialization` — TDZ) ou regressões em `js/app/` e `asbuildo-server`.
- **Procedimento seguro de reprodução:** Executar algoritmo de Tarjan sobre os imports estáticos de `js/domain/*.js` (retorna os 3 SCCs de tamanhos 12, 3 e 2) e verificar `eslint.config.js:121-128`.
- **Impacto funcional:** Fragilidade a erros de TDZ em evolução futura e falsa sensação de segurança nos gates automatizados.
- **Impacto sobre segurança e integridade dos dados:** Indireto (permitiu que `ASB-2026-01`, `02`, `05`, `07`, `08` passassem pelos gates atuais sem falha).
- **Probabilidade ou exposição estimada:** **Certa** como dívida estrutural contínua.
- **Recomendação de correção:** (1) Extrair tipos/constantes folhas para quebrar os 3 SCCs em `js/domain/` e adicionar teste automatizado de aciclicidade (`0` ciclos em `js/domain/`) no `npm run probe`; (2) mover os efeitos colaterais de DOM/WebAudio/WakeLock de `js/domain/fieldPrefs.js` para `js/app/adapters/fieldEffectsAdapter.js` e remover `browserGlobals` de `js/domain/**/*.js` no `eslint.config.js`; (3) remover ou integrar formalmente `js/ui/photoAnnotator.js`; (4) estender `c8` para reportar cobertura de `js/app/**` e `js/ui/**`, adicionar testes Rust `http_contracts` com `allow_lan: true` + `asbuildo_ai_session`, e incluir `asbuildo-server/src/**` e `src-tauri/**` em `pack-audit-bundle.mjs --profile security`.
- **Componentes potencialmente afetados pela correção:** `js/domain/**`, `js/app/adapters/`, `eslint.config.js`, `scripts/probe.mjs`, `scripts/coverage-gate.mjs`, `scripts/pack-audit-bundle.mjs`, `asbuildo-server/tests/http_contracts.rs`.
- **Estratégia de validação pós-correção:** Gate de grafo acíclico no `npm run probe`, `npm run lint` sem `browserGlobals` em `js/domain/` e novos contratos HTTP Rust falhando antes das correções e passando depois.
- **Referência técnica aplicável:** `docs/adr/0001-vanilla-es-modules-layered-domain-ui-app.md`.

---

### `ASB-2026-26` — Fallback `app_local_data_dir()` em `asbuildo_export_file`, ausência de imposição Rust de CSP em `asbuildo_open_report_window`, frame `ReceiveTimeDp < 13B` em `ble_engine.rs` e drift `readSingleMeasure` vs `waitForMeasure`

- **Identificador único:** `ASB-2026-26`
- **Título:** Endurecimento da camada nativa Tauri/BLE: isolamento de diretório no fallback de `asbuildo_export_file`, garantia Rust de CSP em `asbuildo_open_report_window`, rejeição estrita de `ReceiveTimeDp` truncado (`< 13` bytes) e alinhamento de `waitForMeasure` no adaptador BLE desktop
- **Categoria:** Segurança & Confiabilidade de Clientes Nativos (Tauri / BLE)
- **Severidade:** **P3 — Baixo** *(recalibrado na Fase VI porque no Windows `asbuildo_export_file` usa `SaveFileDialog` nativo e no Android `saveToDownloads` usa MediaStore, restringindo o fallback a builds Linux/macOS)*
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `src-tauri/src/lib.rs` — `asbuildo_export_file` (`382–412`), `asbuildo_open_report_window` (`415–437`)
  - `src-tauri/src/ble_engine.rs` — `ReceiveTimeDp` (`547–553`)
  - `js/app/adapters/tauriNativeBridge.js` — `createTauriNativeLaserAdapter` (`951–987`)
- **Comportamento esperado:** (1) Em plataformas sem diálogo nativo, `asbuildo_export_file` deve gravar apenas em subdiretório dedicado `exports/` (nunca na raiz de `app_local_data_dir()` onde reside `native-store/` ou dotfiles do usuário) e rejeitar nomes iniciados por `.`; (2) `asbuildo_open_report_window` deve validar/injetar `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; ...">` no próprio comando Rust antes de chamar `window.eval` em `about:blank`; (3) `ble_engine.rs` deve descartar frames `ReceiveTimeDp` (`0x8003`) truncados (`< 13` bytes) em vez de tentar decodificá-los como DPs sem cabeçalho de timestamp; (4) `createTauriNativeLaserAdapter` deve expor a assinatura `waitForMeasure` esperada pelos consumidores de laser e cancelar o timer de 25s imediatamente se a conexão BLE cair.
- **Comportamento observado:**
  1. `asbuildo_export_file` (`src-tauri/src/lib.rs:395`, ativo em `#[cfg(not(target_os = "windows"))]`) faz fallback para `app_local_data_dir()` sem subpasta `exports/` e aceita `safe_name` iniciado por `.` (embora `sanitize_export_file_name` bloqueie separadores `/` e `\`).
  2. `asbuildo_open_report_window` (`src-tauri/src/lib.rs:415-437`) cria uma `WebviewWindow` com JavaScript habilitado em `about:blank` e injeta qualquer string `html` recebida via IPC (`document.write`), dependendo exclusivamente de o chamador JS ter incluído a meta-tag CSP.
  3. Em `src-tauri/src/ble_engine.rs:547-553`, quando um pacote `0x8003` (`ReceiveTimeDp`) possui menos de 13 bytes, o ramo `else` executa `parse_datapoints(&frame.data)` diretamente sobre os bytes brutos do timestamp truncado, podendo interpretar bytes de relógio como IDs de datapoint espúrios.
  4. Em `js/app/adapters/tauriNativeBridge.js:972`, `createTauriNativeLaserAdapter` define `readSingleMeasure()` em vez de `waitForMeasure()` (método usado pela interface de adaptador laser Web Bluetooth) e mantém `setTimeout` de 25s pendente sem escutar evento de desconexão BLE.
- **Evidência técnica:** Inspeção estática direta de `src-tauri/src/lib.rs:382-437`, `src-tauri/src/ble_engine.rs:547-553` e `js/app/adapters/tauriNativeBridge.js:951-987`.
- **Causa raiz:** Caminhos alternativos multiplataforma (Linux/macOS/desktop BLE) menos exercitados em produção do que os fluxos principais Windows `.exe` + Android `.apk`.
- **Condições necessárias para ocorrência:** Compilação Tauri em Linux/macOS, chamada direta ao IPC `asbuildo_open_report_window`, ruído/truncamento em frame BLE `0x8003` ou uso do adaptador laser Tauri desktop por consumidor de `waitForMeasure`.
- **Procedimento seguro de reprodução:** Inspecionar `ble_engine.rs:547-553` com payload `0x8003` de 6 bytes cujo byte 0 coincida com DP ID `105` (`0x69`) e tipo `Value`.
- **Impacto funcional:** Risco de leitura espúria em pacote BLE corrompido `0x8003` e incompatibilidade de método `waitForMeasure` no adaptador desktop.
- **Impacto sobre segurança e integridade dos dados:** Baixo (defesa em profundidade da sandbox Tauri).
- **Probabilidade ou exposição estimada:** **Baixa**.
- **Recomendação de correção:** (1) Usar `.join("exports")` e rejeitar nomes iniciados por `.` em `asbuildo_export_file`; (2) exigir/injetar CSP restritiva `default-src 'none'; img-src data:; style-src 'unsafe-inline'` no Rust dentro de `asbuildo_open_report_window`; (3) ignorar com log de aviso qualquer frame `0x8003` com `frame.data.len() < 13` em `ble_engine.rs`; (4) expor `waitForMeasure` (mantendo alias `readSingleMeasure`) com cancelamento imediato em evento `disconnected` em `tauriNativeBridge.js`.
- **Componentes potencialmente afetados pela correção:** `src-tauri/src/lib.rs`, `src-tauri/src/ble_engine.rs`, `js/app/adapters/tauriNativeBridge.js`.
- **Estratégia de validação pós-correção:** Teste unitário Rust em `src-tauri/src/ble_engine.rs` para frame `0x8003` `< 13` bytes (`0` datapoints emitidos) e teste unitário para `sanitize_export_file_name(".bashrc")` e `createTauriNativeLaserAdapter().waitForMeasure`.
- **Referência técnica aplicável:** Tauri v2 Security Best Practices (IPC Trust Boundary).

---

### `ASB-2026-27` — Desatualização pontual em `docs/MODELO-DADOS-MONGODB.md` (3 índices omitidos), `docs/D-S5-SYNC-LAN.md` (5 vs 9 coleções), `docs/architecture.md` (rota `/ack` inexistente) e `docs/audit/2026-12-04.md` (ciclos ESM)

- **Identificador único:** `ASB-2026-27`
- **Título:** Divergências documentais pontuais entre especificações em `docs/` e a implementação real v2.2.6 (índices e contagem de coleções MongoDB, rota `/ack` de jobs de foto e rótulos residuais de versão/módulos)
- **Categoria:** Documentação Técnica & Rastreabilidade Arquitetural
- **Severidade:** **P4 — Oportunidade de melhoria**
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `docs/MODELO-DADOS-MONGODB.md` (`3`, `11–21`, seção Índices)
  - `docs/D-S5-SYNC-LAN.md` (`78`)
  - `docs/architecture.md` (`1`, `93–94`, `146`)
  - `nota_tecnica_deploy_vps.md` (`83`, `103`, `146`, `152`)
- **Comportamento esperado:** A documentação arquitetural e operacional deve refletir com exatidão as 9 coleções e todos os índices criados por `ensure_mongo_setup`, as rotas HTTP efetivamente implementadas e os contadores atuais de versão/módulos.
- **Comportamento observado:**
  1. `docs/MODELO-DADOS-MONGODB.md` omite 3 índices reais criados no código (`projects_room_sessionId` em `projects`, `snapshots_active_saved` `{ sessionId: 1, purgedAt: 1, savedAt: -1 }` em `snapshots` e o índice TTL `guard_updatedAt_ttl` em `sessionMutationGuards`) e mantém cabeçalho `"Versão do modelo: 2.2.0"`.
  2. `docs/D-S5-SYNC-LAN.md:78` afirma que o adaptador MongoDB usa *"5 coleções"*, quando o DDL v7 real opera sobre **9 coleções**.
  3. `docs/architecture.md:93-94` documenta no diagrama de sequência a rota `POST /api/ai/measurement-photo-jobs/:jobId/ack`, que não foi implementada no backend (`ASB-2026-12`), além de citar `"v2.2.0"` no título e `"35 views puras"` (são `36` módulos em `js/ui/`).
  4. `nota_tecnica_deploy_vps.md` (artefato histórico de operação) referencia `v2.2.0` em exemplos de manifesto (aceitável como nota histórica conforme `AGENTS.md` §5.1, bastando nota de contexto).
- **Evidência técnica:** Cruzamento direto entre `asbuildo-server/src/mongo_docs.rs:1209-1280` e os documentos listados em `00_PROJECT_DISCOVERY.md` (§3).
- **Causa raiz:** Evolução do schema MongoDB (DDL v5 → v7 com `sessionTombstones`, `sessionMutationGuards`, `measurementPhotoJobs` e `mediaChunks`) sem atualização sincronizada de todas as tabelas secundárias em `docs/`.
- **Condições necessárias para ocorrência:** Consulta da documentação por operadores de banco ou novos engenheiros.
- **Procedimento seguro de reprodução:** Comparar a lista de índices de `mongo_docs.rs:1209-1280` com `docs/MODELO-DADOS-MONGODB.md`.
- **Impacto funcional:** Nenhum impacto em tempo de execução; risco apenas de confusão operacional em manutenção de banco/API.
- **Impacto sobre segurança e integridade dos dados:** Nenhum.
- **Probabilidade ou exposição estimada:** **Baixa**.
- **Recomendação de correção:** Atualizar a tabela de índices e versão DDL v7 em `docs/MODELO-DADOS-MONGODB.md`, corrigir `5 -> 9 coleções` em `docs/D-S5-SYNC-LAN.md` e alinhar `docs/architecture.md` após decidir pela implementação da rota `/ack` (`ASB-2026-12`), preservando notas técnicas históricas conforme `AGENTS.md`.
- **Componentes potencialmente afetados pela correção:** `docs/MODELO-DADOS-MONGODB.md`, `docs/D-S5-SYNC-LAN.md`, `docs/architecture.md`.
- **Estratégia de validação pós-correção:** Executar `npm run check:fast` e revisão cruzada com `mongo_docs.rs`.
- **Referência técnica aplicável:** `asbuildo-server/src/mongo_docs.rs`, `AGENTS.md` (§5.1).

---

### `ASB-2026-28` — Sanitização defensiva de `entry.name`/ZIP32 em `buildSurveyZip`, propagação de erro `unlink(journalPath)` em `sync-store.mjs`, convergência dos dois `Cargo.lock` (24 crates com drift), pinagem de `tools/tuya-recon/requirements.txt`, rotação de `session_token` e índice redundante `snapshots_savedAt`

- **Identificador único:** `ASB-2026-28`
- **Título:** Oportunidades de higiene técnica e manutenibilidade: guarda de caminhos/ZIP32 em `buildSurveyZip`, propagação de `unlink(journalPath)` em `scripts/sync-store.mjs`, alinhamento entre os dois `Cargo.lock`, pinagem de `tools/tuya-recon/requirements.txt`, rotação de `session_token`, índice redundante `snapshots_savedAt` e limpeza de `tools/tuya-recon/` local
- **Categoria:** Manutenibilidade, Higiene de Código & Operação
- **Severidade:** **P4 — Oportunidade de melhoria**
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `js/domain/surveyZip.js` (`48–83`)
  - `scripts/sync-store.mjs` (`475`, `515`)
  - `Cargo.lock` e `src-tauri/Cargo.lock`
  - `tools/tuya-recon/requirements.txt` (`1–4`) e `.dockerignore`
  - `asbuildo-server/src/routes/mod.rs` (`44`, `91–94`)
  - `asbuildo-server/src/mongo_docs.rs` (`1244–1251`)
- **Comportamento esperado:** Utilitários públicos de domínio, stores auxiliares de desenvolvimento, lockfiles Cargo e índices de banco devem manter guardas defensivas explícitas, versões pinadas e zero redundância de escrita.
- **Comportamento observado:**
  1. `buildSurveyZip(entries)` (`js/domain/surveyZip.js:48-83`, função exportada pública) não valida `..`/barras iniciais em `entry.name` (embora o chamador atual `buildSurveyZipEntries` sanitize nomes via `safeStem`) nem rejeita entradas `> 4 GiB` / `> 65535` arquivos (limites ZIP32, truncando via `>>> 0`).
  2. `scripts/sync-store.mjs:475, 515` (store Node de dev) engole falha de `fs.unlink(journalPath)` (`.catch(() => {})`), diferentemente do store Rust de produção (`asbuildo-server/src/disk_store.rs:681` que propaga o erro `?` para evitar replay espúrio no próximo boot).
  3. Os dois workspaces Cargo independentes (`Cargo.lock` com `298` crates e `src-tauri/Cargo.lock` com `540` crates) possuem **24 crates em comum com versões divergentes** (ex.: `serde_json 1.0.149` vs `1.0.145`, `tokio 1.51.1` vs `1.48.0`, e coexistência de `reqwest 0.12.28` e `0.13.5` em `src-tauri/Cargo.lock`).
  4. `tools/tuya-recon/requirements.txt` usa faixas abertas (`>=`) sem hashes/versões exatas, e a worktree local de desenvolvimento contém arquivos untracked sensíveis (`tools/tuya-recon/.env`, `tinytuya.json`, `ty_*.txt`, `ty_*.csv`) — protegidos por `.gitignore`, mas não listados explicitamente em `.dockerignore` para builds Docker locais.
  5. `state.session_token` (`asbuildo-server/src/routes/mod.rs:44`) é válido por todo o tempo de vida do processo sem rotação periódica (mesmo quando o cookie tem `Max-Age=86400`).
  6. Em `mongo_docs.rs:1244-1251`, o índice `snapshots_savedAt` (`{ sessionId: 1, savedAt: -1 }`) compartilha prefixo e pode ser avaliado frente a `snapshots_active_saved` (`{ sessionId: 1, purgedAt: 1, savedAt: -1 }`), já que todas as queries operacionais filtram `purgedAt: null`.
- **Evidência técnica:** Análise automatizada de lockfiles (`analyze_deps.py`) e inspeção direta dos módulos listados.
- **Causa raiz:** Separação intencional dos workspaces Cargo (servidor Linux musl vs cliente desktop/mobile Tauri) e utilitários auxiliares escritos para uso interno controlado.
- **Condições necessárias para ocorrência:** Reuso futuro de `buildSurveyZip` com nomes externos, falha de permissão em `unlink` no dev-server Windows ou `docker build .` local na máquina de desenvolvimento com `tools/tuya-recon/` populado.
- **Procedimento seguro de reprodução:** Comparar versões de pacotes comuns entre `Cargo.lock` e `src-tauri/Cargo.lock` (24 divergências) e verificar `.dockerignore`.
- **Impacto funcional:** Custo incremental de compilação/tamanho binário em `src-tauri` (duas versões major de `reqwest`) e risco de envio acidental de `tools/tuya-recon/.env` ao daemon Docker local se `docker build` for executado manualmente.
- **Impacto sobre segurança e integridade dos dados:** Muito baixo (oportunidades preventivas de higiene).
- **Probabilidade ou exposição estimada:** **Baixa**.
- **Recomendação de correção:** (1) Adicionar `tools/tuya-recon/.env`, `tools/tuya-recon/tinytuya.json` e `tools/tuya-recon/ty_*` ao `.dockerignore` imediatamente; (2) sanitizar `entry.name` e validar limites ZIP32 em `buildSurveyZip`; (3) propagar erro de `unlink(journalPath)` em `scripts/sync-store.mjs`; (4) rotacionar `session_token` com janela de graça de 24h (atual + anterior); (5) pinar versões exatas em `tools/tuya-recon/requirements.txt` e alinhar versões compatíveis nos dois `Cargo.lock`; (6) avaliar remoção de `snapshots_savedAt` após confirmar que nenhuma query omite `purgedAt`.
- **Componentes potencialmente afetados pela correção:** `.dockerignore`, `js/domain/surveyZip.js`, `scripts/sync-store.mjs`, `asbuildo-server/src/routes/mod.rs`, `tools/tuya-recon/requirements.txt`, `src-tauri/Cargo.toml`, `asbuildo-server/src/mongo_docs.rs`.
- **Estratégia de validação pós-correção:** Testes unitários em `surveyZip.test.js`, verificação de contexto `docker build` sem segredos locais e `cargo test` em ambos os workspaces.
- **Referência técnica aplicável:** PKWARE APPNOTE.TXT (ZIP32 Format Specification), Docker Build Security Best Practices.
