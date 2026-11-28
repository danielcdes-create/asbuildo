# Nota Técnica de Implementação e Validação — Evolução da Inteligência Geométrica, Metrológica e Documental do Asbuildo (`v2.1.9`)

**Documento:** `NT-ASB-EVOLUCAO-2026-11-27`  
**Versão das regras canônicas:** `NT-ASB-GEO-2.0` (`CANONICAL_MEASUREMENT_RULE_VERSION`)  
**Versão do produto:** `2.1.9` (`versionCode: 20109` · Schema de sessão `v10` retrocompatível)  
**Caso real de referência validado:** **Painel TV Suíte** (`2304 — Suíte`, sessão `sess_1795354942748_twvtc4v`, projeto `p_27fa3119dec34ecaa2570d86f34b709b`, 39 itens)

---

## 1. Diagnóstico Inicial (§34.1)

Antes de qualquer alteração de código, foram auditados integralmente os contratos de dados, os 98 módulos de domínio existentes, as 33 views puras de interface, os exportadores (`export.js`), o backend Rust (`crates/asbuildo-core` e `asbuildo-server`) e as suítes de teste. A classificação individual de cada requisito da Nota Técnica encontra-se abaixo:

| Seção / Requisito | Classificação inicial | Evidência da auditoria pré-implementação |
|---|---|---|
| **§4. Fonte única de verdade para cálculos e interpretações** | **Implementado com inconsistências** | `validationEngine.js` possuía `measureLayerView` e `evaluateSession`, mas `exportMeasuresCsv`, `buildIllustratedReportHtml`, `exportHumanReport` e `reviewView.js` recalculavam independentemente colunas conservadoras e rótulos de status (`safeMm` vs `conservativeReferenceMm`, `m.asBuiltMm == null`). |
| **§5. Semântica de medida conservadora por papel geométrico** | **Implementado com inconsistências** | `conservativeReferenceMm` tratava `clearance` (mín.) e `obstacle_extent` (máx.), porém classificava `::plumb` como `other` (retornando `none` no CSV enquanto o PDF exibia `safeMm = 23 mm`) e não possuía os papéis `geometric_deviation` (`max_magnitude`) nem `qualitative` (`semantic`). |
| **§6. Separação multidimensional dos status** | **Parcialmente implementado** | `MeasureEntry.status` concentrava estados heterogêneos; itens qualitativos (`electrical_*_function`) gravavam `asBuiltMm: null` e `status: 'ok'`, fazendo exportadores baseados em `asBuiltMm == null` ou `pointFunction` divergirem. Faltavam as 5 dimensões canônicas independentes por medição. |
| **§7. Tratamento estatístico e incerteza metrológica** | **Parcialmente implementado** | `consensus.js` calculava média, mediana, mínimo, máximo, amplitude e detecção de outlier, mas não calculava desvio-padrão amostral de Bessel ($s$, $n-1$) nem estimava incerteza combinada $u_c$ (GUM Tipo A + Tipo B) a partir da exatidão/resolução declarada do instrumento. |
| **§8. Precisão numérica, arredondamento e quantização** | **Implementado com inconsistências** | O armazenamento em grade canônica `0,1 mm` existia (`canonicalInputMm`), mas `formatLinear` arredondava `11,5 mm` para `12 mm` na grade padrão `precisionMm = 1` mesmo quando solicitada preservação sub-milimétrica, e faltava quantização inteira direcional por papel geométrico (`floor` em vãos, `ceil` em obstáculos/desvios). |
| **§9. Sistema de coordenadas local e datum explícito** | **Parcialmente implementado** | `coordinateAxes.js` e `surveyDocument.js` definiam convenção `X, Y, Z` e `session.datum`, porém faltavam avaliação estruturada de origem compartilhada entre estações e marcação visual explícita de `(0,0) NPA` nas elevações catalogadas. |
| **§10. Modelagem geométrica completa do desaprumo** | **Parcialmente implementado** | `plumb.js` calculava `mm/m`, `%` e graus quando havia altura base, mas truncava casas decimais, não suportava leituras com sinal em todos os fluxos, e faltavam campos dedicados na UI do guia para altura efetiva parcial (`plumbBaseHeightMm`) e estação horizontal (`plumbPositionXMm`). |
| **§11. Avaliação inteligente da planicidade (malha 3×3 + SVG)** | **Parcialmente implementado** | `openingControl.js` ajustava plano `z = ax + by + c` básico, mas faltavam decomposição estruturada entre método de plano comum vs. régua local, resíduos por célula, classificação de curvatura/empeno e mapa gráfico SVG divergente sem interpolação fictícia. |
| **§12. Correlação larguras, alturas, diagonais e níveis** | **Parcialmente implementado** | `validationEngine.js` avaliava hipótese retangular (`T06`) e quadrilátero (`T07`), mas faltava motor consolidado correlacionando afunilamento horizontal (`width_1..3`), variação vertical (`height_1..3`), esquadro (`D1/D2`) e nível do apoio sem atribuir causa única não medida. |
| **§13. Envelopes geométricos (4 níveis + maior retângulo útil)** | **Parcialmente implementado** | Existiam `intersectAxisIntervals` (`T09`) e `planningZones.js`, mas faltava a separação explícita nos 4 níveis (dimensional observado, geométrico reconstruído + maior retângulo útil inscrito, operacional livre de interferências e dimensão recomendada de projeto). |
| **§14. Semântica correta das profundidades (fim da planta 2420×12)** | **Implementado com inconsistências** | `floorPlanLayout.js` incluía `'baseboard_depth'` em `envelopeDepthKeys('wall')`, convertendo a projeção do rodapé (`11,5 mm`) em profundidade de cavidade da parede e gerando a planta degenerada `2420 × 12 mm`. |
| **§15. Modelagem geométrica de pontos elétricos e interferências** | **Parcialmente implementado** | Coordenadas `X/Y` e função do ponto existiam, mas faltava cálculo explícito de faixas ocupadas `[X - L/2, X + L/2] × [Y - A/2, Y + A/2]`, distância centro a centro (`ΔX`) e folga livre entre bordas dos espelhos sem inventar `120 mm` quando a altura do espelho não foi medida. |
| **§16. Avaliação paramétrica do espaço frontal e circulação** | **Parcialmente implementado** | `clearance_front` era coletado, mas faltava avaliação paramétrica calculando espaço livre remanescente (`clearance_min - projeção_conjunto`) e restrições operacionais/logísticas. |
| **§17. Adaptação dinâmica do plano de coleta e reuso de superfície** | **Já implementado (estendido)** | `interventionChecklist.js` já operava regras condicionais (`NT-ASB-LEV-001`); foi estendido com classificação formal nas 5 classes de aplicabilidade (§17.3) e avaliação de equivalência/reuso de observações de superfície (§17.2). |
| **§18. Índice ponderado e indicadores separados de completude** | **Não implementado** | Existia apenas contagem linear simples de etapas concluídas; faltavam os indicadores independentes (obrigatórias, aplicáveis, verificações críticas, pendências de recoleta, revisão técnica e índice ponderado sem inflar denominador com itens `N/A`). |
| **§19. Portão explícito de aptidão para fabricação e instalação** | **Parcialmente implementado** | `canApproveTechnicalReview` verificava revisão básica, mas faltava um portão objetivo verificando todos os 10 bloqueadores técnicos de fabricação, registro formal rastreável (`fabricationApproval`) e invalidação automática ao editar medidas/datum. |
| **§20. Elevação frontal automaticamente cotada** | **Parcialmente implementado** | `generateCatalogWallElevationSvg` desenhava retângulo e pontos básicos, porém sem cotas externas paralelas por estação, sem `ΔX` entre pontos elétricos, sem marcador de datum `(0,0) NPA` e sem selo explícito `CROQUI ESQUEMÁTICO` vs `DESENHO À ESCALA`. |
| **§21. Seleção inteligente de vistas segundo a tipologia** | **Não implementado** | As vistas eram renderizadas fixamente; faltava seletor por tipologia dispensando planta horizontal em paredes sobrepostas e substituindo-a por Perfil Lateral Esquemático de Interferências (`Y × Z`). |
| **§22–§23. Rastreabilidade fotográfica, cotas vinculadas e croqui IA** | **Parcialmente implementado** | `photoOverlay.js` e `photoEvidenceCoverage.js` já operavam camadas vetoriais não destrutivas e cobertura por etapa; faltavam vínculo dinâmico `measureId + valueKind` em anotações de overlay, deduplicação no PDF e rotulagem explícita de croquis gerados por IA como ilustrativos. |
| **§24. Motor híbrido de diagnóstico técnico + cache IA por hash** | **Não implementado** | Existiam avisos pontuais em `audit.js`, mas faltavam o motor determinístico estruturado nas 9 categorias de engenharia e a camada opcional de síntese executiva via LLM com cache invalidável por hash determinístico (`inputHash`). |
| **§25–§26. Reestruturação do PDF executivo e seções condicionais** | **Implementado com inconsistências** | `buildIllustratedReportHtml` imprimia tabelas longas antes dos desenhos, exibia lista de corte vazia com `Área de chapa: 0 m²` quando ativada sem zonas, e não apresentava Página 1 executiva nem Anexo Metrológico separado. |
| **§27–§29. UX orientada à ação, orientação em 5 pontos e transparência** | **Parcialmente implementado** | Existiam `info-tip` e links do checklist, mas faltavam o painel interativo de Diagnóstico Técnico com salto 1-clique na Revisão, o resumo estruturado em 5 pontos junto ao SVG no Guia e o bloco expansível *"Como calculamos"* por medição. |
| **§30–§33. Suíte de testes do caso real, propriedades e regressão visual** | **Parcialmente implementado** | Havia ampla cobertura de domínio e E2E, mas faltavam a fixture sanitizada exata do **Painel TV Suíte** (`39 itens`), os testes de aceitação de §31, os testes baseados em propriedades (150 vetores) e a regressão visual Playwright dedicada. |

---

## 2. Relatório de Alterações e Causas-Raiz (§34.2)

### 2.1. Causas-raiz identificadas e eliminadas nas 6 divergências do caso real (§3.2)

1. **Desvio de prumo (`CSV: OK` vs `PDF: Fora da referência`, e `23 mm` como "seguro"):**
   - *Causa-raiz:* `exportMeasuresCsv` exportava apenas `m.status` (`'ok'`, estado de coleta) sem coluna de conformidade, enquanto `buildIllustratedReportHtml` chamava `evaluatePlumbPublication` separadamente. Além disso, `geometricRoleForMeasureId` não reconhecia `target_*::plumb` como `geometric_deviation`, fazendo o PDF cair no fallback legado `m.safeMm` (`min(26, 24, 23) = 23 mm`).
   - *Solução:* `resolveCanonicalMeasurement` separa `collection_status = 'collected'` e `conformity_status = 'out_of_reference'`, classifica `::plumb` como `geometric_deviation` e publica `conservative = { kind: 'max_magnitude', valueMm: 26 }` em todos os canais.
2. **Altura conservadora do rodapé (`CSV: 71 mm` vs `PDF: 69 mm`):**
   - *Causa-raiz:* O CSV lia `conservativeReferenceMm` (`71 mm`, `obstacle_extent`), enquanto a tabela HTML do PDF lia diretamente `m.safeMm` (`69 mm`, mínimo legado).
   - *Solução:* Unificação da coluna *Referência conservadora* do PDF sobre `resolveCanonicalMeasurement(...).conservative`, exibindo `71 mm (máx. obs.)` para altura e `11,5 mm (12 mm ↑)` para projeção, preservando `safeMm` apenas para retrocompatibilidade de armazenamento Rust/MongoDB.
3. **Função dos pontos elétricos 1 e 2 (`CSV: OK` vs `PDF: Recoleta`):**
   - *Causa-raiz:* `recordPointFunction` grava `pointFunction` com `asBuiltMm: null` e `status: 'ok'`. Em `export.js`, `exportHumanReport`, `exportCadBimText` e `buildIllustratedReportHtml` testavam `m.asBuiltMm == null` antes de verificar `pointFunction`, classificando qualquer medida qualitativa sem milímetros como `Pendente` ou `Recoleta`. Adicionalmente, entradas vazias criadas sem texto não podiam ser dadas como coletadas.
   - *Solução:* Papel canônico `qualitative` em `resolveCanonicalMeasurement`: função preenchida (`"Antena / TV"`, `"Tomada elétrica"`) resolve `collection_status = 'collected'` (`OK`); vazia resolve `pending` (nunca `recollect` nem `collected`).
4. **Envelope em planta falso (`2420 × 12 mm` no PDF):**
   - *Causa-raiz:* Em `js/domain/floorPlanLayout.js`, `envelopeDepthKeys('wall')` continha `'baseboard_depth'`. Na ausência de cavidade num painel sobreposto, `resolveProjectEnvelope` tomava os `11,5 mm` de projeção do rodapé como profundidade em planta da parede, gerando um retângulo degenerado `2420 × 11,5 mm` (arredondado para `2420 × 12 mm`).
   - *Solução:* Remoção de `'baseboard_depth'` de `envelopeDepthKeys('wall')` + bloqueio explícito de profundidades de cavidade em paredes `placement === 'overlay'`, dispensando a planta horizontal com justificativa clara e renderizando as cotas em `Z` (rodapé `11,5 mm`, desaprumo `26 mm`, espaço livre `605 mm`) no novo **Perfil Lateral Esquemático (`Y × Z`)**.
5. **Contagem de itens (`20 OK / 19 pendentes` vs `17 OK / 1 fora / 2 recoleta / 19 pendentes`):**
   - *Causa-raiz:* Mistura de coleta, conformidade, erro de tratamento de `pointFunction` e ausência de distinção entre itens realmente pendentes (`13`) e itens dispensados por não aplicabilidade (`6` profundidades de cavidade em parede sobreposta).
   - *Solução:* Partição determinística explícita em todos os canais: **20 coletadas** (19 conformes/sem limite nominal + 1 fora da referência de prumo, 0 recoletas), **13 pendentes aplicáveis** e **6 não aplicáveis (`dispensed`)** = **39 itens**.

### 2.2. Módulos criados e aprimorados

- **Novos módulos puros de domínio (`js/domain/` — total atual: 100 módulos):**
  - [`geometricIntelligence.js`](../js/domain/geometricIntelligence.js): Datum espacial (§9), geometria completa do prumo (§10), malha 3×3 de planicidade por mínimos quadrados + mapa SVG divergente (§11), correlação largura/altura/diagonal/nível (§12), 4 níveis de envelopes + maior retângulo útil (§13), semântica de profundidades (§14), interferências elétricas com faixas ocupadas e folga entre espelhos (§15), circulação frontal paramétrica (§16), completude multi-indicador ponderada (§18) e portão de aptidão para fabricação com assinatura rastreável (`approveSessionForFabrication`, §19).
  - [`technicalDiagnostics.js`](../js/domain/technicalDiagnostics.js): Diagnóstico técnico determinístico estruturado em 9 categorias (§24.1–§24.3), hash determinístico FNV-1a (`inputHash`) e gerenciamento de cache invalidável para síntese executiva assistida por IA (§24.4).
- **Módulos de domínio consolidados e reutilizados:**
  - [`validationEngine.js`](../js/domain/validationEngine.js): `resolveCanonicalMeasurement`, `resolveAllCanonicalMeasurements`, `buildCalculationExplanation`, papéis geométricos expandidos, status em 5 dimensões e propagação de incerteza combinada $u_c$ (GUM Tipo A + Tipo B).
  - [`consensus.js`](../js/domain/consensus.js), [`units.js`](../js/domain/units.js), [`plumb.js`](../js/domain/plumb.js), [`measureIds.js`](../js/domain/measureIds.js): Desvio-padrão amostral de Bessel (`computeSampleStdDev`), quantização inteira direcional (`quantizeConservativeMm`), preservação sub-milimétrica (`11,5 mm`), vão vertical parcial de prumo (`resolveEffectivePlumbSpanMm`) e suporte a desvios com sinal.
  - [`floorPlanLayout.js`](../js/domain/floorPlanLayout.js), [`proElevationView.js`](../js/domain/proElevationView.js), [`surveyProjects.js`](../js/domain/surveyProjects.js): Eliminação definitiva da planta `2420 × 12 mm`, elevação frontal cotada sem colisão visual de rótulos, perfil lateral esquemático `Y × Z` e seletor `selectViewsForSession`.
  - [`interventionChecklist.js`](../js/domain/interventionChecklist.js), [`photoOverlay.js`](../js/domain/photoOverlay.js), [`export.js`](../js/domain/export.js), [`session.js`](../js/domain/session.js), [`sessionMeasures.js`](../js/domain/sessionMeasures.js), [`sessionMerge.js`](../js/domain/sessionMerge.js), [`xaiClient.js`](../js/domain/xaiClient.js).
- **Interface, Shell e Backend (Node + Rust):**
  - [`reviewPanels.js`](../js/ui/reviewPanels.js), [`reviewView.js`](../js/ui/reviewView.js), [`reviewUi.js`](../js/app/shell/reviewUi.js): Painel de Diagnóstico Técnico e Portão de Fabricação, navegação 1-clique para etapas, transparência *"Como calculamos"*, mapa de planicidade e perfil esquemático.
  - [`guideView.js`](../js/ui/guideView.js), [`guideHandlers.js`](../js/app/shell/guideHandlers.js), [`guideMeasuresController.js`](../js/app/controllers/guideMeasuresController.js): Resumo didático em 5 pontos junto ao SVG e campos de altura efetiva/estação X do prumo.
  - [`networkAdapter.js`](../js/app/adapters/networkAdapter.js), [`dev-server.mjs`](../scripts/dev-server.mjs), [`ai.rs`](../asbuildo-server/src/routes/ai.rs), [`xai.rs`](../asbuildo-server/src/services/xai.rs): Rota opcional `POST /api/ai/diagnostics` com validação estrita, sanitização e zero permissão para alterar números medidos.

### 2.3. Compatibilidade histórica e limitações preservadas explicitamente

- **Schema v10 e `safeMm` legado intactos:** Sessões históricas v1–v10 (incluindo registros somente-resumo sem `reading1..3`) hidratam sem perda de milímetros nem incremento artificial de `countFilledMeasures`. O campo `safeMm` mantém sua invariante histórica no core Rust (`safeMm <= min(minMm, asBuiltMm)`), enquanto toda decisão de engenharia consome `resolveCanonicalMeasurement(...).conservative`.
- **Limitações físicas explícitas (zero invenção de geometria):** Sem diagonais/vértices medidos, o contorno permanece rotulado como `CROQUI ESQUEMÁTICO` e o maior retângulo útil permanece `underdetermined`; sem altura do espelho medida, a elevação desenha marcador puntual sem fabricar `120 mm`; sem altura efetiva de prumo informada no alvo focado, a taxa `mm/m` não assume silenciosamente o pé-direito total (`T08`); trajetos embutidos de instalações nunca são inferidos.

---

## 3. Evidências de Validação (§34.3)

### 3.1. Comparativo Antes × Depois no caso real **Painel TV Suíte** (`2304 — Suíte`)

| Critério de aceitação (§31) | Estado anterior (auditoria inicial) | Estado validado (`v2.1.9`) |
|---|---|---|
| **Largura conservadora** | `2420 mm` | **`2420 mm`** (`clearance` → menor observada entre 2420 / 2424 / 2431 mm) |
| **Altura conservadora** | `2617 mm` | **`2617 mm`** (`clearance` → menor observada entre 2617 / 2630 / 2621 mm) |
| **Altura conservadora do rodapé** | CSV `71 mm` vs PDF `69 mm` (divergente) | **`71 mm`** em UI, CSV, PDF e JSON (`obstacle_extent` → `max_observed`) |
| **Projeção do rodapé** | Arredondada para `12 mm` em vistas/tabelas | **`11,5 mm`** exata preservada + quantização inteira **`12 mm ↑`** explícita |
| **Desvio de prumo** | CSV `OK` / `none` vs PDF `23 mm` "seguro" | **Maior magnitude `26 mm`** (`max_magnitude`), `collected` + `out_of_reference` em todos os formatos |
| **Espaço frontal conservador** | `605 mm` isolado sem simulação | **`605 mm`** + simulação paramétrica (`605 - 90 = 515 mm` livres para painel de 90 mm) |
| **Pontos elétricos 1 e 2** | Centros isolados sem relação entre espelhos | Centros `(510; 375)` e `(805; 375)`, faixas `[470..550]` e `[765..845] × [315..435]`, `ΔX = 295 mm`, folga bordas **`215 mm`** |
| **Funções elétricas** | CSV `OK` vs PDF `Recoleta` (erro) | **`OK` (`Coletada`)** em CSV, PDF, Relatório Humano e CAD (`Antena / TV`, `Tomada elétrica`); variante vazia → **`Pendente`** (zero `Recoleta`) |
| **Planta `2420 × 12 mm`** | Gerada indevidamente no PDF e na Revisão | **Eliminada na raiz** (`buildFloorPlanLayout.ok === false`); substituída por Elevação Frontal Cotada + Perfil Lateral Esquemático `Y × Z` |
| **Lista de corte vazia (`0 m²`)** | Impressa com `Área de chapa: 0 m²` | **Suprimida**; exibe nota curta *"Lista de corte não elaborada nesta etapa"* |
| **Aptidão para fabricação** | Implícita / ambígua | **`NÃO APTA PARA FABRICAÇÃO`** com 6 bloqueios objetivos listados na capa e na UI |

### 3.2. Artefatos gerados e inspeção visual

Os artefatos atualizados do levantamento **Painel TV Suíte** e as capturas visuais em navegador real (Playwright Chromium) encontram-se validados em:

- Exportações pós-implementação:
  - [`after-measures.csv`](../artifacts/nota-tecnica-2026-11-27/after-measures.csv)
  - [`after-report.html`](../artifacts/nota-tecnica-2026-11-27/after-report.html) e [`after-report.pdf`](../artifacts/nota-tecnica-2026-11-27/after-report.pdf)
  - [`after-cad.json`](../artifacts/nota-tecnica-2026-11-27/after-cad.json) e [`after-human-report.txt`](../artifacts/nota-tecnica-2026-11-27/after-human-report.txt)
- Capturas visuais verificadas (zero colisão textual, hierarquia limpa em desktop `1280px` e mobile `390px`):
  - [`review-diagnostics-panel.png`](../artifacts/nota-tecnica-2026-11-27/review-diagnostics-panel.png) — Portão de fabricação, envelopes, suficiência e 13 achados acionáveis.
  - [`review-elevations-painel-tv.png`](../artifacts/nota-tecnica-2026-11-27/review-elevations-painel-tv.png) — Elevação frontal cotada (`P1`, `P2`, `ΔX = 295 mm`, `Teto`, `Piso`, datum) + Perfil esquemático `Y × Z`.
  - [`guide-plumb-contextual-tooltip.png`](../artifacts/nota-tecnica-2026-11-27/guide-plumb-contextual-tooltip.png) — Orientação didática em 5 pontos + SVG + campos de direção, altura efetiva e estação X do prumo.
  - [`report-pdf-preview.png`](../artifacts/nota-tecnica-2026-11-27/report-pdf-preview.png) — Página 1 executiva do relatório ilustrado pronto para impressão A4.

### 3.3. Execução das suítes automatizadas e gates de qualidade

- **Suíte dedicada da Nota Técnica ([`test/nota-tecnica-evolucao-p0-p3.test.js`](../test/nota-tecnica-evolucao-p0-p3.test.js)):** `12/12` testes aprovados (incluindo tabela integral de §31, paridade CSV == PDF == JSON nos 39 itens, ajuste de plano 3×3 por mínimos quadrados, portão de fabricação com invalidação automática e 150 vetores pseudo-aleatórios de propriedades matemáticas).
- **Suíte E2E e visual em Chromium ([`test/nota-tecnica-visual-browser.test.js`](../test/nota-tecnica-visual-browser.test.js)):** `1/1` fluxo completo aprovado (`1280×900`, mobile `390×844` sem overflow horizontal, salto 1-clique Diagnóstico → Guia, tooltip 5 pontos e geração de PDF A4).
- **Regressões históricas e contratuais:** `NT-ASB-VALIDACAO-001` (`20/20`), `NT-ASB-LEV-001` (`15/15`), `review-drawings.test.js` (`15/15`), `illustrated-report.test.js`, `cut-list.test.js`, `m02-m04.test.js`, `precision-contract.test.js` — `100%` aprovados sem regressão.
- **Gates estáticos, estruturais e Rust:** `npm run check:fast` (`6/6` gates: `pwa:check`, `eslint --max-warnings 0`, `prettier`, `tsc` em `jsconfig.json` e `jsconfig.check.json`, `unittest` Python), `npm run audit` (`FAIL=0 WARN=0`), `npm run review` (`OK=71 FAIL=0`), `npm run probe` (`65/65`), `cargo clippy --workspace --all-targets -- -D warnings` (`0` alertas), `cargo test --workspace` (`100%` ok) e `npm run coverage` (`c8` acima de todos os pisos globais e individuais em todos os 100 módulos de `js/domain/`).

---

## 4. Matriz Final de Rastreabilidade (§34.4)

| Requisito | Situação inicial | Implementação | Teste | Situação final |
|---|---|---|---|---|
| **§4. Fonte única canônica (`CSV == PDF == UI == JSON`)** | Implementado com inconsistências | `resolveCanonicalMeasurement` e `resolveAllCanonicalMeasurements` em `validationEngine.js`; unificação de `export.js` e `reviewView.js` | `test/nota-tecnica-evolucao-p0-p3.test.js` (§31) | **Concluído e validado** |
| **§5. Medida conservadora por papel geométrico e distinção de projeto** | Implementado com inconsistências | Papéis `clearance`, `obstacle_extent`, `geometric_deviation` (`max_magnitude`), `position`, `qualitative` (`semantic`) em `validationEngine.js` | `test/nota-tecnica-evolucao-p0-p3.test.js` (§5, §30.4) | **Concluído e validado** |
| **§6. Status multidimensional em 5 dimensões independentes** | Parcialmente implementado | `collection_status`, `metrological_status`, `conformity_status`, `technical_review_status`, `purpose_aptitude_status` + derivado determinístico | `test/nota-tecnica-evolucao-p0-p3.test.js` (§6, §31) | **Concluído e validado** |
| **§7. Estatística amostral ($s$ Bessel) e incerteza combinada ($u_c$)** | Parcialmente implementado | `computeSampleStdDev` em `consensus.js`; `evaluateUncertainty` (GUM Tipo A + Tipo B) em `validationEngine.js` | `test/nota-tecnica-evolucao-p0-p3.test.js` (§7) + `T16` | **Concluído e validado** |
| **§8. Precisão sub-milimétrica (`11,5 mm`) e quantização direcional** | Implementado com inconsistências | `quantizeConservativeMm`, `formatLinear(preserveSubMm)`, `formatConservativeLinear` e `roundingPolicySummary` em `units.js` | `test/nota-tecnica-evolucao-p0-p3.test.js` (§8) + `T13` | **Concluído e validado** |
| **§9. Sistema de coordenadas local `X, Y, Z` e datum explícito** | Parcialmente implementado | `evaluateSpatialDatum` em `geometricIntelligence.js` + marcador gráfico `(0,0) NPA` em `proElevationView.js` | `test/nota-tecnica-evolucao-p0-p3.test.js` + `visual-browser` | **Concluído e validado** |
| **§10. Desaprumo com sinal, direção `+Z/−Z` e vão vertical parcial `H`** | Parcialmente implementado | `allowsSignedMeasure`, `resolveEffectivePlumbSpanMm`, `computeWallPlumb` (2 casas) e campos `#plumb-base-height` / `#plumb-position-x` | `test/nota-tecnica-evolucao-p0-p3.test.js` (§10) + `T08` | **Concluído e validado** |
| **§11. Planicidade 3×3 por mínimos quadrados + mapa SVG** | Parcialmente implementado | `analyzeFlatnessGrid` (plano `z = ax + by + c` + resíduos) e `generateFlatnessHeatmapSvg` em `geometricIntelligence.js` | `test/nota-tecnica-evolucao-p0-p3.test.js` (§11) | **Concluído e validado** |
| **§12. Correlação larguras, alturas, diagonais e nível** | Parcialmente implementado | `correlateWidthsHeightsAndDiagonals` em `geometricIntelligence.js` | `test/nota-tecnica-evolucao-p0-p3.test.js` + `T06/T07` | **Concluído e validado** |
| **§13. Quatro envelopes geométricos + maior retângulo útil** | Parcialmente implementado | `evaluateGeometricEnvelopes` em `geometricIntelligence.js` | `test/nota-tecnica-evolucao-p0-p3.test.js` (§13, §31) | **Concluído e validado** |
| **§14. Semântica das profundidades e eliminação de `2420 × 12 mm`** | Implementado com inconsistências | Remoção de `baseboard_depth` da planta em `floorPlanLayout.js` + `resolveDepthSemantics` | `test/review-drawings.test.js` + `nota-tecnica-evolucao-p0-p3.test.js` | **Concluído e validado** |
| **§15. Geometria de pontos elétricos (`ΔX`, faixas e folga bordas)** | Parcialmente implementado | `analyzeElectricalAndObstacles` em `geometricIntelligence.js` (sem inventar `120 mm` quando ausente) | `test/nota-tecnica-evolucao-p0-p3.test.js` (§15.2, §31) | **Concluído e validado** |
| **§16. Avaliação paramétrica do espaço frontal e circulação** | Parcialmente implementado | `evaluateFrontCirculation` (`605 - 90 = 515 mm`) em `geometricIntelligence.js` | `test/nota-tecnica-evolucao-p0-p3.test.js` (§16, §31) | **Concluído e validado** |
| **§17. Plano adaptativo, 5 classes de aplicabilidade e reuso** | Já implementado (estendido) | `resolveApplicabilityClass` e `evaluateSurfaceObservationReuse` em `interventionChecklist.js` | `test/nota-tecnica-evolucao-p0-p3.test.js` (§17) + `nt-asb-lev-001` | **Concluído e validado** |
| **§18. Indicadores separados e índice ponderado de completude** | Não implementado | `evaluateSurveyCompleteness` em `geometricIntelligence.js` | `test/nota-tecnica-evolucao-p0-p3.test.js` (§18) | **Concluído e validado** |
| **§19. Portão explícito de aptidão para fabricação + invalidação** | Parcialmente implementado | `evaluateFabricationReadiness` e `approveSessionForFabrication` + invalidação em `sessionMeasures.js` / `validationEngine.js` | `test/nota-tecnica-evolucao-p0-p3.test.js` (§19) | **Concluído e validado** |
| **§20. Elevação frontal automaticamente cotada (`CROQUI` vs `ESCALA`)** | Parcialmente implementado | `generateCatalogWallElevationSvg` aprimorado em `proElevationView.js` com cotas externas e líderes escalonados | `test/nota-tecnica-visual-browser.test.js` | **Concluído e validado** |
| **§21. Seleção inteligente de vistas + Perfil lateral `Y × Z`** | Não implementado | `selectViewsForSession` e `generateWallInterferenceProfileSvg` em `proElevationView.js` + `reviewPanels.js` | `test/nota-tecnica-evolucao-p0-p3.test.js` (§21) + `visual-browser` | **Concluído e validado** |
| **§22–§23. Rastreabilidade fotográfica, cota vinculada e croqui IA** | Parcialmente implementado | `resolveOverlayAnnotationLabel`, `isIllustrativeAiSketchImage`, `evidenceLinks` e deduplicação/rotulagem no PDF | `test/nota-tecnica-evolucao-p0-p3.test.js` (§23) + `illustrated-report` | **Concluído e validado** |
| **§24. Diagnóstico híbrido determinístico + síntese IA com cache** | Não implementado | `buildTechnicalDiagnostics`, `attachAiDiagnosticsToSession` (`inputHash`) e rota `POST /api/ai/diagnostics` (Node + Rust) | `test/nota-tecnica-evolucao-p0-p3.test.js` (§24.4) | **Concluído e validado** |
| **§25–§26. PDF executivo com Página 1, Anexo Metrológico e corte condicional** | Implementado com inconsistências | `buildIllustratedReportHtml` reorganizado em `export.js` (`AUD-06` CSP sem `<script>`, sem `0 m²`) | `test/illustrated-report.test.js` + `nota-tecnica-visual-browser.test.js` | **Concluído e validado** |
| **§27–§29. Revisão orientada à ação, guia 5 pontos e "Como calculamos"** | Parcialmente implementado | `renderTechnicalDiagnosticsPanel`, `.guidance-five-points` e `<details class="calc-explain">` | `test/nota-tecnica-visual-browser.test.js` | **Concluído e validado** |
| **§30–§33. Testes unitários, integração, propriedades e visuais** | Parcialmente implementado | Fixture `painel-tv-suite-2304.json` + suítes `nota-tecnica-evolucao-p0-p3.test.js` e `nota-tecnica-visual-browser.test.js` | Suíte integral Node + Rust + Playwright | **Concluído e validado** |
