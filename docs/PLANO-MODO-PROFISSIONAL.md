# Plano — Modo Profissional (3º modo de captura, livre/sequencial/vetorial)

**Status:** ✅ **entregue e validado para uso** (2026-08-04). MP1–MP7 concluídas.
**Complementa:** [PLANO-EVOLUCAO-PLANEJAMENTO.md](./PLANO-EVOLUCAO-PLANEJAMENTO.md) (F1 introduziu o seletor de modo no intake e "+ Adicionar elemento"; este plano acrescenta um 3º modo, não reabre F1–F6).
**Arquitetura de referência:** [DOCUMENTACAO.md §2](./DOCUMENTACAO.md) ("Modo de captura") e §9 (regra de camadas `domain` puro ← `ui` ← `app`).

> **Origem:** o dono do produto reportou insatisfação com os 2 modos existentes (Guiado/Lista livre) — os dois obrigam declarar quantidades de elementos antes de medir (perfil no Guiado; "+ Adicionar elemento" na Lista livre, mas paredes/larguras ficam de fora desse mecanismo, travadas em `MAX_WALLS=6`). Pedido: um modo genuinamente livre — o usuário insere parede por parede conforme mede (comprimento + ângulo/sentido de giro até a próxima), encaixa porta/janela/nicho/cortina na parede certa, sem número fixo. Ao final, a planta (horizontal e elevação por parede) é gerada com o formato real, ângulos incluídos.

---

## 1. Por que não dava pra só subir `MAX_WALLS`

O teto de 6 paredes (`js/domain/profiles.js:18`) está fisicamente acoplado a 3 sistemas independentes, confirmado lendo o código antes de desenhar este plano:

1. O `<select>` de quantidade no intake (`scopeControls.js`) só renderiza opções 1..6.
2. O catálogo estático `GUIDE_STEPS` (`js/domain/guide.js`) gera os steps de parede/pé-direito num loop `for (n=1; n<=MAX_WALLS; n++)` — **não é só um filtro**, steps de parede 7+ simplesmente não existem no array.
3. `js/domain/floorPlanLayout.js`'s solver só sabe desenhar um retângulo exato (4 paredes) ou um "L" por melhor-ajuste (6 paredes, sempre `approximate:true`) — porque, no próprio comentário do arquivo, **nenhum ângulo de parede é coletado em lugar nenhum do código**. Sem ângulo, reconstruir a forma de 7+ paredes seria inventar dado.

A resposta certa não era destravar esses 3 sistemas — é criar um **caminho de dados paralelo, auto-contido**, que colete o dado que sempre faltou (ângulo/sentido de giro real) e ande o polígono diretamente, sem precisar "adivinhar" formato.

## 2. Decisões de produto (confirmadas com o usuário antes de implementar)

1. **Modo Profissional é independente dos outros 2** — sem troca em runtime. O toggle Guiado⟷Lista livre continua exatamente como estava. Profissional é a 3ª opção do seletor do intake; uma vez que a sessão está em `guideViewMode==='pro'`, o segmented-control **some por completo** da tela do guia (não fica só desabilitado) — não existe caminho de voltar pra Guiado/Lista livre no mesmo levantamento, porque o percurso livre (N paredes, ângulos reais) não cabe no catálogo fixo dos outros 2 modos.
2. **Planta horizontal E elevação vertical na mesma entrega**, mesmo a elevação não tendo nenhuma infraestrutura prévia no app. Escopo deliberado: visualização gerada a partir do que o próprio fluxo já coleta (pé-direito, rebaixo de teto, aberturas posicionadas, desaprumo) — **não** é modelagem 3D nem análise estrutural, mesmo princípio já usado na planta horizontal ("visualização gerada, não CAD editável").

## 3. Modelo de dados

Schema v4 (`js/domain/session.js`), aditivo sobre v3:

```js
session.proSequence: ProSequenceItem[]   // default []
session.proSequenceClosed: boolean        // default false — "Fechar perímetro"
session.guideViewMode: 'wizard'|'list'|'pro'
```

```js
ProWallItem = {
  kind: 'wall', id, order,               // 'prow_<order>'
  lengthMeasureId,                        // 'pro_wall_<order>_length' — MeasureEntry normal (3 leituras)
  turnDeg, turnDirection,                 // deflexão do heading (0..180) após esta parede; default 90/'left'
  heightMeasureId,                        // null = usa o pé-direito padrão do ambiente
  ceilingDrop, plumb,                     // null | { measureIds... } — sub-detalhes opcionais por parede
}
ProOpeningItem = {
  kind: 'opening', id, typeId, order,     // 'proo_<typeId>_<order>' — contador PRÓPRIO por tipo
  hostWallId,                             // aponta pra um ProWallItem.id (nunca inventado)
  offsetMeasureId,                        // distância do início da parede-anfitriã
  dimMeasureIds,                          // reusa dimKeys do catálogo (elementCatalog.js), sem a dim de posição antiga
}
```

**Tipos de abertura suportados:** `door`, `window`, `niche`, `curtain` — todos hospedáveis numa única parede + deslocamento lateral. **Pilar fica de fora de propósito**: seu posicionamento nativo no catálogo é por distância a DUAS paredes (`to_wall_a`/`to_wall_b`), não se encaixa no modelo de 1 parede-anfitriã — continua sendo medido via o mecanismo antigo (módulo/quantidade), não pela sequência.

**Mutação deliberadamente simples:** itens só são **acrescentados**; só o **último** pode ser desfeito; qualquer item existente pode ser **editado** in-place. Inserção/remoção no meio da sequência fica fora do escopo — mesmo raciocínio que já existia pra excluir parede/largura do "+ Adicionar elemento" da Lista livre (mudar contagem no meio da coleta reabre a numeração inteira).

**Namespace `pro_*` nunca colide com o catálogo estático** — todo `idPattern` existente é ancorado com `^`, então `pro_wall_7_length` nunca casa com `/^wall_(\d+)_/`. Único ponto real de atrito: `audit.js`'s checagem de `orphan_measure` precisa do catálogo dinâmico (`stepsFromProSequence`) somado ao estático quando `guideViewMode==='pro'`, senão toda medida `pro_*` gera falso-positivo.

## 4. Motor geométrico

`js/domain/proSequence.js`'s `walkProSequence(session)` generaliza `floorPlanLayout.js`'s `walkPolygon` (que só sabe girar 90° fixo numa única reentrância) pra deflexão livre por parede, N ilimitado:

- Anda `pos=(0,0)`, `heading=0`; cada parede avança `pos` por `mm·headingVector(heading)`, depois `heading += turnDirection==='right' ? -turnDeg : +turnDeg`.
- Parede sem leitura ainda não avança a posição (não inventa comprimento) — o segmento fica de fora, mas o resto da prévia continua desenhável (`missingWallCount` sinaliza quantas faltam).
- `closeGapMm`/`toleranceMm` só são calculados quando o usuário confirma "Fechar perímetro" — nunca autocorrige o gap, só reporta (`toleranceMm = max(15, perímetro×0.004)`, heurística de ~1:250, a calibrar com uso real).
- `detectSelfIntersections` (O(N²) sobre pares não-adjacentes) pega o risco real de um `turnDirection` errado virar uma "borboleta" silenciosa — sinal explícito na planta em vez de um desenho errado sem aviso.
- Cada abertura é projetada no segmento da sua parede-anfitriã via `offsetMeasureId`; offset fora do intervalo `[0, comprimento da parede]` é **sinalizado, nunca clampado em silêncio** (o valor bruto fica preservado, só o ponto desenhado é limitado à parede).

## 5. Arquivos por camada

| Camada | Arquivo | Papel |
|---|---|---|
| domain | `js/domain/proSequence.js` (novo) | CRUD da sequência + motor geométrico (`walkProSequence`) + funil de steps (`stepsFromProSequence`) |
| domain | `js/domain/proPlanView.js` (novo) | SVG puro da planta horizontal (N-gono real, aberturas posicionadas) |
| domain | `js/domain/proElevationView.js` (novo) | SVG puro da elevação por parede (pé-direito, rebaixo, aberturas, prumo) |
| domain | `js/domain/elementCatalog.js` | `buildDimStepsForInstance` (novo export aditivo) — reusa textos/roles do catálogo sob um namespace de id customizado |
| domain | `js/domain/session.js` | Migração v3→v4, typedef, ternárias de `guideViewMode` |
| domain | `js/domain/sessionStages.js` | `setGuideViewMode` generalizado pra 3 vias |
| domain | `js/domain/audit.js` | Fix do falso-positivo `orphan_measure` em sessão pro |
| domain | `js/domain/dimensions.js` | `getMeasureRole` — fallback de rótulo pros ids `pro_*` |
| domain | `js/domain/export.js` | Seção de planta + nova seção de elevações no relatório ilustrado |
| ui | `js/ui/proGuideView.js` (novo) | Tela de captura sequencial — prévia da planta, timeline, pickers |
| ui | `js/ui/reviewPanels.js` | `renderFloorPlanPanel`/`renderPerimeterPanel` pro-aware + `renderProElevationsPanel` (novo) |
| app | `js/app/store.js` | `proPendingAction`/`proActiveCreationQueue` (efêmeros, resetados em `renderIntake()`) |
| app | `js/app/controllers/proSequenceController.js` (novo) | Orquestração — encadeamento da fila de criação, picker de ângulo |
| app | `js/app/sessionHelpers.js` | Funil único `stepsForSession`/`measureStepsForSession` |
| app | `js/app/shell/guideHandlers.js` | 3º branch de `renderGuidePanel`, navegação pro-aware |
| app | `js/app/shell/scopeControls.js` | 3º botão do intake, esconde paredes/aberturas hospedáveis do escopo avançado |
| — | `index.html`, `css/styles.css` | 3º botão, `#pro-guide-view`, `#pro-elevations-panel`, estilos `.pro-*` |

## 6. Fluxo de captura (UX)

1. Intake: botão "Profissional" no seletor de modo — esconde os seletores de quantidade de parede/largura/porta/janela/nicho/cortina (substituídos por uma nota), mantém pilar/MEP/acabamentos/extras normais.
2. Guia: "+ Adicionar parede" abre o formulário de 3 leituras reaproveitado (`#guide-step-view`); ao confirmar, abre o picker de ângulo (chips "90° esquerda"/"90° direita"/"Reto"/"Outro ângulo…" com input + toggle de sentido) — "90° esquerda" pré-selecionado por bater com a convenção anti-horária já usada no resto do app.
3. "+ Adicionar elemento" → escolhe tipo (chips) → escolhe parede-anfitriã (lista, mais recente primeiro) → encadeia os campos de dimensão automaticamente (offset → largura → altura → ... conforme o tipo), sempre reaproveitando o formulário de 3 leituras.
4. Timeline mostra cada item com prévia da planta ao vivo (SVG atualiza a cada confirmação); só o último item tem "Desfazer"; "Editar" reabre qualquer campo já preenchido.
5. "Fechar perímetro" — não bloqueia nada, só calcula e mostra o desvio de fechamento se houver.
6. Revisão: planta horizontal + uma elevação por parede (grid de cards), mais o painel de fechamento de perímetro — tudo com dados reais, sem depender do relatório baixável.

## 7. Cortes de escopo deliberados (não são bugs)

- **Pilar não é hospedável na sequência** (§3) — continua via módulo/quantidade normal.
- **Sem inserção/remoção no meio da sequência** — só append + desfazer-o-último + editar in-place.
- **Rebaixo de teto/desaprumo por parede são opt-in** — um pé-direito padrão global cobre o caso comum (teto uniforme); ligar o sub-detalhe por parede é uma ação explícita, não uma pergunta obrigatória em toda parede.
- **Elevação não desenha prumo como inclinação real** — só uma linha de referência anotada e visualmente amplificada (8×), pra nunca sugerir precisão estrutural que o dado não tem.
- **DXF/CAD-BIM ainda não carregam geometria vetorial do Modo Profissional** — só os exports tabulares (relatório humano, CSV, CAD-JSON/texto por lista de medidas) e o relatório ilustrado (HTML/PDF) têm as plantas/elevações. Adicionar coordenadas reais ao CAD-JSON/DXF é trabalho futuro, não incluído aqui.

## 8. Testes

- `test/session-schema-recovery.test.js` — migração v3→v4, CRUD puro (13 casos novos).
- `test/pro-sequence-geometry.test.js` — motor geométrico (19 casos: retângulo, N-gono livre N=7/9/12, dados parciais, ângulos de borda, projeção de abertura, auto-interseção).
- `test/pro-sequence-steps-funnel.test.js` — funil `stepsForSession`/`measureStepsForSession` (14 casos).
- `test/audit-deep.test.js`, `test/measureIds.test.js` — regressão de namespace/auditoria (5 casos novos).
- `test/capture-mode-flow.test.js` — seletor de modo no intake (1 caso Playwright novo).
- `test/pro-plan-view.test.js`, `test/pro-elevation-view.test.js` — SVGs (17 casos).
- `test/pro-guide-flow.test.js` — fluxo completo no guia real, Playwright (7 casos, incluindo 1 ponta-a-ponta: 6 paredes em ângulo livre + 2 tipos de abertura + revisão).
- `test/arch-controllers.test.js` — `proSequenceController`, encadeamento da fila de criação (10 casos).
- `test/illustrated-report.test.js` — seções novas no relatório ilustrado (4 casos).

Gate completo ao final: `npm test && npm run lint && npm run typecheck && npm run audit && npm run coverage` + `npm run pwa:build && npm run pwa:check` — todos verdes.

## 9. Se for estender depois

- **Inserção/remoção no meio da sequência** — hoje só append/desfazer-último/editar. Precisaria de uma estratégia de renumeração (ou manter `order` estável e desacoplar de "posição no array").
- **Pilar hospedável** — exigiria um segundo modelo de posicionamento (2 distâncias a 2 paredes) coexistindo com o modelo de 1-parede+offset.
- **Coordenadas reais no CAD-JSON/DXF** — hoje só a planta/elevação SVG do relatório ilustrado carrega geometria; os exports "de máquina" continuam só com a lista de medidas.
- **Tolerância de fechamento calibrada** — a heurística atual (`max(15, perímetro×0.004)`) é um ponto de partida; vale revisar com uso de campo real.
