# Plano — Perfis, modos e catálogo de elementos (2026-08-06)

**Status:** ✅ **FECHADO (histórico)** — implementado e validado (2026-08-06); **commitado 2026-08-07** (gate 1033 testes + lint/typecheck/audit/coverage/pwa/format). F1–F4 + expansões (§10).  
**Não é plano aberto de feature.** Trabalho futuro: [PLANO-VIGENTE.md](../PLANO-VIGENTE.md).  
**Contexto (época):** [DOCUMENTACAO.md](../DOCUMENTACAO.md) §4 · [PLANO-MODO-PROFISSIONAL.md](./PLANO-MODO-PROFISSIONAL.md) · [PLANO-EVOLUCAO-PLANEJAMENTO.md](./PLANO-EVOLUCAO-PLANEJAMENTO.md).

> **Origem:** o dono do produto perguntou, olhando o intake em Modo Profissional: *"não tá claro, no Profissional, devo ou não selecionar algo aqui?"* — e pediu revisão de perfis, modos, combinações, sequências e disponibilidades. Na aprovação do plano, autorizou mudar semântica livremente (nenhuma sessão salva no momento), pediu a opção de escolher cozinha separada vs. integrada com área de serviço, pediu o app "mais esperto à medida que as escolhas são feitas", e pediu muitas opções de elemento/ambiente/perfil — "inclua mais coisas se necessário".
>
> **Método:** os números abaixo (diagnóstico original, §1–§7) foram **computados executando o próprio código de domínio** (`createSurveyScope` + `countActiveMeasures` + `isProPositionalCatalogId` sobre `GUIDE_STEPS`), não estimados na leitura. O mesmo vale para os números da implementação real (§10).

---

## 1. Diagnóstico

### 1.1 A combinação default do Modo Profissional é um beco sem saída

| Perfil | Pontos ativos (Guiado/Lista livre) | Pontos ativos (Profissional) |
|---|---:|---:|
| **`essential`** ← **default do app** | 19 | **0** |
| `generic` | 42 | 15 |
| `kitchen_service` | 70 | 41 |
| `bathroom` | 54 | 23 |
| `living` | 63 | 25 |

**`essential` = `core` + `door` + `window`** ([profiles.js:376](../js/domain/profiles.js)) e os três são **inertes em Profissional** (paredes/aberturas vêm da sequência). Ou seja: o perfil que vem selecionado por padrão contribui com **zero** pontos fora da planta no Modo Profissional.

O app é honesto sobre isso — o resumo mostra `~0 pontos numéricos fora da planta` — mas **não orienta**: o `<select>` continua oferecendo `essential` como opção normal, sem sinal de que ali ela não faz nada. Foi exatamente o que gerou a pergunta do dono.

**Consequência de campo:** quem levanta uma cozinha em Modo Profissional e deixa o perfil default **não recebe nenhuma etapa** de bancada, geladeira, fogão, pia, MEP ou acabamentos. Não é que ficam ocultas — elas não existem na sessão.

### 1.2 Controles mortos no intake em Modo Profissional

Duas listas que deveriam concordar divergem:

| Lista | Arquivo | Conteúdo |
|---|---|---|
| `PRO_EXCLUDED_COUNT_KEYS` | [proSequence.js:754](../js/domain/proSequence.js) | `door`, `window`, `niche`, `curtain`, **`wall_plumb`**, **`ceiling_drop`** (6) |
| `PRO_MANAGED_MODULE_IDS` | [scopeControls.js:281](../js/app/shell/scopeControls.js) | `door`, `window`, `niche`, `curtains` (4) |

Medido (delta de pontos que cada módulo acrescenta, sobre a base do `core`):

| Módulo | + normal | + pro | Situação no intake em modo pro |
|---|---:|---:|---|
| `door` | +6 | **+0** | escondido ✅ |
| `window` | +3 | **+0** | escondido ✅ |
| `niche` | +4 | **+0** | escondido ✅ |
| `curtains` | +7 | **+0** | escondido ✅ |
| **`wall_plumb`** | +2 | **+0** | **visível com checkbox + seletor "Paredes p/ prumo" — não faz nada** ❌ |
| **`ceiling_drop`** | +4 | **+2** | **visível; o seletor "Rebaixos" é morto, só "Sancas" funciona** ⚠️ |

Em Profissional, prumo e rebaixo são coletados **por parede, dentro da sequência** (`detail === 'plumb'` / `'ceilingDrop'`, [proSequence.js:321-355](../js/domain/proSequence.js)). O controle do intake é resíduo do modo antigo.

### 1.3 `beam` (Viga aparente) é um módulo órfão

Matriz completa perfil × módulo (computada):

| módulo | essential | generic | kitchen | bathroom | living |
|---|:-:|:-:|:-:|:-:|:-:|
| core | ✅ | ✅ | ✅ | ✅ | ✅ |
| pillar | · | · | ✅ | · | · |
| baseboard | · | ✅ | ✅ | ✅ | ✅ |
| door | ✅ | ✅ | ✅ | ✅ | ✅ |
| window | ✅ | ✅ | ✅ | ✅ | ✅ |
| ceiling_drop | · | · | ✅ | · | · |
| floor_levelness | · | ✅ | ✅ | ✅ | ✅ |
| wall_plumb | · | ✅ | ✅ | ✅ | ✅ |
| counter | · | · | ✅ | ✅ | · |
| fridge | · | · | ✅ | · | · |
| stove | · | · | ✅ | · | · |
| sink_tank | · | · | ✅ | ✅ | · |
| mep | · | ✅ | ✅ | ✅ | ✅ |
| niche | · | · | · | ✅ | ✅ |
| cabinet_run | · | · | ✅ | · | ✅ |
| **beam** | · | · | · | · | · |
| ac_unit | · | · | · | · | ✅ |
| shaft | · | · | ✅ | ✅ | · |
| curtains | · | · | · | · | ✅ |
| slope | · | ✅ | ✅ | ✅ | ✅ |
| finishes | · | ✅ | ✅ | ✅ | ✅ |
| extras | · | ✅ | ✅ | ✅ | ✅ |

**`beam` não está em nenhum perfil builtin.** O módulo existe, tem catálogo completo (`BEAM_SPEC`, [elementCatalog.js:1426](../js/domain/elementCatalog.js)), acrescenta +3 pontos — e só é alcançável se o usuário abrir "Ajustar módulos" e marcar o checkbox manualmente. Viga aparente é item comum em apartamento brasileiro e **define altura útil de armário alto e caminho de trilho de cortina** — exatamente o que marcenaria de precisão precisa saber.

### 1.4 Lacunas de cobertura nos perfis existentes

Além do `beam`, combinações que a matriz revela como faltantes para casas/apartamentos brasileiros:

| # | Lacuna | Por que importa |
|---|---|---|
| **L1** | `pillar` só em `kitchen_service` | Pilar/coluna em sala e quarto de apartamento é comum (estrutura aparente). Hoje quem levanta uma sala com pilar em perfil `living` não recebe as etapas. |
| **L2** | `ceiling_drop` (rebaixo + sanca) só em `kitchen_service` | Sanca de gesso em sala/quarto é praticamente padrão em apartamento. `living` não a inclui. |
| **L3** | `cabinet_run` ausente em `bathroom` | Gabinete de banheiro **é** marcenaria planejada — é o principal item do cômodo para o marceneiro. |
| **L4** | `ac_unit` só em `living` | Split em quarto está coberto (quarto = `living`), mas cozinha/área de serviço e banheiro grande também recebem. |
| **L5** | `curtains` só em `living` | Cozinha com porta de vidro para a varanda; banheiro com persiana. |
| **L6** | `niche` ausente em `kitchen_service` | Nicho embutido em cozinha (parede da bancada, torre) é frequente. |

### 1.5 Perfis ausentes para casa/apartamento brasileiro

Os 5 perfis atuais não cobrem três ambientes de alta densidade de marcenaria:

| Ambiente | Hoje o usuário faz o quê | Problema |
|---|---|---|
| **Área de serviço / lavanderia separada** | usa `kitchen_service` | Traz fogão, geladeira e coifa que não existem ali; falta ralo/caimento como prioridade e nicho de máquina. |
| **Varanda / sacada / área gourmet** | usa `generic` ou `living` | Falta envidraçamento/cortina, guarda-corpo, bancada de churrasqueira, caimento de piso. |
| **Closet / home office** | usa `living` | O cômodo é 90% `cabinet_run` + `niche` + tomadas; `living` traz cortina/split como iguais e não prioriza marcenaria. |

### 1.6 Tipos de elemento ausentes do catálogo

O catálogo tem **20 tipos** ([elementCatalog.js](../js/domain/elementCatalog.js)): `door`, `window`, `pillar`, `ceiling_drop`, `counter`, `fridge`, `stove`, `sink`, `mep`, `baseboard`, `floor_level`, `wall_plumb`, `curtain`, `niche`, `cabinet_run`, `beam`, `cornice`, `threshold`, `ac_unit`, `shaft`.

Ausentes, ordenados por valor para marcenaria:

| Tier | Tipo | Por que | Hoje o usuário usa |
|---|---|---|---|
| **1** | **`appliance_column`** — torre quente (forno + micro-ondas embutidos) | Define uma coluna inteira de armário; medida errada = móvel refeito. Padrão em cozinha planejada. | `extras` (slot livre, sem roteiro) |
| **1** | **`washer`** — máquina de lavar / secadora (nicho, inclui empilhada) | Nicho com L×P×A + folga de mangueira; item central de área de serviço. | `extras` ou `fridge` (rótulo errado) |
| **1** | **`hood`** — coifa / depurador | Largura, altura ao cooktop e profundidade **definem os armários superiores** em volta. | `extras` |
| 2 | `railing` — guarda-corpo / peitoril de varanda | Altura e espessura do vidro/alvenaria limitam bancada e armário na varanda. | `extras` |
| 2 | `stair` — escada e vão sob escada | Marcenaria sob escada é clássica em casa/duplex. | `extras` |
| 2 | `shower_box` — box de vidro | Restringe o gabinete e a porta do banheiro. | `extras` |

**Nota:** `extras` funciona como escape hatch (nome livre + 3 leituras), mas **não traz roteiro** ("como medir", "por quê", imagem) — que é o valor do app para leigo. Um tipo de primeira classe é a diferença entre "meça a torre quente" e "meça alguma coisa e dê um nome".

### 1.7 Sequência e disponibilidade — o que já está certo

Registrado para **não regredir**:

- ✅ **O modo é escolhido ANTES do perfil** no intake ([index.html](../index.html): seletor de modo ~L600, `#cfg-profile` L662). Isso é a ordem correta para o gating da F1 — o modo pode restringir o perfil, nunca o contrário.
- ✅ `applyCaptureModeToIntake` já abre/fecha `<details id="scope-advanced">` conforme o modo ([scopeControls.js:117](../js/app/shell/scopeControls.js)).
- ✅ Sair do Profissional com percurso já inserido **pede confirmação** ([scopeControls.js:130](../js/app/shell/scopeControls.js)).
- ✅ `#cfg-profile-pro-note` já existe e explica o papel do perfil em modo pro — mas **só é visível quando o usuário abre o "i"**, e é o texto que faltou para o dono.

---

## 2. Regras que valem para todas as fases (do projeto, não negociáveis)

- **Sem chaves de i18n novas.** Texto novo é literal em pt-BR direto no código. `PROFILE_EN` ([i18n.js:1153](../js/domain/i18n.js)) recebe entrada nova **só** porque `test/i18n-*.test.js` cobre perfis builtin — verificar antes se o teste realmente quebra.
- **Sem modal bloqueante** (quebrou 21 specs no passado). Aviso novo usa o padrão de banner/alerta não-bloqueante já existente.
- **Nada de `setTimeout` mexendo em foco** — nunca tocar `document.activeElement` em código de shell.
- **Compatibilidade de sessões salvas:** nenhum `profileId` builtin existente pode ser renomeado ou removido. Perfil novo é **adição**. Sessão gravada com `kitchen_service` deve continuar abrindo idêntica.
- **Ordem do gate** (`pwa:build` primeiro, `format:check` no fim):

```bash
npm run pwa:build && npm test && npm run lint && npm run typecheck && npm run audit && npm run coverage && npm run pwa:check && npm run format:check
```

- **Commitar ao fim de cada fase** com o gate verde. Não acumular fases.

---

## 3. F1 — Gating modo × perfil (responde a pergunta do dono)

**Objetivo:** em Modo Profissional, o intake só oferece perfis que produzem algo, e nenhum controle exibido é inerte.

### F1.1 — Função de domínio: quantos pontos um perfil rende em modo pro

**Arquivo:** `js/domain/proSequence.js`

Adicionar (verificado: **não cria ciclo de import** — `guide.js` e `profiles.js` não importam `proSequence.js`):

```js
import { GUIDE_STEPS } from './guide.js';
import { countActiveMeasures, createSurveyScope } from './profiles.js';

/**
 * Catálogo estático menos o que a sequência livre gerencia (paredes,
 * aberturas, prumo, rebaixo, diagonais, pé-direito posicional).
 * @returns {import('./guide.js').GuideStep[]}
 */
export function proExtraCatalog() {
  return GUIDE_STEPS.filter((s) => !isProPositionalCatalogId(s.id));
}

/**
 * Pontos numéricos que o escopo acrescenta FORA da sequência, em modo pro.
 * 0 = o perfil não contribui com nada nesse modo.
 * @param {import('./profiles.js').SurveyScope} scope
 * @returns {number}
 */
export function countProExtraPoints(scope) {
  return countActiveMeasures(proExtraCatalog(), scope);
}

/**
 * @param {string} profileId
 * @returns {boolean} true se o perfil rende 0 pontos em modo pro
 */
export function profileIsInertInPro(profileId) {
  return countProExtraPoints(createSurveyScope(profileId)) === 0;
}
```

> **Por que computado e não `profileId === 'essential'` hardcoded:** perfis personalizados (`custom:…`, [profiles.js:570](../js/domain/profiles.js)) podem ser salvos como `core+door+window` e cairiam no mesmo buraco. A regra tem que valer para eles.

**Aceite:** `profileIsInertInPro('essential') === true`; `false` para os outros 4 builtins.

### F1.2 — Refatorar `scopeControls.js` para consumir a função

**Arquivo:** `js/app/shell/scopeControls.js:384-386`

Trocar o filtro inline duplicado pela função nova:

```js
// antes
const catalogForCount = isPro
  ? GUIDE_STEPS.filter((s) => !isProPositionalCatalogId(s.id))
  : GUIDE_STEPS;
// depois
const catalogForCount = isPro ? proExtraCatalog() : GUIDE_STEPS;
```

**Aceite:** o resumo `~N pontos` continua idêntico ao atual em todos os modos.

### F1.3 — Marcar perfis inertes no `<select>`

**Arquivo:** `js/app/shell/scopeControls.js`, função `fillProfileSelect` (L74) — passar a receber o modo atual.

Comportamento:
- Em modo **`pro`**, para cada `<option>` cujo `profileIsInertInPro(value)` for `true`:
  - `opt.disabled = true`
  - sufixar o texto com ` — não se aplica no Profissional`
- Nos outros modos, `opt.disabled = false` e texto original restaurado (guardar o rótulo base em `opt.dataset.baseLabel` na primeira passagem, para não concatenar o sufixo repetidamente a cada render).

**Aceite:** em modo pro, `essential` aparece riscado/desabilitado com o sufixo; em Guiado volta ao normal, sem sufixo duplicado após 3 trocas de modo seguidas.

### F1.4 — Migração automática ao entrar em Profissional com perfil inerte

**Arquivo:** `js/app/shell/scopeControls.js`, função `onSetCaptureModeDom` (L130)

Ao entrar em `pro` (`mode === 'pro'`) com `profileIsInertInPro(session.surveyScope.profileId)`:

1. Trocar o perfil para `generic` via `setSurveyProfile` (o mesmo caminho do `<select>`).
2. Mostrar aviso **não-bloqueante** (padrão `#session-file-msg` / `.alert`, nunca `confirm()`) com o texto:
   > `O perfil "Essencial (campo rápido)" não acrescenta nada no Modo Profissional — paredes e aberturas já vêm do percurso. Troquei para "Ambiente genérico". Ajuste em "Perfil do ambiente" se quiser outro.`
3. Usar o rótulo real do perfil anterior (`resolveProfileDef(...).label`), não a string fixa.

> **Ordem importa:** trocar o perfil **antes** de `api.guide.onSetGuideViewMode(mode)`, para que o render subsequente já leia o escopo novo e não pinte um estado intermediário de 0 pontos.

**Aceite:** com sessão zerada (default `essential`), tocar em "Profissional" → perfil vira `generic`, resumo sai de `~0 pontos` para `~15 pontos`, aviso visível e dispensável, nada apagado.

### F1.5 — Eliminar os controles mortos (`wall_plumb`, `ceiling_drop`)

**Arquivo:** `js/app/shell/scopeControls.js:281`

O problema real é a duplicação de listas. Corrigir na origem:

1. Em `js/domain/proSequence.js`, exportar a lista de **moduleIds** gerenciados pela sequência, derivada da mesma verdade que `PRO_EXCLUDED_COUNT_KEYS`:

```js
/**
 * moduleIds cuja UI de quantidade/checkbox no intake é inerte em modo pro
 * (a sequência os coleta por parede). Note o par histórico de nomes:
 * countKey 'curtain' (singular) ↔ moduleId 'curtains' (plural).
 * @type {string[]}
 */
export const PRO_MANAGED_MODULE_IDS = [
  'door', 'window', 'niche', 'curtains', 'wall_plumb', 'ceiling_drop',
];
```

2. Em `scopeControls.js`, **apagar** a constante local e importar essa.

3. **Ressalva do `ceiling_drop`:** ele tem `countKeys: ['ceiling_drop', 'cornice']` e **`cornice` (sanca) continua válido em modo pro** (+2 pontos medidos). Esconder o módulo inteiro perderia a sanca. Portanto, em modo pro, **não esconder a linha do `ceiling_drop`** — esconder apenas o seletor de quantidade `ceiling_drop`, mantendo `cornice`. Implementar estendendo o filtro de `keys` que hoje só trata `wall`/`width` ([scopeControls.js:329-331](../js/app/shell/scopeControls.js)):

```js
const PRO_DEAD_COUNT_KEYS = new Set(['wall', 'width', 'ceiling_drop']);
const keys = (def.countKeys || (def.countKey ? [def.countKey] : []))
  .filter((k) => !(isPro && PRO_DEAD_COUNT_KEYS.has(k)));
```

Resumo do comportamento final em modo pro:

| Módulo | Linha no intake | Seletor de quantidade |
|---|---|---|
| `door`, `window`, `niche`, `curtains`, `wall_plumb` | escondida | — |
| `ceiling_drop` | **visível** | só "Sancas"; "Rebaixos" escondido |
| demais | visível | normal |

4. Atualizar o texto do aviso em [scopeControls.js:286](../js/app/shell/scopeControls.js) para incluir prumo:
   > `Paredes, aberturas (porta/janela/nicho/cortina), prumo e rebaixo de teto são definidos ao percorrer o ambiente no Modo Profissional — não aparecem aqui. Sancas/molduras continuam abaixo.`

**Aceite:** em modo pro nenhum controle visível do intake é inerte; a sanca continua alcançável; ligar "Rebaixamento de teto" em pro acrescenta exatamente +2 pontos.

### F1.6 — Tornar a nota do modo pro sempre visível

**Arquivo:** `index.html:656` (`#cfg-profile-pro-note`)

Hoje é um `.info-tip-panel`, que só abre pelo botão "i" — foi por isso que o dono não achou a explicação. Em modo pro, o texto deve estar **sempre visível** (ele é a resposta à pergunta "devo selecionar algo aqui?").

- Trocar a classe de `info-tip-panel` para `help-rule` (o mesmo padrão visual das notas já sempre-visíveis), mantendo o `id`.
- `scopeControls.js:261-265` já faz o toggle de `hidden` por modo — continua igual.
- Reescrever o texto para ser diretamente acionável:
  > **Sim, escolha aqui.** No Profissional o perfil liga só o que fica **fora** do percurso: pilar, elétrica/hidráulica, bancada, eletros, acabamentos, extras. Paredes e aberturas você insere andando pelo ambiente no guia. Cômodo simples sem esses itens: "Ambiente genérico" basta.

**Aceite:** em modo pro o texto aparece sem clique; em Guiado/Lista livre continua oculto.

### F1.7 — Testes da F1

**Arquivo novo:** `test/mode-profile-gating.test.js`

| # | Teste |
|---|---|
| 1 | `profileIsInertInPro('essential') === true` e `false` para `generic`/`kitchen_service`/`bathroom`/`living` |
| 2 | `countProExtraPoints(createSurveyScope('essential')) === 0` |
| 3 | `countProExtraPoints` de cada builtin bate com a tabela §1.1 (15/41/23/25) — **trava numérica** |
| 4 | `PRO_MANAGED_MODULE_IDS` cobre todo moduleId cujo delta de pontos em pro é 0 mas > 0 no normal (varre `MODULE_IDS` e computa; falha se alguém adicionar módulo inerte sem registrar) |
| 5 | Perfil custom `core+door+window` também é detectado como inerte |
| 6 | DOM (jsdom, padrão dos testes de shell existentes): em modo pro a `<option value="essential">` está `disabled`; ao voltar para wizard não está, e o rótulo não acumulou sufixo |

> O teste **4** é o que impede a regressão que originou a F1.5: ele falha automaticamente se um módulo novo virar inerte em pro sem entrar na lista.

---

## 4. F2 — Fechar lacunas dos perfis existentes

**Objetivo:** os 5 perfis atuais passam a refletir o que existe de fato em casa/apartamento brasileiro. **Nenhum perfil é renomeado ou removido.**

### F2.1 — Alterações de composição

**Arquivo:** `js/domain/profiles.js:394-489` (`PROFILES`)

| Perfil | Adicionar | Justificativa (§1.4) |
|---|---|---|
| `generic` | `pillar`, `beam`, `niche` | Perfil "qualquer cômodo" precisa cobrir estrutura aparente e vão embutido; resolve o órfão `beam` (L1, §1.3). |
| `kitchen_service` | `niche`, `ac_unit`, `curtains` | L4, L5, L6. |
| `bathroom` | **`cabinet_run`**, `ceiling_drop`, `curtains` | L3 (gabinete é o principal item de marcenaria do cômodo), sanca em banheiro grande, persiana. |
| `living` | `pillar`, `ceiling_drop`, `beam` | L1, L2 — sanca e viga em sala/quarto de apartamento. |
| `essential` | **nada** | Deliberado: `essential` é "campo rápido" (19 pontos). Ampliá-lo contradiz a decisão D1 de 2026-08-05, que o reduziu de 25→19. |

**Efeito colateral esperado:** o total de pontos de cada perfil sobe. Recomputar e atualizar a tabela §1.1 e a §4 da [DOCUMENTACAO.md](../DOCUMENTACAO.md).

### F2.2 — Descrições

Atualizar `description` de cada perfil alterado ([profiles.js:398-487](../js/domain/profiles.js)) para citar os módulos novos. O texto aparece no intake sob o `<select>` (`tProfileDesc`), então precisa continuar curto e em linguagem de leigo.

Exemplo para `bathroom`:
> `Núcleo + aberturas + gabinete/bancada + cuba + nichos + sanca + desníveis + MEP + extras.`

### F2.3 — Testes da F2

**Arquivo:** `test/profiles.test.js` (existente) — adicionar:

| # | Teste |
|---|---|
| 1 | **Nenhum módulo órfão:** todo `MODULE_IDS` (exceto nenhum) aparece em ≥1 perfil builtin. Esta é a trava permanente contra o bug do `beam`. |
| 2 | `bathroom` inclui `cabinet_run`; `living` inclui `ceiling_drop` e `beam`; `generic` inclui `pillar` |
| 3 | `essential` continua exatamente `ESSENTIAL_MODULES` (regressão da decisão D1) |
| 4 | Contagem de pontos de cada perfil = valores novos (trava numérica, recomputar ao implementar) |

**Atenção:** `test/essential.test.js:22` faz `assert.deepEqual(PROFILES.essential.modules, ESSENTIAL_MODULES)` — continua passando, já que `essential` não muda.

---

## 5. F3 — Perfis novos

**Depende de:** F1 (o gating precisa existir antes, senão os perfis novos entram sem regra de disponibilidade).

### F3.1 — Os três perfis

**Arquivo:** `js/domain/profiles.js`, dentro de `PROFILES`.

```js
laundry: {
  id: 'laundry',
  label: 'Área de serviço / lavanderia',
  description:
    'Tanque, máquina, armário e prumada. Caimento do piso (ralo) tratado como prioridade — não como opcional.',
  modules: [
    'core', 'door', 'window', 'baseboard',
    'floor_levelness', 'wall_plumb',
    'sink_tank', 'counter', 'cabinet_run', 'niche',
    'shaft', 'mep', 'slope', 'finishes', 'extras',
  ],
},
balcony: {
  id: 'balcony',
  label: 'Varanda / sacada / área gourmet',
  description:
    'Envidraçamento e cortina, guarda-corpo, bancada de churrasqueira e caimento do piso para fora.',
  modules: [
    'core', 'door', 'window', 'curtains', 'baseboard',
    'floor_levelness', 'wall_plumb',
    'counter', 'sink_tank', 'cabinet_run',
    'pillar', 'beam', 'mep', 'slope', 'finishes', 'extras',
  ],
},
closet_office: {
  id: 'closet_office',
  label: 'Closet / home office',
  description:
    'Cômodo de marcenaria: corridas de armário, nichos, tomadas na altura da bancada e vigas que limitam altura útil.',
  modules: [
    'core', 'door', 'window', 'curtains', 'baseboard',
    'floor_levelness', 'wall_plumb',
    'cabinet_run', 'niche', 'beam', 'ac_unit',
    'mep', 'slope', 'finishes', 'extras',
  ],
},
```

**Decisões registradas:**
- **Não dividir `kitchen_service`.** O rótulo atual já diz "Cozinha / **área de serviço**"; dividir renomearia semântica de sessões salvas. `laundry` é **adição** para quem tem lavanderia separada. Ajustar apenas a `description` de `kitchen_service` para dizer "(lavanderia separada: use o perfil Área de serviço)".
- **`balcony` inclui `pillar` e `beam`** — varanda de apartamento quase sempre tem uma das duas na divisa com a sala.
- **`closet_office` não inclui `counter`** — bancada de home office é `cabinet_run` (tem larguras topo/meio/base e profundidade livre, que é o que o marceneiro precisa); `counter` é tampo de pedra.

### F3.2 — Ordem no `<select>`

**Arquivo:** `index.html:662-678`

Ordem final (do mais rápido ao mais específico, agrupando por tipo de ambiente):

1. Essencial (campo rápido)
2. Ambiente genérico (qualquer cômodo)
3. Cozinha / área de serviço
4. **Área de serviço / lavanderia**
5. Banheiro / lavabo
6. Sala / quarto / circulação
7. **Closet / home office**
8. **Varanda / sacada / área gourmet**

Adicionar as 3 `<option>` **sem** `data-i18n` novo (regra §2): rótulo literal em pt-BR. `fillProfileSelect` preserva as options builtin do HTML ([scopeControls.js:80-83](../js/app/shell/scopeControls.js)) — basta que `PROFILES` tenha as chaves, senão elas são removidas como se fossem custom.

> ⚠️ **Armadilha:** `fillProfileSelect` remove toda `<option>` cujo `value` não esteja em `Object.keys(PROFILES)`. Se as options do HTML forem adicionadas **sem** o perfil correspondente em `PROFILES`, elas somem silenciosamente no primeiro render. Implementar `profiles.js` **antes** do `index.html`.

### F3.3 — i18n

**Arquivo:** `js/domain/i18n.js:1153` (`PROFILE_EN`)

Adicionar (necessário: o mapa gera `profiles.profile.<id>.label` para todos os ids de `PROFILES`, e `test/i18n-*.test.js` cobre a completude):

```js
laundry: { label: 'Laundry / utility room' },
balcony: { label: 'Balcony / outdoor area' },
closet_office: { label: 'Closet / home office' },
```

Isso **não viola** a regra "sem chaves novas": é um mapa derivado automaticamente de `PROFILES`, não uma chave escrita à mão para UI nova.

### F3.4 — IA de escopo

**Arquivo:** `js/domain/aiPrompts.js:72`

A lista de perfis está **hardcoded no prompt**:

```
"suggestedProfileId": "generic|kitchen_service|bathroom|living|null"
```

Atualizar para incluir os 3 novos. Sem isso a IA nunca sugere os perfis novos, e `normalizeScopeAnalysis` ([aiScope.js:141-145](../js/domain/aiScope.js)) descarta qualquer id fora de `PROFILES` — ou seja, falharia silenciosamente.

Novo valor:
```
"suggestedProfileId": "generic|kitchen_service|laundry|bathroom|living|closet_office|balcony|null"
```

`essential` continua **fora** do prompt de propósito (é escolha humana de "campo rápido", não classificação de cômodo).

### F3.5 — Testes da F3

**Arquivo novo:** `test/profiles-new.test.js`

| # | Teste |
|---|---|
| 1 | Os 3 ids existem em `PROFILES`, com `modules` incluindo `core` |
| 2 | `createSurveyScope('laundry'\|'balcony'\|'closet_office')` é determinístico e normaliza |
| 3 | Cada um rende > 0 pontos em modo normal **e** em modo pro (`countProExtraPoints > 0`) — impede repetir o buraco do `essential` |
| 4 | O prompt de IA (`aiPrompts.js`) menciona os 3 ids novos — grep no texto do prompt |
| 5 | `PROFILE_EN` tem entrada para todo id de `PROFILES` (trava de completude) |
| 6 | `index.html` tem uma `<option value=…>` para todo id builtin (trava a armadilha F3.2) |

---

## 6. F4 — Tipos de elemento novos (Tier 1)

**Depende de:** F3 (os perfis novos são o destino natural de `washer`).
**Referência obrigatória:** [PLANO-EVOLUCAO-PLANEJAMENTO.md](./PLANO-EVOLUCAO-PLANEJAMENTO.md) §F2/F3 — o catálogo é dirigido por dados; **seguir o padrão de um tipo existente**, não inventar estrutura.

**Modelo a copiar:** `NICHE_SPEC` ([elementCatalog.js:1220](../js/domain/elementCatalog.js)) — é o tipo mais próximo (vão com L×P×A + altura de base) e já passou pela revisão do F3.

### F4.1 — `appliance_column` (torre quente)

| Campo | Valor |
|---|---|
| `typeId` | `appliance_column` |
| `moduleId` | `appliance_column` (módulo novo em `MODULE_DEFS`) |
| `countKey` | `appliance_column` |
| `maxInstances` | 2 |
| `defaultSection` | `D. Marcenaria` (mesma de `cabinet_run`) |
| `countLabel` | `` (n) => `Torre quente ${n}` `` |

Dimensões (todas `kind: 'measure'`, `unit: 'mm'`, `defaultFace: 'int'` onde for vão):

| dimKey | Título | Por quê / Como (resumo — escrever no tom do catálogo existente) |
|---|---|---|
| `width` | `Torre quente N — largura do vão` | Face a face interna onde a coluna encaixa. |
| `depth` | `Torre quente N — profundidade livre` | Da parede até o batente/quina; limita o forno. |
| `height` | `Torre quente N — altura total do vão` | NPA ao teto/rebaixo no alinhamento da torre. |
| `oven_base_h` | `Torre quente N — altura da base do forno (NPA)` | Ergonomia + posição do nicho. |
| `outlet_h` | `Torre quente N — altura do ponto elétrico (NPA)` | Tomada atrás da torre; `required: false`. |

`required: (n) => n === 1` para as 3 primeiras; `false` para as demais.

### F4.2 — `washer` (máquina de lavar / secadora)

| Campo | Valor |
|---|---|
| `typeId` / `moduleId` / `countKey` | `washer` |
| `maxInstances` | 2 (lavadora + secadora) |
| `defaultSection` | `E. Eletros` (mesma de `fridge`/`stove`) |
| `countLabel` | `` (n) => `Máquina ${n}` `` |

| dimKey | Título |
|---|---|
| `width` | `Máquina N — largura do vão` |
| `depth` | `Máquina N — profundidade (inclui mangueira)` |
| `height` | `Máquina N — altura livre até a bancada/prateleira` |

**Nota de campo para o `how`:** a profundidade tem que incluir a folga da mangueira atrás — erro clássico que faz a máquina não encostar na parede. Registrar isso no texto, é exatamente o tipo de saber que justifica um tipo dedicado em vez de `extras`.

### F4.3 — `hood` (coifa / depurador)

| Campo | Valor |
|---|---|
| `typeId` / `moduleId` / `countKey` | `hood` |
| `maxInstances` | 2 |
| `defaultSection` | `E. Eletros` |
| `countLabel` | `` (n) => `Coifa ${n}` `` |

| dimKey | Título |
|---|---|
| `width` | `Coifa N — largura` |
| `depth` | `Coifa N — profundidade/projeção` |
| `base_h` | `Coifa N — altura da base ao NPA` |
| `duct_note` | `Coifa N — saída de duto` (`kind: 'note'`) |

### F4.4 — Integração (o mesmo checklist para os 3 tipos)

1. **`elementCatalog.js`** — adicionar os `ElementTypeSpec` e registrá-los no array exportado de specs (seguir como `AC_UNIT_SPEC`/`SHAFT_SPEC` são registrados).
2. **`profiles.js`** — `MODULE_DEFS` ganha 3 entradas (`label`, `hint`, `countable: true`, `countKey`); `QTY_UI` ganha 3 entradas (`label`, `shortHelp`, `title`); `defaultQuantities()` ganha `q.appliance_column = 1; q.washer = 1; q.hood = 1;`.
3. **`PROFILES`** — distribuir: `appliance_column` e `hood` → `kitchen_service`; `washer` → `laundry` **e** `kitchen_service` (área de serviço fundida).
4. **`aiScope.js`** — mapear as chaves de IA se o tipo declarar `aiElementKey` (ver `ELEMENT_TO_MODULE`); se não for mapear, marcar `excludeFromAiQty: true`.
5. **Modo pro** — decidir explicitamente: os 3 tipos **não** são posicionais (não têm parede-anfitriã obrigatória), logo **não** entram em `PRO_EXCLUDED_CATALOG_ID_PATTERNS`. Funcionam nos 3 modos.
6. **Snapshot** — `test/element-catalog-snapshot.test.js` + `test/fixtures/guide-catalog.snapshot.json` estão congelados. Tipos novos **quebram o snapshot de propósito**: regerar e revisar o diff item a item (só adições, nenhuma alteração nos 20 tipos existentes).
7. **`sw-precache.js`** — nenhum arquivo `js/` novo é criado nesta fase, então não muda; confirmar mesmo assim rodando `pwa:build` antes do `npm test` (regra §2).

### F4.5 — Testes da F4

**Arquivo novo:** `test/element-types-tier1.test.js` (espelhar `test/element-types-new.test.js`, que cobriu a leva F3)

| # | Teste |
|---|---|
| 1 | Os 3 typeIds existem e geram steps com `buildStepsForType` |
| 2 | Ids gerados seguem o padrão `<type>_<n>_<dim>` e não colidem com nenhum id existente (varredura sobre `GUIDE_STEPS`) |
| 3 | `inferModuleFromId` devolve o módulo certo para cada id novo |
| 4 | Módulo desligado ⇒ 0 steps; ligado com qty=2 ⇒ 2 instâncias |
| 5 | Os 3 tipos **não** são `isProPositionalCatalogId` (funcionam em modo pro) |
| 6 | `kitchen_service` ganha os pontos de `appliance_column`+`hood`; `laundry` ganha os de `washer` |

---

## 7. Fora de escopo (backlog consciente)

| Item | Por que fora agora |
|---|---|
| Tipos Tier 2 (`railing`, `stair`, `shower_box`) | Valor menor que Tier 1 e `extras` cobre razoavelmente. Reavaliar depois da F4 em campo. |
| Unificar Guiado × Lista livre | Decisão D2 adiada de propósito (2026-08-05). Este plano **não** a reabre. |
| Perfil por tipo de imóvel (casa vs apto) | Perfil hoje é por **cômodo**; misturar os dois eixos exigiria repensar `roomType` ([session.js:293](../js/domain/session.js)). Não justificado ainda. |
| Sugerir perfil a partir da descrição textual (sem foto) | Depende do pipeline de IA; ortogonal a este plano. |

---

## 8. Ordem de execução e commits

| Fase | Escopo | Commit sugerido |
|---|---|---|
| **F1** | Gating modo×perfil + controles mortos | `fix(F1): perfil inerte no Profissional + fim dos controles mortos do intake` |
| **F2** | Lacunas dos perfis existentes (inclui órfão `beam`) | `feat(F2): perfis cobrem pilar/sanca/viga/gabinete; beam deixa de ser orfao` |
| **F3** | 3 perfis novos | `feat(F3): perfis lavanderia, varanda e closet/home office` |
| **F4** | 3 tipos de elemento Tier 1 | `feat(F4): torre quente, maquina de lavar e coifa no catalogo` |

Gate cheio verde ao fim de **cada** fase, na ordem da §2. Atualizar [DOCUMENTACAO.md](../DOCUMENTACAO.md) §4 (perfis/módulos) e [docs/README.md](../README.md) ao fechar a F4.

---

## 9. Resumo executivo

**O que está quebrado hoje (medido):**
1. O perfil default rende **0 pontos** no Modo Profissional — a pergunta que originou o plano.
2. `wall_plumb` tem checkbox e seletor no intake em modo pro e **não faz nada**; `ceiling_drop` tem um seletor morto e um vivo.
3. `beam` (viga aparente) está em **nenhum** perfil.
4. 6 lacunas de módulo em perfis existentes — a mais grave: **banheiro sem `cabinet_run`**, sendo o gabinete o principal item de marcenaria do cômodo.

**O que falta (avaliado):**
5. 3 ambientes de alta densidade de marcenaria sem perfil: lavanderia, varanda/gourmet, closet/home office.
6. 3 tipos de elemento Tier 1 sem roteiro: torre quente, máquina de lavar, coifa.

**Prioridade:** F1 sozinha já responde a pergunta do dono e elimina os controles enganosos. F2 é barata (só dados) e alto impacto. F3/F4 são expansão de cobertura e podem esperar validação de campo da F1+F2.

---

## 10. Implementação real (2026-08-06) — desvios do plano original

Executado o plano inteiro **e mais**, por pedido explícito na aprovação (§ topo). Diferenças relevantes:

### 10.1 F3 cresceu de 3 para 6 perfis novos, e ganhou um split que o plano não previa

O plano original propunha só `laundry`/`balcony`/`closet_office`, com `kitchen_service` intocado. Na aprovação, o dono pediu explicitamente **poder escolher cozinha separada vs. integrada com área de serviço** — então:

- **`kitchen`** (cozinha isolada) é **novo**, não estava no plano.
- **`kitchen_service`** teve o **rótulo** trocado para "Cozinha integrada com área de serviço" e ganhou módulos novos (`appliance_column`, `hood`, `washer`) — o **id foi mantido** deliberadamente (decisão registrada em [profiles.js](../js/domain/profiles.js), comentário acima do perfil): sem sessão salva para migrar, renomear o id só tocaria ~10 arquivos (`aiPrompts.js`, testes, `index.html`, `i18n.js`) sem nenhum ganho visível ao usuário, já que o rótulo (o que ele vê) é o que realmente mudou.
- Além dos 3 do plano, entraram **`garage_storage`** (garagem/depósito) e **`commercial`** (loja/sala comercial) — o app já se descreve como "residencial e comercial" ([DOCUMENTACAO.md](../DOCUMENTACAO.md) §1) e o dono pediu "muitas opções... inclua mais coisas se necessário".

Total: **5 → 11 perfis** (o plano previa 5 → 8).

### 10.2 F4 cresceu de 3 para 6 tipos de elemento — Tier 2 promovido, não ficou no backlog

O plano original (§6/§7) entregava só Tier 1 (`appliance_column`/`washer`/`hood`) e deixava Tier 2 (`railing`/`stair`/`shower_box`) explicitamente fora de escopo. Por causa do mesmo pedido de "muitas opções", o Tier 2 inteiro entrou nesta rodada — os 3 ficaram exatamente como o §1.6 original já os descrevia (guarda-corpo, vão sob escada, box de vidro), só que implementados, não adiados.

Total: **20 → 26 tipos de elemento** (o plano previa 20 → 23).

### 10.3 "App mais esperto à medida que as escolhas são feitas" — sugestão de perfil relacionado (não estava no plano)

Pedido novo na aprovação, sem equivalente na proposta original. Implementado como um mecanismo pequeno e genérico, não hardcoded para um par específico:

- `PROFILE_RELATIONS` (`profiles.js`): mapa `profileId → { targetId, prompt, actionLabel }`.
- `getRelatedProfileSuggestion(profileId)`: resolve a sugestão (ou `null`).
- UI (`#cfg-profile-related` em `index.html`, populado por `scopeControls.js`): aparece só quando há sugestão, nunca troca sozinho — só o clique explícito no botão troca o perfil.
- Hoje cobre o triângulo cozinha isolada ⟷ integrada ⟷ área de serviço isolada (`kitchen` ↔ `kitchen_service` ↔ `laundry`). Extensível: qualquer par de perfil futuro com essa relação "a mesma decisão vista de dois lados" só precisa de uma entrada nova em `PROFILE_RELATIONS`.

### 10.4 Achados de implementação que o plano não previu

- **`proSequence.js` é módulo-folha** (só importa `elementCatalog.js`; nunca `profiles.js`/`guide.js`, por regra explícita no cabeçalho do arquivo, pra evitar ciclo de import). O plano original (§3, F1.1) propunha colocar `profileIsInertInPro`/`countProExtraPoints` **em** `proSequence.js` — isso teria violado a regra. Implementado em **`guide.js`** em vez disso (camada de topo que já combina `profiles.js` + pode importar `proSequence.js` sem ciclo — verificado por grep na árvore de import antes de escrever qualquer código).
- **`fillProfileSelect` não pode cachear o texto base do `<option>`.** A primeira versão do sufixo "— não se aplica no Profissional" gravava `opt.textContent` num `dataset.baseLabel` na primeira renderização, pra não acumular o sufixo — isso **quebrou a troca de locale ao vivo** (`applyChromeI18n` também escreve `opt.textContent`, e ficava "congelado" no idioma do 1º render). Corrigido: descola/recola só o sufixo em cima do texto **atual** a cada render, nunca cacheia. Pego pelo teste E2E pré-existente `test/i18n-screens.test.js`, não por um teste novo.
- **`MODULE_EN`/dicionário mecânico pt→en têm gate de teste real, não é polimento opcional.** `test/i18n.test.js` exige que **toda** label de módulo em en-US seja **diferente** da pt-BR (não só sem acento residual) — rótulos sem nenhuma palavra do dicionário (ex. "Torre quente") reprovam mesmo sem acento, porque o tradutor mecânico não tem o que substituir e devolve a string igual. Os 6 módulos novos ganharam entrada própria em `MODULE_EN` (`i18n.js`) por causa disso, não por escolha estética.

### 10.5 Números finais (medidos, não estimados)

| Perfil | Pontos normais | Pontos extra em modo pro |
|---|---:|---:|
| essential | 19 | **0** |
| generic | 58 | 27 |
| kitchen | 78 | 49 |
| kitchen_service | 96 | 56 |
| laundry | 63 | 32 |
| bathroom | 74 | 34 |
| living | 76 | 36 |
| closet_office | 66 | 28 |
| balcony | 72 | 38 |
| garage_storage | 66 | 39 |
| commercial | 67 | 38 |

Catálogo: **399 etapas** (366 medidas), **26 tipos de elemento**, **zero módulo órfão**. 47 testes novos (`test/mode-profile-gating.test.js`, `test/profiles-new.test.js`, `test/element-types-tier1-2.test.js`, +4 E2E em `test/capture-mode-flow.test.js`), 2 testes pré-existentes atualizados conscientemente (`test/audit.test.js`/`test/audit-deep.test.js` — "living não liga pilar" virou "living liga pilar", decisão L1 §1.4).
