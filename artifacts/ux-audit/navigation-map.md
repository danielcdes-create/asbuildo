# Mapa da Arquitetura de Informação e Navegação Atual — Asbuildo (`v1.2.0`)

> **Escopo deste artefato:** Mapeamento real e verificado em execução da arquitetura de informação, sistema de roteamento, hierarquia de dados, fluxos condicionais por perfil/escopo, portas de autenticação/consentimento e superfícies órfãs do aplicativo **Asbuildo**.

---

## 1. Diagnóstico do Sistema de Roteamento (SPA sem URL Router)

O Asbuildo é uma **Single-Page Application (SPA) Vanilla JS ESM** servida a partir de um único documento estático (`index.html`, 3.951 linhas) orquestrado por `js/app.js` e `js/app/shell/domShell.js`.

### Características estruturais críticas:
1. **Rota HTTP única (`/`):** Não há roteador baseado em History API (`pushState` / `popstate`), query string ou hash (`#/...`). Todas as 5 macro-vistas, 4 sub-abas de revisão, 3 sub-modos de coleta e 9 diálogos/editores compartilham a URL única `http://localhost:5173/`.
2. **Controle de vista por estado em memória + `localStorage`:** A função `setStageVisibility()` (`js/app/shell/domShell.js:543-617`) projeta a vista ativa em `document.body.dataset.view` combinando flags efêmeras (`settingsPanelOpen`, `homeOpen`) com o estágio persistido na sessão (`session.stage`):
   - `settingsPanelOpen === true` $\rightarrow$ `data-view="settings"` (`#panel-settings`)
   - `homeOpen === true` $\rightarrow$ `data-view="home"` (`#panel-home`)
   - Caso contrário $\rightarrow$ fluxo do levantamento ativo (`#app-stage-tabs` visível):
     - `session.stage === 'intake'` $\rightarrow$ `data-view="intake"` (`#panel-intake`)
     - `session.stage === 'guided_measure'` $\rightarrow$ `data-view="guided_measure"` (`#panel-guide`)
     - `session.stage === 'review'` $\rightarrow$ `data-view="review"` (`#panel-review`)
3. **Ausência de integração com o botão Voltar nativo:** No Android (WebAPK/Chrome) e no Desktop, acionar `Voltar` do navegador/sistema operacional **não** fecha `#panel-home`, `#panel-settings`, subvistas de formulário (`guideListSubview === 'form'`) nem retorna de `3 · Revisar` para `2 · Medir` — sai imediatamente do aplicativo ou retorna à página anterior do navegador.

---

## 2. Hierarquia de Domínio vs. Hierarquia de Navegação

### 2.1 Modelo Mental de Dados (Schema v10)
```mermaid
flowchart TD
  LIB["Biblioteca Local (asbuildo_library)<br/>+ Sync Opcional (/api/sync/*)"]
  WORK["Obra (projectId / workId)<br/>Ex.: Residencial Aurora - Apt 802"]
  LOOSE["Grupo 'Avulsos'<br/>(Locais sem Obra associada)"]
  LOC_ROOM["Local · Cômodo Isolado<br/>(locationKind = 'room')"]
  LOC_WORK["Local · Coleta Geral do Imóvel<br/>(locationKind = 'work')"]
  P_WHOLE["Projeto 'whole'<br/>Levantamento completo (1 por local)<br/>IDs físicos compartilhados + proSequence"]
  P_WALL["Projeto 'wall'<br/>Parede ou trecho (0..N)<br/>IDs target_projId::*"]
  P_NICHE["Projeto 'niche'<br/>Nicho p/ guarda-roupa (0..N)<br/>IDs target_projId::*"]
  P_SINK["Projeto 'sink'<br/>Armário sob a pia (0..N)<br/>IDs target_projId::*"]
  P_CURTAIN["Projeto 'curtain' / 'blind'<br/>Cortina ou Persiana (0..N)<br/>IDs target_projId::*"]

  LIB --> WORK
  LIB --> LOOSE
  WORK --> LOC_ROOM
  WORK --> LOC_WORK
  LOOSE --> LOC_ROOM
  LOC_ROOM --> P_WHOLE
  LOC_ROOM --> P_WALL
  LOC_ROOM --> P_NICHE
  LOC_ROOM --> P_SINK
  LOC_ROOM --> P_CURTAIN
```

### 2.2 Topologia Completa de Vistas, Subvistas, Abas e Modais
```mermaid
flowchart LR
  subgraph CHROME["Topbar Fixa (#app-topbar)"]
    BRAND["Logo Asbuildo v1.2.0<br/>(#btn-open-home)"]
    CTX["Breadcrumb Contexto<br/>Obra › Cômodo › Projeto ▾<br/>(#btn-open-home-context)"]
    TABS["Tablist Etapas (#app-stage-tabs)<br/>1·Escopo | 2·Medir | 3·Revisar"]
    ACT["Ações Globais<br/>⚙ Ajustes | ? Ajuda"]
  end

  subgraph MAIN["Landmark Principal (<main id='app-main'>)"]
    HOME["0 · HOME (#panel-home)<br/>• Lista Obras › Cômodos › Projetos<br/>• Menu ⋯ por card<br/>• Sync (Atlas / LAN)"]
    INTAKE["1 · ESCOPO (#panel-intake)<br/>• Responsável / Obra / Abrangência<br/>• Nome do local + Fotos amplas (1..5)<br/>• Painel Projetos deste local<br/>• Ajustar depois (Doc, Roteiro, IA, Módulos)"]
    GUIDE["2 · MEDIR (#panel-guide)<br/>• Subvista MENU (varia por kind)<br/>• Subvista FORM (#guide-step-view)<br/>• Barras fixas (#pro-action-bar / #field-action-bar)"]
    REVIEW["3 · REVISAR (#panel-review)<br/>• Aba 1: Conferência<br/>• Aba 2: Desenhos<br/>• Aba 3: Medidas<br/>• Aba 4: Exportar"]
    SETTINGS["⚙ AJUSTES (#panel-settings)<br/>• Padrões SI/ABNT + Marcenaria<br/>• Central de Privacidade<br/>• Campo/Tela (Experiente, WakeLock, Sol)<br/>• Dados/Backup + Recuperação (Diff)<br/>• Glossário"]
  end

  subgraph MODALS["Camada de Diálogos & Editores Full-Screen"]
    D_ONB["#onboarding-dialog<br/>(4 preferências 1ª execução)"]
    D_PROJ["#new-project-dialog<br/>(Nova obra)"]
    D_ENV["#new-env-dialog<br/>(Novo cômodo + 1º projeto)"]
    D_HELP["#help-drawer<br/>(Manual pesquisável)"]
    D_LB["#photo-lightbox<br/>(Zoom + Vínculo de ponto)"]
    D_MGMT["dialog.photo-management-dialog<br/>(Exclusão / Substituição assistida)"]
    D_OVL["dialog.photo-overlay-editor<br/>(Vetores, Recorte, Homografia 2/4 cantos)"]
    D_MPE["dialog.measurement-photo-editor<br/>(Foto Cotada A–B vinculada a mm)"]
  end

  BRAND --> HOME
  CTX --> HOME
  TABS --> INTAKE
  TABS --> GUIDE
  TABS --> REVIEW
  ACT --> SETTINGS
  ACT --> D_HELP
  HOME --> D_PROJ
  D_PROJ --> D_ENV
  HOME --> D_ENV
  INTAKE --> D_LB
  D_LB --> D_OVL
  INTAKE --> D_MGMT
  GUIDE --> D_MPE
  D_MPE --> D_OVL
```

---

## 3. Enumeração Exaustiva de Telas, Subvistas, Menus e Estados Condicionais

### 3.1 Telas Principais (`main > section`)

| Vista (`data-view`) | Seletor DOM | Gatilho de Entrada | Gatilho de Saída | Sub-estruturas Internas |
| :--- | :--- | :--- | :--- | :--- |
| **`home`** | `#panel-home` | `#btn-open-home` (logo), `#btn-open-home-context` (breadcrumb) | `#btn-home-back`, `.library-open`, `.library-open-survey`, criar cômodo | Empty state ilustrado; grupos por Obra + `Avulsos`; sub-lista `Projetos de coleta` por card (`Abrir`, `Concluir`/`Reabrir`, `Arquivar`/`Restaurar`, `+ Novo projeto`); menu `⋯` (`Renomear`, `Mover para obra`, `Excluir`); `#sync-lan-panel` + `<details class="sync-manual-details">`. |
| **`intake`** | `#panel-intake` | Boot padrão, `#badge-intake`, `#btn-back-intake`, abrir cômodo novo | `#btn-start` (*Continuar a medir* / *Iniciar levantamento completo*), `#badge-guide`, `#badge-review` | Faixa *Obrigatório para medir* (Responsável, Obra, Abrangência `room`/`work`, Estratégia p/ `work`, Nome do local, `#survey-project-panel`, Fotos amplas 1–5); Rodapé fixo `#scope-sticky-footer`; Disclosure oculto `#intake-adjust-later` (Notas, `#survey-document-panel`, `#whole-room-scope` com `#cfg-profile`, `#custom-profile-options`, `#ai-scope-panel`, `#scope-advanced`, `#survey-sketch`, `#surveyor`, `#standards-chip`). |
| **`guided_measure`** | `#panel-guide` | `#btn-start`, `#badge-guide`, `#btn-back-guide`, deep-links da Revisão | `#badge-review`, `#btn-to-review`, `#badge-intake`, `#btn-back-intake` | Bifurca por `activeSurveyProject(session).kind` × `store.guideListSubview` (`'menu'` vs `'form'`). Ver Matriz §3.2 abaixo. |
| **`review`** | `#panel-review` | `#badge-review`, `#btn-to-review`, `[data-pro-review]`, `[data-focused-wall-review]` | `#badge-guide`, `#btn-back-guide`, `#badge-intake`, `#btn-new`, deep-links `.checklist-go` | Tablist horizontal `#review-group-nav` com **4 abas**: `Conferência` (`check`), `Desenhos` (`drawings`), `Medidas` (`measures`), `Exportar` (`export`) + rodapé `#btn-back-guide` / `#btn-new`. |
| **`settings`** | `#panel-settings` | `#btn-open-settings` (`⚙` topbar), `#btn-open-settings-from-chip` | `#btn-settings-back` (grava form automaticamente ao sair) | 6 seções empilhadas: Padrões SI/ABNT, Marcenaria, `#privacy-center`, `#settings-field-ux`, `#settings-data-backup`, `#recovery-center` (c/ diff de revisita), `#settings-glossary`. |

---

### 3.2 Bifurcação Condicional em `2 · Medir` (`js/app/shell/guideHandlers.js:438-680`)

> **Descoberta arquitetural importante:** Embora a documentação (`README.md`, `docs/DOCUMENTACAO.md`) ainda descreva uma escolha manual do usuário entre os modos **"Medir" (`list`)** e **"Profissional" (`pro`)**, no código em execução (`scopeControls.js:147-170`, `domShell.js:1346`, `guideHandlers.js:453-464`) o seletor de modo foi desativado (`isPro = true` fixo). Na prática, a interface de coleta muda **implicitamente conforme o `kind` do projeto ativo**:

| Tipo do Projeto Ativo (`kind`) | `guideListSubview === 'menu'` (Hub de Coleta) | `guideListSubview === 'form'` (Formulário de Etapa) | Barra Inferior Fixa |
| :--- | :--- | :--- | :--- |
| **`room`** (*Levantamento completo*) | Renderiza simultaneamente: `#free-guide-prerequisites` + `#pro-guide-view` (coach, planta 2D ao vivo, superfícies compartilhadas, resumo, seletor de parede, timeline de paredes/aberturas/pia, handoff) + `#pro-other-measures-heading` + `#free-guide-list` (itens fora do percurso + `+ Adicionar elemento`). Quando `proPendingAction != null`, substitui `#pro-guide-view` pelos pickers (`openingType`, `hostWall`, `turn`) e esconde listas laterais via `.pro-wall-context`. | `#guide-step-view` (título, ilustração SVG, didática `i`, `Int/Ext`, `r1/r2/r3`, voz/laser/limpar, D9 remoto, preview ao vivo, instrumento, cota de projeto, notas, `N/A` / `Refazer` / `NÃO MEDIDO`, anexos de foto). Chevrons `‹` / `›` ocultos; exibe `◀ Voltar à Parede N` / `◀ Voltar à sequência` + `Avançar à sequência ▶`. | Menu: `#pro-action-bar` (`+ Parede`, `+ Abertura`, `Fechar perímetro`, `Ambiente aberto`)<br/>Form: `#field-action-bar` (`Confirmar e avançar`) |
| **`wall`** (*Parede ou trecho*) | Renderiza apenas `focusedProWallView` dentro de `#pro-guide-view`: progresso do projeto, botão `Continuar coleta`, vista frontal SVG do trecho e 4 `<details>` de categorias (`Dimensões`, `Condições/apoios`, `Portas/janelas/obstáculos`, `Grade/profundidade`). | `#guide-step-view` para `target_<projId>::*`. Chevrons `‹` / `›` ocultos; exibe `◀ Voltar à parede avulsa` + `Avançar na lista ▶`. | Menu: *nenhuma barra fixa*<br/>Form: `#field-action-bar` (`Confirmar e avançar`) |
| **`niche` \| `sink` \| `curtain` \| `blind`** | Renderiza apenas `freeGuideView`: `#free-guide-prerequisites` + `#free-guide-list` agrupado por seção (`Vão e entorno`, `Recomendável`, `Itens dispensados`). | `#guide-step-view` para `target_<projId>::*`. Chevrons `‹` e `›` **visíveis** na barra fixa; exibe `◀ Voltar à lista`. | Menu: *nenhuma barra fixa*<br/>Form: `#field-action-bar` (`‹`, `Confirmar e avançar`, `›`) |

---

### 3.3 Portas de Validação (Gates), Autenticação, Consentimento e Perfis

| Mecanismo | Onde atua | Regra / Comportamento Real |
| :--- | :--- | :--- |
| **Gate de Entrada na Coleta** | `#panel-intake` $\rightarrow$ `#panel-guide` / `#panel-review` | `canContinueSurvey(session)`: exige identidade do local (`roomName` não vazio, ou `basicDescription` em sessões legadas) **E** $\ge 1$ foto ampla em `widePhotos[]`. Sem isso, exibe `#intake-error` e permanece em `1 · Escopo` (inclusive ao clicar na aba `3 · Revisar`, onde `reviewTabTargetFromStage('intake')` redireciona para o gate). |
| **Guarda de Saída de Medida (`prepareLeaveMeasure`)** | Qualquer navegação saindo de `#guide-step-view` | 3 leituras preenchidas e válidas não salvas $\rightarrow$ **autosave** transparente. Trio parcial alterado (1 ou 2 leituras) ou `custom_1..10` sem rótulo $\rightarrow$ **bloqueia** a saída (inclusive Home, Ajustes e abas) e exibe alerta em `#measure-msg`. |
| **Sessão Local IA (`asbuildo_ai_session`)** | `GET /` ou `GET /api/session` $\rightarrow$ `/api/ai/*` | Cookie `HttpOnly; SameSite=Strict; Max-Age=28800` emitido automaticamente para conexões loopback (ou LAN quando `ASBUILDO_ALLOW_LAN=1`). Renovado silenciosamente por `privacyAiController` se expirar (`401`). |
| **Autenticação Sync (`/api/sync/*`)** | `#sync-lan-panel` (Home) e auto-sync em background | Aceita 3 credenciais (`resolveSyncAuthorization`): (1) Token `Bearer` / `X-Asbuildo-Sync-Token` $\ge 16$ caracteres salvo em `localStorage`; (2) Header verificado `Tailscale-User-Login` via `tailscale serve` local; (3) Cookie de sessão em `lanMode`. |
| **Consentimentos de Privacidade (LGPD / Cloud)** | `#ai-scope-panel`, `#btn-voice-reading`, `#privacy-center` | • **Fotos IA (xAI):** `confirm()` explícito antes do 1º envio (`asbuildo_ai_photo_consent_v1`); revogável em Ajustes.<br/>• **Voz (Web Speech):** `confirm()` antes de enviar áudio à nuvem do navegador (`asbuildo_voice_cloud_consent_v1`); revogável em Ajustes.<br/>• **Limpeza Total:** exige digitar literalmente `ASBUILDO` em `prompt()`. |
| **Adaptação por Perfil de Experiência / Ambiente** | Global (`document.body`) | • **Modo Experiente (`body.expert-mode`):** sugerido por banner a partir do 3º ambiente salvo; oculta `#btn-step-understand` e `#step-didactic-extra`.<br/>• **Modo Sol (`body.sun-mode`):** tema claro de alto contraste (`#fff`/`#0a0a0a`), fonte base `1.15rem` e paleta solar nos SVGs.<br/>• **Idioma (`pt-BR` / `en-US`):** altera textos de sistema e formato decimal sem traduzir dados do usuário. |

---

## 4. Superfícies Órfãs, Legadas ou Condicionadas a Hardware Identificadas

Em conformidade com a diretriz *"Não considere que uma rota está funcional apenas porque existe no código: valide sua acessibilidade no aplicativo em execução"*, foram identificadas **6 superfícies inacessíveis ou desativadas**:

1. **`#photo-annotator` (`index.html:305-382` + `js/ui/photoAnnotator.js:24`):** Modal HTML de marcação raster (`↗ Seta`, `◯ Circulo`, `T Texto`, `#photo-annotator-canvas`) permanece no DOM, mas `wirePhotoAnnotator()` é uma função vazia (`{}`). Foi aposentado no schema 8 em favor de `dialog.photo-overlay-editor` (vetorial não-destrutivo) e `dialog.measurement-photo-editor`.
2. **`#scope-strategy-focus` (`index.html:654-692` + `js/app/shell/scopeFunnelUi.js:79`):** Botões `Parede ou trecho`, `Perímetro completo (360°)` e `Nicho para guarda-roupa` dentro da seção Estratégia do Escopo são ocultados permanentemente (`setHidden(focus, true)`) porque a escolha de tipo migrou para `#survey-project-create`.
3. **`#guide-mode-toggle-wrap` e `#guide-mode-badge` (`index.html:1331,1351` + `js/app/shell/guideHandlers.js:453-464` + `css/styles.css:2711-2742, 4025-4164`):** Containers e ~170 linhas de CSS dos seletores de modo *Guiado / Lista / Profissional* permanecem carregados, mas são forçados ocultos em toda renderização.
4. **`#btn-add-step-photo` e `#btn-save-measure` (`index.html:1821-1829, 2038-2045`):** Mantidos como aliases ocultos (`sr-only-action` / `hidden`, `aria-hidden="true"`) por compatibilidade com fluxos/atalhos antigos; a ação primária real vive em `#btn-field-confirm` e `#btn-step-photo-camera`/`#btn-step-photo-gallery`.
5. **Pareamento BLE físico Mileseey D9 Pro (`#btn-laser-reading` / `navigator.bluetooth.requestDevice`):** Exige contexto seguro (`localhost` ou HTTPS Tailscale), suporte Web Bluetooth e hardware físico Tuya BLE (`0xA201` / `0x1910`) + chaves em `localStorage` ou `tools/tuya-recon/.env`.
6. **Reconhecimento de Voz (`#btn-voice-reading`):** Automaticamente oculto quando `window.SpeechRecognition` / `webkitSpeechRecognition` não está disponível no navegador.
