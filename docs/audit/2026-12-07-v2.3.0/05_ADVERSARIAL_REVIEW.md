# 05 — Auditoria Adversarial das Jornadas Críticas e Revisão Cética Independente (`v2.3.0`)

- **Versão / Commit Auditado:** `2.3.0` (`142b4fcaabe4d5f7a092e3fdea77e969544209d5`)
- **Metodologia de Revisão (Fases IV e VI):** Abandono deliberado da premissa de funcionamento nominal e execução de **subagente revisor independente** (`research` sandbox somente-leitura) encarregado especificamente de tentar refutar cada achado da primeira rodada, rastrear mecanismos mitigadores ignorados, recalibrar severidades e investigar cadeias de falhas entre componentes.

---

## 1. Análise Adversarial das 5 Jornadas Críticas (Fase IV — 5 Perguntas Obrigatórias)

### Jornada J1 — Criação do Escopo (`1 · Escopo`), Seleção de Objetivo Breeze e Captura Fotográfica Inicial
1. **Premissas assumidas pela implementação:** (a) O usuário primeiro anexa as fotos amplas e só depois escolhe o card `.breeze-goal-card` e digita `#survey-project-new-name`; (b) no APK Android, `FileProvider` possui mapeamento para `DIRECTORY_PICTURES` e `#photo-input` contém `image/*`.
2. **Quando as premissas falham:** O usuário escolhe `Nicho / vão` primeiro e depois tira/anexa a foto obrigatória (`BPOC-02`); ou toca em `"Tirar foto"` no APK Android (`ASB-2026-R2-05`).
3. **Impede, detecta ou ignora?** Ignora silenciosamente: o re-render destrói o card selecionado de volta para `'room'` e apaga o nome digitado; no Android, `FileProvider` lança `IllegalArgumentException` capturada e cai para o seletor de documentos sem abrir a câmera.
4. **Risco de perda, corrupção, duplicação ou exposição?** Perda do rascunho de criação do projeto, coleta acidental na tipologia errada (`room`) e criação de arquivos `JPEG_*.jpg` fora do escopo de limpeza de privacidade.
5. **Recuperação sem intervenção manual?** Não; exige perceber o reset visual e reconfigurar manualmente (e no Android exige abrir o app Câmera externo do sistema e importar da galeria).

### Jornada J2 — Medição em Campo (`2 · Medir`), Trena BLE D9 Pro e Alternância de Contraste Solar
1. **Premissas assumidas pela implementação:** (a) O operador nunca toca em `#btn-theme-toggle` (nem o SO alterna `prefers-color-scheme`) enquanto há leituras `#r1/#r2` digitadas não confirmadas; (b) leituras reprovadas (`recollect`) nunca são consultadas por `effectiveSafeMm`; (c) reconexões BLE aguardam drenagem completa de eventos antigos.
2. **Quando as premissas falham:** Operador digita 2 leituras, sai para área ensolarada e toca no botão de tema (`BPOC-01`); ou uma medida fica em `recollect` e o pacote parcial é exportado (`POC-04`); ou ocorre reconexão rápida BLE no Android (`ASB-2026-R2-18`).
3. **Impede, detecta ou ignora?** Ignora: `applyThemeAndSync` sobrescreve os inputs com `""`; `effectiveSafeMm` publica `safe_mm` numérico da leitura reprovada; `handle_transport_disconnected` sem época encerra a conexão nova.
4. **Risco de perda, corrupção, duplicação ou exposição?** Perda imediata das leituras não confirmadas em memória e publicação de `safe_mm` inválido em CSV/CAD.
5. **Recuperação sem intervenção manual?** Não para as leituras apagadas (exige remedir fisicamente o ponto na obra).

### Jornada J3 — Revisão Técnica (`3 · Revisar`), Congelamento `frozen` e Emissão do Relatório PDF A4
1. **Premissas assumidas pela implementação:** (a) Nenhuma mutação ocorre fora de `sessionMeasures.js` / `reviewUi.js` após congelar; (b) `planningZones` possuem `projectId` explícito; (c) todas as `session.measurementPhotos` pertencem ao projeto ativo; (d) `button.no-print` sempre recebe listener externo.
2. **Quando as premissas falham:** Escopo/paredes/inclinações mudam ou ocorre merge 3-vias `draft × frozen` (`POC-01`, `POC-02`); cômodo tem múltiplos projetos (ou projeto excluído) com fotos cotadas (`POC-06`, `ASB-2026-R2-07`); usuário clica no botão azul `"Imprimir / Salvar como PDF"` dentro do modal Preview A4 (`ASB-2026-R2-10`).
3. **Impede, detecta ou ignora?** Detecta parcialmente em campos hasheados (revogando `APROVADA PARA FABRICAÇÃO`), mas **ignora** em `technically_verified: true` (`NEW-01`), em campos não hasheados (`surveyScope`, `planningZones` focadas via merge, `contentSignature: ""`), no vazamento de fotos entre projetos e no botão morto do iframe.
4. **Risco de perda, corrupção, duplicação ou exposição?** Exposição de fotos de projetos excluídos/irmãos no PDF do cliente e emissão de `technically_verified: true` / `APROVADA PARA FABRICAÇÃO` indevido.
5. **Recuperação sem intervenção manual?** Não; requer reabertura/reaprovação manual.

### Jornada J4 — Sincronização Multi-Dispositivo D-S5 e Persistência MongoDB Atlas / Disco
1. **Premissas assumidas pela implementação:** (a) IDs de fotos/operações nunca usam `:` quando entram em conflito; (b) `safeMm` nunca retém centésimos; (c) `asbuildo-core` Rust classifica todos os IDs `proo_sink_*` exatamente igual ao JS; (d) `media` inline contém apenas poucas fotos amplas.
2. **Quando as premissas falham:** Conflito 3-vias em ID com `:` (`POC-06`); leitura com centésimos `1000.26` (`POC-05`); sync de pia detalhada Pro com X/Z negativo (`ASB-2026-R2-03`); 2 pulls `?includePhoto=1` em sessão com centenas de fotos cotadas `<= 750 KB` (`ASB-2026-R2-08`).
3. **Impede, detecta ou ignora?** `normalizeMeasurementPhotoState` lança exceção fatal abortando o merge; MongoDB DDL v7 rejeita centésimos; Rust `hydrate_session` sobrescreve silenciosamente `safeMm` de pias Pro; `get_session_tx` carrega todos os Base64 inline sem semáforo até OOM (`384m`).
4. **Risco de perda, corrupção, duplicação ou exposição?** Corrupção silenciosa de `safeMm` no sync Rust, bloqueio permanente de sincronização da sala e queda do container por OOM.
5. **Recuperação sem intervenção manual?** Container reinicia via Docker `unless-stopped`, mas o crash de merge `:` e a mutação de `safeMm` repetem-se deterministicamente a cada tentativa.

### Jornada J5 — Limpeza Total de Privacidade (`Wipe`) e Distribuição/Instalação OTA
1. **Premissas assumidas pela implementação:** (a) Nenhum toast Undo, modal ou tarefa BLE está pendente durante o wipe; (b) todas as mídias nativas vivem em `AppLocalData` ou `cacheDir/{ota,reports,exports}`; (c) cópias de artefatos em `/opt/asbuildo/apk/` são atômicas.
2. **Quando as premissas falham:** Usuário clica `Desfazer` em `#toast-host` logo após o wipe ou `resolveCredentials` BLE termina após o wipe (`ASB-2026-R2-09`); fotos da câmera Android ficaram em `getExternalFilesDir(DIRECTORY_PICTURES)` (`ASB-2026-R2-05`); deploy copia arquivos OTA sequencialmente (`ASB-2026-R2-17`).
3. **Impede, detecta ou ignora?** Ignora: `#toast-host` restaura a sessão apagada no `localStorage` e agenda push online; `local_key` BLE ressuscita; `DIRECTORY_PICTURES` e cookie jar em memória permanecem intactos.
4. **Risco de perda, corrupção, duplicação ou exposição?** Ressurreição forense de dados e credenciais após confirmação de limpeza total.
5. **Recuperação sem intervenção manual?** Não.

---

## 2. Hipóteses Formalmente Refutadas na Revisão Cética Independente (`REF-R2-01` .. `REF-R2-12`)

| ID | Hipótese Adversarial Testada | Veredito | Evidência Técnica Conclusiva de Mitigação no Código |
| :-: | :--- | :---: | :--- |
| **`REF-R2-01`** | Deriva entre validadores `$jsonSchema` DDL v7 do servidor Rust (`mongo_docs.rs`) e do script Node (`ensure-mongo.mjs`). | **Refutado** | `asbuildo-server/src/mongo_docs.rs:1318–1352` executa teste automatizado de igualdade estrutural 1:1 contra `scripts/ensure-mongo.mjs` nas 9 coleções. |
| **`REF-R2-02`** | CSRF cross-site em rotas mutáveis (`/api/sync/*`, `/api/ai/*`) explorando a exceção de navegação WebAPK Android. | **Refutado** | `asbuildo-server/src/security.rs:298–337` restringe `Sec-Fetch-Mode: navigate` estritamente a `GET`/`HEAD`; `POST`/`PUT`/`DELETE` exigem `Same-Origin` + `Content-Type: application/json` sem CORS aberto + cookie `SameSite=Strict`. |
| **`REF-R2-03`** | Spoofing externo/LAN/Funnel do header `Tailscale-User-Login`. | **Refutado** | `security.rs:221–273` exige `peer_ip` loopback do socket TCP real, `Host` MagicDNS `.ts.net` de `>= 4` labels, ausência de `tailscale-funnel-request` e hops `X-Forwarded-For` restritos a loopback/CGNAT Tailscale (`100.64.0.0/10` / `fd7a:115c::/32`). |
| **`REF-R2-04`** | Condição de corrida entre `PUT /sessions/:id` e `DELETE /sessions/:id` ressuscitando sessão excluída no MongoDB. | **Refutado** | Ambos iniciam transação `snapshot`/`majority` gravando `touch_guard_tx(sid)` em `sessionMutationGuards` (`db.rs:1168, 1633, 1951`), serializando conflitos via `WriteConflict` antes da checagem de `sessionTombstones`. |
| **`REF-R2-05`** | Estouro do limite BSON de `16 MiB` no MongoDB via fotos cotadas de `12 MiB` ou perfis customizados. | **Refutado** | `split_session_for_mongo` externaliza todos os rasters, `put_measurement_asset` fatia `> 750 KB` em blocos de `4 MiB` na coleção `mediaChunks`, e `catalog` limita `MAX_CUSTOM_PROFILES = 64` (~250 KiB). |
| **`REF-R2-06`** | Path traversal em `DiskStore`, `photo_jobs.rs`, `static_pwa.rs`, `NativeLocalStore` ou instalador OTA. | **Refutado** | Whitelists estritas `[A-Za-z0-9_-]`, sufixos SHA-256 nos nomes em disco, bloqueio de symlinks (`!ft.is_file()`) em `static_pwa.rs:88–137` e `canonicalPath` em `AsbuildoAndroidBridge.kt:750`. |
| **`REF-R2-07`** | SSRF ou leitura ilimitada de stream na integração Rust com a API xAI (`services/xai.rs`). | **Refutado** | `normalize_xai_base_url` e `is_trusted_xai_asset_url` fixam HTTPS `:443` em `*.x.ai` / `*.xai.com` com `redirect::Policy::none()`, `MAX_XAI_JSON_RESPONSE_BYTES = 24 MiB` e `MAX_UPSTREAM_GENERATED_IMAGE_BYTES = 12 MiB`. |
| **`REF-R2-08`** | XSS via `innerHTML` / `outerHTML` / `srcdoc` do novo Preview A4 PDF (`v2.3.0`) ou SVGs gerados com nomes/notas maliciosos. | **Refutado** | Auditados todos os 130 pontos de injeção DOM/SVG: strings de usuário passam por `escapeHtml`/`escapeXml` ou `.textContent`; `data:image/svg+xml` é bloqueado; e o Preview A4 usa `<iframe sandbox="">` + `<meta CSP default-src 'none'>`. |
| **`REF-R2-09`** | Flash escuro/claro antes da primeira pintura ao recarregar em `Modo sol` ou vazamento de memória ao abrir/fechar `#report-preview-dialog`. | **Refutado** | `js/themeBoot.js` síncrono em `<head>` aplica `html.sun-mode` e `data-theme="light"` antes da primeira pintura (havendo apenas reflow de `font-size` em `body.sun-mode`, `R2-22`), e `#report-preview-dialog` usa `srcdoc` sem `Blob` URL e remove o nó `<dialog>` no evento `close`. |
| **`REF-R2-10`** | IDs duplicados no DOM entre a tabela desktop e os novos cards mobile (`< 768px`) da `v2.3.0`. | **Refutado** | `#review-measures-table` mantém uma única árvore DOM estilizada via CSS Grid `@media (max-width: 767px)`, sem duplicação de elementos ou inputs. |
| **`REF-R2-11`** | Ciclos de dependência em runtime (SCCs) em `js/domain/` ou envenenamento de cache no Service Worker `sw.js`. | **Refutado** | Tarjan SCC sobre imports ESM reais dos 104 módulos de `js/domain/` confirmou **0 ciclos em runtime** (DAG estrito); `sw.js` valida SHA-256 de todos os ativos contra `sw-precache.js` e impõe timeout de 10s/15s na lease de update. |
| **`REF-R2-12`** | Janelas dinâmicas de relatório (`report-<uuid>`) no Tauri Windows herdando acesso IPC privilegiado (`withGlobalTauri: true`). | **Refutado** | `src-tauri/capabilities/default.json:5` restringe todas as permissões exclusivamente à janela `"main"`, e `asbuildo_open_report_window` usa `WebviewUrl::External("about:blank")`. |

---

## 3. Recalibrações Críticas e Pontos Cegos Descobertos na Fase VI

1. **Recalibração `P0 → P1` em `ASB-2026-R2-01` e descoberta de `NEW-01` / `NEW-02`**:
   - O revisor independente provou que `evaluateFabricationReadiness` (`geometricIntelligence.js:2091`) recalcula `computeFabricationContentSignature` ao vivo, bloqueando `APROVADA PARA FABRICAÇÃO` quando medidas hasheadas mudam. Contudo, ao auditar esse mesmo caminho mitigador, o revisor descobriu **`NEW-01`** (`isVerifiedForDeclaredPurpose` e `exportCadBimJson().technically_verified` **não** checam `signatureIntact`, mantendo `technically_verified: true` em sessões adulteradas!) e **`NEW-02`** (`contentSignature: ""` faz bypass total do hash).
2. **Recalibração `P0 → P1` em `ASB-2026-R2-02` (Rodapé e `recollect`)**:
   - Confirmou-se que `planningZones.js:735` impede que leituras `recollect` entrem na lista de corte (`cutList`), evitando erro `P0` de serraria, enquanto provou que `withPublicationMeasures` **não** limpa `safeMm` em `recollect`, confirmando o vazamento `P1` em `CSV`, `CAD TXT` e `CAD JSON`.
3. **Recalibração `P1 → P3` em `ASB-2026-R2-21` (`<head` CSP match e `tailscale_allowed_users = []`)**:
   - Provou-se que `buildIllustratedReportHtml` inicia com `<!doctype html><html><head>` fixo sem dados do usuário antes de `<head>`, e que `tailscale_allowed_users = []` é comportamento documentado para uso pessoal via `tailscale serve` local (`Tailscale-Funnel-Request` bloqueado), rebaixando ambos honestamente para defesa em profundidade (`P3`).
4. **Descoberta de `NEW-03` e `NEW-04` (incorporados em `ASB-2026-R2-10`)**:
   - Editar o `kind` de uma zona de planejamento em `reviewUi.js:687–693` congela `prev.clearances` do tipo antigo (ex.: `5 mm` de armário numa cortina que exige `150 mm`), e o auto-sync em `domShell.js:1471, 1490` nunca atualiza o menu de `2 · Medir` após receber mudanças remotas.
