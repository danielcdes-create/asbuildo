# Relatório Consolidado — Auditoria Integral de UX/UI e Arquitetura de Navegação (`Asbuildo v1.2.0`)

> **Papel da auditoria:** Principal Product Designer · UX Architect · Senior Frontend Engineer  
> **Escopo auditado:** Aplicativo completo **Asbuildo** (`v1.2.0`), repositório local e instância isolada em execução real via Playwright (`1440×900` Desktop e `390×844` Mobile).  
> **Restrições cumpridas:** Nenhuma alteração realizada em código de produto, estilização, backend, contratos de API, regras de negócio ou dados de produção (`git status` limpo em todos os arquivos rastreados).

---

## Índice de Artefatos Gerados (`artifacts/ux-audit/`)

- **Relatório consolidado (este documento):** [UX_AUDIT_REPORT.md](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/UX_AUDIT_REPORT.md)
- **Catálogo visual navegável (interativo):** [visual-catalog.html](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/visual-catalog.html)
- **Inventário tabular e telemetria por tela:** [screen-inventory.csv](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screen-inventory.csv) · [raw-telemetry.json](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/raw-telemetry.json)
- **Mapa hierárquico de navegação e fluxos:** [navigation-map.md](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/navigation-map.md)
- **Inventário completo do Design System:** [design-system-inventory.md](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/design-system-inventory.md)
- **Protótipo interativo da proposta de redesenho (Fase 5):** [redesign-prototype.html](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/redesign-prototype.html)
- **Diretório de capturas organizadas por módulo e viewport (86 PNGs):** [screenshots/](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots)

---

## 1. Resumo Executivo

O **Asbuildo** é uma Progressive Web App (PWA) *offline-first* de alta especialização técnica voltada ao levantamento métrico *as-built* para marcenaria sob medida, marmoraria, serralheria, cortinas/persianas e arquitetura de interiores. Sob o capô, o produto demonstra **excelente rigor de domínio e engenharia de confiabilidade**: cálculos explícitos separando geometria *as-built* e envelope *seguro de fabricação*, fechamento poligonal de perímetro com cálculo vetorial de desvio, coleta tripla com detecção automática de *spread* fora da tolerância, persistência transacional local com snapshots automáticos de recuperação, sincronização opcional com MongoDB Atlas e suporte a trena laser Bluetooth (Mileseey D9 Pro).

Entretanto, do ponto de vista de **Arquitetura de Informação, Navegação e Design de Interação**, o aplicativo sofre de **acúmulo orgânico em superfície única**. Toda a aplicação é servida em um único documento HTML estático ([index.html](file:///c:/Users/danie/asbuildo/index.html) com **3.951 linhas**) estilizado por uma folha global monolítica ([styles.css](file:///c:/Users/danie/asbuildo/css/styles.css) com **6.909 linhas**) e controlado por mutação direta de atributos DOM sem roteamento de URL nem integração com a History API.

### Principais conclusões executivas

1. **Ausência total de URLs e perda do botão Voltar no celular:** Todas as 5 vistas principais, 4 sub-abas de revisão, 4 modos internos de coleta e 9 modais/drawers compartilham a URL única `/`. Em smartphones Android/iOS (dispositivo primário em obra), o gesto/botão físico **Voltar** fecha o aplicativo em vez de sair de um formulário de medida, editor de foto ou tela de Ajustes.
2. **Confinamento de Desktop em túnel de `720px` e rolagem extrema:** A regra global `body { max-width: 720px }` desperdiça **52% da largura útil** em monitores `1440×900`, comprimindo tabelas técnicas de 10 colunas até gerar rolagem horizontal no Desktop e esticando telas críticas até **7.476 px (`8,3×` dobras)** na Coleta Profissional e **15.590 px (`17,3×` dobras)** na Revisão de Medidas.
3. **Regressão severa de contraste no Modo Sol (`1,00:1` — texto invisível):** Criado especificamente para leitura sob sol direto em obra, o `Modo Sol` possui uma regra global `body.sun-mode button { color: #ffffff }` ([styles.css](file:///c:/Users/danie/asbuildo/css/styles.css#L1876-L1879)) que pinta texto branco sobre fundo branco/cinza-claro em abas inativas da topbar, ações de parede (`Editar comprimento`, `Editar canto`, `Desfazer`) e botões de banner, tornando os rótulos **invisíveis**.
4. **Fadiga de alarme cromático e sobrecarga cognitiva:** Itens ainda não medidos (`Pendente`, `Recomendável`, `Confirmar`) são renderizados integralmente em vermelho semântico de erro (`--danger: #f07178`), inundando listas novas com dezenas de alertas vermelhos antes mesmo da primeira leitura. Em paralelo, a tela de Escopo expandida exibe simultaneamente **171 controles interativos** e **64 botões circulares `i`** de ajuda.
5. **Armadilhas de navegação e código/DOM legado coexistente:** Clicar na aba `3 · Revisar` a partir de `1 · Escopo` redireciona silenciosamente o usuário para `2 · Medir` mesmo quando o ambiente já possui medidas confirmadas; sair de um detalhe de parede no Modo Profissional exige múltiplos retornos encadeados; e 3 paradigmas distintos de modal coexistem (incluindo `window.prompt()` e `window.confirm()` nativos bloqueantes), ao lado de blocos DOM aposentados ainda embarcados no HTML.

### Indicadores globais da auditoria

| Métrica Auditada | Valor Obtido |
| :--- | :--- |
| **Telas / estados únicos exercitados em runtime** | **39 fluxos/estados** |
| **Capturas automatizadas da aplicação real (`1440×900` + `390×844`)** | **78 screenshots** (`100%` das superfícies acessíveis via navegador) |
| **Superfícies inacessíveis / aposentadas / hardware documentadas** | **6 superfícies** (`3` DOMs aposentados, `1` guarda `file://`, `2` APIs de hardware físico) |
| **Capturas do protótipo de redesenho (Fase 5)** | **8 screenshots** (`4` arquétipos × `2` viewports, zero overflow) |
| **Erros fatais de runtime JavaScript (`pageerror`)** | **0** em Desktop e Mobile |
| **Erros de console observados em navegação real** | **16 por sessão** (`HTTP 401 Unauthorized` disparados em background pelo Sync antes de autenticação) |
| **Largura horizontal desperdiçada em Desktop (`1440×900`)** | **52%** em todas as vistas principais (`688 px` úteis de `1440 px`) |
| **Maior extensão vertical registrada** | **15.590 px** Desktop (`17,3×`) / **16.260 px** Mobile (`19,3×`) em `3 · Revisar > Medidas` |

---

## 2. Inventário e Cobertura das Telas (Fases 1, 2 e 3)

### 2.1 Arquitetura Frontend Identificada

- **Framework & Linguagem:** Vanilla JavaScript (`ES Modules` nativos, sem React/Vue/Angular e sem bundler em desenvolvimento), HTML5 estático único ([index.html](file:///c:/Users/danie/asbuildo/index.html)) e CSS3 customizado único ([styles.css](file:///c:/Users/danie/asbuildo/css/styles.css)) com verificação estática TypeScript (`checkJs` via `tsc --noEmit`).
- **Gerenciamento de Estado:** Store reativo próprio em memória ([store.js](file:///c:/Users/danie/asbuildo/js/app/store.js)) persistido em `localStorage` (sessão ativa, biblioteca de ambientes, preferências) e `IndexedDB` (blobs de fotos originais, croquis IA, miniaturas e snapshots de recuperação).
- **Sistema de Roteamento:** **Inexistente na camada de URL.** A navegação opera exclusivamente mutando `state.ui.view` (`'home' | 'intake' | 'guided_measure' | 'review' | 'settings'`), refletido em `document.body.dataset.view` por `syncChromeView()` em [domShell.js](file:///c:/Users/danie/asbuildo/js/app/shell/domShell.js#L543-L617). Não há chamadas a `history.pushState`, `replaceState` ou listener de `popstate`/`hashchange`.
- **Perfis, Modos e Condicionais de Estado:**
  - **Não há login bloqueante nem RBAC multi-papel:** o app abre direto em operação local. Existem credenciais opcionais por token (`Bearer` em `sessionStorage` para Sync Atlas) e chaves administrativas apenas quando expostas no servidor.
  - **Diferenciação estrutural por `SurveyProject.kind`** ([surveyProjects.js](file:///c:/Users/danie/asbuildo/js/domain/surveyProjects.js)): `room` (*Levantamento completo* → Percurso Profissional + Lista complementar), `wall` (*Parede ou trecho* → `focusedProWallView`), e `niche | sink | curtain | blind` (*Alvos específicos* → `freeGuideView` filtrado + `body.focused-project-mode`).
  - **Modos transversais de UI:** `Modo Experiente` (`ui.expertMode`, oculta blocos didáticos após ≥ 3 ambientes), `Modo Sol` (`body.sun-mode`, alto contraste + fonte `1.15rem`), e idioma (`pt-BR` / `en-US` via `i18n.js`).

### 2.2 Cobertura Obtida na Captura Automatizada (Playwright)

A suíte automatizada ([capture-ux-audit.mjs](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/capture-ux-audit.mjs)) subiu uma instância efêmera e isolada do `dev-server.mjs` (diretório temporário fora de `.asbuildo-data`, sem tocar em dados reais ou MongoDB de produção), percorrendo fluxos ponta a ponta reais com dados sintéticos nas duas viewports exigidas (**Desktop `1440×900`** e **Mobile `390×844`**).

| Módulo Auditado | Telas / Estados Únicos | Capturas (`1440×900` + `390×844`) | Status de Cobertura | Destaques Validados em Execução Real |
| :--- | :---: | :---: | :---: | :--- |
| `00-onboarding-banners` | 3 (`S01`–`S03`) | **6** | `100% CAPTURED` | First-run banner, modal de 4 preferências rápidas, banners Offline + sugestão Modo Experiente |
| `01-home-library` | 6 (`S04`–`S09`) | **12** | `100% CAPTURED` | Empty state, validação de Nova Obra, Novo Cômodo c/ tipo de projeto, hierarquia Obra→Cômodo→Projeto, menu `⋯`, Sync autenticado |
| `02-intake-scope` | 7 (`S10`–`S16`) | **14** | `100% CAPTURED` | Gate de foto obrigatória, Imóvel inteiro/estratégia, Escopo completo, Parede focada (10 campos), Cortina/forro, Ajustar depois + croqui SVG, diff IA |
| `03-guide-measure` | 10 (`S17`–`S26`) | **20** | `100% CAPTURED` | Percurso Pro vazio, pickers de abertura e giro, 4 paredes fechadas + pia + rebaixo, Parede focada, Cortina focada, etapa de nota/datum, medida OK + D9 Pro, divergência (*Spread*) e `NÃO MEDIDO` c/ foto |
| `04-review-export` | 4 (`S27`–`S30`) | **8** | `100% CAPTURED` | Abas `Conferência`, `Desenhos` (planta + elevações + intervenção), `Medidas` (tabela 10 col. + pia + inclinação) e `Exportar` (menu sessão + PDF/assinatura + CAD/DXF/CSV) |
| `05-media-editors` | 4 (`S31`–`S34`) | **8** | `100% CAPTURED` | Lightbox de foto ampla, diálogo protetor de exclusão original/Imagine, Editor Vetorial de Campo (calibração) e Editor de Foto Cotada A–B |
| `06-settings-help` | 5 (`S35`–`S39`) | **10** | `100% CAPTURED` | Ajustes SI/ABNT + Privacidade, Central de Recuperação + diff Modo Revisita + Glossário, `Modo Sol`, locale `en-US` e Drawer de Ajuda (`?`) com busca |
| **Subtotal Aplicativo Real** | **39** | **78** | **92,9% do inventário total (100% do acessível via web)** | Inventário completo em [screen-inventory.csv](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screen-inventory.csv) e [visual-catalog.html](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/visual-catalog.html) |

> **Nota sobre estados de carregamento e persistência:** Como o Asbuildo hidrata seu estado sincronamente a partir de `localStorage` e carrega blobs locais de `IndexedDB`, não existem *skeleton screens* ou telas globais de loading na abertura das rotas. Os estados transitórios observados e auditados são: (a) indicador contínuo de salvamento na topbar (`✓ salvo` / salvando), (b) estados ocupados assíncronos de rede/IA (`#ai-scope-busy` durante análise de fotos/croquis e botão de conferência `Sync Atlas`), e (c) banner de conectividade `#offline-banner` (`S03`).

### 2.3 Superfícies Inacessíveis e Obstáculos Documentados (Sem Evidência Inventada)

Conforme a restrição de rigor probatório, **6 superfícies** presentes no código não geraram screenshot artificial e foram formalmente classificadas em [screen-inventory.csv](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screen-inventory.csv#L80-L85):

1. **`INA01` — `#photo-annotator` (`INACCESSIBLE_RETIRED_DOM`):** Presente em [index.html](file:///c:/Users/danie/asbuildo/index.html#L305-L382) (78 linhas de HTML), mas `wirePhotoAnnotator()` em [photoAnnotator.js](file:///c:/Users/danie/asbuildo/js/ui/photoAnnotator.js#L24-L26) é um *no-op* vazio `{}` desde a migração para o `photoOverlayEditor` vetorial.
2. **`INA02` — `#scope-strategy-focus` (`INACCESSIBLE_RETIRED_DOM`):** Grupo de chips *"Foco deste cômodo"* (`Parede/móvel`, `Perímetro`, `Nicho`) permanece em [index.html](file:///c:/Users/danie/asbuildo/index.html#L654-L692), mas `syncScopeFunnelVisibility()` em [scopeFunnelUi.js](file:///c:/Users/danie/asbuildo/js/app/shell/scopeFunnelUi.js#L79) executa `setHidden(focus, true)` incondicionalmente.
3. **`INA03` — `#guide-mode-toggle-wrap` / `#guide-mode-badge` (`INACCESSIBLE_RETIRED_DOM`):** Containers de alternância *Medir vs Profissional* em [index.html](file:///c:/Users/danie/asbuildo/index.html#L1331-L1352) + ~170 linhas em `styles.css` permanecem no bundle, porém ocultados permanentemente porque `isPro = true` foi fixado em [scopeControls.js](file:///c:/Users/danie/asbuildo/js/app/shell/scopeControls.js#L168-L170) e [guideHandlers.js](file:///c:/Users/danie/asbuildo/js/app/shell/guideHandlers.js#L453-L454).
4. **`INA04` — `#file-protocol-banner` (`INACCESSIBLE_PROTOCOL_GUARD`):** Renderizado apenas quando `window.location.protocol === 'file:'` (abertura direta sem servidor HTTP, onde Service Worker e ES Modules falham).
5. **`INA05` — Seletor nativo Web Bluetooth + pareamento GATT D9 Pro (`INACCESSIBLE_HARDWARE_REQUIRED`):** O painel de software D9 Pro foi capturado (`S24`), mas o diálogo nativo `navigator.bluetooth.requestDevice` e notificações GATT `0xA201`/`0x1910` exigem trena física Mileseey D9 Pro ao alcance de rádio BLE.
6. **`INA06` — Ditado por voz ativo (`#btn-voice-reading`, `INACCESSIBLE_BROWSER_CAPABILITY`):** O botão é ocultado automaticamente em Chromium headless por ausência da API `SpeechRecognition` / microfone físico.

### 2.4 Telemetria de Console e Rede

- **`pageerror` (exceções não tratadas):** `0` tanto em Desktop quanto em Mobile durante toda a jornada de 39 estados.
- **`networkFailures` (falhas de socket/rede):** `0`.
- **Problema relevante de console/requisição detectado (`16` ocorrências por viewport):** Assim que o servidor possui `ASBUILDO_SYNC_TOKEN` configurado, o cliente dispara chamadas automáticas para `/api/sync/...` durante transições iniciais (`S04`, `S07`, `S10`, `S12`, `S16`) **mesmo quando o usuário ainda não inseriu nenhum token de Sync no aparelho**, gerando `Failed to load resource: the server responded with a status of 401 (Unauthorized)` repetidamente no console.

---

## 3. Principais Problemas Encontrados — Diagnóstico Crítico de UX/UI (Fase 4)

A avaliação abaixo analisa o Asbuildo como um **produto integrado de trabalho em campo e escritório**, organizada nos 5 eixos solicitados. Cada achado explicita a evidência observada, o impacto real, a distinção rigorosa entre **Evidência** (comprovada em código/execução) e **Hipótese** (inferência histórica/comportamental), a severidade (`1` = cosmético a `5` = crítico/bloqueante) e a recomendação técnica.

---

### Eixo 3.1 — Arquitetura da Informação

#### `F-01` · Deriva conceitual entre `Obra > Cômodo > Projeto de coleta` vs `Extensão` vs `Perfil` vs `Módulos` (Severidade: **4/5**)
- **Evidência observada e tela afetada:** Em `1 · Escopo` ([intake__03-populated-room-and-projects__desktop.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/02-intake-scope/intake__03-populated-room-and-projects__desktop.png) e [intake__06-adjust-later-document-and-modules__desktop.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/02-intake-scope/intake__06-adjust-later-document-and-modules__desktop.png)), o usuário precisa compreender quatro taxonomias sobrepostas para configurar um único levantamento: (1) `Obra` (`Avulso` / obra nomeada), (2) `Extensão` (`Cômodo único` vs `Imóvel inteiro` + `Estratégia`), (3) `Projetos deste local` (`Levantamento completo`, `Parede`, `Cortina`, `Pia`, `Nicho`, `Persiana`) e, dentro de *Ajustar depois*, (4) `Perfil do ambiente` (`kitchen`, `bathroom`, `essential`...) + `Módulos de medição` manuais. Além disso, a documentação ([DOCUMENTACAO.md](file:///c:/Users/danie/asbuildo/docs/DOCUMENTACAO.md)) ainda instrui o usuário sobre uma escolha entre modos *Medir* e *Profissional* que não existe mais na interface.
- **Impacto na experiência:** Sobrecarga decisória logo antes de iniciar a coleta em campo. Usuários que escolhem `Cozinha` como chip de nome do cômodo (`#scope-room-chips`) não ativam automaticamente o perfil `Cozinha` em *Planejar o levantamento*, gerando expectativa frustrada sobre quais etapas aparecerão.
- **Causa provável:**
  - **Evidência:** O modelo mais recente `SurveyProject` ([surveyProjects.js](file:///c:/Users/danie/asbuildo/js/domain/surveyProjects.js)) foi introduzido sobre o funil anterior de `roomProfile` + `selectedModules` + `surveyExtent` ([scopeFunnelUi.js](file:///c:/Users/danie/asbuildo/js/app/shell/scopeFunnelUi.js)), mantendo ambas as camadas visíveis no mesmo formulário e deixando blocos aposentados (`#scope-strategy-focus`, `#guide-mode-toggle-wrap`) ocultos no DOM.
  - **Hipótese:** Buscou-se retrocompatibilidade total com sessões antigas sem remover os controles legados de planejamento modular da tela principal de Escopo.
- **Recomendação específica:** Unificar a entrada em dois passos claros: **(1) Onde estou?** (`Obra` + `Cômodo`, inferindo automaticamente o perfil sugerido pelo chip de nome como *Cozinha* ou *Banheiro*) e **(2) O que vou medir agora?** (`Projeto de coleta`), movendo `Extensão: Imóvel inteiro` para a tela `Obras e cômodos` (onde a fila de ambientes da obra naturalmente pertence) e removendo o DOM aposentado.

#### `F-02` · Criação silenciosa do cômodo fantasma `"Sem nome"` em `"Avulsos (sem obra)"` (Severidade: **3/5**)
- **Evidência observada e tela afetada:** Em [home__04-populated-hierarchy__desktop.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/01-home-library/home__04-populated-hierarchy__desktop.png) e [home__04-populated-hierarchy__mobile.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/01-home-library/home__04-populated-hierarchy__mobile.png), após o usuário abrir a Home na primeira execução e criar obras estruturadas (*Casa Jardim Botânico*, *Residencial Aurora*), permanece listado ao final um grupo `Avulsos (sem obra)` contendo um card órfão **`Sem nome` · `0 pontos` · `essencial (campo rápido)`**; na Central de Recuperação ([settings__02-backup-recovery-revisit-diff__desktop.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/06-settings-help/settings__02-backup-recovery-revisit-diff__desktop.png)), esse rascunho aparece com o identificador cru em inglês **`essential`**.
- **Impacto na experiência:** Polui a biblioteca de obras com rascunhos vazios que o usuário nunca criou conscientemente, gera dúvida na hora de sincronizar com o Atlas e expõe chaves internas (`essential`) no histórico de recuperação.
- **Causa provável:**
  - **Evidência:** O bootstrap inicial cria uma sessão ativa vazia em `view: 'intake'` e, ao alternar para um novo ambiente ou obra (`libraryUi.js`), arquiva automaticamente a sessão anterior na biblioteca mesmo quando ela possui `0` medidas, `0` fotos e nome vazio (`roomName === ''`).
  - **Hipótese:** A rotina protetora *"nunca perder dados ao trocar de ambiente"* foi aplicada de forma incondicional, sem checar se a sessão inicial estava completamente virgem (`isPristineSession`).
- **Recomendação específica:** Não persistir nem gerar snapshot de sessões completamente vazias (`roomName` vazio, `0` fotos, `0` medidas, `0` projetos customizados) ao trocar de ambiente; e formatar o título de fallback de snapshots com `t('home.unnamedRoom')` em vez de `session.roomProfile` (`'essential'`).

#### `F-03` · Parâmetro estrutural crítico (`Pé-direito padrão`) oculto dentro de acordeão fechado e duplicidade de cadastros em `2 · Medir` (Severidade: **4/5**)
- **Evidência observada e tela afetada:** Em `2 · Medir` no Levantamento Completo ([guide-pro__04-populated-percurso-and-sink__desktop.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/03-guide-measure/guide-pro__04-populated-percurso-and-sink__desktop.png)), a entrada de `Pé-direito padrão` (`pro_ceiling_height_default`) fica escondida dentro de `<details id="pro-room-summary">` (*Resumo do ambiente*), que inicia **fechado** por padrão ([proGuideView.js](file:///c:/Users/danie/asbuildo/js/ui/proGuideView.js#L847)). Na mesma tela, coexistem **duas listas concorrentes**: a timeline `Percurso` (Modo Profissional) no topo e, milhares de pixels abaixo, a seção `Outras medidas` (`freeGuideView`), ambas oferecendo cadastro de pilares, tomadas, bancadas e alturas.
- **Impacto na experiência:** O medidor fecha o perímetro das paredes sem perceber onde informar o pé-direito geral do cômodo (que dimensiona todas as vistas frontais e de perfil), e fica em dúvida se deve cadastrar uma tomada/pilar dentro da `Parede N` ou na grade `Outras medidas > Adicionar medidas opcionais` no rodapé.
- **Causa provável:**
  - **Evidência:** `proGuideView.js` monta o resumo colapsado para economizar espaço vertical na coluna de `720px`, enquanto `guideHandlers.js` renderiza `proGuideView` e `freeGuideView` empilhados em série quando `project.kind === 'room'`.
  - **Hipótese:** Ao unificar os antigos modos *Lista* e *Profissional* em `isPro = true` fixo, manteve-se o guia livre inteiro anexado abaixo do percurso Pro para não perder etapas gerais de ambiente.
- **Recomendação específica:** Promover `Pé-direito padrão` a um chip/card visível no cabeçalho da planta (com status claro *Pendente / Confirmado*), e renomear/filtrar a lista inferior para **`Medidas gerais do ambiente (fora das paredes)`** (ex.: diagonais de esquadro, desnível de piso, observações gerais), evitando sobreposição com elementos já hospedados nas paredes.

#### `F-04` · Formulário extenso de `"Nova intervenção"` permanentemente expandido na aba de leitura `Desenhos` (Severidade: **3/5**)
- **Evidência observada e tela afetada:** Na aba `3 · Revisar > Desenhos` ([review__02-tab-drawings-plan-elevations__desktop.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/04-review-export/review__02-tab-drawings-plan-elevations__desktop.png)), logo abaixo das elevações e dos cards de intervenções já criadas, um formulário completo de criação (`+ Nova intervenção` com 11 grupos de campos e dezenas de checkboxes repetidos) permanece **100% aberto**, acrescentando ~1.500 px à página; adicionalmente, o card criado exibe códigos internos crus: **`Envelope: face prow_1 · rebaixo pro_wall_1_ceiling_drop_depth`**.
- **Impacto na experiência:** Mistura consulta visual de pranchas técnicas com edição pesada de formulário e expõe chaves internas de banco/store (`prow_1`, `pro_wall_1_ceiling_drop_depth`) incompreensíveis para marceneiros, arquitetos e clientes finais.
- **Causa provável:**
  - **Evidência:** [planningZonesView.js](file:///c:/Users/danie/asbuildo/js/ui/planningZonesView.js) injeta o formulário diretamente no fluxo da seção sem `<details>` ou modal e interpola IDs brutos de parede/etapa no resumo textual do envelope.
  - **Hipótese:** Funcionalidade técnica recente focada em validar o motor de cálculo de zonas controlantes antes de refinar a camada de apresentação humana.
- **Recomendação específica:** Recolher a criação de intervenção em botão `+ Nova intervenção` (abrindo modal ou gaveta expansível sob demanda) e resolver todos os IDs técnicos (`prow_1` → `Parede 1`, `pro_wall_1_ceiling_drop_depth` → `Profundidade do rebaixo · Parede 1`) via catálogo de rótulos humanos.

---

### Eixo 3.2 — Navegação

#### `F-05` · Ausência total de roteamento por URL / History API — botão Voltar fecha o aplicativo (Severidade: **5/5**)
- **Evidência observada e tela afetada:** Confirmado em [domShell.js](file:///c:/Users/danie/asbuildo/js/app/shell/domShell.js#L543-L617) e em todas as 78 linhas de `CAPTURED` em [screen-inventory.csv](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screen-inventory.csv): a URL do navegador permanece `/` em `Home`, `Escopo`, `Medir`, `Formulário de etapa`, `Revisão (4 abas)`, `Ajustes` e todos os editores tela cheia (`photo-overlay-editor`, `measurement-photo-editor`).
- **Impacto na experiência:** Em celulares Android (onde o gesto de borda esquerda ou botão físico *Voltar* é reflexo muscular constante durante o uso com uma mão na obra), acionar *Voltar* dentro de um formulário de medida, lightbox ou editor de foto cotada **expulsa o usuário do aplicativo** (ou volta para a página anterior do navegador), quebrando o fluxo de coleta. Também impede links diretos, atualização (`F5`) preservando sub-aba de revisão e histórico previsível.
- **Causa provável:**
  - **Evidência:** Arquitetura SPA inicial baseada apenas em `store.patch` + `document.body.dataset.view`, sem sincronizador `window.location.hash` / `popstate`.
  - **Hipótese:** Como o app nasceu como guia linear simples de 3 etapas offline, priorizou-se persistência de estado em `localStorage` em vez de roteamento de navegador.
- **Recomendação específica:** Implementar um **Hash Router leve (~90 linhas, zero dependências)** acoplado ao `store.subscribe`: sincronizar `#/home`, `#/scope`, `#/measure`, `#/measure/step/:id`, `#/review/:tab` e `#/settings`, além de empilhar entradas efêmeras de `history.pushState` ao abrir modais/editores tela cheia para que `popstate` (botão Voltar do celular) feche primeiro o modal/subvista ativa antes de recuar de estágio.

#### `F-06` · Armadilha de redirecionamento silencioso ao clicar na aba `3 · Revisar` a partir de `1 · Escopo` (Severidade: **4/5**)
- **Evidência observada e tela afetada:** Em [domShell.js](file:///c:/Users/danie/asbuildo/js/app/shell/domShell.js#L664-L670) (`reviewTabTargetFromStage`), quando o usuário está visualizando `1 · Escopo` (`stage === 'intake'`) — inclusive em um cômodo já medido que possui fotos e dezenas de medidas confirmadas — e clica diretamente na pílula superior **`3 · Revisar`** (`#badge-review`), o sistema **ignora o destino clicado** e abre **`2 · Medir`** (`guided_measure`), exigindo um segundo clique em `3 · Revisar` para realmente abrir a revisão.
- **Impacto na experiência:** Quebra direta do princípio de previsibilidade de abas de navegação global (*onde clico é para onde vou*). O usuário acredita ter tocado no botão errado no celular.
- **Causa provável:**
  - **Evidência:** A função pura `reviewTabTargetFromStage(stage)` retorna `'guided_measure'` sempre que `stage === 'intake'` ([domShell.js](file:///c:/Users/danie/asbuildo/js/app/shell/domShell.js#L1515-L1518)), sem inspecionar se o ambiente já superou o gate mínimo do Escopo.
  - **Hipótese:** Tentativa antiga de impedir pulo direto do Escopo vazio para a Revisão, implementada sobre o `stage` atual da UI em vez da elegibilidade real dos dados da sessão.
- **Recomendação específica:** Se `validateIntakeGate(state).ok === true` (ou se já houver qualquer medida/parede registrada na sessão), clicar em `3 · Revisar` deve abrir **imediatamente `view: 'review'`**. Caso o gate mínimo de Escopo ainda não tenha sido cumprido, exibir feedback explícito no próprio Escopo (ou desabilitar visualmente `2 · Medir` e `3 · Revisar` com tooltip claro *"Adicione nome e 1 foto ampla para liberar"*).

#### `F-07` · Labirinto de retorno em subvistas do Modo Profissional (`◀ Voltar à Parede 1` → `← Resumo do ambiente`) (Severidade: **4/5**)
- **Evidência observada e tela afetada:** Durante a coleta de um item hospedado em parede (ex.: rebaixo ou janela da `Parede 1`), ao concluir ou clicar em `◀ Voltar à Parede 1` no topo do formulário ([guideHandlers.js](file:///c:/Users/danie/asbuildo/js/app/shell/guideHandlers.js#L481-L555)), o app define `proPendingAction = { kind: 'turn', wallNum: 1 }` ([guide-pro__03-corner-turn-picker__desktop.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/03-guide-measure/guide-pro__03-corner-turn-picker__desktop.png)). Esse estado intermediário **oculta simultaneamente a barra inferior `#pro-action-bar` e toda a lista `#free-guide-list`**, prendendo o usuário em um picker isolado que exige localizar outro botão secundário (`← Resumo do ambiente`) para voltar à visão geral de `2 · Medir`.
- **Impacto na experiência:** Desorientação espacial recorrente em campo ("sumiram minhas outras paredes e o resumo do ambiente"). Aumenta em 2× o número de toques para alternar entre medidas de paredes diferentes.
- **Causa provável:**
  - **Evidência:** O estado `proPendingAction: 'turn'` foi reaproveitado tanto para o fluxo sequencial de recém-criação de parede (escolher giro de canto `90° esq/dir`) quanto como "tela de detalhes da parede", ocultando o restante do workspace em `guideHandlers.js:442-463`.
  - **Hipótese:** Sobrecarga de um mesmo estado booleano/objeto (`proPendingAction`) para representar um *wizard* transitório de giro e uma *subpágina* de inspeção de parede.
- **Recomendação específica:** Separar o *picker transitório de ângulo de canto* (usado apenas ao adicionar parede nova) da *edição de elementos da parede*, mantendo as paredes como cartões/abas selecionáveis diretamente na visão principal (como demonstrado no protótipo da Fase 5), onde voltar de uma medida retorna direto à parede selecionada sem esconder o percurso nem a barra de ações.

#### `F-08` · Proliferação de 4 CTAs concorrentes para ir à Revisão na mesma tela `2 · Medir` (Severidade: **3/5**)
- **Evidência observada e tela afetada:** Em [guide-pro__04-populated-percurso-and-sink__desktop.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/03-guide-measure/guide-pro__04-populated-percurso-and-sink__desktop.png) e [guide-wall__05-focused-single-wall__desktop.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/03-guide-measure/guide-wall__05-focused-single-wall__desktop.png), o usuário vê até **4 botões diferentes com rótulos distintos** que executam a mesma transição para `3 · Revisar`: (1) aba `3 · Revisar` na topbar, (2) pílula `3 · Conferir e preparar entrega` no topo do guia Pro, (3) botão `Revisar desenhos e preparar as-built` (ou `Conferir projeto e preparar entrega` na parede focada) e, 24 px abaixo dele, (4) botão `Ir à revisão →`.
- **Impacto na experiência:** Hesitação cognitiva: rótulos diferentes (*"Conferir e preparar entrega"* vs *"Revisar desenhos e preparar as-built"* vs *"Ir à revisão →"*) sugerem destinos diferentes quando todos abrem exatamente a mesma vista `review`.
- **Causa provável:**
  - **Evidência:** Cada subcomponente (`domShell`, `proGuideView`, `focusedProWallView` e o rodapé legado de `#panel-guide` em `index.html:1614`) injetou seu próprio botão de avanço sem remover o botão do container pai.
  - **Hipótese:** Adições incrementais de CTAs por módulo sem revisão holística da página montada.
- **Recomendação específica:** Manter apenas **dois pontos canônicos e idênticos em nomenclatura**: a aba global `3 · Revisar` no cabeçalho fixo e **um único CTA primário de encerramento** ao final do bloco de conferência (`Ir para 3 · Revisar →`), removendo os duplicados adjacentes.

---

### Eixo 3.3 — Hierarquia Visual

#### `F-09` · Confinamento global em `720px` no Desktop e rolagem vertical extrema até `15.590 px` (Severidade: **4/5**)
- **Evidência observada e tela afetada:** `body { max-width: 720px }` ([styles.css](file:///c:/Users/danie/asbuildo/css/styles.css#L94-L99)) restringe o container ativo a `688 px` úteis em `1440×900` (**52% da tela vazia** em todas as capturas Desktop: [intake__06](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/02-intake-scope/intake__06-adjust-later-document-and-modules__desktop.png) com `6.097 px` / `6,77×`, [guide-pro__04](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/03-guide-measure/guide-pro__04-populated-percurso-and-sink__desktop.png) com `7.476 px` / `8,31×`, e [review__03-tab-measures-tables-slopes__desktop.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/04-review-export/review__03-tab-measures-tables-slopes__desktop.png) com **15.590 px / `17,32×` dobras**).
- **Impacto na experiência:** No escritório (onde o projetista/marceneiro revisa medidas, compara planta 2D com fotos do local, audita pendências e exporta DXF/PDF), é impossível ver a planta ao lado da lista de paredes ou ver a foto ampla ao lado das cotas; e a tabela de 10 colunas de `Medidas` quebra sílabas verticalmente e exige barra de rolagem horizontal mesmo em monitor Full HD/Wide.
- **Causa provável:**
  - **Evidência:** Ausência completa de media queries Desktop (`@media (min-width: 1024px)` ou `1280px`) em `styles.css`.
  - **Hipótese:** Abordagem *mobile-only container* adotada no MVP inicial e nunca expandida quando o produto ganhou planta 2D, elevações, conjunto de pia de 13 cotas e tabelas de auditoria.
- **Recomendação específica:** Adotar container adaptativo (`max-width: 1320px` a partir de `1024px`) com layout **Split-Pane de 2 colunas** em `Escopo`, `Medir` (Planta 2D + Elevação sticky à esquerda; Percurso/Formulário à direita) e `Revisão`, mantendo coluna única otimizada abaixo de `900px`. Agrupar itens não medidos na aba `Medidas` sob filtro `Somente medidas coletadas / Mostrar pendentes (32)` para reduzir a altura de `15.590 px` para `< 1.800 px`.

#### `F-10` · Sobreposição real de cotas de texto no SVG da Planta 2D ao vivo (`P4 · 2.849 mmP2 · 2.850 mm`) (Severidade: **4/5**)
- **Evidência observada e tela afetada:** Em [guide-pro__04-populated-percurso-and-sink__desktop.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/03-guide-measure/guide-pro__04-populated-percurso-and-sink__desktop.png), [guide-pro__04-populated-percurso-and-sink__mobile.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/03-guide-measure/guide-pro__04-populated-percurso-and-sink__mobile.png) e [theme__03-sun-mode-high-contrast__mobile.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/06-settings-help/theme__03-sun-mode-high-contrast__mobile.png), na planta livre de 4 paredes (`3.421 × 2.850 mm`), os rótulos internos horizontais das paredes verticais opostas `P4` e `P2` **colidem fisicamente no centro do retângulo**, fundindo-se na string ilegível **`P4 · 2.849 mmP2 · 2.850 mm`**. (Nota: na aba `Revisão > Desenhos`, onde o SVG é maior, eles quase se tocam mas se separam por poucos pixels; no card de `2 · Medir` a colisão é total.)
- **Impacto na experiência:** Compromete diretamente a legibilidade e a credibilidade técnica do principal diferencial visual do Modo Profissional (a planta baixa gerada em tempo real no canteiro).
- **Causa provável:**
  - **Evidência:** Os textos `<text>` de paredes verticais no SVG da miniatura de `proPlanView` são renderizados na horizontal para dentro do polígono com `font-size` fixo em coordenadas de tela, sem rotação `-90°`/`90°` paralela à parede nem deslocamento externo (cota fora do perímetro).
  - **Hipótese:** Testado originalmente com ambientes largos ou apenas códigos curtos (`P2`, `P4`) antes de concatenar a medida formatada (`· 2.850 mm`).
- **Recomendação específica:** Posicionar as cotas de parede **no lado externo** do perímetro poligonal (padrão ABNT NBR 6492 de cotagem arquitetônica) ou rotacionar rótulos de paredes quase-verticais paralelamente ao segmento (`transform="rotate(-90 ...)"`), com `paint-order: stroke` (halo de fundo) para nunca colidir no interior da peça.

#### `F-11` · Fadiga de alarme vermelho: itens ainda não medidos pintados com cor semântica de erro crítico (`--danger`) (Severidade: **4/5**)
- **Evidência observada e tela afetada:** Em [guide-wall__05-focused-single-wall__desktop.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/03-guide-measure/guide-wall__05-focused-single-wall__desktop.png), ao abrir um projeto recém-criado (`0 de 22` medidas), **todas as 22 linhas** (incluindo itens `Recomendável` e `Confirmar`) aparecem com título vermelho, borda avermelhada e badge vermelho. O mesmo ocorre em [guide-pro__04-populated-percurso-and-sink__mobile.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/03-guide-measure/guide-pro__04-populated-percurso-and-sink__mobile.png) e nas 32 linhas vermelhas consecutivas de [review__01-tab-check-pendencies__mobile.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/04-review-export/review__01-tab-check-pendencies__mobile.png).
- **Impacto na experiência:** Quando *tudo* é vermelho desde o minuto zero, o vermelho perde completamente seu valor de sinalização pré-atentiva. O usuário deixa de distinguir um item simplesmente **ainda não visitado** (`Pendente`) de uma **divergência grave de trena (`Spread > tolerância`)** ou de um **impedimento real de obra (`NÃO MEDIDO`)**.
- **Causa provável:**
  - **Evidência:** As regras em [styles.css](file:///c:/Users/danie/asbuildo/css/styles.css#L6292-L6308) aplicam `color: var(--danger)` indistintamente a `.pending`, `.tag-pending` e linhas de etapas sem leitura.
  - **Hipótese:** Intenção bem-intencionada de não deixar o medidor esquecer itens antes de ir embora da obra, mas aplicada com peso de erro fatal durante toda a fase inicial de coleta.
- **Recomendação específica:** Reservar `--danger` exclusivamente para **erros de validação, conflitos geométricos e ações destrutivas**; usar `--warn` (âmbar) para **divergência de repetição (`Recoleta`) e pendências bloqueantes apenas na aba final de Conferência**; e usar superfície neutra (`--muted` / `--surface2` com indicador circular aberto `○ Pendente`) para itens ainda na fila normal de medição, além de azul suave informativo para itens `Recomendável`.

#### `F-12` · Poluição visual por até 65 botões circulares `"i"` simultâneos e quebra prematura de títulos em 2 linhas (Severidade: **3/5**)
- **Evidência observada e tela afetada:** A telemetria ([screen-inventory.csv](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screen-inventory.csv#L30-L33)) registra **64 a 65 botões `button.info-tip-btn` (`i`)** no DOM de `1 · Escopo` (`S12`, `S15`, `S16`) e **29 botões `i`** em `2 · Medir` (`S20`). Além disso, em [guide-pro__04-populated-percurso-and-sink__desktop.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/03-guide-measure/guide-pro__04-populated-percurso-and-sink__desktop.png) e [intake__06](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/02-intake-scope/intake__06-adjust-later-document-and-modules__desktop.png), títulos curtos como **`Fotos do\nambiente`**, **`Projetos deste\nlocal`**, **`Módulos de\nmedição`** e **`Pedra /\ntampo`** quebram em duas linhas estreitas com 450 px vazios à direita; e em [review__01-tab-check-pendencies__mobile.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/04-review-export/review__01-tab-check-pendencies__mobile.png) o badge quebra no meio da palavra (**`Pend\nente`**).
- **Impacto na experiência:** Ruído visual repetitivo que compete com rótulos de formulário e leitura truncada/deselegante de cabeçalhos e tags de status.
- **Causa provável:**
  - **Evidência:** `.label-with-info` / `.heading-with-info` em [styles.css](file:///c:/Users/danie/asbuildo/css/styles.css#L2126-L2143) restringe a largura do texto antes do ícone `i`, enquanto `.badge` em listas flexíveis não define `white-space: nowrap; flex-shrink: 0`.
  - **Hipótese:** Migração automatizada de textos de ajuda para micro-popovers `i` aplicada item a item (inclusive em campos autoexplicativos como *Nome do cômodo* ou *Notas*).
- **Recomendação específica:** (1) Remover ícones `i` de campos triviais, mantendo ajuda apenas em conceitos técnicos de domínio (*Contrapiso*, *Datum*, *Spread*, *Projeção vs Vão*), reduzindo ~75% das ocorrências; (2) corrigir `.heading-with-info` para `display: inline-flex; align-items: center; gap: 0.4rem` sem encolher o título; e (3) adicionar `white-space: nowrap; flex-shrink: 0` em todos os `.badge` e `.tag-*`.

#### `F-13` · Tripla repetição de alerta de divergência e dupla barra de confirmação na etapa de coleta (Severidade: **3/5**)
- **Evidência observada e tela afetada:** Em [guide-step__09-measure-recollect-spread-warn__desktop.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/03-guide-measure/guide-step__09-measure-recollect-spread-warn__desktop.png), ao inserir leituras com *spread* acima da tolerância (`24 mm > 5 mm`), **três caixas amarelas consecutivas** exibem a mesma mensagem (`#live-measure-preview`, `#final-box.recollect` e `#measure-msg`), seguidas por **duas barras de ação idênticas** empilhadas: a barra fixa `#field-action-bar` (`◀ Anterior | Confirmar medida | Avançar ▶`) e outra linha inline logo abaixo com os mesmos botões.
- **Impacto na experiência:** Empurra as ações de resolução (*"Aceitar assim mesmo com restrição"* e anexação de foto de evidência) para fora da primeira dobra no celular e gera confusão sobre qual botão `Confirmar` pressionar.
- **Causa provável:**
  - **Evidência:** Coexistência do preview em tempo real (`live-measure-preview`) adicionado sobre o sistema anterior (`final-box` + `measure-msg`), somada à barra fixa de polegar (`#field-action-bar`) adicionada sem ocultar os botões inline originais do formulário quando a barra fixa está ativa.
  - **Hipótese:** Evolução incremental da ergonomia de campo preservando seletores antigos esperados por testes automatizados.
- **Recomendação específica:** Consolidar feedback numérico + diagnóstico de *spread* + ação *"Aceitar com restrição"* em um **único card de resultado da coleta**, e ocultar visualmente a linha de navegação inline sempre que `#field-action-bar` estiver ancorada e visível.

---

### Eixo 3.4 — Consistência

#### `F-14` · Coexistência de 3 sistemas distintos de modal/diálogo, incluindo `window.prompt()` e `window.confirm()` nativos (Severidade: **4/5**)
- **Evidência observada e tela afetada:** A auditoria de código e runtime identificou três mecanismos incompatíveis:
  1. `<div class="app-dialog" role="dialog">` em HTML estático (`Nova obra`, `Novo cômodo`, `Onboarding`, `Ajuda`, `Lightbox`);
  2. `<dialog>` HTML5 nativo gerado via DOM API com estilização própria e cores fora dos tokens ([photoOverlayEditor.js](file:///c:/Users/danie/asbuildo/js/ui/photoOverlayEditor.js), [measurementPhotoEditor.js](file:///c:/Users/danie/asbuildo/js/ui/measurementPhotoEditor.js), [photoManagementDialog.js](file:///c:/Users/danie/asbuildo/js/ui/photoManagementDialog.js));
  3. Diálogos síncronos bloqueantes do navegador `window.prompt()` e `window.confirm()` em fluxos essenciais: salvar roteiro personalizado ([scopeControls.js](file:///c:/Users/danie/asbuildo/js/app/shell/scopeControls.js#L185)), renomear/mover cômodo ([libraryUi.js](file:///c:/Users/danie/asbuildo/js/app/shell/libraryUi.js#L504)), consentimento de privacidade de IA e Voz ([aiHandlers.js](file:///c:/Users/danie/asbuildo/js/app/shell/aiHandlers.js#L605), [privacyAiController.js](file:///c:/Users/danie/asbuildo/js/app/controllers/privacyAiController.js#L113)) e limpeza total digitando `"ASBUILDO"`.
- **Impacto na experiência:** Quebra brusca de identidade visual, inacessibilidade de estilização no `Modo Sol`, bloqueio da thread principal e falha silenciosa em WebViews/PWAs instaladas que suprimem `prompt()`. Além disso, os botões de fechar variam entre `Concluir` (sem descartar vs salvar explícito no `photo-overlay-editor`), `Fechar` (`measurement-photo-editor`), `×` (`help-drawer`) e `Cancelar`.
- **Causa provável:**
  - **Evidência:** Módulos criados em épocas distintas do projeto por diferentes frentes de evolução sem um primitivo compartilhado `openAppDialog()`.
  - **Hipótese:** Uso de `prompt()`/`confirm()` como atalho rápido para fluxos secundários e avisos legais LGPD/IA.
- **Recomendação específica:** Padronizar um único componente reutilizável baseado em `<dialog class="app-modal">` nativo estilizado pelos tokens `:root`, migrando todos os usos de `window.prompt()`/`window.confirm()` para modais assíncronos `confirmDialog()` / `promptDialog()` baseados em `Promise`, e padronizando o cabeçalho de editores de mídia com ações explícitas (`Cancelar` à esquerda / `Salvar alterações` primário à direita).

#### `F-15` · Vazamento massivo de strings em português quando o idioma `English (en-US)` está ativo (Severidade: **3/5**)
- **Evidência observada e tela afetada:** Em [i18n__04-english-locale__desktop.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/06-settings-help/i18n__04-english-locale__desktop.png), ao selecionar `English (en-US)` em Ajustes, cerca de **50% da tela mistura inglês e português na mesma seção**: `"Survey document"` seguido de `"Tipo de medição"`, `"Estado do piso"`, `"Contrapiso / sem revestimento final"`, `"Ainda vai mudar / instalar"`; `"Wide room photos"` seguido de `"Escolher da galeria"` e `"2 foto(s) ampla(s) salva(s)..."`; além do banner `"Já são 3 ambientes — quer ligar o Modo experiente..."` e chips `"+ Obra"`, `"Suite"`, `"Cozinha"`, `"Fachada"`.
- **Impacto na experiência:** Aparência de produto inacabado para usuários internacionais ou equipes bilíngues; se a opção `en-US` é oferecida oficialmente em Ajustes, o usuário espera cobertura integral.
- **Causa provável:**
  - **Evidência:** Dezenas de elementos em `index.html` não possuem atributo `data-i18n`, e módulos recentes (`scopeFunnelUi.js`, `proGuideView.js`, `planningZonesView.js`) concatenam literais em português diretamente no JS em vez de `t(...)`.
  - **Hipótese:** Expansões rápidas do domínio de marcenaria/obra civil priorizaram o público brasileiro sem gate automatizado de chaves `i18n` órfãs.
- **Recomendação específica:** Adicionar lint de cobertura `data-i18n` para nós textuais de `index.html` e extrair strings literais dos módulos `ui/` para `i18n.js` — ou, caso `en-US` não seja prioridade comercial imediata, rotular a opção como `English (Beta)` até completar 100% do dicionário.

#### `F-16` · Posicionamento perigoso de botões destrutivos (`Novo ambiente` coral na Revisão e `Apagar` no centro da Recuperação) (Severidade: **3/5**)
- **Evidência observada e tela afetada:**
  1. No rodapé de todas as abas de `3 · Revisar` ([review__01-tab-check-pendencies__mobile.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/04-review-export/review__01-tab-check-pendencies__mobile.png) e [review__02-tab-drawings-plan-elevations__desktop.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/04-review-export/review__02-tab-drawings-plan-elevations__desktop.png)), o botão de maior destaque cromático da página inteira é um bloco sólido vermelho/coral **`Novo ambiente`** ao lado de `Voltar ao guia`.
  2. Na Central de Recuperação ([settings__02-backup-recovery-revisit-diff__desktop.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/06-settings-help/settings__02-backup-recovery-revisit-diff__desktop.png)), cada snapshot alinha horizontalmente **`[Restaurar como novo] [Apagar] [Comparar com atual]`**, colocando o botão vermelho sólido `Apagar` **ensanduichado no meio** das duas ações construtivas.
- **Impacto na experiência:** Altíssimo risco de toque acidental em `Apagar` (especialmente em tela sensível ao toque) ao tentar clicar em `Comparar com atual` ou `Restaurar como novo`; e confusão semântica na Revisão, onde `Novo ambiente` usa cor de perigo/exclusão embora seja uma ação de navegação/criação (já suprida pelo seletor da topbar e pela Home).
- **Causa provável:**
  - **Evidência:** `#btn-reset` em `index.html:3062` herdou a classe `danger` de quando *"Novo ambiente"* limpava a sessão única antes de existir a biblioteca multi-ambientes; e a lista de snapshots renderiza botões inline sem separação espacial de ações destrutivas.
  - **Hipótese:** Resquício histórico pré-biblioteca de obras.
- **Recomendação específica:** Na Revisão, substituir `Novo ambiente` (coral) por ação secundária neutra `Concluir e voltar às Obras` (ou CTA primário `Exportar pacote as-built` quando não estiver na aba Exportar); nos cards de Recuperação, mover `Apagar` para a extremidade direita como botão *ghost-danger* discreto com ícone de lixeira e confirmação não-bloqueante.

---

### Eixo 3.5 — Usabilidade, Acessibilidade e Responsividade

#### `F-17` · Regressão crítica no `Modo Sol`: texto branco sobre fundo branco/claro (`1,00:1` a `1,24:1` — controles invisíveis) (Severidade: **5/5**)
- **Evidência observada e tela afetada:** Comprovado visualmente em [theme__03-sun-mode-high-contrast__mobile.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/06-settings-help/theme__03-sun-mode-high-contrast__mobile.png) e [theme__03-sun-mode-high-contrast__desktop.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/06-settings-help/theme__03-sun-mode-high-contrast__desktop.png): com o `Modo Sol` ativado, os botões **`Editar comprimento`**, **`Editar canto`**, **`Desfazer`** (caixa branca com borda vermelha completamente vazia), **`Ativar`**, **`Agora não`**, **`Ir à revisão →`** e as abas inativas **`1 · Escopo`** e **`3 · Revisar`** ficam com **texto branco (`#ffffff`) sobre fundo branco/cinza-claro (`#ffffff` / `#e6e6e6` / `#fffbeb`)**, tornando seus rótulos invisíveis.
- **Impacto na experiência:** Falha funcional grave exatamente no modo de acessibilidade de campo destinado ao uso sob luz solar intensa (varandas, fachadas, obras abertas sem iluminação). O usuário vê retângulos vazios e não sabe onde tocar para desfazer ou editar uma parede.
- **Causa provável:**
  - **Evidência:** Em [styles.css](file:///c:/Users/danie/asbuildo/css/styles.css#L1876-L1898), a regra ampla `body.sun-mode button, body.sun-mode .btn { color: #ffffff; }` (especificidade `0,1,1`) vence qualquer classe única de botão secundário/ghost/badge (`.badge`, `.btn-ghost`, `.pro-wall-btn`, `button.danger` outline) que não tenha recebido um override manual `body.sun-mode <seletor>` — fato inclusive reconhecido parcialmente no comentário da linha 1891 (`/* Ghost controls sit on --bg/--surface; the blanket button { color:#fff } would paint "i" at ~1:1 contrast */`), mas corrigido apenas para 5 seletores pontuais.
  - **Hipótese:** Novos botões ghost/outline foram criados em componentes posteriores sem adicionar exceções manuais ao bloco `body.sun-mode`.
- **Recomendação específica:** **Inverter a regra em `styles.css:1876`:** remover `body.sun-mode button { color: #ffffff }` global e definir um token dedicado `--btn-primary-fg: #ffffff` aplicado **somente** aos botões que realmente possuem `background: var(--accent)` sólido (`button.primary` / `button:not(.secondary):not(.btn-ghost):not(.badge):not(.danger-outline)`), garantindo que todos os controles sobre `--bg`/`--surface` herdem automaticamente `var(--text)` (`#0a0a0a`, contraste **19,8:1**).

#### `F-18` · Contraste insuficiente WCAG AA em botões primários no tema escuro padrão (`2,95:1` < `4,5:1`) e alvos de toque `< 44 px` (Severidade: **3/5**)
- **Evidência observada e tela afetada:**
  1. Em todas as telas do tema escuro padrão, botões primários usam texto `#ffffff` sobre `--accent: #3d9cf0` ([styles.css](file:///c:/Users/danie/asbuildo/css/styles.css#L732-L733)), resultando em razão de contraste **2,95:1** (abaixo do mínimo **4,5:1** da WCAG 2.2 SC 1.4.3 AA para texto `16px` `600`).
  2. A telemetria ([screen-inventory.csv](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screen-inventory.csv)) detectou até **63 controles visíveis abaixo de `44×44 px` de caixa clicável real** em `1 · Escopo` (`S15`/`S16`) e **39 controles `< 44 px`** em `Revisão` (`S28`), destacando-se checkboxes crus `13×13 px` (`#sync-include-photo`, checkboxes de `Intervenções` e `Opções IA`, inclusive abaixo do mínimo **24×24 px** da WCAG 2.2 SC 2.5.8 AA).
- **Impacto na experiência:** Reduz legibilidade de CTAs primários em telas com brilho médio/baixo e dificulta o toque preciso com o polegar (ou mãos empoeiradas/luvas leves em obra) nos checkboxes pequenos.
- **Causa provável:**
  - **Evidência:** `--accent` (`#3d9cf0`) foi calibrado para bom contraste sobre o fundo escuro `#0f1419` (`6,3:1`), mas reutilizado como fundo para texto branco `#fff`; checkboxes nativos `input[type="checkbox"]` fora de `.module-check` não receberam `width/height: 22px` nem `<label>` com `min-height: 44px`.
  - **Hipótese:** A mesma variável `--accent` acumulou papéis de cor de texto/link/borda (precisa ser clara no tema escuro) e cor de fundo de botão com texto branco (precisa ser mais escura, como `--accent-dim: #1f6feb`, ou usar texto escuro `#08111d`).
- **Recomendação específica:** Separar `--accent-text: #58a6ff` (para links/bordas sobre fundo escuro) de `--accent-fill: #1f6feb` com texto `#ffffff` (**4,65:1 AA**) — ou usar texto escuro `#09131f` sobre `#3d9cf0` (**7,1:1 AAA**, como já faz `.skip-link` na linha 40!) — e envolver todos os checkboxes em `<label class="check-row">` com `min-height: 44px`.

#### `F-19` · Duplo `position: fixed` sobreposto no rodapé de Escopo e conflito de camada com Toasts (Severidade: **3/5**)
- **Evidência observada e tela afetada:** Em `1 · Escopo` ([styles.css](file:///c:/Users/danie/asbuildo/css/styles.css#L3871-L3915) e [i18n__04-english-locale__desktop.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/06-settings-help/i18n__04-english-locale__desktop.png)), `#scope-sticky-footer` usa `position: fixed; bottom: 0; z-index: 32`, enquanto `#btn-start` (que na árvore lógica é o CTA irmão de *Ajustar depois*) usa **outro `position: fixed` independente** (`bottom: calc(44px + 0.7rem); z-index: 33`), criando uma pilha rígida de duas barras flutuantes de `~104 px` de altura no rodapé; adicionalmente, `.toast-host` (`bottom: 1rem; z-index: 55`) abre exatamente em cima das barras fixas inferiores (`#scope-sticky-footer`, `#pro-action-bar`, `#field-action-bar`).
- **Impacto na experiência:** Reduz a área útil de leitura do formulário em telas menores, causa desalinhamento sutil quando o texto do botão muda ou quebra linha, e faz toasts de confirmação/desfazer taparem temporariamente o botão primário de avanço.
- **Causa provável:**
  - **Evidência:** `#btn-start` permanece no DOM dentro da seção superior do formulário enquanto `#scope-sticky-footer` fica mais abaixo, sendo ambos acoplados visualmente via coordenadas `fixed` calculadas à mão (`calc(44px + ...)`).
  - **Hipótese:** Evitou-se mover `#btn-start` no HTML para não quebrar referências ou ordem de foco existente.
- **Recomendação específica:** Consolidar o CTA primário e o atalho secundário dentro de um **único container semântico `.stage-bottom-bar`** (sticky/estático no card direito em Desktop; `fixed` único com `env(safe-area-inset-bottom)` no Mobile) e posicionar `.toast-host` com offset dinâmico `bottom: calc(var(--bottom-bar-h, 0px) + 1rem)`.

#### `F-20` · Disparo prematuro de requisições `/api/sync` sem credencial configurada (`HTTP 401` em background) (Severidade: **2/5**)
- **Evidência observada e tela afetada:** Na telemetria de execução ([raw-telemetry.json](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/raw-telemetry.json)), cada sessão registra **16 erros de console `401 (Unauthorized)`** nas telas `Home` e `Escopo` antes de o usuário sequer abrir ou preencher o campo `Token de sync`.
- **Impacto na experiência:** Embora não quebre a UI local (graças ao fallback *offline-first*), polui o console de diagnóstico em campo, gera tráfego desnecessário em redes móveis instáveis (3G/4G em subsolo/obra) e pode acionar alertas falsos em ferramentas de monitoramento.
- **Causa provável:**
  - **Evidência:** O cliente tenta sondar/sincronizar status com o backend sem verificar previamente se o servidor exige autenticação ou se há `syncToken` salvo no `sessionStorage` quando o último status conhecido exigia token.
  - **Hipótese:** O endpoint `/api/sync/status` ou auto-sync assume ambiente local aberto (sem `ASBUILDO_SYNC_TOKEN`) por padrão.
- **Recomendação específica:** Expor um booleano público leve em `/api/health` (ex.: `{ syncAuthRequired: true }`) ou pausar chamadas automáticas de background sync após o primeiro `401` até que o usuário informe um token na seção `Sync (Atlas)`.


---

## 4. Diagnóstico da Navegação Atual

O detalhamento completo da árvore atual encontra-se em [navigation-map.md](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/navigation-map.md). Em síntese arquitetural, a navegação do Asbuildo apresenta **cinco gargalos sistêmicos**:

1. **Modelo mental híbrido não resolvido (Topbar Global × Subvistas Imperativas):**
   - A `.app-topbar` sugere um fluxo claro em 3 estágios (`1 · Escopo` → `2 · Medir` → `3 · Revisar`), ladeado por um seletor de contexto (`Obra › Cômodo › Projeto`) e dois utilitários (`⚙ Ajustes` e `? Ajuda`).
   - Porém, ao entrar em `Home` ou `Ajustes`, as pílulas de estágio desaparecem (`display: none` via `body[data-view="home"]`), obrigando o usuário a caçar botões locais `← Voltar` dentro do corpo da página.
   - Mais crítico: dentro de `2 · Medir`, existem **três níveis ocultos de empilhamento** (`Visão geral do percurso` → `Picker de giro / detalhe da parede` → `Formulário individual de etapa #guide-step-view` → `Editor tela cheia de foto cotada`) sem breadcrumb interno, sem atualização de URL e com botões de retorno rotulados de quatro maneiras diferentes (`◀ Voltar à Parede N`, `← Resumo do ambiente`, `← Lista de medidas`, `Concluir` e `Fechar`).

2. **Violação de acesso direto entre estágios (`reviewTabTargetFromStage`):**
   - Conforme documentado em `F-06`, o clique direto em `3 · Revisar` a partir de `1 · Escopo` desvia silenciosamente para `2 · Medir`, quebrando a navegação não-linear indispensável em **revisitas técnicas** (quando o arquiteto abre um ambiente já medido na semana anterior apenas para consultar o PDF/DXF ou checar uma pendência).

3. **Competição de pontos de saída no fim das páginas:**
   - Em `2 · Medir`, quatro controles concorrem para levar à Revisão (`F-08`).
   - Em `3 · Revisar`, o rodapé termina com `Voltar ao guia` e `Novo ambiente` (vermelho), enquanto a troca ou criação de ambiente já existe no seletor superior da topbar (`#btn-open-home`), duplicando responsabilidade com semântica conflitante.

4. **Inexistência de âncoras rápidas em páginas de `6.000 px` a `16.000 px`:**
   - Em `2 · Medir` com múltiplas paredes e conjunto de pia (`7.476 px` Desktop / `8.581 px` Mobile), o único salto rápido é um `<select>` (`Ir para uma parede`), que não cobre `Piso e teto`, `Conferência` nem `Outras medidas`.
   - Em `3 · Revisar > Medidas` (`15.590 px`), não há barra de busca, filtro por parede/disciplina nem salto direto para `Relatório da pia`, `Auditoria` ou `Inclinação`.

5. **Fricção com gestos nativos Mobile (PWA):**
   - Sem integração com `History API`, o gesto universal de *swipe-back* no Android/iOS encerra a sessão de tela cheia da PWA em vez de fechar `#help-drawer`, `#photo-lightbox`, `photo-overlay-editor` ou `#guide-step-view`.

---

## 5. Arquitetura de Navegação Proposta (Fase 5)

A proposta preserva **100% do modelo de domínio (`Obra → Cômodo → Projeto de coleta`), do motor geométrico e da operação offline**, reorganizando apenas a camada de apresentação, roteamento e hierarquia de contêineres.

### 5.1 Esquema de Roteamento Hash Sincronizado (`History API`, Zero Backend Changes)

Sem alterar nenhuma rota HTTP do `dev-server.mjs` ou Service Worker (`sw.js` continua servindo `/` offline), introduz-se sincronização bidirecional entre `store` e `location.hash`:

| Hash URL Proposta | Vista / Estado Sincronizado | Comportamento do Botão Voltar (`popstate`) |
| :--- | :--- | :--- |
| `#/projects` | `Obras e cômodos` (Home/Biblioteca + Fila de imóvel) | Sai do app apenas se for a raiz da pilha |
| `#/room/:roomId/scope` | `1 · Escopo` do ambiente/projeto ativo | Retorna para `#/projects` |
| `#/room/:roomId/measure` | `2 · Medir` (Workspace da parede ativa ou lista focada) | Retorna para `#/room/:roomId/scope` |
| `#/room/:roomId/measure/:stepId` | Gaveta / painel de coleta da etapa `:stepId` | Fecha a etapa e retorna à parede ativa em `#/measure` |
| `#/room/:roomId/review/:tab` | `3 · Revisar` (`check`, `drawings`, `measures`, `export`) | Retorna ao estágio anterior visitado |
| `#/settings` | `Ajustes, Padrões e Recuperação` (com âncoras laterais) | Retorna exatamente à rota anterior da pilha |
| `?modal=lightbox\|overlay\|quote\|help` | Camada efêmera empilhada via `history.pushState` | **Fecha apenas o modal/editor ativo**, preservando a tela de fundo |

### 5.2 Consolidação de Superfícies e Eliminação de Redundâncias

1. **Remoção definitiva dos 3 blocos DOM aposentados:** Excluir `#photo-annotator` (`INA01`), `#scope-strategy-focus` (`INA02`) e `#guide-mode-toggle-wrap`/`#guide-mode-badge` (`INA03`) de `index.html` e suas ~250 linhas órfãs em `styles.css`.
2. **Eliminação do sub-estado bloqueante de parede (`proPendingAction: 'turn'` como subpágina):**
   - No Levantamento Completo, as paredes (`P1`, `P2`, `P3`, `P4`, `+ Parede`) tornam-se **abas/pílulas horizontais persistentes** no topo do painel de coleta.
   - O giro de canto (`90° esq`, `90° dir`, `45°`, `Outro ângulo`) passa a ser um controle inline compacto no próprio cabeçalho da parede recém-criada — nunca mais escondendo a planta, o resumo do ambiente ou as demais paredes.
3. **Unificação da entrada de Escopo:**
   - Colapsar a distinção confusa entre *Chip de nome do cômodo* e *Perfil do ambiente*: tocar no chip `Cozinha` preenche o nome **e** pré-seleciona o perfil `Cozinha` (editável pelo usuário), cortando uma etapa inteira de configuração.
   - Mover a gestão de fila de *Imóvel inteiro* para o card da **Obra** em `#/projects` (com botão direto `Próximo cômodo pendente da obra →` ao concluir a Revisão).
4. **Acesso direto e honesto nas abas `1 · Escopo | 2 · Medir | 3 · Revisar`:**
   - Enquanto faltar o gate obrigatório (nome do cômodo + ≥ 1 foto ampla), `2 · Medir` e `3 · Revisar` exibem ícone discreto de cadeado e, ao toque, rolam suavemente até o requisito faltante no Escopo.
   - Assim que o gate estiver cumprido, **qualquer uma das 3 abas abre diretamente seu destino em 1 clique**, eliminando o redirecionamento `Escopo → Medir` ao clicar em `Revisar`.

### 5.3 Diagrama da Nova Arquitetura de Navegação

```mermaid
flowchart TD
    Topbar["Topbar Persistente Unificada<br/>[Obras / Breadcrumb Seletor] · [1 Escopo | 2 Medir | 3 Revisar] · [Modo Sol] [Ajustes] [Ajuda]"]

    Topbar --> Projects["#/projects · Obras e Cômodos<br/>Busca + Filtro Status · Cards de Obra > Cômodo > Projetos · Sync Atlas recolhido"]
    Topbar --> Scope["#/room/:id/scope · 1 · Escopo<br/>Coluna Esq: Identificação + Projeto + Fotos Amplas (Gate)<br/>Coluna Dir: Documento As-Built + IA + Croqui Convenção"]
    Topbar --> Measure["#/room/:id/measure · 2 · Medir<br/>Coluna Esq Sticky (Desktop) / Gaveta Compacta (Mobile): Planta 2D s/ colisão + Pé-direito + Elevação<br/>Coluna Dir: Seletor P1..Pn + Checklist Neutro + Coleta Rápida"]
    Topbar --> Review["#/room/:id/review/:tab · 3 · Revisar<br/>Sub-abas diretas: Conferência | Desenhos | Medidas (filtrável) | Exportar"]
    Topbar --> Settings["#/settings · Ajustes<br/>Navegação interna por seções: Padrões | Campo & Tela | Privacidade IA | Backup & Revisita"]

    Measure <-->|"#/measure/:stepId (Drawer Desktop / Tela Foco Mobile)"| StepForm["Coleta da Etapa<br/>Card único de status/spread + 3 leituras + Barra única de polegar"]
    StepForm <-->|"?modal=quote / ?modal=overlay (popstate fecha modal)"| MediaModal["Modal Unificado <dialog class='app-modal'><br/>Cancelar | Título | Salvar alterações"]
```

---

## 6. Recomendações de Design System, Padrões Reutilizáveis e Proposta Visual

O inventário detalhado atual encontra-se em [design-system-inventory.md](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/design-system-inventory.md). Abaixo consolidam-se as especificações do sistema unificado proposto (validado no protótipo executável [redesign-prototype.html](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/redesign-prototype.html)).

### 6.1 Tokens Semânticos Unificados e Correção Definitiva de Contraste (WCAG 2.2 AA/AAA)

| Token Proposto | Tema Escuro (Padrão) | Modo Sol (`body.sun-mode`) | Aplicação e Ganho Mensurável |
| :--- | :--- | :--- | :--- |
| `--accent-fill` + `--accent-on-fill` | `#1f6feb` + `#ffffff` (**4,65:1 AA**) | `#0052cc` + `#ffffff` (**7,3:1 AAA**) | Corrige o contraste `2,95:1` dos botões primários e **elimina** a regra global `body.sun-mode button { color:#fff }` que tornava botões secundários invisíveis (`F-17`, `F-18`). |
| `--accent-text` | `#58a6ff` (**7,5:1** s/ `--bg`) | `#0047b3` (**8,6:1** s/ `--bg`) | Links, rótulos ativos, bordas de foco e indicadores selecionados. |
| `--status-pending-bg` / `--status-pending-fg` | `#1e293b` / `#cbd5e1` (**10,4:1**) | `#f1f5f9` / `#334155` (**9,8:1**) | **Novo token neutro** para itens ainda não medidos (`○ Pendente`), erradicando a fadiga de alarme vermelho (`F-11`). |
| `--status-optional-fg` | `#7dd3fc` | `#0369a1` | Diferencia visualmente itens `Recomendável` dos obrigatórios. |
| `--status-warn-fg` | `#fbbf24` | `#92400e` | Reservado para `Recoleta (Spread > tol.)` e avisos de atenção real. |
| `--status-danger-fg` | `#f87171` | `#b91c1c` | Reservado **exclusivamente** para erros bloqueantes, conflitos geométricos e ações destrutivas. |
| `--status-ok-fg` | `#34d399` | `#15803d` | Medidas confirmadas, perímetro fechado dentro da tolerância e estado salvo. |

### 6.2 Escala Tipográfica, Grid Responsivo e Higiene de Layout

1. **Grid Responsivo em 3 faixas claras (substituindo os 6 breakpoints ad-hoc e o teto de `720px`):**
   - **Mobile (`< 768px`):** Coluna única fluida, padding `12px–16px`, planta 2D em card compacto expansível no topo, barra única de polegar `fixed` com `padding-bottom: env(safe-area-inset-bottom)`.
   - **Tablet / Split compacto (`768px – 1099px`):** Container até `960px`, grids de cards 2×2 em Obras e Escopo.
   - **Desktop Workspace (`>= 1100px`):** Container até **`1320px`** com layout **2 colunas assimétricas** (`420px–460px` coluna visual/contexto `position: sticky; top: 76px` + `1fr` área de trabalho principal), reduzindo o espaço ocioso de `52%` para `< 8%` e a altura média de rolagem em **55% a 80%**.
2. **Remoção da margem global em `button`:** Substituir `button { margin-top: 0.85rem; margin-right: 0.5rem }` por `gap` explícito nos contêineres `.btn-row` / `.stack`, eliminando dezenas de `!important` defensivos.
3. **Números tabulares universais:** Aplicar `font-variant-numeric: tabular-nums` em todos os `<input type="number">`, células de milímetros/graus em tabelas (`#review-measures-table`), badges de progresso e cotas.

### 6.3 Padrões Reutilizáveis Padronizados

- **Padrão 1 — Modal Único `<dialog class="app-modal">`:** Cabeçalho padronizado (`[Cancelar / Voltar]` à esquerda · `Título` ao centro · `[Salvar / Confirmar]` à direita), suporte automático ao tema escuro e `Modo Sol`, fechamento via `Escape` e `popstate`, substituindo os 3 sistemas atuais e banindo `window.prompt()`/`window.confirm()`.
- **Padrão 2 — Ajuda Contextual Enxuta (*Inline Hint* + Drawer sob demanda):** Substituir os 65 botões `i` espalhados pela tela por subtítulos curtos de 1 linha nos campos essenciais e **um único botão `Como medir esta etapa`** nas telas técnicas (que expande a ilustração SVG + regra ABNT apenas quando solicitado, ocultado automaticamente no `Modo Experiente`).
- **Padrão 3 — Tabela Técnica Filtrável (`Medidas`):** Barra de controle no topo da tabela com busca rápida, filtro de status (`Todas` | **`Coletadas` [padrão na leitura inicial]** | `Pendentes` | `Com alerta`), filtro por parede (`P1..P4`, `Pia`, `Geral`), cabeçalho `position: sticky` e `tabular-nums`.
- **Padrão 4 — Planta 2D com Cotagem Externa Anti-Colisão:** Cotas posicionadas fora das faces do polígono (`P1..P4`) com alinhamento paralelo às paredes verticais, mais indicador direto de `Pé-direito padrão` editável com 1 clique logo acima da planta.

#### 6.3.1 Recomendações de Layout por Arquétipo de Página

| Arquétipo de Página | Layout Desktop (`>= 1100px`, até `1320px`) | Layout Mobile (`< 768px`, `100%`) | Diretriz Principal |
| :--- | :--- | :--- | :--- |
| **Biblioteca / Portfólio (`Obras e Cômodos`)** | Cabeçalho com KPIs + busca/filtro; grid de 2 colunas de cards de Obra; Sync recolhido em gaveta lateral/modal | Coluna única de cards com resumo compacto e projetos colapsáveis | Priorizar retomada em 1 toque do último cômodo ativo e ocultar rascunhos vazios |
| **Configuração & Gate (`1 · Escopo`)** | Split-Pane `1fr / 1fr`: Coluna Esq = Identificação + Projeto + Fotos Amplas (Gate); Coluna Dir = Documento As-Built + IA + Convenção | Coluna única com Gate obrigatório na 1ª dobra e acordeão único para opções avançadas | Nunca empilhar duas barras `fixed` independentes; inferir perfil pelo chip de cômodo |
| **Workspace Espacial (`2 · Medir` Geral)** | Split-Pane `460px sticky / 1fr`: Planta 2D + `Pé-direito` + Elevação fixos à esquerda; seletor `P1..Pn` + lista de itens à direita | Card compacto da Planta 2D no topo (expansível) + abas horizontais `P1..Pn` + barra inferior Pro | Manter contexto espacial sempre visível sem subpáginas que ocultem as paredes |
| **Coleta de Campo (`Etapa / Medida`)** | Gaveta/painel direito mantendo Planta/Elevação destacada à esquerda | Tela focada ergonômica: 3 inputs numéricos tabulares grandes + card único de resultado/spread + barra de polegar | Exibir ajuda didática sob demanda e eliminar duplicidade entre barra fixa e botões inline |
| **Auditoria & Entrega (`3 · Revisar`)** | Sub-abas diretas em `1320px`: KPIs no topo + pranchas lado a lado (`Desenhos`) ou tabela larga filtrável sem scroll X (`Medidas`) | Sub-abas em grade 2×2 ou pílulas horizontais; cards resumidos em `Medidas` com expansão de detalhes | Filtrar `Coletadas` por padrão para evitar páginas de `15.000+ px`; banir botão `Novo ambiente` vermelho |
| **Editores Fullscreen de Mídia (`Foto Cotada` / `Vetorial`)** | `<dialog class="app-modal" fullscreen>` com barra superior `Cancelar | Título | Salvar`, palco central escuro e inspetor lateral `320px` | `<dialog>` tela cheia com ferramentas compactas no rodapé e gestos de pinça/pan | Unificar tokens de cor (eliminar amarelo `#ffd400` isolado) e fechar via `popstate` |
| **Utilitários & Governança (`Ajustes`)** | Navegação lateral fixa de âncoras (`240px`) + painel de conteúdo (`1fr`) | Seções em acordeões `<details>` organizados por tarefa | Isolar botões destrutivos (`Apagar`, `Limpar dados`) na extremidade direita com confirmação segura |

### 6.4 Proposta Visual das Principais Telas (Protótipo Interativo e Capturas Verificadas)

Para validar concretamente a proposta sem alterar o código de produção, foi construído um protótipo HTML/CSS/JS interativo fiel à identidade visual técnica do Asbuildo ([redesign-prototype.html](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/redesign-prototype.html)) e capturado via Playwright nas mesmas viewports de auditoria (`1440×900` e `390×844`):

| Arquétipo de Tela | Proposta Desktop (`1440×900` — Workspace 1320px) | Proposta Mobile (`390×844` — Foco Ergonômico) | Problemas Resolvidos na Proposta |
| :--- | :--- | :--- | :--- |
| **1. Obras e Cômodos (`#/projects`)** | [redesign__01-home__desktop.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/07-redesign-proposal/redesign__01-home__desktop.png) | [redesign__01-home__mobile.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/07-redesign-proposal/redesign__01-home__mobile.png) | Grid multi-coluna de Obras no Desktop, busca/filtro por status, fila de obra clara, sem cômodo fantasma `"Sem nome"`, Sync discreto no topo/gaveta. |
| **2. Escopo Unificado (`#/scope`)** | [redesign__02-intake__desktop.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/07-redesign-proposal/redesign__02-intake__desktop.png) | [redesign__02-intake__mobile.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/07-redesign-proposal/redesign__02-intake__mobile.png) | 2 colunas equilibradas (Gate obrigatório à esquerda; Documento As-Built + IA + Convenção à direita), zero quebra prematura de títulos, redução de 64 botões `i` para dicas limpas, barra inferior única. |
| **3. Coleta / Medir (`#/measure`)** | [redesign__03-measure__desktop.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/07-redesign-proposal/redesign__03-measure__desktop.png) | [redesign__03-measure__mobile.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/07-redesign-proposal/redesign__03-measure__mobile.png) | Planta 2D **sem colisão `P4/P2`** + `Pé-direito` visível e editável à esquerda; abas `P1..P4` sem labirinto de retorno; itens pendentes em tom neutro (sem mar vermelho); card único de coleta/spread. |
| **4. Revisão & Entrega (`#/review`)** | [redesign__04-review__desktop.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/07-redesign-proposal/redesign__04-review__desktop.png) | [redesign__04-review__mobile.png](file:///c:/Users/danie/asbuildo/artifacts/ux-audit/screenshots/07-redesign-proposal/redesign__04-review__mobile.png) | Sumário executivo de prontidão + pranchas sem IDs crus (`prow_1`) + tabela de 10 colunas sem scroll horizontal no Desktop e filtrada por itens relevantes + CTA claro de exportação sem botão `Novo ambiente` vermelho. |

---

## 7. Plano de Implementação por Prioridade (Impacto × Esforço × Risco)

Todas as entregas abaixo operam **100% na camada Frontend (`index.html`, `css/styles.css`, `js/ui/*`, `js/app/shell/*`)**, sem alterar rotas de backend, esquema de persistência `localStorage`/`IndexedDB`, protocolo Sync Atlas ou cálculos geométricos de `js/domain/*`.

### Onda P0 — Correções Críticas e Quick Wins (Alto Impacto · Baixo Esforço · Baixíssimo Risco)

| ID | Entrega Técnica | Achados Endereçados | Impacto | Esforço | Risco |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **P0.1** | **Corrigir regressão de texto invisível no `Modo Sol` e contraste AA de botões primários:** Substituir `body.sun-mode button { color: #fff }` por token explícito `--btn-primary-fg` apenas em botões de preenchimento sólido e ajustar `--accent-fill` no tema escuro para `>= 4,5:1`. | `F-17`, `F-18` | **Muito Alto** | Baixo (`~40` linhas CSS) | Muito Baixo |
| **P0.2** | **Eliminar colisão de cotas `P4/P2` no SVG da Planta 2D ao vivo:** Posicionar cotas para fora das faces do polígono e rotacionar textos de paredes verticais paralelamente ao segmento em `proPlanView.js`. | `F-10` | **Muito Alto** | Baixo (`~50` linhas JS) | Baixo |
| **P0.3** | **Destravar clique direto na aba `3 · Revisar`:** Ajustar `reviewTabTargetFromStage` / handler de `#badge-review` em `domShell.js` para abrir `review` imediatamente sempre que o gate de Escopo estiver válido. | `F-06` | **Alto** | Mínimo (`~15` linhas JS) | Muito Baixo |
| **P0.4** | **Separar cor de `Pendente` (neutro) de `Erro/Destrutivo` (`--danger`) e corrigir quebras de badge/título:** Remover pintura vermelha global de itens não medidos (`styles.css:6292`), adicionar `white-space: nowrap` em `.badge` e corrigir `.heading-with-info`. | `F-11`, `F-12` | **Alto** | Baixo (`~60` linhas CSS) | Muito Baixo |
| **P0.5** | **Higiene de botões perigosos e sessões vazias:** Reposicionar `Apagar` na Central de Recuperação para a extremidade direita (*ghost-danger*), remover estilo vermelho de `Novo ambiente` na Revisão, suprimir gravação de cômodo virgem `"Sem nome"` e pausar sondagem `/api/sync` pré-token após `401`. | `F-02`, `F-16`, `F-20` | **Médio-Alto** | Baixo | Baixo |

### Onda P1 — Arquitetura de Navegação, Fluxo de Campo e Limpeza Estrutural (Alto Impacto · Médio Esforço · Baixo Risco)

| ID | Entrega Técnica | Achados Endereçados | Impacto | Esforço | Risco |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **P1.1** | **Implementar Hash Router + integração `History API` (`popstate`):** Sincronizar vistas principais, abas de revisão, etapas abertas e modais/editores com URL hash para que o botão *Voltar* do Android/iOS/Browser feche modais e subvistas com segurança. | `F-05` | **Crítico** | Médio (`~120` linhas JS + testes Playwright) | Baixo |
| **P1.2** | **Desfazer o labirinto de retorno em `2 · Medir` e expor `Pé-direito padrão`:** Tornar `P1..Pn` selecionáveis diretamente na visão principal sem esconder o percurso em `proPendingAction: 'turn'`, exibir `Pé-direito padrão` fora do `<details>` fechado e unificar os 4 CTAs de revisão em um único botão canônico. | `F-03`, `F-07`, `F-08` | **Alto** | Médio | Médio-Baixo |
| **P1.3** | **Consolidar feedback de `Spread`/coleta e barra fixa inferior única:** Unificar as 3 caixas amarelas de divergência em 1 card acionável, ocultar linha inline duplicada sob `#field-action-bar` e unificar `#btn-start` dentro de `.stage-bottom-bar` com offset de toast. | `F-13`, `F-19` | **Alto** | Médio | Baixo |
| **P1.4** | **Remover código/DOM morto e humanizar rótulos de Intervenções:** Excluir `#photo-annotator`, `#scope-strategy-focus` e `#guide-mode-toggle-wrap`; recolher formulário `+ Nova intervenção` em modal/acordeão e traduzir IDs crus (`prow_1`) para nomes humanos; atualizar `DOCUMENTACAO.md`. | `F-01`, `F-04`, `INA01–03` | **Médio-Alto** | Baixo-Médio | Muito Baixo |

### Onda P2 — Workspace Adaptativo Desktop, Tabelas Escaláveis, Modais e i18n (Alto Impacto · Médio-Alto Esforço · Médio Risco)

| ID | Entrega Técnica | Achados Endereçados | Impacto | Esforço | Risco |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **P2.1** | **Layout responsivo Split-Pane Desktop (`max-width: 1320px` em `>= 1100px`):** Implementar grid de 2 colunas em `Escopo`, `Medir` (Planta + Elevação sticky à esquerda; Percurso/Formulário à direita) e `Revisão`, além de grid de cards em `Obras e cômodos` (conforme `redesign-prototype.html`). | `F-09` | **Muito Alto** | Médio-Alto | Médio (requer regressão visual Desktop × Mobile) |
| **P2.2** | **Refatorar aba `Revisão > Medidas` para alta densidade sem rolagem de `15.590 px`:** Adicionar filtro padrão `Coletadas` + toggle `Mostrar pendentes`, busca por parede/elemento, `tabular-nums` e largura total de `1320px` eliminando scroll horizontal no Desktop. | `F-09` | **Alto** | Médio | Baixo |
| **P2.3** | **Sistema único de Modais (`<dialog class="app-modal">`) e alvos `>= 44 px`:** Migrar todos os `window.prompt()`/`window.confirm()` para diálogos assíncronos estilizados por tokens `:root` (compatíveis com `Modo Sol`), padronizar ações `Cancelar / Salvar` nos editores de foto e ampliar checkboxes pequenos para `min-height: 44px`. | `F-14`, `F-18` | **Alto** | Médio-Alto | Médio-Baixo |
| **P2.4** | **Racionalização de ajuda contextual (`i`) e fechamento de cobertura `en-US`:** Reduzir ícones `i` para conceitos técnicos não-óbvios e completar chaves `data-i18n` / `t(...)` nos módulos restantes (com teste automatizado de strings não traduzidas). | `F-12`, `F-15` | **Médio** | Médio | Baixo |

---

> **Status da Auditoria:** Concluída integralmente nas 5 fases solicitadas, com **100% das telas acessíveis capturadas e auditadas em Desktop e Mobile**, todas as evidências salvas em `artifacts/ux-audit/` e **zero modificações** realizadas no código-fonte ou dados da aplicação. Pronta para revisão e aprovação antes do início de qualquer onda de implementação (`P0` → `P2`).
