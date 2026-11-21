# Inventário do Design System Atual — Asbuildo (`v1.2.0`)

> **Fonte de verdade auditada:** `css/styles.css` (6.909 linhas), `index.html` (3.951 linhas, incluindo `style="..."` inline) e `js/domain/drawingPalette.js` (99 linhas).

---

## 1. Visão Geral da Arquitetura de Estilos

O Asbuildo utiliza **CSS nativo puro em arquivo único (`css/styles.css`)**, sem pré-processador (Sass/Less), sem CSS Modules, sem Tailwind e sem biblioteca externa de componentes. O sistema apoia-se em **CSS Custom Properties (`:root`)** e `color-mix(in srgb, ...)` moderno, com troca de tema integral via classe `body.sun-mode`.

### Sinais de evolução orgânica detectados no código:
- **Crescimento incremental por rodadas de auditoria:** `css/styles.css` acumula **6.909 linhas** com dezenas de blocos comentados por fase/data (ex.: *Fase 3*, *auditoria 2026-07-25*, *UI/UX v1.2.0*), incluindo redefinições posteriores do mesmo seletor (ex.: `.measurement-photo-editor[open]` definido na linha 5753 e sobrescrito na linha 5804; `.app-topbar-icon-btn` nas linhas 331 e 386; `.sr-only` duplicado nas linhas 51 e 4738; `button.danger` duplicado nas linhas 776 e 2049).
- **Cores hardcoded fora dos tokens:**Editores adicionados em fases recentes (`dialog.photo-overlay-editor` nas linhas 6344–6515 e `dialog.measurement-photo-editor` nas linhas 5704–5755) usam hexadecimais fixos (`#111820`, `#263544`, `#7a94a9`, `#ffd400`, `#bce5ff`, `#333`, `#777`, `#d7a800`) que **não respondem** completamente aos tokens `:root` nem a `body.sun-mode`.
- **Estilos inline residuais no HTML/JS:** Ex.: `style="margin-top: 0.75rem"`, `style="display: flex; gap: 0.5rem; flex-wrap: wrap"`, `signature-pad-canvas` com `background: #fff` fixo em `index.html:2998`.

---

## 2. Paleta de Cores e Temas

### 2.1 Tokens Globais de Interface (`css/styles.css:1-32` vs `1850-1870`)

| Token CSS | Tema Padrão (Escuro / Campo Interno) | Modo Sol (`body.sun-mode` / Luz Direta) | Função Semântica | Contraste c/ `--bg` (aprox.) |
| :--- | :--- | :--- | :--- | :--- |
| `--bg` | `#0f1419` | `#ffffff` | Fundo global da página e de inputs | — |
| `--surface` / `--panel` / `--card` | `#1a2332` | `#f4f4f4` (`--card: #ffffff`) | Superfície primária de cards, topbar e modais | 1,28:1 (elevação sutil por borda) |
| `--surface2` | `#243044` | `#e6e6e6` | Botões secundários, chips, sub-painéis, tabelas | 1,62:1 |
| `--border` | `#2d3a4f` | `#4a4a4a` | Divisórias e contornos de controles/cards | 1,95:1 (Escuro) / 8,85:1 (Sol) |
| `--text` | `#e8eef6` | `#0a0a0a` | Texto primário e valores numéricos | **14,9:1** (Escuro) / **19,8:1** (Sol) — AAA |
| `--muted` | `#8b9cb3` | `#333333` | Rótulos auxiliares, metadados, ajuda `help-rule` | **6,1:1** (Escuro) / **12,6:1** (Sol) — AA/AAA |
| `--accent` / `--state-active` | `#3d9cf0` | `#0052cc` | Ação primária, foco, links de seção (`h3`), progresso | **6,3:1** c/ `#0f1419` (**2,95:1** c/ texto `#fff`!)* |
| `--accent-dim` | `#2a6fad` | `#003d99` | Aba ativa (`badge.active`), estado pressionado BLE | **5,3:1** c/ texto `#fff` — AA |
| `--ok` / `--state-ok` | `#3ecf8e` | `#0a7a3d` | Medida confirmada, status salvo, concluído | **9,4:1** (Escuro) / **5,4:1** (Sol) |
| `--warn` / `--state-warn` | `#f0b429` | `#8a5200` | Recoleta, atenção, banners multi-aba/offline | **10,1:1** (Escuro) / **6,2:1** (Sol) |
| `--danger` / `--state-danger` | `#f07178` | `#b30000` | Pendência textual, erro crítico, ação destrutiva | **6,8:1** (Escuro) / **6,9:1** (Sol) |
| `--state-na` | `#6b7a8f` | `#555555` | Ponto ausente (`N/A`) no mapa de pontos | **3,9:1** (Escuro) / **7,5:1** (Sol) |

> **\*Achado técnico de contraste em botões primários (Tema Escuro) e regressão crítica no Modo Sol:**
> 1. **Tema escuro padrão:** `button` usa `background: var(--accent)` (`#3d9cf0`) com `color: #fff` (`css/styles.css:732-733`), resultando em razão de contraste de **~2,95:1** para texto normal (`1rem` / `600`), abaixo do mínimo **WCAG 1.4.3 AA (4,5:1)** — enquanto `skip-link` (`css/styles.css:40-41`) usa corretamente `color: #0f1419` sobre `--accent` (**7,1:1**), ou `.badge.active` usa `--accent-dim` (`#2a6fad`) com `#fff` (**5,36:1**).
> 2. **Modo Sol (`body.sun-mode` — texto invisível 1,00:1 a 1,24:1):** A regra global `body.sun-mode button { color: #ffffff; }` (`css/styles.css:1876-1879`, especificidade `0,1,1`) sobrescreve todos os `<button>` que não possuem override específico `body.sun-mode ...`, pintando texto `#ffffff` sobre fundos claros `#ffffff` / `#e6e6e6` / `#fffbeb` em abas inativas da topbar (`1 · Escopo`, `3 · Revisar`), botões de banner (`Ativar`, `Agora não`), ações de parede (`Editar comprimento`, `Editar canto`, `Desfazer`) e `Ir à revisão →` (comprovado em `screenshots/06-settings-help/theme__03-sun-mode-high-contrast__mobile.png`).

### 2.2 Cores Fora do Sistema de Tokens (Divergências)
- **Editor Vetorial (`photo-overlay-editor`):** `#111820` (fundo), `#070b10` (palco), `#263544` (botão), `#7a94a9` (borda), `#ffd400` (ferramenta ativa amarela — único ponto amarelo de seleção em todo o app), `#bce5ff` (status), `#345066` (comparação).
- **Editor de Foto Cotada (`measurement-photo-editor`):** `#333` (palco), `#777` (borda), `#d7a800` (outline `aria-pressed`).
- **Bordas laterais decorativas fixas no Guia Pro:** `#c98af0` em `.pro-drop-reference` (`css/styles.css:2991`) e `#48b9b1` em `.pro-shared-elements` (`css/styles.css:5375`).
- **Tints hardcoded em `color-mix`:** `#f59e0b` e `#22c55e` em `.missing-checklist` (`css/styles.css:2649-2653`) em vez de `var(--warn)` e `var(--ok)`.

### 2.3 Paleta Semântica dos Desenhos Técnicos SVG (`js/domain/drawingPalette.js`)
Sistema exemplar de **15 categorias cromáticas invariantes ao estado** (a cor representa a disciplina construtiva, nunca erro/sucesso, com par dedicado `dark` / `sun`):

| Categoria | Rótulo | Tema Escuro (`dark`) | Modo Sol (`sun`) |
| :--- | :--- | :--- | :--- |
| `wall` | Parede / Prumo | `#b5c3d3` | `#4b5563` |
| `floor` | Piso | `#6ebfa0` | `#27765c` |
| `ceiling` | Teto / gesso | `#c497ed` | `#7d46aa` |
| `baseboard` | Rodapé | `#d59a62` | `#98572c` |
| `electrical` | Elétrica | `#f2c94c` | `#946f08` |
| `plumbing` | Hidráulica / Pia | `#5eb7ee` | `#246da1` |
| `door` | Porta | `#69c887` | `#27733d` |
| `window` | Janela | `#71d7e6` | `#267b88` |
| `niche` | Nicho | `#ad9bdf` | `#6b5299` |
| `curtain` | Cortina | `#e19abd` | `#9b5279` |
| `counter` | Bancada / pedra | `#dfb479` | `#896027` |
| `structure` | Estrutura (pilar/viga) | `#dd8383` | `#9f4242` |
| `gas` | Gás | `#f5a25d` | `#a45b1f` |
| `hvac` | Climatização | `#7abcb1` | `#326f66` |
| `other` | Outro elemento | `#b6b6c0` | `#62626e` |

---

## 3. Tipografia

- **Família tipográfica única (`--font`):** `'Segoe UI', system-ui, -apple-system, sans-serif` (`css/styles.css:30`).
- **Exceção tipográfica deliberada:** `button.info-tip-btn` usa `Georgia, 'Times New Roman', serif` em itálico (`0.72rem`, `700`) para o ícone editorial *"i"*.
- **Números tabulares (`font-variant-numeric: tabular-nums`):** Aplicado em `.app-topbar-version`, `.app-topbar-progress-text`, `.standards-chip-text`, `.count-stepper-value` e `.library-card-pts` — **porém ausente** em `#review-measures-table td` e nos inputs `#r1/#r2/#r3`, onde alinhamento vertical de milímetros facilitaria conferência rápida.
- **Escala tipográfica (fragmentada em 18 tamanhos distintos sem tokens `--text-*`):**
  - Display de valor final (`.final-box .value`): `1.35rem` (`700`)
  - `h1` (apenas `.sr-only`): `1.5rem` (`700`)
  - `h2` (títulos de estágio) / `.library-empty-title`: `1.15rem` (`700`)
  - Brand / Topbar icon / Autor: `1.05rem` (`650–700`)
  - Corpo base / `h3` / Inputs: `1rem` (`16px` no padrão; **`18.4px` (`1.15rem`)** em `body.sun-mode`)
  - Subtítulos e cards (`.library-card-title`, `.measure-role-label`, `.free-guide-section summary`): `0.95rem`
  - Parágrafos de `.card p`: `0.92rem`
  - Controles secundários / tabelas / `help-rule` / `label`: `0.85rem` – `0.9rem`
  - Botões compactos / chips / metadados: `0.78rem` – `0.82rem` (`13px` fixo em `measurement-photo-editor`, `15px` fixo em `photo-overlay-editor`)
  - Micro-badges / tags / hints de leitura: `0.68rem` – `0.75rem` (`10.8px–12px`, crítico em uso externo no celular)

---

## 4. Grid, Layout, Espaçamentos e Camadas (`z-index`)

### 4.1 Container Global e Responsividade
- **Largura máxima global rígida:** `body { max-width: 720px; margin: 0 auto; padding: 0.5rem 1rem 4rem; }` (`css/styles.css:94-99`).
  - **Impacto crítico em Desktop (`1440×900`):** Todas as telas principais (Home, Escopo, Guia Pro com planta + elevação + timeline, e Revisão com tabelas de 10 colunas + 3 desenhos técnicos) ficam confinadas a uma coluna central de **720 px** (~48% da tela), desperdiçando **~720 px laterais** e forçando rolagem vertical longa e scroll horizontal dentro de `.table-wrap`.
- **Breakpoints não padronizados (6 valores diferentes ao longo do CSS):**
  - `@media (max-width: 380px)` (ajustes de eixos/pia)
  - `@media (max-width: 519px)` / `@media (min-width: 520px)` (topbar, diálogos, escopo, menu biblioteca)
  - `@media (max-width: 520px)` (cobertura fotográfica — colisão de 1px em `520px`)
  - `@media (max-width: 600px)` (barra Pro, editor vetorial, reordenação `order` em `#panel-guide.is-collecting`)
  - `@media (min-width: 700px)` (seletor de `measurement-photo-editor`)
  - **Zero breakpoints Desktop (`>= 1024px` / `>= 1280px`)!**

### 4.2 Tokens de Raio, Borda e Sombra
- **Raio padrão (`--radius`):** `12px` (cards, diálogos); variações ad-hoc sem token: `16px` (empty state), `14px` (grupo de obra), `10px` (toast, itens Pro), `8px` (inputs, botões, `--collection-radius`), `6px` (linhas de lista, thumbs), `4px` (tags), `999px` (badges/chips/barras de progresso).
- **Sombras:** Usadas com parcimônia apenas em camadas flutuantes (`0 12px 40px rgba(0,0,0,0.45)` em `.app-dialog-panel`, `0 6px 20px rgba(0,0,0,0.4)` em `.app-toast`, `0 4px 16px rgba(0,0,0,0.35)` em menus dropdown).

### 4.3 Escala de Elevação (`z-index`)
| Camada | Seletor | `z-index` | Observação |
| :--- | :--- | :--- | :--- |
| Controles locais em thumbs / módulos | `.photo-manage-button`, `.module-check--info-open`, sticky headers internos | `1` – `2` | — |
| Dropdowns de card e exportação | `.library-card-menu-list`, `.export-menu-list` | `5` | — |
| Rodapé fixo do Escopo | `.scope-sticky-footer` / `#btn-start` | `32` / `33` | `#btn-start` usa `position: fixed` separado do próprio pai `.scope-sticky-footer`! |
| Barras fixas de coleta | `#field-action-bar`, `#pro-action-bar` | `35` – `38` | Zona do polegar inferior |
| Cabeçalho fixo do app | `.app-topbar` | `40` | `position: sticky; top: 0` |
| Toast de desfazer | `.toast-host` | `55` | `bottom: 1rem` (pode sobrepor barra fixa inferior!) |
| Modais customizados (`role="dialog"`) | `.app-dialog`, `.photo-lightbox` | `60` + | Fora de `<main>`, com `lockBackground()` (`inert`) |
| Skip link focado | `.skip-link` | `100` | — |
| Editores `<dialog>` nativos | `dialog.photo-overlay-editor`, `dialog.measurement-photo-editor`, `dialog.photo-management-dialog` | Top-layer nativo (`showModal()`) | Acima de qualquer `z-index` |

---

## 5. Catálogo de Componentes Compartilhados e Inconsistências

| Família de Componente | Variantes Encontradas | Padrão de Toque / A11y | Inconsistências Detectadas |
| :--- | :--- | :--- | :--- |
| **Botões (`button`)** | Primário (`button`), Secundário (`button.secondary`), Perigo (`button.danger`), Ghost (`.btn-ghost`), Compacto (`.btn-compact`), Label-botão (`.btn-like`), Chips (`.scope-choice`, `.pro-picker-chip`, `.instrument-chip`) | Maioria com `min-height: 44px` ou `48px`; `:focus-visible` global com `outline: 3px solid var(--accent)`. | Regra global `button { margin-top: 0.85rem; margin-right: 0.5rem }` obriga dezenas de overrides `margin: 0 !important` em toolbars/grids; contraste do primário `#fff` sobre `#3d9cf0` é 2,95:1. |
| **Ajuda Contextual (`info-tip-btn`)** | Botão circular `i` (`28×28px` visível, `~40×40px` área de toque via `::before`) + `.info-tip-panel` com borda esquerda azul | `aria-expanded` + `aria-controls`; abre 1 por vez (`wireInfoTips`). | Proliferação extrema: telas como Escopo expandido e Revisão acumulam **10 a 22 botões `i`** simultâneos, gerando ruído visual repetitivo. |
| **Acordeões / Disclosures (`<details>`)** | `.scope-advanced`, `.context-help`, `.free-guide-section`, `.pro-detail-card`, `.sync-manual-details`, `.help-topic` | Nativo `<details><summary>`, `min-height: 44px` na maioria dos summaries. | 4 estilos visuais diferentes para `<details>` (alguns com fundo `--card`, outros transparentes, outros `--surface2`, alguns com seta customizada `▸` e outros com marcador nativo do browser). |
| **Diálogos e Modais** | **Padrão A:** `<div class="app-dialog" role="dialog">` (`new-project`, `new-env`, `help-drawer`, `onboarding`) + `.photo-lightbox`<br/>**Padrão B:** `<dialog>` HTML5 nativo criado via JS (`photo-overlay-editor`, `measurement-photo-editor`, `photo-management-dialog`)<br/>**Padrão C:** `window.prompt()` / `window.confirm()` nativos do navegador! | Padrões A e B têm foco gerenciado e `Escape`. | **Três paradigmas coexistentes:** enquanto Novo Cômodo usa modal customizado e Excluir Foto usa `<dialog>` nativo, ações como *Salvar roteiro personalizado*, *Mover cômodo de obra*, *Consentimento IA/Voz*, *Excluir snapshot* e *Limpar dados (`ASBUILDO`)* usam `prompt()`/`confirm()` bloqueantes do browser! |
| **Status Tags & Badges** | `.badge` (abas topbar e seção), `.tag-*` (listas de guia/revisão), `.survey-project-status`, `.photo-evidence-tag` | Texto + cor combinados (não depende só de cor). | Regra global de pendência (`css/styles.css:6292-6308`) pinta **todo o texto da linha** (`.tag`, título e valor) em vermelho `--danger` (`#f07178`), equiparando visualmente um item ainda não medido (*Pendente*) a um erro grave/destrutivo. |
| **Tabelas de Dados** | `.table-wrap > table` (`min-width: 600px`) | Scroll horizontal contido em `.table-wrap`. | `#review-measures-table` possui **10 colunas**; mesmo no Desktop (`1440px`), como `body` trava em `720px`, a tabela sofre truncamento/aperto desnecessário. Sem cabeçalho fixo (`sticky th`) nem coluna fixa à esquerda no mobile. |
| **Barras de Ação Fixas** | `#scope-sticky-footer` (Escopo), `#pro-action-bar` (Guia Pro menu), `#field-action-bar` (Guia form) | Zona inferior de fácil alcance do polegar no celular. | Em `#scope-sticky-footer`, `#btn-start` tem `position: fixed; bottom: calc(44px + 0.7rem)` flutuando sobre o próprio container fixo; em Desktop, uma barra de 720px presa ao fundo da janela fica distante do formulário superior. |
