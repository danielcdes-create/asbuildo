# Auditoria de coerência do motor — 2026-10-03

**Remediação:** M02, M03 e M04 foram corrigidos no código que acompanha este registro. A matriz e o veredito abaixo ficam como o achado da passagem e não entram na fila. A fila aberta continua [PLANO-PENDENCIAS.md](./PLANO-PENDENCIAS.md) (NT-MEDIA). Corpo, projeção, largura externa e espessura de arremate publicam o máximo observado ao lado do mínimo legado. Uma cadeia de paredes partida não assume junta na origem. Os 28 avisos `defaultFace` desta passagem foram fechados depois, ao tirar o carimbo das cotas que a regra já recusa; a matriz abaixo continua a contar WARN=28.

Esta ata é o registro de uma passagem nova. Mede o motor que está no disco e não substitui [PLANO-PENDENCIAS.md](./PLANO-PENDENCIAS.md). Não edita [CONTRATOS-OPERACIONAIS.md](./CONTRATOS-OPERACIONAIS.md). Não reescreve o corpo de [AUDITORIA-ADVERSARIAL-2026-10-03.md](./AUDITORIA-ADVERSARIAL-2026-10-03.md) nem o veredito de 27/09. A fila de execução continua um único item: NT-MEDIA (`clar_fed614e2-07e4-47c9-a81c-78b301c5b916` na sessão `sess_1789684565338_jfga7qq`). `clar_90812508` continua `missing_media`. Nenhum dos dois vira ID de execução.

HEAD commitado: `cc7151c58317d626fb11d6aab32dacbdd0e02888` (`cc7151c`, 27/09/2026). A primeira linha da sonda repete `TREE measured=working-copy HEAD=cc7151c58317d626fb11d6aab32dacbdd0e02888 schema=9`. A sonda importou as funções do disco. Não executou o blob de `cc7151c`. O patch F03 ainda não está commitado. Os resultados abaixo são da cópia de trabalho.

Caminhos sujos no início da passagem, e ainda sujos depois dela:

- `js/domain/export.js`
- `js/domain/floorPlanLayout.js`
- `js/domain/proElevationView.js`
- `js/domain/validationEngine.js`
- `sw-precache.js`
- `docs/AUDITORIA-ADVERSARIAL-2026-10-03.md` (não rastreado)
- `test/f03-01-08.test.js` (não rastreado)

O diff desses cinco ficheiros de código, medido no início, é 82 inserções e 8 apagamentos. Esta ata entra a mais, como ficheiro novo. O precache no disco, caso `precache-version`, é `7462b6498035d3f7`. O blob do mesmo ficheiro em `cc7151c` é `eb880f7e25c21ece`. Esta passagem não regenerou o precache e não fez commit nem push.

## Método

Cada número e cada booleano da matriz nomeia a função shipped, a entrada e o resultado. O trio está em `probe-motor.log`. A sonda faz `import` de `js/domain` no disco. Nenhuma fórmula foi reescrita no lugar do app. Os desenhos citados são o SVG que as funções devolvem. O DOM de `js/ui/reviewPanels.js` não correu no browser. A sonda repetiu o ramo desse ficheiro: com `kind === 'room'` chama `listCatalogElevationSlots` e `generateCatalogWallElevationSvg` em cada slot com `mm`; o slot `{ mm: env.lengthMm }` só existe quando `kind !== 'room'`.

Escala: P0 publica um milímetro rotulado que nenhuma leitura gravou. P1 publica o extremo errado, ou uma geometria que uma escala ou um CAD pode mandar para a serra. P2 é furo de posição, de cadeia ou de fricção, sem milímetro falso na cota.

## Cobertura por superfície

| Superfície | Função shipped e caso | Estado nesta cópia |
| --- | --- | --- |
| Schema e grade | `SESSION_SCHEMA_VERSION` (`schema-9`), `hydrateSession` (`hydrate-schema`), `roundMm` (`grid-100.04`), `recordTripleMeasure` (`grid-100.06`) | Sustentada |
| `safeMm` | `recordTripleMeasure` (`safe-never-rises-obstacle`, `grid-100.06`) e a publicação de `publish-occupancy` | Sustentada: o seguro não sobe acima do mínimo |
| Papel e referência conservadora | `geometricRoleForMeasureId`, `conservativeReferenceMm` | Sustentada na família já fechada (F03-02, F03-03, F03-04, F03-08, AUD-04, AUD-09). Diverge em M02 e M03 |
| Planta e DXF do retângulo | `buildFloorPlanLayout`, `exportDxfR12` (`chain-opposite`, `aud01-na`, `rectangle-threshold`, `chain-wall1-and-4`) | A profundidade não medida não vira LINE. A cadeia parede 1 + parede 4 é M04 |
| Perfil do cômodo | `resolveReviewDrawingEnvelope`, `generateCatalogProfileSvg` (`depth-unmeasured`, `depth-width1`, `depth-control-wall2`) | Sustentada: profundidade nula, perfil vazio |
| Frontal do cômodo | `listCatalogElevationSlots`, `generateCatalogWallElevationSvg` (`front-room-slots`) | Sustentada: aria `4.000 mm` e `4.100 mm`. `has4050` false. O caso `front-average` não é o caller do cômodo |
| Perfil Pro | `generateProWallProfileSvg` (`pro-profile-90`, `pro-profile-45`) | Sustentada |
| Vão × anfitriã | `exportDxfR12`, `walkProSequence`, `listOpeningWallRuns` (`dxf-opening-outside`, `dxf-opening-inside`, `medir-door-not-line`) | Sustentada |
| Conflito | `mergeMeasureRevisions` e os exports (`conflict-null-2`) | Sustentada |
| Fecho Pro | `walkProSequence`, `generateProFloorPlanSvg`, `exportHumanReport`, `runSessionAudit` (`pro-ccw-close`, `pro-cw-close`, `pro-gap-fail`, `pro-turn-fail`, `pro-gap-element`) | Sustentada. O vão linear e a soma de giros falham em voz alta |
| Visita final | `evaluateProcessStates` (`fabrication-final`), `publishedFinishedHeightMm` (`finished-height`) | Sustentada |
| Lotes de estado | `acceptSpreadMeasure`, `archiveSurveyProject`, `updateSurveyProject`, `insertProWallAfter`, `deleteSessionFromLibrary`, `deleteLibraryProject`, `writeSessionBody`, `projectMeasureId` | Sustentados nos casos da recontagem |
| Catálogo × publicação | `buildStepsForType` (`catalog-text`, `role-mismatches`) e `publish-occupancy`, `report-occupancy` | Diverge: M02 e M03 |
| Documentos canónicos | leitura de README, `docs/README`, DOCUMENTACAO, PLANO-PENDENCIAS, PLANO-VIGENTE, DIVIDAS-RESIDUAIS, CONTRATOS (`docs-queue`) | Seis ficheiros nomeiam NT-MEDIA. CONTRATOS não contém o token |
| Mongo | `splitSessionForMongo` (`mongo-strip-2`), `COLLECTIONS` (`mongo-collections`), `npm run mongo:audit` | A faixa de mídia devolve `ok: false`. Isso não fecha NT-MEDIA |
| DOM da revisão, browser, primeiro paint, leitor de ecrã | — | Não sondados |

## Consistência com os contratos vigentes

| Contrato | Caso | Leitura |
| --- | --- | --- |
| Schema de sessão 9 | `schema-9` devolve 9. `hydrate-schema` devolve schema 9 e as-built 1000 | Concorda |
| Grade 0,1 mm | `roundMm`: 100,04 → 100; 100,05 → 100,1; 100,14 → 100,1. `recordTripleMeasure` de 100,06/100,06/100,06 grava leitura, as-built e seguro 100,1. `safeAboveMin` false | Concorda |
| `safeMm` não sobe acima do mínimo | Viga `beam_1_width` 800/820/900: papel `obstacle_extent`, seguro 800, referência 900, `safeAboveMin` false. Em toda a linha de `publish-occupancy` o seguro é o mínimo | Concorda. O legado fica no mínimo mesmo quando a referência conservadora é o máximo |
| Papel: vão no mínimo, ocupação no máximo | Família fechada abaixo. Corpo, projeção e espessura externa em M02 e M03 | Concorda na família fechada. Diverge em M02 e M03 |
| Conflito anula as-built, seguro e estatística | `conflict-null-2`: CSV com status `conflict` e colunas de as-built, seguro, mínimo, máximo, média e referência vazias. JSON com esses campos `null`, leituras `[null, null, null]`. `layoutHasWall1` false, `dxfHasP1` false, as-built vivo `null`. O kind `min_observed` com `valueMm` null não é milímetro | Concorda |
| Planta, DXF e perfil não inventam milímetro em eixo não medido | Paredes 4000 / ausente / 4100 / ausente e teto 2600: `depthMm` null, perfil vazio, `has4100label` false. A planta é polilinha, `fitErrorMm` null, só a parede 1 de x 0, y 0 a x 4000, y 0, um LINE, `hasMinus4100` false, `svgHas8100` false. O TEXT ainda leva o as-built 4100 da parede 3, que é leitura. A frontal do cômodo, `front-room-slots`, rotula 4.000 mm e 4.100 mm; `has4050` false no SVG, no perfil e no DXF | Concorda no perfil, na planta e na frontal do cômodo. O envelope guarda `lengthMm` 4050 e esse número não é o rótulo desenhado |
| Vão × anfitriã | Porta com deslocamento 2000, largura 800, anfitriã 1000: aviso começa por `Deslocamento (2000 mm) maior que a parede-anfitri`, `runOk` false, `runDelta` 1800, DXF com WALLS e sem OPENINGS, `hasMinus800` false, `planningReady` false, status `draft`. A mesma porta com deslocamento 100 emite OPENINGS, `lineCount` 2. No Medir, `door_1_width` 800 no retângulo 4000/3000 dá quatro LINE e `hasOpenings` false | Concorda |
| Fecho Pro | `pro-ccw-close`: quatro giros de 90° à esquerda, `closeGapMm` 0, `signedTurnDeg` 360, `turnSumErrorDeg` 0, `routeIsCcw` true, sem achados `pro_`. `pro-cw-close`: `signedTurnDeg` -360, `routeIsCcw` false, código `pro_route_clockwise`. `pro-gap-fail`: paredes 4000/3000/4000/2000, `closeGapMm` 1000, `toleranceMm` 52, `perimeterMm` 13000, `gapExceeds` true, `areaMm2` null, `turnSumOk` true, códigos `pro_` vazios. O relatório diz `Fechamento: desvio 1000 mm (tolerância 52 mm) — CONFIRA`. `pro-gap-element`: `gapElement` true. `pro-turn-fail`: último giro 87 à esquerda, `closeGapMm` 0, `toleranceMm` 56, `perimeterMm` 14000, `signedTurnDeg` 357, `turnSumErrorDeg` 3, `turnSumOk` false, `tolDeg` 2, código `pro_turn_sum`. A mensagem cita 357° e ±2°. O relatório diz `Fechamento: desvio 0 mm (tolerância 56 mm) — OK`. `turnElement` false | Concorda. Com perímetro 13000 a tolerância devolvida é 52 e o desvio 1000 fica CONFIRA, com `areaMm2` null. Com perímetro 14000 a tolerância é 56, o desvio 0 fica OK, e o erro de giro 3, acima de `tolDeg` 2, emite `pro_turn_sum` sem desfazer o fecho linear. O horário emite `pro_route_clockwise` |
| Visita `final` com `fabricationReady` falso | Documento congelado e revisão aprovada: `fabricationReady` false, `technicallyVerified` false, `canApprove` false, `surveyTypeIsNotVerification` true. `publishedFinishedHeightMm(2600)` com espessura 20 devolve 2600 | Concorda |

## Veredito

Nesta cópia de trabalho não há P0. O cômodo (`kind` `room`) desenha a frontal por parede medida. Caso `front-room-slots`: `listCatalogElevationSlots` devolve dois slots, `wall_1_length` com `mm` 4000 e `wall_3_length` com `mm` 4100. `generateCatalogWallElevationSvg` rotula `Vista frontal Parede 1: 4.000 mm × 2.600 mm` e `Vista frontal Parede 3: 4.100 mm × 2.600 mm`. `has4050` é false nesses SVG, no perfil e no DXF (`dxfHas4050` false, `profileHas4050` false, `profileEmpty` true). `resolveProjectEnvelope` devolve `lengthMm` 4050. Esse número só seria o `mm` do desenho no ramo `kind !== 'room'`. Aqui `roomPath` é true. O caso `front-average` passou `env.lengthMm` num único slot, e esse slot não é o caller do cômodo. M01 sai da matriz.

Permanecem M02 e M03, que publicam o extremo errado ou uma coluna conservadora vazia, e M04, que supõe a junta com a cadeia partida. Os resultados maus de F03-01 a F03-08 não se reproduzem nesta cópia. Esses IDs não voltam à fila. O corpo da ata de 03/10 continua a descrever o HEAD, que esta passagem não reexecutou. O patch que está no disco não está commitado.

A fila de execução continua NT-MEDIA.

## Matriz de achados novos

M01 foi retirado depois de `front-room-slots`. A matriz que fica é M02, M03 e M04.

| ID | Sev. | Função shipped | Entrada | Resultado observado | Contrato |
| --- | --- | --- | --- | --- | --- |
| M02 | P1 | `geometricRoleForMeasureId` + `conservativeReferenceMm` + `exportMeasuresCsv` + `exportCadBimJson` + `formatSafeReadingLine` + `buildStepsForType` | Caso `publish-occupancy`, com o texto em `catalog-text` e `role-mismatches`. Relatório em `report-occupancy`: `hasDoNotUseMin` false | Papel `clearance`, referência `min_observed`, status `recollect`, `sampleMode` `repeat`, as-built null. O seguro, o CSV e o JSON publicam o mínimo. O máximo é outra leitura. A linha de seguro é só `Seguro (mínimo legado): N mm` | O texto do catálogo descreve corpo ou projeção. A coluna conservadora publica o mínimo. Uma escala que siga essa coluna corta aquém do corpo medido |
| M03 | P1 | As mesmas funções de M02 | As mesmas sondas, ids de espessura e de largura externa | Papel `other`, `refKind` `none`, referência CSV vazia, referência JSON null. O seguro é o mínimo. O máximo é outra leitura | A coluna conservadora sai vazia e o seguro legado mostra o mínimo, contra um máximo medido |
| M04 | P2 | `buildFloorPlanLayout` | Paredes 4000 / ausente / ausente / 3000. Caso `chain-wall1-and-4` | `fitErrorMm` null. Parede 1 de x 0, y 0 até x 4000, y 0. Parede 4 de x 0, y 0 até x 0, y -3000. Limites com largura 4000 e altura 3000 | Os comprimentos são as leituras. A junta na origem é suposta com a cadeia partida. Não há milímetro falso na cota |

### M02 — corpo e projeção no mínimo

Todas as linhas: status `recollect`, `sampleMode` `repeat`, as-built null, papel `clearance`, referência `min_observed`. CSV e JSON repetem o mínimo na referência e no seguro. O relatório humano não leva a frase de não usar o mínimo (`hasDoNotUseMin` false em `report-occupancy`, leituras 100/110/130).

| Id | Leituras | Ref. / seguro | Máximo | Texto shipped (`catalog-text`) |
| --- | --- | --- | --- | --- |
| `hood_1_depth` | 40/50/70 | 40 | 70 | Título «Coifa 1 — profundidade / projeção». Why: «Projeção da coifa a partir da parede — limita o armário logo acima.» How: «Da parede até a face frontal da coifa.» |
| `hood_1_width` | 800/820/900 | 800 | 900 | How abre em «Largura externa do corpo da coifa» e o parêntese admite «ou do vão, se embutida». O papel segue o mínimo. A frase que lidera é a largura externa |
| `fridge_1_depth` | 700/720/780 | 700 | 780 | How: «Da traseira/parede até a parte mais saliente da frente (Int).» |
| `fridge_1_width` | 800/820/900 | 800 | 900 | Why: «Nicho da Geladeira 1.» How: «Largura máxima do corpo (portas fechadas).» As duas frases apontam extremos opostos. A coluna publicada é o mínimo, 800, com máximo 900 |
| `fridge_1_height` | 1800/1810/1860 | 1800 | 1860 | Título «Geladeira 1 — altura (NPA)». Why: «Armários altos e ventilação (sem Int/Ext).» How: «Do piso até o topo do aparelho.» A linha de seguro é `Seguro (mínimo legado): 1.800 mm` |
| `panel_1_width` | 400/420/480 | 400 | 480 | Título «Quadro elétrico 1 — largura». Why fala em acesso do quadro. How: «Largura externa do quadro (ou da caixa de medidor).» A coluna publicada é o mínimo, 400, com máximo 480 |

No controlo de ocupação que se sustenta, `ac_unit_1_width` 800/820/900 fica `obstacle_extent`, referência 900, seguro 800, e a linha de seguro contém 800 e 900. A família M02 não recebe esse segundo número na linha de seguro.

### M03 — referência vazia e seguro no mínimo

| Id | Leituras | Papel | Seguro | Máximo | CSV ref. | JSON ref. | Texto shipped |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `sink_1_outer` | 500/520/560 | `other` | 500 | 560 | vazio | null | Why: «Dimensão externa da cuba/tanque 1.» How: «Largura externa principal (Int).» Linha `Seguro (mínimo legado): 500 mm` |
| `door_1_thickness` | 140/150/180 | `other` | 140 | 180 | vazio | null | How: «Da face interna à face externa do vão». O arremate que cobre a parede usa o máximo. O seguro publicado é 140 |
| `window_1_thickness` | 140/150/180 | `other` | 140 | 180 | vazio | null | O mesmo par de frases da porta, no vão da janela |
| `railing_1_thickness` | 10/12/18 | `other` | 10 | 18 | vazio | null | Why: «Espessura do peitoril/vidro — afeta o encaixe de bancada ou requadro.» How: «Espessura do material no topo». A coluna conservadora fica vazia e o seguro mostra 10 contra o máximo 18 |

`railing_1_thickness` entra nesta família pelo mesmo furo: kind `none`, seguro no mínimo, máximo medido à parte. O how é menos explícito do que «largura externa». O efeito para quem lê a coluna conservadora é o mesmo.

### M04 — cadeia partida

O patch no disco deixa de plantar a parede oposta colinear (`chain-opposite`: só a parede 1, `boundsWidth` 4000). Com a parede 1 a 4000 e a parede 4 a 3000, e as paredes 2 e 3 ausentes, `buildFloorPlanLayout` ainda assenta as duas na origem. Não é o resultado mau do F03-07, que copiava 4100 para o eixo não medido. É um furo de junta.

## Conferidos e fora da matriz

`stove_1_width` 600/610/640 fica `clearance`, referência 600, máximo 640, seguro 600. O why diz «Vão do Fogão 1.» O how diz «Largura total no lugar de uso (Int).» O papel concorda com o vão. Não abre ID. O texto mistura os dois extremos.

`railing_1_length`, `railing_1_height`, `stair_1_depth` e os quatro `ceiling_drop_1_underside_corner_*` apareceram num filtro de texto por causa da palavra «corpo» dentro de «guarda-corpo» ou de «corpo rígido». O papel medido é `clearance` e a referência é o mínimo. Isso combina com altura livre e com vão. Não abre ID.

O aviso `defaultFace` dos scripts npm não abre ID. Não há trio função / entrada / resultado que publique um milímetro falso a partir desse aviso.

## Recontagem dos lotes fechados

Um ID antigo só voltaria se a sonda ainda devolvesse o resultado mau. Nesta cópia, não devolve.

F03-01. O perfil não rotula 4100 nem 900. `depth-unmeasured`: `depthMm` null, `has4100label` false, `empty` true. `depth-width1`: comprimento 5000, profundidade null, `has900` false. Controlo `depth-control-wall2`: profundidade 3000, aria `Vista de perfil Ambiente: 2.600 mm × 3.000 mm`. Nicho focado 800 e 600: `depthMm` 600 (`focused-depth-min`). A frontal do cômodo, `front-room-slots`, rotula 4.000 mm e 4.100 mm e `has4050` false. Isso não é a volta do F03-01.

F03-02. `ceiling_drop_1_height_useful` 2380/2400/2420: `clearance`, referência 2380. Cantos da face inferior: `clearance`. `pro_wall_1_ceiling_drop_start` 400/420/480: `position`, referência 400, não 480. `pro_wall_1_ceiling_drop_end` e `ceiling_drop_1_drop_depth` 180/200/220: `obstacle_extent`, referência 220, seguro 180.

F03-03. `ac_unit_1_width` e `ac_unit_1_depth` 800/820/900: `obstacle_extent`, referência 900, seguro 800. `ac_unit_1_clearance_top` e `ac_unit_1_height_npa`: `clearance`, referência 300, máximo 360. `shaft_1_width` e `shaft_1_depth` 120/140/180: `obstacle_extent`, referência 180. `threshold_1_height` 12/15/18: referência 18. `threshold_1_depth`: referência 40, seguro 20, máximo 40. `baseboard_1_height` e `pro_wall_1_baseboard_height` 70/80/95: referência 95. `baseboard_1_thickness`: `obstacle_extent`, referência 40, seguro 20.

F03-04. `cornice_1_drop` 80/90/120: `obstacle_extent`, referência 120, seguro 80. `cornice_1_projection` 40/50/70: referência 70, seguro 40. O papel já não é `other`.

F03-05. Giro de 90°: polígono `128.1,232.0 128.1,71.0 251.9,71.0 251.9,232.0`, aria só «2.600 mm de altura», rumos 0 e 90, `signedTurn` 180. Giro de 45°: polígono null, sem a profundidade da parede seguinte, rumos 0 e 45, `signedTurn` 135.

F03-06. O vão fora da anfitriã não emite LINE de OPENINGS. Ver a linha do contrato acima. O caso que cabe na anfitriã continua a emitir.

F03-07. Paredes 4000 e 4100 apenas: polilinha, `fitErrorMm` null, um LINE, sem −4100, sem rótulo P3, sem 8100 no SVG. O TEXT conserva o as-built 4100. M04 é outro furo, de junta, e não reabre este ID.

F03-08. `pillar_1_to_wall_a`, `pillar_1_to_wall_b` e `shaft_1_to_corner` 300/320/360: `clearance`, referência 300. `beam_1_to_wall` 800/820/900: `clearance`, referência 800.

AUD-01. Parede 3 N/A em 4000/3000/4000/3000: polilinha, paredes 1, 2 e 4, três LINE, `hasP3` false, texto N/A. Dentro do limiar, 4000/3000/4005/2995: retângulo, fechado, `fitErrorMm` 10, `nudgePro` false. Fora, 4010/2990: polilinha, não fechada, `fitErrorMm` 20, `nudgePro` true.

AUD-02. Tomada 1000/1020/1010: antes do aceite, status `recollect` e as-built null. Depois, as-built 1010, seguro 1000, `repeatRuleStatus` `fail`, `spreadAccepted` true. O DXF contém 1010 e `dxfHasRestriction` true.

AUD-03. `conflict-null-2`, descrito no quadro de contratos. O lançamento de uma tentativa anterior (`conflict-null`) foi sessão sem paredes no script, não defeito do app.

AUD-04. `beam_1_to_wall` no mínimo, 800. `beam_1_width` e `beam_1_drop` continuam `obstacle_extent`, referência 900, seguro 800.

AUD-05. O markup tem os quatro níveis e `padding14` true (`scope-html`). O primeiro paint em 390×844 não foi medido. O ID não se reabre e o ecrã não se declara de novo.

AUD-06. `projectMeasureId` produz `target_p_ab::c_width` e `target_p_ab_c::width`, distintos. `unambiguousLegacyProjectMeasureId` devolve null.

AUD-07. `writeSessionBody` com a segunda `QuotaExceededError`: `ok` false, as-built 2000. O erro devolvido é a frase de espaço do navegador cheio.

AUD-08. A leitura de `js/ui` não acha `import` de `js/app` (`ui-no-app-import`, `hits` vazio).

AUD-09. `pipe_pt_1_width`, `pipe_pt_1_depth` e `target_p_x_pipe_pt_1_width`, leituras 20/30/40: `obstacle_extent`, referência 40, seguro 20. `recordPipeRun` não foi chamado nesta passagem. O id que antes caía em `clearance` já devolve o máximo.

K01. Larguras fora do vão 900 e 800, sem recolhimento: `widthMm` null, recolhimentos null (`k01-outside-missing-retraction`).

K03. Diagonal não confirmada com residual 0: `insufficient_data`. Confirmada com residual 40: `fail`, residual 40 (`k03-diagonal`).

Obra vazia. Apagar os dois cômodos: `entriesAfter` 0, `projectSurvives` true, `emptyGroupEntries` 0, `explicitDeleteRemoves` true (`empty-obra`).

`kind` imutável. Patch `niche` no projeto `whole`: `kind` permanece `room`, o nome pode mudar para «Trocado» (`kind-immutable`).

Arquivar o levantamento completo lança «O levantamento completo permanece neste local.» (`archive-whole`).

`insertProWallAfter` depois do fecho: `ok` true, `closedBefore` true, `closedAfter` false, o as-built da primeira parede permanece 4000, ordens 1, 2, 3, 4, 5 (`insert-reopen`).

Outros retornos que se sustentam e não abrem ID: oito campos de rebaixo (`eight-drop-fields`, count 8); fila do ponto `outlet` só `position_x/y/z`, enquanto `openingMeasureQueue` ainda traz largura, altura e profundidade (`point-queue`); `observePhotoPoint` não muda o as-built 4000 (`photo-point`); `applyAnalysisToSession` não cria as-built, e a descrição «Parede de 4000 mm e porta.» é prosa (`ai-no-mm`); `listSoffitCornerRanges` com cantos 2300 e 2400 devolve mínimo 2300, máximo 2400 e seguro 2300; `precisionGrade` de 3, 5, 10, 11 e null devolve A, B, C, D e null; `leafSweepAreaMm2` de folha de abrir 800 devolve 502654.8245743669, e de correr ou desconhecida devolve null; `fitReferencePlane` de nove cotas publica plano com `pointCount` 9 e resíduos 0, e três cotas devolvem null; `collectionItemReady` com `blocksNa: true` e não aplicável devolve false (campo `blocked` de `na-critical`), e sem esse bloqueio devolve true (`plain`); a ajuda contém «Lado a lado» (`help-lado`); estratégias de cômodo `wall` / `perimeter` / `niche` e de imóvel `room_queue` / `continuous_plan` (`scope-strategy`); nove coleções (`mongo-collections`); `splitSessionForMongo` com dois variantes devolve `bodyHasDataImage` false e `dataUrl` vazio (`mongo-strip-2`).

K02. `ac_unit_1_width` 800/820/900, papel `obstacle_extent`, status `recollect`, seguro 800, referência 900. `formatSafeReadingLine` devolve `Seguro (mínimo legado): 800 mm. Referência de ocupação (máximo observado): 900 mm.` `exportHumanReport` tem `reportHasDoNotUseMin` true. Cuba `target_sink1_bowl_width` 418/419/420, status `ok`, as-built 419, seguro 418, referência 420. A linha é `Seguro (mínimo legado): 418 mm. Referência de ocupação (máximo observado): 420 mm.` `exportHumanReport` (`k02-report-lines`) escreve, nos dois ids, «referência conservadora de ocupação = máximo observado 900 mm (não usar o mínimo)» e «máximo observado 420 mm (não usar o mínimo)». O resultado mau não volta.

K04. `docs/MODELO-DADOS-MONGODB.md` linha 123 e linha 148 dizem nove coleções. `modeloOitoCount` 0 e `modeloNoveCount` 3 (`k04-docs`). `docs/AVALIACAO-NOTA-LEVANTAMENTO-DIMENSIONAL.md` linha 124 diz que 40 mm devolve `fail`. `avaliacaoNaoFicaFail` é null. A linha 57 ainda contém «sem olhar o tamanho do residual», no corpo que o cabeçalho chama de avaliação de antes dos itens 1–12. A frase do fecho, que era o K04, concorda com `k03-diagonal` (residual 40, status `fail`). K04 não volta à fila.

C01–C05, X01–X16, D2, o bloco posterior da nota dimensional, D3 e a passada humana de leitor de ecrã não tiveram sonda nova a falhar. Não se reabrem. Não se declaram medidos de novo onde a sonda não correu.

## Convergência dos documentos

Caso `docs-queue`. README, `docs/README.md`, `docs/DOCUMENTACAO.md`, `docs/PLANO-PENDENCIAS.md`, `docs/PLANO-VIGENTE.md` e `docs/DIVIDAS-RESIDUAIS.md`: `hasNtMedia` true e `hasF03` false. `docs/CONTRATOS-OPERACIONAIS.md`: `hasNtMedia` false e `hasF03` false. O contrato não contém o token NT-MEDIA. A janela lida de DIVIDAS-RESIDUAIS contém `clar_fed614e2-07e4-47c9-a81c-78b301c5b916`. Nenhum destes sete ficheiros nomeia F03. A fila que eles apontam continua NT-MEDIA. Esta ata não muda essa fila e não substitui PLANO-PENDENCIAS.

## Scripts npm e Mongo

Corridos em `C:\Users\danie\asbuildo`, com o código sujo no disco.

| Comando | Exit | Resumo gravado |
| --- | --- | --- |
| `npm run audit` | 0 | `TOTAL FAIL=0 WARN=28 INFO=2`, `MEGA AUDIT OK`. Catálogo `steps=587` `measures=528`. Os 28 avisos são `defaultFace` em passos que não são face: `ceiling_drop_*_plan_length/width`, `table_*_length/width`, `rug_*_length/width/wall_offset`. A linha seguinte diz `face gaps defaultFace=0 roles=0` |
| `npm run review` | 0 | `SUMMARY FAIL=0 WARN=0 OK=62`. Módulos de domínio listados: 94 |
| `npm run probe` | 0 | `total` 56, `pass` 56, `fail` 0. `domainCount` 94, `uiCount` 30, `guideSteps` 587 |
| `npm run mongo:audit` | 1 | Base `asbuildo`. As nove coleções com `invalidCount` 0. Contagens: projects 1, sessions 1, media 1 (`maxBsonBytes` 159836), mediaChunks 0, snapshots 13, catalog 1, sessionTombstones 24, sessionMutationGuards 25, measurementPhotoJobs 0. `ok` false. Um finding `missing_media`: `referenceId` `clar_90812508-1c31-4bba-ad5f-45788fd9abd3`, ficheiro `croqui-imagine-1.jpg`, sessão `sess_1790244835872_zamgk63`, `mediaKind` `clarified`, `stepId` null |

NT-MEDIA não aparece nesse lote. A ausência não fecha NT-MEDIA. Não se inventou raster para nenhum dos dois croquis.

## Não sondado

Browser, primeiro paint do Escopo em 390×844, leitor de ecrã, o DOM de `reviewPanels.js` (a composição das funções do ramo `kind === 'room'` está em `front-room-slots`), o ramo `kind !== 'room'` da frontal, CRDT, Funnel, IFC, S3, GridFS, Mongoose, Decimal128, Pavimento, FF/FL ASTM e BLE fora de Chrome/HTTPS.

O comportamento de produto não foi alterado.
