# Auditoria de convergência, consistência, coerência, lógica e UI/UX — 23/09/2026

**Remediação:** K01–K04 corrigidos no código e na documentação canónica. O texto abaixo é o registo do achado, não o estado depois da correção. Fila aberta continua NT-MEDIA. Os itens 1–12 da avaliação dimensional não foram riscados.

Análise do tree em disco. Não altera comportamento, não reabre ID fechado e não substitui [PLANO-PENDENCIAS.md](./PLANO-PENDENCIAS.md) como fila. As atas de 19/09, 20/09 e 21/09 ficam como estavam.

| | |
|---|---|
| HEAD | `caa01c9171f9a9f6f18c5c9e1fd71851d835f62b` (`feat: fecha o bloco posterior da nota dimensional`) |
| Lido em | 23/09/2026, módulos importados do disco, não de um checkout limpo |
| Contrato normativo | [CONTRATOS-OPERACIONAIS.md](./CONTRATOS-OPERACIONAIS.md) e [NT-ASB-VALIDACAO-001.md](./NT-ASB-VALIDACAO-001.md) |
| Fila aberta | [PLANO-PENDENCIAS.md](./PLANO-PENDENCIAS.md) — continua só NT-MEDIA até o dono adoptar os achados abaixo |
| Sondas | `recordTripleMeasure`, `finalizeTriple`, `conservativeReferenceMm`, `criticalTreatmentSize`, `computeZoneFit`, `evaluateRectangleDiagonalHypothesis`, `exportMeasuresCsv`, `exportCadBimJson`, `exportHumanReport`, `exportDxfR12`, `stripEmbeddedMedia`, `splitSessionForMongo`, `advanceFromIntake`, `buildTradeCompleteness`, `createGuideMeasuresController.onNext`, `fitReferencePlane`, `buildFloorPlanLayout` |

Working tree sujo antes desta passagem, e não editado aqui: `css/styles.css`, `index.html` (só o rótulo do vínculo da foto), `js/app/shell/photoGalleries.js`, `js/app/shell/surveyProjectUi.js`, `js/domain/photoEvidenceCoverage.js`, `js/domain/photoOverlay.js`, `js/domain/surveyProjectI18n.js`, `js/ui/photoOverlayEditor.js`, testes desses ficheiros e dois PNG em `artifacts/`. Os achados K01–K03 estão em ficheiros que esse diff não toca (`openingControl.js`, `validationEngine.js`, `i18n.js`, `helpView.js`). A legenda «Seguro / encaixe» de `index.html` também não entra nesse diff.

## Veredito por superfície

| Superfície | Veredito |
|---|---|
| Design e interface | Achado **K02**. O ecrã chama o mínimo legado de encaixe em toda a medida. O relatório humano do obstáculo diz para não usar esse mínimo. |
| Transições de ecrã | Sem defeito novo executado. `onNext` com `persist` falso devolve `storage_failed`, `stepIndex` 0 e `stage` `guided_measure`. O browser não foi percorrido. |
| Modelo de dados (sessão 9, DDL 6) | Sem defeito novo no código. `SESSION_SCHEMA_VERSION` 9. `MONGO_SCHEMA_REVISION` 6. Achado de texto **K04** no parágrafo «oito coleções». |
| Cálculos | Achado **K01**. Fora do vão, recolhimento ausente vira 0 mm e publica largura. `safeMm` não ultrapassa o mínimo. Plano, grau, giro e cantos do rebaixo seguem o contrato. |
| Motor de validação | Achado **K03**. Sem pontos/plano confirmados, residual 0 mm, a mensagem diz que as diagonais não coincidem. Residual de 40 mm com pontos e plano confirmados fica `fail`. Aceite de spread permanece `fail`. |
| Export (CSV, JSON, DXF e raster) | Sem defeito novo. CSV da cuba 418/419/420: `status` ok, `as_built_mm` 419, `safe_mm` 418, `geometric_role` `obstacle_extent`, `conservative_reference_mm` 420 (`exportMeasuresCsv`). JSON de conflito anula as-built, seguro e `adopted_value_mm`. `stripEmbeddedMedia` e o body do `splitSessionForMongo` ficam sem `data:image`. DXF do Medir: 4 LINE em WALLS e 0 em OPENINGS. O relatório humano publica o máximo. |

## Veredito por eixo

| Eixo | Veredito |
|---|---|
| Convergência (contrato × código) | O contrato reexecutado segura, excepto **K01**: `criticalTreatmentSize` publica milímetro que `projectStationAsBuilt` devolveu null. |
| Consistência (texto da UI × domínio) | **K02**. `t('guide.final.safe')` e a coluna Seguro mostram o mínimo. `exportHumanReport` e `exportMeasuresCsv` do mesmo ponto dizem que a ocupação é o máximo. |
| Coerência (docs × código) | **K04**, só em duas frases sondadas. A avaliação diz que residual grande não fica `fail`; a função devolve `fail` com 40 mm. O modelo diz oito coleções na linha 148 e nove na linha 123. A lista «O que falta» não se fecha: o item 10 é o **K01**. |
| Lógica | **K03**. `evaluateRectangleDiagonalHypothesis` com residual 0 mm escreve que as diagonais não coincidem. O estado `insufficient_data` está certo; a frase não. |
| UI/UX | **K02** no rótulo de encaixe e na ajuda. Transição: `onNext` não muda o passo quando `persist` falha. O browser não foi clicado. |

## Contrato vivo — o que esta passagem reexecutou

| Verificação | Observado |
|---|---|
| Três leituras | `finalizeTriple(100.06, 100.06, 100.06)`: `minMm` 100,06, `asBuiltMm` 100,1, `safeMm` 100,06. `safeMm` não sobe acima do mínimo cru. `recordTripleMeasure` da tomada 100,06 três vezes grava os três campos a 100,1. Trio inválido não substitui o as-built anterior. |
| Papel geométrico | `target_<id>_bowl_width` com 418/419/420: `obstacle_extent`, `safeMm` 418, referência conservadora `max_observed` 420. `exportMeasuresCsv`: `safe_mm` 418, `conservative_reference_mm` 420. Relatório: «não usar o mínimo». |
| C01 | Tipo final + piso acabado + origem, sem o resto do ofício: `status` `draft`, `complete` false, resumo «Faltam 4 de 8». |
| C02 | Coleta geral com foto e nome vazio: `ok` false, «O nome desta coleta é obrigatório.» |
| C03 | JSON de conflito: `status` `conflict`, `as_built_mm` null, `safe_mm` null, `adopted_value_mm` null. |
| Raster | `stripEmbeddedMedia` e `sessionDoc.body` do split sem `data:image`. Schema do documento 9. |
| Captura | `wizard` hidrata `list`. Valor inválido hidrata `list`. `pro` sem sessão permanece `pro`. |
| Planta Medir | Paredes 3000/2000/2800/2000: `shape` `polyline`, `nudgePro` true, `fitErrorMm` 200, `closed` false. |
| DXF | Essas quatro paredes: 4 LINE em WALLS, 0 em OPENINGS. Sessão sem parede: 0 e 0. |
| Vão × hospedeira | Porta 1200 mm em parede 1000 mm: `ok` false, `deltaMm` 200, `planningReady` false, as-built gravado 1200. |
| Inserir parede | `insertProWallAfter(session, null)` devolve `ok` true e `order` 1. Id inexistente: `ok` false, «Parede de referência não encontrada.» |
| IA | `applyAiWithoutTouchingObservations` com `asBuiltMm: 1` e `overwriteObservations`: `ok` false, `ai_cannot_overwrite_observations`. O as-built 1000 permanece. |
| Spread | 100/108/100 aceite: `repeatRuleStatus` `fail`, `canApproveTechnicalReview` false, `repeat_amplitude`. |
| Obra vazia | `groupEntriesByProject([], { projects: [{ id: 'proj_vazia', name: 'Casa vazia' }] })` devolve o grupo com `entries` []. |
| Navegação | `createGuideMeasuresController`, `persist` devolve `{ ok: false }`, `onNext`: `{ kind: 'storage_failed', ok: false }`, passo continua 0, estágio `guided_measure`. |
| Nota posterior | Três cantos não colineares publicam plano. Dois pontos e fila colinear devolvem null. Grau 3/5/10/10,1 → A/B/C/D; null sem número. Giro `sliding` e `unknown` devolvem null. Rebaixo sem cantos devolve []. |
| NT-MEDIA | Ver residual. Bytes não inventados. |

Fora desta passagem, como nas atas anteriores: CRDT, Tailscale Funnel, contas, milímetro só por visão, IFC, PDF certificado, S3, GridFS, Mongoose, Decimal128, Pavimento, FF/FL ASTM. D3 e a passada humana de leitor de tela não entram na fila.

## Achados novos

### K01 — fora do vão, recolhimento ausente vira 0 mm

`criticalTreatmentSize` (`js/domain/openingControl.js`):

```javascript
widthMm: base == null ? null : roundMm(base + (left || 0) + (right || 0)),
```

`left` e `right` vêm de `projectStationAsBuilt`. Sem leitura, o valor é null. `null || 0` publica zero.

Sonda, persiana, larguras 900 e 800, montagem `outside`, nenhum recolhimento gravado:

- `widthMm`: 800
- `retractionLeftMm`: null
- `retractionRightMm`: null
- `reason`: null

Com só o recolhimento esquerdo a 100 mm, `widthMm` passa a 900 e `computeZoneFit` grava `recommended.widthMm` 900 e `trackWidthMm` 900. Recolhimento direito medido a 0 mm também dá 900. Ausente e zero medido ficam iguais.

A largura de fora do vão devia ser a largura mínima mais os dois recolhimentos medidos. Sem um lado, o número não existe. O 800 e o 900 acima não foram lidos na trena.

Correção pretendida: em `outside` e `ceiling`, `widthMm` fica null enquanto `retraction_left` ou `retraction_right` não for um número finito. Zero medido continua zero. `computeZoneFit` não pode cair no ramo legado que soma `sideMm` 150 de `DEFAULT_CLEARANCES` quando a montagem já é fora do vão e só falta o recolhimento: nesse caso a largura recomendada também fica null.

### K02 — o ecrã chama o mínimo de encaixe; o relatório do obstáculo manda não usá-lo

Cuba de projeto sob pia, leituras 418 / 419 / 420, `recordTripleMeasure`:

- `status`: `ok`
- `safeMm`: 418
- `asBuiltMm`: 419
- `conservativeReferenceMm`: `max_observed` 420

`exportHumanReport` escreve: «mínimo (legado “seguro”) 418 mm» e «referência conservadora de ocupação = máximo observado 420 mm (não usar o mínimo)».

No mesmo produto, o rótulo de confirmação é outro. `t` (`js/domain/i18n.js`), chave `guide.final.safe`, locale `pt-BR`, devolve «Seguro / encaixe (mínimo):». `index.html` linha 2319: «Seguro / encaixe = mínimo das 3 leituras.» Linha 2959: «Seguro / encaixe = mínimo.» `renderHelpContent` (`js/ui/helpView.js`, tópico `readings`) contém «Seguro é o menor valor controlante.» `renderReviewStage` (`js/ui/reviewView.js`) faz `safe = formatLinear(e.safeMm, …)` na coluna Seguro.

Quem confirma no guia vê 418 mm como encaixe. O relatório do mesmo ponto diz para não usar 418 mm. No caminho de recoleta (400 / 410 / 420) o relatório só imprime o intervalo «400 mm – 420 mm»; a frase do papel geométrico fica no ramo em que a medida já está ok.

Correção pretendida: não mudar o `safeMm` guardado. Na confirmação, na coluna da revisão e no texto de ajuda, medida `obstacle_extent` mostra o máximo observado como referência de ocupação, ao lado do mínimo legado. A frase do papel geométrico do `exportHumanReport` também sai quando a medida está em recoleta, sem adoptar valor. A legenda universal de `index.html` deixa de dizer que todo encaixe é o mínimo.

### K03 — mensagem de diagonal mente com residual 0 mm

`evaluateRectangleDiagonalHypothesis` (`js/domain/validationEngine.js`). Largura 3000, altura 4000, as duas diagonais iguais a √(W²+H²), `pointsConfirmed` false, `planeConfirmed` false:

- `status`: `insufficient_data`
- `squareProved`: false
- `maxAbsResidualMm`: 0
- `message`: «As diagonais não coincidem com o modelo retangular de referência. Confirme os pontos e o plano da medição; a parede também pode ser irregular.»

O estado está certo: sem confirmação não há `pass`. A frase diz que as diagonais não coincidem, e o residual observado é 0 mm. Com pontos e plano confirmados e residual 40 mm, o estado é `fail`. Isso não se reabre.

Correção pretendida: `insufficient_data` diz que faltam a confirmação dos pontos ou do plano, e não afirma divergência. A frase de divergência fica no `fail`, quando `maxAbsResidualMm` passa de 15 mm.

### K04 — duas frases de documentação, e só essas

Não fecha a lista «O que falta» da avaliação. O item 10 dessa lista (fora do vão ou no teto = largura mais recolhimento) é o **K01**, ainda vivo em `criticalTreatmentSize` (`js/domain/openingControl.js`, `null || 0`). Os outros itens dessa lista não tiveram uma função e um valor observados nesta passagem, por isso não se riscam.

O que a sonda mostrou:

- `docs/AVALIACAO-NOTA-LEVANTAMENTO-DIMENSIONAL.md` linha 122: «A hipótese retangular não fica `fail` por residual grande: ou falta ponto/plano, ou passa.» `evaluateRectangleDiagonalHypothesis` com pontos e plano confirmados e residual 40 mm devolve `status` `fail`.
- `docs/MODELO-DADOS-MONGODB.md` linha 148: «A implementação de fotos cotadas amplia o conjunto para oito coleções.» A linha 123 do mesmo ficheiro define validadores para as nove coleções (`projects`, `sessions`, `media`, `mediaChunks`, `snapshots`, `catalog`, `sessionTombstones`, `sessionMutationGuards`, `measurementPhotoJobs`). `MONGO_SCHEMA_REVISION` lido do código é 6.

Correção pretendida: corrigir a frase do residual na linha 122 e a contagem da linha 148 para as nove coleções da linha 123. Não riscar os itens 1–12. Não reescrever as atas datadas.

## Plano de recuperação

Ordem: o que publica milímetro que a trena não leu; depois o rótulo que manda usar o extremo errado; depois a mensagem falsa; por último o texto. Um ID de cada vez. Esta ata não implementa nada e não mexe em `PLANO-PENDENCIAS.md`.

| Ordem | ID | Criticidade | Onde | Correção |
|---|---|---|---|---|
| 1 | K01 | Milímetro inventado, entra em `computeZoneFit` | `criticalTreatmentSize` em `js/domain/openingControl.js`; ramo `curtain` de `computeZoneFit` em `js/domain/planningZones.js` | Largura de fora/teto só com os dois recolhimentos finitos. Null não vira 0. Não cair na folga padrão de 150 mm. |
| 2 | K02 | Encaixe mostrado é o mínimo quando a ocupação conservadora é o máximo | `js/domain/i18n.js` `guide.final.safe`; `index.html` legendas; `js/ui/helpView.js`; `js/ui/reviewView.js`; ramo de recoleta de `exportHumanReport` | Mostrar a referência conservadora. Manter `safeMm` como mínimo legado. Frase do obstáculo também na recoleta. |
| 3 | K03 | Mensagem afirma divergência com residual 0 | `evaluateRectangleDiagonalHypothesis` em `js/domain/validationEngine.js` | Texto de `insufficient_data` pede confirmação. Não dizer que as diagonais discordam. |
| 4 | K04 | Duas frases desencontradas do que a sonda leu | `AVALIACAO-NOTA-LEVANTAMENTO-DIMENSIONAL.md` linha 122 contra `evaluateRectangleDiagonalHypothesis` (`fail` com residual 40 mm); `MODELO-DADOS-MONGODB.md` linha 148 («oito coleções») contra a linha 123 (nove coleções) | Corrigir só essas duas frases. Não riscar os itens 1–12. O item 10 continua no K01. |

Não entram nesta recuperação: P1–P3, D2, D-S5, N1–N26, X01–X16 (incluindo X07b e X12b), C01–C05, DXF-PLANTA, `insertProWallAfter`, bloco posterior da nota dimensional, D3, passada humana de leitor de tela, CRDT, Funnel, contas, milímetro só por visão, IFC, PDF certificado, S3, GridFS, Mongoose, Decimal128, Pavimento, FF/FL ASTM.

## Residual NT-MEDIA

`npm run mongo:audit` no database `asbuildo` (23/09/2026) terminou `ok: true`, `findings` []. Contagens: projects 1, sessions 2, media 2, mediaChunks 0, snapshots 13, catalog 1, sessionTombstones 20, sessionMutationGuards 22, measurementPhotoJobs 0. `invalidCount` 0 em todas.

Leitura directa, sem gravar raster: a sessão `sess_1789684565338_jfga7qq` não está em `sessions`. Não há documento de `media` dessa sessão. O corpo não menciona `clar_fed614e2-07e4-47c9-a81c-78b301c5b916`. Nenhum ficheiro do workspace tem esse id ou o nome `croqui-imagine-1` no nome. A auditoria de 21/09 via um finding `missing_media` com uma sessão e cinco mídias. Nesta leitura a sessão saiu da base; os bytes originais não apareceram. NT-MEDIA continua aberto. Sem JPEG/PNG reais, não há reprocessamento.

## Limites

Não houve clique no browser, `npm test` nem coverage. `createSurveyProjectUi` não foi executado: o painel precisa de DOM. O diff local do editor de fotos e da lista de projectos ficou de fora dos achados. Obra física e leitor de tela continuam fora.
