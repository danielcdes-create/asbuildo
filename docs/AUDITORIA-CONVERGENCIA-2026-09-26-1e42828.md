# Auditoria de convergência, consistência e coerência — 26/09/2026

> **Remediação 26/09/2026:** AC27-03 (ajuda diz **Recomendável** no item vazio de parede e nicho), AC27-07 (estratégia **Nicho para guarda-roupa**, sem confirmar cavidade) e AC27-08 (atributo SVG sem `height="auto"`; a folha mantém `height: auto`) corrigidos no código. AC27-01, AC27-02, AC27-04 e AC27-05 alinhados nos documentos canónicos, sem congelar uma contagem nova. AC27-06 e NT-MEDIA continuam sem bytes, residuais separados, fora da fila. O texto abaixo é o registo da passagem, não o estado depois da correção. A fila aberta continua só NT-MEDIA.

Passagem do tree em `master` no HEAD desta leitura. Não altera comportamento, não reabre ID fechado e não substitui [PLANO-PENDENCIAS.md](./PLANO-PENDENCIAS.md) como fila. Os retornos abaixo saíram das funções enviadas neste HEAD. A ata não datada contra `19a2e83` não é evidência desta passagem.

| | |
|---|---|
| HEAD (`git rev-parse HEAD`) | `1e42828c5f8a945e6c480d7387ecfc76d3a2c793` |
| `git diff -- js css index.html sw-precache.js` | vazio no fim da passagem |
| Lido em | 26/09/2026 |
| Contrato normativo | [CONTRATOS-OPERACIONAIS.md](./CONTRATOS-OPERACIONAIS.md) e [NT-ASB-VALIDACAO-001.md](./NT-ASB-VALIDACAO-001.md) |
| Fila aberta | [PLANO-PENDENCIAS.md](./PLANO-PENDENCIAS.md) — continua a nomear NT-MEDIA |
| Browser | Chromium headless, Home → Escopo → Medir → Revisão, uma vez |

## Veredito por superfície

| Superfície | Veredito |
|---|---|
| Home | `groupEntriesByProject([], { projects: [{ id: 'proj_vazia', name: 'Casa vazia' }] })` devolve um grupo `proj_vazia` / `Casa vazia` com `entries` 0. No browser, `#home-heading` leu `Projetos e cômodos`. O painel `#info-library` diz: «Hierarquia: Obra › Cômodo › Objectivo» e «Uma obra vazia: crie a obra, o primeiro cômodo, depois o modo e o objectivo no Escopo.» |
| Escopo | O HTML tem as quatro secções `#scope-level-author`, `#scope-level-work`, `#scope-level-extent` e `#scope-level-strategy`. O texto do kicker no fonte é `Obrigatório para medir`. Também estão `Continuar a medir` e `Ajustar depois`. No browser o kicker visível foi `OBRIGATÓRIO PARA MEDIR` e os títulos leram `Responsável \| Obra \| Abrangência \| Estratégia`. `strategyOptionsForExtent('room')` devolve `["wall","perimeter","niche"]`. `strategyOptionsForExtent('work')` devolve `["room_queue","continuous_plan"]`. `showsFinishedFloorThickness('subfloor')` é true e `showsFinishedFloorThickness('finished')` é false. `keepRoomChecklist` de Cozinha + Sala devolve as duas salas, `removedIds` [] e `merged` false. |
| Medir `list` | `hydrateSession` de `wizard` e de `nope` devolve `guideViewMode` `list`. `stepsForSession` de um cômodo essencial devolve 30 passos. `projectSteps` desse cômodo devolve `null`. Com foto e nome, `advanceFromIntake` devolve `ok` true. No browser, depois de nome `Cozinha` e uma foto, `#panel-guide` ficou visível e `#guide-heading` leu `2 · Medir`. `#intake-error` ficou vazio. |
| Medir `pro` | `setGuideViewMode` de um cômodo para `pro` devolve `pro`. `normalizeGuideViewMode('pro', null)` devolve `pro`. `normalizeGuideViewMode('pro', sessão)` e o hydrate de `guideViewMode: 'pro'` devolvem `list` em nicho, parede, pia, cortina e persiana. Cantos que se compensam: `walkProSequence` `closed` true, `turnSumOk` false, `turnSumErrorDeg` 90, milímetros `[4000,3000,4000,3000]`, finding `pro_turn_sum` true. Percurso à direita: finding `pro_route_clockwise` true. `insertProWallAfter(null)` devolve `ok` true e `order` 1. Id inexistente: `ok` false e «Parede de referência não encontrada.» |
| Revisão | Sem responsável, tipo final, piso acabado e origem: `buildTradeCompleteness` devolve `status` `draft`, `complete` false e «Faltam 4 de 8 para o documento de ofício.» Os `ok` true são `surveyType`, `workFloor` e `datum`. Os `ok` false são `boundPhoto`, `squareProof`, `hostWall`, `surveyor` e `technical_review`. A frase conta `fieldMissing`, e `technical_review` fica de fora desse numerador. Porta 1200 mm e parede 1000 mm: `planningReady` false, `openingWallRun.ok` false, as-built 1200 e 1000. Paredes 3000/2000/2800/2000: `shape` `polyline`, `closed` false, `nudgePro` true, `fitErrorMm` 200. `exportDxfR12` dessa planta tem 4 entidades `LINE`. Numa sessão sem parede a contagem de entidades `LINE` é 0. A procura do texto `LINE` nesse mesmo DXF vazio devolve true, porque a palavra aparece fora das entidades. `generateFloorPlanSvg` inclui `Piso` e `height="auto"`. No browser, `#review-heading` leu `3 · Revisar` e `#review-group-drawings` estava presente. A consola registou `Error: <svg> attribute height: Expected length, "auto".` |

## Veredito por alvo

| Alvo | Veredito |
|---|---|
| Cômodo inteiro | `hydrateSession(createSession())` devolve `locationKind` `room`, `guideViewMode` `list` e `sessionSchemaVersion` 9. `SESSION_SCHEMA_VERSION` é 9. O gate sem foto e sem nome devolve «Envie uma foto ampla do local e diga o nome do cômodo (ex.: Cozinha, Salinha) antes de continuar.» Com nome e sem foto: «A foto ampla do local é obrigatória antes das orientações de medida.» `scopeStrategyPatch('room','perimeter')` devolve `locationKind` `room`, `projectKind` `room`, `guideViewMode` null. |
| Coleta geral | `hydrateSession` com `locationKind: 'work'` conserva `work` e `guideViewMode` `list`. Sem nome, o gate devolve «Envie uma foto ampla do local e diga o nome desta coleta antes de continuar.» Com foto e nome vazio: «O nome desta coleta é obrigatório.» `projectSteps` devolve `null`. `scopeStrategyPatch('work','room_queue')` devolve `guideViewMode` `list` e `checklist` true. `scopeStrategyPatch('work','continuous_plan')` devolve `guideViewMode` `pro` e `checklist` false. O botão visível é `Planta baixa contínua`. `buildTradeCompleteness` dessa coleta nova, sem tipo nem origem, devolve `status` `draft`, `complete` false, `planningReady` false e «Faltam 7 de 8 para o documento de ofício.» |
| Nicho | Projeto novo, sem intervenção confirmada: 32 passos, `required` [], `backRequired` 0, `back_depth` em `confirm`, `adaptive` true, `fabricationRelease` false. O nome `Nichos` não muda isso: `resolvedRequirement` de `back_depth_lower_left` é `confirm` e `required` é false. |
| Parede | Projeto novo: 29 passos, `required` [], `backRequired` 0, profundidade de fundo em `confirm`. Com sobreposição, bordas livres e nichos do móvel: `backRequired` 0, `resolvedRequirement` `not_applicable`, razão «Parede sobreposta sem cavidade. Profundidade de vão não se aplica. Nichos do móvel não ativam esta medida.» `width_1.required` true. `width_3` e `flatness_1` têm rótulo `Recomendável`. O rodapé sem interferência fica `dispensed` true. A lista livre contém `Recomendável` e `Itens dispensados e motivos`. Não contém o texto de tag `>Atenção<`. Vão `cavity`: `backRequired` 6 e razão «Vão arquitetônico confirmado: profundidade de fundo nesta estação.» |
| Sob a pia | 40 passos, `adaptive` false, sem `back_depth`. Obrigatórios incluem `width_1`, `width_2`, `height_1`, `height_2`, `depth_1`, `depth_2`, face inferior da pedra e cuba/sifão/tubo/apoio. `width_3`, `depth_3` e os pontos da trajetória ficam de fora do obrigatório. Cuba 418/419/420: `safeMm` 418, `asBuiltMm` 419, papel `obstacle_extent`, referência `{ kind: 'max_observed', valueMm: 420, label: 'máximo observado' }`. |
| Cortina | 17 passos, `adaptive` false, sem profundidade de fundo. Obrigatórios: `width_1`, `width_2`, `height_1`, `height_2`, rodapé, `rail_height`, `clearance`, os dois recolhimentos e um vão `opening_1` (x, y, largura, altura, projeção). `width_3` e `height_3` não são obrigatórios. |
| Persiana | 21 passos, `adaptive` false. Além da largura e da altura, `depth_1` e `depth_2` são obrigatórios; `depth_3`, `diagonal_a` e `diagonal_b` não. Fora do vão, sem recolhimento, `criticalTreatmentSize.widthMm` é null e `computeZoneFit.recommended.widthMm` é null. Recolhimento esquerdo 100 mm e direito ainda ausente: `widthMm` null. Direito medido a 0: `retractionRightMm` 0 e `widthMm` 900. No teto, sem recolhimento, `widthMm` null. |

Retornos literais desta segunda chamada, gravados no mesmo registo:

```
{"locationKind":"room","guideViewMode":"list","schema":9,"constant":9}
{"niche":{"normalized":"list","hydrated":"list"},"wall":{"normalized":"list","hydrated":"list"},"sink":{"normalized":"list","hydrated":"list"},"curtain":{"normalized":"list","hydrated":"list"},"blind":{"normalized":"list","hydrated":"list"}}
{"locationKind":"work","guideViewMode":"list","status":"draft","complete":false,"summary":"Faltam 7 de 8 para o documento de ofício.","planningReady":false}
```

O kicker lido no `index.html` é `Obrigatório para medir`. `renderHelpContent` contém `quatro níveis`.

## Convergência

Contrato de 19/09/2026 e NT-ASB-VALIDACAO-001 contra o retorno desta passagem.

| Verificação | Retorno |
|---|---|
| Três leituras | `finalizeTriple(100.06, 100.06, 100.06, 5)`: `minMm` 100.06, `asBuiltMm` 100.1, `safeMm` 100.06. `recordTripleMeasure` de `wall_1_length` com os mesmos três valores: `reading1` 100.1, `minMm` 100.1, `asBuiltMm` 100.1, `safeMm` 100.1. O seguro gravado não passa do mínimo gravado. |
| Papel geométrico | Cuba: `formatSafeReadingLine` devolve `Seguro (mínimo legado): 418 mm. Referência de ocupação (máximo observado): 420 mm.` `t('guide.final.safe','pt-BR')` devolve `Seguro (mínimo legado):`. O JSON publica `safe_mm` 418, `as_built_mm` 419, `geometric_role` `obstacle_extent` e `conservative_reference` `{ kind: 'max_observed', valueMm: 420, label: 'máximo observado' }`. A linha CSV da cuba termina em `obstacle_extent,max_observed,420`. |
| Cortina fora do vão e no teto | Fora do vão, sem recolhimento: `criticalTreatmentSize.widthMm` null e `computeZoneFit.recommended.widthMm` null. Só o recolhimento esquerdo a 100 mm: `widthMm` null. Direito medido a 0: `retractionRightMm` 0 e `widthMm` 900. No teto, sem recolhimento: `widthMm` null. |
| Diagonal | Sem confirmação: `status` `insufficient_data` e a mensagem «Confirme os pontos e o plano da medição antes de comparar as diagonais com o modelo retangular. Diagonal igual não prova esquadro.» `pendingSaysDiverge` false. Com confirmação e residual de 40 mm: `status` `fail` e a mensagem começa «As diagonais não coincidem com o modelo retangular de referência. Residual contra √(W²+H²) passa de 15 mm.» |
| Conflito | JSON: `status` `conflict`, `as_built_mm` null, `safe_mm` null, `adopted_value_mm` null. Na sessão viva, `adoptedValueMm` é 3100. |
| Raster | Corpo vivo contém `data:image`. `stripEmbeddedMedia` não contém. `buildSessionFile` com `keepPhotoMeta` true não contém. `splitSessionForMongo` no `sessionDoc.body` não contém. `sessionSchemaVersion` 9. |
| Captura | `wizard` e `nope` hidratam `list`. `pro` no cômodo permanece `pro`. `pro` no nicho fica `list`. `SESSION_SCHEMA_VERSION` é 9. `MONGO_SCHEMA_REVISION` é 6. `Object.keys(VALIDATORS)` tem nove nomes: `mediaChunks`, `sessionMutationGuards`, `sessionTombstones`, `measurementPhotoJobs`, `projects`, `sessions`, `media`, `snapshots`, `catalog`. |
| Planta Medir | `polyline`, `fitErrorMm` 200, `nudgePro` true, `closed` false, 4 `LINE`. Sem parede: 0 `LINE`. |
| Vão × hospedeira | Porta 1200, parede 1000, `planningReady` false, `openingWallRun.ok` false, as-built gravado. |
| Obra vazia | Grupo `Casa vazia` com `entries` 0. |
| IA | `applyAiWithoutTouchingObservations` com `overwriteObservations` devolve `ok` false, `reason` `ai_cannot_overwrite_observations`, as-built 1000. |
| Foto e croqui | Foto ampla ligada a `wall_1_length`: `asBuiltMm` permanece 3000, `stepId` `wall_1_length`, `buildPhotoEvidenceCoverage` `photoCount` 1 e `state` `covered`. `overlayReferenceReady` sem quatro pares devolve false. Com quatro pares e `wallId` devolve true. `withReferenceAcceptance` ao trocar a parede devolve `referenceAccepted` false. O lightbox no HTML diz: «“O cômodo inteiro” deixa a foto só como visão geral. Isso não preenche leituras.» |
| Imagem, material, giro | `imageUvToMm()` devolve `{ mm: null, reason: 'Coordenadas de imagem não viram milímetros sem calibração e método próprios.' }`. `materialLoadVerdict('alvenaria')` devolve `infersCapacity` false e `infersFastener` false. `swingCollisionVerdict()` devolve `approved` false. |
| Plano, grau, giro | `fitReferencePlane([1, 2, null, 4])` devolve `pointCount` 3 e inclui o coeficiente `a`. `precisionGrade` de 3, 5, 10, 10.1 e null devolve `A`, `B`, `C`, `D` e null. `leafSweepAreaMm2('in', 800)` devolve 502654.8245743669. `sliding` devolve null. `listSoffitCornerRanges` de uma sessão vazia devolve []. |
| Revisão concorrente | `checkExpectedRevision` de revisão 3 contra 4 devolve `code` `VERSION_CONFLICT` e `serverRevision` 4. Revisão 4 contra 4 devolve null. |

## Consistência

Texto visível contra os mesmos retornos.

A ajuda renderizada por `renderHelpContent` contém a sequência `quatro níveis` e a frase «Em parede ou nicho o roteiro segue a intervenção: um vão confirmado pede profundidade de fundo; nichos do móvel à frente da parede não pedem.» Também contém «Leitura desatualizada não fica OK, e não se aplica num item crítico não conta como feito.» Não contém «Seguro / encaixe (mínimo)». O máximo de ocupação aparece na frase «a referência conservadora é o máximo observado, mostrado ao lado desse mínimo.»

A mesma ajuda contém «**Atenção** (amarelo) é recomendável (por exemplo diagonais de esquadro e a terceira estação de amostragem).» e não contém a palavra `Recomendável`. Na parede sobreposta, `collectionPresentation` de `width_3` e de `flatness_1` devolve o rótulo `Recomendável`, e a lista livre confirma esse texto. Ver AC27-03.

O botão `#scope-focus-niche` diz `Vão / nicho`. `scopeStrategyPatch('room','niche')` devolve só `projectKind` `niche`, sem `placement` `cavity`. O nicho novo deixa a profundidade de fundo em `confirm`. Ver AC27-07.

No browser, a planta da revisão emitiu `Error: <svg> attribute height: Expected length, "auto".` `generateFloorPlanSvg` da planta 3000/2000/2800/2000 inclui `height="auto"` e `Piso`. Ver AC27-08.

## Coerência

Documentos que descrevem o comportamento vigente contra os mesmos retornos.

[DOCUMENTACAO.md](./DOCUMENTACAO.md) descreve o checklist de parede e nicho: profundidade de vão só com cavidade confirmada, grade e diagonais como método, recomendável vazio como **Recomendável**, estação na leitura, ponto elétrico como coleta e desatualizado fora do OK. Esses pontos batem com os retornos da secção do checklist. As contagens congeladas não batem com o disco. Ver AC27-01.

[GUIA-DE-CAMPO.md](./GUIA-DE-CAMPO.md) também descreve o roteiro por intervenção, a estação e o ponto elétrico. O cabeçalho ainda abre com a data de funil de 23/09/2026.

[AVALIACAO-NOTA-LEVANTAMENTO-DIMENSIONAL.md](./AVALIACAO-NOTA-LEVANTAMENTO-DIMENSIONAL.md) tem a actualização de 26/09/2026 alinhada ao motor e, mais abaixo, a frase de que as seis profundidades não existem. Ver AC27-04.

[CONTRATOS-OPERACIONAIS.md](./CONTRATOS-OPERACIONAIS.md), datado de 19/09/2026, não contém `NT-ASB-LEV`, `interventionChecklist` nem `stationMm`. Ver AC27-05.

[DIVIDAS-RESIDUAIS.md](./DIVIDAS-RESIDUAIS.md) ainda escreve `MAX_SESSION_IMPORT_BYTES` (12 MB). O código devolve 157286400 e «Arquivo muito grande (máx. 150 MB). Exporte sem fotos ou reduza a mídia.» Ver AC27-02.

[PLANO-PENDENCIAS.md](./PLANO-PENDENCIAS.md), [README.md](../README.md) e [docs/README.md](./README.md) continuam a nomear NT-MEDIA como fila aberta. Nenhum dos três nomeia NT-ASB-LEV-001 nessa fila.

## Checklist adaptativo

Cada comportamento pedido nesta passagem, com o retorno próprio. `sessionSchemaVersion` ficou 9 em estação, datum e leitura desatualizada. `SESSION_SCHEMA_VERSION` é 9.

| Comportamento | Retorno |
|---|---|
| Nicho de marcenaria à frente da parede não pede fundo de vão | Sobreposição com componente `shelves` rotulado `nichos do móvel`: `backRequired` 0, `required` false, `resolvedRequirement` `not_applicable`, razão «Parede sobreposta sem cavidade. Profundidade de vão não se aplica. Nichos do móvel não ativam esta medida.» O projeto chamado `Nichos`, sem essa confirmação, também tem `backRequired` 0 e `required` false; o estado é `confirm`, não uma cavidade. |
| Vão arquitetônico confirmado pede o fundo | `placement` `cavity`: `backRequired` 6. Razão: «Vão arquitetônico confirmado: profundidade de fundo nesta estação.» `support_level.required` true. |
| Faixa de largura guarda altura; faixa de altura guarda a posição horizontal | Antes de gravar, `width_2.station.axis` é `height` e `height_2.station.axis` é `horizontal`. Depois de `stationMm` 812 e 640, e de uma segunda gravação da largura sem repetir a estação, o hydrate devolve `stationMm` 812 na largura e 640 na altura. `asBuiltMm` da largura fica 2399. Os passos relidos devolvem os mesmos eixos e os mesmos milímetros. |
| Centímetro sobrevive à segunda gravação | Unidade `cm`. Primeiro `onSaveMeasure` com leituras `140` e estação `80`: `ok` true, `asBuiltMm` 1400, `stationMm` 800. O campo mostra `value` `80` e o texto `Altura real desta estação (cm)`. Segunda gravação com esse `80`: `ok` true, `stationMm` 800, `asBuiltMm` 1400. Entrada `81,2`: `stationMm` 812 e o campo mostra `81,2`. Gravar de novo esse `81,2` deixa `stationMm` 812. |
| Segunda troca de datum envelhece o prumo | Depois da primeira origem, `plumb.stale` true e `width.stale` false. Nova leitura do prumo: `stale` false e `asBuiltMm` 4. Segunda origem: `staleAt` diferente, `plumb.stale` true, `width.stale` false, `asBuiltMm` do prumo 4 e da largura 1500. |
| Ponto elétrico só fecha com posição, espelho e função | Três passos, todos `required` true. Sem coleta: `blocksConclusion` true, `allowsTechnicalConclusion` false, pergunta «Há pontos afetados: registrar posição, espelho e função conhecida ou não identificada.» Posição e espelho, sem função: `allowsTechnicalConclusion` false. `recordPointFunction(..., 'unidentified')`: `pointFunction` `unidentified`, `asBuiltMm` null, `status` `ok`, `stationMm` da posição 1100, espelho `asBuiltMm` 0, `blocksConclusion` false, `scopeQuestion` null, `allowsTechnicalConclusion` true, `fabricationRelease` false. `markMeasureAbsent` da posição com «não se aplica» volta a deixar `allowsTechnicalConclusion` false. O eixo da posição é `height`. |
| Leitura desatualizada não é OK | Depois de mudar o método para `glue`, a regularidade fica `stale` true. `collectionPresentation(..., 'ok')` devolve `kind` `stale` e `label` `Desatualizada`. `collectionCountsAsDone` devolve false. O item na completude fica `ok` false. |
| «Não se aplica» num item crítico não conta como feito | O rodapé que interfere tem `blocksNa` true. `collectionPresentation(..., 'absent')` devolve `kind` `missing` e `label` `Pendente`. `collectionCountsAsDone` devolve false. Depois de `markMeasureAbsent`, a completude desse item fica `ok` false. `measureProgressForSession` devolve `measured` 0 e `na` 0. |
| Coluna até o encontro superior | `scopeControlsToIntervention` com topo livre e `column` true: o painel fica `edges.top` `free` e a coluna fica `fit`. Gravado, `height_1` e `height_2` são `required` true e `height_3` é false. Os componentes salvos repetem `free` no painel e `fit` na coluna. |

`fabricationRelease` ficou false no nicho novo, na parede nova, na pia e no ponto elétrico concluído.

## Famílias já fechadas, revistas nesta passagem

O retorno não contradiz o fecho. Nenhuma volta à fila. O ID antigo não é reaberto.

| Família | Retorno desta passagem | Estado |
|---|---|---|
| K01 | Fora do vão, sem recolhimento, `widthMm` null e `recommended.widthMm` null. Esquerdo 100 mm e direito ausente: `widthMm` null. Direito 0: `retractionRightMm` 0 e `widthMm` 900. Teto sem recolhimento: `widthMm` null. | Fechado |
| K02 | `Seguro (mínimo legado): 418 mm. Referência de ocupação (máximo observado): 420 mm.` JSON e CSV publicam 418, 419 e 420. | Fechado |
| K03 | Residual sem confirmação: `insufficient_data`, sem a frase de divergência. Residual de 40 mm confirmado: `fail`. | Fechado |
| C01 | Sem responsável: `draft`, `complete` false, «Faltam 4 de 8 para o documento de ofício.» | Fechado |
| C02 | Coleta geral com foto e nome vazio: «O nome desta coleta é obrigatório.» | Fechado |
| C03 | JSON do conflito: `as_built_mm` null, `safe_mm` null, `adopted_value_mm` null. A sessão viva conserva um `adoptedValueMm` finito, 3100. | Fechado |
| X05 | `polyline`, `fitErrorMm` 200, `nudgePro` true, `closed` false. | Fechado |
| X06 | `turnSumOk` false, `turnSumErrorDeg` 90, finding `pro_turn_sum`, milímetros 4000/3000/4000/3000. | Fechado |
| X07 / X07b | Porta 1200, parede 1000, `planningReady` false, `openingWallRun.ok` false, as-built gravado. | Fechado |
| X10 | Nove coleções e revisão 6. | Fechado |
| X12 | Body publicado sem `data:image`. Schema 9. | Fechado |
| X13 | Revisão 3 contra 4: `VERSION_CONFLICT`. Revisão 4 contra 4: null. | Fechado |
| X16 | Finding `pro_route_clockwise`. | Fechado |
| D2 | `wizard` e `nope` hidratam `list`. `pro` no cômodo fica `pro`. Nicho em `pro` fica `list`. | Fechado |
| Inserir parede | `insertProWallAfter(null)` `ok` true, `order` 1. Id ausente: «Parede de referência não encontrada.» | Fechado |
| Nota posterior | Plano com `pointCount` 3. Graus A/B/C/D/null. Giro `in` 502654.8245743669. `sliding` null. Cantos []. | Fechado |
| Obra vazia | `entries` 0. | Fechado |
| IA | Não grava o as-built proposto. | Fechado |

## Achados desta passagem

Não entram em [PLANO-PENDENCIAS.md](./PLANO-PENDENCIAS.md). Não reabrem K01–K04, C01–C05 nem os lotes de 19/09 a 23/09.

### AC27-01 — contagens congeladas em DOCUMENTACAO.md

`readdir` desta passagem: 203 ficheiros `test/**/*.test.js`, 21 ficheiros `scripts/*.mjs`, 94 em `js/domain`, 30 em `js/ui`.

`docs/DOCUMENTACAO.md` ainda diz «199 arquivos `*.test.js`», «101 arquivos *.test.js» e «12 `.mjs`». A camada `js/ui` descrita como 30 ficheiros coincide com o disco.

Não é defeito de milímetro.

### AC27-02 — a dívida ainda diz 12 MB

`MAX_SESSION_IMPORT_BYTES` devolve 157286400. `sessionImportTooLargeMessage()` devolve «Arquivo muito grande (máx. 150 MB). Exporte sem fotos ou reduza a mídia.» `docs/DIVIDAS-RESIDUAIS.md` ainda escreve `MAX_SESSION_IMPORT_BYTES` (12 MB). O teto de código está fechado. A frase da dívida é que ficou para trás. Não reabre o P1.

### AC27-03 — a ajuda ainda chama Atenção ao que a parede mostra como Recomendável

`renderHelpContent` inclui «**Atenção** (amarelo) é recomendável (por exemplo diagonais de esquadro e a terceira estação de amostragem).» e não inclui `Recomendável`.

Na parede sobreposta, `collectionPresentation` devolve `Recomendável` para `width_3` e para `flatness_1`. `renderFreeGuideList` inclui `Recomendável` e `Itens dispensados e motivos`, e não inclui `>Atenção<`.

[DOCUMENTACAO.md](./DOCUMENTACAO.md) já diz que, em parede e nicho, o recomendável vazio aparece como **Recomendável**, não como Atenção. A ajuda é que ficou com o exemplo antigo.

### AC27-04 — a avaliação diz que as seis profundidades não existem

A actualização de 26/09/2026 no mesmo ficheiro diz que a grade 3×3 e as seis profundidades deixam de ser obrigação universal e que o fundo só é obrigatório com vão confirmado.

O parágrafo seguinte ainda diz que a profundidade em seis pontos «não existe. São três posições no plano horizontal.»

`projectSteps` com `placement` `cavity` devolve `backRequired` 6 e a razão «Vão arquitetônico confirmado: profundidade de fundo nesta estação.»

### AC27-05 — o contrato vigente não nomeia o checklist de 26/09

[CONTRATOS-OPERACIONAIS.md](./CONTRATOS-OPERACIONAIS.md) abre com «Contratos operacionais vigentes — 19/09/2026» e não contém `NT-ASB-LEV`, `interventionChecklist` nem `stationMm`.

O motor está em `js/domain/interventionChecklist.js`. A documentação, o guia e a ajuda já descrevem estação, vão e ponto elétrico. O contrato normativo não os nomeia. Não é um milímetro gravado em desacordo com uma frase do contrato. É um vazio do contrato em relação ao que o app já faz.

### AC27-06 — o Atlas tem outro croqui em falta

`npm run mongo:audit` saiu com código 1 e `ok` false. O único finding foi:

```
kind missing_media
sessionId sess_1790244835872_zamgk63
referenceId clar_90812508-1c31-4bba-ad5f-45788fd9abd3
fileName croqui-imagine-1.jpg
mediaKind clarified
```

Não há ficheiro cujo nome contenha `clar_90812508` ou `zamgk63`, nem JSON em `.asbuildo-data` cujo texto contenha `clar_90812508`. Raster não foi inventado. Este id não é o da NT-MEDIA histórica.

### AC27-07 — «Vão / nicho» não confirma cavidade

O botão diz `Vão / nicho`. `scopeStrategyPatch('room','niche')` devolve `{ locationKind: 'room', projectKind: 'niche', guideViewMode: null, checklist: false }`.

O nicho criado por esse tipo fica com `back_depth_lower_left.resolvedRequirement` `confirm`, `required` false e `backRequired` 0. O rótulo junta vão e nicho. O motor separa os dois e espera confirmação.

### AC27-08 — o SVG da revisão usa height="auto"

No percurso real, a consola do Chromium registou `Error: <svg> attribute height: Expected length, "auto".` Não houve `pageerror`.

`generateFloorPlanSvg` da planta 3000/2000/2800/2000 devolve um SVG com `height="auto"` e com `Piso`. O mesmo atributo está nos SVG de planta, frontal e perfil. O grupo `#review-group-drawings` estava no ecrã. A planta não inventou o fecho: `fitErrorMm` continua 200 e `shape` continua `polyline`.

## Residual NT-MEDIA

Procura no disco, sem gravar raster. O id `clar_fed614e2-07e4-47c9-a81c-78b301c5b916` aparece em documentação, no plano e em teste. Não aparece como JPEG ou PNG. Não aparece no texto dos JSON de `.asbuildo-data` desta sessão histórica.

O que existe para `sess_1789684565338_jfga7qq` é outra família de ficheiros de medição (`ma_369b422c`, `ma_94a9c81e`, `ma_9a44fd94`, `ma_req_c864428c` e o resultado `req_c864428c`). Nenhum desses nomes é `clar_fed614e2` nem `croqui-imagine-1`. Não substituem o croqui da NT-MEDIA.

O finding vivo do Atlas, AC27-06, é outro `clar_` e outra sessão. NT-MEDIA, no sentido do id `clar_fed614e2`, continua sem bytes.

## Comandos desta passagem

Saída integral de `npm run audit`, com o código de saída na última linha. Não há linha que comece por `FAIL:`.

```
> asbuildo@1.0.0 audit
> node scripts/mega-audit.mjs

INFO: catalog steps=587 measures=528
WARN: defaultFace on non-face step ceiling_drop_1_plan_length
WARN: defaultFace on non-face step ceiling_drop_1_plan_width
WARN: defaultFace on non-face step ceiling_drop_2_plan_length
WARN: defaultFace on non-face step ceiling_drop_2_plan_width
WARN: defaultFace on non-face step ceiling_drop_3_plan_length
WARN: defaultFace on non-face step ceiling_drop_3_plan_width
WARN: defaultFace on non-face step ceiling_drop_4_plan_length
WARN: defaultFace on non-face step ceiling_drop_4_plan_width
WARN: defaultFace on non-face step table_1_length
WARN: defaultFace on non-face step table_1_width
WARN: defaultFace on non-face step table_2_length
WARN: defaultFace on non-face step table_2_width
WARN: defaultFace on non-face step table_3_length
WARN: defaultFace on non-face step table_3_width
WARN: defaultFace on non-face step table_4_length
WARN: defaultFace on non-face step table_4_width
WARN: defaultFace on non-face step rug_1_length
WARN: defaultFace on non-face step rug_1_width
WARN: defaultFace on non-face step rug_1_wall_offset
WARN: defaultFace on non-face step rug_2_length
WARN: defaultFace on non-face step rug_2_width
WARN: defaultFace on non-face step rug_2_wall_offset
WARN: defaultFace on non-face step rug_3_length
WARN: defaultFace on non-face step rug_3_width
WARN: defaultFace on non-face step rug_3_wall_offset
WARN: defaultFace on non-face step rug_4_length
WARN: defaultFace on non-face step rug_4_width
WARN: defaultFace on non-face step rug_4_wall_offset
INFO: face gaps defaultFace=0 roles=0
---
TOTAL FAIL=0 WARN=28 INFO=2
MEGA AUDIT OK
AUDIT_EXIT:0
```

Saída integral de `npm run review`, com o código de saída na última linha. Não há linha que comece por `FAIL:`.

```
> asbuildo@1.0.0 review
> node scripts/final-review.mjs

OK: app: library save
OK: app: library boot
OK: app: photo compress
OK: app: photo msg
OK: app: multi-tab key
OK: app: multi-tab reconcile
OK: app: storage listener
OK: app: stats escape
OK: app: slope XSS
OK: app: review face
OK: app: step id persist
OK: app: step id restore
OK: app: checklist deep-link
OK: app: multi-tab banner
OK: app: multi-tab dismiss
OK: app: auto-IA opt-in
OK: app: PWA SW register
OK: app: csv export
OK: app: croqui svg
OK: app: D-P6 intake view
OK: app: D-P6 guide view
OK: app: D-P6 review view
OK: app: laser adapter
OK: html library-list
OK: html btn-new-environment
OK: html intake-session-msg
OK: html session-file-msg
OK: html face-wrap
OK: html multi-tab-banner
OK: html multi-tab-banner-dismiss
OK: html ai-auto-pipeline
OK: html survey-sketch
OK: html missing-checklist
OK: html wide-photo-gallery
OK: html photo-lightbox
OK: html btn-laser-reading
OK: dead photo preview IDs removed
OK: PWA manifest + sw.js present
OK: sessionMerge.js present
OK: app multi-tab merge wiring
OK: html csv export option
OK: dev-server CORS not open *
OK: dev-server localhost CORS
OK: ci workflow present
OK: docs multi-tab
OK: docs quota/photo
OK: catalog 587 steps unique + modules
OK: ceiling scales wall 4ÔåÆ6
OK: library save + photo msg
OK: multi-tab reconcile
OK: audit N/A face+number
OK: laser duplicate semantics
OK: photo refuses undecodable compression
OK: session file roundtrip
OK: export scope filter
OK: currentStepId hydrate
OK: hasWidePhoto data:image gate
OK: lean mirror strips photo
OK: AI sparse merge evidence-based
OK: csv export shape
OK: session measure merge union
OK: domain modules (94): aiConfig.js, aiPrompts.js, aiScope.js, audit.js, consensus.js, coordinateAxes.js, cutList.js, d9CommandProfile.js, designCompare.js, dimensions.js, drawingLayout.js, drawingPalette.js, elementCatalog.js, evidencePhotoMerge.js, export.js, fieldPhotoGuidance.js, fieldPrefs.js, floorPlanLayout.js, floorPlanView.js, geometryHints.js, guide.js, guideImages.js, heicPhoto.js, i18n-guide-en.js, i18n.js, intExt.js, interventionChecklist.js, laserEmissionText.js, laserReading.js, localMediaCodec.js, measureConflicts.js, measureField.js, measureIds.js, measurementAcquisition.js, measurementPhotoI18n.js, measurementPhotos.js, measurementReference.js, mediaPolicy.js, nicheReport.js, openingControl.js, perimeter.js, photo.js, photoDimensionGeometry.js, photoDimensionMerge.js, photoDimensions.js, photoEvidenceCoverage.js, photoGeometry.js, photoManagement.js, photoOverlay.js, planningZones.js, plumb.js, privacy.js, proElevationModel.js, proElevationView.js, proPlanView.js, proSequence.js, profiles.js, rigidBody.js, sampleStrategy.js, scopeFunnel.js, session.js, sessionFile.js, sessionHistory.js, sessionLibrary.js, sessionMeasures.js, sessionMerge.js, sessionPhotos.js, sessionReconciliation.js, sessionRevisit.js, sessionScope.js, sessionSlopes.js, sessionStages.js, sessionSync.js, settings.js, sinkAssembly.js, sinkAssemblyReport.js, slope.js, spatialElements.js, spatialLayout.js, storageQuota.js, surfaceGeometry.js, surveyDocument.js, surveyPoints.js, surveyProjectI18n.js, surveyProjects.js, surveySketch.js, textLimits.js, tuyaBle.js, units.js, validationEngine.js, voiceInput.js, wallFrame.js, wallPosition.js, xaiClient.js
---
SUMMARY FAIL=0 WARN=0 OK=62
FINAL REVIEW OK
REVIEW_EXIT:0
```

`npm run mongo:audit`, exit **1**, `ok` false, um `missing_media`. Citado em AC27-06. O comando não recebeu `--output` e não gravou relatório no repositório.

Browser, Chromium headless, servidor local na porta efémera: Home `Projetos e cômodos`; Escopo com os quatro níveis; Medir `2 · Medir` depois de nome e foto; Revisão `3 · Revisar` com o grupo de desenhos. Consola: o erro de `height="auto"`. O onboarding não estava visível neste perfil limpo.

## Limites

Não correram `npm test`, coverage, lint, typecheck, `format:check`, `pwa:check` nem `npm run probe`. D3 e a passada humana de leitor de tela não entram na fila. O código de produto, `index.html`, `css/`, `sw-precache.js` e o plano aberto não foram editados. A nota NT-ASB-LEV-001 em docx não foi executada e não foi apagada.
