# Auditoria de consistência, convergência e coerência — 21/09/2026

**Remediação:** C01–C05 corrigidos no código e na documentação canónica. O texto abaixo é o registo do achado, não o estado depois da correção. Fila aberta continua NT-MEDIA.

Análise do tree em disco. Não altera comportamento, não reabre ID fechado e não reescreve as atas de 19/09 e 20/09.

| | |
|---|---|
| HEAD | `ddee8dd82bcc79b57ea944c2cedbd12f79cef070` (2026-09-20, `fix: consistência 20/09 — ocupação da pia, progresso e docs`) |
| Contrato normativo | [CONTRATOS-OPERACIONAIS.md](./CONTRATOS-OPERACIONAIS.md) e [NT-ASB-VALIDACAO-001.md](./NT-ASB-VALIDACAO-001.md) |
| Fila aberta | [PLANO-PENDENCIAS.md](./PLANO-PENDENCIAS.md) |
| Sondas | imports Node dos módulos shipped (`js/domain/*`, `js/app/controllers/guideMeasuresController.js`, `scripts/ensure-mongo.mjs`, `scripts/mongo-documents.mjs`, `scripts/audit-mongo.mjs`). Sem reimplementar a regra no teste |

Limite do working tree: as sondas Node importaram o disco, não um checkout limpo de `ddee8dd`. `git diff` está vazio nos módulos cujo comportamento foi executado: `session.js`, `surveyDocument.js`, `validationEngine.js`, `export.js`, `consensus.js`, `units.js`, `floorPlanLayout.js`, `proSequence.js`, `evidencePhotoMerge.js`, `sessionFile.js`, `surveyProjects.js`, `guideMeasuresController.js`, `ensure-mongo.mjs`, `mongo-documents.mjs` e `index.html`. Esses ficheiros coincidem com o HEAD.

Já estavam sujos antes desta passagem, e não foram editados aqui: `js/ui/measurementPhotoEditor.js`, `js/domain/photoDimensions.js`, `js/domain/measurementPhotoI18n.js`, `js/ui/helpView.js`, `css/styles.css`, `scripts/gen-guia-campo-pdf.py`, `sw-precache.js`, `test/measurement-photo-editor-ui.test.js`, `test/measurement-photos.test.js`, `docs/GUIA-DE-CAMPO.md`, `docs/GUIA-DE-CAMPO.pdf` e PNGs de artefato. A última escrita desses fontes é 2026-09-21 06:28–06:39; esta ata foi criada às 19:02 do mesmo dia. O diff é o editor de várias cotas na mesma foto. A leitura de strings da ajuda usou o `helpView.js` sujo; o parágrafo de Falta/Atenção e o dos desenhos nos dois modos não fazem parte desse diff. Ajuda, guia e editor locais concordam no texto «Adicionar cota».

## Percurso shipped

Home (`#panel-home`, biblioteca Obra › local) → Escopo (faixa «Obrigatório para medir» em `index.html`: obra, nome, objectivo, foto, CTA «Continuar a medir»; o resto em `#intake-adjust-later`) → Medir `list` ou Profissional `pro` → Revisão (Conferência, Desenhos, Medidas, Exportar) → CSV/JSON e `splitSessionForMongo` / Atlas.

## Contrato vivo

| Verificação | Resultado no tree |
|---|---|
| Único item de código aberto | NT-MEDIA. Atlas, nesta passagem: 1 finding `missing_media`, sessão `sess_1789684565338_jfga7qq`, candidato `…::clarified::clar_fed614e2-07e4-47c9-a81c-78b301c5b916`, ficheiro `croqui-imagine-1.jpg`. Sem bytes no workspace. Raster não inventado |
| D3 e A11Y humana | Continuam só com pedido do dono. Não há tolerância por perfil de usuário. Checklist humano segue em `VALIDACAO-CAMPO-A11Y.md` |
| Captura | `normalizeGuideViewMode('wizard')`, valor inválido e campo ausente hidratam `list`. `pro` em levantamento `room` permanece `pro`. Projeto focado com `pro` hidrata `list` |
| Três leituras ou N/A | `recordTripleMeasure` com trio inválido não grava as-built. `markMeasureAbsent` é o N/A. A IA não grava mm: `applyAiWithoutTouchingObservations` com `overwriteObservations` devolve `ok: false`, `ai_cannot_overwrite_observations`; proposta com `asBuiltMm: 1` deixou o as-built já gravado (100,1) |
| Falta bloqueia ofício; Atenção não | Nicho: `diagonal_a` e `width_3` com `required: false`. Pia sem medidas: `width_3` sai na lista de Atenção; `width_1` sai na lista de Falta. O filtro de `fieldComplete` do projeto focado ignora `required === false` |
| Obra, local e objectivo | Palavras distintas na Home, no Escopo e na ajuda. Achado C02 no texto de erro da coleta geral |
| Referência conservadora | `target_*_bowl_width` e `_bowl_depth` → `obstacle_extent`. Trio 400/410/420 → `conservativeReferenceMm` `max_observed` 420 |

Fora desta passagem, como nas atas anteriores: CRDT, Tailscale Funnel, contas na nuvem, mm só por visão, IFC, PDF certificado, S3, GridFS, Mongoose, Decimal128, Pavimento, FF/FL ASTM.

## Achados novos

### C01 — `status: field_complete` com ofício incompleto

`buildTradeCompleteness`, ramo do levantamento completo (`js/domain/surveyDocument.js`):

```javascript
const fieldComplete = planningReady || (doc.surveyType && doc.workCondition.floor && hasDatum);
const status = planningReady ? 'planning_ready' : fieldComplete ? 'field_complete' : 'draft';
```

O resumo usa outro predicado, `oficioFieldComplete` (`fieldMissing.length === 0`).

Sonda: `patchSurveyDocument` com `surveyType: 'final'`, piso `finished` e `datum.originNote` preenchida, sem foto, sem diagonais, sem responsável. Retorno:

- `status`: `field_complete`
- `complete`: `false`
- `planningReady`: `false`
- `summaryLine`: `Faltam 4 de 8 para o documento de ofício.`

`session.completenessStatus` permanece `draft` (o campo gravado não é escrito por esta função). A Revisão (`js/app/shell/reviewUi.js`) mostra `summaryLine` e as etiquetas Falta/Atenção; não lê `trade.status`. O ecrã diz «Faltam». O objeto devolvido diz `field_complete`. O ramo de projeto focado não tem este atalho: ali `fieldComplete` é «todos os itens obrigatórios ok».

### C02 — coleta geral pede «nome do cômodo»

Rótulo shipped quando `locationKind === 'work'` (`js/app/shell/surveyProjectUi.js`): «Nome desta coleta (obrigatório)». O contrato e `HIERARQUIA-PROJETOS.md` usam essa frase.

`advanceFromIntake` (`js/domain/sessionStages.js`) devolve, com foto válida e nome vazio:

`O nome do cômodo é obrigatório (ex.: Cozinha, Banheiro, Salinha).`

Sonda: sessão hidratada `locationKind: 'work'`, `addWidePhoto` com PNG válido, `roomName` vazio → `ok: false` e essa frase. `onStartGuide` (`js/app/shell/guideHandlers.js`) copia `result.reason` para `#intake-error`. O glossário da faixa e o erro do gate não usam a mesma palavra.

### C03 — JSON de conflito ainda leva `adopted_value_mm`

`publicationSession` (`js/domain/export.js`) anula `asBuiltMm`, `finalMm` e `safeMm` do ponto em `measureConflicts` e marca o estado para o export identificar conflito. Não anula `adoptedValueMm`.

`exportCadBimJson` grava `adopted_value_mm: m.adoptedValueMm ?? m.asBuiltMm`.

Sonda: tomada 100/100/100 com `adoptedValueMm: 100` e `measureConflicts` apontando esse id. JSON:

- `status`: `conflict`
- `as_built_mm`: `null`
- `safe_mm`: `null`
- `adopted_value_mm`: `100`

O CSV deixa `as_built_mm` e `safe_mm` vazios e mantém média/mediana nas colunas estatísticas. `stripEmbeddedMedia` esvazia `data:image` dentro das variantes (`sketch` e foto aninhada passam a `''`). `splitSessionForMongo` grava `schemaVersion` 9 e o body sem `data:image`.

### C04 — fluxo de 30 segundos do README limita desenhos ao Profissional

`README.md`, passo 5 da secção «Fluxo em 30 segundos»: «planta/elevação (Pro)».

A ajuda `21 · Planta, elevações…` (`js/ui/helpView.js`, primeiro parágrafo do tópico) diz que planta, frontal e perfil aparecem no Medir e no Profissional. O guia de campo §3.5 diz o mesmo: «Vale no Medir e no Profissional». `DOCUMENTACAO.md` §7c descreve as vistas (retângulo, polilinha, percurso Pro, envelope) sem essa frase; a frase dos dois modos está no item 41 do histórico do mesmo ficheiro.

Sonda Medir, quatro paredes 3000 / 2000 / 2800 / 2000 mm: `buildFloorPlanLayout` devolve `shape: 'polyline'`, `nudgePro: true`, `fitErrorMm: 200`, `closed: false`. Não fecha retângulo em silêncio.

### C05 — o arquivo de fases fechadas ainda se oferece como fila do D3

`PLANO-VIGENTE.md` abre dizendo que o próximo trabalho está em `PLANO-PENDENCIAS.md` e que ele próprio não é a fila. O fecho do §4 diz: «Se o dono decidir, a decisão vira tarefa neste arquivo».

`PLANO-PENDENCIAS.md` §2 mantém D3 fora da fila até pedido do dono. Não há tabela de tolerância por perfil no domain. A tolerância shipped é a do projeto mais o multiplicador da trena (`resolveSpreadToleranceMm`).

## Pilares

### (a) Medidas, NT-ASB, `safeMm`, papel geométrico

Achado **C01** no status de ofício do levantamento completo. Nos pontos do contrato, sem defeito novo:

- `finalizeTriple(100.06, 100.06, 100.06)`: `minMm` 100,06, `asBuiltMm` 100,1, `safeMm` 100,06. `safeMm` não sobe acima do mínimo cru.
- `canonicalInputMm(100.06)` é 100,1 (grade 0,1 do DDL). `recordTripleMeasure` da tomada 100,06 três vezes grava `minMm`, `asBuiltMm` e `safeMm` 100,1. O seguro iguala o mínimo já quantizado; não o ultrapassa. A precisão de ecrã 1/5/10 mm continua só de exibição (`canonical_precision_display_only` em `audit.js`).
- Papel da largura e da profundidade ocupadas da cuba: `obstacle_extent`, referência 420 mm. `diagonal_a` de nicho é `clearance` e `required: false`. `baseboard_1_thickness` é `obstacle_extent`; `baseboard_1_height` é `clearance`. `target_*_obstacle_1_x` cai em `obstacle_extent` pelo regex de obstáculo; `bowl_x` cai em `other`. O contrato nomeia largura/profundidade da pia, não esse offset.
- Aceite de spread 100/108/100: a gravação fica `recollect` com as-built nulo; depois de `acceptSpreadMeasure`, `repeatRuleStatus` é `fail`, `evaluateRepeatRule` devolve `fail`, `measureReadyForPlanning` é falso e `canApproveTechnicalReview` é falso com `repeat_amplitude`.
- Vão 1200 mm em parede 1000 mm com `hostWallId`: `recordTripleMeasure` conserva 1200; `planningReady` fica falso e o item `openingWallRun` fica `ok: false`. Não reabre X07/X07b.
- Sessão vazia: coleta `in_progress`, documento `draft`, verificação `incomplete`, revisão técnica `not_done`, `fabricationReady: false`, `surveyTypeIsNotVerification: true`.

Fecho: achado C01.

### (b) Persistência e navegação depois de falha ao gravar

Sem defeito novo. `createGuideMeasuresController`, `onNext`, `persist` devolvendo `{ ok: false }`: resultado `{ kind: 'storage_failed', ok: false }`, `stepIndex` permanece 0, `stage` permanece `guided_measure`. O controller repõe o estado anterior (`guideMeasuresController.js`, `persistNavigation`).

Trio incompleto não navega: `autoSaveCurrentMeasureIfNeeded` em `guideHandlers.js` devolve `blocked: true` e a frase «Leituras incompletas. Complete as 3 leituras ou use “Limpar última” até esvaziar os campos para sair.» Entrada no Medir com `persist` falso repõe a sessão anterior (`onStartGuide`).

Fecho: sem defeito novo.

### (c) Merge, fotos e lápides

Sem defeito novo. `mergeEvidencePhotos`: lista local vazia, sem lápide, conserva `wide_a` que só está no remoto. Lápide `{ kind: 'wide', id: 'wide_a' }` nos dois lados remove o id. `stripEmbeddedMedia` tira raster aninhado em `measureConflicts`.

Fecho: sem defeito novo.

### (d) Export e raster

Achado **C03** (`adopted_value_mm`). As-built e seguro aprovados saem nulos no conflito. O body Atlas da sonda não contém `data:image`.

Fecho: achado C03.

### (e) Medir `list` e Profissional

Sem defeito novo. Hidratação na tabela do contrato vivo. Quatro paredes desiguais não viram retângulo (`nudgePro`, Δ 200 mm). `insertProWallAfter(session, null)` acrescenta parede `order` 1; id inexistente devolve `ok: false`, «Parede de referência não encontrada.» Projeto focado não permanece `pro`. `index.html` não tem `btn-capture-mode-wizard`.

Fecho: sem defeito novo.

### (f) Obra, local, objectivo e projetos focados

Achado **C02**. No resto, sem defeito novo: faixa «Obrigatório para medir», opção «Coleta geral do imóvel», objectivos nicho/parede/pia/cortina/persiana em `beginSurveyProject`, medidas `target_<id>_<campo>`, Profissional recusado no alvo focado.

Fecho: achado C02.

### (g) Schema 9 e DDL 6

Sem defeito novo no código. `SESSION_SCHEMA_VERSION` 9. `MONGO_SCHEMA_REVISION` 6. Validadores das nove coleções; `asBuiltMm` com `multipleOf: 0.1`. `splitSessionForMongo` grava `schemaVersion` 9.

Atlas alcançado (`npm run mongo:audit`, database `asbuildo`, revisão 6). Contagens: projects 1, sessions 1, media 5, mediaChunks 0, snapshots 12, catalog 1, sessionTombstones 18, sessionMutationGuards 19, measurementPhotoJobs 0. `invalidCount` 0 em todas. `ok: false` por um único `missing_media` — o croqui NT-MEDIA. A base não está limpa. Não houve volta de sync de aparelho nesta passagem; a auditoria foi só leitura.

Fecho: sem defeito novo.

### (h) Documentação canónica e ajuda contra o código

Achados **C04** e **C05**.

Sem defeito novo no resto confrontado: ajuda 04 descreve Medir em lista e Profissional sem toggle Guiado; ajuda 05 diz que a análise não cria milímetros; ajuda 20 separa Falta e Atenção; ajuda 21 cobre desenhos nos dois modos; `index.html` usa «Obrigatório para medir». Contagens vivas desta passagem: 89 ficheiros em `js/domain`, 30 em `js/ui`, 199 `*.test.js`. O README cita 89 e 199 na árvore do repositório. O 30 está em `DOCUMENTACAO.md` §9.4, não no README. O diff local da ajuda e do guia acompanha o editor de várias cotas; não é divergência entre si.

Fecho: achados C04 e C05.

## IDs fechados

P1–P3, N1–N26, X01–X16, D2, D-S5, DXF-PLANTA e `insertProWallAfter` permanecem fechados. O que esta passagem reexecutou (hidratação `wizard`, papel da pia, aceite de spread que continua `fail`, vão×host que bloqueia `planningReady` e mesmo assim grava o trio, planta Medir que não inventa retângulo, inserção de parede) reproduz o contrato já fechado. Não há ID antigo reaberto.

## Residual e limites

NT-MEDIA continua aberto. Sem JPEG/PNG originais do croqui `clar_fed614e2-07e4-47c9-a81c-78b301c5b916`, o finding fica. D3 e a passada humana de leitor de tela não entram nesta fila.

Esta passagem não correu `npm test` nem coverage. O critério foi o comportamento das funções shipped e o texto do produto, não uma suíte verde.
