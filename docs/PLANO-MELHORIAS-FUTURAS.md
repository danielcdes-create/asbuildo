# Plano — Melhorias futuras (novas funcionalidades)

**Status:** ✅ **os 7 itens estão fechados** (2026-07-26 a 2026-08-05): 1 e 4 absorvidos pelo plano de planejamento (F5/F3.c), 2, 3, 5, 6 entregues em 2026-07-26 e 7 (voz) em 2026-08-05. Cada seção abaixo tem a escrita do que foi entregue, os desvios de arquitetura e os testes.
**Backlog de dívida (bugs/débito):** [DIVIDAS-RESIDUAIS.md](./DIVIDAS-RESIDUAIS.md) — este arquivo é o complemento: **capacidade nova**, não correção.
**Arquitetura de referência:** [DOCUMENTACAO.md §9](./DOCUMENTACAO.md#9-arquitetura-técnica).

> Este documento propõe funcionalidades **novas**. Nenhum item aqui corrige bug ou dívida — para isso, ver `DIVIDAS-RESIDUAIS.md`. Itens já **fora de escopo do produto** (mm só por IA/visão, Bluetooth, CAD editável, backend multi-usuário em nuvem, certificação ABNT formal) permanecem fora de escopo aqui também — nenhuma proposta abaixo os reabre.

---

## Critério: o que conta como "elevar o projeto"

O Asbuildo já entrega bem o núcleo: 3 leituras → as-built confiável, convenção sem ambiguidade, biblioteca multi-ambiente, PWA offline, IA de escopo opcional, i18n completo. As propostas abaixo foram filtradas por um critério simples — **cada uma tem que aproximar o output do Asbuildo de algo que um marceneiro/projetista de verdade usa no próximo passo do trabalho**, não adicionar recurso pela vaidade do recurso. As que não passaram esse filtro (ex.: temas visuais, gamificação, dashboard de métricas de uso) foram descartadas antes de entrar nesta lista.

Todas as propostas foram desenhadas para **encaixar na camada certa** da arquitetura atual (domain puro / app / ui — ver DOCUMENTACAO.md §9) sem violar a regra de dependência de mão única, e para não expandir o escopo já fechado do produto.

---

## Visão geral e ordem sugerida de ataque

| # | Item | Tier | Esforço | Depende de |
|---|------|------|---------|------------|
| 1 | ~~[Lista de corte + estimador de material](#1-lista-de-corte--estimador-de-material)~~ | Alto valor | M | **Absorvido por F5** — ver [PLANO-EVOLUCAO-PLANEJAMENTO §F5](./PLANO-EVOLUCAO-PLANEJAMENTO.md#f5--saídas-de-planejamento) |
| 2 | ~~[Planta 2D à escala (upgrade do croqui)](#2-planta-2d-à-escala-upgrade-do-croqui)~~ | Alto valor | G | **Feito 2026-07-26** |
| 3 | ~~[Relatório PDF ilustrado](#3-relatório-pdf-ilustrado)~~ | Alto valor | M | **Feito 2026-07-26** |
| 4 | ~~[Perfis customizáveis pela UI](#4-perfis-customizáveis-pela-ui)~~ | Ergonomia | M | **Absorvido por F3.c** — ver [PLANO-EVOLUCAO-PLANEJAMENTO §F3](./PLANO-EVOLUCAO-PLANEJAMENTO.md#f3--elementos-que-faltam--tetos-por-tipo) |
| 5 | ~~[Fotos anotadas (markup)](#5-fotos-anotadas-markup)~~ | Ergonomia | P/M | **Feito 2026-07-26** |
| 6 | ~~[Modo revisita — diff entre duas coletas](#6-modo-revisita--diff-entre-duas-coletas)~~ | Ergonomia | M | **Feito 2026-07-26** |
| 7 | ~~[Leitura de medida por voz](#7-leitura-de-medida-por-voz)~~ | Exploratório | P | **Feito 2026-08-05** |

**Esforço:** P = poucas horas, M = alguns dias, G = a maior peça deste plano (mas decompõe em passos M).
Nenhum item aqui exige mudar a regra de camadas — todos cabem como: 1 módulo novo em `js/domain/` (puro, testável) + 1 handler em `js/app/shell/` + 1 view em `js/ui/`, o mesmo padrão que todo o resto do app já usa.

Sugestão de ordem: **1 → 2 → 3 → 4/5/6 (em paralelo, independentes) → 7 (oportunista)**. 1 e 2 são independentes entre si e cada um já entrega valor sozinho; 3 fica bem melhor depois de 2 existir (a planta ilustra o relatório), mas não trava nele.

---

## 1. Lista de corte + estimador de material — ✅ Absorvido por F5 (planejamento)

**Status:** entregue como **F5 — Saídas de planejamento** em [PLANO-EVOLUCAO-PLANEJAMENTO.md](./PLANO-EVOLUCAO-PLANEJAMENTO.md#f5--saídas-de-planejamento), alimentado por `planningZones` (F4) em vez de medidas cruas.

**Problema (original):** o Asbuildo entregava o **as-built** mas parava no ponto em que o marceneiro precisa de **peças para cortar** e **quantidade de material**.

**Entregue:**
- `js/domain/cutList.js` — `buildCutList(session, zones, opts)`, `formatCutListText`, `formatInstallSheetText`
- `ProjectSettings`: `materialThicknessMm` (18), `edgeBandMm` (0,4), `clearanceMm` (0) — normalizados em `createProjectSettings` sem bump de schema
- Modos `#export-mode`: `cutlist` e `install`; seções opcionais no relatório ilustrado
- Ficha de instalação por kind de zona (cortina / armário / rebaixo / genérica)
- Material **sempre arredondado para cima** (`ceilMaterial`)

**Testes:** `test/cut-list.test.js`

**Fora de escopo (mantido):** nesting/corte otimizado (CAM).

---

## 2. Planta 2D à escala (upgrade do croqui) — ✅ Feito 2026-07-26

**Problema:** o croqui atual (`surveySketch.js`) é só a **convenção de numeração** (P1…N, seta anti-horária) — um polígono genérico, não proporcional às medidas reais. Não dá para "olhar e bater o olho" se as medidas fazem sentido, nem mostrar a um cliente/projetista uma planta que pareça com o ambiente de verdade.

**Entregue:** planta 2D **à escala**, calculada a partir dos comprimentos de parede já medidos — sem virar CAD editável.

| Camada | Arquivo | Papel |
|--------|---------|-------|
| `domain` | `js/domain/floorPlanLayout.js` | Puro: `buildFloorPlanLayout(session)` reusa `perimeter.listWallSlots` e devolve vértices/segmentos em mm — sem SVG/DOM |
| `domain` | `js/domain/floorPlanView.js` | `generateFloorPlanSvg(layout, openings)` — string SVG pura |
| `ui` | `js/ui/reviewView.js` + `js/ui/reviewPanels.js` | `renderFloorPlanPanel(el, session, measureSteps)` chamado em `renderReviewStage` |
| `app` | `index.html` | Painel `#floor-plan-panel` na revisão, com info-tip explicando os limites |

**Desvio de arquitetura em relação ao planejado (achado durante a implementação, não um bug):** o renderer SVG foi implementado em `js/domain/floorPlanView.js`, **não** em `js/ui/floorPlanView.js` como este documento originalmente propunha. Motivo: `surveySketch.js` — o gerador de croqui já existente, que faz exatamente o mesmo tipo de trabalho (string SVG pura, zero DOM) — já mora em `js/domain/`, e é 100% testável em Node por isso. Mover o renderer novo para `js/ui/` teria introduzido uma inconsistência (dois padrões diferentes para o mesmo tipo de função) sem nenhum ganho real, já que gerar uma string SVG não depende de nenhuma API de browser.

**Desvio de escopo (achado real de dados, não falta de esforço): porta/janela/pilar não são posicionados na planta.** O guia só coleta `door_N_to_corner`/`pillar_N_to_wall_a/b` como distância até "um canto" em **nota livre** — nunca qual parede, nem qual lado (esquerdo/direito). Não há dado estruturado suficiente para posicionar esses elementos com confiança geométrica; desenhá-los em qualquer posição seria inventar dado que a coleta não tem, o que contradiz o resto do produto ("não inventa mm"). Em vez disso, `listUnpositionedOpenings` lista esses elementos como texto ao lado da planta (título + dimensão), e o info-tip do painel explica o motivo. Se esse dado passar a ser coletado no futuro (ex.: um novo campo "qual parede" no guia), a função de layout pode ganhar posicionamento real sem quebrar a API atual.

**Topologia "L" (6 paredes) — como foi resolvido:** `perimeter.js` **não** tem lógica de ângulo/formato real para 6 paredes (só pareia índices para uma checagem de validação — achado confirmado ao ler o código antes de implementar, não assumido do plano original). A forma "L" foi reconstruída por **melhor ajuste entre as 6 rotações possíveis** de onde fica o único canto reentrante (`fitLShape` em `floorPlanLayout.js`), usando a mesma restrição geométrica de fechamento (`ladoA = ladoC+ladoE`, `ladoF = ladoB+ladoD`) que qualquer "L" retilíneo válido tem que satisfazer. Sempre marcada `approximate: true`, com `fitErrorMm` exposto (a UI mostra "Δ0 mm" quando as 6 medidas realmente formam um L consistente, ou um valor maior quando é só a melhor aproximação possível).

**Testes:** `test/floor-plan-layout.test.js` (20 testes) — retângulo exato/aproximado, parede única de um par, pares totalmente ausentes, N/A, L-shape com `fitErrorMm=0`, L-shape com a numeração rotacionada (prova que a rotação certa é achada independente de onde fica P1), L sem solução válida, topologias não suportadas (1/2/3/5 paredes), `fitLShape` isolado, `listUnpositionedOpenings`, e o SVG gerado (rótulos, nota de aproximação, placeholder de indisponível). 100% de cobertura de linha nos dois arquivos novos.

**Verificado visualmente no browser** (`npm start`, sessão injetada via `localStorage` com paredes de retângulo, L e topologia não suportada): as 3 formas renderizam corretamente; um bug real de transformação Y (paredes colapsando numa linha) e um overflow de texto do rodapé (rótulos vazando do viewBox por não ter quebra de linha em `<text>` de SVG) foram encontrados e corrigidos nessa passada — ver commits/diff.

**Achado da revisão final consolidada (2026-07-26, corrigido):** `shapeLabel` (`'planta em "L"'`, com aspas literais) era interpolado sem escapar no atributo `aria-label` do SVG (`generateFloorPlanSvg`) — quebra a sintaxe do atributo e injeta lixo no elemento (confirmado com DOM real). Não é XSS (string fixa, não dado do usuário), mas é o mesmo padrão de bug que a disciplina de escaping do resto do arquivo evita. Corrigido passando por `escapeXml`, como todo o resto do arquivo já fazia.

**Fora de escopo (mantido):** edição da planta na tela, exportar para DWG/DXF editável, cotas automáticas de área/m², posicionamento de porta/janela/pilar (ver acima).

---

## 3. Relatório PDF ilustrado — ✅ Feito 2026-07-26

**Problema:** os formatos de export de hoje (relatório texto, CSV, CAD texto/JSON) são **corretos mas não apresentáveis**. Para entregar a um cliente ou repassar a um fornecedor, o marceneiro copia/cola em outro lugar e formata na mão.

**Entregue:** um export "Relatório ilustrado (PDF)" que monta uma página HTML autocontida (capa, tabela de medidas, elementos, planta à escala — reaproveita a #2 quando disponível, inclinações/desníveis, fotos opcionais, assinatura informal opcional) e usa **impressão do próprio browser para PDF** (`window.print()`, com um botão "Imprimir / Salvar como PDF" e auto-print ao carregar) — sem biblioteca de PDF nem serviço externo.

| Camada | Arquivo | Papel |
|--------|---------|-------|
| `domain` | `js/domain/export.js` | Nova função pura `buildIllustratedReportHtml(session, steps, opts)` — monta o HTML como string (mesmo padrão de `exportHumanReport`), reaproveitando `buildFloorPlanLayout`/`generateFloorPlanSvg`, `formatSlopeReport`, `formatFloorLevelReport`/`formatWallPlumbReport`, `listFilledElementGroups`. CSS de impressão (`@page`, `@media print`) inline no próprio HTML gerado — não em `css/styles.css` |
| `ui` | `js/ui/signaturePad.js` (novo) | `createSignaturePad({ canvas })` — captura de assinatura via canvas/pointer events, devolve `{ clear, isEmpty, toDataUrl }` |
| `app` | `js/app/shell/reviewUi.js` | `onDownloadIllustratedReport()` monta o HTML e chama `window.open('', '_blank')` + `document.write` (síncrono, sem `await` antes, para não ser bloqueado por pop-up); `onSignatureClear()`; `resetIllustratedReportState()` |
| `app` | `js/app/shell/domShell.js` + `js/app/shell/libraryUi.js` | Wiring dos botões; `resetIllustratedReportState()` chamado ao trocar de sessão (abrir da biblioteca, restaurar snapshot, novo ambiente, importar arquivo) |
| `html` | `index.html` | Seção "Relatório ilustrado (PDF)" na revisão: checkboxes de fotos/planta, `<canvas>` de assinatura, campo de nome, botão de download |

**Desvio de arquitetura em relação ao planejado:** nenhum `css/print.css` foi criado — o CSS de impressão foi embutido como `<style>` inline dentro do próprio HTML gerado por `buildIllustratedReportHtml`, já que o relatório abre numa janela separada e não deve depender do stylesheet do app. O botão de download permaneceu em `js/app/shell/reviewUi.js` (não em `js/ui/reviewView.js` como o plano original sugeria), porque `window.open`/`document.write` são efeitos de I/O de browser e a regra de camadas deste projeto reserva isso para `js/app` (composition root); `js/ui/reviewView.js` não toca `window` em nenhuma outra parte do arquivo.

**Assinatura do cliente — desvio de escopo deliberado:** o plano original previa guardar a assinatura "como data URL PNG **na sessão**". Implementado como **efêmera** (vive só no `<canvas>`, nunca entra no `Session` nem é persistida) — decisão tomada para não expandir o schema versionado da sessão por um dado usado uma única vez no momento de gerar o relatório, e para evitar bloat de storage (o `localStorage` já tem teto de quota monitorado). O relatório deixa explícito, em três lugares (texto de ajuda, acima do canvas, e no próprio HTML gerado): "**Esta NÃO é uma assinatura digital certificada** — é apenas uma confirmação informal de que o cliente visualizou e validou visualmente estas medidas."

**Achado real durante a revisão adversarial (corrigido antes de fechar o item):** nada limpava a assinatura desenhada/checkboxes ao trocar de sessão (abrir outro ambiente da biblioteca, restaurar snapshot, novo ambiente, importar arquivo) — a tinta de um cliente podia vazar para o relatório de outro se o usuário esquecesse de clicar "Limpar assinatura". Corrigido com `resetIllustratedReportState()`, chamado nos 4 pontos que trocam a sessão ativa.

**Testes:** `test/illustrated-report.test.js` (17 testes) — HTML mínimo/vazio não quebra; medidas aparecem na tabela; XSS/escaping em 3 pontos reais (`basicDescription`, `customLabel`, `surveyorName`); fotos **não** vazam por padrão (`includePhoto` omitido/`false`) e aparecem só com opt-in explícito; planta omitida quando `includeFloorPlan:false` ou sem paredes medidas; assinatura com nome/disclaimer presentes quando válida, ausentes quando omitida; assinatura malformada não quebra e não vaza dado inválido.

**Verificado visualmente no browser** (`npm start`, sessão injetada via `localStorage`, desenho real na assinatura via eventos de pointer sintéticos): tabela de medidas, planta à escala, descrição, responsável, disclaimer de assinatura e script de auto-impressão presentes no HTML gerado; bloqueio de pop-up tratado com mensagem visível (o próprio ambiente de automação bloqueia `window.open`, o que serviu de teste real desse caminho); fotos confirmadas ausentes por padrão e presentes só com o checkbox marcado; "Limpar assinatura" zera o canvas (829 px não-brancos → 0).

**Fora de escopo (mantido):** assinatura digital juridicamente certificada, `css/print.css` dedicado (CSS inline no relatório em vez disso), envio do PDF por e-mail/serviço externo.

---

## 4. Perfis customizáveis pela UI — ✅ Absorvido por F3.c (planejamento, 2026-08-01)

**Entregue em [PLANO-EVOLUCAO-PLANEJAMENTO.md §F3.c](./PLANO-EVOLUCAO-PLANEJAMENTO.md#f3--elementos-que-faltam--tetos-por-tipo):** `js/app/adapters/customProfilesAdapter.js` (CRUD em `localStorage`, chave `asbuildo_custom_profiles_v1`) + `mergeCustomProfile`/`normalizeCustomProfile`/`ensureCustomProfileId` em `js/domain/profiles.js` + botão "Salvar escopo atual como perfil" / excluir em `scopeControls.js`. Perfil customizado apagado cai para `generic` no hydrate, como proposto abaixo. Testes: `test/custom-profiles.test.js`.

**Problema (motivação original):** os 5 perfis (`essential`/`generic`/`kitchen_service`/`bathroom`/`living`) são fixos em `profiles.js` — criar um "meu perfil de closet" ou "meu perfil de escritório" hoje exige editar código-fonte. Isso é atrito real para o único usuário do projeto se o trabalho dele variar.

**Proposta:** permitir salvar o estado atual de módulos+quantidades como um **perfil customizado**, guardado em `localStorage` (não no código), disponível no seletor de perfil junto com os 5 fixos.

**Onde entra na arquitetura:**

| Camada | Arquivo | Papel |
|--------|---------|-------|
| `domain` | `js/domain/profiles.js` | `PROFILES` continua fixo (os 5 builtin); função nova `mergeCustomProfile(builtin, customDefs)` para compor a lista efetiva sem mutar o catálogo original |
| `domain` | `js/domain/sessionScope.js` | Sem mudança de forma — `setSurveyProfile` já aceita qualquer `profileId` que exista no catálogo efetivo |
| `app` | novo `js/app/adapters/customProfilesAdapter.js` (ou estender `storageAdapter.js`) | CRUD de perfis customizados em `localStorage` (`asbuildo_custom_profiles_v1`) |
| `app` | `js/app/shell/scopeControls.js` | Botão "Salvar como perfil" no checklist de módulos + gerenciar (renomear/apagar) |

**Testes previstos:** `test/custom-profiles.test.js` — salvar/carregar/apagar; perfil customizado com nome igual a um builtin não sobrescreve o builtin; sessão antiga referenciando um perfil customizado apagado cai para `generic` no hydrate (mesmo padrão de fallback que `normalizeSurveyScope` já usa).

---

## 5. Fotos anotadas (markup) — ✅ Feito 2026-07-26

**Problema:** as fotos hoje são só galeria — para apontar "a tomada é aqui" ou "o desnível é nesse canto", o marceneiro descreve em texto separado. Marcação visual direto na foto reduz exatamente o tipo de ambiguidade que é o valor central do produto.

**Entregue:** um editor simples (seta, círculo, texto curto) sobre uma foto já anexada (foto ampla ou anexo de etapa), aplicado com `<canvas>`, acessível pelo botão "Anotar" dentro do lightbox existente. O resultado salva como **nova foto** (append-only via `addWidePhoto`/`addStepAttachment`, já existentes) — o original nunca é sobrescrito.

| Camada | Arquivo | Papel |
|--------|---------|-------|
| `ui` | `js/ui/photoAnnotator.js` (novo) | Editor canvas autocontido — 3 ferramentas (seta/círculo/texto), 1 nível de desfazer, `openPhotoAnnotator(dataUrl, {onSave, onCancel})`/`closePhotoAnnotator()`/`wirePhotoAnnotator()`. `computeArrowHeadPoints` exportada como função pura testável |
| `ui` | `js/ui/lightboxController.js` + `js/ui/lightboxView.js` | Estendidos com um `onAnnotate` opcional em `openPhotoLightbox` — a lightbox continua genérica e desacoplada, sem importar nada de `photoAnnotator.js` |
| `app` | `js/app/shell/photoGalleries.js` | Botão "Anotar" agora funciona tanto para fotos amplas quanto para anexos de etapa (estes últimos, achado durante a implementação: não eram sequer clicáveis na lightbox antes deste item — adicionado `onOpen` para eles também); ao salvar, roda `compressPhotoDataUrl` e chama `addWidePhoto`/`addStepAttachment` |
| `app` | `js/app/shell/domShell.js` | `wirePhotoAnnotator(document)` — mesma fiação idempotente de `wirePhotoLightbox` |
| `domain` | — | Nenhum módulo novo — a marcação final é só mais uma foto, passa pela mesma `mediaPolicy.js`/compressão de sempre (confirmado: `isSafeImageDataUrl` revalida no `addWidePhoto`/`addStepAttachment`, defesa em profundidade sobre o que já passou por `compressPhotoDataUrl`) |

**Nota de escopo:** propositalmente **não** é um editor de desenho geral (sem camadas, sem desfazer histórico complexo) — é uma marcação rápida de campo, não uma ferramenta de design.

**Achado bloqueante real durante a revisão adversarial (corrigido antes de fechar o item):** o lightbox (`lightboxController.js`) marca todo o resto do `<body>` como `inert` enquanto está aberto (foco/A11Y) — mas `#photo-annotator` é um **irmão** de `#photo-lightbox` no `body`, então clicar "Anotar" abria o editor **travado** (`inert` herdado, nenhum clique/toque/tecla funcionava — bug encontrado e confirmado no browser antes do fix, não só teórico). Corrigido fechando o lightbox (`closePhotoLightbox()`, que roda `unlockBackground()`) **antes** de invocar o callback `onAnnotate`, capturando índice/item/callback num closure antes do fechamento limpar o estado do módulo. Isso também resolveu de graça um segundo achado bloqueante: Escape fechava os dois overlays de uma vez (os dois ouviam `keydown` no `document` sem `stopPropagation`) — com o lightbox já fechado antes do anotador abrir, só um overlay fica "aberto" por vez. Também corrigido, achado menor: `openPhotoAnnotator` não tinha `img.onerror` (canvas ficaria em branco sem feedback se a imagem falhasse ao decodificar) — agora fecha o editor nesse caso.

**Limitação conhecida (mantida, não bloqueante):** diferente do lightbox, o overlay do anotador não implementa foco inicial nem *focus trap* completo (não há `lockBackground`/`unlockBackground` própria nele) — cobre a tela visualmente e funciona por mouse/toque/Escape, mas não tem a mesma paridade de teclado A11Y do lightbox. Fica registrado como débito consciente, não como bug — replicar o *focus trap* completo do lightbox no anotador é trabalho adicional fora do escopo mínimo deste item.

**Achado bloqueante real da revisão final consolidada (2026-07-26, corrigido):** a limitação acima (fundo não travado enquanto o anotador está aberto) tinha uma consequência prática séria que a revisão original não tinha alcançado: com o anotador aberto e sem `onSave` ainda disparado, o fundo (galeria, biblioteca de ambientes) continuava clicável — trocar de sessão nesse meio-tempo (abrir outro ambiente, restaurar snapshot, novo ambiente, importar arquivo) e **depois** clicar "Salvar marcação" gravava a foto anotada na sessão **nova**, não na sessão de origem (vazamento de foto entre clientes, confirmado reproduzível passo a passo). Corrigido chamando `closePhotoAnnotator()` (importado de `photoAnnotator.js`) nos mesmos 4 pontos de troca de sessão em `libraryUi.js` que já chamam `resetIllustratedReportState()` — fechar o overlay invalida o `onSave` pendente antes que ele possa gravar na sessão errada. O *focus trap* completo continua fora de escopo (a causa raiz do bug foi neutralizada sem precisar dele).

**Testes:** `test/photo-annotator.test.js` (5 testes) — cobre só `computeArrowHeadPoints` (a única lógica pura do arquivo: simetria horizontal/vertical, distância ponta-asa, escala proporcional com `headLength`, caso degenerado comprimento-zero sem lançar). As partes interativas de canvas/pointer (desenho, undo, save, e a extensão do lightbox) não são testáveis em Node puro (sem jsdom/canvas) — verificadas manualmente no browser.

**Verificado visualmente no browser** (`npm start`, sessão injetada com foto ampla real via `localStorage`, eventos de pointer sintéticos): fluxo completo galeria → lightbox → "Anotar" → desenhar seta (829→370 px vermelhos) → desfazer (370→0) → desenhar círculo (901 px) → salvar; confirmado que o anotador **não** fica mais `inert` após o fix (testado antes e depois); salvar produz uma foto nova (`"big.png (anotada)"`) mantendo a original (`widePhotos` foi de 1 para 2), com mensagem de sucesso e overlay fechado corretamente.

**Fora de escopo (mantido):** edição geral de imagem (camadas, desfazer multi-nível, cores/espessura configuráveis), foco/focus-trap completo no overlay do anotador (ver limitação acima).

---

## 6. Modo revisita — diff entre duas coletas — ✅ Feito 2026-07-26

**Problema:** quando o marceneiro volta ao mesmo ambiente (pós-instalação, ou porque o cliente pediu mudança), hoje não há um jeito estruturado de comparar "o que mudou desde a última vez" — só abrir a sessão antiga e comparar manualmente.

**Entregue:** reaproveita a infraestrutura de **snapshots** (`sessionHistory.js`, já usada pela Central de recuperação) — um botão "Comparar com atual" por snapshot mostra um diff por ponto de medida (igual/mudou/novo/removido) contra a sessão ativa, com a mesma convenção de tolerância (`>` estrito = mudou, igual à tolerância ainda conta como "igual") que `designCompare.js` já usa para projeto×as-built — aqui aplicada a as-built×as-built de duas visitas.

| Camada | Arquivo | Papel |
|--------|---------|-------|
| `domain` | `js/domain/sessionRevisit.js` (novo) | Puro, sem imports: `diffSessionMeasures(oldSession, newSession, measureSteps, toleranceMm)` → `{id, title, oldMm, newMm, deltaMm, kind}[]`; `summarizeRevisitDiff(rows)` → contagens; `formatRevisitRow(row, fmt)` → linha de texto (formatter injetado pelo chamador, sem depender de `units.js`) |
| `ui` | `js/ui/recoveryView.js` | Novo botão `.recovery-compare` por snapshot; novo `renderRevisitDiffHtml(rows, summary, opts)` — tabela pura (mesmo padrão de escaping do resto do arquivo), esconde linhas "igual" por padrão (`opts.showUnchanged`) |
| `app` | `js/app/shell/libraryUi.js` | `onCompareSnapshot(snapshotId)` — chama `restoreSessionSnapshot` direto do domínio (mesmo padrão já usado por `onNewSession`/`pushSessionSnapshot` neste arquivo; não há um wrapper de adapter para isso), roda o diff contra a sessão ativa e injeta o HTML em `#recovery-diff-panel` |
| `html` | `index.html` | `#recovery-diff-panel`, painel vazio logo após `#recovery-list` |

**Desvio de arquitetura em relação ao planejado:** `sessionRevisit.js` **não** reaproveita `computeDesignDelta`/`normalizeDesignMm` de `designCompare.js` como o plano original sugeria — a assinatura de `computeDesignDelta` é para "uma entrada, designMm vs asBuiltMm", enquanto aqui são **duas entradas de duas sessões diferentes** sendo comparadas (asBuiltMm×asBuiltMm). Reescrever a lógica (curta, ~15 linhas) ficou mais claro do que forçar a função existente a um formato que não é o dela; a **convenção** de tolerância (comparação `>` estrita) foi mantida idêntica por design, só não há reuso de código.

**Testes:** `test/session-revisit.test.js` (17 testes) — igual dentro/na borda da tolerância, mudou além da tolerância (positivo e negativo), N/A↔medido em ambas direções conta como novo/removido (não só mudança de número), N/A nos dois lados omite a linha do resultado, `needsRecollect` sozinho não torna a entrada ausente (achado ao testar: essa combinação com `asBuiltMm` populado não ocorre via `recordTripleMeasure` real — spread alto zera `asBuiltMm` junto com marcar `needsRecollect` — testado simulando dado legado/hidratado com o flag setado à parte), casos vazios não lançam.

**Verificado visualmente no browser** (`npm start`, uma sessão "visita 1" salva como snapshot + sessão ativa "visita 2" com 1 medida igual, 1 mudou (+50 mm), 1 nova e 1 removida): clique em "Comparar com atual" produz o resumo "4 ponto(s) comparado(s): 1 igual(is), 1 mudou(ram), 1 novo(s), 1 removido(s)." e a tabela mostra só as 3 linhas relevantes (a "igual" fica oculta por padrão), com formatação de mm real via `api.fmt` (ex.: "4.050 mm") e a linha "mudou" marcada com "⚠ Mudou".

**Achado corrigido durante a verificação (não bloqueante, achado no typecheck, não na revisão adversarial — a etapa de revisão adversarial deste item não pôde rodar por limite de sessão do provedor, então a verificação foi feita diretamente):** `restoreSessionSnapshot(snapshotId)` estava sendo chamado com 1 argumento, mas a assinatura da função (`js/domain/sessionHistory.js`) exige `(snapshotId, store)` sem default — `npm run typecheck` pegou o erro (`TS2554`); corrigido passando `undefined` explicitamente para usar `localStorage` (comportamento já previsto pelo `resolveStore` interno da função).

**Fora de escopo (mantido):** comparar fotos/anexos entre visitas (o diff é só de pontos de medida — snapshots já não guardam fotos grandes, por design de `sessionHistory.js`), diff entre dois snapshots quaisquer (só snapshot × sessão ativa).

---

## Revisão final consolidada (2026-07-26) — itens 2, 3, 5 e 6

Depois dos quatro itens acima entregues, rodou-se uma revisão final única cruzando os quatro juntos (não mais item a item) — 5 dimensões em paralelo (i18n, XSS/escaping, precisão da documentação, interação de estado entre features, qualidade dos testes), com verificação adversarial de cada achado. Resultado: **2 bugs reais confirmados e corrigidos** (o vazamento de foto entre sessões do item 5 e o `aria-label` sem escape do item 2, ambos já documentados nas seções acima), **2 números de contagem desatualizados na documentação corrigidos** (`js/domain/` citado como "39 arquivos" num parágrafo que o resto do mesmo documento já dizia "40"; contagem de testes citada como "60", real é 64 — `README.md` e `DOCUMENTACAO.md` corrigidos), e **um achado de escopo real, não corrigido nesta passada**:

**i18n incompleto nos 4 itens novos (achado real, aceito conscientemente — não é pendência).** O projeto mantém um catálogo pt-BR/en-US completo (`js/domain/i18n.js`) e uma convenção estabelecida (`data-i18n`/`data-i18n-attr` em HTML estático, `t()` em HTML gerado por JS). Nenhum dos 4 itens novos passou por esse pipeline de tradução — a revisão listou 10 pontos concretos (o relatório PDF ilustrado inteiro, a seção nova de UI dele, o SVG da planta, o painel de revisita, o editor de fotos e seu prompt de texto, entre outros) que ficam em pt-BR fixo independente do locale da sessão. Nenhum é um bug funcional (nada quebra) — é só texto fixo em pt-BR nesses 4 pontos.

**Decisão (2026-07-26):** este projeto é usado só em pt-BR. Ponto final — não é uma lacuna, não é pendência, não é algo a revisitar depois. O catálogo en-US segue existindo e cobrindo o resto do app (o que já estava traduzido continua traduzido), mas os 4 itens novos ficarem em pt-BR fixo é o comportamento correto e definitivo para este projeto, não uma dívida técnica.

---

## 7. Leitura de medida por voz — ✅ Feito 2026-08-05

**Problema:** em campo, as duas mãos costumam estar ocupadas (trena + anotação); digitar 3 leituras por ponto é o gesto mais repetido do fluxo todo.

**Entregue:** botão `🎤 Falar leitura` no formulário de medida, com a **Web Speech API** do próprio browser (sem serviço de nuvem, sem custo). Preenche a **primeira leitura vazia** de r1/r2/r3 — tocar 3 vezes preenche as três, sem tirar a mão da trena.

| Camada | Arquivo | Papel |
|--------|---------|-------|
| `domain` | `js/domain/voiceInput.js` (novo) | `speechToReading(transcript, settings)` — puro: normaliza unidade falada por extenso ("centímetros" → `cm`), delega **todo** o parsing numérico em `parseUserLinear` (nenhuma lógica de número nova) e isola o primeiro número quando vem texto em volta |
| `app` | `js/app/shell/guideHandlers.js` | `onVoiceReadingDom()` liga `SpeechRecognition`/`webkitSpeechRecognition` (`lang: pt-BR`, `maxAlternatives: 3`), tenta as alternativas em ordem e injeta no primeiro campo vazio; `refreshVoiceReadingAvailability()` esconde o botão onde a API não existe |
| `html` | `index.html` | `#btn-voice-reading` + `#voice-reading-msg` (status), ambos dentro do formulário de medida |

**Decisões de escopo tomadas na implementação:**

- **Alternativas do reconhecedor, não só a primeira.** `maxAlternatives: 3` e a primeira alternativa que `speechToReading` conseguir interpretar vence — em obra com ruído, a 1ª hipótese do reconhecedor erra com frequência e a 2ª costuma ser a certa (comprovado no browser com um reconhecedor sintético devolvendo `["dois mil", "265 centímetros"]`: a 2ª foi usada).
- **Nunca inventa medida.** Sem número reconhecível, mensagem explícita (`Não entendi "…" como medida — fale só o número.`) e **nenhum** campo é tocado. Mesma disciplina do resto do produto.
- **Botão some onde a API não existe** (Safari/Firefox variam) em vez de oferecer um botão que falha.
- **Sem chave de i18n nova** (projeto pt-BR, regra vigente).

**Testes:** `test/voice-input-parsing.test.js` (10 testes) — número puro na unidade do projeto (mm e cm), unidade falada por extenso (`265 centímetros` → 2.650 mm; `800 milímetros` em projeto cm → 800 mm), vírgula decimal pt-BR, texto em volta, entrada não numérica → erro sem valor inventado, vazio/nulo sem lançar, caixa alta/espaços. O reconhecimento de voz em si continua fora dos gates automáticos (não testável em CI), como o plano original previa.

**Verificado no browser** (`npm start`, reconhecedor sintético): botão visível onde a API existe; 1º clique preenche `r1`, 2º preenche `r2`; com as 3 leituras já preenchidas, avisa em vez de sobrescrever.

**Onde entra na arquitetura:**

| Camada | Arquivo | Papel |
|--------|---------|-------|
| `ui`/`app` | `js/app/shell/guideHandlers.js` | Handler novo que liga `SpeechRecognition`, injeta o texto reconhecido nos campos `r1`/`r2`/`r3` existentes |
| `domain` | `js/domain/units.js` | Reaproveita `parseUserLinear`/parsing pt-BR já existente para interpretar o texto reconhecido — nenhuma lógica de parsing nova |

**Por que é "exploratório" e não "alto valor" como 1–3:** depende de uma API do browser fora do controle do projeto (comportamento varia por navegador/idioma/ruído de obra), então o retorno sobre o esforço é incerto até testar em campo de verdade. Entra como experimento de baixo custo (é só um botão + um listener), não como compromisso.

**Testes previstos:** `test/voice-input-parsing.test.js` cobrindo só a parte determinística (texto reconhecido → mm, reaproveitando os testes de `parseUserLinear` já existentes) — a parte de reconhecimento de voz em si não é testável em CI e fica de fora dos gates automáticos, registrado explicitamente como limitação (mesmo espírito do `PLANO-VALIDACAO-CAMPO-A11Y.md` para leitor de tela).

---

## Fora de escopo (não expandir a partir deste plano)

Reafirmando o que já está fechado em `DIVIDAS-RESIDUAIS.md` — nenhuma proposta acima deve crescer para dentro destas fronteiras:

- Medir em mm **só** por foto/IA (sem 3 leituras reais) — a lista de corte (#1) e a planta (#2) **usam** o as-built já medido, nunca o substituem.
- CAD 2D/3D editável — a planta (#2) é *visualização gerada*, não um editor.
- Backend multi-usuário em nuvem, contas, sync realtime — ver `D-S5-SYNC-LAN.md` para a única forma de sync já decidida (LAN, opt-in).
- Assinatura digital juridicamente certificada — a captura de assinatura em #3 é confirmação informal, documentada como tal.
- Bluetooth da trena, otimização de corte de chapa (nesting) — fora do foco do produto.

---

*Atualize este arquivo quando um item for priorizado (mover para um `PLANO-<ITEM>.md` dedicado, no mesmo padrão de `D-S5-SYNC-LAN.md`) ou implementado (mover a entrada para "Já resolvido" em `DIVIDAS-RESIDUAIS.md`).*
