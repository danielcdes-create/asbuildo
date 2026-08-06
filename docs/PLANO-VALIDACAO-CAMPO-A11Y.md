# Plano — Validação campo (leitor de tela / móvel)

**Status:** ✅ **implementado 2026-08-05** — `test/a11y-mobile-field.test.js` (4 casos, viewport 390×844 com toque) e `test/a11y-landmarks.test.js` (6 casos, estático) no CI; checklist humano em [VALIDACAO-CAMPO-A11Y.md](./VALIDACAO-CAMPO-A11Y.md). Os gates acharam e fecharam **3 gaps reais**: o documento não tinha `<main>`, 22 info-tips não tinham nome acessível (agora com `aria-label` + chave i18n) e `#measure-msg` não era anunciado (`role="status"`). Ao mover o `<main>`, o overlay do lightbox **precisou ficar fora dele** — `lockBackground()` marca os irmãos como `inert`, e com o overlay dentro do `<main>` ele herdava `inert` (mesmo padrão de bug do anotador em 2026-07-26); pego pelo E2E de foco.  
**Decisão de produto:** 2026-07-24  
**Backlog:** [DIVIDAS-RESIDUAIS.md](./DIVIDAS-RESIDUAIS.md)

> Plano aprovado para fechar a pendência opcional de validação leitor/móvel.  
> O checklist humano de execução (quando existir) ficará em `VALIDACAO-CAMPO-A11Y.md` — este arquivo é o **plano de implementação**.

---

## Realidade do item

O backlog dizia “fora do CI” porque **NVDA/TalkBack/aparelho físico** não dá para fechar só com código. O MVP implementável (e honesto) é:

1. **Gates automáticos** que simulam móvel + teclado/ARIA nos fluxos críticos  
2. **Checklist de campo** para validação humana real  
3. **Correções** dos gaps encontrados nessa passada  

Não afirma “testado em iPhone/TalkBack” sem evidência humana — a dívida vira *procedimento + regressão CI*.

---

## O que entregar

### 1. E2E mobile viewport (`test/a11y-mobile-field.test.js`)

Playwright Chromium (padrão do repo), `viewport: { width: 390, height: 844 }` + `isMobile`/touch:

- Abrir app via `createAsbuildoServer`
- Intake: descrição + foto mínima + ir ao guia (sem depender de IA)
- Guia: foco em `#r1` / `#btn-save-measure` / nav; progressbar com `role="progressbar"` e `aria-valuenow`
- Revisão: tabela/export visíveis sem overflow horizontal crítico (`scrollWidth` ≈ `clientWidth` no `main`/`body`)
- Teclado: Tab alcança controles principais; Escape fecha info-tip/lightbox se aberto

### 2. Smoke landmarks / labels (`test/a11y-landmarks.test.js`)

- `main` / headings por estágio (`#intake-heading`, guia, `#review-heading`)
- Inputs de leitura com `label[for]` ou `aria-label`
- Botões ícone `i` com `aria-label` (já parcialmente coberto em `a11y-guide-progress`)

### 3. Checklist humano (`docs/VALIDACAO-CAMPO-A11Y.md`)

Procedimento curto (pt-BR):

- Desktop: NVDA/JAWS — intake → guia (3 leituras) → revisão → lightbox  
- Android: TalkBack + Chrome; iOS: VoiceOver + Safari  
- Móvel físico: zoom 100/200%, teclado virtual nos campos mm, sem scroll horizontal, alvos ≥ ~44px  
- Espaço para anotar data/dispositivo/resultado  

### 4. Fixes só se o smoke quebrar

Prováveis pontos (só mexer se falhar):

- `css/styles.css` `@media (max-width: 560px)` — overflow da tabela de revisão / botões  
- Labels/`aria-*` faltando em controles novos (ex. `#design-mm`)

### 5. Docs / backlog

- Marcar “Validação leitor/móvel” como **feito (gates + checklist)** em DIVIDAS — procedimento físico continua no checklist, não como dívida aberta sem dono  
- Mencionar em DOCUMENTACAO § testes

---

## Checklist de implementação

1. Playwright viewport mobile: intake→guia→revisão + teclado  
2. Teste landmarks/labels (estático ou E2E curto)  
3. Criar `docs/VALIDACAO-CAMPO-A11Y.md` + links no índice/backlog  
4. Corrigir gaps mobile/ARIA revelados pelos testes  
5. Fechar item em DIVIDAS/DOCUMENTACAO  

---

## Fora de escopo

- Comprar/emular dispositivo real na CI  
- Instalar axe-core (evita dep nova se Playwright + asserts ARIA bastarem)  
- Redesign visual mobile completo  

---

## Arquivos principais

| Ação | Path |
|------|------|
| Novo | `test/a11y-mobile-field.test.js` |
| Novo | `test/a11y-landmarks.test.js` |
| Novo | `docs/VALIDACAO-CAMPO-A11Y.md` (checklist humano) |
| Possível | `css/styles.css`, `index.html` |
| Atualizar | `docs/DIVIDAS-RESIDUAIS.md`, `docs/README.md`, `docs/DOCUMENTACAO.md` |

---

*Quando implementado, marcar feito em DIVIDAS e anotar a data neste arquivo.*
