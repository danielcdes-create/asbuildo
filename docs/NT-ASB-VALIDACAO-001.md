# NT-ASB-VALIDACAO-001 — mapa de diagnóstico e contrato

**Fonte:** `G:\Meu Drive\ASBUILDO_Nota_Tecnica_Aprimoramento_v1.0.md` (Drive `1B8XaMoEd8I7ZTGtN16VdRSeaH2Mmfhra`).  
**Caso:** obra 2304 · Suíte · Nicho para guarda-roupa · sessão `sess_1789684565338_jfga7qq`.  
**Bytes originais:** ausentes neste workspace. Fixture rotulada: `test/fixtures/nt-asb-2304-synthetic.json` (somente resumos da NT; r1/r2/r3 não reconstruídos).

Motor: `js/domain/validationEngine.js`. Relatório e JSON consomem `evaluateSession`.

## D01–D10

| ID | Classe de causa | Funções | Correção |
|---|---|---|---|
| D01 | relatório + configuração | `formatSurveyDocumentHeader`, `evaluateProcessStates` | Coleta, documento, verificações e revisão técnica são independentes. `surveyType: final` não implica verificado nem apto para fabricação. |
| D02 | cálculo + entrada | `evaluateRectangleDiagonalHypothesis`, `listOpeningSquareProofs` | Hipótese retangular nomeada; sem pontos/plano → `insufficient_data`. Irregular consistente não é rejeitado. |
| D03 | cálculo | `acceptSpreadMeasure`, `evaluateRepeatRule` | Aceite grava exceção; regra permanece `fail`; amplitude e leituras intactas. 5 mm é critério legado identificado. |
| D04 | entrada + cálculo | `evaluatePlumbContext` | Valor de prumo preservado; Δ/H pendente sem direção/altura-base; sem desconto automático em L/P. |
| D05 | cálculo | `conservativeReferenceMm` | `clearance` → mínimo observado; `obstacle_extent` → máximo observado. Rodapé 9–11 mm: ocupação conservadora = 11 mm. Largura/profundidade ocupada de cuba/sifão/tubo/apoio (`_width`/`_depth`) no projeto sob pia: máximo. |
| D06 | armazenamento + relatório | `evaluateInterference` | Interferência confirmada sem geometria = pendência; mm não saem do sketch. |
| D07 | relatório + configuração | `reportedQuantities` | Quantidades do relatório = entidades confirmadas/medidas, não `?? 1` do formulário. |
| D08 | relatório | `existingSemanticSections` | Módulo visual desligado não esconde nem declara ausentes dados já registrados. |
| D09 | relatório + configuração | `projectDerivationStatus` | Chapa/folga são derivações. 118 mm não vira 18; folga 0 ≠ folga não definida. |
| D10 | relatório + armazenamento | `measureLayerView` | Método de adoção explícito; média ≠ mediana não é erro. |

## Estados independentes

| Dimensão | Valores |
|---|---|
| Coleta | `in_progress` · `closed` |
| Documento | `draft` · `frozen` · `superseded` |
| Verificações | `not_run` · `incomplete` · `inconsistencies` · `consistent_on_executed` |
| Revisão técnica | `not_done` · `reviewed_with_restrictions` · `approved_for_declared_purpose` |

Bloqueio de aprovação: `canApproveTechnicalReview` (domínio = API = UI). A Revisão chama o mesmo gate em `renderTradeCompleteness`; `planningReady` não sobe com spread aceito (`fail`). Emissão de relatório: `incrementSurveyRevision` (botão da Revisão) grava `frozenSnapshot` (relatório+JSON); `recordTripleMeasure` / `patchSurveyDocument` invalidam e preservam o snapshot. Prumo de projeto focado não herda H da altura do nicho.

## Testes

`test/nt-asb-validacao-001.test.js` cobre T01–T20 nas funções enviadas.
