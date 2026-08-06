# Plano — Fácil para novatos, robusto e efetivo (2026-08-05)

**Status:** ✅ **F0–F4 + F6 (voz) implementadas e validadas (2026-08-05)** — gate cheio verde a cada fase (959 testes ao fim, 34 novos), cada fase commitada individualmente, achados-chave verificados no browser real (viewport 375×812). **Aberto:** F5 (3 decisões de produto, aguardam o dono) e a validação de campo A11Y/mobile ([PLANO-VALIDACAO-CAMPO-A11Y.md](./PLANO-VALIDACAO-CAMPO-A11Y.md)).
**Alvo de execução:** LLM implementador simples (Sonnet). Cada tarefa é auto-contida: arquivo, o que mudar, como, e critério de aceite. Executar **em ordem dentro de cada fase**; as fases são independentes entre si salvo indicação.
**Contexto:** [DOCUMENTACAO.md](./DOCUMENTACAO.md) · [DIVIDAS-RESIDUAIS.md](./DIVIDAS-RESIDUAIS.md) · [PLANO-UX-MODO-PROFISSIONAL.md](./PLANO-UX-MODO-PROFISSIONAL.md) (já entregue — não reabrir).

> **Origem:** o dono do produto pediu um plano para o app ficar **efetivamente fácil de usar por novatos, robusto e efetivo**. Este diagnóstico percorreu a documentação e **um ciclo real de uso no app** rodando em `http://localhost:5173`, viewport 375×812 (formato do Galaxy S23 Ultra usado em campo), com sessão zerada (localStorage limpo) para reproduzir a primeira visita de um novato. Os números abaixo foram **medidos no browser**, não estimados.

---

## 1. Diagnóstico

### 1.1 Eixo "fácil para novatos"

| # | Achado medido | Evidência |
|---|---|---|
| **N1** | **O intake tem 5.352 px de altura no mobile (~6,6 telas de rolagem)** antes do botão "Continuar para o guia" (y=5134). A seção `<details id="scope-advanced">` ([index.html:657](../index.html)) nasce com o atributo `open` e sozinha custa **2.394 px** (45% da página): fechada, a página cai para 2.958 px. Um novato rola por ~20 módulos com seletores de quantidade que ele ainda não entende, antes de achar o botão principal. | Medido: `document.body.scrollHeight` 5352 → 2958 ao fechar o details. |
| **N2** | **Sessão nova nasce em "Lista livre", não no "Guiado".** `createSession` grava `guideViewMode: 'list'` ([session.js:309](../js/domain/session.js)). O primeiro contato de um novato é uma lista seca de 25 pontos "Pendente", não o passo-a-passo ilustrado (croqui, "Como:", exemplo visual) que é o modo desenhado para leigo. | Verificado: sessão zerada → guia abre na Lista livre. |
| **N3** | **Três banners empilhados no topo na primeira visita:** `#multi-tab-banner` + `#pwa-update-banner` + `#onboarding-banner` apareceram juntos no walkthrough — antes de qualquer conteúdo. Cada um tem lifecycle próprio em [banners.js](../js/app/shell/banners.js) / [pwa.js](../js/app/shell/pwa.js) / domShell; não há coordenação. | Verificado: os 3 visíveis simultaneamente. |
| **N4** | **Tolerância de spread bloqueia o novato sem saída.** Leituras 3200/3210/3195 numa parede de 3,2 m (spread 15 mm — dispersão normal para leigo de trena) → `needsRecollect`, `asBuiltMm: null`, status `recollect`. Não existe "aceitar assim mesmo": ou o usuário reconverge para ≤5 mm, ou o ponto fica travado em "Recoleta" para sempre. A tolerância default (5 mm) é adequada ao laser D9 Pro, não à trena — e o formulário **já tem** o seletor de instrumento, que hoje não influencia nada. | Verificado: measure gravada com `asBuiltMm: null`, `status: "recollect"`. |
| **N5** | **A revisão mostra a mesma pendência três vezes:** painel "Pendências" (20 linhas clicáveis, topo), "O que falta (checklist)" (25 linhas com "→ ir ao guia") e a tabela de medidas (25 linhas "Pendente"). No mobile isso é rolagem tripla pelo mesmo dado. | Verificado na revisão com 0/25. |
| **N6** | **Formulário "Zonas de projeto" usa `<select multiple>` com a dica "Segure Ctrl/Cmd para várias"** ([planningZonesView.js:146-161](../js/ui/planningZonesView.js)) — interação de desktop num app usado com o polegar, em obra. | Verificado no DOM da revisão. |

### 1.2 Eixo "robusto"

| # | Achado | Evidência |
|---|---|---|
| **R1** | **~3 semanas de trabalho não commitadas.** Último commit: `ba92012` de **2026-07-19**. Desde então: 169 arquivos staged (+34.221/−2.436) e mais 103 com mudanças não staged (+12.958/−4.701) — inclui o Modo Profissional inteiro, CI, PWA, auditorias. Um `git reset --hard` acidental, um disco com problema ou um clone perdido apaga tudo isso. Bônus: warnings LF/CRLF em ~100 arquivos (sem `.gitattributes`). | `git log -1` + `git diff --stat`. |
| **R2** | **Não existe backup exportável da biblioteca inteira.** Todos os ambientes vivem só no `localStorage` deste browser. Há snapshots (`sessionHistory`) e backup do índice (`backupLibraryIndex`) — mas ambos **dentro do mesmo `localStorage`**: limpar dados do site (ou o Android decidir fazê-lo sob pressão de disco) perde tudo. O export de sessão `.json` existente é 1 ambiente por vez, manual. | Verificado: nenhum `exportLibrary`/backup-arquivo em `export.js`/`sessionLibrary.js`/`fileAdapter.js`. |
| **R3** | **Banner "Outra aba atualizou este ambiente… 1 conflito(s) resolvido(s)" apareceu num fluxo de aba única** durante o walkthrough (nenhuma segunda aba aberta). O listener é `window.addEventListener('storage', …)` ([domShell.js:723](../js/app/shell/domShell.js)), que por especificação só dispara cross-tab — logo algo disparou reconcile indevido, e a mensagem alegou resolução de conflito em dado que não tinha conflito. Não confirmado como bug de campo; precisa de investigação com critério de saída claro. | Observado 2× no walkthrough. |

### 1.3 Eixo "efetivo"

| # | Achado | Evidência |
|---|---|---|
| **E1** | O perfil **"Essencial (campo rápido)" pede 25 pontos, dos quais 9 são pé-direito** (4 cantos + centro + 4 meios de parede, escalando com paredes). Para o *check* rápido que o perfil promete, é sobre-amostragem — o novato desiste no meio. Decisão de produto (ver F5), não bug. | Verificado: 25 pontos no funil do essential com 4 paredes. |
| **E2** | **Leitura por voz** (mãos ocupadas: trena + celular) segue pendente — já especificada em [PLANO-MELHORIAS-FUTURAS.md §7](./PLANO-MELHORIAS-FUTURAS.md#7-leitura-de-medida-por-voz). Referenciada aqui como fase oportunista, sem duplicar o plano. | — |
| **E3** | **Validação de campo A11Y/mobile** planejada e não executada — [PLANO-VALIDACAO-CAMPO-A11Y.md](./PLANO-VALIDACAO-CAMPO-A11Y.md). Executar **depois** das fases F1–F3 daqui (elas mudam DOM que os testes novos vão fixar). | — |

---

## 2. Regras que valem para todas as fases (do projeto, não negociáveis)

- **Sem chaves de i18n novas.** Texto novo é literal em pt-BR direto no código. Só reusar chave existente se um teste travar sem ela.
- **Sem modal bloqueante** (quebrou 21 specs no passado). Aviso novo usa o padrão de banner/alert não-bloqueante existente.
- **Sem `setTimeout` para foco e sem ler `document.activeElement`** em código de shell — testes mockam só os nós usados por `$`. `.focus()` síncrono logo após o render, guardado com `?.`.
- **Camadas:** `js/domain/` puro (0% DOM/storage/fetch) ← `js/ui/` (views puras) ← `js/app/` (único lugar com I/O).
- **Gate ao fim de cada fase:** `npm test && npm run lint && npm run typecheck && npm run audit && npm run coverage && npm run pwa:build && npm run pwa:check`. Baseline 2026-08-05: 925/925 verdes — qualquer vermelho é regressão deste plano.

---

## 3. Fases

### Fase F0 — Higiene do repositório (resolve R1) — **fazer antes de qualquer código**

Não é código do app; é proteger as 3 semanas de trabalho que só existem neste disco.

#### 0.1 — Commitar o trabalho acumulado

- **O quê:** criar um commit de checkpoint com TUDO (staged + unstaged). Não tentar fatiar em commits temáticos retroativos — o valor aqui é parar de ter 47 mil linhas fora do git, não ter histórico bonito.
- **Como:**
  ```bash
  git add -A
  git commit -m "checkpoint: modo profissional + MP-UX1..6, CI, PWA, auditorias jul/ago 2026"
  ```
- **Cuidado:** conferir antes com `git status` que `.env` **não** está na lista (deve estar no `.gitignore`; `.env.example` pode entrar).
- **Aceite:** `git status` limpo; `git log -1` mostra o checkpoint.

#### 0.2 — `.gitattributes` para acabar com os warnings CRLF

- **Arquivo:** `.gitattributes` (novo, raiz)
- **O quê:**
  ```
  * text=auto eol=lf
  *.png binary
  *.bat text eol=crlf
  ```
- **Como:** criar o arquivo, depois `git add --renormalize . && git commit -m "chore: .gitattributes (eol=lf)"`. Rodar o gate completo após — se algum teste comparar bytes de arquivo, ajustar o teste, não o atributo.
- **Aceite:** `git status` não emite mais warnings "LF will be replaced by CRLF".

#### 0.3 — Rotina mínima de commit (processo, não código)

- **O quê:** registrar em `docs/README.md` (seção curta "Fluxo de trabalho"): *"Ao fechar qualquer plano/fase com gate verde, commitar imediatamente. Nunca acumular mais de um dia de trabalho sem commit."*
- **Aceite:** parágrafo presente; cada fase deste plano termina com um commit próprio.

---

### Fase F1 — Primeiro contato enxuto (resolve N1, N2, N3)

#### 1.1 — Módulos e quantidades fechados por padrão

- **Arquivo:** `index.html` ([linha 657](../index.html))
- **O quê:** remover o atributo `open` de `<details id="scope-advanced" class="scope-advanced" open>`.
- **Como:** só remover o atributo. Não mexer em classes nem em JS — o usuário abre tocando no summary "Ajustar módulos e quantidades (opcional)". O resumo do perfil ("~25 pontos numéricos · 4 parede(s)…") fica fora do details e continua visível, então o novato sabe o que o perfil já ligou sem abrir nada.
- **Cuidado:** specs Playwright que clicam em checkboxes de módulo dentro de `#scope-advanced` podem falhar com o details fechado. Corrigir **no teste**: antes da interação, `await page.evaluate(() => { document.getElementById('scope-advanced').open = true; })` (ou clicar no summary). Não devolver o `open` ao HTML.
- **Aceite:** com sessão zerada e viewport 375×812, `document.body.scrollHeight` do intake < 3.100 px; abrir o summary mostra os módulos; gate verde.

#### 1.2 — Primeiro uso nasce no Guiado

- **Arquivos:** ponto do fluxo de **sessão nova** na camada app (procurar quem chama `createSession` — `js/app/sessionHelpers.js` e/ou `js/app/shell/libraryUi.js` `onNewSession`) + `js/domain/fieldPrefs.js` (só leitura).
- **O quê:** quando o onboarding ainda não foi concluído (`isOnboardingDone()` — chave `ONBOARDING_DONE_KEY` já existe em `fieldPrefs.js`), a sessão recém-criada deve nascer com `guideViewMode: 'wizard'` em vez de `'list'`.
- **Como:** **não** mudar `createSession` (domain puro, default `'list'` documentado e testado — mudar lá quebra testes de domínio e o comportamento de usuários existentes). Na camada app, logo após criar a sessão nova, se `!isOnboardingDone()` → aplicar `guideViewMode: 'wizard'` via o setter já usado pelo toggle de modo (procurar como o segmented-control do intake grava a troca — reusar o mesmo caminho, para o radio do intake refletir).
- **Também:** no texto de ajuda sob o seletor de modo no intake (o parágrafo "Guiado ⟷ Lista livre trocam a qualquer momento…"), acrescentar a frase: `Primeira vez? Comece no Guiado — ele mostra um exemplo ilustrado de cada ponto.`
- **Aceite:** com localStorage zerado, criar ambiente → seletor de modo mostra **Guiado** selecionado e o guia abre no passo-a-passo; com `asbuildo_onboarding_done_v1 = 1`, sessão nova continua nascendo em `'list'` (comportamento atual preservado para o dono). Teste novo cobrindo os dois casos.

#### 1.3 — Um banner de topo por vez

- **Arquivo:** `js/app/shell/banners.js` (+ os chamadores: `js/app/shell/pwa.js`, quem mostra `#onboarding-banner` no domShell)
- **O quê:** coordenador simples de banners de topo. Prioridade (maior primeiro): `multi-tab-banner` (integridade de dado) → `pwa-update-banner` → `onboarding-banner` → `expert-mode-suggest-banner`. Só o pendente de maior prioridade fica visível; dispensar/resolver um revela o próximo.
- **Como:** em `createBanners`, manter um `const pending = new Set()` e uma `renderTopBanners()` que percorre a lista de prioridade e aplica `classList.toggle('hidden', …)` — visível só o primeiro do set. Converter `showMultiTabBanner`/`dismissMultiTabBanner`/`showExpertModeSuggestBanner`/… para `pending.add/delete` + `renderTopBanners()`. Expor `requestTopBanner(id)`/`releaseTopBanner(id)` para `pwa.js` e o onboarding usarem em vez de mexer em `classList` direto. O texto do multi-tab continua sendo setado como hoje.
- **Cuidado:** `#file-protocol-banner` e os alerts inline de storage/quota ficam **fora** do coordenador (são contextuais, não de topo).
- **Aceite:** forçando as três condições (multi-tab + update + onboarding pendentes), só 1 banner visível; "Entendi" no multi-tab revela o de update; teste unitário do coordenador com DOM mockado mínimo (padrão `$` dos testes existentes).

---

### Fase F2 — Leituras que um novato consegue fechar (resolve N4)

**É a fase de maior impacto no "efetivamente usável em campo". Não pular.**

#### 2.1 — Tolerância ciente do instrumento

- **Arquivo:** `js/domain/consensus.js`
- **O quê:** função pura nova, exportada:
  ```js
  /**
   * Tolerância efetiva de spread: trena dispersa mais que laser.
   * 'tape' → max(base×3, 15 mm); 'd9' (laser) ou desconhecido → base.
   */
  export function resolveSpreadToleranceMm(baseToleranceMm, instrument) {
    const base =
      typeof baseToleranceMm === 'number' && Number.isFinite(baseToleranceMm) && baseToleranceMm >= 0
        ? baseToleranceMm
        : DEFAULT_TOLERANCE_MM;
    return instrument === 'tape' ? Math.max(base * 3, 15) : base;
  }
  ```
  Antes de escrever, **conferir os valores reais** que o campo `instrument` assume (grep por `instrument` em `sessionMeasures.js`/`guideHandlers.js` — o formulário tem "D9 Pro" e "Trena 5 m"; usar os literais reais, não adivinhar `'tape'`).
- **Quem chama:** o ponto da camada app que monta o `toleranceMm` passado a `finalizeTriple` (procurar em `js/app/controllers/guideMeasuresController.js` / `guideHandlers.js`) passa a chamar `resolveSpreadToleranceMm(settings.toleranceMm, instrumentoSelecionadoNoForm)`.
- **UI:** a mensagem de recoleta já imprime a tolerância usada (vem do result) — nada a mudar nela.
- **Aceite:** leituras 3200/3210/3195 (spread 15): com instrumento trena → `ok: true`; com D9 Pro (ou sem instrumento) → `needsRecollect` como hoje. Testes de ida e volta em `test/consensus.test.js` (base 5 → trena 15; base 10 → trena 30; base inválida → default).

#### 2.2 — Válvula de escape: "Aceitar assim mesmo"

- **Arquivos:** `js/domain/consensus.js` (nada), `js/domain/sessionMeasures.js`, `js/ui/guideView.js`, `js/app/shell/guideHandlers.js`, `js/domain/export.js`
- **O quê:** quando o spread excede a tolerância, além de "Refaça as 3 leituras" o usuário ganha um botão secundário **`Aceitar assim mesmo (marcar p/ conferir)`** que grava a medida usando a **mediana** como as-built e o **mínimo** como seguro, com flag explícita — o dado não é inventado, é aceito com ressalva registrada.
- **Como:**
  1. **`sessionMeasures.js`** — `recordTripleMeasure` (ou a função que grava o resultado de `finalizeTriple`; conferir o nome real) ganha `opts.acceptSpread = false`. Com `acceptSpread: true` e resultado `needsRecollect`, gravar: `asBuiltMm: result.medianMm`, `safeMm: result.minMm`, `finalMm: result.medianMm`, `status: 'ok'`, `needsRecollect: false`, e campo novo `spreadAccepted: true`. O normalizador de measure (onde `needsRecollect`/`notApplicable` são normalizados, [sessionMeasures.js:93-99](../js/domain/sessionMeasures.js)) ganha `spreadAccepted: Boolean(extra.spreadAccepted)` — default `false`, sem bump de schema (mesmo padrão de campos opcionais anteriores).
  2. **UI do guia** — no estado precisa-recoletar, renderizar o botão secundário junto do alerta de spread (classe `secondary`, `min-height: 44px`). Handler no shell chama o mesmo caminho de confirmação com `acceptSpread: true`.
  3. **Revisão/tabela** — na coluna Spread, quando `spreadAccepted`, exibir `15 mm (aceito)`; no checklist "O que falta", contar como OK.
  4. **Exports** — relatório humano e CSV: anotar `spread aceito` na linha (relatório) / coluna de status (CSV). JSON estruturado: incluir `spreadAccepted: true`.
- **Aceite:** spread 15 > tol 5 → botão aparece; clicar grava `asBuiltMm = mediana`, `spreadAccepted: true`, status OK; ponto sai das pendências; exports carregam a ressalva; medida re-registrada depois com spread ok limpa a flag. Testes em `test/consensus.test.js`/`test/session.test.js` (domínio) + export.

---

### Fase F3 — Revisão sem redundância, 100% tocável (resolve N5, N6)

#### 3.1 — Painel "Pendências" curto + link para o checklist completo

- **Arquivos:** `js/ui/reviewView.js` (`renderReviewPendenciesPanel`, [linhas 26-58](../js/ui/reviewView.js)), `index.html`
- **O quê:** o painel do topo passa a mostrar **no máximo 5** pendências (ordem atual) + um botão-link `Ver todas as N pendências ↓` que rola até a seção "O que falta (checklist)" — que continua sendo a lista exaustiva. Com ≤5, sem link. A tabela de medidas não muda.
- **Como:** em `renderReviewPendenciesPanel`, fatiar `pend.slice(0, 5)`; se `pend.length > 5`, append de um `<li>` com botão que faz `scrollIntoView({ block: 'start' })` no elemento da seção do checklist (localizar o id real do container que `renderMissingChecklist` preenche — grep `renderMissingChecklist` no shell — e usar esse id; se a seção não tiver id próprio, dar um).
- **Aceite:** com 25 pendências, painel do topo tem 6 `<li>` (5 + link); clicar no link deixa o checklist completo na viewport; com 3 pendências, sem link; testes de contagem no padrão DOM-mock dos testes de review existentes.

#### 3.2 — Zonas de projeto: checkboxes no lugar de `<select multiple>`

- **Arquivos:** `js/ui/planningZonesView.js` ([multiSelect, linhas 146-161](../js/ui/planningZonesView.js)) + o wiring que lê a seleção (procurar `zone-ms-` no shell/controllers)
- **O quê:** trocar cada `<select multiple>` ("Medidas de largura/altura/profundidade", "Obstáculos") por um `<fieldset id="zone-ms-{name}">` com uma `<label>` por medida contendo `<input type="checkbox" value="{id}">` — alvo de toque ≥44 px, rolável (`max-height: ~200px; overflow-y: auto` quando a lista passa de ~6). Remover a dica "Segure Ctrl/Cmd para várias".
- **Como:** manter o id `zone-ms-${name}` no fieldset para o wiring achar o container. Atualizar o leitor da seleção de `[...select.selectedOptions].map(o => o.value)` para `[...fieldset.querySelectorAll('input:checked')].map(i => i.value)`. Edição de zona existente: marcar `checked` nos ids já selecionados (hoje é `selected` na option — mesma lógica).
- **Aceite:** nenhum `<select multiple>` restante em `js/ui/planningZonesView.js`; criar zona marcando 2 larguras por toque funciona; editar zona preserva as marcações; testes existentes de zonas ajustados; nenhum alvo <44 px no formulário.

---

### Fase F4 — Dados que sobrevivem ao browser (resolve R2, R3)

#### 4.1 — Backup exportável de todos os ambientes

- **Arquivos:** `js/domain/sessionFile.js` (funções puras), `js/app/adapters/fileAdapter.js` (download/import), `js/ui/recoveryView.js` + wiring (`js/app/shell/libraryUi.js`), `index.html` (Central de recuperação)
- **O quê:** botão **`Baixar backup (todos os ambientes)`** na Central de recuperação — um único `.json` com todas as sessões da biblioteca, **sem mídia por padrão** (mesmo default do export de sessão; checkbox `Incluir fotos` opcional). E o caminho de volta: **`Restaurar backup…`** que importa o arquivo, adicionando cada sessão como ambiente novo (nunca sobrescreve os existentes — mesmo padrão "restaurar como novo" dos snapshots).
- **Como:**
  1. **`sessionFile.js`** — `buildLibraryBackup(sessions, { includeMedia = false })` → `{ kind: 'asbuildo_library_backup', schemaVersion: <o mesmo SESSION_SCHEMA_VERSION>, exportedAt, sessions: [...] }`, reaproveitando a serialização (e o strip de mídia) do export de sessão única já existente. `parseLibraryBackup(json)` valida `kind`, versão e devolve a lista (rejeita malformado com `{ ok: false, reason }`, padrão union do projeto).
  2. **`fileAdapter.js`** — download do blob (mesmo mecanismo do export de sessão; respeitar `MAX_SESSION_IMPORT_BYTES` no import, por arquivo total).
  3. **Restaurar** — para cada sessão do backup, passar pelo **mesmo pipeline de import/sanitize** da importação de sessão única (hydrate + sanitize de mídia + id novo), então salvar na biblioteca. Relatar no fim: `N ambientes restaurados como novos.` em banner de sucesso não-bloqueante.
- **Aceite:** com 3 ambientes na biblioteca, baixar backup → JSON com 3 sessões e zero `data:image` (sem o checkbox); restaurar o mesmo arquivo → biblioteca com 6 (3 novos, títulos preservados); arquivo malformado → erro amigável, biblioteca intacta; testes de domínio para build/parse (roundtrip, mídia opt-in, malformado) + teste do fluxo no padrão dos testes de recovery existentes.

#### 4.2 — Lembrete de backup (não-bloqueante)

- **Arquivos:** `js/domain/fieldPrefs.js` (chave nova `asbuildo_last_backup_at_v1` + helpers puros `getLastBackupAt`/`setLastBackupAt`), `js/app/shell/libraryUi.js` (setar ao baixar backup), banner na revisão
- **O quê:** ao entrar na **revisão**, se existir ≥2 ambientes na biblioteca e (nunca houve backup OU o último faz >30 dias), mostrar alert `warn` inline (região de mensagens da revisão, **não** banner de topo): `Seus N ambientes existem só neste navegador. Baixe um backup na Central de recuperação.` Dispensável na sessão (não persistir dispensa — reaparece na próxima visita à revisão se seguir sem backup).
- **Aceite:** condição verdadeira → aviso visível na revisão; baixar backup → some e só volta após 30 dias; com 1 ambiente, nunca aparece; teste unitário dos helpers de data (injetar `now`, sem `Date.now()` solto no domain — padrão do projeto).

#### 4.3 — Investigar o falso "Outra aba atualizou" (diagnóstico, com saída definida)

- **Arquivos:** `js/app/controllers/libraryController.js` (`onStorageSync`, [linhas 70-102](../js/app/controllers/libraryController.js)), `js/app/adapters/storageAdapter.js`
- **Contexto:** o listener é `window.addEventListener('storage', …)`, que por spec só dispara em **outra** aba — mas o banner (inclusive a variante "1 conflito(s) resolvido(s)") apareceu 2× num fluxo de aba única durante o walkthrough deste plano. Ou existe um segundo contexto real (prerender/bfcache/SW-window?) ou o reconcile roda por outro gatilho e acusa conflito de uma escrita própria.
- **O quê (nesta ordem):**
  1. Reproduzir: aba única, limpar localStorage, adicionar foto + 1 medida, observar. Logar em `onStorageSync` o `ev?.key`/`ev?.url` e comparar `updatedAt` local × storage.
  2. Se o evento vier de contexto próprio (url igual, escrita própria): ignorar eventos cuja escrita foi originada pela própria aba — manter um marcador de "última escrita própria" (chave+valor hash) no `storageAdapter` e descartar o evento correspondente.
  3. Se não reproduzir em 3 tentativas: registrar no doc de dívidas como não-reproduzido com os passos tentados, e **rebaixar a variante com merge** para só mostrar o banner quando `rec.merge.hadMeasureMerge` E os valores divergirem de verdade (hoje qualquer reconcile no mesmo id conta "conflito resolvido" mesmo quando os dois lados são idênticos — conferir `mergeSessionBodies` e, se for o caso, não anunciar conflito de conteúdo igual).
- **Aceite:** ou fix com causa raiz + teste de regressão, ou registro em `DIVIDAS-RESIDUAIS.md` com repro tentada + o refinamento do item 3 aplicado. Em ambos os casos: uso normal de aba única não exibe mais o banner.

---

### Fase F5 — Decisões de produto (propor, não impor — travar só com OK do dono)

Nenhuma tarefa executável aqui; são recomendações para o dono decidir. Quando decididas, viram tarefas no padrão das fases acima.

| # | Decisão | Resolução (dono, 2026-08-05) |
|---|---|---|
| **D1** | **Essencial mais essencial (E1):** o perfil pedia 9 pontos de pé-direito. | ✅ **Feito.** `isStepActive` (`js/domain/profiles.js`) restringe o essencial a `ceiling_center` + `ceiling_corner_1`/`_3` (2 cantos opostos), sem meios de parede; demais perfis intactos. **25 → 19 pontos.** Descrição do perfil atualizada. Travado por `test/profiles.test.js` (4 casos, incl. regressão dos outros perfis e o caso de 3 paredes). |
| **D2** | **Guiado × Lista livre — unificar ou manter** (aberta desde 2026-07-31). | **Manter os dois, decisão adiada de propósito.** A F1.2 (novato nasce no Guiado, veterano na Lista livre) tirou a pressão: cada público já cai no modo certo sozinho. Reavaliar só com feedback de uso real em campo — unificar agora seria decidir sem dado. |
| **D3** | **Tolerância base configurável por perfil de usuário** (além do instrumento da F2.1). | **Não fazer agora.** A F2 (tolerância por instrumento + "Aceitar assim mesmo") cobre o caso real; só reabrir se o campo mostrar que não basta. |

---

### Fase F6 — Oportunista

- **Leitura por voz — ✅ feito 2026-08-05.** `js/domain/voiceInput.js` (`speechToReading`, puro, delega em `parseUserLinear`) + `onVoiceReadingDom` em `guideHandlers.js` + `#btn-voice-reading` no formulário. Preenche a **primeira leitura vazia**; usa as 3 alternativas do reconhecedor (a 1ª hipótese erra muito em obra); botão some onde a API não existe; nunca inventa número. 10 testes em `test/voice-input-parsing.test.js`; fluxo verificado no browser com reconhecedor sintético. Escrita completa em [PLANO-MELHORIAS-FUTURAS.md §7](./PLANO-MELHORIAS-FUTURAS.md#7-leitura-de-medida-por-voz).
- **Validação de campo A11Y/mobile — ✅ feito 2026-08-05.** [PLANO-VALIDACAO-CAMPO-A11Y.md](./PLANO-VALIDACAO-CAMPO-A11Y.md) executado: 2 gates novos no CI (`a11y-mobile-field`, `a11y-landmarks`) + checklist humano em [VALIDACAO-CAMPO-A11Y.md](./VALIDACAO-CAMPO-A11Y.md). Os gates acharam 3 gaps reais (sem `<main>`, 22 info-tips sem nome acessível, `#measure-msg` não anunciado), todos corrigidos. **Resta a passada humana** com leitor de tela e aparelho em obra — procedimento pronto, sem código pendente.

---

## 4. Testes por fase (escrever junto da fase, não no fim)

| Arquivo | Fase | Casos novos |
|---|---|---|
| `test/intake-first-run.test.js` (novo, Playwright) | F1 | details fechado por padrão + altura da página; sessão zerada nasce em wizard; onboarding feito → nasce em list; 1 banner de topo por vez |
| `test/consensus.test.js` | F2 | `resolveSpreadToleranceMm` (trena/laser/base inválida); aceite de spread grava mediana + flag; re-registro limpo zera flag |
| teste de review existente (contagens) | F3 | painel curto 5+link / sem link com ≤5; zonas por checkbox (criar/editar) |
| `test/library-backup.test.js` (novo) | F4 | roundtrip build/parse; mídia só com opt-in; malformado rejeitado; restaurar duplica como novos; helpers de lembrete com `now` injetado |
| regressão F4.3 | F4 | conforme resultado da investigação |

**Gate ao final de cada fase** (e commit imediato após o gate verde — F0.3):

```bash
npm run pwa:build && npm test && npm run lint && npm run typecheck && npm run audit && npm run coverage && npm run pwa:check && npm run format:check
```

> **`pwa:build` vem primeiro — armadilha real, encontrada ao executar a F6.**
> `test/pwa-offline.test.js` recarrega o app **offline** usando o `sw-precache.js`
> que está **no disco**. Um módulo novo em `js/` (ex.: `js/domain/voiceInput.js`)
> não está nesse manifesto até `pwa:build` rodar, e o teste falha com "falha de
> módulo" — sintoma que não aponta para a causa. Rodando `pwa:build` antes, o
> gate reflete o estado real. Se você acrescentou arquivo em `js/`, **commite o
> `sw-precache.js` regenerado junto**.

---

## 4b. Revisão adversarial pós-entrega (2026-08-05)

Depois das fases, rodou-se (a) a **jornada completa de um novato** no browser real (localStorage zerado, 375×812) e (b) uma **revisão adversarial multi-lente** do diff. Resultado: **9 defeitos reais corrigidos**, 12 achados descartados por refutação. Nenhum era regressão de teste — a suíte estava verde o tempo todo; foram encontrados por uso real e por leitura cética.

| # | Defeito | Origem | Correção |
|---|---|---|---|
| 1 | **Remedir ponto já OK com spread alto era descartado em silêncio** — o app dizia "Refaça as 3 leituras" e mantinha o valor anterior marcado OK | pré-existente (merge) | `pickMeasureEntry`: entre duas ações reais do usuário decide o `updatedAt`, não a completude; completude só quando um lado nunca foi tocado |
| 2 | **Leitura por voz truncava número composto** — "2 metros e 65" virava 2.000 mm com mensagem de sucesso; erro determinístico → spread 0 → consenso aprovava | F6 (novo) | `speechToReading` recusa quando sobra dígito ou número por extenso na frase |
| 3 | **"Aceitar assim mesmo" era desfeito ao navegar** — o autosave regravava os mesmos campos e devolvia o ponto para recoleta | F2 (novo) | autosave não regrava quando o formulário só espelha a entrada gravada |
| 4 | **Apagar uma leitura e navegar destruía a medida boa** (as-built, seguro, 3 leituras e instrumento) | pré-existente | autosave só dispara com as 3 leituras preenchidas; `instrument` preservado em leitura inválida |
| 5 | **Backup perdia títulos renomeados e projetos** (vivem só no índice, não no corpo) | F4 (novo) | `libraryMeta` no arquivo + reaplicação no restore |
| 6 | **Restore dizia "N de N restaurados" em verde mesmo com fotos removidas por cota** | F4 (novo) | conta `photoStripped` e avisa em vermelho |
| 7 | **Restore criava ambiente fantasma "Sem nome"** em navegador zerado | F4 (novo) | `sessionHasContent` antes de salvar a sessão ativa |
| 8 | **Sair do Modo Profissional escondia todo o percurso sem aviso** (nada é apagado, mas some da tela) | pré-existente | confirmação explícita + texto do intake corrigido |
| 9 | **Onboarding sobrescrevia padrões já ajustados e não tinha saída** | pré-existente | diálogo semeado com os valores atuais + botão "Agora não" |

Testes de regressão para 1, 2, 3, 4, 5 e o erro amigável do arquivo trocado.

---

## 5. Fora de escopo (deliberado — não crescer para cá)

- Reabrir qualquer item do [PLANO-UX-MODO-PROFISSIONAL.md](./PLANO-UX-MODO-PROFISSIONAL.md) (entregue) ou o fora-de-escopo dele.
- mm por visão/IA, CAD editável, Bluetooth, backend nuvem, certificação ABNT — fronteiras já fechadas do produto.
- D-S5 (sync LAN) — segue não priorizado até pedido explícito.
- Tradução dos textos novos (projeto é pt-BR only — decisão registrada).
- Refazer o onboarding em tour multi-passo — o banner de 4 preferências existente atende; F1 só o coordena.

---

## 6. Ordem sugerida de entrega

| Fase | Resolve | Esforço | Por quê nessa ordem |
|---|---|---|---|
| **F0** | R1 | minutos | Zero risco e protege todo o resto; pré-condição para trabalhar com segurança |
| **F1** | N1, N2, N3 | pequeno | Maior ganho por linha para o novato (2.400 px de rolagem a menos, modo certo, 1 banner) |
| **F2** | N4 | médio | O bloqueio de spread é o que trava um novato de verdade no campo |
| **F3** | N5, N6 | pequeno/médio | Revisão tocável e sem triplicação |
| **F4** | R2, R3 | médio | Backup real fora do browser + banner fantasma |
| **F5** | E1, decisões | — | Só com OK do dono |
| **F6** | E2, E3 | oportunista | Planos já existentes, executar como estão |

Voltar ao [índice de documentação](./README.md).
