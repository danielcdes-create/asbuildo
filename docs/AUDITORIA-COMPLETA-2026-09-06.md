# Auditoria completa — Asbuildo

**Data:** 2026-09-06  
**HEAD:** `84f52c6` (`feat: qualidade da coleta e UX (plano vigente §5)`)  
**Tree auditada:** `master` limpo (gate de §5 já verde e commitado)  
**Método:** gates oficiais + cinco revisões independentes (domínio/math, segurança, persistência/sync, campo/PWA, arquitetura/docs) cruzadas no código.

> **Fechamento (mesmo dia):** bugs 1–4 em `830746e`; suggestions/nits 5–30 no tree seguinte (face Pro, `safeMm` de recolecta, Serve/IA com token, voz, docs, a11y das abas). D2/D3 e A11Y humano **não** entram — decisões adiadas / checklist opcional.

---

## Veredito

O núcleo as-built (3 leituras → consenso, Int/Ext no catálogo, mm canônico, spatial vs repeat, merge multi-aba, Pro tombstone, PWA, BLE, Atlas) está **maduro e bem defendido**. Os gates estruturais passaram todos. **O tree é shippable.**

Não há trabalho aberto no [plano vigente](./PLANO-VIGENTE.md): P1–P3, D-S5 e §5 C1–C8 / U1–U7 / diagonal por vão estão fechados. D2/D3 continuam decisões adiadas; A11Y humano continua opcional. Não reabrir fases ✅.

Quatro bugs reais de **dado / sessão**, todos no caminho de sync ou de IA em voo — não no mm as-built:

1. Fallback em disco (`.asbuildo-data/`) apaga JPEG no auto-sync `keepPhotoMeta`.
2. Puxar cômodos que faltam promove o último puxado a `activeId`.
3. Estouro de cota no aparelho + auto-sync pode podar `media` no Atlas.
4. Pipeline de IA em voo grava croquis/sugestão no cômodo ativo **depois** do `await`.

Nenhum inventa mm. Os três primeiros só disparam com Atlas **ou** disco + sync ligado; o quarto só se o usuário troca de ambiente durante o fetch.

---

## Planos

| Item | Estado |
|------|--------|
| P1–P3 históricos | Fechados — não reabrir |
| D-S5 / Atlas / auto-sync | Fechado 2026-08-31 / 2026-09-02 |
| §5 C1–C8 / U1–U7 | Fechado 2026-09-05, commitado 2026-09-06 |
| §5.4 Diagonal por vão | Fechado 2026-09-05 |
| D2 Guiado × Lista | Adiado — só com pedido do dono |
| D3 Tolerância por perfil de usuário | Adiado — não fazer |
| A11Y humano (NVDA/TalkBack) | Opcional, sem código pendente |

---

## Gates desta sessão

| Gate | Resultado | Nota |
|------|-----------|------|
| `pwa:build` | OK | manifesto `e95f3184ae61c237`, 138 assets |
| `npm test` | **1241** pass / 0 fail | 281 suites |
| `lint` | OK | max-warnings 0 |
| `typecheck` | OK | as duas jsconfigs |
| `format:check` | OK | |
| `npm run audit` | OK | FAIL=0 WARN=0 · 449 steps / 416 measures |
| `npm run review` | OK | 62 OK · 54 módulos de domain |
| `npm run probe` | OK | 56/56 · 54 domain · 15 UI |
| `npm run coverage` | OK | domain lines 92.91% / branches 76.44% / functions 97.45% |
| `pwa:check` | OK | mesmo hash |
| Git | limpo | `84f52c6` |

A ata de 2026-08-31 descrevia typecheck vermelho e 1 teste falho. **Fechados.**

---

## O que está sólido (não reabrir sem evidência nova)

- Consenso: média, mediana em outlier, `safeMm ≤ asBuiltMm`, spread > tolerância anula as-built (não inventa mm), 0 ≠ N/A.
- Amostragem: `repeat` recolete no spread; `spatial` só recolete outlier + spread grande (`spatialNeedsRecollect`); `recordTripleMeasure` passa `sampleModeForMeasureId`.
- Merge: recoleta mais nova vence OK antigo (`pickMeasureEntry` + `updatedAt`); aba vazia não apaga dado real; eco idêntico não conta conflito de medida.
- Perímetro: `opposite_walls` só em retângulo de 4; L de 6 paredes não gera falso-positivo; `L_SHAPE_MAX_FIT_ERROR_MM` recusa residual alto.
- Unidades: bug 1000× do ponto pt-BR em m/cm fechado.
- Laser C8: DP 8 ≠ `0x76` recusa (não converte ft/inch); `isNewLaserMeasure` ignora eco do mesmo DP 9.
- Essencial = 22: `door/window/cabinet_run_*_diagonal_*` fora; diagonais de ambiente intactas (30 mm); vão 15 mm (`opening_diagonal_spread`).
- Export CAD: stubs `status: 'pending'` com `as_built_mm: null`; relatório humano sem `[wall_1_length]`.
- XSS: `escapeHtml` / `escapeXml`; thumbs via `img.src`; SVG/remoto rejeitados na mídia; UI reencode/strip EXIF.
- Import: teto 12 MB; allowlist de estáticos bloqueia `.env`, `.git`, `.asbuildo-data`.
- AI cookie: HttpOnly + SameSite=Strict; chave xAI só no servidor; pipeline não autoaplica escopo.
- Token de sync: ≥ 16, `timingSafeEqual`, header-only (sem CSRF em query).
- Trena U7: `isLoopbackAddress` **e** `isLoopbackHttpHost` — `Host: *.ts.net` → 403.
- Token-only LAN (socket não-loopback): `/api/ai/*` 403. WebAPK `dest: empty` / navigate sem Origin: `isSameOriginRequest` aceita.
- PWA U1: HTML **e** `/js/` + CSS network-first; `/api/` não interceptado.
- Voz U3: opt-in `asbuildo_voice_cloud_consent_v1` antes do microfone; C1 só grava no Confirmar.
- Continuidade: avançar pinça `#r1` (coberto em `guide-flow-fluidity`).
- Coverage falha se o teste falhou (`evaluateCoverageReport` + `c8-exit`).
- CI: `pwa:check` **antes** de `npm test` (não `pwa:build`); Node 20.19 smoke + 22 suite.
- Sem inversão domain→ui. `app.js` continua composition root.
- Mongo `putSession` não desvincula `projectId` se `libraryMeta` omitir; `rawSessionFromSyncBody` preserva stubs `keepPhotoMeta` no Atlas.
- Leak de IA **já concluída** resetado em `renderIntake()` (teste E2E). O buraco restante é só **em voo** (achado 4).

---

## Achados

Severidade: **bug** = correção ou perda de dado / gate vermelho; **suggestion** = risco real com condição; **nit** = higiene.

### Bugs

### 1. Disco `.asbuildo-data/` apaga JPEG no auto-sync `keepPhotoMeta`

- **File:** `scripts/sync-store.mjs:101-110`
- `putSession` faz `parseSessionFile` → `hydrateSession` → `normalizeWidePhotos` descarta stubs `dataUrl: ''` → reescreve com `buildSessionFile(session, { includePhoto: true })`.
- Auto-sync sempre manda `keepPhotoMeta` (`libraryController.js` ~669 / 699-701). Mongo usa `rawSessionFromSyncBody` e **não** poda mídia restante (`mongo-store.test.js:175`). O fallback em disco não tem esse contrato.
- Sequência: `persistAndSyncPhotos` PUT com bytes ok; 1,5 s depois `syncOnlineNow({ includePhoto: false })` sobrescreve o JSON sem `data:image`. Qualquer save de medida no modo disco faz o mesmo.
- Só atinge quem **não** tem `MONGO_URI` (store em disco). Com Atlas, este wipe não ocorre.
- **Sugestão:** espelhar o Mongo (persistir stubs + bytes já gravados, ou recusar reescrever mídia quando o body tem `dataUrl` vazio e o arquivo já tem JPEG). Copiar o teste de `mongo-store.test.js:175`.

### 2. Puxar cômodos que faltam troca o cômodo ativo

- **File:** `js/app/controllers/libraryController.js:754` · `js/domain/sessionLibrary.js:550`
- `pullMissingFromSync` grava cada id Atlas-only com `saveSessionToLibrary`, que **sempre** faz `activeId: savedSession.id`.
- Em memória o `store.session` permanece o cômodo aberto (`setState` só atualiza `library`), mas o índice + espelho `STORAGE_KEY` apontam para o último puxado. `bootstrapLibrary` abre esse id no reload.
- Home auto-sync dispara isso em todo aparelho que ainda não tem todos os cômodos.
- **Sugestão:** upsert sem promover `activeId`, ou restaurar o `activeId` anterior depois do loop.

### 3. Estouro de cota no aparelho pode apagar fotos no Atlas

- **File:** `js/domain/sessionLibrary.js:447` · `scripts/mongo-store.mjs:130`
- Fallback de cota zera `widePhotos` / anexos (medidas intactas — correto). O próximo `persistAndSyncPhotos` ou auto-sync `keepPhotoMeta` manda lista vazia. `putSession` no Mongo faz `deleteMany({ sessionId, _id: { $nin: referencedMediaIds } })` com ids `[]` → apaga a coleção `media` daquele cômodo.
- Condição: aparelho cheio **e** sync online. Não é o caminho feliz.
- **Sugestão:** lista de fotos vazia no writer = “bytes omitidos”, não “usuário apagou tudo”. Podar só quando `includePhoto=1` ou com flag de exclusão explícita.

### 4. Pipeline de IA em voo grava no cômodo errado

- **File:** `js/app/controllers/privacyAiController.js:248-290`
- `onAiPipeline` captura as fotos da sessão atual; depois do `await fetchAiPipeline` chama `setClarifiedPhotosFromPipeline(store.getState().session, …)` e preenche `lastAiAnalysis` / `lastAiSuggestedScope` **sem** checar `session.id`.
- `renderIntake()` limpa esses campos na troca de ambiente, mas o fetch que já saiu os reescreve no cômodo **novo** e persiste croquis lá.
- `test/ai-session-switch-leak.test.js` só cobre troca **depois** do pipeline terminar.
- O comentário em `:264-267` justifica usar o estado atual para não descartar edição no **mesmo** cômodo — falta o guard de id.
- **Sugestão:** capturar `session.id` antes do `await`; ignorar o resultado se mudou; não persistir croquis em outra sessão.

---

### Suggestions

### 5. Modo Pro não persiste Int/Ext — Δ projeto×as-built não recusa face misturada

- **File:** `js/domain/intExt.js:85-88` · `js/domain/sessionMeasures.js:372`
- `faceAppliesToMeasure` casa prefixos de catálogo (`wall_`, `door_`, …). IDs Pro (`pro_wall_1_length`, `pro_door_1_width`, `pro_door_1_diagonal_1`) caem em `false` → `face: null` / `designFace: null` → `computeDesignDelta` marca `comparable: true` se os dois mm existem.
- No Guiado/Lista a mesma cota física tem Lint/Lext e recusa Δ misto (U6). No Pro os rádios de face não gravam.
- **Sugestão:** tratar `pro_` como prefixo opcional em `faceAppliesToMeasure` (e no default do catálogo).

### 6. `safeMm` de recolecta entra em zona / cut-list

- **File:** `js/domain/planningZones.js:213-218` · `js/domain/consensus.js:227`
- Recoleta zera `asBuiltMm` mas **grava** `safeMm` (mínimo do trio recusado). `getMeasureAsBuiltMm` recusa `needsRecollect`; `measureSafeMm` não. Caso espacial “apontou para a viga” (2700/2702/2550 → min 2550) vira largura/altura controladora de `computeZoneFit` / `buildCutList`. Relatório ilustrado também preenche a coluna Seguro a partir de `m.safeMm` antes dos ramos later/recollect.
- **Sugestão:** as mesmas guardas de `getMeasureAsBuiltMm`. Mostrar a faixa min–max na recolecta; não deixar ela dirigir o móvel.

### 7. Tailscale Serve faz `/api/ai/*` parecer loopback

- **File:** `scripts/dev-server.mjs:1209` vs `:677-678`
- O portão extra de IA usa só `isAllowedGeneralPeer(socket.remoteAddress, lanMode)`. Serve (default-on) termina TLS e proxya em `127.0.0.1` → o socket é loopback. Qualquer dispositivo da **mesma tailnet** que abra `https://*.ts.net` ganha o cookie de sessão (um `randomBytes(32)` por processo, CSRF, não por usuário) e chama `/api/ai/pipeline` **sem** `ALLOW_LAN` e **sem** token de sync.
- Token-only na LAN HTTP continua 403 (socket não-loopback) — coberto por teste. O contrato documentado (“token-only não abre `/api/ai/*`”) vale para IP de LAN, não para Serve.
- `/api/tuya-ble/credentials` já distingue Serve via `isLoopbackHttpHost`. IA não.
- Se IA no celular via Serve for desejada: documentar que membership da tailnet é a ACL, ou exigir o token de sync quando `Host` não é loopback. Se IA deve ficar só no PC sem `ALLOW_LAN=1`: o mesmo `isLoopbackHttpHost` da trena.

### 8. Chaves Tuya ainda confiam no `Host`

- **File:** `scripts/dev-server.mjs:677`
- O duplo loopback bloqueia o caso observado `Host: *.ts.net`. Um cliente da tailnet que faça o Serve encaminhar `Host: 127.0.0.1` passaria os dois checks (o socket atrás do Serve é sempre 127.0.0.1). O handler não olha `X-Forwarded-*`; `isHttpsRequest` já lê `x-forwarded-proto`.
- **Sugestão:** 403 neste GET se houver `X-Forwarded-*`, ou se `Host` for loopback mas `X-Forwarded-Host` for `*.ts.net`. Manter o JSON colado no celular.

### 9. EXIF no caminho servidor da IA

- **File:** `scripts/dev-server.mjs:473` · `js/domain/sessionPhotos.js:26-27`
- `requireSafeRequestImages` só faz MIME + magic + tamanho. Não chama `stripImageMetadataFromDataUrl`. A captura na UI stripa via canvas. Import / `skipImagine` / POST cru com JPEG de câmera pode mandar GPS APP1 ao xAI depois de um consentimento que falou só dos pixels.
- **Sugestão:** strip em `requireSafeRequestImages` (e, se quiser, no hydrate/import).

### 10. IPv6 ULA vs tailnet (dormente)

- **File:** `scripts/dev-server.mjs:216`
- `isPrivateLanAddress` trata `f[cd]00::/7` como LAN. Tailscale IPv6 é `fd7a:115c:a1e0::/48`. IPv4 CGNAT `100.x` está excluído. Bind default é `0.0.0.0` (só IPv4) — só pega se `HOST=::`.
- **Sugestão:** excluir `fd7a:115c:` como `100.64/10`.

### 11. `npm run start:static` serve o repo inteiro

- **File:** `package.json:8`
- `serve -l tcp://127.0.0.1:5173 .` escuta loopback (já corrigido) mas **sem** allowlist: `/.env`, `/tools/tuya-recon/tinytuya.json`, `/.asbuildo-data/`. `npm start` não faz isso.
- **Sugestão:** não usar `start:static` com tree que tem `.env`; apontar para um subset público; ou remover o script.

### 12. Voltar ao guia: `scrollToTop` desfaz o pinça-r1

- **File:** `js/app/shell/domShell.js:441-455` · `js/app/shell/guideHandlers.js:296`
- Avançar medida pinça `#r1` (E2E verde). Voltar da Home/Ajustes: `setStageVisibility` chama `renderGuidePanel()` (pinça) e depois **sempre** `scrollToTop()`. `lastCollectPinKey` já foi gravado, então a mesma etapa não re-pinça — o usuário cai nas fotos/ilustração.
- **Sugestão:** não dar `scrollToTop()` quando `stage === 'guided_measure'`; ou pinçar depois do scroll.

### 13. Voz: sem `onend`; `pendingVoiceHit` não é por etapa

- **File:** `js/app/shell/guideHandlers.js:1007` / `:1048`
- Sem `rec.onend`, Chrome/Android pode encerrar a sessão sem result/error e o mic fica “Ouvindo…”. C1 em si está certo (só Confirmar grava).
- `pendingVoiceHit` é estado de módulo. Trocar de etapa não limpa; Confirmar na seguinte escreve o transcript anterior no r1 vazio.
- **Sugestão:** `rec.onend` → `done()`; resetar pending + esconder Confirmar em mudança de `currentStepId`.

### 14. Autosave de nota de etapa não flusha ao sair

- **File:** `js/app/shell/guideHandlers.js:1471`
- Debounce 800 ms. `autoSaveCurrentMeasureIfNeeded` / `onNextDom` / `prepareLeaveMeasure` não disparam o timer de nota. `renderGuideStage` reescreve `#free-notes` da entry persistida. Next rápido / troca de modo / apagar cômodo depois de digitar a nota de segurança perde o texto.
- **Sugestão:** flush do `noteAutosaveTimer` dentro de `prepareLeaveMeasure`.

### 15. Atlas é last-write no body (não merge)

- **File:** `scripts/mongo-store.mjs:126`
- Dois aparelhos auto-push no mesmo id: `replaceOne` do documento. União de medidas só existe no cliente (multi-aba e “Puxar e mesclar”). Documentado como “não CRDT”.
- **Sugestão:** `mergeSessionBodies(prev, incoming)` no PUT, ou 409 + merge no cliente; ou deixar explícito no GUIA que o último gravar vence o cômodo inteiro.

### 16. Corrida foto-com-bytes vs auto-sync sem bytes

- **File:** `js/app/shell/photoGalleries.js:76`
- `persistAndSyncPhotos` agenda `syncOnlineNow({ includePhoto: false })` e dispara `pushActiveToSync({ includePhoto: true })` sem fila. Dois PUT; um `includePhoto: true` velho (exclusão) depois de um anotar novo pode podar a linha `media`. No disco isso é o achado 1 mesmo sem segunda ação.
- **Sugestão:** `persist({ online: false })` nesse caminho; serializar PUTs de foto.

### 17. Desvincular obra não chega ao Atlas

- **File:** `js/app/controllers/libraryController.js:703` · `js/domain/sessionLibrary.js:810`
- Auto-sync manda `libraryMeta.projectId` do índice. Ungroup deixa `projectId` `undefined`. Mongo/disco tratam omitido como “manter anterior” (correto contra drop acidental) — o desvínculo explícito nunca vira `null`.
- **Sugestão:** mandar `projectId: ''` / `null` quando o índice não tem obra; omitir o campo só quando `libraryMeta` inteiro falta.

### 18. Banner multi-aba em eco hidratado

- **File:** `js/app/controllers/libraryController.js:114`
- Guarda de eco exige `!hadMeasureMerge` **e** `JSON.stringify(session) === JSON.stringify(state.session)`. `mergeSessionBodies` sempre `hydrateSession` (reordena chaves / `auditLog`). Eco equivalente de medida ainda falha o stringify → banner “Sessão recarregada…”.
- **Sugestão:** pular o banner quando `!hadMeasureMerge`.

### 19. Puxar sem foto substitui mídia local por `[]`

- **File:** `js/app/controllers/libraryController.js:577` · `js/domain/sessionMerge.js:438`
- “Puxar e mesclar” com checkbox de foto off hidrata body sem JPEG. `preferOnTie: 'other'` e fotos = lista do writer, não união. Mídia local restante vira `[]`. A mesma classe de bug que `keepPhotoMeta` fechou no push.
- **Sugestão:** pull sem bytes de foto mantém `widePhotos` / anexos locais.

### 20. Primeiro run vazio sobe no Atlas

- **File:** `js/app/controllers/libraryController.js:680`
- `pushLibraryToSync` sempre `persist()` da sessão em memória. Backup/restore usa `sessionHasContent`; persist não. `createSessionWithFirstRunDefaults()` vira “Sem nome” no Atlas quando a Home auto-synca.
- **Sugestão:** skip persist/push sem `sessionHasContent` (ou se o id ainda não está no índice).

### 21. `_id` de mídia trunca em 80 chars e pode colidir

- **File:** `scripts/mongo-documents.mjs:130`
- `` `${sessionId}::wide::${id}`.slice(0, 80) ``. `isSafeMongoId` aceita session id de 80 chars → a chave de mídia vira só o session id; `replaceOne` / prune colidem.
- **Sugestão:** hash do sufixo, ou recusar session id que não caiba `id + '::wide::' + photoId` em 80.

### 22. Chrome runtime ainda PT fora do conjunto U2

- **File:** `js/ui/guideView.js:340-370` · `index.html:1741`
- U2 (voz / 📡 Trena / Pro) é pt-BR de propósito. Fora disso, “Leitura 1/2/3”, “eixo/face”, “Confirmar e avançar” não passam por `t()` / `data-i18n`.
- **Sugestão:** chaves de catálogo, no mesmo padrão dos rótulos spatiais.

### 23. Abas de estágio sem `aria-selected`

- **File:** `js/app/shell/domShell.js:438` · `index.html:80`
- `#badge-intake|guide|review` são `role="tab"`; `setStageVisibility` só troca classe `active`. Landmarks, labels, 44 px, progressbar e live regions estão gated. Este é o furo de A11Y que ainda é código (não passada humana).
- **Sugestão:** `aria-selected` a partir de `stage`; `aria-controls` → `panel-intake|guide|review`.

---

### Nits

### 24. Docs defasados (contagem / schema)

- **File:** `docs/DOCUMENTACAO.md:437` / `:576` / `:753` · `docs/MODELO-DADOS-MONGODB.md:54` · `README.md:229`
- Domain = **54** módulos (docs dizem 52). Faltam `sampleStrategy.js` e `surveyDocument.js` na §9.2; `surveyDocument` não aparece em `docs/`. Schema vivo = **5** (docs 3 ou 4). GUIDE_STEPS **449** vs “399”. Testes **1241 / 108 arquivos** vs “1129 / 101”. `app.js` 44 linhas vs “21”. 42 SVGs vs 41. Comentário de `elementCatalog.js` ainda diz “13 tipos” (são 26). `final-review` / `probe` **logam** o count, não travam 52.
- **Sugestão:** alinhar números ao `readdir` + `GUIDE_STEPS.length`; pinar o count no gate; documentar o documento de levantamento.

### 25. Typecheck: `checkJs` desligado; furos de include

- **File:** `jsconfig.json:3` · `jsconfig.check.json:4`
- Typecheck = arquivos com `// @ts-check` no grafo `include`. README ainda diz “checkJs em módulos residuais”. `sampleStrategy.js` tem `@ts-check` e entra via `js/domain/**`. App com `@ts-check` fora dos dois includes: `laserAdapter.js`, `toast.js`.
- **Sugestão:** incluir esses dois (e `sampleStrategy`) em `jsconfig.check.json`; ou parar de chamar o gate de checkJs.

### 26. Gate local ainda manda `pwa:build` antes do teste

- **File:** `docs/README.md:33` · `docs/PLANO-VIGENTE.md:37`
- Regenera `sw-precache.js` antes de `pwa-offline.test.js`, então um manifesto commitado velho passa local. CI faz `pwa:check` depois `npm test`.
- **Sugestão:** local = `pwa:check && npm test …`; `pwa:build` só quando o grafo mudou.

### 27. SW pode envenenar `index.html` offline

- **File:** `sw.js:54`
- `navigationResponse` faz `cache.put(INDEX_URL, …)` em todo navigate same-origin ok. Navigate a `/js/app.js` ou `/manifest.webmanifest` guarda esse body como shell. Online o network-first se cura; offline o shell fica podre até um fetch bom.
- **Sugestão:** só substituir `INDEX_URL` se `Content-Type` for HTML (ou se a URL for `/` / `index.html`).

### 28. Cookie AI `Secure` depende de Origin / proto

- **File:** `scripts/dev-server.mjs:1101` / `:253-260`
- WebAPK GET `/` muitas vezes tem Origin vazio. Se o Serve omitir `X-Forwarded-Proto` nessa navegação, o cookie sai sem `Secure` num origin HTTPS `*.ts.net`. Testes sempre mandam Origin ou o header.
- **Sugestão:** `Secure` também quando `isTailscaleHost(Host)` ou Host não-loopback.

### 29. `revokeVoiceCloudConsent` exportado e sem UI

- **File:** `js/domain/privacy.js:123`
- Consentimento de voz é só grant. Revoke de IA é outro caminho. Ligar no painel ou dropar o export.

### 30. `ensure-mongo.mjs` lista `stepId` duas vezes no validator de media

- **File:** `scripts/ensure-mongo.mjs:104` e `:111`
- Chave duplicada no objeto; a segunda ganha. Higiene.

---

## Itens da ata 2026-08-31 (não reabrir)

Corrigidos no tree atual (confirmado nesta passagem ou pelo §5): typecheck; teste LAN 100.x no caminho coberto; trena não grava form invisível (`laserReading.js` `isMeasureFormActive`); DP 9 eco (`isNewLaserMeasure`); Tuya `Host: *.ts.net` 403; cortina/vão sem `[NPA]` indevido; `keepPhotoMeta` no **Mongo**; coverage falha se teste falhou.

Não reinvestigados um a um (sem achado novo dos cinco eixos): save 2-de-3 destruir OK; autosave Home (a continuidade de avanço está gated; o pinça no *retorno* é o achado 12). Se voltar em campo, abrir achado novo — não esta lista.

---

## Ordem sugerida se o dono quiser atacar

Não vira plano sozinho. Se virar trabalho:

1. Disco `keepPhotoMeta` (achado 1) — perda de foto no fallback sem Atlas.  
2. Guard de `session.id` no pipeline IA (achado 4) — vazamento entre cômodos, classe já vista em 2026-07-31.  
3. `activeId` no pull missing (achado 2) + prune Atlas em cota (achado 3).  
4. Face Pro + `safeMm` de recolecta (5–6) — números de planejamento, não o as-built publicado.  
5. Serve vs `/api/ai/*` (7) — decisão de produto, não só patch.  
6. Resto (voz onend, nota flush, docs, a11y `aria-selected`).

---

Voltar ao [índice](./README.md).
