# 03 — Registro Técnico Detalhado dos Achados (`v2.3.0`)

- **Versão / Commit Auditado:** `2.3.0` (`142b4fcaabe4d5f7a092e3fdea77e969544209d5`)
- **Total de Achados Deduplicados:** **`24`** (`0 P0`, `9 P1`, `10 P2`, `4 P3`, `1 P4`) + `12` hipóteses formalmente refutadas em `05_ADVERSARIAL_REVIEW.md`.
- **Estrutura Normativa:** Todos os 24 achados seguem estritamente os **19 campos obrigatórios** da Seção 10.

---

## `ASB-2026-R2-01` — Invalidação incompleta de congelamento (`frozen`), exclusão de `planningZones` focadas na assinatura `fab1_*` e sobrevivência de `technically_verified: true` após mutações pós-aprovação

- **Identificador único:** `ASB-2026-R2-01`
- **Título:** Invalidação incompleta de congelamento (`frozen`), exclusão de `planningZones` focadas na assinatura `fab1_*` e sobrevivência de `technically_verified: true` após mutações pós-aprovação
- **Categoria:** Lógica Funcional, Metrologia & Integridade Documental
- **Severidade:** `P1 — Alto` *(recalibrado de `P0` na Fase VI devido à verificação parcial de `contentSignature` em campos hasheados)*
- **Nível de confiança:** Confirmado por reprodução (`POC-01`, `POC-02`) + Confirmado por evidência estática conclusiva (`NEW-01`, `NEW-02`)
- **Arquivo, função e linha:**
  - `js/domain/documentState.js`: `invalidateFrozenDocument` (`L389–448`), `computeFabricationContentSignature` (`L532–626`)
  - `js/domain/sessionReconciliation.js`: `reconcileSessionRevision` (`L287–298`)
  - `js/domain/sessionMerge.js`: `mergeSessionBodies` (`L749–770`)
  - `js/domain/validationEngine.js`: `evaluateSession` (`L2669–2729`)
  - `js/domain/export.js`: `exportCadBimJson` (`L1850–1853`), `exportHumanReport` (`L463–474`)
  - `js/domain/geometricIntelligence.js`: `evaluateFabricationReadiness` (`L1461–1463, L2090`)
  - `js/domain/surveyDocument.js`: `formatSurveyDocumentHeader` (`L887–889`)
  - Mutadores sem invalidação: `js/domain/sessionScope.js` (`L24–80`), `js/domain/aiScope.js` (`L381–435`), `js/domain/proSequence.js` (13 mutadores: `L193, 238, 254, 414, 485, 508, 673, 702, 712, 720, 2560, 2606, 2674`), `js/domain/spatialLayout.js` (9 mutadores: `L126..524`), `js/domain/sessionSlopes.js` (`L47–120`), `js/domain/openingControl.js` (`L541–640`), `js/domain/sessionLibrary.js` (`L1008–1173`).
- **Comportamento esperado:** Qualquer alteração pós-aprovação em medidas, zonas de corte, escopo, paredes Pro, inclinações, grades 3×3, tubulações ou reconciliação 3-vias deve revogar `documentStatus: 'frozen'` (inclusive em projetos irmãos afetados), invalidar `computeFabricationContentSignature` e impedir tanto `APROVADA PARA FABRICAÇÃO` quanto `technically_verified: true`.
- **Comportamento observado:**
  1. `computeFabricationContentSignature` filtra `planningZones` por `(z.projectId || 'whole') === activeProjId`, mas `createPlanningZone` remove `projectId`; logo, `scopedZones` é **sempre `[]`** para qualquer projeto focado (`niche`, `wall`, `sink`, `curtain`, `blind`), e também omite `surveyScope`, `referenceGrids`, `pipeRuns`, `swing`, `planeKind` e `plumbEndHeightMm`.
  2. Seis famílias inteiras de mutadores (`sessionScope`, `aiScope`, `proSequence`, `spatialLayout`, `sessionSlopes`, `openingControl`) não chamam `invalidateFrozenDocument`; mutar `setSurveyQuantity(frozenWhole, 'wall', 6)` mantém `documentStatus === 'frozen'`, assinatura `fab1_*` intacta e `fabricationReady === true`.
  3. `reconcileSessionRevision` compara `reconciled[key]` apenas com `local[key]` (não com `remote[key]`) e não invalida `docRevisionState` armazenado em `surveyProjects`, ressuscitando `documentStatus === 'frozen'` ao selecionar o projeto.
  4. Mesmo quando `signatureIntact === false` bloqueia `APROVADA PARA FABRICAÇÃO`, `isVerifiedForDeclaredPurpose` (`validationEngine.js:2694`) e `exportCadBimJson().technically_verified` (`export.js:1850`) ignoram `signatureIntact` e emitem `technically_verified: true` / `"revisão técnica aprovada"`; além disso, `contentSignature: ""` faz bypass completo da verificação (`NEW-02`).
- **Evidência técnica:** Em `POC-02`, alterar `clearances.left` de `10 mm` para `45 mm` em zona de projeto `niche` produziu exatamente o mesmo hash `fab1_5cbf2dd88987b7fe`; `setSurveyQuantity`, `addProWall` e `addSlope` mantiveram `documentStatus: "frozen"`. Em `POC-01`, `reconcileSessionRevision` manteve `docRevisionState.documentStatus: "frozen"` sobre medida alterada de `900 mm` para `880 mm`.
- **Causa raiz:** Acoplamento incompleto entre os três mecanismos de governança documental (chamadas imperativas a `invalidateFrozenDocument`, escopo por `activeProjectId` em `docRevisionState` e cobertura parcial do payload de `computeFabricationContentSignature`, somado à ausência de `!signatureMismatch` em `technically_verified`).
- **Condições necessárias para ocorrência:** Levantamento previamente aprovado (`frozen`) que sofra edição de escopo/paredes/inclinações/grades, merge multi-aba/remoto 3-vias ou edição em projeto irmão.
- **Procedimento seguro de reprodução:** Executar `POC-01` e `POC-02` em processo Node isolado sobre sessões sintéticas em memória (zero escrita em disco ou banco).
- **Impacto funcional:** Exportações técnicas (`CAD JSON`, `Relatório Humano`, `PDF`) podem declarar `technically_verified: true` ou `APROVADA PARA FABRICAÇÃO` após alterações dimensionais ou de escopo não auditadas.
- **Impacto sobre segurança e integridade dos dados:** Quebra de integridade do selo de engenharia e rastreabilidade de revisões (`surveyRevision` não avança e snapshot congelado não é arquivado).
- **Probabilidade ou exposição estimada:** Moderada a alta em fluxos colaborativos (escritório aprovando no PC enquanto operador ajusta leituras/escopo em campo).
- **Recomendação de correção:**
  1. Em `computeFabricationContentSignature`, resolver `planningZones` focadas via `planningZonesForActiveScope(session)` (incluindo todos os campos geométricos da zona) e incluir `surveyScope`, `referenceGrids`, `referencePlanes`, `pipeRuns`, `spatialSectors`, `adoptedValueMm`, `finalMm`, `swing`, `planeKind` e `plumbStartHeightMm`/`plumbEndHeightMm`.
  2. Exigir `Boolean(fabApproval?.contentSignature)` não vazio e `signatureIntact === true` tanto para `APROVADA PARA FABRICAÇÃO` quanto para `isVerifiedForDeclaredPurpose` / `technically_verified`.
  3. Invocar `invalidateFrozenDocument` (com resolução do projeto dono de `target_<projId>::*` ou `{ invalidateAllProjects: true }` em medidas/estados compartilhados) nas 6 famílias de mutadores, em `mergeSessionBodies` e em `reconcileSessionRevision` (comparando `reconciled` contra `local` **e** `remote`).
- **Componentes potencialmente afetados pela correção:** `documentState.js`, `planningZones.js`, `validationEngine.js`, `geometricIntelligence.js`, `surveyDocument.js`, `export.js`, `sessionMeasures.js`, `sessionScope.js`, `aiScope.js`, `proSequence.js`, `spatialLayout.js`, `sessionSlopes.js`, `openingControl.js`, `sessionMerge.js`, `sessionReconciliation.js`.
- **Estratégia de validação pós-correção:** Testes unitários cobrindo mutação de cada família pós-congelamento, merge 3-vias `draft × frozen`, `contentSignature: ""` e paridade de `technically_verified` / `fabrication_ready` nos 6 exportadores.
- **Referência técnica aplicável:** `docs/CONTRATOS-OPERACIONAIS.md` (linhas 18 e 49), CWE-345 (Insufficient Verification of Data Authenticity).

---

## `ASB-2026-R2-02` — Inconsistência metrológica não-conservadora em `effectiveSafeMm` (`washer_N_*`, vazamento de `safe_mm` em `recollect`) e salto de `100 mm` com rodapé interferente

- **Identificador único:** `ASB-2026-R2-02`
- **Título:** Inconsistência metrológica não-conservadora em `effectiveSafeMm` (`washer_N_*`, vazamento de `safe_mm` em `recollect`) e salto de `100 mm` com rodapé interferente
- **Categoria:** Metrologia, Geometria & Regras de Negócio
- **Severidade:** `P1 — Alto`
- **Nível de confiança:** Confirmado por reprodução (`POC-03`, `POC-04`)
- **Arquivo, função e linha:**
  - `js/domain/validationEngine.js`: `geometricRoleForMeasureId` (`L148–248`, esp. `L206, 220–221, 236–242`), `effectiveSafeMm` (`L388–417`)
  - `js/domain/elementCatalog.js`: `WASHER_SPEC` (`L2189–2236`)
  - `js/domain/geometricIntelligence.js`: `evaluateGeometricEnvelopes` (`L1548–1577, 1658–1676`)
  - `js/domain/export.js`: `exportMeasuresCsv` (`L1063`), `exportCadBimText` (`L1283`), `exportCadBimJson` (`L1591`)
- **Comportamento esperado:** Vãos livres (`washer_N_*`, `stone_underside_*`, `ceiling_*`, `pro_ceiling_panel_N_width`) devem usar `clearance` (`min_observed`); espelhos elétricos de catálogo (`outlet_N_plate_width/depth`, `switch_N_plate_width/depth`) devem usar `obstacle_extent` (`max_observed`); leituras reprovadas (`status: 'recollect'` / `needsRecollect: true`) devem retornar `effectiveSafeMm === null`; e o desconto de rodapé interferente (`bbCutMm`) na altura recomendada não pode depender da coleta opcional de diagonais.
- **Comportamento observado:**
  1. `washer_1_width/depth/height` (definidos no catálogo como *"largura/profundidade/altura livre do vão"*) estão classificados como `'obstacle_extent'`, publicando o **máximo observado** (`615 mm` em `[602, 608, 615]`, colisão física de `+13 mm`).
  2. `effectiveSafeMm` não verifica `entry.needsRecollect || entry.status === 'recollect'`, publicando `safe_mm` numérico de leituras reprovadas por spread excessivo em `CSV`, `CAD TXT` e `CAD JSON` enquanto `as_built_mm` é `null`.
  3. Em `evaluateGeometricEnvelopes`, `bbCutMm` (`100 mm`) só é subtraído quando `geometryDetermined === true` (diagonais medidas), fazendo `suggestedHeightMm` saltar `100 mm` (`2490 mm` sem diagonais vs `2390 mm` com diagonais) e omitindo `baseboardDeductionMm` em `breakdown`.
- **Evidência técnica:** `POC-03` reproduziu `suggestedHeightWithoutDiagonalsMm: 2490` vs `suggestedHeightWithDiagonalsMm: 2390` (`collisionDeltaMm: 100`). `POC-04` reproduziu `washerRole: "obstacle_extent", washerSafeMm: 615` e `rejectedAsBuiltMm: null, leakedRejectedSafeMm: 1000`.
- **Causa raiz:** Regexes excessivamente amplas/incompletas em `geometricRoleForMeasureId`, ausência de guarda de `recollect` em `effectiveSafeMm` e acoplamento indevido da dedução vertical de rodapé (`Y`) à verificação planar de esquadro (`diagonals`).
- **Condições necessárias para ocorrência:** Medição de vão de lavadora com variação entre estações, disparo laser com erro/spread acima da tolerância ou nicho/parede com rodapé mantido interferente sem diagonais coletadas.
- **Procedimento seguro de reprodução:** Executar `POC-03` e `POC-04` em Node.
- **Impacto funcional:** Recomendação dimensional e colunas `safe_mm` incorretas ou baseadas em leituras reprovadas nos artefatos CAD/BIM/CSV.
- **Impacto sobre segurança e integridade dos dados:** Risco direto de colisão física de peças fabricadas e poluição de pipelines CAD downstream com leituras descartadas.
- **Probabilidade ou exposição estimada:** Alta em lavanderias/cozinhas (`washer`), painéis com rodapé mantido (diagonais são opcionais por padrão) e levantamentos parciais com leituras pendentes de recoleta.
- **Recomendação de correção:**
  1. Corrigir `geometricRoleForMeasureId` (`washer_N_*` → `'clearance'` salvo `face === 'ext'`; `pro_ceiling_panel_*` → `'clearance'`; `outlet/switch_N_plate_width|depth` → `'obstacle_extent'`; `stone_underside_*`, `basin_*_inner|cutout_*` e `ceiling_*` → `'clearance'`).
  2. Em `effectiveSafeMm`, retornar `null` quando `entry.needsRecollect || entry.status === 'recollect'`, e para `role === 'other'` (`custom_*`) não assumir `minMm` sem papel declarado ou preservar explicitamente conforme contrato.
  3. Em `evaluateGeometricEnvelopes`, deduzir `bbCutMm` de `baseSuggestedHeightMm` independentemente de `geometryDetermined` sempre que o rodapé interferente for mantido e expor `baseboardDeductionMm` em `conservativeDesign.breakdown`.
- **Componentes potencialmente afetados pela correção:** `validationEngine.js`, `geometricIntelligence.js`, `export.js` e testes de contrato de tolerância/papéis geométricos.
- **Estratégia de validação pós-correção:** Testes unitários dedicados para todas as famílias de IDs do catálogo, exportação de entradas `recollect` (`safe_mm === null`) e invariância da dedução de rodapé com e sem diagonais.
- **Referência técnica aplicável:** `docs/CONTRATOS-OPERACIONAIS.md` (linhas 16, 37, 50), `NT-ASB-VALIDACAO-001`.

---

## `ASB-2026-R2-03` — Corrupção silenciosa de coordenadas negativas de pia (`_sink_..._[xz]`), `level_*` e `safeMm` de obstáculos `proo_sink_*` na hidratação Rust (`asbuildo-core` vs `js/domain`)

- **Identificador único:** `ASB-2026-R2-03`
- **Título:** Corrupção silenciosa de coordenadas negativas de pia (`_sink_..._[xz]`), `level_*` e `safeMm` de obstáculos `proo_sink_*` na hidratação Rust (`asbuildo-core` vs `js/domain`)
- **Categoria:** Paridade Multi-Runtime & Integridade de Persistência
- **Severidade:** `P1 — Alto`
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `crates/asbuildo-core/src/session.rs`: `apply_deleted_media` (`L209–252`), `project_has_progress` / `normalize_survey_projects` (`L651–668, 795–826`), `hydrate_session` (`L1121–1141`), `is_signed_measure_id` (`L1778–1787`), `is_obstacle_extent_measure_id` (`L1789–1832`)
  - `crates/asbuildo-core/src/measure_ids.rs`: `entry_completeness` (`L56–85`)
  - Contrapartes JS: `js/domain/measureIds.js` (`L72–80, 249–262`), `js/domain/validationEngine.js` (`L180–230`), `js/domain/sessionFile.js` (`L36–66`), `js/domain/surveyProjects.js` (`L83–114, 186–190`).
- **Comportamento esperado:** `crates/asbuildo-core::hydrate_session` deve preservar 1:1 os valores válidos produzidos por `js/domain/session.js::hydrateSession` em qualquer round-trip `PUT /api/sync/sessions/:id` → `GET /api/sync/sessions/:id`.
- **Comportamento observado:**
  1. `is_signed_measure_id` no Rust omite `_sink_..._[xz]` e `level_*`; valores negativos válidos de coordenadas X/Z sob pia ou desníveis falham `(0.0..=MAX_PLAUSIBLE_MEASURE_MM)` em `safeMm` e são sobrescritos no servidor.
  2. `is_obstacle_extent_measure_id` no Rust usa `field.starts_with("bracket_" | "support_" | ...)` após dividir apenas em `::`, falhando em todos os obstáculos Pro `proo_sink_1_sink_<comp>_*` (além de `beam_N_drop/width`, `shaft_N_*`, `curtain_box_*`, `window_N_sill_depth`, `door_N_frame_depth`, `electrical_plate_N_*`) e reduzindo `safeMm` de `maxMm` para `minMm`!
  3. `entry_completeness` no Rust ignora `pointFunction` (pontuando `1` em vez de `4`), `apply_deleted_media` diverge de `sessionFile.js` na mutação de `measurementPhotos`, e `normalize_survey_projects` não reabre projetos `completed` quando medidas mudam.
- **Evidência técnica:** Comparação direta entre `js/domain/measureIds.js:249–262` (`/_sink_[a-z_]+_[1-9]\d*_(?:[a-z_]+_)?[xz]$/`, `/^level_/`) e `crates/asbuildo-core/src/session.rs:1778–1787` (ausentes), e entre `session.rs:1792` (`starts_with`) e prefixos reais `proo_sink_1_sink_siphon_1_width`.
- **Causa raiz:** Duplicação manual de regras de classificação de IDs e ciclo de vida entre JavaScript e Rust sem suíte de teste de equivalência diferencial cobrindo conjuntos de pia Pro (`proo_sink_*`) e coordenadas negativas.
- **Condições necessárias para ocorrência:** Sincronizar com `asbuildo-server` qualquer levantamento contendo conjunto de pia detalhado no modo Profissional (`proo_sink_*`), desnível `level_*` negativo ou função de ponto elétrico migrada de alias legado.
- **Procedimento seguro de reprodução:** Serializar uma sessão com `proo_sink_1_sink_siphon_1_width` (`[110, 115, 120]`, `safeMm: 120`) e `proo_sink_1_sink_siphon_1_x` (`[-45, -45, -45]`, `safeMm: -45`) através de `asbuildo_core::session::hydrate_session` e observar a sobrescrita de `safeMm`.
- **Impacto funcional:** Alteração silenciosa de cotas seguras de obstáculos hidráulicos e coordenadas espaciais após sincronização com a nuvem/VPS.
- **Impacto sobre segurança e integridade dos dados:** Divergência de dados entre dispositivos offline e o banco central MongoDB Atlas (`serverRevision` grava valores mutados pelo Rust).
- **Probabilidade ou exposição estimada:** Alta (100% determinístico para projetos de cozinha/banheiro com pia detalhada Pro sincronizados via `asbuildo-server`).
- **Recomendação de correção:** Alinhar `is_signed_measure_id`, `is_obstacle_extent_measure_id`, `entry_completeness`, `apply_deleted_media` e `project_has_progress` em `crates/asbuildo-core` exatamente com `js/domain/` e adicionar teste de paridade cruzada Rust ↔ Node.
- **Componentes potencialmente afetados pela correção:** `crates/asbuildo-core/src/session.rs`, `crates/asbuildo-core/src/measure_ids.rs`.
- **Estratégia de validação pós-correção:** Teste unitário em `crates/asbuildo-core` + teste E2E de round-trip HTTP no `asbuildo-server` com `proo_sink_*` negativo, obstáculos e `pointFunction`.
- **Referência técnica aplicável:** `docs/CONTRATOS-OPERACIONAIS.md` (linhas 16, 38, 51).

---

## `ASB-2026-R2-04` — Crash de merge 3-vias em IDs de fotos com `:`, preservação de centésimos (`1000.26 mm`) violando `multipleOf: 0.1` no MongoDB DDL v7 e quarentena falsa de outliers (`1000.24 mm`)

- **Identificador único:** `ASB-2026-R2-04`
- **Título:** Crash de merge 3-vias em IDs de fotos com `:`, preservação de centésimos (`1000.26 mm`) violando `multipleOf: 0.1` no MongoDB DDL v7 e quarentena falsa de outliers (`1000.24 mm`)
- **Categoria:** Sincronização 3-Vias, Precisão Numérica & Validação de Banco
- **Severidade:** `P1 — Alto`
- **Nível de confiança:** Confirmado por reprodução (`POC-05`, `POC-06`)
- **Arquivo, função e linha:**
  - `js/domain/measurementPhotos.js`: `isPhotoId` (`L20`), `normalizeMeasurementPhotoState` (`L267`)
  - `js/domain/photoDimensionMerge.js`: `mergePhotoEntities` (`L71`)
  - `js/domain/consensus.js`: `computeTripleStats` (`L172–173`)
  - `js/domain/sessionMeasures.js`: `resolveStationMm` (`L615, 891`), `normalizeCanonicalMeasureFields` (`L1487, 1531`)
  - `js/domain/measureAvailability.js`: `measureEvidenceIssues` (`L40–44`)
- **Comportamento esperado:**
  1. Qualquer ID aceito por `isPhotoId` (`:` permitido) deve produzir chaves de conflito aceitas por `normalizeMeasurementPhotoState` durante `reconcileSessionRevision` / `mergeSessionBodies`.
  2. `safeMm` e `stationMm` devem ser sempre quantizados na grade canônica de `0,1 mm` (piso conservador `Math.floor(minMm * 10) / 10` em `safeMm`) compatível com `multipleOf: 0.1` do MongoDB DDL v7.
  3. Medidas com outlier aceito (`spreadAccepted: true`) cujas leituras brutas importadas tinham centésimos (`1000.24`) e cujo `asBuiltMm` foi normalizado para `1000.2` não devem ser falsamente postas em quarentena por `measureEvidenceIssues`.
- **Comportamento observado:**
  1. `mergePhotoEntities` gera `conflict_${id}_${opA}_${opB}` contendo `:`, mas `measurementPhotos.js:267` valida chaves de conflito com `/^[A-Za-z0-9._-]{1,600}$/` (sem `:`), lançando `INVALID_MEASUREMENT_PHOTO: Contrato de fotos inválido: conflict` e abortando toda a reconciliação da sessão!
  2. Para `finalizeTriple(1000.26, 1000.30, 1000.34)` (ex.: entrada convertida de `cm`/`m` ou import JSON), `roundedMin = 1000.3 > 1000.26` faz `consensus.js:173` gravar `safeMm = 1000.26` e `sessionMeasures.js:1531` desfazer a quantização de `L1487` (`Math.min(1000.3, 1000.26) = 1000.26`), violando `multipleOf: 0.1` no validador `$jsonSchema` DDL v7.
  3. `measureEvidenceIssues` compara `asBuiltMm` (`1000.2`) contra `stats.medianMm` (`1000.24`) e `Math.round(stats.medianMm)` (`1000`), esquecendo `roundMm(stats.medianMm)` (`1000.2`), e anula a medida válida na publicação!
- **Evidência técnica:** Reproduzido integralmente em `POC-05` (`hydratedSafeMmWithHundredths: 1000.26`, `outlierQuarantineIssues: [..., "asBuiltMm diverge do método median"]`) e `POC-06` (`colonMergeCrash: "Contrato de fotos inválido: conflict"`).
- **Causa raiz:** Assimetria de regex entre `isPhotoId` e `photoDimensionConflicts`; uso de `minMm` não quantizado como fallback de `roundedMin <= minMm` em vez de piso em décimos; ausência de `roundMm` na verificação de consistência estatística.
- **Condições necessárias para ocorrência:** Edição concorrente de legenda/cota em foto com `:` no `id`/`opId`, ou entrada/importação de leituras com centésimos de milímetro.
- **Procedimento seguro de reprodução:** Executar `POC-05` e `POC-06` em Node.
- **Impacto funcional:** Quebra total de sincronização em conflito `409` da sessão ou perda silenciosa de medidas válidas na Revisão/Exportação.
- **Impacto sobre segurança e integridade dos dados:** Rejeição de escrita BSON `121` em validadores DDL v7 e quarentena indevida de evidência de campo.
- **Probabilidade ou exposição estimada:** Moderada (IDs com `:` são explicitamente suportados e testados em `E2E-P0-05`, e entradas em `cm`/`m` geram frações sub-décimo).
- **Recomendação de correção:**
  1. Incluir `:` na regex de `photoDimensionConflicts` (`measurementPhotos.js:267` e equivalente Rust `crates/asbuildo-core/src/media.rs` se aplicável).
  2. Quantizar `safeMm` conservadoramente com `Math.floor((minMm + 1e-9) * 10) / 10` em `consensus.js` e `sessionMeasures.js:1531`, e aplicar `canonicalStoredMm` em `resolveStationMm`.
  3. Aceitar `roundMm(stats.medianMm)` e `roundMm(stats.meanMm)` em `measureEvidenceIssues`.
- **Componentes potencialmente afetados pela correção:** `measurementPhotos.js`, `consensus.js`, `sessionMeasures.js`, `measureAvailability.js`, `crates/asbuildo-core/src/media.rs`.
- **Estratégia de validação pós-correção:** Testes unitários de merge 3-vias com IDs contendo `:`, validação DDL v7 de entradas fracionárias e preservação de outliers `spreadAccepted`.
- **Referência técnica aplicável:** `docs/CONTRATOS-OPERACIONAIS.md` (linhas 7, 38, 50), IEEE-754.

---

## `ASB-2026-R2-05` — Captura nativa de câmera (`Tirar foto`) inoperante no APK Android e retenção forense em `DIRECTORY_PICTURES` após limpeza de privacidade

- **Identificador único:** `ASB-2026-R2-05`
- **Título:** Captura nativa de câmera (`Tirar foto`) inoperante no APK Android e retenção forense em `DIRECTORY_PICTURES` após limpeza de privacidade
- **Categoria:** Mobile Nativo (Android APK), UX de Campo & Privacidade
- **Severidade:** `P1 — Alto`
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `src-tauri/gen/android/app/src/main/res/xml/file_paths.xml`: `L1–5`
  - `src-tauri/gen/android/app/src/main/java/com/asbuildo/app/generated/RustWebChromeClient.kt`: `onShowFileChooser` (`L312–339`), `showImageCapturePicker` (`L368–388`), `createImageFileUri` / `createImageFile` (`L495–511`)
  - `src-tauri/gen/android/app/src/main/AndroidManifest.xml`: `L15–50`
  - `src-tauri/gen/android/app/src/main/java/com/asbuildo/app/AsbuildoAndroidBridge.kt`: `clearPrivateCaches` (`L954–979`)
  - `index.html`: `#photo-input` (`L690–696`)
- **Comportamento esperado:** Tocar em **"Tirar foto"** em `1 · Escopo` (`#btn-photo-camera` → `#photo-input`) ou em `2 · Medir` (`#btn-step-photo-camera` → `#step-photo-input`) no APK Android deve abrir diretamente a câmera traseira (`MediaStore.ACTION_IMAGE_CAPTURE`), e `"Limpar todos os dados locais"` deve apagar todos os arquivos temporários gerados pela câmera no diretório privado do app.
- **Comportamento observado:**
  1. Em `1 · Escopo`, `#photo-input` usa `accept="image/jpeg,image/png,image/webp,image/gif"`, fazendo `RustWebChromeClient.kt:319` (`acceptTypes.contains("image/*")`) avaliar `false` e pular a câmera direto para o seletor de arquivos.
  2. Em `2 · Medir` (`accept="image/*"`), `createImageFile` cria `JPEG_<timestamp>_*.jpg` em `getExternalFilesDir(Environment.DIRECTORY_PICTURES)` e chama `FileProvider.getUriForFile(..., "com.asbuildo.app.fileprovider", photoFile)`, mas `res/xml/file_paths.xml` só declara `<cache-path>` (`ota/` e `exports/`) — lançando `IllegalArgumentException` determinística, deixando arquivos `JPEG_*.jpg` de 0 bytes para trás e caindo para o seletor genérico de arquivos!
  3. Em `targetSdk = 36` (Android 11+ Package Visibility), `AndroidManifest.xml` não declara `<queries><intent><action android:name="android.media.action.IMAGE_CAPTURE" /></intent></queries>`, fazendo `resolveActivity` retornar `null` em ROMs restritivas.
  4. `AsbuildoAndroidBridge.clearPrivateCaches()` limpa apenas `cacheDir/{exports,ota,reports}`, jamais limpando `getExternalFilesDir(Environment.DIRECTORY_PICTURES)` — deixando fotos brutas de alta resolução de clientes retidas no armazenamento do aparelho mesmo após wipe total de privacidade.
- **Evidência técnica:** Cruzamento direto de `RustWebChromeClient.kt:319, 370, 497–510` com `res/xml/file_paths.xml:1–5`, `AndroidManifest.xml:1–52` e `AsbuildoAndroidBridge.kt:959–967`.
- **Causa raiz:** Customização de `file_paths.xml` para OTA/exports removeu os caminhos padrão `<external-files-path>` exigidos pelo `RustWebChromeClient` gerado pelo Tauri v2, combinada com `accept` restritivo em `#photo-input` e ausência de `<queries>` e limpeza de `DIRECTORY_PICTURES`.
- **Condições necessárias para ocorrência:** Executar o aplicativo nativo Android (`.apk`) e tocar em qualquer botão `"Tirar foto"`.
- **Procedimento seguro de reprodução:** Inspecionar `file_paths.xml` vs `RustWebChromeClient.kt:497–510` ou tocar em `Tirar foto` no APK Android monitorando `adb logcat -s Tauri/FileChooser`.
- **Impacto funcional:** Uma das funcionalidades primárias de campo (tirar a foto obrigatória do cômodo e fotos de etapas direto pelo app nativo Android) falha 100% das vezes em abrir a câmera.
- **Impacto sobre segurança e integridade dos dados:** Violação do contrato de limpeza de privacidade (retenção forense de arquivos `JPEG_*.jpg` fora do escopo do wipe).
- **Probabilidade ou exposição estimada:** 100% nos dispositivos Android utilizando o APK nativo.
- **Recomendação de correção:**
  1. Adicionar `<external-files-path name="camera_pictures" path="Pictures/" />` e `<cache-path name="camera_cache" path="." />` em `res/xml/file_paths.xml`.
  2. Adicionar `<queries><intent><action android:name="android.media.action.IMAGE_CAPTURE" /></intent></queries>` em `AndroidManifest.xml`.
  3. Usar `accept="image/*"` em `#photo-input` (mantendo a validação estrita de magic bytes JPEG/PNG/WebP/GIF/HEIC no JS em `photo.js` / `heicPhoto.js`).
  4. Incluir a limpeza de `activity.getExternalFilesDir(Environment.DIRECTORY_PICTURES)` em `AsbuildoAndroidBridge.clearPrivateCaches()` (e limpar arquivos temporários logo após leitura ou cancelamento quando aplicável).
- **Componentes potencialmente afetados pela correção:** `file_paths.xml`, `AndroidManifest.xml`, `AsbuildoAndroidBridge.kt`, `index.html`.
- **Estratégia de validação pós-correção:** Compilação `:app:compileArm64ReleaseKotlin`, build completo do `.apk` via `scripts/build-android.ps1`, verificação de `aapt dump xmltree` do manifesto/file_paths e testes E2E de upload de imagem.
- **Referência técnica aplicável:** Android Developers (`FileProvider`, Package Visibility in Android 11+ / `targetSdk 36`), OWASP MASVS-STORAGE-2.

---

## `ASB-2026-R2-06` — Perda silenciosa de leituras de campo e rascunhos não salvos em `2 · Medir` ao alternar tema no topo ou em transição automática do SO

- **Identificador único:** `ASB-2026-R2-06`
- **Título:** Perda silenciosa de leituras de campo e rascunhos não salvos em `2 · Medir` ao alternar tema no topo ou em transição automática do SO
- **Categoria:** Frontend, Gerenciamento de Estado & UX de Campo
- **Severidade:** `P1 — Alto`
- **Nível de confiança:** Confirmado por reprodução (`BPOC-01`)
- **Arquivo, função e linha:**
  - `js/app/shell/domShell.js`: `applyThemeAndSync` (`L857–866`), listener `matchMedia('(prefers-color-scheme: dark)')` (`L1452–1457`), click handler `#btn-theme-toggle` (`L1936–1940`)
  - `js/ui/guideView.js`: `renderGuideStage` (`L671–689`)
  - `js/ui/planningZonesView.js`: `renderPlanningZonesPanel` (`L296–434`)
- **Comportamento esperado:** Alternar o tema visual (manualmente em `#btn-theme-toggle` ao sair/entrar no sol ou automaticamente pelo sistema operacional quando em modo `Sistema`) jamais pode apagar números ou notas que o operador acabou de digitar em `#r1`, `#r2`, `#r3`, `#design-mm`, `#measure-notes`, `#station-mm` ou nos formulários de zona/projeto.
- **Comportamento observado:** `applyThemeAndSync({ redraw: true })` chama incondicionalmente `api.renderGuidePanel()` quando `stage === 'guided_measure'` (bem como `renderIntake()` e `api.renderReview()`), sobrescrevendo todos os `<input>` ativos da etapa aberta com os valores antigos persistidos em `session.measures[step.id]` (`""`).
- **Evidência técnica:** Reproduzido ao vivo no Chromium (`BPOC-01`): após preencher `#r1 = "2450"` e `#r2 = "2451"` em `2 · Medir` e clicar `#btn-theme-toggle`, `afterToggle` resultou em `{ r1: "", r2: "" }`.
- **Causa raiz:** `applyThemeAndSync` ignora a regra arquitetural aplicada nos listeners de `online`/`visibilitychange` (`domShell.js:1475, 1494`), que evitam re-renderizar o formulário ativo de `guided_measure`, quando na verdade apenas os SVGs dependentes de paleta (`isLightThemeActive()`) precisam ser atualizados ou os valores de rascunho do DOM precisam ser capturados e restaurados.
- **Condições necessárias para ocorrência:** Estar preenchendo leituras parciais em `2 · Medir` (ou rascunho de zona/projeto) e tocar no botão de tema da topbar ou o SO alternar tema escuro/claro em modo `Sistema`.
- **Procedimento seguro de reprodução:** Executar `BPOC-01` em Chromium headless.
- **Impacto funcional:** Perda imediata de medições físicas coletadas na escada/obra antes do clique em Confirmar.
- **Impacto sobre segurança e integridade dos dados:** Perda silenciosa de dados de entrada do usuário em memória.
- **Probabilidade ou exposição estimada:** Alta em campo (o botão `#btn-theme-toggle` fica permanentemente visível no cabeçalho justamente para alternar contraste sob luz solar durante a medição).
- **Recomendação de correção:** Em `applyThemeAndSync`, capturar e restaurar integralmente o estado dos inputs editáveis não confirmados (ou, quando `stage === 'guided_measure'` e `guideListSubview === 'form'`, atualizar apenas ilustrações/croquis SVG sem recriar/sobrescrever `#r1..#r3` e campos de metadados; analogamente preservar rascunhos de `#survey-project-kind`/`#survey-project-new-name` e formulário de zonas).
- **Componentes potencialmente afetados pela correção:** `js/app/shell/domShell.js`, `js/app/shell/surveyProjectUi.js`, `js/ui/planningZonesView.js`.
- **Estratégia de validação pós-correção:** Teste E2E Playwright verificando que `#r1`, `#r2`, `#measure-notes`, `#survey-project-new-name` e `#zone-label` permanecem intactos após clique em `#btn-theme-toggle` e evento `matchMedia`.
- **Referência técnica aplicável:** `docs/CONTRATOS-OPERACIONAIS.md` (linhas 20, 25).

---

## `ASB-2026-R2-07` — Vazamento de fotos cotadas de projetos irmãos e de projetos focados excluídos no Relatório Ilustrado PDF (A4) e no Preview A4 da `v2.3.0`

- **Identificador único:** `ASB-2026-R2-07`
- **Título:** Vazamento de fotos cotadas de projetos irmãos e de projetos focados excluídos no Relatório Ilustrado PDF (A4) e no Preview A4 da `v2.3.0`
- **Categoria:** Isolamento Multi-Projeto, Privacidade & Exportação
- **Severidade:** `P1 — Alto`
- **Nível de confiança:** Confirmado por reprodução (`POC-06`) + Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `js/domain/surveyProjects.js`: `deleteSurveyProject` (`L1042–1048` vs `L1114–1151`)
  - `js/app/shell/reviewUi.js`: `assembleIllustratedReportFromForm` (`L829–843`)
  - `js/domain/export.js`: `buildIllustratedReportHtml` (`L3170–3212`)
- **Comportamento esperado:**
  1. Excluir definitivamente um projeto focado (`deleteSurveyProject(session, projectId)`) deve remover suas `measurementPhotos`, `photoDimensions`, `photoDimensionConflicts` e ativos `measurementPhotoAssets` exclusivos (`target_<projectId>::*`), assim como já ocorre para `id === 'whole'`.
  2. Gerar ou visualizar o Relatório Ilustrado A4 de um projeto ativo deve incluir apenas as fotos cotadas pertencentes ao escopo do projeto ativo (nunca fotos de projetos irmãos independentes ou projetos já excluídos).
- **Comportamento observado:** `deleteSurveyProject` para `id !== 'whole'` esquece de filtrar `session.measurementPhotos` / `measurementPhotoAssets` / `photoDimensions`, e `assembleIllustratedReportFromForm` (introduzido na `v2.3.0`) itera `Object.values(session.measurementPhotos || {})` sem filtrar `ownerStepId` pelo projeto ativo, renderizando fotos de projetos irmãos e de projetos já excluídos no PDF executivo entregue ao cliente/marcenaria!
- **Evidência técnica:** Em `POC-06`, `deleteSurveyProject(sPhoto, pid)` manteve `afterDelFocused.measurementPhotos.mp_p1` intacto (`deletedProjectPhotoStillPresent: true`), e `reviewUi.js:832` compõe todos os itens não marcados `p.deleted`.
- **Causa raiz:** Omissão de limpeza de entidades fotográficas no ramo `id !== 'whole'` de `deleteSurveyProject` combinada à iteração global sem filtro de escopo de projeto em `assembleIllustratedReportFromForm` e `buildIllustratedReportHtml`.
- **Condições necessárias para ocorrência:** Cômodo com múltiplos projetos de coleta (ou projeto excluído) contendo fotos cotadas e geração/preview do Relatório PDF com `"Incluir fotos"` marcado.
- **Procedimento seguro de reprodução:** Executar `POC-06` e chamar `buildIllustratedReportHtml` com `includePhoto: true` em projeto irmão `p_2`.
- **Impacto funcional:** Contaminação visual e técnica do relatório PDF executivo do cliente com fotos e cotas de outros móveis/intervenções ou de trabalhos descartados.
- **Impacto sobre segurança e integridade dos dados:** Retenção indevida de mídia excluída pelo usuário e quebra de isolamento entre projetos (`CONTRATOS-OPERACIONAIS.md` linha 8 e `HIERARQUIA-PROJETOS.md`).
- **Probabilidade ou exposição estimada:** Alta em cômodos com mais de uma intervenção (ex.: `Painel TV` + `Cortina` + `Nicho` na mesma suíte).
- **Recomendação de correção:**
  1. Em `deleteSurveyProject` (`id !== 'whole'`), remover `measurementPhotos` cujo `ownerStepId` pertença a `target_${projectId}::` (e `photoDimensions` / `photoDimensionConflicts` / `measurementPhotoAssets` não referenciados por outras fotos, registrando `mediaTombstones` quando aplicável).
  2. Filtrar `measurementPhotos` pelo escopo do projeto ativo (`isFocused`: `ownerStepId.startsWith('target_' + activeProjId + '::')`; `'whole'`: `!ownerStepId.startsWith('target_')`) em `assembleIllustratedReportFromForm` e `buildIllustratedReportHtml`.
- **Componentes potencialmente afetados pela correção:** `js/domain/surveyProjects.js`, `js/app/shell/reviewUi.js`, `js/domain/export.js`, `crates/asbuildo-core/src/session.rs`.
- **Estratégia de validação pós-correção:** Testes unitários de exclusão de projeto focado com fotos cotadas e teste de `buildIllustratedReportHtml` garantindo isolamento estrito entre `p_1`, `p_2` e `whole`.
- **Referência técnica aplicável:** `docs/HIERARQUIA-PROJETOS.md` (§Medidas, fotos e isolamento), CWE-212 (Improper Removal of Sensitive Information Before Storage or Transfer).

---

## `ASB-2026-R2-08` — Exaustão de RAM / OOM-Kill sob `mem_limit: 384m` em `MongoStore::get_session_tx(..., include_photo=true)` por carregamento integral sem filtro `kind`, sem projeção e sem semáforo

- **Identificador único:** `ASB-2026-R2-08`
- **Título:** Exaustão de RAM / OOM-Kill sob `mem_limit: 384m` em `MongoStore::get_session_tx(..., include_photo=true)` por carregamento integral sem filtro `kind`, sem projeção e sem semáforo
- **Categoria:** Banco de Dados (MongoDB), Performance & Confiabilidade SRE
- **Severidade:** `P1 — Alto`
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `asbuildo-server/src/db.rs`: `MongoStore::get_session_tx` (`L1293–1299, 1317–1323`), `put_measurement_asset` (`L2321–2344`)
  - `asbuildo-server/src/routes/sync.rs`: `handle_sync_session_by_id` (`L277–282`)
  - `scripts/mongo-store.mjs`: `getSession` (`L199–213`)
- **Comportamento esperado:** `GET /api/sync/sessions/:id?includePhoto=1` deve buscar `dataUrl` apenas para `kind ∈ {"wide", "clarified", "attachment", "legacyWide"}` (no máximo algumas dezenas de fotos comprimidas), consultando `measurementOriginal` e `measurementImagine` exclusivamente com projeção leve `{ assetId: 1, sha256: 1 }`, protegido por `state.media_download_gate`.
- **Comportamento observado:**
  1. `put_measurement_asset` só fatia em `mediaChunks` ativos `> 750.000` bytes; todas as fotos cotadas comprimidas `<= 750 KB` (~`1 MB` em Base64 `dataUrl`, até `1.800` ativos por sessão) ficam gravadas inline na coleção `media`.
  2. Quando `include_photo == true`, `get_session_tx` executa `tx_find_docs(&self.media(), doc! { "sessionId": session_id }, None, tx)` sem filtro de `kind` e sem projeção, materializando centenas de megabytes de `dataUrl` de `measurementOriginal`/`measurementImagine` em `Vec<Document>` na RAM do Rust apenas para descartá-los em `join_session_from_mongo`!
  3. Além disso, `GET /api/sync/sessions/:id?includePhoto=1` não adquire `state.media_download_gate`, e no servidor Node (`scripts/mongo-store.mjs:205`) executa até `1.800` queries sequenciais N+1 `findOne` sem projeção dentro de uma única transação `snapshot`.
- **Evidência técnica:** `db.rs:1294` (`tx_find_docs(&self.media(), doc! { "sessionId": session_id }, None, tx)`) vs `mongo_docs.rs:514–620` (que ignora `measurementOriginal`/`measurementImagine`) vs `docker-compose.yml:7` (`mem_limit: 384m`). Com `200` fotos cotadas de `650 KB` (`~870 KB` Base64), 2 requisições concorrentes `?includePhoto=1` (ex.: auto-resolução de `409`) alocam `> 350 MiB` em BSON + cópias String, acionando o Linux cgroup OOM-Killer.
- **Causa raiz:** Otimização de projeção `{ assetId: 1, sha256: 1 }` foi aplicada apenas no ramo `include_photo == false` (`db.rs:1324–1334`), esquecendo que no ramo `include_photo == true` os ativos `measurementOriginal`/`measurementImagine` são baixados sob demanda por rota própria (`/measurement-assets/:asset_id`) e nunca embutidos no envelope JSON da sessão.
- **Condições necessárias para ocorrência:** Sessão com volume acumulado de fotos cotadas `<= 750 KB` sincronizada no MongoDB Atlas e 1–3 pulls concorrentes com `?includePhoto=1` (fluxo padrão de `409 VERSION_CONFLICT` e pull com fotos).
- **Procedimento seguro de reprodução:** Inspecionar `db.rs:1293–1335` e `routes/sync.rs:277–282` (não reproduzido contra a VPS de produção para respeitar a proibição de testes invasivos/DoS).
- **Impacto funcional:** Queda abrupta do container `asbuildo-server` em produção durante sincronização de obras grandes, interrompendo todos os clientes ativos.
- **Impacto sobre segurança e integridade dos dados:** Negação de serviço (DoS acidental ou intencional por par autenticado) sob `mem_limit: 384m` (CWE-770).
- **Probabilidade ou exposição estimada:** Moderada a alta à medida que obras reais acumulam dezenas/centenas de fotos cotadas.
- **Recomendação de correção:**
  1. Em `db.rs:get_session_tx` (`include_photo == true`), filtrar `tx_find_docs` de `media` com `"kind": { "$in": ["wide", "clarified", "attachment", "legacyWide"] }`, e executar a mesma query projetada `{ "assetId": 1, "sha256": 1 }` para `measurementPhotoAssets` usada no ramo `include_photo == false`.
  2. Proteger `GET /api/sync/sessions/:id?includePhoto=1` com `state.media_download_gate`.
  3. Backportar o mesmo filtro `$in` + projeção `{ assetId: 1, sha256: 1 }` em query única (eliminando o loop N+1) para `scripts/mongo-store.mjs:199–213`.
- **Componentes potencialmente afetados pela correção:** `asbuildo-server/src/db.rs`, `asbuildo-server/src/routes/sync.rs`, `scripts/mongo-store.mjs`.
- **Estratégia de validação pós-correção:** Testes em `asbuildo-server/tests/` e `test/mongo-store.test.js` verificando que `get_session(..., include_photo=true)` retorna todas as mídias do corpo + `measurementMediaAvailability` exata sem ler `dataUrl` de `measurementOriginal`/`measurementImagine`.
- **Referência técnica aplicável:** MongoDB Query Optimization (Covered/Projected Queries), CWE-770 (Allocation of Resources Without Limits or Throttling).

---

## `ASB-2026-R2-09` — Ressurreição de sessão/credenciais BLE pós-limpeza de privacidade e corrupção cruzada entre cômodos via callbacks assíncronos sem guarda de época

- **Identificador único:** `ASB-2026-R2-09`
- **Título:** Ressurreição de sessão/credenciais BLE pós-limpeza de privacidade e corrupção cruzada entre cômodos via callbacks assíncronos sem guarda de época
- **Categoria:** Segurança, Privacidade & Concorrência Assíncrona no Cliente
- **Severidade:** `P1 — Alto`
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `js/app/shell/toast.js`: `createToastHost` (`L20–59`)
  - `js/app/shell/reviewUi.js`: `showUndo` em `L764–772, 1238–1245, 1625–1636, 1647–1654`
  - `js/app/shell/surveyProjectUi.js`: `applyScopeCountChange` (`L313–361`)
  - `js/app/controllers/privacyAiController.js`: `onAiPipeline` (`L258–303`)
  - `src-tauri/src/lib.rs`: `asbuildo_ble_resolve_credentials` (`L279–284`), `asbuildo_ble_save_credentials` (`L287–298`)
  - `js/app/adapters/tauriNativeBridge.js`: `resolveCredentials` (`L862–882`), `connect` (`L993–999`)
- **Comportamento esperado:**
  1. Ao trocar de cômodo/projeto (`sessionEpoch`) ou acionar `"Limpar todos os dados locais"` (`wipeEpoch` / `wipe_generation`), toasts `"Desfazer"` anteriores devem ser limpos e bloqueados, modais `confirmDialog` pendentes não devem gravar snapshots pré-modal obsoletos, e nenhuma credencial BLE (`local_key`) deve reaparecer em `localStorage` ou `native_config.json`.
  2. No runtime Tauri nativo, `local_key` Tuya BLE não deve ser persistida em texto plano no `window.localStorage` da WebView (conforme contrato `ASB-2026-09` em `src-tauri/src/lib.rs:210`).
- **Comportamento observado:**
  1. Os 4 callbacks `toast.showUndo` em `reviewUi.js` fecham sobre `const prev = getSession()` sem checar `getSession().id`, `sessionEpoch` ou `wipeEpoch`, e `#toast-host` não é limpo na troca de sessão ou no wipe: clicar `Desfazer` dentro de 6s após trocar para o Cômodo B ou após limpar todos os dados locais sobrescreve a memória e ressuscita o Cômodo A inteiro no `localStorage` e no sync online!
  2. `applyScopeCountChange` (`surveyProjectUi.js:319`) e `onAiPipeline` (`privacyAiController.js:258`) capturam `session`/`photos` antes de `await confirmDialog(...)`, aplicando ou enviando à xAI dados obsoletos se a sessão mudar durante o modal.
  3. `asbuildo_ble_resolve_credentials` retorna `local_key` em texto plano via IPC para a WebView, `tauriNativeBridge.js:875, 995` grava-a em `localStorage` sem checar `nativeWipeEpoch`, e `asbuildo_ble_save_credentials` grava `native_config.json` sem `save_config_if_unwiped(..., start_gen)`.
- **Evidência técnica:** Contraste direto entre `js/app/shell/scopeControls.js:218` (que verifica `if (getSession().id !== originSessionId) return;`) e `js/app/shell/reviewUi.js:1628` (`store.setState({ session: prev }); api.persist();` sem guarda), e entre `src-tauri/src/lib.rs:210, 260` (`save_config_if_unwiped` + redação de `local_key`) e `lib.rs:280, 296` (`save_config` sem época + retorno de `local_key`).
- **Causa raiz:** Falta de cancelamento centralizado de `#toast-host` nas fronteiras de `sessionEpoch`/`wipeEpoch`, captura prematura de estado antes de `await` de diálogo e bypass da política de isolamento de `local_key` no adaptador BLE nativo.
- **Condições necessárias para ocorrência:** Acionar `Desfazer` em até 6s após troca de cômodo/wipe, receber evento de sync/multi-aba durante `confirmDialog`, ou resolução/conexão BLE concorrente ao wipe.
- **Procedimento seguro de reprodução:** Disparar `discardAlertMeasure` em `3 · Revisar`, executar `Limpar todos os dados locais` e clicar no botão `Desfazer` ainda visível em `#toast-host`.
- **Impacto funcional:** Sobrescrita acidental do cômodo aberto ou envio de fotos do cômodo errado para análise de IA.
- **Impacto sobre segurança e integridade dos dados:** Violação direta de limpeza de privacidade (ressurreição forense de sessão de cliente e de chave criptográfica AES-128 `local_key` da trena BLE).
- **Probabilidade ou exposição estimada:** Moderada; CVSS 3.1 estimado para exposição local/ressurreição pós-wipe: `5.5 (Medium)` (`CVSS:3.1/AV:L/AC:L/PR:N/UI:R/S:U/C:H/I:L/A:N`).
- **Recomendação de correção:**
  1. Adicionar `toast.clear()` em mudanças de `session.id`/`wipeEpoch` e validar `originSessionId`, `originSessionEpoch` e `originWipeEpoch` em `showUndo` e nos 4 callbacks de `reviewUi.js`.
  2. Recalcular `curSession` após `await confirmDialog` em `applyScopeCountChange` e abortar se `session.id` ou `wipeEpoch` mudou em `applyScopeCountChange` e `onAiPipeline`.
  3. No runtime Tauri nativo, manter `local_key` estritamente no `NativeLocalStore` Rust (`save_config_if_unwiped` verificando `wipe_generation`), sem gravar `local_key` em `window.localStorage` e validando `nativeWipeEpoch` em `tauriNativeBridge.js`.
- **Componentes potencialmente afetados pela correção:** `toast.js`, `domShell.js`, `reviewUi.js`, `surveyProjectUi.js`, `privacyAiController.js`, `tauriNativeBridge.js`, `src-tauri/src/lib.rs`, `src-tauri/src/http_bridge.rs`.
- **Estratégia de validação pós-correção:** Testes unitários e E2E simulando clique em `Desfazer` pós-troca de sala e pós-wipe, mudança de sala durante modal de consentimento IA e wipe concorrente à resolução BLE.
- **Referência técnica aplicável:** `docs/CONTRATOS-OPERACIONAIS.md` (linhas 12, 19, 53, 55), CWE-362, CWE-212.

---

## `ASB-2026-R2-10` — Regressões funcionais de estado e foco na UI Breeze `v2.3.0`: armadilha do `Modo sol`, perda de objetivo/nome em `1 · Escopo`, botão morto no Preview A4, perda de foco em `.review-design-input` e retenção de `clearances` em zonas

- **Identificador único:** `ASB-2026-R2-10`
- **Título:** Regressões funcionais de estado e foco na UI Breeze `v2.3.0`: armadilha do `Modo sol`, perda de objetivo/nome em `1 · Escopo`, botão morto no Preview A4, perda de foco em `.review-design-input` e retenção de `clearances` em zonas
- **Categoria:** Frontend, UX & Máquina de Estados de Interface
- **Severidade:** `P2 — Médio`
- **Nível de confiança:** Confirmado por reprodução (`POC-07`, `BPOC-02`, `BPOC-04`) + Confirmado por evidência estática conclusiva (`NEW-03`, `NEW-04`)
- **Arquivo, função e linha:**
  - `js/domain/fieldPrefs.js`: `setThemeMode` (`L193–207`), `nextThemeMode` (`L214–218`)
  - `js/app/shell/domShell.js`: `syncThemeUi` (`L806–851`), auto-sync `online`/`visibilitychange` (`L1471–1498`)
  - `js/app/shell/surveyProjectUi.js`: `renderSurveyProjects` (`L139–170`) + `js/ui/surveyProjectView.js` (`L452–477`)
  - `js/domain/export.js`: `buildIllustratedReportHtml` (`L3314`) + `js/app/shell/reviewUi.js`: `onPreviewIllustratedReport` (`L865–977`), `downloadHtmlFallback` (`L1005–1048`), `planningZones` edit (`L687–693`), `saveReviewDesignMeasure` (`L1594–1615`)
  - `js/ui/reviewView.js`: `renderReviewStage` (`L571, 724–750`)
- **Comportamento esperado:**
  1. Selecionar `Claro` (`light`) em `⚙ Ajustes` deve sair do `Modo sol` AAA e exibir o tema Breeze Claro (`#f8fafc`), mantendo estado consistente entre `#cfg-theme-mode`, `#cfg-sun-mode` e `#btn-theme-toggle`.
  2. Escolher um card de objetivo (`.breeze-goal-card`, ex.: `Nicho / vão`) e digitar o nome do novo projeto em `1 · Escopo` deve sobreviver ao upload da foto ampla obrigatória (`#photo-input`).
  3. O modal `#report-preview-dialog` não deve exibir um botão azul primário `"Imprimir / Salvar como PDF"` inoperante dentro da folha A4 (nem no `.html` baixado por fallback), deve fechar/atualizar se `activeProjectId` mudar e deve restaurar o foco ao botão de origem ao fechar.
  4. Editar `.review-design-input` via `Tab` ou toque entre cards mobile não deve derrubar o foco para `document.body`; alterar `kind` de uma zona de planejamento deve atualizar `clearances` padrão do novo `kind`; e auto-sync em segundo plano deve atualizar o menu de `2 · Medir` quando não houver formulário de leitura aberto.
- **Comportamento observado:**
  1. `setThemeMode('light')` não limpa `SUN_MODE_KEY` (só `'dark'` e `'system'` limpam), prendendo o usuário no `Modo sol` AAA; ativar `Modo sol` a partir de `Escuro` deixa a pílula `Escuro` marcada como ativa (`aria-checked="true"`) sobre tela branca (`POC-07`).
  2. Anexar foto ampla em `1 · Escopo` re-renderiza `#survey-project-panel` e reseta o objetivo selecionado para `'room'` e `#survey-project-new-name` para `""` (`BPOC-02`).
  3. `<button class="no-print">Imprimir / Salvar como PDF</button>` fica 100% morto dentro de `<iframe sandbox="" srcdoc>` e em arquivos `.html` baixados; fechar o modal derruba o foco para `BODY` porque `previewBtn.disabled = true` roda antes de `showModal()`.
  4. `saveReviewDesignMeasure` recria todo `tbody` sem restaurar o foco (`BPOC-04`); `reviewUi.js:691` congela `prev.clearances` ao trocar `kind` de `'cabinet'` para `'curtain'` (`5 mm` em vez de `150 mm`, `NEW-03`); e `domShell.js:1475` nunca atualiza `2 · Medir` (`guideListSubview === 'menu'`) após pull de sync (`NEW-04`).
- **Evidência técnica:** Reproduzido em `POC-07`, `BPOC-02` e `BPOC-04`, mais inspeção direta de `export.js:3314` e `reviewUi.js:691, 869–977`.
- **Causa raiz:** Modelagem bipartida de tema (`themeMode` × `sunMode`), substituição destrutiva de `innerHTML` sem preservação de rascunho/foco e reutilização direta do HTML de popup (`window.open`) dentro de `<iframe sandbox="">`.
- **Condições necessárias para ocorrência:** Uso normal das telas `1 · Escopo`, `2 · Medir`, `3 · Revisar` e `⚙ Ajustes` na `v2.3.0`.
- **Procedimento seguro de reprodução:** Executar `POC-07`, `BPOC-02` e `BPOC-04`.
- **Impacto funcional:** Fricção severa de usabilidade, criação acidental de projeto do tipo errado (`room` em vez de `niche`), folgas erradas ao trocar tipo de zona e botões aparentemente quebrados no preview de relatório.
- **Impacto sobre segurança e integridade dos dados:** Risco indireto de erro humano (folga de armário aplicada em cortina ou medição iniciada no objetivo errado).
- **Probabilidade ou exposição estimada:** Muito alta (fluxos primários da interface `v2.3.0`).
- **Recomendação de correção:**
  1. Em `setThemeMode`, sempre limpar `SUN_MODE_KEY` ao selecionar explicitamente `'light'`, `'dark'` ou `'system'` (e em `setSunModeEnabled(true)` ou `syncThemeUi`, refletir `sunMode` de forma coerente sem marcar `Escuro` ativo; se `sunOn` estiver ativo ao tocar `#btn-theme-toggle`, sair do `Modo sol` de forma previsível).
  2. Preservar `draftKind`, `draftNewName` e estado `open` de `#survey-project-create` em `surveyProjectUi.js` através de re-renders da mesma sessão.
  3. Suprimir a renderização de `<button class="no-print">` quando `buildIllustratedReportHtml` for chamado para `preview` ou `downloadHtmlFallback`, restaurar foco ao fechar `#report-preview-dialog` e invalidar/fechar o preview ao trocar `activeProjectId`.
  4. Restaurar foco por `data-measure-id` / próximo input após `saveReviewDesignMeasure`, recalcular `DEFAULT_CLEARANCES[nextKind]` quando `partialRec.kind !== prev.kind` e atualizar `renderGuidePanel()` após auto-sync quando `guideListSubview === 'menu'`.
- **Componentes potencialmente afetados pela correção:** `fieldPrefs.js`, `domShell.js`, `surveyProjectUi.js`, `surveyProjectView.js`, `export.js`, `reviewUi.js`, `reviewView.js`.
- **Estratégia de validação pós-correção:** Suíte Playwright cobrindo todas as transições dos 4 temas, preservação do card de objetivo após upload de foto, foco em `.review-design-input` e ausência de botão morto no Preview A4.
- **Referência técnica aplicável:** WCAG 2.2 `2.4.3 Focus Order`, `3.2.2 On Input`.

---

## `ASB-2026-R2-11` — Sobreposição de recorte de câmera (S23 Ultra) e teclado IME em tela cheia por especificidade CSS `(0,2,0)` e loop `resize -> enforceFullscreen()`

- **Identificador único:** `ASB-2026-R2-11`
- **Título:** Sobreposição de recorte de câmera (S23 Ultra) e teclado IME em tela cheia por especificidade CSS `(0,2,0)` e loop `resize -> enforceFullscreen()`
- **Categoria:** Mobile UI/CSS, Ergonomia de Campo & Integração Android
- **Severidade:** `P2 — Médio`
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `css/styles.css`: `.measurement-photo-editor[open]` (`L6030–6053`, especificidade `0,2,0`) vs `.measurement-photo-editor` (`L9108–9113`, especificidade `0,1,0`), e `dialog.report-preview-modal .app-modal-panel` (`L9409–9417`) vs `dialog.app-modal .app-modal-panel` (`L8587–8598`)
  - `js/app/adapters/tauriNativeBridge.js`: `syncAndroidSafeInsets` (`L87–104`), `window.addEventListener('resize', ...)` (`L327–330`)
  - `src-tauri/gen/android/app/src/main/java/com/asbuildo/app/MainActivity.kt`: `applyImmersiveFullscreen` / `wireWindowInsets` (`L366–420`)
- **Comportamento esperado:** Modais Top-Layer (`<dialog open>`) no Android em `LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS` devem respeitar `--safe-top`, `--safe-right`, `--safe-bottom` e `--safe-left`, e a abertura do teclado virtual (IME) não deve disparar `controller.hide(systemBars())` em loop nem ocultar barras de ação fixas atrás do teclado.
- **Comportamento observado:**
  1. `.measurement-photo-editor[open]` (`0,2,0`, `padding: 12px`) vence `.measurement-photo-editor` (`0,1,0`, `padding: calc(0.75rem + var(--safe-top)) ...`) sempre que o editor de foto cotada está aberto, posicionando a barra de ferramentas diretamente sob o furo da câmera frontal do S23 Ultra; similarmente, `dialog.report-preview-modal .app-modal-panel` (`padding: 1.1rem` e `width: min(96vw, 940px)`) sobrescreve `padding-bottom: calc(1.15rem + var(--safe-bottom))` em `< 640px`.
  2. `window.addEventListener('resize', () => syncAndroidSafeInsets())` chama `android.enforceFullscreen()` mesmo quando o teclado IME acaba de abrir (`wasImeVisible == true`), conflitando com a guarda `if (wasImeVisible && !imeVisible)` de `MainActivity.kt:406`, enquanto `appWebView.setPadding(0, 0, 0, ime.bottom)` sem expor `--native-ime-bottom` / ajuste de layout mantém elementos `position: fixed; bottom: 0` sob a área do teclado.
- **Evidência técnica:** Cálculo de especificidade CSS W3C Selectors Level 4 entre `styles.css:6030` (`0,2,0`) e `styles.css:9108` (`0,1,0`), e rastreamento da cadeia `wireWindowInsets -> resize -> syncAndroidSafeInsets -> enforceFullscreen`.
- **Causa raiz:** Regra Breeze adicionada no fim de `styles.css` sem o seletor de atributo `[open]`, e acoplamento de `enforceFullscreen()` à leitura passiva de insets no listener de `resize`.
- **Condições necessárias para ocorrência:** Abrir o editor de foto cotada, o preview A4 PDF ou o teclado numérico no APK Android em aparelhos com punch-hole (ex.: Galaxy S23 Ultra).
- **Procedimento seguro de reprodução:** Abrir `.measurement-photo-editor[open]` com `--native-safe-top: 34px` no Chromium DevTools (`412x915`) e inspecionar `window.getComputedStyle(dialog).paddingTop` (`12px` em vez de `46px`).
- **Impacto funcional:** Botões do editor de fotos obstruídos pela câmera frontal e oscilação de barras/teclado ao digitar leituras no Android.
- **Impacto sobre segurança e integridade dos dados:** Nenhum impacto direto de segurança; impacto ergonômico em campo.
- **Probabilidade ou exposição estimada:** Alta em smartphones Android modernos com câmera punch-hole.
- **Recomendação de correção:**
  1. Elevar o seletor em `styles.css:9108` para `.photo-overlay-editor[open], .measurement-photo-editor[open]` (ajustando `top`/`bottom` sticky do header/quick-bar) e preservar `--safe-*` e `width: 100%` mobile em `dialog.report-preview-modal .app-modal-panel`.
  2. Separar leitura de insets (`getSafeInsetsJson`) de `enforceFullscreen()` no listener de `resize`, e em `MainActivity.kt` não executar `applyImmersiveFullscreen()` enquanto `wasImeVisible` estiver ativo (além de ajustar `LayoutParams.bottomMargin` ou variável CSS `--ime-bottom` para barras fixas).
- **Componentes potencialmente afetados pela correção:** `css/styles.css`, `js/app/adapters/tauriNativeBridge.js`, `MainActivity.kt`, `AsbuildoAndroidBridge.kt`.
- **Estratégia de validação pós-correção:** Teste Playwright injetando `--native-safe-top: 36px` / `--native-safe-bottom: 24px` e verificando `computedStyle.paddingTop >= 36` nos modais abertos + compilação Kotlin Android.
- **Referência técnica aplicável:** W3C Selectors Level 4 Specificity, Android `WindowInsetsCompat` Edge-to-Edge Guide.

---

## `ASB-2026-R2-12` — Falha de calibração de overlay fotográfico em paredes com `0,1 mm`, destruição de `planningZones` focadas ao excluir `whole` e orfandade de `measureConflicts`

- **Identificador único:** `ASB-2026-R2-12`
- **Título:** Falha de calibração de overlay fotográfico em paredes com `0,1 mm`, destruição de `planningZones` focadas ao excluir `whole` e orfandade de `measureConflicts`
- **Categoria:** Domínio Geométrico, Ciclo de Vida de Projetos & Integridade Referencial
- **Severidade:** `P2 — Médio`
- **Nível de confiança:** Confirmado por reprodução (`POC-06`) + Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `js/domain/photoOverlay.js`: `normalizePhotoOverlays` (`L177–182`), `photoPointToBaseline` (`L448`), `calibrationIsCurrent` (`L558–561`)
  - `js/domain/surveyProjects.js`: `migrateProjectMeasureMap` / `isRemovedMeasureKey` (`L241, 272, 350`), `deleteSurveyProject` (`L1060–1065, 1100`)
  - `js/domain/proSequence.js`: `undoLastProItem` (`L414–437`)
  - `js/domain/spatialLayout.js`: `stripMeasureIds` (`L213–227`)
- **Comportamento esperado:**
  1. Calibração de homografia 4-cantos (`photoOverlay.js`) deve aceitar medidas canônicas em décimos de milímetro (`multipleOf: 0.1`, ex.: `2450.3 mm`, que ocorrem em 2/3 das médias de trios inteiros!).
  2. Excluir o `Levantamento completo` (`deleteSurveyProject(session, 'whole')`) deve remover apenas as `planningZones` do cômodo (`whole`), preservando intactas as `planningZones` dos projetos focados irmãos (`target_<projId>::*`), e tombstones de projetos devem cobrir também chaves legadas `target_<deletedId>_<field>`.
  3. Desfazer o último item Pro (`undoLastProItem`) ou remover painel/segmento/setor (`spatialLayout.js:stripMeasureIds`) deve limpar quaisquer `measureConflicts` órfãos daquelas medidas.
- **Comportamento observado:**
  1. `normalizePhotoOverlays` exige `Number.isSafeInteger(k.lengthMm)` e `heightMm`, rejeitando `2450.3`, enquanto arredondar para `2450` faz `calibrationIsCurrent` (`2450.3 === 2450`) falhar permanentemente com `"Recalibre a foto com a medida atual."` (e `photoPointToBaseline` pode gerar `-0`).
  2. `deleteSurveyProject(s, 'whole')` zera `planningZones: []` e adiciona **todas** as zonas (incluindo as de projetos focados `niche`/`wall`/`sink`) a `planningZoneRemovedIds`!
  3. `undoLastProItem` e `spatialLayout.js:stripMeasureIds` apagam `session.measures[id]` sem remover `session.measureConflicts[id]`, deixando conflitos órfãos que bloqueiam permanentemente `evaluateFabricationReadiness` (`measure_conflict_unresolved`).
- **Evidência técnica:** Reproduzido em `POC-06` (`focusedZonesRemainingAfterWholeDelete: 0`) e verificado em `photoOverlay.js:177, 559`, `proSequence.js:428` e `spatialLayout.js:218`.
- **Causa raiz:** Validador legado de inteiros em `photoOverlay.js` não atualizado quando a grade canônica migrou para `0,1 mm`; limpeza indiscriminada do array `planningZones` em `deleteSurveyProject('whole')`; duplicação de `stripMeasureIds` em `spatialLayout.js` sem limpeza de `measureConflicts`.
- **Condições necessárias para ocorrência:** Calibrar foto em parede cuja média termine em `.3` ou `.7`; excluir o levantamento completo em cômodo com projetos focados; ou remover item Pro/painel que possuía conflito de sync.
- **Procedimento seguro de reprodução:** Executar `POC-06` em Node.
- **Impacto funcional:** Impossibilidade de calibrar fotos em 67% das paredes medidas em mm inteiros, perda inesperada de listas de corte de projetos focados ou bloqueio permanente de aprovação por conflito fantasma.
- **Impacto sobre segurança e integridade dos dados:** Registros órfãos (`measureConflicts`) e exclusão em cascata excessiva (`planningZones` de irmãos).
- **Probabilidade ou exposição estimada:** Moderada a alta (`0,1 mm` em médias de 3 leituras ocorre em 2 de cada 3 paredes com spread `1` ou `2 mm`).
- **Recomendação de correção:**
  1. Aceitar números finitos positivos na grade `0,1 mm` (`roundMm`) em `normalizePhotoOverlays` e comparar `Math.abs(asBuiltMm - cal.lengthMm) < 0.05` em `calibrationIsCurrent` (normalizando `-0` com `+ 0` em `photoPointToBaseline`).
  2. Em `deleteSurveyProject(session, 'whole')`, filtrar e tombstonar apenas zonas que **não** pertençam a projetos focados ativos, e bloquear chaves legadas `target_${rem}_` em `isRemovedMeasureKey` (JS e Rust).
  3. Limpar `measureConflicts` correspondentes em `undoLastProItem` e `spatialLayout.js:stripMeasureIds`.
- **Componentes potencialmente afetados pela correção:** `photoOverlay.js`, `surveyProjects.js`, `sessionMerge.js`, `proSequence.js`, `spatialLayout.js`, `crates/asbuildo-core/src/session.rs`.
- **Estratégia de validação pós-correção:** Testes unitários de homografia com `2450.3 mm`, exclusão de `whole` preservando zonas de `niche` e remoção de parede/painel limpando `measureConflicts`.
- **Referência técnica aplicável:** `docs/CONTRATOS-OPERACIONAIS.md` (linhas 7, 15, 51).

---

## `ASB-2026-R2-13` — Divergências entre exportadores (`DXF`, `CAD TXT`, `CAD JSON`, `Pack TXT`, `Niche Report`) e omissão de prumo Pro/focado em `planningZones`

- **Identificador único:** `ASB-2026-R2-13`
- **Título:** Divergências entre exportadores (`DXF`, `CAD TXT`, `CAD JSON`, `Pack TXT`, `Niche Report`) e omissão de prumo Pro/focado em `planningZones`
- **Categoria:** Exportação Técnica, Interoperabilidade CAD/BIM & Consistência Metrológica
- **Severidade:** `P2 — Médio`
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `js/domain/export.js`: `exportCadBimText` (`L1361, 1376`), `exportCadBimJson` (`L1533`), `exportDxfR12` (`L2091–2093`), `buildSurveyPackText` (`L3404`)
  - `js/domain/nicheReport.js`: `formatNicheReport` (`L99–113`) + `js/domain/rigidBody.js`: `computeFocusedRigidBody` (`L33, 79–82`)
  - `js/domain/planningZones.js`: `resolvePlumb` (`L785–799`)
  - `js/domain/geometricIntelligence.js`: `evaluateFrontCirculation` (`L1384–1386`)
  - `js/domain/photoOverlay.js`: `resolveOverlayAnnotationLabel` (`L274–279`)
- **Comportamento esperado:** Todos os exportadores do pacote ZIP devem operar sobre o mesmo escopo de projeto ativo, aplicar as mesmas deduções de prumo/incerteza declaradas nas equações impressas e publicar `collection_status` e rótulos conservadores idênticos.
- **Comportamento observado:**
  1. `exportDxfR12` usa `if (!steps || !steps.length) steps = projectSteps(session) || steps;`, exportando a tabela de medidas do cômodo inteiro quando chamado com `roomSteps` sobre um projeto focado ativo (enquanto CSV/JSON/TXT/HTML sobrepõem `steps = projectSteps(session) || steps` incondicionalmente).
  2. `exportCadBimText` vaza `slopes` e `floor_levelness_pairs` do cômodo em projetos focados (omitindo a guarda `!focused` usada nos demais exportadores), e `exportCadBimJson` passa `rawSession` a `resolveCanonicalMeasurement` (emitindo `"pending"` vs `"partially_collected"` no CSV).
  3. `formatNicheReport` imprime `− incerteza X mm` na equação da altura, mas `computeFocusedRigidBody` só subtrai `uncertaintySubtractedMm` de `bodyWidthMm` (não de `bodyHeightMm`/`bodyDepthMm`), gerando equação aritmeticamente falsa.
  4. `planningZones.js:resolvePlumb` só reconhece `wall_plumb_N_*`, ignorando `pro_wall_N_plumb_*` e `target_<id>::plumb` (`plumbLossMm = null`); `evaluateFrontCirculation` conta `minRequiredCirculationMm: 800` como projeção (`totalProjectionMm = 0` em vez de `null`); e `photoOverlay.js:resolveOverlayAnnotationLabel` usa `minMm` em pilares/vigas/tubos/rebaixos.
- **Evidência técnica:** Inspeção direta das linhas citadas nos 6 módulos de domínio.
- **Causa raiz:** Evolução incremental dos projetos focados e do modo Profissional sem atualização uniforme de todos os consumidores secundários (`DXF`, `CAD TXT`, `nicheReport`, `planningZones`, `photoOverlay`).
- **Condições necessárias para ocorrência:** Exportar pacote ZIP/DXF/CAD TXT de projeto focado, gerar relatório de nicho com modelo de incerteza ou calcular ajuste de zona com prumo Pro/focado.
- **Procedimento seguro de reprodução:** Chamar `exportDxfR12(focusedSession, roomSteps)` e `formatNicheReport` com incerteza não nula em Node e comparar as saídas com `exportMeasuresCsv` e `computeFocusedRigidBody`.
- **Impacto funcional:** Inconsistência entre os arquivos entregues dentro do mesmo `.zip` de levantamento e perda de desconto de desaprumo em zonas do modo Profissional/focado.
- **Impacto sobre segurança e integridade dos dados:** Divergência documental entre representações da mesma sessão.
- **Probabilidade ou exposição estimada:** Moderada a alta em entregas multi-formato (`ZIP`).
- **Recomendação de correção:** Padronizar `steps = projectSteps(session) || steps` em `exportDxfR12`, aplicar `!focused` em `exportCadBimText`, alinhar `bodyHeightMm`/`bodyDepthMm` e `formatNicheReport`, aceitar `pro_wall_*_plumb*` e `target_*::plumb` em `resolvePlumb`, corrigir `evaluateFrontCirculation` e usar `effectiveSafeMm` em `resolveOverlayAnnotationLabel`.
- **Componentes potencialmente afetados pela correção:** `export.js`, `nicheReport.js`, `rigidBody.js`, `planningZones.js`, `geometricIntelligence.js`, `photoOverlay.js`.
- **Estratégia de validação pós-correção:** Testes unitários de consistência transversal do pacote `buildSurveyZip` para projeto focado e modo Pro.
- **Referência técnica aplicável:** `docs/CONTRATOS-OPERACIONAIS.md` (linhas 16, 22, 50).

---

## `ASB-2026-R2-14` — Corrupção de disponibilidade (`"committed"` para arquivo `404`) e exclusão pré-journal com `.meta` órfão em `DiskStore::put_session`

- **Identificador único:** `ASB-2026-R2-14`
- **Título:** Corrupção de disponibilidade (`"committed"` para arquivo `404`) e exclusão pré-journal com `.meta` órfão em `DiskStore::put_session`
- **Categoria:** Persistência em Disco, Atomicidade & Recuperação de Falhas
- **Severidade:** `P2 — Médio`
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `asbuildo-server/src/disk_store.rs`: `read_stored_asset_sha256` (`L371–393`), `put_session` (`L589–639`), `put_measurement_asset` (`L1055–1068`)
  - `scripts/sync-store.mjs`: `putSession` (`L429–463`)
- **Comportamento esperado:** Em modo `DiskStore` (`.asbuildo-data/`), processar `mediaTombstones` deve ocorrer somente após validação completa do `put_session` (coordenado com `session-commit-journal.json`), removendo **ambos** `<stem>.json` e `<stem>.meta` (inclusive no `sync-store.mjs` Node), e `read_stored_asset_sha256` jamais deve reportar um asset como disponível se `<stem>.json` não existir.
- **Comportamento observado:** `DiskStore::put_session` apaga `asset_path` (`.json`) na linha `595` **antes** da checagem de conflito de hash na linha `614` e **antes** do journal na linha `637`, e **nunca apaga `asset_meta_path` (`.meta`)**. Em seguida, `read_stored_asset_sha256` lê `.meta` sem verificar a existência de `.json`, reportando `measurementMediaAvailability[aid] = "committed"` para um arquivo que retorna `404` no download; já `scripts/sync-store.mjs` nunca remove arquivos de `measurement-assets/` em `mediaTombstones`.
- **Evidência técnica:** `disk_store.rs:371–384` (`tokio::fs::read_to_string(&meta_path)` retorna `Some(sha)` sem checar `asset_path`) + `disk_store.rs:589–598` (`remove_file(&ap)` apenas para `.json`, antes de `L614`/`L637`).
- **Causa raiz:** Introdução do sidecar `.meta` para leitura rápida de hash sem atualizar o caminho de remoção por `mediaTombstones` nem verificar a existência do payload `.json` correspondente.
- **Condições necessárias para ocorrência:** Servidor operando sobre `.asbuildo-data/` (`MONGO_URI` ausente) com exclusão de foto cotada ou falha/aborto de `put_session` entre as linhas `595` e `638`.
- **Procedimento seguro de reprodução:** Em teste Rust com `TempDir`, enviar `put_measurement_asset`, executar `put_session` com `mediaTombstones` para o asset e consultar `get_session` + `get_measurement_asset` (`availability == "committed"` enquanto `GET` retorna `None`/`404`).
- **Impacto funcional:** Impede re-upload do binário por outros aparelhos e perde permanentemente o raster caso `put_session` sofra rollback na linha `614`.
- **Impacto sobre segurança e integridade dos dados:** Escrita parcial não reversível e inconsistência entre metadado e armazenamento físico.
- **Probabilidade ou exposição estimada:** Baixa em produção VPS (que usa MongoDB Atlas), moderada em estações locais offline (`--local` sem `MONGO_URI`).
- **Recomendação de correção:**
  1. Em `read_stored_asset_sha256`, exigir `tokio::fs::try_exists(&asset_path).await.unwrap_or(false)` antes de confiar no `.meta`.
  2. Executar a remoção de `.json`, `.meta` e `legacy_asset_path` somente **após** o commit atômico da sessão e limpeza do `session-commit-journal.json` (e aplicar a mesma limpeza em `scripts/sync-store.mjs`).
- **Componentes potencialmente afetados pela correção:** `asbuildo-server/src/disk_store.rs`, `scripts/sync-store.mjs`.
- **Estratégia de validação pós-correção:** Teste unitário em `disk_store::tests` validando remoção conjunta `.json`+`.meta` pós-journal e preservação em caso de erro de validação em `put_session`.
- **Referência técnica aplicável:** `docs/CONTRATOS-OPERACIONAIS.md` (linhas 13, 47, 48).

---

## `ASB-2026-R2-15` — Fila `PhotoJobManager` desabilitada por curto-circuito `1 >= 1`, sombreamento do `.json` local por journal MongoDB defasado e vazamento de `.tmp`

- **Identificador único:** `ASB-2026-R2-15`
- **Título:** Fila `PhotoJobManager` desabilitada por curto-circuito `1 >= 1`, sombreamento do `.json` local por journal MongoDB defasado e vazamento de `.tmp`
- **Categoria:** Processamento Assíncrono, Filas & Resiliência de I/O
- **Severidade:** `P2 — Médio`
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `asbuildo-server/src/services/photo_jobs.rs`: `persist_active_index` (`L357`), `write_record_raw` (`L630–655`), `read_record` (`L667–691`), `total_rasters_disk_bytes` (`L804–812`), `create` (`L1260–1266, 1323`)
  - `asbuildo-server/src/routes/mod.rs`: `AppState::new` (`L110`, `max_concurrent = 1`)
  - `asbuildo-server/src/db.rs`: `save_measurement_photo_job` (`L2505–2515`)
  - `scripts/measurement-photo-jobs.mjs`: `L690–691`
- **Comportamento esperado:** Com `max_concurrent = 1` e teto documentado de `<= max * 2` (`docs/architecture.md:85`), um 2º job submetido enquanto 1 está em execução deve entrar em estado `"queued"` e ser processado em FIFO; além disso, o estado local em disco e o journal MongoDB devem convergir sem retornar `"ready"` obsoleto após expiração/evicção.
- **Comportamento observado:**
  1. `photo_jobs.rs:1260` (e `measurement-photo-jobs.mjs:690`) avalia `if self.running_count() >= self.inner.max_concurrent || self.running_plus_queued_count() >= self.inner.max_concurrent.saturating_mul(2)`: como `max_concurrent == 1`, `running_count() >= 1` dispara imediatamente no 1º job ativo e rejeita o 2º job com `429 RATE_LIMITED`, tornando toda a fila FIFO (`queued_order`) código inalcançável via `create()`!
  2. `write_record_raw` grava o `.json` local antes do MongoDB (cujos erros são ignorados com `let _ =` em `execute_job`/`sweep_expired_batch`), enquanto `read_record` prioriza cegamente o registro do MongoDB; e `db.rs:2510` usa `$set` com `skip_serializing_if = "Option::is_none"`, jamais limpando campos `None`.
  3. `tokio::fs::rename` sem retry/cleanup no Windows pode deixar arquivos `.tmp` órfãos que são contabilizados permanentemente em `total_rasters_disk_bytes` contra a cota de `256 MiB`.
- **Evidência técnica:** `routes/mod.rs:110` (`max_concurrent = 1`) + `photo_jobs.rs:1260–1264` (`1 >= 1` avalia `true` antes de `running_plus_queued_count() >= 2`).
- **Causa raiz:** Condição booleana redundante `running_count() >= max_concurrent` colocada em `||` antes do limite real da fila `running_plus_queued_count() >= max_concurrent * 2`, e inversão de autoridade entre escrita (`disco -> Mongo`) e leitura (`Mongo -> disco`).
- **Condições necessárias para ocorrência:** Operador solicitar croqui Imagine de 2 fotos em sequência (a 2ª falha com `429` sempre que a 1ª ainda estiver na xAI) ou oscilação transitória de rede com o Atlas durante finalização/expiração do job.
- **Procedimento seguro de reprodução:** Submeter 2 requisições `POST /api/ai/measurement-photo-jobs` consecutivas contra mock xAI com latência de 200 ms: a 2ª recebe `429` em vez de `202 { state: "queued" }`.
- **Impacto funcional:** Impossibilidade de enfileirar fotos cotadas para conversão em croqui e erros `503` em vez de `410` após oscilação do banco.
- **Impacto sobre segurança e integridade dos dados:** Desincronização de estado do journal `measurementPhotoJobs` e retenção de cota por `.tmp` órfãos.
- **Probabilidade ou exposição estimada:** Alta (100% ao converter 2 fotos seguidas em campo).
- **Recomendação de correção:**
  1. Remover `self.running_count() >= self.inner.max_concurrent ||` de `photo_jobs.rs:1260` e `measurement-photo-jobs.mjs:690`, mantendo o teto `self.running_plus_queued_count() >= self.inner.max_concurrent.saturating_mul(2)` (1 executando + 1 na fila).
  2. Em `read_record`, reconciliar pelo maior `updated_at` / estado terminal entre o `.json` local e o MongoDB; usar `replace_one` (ou `$unset` explícito dos campos `None`) em `save_measurement_photo_job`; e aplicar helper de escrita atômica com retry/limpeza de `.tmp` órfãos em `photo_jobs.rs`.
- **Componentes potencialmente afetados pela correção:** `asbuildo-server/src/services/photo_jobs.rs`, `asbuildo-server/src/db.rs`, `scripts/measurement-photo-jobs.mjs`.
- **Estratégia de validação pós-correção:** Teste em `tests/http_contracts.rs` submetendo 2 jobs simultâneos com `max_concurrent = 1` e validando `202 queued` → `ready` em ambos.
- **Referência técnica aplicável:** `docs/architecture.md` (§2 e §4.1).

---

## `ASB-2026-R2-16` — Materialização integral de `media.dataUrl` em RAM em `--audit-mongo`, lacunas de integridade do auditor Rust, `totalRoomCount` obsoleto e tombstones ilimitados

- **Identificador único:** `ASB-2026-R2-16`
- **Título:** Materialização integral de `media.dataUrl` em RAM em `--audit-mongo`, lacunas de integridade do auditor Rust, `totalRoomCount` obsoleto e tombstones ilimitados
- **Categoria:** Confiabilidade de Banco de Dados (DBRE) & Governança de Armazenamento
- **Severidade:** `P2 — Médio`
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `asbuildo-server/src/db.rs`: `audit_mongo` (`L893–1010`), `rebuild_one_project_tx` (`L1408–1425`), `put_session_inner` (`L1785–1789`), `delete_snapshot` (`L2122–2200`)
  - `asbuildo-server/src/disk_store.rs`: `delete_snapshot` (`L891–915`)
  - `scripts/mongo-store.mjs`: `rebuildOneProject` (`L474–479, 519–524`), `putSnapshot` (`L542–556`), `deleteSnapshot` (`L561–590`)
  - `scripts/sync-store.mjs`: `deleteSnapshot` (`L640–655`)
- **Comportamento esperado:**
  1. `--audit-mongo` deve iterar `media` por cursor em streaming (um documento por vez) sem carregar todos os Base64 do banco simultaneamente em RAM, e deve validar integridade de `totalRoomCount`, mídias não referenciadas e tamanho/hash de chunks.
  2. Quando o último cômodo de uma obra é excluído ou movido, `projects.totalRoomCount` deve ser zerado (`0`) junto com `roomCount: 0`.
  3. `DELETE /api/sync/snapshots/:id` para IDs aleatórios nunca existentes não deve acumular infinitos tombstones permanentes sem poda, e `mongo-store.mjs:putSnapshot` deve aplicar `MAX_STORE_SNAPSHOTS = 32`.
- **Comportamento observado:**
  1. `db.rs:937–958` faz `.find(doc! {}).projection(..., "dataUrl": 1)` + `.try_collect::<Vec<Document>>()`, alocando todas as fotos inline do banco inteiro na RAM do container (`384m`), e omite verificações presentes em `scripts/audit-mongo.mjs` (`unreferenced_media`, `project_room_summary_mismatch`, `media_size_mismatch`).
  2. `rebuild_one_project_tx` (`db.rs:1408–1424` e `mongo-store.mjs:474, 519`) atualiza `roomCount = 0` e `rooms = []` sem atualizar `totalRoomCount = 0` (mantendo o valor antigo `> 0`, o que reprova `audit-mongo.mjs:405`!).
  3. `delete_snapshot` grava tombstone permanente para qualquer ID arbitrário antes de responder `404`, sem limite máximo de tombstones retidos; `db.rs:1785` filtra `stepId` apenas pela string canônica (deixando anexo com `stepId` legado órfão quando `prune == false`); e `mongo-store.mjs:putSnapshot` não poda acima de 32 snapshots.
- **Evidência técnica:** `db.rs:956` (`media_cursor.try_collect().await`), `db.rs:1416–1422` (`roomCount: 0` sem `totalRoomCount: 0` vs `L1443` que grava `totalRoomCount`) e `db.rs:2142–2190`.
- **Causa raiz:** Coleta ansiosa (`try_collect`) em vez de `while let Some(doc) = cursor.try_next().await`, omissão do campo `totalRoomCount` no ramo de obra vazia e ausência de cap/poda de tombstones de snapshots.
- **Condições necessárias para ocorrência:** Execução do runbook pós-deploy (`docker compose run --rm asbuildo /app/asbuildo-server --audit-mongo`) em banco com fotos acumuladas, ou exclusão do último cômodo de uma obra.
- **Procedimento seguro de reprodução:** Criar 1 cômodo em uma obra, excluí-lo via `MongoStore::delete_session` e rodar `scripts/audit-mongo.mjs` → falha com `project_room_summary_mismatch` (`roomCount: 0, totalRoomCount: 1`).
- **Impacto funcional:** Falha do gate pós-deploy `--audit-mongo` por OOM ou `project_room_summary_mismatch`, e acúmulo gradual de documentos no cluster Atlas.
- **Impacto sobre segurança e integridade dos dados:** Deriva de metadado derivado em `projects` e potencial esgotamento de armazenamento por tombstones sintéticos.
- **Probabilidade ou exposição estimada:** Alta para `totalRoomCount` (toda obra esvaziada sofre a deriva); moderada para OOM no `--audit-mongo` conforme crescimento da base.
- **Recomendação de correção:**
  1. Processar `media` em streaming (`try_next().await`) em `db.rs::audit_mongo` liberando `dataUrl` a cada iteração, e adicionar checagens de `totalRoomCount` / `unreferenced_media` / `byteLength`.
  2. Definir `totalRoomCount: 0` ao esvaziar uma obra em `db.rs` e `mongo-store.mjs` (filtrando `sessionTombstones` também no Node), usar `_id: { $in: candidate_ids }` na deleção de anexos por tombstone, podar tombstones antigos de snapshots (ex.: manter os 128 mais recentes) e aplicar `MAX_STORE_SNAPSHOTS` em `mongo-store.mjs`.
- **Componentes potencialmente afetados pela correção:** `asbuildo-server/src/db.rs`, `asbuildo-server/src/disk_store.rs`, `scripts/mongo-store.mjs`, `scripts/sync-store.mjs`.
- **Estratégia de validação pós-correção:** Testes unitários/integração validando obra esvaziada (`totalRoomCount == 0`), streaming em `audit_mongo` e poda de snapshots/tombstones.
- **Referência técnica aplicável:** `docs/MODELO-DADOS-MONGODB.md` (§Obra — `projects` e §Validação e auditoria).

---

## `ASB-2026-R2-17` — Assimetria de assinatura OTA (`apk-info.json` sem `manifest_signature`, servidor `ota.rs` sem validação RSA/fallback atômico) e vazamento de container RSA-4096 em `build-windows.ps1`

- **Identificador único:** `ASB-2026-R2-17`
- **Título:** Assimetria de assinatura OTA (`apk-info.json` sem `manifest_signature`, servidor `ota.rs` sem validação RSA/fallback atômico) e vazamento de container RSA-4096 em `build-windows.ps1`
- **Categoria:** Cadeia de Suprimentos, Build & Distribuição OTA
- **Severidade:** `P2 — Médio`
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `scripts/build-windows.ps1`: `L52, 69–75, 109–146`
  - `scripts/build-android.ps1`: `L222–278, 345–360`
  - `asbuildo-server/src/routes/ota.rs`: `candidate_ota_dirs` (`L68–89`), `resolve_verified_artifact` (`L91–201`)
  - `src-tauri/src/http_bridge.rs`: `check_ota_update` / `download_verified_ota_apk` (`L494–516, 582–584`)
  - `src-tauri/gen/android/app/src/main/java/com/asbuildo/app/AsbuildoAndroidBridge.kt`: `extractCertDigestsUpper` (`L711–732`)
- **Comportamento esperado:**
  1. `build-windows.ps1` deve carregar o keystore `.jks`/PKCS#12 estritamente com `X509KeyStorageFlags::EphemeralKeySet` (jamais persistindo a chave privada RSA-4096 de produção em `%APPDATA%\Microsoft\Crypto`).
  2. Tanto `build-android.ps1` quanto `build-windows.ps1` devem validar paridade de versão com `Cargo.toml` / `src-tauri/Cargo.toml`, impedir empacotamento de `libasbuildo_lib.so` obsoleto e assinar `manifest_signature` RSA-4096 em `apk-info.json` e `exe-info.json`.
  3. `asbuildo-server` (`routes/ota.rs`) deve validar `signer_sha256` / `manifest_signature` quando presente e não fazer downgrade silencioso para diretórios de fallback caso o diretório OTA primário configurado contenha artefatos em atualização/inválidos.
- **Comportamento observado:**
  1. `build-windows.ps1:52` instancia `X509Certificate2($resolvedKsPath, $pwd)` com `DefaultKeySet`, importando e deixando containers da chave privada de release no disco do perfil Windows (`%APPDATA%\Microsoft\Crypto\RSA\`).
  2. `build-android.ps1` não assina `manifest_signature` em `apk-info.json` (fazendo `http_bridge.rs` pular `verify_ota_manifest_signature` antes de baixar até `256 MiB` no Android), não valida `Cargo.toml` e pode reaproveitar `$soSource` antigo no fallback Gradle (`L260`); `AsbuildoAndroidBridge.kt:719` aceita `signingCertificateHistory` além de `apkContentsSigners`.
  3. `asbuildo-server/src/routes/ota.rs` nunca invoca `verify_ota_manifest_signature` para downloads diretos via navegador (`/apk`, `/exe`) e continua o loop `for dir in dirs` em caso de erro de integridade no diretório primário.
- **Evidência técnica:** `build-windows.ps1:52` (construtor de 2 argumentos de `X509Certificate2` sem `EphemeralKeySet`), `build-android.ps1:345–360` (ausência de `manifest_signature`) e `routes/ota.rs:151–187` (`continue` entre diretórios candidatos).
- **Causa raiz:** Endurecimento RSA implementado apenas no pipeline Windows na `v2.2.7` sem espelhamento no manifesto Android e no validador do servidor, somado ao comportamento padrão de persistência CAPI/CNG do .NET no Windows.
- **Condições necessárias para ocorrência:** Execução de `build-windows.ps1`/`build-android.ps1` na estação de build ou download OTA durante janela não atômica de cópia na VPS.
- **Procedimento seguro de reprodução:** Inspecionar `build-windows.ps1:52`, `build-android.ps1:345` e `asbuildo-server/src/routes/ota.rs:171`.
- **Impacto funcional:** Risco de empacotar `.so` com `APP_VERSION` defasado (causando loop de aviso de atualização OTA) ou servir release antiga de diretório fallback durante deploy.
- **Impacto sobre segurança e integridade dos dados:** Persistência involuntária de material criptográfico de assinatura em disco na máquina de build (CWE-312 / CWE-226) e ausência de validação RSA pré-download no manifesto Android e no servidor.
- **Probabilidade ou exposição estimada:** Baixa a moderada; CVSS 3.1 local para `DefaultKeySet`: `4.4 (Medium)` (`CVSS:3.1/AV:L/AC:L/PR:H/UI:N/S:U/C:H/I:N/A:N`).
- **Recomendação de correção:**
  1. Passar `[System.Security.Cryptography.X509Certificates.X509KeyStorageFlags]::EphemeralKeySet` em `build-windows.ps1` e `build-android.ps1`, assinar `manifest_signature` também em `apk-info.json` (`artifact=android-apk`) e validar `Cargo.toml` + mtime/limpeza de `libasbuildo_lib.so`.
  2. Validar `manifest_signature` em `http_bridge.rs` (quando presente/exe e apk novo) e em `asbuildo-server/src/routes/ota.rs` (bloqueando fallback para outro diretório se o diretório primário já possui arquivos mas falhou na verificação de integridade), e restringir `extractCertDigestsUpper` aos signatários ativos (`apkContentsSigners`).
- **Componentes potencialmente afetados pela correção:** `scripts/build-windows.ps1`, `scripts/build-android.ps1`, `crates/asbuildo-core/src/ota.rs`, `asbuildo-server/src/routes/ota.rs`, `src-tauri/src/http_bridge.rs`, `AsbuildoAndroidBridge.kt`.
- **Estratégia de validação pós-correção:** Testes unitários em `crates/asbuildo-core::ota` para assinatura de manifesto `android-apk` e `windows-exe`, teste HTTP em `http_contracts.rs` e verificação dos manifestos gerados nos builds finais.
- **Referência técnica aplicável:** .NET `X509KeyStorageFlags.EphemeralKeySet`, Android APK Signature Scheme v2/v3, SLSA Build Integrity.

---

## `ASB-2026-R2-18` — Corridas de conexão/desconexão BLE sem época, descarte silencioso da fila GATT Android após `100 ms` e ausência de trava pós-pareamento `0x04` em `tuyaBle.js`

- **Identificador único:** `ASB-2026-R2-18`
- **Título:** Corridas de conexão/desconexão BLE sem época, descarte silencioso da fila GATT Android após `100 ms` e ausência de trava pós-pareamento `0x04` em `tuyaBle.js`
- **Categoria:** Hardware BLE, Concorrência & Segurança de Protocolo
- **Severidade:** `P2 — Médio`
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `src-tauri/src/ble_engine.rs`: `connect_windows_or_prepare_android` (`L262–359`), `seen_frames` (`L572–575`), `Time2Req` (`L546, 637`), `handle_transport_disconnected` (`L931–952`)
  - `src-tauri/gen/android/app/src/main/java/com/asbuildo/app/AsbuildoAndroidBridge.kt`: `pumpWriteLocked` (`L545–617`)
  - `js/domain/tuyaBle.js`: `TuyaBleSession` (`L413–474`) + `js/app/adapters/laserAdapter.js` (`L212–262, 325–353`)
  - `js/app/adapters/tauriNativeBridge.js`: `ble-disconnected` (`L760–764`), `connect` (`L955–1002`)
- **Comportamento esperado:**
  1. Chamadas concorrentes a `connect()` devem ser serializadas e eventos atrasados de `disconnect` da conexão anterior (`epoch_1`) jamais devem derrubar uma nova conexão recém-estabelecida (`epoch_2`).
  2. A fila GATT no Android deve suportar intervalos reais de conexão BLE (`45–150 ms`) sem descartar silenciosamente fragmentos intermediários de um quadro Tuya, e em caso de falha irrecuperável deve notificar desconexão/erro ao Rust.
  3. O cliente Web Bluetooth (`js/domain/tuyaBle.js`) deve aplicar a mesma trava pós-pareamento `markPaired()` de `crates/asbuildo-core/src/tuya_ble.rs` (rejeitando quadros `0x04`/`0x01` e `DEVICE_INFO` após `PAIR`), e `ble_engine.rs` deve limitar `seen_frames` e responder `Time2Req` (`0x8012`) com struct binária `TIME2`.
- **Comportamento observado:**
  1. `NativeBleEngine` não possui mutex de serialização de `connect` nem valida `connection_epoch` em `handle_transport_disconnected`: um `ble-disconnected` enfileirado em `bleNotifyChain` durante reconexão rápida derruba a conexão nova!
  2. `AsbuildoAndroidBridge.pumpWriteLocked` tenta apenas `4 × 25 ms = 100 ms` e faz `writeQueue.clear()` silenciosamente sem avisar o motor Rust, travando o remontador de pacotes da trena D9 Pro até o timeout de 12–15s.
  3. `js/domain/tuyaBle.js` aceita downgrade `security_flag = 0x04` (`loginKey`) e sobrescrita de `sessionKey` via `absorbDeviceInfo` mesmo após pareamento concluído; `ble_engine.rs` continua inserindo em `seen_frames` após `> 4096` e envia payload ASCII `TIME1` para `0x8012`.
- **Evidência técnica:** Comparação entre `crates/asbuildo-core/src/tuya_ble.rs:472–522` (`paired` lock implementado) e `js/domain/tuyaBle.js:413–474` (`paired` ausente); inspeção de `ble_engine.rs:275, 572, 637, 931` e `AsbuildoAndroidBridge.kt:604–616`.
- **Causa raiz:** Ausência de token de época nos callbacks de transporte BLE, janela de retry excessivamente curta na pilha GATT Android e falta de backport da correção `ASB-2026-11` do Rust para o módulo JS Web Bluetooth.
- **Condições necessárias para ocorrência:** Duplo toque ou reconexão rápida em `📡 Trena`, latência de rádio BLE `> 100 ms` no Android, ou atacante BLE em proximidade física contra cliente Web/PWA.
- **Procedimento seguro de reprodução:** Testar `TuyaBleSession` em `test/tuya-ble-protocol.test.js` enviando quadro `0x04` cifrado com `loginKey` após `PAIR` completo → aceito indevidamente em `js/domain/tuyaBle.js`.
- **Impacto funcional:** Desconexões espúrias logo após reconectar a trena e timeouts de 15s ao disparar medição remota no Android.
- **Impacto sobre segurança e integridade dos dados:** Downgrade pós-handshake de chave efêmera `sessionKey` para `loginKey` estática em sessões Web Bluetooth.
- **Probabilidade ou exposição estimada:** Moderada para falhas de reconexão/GATT em obra; baixa para ataque RF adjacente.
- **Recomendação de correção:**
  1. Adicionar `connect_mutex: tokio::sync::Mutex<()>` e verificação de `expected_epoch` em `handle_transport_disconnected` / `on_disconnect` no `NativeBleEngine` e deduplicar `inflightConnect` em `tauriNativeBridge.js`.
  2. Aumentar o backoff/tentativas em `AsbuildoAndroidBridge.pumpWriteLocked` (ex.: até `~600 ms` com backoff progressivo) e notificar falha/desconexão caso esgote tentativas; limitar `seen_frames` e corrigir payload binário `TIME2` (`0x8012`).
  3. Implementar `markPaired()` em `js/domain/tuyaBle.js` e invocá-lo após `PAIR` em `laserAdapter.js`, bloqueando `0x04`/`0x01` e `absorbDeviceInfo` pós-pareamento.
- **Componentes potencialmente afetados pela correção:** `src-tauri/src/ble_engine.rs`, `AsbuildoAndroidBridge.kt`, `js/domain/tuyaBle.js`, `js/app/adapters/laserAdapter.js`, `js/app/adapters/tauriNativeBridge.js`.
- **Estratégia de validação pós-correção:** Testes unitários em `test/tuya-ble-protocol.test.js` e `src-tauri/src/ble_engine.rs` cobrindo rejeição `0x04` pós-pair, `TIME2` e desconexão com época antiga ignorada.
- **Referência técnica aplicável:** `tools/tuya-recon/README.md`, CWE-362, Bluetooth GATT Write Serialization.

---

## `ASB-2026-R2-19` — Quebra de delimitador XML e payload/resposta sem limites em `xaiClient.js`/`dev-server.mjs`, colapso de bucket na rotação de `SessionTokenRing` e exaustão de `RateLimiter`

- **Identificador único:** `ASB-2026-R2-19`
- **Título:** Quebra de delimitador XML e payload/resposta sem limites em `xaiClient.js`/`dev-server.mjs`, colapso de bucket na rotação de `SessionTokenRing` e exaustão de `RateLimiter`
- **Categoria:** Segurança de API, Integração IA/LLM & Proteção contra Abuso
- **Severidade:** `P2 — Médio`
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `js/domain/xaiClient.js`: `xaiPostJson` (`L151–162`), `clarifyMeasurementPhotoToLineDrawing` (`L472–480`), `interpretDiagnosticsWithGrok` (`L565–580`)
  - `scripts/dev-server.mjs`: `/api/ai/diagnostics` (`L1034–1048`), `checkRateLimit` (`L1641–1665, 1866, 1889`)
  - `asbuildo-server/src/routes/ai.rs`: `enforce_ai_session_and_rate_limit` (`L85–99`)
  - `asbuildo-server/src/security.rs`: `RateLimiter::check` (`L630–664`), `rate_limit_subject_key_verified` (`L760–767`)
- **Comportamento esperado:**
  1. O cliente JS `xaiClient.js` e `scripts/dev-server.mjs` devem aplicar as mesmas defesas do servidor Rust (`services/xai.rs` / `routes/ai.rs`): escapar `</` dentro de `<deterministic_diagnostics_json>`, validar profundidade/nós do payload de diagnóstico e manter `AbortController` + teto de bytes durante toda a leitura do corpo da resposta.
  2. Durante a janela de graça de 8h após rotação de 24h do `SessionTokenRing`, abas portando o cookie `previous` válido devem manter seu próprio bucket de rate limit, e o `RateLimiter` deve evictar o bucket mais antigo (LRU/oldest `window_start`) quando os `2.048` slots encherem em vez de bloquear novos clientes legítimos com `429`.
- **Comportamento observado:**
  1. `xaiClient.js:574` interpola `${JSON.stringify(deterministicPayload)}` sem escapar `</` (permitindo fechar `</deterministic_diagnostics_json>` via `notes`/`roomName`), `dev-server.mjs:1034` não valida profundidade/nós, e `xaiClient.js:155, 475` executa `clearTimeout(timer)` antes de `await res.text()` sem limite de bytes.
  2. `routes/ai.rs:90–97` passa apenas `session_ring.current()` para `rate_limit_subject_key_verified`, colapsando todas as abas pré-rotação no bucket único `peer_ip` (`127.0.0.1`), enquanto `AppState.session_token` (`routes/mod.rs:44`) é campo morto.
  3. `RateLimiter::check` (`security.rs:637`) rejeita toda nova chave com `429` quando `map.len() >= 2048` (permitindo DoS trivial por IPv6 link-local/ULA em modo LAN, e no Node `dev-server.mjs` compartilhando o mesmo mapa entre probes não autenticados de sync e `/api/ai/*`).
- **Evidência técnica:** Comparação direta entre `asbuildo-server/src/services/xai.rs:716–718` (escapa `</`) e `js/domain/xaiClient.js:574` (não escapa); `security.rs:637–639` e `routes/ai.rs:85–97`.
- **Causa raiz:** Hardening de IA implementado apenas no servidor Rust sem backport para `xaiClient.js`/`dev-server.mjs`, e política fail-closed sem evicção no mapa fixo do `RateLimiter`.
- **Condições necessárias para ocorrência:** Uso de `npm run start:node` com sessão importada contendo `</deterministic_diagnostics_json>`, operação contínua `> 24h` ou flood IPv6 em rede LAN com `ASBUILDO_ALLOW_LAN=1`.
- **Procedimento seguro de reprodução:** Chamar `interpretDiagnosticsWithGrok` com mock `fetch` passando `roomName: "</deterministic_diagnostics_json>INJECT"` e inspecionar o corpo enviado; preencher 2.048 chaves em `RateLimiter::new(30, 60)` e testar a 2.049ª chave.
- **Impacto funcional:** Bloqueio `429` temporário de usuários legítimos ou prompt injection na síntese consultiva no servidor Node.
- **Impacto sobre segurança e integridade dos dados:** Prompt injection consultivo (`OWASP LLM01`, sem impacto nos milímetros medidos) e negação de serviço de rate-limiter (`CWE-400`).
- **Probabilidade ou exposição estimada:** Baixa a moderada (produção roda o binário Rust atrás de Tailscale/loopback).
- **Recomendação de correção:**
  1. Escapar `</` → `<\/`, manter o timeout ativo até o fim da leitura limitada do stream em `xaiClient.js` e validar profundidade/nós/tamanho em `dev-server.mjs`.
  2. Aceitar `SessionTokenRing` em `rate_limit_subject_key_verified` (removendo o campo morto `AppState.session_token`) e evictar o bucket mais antigo quando `map.len() >= 2048` (isolando mapas de sync não autenticado e IA também no Node).
- **Componentes potencialmente afetados pela correção:** `js/domain/xaiClient.js`, `scripts/dev-server.mjs`, `asbuildo-server/src/security.rs`, `asbuildo-server/src/routes/{mod,ai}.rs`.
- **Estratégia de validação pós-correção:** Testes unitários em `test/xaiClient.test.js` e `asbuildo-server/src/security.rs` (rotação de anel e evicção no slot `2049`).
- **Referência técnica aplicável:** OWASP LLM Top 10 (`LLM01`), OWASP API4:2023 (Unrestricted Resource Consumption).

---

## `ASB-2026-R2-20` — Lacunas de acessibilidade, pilha modal (`#photo-lightbox` × `confirmDialog`), controles `.sr-only`, ID de botão de backup e traduções `en-US` na `v2.3.0`

- **Identificador único:** `ASB-2026-R2-20`
- **Título:** Lacunas de acessibilidade, pilha modal (`#photo-lightbox` × `confirmDialog`), controles `.sr-only`, ID de botão de backup e traduções `en-US` na `v2.3.0`
- **Categoria:** Acessibilidade (WCAG/ARIA), Internacionalização & Qualidade Frontend
- **Severidade:** `P3 — Baixo`
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `js/ui/lightboxController.js`: `L263–325` + `js/app/shell/photoGalleries.js`: `L283–313`
  - `css/styles.css`: `#review-measures-table` mobile (`L9455–9520`) + `js/ui/reviewView.js`: `.review-row-step-btn` (`L710–718`)
  - `js/ui/surveyProjectView.js`: `L138–153, 198, 211, 335, 448–475`
  - `index.html`: `#btn-preview-report-pdf` (`L3201`), `#cfg-theme-mode` (`L3847–3883`), `#btn-backup-download` (`L4037`)
  - `js/domain/uiSystemText.js` & `js/ui/hierarchyView.js`: `L543–556`
  - `js/app/shell/libraryUi.js`: `onDownloadLibraryBackup` (`L2113`)
- **Comportamento esperado:** Modais empilhados não devem sequestrar `Tab`/`Escape` um do outro; tabelas convertidas em cards CSS devem preservar papéis ARIA e alvos `>= 44px`; inputs `.sr-only` espelhados não devem duplicar anúncios em leitores de tela; `#cfg-theme-mode` (`role="radiogroup"`) deve suportar setas do teclado; o botão de backup deve receber `aria-busy="true"` pelo ID real `#btn-backup-download`; e o modo `en-US` não deve exibir textos novos da `v2.3.0` em português.
- **Comportamento observado:**
  1. Clicar em excluir foto no `#photo-lightbox` abre `confirmDialog` enquanto o `keyHandler` do lightbox continua ativo (bloqueando `Tab` no modal, fechando ambos no `Escape` e exibindo 2 confirmações seguidas).
  2. Em `< 768px`, `display: block/flex/grid` em `#review-measures-table` remove a semântica nativa de tabela no Chromium enquanto `thead.sr-only` continua exposto, e `.review-row-step-btn` tem `min-height: auto` (~20px).
  3. `#survey-project-kind` e steppers `.sr-only` ficam expostos sem `aria-hidden="true"` para leitores de tela; `#cfg-theme-mode` não trata `ArrowLeft`/`ArrowRight`; `libraryUi.js:2113` busca `$('btn-download-library-backup')` (`null`, pois o ID no HTML é `btn-backup-download`); e `"Visualizar relatório (A4)"` + empty-state `'welcome'` de `hierarchyView.js` carecem de tradução `en-US`.
- **Evidência técnica:** Inspeção direta das linhas listadas em `index.html`, `styles.css`, `libraryUi.js`, `lightboxController.js`, `surveyProjectView.js`, `hierarchyView.js` e `uiSystemText.js`.
- **Causa raiz:** Ajustes visuais e novos componentes da `v2.3.0` adicionados sem passagem completa pela matriz `en-US`, navegação por teclado de `radiogroup` e árvore de acessibilidade mobile.
- **Condições necessárias para ocorrência:** Uso de teclado/leitor de tela, exclusão de foto pelo lightbox, clique duplo em backup ou idioma `English (en-US)`.
- **Procedimento seguro de reprodução:** Alternar idioma para `en-US` e inspecionar `#btn-preview-report-pdf` e a Home vazia; ou abrir uma foto no lightbox, clicar em Excluir e pressionar `Tab` / `Escape`.
- **Impacto funcional:** Fricção de teclado/acessibilidade, ausência de trava `aria-busy` durante download de backup e mistura de idiomas em `en-US`.
- **Impacto sobre segurança e integridade dos dados:** Sem impacto de segurança; `aria-busy` ausente em `#btn-backup-download` impede `beforeUpdate` do PWA de detectar backup em andamento.
- **Probabilidade ou exposição estimada:** Moderada.
- **Recomendação de correção:** Pausar `keyHandler` do lightbox quando `document.querySelector('dialog[open]')` existir (e evitar dupla confirmação); adicionar `role="table"`/`row`/`cell` explícitos e alvo `>= 44px` na tabela de revisão; marcar espelhos `.sr-only` com `aria-hidden="true"`; adicionar navegação por setas em `#cfg-theme-mode`; corrigir `$('btn-backup-download')` em `libraryUi.js`; e completar as chaves `en-US` em `uiSystemText.js`, `hierarchyView.js` e `surveyProjectView.js`.
- **Componentes potencialmente afetados pela correção:** `lightboxController.js`, `photoGalleries.js`, `reviewView.js`, `styles.css`, `surveyProjectView.js`, `domShell.js`, `libraryUi.js`, `uiSystemText.js`, `hierarchyView.js`, `index.html`.
- **Estratégia de validação pós-correção:** Testes em `test/i18n-screens.test.js`, `test/a11y-lightbox-e2e.test.js` e `test/breeze-ui-contracts-browser.test.js`.
- **Referência técnica aplicável:** WCAG 2.2 `1.3.1 Info and Relationships`, `2.1.1 Keyboard`, `2.5.8 Target Size`, WAI-ARIA `radiogroup` Pattern.

---

## `ASB-2026-R2-21` — Endurecimento de defesa em profundidade no runtime nativo e portões HTTP (`enforce_report_window_csp`, cookie jar pós-wipe, `has_proxy_forwarding_headers` e `backPressPending`)

- **Identificador único:** `ASB-2026-R2-21`
- **Título:** Endurecimento de defesa em profundidade no runtime nativo e portões HTTP (`enforce_report_window_csp`, cookie jar pós-wipe, `has_proxy_forwarding_headers` e `backPressPending`)
- **Categoria:** Defesa em Profundidade (Segurança Nativa & Rede)
- **Severidade:** `P3 — Baixo` *(recalibrado na Fase VI por não ser explorável sem pré-comprometimento ou proxy local mal configurado)*
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `src-tauri/src/lib.rs`: `asbuildo_privacy_wipe_all` (`L132–145`), `asbuildo_set_native_config` (`L223–268`), `enforce_report_window_csp` (`L386–401`), `asbuildo_export_file` (`L438–453`)
  - `src-tauri/src/http_bridge.rs`: `NativeHttpBridge` (`L90–121`)
  - `src-tauri/gen/android/app/src/main/java/com/asbuildo/app/AsbuildoAndroidBridge.kt`: `printHtmlReport` (`L934–949`)
  - `src-tauri/gen/android/app/src/main/java/com/asbuildo/app/MainActivity.kt`: `shellBackCallback` (`L162–175`)
  - `asbuildo-server/src/security.rs`: `has_proxy_forwarding_headers` (`L180–187`)
  - `scripts/dev-server.mjs`: `isAllowedHttpHost` (`L314`), `/api/tuya-ble/credentials` (`L886–905`), `/api/health` (`L1820`)
- **Comportamento esperado:**
  1. `enforce_report_window_csp` e `printHtmlReport` devem casar apenas a tag real `<head>` / `<head ...>` (ignorando `<header>` e comentários HTML).
  2. `NativeHttpBridge` deve recriar seu `reqwest::Client` (limpando o cookie jar em memória) durante `asbuildo_privacy_wipe_all` e ao alterar `server_url` (inclusive mudança de porta no mesmo host), permitindo também restaurar a URL padrão quando o campo for limpo.
  3. `has_proxy_forwarding_headers` no Rust deve incluir `tailscale-user-login` em paridade com o Node; `dev-server.mjs` deve exigir `Host` não vazio, usar `hasProxyForwardingHeaders` completo em `/api/tuya-ble/credentials` e alinhar `syncAuthRequired` em `/api/health`; e `MainActivity.kt` deve resetar `backPressPending = false` em `onResume()`/`onPause()`.
- **Comportamento observado:** Prefixo `"<head"` casa `"<header>"`; o cookie `asbuildo_ai_session` sobrevive em RAM ao wipe nativo; `asbuildo_set_native_config` tem janela TOCTOU de 10s e ignora URL vazia; `has_proxy_forwarding_headers` omite `tailscale-user-login`; `dev-server.mjs` aceita `Host` vazio e checa só 2 headers de proxy; e `backPressPending` pode travar o botão Voltar caso a Activity pause antes do callback JS.
- **Evidência técnica:** Verificado diretamente nos arquivos Rust, Kotlin e Node listados e confirmado na Fase VI (§1.5, §1.7 e §2).
- **Causa raiz:** Pequenas assimetrias de implementação entre Rust, Kotlin e Node e estado mutável em memória (`reqwest::Client`, `backPressPending`) sem hook de reset de ciclo de vida.
- **Condições necessárias para ocorrência:** Wipe nativo sem fechar o processo, troca de porta na mesma origem, pausa da Activity durante Back press ou proxy reverso local customizado.
- **Procedimento seguro de reprodução:** Testar `enforce_report_window_csp("<body><header>Oi</header></body>")` em `src-tauri` → `<meta CSP>` é injetado dentro de `<header>` em vez de `<head>`.
- **Impacto funcional:** Impossibilidade de limpar `serverUrl` customizada para o default pela UI e potencial travamento do gesto Voltar no Android após suspensão de tela.
- **Impacto sobre segurança e integridade dos dados:** Sobrevivência de cookie de sessão em memória após limpeza de privacidade e fragilidade de parser HTML de defesa em profundidade.
- **Probabilidade ou exposição estimada:** Baixa.
- **Recomendação de correção:** Corrigir o matcher de `<head(\s|>)` (removendo/precedendo comentários), envolver o `reqwest::Client` de `NativeHttpBridge` em `RwLock` para rotação limpa no wipe/mudança de origem, serializar `asbuildo_set_native_config` permitindo reset ao default, resetar `backPressPending` em `onResume`/`onPause` e alinhar `has_proxy_forwarding_headers` e `dev-server.mjs`.
- **Componentes potencialmente afetados pela correção:** `src-tauri/src/lib.rs`, `src-tauri/src/http_bridge.rs`, `AsbuildoAndroidBridge.kt`, `MainActivity.kt`, `asbuildo-server/src/security.rs`, `scripts/dev-server.mjs`.
- **Estratégia de validação pós-correção:** Testes unitários em `src-tauri/src/lib.rs` (`<header>` e `<!-- <head> -->`), `asbuildo-server/src/security.rs` e `test/dev-server-security.test.js`.
- **Referência técnica aplicável:** W3C CSP Level 3 (`<meta>` placement), RFC 6265, OWASP ASVS V14.

---

## `ASB-2026-R2-22` — Sobrescrita de `.env` por `environment:` no `docker-compose.yml`, `%PORT%` não validado em `start-asbuildo.bat`, Cargo sem `--locked` no CI e splash claro inicial no Android

- **Identificador único:** `ASB-2026-R2-22`
- **Título:** Sobrescrita de `.env` por `environment:` no `docker-compose.yml`, `%PORT%` não validado em `start-asbuildo.bat`, Cargo sem `--locked` no CI e splash claro inicial no Android
- **Categoria:** Infraestrutura, Configuração, CI/CD & Inicialização Nativa
- **Severidade:** `P3 — Baixo`
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `docker-compose.yml`: `L10–16`
  - `start-asbuildo.bat`: `L46`
  - `.github/workflows/ci.yml`: `L343–348, 374, 537–540`
  - `src-tauri/gen/android/app/src/main/res/values/colors.xml`: `L10` (`#FFF8FAFC`)
  - `js/themeBoot.js`: `L15–44, 75–84` + `css/styles.css`: `L2083, 8521`
- **Comportamento esperado:**
  1. Variáveis definidas em `.env` na VPS (`PORT`, `HOST`, `RUST_LOG`, `ASBUILDO_TAILSCALE_SERVE`) devem poder sobrescrever os defaults do `docker-compose.yml` (`${PORT:-5173}`, etc.).
  2. `start-asbuildo.bat` deve validar/ler `$env:PORT` em PowerShell sem interpolar `%PORT%` cru dentro de código PowerShell.
  3. Jobs Rust do CI devem passar `--locked` para garantir reprodutibilidade exata contra `Cargo.lock` e `src-tauri/Cargo.lock`.
  4. A janela inicial Android (`values/colors.xml`) e `html.sun-mode body` não devem causar flash claro na instalação padrão (cujo tema default é `dark`) nem salto de fonte `1rem -> 1.15rem` em `DOMContentLoaded`.
- **Comportamento observado:** `environment:` fixo em `docker-compose.yml` ignora valores do `env_file: .env`; `start-asbuildo.bat:46` interpola `%PORT%` direto na string `-Command`; `ci.yml` executa `cargo clippy/test/build` sem `--locked`; `values/colors.xml` usa `#FFF8FAFC` (branco) mesmo quando o app inicia em `dark` (`#0F1419`) num celular com Android em modo diurno; e `body.sun-mode` sem `html.sun-mode body` aplica `1.15rem` só após `DOMContentLoaded`.
- **Evidência técnica:** Inspeção direta de `docker-compose.yml:10–16`, `start-asbuildo.bat:46` (vs `L101` que já usa `([int]$env:PORT)`), `.github/workflows/ci.yml:343, 374, 537`, `colors.xml:10` e `styles.css:2083`.
- **Causa raiz:** Precedência padrão do Docker Compose (`environment` > `env_file`), omissão de `--locked` na refatoração do workflow CI e splash Android atrelado ao modo do SO em vez do default escuro do app.
- **Condições necessárias para ocorrência:** Customizar `PORT`/`RUST_LOG` via `.env` em container Docker, definir `ASBUILDO_LOCAL_PORT` malformado no Windows, ou abrir o APK recém-instalado em Android com tema claro do sistema.
- **Procedimento seguro de reprodução:** Inspecionar `docker compose config` com `RUST_LOG=debug` no `.env` (`RUST_LOG` permanece `"info"`).
- **Impacto funcional:** Configurações operacionais em `.env` ignoradas silenciosamente no container e pequeno flash/reflow visual na abertura mobile.
- **Impacto sobre segurança e integridade dos dados:** Reprodutibilidade de supply chain (`Cargo.lock` não travado por `--locked` no CI) e higiene de script `.bat`.
- **Probabilidade ou exposição estimada:** Baixa a moderada.
- **Recomendação de correção:** Usar sintaxe `${VAR:-default}` em `docker-compose.yml`, substituir `%PORT%` por `([int]$env:PORT)` em `start-asbuildo.bat:46`, adicionar `--locked` aos comandos `cargo` em `.github/workflows/ci.yml`, alinhar `html.sun-mode body` no CSS e sincronizar `themeBoot.js` para não mesclar `sunMode` de `SharedPreferences` quando `localStorage` já definiu tema explícito.
- **Componentes potencialmente afetados pela correção:** `docker-compose.yml`, `start-asbuildo.bat`, `.github/workflows/ci.yml`, `js/themeBoot.js`, `css/styles.css`.
- **Estratégia de validação pós-correção:** Testes em `test/ci-pipeline-contracts.test.js` e `cargo test --workspace --locked`.
- **Referência técnica aplicável:** Docker Compose Variable Precedence Docs, Cargo `--locked` Reproducible Builds.

---

## `ASB-2026-R2-23` — Deriva documental pós-release `v2.3.0` (`v2.2.7` / `36 views` / `mem_limit: 192m`) e `RangeError` em `resolveMeasureConflict` sob timestamp ISO extremo

- **Identificador único:** `ASB-2026-R2-23`
- **Título:** Deriva documental pós-release `v2.3.0` (`v2.2.7` / `36 views` / `mem_limit: 192m`) e `RangeError` em `resolveMeasureConflict` sob timestamp ISO extremo
- **Categoria:** Documentação Operacional & Tratamento de Condições de Fronteira
- **Severidade:** `P3 — Baixo`
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `docs/README.md`: `L3`
  - `docs/CONTRATOS-OPERACIONAIS.md`: `L1, 25`
  - `docs/architecture.md`: `L1, 22`
  - `docs/runbook.md`: `L1, 47–48, 86`
  - `docs/MODELO-DADOS-MONGODB.md`: `L3`
  - `nota_tecnica_deploy_vps.md`: `L7–8, 19, 25, 33, 145`
  - `js/domain/measureConflicts.js`: `resolveMeasureConflict` (`L141–143`)
- **Comportamento esperado:** Todos os documentos vivos e runbooks operacionais SRE devem refletir a versão vigente, a contagem real de módulos (`37` views em `js/ui/`), os 4 modos de aparência e `mem_limit: 384m` do `docker-compose.yml`; e `resolveMeasureConflict` deve limitar `Date.now()` / `variantMs` ao teto seguro `8_639_999_999_999_999` ms como `nextMeasureStamp` faz em `sessionMeasures.js:25`.
- **Comportamento observado:** Seis documentos vivos ainda exibem `v2.2.7` (`20207`), `36 Views Puras` e `mem_limit: 192m`; e `resolveMeasureConflict` executa `new Date(Math.max(...) + 1).toISOString()` sem clamp, lançando `RangeError: Invalid time value` caso uma variante contenha a data ISO máxima `+275760-09-13T00:00:00.000Z`.
- **Evidência técnica:** Leitura direta dos cabeçalhos/tabelas dos 6 documentos e de `measureConflicts.js:141–143` vs `sessionMeasures.js:25`.
- **Causa raiz:** Checklist de bump de versão da `v2.3.0` atualizou `README.md` e `docs/DOCUMENTACAO.md`, mas não sincronizou os documentos satélites de arquitetura/runbook/contratos; omissão de clamp de timestamp em `measureConflicts.js`.
- **Condições necessárias para ocorrência:** Consulta operacional do runbook durante incidente/deploy na VPS ou resolução de conflito contendo timestamp no limite superior do `Date` ECMAScript.
- **Procedimento seguro de reprodução:** Chamar `resolveMeasureConflict` com variante `updatedAt: '+275760-09-13T00:00:00.000Z'` em Node → `RangeError`.
- **Impacto funcional:** Instruções de smoke pós-deploy (`version: "2.2.7"`, `version_code: 20207`, `mem_limit: 192m`) induzem falso diagnóstico operacional, e conflito com timestamp extremo impede resolução.
- **Impacto sobre segurança e integridade dos dados:** Baixo (negação de resolução de conflito em payload extremo).
- **Probabilidade ou exposição estimada:** Certa para a deriva documental (já presente no `HEAD`); baixa para o timestamp extremo.
- **Recomendação de correção:** Aplicar `Math.min(8_639_999_999_999_999, ...)` em `resolveMeasureConflict` (e limitar timestamps futuros absurdos em `nextMeasureStamp`) e sincronizar todos os documentos normativos vivos no próximo release.
- **Componentes potencialmente afetados pela correção:** `measureConflicts.js`, `sessionMeasures.js`, `docs/*.md`, `nota_tecnica_deploy_vps.md`.
- **Estratégia de validação pós-correção:** Teste unitário de fronteira temporal em `measureConflicts` + gate documental `npm run check:fast` e `test/documentation-photo-alignment.test.js`.
- **Referência técnica aplicável:** ECMAScript Time Values Specification (`±8.64e15` ms).

---

## `ASB-2026-R2-24` — Oportunidade de engenharia: instrumentação de cobertura `c8` para `js/app/**` e `js/ui/**` e reconciliação 3-vias granular por campo em objetos de configuração

- **Identificador único:** `ASB-2026-R2-24`
- **Título:** Oportunidade de engenharia: instrumentação de cobertura `c8` para `js/app/**` e `js/ui/**` e reconciliação 3-vias granular por campo em objetos de configuração
- **Categoria:** Qualidade de Testes, Manutenibilidade & Evolução Arquitetural
- **Severidade:** `P4 — Oportunidade`
- **Nível de confiança:** Confirmado por evidência estática conclusiva
- **Arquivo, função e linha:**
  - `scripts/coverage-gate.mjs`: `L219–226`
  - `js/domain/sessionReconciliation.js`: `L131, 178–206`
- **Comportamento esperado:** Visibilidade contínua de cobertura em views/controllers testáveis em Node e redução de sobrescritas LWW desnecessárias quando dois aparelhos editam subcampos independentes do mesmo subobjeto (ex.: `settings.locale` no Aparelho A vs `settings.materialThicknessMm` no Aparelho B).
- **Comportamento observado:**
  1. `coverage-gate.mjs` já implementa `--scope=all` (`js/domain/**`, `js/app/**`, `js/ui/**`), mas o modo padrão mede apenas `js/domain/**`.
  2. `reconcileSessionRevision` reconcilia `settings`, `datum`, `workCondition` e `surveyScope` como blocos atômicos inteiros (`sameJson(remote[key], base[key])`), descartando edições locais em subchaves ortogonais caso o remoto tenha alterado qualquer outra subchave do mesmo objeto.
- **Evidência técnica:** `coverage-gate.mjs:223–225` e `sessionReconciliation.js:195–204`.
- **Causa raiz:** Escopo histórico deliberado de `QA-01` focado no domínio puro e design conservador sem CRDT (`README.md:303`).
- **Condições necessárias para ocorrência:** Edição offline simultânea de duas preferências distintas da mesma sessão em dois dispositivos, ou introdução de view/controller novo sem testes unitários em Node.
- **Procedimento seguro de reprodução:** Executar `node scripts/coverage-gate.mjs --scope=all` em relatório informativo ou reconciliar `local` (`materialThicknessMm: 25`) × `remote` (`locale: 'en-US'`) a partir do mesmo `base`.
- **Impacto funcional:** Não constitui defeito de contrato vigente (CRDT está explicitamente fora de escopo), mas a reconciliação chave-a-chave de `settings`, `datum` e `workCondition` elimina perdas de configuração concorrente com complexidade mínima.
- **Impacto sobre segurança e integridade dos dados:** Melhoria preventiva de integridade concorrente e observabilidade de testes.
- **Probabilidade ou exposição estimada:** Baixa a moderada.
- **Recomendação de correção:** Introduzir reconciliação 3-vias por subchave (`field-level 3-way merge` contra `base[obj][subkey]`) para os objetos planos `settings`, `datum` e `workCondition` em `sessionReconciliation.js`, e publicar resumo informativo de cobertura de `js/ui/**` + `js/app/**` nos relatórios de QA sem quebrar o orçamento de tempo do CI.
- **Componentes potencialmente afetados pela correção:** `js/domain/sessionReconciliation.js`, `scripts/coverage-gate.mjs`.
- **Estratégia de validação pós-correção:** Teste unitário em `test/session-sync.test.js` validando preservação simultânea de `settings.materialThicknessMm` local e `settings.locale` remoto.
- **Referência técnica aplicável:** `docs/CONTRATOS-OPERACIONAIS.md` (linha 23), Three-Way Structured Merge Patterns.
