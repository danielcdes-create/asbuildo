# Plano de pendências — Asbuildo

**Status:** aberto — único “próximo trabalho”.  
**Consolidado em:** 06/10/2026 (histórico da fila de 19/09 preservado).\
**Fonte:** todos os planos e atas já fechados (P1–P3 históricos, PLANO-VIGENTE §1–§9, D2, D-S5, atas 06/09 e 16/09, consistência N1–N26, auditoria total X01–X16).  
**Não reabre** fase ✅. Contratos: [CONTRATOS-OPERACIONAIS.md](./CONTRATOS-OPERACIONAIS.md). Histórico de fases: [PLANO-VIGENTE.md](./PLANO-VIGENTE.md). Dívidas riscadas: [DIVIDAS-RESIDUAIS.md](./DIVIDAS-RESIDUAIS.md).

Este arquivo **substitui** o PLANO-VIGENTE como fila de execução. O vigente fica como arquivo das fases fechadas.

## Fila ativa — auditoria de 06/10/2026

A [auditoria adversarial de convergência](AUDITORIA-ADVERSARIAL-CONVERGENCIA-2026-10-06.md) reproduziu **31 achados principais: 17 P1 e 14 P2**, além de dois advisórios P3. A fila deixou de ser apenas NT-MEDIA. As 32 correções de código estão validadas por reprodução, regressões e gates; a recuperação dos bytes OP06/NT-MEDIA e a homologação física continuam separadas. Os IDs históricos fechados permanecem fechados onde seus casos originais continuam passando.

O [plano de recuperação de 06/10](PLANO-RECUPERACAO-2026-10-06.md) detalha ordem, dependências, preservação de dados, rollback e critérios de aceite desta mesma fila. As não conformidades foram consolidadas nas tabelas do plano com desvio observado, evidência histórica dos 86 testes e aceites por ID, com situação atual de implementação, incluindo DG08/UI, OP05/gates e OP06/dados. Este arquivo continua sendo a autoridade de status; o plano não é um segundo backlog.

| Fase | IDs | Status / saída exigida |
|---|---|---|
| 0 — Preservação | Inventário e cópias de cada store/aparelho, bytes/hashes/IDs/revisões | Executado nas origens acessíveis; backups/hash/leitura isolada comprovados; aparelhos de campo ainda não inspecionados |
| 1 — Perda/autoridade, P1 | SP01, SP04, SP05, DG05, OP01 | Código-validado; edição/exclusão/base/gate/HTTP sob falha reproduzidos e corrigidos |
| 2 — Revisão/derivados/import, P1 | DG01, DG02, DG06 | Código-validado; observações/publicação/approval ligados à mesma revisão |
| 3 — Fotos/assíncronos, P1 | SP02, SP03, UI-01, UI-02, UI-03, UI-04 | Código-validado; namespace+hash+availability+ACK e callbacks pela origem |
| 4 — Geometria/build, P1 | DG03, DG07, OP02 | Código-validado; ocupação correta, lacuna sem posição fictícia e cache íntegro |
| 5 — Convergências residuais, P2 | SP06, SP07, SP08, DG04, DG08, DG09, DG10, UI-05, UI-06, UI-07, OP03, OP06 | 11 IDs de código validados; pendências executáveis, intenção durável, estados/idioma/chrome coerentes; OP06 dados-pendentes (bytes reais) |
| 6 — Entrega, P2 | OP04, OP05 | Código-validado; dependência sem advisory e gate completo verde com regressões novas |
| 7 — Fronteiras, advisórios P3 | A-DG01, A-DG02 | Código-validado; APIs e fronteiras inválidas verificadas sem ampliar produto |
| Evidência histórica | NT-MEDIA | Continua aberto; ausência no conjunto Atlas vivo não fecha o histórico |

Fechar cada ID somente com reprodução original corrigida, regressão, revisão/patch, evidência de preservação e aceite. O resultado histórico de 1.895 testes não encerra os casos novos. A validação atual passou em 2.038/2.038 testes, 142/142 regressões adicionais incluídas nessa suíte, cobertura e 11 gates no mesmo estado de código ([validação final](../artifacts/recovery-implementation-2026-10-06/final-validation.json)). A ausência real de mídia permanece no relatório Atlas. Câmera/galeria, BLE/voz, A11Y física, CAD e restauração de dados reais têm aceites separados no plano.

Após a auditoria, foram adicionados [testes executáveis de recuperação](TESTES-RECUPERACAO-2026-10-06.md). Os negativos originais permanecem exigindo o comportamento correto; foram acrescentados controles de ACK, replay sem repetir PUT de sessão, corrupção, epochs e atualização íntegra de duas abas. O resultado de 1.895 testes acima é evidência do estado anterior à inclusão; consultar o resultado novo no documento de testes.

Os parágrafos históricos abaixo que descrevem “fila só NT-MEDIA” registravam a situação anterior. A tabela acima prevalece para execução atual; não reintroduz lotes fechados por associação de nomes.

---

## 0. O que já não é pendência

Fechado e **não** volta para esta lista sem achado novo de campo ou pedido do dono:

| Lote | IDs |
|------|-----|
| Histórico produto | P1–P3, D-P1…D-P8, D-S1…D-S5, D-G1…D-G5, D-E1…D-E5, D-C1…D-C3, D-AI1, IMP-SIZE, FMT-01, I18N-RT |
| Planos 2026 | §1 perfis, §2 D-S5/Atlas, §5 C1–C8/U1–U7, ata 06/09, interiores §8, NT-IA-002 §9, D2 Medir |
| Auditorias 19–20/09 | H11–H15, M10–M15, B5–B8, N1–N26, X11, X10 (DDL/`mediaChunks`), X12, X05, X07/X14, X01–X03, **X13**, **X06**, **X16**, **X15**, **X07b**, **X12b** |
| Desenhos | Planta/frontal/perfil em Medir e Pro, todos os tipos de projeto; DXF R12 planta LINE |
| Pro | Inserir parede a meio (`insertProWallAfter`) |
| Auditoria 21/09 | C01 status de ofício, C02 nome desta coleta, C03 `adopted_value_mm`, C04 README desenhos, C05 fila do D3 |
| Nota dimensional | Itens 1–12 e bloco posterior (plano da grade, grau A–D, giro da folha, cantos do rebaixo). **NT-MEDIA continua aberto.** Os itens 1–12 da avaliação não se riscam. |
| Convergência 23/09 | **K01** largura fora do vão/teto sem recolhimento finito não publica mm; **K02** ocupação mostra o máximo ao lado do mínimo legado; **K03** `insufficient_data` não afirma divergência; **K04** frase do residual e nove coleções. |
| Escopo | Funil de quatro níveis (responsável em cache, obra em toque, abrangência, estratégia). Não é item desta fila. |
| Motor 03/10 | **M02, M03 e M04 fechados.** Corpo, projeção e largura externa (coifa, geladeira, quadro) e espessura de arremate (porta, janela, guarda-corpo, dimensão externa da cuba) publicam o máximo observado ao lado do mínimo legado. Cadeia de paredes partida não assume junta na origem. Não entram na fila. |
| Avisos `defaultFace` | **Fechados.** O carimbo saiu das 28 cotas que a regra já recusa (planta do rebaixo, mesa e tapete). Int/Ext dessas cotas não mudou: continuam sem face. |

**Nunca planejar como bug** (só se o dono pedir um produto diferente):

- CRDT, Tailscale Funnel, contas na nuvem, multi-usuário realtime  
- Cotas em mm só por visão/IA (sem 3 leituras)  
- BIM IFC completo, PDF/planta certificada, certificação ABNT do software  
- Pavimento, S3, GridFS, Mongoose, Decimal128  
- FF/FL ASTM, Bluetooth da trena fora de Chrome/HTTPS  

---

## 1. Fila de código (do mais útil em campo para o mais raro)

Registro da fila anterior: **R2 (NT-MEDIA)**. R1, X15, R3 e K01–K04 fechados. A fila atual está na tabela de 06/10 acima. D3 continua fora do produto solicitado; A11Y física é aceite separado. O croqui `clar_90812508-1c31-4bba-ad5f-45788fd9abd3` (`croqui-imagine-1.jpg`, sessão `sess_1790244835872_zamgk63`) é outro `missing_media`, distinto de NT-MEDIA, agora acompanhado por **OP06**. Recuperar somente com bytes reais ou registrar ausência; não inventar raster.

### R1 — Integridade Pro e sync (P3 da ata total) — ✅ 19/09/2026

| ID | Origem | O quê | Feito quando |
|----|--------|-------|----------------|
| ~~**X13**~~ | Ata total 19/09 | `writeLibrary` (rename obra/título) faz `updateOne` sem `expectedServerRevision`. PUT de sessão usa OCC; rename não. Aba que mede (rev N→N+1) e Home que renomeia (rev N) perdem meta ou corpo. | ✅ `$inc` de `serverRevision` com filtro da revisão lida / `expectedServerRevision`. Teste de corrida rename × `putSession`. |
| ~~**X06**~~ | Ata total 19/09 | Fecho Pro só olha o gap linear (`max(15, 0,4 % do perímetro)`). Não há `Σ turnDeg ≈ 360°`. Cantos que se compensam publicam polígono “fechado” e área. | ✅ Finding `pro_turn_sum` se `\| \|Σ signedTurn\| − 360 \| > 2°` com `proSequenceClosed`. Não inventa mm; não desfaz o fecho linear. |
| ~~**X16**~~ | Ata total 19/09 | Percurso só à direita fecha; `squareProof` aceita `proSequenceClosed` sem testar CCW. Campo pensa que seguiu a convenção. | ✅ Finding `pro_route_clockwise` + warn no guia. `squareProof` não trata CW como esquadro ok. |

### R2 — Hidratação e evidência órfã

| ID | Origem | O quê | Feito quando |
|----|--------|-------|----------------|
| ~~**X15**~~ | Ata total 19/09 | `normalizeProSequence` aceita `id`/`order` duplicados. Writers normais não colidem; JSON/import corrompido mostra duas “Parede 2”. | ✅ Dedup/renumber no `hydrate` + finding `duplicate_pro_wall_order`. Não apaga medidas. |
| **NT-MEDIA** | X10 residual / NT-ASB-001 | Croqui Imagine da sessão `sess_1789684565338_jfga7qq` (`clar_fed614e2-07e4-47c9-a81c-78b301c5b916`) está `missing_media` no Atlas. Bytes originais **não** estão no workspace. | Reprocessar **só** com JPEG/PNG reais do caso. Sem bytes: o finding permanece. **Proibido** inventar raster. |
| ~~**Nota 1–12**~~ | Avaliação dimensional | Síntese do vão, fundo em seis pontos, grade pico a pico, tubo em trajetória, placa e serviço, residual da hipotenusa, cossenos, mm/m, prumo focado, corpo rígido, montagem dentro/fora, incerteza nomeada e bloco do nicho. | ✅ Domínio + testes `test/dimensional-nota-1-12.test.js`. Sem D3. O plano, o grau e o giro ficaram no bloco posterior. |
| ~~**Nota posterior**~~ | Avaliação dimensional | Plano da grade, grau A–D do modelo nomeado, área de giro da folha e cantos da face inferior do rebaixo. | ✅ `fitReferencePlane`, `precisionGrade`, `leafSweepAreaMm2`, `listSoffitCornerRanges`. O grau não mexe em `safeMm`, corpo rígido nem `planningReady`. Sem D3. |
| ~~**K01**~~ | Convergência 23/09 | Fora do vão e no teto, recolhimento ausente virava 0 mm e a zona podia somar a folga de 150 mm. | ✅ `criticalTreatmentSize`: largura null enquanto um recolhimento não for finito. Zero medido continua zero. `computeZoneFit` não recomenda largura com a folga padrão. |
| ~~**K02**~~ | Convergência 23/09 | A confirmação e a coluna Seguro chamavam todo encaixe de mínimo; o relatório do obstáculo manda usar o máximo. | ✅ `safeMm` permanece o mínimo. Confirmação, revisão e ajuda mostram o máximo de ocupação ao lado. Relatório em recoleta repete a frase, sem adoptar valor. |
| ~~**K03**~~ | Convergência 23/09 | Residual 0 mm com pontos ou plano por confirmar dizia que as diagonais não coincidem. | ✅ `insufficient_data` pede confirmação. A frase de divergência fica no `fail` acima de 15 mm. |
| ~~**K04**~~ | Convergência 23/09 | A avaliação dizia que residual grande não fica `fail`. O modelo Mongo dizia oito coleções. | ✅ Frase do residual e contagem das nove coleções. Itens 1–12 da avaliação não riscados. |

### R3 — Opcionais da remediação 19/09 — ✅ 19/09/2026

| ID | Origem | O quê | Feito quando |
|----|--------|-------|----------------|
| ~~**X07b**~~ | Ata total (opcional de X07) | Overflow vão×host já é `opening_wall_run` error; `planningReady` ainda pode subir. | ✅ `planningReady` falso enquanto Δ > `OPENING_WALL_RUN_MM`. Não recusa `recordTripleMeasure`. |
| ~~**X12b**~~ | Ata total (auditoria) | PUT já stripa `measureConflicts`; `mongo:audit` não inspecciona variantes. | ✅ Finding `embedded_conflict_media` se o body live ainda tiver `data:image` em `measureConflicts`. |

---

## 2. Só com pedido do dono (não entram sozinhos)

| ID | Origem | Posição |
|----|--------|---------|
| **D3** | PLANO-VIGENTE §4 | Tolerância base por “perfil de usuário”. Instrumento + “Aceitar assim mesmo” cobrem o caso. **Não fazer** até o dono mandar. |
| **A11Y-H** | VALIDACAO-CAMPO-A11Y | Gates CI já existem. Falta passada humana: NVDA/JAWS no desktop, TalkBack no S23/WebAPK, VoiceOver se houver iPhone. Sem código pendente só por existir o checklist. |
| **clar_90812508** | Atlas `missing_media` | Registro histórico, agora acompanhado em **OP06**: `clar_90812508-1c31-4bba-ad5f-45788fd9abd3` (`croqui-imagine-1.jpg`, sessão `sess_1790244835872_zamgk63`). Distinto de NT-MEDIA. Sem raster inventado. |
| ~~**Avisos `defaultFace`**~~ | `npm run audit` | Família `defaultFace on non-face step`. | ✅ Carimbo retirado de `ceiling_drop_*_plan_length/width`, `table_*_length/width` e `rug_*_length/width/wall_offset`. A regra Int/Ext não foi retiquetada: essas cotas continuam sem face. |
| ~~**DXF-PLANTA**~~ | Questionário da ata total | `exportDxfR12` era TEXT sem LINE. | ✅ Planta LINE em mm (Pro=`walkProSequence`, Medir=`buildFloorPlanLayout`) + cotas TEXT. Não inventa mm nem posiciona vão Medir. |
| ~~**Inserir parede a meio**~~ | Ata total (limitação) | `addProWall` era append-only. | ✅ `insertProWallAfter` + botão «Inserir parede a seguir» na timeline Pro. Compacta `order` 1…n; não apaga medidas. |

---

## 3. Como executar

1. Um ID de cada vez, seguindo as fases da fila ativa de 06/10 e os aceites do plano de recuperação. M02, M03, M04 e a família `defaultFace` continuam fechados nos casos antigos retestados. D3 fica fora do escopo; homologação física/A11Y é aceite separado. NT-MEDIA e OP06 exigem bytes reais para recuperar imagem.
2. Teste no caminho shipped (não reimplementar a função no teste).  
3. Actualizar [CONTRATOS-OPERACIONAIS.md](./CONTRATOS-OPERACIONAIS.md) e este arquivo (riscar a linha).  
4. Gate: `npm run pwa:check && npm test && npm run lint && npm run typecheck && npm run audit && npm run coverage && npm run format:check`.  
5. Commit no mesmo dia. Sem push salvo pedido.

---

## 4. Fora desta lista

Pavimento, S3, Mongoose, Decimal128, IFC, CRDT, Funnel, D3 (código), A11Y humana como tarefa de engenharia, reabrir A01–A12 / H11–H15 / N1–N26 / X11 / X10-DDL / X12-strip / X05 / X07-fail / X01–X03 / X13 / X06 / X16 / X15 / X07b / X12b / K01–K04.
