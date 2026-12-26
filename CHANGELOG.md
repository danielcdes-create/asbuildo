# Changelog

Todas as mudanças relevantes deste projeto são documentadas neste arquivo.

O formato segue [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e o versionamento segue [Semantic Versioning](https://semver.org/lang/pt-BR/).

## [2.3.5] - 2026-12-26

- Isolamento de quantitativos, diagonais e prumos por projeto ativo. Alterações de circulação voltam a exigir revisão do documento congelado.
- Correções de metrologia e conclusão de projetos no núcleo Rust, com assinatura de conclusão compatível com JavaScript.
- Exclusões de fotos preservadas durante merge no Node, proteção contra gravações iniciadas antes da limpeza e encerramento de conexões BLE pendentes.
- Ajustes de retenção de mídia, auditoria MongoDB com cursores, cookies de sessão restritos à política de acesso e janela de graça na rotação.
- Aviso de revisão obrigatória antes de editar um levantamento congelado, rollback em falhas de gravação e relatório da pia com unidade configurada e precisão observada.
- Referência dos achados, verificações e pendências em [Remediação da auditoria v2.3.4](docs/audit/v2.3.4-definitiva/REMEDIACAO.md).

## [2.3.4]

- Rascunhos de leitura são invalidados quando mudam as referências de observação.

## [2.3.3]

- Remediação da auditoria [ASB-01 a ASB-30](docs/audit/v2.3.4-definitiva/CONSOLIDACAO-LEGADO.md).

## [2.3.2] - 2026-12-08

### Security
- **Consentimento/anonimização IA, assinatura OTA RSA-4096 incondicional, rotação de sessão 8h e isolamento Tailscale (`AF-04`, `AF-18`..`AF-21`):**
  - Exigência estrita de consentimento explícito (`ensureAiPhotoConsent()`) antes de enviar diagnósticos para xAI e anonimização por padrão de `obra`, `ambiente` e `intervencao` em `buildAiDiagnosticsPromptPayload`.
  - Verificação incondicional de `manifest_signature` RSA-4096 para `windows-exe` e `android-apk` em `src-tauri/src/http_bridge.rs` e para qualquer manifesto assinado pela chave oficial em `asbuildo-server/src/routes/ota.rs`, staging atômico `.part` no OTA Windows, regeneração automática de `artifacts/checksums.txt` e verificação SHA-256 de `lazyIntegrity` no `sw.js`.
  - Expiração efetiva de 8 h (`SESSION_TOKEN_ROTATION_SECS = 28_800`) em `SessionTokenRing`, discriminador por usuário/IP Tailscale no rate-limit `sync_unauth`, evicção prioritária de buckets não bloqueados em `RateLimiter`, bloqueio `403` de `Tailscale-Funnel-Request` em `/api/health` e estáticos no `dev-server.mjs`, `HOST=127.0.0.1` no `Dockerfile` documentado e varredura proativa de arquivos temporários de câmera no Android (`sweepCameraTempFiles`).

### Fixed
- **Isolamento multi-projeto, metrologia/corte de precisão, sync idempotente 3-vias, RAM `384m`, BLE D9 Pro e UX/A11y WCAG (`AF-01`..`AF-03`, `AF-05`..`AF-17`, `AF-22`..`AF-26`):**
  - Transferência e exclusão atômicas de projetos (`transferSurveyProjectBetweenRooms` / `deleteSurveyProject`) com remapeamento de `ownerStepId`, preservação de assets compartilhados com fotos mantidas e isolamento de `photoDimensions`, `photoOverlays`, `planningZones` e estado documental (`scopeSessionToProjectForExport`).
  - Lista de corte sem duplo desconto de folga, desconto de `2 × thicknessMm` em `base_tampo`, fundo de `6 mm` sem fita de borda, altura útil governada pelo menor `minMm` (`height`/`lining_height`/`stone_underside`), sub-milímetros `0.500`/`-0.500` preservados em `parseUserLinear`, congelamento completo de `frozenSnapshot`, cabeçalho de aptidão/restrições em todas as exportações de fabricação (`Lista de corte`, `Instalação`, `CAD TXT`, `DXF R12`), BOM UTF-8 no CSV, barra de escala gráfica nas plantas SVG e carimbo explícito de imagens IA/sem escala em overlays exportados.
  - Idempotência de `PUT /api/sync/sessions/:id` via `clientMutationId`, `restoredAt` vencendo tombstones remotos na reconciliação 3-vias, espelhamento de `asbuildo*` em `NativeLocalStore`, enxugamento de `frozenSnapshot`/`documentRevisions` em `leanMirrorSession`, persistência 1:1 de `projects[].archived` em MongoDB/Disco, eliminação de pico duplicado de `21,3 MiB` em `join_and_verify_measurement_media_asset` e projeção `{ dataUrl: 0 }` em `--audit-mongo`.
  - Retry de `DEVICE_STATUS` + alerta de unidade `DP 8 != 118` + filtro anti-bounce de 280 ms / guarda de 350 ms na trena BLE; auto-criação do projeto focado ao tocar `Começar medição`, preservação completa de rascunhos não salvos, `@media print` limpo, contraste WCAG AA/1.4.11 (`--control-border`, `.entity-open-pill`, `.survey-project-status[data-status='completed']`), 100% dos alvos interativos `>= 44 px` e nova suíte `test/audit-v232-remediations.test.js`.

## [2.3.1] - 2026-12-08

### Security
- **Isolamento de épocas pós-wipe, câmera Android, assinatura OTA RSA-4096 simétrica e protocolo BLE (`ASB-2026-R2-05`, `07`, `09`, `17`, `18`, `19`, `21`):**
  - Limpeza de `DIRECTORY_PICTURES` em `AsbuildoAndroidBridge.clearPrivateCaches()`, rotação do cookie jar de `NativeHttpBridge` no wipe/troca de origem, retenção estrita de `local_key` Tuya BLE em Rust (`NativeLocalStore` + `wipe_generation`, zero texto plano em `window.localStorage`) e guarda de `sessionEpoch`/`wipeEpoch` nos toasts `Desfazer`, `applyScopeCountChange` e `onAiPipeline`.
  - Assinatura `RSA-4096 PKCS#1 v1.5 SHA-256` (`manifest_signature`) emitida e verificada também em `apk-info.json` (`artifact=android-apk`) e em `asbuildo-server/src/routes/ota.rs`, carregamento de keystore com `X509KeyStorageFlags::EphemeralKeySet` e validação de `apkContentsSigners` ativo.
  - Trava pós-pareamento `markPaired()` em `js/domain/tuyaBle.js` (bloqueando downgrade `0x04`), serialização `connect_lock` + verificação de `expected_epoch` na desconexão BLE, escape `</` + limites de stream em `xaiClient.js`/`dev-server.mjs`, preservação de bucket em `SessionTokenRing` e evicção LRU em `RateLimiter`.

### Fixed
- **Integridade de selo `frozen`/`fab1_*`, metrologia conservadora, paridade Rust/JS, orçamento de RAM `384m` e UX Breeze (`ASB-2026-R2-01`..`04`, `06`, `08`, `10`..`16`, `20`, `22`..`24`):**
  - Escopo de `planningZones` focadas em `computeFabricationContentSignature`, degradação de `technically_verified` sob violação de assinatura e invalidação de `frozen` em todas as famílias de mutadores e reconciliações 3-vias (ativas e inativas, incluindo subchaves granulares de `settings`/`datum`/`workCondition`).
  - `geometricRoleForMeasureId` conservador (`washer_N_*`, `pro_ceiling_panel_*`, `outlet/switch_N_plate_*`, `stone_underside_*`, `basin_*`, `ceiling_*`), dedução contínua de `bbCutMm`, piso `floorTenthMm` na grade `0,1 mm`, calibração de homografia com décimos de milímetro, prumo Pro/focado em `planningZones`, paridade `crates/asbuildo-core` (`_sink_..._[xz]`, `level_*`, obstáculos `proo_sink_*`, `pointFunction`) e consistência entre `DXF`, `CAD TXT`, `PDF A4` e `nicheReport`.
  - Proteção OOM em `MongoStore::get_session_tx(..., include_photo=true)` (filtro `kind` inline + projeção `{ assetId, sha256 }` + `media_download_gate`), streaming em `--audit-mongo`, `totalRoomCount: 0` em obras esvaziadas, remoção pós-journal `.json`+`.meta` em `DiskStore` e desbloqueio da fila FIFO de `PhotoJobManager`.
  - Captura nativa de câmera Android (`file_paths.xml` `<external-files-path>`, `<queries>` `IMAGE_CAPTURE`, `accept="image/*"`), preservação de rascunhos em `2 · Medir` e `1 · Escopo` ao alternar tema/anexar foto, ciclo consistente dos 4 temas, isolamento de fotos cotadas por projeto no PDF A4, restauração de foco em `.review-design-input`/`#report-preview-dialog`, safe-area S23 Ultra (`.measurement-photo-editor[open]`), acessibilidade/i18n `en-US` e sincronização da documentação viva.

## [2.3.0] - 2026-12-07

### Added
- **Design System *Asbuildo — Breeze* 100% offline (`320px–1440px`, Web/PWA + Windows `.exe` + Android `.apk`):**
  - Tipografia `Figtree` variável auto-hospedada, ícones SVG inline (`js/ui/icons.js`), 4 modos de aparência (`Escuro`, `Claro`, `Modo Sol AAA` e `Sistema`), tela cheia com safe-area S23 Ultra, cards `2×3` de objetivo em `1 · Escopo`, destaque de slot ativo e pílulas BLE em `2 · Medir`, cards comparativos mobile (`< 768px`) e modal de Preview A4 PDF (`#report-preview-dialog`) em `3 · Revisar`.

## [2.2.7] - 2026-12-07

### Security
- **Isolamento de fronteira Tailscale/Funnel, `syncToken` nativo, OTA Windows assinado RSA-4096 e BLE GATT (`ASB-2026-02`, `07`, `08`, `09`, `10`, `11`, `22`, `26`):**
  - Bloqueado bypass `SYNC_LAN_MODE` + cookie sob proxy Tailscale/Funnel, exigido `manifest_signature` RSA-PKCS#1v1.5-SHA256 + cabeçalho PE `'MZ'` no OTA Windows `.exe`, redigido `syncToken` do heap WebView (`hasSyncToken`), imposta barreira monotônica `wipe_generation` contra ressurreição pós-wipe, bloqueado downgrade BLE pós-pair (`!= 0x05`) e endurecidos `strip_image_metadata_checked`, anti-SSRF FQDN/IPv4 octal/hex e CSP em relatórios HTML.

### Fixed
- **Integridade de documento selado, metrologia conservadora, sync 3-vias, paridade MongoDB DDL v7, precache LGPL e DAG puro (`ASB-2026-01`, `03`..`06`, `12`..`21`, `23`..`25`, `27`, `28`):**
  - Assinatura determinística `computeFabricationContentSignature` *fail-closed* e invalidação automática em todos os mutadores técnicos; `effectiveSafeMm` conservador (`maxMm` para obstáculos) em cota ao vivo sobre foto, pia, rodapé, lista de corte, CSV/CAD e Rust; desconto de prumo por `maxMagnitudeMm` e bloqueio de `reading1` reprovado; auto-sync `409` com `includePhoto: true`, reconciliação 3-vias de `ceilingPanels`/`proSequence`/`SurveyProject` e não-ressurreição de medidas apagadas com anexos; parser streaming leve xAI + `/ack` de jobs + `mem_limit: 384m`; preservação de `clarifiedPhotos` e `409` em troca de `kind` de asset; DXF R12 binário `ANSI_1252`; precache lazy de `heic-to.js` com `THIRD_PARTY_NOTICES.md` (LGPL-3.0); e DAG `js/domain/` 100% acíclico (`104` módulos, `0` ciclos).

## [2.2.6] - 2026-12-06

### Fixed
- **Equivalência determinística em `stablePhotoJson` e ausência de conflito fantasma pós-troca de instrumento (`P0-09`):**
  - `stablePhotoJson` (`js/domain/photoDimensionMerge.js`) passa a omitir propriedades de objeto com valor `undefined` (idêntico à serialização `JSON.stringify` em `localStorage`/HTTP/MongoDB), e `setMeasureInstrument` (`js/domain/measureField.js`) remove `repeatRuleStatus` via `delete` ao recalcular `finalizeTriple`, impedindo falso `measureConflict` contra o próprio *save* anterior na mesma aba.
- **Preservação do contrato de elemento único `<rect>` em vistas frontais interativas (`P2-13`):**
  - `generateProWallElevationSvg` (`js/domain/proElevationView.js`) substitui a área de toque invisível `<rect>` por `<path class="pev-hit-target">`, mantendo o alvo interativo `>= 44×44 px` sem introduzir retângulos extras dentro de `[data-elevation-element]`.

## [2.2.5] - 2026-12-06

### Fixed
- **Fonte única de verdade, paridade das 6 tipologias e isolamento multi-projeto (`P0-01`..`P0-07`, `P1-01`..`P1-06`, `P1-08`..`P1-09`, `P2-01`..`P2-06`, `P3-01`):**
  - **Paridade das 6 tipologias (`room`, `wall`, `niche`, `sink`, `curtain`, `blind`):** unificados `LINING_HEIGHT_STATIONS` e `STONE_UNDERSIDE_STATIONS` em `openingControl.js`/`geometricIntelligence.js` (destravando envelope vertical e aprovação em `sink`), integrado `criticalTreatmentSize` e travas de `mounting`/`ceiling` em `curtain`/`blind`, habilitado `approveSessionForFabrication` em `room` (`defaultMeasureStepsForReadiness` + guarda `envelopes.applicable`) e agrupado `obstacle_N_left`/`bottom`/`projection` em `listInterferencesFromSession` (destravando aprovação de projetos focados com `obstacleCount >= 1`).
  - **Isolamento estrito entre projetos do mesmo cômodo:** isolado `docRevisionState` (`surveyRevision`, `documentStatus`, `technicalReviewStatus`, `fabricationApproval`, `frozenRevisionId`, `frozenSnapshot`, `documentRevisions`) por projeto em `surveyProjects.js`/`surveyDocument.js`, congelado formalmente `documentStatus: 'frozen'` na aprovação de fabricação, eliminado salto duplo `v1 -> v3` em `reopenSurveyRevision` e escopadas `planningZones`, `collectRuleResults`, `listInterferences`, `listWallPlumbResults` e `listOpeningSquareProofs` pelo projeto ativo.
  - **Consistência metrológica e separação `Pendências` vs. `Alertas`:** `setMeasureInstrument` recalcula `finalizeTriple` ao trocar o instrumento quando as 3 leituras existem (preservando `DG08` em `evaluateRepeatRule`); itens obrigatórios bloqueantes (`recollect`, `unmeasured`, `conflict`) permanecem exclusivamente em `listReviewPendencies`; `auditAndRepairSession` preserva `status: 'ok'` em etapas não numéricas (`recordStepNote`), enquanto `addStepAttachment` não promove etapas numéricas `'pending'`; `exportCadBimJson` higieniza `readings_mm`/`station_mm` em itens não coletados (`later`/`absent`).
- **Reconciliação 3-vias de tombstones e ciclo de vida de UI/Feedback (`P0-08`, `P1-10`..`P1-11`, `P2-07`):**
  - **Álgebra direcional de tombstones (`reconcileSessionRevision` + `libraryController.persist`):** corrigida a reconciliação 3-vias (`inLocal || (!inBase && inRemote)`) para honrar `Desfazer` local em inclinações (`slopeRemovedIds`), zonas de projeto (`planningZoneRemovedIds`), painéis de teto (`ceilingPanelRemovedIds`), itens Pro (`proSequenceRemovedIds`) e projetos (`surveyProjectRemovedIds`) sem ressuscitar réplicas obsoletas na nuvem.
  - **Feedback e limpeza entre projetos/telas:** corrigida exibição de `#copy-msg` ao baixar pacote ZIP pós-troca de projeto, reset completo de filtros/rascunhos/`closePhotoOverlayEditors()` ao alternar projeto no mesmo cômodo, sincronização automática de `#panel-settings` em import/sync/wipe e adição de `pushSessionSnapshot` + toast `"Desfazer"` na remoção de inclinações e zonas.
- **Qualidade visual de SVGs/PDF, temas (`Escuro`/`Claro`/`Modo sol`) e ergonomia mobile `320px`/`390px`/`1440px` (`P1-12`..`P1-14`, `P2-08`..`P2-10`):**
  - Eliminadas todas as colisões de rótulos SVG nas vistas frontal/perfil (`"0 · esquerda / piso"`, `"L mín."`, `"E1"`, `"+Y"`/`"+X"` e `Delta x`), omitida dinamicamente a coluna derivada `Delta` quando `hasAnyDesignMm === false` no PDF, reorganizada `.app-topbar` em `320×844` (`0` overflow horizontal), corrigidos contrastes AA em `Claro`/`Modo sol` (incluindo `color-scheme: dark` em `:root` e seletor `button.secondary:not([aria-checked='true'])...`) e padronizados alvos interativos `>= 44×44 px` sem afetar `.sr-only`/`.sr-only-action`.
- **Paridade Rust (`asbuildo-core` / `asbuildo-server`), MongoDB DDL v7 e Android (`P1-07`, `P1-16`, `P2-11`..`P2-12`, `P3-02`..`P3-03`):**
  - Alinhados `hydrate_session`, `normalize_survey_projects` e `lean_mirror_session` (`measureConflicts` variants) em `crates/asbuildo-core/src/session.rs`, incluído `js/themeBoot.js` em `asbuildo-server/src/services/pwa_builder.rs`, espelhados os campos opcionais de `surveyProjectSchema` entre `scripts/ensure-mongo.mjs` e `asbuildo-server/src/mongo_docs.rs`, e limpa `SharedPreferences("asbuildo_ui_prefs")` em `AsbuildoAndroidBridge.clearPrivateCaches()`.

### Added
- Suítes permanentes de regressão matricial cobrindo as 6 tipologias × todos os formatos de exportação (`test/v225-definitive-audit.test.js`) e `320px`/`390px`/`1440px` × `Escuro`/`Claro`/`Modo sol` × `pt-BR`/`en-US` + SVGs/PDF/Undo em Playwright (`test/v225-definitive-audit-browser.test.js`).

## [2.2.4] - 2026-12-05

### Added
- **Seletor de tema `Sistema / Claro / Escuro` no cabeçalho e em `Ajustes`:**
  - Adicionado botão de alternância rápida `#btn-theme-toggle` no topo (ao lado de `⚙` e `?`) e controle segmentado de 3 opções (`Sistema` / `Claro` / `Escuro`, `role="radiogroup"`) em `Ajustes › Campo e tela`, preservando `Modo sol` para alto contraste + fonte ampliada sob luz direta.
  - Suporte completo a `prefers-color-scheme` com atualização ao vivo quando o tema do sistema operacional muda e sincronização automática da paleta clara/escura em todas as vistas SVG (`isLightThemeActive`).

### Fixed
- **Eliminação do flash escuro → claro na abertura do app (Web/PWA, Android APK e Windows `.exe`):**
  - Criado script síncrono pré-pintura `js/themeBoot.js` carregado em `<head>` (compatível com CSP `script-src 'self'` e precache PWA) que aplica `data-theme`, `sun-mode` e `<meta name="theme-color">` antes do primeiro frame.
  - Sincronização nativa em `MainActivity.kt` / `AsbuildoAndroidBridge.kt` (`SharedPreferences` + fallback de migração única de `kv_store.json`, `values/colors.xml` e `values-night/colors.xml`, fundo da `Activity`/`WebView` e cor dos ícones das barras do sistema) e em `src-tauri/src/lib.rs` (`asbuildo_set_window_theme` + aplicação no `setup` da janela desktop).
  - Escolher `Escuro` ou `Sistema` desativa automaticamente o legado `Modo sol` para impedir que a tela permaneça travada em branco.

## [2.2.3] - 2026-12-05

### Fixed
- **Ação `"Manter referência"` e hierarquia visual de botões em `3 · Revisar` (`Alertas`):**
  - `acknowledgeReviewAlert` (`js/domain/measureField.js`) passa a registrar assinatura determinística (`alertAcknowledgedSignature` + `alertAcknowledgedAt`) em `MeasureEntry` sem poluir `notes`, aplicando `acceptSpreadMeasure` e reconhecendo `spread_accepted` em um único clique quando a etapa vem de `recollect`.
  - `listReviewAlerts` e o KPI `COM ALERTA` em `3 · Revisar › Medidas` permanecem sincronizados 1:1, ocultando `#review-alerts` quando todos os alertas são resolvidos, preservando o aceite em `localStorage`/arquivo de sessão, exibindo *toast* reversível com **Desfazer** e reativando alertas automaticamente caso novas leituras ou `designMm` sejam editados.
  - Corrigido o estilo do botão destrutivo `"Descartar leitura"` (`ghost-danger btn-compact`, além da definição de `button.ghost` em `css/styles.css`), eliminando o destaque em azul sólido primário sobre a ação destrutiva.
- **Auditoria e recalibração transversal de tolerâncias em todas as coletas:**
  - **Desvio de prumo (`plumb` / `wall_plumb_*` / `pro_wall_*_plumb`):** recalibrado de `2 mm/m` / `10 mm` para **`5 mm/m` (`1:200`) e `15 mm` absolutos** como referência prática *as-built* de marcenaria/interiores (mantendo orientação informativa de compensação/arremate a partir de `> 5 mm` sem abrir falso alerta de erro, e corrigindo mensagem dimensional em `audit.js` quando `H` não é informado).
  - **Largura livre de porta existente (`door_N_width`):** removido o gatilho automático `< 800 mm` (NBR 9050) de `out_of_reference` para não classificar portas residenciais padrão (`600`/`700 mm`) como erro de medição (mantendo comparação opt-in contra `designMm`).
  - **Variação entre estações (`width_1..3`, `height_1..3`), planicidade 3×3 (`flatness_1..9`) e perímetro retangular (`perimeter.js`):** recalibrados os gatilhos de diagnóstico para `> 5 mm` (largura, altura e planicidade, com `high >= 10 mm` na malha) e `max(15 mm, 3 × base)` no fechamento de 4 paredes legadas, eliminando ruído normal de textura de reboco e mira manual a laser.

## [2.2.2] - 2026-12-05

### Fixed
- **Isolamento de `notes`, `station_mm`, prumo opcional, `instrument` e fotos em `2 · Medir` (Bloco A, itens 1–6):**
  - *Blur* síncrono de IME/controle focado (`commitFocusedMeasureControlBlur`), `autocomplete="off"` em `#measure-notes`, carimbo estrito `data-measure-id` / `data-session-id` (fail-closed) em todos os campos de formulário e extras de ofício e validação de identidade de medida em `onStorageSync` / `pushActiveToSync`, eliminando duplicação de `notes` para o passo seguinte e deslocamento de `station_mm` entre estações.
  - Validação imediata durante a digitação em `#station-mm` (`validateStationCoordinate` + `#station-mm-warning`) para cotas acima da menor dimensão medida ou fora da faixa esperada de estação.
  - Exposição e persistência atômica dos campos opcionais do prumo (`effectiveHeightMm` / `plumbBaseHeightMm`, `positionXMm`, `startHeightMm` e `endHeightMm`) em qualquer fluxo `Avançar -> Voltar -> editar -> Avançar` (inclusive quando `r1..r3` permanecem inalterados).
  - Persistência aderente de `session.lastInstrument` entre etapas (inclusive após etapas qualitativas sem chips como `electrical_function`), sincronização automática de `acquisitionCriterion.instrument` em `setMeasureInstrument` e aviso explícito `#instrument-missing-hint` quando não selecionado.
  - Limpeza completa de metadados derivados (`adoptionMethod`, `adoptionReason`, `adoptedValueMm`, `acquisitionCriterion`, `repeatRuleStatus` e estatísticas) ao descartar/refazer leituras ou auditar pontos não coletados (`not_collected` / `not_applicable`), impedindo metadados fantasmas no JSON/CSV.
  - Invalidação automática de `captureContext` ao mudar `currentStepId`/`stepIndex`/`guideListSubview`, botão dedicado `#btn-step-wide-photo` ("Foto geral do ambiente") em `2 · Medir` sem resetar `guideListSubview`, sincronização de `#photo-lightbox-bind` ao navegar slides Prev/Next, merge 3-way de `widePhotos[i].stepId` em `evidencePhotoMerge.js` e reatribuição de etapa no editor de fotos cotadas (`reassignMeasurementPhotoStep`).
- **Integridade de `medidas.csv`, `cad-bim.txt`, `cad-bim.json`, ZIP e `safe_mm` conservador (Bloco B, itens 7–11):**
  - Buffer contíguo único, época MS-DOS segura em `UTC−03:00` e atributo externo `0x20` em `surveyZip.js`, asserção de payload não vazio, janela de `60 s` para `URL.revokeObjectURL` e escrita truncada/sincronizada (`"wt"` + `fd.sync()` + checagem `statSize`) em `AsbuildoAndroidBridge.kt` / `src-tauri/src/lib.rs`, impedindo `medidas.csv` vazio ou `cad-bim.txt` truncado.
  - Inclusão de projetos focados (`target_<projId>::plumb` e `baseboard_*`) em `wall_plumbs` / `wall_baseboards` (`cad-bim.json`) e `# wall_plumb_panels` / `# wall_baseboards_pro` (`cad-bim.txt`), com marcador explícito de fim `# end_of_cad_bim`.
  - Alinhamento de `safe_mm` / `safe` à regra conservadora por papel geométrico (`effectiveSafeMm`: mínimo em `clearance`, máximo em `obstacle_extent`, maior magnitude em `geometric_deviation`) no CSV, `cad-bim.txt` e `cad-bim.json` (preservando `legacy_min_mm` no JSON).
  - Exibição explícita do sinal e sentido do desaprumo (`+` avanço `+Z` / `−` recuo `−Z`) em `relatorio.txt`, `conferencia-do-levantamento.txt`, `cad-bim.txt` e PDF.
- **Validação de diagonais ausentes, coerência de aprovação, síntese IA em pt-BR e PDF (Bloco C, itens 12–15):**
  - Supressão de `rectangle_diagonal_hypothesis` quando `diagonal_a` e `diagonal_b` não possuem leituras coletadas (`not_collected`).
  - Preservação de `clearanceSpecified: false` na reidratação de `settings`, bloqueio de `ceiling === 'planned'` para fabricação e explicitação de escopo/condicionantes (`approvalScope`, `fitMode` e `conditions`) em `APROVADA PARA FABRICAÇÃO` quando `ceiling === 'unknown'`, folga `0 mm`, lista de corte vazia ou diagonais ausentes.
  - Payload humanizado em português e sanitização determinística (`sanitizeAiSynthesisText` em JS e `sanitize_pt` em `asbuildo-server`) eliminando termos em inglês e chaves cruas de código na síntese executiva (`ai_synthesis`).
  - Padronização de fuso horário local com offset explícito (`Início da coleta` vs. `Emissão da revisão`), ampliação de `viewBox`/margem superior + `break-inside: avoid` no croqui frontal protegendo o rótulo `"Teto"`, omissão da coluna `Incerteza est. (U95)` quando `not_evaluated` em todas as linhas (com nota explicativa) e numeração uniforme `"Ponto elétrico 1 — ..."`.

## [2.2.1] - 2026-12-05

### Fixed
- **Glifo `Δ` em branco no relatório PDF:** substituído `(Δ)` por `(Delta)` na introdução da seção `Medidas`, `<th>Δ</th>` por `<th>Delta</th>` nos cabeçalhos de tabela e adicionada sanitização `sanitizePdfDeltaGlyphs()` cobrindo qualquer `Δ` (`U+0394`/`U+2206`, incluindo `ΔX`/`ΔY`) em `buildIllustratedReportHtml()`, com pilha de fontes Unicode reforçada (`Noto Sans`, `Liberation Sans`, `DejaVu Sans`).
- **Alinhamento de `aptForInstallation` e `validatedForInstallation` pós-aprovação:** para tipologias sem etapa independente de assinatura de instalação (`wall`, `niche`, `sink`, `room`), a aprovação formal de fabricação sincroniza `envelopes.validatedForInstallation` (`status: "validated"`, dimensões do envelope validado e `blockers: []`) e `readiness.aptForInstallation: true`, preservando bloqueios físicos reais (como datum ausente) e o controle explícito de `installationVerified` em `curtain`/`blind`.
- **Reabertura via `"Nova revisão (vN+1)"` em documentos `frozen`:** exposta na aba `3 · Revisar` a ação explícita `"Nova revisão (v2)"` (e no botão de revisão documental) quando `validation.process.document === "frozen"`, abrindo um ciclo editável (`surveyRevision + 1`, `document: "draft"`) com arquivamento/rastreabilidade da revisão congelada anterior em `previousFrozenRevision` e `documentRevisions` (e exportação em `cad-bim.json`). Também exposto o campo `ceiling` na aba `1 · Escopo` para projetos focados junto a `datum.originNote` e `notes`.
- **Binding isolado de `station_mm` nas alturas (`height_1`, `height_2`, `height_3`):** carimbados `data-measure-id` e `data-session-id` em `#measure-trade-extras` e inputs extras, com roteamento explícito em `onTradeExtraChangeDom(ev)` e flush de `#station-mm` no autosave, impedindo vazamento da estação da borda esquerda para `height_2` deixando `height_1` nulo.
- **Cabeçalho `tipo de visita: preliminar` em sessões aprovadas:** no PDF e TXT, quando `technicallyVerified === true && fabricationReady === true`, o texto passa a exibir `(visita de origem preliminar; aptidão liberada mediante revisão técnica aprovada)`, eliminando contradição direta com o selo `APROVADA PARA FABRICAÇÃO`.
- **Estabilidade de reabertura e merge multi-aba:** removida função residual `intersectAxisIntervals` do retorno de `evaluateGeometricEnvelopes` (que causava `DataCloneError` ao clonar snapshots com `structuredClone`) e corrigido `sessionMerge.js` para não ressuscitar `fabricationApproval` antigo de `v1` ao mesclar uma revisão `v2` reaberta (`fabricationApproval: null`), preservando `aiDiagnostics` pós-aprovação ao isolar `validatedForInstallation` do digest físico em `technicalDiagnostics.js`.

### Changed
- **Cobertura `// @ts-check` em 100% do grafo ESM (`177/177` arquivos):** concluída a migração estrita em todos os 65 arquivos remanescentes de `js/app/`, `js/ui/`, `js/domain/` e `sw.js`, com `npm run typecheck` (`jsconfig.check.json`) passando com `0` erros e guarda permanente em `test/lint-gate.test.js`.

## [2.2.0] - 2026-12-04

### Security
- **Proteção contra DNS Rebinding e CSRF cross-site (`AUDIT-03`):** validação estrita do cabeçalho `Host` em todas as rotas HTTP (`loopback`, IP literal RFC 1918 apenas em modo LAN ou FQDN `.ts.net` válido) e restrição da exceção `Sec-Fetch-Mode: navigate` cross-site exclusivamente a `GET`/`HEAD`.
- **Endurecimento de autenticação Tailscale Serve (`AUDIT-04`):** validação RFC 1123 de `>= 4` rótulos em `*.ts.net`, bloqueio de `X-Forwarded-For` proveniente de IPs fora de loopback/CGNAT Tailscale e suporte a pinning opcional via `ASBUILDO_TAILSCALE_HOST` e `ASBUILDO_TAILSCALE_ALLOWED_USERS`.
- **Rate limit anti-força-bruta e isolamento de cookies (`AUDIT-11`):** eliminação de evasão por cookies múltiplos em `rate_limit_subject_key_verified`, teto rígido de `2048` buckets ativos e aplicação de `429 Too Many Requests` sobre falhas `401` repetidas em `/api/sync/*`.
- **Privacidade Android, ponte Tauri e CSP (`AUDIT-09`, `AUDIT-15`):** `android:allowBackup="false"` e `android:fullBackupContent="false"` em `AndroidManifest.xml`, regras `-keep` para `AsbuildoAndroidBridge` no R8/ProGuard, remoção de `relatorio-ativo.html` efêmero em disco, teto de `32 MiB` em `NativeHttpBridge::execute`, `<meta http-equiv="Content-Security-Policy">` no relatório HTML ilustrado, `frame-ancestors 'none'; form-action 'self'` em `tauri.conf.json` e bloqueio de worktree Git suja por padrão em `scripts/build-android.ps1`.
- **Privacidade e governança em IA (`AUDIT-08`, `AUDIT-12`, `AUDIT-18`):** remoção losslessly de metadados EXIF/tEXt antes do envio de fotos cotadas ao xAI Imagine, bloqueio de fotos marcadas com `syncExcluded`, anonimização de `workName` quando sem consentimento prévio de fotos + `loadSyncToken()` antes de `/api/ai/diagnostics`, cláusula explícita anti-*prompt-injection* e sanitização de URLs em erros de rede upstream (`without_url()`).
- **Supply chain CI/CD e governança de pacotes (`AUDIT-19`, `AUDIT-21`):** pinagem de todas as GitHub Actions por SHA completo de commit, filtro `event == "push"` na deduplicação de artefatos de release e `publish = false` em todos os crates Cargo.

### Fixed
- **Preservação integral de fotos em conflitos `409 VERSION_CONFLICT` (`AUDIT-01`):** `putSyncSession` passa a buscar `?includePhoto=1` sob `withSessionCookieRefresh` e aplicar `mediaSyncMode: 'merge'` no retry, impedindo poda acidental de fotos enviadas por outro dispositivo e mantendo `syncBases` íntegro.
- **Fim do loop infinito de re-upload em `measurementPhotoController.resumePending()` (`AUDIT-02`):** preservação de estados terminais (`failed`) gravados no IndexedDB, classificação terminal para erros definitivos (`4xx`, `404`/`410`, foto removida ou limite de versões) e guarda contra exclusão concorrente.
- **Recuperação pós-restart e proteção contra OOM na fila de fotos cotadas (`AUDIT-05`, `AUDIT-06`):** leitura de corpo serializada sob `media_upload_gate`, teto de fila pendente (`429`), reconciliação de jobs pré-restart (`sending -> outcome_unknown` removendo `.source`, prazos `ready` restaurados e retomada de `queued` sem deadlock `409`) e escrita atômica de `.result`.
- **Integridade referencial e índices no MongoDB Atlas (`AUDIT-07`, `AUDIT-13`, `AUDIT-14`):** correção do fallback de exclusão em `projects` de `"rooms.id"` para `"rooms.sessionId"` com índice dedicado (`projects_room_sessionId`), índice composto `snapshots_active_saved`, índice TTL de 7 dias em `sessionMutationGuards`, projeção enxuta `{ assetId: 1, sha256: 1 }`, limite de `200` perfis customizados (`256 KiB`), bloqueio de colisão case-insensitive NTFS em disco, limpeza de rasters em snapshots locais e correção de 3 fatias UTF-8 em Rust.
- **Transições de estado, Modo Sol WCAG e acessibilidade (`AUDIT-10`, `AUDIT-16`, `AUDIT-17`, `AUDIT-20`):** guardas de `wipeEpoch` em `pushActiveToSync`/`pullFromSync`/timers e geração atômica `save_config_if_unwiped` em `NativeLocalStore`, hidratação `camelCase` de `syncToken` na ponte Tauri, vínculo correto de `setup_photos` via `resolveActiveGuideStep`, contraste WCAG AA no Modo Sol (`var(--warn)` / `var(--danger)` e `--state-na: #8494ab`), alvos táteis `>= 44px`, `aria-labelledby` em `promptDialog`, travas *double-submit* em Sync/Backup/OTA e ancoragem de `/api/` ao escopo do Service Worker.

### Added
- Documentação arquitetural e operacional consolidada: `LICENSE`, `CHANGELOG.md`, `docs/architecture.md`, `docs/runbook.md`, ADRs `0001`–`0004` em `docs/adr/` e relatório de auditoria adversarial [incorporado à consolidação](docs/audit/v2.3.4-definitiva/CONSOLIDACAO-LEGADO.md).

## [2.1.19] - 2026-12-04

### Fixed
- Propagação integral de revisão técnica aprovada e liberação para fabricação (`frozen` + `technicallyVerified: true`) em `cad-bim.json`, `relatorio.txt`, `conferencia-do-levantamento.txt` e PDF (`NT-ASB-ENG-2026-12-03`).
- Preservação sub-milimétrica (`0,4 mm`) na lista de corte, persistência de `aiDiagnostics` pós-aprovação administrativa e omissão coerente de `planta.dxf` quando dispensada pelo escopo.

## [2.1.18] - 2026-12-04

### Changed
- Padronização de seções recolhíveis (`Progressive Disclosure`) iniciando fechadas por padrão em todas as sub-abas de `3 · Revisar`, com isolamento de botões de ajuda `i` e preservação de estado aberto durante interações internas.

## [2.1.17] - 2026-12-03

### Changed
- Opcionalidade canônica de refinamentos geométricos (`plumb`, diagonais, malha `3×3`, regularidade e nível de apoio), detecção de divergência sistemática de diagonais (`geometric_mismatch`) e separação entre `Pendências` e `Alertas` na Revisão (`NT-ASB-ENG-2026-12-01` Rev. 2).

## [2.1.16] - 2026-12-01

### Changed
- Auditoria profunda de higiene estática em Rust/Tauri/Frontend: cobertura `@ts-check` estrita ampliada, regras ESLint elevadas a erro, unificação `asbuildo_core::tuya_ble` e remoção de artefatos transitórios.
