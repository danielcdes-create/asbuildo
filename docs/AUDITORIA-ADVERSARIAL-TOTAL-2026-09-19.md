# Auditoria adversarial total — Asbuildo — 19/09/2026

**Comitê:** arquitecto de software / modelador MongoDB · UX de campo · engenheiro de levantamento as-built.  
**Tree:** HEAD `21b2a52` (`feat: desenhos da Revisão em todo modo e tipo de projeto`) + working tree em `C:\Users\danie\asbuildo` (PNGs de `artifacts/` e `tmp/` **não** entram no parecer).  
**Kind:** análise. **Não** implementa correcções, Mongoose em produção, S3, Pavimento, IFC, CRDT, Funnel, D3 nem A11Y humana.  
**Contratos vigentes:** [CONTRATOS-OPERACIONAIS.md](./CONTRATOS-OPERACIONAIS.md) 19/09, [NT-ASB-VALIDACAO-001.md](./NT-ASB-VALIDACAO-001.md), [HIERARQUIA-PROJETOS.md](./HIERARQUIA-PROJETOS.md), [MODELO-DADOS-MONGODB.md](./MODELO-DADOS-MONGODB.md). Auditorias 16/09 e 19/09 (A01–A12, H11–B8, N1–N20) são evidência; **não** substituem estes contratos.

**Resultado:** 12 achados **novos** (X01–X12) — 2 P1, 5 P2, 4 P3, 1 P4 — mais gaps do questionário (Pavimento / S3 / Mongoose / Decimal128 / IFC) e eixos **sem defeito novo** com evidência shipped. IDs fechados **não** foram reabertos.

**Remediação 19/09/2026 (mesmo dia, working tree):** X11, X10, X12, X05, X07/X14, X01–X03 **shipped**. Ordem: DDL 6 grade 0,1 + IT `1002.3` em `asbuildo_it_*` **antes** de `mongo:ensure` no `asbuildo`; depois strip de `measureConflicts`, `fitErrorMm` real, vão×host cedo, Escopo em duas faixas. Contratos: [CONTRATOS-OPERACIONAIS.md](./CONTRATOS-OPERACIONAIS.md). Plano: [PLANO-VIGENTE.md](./PLANO-VIGENTE.md). Fora desta passagem: X06, X13, X15, X16. Croqui NT `missing_media` permanece (bytes originais ausentes). Esta ata continua a ser o parecer da análise; não substitui os contratos.

Probes contra funções shipped: scratch `audit-probes.log`. Oráculo Atlas: `npm run mongo:audit` **correu** (database `asbuildo`); resumo em scratch `mongo-audit-limit.txt`.

---

## Método

Leitura dos manuais canónicos e das atas 16/09 e 19/09. Inspeção dos caminhos shipped listados no plano. Exercícios pontuais importando o domínio real (não reimplementação): `walkProSequence`, `buildFloorPlanLayout`, `addProWall`, `listOpeningWallRuns`, `hydrateSession` / `normalizeGuideViewMode`, `recordTripleMeasure`, `splitMeasurementMedia`, `exportDxfR12`. Auditoria Mongo ao vivo + leitura de `ensure-mongo.mjs` / `mongo-documents.mjs`. Inspeção estrutural de `index.html` (Escopo), `intakeView.js`, `surveyProjectUi.js`, `styles.css`.

---

## IDs fechados — não reabertos

| Série | Posição nesta passagem |
|---|---|
| **A01–A12** (16/09) | Revalidados por leitura; sem reprodução nova. `safeMm` clamp, conflitos na revisão/export, strip raster em `sessionFile.stripEmbeddedMedia`, merge de fotos, persistência, CSV, coverage. |
| **H11–H15, M10–M15, B5–B8** (19/09 `AUDIT_PLAN.md`) | Não reabertos. Sun-mode “i”, breadcrumb, persistência de Refazer/spread/N/A, tetos de texto, lock de Criar cômodo — contratos 19/09. |
| **N1–N20** (consistência 19/09) | Não reabertos. `'wizard'`→`'list'` continua verdadeiro no probe `d-hydrate-wizard`. Enum Mongo inbound ainda lista `'wizard'` (residual já declarado; não é X). |

Residuais **já declarados** na consistência 19/09 e confirmados, sem novo ID: `resolveMm` usa as-built (média) no envelope Pro; `formatLinear` 0 casas na tabela HTML; enum Mongo `'wizard'`; `addSurveyProject(..., kind:'room')` na API.

---

## Pilar 1 — UX/UI em canteiro

### X01 — P2 — Densidade cognitiva do Escopo pós-criação

**Falha identificada.** Depois de criar o cômodo, a etapa `1 · Escopo` empilha na mesma rolagem: obra, abrangência (`location-kind`), nome, objectivo de projecto, fotos 1–5, notas, documento (`details` com a mesma pele `.capture-mode-panel`), modo Medir/Pro, roteiro (`cfg-profile`) e CTA. Contagem à vista, sem abrir `details`: ~9–11 micro-decisões. O diálogo **Novo cômodo** já pediu objectivo + modo (`index.html` ~3323–3472); o Escopo volta a pedi-los.

**Cenário real.** Operador em pé, sol, uma mão, 30 s entre paredes: tenta “só ir medir” e encontra Obra / Abrangência / Objectivo / Modo / Roteiro antes do CTA. Campos opcionais (notas, documento, módulos) competem tipograficamente com nome + foto, que **são** o gate.

**Refatoração obrigatória (código/UX).** Duas faixas: (1) identidade + 1 foto → CTA Medir; (2) “Ajustar depois” (documento, módulos, 2.º projecto, modo se ainda não escolhido). Não repetir pedagogia de modo/objectivo no primeiro minuto se já veio do diálogo. Distinguir visualmente bloqueio de Medir vs ofício.

**Citação:** `index.html:516–824`, `index.html:659` (`#survey-document-panel.capture-mode-panel`), `js/app/shell/surveyProjectUi.js:69–122`, `js/ui/intakeView.js:96–150`, `js/domain/sessionStages.js:145–216` (`canAccessMeasureGuide` / `advanceFromIntake`).

### X02 — P2 — Polissemia Obra / Obra inteira / Projeto

**Falha identificada.** A palavra **Obra** cobre pasta da biblioteca, botão `+ Obra` e a opção `location-kind=work` “Obra inteira · sem dividir em cômodos”. **Projeto** na ajuda da Home é a obra (`index.html:391–396` “Obra/projeto”); no Escopo “Projeto · o que vou levantar” é o objectivo de coleta (`surveyProjects`). O intro do Escopo ainda ensina `obra › cômodo › checklist` e omite o projecto de coleta (`index.html:507–509`). Com `locationKind: work` o campo continua “Nome do cômodo (obrigatório)”.

**Cenário real.** “Vou medir só o nicho da suíte”: cria um cômodo chamado Nicho, **ou** objectivo `niche`, **ou** “Obra inteira”. Só o levantamento `room` completo liberta Profissional (`normalizeGuideViewMode` + CSS `.focused-survey-project #btn-capture-mode-pro`).

**Refatoração obrigatória.** Glossário fixo na UI: Obra (pasta) ≠ Local ≠ Objectivo. Renomear `work` para “Coleta geral do imóvel” sem reusar “Obra”. Alinhar `info-intake-intro` e `info-library` a Obra › Cômodo › Projeto. Com abrangência geral, o rótulo do nome não pode ser “cômodo”.

**Citação:** `index.html:391–396`, `507–509`, `542–545`; `js/app/shell/surveyProjectUi.js:69–76`; `js/domain/surveyProjects.js:6–13,80,88`; `js/domain/sessionStages.js:38–41`; `css/styles.css:6102–6113`.

### X03 — P3 — Alvos abaixo de 44 px no Escopo

**Falha identificada.** `.guide-mode-btn` tem `min-height: 40px`. `.wide-photo-remove` e o círculo do “i” medem 1.75 rem (~28 px); o “i” compensa com `::before { inset: -0.4rem }` (~40 px de hit). Chips `#new-env-chips` usam padding 0.4 rem sem mínimo 44. Botões globais não declaram 44 px (só padding).

**Cenário real.** Polegar sujo no trilho Medir/Pro troca o modo; × da miniatura apaga foto; “i” falha com luva.

**Refatoração obrigatória.** `.guide-mode-btn` e × da galeria ≥44 px (home já usa 48). Manter o círculo visual do “i” se o hit anunciado for ≥44.

**Citação:** `css/styles.css:2644–2648`, `2106–2143`, `937–1022` (`.wide-photo-remove`), `index.html:781–816`.

### Sem defeito novo (pilar 1)

| Pergunta | Evidência |
|---|---|
| Foto 1–5 bloqueia o fluxo? | Bloqueia **entrar em Medir**, não preencher Escopo. `canAccessMeasureGuide` = foto ampla + identidade (`sessionStages.js:145–147`). Compressão `readAndCompressImageFile` é async com feedback (`js/domain/photo.js:514–572`). Máx. 5 (`MAX_WIDE_PHOTOS`, `sessionPhotos.js:71`). |
| Modo sol nos “i”? | Override explícito `body.sun-mode button.info-tip-btn` (`styles.css:1837–1844`) — H11 permanece fechado. |
| D2 — 2 cards, sem Guiado/Lista? | `index.html:788–815` e `3434–3463`. `wizard` só hidrata. |
| Pro em projecto focado? | Recusa no domínio (`sessionStages.js:38–41`), early-return (`scopeControls.js:190`), CSS (`styles.css:6102`). Probe `d-hydrate-wizard.proOnNiche === 'list'`. |
| “Obrigatório para planejar” na lista Medir? | Não está na lista; vive na Revisão (`surveyDocument.js` / `reviewUi.js`). |

---

## Pilar 2 — Geometria, convenções, desenho

### X05 — P2 — Trapézio Medir vira retângulo com `fitErrorMm: 0`

**Falha identificada.** `buildFloorPlanLayout` para 4 paredes faz média dos opostos e **fecha um retângulo**. `approximate: true` se opostos diferem, mas `fitErrorMm` fica **0**. A nota da SVG diz “retângulo pela média”; a magnitude (sonda: P1=4000 / P3=3500 → largura desenhada 3750; P2=3000 / P4=2800 → 2900) não entra no erro.

**Cenário real.** Cômodo trapezoidal medido no Medir (única opção do novato). Revisão/export mostra planta rectangular “à escala”. O móvel planeado nessa planta não cabe nos 3500 mm reais da parede oposta.

**Refatoração obrigatória.** Publicar `fitErrorMm = |P1−P3| + |P2−P4|`; se exceder `max(L_SHAPE_MAX_FIT_ERROR_MM, toleranceMm)`, **não** fechar retângulo — polilinha + `nudgePro` (já existe o alerta `shouldSuggestProForWalls` no Escopo). Não inventar o 4.º canto.

**Citação:** `js/domain/floorPlanLayout.js:401–424` (`averageOf`, `fitErrorMm: 0`); `js/domain/floorPlanView.js:109–114`; probe `a-trapezoid-4-medir`.

5 paredes: `shape: 'polyline'`, `closed: false` (probe `a-five-walls-medir`) — **não** inventa T. L de 6 paredes fecha com `fitErrorMm: 0` no caso canónico (probe `a-l-shape-medir`) — comportamento correcto.

### X06 — P3 — Fecho Pro só linear; soma angular ausente

**Falha identificada.** `walkProSequence` fecha com `toleranceMm = max(15, perimeterMm * 0.004)` no gap euclidiano. Não há `Σ turnDeg ≈ 360°`. Ângulos que se compensam passam.

**Cenário real.** Quatro cantos “quase 90” com erro sistemático: o polígono fecha dentro de 15 mm e a área entra no relatório.

**Refatoração obrigatória.** Quando `proSequenceClosed`, finding se `abs(Σ signedTurn − 360) > tolDeg` (ex. 2°). Não inventar mm; só recusar “fechado” geométrico.

**Citação:** `js/domain/proSequence.js:931–951`. Probe `a-pro-oblique-45`: headings `[0,45,135,225]`, `closeGapMm: null` enquanto não fechado — o motor de ângulo **funciona**. Ambiente aberto: `openGapMm` + área (probe `a-pro-ambiente-aberto`) — **sem defeito novo** no vão de integração.

### X07 — P2 — Vão > parede hospedeira: silêncio até o trio lateral completo (e nunca no Medir)

**Falha identificada.**

1. `walkProSequence` (2D) avisa só se **offset** > comprimento; **não** compara `offset+width`. Sonda: parede 1500, offset 100, vão 2000 → `walkOpeningWarning: null`.
2. `listOpeningWallRuns` exige offset **e** endOffset **e** width; senão `continue`. Sonda: sem endOffset → `[]`; com as 3 cotas → `deltaMm: 650`, `ok: false` (tol. 15 mm). Audit emite `opening_wall_run` **warn**, não bloqueia persistência nem `planningReady`.
3. Medir: `validationEngine` **não** tem regra vão×host. Completude `hostWall` passa no Pro sem âncora (`surveyDocument.js:734–737`). Porta/janela do catálogo **não** são posicionadas na planta (`floorPlanLayout.js:21–25`).

`resolveWallPosition` (3D) e elevação **detectam** “ultrapassa o canto” — só no caminho com `position3d`.

**Cenário real.** Porta 2000 mm numa parede 1500: o operador grava o vão e o offset; o endOffset fica para “depois”. Planta desenha o vão (offset clampado). Relatório não grita. No Medir, o mesmo par numérico nunca é confrontado.

**Refatoração obrigatória.** Assim que `width` e `wall` existirem: fail se `width > wall` ou `offset+width > wall` (tol. `OPENING_WALL_RUN_MM`). No Medir, se `hostWallId` + `wall_N_length` as-built, a mesma regra. Opcional: bloquear `planningReady` enquanto Δ > 15 mm. Não inventar hospedagem.

**Citação:** `js/domain/proSequence.js:675,715–761,1033–1041`; `js/domain/audit.js:749–755`; `js/domain/wallPosition.js:194–199`; `js/domain/validationEngine.js` (ausência); probe `c-opening-gt-host`.

### Sem defeito novo (pilar 2)

| Pergunta | Evidência |
|---|---|
| Não-ortogonal / L / aberto | Medir = 90° + L de 6; Pro = ângulos reais (`walkProSequence`). Probe 45° e ambiente aberto. |
| Inserir aresta a meio | `addProWall` só faz append; IDs `prow_N` estáveis; `undoLastProItem` só o último e apaga medidas. **Não** colapsa P1…Pn. Probe `b-pro-append-only`. Limitação de produto, não bug silencioso de renumeração. |
| Croqui CCW P1…Pn | Polígono regular esquemático (`surveySketch.js:38–83,100–129`) — **não** é a planta medida. |
| Zero da vista X→ Z↑ | `coordinateAxes.js:3–9`; caption `surveySketch.js:204`; planta SVG usa `{x,y}` legado = X,Z (`wallFrame.js:15–16`). Y = altura. |
| Nicho guarda-roupa | Projecto focado `kind:'niche'` (`surveyProjects.js:6–8`) **ou** abertura Pro 1-host — não atravessa eixos nem corrompe `wall_*` / `pro_wall_*`. |
| CW acidental | `routeIsCounterClockwise` (probe `cw-route.isCcw === false`) inverte o frame (`wallFrame.js:40–73`). Borboleta avisada. Fecho CW limpo sem aviso duro → **X16**. |
| DXF / IFC | `exportDxfR12` (`export.js:1256–1323`) é lista TEXT; probe `hasLINE: false`, `hasTEXT: true`. **Não há IFC.** Eixo Y do DXF é a linha de texto (−250·row), não a altura do levantamento. Gap vs questionário. |
| Espessura de parede | Planta = face; espessura de vão/rodapé é cota, não extrusão. |

### X16 — P4 — Percurso CW fechado sem aviso de sentido

**Falha identificada.** Completude `squareProof` aceita `proSequenceClosed` sem testar CCW (`surveyDocument.js:728–731`).

**Cenário real.** Operador escolhe “direita” em todos os cantos; o polígono espelhado fecha; aberturas remapeiam pelo sinal do shoelace; o campo pensa que seguiu a convenção CCW.

**Refatoração obrigatória.** Warn (ou gate de planeamento) se `!routeIsCounterClockwise(session)` após fechar.

**Citação:** `js/domain/wallFrame.js:40–58`; `js/domain/surveyDocument.js:728–731`.

---

## Pilar 3 — MongoDB e integridade

**Store real (não o questionário):** coleções `projects`, `sessions`, `media`, `mediaChunks`, `snapshots`, `catalog`, `sessionTombstones`, `sessionMutationGuards`, `measurementPhotoJobs`. Schema de sessão **9**. DDL **5**. Obra → Cômodo → `surveyProjects` no body. **Não há Pavimento.** Fotos: IndexedDB no aparelho; Atlas `media` + `mediaChunks` (4 MiB); **não há S3**. Adapters Node (`scripts/mongo-*.mjs`); **não há Mongoose**. Medidas: `Number` JS, grade 0,1 mm; envelope BSON Double; **não há Decimal128**.

### X10 — P1 — Atlas de campo fora do DDL 5: sem `mediaChunks`

**Falha identificada.** `npm run mongo:audit` no cluster `asbuildo` (2026-09-19): `ok: false`. `mediaChunks` **não existe**. Índices `measurement_asset_unique`, `session_request_unique`, `job_state_updated` ausentes. Validators divergem do código (`validator_drift` em projects/sessions/media/tombstones/guards/jobs). Croqui Imagine referenciado sem documento em `media` (`missing_media` na sessão `sess_1789684565338_jfga7qq` — o caso NT-ASB). Body live das sessões é `{ bsonType: 'object' }` sem validar medidas.

**Cenário real.** Foto cotada >750 KB deve ir a `chunks-v1` (`mongo-store` + `MEDIA_CHUNK_BYTES`). Sem coleção, o PUT do asset 16 MiB (contrato de transporte, `test-mongo-integration.mjs:300–315`) **não tem sítio**. Sync de obra com fotos cotadas falha ou deixa `pending` eterno. O croqui da suíte NT já está órfão.

**Refatoração obrigatória.** `npm run mongo:ensure` **no cluster de campo** (depois de corrigir X11). Recriar `mediaChunks` + índices. Reprocessar `missing_media`. Não inventar bytes.

**Citação:** `scripts/ensure-mongo.mjs:48,64–76`; `scripts/measurement-media-chunks.mjs:1–19`; `scripts/mongo-documents.mjs:342–345`; oráculo `mongo-audit.json` findings `missing_collection` / `missing_media`.

### X11 — P1 (latente) — DDL 5 rejeita a grade 0,1 mm

**Falha identificada.** `canonicalStoredMm` grava décimos (`sessionMeasures.js:2–9`). Probe `e-numeric-types`: `reading1: 1000.1`, `asBuiltIsInteger: false`. O validador **no código** exige `multipleOf: 1` em `body.measures.*.asBuiltMm|safeMm|finalMm|designMm` (`ensure-mongo.mjs:229–238`). O cluster live **ainda não** tem essa cláusula (body livre) — por isso a sessão actual passa (`invalidCount: 0`). **Instalar** o DDL 5 tal como está recusa `1002.3`.

**Cenário real.** Operador corre `mongo:ensure` “para alinhar o Atlas” após X10 → o próximo PUT com as-built 1002.3 falha validação. Campo parece “sync partido”.

**Refatoração obrigatória.** DDL alinhado à grade 0,1 (`multipleOf: 0.1` ou `Number.isSafeInteger(x*10)` no app). IT com PUT `1002.3` **depois** de `ensureMongoSchema`. **Não** adoptar Decimal128 só por isto.

**Citação:** `js/domain/sessionMeasures.js:2–9,583–603`; `scripts/ensure-mongo.mjs:229–238`; probe `e-numeric-types`; cluster live `sessions.options.validator...body: { bsonType: 'object' }`.

### X12 — P2 — `measureConflicts` pode repor raster no `sessions.body`

**Falha identificada.** `splitSessionForMongo` zera `dataUrl` em `measures` / `widePhotos` / `clarifiedPhotos` (`mongo-documents.mjs:268–319`). `measureConflicts` vai no spread de `normalized` **sem** `stripEmbeddedMedia`. O arquivo de sessão **já** stripa recursivamente (A03, `sessionFile.js:11–18,134`) — o PUT Atlas não usa esse caminho.

**Cenário real.** Conflito de sync com anexo JPEG legado nas variantes → body Mongo com base64 → risco 16 MiB **e** foto no documento “sem bytes”. `audit-mongo` não inspecciona variantes.

**Refatoração obrigatória.** Chamar `stripEmbeddedMedia` (ou `separate` nas variantes) dentro de `splitSessionForMongo`. Finding `embedded_conflict_media`. Não reabre A03 (ficheiro); é o funil Atlas.

**Citação:** `scripts/mongo-documents.mjs:319`; `js/domain/sessionFile.js:11–18`; ausência de `measureConflicts` em `mongo-documents.mjs`.

### X13 — P3 — `writeLibrary` ignora `serverRevision`

**Falha identificada.** Rename de obra/título faz `updateOne({ _id })` `$set` de meta **sem** filtro de revisão (`mongo-store.mjs:102–117`). `putSession` usa OCC (`expectedServerRevision` + `replaceOne` com `serverRevision`).

**Cenário real.** Aba A grava medidas (rev N→N+1) enquanto a Home renomeia (rev N). Meta ou corpo perdem-se conforme a ordem.

**Refatoração obrigatória.** `$inc: { serverRevision: 1 }` com filtro da revisão lida, ou funil único de envelope.

**Citação:** `scripts/mongo-store.mjs:92–120` vs `172–240`.

### Sem defeito novo / gaps do questionário (pilar 3)

| Pergunta | Resposta real |
|---|---|
| Fotos em base64 no body? | Caminho principal: **não** (`separate` → `dataUrl: ''` + `media`). Wide inline em `media` limitado a ~750 KB. Measurement >750 KB → chunks 4 MiB. Probe 16 MiB → 4 chunks, BSON de chunk ~4.19 MiB. Guarda de sessão 15 MiB (`mongo-documents.mjs:342`). |
| Árvore Pavimento? | **Não existe.** Obra `projects` → cômodo `sessions.body` → `surveyProjects`. |
| S3? | **Não.** IndexedDB + `media`/`mediaChunks`. |
| Mongoose? | **Não.** Driver nativo. |
| Decimal128? | **Não.** JS `number` / BSON Double, grade 0,1. |
| Last-write vs merge? | OCC `expectedServerRevision`; medidas com `measureConflicts`; fotos `mediaSyncMode: 'merge'` + tombstones. |
| Embedding demais? | Body da sessão é o documento atómico (sem arrayFilters). Concorrência = revisão de documento, não `$` em paredes. |

---

## Pilar 4 — Coerência funcional e falhas silenciosas

### Medir vs Profissional — não é só CSS

Funil de etapas (`sessionHelpers.js:80–90`): em Pro some o catálogo posicional (`wall_1_length`, diagonais de ambiente) e entra `proSequence`. Probe: essencial Medir 22 passos com `wall_1_length`; Pro vazio **1** passo, sem `wall_1_length`. `profileIsInertInPro('essential') === true`. Completude: esquadro = diagonais **ou** perímetro Pro fechado/aberto (`surveyDocument.js:728–731`); host de vão auto-ok no Pro (`:734–737`). Tolerância de spread **não** muda com o modo (`consensus.js`).

**Sem defeito novo** como “mentira de UI”: a chave **muda regras**. O risco de campo é o operador não perceber que as diagonais saíram do checklist.

### X14 — P2 — (ver X07) persistência aceita vão impossível

Complemento funcional: gravar trio com vão > hospedeira **não** é recusado em `recordTripleMeasure`. Só warning tardio. Mesma refatoração de X07.

### X15 — P4 — `normalizeProSequence` não rejeita `id`/`order` duplicados

**Falha identificada.** Probe: duas paredes `prow_1` / `order: 1` sobrevivem (`dup-normalizeProSequence.count === 2`). Writers normais (`nextWallOrder`) não colidem. Namespace catálogo `wall_1_length` vs `pro_wall_1_length` / `prow_1` **não** colide (`proSequence.js:156–164`, `sessionHelpers.js:80–90`).

**Cenário real.** JSON/import corrompido → duas “Parede 2” na UI.

**Refatoração obrigatória.** Dedup/renumber no hydrate + finding `duplicate_pro_wall_order`.

**Citação:** `js/domain/proSequence.js:1814–1851`.

### Sem defeito novo (pilar 4)

| Pergunta | Evidência |
|---|---|
| Duas paredes com a mesma tag Pn na UI normal? | Não. Croqui `edgeToPn`; Pro `nextWallOrder`. |
| `'wizard'` → `'list'`, nunca `'pro'`? | Probe: `wizard/junk/setWizard → list`; `pro` em levantamento completo sobrevive; `pro` em nicho → `list`. `sessionStages.js:38–41`; `session.js:477–479,575–577`. N6/N7 permanecem fechados. |
| Colisão `wall_N` × `pro_wall_N`? | Prefixos disjuntos. |

---

## 1. Matriz de riscos críticos (P1–P4)

| ID | Sev. | Pilar | Impacto no negócio | Esforço |
|---|---|---|---|---|
| **X10** | P1 | Mongo | Fotos cotadas grandes e croquis não sobrevivem ao Atlas de campo; sync “verde” com evidência órfã (caso NT). | M — `mongo:ensure` + índices + reparar `missing_media` (depois de X11). |
| **X11** | P1 | Mongo | `mongo:ensure` tal como está **parte** o sync de medidas 0,1 mm. | P — uma linha de schema + IT `1002.3`. |
| **X01** | P2 | UX | Tempo de Escopo em obra; desistência / modo errado. | M — reordenar Escopo; CSS de faixas. |
| **X02** | P2 | UX | Entidade no nível errado (nicho como cômodo; Pro bloqueado). | M — copy + rótulos; sem migração de IDs. |
| **X05** | P2 | Geo | Planta “oficial” rectangular mente o trapézio; móvel não cabe. | M — `fitErrorMm` real + recusar fecho. |
| **X07/X14** | P2 | Geo/silêncio | Vão maior que a parede publicado sem gate. | M — regra no audit + completeness. |
| **X12** | P2 | Mongo | Raster no body Atlas / 16 MiB / privacidade. | P — strip no split. |
| **X03** | P3 | UX | Misses de toque (modo / apagar foto). | P — CSS 44 px. |
| **X06** | P3 | Geo | Polígono “fechado” com ângulos compensados. | P — Σ turn. |
| **X13** | P3 | Mongo | Rename vs PUT perde meta/corpo. | P — OCC no `writeLibrary`. |
| **X15** | P4 | Silêncio | Só import corrompido. | P — hydrate. |
| **X16** | P4 | Geo | Percurso espelhado aceite como CCW. | P — warn no fecho. |

---

## 2. Refatoração do schema Mongo (contra o store real)

Mongoose **não** está shipped. Abaixo: contratos TypeScript + JSON Schema / índices que o cluster **deveria** ter, mapeados às 9 coleções reais. Não introduz Pavimento, S3 nem Decimal128.

```ts
/** DDL 6 proposto (revisão independente do session schema 9). */
type MmTenths = number; // finito; 10*x ∈ ℤ; |x| ≤ Number.MAX_SAFE_INTEGER
type SessionId = string; // /^[A-Za-z0-9._-]{6,80}$/

interface ProjectDoc {
  _id: SessionId; // obra (nome histórico projectId)
  name: string; // ≤120
  roomCount: number; // 0…200 int
  rooms: Array<{
    sessionId: SessionId;
    title?: string;
    roomName?: string;
    stage: 'intake' | 'guided_measure' | 'review';
    updatedAt: Date;
    measureCount: number;
    hasPhoto: boolean;
  }>;
  createdAt: Date;
  updatedAt: Date;
}

interface SessionDoc {
  _id: SessionId;
  projectId: SessionId | null;
  projectName: string;
  title: string;
  roomName: string;
  roomType: string;
  profileId: string;
  stage: 'intake' | 'guided_measure' | 'review';
  schemaVersion: number; // ≥1
  serverRevision: number; // OCC; writeLibrary também incrementa
  guideViewMode: 'list' | 'pro'; // inbound 'wizard' hidrata para 'list' ANTES do PUT
  body: SessionBody; // schema 9; SEM data:image; measureConflicts já stripped
  measureCount: number;
  hasPhoto: boolean;
  createdAt: Date;
  updatedAt: Date;
}

interface SessionBody {
  sessionSchemaVersion: 9;
  locationKind: 'room' | 'work';
  surveyProjects: Array<{
    id: string;
    name: string;
    kind: 'room' | 'niche' | 'wall' | 'sink' | 'curtain' | 'blind';
    archived: boolean;
  }>;
  activeProjectId: string;
  measures: Record<string, { asBuiltMm: MmTenths | null; safeMm: MmTenths | null; /* … */ }>;
  // widePhotos[].dataUrl === '' ; bytes em MediaDoc
}

interface MediaDoc {
  _id: string; // ≤80
  sessionId: SessionId;
  kind:
    | 'wide' | 'clarified' | 'attachment' | 'legacyWide'
    | 'measurementOriginal' | 'measurementImagine';
  dataUrl: string; // '' se chunks-v1
  storage?: 'chunks-v1';
  assetId?: string;
  chunkCount?: number;
  byteLength?: number;
  sha256?: string;
}

interface MediaChunkDoc {
  _id: string; // `${mediaId}:${seq}`
  sessionId: SessionId;
  assetId: string;
  seq: 0 | 1 | 2 | 3;
  payload: Binary; // ≤ 4 MiB
}
```

**Validações JSON Schema (delta vs DDL 5):**

- `sessions.body.measures.*asBuiltMm|safeMm|finalMm|designMm`: `bsonType: ['double','int','long','null']`, **`multipleOf: 0.1`** (não 1).
- `sessions.guideViewMode` / `body.guideViewMode`: enum `['list','pro']` no **armazenado**; aceitar `'wizard'` só no inbound da API.
- `sessions.body`: proibir string `data:image/` (ou audit `embedded_session_media` a varrer `measureConflicts`).
- `mediaChunks` **obrigatória**; `seq` 0–3; índice único `{ sessionId:1, assetId:1, seq:1 }`.

**Índices compostos (já no código; instalar no Atlas):**

| Coleção | Chave |
|---|---|
| `projects` | `{ updatedAt: -1 }` |
| `sessions` | `{ projectId: 1, updatedAt: -1 }`, `{ updatedAt: -1 }` |
| `media` | `{ sessionId: 1, kind: 1 }`, `{ sessionId: 1, assetId: 1 }` único parcial |
| `mediaChunks` | `{ sessionId: 1, assetId: 1, seq: 1 }` único |
| `snapshots` | `{ savedAt: -1 }`, `{ sessionId: 1, savedAt: -1 }` |
| `measurementPhotoJobs` | `{ sessionId: 1, requestId: 1 }` único, `{ state: 1, updatedAt: 1 }` |

**Não fazer:** coleção `pavimentos`; GridFS/S3; Mongoose como runtime; Decimal128 (a grade 0,1 cabe em Double).

---

## 3. Plano de redução de fricção — Escopo *zero-friction*

Wireframe (390 px, uma mão, sol):

```
┌─────────────────────────────────┐
│ ESCÓPO                          │
│ ── Obrigatório para medir ──    │
│ Obra        [ Casa Silva     ▾] │
│ Local       [ Suíte           ] │  ← um nome, sempre
│ Objectivo   [ Nicho guarda-roupa▾]│
│                                 │
│ Foto do local  (1 chega)        │
│ [ 📷 Tirar ] [ Galeria ]  1/5   │
│ [miniatura  ]                   │
│                                 │
│ [    Continuar a medir     ]    │  ← 48 px, único CTA
│                                 │
│ ── Ajustar depois (fechado) ──  │
│ ▸ Como medir: Medir | Pro       │  ← só se ainda não escolheu
│ ▸ Roteiro (Essencial…)          │
│ ▸ Documento (tipo / piso)       │
│ ▸ Notas do local                │
│ ▸ + Outro objectivo neste local │
└─────────────────────────────────┘
```

Checklist de implementação (sem código nesta passagem):

1. Mover `#survey-document-panel`, notas, `#cfg-profile`, IA e `+ Novo projecto` para um único `<details>` “Ajustar depois”, aberto só se já houver foto+nome.
2. Não repetir cards de modo no Escopo se `new-env-mode` já gravou; badge + “Alterar”.
3. `location-kind=work`: rótulo “Nome desta coleta” (não “cômodo”).
4. Home/Escopo: “Obra › Cômodo › Objectivo” — nunca “Obra/projeto” para a pasta.
5. Targets: `.guide-mode-btn` e `.wide-photo-remove` ≥44 px.
6. Manter gate foto+nome (`advanceFromIntake`); compressão continua async.

---

## 4. Protocolo de tolerância geométrica

Regras **explícitas** para o produto actual (mm). Onde o código diverge, o ID X aponta a correcção.

| Tema | Regra | Código hoje | Deve passar a |
|---|---|---|---|
| Unidade | mm; grade 0,1 no armazenamento; N/A ≠ 0 | `canonicalStoredMm` | Manter; DDL 0,1 (X11) |
| CCW P1…Pn | P1 = entrada; percurso anti-horário nas faces Int | Croqui `surveySketch`; Pro default `left` 90° | Warn se CW fechado (X16) |
| Medir 4 paredes | Ortogonal por convenção | Média dos opostos, `fitErrorMm=0` | `fitErrorMm=\|Δ opostos\|`; se > `max(10, toleranceMm)` → polilinha + Pro (X05) |
| Medir 6 paredes | Um L, um reflexo | `fitLShape`, tol. `max(10, toleranceMm)` | Manter |
| Medir 3/5/T/trapézio livre | Não inventar fecho | Polilinha 90° | Manter; nunca retângulo |
| Pro fecho linear | `max(15, 0.4% perímetro)` | `walkProSequence` | Manter |
| Pro fecho angular | — | Ausente | `\|Σ turn−360\| ≤ 2°` se closed (X06) |
| Ambiente aberto | Vão de integração ≠ parede | `proSequenceOpen` | Manter |
| Diagonais de ambiente | Spread 30 mm | `audit` `diagonal_spread` | Manter |
| Diagonais de vão | \|D1−D2\| > 15 mm | `opening_diagonal_spread` | Manter; **não** substitui ambiente |
| Vão vs hospedeira | Soma início+vão+fim vs parede ≤ 15 mm | Só com 3 cotas, warn | Assim que width+wall existirem; também Medir+host (X07) |
| Insert de aresta | Não renumerar P1…Pn | Append-only | Manter IDs; insert-mid só com migração explícita de `hostWallId` |
| Nicho | Subprojecto envelope **ou** 1 host | `surveyProjects` / `addProOpening` | Manter; sem span multi-parede silencioso |
| Export geométrico | DXF = cotas TEXT; sem IFC | `exportDxfR12` | Gap consciente; planta continua SVG/JSON |

---

## Probes (funções shipped)

| ID | Função | Observado |
|---|---|---|
| a-l-shape-medir | `buildFloorPlanLayout` | `shape:'l-shape'`, `fitErrorMm:0` |
| a-trapezoid-4-medir | idem | retângulo 3750×2900, `approximate:true`, `fitErrorMm:0` |
| a-five-walls-medir | idem | `polyline`, `closed:false` |
| a-pro-oblique-45 | `walkProSequence` | headings 0/45/135/225 |
| a-pro-ambiente-aberto | idem | `open:true`, `openGapMm≈2296`, área calculada |
| b-pro-append-only | `addProWall` | `prow_1/2` intactos; nasce `prow_3` |
| b-undo-last | `undoLastProItem` | remove último; medida some |
| c-opening-gt-host | `walkProSequence` + `listOpeningWallRuns` | warning 2D null; run vazio sem endOffset; Δ 650 mm com trio |
| c-resolveWallPosition-overflow | `resolveWallPosition` | “ultrapassa o canto da parede” |
| d-hydrate-wizard | `hydrateSession` | wizard/junk→list; pro whole sobrevive; nicho→list |
| d-medir-vs-pro-rules | `measureStepsForSession` | 22 vs 1; essential inerte em Pro |
| e-numeric-types | `recordTripleMeasure` | `1000.1` number, não int, não Decimal128 |
| dup-normalizeProSequence | `normalizeProSequence` | 2× `prow_1` |
| cw-route | `routeIsCounterClockwise` | `false` no percurso direita |
| dxf-not-plan | `exportDxfR12` | TEXT, sem LINE, sem IFC |
| mongo-chunks | `splitMeasurementMedia` | 16 MiB → 4 chunks < 16 MiB BSON |

---

## Fora de escopo (inalterado)

D3, A11Y humana, CRDT, Funnel, IFC, mm só por visão, contas na nuvem, implementar as refatorações desta ata.
