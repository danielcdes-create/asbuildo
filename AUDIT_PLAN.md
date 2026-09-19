# Auditoria técnica — Asbuildo — 19/09/2026

Diagnóstico do **tree atual** (schema 9). Contratos vigentes: `docs/CONTRATOS-OPERACIONAIS.md` (19/09/2026) e NT-ASB-VALIDACAO-001. Fase 1: só este arquivo. Fase 2: remediação Crítica → Alta → Média → Baixa, com teste no caminho shipped.

P1–P3 históricos, PLANO-VIGENTE §5 e a auditoria de 16/09 (A01–A12) **não foram reabertos**. O plano de 18/09 (C1, H1–H8, M1–M9, B1–B4) foi revalidado no código atual: os helpers e as superfícies citadas **continuam fechados**. Dívida D2 (unificar Guiado × Lista) foi **feita nesta passagem**. D3 e A11Y humana permanecem **adiadas**.

---

## Revalidação (não são achados abertos)

### 16/09 A01–A12

A01 `safeMm` no writer, A02 export/revisão de conflito via `publicationSession`, A03 strip raster, A04 merge de fotos por ID + tombstones, A05 confirm de medida após quota, A06 notas de projeto no `input`, A07 assinatura compartilhada, A08 teclado na revisão, A09 CSV de contexto, A10 coverage, A12 i18n do painel — **fechados**. A11: `DOCUMENTACAO.md` cita schema 9.

### 18/09 C1 / H1–H8 / M1–M9 / B1–B4

| ID | Evidência atual |
|---|---|
| **C1** | `domShell.js` `pagehide` / `visibilitychange === 'hidden'` → `flushCompleteUnsavedMeasure`; trio parcial `skipped` |
| **H1** (helper) | `mergeMeasureRevisions` deixa `asBuiltMm`/`safeMm` nulos; `reconcileSessionRevision` espalha esse resultado por cima do merge 2-vias. Save local 2-vias (`trackMeasureConflicts: false`) é writer-wins de propósito (remedir na mesma aba). |
| **H2** | `createFieldConfirmGuard` em `guideHandlers.js` |
| **H3** | parse inválido sem valor anterior não altera a sessão |
| **H4** (lista original) | `onStartGuide` / `goToReviewDom` / `onNext` / `onClearAbsent` revertem ou bloqueiam |
| **H5** | `later` limpa números; `ok` sem mm → `pending` |
| **H6** | Ajuda via `dialogController` (`inert`, trap, Escape) |
| **H7** (identidade) | `setRoomName` / `setBasicDescription` / `recordTripleMeasure` notas + HTML maxlength nesses campos |
| **H8** | prune apaga `mediaChunks` órfãos |
| **M1–M9** | alias sr-only, thumbs `role=group`, boot `data-app-loading`+`<noscript>`, IA `aria-busy`, trim de nome, backup por sessão, `#measure-role-label` fora do tip, `tabpanel`, sync dirty relaunch |
| **B1–B4** | skip+`h1`, live regions B2, tabela Mongo 9 coleções / schema 9, auditoria `chunks-v1` via join |

### Planos antigos (adiados, não defeitos)

| ID | Posição |
|---|---|
| **D2** | **Feito 19/09/2026** — modo Medir unificado (`list`); `'wizard'` hidrata para `'list'` |
| **D3** | Tolerância por perfil de usuário — não fazer |
| **A11Y humana** | Checklist NVDA/TalkBack em `VALIDACAO-CAMPO-A11Y.md`; gates CI já existem |

---

## [Crítica]

Nenhum defeito atual nesta passagem.

---

## [Alta]

- [x] **H11 — Modo sol: botões de fundo transparente ficam brancos**
  - **Pilar:** UX/UI
  - **Arquivo(s) e linha(s):** `css/styles.css` ~1822–1825 (`body.sun-mode button { color: #ffffff }`); `button.info-tip-btn` ~2094–2111 (`background: transparent; color: var(--muted)`); `.pro-chip-add` / `.pro-chip-edit` / `.pro-chip-remove` ~3013–3040. Topbar tem exceção (~1831–1835); `i` e chips **não**.
  - **Cenário de falha:** Ajustes → Modo sol (luz de obra). O “i”, chips Pro e “×” ficam `#fff` sobre `--bg`/`--surface` claros (contraste ~1:1). `VALIDACAO-CAMPO-A11Y.md` exige modo sol legível.
  - **Mitigação:** restringir o branco a botões primários, ou reafirmar `color` sob `body.sun-mode` nos controles transparentes com especificidade ≥ `body.sun-mode button`. Teste visual/estrutural com `body.sun-mode`.

- [x] **H12 — Breadcrumb da topbar: `aria-label` genérico esconde Obra › Cômodo**
  - **Pilar:** UX/UI
  - **Arquivo(s) e linha(s):** `index.html` ~34–46 (`#btn-open-home-context` com `data-i18n="chrome.homeOpen"` + `aria-label`); `#btn-open-home` ~24–32 usa o mesmo nome; `domShell.js` `updateAppChrome` ~344–369 só atualiza texto visível.
  - **Cenário de falha:** teclado/TalkBack ouvem “Ver projetos e cômodos” duas vezes; o texto visível “Casa Silva › Cozinha › …” não entra no nome acessível (WCAG 2.5.3 Label in Name).
  - **Mitigação:** nome acessível do context = conteúdo visível (remover `aria-label` estático) **ou** `aria-label` dinâmico com obra/cômodo/projeto + “abrir lista”; diferenciar o brand.

- [x] **H13 — Refazer ignora falha de persist e pode apagar medida OK**
  - **Pilar:** Adversarial/Edge Case
  - **Arquivo(s) e linha(s):** `js/app/shell/guideHandlers.js` ~1912–1916 (`api.persist()` sem checagem); merge em `sessionMerge.js` `pickMeasureEntry` (~204–222) trata redo `pending` com `collectionRevisionId` como ação tocada.
  - **Cenário de falha:** ponto `ok` no disco; quota cheia; Refazer zera o formulário na memória. Persist falha em silêncio. Um save posterior (retry de mídia, sync) faz o `pending` mais novo vencer o `ok` — as-built some.
  - **Mitigação:** snapshot; se `persist()?.ok === false` reverter store + `showStorageFailedMsg()` (contrato de `onClearAbsentDom`); não renderizar o formulário vazio antes do ok de disco.

- [x] **H14 — Aceite de spread: `storage_failed` sem rollback nem mensagem**
  - **Pilar:** Adversarial/Edge Case
  - **Arquivo(s) e linha(s):** `js/app/controllers/guideMeasuresController.js` ~233–240 (setState antes do persist, sem revert); `js/app/shell/guideHandlers.js` ~966–972 (só trata `no_readings`).
  - **Cenário de falha:** memória fica `ok` + `spreadAccepted`; disco segue `recollect`. UI silencia. Segundo toque → `not_recollect` também silencioso. Operador perde o aceite no F5 e não consegue retry.
  - **Mitigação:** rollback como `onClearAbsent`; `showStorageFailedMsg` no DOM; não reportar sucesso se `reason === 'storage_failed'`.

- [x] **H15 — Metadados de medida/obra ainda sem teto canônico (residual H7)**
  - **Pilar:** Modelo de Dados
  - **Arquivo(s) e linha(s):** `sessionMeasures.js` `emptyMeasureEntry` `customLabel` ~242, `unmeasuredReason`/`evidenceRef` ~235–239, `patchMeasureMeta` notas ~468–469, `normalizeAttachments` `fileName`/`id` ~139–161; `measureField.js` `markMeasureLater` notas ~206; `session.js` hydrate espalha `workName` via `...source` ~489–492 sem clamp; `index.html` `#custom-label` ~1419–1424 e `#surveyor` ~1143–1149 sem `maxlength`; `guideHandlers.js` ~2297 `surveyorName` só com trim; `sessionLibrary.js` `renameLibraryProject` ~905 trim sem teto.
  - **Cenário de falha:** colar/importar megabytes em rótulo extra, motivo NÃO MEDIDO, nome de arquivo, surveyor ou obra estoura `localStorage` / PUT 8 MiB; saves seguintes falham. Identidade (`roomName`/notas do local) já está limitada; estes writers não.
  - **Mitigação:** `clampSurveyText` em todos os writers + hydrate: `customLabel` 160, `unmeasuredReason` 1200, `evidenceRef` 300, notas 500, `fileName` 200, `surveyorName`/`workName`/`projectName` 80. HTML `maxlength` alinhado. `setRoomName` já cobre o cômodo.

---

## [Média]

- [x] **M10 — Duplo clique em Criar cômodo abre dois ambientes**
  - **Pilar:** Adversarial/Edge Case
  - **Arquivo(s) e linha(s):** `js/app/shell/domShell.js` ~1233–1276 (`#btn-new-env-confirm` sem trava); Enter no nome dispara o mesmo botão ~1277–1280.
  - **Cenário de falha:** dois eventos `click` de um duplo toque: o primeiro cria o cômodo e fecha o diálogo; o segundo ainda corre e cria outro vazio com o mesmo nome.
  - **Mitigação:** `createNewEnvConfirmHandler` ignora `detail>1`, `markAdvanced` + `notifyStepShown` no sucesso (não `clear()` — a janela `busyMs` permanece). Dois `detail=1` criam um único ambiente.

- [x] **M11 — Voltar ao guia / trocar modo avançam a UI se persist falhar**
  - **Pilar:** Adversarial/Edge Case
  - **Arquivo(s) e linha(s):** `guideHandlers.js` `backToGuideDom` ~2356–2359; `onSetGuideModeDom` ~848–854; `guideMeasuresController.js` `onSetGuideViewMode` ~309–321 (`ok: true` + `storage_failed`); `scopeControls.js` `onSetCaptureModeDom` ~241–242.
  - **Cenário de falha:** mesma classe H4 em callers fora da lista de 18/09. UI já está no destino; F5 restaura estágio/modo anterior.
  - **Mitigação:** snapshot + revert + `showStorageFailedMsg`; `onSetGuideViewMode` devolver `ok: false` e o shell respeitar.

- [x] **M12 — `#slope-msg` sem live region**
  - **Pilar:** UX/UI
  - **Arquivo(s) e linha(s):** `index.html` ~2546; escrita em `reviewUi.js` ~663–700.
  - **Cenário de falha:** erro/sucesso de inclinação visível; AT não anuncia (ao contrário de `#measure-msg` / `#report-pdf-msg`).
  - **Mitigação:** `role="status"`; incluir no gate `test/a11y-landmarks.test.js`.

- [x] **M13 — Relatório ilustrado sem disable / `aria-busy` (duplo toque abre várias abas)**
  - **Pilar:** UX/UI
  - **Arquivo(s) e linha(s):** `index.html` `#btn-download-report-pdf` ~2730–2732; `reviewUi.js` `onDownloadIllustratedReport` ~396–471 (`window.open` imediato, loop `await` sem trava).
  - **Cenário de falha:** duplo toque com “incluir fotos” abre várias abas em branco; AT não ouve progresso.
  - **Mitigação:** `disabled` + `aria-busy="true"` até `document.write`/erro; ignorar reentrância; status em `#report-pdf-msg`.

- [x] **M14 — Sync dirty relaunch reusa `opts` da corrida antiga**
  - **Pilar:** Adversarial/Edge Case
  - **Arquivo(s) e linha(s):** `libraryController.js` `syncOnlineNow` ~786–822 (`onlineSyncDirty` relança com `opts` da promise em voo).
  - **Cenário de falha:** sync A (`includePhoto:false`) em voo; usuário pede envio com foto; dirty devolve a promise de A; relaunch sobe sem JPEG.
  - **Mitigação:** `createOnlineSyncGate` — caller que chega no inflight espera a corrida seguinte (OR de `includePhoto`), não a promise de A. Falha da corrida com foto propaga para B.

- [x] **M15 — Hydrate/auditoria não clampam `safeMm` em recollect com as-built nulo**
  - **Pilar:** Modelo de Dados
  - **Arquivo(s) e linha(s):** `audit.js` ~389–390 (ramo recollect não toca `safeMm`); clamp só com `asBuiltMm != null` ~391–452; hydrate não passa por `emptyMeasureEntry`.
  - **Cenário de falha:** JSON `{ status:'recollect', asBuiltMm:null, minMm:100, safeMm:5000 }` sobrevive. `planningZones.measureSafeMm` lê `safeMm` e usa 5000 mm em zona de corte.
  - **Mitigação:** sempre clamp `safeMm` contra min/leituras/as-built, ou zerar `safeMm` quando não há as-built canônico; espelhar `emptyMeasureEntry`.

---

## [Baixa]

- [x] **B5 — N/A / later / não medido: persist falho silencioso**
  - **Pilar:** Adversarial/Edge Case
  - **Arquivo(s) e linha(s):** `guideHandlers.js` `onNaReasonDom` ~1813–1814.
  - **Cenário de falha:** não avança estágio (H4 ok no espírito), mas sem mensagem e sem rollback. UI parece “não clicou”.
  - **Mitigação:** snapshot; `persist()?.ok === false` reverte a sessão e `showStorageFailedMsg`. Teste shipped: `onNaReasonDom('later'|'absent')`.

- [x] **B6 — Miniatura: nome acessível triplo (group + botão + `img.alt`)**
  - **Pilar:** UX/UI
  - **Arquivo(s) e linha(s):** `js/ui/photoThumbs.js` ~54–79.
  - **Cenário de falha:** TalkBack “Abrir foto 1, botão, Abrir foto 1, a.png”. Nested button (M2) já está corrigido.
  - **Mitigação:** `alt=""` na imagem dentro do botão nomeado; group sem `aria-label` duplicado.

- [x] **B7 — Perfil personalizado: `description` sem teto; UI via `prompt()`**
  - **Pilar:** Modelo de Dados
  - **Arquivo(s) e linha(s):** `js/domain/profiles.js` `normalizeCustomProfile` ~1100–1103 (`description` trim sem `slice`; `label` já 80); `scopeControls.js` `onSaveCustomProfile` ~254–270 (`window.prompt`).
  - **Cenário de falha:** import/gravação com descrição enorme no `localStorage` de perfis; `prompt()` não é acessível e não tem maxlength (o label ainda é cortado no domínio).
  - **Mitigação:** `description` clamp 400; manter o prompt nesta passagem (sem diálogo novo) — o teto no domínio fecha o vetor de quota.

- [x] **B8 — Prose do modelo Mongo ainda cita DDL 2 / cinco coleções**
  - **Pilar:** Modelo de Dados
  - **Arquivo(s) e linha(s):** `docs/MODELO-DADOS-MONGODB.md` ~121, ~132 (tabela ~11–21 já lista 9 coleções e schema 9).
  - **Cenário de falha:** operador lê “Validação e auditoria” e ignora `mediaChunks` / tombstones / jobs.
  - **Mitigação:** alinhar o texto à revisão DDL vigente (`ensure-mongo.mjs` `MONGO_SCHEMA_REVISION`) e às nove coleções.

---

## Superfícies inspecionadas sem defeito atual

### UX/UI
Landmarks `banner`/`main`, skip-link visível em `:focus`, `h1` sr-only, tablist+tabpanel de estágios, info-tips nomeados + Escape, progressbar, lightbox com trap, diálogos de criação (`dialogController`), empty state da biblioteca, barra de campo ≥44 px, `inputmode="decimal"` em r1–r3, toasts `aria-live`, tokens `--ok/--warn/--danger` no tema escuro, help drawer, `#btn-save-measure` `aria-hidden`, `#measure-role-label` visível no formulário, boot `data-app-loading` + `<noscript>`.

### Modelo de Dados
Schema 9 + migrate; `safeMm` no writer de trio; `conservativeReferenceMm` por papel geométrico; strip raster recursivo; merge de fotos por ID + tombstones; `expectedServerRevision`; índices DDL (`media_chunk_unique`, `sessions_project_updated`); `parseUserLinear` rejeita `1e6` / não-inteiro inseguro; backup pula sessão podre; prune de chunks; `surveyProjects` sempre tem `activeProjectId`; label de perfil custom já 80.

### Adversarial
Confirm de **medida** não avança se `storage_failed`. CSV prefixa `= + - @`. Import recusa arquivo > teto. Laser remoto tem `isBusy()`. Sync 409 reconcilia via `reconcileSessionRevision` + `mergeMeasureRevisions`. Página de conflito na Revisão existe. Trio parcial no hide não inventa `recollect`. Confirm incompleto não grava `recollect` falso. SW network-first em `/js/` + `.css` (banner de update; não corrompe medida).

### Famílias adversariais (cobertura desta passagem)

| Família | Resultado |
|---|---|
| Input extremo (strings gigantes, especiais, whitespace, limites) | **H15, M15, B7** remediados; `roomName`/notas do local/CSV/`parseUserLinear` inspecionados sem defeito novo |
| Happy path quebrado (duplo clique, persist no meio, form incompleto) | **H13, H14, M10, M11, M13, M14, B5** remediados; C1/H2/H3/H4-lista/M9 inspecionados fechados |
| UI/cache stale sem revalidação | **H11, H12, M12, B6, B8** remediados; 3-vias de conflito e SW inspecionados sem corrupção de cota |
