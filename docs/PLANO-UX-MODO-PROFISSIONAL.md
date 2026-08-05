# Plano — Revisão de UX/navegação do Modo Profissional

**Status:** ✅ **implementado e validado** (2026-08-05) — MP-UX1…MP-UX6 completas. Gate cheio (`npm test && npm run lint && npm run typecheck && npm run audit && npm run coverage && npm run pwa:build && npm run pwa:check`) verde: 925/925 testes (72 novos: domínio, controller, export, a11y, Playwright). Fora de escopo (§5) permanece fora.
**Alvo de execução:** LLM implementador simples (Sonnet). Cada tarefa abaixo é auto-contida: diz o arquivo, o que mudar, como, e o critério de aceite. Executado **em ordem** — as fases dependem da anterior.
**Contexto:** `docs/PLANO-MODO-PROFISSIONAL.md` (o modo em si, entregue em 2026-08-04) e `docs/DOCUMENTACAO.md` §2 (modos de captura).

> **Origem:** o dono do produto reportou que o Modo Profissional — o carro-chefe — "ainda está confuso". Esta auditoria percorreu **um ciclo completo de uso** (intake → 4 paredes → 1 porta → fechar perímetro → revisão) no app real rodando em `http://127.0.0.1:5173`, com viewport de celular (375×812, o formato do Galaxy S23 Ultra usado em campo), medindo posições reais em pixels e conferindo cada achado no código. Os números abaixo são medidos, não estimados.

---

## 1. Diagnóstico

### 1.1 O achado central: o modo inteiro fica embaixo da tela errada

No Modo Profissional o painel do guia renderiza, de cima para baixo:

| Ordem | Bloco | Altura medida |
|---|---|---|
| 1 | cabeçalho + `#guide-progress` | 64 px |
| 2 | `#session-photos-strip-guide` (fotos) | 274 px |
| 3 | **`#free-guide-list`** (lista reaproveitada) | 1021 px |
| 4 | **`#pro-guide-view`** (o construtor da sequência) | 661 px → **1417 px com 4 paredes** |

Isso vem literalmente da ordem do DOM em [index.html:846-848](index.html:846): `#free-guide-list` está declarado **antes** de `#pro-guide-view`.

Consequência medida, em viewport de 812 px de altura:

| Estado | Página | `+ Adicionar parede` em | Rolagem até a ação principal |
|---|---|---|---|
| sequência vazia | 2875 px | y = **2243** | **2,8 telas** |
| 4 paredes, 1 porta | 3630 px | y = **3100** | **3,8 telas** |

Cada parede acrescenta ~238 px à timeline, então **quanto mais o levantamento avança, mais longe fica o botão que o usuário mais aperta**. Em campo, com o celular numa mão e o laser na outra, isso é o problema número um.

### 1.2 Achados confirmados, por severidade

#### P0 — quebram o fluxo

| # | Achado | Evidência |
|---|---|---|
| **P0-1** | Construtor da sequência renderiza depois da lista estática e das fotos. | Medições da §1.1. |
| **P0-2** | Ao confirmar o comprimento da parede, a pergunta do ângulo **fica fora da tela**. `onFieldConfirmDom` chama `api.scrollToTop()` ([guideHandlers.js:580-588](js/app/shell/guideHandlers.js:580)), mas o picker é renderizado dentro de `#pro-guide-view`, em y=1816. | Medido: `scrollY = 0`, `.pro-turn-picker` em y=1816. O usuário vê a faixa de fotos e acha que nada aconteceu. |
| **P0-3** | Os chevrons `‹ ›` da barra de polegar navegam o **array estático inteiro** em modo pro. `btn-prev`/`btn-next` são escondidos ([guideHandlers.js:295-296](js/app/shell/guideHandlers.js:295)), mas os gêmeos `btn-field-prev`/`btn-field-next` ([domShell.js:800-801](js/app/shell/domShell.js:800)) continuam ligados a `onPrevDom`/`onNextDom`. | Medido: a partir de "Parede 4 — comprimento", 6 toques em `‹` percorreram Parede 3 → Parede 2 → Parede 1 → Pé-direito padrão → Conferir esquadro → Soleira 1. A `proActiveCreationQueue` é abandonada em silêncio. |
| **P0-4** | `#point-map` / `#step-nav` continuam visíveis no formulário do modo pro e mostram dados sem sentido. `hideStepNav` só cobre `list`+`form` ([guideHandlers.js:156](js/app/shell/guideHandlers.js:156)). | Medido: `"A. Planta baixa / Esquadro 1–2 · B. Alturas 3–7 · C. Aberturas 4–6 · A. Planta baixa 8–8"` — faixas sobrepostas, seção duplicada — e o contador `"A. Planta baixa · ponto 8 de 8"` num modo cujo total é ilimitado por definição. |
| **P0-5** | **`Desfazer` recicla as leituras do item apagado.** `undoLastProItem` ([proSequence.js:187](js/domain/proSequence.js:187)) só corta o array; `session.measures['pro_wall_4_length']` sobrevive, e `nextWallOrder` ([proSequence.js:83](js/domain/proSequence.js:83)) reemite `order = 4`. | Medido: desfazer Parede 4 (2.400 mm) e tocar `+ Adicionar parede` abriu o formulário **já preenchido com 2400/2400/2400** e a caixa de as-built já mostrando "Comprimento Parede 4: 2.400 mm". Em campo isso grava a medida errada em silêncio. |

#### P1 — escopo poluído (a lista ao lado da sequência)

| # | Achado |
|---|---|
| **P1-1** | `ceiling_center` ("Pé-direito — centro do ambiente") **duplica** `pro_ceiling_height_default` ("Pé-direito padrão do ambiente"). Os dois aparecem pendentes na revisão, com o mesmo procedimento de medição. |
| **P1-2** | `threshold_1_*` (Soleira) fica **órfão**: `PRO_EXCLUDED_CATALOG_ID_PATTERNS` ([proSequence.js:551](js/domain/proSequence.js:551)) filtra `^door_\d+_` mas não `^threshold_\d+_`; e o checkbox do módulo `door` é escondido em modo pro (`PRO_MANAGED_MODULE_IDS`, [scopeControls.js:260](js/app/shell/scopeControls.js:260)), então **não existe UI nenhuma para desligar**. Resultado: 3 pontos permanentemente pendentes, checklist nunca chega a 100%. |
| **P1-3** | `diagonal_1`/`diagonal_2` ("Diagonal do ambiente") pressupõem retângulo. Num polígono livre de N lados com ângulos reais não existe "a diagonal do ambiente" — e o papel de conferência já é feito pelo desvio de fechamento. |
| **P1-4** | `#free-guide-list` e `#pro-guide-view` aparecem colados, **sem título nenhum separando os dois**, e cada um termina num botão quase homônimo: `+ Adicionar elemento a medir` (lista) e `+ Adicionar elemento` (sequência). |
| **P1-5** | A descrição do perfil no intake ainda promete o que o modo pro não entrega ali: *"Checklist curto: paredes, larguras, diagonais, pé-direito, portas e janelas"* — contradizendo o `#cfg-profile-pro-note` que fica logo acima. |

Quantificado (sequência com 4 paredes + 1 porta, contando só medidas estáticas que sobram na lista):

| Perfil | Estáticos restantes | Dos quais ruído (`diagonal_1/2`, `ceiling_center`, `threshold_1_*`) |
|---|---|---|
| essential | 6 | **6 de 6** |
| kitchen | 6 | **6 de 6** |
| generic | 21 | 6 |
| bathroom | 29 | 6 |
| living | 31 | 6 |

Nos dois perfis mais usados em campo, **100% do que sobra na lista é ruído**.

#### P2 — sinal geométrico e confiabilidade do dado

| # | Achado |
|---|---|
| **P2-1** | O picker pergunta **a deflexão do percurso**, não o ângulo do canto. `walkProSequence` faz `heading += ±turnDeg` ([proSequence.js:446](js/domain/proSequence.js:446)). Num canto interno de 135° a resposta correta é **45°**. Quem está em campo com goniômetro/esquadro lê 135 e digita 135 → planta errada, sem aviso (o único aviso existente é "perto de 180° pode ser sentido errado"). Em canto reto os dois valores coincidem (90), então o erro só aparece justamente nos ambientes fora de esquadro — que são a razão de existir do modo. |
| **P2-2** | **Parede sem leitura no meio do percurso gera prévia ERRADA, não parcial.** O `continue` em [proSequence.js:429](js/domain/proSequence.js:429) pula também a atualização do heading. Medido com 3200/—/3200/2400: P3 herda heading 90° em vez de 180°, e os vértices saem `(3200,0) (3200,3200) (800,3200)` em vez do retângulo. O rodapé só diz "prévia parcial". |
| **P2-3** | Aberturas na planta usam marca fixa de 240 mm (`HALF_MARK_MM = 120`, [proPlanView.js:93](js/domain/proPlanView.js:93)). Uma porta de correr de 2.400 mm e uma janela de 600 mm desenham idênticas, apesar da largura real já estar disponível em `o.dimsMm.width`. |
| **P2-4** | "Fechar perímetro" **não confirma sucesso**. Medido: ao apertar, o rodapé "Perímetro ainda não fechado" some e nada aparece no lugar. O "desvio 0 mm ✓" só existe na revisão, telas adiante. |
| **P2-5** | **Os ângulos de giro não saem em nenhum export.** `grep turnDeg` só encontra `proSequence.js`, `proGuideView.js`, `proSequenceController.js` e `guideHandlers.js` — nada em `export.js`. O relatório humano, o CSV, o DXF e o CAD-JSON entregam uma lista de comprimentos de parede **sem os ângulos**, ou seja, a forma do ambiente é irreconstruível fora do app. É justamente o dado que o modo existe para coletar. |
| **P2-6** | **Perímetro total e área nunca aparecem.** `walkProSequence` calcula `perimeterMm` internamente ([proSequence.js:450](js/domain/proSequence.js:450)) e joga fora; área não é calculada em lugar nenhum. Marceneiro quer perímetro (rodapé/moldura) e área (piso) em toda visita. |

#### P3 — acabamento

| # | Achado |
|---|---|
| **P3-1** | Nenhum indicador de "você está no Modo Profissional": o segmented-control é escondido ([guideHandlers.js:263](js/app/shell/guideHandlers.js:263)), `#guide-heading` fica fixo em "2 · Medir", e o painel de ajuda `#info-guide-mode` só explica Guiado/Lista livre. |
| **P3-2** | Na revisão, quando `pro_ceiling_height_default` está pendente, as elevações viram **N caixas de erro idênticas** ("Parede N: sem pé-direito ainda…") — medido: 4 paredes → 4 caixas — e nenhuma leva à correção. |
| **P3-3** | As SVGs de planta/elevação fixam paleta escura (`#1a2332`, `#e8eef6`) e ignoram o **Modo sol** (`body.sun-mode`, [styles.css:1235](css/styles.css:1235)), o tema branco de alto contraste feito exatamente para leitura sob sol de obra. |
| **P3-4** | Pickers sem foco nem `aria-live`: `renderProGuideView` troca o `innerHTML` inteiro ([proGuideView.js:243](js/ui/proGuideView.js:243)) e nada recebe foco. Somado ao P0-2, o estado "esperando sua resposta" é invisível para todo mundo, incluindo leitor de tela. |
| **P3-5** | Chips de sub-detalhe com alvo de 36 px (`.pro-chip-add`/`.pro-chip-edit`, [styles.css:2237](css/styles.css:2237)) contra os 44 px do resto do app. |
| **P3-6** | Timeline com 6 botões por parede sempre abertos — medido: **24 botões** só com 4 paredes. |
| **P3-7** | O picker de parede-anfitriã é lista de texto puro, sem referência à planta que está logo acima com P1…Pn rotulados. |
| **P3-8** | A fila de criação de abertura encadeia 3 campos (posição → largura → altura) **sem dizer quantos faltam**. |
| **P3-9** | A IA de escopo não tem consciência do modo: `applyAnalysisToSession` ([aiScope.js:329](js/domain/aiScope.js:329)) grava `quantities.wall/door/window` que em modo pro são invisíveis no intake — o usuário confirma um diff que não consegue ver nem desfazer. |
| **P3-10** | `Desfazer` não reabre o perímetro: `proSequenceClosed` continua `true` depois de remover uma parede da sequência fechada. |

---

## 2. Alvo de UX (o que construir)

Tela do guia em Modo Profissional, depois de todas as fases:

```
┌ 2 · Medir  ·  [ Modo Profissional ]                    ┐   ← P3-1
│ Concluídos 7 de 11 pontos          ▓▓▓▓▓▓░░░░          │
├────────────────────────────────────────────────────────┤
│ ┌──────────── PLANTA AO VIVO (SVG) ─────────────────┐  │   ← #pro-guide-view
│ │        P2 · 2.400                                  │  │      MOVIDO PARA CIMA
│ │   P3 · 3.200      ▭       P1 · 3.200  ●entrada    │  │
│ └────────────────────────────────────────────────────┘  │
│ 4 paredes · 1 abertura · perímetro 11,20 m ·           │   ← P2-6
│ área 7,68 m² · fechado, desvio 0 mm ✓                  │   ← P2-4
├────────────────────────────────────────────────────────┤
│ Percurso                                               │
│ ▸ Parede 1 · 3.200 mm · canto 90°                      │   ← colapsado (P3-6)
│ ▸ Porta 1 · na Parede 1, a 800 mm · 800 × 2.100        │
│ ▾ Parede 4 · 2.400 mm · canto 90°        (último)      │
│     [+ Pé-direito próprio] [+ Rebaixo] [+ Prumo]       │
│     [Editar comprimento] [Editar canto] [Desfazer]     │
├────────────────────────────────────────────────────────┤
│ Outras medidas do ambiente (fora do percurso)          │   ← #free-guide-list
│ ⚠ Pé-direito padrão do ambiente — pendente             │      com título (P1-4)
│ ▸ Preparação e segurança                               │
│ ▸ …                                                    │
└────────────────────────────────────────────────────────┘
╔════════════════════════════════════════════════════════╗
║  [ + Parede ]   [ + Elemento ]   [ Fechar perímetro ]  ║   ← barra FIXA (P0-1)
╚════════════════════════════════════════════════════════╝
```

Três princípios que resolvem a maior parte do "confuso":

1. **A sequência é o modo.** Ela vem primeiro na tela; a lista estática é o apêndice, e ganha um título que diz isso.
2. **A ação principal nunca rola para fora.** Barra fixa inferior, mesmo padrão do `#field-action-bar` que já existe.
3. **Nada de pergunta invisível.** Todo picker rola para si mesmo, recebe foco e é anunciado.

---

## 3. Fases

Regras que valem para todas as fases (do projeto, não negociáveis):

- **Sem chaves de i18n novas.** Texto novo é literal em pt-BR direto no código. Só reusar chave existente se um teste travar sem ela.
- **Sem modal bloqueante.** Aviso novo usa o padrão de banner/`alert` não-bloqueante já usado no app.
- **Sem `setTimeout` para foco e sem ler `document.activeElement`** em código de shell — vários testes mockam só os nós usados por `$`, não um `document` completo. Chamar `.focus()` de forma síncrona logo após o render.
- **Camadas:** `domain` puro ← `ui` ← `app`. `proSequence.js` é módulo folha: só pode importar `elementCatalog.js` e `floorPlanLayout.js`.
- Rodar `npm run lint && npm run typecheck` ao fim de cada fase.

---

### Fase MP-UX1 — Ordem da tela e barra fixa (resolve P0-1, P0-2, P1-4)

**Maior ganho por linha alterada. Fazer primeiro.**

#### 1.1 — Mover o construtor para cima da lista

- **Arquivo:** `index.html`
- **O quê:** trocar a ordem dos dois `<div>` em [index.html:846-848](index.html:846), de modo que `#pro-guide-view` venha **antes** de `#free-guide-list`.
- **Cuidado:** os dois continuam com `class="… hidden"` no HTML; quem controla visibilidade é `renderGuidePanel()`. Não mexer nas classes.
- **Aceite:** em Modo Profissional com 4 paredes, `document.getElementById('pro-guide-view').getBoundingClientRect().top + scrollY` < `… ('free-guide-list') …`. No Modo Lista livre nada muda (o `#pro-guide-view` fica `hidden`).

#### 1.2 — Título separando as duas regiões

- **Arquivos:** `index.html`, `js/app/shell/guideHandlers.js`
- **O quê:** criar `<h3 id="pro-other-measures-heading" class="hidden">Outras medidas do ambiente (fora do percurso)</h3>` imediatamente **antes** de `#free-guide-list`. Em `renderGuidePanel()`, mostrar só quando `showPro` for `true` (`classList.toggle('hidden', !showPro)`), junto do toggle que já existe para `#free-guide-list`.
- **Também:** em `js/ui/proGuideView.js`, `renderMain()`, colocar `<h3 class="pro-section-heading">Percurso</h3>` logo antes de `<ul class="pro-timeline">`.
- **E:** renomear o botão `#pro-btn-add-opening` de `+ Adicionar elemento` para **`+ Porta / janela / nicho`**, para não colidir com o `+ Adicionar elemento a medir` da lista.
- **Aceite:** os dois títulos aparecem só em modo pro; os dois botões têm rótulos distintos.

#### 1.3 — Barra de ações fixa do Modo Profissional

- **Arquivos:** `index.html`, `css/styles.css`, `js/app/shell/guideHandlers.js`, `js/ui/proGuideView.js`
- **O quê:** criar `#pro-action-bar` em `index.html`, logo **depois** de `#field-action-bar` (dentro de `#panel-guide`), com `role="toolbar"` e `aria-label="Ações do percurso"`, contendo os três botões que hoje vivem em `.pro-actions`: `#pro-btn-add-wall`, `#pro-btn-add-opening`, `#pro-btn-toggle-close`.
- **CSS:** reusar integralmente o bloco `.field-action-bar` ([styles.css:1163](css/styles.css:1163)) — acrescentar `#pro-action-bar` ao mesmo seletor, ou criar `.pro-action-bar` copiando `position/left/transform/bottom/z-index/width/padding/background/border-top/box-shadow`. Botões com `min-height: 56px`.
- **Wiring:** `renderProGuideView()` passa a **não** renderizar mais o bloco `.pro-actions` dentro de `#pro-guide-view`; em vez disso, `renderGuidePanel()` cuida de `#pro-action-bar`:
  - visível quando `showPro === true` **e** `store.getState().proPendingAction` for nulo (durante um picker, a única ação válida é responder o picker);
  - escondido em todos os outros casos, inclusive `inProForm` (aí quem manda é o `#field-action-bar`).
  - `#field-action-bar` e `#pro-action-bar` **nunca** podem estar visíveis ao mesmo tempo — garantir isso no mesmo ponto onde `setFieldActionBarVisible(false)` já é chamado no branch `showPro`.
- **Estados dos botões:** manter as regras atuais — `#pro-btn-add-opening` desabilitado com 0 paredes; `#pro-btn-toggle-close` desabilitado com < 3 paredes e rótulo `Fechar perímetro` / `Reabrir perímetro`. Os textos de ajuda ("Insira ao menos 1 parede…", "Insira ao menos 3 paredes…") continuam dentro de `#pro-guide-view`.
- **Padding do corpo:** conferir se existe compensação de altura para o `#field-action-bar` fixo; se existir, aplicar a mesma ao `#pro-action-bar` para o último item da lista não ficar coberto.
- **Aceite:** com 8 paredes na sequência e a página rolada até o topo, os três botões continuam visíveis na viewport de 375×812.

#### 1.4 — Picker sempre visível e anunciado

- **Arquivos:** `js/ui/proGuideView.js`, `js/app/shell/guideHandlers.js`
- **O quê:** em `renderProGuideView()`, quando `ctx.pendingAction` não for nulo:
  1. envolver o picker em `<div class="pro-picker" role="group" aria-live="polite">` (o `<h4>` já existente vira o rótulo — ligar com `aria-labelledby`);
  2. logo após atribuir o `innerHTML`, chamar `host.scrollIntoView({ block: 'start' })` e `.focus()` **síncrono** no primeiro botão do picker (`.pro-turn-default` no picker de ângulo, senão o primeiro `.pro-picker-chip`/`.pro-picker-row`). Guardar com `?.` — em teste o nó pode não existir.
- **Em `guideHandlers.js`:** no branch pro de `onFieldConfirmDom` ([guideHandlers.js:580](js/app/shell/guideHandlers.js:580)), **remover** o `api.scrollToTop()`; o `scrollIntoView` do picker passa a mandar. Se `onProStepConfirmed` retornar `{ done: true }` sem `nextAction`, aí sim rolar para o topo (a sequência voltou a ser o topo da tela depois da 1.1).
- **Aceite:** confirmar o comprimento de uma parede deixa `.pro-turn-picker` dentro da viewport, com o chip padrão focado.

#### 1.5 — Cancelar no picker de ângulo

- **Arquivo:** `js/ui/proGuideView.js`, `renderTurnPicker()`
- **O quê:** o picker de ângulo é o único sem saída (`renderOpeningTypePicker` e `renderHostWallPicker` têm `.pro-picker-cancel`). Acrescentar o mesmo botão `Cancelar`. Como `addProWall` já grava `turnDeg: 90 / 'left'` por padrão ([proSequence.js:111](js/domain/proSequence.js:111)), cancelar só fecha o picker e mantém o padrão — texto do botão: **`Manter 90° esquerda`**, para deixar explícito o que fica.
- **Aceite:** cancelar o picker de ângulo volta à timeline com a parede registrada em 90° esquerda.

---

### Fase MP-UX2 — Navegação que não foge do modo (resolve P0-3, P0-4, P3-1, P3-8)

#### 2.1 — Esconder os chevrons da barra de polegar em modo pro

- **Arquivo:** `js/app/shell/guideHandlers.js`
- **O quê:** em `renderGuidePanel()`, junto do bloco que já esconde `btn-prev`/`btn-next` ([guideHandlers.js:295-296](js/app/shell/guideHandlers.js:295)), esconder também `btn-field-prev` e `btn-field-next` quando `mode === 'pro'` — em modo pro não existe "etapa anterior/próxima" linear.
- **CSS:** com os dois chevrons escondidos, `.field-bar-primary` já tem `flex: 1 1 auto` e ocupa a barra inteira. Conferir visualmente.
- **Guarda extra (defesa em profundidade):** no começo de `onNextDom()` e `onPrevDom()`, `if (getSession().guideViewMode === 'pro') return;`.
- **Aceite:** dentro do formulário de uma parede em modo pro, `btn-field-prev`/`btn-field-next` não estão visíveis; chamar `onNextDom()` programaticamente não muda `currentStepId`.

#### 2.2 — Esconder o mapa de pontos e o contador em modo pro

- **Arquivos:** `js/app/shell/guideHandlers.js`, `js/ui/guideView.js`
- **O quê:** em `renderGuideStep()`, ampliar o cálculo de `hideStepNav` ([guideHandlers.js:156](js/app/shell/guideHandlers.js:156)) para incluir `session.guideViewMode === 'pro'` (qualquer subview) — mesmo raciocínio já documentado ali para a Lista livre, e mais forte aqui: as faixas do `#point-map` saem sobrepostas e com seção duplicada.
- **Contador:** em `js/ui/guideView.js` (por volta de [guideView.js:212-241](js/ui/guideView.js:212)), quando `ctx.hideStepNav` for verdadeiro **e** o id da etapa casar com `isProSequenceItemStepId`, trocar o `guide.pointCounter` por texto literal:
  - dentro de uma fila de criação ativa: `Campo {k} de {n} — {rótulo do item}` (ex.: `Campo 2 de 3 — Porta 1`), resolvendo também o **P3-8**. O `k`/`n` vêm de `proActiveCreationQueue`: passar `proQueuePosition: { index, total } | null` no `ctx` de `renderGuideStage`, calculado em `renderGuideStep()` a partir da store.
  - fora de fila (edição direta pela timeline): `Editando — {rótulo do item}`.
- **Aceite:** `#step-nav` e `#point-map-sections` invisíveis em modo pro; o texto do contador nunca mais mostra "ponto N de M" para um id `pro_*`.

#### 2.3 — Indicador de modo

- **Arquivos:** `index.html`, `js/app/shell/guideHandlers.js`, `css/styles.css`
- **O quê:** no cabeçalho `.heading-with-info` do `#panel-guide`, acrescentar `<span id="guide-mode-badge" class="guide-mode-badge hidden"></span>` ao lado do `<h2 id="guide-heading">`. Em `renderGuidePanel()`, preencher com `Modo Profissional` e remover `hidden` quando `mode === 'pro'`; esconder nos outros modos (que já têm o segmented-control visível).
- **CSS:** chip discreto — `font-size: .78rem; font-weight: 700; padding: .15rem .5rem; border-radius: 999px; border: 1px solid var(--accent-dim); color: var(--accent);`.
- **Ajuda:** acrescentar ao `#info-guide-mode` ([index.html:772](index.html:772)) um parágrafo sobre o modo pro: como o percurso funciona (parede → ângulo do canto → próxima parede), que aberturas se hospedam numa parede já inserida, e que a lista de baixo é só o que fica fora do percurso.
- **Aceite:** o chip aparece só em modo pro; o painel "i" cobre os 3 modos.

---

### Fase MP-UX3 — Integridade do dado (resolve P0-5, P2-2, P3-10)

**Fase com maior risco de gravar medida errada em campo. Não pular.**

#### 3.1 — `Desfazer` apaga as medidas do item removido

- **Arquivo:** `js/domain/proSequence.js`, `undoLastProItem()` ([proSequence.js:187](js/domain/proSequence.js:187))
- **O quê:** além de cortar o array, remover de `session.measures` **todos** os ids que pertenciam ao item removido:
  - parede: `lengthMeasureId`, `heightMeasureId` (se houver), os 3 de `ceilingDrop` (se houver), os 2 de `plumb` (se houver);
  - abertura: `offsetMeasureId` + todos os valores de `dimMeasureIds`.
  Construir o novo `measures` por cópia sem essas chaves (nunca `delete` no objeto original — o resto do app trata sessão como imutável).
- **Também limpar:** `session.stepNotes?.[id]` e anexos de etapa (`session.stepAttachments?.[id]` ou equivalente — conferir o nome real no `session.js` antes de escrever) para os mesmos ids, senão sobra foto órfã apontando para um passo que não existe mais.
- **Também:** se `session.currentStepId` for um dos ids removidos, zerá-lo (`null`), senão `clampCurrentStepId` cai num índice arbitrário no próximo render.
- **Aceite:** `undoLastProItem` numa sessão com `pro_wall_4_length` preenchido devolve sessão **sem** essa chave em `measures`; `+ Adicionar parede` em seguida abre o formulário com `r1/r2/r3` vazios e `#final-box` escondido.

#### 3.2 — `Desfazer` reabre o perímetro

- **Arquivo:** `js/domain/proSequence.js`, `undoLastProItem()`
- **O quê:** devolver também `proSequenceClosed: false` quando o item removido for uma parede. Um perímetro fechado deixa de ser válido no instante em que um lado some.
- **Aceite:** desfazer uma parede de sequência fechada devolve `proSequenceClosed === false` e o botão volta a dizer `Fechar perímetro`.

#### 3.3 — Parede sem leitura no meio do percurso não distorce a prévia

- **Arquivo:** `js/domain/proSequence.js`, `walkProSequence()` ([proSequence.js:413](js/domain/proSequence.js:413))
- **O quê:** hoje o `continue` em [proSequence.js:429](js/domain/proSequence.js:429) pula **também** a atualização do heading, então toda parede seguinte fica girada errado. Corrigir:
  1. aplicar o giro (`heading += …`) **sempre**, mesmo sem leitura — o ângulo é dado independente do comprimento e já foi coletado;
  2. acrescentar ao retorno `hasInteriorGap: boolean` — `true` quando existe pelo menos uma parede sem leitura **antes** da última parede com leitura (buraco no meio, não só cauda pendente);
  3. quando `hasInteriorGap` for `true`, a posição continua não avançando (não inventar comprimento) — mas o consumidor precisa saber que a forma desenhada está deslocada.
- **Arquivo:** `js/domain/proPlanView.js` — quando `walkResult.hasInteriorGap`, trocar o rodapé de `"N parede(s) ainda sem leitura — prévia parcial."` por **`"Parede(s) sem leitura no meio do percurso — o desenho está deslocado até você medir. Não use esta prévia para conferir a forma."`**, com a cor de aviso (`#e0703d`, a mesma já usada em `.pfp-gap`).
- **Aceite:** teste com paredes `3200 / (vazio) / 3200 / 2400` e giro 90° esquerda em todas → os headings resolvidos são `P1@0°`, `P3@180°`, `P4@270°` (hoje saem `0/90/180`), e `hasInteriorGap === true`.

---

### Fase MP-UX4 — Escopo limpo (resolve P1-1, P1-2, P1-3, P1-5, P3-2)

#### 4.1 — Tirar do catálogo estático o que o modo pro substitui

- **Arquivo:** `js/domain/proSequence.js`, `PRO_EXCLUDED_CATALOG_ID_PATTERNS` ([proSequence.js:551](js/domain/proSequence.js:551))
- **O quê:** acrescentar três padrões, cada um com comentário explicando o porquê:
  - `/^threshold_\d+_/` — soleira pertence a uma porta; em modo pro as portas vêm da sequência, então a soleira do catálogo fica órfã e não há UI para desligá-la (o módulo `door` é escondido em `PRO_MANAGED_MODULE_IDS`);
  - `/^ceiling_center$/` — duplica `pro_ceiling_height_default`, que é o pé-direito padrão do modo;
  - `/^diagonal_\d+$/` — pressupõe retângulo; no percurso livre o papel de conferência é do desvio de fechamento (`walkProSequence().closeGapMm`).
- **Aceite:** rodando o funil `measureStepsForSession` com `guideViewMode: 'pro'`, 4 paredes e 1 porta na sequência: perfis `essential` e `kitchen` passam a ter **zero** medidas estáticas restantes fora de `pro_ceiling_height_default`; `generic`/`bathroom`/`living` caem de 21/29/31 para 15/23/25 (só sobra o que é legitimamente fora do percurso: rodapé, desnível de piso, MEP, bancada, extras…).

#### 4.2 — Destacar o pé-direito padrão

- **Arquivo:** `js/ui/proGuideView.js`, `renderMain()`
- **O quê:** o pé-direito padrão é o que destrava **todas** as elevações, e hoje é só mais uma linha perdida na lista de baixo. Renderizar, logo abaixo da linha de contagem:
  - pendente → `<p class="alert warn">Pé-direito padrão do ambiente: pendente — sem ele nenhuma elevação de parede é gerada. <button type="button" class="pro-chip-edit" data-edit-id="pro_ceiling_height_default">Medir agora</button></p>`
  - preenchido → linha discreta `Pé-direito padrão: 2.700 mm` com o mesmo botão, rotulado `Editar`.
  Ler o valor com `ctx.session.measures['pro_ceiling_height_default']?.asBuiltMm`. O handler `data-edit-id` já existe no `wire()` ([proGuideView.js:261](js/ui/proGuideView.js:261)) e chama `ctx.onEditField`.
- **Importar** `PRO_GLOBAL_CEILING_HEIGHT_ID` de `../domain/proSequence.js` em vez de repetir a string.
- **Aceite:** o aviso aparece enquanto pendente, some ao medir e o botão abre o formulário certo.

#### 4.3 — Elevações da revisão: uma mensagem só, acionável

- **Arquivo:** `js/ui/reviewPanels.js`, `renderProElevationsPanel()`
- **O quê:** antes de mapear as paredes, se `resolveWallHeightMm` devolver `null` para **todas**, não renderizar N cartões de erro iguais. Renderizar **um** aviso:
  `Elevações indisponíveis: falta o pé-direito padrão do ambiente (ou um pé-direito próprio por parede). Meça no guia para gerar as N elevações.`
  Se só algumas paredes faltarem, renderizar os cartões que dão e agrupar as que faltam numa linha só: `Sem elevação ainda: Parede 3, Parede 7 (falta pé-direito próprio).`
- **Aceite:** com 4 paredes e nenhum pé-direito, a revisão mostra 1 aviso em vez de 4 caixas.

#### 4.4 — Descrição do perfil ciente do modo

- **Arquivo:** `js/app/shell/scopeControls.js`, `renderScopeControls()` (bloco do `#profile-desc`, por volta de [scopeControls.js:216](js/app/shell/scopeControls.js:216))
- **O quê:** quando `isPro`, acrescentar ao final do texto do perfil a ressalva: `— em Modo Profissional, paredes, larguras e aberturas não vêm deste checklist: você as insere ao percorrer o ambiente no guia.` (não substituir a descrição inteira; o resto do perfil continua valendo).
- **Aceite:** no intake em modo pro, `#profile-desc` não promete mais paredes/portas/janelas sem ressalva.

#### 4.5 — IA de escopo ciente do modo

- **Arquivo:** `js/app/shell/aiHandlers.js` (onde o diff de sugestão é montado para confirmação)
- **O quê:** quando `session.guideViewMode === 'pro'`, filtrar do **diff exibido e aplicado** as mudanças de quantidade dos countKeys que o modo gerencia — reusar `PRO_EXCLUDED_COUNT_KEYS` de `proSequence.js` ([proSequence.js:580](js/domain/proSequence.js:580)) mais `'wall'` e `'width'`. Acrescentar ao painel de confirmação a linha: `Em Modo Profissional, paredes e aberturas sugeridas pela IA não são aplicadas — você as insere ao percorrer o ambiente.`
- **Não** mudar `applyAnalysisToSession` (domain puro, compartilhado): o filtro é de camada `app`, sobre o `suggestedScope` passado nas `opts`.
- **Aceite:** aplicar uma sugestão de IA em modo pro não altera `quantities.wall/door/window/niche/curtain`; os demais módulos continuam sendo aplicados.

---

### Fase MP-UX5 — Ângulo que o usuário mede (resolve P2-1) e leitura da planta (P2-3, P2-4, P2-6)

#### 5.1 — Conversor ângulo-do-canto ⟷ deflexão

- **Arquivo:** `js/domain/proSequence.js` (funções puras novas, exportadas)
- **O quê:** o modelo de dados **não muda** (`turnDeg` continua sendo a deflexão, 0..180, + `turnDirection`) — só a UI passa a falar a língua de quem mede. Convenção: percorrendo o interior, giro à esquerda é positivo.

  ```js
  // ângulo interno do canto (1..359) → deflexão + sentido
  export function turnFromInteriorAngle(interiorDeg) {
    const signed = 180 - interiorDeg;               // 90° → +90 (esq.); 270° → -90 (dir.)
    return { turnDeg: Math.abs(signed), turnDirection: signed >= 0 ? 'left' : 'right' };
  }
  // deflexão + sentido → ângulo interno do canto
  export function interiorAngleFromTurn(turnDeg, turnDirection) {
    return 180 - (turnDirection === 'right' ? -turnDeg : turnDeg);
  }
  ```
  Tabela de verdade para os testes (ida e volta):

  | Ângulo interno do canto | `turnDeg` | `turnDirection` | Situação |
  |---|---|---|---|
  | `90` | `90` | `left` | canto reto normal |
  | `135` | `45` | `left` | canto obtuso |
  | `180` | `0` | `left` | segue reto, não há canto |
  | `270` | `90` | `right` | quina reentrante (entra no ambiente) |

#### 5.2 — Picker de ângulo reescrito

- **Arquivo:** `js/ui/proGuideView.js`, `renderTurnPicker()` ([proGuideView.js:161](js/ui/proGuideView.js:161))
- **O quê:** trocar a pergunta `Parede N — vira quanto até a próxima parede?` por **`Parede N — qual o ângulo deste canto?`**, e os chips por:

  | Chip | Grava |
  |---|---|
  | `Canto reto (90°)` — pré-selecionado | `turnDeg 90, left` |
  | `Canto reentrante (270°)` | `turnDeg 90, right` |
  | `Segue reto (sem canto)` | `turnDeg 0, left` |
  | `Outro ângulo…` | input `1..359` → `turnFromInteriorAngle` |

  O toggle Esquerda/Direita **sai** — o sentido passa a ser derivado do ângulo, que é o dado que o usuário realmente tem. O input customizado ganha `min="1" max="359"` e a legenda: `Ângulo medido por dentro do ambiente, no canto. Reto = 90°. Quina que "entra" no ambiente = mais de 180°.`
- **Mini-croqui:** desenhar, ao lado dos chips, um SVG inline de ~90×90 px com dois segmentos no ângulo escolhido e o rótulo do valor — atualizado ao trocar de chip ou digitar. Cores por variável CSS (`var(--accent)`, `var(--border)`), não hex fixo.
- **Aviso:** substituir o texto atual sobre "perto de 180°" por: quando o ângulo interno digitado ficar entre `170` e `190`, mostrar `Perto de 180° = parede praticamente reta. Se você quis dizer "canto reto", o valor é 90°.`
- **Timeline:** em `renderWallRow()` ([proGuideView.js:66](js/ui/proGuideView.js:66)), trocar `↰ 90° esquerda` por `canto 90°` / `canto 270° (reentrante)` / `segue reto`, calculado com `interiorAngleFromTurn`. Renomear o botão `Editar ângulo` → `Editar canto`.
- **Aceite:** escolher `Canto reentrante (270°)` grava `{turnDeg: 90, turnDirection: 'right'}`; digitar `135` grava `{turnDeg: 45, turnDirection: 'left'}`; a timeline exibe de volta `canto 135°`.

#### 5.3 — Perímetro, área e fechamento visíveis

- **Arquivo:** `js/domain/proSequence.js`, `walkProSequence()`
- **O quê:** acrescentar ao retorno:
  - `perimeterMm` — já calculado internamente ([proSequence.js:450](js/domain/proSequence.js:450)), hoje descartado;
  - `areaMm2: number|null` — fórmula do laço (shoelace) sobre `points`. Devolver `null` a menos que `closed === true && missingWallCount === 0 && closeGapMm <= toleranceMm` — área de polígono aberto ou com auto-interseção é número sem significado. Devolver `null` também quando `selfIntersections.length > 0`.
- **Arquivo:** `js/ui/proGuideView.js`, `renderMain()` — a `.pro-count-line` passa a ser:
  `4 parede(s) · 1 abertura(s) · perímetro 11,20 m · área 7,68 m²`
  (formatar com `ctx.fmt` para o perímetro; a área em m² com 2 casas, vírgula decimal). Omitir os pedaços indisponíveis em vez de mostrar `—`.
- **Fechamento (P2-4):** logo abaixo, quando `session.proSequenceClosed`:
  - dentro da tolerância → `<p class="alert success">Perímetro fechado — desvio 0 mm (tolerância 45 mm) ✓</p>`
  - fora → `<p class="alert warn">Perímetro fechado, mas o desvio é de 120 mm (tolerância 45 mm). Reveja os comprimentos ou os ângulos antes de exportar.</p>`
- **Aceite:** retângulo 3200×2400 fechado → `perimeterMm === 11200`, `areaMm2 === 7_680_000`, e a UI mostra `perímetro 11,20 m · área 7,68 m²` mais o aviso verde de fechamento.

#### 5.4 — Aberturas na planta com a largura real

- **Arquivo:** `js/domain/proPlanView.js`, bloco `openingMarks` ([proPlanView.js:93-111](js/domain/proPlanView.js:93))
- **O quê:** trocar a marca perpendicular de tamanho fixo por um **segmento sobre a parede**, com o comprimento real da abertura:
  - largura = `o.dimsMm.width ?? o.dimsMm.opening_width`; se for `null`, manter a marca perpendicular atual (não inventar largura) e deixar o `<title>` dizer `largura ainda não medida`;
  - com largura conhecida: traçar de `offsetMm` a `offsetMm + largura` ao longo do heading da parede-anfitriã, `stroke-width: 5`, na cor do tipo (`TYPE_COLOR`), por cima do polígono;
  - manter o clamp em `[0, comprimento da parede]` que já existe e o `warning` de offset fora do intervalo — nunca corrigir o número, só o desenho.
- **Aceite:** porta de 800 mm e porta de 2.400 mm na mesma parede desenham segmentos de comprimento visivelmente diferente, proporcional ao real.

---

### Fase MP-UX6 — Entregável (resolve P2-5, P3-2..P3-7, P3-9 já feito)

#### 6.1 — Ângulos, perímetro e área nos exports

- **Arquivo:** `js/domain/export.js`
- **O quê:** hoje **nenhum** export carrega os ângulos — a forma do ambiente é irreconstruível fora do app. Acrescentar:

  **(a) Relatório humano (pt-BR)** — nova seção, só quando `session.proSequence` tiver paredes, antes da tabela de medidas:
  ```
  --- Percurso (Modo Profissional) ---

  Parede 1: 3.200 mm  → canto 90°
  Parede 2: 2.400 mm  → canto 90°
  Parede 3: 3.200 mm  → canto 90°
  Parede 4: 2.400 mm  → canto 90°
    Porta 1 na Parede 1, a 800 mm do início — 800 × 2.100 mm

  Perímetro: 11.200 mm (11,20 m) · Área: 7,68 m²
  Fechamento: desvio 0 mm (tolerância 45 mm) — OK
  ```
  Usar `interiorAngleFromTurn` (5.1) para os ângulos e `walkProSequence` para perímetro/área/fechamento.

  **(b) JSON estruturado (CAD/BIM)** — acrescentar a chave `proSequence` no topo do objeto exportado, só quando houver paredes:
  ```json
  "proSequence": {
    "closed": true,
    "perimeterMm": 11200,
    "areaMm2": 7680000,
    "closeGapMm": 0,
    "toleranceMm": 45,
    "vertices": [{ "x": 0, "y": 0 }, { "x": 3200, "y": 0 }, "…"],
    "walls": [
      { "order": 1, "lengthMm": 3200, "interiorAngleDeg": 90, "turnDeg": 90, "turnDirection": "left" }
    ],
    "openings": [
      { "typeId": "door", "order": 1, "hostWallOrder": 1, "offsetMm": 800, "dimsMm": { "width": 800, "height": 2100 } }
    ]
  }
  ```
  `vertices` vem direto de `walkProSequence().points` — é o que fecha o buraco: com vértices + comprimentos + ângulos, qualquer CAD reconstrói a planta.

  **(c) Relatório ilustrado (HTML/PDF)** — acrescentar a mesma tabelinha textual de paredes/ângulos logo abaixo da planta SVG já existente ([export.js:1009-1020](js/domain/export.js:1009)), para o PDF continuar legível impresso em preto e branco.

  **Fora de escopo desta tarefa:** DXF (continua só lista de cotas TEXT, como já documentado em `PLANO-MODO-PROFISSIONAL.md` §7) e CSV (tabela de medidas, formato preservado).
- **Aceite:** exportar em modo pro produz relatório humano com a seção "Percurso" e JSON com a chave `proSequence` completa; nos outros 2 modos os exports saem byte-idênticos ao de hoje.

#### 6.2 — Timeline colapsada

- **Arquivo:** `js/ui/proGuideView.js`, `renderWallRow()` / `renderOpeningRow()`
- **O quê:** trocar cada `<li>` por `<li><details>`:
  - `<summary>` = `Parede 1 · 3.200 mm · canto 90°` (ou `Porta 1 · na Parede 1, a 800 mm · 800 × 2.100`), sem botão nenhum;
  - corpo `<details>` = os botões que existem hoje (`+ Pé-direito próprio`, `+ Rebaixo de teto`, `+ Prumo`, `Editar comprimento`, `Editar canto`, `Desfazer`).
  - `open` **só** no último item da sequência (é o que o usuário acabou de mexer). Como `renderProGuideView` reescreve o `innerHTML` inteiro, o estado é sempre recalculado — deterministico, sem estado extra na store.
  - `summary` com `min-height: 44px` e `cursor: pointer` no CSS.
- **Aceite:** com 4 paredes, `#pro-guide-view button` cai de 24 para ~6; o último item continua expandido.

#### 6.3 — Picker de parede-anfitriã com referência visual

- **Arquivo:** `js/ui/proGuideView.js`, `renderHostWallPicker()` ([proGuideView.js:137](js/ui/proGuideView.js:137))
- **O quê:** renderizar a planta ao vivo (`generateProFloorPlanSvg(ctx.walk, { width: 340, height: 220 })`) acima da lista de paredes, para o usuário conseguir casar "Parede 3" com o traço no desenho. Manter a lista de botões como está (mais recente primeiro).
- **Se der:** acrescentar `Parede 1 — 3.200 mm (entrada)` no item de ordem 1, já que a convenção do app é começar pela porta de entrada.
- **Aceite:** o picker mostra a planta; escolher a parede continua funcionando igual.

#### 6.4 — SVGs no Modo sol

- **Arquivos:** `js/domain/proPlanView.js`, `js/domain/proElevationView.js`
- **O quê:** as duas views fixam paleta escura e ficam ilegíveis no `body.sun-mode` (tema branco de alto contraste para sol de obra). Acrescentar um parâmetro `opts.theme: 'dark'|'sun'` (default `'dark'`, preservando o comportamento atual) que troca o bloco `<style>` interno da SVG por uma paleta clara: fundo `#ffffff`, contorno `#0a0a0a`, rótulos `#0052cc`, entrada `#0a7a3d`, aviso/gap `#b30000` — os mesmos tokens de `body.sun-mode` ([styles.css:1235](css/styles.css:1235)).
- **Quem passa o tema:** `js/ui/proGuideView.js` e `js/ui/reviewPanels.js` — checar `document.body.classList.contains('sun-mode')`. **Não** ler `document` dentro de `domain/` (camada pura).
- **Aceite:** com `body.sun-mode` ativo, planta e elevações saem em fundo branco com traço preto.

#### 6.5 — Alvos de toque

- **Arquivo:** `css/styles.css`
- **O quê:** `.pro-chip-add` / `.pro-chip-edit` de `min-height: 36px` ([styles.css:2237](css/styles.css:2237)) para `44px`; `.pro-item-edit`/`.pro-item-edit-turn`/`.pro-item-undo` de `40px` para `44px`. É o app usado com uma mão só, em obra.
- **Aceite:** nenhum botão dentro de `#pro-guide-view` abaixo de 44 px de altura.

---

## 4. Testes

Escrever/estender junto de cada fase, não no final.

| Arquivo | Fase | Casos novos |
|---|---|---|
| `test/pro-guide-flow.test.js` (Playwright) | UX1, UX2 | ordem DOM (`#pro-guide-view` antes de `#free-guide-list`); `#pro-action-bar` visível com 8 paredes e página no topo; `#pro-action-bar` e `#field-action-bar` nunca visíveis juntos; picker de ângulo dentro da viewport após confirmar; `btn-field-prev/next` escondidos em modo pro; `#step-nav` escondido em modo pro |
| `test/pro-sequence-geometry.test.js` | UX3, UX5 | heading avança em parede sem leitura; `hasInteriorGap` verdadeiro só com buraco no meio; `perimeterMm`/`areaMm2` do retângulo; `areaMm2 === null` em polígono aberto, com gap fora da tolerância e com auto-interseção; ida-e-volta `turnFromInteriorAngle`/`interiorAngleFromTurn` para 90/135/180/270 |
| `test/session-schema-recovery.test.js` | UX3 | `undoLastProItem` remove `measures`, notas e anexos do item; zera `currentStepId` se apontava para ele; devolve `proSequenceClosed: false` |
| `test/pro-sequence-steps-funnel.test.js` | UX4 | `threshold_*`, `ceiling_center` e `diagonal_*` fora do funil em modo pro **e dentro** nos outros 2 modos (regressão) |
| `test/pro-plan-view.test.js` | UX3, UX5, UX6 | rodapé de prévia deslocada; segmento de abertura proporcional à largura; fallback para marca fixa sem largura; paleta `sun` |
| `test/pro-elevation-view.test.js` | UX6 | paleta `sun` |
| `test/arch-controllers.test.js` | UX3, UX5 | `onUndoLast` limpa medidas; `onTurnChosen` a partir de ângulo interno |
| `test/illustrated-report.test.js` + export | UX6 | seção "Percurso" no relatório humano; chave `proSequence` no JSON; exports dos outros modos inalterados |
| `test/a11y-guide-progress.test.js` ou novo | UX1, UX2 | picker com `aria-live` e foco no primeiro botão; chip `#guide-mode-badge` só em modo pro |

**Gate ao final de cada fase:**

```bash
npm test && npm run lint && npm run typecheck && npm run audit && npm run coverage && npm run pwa:build && npm run pwa:check
```

Baseline conferido em 2026-08-04: os 74 casos de `pro-sequence-geometry`, `pro-sequence-steps-funnel`, `pro-plan-view`, `pro-elevation-view` e `arch-controllers` passam. Qualquer vermelho depois disso é regressão introduzida por este plano.

---

## 5. Fora de escopo (deliberado)

- **Inserção/remoção no meio da sequência.** Continua append + desfazer-o-último + editar in-place, pelos motivos já registrados em `PLANO-MODO-PROFISSIONAL.md` §9.
- **Soleira como sub-detalhe da porta do percurso.** A fase UX4.1 só **remove** a soleira órfã. Reintroduzi-la como `+ Soleira` no item de porta (nos moldes de `+ Rebaixo de teto` na parede) é trabalho seguinte, se o uso em campo pedir.
- **Geometria vetorial no DXF.** UX6.1 leva vértices e ângulos para o JSON e para o relatório; o DXF continua lista de cotas TEXT.
- **Pilar hospedável na sequência.** Continua fora (posicionamento nativo por 2 paredes).
- **Voltar de Profissional para Guiado/Lista livre.** Decisão de produto mantida.
- **Tolerância de fechamento calibrada.** `max(15, perímetro × 0,004)` segue como está — recalibrar depois de uso real com a área/perímetro já visíveis (UX5.3), que é o que dá base para julgar.

---

## 6. Ordem sugerida de entrega

| Fase | Resolve | Esforço | Por que nessa ordem |
|---|---|---|---|
| **MP-UX1** | P0-1, P0-2, P1-4 | pequeno | Maior ganho por linha alterada; corta ~4 telas de rolagem por parede e faz o picker aparecer |
| **MP-UX2** | P0-3, P0-4, P3-1, P3-8 | pequeno | Fecha as saídas falsas da navegação; depende da 1 já ter reordenado a tela |
| **MP-UX3** | P0-5, P2-2, P3-10 | médio | Integridade do dado — o que grava medida errada em campo |
| **MP-UX4** | P1-1..P1-5, P3-2, P3-9 | médio | Limpa o ruído da lista; só faz sentido com a tela já reordenada |
| **MP-UX5** | P2-1, P2-3, P2-4, P2-6 | médio | Ângulo na língua de quem mede + leitura da planta |
| **MP-UX6** | P2-5, P3-2..P3-7 | médio | Entregável e acabamento; depende de 5.1/5.3 para os ângulos e a área |

Voltar ao [índice de documentação](./README.md).
