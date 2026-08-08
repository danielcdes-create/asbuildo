# Plano — Evolução do Asbuildo para ferramenta de planejamento

**Status:** ✅ **FECHADO (histórico)** — entregue e validado (2026-08-01). F1–F6 concluídas.  
**Não é plano aberto.** Trabalho futuro: [PLANO-VIGENTE.md](../PLANO-VIGENTE.md).  
**Complementa (histórico):** [PLANO-MELHORIAS-FUTURAS.md](./PLANO-MELHORIAS-FUTURAS.md) (itens 1 e 4 absorvidos por F5/F3.c; item 7 voz fechado 2026-08-05) e [DIVIDAS-RESIDUAIS.md](../DIVIDAS-RESIDUAIS.md).  
**Arquitetura de referência:** [DOCUMENTACAO.md §9](../DOCUMENTACAO.md#9-arquitetura-técnica) — a regra de camadas (`domain` puro ← `ui` ← `app`) vale para tudo aqui, sem exceção.

> **Origem:** três perguntas do dono do produto — (1) o modo Guiado/Livre não deveria ser escolhido **antes** do setup de componentes? (2) faz sentido limitar os itens/quantidades medíveis, ou deveria caber mais coisa (ex.: nichos numa suíte, para planejar armário)? (3) o app deveria ser uma **ferramenta completa de planejamento** — marcenaria de precisão, cortinas/persianas, rebaixamento de teto, melhorias pós-as-built.
>
> Este documento responde as três com base no que o código realmente faz hoje, e decompõe a resposta em fases implementáveis.

---

## 0. Como ler este documento

Cada fase (F1…F6) é autocontida e tem: **objetivo**, **por que agora**, **arquivos por camada**, **contrato de API** (assinaturas puras do `domain`), **testes previstos**, **critério de aceite** e **riscos**. As fases estão em ordem de dependência, mas F1 e F6 são independentes de todo o resto e podem ser feitas a qualquer momento.

**Regras invioláveis em qualquer fase** (são o que mantém o projeto saudável hoje):

1. `js/domain/` não importa de `js/app/` nem de `js/ui/`. Nunca.
2. Todo ID de medida existente (`door_1_width`, `curtain_2_track_height`, …) continua válido para sempre — sessões salvas em `localStorage` e arquivos `.json` de campo dependem disso. Mudança de forma = migração em `migrateSessionSchema` + alias em `measureIds.js`.
3. IA sugere escopo; **nunca** produz milímetros.
4. Arquivo novo em `js/` → rodar `npm run pwa:build` (regenera `sw-precache.js`), senão `npm run pwa:check` quebra no CI.
5. Fim de qualquer fase: `npm test && npm run lint && npm run typecheck && npm run audit && npm run coverage` verdes.
6. O app é usado **em campo, no celular** (Galaxy S23 Ultra, uma mão, luz forte). Toda UI nova é touch-first: alvo mínimo ~44 px, nada que dependa de hover, nada que exija digitar mais do que o necessário.

---

## 1. Diagnóstico — o que o código diz hoje

### 1.1 O escopo é declarado antes de o usuário ter contexto para declará-lo

Hoje o intake (`index.html`, seção `#panel-intake`) pede, nesta ordem: fotos amplas → IA opcional → descrição → biblioteca/recuperação/privacidade → **perfil + módulos + quantidades** (linha ~415) → nome → configurações SI → "Continuar para o guia".

A escolha **Guiado vs. Lista livre** só aparece depois, dentro de `#panel-guide` (linha ~647), como um botão segmentado de navegação.

O problema não é estético. As duas coisas estão em ordem invertida em relação ao que elas significam:

| Momento | O que o app pede | O que o usuário sabe nesse momento |
|---------|------------------|-------------------------------------|
| Intake | "quantas portas, janelas, pilares, rebaixos, pares no piso, trechos de rodapé…" | Acabou de entrar no cômodo. Tirou 1–5 fotos. **Ainda não contou nada.** |
| Guia (depois) | "quer percorrer em ordem ou pular direto?" | Já declarou tudo — a lista já está congelada |

E há uma relação escondida entre as duas: **as quantidades existem para servir o modo Guiado.** O wizard precisa de uma lista linear finita para poder dizer "etapa 7 de 41" e ter um "Próxima". A Lista livre não precisa disso — ela é um menu. Exigir a declaração antecipada de quantidades no modo Livre é impor a cerimônia de um modo ao outro.

### 1.2 O catálogo de elementos é fechado por construção

`js/domain/profiles.js` define 17 tipos contáveis (`COUNTABLE_KINDS`, linha 23) com teto global `MAX_INSTANCE = 3` (portas, janelas, cortinas, pilares, rebaixos, bancadas, rodapés, pares no piso, prumos, tomadas, interruptores), `2` (geladeira, fogão, pia), `6` (paredes) e `5` (slots livres `custom_N`).

O mecanismo de escape para "o que o catálogo não tem" é o módulo **Medidas extras** — mas cada slot `custom_N` (`js/domain/guide.js:1059+`) é **uma única leitura tripla com um nome livre**, não um objeto. Consequência concreta, usando o exemplo do próprio dono do produto:

> *"na suíte, poderia existir nichos, prontos pra serem medidos de modo a serem planejados armários planejados"*

Um nicho precisa de no mínimo **largura + altura + profundidade + altura da base ao piso** = 4 slots dos 5 disponíveis. **Dois** nichos são impossíveis. E o resultado sai no relatório como quatro linhas soltas ("largura do nicho", "altura do nicho"…) sem nenhuma relação entre si — `dimensions.js` não sabe que aquilo é um objeto com L×P×A, então o bloco "Elementos (L × P × A)" da revisão ignora tudo.

Por que o catálogo não cresce: **adicionar um tipo de elemento hoje toca 8 arquivos de domínio**. Medido com `grep` no tipo mais recente (`curtain`): `profiles.js` (8 ocorrências), `guide.js` (9), `guideImages.js` (9), `dimensions.js` (27), `intExt.js` (2), `export.js` (1), `i18n.js` (3), `i18n-guide-en.js` (2), `aiScope.js` (2) — mais 38 asserções de teste. `MEASURE_ROLES` (`dimensions.js:162`) é uma tabela **escrita à mão, uma entrada por instância** (`pillar_1_width`, `pillar_2_width`, `pillar_3_width`, …).

Ou seja: o limite não é uma decisão de produto, é o **custo marginal de um tipo novo**. Subir `MAX_INSTANCE` de 3 para 8 hoje significaria escrever centenas de entradas de `MEASURE_ROLES` à mão.

### 1.3 O app documenta o que existe; não planeja o que vai ser feito

Todo o vocabulário atual é as-built: "largura do vão", "altura do peitoril", "profundidade do nicho da geladeira". O output final é uma tabela de medidas + planta + relatório.

Falta a metade seguinte, que é onde o trabalho realmente acontece:

- **Marcenaria:** de "vão de 2.410 mm entre paredes" para "armário de 2.404 mm, com painel de arremate de 12 mm à direita porque a parede não é paralela, calço de 8 mm à esquerda porque o piso cai, e recorte para a tomada a 1.150 mm do canto".
- **Cortina/persiana:** de "vão de 1.800 mm" para "trilho de 2.100 mm (150 mm de transbordo de cada lado), 4 suportes, fixado a 2.550 mm do NPA, queda de 2.520 mm, folga de profundidade insuficiente por causa do split a 2.300 mm".
- **Rebaixo de teto:** de "pé-direito 2.720 mm" para "forro final a 2.480 mm; armário alto sob a sanca fica com 2.390 mm úteis".

`designCompare.js` (projeto × as-built, tolerância 5 mm) é o único embrião dessa camada — mas é **por ponto de medida isolado**, não por conjunto/zona. Não existe nenhum objeto no domínio que diga "estas 5 medidas juntas descrevem o vão onde vai o armário da suíte".

**A pergunta 3 é, na verdade, uma pergunta de modelo de dados, não de features.**

---

## 2. Decisões de produto propostas

### Pergunta 1 — modo antes do escopo?

**Sim, com uma reformulação.** Não basta mover o botão: a resposta ao "como você quer levantar?" deve **mudar o que o intake pede**.

| Modo escolhido no intake | O que o intake mostra | Onde as quantidades são decididas |
|--------------------------|------------------------|-----------------------------------|
| **Guiado** ("me conduza") | Só o **perfil** + descrição/fotos. Módulos e quantidades ficam num `<details>` fechado, "Ajustar detalhes (opcional)" | O perfil decide. O usuário ajusta só se quiser |
| **Lista livre** ("eu sei o que preciso") | Editor de escopo completo, aberto | **No guia, sob demanda** — botão "+ Adicionar elemento" cria a instância na hora, com o cômodo na frente |

O botão segmentado no topo do guia **permanece** (troca reversível, sem perda de dados — comportamento já existente e testado). Ele passa a refletir a escolha feita no intake em vez de ser o primeiro lugar onde ela aparece.

Ganho real: no modo Livre o usuário deixa de precisar adivinhar contagens antes de olhar para as paredes. Ele entra, olha, e adiciona.

### Pergunta 2 — limitar os itens?

**Não limitar — mas a solução não é subir o número.** Subir `MAX_INSTANCE` de 3 para 8 sem mexer na estrutura significa escrever ~300 entradas de `MEASURE_ROLES` à mão e inflar o catálogo estático de 158 para ~500 etapas, sem resolver o problema de fundo (não dá para acrescentar *tipo* novo, só *quantidade* dos tipos que já existem).

A resposta certa é **tornar o catálogo dirigido por dados** (F2): declarar um tipo de elemento uma vez, num objeto, e derivar dele as etapas do guia, os roles de dimensão, os defaults de face, o mapa da IA e as imagens. Com isso:

- adicionar "nicho" vira uma **edição de dados**, não uma mudança de código em 8 arquivos;
- o teto por tipo vira um campo (`maxInstances`), ajustável por tipo, não uma constante global;
- os slots `custom_N` voltam a ser o que deveriam ser (medida avulsa de uma dimensão só) em vez de muleta para objetos inteiros.

E aí sim (F3) entram os tipos que faltam para o trabalho real: **nicho**, **zona de armário**, **viga aparente**, **sanca**, **soleira**, **split/AC**, **prumada aparente**, **quadro de luz**.

### Pergunta 3 — ferramenta completa de planejamento?

**Sim, e o caminho é uma camada nova, não mais medidas.** Proposta: **Zonas de projeto** (F4) — um objeto de primeira classe que amarra medidas as-built já coletadas a uma intervenção pretendida, e devolve os números que o marceneiro/instalador usa: vão controlante, desconto de prumo, calço de desnível, folgas, obstáculos dentro da zona, avisos.

Isso é o que transforma o Asbuildo de "caderno de medidas muito bom" em "ferramenta que responde a pergunta seguinte". E é o que dá sentido pleno à **lista de corte** (item 1 do roadmap antigo, ainda aberto): uma lista de corte alimentada por zonas de projeto é útil; alimentada por medidas cruas, é aritmética.

---

## 3. Fases

### F1 — Modo de captura antes do escopo + escopo sob demanda — ✅ Feito 2026-08-01

**Objetivo:** o usuário escolhe *como* quer levantar antes de declarar *o que* vai medir; no modo Livre ele pode adicionar elementos durante a coleta, sem voltar ao intake.

**Por que agora:** independente de todo o resto, valor imediato em campo, baixo risco (reusa `session.guideViewMode`, que já existe, já persiste e já tem teste E2E).

#### F1.a — Seletor de modo no intake

| Camada | Arquivo | Mudança |
|--------|---------|---------|
| `html` | `index.html` | Novo bloco `#capture-mode-chooser` inserido **imediatamente antes** do `<h3>` de escopo/módulos (hoje linha ~415). Dois botões `#btn-capture-mode-wizard` / `#btn-capture-mode-list` com `aria-pressed`, mesmo padrão visual de `.guide-mode-toggle`, + um `.help-rule` explicando a diferença em uma frase cada + info-tip "i" com o detalhe |
| `html` | `index.html` | O bloco de módulos/quantidades (`#module-fieldset` + `#scope-summary`) passa a viver dentro de um `<details id="scope-advanced">`; `#cfg-profile` e `#profile-desc` ficam **fora** dele (sempre visíveis) |
| `app` | `js/app/shell/scopeControls.js` | `applyCaptureModeToIntake(mode)` — `mode==='wizard'` ⇒ `#scope-advanced` fechado e com sumário textual do que o perfil ligou; `mode==='list'` ⇒ aberto. Não esconde nada com `display:none`: o `<details>` continua acessível e o conteúdo continua no DOM (os testes E2E existentes clicam nesses checkboxes) |
| `app` | `js/app/shell/domShell.js` | Wiring dos dois botões → `setGuideViewMode(session, mode)` (já existe em `sessionStages.js:31`) + persistir + `applyCaptureModeToIntake`. Refletir o estado atual ao renderizar o intake (`renderIntake()`) |
| `app` | `js/app/shell/guideHandlers.js` | Nenhuma mudança de lógica — o toggle do guia já chama `setGuideViewMode`. Só garantir que ambos os pontos leem/escrevem a mesma fonte |

**Cuidado de compatibilidade:** `createSession()` já nasce com `guideViewMode: 'list'` (`session.js:270`) e `hydrateSession` cai para `'wizard'` em sessão legada sem o campo (`session.js:313`). **Manter os dois comportamentos exatamente como estão** — há teste cobrindo (`test/session-schema-recovery.test.js`). O seletor do intake apenas expõe e edita o que já existe.

#### F1.b — "+ Adicionar elemento" no modo Lista livre

| Camada | Arquivo | Mudança |
|--------|---------|---------|
| `domain` | `js/domain/sessionScope.js` | `addElementInstance(session, countKey)` → `{ session, addedInstance, firstStepId, atMax }`. Puro. Liga o módulo correspondente se estiver desligado **e** incrementa `quantities[countKey]` em 1 (respeitando `COUNTABLE_KINDS[kind].max`). Devolve `atMax: true` sem alterar nada se já estiver no teto |
| `domain` | `js/domain/profiles.js` | `listAddableElements(scope)` → `{ countKey, moduleId, label, current, max, atMax }[]` — a lista que a UI oferece, incluindo tipos cujo módulo está **desligado** (adicionar liga) |
| `ui` | `js/ui/freeGuideView.js` | Rodapé fixo da lista: botão "+ Adicionar elemento a medir" → painel com a lista de `listAddableElements`, agrupada, com contagem atual ("Janela — 2 no escopo"). Itens no teto ficam desabilitados com o motivo visível |
| `app` | `js/app/shell/guideHandlers.js` | `onAddElement(countKey)` — chama o domínio, persiste, re-renderiza a lista e **abre direto a primeira etapa da nova instância** (`openGuideAtStepId(firstStepId)`, que já existe). Mensagem de confirmação em `aria-live` |

**Regra de escopo desta sub-fase:** o botão aparece **só no modo Lista livre**. No Guiado a lista é linear por definição; adicionar no meio confunde a barra de progresso. (Quem quiser adicionar no Guiado troca de modo — a troca é sem perda de dados.)

**Contrato:**

```js
// js/domain/sessionScope.js
/**
 * @param {Session} session
 * @param {string} countKey  chave de COUNTABLE_KINDS ('window', 'niche', …)
 * @returns {{ session: Session, addedInstance: number|null, firstStepId: string|null, atMax: boolean }}
 */
export function addElementInstance(session, countKey) { /* … */ }
```

**Testes previstos:** `test/scope-on-demand.test.js` — adicionar tipo com módulo desligado liga o módulo e vai para instância 1; adicionar tipo já com 2 vai para 3; adicionar no teto devolve `atMax` e **não** muta a sessão; `firstStepId` corresponde a uma etapa que `isStepActive` considera ativa depois da adição; chave inexistente não lança e devolve `atMax:true`. E2E `test/capture-mode-flow.test.js` — escolher Guiado no intake abre o guia em wizard; escolher Livre abre em lista; "+ Adicionar elemento" cria Janela 2 e abre a etapa dela.

**Critério de aceite:** um levantamento completo de sala pode ser feito **sem tocar em nenhum seletor de quantidade no intake** — escolhendo "Lista livre", entrando e adicionando os elementos conforme aparecem.

**Riscos:** o `<details>` fechado pode fazer o usuário do modo Guiado achar que perdeu os módulos → mitigar com sumário textual sempre visível ("Perfil Sala/quarto: 11 módulos ligados · 41 medidas"). E os testes E2E existentes que clicam em `#module-checks` precisam abrir o `<details>` antes (ou o modo default do teste é Livre) — verificar `test/i18n-screens.test.js` e `test/guide-flow-fluidity.test.js`.

**Entregue (2026-08-01):** seletor Guiado/Lista livre no intake (`#btn-capture-mode-wizard` / `#btn-capture-mode-list`), escopo avançado em `<details>`, `addElementInstance` + `listAddableElements`, botão "+ Adicionar elemento" na Lista livre. Testes: `test/capture-mode-flow.test.js` (F1.a + F1.b Playwright), `test/scope-on-demand.test.js`.

---

### F2 — Catálogo de elementos dirigido por dados *(habilitador)* — ✅ Feito 2026-08-01

**Objetivo:** declarar um tipo de elemento **uma vez**, e derivar dele tudo o que hoje é escrito à mão em 8 arquivos.

**Por que agora:** sem isto, F3 (elementos novos) custa 8 arquivos por tipo e é insustentável; e o teto de instâncias não pode subir.

**Isto é um refactor de valor zero para o usuário.** Ele só se justifica como habilitador de F3/F4 — e só é seguro com a rede de proteção descrita abaixo. Não fazer "de leve": ou faz com o teste de caracterização, ou não faz.

#### Passo 1 — rede de proteção antes de qualquer mudança

Criar `test/element-catalog-snapshot.test.js` + fixture `test/fixtures/guide-catalog.snapshot.json`, gerado do catálogo **atual**, contendo para cada uma das 158 etapas: `id`, `section`, `kind`, `title`, `required`, `defaultFace`, `unit`, `image`, e a ordem exata. Mais: o dump de `MEASURE_ROLES`, de `COUNTABLE_KINDS` e do resultado de `inferModuleFromId` para cada id.

O teste falha se **qualquer** um desses valores mudar. Todo o resto de F2 é feito com esse teste verde. Ao final, o snapshot deve estar **byte-idêntico** ao inicial.

#### Passo 2 — o módulo novo

`js/domain/elementCatalog.js` (novo, puro, `// @ts-check`):

```js
/**
 * @typedef {object} ElementDimSpec
 * @property {string} key            sufixo do id → `${type}_${n}_${key}`
 * @property {'width'|'depth'|'height'|'length'|'diagonal'|'custom'} role
 * @property {'X'|'Y'|'Z'|null} axis
 * @property {boolean} fromNPA
 * @property {'int'|'ext'|null} face
 * @property {'mm'|null} unit
 * @property {(n: number) => string} title
 * @property {(n: number) => string} why
 * @property {(n: number) => string} how
 * @property {(n: number) => string} toolTip
 * @property {(n: number) => boolean} [required]   default: n === 1 && primeira dim
 * @property {string} [image]                       nome do SVG em assets/guide/
 *
 * @typedef {object} ElementTypeSpec
 * @property {string} id             'door', 'niche', …
 * @property {string} moduleId       id em MODULE_DEFS (normalmente igual)
 * @property {string} countKey       chave em COUNTABLE_KINDS (normalmente igual)
 * @property {string} section        seção do guia
 * @property {number} maxInstances
 * @property {number} defaultQty
 * @property {(n: number) => string} instanceLabel
 * @property {string|null} aiKey     chave no JSON da IA (null = IA não sugere)
 * @property {ElementDimSpec[]} dims
 * @property {string} [groupRole]    'box' quando width+depth+height formam um objeto L×P×A
 */

/** @type {Record<string, ElementTypeSpec>} */
export const ELEMENT_TYPES = { /* door, window, pillar, … + os novos de F3 */ };

/** @returns {import('./guide.js').GuideStep[]} */
export function buildStepsForType(typeId) { /* 1..maxInstances */ }

/** @returns {import('./guide.js').GuideStep[]} */
export function buildAllElementSteps() { /* todos os tipos, na ordem declarada */ }

/** @returns {Record<string, {role,label,axis,fromNPA,group?}>} entradas de MEASURE_ROLES */
export function buildMeasureRoles() {}

/** @returns {Record<string, {max,idPattern,label}>} entradas de COUNTABLE_KINDS */
export function buildCountableKinds() {}

/** @returns {Record<string,string>} ELEMENT_TO_MODULE para aiScope */
export function buildAiElementToModule() {}

/** @returns {Record<string,string>} ELEMENT_TO_QTY para aiScope */
export function buildAiElementToQty() {}

/** @returns {'int'|'ext'|null} */
export function defaultFaceForMeasure(measureId) {}
```

#### Passo 3 — migrar consumidor por consumidor, um commit por vez

| Ordem | Arquivo | O que muda | Como validar |
|-------|---------|------------|--------------|
| 1 | `js/domain/guide.js` | As 12 funções `buildXSteps()` viram `buildStepsForType('x')`. A ordem de concatenação em `GUIDE_STEPS` **não muda** | snapshot |
| 2 | `js/domain/dimensions.js` | `MEASURE_ROLES = { ...buildMeasureRoles(), ...ROLES_AVULSOS }` — a tabela manual fica só para ids que não pertencem a nenhum tipo (`wall_N_length`, `width_N`, `diagonal_N`, `custom_N`, pé-direito) | snapshot |
| 3 | `js/domain/profiles.js` | `COUNTABLE_KINDS = { ...buildCountableKinds(), ...KINDS_AVULSOS }`; `inferModuleFromId` consulta o catálogo primeiro e mantém os `if` legados como fallback | snapshot |
| 4 | `js/domain/intExt.js` | Defaults de face vêm de `defaultFaceForMeasure` | snapshot |
| 5 | `js/domain/aiScope.js` | `ELEMENT_TO_MODULE`/`ELEMENT_TO_QTY` derivados (só tipos com `aiKey`) | `test/ai-scope.test.js` |
| 6 | `js/domain/guideImages.js` | Mapa derivado de `dims[].image`, com o mapa manual como override | snapshot |
| 7 | `js/domain/i18n-guide-en.js` | Nenhuma mudança estrutural — o tradutor mecânico opera sobre o texto gerado | `test/i18n-screens.test.js` |

**Critério de aceite:** snapshot idêntico, `npm run audit` verde (o `mega-audit.mjs` lê o catálogo real e compara contra expectativas — ele é uma segunda rede independente), todos os gates verdes, e a contagem de arquivos de `js/domain/` atualizada em `DOCUMENTACAO.md` §9.2 (40 → 41).

**Riscos:** ordem de etapas alterada sem querer (o snapshot pega); `MEASURE_ROLES` com uma chave a menos faz uma medida sumir do bloco "Elementos (L×P×A)" da revisão (o snapshot pega); `registerCatalogStepModules` é chamado no load do guia e popula `STEP_MODULES` — se o catálogo passar a ser construído preguiçosamente, essa chamada tem de continuar acontecendo **antes** do primeiro `isStepActive` (hoje é módulo-scope em `guide.js`; **manter assim**, não tornar lazy nesta fase).

#### Entregue (2026-08-01)

| Camada | Arquivo | Papel |
|--------|---------|-------|
| `domain` | `js/domain/elementCatalog.js` (**novo**, módulo-folha) | `ELEMENT_TYPE_SPECS` (13 tipos / 14 componentes) + `buildStepsForType`, `buildAllElementSteps`, `buildMeasureRoles`, `buildCountableKinds`, `buildModuleIdPrefixes`, `buildAiElementToModule`/`Qty`, `buildImageMap`, `defaultFaceForMeasure` |
| `domain` | `js/domain/guide.js` | builders multi-instância → `buildStepsForType('…')`; ordem de `GUIDE_STEPS` (158) preservada; `registerCatalogStepModules` continua no load do módulo |
| `domain` | `js/domain/dimensions.js` | `MEASURE_ROLES` = roles do catálogo + avulsos (paredes, diagonais, custom, pé-direito…) |
| `domain` | `js/domain/profiles.js` | `COUNTABLE_KINDS` + prefixos de módulo derivados do catálogo; `inferModuleFromId` consulta o catálogo primeiro |
| `domain` | `js/domain/intExt.js` | `defaultFaceForMeasure` delega ao catálogo |
| `domain` | `js/domain/aiScope.js` | `ELEMENT_TO_MODULE` / `ELEMENT_TO_QTY` derivados (tipos com `aiKey`) |
| `domain` | `js/domain/guideImages.js` | mapa de SVG derivado de `buildImageMap()` |
| `test` | `test/element-catalog-snapshot.test.js` + `test/fixtures/guide-catalog.snapshot.json` | rede de caracterização byte-a-byte |
| `scripts` | `scripts/gen-catalog-snapshot.mjs` | regenera o snapshot a partir do catálogo vivo |
| `pwa` | `sw-precache.js` | regenerado (`npm run pwa:build`) para incluir `elementCatalog.js` no offline |

**Desvios em relação ao rascunho da API no plano:**

1. O typedef exportado é `ELEMENT_TYPE_SPECS` (array ordenado), não um `Record` chamado `ELEMENT_TYPES` — a ordem canônica dos 13 tipos importa para builders e para o dump de IA; um array é mais honesto.
2. Extra: `buildModuleIdPrefixes()` (alimenta `inferModuleFromId`) e suporte multi-componente (`mep` = `outlet` + `switch` intercalados por instância) — irregularidades reais do catálogo antigo, não inventadas no refactor.
3. `countKey` ≠ prefixo de id em casos legados (`floor_pair` → ids `floor_level_N_*`) — `idPattern` deriva de `componentId`, não de `countKey` (preserva `parseCountableStep` e sessões salvas).
4. Textos `title`/`why`/`how`/`toolTip` copiados **literalmente** do `guide.js` pré-refactor (sem parafrasear) — o snapshot congela isso.
5. `i18n-guide-en.js` sem mudança estrutural (como planejado): o tradutor mecânico continua operando sobre o texto gerado.

**Testes / gates (verificados 2026-08-01):**

| Gate | Resultado |
|------|-----------|
| `test/element-catalog-snapshot.test.js` (4 asserts: GUIDE_STEPS, MEASURE_ROLES, COUNTABLE_KINDS, inferModuleFromId) | pass |
| `npm test` | 666 pass (após `pwa:build`) |
| `npm run lint` | 0 warnings |
| `npm run typecheck` | ok |
| `npm run audit` | MEGA AUDIT OK (steps=158, measures=138, FAIL=0) |
| `npm run coverage` | domain 41 módulos; lines 90.69% / branches 73.68% / functions 95.78%; `elementCatalog.js` lines 100% |
| `npm run pwa:check` | manifesto OK (117 assets, inclui `elementCatalog.js`) |

**Correção pós-workflow:** a fase Verify do workflow Claude falhou só por limite de créditos (não por bug de código). Na retomada, o único gap real era `sw-precache.js` desatualizado (arquivo novo em `js/` sem `pwa:build`) — o teste `pwa-offline` falhava offline frio; regenerar o precache fechou.

**Fora de escopo desta fase (mantido):** tipos novos (F3), subir `maxInstances` (F3.a), zonas de projeto (F4). Comportamento do app para o usuário final é o mesmo de antes do refactor.

---

### F3 — Elementos que faltam + tetos por tipo — ✅ Feito 2026-08-01

**Objetivo:** o catálogo passa a cobrir o trabalho real de marcenaria/instalação, e a quantidade deixa de ser um teto global de 3.

**Depende de:** F2.

#### F3.a — Tetos por tipo

`maxInstances` passa a ser declarado por tipo. Proposta inicial:

| Tipo | Hoje | Proposto | Motivo |
|------|------|----------|--------|
| `door`, `window`, `curtain` | 3 | **6** | Sala com 4 janelas / hall com 5 portas são comuns |
| `outlet` | 3 | **8** | Uma cozinha planejada tem mais de 3 tomadas relevantes |
| `switch` | 3 | **6** | — |
| `niche` (novo) | — | **6** | Suíte/banheiro com vários nichos |
| `cabinet_run` (novo) | — | **4** | Cozinha em L/U = 2–3 corridas |
| `pillar`, `ceiling_drop`, `counter`, `baseboard`, `floor_pair`, `wall_plumb` | 3 | **4** | Folga sem inflar o catálogo |
| `fridge`, `stove`, `sink` | 2 | **2** | Mantido — não é gargalo real |
| `custom` | 5 | **10** | Volta a ser medida avulsa; com `niche`/`cabinet_run` existindo, deixa de ser muleta |
| `wall` | 6 | **6 (mantido)** | ⚠️ **Não subir.** `floorPlanLayout.js` só resolve retângulo (4) e "L" (6). 7+ paredes geraria planta silenciosamente errada — subir exige antes estender `fitLShape`/topologias, que é trabalho de outra ordem |

**Custo:** o catálogo estático cresce de 158 para ~380 etapas. Isso é irrelevante em CPU (`filterStepsByScope` é um `filter` sobre array), mas **verificar em campo, no celular**, o tempo de render da Lista livre com um escopo maximizado — é o único ponto onde as ~380 etapas viram DOM de verdade. Se passar de ~150 ms num S23 Ultra, considerar virtualizar por seção (`<details>` fechado por padrão nas seções sem nada preenchido).

#### F3.b — Tipos novos

Cada um é **um objeto** em `ELEMENT_TYPES` + um SVG em `assets/guide/` (gerado por `scripts/gen-guide-illustrations.mjs`) + entradas em `MODULE_DEFS`/`QTY_UI`/`PROFILES`. Ver **Anexo B** para a lista de dimensões de cada um.

| Tipo | Id | Módulo | Perfis que ligam por padrão | Para quê |
|------|----|--------|-----------------------------|----------|
| Nicho / vão embutido | `niche` | `niche` | `bathroom`, `living` | Planejar prateleira/armário no vão; o caso citado pelo dono do produto |
| Zona de armário / marcenaria | `cabinet_run` | `cabinet_run` | `kitchen_service`, `living` | **O elemento mais importante deste plano** — 3 larguras + 2 alturas + profundidade livre é exatamente o que um marceneiro mede para um planejado |
| Viga aparente | `beam` | `beam` | — (opcional) | Define a altura útil de armário alto e o caminho do trilho de cortina |
| Sanca / moldura de gesso | `cornice` | `ceiling_drop` (reusa) | — | Distinta de rebaixo pleno: projeção + queda |
| Soleira / desnível de porta | `threshold` | `door` (reusa) | `generic`, `living` | Altura da folha, barra da cortina, transição de piso |
| Split / evaporadora | `ac_unit` | `ac_unit` | `living` | Conflita com trilho de cortina e com armário alto — precisa de folga de manutenção |
| Prumada / tubulação aparente | `shaft` | `shaft` | `kitchen_service`, `bathroom` | Rouba profundidade de armário |
| Quadro de luz / medidor | `panel` | `mep` (reusa) | — | Tem de continuar acessível: restringe onde o armário pode ir |

**Recomendação de reuso de módulo:** `cornice`, `threshold` e `panel` **não** ganham módulo próprio — entram nos módulos `ceiling_drop`, `door` e `mep` que já existem. Menos checkbox no intake, menos ruído. Só `niche`, `cabinet_run`, `beam`, `ac_unit` e `shaft` ganham módulo novo.

#### F3.c — Perfis customizáveis *(absorve o item 4 do roadmap antigo)*

Com o catálogo dirigido por dados, um "perfil" deixa de ser uma lista de ids de módulo hardcoded e vira **um conjunto salvo de {tipos ligados + quantidades}**. O item 4 de `PLANO-MELHORIAS-FUTURAS.md` (perfis customizáveis pela UI) deve ser feito **aqui**, não antes: adaptador `js/app/adapters/customProfilesAdapter.js` (`localStorage`, chave `asbuildo_custom_profiles_v1`), botão "Salvar escopo atual como perfil" em `scopeControls.js`, `mergeCustomProfile(builtin, custom)` puro em `profiles.js`. Perfil customizado apagado ⇒ sessão que o referencia cai para `generic` no hydrate (mesmo padrão de fallback de `normalizeSurveyScope`).

**Testes previstos:** `test/element-types-new.test.js` — cada tipo novo gera etapas com ids no padrão `tipo_N_dim`; `isStepActive` respeita a quantidade; `MEASURE_ROLES` tem entrada para toda dimensão de todo tipo (teste de completude que varre o catálogo, não uma lista fixa); tipos com `groupRole:'box'` aparecem em `listFilledElementGroups`; nenhum id novo colide com alias legado de `measureIds.js`. `test/custom-profiles.test.js` conforme o roadmap antigo.

**Critério de aceite:** medir uma suíte com 2 nichos + 1 corrida de armário + 1 split, do intake ao relatório, sem usar um único slot `custom_N`.

#### Entregue (2026-08-01)

- **F3.a:** tetos por tipo em `elementCatalog.js`; `custom` 5→10; `ELEMENT_GROUPS` dinâmico; snapshot regenerado (343 etapas).
- **F3.b:** tipos `niche`, `cabinet_run`, `beam`, `cornice`, `threshold`, `ac_unit`, `shaft` + `panel` (MEP); módulos novos; perfis bathroom/living/kitchen atualizados; UI em **pt-BR**.
- **F3.c:** `customProfilesAdapter` + “Salvar escopo atual como perfil” / excluir; fallback `generic`.
- Testes: `element-types-new.test.js`, `custom-profiles.test.js`. Item 4 do roadmap antigo absorvido.

---

### F4 — Zonas de projeto (a camada de planejamento) — ✅ Feito 2026-08-01

**Objetivo:** amarrar medidas as-built a uma intervenção pretendida e devolver os números de execução.

**Depende de:** F3 (as zonas de armário só ficam boas com `cabinet_run` existindo — mas F4 funciona com medidas atuais, então pode ser antecipada se necessário).

#### Modelo de dados

```js
/**
 * @typedef {object} PlanningZone
 * @property {string} id                     'zone_<timestamp>_<rand>'
 * @property {'cabinet'|'curtain'|'ceiling'|'generic'} kind
 * @property {string} label                  'Armário da suíte'
 * @property {string[]} widthIds             ids de medida que dão a largura do vão
 * @property {string[]} heightIds
 * @property {string[]} depthIds
 * @property {string|null} plumbRef          id de wall_plumb_N associado
 * @property {string|null} floorPairRef      id de floor_level_N associado
 * @property {string[]} obstacleIds          tomadas/vigas/AC/quadro dentro da zona
 * @property {{sideMm:number, topMm:number, backMm:number}} clearances
 * @property {string} notes
 */
```

Vive em `session.planningZones: PlanningZone[]`. **Requer bump de `SESSION_SCHEMA_VERSION` de 2 para 3** (ver §4).

#### Módulo puro

`js/domain/planningZones.js` (novo):

```js
/**
 * @returns {{
 *   controllingWidthMm: number|null,    // MÍNIMO dos safeMm das larguras
 *   controllingHeightMm: number|null,
 *   controllingDepthMm: number|null,
 *   widthSpreadMm: number|null,         // max - min entre as larguras: quanto a parede "abre"
 *   plumbLossMm: number|null,           // Δx projetado na altura da peça
 *   floorShimMm: number|null,           // calço necessário pelo desnível
 *   recommended: { widthMm, heightMm, depthMm },
 *   warnings: { code: string, severity: 'info'|'warn', message: string }[],
 * }}
 */
export function computeZoneFit(session, zone, opts) {}

export function formatZoneReport(zone, fit, fmt) {}   // fmt injetado, sem depender de units.js
export const DEFAULT_CLEARANCES = { cabinet: {…}, curtain: {…}, ceiling: {…}, generic: {…} };
```

**Regras de cálculo (todas configuráveis via `clearances`/`opts`, nada hardcoded no meio do código):**

*Armário (`cabinet`)*
- Largura e altura controlantes usam **`safeMm`** (mínimo das 3 leituras), não `asBuiltMm` — para caber, vale o menor. Isso já é a semântica que `consensus.js` dá ao "seguro".
- `widthSpreadMm = max(safeMm) − min(safeMm)` entre as larguras. Acima de 10 mm ⇒ aviso "paredes não paralelas: prever painel de arremate de ~X mm".
- `plumbLossMm = |Δx| × (alturaDaPeça / H)` a partir do `wall_plumb_N` referenciado (`plumb.js` já calcula Δx e H).
- `floorShimMm` = desnível entre os pontos do `floor_level_N` referenciado (`slope.js`/domínio de piso já dá Δh).
- `recommended.widthMm = controllingWidthMm − 2×sideMm − plumbLossMm`
- `recommended.heightMm = controllingHeightMm − topMm − floorShimMm`
- Aviso para cada obstáculo cuja cota caia dentro da zona (tomada, viga, AC, quadro, prumada).

*Cortina (`curtain`)*
- `trackWidthMm = vão + transbordo esquerdo + direito` — usa `curtain_N_side_left/right` medidos quando existirem; senão o default (150 mm/lado).
- `dropMm = alturaDoTrilho − folgaDoPiso` (default 15 mm), ou até o peitoril quando a nota indicar.
- Confronta `curtain_N_depth_clearance` com a projeção declarada do trilho ⇒ aviso se insuficiente.
- Aviso se houver `ac_unit` ou `beam` na faixa do trilho.

*Rebaixo/teto (`ceiling`)*
- `finalCeilingHeightMm = min(pés-direitos) − quedaDoRebaixo`.
- Aviso (informativo, **nunca bloqueio**) quando o pé-direito final ficar abaixo do valor de referência configurado — mesmo tratamento que o app já dá aos limites da NBR 9050 no desnível de piso: "limite de atenção", não veredito normativo.
- Expõe a altura útil restante para armário alto sob a sanca.

#### UI

| Camada | Arquivo | Papel |
|--------|---------|-------|
| `ui` | `js/ui/planningZonesView.js` (novo) | Render do painel: lista de zonas, formulário de criação/edição (tipo, rótulo, seleção múltipla de medidas já coletadas), card de resultado com os números derivados e os avisos. String HTML com o mesmo `escapeHtml` do resto |
| `app` | `js/app/shell/reviewUi.js` | Handlers CRUD + recálculo; **e** `resetPlanningZoneDraft()` chamado no mesmo ponto único de troca de sessão (`renderIntake()` em `domShell.js`) — é a lição recorrente do projeto: todo estado "pendente" vaza entre ambientes se não for resetado ali |
| `html` | `index.html` | Seção `#planning-zones-panel` na revisão, depois de `#floor-plan-panel` |
| `domain` | `js/domain/export.js` | Zonas entram no relatório humano, no CSV, no JSON CAD/BIM (chave `planning_zones`) e no relatório PDF ilustrado |
| `domain` | `js/domain/audit.js` | Novo finding `zone_orphan_measure` — zona que referencia id de medida fora do escopo atual (módulo desligado, quantidade reduzida) tem a referência removida com `fixed:true`, sem apagar a zona |

**Testes previstos:** `test/planning-zones.test.js` — largura controlante é o mínimo e não a média; spread acima do limiar gera o aviso de arremate; prumo desconta proporcionalmente à altura da peça; desnível vira calço; folgas negativas rejeitadas; zona sem nenhuma medida associada não lança e devolve `null` em tudo; obstáculo fora da faixa não gera aviso; N/A em toda a largura ⇒ `controllingWidthMm: null` e aviso "sem dado"; migração de schema idempotente.

**Critério de aceite:** com uma sessão de suíte real, a zona "Armário da suíte" produz largura de peça, calço e a lista de obstáculos sem que o usuário faça uma conta à mão — e o relatório ilustrado sai com esse bloco.

**Riscos:** é a fase com maior chance de virar "planilha dentro do app". Manter o escopo em **derivar números a partir do que já foi medido**; não coletar dado novo aqui (isso é papel dos elementos, F3), não desenhar o móvel, não orçar.

#### Entregue (2026-08-01)

- `SESSION_SCHEMA_VERSION` **3**; `js/domain/planningZones.js` (`computeZoneFit`, `formatZoneReport`, merge, audit órfãos).
- UI revisão `#planning-zones-panel` (pt-BR); export human/JSON/PDF; reset de rascunho em `renderIntake`.
- Testes: `planning-zones.test.js`.

---

### F5 — Saídas de planejamento — ✅ Feito 2026-08-01

**Objetivo:** o que sai do app é acionável.

**Depende de:** F4.

- **Lista de corte** — o item 1 de `PLANO-MELHORIAS-FUTURAS.md`, alimentado por `planningZones`. `js/domain/cutList.js` com `buildCutList(session, zones, opts)`. Espessuras/folgas em `ProjectSettings` (`materialThicknessMm`, `edgeBandMm`, `clearanceMm`), arredondamento de material **sempre para cima**.
- **Ficha de instalação por zona** — `formatInstallSheetText`: cortina (trilho, suportes, altura de fixação, folga de profundidade), armário (vão controlante, calço, peça recomendada, obstáculos), rebaixo (cota final, altura útil), genérica (números derivados).
- Modos `#export-mode`: `cutlist` / `install`; checkboxes no relatório ilustrado (`report-include-cutlist`, `report-include-install`).
- **Testes:** `test/cut-list.test.js` (19 casos).

---

### F6 — Projeto multi-ambiente — ✅ Feito 2026-08-01

**Objetivo:** um trabalho é uma casa, não um cômodo.

**Independente de tudo.** Hoje `asbuildo_library_v1` é uma lista plana de ambientes (`sessionLibrary.js:43`).

- `LibraryEntry` ganha `projectId?: string` e `projectName?: string` — **mudança só no índice**, o corpo da sessão não muda de schema.
- Intake: agrupar a lista por projeto, com "novo projeto" / "mover para projeto".
- Revisão: export consolidado "projeto inteiro" (concatena relatórios + um sumário de ambientes).
- `reindexOrphanSessionBodies` (DATA-06) precisa preservar `projectId` ao reparar entradas.

**Testes:** `test/library-projects.test.js` — agrupamento, entrada sem `projectId` cai em "Sem projeto", renomear projeto atinge todas as entradas, reindex preserva o vínculo.

#### Entregue (2026-08-01)

- `LibraryEntry.projectId` / `projectName`; preservação em save/reindex; UI agrupada (pt-BR); mover/novo/renomear; export consolidado do projeto.
- Testes: `library-projects.test.js`.

---

## 4. Compatibilidade, schema e migração

| Fase | Toca o schema da sessão? | Ação |
|------|--------------------------|------|
| F1 | Não | `guideViewMode` já existe (versão 2) |
| F2 | Não | Refactor puro; ids preservados por snapshot |
| F3 | Não | Só ids **novos**; nenhum id existente muda. Conferir contra `measureIds.js` que nenhum id novo colide com alias legado |
| F4 | **Sim** | `SESSION_SCHEMA_VERSION` 2 → 3, `planningZones: []` |
| F5 | Talvez | Novos campos em `ProjectSettings` (`createProjectSettings` já normaliza com defaults; não exige bump) |
| F6 | Não (corpo) | Só o índice da biblioteca |

**Migração de F4 — checklist:**
1. `migrateSessionSchema`: bloco `if (version < 3)` acrescentando `planningZones: []`. **Idempotente** — reaplicar na versão atual não altera nada (há teste para essa propriedade).
2. `hydrateSession`: normalizar `planningZones` (array, ids únicos, campos com tipo certo, referências a medidas inexistentes removidas via `audit.js`).
3. `sessionFile.js`: o envelope `asbuildo-session-v1` passa a carregar `planningZones`; arquivo antigo sem o campo importa com `[]`.
4. `leanMirrorSession` (`sessionLibrary.js`): **manter** as zonas no espelho enxuto — são pequenas (sem mídia) e sua perda seria silenciosa.
5. `sessionMerge.js`: merge multi-aba por `zone.id` — união; mesmo id ⇒ vence `updatedAt` mais recente da sessão.
6. `sessionHistory.js`: snapshots leves passam a incluir zonas (idem: sem mídia, cabe).
7. `sessionRevisit.js`: fora de escopo — o diff de revisita continua sendo só de pontos de medida.

---

## 5. Riscos e como não quebrar o que funciona

| Risco | Mitigação |
|-------|-----------|
| F2 muda silenciosamente uma etapa e quebra sessões de campo | Teste de caracterização (snapshot) **antes** de qualquer edição; `npm run audit` como segunda rede independente |
| Catálogo maior deixa a Lista livre lenta no celular | Medir no S23 Ultra com escopo maximizado; se >150 ms, fechar `<details>` de seções vazias por padrão |
| Excesso de módulos no intake vira paralisia de escolha | `cornice`/`threshold`/`panel` reusam módulos existentes; só 5 módulos novos no total; no modo Guiado os módulos ficam recolhidos (F1) |
| Zonas de projeto viram planilha/CAD | Escopo travado: **derivar** de medidas existentes. Não coletar, não desenhar, não orçar |
| Estado novo vazando entre ambientes | Todo estado pendente é resetado em `renderIntake()` (`domShell.js`) — o ponto único que o projeto já usa. Isto já causou 3 bugs reais (anotador de fotos, assinatura, sugestão de IA) |
| Avisos normativos lidos como veredito legal | Mesma linguagem já usada para NBR 9050: "limite de atenção", valor configurável, nunca bloqueio |
| i18n en-US fica para trás | O projeto é pt-BR na prática; texto novo em pt-BR é aceitável, mas **usar `t()`/`data-i18n` desde o início** em UI nova custa quase nada e evita o débito registrado na revisão de 2026-07-26 |

---

## 6. Ordem de ataque

```
F1 (modo antes do escopo + adicionar sob demanda)   ← valor imediato, risco baixo, independente
      ↓
F2 (catálogo dirigido por dados)                     ← habilitador, valor zero para o usuário
      ↓
F3 (nicho, zona de armário, viga, split… + tetos)    ← responde diretamente a "não limitar"
      ↓
F4 (zonas de projeto)                                ← a virada de "documentar" para "planejar"
      ↓
F5 (lista de corte + ficha de instalação)
```

`F6` (projeto multi-ambiente) entra em qualquer ponto — não depende de nada.

**Sugestão prática:** F1 sozinha já responde à pergunta 1 e vale um ciclo curto. Fazer F1, usar em campo por uma semana, e só então decidir se F2/F3 valem o refactor — a experiência de usar o "+ Adicionar elemento" vai dizer melhor do que qualquer análise quais tipos faltam de verdade.

---

## 7. Achados laterais (corrigir junto, custo ~zero)

1. **Deriva de documentação:** `DOCUMENTACAO.md` §7 diz que os corpos vivos usam `sessionSchemaVersion` "hoje `1`", mas `js/domain/session.js:138` já está em `2`. Corrigir no primeiro commit de qualquer fase.
2. **Roadmap:** ao fazer F3.c, marcar o item 4 de `PLANO-MELHORIAS-FUTURAS.md` como absorvido por este plano, com link — para o roadmap antigo não ficar com um item órfão.

---

## Anexo A — Especificação de um `ElementTypeSpec` (exemplo completo)

`niche`, escrito por extenso, como referência para todos os outros:

```js
niche: {
  id: 'niche',
  moduleId: 'niche',
  countKey: 'niche',
  section: 'D. Nichos e marcenaria',
  maxInstances: 6,
  defaultQty: 1,
  instanceLabel: (n) => `Nicho ${n}`,
  aiKey: 'niche',
  groupRole: 'box',
  dims: [
    {
      key: 'width', role: 'width', axis: 'X', fromNPA: false, face: 'int', unit: 'mm',
      title: (n) => `Nicho ${n} — largura interna (Lint)`,
      why:  (n) => `Largura livre do Nicho ${n}: é o que a prateleira ou o módulo vai ter que caber.`,
      how:  (n) => `Face a face INTERNA do nicho, no ponto mais estreito. Se o revestimento variar, meça no topo, no meio e na base e registre a menor nas notas.`,
      toolTip: () => 'D9 Pro ou trena de 5 m, face a face interna. Se o nicho for revestido, meça sobre o revestimento acabado. 3 leituras.',
      required: (n) => n === 1,
      image: 'niche_width',
    },
    { key: 'height',       role: 'height', axis: 'Z', fromNPA: false, face: 'int', /* … */ },
    { key: 'depth',        role: 'depth',  axis: 'Y', fromNPA: false, face: 'int', /* … */ },
    { key: 'floor_height', role: 'height', axis: 'Z', fromNPA: true,  face: null,  /* NPA → base do nicho */ },
  ],
},
```

Ids gerados: `niche_1_width`, `niche_1_height`, `niche_1_depth`, `niche_1_floor_height`, `niche_2_width`, …

---

## Anexo B — Tipos novos e suas dimensões

| Tipo | Dimensões (`key`) | Observação de campo |
|------|-------------------|---------------------|
| `niche` | `width`, `height`, `depth`, `floor_height` | `floor_height` = NPA → base. `groupRole: 'box'` |
| `cabinet_run` | `width_top`, `width_mid`, `width_bottom`, `height_left`, `height_right`, `depth_clear` | **As 3 larguras são o coração do elemento** — é assim que se descobre que a parede não é paralela. `depth_clear` = profundidade livre até o primeiro obstáculo (porta abrindo, circulação) |
| `beam` | `width`, `drop`, `to_wall` | `drop` = quanto a viga desce do teto. Define a altura útil de armário alto |
| `cornice` | `projection`, `drop` | Sanca perimetral; módulo `ceiling_drop` |
| `threshold` | `height`, `width`, `depth` | Degrau da soleira; módulo `door` |
| `ac_unit` | `width`, `depth`, `height_npa`, `clearance_top` | `height_npa` = NPA → base do aparelho. `clearance_top` = folga até o teto (manutenção) |
| `shaft` | `width`, `depth`, `to_corner` | Prumada aparente: rouba profundidade |
| `panel` | `width`, `height`, `height_npa` | Quadro de luz: tem de continuar acessível |

Todos com `face: 'int'` por padrão nas dimensões de vão, e `fromNPA: true` em toda cota que sobe do piso — mesma convenção do catálogo atual.

---

## Anexo C — Checklist mecânico por fase

Rodar ao final de **cada** fase, nesta ordem:

```bash
npm run lint && npm run typecheck && npm test && npm run coverage && npm run audit && npm run review && npm run probe && npm run pwa:check
```

Mais, quando a fase criou arquivo novo em `js/`:

```bash
npm run pwa:build
```

E, para qualquer fase que mexa em UI (F1, F3, F4, F5, F6): abrir com `npm start`, verificar no browser **e** confirmar num viewport de celular (largura ~412 px) que os alvos de toque continuam acessíveis com uma mão.
