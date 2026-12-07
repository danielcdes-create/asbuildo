# 05 — Auditoria Adversarial de Jornadas Críticas e Revisão Cética Independente

- **Projeto:** Asbuildo (`v2.2.6`, commit `271c35199fc00ffd93f09591467ed7f24d76104d`)
- **Data da Avaliação:** `2026-12-07`

Este documento consolida duas etapas obrigatórias da metodologia:
1. **Fase IV — Análise Adversarial Sistemática das 5 Jornadas Críticas**, respondendo explicitamente às **5 perguntas obrigatórias** para cada fluxo;
2. **Fase VI — Revisão Adversarial Independente (2ª Rodada Cética)** conduzida por dois revisores independentes segregados por domínio (*Independent Security & Backend Skeptic* e *Independent Domain, Sync & QA Skeptic*), documentando **hipóteses formalmente refutadas**, **recalibrações de severidade**, **eliminação de duplicidades** e **cadeias compostas de falha**.

---

## Parte I — Análise Adversarial das 5 Jornadas Críticas (Fase IV)

### Jornada Crítica 1 — Aprovação Técnica de Fabricação, Congelamento (`frozen`) e Exportação (PDF / DXF / TXT / Lista de Corte)

1. **Quais premissas precisam ser verdadeiras para que funcione?**
   - Que toda mutação geométrica, paramétrica (`settings.clearanceMm`, `materialThicknessMm`), cadastral (`datum`, `workCondition`), de zonas (`planningZones`) ou de projeto irmão invalide imediatamente o selo `frozen` / `fabricationApproval` ou seja bloqueada na UI e no domínio;
   - Que todos os exportadores (`exportTechnicalPdf`, `exportHumanReport`, `exportForFurnitureDesign`, `exportDxfR12`, `buildCutList`) consultem um único predicado canônico de validade da aprovação e respeitem a codificação de caracteres do formato alvo.
2. **O que acontece quando cada premissa falha?**
   - Alterar `clearanceMm` na etapa Revisão (`setSessionSettings`), editar medidas/etapas direto na UI, alterar `datum`/`workCondition` com outro projeto focado (`POC-DOM-02`) ou mesclar abas (`SPLIT-BRAIN MERGE`) altera as dimensões reais de corte mantendo `documentStatus === 'frozen'`.
   - O PDF e o JSON continuam estampando **`APROVADA PARA FABRICAÇÃO`**, enquanto o relatório humano `.txt` revoga o selo para a mesma sessão (`ASB-2026-01`), o cálculo de corpo rígido subestima a perda por desaprumo (`ASB-2026-04`), as fotos cotadas `"seguro"` estampam `MIN` em vez de `MAX` para obstáculos (`ASB-2026-16`) e o `.dxf` corrompe `Δ=` e acentos sob `ANSI_1252` (`ASB-2026-18`).
3. **O sistema previne, detecta ou ignora a falha?**
   - **Detecta parcialmente em apenas um consumidor** (`evaluateFabricationReadiness` detecta `review_changed_since_approval` no `.txt`), mas **ignora** em `setSessionSettings`, na sincronização cross-project, na UI de captura e no cabeçalho do PDF/JSON (`evaluatePublicationReadiness`).
4. **Existe risco de perda, corrupção, duplicidade ou exposição indevida?**
   - **Sim — corrupção de integridade física de fabricação (`P0`):** emissão de ordem de produção assinada com medidas de corte divergentes das aprovadas pelo engenheiro responsável.
5. **O sistema se recupera sozinho ou exige intervenção manual?**
   - **Exige intervenção manual:** o usuário precisa reabrir explicitamente o fluxo de revisão, forçar nova edição reconhecida por `invalidateFrozenDocument` ou emitir nova revisão documental manualmente.

---

### Jornada Crítica 2 — Sincronização Offline-First Multi-Dispositivo com OCC (`409 VERSION_CONFLICT`) e Mídia Separada

1. **Quais premissas precisam ser verdadeiras para que funcione?**
   - Que na resolução automática de `409 VERSION_CONFLICT` o cliente busque a sessão remota completa (ou preserve anexos locais ao avançar `baseRevision`), reconcilie todas as coleções em 3 vias contra `base`, propague exclusões de medidas com foto e mantenha paridade determinística de hidratação entre JS e Rust.
2. **O que acontece quando cada premissa falha?**
   - O auto-sync busca a sessão remota com `includePhoto: false`, mescla com `remote.measures[*].attachments` vazio, avança `acceptSyncBase` para a revisão remota e envia `PUT` sem anexos (`ASB-2026-05`);
   - Se uma medida com foto foi excluída localmente, `merge_preserved_session_media` no servidor a **ressuscita inteira** com seu `asBuiltMm` antigo (`ASB-2026-06`);
   - Edições locais em `ceilingPanels`, paredes concorrentes de `proSequence` e `docRevisionState` são sobrescritas (`ASB-2026-15`), `clarifiedPhotos` perde `generation`/`resultHash` no MongoDB (`ASB-2026-13`), e se a soma de `widePhotos` > 5 a sincronização trava exibindo falso erro de rede Tailscale (`ASB-2026-15`).
3. **O sistema previne, detecta ou ignora a falha?**
   - **Ignora silenciosamente** nas perdas de `attachments`, `ceilingPanels` e ressurreição de medidas; **falha com diagnóstico falso** no limite de 5 fotos; e **quebra o gate `--audit-mongo` (`EXIT=1`)** após auto-sync normal (`ASB-2026-14`).
4. **Existe risco de perda, corrupção, duplicidade ou exposição indevida?**
   - **Sim (`P1`/`P2`):** perda de evidências fotográficas de medidas, ressurreição de geometria excluída e retenção eterna de ativos `measurementOriginal`/`measurementImagine` excluídos no MongoDB Atlas.
5. **O sistema se recupera sozinho ou exige intervenção manual?**
   - **Não se recupera sozinho:** uma vez avançado `acceptSyncBase` ou travado o limite de 5 fotos, a recuperação exige restauração manual de snapshot (`/api/sync/sessions/:id/snapshots`) ou intervenção direta.

---

### Jornada Crítica 3 — Fila Assíncrona de Fotos IA (`MeasurementPhotoJobs` / Grok Imagine) sob Container `192 MiB`

1. **Quais premissas precisam ser verdadeiras para que funcione?**
   - Que o pico de memória combinada dos workers de IA + downloads de ativos + runtime Tokio/Mongo caiba com folga dentro de `mem_limit: 192m` (`docker-compose.yml:11`), que o servidor imponha cotas de armazenamento temporário e que o status do job reflita fielmente a conclusão no MongoDB.
2. **O que acontece quando cada premissa falha?**
   - Um único worker processando imagem de `16 MiB` com retorno `b64_json` da xAI aloca simultaneamente `~193,3 MiB` em cópias Base64/UTF-8/DOM JSON (`ASB-2026-03`), acionando o Linux OOM-Killer e derrubando todo o processo `asbuildo-server` (interrompendo sync e UI para todos os usuários);
   - Se o `write_job_record` local em disco falhar após o asset já ter sido commitado no MongoDB, o job é rebaixado para `"outcome_unknown"` e os arquivos `.result` vazam em disco após `sweep_expired_batch` (`ASB-2026-12`).
3. **O sistema previne, detecta ou ignora a falha?**
   - **Previne parcialmente** a concorrência (`MAX_CONCURRENT_JOBS = 2` e `MAX_PENDING_JOBS = 16`), mas **subdimensiona severamente** o multiplicador de memória por job (~12× o tamanho do payload) frente ao `mem_limit: 192m` e não limita `res.text()` em `XaiClient::post_json`.
4. **Existe risco de perda, corrupção, duplicidade ou exposição indevida?**
   - **Sim (`P1` disponibilidade / `P2` integridade de fila):** queda abrupta do processo (OOM) durante transações em voo, vazamento de arquivos `.result` em disco e ressurreição de sessão recém-expurgada se um job em voo terminar após `DELETE ?purge=1` (`ASB-2026-12`).
5. **O sistema se recupera sozinho ou exige intervenção manual?**
   - O container reinicia via `restart: unless-stopped`, recuperando jobs em voo para `"outcome_unknown"`, mas os arquivos `.result` órfãos permanecem no volume até limpeza manual e uma nova submissão de foto grande repetirá o OOM-Kill.

---

### Jornada Crítica 4 — Apagamento de Emergência / Privacidade (`wipeAllLocalData` Web, Android e Windows Tauri)

1. **Quais premissas precisam ser verdadeiras para que funcione?**
   - Que o comando de apagamento total cancele ou invalide por época (`wipeGeneration`) todas as operações assíncronas em voo no JS e no `NativeLocalStore` Rust antes e depois da limpeza do disco/IndexedDB/WebStorage.
2. **O que acontece quando cada premissa falha?**
   - No Tauri (`NativeLocalStore`), `wipe_all` não incrementa geração nem bloqueia `put_media`/`put_sync_base` já em voo na thread pool bloqueante (`ASB-2026-07`);
   - No JS, `prepareLegacyMedia` regrava fotos no IndexedDB antes de checar `isWiped()`, `persistRemoteTombstones` roda fora da fila serial e o `beforeunload` ao final de `window.location.reload()` dispara `flushPersistence()` síncrono no `localStorage`.
3. **O sistema previne, detecta ou ignora a falha?**
   - **Tenta prevenir parcialmente** via flag `wiped = true` no adaptador IndexedDB, mas **ignora** as corridas em `NativeLocalStore`, `prepareLegacyMedia`, `persistRemoteTombstones` e `flushPersistence`.
4. **Existe risco de perda, corrupção, duplicidade ou exposição indevida?**
   - **Sim (`P1` privacidade):** retenção forense involuntária de fotos de ambientes privados de clientes, nomes de projetos/tombstones e bases de sincronização no dispositivo após confirmação de apagamento total.
5. **O sistema se recupera sozinho ou exige intervenção manual?**
   - **Exige intervenção manual** (novo wipe com aplicação ociosa ou desinstalação/limpeza de dados do SO).

---

### Jornada Crítica 5 — Pareamento BLE Nativo (Trena Tuya D9), Reconfiguração de Servidor e Atualização OTA (`.apk` / `.exe`)

1. **Quais premissas precisam ser verdadeiras para que funcione?**
   - Que o token `ASBUILDO_SYNC_TOKEN` só seja transmitido a um novo `serverUrl` após validação do contrato `/api/health`; que o canal BLE mantenha nível de segurança monotônico durante toda a sessão conectada e fixe o MAC apenas após handshake autenticado; e que o binário OTA baixado seja autenticado criptograficamente por chave assimétrica independente do servidor HTTP.
2. **O que acontece quando cada premissa falha?**
   - Editar `serverUrl` na UI nativa envia `Authorization: Bearer <token>` na 1ª requisição antes de validar `/api/health` (`ASB-2026-09`);
   - Um periférico BLE malicioso ou vizinho no mesmo andar com RSSI mais forte sequestra a seleção automática, sobrescreve o `bleDeviceId` salvo no Android antes do pareamento e pode rebaixar `security_flag` de `0x05` para `0x04` injetando medidas falsas (`ASB-2026-11`);
   - No Windows, `asbuildo_self_update_windows` executa `cmd.exe /C move` sobre um `.exe` validado apenas por SHA-256 vindo do mesmo endpoint HTTP, sem verificar Authenticode/Ed25519 (`ASB-2026-10`, em contraste direto com o pinning X.509 do Android).
3. **O sistema previne, detecta ou ignora a falha?**
   - **Previne exemplarmente no OTA Android** (`AsbuildoAndroidBridge.kt` verifica certificado X.509 do APK contra o app instalado), mas **ignora** a assinatura assimétrica no OTA Windows, a pré-validação sem credencial na troca de `serverUrl` e a regressão `0x05 -> 0x04` pós-pair no BLE.
4. **Existe risco de perda, corrupção, duplicidade ou exposição indevida?**
   - **Sim (`P2` segurança):** vazamento de bearer token em erro/engenharia social de URL, injeção de medidas BLE via rádio próximo e execução de binário não assinado em caso de comprometimento da VPS/token no Windows.
5. **O sistema se recupera sozinho ou exige intervenção manual?**
   - **Exige intervenção manual** (rotação de `ASBUILDO_SYNC_TOKEN` na VPS, limpeza manual de `bleDeviceId` se o pareamento vizinho falhar repetidamente).

---

## Parte II — Revisão Adversarial Independente (Fase VI — 2ª Rodada Cética)

Dois subagentes independentes de revisão cética auditaram todos os achados candidatos contra o código-fonte real, buscando falsos positivos, mitigações existentes não percebidas na 1ª rodada, duplicidades de causa raiz e severidades infladas ou subestimadas.

### 1. Hipóteses Formalmente Refutadas (`5` Hipóteses Descartadas por Evidência)

| ID | Hipótese Levantada na Fase III/IV | Método de Verificação Cética | Veredito e Evidência Conclusiva da Refutação |
| :--- | :--- | :--- | :--- |
| `REF-01` | **Rejeição de 38,4% dos décimos de milímetro IEEE-754 (`0.3`, `2450.1`, `2450.7`) pelo `$jsonSchema` `multipleOf: 0.1` do MongoDB Atlas (`MongoServerError 121`)** | Teste experimental somente-leitura (`$documents` → `$match: VALIDATORS.sessions`) executado diretamente no motor real do MongoDB Atlas (`adversarial_pocs_2.mjs`) | **REFUTADO.** `2450.7`, `0.3` e `1000.1` foram **`ACCEPTED`** pelo Atlas, enquanto os controles negativos `1002.37` e `designMm: 1000.25` foram **`REJECTED_121`**. O avaliador `$jsonSchema` do MongoDB moderno normaliza `NumberDouble` pela representação decimal curta antes da divisão `multipleOf`. (Apenas o caso real `designMm: 1000.25` do `normalizeDesignMm` foi mantido em `ASB-2026-23`.) |
| `REF-02` | **Timing attack na comparação de `ASBUILDO_SYNC_TOKEN` / `session_token` ou despejo de buckets ativos do `RateLimiter` via rotação de cookies** | Inspeção linha a linha de `asbuildo-server/src/security.rs:344-412, 490-524` | **REFUTADO.** `constant_time_eq_str` calcula `Sha256::digest` de ambas as entradas antes do loop XOR bitwise de 32 bytes fixos, acumulando `a.len() ^ b.len()` sem early-return. No `RateLimiter`, `map.retain` remove exclusivamente janelas já expiradas (`>= 60s`) e falha fechado (`false` → `429`) ao atingir `2048` entradas ativas. |
| `REF-03` | **SSRF via redirecionamento HTTP cross-origin ou vazamento de Bearer token em texto claro HTTP no `NativeHttpBridge` Tauri** | Inspeção de `src-tauri/src/http_bridge.rs:96-123` e `src-tauri/src/local_store.rs:35-116` | **REFUTADO.** `validate_server_url` exige `https://` estrito para qualquer host fora de loopback (`127.0.0.1`/`localhost`/`[::1]`), e `reqwest::redirect::Policy::custom` bloqueia imediatamente qualquer redirect que altere `(scheme, host, port)`. |
| `REF-04` | **Instalação de APK adulterado sem verificação de assinatura ou escrita arbitrária de arquivos via `@JavascriptInterface` no Android** | Inspeção de `AsbuildoAndroidBridge.kt:684-797, 875-895` | **REFUTADO.** Todos os métodos `@JavascriptInterface` validam `isTrustedWebViewOrigin` na UI thread (`https://tauri.localhost` / `http://tauri.localhost`), `saveToDownloads` usa `MediaStore` com sanitização de nome, e `downloadAndInstallApk` recalcula SHA-256 do arquivo baixado e valida o certificado X.509 de assinatura do APK contra o certificado do app instalado e `expectedSignerSha256`. |
| `REF-05` | **Vazamento não-intencional pelo mount `./tools/tuya-recon:/app/tools/tuya-recon:ro` no `docker-compose.yml:21`, injeção de seção DXF via `\n` e Stored XSS no Relatório HTML Ilustrado (`export.js`)** | Inspeção de `asbuildo-server/src/routes/mod.rs:384-420` e `js/domain/export.js:2093, 2736-3065` | **REFUTADO.** (a) O bind-mount `:ro` é o mecanismo intencional de provisionamento para `/api/sync/tuya-ble-credentials`, que desabilita `SyncAuthMode::Session` exigindo Bearer/Tailscale real e loopback; (b) `dxfText` remove `[\r\n\t\x00-\x1f]`, impedindo injeção de códigos de grupo DXF; (c) `buildIllustratedReportHtml` escapa todas as interpolações com `esc()`, valida magic bytes de imagens em `isSafeImageDataUrl` (bloqueando `image/svg+xml`) e embute `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; ...">`. |

---

### 2. Recalibrações Céticas de Severidade e Deduplicações Aplicadas

Para garantir que nenhuma prioridade do relatório estivesse inflada ou duplicada, a revisão adversarial aplicou **6 recalibrações formais**:

1. **`ASB-2026-08` (`renderWallPlumbPanelDom` HTML Injection): recalibrado de `P1` para `P2`.**
   - *Justificativa:* Embora a interpolação sem `escapeHtml` de `activeSurveyProject(session).name` em `.plumb-title` seja real e reproduzível, `index.html:6-9` e `security.rs` impõem `Content-Security-Policy: script-src 'self'` sem `'unsafe-inline'`. Portanto, `onerror=` inline não executa JavaScript arbitrário (não há RCE/roubo de token via XSS direto), restando **Stored HTML/CSS UI Spoofing e DOM Clobbering** (`P2`).
2. **`ASB-2026-16` (Divergência `entry.safeMm` Rust `MAX` vs JS `MIN`): recalibrado de `P1` para `P2`.**
   - *Justificativa:* Verificou-se que os relatórios principais de fabricação (`exportHumanReport`, `exportTechnicalPdf`, `exportForFurnitureDesign`, `exportMeasuresCsv` e `validationEngine.js`) chamam `effectiveSafeMm(id, entry)` em vez de ler `entry.safeMm` bruto. O impacto funcional real ocorre especificamente em **`js/domain/photoDimensions.js:77`** (cotas estampadas sobre fotos com `valueKind === 'safe'`), **`js/app/shell/guideHandlers.js:1018`** e no ping-pong perpétuo de sincronização Rust ↔ JS (`P2`).
3. **`ASB-2026-22` (Parser EXIF fail-open em imagens truncadas / UltraHDR e `RateLimiter` compartilhado): recalibrado de `P2` para `P3`.**
   - *Justificativa:* Na captura padrão pela UI (`js/app/shell/photoGalleries.js:756`), as fotos passam por re-encoding `<canvas>` (`preparePhotoDataUrl`) que destrói todos os segmentos EXIF/UltraHDR; o caminho *fail-open* de `stripImageMetadataFromDataUrl` só é alcançado via importação de arquivo `.json` (`photo.js:466`) ou chamada direta à API HTTP (`P3`).
4. **`ASB-2026-23` (`normalizeDesignMm` `1e-3` -> `1000.25`): recalibrado de `P1` para `P3`.**
   - *Justificativa:* Na digitação normal na UI (`parseUserLinear`) o valor já é quantizado em `0,1 mm`, e no servidor Rust de produção (`asbuildo-core/src/session.rs:1009`) `round_tenth_mm` corrige `1000.25 -> 1000.3` antes de gravar no MongoDB. O erro `MongoServerError 121` ocorre apenas quando uma sessão JSON importada com centésimos de mm em `designMm` é sincronizada através do store Node (`scripts/mongo-store.mjs`).
5. **`ASB-2026-26` (`asbuildo_export_file` fallback para `app_local_data_dir()`): recalibrado de `P2` para `P3`.**
   - *Justificativa:* Em Windows (`#[cfg(target_os = "windows")]`) o comando abre o diálogo nativo Win32 `IFileSaveDialog`, e no Android o frontend desvia antes para `AsbuildoAndroidBridge.saveToDownloads` (MediaStore), tornando o fallback atingível apenas em builds Linux/macOS desktop.
6. **Deduplicação de causas raiz:**
   - As 4 quebras distintas do contrato de congelamento (`setSessionSettings`, mutação livre via UI, mutação cross-project de `datum`/`workCondition` e *split-brain* PDF vs TXT pós-merge) foram unificadas sob **`ASB-2026-01` (`P0`)**, pois exigem uma única arquitetura coesa de guarda e predicado canônico de publicação.
   - Os 3 vetores de vazamento/pico de memória em `asbuildo-server` (`MeasurementPhotoJobs` Base64×DOM, `GET .../measurement-assets/:id` sem semáforo e `XaiClient::post_json` `res.text()` ilimitado) foram consolidados sob **`ASB-2026-03` (`P1`)**.

---

### 3. Cadeias Compostas de Falha Descobertas na Revisão Cruzada

A revisão adversarial identificou **3 interações compostas** onde dois defeitos moderados/altos se combinam em impacto ampliado:

1. **Cadeia `ASB-2026-02` + `ASB-2026-03` (Bypass LAN/Tailscale → OOM-Kill Remoto do Container):**
   - Com `ASBUILDO_ALLOW_LAN=1`, um ator não autorizado na LAN ou tailnet obtém `asbuildo_ai_session` via `GET /` (contornando `ASBUILDO_TAILSCALE_ALLOWED_USERS` e `ASBUILDO_SYNC_TOKEN`) e pode acessar `/api/sync/*` e `/api/ai/measurement-photo-jobs`, submetendo 2 imagens válidas de 15 MiB que disparam OOM-Kill imediato do container de `192 MiB`.
2. **Cadeia `ASB-2026-05` + `ASB-2026-06` (Conflito `409` → Perda de Fotos Novas + Ressurreição de Medidas Antigas Excluídas):**
   - Durante um `409 VERSION_CONFLICT` no auto-sync, o cliente baixa a sessão remota com `includePhoto: false` (apagando anexos locais novos — `ASB-2026-05`) e envia `PUT` com `mediaSyncMode: 'merge'`; o servidor então executa `merge_preserved_session_media` e ressuscita medidas inteiras que haviam sido excluídas pelo usuário caso elas tivessem foto antiga no servidor (`ASB-2026-06`).
3. **Cadeia `ASB-2026-13` + `ASB-2026-14` (Auto-Sync Padrão → Cegueira Parcial e Falha `EXIT=1` no Gate `--audit-mongo` de Deploy):**
   - O auto-sync normal grava stubs `measurement_asset_pending` (fazendo `--audit-mongo` sair com `EXIT=1` no passo pós-deploy do `docs/runbook.md:43` — `ASB-2026-14`), enquanto simultaneamente esconde corrupções reais de `clarifiedPhotos` (`missing_media`) no binário Rust porque `split_session_for_mongo` descartou `generation` e `resultHash` (`ASB-2026-13`) — comprovado empiricamente lado a lado no banco `asbuildo` atual!
