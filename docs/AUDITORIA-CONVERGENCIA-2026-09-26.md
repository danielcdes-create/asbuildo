# Auditoria de convergência, consistência, coerência, lógica e UI/UX — 26/09/2026

> **Remediação 26/09/2026:** esta ata foi lida contra `19a2e83` e não é evidência do HEAD `1e42828`. A passagem desse HEAD está em [AUDITORIA-CONVERGENCIA-2026-09-26-1e42828.md](./AUDITORIA-CONVERGENCIA-2026-09-26-1e42828.md). Contagens congeladas, o teto de import citado como 12 MB e a frase das seis profundidades foram alinhados nos documentos canónicos depois, sem reescrever os retornos abaixo. A fila aberta continua só NT-MEDIA. O croqui `clar_90812508` não é o da NT-MEDIA e os dois continuam sem bytes.

Passagem nova do tree em disco. Não altera comportamento, não reabre ID fechado e não substitui [PLANO-PENDENCIAS.md](./PLANO-PENDENCIAS.md) como fila. As atas de 19/09, 20/09, 21/09 e 23/09 ficam como estavam. Os números abaixo são os que as funções enviadas devolveram nesta passagem (`probes.log`).

| | |
|---|---|
| HEAD (`git rev-parse HEAD`) | `19a2e83a376d72d82f74969725e7654416524778` |
| `git status -sb` | `## master` e `?? docs/AUDITORIA-CONVERGENCIA-2026-09-26.md` |
| `git diff -- js css index.html` | vazio |
| Lido em | 26/09/2026 |
| Contrato normativo | [CONTRATOS-OPERACIONAIS.md](./CONTRATOS-OPERACIONAIS.md) e [NT-ASB-VALIDACAO-001.md](./NT-ASB-VALIDACAO-001.md) |
| Fila aberta | [PLANO-PENDENCIAS.md](./PLANO-PENDENCIAS.md) — continua só NT-MEDIA |
| Browser | Não houve clique no browser |

## Veredito por superfície

| Superfície | Veredito |
|---|---|
| Texto da interface × domínio | A confirmação, a ajuda e a legenda de tolerância mostram o máximo de ocupação ao lado do mínimo legado. `t('guide.final.safe','pt-BR')` devolve `Seguro (mínimo legado):`. `formatSafeReadingLine` da cuba 418/419/420 devolve `Seguro (mínimo legado): 418 mm. Referência de ocupação (máximo observado): 420 mm.` `renderHelpContent` inclui «O mínimo legado é o menor valor controlante» e «a referência conservadora é o máximo observado». `index.html` linha 3043: «O mínimo legado não é o encaixe de toda medida». A frase universal «Seguro / encaixe (mínimo)» não aparece na ajuda renderizada. |
| Transições de ecrã | `createGuideMeasuresController.onNext` com `persist` a devolver `{ ok: false }` devolve `{ kind: 'storage_failed', ok: false }`. `stepIndex` fica 0 e `stage` fica `guided_measure`. O browser não foi clicado. |
| Modelo de dados (sessão 9, DDL 6) | `SESSION_SCHEMA_VERSION` é 9. `MONGO_SCHEMA_REVISION` é 6. `Object.keys(VALIDATORS)` tem nove nomes: `mediaChunks`, `sessionMutationGuards`, `sessionTombstones`, `measurementPhotoJobs`, `projects`, `sessions`, `media`, `snapshots`, `catalog`. `hydrateSession` de `wizard` e de `nope` devolve `guideViewMode` `list`. `normalizeGuideViewMode('pro', null)` devolve `pro`. |
| Cálculos | `finalizeTriple(100.06, 100.06, 100.06, 5)`: `minMm` 100.06, `asBuiltMm` 100.1, `safeMm` 100.06. `recordTripleMeasure` da parede com os mesmos três valores grava `reading1`, `minMm`, `asBuiltMm` e `safeMm` a 100.1; `safeMm` não passa do mínimo guardado. Fora do vão, sem recolhimento, `criticalTreatmentSize` devolve `widthMm` null e `computeZoneFit` devolve `recommended.widthMm` null. Zero medido no recolhimento direito devolve `widthMm` 900. Teto sem recolhimento devolve `widthMm` null. |
| Motor de validação | Residual 0 mm com pontos e plano por confirmar: `evaluateRectangleDiagonalHypothesis` devolve `insufficient_data`, `maxAbsResidualMm` 0, `squareProved` false, e a mensagem pede confirmação dos pontos e do plano. `saysDiverge` false. Residual 40 mm com pontos e plano confirmados: `status` `fail`, `maxAbsResidualMm` 40. `acceptSpreadMeasure` de 100/108/100 devolve `repeatRuleStatus` `fail` e `asBuiltMm` 100. |
| Export CSV | `exportMeasuresCsv` da cuba: `status` ok, `as_built_mm` 419, `safe_mm` 418, `geometric_role` `obstacle_extent`, `conservative_reference_mm` 420. |
| Export JSON | `exportCadBimJson` do conflito: `status` `conflict`, `as_built_mm` null, `safe_mm` null, `adopted_value_mm` null. Na sessão viva, `adoptedValueMm` continua 3000. O mesmo writer, com `safeMm` 1190 e leituras 100, devolve `safe_mm` 100. |
| Export DXF | `buildFloorPlanLayout` das paredes 3000/2000/2800/2000: `shape` `polyline`, `closed` false, `nudgePro` true, `fitErrorMm` 200. `exportDxfR12` dessa planta: 4 LINE em WALLS e 0 em OPENINGS. Sessão sem parede: 0 e 0. |
| Raster | `stripEmbeddedMedia` devolve um corpo sem `data:image`. `splitSessionForMongo` grava `sessionDoc.body` sem `data:image` e `sessionSchemaVersion` 9. O corpo vivo, antes do strip, contém `data:image`. |

## Veredito por eixo

| Eixo | Veredito |
|---|---|
| Convergência (contrato × código) | `finalizeTriple` deixa `safeMm` em 100.06. `criticalTreatmentSize` sem recolhimento deixa `widthMm` null. `buildTradeCompleteness` com porta 1200 mm e parede 1000 mm deixa `planningReady` false e `openingWallRun.ok` false, com `asBuiltMm` 1200. `buildFloorPlanLayout` deixa `fitErrorMm` 200 e `shape` `polyline`. |
| Consistência (texto da UI × domínio) | `formatSafeReadingLine` devolve `Seguro (mínimo legado): 418 mm. Referência de ocupação (máximo observado): 420 mm.` `exportMeasuresCsv` e `exportCadBimJson` publicam 418 e 420 no mesmo ponto. `exportHumanReport` tem `reportHasDoNotUseMin` true. `renderHelpContent` inclui o máximo de ocupação (`hasOccupancyMax` true) e não inclui «Seguro / encaixe (mínimo)» (`stillSaysEncaixeUniversal` false). |
| Coerência (docs × código) | A avaliação linha 122 diz que 40 mm devolve `fail`; `evaluateRectangleDiagonalHypothesis` devolve `fail` com `maxAbsResidualMm` 40. O modelo linhas 123 e 148 dizem nove coleções; `Object.keys(VALIDATORS)` tem nove nomes e `MONGO_SCHEMA_REVISION` é 6. `modeloOito` e `avaliacaoNaoFicaFail` são null. `readdir` conta 202 `*.test.js` e 21 `scripts/*.mjs`; `DOCUMENTACAO.md` ainda diz 199, 101 e 12. `sessionImportTooLargeMessage` devolve «máx. 150 MB» (`MAX_SESSION_IMPORT_BYTES` 157286400); `DIVIDAS-RESIDUAIS.md` ainda diz 12 MB. |
| Lógica | `applyAiWithoutTouchingObservations` devolve `ok` false, `reason` `ai_cannot_overwrite_observations`, as-built 1000. `groupEntriesByProject` devolve `proj_vazia` / `Casa vazia` com `entries` 0. `insertProWallAfter(null)` devolve `ok` true e `order` 1. Id inexistente: `ok` false, «Parede de referência não encontrada.» `checkExpectedRevision({ expectedServerRevision: 3 }, 4)` devolve `VERSION_CONFLICT`; revisão 4 contra 4 devolve null. |
| UI/UX | `renderHelpContent` tem `hasFourLevels` true. `index.html` linhas 284 e 286 dizem «O cômodo inteiro». `createGuideMeasuresController.onNext` com persistência falsa devolve `storage_failed` e deixa `stepIndex` 0 e `stage` `guided_measure`. O browser não foi clicado. |

## Contrato vivo — o que esta passagem executou

| Verificação | Observado |
|---|---|
| Três leituras | `finalizeTriple(100.06, 100.06, 100.06, 5)`: `minMm` 100.06, `asBuiltMm` 100.1, `safeMm` 100.06. `recordTripleMeasure` de `wall_1_length` com 100.06 três vezes: `reading1` 100.1, `minMm` 100.1, `asBuiltMm` 100.1, `safeMm` 100.1. |
| Papel geométrico | `target_p_ca08c57c1d9a4fc3a5726bccb41976f5_bowl_width` com 418/419/420: `status` ok, `safeMm` 418, `asBuiltMm` 419, `obstacle_extent`, `max_observed` 420. CSV e JSON repetem 418 / 419 / 420. |
| Cortina fora do vão e no teto | Sem recolhimento, `widthMm` null e `recommended.widthMm` null. Só o esquerdo a 100 mm: `widthMm` null. Direito medido a 0: `retractionRightMm` 0 e `widthMm` 900. Teto sem recolhimento: `widthMm` null. |
| Diagonal | Sem confirmação e residual 0: `insufficient_data`. Mensagem: «Confirme os pontos e o plano da medição antes de comparar as diagonais com o modelo retangular. Diagonal igual não prova esquadro.» Com confirmação e residual 40 mm: `fail`. |
| Conflito | JSON: `status` `conflict`, `as_built_mm` null, `safe_mm` null, `adopted_value_mm` null. Sessão viva: `adoptedValueMm` 3000. |
| Raster | Corpo vivo contém `data:image`. `stripEmbeddedMedia` não contém. `splitSessionForMongo` → `sessionDoc.body` não contém. `sessionSchemaVersion` 9. |
| Captura | `wizard` hidrata `list`. `nope` hidrata `list`. `pro` sem sessão permanece `pro`. `pro` na sessão de cômodo permanece `pro`. |
| Planta Medir | Paredes 3000/2000/2800/2000: `polyline`, `closed` false, `nudgePro` true, `fitErrorMm` 200. DXF: 4 LINE em WALLS, 0 em OPENINGS. Sem parede: 0 e 0. |
| Vão × hospedeira | Porta 1200 mm, parede 1000 mm, `hostWallId` `wall_1_length`: as-built 1200 e 1000, `planningReady` false, `openingWallRun` `ok` false. |
| Obra vazia | `groupEntriesByProject([], { projects: [{ id: 'proj_vazia', name: 'Casa vazia' }] })` devolve um grupo com `entries` 0. |
| Navegação | `onNext` com `persist` falso: `{ kind: 'storage_failed', ok: false }`, passo 0, estágio `guided_measure`. |
| IA | Proposta com `asBuiltMm` 1 e `overwriteObservations`: `ok` false, `ai_cannot_overwrite_observations`. O as-built 1000 permanece. |
| C01 | Tipo final, piso acabado e origem, sem o resto do ofício: `status` `draft`, `complete` false, «Faltam 4 de 8 para o documento de ofício.» |
| C02 | Coleta geral com foto e nome vazio: `ok` false, «O nome desta coleta é obrigatório.» |
| Fecho Pro | Cantos que se compensam: `closed` true, `turnSumOk` false, `turnSumErrorDeg` 90, finding `pro_turn_sum`, milímetros das paredes 4000/3000/4000/3000. Percurso à direita: finding `pro_route_clockwise`, `squareProof` `ok` false. |
| Parede duplicada | `hydrateSession` com id e ordem repetidos: ordens 1 e 2, ids `prow_1` e `prow_dup_1`, finding `duplicate_pro_wall_order`, as-built 4000 e 3100. |
| Nota posterior | Três pontos publicam plano (`pointCount` 3). Fila colinear e dois pontos devolvem null. Graus 3/5/10/10.1/null → A/B/C/D/null. Giro `in` com largura 800 publica 502654.8245743669. `sliding` e `unknown` devolvem null. Rebaixo sem cantos devolve []. |

## Comandos desta passagem

`npm run audit` (`scripts/mega-audit.mjs`), exit **0**. A única linha do log que contém FAIL é:

```
TOTAL FAIL=0 WARN=28 INFO=2
MEGA AUDIT OK
AUDIT_EXIT=0
```

Não há linha `FAIL:`. As 28 linhas WARN são `defaultFace on non-face step` em comprimento/largura de planta do rebaixo (1–4), comprimento/largura de mesa (1–4) e comprimento/largura/afastamento de tapete (1–4). O script segue e imprime `INFO: face gaps defaultFace=0 roles=0`.

`npm run review` (`scripts/final-review.mjs`), exit **0**. A única linha do log que contém FAIL é:

```
SUMMARY FAIL=0 WARN=0 OK=62
FINAL REVIEW OK
REVIEW_EXIT=0
```

Não há linha `FAIL:`. A linha dos módulos de domínio conta 93 ficheiros, a mesma contagem de `readdir` de `js/domain`.

## Retornos literais das doze sondas

Cada linha é o JSON gravado em `probes.log`.

`finalizeTriple(100.06, 100.06, 100.06, 5)`:

```
{"ok":true,"minMm":100.06,"asBuiltMm":100.1,"safeMm":100.06,"safeAtOrBelowMin":true}
```

`recordTripleMeasure` de `wall_1_length` com 100.06 três vezes:

```
{"reading1":100.1,"minMm":100.1,"asBuiltMm":100.1,"safeMm":100.1,"safeAtOrBelowMin":true}
```

`recordTripleMeasure` + `geometricRoleForMeasureId` + `conservativeReferenceMm` + `exportMeasuresCsv` + `exportCadBimJson` + `formatSafeReadingLine` + `exportHumanReport` da cuba 418/419/420:

```
{"id":"target_p_ca08c57c1d9a4fc3a5726bccb41976f5_bowl_width","status":"ok","safeMm":418,"asBuiltMm":419,"geometric_role":"obstacle_extent","conservative":{"kind":"max_observed","valueMm":420,"label":"máximo observado"},"csv":{"status":"ok","as_built_mm":"419","safe_mm":"418","geometric_role":"obstacle_extent","conservative_reference_mm":"420"},"json":{"geometric_role":"obstacle_extent","safe_mm":418,"as_built_mm":419,"conservative_reference_mm":420},"safeLine":"Seguro (mínimo legado): 418 mm. Referência de ocupação (máximo observado): 420 mm.","safeLabel":"Seguro (mínimo legado):","occupancyLabel":"Referência de ocupação (máximo observado):","reportHasDoNotUseMin":true,"reportHas420":true}
```

`criticalTreatmentSize` e `computeZoneFit` fora do vão e no teto:

```
{"outsideAbsent":{"widthMm":null,"retractionLeftMm":null,"retractionRightMm":null,"recommendedWidthMm":null},"leftOnlyWidthMm":null,"measuredZeroWidthMm":900,"measuredZeroRightMm":0,"ceilingAbsentWidthMm":null}
```

`evaluateRectangleDiagonalHypothesis`:

```
{"pending":{"status":"insufficient_data","squareProved":false,"maxAbsResidualMm":0,"message":"Confirme os pontos e o plano da medição antes de comparar as diagonais com o modelo retangular. Diagonal igual não prova esquadro.","saysDiverge":false},"fail":{"status":"fail","squareProved":false,"maxAbsResidualMm":40,"message":"As diagonais não coincidem com o modelo retangular de referência. Residual contra √(W²+H²) passa de 15 mm. A verificação fica inconsistente; o tipo de visita não muda. Diagonal igual não prova esquadro."}}
```

`exportCadBimJson` com `measureConflicts`:

```
{"liveAdoptedValueMm":3000,"status":"conflict","as_built_mm":null,"safe_mm":null,"adopted_value_mm":null}
```

`stripEmbeddedMedia` e `splitSessionForMongo`:

```
{"liveHasDataImage":true,"stripHasDataImage":false,"splitBodyHasDataImage":false,"schemaVersion":9}
```

`hydrateSession` e `normalizeGuideViewMode`:

```
{"wizard":"list","invalid":"list","proWithoutSession":"pro","proOnRoomSession":"pro","schema":9}
```

`buildFloorPlanLayout` e `exportDxfR12`:

```
{"shape":"polyline","closed":false,"nudgePro":true,"fitErrorMm":200,"dxfWallLines":4,"dxfOpeningLines":0,"emptyWallLines":0,"emptyOpeningLines":0}
```

`recordTripleMeasure` + `buildTradeCompleteness` do vão mais largo que a parede:

```
{"doorAsBuiltMm":1200,"wallAsBuiltMm":1000,"planningReady":false,"openingWallRunOk":false}
```

`groupEntriesByProject`:

```
[{"id":"proj_vazia","name":"Casa vazia","entries":0}]
```

`createGuideMeasuresController.onNext`:

```
{"result":{"kind":"storage_failed","ok":false},"stepIndex":0,"stage":"guided_measure"}
```

`applyAiWithoutTouchingObservations`:

```
{"ok":false,"reason":"ai_cannot_overwrite_observations","asBuiltMm":1000}
```

## Itens fechados, revistos nesta passagem

Cada família foi chamada de novo. O valor é o retorno desta passagem. Nenhuma volta à fila. A ata de 19/09 não tem `N17` nem `N18` (salta de N16 para N19). A ata total não tem `X04`, `X08` nem `X09`. Esses IDs não foram inventados.

| Família | Função chamada | Valor observado | Estado |
|---|---|---|---|
| K01 | `criticalTreatmentSize`, `computeZoneFit` | Sem recolhimento, `widthMm` null e `recommended.widthMm` null. Zero medido: `retractionRightMm` 0, `widthMm` 900. Teto sem recolhimento: `widthMm` null. | Fechado |
| K02 | `formatSafeReadingLine`, `exportHumanReport` | `Seguro (mínimo legado): 418 mm. Referência de ocupação (máximo observado): 420 mm.` `reportHasDoNotUseMin` true. | Fechado |
| K03 | `evaluateRectangleDiagonalHypothesis` | Residual 0 sem confirmação: `insufficient_data`, `saysDiverge` false. Residual 40 confirmado: `fail`, `maxAbsResidualMm` 40. | Fechado |
| K04 | leitura de `AVALIACAO` linha 122 e `MODELO` linhas 123 e 148 | As frases dizem `fail` aos 40 mm e nove coleções. `modeloOito` null. `avaliacaoNaoFicaFail` null. | Fechado |
| C01 | `buildTradeCompleteness` | `status` `draft`, `complete` false, «Faltam 4 de 8 para o documento de ofício.» | Fechado |
| C02 | `advanceFromIntake` | `ok` false, «O nome desta coleta é obrigatório.» | Fechado |
| C03 | `exportCadBimJson` | `as_built_mm` null, `safe_mm` null, `adopted_value_mm` null. | Fechado |
| C04 | leitura de `README.md` | `medirAndPro` true, `proOnly` false. | Fechado |
| C05 | leitura de `PLANO-PENDENCIAS.md` | O plano nomeia `NT-MEDIA` e `D3`. D3 continua fora da fila de código. | Fechado |
| H11 | `css/styles.css` | `body.sun-mode button.info-tip-btn` presente e, nos 400 caracteres seguintes, `color: var(--muted)`. | Fechado |
| H12 | `index.html` `#btn-open-home-context` | Trecho encontrado. Não reusa `chrome.homeOpen`. Sem `aria-label` estático nesse trecho. | Fechado |
| H13 | `createGuideHandlers` → `onRedoMeasureDom` | Com `persist` a devolver `{ ok: false }`, `wall_1_length` fica `asBuiltMm` 3000 e `status` `ok`. A mensagem é «Não foi possível gravar. Mantenha esta tela aberta e tente novamente ou exporte um backup.» | Fechado |
| H14 | `createGuideMeasuresController.onAcceptSpread` | `ok` false, `storage_failed`, `status` `recollect`, `spreadAccepted` false. | Fechado |
| H15 | `recordTripleMeasure`, `hydrateSession` | Rótulo extra cortado a 160. `workName` cortado a 80. | Fechado |
| M10 | `createNewEnvConfirmHandler.handleClick` | Primeiro clique `ok` true. Segundo `skipped` true. `created` 1. | Fechado |
| M11 | `onSetGuideViewMode` | `ok` false, `storage_failed`, modo permanece `pro`. | Fechado |
| M12 | `index.html` `#slope-msg` | `role="status"` presente. | Fechado |
| M13 | `js/app/shell/reviewUi.js` | `reportDownloadBusy` true e `aria-busy` true. | Fechado |
| M14 | `createOnlineSyncGate.syncOnlineNow` | A corrida sem foto termina com `includePhoto` false. A corrida com foto espera e devolve `includePhoto` true. `runs` `[false, true]`. | Fechado |
| M15 | `hydrateSession` | `safeMm` 5000 com mínimo 100 fica 100. | Fechado |
| B5 | `onMarkAbsent` | `ok` false, `storage_failed`, `notApplicable` false. | Fechado |
| B6 | `createPhotoThumbElement` | `role` `group`, `groupAriaLabel` null, botão abrir com `aria-label` «Abrir foto 1», `img.alt` `""`, botão remover «Remover esta foto». | Fechado |
| B7 | `normalizeCustomProfile` | Descrição de 900 caracteres fica com comprimento 400. | Fechado |
| B8 | `docs/MODELO-DADOS-MONGODB.md` | Contém `DDL 6` e `nove coleções`. Não contém a frase das cinco coleções do DDL 2. | Fechado |
| X01 | `index.html` | Contém «Obrigatório para medir». | Fechado |
| X02 | `js/ui/helpView.js` | O texto da ajuda diz que a obra é a pasta do imóvel e que o objectivo é o projeto de coleta. | Fechado |
| X03 | `css/styles.css` | Contém `min-height: 44px` e `min-width: 44px`. | Fechado |
| X05 | `buildFloorPlanLayout` | `polyline`, `fitErrorMm` 200, `nudgePro` true, `closed` false. | Fechado |
| X06 | `walkProSequence`, `runSessionAudit` | `turnSumOk` false, `turnSumErrorDeg` 90, finding `pro_turn_sum`, milímetros 4000/3000/4000/3000. | Fechado |
| X07 / X07b / X14 | `buildTradeCompleteness` | Porta 1200, parede 1000, `planningReady` false, `openingWallRun.ok` false, as-built gravado. | Fechado |
| X10 / X11 | `VALIDATORS`, `MONGO_SCHEMA_REVISION` | Nove coleções, incluindo `mediaChunks`. Revisão 6. O JSON dos validadores contém `multipleOf` 0.1. | Fechado |
| X12 / X12b | `stripEmbeddedMedia`, `splitSessionForMongo` | Body publicado sem `data:image`. Schema 9. `auditMongo` não correu: esta passagem não liga ao Atlas. O body já sai sem o raster que o finding `embedded_conflict_media` procura. | Fechado no writer |
| X13 | `checkExpectedRevision` | Revisão 3 contra 4: `VERSION_CONFLICT`. Revisão 4 contra 4: null. | Fechado |
| X15 | `hydrateSession` | Ordens 1 e 2, ids `prow_1` e `prow_dup_1`, finding `duplicate_pro_wall_order`, as-built 4000 e 3100. | Fechado |
| X16 | `runSessionAudit`, `buildTradeCompleteness` | Finding `pro_route_clockwise`. `squareProof.ok` false. | Fechado |
| D2 | `hydrateSession`, `normalizeGuideViewMode` | `wizard` e `nope` hidratam `list`. `pro` sem sessão fica `pro`. Projeto focado em `pro` normaliza para `list`. | Fechado |
| N1 | `onSaveMeasure` | `ok` false, `storage_failed`, `result.ok` true, as-built guardado null. | Fechado |
| N2 | `onMarkAbsent` | O mesmo retorno do B5: `ok` false, `notApplicable` false. | Fechado |
| N3 | `openGuideAtStepId` | `ok` false, `storage_failed`. Estágio permanece `intake`, `currentStepId` null, subvista `menu`. | Fechado |
| N4 | `createScopeControls.onSetCaptureModeDom('pro')` | `guideViewMode` permanece `list`. `profileId` permanece `essential`. | Fechado |
| N5 | `exportMeasuresCsv` | A cuba traz `geometric_role` `obstacle_extent` e `conservative_reference_mm` `420`. | Fechado |
| N6 | `setGuideViewMode` | O JSDoc ainda nomeia o alias `'wizard'|'list'|'pro'` e diz que `wizard` grava `list`. A sessão guardada fica `list`. | Fechado |
| N7 | `hydrateSession` / `normalizeGuideViewMode` | `wizard` e `nope` ficam `list`. Projeto focado em `pro` fica `list`. | Fechado |
| N8 | `docs/DOCUMENTACAO.md` | A frase vigente diz que Medir tem 2 modos, `guideViewMode: 'list'|'pro'`, e que `'wizard'` hidrata para `'list'`. | Fechado |
| N9 | `docs/GUIA-DE-CAMPO.md` | O glossário **Seguro** diz que a ocupação mostra o máximo observado ao lado do mínimo legado. | Fechado |
| N10 | `docs/DIVIDAS-RESIDUAIS.md` | `D2 **feito 19/09/2026**` e «Guiado e Lista livre unificados no modo Medir». | Fechado |
| N11 | `finalizeTriple` | `safeMm` 100.06, `minMm` 100.06, `asBuiltMm` 100.1. | Fechado |
| N12 | `resolveMeasureConflict` | `safeMm` inflado a 9999 fica 1100, igual a `minMm` 1100. | Fechado |
| N13 | `computeZoneFit` | `safeMm` guardado 5000 com leituras 100: `controllingWidthMm` 100. `measureSafeMm` não é exportado; este é o caminho público que o usa. | Fechado |
| N16 | `exportCadBimJson` | `safe_mm` 100 quando o guardado era 1190 e as leituras eram 100. | Fechado |
| N19 / N21 | `conservativeReferenceMm`, `geometricRoleForMeasureId` | Leituras 9/10/11: `max_observed` 11. `ceiling_drop_1_depth` é `obstacle_extent`. Cuba `target_*_bowl_width` é `obstacle_extent` com máximo 420. | Fechado |
| N14 | `onFieldConfirmDom` na nota `proo_sink_1_sink_stone_1_context` | Índice fica 13. `notes` permanece null. Mensagem «Não foi possível gravar…». | Fechado |
| N15 | `createReviewUi.renderReview` e o clique do conflito | O botão foi clicado. `persist` falso devolveu o aviso `storage`. `measureConflicts` do id continua presente. | Fechado |
| N20 | `createFieldConfirmGuard.notifyStepShown` | Aos 1400 ms, antes do aviso, `isBusy` true. Depois do aviso, aos 1699 ms continua true e aos 1700 ms fica false. | Fechado |
| N22 | `docs/GUIA-DE-CAMPO.md` | Contém «Obrigatório para medir», «quatro níveis» e «Ajustar depois». | Fechado |
| N23 | `docs/GUIA-DE-CAMPO.md` | «**Falta** (vermelho) é só o obrigatório; **Atenção** (amarelo) é recomendável». | Fechado |
| N25 | `generateFloorPlanSvg`, `generateProFloorPlanSvg` | As duas plantas contêm «Vista de cima · piso». `walkProSequence.ok` true. | Fechado |
| N26 | `measureProgressForSession` | Sessão essencial: `done` 0, `total` 9. | Fechado |
| N17, N18 | ata `AUDITORIA-CONSISTENCIA-2026-09-19.md` | A busca desses IDs devolve false. A lista salta de N16 para N19. | Não existem |
| P1 | `MAX_SESSION_IMPORT_BYTES`, `sessionImportTooLargeMessage` | 157286400 bytes. Mensagem «máx. 150 MB». A dívida ainda escreve 12 MB: ver D26-02. O teto de código está fechado. | Fechado no código |
| P2–P3 | `PLANO-PENDENCIAS.md` | A fonte do plano lista P1–P3 entre os planos já fechados. A fila de código nomeia NT-MEDIA. | Fechado |
| Itens 1 e 3 | `resolveProjectEnvelope`, `synthesizeProjectAxes` | Profundidade da cortina 150, sem somar o recolhimento. Fundo: `minMm` 350, estação «superior esquerda», envelope 350. | Fechado |
| Item 2 | `recordReferenceGrid` | `peakToPeakMm` 5. O registo não tem coeficiente `a`. | Fechado |
| Itens 5 e 6 | `evaluateRectangleDiagonalHypothesis`, `cornerAngleFromLengths(300, 400, 500)` | Diagonal confirmada acima de 15 mm: `fail`. Cosseno: `ok` true, `degrees` 90. | Fechado |
| Itens 7 e 8 | `computeSlope`, `computeFloorLevelness`, `computeWallPlumb`, `evaluatePlumbContext` | Os três publicam `mmPerM` 6. Prumo focado sem base: `baseHeightMm` null, `publicationText` null. | Fechado |
| Itens 9 e 11 | `computeFocusedRigidBody`, `evaluateUncertainty` | Corpo 870 por 2180, largura controlante 900, `uncertaintyStatus` `not_evaluated`. Sem modelo, `combinedUncertaintyMm` null. | Fechado |
| Item 4 | `normalizeServiceType`, `recordPipeRun` | `Energia` devolve `energia`. `água` devolve null. Trajetória: `segmentCount` 2, largura ocupada 40, profundidade ocupada 50, `geometricRole` `obstacle_extent`. | Fechado |
| Item 10 | `criticalTreatmentSize` | O mesmo valor do K01: largura ausente null, zero medido 900. | Fechado |
| Item 12 | `formatNicheReport` | Sessão sem nicho devolve `""`. Nicho com larguras 1100 e 900 devolve «Nicho — síntese do vão» e «Largura: mínimo 900 mm na estação alto; máximo 1100 mm; variação 200 mm.» | Fechado |
| Posterior | `fitReferencePlane`, `precisionGrade`, `leafSweepAreaMm2`, `listSoffitCornerRanges` | Plano com `pointCount` 3. Colinear e dois pontos: null. Graus A/B/C/D/null. Giro `in` 502654.8245743669. `sliding` e `unknown` null. Cantos [] . | Fechado |

## Achado desta passagem

### D26-01 — contagens congeladas em DOCUMENTACAO.md

`readdir` desta passagem: 202 ficheiros `test/**/*.test.js`, 21 ficheiros `scripts/*.mjs`, 93 em `js/domain`, 30 em `js/ui`.

`docs/DOCUMENTACAO.md` linha 816 diz «199 arquivos `*.test.js`». A linha 1022 diz «101 arquivos *.test.js». A linha 1005 diz «12 `.mjs`». A linha 956, «93 módulos de `js/domain/`», coincide com os 93 ficheiros.

Não entra em [PLANO-PENDENCIAS.md](./PLANO-PENDENCIAS.md). Não é defeito de milímetro.

### D26-02 — a dívida ainda diz 12 MB e o import recusa aos 150 MB

`MAX_SESSION_IMPORT_BYTES` devolve 157286400. `sessionImportTooLargeMessage()` devolve «Arquivo muito grande (máx. 150 MB). Exporte sem fotos ou reduza a mídia.» `docs/DIVIDAS-RESIDUAIS.md` ainda escreve `MAX_SESSION_IMPORT_BYTES` (12 MB). O teto de código está fechado. A frase da dívida é que ficou para trás. Não reabre o P1 e não entra na fila.

## Residual NT-MEDIA

Procura no disco, sem Atlas e sem gravar raster. O id `clar_fed614e2-07e4-47c9-a81c-78b301c5b916` e o nome `croqui-imagine-1` não aparecem em nenhum ficheiro cujo nome contém `jfga7qq`, nem no texto desses JSON.

O que existe em `.asbuildo-data` para `sess_1789684565338_jfga7qq` é outra família:

| Ficheiro | O que é | Bytes de imagem |
|---|---|---|
| `ma_369b422c-…`, `ma_94a9c81e-…`, `ma_9a44fd94-…` | `measurementOriginal`, JPEG | `asset.byteLength` 119343; `dataUrl` é `data:image` |
| `ma_req_c864428c-….json` | `measurementImagine`, JPEG | `asset.byteLength` 33820 |
| `req_c864428c-….result` | ficheiro com cabeçalho JPEG `ffd8ff` | 141848 bytes no ficheiro |

Nenhum desses registos traz o id `clar_fed614e2`. NT-MEDIA continua aberto. Estes JPEG não substituem o croqui em falta. Raster não foi inventado.

## Limites

Não houve clique no browser. Não correram `npm test`, coverage, lint, typecheck, `format:check`, `pwa:check`, `npm run probe` nem `npm run mongo:audit`. D3 e a passada humana de leitor de tela não entram na fila. O código de produto, `index.html`, `css/` e o plano aberto não foram editados.
